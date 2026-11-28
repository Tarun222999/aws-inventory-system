import { execFileSync } from "node:child_process";
import { readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { verifyAppliedTasks } from "./verify-runtime-tasks.mjs";

const account = "992382645171";
const region = "ap-south-1";
const cluster = `arn:aws:ecs:${region}:${account}:cluster/order-platform-phase4-cluster`;
const dbArn = `arn:aws:rds:${region}:${account}:db:order-platform-phase9-postgres`;
const taskPattern = new RegExp(
  `^arn:aws:ecs:${region}:${account}:task/order-platform-phase4-cluster/[a-f0-9]{32}$`,
);
const definitionPattern = new RegExp(
  `^arn:aws:ecs:${region}:${account}:task-definition/order-platform-phase9-migrations:[1-9][0-9]*$`,
);

class MigrationCheckError extends Error {}

function check(condition, label) {
  if (!condition)
    throw new MigrationCheckError(`Migration check failed: ${label}`);
}

export function migrationContext(state, runId, attempt) {
  check(
    /^\d+$/.test(runId ?? "") && /^\d+$/.test(attempt ?? ""),
    "workflow identity",
  );
  const startedBy = `p10m-${runId}-${attempt}`;
  check(startedBy.length <= 36, "workflow identity length");
  const outputs = state?.values?.outputs;
  check(
    outputs?.aws_account_id?.value === account &&
      outputs?.aws_region?.value === region,
    "state account or Region",
  );
  const definition = outputs?.migration_task_definition_arn?.value;
  check(definitionPattern.test(definition ?? ""), "migration revision");
  const resources = state.values.root_module?.resources ?? [];
  check(
    resources.find(
      (resource) => resource.address === "aws_ecs_task_definition.migrations",
    )?.values?.arn === definition,
    "migration revision output",
  );
  const network = outputs?.task_network_configuration?.value;
  check(
    network &&
      Array.isArray(network.subnets) &&
      isDeepStrictEqual([...network.subnets].sort(), [
        "subnet-022206a94faffa567",
        "subnet-03d602d500bb7f64a",
      ]) &&
      isDeepStrictEqual(network.security_groups, ["sg-09ee205b5eb8a0727"]) &&
      network.assign_public_ip === true,
    "migration network",
  );
  const database = resources.find(
    (resource) => resource.address === "aws_db_instance.main",
  )?.values;
  check(database?.arn === dbArn, "applied database");
  const secretArn = database.master_user_secret?.[0]?.secret_arn;
  check(
    new RegExp(
      `^arn:aws:secretsmanager:${region}:${account}:secret:rds!db-[A-Za-z0-9-]+$`,
    ).test(secretArn ?? ""),
    "applied database secret",
  );
  return { definition, startedBy, secretArn, network, database };
}

export async function verifyDatabaseSecret(context, aws) {
  const response = await aws("rds", "describe-db-instances", {
    DBInstanceIdentifier: "order-platform-phase9-postgres",
  });
  check(response.DBInstances?.length === 1, "database response");
  const database = response.DBInstances[0];
  check(
    database.DBInstanceArn === dbArn &&
      database.DBInstanceStatus === "available" &&
      database.MasterUserSecret?.SecretArn === context.secretArn &&
      database.MasterUserSecret.SecretStatus === "active" &&
      database.Endpoint?.Address === context.database.address &&
      database.Endpoint?.Port === 5432 &&
      database.PubliclyAccessible === false &&
      database.StorageEncrypted === true,
    "live database metadata",
  );
  const secret = await aws("secretsmanager", "describe-secret", {
    SecretId: context.secretArn,
  });
  check(
    secret.ARN === context.secretArn && !secret.DeletedDate,
    "secret identity or deletion",
  );
  const tags = secret.Tags ?? [];
  for (const [key, value] of Object.entries({
    "aws:secretsmanager:owningService": "rds",
    "aws:rds:primaryDBInstanceArn": dbArn,
  })) {
    const matches = tags.filter((tag) => tag.Key === key);
    check(
      matches.length === 1 && matches[0].Value === value,
      "secret ownership tags",
    );
  }
}

function validateTask(task, context) {
  check(
    taskPattern.test(task?.taskArn ?? "") &&
      task.clusterArn === cluster &&
      task.taskDefinitionArn === context.definition &&
      task.startedBy === context.startedBy &&
      task.launchType === "FARGATE",
    "migration task identity",
  );
}

export async function runMigration({
  state,
  context,
  digest,
  aws,
  save,
  sleep = delay,
  polls = 60,
  verifyTasks = verifyAppliedTasks,
}) {
  await verifyDatabaseSecret(context, aws);
  await verifyTasks(state, digest, (arn) =>
    aws("ecs", "describe-task-definition", { taskDefinition: arn }),
  );
  const serviceNames = ["api", "worker", "publisher"].map(
    (name) => `order-platform-phase9-${name}`,
  );
  const services = await aws("ecs", "describe-services", {
    cluster,
    services: serviceNames,
  });
  check(
    (services.failures ?? []).length === 0 &&
      services.services?.length === 3 &&
      isDeepStrictEqual(
        services.services.map((service) => service.serviceName).sort(),
        serviceNames.sort(),
      ) &&
      services.services.every(
        (service) =>
          service.clusterArn === cluster &&
          service.desiredCount === 0 &&
          service.runningCount === 0 &&
          service.pendingCount === 0,
      ),
    "services must remain at zero tasks",
  );
  const intent = {
    definition: context.definition,
    startedBy: context.startedBy,
    taskArns: [],
  };
  await save(intent, true);
  const response = await aws("ecs", "run-task", {
    cluster,
    taskDefinition: context.definition,
    count: 1,
    launchType: "FARGATE",
    platformVersion: "1.4.0",
    enableExecuteCommand: false,
    startedBy: context.startedBy,
    clientToken: `${context.startedBy}-migrations`,
    networkConfiguration: {
      awsvpcConfiguration: {
        subnets: context.network.subnets,
        securityGroups: context.network.security_groups,
        assignPublicIp: "ENABLED",
      },
    },
  });
  intent.taskArns = (response.tasks ?? [])
    .map((task) => task.taskArn)
    .filter((arn) => taskPattern.test(arn ?? ""));
  await save(intent, false);
  check(
    (response.failures ?? []).length === 0 && response.tasks?.length === 1,
    "task launch",
  );
  const task = response.tasks[0];
  validateTask(task, context);
  for (let index = 0; index < polls; index++) {
    const result = await aws("ecs", "describe-tasks", {
      cluster,
      tasks: [task.taskArn],
    });
    if (
      index < 6 &&
      result.tasks?.length === 0 &&
      result.failures?.every((failure) => failure.reason === "MISSING")
    ) {
      await sleep(10000);
      continue;
    }
    check(
      (result.failures ?? []).length === 0 && result.tasks?.length === 1,
      "task observation",
    );
    const observed = result.tasks[0];
    validateTask(observed, context);
    if (observed.lastStatus === "STOPPED") {
      check(
        observed.stopCode === "EssentialContainerExited" &&
          observed.containers?.length === 1 &&
          observed.containers[0].name === "migrations" &&
          observed.containers[0].lastStatus === "STOPPED" &&
          observed.containers[0].exitCode === 0,
        "migration exit status",
      );
      return task.taskArn;
    }
    await sleep(10000);
  }
  check(false, "task timeout");
}

export async function cleanupMigration({
  context,
  intent,
  aws,
  sleep = delay,
  polls = 30,
}) {
  check(
    intent.definition === context.definition &&
      intent.startedBy === context.startedBy &&
      Array.isArray(intent.taskArns) &&
      intent.taskArns.every((arn) => taskPattern.test(arn)),
    "cleanup intent",
  );
  const known = new Set(intent.taskArns);
  // Repeat discovery to handle a RunTask response lost before its ARN was saved.
  for (let round = 0; round < 3; round++) {
    const found = await aws("ecs", "list-tasks", {
      cluster,
      startedBy: context.startedBy,
    });
    check(
      Array.isArray(found.taskArns) &&
        found.taskArns.every((arn) => taskPattern.test(arn)) &&
        !found.nextToken,
      "cleanup discovery",
    );
    found.taskArns.forEach((arn) => known.add(arn));
    for (const arn of known) {
      let stopped = false;
      for (let index = 0; index < polls; index++) {
        const result = await aws("ecs", "describe-tasks", {
          cluster,
          tasks: [arn],
        });
        if (
          index < 6 &&
          result.tasks?.length === 0 &&
          result.failures?.every((failure) => failure.reason === "MISSING")
        ) {
          await sleep(10000);
          continue;
        }
        check(
          (result.failures ?? []).length === 0 && result.tasks?.length === 1,
          "cleanup task observation",
        );
        const task = result.tasks[0];
        validateTask(task, context);
        if (task.lastStatus === "STOPPED") {
          stopped = true;
          break;
        }
        if (task.desiredStatus !== "STOPPED")
          await aws("ecs", "stop-task", {
            cluster,
            task: arn,
            reason: "GitHub migration task cleanup",
          });
        await sleep(10000);
      }
      check(stopped, "cleanup could not verify STOPPED");
    }
    if (round < 2) await sleep(10000);
  }
  return known.size;
}

function awsCli(service, operation, request) {
  return JSON.parse(
    execFileSync(
      "aws",
      [
        service,
        operation,
        "--region",
        region,
        "--cli-input-json",
        JSON.stringify(request),
        "--output",
        "json",
        "--no-cli-pager",
      ],
      {
        encoding: "utf8",
        timeout: 30000,
        maxBuffer: 4 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      },
    ),
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const [mode, statePath, intentPath] = process.argv.slice(2);
    check(["verify-secret", "run", "cleanup"].includes(mode), "command mode");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    const context = migrationContext(
      state,
      process.env.GITHUB_RUN_ID,
      process.env.GITHUB_RUN_ATTEMPT,
    );
    if (mode === "verify-secret") {
      await verifyDatabaseSecret(context, awsCli);
      console.log(
        "RDS secret ownership metadata verified; no password retrieved.",
      );
    } else if (mode === "run") {
      await runMigration({
        state,
        context,
        digest: process.env.IMAGE_DIGEST,
        aws: awsCli,
        save: async (intent, first) => {
          // Preserve the initial launch intent if a receipt write is interrupted.
          const target = first ? intentPath : `${intentPath}.next`;
          await writeFile(target, JSON.stringify(intent), {
            mode: 0o600,
            flag: "wx",
          });
          if (!first) await rename(target, intentPath);
        },
      });
      console.log("Migration task completed with exit code 0.");
    } else {
      const intent = JSON.parse(await readFile(intentPath, "utf8"));
      const count = await cleanupMigration({ context, intent, aws: awsCli });
      console.log(
        `Migration cleanup verified: ${count} discovered task(s) stopped.`,
      );
    }
  } catch (error) {
    if (error instanceof MigrationCheckError) console.error(error.message);
    console.error(
      "Migration stage failed. Check task state and complete runtime cleanup before ending the session.",
    );
    process.exitCode = 1;
  }
}

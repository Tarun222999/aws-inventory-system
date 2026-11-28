import { appendFile, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import {
  account,
  region,
  cluster,
  services,
  families,
  appGroup,
  albGroup,
  dbGroup,
  dbName,
  dbArn,
  zone,
  origin,
  check,
  stateResources,
  awsJson,
  terraform,
  checkCaller,
  taskArnValid,
  familyOf,
  RuntimeCheckError,
} from "./runtime-control.mjs";
import { validateRuntimeDestroy } from "./validate-runtime-destroy.mjs";

export async function stopRuntimeCompute(aws, sleep = delay, polls = 36) {
  const names = services.map((name) => `order-platform-phase9-${name}`);
  const known = new Set();
  for (let index = 0; index < polls; index++) {
    const response = await aws("ecs", "describe-services", {
      cluster,
      services: names,
      include: ["TAGS"],
    });
    check(
      (response.failures ?? []).every(({ reason }) => reason === "MISSING"),
      "cleanup service lookup",
    );
    check(Array.isArray(response.services), "cleanup services response");
    let zero = true;
    for (const service of response.services) {
      check(
        names.includes(service.serviceName) && service.clusterArn === cluster,
        "cleanup service scope",
      );
      if (service.status === "INACTIVE") continue;
      check(
        service.tags?.some(
          ({ key, value }) =>
            key === "Project" && value === "aws-order-platform",
        ),
        "cleanup live project tag",
      );
      zero &&=
        service.desiredCount === 0 &&
        service.runningCount === 0 &&
        service.pendingCount === 0;
      if (service.desiredCount !== 0)
        await aws("ecs", "update-service", {
          cluster,
          service: service.serviceName,
          desiredCount: 0,
        });
    }
    const found = await aws("ecs", "list-tasks", { cluster });
    check(
      Array.isArray(found.taskArns) &&
        found.taskArns.every(taskArnValid) &&
        !found.nextToken,
      "cleanup task discovery",
    );
    found.taskArns.forEach((arn) => known.add(arn));
    let stopped = true;
    for (const arn of known) {
      const result = await aws("ecs", "describe-tasks", {
        cluster,
        tasks: [arn],
      });
      if (
        result.tasks?.length === 0 &&
        result.failures?.length > 0 &&
        result.failures.every(({ reason }) => reason === "MISSING")
      ) {
        // A newly launched task can be visible to ListTasks before DescribeTasks.
        stopped = false;
        continue;
      }
      check(
        (result.failures ?? []).length === 0 && result.tasks?.length === 1,
        "cleanup task observation",
      );
      const task = result.tasks[0];
      check(
        task.taskArn === arn &&
          task.clusterArn === cluster &&
          !!familyOf(task.taskDefinitionArn),
        "cleanup task family",
      );
      if (task.lastStatus !== "STOPPED") {
        stopped = false;
        if (task.desiredStatus !== "STOPPED")
          await aws("ecs", "stop-task", {
            cluster,
            task: arn,
            reason: "Learning runtime full cleanup",
          });
      }
    }
    if (zero && stopped && found.taskArns.length === 0) return;
    await sleep(10000);
  }
  check(false, "compute stop verification timeout");
}

export async function verifyRuntimeAbsent({
  aws,
  dns,
  secretArns = [],
  sleep = delay,
  polls = 30,
}) {
  let remaining = [];
  for (let index = 0; index < polls; index++) {
    remaining = [];
    const serviceResponse = await aws("ecs", "describe-services", {
      cluster,
      services: services.map((name) => `order-platform-phase9-${name}`),
    });
    check(
      (serviceResponse.failures ?? []).every(
        ({ reason }) => reason === "MISSING",
      ) && Array.isArray(serviceResponse.services),
      "post-cleanup service observation",
    );
    if (
      serviceResponse.services.some(
        (service) =>
          service.status !== "INACTIVE" ||
          service.runningCount > 0 ||
          service.pendingCount > 0,
      )
    )
      remaining.push("services");
    const tasks = await aws("ecs", "list-tasks", { cluster });
    check(
      Array.isArray(tasks.taskArns) && !tasks.nextToken,
      "post-cleanup task response",
    );
    if (tasks.taskArns.length) remaining.push("cluster tasks");
    // The default list filters by desired RUNNING, so inspect desired STOPPED
    // too: a task can still be stopping/deprovisioning and incur runtime cost.
    const stopping = await aws("ecs", "list-tasks", {
      cluster,
      desiredStatus: "STOPPED",
    });
    check(
      Array.isArray(stopping.taskArns) &&
        stopping.taskArns.every(taskArnValid) &&
        !stopping.nextToken,
      "post-cleanup stopping task response",
    );
    for (let offset = 0; offset < stopping.taskArns.length; offset += 100) {
      const batch = stopping.taskArns.slice(offset, offset + 100);
      const stopped = await aws("ecs", "describe-tasks", {
        cluster,
        tasks: batch,
      });
      check(
        (stopped.failures ?? []).length === 0 &&
          stopped.tasks?.length === batch.length &&
          stopped.tasks.every(
            (task) =>
              task.clusterArn === cluster && batch.includes(task.taskArn),
          ),
        "post-cleanup stopped task observation",
      );
      if (stopped.tasks.some(({ lastStatus }) => lastStatus !== "STOPPED"))
        remaining.push("stopping/deprovisioning tasks");
    }
    const db = await aws("rds", "describe-db-instances", {});
    check(Array.isArray(db.DBInstances), "post-cleanup database response");
    if (
      db.DBInstances.some(
        ({ DBInstanceIdentifier, DBInstanceArn }) =>
          DBInstanceIdentifier === dbName || DBInstanceArn === dbArn,
      )
    )
      remaining.push("database");
    const snapshots = await aws("rds", "describe-db-snapshots", {});
    check(
      Array.isArray(snapshots.DBSnapshots),
      "post-cleanup snapshot response",
    );
    if (
      snapshots.DBSnapshots.some(
        ({ DBInstanceIdentifier }) => DBInstanceIdentifier === dbName,
      )
    )
      remaining.push("database snapshots");
    const backups = await aws(
      "rds",
      "describe-db-instance-automated-backups",
      {},
    );
    check(
      Array.isArray(backups.DBInstanceAutomatedBackups),
      "post-cleanup backup response",
    );
    if (
      backups.DBInstanceAutomatedBackups.some(
        ({ DBInstanceIdentifier, DBInstanceArn }) =>
          DBInstanceIdentifier === dbName || DBInstanceArn === dbArn,
      )
    )
      remaining.push("database backups");
    const lb = await aws("elbv2", "describe-load-balancers", {});
    const tg = await aws("elbv2", "describe-target-groups", {});
    check(
      Array.isArray(lb.LoadBalancers) && Array.isArray(tg.TargetGroups),
      "post-cleanup load balancer response",
    );
    if (
      lb.LoadBalancers.some(
        ({ LoadBalancerName }) =>
          LoadBalancerName === "order-platform-phase9-api",
      ) ||
      tg.TargetGroups.some(
        ({ TargetGroupName }) =>
          TargetGroupName === "order-platform-phase9-api",
      )
    )
      remaining.push("load balancer or target group");
    const network = await aws("ec2", "describe-network-interfaces", {
      Filters: [{ Name: "group-id", Values: [appGroup, albGroup, dbGroup] }],
    });
    check(
      Array.isArray(network.NetworkInterfaces),
      "post-cleanup network response",
    );
    if (network.NetworkInterfaces.length)
      remaining.push("runtime network interfaces/public IPv4");
    const logs = await aws("logs", "describe-log-groups", {
      logGroupNamePrefix: "/aws/order-platform/phase9/",
    });
    check(Array.isArray(logs.logGroups), "post-cleanup logs response");
    if (
      logs.logGroups.some(({ logGroupName }) =>
        families.some(
          (name) => logGroupName === `/aws/order-platform/phase9/${name}`,
        ),
      )
    )
      remaining.push("runtime log groups");
    for (const arn of secretArns) {
      check(
        new RegExp(
          `^arn:aws:secretsmanager:${region}:${account}:secret:rds!db-[A-Za-z0-9-]+$`,
        ).test(arn),
        "cleanup secret scope",
      );
      const secret = await aws("secretsmanager", "describe-secret", {
        SecretId: arn,
      });
      if (secret.absent !== true) remaining.push("RDS managed secret");
    }
    if (!(await dns())) remaining.push("API origin DNS record");
    if (remaining.length === 0)
      return { runtime: "VERIFIED", retained: "PARTIAL" };
    await sleep(10000);
  }
  check(
    false,
    `cleanup remains PARTIAL (${[...new Set(remaining)].join(", ")})`,
  );
}

export async function cleanupRuntime({
  confirmed,
  aws,
  tf,
  read,
  write,
  directory,
  dns,
  sleep = delay,
}) {
  check(
    confirmed === true,
    "explicit disposable database deletion authorization required",
  );
  checkCaller(await aws("sts", "get-caller-identity", {}));
  // Emergency compute stop is deliberate; Terraform will refresh before destroy.
  await stopRuntimeCompute(aws, sleep);
  const initial = JSON.parse(await tf(["show", "-json"]));
  const original = stateResources(initial);
  const secretArns = [...original.values()]
    .filter(({ address }) => address === "aws_db_instance.main")
    .flatMap(({ values }) =>
      (values.master_user_secret ?? []).map(({ secret_arn }) => secret_arn),
    )
    .filter(Boolean);
  const liveDatabases = await aws("rds", "describe-db-instances", {});
  check(
    Array.isArray(liveDatabases.DBInstances),
    "pre-cleanup database metadata",
  );
  for (const database of liveDatabases.DBInstances) {
    if (
      database.DBInstanceArn === dbArn &&
      database.MasterUserSecret?.SecretArn
    )
      secretArns.push(database.MasterUserSecret.SecretArn);
  }
  const planPath = join(directory, "runtime-destroy.tfplan");
  await tf([
    "plan",
    "-destroy",
    "-input=false",
    "-lock-timeout=60s",
    "-no-color",
    "-var=service_desired_count=0",
    "-var=enable_operations=false",
    "-var=enable_report_schedule=false",
    `-out=${planPath}`,
  ]);
  const plan = JSON.parse(await tf(["show", "-json", planPath]));
  const deletes = validateRuntimeDestroy(plan, confirmed);
  await write(
    join(directory, "runtime-destroy-plan.json"),
    JSON.stringify(plan),
  );
  const fingerprint = createHash("sha256")
    .update(await read(planPath))
    .digest("hex");
  if (deletes) {
    check(
      createHash("sha256")
        .update(await read(planPath))
        .digest("hex") === fingerprint,
      "destroy plan fingerprint",
    );
    await tf([
      "apply",
      "-input=false",
      "-lock-timeout=60s",
      "-no-color",
      planPath,
    ]);
  }
  const after = JSON.parse(await tf(["show", "-json"]));
  check(
    stateResources(after).size === 0,
    "managed runtime remains in Terraform state",
  );
  return verifyRuntimeAbsent({
    aws,
    dns,
    secretArns: [...new Set(secretArns)],
    sleep,
  });
}

export async function dnsAbsent(token, fetcher = fetch) {
  check(
    typeof token === "string" && token.length > 0,
    "cleanup DNS token missing",
  );
  const response = await fetcher(
    `https://api.cloudflare.com/client/v4/zones/${zone}/dns_records?name=${origin}&type=CNAME`,
    {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    },
  );
  check(response.ok, "cleanup DNS lookup failed");
  const body = await response.json();
  check(
    body.success === true &&
      Array.isArray(body.result) &&
      typeof body.result_info?.total_count === "number",
    "cleanup DNS response",
  );
  return body.result.length === 0 && body.result_info.total_count === 0;
}

export async function emergencyStopDatabase(aws, sleep = delay, polls = 18) {
  checkCaller(await aws("sts", "get-caller-identity", {}));
  const response = await aws("rds", "describe-db-instances", {});
  check(Array.isArray(response.DBInstances), "emergency database lookup");
  const matches = response.DBInstances.filter(
    ({ DBInstanceArn }) => DBInstanceArn === dbArn,
  );
  if (matches.length === 0) return "ABSENT";
  check(matches.length === 1, "emergency database identity");
  if (matches[0].DBInstanceStatus === "deleting") return "DELETING";
  const tags = await aws("rds", "list-tags-for-resource", {
    ResourceName: dbArn,
  });
  check(
    tags.TagList?.some(
      ({ Key, Value }) => Key === "Project" && Value === "aws-order-platform",
    ),
    "emergency database project tag",
  );
  if (matches[0].DBInstanceStatus === "available") {
    await aws("rds", "stop-db-instance", { DBInstanceIdentifier: dbName });
  }
  for (let index = 0; index < polls; index++) {
    const current = await aws("rds", "describe-db-instances", {});
    check(
      Array.isArray(current.DBInstances),
      "emergency database verification",
    );
    const instance = current.DBInstances.find(
      ({ DBInstanceArn }) => DBInstanceArn === dbArn,
    );
    if (!instance) return "ABSENT";
    if (instance.DBInstanceStatus === "stopped") return "STOPPED";
    await sleep(10000);
  }
  check(false, "database stop NOT VERIFIED");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  let result = { runtime: "NOT VERIFIED", retained: "PARTIAL" };
  let emergencyDatabase = "NOT REQUIRED";
  try {
    result = await cleanupRuntime({
      confirmed: process.env.CONFIRM_DISPOSABLE_DATABASE === "true",
      aws: awsJson,
      tf: terraform,
      read: readFile,
      write: (path, value) =>
        writeFile(path, value, { mode: 0o600, flag: "wx" }),
      directory: process.env.RUNNER_TEMP,
      dns: () => dnsAbsent(process.env.CLOUDFLARE_API_TOKEN),
    });
    console.log(
      "Runtime cleanup VERIFIED. Retained foundation, ECR images, private objects and state remain intentionally retained; overall PARTIAL.",
    );
  } catch (error) {
    if (error instanceof RuntimeCheckError) console.error(error.message);
    if (process.env.CONFIRM_DISPOSABLE_DATABASE === "true") {
      try {
        emergencyDatabase = await emergencyStopDatabase(awsJson);
      } catch {
        emergencyDatabase = "NOT VERIFIED";
      }
    }
    console.error(
      "Runtime cleanup NOT VERIFIED. Use the cleanup workflow or documented emergency recovery; do not assume billing stopped.",
    );
    process.exitCode = 1;
  } finally {
    if (process.env.GITHUB_STEP_SUMMARY)
      await appendFile(
        process.env.GITHUB_STEP_SUMMARY,
        `\n### Runtime cleanup\n- Account/Region: ${account} / ${region}\n- Checked at: ${new Date().toISOString()}\n- Runtime: ${result.runtime}\n- Emergency database fallback: ${emergencyDatabase}\n- A STOPPED database still incurs storage/backup costs and automatically restarts within seven days; review immediately.\n- Overall: PARTIAL (retained foundation, images, private objects and state)\n- Retention review: December 4, 2026 or next AWS session, whichever is sooner; review before extending.\n`,
      );
  }
}

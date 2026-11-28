import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanupMigration,
  migrationContext,
  runMigration,
  verifyDatabaseSecret,
} from "./runtime-migration.mjs";

const account = "992382645171";
const region = "ap-south-1";
const cluster = `arn:aws:ecs:${region}:${account}:cluster/order-platform-phase4-cluster`;
const dbArn = `arn:aws:rds:${region}:${account}:db:order-platform-phase9-postgres`;
const secretArn = `arn:aws:secretsmanager:${region}:${account}:secret:rds!db-example-abcdef`;
const definition = `arn:aws:ecs:${region}:${account}:task-definition/order-platform-phase9-migrations:7`;
const taskArn = `arn:aws:ecs:${region}:${account}:task/order-platform-phase4-cluster/${"a".repeat(32)}`;
const host =
  "order-platform-phase9-postgres.example.ap-south-1.rds.amazonaws.com";
const digest = `sha256:${"a".repeat(64)}`;
const noSleep = async () => {};

function fixture() {
  const state = {
    values: {
      outputs: {
        aws_account_id: { value: account },
        aws_region: { value: region },
        migration_task_definition_arn: { value: definition },
        task_network_configuration: {
          value: {
            subnets: ["subnet-022206a94faffa567", "subnet-03d602d500bb7f64a"],
            security_groups: ["sg-09ee205b5eb8a0727"],
            assign_public_ip: true,
          },
        },
      },
      root_module: {
        resources: [
          {
            address: "aws_ecs_task_definition.migrations",
            values: { arn: definition },
          },
          {
            address: "aws_db_instance.main",
            values: {
              arn: dbArn,
              address: host,
              master_user_secret: [{ secret_arn: secretArn }],
            },
          },
        ],
      },
    },
  };
  const context = migrationContext(state, "123", "1");
  const database = {
    DBInstances: [
      {
        DBInstanceArn: dbArn,
        DBInstanceStatus: "available",
        MasterUserSecret: { SecretArn: secretArn, SecretStatus: "active" },
        Endpoint: { Address: host, Port: 5432 },
        PubliclyAccessible: false,
        StorageEncrypted: true,
      },
    ],
  };
  const secret = {
    ARN: secretArn,
    Tags: [
      { Key: "aws:secretsmanager:owningService", Value: "rds" },
      { Key: "aws:rds:primaryDBInstanceArn", Value: dbArn },
    ],
  };
  const task = {
    taskArn,
    clusterArn: cluster,
    taskDefinitionArn: definition,
    startedBy: context.startedBy,
    launchType: "FARGATE",
    lastStatus: "STOPPED",
    stopCode: "EssentialContainerExited",
    containers: [{ name: "migrations", lastStatus: "STOPPED", exitCode: 0 }],
  };
  const services = {
    services: ["api", "worker", "publisher"].map((name) => ({
      serviceName: `order-platform-phase9-${name}`,
      clusterArn: cluster,
      desiredCount: 0,
      runningCount: 0,
      pendingCount: 0,
    })),
  };
  const calls = [];
  const saved = [];
  const responses = {
    "describe-db-instances": database,
    "describe-secret": secret,
    "describe-services": services,
    "run-task": { tasks: [task], failures: [] },
    "describe-tasks": { tasks: [task], failures: [] },
    "list-tasks": { taskArns: [] },
    "stop-task": {},
  };
  const aws = async (service, operation, request) => {
    calls.push({ service, operation, request });
    assert.ok(operation in responses, `Unexpected API ${operation}`);
    const value = responses[operation];
    if (value instanceof Error) throw value;
    return typeof value === "function" ? value(request) : value;
  };
  const options = {
    state,
    context,
    digest,
    aws,
    sleep: noSleep,
    polls: 2,
    save: async (intent, first) =>
      saved.push({ intent: JSON.parse(JSON.stringify(intent)), first }),
    verifyTasks: async (actualState, actualDigest) => {
      assert.equal(actualState, state);
      assert.equal(actualDigest, digest);
    },
  };
  return {
    state,
    context,
    task,
    services,
    database,
    secret,
    calls,
    responses,
    saved,
    options,
    aws,
  };
}

test("accepts exact state network and migration revision", () => {
  const { context } = fixture();
  assert.equal(context.definition, definition);
  assert.equal(context.startedBy, "p10m-123-1");
});
for (const [name, mutate] of Object.entries({
  account: (state) => {
    state.values.outputs.aws_account_id.value = "other";
  },
  region: (state) => {
    state.values.outputs.aws_region.value = "us-east-1";
  },
  revision: (state) => {
    state.values.outputs.migration_task_definition_arn.value = "latest";
  },
  subnet: (state) => {
    state.values.outputs.task_network_configuration.value.subnets = ["other"];
  },
  securityGroup: (state) => {
    state.values.outputs.task_network_configuration.value.security_groups = [
      "other",
    ];
  },
  publicIp: (state) => {
    state.values.outputs.task_network_configuration.value.assign_public_ip = false;
  },
}))
  test(`rejects invalid context ${name}`, () => {
    const { state } = fixture();
    mutate(state);
    assert.throws(
      () => migrationContext(state, "123", "1"),
      /Migration check failed/,
    );
  });

test("reads metadata only and verifies owning database", async () => {
  const { context, aws, calls } = fixture();
  await verifyDatabaseSecret(context, aws);
  assert.deepEqual(
    calls.map(({ operation }) => operation),
    ["describe-db-instances", "describe-secret"],
  );
});
for (const [name, mutate] of Object.entries({
  "missing ownership tag": ({ secret }) => {
    secret.Tags.pop();
  },
  "wrong owning service": ({ secret }) => {
    secret.Tags[0].Value = "other";
  },
  "wrong owning database": ({ secret }) => {
    secret.Tags[1].Value = "other";
  },
  "duplicate ownership tag": ({ secret }) => {
    secret.Tags.push(secret.Tags[0]);
  },
  "scheduled deletion": ({ secret }) => {
    secret.DeletedDate = "date";
  },
  "secret mismatch": ({ database }) => {
    database.DBInstances[0].MasterUserSecret.SecretArn = "other";
  },
  "database not available": ({ database }) => {
    database.DBInstances[0].DBInstanceStatus = "starting";
  },
  "public database": ({ database }) => {
    database.DBInstances[0].PubliclyAccessible = true;
  },
}))
  test(`prevents launch for ${name}`, async () => {
    const value = fixture();
    mutate(value);
    await assert.rejects(runMigration(value.options), /Migration check failed/);
    assert.ok(!value.calls.some(({ operation }) => operation === "run-task"));
    assert.equal(value.saved.length, 0);
  });

test("launches one exact revision without overrides and records intent first", async () => {
  const value = fixture();
  const aws = value.options.aws;
  value.options.aws = async (...args) => {
    if (args[1] === "run-task")
      assert.deepEqual(value.saved, [
        {
          first: true,
          intent: {
            definition,
            startedBy: value.context.startedBy,
            taskArns: [],
          },
        },
      ]);
    return aws(...args);
  };
  assert.equal(await runMigration(value.options), taskArn);
  const request = value.calls.find(
    ({ operation }) => operation === "run-task",
  ).request;
  assert.equal(request.taskDefinition, definition);
  assert.equal(request.cluster, cluster);
  assert.equal(request.count, 1);
  assert.equal(request.launchType, "FARGATE");
  assert.equal(
    request.networkConfiguration.awsvpcConfiguration.assignPublicIp,
    "ENABLED",
  );
  assert.ok(!("overrides" in request));
  assert.deepEqual(value.saved[1].intent.taskArns, [taskArn]);
});
test("task verification failure prevents launch", async () => {
  const value = fixture();
  value.options.verifyTasks = async () => {
    throw new Error("task mismatch");
  };
  await assert.rejects(runMigration(value.options), /task mismatch/);
  assert.equal(value.saved.length, 0);
});
test("nonzero service capacity prevents launch", async () => {
  const value = fixture();
  value.services.services[0].desiredCount = 1;
  await assert.rejects(
    runMigration(value.options),
    /services must remain at zero/,
  );
  assert.equal(value.saved.length, 0);
});
test("failed launch is rejected", async () => {
  const value = fixture();
  value.responses["run-task"] = {
    tasks: [],
    failures: [{ reason: "capacity" }],
  };
  await assert.rejects(runMigration(value.options), /task launch/);
});
test("lost RunTask response preserves launch intent for discovery", async () => {
  const value = fixture();
  value.responses["run-task"] = new Error("response lost");
  await assert.rejects(runMigration(value.options), /response lost/);
  assert.equal(value.saved[0].intent.startedBy, value.context.startedBy);
});
for (const [name, mutate] of Object.entries({
  "nonzero exit": (task) => {
    task.containers[0].exitCode = 1;
  },
  "missing exit": (task) => {
    delete task.containers[0].exitCode;
  },
  "failed startup": (task) => {
    task.stopCode = "TaskFailedToStart";
  },
  "wrong task revision": (task) => {
    task.taskDefinitionArn += "1";
  },
}))
  test(`rejects ${name}`, async () => {
    const value = fixture();
    mutate(value.task);
    await assert.rejects(runMigration(value.options), /Migration check failed/);
  });
test("task polling times out rather than reporting success", async () => {
  const value = fixture();
  value.task.lastStatus = "RUNNING";
  await assert.rejects(runMigration(value.options), /task timeout/);
});
test("retries initially missing task observation", async () => {
  const value = fixture();
  let reads = 0;
  value.responses["describe-tasks"] = () =>
    ++reads === 1
      ? { tasks: [], failures: [{ reason: "MISSING" }] }
      : { tasks: [value.task] };
  assert.equal(await runMigration(value.options), taskArn);
  assert.equal(reads, 2);
});

function cleanupOptions(value, taskArns = [taskArn]) {
  return {
    context: value.context,
    intent: { definition, startedBy: value.context.startedBy, taskArns },
    aws: value.aws,
    sleep: noSleep,
    polls: 2,
  };
}
test("cleanup verifies stopped task without requesting another stop", async () => {
  const value = fixture();
  assert.equal(await cleanupMigration(cleanupOptions(value)), 1);
  assert.ok(!value.calls.some(({ operation }) => operation === "stop-task"));
});
test("cleanup discovers a task after a lost launch response and waits for STOPPED", async () => {
  const value = fixture();
  value.task.lastStatus = "RUNNING";
  value.responses["list-tasks"] = { taskArns: [taskArn] };
  value.responses["stop-task"] = () => {
    value.task.lastStatus = "STOPPED";
    return {};
  };
  assert.equal(await cleanupMigration(cleanupOptions(value, [])), 1);
  assert.equal(
    value.calls.filter(({ operation }) => operation === "stop-task").length,
    1,
  );
});
test("cleanup rejects another run's task without stopping it", async () => {
  const value = fixture();
  value.task.startedBy = "another-run";
  await assert.rejects(
    cleanupMigration(cleanupOptions(value)),
    /migration task identity/,
  );
  assert.ok(!value.calls.some(({ operation }) => operation === "stop-task"));
});
test("cleanup reports failure if STOPPED cannot be verified", async () => {
  const value = fixture();
  value.task.lastStatus = "RUNNING";
  await assert.rejects(
    cleanupMigration(cleanupOptions(value)),
    /could not verify STOPPED/,
  );
});
test("cleanup rejects an untrusted task ARN before calls", async () => {
  const value = fixture();
  await assert.rejects(
    cleanupMigration(cleanupOptions(value, ["other-account"])),
    /cleanup intent/,
  );
  assert.equal(value.calls.length, 0);
});
test("cleanup discovery failures remain failures", async () => {
  const value = fixture();
  value.responses["list-tasks"] = new Error("AWS unavailable");
  await assert.rejects(
    cleanupMigration(cleanupOptions(value)),
    /AWS unavailable/,
  );
});

test("intent persistence failure prevents task launch", async () => {
  const value = fixture();
  value.options.save = async () => {
    throw new Error("disk unavailable");
  };
  await assert.rejects(runMigration(value.options), /disk unavailable/);
  assert.ok(!value.calls.some(({ operation }) => operation === "run-task"));
});

test("receipt failure leaves initial intent usable for cleanup discovery", async () => {
  const value = fixture();
  const originalSave = value.options.save;
  value.options.save = async (intent, first) => {
    if (!first) throw new Error("receipt unavailable");
    await originalSave(intent, first);
  };
  await assert.rejects(runMigration(value.options), /receipt unavailable/);
  value.responses["list-tasks"] = { taskArns: [taskArn] };
  assert.equal(
    await cleanupMigration({
      ...cleanupOptions(value),
      intent: value.saved[0].intent,
    }),
    1,
  );
});

test("cleanup rejects a different task definition without stopping it", async () => {
  const value = fixture();
  value.task.taskDefinitionArn += "1";
  await assert.rejects(
    cleanupMigration(cleanupOptions(value)),
    /migration task identity/,
  );
  assert.ok(!value.calls.some(({ operation }) => operation === "stop-task"));
});

test("cleanup does not claim success on incomplete discovery", async () => {
  const value = fixture();
  value.responses["list-tasks"] = { taskArns: [], nextToken: "more" };
  await assert.rejects(
    cleanupMigration(cleanupOptions(value)),
    /cleanup discovery/,
  );
});

test("cleanup retries a temporarily missing task", async () => {
  const value = fixture();
  let reads = 0;
  value.responses["describe-tasks"] = () =>
    ++reads === 1
      ? { tasks: [], failures: [{ reason: "MISSING" }] }
      : { tasks: [value.task] };
  assert.equal(await cleanupMigration(cleanupOptions(value)), 1);
  assert.ok(reads >= 2);
});

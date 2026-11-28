import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { Buffer } from "node:buffer";
import { validateRuntimeDestroy } from "./validate-runtime-destroy.mjs";
import {
  stopRuntimeCompute,
  verifyRuntimeAbsent,
  cleanupRuntime,
  dnsAbsent,
  emergencyStopDatabase,
} from "./runtime-cleanup.mjs";
import {
  addresses,
  account,
  region,
  cluster,
  dbArn,
  dbName,
  services,
  origin,
  zone,
} from "./runtime-control.mjs";

const clone = (value) => JSON.parse(JSON.stringify(value));
const noSleep = async () => {};
const secretArn = `arn:aws:secretsmanager:${region}:${account}:secret:rds!db-example-abcdef`;

function destroyFixture(partial = false) {
  const entries = addresses
    .map((address) => {
      const name = address.split(".")[1];
      const values = { region, tags_all: { Project: "aws-order-platform" } };
      if (address.startsWith("aws_ecs_service."))
        Object.assign(values, {
          name: `order-platform-phase9-${name}`,
          cluster,
          id: `arn:aws:ecs:${region}:${account}:service/order-platform-phase4-cluster/order-platform-phase9-${name}`,
        });
      else if (address.startsWith("aws_ecs_task_definition."))
        values.arn = `arn:aws:ecs:${region}:${account}:task-definition/order-platform-phase9-${name}:7`;
      else if (address.startsWith("aws_cloudwatch_log_group."))
        values.name = `/aws/order-platform/phase9/${name}`;
      else if (address === "aws_db_instance.main")
        Object.assign(values, {
          arn: dbArn,
          identifier: dbName,
          db_name: "order_platform",
          engine: "postgres",
          skip_final_snapshot: true,
          delete_automated_backups: true,
          backup_retention_period: 0,
          deletion_protection: false,
          master_user_secret: [{ secret_arn: secretArn }],
        });
      else if (address === "cloudflare_dns_record.api_origin")
        Object.assign(values, { zone_id: zone, name: origin, type: "CNAME" });
      else {
        const path = {
          "aws_lb.api": "loadbalancer/app/order-platform-phase9-api/abcdef",
          "aws_lb_target_group.api":
            "targetgroup/order-platform-phase9-api/abcdef",
          "aws_lb_listener.https":
            "listener/app/order-platform-phase9-api/abcdef/123abc",
          "aws_lb_listener_rule.api_origin":
            "listener-rule/app/order-platform-phase9-api/abcdef/123abc/456def",
        }[address];
        values.arn = `arn:aws:elasticloadbalancing:${region}:${account}:${path}`;
      }
      return {
        address,
        mode: "managed",
        type: address.split(".")[0],
        provider_name: `registry.terraform.io/${address.startsWith("cloudflare_") ? "cloudflare/cloudflare" : "hashicorp/aws"}`,
        values,
      };
    })
    .filter((resource, index) => !partial || index < 2);
  const state = {
    values: {
      outputs: {
        aws_account_id: { value: account },
        aws_region: { value: region },
      },
      root_module: { resources: entries },
    },
  };
  const plan = {
    format_version: "1.2",
    terraform_version: "1.16.4",
    complete: true,
    errored: false,
    applyable: true,
    prior_state: clone(state),
    planned_values: { root_module: { resources: [] } },
    resource_changes: entries.map(({ values, ...resource }) => ({
      ...resource,
      change: { actions: ["delete"], before: clone(values), after: null },
    })),
  };
  return { state, plan };
}

test("validates exact full and partial disposable destroy plans", () => {
  assert.equal(validateRuntimeDestroy(destroyFixture().plan, true), 17);
  assert.equal(validateRuntimeDestroy(destroyFixture(true).plan, true), 2);
});
test("refuses destruction without explicit database deletion authorization", () => {
  assert.throws(
    () => validateRuntimeDestroy(destroyFixture().plan, false),
    /explicit disposable/,
  );
});

test("accepts known destroy-time unknown variable checks", () => {
  const { plan } = destroyFixture(true);
  plan.checks = [
    "app_image_digest",
    "operations_email",
    "service_desired_count",
  ].map((name) => ({ status: "unknown", address: { kind: "var", name } }));
  assert.equal(validateRuntimeDestroy(plan, true), 2);
});
for (const item of [
  { status: "fail", address: { kind: "var", name: "app_image_digest" } },
  { status: "unknown", address: { kind: "var", name: "other" } },
  {
    status: "unknown",
    address: { kind: "resource", name: "app_image_digest" },
  },
  {
    status: "unknown",
    address: { kind: "var", name: "app_image_digest" },
    instances: [{ status: "fail" }],
  },
])
  test(`rejects unreviewed destroy check ${JSON.stringify(item)}`, () => {
    const { plan } = destroyFixture(true);
    plan.checks = [item];
    assert.throws(
      () => validateRuntimeDestroy(plan, true),
      /destroy plan checks/,
    );
  });
for (const [label, mutate] of Object.entries({
  "retained bucket": ({ plan }) => {
    plan.prior_state.values.root_module.resources.push({
      address: "aws_s3_bucket.retained",
      mode: "managed",
    });
  },
  "extra IAM resource": ({ plan }) => {
    plan.resource_changes.push({
      address: "aws_iam_role.extra",
      mode: "managed",
      change: { actions: ["delete"] },
    });
  },
  create: ({ plan }) => {
    plan.resource_changes[0].change.actions = ["create"];
  },
  update: ({ plan }) => {
    plan.resource_changes[0].change.actions = ["update"];
  },
  replacement: ({ plan }) => {
    plan.resource_changes[0].change.actions = ["delete", "create"];
  },
  import: ({ plan }) => {
    plan.resource_changes[0].change.importing = { id: "other" };
  },
  "different database": ({ plan }) => {
    plan.prior_state.values.root_module.resources.find(
      ({ address }) => address === "aws_db_instance.main",
    ).values.identifier = "retained-database";
  },
  "snapshot setting": ({ plan }) => {
    plan.prior_state.values.root_module.resources.find(
      ({ address }) => address === "aws_db_instance.main",
    ).values.skip_final_snapshot = false;
  },
  "missing project tag": ({ plan }) => {
    plan.prior_state.values.root_module.resources[0].values.tags_all = {};
  },
  "different Region": ({ plan }) => {
    plan.prior_state.values.outputs.aws_region.value = "other";
  },
  "DNS zone": ({ plan }) => {
    plan.prior_state.values.root_module.resources.find(
      ({ address }) => address === "cloudflare_dns_record.api_origin",
    ).values.zone_id = "other";
  },
  "planned managed residue": ({ plan }) => {
    plan.planned_values.root_module.resources.push({
      mode: "managed",
      address: "aws_db_instance.main",
    });
  },
  "missing delete": ({ plan }) => {
    plan.resource_changes.pop();
  },
  "incomplete plan": ({ plan }) => {
    plan.complete = false;
  },
}))
  test(`blocks destroy ${label}`, () => {
    const value = destroyFixture();
    mutate(value);
    assert.throws(
      () => validateRuntimeDestroy(value.plan, true),
      /Runtime check failed/,
    );
  });

function awsFixture() {
  const responses = {
    "get-caller-identity": {
      Account: account,
      Arn: `arn:aws:sts::${account}:assumed-role/order-platform-github-runtime-deploy/test`,
    },
    "describe-services": {
      services: [],
      failures: services.map(() => ({ reason: "MISSING" })),
    },
    "list-tasks": { taskArns: [] },
    "describe-db-instances": { DBInstances: [] },
    "describe-db-snapshots": { DBSnapshots: [] },
    "describe-db-instance-automated-backups": {
      DBInstanceAutomatedBackups: [],
    },
    "describe-load-balancers": { LoadBalancers: [] },
    "describe-target-groups": { TargetGroups: [] },
    "describe-network-interfaces": { NetworkInterfaces: [] },
    "describe-log-groups": { logGroups: [] },
    "describe-secret": { absent: true },
  };
  const calls = [];
  const aws = async (service, operation, request) => {
    calls.push({ service, operation, request });
    assert.ok(operation in responses, `Unexpected operation ${operation}`);
    const value = responses[operation];
    if (value instanceof Error) throw value;
    return typeof value === "function" ? value(request) : value;
  };
  return { responses, calls, aws };
}

test("requires verified STOPPED after requesting compute shutdown", async () => {
  const value = awsFixture();
  const service = {
    serviceName: "order-platform-phase9-api",
    clusterArn: cluster,
    status: "ACTIVE",
    desiredCount: 1,
    runningCount: 1,
    pendingCount: 0,
    tags: [{ key: "Project", value: "aws-order-platform" }],
  };
  value.responses["describe-services"] = { services: [service] };
  const taskArn = `arn:aws:ecs:${region}:${account}:task/order-platform-phase4-cluster/${"a".repeat(32)}`;
  const task = {
    taskArn,
    clusterArn: cluster,
    taskDefinitionArn: `arn:aws:ecs:${region}:${account}:task-definition/order-platform-phase9-api:7`,
    lastStatus: "RUNNING",
    desiredStatus: "RUNNING",
  };
  value.responses["list-tasks"] = () => ({
    taskArns: task.lastStatus === "STOPPED" ? [] : [taskArn],
  });
  value.responses["describe-tasks"] = { tasks: [task] };
  value.responses["update-service"] = () => {
    service.desiredCount = 0;
    return {};
  };
  value.responses["stop-task"] = () => {
    task.lastStatus = "STOPPED";
    service.runningCount = 0;
    return {};
  };
  await stopRuntimeCompute(value.aws, noSleep, 3);
  assert.equal(
    value.calls.filter(({ operation }) => operation === "stop-task").length,
    1,
  );
  assert.ok(
    value.calls.some(({ operation }) => operation === "describe-tasks"),
  );
});
test("refuses to stop a service without the project tag", async () => {
  const value = awsFixture();
  value.responses["describe-services"] = {
    services: [
      {
        serviceName: "order-platform-phase9-api",
        clusterArn: cluster,
        status: "ACTIVE",
        tags: [],
      },
    ],
  };
  await assert.rejects(
    stopRuntimeCompute(value.aws, noSleep, 1),
    /live project tag/,
  );
  assert.ok(
    !value.calls.some(({ operation }) => operation === "update-service"),
  );
});
test("AWS absence checks return runtime VERIFIED but retention PARTIAL", async () => {
  const { aws } = awsFixture();
  assert.deepEqual(
    await verifyRuntimeAbsent({
      aws,
      dns: async () => true,
      secretArns: [secretArn],
      sleep: noSleep,
      polls: 1,
    }),
    { runtime: "VERIFIED", retained: "PARTIAL" },
  );
});
for (const [label, operation, response] of [
  [
    "database",
    "describe-db-instances",
    { DBInstances: [{ DBInstanceIdentifier: dbName }] },
  ],
  [
    "snapshot",
    "describe-db-snapshots",
    { DBSnapshots: [{ DBInstanceIdentifier: dbName }] },
  ],
  [
    "backup",
    "describe-db-instance-automated-backups",
    { DBInstanceAutomatedBackups: [{ DBInstanceIdentifier: dbName }] },
  ],
  [
    "ALB",
    "describe-load-balancers",
    { LoadBalancers: [{ LoadBalancerName: "order-platform-phase9-api" }] },
  ],
  [
    "target group",
    "describe-target-groups",
    { TargetGroups: [{ TargetGroupName: "order-platform-phase9-api" }] },
  ],
  [
    "network interface",
    "describe-network-interfaces",
    { NetworkInterfaces: [{ NetworkInterfaceId: "eni-example" }] },
  ],
  [
    "logs",
    "describe-log-groups",
    { logGroups: [{ logGroupName: "/aws/order-platform/phase9/api" }] },
  ],
  ["secret", "describe-secret", { ARN: secretArn }],
])
  test(`residual ${label} prevents VERIFIED cleanup`, async () => {
    const { aws, responses } = awsFixture();
    responses[operation] = response;
    await assert.rejects(
      verifyRuntimeAbsent({
        aws,
        dns: async () => true,
        secretArns: [secretArn],
        sleep: noSleep,
        polls: 1,
      }),
      /PARTIAL/,
    );
  });
test("remaining DNS prevents VERIFIED cleanup", async () => {
  const { aws } = awsFixture();
  await assert.rejects(
    verifyRuntimeAbsent({
      aws,
      dns: async () => false,
      sleep: noSleep,
      polls: 1,
    }),
    /PARTIAL/,
  );
});
test("access denied is not treated as resource absence", async () => {
  const { aws, responses } = awsFixture();
  responses["describe-db-instances"] = new Error("AccessDenied");
  await assert.rejects(
    verifyRuntimeAbsent({
      aws,
      dns: async () => true,
      sleep: noSleep,
      polls: 1,
    }),
    /AccessDenied/,
  );
});
test("DNS verification requires an authenticated successful empty result", async () => {
  assert.equal(
    await dnsAbsent("test-token", async (url, options) => {
      assert.equal(options.headers.Authorization, "Bearer test-token");
      assert.equal(options.redirect, "error");
      assert.ok(url.includes(`zones/${zone}/dns_records`));
      return {
        ok: true,
        json: async () => ({
          success: true,
          result: [],
          result_info: { total_count: 0 },
        }),
      };
    }),
    true,
  );
  await assert.rejects(
    dnsAbsent("test-token", async () => ({ ok: false })),
    /DNS lookup failed/,
  );
});

function driverFixture() {
  const value = awsFixture();
  const { state, plan } = destroyFixture();
  const calls = [];
  let shows = 0;
  const tf = async (args) => {
    calls.push(args);
    if (args[0] === "show" && args.length === 3) return JSON.stringify(plan);
    if (args[0] === "show") return JSON.stringify(shows++ === 0 ? state : {});
    return "";
  };
  const options = {
    confirmed: true,
    aws: value.aws,
    tf,
    read: async () => Buffer.from("dummy-plan"),
    write: async () => {},
    directory: "/fake-runner",
    dns: async () => true,
    sleep: noSleep,
  };
  return { ...value, state, plan, tfCalls: calls, options };
}
test("driver stops compute, applies exact validated destroy plan and verifies absence", async () => {
  const value = driverFixture();
  assert.equal((await cleanupRuntime(value.options)).runtime, "VERIFIED");
  assert.ok(
    value.tfCalls.find((args) => args[0] === "plan").includes("-destroy"),
  );
  assert.ok(
    value.tfCalls
      .find((args) => args[0] === "apply")
      .at(-1)
      .endsWith("runtime-destroy.tfplan"),
  );
  assert.ok(!value.tfCalls.some((args) => args.includes("-auto-approve")));
});
test("driver denies all calls without deletion confirmation", async () => {
  const value = driverFixture();
  value.options.confirmed = false;
  await assert.rejects(cleanupRuntime(value.options), /explicit disposable/);
  assert.equal(value.calls.length, 0);
  assert.equal(value.tfCalls.length, 0);
});
test("driver rejects another AWS account before stopping anything", async () => {
  const value = driverFixture();
  value.responses["get-caller-identity"].Account = "other";
  await assert.rejects(cleanupRuntime(value.options), /deployment identity/);
  assert.equal(value.calls.length, 1);
});
test("invalid destroy plan cannot reach apply", async () => {
  const value = driverFixture();
  value.plan.resource_changes[0].change.actions = ["create"];
  await assert.rejects(cleanupRuntime(value.options), /destroy-only/);
  assert.ok(!value.tfCalls.some((args) => args[0] === "apply"));
});
test("modified saved destroy plan cannot reach apply", async () => {
  const value = driverFixture();
  let reads = 0;
  value.options.read = async () => Buffer.from(String(++reads));
  await assert.rejects(cleanupRuntime(value.options), /fingerprint/);
  assert.ok(!value.tfCalls.some((args) => args[0] === "apply"));
});
test("cleanup CLI without confirmation makes no AWS calls and fails closed", () => {
  const result = spawnSync(process.execPath, ["scripts/runtime-cleanup.mjs"], {
    encoding: "utf8",
    env: {
      ...process.env,
      CONFIRM_DISPOSABLE_DATABASE: "false",
      GITHUB_STEP_SUMMARY: "",
    },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /NOT VERIFIED/);
});

test("emergency database fallback only stops the tagged exact database and verifies stopped", async () => {
  const value = awsFixture();
  const database = { DBInstanceArn: dbArn, DBInstanceStatus: "available" };
  value.responses["describe-db-instances"] = { DBInstances: [database] };
  value.responses["list-tags-for-resource"] = {
    TagList: [{ Key: "Project", Value: "aws-order-platform" }],
  };
  value.responses["stop-db-instance"] = () => {
    database.DBInstanceStatus = "stopped";
    return {};
  };
  assert.equal(await emergencyStopDatabase(value.aws, noSleep, 2), "STOPPED");
  assert.equal(
    value.calls.find(({ operation }) => operation === "stop-db-instance")
      .request.DBInstanceIdentifier,
    dbName,
  );
});
test("emergency database fallback refuses an untagged database", async () => {
  const value = awsFixture();
  value.responses["describe-db-instances"] = {
    DBInstances: [{ DBInstanceArn: dbArn, DBInstanceStatus: "available" }],
  };
  value.responses["list-tags-for-resource"] = { TagList: [] };
  await assert.rejects(
    emergencyStopDatabase(value.aws, noSleep, 1),
    /project tag/,
  );
  assert.ok(
    !value.calls.some(({ operation }) => operation === "stop-db-instance"),
  );
});
test("emergency database fallback does not confuse accepted stop with stopped state", async () => {
  const value = awsFixture();
  value.responses["describe-db-instances"] = {
    DBInstances: [{ DBInstanceArn: dbArn, DBInstanceStatus: "stopping" }],
  };
  value.responses["list-tags-for-resource"] = {
    TagList: [{ Key: "Project", Value: "aws-order-platform" }],
  };
  await assert.rejects(
    emergencyStopDatabase(value.aws, noSleep, 1),
    /stop NOT VERIFIED/,
  );
});

test("compute cleanup retries a task temporarily missing from DescribeTasks", async () => {
  const value = awsFixture();
  const taskArn = `arn:aws:ecs:${region}:${account}:task/order-platform-phase4-cluster/${"a".repeat(32)}`;
  let reads = 0;
  value.responses["list-tasks"] = () => ({
    taskArns: reads < 2 ? [taskArn] : [],
  });
  value.responses["describe-tasks"] = () =>
    ++reads === 1
      ? { tasks: [], failures: [{ reason: "MISSING" }] }
      : {
          tasks: [
            {
              taskArn,
              clusterArn: cluster,
              taskDefinitionArn: `arn:aws:ecs:${region}:${account}:task-definition/order-platform-phase9-api:7`,
              lastStatus: "STOPPED",
            },
          ],
        };
  await stopRuntimeCompute(value.aws, noSleep, 3);
  assert.ok(reads >= 2);
});

test("deprovisioning task is not mistaken for zero runtime after desired STOPPED", async () => {
  const value = awsFixture();
  const taskArn = `arn:aws:ecs:${region}:${account}:task/order-platform-phase4-cluster/${"a".repeat(32)}`;
  value.responses["list-tasks"] = (request) => ({
    taskArns: request.desiredStatus === "STOPPED" ? [taskArn] : [],
  });
  value.responses["describe-tasks"] = {
    tasks: [{ taskArn, clusterArn: cluster, lastStatus: "DEPROVISIONING" }],
  };
  await assert.rejects(
    verifyRuntimeAbsent({
      aws: value.aws,
      dns: async () => true,
      sleep: noSleep,
      polls: 1,
    }),
    /stopping\/deprovisioning/,
  );
});

test("historical stopped task metadata does not block runtime cleanup", async () => {
  const value = awsFixture();
  const taskArn = `arn:aws:ecs:${region}:${account}:task/order-platform-phase4-cluster/${"a".repeat(32)}`;
  value.responses["list-tasks"] = (request) => ({
    taskArns: request.desiredStatus === "STOPPED" ? [taskArn] : [],
  });
  value.responses["describe-tasks"] = {
    tasks: [{ taskArn, clusterArn: cluster, lastStatus: "STOPPED" }],
  };
  assert.equal(
    (
      await verifyRuntimeAbsent({
        aws: value.aws,
        dns: async () => true,
        sleep: noSleep,
        polls: 1,
      })
    ).runtime,
    "VERIFIED",
  );
});

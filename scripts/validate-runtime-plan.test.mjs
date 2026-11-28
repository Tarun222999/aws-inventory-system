import assert from "node:assert/strict";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { validateRuntimePlan } from "./validate-runtime-plan.mjs";

const digest = `sha256:${"a".repeat(64)}`;
const account = "992382645171";
const region = "ap-south-1";
const subnets = ["subnet-022206a94faffa567", "subnet-03d602d500bb7f64a"];

function fixture() {
  const resources = [];
  const add = (address, values, unknown = {}) => {
    const dns = address.startsWith("cloudflare_");
    resources.push({
      address,
      mode: "managed",
      type: address.split(".")[0],
      provider_name: dns
        ? "registry.terraform.io/cloudflare/cloudflare"
        : "registry.terraform.io/hashicorp/aws",
      change: {
        actions: ["create"],
        before: null,
        after: {
          ...(dns
            ? {}
            : { region, tags_all: { Project: "aws-order-platform" } }),
          ...values,
        },
        after_unknown: unknown,
      },
    });
  };
  add("aws_db_instance.main", {
    identifier: "order-platform-phase9-postgres",
    engine: "postgres",
    engine_version: "16.14",
    instance_class: "db.t4g.micro",
    allocated_storage: 20,
    max_allocated_storage: 0,
    storage_type: "gp3",
    storage_encrypted: true,
    publicly_accessible: false,
    multi_az: false,
    manage_master_user_password: true,
    backup_retention_period: 0,
    skip_final_snapshot: true,
    delete_automated_backups: true,
    deletion_protection: false,
    monitoring_interval: 0,
    db_subnet_group_name: "order-platform-phase5-db-subnet-group",
    parameter_group_name: "order-platform-phase5-postgres16",
    vpc_security_group_ids: ["sg-065c024612a098e00"],
  });
  for (const name of ["api", "worker", "publisher", "migrations"]) {
    add(`aws_cloudwatch_log_group.${name}`, {
      name: `/aws/order-platform/phase9/${name}`,
      retention_in_days: 1,
      skip_destroy: false,
    });
    add(
      `aws_ecs_task_definition.${name}`,
      {
        family: `order-platform-phase9-${name}`,
        cpu: "256",
        memory: "512",
        network_mode: "awsvpc",
        task_role_arn: `arn:aws:iam::${account}:role/order-platform-phase4-task-role`,
        execution_role_arn: `arn:aws:iam::${account}:role/order-platform-phase4-execution-role`,
        requires_compatibilities: ["FARGATE"],
        runtime_platform: [],
        container_definitions: null,
      },
      { container_definitions: true },
    );
  }
  for (const name of ["api", "worker", "publisher"]) {
    add(`aws_ecs_service.${name}`, {
      name: `order-platform-phase9-${name}`,
      cluster: `arn:aws:ecs:${region}:${account}:cluster/order-platform-phase4-cluster`,
      desired_count: 0,
      launch_type: "FARGATE",
      network_configuration: [
        {
          assign_public_ip: true,
          subnets: [...subnets],
          security_groups: ["sg-09ee205b5eb8a0727"],
        },
      ],
    });
  }
  add("aws_lb.api", {
    name: "order-platform-phase9-api",
    internal: false,
    load_balancer_type: "application",
    enable_deletion_protection: false,
    subnets: [...subnets],
    security_groups: ["sg-037d90e37d307a692"],
  });
  add("aws_lb_target_group.api", {
    name: "order-platform-phase9-api",
    port: 3000,
    protocol: "HTTP",
    target_type: "ip",
    vpc_id: "vpc-01f2e981ee69febad",
  });
  add("aws_lb_listener.https", {
    port: 443,
    protocol: "HTTPS",
    certificate_arn: `arn:aws:acm:${region}:${account}:certificate/53875af6-8342-48b1-aa80-e9f61a38f8e7`,
    ssl_policy: "ELBSecurityPolicy-TLS13-1-2-2021-06",
  });
  add("aws_lb_listener_rule.api_origin", { priority: 100 });
  add("cloudflare_dns_record.api_origin", {
    zone_id: "519fbc35cfb537c354db08f3e2323bb3",
    name: "api-origin.tarunapps.com",
    type: "CNAME",
    proxied: false,
    ttl: 1,
  });
  return {
    format_version: "1.2",
    terraform_version: "1.16.4",
    applyable: true,
    complete: true,
    errored: false,
    checks: [],
    deferred_changes: [],
    action_invocations: [],
    resource_drift: [],
    prior_state: { values: { root_module: { resources: [] } } },
    variables: Object.fromEntries(
      Object.entries({
        aws_account_id: account,
        aws_region: region,
        app_image_digest: digest,
        service_desired_count: 0,
        enable_operations: false,
        enable_report_schedule: false,
      }).map(([key, value]) => [key, { value }]),
    ),
    planned_values: {
      outputs: {
        aws_account_id: { value: account },
        aws_region: { value: region },
      },
      root_module: {
        resources: resources.map(({ address, mode, type }) => ({
          address,
          mode,
          type,
        })),
      },
    },
    resource_changes: resources,
  };
}

const resource = (plan, address) =>
  plan.resource_changes.find((item) => item.address === address);
const after = (plan, address) => resource(plan, address).change.after;

test("accepts the fresh 17-create runtime and explicitly reports deferred container checks", () => {
  assert.deepEqual(validateRuntimePlan(fixture(), digest), {
    resources: 17,
    deferredContainers: 4,
  });
});

test("accepts reordered set values and harmless prior data-source metadata", () => {
  const plan = fixture();
  after(plan, "aws_lb.api").subnets.reverse();
  plan.prior_state.values.root_module.resources.push({
    mode: "data",
    address: "data.aws_region.current",
  });
  assert.equal(validateRuntimePlan(plan, digest).resources, 17);
});

const forbiddenPlans = [
  [
    "unsupported JSON version",
    (p) => {
      p.format_version = "2.0";
    },
  ],
  [
    "different Terraform version",
    (p) => {
      p.terraform_version = "1.17.0";
    },
  ],
  [
    "not applyable",
    (p) => {
      p.applyable = false;
    },
  ],
  [
    "incomplete plan",
    (p) => {
      p.complete = false;
    },
  ],
  [
    "errored plan",
    (p) => {
      p.errored = true;
    },
  ],
  [
    "deferred changes",
    (p) => {
      p.deferred_changes.push({});
    },
  ],
  [
    "action invocation",
    (p) => {
      p.action_invocations.push({});
    },
  ],
  [
    "resource drift",
    (p) => {
      p.resource_drift.push({});
    },
  ],
  [
    "failed check",
    (p) => {
      p.checks.push({ status: "fail" });
    },
  ],
  [
    "unknown check",
    (p) => {
      p.checks.push({ status: "unknown" });
    },
  ],
  [
    "different variable account",
    (p) => {
      p.variables.aws_account_id.value = "111111111111";
    },
  ],
  [
    "different caller account",
    (p) => {
      p.planned_values.outputs.aws_account_id.value = "111111111111";
    },
  ],
  [
    "different Region",
    (p) => {
      p.variables.aws_region.value = "us-east-1";
    },
  ],
  [
    "different image digest",
    (p) => {
      p.variables.app_image_digest.value = `sha256:${"b".repeat(64)}`;
    },
  ],
  [
    "nonzero variable task count",
    (p) => {
      p.variables.service_desired_count.value = 1;
    },
  ],
  [
    "enabled operations",
    (p) => {
      p.variables.enable_operations.value = true;
    },
  ],
  [
    "enabled reporting",
    (p) => {
      p.variables.enable_report_schedule.value = true;
    },
  ],
  [
    "missing variable",
    (p) => {
      delete p.variables.aws_region;
    },
  ],
  [
    "existing root runtime",
    (p) => {
      p.prior_state.values.root_module.resources.push({
        mode: "managed",
        address: "aws_db_instance.main",
      });
    },
  ],
  [
    "existing child runtime",
    (p) => {
      p.prior_state.values.root_module.child_modules = [
        {
          resources: [
            { mode: "managed", address: "module.old.aws_db_instance.main" },
          ],
        },
      ];
    },
  ],
  [
    "unexpected IAM change",
    (p) => {
      p.resource_changes[0].address = "aws_iam_role.unexpected";
    },
  ],
  [
    "extra resource",
    (p) => {
      p.resource_changes.push({ ...p.resource_changes[0] });
    },
  ],
  [
    "missing resource",
    (p) => {
      p.resource_changes.pop();
    },
  ],
  [
    "duplicate resource",
    (p) => {
      p.resource_changes[1] = { ...p.resource_changes[0] };
    },
  ],
  [
    "unlisted planned resource",
    (p) => {
      p.planned_values.root_module.resources.push({
        mode: "managed",
        address: "aws_s3_bucket.private",
      });
    },
  ],
  [
    "different provider",
    (p) => {
      p.resource_changes[0].provider_name = "registry.example.com/other/aws";
    },
  ],
  [
    "resource in other Region",
    (p) => {
      after(p, "aws_db_instance.main").region = "us-east-1";
    },
  ],
  [
    "missing project tag",
    (p) => {
      delete after(p, "aws_db_instance.main").tags_all.Project;
    },
  ],
  [
    "moved resource",
    (p) => {
      p.resource_changes[0].previous_address = "aws_db_instance.old";
    },
  ],
  [
    "imported resource",
    (p) => {
      p.resource_changes[0].change.importing = { id: "existing-db" };
    },
  ],
  [
    "deposed resource",
    (p) => {
      p.resource_changes[0].deposed = "old";
    },
  ],
  [
    "update",
    (p) => {
      p.resource_changes[0].change.actions = ["update"];
    },
  ],
  [
    "deletion",
    (p) => {
      p.resource_changes[0].change.actions = ["delete"];
    },
  ],
  [
    "replacement",
    (p) => {
      p.resource_changes[0].change.actions = ["delete", "create"];
    },
  ],
  [
    "nonempty before value",
    (p) => {
      p.resource_changes[0].change.before = {};
    },
  ],
  [
    "larger database",
    (p) => {
      after(p, "aws_db_instance.main").instance_class = "db.m5.large";
    },
  ],
  [
    "larger storage",
    (p) => {
      after(p, "aws_db_instance.main").allocated_storage = 100;
    },
  ],
  [
    "autoscaling storage",
    (p) => {
      after(p, "aws_db_instance.main").max_allocated_storage = 100;
    },
  ],
  [
    "public database",
    (p) => {
      after(p, "aws_db_instance.main").publicly_accessible = true;
    },
  ],
  [
    "unencrypted database",
    (p) => {
      after(p, "aws_db_instance.main").storage_encrypted = false;
    },
  ],
  [
    "Multi-AZ database",
    (p) => {
      after(p, "aws_db_instance.main").multi_az = true;
    },
  ],
  [
    "unmanaged password",
    (p) => {
      after(p, "aws_db_instance.main").manage_master_user_password = false;
    },
  ],
  [
    "database backup retention",
    (p) => {
      after(p, "aws_db_instance.main").backup_retention_period = 7;
    },
  ],
  [
    "snapshot on cleanup",
    (p) => {
      after(p, "aws_db_instance.main").skip_final_snapshot = false;
    },
  ],
  [
    "database security group",
    (p) => {
      after(p, "aws_db_instance.main").vpc_security_group_ids = ["sg-other"];
    },
  ],
  [
    "tasks starting despite zero variable",
    (p) => {
      after(p, "aws_ecs_service.api").desired_count = 1;
    },
  ],
  [
    "different cluster",
    (p) => {
      after(p, "aws_ecs_service.worker").cluster = "other-cluster";
    },
  ],
  [
    "different task subnet",
    (p) => {
      after(p, "aws_ecs_service.api").network_configuration[0].subnets = [
        "subnet-other",
      ];
    },
  ],
  [
    "different task security group",
    (p) => {
      after(p, "aws_ecs_service.api").network_configuration[0].security_groups =
        ["sg-other"];
    },
  ],
  [
    "larger task",
    (p) => {
      after(p, "aws_ecs_task_definition.api").cpu = "1024";
    },
  ],
  [
    "different task role",
    (p) => {
      after(p, "aws_ecs_task_definition.api").task_role_arn =
        "arn:aws:iam::992382645171:role/administrator";
    },
  ],
  [
    "incompatible task platform",
    (p) => {
      after(p, "aws_ecs_task_definition.api").runtime_platform = [
        { cpu_architecture: "ARM64", operating_system_family: "LINUX" },
      ];
    },
  ],
  [
    "unexplained unknown containers",
    (p) => {
      resource(p, "aws_ecs_task_definition.api").change.after_unknown = {};
    },
  ],
  [
    "longer log retention",
    (p) => {
      after(p, "aws_cloudwatch_log_group.api").retention_in_days = 30;
    },
  ],
  [
    "different ALB subnet",
    (p) => {
      after(p, "aws_lb.api").subnets = ["subnet-other"];
    },
  ],
  [
    "different target VPC",
    (p) => {
      after(p, "aws_lb_target_group.api").vpc_id = "vpc-other";
    },
  ],
  [
    "HTTP listener",
    (p) => {
      after(p, "aws_lb_listener.https").protocol = "HTTP";
    },
  ],
  [
    "different DNS zone",
    (p) => {
      after(p, "cloudflare_dns_record.api_origin").zone_id = "other-zone";
    },
  ],
  [
    "different DNS record",
    (p) => {
      after(p, "cloudflare_dns_record.api_origin").name =
        "stockroom.tarunapps.com";
    },
  ],
];

for (const [name, mutate] of forbiddenPlans) {
  test(`rejects ${name}`, () => {
    const plan = fixture();
    mutate(plan);
    assert.throws(() => validateRuntimePlan(plan, digest));
  });
}

test("checks known container images and commands instead of silently deferring them", () => {
  const plan = fixture();
  const item = resource(plan, "aws_ecs_task_definition.api");
  item.change.after_unknown = {};
  const container = {
    name: "api",
    essential: true,
    image: `${account}.dkr.ecr.${region}.amazonaws.com/order-platform-phase4-api@${digest}`,
    command: ["npm", "run", "start", "--workspace", "@order-platform/api"],
  };
  item.change.after.container_definitions = JSON.stringify([container]);
  assert.equal(validateRuntimePlan(plan, digest).deferredContainers, 3);
  item.change.after.container_definitions = JSON.stringify([
    { ...container, image: "unapproved:latest" },
  ]);
  assert.throws(() => validateRuntimePlan(plan, digest));
  item.change.after.container_definitions = JSON.stringify([
    { ...container, command: ["unexpected"] },
  ]);
  assert.throws(() => validateRuntimePlan(plan, digest));
});

test("rejects malformed request/plan without including sensitive values in errors", () => {
  assert.throws(() => validateRuntimePlan(null, digest));
  assert.throws(() => validateRuntimePlan(fixture(), "latest"));
  const plan = fixture();
  const secret = "dummy-sensitive-value-that-must-not-be-logged";
  after(plan, "aws_db_instance.main").instance_class = secret;
  assert.throws(
    () => validateRuntimePlan(plan, digest),
    (error) => !error.message.includes(secret),
  );
});

test("accepts canonical CLI strings but keeps resource capacity strictly numeric", () => {
  const plan = fixture();
  plan.variables.service_desired_count.value = "0";
  plan.variables.enable_operations.value = "false";
  plan.variables.enable_report_schedule.value = "false";
  assert.equal(validateRuntimePlan(plan, digest).deferredContainers, 4);
  after(plan, "aws_ecs_service.api").desired_count = "0";
  assert.throws(() => validateRuntimePlan(plan, digest));
});

test("CLI handles valid plans and suppresses invalid JSON contents", async (t) => {
  const parent = await realpath(tmpdir());
  const prefix = "order-platform-plan-policy-";
  const directory = await mkdtemp(join(parent, prefix));
  t.after(async () => {
    const target = await realpath(directory);
    assert.equal(dirname(target), parent);
    assert.ok(basename(target).startsWith(prefix));
    await rm(target, { recursive: true, force: true });
  });
  const input = join(directory, "plan.json");
  const helper = fileURLToPath(
    new URL("./validate-runtime-plan.mjs", import.meta.url),
  );
  const invoke = () =>
    spawnSync(process.execPath, [helper, input], {
      env: { ...process.env, IMAGE_DIGEST: digest },
      encoding: "utf8",
    });
  await writeFile(input, JSON.stringify(fixture()));
  assert.equal(invoke().status, 0);
  const sentinel = "dummy-sensitive-invalid-json";
  await writeFile(input, sentinel);
  const result = invoke();
  assert.notEqual(result.status, 0);
  assert.equal(result.stderr.includes(sentinel), false);
});

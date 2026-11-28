import assert from "node:assert/strict";
import test from "node:test";
import { validateRuntimeActivation } from "./validate-runtime-activation.mjs";

const digest = `sha256:${"a".repeat(64)}`;
const account = "992382645171";
const region = "ap-south-1";
const services = ["api", "worker", "publisher"];
const tasks = [...services, "migrations"];
const clone = (value) => JSON.parse(JSON.stringify(value));

function fixture() {
  const entries = [];
  const add = (address, values) =>
    entries.push({
      address,
      mode: "managed",
      type: address.split(".")[0],
      provider_name: `registry.terraform.io/${address.startsWith("cloudflare_") ? "cloudflare/cloudflare" : "hashicorp/aws"}`,
      values,
    });
  for (const name of tasks) {
    add(`aws_cloudwatch_log_group.${name}`, {
      name: `/aws/order-platform/phase9/${name}`,
      retention_in_days: 1,
    });
    add(`aws_ecs_task_definition.${name}`, {
      arn: `arn:aws:ecs:${region}:${account}:task-definition/order-platform-phase9-${name}:7`,
      container_definitions: JSON.stringify([
        {
          image: `${account}.dkr.ecr.${region}.amazonaws.com/order-platform-phase4-api@${digest}`,
        },
      ]),
    });
  }
  for (const name of services)
    add(`aws_ecs_service.${name}`, {
      name: `order-platform-phase9-${name}`,
      desired_count: 0,
      cluster: `arn:aws:ecs:${region}:${account}:cluster/order-platform-phase4-cluster`,
      task_definition: entries.find(
        ({ address }) => address === `aws_ecs_task_definition.${name}`,
      ).values.arn,
      network_configuration: [
        {
          subnets: ["subnet-a", "subnet-b"],
          security_groups: ["sg-app"],
          assign_public_ip: true,
        },
      ],
    });
  for (const address of [
    "aws_db_instance.main",
    "aws_lb.api",
    "aws_lb_target_group.api",
    "aws_lb_listener.https",
    "aws_lb_listener_rule.api_origin",
    "cloudflare_dns_record.api_origin",
  ])
    add(address, { id: address });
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
    applyable: true,
    complete: true,
    errored: false,
    variables: Object.fromEntries(
      Object.entries({
        aws_account_id: account,
        aws_region: region,
        app_image_digest: digest,
        service_desired_count: 1,
        enable_operations: false,
        enable_report_schedule: false,
      }).map(([name, value]) => [name, { value }]),
    ),
    prior_state: clone(state),
    planned_values: clone(state.values),
    resource_changes: entries.map(({ values, ...resource }) => ({
      ...resource,
      change: {
        actions: [resource.type === "aws_ecs_service" ? "update" : "no-op"],
        before: clone(values),
        after: {
          ...clone(values),
          ...(resource.type === "aws_ecs_service" ? { desired_count: 1 } : {}),
        },
        after_unknown: {},
      },
    })),
  };
  for (const resource of plan.planned_values.root_module.resources)
    if (resource.type === "aws_ecs_service") resource.values.desired_count = 1;
  return { state, plan };
}

test("accepts only three desired-count updates", () => {
  const { plan, state } = fixture();
  assert.equal(validateRuntimeActivation(plan, state, digest), 3);
});

const failures = {
  "account mismatch": ({ plan }) => {
    plan.variables.aws_account_id.value = "other";
  },
  "Region mismatch": ({ plan }) => {
    plan.planned_values.outputs.aws_region.value = "other";
  },
  "wrong digest": ({ plan }) => {
    plan.variables.app_image_digest.value = `sha256:${"b".repeat(64)}`;
  },
  "larger capacity": ({ plan }) => {
    plan.resource_changes.find(
      ({ type }) => type === "aws_ecs_service",
    ).change.after.desired_count = 2;
  },
  "operations enabled": ({ plan }) => {
    plan.variables.enable_operations.value = true;
  },
  "schedule enabled": ({ plan }) => {
    plan.variables.enable_report_schedule.value = true;
  },
  "incomplete plan": ({ plan }) => {
    plan.complete = false;
  },
  "errored plan": ({ plan }) => {
    plan.errored = true;
  },
  "non-applicable plan": ({ plan }) => {
    plan.applyable = false;
  },
  "unsupported Terraform": ({ plan }) => {
    plan.terraform_version = "1.0.0";
  },
  "resource drift": ({ plan }) => {
    plan.resource_drift = [{}];
  },
  "deferred action": ({ plan }) => {
    plan.deferred_changes = [{}];
  },
  "failed check": ({ plan }) => {
    plan.checks = [{ status: "fail" }];
  },
  "unknown resource value": ({ plan }) => {
    plan.resource_changes[0].change.after_unknown = { id: true };
  },
  import: ({ plan }) => {
    plan.resource_changes[0].change.importing = { id: "external" };
  },
  move: ({ plan }) => {
    plan.resource_changes[0].previous_address = "other";
  },
  "resource deletion": ({ plan }) => {
    plan.resource_changes[0].change.actions = ["delete"];
  },
  replacement: ({ plan }) => {
    plan.resource_changes[0].change.actions = ["delete", "create"];
  },
  "database modification": ({ plan }) => {
    plan.resource_changes.find(
      ({ address }) => address === "aws_db_instance.main",
    ).change.actions = ["update"];
  },
  "missing resource": ({ plan }) => {
    plan.resource_changes.pop();
  },
  "duplicate resource": ({ plan }) => {
    plan.resource_changes.push(clone(plan.resource_changes[0]));
  },
  "extra planned resource": ({ plan }) => {
    plan.planned_values.root_module.resources.push({
      address: "aws_instance.extra",
      mode: "managed",
    });
  },
  "different provider": ({ plan }) => {
    plan.resource_changes[0].provider_name = "other";
  },
  "different task revision": ({ plan }) => {
    plan.resource_changes.find(
      ({ address }) => address === "aws_ecs_service.api",
    ).change.after.task_definition += "1";
  },
  "network change": ({ plan }) => {
    plan.resource_changes.find(
      ({ address }) => address === "aws_ecs_service.api",
    ).change.after.network_configuration[0].subnets = ["other"];
  },
  "different planned values": ({ plan }) => {
    plan.planned_values.root_module.resources.find(
      ({ address }) => address === "aws_ecs_service.api",
    ).values.desired_count = 2;
  },
  "changed refreshed baseline": ({ plan }) => {
    plan.prior_state.values.root_module.resources[0].values.retention_in_days = 7;
  },
  "service already active": ({ state }) => {
    state.values.root_module.resources.find(
      ({ address }) => address === "aws_ecs_service.api",
    ).values.desired_count = 1;
  },
  "output modification": ({ plan }) => {
    plan.output_changes = {
      extra: { actions: ["update"], before: 0, after: 1 },
    };
  },
};
for (const [name, mutate] of Object.entries(failures))
  test(`rejects ${name}`, () => {
    const value = fixture();
    mutate(value);
    assert.throws(
      () => validateRuntimeActivation(value.plan, value.state, digest),
      /Activation check failed/,
    );
  });

test("rejects a different image even when plan and baseline agree", () => {
  const { state, plan } = fixture();
  for (const module of [
    state.values.root_module,
    plan.prior_state.values.root_module,
    plan.planned_values.root_module,
  ])
    module.resources.find(
      ({ address }) => address === "aws_ecs_task_definition.api",
    ).values.container_definitions = JSON.stringify([{ image: "other" }]);
  const change = plan.resource_changes.find(
    ({ address }) => address === "aws_ecs_task_definition.api",
  ).change;
  change.before.container_definitions = JSON.stringify([{ image: "other" }]);
  change.after.container_definitions = JSON.stringify([{ image: "other" }]);
  assert.throws(
    () => validateRuntimeActivation(plan, state, digest),
    /applied image digest/,
  );
});

test("permits data reads and unchanged outputs", () => {
  const { state, plan } = fixture();
  plan.resource_changes.push({ mode: "data", change: { actions: ["read"] } });
  plan.output_changes = {
    aws_region: {
      actions: ["no-op"],
      before: region,
      after: region,
      after_unknown: false,
    },
  };
  assert.equal(validateRuntimeActivation(plan, state, digest), 3);
});

test("accepts canonical CLI strings but keeps activated capacity strictly numeric", () => {
  const { plan, state } = fixture();
  plan.variables.service_desired_count.value = "1";
  plan.variables.enable_operations.value = "false";
  plan.variables.enable_report_schedule.value = "false";
  assert.equal(validateRuntimeActivation(plan, state, digest), 3);
  plan.resource_changes.find(
    ({ address }) => address === "aws_ecs_service.api",
  ).change.after.desired_count = "1";
  assert.throws(() => validateRuntimeActivation(plan, state, digest));
});

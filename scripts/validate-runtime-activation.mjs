import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { terraformInputMatches } from "./terraform-plan-input.mjs";

const account = "992382645171";
const region = "ap-south-1";
const services = ["api", "worker", "publisher"];
const tasks = [...services, "migrations"];
const addresses = [
  ...tasks.map((name) => `aws_cloudwatch_log_group.${name}`),
  ...tasks.map((name) => `aws_ecs_task_definition.${name}`),
  ...services.map((name) => `aws_ecs_service.${name}`),
  "aws_db_instance.main",
  "aws_lb.api",
  "aws_lb_target_group.api",
  "aws_lb_listener.https",
  "aws_lb_listener_rule.api_origin",
  "cloudflare_dns_record.api_origin",
];

function check(condition, label) {
  if (!condition) throw new Error(`Activation check failed: ${label}`);
}

function resources(module) {
  check(
    module &&
      Array.isArray(module.resources ?? []) &&
      Array.isArray(module.child_modules ?? []),
    "resource module",
  );
  return [
    ...(module.resources ?? []).filter(
      (resource) => resource.mode === "managed",
    ),
    ...(module.child_modules ?? []).flatMap(resources),
  ];
}

function resourceMap(module) {
  const entries = resources(module);
  check(
    isDeepStrictEqual(
      entries.map(({ address }) => address).sort(),
      [...addresses].sort(),
    ),
    "resource set",
  );
  return new Map(entries.map((entry) => [entry.address, entry]));
}

function hasUnknown(value) {
  if (value === true) return true;
  if (value && typeof value === "object")
    return Object.values(value).some(hasUnknown);
  return false;
}

export function validateRuntimeActivation(plan, state, digest) {
  check(/^sha256:[0-9a-f]{64}$/.test(digest ?? ""), "requested image digest");
  check(
    /^1\.\d+$/.test(plan?.format_version ?? "") &&
      plan.terraform_version === "1.16.4" &&
      plan.applyable === true &&
      plan.complete === true &&
      plan.errored === false,
    "complete Terraform plan",
  );
  for (const key of [
    "deferred_changes",
    "action_invocations",
    "resource_drift",
  ]) {
    check(
      Array.isArray(plan[key] ?? []) && (plan[key] ?? []).length === 0,
      "drift or deferred actions",
    );
  }
  check(
    Array.isArray(plan.checks ?? []) &&
      (plan.checks ?? []).every(({ status }) => status === "pass"),
    "plan checks",
  );
  const variables = {
    aws_account_id: account,
    aws_region: region,
    app_image_digest: digest,
    service_desired_count: 1,
    enable_operations: false,
    enable_report_schedule: false,
  };
  for (const [name, value] of Object.entries(variables))
    check(
      terraformInputMatches(plan.variables?.[name]?.value, value),
      "activation variables",
    );
  for (const outputs of [
    state?.values?.outputs,
    plan.prior_state?.values?.outputs,
    plan.planned_values?.outputs,
  ]) {
    check(
      outputs?.aws_account_id?.value === account &&
        outputs?.aws_region?.value === region,
      "account or Region",
    );
  }
  const baseline = resourceMap(state.values.root_module);
  const prior = resourceMap(plan.prior_state.values.root_module);
  const planned = resourceMap(plan.planned_values.root_module);
  check(
    Array.isArray(plan.resource_changes) &&
      plan.resource_changes.every(({ mode }) =>
        ["managed", "data"].includes(mode),
      ),
    "resource changes",
  );
  const changes = plan.resource_changes.filter(
    ({ mode }) => mode === "managed",
  );
  check(
    isDeepStrictEqual(
      changes.map(({ address }) => address).sort(),
      [...addresses].sort(),
    ),
    "change set",
  );
  let updates = 0;
  for (const resource of changes) {
    const { address, change } = resource;
    const original = baseline.get(address);
    check(
      resource.type === original.type &&
        resource.provider_name === original.provider_name &&
        prior.get(address).provider_name === original.provider_name &&
        planned.get(address).provider_name === original.provider_name,
      "resource provider or type",
    );
    check(
      !resource.previous_address &&
        !resource.deposed &&
        !resource.importing &&
        !change?.importing &&
        !hasUnknown(change?.after_unknown),
      "imports, moves or unknown changes",
    );
    check(
      isDeepStrictEqual(prior.get(address).values, original.values) &&
        isDeepStrictEqual(change?.before, original.values),
      "applied baseline changed",
    );
    const name = address.startsWith("aws_ecs_service.")
      ? address.split(".")[1]
      : null;
    let expected = original.values;
    if (name) {
      check(
        services.includes(name) &&
          original.values.desired_count === 0 &&
          original.values.name === `order-platform-phase9-${name}` &&
          original.values.cluster ===
            `arn:aws:ecs:${region}:${account}:cluster/order-platform-phase4-cluster` &&
          original.values.task_definition ===
            baseline.get(`aws_ecs_task_definition.${name}`).values.arn,
        "service identity or initial capacity",
      );
      check(
        isDeepStrictEqual(change.actions, ["update"]),
        "service update action",
      );
      expected = { ...original.values, desired_count: 1 };
      updates++;
    } else
      check(
        isDeepStrictEqual(change?.actions, ["no-op"]),
        "non-service change",
      );
    check(
      isDeepStrictEqual(change.after, expected) &&
        isDeepStrictEqual(planned.get(address).values, expected),
      "only desired_count may change",
    );
  }
  for (const name of tasks) {
    const task = baseline.get(`aws_ecs_task_definition.${name}`).values;
    let containers;
    try {
      containers = JSON.parse(task.container_definitions);
    } catch {
      throw new Error("Activation check failed: applied container JSON");
    }
    check(
      Array.isArray(containers) &&
        containers.length === 1 &&
        containers[0].image ===
          `${account}.dkr.ecr.${region}.amazonaws.com/order-platform-phase4-api@${digest}`,
      "applied image digest",
    );
  }
  for (const output of Object.values(plan.output_changes ?? {})) {
    check(
      isDeepStrictEqual(output.actions, ["no-op"]) &&
        !hasUnknown(output.after_unknown) &&
        isDeepStrictEqual(output.before, output.after),
      "output changes",
    );
  }
  check(updates === 3, "three service updates required");
  return updates;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const [planPath, statePath] = process.argv.slice(2);
    const plan = JSON.parse(await readFile(planPath, "utf8"));
    const state = JSON.parse(await readFile(statePath, "utf8"));
    const count = validateRuntimeActivation(
      plan,
      state,
      process.env.IMAGE_DIGEST,
    );
    console.log(
      `Activation plan verified: ${count} services change from zero to one task only.`,
    );
  } catch {
    console.error(
      "Activation plan verification failed; services must not be started.",
    );
    process.exitCode = 1;
  }
}

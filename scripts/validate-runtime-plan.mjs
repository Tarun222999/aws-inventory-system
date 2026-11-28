import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { terraformInputMatches } from "./terraform-plan-input.mjs";

const account = "992382645171";
const region = "ap-south-1";
const prefix = `arn:aws:ecs:${region}:${account}`;
const publicSubnets = ["subnet-022206a94faffa567", "subnet-03d602d500bb7f64a"];
const cluster = `${prefix}:cluster/order-platform-phase4-cluster`;
const taskRole = `arn:aws:iam::${account}:role/order-platform-phase4-task-role`;
const executionRole = `arn:aws:iam::${account}:role/order-platform-phase4-execution-role`;
const names = ["api", "worker", "publisher", "migrations"];
const services = ["api", "worker", "publisher"];
const allowed = new Set([
  ...names.map((name) => `aws_cloudwatch_log_group.${name}`),
  ...names.map((name) => `aws_ecs_task_definition.${name}`),
  ...services.map((name) => `aws_ecs_service.${name}`),
  "aws_db_instance.main",
  "aws_lb.api",
  "aws_lb_target_group.api",
  "aws_lb_listener.https",
  "aws_lb_listener_rule.api_origin",
  "cloudflare_dns_record.api_origin",
]);

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function fields(actual, expected, label) {
  for (const [key, value] of Object.entries(expected)) {
    requireValue(actual?.[key] === value, `${label}: unexpected ${key}`);
  }
}

function sameMembers(actual, expected, label) {
  requireValue(
    Array.isArray(actual) &&
      actual.every((value) => typeof value === "string") &&
      JSON.stringify([...actual].sort()) ===
        JSON.stringify([...expected].sort()),
    `${label}: unexpected members`,
  );
}

function managedResources(module) {
  if (!module) return [];
  requireValue(
    Array.isArray(module.resources ?? []) &&
      Array.isArray(module.child_modules ?? []),
    "Invalid plan/state module",
  );
  return [
    ...(module.resources ?? []).filter(
      (resource) => resource.mode === "managed",
    ),
    ...(module.child_modules ?? []).flatMap(managedResources),
  ];
}

export function validateRuntimePlan(plan, expectedDigest) {
  requireValue(
    /^sha256:[0-9a-f]{64}$/.test(expectedDigest ?? ""),
    "Invalid requested image digest",
  );
  requireValue(plan && typeof plan === "object", "Invalid plan object");
  requireValue(
    /^1\.\d+$/.test(plan.format_version ?? ""),
    "Unsupported plan JSON format",
  );
  fields(
    plan,
    {
      terraform_version: "1.16.4",
      applyable: true,
      complete: true,
      errored: false,
    },
    "Plan",
  );
  for (const key of [
    "deferred_changes",
    "action_invocations",
    "resource_drift",
  ]) {
    requireValue(
      Array.isArray(plan[key] ?? []) && (plan[key] ?? []).length === 0,
      "Deferred actions or drift require separate review",
    );
  }
  requireValue(
    Array.isArray(plan.checks ?? []) &&
      (plan.checks ?? []).every((check) => check.status === "pass"),
    "Plan has unfinished or failing checks",
  );
  requireValue(
    managedResources(plan.prior_state?.values?.root_module).length === 0,
    "Bootstrap requires empty runtime state; existing managed resources found",
  );

  const expectedVariables = {
    aws_account_id: account,
    aws_region: region,
    app_image_digest: expectedDigest,
    service_desired_count: 0,
    enable_operations: false,
    enable_report_schedule: false,
  };
  for (const [name, value] of Object.entries(expectedVariables)) {
    requireValue(
      terraformInputMatches(plan.variables?.[name]?.value, value),
      `Unexpected or missing variable: ${name}`,
    );
  }
  requireValue(
    plan.planned_values?.outputs?.aws_account_id?.value === account,
    "Planned AWS account mismatch",
  );
  requireValue(
    plan.planned_values?.outputs?.aws_region?.value === region,
    "Planned AWS Region mismatch",
  );
  requireValue(
    Array.isArray(plan.resource_changes),
    "Missing resource changes",
  );
  requireValue(
    plan.resource_changes.every((resource) =>
      ["managed", "data"].includes(resource.mode),
    ),
    "Unexpected resource change mode",
  );
  sameMembers(
    managedResources(plan.planned_values?.root_module).map(
      (resource) => resource.address,
    ),
    [...allowed],
    "Planned resource set",
  );
  const changes = plan.resource_changes.filter(
    (resource) => resource.mode === "managed",
  );
  requireValue(
    changes.length === allowed.size,
    "Bootstrap must contain exactly the expected 17 creates",
  );
  const seen = new Set();
  const byAddress = new Map();
  for (const resource of changes) {
    requireValue(
      allowed.has(resource.address) && !seen.has(resource.address),
      "Unexpected or duplicate runtime resource",
    );
    seen.add(resource.address);
    requireValue(
      resource.type === resource.address.split(".")[0],
      "Resource type/address mismatch",
    );
    requireValue(
      !resource.previous_address &&
        !resource.deposed &&
        !resource.importing &&
        !resource.change?.importing,
      "Moves, imports and deposed resources require separate review",
    );
    requireValue(
      JSON.stringify(resource.change?.actions) === '["create"]' &&
        resource.change.before === null,
      "Only fresh creates are allowed; updates, deletions and replacements are blocked",
    );
    requireValue(
      resource.change.after && typeof resource.change.after === "object",
      "Missing planned resource values",
    );
    const isDns = resource.address === "cloudflare_dns_record.api_origin";
    requireValue(
      resource.provider_name ===
        (isDns
          ? "registry.terraform.io/cloudflare/cloudflare"
          : "registry.terraform.io/hashicorp/aws"),
      "Unexpected provider",
    );
    if (!isDns) {
      requireValue(
        resource.change.after.region === region,
        "Resource Region mismatch",
      );
      requireValue(
        resource.change.after.tags_all?.Project === "aws-order-platform",
        "Missing project tag",
      );
    }
    byAddress.set(resource.address, resource);
  }
  const after = (address) => byAddress.get(address).change.after;

  fields(
    after("aws_db_instance.main"),
    {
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
    },
    "Database",
  );
  sameMembers(
    after("aws_db_instance.main").vpc_security_group_ids,
    ["sg-065c024612a098e00"],
    "Database security groups",
  );

  for (const name of services) {
    const values = after(`aws_ecs_service.${name}`);
    fields(
      values,
      {
        name: `order-platform-phase9-${name}`,
        cluster,
        desired_count: 0,
        launch_type: "FARGATE",
      },
      "Service",
    );
    requireValue(
      Array.isArray(values.network_configuration) &&
        values.network_configuration.length === 1,
      "Service network configuration mismatch",
    );
    const network = values.network_configuration[0];
    fields(network, { assign_public_ip: true }, "Task network");
    sameMembers(network.subnets, publicSubnets, "Task subnets");
    sameMembers(
      network.security_groups,
      ["sg-09ee205b5eb8a0727"],
      "Task security groups",
    );
  }

  let deferredContainers = 0;
  const commands = {
    api: ["npm", "run", "start", "--workspace", "@order-platform/api"],
    worker: [
      "npm",
      "run",
      "sqs:worker",
      "--workspace",
      "@order-platform/worker",
    ],
    publisher: [
      "npm",
      "run",
      "outbox:publish",
      "--workspace",
      "@order-platform/worker",
    ],
    migrations: [
      "npm",
      "run",
      "migrate:run",
      "--workspace",
      "@order-platform/api",
    ],
  };
  for (const name of names) {
    const resource = byAddress.get(`aws_ecs_task_definition.${name}`);
    const values = resource.change.after;
    fields(
      values,
      {
        family: `order-platform-phase9-${name}`,
        cpu: "256",
        memory: "512",
        network_mode: "awsvpc",
        task_role_arn: taskRole,
        execution_role_arn: executionRole,
      },
      "Task definition",
    );
    sameMembers(
      values.requires_compatibilities,
      ["FARGATE"],
      "Task compatibility",
    );
    for (const platform of values.runtime_platform ?? []) {
      fields(
        platform,
        { cpu_architecture: "X86_64", operating_system_family: "LINUX" },
        "Task platform",
      );
    }
    if (
      resource.change.after_unknown?.container_definitions === true &&
      values.container_definitions == null
    ) {
      deferredContainers++;
    } else {
      let containers;
      try {
        containers = JSON.parse(values.container_definitions);
      } catch {
        throw new Error("Invalid container definitions");
      }
      requireValue(
        Array.isArray(containers) && containers.length === 1,
        "Unexpected container count",
      );
      fields(
        containers[0],
        {
          name,
          essential: true,
          image: `${account}.dkr.ecr.${region}.amazonaws.com/order-platform-phase4-api@${expectedDigest}`,
        },
        "Container",
      );
      requireValue(
        JSON.stringify(containers[0].command) ===
          JSON.stringify(commands[name]),
        "Unexpected container command",
      );
    }
    fields(
      after(`aws_cloudwatch_log_group.${name}`),
      {
        name: `/aws/order-platform/phase9/${name}`,
        retention_in_days: 1,
        skip_destroy: false,
      },
      "Log group",
    );
  }

  fields(
    after("aws_lb.api"),
    {
      name: "order-platform-phase9-api",
      internal: false,
      load_balancer_type: "application",
      enable_deletion_protection: false,
    },
    "Load balancer",
  );
  sameMembers(
    after("aws_lb.api").subnets,
    publicSubnets,
    "Load balancer subnets",
  );
  sameMembers(
    after("aws_lb.api").security_groups,
    ["sg-037d90e37d307a692"],
    "Load balancer security groups",
  );
  fields(
    after("aws_lb_target_group.api"),
    {
      name: "order-platform-phase9-api",
      port: 3000,
      protocol: "HTTP",
      target_type: "ip",
      vpc_id: "vpc-01f2e981ee69febad",
    },
    "Target group",
  );
  fields(
    after("aws_lb_listener.https"),
    {
      port: 443,
      protocol: "HTTPS",
      certificate_arn: `arn:aws:acm:${region}:${account}:certificate/53875af6-8342-48b1-aa80-e9f61a38f8e7`,
      ssl_policy: "ELBSecurityPolicy-TLS13-1-2-2021-06",
    },
    "Listener",
  );
  fields(
    after("aws_lb_listener_rule.api_origin"),
    { priority: 100 },
    "Listener rule",
  );
  fields(
    after("cloudflare_dns_record.api_origin"),
    {
      zone_id: "519fbc35cfb537c354db08f3e2323bb3",
      name: "api-origin.tarunapps.com",
      type: "CNAME",
      proxied: false,
      ttl: 1,
    },
    "DNS record",
  );
  return { resources: changes.length, deferredContainers };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const inputPath = process.argv[2];
  requireValue(inputPath, "Usage: validate-runtime-plan.mjs plan.json");
  let plan;
  try {
    plan = JSON.parse(await readFile(inputPath, "utf8"));
  } catch {
    throw new Error("Unable to read valid runtime plan JSON");
  }
  const result = validateRuntimePlan(plan, process.env.IMAGE_DIGEST);
  console.log(
    `Validated ${result.resources} fresh runtime creates with zero service tasks.`,
  );
  console.log(
    `${result.deferredContainers} container definitions require post-apply verification before tasks start.`,
  );
}

import { isDeepStrictEqual } from "node:util";
import {
  account,
  region,
  cluster,
  families,
  services,
  dbArn,
  dbName,
  zone,
  origin,
  check,
  managed,
  stateResources,
  familyOf,
} from "./runtime-control.mjs";

export function validateDestroyResource(resource) {
  const { address, values } = resource;
  check(
    values &&
      resource.type === address.split(".")[0] &&
      resource.provider_name ===
        `registry.terraform.io/${address.startsWith("cloudflare_") ? "cloudflare/cloudflare" : "hashicorp/aws"}`,
    "destroy resource provider",
  );
  if (address === "cloudflare_dns_record.api_origin") {
    check(
      values.zone_id === zone &&
        values.name === origin &&
        values.type === "CNAME",
      "destroy DNS identity",
    );
    return;
  }
  check(
    values.tags_all?.Project === "aws-order-platform" &&
      values.region === region,
    "destroy project tag or Region",
  );
  if (address.startsWith("aws_ecs_service.")) {
    const name = address.split(".")[1];
    check(
      services.includes(name) &&
        values.name === `order-platform-phase9-${name}` &&
        values.cluster === cluster &&
        values.id ===
          `arn:aws:ecs:${region}:${account}:service/order-platform-phase4-cluster/order-platform-phase9-${name}`,
      "destroy service identity",
    );
  } else if (address.startsWith("aws_ecs_task_definition.")) {
    check(
      familyOf(values.arn) === address.split(".")[1],
      "destroy task identity",
    );
  } else if (address.startsWith("aws_cloudwatch_log_group.")) {
    check(
      families.includes(address.split(".")[1]) &&
        values.name === `/aws/order-platform/phase9/${address.split(".")[1]}`,
      "destroy log identity",
    );
  } else if (address === "aws_db_instance.main") {
    check(
      values.arn === dbArn &&
        values.identifier === dbName &&
        values.db_name === "order_platform" &&
        values.engine === "postgres" &&
        values.skip_final_snapshot === true &&
        values.delete_automated_backups === true &&
        values.backup_retention_period === 0 &&
        values.deletion_protection === false,
      "disposable database deletion settings",
    );
  } else {
    const patterns = {
      "aws_lb.api": "loadbalancer/app/order-platform-phase9-api/[a-f0-9]+",
      "aws_lb_target_group.api":
        "targetgroup/order-platform-phase9-api/[a-f0-9]+",
      "aws_lb_listener.https":
        "listener/app/order-platform-phase9-api/[a-f0-9]+/[a-f0-9]+",
      "aws_lb_listener_rule.api_origin":
        "listener-rule/app/order-platform-phase9-api/[a-f0-9]+/[a-f0-9]+/[a-f0-9]+",
    };
    check(
      patterns[address] &&
        new RegExp(
          `^arn:aws:elasticloadbalancing:${region}:${account}:${patterns[address]}$`,
        ).test(values.arn ?? ""),
      "destroy load balancer identity",
    );
  }
}

export function validateRuntimeDestroy(plan, confirmation) {
  check(
    confirmation === true,
    "explicit disposable database deletion authorization required",
  );
  check(
    /^1\.\d+$/.test(plan?.format_version ?? "") &&
      plan.terraform_version === "1.16.4" &&
      plan.complete === true &&
      plan.errored === false,
    "complete destroy plan",
  );
  for (const key of ["deferred_changes", "action_invocations"])
    check(
      Array.isArray(plan[key] ?? []) && (plan[key] ?? []).length === 0,
      "deferred destroy actions",
    );
  check(
    Array.isArray(plan.checks ?? []) &&
      (plan.checks ?? []).every(
        (item) =>
          item.status === "pass" ||
          (item.status === "unknown" &&
            item.address?.kind === "var" &&
            [
              "app_image_digest",
              "operations_email",
              "service_desired_count",
            ].includes(item.address?.name) &&
            (!item.instances ||
              (Array.isArray(item.instances) &&
                item.instances.every(({ status }) => status === "unknown")))),
      ),
    "destroy plan checks",
  );
  const prior = stateResources(plan.prior_state ?? {});
  const planned = managed(plan.planned_values?.root_module);
  check(planned.length === 0, "destroy must leave no managed runtime");
  check(
    Array.isArray(plan.resource_changes ?? []) &&
      (plan.resource_changes ?? []).every(({ mode }) =>
        ["managed", "data"].includes(mode),
      ),
    "destroy change modes",
  );
  const changes = (plan.resource_changes ?? []).filter(
    ({ mode }) => mode === "managed",
  );
  check(
    isDeepStrictEqual(
      changes.map(({ address }) => address).sort(),
      [...prior.keys()].sort(),
    ),
    "destroy resource set",
  );
  for (const resource of prior.values()) validateDestroyResource(resource);
  for (const resource of changes) {
    check(
      !resource.previous_address &&
        !resource.importing &&
        !resource.change?.importing &&
        !resource.deposed &&
        isDeepStrictEqual(resource.change?.actions, ["delete"]) &&
        resource.change.after === null,
      "destroy-only actions",
    );
    const original = prior.get(resource.address);
    check(
      resource.provider_name === original.provider_name &&
        resource.type === original.type &&
        isDeepStrictEqual(resource.change.before, original.values),
      "destroy prior values",
    );
  }
  check(
    changes.length === 0 || plan.applyable === true,
    "applicable destroy plan",
  );
  return changes.length;
}

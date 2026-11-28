import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { terraformInputMatches } from "./terraform-plan-input.mjs";

const address = "aws_cloudfront_distribution.frontend";
const metadata = new Set([
  "etag",
  "last_modified_time",
  "status",
  "in_progress_validation_batches",
  "logging_v1_enabled",
  "trusted_key_groups",
  "trusted_signers",
]);

class FrontendToggleError extends Error {}

function check(condition, label) {
  if (!condition)
    throw new FrontendToggleError(`Frontend plan check failed: ${label}`);
}
function unknown(value) {
  return (
    value === true ||
    (!!value && typeof value === "object" && Object.values(value).some(unknown))
  );
}
function configuration(values) {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([key]) => key !== "enabled" && !metadata.has(key),
    ),
  );
}

function validateCertificateMetadataDrift(drift, changes) {
  const before = drift?.change?.before;
  const after = drift?.change?.after;
  const arn =
    "arn:aws:acm:ap-south-1:992382645171:certificate/53875af6-8342-48b1-aa80-e9f61a38f8e7";
  check(
    drift?.address === "aws_acm_certificate.api_origin" &&
      drift.mode === "managed" &&
      drift.type === "aws_acm_certificate" &&
      drift.provider_name === "registry.terraform.io/hashicorp/aws" &&
      isDeepStrictEqual(drift.change?.actions, ["update"]) &&
      !unknown(drift.change?.after_unknown),
    "unreviewed resource drift",
  );
  for (const value of [before, after])
    check(
      value?.arn === arn &&
        value.domain_name === "api-origin.tarunapps.com" &&
        value.status === "ISSUED" &&
        ["ELIGIBLE", "INELIGIBLE"].includes(value.renewal_eligibility),
      "certificate metadata identity or status",
    );
  const omitRenewal = (value) =>
    Object.fromEntries(
      Object.entries(value).filter(([key]) => key !== "renewal_eligibility"),
    );
  check(
    before.renewal_eligibility !== after.renewal_eligibility &&
      isDeepStrictEqual(omitRenewal(before), omitRenewal(after)),
    "only certificate renewal metadata may drift",
  );
  const planned = changes.filter(
    (resource) =>
      resource.address === drift.address && resource.mode === "managed",
  );
  check(
    planned.length === 1 &&
      isDeepStrictEqual(planned[0].change?.actions, ["no-op"]) &&
      isDeepStrictEqual(planned[0].change.before, after) &&
      isDeepStrictEqual(planned[0].change.after, after),
    "certificate must have no planned update",
  );
}

export function validateFrontendToggle(plan, enabled) {
  check(typeof enabled === "boolean", "requested state");
  check(
    /^1\.\d+$/.test(plan?.format_version ?? "") &&
      plan.terraform_version === "1.16.4" &&
      plan.complete === true &&
      plan.errored === false,
    "complete Terraform plan",
  );
  check(
    plan.variables?.aws_account_id?.value === "992382645171" &&
      plan.variables?.aws_region?.value === "ap-south-1" &&
      terraformInputMatches(plan.variables?.frontend_enabled?.value, enabled),
    "account, Region or toggle variable",
  );
  for (const key of ["deferred_changes", "action_invocations"])
    check(
      Array.isArray(plan[key] ?? []) && (plan[key] ?? []).length === 0,
      "drift or deferred actions",
    );
  check(
    Array.isArray(plan.checks ?? []) &&
      (plan.checks ?? []).every(({ status }) => status === "pass"),
    "plan checks",
  );
  check(Array.isArray(plan.resource_changes), "resource changes");
  check(
    Array.isArray(plan.resource_drift ?? []) &&
      (plan.resource_drift ?? []).length <= 1,
    "unreviewed resource drift",
  );
  for (const drift of plan.resource_drift ?? [])
    validateCertificateMetadataDrift(drift, plan.resource_changes);
  let found = false;
  let updates = 0;
  for (const resource of plan.resource_changes) {
    check(["data", "managed"].includes(resource.mode), "resource mode");
    if (resource.mode === "data") continue;
    check(
      !resource.previous_address &&
        !resource.deposed &&
        !resource.importing &&
        !resource.change?.importing,
      "imports, moves or deposed resources",
    );
    const change = resource.change;
    check(change?.before && change.after, "creates or deletions");
    if (resource.address !== address) {
      check(
        isDeepStrictEqual(change.actions, ["no-op"]) &&
          isDeepStrictEqual(change.before, change.after) &&
          !unknown(change.after_unknown),
        "unrelated resource change",
      );
      continue;
    }
    check(!found, "duplicate distribution");
    found = true;
    check(
      resource.type === "aws_cloudfront_distribution" &&
        resource.provider_name === "registry.terraform.io/hashicorp/aws",
      "distribution provider",
    );
    for (const values of [change.before, change.after]) {
      check(
        values.id === "EY6998IJC3CMS" &&
          values.arn ===
            "arn:aws:cloudfront::992382645171:distribution/EY6998IJC3CMS" &&
          isDeepStrictEqual(values.aliases, ["stockroom.tarunapps.com"]) &&
          values.web_acl_id ===
            "arn:aws:wafv2:us-east-1:992382645171:global/webacl/CreatedByCloudFront-d0f8a502/9ea40cdc-aa99-45ca-a5cd-6a7298218f68",
        "distribution identity, aliases or WAF",
      );
    }
    check(
      change.after.enabled === enabled &&
        typeof change.before.enabled === "boolean",
      "distribution toggle",
    );
    check(
      isDeepStrictEqual(
        configuration(change.before),
        configuration(change.after),
      ),
      "only enabled may change",
    );
    for (const [key, value] of Object.entries(change.after_unknown ?? {}))
      check(!unknown(value) || metadata.has(key), "unknown configuration");
    const updating = change.before.enabled !== enabled;
    check(
      isDeepStrictEqual(change.actions, [updating ? "update" : "no-op"]),
      "toggle action",
    );
    if (updating) updates++;
  }
  check(found, "distribution missing");
  for (const output of Object.values(plan.output_changes ?? {}))
    check(
      isDeepStrictEqual(output.actions, ["no-op"]) &&
        isDeepStrictEqual(output.before, output.after) &&
        !unknown(output.after_unknown),
      "output changes",
    );
  check(updates === 0 || plan.applyable === true, "applicable toggle plan");
  return updates;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const [planPath, mode] = process.argv.slice(2);
    check(["enable", "disable"].includes(mode), "command mode");
    const plan = JSON.parse(await readFile(planPath, "utf8"));
    const count = validateFrontendToggle(plan, mode === "enable");
    if (plan.resource_drift?.length)
      console.log(
        "Accepted origin-certificate renewal metadata refresh; no certificate update is planned.",
      );
    console.log(
      `Frontend ${mode} plan verified: ${count} distribution update(s); no other managed changes.`,
    );
  } catch (error) {
    if (error instanceof FrontendToggleError) console.error(error.message);
    console.error(
      "Frontend plan verification failed. Do not apply; review privately without sharing raw plan/state JSON.",
    );
    process.exitCode = 1;
  }
}

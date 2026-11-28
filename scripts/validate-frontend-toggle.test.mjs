import assert from "node:assert/strict";
import test from "node:test";
import { validateFrontendToggle } from "./validate-frontend-toggle.mjs";

function fixture(enabled = true) {
  const before = {
    id: "EY6998IJC3CMS",
    arn: "arn:aws:cloudfront::992382645171:distribution/EY6998IJC3CMS",
    aliases: ["stockroom.tarunapps.com"],
    web_acl_id:
      "arn:aws:wafv2:us-east-1:992382645171:global/webacl/CreatedByCloudFront-d0f8a502/9ea40cdc-aa99-45ca-a5cd-6a7298218f68",
    enabled: !enabled,
    etag: "test-etag",
    last_modified_time: "old",
    origin: [{ domain_name: "private-frontend.example" }],
    viewer_certificate: [{ minimum_protocol_version: "TLSv1.2_2021" }],
  };
  return {
    format_version: "1.2",
    terraform_version: "1.16.4",
    complete: true,
    errored: false,
    applyable: true,
    variables: {
      aws_account_id: { value: "992382645171" },
      aws_region: { value: "ap-south-1" },
      frontend_enabled: { value: enabled },
    },
    resource_changes: [
      {
        address: "aws_cloudfront_distribution.frontend",
        mode: "managed",
        type: "aws_cloudfront_distribution",
        provider_name: "registry.terraform.io/hashicorp/aws",
        change: {
          actions: ["update"],
          before,
          after: { ...before, enabled, etag: null, last_modified_time: null },
          after_unknown: { etag: true, last_modified_time: true },
        },
      },
    ],
  };
}

for (const enabled of [true, false])
  test(`accepts ${enabled ? "enable" : "disable"} only`, () =>
    assert.equal(validateFrontendToggle(fixture(enabled), enabled), 1));
test("accepts an already-disabled no-op cleanup plan", () => {
  const plan = fixture(false);
  const change = plan.resource_changes[0].change;
  change.before.enabled = false;
  change.after = { ...change.before };
  change.after_unknown = {};
  change.actions = ["no-op"];
  plan.applyable = false;
  assert.equal(validateFrontendToggle(plan, false), 0);
});

const failures = {
  "wrong account": (plan) => {
    plan.variables.aws_account_id.value = "other";
  },
  "wrong Region": (plan) => {
    plan.variables.aws_region.value = "other";
  },
  "wrong requested state": (plan) => {
    plan.variables.frontend_enabled.value = false;
  },
  "incomplete plan": (plan) => {
    plan.complete = false;
  },
  "unsupported Terraform": (plan) => {
    plan.terraform_version = "1.0.0";
  },
  drift: (plan) => {
    plan.resource_drift = [{}];
  },
  "failed check": (plan) => {
    plan.checks = [{ status: "fail" }];
  },
  "missing distribution": (plan) => {
    plan.resource_changes = [];
  },
  "different distribution": (plan) => {
    plan.resource_changes[0].change.after.id = "other";
  },
  "changed origin": (plan) => {
    plan.resource_changes[0].change.after.origin = [{ domain_name: "other" }];
  },
  "changed WAF": (plan) => {
    plan.resource_changes[0].change.after.web_acl_id = "other";
  },
  "changed TLS": (plan) => {
    plan.resource_changes[0].change.after.viewer_certificate = [];
  },
  replacement: (plan) => {
    plan.resource_changes[0].change.actions = ["delete", "create"];
  },
  import: (plan) => {
    plan.resource_changes[0].change.importing = { id: "external" };
  },
  "unknown origin": (plan) => {
    plan.resource_changes[0].change.after_unknown.origin = true;
  },
  "new output": (plan) => {
    plan.output_changes = {
      extra: { actions: ["create"], before: null, after: "value" },
    };
  },
  "retained bucket deletion": (plan) => {
    plan.resource_changes.push({
      address: "aws_s3_bucket.frontend",
      mode: "managed",
      change: {
        actions: ["delete"],
        before: { id: "private-bucket" },
        after: null,
      },
    });
  },
  "retained queue update": (plan) => {
    plan.resource_changes.push({
      address: "aws_sqs_queue.orders",
      mode: "managed",
      change: {
        actions: ["update"],
        before: { visibility_timeout_seconds: 30 },
        after: { visibility_timeout_seconds: 60 },
      },
    });
  },
};
for (const [label, mutate] of Object.entries(failures))
  test(`rejects ${label}`, () => {
    const plan = fixture();
    mutate(plan);
    assert.throws(
      () => validateFrontendToggle(plan, true),
      /Frontend plan check failed/,
    );
  });
test("permits unrelated unchanged resources and data reads", () => {
  const plan = fixture();
  plan.resource_changes.push(
    {
      address: "aws_s3_bucket.frontend",
      mode: "managed",
      change: {
        actions: ["no-op"],
        before: { id: "private" },
        after: { id: "private" },
        after_unknown: {},
      },
    },
    { mode: "data", change: { actions: ["read"] } },
  );
  assert.equal(validateFrontendToggle(plan, true), 1);
});

test("permits unknown read-only signer/logging summaries but not nested configuration changes", () => {
  const plan = fixture();
  Object.assign(plan.resource_changes[0].change.after_unknown, {
    trusted_key_groups: true,
    trusted_signers: true,
    logging_v1_enabled: true,
  });
  assert.equal(validateFrontendToggle(plan, true), 1);
  plan.resource_changes[0].change.after.default_cache_behavior = [
    { trusted_key_groups: ["other"] },
  ];
  assert.throws(
    () => validateFrontendToggle(plan, true),
    /only enabled may change/,
  );
});

for (const enabled of [true, false])
  test(`accepts canonical CLI ${enabled} input with a typed resource value`, () => {
    const plan = fixture(enabled);
    plan.variables.frontend_enabled.value = String(enabled);
    assert.equal(validateFrontendToggle(plan, enabled), 1);
    plan.resource_changes[0].change.after.enabled = String(enabled);
    assert.throws(
      () => validateFrontendToggle(plan, enabled),
      /distribution toggle/,
    );
  });

function withRenewalDrift() {
  const plan = fixture();
  const before = {
    arn: "arn:aws:acm:ap-south-1:992382645171:certificate/53875af6-8342-48b1-aa80-e9f61a38f8e7",
    domain_name: "api-origin.tarunapps.com",
    status: "ISSUED",
    renewal_eligibility: "ELIGIBLE",
    validation_method: "DNS",
  };
  const after = { ...before, renewal_eligibility: "INELIGIBLE" };
  const identity = {
    address: "aws_acm_certificate.api_origin",
    mode: "managed",
    type: "aws_acm_certificate",
    provider_name: "registry.terraform.io/hashicorp/aws",
  };
  plan.resource_drift = [
    { ...identity, change: { actions: ["update"], before, after } },
  ];
  plan.resource_changes.push({
    ...identity,
    change: { actions: ["no-op"], before: after, after },
  });
  return plan;
}

test("accepts only the reviewed issued-origin-certificate renewal metadata refresh", () => {
  assert.equal(validateFrontendToggle(withRenewalDrift(), true), 1);
});
for (const [label, mutate] of Object.entries({
  "different certificate": (plan) => {
    plan.resource_drift[0].change.before.arn = "other";
  },
  "expired certificate": (plan) => {
    plan.resource_drift[0].change.after.status = "EXPIRED";
  },
  "configuration drift": (plan) => {
    plan.resource_drift[0].change.after.validation_method = "EMAIL";
  },
  "certificate update": (plan) => {
    plan.resource_changes[1].change.actions = ["update"];
  },
  "additional drift": (plan) => {
    plan.resource_drift.push(plan.resource_drift[0]);
  },
}))
  test(`blocks metadata exception for ${label}`, () => {
    const plan = withRenewalDrift();
    mutate(plan);
    assert.throws(
      () => validateFrontendToggle(plan, true),
      /Frontend plan check failed/,
    );
  });

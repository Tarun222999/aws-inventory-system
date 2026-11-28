import assert from "node:assert/strict";
import test from "node:test";
import { terraformInputMatches } from "./terraform-plan-input.mjs";

for (const value of [true, false, 0, 1]) {
  test(`accepts typed and canonical CLI input ${value}`, () => {
    assert.equal(terraformInputMatches(value, value), true);
    assert.equal(terraformInputMatches(String(value), value), true);
  });
}
for (const [label, actual, expected] of [
  ["false is not truthy true", "false", true],
  ["true is not false", "true", false],
  ["uppercase", "True", true],
  ["whitespace", " true ", true],
  ["numeric boolean", 1, true],
  ["boolean numeric", true, 1],
  ["different capacity", "2", 1],
  ["noncanonical capacity", "01", 1],
  ["empty", "", false],
  ["missing", undefined, false],
  ["null", null, false],
  ["array", ["true"], true],
  ["account coercion", 992382645171, "992382645171"],
]) {
  test(`rejects ${label}`, () => {
    assert.equal(terraformInputMatches(actual, expected), false);
  });
}
test("string identities still require exact matches", () => {
  assert.equal(terraformInputMatches("ap-south-1", "ap-south-1"), true);
  assert.equal(terraformInputMatches("ap-south-1 ", "ap-south-1"), false);
});

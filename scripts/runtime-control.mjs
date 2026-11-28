import { execFileSync } from "node:child_process";

export const account = "992382645171";
export const region = "ap-south-1";
export const cluster = `arn:aws:ecs:${region}:${account}:cluster/order-platform-phase4-cluster`;
export const services = ["api", "worker", "publisher"];
export const families = [...services, "migrations"];
export const subnets = ["subnet-022206a94faffa567", "subnet-03d602d500bb7f64a"];
export const appGroup = "sg-09ee205b5eb8a0727";
export const albGroup = "sg-037d90e37d307a692";
export const dbGroup = "sg-065c024612a098e00";
export const dbName = "order-platform-phase9-postgres";
export const dbArn = `arn:aws:rds:${region}:${account}:db:${dbName}`;
export const zone = "519fbc35cfb537c354db08f3e2323bb3";
export const origin = "api-origin.tarunapps.com";
export const addresses = [
  ...families.map((name) => `aws_cloudwatch_log_group.${name}`),
  ...families.map((name) => `aws_ecs_task_definition.${name}`),
  ...services.map((name) => `aws_ecs_service.${name}`),
  "aws_db_instance.main",
  "aws_lb.api",
  "aws_lb_target_group.api",
  "aws_lb_listener.https",
  "aws_lb_listener_rule.api_origin",
  "cloudflare_dns_record.api_origin",
];

export class RuntimeCheckError extends Error {}
export function check(condition, label) {
  if (!condition) throw new RuntimeCheckError(`Runtime check failed: ${label}`);
}
export function managed(module) {
  if (!module) return [];
  return [
    ...(module.resources ?? []).filter(({ mode }) => mode === "managed"),
    ...(module.child_modules ?? []).flatMap(managed),
  ];
}
export function stateResources(state) {
  const outputs = state?.values?.outputs;
  check(
    !outputs?.aws_account_id || outputs.aws_account_id.value === account,
    "state account",
  );
  check(
    !outputs?.aws_region || outputs.aws_region.value === region,
    "state Region",
  );
  const entries = managed(state?.values?.root_module);
  const seen = new Set();
  for (const resource of entries) {
    check(
      addresses.includes(resource.address) && !seen.has(resource.address),
      "unexpected managed resource",
    );
    seen.add(resource.address);
  }
  return new Map(entries.map((resource) => [resource.address, resource]));
}
export function cli(binary, args, timeout = 30000) {
  return execFileSync(binary, args, {
    encoding: "utf8",
    timeout,
    maxBuffer: 16 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}
export function awsJson(service, operation, request = {}) {
  try {
    const response = JSON.parse(
      cli("aws", [
        service,
        operation,
        "--region",
        region,
        "--cli-input-json",
        JSON.stringify(request),
        "--output",
        "json",
        "--no-cli-pager",
      ]),
    );
    check(
      !response.nextToken &&
        !response.NextToken &&
        !response.Marker &&
        !response.NextMarker,
      "incomplete AWS pagination",
    );
    return response;
  } catch (error) {
    // The only expected absence case; access errors must not become "absent".
    if (
      service === "secretsmanager" &&
      operation === "describe-secret" &&
      /\(ResourceNotFoundException\)/.test(String(error.stderr ?? ""))
    )
      return { absent: true };
    throw new RuntimeCheckError(
      `Runtime check failed: AWS ${service}/${operation} failed`,
    );
  }
}
export function terraform(args, timeout = 20 * 60 * 1000) {
  return cli(
    "terraform",
    ["-chdir=infrastructure/terraform/runtime", ...args],
    timeout,
  );
}
export function checkCaller(identity) {
  check(
    identity?.Account === account &&
      identity.Arn?.startsWith(
        `arn:aws:sts::${account}:assumed-role/order-platform-github-runtime-deploy/`,
      ),
    "deployment identity",
  );
}
export function taskArnValid(arn) {
  return new RegExp(
    `^arn:aws:ecs:${region}:${account}:task/order-platform-phase4-cluster/[a-f0-9]{32}$`,
  ).test(arn ?? "");
}
export function familyOf(arn) {
  return families.find((name) =>
    new RegExp(
      `^arn:aws:ecs:${region}:${account}:task-definition/order-platform-phase9-${name}:[1-9][0-9]*$`,
    ).test(arn ?? ""),
  );
}

import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

const account = "992382645171";
const region = "ap-south-1";
const names = ["api", "worker", "publisher", "migrations"];
const commands = {
  api: ["start", "api"],
  worker: ["sqs:worker", "worker"],
  publisher: ["outbox:publish", "worker"],
  migrations: ["migrate:run", "api"],
};

function check(condition, label) {
  if (!condition) throw new Error(`Task verification failed: ${label}`);
}

function empty(value) {
  return value == null || (Array.isArray(value) && value.length === 0);
}

function environment(container) {
  check(Array.isArray(container.environment), "environment missing");
  const entries = container.environment.map(({ name, value }) => {
    check(
      typeof name === "string" && typeof value === "string",
      "environment entry",
    );
    return [name, value];
  });
  check(
    new Set(entries.map(([name]) => name)).size === entries.length,
    "duplicate environment variable",
  );
  return Object.fromEntries(entries);
}

export function validateTaskDefinition(expected, actual, digest, name) {
  check(names.includes(name), "task name");
  check(/^sha256:[0-9a-f]{64}$/.test(digest ?? ""), "image digest");
  const arnPattern = new RegExp(
    `^arn:aws:ecs:${region}:${account}:task-definition/order-platform-phase9-${name}:[1-9][0-9]*$`,
  );
  check(arnPattern.test(expected.arn ?? ""), "applied task ARN");
  check(
    actual?.taskDefinitionArn === expected.arn,
    "live revision differs from applied revision",
  );
  const taskSettings = {
    family: `order-platform-phase9-${name}`,
    cpu: "256",
    memory: "512",
    networkMode: "awsvpc",
    taskRoleArn: `arn:aws:iam::${account}:role/order-platform-phase4-task-role`,
    executionRoleArn: `arn:aws:iam::${account}:role/order-platform-phase4-execution-role`,
    status: "ACTIVE",
  };
  for (const [key, value] of Object.entries(taskSettings)) {
    check(actual[key] === value, `task ${key}`);
  }
  check(
    isDeepStrictEqual(actual.requiresCompatibilities, ["FARGATE"]),
    "Fargate compatibility",
  );
  check(
    empty(actual.volumes) &&
      !actual.proxyConfiguration &&
      !actual.pidMode &&
      !actual.ipcMode,
    "task isolation",
  );
  check(!actual.enableFaultInjection, "fault injection");
  check(
    !actual.runtimePlatform ||
      ((!actual.runtimePlatform.cpuArchitecture ||
        actual.runtimePlatform.cpuArchitecture === "X86_64") &&
        (!actual.runtimePlatform.operatingSystemFamily ||
          actual.runtimePlatform.operatingSystemFamily === "LINUX")),
    "runtime platform",
  );
  let appliedContainers;
  try {
    appliedContainers = JSON.parse(expected.container_definitions);
  } catch {
    throw new Error("Task verification failed: applied container JSON");
  }
  check(
    Array.isArray(appliedContainers) && appliedContainers.length === 1,
    "applied container count",
  );
  check(
    Array.isArray(actual.containerDefinitions) &&
      actual.containerDefinitions.length === 1,
    "live container count",
  );
  const container = actual.containerDefinitions[0];
  const applied = appliedContainers[0];
  check(
    container.name === name && container.essential === true,
    "container identity",
  );
  const image = `${account}.dkr.ecr.${region}.amazonaws.com/order-platform-phase4-api@${digest}`;
  check(
    container.image === image && applied.image === image,
    "container image",
  );
  const [command, workspace] = commands[name];
  check(
    isDeepStrictEqual(container.command, [
      "npm",
      "run",
      command,
      "--workspace",
      `@order-platform/${workspace}`,
    ]),
    "container command",
  );
  for (const key of [
    "entryPoint",
    "mountPoints",
    "volumesFrom",
    "secrets",
    "environmentFiles",
    "systemControls",
    "resourceRequirements",
    "dependsOn",
    "links",
    "extraHosts",
    "dnsServers",
    "dnsSearchDomains",
    "credentialSpecs",
    "ulimits",
  ]) {
    check(empty(container[key]), `container ${key}`);
  }
  for (const key of [
    "privileged",
    "interactive",
    "pseudoTerminal",
    "disableNetworking",
  ]) {
    check(!container[key], `container ${key}`);
  }
  for (const key of [
    "linuxParameters",
    "repositoryCredentials",
    "firelensConfiguration",
    "healthCheck",
    "dockerLabels",
    "dockerSecurityOptions",
    "user",
    "workingDirectory",
    "hostname",
  ]) {
    check(container[key] == null, `container ${key}`);
  }
  check(
    (container.cpu ?? 0) === 0 &&
      !container.memory &&
      !container.memoryReservation &&
      !container.restartPolicy?.enabled,
    "container resource overrides",
  );
  const env = environment(container);
  check(
    isDeepStrictEqual(env, environment(applied)),
    "environment differs from applied configuration",
  );
  const common = [
    "NODE_ENV",
    "AWS_REGION",
    "DB_HOST",
    "DB_PORT",
    "DB_NAME",
    "DB_SECRET_ID",
    "DATABASE_SSL_CA_PATH",
  ];
  const extra = ["api", "migrations"].includes(name)
    ? ["API_HOST", "API_PORT", "PRODUCT_IMAGE_BUCKET"]
    : [
        "ORDER_PROCESSING_QUEUE_URL",
        ...(name === "publisher" ? ["ORDER_EVENT_BUS_NAME"] : []),
      ];
  check(
    isDeepStrictEqual(Object.keys(env).sort(), [...common, ...extra].sort()),
    "environment variable set",
  );
  check(
    env.NODE_ENV === "production" &&
      env.AWS_REGION === region &&
      env.DB_PORT === "5432" &&
      env.DB_NAME === "order_platform" &&
      env.DATABASE_SSL_CA_PATH === "/app/certs/global-bundle.pem",
    "database environment",
  );
  check(
    /^order-platform-phase9-postgres\.[a-z0-9]+\.ap-south-1\.rds\.amazonaws\.com$/.test(
      env.DB_HOST,
    ),
    "database host",
  );
  check(
    new RegExp(
      `^arn:aws:secretsmanager:${region}:${account}:secret:rds!db-[A-Za-z0-9-]+$`,
    ).test(env.DB_SECRET_ID),
    "database secret reference",
  );
  if (extra.includes("API_HOST"))
    check(
      env.API_HOST === "0.0.0.0" &&
        env.API_PORT === "3000" &&
        !!env.PRODUCT_IMAGE_BUCKET,
      "API environment",
    );
  if (extra.includes("ORDER_PROCESSING_QUEUE_URL"))
    check(
      new RegExp(
        `^https://sqs\\.${region}\\.amazonaws\\.com/${account}/[A-Za-z0-9_-]+$`,
      ).test(env.ORDER_PROCESSING_QUEUE_URL),
      "queue URL",
    );
  if (name === "publisher")
    check(env.ORDER_EVENT_BUS_NAME === "order-platform-phase7", "event bus");
  const ports = container.portMappings ?? [];
  check(ports.length === (name === "api" ? 1 : 0), "container ports");
  if (name === "api")
    check(
      ports[0].containerPort === 3000 &&
        ports[0].protocol === "tcp" &&
        (ports[0].hostPort ?? 3000) === 3000,
      "API port",
    );
  check(
    isDeepStrictEqual(
      container.logConfiguration?.options,
      applied.logConfiguration?.options,
    ),
    "logging differs from applied configuration",
  );
  check(
    container.logConfiguration?.logDriver === "awslogs" &&
      isDeepStrictEqual(container.logConfiguration.options, {
        "awslogs-group": `/aws/order-platform/phase9/${name}`,
        "awslogs-region": region,
        "awslogs-stream-prefix": name,
      }) &&
      empty(container.logConfiguration.secretOptions),
    "logging configuration",
  );
}

export async function verifyAppliedTasks(state, digest, describe) {
  check(
    state?.values?.outputs?.aws_account_id?.value === account &&
      state?.values?.outputs?.aws_region?.value === region,
    "state account or Region",
  );
  const resources = state.values.root_module?.resources ?? [];
  const tasks = names.map((name) => {
    const matches = resources.filter(
      (resource) =>
        resource.address === `aws_ecs_task_definition.${name}` &&
        resource.mode === "managed",
    );
    check(matches.length === 1, "applied task missing or duplicated");
    const expected = matches[0].values;
    check(
      new RegExp(
        `^arn:aws:ecs:${region}:${account}:task-definition/order-platform-phase9-${name}:[1-9][0-9]*$`,
      ).test(expected?.arn ?? ""),
      "applied task ARN",
    );
    return { name, expected };
  });
  for (const { name, expected } of tasks) {
    const result = await describe(expected.arn);
    validateTaskDefinition(expected, result?.taskDefinition, digest, name);
    const env = environment(result.taskDefinition.containerDefinitions[0]);
    const database = resources.find(
      (resource) => resource.address === "aws_db_instance.main",
    )?.values;
    const data = resources.find(
      (resource) => resource.address === "data.terraform_remote_state.data",
    )?.values?.outputs;
    check(
      database?.address === env.DB_HOST &&
        database?.master_user_secret?.[0]?.secret_arn === env.DB_SECRET_ID,
      "database references differ from applied database",
    );
    check(
      data &&
        (["api", "migrations"].includes(name)
          ? env.PRODUCT_IMAGE_BUCKET === data.product_images_bucket_name
          : env.ORDER_PROCESSING_QUEUE_URL === data.orders_queue_url),
      "retained data reference",
    );
  }
  return tasks.length;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const state = JSON.parse(await readFile(process.argv[2], "utf8"));
    const count = await verifyAppliedTasks(
      state,
      process.env.IMAGE_DIGEST,
      (arn) =>
        JSON.parse(
          execFileSync(
            "aws",
            [
              "ecs",
              "describe-task-definition",
              "--region",
              region,
              "--task-definition",
              arn,
              "--output",
              "json",
              "--no-cli-pager",
            ],
            {
              encoding: "utf8",
              timeout: 30000,
              maxBuffer: 4 * 1024 * 1024,
              stdio: ["ignore", "pipe", "pipe"],
            },
          ),
        ),
    );
    console.log(`Verified ${count} applied task definition revisions.`);
  } catch {
    console.error(
      "Applied task verification failed; migrations and activation must not proceed.",
    );
    process.exitCode = 1;
  }
}

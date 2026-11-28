import assert from "node:assert/strict";
import test from "node:test";
import {
  validateTaskDefinition,
  verifyAppliedTasks,
} from "./verify-runtime-tasks.mjs";

const digest = `sha256:${"a".repeat(64)}`;
const region = "ap-south-1";
const account = "992382645171";
const host =
  "order-platform-phase9-postgres.example.ap-south-1.rds.amazonaws.com";
const secret = `arn:aws:secretsmanager:${region}:${account}:secret:rds!db-example-abcdef`;
const bucket = "project-images";
const queue = `https://sqs.${region}.amazonaws.com/${account}/orders`;
const names = ["api", "worker", "publisher", "migrations"];

function fixture(name = "api") {
  const command = {
    api: "start",
    worker: "sqs:worker",
    publisher: "outbox:publish",
    migrations: "migrate:run",
  }[name];
  const api = ["api", "migrations"].includes(name);
  const env = {
    NODE_ENV: "production",
    AWS_REGION: region,
    DB_HOST: host,
    DB_PORT: "5432",
    DB_NAME: "order_platform",
    DB_SECRET_ID: secret,
    DATABASE_SSL_CA_PATH: "/app/certs/global-bundle.pem",
    ...(api
      ? { API_HOST: "0.0.0.0", API_PORT: "3000", PRODUCT_IMAGE_BUCKET: bucket }
      : { ORDER_PROCESSING_QUEUE_URL: queue }),
    ...(name === "publisher"
      ? { ORDER_EVENT_BUS_NAME: "order-platform-phase7" }
      : {}),
  };
  const container = {
    name,
    image: `${account}.dkr.ecr.${region}.amazonaws.com/order-platform-phase4-api@${digest}`,
    essential: true,
    command: [
      "npm",
      "run",
      command,
      "--workspace",
      `@order-platform/${api ? "api" : "worker"}`,
    ],
    environment: Object.entries(env).map(([name, value]) => ({ name, value })),
    portMappings:
      name === "api"
        ? [{ containerPort: 3000, hostPort: 3000, protocol: "tcp" }]
        : [],
    logConfiguration: {
      logDriver: "awslogs",
      options: {
        "awslogs-group": `/aws/order-platform/phase9/${name}`,
        "awslogs-region": region,
        "awslogs-stream-prefix": name,
      },
    },
  };
  const arn = `arn:aws:ecs:${region}:${account}:task-definition/order-platform-phase9-${name}:7`;
  const expected = { arn, container_definitions: JSON.stringify([container]) };
  const actual = {
    taskDefinitionArn: arn,
    family: `order-platform-phase9-${name}`,
    cpu: "256",
    memory: "512",
    networkMode: "awsvpc",
    status: "ACTIVE",
    requiresCompatibilities: ["FARGATE"],
    taskRoleArn: `arn:aws:iam::${account}:role/order-platform-phase4-task-role`,
    executionRoleArn: `arn:aws:iam::${account}:role/order-platform-phase4-execution-role`,
    containerDefinitions: [container],
  };
  return { expected, actual };
}

for (const name of names)
  test(`accepts resolved ${name} definition`, () => {
    const { expected, actual } = fixture(name);
    validateTaskDefinition(expected, actual, digest, name);
  });

const failures = {
  "another revision": (task) => {
    task.taskDefinitionArn += "1";
  },
  "larger task": (task) => {
    task.cpu = "1024";
  },
  "wrong role": (task) => {
    task.taskRoleArn += "-admin";
  },
  "host networking": (task) => {
    task.networkMode = "host";
  },
  "inactive revision": (task) => {
    task.status = "INACTIVE";
  },
  "EC2 compatibility": (task) => {
    task.requiresCompatibilities.push("EC2");
  },
  "ARM platform": (task) => {
    task.runtimePlatform = { cpuArchitecture: "ARM64" };
  },
  "task volume": (task) => {
    task.volumes = [{ name: "extra" }];
  },
  sidecar: (task) => {
    task.containerDefinitions.push({ name: "extra" });
  },
  "wrong image": (task) => {
    task.containerDefinitions[0].image += "-wrong";
  },
  "command override": (task) => {
    task.containerDefinitions[0].command = ["sh"];
  },
  "entrypoint override": (task) => {
    task.containerDefinitions[0].entryPoint = ["sh"];
  },
  privileged: (task) => {
    task.containerDefinitions[0].privileged = true;
  },
  "root override": (task) => {
    task.containerDefinitions[0].user = "root";
  },
  "external environment file": (task) => {
    task.containerDefinitions[0].environmentFiles = [{ value: "external" }];
  },
  "extra secret": (task) => {
    task.containerDefinitions[0].secrets = [
      { name: "PASSWORD", valueFrom: "private" },
    ];
  },
  "duplicate variable": (task) => {
    task.containerDefinitions[0].environment.push({
      name: "NODE_ENV",
      value: "production",
    });
  },
  "different database": (task) => {
    task.containerDefinitions[0].environment.find(
      (env) => env.name === "DB_HOST",
    ).value = "other";
  },
  "changed logging": (task) => {
    task.containerDefinitions[0].logConfiguration.options["awslogs-group"] =
      "other";
  },
  "wrong port": (task) => {
    task.containerDefinitions[0].portMappings[0].hostPort = 80;
  },
};
for (const [label, mutate] of Object.entries(failures))
  test(`rejects ${label}`, () => {
    const { expected, actual } = fixture();
    mutate(actual);
    assert.throws(
      () => validateTaskDefinition(expected, actual, digest, "api"),
      /Task verification failed/,
    );
  });

test("accepts AWS defaults and environment ordering", () => {
  const { expected, actual } = fixture();
  actual.volumes = [];
  Object.assign(actual.containerDefinitions[0], {
    cpu: 0,
    mountPoints: [],
    volumesFrom: [],
    systemControls: [],
  });
  actual.containerDefinitions[0].logConfiguration.secretOptions = [];
  actual.containerDefinitions[0].environment.reverse();
  validateTaskDefinition(expected, actual, digest, "api");
});

function stateFixture() {
  const tasks = names.map((name) => ({ name, ...fixture(name) }));
  const state = {
    values: {
      outputs: {
        aws_account_id: { value: account },
        aws_region: { value: region },
      },
      root_module: {
        resources: [
          ...tasks.map(({ name, expected }) => ({
            address: `aws_ecs_task_definition.${name}`,
            mode: "managed",
            values: expected,
          })),
          {
            address: "aws_db_instance.main",
            values: {
              address: host,
              master_user_secret: [{ secret_arn: secret }],
            },
          },
          {
            address: "data.terraform_remote_state.data",
            values: {
              outputs: {
                product_images_bucket_name: bucket,
                orders_queue_url: queue,
              },
            },
          },
        ],
      },
    },
  };
  return {
    state,
    tasks,
    describe: async (arn) => ({
      taskDefinition: tasks.find(({ expected }) => expected.arn === arn)
        ?.actual,
    }),
  };
}

test("reads all four exact applied revisions", async () => {
  const { state, tasks, describe } = stateFixture();
  const calls = [];
  assert.equal(
    await verifyAppliedTasks(state, digest, async (arn) => {
      calls.push(arn);
      return describe(arn);
    }),
    4,
  );
  assert.deepEqual(
    calls,
    tasks.map(({ expected }) => expected.arn),
  );
});
test("fails before AWS calls for an invalid applied ARN", async () => {
  const { state } = stateFixture();
  state.values.root_module.resources[0].values.arn = "other-account";
  await assert.rejects(
    verifyAppliedTasks(state, digest, () =>
      assert.fail("AWS must not be called"),
    ),
    /applied task ARN/,
  );
});
test("rejects missing applied task", async () => {
  const { state, describe } = stateFixture();
  state.values.root_module.resources.shift();
  await assert.rejects(
    verifyAppliedTasks(state, digest, describe),
    /missing or duplicated/,
  );
});
test("rejects state account mismatch", async () => {
  const { state, describe } = stateFixture();
  state.values.outputs.aws_account_id.value = "other";
  await assert.rejects(
    verifyAppliedTasks(state, digest, describe),
    /state account or Region/,
  );
});
test("rejects environment that disagrees with resolved database", async () => {
  const { state, describe } = stateFixture();
  state.values.root_module.resources.find(
    (resource) => resource.address === "aws_db_instance.main",
  ).values.address = "other";
  await assert.rejects(
    verifyAppliedTasks(state, digest, describe),
    /database references/,
  );
});
test("rejects environment pointing to another bucket", async () => {
  const { state, describe } = stateFixture();
  state.values.root_module.resources.find(
    (resource) => resource.address === "data.terraform_remote_state.data",
  ).values.outputs.product_images_bucket_name = "other";
  await assert.rejects(
    verifyAppliedTasks(state, digest, describe),
    /retained data reference/,
  );
});
test("propagates AWS read failures without succeeding", async () => {
  const { state } = stateFixture();
  await assert.rejects(
    verifyAppliedTasks(state, digest, async () => {
      throw new Error("AWS read failed");
    }),
    /AWS read failed/,
  );
});

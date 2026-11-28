import assert from "node:assert/strict";
import test from "node:test";
import {
  healthContext,
  waitForServices,
  verifyRunningTasks,
  originRequest,
  smokeOrder,
} from "./runtime-health.mjs";
import {
  addresses,
  account,
  region,
  cluster,
  services,
  families,
  appGroup,
  subnets,
} from "./runtime-control.mjs";

const digest = `sha256:${"a".repeat(64)}`;
const header = "test-origin-header-only";
const image = `${account}.dkr.ecr.${region}.amazonaws.com/order-platform-phase4-api@${digest}`;
const noSleep = async () => {};

function fixture() {
  const resources = addresses.map((address) => ({
    address,
    mode: "managed",
    values: {},
  }));
  for (const name of families)
    resources.find(
      ({ address }) => address === `aws_ecs_task_definition.${name}`,
    ).values.arn =
      `arn:aws:ecs:${region}:${account}:task-definition/order-platform-phase9-${name}:7`;
  const targetGroup = `arn:aws:elasticloadbalancing:${region}:${account}:targetgroup/order-platform-phase9-api/abcdef123`;
  resources.find(
    ({ address }) => address === "aws_lb_target_group.api",
  ).values.arn = targetGroup;
  resources.push({
    address: "data.terraform_remote_state.foundation",
    mode: "data",
    values: { outputs: { origin_verify_header: header } },
  });
  const state = {
    values: {
      outputs: {
        aws_account_id: { value: account },
        aws_region: { value: region },
      },
      root_module: { resources },
    },
  };
  const context = healthContext(state, digest);
  const liveServices = services.map((name) => ({
    serviceName: `order-platform-phase9-${name}`,
    clusterArn: cluster,
    status: "ACTIVE",
    desiredCount: 1,
    runningCount: 1,
    pendingCount: 0,
    taskDefinition: context.expected[name],
    deployments: [{ rolloutState: "COMPLETED" }],
  }));
  const tasks = services.map((name, index) => ({
    taskArn: `arn:aws:ecs:${region}:${account}:task/order-platform-phase4-cluster/${String(index + 1).repeat(32)}`,
    clusterArn: cluster,
    taskDefinitionArn: context.expected[name],
    group: `service:order-platform-phase9-${name}`,
    launchType: "FARGATE",
    lastStatus: "RUNNING",
    desiredStatus: "RUNNING",
    containers: [{ name, lastStatus: "RUNNING", imageDigest: digest, image }],
    attachments: [
      {
        type: "ElasticNetworkInterface",
        status: "ATTACHED",
        details: [{ name: "networkInterfaceId", value: `eni-ab${index}` }],
      },
    ],
  }));
  const networks = services.map((name, index) => ({
    NetworkInterfaceId: `eni-ab${index}`,
    SubnetId: subnets[0],
    Groups: [{ GroupId: appGroup }],
    PrivateIpAddress: `10.0.1.${index + 10}`,
  }));
  const target = {
    TargetHealthDescriptions: [
      {
        Target: { Id: networks[0].PrivateIpAddress, Port: 3000 },
        TargetHealth: { State: "healthy" },
      },
    ],
  };
  const calls = [];
  const aws = async (service, operation, request) => {
    calls.push({ service, operation, request });
    if (operation === "describe-services") return { services: liveServices };
    if (operation === "list-tasks")
      return {
        taskArns: [
          tasks[
            services.indexOf(
              request.serviceName.replace("order-platform-phase9-", ""),
            )
          ].taskArn,
        ],
      };
    if (operation === "describe-tasks")
      return {
        tasks: tasks.filter(({ taskArn }) => request.tasks.includes(taskArn)),
      };
    if (operation === "describe-network-interfaces")
      return {
        NetworkInterfaces: networks.filter(({ NetworkInterfaceId }) =>
          request.NetworkInterfaceIds.includes(NetworkInterfaceId),
        ),
      };
    if (operation === "describe-target-health") return target;
    assert.fail(`Unexpected operation ${operation}`);
  };
  return { state, context, liveServices, tasks, networks, target, calls, aws };
}

test("accepts exact health state and obtains protected header", () => {
  const { context } = fixture();
  assert.equal(context.header, header);
});
test("rejects a missing origin credential", () => {
  const { state } = fixture();
  state.values.root_module.resources.pop();
  assert.throws(
    () => healthContext(state, digest),
    /origin credential missing/,
  );
});
test("rejects another target group", () => {
  const { state } = fixture();
  state.values.root_module.resources.find(
    ({ address }) => address === "aws_lb_target_group.api",
  ).values.arn = "other";
  assert.throws(() => healthContext(state, digest), /target group ARN/);
});
test("accepts three stable services and exact running task images/network", async () => {
  const { context, aws } = fixture();
  await waitForServices(context, aws, noSleep, 1);
  await verifyRunningTasks(context, aws);
});
for (const [label, mutate] of Object.entries({
  "wrong desired count": ({ liveServices }) => {
    liveServices[0].desiredCount = 2;
  },
  "wrong revision": ({ liveServices }) => {
    liveServices[0].taskDefinition += "1";
  },
  "failed rollout": ({ liveServices }) => {
    liveServices[0].deployments[0].rolloutState = "FAILED";
  },
  "pending tasks": ({ liveServices }) => {
    liveServices[0].pendingCount = 1;
  },
}))
  test(`rejects service ${label}`, async () => {
    const value = fixture();
    mutate(value);
    await assert.rejects(
      waitForServices(value.context, value.aws, noSleep, 1),
      /Runtime check failed/,
    );
  });
for (const [label, mutate] of Object.entries({
  "wrong task digest": ({ tasks }) => {
    tasks[0].containers[0].imageDigest = "other";
  },
  "wrong task group": ({ tasks }) => {
    tasks[0].group = "service:other";
  },
  "stopped task": ({ tasks }) => {
    tasks[0].lastStatus = "STOPPED";
  },
  "wrong subnet": ({ networks }) => {
    networks[0].SubnetId = "other";
  },
  "extra security group": ({ networks }) => {
    networks[0].Groups.push({ GroupId: "other" });
  },
  "unhealthy target": ({ target }) => {
    target.TargetHealthDescriptions[0].TargetHealth.State = "unhealthy";
  },
  "different target IP": ({ target }) => {
    target.TargetHealthDescriptions[0].Target.Id = "10.0.9.9";
  },
  "different target port": ({ target }) => {
    target.TargetHealthDescriptions[0].Target.Port = 80;
  },
}))
  test(`rejects ${label}`, async () => {
    const value = fixture();
    mutate(value);
    await assert.rejects(
      verifyRunningTasks(value.context, value.aws),
      /Runtime check failed/,
    );
  });

test("HTTPS requests use protected origin header and reject redirects", async () => {
  const request = originRequest(header, async (url, options) => {
    assert.equal(url, "https://api-origin.tarunapps.com/api/ready");
    assert.equal(options.headers["X-Origin-Verify"], header);
    assert.equal(options.redirect, "error");
    assert.equal(options.cache, "no-store");
    return { status: 200, json: async () => ({ status: "ready" }) };
  });
  assert.equal((await request("/api/ready")).status, 200);
  await assert.rejects(
    request("https://other.example/api/ready"),
    /smoke request path/,
  );
});

function smokeFixture() {
  const productId = "11111111-1111-4111-8111-111111111111";
  const orderId = "22222222-2222-4222-8222-222222222222";
  const calls = [];
  const responses = {
    "/api/ready": { status: 200, data: { status: "ready" } },
    "/api/health": { status: 200, data: { status: "ok" } },
    "/api/products": { status: 201, data: { data: { id: productId } } },
    "/api/orders": {
      status: 201,
      data: { data: { id: orderId, totalPaise: 12500 } },
    },
    [`/api/orders/${orderId}`]: {
      status: 200,
      data: {
        data: { id: orderId, totalPaise: 12500, status: "ready_to_ship" },
      },
    },
  };
  const request = async (path, method, body) => {
    calls.push({ path, method, body });
    const value = responses[path];
    if (value instanceof Error) throw value;
    return value;
  };
  return { responses, request, calls, orderId };
}
test("creates one product/order and verifies completed processing", async () => {
  const { request, calls } = smokeFixture();
  await smokeOrder(request, noSleep, 2, "test-unique");
  assert.equal(calls.filter(({ method }) => method === "POST").length, 2);
  assert.equal(
    calls.find(({ path }) => path === "/api/products").body.sku,
    "CD10-test-unique",
  );
});
test("readiness failure blocks all writes", async () => {
  const value = smokeFixture();
  value.responses["/api/ready"].status = 503;
  await assert.rejects(
    smokeOrder(value.request, noSleep, 2),
    /readiness timeout/,
  );
  assert.ok(!value.calls.some(({ method }) => method === "POST"));
});
test("ambiguous POST failure is not retried", async () => {
  const value = smokeFixture();
  value.responses["/api/orders"] = new Error("connection lost");
  await assert.rejects(
    smokeOrder(value.request, noSleep, 2),
    /connection lost/,
  );
  assert.equal(
    value.calls.filter(({ path }) => path === "/api/orders").length,
    1,
  );
});
test("worker not completing order fails the smoke test", async () => {
  const value = smokeFixture();
  value.responses[`/api/orders/${value.orderId}`].data.data.status = "pending";
  await assert.rejects(
    smokeOrder(value.request, noSleep, 2),
    /order processing timeout/,
  );
});
test("incorrect order total fails verification", async () => {
  const value = smokeFixture();
  value.responses[`/api/orders/${value.orderId}`].data.data.totalPaise = 1;
  await assert.rejects(
    smokeOrder(value.request, noSleep, 2),
    /order observation/,
  );
});

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { verifyAppliedTasks } from "./verify-runtime-tasks.mjs";
import {
  account,
  region,
  cluster,
  services,
  subnets,
  appGroup,
  origin,
  check,
  stateResources,
  awsJson,
  taskArnValid,
  RuntimeCheckError,
} from "./runtime-control.mjs";

function values(map, address) {
  const resource = map.get(address)?.values;
  check(resource, "health state resource missing");
  return resource;
}
export function healthContext(state, digest) {
  check(/^sha256:[a-f0-9]{64}$/.test(digest ?? ""), "health image digest");
  const map = stateResources(state);
  check(
    map.size === 17 &&
      state?.values?.outputs?.aws_account_id?.value === account &&
      state.values.outputs.aws_region?.value === region,
    "health state scope",
  );
  const expected = Object.fromEntries(
    services.map((name) => [
      name,
      values(map, `aws_ecs_task_definition.${name}`).arn,
    ]),
  );
  const targetGroup = values(map, "aws_lb_target_group.api").arn;
  check(
    new RegExp(
      `^arn:aws:elasticloadbalancing:${region}:${account}:targetgroup/order-platform-phase9-api/[a-f0-9]+$`,
    ).test(targetGroup),
    "target group ARN",
  );
  const foundation = state.values.root_module.resources.find(
    ({ address }) => address === "data.terraform_remote_state.foundation",
  )?.values?.outputs;
  const header = foundation?.origin_verify_header;
  check(
    typeof header === "string" && header.length >= 16 && !/[\r\n]/.test(header),
    "origin credential missing",
  );
  return { expected, targetGroup, header, digest };
}

export async function waitForServices(context, aws, sleep = delay, polls = 60) {
  for (let index = 0; index < polls; index++) {
    const response = await aws("ecs", "describe-services", {
      cluster,
      services: services.map((name) => `order-platform-phase9-${name}`),
    });
    check(
      (response.failures ?? []).length === 0 &&
        response.services?.length === 3 &&
        new Set(response.services.map(({ serviceName }) => serviceName))
          .size === 3,
      "service observation",
    );
    let stable = true;
    for (const name of services) {
      const service = response.services.find(
        ({ serviceName }) => serviceName === `order-platform-phase9-${name}`,
      );
      check(
        service?.clusterArn === cluster &&
          service.status === "ACTIVE" &&
          service.desiredCount === 1 &&
          service.taskDefinition === context.expected[name],
        "service identity or desired state",
      );
      check(
        !service.deployments?.some(
          ({ rolloutState }) => rolloutState === "FAILED",
        ),
        "service rollout failed",
      );
      stable &&=
        service.runningCount === 1 &&
        service.pendingCount === 0 &&
        service.deployments?.length === 1 &&
        service.deployments[0].rolloutState === "COMPLETED";
    }
    if (stable) return;
    await sleep(10000);
  }
  check(false, "service stability timeout");
}

export async function verifyRunningTasks(context, aws) {
  let apiIp;
  for (const name of services) {
    const found = await aws("ecs", "list-tasks", {
      cluster,
      serviceName: `order-platform-phase9-${name}`,
    });
    check(
      found.taskArns?.length === 1 &&
        taskArnValid(found.taskArns[0]) &&
        !found.nextToken,
      "service task count",
    );
    const response = await aws("ecs", "describe-tasks", {
      cluster,
      tasks: found.taskArns,
    });
    check(
      (response.failures ?? []).length === 0 && response.tasks?.length === 1,
      "running task response",
    );
    const task = response.tasks[0];
    check(
      task.taskArn === found.taskArns[0] &&
        task.clusterArn === cluster &&
        task.taskDefinitionArn === context.expected[name] &&
        task.group === `service:order-platform-phase9-${name}` &&
        task.launchType === "FARGATE" &&
        task.lastStatus === "RUNNING" &&
        task.desiredStatus === "RUNNING" &&
        task.containers?.length === 1,
      "running task identity",
    );
    const container = task.containers[0];
    check(
      container.name === name &&
        container.lastStatus === "RUNNING" &&
        container.imageDigest === context.digest &&
        container.image ===
          `${account}.dkr.ecr.${region}.amazonaws.com/order-platform-phase4-api@${context.digest}`,
      "running container image",
    );
    const attachment = task.attachments?.find(
      ({ type, status }) =>
        type === "ElasticNetworkInterface" && status === "ATTACHED",
    );
    const details = Object.fromEntries(
      (attachment?.details ?? []).map(({ name, value }) => [name, value]),
    );
    check(
      /^eni-[a-f0-9]+$/.test(details.networkInterfaceId ?? ""),
      "task network attachment",
    );
    const network = await aws("ec2", "describe-network-interfaces", {
      NetworkInterfaceIds: [details.networkInterfaceId],
    });
    check(network.NetworkInterfaces?.length === 1, "task network response");
    const eni = network.NetworkInterfaces[0];
    check(
      eni.NetworkInterfaceId === details.networkInterfaceId &&
        subnets.includes(eni.SubnetId) &&
        isDeepStrictEqual(
          eni.Groups?.map(({ GroupId }) => GroupId),
          [appGroup],
        ) &&
        /^\d+\.\d+\.\d+\.\d+$/.test(eni.PrivateIpAddress ?? ""),
      "task network placement",
    );
    if (name === "api") apiIp = eni.PrivateIpAddress;
  }
  const targets = await aws("elbv2", "describe-target-health", {
    TargetGroupArn: context.targetGroup,
  });
  check(
    targets.TargetHealthDescriptions?.length === 1 &&
      targets.TargetHealthDescriptions[0].Target?.Id === apiIp &&
      targets.TargetHealthDescriptions[0].Target.Port === 3000 &&
      targets.TargetHealthDescriptions[0].TargetHealth?.State === "healthy",
    "ALB target health",
  );
}

export function originRequest(header, fetcher = fetch) {
  return async (path, method = "GET", body) => {
    check(
      /^\/api\/(ready|health|products|orders(?:\/[a-f0-9-]+)?)$/.test(path),
      "smoke request path",
    );
    const response = await fetcher(`https://${origin}${path}`, {
      method,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
      headers: {
        "content-type": "application/json",
        "X-Origin-Verify": header,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, data: await response.json() };
  };
}

export async function smokeOrder(
  request,
  sleep = delay,
  polls = 60,
  unique = randomUUID(),
) {
  let ready = false;
  for (let index = 0; index < polls; index++) {
    try {
      const response = await request("/api/ready");
      ready = response.status === 200 && response.data?.status === "ready";
    } catch {
      /* Retry GET readiness only; never repeat a possibly committed POST. */
    }
    if (ready) break;
    await sleep(3000);
  }
  check(ready, "API readiness timeout");
  const health = await request("/api/health");
  check(health.status === 200 && health.data?.status === "ok", "API liveness");
  const product = await request("/api/products", "POST", {
    sku: `CD10-${unique}`,
    name: "CD health verification product",
    pricePaise: 12500,
    initialQuantity: 2,
  });
  const productId = product.data?.data?.id;
  check(
    product.status === 201 && /^[a-f0-9-]{36}$/.test(productId ?? ""),
    "smoke product creation",
  );
  const order = await request("/api/orders", "POST", {
    items: [{ productId, quantity: 1 }],
  });
  const orderId = order.data?.data?.id;
  check(
    order.status === 201 &&
      /^[a-f0-9-]{36}$/.test(orderId ?? "") &&
      order.data.data.totalPaise === 12500,
    "smoke order creation",
  );
  for (let index = 0; index < polls; index++) {
    const observed = await request(`/api/orders/${orderId}`);
    check(
      observed.status === 200 &&
        observed.data?.data?.id === orderId &&
        observed.data.data.totalPaise === 12500,
      "smoke order observation",
    );
    if (observed.data.data.status === "ready_to_ship") return;
    await sleep(3000);
  }
  check(false, "order processing timeout");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const state = JSON.parse(await readFile(process.argv[2], "utf8"));
    const context = healthContext(state, process.env.IMAGE_DIGEST);
    await verifyAppliedTasks(state, context.digest, (arn) =>
      awsJson("ecs", "describe-task-definition", { taskDefinition: arn }),
    );
    await waitForServices(context, awsJson);
    await verifyRunningTasks(context, awsJson);
    await smokeOrder(originRequest(context.header));
    // Recheck stability after the transaction rather than trusting a pre-smoke snapshot.
    await waitForServices(context, awsJson, delay, 6);
    await verifyRunningTasks(context, awsJson);
    console.log(
      "Backend VERIFIED: three stable services, exact images/network, healthy ALB/API and completed order processing.",
    );
  } catch (error) {
    if (error instanceof RuntimeCheckError) console.error(error.message);
    console.error(
      "Backend health verification failed; deployment must not be reported healthy.",
    );
    process.exitCode = 1;
  }
}

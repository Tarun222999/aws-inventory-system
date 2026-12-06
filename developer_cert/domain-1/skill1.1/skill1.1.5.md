# Skill 1.1.5 - Interact with AWS APIs and SDKs

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.1:** Develop code for applications that are hosted on AWS.<br>
**Official skill:** Develop code that interacts with AWS services by using APIs and AWS SDKs.

Aligned with the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html), checked December 1, 2026.

## 1. Study material

### A. AWS service APIs versus your application API

Your application may expose `POST /orders` to customers. Internally, it can call the **AWS SQS API** to enqueue work or the **AWS S3 API** to retrieve an object. These are distinct interfaces.

```text
Customer --> your Order API --> AWS SDK --> SQS service API
```

An **SDK** is a language-specific library that helps your program call service APIs. It provides clients and operation types, handles protocol details, and can resolve credentials, sign requests, and retry eligible failures. The CLI is another client of AWS APIs; the Console is not required for application calls.

AWS SDK for JavaScript v3 uses modular packages such as `@aws-sdk/client-sqs` and `@aws-sdk/client-s3`. You can use a service client with command objects and `client.send(...)`.

Source: [JavaScript SDK v3 interfaces and modular packages](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/migrating.html).

### B. Understand the parts of a call

Illustrative TypeScript for an existing **standard** SQS queue. This is study code, not a command to run against AWS:

```ts
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";

// Reuse the client across operations in the same process.
const sqs = new SQSClient({ region: "ap-south-1" });

export async function enqueueOrder(queueUrl: string, orderId: string) {
  const result = await sqs.send(new SendMessageCommand({
    QueueUrl: queueUrl,
    MessageBody: JSON.stringify({ orderId }),
  }));

  return result.MessageId;
}
```

Read it in order:

1. The package supplies the SQS client and `SendMessage` operation.
2. The client specifies the intended Region.
3. `QueueUrl` identifies the existing destination queue.
4. `MessageBody` is a string containing application data.
5. `await` obtains the submission result or throws an error.

A successful `SendMessage` means the message was accepted; it does not prove order processing completed. FIFO queues have additional requirements, so do not assume this standard-queue example covers every queue configuration.

Source: [SQS SendMessage API](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_SendMessage.html).

### C. Credentials identify a caller; permissions authorize an operation

The Node.js SDK has a default credential provider chain. It can resolve credentials without embedding keys in source code. The effective source depends on the process configuration and provider precedence.

Typical application identities:

| Environment | Appropriate source |
| --- | --- |
| Local developer machine | Approved profile/federated sign-in, such as IAM Identity Center |
| Lambda | Function execution role credentials |
| ECS application container | Task role credentials |

**Project connection:** our app uses the ECS **task role** for service calls. The **execution role** supports ECS platform work such as pulling images and delivering configured container logs; it is not the application SDK identity.

Temporary credentials include a session token. Let the supported provider obtain and refresh them rather than copying a short-lived value into code. Unexpected environment credentials can override the identity you intended, so inspect configuration when the wrong principal appears.

Source: [Node.js credential provider chain](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html).

Most authenticated AWS service API calls require signed requests, commonly SigV4. The SDK signs supported calls using the resolved credentials. A signature authenticates the request; authorization still depends on policies and applicable controls. Raw HTTP calls do not automatically inherit SDK signing behavior.

Source: [AWS request signing](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv.html).

### D. Region, resource identifiers, and network access are separate

For a failed call, distinguish:

- **Credential resolution:** did the process obtain valid credentials?
- **Authorization:** may this principal perform this action on this resource?
- **Addressing:** does the identifier belong to the intended account/Region?
- **Connectivity:** can the runtime reach the service endpoint?
- **Input validity:** does the request satisfy the API contract?

An IAM allow does not create a network path. A private ECS task still needs an appropriate service-access design. A correct network path does not grant permission. The same resource name can exist in different Regions/accounts; do not treat a name alone as globally unique.

Use operation-specific identifiers: SQS `SendMessage` takes a queue URL, while an IAM policy commonly identifies that queue by ARN. SDK types and API references help catch identifier mistakes.

### E. Handle results and errors deliberately

Do not assume a resolved batch request means every record succeeded. Some service batch APIs return successful and failed entries together. Inspect per-entry outcomes and retry only eligible failures with the appropriate duplicate protections.

For thrown errors, record safe context: operation, error name, and request ID when available. Do not log credentials, session tokens, secrets, or full sensitive payloads. Preserve enough evidence to distinguish access errors, throttling, timeouts, and invalid input.

SDK retry settings vary by implementation/version/configuration. Count SDK attempts before wrapping a call in your own retry loop. Retrying a write after an ambiguous timeout can duplicate effects; use a supported idempotency mechanism or reconcile the operation outcome. See [Skill 1.1.3](skill1.1.3.md).

Reference: [AWS SDK retry behavior](https://docs.aws.amazon.com/sdkref/latest/guide/feature-retry-behavior.html).

### F. Pagination: one response may not contain everything

List operations can return a page plus a token for the next page. Continue according to that service's pagination contract. A short page is not always proof that there are no further results.

SDK v3 paginators simplify supported operations. Example for an existing S3 bucket, shown for reading only:

```ts
import { S3Client, paginateListObjectsV2 } from "@aws-sdk/client-s3";

const s3 = new S3Client({ region: "ap-south-1" });

export async function listKeys(bucket: string) {
  const keys: string[] = [];
  for await (const page of paginateListObjectsV2(
    { client: s3 },
    { Bucket: bucket },
  )) {
    for (const object of page.Contents ?? []) {
      if (object.Key !== undefined) keys.push(object.Key);
    }
  }
  return keys;
}
```

This loop follows pages rather than reading only the first response. For a large listing, process incrementally instead of keeping all keys in memory. Service-specific pagination tokens are not interchangeable with object keys or identifiers.

Source: [AWS S3 JavaScript v3 examples](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_s3_code_examples.html).

### G. Practical code habits

- Keep resource identifiers and environment configuration outside business logic.
- Reuse suitable clients rather than constructing one for each item.
- Validate application input before making a service call.
- Understand whether the response is an accepted operation, completed operation, page, or batch result.
- Mock the client boundary for local learning; a mock success does not prove live IAM or network access.

The examples above are not executed by reading this lesson. They omit deployment setup and are not a replacement for our reviewed AWS cost-safety procedure.

## 2. Five practice questions

Original exam-style scenarios. Choose one answer unless stated otherwise.

### Question 1

An ECS application must send order messages to SQS without embedded long-lived keys. Which identity should supply its SDK credentials?

A. The customer browser's password

B. A root access key stored in the image

C. The ECS task role with scoped permissions

D. The image repository name

### Question 2

A developer uses an SDK with valid credentials, but `SendMessage` returns AccessDenied. Which statement is most accurate?

A. A signed request automatically grants all permissions

B. Authentication and authorization differ; inspect the effective principal and applicable permission controls

C. Replace the queue URL with a random queue ARN

D. Retry without limits because policy denials always resolve immediately

### Question 3

A script lists objects in an S3 bucket but only examines the first response. More objects exist than fit that response. Which change addresses the missing results?

A. Follow pagination using the operation's token contract or an SDK paginator

B. Increase IAM permissions to AdministratorAccess

C. Treat the first object's key as a universal continuation token

D. Change the application's HTTP response code to 200

### Question 4

An AWS batch API returns HTTP success with both successful and failed record entries. What should the application do?

A. Treat every entry as successful

B. Discard all successful entries and retry the whole batch forever

C. Assume SDK signing failed

D. Inspect per-entry results and retry eligible failures with appropriate duplicate handling

### Question 5

A private ECS task has a role allowing SQS access but cannot establish a connection to the service. Which TWO checks are most useful? **Choose TWO.**

A. Whether the container image contains root credentials

B. Whether its subnet/routing/endpoints provide an intended service-access path

C. Whether the SDK is using the intended Region and destination identifier

D. Whether the API returns a prettier error body to customers

E. Whether removing timeouts can guarantee eventual connection

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - C

The task role provides the application's service identity. Scope it to the required queue operation and resource.

- **A:** a browser password is not the task's AWS service identity.
- **B:** embeds powerful long-lived credentials unnecessarily.
- **D:** a repository name is not a credential source.

### Question 2 - B

Valid credentials and signing do not imply permission. Identify the caller and inspect relevant policy controls, including explicit denies where applicable.

- **A:** confuses authentication with authorization.
- **C:** `SendMessage` requires the correct queue URL, not a random identifier.
- **D:** unbounded retries do not repair a policy configuration problem.

### Question 3 - A

Paginated operations need continuation until the service indicates completion. A paginator automates this for supported APIs.

- **B:** broad permissions do not change pagination behavior.
- **C:** keys and pagination tokens have different purposes.
- **D:** the application's HTTP status does not retrieve more AWS records.

### Question 4 - D

Transport/request success and entry success can differ. Handle each outcome according to the batch API contract.

- **A:** silently loses failed work.
- **B:** creates unnecessary repeated work and unbounded retries.
- **C:** partial service results do not establish a signing failure.

### Question 5 - B and C

Permissions, connectivity, and addressing are independent checks. Confirm the route to the correct endpoint/resource.

- **A:** root credentials are not a network repair.
- **D:** presentation does not fix backend connectivity.
- **E:** infinite waiting cannot establish a missing network path.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [JavaScript SDK v3](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/migrating.html) | Clients, commands, and modular packages |
| [Node credential providers](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html) | Credential source and precedence |
| [SigV4](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv.html) | Signing versus authorization |
| [SQS SendMessage](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_SendMessage.html) | Inputs, identifiers, and result meaning |
| [S3 SDK examples](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_s3_code_examples.html) | Pagination and service calls |

### Optional local exercise

Use a fake client whose `send` method returns a message ID, then one that throws AccessDenied. Explain how your wrapper should behave and what it may safely log. Next, simulate two list pages and verify your reasoning includes both. No real credentials, SDK calls, queues, or buckets are required.

[Previous: Skill 1.1.4](skill1.1.4.md) | [Next: Skill 1.1.6](skill1.1.6.md) | [All notes](../../README.md)

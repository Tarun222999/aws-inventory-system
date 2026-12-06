# Skill 1.2.4 - Integrate Lambda with AWS services

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.2:** Develop code for AWS Lambda.<br>
**Focus:** Service calls from code, event source mappings, and destinations, including API Gateway and DynamoDB integrations.

Scope checked against the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) on December 6, 2026.

## 1. Study material

### A. Distinguish three directions

| Mechanism | Direction | Example |
| --- | --- | --- |
| Function SDK call | Function calls another service | Handler writes a DynamoDB item |
| Incoming trigger/mapping | Service data causes function execution | API Gateway request or DynamoDB stream batch |
| Destination | Invocation outcome is forwarded | Async failure record sent for investigation |

Writing an SDK call inside a handler does not configure a trigger. Creating a trigger does not grant the handler permission to access every downstream service. A destination is not automatically the handler's HTTP response.

### B. API Gateway: request into an HTTP result

```text
Client --> API Gateway --> Lambda handler --> service call
Client <-- HTTP response <-- business result
```

A typical Lambda proxy integration converts the HTTP request into a documented event. The handler reads the path/body/headers and returns the expected response contract. Payload formats vary by API type/configuration; match the actual integration rather than assuming one universal event shape.

API Gateway needs permission to invoke the function, typically through a scoped Lambda resource-based permission. The Lambda execution role separately authorizes service calls made by the handler.

For example, gateway invocation permission and `dynamodb:GetItem` on a table solve different directions of access. Browser-user authorization is another layer; it is not automatically the function's AWS service identity.

Source: [Lambda and API Gateway](https://docs.aws.amazon.com/lambda/latest/dg/services-apigateway.html).

### C. Calling DynamoDB from code

A handler can use an SDK client to read or write an existing table. Supply the correct Region, table identifier, keys, and data representation. Its execution role needs the relevant actions on the intended resources.

Illustrative TypeScript fragment for reading, not a live AWS exercise:

```ts
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";

const doc = DynamoDBDocumentClient.from(
  new DynamoDBClient({ region: "ap-south-1" }),
);

export async function readOrder(table: string, orderId: string) {
  const response = await doc.send(new GetCommand({
    TableName: table,
    Key: { orderId }, // illustrative partition-only key schema
  }));
  return response.Item;
}
```

This reads a table; it does not enable or consume DynamoDB Streams. Handle an absent item deliberately, and validate caller access before revealing order data.

Reference: [DynamoDB document client](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/migrate-dynamodb-doc-client.html).

### D. DynamoDB Streams: react to table changes

With a stream enabled on a table, a Lambda event source mapping reads change records and invokes a handler with batches. The stream view determines whether records include keys, old images, new images, or both images.

```text
Table write --> DynamoDB Stream --> Lambda mapping --> handler
```

The function's execution role needs the stream-reading permissions used by the mapping, plus any permissions for downstream actions. Stream image data uses DynamoDB attribute representations; use appropriate decoding instead of assuming every image is a native JavaScript object.

Changes may be processed repeatedly under retries. Avoid feedback loops where the handler writes another matching change indefinitely. Filter intended event types and use idempotent processing. Preserve awareness of stream retention and failure settings.

Source: [Lambda and DynamoDB Streams](https://docs.aws.amazon.com/lambda/latest/dg/with-ddb.html).

### E. SQS mapping: read queued work

A mapping polls SQS and invokes the function with a batch. The execution role needs appropriate receive/delete/attribute permissions and any required encryption-key access. A successful batch allows deletion; partial batch responses require compatible mapping and handler behavior.

Source: [Lambda and SQS](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html).

This does not require an endless polling loop in your handler. It also does not mean SQS directly uses Lambda's asynchronous invocation queue. Review [Skill 1.2.3](skill1.2.3.md) when choosing failure controls.

### F. Destinations send outcome records

For asynchronous invocations, configure on-success or on-failure destinations for the intended integration. Lambda needs permission to deliver the invocation record to that destination. A failure destination attached to a stream mapping is a separate configuration with its own supported contract.

Source: [Async invocation records](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-retain-records.html).

Do not assume an on-success destination replaces explicitly updating business status. Your application may still need to record an order's state transactionally with its business change.

### G. Trace permissions and data contracts end to end

For every arrow, identify:

1. Who initiates it: API Gateway, a mapping, Lambda code, or destination delivery?
2. Which identity or resource policy authorizes it?
3. Which payload format reaches the receiver?
4. What acknowledgement means success at that boundary?
5. Who retries and who handles duplicates?
6. Which network path is required?

**Project connection:** our report flow can query private RDS, write S3, and notify another service. Each arrow needs its own permitted operation and error semantics. A successful database query does not prove the S3 write or notification succeeded.

For API calls from a VPC-connected function, routing/endpoints and IAM remain separate checks. Do not broaden permissions to repair a missing network path, or make a database public to repair a stream-reader policy error.

### Quick revision

**SDK call** performs work from code. **Trigger** initiates an invocation. **Event source mapping** polls queue/stream records. **Destination** forwards an outcome record for the applicable invocation mechanism. Keep those concepts separate.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A Lambda handler calls `GetItem` to read DynamoDB. Which statement is true?

A. It automatically enabled DynamoDB Streams

B. It configured an SQS event source mapping

C. It created an API Gateway route

D. It made a service API call from code; triggers and stream mappings are separate

### Question 2

API Gateway invokes a function that reads a table. Which TWO permissions serve different required directions? **Choose TWO.**

A. A database password in the browser URL

B. Scoped permission for API Gateway to invoke the function

C. Appropriate DynamoDB read permission on the Lambda execution role

D. Root credentials embedded in the deployment

E. A cache TTL instead of authorization

### Question 3

A team wants a handler to react to table item updates. Which configuration fits?

A. Enable the appropriate DynamoDB stream and create a Lambda event source mapping with the required permissions

B. Add a `GetItem` call and assume it subscribes to future writes

C. Set an environment variable named TRIGGER and do nothing else

D. Return an HTTP 200 response from an unrelated API

### Question 4

A DynamoDB Streams handler updates the same item on every event, repeatedly triggering new work. What should the developer address?

A. Increase all retries indefinitely

B. Disable idempotency

C. Treat all stream updates as user requests

D. Restrict intended events/updates and make the reaction loop-safe and repeat-safe

### Question 5

A configured async on-failure destination receives no records because delivery is denied. Which response is appropriate?

A. Assume the destination configuration guarantees delivery

B. Inspect destination permissions and delivery-failure evidence

C. Open the RDS port to the internet

D. Delete the original application contract

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - D

An SDK operation is not an incoming event subscription.

- **A:** stream configuration is separate.
- **B:** queue polling requires a mapping.
- **C:** a gateway route is a separate resource/integration.

### Question 2 - B and C

Invocation permission and downstream execution-role permission govern distinct arrows.

- **A:** exposes a credential and does not provide the required AWS authorization.
- **D:** unnecessarily embeds privileged long-lived keys.
- **E:** expiration is not permission.

### Question 3 - A

The stream exposes changes, and the mapping connects those changes to Lambda processing.

- **B:** a point read does not register a subscription.
- **C:** a string variable does not create integration resources.
- **D:** an unrelated response cannot configure the flow.

### Question 4 - D

The reaction must distinguish intended changes and avoid generating endless matching events.

- **A:** amplifies the loop.
- **B:** removes protection against repeated effects.
- **C:** confuses database changes with authenticated client requests.

### Question 5 - B

Destination delivery is an authorized operation that can fail and must be monitored.

- **A:** confuses configuration with verified behavior.
- **C:** unrelated public ingress does not fix destination access.
- **D:** a contract change does not resolve denied delivery.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [API Gateway integration](https://docs.aws.amazon.com/lambda/latest/dg/services-apigateway.html) | Invocation and response contract |
| [DynamoDB Streams](https://docs.aws.amazon.com/lambda/latest/dg/with-ddb.html) | Change records and polling |
| [SQS integration](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html) | Mapping responsibilities |
| [Async destinations](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-retain-records.html) | Outcome delivery |

### Optional paper exercise

Draw an API Gateway order read, a DynamoDB Streams audit reaction, and an SQS worker. For each, label event shape, caller, permissions, success meaning, and retry owner. No AWS calls or deployments are required.

[Previous: Skill 1.2.3](skill1.2.3.md) | [Next: Skill 1.3.1](../skill1.3/skill1.3.1.md) | [All notes](../../README.md)

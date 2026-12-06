# Skill 1.1.7 - Serialize and deserialize service data

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.1:** Develop code for applications that are hosted on AWS.<br>
**Focus:** Serialize and deserialize data when integrating application code with AWS services.

Scope checked against the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) on December 2, 2026.

## 1. Study material

### A. What do these words mean?

**Serialization** converts an in-memory value into a representation suitable for sending or storing, such as JSON text or bytes. **Deserialization** reconstructs values from that representation.

```text
JavaScript object --> JSON text --> SQS message
Worker object     <-- JSON text <-- SQS message
```

```ts
const original = { orderId: "o-123", quantity: 2 };
const text = JSON.stringify(original); // object -> string
const decoded: unknown = JSON.parse(text); // string -> value
```

Serialization answers **how to represent data**, not whether the data is valid, trusted, encrypted, or authorized.

References: [JSON.stringify](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify), [JSON.parse](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/parse).

### B. Match the service boundary, not just the language type

An SQS message body is a string. Sending an object usually means deliberately serializing it; applying JavaScript's generic string conversion can produce `[object Object]`, which is not your JSON document.

Receiving a message does not automatically reconstruct the business object. A Lambda SQS event is already a structured event with a `Records` array, but each record's `body` remains a string. Parse the body according to your message contract.

```ts
// Illustrative fragment for one SQS record, not a deployed handler.
const candidate: unknown = JSON.parse(record.body);
```

Sources: [SQS SendMessage input](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_SendMessage.html), [Lambda SQS event examples](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html).

### C. Know which envelope you received

AWS often adds metadata around your business payload. An **envelope** identifies things such as the source, message ID, and event type.

| Integration | Where business data may be found |
| --- | --- |
| Direct SQS message in Lambda | JSON text in a record's `body` |
| SNS to SQS with default wrapping | SNS envelope inside SQS body; published text in `Message` |
| SNS to SQS with raw delivery enabled | Published message directly in SQS body |
| EventBridge event received as an object | Application event detail under `detail` |

Parse each documented text layer exactly once. Parsing an already-deserialized object is a different mistake from failing to parse a nested string. Avoid repeatedly parsing until something happens to work; that hides contract errors.

Source: [SNS raw message delivery](https://docs.aws.amazon.com/sns/latest/dg/sns-large-payload-raw-message-delivery.html).

### D. Successful parsing is not validation

All of these are valid JSON: `null`, `42`, `[]`, and `{"quantity":"two"}`. They are not necessarily valid order messages. TypeScript's `as OrderMessage` is a compile-time assertion, not a runtime check of incoming data.

Use runtime validation after parsing. This local example illustrates a narrow contract:

```ts
type OrderMessage = { orderId: string; quantity: number };

function decodeOrder(body: string): OrderMessage {
  const value: unknown = JSON.parse(body);
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Expected order object");
  }
  const item = value as Record<string, unknown>;
  if (typeof item.orderId !== "string" || item.orderId.trim() === "" ||
      typeof item.quantity !== "number" || !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1) {
    throw new Error("Invalid order fields");
  }
  return { orderId: item.orderId, quantity: item.quantity };
}
```

Malformed input should enter a deliberate error path. Do not swallow parsing errors, mark work successful, and lose the message. For batches, isolate failing records using the integration's supported handling.

### E. Representation can lose meaning

JSON does not preserve every JavaScript type:

- A Date normally becomes a string; parsing does not automatically restore a Date instance.
- `undefined` object fields are omitted by `JSON.stringify`; undefined array entries become null.
- BigInt is not directly serializable by the default stringify behavior.
- Integers beyond JavaScript's safe integer range can lose precision. Use an agreed string representation when needed.
- Circular object references fail default serialization.

Choose explicit timestamp, numeric, optional-field, and schema-version conventions. For money, an agreed integer minor-unit representation or decimal string is often preferable to assuming floating-point arithmetic preserves exact amounts.

Reference: [JSON serialization behavior](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify).

### F. Bytes, base64, and service-specific formats

UTF-8 encodes text as bytes. Base64 represents bytes as text; it is **not encryption**. SDKs may perform wire-format encoding for binary fields. Read the API contract so you do not accidentally base64-encode data twice.

In a Lambda Kinesis event, record data is base64 text. A Node handler can decode it with `Buffer.from(data, "base64").toString("utf8")`, then parse JSON if the producer's payload contract is JSON. Decoding does not establish trust.

Reference: [Node Buffer encodings](https://nodejs.org/api/buffer.html).

DynamoDB's low-level API uses typed attribute values, for example `{ "quantity": { "N": "2" } }`. The document client accepts native JavaScript values and marshals them. Do not mix low-level attribute maps with document-client inputs unintentionally. Configure undefined-value handling deliberately.

Source: [DynamoDB document client](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/migrate-dynamodb-doc-client.html).

**Project connection:** API payloads, outbox records, and SQS worker messages are distinct boundaries. Keep the order-event contract explicit rather than passing arbitrary database objects everywhere.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A Lambda receives SQS records. A record's body contains `{"orderId":"o-1","quantity":2}` as text. What should the handler do?

A. Treat the entire Records array as a single order

B. Parse the body and validate the resulting value against the message contract

C. Assume TypeScript types validate the message automatically

D. Base64-encode it to authorize the order

### Question 2

An SNS-to-SQS subscription switches to raw message delivery. The consumer previously parsed the SQS body as an SNS envelope and then parsed `Message`. What must change?

A. Always parse three layers regardless of input

B. Stop all runtime validation

C. Adapt decoding to the new contract: the published message is directly in the SQS body

D. Replace the queue URL with the parsed body

### Question 3

Which TWO statements are correct? **Choose TWO.**

A. Base64 encoding does not provide encryption

B. `JSON.parse` always returns an object of your desired TypeScript interface

C. JSON automatically restores Date objects

D. A parsed payload still needs runtime validation

E. Any valid JSON is a valid order message

### Question 4

An external system sends a numeric identifier larger than JavaScript's safe integer range. It must retain exact digits. Which contract is appropriate?

A. Convert it to Number and accept any rounding

B. Drop trailing digits

C. Store the number in a boolean field

D. Represent it as an agreed decimal string and validate its format

### Question 5

A developer passes native JavaScript values to DynamoDB's low-level API and receives a type/shape error. Which explanation best fits?

A. The low-level API expects typed AttributeValue shapes; a document client can marshal native values

B. IAM policies automatically serialize every object shape

C. A successful JSON parse guarantees every service accepts the result

D. Increasing retries fixes an incompatible input structure

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - B

The message body is text. Decode its representation, then check its application meaning.

- **A:** loses the batch/record distinction.
- **C:** compile-time types do not check external input.
- **D:** encoding is unrelated to authorization.

### Question 2 - C

Raw delivery removes the SNS envelope for SQS. The decoder must match the configured transport contract.

- **A:** arbitrary repeated parsing hides mistakes.
- **B:** raw delivery does not make data trustworthy.
- **D:** resource addressing and payload data are separate.

### Question 3 - A and D

Encoding is reversible representation, and syntax-valid JSON still needs contract checks.

- **B:** a parsed value may be a primitive, array, null, or incompatible object.
- **C:** dates generally return as strings unless explicitly reconstructed.
- **E:** valid syntax does not establish valid business data.

### Question 4 - D

A documented string representation avoids precision loss for identifiers.

- **A:** can alter identity.
- **B:** discards required information.
- **C:** cannot represent the identifier.

### Question 5 - A

Use the representation expected by the selected client/API layer.

- **B:** IAM decides permissions, not payload marshalling.
- **C:** service schemas differ.
- **D:** repetition does not repair input shape.

</details>

## 4. Extended learning

| Resource | Focus |
| --- | --- |
| [JSON.stringify](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify) | Type conversion and loss |
| [JSON.parse](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/parse) | Syntax versus validation |
| [SNS raw delivery](https://docs.aws.amazon.com/sns/latest/dg/sns-large-payload-raw-message-delivery.html) | Envelope changes |
| [DynamoDB document client](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/migrate-dynamodb-doc-client.html) | Native values and marshalling |

### Optional local exercise

Try valid JSON, malformed JSON, null, and an order with a string quantity against the decoder. Then sketch direct SQS and wrapped SNS-to-SQS payloads. Explain the decoding layers without sending messages or creating resources.

[Previous: Skill 1.1.6](skill1.1.6.md) | [Next: Skill 1.1.8](skill1.1.8.md) | [All notes](../../README.md)

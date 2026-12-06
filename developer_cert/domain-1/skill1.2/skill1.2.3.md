# Skill 1.2.3 - Handle Lambda event lifecycles and errors

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.2:** Develop code for AWS Lambda.<br>
**Focus:** Event lifecycle, retries, destinations, and dead-letter handling.

Scope checked against the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) on December 6, 2026.

## 1. Study material

### A. Start by identifying who owns the event

An invocation can be accepted, waiting, running, successful, retryable, discarded, or captured for investigation. The component responsible for these transitions depends on how the function was invoked.

| Invocation path | Who manages the relevant retry/recovery flow? |
| --- | --- |
| Direct synchronous call | Caller/calling service handles the returned result and its retry policy |
| Direct asynchronous Lambda invocation | Lambda manages its internal event queue and configured asynchronous controls |
| SQS event source mapping | Queue visibility/redrive plus Lambda mapping and batch handling |
| DynamoDB Streams mapping | Stream position/retention plus mapping retry/age/batch settings |

Do not apply one mechanism's retry count or DLQ configuration to all four.

### B. Synchronous failures return to the invoker

For a direct synchronous invocation, distinguish failure to invoke from an error returned by the handler. A transport success status alone does not prove business success. The caller must inspect the appropriate result/error fields and decide whether a bounded, safe retry is justified.

API Gateway also has its own integration/error-to-HTTP behavior. Catching an exception and returning `{statusCode: 500}` can produce an application error response while the Lambda invocation itself completes normally. Your retry design must use the signal the integration actually observes.

Reference: [Synchronous invocation](https://docs.aws.amazon.com/lambda/latest/dg/invocation-sync.html).

### C. Asynchronous acceptance is not completion

For asynchronous invocation, Lambda accepts an event into its queue and processes it later. A successful acceptance response is not the handler's final result.

By default, a function error produces two additional processing attempts. Throttling and service/system errors follow different queue retry behavior. Maximum event age and retry settings limit processing opportunities; events may expire before successful handling. Duplicates remain possible even when no function error is returned.

Source: [Asynchronous errors and retries](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html).

Always decide what happens after retries stop. An expired event is not equivalent to a completed order.

### D. Destinations versus asynchronous DLQs

An asynchronous **destination** can receive an invocation record for success or terminal failure, depending on configuration. The record includes request/response context. A Lambda asynchronous **DLQ** retains discarded original event content with associated message metadata rather than the same full invocation record.

These are function asynchronous-invocation features. They are not the same as the source SQS queue's DLQ or a stream mapping's failure destination.

Delivery to a destination can itself fail because of permissions, unsupported target configuration, or size constraints. Monitor delivery-failure signals and verify the receiving resource. Configuring a destination is not evidence that records are reaching it.

Source: [Capturing asynchronous invocation records](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-retain-records.html).

### E. SQS lifecycle

Lambda's event source mapping polls messages and invokes the handler synchronously with a batch. Messages are hidden during visibility. On successful handling, the integration deletes them; on failure, messages can become visible again. An appropriate source-queue redrive policy moves repeatedly unsuccessful work to its DLQ.

If one record fails and the whole batch is reported failed, successful records can be repeated. Configure `ReportBatchItemFailures` and return the failed message identifiers when implementing partial batch responses.

Illustrative standard-queue response:

```json
{"batchItemFailures":[{"itemIdentifier":"failed-message-id"}]}
```

The response works only with the relevant mapping configuration and correct IDs. Do not catch every exception and return an empty failure list: that can acknowledge work that never completed. FIFO queues require ordering-aware handling, including stopping after a failure and reporting unprocessed records as required by the integration guidance.

Source: [Lambda with SQS](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html).

### F. Streams lifecycle

DynamoDB Streams and Kinesis use stream positions and batch processing rather than SQS visibility/delete semantics. Repeated failures can delay progress in the affected shard.

Mapping controls can bound retry attempts and record age. Splitting failed batches can isolate a bad record. Partial batch responses and a failure destination must follow the specific stream integration contract; do not reuse SQS message IDs where stream sequence numbers are required.

Source: [DynamoDB stream failures](https://docs.aws.amazon.com/lambda/latest/dg/services-dynamodb-errors.html).

### G. Business correctness across retries

Our worker can fail after the database commits but before a success acknowledgement. The next delivery must not repeat the inventory effect. Use a durable idempotency boundary, not only an in-memory set that disappears with the execution environment.

For external side effects, such as payment, use a supported idempotency mechanism or reconciliation. Logging an event as seen does not automatically make every remote effect atomic.

Record correlation/event IDs and safe outcome evidence. Investigate and fix a poison message or code defect before controlled redrive. Replaying every failed event forever can recreate the incident and repeat side effects.

### Quick revision

Ask: **How was the function invoked? Who retries? What stops retries? What captures failed work? Can a repeat apply the business effect twice?** Answer those before choosing a DLQ or destination.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A direct asynchronous invocation is accepted, but the handler later fails. Which statement is correct?

A. Acceptance proves the business operation succeeded

B. The original caller receives the final handler result in the acceptance response

C. Lambda applies asynchronous processing controls; acceptance and completion are different

D. Every invocation path has the same retry count

### Question 2

A team needs request/response context for terminal asynchronous function failures. Which feature should it evaluate?

A. An on-failure asynchronous destination and its delivery permissions

B. A random HTTP status in an unrelated API

C. S3 lifecycle transition alone

D. A cache TTL

### Question 3

One message fails in a standard SQS batch; the rest succeed. Which TWO changes support retrying only the failed record? **Choose TWO.**

A. Return success for every failure

B. Configure the mapping to report batch item failures

C. Disable the source queue's retention

D. Return the failed record's message ID in `batchItemFailures`

E. Apply Lambda asynchronous retry settings instead of queue handling

### Question 4

A DynamoDB stream consumer has a poison record. Which statement is accurate?

A. It must delete the record using SQS DeleteMessage

B. SQS visibility timeout is the stream checkpoint

C. A function asynchronous DLQ automatically governs every stream failure

D. Review stream-mapping retry, age, batch-isolation, and failure-destination controls

### Question 5

A handler commits an inventory update, then crashes before acknowledgement. What protection is most relevant?

A. A durable idempotent business operation that tolerates another delivery

B. An in-memory flag as the only record of completion

C. A larger response string

D. Mark every DLQ record successful without processing

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - C

Lambda acceptance precedes asynchronous execution and its final outcome.

- **A:** confuses lifecycle stages.
- **B:** asynchronous acceptance does not contain the final handler result.
- **D:** retry ownership depends on the integration.

### Question 2 - A

Destinations can carry an invocation record, but delivery must be authorized and monitored.

- **B:** unrelated HTTP output does not capture invocation evidence.
- **C:** storage transition is not invocation-failure routing.
- **D:** expiration is not failure capture.

### Question 3 - B and D

Both mapping configuration and a correct handler response are needed.

- **A:** acknowledges unfinished work.
- **C:** retention is not partial-batch reporting.
- **E:** SQS is a polling integration, not the internal asynchronous queue.

### Question 4 - D

Stream mappings have their own progression and failure controls.

- **A:** a stream is not an SQS queue.
- **B:** visibility and checkpoints are different concepts.
- **C:** function asynchronous DLQs do not replace stream-mapping configuration.

### Question 5 - A

A repeat must recognize or safely preserve the completed effect.

- **B:** execution environments can disappear or run concurrently.
- **C:** payload length does not protect a transaction.
- **D:** falsifies completion and loses work.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Async error handling](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html) | Retry classes and event age |
| [Invocation records](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-retain-records.html) | Destinations versus DLQs |
| [SQS integration](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html) | Visibility and partial batches |
| [DynamoDB stream errors](https://docs.aws.amazon.com/lambda/latest/dg/services-dynamodb-errors.html) | Stream retry and failure capture |

### Optional paper exercise

Trace one failed order through direct async Lambda, SQS, and DynamoDB Streams. For each, label the retry owner, terminal condition, failure capture, and duplicate protection. No live invocations or resources are required.

[Previous: Skill 1.2.2](skill1.2.2.md) | [Next: Skill 1.2.4](skill1.2.4.md) | [All notes](../../README.md)

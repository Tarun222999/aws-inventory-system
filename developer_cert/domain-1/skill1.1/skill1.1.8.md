# Skill 1.1.8 - Implement event-driven patterns

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.1:** Develop code for applications that are hosted on AWS.<br>
**Focus:** Implement event-driven patterns using EventBridge, S3 notifications, SQS, and SNS.

Scope checked against the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) on December 2, 2026.

## 1. Study material

### A. Move from pattern names to an event flow

An event records a fact such as `OrderPlaced` or `ImageUploaded`. A producer emits the fact, an intermediary routes/buffers it, and consumers perform independent reactions.

```text
Order saved --> OrderPlaced event --> matching consumers
```

The event contract should identify the event type, schema version, occurrence time, business event ID, and relevant data. A request/correlation ID helps tracing but is not automatically a deduplication key: one request can create multiple legitimate events.

Events describe facts; commands request actions. `OrderPlaced` and `SendReceipt` can both be messages, but consumers should understand their different intent.

### B. EventBridge rules select events

EventBridge event buses route events using patterns that match envelope and detail fields. For example, a producer publishes source `order-platform.orders`, type `OrderPlaced`, and detail including `status`.

Illustrative matching pattern:

```json
{
  "source": ["order-platform.orders"],
  "detail-type": ["OrderPlaced"],
  "detail": { "status": ["ACCEPTED"] }
}
```

This selects the intended combination; it does not transform every event into a successful order. Test matching and nonmatching samples, including field names, nesting, and value types.

Publication acceptance, target delivery, and successful business processing are separate outcomes. Inspect `PutEvents` entry results and downstream evidence.

Sources: [EventBridge events](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-events.html), [event patterns](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-event-patterns.html).

### C. S3 notifications react to object activity

An image-upload flow can be:

```text
Upload to S3 incoming/ --> object-created notification --> processor
Processor writes thumbnail to thumbnails/
```

S3 supports destinations including Lambda, SNS, SQS, and EventBridge integration. Direct S3 notification delivery does not support SQS FIFO queues; routing through EventBridge is an available alternative when that target type is required. Check destination Region and permission requirements for the selected path.

Notifications can be duplicated or arrive out of order. Make handling safe for repeats. Avoid a loop where a function writes to the same location/event scope that triggers itself. Separate prefixes or buckets and configure matching filters.

Source: [S3 event types and destinations](https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-how-to-event-types-and-destinations.html).

A notification contains object metadata, not necessarily the object's content. Fetch the object with appropriate permission if needed. Classic S3 notification object keys are URL-encoded; decode according to the documented format. If correctness depends on a specific object revision, use versioning/version identifiers where supported rather than assuming a later read of the same key returns the triggering content.

Source: [S3 event structure](https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-content-structure.html).

### D. SNS fans out; SQS buffers work

Suppose email and analytics both need each order:

```text
                    +--> Email SQS queue --> worker
Order --> SNS topic +
                    +--> Analytics SQS queue --> worker
```

Each queue gives its recipient independent buffering. SNS subscription filtering can select the messages a subscriber needs. A single shared queue with different consumers distributes work competitively; it does not intentionally deliver each event to both business recipients.

Source: [SNS-to-SQS fanout](https://docs.aws.amazon.com/sns/latest/dg/sns-sqs-as-subscriber.html).

For SQS-triggered Lambda, a Lambda event source mapping polls and invokes with batches. Successful handling allows deletion; failures can be retried according to queue/mapping behavior. Partial batch responses help avoid replaying successful records alongside failures. This is not Lambda's internal asynchronous invocation queue.

Source: [Lambda SQS integration](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html).

### E. Configure the right failure boundary

For EventBridge target delivery, retriable failures follow the configured retry policy. A target DLQ can retain undeliverable events after retries are exhausted. It does not automatically catch every business exception after a destination accepted the event.

For a Lambda target, inspect Lambda's own processing-error handling. For an SQS worker, inspect visibility, redrive, and handler behavior. A queue subscription or rule is not proof that end-to-end work is succeeding.

Source: [EventBridge delivery retries](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-retry-policy.html).

**Project connection:** the outbox separates committing an order from recoverable publication. Idempotent consumers protect against repeats. Keep those protections when adding a second consumer; do not assume the broker makes the database and message publication one transaction.

### F. Implementation checklist

1. Define the event and its compatibility rules.
2. Select routing, fanout, or buffering based on consumer requirements.
3. Configure publishing and target permissions; connectivity alone is insufficient.
4. Make business effects idempotent and define any ordering requirements.
5. Place retries/DLQs at the relevant boundary and plan controlled recovery.
6. Observe publication failures, unmatched events where measurable, delivery failures, queue age, and processing outcomes.

Do not put secrets or unnecessary personal data in events. Every recipient, retry copy, archive, and log can extend where that data lives.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A consumer needs only `OrderPlaced` events from one application source with `detail.status` equal to `ACCEPTED`. Which feature best fits?

A. An EventBridge rule with an event pattern matching those fields

B. A database password in each event

C. An ALB that broadcasts all HTTP traffic

D. Increasing every Lambda timeout

### Question 2

An image processor writes thumbnails back to the same S3 bucket and repeatedly triggers itself. Which TWO choices address the design? **Choose TWO.**

A. Retry without limits

B. Write outputs to a separate prefix or bucket

C. Assume S3 automatically identifies and suppresses all business recursion

D. Restrict triggering notifications to the intended input objects

E. Disable authorization on the output bucket

### Question 3

Email and analytics need independent copies of each order and independent backlogs. Which approach fits?

A. One SQS queue where both consumers compete

B. One Lambda log group as a replacement for messages

C. SNS fanout to a separate SQS queue for each consumer

D. Delete messages before either consumer sees them

### Question 4

EventBridge successfully delivers an event to a target. The downstream business operation later fails. What should the developer conclude?

A. The event could never have been delivered

B. Delivery success proves business success

C. The event bus automatically rolls back every database

D. The developer must inspect the target's processing/failure mechanism, not only delivery status

### Question 5

An S3 notification triggers a function to process a product image. Which statement is most accurate?

A. The function should handle duplicates and identify/decode the referenced object according to the event contract

B. Every notification contains the image's full binary contents

C. Notifications guarantee a globally ordered, exactly-once business effect

D. The object key is automatically a database credential

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - A

Patterns match event envelope/detail fields to select target deliveries.

- **B:** exposes a secret and does not route events.
- **C:** load balancing is not this event-pattern mechanism.
- **D:** timeouts do not select event content.

### Question 2 - B and D

Separate output scope and input-only filtering prevent the processor from reacting to its own writes.

- **A:** amplifies repeated execution.
- **C:** the application must design a safe event scope.
- **E:** weakens security without solving recursion.

### Question 3 - C

Fanout creates independent recipient deliveries; queues isolate their backlogs.

- **A:** distributes work rather than copying it to every recipient.
- **B:** logs are not the required delivery/buffering mechanism.
- **D:** discards unfinished work.

### Question 4 - D

Transport delivery and business processing are different stages with different failure owners.

- **A:** processing can fail after successful delivery.
- **B:** mistakes an intermediate acknowledgement for the final outcome.
- **C:** event routing does not provide cross-system transactional rollback.

### Question 5 - A

Use event metadata to locate the intended object and make processing repeat-safe.

- **B:** the event normally references the object rather than embedding the full file.
- **C:** duplicates and ordering require application care.
- **D:** a key identifies stored data, not database authentication.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [EventBridge patterns](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-event-patterns.html) | Selecting intended events |
| [S3 notification destinations](https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-how-to-event-types-and-destinations.html) | Trigger paths and limitations |
| [S3 event structure](https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-content-structure.html) | Object references and encoded keys |
| [SNS and SQS](https://docs.aws.amazon.com/sns/latest/dg/sns-sqs-as-subscriber.html) | Independent buffered recipients |
| [EventBridge retries](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-retry-policy.html) | Delivery failure boundaries |

### Optional paper exercise

Sketch an image-upload event flow and an order-notification fanout. For each, mark permissions, duplicate protection, failure capture, and the business-completion signal. Include one nonmatching event and one output object that must not retrigger processing. No AWS deployment is required.

[Previous: Skill 1.1.7](skill1.1.7.md) | [Next: Skill 1.1.9](skill1.1.9.md) | [All notes](../../README.md)

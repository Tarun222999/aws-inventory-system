# Skill 1.1.2 - Choose synchronous or asynchronous patterns

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.1:** Develop code for applications that are hosted on AWS.<br>
**Official skill:** Choose between synchronous and asynchronous patterns (for example, Amazon API Gateway synchronous invocation, Amazon SQS based asynchronous processing, Amazon EventBridge event-driven workflows).

Aligned with the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html), checked December 1, 2026.

## 1. Study material

### A. The deciding question: does the caller need the result now?

**Synchronous:** the caller waits for the operation's response before continuing its business flow. **Asynchronous:** the caller hands off work and obtains the eventual result separately, if a result is needed.

| Requirement | Typical choice | Example |
| --- | --- | --- |
| Display a current product price immediately | Synchronous | API returns the requested price |
| Generate a report that may take minutes | Asynchronous | Accept a job, return an ID, process later |
| Notify multiple systems after an order | Asynchronous events | Publish `OrderPlaced` to interested consumers |
| Confirm a prerequisite before the next user action | Often synchronous | Return an authorization decision |

An asynchronous operation need not be slow; the distinction is whether the caller waits for its business result. Asynchronous processing adds result tracking and eventual-completion handling.

### B. Synchronous API Gateway and Lambda flow

In a typical API Gateway Lambda proxy integration:

```text
Client --> API Gateway --> Lambda --> dependency
Client <-- API response <-- result <-- dependency
```

The client expects the response during that request. Downstream latency affects the caller, and each layer has its own timeout. A function's configured runtime limit does not automatically extend an API integration or client timeout.

For a direct Lambda Invoke API call, `RequestResponse` is the synchronous invocation type. Inspect both invocation errors and the function result: a successful invocation HTTP status alone does not prove the application succeeded. Function errors can be reported separately. Direct synchronous function failures are not automatically replayed by Lambda as asynchronous events; the caller or calling service owns its retry policy.

Source: [Synchronous Lambda invocation](https://docs.aws.amazon.com/lambda/latest/dg/invocation-sync.html).

### C. An asynchronous business flow can start with a synchronous HTTP request

```text
Client --> POST /reports --> persist/submit job
Client <-- accepted + job ID

Queue --> worker --> report result
Client --> GET /reports/{jobId} --> current status/result
```

The HTTP request waits for an acknowledgement, while report generation continues later. A common response is HTTP `202 Accepted`, with a status URL or operation ID. That status means accepted, not completed successfully.

Possible job states are `PENDING`, `RUNNING`, `SUCCEEDED`, and `FAILED`. Define who updates them and what the client should do on failure. Polling, a callback, or a push notification can deliver the eventual outcome; pick one the requirements support.

For our project, an accepted order can have background work pending. Avoid treating a quick API response as proof the worker finished. The database/publication gap still needs the outbox design described in [Skill 1.1.1](skill1.1.1.md).

### D. Lambda asynchronous invocation is a specific service mechanism

Direct Lambda Invoke with `InvocationType=Event` queues an event inside Lambda and returns an acceptance response without the handler's business result. S3 notifications and SNS can invoke Lambda this way.

Lambda manages this asynchronous event queue and its error handling. By default, a function error gets two additional attempts; throttling and system errors have different retry behavior. Configure event age, retry limits, and an appropriate failure destination or DLQ. Duplicate events remain possible.

Do not apply these settings to every integration just because the overall application is asynchronous.

Sources: [Asynchronous Lambda invocation](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async.html), [asynchronous errors and retries](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html).

### E. SQS processing is asynchronous for the producer, but Lambda polls it

```text
Producer --> SQS
             ^
             | Lambda event source mapping polls messages
             +--> invokes function with a batch
```

The producer does not wait for business processing. However, Lambda's SQS event source mapping polls the queue and invokes the function synchronously. This is different from Lambda's internal asynchronous invocation queue.

Successful batch processing allows messages to be deleted. Failure can make messages visible again after the visibility timeout. Configure partial batch responses to avoid retrying successful records alongside failed ones. Duplicate handling and the source queue's redrive policy still matter.

Source: [Using Lambda with SQS](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html).

### F. EventBridge: event routing and delivery are not business completion

A publisher submits events to an event bus; rules route matches to targets. A successful publication does not establish that every target finished processing. When using `PutEvents`, inspect per-entry results rather than assuming every entry succeeded from the request status alone.

Distinguish these stages:

1. **Publication:** was the event accepted by the bus?
2. **Delivery:** could EventBridge deliver it to the target?
3. **Processing:** did the target's business operation succeed?

For retriable target-delivery errors, EventBridge's default policy retries for up to 24 hours and up to 185 attempts. Configure a target DLQ for exhausted delivery failures. A Lambda handler failure after accepted delivery follows Lambda's processing/error mechanism, not a guarantee that EventBridge observes and retries the business operation.

Source: [EventBridge target-delivery retries](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-retry-policy.html).

### G. Choice checklist and exam traps

- Choose synchronous interaction when the caller needs the operation's result immediately and it fits the latency budget.
- Choose asynchronous processing when acceptance is enough now and completion can happen later.
- Plan for status reporting, retained work, duplicates, retries, and failed jobs.
- JavaScript `async`/`await` does not by itself make an API's business interaction asynchronous. An HTTP caller can still wait for the final result.
- Synchronous does not imply sequential execution of every internal task; a handler can call dependencies concurrently and still return one final response.
- A queue buffers work; it does not remove downstream capacity limits or guarantee exactly-once business effects.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A product page must show the requested item's current price during page loading. The lookup normally completes quickly. Which design best meets the requirement?

A. Accept the lookup as a report job and provide no immediate price

B. Publish the lookup to SNS and assume the browser receives the answer

C. Use a synchronous API request that returns the price within a bounded timeout

D. Use a DLQ as the price-response store

### Question 2

A report takes several minutes. Users can check back later, and the system must preserve accepted jobs. Which TWO choices form an appropriate design? **Choose TWO.**

A. Durably record/submit the job and return an operation ID after acceptance

B. Return a final success response before validating or submitting the job

C. Keep every client connection open indefinitely

D. Process jobs in the background and expose status/result retrieval

E. Treat queue acceptance as proof the report was generated

### Question 3

A developer calls Lambda with `InvocationType=Event` and receives status 202. What does this establish?

A. Every downstream database write succeeded

B. Lambda accepted the event for asynchronous processing

C. The handler returned its business result to the caller

D. The event can never be processed more than once

### Question 4

An SQS queue triggers a Lambda function through an event source mapping. A developer configures Lambda asynchronous-invocation retry settings and expects them to govern SQS message retries. Which correction is accurate?

A. SQS invokes the function through Lambda's internal asynchronous queue

B. Lambda cannot process SQS messages

C. The caller must hold an HTTP request open until the SQS message finishes

D. The mapping polls SQS and invokes synchronously; queue visibility, batch handling, and redrive policies govern the queue-processing flow

### Question 5

EventBridge accepts an event. Delivery to a Lambda target succeeds, but the handler later fails. Which statement is most accurate?

A. Accepted delivery and successful business processing are different; inspect Lambda's processing and failure handling

B. EventBridge acceptance proves the order completed

C. Every handler exception automatically causes EventBridge to retry the event 185 times

D. EventBridge blocks the publisher until the handler finishes

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - C

The caller needs the lookup result now, and the operation fits a short request/response flow.

- **A:** changes the immediate-result requirement.
- **B:** a publication does not implement a browser response path.
- **D:** a DLQ isolates failed work; it is not the requested query API.

### Question 2 - A and D

Acceptance and completion are separate. A durable handoff plus an operation ID and later result retrieval meets both timing and recovery needs.

- **B:** claims an outcome without a successful handoff.
- **C:** ignores client/integration timeouts and consumes resources unnecessarily.
- **E:** submission does not prove execution succeeded.

### Question 3 - B

The response acknowledges asynchronous event acceptance; the handler result is not returned by that call.

- **A:** downstream writes happen later and can fail.
- **C:** describes a synchronous business result.
- **D:** asynchronous delivery can produce duplicates.

### Question 4 - D

An SQS event source mapping is a polling integration. Its delivery path differs from direct asynchronous Lambda invocation.

- **A:** confuses two distinct mechanisms.
- **B:** SQS is a supported event source.
- **C:** the producer does not need to wait for queue processing.

### Question 5 - A

Trace the failure at the layer that owns it. Delivery retries and handler-processing retries have different responsibilities.

- **B:** publication is not business completion.
- **C:** EventBridge's delivery-retry policy is not a universal retry policy for every handler exception.
- **D:** event publication does not wait for the final handler result.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Synchronous Lambda invocation](https://docs.aws.amazon.com/lambda/latest/dg/invocation-sync.html) | RequestResponse and function-error reporting |
| [Asynchronous Lambda invocation](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async.html) | Event acceptance versus execution |
| [Using Lambda with SQS](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html) | Polling, batches, and retry ownership |
| [EventBridge retry policy](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-retry-policy.html) | Delivery failures and target DLQs |

### Optional paper exercise

Draw two versions of a report endpoint: one that returns the completed report and another that returns an accepted job ID. Mark the response boundary, durable handoff, status store, and failure paths. Explain what the user sees when processing fails after acceptance. No AWS resources are required.

[Previous: Skill 1.1.1](skill1.1.1.md) | [Next: Skill 1.1.3](skill1.1.3.md) | [All notes](../../README.md)

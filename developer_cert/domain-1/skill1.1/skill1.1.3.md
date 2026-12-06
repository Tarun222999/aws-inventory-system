# Skill 1.1.3 - Create fault-tolerant and resilient applications

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.1:** Develop code for applications that are hosted on AWS.<br>
**Official skill:** Create and maintain fault-tolerant and resilient applications (for example, by configuring retry with backoff, graceful degradation).

Aligned with the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html), checked December 1, 2026.

## 1. Study material

### A. Design for partial failure

A distributed request can fail at the network, application, database, or dependency boundary. One component can be unhealthy while others still work.

**Fault tolerance** means continuing required operation despite specified faults. **Resilience** includes resisting disruption, limiting its impact, and recovering. Neither means every request always succeeds.

In our order platform, an email failure should not necessarily disable product browsing. A payment uncertainty, however, must not be turned into a false claim that payment succeeded. Decide which functionality is essential and what safe reduced functionality looks like.

### B. Bound remote calls with timeouts

Set a maximum wait for dependency calls. Otherwise slow calls can hold connections and other resources until the whole application is affected.

Distinguish connection establishment from waiting for a response, and account for the overall request deadline. A dependency timeout plus retries and delays must fit the caller's remaining time.

**Timeout does not mean no effect occurred.** A payment may commit while its response is lost. Retrying blindly can repeat the charge.

Illustrative budget: an API has 2 seconds remaining. Three dependency attempts of 800 ms each already exceed that budget before backoff. Bound both attempt duration and total operation time.

Source: [Amazon Builders' Library: timeouts, retries, and jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/).

### C. Retry only failures that can improve

| Failure | Usual response |
| --- | --- |
| Temporary network interruption or eligible service error | Consider a bounded retry if safe |
| Throttling | Back off; respect service retry guidance and reduce pressure |
| Invalid input | Correct the request rather than repeating it unchanged |
| Access denied | Diagnose permissions/configuration rather than retrying indefinitely |
| Ambiguous write outcome | Use idempotency and/or check operation state |

AWS SDKs already implement retry strategies for supported failures. Review the SDK version, retry mode, and maximum attempts before adding another loop. Settings and defaults can vary; `maxAttempts` counts the initial request as well as retries in SDKs using that setting.

Source: [AWS SDK retry behavior](https://docs.aws.amazon.com/sdkref/latest/guide/feature-retry-behavior.html).

### D. Exponential backoff and jitter

**Backoff** spaces retries out. **Exponential backoff** increases the delay after repeated failures. **Jitter** randomizes timing so many clients do not all retry together.

Illustrative full-jitter policy, not a universal AWS SDK formula:

```text
retryIndex starts at 0 for the first retry
ceiling = min(cap, baseDelay * 2^retryIndex)
delay = random value between 0 and ceiling
```

With a 100 ms base and 1 second cap, early delay ceilings are 100, 200, 400, 800, then 1,000 ms. Actual randomized delays differ. Also bound attempts and elapsed time; a cap on delay alone still permits endless retries.

Avoid independent retry loops at every layer. If three layers each allow three total attempts, the innermost dependency can receive up to 27 attempts for one original request. Check SDK retries as part of the combined budget.

### E. Make repeated requests safe with idempotency

Use a stable operation/idempotency key for retries of the same business intent. Store the outcome or processing state so repeats do not reapply the effect. Validate that the same key is not reused with different request details.

Example: the worker records an order-processing operation ID and inventory change atomically. A repeated message sees the completed operation and avoids another deduction. This requires appropriate uniqueness and transaction boundaries; a separate check followed by an unprotected update can race.

For external payments, use the provider's idempotency mechanism or reconcile its operation status. A local record alone cannot atomically protect a remote charge across every crash window.

Our outbox makes publication recoverable, while consumer idempotency handles repeated publication. They solve different parts of the flow.

Reference: [Transactional outbox considerations](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html).

### F. Fail fast with a circuit breaker when appropriate

A circuit breaker limits calls to a persistently failing dependency:

| State | Behavior |
| --- | --- |
| Closed | Allow calls and track outcomes |
| Open | Reject or use a safe fallback without calling the unhealthy dependency |
| Half-open | Permit limited trial calls to test recovery |

This can protect capacity during a sustained outage. A retry handles a potentially temporary failure; a breaker stops repeatedly attempting a dependency that appears persistently unhealthy. Recovery thresholds, trial limits, and fallback behavior must be tested. A breaker does not repair the dependency or automatically provide a correct fallback.

Source: [AWS circuit breaker pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/circuit-breaker.html).

### G. Graceful degradation

Preserve safe core functionality when an optional dependency fails.

| Failure | Possible safe reduced behavior |
| --- | --- |
| Recommendations unavailable | Show product details without recommendations |
| Analytics unavailable | Buffer eligible events rather than block checkout |
| Catalog refresh fails | Serve an allowed cached view with freshness limits |
| Payment authorization unavailable | Report pending/unavailable; do not invent approval |

Fallback data must meet business correctness, security, and freshness requirements. Stale browsing content may be acceptable while stale authorization or inventory decisions may not be.

**Project connection:** delayed notifications can be acceptable after an order is recorded, but an unhealthy database can make order acceptance impossible. Communicate the actual state rather than returning misleading success.

Source: [AWS graceful-degradation guidance](https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/rel_mitigate_interaction_failure_graceful_degradation.html).

### H. Recover failed background work deliberately

Use an SQS redrive policy to move repeatedly unsuccessful messages to a DLQ after the configured receive threshold. Investigate before redriving: fix the consumer, repair a bad message when appropriate, and avoid replaying known failures endlessly. Set a retention policy that preserves useful investigation time.

A DLQ is not successful processing or an automatic fix. Monitor it, and track work age and failure rates. For Lambda batches, partial batch responses help isolate failing records; review [Skill 1.1.2](skill1.1.2.md) for integration-specific retry ownership.

Source: [SQS dead-letter queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html).

### Quick revision

- **Timeout:** bound waiting; the operation may still have taken effect.
- **Retry:** bounded recovery from eligible temporary failures.
- **Backoff + jitter:** reduce pressure and synchronized retry bursts.
- **Idempotency:** repeated attempts preserve one business outcome.
- **Circuit breaker:** stop calls to a persistently unhealthy dependency.
- **Graceful degradation:** preserve safe useful functionality.
- **DLQ:** isolate failed work for diagnosis and controlled recovery.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

Thousands of workers receive throttling errors and retry at identical fixed intervals, producing repeated traffic spikes. Which TWO changes best address this behavior? **Choose TWO.**

A. Retry immediately with no waiting

B. Use capped exponential backoff with jitter

C. Increase retry attempts without a deadline

D. Bound attempts and total retry time, and review existing SDK retry behavior

E. Retry invalid payloads forever

### Question 2

A payment request times out after the provider may have charged the customer. What is the safest recovery approach?

A. Send a new payment with a new idempotency key every time

B. Report success because all timeouts happen after a successful charge

C. Reuse the operation's idempotency key with a supporting provider and/or reconcile its status before creating another charge

D. Assume timeout guarantees no charge occurred

### Question 3

A recommendation dependency is unavailable. Product data and checkout are healthy. Recommendations are optional. Which response best demonstrates graceful degradation?

A. Serve product details and checkout while omitting recommendations

B. Disable the entire storefront

C. Approve all payments without checking them

D. Hold every request open until recommendations recover

### Question 4

A downstream service has sustained failures. The caller should temporarily stop sending requests, then allow limited trial calls to detect recovery. Which mechanism matches?

A. An unlimited retry loop

B. A longer timeout on every request

C. An SQS DLQ alone

D. A circuit breaker with open and half-open behavior

### Question 5

A malformed message repeatedly fails in an SQS worker. Other work is valid. Which design best supports controlled recovery?

A. Delete every queue message regardless of processing result

B. Configure an appropriate DLQ redrive policy, alert on failures, investigate, and redrive after fixing the cause

C. Retry the same malformed message forever with zero delay

D. Mark all failed jobs completed when the worker restarts

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - B and D

Backoff reduces pressure, jitter spreads attempts over time, and limits prevent unbounded retry traffic. Existing SDK policies must be counted in the overall retry budget.

- **A:** worsens overload.
- **C:** adds load and latency without a stopping condition.
- **E:** unchanged invalid input is not repaired by repetition.

### Question 2 - C

A lost response leaves an uncertain outcome. Provider-supported idempotency and status reconciliation reduce duplicate-charge risk.

- **A:** a new key can represent a new payment and defeat deduplication.
- **B:** the outcome is unknown, not guaranteed successful.
- **D:** a timeout does not establish that the provider did nothing.

### Question 3 - A

The application preserves working core features while dropping an optional feature.

- **B:** unnecessarily turns a partial failure into total unavailability.
- **C:** invents a security/financial outcome unrelated to the optional feature.
- **D:** preserves the failing dependency in every request's critical path.

### Question 4 - D

An open breaker stops calls; half-open behavior permits limited recovery probes. Define safe fallback or failure responses during that period.

- **A:** can overload the failing service indefinitely.
- **B:** keeps resources waiting longer and does not stop calls.
- **C:** isolates failed queue work but does not implement the requested caller state machine.

### Question 5 - B

A DLQ isolates repeatedly failed work for inspection. Recovery requires identifying and fixing the cause before controlled replay.

- **A:** discards valid and unfinished business work.
- **C:** creates a poison-message retry loop.
- **D:** falsifies business completion without processing.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Timeouts, retries, and jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) | Time budgets, ambiguous outcomes, retry amplification |
| [AWS SDK retry behavior](https://docs.aws.amazon.com/sdkref/latest/guide/feature-retry-behavior.html) | Modes, attempt limits, and SDK/version-specific settings |
| [Circuit breaker pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/circuit-breaker.html) | Stopping calls and testing recovery |
| [Graceful degradation](https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/rel_mitigate_interaction_failure_graceful_degradation.html) | Safe fallback and core functionality |
| [SQS DLQs](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html) | Failure isolation, investigation, and redrive |

### Optional local/paper exercise

Sketch an order operation with a 2-second deadline. Allocate time to validation, dependency attempts, backoff, and response handling. Then explain the behavior for a transient failure, persistent outage, uncertain payment result, and malformed queue message. A small local simulation can use a fake dependency; no AWS resources or real payments are required.

[Previous: Skill 1.1.2](skill1.1.2.md) | [Next: Skill 1.1.4](skill1.1.4.md) | [All notes](../../README.md)

# Skill 1.1.1 - Identify and decouple tightly coupled systems

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.1:** Develop code for applications that are hosted on AWS.<br>
**Official skill:** Identify tightly coupled and loosely coupled systems, and use AWS services to decouple system components.

Aligned with the [official DVA-C03 Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html), checked December 1, 2026. This replaces the C02 architectural-patterns sample; the skill number now refers to a different topic.

## 1. Study material

### A. What does coupling mean?

Coupling describes how much one component depends on another component's implementation, availability, data, or release decisions.

**Tight coupling:** dependencies make components change or fail together. **Loose coupling:** components communicate through stable contracts that limit those dependencies.

| Dependency | Order-application example | Consequence |
| --- | --- | --- |
| Availability | API waits for email delivery before accepting an order | Email downtime blocks orders |
| Implementation | Reporting reads another service's private tables | Table changes break reporting |
| Deployment | Worker requires every publisher payload change immediately | Releases must happen together |
| Capacity | Requests arrive faster than processing completes | Slow work blocks the request path |

Ask: **If B fails, must A fail immediately? If B changes, must A change too?** A yes suggests a boundary worth examining.

Source: [AWS guidance on loosely coupled dependencies](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel04-bp02.html).

### B. Decouple background work with SQS

A simplified direct dependency:

```text
Customer --> Order API --> slow background worker
               customer waits for worker completion
```

If delayed completion is acceptable, introduce a queue:

```text
Customer --> Order API --> SQS --> Background worker
                |
                +--> accepted + operation ID
```

After SQS accepts the message, the producer need not wait for worker completion. The consumer can resume later, within message retention. Buffering absorbs temporary bursts; it does not provide unlimited processing capacity.

An acknowledgement must say what actually succeeded: **accepted for processing** differs from **business processing completed**. A client can check an operation-status endpoint afterward.

The API still depends on successfully submitting work. Handle submission failures rather than claiming acceptance. Monitor queue age and backlog, and scale consumers within downstream limits.

**Project connection:** our SQS-backed worker demonstrates this separation. The diagram simplifies the database/publication boundary; see the outbox discussion below.

Source: [Amazon SQS overview](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html).

### C. Independent recipients: SNS plus separate queues

If both email and analytics need each order, use independent subscriptions and queues:

```text
                         +--> Email queue --> Email worker
Order publisher --> SNS -+
                         +--> Analytics queue --> Analytics worker
```

Each consumer has its own buffered copy and processing pace. An analytics backlog does not consume email's copy.

**Exam trap:** two different consumers polling one queue compete for work; they do not each receive every message. Multiple replicas of the same worker can share one queue. Independent business recipients need fanout when both need a copy.

SNS distributes publications; SQS buffers work for each queue's consumer. These responsibilities complement each other.

Source: [SNS-to-SQS fanout](https://docs.aws.amazon.com/sns/latest/dg/sns-sqs-as-subscriber.html).

### D. Event routing with EventBridge

An event describes something that happened, such as `OrderPlaced`. EventBridge event bus rules match event contents and route events to targets:

```text
Order API --> EventBridge bus --> order rule --> Fulfillment queue
                             --> report rule --> Reporting target
```

A new reporting consumer can be connected through a rule and target without adding another downstream call to the order API. The publisher depends on the event contract and bus rather than every consumer endpoint.

Choose **SQS** for a work backlog, **SNS** for pub/sub fanout, and **EventBridge** for event routing and integrations. Requirements can justify combinations. An event bus is not interchangeable with a queue's consumer-controlled backlog; use an SQS target when buffering is needed.

Source: [EventBridge event buses](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-event-bus.html).

### E. Stable contracts still matter

A broker reduces transport dependencies, but consumers still depend on message meaning. Renaming required `orderId` to `id` can break an unchanged worker even when SQS delivers successfully.

Practical contract choices:

- Document required fields and their meaning; use schema versions when useful.
- Prefer compatible changes, such as optional fields, over silently renaming required fields.
- Let consumers ignore fields they do not need.
- Expose service-owned interfaces instead of allowing direct edits to private tables.

An event containing only an order ID may require a later API lookup, adding an availability dependency. An appropriate data snapshot can reduce that lookup but introduces freshness and privacy considerations. Choose deliberately.

A monolith can contain well-separated modules. Microservices can remain tightly coupled through shared tables or mandatory synchronous call chains. Containers, Lambda, and API Gateway do not automatically fix application dependencies.

### F. Reliability does not come from a queue alone

**Duplicates:** SQS standard queues can deliver a message more than once. Make processing idempotent: repeating a message should not repeat its business effect. For a database operation, enforce a unique operation ID transactionally with the associated update. An unprotected check followed by a separate update can race.

Source: [SQS at-least-once delivery](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html).

**Database/message gap:** saving an order and publishing its message are separate writes. A crash between them can leave a saved order without queued work. A transactional outbox saves the order and an outbox record in one database transaction. A publisher later sends committed outbox records and retries unfinished publication. Duplicate publication remains possible, so keep consumer idempotency.

Source: [AWS transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html).

**Backlogs:** delayed work still needs eventual processing. Watch message age, bound retries, and handle poison messages through an intentional failure path. Queue retention limits how long work can wait.

### G. Match decoupling to the requirement

A request for a current product price may require an immediate answer. Putting every read behind a queue would change that requirement. Stable APIs can reduce implementation coupling while synchronous callers still depend on availability and response time.

Skill 1.1.2 covers synchronous versus asynchronous choices in more depth; Skill 1.1.3 covers resilience, retries, and graceful degradation.

### Quick revision

| Scenario clue | Consider |
| --- | --- |
| Worker downtime blocks acceptance; delayed processing is allowed | SQS between producer and worker |
| Every independent recipient needs a copy | SNS fanout; separate SQS queues when buffering is needed |
| Events need content-based routing | EventBridge rules |
| Payload changes force simultaneous releases | Stable, compatible message contracts |
| A message is delivered repeatedly | Idempotent processing |
| Database commit succeeds but publication fails | Transactional outbox or another justified atomic-publication design |

## 2. Five practice questions

These are original exam-style scenarios. Choose one answer unless instructed otherwise.

### Question 1

An order API waits for email delivery before accepting an order. Orders must still be accepted during temporary email-service downtime, and delayed emails are acceptable. Which change best meets the requirement?

A. Increase the email-call timeout

B. Submit email work to SQS and process it with an independent worker

C. Move email to another container but keep the blocking call

D. Retry email calls forever before returning a response


### Question 2

Every accepted order must reach email and analytics independently. Either consumer may be offline for several hours, within message retention. Which TWO choices together provide independent buffered delivery? **Choose TWO.**

A. Publish each notification to an SNS topic

B. Subscribe a separate SQS queue for each consumer

C. Run both different consumers against one shared SQS queue

D. Use an ALB to broadcast each request to both consumers

E. Remove notifications before consumers process them


### Question 3

An API publishes `OrderPlaced` to EventBridge. A reporting team needs only events with `detail.region` equal to `ap-south-1`, without changing publisher code. Which approach best fits?

A. Add a blocking reporting API call inside the publisher

B. Give reporting direct write access to the order database

C. Add an EventBridge event-pattern rule and configure the reporting target

D. Rebuild the publisher as multiple containers


### Question 4

An API and worker communicate through SQS. The API renames a required field, and the worker fails until both applications are deployed together. What coupling remains?

A. SQS requires producer and consumer to run simultaneously

B. Queue-based applications cannot use JSON

C. Standard queues guarantee exactly-once event delivery

D. An incompatible message contract creates deployment coupling


### Question 5

A service commits an order to PostgreSQL and crashes before sending its SQS message. The team wants to address this gap while tolerating duplicate publication. Which design is best?

A. Save the order and an outbox record in one transaction, publish committed outbox records later, and make consumers idempotent

B. Send the message first and assume the later database commit succeeds

C. Replace SQS with SNS while keeping the two separate writes unchanged

D. Save the order and outbox record in separate transactions without recovery logic


## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - B

SQS lets the API submit work without waiting for email completion. The API must confirm submission and return an accurate acceptance result.

- **A:** preserves the blocking dependency and increases waiting time.
- **C:** a separate deployment does not remove the blocking call.
- **D:** endless retries can exhaust API capacity and prevent responses.

### Question 2 - A and B

SNS distributes notifications to separate queues. Each consumer processes its own backlog when available.

- **C:** consumers of one queue compete for work; each is not guaranteed its own copy.
- **D:** an ALB selects a target for a request rather than broadcasting to all consumers.
- **E:** discarding unfinished work defeats the catch-up requirement.

### Question 3 - C

An EventBridge rule can match detail fields and route events to a reporting target. The publisher keeps its existing contract.

- **A:** changes publisher code and adds a direct availability dependency.
- **B:** unnecessary write access does not implement the event-routing requirement.
- **D:** container boundaries do not implement event filtering or routing.

### Question 4 - D

The queue reduces timing dependencies, but the worker still relies on the payload contract. A compatible transition or supported schema-version strategy avoids mandatory simultaneous releases.

- **A:** retained messages can be processed after the producer has stopped.
- **B:** JSON payloads are supported; the field change is the issue.
- **C:** standard queues can deliver duplicates, which also does not explain this schema failure.

### Question 5 - A

The order and publication intent commit together. A publisher can recover unfinished publication; consumers handle repeated messages safely.

- **B:** a failed commit could leave queued work for a nonexistent order.
- **C:** changing brokers does not make publication atomic with the database write.
- **D:** separate transactions preserve a crash window between the writes.

</details>

## 4. Extended learning

### Official AWS reading

| Resource | Focus |
| --- | --- |
| [DVA-C03 Domain 1](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) | Exact skill and neighboring skill boundaries |
| [Loosely coupled dependencies](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel04-bp02.html) | Dependencies and intermediary choices |
| [SQS overview](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html) | Buffering and independent processing |
| [SNS-to-SQS fanout](https://docs.aws.amazon.com/sns/latest/dg/sns-sqs-as-subscriber.html) | Independent recipients |
| [EventBridge event buses](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-event-bus.html) | Event patterns, rules, and targets |
| [Transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) | Database/publication consistency |

### Optional paper exercise

Draw our order API, database/outbox, queue, and worker. Explain:

1. What must succeed before the API acknowledges acceptance?
2. What happens when the worker is offline?
3. What happens if the publisher crashes after sending but before recording publication?
4. How could email and analytics each get an independent buffered copy?
5. Which payload change would break a consumer, and how could you migrate it compatibly?

Use your own words. No AWS deployment is required for this lesson.

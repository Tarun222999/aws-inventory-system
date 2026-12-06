# Skill 1.1.6 - Manage streaming data with AWS services

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.1:** Develop code for applications that are hosted on AWS.<br>
**Official skill:** Manage streaming data by using AWS services.

Aligned with the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html), checked December 1, 2026.

## 1. Study material

### A. What is streaming data?

Streaming data is a continuing flow of records that applications process as they arrive, rather than waiting for one complete batch file.

Examples include customer clicks, device readings, application telemetry, and order-status events. A record might contain:

```json
{
  "eventId": "evt-123",
  "customerId": "c-42",
  "type": "ProductViewed",
  "occurredAt": "2026-12-01T10:00:00Z",
  "productId": "p-7"
}
```

In a stream, data keeps arriving while consumers continue processing. Small batches can still be used internally; streaming does not require one invocation per record or instant completion.

For our order platform, background fulfillment is naturally queue work. A continuous feed of product views used by analytics and fraud detection is a useful streaming example. You do not need to replace SQS simply because messages arrive continuously.

### B. Kinesis Data Streams: a retained stream for consumers

Amazon Kinesis Data Streams lets producers append records and consumers read/process those records.

```text
Web/app producers --> Kinesis Data Streams --> Analytics consumer
                                         --> Fraud consumer
                                         --> Archival delivery consumer
```

Important terms:

| Term | Meaning |
| --- | --- |
| Producer | Writes records |
| Consumer | Reads and processes records |
| Partition key | Used to determine a record's shard placement |
| Shard | Holds an ordered sequence of records and has capacity boundaries |
| Sequence number | Identifies a record's position within its shard |
| Retention | How long records remain available for reading/replay |

Consumers read retained data without deleting it as part of normal processing. A slow consumer must catch up before needed records expire. Different consumer applications can maintain their own processing progress.

Source: [Kinesis Data Streams concepts](https://docs.aws.amazon.com/streams/latest/dev/key-concepts.html).

### C. Partition keys, ordering, and hot spots

A partition key helps group related records onto a shard. For customer-specific events, `customerId` may be useful when related ordering and workload distribution are required.

Avoid sending every record with a constant key such as `all-events`: it concentrates traffic. Increasing overall stream capacity does not automatically distribute one hot key across independent shards.

Do not infer a global order across the entire stream. Shards have their own sequences. Also distinguish **business order** from **arrival/storage order**: concurrent writers, batch writes, and retries can affect the order records reach the stream. An application requiring strict per-entity ordering needs an appropriate production and consumption strategy.

### D. Write records and inspect partial failures

`PutRecord` submits one record; `PutRecords` submits multiple records per request. Each record supplies data and a partition key.

For batch writes, inspect each result: a response can contain both successful and failed records. Retry eligible failed entries with backoff rather than resending all successful entries blindly. `PutRecords` does not guarantee the strict ordering that some applications need; retrying a failed entry after a later entry succeeds can change the effective order.

Source: [Writing records using the Kinesis API](https://docs.aws.amazon.com/streams/latest/dev/developing-producers-with-sdk.html).

### E. Consumer progress, replay, and duplicates

Think of a checkpoint as a consumer's bookmark: it records how far processing has safely progressed. A restart can resume from saved progress. Checkpointing after successful processing reduces skipped work, but a crash after a side effect and before saving progress can replay work.

Producer retries can also duplicate a business event. If the first write succeeded but its acknowledgement was lost, another write may create a second record with the same event data and a different sequence number. Use a business event ID when deduplication must recognize that both represent the same occurrence.

Replay is useful for recovery or a new consumer, within retention. It also means external side effects must tolerate repeated processing. A stream position is not itself an exactly-once guarantee for a database write or payment.

Source: [Kinesis duplicate-record handling](https://docs.aws.amazon.com/streams/latest/dev/kinesis-record-processor-duplicates.html).

### F. Lambda as a stream consumer

You can connect Kinesis Data Streams to Lambda using an event source mapping. For standard consumption, Lambda polls shards, collects records into batches, and invokes the function synchronously.

```text
Kinesis shard --> Lambda event source mapping --> function batch
```

This is asynchronous for the original producer, but it is not the same mechanism as Lambda's internal asynchronous invocation queue. This is the distinction introduced in [Skill 1.1.2](skill1.1.2.md).

Failure handling matters because repeatedly failing records can delay progress through an affected shard. Review retry limits, record age, batch splitting, and partial batch response settings for the integration. Do not copy SQS visibility-timeout or queue redrive assumptions onto a Kinesis stream.

Source: [Lambda with Kinesis Data Streams](https://docs.aws.amazon.com/lambda/latest/dg/with-kinesis.html).

Standard consumers can share shard read capacity. Enhanced fan-out provides dedicated read throughput for registered consumers; it is a capacity/isolation choice with its own billing implications, not a duplicate-processing guarantee.

Source: [Kinesis consumer options](https://docs.aws.amazon.com/streams/latest/dev/building-consumers.html).

### G. Amazon Data Firehose: managed delivery

Amazon Data Firehose delivers incoming streaming data to supported destinations such as S3, Redshift, and OpenSearch. It can transform records before delivery, including through a configured Lambda transformation.

Use it when the main need is managed ingestion and delivery rather than writing every consumer yourself. Firehose can consume a Kinesis stream, but Kinesis Data Streams is not mandatory for every Firehose ingestion path.

```text
Application --> Firehose --> S3 analytics data

or

Application --> Kinesis Data Streams --> Firehose --> S3
```

Firehose commonly buffers records according to its destination/configuration. It is not a promise that each record becomes a separate S3 object immediately. Check freshness requirements and delivery/error handling for the selected destination.

Sources: [What is Amazon Data Firehose?](https://docs.aws.amazon.com/firehose/latest/dev/what-is-this-service.html), [buffering with dynamic partitioning](https://docs.aws.amazon.com/firehose/latest/dev/buffering.html).

### H. Choose the service based on the work

| Main requirement | Consider |
| --- | --- |
| Share background jobs among workers | SQS |
| Route domain events by event content | EventBridge |
| Let independent consumers read/replay a retained sequence | Kinesis Data Streams |
| Deliver incoming records to an analytics/storage destination with managed delivery | Data Firehose |

These services can be combined. A streaming pipeline may trigger downstream work, while an SQS worker still handles fulfillment.

Observe producer write failures, throttling, consumer lag/record age, processing failures, and destination delivery health. Growing lag can indicate slow consumers, hot keys, capacity contention, or repeated failures; first locate the bottleneck rather than scaling everything.

### Quick revision

- A stream is a continuing record flow, not a single completed file.
- Kinesis retains records for readers; consuming does not normally delete them.
- Partitioning and ordering are related, but there is no automatic global business order.
- Batch API success can include failed records.
- Checkpoints support recovery; idempotency protects repeated effects.
- Firehose emphasizes managed delivery; Data Streams supports retained consumer processing.

## 2. Five practice questions

Original exam-style scenarios. Choose one answer unless stated otherwise.

### Question 1

A clickstream must be read independently by analytics and fraud applications. Both need to replay recent retained data during recovery. Which service best matches?

A. One SQS queue with competing analytics and fraud workers, assuming each gets every record

B. API Gateway request validation

C. Kinesis Data Streams with independent consumer applications

D. An ALB listener with no storage

### Question 2

A Kinesis producer sends every record with partition key `all-events`. One shard experiences disproportionate traffic. Which change best addresses partition distribution?

A. Choose suitably distributed partition keys based on the application's grouping and ordering requirements

B. Give every record the same sequence number

C. Disable consumer error handling

D. Assume adding capacity must split a single partition key evenly

### Question 3

A `PutRecords` call returns some failed entries alongside successful ones. The application wants to avoid unnecessary duplicates and preserve awareness of ordering requirements. What should it do?

A. Treat HTTP success as success for every record

B. Retry the full batch forever, ignoring entry results

C. Delete the stream immediately

D. Inspect entry results, retry eligible failures with backoff, and account for the ordering implications

### Question 4

An application needs to deliver incoming telemetry to S3 using managed ingestion/delivery and can tolerate configured buffering. It does not require custom independent stream consumers. Which choice best fits?

A. Use API Gateway to promise every record is instantly an S3 object

B. Use Amazon Data Firehose with an S3 destination and suitable delivery settings

C. Use a DLQ as the only telemetry analytics store

D. Require a custom Kinesis consumer for every possible ingestion design

### Question 5

A consumer updates a database, crashes before saving progress, then reads the same event after restart. Which TWO statements are accurate? **Choose TWO.**

A. A checkpoint alone guarantees the external update can never repeat

B. Replay proves that Kinesis is unsuitable for recovery

C. Consumer recovery can repeat processing, so the database effect needs an idempotent design

D. A stable business event ID can help recognize duplicate occurrences

E. Every duplicate business event must have the same Kinesis sequence number

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - C

Independent consumers can read retained stream records and resume/replay within retention.

- **A:** competing readers of one work queue do not each receive an independent copy of every record.
- **B:** validation does not provide a retained record stream.
- **D:** a load balancer does not provide replay storage.

### Question 2 - A

Partition keys should distribute work while preserving the grouping the application needs.

- **B:** Kinesis assigns sequence numbers; forcing a shared value is not a partition strategy.
- **C:** removing error handling does not distribute writes.
- **D:** one hot key still maps to a shard at a given point; capacity alone is not a key-distribution fix.

### Question 3 - D

Handle batch entries separately. Retrying failures avoids deliberately resending acknowledged successes, but write/retry order still needs application-specific care.

- **A:** ignores partial failure.
- **B:** amplifies repeated work and creates unbounded retries.
- **C:** destroys the pipeline without addressing recoverable entry failures.

### Question 4 - B

Firehose provides managed delivery to S3 with configurable processing/delivery behavior.

- **A:** API Gateway is not an instant-object streaming delivery guarantee.
- **C:** a failure queue is not the requested ingestion/analytics delivery service.
- **D:** Firehose supports designs without a custom Kinesis consumer application.

### Question 5 - C and D

A crash between a side effect and checkpoint advancement can replay work. A stable event ID can support duplicate detection and safe effects.

- **A:** the checkpoint and database update are not automatically one atomic operation.
- **B:** replay is an expected recovery tool; consumers must handle it safely.
- **E:** producer retries can create distinct records/sequence numbers for one business event.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Data Streams concepts](https://docs.aws.amazon.com/streams/latest/dev/key-concepts.html) | Records, shards, partition keys, retention |
| [Producer API behavior](https://docs.aws.amazon.com/streams/latest/dev/developing-producers-with-sdk.html) | Batch results and ordering constraints |
| [Duplicate records](https://docs.aws.amazon.com/streams/latest/dev/kinesis-record-processor-duplicates.html) | Producer/consumer retries and safe processing |
| [Lambda Kinesis integration](https://docs.aws.amazon.com/lambda/latest/dg/with-kinesis.html) | Batches and failure recovery |
| [Consumer options](https://docs.aws.amazon.com/streams/latest/dev/building-consumers.html) | Shared throughput versus enhanced fan-out |
| [Data Firehose](https://docs.aws.amazon.com/firehose/latest/dev/what-is-this-service.html) | Managed destination delivery |

### Optional paper exercise

Draw product-view events flowing to analytics and fraud consumers, plus an S3 archive. Choose where a retained stream and Firehose belong. Then explain a hot-key problem, a failed batch entry, a consumer restart, and a delayed archive. Use paper or local mock records; no AWS resources are required.

[Previous: Skill 1.1.5](skill1.1.5.md) | [Next: Skill 1.1.7](skill1.1.7.md) | [All notes](../../README.md)

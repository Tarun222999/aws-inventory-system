# Skill 1.3.2 - Choose a data store for the access pattern

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.3:** Use data stores during application development.<br>
**Focus:** Choose among stores such as RDS, DynamoDB, S3, and ElastiCache based on application access patterns.

Scope checked against the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) on December 6, 2026.

## 1. Study material

### A. Start with questions the application must answer

An access pattern describes how data is written and retrieved: keys, filters, relationships, frequency, size, ordering, consistency, and latency requirements.

For example:

```text
Create an order and reserve stock together.
Fetch one customer's recent orders.
Download a product photograph by object key.
Read the same public catalog summary repeatedly.
```

These are different workloads. Avoid selecting a database solely because it is serverless, familiar, or advertised as fast.

Useful selection questions:

- Are relationships/joins and multi-record constraints central?
- Are primary reads known key-based lookups or changing queries?
- Is the payload a structured record or a large object/file?
- Must a read immediately reflect a completed write?
- Is this authoritative durable data or a replaceable acceleration layer?
- What traffic, operational responsibility, and recovery behavior are expected?

Reference: [AWS database decision guide](https://docs.aws.amazon.com/decision-guides/latest/decision-guides/databases-on-aws-how-to-choose.html).

### B. RDS: relational operations

RDS provides managed relational database engines. It suits SQL access, relationships, constraints, and transactions when those features match the application.

**Project connection:** PostgreSQL stores products, orders, and inventory. Transactional stock reservation and order creation fit a relational model. AWS manages service infrastructure, but the application still owns schema, queries, indexes, connection usage, and correct transaction boundaries.

A primary-key lookup can use RDS too; key-based access alone does not force a migration to NoSQL. Consider the complete workload rather than one isolated operation.

Source: [What is RDS?](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Welcome.html).

### C. DynamoDB: known key-based operational access

DynamoDB is a managed NoSQL database supporting key-value and document-style items. It is a strong candidate for workloads with deliberate primary-key/index access patterns and a need for scalable operational reads/writes.

Examples include looking up a cart by cart ID or querying a customer's events by a designed partition/sort key. Model keys and indexes around the application's actual queries. Repeated broad scans are a warning that the access pattern may not fit the chosen key design.

DynamoDB supports conditional writes and transactions. The choice is not simply 'RDS has transactions, DynamoDB never does.' The data model, supported operations, scope, and workload constraints differ.

Source: [DynamoDB overview](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Introduction.html).

Detailed key, index, and read-consistency choices appear in [Skill 1.3.4](skill1.3.4.md).

### D. S3: objects, not relational rows

S3 stores objects identified by keys in buckets. Product images, generated reports, exports, static frontend assets, and archives are natural examples.

The application can store object metadata or a key in a database while keeping the large file in S3. A database record then answers business queries, and the object store serves the content.

S3 is not a drop-in replacement for SQL joins or row-level database transactions. Its own supported consistency guarantees should not be confused with cache freshness: a stale CloudFront response can persist even though S3 has the latest object.

Source: [What is S3?](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html).

### E. ElastiCache: in-memory access and caching

ElastiCache provides managed in-memory stores with supported engines including Valkey, Redis OSS, and Memcached. It can accelerate repeated reads or support appropriate in-memory application structures.

For a typical database-cache design, the durable database remains the source of truth. Plan for eviction, TTL, missed entries, and cache failure. Do not replace the only durable order record with a disposable cache entry merely to reduce latency.

Choose engine/features according to the required behavior, not by assuming every ElastiCache configuration has identical capabilities.

Source: [ElastiCache overview](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.html).

### F. Combining stores is often the appropriate answer

| Project data | Candidate | Reason |
| --- | --- | --- |
| Authoritative order/inventory state | RDS PostgreSQL | Existing SQL model and transactional requirements |
| Product images | S3 | Key-addressed object content |
| Repeated catalog summaries | Optional cache over the database | Reduce repeated computation/read load |
| Hypothetical key-based session records | DynamoDB, if justified | Known-key retrieval and suitable lifecycle |

This table explains fit, not a request to add resources. Every added store creates another lifecycle, security boundary, integration, and potential cost.

Avoid duplicating authoritative state without a synchronization/recovery plan. If an order exists in two systems, define who owns it and how partial writes are reconciled.

### G. Consistency and operations can decide the choice

An eventually consistent secondary view may be acceptable for analytics but unsuitable for deciding whether a payment is authorized. A cache might accelerate browsing while checkout consults authoritative state.

For any candidate, evaluate backups/recovery, encryption, permissions, network access, observability, scaling limits, and billing. Managed service does not mean application correctness or zero idle/storage cost.

### Quick revision

**SQL relationships/transactions:** evaluate RDS. **Designed key/document lookups:** evaluate DynamoDB. **Files/objects:** evaluate S3. **Repeated low-latency reads or appropriate in-memory structures:** evaluate ElastiCache. The requirement and full access pattern decide.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

An existing PostgreSQL application needs SQL joins and transactional order/inventory updates. Which is the most direct fit?

A. An S3 object for every SQL statement

B. A disposable cache as the only order store

C. RDS PostgreSQL with appropriate schema and transaction design

D. A log group instead of a database

### Question 2

An application stores product photos and retrieves them by key. Which store naturally fits the binary object content?

A. S3

B. An API Gateway route definition

C. An IAM permission set

D. A queue visibility setting

### Question 3

A team chooses DynamoDB for known-key cart reads. What should it design deliberately?

A. A full-table scan for every request regardless of keys

B. A policy that makes all data public

C. The assumption that every query shape needs no index

D. Primary keys/indexes based on required reads, writes, and distribution

### Question 4

Which TWO statements are correct? **Choose TWO.**

A. Every NoSQL database lacks transactions

B. A durable database and S3 object storage can serve different parts of one application

C. A typical cache requires miss/eviction handling and a clear source of truth

D. Choosing a managed service removes all query-design work

E. Every workload should add every available data store

### Question 5

A requirement is to reduce repeated database reads for a catalog view that tolerates brief staleness. What should the team evaluate?

A. Remove all persistent records

B. An appropriate cache with freshness, invalidation, and fallback rules

C. Store database passwords in public objects

D. Increase retries instead of measuring the read bottleneck

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - C

The stated relational requirements and existing model fit managed PostgreSQL.

- **A:** object storage does not execute relational transactions.
- **B:** disposable cache state is not the required durable authority.
- **D:** logs do not provide the database operations described.

### Question 2 - A

S3 is designed for key-addressed object content.

- **B:** routes expose operations rather than storing the image.
- **C:** permissions do not hold the file data.
- **D:** queue timing does not provide object storage.

### Question 3 - D

Access-pattern-first keys/indexes enable suitable queries and distribution.

- **A:** ignores the designed lookup path and can waste read work.
- **B:** public access is unrelated and unsafe.
- **C:** alternate reads may require alternate access paths.

### Question 4 - B and C

Different stores can have complementary roles, and caches need explicit failure/freshness behavior.

- **A:** DynamoDB supports transactional operations.
- **D:** managed infrastructure does not design application queries.
- **E:** more stores add complexity and cost without automatic benefit.

### Question 5 - B

A cache can fit repeated reads when its correctness/freshness trade-offs are acceptable.

- **A:** loses authoritative data.
- **C:** exposes secrets.
- **D:** extra attempts do not fix unnecessary repeated reads.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Database decision guide](https://docs.aws.amazon.com/decision-guides/latest/decision-guides/databases-on-aws-how-to-choose.html) | Workload-based selection |
| [RDS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Welcome.html) | Relational responsibilities |
| [DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Introduction.html) | Operational key/document data |
| [S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html) | Objects and consistency |
| [ElastiCache](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.html) | In-memory service options |

### Optional paper exercise

Map orders, images, session records, and cached catalog summaries to stores. For each, state its read/write pattern, source of truth, consistency need, retention, and failure behavior. Do not create additional services.

[Previous: Skill 1.3.1](skill1.3.1.md) | [Next: Skill 1.3.3](skill1.3.3.md) | [All notes](../../README.md)

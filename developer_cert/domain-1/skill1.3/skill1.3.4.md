# Skill 1.3.4 - Configure DynamoDB for application access

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.3:** Use data stores during application development.<br>
**Focus:** Partition-key distribution, read consistency, query versus scan, keys, attributes, and indexes.

Scope checked against the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) on December 6, 2026. This is the final skill in Domain 1.

## 1. Study material

### A. Items, attributes, and primary keys

A DynamoDB table contains items; an item contains attributes. An attribute is a named value such as `orderId`, `status`, or `totalMinorUnits`. Non-key attributes can vary between items, but the application still needs an explicit data contract.

A primary key is either:

- **Simple:** one partition key uniquely identifies the item.
- **Composite:** partition key plus sort key uniquely identify the item together.

For a composite table, `GetItem` requires both key values. The partition key alone may identify a group of items rather than one item.

Illustrative customer-order design:

| PK | SK | orderId | status |
| --- | --- | --- | --- |
| CUSTOMER#42 | ORDER#2026-12-01T10:00:00Z#o-1 | o-1 | ACCEPTED |
| CUSTOMER#42 | ORDER#2026-12-02T11:00:00Z#o-2 | o-2 | SHIPPED |
| CUSTOMER#57 | ORDER#2026-12-02T12:00:00Z#o-3 | o-3 | ACCEPTED |

This groups a customer's orders and supports time-oriented sort-key access. Include a tie-breaker when timestamps alone would not be unique. This is a learning design, not a request to replace our PostgreSQL model.

Reference: [Items and attributes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/WorkingWithItems.html).

### B. High cardinality and balanced activity

High cardinality means many distinct partition-key values. Good distribution also requires the traffic to be spread across them. Millions of keys do not prevent a hot key if almost every request targets one customer or one item.

Low-cardinality keys such as only `OPEN`/`CLOSED` can concentrate work. A suitable customer/entity key may distribute it better. Write sharding can help some hot workloads, but it changes read/aggregation logic; do not choose random keys without preserving the required access pattern.

Source: [Partition-key design](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html).

### C. Query follows a key access path

A `Query` requires equality on one partition-key value for the selected table/index. It can optionally narrow the sort-key range using supported conditions.

Illustrative document-client-shaped input, not a live request:

```ts
const query = {
  TableName: "example-orders",
  KeyConditionExpression: "#pk = :customer AND begins_with(#sk, :prefix)",
  ExpressionAttributeNames: { "#pk": "PK", "#sk": "SK" },
  ExpressionAttributeValues: {
    ":customer": "CUSTOMER#42",
    ":prefix": "ORDER#2026-12",
  },
};
```

This asks for that customer's December order keys. It is not a SQL-style query against every arbitrary attribute. Use expression aliases when names are reserved or require escaping; bind values through expression-value placeholders.

Source: [DynamoDB Query](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.html).

### D. Scan is broader work, even with a filter

A `Scan` reads across a table or index rather than selecting one partition-key access path. It can suit bounded administrative/analytics work, but frequent scans can be expensive for latency-sensitive application access.

Source: [DynamoDB Scan](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Scan.html).

Filters are applied after reading candidate items. A filter can reduce returned results without reducing the read work/capacity already consumed for those candidates. Key conditions and filters are not interchangeable. A projection selects returned attributes; it is not a universal way to reduce read capacity charged for the items read.

Source: [Query filter expressions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.FilterExpression.html).

Query and Scan are paginated. Use `LastEvaluatedKey` as the next request's `ExclusiveStartKey` until no continuation remains. A filtered page can return no items while still having a continuation key; do not stop merely because `Items` is empty.

Source: [Query pagination](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.Pagination.html).

### E. Secondary indexes support alternate lookups

Suppose the table groups customer orders, but support staff need lookup by `orderId`. A suitable secondary index can provide that alternate key access without scanning every customer.

| Index | Key relationship | Read consistency |
| --- | --- | --- |
| Global secondary index (GSI) | Can use a different partition key and optional sort key | Eventually consistent |
| Local secondary index (LSI) | Same partition key, different sort key | Eventual or strong reads supported |

An LSI is defined when creating the table. GSIs can be added later, subject to service constraints and operational considerations. Index projections choose which attributes are available in the index. Extra indexes add storage/write work and should correspond to real access patterns.

An index key is not automatically a uniqueness constraint for the business field. If `orderId` must be unique, enforce that in the authoritative write design rather than assuming a GSI enforces it.

Source: [Secondary indexes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/SecondaryIndexes.html).

### F. Choose read consistency deliberately

Eventually consistent reads may not reflect a very recent successful write. A strong read on a supported table/LSI path returns the latest successful-write state for that read, but it does not lock the item against subsequent changes.

GSIs support eventual reads, not `ConsistentRead: true`. If an operation requires current authoritative state and you know the base primary key, evaluate a strong table read or an appropriate conditional/transactional operation. A strong read alone does not make a later separate write race-free.

Source: [DynamoDB read consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html).

### G. Protect writes with conditions where needed

Avoid read-then-write races. For example, an inventory update can use a condition requiring sufficient stock together with the atomic change. An optimistic version attribute can detect an update based on stale state. A create can condition on the key not already existing.

A failed business condition is not necessarily a transient infrastructure fault; blindly retrying the unchanged operation may be wrong. Multi-item changes may need a supported transaction and a deliberately scoped data model.

Reference: [Conditional writes and item operations](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/WorkingWithItems.html).

### H. Capacity mode does not repair key design

On-demand mode meters read/write requests and manages throughput scaling within service limits. Provisioned mode specifies read/write capacity and may use scaling policies. Item size, operation type, and consistency affect consumption; indexes have their own resource consequences.

Hot partitions, sudden demand, configured limits, and inefficient scans can still cause problems. Inspect evidence before simply increasing total capacity. Use bounded retries/backoff for eligible throttling, not unbounded loops.

Source: [DynamoDB capacity modes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/capacity-mode.html).

### Quick revision

Full key -> `GetItem`. One partition plus optional sort condition -> `Query`. Broad traversal -> `Scan`. Alternate key -> suitable index. Strong reads -> supported table/LSI path, not GSI. Filtering occurs after candidate reads. Good keys distribute actual work, not just names.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A table has composite primary key PK and SK. A developer wants one exact item using `GetItem`. What must be supplied?

A. Only a non-key status attribute

B. Both PK and SK values for that item

C. An empty filter expression

D. Any GSI name without key values

### Question 2

The application needs one customer's orders in a sort-key date range. Which operation best fits a compatible key design?

A. Scan every item and assume filtering avoids read cost

B. Delete the customer partition

C. Query the customer partition with a supported sort-key condition

D. Make all reads strongly consistent on a GSI regardless of support

### Question 3

Which TWO statements are correct? **Choose TWO.**

A. GSIs support eventual reads, not strongly consistent reads

B. A filter prevents all capacity consumption for filtered-out candidate items

C. A strong read locks an item against future changes

D. A filtered query page may be empty while still containing a continuation key

E. Every index automatically enforces unique business values

### Question 4

A table has millions of distinct partition-key values, but most traffic targets one value. What should the developer conclude?

A. High cardinality guarantees no hot-key problem

B. A projection always redistributes writes

C. Increasing retries without limits guarantees throughput

D. Distribution of actual activity matters; inspect the hot access pattern and appropriate design/capacity options

### Question 5

Two workers read the same stock count and each tries to reserve units. Which approach best protects the update?

A. Use an appropriate atomic conditional update/transaction rather than relying only on separate read-then-write checks

B. Trust that strong reads prevent every future write

C. Use a scan filter as an exclusive lock

D. Hide one worker's error by always returning success

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - B

The full composite key identifies the exact item.

- **A:** an arbitrary non-key attribute is insufficient.
- **C:** filters do not identify the required key.
- **D:** index naming alone does not identify an item.

### Question 2 - C

The partition equality and sort-key condition use the intended access path.

- **A:** filtering does not remove already incurred candidate read work.
- **B:** deletion does not answer the query.
- **D:** GSIs do not support strong reads.

### Question 3 - A and D

Index consistency and pagination behavior have specific contracts.

- **B:** filters are evaluated after reads.
- **C:** a read does not lock future state.
- **E:** index keys are not general uniqueness constraints.

### Question 4 - D

Many possible values do not ensure balanced traffic. Diagnose actual activity.

- **A:** ignores concentration on one key.
- **B:** projection controls returned/indexed attributes, not write distribution automatically.
- **C:** unbounded retries can amplify overload.

### Question 5 - A

The decision and state change must be protected at the write boundary.

- **B:** strong-read freshness is not a lock.
- **C:** filtering does not provide mutual exclusion.
- **D:** misleading success loses correctness.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Partition-key design](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html) | Actual load distribution |
| [Query](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.html) | Key conditions |
| [Scan](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Scan.html) | Broad reads |
| [Filtering](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.FilterExpression.html) | Candidate reads versus returned results |
| [Indexes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/SecondaryIndexes.html) | Alternate key paths |
| [Read consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html) | Table/LSI/GSI behavior |

### Optional paper exercise

Using fake customer orders, design keys for customer history and an alternate order-ID lookup. Identify the Query inputs, one hot-key risk, a pagination case, and a conditional stock update. Explain which reads can be strong. Do not create a table or run live API calls.

[Previous: Skill 1.3.3](skill1.3.3.md) | [Next: Skill 2.1.1](../../domain-2/skill2.1/skill2.1.1.md) | [All notes](../../README.md)

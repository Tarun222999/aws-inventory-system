# Skill 1.3.3 - Choose an appropriate caching solution

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.3:** Use data stores during application development.<br>
**Focus:** Match caching to the underlying data store, access pattern, and correctness requirements.

Scope checked against the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) on December 6, 2026.

## 1. Study material

### A. A cache trades repeated work for stored results

A cache holds reusable data near a caller or computation. It can reduce latency and database/origin load. The trade-off is freshness, invalidation, memory/capacity cost, and another failure path.

Before adding one, ask: What repeats? How long may it be stale? Who changes it? What happens on a miss or failure? Is the result safe to share between callers?

**Project connection:** a public product description may tolerate short caching. The inventory check that commits an order must still enforce authoritative stock rules. A cached count is not a concurrency-safe reservation.

### B. Match the layer

| Need | Candidate |
| --- | --- |
| Repeated relational query/aggregate | Application-managed ElastiCache layer |
| Repeated supported eventually consistent DynamoDB reads | DynamoDB Accelerator (DAX), if justified |
| Public images/static HTTP content | CloudFront edge caching |
| Small reusable process-local configuration | Local cache with explicit freshness/scope |

These are candidates, not mandatory additions. A new cache is useful only if it addresses a measured access pattern without violating correctness.

### C. Cache-aside and write-through

**Cache-aside/lazy loading:** read cache; on miss, fetch the database, populate cache, and return the result. Only requested data is cached, but the first miss pays database latency.

```text
Read --> cache hit? --> return
             |
            miss --> database --> populate cache --> return
```

**Write-through:** the write path deliberately updates cache along with durable storage according to the chosen design. This can improve hit rates for written data, but adds work to writes and may populate unused values.

Neither label automatically makes database and cache writes atomic. Define ordering and failure recovery. If a database commit succeeds but cache refresh fails, the system needs a freshness policy rather than a false rollback assumption.

Source: [AWS caching strategies](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html).

### D. TTL, invalidation, and cache keys

TTL limits how long an entry may be reused under the cache's policy. It is not a promise that underlying data cannot change during that interval. Invalidation removes or replaces entries when a relevant change occurs.

Choose keys that distinguish every input affecting the result: product ID, locale, currency, filter, tenant, or user where applicable. A shared key for private account data can expose one customer's response to another.

Adding unnecessary key dimensions reduces reuse. Omitting required dimensions breaks correctness/security. Cache only data allowed to be reused under that policy.

For CloudFront, a cache policy controls selected headers, cookies, query strings, and TTL settings. Forwarding a value to an origin and including it in the cache key are related but distinct configuration concerns.

Source: [CloudFront cache key](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/controlling-the-cache-key.html).

### E. DAX is specialized for DynamoDB

DAX is a DynamoDB-compatible in-memory acceleration service aimed at repeated eventually consistent reads. It is not a general PostgreSQL query cache and is not automatically used by every ordinary DynamoDB client.

Source: [DAX overview](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.html).

Strongly consistent and transactional reads are passed through to DynamoDB rather than served as accelerated cached reads. DAX has separate item/query caching behavior. Direct writes that bypass DAX can leave cached data stale until its freshness mechanism catches up; query-cache results can also remain stale until expiration even when writes use DAX.

Source: [DAX consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.consistency.html).

Therefore, do not select DAX as the answer to a requirement for every read to immediately reflect the latest write with cache-speed responses. Understand the required consistency and actual operation path first.

### F. CloudFront caches HTTP content

CloudFront can serve cached images/assets and suitable HTTP responses near users. A new S3 object version does not automatically invalidate every existing edge response for the same URL. Use appropriate freshness headers/policy, invalidation, or versioned asset names.

Long TTLs can improve reuse but extend staleness. Short TTLs can improve freshness at the expense of more origin work. Cache policy bounds can affect effective behavior; do not rely on a header alone without checking the policy.

Source: [CloudFront expiration](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Expiration.html).

### G. Avoid a cache outage becoming a database outage

On cache miss/failure, many concurrent requests may all fall back to the database. This can create a stampede. Depending on requirements, use request coalescing, bounded refresh concurrency, randomized expiry, or safe stale-serving behavior.

Never serve stale authorization or financial state merely because stale public content would be acceptable. Define which operations may degrade and which must fail safely.

Local caches in separate ECS tasks or Lambda environments are not one shared cache. They can hold different versions and disappear independently. Do not use local memory as the only authoritative order or idempotency store.

### H. Measure benefit and preserve safety

Observe hit/miss rate, lookup latency, origin/database load, entry age, eviction, errors, and cost. A high hit ratio is not a success if the cache returns the wrong user's response or stale critical state.

ElastiCache and DAX introduce billable resources; CloudFront also has request/transfer costs. This lesson does not provision caches. Use local/paper examples to understand behavior before considering an AWS exercise.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

An RDS-backed application repeatedly computes the same catalog summary and tolerates brief staleness. Which approach should it evaluate?

A. DAX as a PostgreSQL SQL engine

B. An ElastiCache-backed application cache with defined keys and freshness

C. Removing the durable database

D. Returning unrelated private user data on a miss

### Question 2

A DynamoDB workload needs repeated eventually consistent reads with lower latency. Which service is specifically designed for this use case?

A. A lifecycle delete marker

B. A NAT Gateway

C. DAX, after checking operation and consistency fit

D. A Lambda handler filename

### Question 3

Which TWO statements are correct? **Choose TWO.**

A. Cache keys must distinguish the inputs and identity scope that affect a cached result

B. A cache TTL guarantees the database never changes during that period

C. Every CloudFront object updates instantly whenever S3 changes

D. A mass cache miss/failure can overload the database unless fallback is controlled

E. Local Lambda memory is a durable shared database

### Question 4

A team adds DAX and requests strongly consistent reads. Which expectation is accurate?

A. Every strong read is returned from a potentially stale item cache

B. DAX turns a GSI into a strongly consistent index

C. DAX makes every cross-system write atomic

D. Strongly consistent reads pass through to DynamoDB rather than receiving cached-read acceleration

### Question 5

After updating an S3 asset at the same URL, clients still receive an older cached CloudFront response. Which action is appropriate?

A. Review cache policy/headers and use a suitable invalidation or versioned-URL strategy

B. Assume S3 lost all data

C. Give every viewer administrator permission

D. Increase the database connection pool

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - B

A general application cache can accelerate a suitable relational-derived result.

- **A:** DAX is specialized for DynamoDB, not SQL execution.
- **C:** a cache does not replace the stated source of truth.
- **D:** fallback must preserve data isolation.

### Question 2 - C

DAX targets supported DynamoDB caching workloads.

- **A:** deletion metadata is not acceleration.
- **B:** outbound networking is not data caching.
- **D:** handler naming does not change read latency.

### Question 3 - A and D

Correct keys preserve isolation, and controlled fallback protects downstream capacity.

- **B:** TTL controls reuse, not database writes.
- **C:** origin changes do not universally invalidate edge caches.
- **E:** local environments can differ or disappear.

### Question 4 - D

The strong-read requirement bypasses cached-read acceleration.

- **A:** would violate the requested read semantics.
- **B:** DAX does not change GSI consistency guarantees.
- **C:** a cache is not a cross-service transaction coordinator.

### Question 5 - A

Origin state and cache state are separate; manage freshness deliberately.

- **B:** stale cache content does not establish lost origin data.
- **C:** IAM escalation does not invalidate a cache.
- **D:** database pooling is unrelated to an S3 edge asset.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Caching strategies](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html) | Lazy loading and write-through |
| [DAX](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.html) | Specialized acceleration |
| [DAX consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.consistency.html) | Item/query caches and pass-through reads |
| [CloudFront cache keys](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/controlling-the-cache-key.html) | Request variation and isolation |
| [CloudFront expiration](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Expiration.html) | TTL and origin refresh |

### Optional paper exercise

Design cache keys and freshness policies for a public product description, a tenant-specific order list, and an authoritative stock reservation. Explain where caching is acceptable and how misses/outages behave. Do not create a cache or distribution.

[Previous: Skill 1.3.2](skill1.3.2.md) | [Next: Skill 1.3.4](skill1.3.4.md) | [All notes](../../README.md)

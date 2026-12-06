# Skill 1.2.2 - Configure Lambda functions

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.2:** Develop code for AWS Lambda.<br>
**Focus:** Environment variables, memory, concurrency, timeout, runtime, handler, layers, and extensions.

Scope checked against the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) on December 6, 2026.

## 1. Study material

### A. Configuration is part of application behavior

A working deployment needs code plus compatible configuration. If the correct file is uploaded but Lambda cannot find its exported handler, no business logic runs. If the handler works but opens too many database connections, the workload can still fail.

| Setting | Main question |
| --- | --- |
| Runtime | Which language/runtime executes the code? |
| Handler | Which function is the entry point? |
| Memory | How much memory and proportional compute capacity are available? |
| Timeout | How long may an invocation run? |
| Concurrency | How many invocations can be in flight? |
| Environment variables | Which environment-specific strings configure behavior? |
| Layer | Which supplementary code/data dependency is included? |
| Extension | Which lifecycle/observability integration runs alongside the function? |

### B. Runtime and handler

For a typical Node.js zip deployment with `index.mjs` exporting `handler`, the entry-point setting is `index.handler`. The module name, exported symbol, deployment directory layout, module format, and dependencies must agree.

```js
// index.mjs - illustrative local code
export const handler = async (event) => {
  return { received: event !== undefined };
};
```

Use a supported runtime and compatible packages. Native libraries must match the deployment architecture/runtime environment. A handler succeeding locally does not establish that the packaged artifact contains every required file.

Initialize reusable SDK clients outside the handler when appropriate, but do not store request-specific user data in shared mutable state. Execution environments may be reused; reuse is not guaranteed persistence.

Source: [Node.js Lambda handlers](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-handler.html).

### C. Environment variables

Environment variables hold configuration strings such as a queue URL, bucket name, or log level. Parse and validate values: the string `"false"` is truthy in JavaScript, so `Boolean(process.env.FEATURE_ENABLED)` is not a reliable boolean parser.

Lambda treats configured values as literal strings rather than automatically expanding shell expressions. A published function version captures its version-specific configuration. Use a deliberate release/configuration strategy.

Keep database passwords and API credentials in an approved secrets service rather than copying them into ordinary configuration or logs. Encrypting configuration at rest does not make printing its plaintext safe.

Source: [Lambda environment variables](https://docs.aws.amazon.com/lambda/latest/dg/configuration-envvars.html).

### D. Memory is also a performance lever

Lambda allocates CPU in proportion to configured memory. A CPU-bound function can become faster with more memory even when it is not running out of RAM. An external database bottleneck may need a different fix.

Compare representative duration, memory usage, errors, and cost per successful operation. A higher memory setting can reduce runtime enough to offset some compute expense; the smallest memory setting is not automatically cheapest overall. Include dependency behavior and cold/warm conditions where relevant.

Source: [Lambda memory configuration](https://docs.aws.amazon.com/lambda/latest/dg/configuration-memory.html).

### E. Timeout and concurrency solve different problems

Timeout bounds one invocation's duration. Make dependency calls and retries fit within the remaining execution budget. Another service or client may stop waiting before Lambda reaches its own timeout; increasing the function limit does not extend every caller's limit.

Source: [Lambda timeout configuration](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html).

Concurrency counts in-flight invocations. **Reserved concurrency** allocates capacity exclusively to a function and also caps its concurrent use. It does not pre-initialize environments. Setting it to zero throttles new invocations; it does not erase already queued events.

**Provisioned concurrency** pre-initializes configured execution environments to reduce initialization latency and carries an additional charge. It is not the same as reserved concurrency, and requests beyond the provisioned allocation may behave differently according to available capacity/configuration.

A useful estimate is `concurrency ≈ requests per second × average duration in seconds`. At 40 requests/second and 0.5 seconds each, average concurrency is about 20 before allowing for bursts and duration variation.

**Project connection:** a database-backed function should not open more connections than PostgreSQL can support. Bound concurrency based on actual connection behavior and downstream capacity.

Source: [Reserved and provisioned concurrency](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html).

### F. Layers versus extensions

A layer is a versioned zip archive of supplementary dependencies or data. It can let several zip-based functions reuse a library, but each function still references a particular layer version; publishing a new layer does not silently upgrade every function. Container-image functions package dependencies into their images rather than attaching Lambda layers.

Source: [Lambda layers](https://docs.aws.amazon.com/lambda/latest/dg/chapter-layers.html).

Extensions integrate tools such as telemetry or security agents with the execution environment. They can consume resources and affect duration/performance. A layer is a packaging mechanism; an extension is lifecycle-integrated behavior and may be distributed through a layer for zip functions or included in an image.

Source: [Lambda extensions](https://docs.aws.amazon.com/lambda/latest/dg/lambda-extensions.html).

### Quick revision

Match the symptom to the setting: entry-point error -> packaging/handler; CPU-bound duration -> benchmark memory; too many database connections -> concurrency/pooling; optional flag misread -> string parsing; cold-start sensitivity -> evaluate provisioned concurrency. More timeout is not a universal performance fix.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A zip contains `index.mjs` exporting `handler`, but configuration names `index.processOrder`. What should be checked first?

A. Whether S3 has a lifecycle rule

B. Whether the handler setting matches the exported entry point

C. Whether the database is public

D. Whether every event has been retried twice

### Question 2

A function is CPU-bound but not running out of memory. Which approach best evaluates a performance improvement?

A. Always choose the smallest memory setting

B. Increase every timeout without measurement

C. Benchmark appropriate memory settings and compare duration, correctness, and cost

D. Remove input validation

### Question 3

Which TWO statements are correct? **Choose TWO.**

A. Reserved concurrency can limit pressure on a downstream database

B. Reserved concurrency automatically pre-initializes environments

C. Provisioned concurrency guarantees every downstream operation succeeds

D. Provisioned concurrency pre-initializes environments and has additional charges

E. Concurrency means the timeout duration

### Question 4

`FEATURE_ENABLED` is configured as the string `"false"`. The handler uses `Boolean(process.env.FEATURE_ENABLED)`. What is the issue?

A. Environment variables cannot hold text

B. Lambda always expands it into a shell boolean

C. IAM converts it into false automatically

D. A nonempty string is truthy; parse and validate the intended boolean explicitly

### Question 5

A team publishes a new version of a shared Lambda layer. What should it do to upgrade functions deliberately?

A. Update the functions to reference the new layer version and verify compatibility

B. Assume every attached function automatically changed

C. Remove all runtime dependencies

D. Treat the layer as a database backup

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - B

The configured symbol must exist in the deployed module.

- **A:** retention does not resolve entry-point errors.
- **C:** database exposure is unrelated and unsafe as a general fix.
- **D:** retries do not create a missing export.

### Question 2 - C

Memory also affects available CPU, so measurement can reveal a better duration/cost trade-off.

- **A:** least memory is not automatically least total cost.
- **B:** a larger deadline does not reduce CPU work.
- **D:** removes required behavior rather than optimizing it.

### Question 3 - A and D

Reserved concurrency allocates/caps capacity; provisioned concurrency prepares environments.

- **B:** confuses reserved and provisioned controls.
- **C:** initialization cannot guarantee database or service success.
- **E:** time and concurrent work are separate settings.

### Question 4 - D

Configuration values are strings; language truthiness is not semantic parsing.

- **A:** text is exactly what environment variables provide.
- **B:** configured values are literal, not shell-evaluated.
- **C:** IAM does not parse application flags.

### Question 5 - A

Version references make upgrades explicit and reviewable.

- **B:** publishing alone does not change existing references.
- **C:** dependencies are still required.
- **D:** a code layer is not a recovery copy of database data.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Handlers](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-handler.html) | Entry points and reusable initialization |
| [Environment variables](https://docs.aws.amazon.com/lambda/latest/dg/configuration-envvars.html) | Literal strings and sensitive values |
| [Memory](https://docs.aws.amazon.com/lambda/latest/dg/configuration-memory.html) | Performance measurements |
| [Concurrency](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html) | Reserved versus provisioned |
| [Layers](https://docs.aws.amazon.com/lambda/latest/dg/chapter-layers.html) | Versioned dependencies |
| [Extensions](https://docs.aws.amazon.com/lambda/latest/dg/lambda-extensions.html) | Lifecycle integrations |

### Optional paper exercise

Choose illustrative configuration for a private report function. Explain its handler, environment variables, timeout budget, expected concurrency, and dependency packaging. Compare a CPU bottleneck with a database bottleneck. Do not create provisioned capacity or invoke live functions.

[Previous: Skill 1.2.1](skill1.2.1.md) | [Next: Skill 1.2.3](skill1.2.3.md) | [All notes](../../README.md)

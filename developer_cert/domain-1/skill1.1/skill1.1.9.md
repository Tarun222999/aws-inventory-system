# Skill 1.1.9 - Use AI-assisted development tools

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.1:** Develop code for applications that are hosted on AWS.<br>
**Focus:** Use AI tools for specification-driven generation, code review, completion, refactoring, optimization, and security scanning.

Scope checked against the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) on December 2, 2026.

## 1. Study material

### A. AI assistance is part of a development workflow

An AI coding tool can propose an implementation, explain code, suggest a refactor, or identify possible defects. Its output is a candidate change. The developer remains responsible for correctness, permissions, compatibility, and verification.

| Activity | Useful assistance | Evidence needed before accepting |
| --- | --- | --- |
| Code generation | Draft a message decoder | Contract examples and failure cases pass |
| Completion | Suggest a service-client call | API, SDK version, and inputs are correct |
| Review | Find a repeated-inventory-update risk | Inspect transaction and duplicate-delivery behavior |
| Refactoring | Extract a helper | Existing public behavior remains correct |
| Optimization | Suggest batching or reuse | Measurements support improvement |
| Security review | Identify injection or hardcoded secrets | Confirm the finding and verify remediation |

For our project, a useful request is to inspect whether the SQS worker can deduct inventory twice. A vague request to make everything production-ready is much harder to assess.

### B. Recognize AWS development tools

**Amazon Q Developer** provides development assistance such as explanations, code suggestions, and review capabilities. The applicable experience depends on the supported tool surface and configuration.

**Kiro** supports specification-based development workflows. Its documentation describes specs that organize requirements, design, and implementation work. Focus on the workflow rather than memorizing a changing IDE menu.

These tools help create software. They are different from a deployed application calling Amazon Bedrock at runtime, which is covered in [Skill 1.1.10](skill1.1.10.md).

Sources: [Amazon Q Developer overview](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/what-is.html), [Kiro specs](https://kiro.dev/docs/specs/).

### C. Start with a reviewable specification

A useful specification states intended behavior, constraints, and acceptance criteria before implementation. For example:

```text
Feature: accept an order-processing message
Required fields: orderId and positive integer quantity
Malformed input: reject with a deliberate error
Duplicate delivery: must not deduct stock twice
Constraint: keep current database transaction boundary
Verification: valid, malformed, duplicate, and concurrent cases
```

Then inspect whether the proposed design actually satisfies those conditions. A tool may implement the happy path while overlooking concurrency or crash recovery.

Specification-driven development makes the change traceable: requirement -> design choice -> code -> verification. A generated spec can itself be incomplete; review it before using it as an acceptance standard.

Reference: [Kiro specification practices](https://kiro.dev/docs/specs/best-practices/).

### D. Supply context and constrain scope

Useful context includes the language and SDK version, existing interfaces, permitted dependencies, relevant examples, error behavior, and architecture boundaries.

Example instruction:

```text
Review this TypeScript worker for duplicate delivery.
Keep the SQS contract and database schema unchanged.
Explain the failure window and propose a minimal patch.
Include a case where commit succeeds but acknowledgement fails.
```

Providing context does not require exposing secrets. Use fake identifiers and sanitized examples. Avoid sharing credentials, production customer records, private prompts, or sensitive logs unless the approved environment and policy allow it.

Separate suggested edits from permission to execute commands. A proposed deployment or destructive database migration should not be treated as authorized merely because the assistant generated it.

### E. Review generated code and suggested findings

Inspect the diff with the same questions you would ask a human contributor:

- Does it preserve the public contract and intended business behavior?
- Are SDK operations real and supported by the selected version?
- Are resource/account/Region assumptions correct?
- Does it request more permissions than the change needs?
- Are errors, duplicates, timeouts, and concurrent execution handled?
- Do logs avoid secrets and unnecessary personal data?

Amazon Q code reviews can identify security and quality issues, including source-code weaknesses and exposed secrets. Findings still need triage: establish the actual vulnerable path, apply the fix, and verify the result. No findings is not proof that the whole application is secure.

Source: [Amazon Q code review](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/code-reviews.html).

### F. Refactor and optimize using evidence

**Refactoring** changes internal organization while preserving intended observable behavior. Compare outcomes, error semantics, and side effects before and after. Moving code into a helper is not successful if it silently removes validation or changes transaction boundaries.

**Optimization** needs a measurable goal. Examples include fewer service calls, lower p95 latency, less memory, or reduced database contention. A suggested cache might lower latency but return stale prices; a larger batch might improve throughput while increasing failure-replay impact.

For an order worker, evaluate representative data, duplicates, failures, and concurrency. A generated benchmark using only tiny successful inputs may hide the important trade-off.

### G. Validate independently

Do not accept generated tests solely because they pass. Tests can repeat the same mistaken assumption as the implementation. Derive cases from the contract and failure modes as well as the generated code.

A compact workflow is:

1. State behavior and constraints.
2. Request a bounded proposal.
3. Review the diff and dependencies.
4. Run appropriate static checks and meaningful tests.
5. Verify security findings and operational assumptions.
6. Accept only the change supported by evidence.

Detailed automated testing and AI use in deployment/troubleshooting appear again in Domains 3 and 4. Here, focus on selecting and evaluating development assistance.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A team wants AI assistance adding an idempotent order handler. Which input best supports a reviewable result?

A. A production database password and no requirements

B. An instruction to change any service without review

C. A request to optimize everything with no definition of success

D. The message contract, duplicate/failure requirements, constraints, and acceptance examples

### Question 2

Generated code passes its generated happy-path test but deducts stock twice on duplicate messages. What should the developer do?

A. Accept it because generated tests are authoritative

B. Validate against independent requirements and add meaningful duplicate/concurrency checks before acceptance

C. Remove duplicate-message handling from the specification

D. Give the runtime AdministratorAccess

### Question 3

An AI review reports a possible SQL-injection path. Which response is best?

A. Inspect the data flow, confirm the risk, apply an appropriate fix, and verify it

B. Ignore all findings because AI can be wrong

C. Declare the application secure without checking the finding

D. Log every database credential for diagnosis

### Question 4

An assistant proposes caching inventory counts for a long period to improve latency. Which TWO checks matter before adopting it? **Choose TWO.**

A. Whether the explanation sounds confident

B. Whether fewer lines of code always implies correctness

C. Whether the freshness policy preserves inventory/business correctness

D. Whether representative measurements show the intended improvement

E. Whether failures can be hidden by always returning 200

### Question 5

Which statement correctly distinguishes coding assistance from runtime AI integration?

A. An IDE suggestion automatically deploys a model endpoint

B. Bedrock inference is just another name for a Git commit

C. Q Developer/Kiro can help produce code; an application calling a managed AI API is a separate runtime integration

D. Generated code never needs permissions or error handling

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - D

Concrete contracts and constraints let the proposal be evaluated against intended behavior.

- **A:** exposes a secret while omitting the needed specification.
- **B:** creates uncontrolled scope.
- **C:** provides no measurable acceptance condition.

### Question 2 - B

Correctness comes from meeting requirements under meaningful conditions, not a passing happy-path example alone.

- **A:** treats generated evidence as infallible.
- **C:** removes a real reliability need rather than fixing it.
- **D:** wider permissions do not repair idempotency.

### Question 3 - A

Review findings as actionable hypotheses and verify remediation.

- **B:** discards potentially useful evidence.
- **C:** skips investigation.
- **D:** introduces sensitive-data exposure.

### Question 4 - C and D

An optimization must preserve required behavior and demonstrate its benefit.

- **A:** confidence is not evidence.
- **B:** code length does not establish correctness.
- **E:** misleading success hides business failure.

### Question 5 - C

Development assistance and model inference in a deployed application occur at different stages and have different operational responsibilities.

- **A:** code suggestions do not themselves establish a deployment.
- **B:** inference generates model output, not a source-control commit.
- **D:** generated software still needs normal engineering controls.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Q Developer overview](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/what-is.html) | Development assistance capabilities |
| [Q code review](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/code-reviews.html) | Security/quality findings and review scope |
| [Kiro specs](https://kiro.dev/docs/specs/) | Structured specifications |
| [Spec practices](https://kiro.dev/docs/specs/best-practices/) | Requirements, design, and implementation context |

### Optional local exercise

Write a short specification for a safe order-message decoder. Ask an available approved assistant for a proposal using fake data, or evaluate a proposal on paper. List three defects a happy-path test could miss. No tool installation, AI subscription, or AWS deployment is required for the exercise.

[Previous: Skill 1.1.8](skill1.1.8.md) | [Next: Skill 1.1.10](skill1.1.10.md) | [All notes](../../README.md)

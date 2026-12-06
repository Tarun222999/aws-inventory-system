# Skill 1.3.1 - Manage data lifecycles

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.3:** Use data stores during application development.<br>
**Focus:** S3 Lifecycle, DynamoDB TTL, retention periods, and deliberate data deletion.

Scope checked against the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) on December 6, 2026.

## 1. Study material

### A. A lifecycle is more than a delete command

Data may be created, read frequently, updated, archived, retained for recovery/compliance, and finally deleted. Choose rules based on access and retention requirements.

| Data | Possible policy |
| --- | --- |
| Product images still referenced by products | Retain while needed |
| Old generated reports | Transition or expire after an approved interval |
| Temporary session/idempotency entries | Application expiry plus storage cleanup |
| Audit evidence | Retain according to the approved obligation |
| Noncurrent object versions/backups | Separate retention and deletion review |

Expiration, archival, and protection from deletion are different requirements. A cheaper storage class is not the same as removing data.

### B. S3 Lifecycle: transition and expiration

An S3 lifecycle configuration defines rules for matching objects, using criteria such as prefixes/tags. **Transitions** move eligible objects to another storage class. **Expiration** schedules applicable object deletion behavior.

For example, a conceptual policy could archive old report objects and expire disposable reports later. Check class-specific minimum storage durations, object-size restrictions, transition requests, retrieval needs, and costs before choosing actual intervals.

Rules can affect existing as well as newly created matching objects. A broad filter can therefore remove historical data you did not intend to include. Do not deploy a lifecycle rule simply as a harmless metadata edit.

Source: [S3 object lifecycle management](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html).

### C. Versioning changes expiration behavior

For a nonversioned bucket, expiration schedules removal of the object. In a versioning-enabled bucket, current-version expiration generally creates a delete marker and makes the former current version noncurrent. That older data can remain stored and billable.

Noncurrent-version expiration is a separate action. Delete-marker handling also needs deliberate configuration. A normal object listing that shows nothing is not proof that every version was removed.

Source: [S3 expiration behavior](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-expire-general-considerations.html).

An incomplete multipart upload is another retained artifact. An abort-incomplete-upload rule can clean up eligible unfinished parts; current-object expiration alone is not a substitute for that control.

Reference: [Abort incomplete multipart uploads](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpu-abort-incomplete-mpu-lifecycle-config.html).

### D. DynamoDB TTL: eventual storage cleanup

Enable TTL on a chosen table attribute and store its value as a Number containing Unix epoch time in **seconds**. A millisecond timestamp or ordinary ISO date string is not the required TTL representation.

Illustrative local timestamp calculation:

```ts
const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60;
```

Expiration does not delete the item at that exact instant. DynamoDB typically removes expired items within a few days. Expired items may still appear in reads before physical cleanup.

Source: [DynamoDB TTL](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html).

Therefore, a session/token must be rejected according to its expiry in application logic. TTL is not an authorization clock. Filter expired results or check expiry at the relevant read/operation boundary; filtering does not make the underlying reads free.

**Project connection:** if duplicate-protection records expire too soon, an old message replay can apply a business effect again. The retention interval for idempotency evidence should account for the application's retry, replay, and recovery windows.

### E. Retention protects data; expiration removes it

S3 Object Lock can protect object versions using retention periods and legal holds. Governance and compliance modes have different bypass behavior; legal holds are not automatically the same as a fixed expiry date. Understand the requirement before configuring protection.

Source: [S3 Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html).

Do not assume a lifecycle rule overrides protected-version retention. A delete marker can hide a version from ordinary reads while a protected underlying version remains. Conversely, versioning alone is not a guarantee that an authorized actor cannot delete an older version.

### F. Define application expiry, recovery, and actual deletion separately

| Boundary | Example question |
| --- | --- |
| Application validity | Can this expired session still authorize a request? |
| Primary storage | Is the item/object still physically present? |
| Recovery copies | Do backups, snapshots, or older versions retain it? |
| Derived data | Are exports, caches, logs, or analytics copies still retained? |

A database row deletion does not automatically erase backups. A cache TTL does not delete the database row. An S3 current-version expiration does not necessarily remove noncurrent versions. Evaluate each relevant copy.

Observe asynchronous cleanup rather than claiming instant deletion from policy configuration. Record what was checked and what remains intentionally retained.

### G. Safe lifecycle implementation

1. Name the data and intended retention reason.
2. Determine when it stops being valid for application use.
3. Choose archive, expiration, or protection behavior.
4. Scope filters and consider existing data and versions.
5. Check retrieval, minimum-duration, and cleanup costs.
6. Verify actual outcomes and retained recovery copies.

In this repository, real persistent-data deletion requires the project's approval and cleanup protocol. The lesson does not authorize applying lifecycle rules or deleting stored data.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A DynamoDB session item has expired but remains readable. What should the authorization code do?

A. Accept it until physical deletion completes

B. Check its logical expiry and reject it when expired, independently of TTL cleanup

C. Grant every expired session administrator access

D. Assume TTL deletion happens exactly at the specified second

### Question 2

Which value matches DynamoDB TTL's required attribute representation?

A. The text `tomorrow`

B. An ISO date string only

C. A Number storing Unix epoch seconds

D. An arbitrary boolean

### Question 3

A versioning-enabled S3 bucket expires current objects, but old content still occupies storage. Which TWO points explain this? **Choose TWO.**

A. Current expiration can create a delete marker

B. Expiration always erases all versions immediately

C. Empty normal listings prove zero version storage

D. Noncurrent-version retention/expiration must be considered separately

E. Versioning disables storage billing

### Question 4

A new S3 lifecycle rule broadly matches an existing reports prefix. Which statement is correct?

A. Lifecycle applies only to objects uploaded after the rule

B. Lifecycle never deletes data

C. A transition guarantees retrieval is instant and free

D. Existing matching objects can be affected, so scope and retention requirements must be reviewed

### Question 5

A team must preserve certain object versions against deletion for an approved retention period. Which feature should it evaluate?

A. S3 Object Lock with the appropriate retention mode and permissions

B. A cache TTL alone

C. Returning HTTP 200 from the application

D. Making the bucket public

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - B

Logical validity and eventual physical cleanup are separate.

- **A:** permits an expired credential.
- **C:** reverses the security requirement.
- **D:** assumes a deletion timing guarantee TTL does not provide.

### Question 2 - C

TTL uses an enabled numeric attribute with seconds-based epoch timestamps.

- **A:** is not the expected time representation.
- **B:** is text, not the required Number.
- **D:** does not express expiry time.

### Question 3 - A and D

Current-object expiry and noncurrent-version removal are different actions.

- **B:** incorrectly claims immediate removal of every version.
- **C:** normal listings can hide retained versions.
- **E:** retained bytes can still incur storage charges.

### Question 4 - D

Lifecycle configurations can affect historical matching data and have meaningful retention/cost consequences.

- **A:** assumes protection for older data that does not exist.
- **B:** expiration can delete data.
- **C:** retrieval characteristics depend on the storage class and access design.

### Question 5 - A

Object Lock provides version-level retention controls for the intended protection requirement.

- **B:** cache expiration does not protect an S3 version.
- **C:** an HTTP response does not enforce storage retention.
- **D:** public access does not protect deletion.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [S3 Lifecycle](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html) | Transitions and expiration |
| [Object expiration](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-expire-general-considerations.html) | Versioning and retained bytes |
| [DynamoDB TTL](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html) | Timestamp format and deletion lag |
| [Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html) | Retention and legal holds |

### Optional paper exercise

Design retention rules for disposable reports, product images, and duplicate-processing records. List every copy that could remain after application deletion. Use sample dates only; do not apply policies or delete resources.

[Previous: Skill 1.2.4](../skill1.2/skill1.2.4.md) | [Next: Skill 1.3.2](skill1.3.2.md) | [All notes](../../README.md)

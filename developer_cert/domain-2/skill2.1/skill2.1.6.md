# Skill 2.1.6 - Define IAM principal and resource permissions

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 2:** Security<br>
**Task 2.1:** Authentication and authorization for applications and AWS services.<br>
**Focus:** Express intended access with identity policies, resource policies, and applicable permission limits.

Scope checked against the [official Domain 2 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain2.html) on December 9, 2026.

## 1. Study material

### A. Describe the permission before writing JSON

Start with a sentence: **The image-processing role may read objects under the approved product-image prefix, and does not need bucket administration.**

Identify principal, action, resource, and conditions. A service name alone is not sufficient: reading an object, listing a bucket, and deleting a bucket are different operations against different resource types.

**Project connection:** separate delivery-role, ECS task-role, execution-role, and Lambda-role responsibilities. Do not let the deployment workflow expand its own identity permissions just to make a release pass.

Reference: [Policies and permissions](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies.html).

### B. Identity policy versus resource policy

An **identity-based policy** attaches permissions to a user, group, or role. It describes what that identity may do. A **resource-based policy**, where the service supports it, attaches to a resource and names the principals allowed/denied access.

Examples include S3 bucket policies, SQS queue policies, and Lambda invocation permissions. A role trust policy is a resource-based policy governing who can assume the role, not the list of application operations that role can perform afterward.

Source: [Identity and resource policies](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_identity-vs-resource.html).

Managed versus inline describes how an identity policy is stored/reused. It does not by itself mean broader or narrower authority. Review actual statements.

### C. Read policy elements

| Element | Meaning |
| --- | --- |
| Version | Policy-language version, not your app release version |
| Statement | One or more access statements |
| Effect | Allow or Deny |
| Action | API permissions covered by the statement |
| Resource | Applicable resource ARN(s), when required by policy type |
| Principal | Who is addressed in a resource/trust policy |
| Condition | Additional supported request-context requirements |
| Sid | Optional statement identifier |

Source: [IAM policy elements](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements.html).

Illustrative **identity policy**, using a fake bucket:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "ReadProductObjects",
    "Effect": "Allow",
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::example-learning-images/products/*"
  }]
}
```

This statement grants the described object-read action only. It does not grant `s3:ListBucket`, writes, deletion, or every dependency a particular encrypted-object access path might need. It omits Principal because the identity attachment supplies that context. This example is not applied to AWS.

### D. Match actions to resource types

S3 bucket-level actions use a bucket ARN; object-level actions use object ARNs. `arn:aws:s3:::example-learning-images` and `arn:aws:s3:::example-learning-images/products/*` identify different scopes.

Other services have their own ARN structures and supported resource/condition combinations. Some actions do not support resource-level scoping and require `Resource: "*"`; scope other dimensions where supported rather than inventing a resource restriction the API ignores or rejects.

Source: [Resource policy element](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_resource.html).

Use a specific role/service principal where appropriate in resource/trust policies. A wildcard principal can have much broader consequences than a wildcard limited to an intended object prefix. Do not judge wildcard safety without examining which element it appears in.

Source: [Principal policy element](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html).

### E. Conditions depend on actual supported context

Conditions can limit access by supported request attributes such as transport, source, tags, or federation claims. Use documented service/global condition keys and correct operators. A key absent from a request may change the result, especially with `IfExists` or explicit-deny patterns.

For tenant isolation based on tags/claims, the identity attributes must come from trusted mappings, not arbitrary client-supplied data. A caller allowed to assign its own unrestricted authorization tags can undermine the intended boundary.

A condition is not automatically evaluated by application code, and an application field does not automatically become an IAM context key.

### F. Effective permissions need the full request context

Applicable explicit denies override allows. With identity and resource policies, the evaluation depends on account relationship and principal type; it is not always a simple intersection of every policy document.

For ordinary identity-policy permissions, a permissions boundary limits what the attached identity policy can grant. It does not grant permissions by itself. Resource-policy grants to users, role principals, or session principals have important evaluation differences; inspect the documented rules instead of treating one universal formula as correct.

Sources: [Evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html), [permissions boundaries](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html).

SCPs limit applicable permissions in AWS Organizations; they do not grant the user an operation merely by allowing it. Session policies can restrict role-derived permissions. Service-specific controls, such as KMS key policies, endpoint policies, or S3 public-access controls, can also affect the actual request.

Source: [Service control policies](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html).

### G. Cross-account access

For a typical direct cross-account resource request, evaluate both the caller-side permission and the resource-side trust/permission. Successful role assumption is another pattern: the resulting role session then makes the resource call under its new identity context.

Source: [Cross-account evaluation](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html).

Do not assume editing only the source account always repairs target-account access. Identify whether the denied operation is role assumption, target-resource access, encryption-key use, or another dependency.

### H. Review and verify

Check policy syntax and action/resource/condition support, then verify intended positive and negative cases. A policy simulator or static check can provide evidence but does not establish every live network/service-specific condition. Keep examples scoped and review accidental privilege escalation paths.

This is a policy-reading exercise. It does not authorize changing the project's IAM configuration or testing denied actions against real resources.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A role needs only to read objects under `products/` in one bucket. Which policy intent is narrowest and matches that operation?

A. All actions on all resources

B. All IAM administration actions

C. `s3:GetObject` on the intended bucket's `products/*` object ARNs

D. `s3:DeleteBucket` on every bucket

### Question 2

Which TWO statements are correct? **Choose TWO.**

A. An identity policy is attached to an identity such as a role

B. Every bucket action and object action uses the same resource ARN scope

C. A permissions boundary grants every action it mentions even without an allow grant

D. A supported resource-based policy can name principals allowed to access that resource

E. JSON statement order determines whether Allow beats Deny

### Question 3

A task role's identity policy allows an action, but an applicable SCP explicitly denies it. What should the developer expect?

A. The task role ignores organizational controls

B. The action is denied under the applicable policy evaluation

C. Retrying makes the deny disappear

D. Adding a longer Sid overrides the deny

### Question 4

A policy uses `s3:GetObject` but only the bucket ARN, with no object scope. Which issue should be reviewed?

A. Whether the action is matched to the correct supported resource type/ARN

B. Whether the HTTP response is large enough

C. Whether the role's name is shorter than the bucket name

D. Whether every resource should be public

### Question 5

A role trust policy allows an intended CI principal to assume the role. Does it by itself grant S3 and ECS operations to the resulting session?

A. Yes; trust grants all service access

B. Yes; the role name is the permission set

C. Yes; explicit denies no longer apply after assumption

D. No; who may assume the role and what the resulting session may do are different policy concerns

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - C

It matches the required read action and object-prefix resource scope.

- **A:** grants unrelated operations and resources.
- **B:** identity administration is unnecessary for object reads.
- **D:** grants the wrong destructive action.

### Question 2 - A and D

Identity attachment and resource-side principal grants are distinct policy mechanisms.

- **B:** resource types differ by action.
- **C:** a boundary limits identity-policy grants rather than supplying them.
- **E:** statement ordering does not override an applicable explicit deny.

### Question 3 - B

The applicable explicit deny blocks the request.

- **A:** incorrectly removes the guardrail from the evaluation.
- **C:** repetition does not alter policy intent.
- **D:** statement identifiers do not grant priority.

### Question 4 - A

Object reads need the appropriate object-resource scope.

- **B:** payload size is unrelated to action/resource matching.
- **C:** name length is not an authorization rule.
- **D:** public exposure is not a least-privilege repair.

### Question 5 - D

Trust authorizes entry into the role; permission policies and other controls govern subsequent operations.

- **A:** confuses assumption with unrestricted resource access.
- **B:** names do not replace statements.
- **C:** explicit denies remain relevant.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Identity versus resource policies](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_identity-vs-resource.html) | Attachment and principal context |
| [Policy elements](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements.html) | Reading JSON statements |
| [Resource element](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_resource.html) | Correct resource scope |
| [Evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html) | Allows, denies, and boundaries |
| [Cross-account evaluation](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html) | Both sides of access |

### Optional paper exercise

Write a permission sentence for an image reader, order publisher, and deployment role. Sketch the minimum relevant policy statements using fake ARNs. Include one denied resource and one denied action for each. Do not attach or apply the policies.

[Previous: Skill 2.1.5](skill2.1.5.md) | [Next: Skill 2.1.7](skill2.1.7.md) | [All notes](../../README.md)

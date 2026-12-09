# Skill 2.1.7 - Assume an IAM role

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 2:** Security<br>
**Task 2.1:** Authentication and authorization for applications and AWS services.<br>
**Focus:** Establish a scoped role session with STS and use its temporary credentials correctly.

Scope checked against the [official Domain 2 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain2.html) on December 9, 2026. This is the final skill in Task 2.1.

## 1. Study material

### A. A role is an identity you can assume

An IAM role defines a permission context and a trust policy. A person, workload, or service can establish an authorized role session and obtain temporary credentials for that session.

```text
Source identity --> authorized STS assumption request --> target role session
Target role credentials --> signed request to target AWS resource
```

Knowing the role ARN is not permission to assume it. Successful assumption is also not proof that every target operation is allowed.

### B. Separate trust from permissions

For a typical cross-account `AssumeRole` flow:

1. The caller's account authorizes the caller to request `sts:AssumeRole` on the target role.
2. The target role's trust policy permits the intended caller under the required conditions.
3. STS evaluates the request and returns a session if authorized.
4. Subsequent calls use the returned role-session credentials and applicable target permissions.

Same-account grants and principal-specific resource-policy rules have additional nuances; do not turn this typical cross-account pattern into a claim that every same-account role assumption needs an identical pair of statements.

Sources: [AssumeRole API](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html), [role-switching concepts](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_switch-role-api.html).

An illustrative target **trust policy**, using a fake account and caller role:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": {
      "AWS": "arn:aws:iam::111122223333:role/ExampleCaller"
    },
    "Action": "sts:AssumeRole"
  }]
}
```

This identifies who may enter this role under the statement. It is not an S3/ECS permission policy and is not applied by this lesson. Review supported conditions for the actual deployment rather than copying an illustrative trust policy into AWS.

### C. Use all returned credentials

An assumption response contains temporary access key ID, secret access key, session token, and expiration. Create the intended service client/provider using that complete session context.

Conceptual code flow:

```text
source provider --> STS client
STS AssumeRole(roleArn, sessionName, approved conditions)
    --> temporary credentials + expiration
role-backed provider/client --> intended resource operation
```

Merely calling STS does not automatically replace every existing client's credentials. A client still bound to the original provider may continue making calls as the source identity.

Use a supported refreshable assumed-role provider for a long-running process. A one-time credential result copied into an object is not automatically renewed. Never print the secret key or session token to prove the call worked.

Reference: [Temporary AWS credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp.html).

### D. Permissions are not added together

A request signed with the target session uses that identity context. It does not automatically combine the source user's old permission set with the target role's permissions.

Session policies can further restrict role-derived permissions; they cannot grant extra authority beyond the role's applicable identity-policy grants. Other applicable limits and explicit denies can still affect the final request.

Source: [AssumeRole session policies](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html).

Use a session name and supported audit attributes appropriately to identify the workload/session in evidence. A descriptive session name is not a permission restriction and is not a replacement for a trust condition.

### E. Choose the correct assumption mechanism

| Mechanism | Typical identity evidence |
| --- | --- |
| `AssumeRole` | Existing authenticated AWS caller plus target trust/conditions |
| `AssumeRoleWithWebIdentity` | Supported OIDC/web identity token |
| `AssumeRoleWithSAML` | Supported SAML assertion |

The web-identity flow does not require distributing long-lived AWS keys to the client. The token and role trust must still satisfy the intended provider/claim requirements. Workforce Identity Center-managed access has its own supported flow; do not assume any SAML operation can be used interchangeably for every managed role.

Sources: [Web identity assumption](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithWebIdentity.html), [SAML assumption](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithSAML.html).

**Project connection:** GitHub Actions OIDC follows the web-identity pattern. A scoped deployment session is different from the ECS application task's runtime identity.

### F. Conditions, external IDs, and duration

Trust can require supported conditions such as MFA for an appropriate human/API flow, or approved OIDC audience/subject claims for workload federation.

For third-party multi-customer delegation, an **external ID** condition helps prevent a confused-deputy problem. The third party typically supplies a unique value for the customer relationship. It is not a password or a substitute for restricting the trusted principal, and it is not an MFA factor.

Source: [Third-party role access and external IDs](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_common-scenarios_third-party.html).

Requested duration must fit the applicable role/session/API limits. Role chaining using temporary role credentials has a one-hour session limit for the chained session. Do not assume a target role's longer configured maximum overrides every flow-specific limit.

Reference: [AssumeRole duration and chaining](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html).

### G. AssumeRole is not PassRole

`sts:AssumeRole` establishes a session for an authorized principal. `iam:PassRole` authorizes configuring an AWS service with an approved role that the service can use under its trust setup.

For example, a deployer may need to pass a task role when configuring an ECS task. That does not mean the deployer automatically receives that role's credentials through PassRole. Scope pass-role permission to approved role resources and service context as appropriate.

Source: [Passing roles to AWS services](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html).

### H. Diagnose the failed step

If STS denies assumption, inspect the actual source identity, target role ARN, trust, caller permission, and condition values. If STS succeeds but S3 access fails, inspect which credentials the S3 client uses and the target operation's policies.

Check expiry, Region/resource identifiers, resource/key policies, and network paths where relevant. A successful `GetCallerIdentity` using the returned provider can help confirm that the target client is operating as intended; it does not authorize every action.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A cross-account caller knows the target role ARN but cannot assume it. Which TWO checks belong to the typical access evaluation? **Choose TWO.**

A. Whether the role name is shorter than the caller name

B. Caller-side permission for the intended assumption request

C. Target trust policy and required condition values

D. Whether every S3 object is public

E. Whether the caller has copied a root password

### Question 2

An application successfully calls AssumeRole but keeps using a service client configured with its original credentials. What is likely?

A. That client can continue acting as the original identity until configured with the intended target-session provider

B. STS silently rewrites every client in the process

C. All source and target permissions become permanently combined

D. The target role is deleted

### Question 3

A session policy is supplied while assuming a role. What is its relevant purpose?

A. Give the session arbitrary rights beyond the role

B. Disable all explicit denies

C. Make credentials permanent

D. Restrict role-derived session permissions within the applicable role permission scope

### Question 4

A third-party provider manages resources for many customers. Why use an appropriate external ID condition?

A. To replace the role's trusted principal with an anonymous password

B. To help prevent confused-deputy cross-customer access under the delegated role relationship

C. To encrypt every database automatically

D. To override all session-duration limits

### Question 5

Which statement correctly distinguishes AssumeRole from PassRole?

A. Both always return the same temporary credential response

B. PassRole automatically grants the caller every task-role permission

C. AssumeRole creates an authorized session; PassRole allows configuring an AWS service with an approved role

D. Neither operation needs permission or trust considerations

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - B and C

The typical cross-account assumption needs caller authorization and target trust under the actual request context.

- **A:** name length has no role in policy evaluation.
- **D:** public data access does not authorize STS role assumption.
- **E:** root credential sharing is neither required nor appropriate.

### Question 2 - A

Clients use their configured credential source; STS success alone does not mutate all existing clients.

- **B:** assumes a global side effect STS does not provide.
- **C:** session permissions are not a permanent union of identities.
- **D:** successful assumption does not delete the role.

### Question 3 - D

Session policies can narrow applicable role-derived access, not manufacture extra permissions.

- **A:** exceeds their purpose and authority.
- **B:** explicit denies remain relevant.
- **C:** the session remains temporary.

### Question 4 - B

The external ID distinguishes the delegated customer context and addresses confused-deputy risk.

- **A:** it is not a replacement for principal trust or a secret password.
- **C:** role context does not encrypt databases automatically.
- **D:** duration limits are independent.

### Question 5 - C

One establishes an acting session; the other controls handing an approved role to a service configuration.

- **A:** PassRole is not an STS credential issuance response.
- **B:** the service's role does not become the deployer's identity automatically.
- **D:** authorization/trust are central to both designs.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html) | Trust, credentials, duration, and session policies |
| [Role switching](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_switch-role-api.html) | Source versus target identity |
| [Web identity](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithWebIdentity.html) | OIDC token-based sessions |
| [External IDs](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_common-scenarios_third-party.html) | Confused-deputy protection |
| [PassRole](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html) | Service configuration versus acting identity |

### Optional paper exercise

Draw a source CI identity, target deployment role, and target resource call. Label caller authorization, target trust, session credentials, permissions, and expiry. Then explain how a wrong-provider bug differs from denied assumption. Do not assume live roles or alter IAM.

[Previous: Skill 2.1.6](skill2.1.6.md) | [All notes](../../README.md)

# Skill 2.1.2 - Implement access control

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 2:** Security<br>
**Task 2.1:** Authentication and authorization for applications and AWS services.<br>
**Focus:** Fine-grained permissions, security tokens, and MFA.

Scope checked against the [official Domain 2 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain2.html) on December 9, 2026.

## 1. Study material

### A. Authentication versus authorization

**Authentication:** establish who the caller is. **Authorization:** decide which action that caller may perform on which resource under which conditions.

An authenticated customer can still be forbidden from another customer's order. A valid AWS credential can still receive AccessDenied. Keep these decisions distinct.

An access-control decision can be described as:

```text
principal + action + resource + request context --> allow or deny
```

### B. Fine-grained permissions

Least privilege restricts access to the operations and resources the workload needs. For an image uploader, a narrow object-prefix write grant is very different from unrestricted bucket administration.

At the application layer, derive ownership/tenant scope from trusted identity and server-side policy. Do not trust a request body such as `{"customerId":"someone-else"}` as proof of access. For example, query an order using both the requested ID and the caller's authorized customer/tenant scope.

IAM may enforce supported action/resource/condition constraints. Your application must still enforce business rules that IAM cannot infer from arbitrary SQL or customer claims.

Reference: [AWS policies and permissions](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies.html).

**Project connection:** the ECS task role limits AWS service operations. It does not automatically decide which application customer may view a PostgreSQL order row.

### C. Tokens carry claims, not guaranteed truth

An application token can carry subject, issuer, expiry, groups, and scopes. A bearer token must be protected because possession can allow its use within the accepted policy.

Cognito access tokens support API authorization through scopes. An ID token's purpose and validation contract differ; do not accept any signed token interchangeably for every endpoint. Use the token type and authorization flow configured for the API.

Source: [Cognito access tokens](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-access-token.html).

Decoding a JWT only reveals claims. Validate the signature with trusted keys, issuer, expiration, intended client/audience as applicable, token use, and required scopes. Use a maintained verifier and the provider's documented rules rather than hand-rolling a permissive check.

Source: [Verifying Cognito JWTs](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-tokens-verifying-a-jwt.html).

Even a properly verified token may lack the requested operation's scope. A broadly scoped token still does not override resource ownership checks.

### D. Temporary AWS credentials are another token mechanism

STS credentials consist of an access key ID, secret access key, and session token, plus an expiration. These credentials are used for authenticated AWS API calls; they are not the same as application bearer JWTs.

A role session limits the lifetime and permission context of access. It does not make leaked credentials harmless before expiry. Keep the full set protected and use supported refresh providers when a process runs beyond one session.

Reference: [Temporary AWS credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp.html).

### E. MFA strengthens authentication, not permissions by itself

Multi-factor authentication requires additional evidence beyond one factor, such as a password plus an approved authenticator. It can protect workforce sign-in or sensitive AWS operations when the relevant flow/policy enforces it.

For supported IAM API scenarios, policies can require MFA-associated request/session context. Merely registering an MFA device does not guarantee every API call meets a sensitive-action policy. A long-lived access key request does not automatically become MFA-authenticated because the person used MFA in a separate browser session.

Federated identities need the appropriate IdP/session assurance design. Do not assume every federation flow exposes the same IAM MFA context keys. Read the specific condition-key and provider guidance.

Source: [MFA-protected API access](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_mfa_configure-api-require.html).

MFA also does not authorize every action. The user still needs the correct permissions; it supplies an additional condition when required.

### F. Explicit deny and multiple boundaries

AWS evaluates applicable policies against the request context. An explicit deny overrides a matching allow. A missing allow is an implicit deny, not a temporary networking error.

Role permissions, resource policies, boundaries, organizational controls, and session restrictions can all matter. Do not assume one Allow statement or a successful login proves the complete request is authorized.

Source: [Policy evaluation](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html).

The detailed policy-writing lesson is [Skill 2.1.6](skill2.1.6.md). Here, focus on choosing controls that preserve identity, operation, and resource scope.

### G. Build observable denial behavior

Distinguish invalid authentication, insufficient scope, resource ownership failure, and infrastructure/service denial in internal evidence. External error responses may deliberately avoid revealing whether a private resource exists.

Log safe request IDs, operation names, and policy decision context when appropriate. Do not log bearer tokens, secret keys, or raw sensitive user data. Test negative cases: a user with a valid token but wrong tenant, an expired token, a missing scope, and a disallowed AWS operation.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A valid customer token is submitted for another customer's order. Which check is still required?

A. A public bucket policy

B. A larger Lambda timeout

C. Application authorization for that specific resource and caller scope

D. Only whether the token text is readable

### Question 2

Which TWO checks belong in token verification/authorization? **Choose TWO.**

A. Verify the expected issuer/signature and expiry using the provider's rules

B. Trust any token whose decoded payload says administrator

C. Skip validation if the request used HTTPS

D. Enforce the intended token type and required operation scopes

E. Use a JWT as an AWS secret access key

### Question 3

A developer registers an MFA device, then assumes all long-lived access-key requests automatically carry MFA assurance. What is the correction?

A. Registering a device grants administrator permission

B. An access-key request inherits every browser's login state

C. MFA is only a data-encryption algorithm

D. The actual credential/session flow and policy must supply/enforce the required MFA context

### Question 4

An IAM Allow matches an action, but an applicable explicit Deny also matches. What is the outcome?

A. The longer policy wins

B. The explicit Deny overrides the Allow

C. The SDK retries until Allow wins

D. JSON element ordering decides

### Question 5

A task role can read an S3 prefix. Does that automatically authorize every app user to view every order row in PostgreSQL?

A. No; AWS service permissions and application data authorization are different boundaries

B. Yes; one IAM Allow bypasses all business rules

C. Yes; network connectivity establishes user ownership

D. Only if the JSON response is small

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - C

Identity must be connected to the specific operation/resource authorization.

- **A:** public object access does not solve order ownership.
- **B:** waiting time is unrelated to permission.
- **D:** readable claims can still be invalid or unauthorized.

### Question 2 - A and D

Validate authentic, current, intended tokens and apply operation authorization.

- **B:** trusts an attacker-controlled claim without verification.
- **C:** transport protection does not establish valid token claims.
- **E:** token formats and signing credentials have different purposes.

### Question 3 - D

MFA assurance must be part of the applicable session/request mechanism.

- **A:** registering a factor does not grant permissions.
- **B:** browser state is not automatically inherited by independent API credentials.
- **C:** MFA verifies identity; it is not encryption.

### Question 4 - B

An applicable explicit deny blocks the operation.

- **A:** policy length is irrelevant.
- **C:** retrying does not alter the policy decision.
- **D:** JSON statement order does not give an allow priority.

### Question 5 - A

The backend must enforce customer/tenant scope for its application data.

- **B:** AWS authorization does not remove application rules.
- **C:** a network connection is not ownership proof.
- **D:** payload size has no bearing on authorization.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Policies and permissions](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies.html) | Scoped authorization |
| [Cognito access tokens](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-access-token.html) | Scopes and API access |
| [JWT verification](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-tokens-verifying-a-jwt.html) | Signature and claim checks |
| [MFA API access](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_mfa_configure-api-require.html) | Session context and sensitive actions |

### Optional paper exercise

Create an allow/deny matrix for a customer, support user, and worker. Include own-order access, another customer's order, image upload, and secret retrieval. State which checks belong to the application versus IAM. Use fake identities only.

[Previous: Skill 2.1.1](skill2.1.1.md) | [Next: Skill 2.1.3](skill2.1.3.md) | [All notes](../../README.md)

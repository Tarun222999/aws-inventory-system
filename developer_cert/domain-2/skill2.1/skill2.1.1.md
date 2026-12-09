# Skill 2.1.1 - Implement identity federation

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 2:** Security<br>
**Task 2.1:** Authentication and authorization for applications and AWS services.<br>
**Focus:** Trust an external identity system and map authenticated identities to appropriate application or AWS access.

Scope checked against the [official Domain 2 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain2.html) on December 9, 2026.

## 1. Study material

### A. What is federation?

Federation lets one system rely on identity information issued by a trusted identity provider (IdP). A company can authenticate staff with its existing directory, or an app can accept sign-in through a supported external provider, without creating a separate IAM user for every person.

```text
Person --> trusted identity provider --> assertion/token
                                      --> relying system validates trust
                                      --> scoped application/AWS access
```

The provider establishes identity; the receiving system still decides what that identity may do. A valid login is not automatic administrator permission.

Source: [AWS federation overview](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers.html).

### B. Identify which kind of user/workload needs access

| Scenario | Relevant mechanism |
| --- | --- |
| Employees need access to AWS accounts | Workforce federation, commonly IAM Identity Center |
| Customers need application sign-in | Cognito user pool or another supported application IdP |
| App users need scoped AWS credentials | Cognito identity pool/appropriate federation flow |
| External CI workload needs AWS access | OIDC federation to a scoped IAM role |

These mechanisms can be combined. A user pool can authenticate someone whose token is then accepted by an identity pool. It does not mean every signed-in customer needs direct AWS API access.

### C. Cognito user pools: application authentication

A user pool is an application user directory and OIDC identity provider. It supports sign-up/sign-in and can federate supported external identity providers. Successful authentication can yield tokens your application uses according to its configured flow.

```text
Customer --> user pool sign-in --> application token
Customer --> application API + token --> validate and authorize
```

The API verifies the token and enforces its own resource-level permissions. A customer's token may establish who they are, but the application must still prevent reading another customer's order.

Source: [Cognito user pools](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools.html).

### D. Cognito identity pools: temporary AWS credentials

An identity pool can exchange supported identity evidence for temporary AWS credentials associated with an IAM role. Policies on the role restrict what those credentials can do.

```text
Provider token --> identity pool --> temporary role credentials
App uses credentials --> signed AWS API request
```

This can support direct client access to a tightly scoped resource. Guest/unauthenticated identities, if enabled, still need deliberately limited roles. An identity pool is not the same as a password directory.

Source: [Cognito identity pools](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-identity.html).

**Exam distinction:** user-pool token and AWS access key/secret/session token are different credential types. A JWT is not automatically usable as an AWS SigV4 signing key.

### E. SAML and OIDC are trust protocols

SAML federation uses assertions from a configured provider. OIDC uses signed identity tokens with claims. AWS federation can use these mechanisms to establish trusted sessions, but each flow has its own token/assertion validation and role mapping.

For OIDC, restrict the intended issuer, audience, and subject/workload context. Trusting an issuer does not mean every identity that issuer can mint should receive your role.

Source: [IAM OIDC providers](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_create_oidc.html).

**Project connection:** GitHub Actions OIDC lets a workflow establish a short-lived AWS session. Trust conditions should limit the intended repository and approved workflow context, such as the appropriate branch or protected environment. The role's permissions then limit the AWS actions available to that session. Do not store a permanent administrator key just to make federation easier.

### F. Keep the trust chain explicit

For any federated flow, identify:

1. Who authenticates the person or workload?
2. Which signed assertion/token is issued?
3. Who validates its issuer, audience, lifetime, and relevant claims?
4. Which role or application access is selected?
5. Which permissions limit the resulting session?
6. How are expiry, sign-out, and renewal handled?

Temporary AWS credentials expire and include a session token. A supported provider can obtain fresh credentials while authorization remains valid; copying a returned credential set into source code defeats normal renewal and protection.

Reference: [Temporary AWS credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp.html).

### G. Common mistakes

- Assuming federation grants all permissions: it establishes a trusted identity/session, not unlimited access.
- Confusing application customers with AWS administrators: choose the access mechanism for the actual audience.
- Decoding a token without verifying it: readable claims can still be forged.
- Trusting a CI provider without restricting the intended workload identity.
- Creating IAM users for every app customer when application federation is the requirement.

Federation can simplify credential handling, but token protection, least privilege, and resource authorization remain necessary.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A company wants employees to use its existing corporate identity system for access to multiple AWS accounts. Which approach should it evaluate?

A. Publicly share a root password

B. Federation through an appropriate workforce access setup such as IAM Identity Center

C. Use S3 object expiry as a login mechanism

D. Create one permanently shared customer token

### Question 2

A customer application needs sign-up/sign-in and tokens for its API. Which Cognito capability fits that role?

A. A queue visibility timeout

B. An identity pool acting as a password directory

C. A user pool

D. A CloudFront invalidation

### Question 3

An authenticated mobile user needs temporary, scoped credentials to call an AWS service directly. Which capability should the team evaluate?

A. A Cognito identity pool with appropriately restricted IAM role access

B. An IAM administrator access key embedded in the app

C. Treating a JWT as the AWS secret access key

D. Making the entire resource public

### Question 4

Which TWO controls matter for a CI OIDC federation flow? **Choose TWO.**

A. Accept every subject from every issuer

B. Disable all role permissions checks

C. Store a root key as the preferred fallback

D. Restrict trust to the intended issuer/audience/workload claims

E. Scope the assumed role's permissions to the required deployment operations

### Question 5

A customer signs in successfully and requests another customer's order. Which statement is correct?

A. Valid sign-in grants access to all orders

B. The API must still authorize access to the requested resource

C. Federation automatically makes every customer an IAM administrator

D. A token's readable text proves its signature is valid

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - B

Workforce federation matches the existing employee identity and multi-account access requirement.

- **A:** exposes a highly privileged shared credential.
- **C:** data expiry is not identity federation.
- **D:** a shared customer token does not establish individual workforce sessions.

### Question 2 - C

User pools provide application-user authentication and supported token flows.

- **A:** queue timing is unrelated to sign-in.
- **B:** identity pools issue AWS credentials rather than serving this password-directory role.
- **D:** cache invalidation does not authenticate users.

### Question 3 - A

An identity pool can map supported authenticated identities to temporary role credentials.

- **B:** embeds excessive long-lived privilege in an untrusted client.
- **C:** JWTs and AWS signing credentials are different formats/mechanisms.
- **D:** discards the scoped-access requirement.

### Question 4 - D and E

Trust selects the intended workload; permission policies constrain its AWS session.

- **A:** permits unintended identities.
- **B:** removes the authorization boundary.
- **C:** replaces short-lived federation with dangerous credential distribution.

### Question 5 - B

Authentication identifies a caller; authorization decides whether that caller may access this order.

- **A:** ignores ownership/resource restrictions.
- **C:** app federation does not imply administrator access.
- **D:** decoding claims is not signature verification.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Federation](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers.html) | Workforce and application use cases |
| [User pools](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools.html) | Sign-in and application tokens |
| [Identity pools](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-identity.html) | Temporary AWS credentials |
| [OIDC providers](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_create_oidc.html) | Trust configuration |

### Optional paper exercise

Draw separate flows for employee AWS access, customer API sign-in, and GitHub Actions deployment. Label the provider, evidence/token, relying system, session, and final permission boundary. Do not configure providers or roles.

[Previous: Domain 1 final skill](../../domain-1/skill1.3/skill1.3.4.md) | [Next: Skill 2.1.2](skill2.1.2.md) | [All notes](../../README.md)

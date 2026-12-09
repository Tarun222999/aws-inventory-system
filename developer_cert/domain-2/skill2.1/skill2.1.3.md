# Skill 2.1.3 - Configure programmatic AWS access

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 2:** Security<br>
**Task 2.1:** Authentication and authorization for applications and AWS services.<br>
**Focus:** Configure the intended credentials, role, profile, and Region for CLI/SDK access.

Scope checked against the [official Domain 2 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain2.html) on December 9, 2026.

## 1. Study material

### A. Programmatic access is an application's credential path

The AWS CLI and SDKs call service APIs rather than requiring a person to operate the Console. Each process needs an intended identity, configuration, connectivity, and permissions.

| Runtime | Typical credential mechanism |
| --- | --- |
| Developer workstation | Approved federated/profile-based access |
| Lambda code | Lambda execution role |
| ECS application | ECS task role |
| EC2 application | Instance-profile role |
| External CI | Supported workload federation to a role |

Choose the mechanism for where the program runs. A successful browser login does not necessarily configure credentials for an unrelated terminal or container.

### B. Local CLI profiles and federation

IAM Identity Center supports CLI profiles associated with a sign-in session and selected account/permission access. Configuration and sign-in are separate from granting the identity its permissions.

Conceptual workflow, shown for recognition rather than execution in this lesson:

```text
configure approved SSO session/profile
sign in to that session
select intended profile and Region for API commands
check caller identity before any resource changes
```

Use clear profile names and the intended Region. Our learning workload Region is Mumbai, `ap-south-1`, unless a lesson explicitly selects another Region. A profile's name is a local label, not proof of the actual account or principal.

Source: [CLI Identity Center configuration](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html).

### C. Credential provider chains

The Node.js SDK v3 has a default credential provider chain. It can obtain credentials from supported sources without embedding a key pair in code. Resolution follows precedence; the first applicable source can differ from what the developer intended.

For example, stale environment credentials can cause a process to use an unexpected identity despite the intended local profile. Explicit credential values can also bypass normal role/provider resolution. Diagnose the effective source rather than printing secrets to investigate.

Source: [Node.js credential providers](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html).

Illustrative client construction:

```ts
import { S3Client } from "@aws-sdk/client-s3";

const s3 = new S3Client({ region: "ap-south-1" });
// Credentials are resolved through the process's configured provider chain.
// This fragment makes no service request.
```

Omitting a hardcoded credential field does not mean anonymous access. It can mean the SDK is using the configured runtime identity.

### D. Temporary credentials have three required parts

STS credentials include an access key ID, secret access key, and session token. Use all required values and respect expiration. Missing a session token is not repaired by correct IAM permissions on the role.

For long-running programs, use an appropriate provider that can obtain refreshed credentials. A one-time copy of temporary values into code/environment configuration is not automatically refreshable.

Source: [Temporary credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp.html).

Long-lived access keys, where explicitly required, need careful lifecycle management and protection. Do not use root credentials or copy development keys into runtime images merely because that is convenient.

### E. Verify the effective caller

`sts:GetCallerIdentity` returns details such as the account and calling ARN. This helps establish which credentials a process is actually using. It does not prove that the caller can read a bucket, invoke a model, or deploy infrastructure.

Source: [GetCallerIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html).

Keep identity metadata out of public examples when unnecessary, and never print the credential values themselves. Use the same process/profile/provider context as the failing operation; testing another terminal's identity may not diagnose a container.

### F. Runtime identity and deployment identity differ

**Project connection:** GitHub Actions uses a delivery role for its approved deployment operations. The running ECS application uses its task role for S3/SQS/secret calls. The ECS execution role supports platform activities such as configured image/log operations. These are not interchangeable.

Granting deployment permission does not mean the application can access every data resource. Likewise, application data access does not imply permission to alter its own IAM role.

OIDC federation can obtain a short-lived CI role session without storing long-lived AWS keys in repository secrets. Trust and role permissions must still be scoped and reviewed.

Reference: [AWS federation](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers.html).

### G. Troubleshoot the correct boundary

| Symptom | First useful investigation |
| --- | --- |
| No credentials found | Provider/profile/runtime identity configuration |
| Expired session/token | Renew sign-in or repair credential refresh |
| Wrong account/role | Effective credential source and precedence |
| AccessDenied | Actual principal plus action/resource/context and applicable policies |
| Resource not found in expected location | Account, Region, identifier, and operation-specific errors |
| Connection timeout | Endpoint, DNS, routes, security groups/endpoints |

Adding permissions cannot repair a missing network path, and adding NAT cannot renew expired credentials. Keep errors and safe request IDs rather than recording tokens.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A Lambda function must call S3 without embedded credentials. Which identity should its SDK normally use?

A. The function's execution role through supported credential resolution

B. A public root access key in source code

C. A browser cookie copied into the AWS secret key field

D. The bucket name as a password

### Question 2

A developer selects a profile but an SDK process uses unexpected credentials from its environment. Which explanation best fits?

A. Profile names always override every credential source

B. Region selection grants all permissions

C. Provider precedence/configuration can select another source; inspect the effective identity

D. Credentials do not affect the caller

### Question 3

Which TWO practices support temporary programmatic access? **Choose TWO.**

A. Omit every STS session token

B. Use the full returned credential set, including the session token

C. Commit temporary values to source control for renewal

D. Use a suitable refreshable provider for a long-running workload

E. Assume expiry never applies to SDKs

### Question 4

`GetCallerIdentity` reports the expected role. What has this established?

A. Every future AWS action is authorized

B. Every private network path works

C. Every resource exists in the selected Region

D. The call used credentials associated with that identity; service permissions still need separate evaluation

### Question 5

A deployed ECS application cannot access SQS, though the CI deployment role can. Which identity should be checked for the application's call?

A. Only the developer's browser login

B. The ECS task role and effective application credentials

C. Only the repository branch name

D. A root key substituted for every role

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - A

Lambda exposes its execution-role identity through the supported runtime mechanism.

- **B:** distributes excessive long-lived privilege.
- **C:** application cookies are not AWS signing credentials.
- **D:** a resource identifier is not an authentication secret.

### Question 2 - C

Credential chains have precedence and can select an unintended source.

- **A:** incorrectly makes the label an absolute override.
- **B:** addressing and permission are separate.
- **D:** the credential set establishes the calling identity.

### Question 3 - B and D

Use the complete temporary set and an appropriate renewal mechanism.

- **A:** loses a required session component.
- **C:** exposes secrets and does not provide safe renewal.
- **E:** SDKs cannot use expired credentials indefinitely.

### Question 4 - D

Identity verification is not a blanket authorization/network test.

- **A:** permissions differ by operation and context.
- **B:** another endpoint can have a different path.
- **C:** existence is a resource-specific check.

### Question 5 - B

The running application's identity differs from its deployment identity.

- **A:** browser credentials do not automatically apply to a container.
- **C:** a branch does not supply the runtime's service permission.
- **D:** privileged static substitution is not a scoped fix.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [CLI SSO configuration](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html) | Profiles and sign-in sessions |
| [Node credential chain](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html) | Effective source and precedence |
| [Temporary credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp.html) | Session token and expiry |
| [GetCallerIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html) | Safe identity diagnosis |

### Optional paper exercise

Map credential sources for your workstation, CI workflow, ECS API, and a report Lambda. For each, list the intended role, account/Region checks, refresh mechanism, and safe diagnostic evidence. Do not retrieve or print real credentials.

[Previous: Skill 2.1.2](skill2.1.2.md) | [Next: Skill 2.1.4](skill2.1.4.md) | [All notes](../../README.md)

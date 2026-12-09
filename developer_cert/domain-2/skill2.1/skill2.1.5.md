# Skill 2.1.5 - Make authenticated AWS service calls

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 2:** Security<br>
**Task 2.1:** Authentication and authorization for applications and AWS services.<br>
**Focus:** Use valid credentials and request signing, then distinguish authentication from authorization and application success.

Scope checked against the [official Domain 2 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain2.html) on December 9, 2026.

## 1. Study material

### A. Follow one request through its boundaries

```text
Application --> resolve credentials --> construct and sign AWS request
            --> service verifies identity --> policies authorize request
            --> operation executes --> application checks result
```

Configuring credentials, signing a request, obtaining permission, and completing business work are separate steps. A signature does not authorize every action, and a successful message submission does not mean the worker completed the order.

### B. What SigV4 does

AWS Signature Version 4 adds authentication information to supported AWS API requests. The signing process uses request details and credentials to derive a signature. AWS verifies it against the request it receives.

The signed details include a canonical representation of relevant method, path/query, headers, and payload information. Scope commonly includes date, Region, and service. The exact wire requirements depend on the API and supported signing mode.

The secret access key is not sent as a plain password in each request. The SDK or CLI can perform signing automatically. SigV4a supports some multi-Region scenarios; use a client that supports the operation rather than assuming every endpoint uses identical signing scope.

Source: [AWS request signing](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv.html).

For exam preparation, understand why signing and correct scope matter. Hand-calculating cryptographic signatures is not a useful replacement for understanding the application's identity and permissions.

### C. Let a supported SDK sign the actual request

With a configured runtime identity, an SDK constructs and signs its service operation using the resolved credentials. Temporary credentials include a session token; the supported provider carries the required components and can manage renewal according to its implementation.

```ts
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";

const client = new SQSClient({ region: "ap-south-1" });

// Illustrative function only; this lesson does not invoke it.
export async function submit(queueUrl: string, orderId: string) {
  const result = await client.send(new SendMessageCommand({
    QueueUrl: queueUrl,
    MessageBody: JSON.stringify({ orderId }),
  }));
  return result.MessageId;
}
```

The client still needs working credential resolution, a reachable endpoint, the intended queue, and applicable permission. No embedded key is needed when the process has an appropriate role/provider configuration.

References: [Node credential providers](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html), [SQS SendMessage](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_SendMessage.html).

### D. Why a signature may fail

Common causes include wrong/incomplete credentials, missing temporary-session context, an expired session, inappropriate Region/service scope, incorrect request canonicalization, clock problems, or changing signed request details after signing.

For example, a proxy that rewrites a signed header or path can invalidate the request. Encoding a path differently during signing and transmission can also cause disagreement.

Source: [SigV4 troubleshooting](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-troubleshooting.html).

Inspect the service's specific error code and safe request ID. Do not classify every 403 as the same problem: different services can use similar HTTP statuses for different authentication/authorization failures.

### E. TLS, signing, and permissions have different jobs

| Control | Main purpose |
| --- | --- |
| TLS/HTTPS | Protect the connection in transit and authenticate the server under the TLS trust model |
| Request signature | Authenticate the AWS request and bind signed request details |
| IAM/resource policies | Authorize the action/resource/context |
| Application rules | Authorize customer data access and enforce business behavior |

A request sent over HTTPS is not automatically IAM-authenticated. A signed request is not a substitute for transport security. A task role with `sqs:SendMessage` does not authorize every customer-facing operation the task can implement.

### F. Do not substitute application tokens for AWS credentials

A customer can send a bearer token to your API. The backend validates and authorizes that request, then uses its own approved workload credentials for an AWS call.

```text
Customer JWT --> your API's authentication/authorization
Your API role credentials --> signed SQS/S3/DynamoDB request
```

If direct client AWS access is intentionally required, use the appropriate supported federation/temporary-credential flow rather than placing a JWT in the secret-access-key field. AWS APIs that explicitly accept another token type have their own contract; do not generalize that to all service calls.

### G. Observe effective identity and result

Use the intended process context when checking identity. `GetCallerIdentity` can confirm the principal, but it is not proof of permission to the target operation.

Source: [Caller identity](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html).

For a failure, preserve operation, destination/Region, safe error code, and request ID. Keep credentials, Authorization headers, session tokens, and full signed URLs out of ordinary logs.

After authentication/authorization succeeds, inspect application results, pagination, or per-entry batch failures. The service operation can be accepted while later processing fails. Retry only according to the operation's error/idempotency contract.

**Project connection:** the ECS worker should sign calls with its task-role credentials. Private-subnet connectivity, AWS permissions, and repeated-message correctness are three independent requirements.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A Node application uses valid role credentials and a supported AWS SDK. How should it normally sign supported service requests?

A. Put the secret key in a public query parameter

B. Replace all IAM checks with HTTPS

C. Let the SDK apply the operation's supported signing behavior

D. Use the customer's password as a signature

### Question 2

A proxy changes a signed request header after the client signs the request. What can happen?

A. Signature verification can fail because the received request no longer matches what was signed

B. The caller automatically gains administrator access

C. The session expiry is extended

D. The response is guaranteed to be successful

### Question 3

Which TWO statements are correct? **Choose TWO.**

A. HTTPS alone grants IAM permission

B. Temporary AWS credentials require the relevant session-token context

C. A valid signature overrides every explicit deny

D. IAM authorization is separate from authentication/signing

E. Every JWT can be used directly as an AWS secret key

### Question 4

A request returns SignatureDoesNotMatch. Which investigation fits best?

A. Delete application data immediately

B. Increase retries forever without changing the request

C. Make the target resource public

D. Check credentials, signing scope, canonicalization, and changes to signed request details

### Question 5

A signed SQS SendMessage request succeeds. What does that prove about the order?

A. The worker definitely completed every business side effect

B. The submission succeeded; downstream processing still needs its own outcome evidence

C. The database and queue became one atomic transaction automatically

D. Duplicate delivery is impossible

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - C

Supported clients handle protocol/signing details with the configured identity.

- **A:** exposes the credential rather than using proper signing.
- **B:** transport protection does not authorize an operation.
- **D:** customer passwords are not AWS signing credentials.

### Question 2 - A

The signature binds relevant request details; subsequent mutation can break verification.

- **B:** mutation does not grant authority.
- **C:** credentials retain their actual lifetime.
- **D:** altered requests may be rejected.

### Question 3 - B and D

Provide valid session context and evaluate permissions independently of identity verification.

- **A:** encryption is not an IAM grant.
- **C:** signing does not override policy denies.
- **E:** JWTs and AWS secret keys are distinct credential types.

### Question 4 - D

These are relevant causes of a mismatched signature.

- **A:** destructive cleanup does not repair authentication.
- **B:** repeated identical bad signatures remain bad.
- **C:** removes controls instead of diagnosing the signed path.

### Question 5 - B

Message acceptance is one boundary, not final order completion.

- **A:** worker processing happens separately.
- **C:** request signing does not create a distributed transaction.
- **D:** consumers still need duplicate handling.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [SigV4](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv.html) | Signature purpose and supported clients |
| [Signing troubleshooting](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-troubleshooting.html) | Credential/scope/canonicalization failures |
| [Credential chain](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html) | Runtime identity resolution |
| [SendMessage](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_SendMessage.html) | Operation contract and submission result |

### Optional paper exercise

Trace a customer request through bearer-token validation, application authorization, role credential resolution, SigV4 signing, IAM evaluation, and SQS acceptance. Classify a failure at each boundary without making live API calls.

[Previous: Skill 2.1.4](skill2.1.4.md) | [Next: Skill 2.1.6](skill2.1.6.md) | [All notes](../../README.md)

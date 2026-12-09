# Skill 2.1.4 - Provide time-limited access with signed URLs

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 2:** Security<br>
**Task 2.1:** Authentication and authorization for applications and AWS services.<br>
**Focus:** S3 presigned access and CloudFront signed access without making private content public.

Scope checked against the [official Domain 2 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain2.html) on December 9, 2026.

## 1. Study material

### A. Delegate a narrow operation

A signed URL carries signature information allowing a recipient to make a defined request under configured validity conditions. It is useful when the recipient should upload/download a specific object without receiving the signer's AWS secret credentials.

For our product-image flow:

```text
Customer --> authenticated API --> authorize object/upload intent
Customer <-- short-lived upload URL
Customer --> S3 using that URL
```

The signing API must authorize who may request which key/action. Otherwise a caller could ask it to sign someone else's object or an unintended operation.

### B. S3 presigned URL scope

An S3 presigned URL is associated with a signed operation, object/resource, signature details, and expiration. The recipient does not need its own AWS credentials for that signed request. The request is evaluated using the signer's permissions and applicable policies.

A signer cannot create working access beyond its own authority simply by choosing a later expiry. A URL also cannot override an applicable explicit deny or an expired/revoked underlying credential context.

Presigned URLs can be reused before expiry; they are not automatically single-use. A presigned PUT to an existing key can replace its current content, subject to versioning and other applicable controls. Use deliberate, collision-resistant object keys and enforce ownership.

Reference: [Presigned object uploads](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html).

Source: [S3 presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html).

### C. Expiration has multiple limits

The URL's configured lifetime is only one bound. A URL signed with temporary credentials cannot remain valid beyond that credential session. Policies and supported signing limits can shorten access further.

Example: a URL requests a 20-minute validity window, but the signing session expires in 5 minutes. Do not promise 20 minutes of access. Generate URLs through a valid session and choose a short duration appropriate to the operation.

S3 checks expiry at request time. An already-started download can behave differently from a new/retried request after expiry; do not treat expiry as remote deletion or a guarantee that an existing transfer is forcibly interrupted at that instant.

Reference: [S3 URL expiration](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html).

### D. The request must match what was signed

A URL for one method/key does not authorize arbitrary methods or other objects. Changing signed request elements can invalidate the signature. When required headers or checksum-related fields are part of the signature/operation, the client must send compatible values.

For uploads, validate the intended content and size using the appropriate mechanism for your chosen API. Do not assume a presigned PUT inherently performs every business/content check. A presigned POST policy is a different mechanism that can constrain form uploads; choose based on the actual requirement.

CORS controls browser cross-origin behavior; it does not grant object authorization. A valid URL may still need correct CORS configuration for a browser flow, but opening CORS is not a replacement for signing/access control.

Reference: [S3 CORS](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cors.html).

### E. Treat URLs as sensitive bearer capabilities

Someone who obtains a usable URL can exercise the delegated request within its limits. Do not log full signed URLs, paste them into public issues, or embed long-lived signed links in publicly cached responses.

HTTPS protects transport. It does not prevent a recipient from sharing the URL. If the application needs strict one-time or per-user enforcement, implement an appropriate access design rather than assuming URL signing supplies those properties.

Store a stable object key in your database, not a short-lived URL as the only durable reference. Generate a fresh authorized link when access is needed.

### F. CloudFront signed URLs use a different signing setup

CloudFront signed URLs restrict viewer access through CloudFront. A trusted key-group/signer setup uses a private signing key in the application and a trusted public key for verification. Do not confuse that private key with an AWS secret access key used for S3 SigV4 presigning.

CloudFront supports canned/custom policy options, with conditions such as expiration and supported additional restrictions. The distribution's protected behavior and trusted-signing configuration must match the intended content path.

Source: [CloudFront signed URLs](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-signed-urls.html).

**Signed cookies** can fit access to multiple restricted files without rewriting every resource URL, such as related files in a private content area. They have their own scope/expiry and must be delivered/protected appropriately.

Source: [CloudFront signed cookies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-signed-cookies.html).

### G. Viewer access and origin access are separate

CloudFront viewer signatures control who may retrieve protected content through the distribution. Origin access control (OAC) and the S3 bucket policy control CloudFront's access to the private origin.

Protecting the viewer path is insufficient if someone can bypass CloudFront and read the bucket publicly. Conversely, OAC alone does not mean every viewer needs a signed URL; viewer restrictions must also be configured.

Source: [CloudFront access to S3 origins](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html).

### Quick revision

S3 presigning delegates a supported S3 operation using the signer's credentials. CloudFront signed access uses its trusted signing-key setup. Neither makes a link inherently single-use or a recipient permanently authorized. Keep objects private and scope both signing permission and link validity.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A customer should upload one product image to a private bucket without receiving AWS secret keys. Which design fits?

A. Give the customer AdministratorAccess

B. Make all objects publicly writable

C. Return the task role's secret access key

D. Authorize the upload intent and issue a scoped, short-lived S3 presigned URL

### Question 2

A URL requests 20 minutes of validity but the signing role session expires in 5 minutes. What should the application expect?

A. The URL always extends the session to 20 minutes

B. Access cannot outlast the signing credentials merely because a longer URL expiry was requested

C. Signing disables all bucket policies

D. The object is deleted when the session expires

### Question 3

Which TWO statements are correct? **Choose TWO.**

A. Presigned S3 URLs are automatically single-use

B. CORS is equivalent to object authorization

C. A usable URL can be reused/shared within its effective permissions and lifetime

D. CloudFront viewer signatures and S3 origin access control protect different boundaries

E. A signer can always exceed its own permissions

### Question 4

An application needs CloudFront access to multiple restricted files without changing each file URL. Which feature should it evaluate?

A. CloudFront signed cookies

B. An SQS receipt handle

C. A public writable bucket

D. A DynamoDB scan filter

### Question 5

A developer stores a short-lived signed URL as the only permanent image reference. What is a better design?

A. Print every URL in public logs

B. Assume the signature never expires

C. Store a stable object reference and generate fresh links after authorizing access

D. Give every customer the signing private key

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - D

The API authorizes a specific operation and delegates it without distributing secret credentials.

- **A:** grants far more authority than an upload requires.
- **B:** discards private scoped access.
- **C:** exposes the underlying signer identity's credentials.

### Question 2 - B

Underlying session validity constrains the delegated request.

- **A:** presigning cannot extend the STS session.
- **C:** applicable policies still matter.
- **D:** credential expiry affects access, not object lifecycle.

### Question 3 - C and D

Links act as reusable capabilities within their limits; viewer and origin authorization are separate.

- **A:** one-time use is not inherent.
- **B:** browser behavior controls do not grant storage permission.
- **E:** signing does not create authority beyond the signer.

### Question 4 - A

Signed cookies can cover a permitted set of private content while retaining existing URLs.

- **B:** a queue handle is unrelated to CDN access.
- **C:** removes restrictions rather than implementing them.
- **D:** a database filter is not viewer signing.

### Question 5 - C

The object identity is durable; the delegated access token is intentionally temporary.

- **A:** exposes usable capabilities.
- **B:** contradicts the expiry design.
- **D:** distributes signing authority to untrusted callers.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [S3 presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) | Scope, credentials, expiry, and reuse |
| [CloudFront signed URLs](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-signed-urls.html) | Viewer signing |
| [Signed cookies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-signed-cookies.html) | Multiple restricted files |
| [S3 origin restriction](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html) | Preventing origin bypass |

### Optional paper exercise

Draw an authorized product-image upload and a private report download. Mark signer, operation/key, expiry, temporary-session limit, safe stored reference, and any CDN origin boundary. Do not generate or share live signed links.

[Previous: Skill 2.1.3](skill2.1.3.md) | [Next: Skill 2.1.5](skill2.1.5.md) | [All notes](../../README.md)

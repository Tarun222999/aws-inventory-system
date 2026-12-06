# Skill 1.1.4 - Create, extend, and maintain APIs

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.1:** Develop code for applications that are hosted on AWS.<br>
**Official skill:** Create, extend, and maintain APIs (for example, configure response/request transformations, by enforcing validation rules).

Aligned with the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html), checked December 1, 2026.

## 1. Study material

### A. An API is a contract

An API defines how callers request work or data and how the application responds. For an HTTP API, the contract includes routes, methods, parameters, body structure, status codes, and error responses.

Example from an order application:

```http
POST /orders
Content-Type: application/json

{"productId":"p-123","quantity":2}
```

The caller needs to know which fields are required, which values are allowed, and whether the response means an order was created or merely accepted for processing.

| Request input | Example | Meaning |
| --- | --- | --- |
| Path parameter | `/orders/o-123` | Identifies a resource |
| Query parameter | `/orders?limit=20` | Controls a query, filter, or page |
| Header | `Authorization: Bearer ...` | Carries request metadata/credentials |
| Body | `{"quantity":2}` | Supplies structured operation data |

### B. Where API Gateway fits

Amazon API Gateway is a managed front door for APIs. A route can connect an HTTP method and path to a backend, such as a Lambda function.

```text
Client --> API Gateway route --> Lambda --> database
Client <-- HTTP response    <-- result
```

For example, `GET /products/{id}` can invoke a product-lookup Lambda. Several routes may also share one handler. The gateway routes and mediates requests; your application still owns business behavior.

In a Lambda proxy integration, the function receives an event representing the request. The configured payload format controls the event and response shape. Use the format documented for that API instead of assuming all gateway events are identical.

Source: [API Gateway Lambda proxy integrations](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-develop-integrations-lambda.html).

### C. Validate structure and business meaning at the right layer

**Structural validation** asks whether a request has the expected shape. Example: `quantity` must be an integer of at least 1.

**Business validation** asks whether the operation is allowed now. Example: enough inventory must exist, and the customer must be allowed to buy the product. A gateway schema cannot establish current inventory availability or transactional correctness.

For API Gateway **REST APIs**, request validators can check required path/query/header parameters for presence and nonblank values. These parameter checks do not validate their types or formats. A configured body model can validate against its supported JSON Schema rules. Validation depends on the matching content type/model; do not assume any JSON-looking body is automatically validated. Invalid requests can be rejected with 400 before invoking the backend.

Source: [REST API request validation](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-method-request-validation.html).

**Important product distinction:** API Gateway REST APIs and HTTP APIs have different feature sets. REST APIs provide built-in request validation; HTTP APIs do not provide that same validator/model feature. An HTTP API application can validate in its backend. Both products can expose RESTful interfaces; their product names do not determine whether your design is RESTful.

Source: [REST APIs versus HTTP APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html).

### D. Request transformations adapt external input to backend input

A transformation changes a request's representation before integration processing.

Illustrative contract adaptation:

```text
Public body:  {"productId":"p-123","quantity":2}
Backend body: {"sku":"p-123","units":2}
```

This can keep a public API stable while adapting to a backend's field names. It is different from validation: renaming a field does not prove the quantity is allowed.

For REST API integrations that support mapping templates, templates written in Velocity Template Language (VTL) can transform request and response payloads. They are selected using content-type configuration. Lambda proxy integrations generally pass the gateway event to the handler rather than using the same custom-integration payload-mapping approach.

Source: [REST API mapping templates](https://docs.aws.amazon.com/apigateway/latest/developerguide/models-mappings.html).

For HTTP APIs, parameter mapping can modify supported headers, query parameters, and paths on requests, and supported response parameters/status codes. It is not a general replacement for REST API VTL body transformation. For complex body reshaping, use a suitable integration feature or application code. Some headers are reserved and cannot be arbitrarily rewritten.

Source: [HTTP API parameter mapping](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-parameter-mapping.html).

### E. Response transformations and useful error contracts

Suppose an internal service returns database diagnostics. The public API should return an intentional client-facing error instead of leaking connection details or secrets. Map known outcomes consistently; retain safe diagnostic context in internal logs.

Illustrative response policy:

| Outcome | Typical HTTP status |
| --- | --- |
| Resource returned successfully | 200 |
| Resource created | 201 |
| Work accepted for later processing | 202 |
| Malformed or invalid request | 400 |
| Authentication required/invalid | 401 |
| Caller lacks authorization | 403 |
| Resource absent | 404 |
| Conflict with current state | 409 |
| Request throttled | 429 |
| Unexpected server failure | 500 |

These are application contract choices, not universal mappings of every AWS error. A missing object and an inaccessible object may deliberately have similar external responses to avoid exposing information.

Do not turn failed work into HTTP 200 simply to hide errors. A consistent body might contain an application error code and a request ID, without implementation details.

**Project connection:** our API currently runs on ECS behind an ALB. Its route handlers already implement an API contract. API Gateway/Lambda would be another hosting/integration choice; it would not eliminate validation or business rules.

### F. Maintain APIs without surprising clients

- Prefer compatible additions over silently removing or renaming required fields.
- Treat changes to meaning, required inputs, and error/status behavior as contract changes.
- Use a deliberate versioning/migration approach when compatibility cannot be preserved.
- Validate both accepted and rejected examples, plus transformation and error paths.
- Separate authentication, authorization, request validation, and business validation: each answers a different question.

For example, adding an optional `deliveryNote` may preserve older clients; suddenly requiring it breaks them. A `/v2` path can distinguish a new contract, but a different stage name alone does not guarantee compatibility.

## 2. Five practice questions

Original exam-style scenarios. Choose one answer unless stated otherwise.

### Question 1

A REST API must reject bodies missing a required `productId` before invoking Lambda. Which approach best fits?

A. Increase Lambda memory

B. Configure a matching request-body model and enable the REST API request validator

C. Add an SQS queue without validation

D. Return HTTP 200 for every request

### Question 2

A gateway validator accepts an order body with a positive quantity. Inventory can change concurrently. Which check must still happen in application/database logic?

A. Whether the request has a JSON content type only

B. Whether the route has a name

C. Whether inventory can be reserved safely for that order

D. Whether a VTL template exists, regardless of business rules

### Question 3

A REST API custom integration needs to rename fields in its JSON request body for an unchanged backend. Which feature is designed for that transformation?

A. A VTL mapping template in a supported integration configuration

B. A required-header presence check

C. An IAM allow statement that rewrites JSON

D. Increasing the integration timeout

### Question 4

A developer migrates a REST API to an HTTP API and assumes the same built-in request validator/model feature is available. What is the appropriate correction?

A. HTTP APIs cannot integrate with Lambda

B. A route automatically enforces every business rule

C. HTTP APIs and REST APIs have identical validation features

D. Check product capabilities; validate in the backend or retain REST API when that gateway feature is required

### Question 5

An internal API changes its response format. Public clients must retain the existing contract. Which TWO practices best support that goal? **Choose TWO.**

A. Expose the backend's raw errors, including credentials

B. Use a supported mapping or application adapter to preserve the public representation

C. Test response and error contracts against existing client expectations

D. Rename public fields without telling clients

E. Report every internal failure as a successful operation

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - B

The body model defines required fields, and the configured REST API validator can reject invalid input before the integration runs. Ensure the applicable content type selects that model.

- **A:** memory does not validate inputs at the gateway.
- **C:** buffering does not establish a request schema.
- **D:** reports success without enforcing the requirement.

### Question 2 - C

Schema validity does not prove stock is available. Application/database logic must enforce business constraints atomically where needed.

- **A:** content type does not establish inventory state.
- **B:** naming is unrelated to safe stock reservation.
- **D:** transformation does not enforce concurrent business correctness.

### Question 3 - A

Supported REST API mapping templates can transform payloads into the backend representation.

- **B:** presence checks validate a parameter, not body-field transformation.
- **C:** IAM controls permissions, not JSON field mappings.
- **D:** waiting longer does not alter the payload.

### Question 4 - D

The products have different capabilities. Built-in REST API request validation should not be assumed for HTTP APIs.

- **A:** HTTP APIs support Lambda integrations.
- **B:** routing does not replace business validation.
- **C:** incorrectly treats the feature sets as identical.

### Question 5 - B and C

An adapter can preserve the public contract, and tests check the behavior clients actually rely on.

- **A:** leaks sensitive internal details.
- **D:** creates an incompatible contract change.
- **E:** hides failures by falsifying business outcomes.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Lambda proxy integration](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-develop-integrations-lambda.html) | Request events and response formats |
| [REST API validation](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-method-request-validation.html) | Parameter presence versus body schema |
| [REST versus HTTP APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html) | Product-specific features |
| [REST mapping templates](https://docs.aws.amazon.com/apigateway/latest/developerguide/models-mappings.html) | Payload adaptation |
| [HTTP parameter mapping](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-parameter-mapping.html) | Supported parameter/status transformations |

### Optional local exercise

Write accepted and rejected examples for `POST /orders`. Decide which checks belong in a schema and which need business/database state. Then sketch an adapter from public `quantity` to internal `units`, and show a safe error response for insufficient stock. Use paper or local mock handlers; no AWS deployment is required.

[Previous: Skill 1.1.3](skill1.1.3.md) | [Next: Skill 1.1.5](skill1.1.5.md) | [All notes](../../README.md)

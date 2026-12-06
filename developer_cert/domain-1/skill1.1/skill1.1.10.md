# Skill 1.1.10 - Integrate managed AWS AI services

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.1:** Develop code for applications that are hosted on AWS.<br>
**Focus:** Integrate managed AWS AI services into application code.

Scope checked against the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) on December 2, 2026. This is the final skill in Task 1.1. The next task begins at Skill 1.2.1.

## 1. Study material

### A. Runtime integration: your application calls an AI service

A managed AI service provides capabilities through an API instead of requiring your team to operate the underlying model-serving infrastructure.

For example, our order platform could draft a product description for a staff member:

```text
Staff request --> authenticated application --> managed AI API
Staff preview <-- validated draft          <-- model output
```

The application still owns caller authorization, input selection, error handling, output validation, and the final business action. Managed infrastructure does not make generated text automatically correct or safe.

This differs from an IDE assistant generating the application's source code in [Skill 1.1.9](skill1.1.9.md).

### B. Amazon Bedrock and inference

Amazon Bedrock exposes managed foundation-model inference. **Inference** means generating output from supplied input. The SDK connects your application to the runtime API using an authorized identity and a supported Region/model configuration.

Distinguish administrative/configuration operations from runtime inference operations. A successful call to list a resource does not establish permission to invoke a model.

For supported models, the **Converse** interface provides a consistent message-based request/response structure. **InvokeModel** uses the model's supported request-body format; payload contracts can differ. Verify the chosen API and model support rather than sending arbitrary JSON to any endpoint.

Source: [Bedrock inference](https://docs.aws.amazon.com/bedrock/latest/userguide/inference.html).

### C. Understand the application boundary

Illustrative SDK-shaped pseudocode for a supported Converse integration; not a command to execute:

```text
client = BedrockRuntimeClient(region = approvedRegion)
result = client.send(ConverseCommand(
    modelId = approvedModelOrProfile,
    messages = [{role: "user", content: [{text: sanitizedInput}]}],
    inferenceConfig = {maxTokens: applicationOutputLimit}
))
inspect result output blocks, stop reason, and usage
validate the proposed draft before returning or saving it
```

Keep model/profile identifiers and configuration in approved application settings. Do not embed access keys. A Lambda function uses its execution identity; an ECS application uses its task identity.

The response is structured: do not assume every content block is plain text or that completion always means a fully formed answer. Handle relevant block types and stop conditions according to your configured feature set.

Source: [Converse API](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html).

### D. Normal response versus streaming response

A normal inference call returns a completed response. A streaming API, such as ConverseStream where supported, delivers output events incrementally.

Streaming can improve perceived latency, but the application must handle partial output, interruptions, cancellation, and the final completion state. Do not mark a job fully successful merely because the first text chunk arrived.

An HTTP streaming response is different from a retained Kinesis event stream. Here the stream carries incremental model output during an inference interaction; it does not automatically provide durable replay or independent consumer checkpoints.

Reference: [Converse inference and streaming](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html).

### E. Build a reliable application wrapper

| Condition | Application response |
| --- | --- |
| Invalid input | Reject before inference when possible |
| Unauthorized caller | Deny the application action |
| Throttling/transient error | Use bounded retry/backoff where appropriate |
| Timeout or interrupted stream | Preserve an accurate failed/incomplete state |
| Unexpected output shape | Validate, reject, or use an approved safe fallback |
| Optional drafting unavailable | Let staff continue an allowed manual flow |

Model output can vary. Retrying may produce a different draft and additional billed work. Keep retries and user cancellation within a deliberate latency/cost budget. Never interpret a transport success as proof of factual accuracy.

Record safe operational metadata such as latency, status, usage, and correlation identifiers. Raw prompts and outputs may contain sensitive data; do not log them automatically just because they are useful for debugging.

### F. Apply security at the integration boundary

Use the smallest required service permissions. Treat user input and generated output as untrusted data. A returned string containing SQL, HTML, or an instruction is not permission to execute it.

If an application permits model-directed tool use, application code must authorize each proposed action. Validate arguments and enforce the caller's resource scope. An AI agent must not obtain unrestricted order/refund/database access merely because it can suggest a tool call.

Apply approved filtering and data-handling controls. Those controls complement normal authorization and validation; they do not replace them. Detailed AI security is covered in Domain 2, Task 2.3.

Source: [Bedrock shared responsibility and security](https://docs.aws.amazon.com/bedrock/latest/userguide/security.html).

### G. Networking and managed agents

A private application needs an appropriate path to the AI runtime endpoint. Bedrock supports interface VPC endpoints through AWS PrivateLink for relevant APIs. Endpoint policies, security groups, DNS, and IAM permissions are separate parts of that path.

Source: [Bedrock private endpoints](https://docs.aws.amazon.com/bedrock/latest/userguide/vpc-interface-endpoints.html).

Managed agent capabilities, including in-scope Bedrock/AgentCore services, can support applications that coordinate model and tool interactions. For this introductory skill, distinguish a model response from an application action, and an inference API from agent runtime/session concerns. Do not infer that every integration needs an agent.

The exam guide places model selection, prompt engineering, and RAG architecture design outside the target candidate's required job tasks. Focus here on implementing the approved integration rather than designing an entire AI platform.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

Staff need an optional AI-generated product-description draft. Which flow best fits?

A. Give every browser a long-lived root key

B. Automatically publish every generated draft without validation

C. Call the approved managed AI API through an authorized backend and return a validated draft for review

D. Replace all application authorization with model instructions

### Question 2

A team wants a consistent message-oriented inference interface across supported Bedrock models. Which interface should it evaluate?

A. Converse, after checking support and the configured request/response contract

B. An SQS visibility timeout

C. A Terraform destroy plan

D. An ALB target-group health check

### Question 3

The first output chunk arrives from a streaming inference call, but the connection then fails. Which statement is most accurate?

A. The entire business operation definitely completed

B. Streaming creates a durable Kinesis replay log automatically

C. The model cannot have incurred any work

D. The application has partial output and must handle incomplete delivery honestly

### Question 4

A generated response proposes calling a refund tool. Which TWO controls belong in application code? **Choose TWO.**

A. Trust the suggestion as authorization

B. Verify the caller is permitted to perform the refund

C. Validate tool arguments and enforce the caller's resource scope

D. Execute arbitrary returned shell commands

E. Log payment secrets to improve future output

### Question 5

An ECS application has inference permissions but cannot reach the approved Bedrock endpoint from its private network. What should be checked?

A. Whether an IDE assistant generated the code

B. Endpoint/routing, DNS, security-group and applicable endpoint-policy configuration, plus the intended Region

C. Whether removing every timeout creates connectivity

D. Whether the model output is formatted as Markdown

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - C

The backend owns access and integration behavior, and the output remains a draft requiring the intended validation/review.

- **A:** exposes excessive long-lived credentials.
- **B:** assumes generated content is automatically correct.
- **D:** instructions are not an authorization system.

### Question 2 - A

Converse offers a message-oriented interface for supported models. Compatibility must still be checked.

- **B:** controls message-processing visibility, not inference payloads.
- **C:** concerns infrastructure deletion.
- **D:** checks backend health, not model conversation calls.

### Question 3 - D

Partial delivery is not complete delivery. The application must define failure, retry, and user-visible behavior.

- **A:** assumes completion without evidence.
- **B:** confuses output streaming with retained event streaming.
- **C:** output already indicates work took place; billing cannot be inferred as zero.

### Question 4 - B and C

Tool execution must enforce normal permissions and validate arguments independently of the model.

- **A:** confuses a suggestion with authority.
- **D:** permits uncontrolled execution.
- **E:** exposes sensitive data.

### Question 5 - B

IAM permission does not establish a network path. Verify addressing and connectivity separately.

- **A:** the code's author does not determine network reachability.
- **C:** infinite waiting does not repair missing connectivity.
- **D:** output formatting is irrelevant before the endpoint can be reached.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Inference requests](https://docs.aws.amazon.com/bedrock/latest/userguide/inference.html) | Runtime APIs and invocation permissions |
| [Converse API](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html) | Request/response and streaming |
| [Bedrock security](https://docs.aws.amazon.com/bedrock/latest/userguide/security.html) | Application responsibilities |
| [Private endpoints](https://docs.aws.amazon.com/bedrock/latest/userguide/vpc-interface-endpoints.html) | Network access and endpoint policy |

### Optional paper exercise

Sketch a staff-only draft-description endpoint using a fake model response. Define authorization, allowed input, response validation, timeout behavior, safe logs, and a manual fallback. Do not invoke a real model or create paid resources.

[Previous: Skill 1.1.9](skill1.1.9.md) | [Next: Skill 1.2.1](../skill1.2/skill1.2.1.md) | [All notes](../../README.md)

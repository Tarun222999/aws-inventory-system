# Skill 1.2.1 - Give Lambda access to private VPC resources

**Exam:** AWS Certified Developer - Associate (DVA-C03)<br>
**Domain 1:** Development with AWS Services<br>
**Task 1.2:** Develop code for AWS Lambda.<br>
**Focus:** Grant Lambda functions access to private resources in VPCs.

Scope checked against the [official Domain 1 guide](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03-domain1.html) on December 2, 2026. This is the first of four skills in Task 1.2 and the eleventh skill overall in Domain 1.

## 1. Study material

### A. Why connect a Lambda function to a VPC?

A function may need to query private RDS, access a private cache, or call an internal service. These endpoints are not made publicly reachable just because the function has IAM permission.

You configure the function with a VPC, selected subnets, and security groups. Lambda manages the network connectivity using Hyperplane network interfaces. This is not provisioning an EC2 instance to run the handler.

Without your own VPC configuration, Lambda runs in a Lambda-managed network. Configuring VPC access gives the function connectivity into the selected network; the Lambda service still manages execution.

```text
Lambda --> VPC network connectivity --> private RDS endpoint
                subnets + security groups
```

Select appropriate subnets with enough available IP space and a supported route to the resource. A function need not occupy the database's exact subnet. Use appropriate availability-zone coverage for the workload.

Source: [Lambda VPC configuration](https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc.html).

### B. Keep three access questions separate

| Layer | Question | Example |
| --- | --- | --- |
| Network | Can packets reach the endpoint and return? | Routes, security groups, NACLs, DNS |
| AWS authorization | May the principal call an AWS API? | Read the required Secrets Manager secret |
| Application authentication/authorization | May this user/session perform the operation? | Database login and SQL privileges |

A database socket timeout usually suggests a different investigation from a database authentication rejection. `AccessDenied` fetching a secret suggests another boundary again. Use the error evidence rather than widening every permission.

**Project connection:** our API uses an ECS task role; Lambda application code uses a Lambda execution role. If a report function reads RDS credentials from Secrets Manager, that execution role needs the appropriate secret access independently of database networking.

### C. Permit the intended database traffic

Illustrative private PostgreSQL path:

```text
Lambda SG -- allowed outbound TCP 5432 --> Database SG
Database SG -- allowed inbound TCP 5432 from Lambda SG
```

Reference the Lambda security group as a permitted source when the networking arrangement supports security-group references. Avoid broad public ingress merely to make a private connection work.

Security groups are stateful: allowed connection response traffic does not require a separate mirrored response rule. Custom network ACLs are stateless and may need both directions, including relevant return ports. Route tables, DNS resolution, and destination listener configuration must also be correct.

Source: [VPC security-group rules](https://docs.aws.amazon.com/vpc/latest/userguide/security-group-rules.html).

Do not assume the same security group automatically permits members to communicate. Rules still need to allow the relevant flow.

### D. Understand the execution role's network-interface permissions

Lambda requires permissions to create/manage the network interfaces used for VPC connectivity. The AWS-managed `AWSLambdaVPCAccessExecutionRole` policy is one documented way to provide the necessary execution-role permissions.

That policy does not automatically grant application access to every database, secret, or queue. A role that can manage connectivity still needs the appropriate service permissions for its actual work. The identity configuring the function also needs the relevant configuration permissions; that is a separate actor from the function at runtime.

Reference: [Lambda VPC permission requirements](https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc.html).

### E. Public subnet does not give Lambda a public IPv4 address

A common exam trap is attaching a function to a public subnet and assuming the subnet's internet-gateway route grants internet access. VPC-connected Lambda interfaces do not receive a public IPv4 address that makes this work.

For a conventional IPv4 outbound internet path:

```text
Lambda private subnet --> NAT Gateway in public subnet --> IGW --> internet
```

The private-subnet route targets NAT; the public subnet has the internet-gateway route. Security rules and other network controls must permit traffic. NAT provides outbound translation; it does not grant IAM access or turn the function into an internet-facing HTTP server.

Dual-stack IPv6 designs have different requirements. Do not apply the IPv4 NAT example as the only possible design.

Source: [Internet access for VPC-connected Lambda](https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc-internet.html).

### F. Reach AWS services through an appropriate endpoint path

Private code often needs service APIs as well as a database. Options depend on the service and network design: a supported VPC endpoint can provide a private path, or a reviewed outbound internet design can reach public endpoints.

For an interface endpoint, check subnet placement, its security group, private DNS, endpoint policy, and the application's IAM policy. An endpoint policy does not by itself grant identity permissions. For example, Bedrock has documented interface-endpoint support for relevant APIs.

Source: [Example: Bedrock VPC endpoints](https://docs.aws.amazon.com/bedrock/latest/userguide/vpc-interface-endpoints.html).

A function does not need attachment to your VPC solely because it calls a public AWS service API such as S3. Add VPC connectivity when private-resource access or an explicit network policy requires it.

### G. Private database connections still have capacity limits

Direct Lambda-to-RDS connections can suit a bounded workload. At high concurrency, many execution environments can create more connections than the database supports. Reuse suitable connections carefully and bound application concurrency/connection usage.

RDS Proxy can pool and manage database connections for suitable workloads. It is an optional separately billed service, not a prerequisite for every private connection and not a replacement for authentication or security groups.

Source: [Lambda with RDS](https://docs.aws.amazon.com/lambda/latest/dg/services-rds.html).

### H. Troubleshoot by boundary

| Symptom | First useful checks |
| --- | --- |
| Database endpoint does not resolve | DNS configuration and correct endpoint |
| TCP connection times out | Routes, security groups, NACLs, listener/state |
| Database rejects credentials | Secret/configuration, database user and privileges |
| Secret fetch returns AccessDenied | Effective execution role and applicable policy controls |
| Public API call times out after adding VPC config | NAT/endpoint path, DNS, security rules |
| Errors rise with concurrency | Connection limits, pool behavior, downstream capacity |

Adding NAT, an interface endpoint, or RDS Proxy can introduce cost. This lesson is conceptual; no such resource is created or required for the paper exercise.

## 2. Five practice questions

Original practice scenarios. Choose one answer unless stated otherwise.

### Question 1

A Lambda must query private RDS PostgreSQL. Which TWO actions are relevant? **Choose TWO.**

A. Make the database publicly accessible to all addresses

B. Configure appropriate VPC/subnet/security-group access for the function

C. Assume the execution role alone creates a network path

D. Allow the intended Lambda-to-database TCP 5432 traffic and provide valid database authentication

E. Treat an S3 object key as the database password

### Question 2

A VPC-connected function is attached to a public subnet with an internet-gateway route but cannot call a public IPv4 API. What explains the likely misunderstanding?

A. Lambda does not gain a public IPv4 address just by using that subnet; configure an appropriate outbound path

B. Every public subnet always gives Lambda an Elastic IP automatically

C. IAM Allow creates internet connectivity

D. Increasing JSON payload size creates a route

### Question 3

A function can connect to RDS but receives AccessDenied when reading its secret. Which response best fits the evidence?

A. Open the database port to the entire internet

B. Remove all database authentication

C. Inspect the effective Lambda execution role and the relevant secret-access policy controls

D. Put the function in the exact same subnet as RDS and ignore permissions

### Question 4

A function has the documented VPC network-interface permissions. Which statement is correct?

A. It automatically has SQL privileges in every database

B. It can read all secrets in every account

C. It never needs security-group rules

D. Network-interface permissions support connectivity setup; service and database access still need their own controls

### Question 5

Private Lambda database queries succeed at low traffic but fail as concurrency rises because RDS connection capacity is exhausted. Which approach is appropriate?

A. Remove all request timeouts and create connections forever

B. Review connection reuse and concurrency limits, and consider RDS Proxy where suitable

C. Disable encryption to guarantee unlimited connections

D. Replace the database identifier with the function name

## 3. Answers and explanations

<details>
<summary>Open after answering all five questions</summary>

### Question 1 - B and D

Private access needs a reachable, permitted network path plus correct database authentication/authorization.

- **A:** unnecessarily exposes a private resource.
- **C:** confuses policy permissions with routing/connectivity.
- **E:** unrelated identifiers are not credentials.

### Question 2 - A

A public subnet does not assign Lambda the public IPv4 address needed for that direct internet path. Use the appropriate NAT or other supported design.

- **B:** no automatic Elastic IP is assigned this way.
- **C:** IAM authorizes operations; it does not configure routes.
- **D:** serialization size is unrelated to reachability.

### Question 3 - C

The error identifies an AWS authorization boundary for the secret operation. Database connectivity can already be working.

- **A:** broad database ingress does not repair Secrets Manager permission.
- **B:** removes security without addressing the denied API call.
- **D:** exact subnet co-location does not grant secret access.

### Question 4 - D

Each layer has its own responsibility. Interface management does not imply unrestricted business-resource access.

- **A:** SQL privileges are separate.
- **B:** secret access needs appropriate permission.
- **C:** security groups still control network flows.

### Question 5 - B

Connection demand must fit database capacity. Pooling/proxy options and bounded concurrency can address the bottleneck.

- **A:** increases resource exhaustion.
- **C:** encryption is not the cause of the stated connection limit.
- **D:** changing identifiers does not increase capacity.

</details>

## 4. Extended learning

| Official resource | Focus |
| --- | --- |
| [Lambda VPC access](https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc.html) | Subnets, interfaces, execution-role requirements |
| [VPC-connected internet access](https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc-internet.html) | Public-subnet trap and outbound connectivity |
| [Security-group rules](https://docs.aws.amazon.com/vpc/latest/userguide/security-group-rules.html) | Stateful traffic and source references |
| [Lambda and RDS](https://docs.aws.amazon.com/lambda/latest/dg/services-rds.html) | Direct connections and RDS Proxy |
| [Interface endpoint example](https://docs.aws.amazon.com/bedrock/latest/userguide/vpc-interface-endpoints.html) | DNS, endpoint policies, and private service access |

### Optional paper exercise

Draw a report Lambda querying our private PostgreSQL database and reading a secret. Label the execution role, Lambda SG, database SG, DNS names, and separate network paths. Explain why a DB security-group fix cannot repair secret AccessDenied, and why public-subnet placement alone does not provide Lambda IPv4 internet access. No resources need to be created.

[Previous: Skill 1.1.10](../skill1.1/skill1.1.10.md) | [Next: Skill 1.2.2](skill1.2.2.md) | [All notes](../../README.md)

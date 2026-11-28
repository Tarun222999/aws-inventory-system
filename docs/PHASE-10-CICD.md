# Phase 10 — CI/CD and production readiness

## Demo failure cleanup and repair — 2026-11-28

Failed demo 46165557352 created an ALB and runtime resources but RDS creation
was denied for the existing parameter group. Automatic cleanup rejected three
unknown destroy-time variable checks. Administrator removed the disposable ALB,
target group and four runtime log groups. Learner applied an independently
reviewed saved destroy plan deleting only the temporary API DNS record; runtime
Terraform state is empty. AWS read checks show no RDS/ALB/target group/runtime
logs/project ENIs, zero ECS services/tasks, no matching RDS snapshots/backups,
and disabled deployed CloudFront. A separate DNS API verification remains open;
overall retained-resource cleanup remains PARTIAL.

IAM repair applied: exact preexisting parameter group, subnet group and default
option group ARNs added to rds:CreateDBInstance permissions in Mumbai. Live
policy inspection confirms the statement. AWS policy simulator returned a
generic implicit-deny resource type template, so real RDS creation remains an
untested integration; do not assume the repair is proven by simulation.

Cleanup guard now accepts unknown status only for the three known Terraform
destroy-time variable checks (app_image_digest, operations_email and
service_desired_count), while failures and other unknown checks remain rejected.
47 local cleanup tests passed. These code changes must be reviewed/merged and
CI passed before deployment; no automatic retry or deployment was performed.

## Plan-only run blocked by platform lock checksums — 2026-11-28

Main plan-only run 46163824969 passed request validation, scoped OIDC sign-in,
ECR digest/tag verification and runtime backend/provider initialization. Plan
generation failed before resource changes: Linux cached AWS 6.67.0 and Cloudflare
5.28.1 packages did not match the unpacked package checksums in the committed
Windows-generated lock file. Init warned that readonly mode could not update
the lock. Deploy job was skipped; no apply, migrations or runtime start occurred.

Regenerate runtime provider lock entries with Terraform providers lock for
linux_amd64 and windows_amd64 against signed origin registry packages, preserving
selected versions and checksum enforcement. Keep -lockfile=readonly in delivery.
Add a Linux CI init/validate job with -backend=false and no AWS credentials,
and require it before production builds. This checks the previously missing
cross-platform path without reading or modifying AWS state or resources.
After merge, dispatch a new main plan-only run so it uses the repaired commit;
retrying the old run would keep its old commit/lock file. Frontend plan approval
and live cost/time/disposable-data approval remain separate and unapplied.

## Frontend plan independently reviewed / input guard correction — 2026-11-28

Learner generated frontend-enable-20261128T155326163Z.tfplan. Initial guard
rejected a CLI input represented as string "true" even though the evaluated
CloudFront enabled attribute is boolean true. Fixed frontend/bootstrap/activation
input matching to accept exact typed values or their canonical CLI scalar strings;
evaluated resource/state values remain strictly typed. Wrong values, truthiness,
whitespace, coercion of account strings and different capacity remain rejected.

The plan additionally reports informational drift only in the exact origin
certificate's renewal_eligibility, ELIGIBLE to INELIGIBLE. ARN/domain remain
unchanged and status remains ISSUED. Certificate action is no-op. Added a narrow
metadata exception for only that field on this exact issued certificate, requiring
unchanged other fields and no planned certificate update; all other drift stays
blocked. Reviewed against AWS CertificateDetail metadata semantics.

Decoded the existing binary plan privately with aws-learning, confirmed its JSON
matches the helper's saved JSON exactly, and independently validated one update:
aws_cloudfront_distribution.frontend.enabled false to true, with no other
managed changes. Binary SHA256:
b8fc4ecafff20c2ab23ab2b1cade065729661e5589427ef368abc7c7fa921c0c.
All 290 protection tests passed, including CLI scalar representations, typed
resource boundaries and certificate metadata exception negatives. No apply,
workflow dispatch or resource mutation occurred. This is plan verification, not
live launch authorization. Merge the guard fixes before using runtime Actions;
refresh plan/cost/inventory checks and confirm a bounded demo/cleanup window
before applying anything. Keep all raw plan/state JSON private.

## Supervised frontend video-demo preparation — 2026-11-28

Repeated malformed-input retry: confirmed current/legacy Cloudflare token
formats and added explicit -TokenFromClipboard input as a terminal-paste
workaround. It waits for the user to copy the secret after launching the command,
reads it only in the user's opted-in process and never prints its contents.
Format errors expose only character-category counts. No real clipboard/token
is read by agent-side tests and no authentication/resource mutation is attempted
during authoring. The actual cause remains unconfirmed until private input is
accepted; do not assume that a new token is required.

Plan retry note: learner's first plan failed with an invalid Cloudflare
Authorization header value after successful provider initialization. Helper
now trims surrounding token whitespace, rejects embedded/control/non-ASCII
characters and pasted header/command text, then verifies DNS read access before
Terraform starts. Ten isolated PowerShell checks passed with mocked AWS, HTTP
and Terraform commands, including hidden input, normalization, malformed input,
denied access, sanitized errors and environment restoration. No real token was
read or printed by the tests; no account API or apply was executed by them.

Validation: 262 deployment-protection tests passed (23 frontend toggle tests),
targeted lint/format and CI Actionlint passed, data-root Terraform validation
passed, and the PowerShell plan helper passed parse-only syntax validation.
The helper itself has not run a real plan because the local Cloudflare token
is unavailable; no live provider-plan compatibility claim is made.

Learner agreed to prepare the frontend build and enable/disable plans for a
supervised video release after PR #4 merged as f6501101c6dd5914bf5aa66806665e9a9d494282.
The current frontend and root dependency files have no tracked differences from
the tested backend source fe49fea45ab98648c8e75cf40f7be1602f1accbb. Built production
frontend with VITE_API_BASE_URL=/api and staged three files/216,737 bytes under
.artifacts/video-frontend/f6501101c6dd/site with SHA256SUMS and release metadata.
The build source commit and backend source commit are distinct and recorded;
source equivalence is not a claim that both came from the same CI artifact.

Downloaded the three existing private S3 frontend objects read-only and compared
their SHA256 values with this build: JS, CSS and index.html all match exactly.
No frontend upload, overwrite, backup or deletion is needed for this demo while
these hashes remain valid. No object was changed. Standard existing S3 read
request costs apply; no new storage was created in AWS.

Added data-root frontend_enabled boolean, default false, and connected it to
the existing distribution. No Terraform ownership/state migration or new IAM
access was introduced. validate-frontend-toggle.mjs allows only this distribution's
enabled flag to change, rejects other managed changes/drift/imports/replacements,
and permits only selected read-only CloudFront summaries to become unknown.
The installed provider schema was inspected; origin/security/cache configuration
must remain identical. Data-root validation passes. Guard tests cover retained
buckets/queues, account/Region, WAF/TLS/origins, unknown values and no-op disable.

No actual enable/disable Terraform plan or apply was performed. Local planning
requires a Cloudflare read token not available in this process; the GitHub secret
cannot be retrieved as plaintext. Use the secure plan-only PowerShell command
in PHASE-10-VIDEO-DEMO.md: scripts/plan-frontend-toggle.ps1 prompts securely,
checks the account, generates/validates a plan and reports its fingerprint,
without applying. Generate a disable plan only after enable has been
applied, against current state; a pre-enable saved disable plan is stale/invalid.
Fresh subscription/pricing/runtime inventory, bounded cost/deletion approval,
backend Actions plan/rehearsal and browser verification are still required.
No workflow dispatch or AWS mutation occurred during this preparation. The
provider-schema command initially failed with the default AWS identity; retry
with the explicit aws-learning profile succeeded. Only read calls were made.

## Deployment held for frontend completion — 2026-11-28

Learner requested deployment preparation, then explicitly selected waiting for
frontend completion instead of a backend-only paid rehearsal. Do not dispatch
a live runtime run or treat earlier runtime/deletion approvals as current.
Read-only preflight verified account 992382645171, Mumbai cluster with zero
services/running/pending tasks, no regional RDS instances or ALBs, published
e2827669f8a105f8e6f8a34f16bee3ca273889d2b2c5cbf94298c10d439dff51
image still present, and CloudFront EY6998IJC3CMS deployed but disabled. These
checks do not re-verify every retained resource or current subscription pricing.

Frontend preparation still needs a matching immutable CI build artifact,
promotion checks, upload/rollback steps, scoped delivery access, CloudFront
activation and browser verification. CloudFront is currently owned by the
retained data Terraform root; runtime delivery deliberately cannot write that
state. Proposed ownership approach is a dedicated frontend root owning only
the existing distribution, with human-reviewed no-destroy state handoff and
retained S3/OAC/certificates/DNS dependencies. Keep the distribution disabled
through handoff. Avoid a workflow that edits data-root state or updates the
distribution outside its Terraform owner. No frontend handoff or IAM change
was performed here; prepare and review that separately before full deployment.

Full delivery should enable the frontend only after backend health succeeds;
failure/session cleanup must disable it before destroying backend runtime,
while preserving private frontend objects and other retained data. A new
successful main CI run will need frontend and backend artifacts tied to the
same source commit, followed by scoped image publication approval. The old
image remains retained; no rebuild/publication is authorized by this checkpoint.

## Session 5 backend health and full runtime recovery authored — 2026-11-28

Validation: all 239 deployment-protection tests passed. Full npm run check
(workspace type checks, repository lint and formatting) passed; the final
cleanup edge-case edits also passed targeted lint/format checks. Actionlint
passed for CI, deploy and cleanup workflows (structure/expressions only;
ShellCheck/Python integrations and live GitHub runner execution unavailable).
Post-destroy verification explicitly inspects desired-STOPPED tasks too and
requires actual STOPPED, covering the deprovisioning interval.

At learner request, added backend health verification after Terraform activation,
automatic failure/cancellation recovery after bootstrap apply has been attempted,
and a separate protected cleanup-runtime.yml workflow for successful-session
close-out or recovery. These are local draft code changes: no workflow dispatch,
AWS account call, deployment, smoke write or resource deletion was performed.

The deploy workflow now requires confirm_disposable_database=true for a live
run; plan_only still defaults to true. The acknowledgment explicitly authorizes
failure cleanup to remove the disposable runtime DB/test data without a final
snapshot. It does not authorize deletion of retained foundation/data/delivery
roots, images, private S3 objects, queues, certificates or state. Before any live
run, a fresh account/Region/cost/time/deletion review remains mandatory, as do
the pending frontend scope and a review/merge of all current workflow changes.

runtime-health.mjs rechecks all four applied definitions, polls three services
for stable desired/running=1 and pending=0, rejects failed rollouts, and verifies
each running task's exact revision/image, group, approved subnet and security
group. The ALB must report the API task's actual private IP:3000 healthy. HTTPS
requests to the origin use its private verification header from runner-local
Terraform state, with redirects blocked and no credentials printed. Readiness
and liveness must succeed, and one unique disposable product/order must reach
ready_to_ship with the expected total. Ambiguous POST failures are not retried.
Service/task/target checks run again after the transaction. This proves a backend
path only; frontend delivery remains pending. A successful rehearsal leaves
runtime active until explicit cleanup within the approved session window.

runtime-cleanup.mjs first checks the scoped assumed identity and stops only
the tagged project services and known runtime task families. Emergency zeroing
is intentional; Terraform refreshes before destroy. A fresh destroy-only plan
must contain only the allowed 17 runtime addresses (or an existing partial
subset), exact project identities and disposable DB deletion settings. Creates,
updates, replacements, imports and retained resources are rejected. The exact
saved, fingerprint-checked plan is applied; JSON/state remain private to the
runner and are not uploaded. No direct unmanaged snapshot/bucket/secret deletion
is introduced.

Verification requires empty managed runtime state and independently checks
project services/tasks, DB, snapshots, automated backups, ALB/target group,
app/ALB/DB-group ENIs, runtime log groups, known RDS secret ARNs and API-origin
DNS. It captures secret ARNs from state and live DB metadata before destruction.
API/permission failures never count as absence. Runtime VERIFIED is separate
from overall PARTIAL for retained foundation, images, objects and versioned
state. Retention review remains December 4 or the next AWS session sooner;
future live results must be recorded in the cost checklist at close-out.

Failure recovery renews OIDC credentials and reports NOT VERIFIED if it cannot
finish. If destroy fails, a scoped/tag-checked emergency RDS stop is attempted
and verified where possible; that does not remove ALB/storage costs or establish
cleanup. STOPPED RDS storage/backup billing and automatic seven-day restart
must be reviewed immediately. Deploy timeout is now 90 minutes to leave room
for bounded health/recovery steps, not a spending cap. Job timeout, runner loss,
forced cancellation, state-write gaps or missing permissions can still prevent
automatic cleanup; the manual protected workflow and emergency procedure are
required fallbacks. Untracked/orphaned resources are reported, not silently
imported or deleted. There is no independent scheduled watchdog yet.

Local fixture tests cover health/order failures, unsafe destroy plans,
residual resources, failed permissions and verified compute/database stopping.
CI includes both new suites. AWS/provider compatibility, live OIDC for these
paths and the end-to-end failure/cleanup rehearsal remain UNVERIFIED until a
separately approved live session. See [runtime recovery instructions](PHASE-10-RUNTIME-RECOVERY.md).

## Session 5 Terraform service activation added — 2026-11-28

The protected deploy job now generates a second saved Terraform plan only
after both migration execution and its cleanup step succeed. It uses the same
image digest, desired count one, and disabled operations/reporting. Planning
uses the Cloudflare read token; applying uses the environment-scoped write
token. Neither operation was executed during local authoring.

scripts/validate-runtime-activation.mjs compares this plan with the private
post-bootstrap state snapshot. Requires the exact 17 managed resources and
exactly three service updates from zero to one. All other values/actions
must remain unchanged, including image, task revision, network, IAM references,
database and DNS. It rejects drift, unknown changes, moves/imports/replacements,
extra resources and changed outputs. The reviewed activation plan fingerprint
is checked immediately before applying that same saved file. No direct ECS
UpdateService command competes with Terraform ownership.

32 local policy tests pass, and CI includes the suite. This is a strict
bootstrap-to-active transition, not a rolling release policy. Its compatibility
with a real post-bootstrap provider plan remains unverified; computed-field
differences intentionally require investigation rather than silently bypassing
the guard. Terraform activation does not establish service or application
health. The run summary explicitly leaves health verification pending.

Health checks, failure recovery/full runtime cleanup and frontend deployment
remain unfinished. No workflow dispatch, AWS account call or task startup
occurred; a fresh cost/deletion window and completed cleanup path are still
required before any live deployment.

## Session 5 secret ownership and migration stage added — 2026-11-28

The draft protected deploy job now checks live RDS metadata and DescribeSecret
ownership tags against the exact applied project database and managed secret.
No secret value is requested by the workflow. The application task role
continues to retrieve credentials under its existing tag-restricted policy.
Actual RDS reserved tags remain unverified until a future approved deployment;
missing/mismatched tags deliberately block migration rather than broadening IAM.

scripts/runtime-migration.mjs rechecks metadata and all four task definitions,
requires all three live services to have zero desired/running/pending tasks,
and launches one exact migration revision on the reviewed public subnets/app
security group. No command/environment/role overrides are supplied. The task
gets a deterministic startedBy/clientToken for this workflow run and attempt.
Private launch intent is persisted before RunTask; the returned task ARN is
saved through atomic replacement. A bounded poll requires the exact task and
migration container to stop with exit code zero and EssentialContainerExited.
Failed startup, missing exit status, nonzero exit and timeout fail the job.

An always-conditioned step discovers this run's migration tasks, including a
lost RunTask response, and stops active tasks only after matching their cluster,
definition and startedBy identity. It verifies STOPPED rather than treating
StopTask acceptance as cleanup. Discovery is repeated to allow propagation.
Runner loss, forced cancellation, credentials expiry and delayed discovery
can still prevent cleanup; this is not an independent watchdog. The run summary
records startedBy/cluster for recovery. Launch/task state stays runner-local.

Migration and cleanup steps have 12-minute and 8-minute timeouts. Migration
success is required before future activation; cleanup failure also blocks it.
Full runtime destroy/recovery automation is still required before any live
dispatch: this task cleanup does not remove billable RDS, ALB or other runtime.
No account calls, migration task, workflow dispatch or AWS mutation occurred
during local authoring. Activation, health checks and frontend remain unfinished.

38 migration-stage tests use fake AWS responses and injected sleeps. They cover
secret ownership, capacity/network/revision guards, launch intent, failed/lost
launch responses, unsuccessful exits, timeout, eventual consistency and scoped
cleanup. CI includes the suite alongside the other deployment protections.

API contracts reviewed against AWS [RunTask](https://docs.aws.amazon.com/AmazonECS/latest/APIReference/API_RunTask.html),
[ListTasks](https://docs.aws.amazon.com/AmazonECS/latest/APIReference/API_ListTasks.html)
and [DescribeSecret](https://docs.aws.amazon.com/secretsmanager/latest/apireference/API_DescribeSecret.html).

## Session 5 applied task revision verification added — 2026-11-28

The protected deploy job now reads applied Terraform state into a private
runner-local file after apply, then describes the exact four ECS task revision
ARNs from that state. scripts/verify-runtime-tasks.mjs checks the published
digest, commands, task/execution roles, Fargate size/platform/isolation,
container ports and logging. It compares live environment variables with the
resolved applied definitions and cross-checks DB host/secret references and
retained bucket/queue references against state. It rejects extra containers,
duplicate variables and unexpected execution/secret/environment overrides.
Only counts or a sanitized failure are printed; state is not uploaded.

32 local tests cover accepted definitions, AWS default fields, modified
revisions/images/roles/settings, missing state, reference mismatches and AWS
read failures. CI now includes this suite. Live compatibility is unverified:
no AWS calls or deployment were made during this authoring step. Migration,
service/network verification, RDS secret ownership-tag verification, activation,
health checks, cleanup and frontend delivery remain to be implemented. This
step verifies definitions; it does not launch or verify running tasks.

## Session 5 saved-plan apply step added — 2026-11-28

Added the saved-plan apply command after validation in the protected deploy
job, using the environment-scoped Cloudflare write token. Planning remains
read-only; plan_only defaults to true. This is local workflow authoring only:
no dispatch or apply was performed. Cleanup automation, post-apply task
verification, migrations, activation, health checks and frontend delivery
remain unfinished. A fresh cost review and live-runtime approval are still
required before running the deployment.

## Session 5 bootstrap plan semantic guard added — 2026-11-28

At learner request, added scripts/validate-runtime-plan.mjs and tests. Planning
job installs Node before summary, validates JSON before presenting/encrypting
the plan, and protected deploy job rechecks binary fingerprint then validates
its own decrypted plan JSON after Terraform init. JSON remains runner-local
under umask 077; validation errors report field labels, never input values.
No apply command, live workflow run or AWS mutation was performed.

This is an explicitly FRESH BOOTSTRAP policy: exactly the expected 17 creates,
empty managed runtime state (including child modules), matching planned resource
set/providers, no changes/deletions/replacements/imports/moves, complete/applyable
Terraform 1.16.4 JSON, and no deferred actions/drift/failing or unknown checks.
Verifies account/Region/image variables and caller outputs, zero desired tasks,
disabled operations/schedule, private encrypted Single-AZ db.t4g.micro/20 GB gp3
with disposable cleanup settings, exact task roles/CPU/memory/network placement,
one-day runtime logs, ALB/TLS/target placement and exact API DNS zone/name.
Existing runtime updates/rolling deployments are NOT supported by this policy;
they require an intentionally separate reviewed activation/update policy later.

Container JSON is unknown in new-bootstrap plans because DB values do not exist
yet. Guard accepts that only with explicit Terraform unknown markers and reports
the deferred count. Known definitions are checked for exact image/commands;
actual applied definitions MUST be independently checked before migration or
service tasks start. This guard does not establish application health or prove
future unknown container fields; post-apply checks remain an unmet gate.

64 semantic-policy tests and 9 encryption tests pass (73 total), including data/
cost/network/IAM/DNS boundaries, existing runtime, replacements, malicious JSON
and unknown container handling. Both suites now run in CI unit job through an
explicit node --test step. ESLint, formatting, actionlint structure/expressions
and whitespace checks pass; ShellCheck/Pyflakes remain unavailable.
Checked real Terraform JSON shapes locally using old 19-create plan: original
is rejected. An IN-MEMORY projection removing its two obsolete IAM resources
from changes/planned values passes 17-resource structural compatibility. That
projection is not a new Terraform plan, not approval evidence, and was neither
saved nor applied. Fresh real 17-create plan from Actions remains untested.
Full deployment/cleanup and frontend ownership/permissions/artifact integration
still must be completed before a new live-runtime cost/deletion approval.

## Session 5 deploy-side Terraform setup added — 2026-11-28

Learner reported storing the Cloudflare deployment token; secret-name-only
GitHub check confirms CLOUDFLARE_API_TOKEN exists in learning-runtime. Learner's
reviewed token summary was tarunapps.com-only, Zone Read plus DNS Edit; no token
value or actual API capability was inspected. Planning token remains separate.
At explicit request, added pinned Terraform 1.16.4 setup (wrapper disabled) and
runtime init with input disabled/read-only dependency lockfile to deploy job,
after AWS sign-in. No Cloudflare token is injected into init, which only needs
backend/provider setup. No apply command or workflow dispatch was added/run.
Local formatting/actionlint checks pass. Next is approved-plan semantic checks,
then remaining deployment/cleanup/frontend implementation before any live apply.

## Session 5 protected AWS sign-in added locally — 2026-11-28

Learner authorized adding the supplied deployment sign-in step. Added deploy
job id-token:write and pinned configure-aws-credentials for the verified
runtime-deploy role, Mumbai/account guard, 3600-second session, bounded retries
and cleanup action. It runs after approved-plan decryption, inside protected
learning-runtime. No apply or actual assumption/dispatch was performed.
Cloudflare deployment token remains a learner-created prerequisite: separate
zone-scoped DNS Edit/Zone Read token stored only as environment secret
CLOUDFLARE_API_TOKEN. Existing planning token remains read-only; encryption key
has a separate purpose. No token value was requested/read or DNS edited here.

## Session 5 approved-plan decryption connected locally — 2026-11-28

At learner's explicit request, added exact-workflow-SHA checkout, pinned Node
22.22.2 setup and decrypt/verify helper invocation after protected artifact
download in deploy job. The step receives the repository encryption secret,
requested image/source and needs.plan fingerprint, with GitHub repository/SHA/
run/attempt context supplied automatically. It reads only the downloaded .enc
and exclusively creates RUNNER_TEMP/runtime.tfplan after authentication/hash
checks. Existing nine dummy-data helper tests cover this CLI path. Workflow
formatting/actionlint checks pass; no GitHub round-trip execution is claimed.
No AWS credentials/apply/migration/start command has been added to deploy job.
No workflow dispatch or AWS resource modification performed at this checkpoint.

## Session 5 protected download job scaffold added — 2026-11-28

Learner explicitly authorized adding the supplied deploy job scaffold in
deploy-runtime.yml. It needs successful plan, skips when plan_only=true and
uses learning-runtime's required approval/main restriction. Validates the exact
numeric artifact ID and SHA256 output before pinned download-artifact v8.0.2,
downloads into RUNNER_TEMP/protected-plan with digest mismatch fatal and current
run/repository context. Job has only contents/actions read permissions for now;
no AWS authentication or Terraform apply step exists in it. Checkout/decryption,
apply/migrations/activation/health/cleanup and frontend work are still pending.
No workflow dispatch, AWS mutation or runtime creation was performed. Local
formatting/actionlint checks pass; live cross-job transfer remains untested.

## Session 5 encrypted plan upload added locally — 2026-11-28

At learner's explicit request, added upload-artifact v7.0.2 pinned to the same
verified commit used by CI, with path restricted to runtime.tfplan.enc, unique
run/attempt artifact name, one-day retention, no extra compression and error
on missing files. Plan job exposes only plan SHA256 and uploaded artifact ID
for the future dependent job. No raw plan/JSON/state is uploaded by this step.
Formatting and actionlint structure/expression checks pass; ShellCheck/Pyflakes
remain unavailable. This workflow has not been dispatched, so actual GitHub
encryption/upload/download round trip remains untested. Approval/decrypt/apply,
migrations/health/cleanup and frontend ownership/publishing remain outstanding.
No AWS resource change, deployment or secret retrieval was performed.

## Session 5 encryption step connected locally — 2026-11-28

At learner's explicit request, appended pinned setup-node (22.22.2) and Encrypt
reviewed plan steps after the summary in deploy-runtime.yml. The encryption
step alone receives TF_PLAN_ENCRYPTION_KEY, requested image/source and the
review_plan output hash, and writes only RUNNER_TEMP/runtime.tfplan.enc.
Repository/SHA/run/attempt context comes from GitHub's default environment.
Upload/deployment steps remain absent; no workflow dispatched or AWS changed.
Other learner-writing preferences remain in force beyond these authorized edits.

## Session 5 plan protection helper added at learner request — 2026-11-28

Learner explicitly authorized the assistant to add the previously supplied
crypto helper. Added scripts/terraform-plan-crypto.mjs and a CLI-level test
suite. Other workflow/helper authoring remains learner-operated unless requested.
The helper uses AES-256-GCM with a fresh 12-byte nonce/16-byte tag, strict
32-byte Base64 key, TFPLAN01 format marker and workflow/repository/run/attempt/
image/source/fingerprint context as authenticated data. It checks SHA256 before
encryption and after authenticated decryption; plaintext output is written only
after both checks succeed. New output files use mode 0600 where supported and
exclusive creation, preserving an existing file instead of overwriting it.

Nine local CLI-level tests pass: exact binary round trip/randomness, wrong key,
each of seven changed context fields, altered header/nonce/tag/ciphertext,
truncation, changed plaintext after review, invalid keys/context/fingerprint,
and output preservation. Tests use only dummy plan bytes and newly generated
temporary test keys, never the GitHub secret or real Terraform plans. Temporary
test directories are checked against the resolved OS temp parent/prefix before
removal. Command: node --test scripts/terraform-plan-crypto.test.mjs.
These tests are not wired into CI yet; add that learner-written step before
merging the workflow. No workflow was changed/dispatched or AWS resource altered
by this helper task. Actual GitHub round-trip/approval/apply remain untested.
Repository secret-name checks confirm CLOUDFLARE_PLAN_TOKEN and
TF_PLAN_ENCRYPTION_KEY exist; no secret values were retrieved or printed.
Frontend Terraform ownership is in the data root (cloudfront.tf/frontend.tf),
not foundation; resolve that boundary before frontend activation/live approval.

## Session 5 learner-written CD entry point — 2026-11-28

Learner explicitly requested to write the workflow themselves. Provide small
snippets and explanations, read/review/validate their edits, and do not author
or overwrite workflow/helper code without a new request. Learner created
deploy-runtime.yml with manual digest/source/plan-only inputs, main validation,
shared learning-runtime concurrency, pinned checkout/Terraform/AWS actions,
job-scoped contents-read/id-token-write and ECR digest/sha-commit-tag check.
Actionlint structure/expression checks pass; formatting still needs learner's
Prettier run. No runtime workflow was committed, merged or dispatched here.

Next prerequisite: Cloudflare credentials, separate from AWS OIDC. Repository
secret-name inspection found no repository secrets. Use CLOUDFLARE_PLAN_TOKEN
with DNS Read (+Zone Read) for only tarunapps.com in the planning job; reserve
a separate DNS Edit token for the approval-protected learning-runtime environment.
Do not expose a DNS-write token to the pre-approval planning job. Provider still
expects CLOUDFLARE_API_TOKEN; map the appropriate GitHub secret to that env var
per step/job. Learner creates/enters token locally through gh secret set; never
request values in chat or read them back. Plan transfer encryption setup remains
pending; no raw plan/state upload to public-repository artifacts is authorized.

Public entry-point scope is still unresolved before a live deployment: current
runtime root creates backend/DNS but cannot enable the retained disabled
CloudFront distribution, which has separate Terraform ownership. Current role
has no CloudFront administration/foundation state-write grant. Keep this explicit
when defining full-system acceptance; resolve ownership/approval for public
activation or explicitly agree a backend-only validation scope before runtime
creation. Do not toggle CloudFront outside Terraform ownership silently.

## Session 5 IAM setup live verification — 2026-11-28

Learner cleared the apply summary; independently recovered Terraform state/
outputs and AWS IAM evidence. All seven approved additions exist. Both trust
policies match their intended main/environment/audience conditions; deploy also
requires ref=refs/heads/main. Planner has one shared read attachment and no
inline policy; deployer has shared read plus the scoped write inline policy.
New app policy is present alongside the three previous task-role policies.
Actual shared managed/default-version and both inline policy documents match
the approved plan structurally. No need to repeat apply to recover its output.

Outputs:
- github_runtime_plan_role_arn: arn:aws:iam::992382645171:role/order-platform-github-runtime-plan
- github_runtime_deploy_role_arn: arn:aws:iam::992382645171:role/order-platform-github-runtime-deploy

Fresh basic runtime checks: no ECS services/tasks, RDS or ALB; CloudFront stays
disabled. Runtime cleanup/absence VERIFIED; overall PARTIAL for approved retained
resources, review December 4 or next AWS session. IAM bootstrap applied and
verified; no GitHub assumption, Terraform-from-Actions or deployment is claimed
tested yet. Next work is full CD/cleanup workflows, private plan transfer and
secret configuration, followed by AWS-free/local and identity/plan-only checks
before requesting a new bounded paid-runtime approval.

## Session 5 IAM apply authorized — 2026-11-28

Learner approved the exact reviewed seven-addition IAM saved plan and new IAM
resource retention to December 4 or next AWS session. Fingerprint rechecked:
37E35F66456D06E24E23F52B674C1C2C4A9C11815437BD528F356D0F59FBD750.
Learner will apply runtime-access.tfplan in delivery root. Apply outcome and
live role/trust/policy checks are pending. No runtime or workflow execution is
authorized by this step; full CD and cleanup implementation remain outstanding.

## Session 5 exact IAM setup ready for approval — 2026-11-28

Reviewed learner's runtime-access.tfplan: seven IAM additions, no changes or
deletes. Access Analyzer returned no findings for shared read, deploy write or
application policy. Trust analysis prompted one refinement: exact main ref in
new deployment trust, supported by current AWS GitHub claim mappings. Both AWS
ref condition and GitHub environment now enforce main, plus environment approval.
This supersedes earlier notes that branch restriction existed only in GitHub.
Audience suggestion is satisfied by existing unqualified StringEquals; final
trust has no branch warning/errors. No existing ECR/identity role is changed.

Regenerated runtime-access.tfplan with the refinement. Final reviewed SHA256:
37E35F66456D06E24E23F52B674C1C2C4A9C11815437BD528F356D0F59FBD750.
Still exactly seven IAM creates. Fresh basic AWS baseline confirms no ECS
services/tasks, RDS or ALB and CloudFront disabled. IAM apply/retention approval
is pending; no IAM change, runtime creation or workflow dispatch was performed.
References and exact scope/cost/removal/review proposal are recorded in the
cost checklist. Existing selected nineteen policy simulation assertions remain
applicable because only new trust changed; live OIDC assumption is not tested.

## Session 5 scoped runtime access draft reviewed — 2026-11-27

Independently inspected learner's identity-only runtime-identity.tfplan: exactly
two role creates, no other managed changes; trust subjects/audience match main
and learning-runtime. Old identity-only plan hash was
E16AEC7F0EC5F8089E3435D95C31AB0817CD2F44ECAC2EF9CC05D2BDF530772C.
That plan is superseded by the permission draft and must not be applied.

Added shared runtime-read managed policy/attachments and protected runtime-write
inline policy. Planner reads only current foundation/data/runtime state objects,
can operate only runtime.tfstate.tflock, and has Mumbai runtime metadata reads.
ListBucket reveals bucket object names; it does not grant access to other object
contents/versions. Selected Describe/List APIs use Resource=* with Region bound;
metadata reads are not perfectly resource isolated. Deployer additionally writes
only runtime state, manages named project RDS/ALB/services/task families/logs,
runs migration/API smoke tasks only in the project cluster, and passes only the
existing execution/application roles to ecs-tasks.amazonaws.com. No IAM editing,
foundation/data/delivery state writes, state deletion, ECR pushes, new networks,
Lambda/SES/reporting or CloudFront administration is granted. Existing service-
linked roles are prerequisites; workflow must fail rather than grant IAM admin.

Runtime previously managed two inline app-role policies. Removed those resources
and task-definition depends_on references because runtime state is empty and
learner confirmed no manual apply. Replaced them with delivery-owned
runtime_application policy on the existing application role: exact project
EventBridge bus publishing and GetSecretValue only for RDS-owned secrets tagged
with the exact runtime DB ARN. This makes the IAM bootstrap human-reviewed,
outside CD authority, avoiding permission to rewrite application-role policies.
The old unexecuted 19-create runtime plan is obsolete; fresh bootstrap should
contain 17 creates if no other changes/drift. No state migration/import/delete
was needed. Existing foundation IAM policies remain untouched, including the
previously documented stale Phase 5 secret grant.

Application secret condition uses AWS-documented aws:ResourceTag form. Initial
service-specific tag-key simulation denied the positive case; switching to the
global form preserved both exact tag checks and passed positive/other-DB negative
cases. Actual service-managed tag presence/access must still be checked on the
new secret before running migrations. No fallback to unconditioned secret reads.
Reference: https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access-abac.html.

Terraform validates both roots. Nineteen custom-policy simulation assertions
passed: state read/write/lock boundaries, no IAM editing, exact-role PassRole,
cluster-limited tasks, denied other DB deletion, exact tagged-secret access,
and allowed reviewed RDS creation versus denied public/oversized variants.
Simulations split documents to meet service request limits; these are selected
authorization checks, not a live deployment or full IAM proof. RDS create
requires db.t4g.micro, postgres, <=20 GB, private/encrypted/Single-AZ and project
tag. Some maintenance changes remain protected mainly by named-resource scope,
reviewed plans and GitHub approval rather than a complete IAM spending cap.

Policy sizes checked: read 3,282 characters (managed policy under 6,144), write
7,641 (inline under 10,240); read is managed so combined inline quota is not
exceeded. Reviewed local .artifacts/runtime-access-review.tfplan contains exactly
seven creates: two roles, shared managed read policy, two attachments, deployer
write policy and existing-task-role application policy. No changes/destroys.
Plan hash 68280BBACCF6D09219C6197418D06ADDECFAA0C3E4D6ADB08D60589382DC80BB.
No AWS IAM policy/resource was applied. Learner should regenerate the delivery
plan from the current files for final review; no apply approval exists for it.
Full CD workflow, protected plan transfer, Cloudflare secret setup, identity
dry runs and cleanup implementation remain outstanding. Paid runtime stays off.

## Session 5 approval gate verified / identity draft — 2026-11-27

Learner created learning-runtime through the supplied GitHub commands.
Independent GET confirms required reviewer Tarun222999, self-review allowed,
custom deployment branch policy with exactly main/type=branch. The repository
is public. This gate has not yet been exercised by a runtime workflow.

Prepared delivery/runtime-identity.tf locally with two separate role identities:
order-platform-github-runtime-plan trusts the existing immutable repository/main
subject; order-platform-github-runtime-deploy trusts the exact immutable
repository/environment:learning-runtime subject. GitHub enforces main at the
environment boundary because an environment subject replaces branch context.
Neither draft role has any permission policies yet. They cannot be claimed
functional planning/deployment roles until scoped policies are added/reviewed.
No IAM plan/apply or AWS change performed. Next: map runtime read/state-lock
permissions to the plan role, and bounded runtime write/state/task/PassRole
permissions to the protected deployment role, with explicit limitations.

## Session 5 full-CD revision / manual apply on hold — 2026-11-27

Learner clarified that CD should produce the complete deployed system through
Terraform in Actions. Agreed to revise delivery accordingly. Learner explicitly
confirmed the earlier manual ecs-bootstrap.tfplan was NOT applied. Its approval
and evening runtime window are on hold; do not reuse them for a workflow run.
No new runtime was created and no cleanup mutation is needed for that plan.

Agreed workflow: verify published image -> Terraform plan -> human approval ->
apply exact reviewed plan with tasks at zero -> verified migration -> Terraform
activation plan limited to the three service desired counts -> apply -> health
checks. Infrastructure/task definitions/image digest/desired counts stay owned
by Terraform; do not mix with a separate ECS updater. Deployment identity must
cover reviewed runtime creates/reads/updates/deletes, exact runtime state/lock
access, retained foundation/data state read access and exact task-role PassRole;
it must not modify the delivery/foundation/data roots or its own OIDC/role.
Some AWS create/describe APIs require wildcard resources; document these
limits rather than claim perfect per-resource isolation. Use separate read/
plan authority and approval-gated write authority where supported.

Plan files contain sensitive state/configuration even when console output is
redacted. Resolve private/encrypted plan transfer and safe review summaries
before adding an artifact upload. Bind approval to source commit, ECR digest,
exact plan fingerprint/run and bounded runtime/deletion window. Prepare manual
dispatch cleanup workflow with the same Terraform ownership, exact disposable
data acknowledgment and independent post-destroy verification. Failed/cancelled
jobs do not prove cleanup ran; keep emergency stop commands available. No
pipeline run may silently reuse the old manual apply/cost/deletion approval.

First learner-operated setup: GitHub environment learning-runtime, required
reviewer Tarun222999, only main branches allowed. Solo-learning self-approval
is allowed; this is an explicit pause, not independent second-person review.
Prepared .github/environments/learning-runtime.json and main-branch.json.
Read-only GitHub inspection found zero existing environments, public visibility
and immutable OIDC subject prefix
repo:Tarun222999@111749548/aws-inventory-system@1307711935.
Environment-based jobs will change the OIDC subject context; new trust must
use that exact environment context and main branch restriction, not reuse the
publisher's branch-only subject blindly. No GitHub environment, deployment
role/policy, workflow dispatch, AWS resource or secret was changed here.

## Session 5 bootstrap authorized — 2026-11-27

Learner approved the exact reviewed 19-create saved plan and end-of-session
disposable DB/runtime deletion without final snapshot. Saved-plan fingerprint
rechecked unchanged. Learner applies ecs-bootstrap.tfplan from authenticated
PowerShell; no migration/scale/CloudFront change is included. Teardown begins
by 23:10 IST and must be verified by 23:30. Apply outcome and actual resources
are pending; later migration/start steps require their own bounded review.

## Session 5 bootstrap plan inspected — 2026-11-27

Learner generated ecs-bootstrap.tfplan and shared output: 19 creates, no
updates/deletes. Independently verified saved-plan hash, approved ECR digest,
zero desired service tasks and disabled operations/schedule. Resources include
RDS, ALB, logs, four task definitions, three empty services, scoped runtime
task-role policies and API DNS CNAME. No GitHub ECS deployment role/workflow
exists yet; this plan is human-operated runtime bootstrap, not automated CD.
Current regional pricing and proposed same-evening cleanup/deletion gate are
recorded in COST-SAFETY-CHECKLIST.md. Apply and disposable-DB cleanup approval
are pending; no infrastructure has been started. After any approved bootstrap,
verify actual task definitions and run migrations before starting services.

## Session 5 local deployment preparation — 2026-11-27

Started codex/phase10-ecs-deployment from merged main, preserving existing
documentation edits. Reviewed Phase 10 plan/concepts and runtime configuration.
Pinned runtime terraform.tfvars to verified ECR manifest digest e2827669...ff51;
made desired_count=0, enable_operations=false and enable_report_schedule=false
explicit. Added full SHA256 digest input validation. No AWS apply or role change
was performed. Existing runtime state was verified empty during Session 4.

Runtime preparation uses the existing human-operated Terraform root, which
creates RDS, ALB, ECS task/service definitions, logs, scoped runtime secret
permissions and the API-origin DNS record. Desired count zero prevents service
tasks starting, but RDS/ALB still bill after apply. Generate and inspect a saved
plan next; renew exact cost/deletion approval and set a teardown deadline before
apply. Cloudflare credentials stay in the learner's terminal; no token is
requested in chat. Operations/email/reporting remain outside this session's
initial runtime bootstrap. Run migrations successfully before scaling services.

GitHub deployment role design follows the runtime plan: narrow ECS deployment
authority and exact task-role PassRole scope, separate from ECR publisher and
infrastructure administration. No broad Terraform administration grant to GitHub
is implied. Task-definition ownership between Terraform and delivery must be
resolved explicitly before adding the deployment workflow; do not allow the two
to silently revert each other's image revisions. Rollback health controls and
automatic cleanup verification remain required later steps.

## Session 4 image publication verified — 2026-11-27

Publisher run https://github.com/Tarun222999/aws-inventory-system/actions/runs/46029031181
succeeded with dry_run=false and approved CI run 45029146534 attempt 2 for
commit fe49fea45ab98648c8e75cf40f7be1602f1accbb. The scoped role authenticated
through OIDC, verified the unused immutable tag, pushed the tested image
without rebuilding, compared the remote manifest digest, logged Docker out
and cleaned AWS credentials. Independent AWS reads confirm the same digest
and the manifest config digest matches approved CI image ID d5e89439...ee9f.

Deployment reference (for a later separately approved runtime session):

```text
992382645171.dkr.ecr.ap-south-1.amazonaws.com/order-platform-phase4-api@sha256:e2827669f8a105f8e6f8a34f16bee3ca273889d2b2c5cbf94298c10d439dff51
```

ECR reports 99,957,973 bytes, about USD 0.010/month storage reference before
shared layers/allowances/tax. This single backend image includes API, workers,
migration code and shared packages; service/task commands choose the process.
No frontend or runtime deployment was performed. Retain image and reviewed
foundation/data until review December 4 or next AWS session, whichever is
sooner, as explicitly approved. No prior image or persistent data was deleted.

Post-push runtime/edge checks passed; runtime cleanup VERIFIED, overall PARTIAL
for documented intentional retention. Full evidence/cost/cleanup ledger is in
COST-SAFETY-CHECKLIST.md. Session 4's technical image-publication scope is
complete. Learner correctly recognized scoped permission separation earlier
and confirmed understanding of the shared backend image; no independent
recall score or full Phase 10 completion is inferred. Runtime deployment,
health/rollback and final production review remain later work.

## Session 4 exact publication authorized — 2026-11-27

Learner explicitly approved publication of CI 45029146534 attempt 2 after
reviewing exact commit/artifact/tag, idle storage estimate and retention date.
Approval also renews the reviewed retained foundation/data review to December
4 or next AWS session, whichever is sooner. Dispatched publisher run
46029031181 on main with dry_run=false and exact approved inputs. No runtime
deployment or deletion is authorized. Publication/digest/close-out pending.

## Session 4 publication preparation refreshed — 2026-11-27

Old one-day artifact was unavailable. Reran successful main CI 45029146534;
attempt 2 passed all checks and produced artifact 15213985261 for unchanged
commit fe49fea45ab98648c8e75cf40f7be1602f1accbb. ZIP is 110,520,284 bytes;
image metadata records 287,956,300 uncompressed bytes and image ID
sha256:d5e89439df247e41bf7a8f8b42c23bd28a8ffc06b947f3fd0d198c986486ee9f.
Publisher dry run 46028549446 validated this exact new attempt successfully;
AWS authentication/tag lookup/login/push/logout were all skipped. Downloaded
file hashes independently match SHA256SUMS. No ECR image has been pushed.

Fresh read-only AWS preflight confirms account/Region, absent paid runtime,
retained data/foundation and scoped publishing role. Current PricingPlanManager
List/GetSubscription calls confirm ACTIVE FREE coverage for the exact retained
CloudFront distribution and WAF, resolving the earlier CLI limitation without
changing project dependencies or subscription configuration. Detailed evidence,
current budget, proposed exact tag/retention/cleanup and storage estimate are
in COST-SAFETY-CHECKLIST.md. Approval to publish and review retained resources
by December 4 or next AWS session is still pending; prior dates were not
silently extended. Actual publishing, digest verification and close-out remain.

## Merged-main artifact and successful dry run — 2026-11-22

Learner merged PR #3. Main push CI run 45029146534, attempt 1, completed
successfully for fe49fea45ab98648c8e75cf40f7be1602f1accbb. It produced the
nonexpired backend-image-fe49fea45ab98648c8e75cf40f7be1602f1accbb-45029146534-1
artifact, ID 14756887293, ZIP size 107,921,580 bytes, GitHub digest
sha256:c54732bc2f692598e75973f4785133fed9e3138b8a7b521a0f52294028a9f6b6.
The artifact has one-day retention; the ZIP size is not ECR billable storage.

Verified main's publisher workflow blob matches the reviewed local version,
then dispatched dry_run=true with that exact run/attempt/SHA. Publishing run
45029603735 succeeded: CI identity checks, exact artifact download, GitHub ZIP
digest verification, both file checksum checks, metadata validation and Docker
load/identity/platform/revision/APP_VERSION checks all passed. AWS sign-in,
tag lookup, ECR login/push and credential cleanup were skipped. No AWS API call,
ECR publication or runtime deployment was performed by this dry run.

The positive artifact-promotion dry run is now verified. Actual publication
still requires fresh AWS/cost/retained-resource review and separate concrete
push approval. An expired artifact must be regenerated through successful main
CI and verified using its new exact attempt/artifact; do not silently substitute.

## High npm advisory repair — 2026-11-22

At learner request, fixed all four High npm findings: Zod 3.25.76 -> 4.6.7
in API/config/events, Undici 7.28.0 -> 7.30.2, js-yaml 4.3.0 -> 4.3.2,
and brace-expansion 1.1.16/2.1.2 -> 1.1.22/2.1.8. Transitive updates stay
within existing parent ranges. Reviewed the official Zod 4 migration guide;
existing schema APIs compile without changes. UUID validation is stricter and
integer validation now rejects unsafe integers. Added migration regression
coverage for order limits/duplicates/strictness and product defaults/coercion,
trimming and invalid money values. No forced audit fix or suppression used.

Fresh npm audit reports zero High/Critical and 14 Moderate findings. Root
production-only audit reports one Moderate PostCSS finding and zero High or
Critical; this workspace-wide result is not a measurement of the backend image.
Added npm audit --audit-level=high to CI Source checks so npm's findings are
enforced independently of Trivy. Moderate findings remain visible and are not
claimed fixed. No broad toolchain upgrades or Drizzle downgrade were made.

Local type checks, lint, formatting, workflow structure check, production
builds, 70 backend/shared tests and 14 frontend tests passed. The first test
attempt could not connect to its temporary localhost HTTP server; repeating
with local network access passed all tests. Local Docker is unavailable;
database/container verification uses PR CI. Committed and pushed as e00efca.
No AWS changes, image publication or PR merge occurred.

Updated PR CI run 45027680789 completed successfully: npm audit gate,
types/lint/formatting, all unit and database integration tests, application and
backend container builds, and both Trivy scans passed. Disposable PostgreSQL
cleanup passed; PR artifact export/upload remained skipped as designed.
PR #3 remains open for merge; publication and main-artifact dry run are pending.

## Session 4 PR validation result — 2026-11-22

At learner request, committed and pushed the CI/CD implementation and the
separately reviewed Phase 9 fixes, then opened PR #3:
https://github.com/Tarun222999/aws-inventory-system/pull/3.
Merged the latest origin/main into the working branch without conflicts and
removed one extra README blank line after the first PR run failed formatting.
Current head is e6eeae6fea26827531c99b1f63682691ab747d09; PR remains open
and mergeable. No PR merge or publishing-workflow dispatch was performed.

CI run 45026702277 completed successfully: source checks, unit tests,
database migrations/integration tests, production application/container builds,
and both Trivy scans passed. The disposable database container was removed.
PR image export/upload steps were correctly skipped; a successful merged-main
run is still required to produce a release artifact for the dry run.

Security limitation: npm install reported 18 advisories (14 Moderate, 4 High),
including one High during the production dependency install, while Trivy
reported zero findings at the configured HIGH/CRITICAL threshold. A separate
read-only npm audit also returned High findings. Therefore this passing run
does not establish zero vulnerabilities. No dependency updates, suppressions
or scanner threshold changes were made. Review this discrepancy before an
actual ECR publication; artifact promotion and AWS publication remain untested.

## Session 4 local workflow validation — 2026-11-22

Downloaded official actionlint v1.7.12 Windows/amd64 into the ignored local
artifacts directory, verified its archive against the published SHA256 checksum,
and checked ci.yml, publish-backend.yml and aws-identity.yml successfully.
ShellCheck/Pyflakes integrations are unavailable and were explicitly disabled;
this validates workflow structure/expressions, not end-to-end shell execution.
Formatting and whitespace checks also pass.

Added a required boolean dry_run input defaulting to true. Artifact selection,
ZIP/file checksum validation and image loading/identity checks run normally;
AWS authentication, tag lookup, Docker login and ECR push are skipped in dry
run mode. Credential cleanup remains conditional on actual AWS authentication.
This permits a positive end-to-end artifact test before the separate publication
approval. Nothing has been dispatched or published yet. First run PR CI, then
merged-main CI to produce the exact release artifact, then manual dry-run
verification of its approved run/attempt/commit. Fresh AWS baseline and explicit
push/cost/retention approval are still required before dry_run=false.

## Phase 9 carryover review and commit — 2026-11-22

At learner request, reviewed and committed the previously preserved Phase 9
operations fixes separately as 4d139b9 (Fix Phase 9 notifications, Scheduler
input and Lambda cleanup). The commit contains only lambda.tf, monitoring.tf,
reporting.tf and PHASE-9-OPERATIONS.md. Explicit SNS topic actions retain the
prior accepted policy; literal Scheduler JSON avoids escaped angle brackets;
the additional Lambda SG retains ENI permissions until group deletion finishes.
Module formatting/runtime validation passed, and an isolated Terraform console
check demonstrated escaped versus literal placeholder output. No AWS plan/apply
or live teardown was performed. The three staged CI/CD blobs were compared
before/after and remain unchanged; cost ledger and Phase 10 notes stay unstaged.
Commit is local; no push or image publication was performed by this action.

## Session 4 artifact-promotion revision — 2026-11-22

Learner questioned repeating CI checks and disposable-PostgreSQL tests in the
publishing workflow and agreed to reuse the CI artifact instead. This revises
the earlier self-contained publishing-workflow proposal, not the completed
IAM scope. The existing publisher role/policy approval remains applicable;
no image push has been approved.

Agreed flow: PR CI checks proposed changes; push-to-main CI verifies the merged
commit, builds one linux/amd64 backend image, scans that image and exports it.
Only a successful main/push run may supply a release artifact. The manual
publishing workflow verifies repository, CI workflow identity, push event,
main branch, completed/success status, approved commit and exact artifact/run
attempt before loading and publishing. It repeats no Node install, PostgreSQL
tests or Docker build. Verify artifact checksums, source metadata, loaded image
ID/revision/platform, then record the resulting ECR manifest digest. CI remains
without AWS credentials/OIDC authority. Publication remains a separate approval.

Proposed artifact contract: backend-image-<commit>-<run-id>-<run-attempt>,
containing backend-image.tar.gz, image-metadata.json and SHA256SUMS. Metadata
records commit, CI run/attempt, local image ID, platform, revision label and
uncompressed bytes. One-day artifact retention and compression-level 0 for the
already compressed image keep temporary storage bounded. Public standard
GitHub-hosted runner compute is free under current GitHub documentation;
artifact storage remains subject to applicable allowances/billing, so no
unverified account-wide zero-cost claim is made. Measure artifact size after
CI. No GitHub workflow was published or run during this local review.

Verified official upload-artifact release v7.0.2 resolves to commit
cf430e030ddbb5b0abf93d22962f4752f3646cd9. Do not upload PR artifacts as trusted
release inputs or use a privileged workflow_run handler that executes PR code.
Existing manual publishing draft still contains duplicate checks and a case
error (npm run Build); it will be replaced before publication or dispatch.
First learner edit: CI main trigger/concurrency, explicit build platform and
revision label, then export/upload after the successful image scan.

Current local implementation: learner completed the publisher download,
checksum/metadata/load checks, pinned OIDC action, unused-tag guard, ECR push,
Docker-versus-ECR digest comparison, summary and Docker logout. Review found
that a run ID can have multiple attempts; at learner request the assistant
added a required ci_run_attempt input, positive-integer validation and exact
API run_attempt match. This prevents selecting a new attempt under the same
approved run ID/commit. Both workflow formatting checks and staged whitespace
checks pass. Exactly ci.yml, publish-backend.yml and delivery/ecr-publisher.tf
are staged (3 files); unrelated Phase 9 fixes and documentation remain unstaged.
No commit, push, workflow dispatch or ECR publication was performed at this
checkpoint. Runtime behavior awaits GitHub verification; separate concrete
artifact publication approval remains required before dispatch.

Learner completed these CI edits. An export-step indentation error was caught
by Prettier and corrected by the learner; the subsequent independent formatting
check passes. Source review confirms export/upload occur after the image scan
and only on push-to-main. No CI run or artifact upload has occurred yet.
Next replace the old publication draft with manual CI-run/commit selection and
exact artifact-ID download with ZIP-digest verification. The initial replacement
has Actions read access only; image validation and AWS publishing steps follow
after review. No automatic workflow_run promotion is introduced.

References: https://docs.github.com/en/actions/tutorials/store-and-share-data ;
https://github.com/actions/upload-artifact ;
https://docs.github.com/en/billing/concepts/product-billing/github-actions .

## Session 4 opening checkpoint — 2026-11-19

Session IN PROGRESS: scoped immutable backend-image publication only. No
ECS deployment, Terraform runtime apply, infrastructure-management workflow,
DNS or email authority is in scope. IAM changes and the eventual ECR push each
require the learner's concrete approval after current billing, exact access,
cost/retention, cleanup and verification have been presented and recorded.

### Fresh baseline and branch reconciliation

- Read the complete cost checklist and current notes, development plan and
  Phase 10 concepts. Read-only AWS baseline verifies account 992382645171,
  Mumbai ap-south-1, no inspected paid runtime, disabled CloudFront, empty
  runtime state, unchanged retained image/storage quantities and delivery
  state with only the OIDC provider and identity-test role. Details and
  remaining audit limitations are recorded in the cost checklist.
- Budget USD 0.222 actual / USD 0.352 forecast against USD 5, updated November
  19 at 20:57 IST. November 17 retention review is overdue; agree the next
  date before publication. Fresh CloudFront plan/subscription console evidence
  remains pending; the old CLI cannot read it independently.
- Active local branch codex/phase10-aws-identity at 27681354eddb0585c491076901de7dec85b1555a.
  PR #2 is merged as cd1653fb5fb3d317b37df94a065f1ae05f2256de, current remote main.
  Both commits have tree 9111ac9a475568b7b4d9222327abebfc9ae974a4. Local main
  and origin/main refs are stale until fetch. No reset/stash/checkout performed.
- Preserved dirty files: cost ledger, Phase 9 operations notes and the three
  operations-module fixes; Phase 10 notes remain untracked. Index initially
  empty. Fingerprinted unrelated dirty files before handoff for preservation.
- GitHub: public repo, immutable OIDC subjects enabled, main unprotected,
  no rulesets or environments. Actions enabled/all actions allowed, pinning
  not globally enforced; default token read access and PR-review approval
  disabled. Two active workflows: PR validation and manual identity test.
  Repository Actions secret/variable name inventories empty; no values read.
  Connector lacks these settings endpoints, so read-only gh queries supplied
  the settings evidence. Existing workflow actions remain individually pinned.
- Docker Linux engine is currently stopped; local container tests have not
  run in this session. Node v22.22.2 available. GitHub-hosted validation remains
  available; do not claim current test/security results before a new run.

### Publishing design to review with the learner

Use a separate order-platform-github-ecr-publisher role in the delivery root,
reusing the exact immutable repository/main trust and sts.amazonaws.com
audience. Leave the permissionless identity-test role and existing OIDC
provider intact. Proposed policy is GetAuthorizationToken on AWS-required
resource *, plus BatchCheckLayerAvailability, InitiateLayerUpload,
UploadLayerPart, CompleteLayerUpload, PutImage, BatchGetImage and DescribeImages
only on arn:aws:ecr:ap-south-1:992382645171:repository/order-platform-phase4-api.
Restrict requested Region to ap-south-1. This grants no ECS, IAM, state S3,
Terraform apply, email, DNS, repository creation/deletion or image deletion.
Reference: https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-push-iam.html

Prepare a manual main-only publication workflow. Identify the exact source
commit, run the agreed checks/tests with disposable PostgreSQL/migrations,
build one linux/amd64 backend artifact, scan source and that same image, and
push that image under a full-commit-SHA immutable tag only after approval.
Record/compare ECR manifest digest, source commit, platform, compressed size,
scan evidence and run URL. Fail on existing tag; do not delete/overwrite or
silently rebuild a different artifact under an approved tag. Final workflow
structure, timeouts, concurrency and credential cleanup remain to be reviewed;
no publishing configuration has been added yet.

Teaching gates: distinguish a tag label from a content digest and a local
image/config ID; explain OCI index versus image/attestation children and why
untagged children may be required; known-vulnerability scans are time/scanner
bounded and do not prove runtime correctness or total security; later promotion
must use this exact tested/scanned digest without rebuilding. Preserve a known
previous deployment digest as a rollback reference when deployment begins;
no rollback drill or fresh security approval of the old Phase 9 image is claimed.

Learner fetched and created codex/phase10-ecr-publication from merged main
cd1653fb5fb3d317b37df94a065f1ae05f2256de. Independent branch/status and SHA256
checks confirm all four unrelated dirty Phase 9 files are unchanged and the
cost/Phase 10 notes remain present. No reset, stash, staging or commit occurred.
Next author/review the publisher Terraform snippet and saved plan before
requesting IAM approval. The learner chose to continue ECR preparation while
the fresh CloudFront plan read remains unverified; attempted read-only Computer
Use was stopped by its URL-identification policy, with no console mutation.
Learner authored ecr-publisher.tf and reported successful validation and a
two-create plan. Saved plan independently inspected: only the publishing role
and its inline policy are created, existing identity unchanged. Exact trust,
eight ECR actions, requested-Region restriction, plan fingerprint, zero direct
IAM charge and publisher-only cleanup/retention proposal are recorded in the
cost checklist. Learner explicitly approved the exact IAM apply and new-role
retention on November 19 and applied the saved plan (2 added, no changes or
destroys). Independent live reads verified exact trust/policy/tags/session
maximum, one inline policy, zero managed attachments and the five expected
delivery-state addresses. Identity-test role remains permissionless. Creation
VERIFIED; publishing workflow preparation and separate push approval are next.
Publication approval remains a later separate gate with the identified commit
and exact workflow/cost/retention scope. Session 4 and Phase 10 remain incomplete.

## Current checkpoint — 2026-11-16

Sessions 1–3 are complete for their agreed scope: local CI preparation,
PR validation/security checks, and short-lived AWS identity with a tested
branch restriction. Historical preflight and proposed-session text below
describes earlier checkpoints; the dated completion records supersede it.
PR #1 and PR #2 are merged. Image publication, deployment authority,
clean-deployment/recovery, rollback and final production-readiness gates remain
unfinished. Session 4 starts scoped ECR publishing; no publishing permission
or paid runtime was introduced in Session 3.

## Session 2 completion — 2026-11-15

- Added complete backend/shared test discovery and separate unit/integration
  scripts. CI runs 68 backend/shared unit tests, 14 frontend tests and 17
  database tests: 99 total. Disposable PostgreSQL receives committed migrations
  before repository tests; the local disposable container was removed.
- Added PR validation with source checks, independent unit/database jobs and
  a dependent production-build/security job. PR jobs use repository read
  access without AWS credentials or OIDC authority. Action references and
  PostgreSQL service image are pinned; timeouts and concurrency are bounded.
- Fixed dependencies identified by security scans, including the nested Vite
  resolution through a root override and regenerated lockfile. A clean npm ci
  made installed dependencies match the lockfile after npm dedupe failed.
- Hardened the backend image with a patched Node/Alpine base, production-only
  backend workspace dependencies, runtime tsx, current npm, readable RDS CA
  bundle and the non-root node user. Offline runtime/shared-package checks
  passed. Source and image scans passed the configured HIGH/CRITICAL gates;
  this does not establish absence of every severity or future vulnerabilities.
- Successful CI run: https://github.com/Tarun222999/aws-inventory-system/actions/runs/43709968287
  at f53ad57a7f70c6f9f011e3091a056c83f9f81649. PR #1 was subsequently squash
  merged as 983f51664952196fd0b8948d42adc902bad4f364. No image was published
  to ECR and no AWS resource was changed in Session 2.

## Session 3 completion — 2026-11-16

### Configuration and evidence

- Learner created and applied infrastructure/terraform/delivery: a separate
  Terraform root using the existing encrypted/versioned S3 backend with key
  delivery/terraform.tfstate and account guard 992382645171. Formatting and
  validation passed; the saved plan contained exactly two creates.
- Created tagged GitHub OIDC provider and IAM role
  order-platform-github-identity-test. Provider audience is sts.amazonaws.com.
  Trust uses StringEquals for audience and the exact subject:
  repo:Tarun222999@111749548/aws-inventory-system@1307711935:ref:refs/heads/main.
  GitHub API confirmed immutable subjects are enabled; the plain-name subject
  from the opening proposal would not match this repository's current format.
- Role maximum session duration is 3,600 seconds. It has zero attached or inline
  permission policies, independently reverified at close-out. No ECR/ECS or
  infrastructure-management permissions have been added.
- PR #2 added the Terraform configuration/lockfile and manual AWS identity
  workflow. All four PR checks passed and the PR was merged. The workflow
  uses configure-aws-credentials v6.3.0 pinned to commit
  e1253824e5c10ff9df46874f81ed3ec929e19cfd, job-level id-token: write,
  a five-minute job timeout, 900-second AWS credentials and expected-account
  validation. It requests no repository checkout or permanent AWS key.
- Allowed main run: https://github.com/Tarun222999/aws-inventory-system/actions/runs/43920303835
  succeeded. Logs identify account 992382645171 and assumed role
  order-platform-github-identity-test/github-identity-43920303835.
- Denied feature-branch run: https://github.com/Tarun222999/aws-inventory-system/actions/runs/43920566278
  failed at sign-in with Not authorized to perform sts:AssumeRoleWithWebIdentity;
  identity verification was skipped. Trust was not broadened to pass the test.

### Learning review and close-out

Learner correctly identified that the role cannot push ECR images because it
lacks the required permissions. Clarified that trust controls who can assume
the role, while permission policies control subsequent AWS actions.
GetCallerIdentity requires no explicit permission grant, so its success proves
identity authentication without proving application authorization. GitHub
issues the signed token; the workflow presents it to STS and receives temporary
credentials. Terraform creates the reusable identity once; each run requests
a fresh session rather than creating another IAM role. No confidence score
is inferred.

Read-only close-out at approximately 23:12 IST verified absence of inspected
hourly runtime and CloudFront disabled; details, retained inventory quantities,
costs and November 17-or-next-session review dates are recorded in
COST-SAFETY-CHECKLIST.md. Runtime cleanup VERIFIED in inspected scope; overall
cleanup PARTIAL for deliberate retention and outstanding audit limitations.
No data was deleted. IAM identity remains intentionally retained at zero direct
IAM service cost; existing S3/ECR storage/request costs continue. Independent
current CloudFront subscription/WAF cost coverage remains unverified beyond
the earlier learner console evidence.

Session 3 is complete for identity setup and positive/negative authentication
tests. Session 4 will review a narrowly scoped ECR publishing role and immutable
artifact publication. ECS task-definition ownership between Terraform and app
CD must be resolved before deployment automation. Existing full clean-deployment,
recovery, rollback and final cleanup gates remain required.

## Opening checkpoint — 2026-11-10 IST

Phase 9 is complete under the scope agreed with the learner. Phase 10 is in
preflight; no deployment or production-readiness gate has passed yet.

The existing primary checkout is on `main` at
`b48c9e155e9e032e82a1a6e0297f77fa4756f29b`. Five existing modified files
contain Phase 9 operations fixes and ledger evidence. Preserve them. No reset,
stash, checkout replacement, commit, push, or external mutation was performed
for this opening checkpoint.

### Fresh observations

- GitHub repository: `Tarun222999/aws-inventory-system`, public. Connected
  GitHub read access works; local `gh` authentication is invalid.
- GitHub `main` resolves to `5bce950b7b7fb43778cc8f59955f6e007fd24821`,
  five commits behind this checkout. Its branch response reports
  `protected=false`; the repository ruleset list is empty. The detailed
  protection endpoint returned 403. Environment approvals, Actions settings,
  variables, secret names, workflow runs, and deployment authority remain
  unverified; no secret values were requested.
- No tracked `.github` workflows exist locally. Remote workflow inventory was
  unavailable through the connector's allowed endpoints.
- The `aws-learning` profile is configured for `ap-south-1`, but the identity
  call fails because the SSO token expired and refresh failed. Account
  `992382645171` is expected from prior evidence, **not freshly verified**.
- Public DNS through resolver `1.1.1.1` returns the frontend CNAME to
  `d23gq6mlv9cjnb.cloudfront.net` and both recorded ACM-validation CNAMEs.
  `api-origin.tarunapps.com` returns zone authority without a CNAME answer.
  Authenticated Cloudflare inventory is still pending.
- Remote foundation/data/runtime backend configuration specifies encrypted
  S3 state, native locking, and the expected-account guard. Live state contents,
  bucket protection, versions, and locks have not been freshly verified.
  Bootstrap local state remains present; preserve it without printing values.
- Eight saved `.tfplan` files remain in data/runtime. They are ignored by Git;
  preserve and treat as potentially sensitive. Do not apply stale plans.
- Foundation still grants `GetSecretValue` on the deleted Phase 5 secret.
  Runtime has a separate policy referencing the newly created RDS secret.
  Retiring the stale grant requires a reviewed, approved AWS change.
- Existing import blocks use historical resource IDs. Other dependencies need
  review, including the fixed product-bucket policy ARN and external WAF ARN.
  Source currently keeps CloudFront disabled and pins the known Phase 9 v2
  backend digest. This does not prove live resource state or fresh security.
- Node is available (`v22.22.2`); Docker's Linux engine is not running.
  Application checks and container builds were not run in this checkpoint.
- No tracked state/plan files or real `.env` files were returned by the focused
  filename checks of the checkout and reachable Git history. This is not a
  completed content/history credential audit.

## Authenticated baseline — 2026-11-10 IST

This checkpoint supersedes the expired-authentication observations above.
STS verified account `992382645171`, federated `aws-learning-admin`, with
explicit Mumbai queries and deliberate global/us-east-1 edge reads. All
operations were read-only; no apply, import, deletion, publication or email.

### Runtime and retained resources

- ECS cluster ACTIVE, zero services/running/pending tasks/EC2 capacity.
  Runtime Terraform state list succeeds with zero addresses.
- Mumbai inventories empty for RDS instances/snapshots/automated backups,
  load balancers/target groups, active NAT gateways, allocated Elastic IPs,
  endpoints, nonterminated EC2, EBS volumes and owned EBS snapshots. No ENIs
  remain in the project VPC.
- Lambda, Scheduler, alarms, dashboards, log groups, SNS topics, SES identities
  and Secrets Manager inventories are empty. Retained EventBridge bus has no
  rules. Both encrypted SQS queues have zero visible/in-flight/delayed messages.
- CloudFront `EY6998IJC3CMS` is Deployed and disabled; retained WAF and OAC
  remain. Both ACM certificates are ISSUED in their intended Regions. Viewer
  certificate is in use; origin certificate is not currently in use.
- Network retains the tagged VPC/four subnets/IGW and expected route tables.
  Public subnet routes use the IGW; private subnets remain local-only. The
  intended SG path remains CloudFront prefix list:443 -> ALB -> app:3000 ->
  DB:5432; app also permits outbound HTTPS. DB has no public ingress.
  DB subnet and PostgreSQL parameter groups remain.
- Private product bucket: four objects, 611,069 bytes, including the confirmed
  111-byte November 4 report. Private frontend bucket: three objects, 216,737
  bytes. Both use AES256 and all four public-access blocks; no incomplete
  multipart uploads. No object data was downloaded or deleted.
- ECR retains immutable tags/AES256 with scan-on-push disabled: five tagged
  manifests, two untagged image manifests and two untagged small artifacts.
  Nine inventory entries report 845,079,426 bytes in aggregate. This double
  counts shared/index-related content and is not metered unique storage.
  Do not blindly delete untagged children used by tagged OCI indexes. Known
  good v2 digest is present; v1 remains known defective. Fresh scan results
  were not requested and historical scans do not establish current safety.
- Foundation/data remote state addresses match the retained graph; bootstrap
  local state remains present. State bucket has versioning, AES256, all four
  public-access blocks and IsPublic=false. Three current state objects total
  115,213 bytes; no lock object is listed. Version inventory has 371 versions
  totaling 3,816,533 bytes and 268 delete markers. Native lock configuration
  was inspected; no lock acquisition or drift plan was performed.

### Cost and security findings

Existing budget reports USD 0.212 actual / USD 0.442 forecast against USD 5,
updated November 10 at 17:51 IST. This is delayed account spend, not a cap or
an incremental-session invoice. No Cost Explorer request was made.

The ECR gross inventory suggests about USD 0.085/month at the published
USD 0.10/GB-month before layer sharing, free allowances and tax. This is a
gross reference estimate, not an exact billed amount. Application objects and
state versions are tiny but remain storage/request billed. At the previously
recorded Mumbai S3 rate of USD 0.025/GB-month, their roughly 4.65 MB would be
about USD 0.00012/month before requests/tax; this regional rate has not been
freshly quoted. CloudFront plan/WAF coverage awaits the learner's console
read; disabled distribution alone does not prove zero plan charges.

AWS confirms no OIDC providers. The task role still has the stale exact-secret
policy and three original inline policies. Root MFA is enabled, IAM user count
is zero, and AccountAccessKeysPresent=1. That flag does not establish active
status or count; root-key review remains unresolved. No keys were retrieved
or changed. Focused credential-pattern searches of tracked content and
reachable Git-history diffs found no matches for the tested AWS/GitHub/private
key/token patterns. This is a limited check, not comprehensive secret clearance;
generic credentials, images, plans and state contents remain audit targets.

Runtime cleanup: **VERIFIED** for the directly inspected Mumbai/project scope.
Overall cleanup: **PARTIAL** due to intentional retained resources. Full cost
and security baseline remains incomplete: CloudFront subscription, authenticated
Cloudflare inventory, GitHub settings/environments/secret-name metadata,
root-key status, fresh image scans and full exposure audit need evidence.
November 7 retention review remains overdue; agree a new date without silently
extending retention or deleting persistent data.

References: [ECR pricing](https://aws.amazon.com/ecr/pricing/),
[S3 billing dimensions](https://aws.amazon.com/s3/pricing/), and
[CloudFront plan behavior](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html).

## Agreed delivery boundaries — 2026-11-10

The learner accepted the PR-validation/application-deployment/infrastructure
separation. This agreement authorizes preparing local validation work, not
publishing changes or granting deployment authority.

1. PR validation: formatting, types, lint, unit/integration tests with disposable
   local dependencies, production builds, container and artifact/security
   checks. Read-only repository permissions; no AWS credentials or deployment.
2. Approved publication: build once from an identified commit, test and scan
   the artifact, publish an immutable version and record its ECR digest.
   Publishing uses its own tightly scoped short-lived OIDC identity.
3. Application deployment: require an approved environment and trusted main
   commit, promote the exact tested digest, run compatible migrations, and
   verify deployment within a bounded time. Separate deployment identity;
   no Terraform apply or automatic infrastructure recreation.
4. Infrastructure changes: separate reviewed Terraform plan and explicit
   approval. Protect state and plan artifacts; no infrastructure apply from PRs.

Before implementing write authority, agree on repository/branch/environment
OIDC conditions, protected deployment approval, least privilege, concurrency,
timeouts, cancellation, rollback ownership, and emergency cleanup.

## Required clean deployment gate

This gate is mandatory. Run it after CI test/build, immutable publication,
OIDC trust, and deployment workflow readiness, and before accepting unhealthy
deployment rollback as complete.

Agree with the learner on the exact starting baseline and any intentionally
retained external prerequisites. Audit imports, fixed references, artifacts,
frontend upload, certificates/DNS, state bootstrap, database migrations,
notifications and the external WAF/CloudFront subscription dependency.

If the external pricing plan/WAF prevents empty-environment recreation,
document the exact blocker and obtain agreement on its resolution. Do not
substitute runtime recreation over the retained foundation for this gate.
Require recreated dependencies, the new exact image digest, verified public
application behavior, and independently verified cleanup.

## Session sequence and evidence gates

- [ ] Fresh identity/Region, retained-resource, cost, Terraform-state, DNS,
      GitHub and security baseline; resolve the overdue November 7 review.
- [ ] Learner explains and agrees to PR/publication/application/infrastructure
      boundaries; implement and verify validation first.
- [ ] Approved exact OIDC trust and permissions; intentional denial and
      minimal repair with sanitized evidence.
- [ ] One tested/scanned immutable image, commit/version and digest evidence;
      exact-artifact promotion without rebuilding.
- [ ] Approved deployment workflow with bounded health verification, timeout,
      circuit breaker, recovery ownership and useful events/logs.
- [ ] Required full clean deployment gate and verified cleanup.
- [ ] Approved unhealthy deployment, observed failure, known-good digest
      rollback and verified service/application recovery.
- [ ] Approval/concurrency/cancellation/permissions/action pinning/provenance,
      secret masking and workflow-injection review.
- [ ] Content and history audit of credentials, stale secret references,
      IAM, GitHub configuration, images, state outputs, logs and plans.
- [ ] Prove disabled deployment workflows cannot recreate destroyed
      infrastructure, including queued/in-progress deployment work.
- [ ] Final architecture/security/reliability/backup/recovery/cost review,
      recovery runbook and workbook evidence.
- [ ] Approved runtime destruction, direct AWS absence checks, retained
      resource inventory and final cost-ledger close-out.

Use approximately 90-minute sessions with safe stopping points. Each billable
window needs fresh prices, idle behavior, time limits, deletion/verification
steps, ledger entries and explicit learner approval. No current live deployment,
email, DNS write, IAM/OIDC mutation, secret, or authoritative workflow change
is authorized by this opening checkpoint.

## Validation lesson checkpoint — 2026-11-10

`npm run check` completed with exit 1. All seven workspace type checks passed.
ESLint then failed on three generated `.artifacts` Lambda bundles and
`infrastructure/terraform/runtime/api-smoke.mjs`, which are outside its
TypeScript project-service configuration. Formatting did not execute because
the command stops at the lint failure. No code was automatically reformatted.

First learner edit: exclude `.artifacts/**` from ESLint's global ignores,
then rerun lint to isolate the standalone smoke helper's configuration issue.
Treat that helper separately with appropriate JavaScript lint configuration;
do not disable type-aware linting for application source. Next verify
formatting/build and configure complete test discovery with disposable
PostgreSQL. API's current test glob excludes migration-runner and storage
tests; worker repository tests require a database. No test suite, production
build, container build or GitHub workflow run is claimed at this checkpoint.

The learner explicitly agreed to reviewing the existing retained set by
November 17, 2026, or the next AWS session, whichever comes first. This
supersedes the proposed/unagreed date above and resolves the next-review-date
decision only; the remaining security/provider audit items are still open.

## Pending learner steps

AWS sign-in and fresh STS verification are complete. The learner supplied the
CloudFront distribution table showing `Disabled` and `Free` for
`EY6998IJC3CMS`. Record this as learner-supplied console evidence of the current
plan tier, not an independent subscription API/status read. No plan changed.
Delivery boundaries and next retained review date are agreed: November 17,
2026, or the next AWS session if sooner. Continue the validation lesson with
the learner. Remaining GitHub/Cloudflare/security audit items stay open.
Never paste tokens, passwords, secret values, Terraform state or unsanitized
plans into chat.

## Session 1 — bounded CI preparation, November 10

The learner requested a 50-minute session. Started approximately 19:14 IST;
target close by 20:04 IST. Scope is local preparation and first-workflow
design, with no GitHub publication, AWS writes or paid runtime.

### Changes and verification

- Learner added generated-artifact ignores and a scoped JavaScript override
  for the standalone API smoke helper. Application type-aware lint remains.
  The helper now documents its expected readiness-retry catch.
- Formatted ESLint config, the helper/override JSON, and the low-stock
  repository test. Added certification notes to Prettier ignores, consistent
  with the existing learning-doc exclusion. No certification content changed.
- Fixed the migration-runner test's stale expected schema target: index 4,
  `0004_massive_anthem`, matching the committed journal and SQL migration.
  Application/migration implementation was not changed.
- `npm run lint`: passed. `npm run format:check`: passed after the scoped
  formatting fixes. `npm run build`: passed for every workspace with a build
  script, including the production frontend bundle.
- All 68 backend/shared unit tests passed across 17 source files, including
  the previously excluded migration-runner/storage tests. All 14 frontend
  tests passed across three files. No database suite was silently counted as
  passing or skipped inside a claimed full-suite run.
- Initial localhost-test and frontend temporary-file failures were local
  execution restrictions; reruns with normal local access passed. Backend
  unit verification used dummy AWS credentials; no AWS test calls or email.
- Docker Linux engine is stopped. The five database test files and backend
  container build were not executed in this session. No local DB/container
  was started, and persistent local development volumes were untouched.

### Test inventory for the first PR workflow

| Group | Source files | Prerequisites / coverage |
| --- | ---: | --- |
| API unit | 4 | Migration metadata, operational HTTP, product-image service and storage; local/mocked dependencies |
| Worker unit | 11 | Queue/delivery/outbox adapters, routing, events, SES and reporting; mocked dependencies |
| Shared unit | 2 | Config and event contracts; mocked dependencies |
| Frontend unit | 3 | jsdom/Vitest; mocked HTTP |
| API database integration | 2 | Product/order repositories; disposable migrated PostgreSQL |
| Worker database integration | 3 | Job/outbox/low-stock repositories; same disposable migrated PostgreSQL, serialize suites |

API's current npm test glob still excludes migration-runner/storage files.
Session 2 must fix test discovery or provide explicit complete test entry
points, with separate unit and database commands. Do not merely copy the
existing `npm test` into Actions and claim complete coverage. Database jobs
must apply committed migrations to their disposable database before tests;
the AWS migration runner requires TLS and is not directly interchangeable
with the existing local Drizzle migration command.

### First PR workflow design — reviewed next with the learner

| Job | Work | Authority / dependency |
| --- | --- | --- |
| Source checks | Locked install, type checks, lint, formatting | Read repository contents only |
| Unit tests | Explicit complete backend/shared/frontend test discovery | No AWS credentials, no live notifications |
| Database tests | Disposable PostgreSQL service, migrations, all five repository suites | Local CI test data only; bounded timeout |
| Build/security | Production builds, backend container build, artifact/credential checks and vulnerability scan | Requires successful checks/tests; no ECR push or deployment |

Trigger with `pull_request`, not `pull_request_target`. Use `contents: read`,
no `id-token: write`, no environment secrets or AWS authentication, immutable
action references, `persist-credentials: false`, bounded job timeouts and
per-PR concurrency/cancellation. Job logs must expose failing checks without
printing environment dumps, credentials, state or saved Terraform plans.
The CI database is ephemeral; cleanup is service-container removal, without
using the persistent development Compose volume. Protect the branch only
after stable named checks exist, under a separately reviewed GitHub change.

No workflow file has been created, published or executed. Exact action commit
references were read for planning; resolve/review them again when authoring.
Image publication/OIDC/deployment and the required clean-deployment/rollback
gates remain later work. Session 1 does not establish production readiness.

Final `npm run check` passed (all workspace type checks, lint and formatting).
Read-only AWS close-out verified account 992382645171, zero project ECS runtime,
RDS/load balancers/endpoints/active NAT/EIP/schedules and project ENIs, with
CloudFront Deployed/disabled. No cleanup mutation was needed. Runtime cleanup
VERIFIED; overall cleanup PARTIAL for the previously inventoried retained set.
Technical preparation completed around 19:21 IST, within the 50-minute bound.
Session 1 is COMPLETE for the agreed local-preparation and workflow-design
scope. The learner correctly explained that migrations establish the schema
before tests, then confirmed the disposable PostgreSQL -> migrations -> tests
sequence. Test-discovery gaps and PR validation without AWS authority were
explained; independent recall of those concepts is not claimed and no
confidence score is inferred. Session 2 implements complete test entry points
and the PR workflow, including the five database suites and container/security
checks that were not run in Session 1. No Phase 10 deployment or full-phase
completion is claimed.

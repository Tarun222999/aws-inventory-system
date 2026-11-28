# Phase 10 runtime health and recovery

Status: authored and locally tested on November 28, 2026. Not dispatched or
verified live. Account 992382645171; runtime Region ap-south-1. Frontend delivery
is still pending. Do not treat these draft workflows as an approved live window.

Validation: 239 deployment-protection tests pass, plus repository type/lint/
format checks and Actionlint workflow structure/expressions. AWS responses are
simulated; live provider/runner compatibility and a failure rehearsal remain
unverified. ShellCheck/Python action integrations were not available locally.

## Delivery behavior

The protected deployment applies the approved bootstrap plan at zero tasks,
verifies the definitions/DB secret, runs migrations and verifies their task
cleanup, then validates and applies a three-service activation plan. Backend
health checks verify stable services, running task image/network identity,
healthy ALB routing, HTTPS readiness and a processed test order. Test data is
created only in the explicitly disposable runtime DB. Health verification does
not prove frontend functionality or rollback behavior for an existing release.

Live dispatch requires plan_only=false and confirm_disposable_database=true,
plus protected-environment approval. That flag authorizes deleting the runtime
DB and its test data without a final snapshot if deployment fails. It does not
replace the cost checklist, fresh time/cost review, or review of the exact plan.
Do not reuse an expired manual apply approval. Plan-only mode remains the default.

Failed/cancelled deployment attempts trigger scoped cleanup after bootstrap
apply has been attempted, where the runner remains available. Earlier failures
do not create runtime and do not trigger deletion. Failure status remains a
failure even when cleanup succeeds. Health success leaves runtime active;
run cleanup before ending the approved session. There is no scheduled watchdog.

## Protected cleanup workflow

After review and merge to main, start the separate workflow for successful
session close-out or failed-run recovery. First review the cost checklist and
confirm that all data in the runtime DB is disposable. Do not run it for any
database whose data must be preserved.

```powershell
gh workflow run cleanup-runtime.yml `
  --repo Tarun222999/aws-inventory-system `
  --ref main `
  --field confirm_disposable_database=true

gh run list --repo Tarun222999/aws-inventory-system `
  --workflow cleanup-runtime.yml --limit 3
```

Approve the learning-runtime environment for the selected cleanup run. Watch
that exact run ID in Actions; do not assume the newest run belongs to your
request if another operator dispatched one. The workflow shares concurrency
group learning-runtime with deployment, so they cannot modify runtime together.
Never cancel a running cleanup to make room for deployment.

Cleanup checks the scoped AWS identity, scales the three project services to
zero and stops known standalone runtime tasks. It validates a saved destroy
plan limited to the reviewed runtime resources, including the disposable DB.
It leaves foundation/data/delivery Terraform roots, ECR images, private S3
objects, queues, certificates, IAM and state intact. It does not delete unknown
snapshots or silently adopt orphaned resources. A blocked destroy still stops
known compute where possible and reports incomplete cleanup.

## Read the verification summary

Runtime VERIFIED requires empty managed runtime state plus independent AWS/DNS
checks for services/tasks, DB, snapshots/backups, ALB/target group, app/ALB/DB
security-group ENIs, runtime logs, captured RDS-managed secret ARNs and the
API-origin CNAME. Any permission/read error or remaining resource blocks that
result. Terraform success alone is insufficient. Inactive task-definition
revisions and the empty retained cluster are metadata, not running compute.

Overall status remains PARTIAL because documented foundation, ECR images,
objects and versioned state remain intentionally retained and can incur storage
or request costs. Their review is December 4, 2026 or next AWS session sooner;
review before extending. Re-verify retained resources separately at session
close and record actual runtime/retention evidence in COST-SAFETY-CHECKLIST.md.
The workflow has no permission to commit a cost-ledger update on your behalf.

NOT VERIFIED means billing may continue. A runner disappearing, forced
cancellation, expired credentials, provider failure or AWS resource existing
without a state record can defeat automatic cleanup. Retry the protected
cleanup workflow and inspect AWS. State gaps/untracked resources require
reviewed reconciliation; do not use state rm, broad deletion or final-snapshot
deletion to make the verification look successful.

If destroy fails, cleanup attempts to stop only the exact tagged runtime DB.
STOPPED is separately verified when possible. Storage/backup costs remain,
and RDS can restart within seven days. Record the actual stop/restart deadline
immediately and finish deletion or arrange a reviewed next session. DELETING,
STOPPING or a stop request being accepted are not absence/STOPPED verification.
ALB charges may also remain if destruction failed.

## Emergency recovery if Actions is unavailable

Follow the full emergency procedure in COST-SAFETY-CHECKLIST.md. These commands
are stop-only assistance, not proof of cleanup or authorization to delete
persistent data. Confirm the account first; inspect each result and stop if a
command fails.

```powershell
$runtimeIdentity = aws sts get-caller-identity `
  --profile aws-learning --region ap-south-1 | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $runtimeIdentity.Account -ne '992382645171') {
  throw 'Wrong or unverified AWS identity'
}

$runtimeCluster = 'order-platform-phase4-cluster'
foreach ($runtimeService in @('api', 'worker', 'publisher')) {
  aws ecs update-service --profile aws-learning --region ap-south-1 `
    --cluster $runtimeCluster `
    --service "order-platform-phase9-$runtimeService" --desired-count 0 `
    --query 'service.{name:serviceName,desired:desiredCount,running:runningCount,pending:pendingCount}'
  if ($LASTEXITCODE -ne 0) { throw 'Inspect service state before continuing' }
}

aws ecs list-tasks --profile aws-learning --region ap-south-1 `
  --cluster $runtimeCluster

aws rds describe-db-instances --profile aws-learning --region ap-south-1 `
  --db-instance-identifier order-platform-phase9-postgres `
  --query 'DBInstances[0].{arn:DBInstanceArn,status:DBInstanceStatus}'
```

Inspect remaining task ARNs and their definition/cluster before stopping only
the verified project runtime tasks. Inspect the exact DB ARN/status before
requesting its stop. The emergency procedure also covers load balancers,
addresses, schedules and other services; use reviewed cleanup for deletion.
Re-run service/task/DB/network checks until state is verified. Budget alerts
and signing out do not prove billing stopped. Mark unresolved cleanup NOT
VERIFIED, list remaining resources/costs and obtain help rather than guessing.

## Reference contracts

- [ECS service inspection](https://docs.aws.amazon.com/AmazonECS/latest/APIReference/API_DescribeServices.html)
- [ECS task inspection](https://docs.aws.amazon.com/AmazonECS/latest/APIReference/API_DescribeTasks.html)
- [RDS automated backups, including deleted instances](https://docs.aws.amazon.com/AmazonRDS/latest/APIReference/API_DescribeDBInstanceAutomatedBackups.html)
- [RDS-managed secret lifecycle](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-secrets-manager.html)
- [Terraform destroy planning](https://developer.hashicorp.com/terraform/cli/commands/plan#destroy-mode)

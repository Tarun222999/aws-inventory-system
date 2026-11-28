# Supervised app video demo

Prepared November 28, 2026 for account 992382645171, runtime Region ap-south-1
and the existing global CloudFront distribution EY6998IJC3CMS. No live window
or paid-resource/data-deletion approval is granted by this document.

## Frontend readiness

The production build is staged locally at
`.artifacts/video-frontend/f6501101c6dd/site/`, with release metadata and
SHA256SUMS beside it. Its source is merged main
f6501101c6dd5914bf5aa66806665e9a9d494282. Frontend/root dependency files have no
tracked differences from backend source fe49fea45ab98648c8e75cf40f7be1602f1accbb.
The source commits differ; this is a supervised source-equivalence check, not
an immutable frontend CI artifact contract.

Three retained objects in private bucket
order-platform-phase8-frontend-992382645171 were downloaded read-only and
matched the new build's SHA256 values exactly:

- assets/index-BIgNoBro.js: 207,694 bytes
- assets/index-ne3Eu0rz.css: 8,455 bytes
- index.html: 588 bytes

Total: 216,737 bytes. No upload, object overwrite or deletion is needed while
those hashes remain valid. API base is /api; CloudFront already routes that
path to the protected HTTPS API origin. The private origin verification header
belongs in CloudFront/Terraform state, never in the frontend bundle or video.
Re-verify objects if the build or bucket contents change before the demo.

## Prepare the enable plan

Run this from the repository in your own PowerShell terminal. The helper checks
the AWS account, prompts for the Cloudflare token with hidden input if needed,
initializes the existing data-root backend, creates a fresh plan and checks it.
It restores previous environment settings afterward. Use a token scoped to
tarunapps.com with Zone Read and DNS Read; do not send the token in chat.
GitHub's stored token cannot be retrieved as plaintext by this session.
Copy only the token secret, without quotes, a Bearer prefix or the example curl
command. The helper trims surrounding whitespace, rejects embedded whitespace/
control or non-ASCII characters, and verifies DNS read access before Terraform.

If hidden terminal paste arrives malformed, use the opt-in clipboard input
mode below. Start the command first; when it pauses, use Cloudflare's Copy
button for the token, return to PowerShell and press Enter WITHOUT pasting.
The helper reads the clipboard only in this explicit mode and never displays
its contents. Copying the command after copying the token would replace the
clipboard contents, which is why the helper waits before reading it.

```powershell
.\scripts\plan-frontend-toggle.ps1 -Mode enable -TokenFromClipboard
```

Malformed-input errors show only length/character-category counts, not token
characters. Keep the clipboard/token private; share only those counts if input
is still rejected. This mode still plans only and restores prior environment.

```powershell
.\scripts\plan-frontend-toggle.ps1 -Mode enable
```

The expected resource change is only
aws_cloudfront_distribution.frontend.enabled: false to true:
0 to add, 1 to change, 0 to destroy. No retained bucket, DNS, queue, certificate,
origin, TLS or WAF change is acceptable. The guard permits only selected
read-only CloudFront summaries to become unknown. Any drift or other change
must be reviewed rather than bypassing the guard.

Keep the generated binary plan and JSON private under the ignored .artifacts
directory. Raw JSON includes the private origin header; do not paste it in chat
or attach it to a public PR. Share only the Terraform resource-count summary,
the guard's success line and plan fingerprint. The helper never applies plans.
It can make state-backend/metadata requests and use the normal temporary lock;
it does not start runtime or change CloudFront. S3 request charges remain part
of the existing retained-state cost model.

## Live demo sequence, after separate approval

1. Refresh AWS identity/inventory, CloudFront/WAF subscription, pricing and the
   cost checklist; agree on a bounded demo/cleanup window and disposable DB data.
2. Verify main CI and prepare the backend plan through Actions. Review/approve
   that exact plan before bootstrap, migration, activation and backend health.
3. Recheck the frontend plan/fingerprint and object hashes; apply the exact
   reviewed enable plan only after backend health. If state changed, regenerate
   and review a fresh plan. Wait for CloudFront Deployed/Enabled=true.
4. Test stockroom.tarunapps.com in a real browser, including product creation,
   an order, its total, processing status and inventory change. Prepare demo
   products deliberately; keep account consoles/credentials out of the video.
5. Record the application flow. A backend-only health result is not proof of
   frontend success. Any browser failure requires investigation/cleanup.

No distribution ownership migration or GitHub frontend IAM expansion is used
for this supervised demo. Frontend automation remains later Phase 10 work.

## Prepare disable only against current enabled state

Do not save a disable plan before enabling and expect to apply it afterward.
Terraform saved plans belong to a particular state snapshot and can go stale.
After the demo, create and validate a fresh disable plan:

```powershell
.\scripts\plan-frontend-toggle.ps1 -Mode disable
```

Review and apply that exact fresh plan, then verify CloudFront reports
Deployed/Enabled=false. Only then invoke the protected backend cleanup workflow
and inspect its AWS/DNS absence checks. Keep the private frontend objects,
images, foundation and versioned state under their documented retention review.
If either disable or cleanup fails, mark the result NOT VERIFIED and follow
the emergency procedure; neither signing out nor a workflow ending stops cost.
Record actual results and remaining resources/costs in COST-SAFETY-CHECKLIST.md.

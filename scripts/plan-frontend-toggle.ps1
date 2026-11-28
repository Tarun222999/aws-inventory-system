[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('enable', 'disable')]
  [string]$Mode,

  [string]$AwsProfileName = 'aws-learning',

  [switch]$TokenFromClipboard
)

$ErrorActionPreference = 'Stop'
$frontendRepository = Split-Path -Parent $PSScriptRoot
$frontendOldAwsProfile = $env:AWS_PROFILE
$frontendOldToken = $env:CLOUDFLARE_API_TOKEN
$frontendSecureToken = $null
$frontendEnabled = if ($Mode -eq 'enable') { 'true' } else { 'false' }

Push-Location -LiteralPath $frontendRepository
try {
  $frontendAccount = aws sts get-caller-identity --profile $AwsProfileName `
    --region ap-south-1 --query Account --output text
  if ($LASTEXITCODE -ne 0 -or $frontendAccount.Trim() -ne '992382645171') {
    throw 'AWS identity is unverified. Sign in to aws-learning and retry.'
  }

  $env:AWS_PROFILE = $AwsProfileName
  if ($TokenFromClipboard) {
    $frontendClipboardReady = Read-Host 'Copy the token with Cloudflare Copy now, return here and press Enter WITHOUT pasting' -AsSecureString
    if ($null -ne $frontendClipboardReady) { $frontendClipboardReady.Dispose() }
    try { $env:CLOUDFLARE_API_TOKEN = Get-Clipboard -Raw -ErrorAction Stop }
    catch { throw 'Clipboard could not be read. No token value was displayed and no plan was generated.' }
  }
  elseif ([string]::IsNullOrWhiteSpace($env:CLOUDFLARE_API_TOKEN)) {
    $frontendSecureToken = Read-Host 'Cloudflare read-only planning token (hidden; do not paste in chat)' -AsSecureString
    $env:CLOUDFLARE_API_TOKEN = [System.Net.NetworkCredential]::new('', $frontendSecureToken).Password
  }
  if ([string]::IsNullOrWhiteSpace($env:CLOUDFLARE_API_TOKEN)) {
    throw 'A Cloudflare planning token is required. No plan was generated.'
  }

  # Clipboard copies can contain surrounding newlines. Never log the value.
  $env:CLOUDFLARE_API_TOKEN = $env:CLOUDFLARE_API_TOKEN.Trim()
  if ($env:CLOUDFLARE_API_TOKEN -notmatch '^[A-Za-z0-9._~+/=-]+$') {
    $frontendBadCharacters = [regex]::Matches($env:CLOUDFLARE_API_TOKEN, '[^A-Za-z0-9._~+/=-]').Count
    $frontendControlCharacters = [regex]::Matches($env:CLOUDFLARE_API_TOKEN, '[\x00-\x1F\x7F]').Count
    $frontendUnicodeCharacters = [regex]::Matches($env:CLOUDFLARE_API_TOKEN, '[^\x00-\x7F]').Count
    throw "Malformed token input (length=$($env:CLOUDFLARE_API_TOKEN.Length), unexpected=$frontendBadCharacters, controls=$frontendControlCharacters, nonASCII=$frontendUnicodeCharacters). Copy only the single-line secret. No token characters were displayed; no plan was generated."
  }

  # Check the required read access before the slower Terraform initialization.
  try {
    $frontendDnsCheck = Invoke-RestMethod `
      -Uri 'https://api.cloudflare.com/client/v4/zones/519fbc35cfb537c354db08f3e2323bb3/dns_records?per_page=1' `
      -Headers @{ Authorization = "Bearer $env:CLOUDFLARE_API_TOKEN" } `
      -Method Get -TimeoutSec 20 -ErrorAction Stop -Verbose:$false -Debug:$false
    if ($frontendDnsCheck.success -ne $true) { throw 'Planning access was not verified.' }
  }
  catch {
    throw 'Cloudflare planning access failed. Check the API token and DNS Read permission for tarunapps.com. No plan was generated.'
  }
  Write-Output 'Cloudflare planning access verified.'

  & terraform '-chdir=infrastructure/terraform/data' init `
    '-input=false' '-lockfile=readonly' '-no-color'
  if ($LASTEXITCODE -ne 0) { throw 'Frontend Terraform initialization failed.' }

  $frontendDirectory = Join-Path $frontendRepository '.artifacts/video-frontend'
  New-Item -ItemType Directory -Path $frontendDirectory -Force | Out-Null
  $frontendStamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfffZ')
  $frontendPlanPath = Join-Path $frontendDirectory "frontend-$Mode-$frontendStamp.tfplan"
  $frontendJsonPath = "$frontendPlanPath.json"
  $frontendPlanArgs = @(
    '-chdir=infrastructure/terraform/data', 'plan', '-input=false',
    '-lock-timeout=60s', '-no-color', "-var=frontend_enabled=$frontendEnabled",
    "-out=$frontendPlanPath"
  )
  & terraform @frontendPlanArgs
  if ($LASTEXITCODE -ne 0) { throw 'Frontend plan failed. Do not apply any saved plan.' }

  # Never echo raw JSON: it contains the private origin verification header.
  $frontendRawJson = & terraform '-chdir=infrastructure/terraform/data' show '-json' $frontendPlanPath
  if ($LASTEXITCODE -ne 0) { throw 'Frontend plan inspection failed.' }
  [IO.File]::WriteAllText($frontendJsonPath, ($frontendRawJson -join [Environment]::NewLine), [Text.UTF8Encoding]::new($false))
  & node 'scripts/validate-frontend-toggle.mjs' $frontendJsonPath $Mode
  if ($LASTEXITCODE -ne 0) { throw 'Frontend guard rejected this plan. Do not apply; review it privately.' }

  $frontendFingerprint = (Get-FileHash -Algorithm SHA256 -LiteralPath $frontendPlanPath).Hash.ToLowerInvariant()
  Write-Output "Verified plan file: $frontendPlanPath"
  Write-Output "Plan SHA256: $frontendFingerprint"
  Write-Output 'PLAN ONLY: no apply, object upload or resource update was performed.'
}
finally {
  $env:AWS_PROFILE = $frontendOldAwsProfile
  $env:CLOUDFLARE_API_TOKEN = $frontendOldToken
  if ($null -ne $frontendSecureToken) { $frontendSecureToken.Dispose() }
  Pop-Location
}

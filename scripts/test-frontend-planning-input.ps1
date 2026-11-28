$ErrorActionPreference = 'Stop'
$frontendHelper = Join-Path (Get-Location) 'scripts/plan-frontend-toggle.ps1'
$originalToken = $env:CLOUDFLARE_API_TOKEN
$originalAwsProfile = $env:AWS_PROFILE
$script:testCount = 0

# All external operations are mocked. No token/API/terraform access occurs.
function aws { $global:LASTEXITCODE = 0; '992382645171' }
function Read-Host {
  if ($global:frontendTestPromptValue -eq '') { return [Security.SecureString]::new() }
  ConvertTo-SecureString -String $global:frontendTestPromptValue -AsPlainText -Force
}
function Get-Clipboard {
  $global:frontendTestClipboardCalls++
  $global:frontendTestClipboardValue
}
function Invoke-RestMethod {
  $global:frontendTestRestCalls++
  if ($global:frontendTestDenyDns) { throw 'mock-private-provider-error' }
  if ($env:CLOUDFLARE_API_TOKEN -ne $global:frontendTestExpectedToken) { throw 'Mock saw unnormalized input' }
  @{ success = $true }
}
function terraform {
  $global:frontendTestTerraformCalls++
  if ($env:CLOUDFLARE_API_TOKEN -ne $global:frontendTestExpectedToken) { throw 'Mock saw unnormalized input' }
  throw 'TEST_TERRAFORM_REACHED'
}

function Test-InputCase {
  param([string]$Label, [AllowNull()][string]$InputToken, [string]$Expected,
    [bool]$Accepted, [bool]$DenyDns = $false, [string]$Prompt = '',
    [bool]$UseClipboard = $false, [string]$ClipboardValue = '')
  $env:CLOUDFLARE_API_TOKEN = $InputToken
  $env:AWS_PROFILE = 'local-test-original-profile'
  $global:frontendTestExpectedToken = $Expected
  $global:frontendTestPromptValue = $Prompt
  $global:frontendTestDenyDns = $DenyDns
  $global:frontendTestRestCalls = 0
  $global:frontendTestTerraformCalls = 0
  $global:frontendTestClipboardCalls = 0
  $global:frontendTestClipboardValue = $ClipboardValue
  $caught = $null
  try { & $frontendHelper -Mode enable -AwsProfileName 'local-test-profile' -TokenFromClipboard:$UseClipboard | Out-Null }
  catch { $caught = $_.Exception.Message }
  if ($null -eq $caught) { throw "$Label unexpectedly completed" }
  if ($Accepted) {
    if ($caught -ne 'TEST_TERRAFORM_REACHED' -or $global:frontendTestTerraformCalls -ne 1 -or $global:frontendTestRestCalls -ne 1) { throw "$Label did not reach mocked Terraform correctly" }
  }
  else {
    if ($global:frontendTestTerraformCalls -ne 0) { throw "$Label reached Terraform" }
    if (-not $DenyDns -and $global:frontendTestRestCalls -ne 0) { throw "$Label reached DNS preflight" }
    if ($caught.Contains('mock-private-provider-error')) { throw "$Label leaked provider details" }
    if ($InputToken -and $caught.Contains($InputToken)) { throw "$Label leaked input" }
  }
  if ($env:CLOUDFLARE_API_TOKEN -ne $InputToken -and -not ([string]::IsNullOrEmpty($env:CLOUDFLARE_API_TOKEN) -and [string]::IsNullOrEmpty($InputToken))) { throw "$Label failed token restoration" }
  if ($env:AWS_PROFILE -ne 'local-test-original-profile') { throw "$Label failed profile restoration" }
  if ($global:frontendTestClipboardCalls -ne [int]$UseClipboard) { throw "$Label used clipboard without opt-in or failed to read it" }
  $script:testCount++
  Write-Output "Passed: $Label"
}

try {
  Test-InputCase 'surrounding whitespace' "  local_test.token-1`r`n" 'local_test.token-1' $true
  Test-InputCase 'embedded newline' "local_test`nsecond" '' $false
  Test-InputCase 'embedded tab' "local_test`tsecond" '' $false
  Test-InputCase 'non-ASCII invisible character' ('local_test' + [char]0x200B) '' $false
  Test-InputCase 'quotes' '"local_test"' '' $false
  Test-InputCase 'Bearer prefix' 'Bearer local_test' '' $false
  Test-InputCase 'curl command' 'curl https://example.invalid' '' $false
  Test-InputCase 'DNS denied' 'local_test.token-1' 'local_test.token-1' $false $true
  Test-InputCase 'hidden prompt input' $null 'local_test.token-1' $true $false " local_test.token-1`r`n"
  Test-InputCase 'empty hidden input' $null '' $false
  Test-InputCase 'opt-in clipboard normalization' 'old env value' 'local_test.token-1' $true $false '' $true " local_test.token-1`r`n"
  Test-InputCase 'malformed clipboard rejected' 'old-env' '' $false $false '' $true "local_test`nsecond"
  Test-InputCase 'literal control key rejected' ([string][char]0x16) '' $false
  Write-Output "$script:testCount isolated input/error/restoration checks passed; no network or AWS commands executed."
}
finally {
  $env:CLOUDFLARE_API_TOKEN = $originalToken
  $env:AWS_PROFILE = $originalAwsProfile
}

<#
.SYNOPSIS
  Write the API's secret values into Secrets Manager for one environment (Windows).

.DESCRIPTION
  The PowerShell twin of scripts/set-secrets.sh, for Windows PowerShell 5.1 and later.
  Prompts for each value with hidden input and stores all five as one JSON secret in the
  secret Terraform created (output api_secret_name). Leave a prompt empty to keep what is
  already stored. For JWT_SECRET, type  generate  to have a new random one made.

  Values are never echoed, never put on a command line, and never kept on disk: the JSON
  goes to a temporary file readable only by you for the one aws call, and is deleted.

.EXAMPLE
  cd deploy\aws
  .\scripts\windows\set-secrets.ps1 -Env dev
#>
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('dev', 'test', 'prod')]
    [string]$Env
)

# Native tools report through exit codes; "Stop" would turn their stderr into exceptions.
$ErrorActionPreference = 'Continue'

# Every new PowerShell window starts without the profile; say so instead of failing deep inside terraform
if ([string]::IsNullOrWhiteSpace($env:AWS_PROFILE) -and [string]::IsNullOrWhiteSpace($env:AWS_ACCESS_KEY_ID)) {
    throw 'No AWS profile in this window. Run:  $env:AWS_PROFILE = "lms"   and then this script again.'
}

$envDir = Join-Path $PSScriptRoot "..\..\envs\$Env" | Resolve-Path | Select-Object -ExpandProperty Path

function Get-TfOutput([string]$Name) {
    $v = & terraform "-chdir=$envDir" output -raw $Name
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($v)) {
        throw "terraform output $Name failed in $envDir. Has 'terraform apply' run for ${Env}?"
    }
    return $v.Trim()
}

function ConvertFrom-Secure([Security.SecureString]$s) {
    $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
}

function New-RandomSecret {
    $bytes = New-Object byte[] 48
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [Convert]::ToBase64String($bytes)
}

$secretName = Get-TfOutput 'api_secret_name'
$region = Get-TfOutput 'region'
Write-Host "Secret: $secretName ($region)"

# current values, so an empty answer keeps them
$current = @{}
$raw = & aws secretsmanager get-secret-value --region $region --secret-id $secretName --query SecretString --output text 2>$null
if ($LASTEXITCODE -eq 0 -and $raw -and $raw -ne 'None') {
    ($raw | Out-String | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $current[$_.Name] = [string]$_.Value }
}
$raw = $null

$keys = 'JWT_SECRET', 'MONGODB_URI', 'BOOTSTRAP_PASSWORD', 'SMTP_PASSWORD', 'CF_STREAM_PRIVATE_KEY'
$values = [ordered]@{}
foreach ($k in $keys) {
    $has = $current.ContainsKey($k) -and $current[$k] -ne ''
    $hint = if ($has) { 'set; Enter keeps it' } else { 'empty' }
    if ($k -eq 'JWT_SECRET') { $hint = if ($has) { "$hint; type generate for a new one" } else { 'Enter or generate makes a new random one' } }
    $v = ConvertFrom-Secure (Read-Host -AsSecureString "$k ($hint)")
    if ($k -eq 'JWT_SECRET') { $v = $v.Trim() }
    if ($v -eq '' -and $has) { $v = $current[$k] }
    # nothing stored yet and nothing typed, or "generate": make one rather than refuse
    if ($k -eq 'JWT_SECRET' -and ($v -eq 'generate' -or $v -eq '')) { $v = New-RandomSecret; Write-Host '  a new random JWT_SECRET was generated' }
    $values[$k] = $v
}
$current = $null

if ($values['JWT_SECRET'].Length -lt 32) {
    throw 'JWT_SECRET must be at least 32 characters (the API refuses to start otherwise). Type generate.'
}
if ($values['MONGODB_URI'] -notmatch '^mongodb(\+srv)?://') {
    throw 'MONGODB_URI must start with mongodb:// or mongodb+srv://'
}

$tmp = [IO.Path]::GetTempFileName()
try {
    # UTF-8 without a byte order mark: a BOM would become part of the secret's JSON
    [IO.File]::WriteAllText($tmp, ($values | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding $false))
    $null = & aws secretsmanager put-secret-value --region $region --secret-id $secretName --secret-string "file://$tmp" --query VersionId --output text
    if ($LASTEXITCODE -ne 0) { throw 'aws secretsmanager put-secret-value failed (see the message above).' }
}
finally {
    Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
    $values = $null
}

Write-Host "Stored $($keys.Count) keys in $secretName."
Write-Host "A running task reads secrets only when it starts: roll the API again to pick up a change."

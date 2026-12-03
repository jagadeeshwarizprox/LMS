<#
.SYNOPSIS
  Put images that GitHub Actions has pushed into service (Windows).

.DESCRIPTION
  1. Checks each tag exists in this environment's ECR repository.
  2. Writes envs/<env>/image.auto.tfvars, keeping the tag of any part not being rolled.
  3. Runs terraform plan and shows it.
  4. Applies ONLY after you type yes. Anything else puts the old file back and stops.
  5. Waits for ECS to report each rolled service stable, then checks the site and the API.

  -Parts api   the API only (default)
  -Parts web   the site container only (environments without a domain / CloudFront)
  -Parts both  both, with the same tag

  Commit envs/<env>/image.auto.tfvars afterwards: it records which images run.

.EXAMPLE
  cd deploy\aws
  .\scripts\windows\roll-api.ps1 -Env dev -Tag 1a2b3c4 -Parts both
#>
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('dev', 'test', 'prod')]
    [string]$Env,

    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$')]
    [string]$Tag,

    [ValidateSet('api', 'web', 'both')]
    [string]$Parts = 'api'
)

$ErrorActionPreference = 'Continue'

# Every new PowerShell window starts without the profile; say so instead of failing deep inside terraform
if ([string]::IsNullOrWhiteSpace($env:AWS_PROFILE) -and [string]::IsNullOrWhiteSpace($env:AWS_ACCESS_KEY_ID)) {
    throw 'No AWS profile in this window. Run:  $env:AWS_PROFILE = "lms"   and then this script again.'
}

$envDir = Join-Path $PSScriptRoot "..\..\envs\$Env" | Resolve-Path | Select-Object -ExpandProperty Path
$autoVars = Join-Path $envDir 'image.auto.tfvars'
$planFile = Join-Path $envDir 'roll.tfplan'

function Get-TfOutput([string]$Name, [switch]$AllowEmpty) {
    $v = & terraform "-chdir=$envDir" output -raw $Name
    if ($LASTEXITCODE -ne 0) { throw "terraform output $Name failed in $envDir. Has 'terraform apply' run for ${Env}?" }
    if (-not $AllowEmpty -and [string]::IsNullOrWhiteSpace($v)) { throw "terraform output $Name is empty for $Env." }
    if ($null -eq $v) { return '' }
    return ([string]$v).Trim()
}

function Write-Lf([string]$Path, [string]$Text) {
    [IO.File]::WriteAllText($Path, ($Text -replace "`r`n", "`n"), (New-Object Text.UTF8Encoding $false))
}

function Test-Image([string]$RepoUrl, [string]$What) {
    $name = $RepoUrl.Substring($RepoUrl.IndexOf('/') + 1)
    Write-Host "== $Env : checking $name`:$Tag exists ($What)"
    $null = & aws ecr describe-images --region $region --repository-name $name --image-ids "imageTag=$Tag" --output text
    if ($LASTEXITCODE -ne 0) {
        throw "Image tag $Tag is not in $name. Run the 'AWS publish' workflow for $Env first and use the tag it prints."
    }
}

$rollApi = $Parts -ne 'web'
$rollWeb = $Parts -ne 'api'

$region = Get-TfOutput 'region'
$cluster = Get-TfOutput 'ecs_cluster_name'
$siteUrl = Get-TfOutput 'site_url'
$apiUrl = Get-TfOutput 'api_url'
$webRepo = Get-TfOutput 'web_ecr_repository_url' -AllowEmpty

if ($rollWeb -and $webRepo -eq '') {
    throw "$Env serves the site from S3 + CloudFront, not a container: publish it with the workflow (parts frontend). Use -Parts api here."
}
if ($rollApi) { Test-Image (Get-TfOutput 'ecr_repository_url') 'API' }
if ($rollWeb) { Test-Image $webRepo 'site' }

# what runs now, so a part that is not being rolled keeps its tag
$previous = $null
$current = @{ image_tag = 'latest'; api_desired_count = '0'; web_image_tag = 'latest'; web_desired_count = '0' }
if (Test-Path $autoVars) {
    $previous = [IO.File]::ReadAllText($autoVars)
    foreach ($line in ($previous -split "`n")) {
        if ($line -match '^\s*([a-z_]+)\s*=\s*"?([^"\s]+)"?') { $current[$Matches[1]] = $Matches[2] }
    }
}
if ($rollApi) { $current.image_tag = $Tag; $current.api_desired_count = '1' }
if ($rollWeb) { $current.web_image_tag = $Tag; $current.web_desired_count = '1' }

$stamp = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
$body = @"
# written by scripts/windows/roll-api.ps1 on $stamp; commit this file
image_tag         = "$($current.image_tag)"
api_desired_count = $($current.api_desired_count)
"@
if ($webRepo -ne '') {
    $body += @"

web_image_tag     = "$($current.web_image_tag)"
web_desired_count = $($current.web_desired_count)
"@
}
Write-Lf $autoVars ($body + "`n")

$applied = $false
try {
    Write-Host "== terraform plan (nothing changes yet)"
    & terraform "-chdir=$envDir" plan -input=false '-out=roll.tfplan'
    if ($LASTEXITCODE -ne 0) { throw 'terraform plan failed (see above).' }

    Write-Host ''
    Write-Host 'Read the plan above. Expected: the task definition of each part you are rolling is'
    Write-Host 'replaced with the new image and its ECS service is updated in place. Nothing else'
    Write-Host 'should be destroyed except old task definition revisions.'
    $answer = Read-Host "Type yes to apply this plan to $Env"
    if ($answer -cne 'yes') { Write-Host 'Not applied.'; return }

    & terraform "-chdir=$envDir" apply -input=false roll.tfplan
    if ($LASTEXITCODE -ne 0) { throw 'terraform apply failed (see above).' }
    $applied = $true
}
finally {
    Remove-Item -LiteralPath $planFile -Force -ErrorAction SilentlyContinue
    if (-not $applied) {
        if ($null -ne $previous) { Write-Lf $autoVars $previous } else { Remove-Item -LiteralPath $autoVars -Force -ErrorAction SilentlyContinue }
        Write-Host "image.auto.tfvars was put back as it was."
    }
}

$services = @()
if ($rollApi) { $services += (Get-TfOutput 'ecs_service_name') }
if ($rollWeb) { $services += (Get-TfOutput 'web_service_name') }
Write-Host "== waiting for ECS to report $($services -join ' and ') stable (a few minutes)"
& aws ecs wait services-stable --region $region --cluster $cluster --services $services
if ($LASTEXITCODE -ne 0) {
    Write-Host 'ECS did not settle. Look at the logs:'
    Write-Host "  aws logs tail $(Get-TfOutput 'api_log_group') --region $region --since 15m"
    exit 1
}

$failed = $false
foreach ($check in @(@{ Name = 'API health'; Url = "$apiUrl/api/health" }, @{ Name = 'site'; Url = "$siteUrl/" })) {
    try {
        $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 $check.Url
        Write-Host "ok    $($check.Name): $($check.Url) ($($r.StatusCode))"
    }
    catch {
        Write-Host "FAIL  $($check.Name): $($check.Url) ($($_.Exception.Message))"
        $failed = $true
    }
}
if ($failed) { exit 1 }
Write-Host "Running $Tag ($Parts) in $Env at $siteUrl. Commit envs\$Env\image.auto.tfvars."

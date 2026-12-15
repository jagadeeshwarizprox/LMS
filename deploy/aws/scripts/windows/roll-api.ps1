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

  Two steps instead of the typed yes, for running it from a tool with no keyboard:
  -PlanOnly     steps 1-3, then stops with the plan saved (roll.tfplan) and a summary of
                every resource it changes. Nothing is applied.
  -ApplyPlan    applies exactly that saved plan (same -Env, -Tag and -Parts), then step 5.
                Terraform refuses a plan made stale by any change since.
  -DiscardPlan  throws the saved plan away and puts image.auto.tfvars back.

.EXAMPLE
  cd deploy\aws
  .\scripts\windows\roll-api.ps1 -Env dev -Tag 1a2b3c4 -Parts both

.EXAMPLE
  .\scripts\windows\roll-api.ps1 -Env dev -Tag 1a2b3c4 -Parts both -PlanOnly
  .\scripts\windows\roll-api.ps1 -Env dev -Tag 1a2b3c4 -Parts both -ApplyPlan
#>
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('dev', 'test', 'prod')]
    [string]$Env,

    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$')]
    [string]$Tag,

    [ValidateSet('api', 'web', 'both')]
    [string]$Parts = 'api',

    [switch]$PlanOnly,
    [switch]$ApplyPlan,
    [switch]$DiscardPlan
)

if (@($PlanOnly, $ApplyPlan, $DiscardPlan | Where-Object { $_ }).Count -gt 1) {
    throw 'Use one of -PlanOnly, -ApplyPlan and -DiscardPlan at a time.'
}

$ErrorActionPreference = 'Continue'

# Every new PowerShell window starts without the profile; say so instead of failing deep inside terraform
if ([string]::IsNullOrWhiteSpace($env:AWS_PROFILE) -and [string]::IsNullOrWhiteSpace($env:AWS_ACCESS_KEY_ID)) {
    throw 'No AWS profile in this window. Run:  $env:AWS_PROFILE = "lms"   and then this script again.'
}

$envDir = Join-Path $PSScriptRoot "..\..\envs\$Env" | Resolve-Path | Select-Object -ExpandProperty Path
$autoVars = Join-Path $envDir 'image.auto.tfvars'
$planFile = Join-Path $envDir 'roll.tfplan'
# what a -PlanOnly run left for -ApplyPlan / -DiscardPlan: which roll, and the file to put back
$pendingFile = Join-Path $envDir 'roll.pending.json'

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

function Read-Pending {
    if (-not (Test-Path $pendingFile) -or -not (Test-Path $planFile)) {
        throw "No saved plan for $Env. Run this with -PlanOnly first."
    }
    $p = Get-Content -Raw $pendingFile | ConvertFrom-Json
    if ($p.env -ne $Env -or $p.tag -ne $Tag -or $p.parts -ne $Parts) {
        throw "The saved plan is for -Env $($p.env) -Tag $($p.tag) -Parts $($p.parts), not this. Run -DiscardPlan or -PlanOnly again."
    }
    return $p
}

function Restore-AutoVars($p) {
    if ($p.hadPrevious) { Write-Lf $autoVars $p.previous } else { Remove-Item -LiteralPath $autoVars -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $planFile, $pendingFile -Force -ErrorAction SilentlyContinue
    Write-Host 'image.auto.tfvars was put back as it was.'
}

$rollApi = $Parts -ne 'web'
$rollWeb = $Parts -ne 'api'

if ($DiscardPlan) {
    Restore-AutoVars (Read-Pending)
    Write-Host 'Saved plan discarded. Nothing was applied.'
    return
}

$region = Get-TfOutput 'region'
$cluster = Get-TfOutput 'ecs_cluster_name'
$siteUrl = Get-TfOutput 'site_url'
$apiUrl = Get-TfOutput 'api_url'
$webRepo = Get-TfOutput 'web_ecr_repository_url' -AllowEmpty

if ($ApplyPlan) {
    $pending = Read-Pending
    $applied = $false
    try {
        Write-Host "== applying the saved plan for $Env ($Tag, $Parts)"
        & terraform "-chdir=$envDir" apply -input=false roll.tfplan
        if ($LASTEXITCODE -ne 0) { throw 'terraform apply failed (see above). Nothing was rolled; run -PlanOnly again.' }
        $applied = $true
    }
    finally {
        if ($applied) { Remove-Item -LiteralPath $planFile, $pendingFile -Force -ErrorAction SilentlyContinue }
        else { Restore-AutoVars $pending }
    }
}
else {
    if (Test-Path $pendingFile) {
        throw "A plan for $Env is already waiting (roll.pending.json). Apply it with -ApplyPlan or drop it with -DiscardPlan first."
    }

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
    $kept = $false
    try {
        Write-Host "== terraform plan (nothing changes yet)"
        & terraform "-chdir=$envDir" plan -input=false '-out=roll.tfplan'
        if ($LASTEXITCODE -ne 0) { throw 'terraform plan failed (see above).' }

        if ($PlanOnly) {
            # every resource the plan touches and how, so it can be read at a glance
            $json = & terraform "-chdir=$envDir" show -json roll.tfplan | ConvertFrom-Json
            $changes = @($json.resource_changes | Where-Object { -not ($_.change.actions.Count -eq 1 -and $_.change.actions[0] -eq 'no-op') })
            Write-Host ''
            Write-Host "== plan summary: $($changes.Count) resource change(s)"
            foreach ($c in $changes) { Write-Host ("   {0,-22} {1}" -f ($c.change.actions -join '+'), $c.address) }
            $pendingBody = [ordered]@{
                env = $Env; tag = $Tag; parts = $Parts; plannedAt = $stamp
                hadPrevious = ($null -ne $previous); previous = $(if ($null -ne $previous) { $previous } else { '' })
            } | ConvertTo-Json
            Write-Lf $pendingFile $pendingBody
            $kept = $true
            Write-Host ''
            Write-Host "Plan saved; nothing applied. Next: -ApplyPlan to apply it, or -DiscardPlan to drop it."
            return
        }

        Write-Host ''
        Write-Host 'Read the plan above. Expected: the task definition of each part you are rolling is'
        Write-Host 'replaced with the new image and its ECS service is updated in place. Nothing else'
        Write-Host 'should be destroyed except old task definition revisions.'
        $answer = Read-Host "Type yes to apply this plan to $Env"
        # a stray space used to turn a typed yes into "Not applied"
        if ($null -eq $answer -or $answer.Trim() -cne 'yes') { Write-Host 'Not applied.'; return }

        & terraform "-chdir=$envDir" apply -input=false roll.tfplan
        if ($LASTEXITCODE -ne 0) { throw 'terraform apply failed (see above).' }
        $applied = $true
    }
    finally {
        if (-not $kept) {
            Remove-Item -LiteralPath $planFile -Force -ErrorAction SilentlyContinue
            if (-not $applied) {
                if ($null -ne $previous) { Write-Lf $autoVars $previous } else { Remove-Item -LiteralPath $autoVars -Force -ErrorAction SilentlyContinue }
                Write-Host "image.auto.tfvars was put back as it was."
            }
        }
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

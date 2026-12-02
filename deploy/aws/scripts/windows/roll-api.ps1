<#
.SYNOPSIS
  Put an API image that GitHub Actions has pushed into service (Windows).

.DESCRIPTION
  1. Checks the tag exists in this environment's ECR repository.
  2. Writes envs/<env>/image.auto.tfvars (image_tag, api_desired_count = 1).
  3. Runs terraform plan and shows it.
  4. Applies ONLY after you type yes. Anything else puts the old file back and stops.
  5. Waits for ECS to report the service stable, then checks /api/health.

  Commit envs/<env>/image.auto.tfvars afterwards: it records which image runs.

.EXAMPLE
  cd deploy\aws
  .\scripts\windows\roll-api.ps1 -Env dev -Tag 1a2b3c4
#>
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('dev', 'test', 'prod')]
    [string]$Env,

    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$')]
    [string]$Tag
)

$ErrorActionPreference = 'Continue'

$envDir = Join-Path $PSScriptRoot "..\..\envs\$Env" | Resolve-Path | Select-Object -ExpandProperty Path
$autoVars = Join-Path $envDir 'image.auto.tfvars'
$planFile = Join-Path $envDir 'roll.tfplan'

function Get-TfOutput([string]$Name) {
    $v = & terraform "-chdir=$envDir" output -raw $Name
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($v)) {
        throw "terraform output $Name failed in $envDir. Has 'terraform apply' run for $Env?"
    }
    return $v.Trim()
}

function Write-Lf([string]$Path, [string]$Text) {
    [IO.File]::WriteAllText($Path, ($Text -replace "`r`n", "`n"), (New-Object Text.UTF8Encoding $false))
}

$region = Get-TfOutput 'region'
$repoUrl = Get-TfOutput 'ecr_repository_url'
$cluster = Get-TfOutput 'ecs_cluster_name'
$service = Get-TfOutput 'ecs_service_name'
$apiUrl = Get-TfOutput 'api_url'
$repoName = $repoUrl.Substring($repoUrl.IndexOf('/') + 1)

Write-Host "== $Env : checking $repoName`:$Tag exists in ECR"
$null = & aws ecr describe-images --region $region --repository-name $repoName --image-ids "imageTag=$Tag" --output text
if ($LASTEXITCODE -ne 0) {
    throw "Image tag $Tag is not in $repoName. Run the 'AWS publish' workflow for $Env first and use the tag it prints."
}

$previous = $null
if (Test-Path $autoVars) { $previous = [IO.File]::ReadAllText($autoVars) }

$stamp = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
Write-Lf $autoVars @"
# written by scripts/windows/roll-api.ps1 on $stamp; commit this file
image_tag         = "$Tag"
api_desired_count = 1
"@

$applied = $false
try {
    Write-Host "== terraform plan (nothing changes yet)"
    & terraform "-chdir=$envDir" plan -input=false -out=roll.tfplan
    if ($LASTEXITCODE -ne 0) { throw 'terraform plan failed (see above).' }

    Write-Host ''
    Write-Host 'Read the plan above. Expected: the task definition is replaced with the new image,'
    Write-Host 'and the ECS service is updated in place. Nothing should be destroyed except the old'
    Write-Host 'task definition revision.'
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

Write-Host '== waiting for ECS to report the service stable (a few minutes)'
& aws ecs wait services-stable --region $region --cluster $cluster --services $service
if ($LASTEXITCODE -ne 0) {
    Write-Host 'ECS did not settle. Look at the logs:'
    Write-Host "  aws logs tail $(Get-TfOutput 'api_log_group') --region $region --since 15m"
    exit 1
}

Write-Host "== health: $apiUrl/api/health"
try {
    $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 "$apiUrl/api/health"
    Write-Host $r.Content
    Write-Host "Running $Tag in $Env. Commit envs\$Env\image.auto.tfvars."
}
catch {
    Write-Host "Health check failed: $($_.Exception.Message)"
    exit 1
}

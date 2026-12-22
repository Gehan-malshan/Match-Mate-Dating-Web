#requires -Version 7.4
param([Parameter(Mandatory)][ValidateSet('Shutdown','Restore')][string]$Action,[switch]$Execute)
if (!$IsWindows) { throw 'Run from Windows PowerShell 7.4+ under the staging operator account.' }
. "$PSScriptRoot/Common.ps1"
. "$PSScriptRoot/Storage.ps1"
. "$PSScriptRoot/Bootstrap.ps1"

function Assert-Revision {
    $main = Invoke-Checked git @('ls-remote','https://github.com/Gehan-malshan/Match-Mate-Dating-Web.git','refs/heads/main')
    if ($revision -ne ($main -split '\s+')[0] -or (Invoke-Checked git @('status','--porcelain','--untracked-files=normal'))) {
        throw 'Run from a clean checkout of the current trusted main commit.'
    }
}
function Assert-Preview {
    foreach ($site in $vercel,'https://dnv6vo8dv7ehr.cloudfront.net') {
        $html = (Invoke-WebRequest -Uri "$site/" -TimeoutSec 20).Content
        if ($html -notmatch 'name="matchmate-preview" content="practice-v2"') { throw "Deploy the dual-host preview at $site before retiring AWS." }
    }
}
function Assert-StaticWebsite {
    $front = (Get-Aws @('cloudfront','get-distribution','--id',$distribution)).Distribution
    $cfg = $front.DistributionConfig
    if (!$cfg.Enabled -or $front.Status -ne 'Deployed' -or $cfg.Origins.Quantity -ne 1 -or
        $cfg.Origins.Items[0].DomainName -ne "$web.s3.$region.amazonaws.com" -or
        $cfg.DefaultCacheBehavior.TargetOriginId -ne 'web') { throw 'Expected an active S3-only website.' }
    Assert-Preview
}
function Stop-Staging {
    Invoke-Stage 'verify local image copies' { Sync-Images }
    Invoke-Stage 'disconnect public origin' { Assert-Preview; Invoke-Plan park }
    Assert-StaticWebsite
    Invoke-Stage 'cancel persistent Jenkins request' {
        $request = (Get-Aws @('ec2','describe-spot-instance-requests','--spot-instance-request-ids',$status.spot)).SpotInstanceRequests[0]
        if ($request.State -notin 'cancelled','closed') {
            if ($request.InstanceId -ne $status.node) { throw 'Spot controller changed.' }
            Get-Aws @('ec2','cancel-spot-instance-requests','--spot-instance-request-ids',$status.spot) | Out-Null
        }
    }
    Invoke-Stage 'retire EKS, ALB, NAT and EC2' { Invoke-Plan retire }
    Invoke-Stage 'discard staging database and secrets' { Remove-Database }
    Invoke-Stage 'retire private database infrastructure' { Invoke-Plan empty }
    Invoke-Stage 'clear ECR images and retained disks' { Clear-Storage }
    Invoke-Stage 'park state' { Move-State }
    Assert-Offline
    $status.phase = 'offline'
    Save-Progress
    Write-Host "Offline. Keep $vault on this Windows account. Check AWS billing after usage reports settle."
}
function Assert-Offline {
    $null = Read-ParkedState
    if ((Get-Versions $backend) -or (Get-Database) -or (Get-Secrets) -or (Get-Snapshots) -or (Get-Disks)) { throw 'Storage cleanup incomplete.' }
    if ($cluster -in (Get-Aws @('eks','list-clusters')).clusters) { throw 'EKS cluster remains.' }
    $nats = (Get-Aws @('ec2','describe-nat-gateways','--filter',"Name=vpc-id,Values=$($status.vpc)")).NatGateways
    $nodes = (Get-Aws @('ec2','describe-instances','--filters',"Name=vpc-id,Values=$($status.vpc)")).Reservations.Instances
    $lbs = (Get-Aws @('elbv2','describe-load-balancers')).LoadBalancers
    if (($nats | Where-Object State -ne deleted) -or ($nodes | Where-Object State | Where-Object { $_.State.Name -ne 'terminated' }) -or ($lbs | Where-Object VpcId -eq $status.vpc)) { throw 'VPC still has compute or networking resources.' }
    Assert-StaticWebsite
    if ((Get-Aws @('logs','describe-log-groups')).logGroups | Where-Object logGroupName -match '^/aws/(eks/matchmate-staging/|rds/instance/matchmate-staging-postgres/)') { throw 'Check remaining project log groups.' }
}
Set-Location -LiteralPath $root
if (Get-ChildItem Env: | Where-Object Name -match '^(AWS_(ACCESS_KEY_ID|SECRET_ACCESS_KEY|SESSION_TOKEN|ENDPOINT_URL.*|WEB_IDENTITY_TOKEN_FILE|ROLE_ARN)|TF_(CLI_ARGS.*|DATA_DIR|VAR_.*))$') { throw 'Remove AWS credential, endpoint and Terraform overrides from this shell.' }
foreach ($tool in 'aws','go','git','terraform','session-manager-plugin','kubectl','pwsh') { Get-Command $tool -ErrorAction Stop | Out-Null }
Confirm-Identity (Get-Aws @('sts','get-caller-identity'))
$revision = Invoke-Checked git @('rev-parse','HEAD')
$pins = Get-Pins
[IO.Directory]::CreateDirectory($vault) | Out-Null
$mutex = [IO.File]::Open("$vault/operator.lock",'OpenOrCreate','ReadWrite','None')
try {
    $status = if (Test-Path -LiteralPath $journal) { Get-Content -LiteralPath $journal -Raw | ConvertFrom-Json -AsHashtable } else { @{phase='online'} }
    Write-Host "MatchMate staging / $region / checkpoint $($status.phase) / $($pins.Count) image pins"
    if ($Action -eq 'Shutdown' -and $status.phase -eq 'offline') { Assert-Offline; Write-Host 'Already offline.'; return }
    if ($Action -eq 'Restore' -and $status.phase -eq 'online') { Write-Host 'No parked environment to restore.'; return }
    if (($Action -eq 'Shutdown' -and $status.phase -notin 'online','shutdown') -or
        ($Action -eq 'Restore' -and $status.phase -notin 'offline','restore')) { throw 'Resume the interrupted operation first.' }
    if ($status.phase -ne 'online') {
        if ($pins.Count -ne $status.pins.Count) { throw 'Pinned image set changed.' }
        foreach ($hash in $pins.Keys) {
            if ($status.pins[$hash] -ne $pins[$hash]) { throw 'Pinned images changed. Resolve the release revision before continuing.' }
            if ($Action -eq 'Restore') { Assert-Archive "$vault/$hash" $hash }
        }
        if ($Action -eq 'Restore') { $null = Read-ParkedState }
    }
    if (!$Execute) {
        if ($Action -eq 'Shutdown' -and $status.phase -eq 'online') {
            $inventory = New-Inventory
            Write-Host "Scope: $($inventory.disks.Count) project disks, $($inventory.snapshots.Count) manual snapshots, $($inventory.secrets.Count) application secrets. All staging DB records will be destroyed."
            Assert-Preview
        }
        Write-Host 'Preview only. No cloud resources changed.'
        return
    }
    Assert-Revision
    if ($Action -eq 'Shutdown') {
        Assert-Preview
        if ($status.phase -eq 'online' -or !$status.saved) { Initialize-Staging }
        if ($status.phase -eq 'online') {
            $status = New-Inventory
            Write-Warning "Permanent loss: all staging accounts, reservations, images, logs, secrets, Jenkins history and $($status.snapshots.Count) manual snapshots. No database backup."
            if ((Read-Host 'Type ERASE matchmate-staging to continue') -cne 'ERASE matchmate-staging') { throw 'Cancelled before shutdown.' }
            Save-Progress
        }
        Stop-Staging
    } else {
        if ($status.phase -eq 'offline') {
            $status.phase = 'restore'
            $status.done = @()
            $status.revision = $revision
            Save-Progress
        }
        if ($status.revision -ne $revision) { throw 'Restore revision changed mid-run.' }
        Restore-Staging
    }
} finally { $mutex.Dispose() }

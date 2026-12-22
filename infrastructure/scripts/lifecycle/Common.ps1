# The lifecycle is intentionally bound to one disposable environment.
$account = '821058455182'
$region = 'ap-south-1'
$profile = 'matchmate-terraform-staging'
$cluster = 'matchmate-staging'
$dbName = 'matchmate-staging-postgres'
$backend = 'matchmate-tfstate-gehan-matchmate'
$key = 'staging/terraform.tfstate'
$web = "matchmate-staging-web-$account"
$distribution = 'E218N8P53N99ZI'
$vercel = 'https://match-mate-dating-web.vercel.app'
$registry = "$account.dkr.ecr.$region.amazonaws.com"
$services = 'account','event','booking','matchmaking','moderation','payment','notification'
$repositories = @($services | ForEach-Object { "$_-service" }) + @('graphql-gateway','workload-launcher')
$secretNames = @('rabbitmq/auth','observability/admin','account/bootstrap-admin') + @(
    foreach ($s in $services) { "$s/database/app"; "$s/database/migrate"; "$s/runtime" }
)
$root = (Resolve-Path "$PSScriptRoot/../../..").Path
$tf = "$root/infrastructure/terraform/environments/staging"
$vault = Join-Path $env:LOCALAPPDATA 'MatchMate/staging'
$journal = "$vault/lifecycle.json"
$stateFile = "$vault/parked.dpapi"
$env:AWS_PROFILE = $profile
$env:AWS_REGION = $region
$env:AWS_DEFAULT_REGION = $region
$env:AWS_PAGER = ''
$env:TF_WORKSPACE = 'default'
$env:KUBECONFIG = "$vault/kubeconfig"
$ErrorActionPreference = 'Stop'
$PSNativeCommandArgumentPassing = 'Standard'

function Invoke-Checked($Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program $($Arguments[0]) failed ($LASTEXITCODE)." }
}
function Get-Aws([string[]]$Arguments) {
    $out = Invoke-Checked aws ($Arguments + @('--profile',$profile,'--region',$region,'--output','json'))
    if ($out) { ($out -join "`n") | ConvertFrom-Json -Depth 100 -AsHashtable }
}
function Wait-Until([string]$Description,[scriptblock]$Check,[int]$Seconds=900) {
    $end = [datetime]::UtcNow.AddSeconds($Seconds)
    do {
        if (& $Check) { return }
        Start-Sleep -Seconds 10
    } while ([datetime]::UtcNow -lt $end)
    throw "Timeout waiting for $Description. Retry the same command after diagnosis."
}
function Save-Progress {
    $status | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath "$journal.new" -Encoding utf8NoBOM
    [IO.File]::Move("$journal.new",$journal,$true)
}
function Invoke-Stage([string]$Name,[scriptblock]$Run) {
    if ($Name -in $status.done) { return }
    Write-Host "Running $Name"
    & $Run
    $status.done += $Name
    Save-Progress
}
function Confirm-Identity($Identity) {
    if ($Identity.Account -ne $account -or $Identity.Arn -notmatch "^arn:aws:(iam|sts)::${account}:(user|assumed-role)/") {
        throw 'Expected the non-root staging identity.'
    }
}
function Assert-Plan($Changes,[string]$Mode) {
    foreach ($r in $Changes) {
        if ($r.mode -ne 'managed') { continue }
        $op = $r.change.actions -join ','
        if ($op -eq 'no-op') { continue }
        if ($op -eq 'update' -and $r.address -eq 'aws_ssm_parameter.jenkins_instance_id[0]') {
            $value = $r.change.after.value
            if (($Mode -eq 'online' -and $value -match '^i-[a-f0-9]+$') -or ($Mode -ne 'online' -and $value -eq 'offline')) { continue }
        }
        if ($op -eq 'update' -and $r.address -eq 'aws_iam_role_policy.github_jenkins_trigger[0]') {
            if ($Mode -eq 'online') { continue }
            $policy = $r.change.after.policy | ConvertFrom-Json
            if ($policy.Statement.Count -eq 1 -and ($policy.Statement[0].Action -join ',') -eq 'ssm:GetParameter' -and
                ($policy.Statement[0].Resource -join ',') -eq "arn:aws:ssm:${region}:${account}:parameter/matchmate/staging/jenkins/instance-id") { continue }
        }
        if ($op -eq 'update' -and $r.address -eq 'module.edge[0].aws_cloudfront_distribution.web' -and
            $r.change.before.id -eq $distribution -and $r.change.after.enabled -and
            $r.change.after.default_cache_behavior[0].target_origin_id -eq 'web' -and
            ($Mode -eq 'online' -or ($r.change.after.origin.Count -eq 1 -and $r.change.after.origin[0].origin_id -eq 'web'))) { continue }
        if ($Mode -in 'base','cluster','online' -and $op -eq 'create' -and
            $r.address -notmatch 'module.registry|aws_cloudfront_distribution|aws_s3_bucket|aws_iam_openid_connect_provider') { continue }
        if ($Mode -in 'retire','empty' -and $op -eq 'delete' -and
            $r.address -match '^(module\.(eks|jenkins_controller|postgres|edge)\[0\]\.|module\.network\.(aws_nat_gateway|aws_eip|aws_route\.|aws_subnet\.database|aws_route_table.*database)|aws_(iam_role|iam_role_policy|eks_addon|eks_pod_identity_association|ssm_parameter)\.)' -and
            $r.type -notmatch '^aws_(db_instance|s3_|cloudfront_(distribution|function|origin_access_control)|secretsmanager_secret)' -and
            $r.address -notmatch 'aws_iam_role\.github_jenkins_trigger') { continue }
        throw "Refusing unexpected $Mode plan action $op on $($r.address)."
    }
}
function Invoke-Plan([string]$Mode) {
    $plan = "$vault/$Mode.tfplan"
    $flags = @()
    if ($Mode -ne 'online') { $flags += '-var=park_website=true' }
    if ($Mode -in 'retire','empty','base') { $flags += '-var=enable_eks=false' }
    if ($Mode -in 'retire','empty') { $flags += '-var=enable_jenkins_controller=false' }
    if ($Mode -eq 'empty') { $flags += '-var=enable_postgres=false' }
    try {
        Invoke-Checked terraform (@("-chdir=$tf",'plan','-input=false','-no-color',"-out=$plan") + $flags) | Out-Null
        $p = (Invoke-Checked terraform @("-chdir=$tf",'show','-json',$plan)) | ConvertFrom-Json -Depth 100 -AsHashtable
        Assert-Plan $p.resource_changes $Mode
        if ($p.planned_values.outputs.website_distribution_id.value -ne $distribution) { throw 'Unexpected distribution.' }
        Invoke-Checked terraform @("-chdir=$tf",'apply','-input=false','-no-color',$plan) | Out-Null
    } finally { Remove-Item -LiteralPath $plan -Force -ErrorAction SilentlyContinue }
}
function Get-Outputs {
    (Invoke-Checked terraform @("-chdir=$tf",'output','-json')) | ConvertFrom-Json -AsHashtable
}
function Initialize-Staging {
    Invoke-Checked terraform @("-chdir=$tf",'init','-input=false','-reconfigure','-lockfile=readonly') | Out-Null
    $o = Get-Outputs
    if ($o.website_distribution_id.value -ne $distribution -or $o.website_bucket.value -ne $web) { throw 'Missing or wrong Terraform state.' }
}
function Get-Pins {
    $pattern = [regex]::Escape($registry) + '/matchmate/staging/([a-z-]+)@sha256:([0-9a-f]{64})'
    $pins = @{}
    foreach ($file in Get-ChildItem "$root/infrastructure/kubernetes/workloads/staging" -Filter '*.yaml' -Recurse) {
        foreach ($m in [regex]::Matches([IO.File]::ReadAllText($file.FullName),$pattern)) {
            if ($m.Groups[1].Value -notin $repositories) { throw 'Unexpected image repository.' }
            $pins[$m.Groups[2].Value] = $m.Groups[1].Value
        }
    }
    foreach ($repo in $repositories) { if ($repo -notin $pins.Values) { throw "Missing pin for $repo" } }
    return $pins
}
function Assert-Archive([string]$Path,[string]$Digest) {
    $manifest = "$Path/blobs/sha256/$Digest"
    $index = Get-Content -Raw -LiteralPath "$Path/index.json" | ConvertFrom-Json
    if ($index.manifests.Count -ne 1 -or $index.manifests[0].digest -ne "sha256:$Digest" -or
        (Get-FileHash -LiteralPath $manifest).Hash -ne $Digest) { throw 'Wrong OCI manifest.' }
    $m = Get-Content -Raw -LiteralPath $manifest | ConvertFrom-Json
    foreach ($part in (@($m.config) + @($m.layers))) {
        if ($part.digest -notmatch '^sha256:([0-9a-f]{64})$') { throw 'Invalid OCI descriptor.' }
        $hash = $Matches[1]
        if ((Get-FileHash -LiteralPath "$Path/blobs/sha256/$hash").Hash -ne $hash) { throw 'Damaged OCI layer.' }
    }
}
function Sync-Images([switch]$Upload) {
    $env:GOBIN = $vault
    Invoke-Checked go @('install','github.com/google/go-containerregistry/cmd/crane@v0.20.6')
    $crane = "$vault/crane.exe"
    $env:DOCKER_CONFIG = "$vault/auth"
    [IO.Directory]::CreateDirectory($env:DOCKER_CONFIG) | Out-Null
    try {
        $token = Invoke-Checked aws @('ecr','get-login-password','--profile',$profile,'--region',$region)
        $token | & $crane auth login $registry -u AWS --password-stdin
        if ($LASTEXITCODE) { throw 'Registry login failed.' }
        foreach ($digest in $pins.Keys) {
            $image = "$registry/matchmate/staging/$($pins[$digest])"
            $path = "$vault/$digest"
            if (!$Upload) {
                if (!(Test-Path -LiteralPath "$path/index.json")) {
                    Invoke-Checked $crane @('pull',"$image@sha256:$digest",$path,'--format=oci')
                }
                Assert-Archive $path $digest
            } else {
                Assert-Archive $path $digest
                $target = "${image}:restore-$digest"
                $ids = (Get-Aws @('ecr','list-images','--repository-name',"matchmate/staging/$($pins[$digest])")).imageIds
                if ("sha256:$digest" -notin $ids.imageDigest) { Invoke-Checked $crane @('push',$path,$target) }
                if ((Invoke-Checked $crane @('digest',"$image@sha256:$digest")) -ne "sha256:$digest") { throw 'Published digest mismatch.' }
            }
        }
    } finally { Remove-Item -LiteralPath "$env:DOCKER_CONFIG/config.json" -Force -ErrorAction SilentlyContinue }
}

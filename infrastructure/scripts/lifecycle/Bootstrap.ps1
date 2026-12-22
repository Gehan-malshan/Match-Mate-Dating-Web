function Invoke-Controller([string]$Script) {
    $controller = (Get-Outputs).jenkins_controller_instance_id.value
    Wait-Until 'Jenkins SSM agent' {
        $info = Get-Aws @('ssm','describe-instance-information','--filters',"Key=InstanceIds,Values=$controller")
        $info.InstanceInformationList[0].PingStatus -eq 'Online'
    }
    $file = "$vault/command.json"
    try {
        $body = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Script.Replace("`r","")))
        @{commands=@("echo $body | base64 -d | bash -eu");executionTimeout=@('5400')} | ConvertTo-Json | Set-Content -LiteralPath $file -Encoding utf8NoBOM
        $id = (Get-Aws @('ssm','send-command','--instance-ids',$controller,'--document-name','AWS-RunShellScript','--parameters',"file://$file")).Command.CommandId
        Write-Host "SSM command $id"
        Wait-Until 'private controller command' {
            $invocations = (Get-Aws @('ssm','list-command-invocations','--command-id',$id)).CommandInvocations
            if (!$invocations) { return $false }
            if ($invocations[0].Status -in 'Cancelled','Failed','TimedOut') { throw "Inspect SSM command $id in the AWS console." }
            $invocations[0].Status -eq 'Success'
        } 5500
    } finally { Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue }
}
function Install-Controller {
    $setup = Get-Content -Raw "$root/infrastructure/scripts/bootstrap-jenkins.sh"
    $hook = Get-Content -Raw "$root/infrastructure/scripts/configure-jenkins.groovy"
    Invoke-Controller ($setup + "`n" + @"
cat > /var/lib/jenkins/init.groovy.d/10-matchmate.groovy <<'END_HOOK'
$hook
END_HOOK
chown jenkins:jenkins /var/lib/jenkins/init.groovy.d/10-matchmate.groovy
systemctl restart jenkins
for attempt in {1..100}; do
  if java -jar /usr/local/lib/matchmate/jenkins-cli.jar -s http://127.0.0.1:18088/ -auth @/root/matchmate-jenkins-cli.auth list-jobs 2>/dev/null | grep -qx matchmate-ecr-publish; then exit 0; fi
  sleep 4
done
exit 1
"@)
}
function Invoke-Kube {
    Invoke-Checked kubectl $args
}
function Connect-Cluster {
    $arn = "arn:aws:eks:${region}:${account}:cluster/$cluster"
    Invoke-Checked aws @('eks','update-kubeconfig','--name',$cluster,'--region',$region,'--profile',$profile,'--kubeconfig',$env:KUBECONFIG) | Out-Null
    if ((Invoke-Kube config current-context) -ne $arn) { throw 'Unexpected cluster.' }
    Invoke-Kube wait --for=condition=Ready nodes --all --timeout=600s
}
function Install-Platform {
    $manifest = "$vault/argocd.yaml"
    Invoke-WebRequest 'https://raw.githubusercontent.com/argoproj/argo-cd/v3.6.4/manifests/install.yaml' -OutFile $manifest
    if ((Get-FileHash -LiteralPath $manifest).Hash -ne 'E26D1A14DAC27B38AF2929A6936954DA00F00D4B9721ACAE37D2FD1C59B2F88D') { throw 'Argo CD checksum mismatch.' }
    if (!(Invoke-Kube get namespace argocd --ignore-not-found -o name)) { Invoke-Kube create namespace argocd }
    Invoke-Kube apply -n argocd --server-side -f $manifest | Out-Null
    Invoke-Kube rollout status -n argocd statefulset/argocd-application-controller --timeout=600s
    Invoke-Kube rollout status -n argocd deployment/argocd-repo-server --timeout=600s
    $messaging = "$root/infrastructure/kubernetes/platform/rabbitmq"
    Invoke-Kube apply -f "$messaging/namespace.yaml"
    if (!(Invoke-Kube get secret rabbitmq-auth -n matchmate-messaging --ignore-not-found -o name)) {
        Invoke-Checked pwsh @('-NoProfile','-File',"$messaging/bootstrap-auth.ps1")
    }
    Invoke-Checked pwsh @('-NoProfile','-File',"$root/infrastructure/scripts/bootstrap-observability.ps1")
    $apps = "$root/infrastructure/kubernetes/argocd/apps"
    Invoke-Kube apply -f "$apps/project.yaml"
    Invoke-Kube apply -f "$apps/root.yaml"
}
function Sync-Application([string]$Name,[switch]$Automatic) {
    $app = "matchmate-staging-$Name"
    Wait-Until "$app registration" { Invoke-Kube get applications.argoproj.io $app -n argocd --ignore-not-found -o name }
    $getApp = { (Invoke-Kube get applications.argoproj.io $app -n argocd -o json) | ConvertFrom-Json -AsHashtable -Depth 100 }
    $current = & $getApp
    $healthy = { param($a) $a.status.sync.status -eq 'Synced' -and $a.status.health.status -eq 'Healthy' -and $a.status.sync.revision -eq $revision }
    if (& $healthy $current) { return }
    if (!$Automatic -and !$current.operation -and $current.status.operationState.phase -ne 'Running') {
        $options = @('CreateNamespace=true')
        if ($Name -eq 'observability') { $options += 'ServerSideApply=true' }
        $patch = @{operation=@{sync=@{revision=$revision;syncOptions=$options}}} | ConvertTo-Json -Compress -Depth 6
        Invoke-Kube patch applications.argoproj.io $app -n argocd --type merge -p $patch
    }
    Wait-Until "$app healthy and synced at the selected commit" {
        $a = & $getApp
        if ($a.status.operationState.phase -in 'Error','Failed' -and !$a.operation) { throw "Review Argo CD operation for $app." }
        & $healthy $a
    } 1200
}
function Initialize-Runtime {
    if (Get-NetTCPConnection -State Listen -LocalPort 15672 -ErrorAction SilentlyContinue) { throw 'Port 15672 must be free for private broker bootstrap.' }
    $forward = Start-Process kubectl -ArgumentList @('port-forward','-n','matchmate-messaging','service/rabbitmq','15672:15672','--address','127.0.0.1') -PassThru -WindowStyle Hidden
    try {
        Wait-Until 'private RabbitMQ management port' {
            if ($forward.HasExited) { throw 'Broker port forward stopped.' }
            Get-NetTCPConnection -LocalPort 15672 -OwningProcess $forward.Id -State Listen -ErrorAction SilentlyContinue
        } 90
        Invoke-Checked go @("-C","$root/infrastructure/db-bootstrap",'run','./cmd/runtime-secrets')
    } finally { if (!$forward.HasExited) { $forward.Kill() } }
}
function Test-Release {
    foreach ($site in @('https://dnv6vo8dv7ehr.cloudfront.net',$vercel)) {
        Wait-Until "$site public practice events" {
            try {
                $r = Invoke-RestMethod -Method Post -Uri "$site/graphql" -TimeoutSec 12 -ContentType application/json -Body '{"query":"query Events { events(limit:12){ items { name status price paymentOptions } } }"}'
                $events = @($r.data.events.items | Where-Object { $_.status -eq 'REGISTRATION_OPEN' -and $_.paymentOptions -eq 'AT_VENUE' -and $_.price -match '^0(\.00)?$' })
                $expected = (Get-Content -Raw "$root/frontend/apps/web/src/practice.json" | ConvertFrom-Json).events.name
                ($events.Count -eq 6 -and !(Compare-Object $expected $events.name) -and (Invoke-WebRequest "$site/" -TimeoutSec 12).Content -match 'matchmate-preview')
            } catch { $false }
        }
    }
}
function Restore-Staging {
    Invoke-Stage 'remote state' { Move-State -ToCloud }
    Initialize-Staging
    Invoke-Stage 'RDS and controller' { Invoke-Plan base }
    Invoke-Stage 'private Jenkins' { Install-Controller }
    Invoke-Stage 'database identities and migrations' {
        Invoke-Checked pwsh @('-NoProfile','-File',"$root/infrastructure/db-bootstrap/run-staging.ps1",'-RunMigrations')
        Invoke-Checked pwsh @('-NoProfile','-File',"$root/infrastructure/db-bootstrap/run-staging.ps1",'-VerifyOnly')
    }
    Invoke-Stage 'pinned workloads' { Sync-Images -Upload }
    Invoke-Stage 'private origin and EKS' {
        $ip = (Invoke-RestMethod 'https://checkip.amazonaws.com').Trim()
        if ($ip -notmatch '^(\d{1,3}\.){3}\d{1,3}$' -or ![ipaddress]::TryParse($ip,[ref]$null)) { throw 'Invalid operator address.' }
        Set-Content -LiteralPath "$tf/zz-operator.auto.tfvars" -Value "eks_public_access_cidrs = [`"$ip/32`"]" -Encoding utf8NoBOM
        Invoke-Plan cluster
    }
    Connect-Cluster
    Invoke-Stage 'Argo CD and generated credentials' { Install-Platform }
    foreach ($app in 'root','bootstrap','rabbitmq') { Sync-Application $app -Automatic }
    Invoke-Stage 'runtime secrets' { Initialize-Runtime }
    foreach ($app in 'account','moderation','event','booking','matchmaking','graphql-gateway','observability') { Sync-Application $app }
    Invoke-Stage 'fresh administrator' {
        Invoke-Checked pwsh @('-NoProfile','-File',"$root/infrastructure/scripts/bootstrap-owner.ps1",'-Nickname','Host','-DateOfBirth','1990-01-01')
    }
    Invoke-Stage 'practice catalog' {
        Invoke-Checked pwsh @('-NoProfile','-File',"$root/infrastructure/db-bootstrap/run-staging.ps1",'-SeedPractice')
    }
    Invoke-Stage 'Jenkins release' {
        Assert-Revision
        Invoke-Controller 'java -jar /usr/local/lib/matchmate/jenkins-cli.jar -s http://127.0.0.1:18088/ -auth @/root/matchmate-jenkins-cli.auth build matchmate-ecr-publish -s'
    }
    Invoke-Stage 'enable public traffic' { Assert-Revision; Invoke-Plan online }
    Test-Release
    $status.phase = 'online'
    Save-Progress
    Write-Host 'Staging responds on both sites. Retrieve the new admin login from matchmate/staging/account/bootstrap-admin.'
}

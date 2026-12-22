# One-shot staging bootstrap over a private SSM tunnel. No passwords enter CLI args.
param([switch]$RunMigrations, [switch]$VerifyMigrations, [switch]$VerifyOnly, [switch]$SeedPractice, [string]$DatabaseId = 'matchmate-staging-postgres')
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$region = 'ap-south-1'
$profile = 'matchmate-terraform-staging'
$terraformDirectory = Join-Path $PSScriptRoot '../terraform/environments/staging'
$env:AWS_PROFILE = $profile
$instanceId = & terraform "-chdir=$terraformDirectory" output -raw jenkins_controller_instance_id
if ($LASTEXITCODE -ne 0 -or $instanceId -notmatch '^i-[0-9a-f]+$') { throw 'A Terraform-managed Jenkins instance is required.' }
$controllerGroup = & terraform "-chdir=$terraformDirectory" output -raw jenkins_controller_security_group_id
if ($LASTEXITCODE -ne 0 -or $controllerGroup -notmatch '^sg-[0-9a-f]+$') { throw 'Terraform controller security group output is required.' }
$localPort = 15432
$ingressRuleId = $null
$egressRuleId = $null
$tunnel = $null

function Invoke-AwsJson([string[]]$arguments) {
    $result = & aws @arguments --region $region --profile $profile --output json
    if ($LASTEXITCODE -ne 0) { throw "AWS CLI failed: $($arguments[0]) $($arguments[1])" }
    return $result | ConvertFrom-Json
}

try {
    if ($SeedPractice -and ($RunMigrations -or $VerifyOnly -or $VerifyMigrations -or $DatabaseId -ne 'matchmate-staging-postgres')) { throw 'Practice seed runs separately on fresh staging only.' }
    if ($VerifyOnly -and ($RunMigrations -or $VerifyMigrations)) { throw 'VerifyOnly cannot be combined with migration or bootstrap verification.' }
    if ($DatabaseId -notmatch '^matchmate-staging-postgres(-restore-drill-20261207)?$') { throw 'Unexpected staging database identifier.' }
    if (Get-NetTCPConnection -LocalPort $localPort -State Listen -ErrorAction SilentlyContinue) { throw "Local tunnel port $localPort is already in use." }
    $db = (Invoke-AwsJson -arguments @('rds', 'describe-db-instances', '--db-instance-identifier', $databaseId)).DBInstances[0]
    if ($db.DBInstanceStatus -ne 'available' -or $db.PubliclyAccessible -or $db.MultiAZ) {
        throw 'The expected private Single-AZ staging database is not available.'
    }
    $databaseGroup = $db.VpcSecurityGroups[0].VpcSecurityGroupId
    $endpoint = $db.Endpoint.Address
    $masterArn = if ($db.PSObject.Properties['MasterUserSecret']) { $db.MasterUserSecret.SecretArn } else { $null }
    if (-not $endpoint -or -not $databaseGroup -or (-not $VerifyOnly -and -not $masterArn)) { throw 'RDS endpoint, security group or required managed secret is missing.' }

    $egress = Invoke-AwsJson -arguments @('ec2', 'authorize-security-group-egress', '--group-id', $controllerGroup, '--protocol', 'tcp', '--port', '5432', '--source-group', $databaseGroup)
    $egressRuleId = $egress.SecurityGroupRules[0].SecurityGroupRuleId
    $ingress = Invoke-AwsJson -arguments @('ec2', 'authorize-security-group-ingress', '--group-id', $databaseGroup, '--protocol', 'tcp', '--port', '5432', '--source-group', $controllerGroup)
    $ingressRuleId = $ingress.SecurityGroupRules[0].SecurityGroupRuleId

    $logBase = Join-Path $env:TEMP 'matchmate-rds-tunnel'
    $arguments = @('ssm', 'start-session', '--target', $instanceId, '--document-name', 'AWS-StartPortForwardingSessionToRemoteHost', '--parameters', "host=$endpoint,portNumber=5432,localPortNumber=$localPort", '--region', $region, '--profile', $profile)
    $tunnel = Start-Process -FilePath (Get-Command aws).Source -ArgumentList $arguments -WindowStyle Hidden -PassThru -RedirectStandardOutput "$logBase.out" -RedirectStandardError "$logBase.err"
    $connected = $false
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Seconds 1
        if ($tunnel.HasExited) { throw 'SSM tunnel exited before becoming ready. Check the temporary tunnel log.' }
        try {
            $tcp = [System.Net.Sockets.TcpClient]::new()
            $tcp.Connect('127.0.0.1', $localPort)
            $tcp.Close()
            $connected = $true
            break
        } catch { $tcp.Dispose() }
    }
    if (-not $connected) { throw 'SSM tunnel did not open the local port.' }

    $env:AWS_PROFILE = $profile
    $env:AWS_REGION = $region
    $env:MATCHMATE_DB_BOOTSTRAP = 'staging'
    $env:DB_HOST = $endpoint
    $env:DB_TUNNEL_PORT = [string]$localPort
    $env:RDS_MASTER_SECRET_ARN = $masterArn
    if ($VerifyMigrations) { $env:MATCHMATE_VERIFY_MIGRATIONS = '1' }
    if ($SeedPractice) { $env:MATCHMATE_SEED_PRACTICE = '1' } else { Remove-Item Env:MATCHMATE_SEED_PRACTICE -ErrorAction SilentlyContinue }
    if ($VerifyOnly) { $env:MATCHMATE_VERIFY_ONLY = '1' }
    Push-Location $PSScriptRoot
    try {
        go run .
        if ($LASTEXITCODE -ne 0) { throw 'Database bootstrap failed.' }
    } finally { Pop-Location }

    if ($RunMigrations) {
        $repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
        $databaseVars = @{
            account = 'DATABASE_URL'; event = 'DATABASE_URL'; booking = 'BOOKING_DATABASE_URL'
            payment = 'PAYMENT_DATABASE_URL'; matchmaking = 'DATABASE_URL'
            notification = 'NOTIFICATION_DATABASE_URL'; moderation = 'DATABASE_URL'
        }
        foreach ($service in @('account', 'event', 'booking', 'payment', 'matchmaking', 'notification', 'moderation')) {
            $secretName = "matchmate/staging/$service/database/migrate"
            $secret = (Invoke-AwsJson -arguments @('secretsmanager', 'get-secret-value', '--secret-id', $secretName)).SecretString | ConvertFrom-Json
            if (-not $secret.username -or -not $secret.password -or $secret.dbname -ne "matchmate_$service") { throw "Invalid migration secret for $service" }
            $databaseUrl = "postgres://$($secret.username):$($secret.password)@127.0.0.1:$localPort/$($secret.dbname)?sslmode=require"
            $variableName = $databaseVars[$service]
            [Environment]::SetEnvironmentVariable($variableName, $databaseUrl, 'Process')
            $env:APP_ENV = 'staging'
            Push-Location (Join-Path $repoRoot "services/$service-service")
            try {
                go run ./cmd/migrate
                if ($LASTEXITCODE -ne 0) { throw "$service migration failed" }
            } finally {
                Pop-Location
                [Environment]::SetEnvironmentVariable($variableName, $null, 'Process')
                $databaseUrl = $null
                $secret = $null
            }
            Write-Output "$service migrations applied"
        }
    }
} finally {
    Remove-Item Env:MATCHMATE_SEED_PRACTICE -ErrorAction SilentlyContinue
    Remove-Item -Path @('Env:MATCHMATE_DB_BOOTSTRAP', 'Env:MATCHMATE_VERIFY_MIGRATIONS', 'Env:MATCHMATE_VERIFY_ONLY', 'Env:DB_HOST', 'Env:DB_TUNNEL_PORT', 'Env:RDS_MASTER_SECRET_ARN') -ErrorAction SilentlyContinue
    if ($tunnel -and -not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id -Force -ErrorAction SilentlyContinue }
    # AWS CLI spawns session-manager-plugin as a child; stopping the parent can
    # leave the plugin listening locally. This port was checked free above.
    if ($tunnel) {
        foreach ($listener in @(Get-NetTCPConnection -LocalPort $localPort -State Listen -ErrorAction SilentlyContinue)) {
            $plugin = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
            if ($plugin -and $plugin.ProcessName -eq 'session-manager-plugin') {
                Stop-Process -Id $plugin.Id -Force -ErrorAction SilentlyContinue
            }
        }
    }
    if ($ingressRuleId) { & aws ec2 revoke-security-group-ingress --group-id $databaseGroup --security-group-rule-ids $ingressRuleId --region $region --profile $profile --output json | Out-Null }
    if ($egressRuleId) { & aws ec2 revoke-security-group-egress --group-id $controllerGroup --security-group-rule-ids $egressRuleId --region $region --profile $profile --output json | Out-Null }
}

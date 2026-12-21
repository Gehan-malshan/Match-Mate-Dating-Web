param([string]$AwsProfile = 'matchmate-terraform-staging', [string]$Region = 'ap-south-1')
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$secretName = 'matchmate/staging/observability/admin'
$namespace = 'matchmate-observability'
$temporaryFile = Join-Path $env:TEMP ('matchmate-grafana-' + [guid]::NewGuid().ToString('N') + '.json')
try {
    kubectl create namespace $namespace --dry-run=client -o yaml | kubectl apply -f - | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not prepare monitoring namespace' }
    & aws secretsmanager describe-secret --secret-id $secretName --profile $AwsProfile --region $Region --query Name --output text 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) {
        $bytes = [byte[]]::new(36)
        [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
        $newCredential = @{username = 'admin'; password = [Convert]::ToBase64String($bytes)}
        [IO.File]::WriteAllText($temporaryFile, ($newCredential | ConvertTo-Json -Compress))
        & aws secretsmanager create-secret --name $secretName --secret-string ('file://' + $temporaryFile.Replace('\','/')) --profile $AwsProfile --region $Region --query Name --output text | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Could not persist dashboard credential' }
    }
    $rawCredential = & aws secretsmanager get-secret-value --secret-id $secretName --profile $AwsProfile --region $Region --query SecretString --output text
    if ($LASTEXITCODE -ne 0) { throw 'Could not retrieve dashboard credential' }
    $credential = $rawCredential | ConvertFrom-Json
    if (!$credential.username -or !$credential.password) { throw 'Dashboard credential is incomplete' }
    $secret = @{
        apiVersion = 'v1'; kind = 'Secret'; type = 'Opaque'
        metadata = @{name = 'matchmate-grafana-admin'; namespace = $namespace}
        stringData = @{'admin-user' = $credential.username; 'admin-password' = $credential.password}
    }
    $secret | ConvertTo-Json -Depth 5 | kubectl apply -f - | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not bootstrap dashboard credential in Kubernetes' }
    Write-Output 'Dashboard credential is stored privately in AWS Secrets Manager and the monitoring namespace.'
} finally {
    if (Test-Path -LiteralPath $temporaryFile) { Remove-Item -LiteralPath $temporaryFile -Force }
}

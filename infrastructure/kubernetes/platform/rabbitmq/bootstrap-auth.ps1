param(
  [string]$AwsProfile = 'matchmate-terraform-staging',
  [string]$Region = 'ap-south-1'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$secretName = 'matchmate/staging/rabbitmq/auth'
$namespace = 'matchmate-messaging'
$temporaryDirectory = Join-Path $env:TEMP ('matchmate-rabbitmq-' + [guid]::NewGuid().ToString('N'))
$files = @('secret.json', 'username', 'password', 'erlang-cookie')

aws sts get-caller-identity --profile $AwsProfile --query Arn --output text | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'AWS profile is not authenticated.' }
kubectl get namespace $namespace -o name | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Messaging namespace is missing.' }
kubectl get secret rabbitmq-auth -n $namespace -o name 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) { throw 'Kubernetes broker Secret already exists. Refusing to replace it.' }

New-Item -ItemType Directory -Path $temporaryDirectory | Out-Null
try {
  # Do not display credential values or place them in shell history.
  $existing = aws secretsmanager describe-secret --secret-id $secretName --region $Region --profile $AwsProfile --query Name --output text 2>$null
  if ($LASTEXITCODE -ne 0) {
    $password = aws secretsmanager get-random-password --password-length 48 --exclude-punctuation --region $Region --profile $AwsProfile --query RandomPassword --output text
    if ($LASTEXITCODE -ne 0) { throw 'Could not generate broker password.' }
    $cookie = aws secretsmanager get-random-password --password-length 48 --exclude-punctuation --region $Region --profile $AwsProfile --query RandomPassword --output text
    if ($LASTEXITCODE -ne 0) { throw 'Could not generate Erlang cookie.' }
    $jsonPath = Join-Path $temporaryDirectory 'secret.json'
    [IO.File]::WriteAllText($jsonPath, (@{ username = 'matchmate_staging'; password = $password.Trim(); 'erlang-cookie' = $cookie.Trim() } | ConvertTo-Json -Compress))
    $fileUri = 'file://' + $jsonPath.Replace('\', '/')
    aws secretsmanager create-secret --name $secretName --secret-string $fileUri --region $Region --profile $AwsProfile --query Name --output text | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not store broker credential in Secrets Manager.' }
  }

  $raw = aws secretsmanager get-secret-value --secret-id $secretName --region $Region --profile $AwsProfile --query SecretString --output text
  if ($LASTEXITCODE -ne 0) { throw 'Could not read broker credential from Secrets Manager.' }
  $auth = $raw | ConvertFrom-Json
  foreach ($key in @('username', 'password', 'erlang-cookie')) {
    if (-not $auth.PSObject.Properties[$key] -or [string]::IsNullOrWhiteSpace($auth.$key)) { throw "Secrets Manager is missing $key." }
    [IO.File]::WriteAllText((Join-Path $temporaryDirectory $key), [string]$auth.$key)
  }
  kubectl create secret generic rabbitmq-auth -n $namespace --from-file="username=$(Join-Path $temporaryDirectory 'username')" --from-file="password=$(Join-Path $temporaryDirectory 'password')" --from-file="erlang-cookie=$(Join-Path $temporaryDirectory 'erlang-cookie')" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not create Kubernetes broker Secret. Retry will reuse the Secrets Manager value.' }
  Write-Output 'Broker credentials are stored in AWS Secrets Manager and the messaging namespace.'
}
finally {
  foreach ($file in $files) {
    $path = Join-Path $temporaryDirectory $file
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
  }
  Remove-Item -LiteralPath $temporaryDirectory -Force
  $password = $null
  $cookie = $null
  $raw = $null
  $auth = $null
}

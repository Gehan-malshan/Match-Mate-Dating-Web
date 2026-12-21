param(
 [Parameter(Mandatory)][string]$Email,
 [Parameter(Mandatory)][string]$Nickname,
 [Parameter(Mandatory)][string]$DateOfBirth,
 [string]$AwsProfile='matchmate-terraform-staging',
 [string]$Region='ap-south-1'
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
function ConvertTo-MatchMateBase32([byte[]]$Bytes) {
 $alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
 $builder=[Text.StringBuilder]::new()
 $buffer=0; $bits=0
 foreach($octet in $Bytes) {
  $buffer=($buffer -shl 8) -bor $octet; $bits+=8
  while($bits -ge 5) { $bits-=5; [void]$builder.Append($alphabet[($buffer -shr $bits) -band 31]) }
  $buffer=$buffer -band ((1 -shl $bits)-1)
 }
 if($bits -gt 0){[void]$builder.Append($alphabet[($buffer -shl (5-$bits)) -band 31])}
 $builder.ToString()
}
$identity= & aws sts get-caller-identity --profile $AwsProfile --output json | ConvertFrom-Json
if($LASTEXITCODE -ne 0 -or $identity.Account -ne '821058455182' -or $identity.Arn.EndsWith(':root')){throw 'Expected the authorized non-root infrastructure identity'}
$isoDate=[DateTime]::ParseExact($DateOfBirth,'yyyy-MM-dd',[Globalization.CultureInfo]::InvariantCulture).ToString('yyyy-MM-dd')
$secretName='matchmate/staging/account/bootstrap-admin'
$namespace='matchmate-account'
$inputName='owner-bootstrap-'+[guid]::NewGuid().ToString('N').Substring(0,8)
$temporaryFile=Join-Path $env:TEMP ($inputName+'.json')
$jobCreated=$false
try {
 & aws secretsmanager describe-secret --secret-id $secretName --profile $AwsProfile --region $Region --query Name --output text 2>$null | Out-Null
 if($LASTEXITCODE -ne 0) {
  $passwordBytes=[byte[]]::new(32); [Security.Cryptography.RandomNumberGenerator]::Fill($passwordBytes)
  $seedBytes=[byte[]]::new(20); [Security.Cryptography.RandomNumberGenerator]::Fill($seedBytes)
  $password=[Convert]::ToBase64String($passwordBytes).TrimEnd('=').Replace('+','-').Replace('/','_')
  $seed=ConvertTo-MatchMateBase32 $seedBytes
  $credential=@{email=$Email.Trim().ToLowerInvariant();password=$password;totpSecret=$seed;otpauthUri=('otpauth://totp/MatchMate:'+ [uri]::EscapeDataString($Email.Trim().ToLowerInvariant())+'?secret='+$seed+'&issuer=MatchMate')}
  [IO.File]::WriteAllText($temporaryFile,($credential | ConvertTo-Json -Compress))
  & aws secretsmanager create-secret --name $secretName --description 'Initial owner credential; complete MFA confirmation through a private operator session' --secret-string ('file://'+$temporaryFile.Replace('\','/')) --profile $AwsProfile --region $Region --query Name --output text | Out-Null
  if($LASTEXITCODE -ne 0){throw 'Could not store the private initial credential'}
 }
 $raw= & aws secretsmanager get-secret-value --secret-id $secretName --profile $AwsProfile --region $Region --query SecretString --output text
 if($LASTEXITCODE -ne 0){throw 'Could not read initial credential'}
 $credential=$raw | ConvertFrom-Json
 if($credential.email -ne $Email.Trim().ToLowerInvariant()){throw 'Existing initial credential belongs to another requested owner'}
 $inputSecret=@{apiVersion='v1';kind='Secret';metadata=@{name=$inputName;namespace=$namespace};type='Opaque';stringData=@{
  email=$credential.email;password=$credential.password;totpSecret=$credential.totpSecret;nickname=$Nickname;birthDate=$isoDate;operator=$identity.Arn
 }}
 $inputSecret | ConvertTo-Json -Depth 6 | kubectl create -f - | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Could not create one-time owner input'}
 $deployment=kubectl get deployment account-api -n $namespace -o json | ConvertFrom-Json
 if($LASTEXITCODE -ne 0){throw 'The deployed Account API is required'}
 $pod=$deployment.spec.template.spec
 $pod | Add-Member -NotePropertyName restartPolicy -NotePropertyValue Never -Force
 $container=$pod.containers[0]
 foreach($property in @('startupProbe','livenessProbe','readinessProbe','ports')){$container.PSObject.Properties.Remove($property)}
 $container.command=@('/runtime/workload-launcher')
 $container | Add-Member -NotePropertyName args -NotePropertyValue @('exec','/account-bootstrap-admin') -Force
 $container.resources=@{requests=@{cpu='100m';memory='128Mi'};limits=@{cpu='1000m';memory='256Mi'}}
 $extraEnv=@(@{name='ACCOUNT_BOOTSTRAP_ADMIN';value='true'})
 $fields=@{BOOTSTRAP_ADMIN_EMAIL='email';BOOTSTRAP_ADMIN_PASSWORD='password';BOOTSTRAP_ADMIN_TOTP_SECRET='totpSecret';BOOTSTRAP_ADMIN_NICKNAME='nickname';BOOTSTRAP_ADMIN_DATE_OF_BIRTH='birthDate';BOOTSTRAP_OPERATOR_ARN='operator'}
 foreach($name in $fields.Keys){$extraEnv+=@{name=$name;valueFrom=@{secretKeyRef=@{name=$inputName;key=$fields[$name]}}}}
 $container.env=@($container.env)+$extraEnv
 $job=@{apiVersion='batch/v1';kind='Job';metadata=@{name=$inputName;namespace=$namespace};spec=@{
  backoffLimit=0;activeDeadlineSeconds=300;ttlSecondsAfterFinished=3600;template=@{
   metadata=@{labels=@{'app.kubernetes.io/part-of'='matchmate';'app.kubernetes.io/name'='account';'app.kubernetes.io/component'='account-migrate'}}
   spec=$pod
  }
 }}
 $job | ConvertTo-Json -Depth 60 | kubectl create -f - | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Could not start one-time owner bootstrap'}
 $jobCreated=$true
 kubectl wait --for=condition=complete "job/$inputName" -n $namespace --timeout=300s
 if($LASTEXITCODE -ne 0){kubectl logs "job/$inputName" -n $namespace --all-containers=true --tail=8;throw 'Owner bootstrap did not complete'}
 kubectl logs "job/$inputName" -n $namespace --tail=2
 Write-Output 'The private administrator is prepared. Retrieve its initial password and authenticator setup from AWS Secrets Manager; confirm MFA before signing in.'
} finally {
 if($jobCreated){kubectl delete job $inputName -n $namespace --wait=true --ignore-not-found=true | Out-Null}
 kubectl delete secret $inputName -n $namespace --ignore-not-found=true | Out-Null
 if(Test-Path -LiteralPath $temporaryFile){Remove-Item -LiteralPath $temporaryFile -Force}
}

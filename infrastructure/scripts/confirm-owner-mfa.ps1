param(
 [string]$AwsProfile='matchmate-terraform-staging',
 [string]$Region='ap-south-1'
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$identity=aws sts get-caller-identity --profile $AwsProfile --output json | ConvertFrom-Json
if($LASTEXITCODE -ne 0 -or $identity.Account -ne '821058455182' -or $identity.Arn.EndsWith(':root')){throw 'Expected an authorized non-root operator'}
$raw=aws secretsmanager get-secret-value --secret-id matchmate/staging/account/bootstrap-admin --profile $AwsProfile --region $Region --query SecretString --output text
if($LASTEXITCODE -ne 0){throw 'Could not read initial administrator identity'}
$owner=$raw | ConvertFrom-Json
$namespace='matchmate-account'
$name='owner-mfa-'+[guid]::NewGuid().ToString('N').Substring(0,8)
$deployment=kubectl get deployment account-api -n $namespace -o json | ConvertFrom-Json
if($LASTEXITCODE -ne 0){throw 'The Account deployment is required'}
$secureCode=Read-Host 'Enter the current six-digit code from your enrolled authenticator' -AsSecureString
$code=[Net.NetworkCredential]::new('', $secureCode).Password
if($code -notmatch '^\d{6}$'){throw 'Enter exactly six digits'}
try {
 $secret=@{apiVersion='v1';kind='Secret';metadata=@{name=$name;namespace=$namespace};type='Opaque';stringData=@{email=$owner.email;code=$code}}
 $secret | ConvertTo-Json -Depth 6 | kubectl create -f - | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Could not create one-time MFA input'}
 $pod=$deployment.spec.template.spec
 $pod | Add-Member -NotePropertyName restartPolicy -NotePropertyValue Never -Force
 $container=$pod.containers[0]
 foreach($property in @('startupProbe','livenessProbe','readinessProbe','ports')){$container.PSObject.Properties.Remove($property)}
 $container.command=@('/runtime/workload-launcher')
 # Kubelet expands Secret-backed env references. Values never enter the Job manifest or shell history.
 $container | Add-Member -NotePropertyName args -NotePropertyValue @('exec','/account-admin-mfa','confirm','$(MFA_EMAIL)','$(MFA_CODE)') -Force
 $container.env=@($container.env)+@(
  @{name='MFA_EMAIL';valueFrom=@{secretKeyRef=@{name=$name;key='email'}}},
  @{name='MFA_CODE';valueFrom=@{secretKeyRef=@{name=$name;key='code'}}}
 )
 $job=@{apiVersion='batch/v1';kind='Job';metadata=@{name=$name;namespace=$namespace};spec=@{
  backoffLimit=0;activeDeadlineSeconds=90;ttlSecondsAfterFinished=300;template=@{
   metadata=@{labels=@{'app.kubernetes.io/part-of'='matchmate';'app.kubernetes.io/name'='account';'app.kubernetes.io/component'='account-migrate'}}
   spec=$pod
  }
 }}
 $job | ConvertTo-Json -Depth 60 | kubectl create -f - | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Could not start MFA confirmation'}
 kubectl wait --for=condition=complete "job/$name" -n $namespace --timeout=90s
 if($LASTEXITCODE -ne 0){throw 'MFA confirmation failed. Check the private Job status; an expired code can be retried.'}
 kubectl logs "job/$name" -n $namespace --tail=1
} finally {
 kubectl delete job $name -n $namespace --ignore-not-found=true --wait=true | Out-Null
 kubectl delete secret $name -n $namespace --ignore-not-found=true | Out-Null
 $code=$null; $raw=$null; $owner=$null
 if($secureCode){$secureCode.Dispose()}
}

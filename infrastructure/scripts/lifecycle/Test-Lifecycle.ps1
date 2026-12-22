#requires -Version 7.4
# Offline tests. Every AWS operation must go through the fake below.
. "$PSScriptRoot/Common.ps1"
. "$PSScriptRoot/Storage.ps1"
function Assert-True($Value, $Message) { if (!$Value) { throw $Message } }
function Assert-Throws([scriptblock]$Run) {
    try { & $Run } catch { return }
    throw 'Expected the operation to fail closed.'
}
Confirm-Identity @{Account=$account;Arn="arn:aws:iam::${account}:user/Matchmate"}
Assert-Throws { Confirm-Identity @{Account=$account;Arn="arn:aws:iam::${account}:root"} }
Assert-Throws { Confirm-Identity @{Account='000000000000';Arn="arn:aws:iam::${account}:user/test"} }
$example = @{mode='managed';type='aws_lb';address='module.edge[0].aws_lb.origin[0]';change=@{actions=@('delete')}}
Assert-Plan @($example) retire
Assert-Throws { Assert-Plan @($example) cluster }
$example.address = 'module.registry.aws_ecr_repository.test'
Assert-Throws { Assert-Plan @($example) retire }
$example.address = 'module.postgres[0].aws_db_instance.this'
$example.type = 'aws_db_instance'
Assert-Throws { Assert-Plan @($example) empty }
$example.change.actions = @('delete','create')
Assert-Throws { Assert-Plan @($example) base }
Assert-Throws { Remove-Versions 'foreign' @() }
Assert-Throws { Remove-Versions $web @() }
Assert-Throws { Remove-Batch $web @() }
$edge = @{mode='managed';type='aws_cloudfront_distribution';address='module.edge[0].aws_cloudfront_distribution.web';change=@{
    actions=@('update');before=@{id=$distribution};after=@{enabled=$true;default_cache_behavior=@(@{target_origin_id='web'});origin=@(@{origin_id='web'})}
}}
Assert-Plan @($edge) park
$edge.change.after.enabled = $false
Assert-Throws { Assert-Plan @($edge) park }
Assert-Throws { Remove-Versions $backend @(@{Key='other';VersionId='test'}) }
Assert-True ((Get-Pins).Count -ge 9) 'Missing pinned images'
$vault = Join-Path $env:TEMP ('matchmate-test-' + [guid]::NewGuid())
$journal = "$vault/test.json"
$stateFile = "$vault/test.dpapi"
[IO.Directory]::CreateDirectory($vault) | Out-Null
$status = @{done=@()}
$sample = @{serial=45;lineage='same-lineage';outputs=@{website_distribution_id=@{value=$distribution}}} | ConvertTo-Json -Depth 6
$fake = @{body=$sample;lock=$false}
function Get-Aws([string[]]$Arguments) {
    if ($Arguments[0] -ne 's3api') { throw 'Unexpected API' }
    $k = $Arguments[[array]::IndexOf($Arguments,'--key')+1]
    switch ($Arguments[1]) {
        'put-object' {
            Assert-True ('--if-none-match' -in $Arguments) 'Expected conditional write'
            if ($k -eq "$key.tflock") {
                if ($fake.lock) { throw 'locked' }
                $fake.lock = $true
                return @{VersionId='lock'}
            }
            $fake.body = [IO.File]::ReadAllText($Arguments[[array]::IndexOf($Arguments,'--body')+1])
        }
        'delete-object' { $fake.lock = $false }
        'list-object-versions' {
            $objects = @(@{Key="$key.tflock";VersionId='lock';IsLatest=$true})
            if ($fake.body) { $objects += @{Key=$key;VersionId='data';IsLatest=$true;ETag='etag'} }
            return @{Versions=$objects}
        }
        'get-object' { [IO.File]::WriteAllText($Arguments[-1],$fake.body) }
        'delete-objects' {
            Assert-True ($fake.lock -and (Test-Path $stateFile)) 'Cannot delete state before the lock and local copy'
            $fake.body = $null
        }
        default { throw 'Unknown API in test' }
    }
}
try {
    Move-State
    Assert-True (!$fake.body -and !$fake.lock) 'State not parked'
    Move-State
    $fake.body = 'other writer'
    Assert-Throws { Move-State -ToCloud }
    Assert-True ($fake.body -eq 'other writer') 'Overwrote another writer'
    $fake.body = $null
    Move-State -ToCloud
    Move-State -ToCloud
    Assert-True ($fake.body -ceq $sample) 'Restore mismatch'
    Assert-True (!(Test-Path "$vault/state.tmp")) 'Plaintext state remains'
    $status.serial++
    Assert-Throws { Read-ParkedState }
    Invoke-Stage 'once' { $fake.ran = $true }
    Invoke-Stage 'once' { throw 'Stage executed twice' }
    Assert-True $fake.ran 'Stage not run'
    Write-Host 'Lifecycle guard, retry and encrypted state tests passed.'
} finally {
    Remove-Item -LiteralPath $journal,$stateFile -ErrorAction SilentlyContinue
    [IO.Directory]::Delete($vault)
}

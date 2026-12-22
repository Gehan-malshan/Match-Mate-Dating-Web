function Get-Versions($Bucket) {
    if ($Bucket -notin $web,$backend) { throw 'Unexpected bucket.' }
    $items = Get-Aws @('s3api','list-object-versions','--bucket',$Bucket,'--expected-bucket-owner',$account)
    foreach ($obj in (@($items.Versions) + @($items.DeleteMarkers))) {
        if (!$obj) { continue }
        if ($Bucket -eq $backend -and $obj.Key -notin $key,"$key.tflock") { throw 'Shared backend detected.' }
        $obj
    }
}
function Remove-Versions($Bucket,$Items) {
    if ($Bucket -notin $web,$backend) { throw 'Unexpected bucket.' }
    $batch = @()
    foreach ($obj in $Items) {
        if (!$obj.VersionId -or ($Bucket -eq $backend -and $obj.Key -notin $key,"$key.tflock")) { throw 'Unrecognized version.' }
        $batch += @{Key=$obj.Key;VersionId=$obj.VersionId}
        if ($batch.Count -eq 200) { Remove-Batch $Bucket $batch; $batch = @() }
    }
    if ($batch.Count) { Remove-Batch $Bucket $batch }
}
function Remove-Batch($Bucket,$Batch) {
    $file = "$vault/versions.json"
    try {
        @{Objects=$Batch;Quiet=$true} | ConvertTo-Json -Depth 5 -Compress | Set-Content -LiteralPath $file -Encoding utf8NoBOM
        $reply = Get-Aws @('s3api','delete-objects','--bucket',$Bucket,'--expected-bucket-owner',$account,'--delete',"file://$file")
        if ($reply.Errors) { throw 'Bucket cleanup incomplete.' }
    } finally { Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue }
}
function Read-ParkedState {
    $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($stateFile),$null,'CurrentUser')
    $state = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json -AsHashtable -Depth 100
    if (!$state.lineage -or $state.lineage -ne $status.lineage -or $state.serial -ne $status.serial -or
        $state.outputs.website_distribution_id.value -ne $distribution -or $state.outputs.eks_cluster_name -or
        $state.outputs.postgres_endpoint -or $state.outputs.jenkins_controller_instance_id) { throw 'Invalid parked state.' }
    return ,$bytes
}
function Move-State([switch]$ToCloud) {
    # Refuse another Terraform writer. Delete versions under our own lock only.
    $plain = "$vault/state.tmp"
    $lock = "$vault/lock.tmp"
    $lockId = $null
    try {
        @{ID=[guid]::NewGuid().ToString();Operation='MatchMate lifecycle';Path="$backend/$key"} | ConvertTo-Json | Set-Content -LiteralPath $lock
        $lockId = (Get-Aws @('s3api','put-object','--bucket',$backend,'--key',"$key.tflock",'--body',$lock,'--if-none-match','*','--expected-bucket-owner',$account)).VersionId
        if (!$lockId) { throw 'State bucket versioning is required.' }
        $items = @(Get-Versions $backend | Where-Object VersionId -ne $lockId)
        $current = @($items | Where-Object { $_.Key -eq $key -and $_.IsLatest -and $_.ETag })
        if ($current.Count) {
            Get-Aws @('s3api','get-object','--bucket',$backend,'--key',$key,'--version-id',$current[0].VersionId,'--expected-bucket-owner',$account,$plain) | Out-Null
        }
        if ($ToCloud) {
            $bytes = Read-ParkedState
            if ($current.Count) {
                if (![Linq.Enumerable]::SequenceEqual([byte[]]$bytes,[IO.File]::ReadAllBytes($plain))) { throw 'Remote state changed. Refusing overwrite.' }
            } else {
                [IO.File]::WriteAllBytes($plain,$bytes)
                Get-Aws @('s3api','put-object','--bucket',$backend,'--key',$key,'--body',$plain,'--server-side-encryption','AES256','--if-none-match','*','--expected-bucket-owner',$account) | Out-Null
            }
        } else {
            if (!$status.saved) {
                if (!$current.Count) { throw 'No state to park.' }
                $bytes = [IO.File]::ReadAllBytes($plain)
                $state = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json -AsHashtable -Depth 100
                $status.lineage = $state.lineage
                $status.serial = $state.serial
                [IO.File]::WriteAllBytes($stateFile,[Security.Cryptography.ProtectedData]::Protect($bytes,$null,'CurrentUser'))
                $status.saved = $true
                Save-Progress
            }
            $checked = Read-ParkedState
            if ($current.Count -and ![Linq.Enumerable]::SequenceEqual([byte[]]$checked,[IO.File]::ReadAllBytes($plain))) { throw 'Parked state mismatch.' }
            # Old versions first, so a partial failure cannot resurrect stale state.
            Remove-Versions $backend @($items | Where-Object { !$_.IsLatest })
            Remove-Versions $backend @($items | Where-Object IsLatest)
        }
    } finally {
        Remove-Item -LiteralPath $plain,$lock -ErrorAction SilentlyContinue
        if ($lockId) { Get-Aws @('s3api','delete-object','--bucket',$backend,'--key',"$key.tflock",'--version-id',$lockId,'--expected-bucket-owner',$account) | Out-Null }
    }
}
function Get-Database {
    (Get-Aws @('rds','describe-db-instances')).DBInstances | Where-Object DBInstanceIdentifier -eq $dbName
}
function Get-Secrets {
    foreach ($item in (Get-Aws @('secretsmanager','list-secrets')).SecretList) {
        if ($item.Name.StartsWith('matchmate/staging/')) {
            if ($item.Name.Substring(18) -notin $secretNames) { throw 'Unrecognized project secret. Review scope.' }
            $item.ARN
        }
    }
}
function Get-Snapshots {
    (Get-Aws @('rds','describe-db-snapshots','--snapshot-type','manual')).DBSnapshots | Where-Object DBInstanceIdentifier -eq $dbName
}
function Get-Disks {
    $volumes = (Get-Aws @('ec2','describe-volumes')).Volumes
    foreach ($v in $volumes) {
        $tags = @{}
        foreach ($tag in $v.Tags) { $tags[$tag.Key] = $tag.Value }
        if (($tags['kubernetes.io/created-for/pvc/namespace'] -in 'matchmate-observability','matchmate-messaging' -and
            $tags.ContainsKey("kubernetes.io/cluster/$cluster")) -or
            ($tags['eks:cluster-name'] -eq $cluster -and $tags['eks:nodegroup-name'] -eq "$cluster-spot")) { $v.VolumeId }
    }
}
function New-Inventory {
    $outputs = Get-Outputs
    $id = $outputs.jenkins_controller_instance_id.value
    $db = Get-Database
    if (!$db.DbiResourceId -or $db.DBSubnetGroup.VpcId -ne $outputs.vpc_id.value -or $outputs.eks_cluster_name.value -ne $cluster -or $id -notmatch '^i-[a-f0-9]+$') { throw 'Staging topology mismatch.' }
    $node = (Get-Aws @('ec2','describe-instances','--instance-ids',$id)).Reservations[0].Instances[0]
    $disk = @($node.BlockDeviceMappings | Where-Object DeviceName -eq $node.RootDeviceName)
    if ($node.VpcId -ne $outputs.vpc_id.value -or $disk.Count -ne 1 -or !$disk[0].Ebs.VolumeId -or !$node.SpotInstanceRequestId) { throw 'Expected the staging Spot controller.' }
    $snapshots = @(Get-Snapshots)
    foreach ($snap in $snapshots) {
        if ($snap.DbiResourceId -ne $db.DbiResourceId -or $snap.Status -ne 'available') { throw 'Review staging snapshot ownership.' }
    }
    $versions = @(Get-Versions $backend)
    if ($versions | Where-Object { $_.Key -eq "$key.tflock" -and $_.IsLatest -and $_.ETag }) { throw 'Active Terraform lock.' }
    if ((Get-Aws @('s3api','get-bucket-versioning','--bucket',$backend)).Status -ne 'Enabled') { throw 'Enable state versioning first.' }
    return @{phase='shutdown';done=@();spot=$node.SpotInstanceRequestId;vpc=$node.VpcId;node=$id
        disks=@($disk[0].Ebs.VolumeId) + @(Get-Disks);database=$db.DbiResourceId
        snapshots=@($snapshots | ForEach-Object { $_.DBSnapshotIdentifier })
        secrets=@(Get-Secrets);pins=$pins;revision=$revision}
}
function Remove-Database {
    $db = Get-Database
    if ($db) {
        if ($db.DbiResourceId -ne $status.database) { throw 'Database identity changed.' }
        if ($db.DBInstanceStatus -ne 'deleting') {
            if ($db.PendingModifiedValues.Count) { throw 'Pending RDS modifications require review.' }
            if ($db.DeletionProtection) {
                Get-Aws @('rds','modify-db-instance','--db-instance-identifier',$dbName,'--no-deletion-protection','--apply-immediately') | Out-Null
                Wait-Until 'RDS protection update' { $item=Get-Database; !$item.DeletionProtection -and $item.DBInstanceStatus -eq 'available' }
            }
            Get-Aws @('rds','delete-db-instance','--db-instance-identifier',$dbName,'--skip-final-snapshot','--delete-automated-backups') | Out-Null
        }
        Wait-Until 'RDS deletion' { !(Get-Database) } 2400
    }
    foreach ($snap in Get-Snapshots) {
        if ($snap.DBSnapshotIdentifier -notin $status.snapshots -or $snap.DbiResourceId -ne $status.database) { throw 'Unexpected snapshot.' }
        if ($snap.Status -ne 'deleting') { Get-Aws @('rds','delete-db-snapshot','--db-snapshot-identifier',$snap.DBSnapshotIdentifier) | Out-Null }
    }
    foreach ($arn in Get-Secrets) {
        if ($arn -notin $status.secrets) { throw 'Unexpected secret.' }
        Get-Aws @('secretsmanager','delete-secret','--secret-id',$arn,'--force-delete-without-recovery') | Out-Null
    }
    Wait-Until 'secret and snapshot deletion' { !(Get-Secrets) -and !(Get-Snapshots) }
}
function Clear-Storage {
    $ids = @($status.disks + @(Get-Disks) | Sort-Object -Unique)
    foreach ($v in (Get-Aws @('ec2','describe-volumes')).Volumes) {
        if ($v.VolumeId -notin $ids -or $v.State -eq 'deleting') { continue }
        if ($v.State -ne 'available' -or $v.Attachments.Count) { throw 'A staging disk is still attached. Retry after detachment.' }
        Get-Aws @('ec2','delete-volume','--volume-id',$v.VolumeId) | Out-Null
    }
    Wait-Until 'EBS cleanup' { !((Get-Aws @('ec2','describe-volumes')).Volumes | Where-Object VolumeId -in $ids) }
    foreach ($repo in $repositories) {
        $name = "matchmate/staging/$repo"
        $images = (Get-Aws @('ecr','list-images','--repository-name',$name)).imageIds
        foreach ($digest in @($images | ForEach-Object { $_.imageDigest } | Sort-Object -Unique)) {
            $result = Get-Aws @('ecr','batch-delete-image','--repository-name',$name,'--image-ids',"imageDigest=$digest")
            if ($result.failures) { throw 'ECR cleanup failed.' }
        }
        if ((Get-Aws @('ecr','list-images','--repository-name',$name)).imageIds) { throw 'ECR is not empty.' }
    }
    Remove-Versions $web @(Get-Versions $web)
    if (Get-Versions $web) { throw 'Website versions remain.' }
}

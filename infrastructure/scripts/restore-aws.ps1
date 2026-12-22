#requires -Version 7.4
[CmdletBinding()]
param([switch]$Execute)
& pwsh -NoProfile -File "$PSScriptRoot/lifecycle/Invoke-Staging.ps1" -Action Restore -Execute:$Execute
if ($LASTEXITCODE) { throw 'Restore did not complete. Provisioned resources can incur charges. Retry the restore.' }

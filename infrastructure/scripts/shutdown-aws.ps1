#requires -Version 7.4
[CmdletBinding()]
param([switch]$Execute)
# Run in a child so AWS, Terraform and Kubernetes overrides never leak into the caller.
& pwsh -NoProfile -File "$PSScriptRoot/lifecycle/Invoke-Staging.ps1" -Action Shutdown -Execute:$Execute
if ($LASTEXITCODE) { throw 'Shutdown did not complete. Review the checkpoint before retrying.' }

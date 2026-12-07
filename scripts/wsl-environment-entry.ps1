# Copyright (c) Procix Software India. Licensed under the MIT License.
# Authenticated fixed file, invoked only by the independently trusted C# root.
# The sealed asset type has a private constructor and is created after genuine
# signed inventory verification. No request can provide a substitute owner.
class InsrcWslSignedBootstrapOwnerV1 : InsrcWslBootstrapOwnerV1 {
    [Insrc.Wsl.SignedBootstrapAssetsV1]$Assets
    InsrcWslSignedBootstrapOwnerV1([Insrc.Wsl.SignedBootstrapAssetsV1]$assets){
        if($null -eq $assets){throw 'unauthenticated-bootstrap'}
        $this.Assets=$assets
    }
    [IO.FileStream] OpenAuthenticatedObserver(){return $this.Assets.Observer()}
    [IO.Stream] OpenAuthenticatedLinuxProbe(){return $this.Assets.LinuxProbe()}
    [void] VerifyCurrentHost([string]$distribution,[string]$user,[uint32]$uid){$this.Assets.Recheck($distribution,$user,$uid)}
}
$ErrorActionPreference='Stop'
if($null -eq $__insrcVerifiedAssets -or $__insrcVerifiedAssets -isnot [Insrc.Wsl.SignedBootstrapAssetsV1]){throw 'unauthenticated-bootstrap'}
$owner=[InsrcWslSignedBootstrapOwnerV1]::new($__insrcVerifiedAssets)
Invoke-InsrcWslEnvironmentObservation -Owner $owner -DistributionName $__insrcDistribution -LinuxUser $__insrcLinuxUser -LinuxUid $__insrcLinuxUid -BudgetClass $__insrcBudgetClass -LinuxRequestBase64 $__insrcLinuxRequestBase64

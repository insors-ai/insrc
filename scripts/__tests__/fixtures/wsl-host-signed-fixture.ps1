# Copyright (c) Procix Software India. Licensed under the MIT License.
# Real signature verification with an ephemeral TEST issuer, not release authority.
param([Parameter(Mandatory=$true)][string]$SourceRoot,
      [Parameter(Mandatory=$true)][string]$DistributionName,
      [Parameter(Mandatory=$true)][string]$LinuxUser,
      [Parameter(Mandatory=$true)][uint32]$LinuxUid)
$ErrorActionPreference='Stop'
[Console]::InputEncoding=New-Object Text.UTF8Encoding($false,$true)
$utf8=New-Object Text.UTF8Encoding($false,$true)
$root=Join-Path ([IO.Path]::GetTempPath()) ('insrc-wsl-signed-fixture-'+[Guid]::NewGuid().ToString('N'))
$null=[IO.Directory]::CreateDirectory($root)
$rsa=New-Object Security.Cryptography.RSACng(3072)
$public=$rsa.ExportParameters($false)
$source=[IO.File]::ReadAllText((Join-Path $SourceRoot 'src/native/wsl-environment/bootstrap.cs')).Replace('__INSRC_WSL_INSTALLER_RSA_MODULUS__',[Convert]::ToBase64String($public.Modulus)).Replace('__INSRC_WSL_INSTALLER_LANE__','source')
$observerSource=[IO.File]::ReadAllText((Join-Path $SourceRoot 'src/native/wsl-environment/observer.cs'))
$references=@('System.Core.dll','System.Web.Extensions.dll')
function Compile-Bootstrap([string]$Code,[string]$Output){$tempSource=Join-Path $root ('compile-'+[Guid]::NewGuid().ToString('N')+'.cs');try{[IO.File]::WriteAllText($tempSource,$Code,$utf8);Add-Type -Path @($tempSource,(Join-Path $SourceRoot 'src/native/wsl-environment/profile-store.cs')) -ReferencedAssemblies $references -OutputAssembly $Output -OutputType ConsoleApplication}finally{[IO.File]::Delete($tempSource)}}
function Hash-Bytes([byte[]]$Bytes){$sha=[Security.Cryptography.SHA256]::Create();try{return [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}}
function Sign-Inventory([string]$Role='installer',[string]$Lane='source'){
 $lines=@('insrc-wsl-bootstrap-inventory-v1',('lane='+$Lane),('role='+$Role),'operation=s1-fixed-v1','sequence=1')
 foreach($name in @('observer.exe','context-probe.exe','wsl-environment.ps1','wsl-environment-entry.ps1','wsl-environment-probe.sh','system-wsl.exe')){
  $path=Join-Path $root $name;if($name -ceq 'system-wsl.exe'){$path=Join-Path ([Environment]::GetFolderPath('System')) 'wsl.exe'}
  $bytes=[IO.File]::ReadAllBytes($path);$lines+=($name+' '+$bytes.Length+' '+(Hash-Bytes $bytes))
 }
 $body=$utf8.GetBytes(($lines -join "`n")+"`n");$prefix=$utf8.GetBytes("insrc.wsl.bootstrap-inventory.v1`0");$framed=New-Object byte[] ($prefix.Length+$body.Length);[Array]::Copy($prefix,0,$framed,0,$prefix.Length);[Array]::Copy($body,0,$framed,$prefix.Length,$body.Length)
 $signature=$rsa.SignData($framed,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
 [IO.File]::WriteAllBytes((Join-Path $root 'bootstrap.inventory.v1'),$body);[IO.File]::WriteAllBytes((Join-Path $root 'bootstrap.inventory.v1.sig'),$signature)
}
function Invoke-Bootstrap([string]$Image,[int]$Limit=20000){
 $p=New-Object Diagnostics.Process;$p.StartInfo.FileName=$Image;$p.StartInfo.Arguments='observe-v1 '+[Convert]::ToBase64String($utf8.GetBytes($DistributionName))+' '+[Convert]::ToBase64String($utf8.GetBytes($LinuxUser))+' '+$LinuxUid+' warm';$p.StartInfo.UseShellExecute=$false;$p.StartInfo.RedirectStandardOutput=$true;$p.StartInfo.RedirectStandardError=$true;$clock=[Diagnostics.Stopwatch]::StartNew();$started=$false
 try{$started=$p.Start();$out=$p.StandardOutput.ReadToEndAsync();$err=$p.StandardError.ReadToEndAsync();if(-not $p.WaitForExit($Limit)){throw 'fixture-parent-unbounded'};return [ordered]@{exitCode=$p.ExitCode;elapsedMs=$clock.ElapsedMilliseconds;stdout=$out.Result;stderr=$err.Result}}
 finally{if($started -and -not $p.HasExited){$p.Kill();if(-not $p.WaitForExit(5000)){throw 'fixture-parent-closure-unavailable'}};$p.Dispose()}
}
$files=@('observer.exe','context-probe.exe','bootstrap.exe','bootstrap-slow.exe','wsl-environment.ps1','wsl-environment-entry.ps1','wsl-environment-probe.sh','bootstrap.inventory.v1','bootstrap.inventory.v1.sig','entry-sentinel')
$result=$null
try{
 Add-Type -TypeDefinition $observerSource -ReferencedAssemblies 'System.Web.Extensions.dll' -OutputAssembly (Join-Path $root 'observer.exe') -OutputType ConsoleApplication
 # This authentication-only fixture does not invoke its Linux stub's context image.
 [IO.File]::Copy((Join-Path $root 'observer.exe'),(Join-Path $root 'context-probe.exe'))
 [IO.File]::WriteAllBytes((Join-Path $root 'wsl-environment.ps1'),[IO.File]::ReadAllBytes((Join-Path $SourceRoot 'scripts/wsl-environment.ps1')))
 $entry=[IO.File]::ReadAllText((Join-Path $SourceRoot 'scripts/wsl-environment-entry.ps1'))
 # An exact private marker proves whether authenticated entry code ran. No user
 # data, application store or distribution configuration is modified.
 $sentinel=Join-Path $root 'entry-sentinel';$entry="[IO.File]::WriteAllText('"+$sentinel.Replace("'","''")+"','entered')`n"+$entry
 [IO.File]::WriteAllBytes((Join-Path $root 'wsl-environment-entry.ps1'),$utf8.GetBytes($entry))
 $probe='test "$(/usr/bin/id -u)" = "$2" || exit 3; printf ''{"uid":%s,"user":"%s"}\n'' "$(/usr/bin/id -u)" "$(/usr/bin/id -un)"'+"`n"
 [IO.File]::WriteAllBytes((Join-Path $root 'wsl-environment-probe.sh'),$utf8.GetBytes($probe))
 Sign-Inventory
 $source=$source.Replace('__INSRC_WSL_INVENTORY_SHA256__',(Hash-Bytes ([IO.File]::ReadAllBytes((Join-Path $root 'bootstrap.inventory.v1')))))
 Compile-Bootstrap $source (Join-Path $root 'bootstrap.exe')
 $needle='   PinDirectories(root);';if(($source.Split(@($needle),[StringSplitOptions]::None)).Count -ne 2){throw 'fault-injection-point'}
 Compile-Bootstrap ($source.Replace($needle,'   Thread.Sleep(20000); PinDirectories(root);')) (Join-Path $root 'bootstrap-slow.exe')
 $positiveInventory=[IO.File]::ReadAllBytes((Join-Path $root 'bootstrap.inventory.v1'));$positiveSignature=[IO.File]::ReadAllBytes((Join-Path $root 'bootstrap.inventory.v1.sig'));$imageHash=Hash-Bytes ([IO.File]::ReadAllBytes((Join-Path $root 'bootstrap.exe')))
 $positive=Invoke-Bootstrap (Join-Path $root 'bootstrap.exe');$data=$positive.stdout|ConvertFrom-Json
 if($positive.exitCode -ne 0 -or $null -eq $data.hostBeforeBase64 -or [IO.File]::Exists($sentinel)){throw ('signed-positive-failed: '+($positive|ConvertTo-Json -Compress))}
 $previousPolicy=$env:PSExecutionPolicyPreference
 try{$env:PSExecutionPolicyPreference='Restricted';$restricted=Invoke-Bootstrap (Join-Path $root 'bootstrap.exe')}finally{$env:PSExecutionPolicyPreference=$previousPolicy}
 if($restricted.exitCode -ne 0 -or [IO.File]::Exists($sentinel)){throw 'compiled-bootstrap-depends-on-script-policy'}
 $sigPath=Join-Path $root 'bootstrap.inventory.v1.sig';$signature=[IO.File]::ReadAllBytes($sigPath);$signature[0]=$signature[0] -bxor 1;[IO.File]::WriteAllBytes($sigPath,$signature)
 $badSignature=Invoke-Bootstrap (Join-Path $root 'bootstrap.exe');if($badSignature.exitCode -eq 0 -or [IO.File]::Exists($sentinel)){throw 'invalid-signature-executed-entry'}
 Sign-Inventory -Role production
 $wrongRole=Invoke-Bootstrap (Join-Path $root 'bootstrap.exe');if($wrongRole.exitCode -eq 0 -or [IO.File]::Exists($sentinel)){throw 'wrong-role-executed-entry'}
 Sign-Inventory -Lane managed
 $wrongLane=Invoke-Bootstrap (Join-Path $root 'bootstrap.exe');if($wrongLane.exitCode -eq 0 -or [IO.File]::Exists($sentinel)){throw 'wrong-lane-executed-entry'}
 Sign-Inventory
 [IO.File]::AppendAllText((Join-Path $root 'wsl-environment-entry.ps1'),"`n# byte drift",$utf8)
 $changedAsset=Invoke-Bootstrap (Join-Path $root 'bootstrap.exe');if($changedAsset.exitCode -eq 0 -or [IO.File]::Exists($sentinel)){throw 'changed-asset-executed-entry'}
 [IO.File]::WriteAllBytes((Join-Path $root 'wsl-environment-entry.ps1'),$utf8.GetBytes($entry));Sign-Inventory
 $timeout=Invoke-Bootstrap (Join-Path $root 'bootstrap-slow.exe');$failure=$timeout.stdout|ConvertFrom-Json
 if($failure.phase -cne 'unavailable' -or $failure.reason -cne 'timeout' -or $timeout.elapsedMs -gt 15000 -or [IO.File]::Exists($sentinel)){throw ('authentication-timeout-unbounded: '+($timeout|ConvertTo-Json -Compress))}
 $result=[ordered]@{kind='insrc-wsl-host-signed-development-fixture-v1';authority='ephemeral test issuer; genuine RSA verification, not release qualification';positive=$positive;restrictedPolicy=$restricted;invalidSignature=$badSignature;wrongRole=$wrongRole;wrongLane=$wrongLane;changedAsset=$changedAsset;authenticationTimeout=$timeout;sourceSha256=(Hash-Bytes $utf8.GetBytes([IO.File]::ReadAllText((Join-Path $SourceRoot 'src/native/wsl-environment/bootstrap.cs'))));publicModulusSha256=(Hash-Bytes $public.Modulus);publicModulusBase64=[Convert]::ToBase64String($public.Modulus);inventoryBase64=[Convert]::ToBase64String($positiveInventory);signatureBase64=[Convert]::ToBase64String($positiveSignature);imageSha256=$imageHash}
}finally{
 $rsa.Dispose();foreach($name in $files){$p=Join-Path $root $name;if([IO.File]::Exists($p)){[IO.File]::Delete($p)}};[IO.Directory]::Delete($root)
}
$result['currentFixtureCleanupConfirmed']=(-not [IO.Directory]::Exists($root))
$result|ConvertTo-Json -Depth 8 -Compress

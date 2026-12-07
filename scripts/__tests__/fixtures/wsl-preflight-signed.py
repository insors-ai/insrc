# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Emit a fixed Windows development job; no VM access and no policy change here.

The job requires full native preflight with unchanged default policy and an
explicit Restricted process scope. It never permits a weaker execution policy.
All keys/policies are test-only and all files live in freshly owned fixture roots.
"""
import argparse, base64, pathlib

def windows_job(repo):
 b64=lambda b:base64.b64encode(b).decode('ascii')
 files={
 'observer.cs':'src/native/wsl-environment/observer.cs',
 'context-probe.cs':'src/native/wsl-environment/context-probe.cs',
 'bootstrap.cs':'src/native/wsl-environment/bootstrap.cs',
 'profile-store.cs':'src/native/wsl-environment/profile-store.cs',
 'wsl-environment.ps1':'scripts/wsl-environment.ps1',
 'wsl-environment-entry.ps1':'scripts/wsl-environment-entry.ps1',
 'wsl-environment-probe.sh':'scripts/wsl-environment-probe.sh',
 'main.c':'src/native/source-actor/main.c',
 }
 script=r'''$ErrorActionPreference='Stop'
[Console]::InputEncoding=New-Object Text.UTF8Encoding($false,$true)
$utf8=New-Object Text.UTF8Encoding($false,$true)
$root=Join-Path ([IO.Path]::GetTempPath()) ('insrc-wsl-signed-t5-'+[Guid]::NewGuid().ToString('N'))
$null=[IO.Directory]::CreateDirectory($root)
$prepared=$null;$issuer=$null;$result=$null;$closed=$false;$linuxCleanup=$false
function Hash([string]$Path){$sha=[Security.Cryptography.SHA256]::Create();try{return [BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($Path))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}}
function Run([string]$Image,[string]$Arguments,[byte[]]$InputBytes=@(),[int]$Limit=130000,[string]$ProcessPolicy=''){
 $p=New-Object Diagnostics.Process;$p.StartInfo.FileName=$Image;$p.StartInfo.Arguments=$Arguments;$p.StartInfo.UseShellExecute=$false;$p.StartInfo.CreateNoWindow=$true;$p.StartInfo.RedirectStandardInput=$true;$p.StartInfo.RedirectStandardOutput=$true;$p.StartInfo.RedirectStandardError=$true
 if($ProcessPolicy.Length -gt 0){$p.StartInfo.EnvironmentVariables['PSExecutionPolicyPreference']=$ProcessPolicy}
 $clock=[Diagnostics.Stopwatch]::StartNew();$started=$false
 try{$started=$p.Start();$o=$p.StandardOutput.ReadToEndAsync();$e=$p.StandardError.ReadToEndAsync();$write=$p.StandardInput.BaseStream.WriteAsync($InputBytes,0,$InputBytes.Length);if(-not $write.Wait(15000)){throw 'fixture-input-timeout'};$p.StandardInput.Close();if(-not $p.WaitForExit($Limit)){throw 'fixture-timeout'};return [ordered]@{exitCode=$p.ExitCode;elapsedMs=$clock.ElapsedMilliseconds;stdout=$o.Result;stderr=$e.Result}}
 finally{if($started -and -not $p.HasExited){$p.Kill();if(-not $p.WaitForExit(5000)){throw 'fixture-process-closure-unavailable'}};$p.Dispose()}
}
function Linux([string]$Mode,$Data){
 $json=$Data|ConvertTo-Json -Depth 12 -Compress;$bytes=$utf8.GetBytes($json)
 $r=Run $wsl ('--distribution Ubuntu-24.04 --user subhoghosh --exec /usr/bin/python3 -I -S -B -c "'+$linuxCode+'" '+$Mode) $bytes
 if($r.exitCode -ne 0){throw ('fixture Linux operation failed: '+$r.stderr)}
 return $r.stdout|ConvertFrom-Json
}
try{
'''
 for target,path in files.items():script+=" [IO.File]::WriteAllBytes((Join-Path $root '"+target+"'),[Convert]::FromBase64String('"+b64((repo/path).read_bytes())+"'))\n"
 driver=(repo/'scripts/__tests__/fixtures/wsl-preflight-signed-linux.py').read_bytes()
 script+="$linuxCode=\"import base64;exec(base64.b64decode('"+b64(driver)+"'))\"\n"
 script+=r''' $wsl=Join-Path ([Environment]::GetFolderPath('System')) 'wsl.exe';$service=Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'WSL\wslservice.exe';$kernel=Join-Path ([IO.Path]::GetDirectoryName($service)) 'tools\kernel'
 $config=Join-Path ([Environment]::GetFolderPath('UserProfile')) '.wslconfig';$configHash='absent';if([IO.File]::Exists($config)){$configHash=Hash $config}
 $contextSource=Join-Path $root 'context-probe.cs';$code=[IO.File]::ReadAllText($contextSource).Replace('__INSRC_WSL_SYSTEM_IMAGE_SHA256__',(Hash $wsl)).Replace('__INSRC_WSL_SERVICE_IMAGE_SHA256__',(Hash $service)).Replace('__INSRC_WSL_KERNEL_IMAGE_SHA256__',(Hash $kernel)).Replace('__INSRC_WSL_CONFIG_SHA256_OR_ABSENT__',$configHash);[IO.File]::WriteAllText($contextSource,$code,$utf8)
 $csc=Join-Path ([Environment]::GetFolderPath('Windows')) 'Microsoft.NET\Framework64\v4.0.30319\csc.exe';$context=Join-Path $root 'context-probe.exe';$observer=Join-Path $root 'observer.exe';$observerSource=Join-Path $root 'observer.cs'
 $compilation=Run $csc ('/nologo /target:exe /platform:x64 /main:Insrc.Wsl.ContextProbe /r:System.Web.Extensions.dll /out:"'+$context+'" "'+$contextSource+'" "'+$observerSource+'"');if($compilation.exitCode -ne 0){throw ('context compile: '+$compilation.stdout)}
 $compiledObserver=Run $csc ('/nologo /target:exe /platform:x64 /main:Insrc.Wsl.Observer /r:System.Web.Extensions.dll /out:"'+$observer+'" "'+$observerSource+'"');if($compiledObserver.exitCode -ne 0){throw ('observer compile: '+$compiledObserver.stdout)}
 $os=[Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SOFTWARE\Microsoft\Windows NT\CurrentVersion');try{$hostBuild=$os.GetValue('CurrentBuildNumber')+'.'+$os.GetValue('UBR')}finally{$os.Dispose()}
 $prepared=Linux prepare ([ordered]@{token=[Guid]::NewGuid().ToString('N');sourceActor=[Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $root 'main.c')));probe=[Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $root 'wsl-environment-probe.sh')));hostBuild=$hostBuild;wslVersion=[Diagnostics.FileVersionInfo]::GetVersionInfo($service).ProductVersion;wslExecutableVersion=[Diagnostics.FileVersionInfo]::GetVersionInfo($wsl).FileVersion;contextProbeSha256=(Hash $context)})
 [IO.File]::WriteAllBytes((Join-Path $root 'wsl-environment-probe.sh'),[Convert]::FromBase64String($prepared.preparedProbeBase64))
 $names=@('observer.exe','context-probe.exe','wsl-environment.ps1','wsl-environment-entry.ps1','wsl-environment-probe.sh','system-wsl.exe');$lines=@('insrc-wsl-bootstrap-inventory-v1','lane=source','role=installer','operation=s1-fixed-v1','sequence=1')
 foreach($name in $names){$file=Join-Path $root $name;if($name -ceq 'system-wsl.exe'){$file=$wsl};$length=([IO.FileInfo]$file).Length;$lines+=($name+' '+$length+' '+(Hash $file))}
 $inventory=$utf8.GetBytes(($lines -join "`n")+"`n");$prefix=$utf8.GetBytes("insrc.wsl.bootstrap-inventory.v1`0");$framed=New-Object byte[] ($prefix.Length+$inventory.Length);[Array]::Copy($prefix,0,$framed,0,$prefix.Length);[Array]::Copy($inventory,0,$framed,$prefix.Length,$inventory.Length)
 $issuer=New-Object Security.Cryptography.RSACng(3072);$public=$issuer.ExportParameters($false);$signature=$issuer.SignData($framed,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
 [IO.File]::WriteAllBytes((Join-Path $root 'bootstrap.inventory.v1'),$inventory);[IO.File]::WriteAllBytes((Join-Path $root 'bootstrap.inventory.v1.sig'),$signature)
 $bootstrapSource=Join-Path $root 'bootstrap.cs';$bootstrap=[IO.File]::ReadAllText($bootstrapSource).Replace('__INSRC_WSL_INSTALLER_RSA_MODULUS__',[Convert]::ToBase64String($public.Modulus)).Replace('__INSRC_WSL_INSTALLER_LANE__','source').Replace('__INSRC_WSL_INVENTORY_SHA256__',(Hash (Join-Path $root 'bootstrap.inventory.v1')));[IO.File]::WriteAllText($bootstrapSource,$bootstrap,$utf8)
 $image=Join-Path $root 'bootstrap.exe';$profileSource=Join-Path $root 'profile-store.cs'
 # A compile-time private test root; the product accepts no root override.
 $profileStateRoot=Join-Path $root 'profiles';$profileCode=[IO.File]::ReadAllText($profileSource);$profileNeedle='return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"insrc-wsl-profiles-v1");'
 if(-not $profileCode.Contains($profileNeedle)){throw 'profile fixture root injection point'}
 [IO.File]::WriteAllText($profileSource,$profileCode.Replace($profileNeedle,('return @"'+$profileStateRoot+'";')),$utf8)
 $compiledRoot=Run $csc ('/nologo /target:exe /platform:x64 /main:Insrc.Wsl.BootstrapHost /r:System.Web.Extensions.dll /out:"'+$image+'" "'+$bootstrapSource+'" "'+$profileSource+'"');if($compiledRoot.exitCode -ne 0){throw ('bootstrap compile: '+$compiledRoot.stdout)}
 $arguments='observe-v1 '+[Convert]::ToBase64String($utf8.GetBytes('Ubuntu-24.04'))+' '+[Convert]::ToBase64String($utf8.GetBytes('subhoghosh'))+' 1000 cold '+$prepared.requestBase64
'''
 script+=r''' $normal=Run $image $arguments
 $frame=$normal.stdout|ConvertFrom-Json
 if($normal.exitCode -ne 0 -or $null -eq $frame.linuxBase64){throw ('default-policy-native-preflight-failed: '+($normal|ConvertTo-Json -Compress))}
 $linuxReport=$utf8.GetString([Convert]::FromBase64String($frame.linuxBase64))|ConvertFrom-Json
 if($linuxReport.phase -cne 'observed' -or -not $linuxReport.fixtureClosed -or -not $linuxReport.capabilities.peerPidfd){throw 'default-policy-observation-invalid'}
 $restricted=Run $image $arguments @() 130000 'Restricted';$restrictedFrame=$restricted.stdout|ConvertFrom-Json
 if($restricted.exitCode -ne 0 -or $null -eq $restrictedFrame.linuxBase64){throw ('restricted-native-preflight-failed: '+($restricted|ConvertTo-Json -Compress))}
 $closed=$true
 $warmArguments=$arguments.Replace(' 1000 cold ',' 1000 warm ');$warm=Run $image $warmArguments @() 20000
 if($warm.exitCode -ne 0 -or $warm.elapsedMs -gt 15000){throw 'warm-native-preflight-failed'}
 # Host metadata only: no Linux anchor/binding admission is claimed by this test.
 $profileId='signed-fixture';$enrollment=[Guid]::NewGuid().ToString();$installation=[Guid]::NewGuid().ToString()
 $init=[ordered]@{version=1;operation='initialize';profileId=$profileId;payload=[ordered]@{}}
 $profileInit=Run $image 'profile-v1 warm' ($utf8.GetBytes(($init|ConvertTo-Json -Depth 8 -Compress))) 20000 'Restricted';$initFrame=$profileInit.stdout|ConvertFrom-Json
 if($profileInit.exitCode -ne 0 -or $initFrame.domain -cne 'wsl-host-profile-v1' -or $initFrame.generation -ne 0 -or $null -ne $initFrame.active){throw ('signed profile initialize: '+($profileInit|ConvertTo-Json -Compress))}
 $hostFrame=$utf8.GetString([Convert]::FromBase64String($frame.hostBeforeBase64))|ConvertFrom-Json
 $selection=[ordered]@{version=1;profileId=$profileId;generation=1;windowsOwnerSid=$hostFrame.observation.windowsOwnerSid;distributionName='Ubuntu-24.04';registrationIdentity=$hostFrame.observation.registrationIdentity;linuxUser=$prepared.request.user;linuxUid=1000;linuxHome=$prepared.request.home;filesystemPolicy='wsl-linux'}
 $binding=[ordered]@{};foreach($key in $selection.Keys){$binding[$key]=$selection[$key]};$binding['installationId']=$installation;$binding['stateRoot']=$prepared.request.roots.state
 $pending=[ordered]@{expectedGeneration=0;intent=[ordered]@{version=1;enrollmentId=$enrollment;selection=$selection;bootstrapArtifactDigest=(Hash $image);installationPurpose='qualification'};binding=$binding}
 $prepareCommand=[ordered]@{version=1;operation='prepare';profileId=$profileId;payload=$pending}
 $intentCommand=[ordered]@{version=1;operation='reserve-intent';profileId=$profileId;payload=[ordered]@{expectedGeneration=0;intent=$pending.intent}}
 $profileIntent=Run $image 'profile-v1 warm' ($utf8.GetBytes(($intentCommand|ConvertTo-Json -Depth 12 -Compress))) 20000;$intentFrame=$profileIntent.stdout|ConvertFrom-Json
 if($profileIntent.exitCode -ne 0 -or $null -ne $intentFrame.active -or $intentFrame.generation -ne 0){throw ('signed profile intent: '+($profileIntent|ConvertTo-Json -Compress))}
 $competingIntent=($intentCommand|ConvertTo-Json -Depth 12 -Compress)|ConvertFrom-Json;$competingIntent.payload.intent.enrollmentId=[Guid]::NewGuid().ToString();$competingIntent.payload.intent.selection.registrationIdentity='another-context'
 $profileIntentConflict=Run $image 'profile-v1 warm' ($utf8.GetBytes(($competingIntent|ConvertTo-Json -Depth 12 -Compress))) 20000
 if($profileIntentConflict.exitCode -eq 0){throw 'competing host intent accepted'}
 $profilePrepare=Run $image 'profile-v1 warm' ($utf8.GetBytes(($prepareCommand|ConvertTo-Json -Depth 12 -Compress))) 20000;$pendingFrame=$profilePrepare.stdout|ConvertFrom-Json
 if($profilePrepare.exitCode -ne 0 -or $null -ne $pendingFrame.active -or $pendingFrame.operation.committed){throw ('signed profile prepare: '+($profilePrepare|ConvertTo-Json -Compress))}
 $commitCommand=[ordered]@{version=1;operation='commit';profileId=$profileId;payload=[ordered]@{expectedGeneration=0;enrollmentId=$enrollment;pendingDigest=$pendingFrame.operation.pendingDigest}}
 $profileCommit=Run $image 'profile-v1 warm' ($utf8.GetBytes(($commitCommand|ConvertTo-Json -Depth 8 -Compress))) 20000;$committedFrame=$profileCommit.stdout|ConvertFrom-Json
 if($profileCommit.exitCode -ne 0 -or $committedFrame.generation -ne 1 -or $committedFrame.active.installationId -cne $installation -or -not $committedFrame.operation.committed){throw ('signed profile commit: '+($profileCommit|ConvertTo-Json -Compress))}
 $invalidCommand=[ordered]@{version=1;operation='delete';profileId=$profileId;payload=[ordered]@{}}
 $profileDelete=Run $image 'profile-v1 warm' ($utf8.GetBytes(($invalidCommand|ConvertTo-Json -Depth 8 -Compress))) 20000
 if($profileDelete.exitCode -eq 0){throw 'unapproved profile operation accepted'}
 $profileOversize=Run $image 'profile-v1 warm' (New-Object byte[] 65537) 20000
 if($profileOversize.exitCode -eq 0){throw 'oversize profile request accepted'}
 $profileNamedDistribution=Run $image ('observe-v1 '+[Convert]::ToBase64String($utf8.GetBytes('profile-v1'))+' '+[Convert]::ToBase64String($utf8.GetBytes('subhoghosh'))+' 1000 warm') @() 20000
 $namedFrame=$profileNamedDistribution.stdout|ConvertFrom-Json
 if($profileNamedDistribution.exitCode -eq 0 -or $namedFrame.reason -cne 'host-observation-unavailable'){throw 'distribution name confused with profile operation'}
 $profileProof=[ordered]@{initialize=$profileInit;intent=$profileIntent;intentConflict=$profileIntentConflict;intentCommand=$intentCommand;prepare=$profilePrepare;commit=$profileCommit;deleteRefused=$profileDelete;oversizeRefused=$profileOversize;operationNamedDistributionRefusedByObserver=$profileNamedDistribution;prepareCommand=$prepareCommand;commitCommand=$commitCommand;authority='host metadata only, no Linux enrollment; compile-time private fixture root'}
 $slow=Join-Path $root 'bootstrap-slow.exe';$slowSource=Join-Path $root 'bootstrap-slow.cs';$needle='   PinDirectories(root);'
 if(($bootstrap.Split(@($needle),[StringSplitOptions]::None)).Count -ne 2){throw 'authentication-stall-injection-point'}
 [IO.File]::WriteAllText($slowSource,$bootstrap.Replace($needle,'   Thread.Sleep(20000); PinDirectories(root);'),$utf8)
 $compiledSlow=Run $csc ('/nologo /target:exe /platform:x64 /main:Insrc.Wsl.BootstrapHost /r:System.Web.Extensions.dll /out:"'+$slow+'" "'+$slowSource+'" "'+$profileSource+'"');if($compiledSlow.exitCode -ne 0){throw ('slow-root compile: '+$compiledSlow.stdout)}
 $authenticationTimeout=Run $slow $warmArguments @() 20000;$timeoutFrame=$authenticationTimeout.stdout|ConvertFrom-Json
 if($authenticationTimeout.exitCode -eq 0 -or $timeoutFrame.reason -cne 'timeout' -or $authenticationTimeout.elapsedMs -gt 15000){throw 'authentication-stall-unbounded'}
 $originalProbe=[IO.File]::ReadAllBytes((Join-Path $root 'wsl-environment-probe.sh'));[IO.File]::AppendAllText((Join-Path $root 'wsl-environment-probe.sh'),"`n# changed authenticated bytes",$utf8)
 $tampered=Run $image $arguments;$tamperedFrame=$tampered.stdout|ConvertFrom-Json
 if($tampered.exitCode -eq 0 -or $tamperedFrame.reason -cne 'asset-digest'){throw 'tampered-probe-executed'}
 [IO.File]::WriteAllBytes((Join-Path $root 'wsl-environment-probe.sh'),$originalProbe)
 $sigPath=Join-Path $root 'bootstrap.inventory.v1.sig';$invalid=[byte[]]$signature.Clone();$invalid[0]=$invalid[0] -bxor 1;[IO.File]::WriteAllBytes($sigPath,$invalid)
 $badSignature=Run $image $arguments;$badSignatureFrame=$badSignature.stdout|ConvertFrom-Json
 if($badSignature.exitCode -eq 0 -or $badSignatureFrame.reason -cne 'bootstrap-signature'){throw 'invalid-signature-executed'}
 [IO.File]::WriteAllBytes($sigPath,$signature)
 $inventoryPath=Join-Path $root 'bootstrap.inventory.v1'
 $wrongRoleBytes=$utf8.GetBytes($utf8.GetString($inventory).Replace('role=installer','role=production'));[IO.File]::WriteAllBytes($inventoryPath,$wrongRoleBytes)
 $wrongRole=Run $image $arguments;if($wrongRole.exitCode -eq 0){throw 'wrong-purpose-executed'}
 [IO.File]::WriteAllBytes($inventoryPath,$inventory)
 $wrongLaneBytes=$utf8.GetBytes($utf8.GetString($inventory).Replace('lane=source','lane=managed'));[IO.File]::WriteAllBytes($inventoryPath,$wrongLaneBytes)
 $wrongLane=Run $image $arguments;if($wrongLane.exitCode -eq 0){throw 'wrong-lane-executed'}
 [IO.File]::WriteAllBytes($inventoryPath,$inventory)
 $badRequest=[ordered]@{version=1;user='root';home=$prepared.request.home;roots=$prepared.request.roots};$badEncoded=[Convert]::ToBase64String($utf8.GetBytes(($badRequest|ConvertTo-Json -Depth 5 -Compress)))
 $wrongContext=Run $image ($arguments.Substring(0,$arguments.Length-$prepared.requestBase64.Length)+$badEncoded);$wrongFrame=$wrongContext.stdout|ConvertFrom-Json
 if($wrongContext.exitCode -eq 0 -or $wrongFrame.reason -cne 'linux-probe-unavailable'){throw 'wrong-context-admitted'}
 $inspect=Linux inspect ([ordered]@{stage=$prepared.stage;owner=$prepared.owner})
 $result=[ordered]@{kind='insrc-windows-readonly-inventory-v1';authority='ephemeral test issuer; genuine complete signed native bootstrap, not release qualification';hostProfiles=$profileProof;normal=$normal;restricted=$restricted;warm=$warm;authenticationTimeout=$authenticationTimeout;tamperedAsset=$tampered;invalidSignature=$badSignature;wrongRole=$wrongRole;wrongLane=$wrongLane;wrongContext=$wrongContext;fixtureEmpty=$inspect.fixtureEmpty;profile=$prepared.profile;request=$prepared.request;inventoryBase64=[Convert]::ToBase64String($inventory);signatureBase64=[Convert]::ToBase64String($signature);publicModulusBase64=[Convert]::ToBase64String($public.Modulus);bootstrapSha256=(Hash $image);contextSha256=(Hash $context);compilation=$compilation.stdout}

}catch{$result=[ordered]@{kind='insrc-windows-readonly-inventory-v1';error=$_.Exception.ToString();details=$_.ToString();position=$_.InvocationInfo.PositionMessage;windowsFixture=$root;linuxFixture=$prepared.stage}}
finally{
 if($null -ne $issuer){$issuer.Dispose()}
 if($closed -and $null -ne $prepared){$cleanup=Linux cleanup ([ordered]@{stage=$prepared.stage;owner=$prepared.owner});$linuxCleanup=$cleanup.currentLinuxFixtureCleanupConfirmed}
 if($closed -and $linuxCleanup){[IO.Directory]::Delete($root,$true)}
}
$result['currentWindowsFixtureCleanupConfirmed']=(-not [IO.Directory]::Exists($root));$result['currentLinuxFixtureCleanupConfirmed']=$linuxCleanup
'''
 return script
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,default=pathlib.Path.cwd());p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();a.output.write_text(windows_job(a.source_root))

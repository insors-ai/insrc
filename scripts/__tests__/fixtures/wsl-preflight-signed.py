# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Emit a fixed Windows development job; no VM access and no policy change here.

The default job verifies a genuinely signed, complete bootstrap with normal OS
script policy. --process-remote-signed emits a job that sets RemoteSigned only
for the disposable root process; run that variant only after explicit user approval.
All keys/policies are test-only and all files live in freshly owned fixture roots.
"""
import argparse, base64, pathlib

def windows_job(repo, process_remote_signed=False):
 b64=lambda b:base64.b64encode(b).decode('ascii')
 files={
 'observer.cs':'src/native/wsl-environment/observer.cs',
 'context-probe.cs':'src/native/wsl-environment/context-probe.cs',
 'bootstrap.cs':'src/native/wsl-environment/bootstrap.cs',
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
 $names=@('observer.exe','context-probe.exe','wsl-environment.ps1','wsl-environment-entry.ps1','wsl-environment-probe.sh','system-wsl.exe');$lines=@('insrc-wsl-bootstrap-inventory-v1','lane=source','role=installer','operation=observe-v1','sequence=1')
 foreach($name in $names){$file=Join-Path $root $name;if($name -ceq 'system-wsl.exe'){$file=$wsl};$length=([IO.FileInfo]$file).Length;$lines+=($name+' '+$length+' '+(Hash $file))}
 $inventory=$utf8.GetBytes(($lines -join "`n")+"`n");$prefix=$utf8.GetBytes("insrc.wsl.bootstrap-inventory.v1`0");$framed=New-Object byte[] ($prefix.Length+$inventory.Length);[Array]::Copy($prefix,0,$framed,0,$prefix.Length);[Array]::Copy($inventory,0,$framed,$prefix.Length,$inventory.Length)
 $issuer=New-Object Security.Cryptography.RSACng(3072);$public=$issuer.ExportParameters($false);$signature=$issuer.SignData($framed,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
 [IO.File]::WriteAllBytes((Join-Path $root 'bootstrap.inventory.v1'),$inventory);[IO.File]::WriteAllBytes((Join-Path $root 'bootstrap.inventory.v1.sig'),$signature)
 $bootstrapSource=Join-Path $root 'bootstrap.cs';$bootstrap=[IO.File]::ReadAllText($bootstrapSource).Replace('__INSRC_WSL_INSTALLER_RSA_MODULUS__',[Convert]::ToBase64String($public.Modulus)).Replace('__INSRC_WSL_INSTALLER_LANE__','source').Replace('__INSRC_WSL_INVENTORY_SHA256__',(Hash (Join-Path $root 'bootstrap.inventory.v1')));[IO.File]::WriteAllText($bootstrapSource,$bootstrap,$utf8)
 $image=Join-Path $root 'bootstrap.exe';$sma=[Management.Automation.PSObject].Assembly.Location
 $compiledRoot=Run $csc ('/nologo /target:exe /platform:x64 /main:Insrc.Wsl.BootstrapHost /r:System.Web.Extensions.dll /r:"'+$sma+'" /out:"'+$image+'" "'+$bootstrapSource+'"');if($compiledRoot.exitCode -ne 0){throw ('bootstrap compile: '+$compiledRoot.stdout)}
 $arguments='observe-v1 '+[Convert]::ToBase64String($utf8.GetBytes('Ubuntu-24.04'))+' '+[Convert]::ToBase64String($utf8.GetBytes('subhoghosh'))+' 1000 cold '+$prepared.requestBase64
'''
 script+=" $processPolicy='"+('RemoteSigned' if process_remote_signed else '')+"'\n"
 script+=r''' $normal=Run $image $arguments @() 130000 $processPolicy
 $frame=$normal.stdout|ConvertFrom-Json
 $inspect=Linux inspect ([ordered]@{stage=$prepared.stage;owner=$prepared.owner})
 if($null -ne $frame.linuxBase64){$linuxReport=$utf8.GetString([Convert]::FromBase64String($frame.linuxBase64))|ConvertFrom-Json;if($normal.exitCode -ne 0 -or $linuxReport.phase -cne 'observed' -or -not $linuxReport.fixtureClosed){throw 'signed observation invalid'}}
 elseif($normal.exitCode -eq 0){throw 'signed bootstrap omitted Linux observation'}
 # A structured bootstrap-operation refusal follows the root's actual job closure
 # check. Uncertain/unknown closure leaves both fixture roots for inspection.
 $closed=($normal.exitCode -eq 0 -or ($frame.phase -ceq 'unavailable' -and $frame.reason -ceq 'bootstrap-operation'))
 $result=[ordered]@{kind='insrc-windows-readonly-inventory-v1';authority='ephemeral test issuer; genuine complete signed bootstrap, not release qualification';processPolicy=$processPolicy;normal=$normal;fixtureEmpty=$inspect.fixtureEmpty;profile=$prepared.profile;request=$prepared.request;inventoryBase64=[Convert]::ToBase64String($inventory);signatureBase64=[Convert]::ToBase64String($signature);publicModulusBase64=[Convert]::ToBase64String($public.Modulus);bootstrapSha256=(Hash $image);contextSha256=(Hash $context);compilation=$compilation.stdout}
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
 p=argparse.ArgumentParser();p.add_argument('--source-root',type=pathlib.Path,default=pathlib.Path.cwd());p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--process-remote-signed',action='store_true');a=p.parse_args();a.output.write_text(windows_job(a.source_root,a.process_remote_signed))

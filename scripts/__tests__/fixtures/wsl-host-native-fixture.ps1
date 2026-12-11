# Development fixtures only. Synthetic owner ports NEVER qualify signed packaging.
param([Parameter(Mandatory=$true)][string]$SourceRoot,
      [Parameter(Mandatory=$true)][string]$DistributionName,
      [Parameter(Mandatory=$true)][string]$LinuxUser,
      [Parameter(Mandatory=$true)][uint32]$LinuxUid)
$ErrorActionPreference='Stop'
[Console]::InputEncoding=New-Object Text.UTF8Encoding($false,$true)
$work=Join-Path ([IO.Path]::GetTempPath()) ('insrc-wsl-host-fixture-'+[Guid]::NewGuid().ToString('N'))
$null=[IO.Directory]::CreateDirectory($work);$exe=Join-Path $work 'observer.exe'
$source=[IO.File]::ReadAllText((Join-Path $SourceRoot 'src/native/wsl-environment/observer.cs'))
$libraryText=[IO.File]::ReadAllText((Join-Path $SourceRoot 'scripts/wsl-environment.ps1'))
function Hash-Bytes([byte[]]$Bytes){$sha=[Security.Cryptography.SHA256]::Create();try{return [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}}
$result=$null
try {
 Add-Type -TypeDefinition $source -ReferencedAssemblies 'System.Web.Extensions.dll' -OutputAssembly $exe -OutputType ConsoleApplication
 $imageHash=Hash-Bytes ([IO.File]::ReadAllBytes($exe))
 . ([ScriptBlock]::Create($libraryText))
 Add-Type -TypeDefinition @'
using System;using System.IO;using System.Runtime.InteropServices;
public static class InsrcWslFixtureArguments {
 [DllImport("shell32.dll",CharSet=CharSet.Unicode,SetLastError=true,ExactSpelling=true)] static extern IntPtr CommandLineToArgvW(string line,out int count);
 [DllImport("kernel32.dll")]static extern IntPtr LocalFree(IntPtr value);
 public static string ReadSecond(string line){int count;IntPtr p=CommandLineToArgvW(line,out count);if(p==IntPtr.Zero)throw new Exception("argv-unavailable");try{if(count!=2)throw new Exception("argv-count");return Marshal.PtrToStringUni(Marshal.ReadIntPtr(p,IntPtr.Size));}finally{LocalFree(p);}}
}
public sealed class InsrcWslFixtureThrowingStream:MemoryStream {
 public InsrcWslFixtureThrowingStream(byte[] bytes):base(bytes){}
 protected override void Dispose(bool disposing){base.Dispose(disposing);throw new InvalidOperationException("injected-memory-dispose-fault");}
}
'@
 $fixture=[ScriptBlock]::Create(@'
class InsrcWslFixtureOwner : InsrcWslBootstrapOwnerV1 {
 [string]$Image
 [bool]$DisposeFault
 InsrcWslFixtureOwner([string]$path){$this.Image=$path}
 [IO.FileStream] OpenAuthenticatedObserver(){return [IO.File]::Open($this.Image,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)}
 [IO.Stream] OpenAuthenticatedLinuxProbe(){
  $script='test "$(/usr/bin/id -u)" = "$2" || exit 3; printf ''{"uid":%s,"user":"%s"}\n'' "$(/usr/bin/id -u)" "$(/usr/bin/id -un)"'+"`n"
  $bytes=[Text.Encoding]::UTF8.GetBytes($script)
  if($this.DisposeFault){return [InsrcWslFixtureThrowingStream]::new($bytes)}
  return [IO.MemoryStream]::new($bytes)
 }
 [void] VerifyCurrentHost([string]$distribution,[string]$user,[uint32]$uid){}
}
$owner=[InsrcWslFixtureOwner]::new($exe)
$observed=Invoke-InsrcWslEnvironmentObservation -Owner $owner -DistributionName $DistributionName -LinuxUser $LinuxUser -LinuxUid $LinuxUid -BudgetClass cold
$refused=$false
try{Invoke-InsrcWslEnvironmentObservation -Owner ([InsrcWslBootstrapOwnerV1]::new()) -DistributionName $DistributionName -LinuxUser $LinuxUser -LinuxUid $LinuxUid}catch{$refused=$_.Exception.Message -match 'unauthenticated-bootstrap'}
if(-not $refused){throw 'unauthenticated-owner-not-refused'}
# No positive pipeline value is allowed before resource closure, even when the
# final cleanup fails. The injected object is memory-only; no native actor is
# disguised as closed by the fault fixture.
$captured=New-Object 'Collections.Generic.List[object]';$cleanupRefused=$false
$owner.DisposeFault=$true
try{Invoke-InsrcWslEnvironmentObservation -Owner $owner -DistributionName $DistributionName -LinuxUser $LinuxUser -LinuxUid $LinuxUid -BudgetClass cold|ForEach-Object{$captured.Add($_)}}catch{$cleanupRefused=$_.Exception.Message -match 'probe-asset-closure-unavailable'}
if(-not $cleanupRefused -or $captured.Count -ne 0){throw 'positive-result-preceded-closure'}
return [ordered]@{observed=$observed;unauthenticatedOwnerRefused=$refused;cleanupFaultRefusedBeforePositive=$cleanupRefused}
'@)
 $value=& $fixture
 $assembly=[Reflection.Assembly]::Load([IO.File]::ReadAllBytes($exe));$quote=$assembly.GetType('Insrc.Wsl.Observer',$true).GetMethod('QuoteArgument')
 $arguments=@('', 'alpha', 'two words', 'quoted"value', 'a\"b', 'trailing\', 'two trailing\\', ([string][char]0x65e5+[char]0x672c+[char]0x8a9e+' name'), ([char]::ConvertFromUtf32(0x1f642)+' space'), 'x&y', 'x;y', 'x|y', 'x>y', "a`tb")
 foreach($argument in $arguments){$encoded=$quote.Invoke($null,@($argument));$decoded=[InsrcWslFixtureArguments]::ReadSecond('dummy.exe '+$encoded);if($decoded -cne $argument){throw 'native-argv-roundtrip'}}
 $cases=@()
 foreach($name in @($DistributionName,($DistributionName+'" --user root'),($DistributionName+'; injected'),("$DistributionName`n"),($DistributionName.ToLowerInvariant()))){
  $p=New-Object Diagnostics.Process;$p.StartInfo.FileName=$exe;$p.StartInfo.Arguments='observe-v1 '+[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($name));$p.StartInfo.UseShellExecute=$false;$p.StartInfo.RedirectStandardInput=$true;$p.StartInfo.RedirectStandardOutput=$true;$p.StartInfo.RedirectStandardError=$true
  try{
   $null=$p.Start();$bytes=[Text.Encoding]::ASCII.GetBytes("recheck-v1`n");$p.StandardInput.BaseStream.Write($bytes,0,$bytes.Length);$p.StandardInput.Close()
   $out=$p.StandardOutput.ReadToEndAsync();$err=$p.StandardError.ReadToEndAsync()
   if(-not $p.WaitForExit(15000)){throw 'native-observer-fixture-timeout'}
   $code=$p.ExitCode;$stdout=$out.Result;$stderr=$err.Result
   if(($name -ceq $DistributionName -and $code -ne 0) -or ($name -cne $DistributionName -and $code -eq 0)){throw 'native-name-refusal-failed'}
   $cases+=,[ordered]@{name=$name;exitCode=$code;stdout=$stdout;stderr=$stderr}
  }finally{if(-not $p.HasExited){$p.Kill();if(-not $p.WaitForExit(5000)){throw 'native-fixture-closure-unavailable'}};$p.Dispose()}
 }
 $result=[ordered]@{kind='insrc-wsl-host-development-fixture-v1';authentication='synthetic owner ports only; not signed/native qualification';sourceSha256=(Hash-Bytes ([Text.Encoding]::UTF8.GetBytes($source)));librarySha256=(Hash-Bytes ([Text.Encoding]::UTF8.GetBytes($libraryText)));imageSha256=$imageHash;library=$value;nativeQuoteRoundtrips=$arguments.Count;nativeQuoteVectors=$arguments;nativeCases=$cases}
}finally{
 [IO.File]::Delete($exe);[IO.Directory]::Delete($work)
}
$result['currentFixtureCleanupConfirmed']=(-not [IO.Directory]::Exists($work))
$result|ConvertTo-Json -Depth 10 -Compress

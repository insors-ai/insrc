# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Emit a native Windows profile development fixture; no VM/policy changes."""
import base64, pathlib

def windows_job(repo):
    files = {'profile-store.cs': 'src/native/wsl-environment/profile-store.cs',
             'driver.cs': 'scripts/__tests__/fixtures/wsl-profile-native-driver.cs'}
    script = r'''$ErrorActionPreference='Stop'
$utf8=New-Object Text.UTF8Encoding($false,$true)
$stage=Join-Path ([IO.Path]::GetTempPath()) ('insrc-profile-code-'+[Guid]::NewGuid().ToString('N'))
$null=[IO.Directory]::CreateDirectory($stage)
$result=$null
try{
'''
    for name, path in files.items():
        data = base64.b64encode((repo / path).read_bytes()).decode('ascii')
        script += "[IO.File]::WriteAllBytes((Join-Path $stage '" + name + "'),[Convert]::FromBase64String('" + data + "'))\n"
    script += r'''$csc=Join-Path ([Environment]::GetFolderPath('Windows')) 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$p=New-Object Diagnostics.Process;$p.StartInfo.FileName=$csc;$p.StartInfo.Arguments='/nologo /target:exe /platform:x64 /main:Insrc.Wsl.ProfileNativeFixture /r:System.Web.Extensions.dll /out:"'+(Join-Path $stage 'fixture.exe')+'" "'+(Join-Path $stage 'profile-store.cs')+'" "'+(Join-Path $stage 'driver.cs')+'"';$p.StartInfo.UseShellExecute=$false;$p.StartInfo.RedirectStandardOutput=$true;$p.StartInfo.RedirectStandardError=$true
try{$null=$p.Start();$o=$p.StandardOutput.ReadToEndAsync();$e=$p.StandardError.ReadToEndAsync();if(-not $p.WaitForExit(20000)){throw 'compile timeout'};if($p.ExitCode -ne 0){throw ($o.Result+$e.Result)}}finally{if(-not $p.HasExited){$p.Kill();$null=$p.WaitForExit(5000)};$p.Dispose()}
$p=New-Object Diagnostics.Process;$p.StartInfo.FileName=Join-Path $stage 'fixture.exe';$p.StartInfo.UseShellExecute=$false;$p.StartInfo.RedirectStandardOutput=$true;$p.StartInfo.RedirectStandardError=$true;$p.StartInfo.StandardOutputEncoding=$utf8;$p.StartInfo.StandardErrorEncoding=$utf8;$clock=[Diagnostics.Stopwatch]::StartNew()
try{$null=$p.Start();$o=$p.StandardOutput.ReadToEndAsync();$e=$p.StandardError.ReadToEndAsync();if(-not $p.WaitForExit(120000)){throw 'native fixture timeout'};if($p.ExitCode -ne 0){throw ($o.Result+$e.Result)};$native=$o.Result|ConvertFrom-Json;if([IO.Directory]::Exists($native.fixture)){throw 'native fixture cleanup not confirmed'};$result=[ordered]@{nativeFixtureCleanupConfirmed=$true;kind='insrc-windows-readonly-inventory-v1';authority='native Windows development fixture; no release qualification';native=$native;elapsedMs=$clock.ElapsedMilliseconds}}finally{if(-not $p.HasExited){$p.Kill();$null=$p.WaitForExit(5000)};$p.Dispose()}
}catch{$result=[ordered]@{kind='insrc-windows-readonly-inventory-v1';error=$_.Exception.ToString();details=$_.InvocationInfo.PositionMessage}}
finally{[IO.Directory]::Delete($stage,$true)}
$result['codeFixtureCleanupConfirmed']=(-not [IO.Directory]::Exists($stage))
'''
    return script

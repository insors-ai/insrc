# Copyright (c) Procix Software India. Licensed under the MIT License.
# Library only. The trusted S1 launcher authenticates this file BEFORE importing
# it, and implements the owner ports below from its independently pinned trust.
# A request/body/AdmissionRef/digest/boolean is never an implementation of a port.

class InsrcWslBootstrapOwnerV1 {
    # Return a retained, read-only, no-follow/private image handle ONLY after
    # authenticating the signed inventory and the actual fixed worker bytes.
    [IO.FileStream] OpenAuthenticatedObserver() { throw 'unauthenticated-bootstrap' }
    # Authenticated fixed observe-only script/runtime, independent of application
    # installation. Script argv: observe-v1, expected UID, base64 Windows frame.
    [IO.Stream] OpenAuthenticatedLinuxProbe() { throw 'unauthenticated-bootstrap' }
    # Independently verify the fixed system wsl.exe and current owner/context.
    [void] VerifyCurrentHost([string]$DistributionName,[string]$LinuxUser,[uint32]$LinuxUid) { throw 'unauthenticated-bootstrap' }
}

function ConvertTo-InsrcWslInteropImagePath([string]$WindowsPath) {
    # V1's admitted automount layout. Only the authenticated owner's fixed local
    # image path reaches this conversion; proposals never supply executable paths.
    if($WindowsPath.Length -lt 4 -or $WindowsPath -cnotmatch '^[A-Za-z]:\\' -or
       $WindowsPath -cmatch '[\x00-\x1f\x7f]' -or $WindowsPath.Contains('/')){throw 'unqualified-interop-layout'}
    return '/mnt/'+$WindowsPath.Substring(0,1).ToLowerInvariant()+$WindowsPath.Substring(2).Replace('\','/')
}

function Invoke-InsrcWslEnvironmentObservation {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory=$true)][InsrcWslBootstrapOwnerV1]$Owner,
        [Parameter(Mandatory=$true)][string]$DistributionName,
        [Parameter(Mandatory=$true)][string]$LinuxUser,
        [Parameter(Mandatory=$true)][uint32]$LinuxUid,
        [ValidateSet('warm','cold')][string]$BudgetClass='warm',
        # Data-only root proposal. T9's fixed authenticated entry constructs it;
        # it can never select code, a command, authority or an admission profile.
        [string]$LinuxRequestBase64=''
    )
    $ErrorActionPreference='Stop'
    $utf8=New-Object Text.UTF8Encoding($false,$true)
    if ([IntPtr]::Size -ne 8 -or $LinuxUid -eq 0 -or $LinuxUser -ceq 'root' -or
        $LinuxUser.Length -eq 0 -or $LinuxUser.Length -gt 256 -or $LinuxUser.StartsWith('-') -or
        $LinuxUser -cmatch '[\x00-\x20\x7f/:\\]' -or
        $DistributionName.Length -eq 0 -or $DistributionName.Length -gt 256 -or $DistributionName.StartsWith('-') -or
        $DistributionName -cmatch '[\x00-\x1f\x7f]') { throw 'invalid-explicit-context' }
    $null=$utf8.GetByteCount($DistributionName);$null=$utf8.GetByteCount($LinuxUser)
    # .NET Framework Process creates its stdin writer with Console.InputEncoding.
    # A UTF-8 preamble is written even when callers subsequently use BaseStream.
    # The isolated authenticated launcher sets this before reading any request;
    # refuse an unqualified host instead of mutating a caller's console state.
    if([Console]::InputEncoding.CodePage -ne 65001 -or [Console]::InputEncoding.GetPreamble().Length -ne 0){throw 'unqualified-host-encoding'}
    if($LinuxRequestBase64.Length -gt 32768 -or ($LinuxRequestBase64.Length -gt 0 -and [Convert]::ToBase64String([Convert]::FromBase64String($LinuxRequestBase64)) -cne $LinuxRequestBase64)){throw 'invalid-linux-proposal'}
    $budget=15000;if($BudgetClass -ceq 'cold'){$budget=120000}
    $workBudget=$budget-2000 # reserve bounded time for exact Windows process closure
    $clock=[Diagnostics.Stopwatch]::StartNew()
    $image=$null;$bootstrap=$null;$observer=$null;$linux=$null
    $reader=$null;$linuxOut=$null;$linuxErr=$null;$resultJson=$null
    $started=New-Object 'Collections.Generic.List[Diagnostics.Process]'
    try {
        $Owner.VerifyCurrentHost($DistributionName,$LinuxUser,$LinuxUid)
        $image=$Owner.OpenAuthenticatedObserver()
        $bootstrap=$Owner.OpenAuthenticatedLinuxProbe()
        if($null -eq $image -or -not $image.CanRead -or $image.CanWrite -or
           $image.Length -gt 16777216 -or $null -eq $bootstrap -or -not $bootstrap.CanRead) {
            throw 'unauthenticated-bootstrap'
        }
        # The owner authenticated and retains the underlying image. Loading the
        # same measured bytes avoids a separate helper/module search path.
        $image.Position=0;$imageBytes=New-Object byte[] ([int]$image.Length)
        $offset=0;while($offset -lt $imageBytes.Length){$count=$image.Read($imageBytes,$offset,$imageBytes.Length-$offset);if($count -eq 0){throw 'observer-image-short-read'};$offset+=$count}
        $assembly=[Reflection.Assembly]::Load($imageBytes)
        $type=$assembly.GetType('Insrc.Wsl.Observer',$true)
        $quote=$type.GetMethod('QuoteArgument');$read=$type.GetMethod('ReadBoundedLineAsync');$readAll=$type.GetMethod('ReadBoundedTextAsync')
        function Wait-ProbeTask($Task) {
            $remaining=$workBudget-[int]$clock.ElapsedMilliseconds
            if($remaining -le 0 -or -not $Task.Wait($remaining)){throw 'probe-timeout'}
            return $Task.GetAwaiter().GetResult()
        }
        function New-ProbeProcess([string]$Executable,[string[]]$Arguments) {
            $p=New-Object Diagnostics.Process
            $p.StartInfo.FileName=$Executable
            $quoted=@(foreach($argument in $Arguments){$quote.Invoke($null,@($argument))})
            $p.StartInfo.Arguments=$quoted -join ' '
            if($p.StartInfo.Arguments.Length+$Executable.Length+3 -gt 32767){$p.Dispose();throw 'probe-argv-limit'}
            $p.StartInfo.UseShellExecute=$false;$p.StartInfo.CreateNoWindow=$true
            $p.StartInfo.RedirectStandardInput=$true;$p.StartInfo.RedirectStandardOutput=$true;$p.StartInfo.RedirectStandardError=$true
            $p.StartInfo.WorkingDirectory=[Environment]::GetFolderPath('System')
            # Allow-list, rather than maintaining a finite list of loader/Node/
            # shell/CLR/WSLENV variables that could alter a protected launch.
            $p.StartInfo.EnvironmentVariables.Clear()
            $windows=[Environment]::GetFolderPath('Windows')
            $p.StartInfo.EnvironmentVariables['SystemRoot']=$windows
            $p.StartInfo.EnvironmentVariables['WINDIR']=$windows
            return $p
        }
        $scriptBytes=New-Object IO.MemoryStream
        try {
            $buffer=New-Object byte[] 4096
            while(($count=$bootstrap.Read($buffer,0,$buffer.Length)) -gt 0){if($scriptBytes.Length+$count -gt 262144){throw 'bootstrap-limit'};$scriptBytes.Write($buffer,0,$count)}
            $bytes=$scriptBytes.ToArray();if($bytes.Length -eq 0){throw 'unauthenticated-bootstrap'};$null=$utf8.GetString($bytes)
        } finally {$scriptBytes.Dispose()}
        $encodedName=[Convert]::ToBase64String($utf8.GetBytes($DistributionName))
        $observer=New-ProbeProcess $image.Name @('observe-v1',$encodedName)
        if($clock.ElapsedMilliseconds -ge $workBudget){throw 'probe-timeout'}
        $null=$observer.Start();$started.Add($observer)
        $reader=$read.Invoke($null,@($observer.StandardOutput.BaseStream,65536))
        $before=Wait-ProbeTask $reader
        $beforeSuffix=',"phase":"before","version":1}'
        if(-not $before.StartsWith('{"observation":') -or -not $before.EndsWith($beforeSuffix)){throw 'host-observation-unavailable'}
        $Owner.VerifyCurrentHost($DistributionName,$LinuxUser,$LinuxUid)
        # The only Linux executable route is fixed. Distribution and non-root
        # account are independent argv values; no list/default/shell interpolation.
        $wsl=Join-Path ([Environment]::GetFolderPath('System')) 'wsl.exe'
        $linux=New-ProbeProcess $wsl @('--distribution',$DistributionName,'--user',$LinuxUser,'--exec','/bin/sh','-s','--','observe-v1',$LinuxUid.ToString([Globalization.CultureInfo]::InvariantCulture),[Convert]::ToBase64String($utf8.GetBytes($before)),$LinuxRequestBase64,(ConvertTo-InsrcWslInteropImagePath (Join-Path ([IO.Path]::GetDirectoryName($image.Name)) 'context-probe.exe')))
        if($clock.ElapsedMilliseconds -ge $workBudget){throw 'probe-timeout'}
        $null=$linux.Start();$started.Add($linux)
        $linuxOut=$readAll.Invoke($null,@($linux.StandardOutput.BaseStream,32768))
        $linuxErr=$readAll.Invoke($null,@($linux.StandardError.BaseStream,4096))
        # Use bytes; .NET Framework/Windows PowerShell 5.1 has no
        # ProcessStartInfo.StandardInputEncoding property. Never emit a BOM.
        $write=$linux.StandardInput.BaseStream.WriteAsync($bytes,0,$bytes.Length)
        $null=Wait-ProbeTask $write;$linux.StandardInput.Close()
        $linuxFrame=Wait-ProbeTask $linuxOut
        $remaining=$workBudget-[int]$clock.ElapsedMilliseconds
        if($remaining -le 0 -or -not $linux.WaitForExit($remaining)){throw 'linux-probe-unavailable'}
        $diagnostic=Wait-ProbeTask $linuxErr
        if($diagnostic.Length -gt 0){
            $diagnosticBytes=$utf8.GetBytes($diagnostic)
            [Console]::Error.WriteLine('insrc Linux diagnostic-base64 '+[Convert]::ToBase64String($diagnosticBytes,0,[Math]::Min(1024,$diagnosticBytes.Length)))
        }
        if($linux.ExitCode -ne 0){throw 'linux-probe-unavailable'}
        $Owner.VerifyCurrentHost($DistributionName,$LinuxUser,$LinuxUid)
        $control=[Text.Encoding]::ASCII.GetBytes("recheck-v1`n")
        $observer.StandardInput.BaseStream.Write($control,0,$control.Length);$observer.StandardInput.Close()
        $reader=$read.Invoke($null,@($observer.StandardOutput.BaseStream,65536))
        $after=Wait-ProbeTask $reader
        $remaining=$workBudget-[int]$clock.ElapsedMilliseconds
        if($remaining -le 0 -or -not $observer.WaitForExit($remaining) -or $observer.ExitCode -ne 0 -or
           $after -cne ($before.Substring(0,$before.Length-$beforeSuffix.Length)+',"phase":"after","version":1}')) {throw 'host-context-changed'}
        # Opaque byte frames: authority consumers decode through strict sc1/sc2
        # codecs. ConvertFrom-Json is deliberately not a trust parser here.
        $result=[ordered]@{version=1;hostBeforeBase64=[Convert]::ToBase64String($utf8.GetBytes($before));hostAfterBase64=[Convert]::ToBase64String($utf8.GetBytes($after));linuxBase64=[Convert]::ToBase64String($utf8.GetBytes($linuxFrame))}
        $json=$result|ConvertTo-Json -Depth 3 -Compress
        if($utf8.GetByteCount($json) -gt 65536){throw 'probe-output-limit'}
        $resultJson=$json
    } finally {
        $unclosed=New-Object 'Collections.Generic.List[object]'
        foreach($p in @($linux,$observer)){
            if($null -ne $p){
                try {
                    if($started.Contains($p) -and -not $p.HasExited){$p.Kill();$drain=[Math]::Max(0,$budget-[int]$clock.ElapsedMilliseconds);if(-not $p.WaitForExit($drain)){throw 'probe-closure-unavailable'}}
                    $p.Dispose()
                } catch {$unclosed.Add($p)}
            }
        }
        if($unclosed.Count -gt 0){
            if($null -eq $script:InsrcWslUnclosedProbes){$script:InsrcWslUnclosedProbes=New-Object 'Collections.Generic.List[object]'}
            $script:InsrcWslUnclosedProbes.Add(@{processes=$unclosed;image=$image;bootstrap=$bootstrap;reader=$reader;linuxOut=$linuxOut;linuxErr=$linuxErr})
            throw 'probe-closure-unavailable'
        }
        $unclosedAssets=New-Object 'Collections.Generic.List[object]'
        foreach($asset in @($bootstrap,$image)){if($null -ne $asset){try{$asset.Dispose()}catch{$unclosedAssets.Add($asset)}}}
        if($unclosedAssets.Count -gt 0){
            if($null -eq $script:InsrcWslUnclosedProbes){$script:InsrcWslUnclosedProbes=New-Object 'Collections.Generic.List[object]'}
            $script:InsrcWslUnclosedProbes.Add(@{assets=$unclosedAssets})
            throw 'probe-asset-closure-unavailable'
        }
    }
    # Emit no positive pipeline value until native and asset closure succeeded.
    return $resultJson
}

if($MyInvocation.InvocationName -ne '.'){
    [Console]::Error.WriteLine('insrc WSL environment: authenticated S1 owner required')
    [Console]::WriteLine('{"version":1,"phase":"refused","reason":"unauthenticated-bootstrap"}')
    exit 2
}

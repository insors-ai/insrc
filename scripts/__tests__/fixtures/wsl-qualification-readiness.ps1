# Copyright (c) Procix Software India. Licensed under the MIT License.
# Private T1 capability probe. Run from the Windows qualification controller.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_.-]*$')][string]$Distro,
    [Parameter(Mandatory)][ValidatePattern('^[a-z_][a-z0-9_-]*$')][string]$EnrolledUser,
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')][string]$FilesystemUuid
)
$ErrorActionPreference = 'Stop'
$wsl = Join-Path ([Environment]::GetFolderPath('System')) 'wsl.exe'

function Invoke-Probe([string]$User, [string]$FixedArguments) {
    $process = New-Object Diagnostics.Process
    $process.StartInfo.FileName = $wsl
    $process.StartInfo.Arguments = "--distribution $Distro --user $User --exec $FixedArguments"
    $process.StartInfo.UseShellExecute = $false
    $process.StartInfo.CreateNoWindow = $true
    $process.StartInfo.RedirectStandardOutput = $true
    $process.StartInfo.RedirectStandardError = $true
    $process.StartInfo.RedirectStandardInput = $true
    $started = $false
    try {
        $started = $process.Start()
        if (!$started) { throw 'Unable to start WSL readiness observation' }
        $process.StandardInput.Close()
        $output = $process.StandardOutput.ReadToEndAsync()
        $errors = $process.StandardError.ReadToEndAsync()
        if (!$process.WaitForExit(15000) -or !$output.Wait(1000) -or !$errors.Wait(1000)) {
            throw 'WSL readiness observation timed out'
        }
        if ($process.ExitCode -ne 0) {
            throw "WSL readiness operation failed with exit code $($process.ExitCode)"
        }
        return $output.Result.Trim()
    } finally {
        try {
            if ($started -and !$process.HasExited) {
                $process.Kill()
                if (!$process.WaitForExit(5000)) { throw 'Windows launcher closure unavailable' }
            }
        } finally {
            $process.Dispose()
        }
    }
}

$uid = Invoke-Probe $EnrolledUser '/usr/bin/id -u'
$gid = Invoke-Probe $EnrolledUser '/usr/bin/id -g'
if ($uid -cnotmatch '^[1-9][0-9]{0,9}$' -or $gid -cnotmatch '^[1-9][0-9]{0,9}$') {
    throw 'Expected a non-root enrolled UID and GID'
}
$filesystem = Invoke-Probe $EnrolledUser "/usr/bin/findmnt --target /home/$EnrolledUser --noheadings --output FSTYPE,UUID"
if ($filesystem -cnotmatch ('^ext4\s+' + [regex]::Escape($FilesystemUuid) + '$')) {
    throw 'The enrolled home is outside the expected ext4 filesystem'
}
$kernel = Invoke-Probe $EnrolledUser '/usr/bin/uname -r'
if ($kernel -notmatch 'microsoft.*WSL2') { throw 'A WSL2 kernel is required' }

$arguments = '/usr/bin/timeout --kill-after=2s 8s /usr/bin/unshare --mount --pid --fork --mount-proc --propagation private /usr/bin/setpriv'
$arguments += " --reuid=$uid --regid=$gid --clear-groups --no-new-privs --bounding-set=-all --inh-caps=-all --ambient-caps=-all"
$arguments += ' /usr/bin/grep -E "^Uid:|^Gid:|^Groups:|^Cap(Eff|Prm|Bnd):|^NoNewPrivs:|^NSpid:" /proc/self/status'
$status = Invoke-Probe 'root' $arguments
foreach ($entry in @{Uid = $uid; Gid = $gid}.GetEnumerator()) {
    $values = (@($entry.Value) * 4) -join '[ \t]+'
    if ($status -cnotmatch "(?m)^$($entry.Key):[ \t]+$values\r?$") { throw 'Privilege drop identity mismatch' }
}
foreach ($pattern in @('^Groups:[ \t]*\r?$', '^NSpid:[ \t]+1\r?$', '^CapPrm:[ \t]+0+\r?$', '^CapEff:[ \t]+0+\r?$', '^CapBnd:[ \t]+0+\r?$', '^NoNewPrivs:[ \t]+1\r?$')) {
    if ($status -cnotmatch "(?m)$pattern") { throw 'Required namespace or privilege restriction missing' }
}
[ordered]@{
    domain = 'insrc-wsl-qualification-readiness-v1'
    distro = $Distro
    uid = [long]$uid
    gid = [long]$gid
    filesystemUuid = $FilesystemUuid
    kernel = $kernel
    privateMountAndPidNamespace = $true
    privilegeDropStatus = $status
}

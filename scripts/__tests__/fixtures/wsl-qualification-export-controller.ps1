# Copyright (c) Procix Software India. Licensed under the MIT License.
# Private controller for a fixed, independently digest-pinned WSL capsule.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('\A[A-Za-z0-9][A-Za-z0-9_.-]*\z')][string]$Distro,
    [Parameter(Mandatory)][string]$CapsulePath,
    [Parameter(Mandatory)][ValidatePattern('\A[a-f0-9]{64}\z')][string]$CapsuleSha256,
    [Parameter(Mandatory)][string]$EvidenceRoot,
    [Parameter(Mandatory)][string]$ReadinessPath,
    [Parameter(Mandatory)][ValidatePattern('\A[a-f0-9]{64}\z')][string]$ReadinessSha256,
    [Parameter(Mandatory)][string]$EnrolledUser,
    [Parameter(Mandatory)][string]$FilesystemUuid,
    [Parameter(Mandatory)][string]$StateRoot
)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding($false, $true)
function Digest([byte[]]$Bytes) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-','').ToLowerInvariant() }
    finally { $sha.Dispose() }
}
function Save-Verified([string]$Name, [byte[]]$Bytes) {
    if ($Bytes.Length -eq 0 -or $Bytes.Length -gt 16MB) { throw 'Qualification evidence size refused' }
    $path = Join-Path $EvidenceRoot $Name
    $file = New-Object IO.FileStream($path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try {
        $file.Write($Bytes,0,$Bytes.Length)
        $file.Flush($true)
    } finally { $file.Dispose() }
    $digest = Digest $Bytes
    if ((Digest ([IO.File]::ReadAllBytes($path))) -cne $digest) { throw 'Qualification evidence read-back differs' }
    return $digest
}

function Read-QualificationExport([string]$Line, [string]$Stage, [string]$RunId) {
    if (!$Line -or $Line.Length -gt 24MB) { throw 'Qualification export missing or oversized' }
    if ($Line -cnotmatch '\A[ \t\r\n]*\{') { throw 'Invalid qualification export frame' }
    $frame = ConvertFrom-Json -InputObject $Line
    if ($frame -isnot [PSCustomObject] -or @($frame.PSObject.Properties).Count -ne 3 -or
        $frame.PSObject.Properties.Name -cnotcontains 'stage' -or
        $frame.PSObject.Properties.Name -cnotcontains 'run' -or
        $frame.PSObject.Properties.Name -cnotcontains 'bytes' -or
        $frame.bytes -isnot [string] -or !$frame.bytes) {
        throw 'Invalid qualification export frame'
    }
    if ($frame.stage -isnot [string] -or $frame.stage -cne $Stage -or
        $frame.run -isnot [string] -or $frame.run -cnotmatch '\Aprotected-native-[a-f0-9-]{36}\z') {
        throw 'Qualification export correlation missing'
    }
    if ($RunId -and $RunId -cne $frame.run) { throw 'Qualification export run mismatch' }
    return $frame
}

function Save-ConfirmedReceipt([string]$Line, [System.Collections.IDictionary]$Exported, [bool]$SupervisorClosed) {
    if (!$SupervisorClosed) { throw 'Qualification supervisor did not close cleanly' }
    if (!$Line -or $utf8.GetByteCount($Line) -gt 256KB) { throw 'Qualification terminal receipt unavailable' }
    # Windows PowerShell enumerates JSON arrays into pipeline objects.
    if ($Line -cnotmatch '\A[ \t\r\n]*\{') { throw 'Invalid qualification terminal receipt' }
    $receipt = ConvertFrom-Json -InputObject $Line
    $fields = @('qualification','phase','caseCount','deletionConfirmed','preDisposalEvidenceSha256','terminalEvidenceSha256')
    if ($receipt -isnot [PSCustomObject] -or @($receipt.PSObject.Properties).Count -ne $fields.Count) {
        throw 'Invalid qualification terminal receipt'
    }
    foreach ($field in $fields) {
        if ($receipt.PSObject.Properties.Name -cnotcontains $field) { throw 'Invalid qualification terminal receipt' }
    }
    if ($receipt.qualification -isnot [bool] -or $receipt.qualification -or
        $receipt.phase -isnot [string] -or $receipt.phase -cne 'passed' -or
        $receipt.deletionConfirmed -isnot [bool] -or !$receipt.deletionConfirmed -or
        ($receipt.caseCount -isnot [int] -and $receipt.caseCount -isnot [long]) -or $receipt.caseCount -le 0) {
        throw 'Invalid qualification terminal receipt'
    }
    if ($Exported.Count -ne 2 -or $receipt.preDisposalEvidenceSha256 -isnot [string] -or
        $receipt.terminalEvidenceSha256 -isnot [string] -or $receipt.preDisposalEvidenceSha256 -cnotmatch '\A[a-f0-9]{64}\z' -or
        $receipt.terminalEvidenceSha256 -cnotmatch '\A[a-f0-9]{64}\z' -or
        $receipt.preDisposalEvidenceSha256 -cne $Exported['pre-disposal'] -or
        $receipt.terminalEvidenceSha256 -cne $Exported['terminal']) {
        throw 'Qualification receipt evidence digests differ'
    }
    [byte[]]$preBytes = [IO.File]::ReadAllBytes((Join-Path $EvidenceRoot 'pre-disposal.json'))
    [byte[]]$terminalBytes = [IO.File]::ReadAllBytes((Join-Path $EvidenceRoot 'terminal.json'))
    if ((Digest $preBytes) -cne $Exported['pre-disposal'] -or (Digest $terminalBytes) -cne $Exported['terminal']) {
        throw 'Saved qualification evidence changed after acknowledgement'
    }
    $preJson = $utf8.GetString($preBytes)
    $terminalJson = $utf8.GetString($terminalBytes)
    if ($preJson -cnotmatch '\A[ \t\r\n]*\{' -or $terminalJson -cnotmatch '\A[ \t\r\n]*\{') {
        throw 'Invalid qualification evidence object'
    }
    $pre = ConvertFrom-Json -InputObject $preJson
    $terminal = ConvertFrom-Json -InputObject $terminalJson
    if ($pre.domain -isnot [string] -or $pre.domain -cne 'wsl-s1-native-suite-result-v2' -or
        ($pre.version -isnot [int] -and $pre.version -isnot [long]) -or $pre.version -ne 2 -or
        $pre.phase -isnot [string] -or $pre.phase -cne 'pre-disposal' -or
        $pre.qualification -isnot [bool] -or $pre.qualification -or
        $pre.fixtureDisposition -isnot [string] -or $pre.fixtureDisposition -cne 'retained-for-export' -or
        $pre.closure -isnot [PSCustomObject] -or $pre.closure.actorsClosed -isnot [bool] -or
        !$pre.closure.actorsClosed -or $pre.closure.fixtureClosed -isnot [bool] -or !$pre.closure.fixtureClosed -or
        $pre.plan -isnot [PSCustomObject] -or $pre.results -isnot [array] -or $pre.plan.cases -isnot [array] -or
        $pre.results.Count -ne $receipt.caseCount -or $pre.plan.cases.Count -ne $receipt.caseCount) {
        throw 'Qualification result count or closure evidence differs'
    }
    $terminalFields = @('deletionConfirmed','removedEntries','settlementPending')
    if ($terminal -isnot [PSCustomObject] -or @($terminal.PSObject.Properties).Count -ne $terminalFields.Count) {
        throw 'Invalid qualification provisional disposition'
    }
    foreach ($field in $terminalFields) {
        if ($terminal.PSObject.Properties.Name -cnotcontains $field) { throw 'Invalid qualification provisional disposition' }
    }
    if ($terminal.deletionConfirmed -isnot [bool] -or $terminal.deletionConfirmed -or
        $terminal.settlementPending -isnot [bool] -or !$terminal.settlementPending -or
        ($terminal.removedEntries -isnot [int] -and $terminal.removedEntries -isnot [long]) -or
        $terminal.removedEntries -le 0) {
        throw 'Invalid qualification provisional disposition'
    }
    $ids = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::Ordinal)
    for ($index = 0; $index -lt $pre.results.Count; $index++) {
        $case = $pre.results[$index]
        $plannedId = $pre.plan.cases[$index].id
        if ($case.id -isnot [string] -or !$case.id -or $plannedId -isnot [string] -or $case.id -cne $plannedId -or
            $case.result -isnot [string] -or $case.result -cne 'pass' -or !$ids.Add($case.id)) {
            throw 'Qualification case evidence differs from the plan'
        }
    }
    return Save-Verified 'controller-result.json' ($utf8.GetBytes($Line))
}

function Save-SupervisorReceipt([Diagnostics.Process]$Process, $ErrorRead, [System.Collections.IDictionary]$Exported) {
    $final = $Process.StandardOutput.ReadLineAsync()
    if (!$final.Wait(30000) -or !$final.Result -or $final.Result.Length -gt 256KB) {
        throw 'Qualification terminal receipt unavailable'
    }
    if (!$Process.WaitForExit(10000) -or $Process.ExitCode -ne 0 -or !$ErrorRead.Wait(1000)) {
        throw 'Qualification supervisor did not close cleanly'
    }
    $trailing = $Process.StandardOutput.ReadAsync([char[]]::new(1), 0, 1)
    if (!$trailing.Wait(1000) -or $trailing.Result -ne 0) {
        throw 'Qualification supervisor returned trailing receipt output'
    }
    return Save-ConfirmedReceipt $final.Result $Exported $true
}

[byte[]]$capsule = [IO.File]::ReadAllBytes($CapsulePath)
if ($capsule.Length -eq 0 -or $capsule.Length -gt 4MB -or (Digest $capsule) -cne $CapsuleSha256) {
    throw 'The fixed qualification capsule does not match its pinned bytes'
}
$evidence = Get-Item -LiteralPath $EvidenceRoot -Force
if (!$evidence.PSIsContainer -or ($evidence.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Expected an owned Windows evidence directory'
}
[byte[]]$readinessBytes = [IO.File]::ReadAllBytes($ReadinessPath)
if ($readinessBytes.Length -eq 0 -or $readinessBytes.Length -gt 64KB -or (Digest $readinessBytes) -cne $ReadinessSha256) {
    throw 'The fixed qualification readiness probe does not match its pinned bytes'
}
$probe = [ScriptBlock]::Create($utf8.GetString($readinessBytes))
$readiness = & $probe -Distro $Distro -EnrolledUser $EnrolledUser -FilesystemUuid $FilesystemUuid -StateRoot $StateRoot
if ($readiness.domain -cne 'insrc-wsl-qualification-readiness-v1' -or
    $readiness.distro -cne $Distro -or $readiness.stateRoot -cne $StateRoot -or
    $readiness.filesystemUuid -cne $FilesystemUuid -or !$readiness.privateMountAndPidNamespace) {
    throw 'Qualification launch readiness did not hold'
}
$readinessJson = $readiness | ConvertTo-Json -Compress -Depth 4
$readinessDigest = Save-Verified 'readiness.json' ($utf8.GetBytes($readinessJson))
$loader = @'
import base64,hashlib,json,sys
line=sys.stdin.buffer.readline(6*1024*1024)
if not line.endswith(b"\n"):raise SystemExit(42)
blob=base64.b64decode(line[:-1],validate=True)
if hashlib.sha256(blob).hexdigest()!=sys.argv[1]:raise SystemExit(42)
readiness=sys.stdin.buffer.readline(8193)
if len(readiness)>8192 or not readiness.endswith(b"\n"):raise SystemExit(42)
exec(compile(blob,"<fixed-qualification-capsule>","exec"),
     {"__name__":"__main__","invocation_readiness":json.loads(readiness)})
'@
$encoded = [Convert]::ToBase64String($utf8.GetBytes($loader))
$image = Join-Path ([Environment]::GetFolderPath('System')) 'wsl.exe'
$process = New-Object Diagnostics.Process
$process.StartInfo.FileName = $image
$process.StartInfo.Arguments = "--distribution $Distro --user root --exec /usr/bin/python3 -I -S -B -c `"import base64;exec(base64.b64decode('$encoded'))`" $CapsuleSha256"
$process.StartInfo.UseShellExecute = $false
$process.StartInfo.CreateNoWindow = $true
$process.StartInfo.RedirectStandardInput = $true
$process.StartInfo.RedirectStandardOutput = $true
$process.StartInfo.RedirectStandardError = $true
$started = $false
$clock = [Diagnostics.Stopwatch]::StartNew()
try {
    $started = $process.Start()
    if (!$started) { throw 'Windows qualification launcher unavailable' }
    $errors = $process.StandardError.ReadToEndAsync()
    $inputBytes = $utf8.GetBytes([Convert]::ToBase64String($capsule) + "`n" + $readinessJson + "`n")
    $write = $process.StandardInput.BaseStream.WriteAsync($inputBytes,0,$inputBytes.Length)
    if (!$write.Wait(15000)) { throw 'Qualification capsule transfer timed out' }
    $process.StandardInput.BaseStream.Flush()
    $exported = [ordered]@{}
    $runId = $null
    foreach ($stage in @('pre-disposal','terminal')) {
        $line = $process.StandardOutput.ReadLineAsync()
        # This also bounds a run that never reaches its first durable export.
        $remaining = [int](7200000 - $clock.ElapsedMilliseconds)
        if ($remaining -le 0 -or !$line.Wait($remaining)) { throw 'Qualification export timed out' }
        $frame = Read-QualificationExport $line.Result $stage $runId
        $runId = $frame.run
        [byte[]]$bytes = [Convert]::FromBase64String($frame.bytes)
        $ack = Save-Verified ($stage+'.json') $bytes
        $exported[$stage] = $ack
        $process.StandardInput.WriteLine("${runId}:${stage}:${ack}")
        $process.StandardInput.Flush()
    }
    $process.StandardInput.Close()
    $finalDigest = Save-SupervisorReceipt $process $errors $exported
    [ordered]@{exports=$exported;resultSha256=$finalDigest;readinessSha256=$readinessDigest;supervisorClosed=$true}
} finally {
    try {
        if ($started -and !$process.HasExited) {
            $process.Kill()
            if (!$process.WaitForExit(5000)) { throw 'Windows qualification launcher closure unavailable' }
        }
    } finally { $process.Dispose() }
}

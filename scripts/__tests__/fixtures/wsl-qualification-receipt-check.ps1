# Copyright (c) Procix Software India. Licensed under the MIT License.
param([Parameter(Mandatory)][string]$Controller)
$ErrorActionPreference = 'Stop'
$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($Controller, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors) { throw ($parseErrors | Out-String) }
foreach ($name in @('Digest','Save-Verified','Read-QualificationExport','Save-ConfirmedReceipt','Save-SupervisorReceipt')) {
    $function = $ast.Find({
        param($node)
        $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq $name
    }, $false)
    if (!$function) { throw "Missing controller function $name" }
    . ([ScriptBlock]::Create($function.Extent.Text))
}

$utf8 = New-Object Text.UTF8Encoding($false, $true)
$EvidenceRoot = Join-Path ([IO.Path]::GetTempPath()) ('qf-receipt-test-' + [guid]::NewGuid())
$null = [IO.Directory]::CreateDirectory($EvidenceRoot)
try {
    $run = 'protected-native-22222222-2222-2222-2222-222222222222'
    $frame = @{stage='pre-disposal';run=$run;bytes='e30='} | ConvertTo-Json -Compress
    if ((Read-QualificationExport $frame 'pre-disposal' $run).run -cne $run) { throw 'Test frame failed' }
    foreach ($entry in @(
        @{label='array-wrapped export frame';line=('[' + $frame + ']');stage='pre-disposal';run=$run;reason='Invalid qualification export frame'}
        @{label='wrong export stage';line=$frame;stage='terminal';run=$run;reason='correlation missing'}
        @{label='wrong export run';line=$frame;stage='pre-disposal';run='protected-native-33333333-3333-3333-3333-333333333333';reason='run mismatch'}
    )) {
        $rejected = $false
        try { $null = Read-QualificationExport $entry.line $entry.stage $entry.run }
        catch {
            if ($_.Exception.Message -notlike ('*' + $entry.reason + '*')) { throw }
            $rejected = $true
        }
        if (!$rejected) { throw "Unexpected export acknowledgement $($entry.label)" }
        Write-Output $entry.label
    }
    $pre = [ordered]@{
        version=2;domain='wsl-s1-native-suite-result-v2';phase='pre-disposal';qualification=$false
        fixtureDisposition='retained-for-export';closure=@{actorsClosed=$true;fixtureClosed=$true}
        plan=@{cases=@(@{id='case-a'},@{id='case-b'})}
        results=@(
            @{id='case-a';result='pass';observed=('x' * (6MB))}
            @{id='case-b';result='pass'}
        )
    }
    $terminal = @{deletionConfirmed=$false;settlementPending=$true;removedEntries=2}
    $exports = [ordered]@{
        'pre-disposal'=Save-Verified 'pre-disposal.json' ($utf8.GetBytes(($pre | ConvertTo-Json -Depth 6 -Compress)))
        terminal=Save-Verified 'terminal.json' ($utf8.GetBytes(($terminal | ConvertTo-Json -Compress)))
    }
    $receipt = [ordered]@{
        qualification=$false;phase='passed';caseCount=2;deletionConfirmed=$true
        preDisposalEvidenceSha256=$exports['pre-disposal'];terminalEvidenceSha256=$exports.terminal
    }
    $goodLine = $receipt | ConvertTo-Json -Compress
    $finalPath = Join-Path $EvidenceRoot 'controller-result.json'
    function Refuse([string]$Label, [string]$Line, [System.Collections.IDictionary]$Evidence, [bool]$Closed, [string]$Reason) {
        $rejected = $false
        try { $null = Save-ConfirmedReceipt $Line $Evidence $Closed }
        catch {
            if ($_.Exception.Message -notlike "*$Reason*") { throw }
            $rejected = $true
        }
        if (!$rejected -or [IO.File]::Exists($finalPath)) { throw "Unexpected confirmation $Label" }
        Write-Output $Label
    }
    Refuse 'failed closure' $goodLine $exports $false 'did not close'
    Refuse 'missing receipt' '' $exports $true 'receipt unavailable'
    Refuse 'array-wrapped receipt' ('[' + $goodLine + ']') $exports $true 'Invalid qualification'
    Refuse 'unexpected receipt fields' '{"phase":"passed"}' $exports $true 'Invalid qualification'
    Refuse 'missing acknowledgement' $goodLine ([ordered]@{terminal=$exports.terminal}) $true 'digests differ'
    $receipt.caseCount = 1
    Refuse 'wrong case count' ($receipt | ConvertTo-Json -Compress) $exports $true 'count or closure'
    $receipt.caseCount = 2
    $receipt.terminalEvidenceSha256 = '0' * 64
    Refuse 'wrong terminal digest' ($receipt | ConvertTo-Json -Compress) $exports $true 'digests differ'
    $receipt.terminalEvidenceSha256 = $exports.terminal
    $receipt.preDisposalEvidenceSha256 = '0' * 64
    Refuse 'wrong pre-disposal digest' ($receipt | ConvertTo-Json -Compress) $exports $true 'digests differ'
    $receipt.preDisposalEvidenceSha256 = @()
    Refuse 'non-scalar pre-disposal digest' ($receipt | ConvertTo-Json -Compress) $exports $true 'digests differ'
    $receipt.preDisposalEvidenceSha256 = $exports['pre-disposal']
    $receipt.terminalEvidenceSha256 = @()
    Refuse 'non-scalar terminal digest' ($receipt | ConvertTo-Json -Compress) $exports $true 'digests differ'
    $receipt.terminalEvidenceSha256 = $exports.terminal
    $receipt.phase = @()
    Refuse 'non-scalar receipt phase' ($receipt | ConvertTo-Json -Compress) $exports $true 'Invalid qualification'
    $receipt.phase = 'passed'
    $prePath = Join-Path $EvidenceRoot 'pre-disposal.json'
    $preBytes = [IO.File]::ReadAllBytes($prePath)
    [IO.File]::Delete($prePath)
    $pre.results[1].result = @()
    $wrongResultAck = Save-Verified 'pre-disposal.json' ($utf8.GetBytes(($pre | ConvertTo-Json -Depth 6 -Compress)))
    $receipt.preDisposalEvidenceSha256 = $wrongResultAck
    Refuse 'non-scalar case result' ($receipt | ConvertTo-Json -Compress) ([ordered]@{'pre-disposal'=$wrongResultAck;terminal=$exports.terminal}) $true 'case evidence differs'
    [IO.File]::Delete($prePath)
    $null = Save-Verified 'pre-disposal.json' $preBytes
    $receipt.preDisposalEvidenceSha256 = $exports['pre-disposal']
    $terminalPath = Join-Path $EvidenceRoot 'terminal.json'
    $terminalBytes = [IO.File]::ReadAllBytes($terminalPath)
    [IO.File]::Delete($terminalPath)
    $incompleteTerminal = Save-Verified 'terminal.json' ($utf8.GetBytes('{"deletionConfirmed":false,"settlementPending":true}'))
    $receipt.terminalEvidenceSha256 = $incompleteTerminal
    Refuse 'incomplete provisional disposition' ($receipt | ConvertTo-Json -Compress) ([ordered]@{'pre-disposal'=$exports['pre-disposal'];terminal=$incompleteTerminal}) $true 'Invalid qualification provisional disposition'
    [IO.File]::Delete($terminalPath)
    $zeroRemovalTerminal = Save-Verified 'terminal.json' ($utf8.GetBytes('{"deletionConfirmed":false,"removedEntries":0,"settlementPending":true}'))
    $receipt.terminalEvidenceSha256 = $zeroRemovalTerminal
    Refuse 'zero removals in pending disposition' ($receipt | ConvertTo-Json -Compress) ([ordered]@{'pre-disposal'=$exports['pre-disposal'];terminal=$zeroRemovalTerminal}) $true 'Invalid qualification provisional disposition'
    [IO.File]::Delete($terminalPath)
    $null = Save-Verified 'terminal.json' $terminalBytes
    $receipt.terminalEvidenceSha256 = $exports.terminal
    [IO.File]::WriteAllBytes($terminalPath, [byte[]]@(0))
    Refuse 'changed saved evidence' $goodLine $exports $true 'changed after acknowledgement'
    [IO.File]::Delete($terminalPath)
    Refuse 'missing saved evidence' $goodLine $exports $true 'Could not find file'
    if (![IO.File]::Exists((Join-Path $EvidenceRoot 'pre-disposal.json'))) { throw 'Pre-disposal evidence lost' }
    $null = Save-Verified 'terminal.json' $terminalBytes
    function Test-Supervisor([string]$Suffix, [int]$ExitCode) {
        $process = New-Object Diagnostics.Process
        $process.StartInfo.FileName = (Get-Process -Id $PID).Path
        $text = "[Console]::Out.WriteLine('$goodLine'); $Suffix; exit $ExitCode"
        $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($text))
        $process.StartInfo.Arguments = "-NoProfile -NonInteractive -EncodedCommand $encoded"
        $process.StartInfo.UseShellExecute = $false
        $process.StartInfo.RedirectStandardOutput = $true
        $process.StartInfo.RedirectStandardError = $true
        try {
            if (!$process.Start()) { throw 'Test supervisor could not start' }
            $stderr = $process.StandardError.ReadToEndAsync()
            return Save-SupervisorReceipt $process $stderr $exports
        } finally {
            if (!$process.HasExited) { $process.Kill(); $process.WaitForExit() }
            $process.Dispose()
        }
    }
    foreach ($entry in @(
        @{label='trailing stdout';suffix="[Console]::Out.WriteLine('$goodLine')";status=0;reason='trailing receipt output'}
        @{label='nonzero supervisor exit';suffix='';status=1;reason='did not close cleanly'}
    )) {
        $rejected = $false
        try { $null = Test-Supervisor $entry.suffix $entry.status }
        catch {
            if ($_.Exception.Message -notlike ('*' + $entry.reason + '*')) { throw }
            $rejected = $true
        }
        if (!$rejected -or [IO.File]::Exists($finalPath)) { throw "Unexpected supervisor confirmation $($entry.label)" }
        Write-Output $entry.label
    }
    $digest = Test-Supervisor '' 0
    if ((Digest ([IO.File]::ReadAllBytes($finalPath))) -cne $digest) { throw 'Final confirmation digest mismatch' }
    Write-Output 'durable final confirmation'
} finally {
    [IO.Directory]::Delete($EvidenceRoot, $true)
}

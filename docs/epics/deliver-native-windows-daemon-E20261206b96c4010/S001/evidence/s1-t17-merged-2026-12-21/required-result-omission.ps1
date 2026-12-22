param([Parameter(Mandatory)][string]$Controller, [Parameter(Mandatory)][string]$EvidenceRoot)
$ErrorActionPreference='Stop'
$tokens=$null
$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($Controller,[ref]$tokens,[ref]$errors)
if ($errors) { throw 'Controller parse failed' }
foreach ($name in @('Digest','Save-Verified','Save-ConfirmedReceipt')) {
    $definition=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -ceq $name},$false)
    if (!$definition) { throw "Missing function $name" }
    . ([ScriptBlock]::Create($definition.Extent.Text))
}
$utf8=New-Object Text.UTF8Encoding($false,$true)
$pre=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText((Join-Path $EvidenceRoot 'pre-disposal.json')))
$terminal=[IO.File]::ReadAllBytes((Join-Path $EvidenceRoot 'terminal.json'))
$receipt=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText((Join-Path $EvidenceRoot 'controller-result.json')))
if ($pre.results.Count -ne 70 -or $pre.plan.cases.Count -ne 70 -or $receipt.caseCount -ne 70) { throw 'Expected complete native evidence as input' }
$omitted=$pre.results[-1].id
$pre.results=@($pre.results | Select-Object -First 69)
$EvidenceRoot=Join-Path ([IO.Path]::GetTempPath()) ('insrc-omission-'+[guid]::NewGuid())
$null=[IO.Directory]::CreateDirectory($EvidenceRoot)
try {
    $digests=[ordered]@{
        'pre-disposal'=Save-Verified 'pre-disposal.json' ($utf8.GetBytes(($pre | ConvertTo-Json -Depth 100 -Compress)))
        terminal=Save-Verified 'terminal.json' $terminal
    }
    $receipt.preDisposalEvidenceSha256=$digests['pre-disposal']
    $refused=$false
    try { $null=Save-ConfirmedReceipt ($receipt | ConvertTo-Json -Compress) $digests $true }
    catch {
        if ($_.Exception.Message -notlike '*result count or closure evidence differs*') { throw }
        $refused=$true
    }
    $resultPresent=[IO.File]::Exists((Join-Path $EvidenceRoot 'controller-result.json'))
    if (!$refused -or $resultPresent) { throw 'Incomplete native result received confirmation' }
    [ordered]@{caseCount=70;presentResults=69;omittedCase=$omitted;matchingDigests=$true;refused=$refused;controllerResultPresent=$resultPresent} | ConvertTo-Json -Compress
} finally { [IO.Directory]::Delete($EvidenceRoot,$true) }

$ErrorActionPreference='Stop'
$utf8=New-Object Text.UTF8Encoding($false,$true)
$server='<private test control endpoint>'
$allowed='{"main":{"asset":"t17-fixed-main.ps1","sha256":"f4bc4956f55158f85f364b879004619cadbc8028b489d03572201e61ee605e82"},"changed-native":{"asset":"t17-fixed-changed-native.ps1","sha256":"b9c13149fa74b9da06a8909ae11385aaed93cda804b954755884bdd235ea40a5"},"missing-required":{"asset":"t17-fixed-missing-required.ps1","sha256":"5073ca33bcfcb750436883c4d36e14e6f4b78f8d102f2244ca9f8ab239d600f5"},"export":{"asset":"t17-fixed-export.ps1","sha256":"bac37ef6f1a4e4dcacd8c4e54326a80faa7e86d9e2a53780c72699f9792d32e9"},"dispose-fixtures":{"asset":"t17-fixed-dispose-fixtures.ps1","sha256":"0ed36575050362e25bee38fd9804c38da5f7b550a73c0a92c6786cb329a9b243"}}'|ConvertFrom-Json
$owner='S-1-12-1-3302533383-1171789821-879116178-1803696224'
$who=[Security.Principal.WindowsIdentity]::GetCurrent();try{if($who.User.Value -cne $owner){throw 'queue user changed'}}finally{$who.Dispose()}
function Get-Bounded([string]$Uri,[int]$Maximum){
 $request=[Net.HttpWebRequest]::Create($Uri);$request.Proxy=$null;$request.Timeout=10000;$request.ReadWriteTimeout=10000
 $response=$request.GetResponse();$stream=$response.GetResponseStream();$buffer=New-Object IO.MemoryStream
 try{$chunk=New-Object byte[] 4096;while(($count=$stream.Read($chunk,0,$chunk.Length)) -gt 0){if($buffer.Length+$count -gt $Maximum){throw 'queue input bound'};$buffer.Write($chunk,0,$count)};return ,$buffer.ToArray()}
 finally{$buffer.Dispose();$stream.Dispose();$response.Dispose()}
}
function Hash-Data([byte[]]$Bytes){$sha=[Security.Cryptography.SHA256]::Create();try{return [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}}
$blocks=@{}
foreach($item in $allowed.PSObject.Properties){$bytes=Get-Bounded ($server+'/assets/'+$item.Value.asset) 1048576;if((Hash-Data $bytes) -cne $item.Value.sha256){throw 'fixed queue script hash'};$blocks[$item.Name]=[ScriptBlock]::Create($utf8.GetString($bytes))}
$ordinal=1;$completed=0;$until=[DateTime]::UtcNow.AddHours(6);$seen=New-Object 'Collections.Generic.HashSet[string]'
while([DateTime]::UtcNow -lt $until){
 $bytes=Get-Bounded ($server+'/assets/t17-next-job.json') 65536;$job=$utf8.GetString($bytes)|ConvertFrom-Json
 if($job.kind -ceq 'wait'){Start-Sleep -Seconds 2;continue}
 if($job.ordinal -lt $ordinal){Start-Sleep -Seconds 2;continue}
 if($job.ordinal -ne $ordinal -or $job.jobId -cnotmatch '^[a-f0-9-]{36}$' -or -not $seen.Add($job.jobId)){throw 'queue ordering'}
 if($job.kind -ceq 'stop'){break}
 if(-not $blocks.ContainsKey([string]$job.kind)){throw 'queue kind'}
 $fixtureJob=$job
 try{$block=$blocks[[string]$job.kind];$native=& $block;if($native -isnot [Collections.IDictionary]){throw 'fixed fixture returned extra output'}}
 catch{$native=[ordered]@{kind='insrc-windows-readonly-inventory-v1';error=$_.Exception.ToString();position=$_.InvocationInfo.PositionMessage;stack=$_.ScriptStackTrace}}
 $native['jobId']=$job.jobId;$native['queueOrdinal']=$ordinal;$native['fixedKind']=$job.kind;$native['fixedScriptSha256']=$allowed.PSObject.Properties[[string]$job.kind].Value.sha256
 $native['executionPolicies']=@(Get-ExecutionPolicy -List|ForEach-Object{[ordered]@{scope=$_.Scope.ToString();policy=$_.ExecutionPolicy.ToString()}})
 $out=$utf8.GetBytes(($native|ConvertTo-Json -Depth 24 -Compress));if($out.Length -gt 1048576){throw 'queue result bound'}
 $web=New-Object Net.WebClient;$web.Proxy=$null;try{$null=$web.UploadData($server+'/result','POST',$out)}finally{$web.Dispose()}
 $completed++;$ordinal++;if($completed -gt 256){throw 'queue job bound'}
}
if($job.kind -cne 'stop'){throw 'queue deadline'}
$result=[ordered]@{kind='insrc-windows-readonly-inventory-v1';stage='t17-fixed-queue-closed';completedJobs=$completed;queueStopped=$true;ownedJobsClosed=$true;windowsUtcMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}

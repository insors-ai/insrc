# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Emit isolated Windows development refusals for an already measured package.

This is a test fixture, not an installer or a command/admission/cleanup gateway.
The controller supplies its owned Windows fixture and ephemeral issuer request;
no keys are generated, production authority issued, or execution policy changed.
"""
import argparse, base64, json, pathlib

def negative_job(config):
    required={'windowsRoot','bootstrapSha256','requestWire','trustWire','assetDigests'}
    if set(config)!=required:raise ValueError('fixture config fields')
    q=lambda value:"'"+value.replace("'","''")+"'"
    encoded=lambda value:base64.b64encode(value.encode('utf-8')).decode('ascii')
    request=json.loads(config['requestWire'])
    script=r'''$utf8=New-Object Text.UTF8Encoding($false,$true)
function Hash([string]$Path){$s=[Security.Cryptography.SHA256]::Create();try{return [BitConverter]::ToString($s.ComputeHash([IO.File]::ReadAllBytes($Path))).Replace('-','').ToLowerInvariant()}finally{$s.Dispose()}}
function Run([byte[]]$InputBytes){
 $p=New-Object Diagnostics.Process;$p.StartInfo.FileName=Join-Path $root 'bootstrap.exe';$p.StartInfo.Arguments='environment-v1 __DIST__ __USER__ __UID__ cold';$p.StartInfo.UseShellExecute=$false;$p.StartInfo.CreateNoWindow=$true;$p.StartInfo.RedirectStandardInput=$true;$p.StartInfo.RedirectStandardOutput=$true;$p.StartInfo.RedirectStandardError=$true
 $p.StartInfo.EnvironmentVariables['PSExecutionPolicyPreference']='Restricted';$clock=[Diagnostics.Stopwatch]::StartNew();$started=$false
 try{$started=$p.Start();$o=$p.StandardOutput.ReadToEndAsync();$e=$p.StandardError.ReadToEndAsync();$write=$p.StandardInput.BaseStream.WriteAsync($InputBytes,0,$InputBytes.Length);if(-not $write.Wait(15000)){throw 'fixture-input-timeout'};$p.StandardInput.Close();if(-not $p.WaitForExit(130000)){throw 'fixture-timeout'};return [ordered]@{exitCode=$p.ExitCode;elapsedMs=$clock.ElapsedMilliseconds;stdout=$o.Result;stderr=$e.Result}}
 finally{if($started -and -not $p.HasExited){$p.Kill();if(-not $p.WaitForExit(5000)){throw 'fixture-process-closure-unavailable'}};$p.Dispose()}
}
function Refuse([string]$Name,[byte[]]$Wire){
 $r=Run $Wire;$frame=$r.stdout|ConvertFrom-Json
 if($r.exitCode -eq 0 -or $frame.phase -cne 'unavailable'){throw ('unexpected native acceptance: '+$Name)}
 $null=$cases.Add([ordered]@{name=$Name;result=$r})
}
function Changed([string]$Name,[string]$Digest,[string]$Case){
 $path=Join-Path $root $Name;if((Hash $path) -cne $Digest){throw 'fixture starting digest changed'}
 $f=[IO.File]::Open($path,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
 try{$first=$f.ReadByte();if($first -lt 0){throw 'fixture empty asset'};$f.Position=0;$f.WriteByte($first -bxor 1);$f.Flush($true)}finally{$f.Dispose()}
 try{Refuse $Case $valid}finally{$f=[IO.File]::Open($path,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None);try{$f.Position=0;$f.WriteByte($first);$f.Flush($true)}finally{$f.Dispose()};if((Hash $path) -cne $Digest){throw 'fixture restore digest changed'}}
}
'''
    selection=request['intent']['selection']
    script=script.replace('__DIST__',encoded(selection['distributionName'])).replace('__USER__',encoded(selection['linuxUser'])).replace('__UID__',str(selection['linuxUid']))
    script+='$root='+q(config['windowsRoot'])+'\n'
    script+='if((Hash (Join-Path $root \'bootstrap.exe\')) -cne '+q(config['bootstrapSha256'])+"){throw 'fixture root changed'}\n"
    script+="$valid=[Convert]::FromBase64String('"+encoded(config['requestWire'])+"')\n"
    script+="[IO.File]::WriteAllBytes((Join-Path $root 'wsl-authority-trust.v1.json'),[Convert]::FromBase64String('"+encoded(config['trustWire'])+"'))\n$cases=New-Object 'Collections.Generic.List[object]'\n"
    wires=[]
    for operation in ['shell','daemon','terminal','purge']:
        wires.append(('operation-'+operation,{**request,'operation':operation}))
    for field,value in [('root','C:\\outside'),('executable','cmd.exe'),('command','whoami'),('admitted',True),('publicKey','caller')]:
        wires.append(('caller-'+field,{**request,field:value}))
    wires.append(('qualify-production-purpose',{**request,'operation':'qualify','intent':{**request['intent'],'installationPurpose':'production'}}))
    for name,wire in wires:
        encoded_wire=encoded(json.dumps(wire,separators=(',',':'),ensure_ascii=False))
        script+='Refuse '+q(name)+" ([Convert]::FromBase64String('"+encoded_wire+"'))\n"
    script+="Refuse 'duplicate-keys' ($utf8.GetBytes('{\"version\":1,\"version\":1}'))\nRefuse 'invalid-utf8' ([byte[]]@(255))\nRefuse 'oversize-request' (New-Object byte[] 65537)\n"
    for name in ['wsl-linux-bootstrap.py','node-v22.22.1-linux-x64.tar.gz','bootstrap.environment.inventory.v1.sig']:
        script+='Changed '+q(name)+' '+q(config['assetDigests'][name])+' '+q('changed-'+name)+'\n'
    name='wsl-linux-bootstrap.tar.gz'
    script+="$path=Join-Path $root '"+name+"';$held=$path+'.missing-fixture';if([IO.File]::Exists($held)){throw 'fixture retained evidence exists'};[IO.File]::Move($path,$held)\ntry{Refuse 'missing-linux-payload' $valid}finally{[IO.File]::Move($held,$path)}\n"
    envelope=json.loads(request['envelope']);signature=bytearray(base64.b64decode(envelope['signature']));signature[0]^=1
    invalid={**request,'envelope':json.dumps({**envelope,'signature':base64.b64encode(signature).decode()},separators=(',',':'),sort_keys=True)}
    script+="Refuse 'invalid-installer-signature' ([Convert]::FromBase64String('"+encoded(json.dumps(invalid,separators=(',',':'),sort_keys=True))+"'))\n"
    script+="$result=[ordered]@{kind='insrc-windows-readonly-inventory-v1';stage='t9-packaged-refusals';authority='ephemeral test issuer; no application or production qualification';cases=$cases.ToArray();windowsUtcMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}\n"
    return script

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--config',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args()
    a.output.write_text(negative_job(json.loads(a.config.read_text())))

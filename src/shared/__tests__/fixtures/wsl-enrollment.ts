/* Synthetic owner policy; actual Linux native file/lock operations only. */
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { closeSync, constants, fstatSync, lstatSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { WslLinuxAnchorStore } from '../../wsl-enrollment.js';
import type { WslEnrollmentIntentV1, WslLinuxEnrollmentScope } from '../../wsl-enrollment.js';
export function enrollmentFixture(t: TestContext) {
 const user=userInfo(), stage=mkdtempSync(join(user.homedir,'.insrc-wsl-enrollment-test-'));
 const stageIdentity=lstatSync(stage,{bigint:true});
 t.after(()=>{const current=lstatSync(stage,{bigint:true});assert.equal(current.dev,stageIdentity.dev);assert.equal(current.ino,stageIdentity.ino);rmSync(stage,{recursive:true,force:true});});
 const home=openSync(user.homedir,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
 let device: string,mountId: string;
 try { device=String(fstatSync(home,{bigint:true}).dev);mountId=/^mnt_id:\s*([0-9]+)$/m.exec(readFileSync(`/proc/self/fdinfo/${home}`,'utf8'))![1]!; } finally {closeSync(home);}
 const scope: WslLinuxEnrollmentScope={home:user.homedir,uid:user.uid,user:user.username,bootId:readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim(),device,mountId,filesystemUuid:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  namespaceRoot:join(stage,'state'),bootstrapArtifactDigest:'a'.repeat(64),purpose:'qualification',qualification:{harnessFingerprint:'b'.repeat(64),fixtureNamespaceDigest:'c'.repeat(64)}};
 const intent: WslEnrollmentIntentV1={version:1,enrollmentId:randomUUID(),bootstrapArtifactDigest:scope.bootstrapArtifactDigest,installationPurpose:'qualification',
  selection:{version:1,profileId:'first',generation:1,windowsOwnerSid:'S-1-5-21-1-2-3-1001',distributionName:'Ubuntu',registrationIdentity:'test-context',linuxUser:user.username,linuxUid:user.uid,linuxHome:user.homedir,filesystemPolicy:'wsl-linux'}};
 const owner={authorize:async()=>scope};
 return {stage,scope,intent,owner,store:new WslLinuxAnchorStore(owner)};
}

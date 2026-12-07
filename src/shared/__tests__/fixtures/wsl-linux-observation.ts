/* Synthetic data only, never qualification or execution authority. */
import type { WslLinuxObservationV1, WslLinuxProfileV1, WslRootRole } from '../../wsl-environment.js';
import vectors from '../../../assets/wsl/wsl-authority-v1.vectors.json' with { type: 'json' };
const selection=vectors.context.installer.selection;
export const linuxProfile: WslLinuxProfileV1 = { profile: 'synthetic-fixture-only', hostBuild: '26100.1', wslVersion: '2.6.3.0', wslExecutableVersion: '10.0.26100.1',
 kernelRelease: '6.6.87.2-microsoft-standard-WSL2', kernelVersion: '#1 SMP PREEMPT_DYNAMIC fixture', distributionRelease: 'ubuntu:24.04', glibcVersion: '2.39' };
const roles: WslRootRole[] = ['state','runtime','source','build','fixture'];
export const linuxRoots = Object.fromEntries(roles.map(role => [role, selection.linuxHome+'/'+role])) as Record<WslRootRole,string>;
export function linuxObservation(): WslLinuxObservationV1 {
 return { ...linuxProfile, version: 1, phase: 'observed', presence: 'wsl', uid: selection.linuxUid, gid: 1000, user: selection.linuxUser, home: selection.linuxHome,
 bootId: '11111111-2222-3333-4444-555555555555', linuxArch: 'x64', hostArch: 'x64', registrationIdentity: selection.registrationIdentity,
 windowsOwnerSid: selection.windowsOwnerSid, distributionName: selection.distributionName,
 roots: roles.map(role => ({ role,path:linuxRoots[role],existingPath:linuxRoots[role],exists:true,device:'8',inode:'500',mountId:'42',filesystemType:'ext4',filesystemUuid:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',mountTarget:'/',mountRoot:'/',options:['rw','relatime'] })),
 capabilities: { socket:true,peerCredentials:true,peerPidfd:true,flock:true,rename:true,fileFsync:true,directoryFsync:true,noFollow:true,pidfd:true,signalZero:true,subreaper:true }, fixtureClosed:true };
}

/* Copyright (c) Procix Software India. Licensed under the MIT License. */

/** Unverified envelope values. Fingerprinting and trust verification are later tasks. */
export interface WslReleaseIdentityV1 {
 readonly version: 1;
 readonly installationId: string;
 readonly sourceCommit: string;
 readonly linuxTarget: 'linux-x64';
 readonly nodeVersion: '22.22.1';
 readonly manifestDigest: string;
 readonly archiveDigest: string;
 readonly runtimeDigest: string;
 readonly nativeFingerprint: string;
 readonly qualificationProfile: string;
}

export interface WslEvidenceV1 {
 readonly version: 1;
 readonly profileId: string;
 readonly bindingGeneration: number;
 readonly environmentFingerprint: string;
 readonly artifactFingerprint: string;
 readonly suite: string;
 readonly result: 'pass' | 'fail' | 'unavailable';
 readonly logDigest: string;
 readonly actorsClosed: boolean;
}

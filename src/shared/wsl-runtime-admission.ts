/* Copyright (c) Procix Software India. Licensed under the MIT License. */

/** These are payload types, never signature capabilities or an admission decision. */
export interface WslQualificationGrantV1 {
 readonly version: 1;
 readonly domain: 'wsl-qualification-v1';
 readonly artifactFingerprint: string;
 readonly environmentFingerprint: string;
 readonly harnessFingerprint: string;
 readonly installationId: string;
 readonly fixtureNamespaceDigest: string;
 readonly admissionPolicyDigest: string;
 readonly sequence: number;
}

export interface WslActivationGrantV1 {
 readonly version: 1;
 readonly domain: 'wsl-activation-v1';
 readonly artifactFingerprint: string;
 readonly environmentFingerprint: string;
 readonly admissionPolicyDigest: string;
 readonly deliveryReceiptDigest: string;
 readonly sequence: number;
}

export type WslAdmissionRefV1 =
 | { readonly role: 'installer'; readonly authenticatedArtifactDigest: string }
 | { readonly role: 'qualification'; readonly signedGrantDigest: string }
 | { readonly role: 'production'; readonly signedGrantDigest: string };

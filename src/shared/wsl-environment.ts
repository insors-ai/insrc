/* Copyright (c) Procix Software India. Licensed under the MIT License. */

/** Data observations only. Decoding never verifies the live Windows/Linux context. */
export interface WslSelectionV1 {
 readonly version: 1;
 readonly profileId: string;
 readonly generation: number;
 readonly windowsOwnerSid: string;
 readonly distributionName: string;
 readonly registrationIdentity: string;
 readonly linuxUser: string;
 readonly linuxUid: number;
 readonly linuxHome: string;
 readonly filesystemPolicy: 'wsl-linux';
}

export interface WslBindingV1 extends WslSelectionV1 {
 readonly installationId: string;
 readonly stateRoot: string;
}

export type WslContextRefV1 =
 | { readonly kind: 'selection'; readonly selection: WslSelectionV1 }
 | { readonly kind: 'enrolled'; readonly binding: WslBindingV1 };

export interface WslEnvironmentObservation {
 readonly hostBuild: string;
 readonly hostArch: 'x64';
 readonly wslVersion: string;
 readonly distributionMode: 2;
 readonly kernelRelease: string;
 readonly distributionRelease: string;
 readonly bootId: string;
 readonly linuxArch: 'x64';
 readonly filesystemType: string;
 readonly capabilityProfile: string;
}

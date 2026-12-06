/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import type { WslSelectionV1 } from './wsl-environment.js';

/** Intent is not a reservation or installed binding. S1/t8 implements enrollment. */
export interface WslEnrollmentIntentV1 {
 readonly version: 1;
 readonly enrollmentId: string;
 readonly selection: WslSelectionV1;
 readonly bootstrapArtifactDigest: string;
 readonly installationPurpose: 'qualification' | 'production';
}

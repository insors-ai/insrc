/** Actual Vibe plain-CLI Q&A matrix. No alternate chat transport. */
import { registerNativeQaMatrix } from './qa-native-provider-matrix.js';
registerNativeQaMatrix('vibe',import.meta.url);

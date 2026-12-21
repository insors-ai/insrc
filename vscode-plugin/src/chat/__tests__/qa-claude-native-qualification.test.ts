/** Actual authenticated Claude matrix; default sweeps require explicit native opt-in. */
import { registerNativeQaMatrix } from './qa-native-provider-matrix.js';
registerNativeQaMatrix('claude',import.meta.url);

import { scratchCompileEngine } from './scratch-compile-engine.js';
import { SCRATCH_COMPILE_CHANNEL } from './scratch-compile-protocol.js';
import { scratchValidationEngine } from './scratch-validation-engine.js';
import { createScratchBackgroundCodec, scratchIntentDigest, scratchCodecProof } from './scratch-markdown-codec.js';
const endpoint = globalThis as unknown as { postMessage(value: unknown): void; onmessage: ((event: MessageEvent) => void) | null };
let codec: ReturnType<typeof createScratchBackgroundCodec> | undefined;
const configured = () => codec ??= createScratchBackgroundCodec();
const compile = scratchCompileEngine(configured, value => endpoint.postMessage(value));
const receive = scratchValidationEngine(configured, value => endpoint.postMessage(value), document => scratchIntentDigest(document, document.type.schema), scratchCodecProof);
let mode: 'compile' | 'validate' | undefined;
endpoint.onmessage = event => {
  const next = event.data?.channel === SCRATCH_COMPILE_CHANNEL ? 'compile' : 'validate';
  if (mode && mode !== next) throw new Error('A codec worker cannot mix compiler and proof modes.');
  mode = next;
  void (next === 'compile' ? compile(event.data) : receive(event.data)).catch(() => { throw new Error('Background configured codec failed.'); });
};

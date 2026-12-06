/** Private compiler lifetime. One active immutable job plus one latest desired
 * job; changed-step mirroring never schedules a compilation by itself. */
import { ScratchPendingJournal, parseScratchJournalHeader, parseScratchJournalFrame, parseScratchJournalCheckpoint, sameScratchJournalIdentity, SCRATCH_JOURNAL_BYTES, type ScratchJournalHeader, type ScratchJournalFrame, type ScratchJournalCheckpoint } from './scratch-pending-journal.js';
import { SCRATCH_COMPILE_CHANNEL, SCRATCH_RECOVERY_COPY_BYTES, scratchCompileMessageFits, sameScratchCompileCheckpoint, type ScratchCompileResult, type ScratchRecoveryCopy, type ScratchCompilePurpose } from './scratch-compile-protocol.js';
import { SCRATCH_CODEC_VERSION, type ScratchValidationPort } from './scratch-validation-client.js';
import { SCRATCH_NOTE_BYTES, scratchUtf8Bytes } from './scratch-editor-protocol.js';

interface Control { readonly type: 'begun' | 'mirrored'; readonly purpose?: ScratchCompilePurpose | undefined; readonly epoch: string; readonly sequence: number; readonly bytes: number; readonly timer: ReturnType<typeof setTimeout>; resolve(): void; reject(error: Error): void }
interface Job {
  readonly id: number; readonly revision: number; readonly header: ScratchJournalHeader; readonly checkpoint: ScratchJournalCheckpoint;
  readonly kind: 'compile' | 'recover'; readonly format?: ScratchRecoveryCopy['format'];
  readonly preferredMarkdown?:string|undefined;
  readonly resolve: (value: ScratchCompileResult | ScratchRecoveryCopy) => void; readonly reject: (error: Error) => void;
  settled: boolean; completing: boolean; readonly parts: string[]; bytes: number; timer?: ReturnType<typeof setTimeout>;
}
const digest = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const keys = (m: Record<string, unknown>, fields: readonly string[]): boolean => Object.keys(m).length === fields.length && fields.every(field => Object.hasOwn(m,field));
const common = ['channel','workerEpoch','requestId','type'];
const superseded = (): Error => new Error('Compilation superseded by newer typing.');
async function hash(text: string): Promise<string> { const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)); return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join(''); }
export class ScratchCompileClient {
  private readonly workerEpoch = crypto.randomUUID();
  private sequence = 0;
  private revision = 0;
  private header: ScratchJournalHeader | undefined;
  private latest = 0;
  private opening = false;
  private closed: Error | undefined;
  private fingerprint: string | undefined;
  private recoveryFingerprints: readonly string[] = [];
  private purpose: ScratchCompilePurpose | undefined;
  private active: Job | undefined;
  private queued: Job | undefined;
  private readonly controls = new Map<number,Control>();
  private controlBytes = 0;
  private unlisten: () => void = () => {};
  private startupTimer: ReturnType<typeof setTimeout>;
  private readyResolve!: (fingerprint: string) => void;
  private readyReject!: (error: Error) => void;
  readonly ready: Promise<string>;
  constructor(private readonly port: ScratchValidationPort, private readonly timeoutMs = 15_000) {
    this.ready = new Promise((resolve,reject)=>{this.readyResolve=resolve;this.readyReject=reject;}); void this.ready.catch(()=>{});
    this.startupTimer = setTimeout(()=>this.stop(new Error('Configured compiler startup timed out; journal retained.')),timeoutMs);
    try {
      this.unlisten=port.listen(value=>{void this.receive(value).catch(error=>this.stop(error));},()=>this.stop(new Error('Configured compiler worker failed; journal retained.')));
      if(this.closed){this.unlisten();throw this.closed;}
      this.post(0,'init',{codecVersion:SCRATCH_CODEC_VERSION});
    }catch(error){this.stop(error);throw error;}
  }
  get available(): boolean { return !this.closed && !!this.fingerprint; }
  get throughSeq(): number { return this.latest; }
  private nextId(): number { if (!Number.isSafeInteger(++this.sequence)) throw this.stop(new Error('Compiler request sequence exhausted')); return this.sequence; }
  private post(requestId: number,type: string,value:Record<string,unknown>): void {
    if (this.closed) throw this.closed;
    const message={channel:SCRATCH_COMPILE_CHANNEL,workerEpoch:this.workerEpoch,requestId,type,...value};
    if (!scratchCompileMessageFits(message)) throw new Error('Compiler request exceeds its bound; journal retained.');
    try { this.port.post(message); } catch(error) { throw this.stop(error); }
  }
  private control(type:'begin'|'mirror',payload:Record<string,unknown>,epoch:string,sequence:number,purpose?:ScratchCompilePurpose):Promise<void>{
    if(this.closed)return Promise.reject(this.closed);
    let id:number,bytes:number;
    try{id=this.nextId();bytes=scratchUtf8Bytes(JSON.stringify(payload));}catch(error){return Promise.reject(this.stop(error));}
    if(this.controlBytes+bytes>2*SCRATCH_JOURNAL_BYTES)return Promise.reject(this.stop(new Error('Compiler mirror backlog exceeds its bound; journal retained.')));
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>this.stop(new Error('Compiler mirror timed out; journal retained.')),this.timeoutMs);
      this.controls.set(id,{type:type==='begin'?'begun':'mirrored',purpose,epoch,sequence,bytes,timer,resolve,reject});this.controlBytes+=bytes;
      try{this.post(id,type,payload);}catch(error){this.stop(error);}
    });
  }
  async begin(value:ScratchJournalHeader,options?:{recoveryOnly:true}):Promise<void>{
    if(this.closed)throw this.closed;
    if(this.active||this.queued||this.opening||this.controls.size)throw new Error('Compiler epoch has unfinished work');
    const header=parseScratchJournalHeader(value);if(!header)throw new Error('Invalid compiler epoch');
    if(options!==undefined&&(!options||typeof options!=='object'||Array.isArray(options)||!keys(options,['recoveryOnly'])||options.recoveryOnly!==true))throw new Error('Invalid compiler purpose');
    const purpose:ScratchCompilePurpose=options?'recovery':'editing';
    if(this.header?.epoch===header.epoch&&this.purpose!==purpose)throw new Error('Compiler purpose is immutable within an epoch');
    this.opening=true;
    try{
      const fingerprint=await this.ready;if(this.closed)throw this.closed;
      if(header.codecFingerprint!==fingerprint&&!(purpose==='recovery'&&this.recoveryFingerprints.includes(header.codecFingerprint)))throw new Error('Configured compiler fingerprint mismatch');
      await this.control('begin',{header,purpose},header.epoch,header.startSeq,purpose);
      this.header=header;this.purpose=purpose;this.latest=header.startSeq;this.revision++;
    }finally{this.opening=false;}
  }
  mirror(value:ScratchJournalFrame):Promise<void>{
    const frame=parseScratchJournalFrame(value),header=this.header;
    if(this.closed||!header||this.opening||!frame||!sameScratchJournalIdentity(header,frame)||frame.fromSeq>this.latest)return Promise.reject(this.closed??new Error('Mirror frame is not part of the current compiler epoch'));
    if(frame.toSeq>this.latest){this.latest=frame.toSeq;this.revision++;this.supersede();}
    return this.control('mirror',{frame},frame.epoch,frame.toSeq);
  }
  private supersede():void{
    const queued=this.queued;this.queued=undefined;if(queued)this.reject(queued,superseded());
    if(this.active){this.reject(this.active,superseded());this.active.parts.length=0;this.active.bytes=0;}
  }
  compile(checkpoint:ScratchJournalCheckpoint,preferredMarkdown?:string):Promise<ScratchCompileResult>{return this.job('compile',checkpoint,undefined,preferredMarkdown) as Promise<ScratchCompileResult>;}
  recover(checkpoint:ScratchJournalCheckpoint,format:ScratchRecoveryCopy['format']='markdown'):Promise<ScratchRecoveryCopy>{return this.job('recover',checkpoint,format) as Promise<ScratchRecoveryCopy>;}
  private job(kind:Job['kind'],value:ScratchJournalCheckpoint,format?:ScratchRecoveryCopy['format'],preferredMarkdown?:string):Promise<ScratchCompileResult|ScratchRecoveryCopy>{
    if(this.purpose==='recovery'&&kind==='compile')return Promise.reject(new Error('Recovery-only compiler cannot compile live candidates'));
    const checkpoint=parseScratchJournalCheckpoint(value),header=this.header;
    if(this.closed||!header||this.opening||!checkpoint||!sameScratchJournalIdentity(header,checkpoint)||checkpoint.draftSeq!==this.latest||format!==undefined&&!['markdown','plain-text'].includes(format))return Promise.reject(this.closed??new Error('Compiler candidate is not current'));
    if(preferredMarkdown!==undefined&&(typeof preferredMarkdown!=='string'||scratchUtf8Bytes(preferredMarkdown)>SCRATCH_NOTE_BYTES))return Promise.reject(new Error('Explicit Markdown exceeds its bound'));
    return new Promise((resolve,reject)=>{
      if(this.queued)this.reject(this.queued,superseded());
      this.queued={id:this.nextId(),revision:this.revision,header,checkpoint,kind,...(format?{format}:{}),...(preferredMarkdown!==undefined?{preferredMarkdown}:{}),resolve,reject,settled:false,completing:false,parts:[],bytes:0};this.pump();
    });
  }
  private pump():void{
    if(this.closed||this.active||!this.queued||this.opening)return;
    const job=this.queued;this.queued=undefined;this.active=job;
    job.timer=setTimeout(()=>this.stop(new Error('Configured compilation timed out; journal retained.')),this.timeoutMs);
    try{this.post(job.id,job.kind,{checkpoint:job.checkpoint,...(job.format?{format:job.format}:{}),...(job.preferredMarkdown!==undefined?{preferredMarkdown:job.preferredMarkdown}:{})});}catch(error){this.stop(error);}
  }
  private current(job:Job):boolean{return !this.closed&&!job.settled&&job.header===this.header&&job.revision===this.revision&&job.checkpoint.draftSeq===this.latest;}
  private reject(job:Job,error:Error):void{if(!job.settled){job.settled=true;job.reject(error);}}
  private finish(job:Job,value?:ScratchCompileResult|ScratchRecoveryCopy):void{
    clearTimeout(job.timer);job.parts.length=0;
    if(this.active===job)this.active=undefined;
    if(value&&this.current(job)){job.settled=true;job.resolve(value);}else this.reject(job,superseded());
    this.pump();
  }
  private async receive(value:unknown):Promise<void>{
    if(this.closed||!value||typeof value!=='object'||Array.isArray(value))return;
    const m=value as Record<string,unknown>;
    if(m.channel!==SCRATCH_COMPILE_CHANNEL||m.workerEpoch!==this.workerEpoch)return;
    if(m.requestId===0&&m.type==='ready'){
      if(!keys(m,[...common,'codecVersion','fingerprint','recoveryFingerprints'])||m.codecVersion!==SCRATCH_CODEC_VERSION||!digest(m.fingerprint)||this.fingerprint||
        !Array.isArray(m.recoveryFingerprints)||m.recoveryFingerprints.length>1||Object.keys(m.recoveryFingerprints).length!==m.recoveryFingerprints.length||
        m.recoveryFingerprints.length===1&&(!Object.hasOwn(m.recoveryFingerprints,0)||!digest(m.recoveryFingerprints[0])||m.recoveryFingerprints[0]===m.fingerprint))throw new Error('Invalid configured compiler readiness');
      clearTimeout(this.startupTimer);this.fingerprint=m.fingerprint;this.recoveryFingerprints=[...m.recoveryFingerprints];this.readyResolve(m.fingerprint);return;
    }
    if(!Number.isSafeInteger(m.requestId)||Number(m.requestId)<1)return;
    const control=this.controls.get(Number(m.requestId));
    if(m.type==='failure'){
      if(!keys(m,[...common,'reason'])||typeof m.reason!=='string'||!m.reason.length||m.reason.length>1024)throw new Error('Invalid compiler failure response');
      if(control||this.active?.id===m.requestId)this.stop(new Error(m.reason));return;
    }
    if(control){
      if(m.type!==control.type||!keys(m,[...common,'epoch','throughSeq',...(control.type==='begun'?['purpose']:[])])||m.epoch!==control.epoch||!Number.isSafeInteger(m.throughSeq)||Number(m.throughSeq)<control.sequence||m.type==='begun'&&(m.throughSeq!==control.sequence||m.purpose!==control.purpose)||m.type==='mirrored'&&Number(m.throughSeq)>this.latest)throw new Error('Compiler mirror acknowledgement mismatch');
      clearTimeout(control.timer);this.controls.delete(Number(m.requestId));this.controlBytes-=control.bytes;control.resolve();return;
    }
    const job=this.active;if(!job||job.id!==m.requestId)return;
    // Reject stale publication before traversing a full returned Markdown string.
    if(!this.current(job)){if(['compiled','recovered','superseded'].includes(String(m.type)))this.finish(job);return;}
    if(m.type==='superseded'){if(!keys(m,common))throw new Error('Invalid superseded reply');this.finish(job);return;}
    if(!scratchCompileMessageFits(m))throw new Error('Compiler reply exceeds its bound');
    if(m.type==='compiled'&&job.kind==='compile'){
      if(!keys(m,[...common,'result'])||!m.result||typeof m.result!=='object'||Array.isArray(m.result))throw new Error('Invalid compiled candidate');
      const result=m.result as Record<string,unknown>,checkpoint=parseScratchJournalCheckpoint(result.checkpoint);
      if(!checkpoint||!sameScratchCompileCheckpoint(checkpoint,job.checkpoint))throw new Error('Compiled candidate identity mismatch');
      if(result.allowed===false&&keys(result,['allowed','checkpoint','reason'])&&typeof result.reason==='string'&&result.reason.length>0&&result.reason.length<=1024){this.finish(job,{allowed:false,checkpoint,reason:result.reason});return;}
      if(result.allowed!==true||!keys(result,['allowed','checkpoint','markdown','expectedIntent'])||typeof result.markdown!=='string'||scratchUtf8Bytes(result.markdown)>SCRATCH_NOTE_BYTES||!digest(result.expectedIntent))throw new Error('Invalid compiled Markdown or intent');
      this.finish(job,{allowed:true,checkpoint,markdown:result.markdown,expectedIntent:result.expectedIntent});return;
    }
    if(job.completing)throw new Error('Recovery data arrived after completion');
    const checkpoint=parseScratchJournalCheckpoint(m.checkpoint);
    if(job.kind!=='recover'||!checkpoint||!sameScratchCompileCheckpoint(checkpoint,job.checkpoint))throw new Error('Recovery reply identity mismatch');
    if(m.type==='recovery-part'){
      if(!keys(m,[...common,'checkpoint','ordinal','text'])||m.ordinal!==job.parts.length||typeof m.text!=='string')throw new Error('Invalid recovery part');
      const bytes=scratchUtf8Bytes(m.text);if(bytes>160_000||job.bytes+bytes>SCRATCH_RECOVERY_COPY_BYTES)throw new Error('Recovery copy exceeds its bound');
      job.bytes+=bytes;job.parts.push(m.text);return;
    }
    if(m.type!=='recovered'||!keys(m,[...common,'checkpoint','format','chunks','bytes','checksum'])||m.format!==job.format||m.chunks!==job.parts.length||m.bytes!==job.bytes||!digest(m.checksum))throw new Error('Invalid recovery completion');
    job.completing=true;const text=job.parts.join('');if(await hash(text)!==m.checksum)throw new Error('Recovery copy checksum mismatch');
    if(this.active!==job||!this.current(job)){this.finish(job);return;}
    this.finish(job,{checkpoint,format:job.format!,text});
  }
  private stop(reason:unknown):Error{
    if(this.closed)return this.closed;
    const error=reason instanceof Error?reason:new Error('Configured compiler failed; journal retained.');this.closed=error;clearTimeout(this.startupTimer);this.readyReject(error);
    for(const control of this.controls.values()){clearTimeout(control.timer);control.reject(error);}this.controls.clear();this.controlBytes=0;
    if(this.active){clearTimeout(this.active.timer);this.reject(this.active,error);this.active.parts.length=0;}if(this.queued)this.reject(this.queued,error);this.active=undefined;this.queued=undefined;
    try{this.unlisten();}catch{/* pending promises are already rejected; ownership stays terminal */}finally{try{this.port.terminate();}catch{/* ownership remains terminal even if transport cleanup fails */}}return error;
  }
  dispose():void{this.stop(new Error('Configured compiler disposed; durable journal retained.'));}
}
/** The source must be the trusted packaged validator bundle, never note bytes,
 * dynamic URLs or a file path supplied by a note. No automatic worker restart. */
export function createScratchBrowserCompiler(trustedBundle:string):ScratchCompileClient{
  const url=URL.createObjectURL(new Blob([trustedBundle],{type:'text/javascript'}));let worker:Worker|undefined,closed=false;
  try{
    worker=new Worker(url);const owned=worker;
    return new ScratchCompileClient({post:value=>owned.postMessage(value),listen:(message,error)=>{
      const receive=(event:MessageEvent)=>message(event.data),failed=()=>error();owned.addEventListener('message',receive);owned.addEventListener('error',failed);owned.addEventListener('messageerror',failed);
      return()=>{owned.removeEventListener('message',receive);owned.removeEventListener('error',failed);owned.removeEventListener('messageerror',failed);};
    },terminate:()=>{if(closed)return;closed=true;try{owned.terminate();}finally{URL.revokeObjectURL(url);}}});
  }catch(error){try{worker?.terminate();}finally{URL.revokeObjectURL(url);}throw error;}
}

/** Explicit replay of a reopened recovery store's acknowledged prefix. This
 * runs in a fresh owned compiler; the caller supplies discovered durable
 * records, never the current editor's unreceived tail. No source is applied. */
export async function recoverScratchDurableJournal(client: ScratchCompileClient, record: {
  readonly header: ScratchJournalHeader; readonly frames: readonly ScratchJournalFrame[]; readonly durableThroughSeq: number;
}, format: ScratchRecoveryCopy['format'] = 'markdown'): Promise<ScratchRecoveryCopy> {
  const ledger = new ScratchPendingJournal(record.header);
  if (!Number.isSafeInteger(record.durableThroughSeq) || record.durableThroughSeq <= ledger.header.startSeq) throw new Error('Recovery has no acknowledged edit prefix');
  for (const frame of record.frames) {
    if (frame.toSeq > record.durableThroughSeq) throw new Error('Recovery record includes an unacknowledged tail');
    if (ledger.admit(frame) !== 'accepted') throw new Error('Recovery record contains duplicate frames');
  }
  if (ledger.throughSeq !== record.durableThroughSeq) throw new Error('Recovery durable prefix is incomplete');
  await client.begin(ledger.header,{recoveryOnly:true});
  for (const frame of record.frames) await client.mirror(frame);
  const { type: _type, markdown: _markdown, startSeq: _startSeq, ...identity } = ledger.header;
  return client.recover({ ...identity, type: 'journal-checkpoint', draftSeq: ledger.throughSeq,
    editId: `edit_${ledger.throughSeq}`, admissionVersion: ledger.header.baseVersion, admissionDigest: ledger.header.baseDigest }, format);
}

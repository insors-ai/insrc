/** Explicit recovery-copy transport only. No source/apply authority. Whole
 * records/copies are assembled only on request, never on the typing path. */
export const SCRATCH_RECOVERY_TRANSFER_BYTES = 9 * 1_048_576;
const PART_BYTES = 160_000;
export type ScratchRecoveryPacket = {
  readonly paneSessionId: string; readonly requestId: string;
} & ({readonly type:'journal-recovery-input'}|{readonly type:'journal-recovery-output'}) & (
  | { readonly action: 'begin'; readonly bytes: number; readonly checksum: string; readonly format: 'markdown' | 'plain-text' }
  | { readonly action: 'part'; readonly ordinal: number; readonly text: string }
  | { readonly action: 'end'; readonly chunks: number }
  | { readonly action: 'error'; readonly message: string }
);
const bytes=(text:string)=>new TextEncoder().encode(text).length;
export async function scratchRecoveryChecksum(text:string):Promise<string>{
  const value=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(value),b=>b.toString(16).padStart(2,'0')).join('');
}
export function parseScratchRecoveryPacket(value:unknown):ScratchRecoveryPacket|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const m=value as Record<string,unknown>,token=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
  const keys=(names:string[])=>Object.keys(m).length===names.length+4&&['type','paneSessionId','requestId','action',...names].every(k=>Object.hasOwn(m,k));
  if(!['journal-recovery-input','journal-recovery-output'].includes(String(m.type))||!token(m.paneSessionId)||!token(m.requestId))return;
  const count=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;
  const valid=m.action==='begin'?keys(['bytes','checksum','format'])&&count(m.bytes)&&Number(m.bytes)<=SCRATCH_RECOVERY_TRANSFER_BYTES&&typeof m.checksum==='string'&&/^[a-f0-9]{64}$/.test(m.checksum)&&['markdown','plain-text'].includes(String(m.format))
    :m.action==='part'?keys(['ordinal','text'])&&count(m.ordinal)&&typeof m.text==='string'&&m.text.length>0&&m.text.length<=PART_BYTES&&bytes(m.text)<=PART_BYTES
    :m.action==='end'?keys(['chunks'])&&count(m.chunks)
    :m.action==='error'?keys(['message'])&&typeof m.message==='string'&&m.message.length>0&&m.message.length<=1024:false;
  return valid?m as unknown as ScratchRecoveryPacket:undefined;
}
export async function scratchRecoveryPackets(type:ScratchRecoveryPacket['type'],paneSessionId:string,requestId:string,text:string,format:'markdown'|'plain-text'):Promise<ScratchRecoveryPacket[]>{
  const encoded=new TextEncoder().encode(text);if(encoded.length>SCRATCH_RECOVERY_TRANSFER_BYTES)throw new Error('Recovery copy exceeds its transport bound; original records retained.');
  const packets:ScratchRecoveryPacket[]=[{type,paneSessionId,requestId,action:'begin',bytes:encoded.length,checksum:await scratchRecoveryChecksum(text),format}];
  let ordinal=0;const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  for(let start=0;start<encoded.length;){let end=Math.min(start+PART_BYTES,encoded.length);while(end<encoded.length&&(encoded[end]!&0xc0)===0x80)end--;packets.push({type,paneSessionId,requestId,action:'part',ordinal:ordinal++,text:decoder.decode(encoded.subarray(start,end))});start=end;}
  packets.push({type,paneSessionId,requestId,action:'end',chunks:ordinal});return packets;
}
export class ScratchRecoveryAssembly {
  private header:Extract<ScratchRecoveryPacket,{action:'begin'}>|undefined;
  private readonly parts:string[]=[];
  private size=0;
  private ended=false;
  constructor(readonly type:ScratchRecoveryPacket['type'],readonly paneSessionId:string,readonly requestId:string){}
  async receive(value:unknown):Promise<{text:string;format:'markdown'|'plain-text'}|undefined>{
    try{
    const m=parseScratchRecoveryPacket(value);
    if(!m||m.type!==this.type||m.paneSessionId!==this.paneSessionId||m.requestId!==this.requestId||this.ended)throw new Error('Invalid or stale recovery transport');
    if(m.action==='error'){this.ended=true;throw new Error(m.message);}
    if(m.action==='begin'){if(this.header)throw new Error('Duplicate recovery header');this.header=m;return;}
    if(!this.header)throw new Error('Recovery header is missing');
    if(m.action==='part'){if(m.ordinal!==this.parts.length)throw new Error('Recovery copy has a sequence gap');this.size+=bytes(m.text);if(this.size>this.header.bytes)throw new Error('Recovery copy exceeds its declared size');this.parts.push(m.text);return;}
    this.ended=true;
    if(m.chunks!==this.parts.length||this.size!==this.header.bytes)throw new Error('Recovery copy is incomplete');
    const text=this.parts.join('');this.parts.length=0;
    if(await scratchRecoveryChecksum(text)!==this.header.checksum)throw new Error('Recovery copy checksum mismatch');
    return{text,format:this.header.format};
    }catch(error){this.ended=true;this.parts.length=0;throw error;}
  }
}

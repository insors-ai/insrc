/** Lazy positions over one classified baseline. Retained maps contain changed
 * ranges only, never historical Docs or a cloned label table per input. */
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import type { Transaction } from '@milkdown/kit/prose/state';
import { StepMap, ReplaceStep, ReplaceAroundStep, AddMarkStep, RemoveMarkStep, AttrStep } from '@milkdown/kit/prose/transform';
import { scratchHeadingIdsOnly } from './scratch-presentation-transaction.js';
import { SCRATCH_JOURNAL_BYTES } from './scratch-pending-journal.js';
import type { ScratchDatedShape } from './scratch-dated-model.js';
type Classified=Exclude<ScratchDatedShape,{kind:'invalid'}>;
export interface ScratchDatedMapSnapshot {
  readonly document:ProseNode;
  readonly baseline:Classified;
  readonly prefix:number;
  readonly byteLength:number;
  map(position:number,assoc?:number):number;
  inverse(position:number,assoc?:number):number;
}
export interface ScratchDatedMappedChange {
  readonly before:ProseNode;readonly snapshot:ScratchDatedMapSnapshot;readonly maps:readonly StepMap[];
}
const trusted=new WeakSet<ScratchDatedMapSnapshot>();
export const trustedScratchDatedMap=(value:ScratchDatedMapSnapshot):boolean=>trusted.has(value);
interface Body {readonly from:number;readonly to:number}
export class ScratchDatedMap {
  private readonly maps:StepMap[]=[];
  private document:ProseNode;
  private bytes=0;
  private lastBody=-1;
  private cachedBody:{prefix:number;index:number;from:number;to:number}|undefined;
  private constructor(readonly baseline:Classified,private readonly bodies:readonly Body[]){this.document=baseline.document;}
  static *scan(shape:Classified):Generator<void,ScratchDatedMap,void>{
    const bodies:Body[]=[];
    const add=(body:Body)=>{if(!Number.isSafeInteger(body.from)||!Number.isSafeInteger(body.to)||body.from<0||body.to<body.from||body.to>shape.document.content.size||body.from<(bodies.at(-1)?.to??0))throw new Error('Invalid classified dated body range');bodies.push(Object.freeze(body));};
    if(shape.kind==='dated')for(const day of shape.days)for(const entry of day.entries){add({from:entry.headerTo,to:entry.to});yield;}
    if(shape.undated){add({from:shape.undated.headerTo,to:shape.undated.to});yield;}
    return new ScratchDatedMap(shape,Object.freeze(bodies));
  }
  snapshot():ScratchDatedMapSnapshot{
    const prefix=this.maps.length,maps=this.maps;
    const snapshot:ScratchDatedMapSnapshot=Object.freeze({document:this.document,baseline:this.baseline,prefix,byteLength:this.bytes,
      map:(position:number,assoc=1)=>{for(let i=0;i<prefix;i++)position=maps[i]!.map(position,assoc);return position;},
      inverse:(position:number,assoc=1)=>{for(let i=prefix-1;i>=0;i--)position=maps[i]!.invert().map(position,assoc);return position;}});
    trusted.add(snapshot);return snapshot;
  }
  /** Metadata is untouched only when every changed range stays inside
   * one classified body and inserted structure contains no headings. Source
   * guards remain independent; unsupported operations use explicit rebuild. */
  append(tr:Transaction):ScratchDatedMappedChange|undefined{
    if(tr.before!==this.document||!tr.docChanged)return;
    const incoming:StepMap[]=[],presentation=scratchHeadingIdsOnly(tr),oldPrefix=this.maps.length;
    let charged=0,last=this.lastBody;
    const point=(position:number,assoc=1)=>{for(const map of this.maps)position=map.map(position,assoc);for(const map of incoming)position=map.map(position,assoc);return position;};
    const inverse=(position:number)=>{for(let i=incoming.length-1;i>=0;i--)position=incoming[i]!.invert().map(position);for(let i=oldPrefix-1;i>=0;i--)position=this.maps[i]!.invert().map(position);return position;};
    const contains=(index:number,from:number,to:number):boolean=>{
      const body=this.bodies[index];if(!body)return false;
      let start:number,end:number;
      const cached=this.cachedBody;
      if(cached?.index===index&&cached.prefix===oldPrefix){start=cached.from;end=cached.to;for(const map of incoming){start=map.map(start,-1);end=map.map(end);}}
      else{start=point(body.from,-1);end=point(body.to);}
      return from>=start&&to<=end;
    };
    for(const [stepIndex,step] of tr.steps.entries()){
      if(!presentation){
        const ranges:{from:number;to:number}[]=[];
        step.getMap().forEach((from,to)=>ranges.push({from,to}));
        // The preserved gap can contain metadata even when both replacement
        // endpoints lie in bodies. Structural wrapping must stay in ONE body.
        if(step instanceof ReplaceAroundStep){ranges.length=0;ranges.push({from:step.from,to:step.to});}
        if(step instanceof AddMarkStep||step instanceof RemoveMarkStep)ranges.push({from:step.from,to:step.to});
        else if(step instanceof AttrStep)ranges.push({from:step.pos,to:step.pos+1});
        else if(!(step instanceof ReplaceStep)&&!(step instanceof ReplaceAroundStep))return;
        if(!ranges.length)return;
        // Literal headings inside a body can become (even malformed) metadata
        // through text, marks or attributes. Endpoint ancestry is local PM
        // resolution, not a heading-table scan. Mark ranges spanning multiple
        // textblocks are conservatively classified by the yielded fallback.
        const document=tr.docs[stepIndex]!;
        for(const range of ranges){
          const from=document.resolve(range.from),to=document.resolve(range.to);
          const inHeading=(position:typeof from)=>{for(let depth=position.depth;depth>0;depth--)if(position.node(depth).type.name==='heading')return true;return false;};
          if(inHeading(from)||inHeading(to))return;
          if((step instanceof AddMarkStep||step instanceof RemoveMarkStep)&&!from.sameParent(to))return;
          if(step instanceof AttrStep&&from.nodeAfter?.type.name==='heading')return;
        }
        if(step instanceof ReplaceStep||step instanceof ReplaceAroundStep){
          let heading=false;step.slice.content.descendants(node=>{if(node.type.name==='heading')heading=true;return !heading;});if(heading)return;
          // Lifting a wrapper can promote a literal nested heading to root
          // metadata. Inspect only the structurally preserved gap, never the
          // baseline header table or ordinary inline typing transactions.
          if(step instanceof ReplaceAroundStep){document.nodesBetween(step.gapFrom,step.gapTo,node=>{if(node.type.name==='heading')heading=true;return !heading;});if(heading)return;}
        }
        for(const range of ranges){
          if(!contains(last,range.from,range.to)){
            const at=inverse(range.from);let low=0,high=this.bodies.length;
            while(low<high){const mid=(low+high)>>>1;if(this.bodies[mid]!.to<at)low=mid+1;else high=mid;}
            if(!contains(low,range.from,range.to))return;last=low;
          }
        }
      }
      const ranges:number[]=[];step.getMap().forEach((from,to,nextFrom,nextTo)=>{ranges.push(from,to-from,nextTo-nextFrom);});
      charged+=JSON.stringify(ranges).length+16;
      if(this.bytes+charged>SCRATCH_JOURNAL_BYTES)return;
      incoming.push(Object.freeze(new StepMap(Object.freeze(ranges))));
    }
    for(const map of incoming)this.maps.push(map);this.bytes+=charged;this.document=tr.doc;this.lastBody=last;
    const body=this.bodies[last];if(body){let from=body.from,to=body.to;const cached=this.cachedBody;
      if(cached?.index===last&&cached.prefix===oldPrefix){from=cached.from;to=cached.to;for(const map of incoming){from=map.map(from,-1);to=map.map(to);}}
      else for(const map of this.maps){from=map.map(from,-1);to=map.map(to);}
      this.cachedBody={prefix:this.maps.length,index:last,from,to};
    }
    return Object.freeze({before:tr.before,snapshot:this.snapshot(),maps:Object.freeze(incoming)});
  }
}
/** Enumerating days is explicit work (controls/query/rebuild), not an input
 * operation. Ordinary consumers can read kind/document/title/Undated lazily. */
export function mappedScratchDatedShape(snapshot:ScratchDatedMapSnapshot):Classified{
  if(!trusted.has(snapshot))throw new Error('Foreign dated mapping');
  const base=snapshot.baseline,point=(value:number)=>snapshot.map(value),headerEnd=(value:number)=>snapshot.map(value,-1);
  let days:Extract<Classified,{kind:'dated'}>['days']|undefined;
  const undated=base.undated?Object.freeze({...base.undated,from:point(base.undated.from),headerTo:headerEnd(base.undated.headerTo),to:point(base.undated.to)}):undefined;
  if(base.kind==='legacy')return Object.freeze({kind:'legacy',document:snapshot.document,titleTo:headerEnd(base.titleTo),undated:undated!});
  return Object.freeze({kind:'dated',document:snapshot.document,titleTo:headerEnd(base.titleTo),...(undated?{undated}:{}),get days(){
    return days??=Object.freeze(base.days.map(day=>Object.freeze({...day,from:point(day.from),headerTo:headerEnd(day.headerTo),to:point(day.to),entries:Object.freeze(day.entries.map(entry=>Object.freeze({...entry,from:point(entry.from),headerTo:headerEnd(entry.headerTo),to:point(entry.to)})))})));
  }});
}

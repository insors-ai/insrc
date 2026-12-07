/** Minimal structural DOM for source-factory unit tests; browser qualification is separate. */
export class QaTestNode {
  children: QaTestNode[] = []; parent?: QaTestNode; attrs: Record<string,string> = {};
  textContent=''; className=''; id=''; type=''; name=''; value=''; checked=false; disabled=false; hidden=false; tabIndex=0;
  selectionStart=0; selectionEnd=0; scrollTop=0;
  listeners: Record<string,Array<(e:any)=>void>> = {};
  constructor(readonly tagName:string, readonly ownerDocument:QaTestDocument) {}
  appendChild(n:QaTestNode){n.parent=this;this.children.push(n);return n;}
  replaceChildren(...nodes:QaTestNode[]){this.children=[];nodes.forEach(n=>this.appendChild(n));}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
  setAttribute(k:string,v:string){this.attrs[k]=v;}
  getAttribute(k:string){return this.attrs[k];}
  addEventListener(k:string,f:(e:any)=>void){(this.listeners[k]??=[]).push(f);}
  focus(){let n:QaTestNode|undefined=this;while(n){if(n.hidden||n.disabled)return;n=n.parent;}this.ownerDocument.activeElement=this;}
  fire(k:string,e:any={}){for(const f of this.listeners[k]??[])f({preventDefault(){},...e});}
  click(){if(!this.disabled){if(this.type==='radio'){walk(this.ownerDocument.root).filter(n=>n.name===this.name).forEach(n=>n.checked=false);this.checked=true;}if(this.type==='checkbox')this.checked=!this.checked;this.fire('click');if(this.type==='radio'||this.type==='checkbox')this.fire('change');}}
}
export class QaTestDocument {
  root = new QaTestNode('ROOT',this); activeElement?:QaTestNode;
  createElement(tag:string){return new QaTestNode(tag.toUpperCase(),this);}
  createElementNS(_ns:string,tag:string){return this.createElement(tag);}
}
export function walk(n:QaTestNode):QaTestNode[]{return [n,...n.children.flatMap(walk)];}
export function text(n:QaTestNode):string{return n.textContent+n.children.map(text).join('');}

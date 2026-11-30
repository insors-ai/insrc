import {ScratchEditorPane} from '../../scratch-editor-webview.js';
import {scratchBrowserDigest} from './scratch-browser-digest.js';
void(async()=>{
 const NativeResize=ResizeObserver;
 const add=window.addEventListener.bind(window),remove=window.removeEventListener.bind(window);
 let release!:()=>void,entered!:()=>void;
 const paused=new Promise<void>(resolve=>{release=resolve;}),started=new Promise<void>(resolve=>{entered=resolve;});
 const root=document.createElement('main');document.body.append(root);
 const pane=new ScratchEditorPane(root,{paneSessionId:'dispose_initialization',post:()=>{}});
 const layout=pane['findView']['layout'];let added=0,removed=0,observers=0,observed=0;
 window.addEventListener=((type:string,listener:any,options:any)=>{if(listener===layout)added++;add(type,listener,options);}) as typeof window.addEventListener;
 window.removeEventListener=((type:string,listener:any,options:any)=>{if(listener===layout)removed++;remove(type,listener,options);}) as typeof window.removeEventListener;
 globalThis.ResizeObserver=class extends NativeResize{private find:boolean;private targets=new Set<Element>();constructor(callback:ResizeObserverCallback){super(callback);this.find=callback===layout;if(this.find)observers++;}override observe(target:Element,options?:ResizeObserverOptions):void{if(this.find&&!this.targets.has(target)){this.targets.add(target);observed++;}super.observe(target,options);}override disconnect():void{if(this.find){observed-=this.targets.size;this.targets.clear();}super.disconnect();}override unobserve(target:Element):void{if(this.find&&this.targets.delete(target))observed--;super.unobserve(target);}};

 try{
  const markdown='Opening note\n';const inbound=pane.receive({type:'document-state',paneSessionId:'dispose_initialization',version:1,digest:await scratchBrowserDigest(markdown),markdown,locked:true});
  const editor=pane['crepe']!;const create=editor.create;editor.create=async()=>{entered();await paused;return create();};
  const bounded=async<T>(promise:Promise<T>,label:string):Promise<T>=>{let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([promise,new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(Error(label)),5000);})]);}finally{clearTimeout(timer);}};
  await bounded(started,'Instance editor creation barrier not reached');await bounded(pane['validator']!.ready,'Validator readiness');
  const disposing=pane.dispose();release();await bounded(disposing,'Disposal did not finish');await bounded(inbound,'Initial receive did not finish');
  window.dispatchEvent(new Event('scroll'));window.dispatchEvent(new Event('resize'));await new Promise(resolve=>setTimeout(resolve,30));
  const pre=document.createElement('pre');pre.id='scratch-result';pre.textContent=JSON.stringify({added,removed,observers,observed,empty:root.childNodes.length===0,findClosed:pane['find'].state.phase==='closed'&&pane['find'].state.query==='',registeredCM:pane['findView'].code['views'].size});document.body.append(pre);
 }finally{release();window.addEventListener=add;window.removeEventListener=remove;globalThis.ResizeObserver=NativeResize;await pane.dispose();root.remove();}
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});

/** Test-only observation: discover an owned execution context, then bind the
 * actual read to that unique context. Reopened panes acquire a fresh identity;
 * replacement between discovery and read fails rather than selecting a peer.
 * Neither operation brings a window forward or dispatches input. */
import type { nativeBrowserAction } from './scratch-native-cdp.js';
export function createNativeBrowserObserver(action:(selector:string,options:Parameters<typeof nativeBrowserAction>[2])=>Promise<any>) {
 return async(selector:string,expression='return {text:el.textContent,value:el.value,focused:document.activeElement===el};')=>{
  const discovered=await action(selector,{mode:'observe',expression:'return true;'});
  return (await action(selector,{mode:'observe',contextFence:discovered.contextFence,expression})).value;
 };
}

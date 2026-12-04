import { createScratchBrowserCompiler, recoverScratchDurableJournal } from '../../scratch-compile-client.js';
void (async () => {
  const trusted = JSON.parse(document.getElementById('scratch-validator-source')!.textContent!) as string;
  const records = JSON.parse(document.getElementById('durable-records')!.textContent!);
  const copies = [];
  for (const record of records) {
    const client = createScratchBrowserCompiler(trusted);
    try { await client.ready; copies.push(await recoverScratchDurableJournal(client, record)); }
    finally { client.dispose(); }
  }
  const pre = document.createElement('pre'); pre.id='scratch-result'; pre.textContent=JSON.stringify(copies); document.body.append(pre);
})().catch(error=>{const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error?.stack??error);document.body.append(pre);});

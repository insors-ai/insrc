/** Explicit finite operation matrix. Observed reach and cold verification, not
 * a promise about hardware power loss or an unobserved point inside SQLite C. */
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, lstatSync, openSync, readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import type { QaMigrationIoEvent, QaAtomicFileEvent } from '../qa-migration-files.js';
const points = (prefix: string, names: readonly string[]) => names.map(n => prefix + ':' + n);
const copied = ['created','partial','written','file-synced','directory-synced'];
const written = ['created','written','file-synced','directory-synced'];
const atomic = ['temp-created','temp-partial','temp-synced','linked','temp-unlinked','directory-synced'];
export const preservationPoints = [
  ...points('snapshot:directory',['created','directory-synced']),
  ...points('snapshot:backup',['before','written','file-synced','directory-synced']),
  ...points('snapshot:copy',copied),
  ...points('snapshot:manifest',written), ...points('snapshot:metadata',written),
  ...points('stage:directory',['created','directory-synced']), ...points('stage:generation',['before','created','directory-synced']), ...points('stage:copy',copied),
  ...points('stage:stage-queue',['before','created','cutover','guards-committed','item-recorded','import-committed','file-synced','directory-synced']),
  'guards:installed', ...points('aliases:copy',written), 'aliases:complete',
  ...points('publication:sync-retained',['file-synced','directory-synced']),
  ...points('publication:sync-stage',['file-synced','directory-synced']),
  ...points('publication:sync-source',['file-synced','directory-synced']),
  ...['journal.staged.json','journal.retired.json','journal.published.json','pointer'].flatMap(n => points('publication:'+n,atomic)),
  ...points('publication',['stage-synced','before-retirement','source-transaction-ready','source-committed','source-retired','journal-synced','pointer-published','before-destination-commit','destination-committed','destination-published']),
] as const;
export const digest = (b: string | Uint8Array) => createHash('sha256').update(b).digest('hex');
export function durable(path: string, value: unknown): void {
  const temporary=path+'.'+randomUUID()+'.writing',fd=openSync(temporary,'wx',0o600);
  try { writeFileSync(fd,JSON.stringify(value));fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(temporary,path);
  const directory = openSync(dirname(path), 'r'); try { fsyncSync(directory); } finally { closeSync(directory); }
}
export function fileInventory(root: string): { path: string; bytes: number; sha256: string }[] {
  const rows: {path:string;bytes:number;sha256:string}[] = [];
  const visit = (path:string) => { const s=lstatSync(path); if(s.isDirectory()) for(const n of readdirSync(path).sort()) visit(join(path,n));
    else { if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1) throw Error('Fixture custody is not independent'); const bytes=readFileSync(path); rows.push({path,bytes:bytes.length,sha256:digest(bytes)}); } };
  visit(root); return rows;
}
export function ioName(phase:string,event:QaMigrationIoEvent,source:string,destination:string):string {
  let operation:string=event.operation;
  if(phase==='snapshot'&&operation==='write')operation=basename(event.path)==='snapshot.json'?'metadata':'manifest';
  if(phase==='publication'&&operation==='sync')operation=event.path===source||event.path===source+'-wal'?'sync-source':event.path===destination||event.path===destination+'-wal'?'sync-stage':'sync-retained';
  return phase+':'+operation+':'+event.point;
}
export function atomicName(event:QaAtomicFileEvent):string {return 'publication:'+(event.path.endsWith('.active.json')?'pointer':basename(event.path))+':'+event.point;}
export interface MatrixSetup {
  readonly version:1; readonly point:string; readonly fault:'SIGKILL'|'EIO'|'ENOSPC'; readonly pid:number; readonly startedAt:number;
  readonly root:string; readonly input:{insrcHome:string;workspaceRoot:string;globalStorageRoot:string};
  readonly migrationId:string;readonly generationId:string;readonly source:string;readonly messages:string;
  readonly files:readonly {path:string;bytes:number;sha256:string}[];
}

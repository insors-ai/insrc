/** Regenerate unchanged structured definitions through current canonical renderers. */
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {resolveCompanionHeader} from '../../../../../src/workflow/artifacts/companion/header.js';
import {erDefinitionToPage} from '../../../../../src/workflow/artifacts/companion/er.js';
import {sequenceDefinitionToPage} from '../../../../../src/workflow/artifacts/companion/sequence.js';
import {uxDefinitionToPage} from '../../../../../src/workflow/artifacts/companion/ux.js';
import {renderCompanionPage,loadCompanionRuntime} from '../../../../../src/workflow/artifacts/companion/shell.js';
const a=JSON.parse(readFileSync('.insrc/artifacts/LLD-04c4bdff636fc8b9-s1.json','utf8'));
const doc=resolve('docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/LLD.md');
const header=await resolveCompanionHeader({repoPath:process.cwd(),source:{kind:'LLD-standalone',epicHash:a.meta.epicHash,storyId:a.meta.storyId,anchorCreatedAt:a.meta.epicCreatedAt,storyTitle:a.meta.storyTitle,summary:a.body.summary.prose},artifactId:'LLD-04c4bdff636fc8b9-s1',sourceMdPath:doc});
const pages=[erDefinitionToPage(a.body.erDefinition,'ER model'),uxDefinitionToPage(a.body.uxDefinition,'UX mock'),sequenceDefinitionToPage(a.body.sequenceDefinition,'Sequence diagram')];
for(let i=0;i<pages.length;i++)writeFileSync(a.body.companions[i].relPath,renderCompanionPage(header,pages[i],loadCompanionRuntime(pages[i].visual.kind)));
writeFileSync(new URL('expected-pages.json',import.meta.url),JSON.stringify(pages.map((p,i)=>({path:a.body.companions[i].relPath,visual:p.visual,labels:i===0?Object.keys(a.body.erDefinition.classes):i===2?a.body.sequenceDefinition.participants.map(x=>x.label??x.id):[]})),null,2)+'\n');

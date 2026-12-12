/** Regenerate only attached S004 companions from unchanged approved definitions. */
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentHash } from '../../../../../../src/workflow/artifact-core/lifecycle.ts';
import { erDefinitionToPage } from '../../../../../../src/workflow/artifacts/companion/er.ts';
import { sequenceDefinitionToPage } from '../../../../../../src/workflow/artifacts/companion/sequence.ts';
import { uxDefinitionToPage } from '../../../../../../src/workflow/artifacts/companion/ux.ts';
import { renderCompanionPage,loadCompanionRuntime } from '../../../../../../src/workflow/artifacts/companion/shell.ts';
const root=fileURLToPath(new URL('../../../../../../',import.meta.url)),a=JSON.parse(readFileSync(resolve(root,'.insrc/artifacts/LLD-dd79c32976299859-s4.json'),'utf8'));
assert.equal(contentHash(a.meta.envelope.description,{body:a.body,citations:a.citations}),a.meta.lifecycle.revision.contentHash);
assert.equal(a.meta.lifecycle.approval.revision,a.meta.lifecycle.revision.number);
const body=a.body,header=JSON.parse(readFileSync(new URL('companion-header.json',import.meta.url),'utf8'));
const pages=[erDefinitionToPage(body.erDefinition,'ER model'),uxDefinitionToPage(body.uxDefinition,'UX mock'),sequenceDefinitionToPage(body.sequenceDefinition,'Sequence diagram')];
for(let i=0;i<pages.length;i++)writeFileSync(resolve(root,body.companions[i].relPath),renderCompanionPage(header,pages[i],loadCompanionRuntime(pages[i].visual.kind)));

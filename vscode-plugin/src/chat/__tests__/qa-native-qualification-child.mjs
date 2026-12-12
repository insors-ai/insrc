// Owned Node stand-in speaking actual Codex JSON wire. Never native vendor evidence.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
let prompt = args.at(-1);
if (prompt === '-') { prompt = ''; process.stdin.setEncoding('utf8'); for await (const part of process.stdin) prompt += part; }
// Deliberate orphan: retain real group occupancy until the namespace reaps it.
spawn(process.execPath, ['-e','setTimeout(()=>{},120)'], {stdio:'ignore'}).unref();
writeFileSync('fixture-orphan-spawned','ready');
if (prompt.includes('HOLD_NATIVE_FIXTURE')) { setInterval(() => {}, 1000); }
else {
 const out = value => process.stdout.write(JSON.stringify(value) + '\n');
 const resume = args.indexOf('resume');
 const native = resume < 0 ? 'fixture-native-' + process.pid : args[resume + 1];
 out({ type: 'thread.started', thread_id: native });
 if (resume >= 0 && existsSync('fixture-fail-next-delivery')) { unlinkSync('fixture-fail-next-delivery'); out({ type: 'turn.failed', error: { message: 'Owned deliberate delivery failure' } }); process.exit(1); }
 const failure=prompt.match(/NATIVE_FAILURE_(AUTH|QUOTA|CAPABILITY|DONE_FALSE)/)?.[1];
 if (failure) { const message={AUTH:'Authentication required: login',QUOTA:'Quota limit exceeded',CAPABILITY:'Unsupported capability'}[failure]; if(message)out({type:'turn.failed',message});else out({type:'turn.completed',is_error:true});process.exit(1); }
 const envelope = prompt.match(/```insrc:qa\n([^]*?)\n```/);
 const text = prompt.includes('This is an isolated chat qualification.') && envelope ? envelope[0] : 'NATIVE_ACK';
 writeFileSync('fixture-last-input.sha256', createHash('sha256').update(prompt).digest('hex'));
 out({ type: 'item.completed', item: { id: 'reply-' + process.pid, type: 'agent_message', text } });
 out({ type: 'turn.completed' });
}

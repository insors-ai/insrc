# t1: pinned Vibe effect decoding

Fixtures: `vscode-plugin/src/chat/__tests__/fixtures/vibe-3.2.9-effects.jsonl`, four effect
lines recorded on 2026-12-31 from vibe 3.2.9 (`vibe -p … --output streaming --auto-approve`):

1. `file_system.bash` `sleep 2 && echo ok` (status completed)
2. `file_system.bash` `false` (status completed: vibe reports a non-zero exit as a finished tool)
3. `file_system.read_file` of `/nonexistent/insrc-probe.txt` (status failed)
4. `mcp_insrc.insrc_present` with documents `["PLAN-e054f68f3ee2741c-s1"]`

`vibe-3.2.9-effects.expected.jsonl` is the output of `vibeMapper.mapLine(line, 'T1', {})` for
each line, produced by `vscode-plugin/src/chat/cli-adapter.ts` as of commit 0d644c8ec, the
commit before t1's extraction (the file was copied out of that commit and run with tsx). The
test compares today's serialized output with those lines.

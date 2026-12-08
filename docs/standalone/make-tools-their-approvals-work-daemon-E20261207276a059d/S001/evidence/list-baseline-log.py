# Print, from a Claude Code session log, every command or file write between 06:44:24Z (the plan approval) and the
# first task file written, and the output of the baseline timing run. Nothing is retyped.
#   python3 -I list-baseline-log.py <session.jsonl>
import json, sys

calls = {}
for line in open(sys.argv[1]):
    record = json.loads(line)
    at = record.get('timestamp', '')
    content = (record.get('message') or {}).get('content')
    if not ('2026-12-07T06:44:24' <= at <= '2026-12-07T06:46:24') or not isinstance(content, list):
        continue
    for block in content:
        if block.get('type') == 'tool_use':
            given = block.get('input', {})
            calls[block['id']] = given.get('description', '')
            print(at, 'call  ', block['name'], '|', given.get('description') or given.get('file_path') or '')
        elif block.get('type') == 'tool_result' and 'before the change' in calls.get(block.get('tool_use_id'), ''):
            print(at, 'result', calls[block['tool_use_id']])
            for out in str(block.get('content')).splitlines():
                if out.strip():
                    print('    ' + out)

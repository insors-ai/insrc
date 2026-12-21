# t3 live smoke evidence (LLD-99660481453d1482-s1)

Captured 2026-12-12T11:35:08+05:30 on branch v2 at e19d443be, after installing insrc-vscode-0.5.24-99660481.vsix and reloading VS Code. All blocks below are raw command output.

## Lock files observed while the user's chat turn ran

Raw log of the watcher that printed each distinct ~/.insrc/chat-locks/*.lock content (polled every 0.3 s). The first line is the pre-existing legacy lock of an older Codex turn; the second is the new turn's lock, removed when the turn finished.

```
11:32:24 mx9xzsge-yx9jqr.lock {"sessionId":"mx9xzsge-yx9jqr","cliPid":null,"hostPid":28711,"startedAt":null,"token":"28711-mxjxx4qn-6-idyncd","output":null}
11:32:46 mxk09858-urwkjt.lock {"sessionId":"mxk09858-urwkjt","cliPid":null,"hostPid":1194410,"hostStartedAt":"1194410@linux:70778aaf-5db4-4c4c-b294-bf25dae5387a:5524911","startedAt":null,"token":"1194410-mxk0d6vd-2-0wld4p","output":null}
```

## Turn owned by the reloaded window

```
$ python3 (liveTurn of ~/.insrc/chat-sessions/mx9xzsge-yx9jqr.head.json)
{"ownerHostPid": 1194410, "ownerHostStartedAt": "1194410@linux:70778aaf-5db4-4c4c-b294-bf25dae5387a:5524911"}
```

## The extension host process

```
$ ps -o pid,lstart,args -p 1194410
    PID                  STARTED COMMAND
1194410 Sat Dec 12 11:28:44 2026 /usr/share/code/code --type=utility --utility-sub-type=node.mojom.NodeService --lang=en-US --service-sandbox-type=none --render
$ stat field 22 of /proc/1194410/stat
5524911
$ cat /proc/sys/kernel/random/boot_id
70778aaf-5db4-4c4c-b294-bf25dae5387a
$ unzip -p insrc-vscode-0.5.24-99660481.vsix extension/out/extension.js | grep -c darwin-utc
2
$ grep -c darwin-utc ~/.vscode/extensions/insors.insrc-vscode-0.5.24/out/extension.js
2
```

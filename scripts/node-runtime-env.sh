#!/bin/bash
# Copyright (c) Procix Software India. Licensed under the MIT License.
# Source into installed source-maintenance entrypoints. Bootstrap owns verification;
# selecting build tooling does not publish an activation binding.

# Private state is assigned only from our own authenticated entry owner. Never
# inherit a caller's claimed admission, process id, state path or toolchain.
INSRC_WSL_OWNER_PID= INSRC_WSL_OWNER_READ= INSRC_WSL_OWNER_WRITE=
INSRC_WSL_OWNER_ROOT= INSRC_WSL_OWNER_SHELL=
INSRC_ENTRY_STATE_ROOT="$HOME/.insrc" INSRC_ENTRY_ROLE=
INSRC_ENTRY_NODE= INSRC_ENTRY_NPM= INSRC_ENTRY_IDENTITY=

insrc_wsl_suspected() {
  local platform kernel proc_release proc_version result
  platform=$(/usr/bin/uname -s) || return 0
  [ "$platform" = Linux ] || return 1
  kernel=$(/usr/bin/uname -r) || return 0
  IFS= read -r proc_release < /proc/sys/kernel/osrelease || return 0
  IFS= read -r proc_version < /proc/version || return 0
  [ -n "$kernel" ] && [ -n "$proc_release" ] && [ -n "$proc_version" ] || return 0
  [ "${#kernel}" -le 4096 ] && [ "${#proc_release}" -le 4096 ] && [ "${#proc_version}" -le 4096 ] || return 0
  [ -z "${WSL_DISTRO_NAME:-}${WSL_INTEROP:-}" ] || return 0
  if printf '%s\n' "$kernel" "$proc_release" "$proc_version" | /usr/bin/grep -Eiq 'microsoft|\bwsl\b'; then return 0; else result=$?; fi
  [ "$result" -eq 1 ] && return 1
  return 0
}

insrc_wsl_field() { IFS= read -r -t 150 -d '' -u "$INSRC_WSL_OWNER_READ" "$1"; }
insrc_wsl_entry_drop_fds() {
  [ -n "$INSRC_WSL_OWNER_PID" ] || return 0
  eval 'exec {INSRC_WSL_OWNER_READ}<&- {INSRC_WSL_OWNER_WRITE}>&-'
  INSRC_WSL_OWNER_PID= INSRC_WSL_OWNER_READ= INSRC_WSL_OWNER_WRITE=
}
insrc_wsl_entry_finish() {
  local status="$1"
  [ "${BASHPID:-$$}" = "$INSRC_WSL_OWNER_SHELL" ] || return "$status"
  trap - EXIT
  if ! insrc_wsl_entry_close; then status=2; fi
  exit "$status"
}
insrc_wsl_entry_close() {
  [ -n "$INSRC_WSL_OWNER_PID" ] || return 0
  local reply='' pid="$INSRC_WSL_OWNER_PID" result=0
  printf 'close-v1\n' >&"$INSRC_WSL_OWNER_WRITE" || result=2
  if [ "$result" -eq 0 ]; then insrc_wsl_field reply && [ "$reply" = CLOSED ] || result=2; fi
  wait "$pid" || result=2
  insrc_wsl_entry_drop_fds
  return "$result"
}
insrc_wsl_entry_check() {
  [ -n "$INSRC_WSL_OWNER_PID" ] || { insrc_wsl_suspected && return 2; return 0; }
  local reply=''
  printf 'check-v1\n' >&"$INSRC_WSL_OWNER_WRITE" && insrc_wsl_field reply && [ "$reply" = OK ]
}
insrc_wsl_entry_open() {
  local root="$1" operation="$2" bootstrap encoded reply='' original_read original_write
  insrc_wsl_suspected || return 0
  if [ -n "$INSRC_WSL_OWNER_PID" ]; then [ "$root" = "$INSRC_WSL_OWNER_ROOT" ] && insrc_wsl_entry_check; return $?; fi
  # This literal is rendered in an authenticated packaged entry before its
  # fingerprints/grants are issued. Environment flags never supply this code.
  encoded=''
  [ -n "$encoded" ] || { printf '%s\n' 'WSL application entry is unqualified: authenticated enrolled owner missing; use the fixed S1 bootstrap for observation/enrollment.' >&2; return 2; }
  [ "${BASH_VERSINFO[0]}" -ge 4 ] || { printf '%s\n' 'WSL entry requires the qualified Linux Bash runtime.' >&2; return 2; }
  bootstrap=$(printf '%s' "$encoded" | /usr/bin/base64 -d) || return 2
  # Fixed syntax only; expansion is quoted data. Delay coproc parsing so native
  # macOS's Bash 3 retains its existing runtime behavior.
  eval 'coproc INSRC_WSL_ENTRY { /usr/bin/python3 -I -S -B -c "$bootstrap" "$root" "$operation"; }'
  INSRC_WSL_OWNER_PID="${INSRC_WSL_ENTRY_PID:-}"
  original_read="${INSRC_WSL_ENTRY[0]:-}" original_write="${INSRC_WSL_ENTRY[1]:-}"
  [ -n "$INSRC_WSL_OWNER_PID" ] && [ -n "$original_read" ] && [ -n "$original_write" ] || return 2
  # Bash closes its special coproc descriptors in pipeline subshells. Ordinary
  # owned duplicates retain the same private channel for synchronous helpers.
  eval 'exec {INSRC_WSL_OWNER_READ}<&"$original_read" {INSRC_WSL_OWNER_WRITE}>&"$original_write"'
  eval 'exec {original_read}<&- {original_write}>&-'
  INSRC_WSL_OWNER_SHELL="${BASHPID:-$$}"
  if ! { insrc_wsl_field reply && [ "$reply" = READY ] && insrc_wsl_field INSRC_ENTRY_STATE_ROOT && insrc_wsl_field INSRC_ENTRY_ROLE && insrc_wsl_field INSRC_ENTRY_NODE && insrc_wsl_field INSRC_ENTRY_NPM && insrc_wsl_field INSRC_ENTRY_IDENTITY; }; then
    wait "$INSRC_WSL_OWNER_PID" || :
    insrc_wsl_entry_drop_fds
    return 2
  fi
  INSRC_WSL_OWNER_ROOT="$root"
  trap 'insrc_wsl_entry_finish "$?"' EXIT
}

insrc_source_toolchain() {
  local tools="$1" state="$2" distribution canonical recorded
  unset NODE_OPTIONS NODE_PATH
  if insrc_wsl_suspected; then
    insrc_wsl_entry_open "$(cd "$tools/.." && pwd -P)" control || return 2
    [ "$state" = "$INSRC_ENTRY_STATE_ROOT" ] && insrc_wsl_entry_check || return 2
    NODE_BIN="$INSRC_ENTRY_NODE" NPM_CLI="$INSRC_ENTRY_NPM" TOOLCHAIN_ID="$INSRC_ENTRY_IDENTITY" SOURCE_RUNTIME_BOUND=0
    if [ -n "${INSRC_NODE_BIN:-}" ]; then
      canonical=$("$NODE_BIN" -e 'process.stdout.write(require("fs").realpathSync(process.argv[1]))' "$INSRC_NODE_BIN" 2>/dev/null) || return 2
      [ "$canonical" = "$NODE_BIN" ] || { printf '%s\n' 'External INSRC_NODE_BIN cannot replace the admitted WSL runtime.' >&2; return 2; }
    fi
    local root binding
    root=$(cd "$tools/.." && pwd -P)
    binding=$("$NODE_BIN" -e 'process.stdout.write(require("crypto").createHash("sha256").update(process.argv[1]).digest("hex"))' "$root") || return 2
    if [ -e "$state/source-runtimes/$binding.json" ] || [ -L "$state/source-runtimes/$binding.json" ]; then
      "$NODE_BIN" "$tools/node-runtime-store.mjs" binding "$state" "$root" "${NODE_BIN%/bin/node}" || return 2
      SOURCE_RUNTIME_BOUND=1
    fi
    export PYTHONDONTWRITEBYTECODE=1 npm_config_target="${TOOLCHAIN_ID%%:*}" npm_config_runtime=node
    export PATH="${NODE_BIN%/*}:${PATH:-/usr/bin:/bin}"
    return 0
  fi
  [ -f "$tools/provision-node-runtime.sh" ] || { printf '%s\n' 'Runtime bootstrap assets are missing; reinstall using the matching packaged installer.' >&2; return 2; }
  local args=("$state")
  [ -z "${3:-}" ] || args+=("$3")
  distribution=$(/bin/bash "$tools/provision-node-runtime.sh" "${args[@]}") || return 2
  NODE_BIN="$distribution/bin/node"
  NPM_CLI="$distribution/lib/node_modules/npm/bin/npm-cli.js"
  if [ -n "${INSRC_NODE_BIN:-}" ] && [ "${4:-}" != bootstrap ]; then
    canonical=$("$NODE_BIN" -e 'process.stdout.write(require("fs").realpathSync(process.argv[1]))' "$INSRC_NODE_BIN" 2>/dev/null) || { printf '%s\n' 'External INSRC_NODE_BIN is unavailable; remove it and migrate to the owned runtime.' >&2; return 2; }
    [ "$canonical" = "$NODE_BIN" ] || { printf '%s\n' 'External INSRC_NODE_BIN is retired; remove it and use the verified installation-owned runtime.' >&2; return 2; }
  fi
  local bound=0 root binding
  root=$(cd "$tools/.." && pwd -P)
  binding=$("$NODE_BIN" -e 'const c=require("crypto");process.stdout.write(c.createHash("sha256").update(process.argv[1]).digest("hex"))' "$root")
  if [ -e "$state/source-runtimes/$binding.json" ] || [ -L "$state/source-runtimes/$binding.json" ]; then
    "$NODE_BIN" "$tools/node-runtime-store.mjs" binding "$state" "$root" "$distribution" || return 2
    bound=1
  fi
  SOURCE_RUNTIME_BOUND="$bound"
  if [ "$bound" -eq 0 ] && [ -f "$state/daemon-node" ] && [ "${4:-}" != migration ] && [ "${4:-}" != bootstrap ]; then
    recorded=$(/bin/cat "$state/daemon-node")
    canonical=$("$NODE_BIN" -e 'process.stdout.write(require("fs").realpathSync(process.argv[1]))' "$recorded" 2>/dev/null) || { printf '%s\n' 'The legacy daemon-node file is unavailable; rerun the packaged installer with --migrate-runtime.' >&2; return 2; }
    [ "$canonical" = "$NODE_BIN" ] || { printf '%s\n' 'The legacy daemon-node file selects an external runtime; rerun the packaged installer with --migrate-runtime.' >&2; return 2; }
  fi
  if [ -f "$state/daemon-node" ] && [ "${4:-}" = migration ]; then
    printf '%s\n' 'Staging owned-runtime migration; retaining the legacy daemon-node file for rollback.' >&2
  fi
  local object="${distribution%/*}"
  TOOLCHAIN_ID="$("$NODE_BIN" -p 'process.versions.node + ":" + process.platform + "-" + process.arch'):${object##*/}"
  # node-gyp imports Python modules bundled inside this immutable distribution.
  # Bytecode caches there would invalidate the archive-derived inventory.
  export PYTHONDONTWRITEBYTECODE=1
  export ONNXRUNTIME_NODE_INSTALL_CUDA="${ONNXRUNTIME_NODE_INSTALL_CUDA-skip}"
  export npm_config_target="${TOOLCHAIN_ID%%:*}" npm_config_runtime=node
  export PATH="$distribution/bin:${PATH:-/usr/bin:/bin}"
}

#!/bin/sh
# Release template. Publisher embeds exact target URLs/digests; never uses host Node.
set -eu
umask 077
fail() { printf '%s\n' "insrc: $*" >&2; exit 1; }
unset NODE_OPTIONS NODE_PATH NODE_COMPILE_CACHE
if [ "${ONNXRUNTIME_NODE_INSTALL_CUDA+x}" != x ]; then ONNXRUNTIME_NODE_INSTALL_CUDA=skip; export ONNXRUNTIME_NODE_INSTALL_CUDA; fi
home=; identity=default; operation=; inspect_mode=0; seen_home=0; seen_identity=0; seen_operation=0; expected_offer=; seen_offer=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --home) [ "$#" -ge 2 ] && [ -n "$2" ] && [ "$seen_home" -eq 0 ] || fail 'schema-invalid: invalid --home'; seen_home=1; home=$2; shift 2;;
    --installation-id) [ "$#" -ge 2 ] && [ "$seen_identity" -eq 0 ] || fail 'schema-invalid: invalid --installation-id'; seen_identity=1; identity=$2; shift 2;;
    --operation-id) [ "$#" -ge 2 ] && [ -n "$2" ] && [ "$seen_operation" -eq 0 ] || fail 'schema-invalid: invalid --operation-id'; seen_operation=1; operation=$2; shift 2;;
    --expected-offer-id) [ "$#" -ge 2 ] && [ "$seen_offer" -eq 0 ] || fail 'schema-invalid: invalid --expected-offer-id'; seen_offer=1; expected_offer=$2; shift 2;;
    --inspect) [ "$inspect_mode" -eq 0 ] || fail 'schema-invalid: duplicate --inspect'; inspect_mode=1; shift;;
    *) fail "schema-invalid: unsupported argument: $1";;
  esac
done
if [ "$seen_offer" -eq 1 ]; then
  [ "$inspect_mode" -eq 0 ] || fail 'schema-invalid: --expected-offer-id cannot be used with --inspect'
  case "$expected_offer" in *[!0123456789abcdef]*) fail 'schema-invalid: invalid --expected-offer-id';; esac
  [ "${#expected_offer}" -eq 64 ] || fail 'schema-invalid: invalid --expected-offer-id'
fi
# Inspection uses the host target tools even when the caller supplies a custom PATH.
host_uname() {
  if [ "$inspect_mode" -eq 0 ]; then uname "$1"
  elif [ -x /usr/bin/uname ]; then /usr/bin/env -i /usr/bin/uname "$1"
  else /usr/bin/env -i /bin/uname "$1"; fi
}
case "$(host_uname -s)" in Darwin) os=darwin;; Linux) os=linux;; *) fail 'target unsupported';; esac
case "$(host_uname -m)" in arm64|aarch64) arch=arm64;; x86_64|amd64) arch=x64;; *) fail 'architecture unsupported';; esac
target="$os-$arch"
runtime_url=
# @@TARGETS@@
[ -n "${runtime_url-}" ] || fail 'this source template has no qualified release assets; use a published installer'
if [ "$seen_home" -eq 0 ]; then home="${HOME:?}/.insrc"; fi
case "$home" in /*) ;; *) fail 'home must be absolute';; esac
case "$home/" in *'/../'*|*'/./'*|//* ) fail 'unsafe home';; esac
# Match the helper's canonical POSIX home before constructing any child path.
while :; do
  case "$home" in *'//'*) home=${home%%//*}/${home#*//};; *) break;; esac
done
home=${home%/}
runtime_entry="$home/runtimes/22.22.1/$target-$baseline/$runtime_sha"
canonical_node="$runtime_entry/distribution/bin/node"

inspect_result() {
  printf '{"schemaVersion":1,"installationId":"%s","target":{"os":"%s","arch":"%s","baseline":"%s"},"status":"%s"' "$identity" "$os" "$arch" "$baseline" "$1"
  if [ "$#" -eq 2 ]; then printf ',"code":"%s"' "$2"; fi
  if [ -n "$operation" ]; then printf ',"launch":{"operationId":"%s","match":"uncorrelated"}' "$operation"; fi
  printf '}\n'
}
inspect_uncertain() { inspect_result uncertain inspection-uncertain; }
inspect_token() {
  case "$1" in ''|[!A-Za-z0-9]*|*[!A-Za-z0-9._-]*) return 1;; esac
  [ "${#1}" -le 128 ]
}
# Check ancestors before interpreting an absent child as missing. Only known
# marker paths are examined; a fresh home needs no private runtime.
inspect_directory() {
  if [ "$1" != / ]; then
    inspect_parent=${1%/*}
    inspect_directory "${inspect_parent:-/}" || return "$?"
  fi
  [ ! -L "$1" ] || return 2
  if [ ! -e "$1" ]; then absent_parent=${1%/*}; return 1; fi
  [ -d "$1" ] && [ -r "$1" ] && [ -x "$1" ] || return 2
}
inspect_stat() {
  if [ "$os" = darwin ]; then /usr/bin/env -i /usr/bin/stat -f '%u %OLp %l %d %i %z' "$1"
  else /usr/bin/env -i /usr/bin/stat -c '%u %a %h %d %i %s' "$1"; fi
}
inspect_private_runtime() {
  uid=$(/usr/bin/env -i /usr/bin/id -u) || return 1
  runtime_component=${canonical_node%/*}
  while :; do
    info=$(inspect_stat "$runtime_component") || return 1
    set -- $info
    [ "$#" -eq 6 ] && [ "$1" = "$uid" ] || return 1
    case "$2" in 500|700) ;; *) return 1;; esac
    [ "$runtime_component" != "$home" ] || break
    runtime_component=${runtime_component%/*}
  done
  before_node=$(inspect_stat "$canonical_node") || return 1
  set -- $before_node
  [ "$#" -eq 6 ] && [ "$1" = "$uid" ] && [ "$2" = 555 ] && [ "$3" = 1 ] && [ "$6" -gt 0 ] && [ "$6" -le "$runtime_expanded_bytes" ]
}
verify_managed_node() {
  inspect_directory "$home/install" && inspect_directory "${canonical_node%/*}" || return 1
  for record in enrollment controller; do
    file="$home/install/$record.json"
    [ -f "$file" ] && [ ! -L "$file" ] && [ -r "$file" ] || return 1
  done
  [ -f "$canonical_node" ] && [ ! -L "$canonical_node" ] && [ -r "$canonical_node" ] && [ -x "$canonical_node" ] || return 1
  inspect_private_runtime || return 1
  if [ -x /usr/bin/sha256sum ]; then actual=$(/usr/bin/env -i /usr/bin/sha256sum < "$canonical_node") || return 1
  elif [ -x /usr/bin/shasum ]; then actual=$(/usr/bin/env -i /usr/bin/shasum -a 256 < "$canonical_node") || return 1
  else return 1; fi
  [ "${actual%% *}" = "$node_sha" ] && [ ! -L "$canonical_node" ] && [ "$(inspect_stat "$canonical_node")" = "$before_node" ] || return 1
}
endpoint_fits() {
  endpoint="$home/daemon.sock"
  if [ "$os" = darwin ]; then endpoint_limit=103; else endpoint_limit=107; fi
  [ "${#endpoint}" -le "$endpoint_limit" ]
}
watch_owned_child() {
  child_pid=; child_signals=0; child_exit=0; child_notified=0
  trap 'cancel_owned_child 143' TERM
  trap 'cancel_owned_child 130' INT
  trap 'cancel_owned_child 129' HUP
}
cancel_owned_child() {
  child_signals=$((child_signals + 1))
  if [ "$child_signals" -eq 1 ]; then
    child_exit=$1
    forward_cancellation
  fi
}
forward_cancellation() {
  if [ "$child_exit" -ne 0 ] && [ -n "$child_pid" ] && [ "$child_notified" -eq 0 ]; then
    child_notified=1
    kill -TERM "$child_pid" 2>/dev/null || :
  fi
}
check_cancellation() {
  if [ "$child_exit" -ne 0 ]; then exit "$child_exit"; fi
}
wait_owned_child() {
  child_pid=$!
  forward_cancellation
  while :; do
    before_wait=$child_signals
    if wait "$child_pid"; then child_status=0; else child_status=$?; fi
    [ "$before_wait" -ne "$child_signals" ] || break
  done
  child_pid=
  check_cancellation
  return "$child_status"
}
load_inspection_program() {
  inspection_program=
  # @@INSPECTION_PROGRAM@@
  [ -n "$inspection_program" ]
}
inspect_installation() {
  LC_ALL=C; export LC_ALL
  case "$home" in ''|*[[:cntrl:]]*) inspect_uncertain; return;; esac
  endpoint_fits || { inspect_uncertain; return; }

  if inspect_directory "$home"; then :
  else
    if [ "$?" -eq 1 ] && [ -w "${absent_parent:-/}" ]; then inspect_result missing; else inspect_uncertain; fi
    return
  fi
  if [ ! -e "$home/install" ] && [ ! -L "$home/install" ]; then
    legacy=0
    for marker in daemon.sock daemon.pid daemon config.json graph.lmdb graph.lmdb-lock graph lance duckdb.db config-store repos daemon.update-outcome.json; do
      if [ -L "$home/$marker" ]; then inspect_uncertain; return; fi
      if [ -e "$home/$marker" ]; then
        if [ ! -r "$home/$marker" ]; then inspect_uncertain; return; fi
        legacy=1
      fi
    done
    for marker in runtimes releases; do
      if [ -L "$home/$marker" ]; then inspect_uncertain; return; fi
    done
    if [ "$legacy" -eq 1 ]; then inspect_result unmanaged
    elif [ -e "$home/runtimes" ] || [ -e "$home/releases" ] || [ ! -w "$home" ]; then inspect_uncertain
    else inspect_result missing; fi
    return
  fi
  verify_managed_node || { inspect_uncertain; return; }

  # The first pipeline command is a shell builtin. A pipe avoids both the
  # argv byte limit and large here-documents being spooled by some shells.
  load_inspection_program || { inspect_result unsupported inspection-unsupported; return; }
  watch_owned_child
  if [ -n "${INSRC_EXACT_QUALIFICATION:-}" ]; then
    printf '%s' "$inspection_program" | /usr/bin/env -i "INSRC_EXACT_QUALIFICATION=$INSRC_EXACT_QUALIFICATION" "$canonical_node" --input-type=module - "$home" "$identity" "$operation" &
  else
    printf '%s' "$inspection_program" | /usr/bin/env -i "$canonical_node" --input-type=module - "$home" "$identity" "$operation" &
  fi
  wait_owned_child
}
LC_ALL=C inspect_token "$identity" || fail 'schema-invalid: invalid installation identity'
if [ "$seen_operation" -eq 1 ]; then LC_ALL=C inspect_token "$operation" || fail 'schema-invalid: invalid operation identity'; fi
if [ "$inspect_mode" -eq 1 ]; then inspect_installation; exit "$?"; fi

case "$home" in ''|*[[:cntrl:]]*) fail 'schema-invalid: invalid installation home';; esac
LC_ALL=C endpoint_fits || fail 'schema-invalid: daemon socket path exceeds its target limit'
if [ "$seen_offer" -eq 1 ]; then
  verify_managed_node || fail 'offer-stale: an existing managed installation and private runtime are required'
  [ -t 0 ] && [ -t 1 ] && [ -t 2 ] || fail 'install-terminal-required: upgrade requires a native terminal'
fi

for tool in mktemp mkdir chmod rm wc; do command -v "$tool" >/dev/null 2>&1 || fail "prerequisite missing: $tool (install it as your user)"; done
if command -v shasum >/dev/null 2>&1; then hash_kind=shasum
elif command -v sha256sum >/dev/null 2>&1; then hash_kind=sha256sum
else fail 'prerequisite missing: SHA-256 utility'; fi
current=$home
while :; do [ ! -L "$current" ] || fail 'home ancestor is a symlink'; [ "$current" != / ] || break; current=${current%/*}; [ -n "$current" ] || current=/; done
fetch() {
  command -v curl >/dev/null 2>&1 || fail 'prerequisite missing: curl (install it as your user)'
  case "$1" in https://*) ;; *) fail 'HTTPS asset required';; esac
  set -- --fail --silent --show-error --location --max-redirs 8 --proto '=https' --proto-redir '=https' --connect-timeout 20 --max-time 600 --max-filesize "$3" "$1" -o "$2"
  if [ "$seen_offer" -eq 0 ]; then
    curl "$@"
  else
    check_cancellation
    curl "$@" &
    wait_owned_child
  fi
}
verify() {
  [ -f "$1" ] && [ ! -L "$1" ] || fail 'unsafe asset file'
  if [ "$hash_kind" = shasum ]; then actual=$(shasum -a 256 "$1"); else actual=$(sha256sum "$1"); fi
  actual=${actual%% *}; [ "$actual" = "$2" ] || fail 'asset digest mismatch'
}
verify_size() { count=$(wc -c < "$1"); [ "$count" -eq "$2" ] || fail 'asset size mismatch'; }
verify_launcher_admission() (
  [ -n "${authority_url:-}" ] || exit 0
  [ -f "$0" ] && [ ! -L "$0" ] || fail 'Use the downloaded installer script as a file'
  admission_kind=insrc-public-launch-v1
  if [ -n "${INSRC_EXACT_QUALIFICATION:-}" ]; then
    admission_kind=insrc-qualification-launch-v1
    admission_curl=$(command -v curl)
  else
    case "$authority_url" in https://github.com/*/releases/download/*) ;; *) fail 'Installer release has no public authority';; esac
    if [ -x /usr/bin/curl ]; then admission_curl=/usr/bin/curl
    else admission_curl=$(command -v curl); fi
  fi
  [ -n "$admission_curl" ] || fail 'prerequisite missing: curl (install it as your user)'
  admission_temp=$(cd -P "${TMPDIR:-/tmp}" && pwd -P) || fail 'temporary directory unavailable'
  admission_dir=$(mktemp -d "$admission_temp/insrc-admission.XXXXXXXX")
  trap 'rm -rf "$admission_dir"' EXIT
  "$admission_curl" --fail --silent --show-error --location --max-redirs 8 --proto '=https' --proto-redir '=https' \
    --connect-timeout 20 --max-time 60 --max-filesize 4096 "$authority_url" -o "$admission_dir/authority" ||
    fail 'Installer release authority is unavailable'
  if [ "$hash_kind" = shasum ]; then launcher_digest=$(shasum -a 256 < "$0")
  else launcher_digest=$(sha256sum < "$0"); fi
  printf '%s\n' "$admission_kind" "$authority_release" "${launcher_digest%% *}" "$bootstrap_sha" "$native_sha" > "$admission_dir/expected"
  cmp -s "$admission_dir/expected" "$admission_dir/authority" || fail 'Installer release authority differs from the exact launcher'
)
verify_launcher_admission || exit "$?"
control="$home/install/bootstrap/$bootstrap_sha-$native_sha"
run_terminal() {
  terminal_control=$1
  terminal_mode=$2
  set -- --home "$home" --installation-id "$identity"
  if [ -n "$operation" ]; then set -- "$@" --operation-id "$operation"; fi
  if [ "$seen_offer" -eq 1 ]; then set -- "$@" --expected-offer-id "$expected_offer"; fi
  verify "$canonical_node" "$node_sha"
  verify "$terminal_control/bootstrap.mjs" "$bootstrap_sha"
  verify "$terminal_control/native/control.node" "$native_sha"
  if [ "$terminal_mode" = exec ]; then exec "$canonical_node" "$terminal_control/bootstrap.mjs" "$@"; fi
  check_cancellation
  # An asynchronous POSIX command ordinarily gets /dev/null for stdin.
  # Borrow the original TTY explicitly and keep the child in its terminal group.
  exec 3<&0
  "$canonical_node" "$terminal_control/bootstrap.mjs" "$@" <&3 3<&- &
  exec 3<&-
  wait_owned_child
}
if [ "$seen_offer" -eq 1 ]; then
  if [ -e "$control" ] || [ -L "$control" ]; then
    inspect_directory "$control/native" || fail 'offer-stale: cached terminal control is not usable'
    run_terminal "$control" exec
  fi
  # The existing runtime can check the offer without downloading a different
  # control build. Keep any later control fetch outside the installation.
  load_inspection_program || fail 'offer-stale: exact offer check is unavailable'
  watch_owned_child
  printf '%s' "$inspection_program" | "$canonical_node" --input-type=module - "$home" "$identity" "" "$expected_offer" &
  if wait_owned_child; then :
  else
    status=$?
    case "$status" in 129|130|143) exit "$status";; esac
    fail 'offer-stale: the expected upgrade offer is unavailable'
  fi
  temp_root=$(cd -P "${TMPDIR:-/tmp}" && pwd -P) || fail 'temporary directory unavailable'
  stage=$(mktemp -d "$temp_root/insrc-upgrade.XXXXXXXX")
  trap 'rm -rf "$stage"' EXIT
  check_cancellation
  mkdir "$stage/native"
  fetch "$bootstrap_url" "$stage/bootstrap.mjs" 16777216
  fetch "$native_url" "$stage/native/control.node" 16777216
  run_terminal "$stage" child
  exit "$?"
fi

mkdir -p "$home/install"
[ ! -L "$home/install" ] || fail 'control root is a symlink'
chmod 700 "$home/install"
stage=$(mktemp -d "$home/install/bootstrap-stage.XXXXXXXX")
helper_active=0; signal_exit=0
cleanup() {
  if [ "$helper_active" -eq 1 ]; then printf '%s\n' "insrc: publication child exit unconfirmed; retained $stage" >&2
  else rm -rf "$stage"; fi
}
trap cleanup EXIT
record_signal() {
  signal_exit=$1
  # A foreground helper has not returned to the shell yet. Record cancellation
  # and wait for its exact exit before deciding whether the stage can be removed.
  [ "$helper_active" -eq 1 ] || exit "$signal_exit"
}
trap 'record_signal 130' INT
trap 'record_signal 143' TERM
trap 'record_signal 129' HUP
node=$canonical_node
if [ -e "$runtime_entry" ] || [ -L "$runtime_entry" ]; then
  verify "$node" "$node_sha"
else
  for tool in tar gzip; do command -v "$tool" >/dev/null 2>&1 || fail "prerequisite missing: $tool (install it as your user)"; done
  fetch "$runtime_url" "$stage/runtime.archive" "$runtime_bytes"
  verify_size "$stage/runtime.archive" "$runtime_bytes"; verify "$stage/runtime.archive" "$runtime_sha"
  # Execution stays in place. T4 publishes a separately extracted profile.
  mkdir -p "$stage/execution"
  tar -xzf "$stage/runtime.archive" -C "$stage/execution" "$runtime_root/bin/node" || fail 'runtime extraction failed'
  node="$stage/execution/$runtime_root/bin/node"
  verify "$node" "$node_sha"
fi
[ -x "$node" ] || fail 'runtime executable missing'
control_source=$control
if [ ! -e "$control" ] && [ ! -L "$control" ]; then
  control_source="$stage/control"
  mkdir -p "$control_source/native"
  fetch "$bootstrap_url" "$control_source/bootstrap.mjs" 16777216
  fetch "$native_url" "$control_source/native/control.node" 16777216
fi
verify "$control_source/bootstrap.mjs" "$bootstrap_sha"
verify "$control_source/native/control.node" "$native_sha"
# Unknown child exit retains the stage. This child publishes only the foundation.
helper_active=1
if
  :
  # @@PUBLISH_FOUNDATION@@
then helper_status=0
else helper_status=$?; fi
helper_active=0
[ "$signal_exit" -eq 0 ] || exit "$signal_exit"
[ "$helper_status" -eq 0 ] || fail 'bootstrap publication failed'
# Reaching here means the exact helper child exited. A native close return alone
# never substitutes for a fresh ordinary manager admission in the next process.
cleanup
trap - EXIT INT TERM HUP
run_terminal "$control" exec

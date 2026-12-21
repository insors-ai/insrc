#!/bin/bash
#
# insrc daemon bootstrap installer.
#
# What this script does:
#   1. Provision verified local Node/npm and check git.
#   2. Clone insors-ai/insrc.git into ~/.insrc/daemon (configurable).
#      (The daemon lives in its own repo; repo root carries package.json
#       + src/ + out/ directly.)
#   3. Fast-forward the checkout to the configured branch head.
#   4. npm install + npm run build at the repo root.
#   5. Symlink out/node_modules -> ../node_modules so the compiled MCP
#      binary at out/bin/insrc-mcp.js resolves its deps.
#   6. Start the daemon (unless --no-start).
#   7. Print next-step guidance (MCP registration, interactive TUI).
#
# The release script includes the trusted macOS upgrade verifier. The
# daemon source is pulled from GitHub at install time.
# Update the install by re-running this script or by
# running $INSTALL_ROOT/scripts/daemon-ctl.sh update.
#
# Usage:
#   ./insrc-daemon-install.sh                       # install to ~/.insrc/daemon on default branch
#   ./insrc-daemon-install.sh --target /custom/path # override install location
#   ./insrc-daemon-install.sh --branch main         # track a different branch
#   ./insrc-daemon-install.sh --migrate-runtime    # explicitly stage migration from an old global runtime record
#   ./insrc-daemon-install.sh --runtime-archive <file> # supply the pinned official archive offline
#   ./insrc-daemon-install.sh --no-start            # install + build but don't start
#   ./insrc-daemon-install.sh --repo <url>          # install from a fork
#   ./insrc-daemon-install.sh --embedder onnx       # force embedded ONNX (skip Ollama probe)
#   ./insrc-daemon-install.sh --embedder ollama     # force Ollama (error if not reachable)
#   ./insrc-daemon-install.sh --embedder auto       # default: prompt if Ollama detected
#   ./insrc-daemon-install.sh -y                    # non-interactive, assume defaults
#   ./insrc-daemon-install.sh --help
#
# One-liner:
#   curl -fsSL https://github.com/insors-ai/insrc/releases/latest/download/insrc-daemon-install.sh | bash
#
# Exit codes:
#   0 success
#   1 usage error / user abort
#   2 prerequisites or verified local runtime unavailable
#   3 install target not usable (exists but not a git checkout, or unwritable)
#   4 git / npm / build step failed

set -euo pipefail

# ---------------------------------------------------------------------------
# Defaults + argv
# ---------------------------------------------------------------------------

DEFAULT_REPO_URL='https://github.com/insors-ai/insrc.git'
DEFAULT_BRANCH='main'
DEFAULT_TARGET="$HOME/.insrc/daemon"


INSTALL_ROOT="$DEFAULT_TARGET"
REPO_URL="$DEFAULT_REPO_URL"
BRANCH="$DEFAULT_BRANCH"
EXPLICIT_REPO=0
EXPLICIT_BRANCH=0
START_AFTER_INSTALL=1
ASSUME_YES=0
FRESH_MAC_INSTALL=0
EXISTING_MAC_MANAGED_SOURCE=0
SOURCE_REFERENCE_ROOT=''
# Filled by release packaging with the verifier and independently provisioned public key.
INSRC_RELEASE_BOOTSTRAP_B64=''
INSRC_NODE_BOOTSTRAP_B64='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'
INSRC_NODE_BOOTSTRAP_SHA256='8131dfba62d94d9dba06e0560b66a723806f8b94721ab848838955da3be930ab'
PRINT_RUNTIME=0
PRINT_SOURCE_ROUTE=0
RUNTIME_ARCHIVE=''
MIGRATE_RUNTIME=0
PREDECESSOR_COMMIT=''
REBUILD_PREDECESSOR=0
RUNTIME_ASSET_STAGE=''
BRIDGE=''
CANDIDATE_MARKER=''
TECHNICAL_READY=0
cleanup_install() {
  if [ "$TECHNICAL_READY" -eq 0 ] && [ -n "$CANDIDATE_MARKER" ]; then /bin/rm -f "$CANDIDATE_MARKER"; fi
  [ -z "$BRIDGE" ] || /bin/rm -rf "$BRIDGE"
  [ -z "$RUNTIME_ASSET_STAGE" ] || /bin/rm -rf "$RUNTIME_ASSET_STAGE"
}
trap cleanup_install EXIT

write_release_verifier() {
	(
		unset NODE_OPTIONS NODE_PATH
		printf '%s' "$INSRC_RELEASE_BOOTSTRAP_B64" | "$NODE_BIN" --input-type=commonjs -e 'const fs=require("node:fs"); fs.writeFileSync(process.argv[1], Buffer.from(fs.readFileSync(0,"utf8"),"base64"), {flag:"wx",mode:0o600});' "$1"
	)
}
EMBEDDER_CHOICE="auto"     # auto | ollama | onnx
LOG_FILE=""

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

if [ -t 1 ] && command -v tput >/dev/null 2>&1; then
	C_CYAN=$(tput setaf 6); C_GREEN=$(tput setaf 2)
	C_YELLOW=$(tput setaf 3); C_RED=$(tput setaf 1)
	C_BOLD=$(tput bold); C_RESET=$(tput sgr0)
else
	C_CYAN=""; C_GREEN=""; C_YELLOW=""; C_RED=""; C_BOLD=""; C_RESET=""
fi

log()  { printf '%s[%s]%s %s\n' "$C_CYAN" "$(date +%H:%M:%S)" "$C_RESET" "$*"; [ -n "$LOG_FILE" ] && echo "[$(date +%H:%M:%S)] $*" >>"$LOG_FILE" || true; }
ok()   { printf '%s[OK]%s %s\n' "$C_GREEN" "$C_RESET" "$*"; [ -n "$LOG_FILE" ] && echo "OK: $*" >>"$LOG_FILE" || true; }
warn() { printf '%s[WARN]%s %s\n' "$C_YELLOW" "$C_RESET" "$*" >&2; [ -n "$LOG_FILE" ] && echo "WARN: $*" >>"$LOG_FILE" || true; }
die()  { printf '%s[FATAL]%s %s\n' "$C_RED" "$C_RESET" "$*" >&2; [ -n "$LOG_FILE" ] && echo "FATAL: $*" >>"$LOG_FILE" || true; exit "${2:-1}"; }

usage() {
	sed -n '3,40p' "$0" | sed 's/^# \{0,1\}//'
	exit 1
}

confirm() {
	if [ "$ASSUME_YES" -eq 1 ]; then return 0; fi
	local prompt="$1"
	printf '%s? %s [Y/n] ' "$C_BOLD" "$prompt$C_RESET"
	read -r reply || return 1
	case "$reply" in
		''|y|Y|yes|Yes|YES) return 0 ;;
		*) return 1 ;;
	esac
}

# ---------------------------------------------------------------------------
# Argv parsing
# ---------------------------------------------------------------------------

while [ $# -gt 0 ]; do
	case "$1" in
		--target)    shift; INSTALL_ROOT="${1:-}"; [ -n "$INSTALL_ROOT" ] || die "--target requires a value" ;;
		--branch)    shift; BRANCH="${1:-}"; EXPLICIT_BRANCH=1; [ -n "$BRANCH" ] || die "--branch requires a value" ;;
		--repo)      shift; REPO_URL="${1:-}"; EXPLICIT_REPO=1; [ -n "$REPO_URL" ] || die "--repo requires a value" ;;
		--no-start)  START_AFTER_INSTALL=0 ;;
		--print-runtime) PRINT_RUNTIME=1 ;;
		--print-source-route) PRINT_SOURCE_ROUTE=1 ;;
		--migrate-runtime) MIGRATE_RUNTIME=1 ;;
		--predecessor) shift; PREDECESSOR_COMMIT="${1:-}"; [ -n "$PREDECESSOR_COMMIT" ] || die '--predecessor requires the exact last-known-good commit' ;;
		--rebuild-predecessor) REBUILD_PREDECESSOR=1 ;;
		--runtime-archive) shift; RUNTIME_ARCHIVE="${1:-}"; [ -n "$RUNTIME_ARCHIVE" ] || die "--runtime-archive requires a file" ;;
		--embedder)
			shift
			EMBEDDER_CHOICE="${1:-}"
			case "$EMBEDDER_CHOICE" in
				auto|ollama|onnx) ;;
				*) die "--embedder must be one of: auto | ollama | onnx (got '$EMBEDDER_CHOICE')" ;;
			esac
			;;
		-y|--yes)    ASSUME_YES=1 ;;
		-h|--help)   usage ;;
		*)           die "unknown arg: $1 (see --help)" ;;
	esac
	shift
done

RUNTIME_TOOLS="$(cd "$(dirname "${BASH_SOURCE[0]:-}")" && pwd -P)"
if [ -n "$INSRC_NODE_BOOTSTRAP_B64" ]; then
  RUNTIME_ASSET_STAGE=$(mktemp -d "${TMPDIR:-/tmp}/insrc-runtime-assets-XXXXXXXX")
  chmod 700 "$RUNTIME_ASSET_STAGE"
  printf '%s' "$INSRC_NODE_BOOTSTRAP_B64" | /usr/bin/base64 -d > "$RUNTIME_ASSET_STAGE/assets.tar.gz" || die 'invalid embedded runtime assets' 2
  asset_hash=$(/usr/bin/shasum -a 256 < "$RUNTIME_ASSET_STAGE/assets.tar.gz")
  [ "${asset_hash%% *}" = "$INSRC_NODE_BOOTSTRAP_SHA256" ] || die 'embedded runtime asset digest mismatch' 2
  /usr/bin/tar -xzf "$RUNTIME_ASSET_STAGE/assets.tar.gz" -C "$RUNTIME_ASSET_STAGE" || die 'embedded runtime extraction failed' 2
  RUNTIME_TOOLS="$RUNTIME_ASSET_STAGE/scripts"
fi
[ -f "$RUNTIME_TOOLS/node-runtime-env.sh" ] || die "runtime bootstrap assets missing; use the matching packaged installer" 2
. "$RUNTIME_TOOLS/node-runtime-env.sh"
RUNTIME_MODE=
[ "$MIGRATE_RUNTIME" -eq 0 ] || RUNTIME_MODE=migration
[ "$PRINT_RUNTIME" -eq 0 ] || RUNTIME_MODE=bootstrap
[ "$PRINT_SOURCE_ROUTE" -eq 0 ] || RUNTIME_MODE=bootstrap
insrc_source_toolchain "$RUNTIME_TOOLS" "$HOME/.insrc" "$RUNTIME_ARCHIVE" "$RUNTIME_MODE" || die "verified local Node toolchain is unavailable" 2
if [ "$PRINT_RUNTIME" -eq 1 ]; then printf '%s\n' "$NODE_BIN"; exit 0; fi
if [ "$PRINT_SOURCE_ROUTE" -eq 1 ]; then
  . "$RUNTIME_TOOLS/source-selection-env.sh"
  insrc_print_source_route "$HOME/.insrc" "$INSTALL_ROOT"
  exit $?
fi

DAEMON_SRC="$INSTALL_ROOT"
LOG_DIR="/tmp/insrc"
mkdir -p "$LOG_DIR" 2>/dev/null || LOG_DIR="/tmp"
LOG_FILE="$LOG_DIR/daemon-install-$(date +%Y%m%d-%H%M%S)-$$.log"
touch "$LOG_FILE" 2>/dev/null || LOG_FILE=""

# ---------------------------------------------------------------------------
# Banner
# ---------------------------------------------------------------------------

printf '\n%s%s=== insrc daemon installer ===%s\n\n' "$C_BOLD" "$C_CYAN" "$C_RESET"
log "target:    $INSTALL_ROOT"
log "repo URL:  $REPO_URL"
log "branch:    $BRANCH"
log "auto-start: $([ "$START_AFTER_INSTALL" -eq 1 ] && echo yes || echo no)"
case "$EMBEDDER_CHOICE" in
	auto)   log "embedder mode: auto (probe Ollama; prompt if detected)" ;;
	ollama) log "embedder mode: ollama (force Ollama; fail if unreachable)" ;;
	onnx)   log "embedder mode: onnx (force embedded nomic-embed-text-v1.5)" ;;
esac
[ -n "$LOG_FILE" ] && log "install log: $LOG_FILE"
printf '\n'

# ---------------------------------------------------------------------------
# Step 1: prerequisites
# ---------------------------------------------------------------------------

log "checking prerequisites..."
command -v git >/dev/null 2>&1 || die "git not found on PATH" 2

ok "local Node $("$NODE_BIN" -v) + git $(git --version | awk '{print $3}')"

# ---------------------------------------------------------------------------
# Step 2: clone or update the checkout
# ---------------------------------------------------------------------------

FRESH_MARKER="$HOME/.insrc/managed-lifecycle/fresh-install.pending"
if [ "$(uname -s)" = Darwin ] && [ -f "$FRESH_MARKER" ] && [ ! -L "$FRESH_MARKER" ]; then
	[ "$(cat "$FRESH_MARKER")" = "$INSTALL_ROOT" ] || die "fresh installation is pending for a different target" 4
	FRESH_MAC_INSTALL=1
fi
if [ "$(uname -s)" = Darwin ] && [ -f "$INSTALL_ROOT/out/bin/insrc-daemon-control.js" ] && [ -f "$HOME/.insrc/managed-lifecycle/journal.json" ]; then
	RESUME_ARGS=(resume-fresh)
	if [ "$FRESH_MAC_INSTALL" -eq 1 ]; then RESUME_ARGS+=("$INSTALL_ROOT"); fi
	if "$NODE_BIN" "$INSTALL_ROOT/out/bin/insrc-daemon-control.js" "${RESUME_ARGS[@]}"; then
		if [ "$FRESH_MAC_INSTALL" -eq 1 ]; then rm -f "$FRESH_MARKER"; fi
		ok "recovered managed daemon installation"
		exit 0
	else
		rc=$?
		[ "$rc" -eq 10 ] || die "managed daemon activation could not be recovered" 4
	fi
fi

# An existing macOS installation must stay executable while its replacement is built.
if [ "$(uname -s)" = Darwin ] && [ "$FRESH_MAC_INSTALL" -eq 0 ] && [ -e "$INSTALL_ROOT" ]; then
	if [ ! -d "$INSTALL_ROOT/.git" ] && [ ! -f "$HOME/.insrc/managed-lifecycle/installation.json" ] \
		&& [ -f "$HOME/.insrc/managed-lifecycle/journal.json" ] && [ -x "$INSTALL_ROOT/scripts/daemon-ctl.sh" ]; then
		"$INSTALL_ROOT/scripts/daemon-ctl.sh" recover || die "interrupted macOS upgrade could not be recovered" 4
	fi
	if [ -f "$HOME/.insrc/managed-lifecycle/installation.json" ] && [ -x "$INSTALL_ROOT/scripts/daemon-ctl.sh" ]; then
		if "$NODE_BIN" -e 'const fs=require("fs"); process.exit(JSON.parse(fs.readFileSync(process.argv[1],"utf8")).enabled === true ? 0 : 1)' "$HOME/.insrc/managed-lifecycle/installation.json"; then
			if "$NODE_BIN" -e 'const fs=require("fs");process.exit(JSON.parse(fs.readFileSync(process.argv[1],"utf8")).installedBundle===undefined?1:0)' "$HOME/.insrc/managed-lifecycle/journal.json"; then
			UPDATE_ARGS=(update)
			if [ "$EXPLICIT_REPO" -eq 1 ]; then UPDATE_ARGS+=(--repo-url "$REPO_URL"); fi
			if [ "$EXPLICIT_BRANCH" -eq 1 ]; then UPDATE_ARGS+=(--branch "$BRANCH"); fi
			cd /
			cleanup_install
			INSRC_DAEMON_UPDATE_WAIT=1 INSRC_DAEMON_ROOT="$INSTALL_ROOT" exec "$INSTALL_ROOT/scripts/daemon-ctl.sh" "${UPDATE_ARGS[@]}"
			fi
			EXISTING_MAC_MANAGED_SOURCE=1
			SOURCE_REFERENCE_ROOT=$("$NODE_BIN" -e 'const f=require("fs"),p=process.argv[1],s=f.lstatSync(p);if(!s.isFile()||s.uid!==process.getuid()||s.nlink!==1||(s.mode&0o077)||s.size>65536)throw Error("unsafe managed descriptor");const v=JSON.parse(f.readFileSync(p));if(typeof v.releaseRoot!=="string"||f.realpathSync(v.releaseRoot)!==v.releaseRoot)throw Error("invalid managed source root");process.stdout.write(v.releaseRoot)' "$HOME/.insrc/managed-lifecycle/installation.json")
		fi
	fi
	if [ -z "$SOURCE_REFERENCE_ROOT" ]; then SOURCE_REFERENCE_ROOT="$INSTALL_ROOT"; fi
	[ -d "$SOURCE_REFERENCE_ROOT/.git" ] || die "existing target is neither a legacy checkout nor a managed source launcher" 3
	confirm "stage a verified macOS daemon upgrade" || die "user declined" 1
	if [ "$EXPLICIT_REPO" -eq 0 ]; then
		REPO_URL=$(git -C "$SOURCE_REFERENCE_ROOT" remote get-url origin)
		CONFIG_REPO=$("$NODE_BIN" -e 'try {const c=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log(c.daemonUpdate?.repoUrl ?? "");}catch(e){if(e.code!=="ENOENT")throw e;}' "$HOME/.insrc/config.json")
		if [ -n "$CONFIG_REPO" ]; then REPO_URL="$CONFIG_REPO"; fi
	fi
	if [ "$EXPLICIT_BRANCH" -eq 0 ]; then
		BRANCH=$(git -C "$SOURCE_REFERENCE_ROOT" config --get insrc.releaseBranch || git -C "$SOURCE_REFERENCE_ROOT" symbolic-ref --short HEAD)
		CONFIG_BRANCH=$("$NODE_BIN" -e 'try {const c=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log(c.daemonUpdate?.branch ?? "");}catch(e){if(e.code!=="ENOENT")throw e;}' "$HOME/.insrc/config.json")
		if [ -n "$CONFIG_BRANCH" ]; then BRANCH="$CONFIG_BRANCH"; fi
	fi
	case "$REPO_URL" in https://*|http://*|ssh://*|git://*|file://*|/*|*@*:*) ;; *) die "unsupported daemon origin" 3 ;; esac
	git check-ref-format --branch "$BRANCH" >/dev/null || die "invalid daemon branch" 3
	BRIDGE=$(mktemp -d "${TMPDIR:-/tmp}/insrc-upgrade-XXXXXXXX")
	trap cleanup_install EXIT
	log "preparing the macOS upgrade bridge beside the installed release"
	[ -n "$INSRC_RELEASE_BOOTSTRAP_B64" ] || die "production source release signing key is not provisioned" 4
	write_release_verifier "$BRIDGE/verifier.mjs"
	if [ "$EXISTING_MAC_MANAGED_SOURCE" -eq 1 ]; then
		mkdir -m 700 "$BRIDGE/qualified"
		MAC_VERIFIER="$HOME/.insrc/managed-lifecycle/release-verifier.mjs"
		"$NODE_BIN" -e 'const f=require("fs"),s=f.lstatSync(process.argv[1]);if(!s.isFile()||s.uid!==process.getuid()||s.nlink!==1||(s.mode&0o077)||s.size>1048576)throw Error("unsafe installed managed verifier")' "$MAC_VERIFIER" || die 'the existing macOS source issuer verifier is unavailable; retain the installation and obtain matching release material' 4
		"$NODE_BIN" "$MAC_VERIFIER" qualification "$BRIDGE/qualified" "$HOME/.insrc" "$REPO_URL" "$BRANCH" > "$BRIDGE/qualified.json" || die 'installed macOS source authority rejected this release' 4
		chmod 600 "$BRIDGE/qualified.json"
		MAC_PRIOR=$("$NODE_BIN" -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1])).releaseId)' "$HOME/.insrc/managed-lifecycle/installation.json")
		"$NODE_BIN" "$BRIDGE/verifier.mjs" admit-macos-catalog "$BRIDGE/qualified.json" "$MAC_PRIOR" managed >/dev/null || die 'macOS source compatibility/profile was not qualified before candidate npm' 4
		"$NODE_BIN" "$MAC_VERIFIER" authorize "$BRIDGE" "$HOME/.insrc" "$REPO_URL" "$BRANCH" || die 'installed macOS source authority rejected the controller checkout' 4
		"$NODE_BIN" -e 'const f=require("fs"),u=require("util");if(!u.isDeepStrictEqual(JSON.parse(f.readFileSync(process.argv[1])).receipt,JSON.parse(f.readFileSync(process.argv[2]))))throw Error("source changed before controller build")' "$BRIDGE/qualified.json" "$BRIDGE/source-release.json" || die 'macOS source authorization changed before candidate npm' 4
	else
	(
		unset NODE_OPTIONS NODE_PATH
		"$NODE_BIN" "$BRIDGE/verifier.mjs" authorize "$BRIDGE" "$HOME/.insrc" "$REPO_URL" "$BRANCH"
	) || die "macOS upgrade bridge authorization failed" 4
	fi
	( cd "$BRIDGE/checkout" && CXXFLAGS="${CXXFLAGS:+$CXXFLAGS }-std=c++17" "$NODE_BIN" "$NPM_CLI" ci --no-fund --no-audit && "$NODE_BIN" "$NPM_CLI" run --silent build )
	[ -f "$BRIDGE/checkout/out/bin/insrc-daemon-control.js" ] || die "selected branch has no macOS upgrade bridge" 4
	INSTALL_ROOT=$(cd "$INSTALL_ROOT" && pwd -P)
	cd /
	if [ "$EXISTING_MAC_MANAGED_SOURCE" -eq 1 ]; then
		INSRC_DAEMON_UPDATE_REPO_URL="$REPO_URL" INSRC_DAEMON_UPDATE_BRANCH="$BRANCH" "$NODE_BIN" "$BRIDGE/checkout/out/bin/insrc-daemon-control.js" update-local || die 'current macOS controller could not commit the managed source update' 4
		ok 'managed macOS source update completed through its existing owner'
		exit 0
	fi
	# The controller owns bridge cleanup after exec; bootstrap assets are no longer needed.
	[ -z "$RUNTIME_ASSET_STAGE" ] || /bin/rm -rf "$RUNTIME_ASSET_STAGE"
	RUNTIME_ASSET_STAGE=''
	# No old checkout shell remains during the fence census.
	unset NODE_OPTIONS NODE_PATH
	exec "$NODE_BIN" "$BRIDGE/checkout/out/bin/insrc-daemon-control.js" prepare-legacy-upgrade "$INSTALL_ROOT" "$REPO_URL" "$BRANCH" "$BRIDGE"
fi

if [ "$(uname -s)" = Linux ] && [ -e "$INSTALL_ROOT" ]; then
 [ -d "$INSTALL_ROOT" ] && [ ! -L "$INSTALL_ROOT" ] || die 'existing source target must be a canonical directory' 3
 [ -n "$INSRC_RELEASE_BOOTSTRAP_B64" ] || die 'existing-target upgrades require the current authenticated release installer; the raw source template has no release signing authority' 4
 INSTALL_ROOT=$(cd "$INSTALL_ROOT" && pwd -P)
 BRIDGE=$(mktemp -d "${TMPDIR:-/tmp}/insrc-source-upgrade-XXXXXXXX"); chmod 700 "$BRIDGE"
 mkdir -m 700 "$BRIDGE/head-current" "$BRIDGE/authority"
 write_release_verifier "$BRIDGE/verifier.mjs"
 "$NODE_BIN" "$BRIDGE/verifier.mjs" installation "$HOME/.insrc" "$INSTALL_ROOT" > "$BRIDGE/installation.json" || die 'source installation identity is unavailable; retain the existing installation and repair its qualified records' 4
 if [ "$EXPLICIT_REPO" -eq 0 ]; then
  REPO_URL=$("$NODE_BIN" -e 'const fs=require("fs"),s=JSON.parse(fs.readFileSync(process.argv[1])).state;const r=s.active?.candidate??s.selected??s.outcome?.legacyRoute?.candidate;process.stdout.write(r?.source.channel.repoUrl??"")' "$BRIDGE/installation.json")
  if [ -z "$REPO_URL" ]; then REPO_URL=$(git -C "$INSTALL_ROOT" remote get-url origin); fi
 fi
 if [ "$EXPLICIT_BRANCH" -eq 0 ]; then
  BRANCH=$("$NODE_BIN" -e 'const fs=require("fs"),s=JSON.parse(fs.readFileSync(process.argv[1])).state;const r=s.active?.candidate??s.selected??s.outcome?.legacyRoute?.candidate;process.stdout.write(r?.source.channel.branch??"")' "$BRIDGE/installation.json")
  if [ -z "$BRANCH" ]; then BRANCH=$(git -C "$INSTALL_ROOT" symbolic-ref --short HEAD); fi
 fi
 if [ -z "$PREDECESSOR_COMMIT" ]; then
  PREDECESSOR_COMMIT=$("$NODE_BIN" -e 'const fs=require("fs"),s=JSON.parse(fs.readFileSync(process.argv[1])).state;process.stdout.write(s.active?.execution?.compatibility.prior.releaseId??s.selected?.pin.commit??s.outcome?.legacyRoute?.prior?.commit??"")' "$BRIDGE/installation.json")
 fi
 [ -n "$PREDECESSOR_COMMIT" ] || die 'historical build identity is unproven: inspect the last successful release, then rerun this authenticated installer with --migrate-runtime --predecessor FULL_COMMIT --rebuild-predecessor; source HEAD alone is not proof' 4
 PROFILE=$("$NODE_BIN" -e 'const fs=require("fs"),r=JSON.parse(fs.readFileSync(process.argv[1]));process.stdout.write((r.state.active?.wasRunning??r.running)?"linux-source-running":"linux-source-stopped")' "$BRIDGE/installation.json")
 PRIOR_RUNTIME=$("$NODE_BIN" -e 'const fs=require("fs"),r=JSON.parse(fs.readFileSync(process.argv[1]));process.stdout.write(r.state.selected?.pin.runtime??r.state.outcome?.legacyRoute?.prior?.runtime??"unknown")' "$BRIDGE/installation.json")
 if [ "$PRIOR_RUNTIME" = unknown ] && [ -f "$HOME/.insrc/daemon-node" ] && [ ! -L "$HOME/.insrc/daemon-node" ]; then
  PRIOR_RUNTIME=$("$NODE_BIN" -e 'const fs=require("fs"),p=process.argv[1],s=fs.lstatSync(p);if(!s.isFile()||s.uid!==process.getuid()||s.nlink!==1||s.size>4096||(s.mode&0o022))throw Error("unsafe legacy runtime marker");const t=fs.readFileSync(p,"utf8").trim();try{process.stdout.write(fs.realpathSync(t))}catch{process.stdout.write("unknown")}' "$HOME/.insrc/daemon-node")
 fi
 # Existing issuer authority must independently agree before current candidate code/npm runs.
 # Keep its verifier unchanged; the delivered package supplies current staging implementation.
 RETAINED_VERIFIER="$HOME/.insrc/source-lifecycle/verifier.mjs"
 STAGE_TARGET="linux-$("$NODE_BIN" -p 'process.arch')"
 "$NODE_BIN" "$BRIDGE/verifier.mjs" head "$BRIDGE/head-current" "$HOME/.insrc" "$REPO_URL" "$BRANCH" "--target=$STAGE_TARGET" > "$BRIDGE/head-current.json" || die 'current source head could not be authenticated' 4
 if [ -e "$RETAINED_VERIFIER" ] || [ -L "$RETAINED_VERIFIER" ]; then
  mkdir -m 700 "$BRIDGE/head-retained" "$BRIDGE/qualified-retained" "$BRIDGE/qualified-current"
  "$NODE_BIN" --input-type=commonjs -e 'const fs=require("fs"),s=fs.lstatSync(process.argv[1]);if(!s.isFile()||s.uid!==process.getuid()||s.nlink!==1||(s.mode&0o077)||s.size>1048576)throw Error("unsafe retained verifier")' "$RETAINED_VERIFIER"
  "$NODE_BIN" "$RETAINED_VERIFIER" head "$BRIDGE/head-retained" "$HOME/.insrc" "$REPO_URL" "$BRANCH" "--target=$STAGE_TARGET" > "$BRIDGE/head-retained.json" || die 'the installed issuer did not authorize this source head; retain its authority and obtain matching release material' 4
  "$NODE_BIN" --input-type=commonjs -e 'const fs=require("fs"),u=require("util"),a=JSON.parse(fs.readFileSync(process.argv[1])),b=JSON.parse(fs.readFileSync(process.argv[2]));if(!u.isDeepStrictEqual(a,b))throw Error("independent and installed source authorities disagree")' "$BRIDGE/head-current.json" "$BRIDGE/head-retained.json" || die 'source authority changed during head verification' 4
 fi
 ALREADY_CURRENT=$("$NODE_BIN" -e 'const fs=require("fs"),s=JSON.parse(fs.readFileSync(process.argv[1])).state,h=JSON.parse(fs.readFileSync(process.argv[2])).receipt,r=s.selected;process.stdout.write(!s.active&&r&&r.pin.commit===h.commit&&r.source.tree===h.tree&&require("util").isDeepStrictEqual(r.source.channel,h.channel)?"yes":"no")' "$BRIDGE/installation.json" "$BRIDGE/head-current.json")
 if [ "$ALREADY_CURRENT" = yes ]; then
  "$NODE_BIN" "$BRIDGE/verifier.mjs" resolve "$HOME/.insrc" "$INSTALL_ROOT" > "$BRIDGE/resolved.json" || die 'selected compiled source or owned runtime failed independent verification' 4
  CURRENT_ROOT=$("$NODE_BIN" -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1])).manager.root)' "$BRIDGE/resolved.json")
  CURRENT_NODE=$("$NODE_BIN" -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1])).manager.runtime)' "$BRIDGE/resolved.json")
  [ -f "$RETAINED_VERIFIER" ] || die 'selected source lacks its independent issuer verifier; recover with matching authenticated release material' 4
  PATH="$(dirname "$CURRENT_NODE"):$PATH" "$CURRENT_NODE" "$CURRENT_ROOT/out/bin/insrc-source-control.js" unchanged "$HOME/.insrc" "$INSTALL_ROOT" "$RETAINED_VERIFIER" || die 'current selected source could not be independently verified' 4
  if [ "$START_AFTER_INSTALL" -eq 1 ]; then
   PATH="$(dirname "$CURRENT_NODE"):$PATH" "$CURRENT_NODE" "$CURRENT_ROOT/out/bin/insrc-source-control.js" start "$HOME/.insrc" "$INSTALL_ROOT" || die 'selected source startup was withheld; inspect its durable outcome' 4
  fi
  ok 'authenticated source is already selected; startup policy applied'
  exit 0
 fi
 log 'staging authenticated source with the verified local Node/npm toolchain'
 if [ -f "$RETAINED_VERIFIER" ]; then
  "$NODE_BIN" "$RETAINED_VERIFIER" qualification "$BRIDGE/qualified-retained" "$HOME/.insrc" "$REPO_URL" "$BRANCH" "--target=$STAGE_TARGET" "--prior=$PREDECESSOR_COMMIT" "--profile=$PROFILE" > "$BRIDGE/qualified-retained.json" || die 'installed issuer rejected the predecessor/profile before candidate npm' 4
  "$NODE_BIN" "$BRIDGE/verifier.mjs" qualification "$BRIDGE/qualified-current" "$HOME/.insrc" "$REPO_URL" "$BRANCH" "--target=$STAGE_TARGET" "--prior=$PREDECESSOR_COMMIT" "--profile=$PROFILE" > "$BRIDGE/qualified-current.json" || die 'current delivered verifier rejected the predecessor/profile' 4
  "$NODE_BIN" --input-type=commonjs -e 'const fs=require("fs"),u=require("util");if(!u.isDeepStrictEqual(JSON.parse(fs.readFileSync(process.argv[1])),JSON.parse(fs.readFileSync(process.argv[2]))))throw Error("source qualification changed")' "$BRIDGE/qualified-current.json" "$BRIDGE/qualified-retained.json" || die 'source qualification changed before staging' 4
 fi
 "$NODE_BIN" "$BRIDGE/verifier.mjs" stage "$BRIDGE/authority" "$HOME/.insrc" "$REPO_URL" "$BRANCH" \
  "--target=$STAGE_TARGET" "--prior=$PREDECESSOR_COMMIT" "--profile=$PROFILE" > "$BRIDGE/staged.json" || die 'independent source staging failed; incumbent files and process were retained' 4
 chmod 600 "$BRIDGE/staged.json"
 STAGED_ROOT=$("$NODE_BIN" -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1])).candidate.pin.root)' "$BRIDGE/staged.json")
 STAGED_NODE=$("$NODE_BIN" -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1])).candidate.pin.runtime)' "$BRIDGE/staged.json")
 [ -f "$STAGED_ROOT/out/bin/insrc-source-control.js" ] || die 'authenticated source does not contain the Linux source controller' 4
 # The independently delivered verifier is retained outside candidate source for subsequent updates.
 "$NODE_BIN" --input-type=commonjs -e 'const fs=require("fs"),p=process.argv[1],source=fs.readFileSync(process.argv[2]);fs.mkdirSync(require("path").dirname(p),{recursive:true,mode:0o700});try{fs.writeFileSync(p,source,{flag:"wx",mode:0o600});const f=fs.openSync(p,"r");try{fs.fsyncSync(f)}finally{fs.closeSync(f)}const d=fs.openSync(require("path").dirname(p),"r");try{fs.fsyncSync(d)}finally{fs.closeSync(d)}}catch(e){if(e.code!=="EEXIST")throw e;const s=fs.lstatSync(p);if(!s.isFile()||s.uid!==process.getuid()||s.nlink!==1||(s.mode&0o077))throw Error("unsafe retained verifier");}' "$RETAINED_VERIFIER" "$BRIDGE/verifier.mjs"
 UPGRADE_ARGS=(upgrade "$HOME/.insrc" "$INSTALL_ROOT" "$BRIDGE/staged.json" "$RETAINED_VERIFIER" "$PRIOR_RUNTIME")
 if [ "$REBUILD_PREDECESSOR" -eq 1 ]; then UPGRADE_ARGS+=(--rebuild-predecessor); fi
 PATH="$(dirname "$STAGED_NODE"):$PATH" "$STAGED_NODE" "$STAGED_ROOT/out/bin/insrc-source-control.js" "${UPGRADE_ARGS[@]}" || die 'source cutover was withheld or restored; retain the reported state. An unmanaged running predecessor must first be stopped through its existing owner before retrying this current installer' 4
 if [ "$START_AFTER_INSTALL" -eq 1 ]; then
  PATH="$(dirname "$STAGED_NODE"):$PATH" "$STAGED_NODE" "$STAGED_ROOT/out/bin/insrc-source-control.js" start "$HOME/.insrc" "$INSTALL_ROOT" || die 'source installation selected but start failed; inspect the durable source outcome' 4
 fi
 ok "qualified source selected at $STAGED_ROOT"
 exit 0
fi

if [ -e "$INSTALL_ROOT" ] && [ "$FRESH_MAC_INSTALL" -eq 0 ]; then
 die 'existing source installation requires a staged update; in-place replacement is unavailable on this target. Retain the current installation and use a qualified staged migration.' 4
fi

if [ -e "$INSTALL_ROOT" ]; then
	if [ ! -d "$INSTALL_ROOT/.git" ]; then
		die "$INSTALL_ROOT exists but is not a git checkout -- move it aside or use --target <other>" 3
	fi
	log "existing checkout found at $INSTALL_ROOT"
	confirm "update it (fast-forward to origin/$BRANCH)" || die "user declined" 1
	log "fetching origin..."
	git -C "$INSTALL_ROOT" fetch --quiet origin "$BRANCH"
	# A prior `npm install` rewrites package-lock.json; the install
	# mirrors origin exactly, so discard that churn before the ff-merge
	# (otherwise `git merge --ff-only` refuses on the local change).
	git -C "$INSTALL_ROOT" checkout -- package-lock.json 2>/dev/null || true
	CURRENT=$(git -C "$INSTALL_ROOT" rev-parse HEAD)
	INCOMING=$(git -C "$INSTALL_ROOT" rev-parse "origin/$BRANCH")
	if [ "$CURRENT" != "$INCOMING" ]; then
		if ! git -C "$INSTALL_ROOT" merge-base --is-ancestor "$CURRENT" "$INCOMING"; then
			die "$INSTALL_ROOT/HEAD has diverged from origin/$BRANCH -- resolve manually or move the tree aside" 3
		fi
		git -C "$INSTALL_ROOT" checkout --quiet "$BRANCH" 2>/dev/null || true
		git -C "$INSTALL_ROOT" merge --quiet --ff-only "$INCOMING"
		ok "fast-forwarded ${CURRENT:0:8} -> ${INCOMING:0:8}"
	else
		ok "already at ${CURRENT:0:8} (no-op)"
	fi
else
	if [ "$(uname -s)" = Darwin ]; then FRESH_MAC_INSTALL=1; fi
	log "cloning $REPO_URL into $INSTALL_ROOT (branch: $BRANCH) ..."
	mkdir -p "$(dirname "$INSTALL_ROOT")"
	git clone --quiet --branch "$BRANCH" --single-branch "$REPO_URL" "$INSTALL_ROOT"
	ok "clone complete"
	if [ "$FRESH_MAC_INSTALL" -eq 1 ] && [ ! -e "$FRESH_MARKER" ]; then
		mkdir -m 700 -p "$(dirname "$FRESH_MARKER")"
		(umask 077; set -C; printf '%s\n' "$INSTALL_ROOT" > "$FRESH_MARKER")
	fi
fi

# ---------------------------------------------------------------------------
# Step 3: npm install + build
# ---------------------------------------------------------------------------

[ -d "$DAEMON_SRC" ] || die "expected daemon source at $DAEMON_SRC but not found -- was the branch renamed?" 3

# The install marker (INSTALL_MARKER in src/cli/services/maintenance.ts, also
# read by scripts/daemon-ctl.sh): the blob hash of the package-lock.json the last
# successful npm install ran from. Removed before the install and written after
# it, so the first update after a good install skips and one after a failed
# install installs again. CXXFLAGS asks for C++17 (NATIVE_CXX_STD there): fs-ext
# sets no standard and does not build on the Node 22.22.1 headers without it.
INSTALL_MARKER="$DAEMON_SRC/node_modules/.insrc-install-ok"
CANDIDATE_MARKER="$INSTALL_MARKER"
rm -f "$INSTALL_MARKER"
# The lockfile's hash before npm can rewrite it: the one the update paths compare.
LOCK_HASH=$(git -C "$DAEMON_SRC" hash-object package-lock.json 2>/dev/null || echo "")
log "installing daemon dependencies (may take a few minutes on first install) ..."
INSTALL_COMMAND=install
if [ "$FRESH_MAC_INSTALL" -eq 1 ]; then INSTALL_COMMAND=ci; fi
( cd "$DAEMON_SRC" && CXXFLAGS="${CXXFLAGS:+$CXXFLAGS }-std=c++17" "$NODE_BIN" "$NPM_CLI" "$INSTALL_COMMAND" --no-fund --no-audit ) 2>&1 | tail -3 | while IFS= read -r line; do
	printf '   %s\n' "$line"
done
if [ -n "$LOCK_HASH" ]; then
	mkdir -p "$(dirname "$INSTALL_MARKER")"
	printf '%s\n' "v2:$LOCK_HASH:$TOOLCHAIN_ID" > "$INSTALL_MARKER"
fi
ok "npm install done"

log "building daemon (tsc) ..."
( cd "$DAEMON_SRC" && "$NODE_BIN" "$NPM_CLI" run --silent build ) 2>&1 | tail -5 | while IFS= read -r line; do
	printf '   %s\n' "$line"
done
ok "build done"

# ---------------------------------------------------------------------------
# Step 4: symlink out/node_modules -> ../node_modules
# ---------------------------------------------------------------------------

# Technical readiness precedes binding and the existing lifecycle activation.
( cd "$DAEMON_SRC" && "$NODE_BIN" out/bin/insrc-runtime-smoke.js ) || die 'candidate native module smoke failed; activation withheld' 4
"$NODE_BIN" "$RUNTIME_TOOLS/node-runtime-store.mjs" bind "$HOME/.insrc" "$DAEMON_SRC" "${NODE_BIN%/bin/node}" || die 'runtime binding failed; activation withheld' 4
TECHNICAL_READY=1

# The compiled binary at out/bin/insrc-mcp.js needs node_modules resolvable
# from out/. tsc doesn't copy them, and a symlink is the least-fragile fix.
OUT_DIR="$INSTALL_ROOT/out"
if [ -d "$OUT_DIR" ] && [ ! -e "$OUT_DIR/node_modules" ]; then
	ln -sf ../node_modules "$OUT_DIR/node_modules"
	ok "symlinked out/node_modules -> ../node_modules"
fi

# ---------------------------------------------------------------------------
# Step 4b: embedder selection + first-boot config
# ---------------------------------------------------------------------------

CONFIG_FILE="$HOME/.insrc/config.json"
OLLAMA_HOST_URL="${OLLAMA_HOST:-http://localhost:11434}"
HAS_OLLAMA=0
RESOLVED_EMBEDDER=""

if [ "$EMBEDDER_CHOICE" != "onnx" ]; then
	if curl -fsS --max-time 2 "$OLLAMA_HOST_URL/api/tags" >/dev/null 2>&1; then
		HAS_OLLAMA=1
	fi
fi

case "$EMBEDDER_CHOICE" in
	ollama)
		[ "$HAS_OLLAMA" -eq 1 ] || die "--embedder ollama specified but Ollama is not reachable at $OLLAMA_HOST_URL" 2
		RESOLVED_EMBEDDER="ollama"
		ok "using Ollama at $OLLAMA_HOST_URL (forced by --embedder ollama)"
		;;
	onnx)
		RESOLVED_EMBEDDER="onnx"
		ok "using embedded ONNX (nomic-embed-text-v1.5, 768-dim) -- forced by --embedder onnx"
		;;
	auto)
		if [ "$HAS_OLLAMA" -eq 1 ]; then
			if [ "$ASSUME_YES" -eq 1 ]; then
				RESOLVED_EMBEDDER="ollama"
				ok "detected Ollama at $OLLAMA_HOST_URL (using it; pass --embedder onnx to override)"
			else
				printf '\n%sOllama detected at %s.%s\n' "$C_BOLD" "$OLLAMA_HOST_URL" "$C_RESET"
				printf 'Choose an embedder:\n'
				printf '  1) Ollama          -- qwen3-embedding:0.6b (~700 MB, GPU-accelerated, 1024-dim)\n'
				printf '  2) Embedded ONNX   -- nomic-embed-text-v1.5 (~140 MB, CPU, no external deps, 768-dim)\n\n'
				printf 'Which one? [1/2] (default 1): '
				read -r reply || reply=""
				case "$reply" in
					2|onnx|nomic|N|n) RESOLVED_EMBEDDER="onnx"; ok "chose embedded ONNX" ;;
					*)                RESOLVED_EMBEDDER="ollama"; ok "chose Ollama" ;;
				esac
			fi
		else
			RESOLVED_EMBEDDER="onnx"
			log "Ollama not detected at $OLLAMA_HOST_URL -- using embedded ONNX (nomic-embed-text-v1.5, ~140 MB on first use)"
		fi
		;;
esac

# ---------------------------------------------------------------------------
# Step 4b: preferred CLI + per-role model tiers (Epic per-role-per-step)
#   The RoleRouter routes each operation to a capability tier: core (high) for
#   design/review/build, mid for synthesis/grounding, cheap (the cheapest CLI model) for
#   classification/probes/summaries. Preconfigure the tier->model map for the
#   chosen CLI from the model definitions file cloned and built in steps 2-3
#   (src/assets/models/cloud-model-catalog.json): the tier defaults of the
#   family that CLI runs, and the Ollama tool-loop model as the local coreModel.
# ---------------------------------------------------------------------------
MODEL_DEFS="$DAEMON_SRC/src/assets/models/cloud-model-catalog.json"
[ -f "$MODEL_DEFS" ] || die "model definitions not found at $MODEL_DEFS -- was the build incomplete?" 3
# model_defs <cli kind> <tiers|summary|toolloop>: read the definitions file.
model_defs() {
	"$NODE_BIN" -e '
const [file, kind, what] = process.argv.slice(1);
const defs = JSON.parse(require("fs").readFileSync(file, "utf8"));
if (what === "toolloop") { process.stdout.write(defs.families.find(f => f.cliKind === undefined).toolLoopModel); process.exit(0); }
const def = defs.families.find(f => f.id === defs.defaultFamily);
const fam = def !== undefined && def.cliKind === kind ? def : defs.families.find(f => f.cliKind === kind);
if (fam === undefined) { process.stderr.write("no model family in " + file + " runs the " + kind + " CLI\n"); process.exit(3); }
const t = fam.tierDefaults;
if (what === "summary") { process.stdout.write(["core", "mid", "cheap"].map(n => n + "=" + t[n].model).join(", ")); process.exit(0); }
const tier = n => JSON.stringify({ runner: fam.id, model: t[n].model, ...(t[n].effort !== undefined ? { effort: t[n].effort } : {}) });
process.stdout.write("\"coreFloor\": \"core\",\n\t\t\"tiers\": {\n" + ["core", "mid", "cheap"].map(n => "\t\t\t\"" + n + "\": " + tier(n)).join(",\n") + "\n\t\t},");
' "$MODEL_DEFS" "$1" "$2"
}
CLI_CHOICE="claude"
if [ "$ASSUME_YES" -eq 0 ]; then
	printf '%s? Preferred CLI for reasoning (core=high / mid models)? [claude/codex] %s' "$C_BOLD" "$C_RESET"
	read -r reply || reply=""
	case "$reply" in
		codex|Codex|CODEX|c|C) CLI_CHOICE="codex" ;;
		*)                     CLI_CHOICE="claude" ;;
	esac
fi
CLI_SUMMARY="$(model_defs "$CLI_CHOICE" summary)" || die "no model family in $MODEL_DEFS runs the $CLI_CHOICE CLI -- choose another CLI or fix the definitions file" 3
ok "CLI: $CLI_CHOICE ($CLI_SUMMARY)"
ANALYZE_TIERS_JSON="$(model_defs "$CLI_CHOICE" tiers)"
LOCAL_CORE_MODEL="$(model_defs "$CLI_CHOICE" toolloop)"

if [ "$RESOLVED_EMBEDDER" = "onnx" ]; then
	if [ ! -f "$CONFIG_FILE" ]; then
		mkdir -p "$HOME/.insrc"
		# models.tiers pins the per-role capability tiers for the chosen CLI.
		# The shaper/summariser providers are DERIVED from the tiers (core/cheap)
		# — there is no separate shaperProvider key. Any role without an explicit
		# tier resolves through the router's built-in defaults.
		cat > "$CONFIG_FILE" <<CFG
{
	"models": {
		${ANALYZE_TIERS_JSON}
		"local": {
			"host":           "http://localhost:11434",
			"embeddingModel": "nomic-ai/nomic-embed-text-v1.5",
			"embeddingDim":   768,
			"coreModel":      "${LOCAL_CORE_MODEL}",
			"charsPerToken":  3
		}
	}
}
CFG
		ok "wrote $CONFIG_FILE (ONNX embedder; $CLI_CHOICE tiers)"
	else
		if ! grep -q 'nomic-embed-text' "$CONFIG_FILE" 2>/dev/null; then
			warn "existing $CONFIG_FILE does not appear to reference the ONNX embedder"
			warn "  update embeddingModel to 'nomic-ai/nomic-embed-text-v1.5' and embeddingDim to 768"
			warn "  then: rm -rf ~/.insrc/lance && re-add repos"
		else
			log "existing $CONFIG_FILE already references ONNX embedder -- left in place"
		fi
	fi
elif [ "$RESOLVED_EMBEDDER" = "ollama" ]; then
	if [ ! -f "$CONFIG_FILE" ]; then
		mkdir -p "$HOME/.insrc"
		cat > "$CONFIG_FILE" <<CFG
{
	"models": {
		${ANALYZE_TIERS_JSON}
		"local": {
			"host":           "http://localhost:11434",
			"embeddingModel": "qwen3-embedding:0.6b",
			"embeddingDim":   1024,
			"coreModel":      "${LOCAL_CORE_MODEL}",
			"charsPerToken":  3
		}
	}
}
CFG
		ok "wrote $CONFIG_FILE (Ollama embedder; $CLI_CHOICE tiers)"
	elif grep -q 'nomic-embed-text' "$CONFIG_FILE" 2>/dev/null; then
		warn "existing $CONFIG_FILE references the ONNX embedder but you chose Ollama"
		warn "  update embeddingModel to 'qwen3-embedding:0.6b' and embeddingDim to 1024"
		warn "  then: rm -rf ~/.insrc/lance && re-add repos"
	fi
fi

# ---------------------------------------------------------------------------
# Step 5: start
# ---------------------------------------------------------------------------

CTL="$INSTALL_ROOT/scripts/daemon-ctl.sh"
if [ ! -x "$CTL" ] && [ -f "$CTL" ]; then chmod +x "$CTL" 2>/dev/null || true; fi

if [ "$FRESH_MAC_INSTALL" -eq 1 ]; then
	ACTIVATION_INTENT=idle
	if [ "$START_AFTER_INSTALL" -eq 1 ]; then ACTIVATION_INTENT=start; fi
	HELPER="$INSTALL_ROOT/out/bin/insrc-daemon-control.js"
	[ -f "$HELPER" ] || die "this daemon release does not include the macOS supervisor controller" 4
	if [ -n "$INSRC_RELEASE_BOOTSTRAP_B64" ]; then
		BRIDGE=$(mktemp -d "${TMPDIR:-/tmp}/insrc-verifier-XXXXXXXX")
		trap cleanup_install EXIT
		write_release_verifier "$BRIDGE/verifier.mjs"
		"$NODE_BIN" "$HELPER" activate-fresh "$INSTALL_ROOT" "$ACTIVATION_INTENT" "$BRIDGE/verifier.mjs"
	else
		"$NODE_BIN" "$HELPER" activate-fresh "$INSTALL_ROOT" "$ACTIVATION_INTENT"
	fi
	rm -f "$FRESH_MARKER"
elif [ "$START_AFTER_INSTALL" -eq 1 ] && [ -x "$CTL" ]; then
	log "starting daemon ..."
	INSRC_DAEMON_ROOT="$INSTALL_ROOT" "$CTL" start --skip-sync --skip-install --skip-build 2>&1 | tail -3 | while IFS= read -r line; do
		printf '   %s\n' "$line"
	done
	ok "daemon started"
else
	if [ "$START_AFTER_INSTALL" -eq 0 ]; then
		log "skipping daemon start (--no-start)"
	else
		warn "daemon-ctl.sh not found at $CTL -- skipping start step"
	fi
fi

# ---------------------------------------------------------------------------
# Step 6: next-step guidance
# ---------------------------------------------------------------------------

printf '\n%s%sinsrc daemon install complete.%s\n\n' "$C_BOLD" "$C_GREEN" "$C_RESET"

if [ "$RESOLVED_EMBEDDER" = "onnx" ]; then
	cat <<EOF
Embedder: in-process ONNX (nomic-embed-text-v1.5, 768-dim). The
model downloads to ~/.insrc/models/hf-cache on first embed call
(~140 MB, ~30 s cold).

Analyze shaper: routed to your CLI OAuth session (Claude Code
via the multi-turn insrc_analyze_step tool, or Codex CLI).
Ollama is NOT required for this mode.

To switch back to Ollama later:
- ollama pull qwen3-embedding:0.6b
- Update ~/.insrc/config.json embeddingModel to 'qwen3-embedding:0.6b' and embeddingDim to 1024.
- rm -rf ~/.insrc/lance && re-add repos.

Next steps:

EOF
else
	cat <<EOF
Embedder: Ollama (at $OLLAMA_HOST_URL).

If Ollama's embedding model isn't installed yet, pull it once:

ollama pull qwen3-embedding:0.6b     # ~700 MB
ollama pull qwen3.8:27b              # ~20 GB (optional; runs the local tool loop)

To switch to embedded ONNX later (no Ollama needed):
- Update ~/.insrc/config.json embeddingModel to 'nomic-ai/nomic-embed-text-v1.5' and embeddingDim to 768.
- rm -rf ~/.insrc/lance && re-add repos.

Next steps:

EOF
fi

cat <<EOF
1. Register the MCP tool with your CLI clients — ONCE, at user / global
   scope. Repo resolution is session-aware (the server matches its working
   directory against your registered repos), so a single global registration
   serves every repo and every concurrent session — no INSRC_REPO pin, no
   per-repo config:

claude mcp add insrc --scope user -- /bin/bash "$INSTALL_ROOT/scripts/insrc-mcp"

codex mcp add insrc -- /bin/bash "$INSTALL_ROOT/scripts/insrc-mcp"

2. Add repos + manage the daemon in the interactive TUI:

$INSTALL_ROOT/scripts/insrc          # full-screen dashboard (needs a terminal / TTY)

   Optionally put it on PATH so you can just run 'insrc':
   ln -s $INSTALL_ROOT/scripts/insrc /usr/local/bin/insrc

   In the TUI: 1-4 / Tab switch panes, q quits, ':' opens a command bar.
   - Repos pane   : press 'a' to register a repo for indexing.
   - Daemon pane  : start / stop / restart / update / backup / compact.
   - Command bar  : type e.g. 'repo add <path>', 'daemon restart',
                    'config list', 'config set <key> <value>'.

   Headless equivalents (for scripts / CI):
   $CTL status         # health check over the socket
   $CTL restart        # graceful restart
   $CTL update         # sync origin, install unless already installed, build

3. Full usage doc:

$INSTALL_ROOT/docs/daemon.md

EOF

exit 0

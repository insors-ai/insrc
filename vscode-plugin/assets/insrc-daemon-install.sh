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
INSRC_NODE_BOOTSTRAP_SHA256='d31d24d1f96882ab142e8b11128ff1c659932c44c9cd9700701163249962bc01'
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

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
INSRC_NODE_BOOTSTRAP_SHA256='65e2334fb8c96cc9e34408250e3a477580ba527ec15f288fb2a4491d0698c144'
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
ollama pull qwen3-coder:latest       # ~10 GB (optional; used by the indexer's summariser)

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

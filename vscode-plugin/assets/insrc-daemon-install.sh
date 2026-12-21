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
INSRC_NODE_BOOTSTRAP_SHA256='fdd5fb3df8de40b3ca8f0f3c0f017b5f8119eca3ce898bd64ee0d5589a047907'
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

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
INSRC_NODE_BOOTSTRAP_SHA256='6aeec7b302357d80b72591f6c47686a0055eab70bca16a6f82ee42d71949f09c'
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

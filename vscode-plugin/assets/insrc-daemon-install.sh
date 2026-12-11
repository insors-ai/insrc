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
INSRC_NODE_BOOTSTRAP_SHA256='212248ef9deb42da4a8469871ff0a0170fe8617c585cd0d63d44c9b351894ab9'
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

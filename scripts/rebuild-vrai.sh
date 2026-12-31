#!/usr/bin/env bash
set -euo pipefail

# Fast pull, rebuild, and atomic install script for Vrai on Ubuntu testing VMs.
# Keeps target/ warm so incremental rebuilds after `git pull` stay quick.

PROFILE="release"
DO_PULL=1
RUN_TESTS=0
LOCKED=0
INSTALL_DIR="${INSTALL_DIR:-$HOME/.local/bin}"

usage() {
  cat <<'EOF'
Usage: scripts/rebuild-vrai.sh [options]

Options:
  --fast, --dev       Build incremental debug binary (much faster compile on small VMs)
  --release           Build optimized release binary (default)
  --no-pull           Skip `git pull --ff-only`
  --test              Run `cargo test --workspace` before installing
  --locked            Pass `--locked` to cargo commands
  --install-dir DIR   Install destination (default: $HOME/.local/bin)
  -h, --help          Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --fast|--dev)
      PROFILE="dev"
      shift
      ;;
    --release)
      PROFILE="release"
      shift
      ;;
    --no-pull)
      DO_PULL=0
      shift
      ;;
    --test)
      RUN_TESTS=1
      shift
      ;;
    --locked)
      LOCKED=1
      shift
      ;;
    --install-dir)
      if [[ $# -lt 2 ]]; then
        echo "Error: --install-dir requires a directory path" >&2
        exit 1
      fi
      INSTALL_DIR="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

START_TS=$(date +%s)

# Verify required tools
for cmd in cargo rustc; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: '$cmd' not found. Load Rust with: source \"\$HOME/.cargo/env\"" >&2
    exit 1
  fi
done

# Resolve repository / crate root
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if git -C "$PWD" rev-parse --show-toplevel >/dev/null 2>&1; then
  REPO_ROOT="$(git -C "$PWD" rev-parse --show-toplevel)"
elif git -C "$SCRIPT_DIR" rev-parse --show-toplevel >/dev/null 2>&1; then
  REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"
else
  REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
fi

cd "$REPO_ROOT"

if [[ ! -f "Cargo.toml" ]]; then
  echo "Error: Cargo.toml not found in $REPO_ROOT" >&2
  exit 1
fi

# 1. Pull latest changes
if [[ "$DO_PULL" -eq 1 && -d ".git" ]]; then
  if ! command -v git >/dev/null 2>&1; then
    echo "Error: 'git' not found." >&2
    exit 1
  fi
  OLD_REV="$(git rev-parse --short HEAD)"
  echo "==> Pulling latest commits (current: $OLD_REV)..."
  git pull --ff-only
  NEW_REV="$(git rev-parse --short HEAD)"
  if [[ "$OLD_REV" != "$NEW_REV" ]]; then
    echo "    Updated: $OLD_REV -> $NEW_REV"
  else
    echo "    Already up to date ($NEW_REV)."
  fi
elif [[ "$DO_PULL" -eq 1 ]]; then
  echo "==> No .git directory found; skipping git pull."
fi

# 2. Opportunistic compiler/linker speedups if installed on the VM
if [[ -z "${RUSTC_WRAPPER:-}" ]] && command -v sccache >/dev/null 2>&1; then
  export RUSTC_WRAPPER="sccache"
  echo "==> Using sccache compiler cache"
fi

if [[ -z "${RUSTFLAGS:-}" ]] && command -v mold >/dev/null 2>&1 && command -v clang >/dev/null 2>&1; then
  export RUSTFLAGS="-C linker=clang -C link-arg=-fuse-ld=mold"
  echo "==> Using clang + mold fast linker"
fi

CARGO_FLAGS=(--bin vrai)
if [[ "$LOCKED" -eq 1 ]]; then
  CARGO_FLAGS+=(--locked)
fi

if [[ "$PROFILE" == "release" ]]; then
  CARGO_FLAGS+=(--release)
  BUILT_BIN="target/release/vrai"
else
  export CARGO_INCREMENTAL=1
  BUILT_BIN="target/debug/vrai"
fi

# 3. Build (and optionally test)
if [[ "$RUN_TESTS" -eq 1 ]]; then
  TEST_FLAGS=(--workspace)
  if [[ "$LOCKED" -eq 1 ]]; then
    TEST_FLAGS+=(--locked)
  fi
  echo "==> Running cargo test ${TEST_FLAGS[*]}..."
  cargo test "${TEST_FLAGS[@]}"
fi

echo "==> Building vrai ($PROFILE) using $(nproc) CPU core(s)..."
cargo build "${CARGO_FLAGS[@]}"

if [[ ! -x "$BUILT_BIN" ]]; then
  echo "Error: expected binary not found at $BUILT_BIN" >&2
  exit 1
fi

# 4. Atomic install (avoids "Text file busy" if vrai is running)
mkdir -p "$INSTALL_DIR"
DEST_BIN="$INSTALL_DIR/vrai"
TMP_BIN="$INSTALL_DIR/.vrai.tmp.$$"
install -m 0755 "$BUILT_BIN" "$TMP_BIN"
mv -f "$TMP_BIN" "$DEST_BIN"

# Quick sanity check
"$DEST_BIN" --help >/dev/null

ELAPSED=$(( $(date +%s) - START_TS ))
echo "==> Installed $DEST_BIN ($PROFILE) in ${ELAPSED}s"

case ":$PATH:" in
  *":$INSTALL_DIR:"*) ;;
  *)
    echo "Warning: $INSTALL_DIR is not in your PATH."
    echo "Add this to ~/.bashrc: export PATH=\"$INSTALL_DIR:\$PATH\""
    ;;
esac

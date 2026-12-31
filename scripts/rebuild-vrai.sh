#!/usr/bin/env bash
set -euo pipefail

# Fast pull, rebuild, and atomic install script for Vrai on Ubuntu testing VMs.
# Supports BOTH:
#   1. A standalone Rust workspace (Cargo.toml at repo root or --crate-dir)
#   2. The Vrai web-app git repo (auto-syncs src/rustCrate/files.ts into a warm cache dir)
# Keeps target/ warm so incremental rebuilds after `git pull` stay quick.

PROFILE="release"
DO_PULL=1
RUN_TESTS=0
LOCKED=0
INSTALL_DIR="${INSTALL_DIR:-$HOME/.local/bin}"
CRATE_DIR="${CRATE_DIR:-}"

usage() {
  cat <<'EOF'
Usage: scripts/rebuild-vrai.sh [options]

Options:
  --fast, --dev       Build incremental debug binary (much faster compile on small VMs)
  --release           Build optimized release binary (default)
  --no-pull           Skip `git pull --ff-only`
  --test              Run `cargo test --workspace` before installing
  --locked            Pass `--locked` to cargo commands
  --crate-dir DIR     Path to Rust workspace containing Cargo.toml
                      (defaults to repo root, ./vrai-rust-mvp, or auto-sync cache
                       $XDG_CACHE_HOME/vrai-rust-mvp when src/rustCrate/files.ts exists)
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
    --crate-dir)
      if [[ $# -lt 2 ]]; then
        echo "Error: --crate-dir requires a directory path" >&2
        exit 1
      fi
      CRATE_DIR="$2"
      shift 2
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

# Verify required Rust tools
for cmd in cargo rustc; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: '$cmd' not found. Load Rust with: source \"\$HOME/.cargo/env\"" >&2
    exit 1
  fi
done

# Resolve repository / script root
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if git -C "$PWD" rev-parse --show-toplevel >/dev/null 2>&1; then
  REPO_ROOT="$(git -C "$PWD" rev-parse --show-toplevel)"
elif git -C "$SCRIPT_DIR" rev-parse --show-toplevel >/dev/null 2>&1; then
  REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"
else
  REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
fi

cd "$REPO_ROOT"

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

# 2. Locate or sync the Rust workspace (keeps target/ warm between rebuilds)
sync_embedded_crate() {
  local dest="$1"
  local runner=()

  if [[ -x "$REPO_ROOT/node_modules/.bin/tsx" ]]; then
    runner=("$REPO_ROOT/node_modules/.bin/tsx")
  elif command -v tsx >/dev/null 2>&1; then
    runner=("tsx")
  elif command -v bun >/dev/null 2>&1; then
    runner=("bun" "-e")
  elif command -v npx >/dev/null 2>&1; then
    runner=("npx" "--no-install" "tsx")
  fi

  if [[ "${#runner[@]}" -eq 0 ]]; then
    echo "Error: Cargo.toml not found in $REPO_ROOT, and no TypeScript runner (tsx/bun) was found to export src/rustCrate/files.ts." >&2
    echo "Run 'npm install' once in $REPO_ROOT, or pass --crate-dir /path/to/vrai-rust-mvp" >&2
    exit 1
  fi

  local js_code='
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

(async () => {
  const dest = process.env.VRAI_SYNC_DEST;
  if (!dest) throw new Error("VRAI_SYNC_DEST is not set");
  const modPath = join(process.cwd(), "src/rustCrate/files.ts");
  const { RUST_CRATE_FILES } = await import(pathToFileURL(modPath).href);
  let updated = 0;
  let unchanged = 0;
  for (const file of RUST_CRATE_FILES) {
    const out = join(dest, file.path);
    mkdirSync(dirname(out), { recursive: true });
    if (existsSync(out) && readFileSync(out, "utf8") === file.content) {
      unchanged++;
      continue;
    }
    writeFileSync(out, file.content, "utf8");
    if (file.path.endsWith(".sh")) chmodSync(out, 0o755);
    updated++;
  }
  console.log("    Synced crate: " + updated + " updated, " + unchanged + " unchanged -> " + dest);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
'

  echo "==> Syncing embedded Rust crate from src/rustCrate/files.ts..."
  mkdir -p "$dest"
  if [[ "${runner[0]}" == "bun" ]]; then
    VRAI_SYNC_DEST="$dest" bun -e "$js_code"
  else
    VRAI_SYNC_DEST="$dest" "${runner[@]}" -e "$js_code" || {
      echo "Error: failed to export src/rustCrate/files.ts. Run 'npm install' once in $REPO_ROOT or pass --crate-dir DIR." >&2
      exit 1
    }
  fi
}

if [[ -n "$CRATE_DIR" ]]; then
  CARGO_DIR="$CRATE_DIR"
elif [[ -f "$REPO_ROOT/Cargo.toml" ]]; then
  CARGO_DIR="$REPO_ROOT"
elif [[ -f "$REPO_ROOT/vrai-rust-mvp/Cargo.toml" ]]; then
  CARGO_DIR="$REPO_ROOT/vrai-rust-mvp"
elif [[ -f "$REPO_ROOT/src/rustCrate/files.ts" ]]; then
  CARGO_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/vrai-rust-mvp"
  sync_embedded_crate "$CARGO_DIR"
else
  echo "Error: Cargo.toml not found in $REPO_ROOT (and no src/rustCrate/files.ts found)." >&2
  echo "Pass --crate-dir /path/to/vrai-rust-mvp" >&2
  exit 1
fi

if [[ ! -f "$CARGO_DIR/Cargo.toml" ]]; then
  echo "Error: Cargo.toml not found in $CARGO_DIR" >&2
  exit 1
fi

cd "$CARGO_DIR"

# 3. Opportunistic compiler/linker speedups if installed on the VM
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

# 4. Build (and optionally test)
if [[ "$RUN_TESTS" -eq 1 ]]; then
  TEST_FLAGS=(--workspace)
  if [[ "$LOCKED" -eq 1 ]]; then
    TEST_FLAGS+=(--locked)
  fi
  echo "==> Running cargo test ${TEST_FLAGS[*]}..."
  cargo test "${TEST_FLAGS[@]}"
fi

echo "==> Building vrai ($PROFILE) in $CARGO_DIR using $(nproc) CPU core(s)..."
cargo build "${CARGO_FLAGS[@]}"

if [[ ! -x "$BUILT_BIN" ]]; then
  echo "Error: expected binary not found at $CARGO_DIR/$BUILT_BIN" >&2
  exit 1
fi

# 5. Atomic install (avoids "Text file busy" if vrai is running)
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

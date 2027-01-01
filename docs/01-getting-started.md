# Chapter 1: Getting Started with Vrai on Linux

**Vrai** (*VeRsioning AI*) is a local-first, cryptographic version control system built in Rust. Instead of SHA-1 loose objects and mutable index locks, Vrai stores every file using **FastCDC content-defined chunking**, **Zstandard compression**, **BLAKE3 content addressing**, an embedded **`redb`** ACID B-tree, and **Ed25519-signed Zero Trust provenance**.

In this chapter, you will build and install the `vrai` binary on an Ubuntu Linux machine, create a clean repository, and verify its internal layout.

## 1.1 Prerequisites on Ubuntu

Install the C toolchain and Rust (`1.75+`):

```bash
sudo apt update
sudo apt install -y build-essential pkg-config libzstd-dev curl unzip git

curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"
rustc --version
cargo --version
```

## 1.2 Fast Build and Install After `git pull`

From the Vrai repository on your Ubuntu testing VM, use the included rebuild script to pull the latest commits, keep Cargo's `target/` cache warm for fast incremental compilation, and atomically install `~/.local/bin/vrai`:

```bash
chmod +x scripts/rebuild-vrai.sh

# Pull + incremental release build + install to ~/.local/bin/vrai
./scripts/rebuild-vrai.sh

# Faster debug build while iterating on small VMs
./scripts/rebuild-vrai.sh --fast

# Pull + run full Rust test suite + release build
./scripts/rebuild-vrai.sh --test
```

Ensure `~/.local/bin` is on your `PATH`:

```bash
export PATH="$HOME/.local/bin:$PATH"
vrai --help
```

Example output:

```text
VeRsioning AI: cryptographic solo-dev VCS

Usage: vrai <COMMAND>

Commands:
  init      Initialize a local .vrai repository (redb + sharded BLAKE3 CAS)
  status    Show HEAD commit, working-tree changes (M/A/D), DAG count, and stored chunk count
  diff      Show line diff of working-tree changes vs HEAD (or diff a commit with --rev)
  restore   Reverse uncommitted edits by restoring file(s) or the whole tree from HEAD or --rev
  revert    Reverse a committed change by restoring its parent tree and recording a signed revert commit
  ingest    Ingest a file, directory, or entire working tree (default ".") including empty files/dirs
  commit    Snapshot the working tree and create a signed commit with Zero Trust provenance
  describe  Change the commit message of HEAD (preserves change_id, tree, and attestations)
  amend     Amend HEAD with current working-tree edits (and optional new -m message)
  verify    Validate a commit's Ed25519 signature, Merkle tree hash, CAS chunks, and attestations
  attest    Attach a role-signed validation attestation (compiler, sonarqube, rag-review, human)
  show      Show commit metadata, tracked files, signature status, and attestations
  log       Show commit DAG from HEAD backwards with provenance verification state
  audit     Print immutable audit log entries
  fsck      Run full Merkle integrity & Ed25519 signature audit across the whole repository
```

## 1.3 Basic Test 1: Initialize an Empty Repository

Create a fresh sandbox directory and initialize Vrai:

```bash
mkdir -p ~/vrai-lab && cd ~/vrai-lab
vrai init
```

Expected output:

```text
Initialized .vrai/store.redb and .vrai/objects/
```

Inspect what `vrai init` created on disk:

```bash
ls -la .vrai
```

Expected structure:

- `.vrai/store.redb` — Embedded pure-Rust ACID database holding commits, file manifests, `HEAD` reference, and the immutable audit log.
- `.vrai/objects/` — Sharded BLAKE3 content-addressable chunk store (`<2-hex>/<64-hex-blake3>.zst`).
- `.vrai/signing.key` — Local Ed25519 private signing key used to sign every commit's provenance envelope.

> **Security Tip:** Never copy or commit `.vrai/signing.key`. Vrai's built-in secret denylist automatically blocks `.vrai/` from ever being ingested.

Check the initial repository status:

```bash
vrai status
```

Expected output:

```text
HEAD:   a83f1c90e4b2 (change root0000) — init: empty vrai repository
TREE:   0 files, 0 dirs tracked
DAG:    1 commits · 0 unique BLAKE3 chunks
WORK:   clean (no uncommitted changes)
```

Verify the empty root commit signature right away:

```bash
vrai verify @
```

Expected output:

```text
Verify a83f1c90e4b2 (change root0000) -> [VALID]
  signature=OK  tree_hash=OK  manifests=OK  chunks=OK
  attestations: 0 valid, 0 invalid
```

Your local cryptographic repository is initialized and ready for real files and directories.

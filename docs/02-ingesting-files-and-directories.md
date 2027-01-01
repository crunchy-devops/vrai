# Chapter 2: Ingesting Files, Empty Files, Empty Directories, and Binaries

Unlike Git—which ignores empty directories unless you add dummy `.gitkeep` files and requires Git LFS for large binaries—Vrai natively tracks:

- Regular source and text files
- Empty (0-byte) placeholder files
- Empty directories (stored as zero-chunk directory manifests with a trailing `/`)
- Large binary files (sliced via **FastCDC** rolling hashes and compressed with **zstd**)

No separate workspace setup is required; `vrai ingest .` walks your repository root recursively while respecting `.vrignore` and the built-in secret blocker.

## 2.1 Basic Test 2: Ingest a Mixed Directory Tree

Inside `~/vrai-lab`, create nested files, an empty file, and empty directories:

```bash
cd ~/vrai-lab
mkdir -p src empty-dir nested/deep-empty
printf 'fn main() {\n    println!("hello vrai");\n}\n' > src/main.rs
printf '# Vrai Lab\n' > README.md
touch empty.txt
```

Check how Vrai sees the uncommitted working tree before ingesting:

```bash
vrai status
```

Expected output:

```text
HEAD:   a83f1c90e4b2 (change root0000) — init: empty vrai repository
TREE:   0 files, 0 dirs tracked
DAG:    1 commits · 0 unique BLAKE3 chunks
WORK:   uncommitted changes vs HEAD:
  A  README.md
  A  empty-dir/
  A  empty.txt
  A  nested/
  A  nested/deep-empty/
  A  src/
  A  src/main.rs
```

Ingest the entire working tree recursively:

```bash
vrai ingest .
```

Expected output:

```text
Ingested . -> 3 files (1 empty), 4 dirs (2 empty)
```

Notice the counts:
- **3 files (1 empty)**: `README.md`, `src/main.rs`, and `empty.txt` (0 bytes).
- **4 dirs (2 empty)**: `src/`, `nested/`, `empty-dir/`, and `nested/deep-empty/`.

## 2.2 Basic Test 3: Commit the Full Tree Snapshot

`vrai commit` snapshots the entire working tree into a deterministic Merkle `tree_hash`, signs the provenance envelope with Ed25519, and advances `HEAD`:

```bash
vrai commit -m "feat: initial project skeleton" --agent human:dev --verify passed
```

Expected output:

```text
Committed 4b9e21c07d11 [PASSED] — 3 files (1 empty), 4 dirs (2 empty)
```

Inspect every tracked entry inside the commit with `vrai show @`:

```bash
vrai show @
```

Expected output:

```text
commit  4b9e21c07d11...
change  9f31c4a2e801
tree    71c0a8d4b92e...
author  human:dev
message feat: initial project skeleton
sig     [SIG OK]
verify  Passed
tree entries (7):
  84f91a0c321b  README.md
  1a2b3c4d5e6f  empty-dir/
  e3b0c44298fc  empty.txt
  4d9f12a87c30  nested/
  9c7e21b04a11  nested/deep-empty/
  5f0a83c192d4  src/
  2c81b9d40e7a  src/main.rs
```

Because empty directories are stored as zero-chunk manifests (`is_dir: true`, `chunks: []`), they participate in the commit's cryptographic Merkle `tree_hash` without consuming CAS storage blocks.

## 2.3 Basic Test 4: Binary Deduplication with FastCDC

Generate a 256 KB binary file, commit it, then patch a few bytes in the middle to verify chunk reuse:

```bash
mkdir -p assets
dd if=/dev/urandom of=assets/model.bin bs=1024 count=256 status=none
vrai commit -m "feat: add 256KB model weights"
vrai status
```

Record the unique chunk count shown on the `DAG:` line (for example, `18 unique BLAKE3 chunks`). Now overwrite 16 bytes in the middle of the binary without shifting surrounding content:

```bash
printf 'VRAI-PATCH-0001!' | dd of=assets/model.bin bs=1 seek=131072 conv=notrunc status=none
vrai commit -m "perf: patch 16 bytes in model.bin"
vrai status
```

Only the single FastCDC chunk spanning offset `131072` is newly compressed and written under `.vrai/objects/`; every untouched chunk is deduplicated automatically by its BLAKE3 hash.

Verify the whole store:

```bash
vrai fsck
```

Expected output:

```text
fsck: 19 chunks verified, 4 commits verified (0 bad signatures)
```

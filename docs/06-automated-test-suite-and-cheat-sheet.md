# Chapter 6: Automated Rust Test Suite and CLI Cheat-Sheet

Every workflow demonstrated in Chapters 1–5 is backed by automated Rust integration tests inside `crates/vcs-core/tests/`. Running them ensures that storage, hashing, ignore guards, and cryptographic gates never regress after a code change.

## 6.1 Running the Full Automated Test Suite

From your Vrai Rust crate workspace (or via `./scripts/rebuild-vrai.sh --test`):

```bash
# Run all unit and integration tests across the workspace
cargo test --workspace
```

Or run individual integration test suites by scenario:

```bash
# 1. Recursive ingestion of nested files, empty files, empty dirs, .vrignore & secret blocking
cargo test --test ingest_tree

# 2. Everyday CLI operations: status, diff, restore, amend, describe, verify, attest & revert
cargo test --test basic_workflow

# 3. 3-layer ignore rules, hard secret denylist, inline secret scan & protected governance paths
cargo test --test ignore_and_secrets

# 4. Option B multi-attestations[], SonarQube thresholds, Pinerung UML rules & channel gates
cargo test --test branchless_training

# 5. FastCDC chunk deduplication unit test
cargo test small_binary_mutation_reuses_most_chunks
```

Example passing output:

```text
running 1 test
test everyday_diff_restore_amend_describe_verify_and_revert ... ok

test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
```

## 6.2 One-Page Vrai CLI Reference

| Task | Command | Notes |
| :--- | :--- | :--- |
| **Initialize repo** | `vrai init` | Creates `.vrai/store.redb`, `.vrai/objects/`, `.vrai/signing.key` |
| **Check working status** | `vrai status` | Shows `HEAD`, tracked counts, `M`/`A`/`D` changes, and blocked secrets |
| **Ingest whole tree** | `vrai ingest .` | Recursively ingests files, 0-byte files, and empty dirs (applies `.vrignore` + secret guard) |
| **Ingest single path** | `vrai ingest <path>` | Ingests one file or one directory |
| **Diff working edits** | `vrai diff [path]` | Concise line diff against `HEAD` (optional file/folder filter) |
| **Diff a past commit** | `vrai diff --rev <ref> [path]` | Diffs `<ref>` against its parent commit |
| **Undo uncommitted edit** | `vrai restore <path>` | Restores file(s) from `HEAD` (`vrai restore .` restores all; add `--rev @^` for parent) |
| **Undo committed change** | `vrai revert @` | Restores parent tree on disk and creates a signed revert commit |
| **Create signed commit** | `vrai commit -m "msg"` | Snapshots full tree and signs provenance with Ed25519 |
| **Amend `HEAD` commit** | `vrai amend [-m "msg"]` | Folds working edits into `HEAD` while preserving `change_id` and parent |
| **Change commit message** | `vrai describe -m "new msg"` | Rewords `HEAD` and re-signs; keeps `change_id`, `tree_hash`, and valid attestations |
| **Inspect a commit** | `vrai show [ref]` | Prints hashes, signature status, attestations, and full tree entries |
| **Verify a commit** | `vrai verify [ref]` | Checks Ed25519 signature, `tree_hash`, manifests, CAS chunks, and attestations |
| **Attach attestation** | `vrai attest <role> @ --status passed -s "note"` | Roles: `compiler`, `sonarqube`, `rag-review`, `human` (distinct per-role keys) |
| **View commit history** | `vrai log --graph -n 20` | Walks ancestry from `HEAD` backwards with `[SIG OK]` and attestation count |
| **Inspect audit trail** | `vrai audit --limit 15` | Lists immutable timestamped repository events |
| **Full repo integrity** | `vrai fsck` | Verifies every BLAKE3 chunk and every commit signature in the database |

## 6.3 Revision Shorthands

Anywhere a command accepts `<ref>` or `--rev`, you can pass:

- `@` or `HEAD` — current commit
- `@^`, `HEAD^`, or `HEAD~1` — immediate parent of `HEAD`
- `<commit-id-prefix>` — unique prefix of the BLAKE3 commit hash (for example `58f3a1c2`)
- `<change-id-prefix>` — unique prefix of the stable `change_id` (for example `b410e729`)

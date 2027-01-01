# Vrai — VeRsioning AI

**Vrai** (short for *VeRsioning AI*) is a local-first, cryptographic version control system designed for Linux and built in Rust. It replaces legacy SHA-1 loose-file Git assumptions with a high-concurrency architecture suited for both solo developers and fleets of AI coding agents.

## Why Vrai?

Traditional version control proves *what* changed and roughly *who* claimed to push it. When AI agents generate code, diagrams, or compiled binaries at scale, that leaves two gaps:

1. **Fragile Working Trees & Binary Bloat**: Rebases leave detached-HEAD states, and large files (`.uml`, `.exe`, model weights) need bolted-on extensions like Git LFS.
2. **Unverified Provenance**: A standard commit does not cryptographically bind the agent identity, prompt hash, tool-call trace, and compiler/test verification result to the commit node.

Vrai closes both gaps by treating every change as a BLAKE3-addressed, FastCDC-chunked object inside a lock-free Directed Acyclic Graph (DAG) with mandatory signed provenance—turning version control itself into a **Zero Trust verification gate**.

## Core Architecture

| Layer | Solo Monolith Mode (MVP) | Federated Multi-Agent Server |
| :--- | :--- | :--- |
| **Hashing & CAS** | BLAKE3 (SIMD Merkle parallelism) | BLAKE3 |
| **Large File Chunking** | Native FastCDC + Zstandard (`zstd`) | Native FastCDC + Zstandard (`zstd`) |
| **DAG & Audit Metadata** | Embedded `redb` (pure-Rust ACID B-tree) | PostgreSQL (MVCC + indexing) |
| **Chunk / Blob Store** | Local sharded `.vrai/objects/<aa>/<hash>.zst` | S3-compatible (MinIO / Cloudflare R2) |
| **CLI & Transport** | `clap` v4 in-process calls | `tonic` (gRPC) + HTTP/3 |
| **Concurrency** | Lock-free optimistic transactions | Distributed MVCC + actor queues |

### Key Concepts

- **Lock-Free Working Copy (Jujutsu-style `@`)**: Every workspace edit is automatically snapshotted as an anonymous commit in the DAG. Conflicts are stored as first-class resolvable tree objects rather than leaving a corrupted index or detached-HEAD limbo.
- **Native Binary Deduplication**: FastCDC slices source files, UML diagrams, and multi-hundred-megabyte binaries into variable-sized chunks using rolling Gear hashes. Small edits only store the modified chunks.
- **Zero Trust Signed Provenance**: Each commit carries a signed envelope binding `change_id`, `parents`, `tree_hash`, `agent_id`, `prompt_hash`, `tool_trace`, and `verification` (`passed`, `failed`, `unverified`). Tampering with any field invalidates the signature during `vrai verify` or `vrai fsck`.

## Zero Trust Judge-of-Law (Option B in Option A Footprint)

Vrai implements **Option B's multi-attestation data model inside Option A's local-first footprint**. Instead of a single mutable verification string, every commit carries a post-commit list of signed **`attestations[]`** bound to the exact `tree_hash`:

| Role | Default Signer | Responsibility |
| :--- | :--- | :--- |
| `compiler` | `ci:cargo-runner` | Deterministic build and test suite result |
| `sonarqube` | `scanner:sonarqube-10.6` | Docker SonarQube quality-gate thresholds + BLAKE3 JSON report hash |
| `rag-review` | `agent:pinerung-rag-reviewer` | Checks changes against PO/Team-validated Pinerung UML diagrams & patterns + `guidelinesTreeHash` |
| `human` | `human:product-owner` | Final Product Owner sign-off *only after* automated judges pass |

**Separation of duties**: each role signs with its own independent cryptographic key (`BLAKE3` KDF-derived per-role keys in the browser console; distinct Ed25519 keys in the Rust crate). Adding post-commit attestations never mutates the commit `id` or original envelope signature.

### Policy Gate (`policy.toml`)

A compact `policy.toml` file declares which attestations each channel requires plus SonarQube quality-gate thresholds and the Pinerung UML guidelines directory:

- `incoming` — accepts untrusted anonymous/agent runs (`required = []`)
- `verified` — requires `["compiler", "sonarqube", "rag-review"]`, distinct signers, valid signatures, and zero unresolved conflicts
- `main` — requires `["compiler", "sonarqube", "rag-review", "human"]`, distinct signers, valid signatures, and zero unresolved conflicts

### Judge of Law for PRs, Merges & Conflicts

Before a human reviewer is ever pulled into a PR, merge, or conflict resolution, Vrai evaluates two automated judges:

1. **SonarQube Quality-Gate Thresholds** (Pinerung Docker images `sonarqube:10.6-community` and `sonarsource/sonar-scanner-cli:5.0.1`):
   - `max_bugs = 0`
   - `max_vulnerabilities = 0`
   - `max_security_hotspots = 0`
   - `min_coverage = 80.0`
   - `max_duplication = 3.0`
   - `quality_gate = "OK"`
2. **Pinerung UML Diagrams & Design Patterns** (`docs/pinerung-uml/micro-requirements.uml` and `docs/pinerung-uml/patterns.md`), validated by the **Product Owner and Team**.

> **Note**: Inside the browser testing console, SonarQube scans are *simulated* against the pinned Pinerung Docker container versions, generating real threshold evaluations and BLAKE3-hashed JSON reports stored in the chunk store. For real container execution on Linux, see [`install.md`](./install.md).

## Quick Start

### In the Browser Testing Console

- Inspect the demo workspace: `vrai status`, `vrai log --graph`, `vrai fsck`
- Inspect policy rules and attestations: `vrai policy`, `vrai attestations`
- Create a truly empty repository (0 files, 0 chunks, 1 empty root commit):
  ```bash
  vrai init --empty my-repo
  ```
- Test FastCDC binary deduplication:
  ```bash
  vrai ingest bin/model.bin --size 128
  vrai mutate bin/model.bin
  vrai chunks bin/model.bin
  ```
- Run simulated Docker SonarQube & Pinerung UML RAG review attestations:
  ```bash
  vrai sonar-scan @ pass
  vrai rag-review @ pass
  vrai attest human @ passed --signer human:product-owner
  ```
- Simulate and resolve a multi-agent conflict:
  ```bash
  vrai conflict-demo
  vrai resolve src/auth.rs combined
  ```
- Test Zero Trust tamper detection:
  ```bash
  vrai tamper main
  vrai verify main
  vrai fsck
  ```

## Branchless DAG Primitives & Pinerung Training Test

Vrai avoids heavy Git-style branches that lock your working tree or create detached-`HEAD` states. Instead, the DAG stays anonymous by default and layers lighter primitives on top of `redb` + FastCDC + BLAKE3:

- **Stable `change_id`**: Tracks one logical intent across rewrites, rebases, and verification re-signs even as the content-addressed BLAKE3 `commit_id` changes.
- **Bookmarks (`vrai bookmark`)**: O(1) mutable pointers (`name -> commit_id`). `vrai branch` aliases directly to bookmarks for Git familiarity.
- **Per-Agent Workspaces (`vrai workspace`)**: Isolated pointers (`ws:lr-tuner`, `ws:fp8-quant`) sharing immutable FastCDC chunks on disk with zero branch locks.
- **Policy-Gated Channels (`vrai channels` / `vrai promote`)**: Enforces `policy.toml` quorum, distinct signer keys, SonarQube thresholds, Pinerung UML review, and zero unresolved conflicts.

Run the end-to-end **Pinerung training model test** directly in the console (or click **05. Pinerung Zero Trust DAG**):

```bash
vrai training-demo
vrai policy
vrai attestations
vrai channels
vrai workspace
vrai chunks training/weights.bin
```

The demo seeds `pinerung-training` with `policy.toml`, `docker-compose.sonarqube.yml`, `sonar-project.properties`, `docs/pinerung-uml/{micro-requirements.uml,patterns.md}`, and `training/{config.yaml,dataset_manifest.json,train.py,weights.bin}` — proving:

- `ws:lr-tuner` fails SonarQube (`bugs=2`, `coverage=61.2%`) and is blocked *before* human review.
- `ws:fp8-quant` passes `compiler`, `sonarqube`, and `rag-review` and promotes to `verified`.
- `main` stays blocked until the Product Owner signs the `human` attestation, then promotes cleanly.

In the exported Rust crate, run the matching integration test:

```bash
cargo test --test branchless_training
```

## Ignore Rules (`.vrignore`), Secret Blocking & `skills.md` Governance

Because Vrai auto-snapshots working-copy changes into a lock-free DAG, it enforces a **3-layer ingestion and governance guard**:

1. **Immutable Zero Trust Secret Denylist & Content Scanner** (cannot be overridden even if an agent edits `.vrignore`): hard-blocks `.vrai/**`, `.env*`, `*.key`, `*.pem`, credentials, and inline leaked tokens (`SONAR_TOKEN=squ_...`, PEM private keys, `AKIA...`, `ghp_...`) before any bytes reach the BLAKE3 chunk store.
2. **Repo-Tracked `.vrignore`**: skips ephemeral build caches and logs (`target/`, `node_modules/`, `__pycache__/`, `*.log`, `*.o`) while keeping large binaries (`training/weights.bin`, `*.uml`) tracked natively via FastCDC + `zstd`.
3. **Protected Governance Paths (`skills.md`, `.vrignore`, `policy.toml`, `docs/pinerung-uml/**`)**: tracked inside the DAG for exact behavioral provenance, and protected so any modification automatically requires a signed `human` (PO) attestation before promotion to `verified` or `main`.

Run the interactive **Ignore, Secrets & `skills.md` training demo** in the console (or click **06. Ignore, Secrets & skills.md**):

```bash
vrai ignore-demo
vrai ignore
vrai ignore-check .env
vrai ignore-check skills/pinerung-coder/skills.md
```

Or run the matching Rust integration test:

```bash
cargo test --test ignore_and_secrets
```

### On Linux (Rust MVP Crate & Docker SonarQube)

Click **Download Crate** in the app header to export `vrai-rust-mvp.zip` (including `.vrignore`, `skills/pinerung-coder/skills.md`, `policy.toml`, `docker-compose.sonarqube.yml`, `sonar-project.properties`, and `docs/pinerung-uml/`), then see [`install.md`](./install.md) for Linux build, installation, and SonarQube container instructions.

### Practical Guide & Leanpub Manuscript (`docs/`)

Step-by-step hands-on CLI test labs and Leanpub-ready Markdown chapters (`Book.txt` + Chapters 1–6) live in [`docs/`](./docs/README.md).

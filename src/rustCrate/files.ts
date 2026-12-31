import JSZip from 'jszip';

export interface CrateFile {
  path: string;
  language: 'toml' | 'rust' | 'markdown' | 'yaml' | 'properties' | 'uml' | 'bash';
  summary: string;
  content: string;
}

export const RUST_CRATE_FILES: CrateFile[] = [
  {
    path: 'Cargo.toml',
    language: 'toml',
    summary: 'Cargo workspace root tying vcs-core and vrai-cli together.',
    content: `[workspace]
members = ["crates/vcs-core", "crates/vrai-cli"]
resolver = "2"

[workspace.package]
version = "0.1.0"
edition = "2021"
license = "Apache-2.0"

[workspace.dependencies]
anyhow = "1.0"
blake3 = "1.5"
clap = { version = "4.5", features = ["derive"] }
ed25519-dalek = { version = "2.1", features = ["rand_core"] }
fastcdc = "3.1"
hex = "0.4"
rand = "0.8"
redb = "2.1"
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"
thiserror = "1.0"
zstd = "0.13"
`,
  },
  {
    path: 'README.md',
    language: 'markdown',
    summary: 'What Vrai is, Option B multi-attestation architecture, policy.toml gates, Pinerung UML judge-of-law, Docker SonarQube, and training test.',
    content: `# Vrai — VeRsioning AI

**Vrai** (*VeRsioning AI*) is a local-first, cryptographic version control system designed for Linux and built in Rust. It replaces legacy SHA-1 loose-file Git assumptions with a high-concurrency engine built for both solo developers and fleets of AI coding agents.

## Why Vrai?

Conventional version control only proves *what* changed and roughly *who* claimed to push it. Vrai treats every change as a BLAKE3-addressed, FastCDC-chunked object inside a lock-free Directed Acyclic Graph (DAG) with mandatory signed provenance—turning version control itself into a **Zero Trust verification gate**.

- **BLAKE3 CAS**: Cryptographically secure, SIMD Merkle-tree parallelism for gigabytes-per-second hashing.
- **FastCDC + Zstandard (\`zstd\`)**: Native variable-size chunking for source files, UML diagrams, and large binaries (no Git LFS hacks).
- **Embedded \`redb\`**: Pure-Rust ACID B-tree for DAG metadata, file manifests, and immutable audit logs.
- **Lock-Free Working Copy**: Jujutsu-style anonymous \`@\` snapshots and first-class resolvable conflict tree objects (no detached-HEAD limbo).
- **Multi-Attestation Provenance (Ed25519)**: Option B's signed \`attestations[]\` data model inside Option A's local-first footprint.

## Zero Trust Judge-of-Law (Option B in Option A Footprint)

Instead of a single mutable verification string, every commit carries a post-commit list of independently signed **\`attestations[]\`** bound to the exact \`tree_hash\`:

| Role | Default Signer | Purpose |
| :--- | :--- | :--- |
| \`compiler\` | \`ci:cargo-runner\` | Deterministic build & test suite pass |
| \`sonarqube\` | \`scanner:sonarqube-10.6\` | Docker SonarQube quality-gate thresholds + BLAKE3 report hash |
| \`rag-review\` | \`agent:pinerung-rag-reviewer\` | Validates diff against PO/Team-validated Pinerung UML rules + \`guidelinesTreeHash\` |
| \`human\` | \`human:product-owner\` | Final Product Owner sign-off *after* automated judges pass |

**Separation of duties**: each role uses its own distinct Ed25519 signing key (in the browser console, BLAKE3 KDF-derived per-role keys).

Promotion policy lives in \`policy.toml\`:

- \`incoming\` — accepts untrusted anonymous/agent runs (\`required = []\`).
- \`verified\` — requires \`["compiler", "sonarqube", "rag-review"]\` with distinct signers and zero unresolved conflicts.
- \`main\` — requires \`["compiler", "sonarqube", "rag-review", "human"]\` with distinct signers.

**PR, Merge & Conflict Law**: before a human is ever paged to review a PR, merge, or conflict resolution, the **judge of law** is:
1. **SonarQube quality-gate thresholds** (\`sonarqube:10.6-community\` + \`sonarsource/sonar-scanner-cli:5.0.1\`: \`bugs=0\`, \`vulnerabilities=0\`, \`hotspots=0\`, \`coverage>=80%\`, \`duplication<=3%\`, gate \`OK\`).
2. **Pinerung UML diagrams & design patterns** (\`docs/pinerung-uml/micro-requirements.uml\` and \`docs/pinerung-uml/patterns.md\`), validated by the **Product Owner and Team**.

## Monolith vs Server Topology

All core operations live inside \`crates/vcs-core\` behind the strict \`ObjectStore + DagStore + AuditLog\` traits:

| Layer | Solo Monolith (MVP) | Federated Server |
| :--- | :--- | :--- |
| Metadata & DAG | Embedded \`redb\` | PostgreSQL (MVCC) |
| Chunk / Blob Store | Sharded \`.vrai/objects/\` | S3-compatible (MinIO / R2) |
| Transport | In-process CLI (\`clap\` v4) | \`tonic\` gRPC + HTTP/3 |

## Build & Quick Start on Linux

See [\`install.md\`](./install.md) for Linux toolchain and Docker SonarQube setup.

\`\`\`bash
cargo test --workspace
cargo build --release
mkdir ~/my-project && cd ~/my-project
/path/to/vrai init
/path/to/vrai status
/path/to/vrai ingest ./model.bin
/path/to/vrai commit -m "feat: add verified engine" --agent agent:rust-coder-01 --verify passed
/path/to/vrai log --graph
/path/to/vrai fsck
\`\`\`

## Branchless DAG & Pinerung Training Test

Vrai avoids heavy Git-style branches that lock the working directory, layering \`change_id\`, bookmarks, per-agent workspaces (\`ws:lr-tuner\`, \`ws:fp8-quant\`), and gated channels (\`incoming\` -> \`verified\` -> \`main\`) over shared FastCDC chunks.

Run the Option B multi-attestation & Pinerung UML training integration test (\`crates/vcs-core/tests/branchless_training.rs\`):

\`\`\`bash
cargo test --test branchless_training
\`\`\`

## Ignore Rules (\`.vrignore\`), Secret Blocking & \`skills.md\` Governance

- **Layer 1 (Hard Secret Denylist + Content Scan)**: Always blocks \`.env*\`, \`.vrai/**\`, \`*.key\`, \`*.pem\`, credentials, and inline tokens (\`SONAR_TOKEN=squ_...\`, PEM keys, \`AKIA...\`) — cannot be overridden by \`.vrignore\`.
- **Layer 2 (\`.vrignore\`)**: Skips ephemeral build caches (\`target/\`, \`node_modules/\`, \`*.log\`, \`*.o\`) while keeping versioned binaries (\`training/weights.bin\`) deduplicated via FastCDC + \`zstd\`.
- **Layer 3 (Protected Governance Paths)**: Edits to \`policy.toml\`, \`.vrignore\`, \`docs/pinerung-uml/**\`, or \`skills/**\` (\`skills/pinerung-coder/skills.md\`) require a signed \`human\` (PO) attestation.

Run the ignore & secret-blocking integration test:

\`\`\`bash
cargo test --test ignore_and_secrets
\`\`\`
`,
  },
  {
    path: 'install.md',
    language: 'markdown',
    summary: 'Step-by-step Linux prerequisites, build, install, Docker SonarQube 10.6 setup, and troubleshooting guide.',
    content: `# Installing Vrai on Linux

## 1. Prerequisites

- Linux x86_64 or arm64 (Ubuntu, Debian, Fedora, Arch, Alpine, WSL2)
- Rust toolchain (1.75+, 2021 edition) via \`rustup\`
- C compiler & \`pkg-config\`
- Docker Engine + Compose v2 (optional, for real local SonarQube scans)

\`\`\`bash
# Debian / Ubuntu
sudo apt update
sudo apt install -y build-essential pkg-config curl unzip

# Install Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"
\`\`\`

## 2. Get, Extract, Test, and Build the Crate

In Rust, a **crate** is simply a software package or project. If you need a fresh copy of \`vrai-rust-mvp.zip\`:

1. **Open or start the Vrai web app** — use the hosted browser preview, or run locally (requires Node.js):
   \`\`\`bash
   npm install
   npm run dev
   # open http://localhost:3000
   \`\`\`
2. Click the green **Download Crate** button in the top-right corner of the header bar (or the download icon in the **Rust Crate** tab) to save \`vrai-rust-mvp.zip\`.

Then extract, test, and build:

\`\`\`bash
unzip vrai-rust-mvp.zip
cd vrai-rust-mvp
cargo test --workspace
cargo build --release --bin vrai
\`\`\`

## 3. Install Binary

\`\`\`bash
# User-local install
mkdir -p ~/.local/bin
cp target/release/vrai ~/.local/bin/vrai
chmod +x ~/.local/bin/vrai
export PATH="$HOME/.local/bin:$PATH"

# Or system-wide
sudo install -m 0755 target/release/vrai /usr/local/bin/vrai
\`\`\`

Verify:

\`\`\`bash
vrai --help
\`\`\`

## 4. Create an Empty Repository

\`\`\`bash
mkdir ~/my-project && cd ~/my-project
vrai init
vrai status
\`\`\`

This creates:
- \`.vrai/store.redb\` — embedded ACID B-tree for commits, manifests, refs, and audit log
- \`.vrai/objects/\` — sharded BLAKE3 chunk store (\`<2-hex>/<hash>.zst\`)
- \`.vrai/signing.key\` — local Ed25519 private signing key for commit provenance

Ingest the whole working tree (nested files, empty files, and empty directories) and commit it (no workspace required):

\`\`\`bash
vrai ingest .
vrai commit -m "feat: initial snapshot" --agent human:dev --verify passed
vrai status
\`\`\`

## 5. Run Pinerung SonarQube Docker Stack

The exported workspace includes \`docker-compose.sonarqube.yml\`, \`sonar-project.properties\`, and \`policy.toml\` pinned to Pinerung's container versions:

- Server: \`sonarqube:10.6-community\`
- Scanner: \`sonarsource/sonar-scanner-cli:5.0.1\`

Start SonarQube:

\`\`\`bash
docker compose -f docker-compose.sonarqube.yml up -d sonarqube
\`\`\`

Wait until healthy (\`http://localhost:9000\`), log in (default \`admin\` / \`admin\`), change the password, and create a project token for \`pinerung-vrai-training\`.

Run the scanner:

\`\`\`bash
export SONAR_TOKEN="squ_your_token_here"
docker compose -f docker-compose.sonarqube.yml --profile scan run --rm sonar-scanner
\`\`\`

Verify the Pinerung training policy gate test:

\`\`\`bash
cargo test --test branchless_training
\`\`\`

## 6. Quick Rebuild After \`git pull\` (Ubuntu VM)

\`\`\`bash
chmod +x scripts/rebuild-vrai.sh
./scripts/rebuild-vrai.sh          # pull + incremental release build + install
./scripts/rebuild-vrai.sh --fast   # pull + fast incremental debug build
./scripts/rebuild-vrai.sh --test   # pull + cargo test --workspace + release build
\`\`\`

When run inside the web-app git repo (without a root \`Cargo.toml\`), it auto-syncs \`src/rustCrate/files.ts\` into \`~/.cache/vrai-rust-mvp\` without invalidating unchanged files, or you can pass \`--crate-dir /path/to/vrai-rust-mvp\`.

## 7. Troubleshooting

- **Missing linker \`cc\`**: Install \`build-essential\` (Debian/Ubuntu) or \`gcc\` (Fedora/Arch).
- **\`zstd\` compile error**: Install \`pkg-config\` and \`libzstd-dev\`.
- **\`vrai: command not found\`**: Confirm \`~/.local/bin\` (or \`/usr/local/bin\`) is in \`$PATH\`.
- **SonarQube exits on Linux**: Check \`vm.max_map_count\` (\`sudo sysctl -w vm.max_map_count=262144\`) if Elasticsearch bootstrap fails.
- **\`npm error code ERESOLVE\` (esbuild / vite)**: Ensure \`package.json\` uses \`"esbuild": "^0.28.0"\` (matching \`vite@8.4.6\` and \`tsx@4.21.0\`), or on an older copy run \`npm install --legacy-peer-deps\`.
`,
  },
  {
    path: 'crates/vcs-core/Cargo.toml',
    language: 'toml',
    summary: 'Core engine crate dependencies.',
    content: `[package]
name = "vcs-core"
version.workspace = true
edition.workspace = true
license.workspace = true

[dependencies]
anyhow.workspace = true
blake3.workspace = true
ed25519-dalek.workspace = true
fastcdc.workspace = true
hex.workspace = true
rand.workspace = true
redb.workspace = true
serde.workspace = true
serde_json.workspace = true
thiserror.workspace = true
zstd.workspace = true
`,
  },
  {
    path: 'crates/vcs-core/src/lib.rs',
    language: 'rust',
    summary: 'Public module exports and high-level VraiRepository façade.',
    content: `pub mod blake3_cas;
pub mod dag;
pub mod fastcdc_chunker;
pub mod ignore;
pub mod provenance;
pub mod redb_store;
pub mod storage;

use anyhow::{Context, Result};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use blake3_cas::LocalCasStore;
use dag::{DagCommit, FileManifest};
use fastcdc_chunker::slice_fastcdc;
use ignore::{evaluate_ingestion, IngestionDecision};
use provenance::{ProvenanceEnvelope, SigningIdentity, VerificationStatus};
use redb_store::RedbStore;
use storage::{AuditEntry, AuditLog, DagStore, ObjectStore};

const DEFAULT_VRIGNORE: &[&str] = &[
    "target/",
    "node_modules/",
    "__pycache__/",
    ".scannerwork/",
    "*.log",
    "*.tmp",
    "*.o",
    ".DS_Store",
];

/// Summary returned by recursive working-tree or directory ingestion.
#[derive(Debug, Clone, Default)]
pub struct IngestSummary {
    pub files_ingested: usize,
    pub empty_files: usize,
    pub dirs_recorded: usize,
    pub empty_dirs: usize,
    pub ignored: Vec<String>,
    pub blocked: Vec<String>,
    pub tree: BTreeMap<String, String>,
}

/// Solo-developer monolith repository wiring LocalCasStore + RedbStore.
pub struct VraiRepository {
    pub root: PathBuf,
    pub cas: LocalCasStore,
    pub db: RedbStore,
    pub identity: SigningIdentity,
}

impl VraiRepository {
    pub fn init(root: impl AsRef<Path>) -> Result<Self> {
        let root = root.as_ref().to_path_buf();
        let meta = root.join(".vrai");
        fs::create_dir_all(meta.join("objects"))?;

        let cas = LocalCasStore::open(meta.join("objects"))?;
        let db = RedbStore::open(meta.join("store.redb"))?;
        let key_path = meta.join("signing.key");
        let identity = SigningIdentity::load_or_generate(&key_path)?;

        let repo = Self { root, cas, db, identity };
        if repo.db.head_commit()?.is_none() {
            let empty_tree = BTreeMap::new();
            let tree_hash = dag::compute_tree_hash(&empty_tree);
            let prov = repo.identity.sign_commit(
                "root00000000",
                &[],
                &tree_hash,
                "human:dev",
                "init: empty vrai repository",
                "human:dev",
                &blake3::hash(b"vrai init").to_hex()[..16],
                vec!["vrai.init".into()],
                VerificationStatus::Passed,
                "initialized clean store.redb",
            )?;
            let commit = DagCommit::new(
                "root00000000".into(),
                vec![],
                empty_tree,
                "human:dev".into(),
                "init: empty vrai repository".into(),
                false,
                prov,
            );
            repo.db.put_commit(&commit)?;
            repo.db.set_head(&commit.id)?;
            repo.db.append_audit(&AuditEntry::new("init", "human:dev", Some(&commit.id), "initialized .vrai"))?;
        }
        Ok(repo)
    }

    fn load_vrignore_rules(&self) -> Vec<String> {
        let path = self.root.join(".vrignore");
        if let Ok(text) = fs::read_to_string(path) {
            text.lines()
                .map(|l| l.trim().to_string())
                .filter(|l| !l.is_empty() && !l.starts_with('#'))
                .collect()
        } else {
            DEFAULT_VRIGNORE.iter().map(|s| s.to_string()).collect()
        }
    }

    fn normalize_rel(rel_path: &str) -> String {
        let mut s = rel_path.replace('\\\\', "/");
        while let Some(stripped) = s.strip_prefix("./") {
            s = stripped.to_string();
        }
        s = s.trim_start_matches('/').trim_end_matches('/').to_string();
        if s == "." {
            String::new()
        } else {
            s
        }
    }

    /// Ingests a single file (including 0-byte empty files) using FastCDC + zstd + BLAKE3 CAS.
    pub fn ingest_file(&self, rel_path: &str) -> Result<FileManifest> {
        let norm = Self::normalize_rel(rel_path);
        let abs = self.root.join(&norm);
        let bytes = fs::read(&abs).with_context(|| format!("reading {}", abs.display()))?;
        let chunks = slice_fastcdc(&bytes);
        let mut refs = Vec::with_capacity(chunks.len());

        for slice in chunks {
            let hash = self.cas.put_chunk(slice.bytes)?;
            refs.push(dag::ChunkRef {
                hash,
                offset: slice.offset,
                length: slice.bytes.len(),
            });
        }

        let content_hash = blake3::hash(&bytes).to_hex().to_string();
        let manifest = FileManifest::new(norm.clone(), bytes.len(), content_hash, refs);
        self.db.put_manifest(&manifest)?;
        self.db.append_audit(&AuditEntry::new(
            "ingest",
            "human:dev",
            None,
            &format!("ingested {} ({} chunks)", norm, manifest.chunks.len()),
        ))?;
        Ok(manifest)
    }

    /// Records a directory (including empty directories) as a zero-chunk manifest entry.
    pub fn record_dir(&self, rel_path: &str) -> Result<FileManifest> {
        let norm = Self::normalize_rel(rel_path);
        let manifest = FileManifest::new_dir(norm);
        self.db.put_manifest(&manifest)?;
        Ok(manifest)
    }

    /// Recursively ingests files, empty files, and directories (including empty dirs)
    /// while enforcing .vrignore, hard secret denylist, and inline secret scanning.
    pub fn ingest_path(&self, rel_path: &str) -> Result<IngestSummary> {
        let norm = Self::normalize_rel(rel_path);
        let rules = self.load_vrignore_rules();
        let rule_refs: Vec<&str> = rules.iter().map(|s| s.as_str()).collect();
        let mut summary = IngestSummary::default();

        let target = if norm.is_empty() {
            self.root.clone()
        } else {
            self.root.join(&norm)
        };
        anyhow::ensure!(target.exists(), "path does not exist: {}", rel_path);

        if target.is_file() {
            self.ingest_file_checked(&norm, &target, &rule_refs, &mut summary)?;
        } else if target.is_dir() {
            if !norm.is_empty() {
                match evaluate_ingestion(&norm, None, &rule_refs) {
                    IngestionDecision::Allow => {
                        let manifest = self.record_dir(&norm)?;
                        summary.tree.insert(manifest.path.clone(), manifest.manifest_hash);
                        summary.dirs_recorded += 1;
                        let is_empty = self.walk_dir(&target, &norm, &rule_refs, &mut summary)?;
                        if is_empty {
                            summary.empty_dirs += 1;
                        }
                    }
                    IngestionDecision::IgnoredByVrignore(_) => {
                        summary.ignored.push(format!("{}/", norm));
                    }
                    IngestionDecision::BlockedSecretPath(_)
                    | IngestionDecision::BlockedSecretContent(_) => {
                        summary.blocked.push(format!("{}/", norm));
                    }
                }
            } else {
                let _ = self.walk_dir(&target, "", &rule_refs, &mut summary)?;
            }
        }

        self.db.append_audit(&AuditEntry::new(
            "ingest",
            "human:dev",
            None,
            &format!(
                "ingest {}: {} files ({} empty), {} dirs ({} empty), {} ignored, {} blocked",
                if norm.is_empty() { "." } else { &norm },
                summary.files_ingested,
                summary.empty_files,
                summary.dirs_recorded,
                summary.empty_dirs,
                summary.ignored.len(),
                summary.blocked.len()
            ),
        ))?;

        Ok(summary)
    }

    /// Snapshots the entire working tree into a Merkle tree map ready for commit_signed.
    pub fn snapshot_working_tree(&self) -> Result<(BTreeMap<String, String>, IngestSummary)> {
        let summary = self.ingest_path(".")?;
        Ok((summary.tree.clone(), summary))
    }

    fn ingest_file_checked(
        &self,
        rel_path: &str,
        abs_path: &Path,
        rules: &[&str],
        summary: &mut IngestSummary,
    ) -> Result<()> {
        let bytes = fs::read(abs_path).with_context(|| format!("reading {}", abs_path.display()))?;
        let text_opt = std::str::from_utf8(&bytes).ok();
        match evaluate_ingestion(rel_path, text_opt, rules) {
            IngestionDecision::Allow => {
                let manifest = self.ingest_file(rel_path)?;
                if manifest.total_size == 0 {
                    summary.empty_files += 1;
                }
                summary.files_ingested += 1;
                summary.tree.insert(manifest.path, manifest.manifest_hash);
            }
            IngestionDecision::IgnoredByVrignore(_) => {
                summary.ignored.push(rel_path.to_string());
            }
            IngestionDecision::BlockedSecretPath(_)
            | IngestionDecision::BlockedSecretContent(_) => {
                summary.blocked.push(rel_path.to_string());
            }
        }
        Ok(())
    }

    /// Returns true if the directory contains no entries other than .vrai.
    fn walk_dir(
        &self,
        dir_abs: &Path,
        rel_prefix: &str,
        rules: &[&str],
        summary: &mut IngestSummary,
    ) -> Result<bool> {
        let mut entries = Vec::new();
        for entry in fs::read_dir(dir_abs).with_context(|| format!("reading dir {}", dir_abs.display()))? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().to_string();
            if name == ".vrai" {
                continue;
            }
            entries.push((name, entry.path()));
        }
        entries.sort_by(|a, b| a.0.cmp(&b.0));

        if entries.is_empty() {
            return Ok(true);
        }

        for (name, path) in entries {
            let rel = if rel_prefix.is_empty() {
                name
            } else {
                format!("{}/{}", rel_prefix, name)
            };

            if path.is_dir() {
                match evaluate_ingestion(&rel, None, rules) {
                    IngestionDecision::Allow => {
                        let manifest = self.record_dir(&rel)?;
                        summary.tree.insert(manifest.path, manifest.manifest_hash);
                        summary.dirs_recorded += 1;
                        let child_empty = self.walk_dir(&path, &rel, rules, summary)?;
                        if child_empty {
                            summary.empty_dirs += 1;
                        }
                    }
                    IngestionDecision::IgnoredByVrignore(_) => {
                        summary.ignored.push(format!("{}/", rel));
                    }
                    IngestionDecision::BlockedSecretPath(_)
                    | IngestionDecision::BlockedSecretContent(_) => {
                        summary.blocked.push(format!("{}/", rel));
                    }
                }
            } else if path.is_file() {
                self.ingest_file_checked(&rel, &path, rules, summary)?;
            }
        }

        Ok(false)
    }

    /// Commits the provided tree with mandatory Ed25519-signed Zero Trust provenance.
    pub fn commit_signed(
        &self,
        message: &str,
        agent_id: &str,
        prompt: &str,
        verification: VerificationStatus,
        tree: BTreeMap<String, String>,
    ) -> Result<DagCommit> {
        let parent = self.db.head_commit()?.context("repository has no HEAD")?;
        let parents = vec![parent];
        let tree_hash = dag::compute_tree_hash(&tree);
        let change_id = blake3::hash(format!("{}:{}", chrono_like_ns(), tree_hash).as_bytes())
            .to_hex()[..12]
            .to_string();
        let prompt_hash = blake3::hash(prompt.as_bytes()).to_hex()[..16].to_string();

        let prov: ProvenanceEnvelope = self.identity.sign_commit(
            &change_id,
            &parents,
            &tree_hash,
            agent_id,
            message,
            agent_id,
            &prompt_hash,
            vec!["vrai.commit".into()],
            verification,
            match verification {
                VerificationStatus::Passed => "compiler & test gate passed",
                VerificationStatus::Failed => "compiler gate reported failure",
                VerificationStatus::Unverified => "verification skipped",
            },
        )?;

        let commit = DagCommit::new(
            change_id,
            parents,
            tree,
            agent_id.into(),
            message.into(),
            false,
            prov,
        );
        self.db.put_commit(&commit)?;
        self.db.set_head(&commit.id)?;
        self.db.append_audit(&AuditEntry::new(
            "commit",
            agent_id,
            Some(&commit.id),
            &format!("committed: {}", message),
        ))?;
        Ok(commit)
    }
}

fn chrono_like_ns() -> u128 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0)
}
`,
  },
  {
    path: 'crates/vcs-core/src/storage.rs',
    language: 'rust',
    summary: 'Strict ObjectStore, DagStore, and AuditLog traits enabling monolith -> server swap.',
    content: `use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::dag::{DagCommit, FileManifest};

/// Content-addressable chunk storage (local sharded FS or S3/MinIO/R2).
pub trait ObjectStore: Send + Sync {
    /// Stores raw bytes, compresses with zstd, and returns the 64-char hex BLAKE3 digest.
    fn put_chunk(&self, raw: &[u8]) -> Result<String>;
    /// Retrieves and decompresses bytes, verifying BLAKE3 integrity.
    fn get_chunk(&self, hash: &str) -> Result<Vec<u8>>;
    /// Checks whether a chunk exists without reading its payload.
    fn has_chunk(&self, hash: &str) -> Result<bool>;
    /// Lists all stored chunk hashes for full Merkle fsck audits.
    fn list_chunks(&self) -> Result<Vec<String>>;
}

/// Directed Acyclic Graph & metadata store (embedded redb or PostgreSQL MVCC).
pub trait DagStore: Send + Sync {
    fn put_commit(&self, commit: &DagCommit) -> Result<()>;
    fn get_commit(&self, id: &str) -> Result<Option<DagCommit>>;
    fn list_commits(&self) -> Result<Vec<DagCommit>>;
    fn put_manifest(&self, manifest: &FileManifest) -> Result<()>;
    fn get_manifest(&self, hash: &str) -> Result<Option<FileManifest>>;
    fn head_commit(&self) -> Result<Option<String>>;
    fn set_head(&self, id: &str) -> Result<()>;
}

/// Append-only cryptographic audit trail.
pub trait AuditLog: Send + Sync {
    fn append_audit(&self, entry: &AuditEntry) -> Result<()>;
    fn list_audit(&self, limit: usize) -> Result<Vec<AuditEntry>>;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditEntry {
    pub timestamp_ms: u128,
    pub action: String,
    pub actor: String,
    pub commit_id: Option<String>,
    pub detail: String,
}

impl AuditEntry {
    pub fn new(action: &str, actor: &str, commit_id: Option<&str>, detail: &str) -> Self {
        use std::time::{SystemTime, UNIX_EPOCH};
        let timestamp_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        Self {
            timestamp_ms,
            action: action.to_string(),
            actor: actor.to_string(),
            commit_id: commit_id.map(|s| s.to_string()),
            detail: detail.to_string(),
        }
    }
}
`,
  },
  {
    path: 'crates/vcs-core/src/blake3_cas.rs',
    language: 'rust',
    summary: 'Sharded local filesystem CAS using BLAKE3 digests and Zstandard compression.',
    content: `use anyhow::{bail, Context, Result};
use std::fs;
use std::path::PathBuf;

use crate::storage::ObjectStore;

/// Shards BLAKE3 objects under \`.vrai/objects/<first-2-hex>/<full-hash>.zst\`.
pub struct LocalCasStore {
    root: PathBuf,
    compression_level: i32,
}

impl LocalCasStore {
    pub fn open(root: PathBuf) -> Result<Self> {
        fs::create_dir_all(&root)?;
        Ok(Self {
            root,
            compression_level: 3,
        })
    }

    fn chunk_path(&self, hash: &str) -> Result<PathBuf> {
        if hash.len() != 64 || !hash.chars().all(|c| c.is_ascii_hexdigit()) {
            bail!("invalid BLAKE3 digest: {}", hash);
        }
        Ok(self.root.join(&hash[..2]).join(format!("{}.zst", hash)))
    }
}

impl ObjectStore for LocalCasStore {
    fn put_chunk(&self, raw: &[u8]) -> Result<String> {
        let hash = blake3::hash(raw).to_hex().to_string();
        let path = self.chunk_path(&hash)?;
        if path.exists() {
            return Ok(hash);
        }
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let compressed = zstd::bulk::compress(raw, self.compression_level)
            .context("zstd compression failed")?;

        // Atomic temp-write + rename keeps solo storage lock-free and crash-safe.
        let tmp = path.with_extension("tmp");
        fs::write(&tmp, &compressed)?;
        fs::rename(&tmp, &path)?;
        Ok(hash)
    }

    fn get_chunk(&self, hash: &str) -> Result<Vec<u8>> {
        let path = self.chunk_path(hash)?;
        let compressed = fs::read(&path).with_context(|| format!("missing chunk {}", hash))?;
        let raw = zstd::stream::decode_all(compressed.as_slice())
            .context("zstd decompression failed")?;
        let actual = blake3::hash(&raw).to_hex().to_string();
        if actual != hash {
            bail!("CORRUPT CHUNK: expected {} got {}", hash, actual);
        }
        Ok(raw)
    }

    fn has_chunk(&self, hash: &str) -> Result<bool> {
        Ok(self.chunk_path(hash)?.exists())
    }

    fn list_chunks(&self) -> Result<Vec<String>> {
        let mut out = Vec::new();
        for entry in fs::read_dir(&self.root)? {
            let shard = entry?.path();
            if !shard.is_dir() {
                continue;
            }
            for obj in fs::read_dir(shard)? {
                let p = obj?.path();
                if p.extension().and_then(|e| e.to_str()) == Some("zst") {
                    if let Some(stem) = p.file_stem().and_then(|s| s.to_str()) {
                        out.push(stem.to_string());
                    }
                }
            }
        }
        out.sort();
        Ok(out)
    }
}
`,
  },
  {
    path: 'crates/vcs-core/src/fastcdc_chunker.rs',
    language: 'rust',
    summary: 'FastCDC rolling-hash content-defined chunking for binaries and source alike.',
    content: `use fastcdc::v2020::FastCDC;

pub const DEFAULT_MIN_SIZE: u32 = 4 * 1024;
pub const DEFAULT_AVG_SIZE: u32 = 16 * 1024;
pub const DEFAULT_MAX_SIZE: u32 = 64 * 1024;

#[derive(Debug)]
pub struct ChunkSlice<'a> {
    pub offset: usize,
    pub bytes: &'a [u8],
}

/// Slices any file (2 KB source file, UML diagram, or 400 MB binary) into
/// variable-sized chunks aligned on content-defined rolling hashes.
pub fn slice_fastcdc(data: &[u8]) -> Vec<ChunkSlice<'_>> {
    if data.is_empty() {
        return vec![ChunkSlice { offset: 0, bytes: &[] }];
    }
    let chunker = FastCDC::new(data, DEFAULT_MIN_SIZE, DEFAULT_AVG_SIZE, DEFAULT_MAX_SIZE);
    chunker
        .map(|chunk| ChunkSlice {
            offset: chunk.offset,
            bytes: &data[chunk.offset..chunk.offset + chunk.length],
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn small_binary_mutation_reuses_most_chunks() {
        let mut buf = vec![0u8; 256 * 1024];
        for (i, b) in buf.iter_mut().enumerate() {
            *b = ((i * 31) ^ (i >> 3)) as u8;
        }
        let before: HashSet<String> = slice_fastcdc(&buf)
            .into_iter()
            .map(|c| blake3::hash(c.bytes).to_hex().to_string())
            .collect();

        // Mutate a tiny region near the middle of the binary
        buf[128 * 1024..128 * 1024 + 8].copy_from_slice(b"VRAIMUT2");

        let after: HashSet<String> = slice_fastcdc(&buf)
            .into_iter()
            .map(|c| blake3::hash(c.bytes).to_hex().to_string())
            .collect();

        let reused = before.intersection(&after).count();
        assert!(reused > 0, "expected FastCDC to reuse unaffected chunks");
    }
}
`,
  },
  {
    path: 'crates/vcs-core/src/dag.rs',
    language: 'rust',
    summary: 'Commit DAG, Merkle tree hashing, and first-class conflict objects.',
    content: `use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

use crate::provenance::ProvenanceEnvelope;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChunkRef {
    pub hash: String,
    pub offset: usize,
    pub length: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileManifest {
    pub manifest_hash: String,
    pub path: String,
    pub total_size: usize,
    pub content_hash: String,
    pub chunks: Vec<ChunkRef>,
    #[serde(default)]
    pub is_dir: bool,
}

impl FileManifest {
    pub fn new(path: String, total_size: usize, content_hash: String, chunks: Vec<ChunkRef>) -> Self {
        let serialized = serde_json::to_vec(&(&path, &chunks)).unwrap_or_default();
        let manifest_hash = blake3::hash(&serialized).to_hex().to_string();
        Self { manifest_hash, path, total_size, content_hash, chunks, is_dir: false }
    }

    pub fn new_dir(path: String) -> Self {
        let dir_path = if path.ends_with('/') {
            path
        } else {
            format!("{}/", path)
        };
        let serialized = serde_json::to_vec(&("dir", &dir_path)).unwrap_or_default();
        let manifest_hash = blake3::hash(&serialized).to_hex().to_string();
        let content_hash = blake3::hash(format!("dir:{}", dir_path).as_bytes()).to_hex().to_string();
        Self {
            manifest_hash,
            path: dir_path,
            total_size: 0,
            content_hash,
            chunks: Vec::new(),
            is_dir: true,
        }
    }
}

/// First-class resolvable conflict tree object (never leaves detached-HEAD limbo).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConflictObject {
    pub path: String,
    pub ours_label: String,
    pub theirs_label: String,
    pub resolved: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DagCommit {
    pub id: String,
    pub change_id: String,
    pub parents: Vec<String>,
    pub tree_hash: String,
    pub tree: BTreeMap<String, String>,
    pub author: String,
    pub message: String,
    pub anonymous: bool,
    pub conflicts: Vec<ConflictObject>,
    pub provenance: ProvenanceEnvelope,
}

impl DagCommit {
    pub fn new(
        change_id: String,
        parents: Vec<String>,
        tree: BTreeMap<String, String>,
        author: String,
        message: String,
        anonymous: bool,
        provenance: ProvenanceEnvelope,
    ) -> Self {
        let tree_hash = compute_tree_hash(&tree);
        let digest_input = format!(
            "{}|{}|{}|{}|{}|{}",
            change_id,
            parents.join(","),
            tree_hash,
            author,
            message,
            provenance.signature_hex
        );
        let id = blake3::hash(digest_input.as_bytes()).to_hex().to_string();
        Self {
            id,
            change_id,
            parents,
            tree_hash,
            tree,
            author,
            message,
            anonymous,
            conflicts: Vec::new(),
            provenance,
        }
    }
}

pub fn compute_tree_hash(tree: &BTreeMap<String, String>) -> String {
    let mut hasher = blake3::Hasher::new();
    hasher.update(b"tree\n");
    for (k, v) in tree {
        hasher.update(format!("{}={}\n", k, v).as_bytes());
    }
    hasher.finalize().to_hex().to_string()
}
`,
  },
  {
    path: 'crates/vcs-core/src/provenance.rs',
    language: 'rust',
    summary: 'Ed25519-signed Zero Trust provenance envelope binding agent ID, prompt hash, and compiler status.',
    content: `use anyhow::{Context, Result};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum VerificationStatus {
    Passed,
    Failed,
    Unverified,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "kebab-case")]
pub enum AttestationKind {
    Compiler,
    Sonarqube,
    RagReview,
    Human,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SignedAttestation {
    pub kind: AttestationKind,
    pub signer_id: String,
    pub status: VerificationStatus,
    pub summary: String,
    pub report_hash: Option<String>,
    pub guidelines_tree_hash: Option<String>,
    pub rule_refs: Vec<String>,
    pub bugs: u32,
    pub vulnerabilities: u32,
    pub hotspots: u32,
    pub coverage: f32,
    pub duplication: f32,
    pub public_key_hex: String,
    pub signature_hex: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolicyConfig {
    pub verified_required: Vec<AttestationKind>,
    pub main_required: Vec<AttestationKind>,
    pub require_distinct_signers: bool,
    pub max_bugs: u32,
    pub max_vulnerabilities: u32,
    pub max_hotspots: u32,
    pub min_coverage: f32,
    pub max_duplication: f32,
}

impl Default for PolicyConfig {
    fn default() -> Self {
        Self {
            verified_required: vec![
                AttestationKind::Compiler,
                AttestationKind::Sonarqube,
                AttestationKind::RagReview,
            ],
            main_required: vec![
                AttestationKind::Compiler,
                AttestationKind::Sonarqube,
                AttestationKind::RagReview,
                AttestationKind::Human,
            ],
            require_distinct_signers: true,
            max_bugs: 0,
            max_vulnerabilities: 0,
            max_hotspots: 0,
            min_coverage: 80.0,
            max_duplication: 3.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProvenanceEnvelope {
    pub agent_id: String,
    pub prompt_hash: String,
    pub tool_trace: Vec<String>,
    pub verification: VerificationStatus,
    pub compiler_output: String,
    pub public_key_hex: String,
    pub signature_hex: String,
    #[serde(default)]
    pub attestations: Vec<SignedAttestation>,
}

pub struct SigningIdentity {
    signing_key: SigningKey,
}

impl SigningIdentity {
    pub fn generate_ephemeral() -> Self {
        Self {
            signing_key: SigningKey::generate(&mut OsRng),
        }
    }

    pub fn load_or_generate(path: &Path) -> Result<Self> {
        if path.exists() {
            let bytes = hex::decode(fs::read_to_string(path)?.trim())?;
            let arr: [u8; 32] = bytes.try_into().map_err(|_| anyhow::anyhow!("bad key length"))?;
            return Ok(Self { signing_key: SigningKey::from_bytes(&arr) });
        }
        let signing_key = SigningKey::generate(&mut OsRng);
        fs::write(path, hex::encode(signing_key.to_bytes()))?;
        Ok(Self { signing_key })
    }

    pub fn canonical_payload(
        change_id: &str,
        parents: &[String],
        tree_hash: &str,
        author: &str,
        message: &str,
        agent_id: &str,
        prompt_hash: &str,
        tool_trace: &[String],
        verification: VerificationStatus,
        compiler_output: &str,
    ) -> String {
        format!(
            "vrai::provenance::v1\\nchange={}\\nparents={}\\ntree={}\\nauthor={}\\nmessage={}\\nagent={}\\nprompt={}\\ntools={}\\nverify={:?}\\ncompiler={}",
            change_id,
            parents.join(","),
            tree_hash,
            author,
            message,
            agent_id,
            prompt_hash,
            tool_trace.join("|"),
            verification,
            compiler_output
        )
    }

    #[allow(clippy::too_many_arguments)]
    pub fn sign_commit(
        &self,
        change_id: &str,
        parents: &[String],
        tree_hash: &str,
        author: &str,
        message: &str,
        agent_id: &str,
        prompt_hash: &str,
        tool_trace: Vec<String>,
        verification: VerificationStatus,
        compiler_output: &str,
    ) -> Result<ProvenanceEnvelope> {
        let payload = Self::canonical_payload(
            change_id, parents, tree_hash, author, message, agent_id, prompt_hash, &tool_trace, verification, compiler_output,
        );
        let sig = self.signing_key.sign(payload.as_bytes());
        Ok(ProvenanceEnvelope {
            agent_id: agent_id.into(),
            prompt_hash: prompt_hash.into(),
            tool_trace,
            verification,
            compiler_output: compiler_output.into(),
            public_key_hex: hex::encode(self.signing_key.verifying_key().to_bytes()),
            signature_hex: hex::encode(sig.to_bytes()),
            attestations: Vec::new(),
        })
    }

    #[allow(clippy::too_many_arguments)]
    pub fn sign_attestation(
        &self,
        tree_hash: &str,
        kind: AttestationKind,
        signer_id: &str,
        status: VerificationStatus,
        summary: &str,
        report_hash: Option<String>,
        guidelines_tree_hash: Option<String>,
        rule_refs: Vec<String>,
        bugs: u32,
        vulnerabilities: u32,
        hotspots: u32,
        coverage: f32,
        duplication: f32,
    ) -> SignedAttestation {
        let canonical = format!(
            "vrai::att::v1|{}|{:?}|{}|{:?}|{}|{}|{}|{}|{}|{}|{}|{:.2}|{:.2}",
            tree_hash,
            kind,
            signer_id,
            status,
            summary,
            report_hash.as_deref().unwrap_or(""),
            guidelines_tree_hash.as_deref().unwrap_or(""),
            rule_refs.join(","),
            bugs,
            vulnerabilities,
            hotspots,
            coverage,
            duplication
        );
        let sig = self.signing_key.sign(canonical.as_bytes());
        SignedAttestation {
            kind,
            signer_id: signer_id.to_string(),
            status,
            summary: summary.to_string(),
            report_hash,
            guidelines_tree_hash,
            rule_refs,
            bugs,
            vulnerabilities,
            hotspots,
            coverage,
            duplication,
            public_key_hex: hex::encode(self.signing_key.verifying_key().to_bytes()),
            signature_hex: hex::encode(sig.to_bytes()),
        }
    }
}

pub fn verify_attestation(tree_hash: &str, att: &SignedAttestation) -> Result<bool> {
    let pk_bytes: [u8; 32] = hex::decode(&att.public_key_hex)?
        .try_into()
        .map_err(|_| anyhow::anyhow!("bad attestation public key"))?;
    let sig_bytes: [u8; 64] = hex::decode(&att.signature_hex)?
        .try_into()
        .map_err(|_| anyhow::anyhow!("bad attestation signature"))?;
    let vk = VerifyingKey::from_bytes(&pk_bytes).context("invalid ed25519 key")?;
    let sig = Signature::from_bytes(&sig_bytes);
    let canonical = format!(
        "vrai::att::v1|{}|{:?}|{}|{:?}|{}|{}|{}|{}|{}|{}|{}|{:.2}|{:.2}",
        tree_hash,
        att.kind,
        att.signer_id,
        att.status,
        att.summary,
        att.report_hash.as_deref().unwrap_or(""),
        att.guidelines_tree_hash.as_deref().unwrap_or(""),
        att.rule_refs.join(","),
        att.bugs,
        att.vulnerabilities,
        att.hotspots,
        att.coverage,
        att.duplication
    );
    Ok(vk.verify(canonical.as_bytes(), &sig).is_ok())
}

pub fn evaluate_policy_gate(
    policy: &PolicyConfig,
    tree_hash: &str,
    attestations: &[SignedAttestation],
    channel: &str,
) -> std::result::Result<(), Vec<String>> {
    let required = match channel {
        "verified" => &policy.verified_required,
        "main" => &policy.main_required,
        _ => return Ok(()),
    };
    let mut errors = Vec::new();
    let mut seen_signers = std::collections::HashSet::new();

    for role in required {
        let Some(att) = attestations.iter().rev().find(|a| a.kind == *role) else {
            errors.push(format!("missing attestation {:?}", role));
            continue;
        };
        if !verify_attestation(tree_hash, att).unwrap_or(false) {
            errors.push(format!("invalid signature on {:?}", role));
            continue;
        }
        if att.status != VerificationStatus::Passed {
            errors.push(format!("attestation {:?} did not pass", role));
            continue;
        }
        if *role == AttestationKind::Sonarqube {
            if att.bugs > policy.max_bugs {
                errors.push(format!("SonarQube bugs={} > {}", att.bugs, policy.max_bugs));
            }
            if att.vulnerabilities > policy.max_vulnerabilities {
                errors.push(format!("SonarQube vulns={} > {}", att.vulnerabilities, policy.max_vulnerabilities));
            }
            if att.hotspots > policy.max_hotspots {
                errors.push(format!("SonarQube hotspots={} > {}", att.hotspots, policy.max_hotspots));
            }
            if att.coverage < policy.min_coverage {
                errors.push(format!("SonarQube coverage={:.1}% < {:.1}%", att.coverage, policy.min_coverage));
            }
            if att.duplication > policy.max_duplication {
                errors.push(format!("SonarQube duplication={:.1}% > {:.1}%", att.duplication, policy.max_duplication));
            }
        }
        if policy.require_distinct_signers && !seen_signers.insert(att.public_key_hex.clone()) {
            errors.push(format!("duplicate signing key for {:?}", role));
        }
    }

    if errors.is_empty() { Ok(()) } else { Err(errors) }
}

pub fn verify_envelope(
    change_id: &str,
    parents: &[String],
    tree_hash: &str,
    author: &str,
    message: &str,
    env: &ProvenanceEnvelope,
) -> Result<bool> {
    let pk_bytes: [u8; 32] = hex::decode(&env.public_key_hex)?
        .try_into()
        .map_err(|_| anyhow::anyhow!("bad public key"))?;
    let sig_bytes: [u8; 64] = hex::decode(&env.signature_hex)?
        .try_into()
        .map_err(|_| anyhow::anyhow!("bad signature"))?;
    let vk = VerifyingKey::from_bytes(&pk_bytes).context("invalid ed25519 key")?;
    let sig = Signature::from_bytes(&sig_bytes);
    let payload = SigningIdentity::canonical_payload(
        change_id,
        parents,
        tree_hash,
        author,
        message,
        &env.agent_id,
        &env.prompt_hash,
        &env.tool_trace,
        env.verification,
        &env.compiler_output,
    );
    Ok(vk.verify(payload.as_bytes(), &sig).is_ok())
}
`,
  },
  {
    path: 'crates/vcs-core/src/redb_store.rs',
    language: 'rust',
    summary: 'Pure-Rust embedded ACID B-tree store implementing DagStore + AuditLog.',
    content: `use anyhow::Result;
use redb::{Database, ReadableTable, TableDefinition};
use std::path::Path;

use crate::dag::{DagCommit, FileManifest};
use crate::storage::{AuditEntry, AuditLog, DagStore};

const COMMITS: TableDefinition<&str, &str> = TableDefinition::new("commits");
const MANIFESTS: TableDefinition<&str, &str> = TableDefinition::new("manifests");
const REFS: TableDefinition<&str, &str> = TableDefinition::new("refs");
const AUDIT: TableDefinition<u64, &str> = TableDefinition::new("audit_log");

pub struct RedbStore {
    db: Database,
}

impl RedbStore {
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let db = Database::create(path)?;
        let tx = db.begin_write()?;
        {
            tx.open_table(COMMITS)?;
            tx.open_table(MANIFESTS)?;
            tx.open_table(REFS)?;
            tx.open_table(AUDIT)?;
        }
        tx.commit()?;
        Ok(Self { db })
    }
}

impl DagStore for RedbStore {
    fn put_commit(&self, commit: &DagCommit) -> Result<()> {
        let json = serde_json::to_string(commit)?;
        let tx = self.db.begin_write()?;
        tx.open_table(COMMITS)?.insert(commit.id.as_str(), json.as_str())?;
        tx.commit()?;
        Ok(())
    }

    fn get_commit(&self, id: &str) -> Result<Option<DagCommit>> {
        let tx = self.db.begin_read()?;
        let table = tx.open_table(COMMITS)?;
        if let Some(val) = table.get(id)? {
            return Ok(Some(serde_json::from_str(val.value())?));
        }
        Ok(None)
    }

    fn list_commits(&self) -> Result<Vec<DagCommit>> {
        let tx = self.db.begin_read()?;
        let table = tx.open_table(COMMITS)?;
        let mut out = Vec::new();
        for row in table.iter()? {
            let (_, v) = row?;
            out.push(serde_json::from_str(v.value())?);
        }
        Ok(out)
    }

    fn put_manifest(&self, manifest: &FileManifest) -> Result<()> {
        let json = serde_json::to_string(manifest)?;
        let tx = self.db.begin_write()?;
        tx.open_table(MANIFESTS)?.insert(manifest.manifest_hash.as_str(), json.as_str())?;
        tx.commit()?;
        Ok(())
    }

    fn get_manifest(&self, hash: &str) -> Result<Option<FileManifest>> {
        let tx = self.db.begin_read()?;
        let table = tx.open_table(MANIFESTS)?;
        if let Some(val) = table.get(hash)? {
            return Ok(Some(serde_json::from_str(val.value())?));
        }
        Ok(None)
    }

    fn head_commit(&self) -> Result<Option<String>> {
        let tx = self.db.begin_read()?;
        let table = tx.open_table(REFS)?;
        Ok(table.get("HEAD")?.map(|v| v.value().to_string()))
    }

    fn set_head(&self, id: &str) -> Result<()> {
        let tx = self.db.begin_write()?;
        tx.open_table(REFS)?.insert("HEAD", id)?;
        tx.commit()?;
        Ok(())
    }
}

impl AuditLog for RedbStore {
    fn append_audit(&self, entry: &AuditEntry) -> Result<()> {
        let json = serde_json::to_string(entry)?;
        let tx = self.db.begin_write()?;
        {
            let mut table = tx.open_table(AUDIT)?;
            let next_id = table.iter()?.next_back().transpose()?.map(|(k, _)| k.value() + 1).unwrap_or(0);
            table.insert(next_id, json.as_str())?;
        }
        tx.commit()?;
        Ok(())
    }

    fn list_audit(&self, limit: usize) -> Result<Vec<AuditEntry>> {
        let tx = self.db.begin_read()?;
        let table = tx.open_table(AUDIT)?;
        let mut out = Vec::new();
        for row in table.iter()?.rev().take(limit) {
            let (_, v) = row?;
            out.push(serde_json::from_str(v.value())?);
        }
        Ok(out)
    }
}
`,
  },
  {
    path: 'crates/vrai-cli/Cargo.toml',
    language: 'toml',
    summary: 'Binary CLI crate wrapping vcs-core with clap v4.',
    content: `[package]
name = "vrai-cli"
version.workspace = true
edition.workspace = true
license.workspace = true

[[bin]]
name = "vrai"
path = "src/main.rs"

[dependencies]
anyhow.workspace = true
clap.workspace = true
vcs-core = { path = "../vcs-core" }
`,
  },
  {
    path: 'crates/vrai-cli/src/main.rs',
    language: 'rust',
    summary: 'Snappy Git/Jujutsu-compatible Linux CLI entrypoint using clap v4 derive.',
    content: `use anyhow::Result;
use clap::{Parser, Subcommand};
use vcs_core::provenance::{verify_envelope, VerificationStatus};
use vcs_core::storage::{AuditLog, DagStore, ObjectStore};
use vcs_core::VraiRepository;

#[derive(Parser)]
#[command(name = "vrai", about = "VeRsioning AI: cryptographic solo-dev VCS")]
struct Cli {
    #[command(subcommand)]
    cmd: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Initialize a local .vrai repository (redb + sharded BLAKE3 CAS)
    Init,
    /// Show HEAD commit, tracked files/dirs, DAG count, and stored chunk count
    Status,
    /// Ingest a file, directory, or entire working tree (default ".") including empty files/dirs
    Ingest {
        #[arg(default_value = ".")]
        path: String,
    },
    /// Snapshot the working tree and create a signed commit with Zero Trust provenance
    Commit {
        #[arg(short, long)]
        message: String,
        #[arg(long, default_value = "human:dev")]
        agent: String,
        #[arg(long, default_value = "passed")]
        verify: String,
    },
    /// Show commit DAG and provenance verification state
    Log {
        #[arg(long, default_value_t = false)]
        graph: bool,
    },
    /// Print immutable audit log entries
    Audit {
        #[arg(short, long, default_value_t = 15)]
        limit: usize,
    },
    /// Run full Merkle integrity & Ed25519 signature audit
    Fsck,
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    let repo = VraiRepository::init(".")?;

    match cli.cmd {
        Commands::Init => {
            println!("Initialized .vrai/store.redb and .vrai/objects/");
        }
        Commands::Status => {
            let head = repo.db.head_commit()?.unwrap_or_default();
            let commits = repo.db.list_commits()?;
            let chunks = repo.cas.list_chunks()?.len();
            let (files, dirs) = commits
                .iter()
                .find(|c| c.id == head)
                .map(|c| {
                    let d = c.tree.keys().filter(|k| k.ends_with('/')).count();
                    let f = c.tree.len().saturating_sub(d);
                    (f, d)
                })
                .unwrap_or((0, 0));
            println!("HEAD:   {}", &head[..12.min(head.len())]);
            println!("TREE:   {} files, {} dirs tracked", files, dirs);
            println!("DAG:    {} commits", commits.len());
            println!("CAS:    {} unique BLAKE3 chunks", chunks);
        }
        Commands::Ingest { path } => {
            let summary = repo.ingest_path(&path)?;
            println!(
                "Ingested {} -> {} files ({} empty), {} dirs ({} empty)",
                path,
                summary.files_ingested,
                summary.empty_files,
                summary.dirs_recorded,
                summary.empty_dirs
            );
            if !summary.ignored.is_empty() {
                println!("  ignored (.vrignore): {}", summary.ignored.join(", "));
            }
            if !summary.blocked.is_empty() {
                println!("  BLOCKED (secrets):   {}", summary.blocked.join(", "));
            }
        }
        Commands::Commit { message, agent, verify } => {
            let status = match verify.as_str() {
                "passed" => VerificationStatus::Passed,
                "failed" => VerificationStatus::Failed,
                _ => VerificationStatus::Unverified,
            };
            let (tree, summary) = repo.snapshot_working_tree()?;
            let commit = repo.commit_signed(&message, &agent, &message, status, tree)?;
            println!(
                "Committed {} [{}] — {} files ({} empty), {} dirs ({} empty)",
                &commit.id[..12],
                verify.to_uppercase(),
                summary.files_ingested,
                summary.empty_files,
                summary.dirs_recorded,
                summary.empty_dirs
            );
            if !summary.blocked.is_empty() {
                println!("  BLOCKED (secrets): {}", summary.blocked.join(", "));
            }
        }
        Commands::Log { graph } => {
            for c in repo.db.list_commits()? {
                let prefix = if graph { "○  " } else { "" };
                let ok = verify_envelope(&c.change_id, &c.parents, &c.tree_hash, &c.author, &c.message, &c.provenance)?;
                let sig_tag = if ok { "[SIG OK]" } else { "[BAD SIG]" };
                println!("{}{} {} {} — {}", prefix, &c.change_id[..8], sig_tag, c.message, c.provenance.agent_id);
            }
        }
        Commands::Audit { limit } => {
            for entry in repo.db.list_audit(limit)? {
                println!("{} [{}] {} — {}", entry.timestamp_ms, entry.action, entry.actor, entry.detail);
            }
        }
        Commands::Fsck => {
            let chunks = repo.cas.list_chunks()?;
            for h in &chunks {
                let _ = repo.cas.get_chunk(h)?;
            }
            let commits = repo.db.list_commits()?;
            let mut bad_sigs = 0usize;
            for c in &commits {
                if !verify_envelope(&c.change_id, &c.parents, &c.tree_hash, &c.author, &c.message, &c.provenance)? {
                    bad_sigs += 1;
                }
            }
            println!("fsck: {} chunks verified, {} commits verified ({} bad signatures)", chunks.len(), commits.len(), bad_sigs);
        }
    }
    Ok(())
}
`,
  },
  {
    path: 'crates/vcs-core/tests/branchless_training.rs',
    language: 'rust',
    summary: 'Integration test verifying Option B attestations[], SonarQube thresholds, Pinerung UML guidelines hash, distinct Ed25519 keys, and gated channel promotion.',
    content: `use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::PathBuf;
use vcs_core::provenance::{
    evaluate_policy_gate, AttestationKind, PolicyConfig, SigningIdentity, VerificationStatus,
};
use vcs_core::storage::{DagStore, ObjectStore};
use vcs_core::VraiRepository;

fn temp_repo_dir(label: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vrai-{}-{}", label, std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("training")).expect("create temp training dir");
    fs::create_dir_all(dir.join("docs/pinerung-uml")).expect("create temp UML dir");
    dir
}

#[test]
fn option_b_multi_attestation_pinerung_training_gate() {
    let root = temp_repo_dir("option-b-training");
    let repo = VraiRepository::init(&root).expect("init empty vrai repo");
    let policy = PolicyConfig::default();

    // 1. Seed PO-validated Pinerung UML rules + training files + 128 KB synthetic weights
    fs::write(root.join("docs/pinerung-uml/micro-requirements.uml"), "@startuml\\n' PO + Team validated\\n@enduml\\n").unwrap();
    fs::write(root.join("training/config.yaml"), "model: mini-transformer\\nprecision: fp16\\n").unwrap();
    fs::write(root.join("training/train.py"), "def run_epoch(lr):\\n    return {'ok': True, 'lr': lr}\\n").unwrap();

    let mut weights = vec![0u8; 128 * 1024];
    for (i, b) in weights.iter_mut().enumerate() {
        *b = ((i * 37) ^ (i >> 4)) as u8;
    }
    fs::write(root.join("training/weights.bin"), &weights).unwrap();

    let m_uml = repo.ingest_file("docs/pinerung-uml/micro-requirements.uml").unwrap();
    let m_cfg = repo.ingest_file("training/config.yaml").unwrap();
    let m_py = repo.ingest_file("training/train.py").unwrap();
    let m_w = repo.ingest_file("training/weights.bin").unwrap();
    let base_chunks: HashSet<String> = m_w.chunks.iter().map(|c| c.hash.clone()).collect();

    let mut base_tree = BTreeMap::new();
    base_tree.insert("docs/pinerung-uml/micro-requirements.uml".into(), m_uml.manifest_hash.clone());
    base_tree.insert("training/config.yaml".into(), m_cfg.manifest_hash);
    base_tree.insert("training/train.py".into(), m_py.manifest_hash);
    base_tree.insert("training/weights.bin".into(), m_w.manifest_hash);

    // Separate cryptographic keys for separation of duties
    let ci_key = SigningIdentity::generate_ephemeral();
    let sonar_key = SigningIdentity::generate_ephemeral();
    let rag_key = SigningIdentity::generate_ephemeral();
    let po_key = SigningIdentity::generate_ephemeral();

    // 2. Patch training weights for fp8 workspace and confirm FastCDC chunk reuse
    weights[64 * 1024..64 * 1024 + 12].copy_from_slice(b"VRAI-FP8-OK!");
    fs::write(root.join("training/weights.bin"), &weights).unwrap();
    let m_fp8_w = repo.ingest_file("training/weights.bin").unwrap();
    let fp8_chunks: HashSet<String> = m_fp8_w.chunks.iter().map(|c| c.hash.clone()).collect();
    assert!(base_chunks.intersection(&fp8_chunks).count() > 0);

    let mut fp8_tree = base_tree;
    fp8_tree.insert("training/weights.bin".into(), m_fp8_w.manifest_hash);
    let mut commit = repo
        .commit_signed(
            "train(fp8): quantize checkpoint",
            "agent:fp8-quant",
            "quantize weights matching Pinerung UML",
            VerificationStatus::Passed,
            fp8_tree,
        )
        .unwrap();

    // 3. Failing SonarQube attestation blocks verified BEFORE human review
    let bad_sonar = sonar_key.sign_attestation(
        &commit.tree_hash,
        AttestationKind::Sonarqube,
        "scanner:sonarqube-10.6",
        VerificationStatus::Failed,
        "QG ERROR bugs=2 cov=61.2%",
        None,
        None,
        vec!["SQ-QG-COV>=80".into()],
        2, 1, 1, 61.2, 6.4,
    );
    commit.provenance.attestations.push(bad_sonar);
    assert!(evaluate_policy_gate(&policy, &commit.tree_hash, &commit.provenance.attestations, "verified").is_err());

    // 4. Attach passing distinct attestations (compiler + sonarqube + rag-review)
    commit.provenance.attestations.push(ci_key.sign_attestation(
        &commit.tree_hash,
        AttestationKind::Compiler,
        "ci:cargo-runner",
        VerificationStatus::Passed,
        "cargo test ok",
        None, None, vec![], 0, 0, 0, 100.0, 0.0,
    ));
    commit.provenance.attestations.push(sonar_key.sign_attestation(
        &commit.tree_hash,
        AttestationKind::Sonarqube,
        "scanner:sonarqube-10.6",
        VerificationStatus::Passed,
        "QG OK bugs=0 cov=89.4%",
        None, None, vec!["SQ-QG-BUGS=0".into(), "SQ-QG-COV>=80".into()],
        0, 0, 0, 89.4, 1.2,
    ));
    commit.provenance.attestations.push(rag_key.sign_attestation(
        &commit.tree_hash,
        AttestationKind::RagReview,
        "agent:pinerung-rag-reviewer",
        VerificationStatus::Passed,
        "Matches PO-validated Pinerung UML",
        None,
        Some(m_uml.manifest_hash),
        vec!["UML-MR-01".into(), "UML-MR-03".into()],
        0, 0, 0, 0.0, 0.0,
    ));

    // verified PASSES; main MUST still block until PO human attestation!
    assert!(evaluate_policy_gate(&policy, &commit.tree_hash, &commit.provenance.attestations, "verified").is_ok());
    assert!(evaluate_policy_gate(&policy, &commit.tree_hash, &commit.provenance.attestations, "main").is_err());

    // 5. Product Owner signs final human attestation -> main PASSES
    commit.provenance.attestations.push(po_key.sign_attestation(
        &commit.tree_hash,
        AttestationKind::Human,
        "human:product-owner",
        VerificationStatus::Passed,
        "PO sign-off after judge-of-law gates",
        None, None, vec![], 0, 0, 0, 0.0, 0.0,
    ));
    assert!(evaluate_policy_gate(&policy, &commit.tree_hash, &commit.provenance.attestations, "main").is_ok());
    repo.db.put_commit(&commit).unwrap();

    for h in repo.cas.list_chunks().unwrap() {
        assert!(repo.cas.get_chunk(&h).is_ok());
    }
    let _ = fs::remove_dir_all(&root);
}
`,
  },
  {
    path: 'crates/vcs-core/src/ignore.rs',
    language: 'rust',
    summary: '3-layer ingestion guard: built-in hard secret denylist, inline secret scanner, .vrignore matching, and protected governance paths.',
    content: `/// Built-in immutable Zero Trust secret denylist — cannot be overridden by .vrignore.
pub const HARD_SECRET_DENYLIST: &[&str] = &[
    ".vrai/",
    ".env",
    ".env.",
    ".key",
    ".pem",
    ".p12",
    "id_rsa",
    "secret",
    "credentials",
    "sonar-token.txt",
];

/// Protected governance paths — modifying them escalates the gate to require a human (PO) attestation.
pub const DEFAULT_PROTECTED_PATHS: &[&str] = &[
    "policy.toml",
    ".vrignore",
    "docs/pinerung-uml/",
    "skills/",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum IngestionDecision {
    Allow,
    IgnoredByVrignore(String),
    BlockedSecretPath(String),
    BlockedSecretContent(String),
}

pub fn is_protected_governance_path(path: &str) -> bool {
    let norm = path.trim_start_matches('/');
    DEFAULT_PROTECTED_PATHS.iter().any(|p| {
        if p.ends_with('/') {
            norm.starts_with(p)
        } else {
            norm == *p
        }
    })
}

pub fn scan_content_for_secrets(content: &str) -> Option<&'static str> {
    if content.contains("-----BEGIN ") && content.contains("PRIVATE KEY-----") {
        return Some("PEM_PRIVATE_KEY");
    }
    if content.contains("squ_") {
        return Some("SONAR_TOKEN_LITERAL");
    }
    if content.contains("AKIA") {
        return Some("AWS_ACCESS_KEY");
    }
    if content.contains("ghp_") {
        return Some("GITHUB_PAT");
    }
    None
}

pub fn evaluate_ingestion(path: &str, content: Option<&str>, vrignore_rules: &[&str]) -> IngestionDecision {
    let norm = path.trim_start_matches('/');
    let lower = norm.to_ascii_lowercase();
    let file_name = lower.rsplit('/').next().unwrap_or(&lower);

    // Layer 1: Hard secret denylist (cannot be bypassed)
    if lower.starts_with(".vrai/")
        || file_name == ".env"
        || file_name.starts_with(".env.")
        || file_name.ends_with(".key")
        || file_name.ends_with(".pem")
        || file_name.ends_with(".p12")
        || file_name.contains("id_rsa")
        || file_name.contains("secret")
        || file_name.contains("credentials")
        || file_name == "sonar-token.txt"
    {
        return IngestionDecision::BlockedSecretPath(norm.to_string());
    }

    // Layer 2: Inline secret content scan
    if let Some(body) = content {
        if !norm.ends_with(".vrignore") && !norm.ends_with("skills.md") {
            if let Some(rule) = scan_content_for_secrets(body) {
                return IngestionDecision::BlockedSecretContent(rule.to_string());
            }
        }
    }

    // Layer 3: Repo-tracked .vrignore rules
    for raw in vrignore_rules {
        let rule = raw.trim();
        if rule.is_empty() || rule.starts_with('#') {
            continue;
        }
        if let Some(dir) = rule.strip_suffix('/') {
            if norm == dir || norm.starts_with(&format!("{}/", dir)) || norm.contains(&format!("/{}/", dir)) {
                return IngestionDecision::IgnoredByVrignore(rule.to_string());
            }
        } else if let Some(ext) = rule.strip_prefix('*') {
            if file_name.ends_with(ext) {
                return IngestionDecision::IgnoredByVrignore(rule.to_string());
            }
        } else if norm == rule || file_name == rule {
            return IngestionDecision::IgnoredByVrignore(rule.to_string());
        }
    }

    IngestionDecision::Allow
}
`,
  },
  {
    path: 'crates/vcs-core/tests/ignore_and_secrets.rs',
    language: 'rust',
    summary: 'Training integration test verifying .vrignore build noise skipping, hard secret blocking, inline token detection, and protected skills.md governance.',
    content: `use vcs_core::ignore::{evaluate_ingestion, is_protected_governance_path, IngestionDecision};

#[test]
fn vrignore_secrets_and_skills_governance() {
    let vrignore = &["target/", "node_modules/", "*.log", "*.o"];

    // 1. Ephemeral build noise is skipped by .vrignore
    assert!(matches!(
        evaluate_ingestion("target/debug/vrai.o", None, vrignore),
        IngestionDecision::IgnoredByVrignore(_)
    ));
    assert!(matches!(
        evaluate_ingestion("training/run.log", None, vrignore),
        IngestionDecision::IgnoredByVrignore(_)
    ));

    // 2. Hardcoded secret paths are ALWAYS blocked (even with empty .vrignore)
    assert!(matches!(
        evaluate_ingestion(".env", Some("SONAR_TOKEN=squ_1234567890"), &[]),
        IngestionDecision::BlockedSecretPath(_)
    ));
    assert!(matches!(
        evaluate_ingestion(".vrai/signing.key", Some("deadbeef"), &[]),
        IngestionDecision::BlockedSecretPath(_)
    ));
    assert!(matches!(
        evaluate_ingestion("certs/tls.pem", Some("-----BEGIN PRIVATE KEY-----"), &[]),
        IngestionDecision::BlockedSecretPath(_)
    ));

    // 3. Inline secret snuck into normal code is caught by content scanner
    assert!(matches!(
        evaluate_ingestion(
            "training/train.py",
            Some("TOKEN = 'squ_leaked_token_98a7f12b'"),
            vrignore
        ),
        IngestionDecision::BlockedSecretContent(_)
    ));

    // 4. Versioned binary weights and protected skills.md are ALLOWED into DAG
    assert_eq!(
        evaluate_ingestion("training/weights.bin", None, vrignore),
        IngestionDecision::Allow
    );
    assert_eq!(
        evaluate_ingestion("skills/pinerung-coder/skills.md", Some("# skills"), vrignore),
        IngestionDecision::Allow
    );

    // 5. Governance paths require human PO sign-off when modified
    assert!(is_protected_governance_path("skills/pinerung-coder/skills.md"));
    assert!(is_protected_governance_path(".vrignore"));
    assert!(is_protected_governance_path("policy.toml"));
    assert!(!is_protected_governance_path("training/weights.bin"));
}
`,
  },
  {
    path: 'crates/vcs-core/tests/ingest_tree.rs',
    language: 'rust',
    summary: 'Integration test verifying recursive ingestion of nested files, empty files, empty directories, .vrignore filtering, secret blocking, and full commit snapshots.',
    content: `use std::fs;
use std::path::PathBuf;
use vcs_core::provenance::VerificationStatus;
use vcs_core::storage::DagStore;
use vcs_core::VraiRepository;

fn temp_repo_dir(label: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vrai-{}-{}", label, std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).expect("create temp repo dir");
    dir
}

#[test]
fn recursive_ingest_captures_nested_files_empty_files_and_empty_dirs() {
    let dir = temp_repo_dir("ingest-tree");
    fs::write(dir.join(".vrignore"), "target/\\n*.log\\n").unwrap();
    fs::create_dir_all(dir.join("src")).unwrap();
    fs::create_dir_all(dir.join("empty-dir")).unwrap();
    fs::create_dir_all(dir.join("nested/deep-empty")).unwrap();
    fs::create_dir_all(dir.join("target")).unwrap();

    fs::write(dir.join("src/main.rs"), "fn main() {}\\n").unwrap();
    fs::write(dir.join("empty.txt"), "").unwrap();
    fs::write(dir.join("target/build.bin"), "ignored").unwrap();
    fs::write(dir.join("debug.log"), "ignored").unwrap();
    fs::write(dir.join(".env"), "DB_PASS=secret").unwrap();
    fs::write(dir.join("leak.txt"), "token=squ_1234567890").unwrap();

    let repo = VraiRepository::init(&dir).expect("init repo");
    let summary = repo.ingest_path(".").expect("ingest working tree");

    assert!(summary.tree.contains_key("src/main.rs"), "nested file missing");
    assert!(summary.tree.contains_key("empty.txt"), "empty file missing");
    assert!(summary.tree.contains_key("empty-dir/"), "empty dir missing");
    assert!(summary.tree.contains_key("nested/"), "parent dir missing");
    assert!(summary.tree.contains_key("nested/deep-empty/"), "nested empty dir missing");

    assert!(summary.empty_files >= 1, "expected at least one empty file counted");
    assert!(summary.empty_dirs >= 2, "expected empty-dir/ and nested/deep-empty/ counted");

    assert!(!summary.tree.contains_key("target/"), "target/ should be ignored");
    assert!(!summary.tree.contains_key("debug.log"), "debug.log should be ignored");
    assert!(!summary.tree.contains_key(".env"), ".env must be blocked");
    assert!(!summary.tree.contains_key("leak.txt"), "inline squ_ secret must be blocked");

    assert_eq!(summary.ignored.len(), 2, "expected 2 ignored entries");
    assert_eq!(summary.blocked.len(), 2, "expected 2 blocked secret entries");

    // Verify commit stores the full tree snapshot (not an empty BTreeMap)
    let (tree, _) = repo.snapshot_working_tree().expect("snapshot tree");
    let commit = repo
        .commit_signed("init tree", "human:dev", "init", VerificationStatus::Passed, tree)
        .expect("commit snapshot");
    let stored = repo.db.get_commit(&commit.id).unwrap().expect("read commit");
    assert!(stored.tree.contains_key("empty-dir/"));
    assert!(stored.tree.contains_key("empty.txt"));
    assert!(stored.tree.contains_key("src/main.rs"));

    // Directory manifest holds zero chunks
    let dir_manifest = repo.db.get_manifest(stored.tree.get("empty-dir/").unwrap()).unwrap().unwrap();
    assert!(dir_manifest.is_dir);
    assert!(dir_manifest.chunks.is_empty());

    let _ = fs::remove_dir_all(&dir);
}
`,
  },
  {
    path: '.vrignore',
    language: 'properties',
    summary: 'Repo-tracked ignore rules for ephemeral build caches & logs (keeps binaries/weights tracked via FastCDC).',
    content: `# Vrai ignore rules (.vrignore) — tracked as a protected governance file.
# Secrets (.env, *.key, *.pem, .vrai/**) are ALWAYS hard-blocked by Vrai's Zero Trust engine.

target/
node_modules/
__pycache__/
.scannerwork/
*.log
*.tmp
*.o
.DS_Store
`,
  },
  {
    path: 'skills/pinerung-coder/skills.md',
    language: 'markdown',
    summary: 'PO/Team-validated agent skill contract tracked in Vrai DAG as a protected governance file.',
    content: `# Pinerung Agent Skill Contract (skills.md)

Validated by: **Product Owner + Team**
Governance: Protected path — any modification requires a signed \`human\` attestation.

## Mandatory Agent Rules
1. Never store secrets, API keys, or \`SONAR_TOKEN\` in source code, configs, or commit messages.
2. Operate only in isolated workspaces (\`ws:<agent>\`); never edit \`policy.toml\`, \`.vrignore\`, or \`skills/**\` to bypass gates.
3. Preserve \`ObjectStore + DagStore + AuditLog\` trait boundaries (Pinerung \`PATTERN-TRAIT-STORE\`).
4. Version ML weights (\`training/weights.bin\`) natively via FastCDC; ignore build noise via \`.vrignore\`.
`,
  },
  {
    path: 'policy.toml',
    language: 'toml',
    summary: 'Zero Trust promotion policy defining required attestations for verified and main, SonarQube thresholds, and protected governance paths.',
    content: `# Vrai Zero Trust Promotion Policy (Option B model inside Option A solo footprint)
[gates.incoming]
required = []

[gates.verified]
required = ["compiler", "sonarqube", "rag-review"]
require_distinct_signers = true

[gates.main]
required = ["compiler", "sonarqube", "rag-review", "human"]
require_distinct_signers = true

[sonarqube.thresholds]
max_bugs = 0
max_vulnerabilities = 0
max_security_hotspots = 0
min_coverage = 80.0
max_duplication = 3.0
quality_gate = "OK"

[sonarqube.docker]
server_image = "sonarqube:10.6-community"
scanner_image = "sonarsource/sonar-scanner-cli:5.0.1"

[guidelines]
source = "docs/pinerung-uml/"
require_po_validated = true

[governance]
# Edits to protected paths escalate verified to require a human (PO) attestation
protected_paths = ["policy.toml", ".vrignore", "docs/pinerung-uml/**", "skills/**"]
`,
  },
  {
    path: 'docker-compose.sonarqube.yml',
    language: 'yaml',
    summary: 'Docker Compose stack for Pinerung SonarQube 10.6-community server and sonar-scanner-cli:5.0.1.',
    content: `services:
  sonarqube:
    image: sonarqube:10.6-community
    container_name: vrai-sonarqube
    ports:
      - "9000:9000"
    environment:
      SONAR_ES_BOOTSTRAP_CHECKS_DISABLE: "true"
    volumes:
      - sonarqube_data:/opt/sonarqube/data
      - sonarqube_logs:/opt/sonarqube/logs
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://localhost:9000/api/system/status | grep -q UP"]
      interval: 10s
      timeout: 5s
      retries: 12

  sonar-scanner:
    image: sonarsource/sonar-scanner-cli:5.0.1
    container_name: vrai-sonar-scanner
    depends_on:
      sonarqube:
        condition: service_healthy
    environment:
      SONAR_HOST_URL: http://sonarqube:9000
      SONAR_TOKEN: \${SONAR_TOKEN}
    volumes:
      - .:/usr/src
    profiles: ["scan"]

volumes:
  sonarqube_data:
  sonarqube_logs:
`,
  },
  {
    path: 'sonar-project.properties',
    language: 'properties',
    summary: 'SonarQube project key and scan source paths matching Pinerung quality gate setup.',
    content: `sonar.projectKey=pinerung-vrai-training
sonar.projectName=Vrai Training & Zero Trust MVP
sonar.sources=src,crates,training
sonar.exclusions=target/**,node_modules/**,.vrai/**,**/*.bin
sonar.sourceEncoding=UTF-8
sonar.qualitygate.wait=true
`,
  },
  {
    path: 'docs/pinerung-uml/micro-requirements.uml',
    language: 'uml',
    summary: 'PO & Team validated Pinerung UML micro-requirements flow for RAG reviewer attestations.',
    content: `@startuml
' validated_by: Product Owner + Team (Pinerung micro-requirements v1.2)
title Pinerung Micro-Requirements & Zero Trust Gate Flow

actor "AI Coding Agent" as Agent
participant "Vrai DAG\\n(incoming)" as DAG
participant "CI Compiler\\nGate" as CI
participant "SonarQube Docker\\n(10.6-community)" as Sonar
participant "RAG Reviewer\\n(PO UML Rules)" as RAG
actor "Product Owner" as PO

Agent -> DAG : Submit ws:<agent> node (no branch lock)
DAG -> CI : MR-01 deterministic build & tests
CI --> DAG : sign attestation[compiler]
DAG -> Sonar : MR-02 sonar-scanner-cli:5.0.1 thresholds
Sonar --> DAG : sign attestation[sonarqube] + report BLAKE3
DAG -> RAG : MR-03 validate diff vs PO-validated UML & patterns
RAG --> DAG : sign attestation[rag-review] + guidelinesTreeHash
note over DAG : verified channel requires all 3 distinct signatures
DAG -> PO : Only compliant nodes escalate for human review
PO --> DAG : MR-04 sign attestation[human] -> promote main
@enduml
`,
  },
  {
    path: 'docs/pinerung-uml/patterns.md',
    language: 'markdown',
    summary: 'PO & Team validated Pinerung design patterns referenced by RAG review attestations.',
    content: `# Pinerung Validated Design Patterns & RAG Rules

Validated by: **Product Owner + Team**

- **UML-MR-01 (Lock-Free Isolation)**: Agents mutate code only inside isolated \`ws:<agent>\` pointers; never bypass DAG commits.
- **UML-MR-02 (Judge of Law — SonarQube)**: Before human review, \`sonarqube:10.6-community\` must report \`bugs=0\`, \`vulnerabilities=0\`, \`hotspots=0\`, \`coverage>=80%\`, \`duplication<=3%\`, and gate \`OK\`.
- **UML-MR-03 (Separation of Duties)**: Distinct cryptographic keys sign \`compiler\`, \`sonarqube\`, \`rag-review\`, and \`human\` attestations bound to the exact \`tree_hash\`.
- **PATTERN-TRAIT-STORE**: Keep core logic behind \`ObjectStore + DagStore + AuditLog\` traits.
- **PATTERN-CAS-REPORT**: Store SonarQube JSON and RAG review outputs directly inside Vrai's BLAKE3 chunk store.
`,
  },
  {
    path: 'scripts/rebuild-vrai.sh',
    language: 'bash',
    summary: 'Fast Ubuntu VM script to git pull, auto-sync or locate the Rust crate, incrementally rebuild vrai, and atomically install to ~/.local/bin.',
    content: `#!/usr/bin/env bash
set -euo pipefail

# Fast pull, rebuild, and atomic install script for Vrai on Ubuntu testing VMs.
# Supports BOTH:
#   1. A standalone Rust workspace (Cargo.toml at repo root or --crate-dir)
#   2. The Vrai web-app git repo (auto-syncs src/rustCrate/files.ts into a warm cache dir)
# Keeps target/ warm so incremental rebuilds after \`git pull\` stay quick.

PROFILE="release"
DO_PULL=1
RUN_TESTS=0
LOCKED=0
INSTALL_DIR="\${INSTALL_DIR:-\$HOME/.local/bin}"
CRATE_DIR="\${CRATE_DIR:-}"

usage() {
  cat <<'EOF'
Usage: scripts/rebuild-vrai.sh [options]

Options:
  --fast, --dev       Build incremental debug binary (much faster compile on small VMs)
  --release           Build optimized release binary (default)
  --no-pull           Skip \`git pull --ff-only\`
  --test              Run \`cargo test --workspace\` before installing
  --locked            Pass \`--locked\` to cargo commands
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
    echo "Error: '$cmd' not found. Load Rust with: source \\"\\$HOME/.cargo/env\\"" >&2
    exit 1
  fi
done

# Resolve repository / script root
SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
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

  if [[ "\${#runner[@]}" -eq 0 ]]; then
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
  if [[ "\${runner[0]}" == "bun" ]]; then
    VRAI_SYNC_DEST="$dest" bun -e "$js_code"
  else
    VRAI_SYNC_DEST="$dest" "\${runner[@]}" -e "$js_code" || {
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
  CARGO_DIR="\${XDG_CACHE_HOME:-\$HOME/.cache}/vrai-rust-mvp"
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
if [[ -z "\${RUSTC_WRAPPER:-}" ]] && command -v sccache >/dev/null 2>&1; then
  export RUSTC_WRAPPER="sccache"
  echo "==> Using sccache compiler cache"
fi

if [[ -z "\${RUSTFLAGS:-}" ]] && command -v mold >/dev/null 2>&1 && command -v clang >/dev/null 2>&1; then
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
  echo "==> Running cargo test \${TEST_FLAGS[*]}..."
  cargo test "\${TEST_FLAGS[@]}"
fi

echo "==> Building vrai ($PROFILE) in $CARGO_DIR using $(nproc) CPU core(s)..."
cargo build "\${CARGO_FLAGS[@]}"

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
echo "==> Installed $DEST_BIN ($PROFILE) in \${ELAPSED}s"

case ":$PATH:" in
  *":$INSTALL_DIR:"*) ;;
  *)
    echo "Warning: $INSTALL_DIR is not in your PATH."
    echo "Add this to ~/.bashrc: export PATH=\\"$INSTALL_DIR:\\$PATH\\""
    ;;
esac
`,
  },
];

export async function downloadRustCrateZip(): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder('vrai-rust-mvp');
  if (!root) return;
  for (const file of RUST_CRATE_FILES) {
    root.file(
      file.path,
      file.content,
      file.path.endsWith('.sh') ? { unixPermissions: '755' } : undefined,
    );
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vrai-rust-mvp.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

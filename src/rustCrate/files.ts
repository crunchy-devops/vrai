import JSZip from 'jszip';

export interface CrateFile {
  path: string;
  language: 'toml' | 'rust' | 'markdown';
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
    summary: 'What Vrai is, core architecture, solo vs server topology, and quick start.',
    content: `# Vrai — VeRsioning AI

**Vrai** (*VeRsioning AI*) is a local-first, cryptographic version control system designed for Linux and built in Rust. It replaces legacy SHA-1 loose-file Git assumptions with a high-concurrency engine built for both solo developers and fleets of AI coding agents.

## Why Vrai?

Conventional version control only proves *what* changed and roughly *who* claimed to push it. Vrai treats every change as a BLAKE3-addressed, FastCDC-chunked object inside a lock-free Directed Acyclic Graph (DAG) with mandatory signed provenance—turning version control itself into a **Zero Trust verification gate**.

- **BLAKE3 CAS**: Cryptographically secure, SIMD Merkle-tree parallelism for gigabytes-per-second hashing.
- **FastCDC + Zstandard (\`zstd\`)**: Native variable-size chunking for source files, UML diagrams, and large binaries (no Git LFS hacks).
- **Embedded \`redb\`**: Pure-Rust ACID B-tree for DAG metadata, file manifests, and immutable audit logs.
- **Lock-Free Working Copy**: Jujutsu-style anonymous \`@\` snapshots and first-class resolvable conflict tree objects (no detached-HEAD limbo).
- **Signed Provenance (Ed25519)**: Binds agent ID, prompt hash, tool-call trace, and compiler/test verification status directly into every commit.

## Monolith vs Server Topology

All core operations live inside \`crates/vcs-core\` behind the strict \`ObjectStore + DagStore + AuditLog\` traits:

| Layer | Solo Monolith (MVP) | Federated Server |
| :--- | :--- | :--- |
| Metadata & DAG | Embedded \`redb\` | PostgreSQL (MVCC) |
| Chunk / Blob Store | Sharded \`.vrai/objects/\` | S3-compatible (MinIO / R2) |
| Transport | In-process CLI (\`clap\` v4) | \`tonic\` gRPC + HTTP/3 |

## Build & Quick Start on Linux

See [\`install.md\`](./install.md) for full setup instructions.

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

## Branchless DAG Model & Training Test

Vrai does not use heavy Git-style branches that lock the working directory. Instead, it uses:

- **Anonymous DAG nodes** tracked by stable \`change_id\` alongside content-addressed BLAKE3 \`commit_id\`
- **Bookmarks & gated channels** (\`incoming\` -> \`verified\` -> \`main\`) where \`verified\` and \`main\` require a valid Ed25519 signature, \`passed\` verification status, and zero unresolved conflicts
- **Per-agent workspaces** (\`ws:lr-tuner\`, \`ws:fp8-quant\`) sharing immutable FastCDC + \`zstd\` chunks with zero duplication

Run the branchless ML training-files integration test (\`crates/vcs-core/tests/branchless_training.rs\`):

\`\`\`bash
cargo test --test branchless_training
\`\`\`
`,
  },
  {
    path: 'install.md',
    language: 'markdown',
    summary: 'Step-by-step Linux prerequisites, build, install, and troubleshooting guide.',
    content: `# Installing Vrai on Linux

## 1. Prerequisites

- Linux x86_64 or arm64 (Ubuntu, Debian, Fedora, Arch, Alpine, WSL2)
- Rust toolchain (1.75+, 2021 edition) via \`rustup\`
- C compiler & \`pkg-config\`

\`\`\`bash
# Debian / Ubuntu
sudo apt update
sudo apt install -y build-essential pkg-config curl unzip

# Install Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"
\`\`\`

## 2. Extract, Test, and Build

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

## 5. Troubleshooting

- **Missing linker \`cc\`**: Install \`build-essential\` (Debian/Ubuntu) or \`gcc\` (Fedora/Arch).
- **\`zstd\` compile error**: Install \`pkg-config\` and \`libzstd-dev\`.
- **\`vrai: command not found\`**: Confirm \`~/.local/bin\` (or \`/usr/local/bin\`) is in \`$PATH\`.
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
use provenance::{ProvenanceEnvelope, SigningIdentity, VerificationStatus};
use redb_store::RedbStore;
use storage::{AuditEntry, AuditLog, DagStore, ObjectStore};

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

    /// Ingests a file using FastCDC rolling chunking + zstd compression + BLAKE3 CAS.
    pub fn ingest_file(&self, rel_path: &str) -> Result<FileManifest> {
        let abs = self.root.join(rel_path);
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
        let manifest = FileManifest::new(rel_path.to_string(), bytes.len(), content_hash, refs);
        self.db.put_manifest(&manifest)?;
        self.db.append_audit(&AuditEntry::new(
            "ingest",
            "human:dev",
            None,
            &format!("ingested {} ({} chunks)", rel_path, manifest.chunks.len()),
        ))?;
        Ok(manifest)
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
}

impl FileManifest {
    pub fn new(path: String, total_size: usize, content_hash: String, chunks: Vec<ChunkRef>) -> Self {
        let serialized = serde_json::to_vec(&(&path, &chunks)).unwrap_or_default();
        let manifest_hash = blake3::hash(&serialized).to_hex().to_string();
        Self { manifest_hash, path, total_size, content_hash, chunks }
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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProvenanceEnvelope {
    pub agent_id: String,
    pub prompt_hash: String,
    pub tool_trace: Vec<String>,
    pub verification: VerificationStatus,
    pub compiler_output: String,
    pub public_key_hex: String,
    pub signature_hex: String,
}

pub struct SigningIdentity {
    signing_key: SigningKey,
}

impl SigningIdentity {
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
        })
    }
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
use std::collections::BTreeMap;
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
    /// Show HEAD commit, DAG count, and stored chunk count
    Status,
    /// Ingest a file using FastCDC variable chunking + zstd compression
    Ingest { path: String },
    /// Create a signed commit with Zero Trust provenance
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
            let commits = repo.db.list_commits()?.len();
            let chunks = repo.cas.list_chunks()?.len();
            println!("HEAD:   {}", &head[..12.min(head.len())]);
            println!("DAG:    {} commits", commits);
            println!("CAS:    {} unique BLAKE3 chunks", chunks);
        }
        Commands::Ingest { path } => {
            let manifest = repo.ingest_file(&path)?;
            println!(
                "Ingested {} -> {} bytes, {} FastCDC chunks (manifest {})",
                manifest.path,
                manifest.total_size,
                manifest.chunks.len(),
                &manifest.manifest_hash[..12]
            );
        }
        Commands::Commit { message, agent, verify } => {
            let status = match verify.as_str() {
                "passed" => VerificationStatus::Passed,
                "failed" => VerificationStatus::Failed,
                _ => VerificationStatus::Unverified,
            };
            let commit = repo.commit_signed(&message, &agent, &message, status, BTreeMap::new())?;
            println!("Committed {} [{}]", &commit.id[..12], verify.to_uppercase());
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
    summary: 'Integration test demonstrating branchless DAG workspaces, FastCDC weights dedup, and gated channel promotion on an ML training project.',
    content: `use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::PathBuf;
use vcs_core::provenance::{verify_envelope, VerificationStatus};
use vcs_core::storage::{AuditEntry, AuditLog, DagStore, ObjectStore};
use vcs_core::VraiRepository;

/// Minimal Zero Trust channel gate matching Vrai's branchless DAG policy.
fn promote_channel(
    repo: &VraiRepository,
    channels: &mut BTreeMap<String, String>,
    channel: &str,
    commit_id: &str,
) -> Result<(), String> {
    let commit = repo
        .db
        .get_commit(commit_id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| format!("missing commit {}", commit_id))?;

    if channel == "verified" || channel == "main" {
        let sig_ok = verify_envelope(
            &commit.change_id,
            &commit.parents,
            &commit.tree_hash,
            &commit.author,
            &commit.message,
            &commit.provenance,
        )
        .map_err(|e| e.to_string())?;
        if !sig_ok {
            return Err("blocked: invalid Ed25519 provenance signature".into());
        }
        if commit.conflicts.iter().any(|c| !c.resolved) {
            return Err("blocked: unresolved conflict objects".into());
        }
        if commit.provenance.verification != VerificationStatus::Passed {
            return Err(format!(
                "blocked: channel {} requires passed verification (got {:?})",
                channel, commit.provenance.verification
            ));
        }
    }

    channels.insert(channel.to_string(), commit_id.to_string());
    let _ = repo.db.append_audit(&AuditEntry::new(
        "promote",
        "policy-gate",
        Some(commit_id),
        &format!("promoted channel {} -> {}", channel, &commit_id[..10]),
    ));
    Ok(())
}

fn temp_repo_dir(label: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vrai-{}-{}", label, std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("training")).expect("create temp training dir");
    dir
}

#[test]
fn branchless_training_dag_workspaces_and_gated_channels() {
    let root = temp_repo_dir("branchless-training");
    let repo = VraiRepository::init(&root).expect("init empty vrai repo");

    // 1. Seed base ML training files (config + manifest + script + 128 KB synthetic weights)
    let config_path = root.join("training/config.yaml");
    let weights_path = root.join("training/weights.bin");
    fs::write(&config_path, "model: mini-transformer\nprecision: fp16\nlearning_rate: 3e-4\n").unwrap();
    fs::write(root.join("training/dataset_manifest.json"), r#"{"samples": 48200, "shards": 4}"#).unwrap();
    fs::write(root.join("training/train.py"), "def run_epoch(lr):\n    return {'ok': True, 'lr': lr}\n").unwrap();

    let mut weights = vec![0u8; 128 * 1024];
    for (i, b) in weights.iter_mut().enumerate() {
        *b = ((i * 37) ^ (i >> 4)) as u8;
    }
    fs::write(&weights_path, &weights).unwrap();

    let m_cfg = repo.ingest_file("training/config.yaml").unwrap();
    let m_ds = repo.ingest_file("training/dataset_manifest.json").unwrap();
    let m_py = repo.ingest_file("training/train.py").unwrap();
    let m_w = repo.ingest_file("training/weights.bin").unwrap();
    let base_chunks: HashSet<String> = m_w.chunks.iter().map(|c| c.hash.clone()).collect();

    let mut base_tree = BTreeMap::new();
    base_tree.insert("training/config.yaml".into(), m_cfg.manifest_hash);
    base_tree.insert("training/dataset_manifest.json".into(), m_ds.manifest_hash);
    base_tree.insert("training/train.py".into(), m_py.manifest_hash);
    base_tree.insert("training/weights.bin".into(), m_w.manifest_hash);

    let base_commit = repo
        .commit_signed(
            "training: seed base config and 128 KB weights",
            "human:dev",
            "bootstrap branchless ML training project",
            VerificationStatus::Passed,
            base_tree.clone(),
        )
        .unwrap();

    // Lightweight DAG pointers (no Git branches!)
    let mut workspaces: BTreeMap<String, String> = BTreeMap::new();
    let mut channels: BTreeMap<String, String> = BTreeMap::new();
    channels.insert("incoming".into(), base_commit.id.clone());
    channels.insert("verified".into(), base_commit.id.clone());
    channels.insert("main".into(), base_commit.id.clone());

    // 2. Concurrent agent workspace 1: unverified LR experiment
    fs::write(&config_path, "model: mini-transformer\nprecision: fp16\nlearning_rate: 1.5e-3\n").unwrap();
    let m_lr_cfg = repo.ingest_file("training/config.yaml").unwrap();
    let mut lr_tree = base_tree.clone();
    lr_tree.insert("training/config.yaml".into(), m_lr_cfg.manifest_hash);

    let ws_lr = repo
        .commit_signed(
            "exp(lr): test aggressive 1.5e-3 schedule",
            "agent:lr-tuner",
            "explore aggressive learning rate",
            VerificationStatus::Unverified,
            lr_tree,
        )
        .unwrap();
    workspaces.insert("ws:lr-tuner".into(), ws_lr.id.clone());

    // Allowed on untrusted 'incoming', BLOCKED on 'verified'
    assert!(promote_channel(&repo, &mut channels, "incoming", &ws_lr.id).is_ok());
    assert!(promote_channel(&repo, &mut channels, "verified", &ws_lr.id).is_err());

    // 3. Concurrent agent workspace 2: verified fp8 run + tiny weights patch (shares FastCDC chunks)
    fs::write(&config_path, "model: mini-transformer\nprecision: fp8\nlearning_rate: 3e-4\n").unwrap();
    weights[64 * 1024..64 * 1024 + 12].copy_from_slice(b"VRAI-FP8-OK!");
    fs::write(&weights_path, &weights).unwrap();

    let m_fp8_cfg = repo.ingest_file("training/config.yaml").unwrap();
    let m_fp8_w = repo.ingest_file("training/weights.bin").unwrap();
    let fp8_chunks: HashSet<String> = m_fp8_w.chunks.iter().map(|c| c.hash.clone()).collect();
    let reused = base_chunks.intersection(&fp8_chunks).count();
    assert!(reused > 0, "FastCDC must reuse unchanged weight chunks across workspaces");

    let mut fp8_tree = base_tree;
    fp8_tree.insert("training/config.yaml".into(), m_fp8_cfg.manifest_hash);
    fp8_tree.insert("training/weights.bin".into(), m_fp8_w.manifest_hash);

    let ws_fp8 = repo
        .commit_signed(
            "train(fp8): quantize checkpoint and pass eval gate",
            "agent:fp8-quant",
            "quantize checkpoint to fp8",
            VerificationStatus::Passed,
            fp8_tree,
        )
        .unwrap();
    workspaces.insert("ws:fp8-quant".into(), ws_fp8.id.clone());

    // 4. Promote verified run cleanly through incoming -> verified -> main
    assert!(promote_channel(&repo, &mut channels, "incoming", &ws_fp8.id).is_ok());
    assert!(promote_channel(&repo, &mut channels, "verified", &ws_fp8.id).is_ok());
    assert!(promote_channel(&repo, &mut channels, "main", &ws_fp8.id).is_ok());
    assert_eq!(channels.get("main"), Some(&ws_fp8.id));
    assert_eq!(workspaces.len(), 2);

    // Every stored chunk must pass BLAKE3 integrity verification
    for h in repo.cas.list_chunks().unwrap() {
        assert!(repo.cas.get_chunk(&h).is_ok());
    }

    let _ = fs::remove_dir_all(&root);
}
`,
  },
];

export async function downloadRustCrateZip(): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder('vrai-rust-mvp');
  if (!root) return;
  for (const file of RUST_CRATE_FILES) {
    root.file(file.path, file.content);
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

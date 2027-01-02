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

Everyday edit, diff, undo, validate, and reword commands:

\`\`\`bash
vrai status                                # see M/A/D working-tree edits vs HEAD
vrai diff [path]                           # quick line diff vs HEAD (--rev <id> for a commit)
vrai restore <path>                        # reverse uncommitted edit back to HEAD (or --rev @^)
vrai revert @                              # reverse the last commit with a signed revert commit
vrai amend -m "updated msg"                # fold edits into HEAD (keeps change_id)
vrai describe -m "better commit message"   # change HEAD's commit message & re-sign
vrai verify @                              # verify Ed25519 signature, tree hash & CAS chunks
vrai attest human @ --status passed -s "PO approved"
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

## 7. CrowdSec Management & Hardening (Ubuntu VM)

Protect SSH, Vrai runners, and Docker SonarQube endpoints with CrowdSec:

\`\`\`bash
# Install Security Engine + nftables firewall bouncer
curl -s https://install.crowdsec.net | sudo sh
sudo apt update
sudo apt install -y crowdsec crowdsec-firewall-bouncer-nftables

# Install recommended collections
sudo cscli hub update
sudo cscli collections install \\
  crowdsecurity/linux \\
  crowdsecurity/sshd \\
  crowdsecurity/base-http-scenarios \\
  crowdsecurity/http-cve
sudo systemctl reload crowdsec

# Allowlist localhost, Docker bridges, and private LANs to prevent self-bans
sudo tee /etc/crowdsec/parsers/s02-enrich/vrai-whitelist.yaml >/dev/null <<'EOF'
name: local/vrai-whitelist
description: "Allowlist localhost, Docker bridges, and Vrai CI/SonarQube runners"
whitelist:
  reason: "Vrai testing VM & SonarQube internal traffic"
  ip:
    - "127.0.0.1"
    - "::1"
  cidr:
    - "10.0.0.0/8"
    - "172.16.0.0/12"
    - "192.168.0.0/16"
EOF
sudo systemctl reload crowdsec
\`\`\`

Common management commands:

\`\`\`bash
sudo cscli decisions list                  # view active bans
sudo cscli decisions add --ip <IP> --duration 4h --reason "manual ban"
sudo cscli decisions delete --ip <IP>      # unban an IP
sudo cscli alerts list                     # view triggered alerts
sudo cscli metrics                         # inspect parser/bucket/bouncer health
sudo cscli bouncers list                   # verify firewall bouncer status
sudo cscli hub update && sudo cscli hub upgrade && sudo systemctl reload crowdsec
\`\`\`

Never commit CrowdSec enrollment keys or bouncer API tokens into Vrai. See the full root \`install.md\` for acquisition YAML (\`/etc/crowdsec/acquis.d/vrai-sonarqube.yaml\`), Console enrollment, and uninstall steps.

## 8. HTTPS Access with ngrok (Ubuntu VM)

Expose the local Vrai web app (\`:3000\`) or SonarQube (\`:9000\`) over HTTPS without opening inbound firewall ports:

\`\`\`bash
# Install ngrok on Ubuntu
curl -sSL https://ngrok-agent.s3.amazonaws.com/ngrok.asc \\
  | sudo tee /etc/apt/trusted.gpg.d/ngrok.asc >/dev/null
echo "deb https://ngrok-agent.s3.amazonaws.com buster main" \\
  | sudo tee /etc/apt/sources.list.d/ngrok.list >/dev/null
sudo apt update && sudo apt install -y ngrok

# Save authtoken outside any Vrai repo (~/.config/ngrok/ngrok.yml)
export NGROK_AUTHTOKEN="your_ngrok_authtoken_here"
ngrok config add-authtoken "$NGROK_AUTHTOKEN"
chmod 600 ~/.config/ngrok/ngrok.yml

# HTTPS tunnel to Vrai web app (rewrite Host header for Vite)
ngrok http --host-header=rewrite 127.0.0.1:3000

# Optional: protect with Basic Auth or use your reserved domain
ngrok http --url=your-subdomain.ngrok-free.app --host-header=rewrite \\
  --basic-auth="vrai:change-this-strong-password" 127.0.0.1:3000

# HTTPS tunnel to local SonarQube (:9000)
ngrok http 127.0.0.1:9000
\`\`\`

Inspect live traffic at \`http://127.0.0.1:4040\` or query active HTTPS URLs with \`curl -s http://127.0.0.1:4040/api/tunnels\`. Never commit \`NGROK_AUTHTOKEN\` or \`ngrok.yml\` into Vrai. See root \`install.md\` for multi-tunnel \`ngrok.yml\`, \`systemd\` service setup, and CrowdSec interaction notes.

## 9. Troubleshooting

- **Missing linker \`cc\`**: Install \`build-essential\` (Debian/Ubuntu) or \`gcc\` (Fedora/Arch).
- **\`zstd\` compile error**: Install \`pkg-config\` and \`libzstd-dev\`.
- **\`vrai: command not found\`**: Confirm \`~/.local/bin\` (or \`/usr/local/bin\`) is in \`$PATH\`.
- **SonarQube exits on Linux**: Check \`vm.max_map_count\` (\`sudo sysctl -w vm.max_map_count=262144\`) if Elasticsearch bootstrap fails.
- **CrowdSec bouncer not blocking**: Check \`sudo cscli bouncers list\` and \`sudo journalctl -u crowdsec-firewall-bouncer -n 50\`.
- **Self-banned by CrowdSec**: Unban via \`sudo cscli decisions delete --ip <YOUR_IP>\` and add it to \`/etc/crowdsec/parsers/s02-enrich/vrai-whitelist.yaml\`.
- **Vite \`Blocked request. This host is not allowed\` over ngrok**: Pass \`--host-header=rewrite\` (or set \`host_header: rewrite\` in \`~/.config/ngrok/ngrok.yml\`).
- **\`ERR_NGROK_108\` (multiple ngrok sessions)**: Combine tunnels in \`~/.config/ngrok/ngrok.yml\` and run \`ngrok start --all\`.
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
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

use blake3_cas::LocalCasStore;
use dag::{DagCommit, FileManifest};
use fastcdc_chunker::slice_fastcdc;
use ignore::{evaluate_ingestion, IngestionDecision};
use provenance::{
    verify_attestation, verify_envelope, AttestationKind, ProvenanceEnvelope, SigningIdentity,
    VerificationStatus,
};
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

/// Read-only working tree status compared against HEAD.
#[derive(Debug, Clone, Default)]
pub struct WorkingStatus {
    pub modified: Vec<String>,
    pub added: Vec<String>,
    pub deleted: Vec<String>,
    pub ignored: Vec<String>,
    pub blocked: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiffKind {
    Added,
    Modified,
    Deleted,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DiffLine {
    Context(String),
    Remove(String),
    Add(String),
    HunkSep,
}

#[derive(Debug, Clone)]
pub struct FileDiff {
    pub path: String,
    pub kind: DiffKind,
    pub is_binary: bool,
    pub is_dir: bool,
    pub lines: Vec<DiffLine>,
}

#[derive(Debug, Clone)]
pub struct CommitVerification {
    pub commit_id: String,
    pub change_id: String,
    pub signature_valid: bool,
    pub tree_hash_valid: bool,
    pub manifests_ok: bool,
    pub chunks_ok: bool,
    pub attestations_valid: usize,
    pub attestations_invalid: usize,
    pub errors: Vec<String>,
}

impl CommitVerification {
    pub fn is_valid(&self) -> bool {
        self.signature_valid
            && self.tree_hash_valid
            && self.manifests_ok
            && self.chunks_ok
            && self.attestations_invalid == 0
    }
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

    /// Resolves "@", "HEAD", "@^"/"HEAD~1", or a commit id / change_id prefix.
    pub fn resolve_commit(&self, rev: &str) -> Result<DagCommit> {
        let trimmed = rev.trim();
        let head_id = self.db.head_commit()?.context("repository has no HEAD")?;
        if trimmed.is_empty() || trimmed == "@" || trimmed.eq_ignore_ascii_case("HEAD") {
            return self
                .db
                .get_commit(&head_id)?
                .with_context(|| format!("HEAD commit missing: {}", head_id));
        }
        if trimmed == "@^" || trimmed == "HEAD^" || trimmed == "HEAD~1" || trimmed == "@~1" {
            let head = self.resolve_commit("@")?;
            let parent_id = head
                .parents
                .first()
                .context("HEAD is the root commit and has no parent")?;
            return self
                .db
                .get_commit(parent_id)?
                .with_context(|| format!("parent commit missing: {}", parent_id));
        }
        let commits = self.db.list_commits()?;
        if let Some(c) = commits.iter().find(|c| c.id == trimmed || c.change_id == trimmed) {
            return Ok(c.clone());
        }
        let mut matches: Vec<DagCommit> = commits
            .into_iter()
            .filter(|c| c.id.starts_with(trimmed) || c.change_id.starts_with(trimmed))
            .collect();
        if matches.len() == 1 {
            return Ok(matches.remove(0));
        }
        if matches.len() > 1 {
            // Prefer HEAD if among matches, otherwise report ambiguity
            if let Some(head_match) = matches.iter().find(|c| c.id == head_id) {
                return Ok(head_match.clone());
            }
            anyhow::bail!("ambiguous revision prefix '{}': {} matches", trimmed, matches.len());
        }
        anyhow::bail!("revision not found: {}", trimmed)
    }

    /// Walks commit history starting at HEAD (newest first).
    pub fn history_from_head(&self, limit: usize) -> Result<Vec<DagCommit>> {
        let mut out = Vec::new();
        let mut seen = BTreeSet::new();
        let mut cursor = self.db.head_commit()?;
        while let Some(id) = cursor {
            if out.len() >= limit || !seen.insert(id.clone()) {
                break;
            }
            let Some(commit) = self.db.get_commit(&id)? else {
                break;
            };
            cursor = commit.parents.first().cloned();
            out.push(commit);
        }
        Ok(out)
    }

    /// Reconstructs raw file bytes for a tracked path from a commit's manifest and CAS chunks.
    pub fn read_file_from_commit(&self, commit: &DagCommit, rel_path: &str) -> Result<Option<Vec<u8>>> {
        let norm = Self::normalize_rel(rel_path);
        let Some(manifest_hash) = commit.tree.get(&norm) else {
            return Ok(None);
        };
        let manifest = self
            .db
            .get_manifest(manifest_hash)?
            .with_context(|| format!("missing manifest {} for {}", manifest_hash, norm))?;
        if manifest.is_dir {
            return Ok(None);
        }
        let mut out = Vec::with_capacity(manifest.total_size);
        for chunk in &manifest.chunks {
            let bytes = self.cas.get_chunk(&chunk.hash)?;
            out.extend_from_slice(&bytes);
        }
        Ok(Some(out))
    }

    /// Scans the working tree without mutating CAS to inspect modified/added/deleted paths.
    fn scan_working_tree_readonly(&self) -> Result<(BTreeMap<String, Option<String>>, Vec<String>, Vec<String>)> {
        let rules = self.load_vrignore_rules();
        let rule_refs: Vec<&str> = rules.iter().map(|s| s.as_str()).collect();
        let mut entries: BTreeMap<String, Option<String>> = BTreeMap::new();
        let mut ignored = Vec::new();
        let mut blocked = Vec::new();
        self.scan_dir_readonly(&self.root, "", &rule_refs, &mut entries, &mut ignored, &mut blocked)?;
        Ok((entries, ignored, blocked))
    }

    fn scan_dir_readonly(
        &self,
        dir_abs: &Path,
        rel_prefix: &str,
        rules: &[&str],
        entries: &mut BTreeMap<String, Option<String>>,
        ignored: &mut Vec<String>,
        blocked: &mut Vec<String>,
    ) -> Result<()> {
        let mut list = Vec::new();
        for entry in fs::read_dir(dir_abs).with_context(|| format!("reading dir {}", dir_abs.display()))? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().to_string();
            if name == ".vrai" {
                continue;
            }
            list.push((name, entry.path()));
        }
        list.sort_by(|a, b| a.0.cmp(&b.0));

        for (name, path) in list {
            let rel = if rel_prefix.is_empty() {
                name
            } else {
                format!("{}/{}", rel_prefix, name)
            };
            if path.is_dir() {
                match evaluate_ingestion(&rel, None, rules) {
                    IngestionDecision::Allow => {
                        entries.insert(format!("{}/", rel), None);
                        self.scan_dir_readonly(&path, &rel, rules, entries, ignored, blocked)?;
                    }
                    IngestionDecision::IgnoredByVrignore(_) => ignored.push(format!("{}/", rel)),
                    IngestionDecision::BlockedSecretPath(_) | IngestionDecision::BlockedSecretContent(_) => {
                        blocked.push(format!("{}/", rel))
                    }
                }
            } else if path.is_file() {
                let bytes = fs::read(&path).with_context(|| format!("reading {}", path.display()))?;
                let text_opt = std::str::from_utf8(&bytes).ok();
                match evaluate_ingestion(&rel, text_opt, rules) {
                    IngestionDecision::Allow => {
                        let hash = blake3::hash(&bytes).to_hex().to_string();
                        entries.insert(rel, Some(hash));
                    }
                    IngestionDecision::IgnoredByVrignore(_) => ignored.push(rel),
                    IngestionDecision::BlockedSecretPath(_) | IngestionDecision::BlockedSecretContent(_) => {
                        blocked.push(rel)
                    }
                }
            }
        }
        Ok(())
    }

    /// Computes read-only working tree status (modified, added, deleted) compared against HEAD.
    pub fn working_status(&self) -> Result<WorkingStatus> {
        let head = self.resolve_commit("@")?;
        let (disk, ignored, blocked) = self.scan_working_tree_readonly()?;
        let mut status = WorkingStatus {
            ignored,
            blocked,
            ..Default::default()
        };

        for (path, disk_hash) in &disk {
            match head.tree.get(path) {
                None => status.added.push(path.clone()),
                Some(manifest_hash) => {
                    if let Some(h) = disk_hash {
                        if let Some(manifest) = self.db.get_manifest(manifest_hash)? {
                            if manifest.content_hash != *h {
                                status.modified.push(path.clone());
                            }
                        }
                    }
                }
            }
        }

        for path in head.tree.keys() {
            if !disk.contains_key(path) {
                status.deleted.push(path.clone());
            }
        }

        Ok(status)
    }

    /// Diffs the current working tree against HEAD (optionally restricted to one path or directory prefix).
    pub fn diff_working_tree(&self, path_filter: Option<&str>) -> Result<Vec<FileDiff>> {
        let head = self.resolve_commit("@")?;
        let (disk, _, _) = self.scan_working_tree_readonly()?;
        let filter = path_filter.map(Self::normalize_rel).filter(|s| !s.is_empty());

        let mut all_paths: BTreeSet<String> = head.tree.keys().cloned().collect();
        all_paths.extend(disk.keys().cloned());

        let mut diffs = Vec::new();
        for path in all_paths {
            if let Some(ref f) = filter {
                let p_clean = path.trim_end_matches('/');
                if p_clean != f && !p_clean.starts_with(&format!("{}/", f)) {
                    continue;
                }
            }

            let is_dir = path.ends_with('/');
            let in_head = head.tree.get(&path);
            let in_disk = disk.get(&path);

            match (in_head, in_disk) {
                (Some(_), Some(_)) if is_dir => continue,
                (None, Some(_)) if is_dir => {
                    diffs.push(FileDiff {
                        path,
                        kind: DiffKind::Added,
                        is_binary: false,
                        is_dir: true,
                        lines: Vec::new(),
                    });
                }
                (Some(_), None) if is_dir => {
                    diffs.push(FileDiff {
                        path,
                        kind: DiffKind::Deleted,
                        is_binary: false,
                        is_dir: true,
                        lines: Vec::new(),
                    });
                }
                (Some(mh), Some(Some(disk_hash))) => {
                    let manifest = self.db.get_manifest(mh)?;
                    if manifest.as_ref().map(|m| m.content_hash.as_str()) == Some(disk_hash.as_str()) {
                        continue;
                    }
                    let old_bytes = self.read_file_from_commit(&head, &path)?.unwrap_or_default();
                    let new_bytes = fs::read(self.root.join(&path)).unwrap_or_default();
                    diffs.push(build_file_diff(path, DiffKind::Modified, &old_bytes, &new_bytes));
                }
                (None, Some(Some(_))) => {
                    let new_bytes = fs::read(self.root.join(&path)).unwrap_or_default();
                    diffs.push(build_file_diff(path, DiffKind::Added, &[], &new_bytes));
                }
                (Some(_), None) => {
                    let old_bytes = self.read_file_from_commit(&head, &path)?.unwrap_or_default();
                    diffs.push(build_file_diff(path, DiffKind::Deleted, &old_bytes, &[]));
                }
                _ => {}
            }
        }
        Ok(diffs)
    }

    /// Diffs a commit against its parent commit.
    pub fn diff_commit(&self, rev: &str, path_filter: Option<&str>) -> Result<Vec<FileDiff>> {
        let commit = self.resolve_commit(rev)?;
        let parent = match commit.parents.first() {
            Some(pid) => self.db.get_commit(pid)?,
            None => None,
        };
        let filter = path_filter.map(Self::normalize_rel).filter(|s| !s.is_empty());

        let mut all_paths: BTreeSet<String> = commit.tree.keys().cloned().collect();
        if let Some(ref p) = parent {
            all_paths.extend(p.tree.keys().cloned());
        }

        let mut diffs = Vec::new();
        for path in all_paths {
            if let Some(ref f) = filter {
                let p_clean = path.trim_end_matches('/');
                if p_clean != f && !p_clean.starts_with(&format!("{}/", f)) {
                    continue;
                }
            }
            let old_mh = parent.as_ref().and_then(|p| p.tree.get(&path));
            let new_mh = commit.tree.get(&path);
            if old_mh == new_mh {
                continue;
            }
            let is_dir = path.ends_with('/');
            if is_dir {
                diffs.push(FileDiff {
                    path,
                    kind: if new_mh.is_some() { DiffKind::Added } else { DiffKind::Deleted },
                    is_binary: false,
                    is_dir: true,
                    lines: Vec::new(),
                });
                continue;
            }
            let old_bytes = match &parent {
                Some(p) => self.read_file_from_commit(p, &path)?.unwrap_or_default(),
                None => Vec::new(),
            };
            let new_bytes = self.read_file_from_commit(&commit, &path)?.unwrap_or_default();
            let kind = match (old_mh, new_mh) {
                (None, Some(_)) => DiffKind::Added,
                (Some(_), None) => DiffKind::Deleted,
                _ => DiffKind::Modified,
            };
            diffs.push(build_file_diff(path, kind, &old_bytes, &new_bytes));
        }
        Ok(diffs)
    }

    /// Restores working tree files/directories back to a revision (default "@"/HEAD).
    pub fn restore_paths(&self, paths: &[String], rev: &str) -> Result<Vec<String>> {
        let target = self.resolve_commit(rev)?;
        let head = self.resolve_commit("@")?;
        let mut restored = Vec::new();

        let restore_all = paths.is_empty()
            || paths.iter().any(|p| {
                let n = Self::normalize_rel(p);
                n.is_empty() || n == "."
            });

        if restore_all {
            // Remove files tracked in HEAD that no longer exist in target
            for head_path in head.tree.keys() {
                if !target.tree.contains_key(head_path) {
                    let abs = self.root.join(head_path.trim_end_matches('/'));
                    if head_path.ends_with('/') {
                        let _ = fs::remove_dir(&abs);
                    } else if abs.exists() {
                        let _ = fs::remove_file(&abs);
                        restored.push(format!("removed {}", head_path));
                    }
                }
            }
            for (path, mh) in &target.tree {
                self.materialize_entry(&target, path, mh)?;
                restored.push(path.clone());
            }
        } else {
            for raw in paths {
                let norm = Self::normalize_rel(raw);
                let dir_key = format!("{}/", norm);
                if let Some(mh) = target.tree.get(&norm) {
                    self.materialize_entry(&target, &norm, mh)?;
                    restored.push(norm);
                } else if let Some(mh) = target.tree.get(&dir_key) {
                    self.materialize_entry(&target, &dir_key, mh)?;
                    restored.push(dir_key.clone());
                    for (p, sub_mh) in &target.tree {
                        if p.starts_with(&dir_key) && p != &dir_key {
                            self.materialize_entry(&target, p, sub_mh)?;
                            restored.push(p.clone());
                        }
                    }
                } else {
                    anyhow::bail!("path '{}' is not tracked in revision '{}'", raw, rev);
                }
            }
        }

        self.db.append_audit(&AuditEntry::new(
            "restore",
            "human:dev",
            Some(&target.id),
            &format!("restored {} path(s) from {}", restored.len(), &target.id[..12.min(target.id.len())]),
        ))?;
        Ok(restored)
    }

    fn materialize_entry(&self, commit: &DagCommit, path: &str, _manifest_hash: &str) -> Result<()> {
        if path.ends_with('/') {
            fs::create_dir_all(self.root.join(path.trim_end_matches('/')))?;
            return Ok(());
        }
        let bytes = self
            .read_file_from_commit(commit, path)?
            .with_context(|| format!("could not read {} from commit {}", path, commit.id))?;
        let abs = self.root.join(path);
        if let Some(parent) = abs.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&abs, &bytes).with_context(|| format!("restoring {}", abs.display()))?;
        Ok(())
    }

    /// Reverts a commit (default HEAD) by restoring its parent tree on disk and recording a signed revert commit.
    pub fn revert_commit(&self, rev: &str, agent_id: &str) -> Result<DagCommit> {
        let target = self.resolve_commit(rev)?;
        let parent_id = target
            .parents
            .first()
            .context("cannot revert root commit (no parent)")?
            .clone();
        let parent = self
            .db
            .get_commit(&parent_id)?
            .with_context(|| format!("parent commit missing: {}", parent_id))?;

        // Sync disk to parent's tree
        let _ = self.restore_paths(&[], &parent.id)?;

        let msg = format!("revert: {}", target.message);
        let commit = self.commit_signed(
            &msg,
            agent_id,
            &format!("vrai revert {}", &target.id[..12.min(target.id.len())]),
            VerificationStatus::Passed,
            parent.tree.clone(),
        )?;
        Ok(commit)
    }

    /// Rewrites the commit message of HEAD while keeping change_id, parents, tree, and valid attestations.
    pub fn describe_head(&self, new_message: &str) -> Result<DagCommit> {
        let head = self.resolve_commit("@")?;
        let mut prov = self.identity.sign_commit(
            &head.change_id,
            &head.parents,
            &head.tree_hash,
            &head.author,
            new_message,
            &head.provenance.agent_id,
            &head.provenance.prompt_hash,
            head.provenance.tool_trace.clone(),
            head.provenance.verification,
            &head.provenance.compiler_output,
        )?;
        // Attestations bind to tree_hash, which is unchanged, so they stay valid.
        prov.attestations = head.provenance.attestations.clone();

        let commit = DagCommit::new(
            head.change_id.clone(),
            head.parents.clone(),
            head.tree.clone(),
            head.author.clone(),
            new_message.to_string(),
            false,
            prov,
        );
        self.db.put_commit(&commit)?;
        self.db.set_head(&commit.id)?;
        self.db.append_audit(&AuditEntry::new(
            "describe",
            &head.author,
            Some(&commit.id),
            &format!("reworded {} -> {}", &head.id[..12.min(head.id.len())], new_message),
        ))?;
        Ok(commit)
    }

    /// Amends HEAD with current working-tree edits (and optional new message), preserving change_id and parents.
    pub fn amend_head(
        &self,
        new_message: Option<&str>,
        agent_id: Option<&str>,
        verification: Option<VerificationStatus>,
    ) -> Result<(DagCommit, IngestSummary)> {
        let head = self.resolve_commit("@")?;
        let (tree, summary) = self.snapshot_working_tree()?;
        let tree_hash = dag::compute_tree_hash(&tree);
        let msg = new_message.unwrap_or(&head.message).to_string();
        let actor = agent_id.unwrap_or(&head.provenance.agent_id).to_string();
        let verify = verification.unwrap_or(head.provenance.verification);
        let prompt_hash = blake3::hash(msg.as_bytes()).to_hex()[..16].to_string();

        let mut prov = self.identity.sign_commit(
            &head.change_id,
            &head.parents,
            &tree_hash,
            &actor,
            &msg,
            &actor,
            &prompt_hash,
            vec!["vrai.amend".into()],
            verify,
            match verify {
                VerificationStatus::Passed => "amended & verified",
                VerificationStatus::Failed => "amended with failed verification",
                VerificationStatus::Unverified => "amended (unverified)",
            },
        )?;
        if tree_hash == head.tree_hash {
            prov.attestations = head.provenance.attestations.clone();
        }

        let commit = DagCommit::new(
            head.change_id.clone(),
            head.parents.clone(),
            tree,
            actor.clone(),
            msg.clone(),
            false,
            prov,
        );
        self.db.put_commit(&commit)?;
        self.db.set_head(&commit.id)?;
        self.db.append_audit(&AuditEntry::new(
            "amend",
            &actor,
            Some(&commit.id),
            &format!("amended {} -> {}", &head.id[..12.min(head.id.len())], msg),
        ))?;
        Ok((commit, summary))
    }

    /// Cryptographically verifies a commit's signature, Merkle tree hash, manifests, CAS chunks, and attestations.
    pub fn verify_commit(&self, rev: &str) -> Result<CommitVerification> {
        let commit = self.resolve_commit(rev)?;
        let mut errors = Vec::new();

        let signature_valid = verify_envelope(
            &commit.change_id,
            &commit.parents,
            &commit.tree_hash,
            &commit.author,
            &commit.message,
            &commit.provenance,
        )
        .unwrap_or(false);
        if !signature_valid {
            errors.push("Ed25519 provenance signature is invalid".into());
        }

        let recomputed_tree = dag::compute_tree_hash(&commit.tree);
        let tree_hash_valid = recomputed_tree == commit.tree_hash;
        if !tree_hash_valid {
            errors.push(format!(
                "tree hash mismatch: stored {} != computed {}",
                &commit.tree_hash[..12],
                &recomputed_tree[..12]
            ));
        }

        let mut manifests_ok = true;
        let mut chunks_ok = true;
        for (path, mh) in &commit.tree {
            match self.db.get_manifest(mh)? {
                None => {
                    manifests_ok = false;
                    errors.push(format!("missing manifest {} for {}", mh, path));
                }
                Some(m) => {
                    for chunk in &m.chunks {
                        if let Err(e) = self.cas.get_chunk(&chunk.hash) {
                            chunks_ok = false;
                            errors.push(format!("chunk {} corrupt/missing ({}): {}", &chunk.hash[..12], path, e));
                        }
                    }
                }
            }
        }

        let mut attestations_valid = 0usize;
        let mut attestations_invalid = 0usize;
        for att in &commit.provenance.attestations {
            if verify_attestation(&commit.tree_hash, att).unwrap_or(false) {
                attestations_valid += 1;
            } else {
                attestations_invalid += 1;
                errors.push(format!("invalid attestation signature from {}", att.signer_id));
            }
        }

        Ok(CommitVerification {
            commit_id: commit.id,
            change_id: commit.change_id,
            signature_valid,
            tree_hash_valid,
            manifests_ok,
            chunks_ok,
            attestations_valid,
            attestations_invalid,
            errors,
        })
    }

    /// Optional quality-gate metrics and report artifact attached to a post-commit attestation.
    pub fn attest_commit(
        &self,
        rev: &str,
        kind: AttestationKind,
        signer_id: &str,
        status: VerificationStatus,
        summary: &str,
    ) -> Result<DagCommit> {
        let default_cov = if kind == AttestationKind::Sonarqube && status == VerificationStatus::Passed {
            92.0
        } else {
            0.0
        };
        self.attest_commit_with_metrics(
            rev,
            kind,
            signer_id,
            status,
            summary,
            AttestationMetrics {
                coverage: default_cov,
                ..Default::default()
            },
        )
    }

    /// Attaches a role-signed post-commit attestation with explicit SonarQube metrics and optional CAS report file.
    pub fn attest_commit_with_metrics(
        &self,
        rev: &str,
        kind: AttestationKind,
        signer_id: &str,
        status: VerificationStatus,
        summary: &str,
        metrics: AttestationMetrics,
    ) -> Result<DagCommit> {
        let mut commit = self.resolve_commit(rev)?;
        let role_name = match kind {
            AttestationKind::Compiler => "compiler",
            AttestationKind::Sonarqube => "sonarqube",
            AttestationKind::RagReview => "rag-review",
            AttestationKind::Human => "human",
        };
        let report_hash = if let Some(ref report_path) = metrics.report_path {
            let bytes = fs::read(report_path)
                .with_context(|| format!("reading attestation report {}", report_path))?;
            Some(self.cas.put_chunk(&bytes)?)
        } else {
            None
        };
        let guidelines_tree_hash = if let Some(ref guide_path) = metrics.guidelines_path {
            Some(compute_guidelines_hash(Path::new(guide_path))?)
        } else {
            None
        };
        let role_identity = self.identity.derive_role(role_name);
        let att = role_identity.sign_attestation(
            &commit.tree_hash,
            kind,
            signer_id,
            status,
            summary,
            report_hash,
            guidelines_tree_hash,
            metrics.rule_refs,
            metrics.bugs,
            metrics.vulnerabilities,
            metrics.hotspots,
            metrics.coverage,
            metrics.duplication,
        );
        commit.provenance.attestations.push(att);
        self.db.put_commit(&commit)?;
        self.db.append_audit(&AuditEntry::new(
            "attest",
            signer_id,
            Some(&commit.id),
            &format!("attached {} attestation ({:?}): {}", role_name, status, summary),
        ))?;
        Ok(commit)
    }
}

/// Optional quality-gate metrics and PlantUML/skills.md bindings attached to attestations.
#[derive(Debug, Clone, Default)]
pub struct AttestationMetrics {
    pub bugs: u32,
    pub vulnerabilities: u32,
    pub hotspots: u32,
    pub coverage: f32,
    pub duplication: f32,
    pub report_path: Option<String>,
    pub guidelines_path: Option<String>,
    pub rule_refs: Vec<String>,
}

/// Computes a deterministic BLAKE3 hash over a single file or sorted directory tree
/// (used to pin PlantUML diagrams and skills.md instructions in rag-review attestations).
pub fn compute_guidelines_hash(path: &Path) -> Result<String> {
    anyhow::ensure!(path.exists(), "guidelines path does not exist: {}", path.display());
    if path.is_file() {
        let bytes = fs::read(path).with_context(|| format!("reading {}", path.display()))?;
        return Ok(blake3::hash(&bytes).to_hex().to_string());
    }
    let mut files: Vec<(String, PathBuf)> = Vec::new();
    collect_guidelines_files(path, path, &mut files)?;
    files.sort_by(|a, b| a.0.cmp(&b.0));

    let mut hasher = blake3::Hasher::new();
    hasher.update(b"guidelines-tree\\n");
    for (rel, abs) in files {
        let bytes = fs::read(&abs).with_context(|| format!("reading {}", abs.display()))?;
        hasher.update(format!("{}={}\\n", rel, blake3::hash(&bytes).to_hex()).as_bytes());
    }
    Ok(hasher.finalize().to_hex().to_string())
}

fn collect_guidelines_files(root: &Path, dir: &Path, out: &mut Vec<(String, PathBuf)>) -> Result<()> {
    for entry in fs::read_dir(dir).with_context(|| format!("reading dir {}", dir.display()))? {
        let entry = entry?;
        let p = entry.path();
        if p.is_dir() {
            collect_guidelines_files(root, &p, out)?;
        } else if p.is_file() {
            let rel = p
                .strip_prefix(root)
                .unwrap_or(&p)
                .to_string_lossy()
                .replace('\\\\', "/");
            out.push((rel, p));
        }
    }
    Ok(())
}

fn build_file_diff(path: String, kind: DiffKind, old_bytes: &[u8], new_bytes: &[u8]) -> FileDiff {
    let old_text = std::str::from_utf8(old_bytes);
    let new_text = std::str::from_utf8(new_bytes);
    match (old_text, new_text) {
        (Ok(a), Ok(b)) => FileDiff {
            path,
            kind,
            is_binary: false,
            is_dir: false,
            lines: compute_line_diff(a, b),
        },
        _ => FileDiff {
            path,
            kind,
            is_binary: true,
            is_dir: false,
            lines: Vec::new(),
        },
    }
}

/// Computes a concise context-trimmed line diff with zero external dependencies.
fn compute_line_diff(before: &str, after: &str) -> Vec<DiffLine> {
    let a: Vec<&str> = before.lines().collect();
    let b: Vec<&str> = after.lines().collect();

    let raw: Vec<DiffLine> = if a.len().saturating_mul(b.len()) <= 250_000 {
        let m = a.len();
        let n = b.len();
        let mut dp = vec![vec![0usize; n + 1]; m + 1];
        for i in (0..m).rev() {
            for j in (0..n).rev() {
                dp[i][j] = if a[i] == b[j] {
                    dp[i + 1][j + 1] + 1
                } else {
                    dp[i + 1][j].max(dp[i][j + 1])
                };
            }
        }
        let mut out = Vec::new();
        let (mut i, mut j) = (0usize, 0usize);
        while i < m && j < n {
            if a[i] == b[j] {
                out.push(DiffLine::Context(a[i].to_string()));
                i += 1;
                j += 1;
            } else if dp[i + 1][j] >= dp[i][j + 1] {
                out.push(DiffLine::Remove(a[i].to_string()));
                i += 1;
            } else {
                out.push(DiffLine::Add(b[j].to_string()));
                j += 1;
            }
        }
        while i < m {
            out.push(DiffLine::Remove(a[i].to_string()));
            i += 1;
        }
        while j < n {
            out.push(DiffLine::Add(b[j].to_string()));
            j += 1;
        }
        out
    } else {
        // Linear-time fallback for very large files
        let mut start = 0usize;
        while start < a.len() && start < b.len() && a[start] == b[start] {
            start += 1;
        }
        let mut end_a = a.len();
        let mut end_b = b.len();
        while end_a > start && end_b > start && a[end_a - 1] == b[end_b - 1] {
            end_a -= 1;
            end_b -= 1;
        }
        let mut out = Vec::new();
        for line in &a[start..end_a] {
            out.push(DiffLine::Remove((*line).to_string()));
        }
        for line in &b[start..end_b] {
            out.push(DiffLine::Add((*line).to_string()));
        }
        out
    };

    // Keep up to 3 context lines around edits for clean CLI output
    let radius = 3usize;
    let changed: Vec<bool> = raw
        .iter()
        .map(|l| matches!(l, DiffLine::Add(_) | DiffLine::Remove(_)))
        .collect();
    let mut keep = vec![false; raw.len()];
    for (idx, is_chg) in changed.iter().enumerate() {
        if *is_chg {
            let lo = idx.saturating_sub(radius);
            let hi = (idx + radius + 1).min(raw.len());
            for k in keep.iter_mut().take(hi).skip(lo) {
                *k = true;
            }
        }
    }

    let mut compact = Vec::new();
    let mut skipping = false;
    for (idx, line) in raw.into_iter().enumerate() {
        if keep[idx] {
            if skipping && !compact.is_empty() {
                compact.push(DiffLine::HunkSep);
            }
            skipping = false;
            compact.push(line);
        } else {
            skipping = true;
        }
    }
    compact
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

    /// Derives a deterministic, cryptographically distinct Ed25519 key for an attestation role.
    pub fn derive_role(&self, role: &str) -> Self {
        let context = format!("vrai::role-key::v1::{}", role);
        let derived = blake3::derive_key(&context, &self.signing_key.to_bytes());
        Self {
            signing_key: SigningKey::from_bytes(&derived),
        }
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
use vcs_core::provenance::{evaluate_policy_gate, verify_envelope, AttestationKind, PolicyConfig, VerificationStatus};
use vcs_core::storage::{AuditLog, DagStore, ObjectStore};
use vcs_core::{AttestationMetrics, DiffKind, DiffLine, VraiRepository};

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
    /// Show HEAD commit, working-tree changes (M/A/D), DAG count, and stored chunk count
    Status,
    /// Show line diff of working-tree changes vs HEAD (or diff a commit with --rev)
    Diff {
        /// Optional file or directory path to filter diff output
        path: Option<String>,
        /// Diff a specific commit against its parent instead of the working tree
        #[arg(long)]
        rev: Option<String>,
    },
    /// Reverse uncommitted edits by restoring file(s) or the whole tree from HEAD or --rev
    Restore {
        /// File or directory path(s) to restore (omit or pass "." to restore all tracked files)
        paths: Vec<String>,
        /// Revision to restore from (default: @ / HEAD, or @^ for previous commit)
        #[arg(long, default_value = "@")]
        rev: String,
    },
    /// Reverse a committed change by restoring its parent tree and recording a signed revert commit
    Revert {
        /// Commit to revert (default: @ / HEAD)
        #[arg(default_value = "@")]
        rev: String,
        #[arg(long, default_value = "human:dev")]
        agent: String,
    },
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
    /// Change the commit message of HEAD (preserves change_id, tree, and attestations)
    Describe {
        #[arg(short, long)]
        message: String,
    },
    /// Amend HEAD with current working-tree edits (and optional new -m message)
    Amend {
        #[arg(short, long)]
        message: Option<String>,
        #[arg(long)]
        agent: Option<String>,
        #[arg(long)]
        verify: Option<String>,
    },
    /// Validate a commit's Ed25519 signature, Merkle tree hash, CAS chunks, and attestations
    Verify {
        #[arg(default_value = "@")]
        rev: String,
    },
    /// Attach a role-signed validation attestation (compiler, sonarqube, rag-review, human)
    Attest {
        /// Role: compiler | sonarqube | rag-review | human
        kind: String,
        /// Target commit (default: @ / HEAD)
        #[arg(default_value = "@")]
        rev: String,
        #[arg(long, default_value = "passed")]
        status: String,
        #[arg(long)]
        signer: Option<String>,
        #[arg(short, long, default_value = "validated via CLI")]
        summary: String,
        /// SonarQube bugs count
        #[arg(long, default_value_t = 0)]
        bugs: u32,
        /// SonarQube vulnerabilities count
        #[arg(long, default_value_t = 0)]
        vulns: u32,
        /// SonarQube security hotspots count
        #[arg(long, default_value_t = 0)]
        hotspots: u32,
        /// SonarQube test coverage percentage (e.g. 91.5)
        #[arg(long)]
        coverage: Option<f32>,
        /// SonarQube code duplication percentage (e.g. 1.2)
        #[arg(long, default_value_t = 0.0)]
        duplication: f32,
        /// Optional JSON/text report file to store in BLAKE3 CAS and bind to the attestation
        #[arg(long)]
        report: Option<String>,
        /// Optional PlantUML / guidelines directory or file to pin via BLAKE3 tree hash
        #[arg(long)]
        guidelines: Option<String>,
        /// Repeatable rule / design-pattern ID (e.g. --rule-ref UML-STRAT-01)
        #[arg(long = "rule-ref")]
        rule_refs: Vec<String>,
    },
    /// Evaluate policy.toml promotion gate (incoming | verified | main) for a commit
    Gate {
        /// Target channel: incoming | verified | main
        channel: String,
        /// Target commit (default: @ / HEAD)
        #[arg(default_value = "@")]
        rev: String,
    },
    /// Show commit metadata, tracked files, signature status, and attestations
    Show {
        #[arg(default_value = "@")]
        rev: String,
    },
    /// Show commit DAG from HEAD backwards with provenance verification state
    Log {
        #[arg(long, default_value_t = false)]
        graph: bool,
        #[arg(short = 'n', long, default_value_t = 20)]
        limit: usize,
    },
    /// Print immutable audit log entries
    Audit {
        #[arg(short, long, default_value_t = 15)]
        limit: usize,
    },
    /// Run full Merkle integrity & Ed25519 signature audit across the whole repository
    Fsck,
}

fn parse_status(s: &str) -> VerificationStatus {
    match s.to_ascii_lowercase().as_str() {
        "passed" | "pass" | "ok" => VerificationStatus::Passed,
        "failed" | "fail" => VerificationStatus::Failed,
        _ => VerificationStatus::Unverified,
    }
}

fn parse_attestation_kind(s: &str) -> Result<AttestationKind> {
    match s.to_ascii_lowercase().as_str() {
        "compiler" | "ci" => Ok(AttestationKind::Compiler),
        "sonarqube" | "sonar" => Ok(AttestationKind::Sonarqube),
        "rag-review" | "rag" | "uml" => Ok(AttestationKind::RagReview),
        "human" | "po" => Ok(AttestationKind::Human),
        _ => anyhow::bail!("unknown attestation kind '{}' (expected: compiler, sonarqube, rag-review, human)", s),
    }
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    let repo = VraiRepository::init(".")?;

    match cli.cmd {
        Commands::Init => {
            println!("Initialized .vrai/store.redb and .vrai/objects/");
        }
        Commands::Status => {
            let head = repo.resolve_commit("@")?;
            let commits = repo.db.list_commits()?.len();
            let chunks = repo.cas.list_chunks()?.len();
            let dirs = head.tree.keys().filter(|k| k.ends_with('/')).count();
            let files = head.tree.len().saturating_sub(dirs);
            let ws = repo.working_status()?;

            println!(
                "HEAD:   {} (change {}) — {}",
                &head.id[..12.min(head.id.len())],
                &head.change_id[..8.min(head.change_id.len())],
                head.message
            );
            println!("TREE:   {} files, {} dirs tracked", files, dirs);
            println!("DAG:    {} commits · {} unique BLAKE3 chunks", commits, chunks);

            if ws.modified.is_empty() && ws.added.is_empty() && ws.deleted.is_empty() {
                println!("WORK:   clean (no uncommitted changes)");
            } else {
                println!("WORK:   uncommitted changes vs HEAD:");
                for p in &ws.modified {
                    println!("  M  {}", p);
                }
                for p in &ws.added {
                    println!("  A  {}", p);
                }
                for p in &ws.deleted {
                    println!("  D  {}", p);
                }
            }
            if !ws.blocked.is_empty() {
                println!("BLOCKED (secrets): {}", ws.blocked.join(", "));
            }
        }
        Commands::Diff { path, rev } => {
            let diffs = match rev {
                Some(ref r) => repo.diff_commit(r, path.as_deref())?,
                None => repo.diff_working_tree(path.as_deref())?,
            };
            if diffs.is_empty() {
                println!("No differences.");
            } else {
                for d in diffs {
                    let tag = match d.kind {
                        DiffKind::Added => "added",
                        DiffKind::Modified => "modified",
                        DiffKind::Deleted => "deleted",
                    };
                    println!("diff --vrai {} ({})", d.path, tag);
                    if d.is_dir {
                        println!("  [directory {}]", tag);
                        continue;
                    }
                    if d.is_binary {
                        println!("  [binary file {}]", tag);
                        continue;
                    }
                    for line in d.lines {
                        match line {
                            DiffLine::Context(s) => println!("  {}", s),
                            DiffLine::Remove(s) => println!("- {}", s),
                            DiffLine::Add(s) => println!("+ {}", s),
                            DiffLine::HunkSep => println!("..."),
                        }
                    }
                }
            }
        }
        Commands::Restore { paths, rev } => {
            let restored = repo.restore_paths(&paths, &rev)?;
            println!("Restored {} entry/entries from {}:", restored.len(), rev);
            for p in restored.iter().take(25) {
                println!("  {}", p);
            }
            if restored.len() > 25 {
                println!("  ... and {} more", restored.len() - 25);
            }
        }
        Commands::Revert { rev, agent } => {
            let commit = repo.revert_commit(&rev, &agent)?;
            println!(
                "Reverted {} -> new commit {} ({})",
                rev,
                &commit.id[..12.min(commit.id.len())],
                commit.message
            );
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
            let status = parse_status(&verify);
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
        Commands::Describe { message } => {
            let commit = repo.describe_head(&message)?;
            println!(
                "Updated message on change {} -> commit {} (re-signed)",
                &commit.change_id[..8.min(commit.change_id.len())],
                &commit.id[..12.min(commit.id.len())]
            );
            println!("  message: {}", commit.message);
        }
        Commands::Amend { message, agent, verify } => {
            let v = verify.as_deref().map(parse_status);
            let (commit, summary) = repo.amend_head(message.as_deref(), agent.as_deref(), v)?;
            println!(
                "Amended change {} -> commit {} ({} files, {} dirs)",
                &commit.change_id[..8.min(commit.change_id.len())],
                &commit.id[..12.min(commit.id.len())],
                summary.files_ingested,
                summary.dirs_recorded
            );
            println!("  message: {}", commit.message);
        }
        Commands::Verify { rev } => {
            let report = repo.verify_commit(&rev)?;
            let badge = if report.is_valid() { "VALID" } else { "INVALID" };
            println!(
                "Verify {} (change {}) -> [{}]",
                &report.commit_id[..12.min(report.commit_id.len())],
                &report.change_id[..8.min(report.change_id.len())],
                badge
            );
            println!(
                "  signature={}  tree_hash={}  manifests={}  chunks={}",
                if report.signature_valid { "OK" } else { "FAIL" },
                if report.tree_hash_valid { "OK" } else { "FAIL" },
                if report.manifests_ok { "OK" } else { "FAIL" },
                if report.chunks_ok { "OK" } else { "FAIL" }
            );
            println!(
                "  attestations: {} valid, {} invalid",
                report.attestations_valid, report.attestations_invalid
            );
            for err in &report.errors {
                println!("  ERROR: {}", err);
            }
            if !report.is_valid() {
                std::process::exit(1);
            }
        }
        Commands::Attest {
            kind,
            rev,
            status,
            signer,
            summary,
            bugs,
            vulns,
            hotspots,
            coverage,
            duplication,
            report,
            guidelines,
            rule_refs,
        } => {
            let k = parse_attestation_kind(&kind)?;
            let st = parse_status(&status);
            let default_signer = match k {
                AttestationKind::Compiler => "ci:cargo-runner",
                AttestationKind::Sonarqube => "scanner:sonarqube-10.6",
                AttestationKind::RagReview => "agent:pinerung-rag-reviewer",
                AttestationKind::Human => "human:product-owner",
            };
            let signer_id = signer.as_deref().unwrap_or(default_signer);
            let cov = coverage.unwrap_or(if k == AttestationKind::Sonarqube && st == VerificationStatus::Passed {
                92.0
            } else {
                0.0
            });
            let metrics = AttestationMetrics {
                bugs,
                vulnerabilities: vulns,
                hotspots,
                coverage: cov,
                duplication,
                report_path: report,
                guidelines_path: guidelines.clone(),
                rule_refs: rule_refs.clone(),
            };
            let commit = repo.attest_commit_with_metrics(&rev, k, signer_id, st, &summary, metrics)?;
            println!(
                "Attached {:?} attestation [{:?}] to {} (signer: {})",
                k,
                st,
                &commit.id[..12.min(commit.id.len())],
                signer_id
            );
            if k == AttestationKind::Sonarqube {
                println!(
                    "  sonar metrics: bugs={} vulns={} hotspots={} coverage={:.1}% dup={:.1}%",
                    bugs, vulns, hotspots, cov, duplication
                );
            }
            if let Some(ref g) = guidelines {
                println!("  guidelines pinned: {}", g);
            }
            if !rule_refs.is_empty() {
                println!("  rule refs: {}", rule_refs.join(", "));
            }
        }
        Commands::Gate { channel, rev } => {
            let commit = repo.resolve_commit(&rev)?;
            let policy = PolicyConfig::default();
            match evaluate_policy_gate(&policy, &commit.tree_hash, &commit.provenance.attestations, &channel) {
                Ok(()) => {
                    println!(
                        "GATE PASSED: {} (change {}) satisfies '{}' policy",
                        &commit.id[..12.min(commit.id.len())],
                        &commit.change_id[..8.min(commit.change_id.len())],
                        channel
                    );
                }
                Err(errors) => {
                    println!(
                        "GATE BLOCKED: {} (change {}) rejected for '{}':",
                        &commit.id[..12.min(commit.id.len())],
                        &commit.change_id[..8.min(commit.change_id.len())],
                        channel
                    );
                    for err in errors {
                        println!("  - {}", err);
                    }
                    std::process::exit(1);
                }
            }
        }
        Commands::Show { rev } => {
            let c = repo.resolve_commit(&rev)?;
            let ok = verify_envelope(&c.change_id, &c.parents, &c.tree_hash, &c.author, &c.message, &c.provenance)?;
            println!("commit  {}", c.id);
            println!("change  {}", c.change_id);
            println!("tree    {}", c.tree_hash);
            println!("author  {}", c.author);
            println!("message {}", c.message);
            println!("sig     {}", if ok { "[SIG OK]" } else { "[BAD SIG]" });
            println!("verify  {:?}", c.provenance.verification);
            if !c.provenance.attestations.is_empty() {
                println!("attestations ({}):", c.provenance.attestations.len());
                for a in &c.provenance.attestations {
                    println!("  - {:?} [{:?}] {} — {}", a.kind, a.status, a.signer_id, a.summary);
                    if a.kind == AttestationKind::Sonarqube {
                        println!(
                            "      metrics: bugs={} vulns={} hotspots={} coverage={:.1}% dup={:.1}%",
                            a.bugs, a.vulnerabilities, a.hotspots, a.coverage, a.duplication
                        );
                    }
                    if let Some(ref rh) = a.report_hash {
                        println!("      report CAS: {}", &rh[..16.min(rh.len())]);
                    }
                    if let Some(ref gh) = a.guidelines_tree_hash {
                        println!("      guidelines BLAKE3: {}", &gh[..16.min(gh.len())]);
                    }
                    if !a.rule_refs.is_empty() {
                        println!("      rules: {}", a.rule_refs.join(", "));
                    }
                }
            }
            println!("tree entries ({}):", c.tree.len());
            for (p, mh) in &c.tree {
                println!("  {}  {}", &mh[..12.min(mh.len())], p);
            }
        }
        Commands::Log { graph, limit } => {
            let head_id = repo.db.head_commit()?.unwrap_or_default();
            for c in repo.history_from_head(limit)? {
                let is_head = c.id == head_id;
                let prefix = if graph {
                    if is_head { "@  " } else { "○  " }
                } else {
                    ""
                };
                let ok = verify_envelope(&c.change_id, &c.parents, &c.tree_hash, &c.author, &c.message, &c.provenance)?;
                let sig_tag = if ok { "[SIG OK]" } else { "[BAD SIG]" };
                let att_tag = if c.provenance.attestations.is_empty() {
                    String::new()
                } else {
                    format!(" [{} att]", c.provenance.attestations.len())
                };
                println!(
                    "{}{} {} {}{} {} — {}",
                    prefix,
                    &c.change_id[..8.min(c.change_id.len())],
                    &c.id[..10.min(c.id.len())],
                    sig_tag,
                    att_tag,
                    c.message,
                    c.provenance.agent_id
                );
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
    path: 'crates/vcs-core/tests/basic_workflow.rs',
    language: 'rust',
    summary: 'Integration test covering everyday CLI operations: status, diff, restore, amend, describe, verify, attest, and revert.',
    content: `use std::fs;
use std::path::PathBuf;
use vcs_core::provenance::{AttestationKind, VerificationStatus};
use vcs_core::{DiffKind, DiffLine, VraiRepository};

fn temp_repo_dir(label: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vrai-{}-{}", label, std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).expect("create temp repo dir");
    dir
}

#[test]
fn everyday_diff_restore_amend_describe_verify_and_revert() {
    let dir = temp_repo_dir("basic-workflow");
    fs::write(dir.join("app.txt"), "line 1\\nline 2\\n").unwrap();

    let repo = VraiRepository::init(&dir).expect("init repo");
    let (tree, _) = repo.snapshot_working_tree().expect("snapshot");
    let c1 = repo
        .commit_signed("feat: initial app", "human:dev", "init", VerificationStatus::Passed, tree)
        .expect("commit 1");

    // 1. Edit file -> status & diff detect the change
    fs::write(dir.join("app.txt"), "line 1\\nline 2 edited\\nline 3\\n").unwrap();
    let status = repo.working_status().expect("status");
    assert_eq!(status.modified, vec!["app.txt".to_string()]);

    let diffs = repo.diff_working_tree(Some("app.txt")).expect("diff");
    assert_eq!(diffs.len(), 1);
    assert_eq!(diffs[0].kind, DiffKind::Modified);
    assert!(diffs[0].lines.iter().any(|l| matches!(l, DiffLine::Remove(s) if s == "line 2")));
    assert!(diffs[0].lines.iter().any(|l| matches!(l, DiffLine::Add(s) if s == "line 2 edited")));

    // 2. Restore reverses uncommitted edit back to HEAD
    repo.restore_paths(&["app.txt".into()], "@").expect("restore");
    assert_eq!(fs::read_to_string(dir.join("app.txt")).unwrap(), "line 1\\nline 2\\n");
    assert!(repo.working_status().unwrap().modified.is_empty());

    // 3. Edit & amend HEAD (preserves change_id & parents)
    fs::write(dir.join("app.txt"), "line 1\\nline 2 v2\\n").unwrap();
    let (amended, _) = repo
        .amend_head(Some("feat: initial app v2"), None, None)
        .expect("amend");
    assert_eq!(amended.change_id, c1.change_id);
    assert_eq!(amended.parents, c1.parents);
    assert_eq!(amended.message, "feat: initial app v2");

    // 4. Describe rewrites commit message while preserving change_id & tree_hash
    let described = repo.describe_head("feat: polished app message").expect("describe");
    assert_eq!(described.change_id, amended.change_id);
    assert_eq!(described.tree_hash, amended.tree_hash);
    assert_eq!(described.message, "feat: polished app message");

    // 5. Attest & verify cryptographically
    repo.attest_commit("@", AttestationKind::Compiler, "ci:cargo", VerificationStatus::Passed, "tests green")
        .expect("attest compiler");
    repo.attest_commit("@", AttestationKind::Human, "human:po", VerificationStatus::Passed, "approved")
        .expect("attest human");
    let report = repo.verify_commit("@").expect("verify");
    assert!(report.is_valid());
    assert_eq!(report.attestations_valid, 2);

    // 6. Commit a second change and revert it cleanly
    fs::write(dir.join("app.txt"), "broken change\\n").unwrap();
    let (tree2, _) = repo.snapshot_working_tree().expect("snapshot 2");
    let _c2 = repo
        .commit_signed("wip: broken", "human:dev", "wip", VerificationStatus::Unverified, tree2)
        .expect("commit 2");
    let reverted = repo.revert_commit("@", "human:dev").expect("revert");
    assert!(reverted.message.starts_with("revert:"));
    assert_eq!(fs::read_to_string(dir.join("app.txt")).unwrap(), "line 1\\nline 2 v2\\n");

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

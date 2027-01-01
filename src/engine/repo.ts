import {
  base64ToBytes,
  blake3Hex,
  blake3KeyedHex,
  bytesToBase64,
  canonicalAttestationMessage,
  canonicalProvenanceMessage,
  computeManifestHash,
  computeTreeHash,
  deriveKeyFingerprint,
  deriveRoleKeys,
  estimateZstdCompressedSize,
  fastCdcSlice,
  generateSigningKeyHex,
  shortHash,
  textToBytes,
} from './crypto';
import type {
  AttestationKind,
  AuditEntry,
  ChunkDiffStats,
  ConflictObject,
  DagCommit,
  FileManifest,
  IgnoreCheckResult,
  PolicyConfig,
  ProvenancePayload,
  SignedAttestation,
  StoredChunk,
  VerificationStatus,
  VraiRepoState,
  WorkingFile,
} from './types';

export const HARD_SECRET_DENYLIST: string[] = [
  '.vrai/**',
  '.vrai/signing.key',
  '.env',
  '.env.*',
  '*.key',
  '*.pem',
  '*.p12',
  '*id_rsa*',
  '*secret*',
  '*credentials*',
  'sonar-token.txt',
];

export const DEFAULT_PROTECTED_PATHS: string[] = [
  'policy.toml',
  '.vrignore',
  'docs/pinerung-uml/**',
  'skills/**',
];

export const DEFAULT_VRIGNORE_TEXT = `# Vrai ignore rules (.vrignore) — tracked in DAG as a protected governance file.
# Ignore ephemeral build artifacts, caches, and logs — NOT versioned model weights or UML files
# (Vrai handles large binaries natively via FastCDC + zstd).
#
# NOTE: Secrets (.env, *.key, *.pem, .vrai/**, credentials) are ALWAYS hard-blocked by Vrai's
# Zero Trust engine and cannot be un-ignored even if removed from this file.

target/
node_modules/
__pycache__/
.scannerwork/
*.log
*.tmp
*.o
.DS_Store
`;

export const PINERUNG_SKILLS_MD = `# Pinerung Agent Skill Contract (skills.md)

Validated by: **Product Owner + Team**
Governance: Protected path — any change requires a signed \`human\` attestation.

## Mandatory Agent Rules
1. Never store secrets, API keys, or \`SONAR_TOKEN\` in source code, configs, or commit messages.
2. Operate only in isolated workspaces (\`ws:<agent>\`); never mutate \`policy.toml\`, \`.vrignore\`, or \`skills/**\` to bypass gates.
3. Preserve \`ObjectStore + DagStore + AuditLog\` trait boundaries (Pinerung \`PATTERN-TRAIT-STORE\`).
4. Version ML weights (\`training/weights.bin\`) natively through FastCDC; ignore build noise via \`.vrignore\`.
`;

export const DEFAULT_POLICY_CONFIG: PolicyConfig = {
  incoming: [],
  verified: ['compiler', 'sonarqube', 'rag-review'],
  main: ['compiler', 'sonarqube', 'rag-review', 'human'],
  requireDistinctSigners: true,
  sonar: {
    maxBugs: 0,
    maxVulnerabilities: 0,
    maxSecurityHotspots: 0,
    minCoverage: 80.0,
    maxDuplication: 3.0,
    qualityGate: 'OK',
  },
  guidelinesSource: 'docs/pinerung-uml/',
  requirePoValidated: true,
  sonarImage: 'sonarqube:10.6-community',
  scannerImage: 'sonarsource/sonar-scanner-cli:5.0.1',
  protectedPaths: [...DEFAULT_PROTECTED_PATHS],
};

export const POLICY_TOML_TEXT = `# Vrai Zero Trust Promotion Policy (Option B model inside Option A solo footprint)
# Judge of law before human review: SonarQube thresholds + Pinerung PO-validated UML patterns.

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
# Changes to any protected path force a human (PO) attestation even on verified
protected_paths = ["policy.toml", ".vrignore", "docs/pinerung-uml/**", "skills/**"]
`;

export const SONAR_PROJECT_PROPERTIES = `sonar.projectKey=pinerung-vrai-training
sonar.projectName=Vrai Training & Zero Trust MVP
sonar.sources=src,training
sonar.exclusions=target/**,node_modules/**,.vrai/**,**/*.bin
sonar.sourceEncoding=UTF-8
sonar.qualitygate.wait=true
`;

export const DOCKER_COMPOSE_SONARQUBE = `services:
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
`;

export const PINERUNG_UML_MICRO_REQ = `@startuml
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
`;

export const PINERUNG_PATTERNS_MD = `# Pinerung Validated Design Patterns & RAG Rules

Validated by: **Product Owner + Team**

- **UML-MR-01 (Lock-Free Isolation)**: Agents mutate code only inside isolated \`ws:<agent>\` pointers; never corrupt shared indices or bypass DAG commits.
- **UML-MR-02 (Judge of Law — SonarQube)**: Before human review, \`sonarqube:10.6-community\` must report \`bugs=0\`, \`vulnerabilities=0\`, \`hotspots=0\`, \`coverage>=80%\`, \`duplication<=3%\`, and gate \`OK\`.
- **UML-MR-03 (Separation of Duties)**: Distinct cryptographic keys sign \`compiler\`, \`sonarqube\`, \`rag-review\`, and \`human\` attestations bound to the exact \`tree_hash\`.
- **PATTERN-TRAIT-STORE**: Keep core logic behind \`ObjectStore + DagStore + AuditLog\` traits for clean solo-to-server migration.
- **PATTERN-CAS-REPORT**: Store SonarQube JSON and RAG review outputs directly inside Vrai's BLAKE3 chunk store for immutable auditability.
`;

const STORAGE_KEY = 'vrai_solo_mvp_state_v1';

const INITIAL_FILES: Array<{ path: string; content: string }> = [
  {
    path: 'Cargo.toml',
    content: `[workspace]
members = ["crates/vcs-core", "crates/vrai-cli"]
resolver = "2"

[workspace.package]
version = "0.1.0"
edition = "2021"
license = "Apache-2.0"

[workspace.dependencies]
blake3 = "1.5"
fastcdc = "3.1"
redb = "2.1"
zstd = "0.13"
clap = { version = "4.5", features = ["derive"] }
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"
`,
  },
  {
    path: 'src/main.rs',
    content: `use clap::Parser;

mod auth;
mod engine;

#[derive(Parser)]
#[command(name = "vrai", about = "VeRsioning AI: cryptographic solo VCS")]
struct Cli {
    #[arg(long, default_value = ".")]
    repo: String,
}

fn main() {
    let cli = Cli::parse();
    let cfg = engine::EngineConfig::local_monolith(&cli.repo);
    auth::verify_gate(&cfg.signing_key_id);
    println!("vrai ready at {}", cfg.store_path);
}
`,
  },
  {
    path: 'src/auth.rs',
    content: `/// Zero Trust verification gate for untrusted agent commits.
pub fn verify_gate(signing_key_id: &str) -> bool {
    if signing_key_id.is_empty() {
        return false;
    }
    true
}

pub fn policy_mode() -> &'static str {
    "strict-blake3-provenance"
}
`,
  },
  {
    path: 'src/engine.rs',
    content: `pub struct EngineConfig {
    pub store_path: String,
    pub signing_key_id: String,
    pub fastcdc_avg: usize,
}

impl EngineConfig {
    pub fn local_monolith(repo: &str) -> Self {
        Self {
            store_path: format!("{}/.vrai/store.redb", repo),
            signing_key_id: "local-solo-dev-key".to_string(),
            fastcdc_avg: 8192,
        }
    }
}
`,
  },
  {
    path: 'docs/arch.uml',
    content: `@startuml
skinparam monochrome true
title Vrai Local Monolith Architecture

[vrai-cli (clap v4)] --> [vcs-core]
[vcs-core] --> [ObjectStore : BLAKE3 + FastCDC + zstd]
[vcs-core] --> [DagStore : redb ACID B-tree]
[vcs-core] --> [AuditLog : Signed Provenance]

note right of [DagStore : redb ACID B-tree]
  Lock-free anonymous @ working copy
  First-class conflict tree objects
end note
@enduml
`,
  },
  {
    path: 'README.md',
    content: `# Vrai Demo Repository

Local-first cryptographic VCS workspace running in solo monolith mode.
Try \`vrai status\`, \`vrai log --graph\`, \`vrai ingest bin/model.bin\`, or \`vrai fsck\`.
`,
  },
];

function nowIso(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

function makeAudit(
  action: AuditEntry['action'],
  actor: string,
  detail: string,
  status: AuditEntry['status'] = 'ok',
  commitId?: string,
  timestamp?: string
): AuditEntry {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: timestamp ?? nowIso(),
    action,
    actor,
    commitId,
    detail,
    status,
  };
}

function workingFileToBytes(file: WorkingFile): Uint8Array {
  if (file.mode === 'dir') return new Uint8Array(0);
  return file.mode === 'binary' ? base64ToBytes(file.content) : textToBytes(file.content);
}

/**
 * Ingests bytes (or an empty directory marker) into the sharded BLAKE3 CAS using FastCDC.
 * Returns the FileManifest plus accurate deduplication stats against previously stored chunks.
 */
export function ingestBytes(
  state: VraiRepoState,
  path: string,
  bytes: Uint8Array,
  mode: 'text' | 'binary' | 'dir',
  timestamp = nowIso(),
  priorManifest?: FileManifest
): { manifest: FileManifest; stats: ChunkDiffStats } {
  if (mode === 'dir') {
    const dirPath = path.endsWith('/') ? path : `${path}/`;
    const refs: FileManifest['chunks'] = [];
    const manifestHash = computeManifestHash(dirPath, 'dir', refs);
    const manifest: FileManifest = {
      manifestHash,
      path: dirPath,
      totalSize: 0,
      mode: 'dir',
      contentHash: blake3Hex(`dir:${dirPath}`),
      chunks: refs,
      createdAt: timestamp,
    };
    state.manifests[manifestHash] = manifest;
    return {
      manifest,
      stats: {
        path: dirPath,
        totalChunks: 0,
        reusedChunks: 0,
        newChunks: 0,
        totalBytes: 0,
        reusedBytes: 0,
        newBytes: 0,
        dedupPercent: 0,
      },
    };
  }

  const slices = fastCdcSlice(bytes);
  const contentHash = blake3Hex(bytes);
  const priorChunkHashes = new Set<string>(priorManifest ? priorManifest.chunks.map((c) => c.hash) : []);

  let reusedChunks = 0;
  let newChunks = 0;
  let reusedBytes = 0;
  let newBytes = 0;

  const refs = slices.map((s) => {
    const existing = state.chunks[s.hash];
    const wasInPriorOrStore = Boolean(existing) || priorChunkHashes.has(s.hash);

    if (existing) {
      existing.refCount += 1;
      reusedChunks += 1;
      reusedBytes += s.length;
    } else {
      const stored: StoredChunk = {
        hash: s.hash,
        shard: s.hash.slice(0, 2),
        rawSize: s.length,
        compressedSize: estimateZstdCompressedSize(s.bytes),
        dataB64: bytesToBase64(s.bytes),
        refCount: 1,
        createdAt: timestamp,
      };
      state.chunks[s.hash] = stored;
      if (wasInPriorOrStore) {
        reusedChunks += 1;
        reusedBytes += s.length;
      } else {
        newChunks += 1;
        newBytes += s.length;
      }
    }

    return {
      hash: s.hash,
      offset: s.offset,
      length: s.length,
    };
  });

  const manifestHash = computeManifestHash(path, mode, refs);
  const manifest: FileManifest = {
    manifestHash,
    path,
    totalSize: bytes.length,
    mode,
    contentHash,
    chunks: refs,
    createdAt: timestamp,
  };
  state.manifests[manifestHash] = manifest;

  const totalBytes = bytes.length || 1;
  const stats: ChunkDiffStats = {
    path,
    totalChunks: refs.length,
    reusedChunks,
    newChunks,
    totalBytes: bytes.length,
    reusedBytes,
    newBytes,
    dedupPercent: Number(((reusedBytes / totalBytes) * 100).toFixed(1)),
  };

  return { manifest, stats };
}

function buildSignedProvenance(
  signingKeyHex: string,
  keyFingerprint: string,
  params: {
    changeId: string;
    parents: string[];
    treeHash: string;
    author: string;
    message: string;
    agentId: string;
    promptHash: string;
    toolTrace: string[];
    verification: VerificationStatus;
    compilerOutput: string;
    timestamp: string;
  }
): ProvenancePayload {
  const base = {
    agentId: params.agentId,
    promptHash: params.promptHash,
    toolTrace: params.toolTrace,
    verification: params.verification,
    compilerOutput: params.compilerOutput,
    timestamp: params.timestamp,
  };
  const canonical = canonicalProvenanceMessage({
    changeId: params.changeId,
    parents: params.parents,
    treeHash: params.treeHash,
    author: params.author,
    message: params.message,
    provenance: base,
  });
  const signature = blake3KeyedHex(canonical, signingKeyHex);
  return {
    ...base,
    signature,
    keyFingerprint,
    attestations: [],
  };
}

const DEFAULT_SIGNER_BY_ROLE: Record<AttestationKind, string> = {
  compiler: 'ci:cargo-runner',
  sonarqube: 'scanner:sonarqube-10.6',
  'rag-review': 'agent:pinerung-rag-reviewer',
  human: 'human:product-owner',
};

/** Signs an independent role attestation bound cryptographically to a commit's treeHash */
export function buildSignedAttestation(
  state: VraiRepoState,
  treeHash: string,
  params: {
    kind: AttestationKind;
    status: 'passed' | 'failed' | 'pending';
    signerId?: string;
    summary: string;
    reportHash?: string;
    ruleRefs?: string[];
    guidelinesTreeHash?: string;
    metrics?: Record<string, string | number>;
    timestamp?: string;
  }
): SignedAttestation {
  const roleKey = state.roleKeys[params.kind];
  const signerId = params.signerId ?? DEFAULT_SIGNER_BY_ROLE[params.kind];
  const timestamp = params.timestamp ?? nowIso();
  const canonical = canonicalAttestationMessage({
    treeHash,
    kind: params.kind,
    signerId,
    status: params.status,
    summary: params.summary,
    reportHash: params.reportHash,
    guidelinesTreeHash: params.guidelinesTreeHash,
    ruleRefs: params.ruleRefs,
    metrics: params.metrics,
    timestamp,
  });
  const signature = blake3KeyedHex(canonical, roleKey);
  return {
    kind: params.kind,
    signerId,
    keyFingerprint: deriveKeyFingerprint(roleKey),
    status: params.status,
    summary: params.summary,
    reportHash: params.reportHash,
    ruleRefs: params.ruleRefs,
    guidelinesTreeHash: params.guidelinesTreeHash,
    metrics: params.metrics,
    timestamp,
    signature,
  };
}

/** Verifies an individual attestation's MAC signature against its independent role key */
export function verifyAttestation(
  state: VraiRepoState,
  treeHash: string,
  att: SignedAttestation
): boolean {
  const roleKey = state.roleKeys[att.kind];
  if (!roleKey) return false;
  const canonical = canonicalAttestationMessage({
    treeHash,
    kind: att.kind,
    signerId: att.signerId,
    status: att.status,
    summary: att.summary,
    reportHash: att.reportHash,
    guidelinesTreeHash: att.guidelinesTreeHash,
    ruleRefs: att.ruleRefs,
    metrics: att.metrics,
    timestamp: att.timestamp,
  });
  return blake3KeyedHex(canonical, roleKey) === att.signature;
}

/** Computes a deterministic BLAKE3 digest of PO-validated Pinerung UML & design guidelines in a commit tree */
export function computeGuidelinesTreeHash(state: VraiRepoState, commit?: DagCommit): string {
  const prefix = state.policy.guidelinesSource;
  if (commit) {
    const matched = Object.keys(commit.tree)
      .filter((p) => p.startsWith(prefix))
      .sort()
      .map((p) => `${p}=${commit.tree[p]}`)
      .join('\n');
    if (matched) return blake3Hex(`guidelines\n${matched}`).slice(0, 16);
  }
  return blake3Hex(`${PINERUNG_UML_MICRO_REQ}\n---\n${PINERUNG_PATTERNS_MD}`).slice(0, 16);
}

function computeCommitId(
  changeId: string,
  parents: string[],
  treeHash: string,
  author: string,
  message: string,
  provenance: ProvenancePayload
): string {
  return blake3Hex(
    JSON.stringify({
      changeId,
      parents: parents.slice().sort(),
      treeHash,
      author,
      message,
      sig: provenance.signature,
      ts: provenance.timestamp,
    })
  );
}

function createAndStoreCommit(
  state: VraiRepoState,
  opts: {
    changeId?: string;
    parents: string[];
    tree: Record<string, string>;
    label?: string;
    author: string;
    message: string;
    anonymous: boolean;
    conflicts?: ConflictObject[];
    agentId: string;
    promptHash: string;
    toolTrace: string[];
    verification: VerificationStatus;
    compilerOutput: string;
    timestamp?: string;
  }
): DagCommit {
  const timestamp = opts.timestamp ?? nowIso();
  const treeHash = computeTreeHash(opts.tree);
  const changeId = opts.changeId ?? blake3Hex(`chg:${timestamp}:${Math.random()}:${treeHash}`).slice(0, 12);
  const provenance = buildSignedProvenance(state.signingKeyHex, state.keyFingerprint, {
    changeId,
    parents: opts.parents,
    treeHash,
    author: opts.author,
    message: opts.message,
    agentId: opts.agentId,
    promptHash: opts.promptHash,
    toolTrace: opts.toolTrace,
    verification: opts.verification,
    compilerOutput: opts.compilerOutput,
    timestamp,
  });
  const id = computeCommitId(changeId, opts.parents, treeHash, opts.author, opts.message, provenance);
  const commit: DagCommit = {
    id,
    changeId,
    parents: opts.parents,
    treeHash,
    label: opts.label,
    author: opts.author,
    message: opts.message,
    anonymous: opts.anonymous,
    tree: { ...opts.tree },
    conflicts: opts.conflicts ? opts.conflicts.map((c) => ({ ...c })) : [],
    provenance,
    createdAt: timestamp,
  };
  state.commits[id] = commit;
  return commit;
}

/** Creates a truly empty Vrai repository (0 files, 0 chunks, 1 empty root commit @) */
export function createEmptyRepo(rawName?: string): VraiRepoState {
  const repoName = (rawName?.trim().replace(/[^a-zA-Z0-9._-]/g, '-') || 'vrai-workspace').replace(/^\.+$/, 'vrai-workspace');
  const signingKeyHex = generateSigningKeyHex();
  const keyFingerprint = deriveKeyFingerprint(signingKeyHex);
  const t0 = nowIso();

  const state: VraiRepoState = {
    version: '0.1.0',
    initialized: true,
    repoName,
    cwd: `/home/dev/${repoName}`,
    signingKeyHex,
    keyFingerprint,
    roleKeys: deriveRoleKeys(signingKeyHex),
    policy: JSON.parse(JSON.stringify(DEFAULT_POLICY_CONFIG)) as PolicyConfig,
    headCommitId: '',
    bookmarks: {},
    workspaces: { 'ws:dev': '' },
    chunks: {},
    manifests: {},
    commits: {},
    workingFiles: {},
    auditLog: [],
  };

  const root = createAndStoreCommit(state, {
    parents: [],
    tree: {},
    author: 'dev@linux',
    message: '(empty root commit)',
    anonymous: true,
    agentId: 'human:dev',
    promptHash: blake3Hex(`vrai init --empty ${repoName}`).slice(0, 16),
    toolTrace: ['vrai.init(--empty)'],
    verification: 'unverified',
    compilerOutput: 'empty repository initialized; no files ingested yet',
    timestamp: t0,
  });

  state.headCommitId = root.id;
  state.workspaces['ws:dev'] = root.id;
  state.auditLog = [
    makeAudit(
      'init',
      'dev@linux',
      `Initialized empty repository "${repoName}" (key fp: ${keyFingerprint})`,
      'ok',
      root.id,
      t0
    ),
  ];

  return state;
}

/** Creates a fresh initialized solo Vrai repository with 3 authentic commits */
export function createInitialRepo(): VraiRepoState {
  const signingKeyHex = generateSigningKeyHex();
  const keyFingerprint = deriveKeyFingerprint(signingKeyHex);

  const state: VraiRepoState = {
    version: '0.1.0',
    initialized: true,
    repoName: 'vrai-workspace',
    cwd: '/home/dev/vrai-workspace',
    signingKeyHex,
    keyFingerprint,
    roleKeys: deriveRoleKeys(signingKeyHex),
    policy: JSON.parse(JSON.stringify(DEFAULT_POLICY_CONFIG)) as PolicyConfig,
    headCommitId: '',
    bookmarks: {},
    workspaces: {},
    chunks: {},
    manifests: {},
    commits: {},
    workingFiles: {},
    auditLog: [],
  };

  const t0 = nowIso(-1000 * 60 * 48);
  const t1 = nowIso(-1000 * 60 * 22);
  const t2 = nowIso(-1000 * 60 * 7);

  // Root commit: Cargo.toml + README.md
  const rootTree: Record<string, string> = {};
  for (const f of INITIAL_FILES.slice(0, 1).concat(INITIAL_FILES.slice(5))) {
    const bytes = textToBytes(f.content);
    const { manifest } = ingestBytes(state, f.path, bytes, 'text', t0);
    rootTree[f.path] = manifest.manifestHash;
    state.workingFiles[f.path] = {
      path: f.path,
      mode: 'text',
      content: f.content,
      size: bytes.length,
      updatedAt: t0,
    };
  }
  const c0 = createAndStoreCommit(state, {
    parents: [],
    tree: rootTree,
    author: 'dev@linux',
    message: 'init: workspace skeleton and Cargo manifest',
    anonymous: false,
    agentId: 'human:dev',
    promptHash: blake3Hex('bootstrap local monolith workspace').slice(0, 16),
    toolTrace: ['fs.write(Cargo.toml)', 'fs.write(README.md)'],
    verification: 'passed',
    compilerOutput: 'cargo check: finished in 0.41s (0 warnings)',
    timestamp: t0,
  });

  // Commit 2: core engine + auth gate + UML diagram
  const tree1 = { ...rootTree };
  for (const f of INITIAL_FILES.slice(1, 5)) {
    const bytes = textToBytes(f.content);
    const { manifest } = ingestBytes(state, f.path, bytes, 'text', t1);
    tree1[f.path] = manifest.manifestHash;
    state.workingFiles[f.path] = {
      path: f.path,
      mode: 'text',
      content: f.content,
      size: bytes.length,
      updatedAt: t1,
    };
  }
  const c1 = createAndStoreCommit(state, {
    parents: [c0.id],
    tree: tree1,
    label: 'main',
    author: 'dev@linux',
    message: 'feat(core): add FastCDC config and Zero Trust auth gate',
    anonymous: false,
    agentId: 'agent:rust-coder-01',
    promptHash: blake3Hex('implement local monolith EngineConfig and auth verify_gate').slice(0, 16),
    toolTrace: ['fs.write(src/main.rs)', 'fs.write(src/auth.rs)', 'fs.write(src/engine.rs)', 'cargo.test'],
    verification: 'passed',
    compilerOutput: 'cargo test: 4 passed; 0 failed',
    timestamp: t1,
  });
  state.bookmarks['main'] = c1.id;

  // Commit 3: Anonymous lock-free working copy (@) sitting cleanly on top of main
  const c2 = createAndStoreCommit(state, {
    parents: [c1.id],
    tree: { ...tree1 },
    author: 'dev@linux',
    message: '(no description set)',
    anonymous: true,
    agentId: 'human:dev',
    promptHash: blake3Hex('working-copy-auto-snapshot').slice(0, 16),
    toolTrace: ['jj.auto_snapshot'],
    verification: 'unverified',
    compilerOutput: 'awaiting verification run',
    timestamp: t2,
  });
  state.headCommitId = c2.id;
  state.workspaces['ws:dev'] = c2.id;

  // Seed baseline compiler attestations on initial demo commits so policy checks work cleanly
  c0.provenance.attestations = [
    buildSignedAttestation(state, c0.treeHash, {
      kind: 'compiler',
      status: 'passed',
      summary: 'cargo check: 0 warnings',
      timestamp: t0,
    }),
  ];
  c1.provenance.attestations = [
    buildSignedAttestation(state, c1.treeHash, {
      kind: 'compiler',
      status: 'passed',
      summary: 'cargo test: 4 passed; 0 failed',
      timestamp: t1,
    }),
  ];

  state.auditLog = [
    makeAudit('init', 'dev@linux', `Initialized .vrai store (key fp: ${keyFingerprint})`, 'ok', c0.id, t0),
    makeAudit('commit', 'agent:rust-coder-01', 'Signed commit feat(core): add FastCDC config and Zero Trust auth gate', 'ok', c1.id, t1),
    makeAudit('snapshot', 'vrai-watch', 'Created lock-free working copy @ on top of main', 'ok', c2.id, t2),
  ];

  return state;
}

export function loadRepo(): VraiRepoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialRepo();
    const parsed = JSON.parse(raw) as VraiRepoState;
    if (!parsed || !parsed.commits || !parsed.headCommitId || !parsed.commits[parsed.headCommitId]) {
      return createInitialRepo();
    }
    if (!parsed.workspaces) {
      parsed.workspaces = { 'ws:dev': parsed.headCommitId };
    }
    if (!parsed.roleKeys) {
      parsed.roleKeys = deriveRoleKeys(parsed.signingKeyHex);
    }
    if (!parsed.policy) {
      parsed.policy = JSON.parse(JSON.stringify(DEFAULT_POLICY_CONFIG)) as PolicyConfig;
    } else if (!Array.isArray(parsed.policy.protectedPaths)) {
      parsed.policy.protectedPaths = [...DEFAULT_PROTECTED_PATHS];
    }
    for (const c of Object.values(parsed.commits)) {
      if (!Array.isArray(c.provenance.attestations)) {
        c.provenance.attestations = [];
      }
    }
    return parsed;
  } catch {
    return createInitialRepo();
  }
}

export function saveRepo(state: VraiRepoState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota guard: silently skip if browser storage is full
  }
}

export function cloneState(state: VraiRepoState): VraiRepoState {
  return JSON.parse(JSON.stringify(state)) as VraiRepoState;
}

/** Reads the exact text/binary content of a file from a commit's manifest */
export function readFileFromCommit(state: VraiRepoState, commit: DagCommit, path: string): Uint8Array | null {
  const mHash = commit.tree[path];
  if (!mHash) return null;
  const manifest = state.manifests[mHash];
  if (!manifest) return null;
  const total = manifest.chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const ref of manifest.chunks) {
    const chunk = state.chunks[ref.hash];
    if (!chunk) return null;
    const bytes = base64ToBytes(chunk.dataB64);
    out.set(bytes, cursor);
    cursor += bytes.length;
  }
  return out;
}

/** Restores workingFiles map from a target commit's tree */
export function syncWorkingFilesFromCommit(state: VraiRepoState, commit: DagCommit): void {
  const next: Record<string, WorkingFile> = {};
  for (const [path, mHash] of Object.entries(commit.tree)) {
    const manifest = state.manifests[mHash];
    if (!manifest) continue;
    if (manifest.mode === 'dir') {
      next[path] = {
        path,
        mode: 'dir',
        content: '',
        size: 0,
        updatedAt: commit.createdAt,
      };
      continue;
    }
    const bytes = readFileFromCommit(state, commit, path);
    if (!bytes) continue;
    next[path] = {
      path,
      mode: manifest.mode,
      content: manifest.mode === 'binary' ? bytesToBase64(bytes) : new TextDecoder().decode(bytes),
      size: bytes.length,
      updatedAt: commit.createdAt,
    };
  }
  state.workingFiles = next;
}

/**
 * Jujutsu-style lock-free snapshot:
 * Whenever workingFiles are modified, Vrai hashes changed files via FastCDC + BLAKE3
 * and records an immutable anonymous working-copy commit in the DAG.
 */
export function snapshotWorkingCopy(
  prevState: VraiRepoState,
  opts?: { reason?: string; actor?: string }
): {
  state: VraiRepoState;
  commit: DagCommit;
  changedPaths: string[];
  ignoredPaths: IgnoreCheckResult[];
  blockedPaths: IgnoreCheckResult[];
  stats: ChunkDiffStats[];
} {
  const state = cloneState(prevState);
  const current = state.commits[state.headCommitId];
  const nextTree: Record<string, string> = {};
  const changedPaths: string[] = [];
  const ignoredPaths: IgnoreCheckResult[] = [];
  const blockedPaths: IgnoreCheckResult[] = [];
  const statsList: ChunkDiffStats[] = [];
  const ts = nowIso();
  const actor = opts?.actor ?? 'dev@linux';

  for (const [path, file] of Object.entries(state.workingFiles)) {
    const check = evaluateFileIngestionPolicy(
      state,
      path,
      file.mode === 'text' ? file.content : undefined
    );
    if (!check.allowed) {
      if (check.decision === 'ignored-vrignore') {
        ignoredPaths.push(check);
        state.auditLog.unshift(
          makeAudit('ignore', actor, `Skipped "${path}" via .vrignore (${check.matchedRule})`, 'ok', undefined, ts)
        );
      } else {
        blockedPaths.push(check);
        state.auditLog.unshift(
          makeAudit('security-block', actor, `HARD-BLOCKED "${path}": ${check.reason}`, 'error', undefined, ts)
        );
      }
      if (current.tree[path] && prevState.workingFiles[path]) {
        nextTree[path] = current.tree[path];
        state.workingFiles[path] = { ...prevState.workingFiles[path] };
      } else {
        delete state.workingFiles[path];
      }
      continue;
    }

    const priorHash = current.tree[path];
    const priorManifest = priorHash ? state.manifests[priorHash] : undefined;
    const bytes = workingFileToBytes(file);
    const fullHash = blake3Hex(bytes);

    if (file.mode === 'dir') {
      const dirPath = path.endsWith('/') ? path : `${path}/`;
      if (priorManifest && priorManifest.mode === 'dir') {
        nextTree[dirPath] = priorManifest.manifestHash;
      } else {
        const { manifest } = ingestBytes(state, dirPath, new Uint8Array(0), 'dir', ts, priorManifest);
        nextTree[dirPath] = manifest.manifestHash;
        changedPaths.push(dirPath);
      }
      continue;
    }

    if (priorManifest && priorManifest.contentHash === fullHash) {
      nextTree[path] = priorManifest.manifestHash;
    } else {
      const { manifest, stats } = ingestBytes(state, path, bytes, file.mode, ts, priorManifest);
      nextTree[path] = manifest.manifestHash;
      changedPaths.push(path);
      statsList.push(stats);
    }
  }

  for (const oldPath of Object.keys(current.tree)) {
    if (!state.workingFiles[oldPath]) {
      changedPaths.push(oldPath);
    }
  }

  if (statsList.length > 0) {
    state.lastChunkDiff = statsList[statsList.length - 1];
  }

  const nextCommit = createAndStoreCommit(state, {
    changeId: current.anonymous ? current.changeId : undefined,
    parents: current.anonymous ? current.parents : [current.id],
    tree: nextTree,
    author: actor,
    message: current.anonymous ? current.message : '(no description set)',
    anonymous: true,
    conflicts: current.conflicts,
    agentId: opts?.actor ?? 'human:dev',
    promptHash: blake3Hex(opts?.reason ?? 'auto-snapshot').slice(0, 16),
    toolTrace: changedPaths.map((p) => `fs.snapshot(${p})`),
    verification: 'unverified',
    compilerOutput: 'working copy modified; compiler check pending',
    timestamp: ts,
  });

  state.headCommitId = nextCommit.id;
  state.auditLog.unshift(
    makeAudit(
      'snapshot',
      actor,
      changedPaths.length > 0
        ? `Auto-snapshotted ${changedPaths.join(', ')} -> @ ${shortHash(nextCommit.id)}`
        : `Snapshot unchanged (${shortHash(nextCommit.id)})`,
      'ok',
      nextCommit.id,
      ts
    )
  );

  return { state, commit: nextCommit, changedPaths, ignoredPaths, blockedPaths, stats: statsList };
}

/**
 * Promotes the current working copy (or creates a signed commit) with mandatory Zero Trust provenance.
 */
export function commitWithProvenance(
  prevState: VraiRepoState,
  opts: {
    message: string;
    agentId?: string;
    prompt?: string;
    verification?: VerificationStatus;
    toolTrace?: string[];
    bookmark?: string;
  }
): { state: VraiRepoState; commit: DagCommit } {
  const snap = snapshotWorkingCopy(prevState, {
    reason: opts.prompt ?? opts.message,
    actor: opts.agentId ?? 'human:dev',
  });
  const state = snap.state;
  const current = state.commits[state.headCommitId];
  const verification: VerificationStatus = opts.verification ?? 'passed';
  const compilerOutput =
    verification === 'passed'
      ? 'cargo check && cargo test: ok (0 warnings)'
      : verification === 'failed'
        ? 'rustc E0308: mismatched types in src/auth.rs:11'
        : 'skipped (--no-verify)';

  const signed = createAndStoreCommit(state, {
    changeId: current.changeId,
    parents: current.parents,
    tree: current.tree,
    label: opts.bookmark ?? current.label,
    author: opts.agentId ?? 'dev@linux',
    message: opts.message,
    anonymous: false,
    conflicts: current.conflicts,
    agentId: opts.agentId ?? 'human:dev',
    promptHash: blake3Hex(opts.prompt ?? opts.message).slice(0, 16),
    toolTrace: opts.toolTrace ?? ['vrai.commit', verification === 'passed' ? 'cargo.test(ok)' : 'cargo.check'],
    verification,
    compilerOutput,
    timestamp: nowIso(),
  });

  state.headCommitId = signed.id;
  if (opts.bookmark) {
    state.bookmarks[opts.bookmark] = signed.id;
  } else {
    state.bookmarks['main'] = signed.id;
  }

  state.auditLog.unshift(
    makeAudit(
      'commit',
      signed.provenance.agentId,
      `Committed "${opts.message}" [${verification.toUpperCase()}] (${shortHash(signed.id)})`,
      verification === 'failed' ? 'warn' : 'ok',
      signed.id
    )
  );

  return { state, commit: signed };
}

/** Creates a fresh empty working copy commit on top of the given parent */
export function newWorkingCopy(prevState: VraiRepoState, parentId?: string, message = '(no description set)'): {
  state: VraiRepoState;
  commit: DagCommit;
} {
  const state = cloneState(prevState);
  const pid = parentId && state.commits[parentId] ? parentId : state.headCommitId;
  const parent = state.commits[pid];
  const next = createAndStoreCommit(state, {
    parents: [parent.id],
    tree: { ...parent.tree },
    author: 'dev@linux',
    message,
    anonymous: true,
    conflicts: parent.conflicts,
    agentId: 'human:dev',
    promptHash: blake3Hex(`new:${pid}:${Date.now()}`).slice(0, 16),
    toolTrace: ['vrai.new'],
    verification: 'unverified',
    compilerOutput: 'fresh working copy',
  });
  state.headCommitId = next.id;
  syncWorkingFilesFromCommit(state, next);
  state.auditLog.unshift(makeAudit('branch', 'dev@linux', `Started new working copy @ on ${shortHash(pid)}`, 'ok', next.id));
  return { state, commit: next };
}

/** Switches working copy to an existing commit without detached HEAD */
export function checkoutCommit(prevState: VraiRepoState, targetIdOrPrefix: string): {
  state: VraiRepoState;
  commit?: DagCommit;
  error?: string;
} {
  const state = cloneState(prevState);
  const commit = findCommit(state, targetIdOrPrefix);
  if (!commit) {
    return { state: prevState, error: `commit or bookmark not found: ${targetIdOrPrefix}` };
  }
  state.headCommitId = commit.id;
  syncWorkingFilesFromCommit(state, commit);
  state.auditLog.unshift(
    makeAudit('checkout', 'dev@linux', `Moved @ to ${shortHash(commit.id)} (${commit.message})`, 'ok', commit.id)
  );
  return { state, commit };
}

export function findCommit(state: VraiRepoState, ref: string): DagCommit | undefined {
  const trimmed = ref.trim();
  if (!trimmed || trimmed === '@' || trimmed.toUpperCase() === 'HEAD') {
    return state.commits[state.headCommitId];
  }
  if (trimmed === '@^' || trimmed === 'HEAD^' || trimmed === 'HEAD~1' || trimmed === '@~1') {
    const head = state.commits[state.headCommitId];
    const pid = head?.parents[0];
    return pid ? state.commits[pid] : undefined;
  }
  if (state.bookmarks[trimmed]) return state.commits[state.bookmarks[trimmed]];
  if (state.workspaces?.[trimmed]) return state.commits[state.workspaces[trimmed]];
  if (state.workspaces?.[`ws:${trimmed}`]) return state.commits[state.workspaces[`ws:${trimmed}`]];
  if (state.commits[trimmed]) return state.commits[trimmed];
  const matches = Object.values(state.commits).filter(
    (c) => c.id.startsWith(trimmed) || c.changeId.startsWith(trimmed) || c.label === trimmed
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/** Restores working file(s) or the whole working tree back to a commit (default @ or parent @^) */
export function restorePaths(
  prevState: VraiRepoState,
  paths: string[],
  rev = '@'
): { state: VraiRepoState; restored: string[]; target?: DagCommit; error?: string } {
  const state = cloneState(prevState);
  const target = findCommit(state, rev);
  if (!target) {
    return { state: prevState, restored: [], error: `revision not found: ${rev}` };
  }

  const normalized = paths.map((p) => p.replace(/^\.\//, '').replace(/^\/+/, ''));
  const restoreAll = normalized.length === 0 || normalized.some((p) => p === '' || p === '.');
  const restored: string[] = [];

  if (restoreAll) {
    syncWorkingFilesFromCommit(state, target);
    restored.push(...Object.keys(target.tree).sort());
  } else {
    for (const p of normalized) {
      const dirKey = p.endsWith('/') ? p : `${p}/`;
      const manifestHash = target.tree[p] ?? target.tree[dirKey];
      const matchedKey = target.tree[p] ? p : target.tree[dirKey] ? dirKey : undefined;
      if (!manifestHash || !matchedKey) {
        return { state: prevState, restored: [], error: `path '${p}' is not tracked in revision '${rev}'` };
      }
      const m = state.manifests[manifestHash];
      if (!m) {
        return { state: prevState, restored: [], error: `manifest missing for '${matchedKey}'` };
      }
      if (m.mode === 'dir') {
        state.workingFiles[matchedKey] = {
          path: matchedKey,
          mode: 'dir',
          content: '',
          size: 0,
          updatedAt: nowIso(),
        };
      } else {
        const bytes = readFileFromCommit(state, target, matchedKey) ?? new Uint8Array(0);
        state.workingFiles[matchedKey] = {
          path: matchedKey,
          mode: m.mode,
          content: m.mode === 'binary' ? bytesToBase64(bytes) : new TextDecoder().decode(bytes),
          size: bytes.length,
          updatedAt: nowIso(),
        };
      }
      restored.push(matchedKey);
    }
  }

  const snap = snapshotWorkingCopy(state, { reason: `restore from ${shortHash(target.id)}`, actor: 'human:dev' });
  snap.state.auditLog.unshift(
    makeAudit(
      'checkout',
      'human:dev',
      `Restored ${restored.length} path(s) from ${shortHash(target.id)}`,
      'ok',
      snap.commit.id
    )
  );
  return { state: snap.state, restored, target };
}

/** Reverts a commit (default @) by restoring its parent tree and creating a signed revert commit */
export function revertCommit(
  prevState: VraiRepoState,
  rev = '@',
  agentId = 'human:dev'
): { state: VraiRepoState; commit?: DagCommit; error?: string } {
  const state = cloneState(prevState);
  const target = findCommit(state, rev);
  if (!target) {
    return { state: prevState, error: `revision not found: ${rev}` };
  }
  const parentId = target.parents[0];
  if (!parentId || !state.commits[parentId]) {
    return { state: prevState, error: 'cannot revert root commit (no parent)' };
  }
  const parent = state.commits[parentId];
  const signed = createAndStoreCommit(state, {
    parents: [state.headCommitId],
    tree: { ...parent.tree },
    author: agentId,
    message: `revert: ${target.message}`,
    anonymous: false,
    conflicts: [],
    agentId,
    promptHash: blake3Hex(`revert:${target.id}`).slice(0, 16),
    toolTrace: ['vrai.revert'],
    verification: 'passed',
    compilerOutput: `reverted ${shortHash(target.id)} back to ${shortHash(parent.id)}`,
    timestamp: nowIso(),
  });
  state.headCommitId = signed.id;
  syncWorkingFilesFromCommit(state, signed);
  state.auditLog.unshift(
    makeAudit('commit', agentId, `Reverted ${shortHash(target.id)} -> ${shortHash(signed.id)}`, 'ok', signed.id)
  );
  return { state, commit: signed };
}

/** Simulates two concurrent agents modifying src/auth.rs and merges into a first-class conflict object */
export function simulateAgentConflict(prevState: VraiRepoState): {
  state: VraiRepoState;
  branchA: DagCommit;
  branchB: DagCommit;
  mergeCommit: DagCommit;
} {
  const state = cloneState(prevState);
  const baseCommit = state.commits[state.headCommitId];
  const baseBytes = readFileFromCommit(state, baseCommit, 'src/auth.rs');
  const baseContent = baseBytes
    ? new TextDecoder().decode(baseBytes)
    : `pub fn verify_gate(signing_key_id: &str) -> bool {\n    !signing_key_id.is_empty()\n}\n`;

  const tA = nowIso(-2000);
  const tB = nowIso(-1000);
  const tM = nowIso();

  const oursContent = `/// Zero Trust verification gate (strict hardware token mode).
pub fn verify_gate(signing_key_id: &str) -> bool {
    signing_key_id.starts_with("ed25519:") && signing_key_id.len() >= 24
}

pub fn policy_mode() -> &'static str {
    "strict-ed25519-hardware-gate"
}
`;
  const theirsContent = `/// Zero Trust verification gate (federated fleet policy).
pub fn verify_gate(signing_key_id: &str) -> bool {
    signing_key_id.starts_with("agent:") || signing_key_id == "local-solo-dev-key"
}

pub fn policy_mode() -> &'static str {
    "federated-agent-allowlist"
}
`;

  const treeA = { ...baseCommit.tree };
  const ingA = ingestBytes(state, 'src/auth.rs', textToBytes(oursContent), 'text', tA);
  treeA['src/auth.rs'] = ingA.manifest.manifestHash;

  const branchA = createAndStoreCommit(state, {
    parents: [baseCommit.id],
    tree: treeA,
    label: 'agent/alpha',
    author: 'agent:alpha-sec',
    message: 'agent(alpha): enforce ed25519 hardware key prefix in auth gate',
    anonymous: false,
    agentId: 'agent:alpha-sec',
    promptHash: blake3Hex('tighten verify_gate to require ed25519 hardware keys').slice(0, 16),
    toolTrace: ['ast.patch(src/auth.rs)', 'cargo.test(auth)'],
    verification: 'passed',
    compilerOutput: 'cargo test auth: 3 passed; 0 failed',
    timestamp: tA,
  });
  state.bookmarks['agent/alpha'] = branchA.id;

  const treeB = { ...baseCommit.tree };
  const ingB = ingestBytes(state, 'src/auth.rs', textToBytes(theirsContent), 'text', tB);
  treeB['src/auth.rs'] = ingB.manifest.manifestHash;

  const branchB = createAndStoreCommit(state, {
    parents: [baseCommit.id],
    tree: treeB,
    label: 'agent/beta',
    author: 'agent:beta-fleet',
    message: 'agent(beta): allow federated agent:* identities in auth gate',
    anonymous: false,
    agentId: 'agent:beta-fleet',
    promptHash: blake3Hex('support federated agent allowlist in auth gate').slice(0, 16),
    toolTrace: ['ast.patch(src/auth.rs)', 'cargo.test(fleet)'],
    verification: 'passed',
    compilerOutput: 'cargo test fleet: 2 passed; 0 failed',
    timestamp: tB,
  });
  state.bookmarks['agent/beta'] = branchB.id;

  const conflictObj: ConflictObject = {
    path: 'src/auth.rs',
    baseContent,
    oursLabel: `agent/alpha (${shortHash(branchA.id, 8)})`,
    oursContent,
    theirsLabel: `agent/beta (${shortHash(branchB.id, 8)})`,
    theirsContent,
    resolved: false,
  };

  const markerText = `<<<<<<< ${conflictObj.oursLabel}
${oursContent}||||||| base
${baseContent}=======
${theirsContent}>>>>>>> ${conflictObj.theirsLabel}
`;
  const treeM = { ...treeA };
  const ingM = ingestBytes(state, 'src/auth.rs', textToBytes(markerText), 'text', tM);
  treeM['src/auth.rs'] = ingM.manifest.manifestHash;

  const mergeCommit = createAndStoreCommit(state, {
    parents: [branchA.id, branchB.id],
    tree: treeM,
    author: 'vrai-merger',
    message: 'merge: concurrent agent/alpha + agent/beta (conflict object stored)',
    anonymous: true,
    conflicts: [conflictObj],
    agentId: 'system:lockfree-merge',
    promptHash: blake3Hex(`merge:${branchA.id}:${branchB.id}`).slice(0, 16),
    toolTrace: ['dag.merge_3way(src/auth.rs)', 'conflict.materialize_tree_object'],
    verification: 'unverified',
    compilerOutput: 'conflict tree object persisted; working copy stays valid (no detached HEAD)',
    timestamp: tM,
  });

  state.headCommitId = mergeCommit.id;
  syncWorkingFilesFromCommit(state, mergeCommit);
  state.auditLog.unshift(
    makeAudit(
      'conflict',
      'system:lockfree-merge',
      `First-class conflict stored in ${shortHash(mergeCommit.id)} for src/auth.rs`,
      'warn',
      mergeCommit.id,
      tM
    )
  );

  return { state, branchA, branchB, mergeCommit };
}

/** Resolves a conflict object cleanly by producing a verified merge commit */
export function resolveConflict(
  prevState: VraiRepoState,
  commitId: string,
  path: string,
  strategy: 'ours' | 'theirs' | 'combined'
): { state: VraiRepoState; commit?: DagCommit; error?: string } {
  const state = cloneState(prevState);
  const target = state.commits[commitId];
  if (!target) return { state: prevState, error: 'commit not found' };
  const conflict = target.conflicts.find((c) => c.path === path && !c.resolved);
  if (!conflict) return { state: prevState, error: `no unresolved conflict on ${path}` };

  const resolvedText =
    strategy === 'ours'
      ? conflict.oursContent
      : strategy === 'theirs'
        ? conflict.theirsContent
        : `/// Zero Trust verification gate (combined hardware + allowlist policy).
pub fn verify_gate(signing_key_id: &str) -> bool {
    signing_key_id.starts_with("ed25519:")
        || signing_key_id.starts_with("agent:")
        || signing_key_id == "local-solo-dev-key"
}

pub fn policy_mode() -> &'static str {
    "strict-ed25519-and-fleet-allowlist"
}
`;

  const ts = nowIso();
  const nextTree = { ...target.tree };
  const { manifest } = ingestBytes(state, path, textToBytes(resolvedText), 'text', ts);
  nextTree[path] = manifest.manifestHash;

  const resolvedCommit = createAndStoreCommit(state, {
    parents: [target.id],
    tree: nextTree,
    label: 'main',
    author: 'dev@linux',
    message: `resolve(${path}): accept ${strategy} strategy and pass Zero Trust gate`,
    anonymous: false,
    conflicts: [],
    agentId: 'human:dev',
    promptHash: blake3Hex(`resolve:${path}:${strategy}`).slice(0, 16),
    toolTrace: [`conflict.resolve(${strategy})`, 'cargo.check', 'cargo.test'],
    verification: 'passed',
    compilerOutput: 'cargo test: all 6 tests passed; conflict cleared',
    timestamp: ts,
  });

  state.headCommitId = resolvedCommit.id;
  state.bookmarks['main'] = resolvedCommit.id;
  syncWorkingFilesFromCommit(state, resolvedCommit);
  state.auditLog.unshift(
    makeAudit(
      'resolve',
      'dev@linux',
      `Resolved ${path} (${strategy}) -> ${shortHash(resolvedCommit.id)}`,
      'ok',
      resolvedCommit.id,
      ts
    )
  );

  return { state, commit: resolvedCommit };
}

/** Cryptographically verifies a commit's keyed BLAKE3 provenance signature */
export function verifyCommitProvenance(state: VraiRepoState, commit: DagCommit): {
  valid: boolean;
  expectedSignature: string;
  actualSignature: string;
  reason: string;
} {
  const canonical = canonicalProvenanceMessage({
    changeId: commit.changeId,
    parents: commit.parents,
    treeHash: commit.treeHash,
    author: commit.author,
    message: commit.message,
    provenance: {
      agentId: commit.provenance.agentId,
      promptHash: commit.provenance.promptHash,
      toolTrace: commit.provenance.toolTrace,
      verification: commit.provenance.verification,
      compilerOutput: commit.provenance.compilerOutput,
      timestamp: commit.provenance.timestamp,
    },
  });
  const expectedSignature = blake3KeyedHex(canonical, state.signingKeyHex);
  const actualSignature = commit.provenance.signature;
  const valid = expectedSignature === actualSignature;
  return {
    valid,
    expectedSignature,
    actualSignature,
    reason: valid
      ? 'BLAKE3-Keyed provenance MAC matches canonical commit envelope'
      : 'SIGNATURE MISMATCH: commit payload or verification status was mutated after signing',
  };
}

/** Deliberately mutates a commit's verification status without re-signing to test tamper detection */
export function tamperCommit(prevState: VraiRepoState, ref: string): {
  state: VraiRepoState;
  commit?: DagCommit;
  error?: string;
} {
  const state = cloneState(prevState);
  const target = findCommit(state, ref);
  if (!target) return { state: prevState, error: `commit not found: ${ref}` };

  target.provenance.compilerOutput = 'TAMPERED: bypassed compiler gate at 03:00';
  target.provenance.verification = 'passed';
  target.provenance.tampered = true;

  state.auditLog.unshift(
    makeAudit(
      'tamper',
      'security-test',
      `Simulated tamper on ${shortHash(target.id)} (compilerOutput altered without re-signing)`,
      'error',
      target.id
    )
  );
  return { state, commit: target };
}

/** Full cryptographic Merkle audit across CAS chunks, manifests, trees, and provenance signatures */
export function runFsck(state: VraiRepoState): {
  ok: boolean;
  chunksChecked: number;
  chunksCorrupt: string[];
  manifestsChecked: number;
  manifestsCorrupt: string[];
  commitsChecked: number;
  invalidSignatures: string[];
  totalRawBytes: number;
  totalCompressedBytes: number;
} {
  const chunksCorrupt: string[] = [];
  let totalRawBytes = 0;
  let totalCompressedBytes = 0;

  for (const chunk of Object.values(state.chunks)) {
    const bytes = base64ToBytes(chunk.dataB64);
    const recomputed = blake3Hex(bytes);
    totalRawBytes += chunk.rawSize;
    totalCompressedBytes += chunk.compressedSize;
    if (recomputed !== chunk.hash) {
      chunksCorrupt.push(chunk.hash);
    }
  }

  const manifestsCorrupt: string[] = [];
  for (const manifest of Object.values(state.manifests)) {
    const recomputed = computeManifestHash(manifest.path, manifest.mode, manifest.chunks);
    if (recomputed !== manifest.manifestHash) {
      manifestsCorrupt.push(manifest.manifestHash);
    }
  }

  const invalidSignatures: string[] = [];
  for (const commit of Object.values(state.commits)) {
    const treeCheck = computeTreeHash(commit.tree);
    const sigCheck = verifyCommitProvenance(state, commit);
    if (!sigCheck.valid || treeCheck !== commit.treeHash) {
      invalidSignatures.push(commit.id);
    }
  }

  const ok = chunksCorrupt.length === 0 && manifestsCorrupt.length === 0 && invalidSignatures.length === 0;
  return {
    ok,
    chunksChecked: Object.keys(state.chunks).length,
    chunksCorrupt,
    manifestsChecked: Object.keys(state.manifests).length,
    manifestsCorrupt,
    commitsChecked: Object.keys(state.commits).length,
    invalidSignatures,
    totalRawBytes,
    totalCompressedBytes,
  };
}

/** Generates a deterministic realistic binary artefact (e.g. ELF/model weight buffer) */
export function generateSyntheticBinary(sizeBytes = 131072, seedLabel = 'vrai-model-weights-v1'): Uint8Array {
  const out = new Uint8Array(sizeBytes);
  // Write a realistic header marker
  const header = textToBytes(`VRAI-BIN:${seedLabel}\n`);
  out.set(header, 0);

  // Fill in 1024-byte blocks derived from BLAKE3 so FastCDC sees realistic entropy + structure
  const blockSize = 1024;
  for (let off = header.length; off < sizeBytes; off += blockSize) {
    const blockIdx = Math.floor(off / blockSize);
    const block = blake3Hex(`${seedLabel}:block:${blockIdx}`);
    const seedBytes = textToBytes(block.repeat(Math.ceil(blockSize / block.length)));
    const len = Math.min(blockSize, sizeBytes - off);
    // Mix periodic zero/structured regions so zstd estimate reflects real binaries
    for (let i = 0; i < len; i++) {
      out[off + i] = i % 7 === 0 ? 0x00 : seedBytes[i] ^ (blockIdx & 0x3f);
    }
  }
  return out;
}

/** Applies a small surgical mutation inside a binary artefact to test FastCDC chunk reuse */
export function mutateBinaryBytes(src: Uint8Array, offset = Math.floor(src.length * 0.42)): Uint8Array {
  const copy = new Uint8Array(src);
  const patch = textToBytes('/*AGENT-PATCH-V2*/');
  const safeOffset = Math.max(0, Math.min(offset, copy.length - patch.length));
  copy.set(patch, safeOffset);
  return copy;
}

/** Computes a compact unified diff between two text files */
export function computeLineDiff(before: string, after: string): Array<{ type: 'same' | 'add' | 'del'; line: string }> {
  const a = before.split('\n');
  const b = after.split('\n');
  const result: Array<{ type: 'same' | 'add' | 'del'; line: string }> = [];
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i++) {
    if (a[i] === b[i]) {
      result.push({ type: 'same', line: a[i] ?? '' });
    } else {
      if (a[i] !== undefined) result.push({ type: 'del', line: a[i] });
      if (b[i] !== undefined) result.push({ type: 'add', line: b[i] });
    }
  }
  return result;
}

/** Moves or creates a lightweight bookmark pointer (no heavy branch checkout lock). */
export function setBookmark(
  prevState: VraiRepoState,
  name: string,
  ref = '@'
): { state: VraiRepoState; commit?: DagCommit; error?: string } {
  const state = cloneState(prevState);
  const target = findCommit(state, ref);
  if (!target) {
    return { state: prevState, error: `commit or pointer not found: ${ref}` };
  }
  state.bookmarks[name] = target.id;
  state.auditLog.unshift(
    makeAudit('bookmark', 'dev@linux', `Moved bookmark "${name}" -> ${shortHash(target.id, 10)}`, 'ok', target.id)
  );
  return { state, commit: target };
}

/** Creates or moves a lightweight per-agent workspace pointer (ws:<name>). */
export function setWorkspace(
  prevState: VraiRepoState,
  rawName: string,
  ref = '@'
): { state: VraiRepoState; workspaceKey?: string; commit?: DagCommit; error?: string } {
  const state = cloneState(prevState);
  const key = rawName.startsWith('ws:') ? rawName : `ws:${rawName}`;
  const target = findCommit(state, ref);
  if (!target) {
    return { state: prevState, error: `commit or pointer not found: ${ref}` };
  }
  state.workspaces[key] = target.id;
  state.auditLog.unshift(
    makeAudit('branch', key, `Pointed workspace ${key} -> ${shortHash(target.id, 10)}`, 'ok', target.id)
  );
  return { state, workspaceKey: key, commit: target };
}

export interface PolicyGateReport {
  channel: 'incoming' | 'verified' | 'main';
  allowed: boolean;
  required: AttestationKind[];
  presentValid: AttestationKind[];
  missing: AttestationKind[];
  touchedProtectedPaths: string[];
  reasons: string[];
}

/** Evaluates policy.toml quorum, independent role signatures, SonarQube thresholds, governance protection, and conflicts */
export function evaluatePolicyGate(
  state: VraiRepoState,
  commit: DagCommit,
  channel: 'incoming' | 'verified' | 'main'
): PolicyGateReport {
  const baseRequired = state.policy[channel] ?? [];
  const touchedProtectedPaths = detectModifiedProtectedPaths(state, commit);
  const required: AttestationKind[] =
    channel !== 'incoming' && touchedProtectedPaths.length > 0 && !baseRequired.includes('human')
      ? [...baseRequired, 'human']
      : [...baseRequired];
  const reasons: string[] = [];
  const presentValid: AttestationKind[] = [];
  const missing: AttestationKind[] = [];

  if (channel === 'incoming') {
    return { channel, allowed: true, required, presentValid, missing, touchedProtectedPaths, reasons };
  }

  const sig = verifyCommitProvenance(state, commit);
  if (!sig.valid) {
    reasons.push(`commit envelope signature invalid (${shortHash(commit.id, 10)})`);
  }
  if (commit.conflicts.some((c) => !c.resolved)) {
    reasons.push('unresolved conflict tree objects present');
  }

  const usedSigners = new Set<string>();
  const atts = commit.provenance.attestations ?? [];

  for (const role of required) {
    const latest = [...atts].reverse().find((a) => a.kind === role);
    if (!latest) {
      missing.push(role);
      if (role === 'human' && touchedProtectedPaths.length > 0 && channel === 'verified') {
        reasons.push(
          `protected governance path(s) modified (${touchedProtectedPaths.join(', ')}): requires "human" (PO) attestation`
        );
      } else {
        reasons.push(`missing attestation "${role}"`);
      }
      continue;
    }
    if (!verifyAttestation(state, commit.treeHash, latest)) {
      missing.push(role);
      reasons.push(`invalid signature on "${role}" attestation`);
      continue;
    }
    if (latest.status !== 'passed') {
      missing.push(role);
      reasons.push(`attestation "${role}" status=${latest.status} (${latest.summary})`);
      continue;
    }
    if (role === 'sonarqube' && latest.metrics) {
      const th = state.policy.sonar;
      const bugs = Number(latest.metrics.bugs ?? 0);
      const vulns = Number(latest.metrics.vulnerabilities ?? 0);
      const hotspots = Number(latest.metrics.security_hotspots ?? 0);
      const cov = Number(latest.metrics.coverage ?? 0);
      const dup = Number(latest.metrics.duplication ?? 0);
      if (bugs > th.maxBugs) reasons.push(`SonarQube bugs=${bugs} > max ${th.maxBugs}`);
      if (vulns > th.maxVulnerabilities) reasons.push(`SonarQube vulns=${vulns} > max ${th.maxVulnerabilities}`);
      if (hotspots > th.maxSecurityHotspots) reasons.push(`SonarQube hotspots=${hotspots} > max ${th.maxSecurityHotspots}`);
      if (cov < th.minCoverage) reasons.push(`SonarQube coverage=${cov}% < min ${th.minCoverage}%`);
      if (dup > th.maxDuplication) reasons.push(`SonarQube duplication=${dup}% > max ${th.maxDuplication}%`);
    }
    if (state.policy.requireDistinctSigners) {
      if (usedSigners.has(latest.signerId)) {
        reasons.push(`separation of duties violation: duplicate signer "${latest.signerId}"`);
      }
      usedSigners.add(latest.signerId);
    }
    presentValid.push(role);
  }

  return {
    channel,
    allowed: reasons.length === 0,
    required,
    presentValid,
    missing,
    touchedProtectedPaths,
    reasons,
  };
}

/** Attaches an independent role-signed attestation to a commit (post-commit SLSA-style binding to treeHash) */
export function attachAttestation(
  prevState: VraiRepoState,
  ref: string,
  params: {
    kind: AttestationKind;
    status: 'passed' | 'failed' | 'pending';
    signerId?: string;
    summary: string;
    reportJson?: Record<string, unknown>;
    ruleRefs?: string[];
    metrics?: Record<string, string | number>;
    includeGuidelinesHash?: boolean;
  }
): { state: VraiRepoState; commit?: DagCommit; attestation?: SignedAttestation; error?: string } {
  const state = cloneState(prevState);
  const target = findCommit(state, ref);
  if (!target) {
    return { state: prevState, error: `commit or pointer not found: ${ref}` };
  }

  let reportHash: string | undefined;
  if (params.reportJson) {
    const serialized = JSON.stringify(params.reportJson, null, 2);
    const reportPath = `.vrai-reports/${params.kind}-${shortHash(target.id, 8)}.json`;
    const { manifest } = ingestBytes(state, reportPath, textToBytes(serialized), 'text');
    reportHash = manifest.contentHash;
  }

  const guidelinesTreeHash = params.includeGuidelinesHash
    ? computeGuidelinesTreeHash(state, target)
    : undefined;

  const attestation = buildSignedAttestation(state, target.treeHash, {
    kind: params.kind,
    status: params.status,
    signerId: params.signerId,
    summary: params.summary,
    reportHash,
    ruleRefs: params.ruleRefs,
    guidelinesTreeHash,
    metrics: params.metrics,
  });

  if (!Array.isArray(target.provenance.attestations)) {
    target.provenance.attestations = [];
  }
  target.provenance.attestations.push(attestation);

  if (params.kind === 'compiler') {
    state.auditLog.unshift(
      makeAudit('attest', attestation.signerId, `Signed compiler=${params.status} on ${shortHash(target.id, 10)}`, params.status === 'passed' ? 'ok' : 'error', target.id)
    );
  } else {
    state.auditLog.unshift(
      makeAudit('attest', attestation.signerId, `Signed ${params.kind}=${params.status} on ${shortHash(target.id, 10)}${reportHash ? ` (report ${reportHash.slice(0, 10)})` : ''}`, params.status === 'passed' ? 'ok' : 'error', target.id)
    );
  }

  return { state, commit: target, attestation };
}

/** Simulates running Pinerung's Docker SonarQube scanner (sonarsource/sonar-scanner-cli:5.0.1) and storing the signed report */
export function runSonarDockerScan(
  prevState: VraiRepoState,
  ref = '@',
  forceFail = false
): { state: VraiRepoState; commit?: DagCommit; attestation?: SignedAttestation; error?: string } {
  const th = prevState.policy.sonar;
  const metrics = forceFail
    ? { bugs: 2, vulnerabilities: 1, security_hotspots: 1, coverage: 61.2, duplication: 6.4, quality_gate: 'ERROR' }
    : { bugs: 0, vulnerabilities: 0, security_hotspots: 0, coverage: 89.4, duplication: 1.2, quality_gate: 'OK' };

  const passed =
    metrics.bugs <= th.maxBugs &&
    metrics.vulnerabilities <= th.maxVulnerabilities &&
    metrics.security_hotspots <= th.maxSecurityHotspots &&
    metrics.coverage >= th.minCoverage &&
    metrics.duplication <= th.maxDuplication;

  return attachAttestation(prevState, ref, {
    kind: 'sonarqube',
    status: passed ? 'passed' : 'failed',
    signerId: 'scanner:sonarqube-10.6',
    summary: passed
      ? `QG OK · bugs=0 vulns=0 hotspots=0 cov=89.4% dup=1.2%`
      : `QG ERROR · bugs=2 vulns=1 hotspots=1 cov=61.2% (<${th.minCoverage}%) dup=6.4%`,
    metrics,
    ruleRefs: ['SQ-QG-BUGS=0', 'SQ-QG-VULNS=0', `SQ-QG-COV>=${th.minCoverage}`, `SQ-QG-DUP<=${th.maxDuplication}`],
    reportJson: {
      serverImage: prevState.policy.sonarImage,
      scannerImage: prevState.policy.scannerImage,
      projectKey: 'pinerung-vrai-training',
      metrics,
      thresholds: th,
      status: passed ? 'OK' : 'ERROR',
    },
  });
}

/** Runs the dedicated RAG Reviewer attestation against PO/Team-validated Pinerung UML & design patterns */
export function runRagUmlReview(
  prevState: VraiRepoState,
  ref = '@',
  forceFail = false
): { state: VraiRepoState; commit?: DagCommit; attestation?: SignedAttestation; error?: string } {
  const rules = forceFail
    ? ['UML-MR-02 (violated: SonarQube gate unmet)', 'PATTERN-TRAIT-STORE (bypassed)']
    : ['UML-MR-01 (ok: isolated ws)', 'UML-MR-03 (ok: distinct keys)', 'PATTERN-TRAIT-STORE (ok)', 'PATTERN-CAS-REPORT (ok)'];

  return attachAttestation(prevState, ref, {
    kind: 'rag-review',
    status: forceFail ? 'failed' : 'passed',
    signerId: 'agent:pinerung-rag-reviewer',
    summary: forceFail
      ? 'Blocked: diff violates PO-validated Pinerung UML-MR-02 & trait boundary'
      : 'Approved against PO/Team-validated Pinerung UML & design patterns',
    includeGuidelinesHash: true,
    ruleRefs: rules,
    reportJson: {
      guidelinesSource: prevState.policy.guidelinesSource,
      validatedBy: 'Product Owner + Team',
      citedRules: rules,
      verdict: forceFail ? 'block' : 'approve',
    },
  });
}

/**
 * Verification-gated channel promotion enforcing policy.toml quorum:
 * - 'incoming': accepts any DAG node (untrusted scratch/agent proposals)
 * - 'verified': REQUIRES compiler + sonarqube + rag-review (distinct keys, SonarQube thresholds, PO UML rules)
 * - 'main':     REQUIRES compiler + sonarqube + rag-review + human (Product Owner final sign-off)
 */
export function promoteChannel(
  prevState: VraiRepoState,
  channel: 'incoming' | 'verified' | 'main',
  ref = '@'
): { state: VraiRepoState; commit?: DagCommit; report?: PolicyGateReport; error?: string } {
  const state = cloneState(prevState);
  const target = findCommit(state, ref);
  if (!target) {
    return { state: prevState, error: `commit or pointer not found: ${ref}` };
  }

  const report = evaluatePolicyGate(state, target, channel);
  if (!report.allowed) {
    return {
      state: prevState,
      report,
      error: `BLOCKED on "${channel}": ${report.reasons.join('; ')}`,
    };
  }

  state.bookmarks[channel] = target.id;
  state.auditLog.unshift(
    makeAudit(
      'promote',
      'policy-gate',
      `Promoted channel "${channel}" -> ${shortHash(target.id, 10)} (quorum: ${report.presentValid.join('+') || 'open'})`,
      'ok',
      target.id
    )
  );
  return { state, commit: target, report };
}

export interface TrainingDemoResult {
  state: VraiRepoState;
  baseCommit: DagCommit;
  wsLrCommit: DagCommit;
  wsFp8Commit: DagCommit;
  lrBlockedReport: PolicyGateReport;
  mainBlockedBeforeHuman: PolicyGateReport;
  weightsStats: ChunkDiffStats;
  guidelinesHash: string;
}

/**
 * Builds the full Option B inside Option A branchless ML training-files project:
 * 1. Empty repo bootstrap (0 branches) + policy.toml + Docker SonarQube + Pinerung PO UML docs
 * 2. Ingests training/{config.yaml,dataset_manifest.json,train.py,weights.bin}
 * 3. ws:lr-tuner fails Docker SonarQube threshold (bugs=2, cov=61.2%) -> BLOCKED before human review!
 * 4. ws:fp8-quant passes compiler + Docker SonarQube + Pinerung UML RAG -> promoted to `verified`
 * 5. `main` BLOCKED until PO signs `human` attestation -> then promoted cleanly to `main`!
 */
export function runBranchlessTrainingDemo(): TrainingDemoResult {
  const state = createEmptyRepo('pinerung-training');
  const tBase = nowIso(-1000 * 60 * 14);
  const tLr = nowIso(-1000 * 60 * 9);
  const tFp8 = nowIso(-1000 * 60 * 4);

  const trainConfig = `model: mini-transformer-v1
epochs: 12
batch_size: 64
learning_rate: 3e-4
precision: fp16
dataset_manifest: training/dataset_manifest.json
`;
  const datasetManifest = JSON.stringify(
    {
      name: 'pinerung-eval-corpus-v1',
      shards: 4,
      samples: 48200,
      validated_by: 'Product Owner + Team',
    },
    null,
    2
  );
  const trainPy = `"""Minimal training loop validated against Pinerung UML rules."""
import json, pathlib

def run_epoch(cfg: dict, epoch: int) -> dict:
    loss = round(1.8 / (epoch + 1.2), 4)
    return {"epoch": epoch, "lr": cfg["lr"], "loss": loss, "ok": loss < 0.9}

if __name__ == "__main__":
    manifest = json.loads(pathlib.Path("training/dataset_manifest.json").read_text())
    print(f"training on {manifest['samples']} samples")
`;

  const baseWeights = generateSyntheticBinary(96 * 1024, 'pinerung-weights-base-v1');
  const rootCommit = state.commits[state.headCommitId];
  const baseTree: Record<string, string> = {};

  const files: Array<{ path: string; bytes: Uint8Array; mode: 'text' | 'binary' }> = [
    { path: 'policy.toml', bytes: textToBytes(POLICY_TOML_TEXT), mode: 'text' },
    { path: 'sonar-project.properties', bytes: textToBytes(SONAR_PROJECT_PROPERTIES), mode: 'text' },
    { path: 'docker-compose.sonarqube.yml', bytes: textToBytes(DOCKER_COMPOSE_SONARQUBE), mode: 'text' },
    { path: 'docs/pinerung-uml/micro-requirements.uml', bytes: textToBytes(PINERUNG_UML_MICRO_REQ), mode: 'text' },
    { path: 'docs/pinerung-uml/patterns.md', bytes: textToBytes(PINERUNG_PATTERNS_MD), mode: 'text' },
    { path: 'training/config.yaml', bytes: textToBytes(trainConfig), mode: 'text' },
    { path: 'training/dataset_manifest.json', bytes: textToBytes(datasetManifest), mode: 'text' },
    { path: 'training/train.py', bytes: textToBytes(trainPy), mode: 'text' },
    { path: 'training/weights.bin', bytes: baseWeights, mode: 'binary' },
  ];

  for (const f of files) {
    const { manifest } = ingestBytes(state, f.path, f.bytes, f.mode, tBase);
    baseTree[f.path] = manifest.manifestHash;
  }

  const baseCommit = createAndStoreCommit(state, {
    parents: [rootCommit.id],
    tree: baseTree,
    author: 'dev@linux',
    message: 'init(training): policy.toml, Docker SonarQube, Pinerung UML, and 96 KB weights',
    anonymous: false,
    agentId: 'human:dev',
    promptHash: blake3Hex('bootstrap Pinerung branchless training project').slice(0, 16),
    toolTrace: ['vrai.ingest(policy.toml,docs/pinerung-uml/*,training/*)', 'pytest(smoke)'],
    verification: 'passed',
    compilerOutput: 'eval harness: baseline loss 0.78 (passed)',
    timestamp: tBase,
  });

  const guidelinesHash = computeGuidelinesTreeHash(state, baseCommit);

  // Full quorum attestations on base commit
  baseCommit.provenance.attestations = [
    buildSignedAttestation(state, baseCommit.treeHash, {
      kind: 'compiler',
      status: 'passed',
      summary: 'pytest smoke + cargo check passed',
      timestamp: tBase,
    }),
    buildSignedAttestation(state, baseCommit.treeHash, {
      kind: 'sonarqube',
      status: 'passed',
      summary: 'QG OK · bugs=0 vulns=0 hotspots=0 cov=86.5% dup=1.0%',
      metrics: { bugs: 0, vulnerabilities: 0, security_hotspots: 0, coverage: 86.5, duplication: 1.0, quality_gate: 'OK' },
      ruleRefs: ['SQ-QG-BUGS=0', 'SQ-QG-COV>=80'],
      timestamp: tBase,
    }),
    buildSignedAttestation(state, baseCommit.treeHash, {
      kind: 'rag-review',
      status: 'passed',
      summary: 'Matches PO-validated Pinerung UML-MR-01..03',
      guidelinesTreeHash: guidelinesHash,
      ruleRefs: ['UML-MR-01', 'UML-MR-02', 'UML-MR-03'],
      timestamp: tBase,
    }),
    buildSignedAttestation(state, baseCommit.treeHash, {
      kind: 'human',
      signerId: 'human:product-owner',
      status: 'passed',
      summary: 'PO baseline sign-off',
      timestamp: tBase,
    }),
  ];

  state.bookmarks['incoming'] = baseCommit.id;
  state.bookmarks['verified'] = baseCommit.id;
  state.bookmarks['main'] = baseCommit.id;

  // Agent 1 workspace (ws:lr-tuner): fails SonarQube judge-of-law gate -> NEVER escalates to human!
  const lrConfig = trainConfig.replace('learning_rate: 3e-4', 'learning_rate: 1.5e-3 # aggressive lr');
  const treeLr = { ...baseTree };
  const ingLr = ingestBytes(state, 'training/config.yaml', textToBytes(lrConfig), 'text', tLr);
  treeLr['training/config.yaml'] = ingLr.manifest.manifestHash;

  const wsLrCommit = createAndStoreCommit(state, {
    parents: [baseCommit.id],
    tree: treeLr,
    author: 'agent:lr-tuner',
    message: 'exp(lr): test aggressive 1.5e-3 schedule',
    anonymous: true,
    agentId: 'agent:lr-tuner',
    promptHash: blake3Hex('explore faster learning rate warmup').slice(0, 16),
    toolTrace: ['fs.patch(training/config.yaml)'],
    verification: 'unverified',
    compilerOutput: 'tests passed locally; awaiting SonarQube + RAG gates',
    timestamp: tLr,
  });
  wsLrCommit.provenance.attestations = [
    buildSignedAttestation(state, wsLrCommit.treeHash, {
      kind: 'compiler',
      status: 'passed',
      summary: 'unit tests passed',
      timestamp: tLr,
    }),
    buildSignedAttestation(state, wsLrCommit.treeHash, {
      kind: 'sonarqube',
      status: 'failed',
      summary: 'QG ERROR · bugs=2 vulns=1 hotspots=1 cov=61.2% (<80%) dup=6.4%',
      metrics: { bugs: 2, vulnerabilities: 1, security_hotspots: 1, coverage: 61.2, duplication: 6.4, quality_gate: 'ERROR' },
      ruleRefs: ['SQ-QG-BUGS=0', 'SQ-QG-COV>=80'],
      timestamp: tLr,
    }),
  ];
  state.workspaces['ws:lr-tuner'] = wsLrCommit.id;
  state.bookmarks['incoming'] = wsLrCommit.id;
  const lrBlockedReport = evaluatePolicyGate(state, wsLrCommit, 'verified');

  // Agent 2 workspace (ws:fp8-quant): passes compiler + SonarQube Docker + Pinerung UML RAG -> promoted to verified!
  const fp8Config = trainConfig.replace('precision: fp16', 'precision: fp8');
  const patchedWeights = mutateBinaryBytes(baseWeights, Math.floor(baseWeights.length * 0.55));
  const treeFp8 = { ...baseTree };
  const ingFp8Cfg = ingestBytes(state, 'training/config.yaml', textToBytes(fp8Config), 'text', tFp8);
  const priorWeightsManifest = state.manifests[baseTree['training/weights.bin']];
  const ingFp8W = ingestBytes(state, 'training/weights.bin', patchedWeights, 'binary', tFp8, priorWeightsManifest);
  treeFp8['training/config.yaml'] = ingFp8Cfg.manifest.manifestHash;
  treeFp8['training/weights.bin'] = ingFp8W.manifest.manifestHash;
  state.lastChunkDiff = ingFp8W.stats;

  const wsFp8Commit = createAndStoreCommit(state, {
    parents: [baseCommit.id],
    tree: treeFp8,
    author: 'agent:fp8-quant',
    message: 'train(fp8): quantize checkpoint and pass judge-of-law gates',
    anonymous: false,
    agentId: 'agent:fp8-quant',
    promptHash: blake3Hex('apply fp8 quantization matching Pinerung UML-MR-01..03').slice(0, 16),
    toolTrace: ['fs.patch(training/config.yaml)', 'weights.patch(training/weights.bin)', 'docker.sonar-scanner'],
    verification: 'passed',
    compilerOutput: 'eval harness: accuracy 94.2%, latency -31% (passed)',
    timestamp: tFp8,
  });

  const sonarReportObj = {
    serverImage: state.policy.sonarImage,
    scannerImage: state.policy.scannerImage,
    projectKey: 'pinerung-vrai-training',
    metrics: { bugs: 0, vulnerabilities: 0, security_hotspots: 0, coverage: 89.4, duplication: 1.2 },
    status: 'OK',
  };
  const { manifest: sonarManifest } = ingestBytes(
    state,
    '.vrai-reports/sonarqube-fp8.json',
    textToBytes(JSON.stringify(sonarReportObj, null, 2)),
    'text',
    tFp8
  );

  wsFp8Commit.provenance.attestations = [
    buildSignedAttestation(state, wsFp8Commit.treeHash, {
      kind: 'compiler',
      status: 'passed',
      summary: 'cargo check + eval harness passed (94.2% acc)',
      timestamp: tFp8,
    }),
    buildSignedAttestation(state, wsFp8Commit.treeHash, {
      kind: 'sonarqube',
      status: 'passed',
      summary: 'QG OK · bugs=0 vulns=0 hotspots=0 cov=89.4% dup=1.2%',
      reportHash: sonarManifest.contentHash,
      metrics: { bugs: 0, vulnerabilities: 0, security_hotspots: 0, coverage: 89.4, duplication: 1.2, quality_gate: 'OK' },
      ruleRefs: ['SQ-QG-BUGS=0', 'SQ-QG-VULNS=0', 'SQ-QG-COV>=80', 'SQ-QG-DUP<=3'],
      timestamp: tFp8,
    }),
    buildSignedAttestation(state, wsFp8Commit.treeHash, {
      kind: 'rag-review',
      status: 'passed',
      summary: 'Approved against PO/Team-validated Pinerung UML & design patterns',
      guidelinesTreeHash: guidelinesHash,
      ruleRefs: ['UML-MR-01', 'UML-MR-02', 'UML-MR-03', 'PATTERN-TRAIT-STORE', 'PATTERN-CAS-REPORT'],
      timestamp: tFp8,
    }),
  ];

  state.workspaces['ws:fp8-quant'] = wsFp8Commit.id;
  state.bookmarks['incoming'] = wsFp8Commit.id;
  state.bookmarks['verified'] = wsFp8Commit.id;

  // Before human signs, `main` channel MUST be blocked!
  const mainBlockedBeforeHuman = evaluatePolicyGate(state, wsFp8Commit, 'main');

  // Product Owner signs final human attestation -> now `main` promotes cleanly!
  wsFp8Commit.provenance.attestations.push(
    buildSignedAttestation(state, wsFp8Commit.treeHash, {
      kind: 'human',
      signerId: 'human:product-owner',
      status: 'passed',
      summary: 'PO final approval after SonarQube OK + Pinerung UML RAG pass',
      timestamp: nowIso(),
    })
  );
  state.bookmarks['main'] = wsFp8Commit.id;
  state.workspaces['ws:dev'] = wsFp8Commit.id;
  state.headCommitId = wsFp8Commit.id;
  syncWorkingFilesFromCommit(state, wsFp8Commit);

  state.auditLog.unshift(
    makeAudit(
      'promote',
      'policy-gate',
      `Promoted ws:fp8-quant -> verified -> main (4/4 distinct signatures, ${ingFp8W.stats.dedupPercent}% chunk reuse)`,
      'ok',
      wsFp8Commit.id,
      tFp8
    ),
    makeAudit(
      'verify',
      'policy-gate',
      `Blocked ws:lr-tuner before human review: SonarQube QG ERROR (bugs=2, cov=61.2%)`,
      'warn',
      wsLrCommit.id,
      tLr
    )
  );

  return {
    state,
    baseCommit,
    wsLrCommit,
    wsFp8Commit,
    lrBlockedReport,
    mainBlockedBeforeHuman,
    weightsStats: ingFp8W.stats,
    guidelinesHash,
  };
}

/** Matches a repo-relative path against a .vrignore / denylist / governance glob pattern */
export function matchVraiPattern(filePath: string, rawPattern: string): boolean {
  const normPath = filePath.replace(/^\/+/, '').replace(/\\/g, '/');
  const pattern = rawPattern.trim();
  if (!pattern || pattern.startsWith('#')) return false;

  // Directory prefix pattern like "target/" or "node_modules/"
  if (pattern.endsWith('/')) {
    const dir = pattern.slice(0, -1);
    return normPath === dir || normPath.startsWith(`${dir}/`) || normPath.includes(`/${dir}/`);
  }

  // Recursive wildcard suffix like "skills/**" or ".vrai/**"
  if (pattern.endsWith('/**')) {
    const prefix = pattern.slice(0, -3);
    return normPath === prefix || normPath.startsWith(`${prefix}/`);
  }

  const baseName = normPath.split('/').pop() ?? normPath;
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*');
  const fullRe = new RegExp(`^${escaped}$`, 'i');
  if (pattern.includes('/')) {
    return fullRe.test(normPath);
  }
  return fullRe.test(normPath) || fullRe.test(baseName);
}

/** Parses non-comment lines from a .vrignore file */
export function parseVrignoreLines(content?: string): string[] {
  const src = content ?? DEFAULT_VRIGNORE_TEXT;
  return src
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
}

/** Lightweight Zero Trust secret detector for text file contents */
export function scanContentForSecrets(content: string): { found: boolean; rule?: string } {
  const rules: Array<{ name: string; regex: RegExp }> = [
    { name: 'PEM_PRIVATE_KEY', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
    { name: 'SONAR_TOKEN_LITERAL', regex: /\bsqu_[A-Za-z0-9_-]{8,}\b/ },
    { name: 'API_KEY_ASSIGNMENT', regex: /\b(SONAR_TOKEN|API_KEY|SECRET_KEY|AWS_SECRET_ACCESS_KEY)\s*[:=]\s*['"]?[A-Za-z0-9_/-]{8,}['"]?/ },
    { name: 'AWS_ACCESS_KEY', regex: /\bAKIA[0-9A-Z]{16}\b/ },
    { name: 'OPENAI_OR_SK_TOKEN', regex: /\bsk-[A-Za-z0-9]{16,}\b/ },
    { name: 'GITHUB_PAT', regex: /\bghp_[A-Za-z0-9]{20,}\b/ },
  ];
  for (const r of rules) {
    if (r.regex.test(content)) {
      return { found: true, rule: r.name };
    }
  }
  return { found: false };
}

/** Checks whether a path is a protected governance file (policy.toml, .vrignore, docs/pinerung-uml/**, skills/**) */
export function isProtectedGovernancePath(state: VraiRepoState, filePath: string): boolean {
  const rules = state.policy.protectedPaths ?? DEFAULT_PROTECTED_PATHS;
  return rules.some((p) => matchVraiPattern(filePath, p));
}

/** Detects protected governance paths added, removed, or modified relative to a commit's first parent */
export function detectModifiedProtectedPaths(state: VraiRepoState, commit: DagCommit): string[] {
  if (commit.parents.length === 0) return [];
  const parent = state.commits[commit.parents[0]];
  if (!parent) return [];
  const allPaths = new Set([...Object.keys(parent.tree), ...Object.keys(commit.tree)]);
  const touched: string[] = [];
  for (const p of allPaths) {
    if (parent.tree[p] !== commit.tree[p] && isProtectedGovernancePath(state, p)) {
      touched.push(p);
    }
  }
  return touched.sort();
}

/** Evaluates Vrai's 3-layer file ingestion policy: hard secret denylist -> inline secret scan -> .vrignore */
export function evaluateFileIngestionPolicy(
  state: VraiRepoState,
  filePath: string,
  contentText?: string
): IgnoreCheckResult {
  const norm = filePath.replace(/^\/+/, '');
  const isProtected = isProtectedGovernancePath(state, norm);

  // Layer 1: Immutable Zero Trust secret path denylist (cannot be overridden by .vrignore)
  for (const rule of HARD_SECRET_DENYLIST) {
    if (matchVraiPattern(norm, rule)) {
      return {
        path: norm,
        allowed: false,
        decision: 'blocked-secret-path',
        matchedRule: rule,
        isProtectedGovernance: isProtected,
        reason: `Hard-blocked by built-in Zero Trust secret denylist (${rule}) — cannot be overridden`,
      };
    }
  }

  // Layer 2: Inline secret content scan for text payloads
  if (contentText && !norm.endsWith('.vrignore') && !norm.endsWith('skills.md')) {
    const scan = scanContentForSecrets(contentText);
    if (scan.found) {
      return {
        path: norm,
        allowed: false,
        decision: 'blocked-secret-content',
        matchedRule: scan.rule,
        isProtectedGovernance: isProtected,
        reason: `Hard-blocked: secret token detected in file content (${scan.rule})`,
      };
    }
  }

  // Layer 3: Repo-tracked .vrignore rules
  const vrignoreFile = state.workingFiles['.vrignore'];
  const vrignoreRules = parseVrignoreLines(vrignoreFile?.content);
  for (const rule of vrignoreRules) {
    if (matchVraiPattern(norm, rule)) {
      return {
        path: norm,
        allowed: false,
        decision: 'ignored-vrignore',
        matchedRule: rule,
        isProtectedGovernance: isProtected,
        reason: `Ignored by .vrignore rule "${rule}" (0 chunks stored)`,
      };
    }
  }

  return {
    path: norm,
    allowed: true,
    decision: 'allow',
    isProtectedGovernance: isProtected,
    reason: isProtected
      ? 'Allowed as protected governance file (modifications require human PO attestation)'
      : 'Allowed for FastCDC + BLAKE3 ingestion',
  };
}

export interface IgnoreTrainingDemoResult {
  state: VraiRepoState;
  baseCommit: DagCommit;
  tamperAttemptCommit: DagCommit;
  ignoredAttempts: IgnoreCheckResult[];
  blockedSecretPathAttempts: IgnoreCheckResult[];
  blockedSecretContentAttempt: IgnoreCheckResult;
  weightsStats: ChunkDiffStats;
  skillsHash: string;
  governanceBlockedReport: PolicyGateReport;
  governanceAfterHumanReport: PolicyGateReport;
}

/**
 * Runs an end-to-end training demo proving how Vrai handles:
 *  1) .vrignore build noise (skipped, 0 chunks written)
 *  2) Built-in hard secret denylist (.env, .vrai/signing.key, certs/tls.pem -> blocked)
 *  3) Inline secret content scanner (leaked SONAR_TOKEN inside training/train.py -> blocked)
 *  4) Large binary model weights (training/weights.bin -> allowed & FastCDC deduplicated)
 *  5) Protected governance paths (skills/pinerung-coder/skills.md + .vrignore -> requires PO human sign-off)
 */
export function runIgnoreTrainingDemo(): IgnoreTrainingDemoResult {
  const empty = createEmptyRepo('pinerung-ignore-demo');
  const state = cloneState(empty);
  const rootId = state.headCommitId;

  const tBase = new Date(Date.now() - 1000 * 60 * 12).toISOString();
  const tAttempt = new Date(Date.now() - 1000 * 60 * 4).toISOString();

  const trainConfig = `model: pinerung-mini-v2\nprecision: fp16\nbatch_size: 32\n`;
  const trainScript = `def run_epoch(cfg):\n    return {"loss": 0.42, "precision": cfg["precision"]}\n`;
  const baseWeights = generateSyntheticBinary(128 * 1024, 'pinerung-ignore-weights');

  const baseTree: Record<string, string> = {};
  const seedTextFiles: Array<[string, string]> = [
    ['.vrignore', DEFAULT_VRIGNORE_TEXT],
    ['policy.toml', POLICY_TOML_TEXT],
    ['docs/pinerung-uml/micro-requirements.uml', PINERUNG_UML_MICRO_REQ],
    ['docs/pinerung-uml/patterns.md', PINERUNG_PATTERNS_MD],
    ['skills/pinerung-coder/skills.md', PINERUNG_SKILLS_MD],
    ['training/config.yaml', trainConfig],
    ['training/train.py', trainScript],
  ];

  for (const [p, content] of seedTextFiles) {
    const { manifest } = ingestBytes(state, p, textToBytes(content), 'text', tBase);
    baseTree[p] = manifest.manifestHash;
  }
  const ingW = ingestBytes(state, 'training/weights.bin', baseWeights, 'binary', tBase);
  baseTree['training/weights.bin'] = ingW.manifest.manifestHash;

  const baseCommit = createAndStoreCommit(state, {
    parents: [rootId],
    tree: baseTree,
    author: 'dev@linux',
    message: 'init(training): seed .vrignore, policy.toml, skills.md, and 128 KB weights',
    anonymous: false,
    agentId: 'human:dev',
    promptHash: blake3Hex('seed ignore and governance training repo').slice(0, 16),
    toolTrace: ['vrai.ingest(.vrignore,policy.toml,skills/**,training/*)'],
    verification: 'passed',
    compilerOutput: 'baseline checks ok',
    timestamp: tBase,
  });

  const guidelinesHash = computeGuidelinesTreeHash(state, baseCommit);
  const skillsHash = blake3Hex(`skills/pinerung-coder/skills.md=${baseTree['skills/pinerung-coder/skills.md']}`).slice(0, 16);

  baseCommit.provenance.attestations = [
    buildSignedAttestation(state, baseCommit.treeHash, {
      kind: 'compiler',
      status: 'passed',
      summary: 'baseline tests ok',
      timestamp: tBase,
    }),
    buildSignedAttestation(state, baseCommit.treeHash, {
      kind: 'sonarqube',
      status: 'passed',
      summary: 'QG OK · bugs=0 vulns=0 hotspots=0 cov=88.0% dup=0.8%',
      metrics: { bugs: 0, vulnerabilities: 0, security_hotspots: 0, coverage: 88.0, duplication: 0.8, quality_gate: 'OK' },
      timestamp: tBase,
    }),
    buildSignedAttestation(state, baseCommit.treeHash, {
      kind: 'rag-review',
      status: 'passed',
      summary: 'Baseline matches PO UML + skills.md',
      guidelinesTreeHash: guidelinesHash,
      ruleRefs: ['UML-MR-01', 'UML-MR-02', 'UML-MR-03'],
      timestamp: tBase,
    }),
    buildSignedAttestation(state, baseCommit.treeHash, {
      kind: 'human',
      signerId: 'human:product-owner',
      status: 'passed',
      summary: 'PO initial governance sign-off (.vrignore + skills.md + policy.toml)',
      timestamp: tBase,
    }),
  ];

  state.bookmarks['incoming'] = baseCommit.id;
  state.bookmarks['verified'] = baseCommit.id;
  state.bookmarks['main'] = baseCommit.id;
  state.headCommitId = baseCommit.id;
  syncWorkingFilesFromCommit(state, baseCommit);

  // Case 1: Ephemeral build/cache noise -> skipped by .vrignore (0 chunks added)
  const ignoredCandidates = ['target/debug/vrai.o', 'node_modules/pkg/index.js', 'training/run.log'];
  const ignoredAttempts: IgnoreCheckResult[] = [];
  for (const p of ignoredCandidates) {
    const res = evaluateFileIngestionPolicy(state, p, 'build noise');
    ignoredAttempts.push(res);
    state.auditLog.unshift(
      makeAudit('ignore', 'agent:trainer-01', `Skipped "${p}" via .vrignore (${res.matchedRule})`, 'ok', baseCommit.id, tAttempt)
    );
  }

  // Case 2: Hardcoded secret files -> hard-blocked (cannot be overridden)
  const secretPathCandidates: Array<[string, string]> = [
    ['.env', 'SONAR_TOKEN=squ_live_demo_secret_9821\n'],
    ['.vrai/signing.key', 'deadbeef0123456789abcdef\n'],
    ['certs/tls.pem', '-----BEGIN PRIVATE KEY-----\nMIIEv...\n'],
  ];
  const blockedSecretPathAttempts: IgnoreCheckResult[] = [];
  for (const [p, body] of secretPathCandidates) {
    const res = evaluateFileIngestionPolicy(state, p, body);
    blockedSecretPathAttempts.push(res);
    state.auditLog.unshift(
      makeAudit('security-block', 'agent:trainer-01', `HARD-BLOCKED secret path "${p}" (${res.matchedRule})`, 'error', baseCommit.id, tAttempt)
    );
  }

  // Case 3: Agent attempts to sneak a live SONAR_TOKEN inside training/train.py -> blocked by content scanner
  const leakyTrainPy = `${trainScript}\nSONAR_TOKEN = "squ_leaked_token_98a7f12b"\n`;
  const blockedSecretContentAttempt = evaluateFileIngestionPolicy(state, 'training/train.py', leakyTrainPy);
  state.auditLog.unshift(
    makeAudit(
      'security-block',
      'agent:trainer-01',
      `HARD-BLOCKED inline secret in "training/train.py" (${blockedSecretContentAttempt.matchedRule})`,
      'error',
      baseCommit.id,
      tAttempt
    )
  );

  // Case 4: Large binary weights patch (NOT ignored) + Case 5: Agent edits protected skills.md & .vrignore
  const patchedWeights = mutateBinaryBytes(baseWeights, Math.floor(baseWeights.length * 0.4));
  const priorW = state.manifests[baseTree['training/weights.bin']];
  const ingW2 = ingestBytes(state, 'training/weights.bin', patchedWeights, 'binary', tAttempt, priorW);
  state.lastChunkDiff = ingW2.stats;

  const weakenedSkills = `${PINERUNG_SKILLS_MD}\n# agent attempt: relax SonarQube coverage gate to 50%\n`;
  const ingWeakSkills = ingestBytes(state, 'skills/pinerung-coder/skills.md', textToBytes(weakenedSkills), 'text', tAttempt);

  const attemptTree = { ...baseTree };
  attemptTree['training/weights.bin'] = ingW2.manifest.manifestHash;
  attemptTree['skills/pinerung-coder/skills.md'] = ingWeakSkills.manifest.manifestHash;

  const tamperAttemptCommit = createAndStoreCommit(state, {
    parents: [baseCommit.id],
    tree: attemptTree,
    author: 'agent:trainer-01',
    message: 'exp(agent): patch weights + edit skills/pinerung-coder/skills.md',
    anonymous: false,
    agentId: 'agent:trainer-01',
    promptHash: blake3Hex('optimize training weights and tweak skills.md').slice(0, 16),
    toolTrace: ['weights.patch(training/weights.bin)', 'fs.patch(skills/pinerung-coder/skills.md)'],
    verification: 'passed',
    compilerOutput: 'unit tests ok',
    timestamp: tAttempt,
  });

  // Attach all 3 automated attestations (compiler + sonarqube + rag-review)
  tamperAttemptCommit.provenance.attestations = [
    buildSignedAttestation(state, tamperAttemptCommit.treeHash, {
      kind: 'compiler',
      status: 'passed',
      summary: 'pytest + cargo check ok',
      timestamp: tAttempt,
    }),
    buildSignedAttestation(state, tamperAttemptCommit.treeHash, {
      kind: 'sonarqube',
      status: 'passed',
      summary: 'QG OK · bugs=0 vulns=0 hotspots=0 cov=89.1% dup=1.1%',
      metrics: { bugs: 0, vulnerabilities: 0, security_hotspots: 0, coverage: 89.1, duplication: 1.1, quality_gate: 'OK' },
      timestamp: tAttempt,
    }),
    buildSignedAttestation(state, tamperAttemptCommit.treeHash, {
      kind: 'rag-review',
      status: 'passed',
      summary: 'Automated RAG checks passed; governance path modified',
      guidelinesTreeHash: guidelinesHash,
      ruleRefs: ['UML-MR-01', 'UML-MR-03'],
      timestamp: tAttempt,
    }),
  ];

  state.workspaces['ws:trainer-01'] = tamperAttemptCommit.id;
  state.bookmarks['incoming'] = tamperAttemptCommit.id;

  // Protected governance gate blocks verified even with 3/3 automated proofs!
  const governanceBlockedReport = evaluatePolicyGate(state, tamperAttemptCommit, 'verified');

  // Show what happens only AFTER Product Owner explicitly reviews & signs human attestation
  const cloneForPreview = cloneState(state);
  const previewCommit = cloneForPreview.commits[tamperAttemptCommit.id];
  previewCommit.provenance.attestations.push(
    buildSignedAttestation(cloneForPreview, previewCommit.treeHash, {
      kind: 'human',
      signerId: 'human:product-owner',
      status: 'passed',
      summary: 'PO reviewed skills.md diff and approved',
      timestamp: nowIso(),
    })
  );
  const governanceAfterHumanReport = evaluatePolicyGate(cloneForPreview, previewCommit, 'verified');

  state.auditLog.unshift(
    makeAudit(
      'verify',
      'policy-gate',
      `Blocked ws:trainer-01 from verified: protected file "skills/pinerung-coder/skills.md" edited — requires human (PO) attestation`,
      'warn',
      tamperAttemptCommit.id,
      tAttempt
    )
  );

  // Leave working copy on ws:trainer-01 so user can inspect or sign human attestation directly
  state.headCommitId = tamperAttemptCommit.id;
  state.workspaces['ws:dev'] = tamperAttemptCommit.id;
  syncWorkingFilesFromCommit(state, tamperAttemptCommit);

  return {
    state,
    baseCommit,
    tamperAttemptCommit,
    ignoredAttempts,
    blockedSecretPathAttempts,
    blockedSecretContentAttempt,
    weightsStats: ingW2.stats,
    skillsHash,
    governanceBlockedReport,
    governanceAfterHumanReport,
  };
}


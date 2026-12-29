import {
  base64ToBytes,
  blake3Hex,
  blake3KeyedHex,
  bytesToBase64,
  canonicalProvenanceMessage,
  computeManifestHash,
  computeTreeHash,
  deriveKeyFingerprint,
  estimateZstdCompressedSize,
  fastCdcSlice,
  generateSigningKeyHex,
  shortHash,
  textToBytes,
} from './crypto';
import type {
  AuditEntry,
  ChunkDiffStats,
  ConflictObject,
  DagCommit,
  FileManifest,
  ProvenancePayload,
  StoredChunk,
  VerificationStatus,
  VraiRepoState,
  WorkingFile,
} from './types';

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
  return file.mode === 'binary' ? base64ToBytes(file.content) : textToBytes(file.content);
}

/**
 * Ingests bytes into the sharded BLAKE3 CAS using FastCDC variable-size chunking.
 * Returns the FileManifest plus accurate deduplication stats against previously stored chunks.
 */
export function ingestBytes(
  state: VraiRepoState,
  path: string,
  bytes: Uint8Array,
  mode: 'text' | 'binary',
  timestamp = nowIso(),
  priorManifest?: FileManifest
): { manifest: FileManifest; stats: ChunkDiffStats } {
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
  };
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
): { state: VraiRepoState; commit: DagCommit; changedPaths: string[]; stats: ChunkDiffStats[] } {
  const state = cloneState(prevState);
  const current = state.commits[state.headCommitId];
  const nextTree: Record<string, string> = {};
  const changedPaths: string[] = [];
  const statsList: ChunkDiffStats[] = [];
  const ts = nowIso();

  for (const [path, file] of Object.entries(state.workingFiles)) {
    const priorHash = current.tree[path];
    const priorManifest = priorHash ? state.manifests[priorHash] : undefined;
    const bytes = workingFileToBytes(file);
    const fullHash = blake3Hex(bytes);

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
    author: opts?.actor ?? 'dev@linux',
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
      opts?.actor ?? 'dev@linux',
      changedPaths.length > 0
        ? `Auto-snapshotted ${changedPaths.join(', ')} -> @ ${shortHash(nextCommit.id)}`
        : `Snapshot unchanged (${shortHash(nextCommit.id)})`,
      'ok',
      nextCommit.id,
      ts
    )
  );

  return { state, commit: nextCommit, changedPaths, stats: statsList };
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
  if (ref === '@') return state.commits[state.headCommitId];
  if (state.bookmarks[ref]) return state.commits[state.bookmarks[ref]];
  if (state.workspaces?.[ref]) return state.commits[state.workspaces[ref]];
  if (state.workspaces?.[`ws:${ref}`]) return state.commits[state.workspaces[`ws:${ref}`]];
  if (state.commits[ref]) return state.commits[ref];
  const matches = Object.values(state.commits).filter(
    (c) => c.id.startsWith(ref) || c.changeId.startsWith(ref) || c.label === ref
  );
  return matches.length === 1 ? matches[0] : undefined;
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

/**
 * Verification-gated channel promotion (Zero Trust DAG model):
 * - 'incoming': accepts any DAG node (untrusted scratch/agent proposals)
 * - 'verified': REQUIRES valid provenance MAC, verification === 'passed', and 0 unresolved conflicts
 * - 'main':     REQUIRES valid provenance MAC, verification === 'passed', and 0 unresolved conflicts
 */
export function promoteChannel(
  prevState: VraiRepoState,
  channel: 'incoming' | 'verified' | 'main',
  ref = '@'
): { state: VraiRepoState; commit?: DagCommit; error?: string } {
  const state = cloneState(prevState);
  const target = findCommit(state, ref);
  if (!target) {
    return { state: prevState, error: `commit or pointer not found: ${ref}` };
  }

  if (channel === 'verified' || channel === 'main') {
    const sig = verifyCommitProvenance(state, target);
    const hasConflict = target.conflicts.some((c) => !c.resolved);
    if (!sig.valid) {
      return {
        state: prevState,
        error: `BLOCKED: ${shortHash(target.id, 10)} has an invalid provenance signature (tampered payload)`,
      };
    }
    if (hasConflict) {
      return {
        state: prevState,
        error: `BLOCKED: ${shortHash(target.id, 10)} contains unresolved conflict tree objects`,
      };
    }
    if (target.provenance.verification !== 'passed') {
      return {
        state: prevState,
        error: `BLOCKED: channel "${channel}" requires verification=passed (found "${target.provenance.verification}")`,
      };
    }
  }

  state.bookmarks[channel] = target.id;
  state.auditLog.unshift(
    makeAudit(
      'promote',
      'policy-gate',
      `Promoted channel "${channel}" -> ${shortHash(target.id, 10)} [${target.provenance.verification.toUpperCase()}]`,
      'ok',
      target.id
    )
  );
  return { state, commit: target };
}

export interface TrainingDemoResult {
  state: VraiRepoState;
  baseCommit: DagCommit;
  wsLrCommit: DagCommit;
  wsFp8Commit: DagCommit;
  blockedReason: string;
  weightsStats: ChunkDiffStats;
}

/**
 * Builds a complete branchless ML training-files project demonstrating:
 * 1. Empty repo bootstrap (0 branches)
 * 2. FastCDC + BLAKE3 ingestion of training scripts + 96 KB weights binary
 * 3. Two concurrent per-agent workspaces (ws:lr-tuner, ws:fp8-quant) sharing chunks with zero branches
 * 4. Zero Trust promotion gate blocking an unverified candidate on `incoming`
 * 5. Promoting the verified signed run cleanly through `verified` -> `main`
 */
export function runBranchlessTrainingDemo(): TrainingDemoResult {
  const state = createEmptyRepo('training-lab');
  const tBase = nowIso(-1000 * 60 * 12);
  const tLr = nowIso(-1000 * 60 * 7);
  const tFp8 = nowIso(-1000 * 60 * 3);

  const trainConfig = `model: mini-transformer-v1
epochs: 12
batch_size: 64
learning_rate: 3e-4
precision: fp16
dataset_manifest: training/dataset_manifest.json
`;
  const datasetManifest = JSON.stringify(
    {
      name: 'vrai-eval-corpus-v1',
      shards: 4,
      samples: 48200,
      license: 'Apache-2.0',
    },
    null,
    2
  );
  const trainPy = `"""Minimal training loop for Vrai branchless DAG verification."""
import json, pathlib

def run_epoch(cfg: dict, epoch: int) -> dict:
    loss = round(1.8 / (epoch + 1.2), 4)
    return {"epoch": epoch, "lr": cfg["lr"], "loss": loss, "ok": loss < 0.9}

if __name__ == "__main__":
    manifest = json.loads(pathlib.Path("training/dataset_manifest.json").read_text())
    print(f"training on {manifest['samples']} samples")
`;

  const baseWeights = generateSyntheticBinary(96 * 1024, 'training-weights-base-v1');

  const rootCommit = state.commits[state.headCommitId];
  const baseTree: Record<string, string> = {};

  const files: Array<{ path: string; bytes: Uint8Array; mode: 'text' | 'binary' }> = [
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
    message: 'training: seed base config, manifest, script, and 96 KB weights',
    anonymous: false,
    agentId: 'human:dev',
    promptHash: blake3Hex('bootstrap branchless ML training project').slice(0, 16),
    toolTrace: ['vrai.ingest(training/*)', 'pytest(smoke)'],
    verification: 'passed',
    compilerOutput: 'eval harness: baseline loss 0.78 (passed)',
    timestamp: tBase,
  });

  state.bookmarks['incoming'] = baseCommit.id;
  state.bookmarks['verified'] = baseCommit.id;
  state.bookmarks['main'] = baseCommit.id;

  // Agent 1 workspace (unverified experiment): tweaks learning_rate only
  const lrConfig = trainConfig.replace('learning_rate: 3e-4', 'learning_rate: 1.5e-3 # aggressive lr');
  const treeLr = { ...baseTree };
  const ingLr = ingestBytes(state, 'training/config.yaml', textToBytes(lrConfig), 'text', tLr);
  treeLr['training/config.yaml'] = ingLr.manifest.manifestHash;

  const wsLrCommit = createAndStoreCommit(state, {
    parents: [baseCommit.id],
    tree: treeLr,
    author: 'agent:lr-tuner',
    message: 'exp(lr): test aggressive 1.5e-3 schedule (unverified)',
    anonymous: true,
    agentId: 'agent:lr-tuner',
    promptHash: blake3Hex('explore faster learning rate warmup').slice(0, 16),
    toolTrace: ['fs.patch(training/config.yaml)'],
    verification: 'unverified',
    compilerOutput: 'eval pending: loss diverged on step 120',
    timestamp: tLr,
  });
  state.workspaces['ws:lr-tuner'] = wsLrCommit.id;
  state.bookmarks['incoming'] = wsLrCommit.id;

  // Attempt Zero Trust promotion on unverified node -> expected block!
  const blocked = promoteChannel(state, 'verified', wsLrCommit.id);
  const blockedReason = blocked.error ?? 'blocked by policy gate';

  // Agent 2 workspace (verified signed run): fp8 config + 18-byte weights patch (high FastCDC chunk reuse!)
  const fp8Config = trainConfig.replace('precision: fp16', 'precision: fp8');
  const patchedWeights = mutateBinaryBytes(baseWeights, Math.floor(baseWeights.length * 0.55));
  const treeFp8 = { ...baseTree };
  const ingFp8Cfg = ingestBytes(state, 'training/config.yaml', textToBytes(fp8Config), 'text', tFp8);
  const priorWeightsManifest = state.manifests[baseTree['training/weights.bin']];
  const ingFp8W = ingestBytes(
    state,
    'training/weights.bin',
    patchedWeights,
    'binary',
    tFp8,
    priorWeightsManifest
  );
  treeFp8['training/config.yaml'] = ingFp8Cfg.manifest.manifestHash;
  treeFp8['training/weights.bin'] = ingFp8W.manifest.manifestHash;
  state.lastChunkDiff = ingFp8W.stats;

  const wsFp8Commit = createAndStoreCommit(state, {
    parents: [baseCommit.id],
    tree: treeFp8,
    author: 'agent:fp8-quant',
    message: 'train(fp8): quantize checkpoint and pass eval gate',
    anonymous: false,
    agentId: 'agent:fp8-quant',
    promptHash: blake3Hex('apply fp8 quantization and re-run eval suite').slice(0, 16),
    toolTrace: ['fs.patch(training/config.yaml)', 'weights.patch(training/weights.bin)', 'eval.suite'],
    verification: 'passed',
    compilerOutput: 'eval harness: accuracy 94.2%, latency -31% (passed)',
    timestamp: tFp8,
  });
  state.workspaces['ws:fp8-quant'] = wsFp8Commit.id;

  // Promote verified commit cleanly through gated channels: incoming -> verified -> main
  state.bookmarks['incoming'] = wsFp8Commit.id;
  state.bookmarks['verified'] = wsFp8Commit.id;
  state.bookmarks['main'] = wsFp8Commit.id;
  state.workspaces['ws:dev'] = wsFp8Commit.id;
  state.headCommitId = wsFp8Commit.id;
  syncWorkingFilesFromCommit(state, wsFp8Commit);

  state.auditLog.unshift(
    makeAudit(
      'promote',
      'policy-gate',
      `Promoted ws:fp8-quant (${shortHash(wsFp8Commit.id, 10)}) -> verified -> main (${ingFp8W.stats.dedupPercent}% chunk reuse)`,
      'ok',
      wsFp8Commit.id,
      tFp8
    ),
    makeAudit(
      'verify',
      'policy-gate',
      `Blocked promotion of ws:lr-tuner (${shortHash(wsLrCommit.id, 10)}): unverified`,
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
    blockedReason,
    weightsStats: ingFp8W.stats,
  };
}

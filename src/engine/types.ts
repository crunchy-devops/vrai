export type VerificationStatus = 'passed' | 'failed' | 'unverified';

export interface StoredChunk {
  /** 64-char hex BLAKE3 digest */
  hash: string;
  /** First 2 chars used as sharded bucket directory */
  shard: string;
  /** Raw uncompressed byte length */
  rawSize: number;
  /** Zstd-equivalent compressed byte length */
  compressedSize: number;
  /** Base64-encoded raw bytes (for integrity audit & reconstruction) */
  dataB64: string;
  /** Number of manifests referencing this chunk */
  refCount: number;
  /** ISO timestamp when first ingested into CAS */
  createdAt: string;
}

export interface ChunkRef {
  hash: string;
  offset: number;
  length: number;
}

export interface FileManifest {
  /** BLAKE3 digest over serialized chunk list + file mode */
  manifestHash: string;
  path: string;
  totalSize: number;
  mode: 'text' | 'binary';
  /** Original file content hash (BLAKE3 over full bytes) */
  contentHash: string;
  chunks: ChunkRef[];
  createdAt: string;
}

export interface ProvenancePayload {
  agentId: string;
  promptHash: string;
  toolTrace: string[];
  verification: VerificationStatus;
  compilerOutput: string;
  timestamp: string;
  /** 64-char hex BLAKE3-Keyed MAC over canonical envelope */
  signature: string;
  /** Key fingerprint (first 16 hex chars of BLAKE3(signingKey)) */
  keyFingerprint: string;
  /** Deliberately flipped flag when running tamper tests */
  tampered?: boolean;
}

export interface ConflictObject {
  path: string;
  baseContent: string;
  oursLabel: string;
  oursContent: string;
  theirsLabel: string;
  theirsContent: string;
  resolved: boolean;
}

export interface DagCommit {
  /** 64-char hex BLAKE3 commit digest */
  id: string;
  /** Stable short Jujutsu-style change ID (12 hex chars) */
  changeId: string;
  /** Parent commit IDs (0 for root, 1 normal, 2+ merge) */
  parents: string[];
  /** BLAKE3 digest of sorted path->manifestHash tree */
  treeHash: string;
  /** Branch or agent bookmark label if any */
  label?: string;
  author: string;
  message: string;
  /** True when commit is an auto-snapshotted anonymous working copy */
  anonymous: boolean;
  /** Map of relative path -> FileManifest.manifestHash */
  tree: Record<string, string>;
  /** First-class resolvable conflict tree objects */
  conflicts: ConflictObject[];
  /** Mandatory Zero Trust cryptographic provenance */
  provenance: ProvenancePayload;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  action:
    | 'init'
    | 'snapshot'
    | 'commit'
    | 'branch'
    | 'conflict'
    | 'resolve'
    | 'ingest'
    | 'verify'
    | 'tamper'
    | 'checkout'
    | 'bookmark'
    | 'promote'
    | 'fsck';
  actor: string;
  commitId?: string;
  detail: string;
  status: 'ok' | 'warn' | 'error';
}

export interface WorkingFile {
  path: string;
  mode: 'text' | 'binary';
  content: string; // UTF-8 text or base64 payload when binary
  size: number;
  updatedAt: string;
}

export interface ChunkDiffStats {
  path: string;
  totalChunks: number;
  reusedChunks: number;
  newChunks: number;
  totalBytes: number;
  reusedBytes: number;
  newBytes: number;
  dedupPercent: number;
}

export interface VraiRepoState {
  version: string;
  initialized: boolean;
  repoName: string;
  cwd: string;
  /** 64-char hex (32-byte) local repo signing key for keyed BLAKE3 provenance MAC */
  signingKeyHex: string;
  keyFingerprint: string;
  /** Current working-copy commit ID (equivalent to @ in Jujutsu) */
  headCommitId: string;
  /** Bookmarks & verification-gated channel pointers (name -> commit ID) */
  bookmarks: Record<string, string>;
  /** Per-agent lightweight workspace pointers (ws:name -> commit ID) */
  workspaces: Record<string, string>;
  /** Sharded content-addressable chunk store */
  chunks: Record<string, StoredChunk>;
  /** File manifest store keyed by manifestHash */
  manifests: Record<string, FileManifest>;
  /** Commit DAG keyed by commit ID */
  commits: Record<string, DagCommit>;
  /** Current working tree files */
  workingFiles: Record<string, WorkingFile>;
  /** Append-only audit log */
  auditLog: AuditEntry[];
  /** Recent chunk diff measurement for display */
  lastChunkDiff?: ChunkDiffStats;
}

export type ConsoleLineTone =
  | 'plain'
  | 'prompt'
  | 'green'
  | 'amber'
  | 'red'
  | 'blue'
  | 'muted'
  | 'bold';

export interface ConsoleSegment {
  text: string;
  tone?: ConsoleLineTone;
}

export interface ConsoleLine {
  id: string;
  segments: ConsoleSegment[];
  timestamp?: string;
}

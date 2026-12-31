import { blake3 } from '@noble/hashes/blake3.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import type { ChunkRef, ProvenancePayload } from './types';

/** FastCDC parameters tuned so source and 64–512 KB binaries exhibit realistic rolling boundaries */
export interface FastCdcConfig {
  minSize: number;
  avgSize: number;
  maxSize: number;
}

export const DEFAULT_FASTCDC_CONFIG: FastCdcConfig = {
  minSize: 1024,
  avgSize: 4096,
  maxSize: 16384,
};

/**
 * Deterministic 256-entry Gear hash table matching the FastCDC rolling hash design.
 * Seeded with BLAKE3 XOF so every run on every platform yields identical chunk boundaries.
 */
const GEAR_TABLE: Uint32Array = (() => {
  const raw = blake3(utf8ToBytes('vrai::fastcdc::gear-table::v1'), { dkLen: 256 * 4 });
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    table[i] = view.getUint32(i * 4, true);
  }
  return table;
})();

/** Small / large Gear masks for FastCDC normalized chunking */
const MASK_S = 0x0000d903; // stricter mask before avgSize
const MASK_L = 0x00001903; // relaxed mask after avgSize

export function blake3Hex(data: Uint8Array | string): string {
  const bytes = typeof data === 'string' ? utf8ToBytes(data) : data;
  return bytesToHex(blake3(bytes));
}

export function blake3KeyedHex(data: Uint8Array | string, keyHex: string): string {
  const bytes = typeof data === 'string' ? utf8ToBytes(data) : data;
  const key = hexToBytes(keyHex);
  return bytesToHex(blake3(bytes, { key }));
}

export function deriveKeyFingerprint(keyHex: string): string {
  return blake3Hex(hexToBytes(keyHex)).slice(0, 16);
}

export function generateSigningKeyHex(): string {
  const buf = new Uint8Array(32);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < 32; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  return bytesToHex(buf);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function textToBytes(text: string): Uint8Array {
  return utf8ToBytes(text);
}

export function bytesToText(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

/**
 * FastCDC normalized variable-size chunking.
 * Returns exact byte ranges whose rolling Gear hash hits the normalized boundary mask.
 */
export function fastCdcSlice(
  data: Uint8Array,
  cfg: FastCdcConfig = DEFAULT_FASTCDC_CONFIG
): Array<{ offset: number; length: number; bytes: Uint8Array; hash: string }> {
  const total = data.length;
  if (total === 0) {
    const empty = new Uint8Array(0);
    return [{ offset: 0, length: 0, bytes: empty, hash: blake3Hex(empty) }];
  }

  const results: Array<{ offset: number; length: number; bytes: Uint8Array; hash: string }> = [];
  let cursor = 0;

  while (cursor < total) {
    const remaining = total - cursor;
    if (remaining <= cfg.minSize) {
      const slice = data.subarray(cursor, total);
      results.push({ offset: cursor, length: slice.length, bytes: slice, hash: blake3Hex(slice) });
      break;
    }

    const maxBound = Math.min(cursor + cfg.maxSize, total);
    const avgBound = Math.min(cursor + cfg.avgSize, maxBound);
    let pos = cursor + cfg.minSize;
    let fp = 0;

    // Phase 1: stricter mask before avgSize
    while (pos < avgBound) {
      fp = ((fp << 1) + GEAR_TABLE[data[pos]]) >>> 0;
      if ((fp & MASK_S) === 0) {
        pos += 1;
        break;
      }
      pos += 1;
    }

    // Phase 2: relaxed mask between avgSize and maxSize if no cut found
    if (pos === avgBound && pos < maxBound) {
      while (pos < maxBound) {
        fp = ((fp << 1) + GEAR_TABLE[data[pos]]) >>> 0;
        if ((fp & MASK_L) === 0) {
          pos += 1;
          break;
        }
        pos += 1;
      }
    }

    const slice = data.subarray(cursor, pos);
    results.push({ offset: cursor, length: slice.length, bytes: slice, hash: blake3Hex(slice) });
    cursor = pos;
  }

  return results;
}

/**
 * Computes a realistic zstd-equivalent compressed byte estimate using
 * LZ77 sliding-window repetition ratio + Shannon entropy.
 * Fast, synchronous, and closely mirrors Zstandard level 3 ratios on text and binaries.
 */
export function estimateZstdCompressedSize(bytes: Uint8Array): number {
  const n = bytes.length;
  if (n <= 16) return n;

  // Byte frequency histogram for Shannon entropy
  const freq = new Uint32Array(256);
  for (let i = 0; i < n; i++) freq[bytes[i]]++;
  let entropy = 0;
  for (let i = 0; i < 256; i++) {
    if (freq[i] > 0) {
      const p = freq[i] / n;
      entropy -= p * Math.log2(p);
    }
  }

  // Count repeated 4-byte patterns (LZ match indicator)
  const seen = new Set<number>();
  let hits = 0;
  const samples = Math.min(n - 4, 2048);
  const step = Math.max(1, Math.floor((n - 4) / samples));
  let totalSamples = 0;
  for (let i = 0; i < n - 4; i += step) {
    const k =
      ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
    if (seen.has(k)) hits++;
    else seen.add(k);
    totalSamples++;
  }
  const matchRatio = totalSamples > 0 ? hits / totalSamples : 0;

  // Blend entropy ceiling with LZ repeat gain + small zstd frame header (9 bytes)
  const entropyBytes = (entropy / 8) * n;
  const lzFactor = 1 - matchRatio * 0.62;
  const est = Math.round(Math.min(n, Math.max(12, entropyBytes * lzFactor) + 9));
  return Math.min(n, est);
}

/** Computes canonical BLAKE3 hash for a file manifest */
export function computeManifestHash(path: string, mode: 'text' | 'binary' | 'dir', chunks: ChunkRef[]): string {
  const payload = JSON.stringify({
    v: 1,
    path,
    mode,
    chunks: chunks.map((c) => `${c.hash}:${c.offset}:${c.length}`),
  });
  return blake3Hex(payload);
}

/** Computes canonical BLAKE3 digest for a sorted tree map */
export function computeTreeHash(tree: Record<string, string>): string {
  const entries = Object.keys(tree)
    .sort()
    .map((k) => `${k}=${tree[k]}`)
    .join('\n');
  return blake3Hex(`tree\n${entries}`);
}

/** Canonical signing string binding commit identity, tree hash, author, message, and provenance */
export function canonicalProvenanceMessage(params: {
  changeId: string;
  parents: string[];
  treeHash: string;
  author: string;
  message: string;
  provenance: Omit<ProvenancePayload, 'signature' | 'keyFingerprint' | 'tampered' | 'attestations'>;
}): string {
  return [
    'vrai::provenance::v1',
    `change=${params.changeId}`,
    `parents=${params.parents.slice().sort().join(',')}`,
    `tree=${params.treeHash}`,
    `author=${params.author}`,
    `message=${params.message}`,
    `agent=${params.provenance.agentId}`,
    `prompt=${params.provenance.promptHash}`,
    `tools=${params.provenance.toolTrace.join('|')}`,
    `verify=${params.provenance.verification}`,
    `compiler=${params.provenance.compilerOutput}`,
    `ts=${params.provenance.timestamp}`,
  ].join('\n');
}

export function shortHash(hash: string, len = 12): string {
  return hash.slice(0, len);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Derives 4 independent 32-byte signing keys (one per attestation role) using
 * BLAKE3 KDF mode so compiler, SonarQube, RAG reviewer, and human signers hold
 * cryptographically separated identities (Option B separation of duties).
 */
export function deriveRoleKeys(masterKeyHex: string): Record<'compiler' | 'sonarqube' | 'rag-review' | 'human', string> {
  const master = hexToBytes(masterKeyHex);
  const derive = (role: string) =>
    bytesToHex(blake3(master, { context: utf8ToBytes(`vrai::attestation-role::${role}::v1`) }));
  return {
    compiler: derive('compiler'),
    sonarqube: derive('sonarqube'),
    'rag-review': derive('rag-review'),
    human: derive('human'),
  };
}

/** Canonical signing string for an independent attestation bound to a commit treeHash */
export function canonicalAttestationMessage(params: {
  treeHash: string;
  kind: string;
  signerId: string;
  status: string;
  summary: string;
  reportHash?: string;
  guidelinesTreeHash?: string;
  ruleRefs?: string[];
  metrics?: Record<string, string | number>;
  timestamp: string;
}): string {
  const sortedMetrics = params.metrics
    ? Object.keys(params.metrics)
        .sort()
        .map((k) => `${k}=${params.metrics?.[k]}`)
        .join(',')
    : '';
  return [
    'vrai::attestation::v1',
    `tree=${params.treeHash}`,
    `kind=${params.kind}`,
    `signer=${params.signerId}`,
    `status=${params.status}`,
    `summary=${params.summary}`,
    `report=${params.reportHash ?? ''}`,
    `guidelines=${params.guidelinesTreeHash ?? ''}`,
    `rules=${(params.ruleRefs ?? []).join(',')}`,
    `metrics=${sortedMetrics}`,
    `ts=${params.timestamp}`,
  ].join('\n');
}


import React, { useMemo, useRef, useState } from 'react';
import { Binary, Database, Upload } from 'lucide-react';
import { base64ToBytes, bytesToBase64, formatBytes, shortHash, textToBytes } from '../engine/crypto';
import { generateSyntheticBinary, mutateBinaryBytes, snapshotWorkingCopy } from '../engine/repo';
import type { VraiRepoState } from '../engine/types';

interface ChunkStoreViewProps {
  repo: VraiRepoState;
  onRepoChange: (next: VraiRepoState) => void;
}

export const ChunkStoreView: React.FC<ChunkStoreViewProps> = ({ repo, onRepoChange }) => {
  const head = repo.commits[repo.headCommitId];
  const trackedPaths = useMemo(() => Object.keys(head?.tree ?? {}).sort(), [head]);
  const [selectedPath, setSelectedPath] = useState<string>(
    trackedPaths.includes('bin/model.bin') ? 'bin/model.bin' : trackedPaths[0] ?? ''
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activePath = trackedPaths.includes(selectedPath) ? selectedPath : trackedPaths[0] ?? '';
  const manifest = activePath && head?.tree[activePath] ? repo.manifests[head.tree[activePath]] : undefined;

  const storeStats = useMemo(() => {
    const allChunks = Object.values(repo.chunks);
    const totalRaw = allChunks.reduce((acc, c) => acc + c.rawSize, 0);
    const totalComp = allChunks.reduce((acc, c) => acc + c.compressedSize, 0);
    let logicalTotal = 0;
    for (const c of Object.values(repo.commits)) {
      for (const mh of Object.values(c.tree)) {
        logicalTotal += repo.manifests[mh]?.totalSize ?? 0;
      }
    }
    const dedupRatio = logicalTotal > 0 ? ((1 - totalComp / logicalTotal) * 100).toFixed(1) : '0.0';
    return {
      chunkCount: allChunks.length,
      totalRaw,
      totalComp,
      logicalTotal,
      dedupRatio,
    };
  }, [repo]);

  const handleGenerateBinary = () => {
    const path = 'bin/model.bin';
    const bytes = generateSyntheticBinary(128 * 1024, path);
    const draft: VraiRepoState = JSON.parse(JSON.stringify(repo));
    draft.workingFiles[path] = {
      path,
      mode: 'binary',
      content: bytesToBase64(bytes),
      size: bytes.length,
      updatedAt: new Date().toISOString(),
    };
    const snap = snapshotWorkingCopy(draft, { reason: 'generate 128 KB binary', actor: 'human:dev' });
    setSelectedPath(path);
    setStatusMessage(`Ingested ${path} (${formatBytes(bytes.length)}) into sharded BLAKE3 CAS.`);
    onRepoChange(snap.state);
  };

  const handleMutateActive = () => {
    if (!activePath || !repo.workingFiles[activePath]) return;
    const f = repo.workingFiles[activePath];
    const orig = f.mode === 'binary' ? base64ToBytes(f.content) : textToBytes(f.content);
    const nextBytes =
      f.mode === 'binary' ? mutateBinaryBytes(orig) : textToBytes(`${f.content}\n// surgical edit\n`);
    const draft: VraiRepoState = JSON.parse(JSON.stringify(repo));
    draft.workingFiles[activePath] = {
      ...f,
      content: f.mode === 'binary' ? bytesToBase64(nextBytes) : new TextDecoder().decode(nextBytes),
      size: nextBytes.length,
      updatedAt: new Date().toISOString(),
    };
    const snap = snapshotWorkingCopy(draft, { reason: `mutate ${activePath}`, actor: 'agent:chunk-test' });
    const stat = snap.stats.find((s) => s.path === activePath);
    if (stat) {
      setStatusMessage(
        `Mutated 18 bytes in ${activePath}: ${stat.reusedChunks}/${stat.totalChunks} chunks reused (${stat.dedupPercent}% deduplicated).`
      );
    }
    onRepoChange(snap.state);
  };

  const handleRealFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const maxBytes = 1024 * 1024;
    if (file.size > maxBytes) {
      setStatusMessage(`File ${file.name} exceeds 1 MB browser preview limit. Use the Rust CLI locally for huge binaries.`);
      e.target.value = '';
      return;
    }
    const buf = new Uint8Array(await file.arrayBuffer());
    const path = `uploads/${file.name.replace(/\s+/g, '_')}`;
    const draft: VraiRepoState = JSON.parse(JSON.stringify(repo));
    draft.workingFiles[path] = {
      path,
      mode: 'binary',
      content: bytesToBase64(buf),
      size: buf.length,
      updatedAt: new Date().toISOString(),
    };
    const snap = snapshotWorkingCopy(draft, { reason: `upload ${path}`, actor: 'human:dev' });
    if (snap.blockedPaths.length > 0) {
      setStatusMessage(`Security block: ${snap.blockedPaths[0].reason}`);
    } else if (snap.ignoredPaths.length > 0) {
      setStatusMessage(`Ignored: ${snap.ignoredPaths[0].reason}`);
    } else {
      setSelectedPath(path);
      const stat = snap.stats.find((s) => s.path === path);
      setStatusMessage(
        `Uploaded & chunked ${path} (${formatBytes(buf.length)}) -> ${stat?.totalChunks ?? 0} FastCDC slices.`
      );
    }
    onRepoChange(snap.state);
    e.target.value = '';
  };

  return (
    <div className="flex-1 overflow-y-auto bg-canvas">
      <div className="max-w-[1200px] mx-auto px-6 py-6 space-y-6">
        {/* Top Summary Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 pb-6 border-b border-border-hairline font-mono tabular-nums">
          <div>
            <div className="text-xs font-sans text-ink-dim">Unique BLAKE3 Chunks</div>
            <div className="text-2xl font-semibold text-ink-strong mt-1">{storeStats.chunkCount}</div>
          </div>
          <div>
            <div className="text-xs font-sans text-ink-dim">Logical Bytes (All Commits)</div>
            <div className="text-2xl font-semibold text-ink-strong mt-1">{formatBytes(storeStats.logicalTotal)}</div>
          </div>
          <div>
            <div className="text-xs font-sans text-ink-dim">Estimated zstd Disk Usage</div>
            <div className="text-2xl font-semibold text-terminal-green mt-1">{formatBytes(storeStats.totalComp)}</div>
          </div>
          <div>
            <div className="text-xs font-sans text-ink-dim">Combined CDC + zstd Savings</div>
            <div className="text-2xl font-semibold text-terminal-green mt-1">{storeStats.dedupRatio}%</div>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-ink-strong">
            <Database className="w-4 h-4 text-terminal-green" aria-hidden="true" />
            <h2 className="font-semibold">FastCDC Variable-Size Chunk Inspector</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGenerateBinary}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-surface-raised hover:bg-surface-hover text-ink border border-border-hairline rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <Binary className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Generate 128 KB Binary</span>
            </button>
            <button
              type="button"
              onClick={handleMutateActive}
              disabled={!activePath}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-surface-raised hover:bg-surface-hover text-terminal-amber border border-border-hairline rounded transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <span>Mutate 18 Bytes & Re-Chunk</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleRealFileUpload}
              className="hidden"
              aria-label="Upload local file into Vrai CAS"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-terminal-green text-accent-ink hover:bg-terminal-green-hover rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ingest Local File</span>
            </button>
          </div>
        </div>

        {statusMessage && (
          <div className="px-3.5 py-2.5 rounded bg-surface border border-border-hairline font-mono text-xs text-terminal-green">
            {statusMessage}
          </div>
        )}

        {/* Split: Tracked File Selector + Chunk Map & Table */}
        <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-6">
          <div className="bg-surface border border-border-hairline rounded p-3 self-start">
            <div className="text-xs font-semibold text-ink-muted px-2 pb-2 mb-1 border-b border-border-hairline">
              Tracked Files (@)
            </div>
            <ul className="space-y-0.5">
              {trackedPaths.map((p) => {
                const m = repo.manifests[head.tree[p]];
                const active = p === activePath;
                return (
                  <li key={p}>
                    <button
                      type="button"
                      onClick={() => setSelectedPath(p)}
                      className={`w-full px-2 py-2 rounded text-left flex items-center justify-between gap-2 text-xs font-mono transition-colors cursor-pointer ${
                        active ? 'bg-surface-raised text-terminal-green' : 'text-ink hover:bg-surface-raised/60'
                      }`}
                    >
                      <span className="truncate">{p}</span>
                      <span className="text-[11px] text-ink-dim tabular-nums shrink-0">
                        {m?.chunks.length ?? 0}ch
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="space-y-5 min-w-0">
            {manifest ? (
              <>
                {/* Visual Variable-Width Chunk Map */}
                <div className="p-4 bg-surface border border-border-hairline rounded space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-ink-strong">{manifest.path}</span>
                    <span className="font-mono text-ink-muted tabular-nums">
                      {formatBytes(manifest.totalSize)} · {manifest.chunks.length} variable chunks · BLAKE3{' '}
                      {shortHash(manifest.contentHash, 14)}
                    </span>
                  </div>
                  <div
                    className="flex w-full h-10 rounded overflow-hidden border border-border-hairline bg-canvas"
                    role="img"
                    aria-label="FastCDC chunk boundary distribution"
                  >
                    {manifest.chunks.map((ref, idx) => {
                      const ch = repo.chunks[ref.hash];
                      const reused = (ch?.refCount ?? 1) > 1;
                      const pct = manifest.totalSize > 0 ? Math.max(1.5, (ref.length / manifest.totalSize) * 100) : 100;
                      return (
                        <div
                          key={`${ref.hash}-${idx}`}
                          style={{ width: `${pct}%` }}
                          title={`Chunk #${idx} | offset ${ref.offset} | ${formatBytes(ref.length)} | refs: ${ch?.refCount ?? 1} | ${shortHash(ref.hash, 12)}`}
                          className={`h-full border-r border-canvas transition-opacity hover:opacity-80 ${
                            reused ? 'bg-terminal-green/75' : 'bg-terminal-blue/70'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-5 text-[11px] text-ink-muted">
                    <span>
                      <span className="inline-block w-2.5 h-2.5 bg-terminal-green/75 mr-1.5 align-middle" />
                      Reused across commits / files (refCount &gt; 1)
                    </span>
                    <span>
                      <span className="inline-block w-2.5 h-2.5 bg-terminal-blue/70 mr-1.5 align-middle" />
                      Unique single-reference chunk
                    </span>
                  </div>
                </div>

                {/* Dense Monospace Chunk Table */}
                <div className="overflow-x-auto bg-surface border border-border-hairline rounded">
                  <table className="w-full text-left font-mono text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-border-hairline text-ink-dim">
                        <th className="py-2.5 px-3 font-medium">Idx</th>
                        <th className="py-2.5 px-3 font-medium text-right">Offset</th>
                        <th className="py-2.5 px-3 font-medium text-right">Raw</th>
                        <th className="py-2.5 px-3 font-medium text-right">zstd-est</th>
                        <th className="py-2.5 px-3 font-medium text-right">Refs</th>
                        <th className="py-2.5 px-3 font-medium">Shard / BLAKE3 Object Path</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {manifest.chunks.map((ref, idx) => {
                        const ch = repo.chunks[ref.hash];
                        const reused = (ch?.refCount ?? 1) > 1;
                        return (
                          <tr key={`${ref.hash}-${idx}`} className="hover:bg-surface-raised">
                            <td className="py-2 px-3 text-ink-dim">{idx}</td>
                            <td className="py-2 px-3 text-right text-ink">{ref.offset}</td>
                            <td className="py-2 px-3 text-right text-ink">{formatBytes(ref.length)}</td>
                            <td className="py-2 px-3 text-right text-ink-muted">
                              {formatBytes(ch?.compressedSize ?? ref.length)}
                            </td>
                            <td className={`py-2 px-3 text-right ${reused ? 'text-terminal-green' : 'text-ink-muted'}`}>
                              {ch?.refCount ?? 1}
                            </td>
                            <td className="py-2 px-3 text-terminal-blue truncate max-w-[360px]">
                              .vrai/objects/{ch?.shard ?? ref.hash.slice(0, 2)}/{ref.hash.slice(0, 32)}….zst
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="p-8 bg-surface border border-border-hairline rounded text-xs text-ink-muted">
                Select or ingest a file to inspect FastCDC chunk boundaries.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

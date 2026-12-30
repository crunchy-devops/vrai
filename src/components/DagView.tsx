import React, { useMemo, useState } from 'react';
import { ArrowRight, GitBranch, ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatBytes, shortHash } from '../engine/crypto';
import {
  attachAttestation,
  checkoutCommit,
  evaluatePolicyGate,
  resolveConflict,
  runRagUmlReview,
  runSonarDockerScan,
  tamperCommit,
  verifyAttestation,
  verifyCommitProvenance,
} from '../engine/repo';
import type { AttestationKind, DagCommit, VraiRepoState } from '../engine/types';

interface DagViewProps {
  repo: VraiRepoState;
  onRepoChange: (next: VraiRepoState, message?: string) => void;
}

interface PositionedNode {
  commit: DagCommit;
  x: number;
  y: number;
  lane: number;
}

export const DagView: React.FC<DagViewProps> = ({ repo, onRepoChange }) => {
  const [selectedId, setSelectedId] = useState<string>(repo.headCommitId);
  const [notice, setNotice] = useState<string | null>(null);

  const commits = useMemo(
    () =>
      Object.values(repo.commits).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [repo.commits]
  );

  // Assign deterministic vertical DAG coordinates and branch lanes
  const { nodes, edges, height, width } = useMemo(() => {
    const laneByBookmark: Record<string, number> = {};
    const nodeMap = new Map<string, PositionedNode>();
    let maxLane = 0;

    commits.forEach((c, idx) => {
      let lane = 0;
      if (c.label && c.label.includes('agent/alpha')) lane = 0;
      else if (c.label && c.label.includes('agent/beta')) lane = 1;
      else if (c.label && laneByBookmark[c.label] !== undefined) lane = laneByBookmark[c.label];
      else if (c.parents.length === 1 && nodeMap.size > 0) {
        const siblingCount = commits.filter((o) => o.parents[0] === c.parents[0]).length;
        if (siblingCount > 1 && idx % 2 === 1) lane = 1;
      }
      if (c.label) laneByBookmark[c.label] = lane;
      if (lane > maxLane) maxLane = lane;
      nodeMap.set(c.id, {
        commit: c,
        x: 56 + lane * 44,
        y: 44 + idx * 78,
        lane,
      });
    });

    const edgeList: Array<{ from: PositionedNode; to: PositionedNode; isMerge: boolean }> = [];
    for (const node of nodeMap.values()) {
      node.commit.parents.forEach((pid, pIdx) => {
        const parent = nodeMap.get(pid);
        if (parent) {
          edgeList.push({ from: node, to: parent, isMerge: pIdx > 0 || node.commit.parents.length > 1 });
        }
      });
    }

    return {
      nodes: Array.from(nodeMap.values()),
      edges: edgeList,
      width: Math.max(460, 140 + (maxLane + 1) * 44 + 300),
      height: Math.max(320, commits.length * 78 + 40),
    };
  }, [commits]);

  const selected = repo.commits[selectedId] ?? repo.commits[repo.headCommitId];
  const sigCheck = selected ? verifyCommitProvenance(repo, selected) : null;
  const unresolved = selected?.conflicts.filter((c) => !c.resolved) ?? [];

  const handleCheckout = () => {
    if (!selected) return;
    const res = checkoutCommit(repo, selected.id);
    if (!res.error) {
      setNotice(`Moved working copy @ to ${shortHash(selected.id, 10)}`);
      onRepoChange(res.state);
    }
  };

  const handleTamper = () => {
    if (!selected) return;
    const res = tamperCommit(repo, selected.id);
    if (!res.error) {
      setNotice(`Tampered ${shortHash(selected.id, 10)} — Zero Trust gate now blocks verification.`);
      onRepoChange(res.state);
    }
  };

  const handleResolve = (path: string, strategy: 'ours' | 'theirs' | 'combined') => {
    if (!selected) return;
    const res = resolveConflict(repo, selected.id, path, strategy);
    if (!res.error && res.commit) {
      setSelectedId(res.commit.id);
      setNotice(`Resolved ${path} (${strategy}) -> ${shortHash(res.commit.id, 10)}`);
      onRepoChange(res.state);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] flex-1 min-h-0">
      {/* Interactive SVG Commit Graph */}
      <section className="flex flex-col min-h-[420px] lg:min-h-0 border-b lg:border-b-0 lg:border-r border-border-hairline bg-canvas overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 bg-surface border-b border-border-hairline shrink-0">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <GitBranch className="w-3.5 h-3.5 text-terminal-green" aria-hidden="true" />
            <span className="font-semibold text-ink">Lock-Free Commit DAG</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{commits.length} nodes</span>
          </div>
          {notice && <span className="text-xs text-terminal-green font-mono truncate max-w-[300px]">{notice}</span>}
        </div>

        <div className="flex-1 overflow-auto p-2">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            style={{ width: '100%', minWidth: '520px', height: `${height}px` }}
            role="img"
            aria-label="Commit Directed Acyclic Graph"
          >
            {/* Parent-child edges */}
            {edges.map((e, i) => {
              const midY = (e.from.y + e.to.y) / 2;
              const path =
                e.from.x === e.to.x
                  ? `M ${e.from.x} ${e.from.y} L ${e.to.x} ${e.to.y}`
                  : `M ${e.from.x} ${e.from.y} C ${e.from.x} ${midY}, ${e.to.x} ${midY}, ${e.to.x} ${e.to.y}`;
              return (
                <path
                  key={i}
                  d={path}
                  fill="none"
                  stroke={e.isMerge ? 'var(--v-blue)' : 'var(--v-border-strong)'}
                  strokeWidth={e.isMerge ? 1.8 : 1.5}
                />
              );
            })}

            {/* Clickable DAG nodes */}
            {nodes.map(({ commit, x, y }) => {
              const isHead = commit.id === repo.headCommitId;
              const isSelected = commit.id === selected?.id;
              const hasConflict = commit.conflicts.some((cf) => !cf.resolved);
              const sig = verifyCommitProvenance(repo, commit);
              const nodeColor =
                hasConflict || !sig.valid
                  ? 'var(--v-red)'
                  : isHead
                    ? 'var(--v-accent)'
                    : commit.anonymous
                      ? 'var(--v-amber)'
                      : 'var(--v-blue)';
              const textX = Math.max(120, x + 36);
              const bookmarks = Object.entries(repo.bookmarks)
                .filter(([, cid]) => cid === commit.id)
                .map(([name]) => name);
              const workspaces = Object.entries(repo.workspaces ?? {})
                .filter(([name, cid]) => cid === commit.id && name !== 'ws:dev')
                .map(([name]) => name);
              const ptrLabels = [...bookmarks, ...workspaces];

              return (
                <g
                  key={commit.id}
                  onClick={() => {
                    setSelectedId(commit.id);
                    setNotice(null);
                  }}
                  className="cursor-pointer"
                >
                  {/* Selection row band */}
                  <rect
                    x={10}
                    y={y - 26}
                    width={width - 20}
                    height={52}
                    rx={6}
                    fill={isSelected ? 'var(--v-surface-raised)' : 'transparent'}
                    stroke={isSelected ? 'var(--v-border-strong)' : 'transparent'}
                    strokeWidth={1}
                  />
                  {/* Node circle */}
                  <circle cx={x} cy={y} r={isHead ? 8 : 6} fill="var(--v-canvas)" stroke={nodeColor} strokeWidth={2.2} />
                  {isHead && <circle cx={x} cy={y} r={3} fill={nodeColor} />}

                  {/* Metadata line */}
                  <text
                    x={textX}
                    y={y - 6}
                    className="font-mono text-[11px]"
                    fill="var(--v-ink-muted)"
                  >
                    <tspan fill="var(--v-blue)">{commit.changeId.slice(0, 8)}</tspan>
                    <tspan dx="10">{shortHash(commit.id, 10)}</tspan>
                    <tspan
                      dx="10"
                      fill={
                        !sig.valid || hasConflict
                          ? 'var(--v-red)'
                          : commit.provenance.verification === 'passed'
                            ? 'var(--v-accent)'
                            : 'var(--v-amber)'
                      }
                    >
                      {!sig.valid ? 'BAD-SIG' : hasConflict ? 'CONFLICT' : commit.provenance.verification.toUpperCase()}
                    </tspan>
                    {ptrLabels.length > 0 && (
                      <tspan dx="10" fill="var(--v-accent)">
                        ({ptrLabels.join(', ')})
                      </tspan>
                    )}
                    {isHead && (
                      <tspan dx="10" fill="var(--v-ink-strong)">
                        @
                      </tspan>
                    )}
                  </text>

                  {/* Message line */}
                  <text
                    x={textX}
                    y={y + 13}
                    className="font-sans text-[12.5px]"
                    fill={commit.anonymous ? 'var(--v-ink-muted)' : 'var(--v-ink)'}
                  >
                    {commit.message.length > 54 ? `${commit.message.slice(0, 54)}…` : commit.message}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* Selected Commit & Provenance Inspector */}
      <aside className="bg-surface overflow-y-auto p-5 space-y-5">
        {selected && sigCheck ? (
          <>
            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-ink-muted mb-1.5">
                <span className="font-mono text-terminal-blue">change {selected.changeId}</span>
                <span className="font-mono">{selected.anonymous ? 'anonymous @' : 'signed commit'}</span>
              </div>
              <h2 className="text-base font-semibold text-ink-strong leading-snug">{selected.message}</h2>
              <div className="mt-2 flex items-center gap-2 text-xs text-ink-muted">
                <span>{selected.provenance.agentId}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{selected.createdAt.slice(11, 19)} UTC</span>
              </div>
            </div>

            {/* Cryptographic Verification Gate */}
            <div className="p-3.5 rounded bg-canvas border border-border-hairline">
              <div className="flex items-center gap-2 text-xs font-semibold mb-1.5">
                {sigCheck.valid ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-terminal-green" aria-hidden="true" />
                    <span className="text-terminal-green">Zero Trust signature valid</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4 text-terminal-red" aria-hidden="true" />
                    <span className="text-terminal-red">Zero Trust gate blocked</span>
                  </>
                )}
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">{sigCheck.reason}</p>
              <dl className="mt-3 space-y-1.5 text-[11px] font-mono">
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-dim">prompt hash</dt>
                  <dd className="text-ink truncate">{selected.provenance.promptHash}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-dim">tree BLAKE3</dt>
                  <dd className="text-terminal-blue truncate">{shortHash(selected.treeHash, 18)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-dim">signature</dt>
                  <dd className={sigCheck.valid ? 'text-ink truncate' : 'text-terminal-red truncate'}>
                    {selected.provenance.signature.slice(0, 18)}…
                  </dd>
                </div>
              </dl>
              <div className="mt-3 pt-2.5 border-t border-border-hairline text-[11px] text-ink-muted">
                <span className="text-ink-dim">compiler: </span>
                {selected.provenance.compilerOutput}
              </div>
            </div>

            {/* Signed Attestations Chain (Option B multi-attestation model) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-ink-muted">Signed Attestations (policy.toml)</h3>
                <span className="font-mono text-[11px] text-ink-dim tabular-nums">
                  {(selected.provenance.attestations ?? []).length} signed
                </span>
              </div>
              {(() => {
                const roles: AttestationKind[] = ['compiler', 'sonarqube', 'rag-review', 'human'];
                const atts = selected.provenance.attestations ?? [];
                const gateV = evaluatePolicyGate(repo, selected, 'verified');
                const gateM = evaluatePolicyGate(repo, selected, 'main');
                return (
                  <div className="space-y-2">
                    <div className="divide-y divide-border-subtle bg-canvas border border-border-hairline rounded px-3">
                      {roles.map((role) => {
                        const att = [...atts].reverse().find((a) => a.kind === role);
                        const okSig = att ? verifyAttestation(repo, selected.treeHash, att) : false;
                        return (
                          <div key={role} className="py-2 flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 font-mono text-[11px]">
                                <span className="text-terminal-blue">{role}</span>
                                <span
                                  className={
                                    att
                                      ? att.status === 'passed' && okSig
                                        ? 'text-terminal-green'
                                        : 'text-terminal-red'
                                      : 'text-ink-dim'
                                  }
                                >
                                  {att ? (okSig ? att.status.toUpperCase() : 'BAD-SIG') : 'MISSING'}
                                </span>
                              </div>
                              {att ? (
                                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                                  {att.signerId} · fp:{att.keyFingerprint.slice(0, 8)}
                                  <div className="text-ink-dim">{att.summary}</div>
                                  {att.guidelinesTreeHash && (
                                    <div className="font-mono text-[10px] text-ink-dim">
                                      UML hash: {att.guidelinesTreeHash}
                                    </div>
                                  )}
                                </div>
                              ) : null}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const res =
                                  role === 'sonarqube'
                                    ? runSonarDockerScan(repo, selected.id)
                                    : role === 'rag-review'
                                      ? runRagUmlReview(repo, selected.id)
                                      : attachAttestation(repo, selected.id, {
                                          kind: role,
                                          status: 'passed',
                                          summary:
                                            role === 'human'
                                              ? 'PO approved via Commit Graph inspector'
                                              : 'cargo check & tests passed',
                                        });
                                if (!res.error) {
                                  setNotice(`Signed ${role} attestation on ${shortHash(selected.id, 8)}`);
                                  onRepoChange(res.state);
                                }
                              }}
                              className="px-2 py-1 text-[11px] bg-surface-raised hover:bg-surface-hover text-ink rounded shrink-0 cursor-pointer"
                            >
                              {att ? 'Re-sign' : 'Sign'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className={gateV.allowed ? 'text-terminal-green' : 'text-terminal-amber'}>
                        verified: {gateV.allowed ? 'READY' : 'BLOCKED'}
                      </span>
                      <span className={gateM.allowed ? 'text-terminal-green' : 'text-terminal-amber'}>
                        main: {gateM.allowed ? 'READY' : 'BLOCKED'}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Tool-call trace */}
            <div>
              <h3 className="text-xs font-semibold text-ink-muted mb-2">Agent Tool Trace</h3>
              <ol className="space-y-1 font-mono text-xs text-ink">
                {selected.provenance.toolTrace.map((t, idx) => (
                  <li key={idx} className="flex items-center gap-2">
                    <ArrowRight className="w-3 h-3 text-ink-dim shrink-0" aria-hidden="true" />
                    <span className="truncate">{t}</span>
                  </li>
                ))}
              </ol>
            </div>

            {/* First-class Conflict Resolution */}
            {unresolved.length > 0 && (
              <div className="p-3.5 rounded bg-canvas border border-terminal-red/50 space-y-2.5">
                <h3 className="text-xs font-semibold text-terminal-red">Unresolved Conflict Objects</h3>
                {unresolved.map((cf) => (
                  <div key={cf.path} className="space-y-2">
                    <div className="text-xs font-mono text-ink">
                      {cf.path} · {cf.oursLabel} vs {cf.theirsLabel}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleResolve(cf.path, 'ours')}
                        className="px-2.5 py-1 text-xs bg-surface-raised hover:bg-surface-hover text-ink rounded cursor-pointer"
                      >
                        Keep alpha
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolve(cf.path, 'theirs')}
                        className="px-2.5 py-1 text-xs bg-surface-raised hover:bg-surface-hover text-ink rounded cursor-pointer"
                      >
                        Keep beta
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolve(cf.path, 'combined')}
                        className="px-2.5 py-1 text-xs font-medium bg-terminal-green text-accent-ink hover:bg-terminal-green-hover rounded cursor-pointer"
                      >
                        Combine & verify
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Tree files */}
            <div>
              <h3 className="text-xs font-semibold text-ink-muted mb-2">
                Tree Objects ({Object.keys(selected.tree).length})
              </h3>
              <ul className="divide-y divide-border-subtle font-mono text-xs">
                {Object.entries(selected.tree)
                  .sort()
                  .map(([path, mh]) => {
                    const m = repo.manifests[mh];
                    return (
                      <li key={path} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="text-ink truncate">{path}</span>
                        <span className="text-ink-dim tabular-nums shrink-0">
                          {m ? `${formatBytes(m.totalSize)} · ${m.chunks.length} ch` : mh.slice(0, 8)}
                        </span>
                      </li>
                    );
                  })}
              </ul>
            </div>

            {/* Commit actions */}
            <div className="pt-3 border-t border-border-hairline flex items-center gap-2">
              <button
                type="button"
                onClick={handleCheckout}
                disabled={selected.id === repo.headCommitId}
                className="flex-1 px-3 py-2 text-xs font-medium bg-surface-raised hover:bg-surface-hover text-ink rounded transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                {selected.id === repo.headCommitId ? 'Current @' : 'Move @ here'}
              </button>
              <button
                type="button"
                onClick={handleTamper}
                className="px-3 py-2 text-xs font-medium bg-surface-raised hover:bg-danger-hover text-terminal-red rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                Tamper test
              </button>
            </div>
          </>
        ) : (
          <p className="text-xs text-ink-muted">Select a commit node to inspect provenance.</p>
        )}
      </aside>
    </div>
  );
};

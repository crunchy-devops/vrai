import React, { useEffect, useRef, useState } from 'react';
import { Check, Columns2, Copy, Eye, FileCode2, FileText, Pencil, Play, RotateCcw, Terminal, Trash2, X } from 'lucide-react';
import { autocompleteInput } from '../engine/cli';
import { formatBytes, shortHash, textToBytes } from '../engine/crypto';
import { snapshotWorkingCopy, verifyCommitProvenance } from '../engine/repo';
import type { ConsoleLine, ConsoleLineTone, VraiRepoState, WorkingFile } from '../engine/types';
import { MarkdownPreview, isMarkdownPath } from './MarkdownPreview';

interface ConsoleViewProps {
  repo: VraiRepoState;
  lines: ConsoleLine[];
  runningScenario: string | null;
  onRunCommand: (cmd: string) => void;
  onRunScenario: (scenarioId: string, cmds: string[]) => void;
  onClearConsole: () => void;
  onResetRepo: () => void;
  onRepoChange: (next: VraiRepoState, noticeLine?: ConsoleLine) => void;
}

const TONE_CLASS: Record<ConsoleLineTone, string> = {
  plain: 'text-ink',
  prompt: 'text-ink',
  green: 'text-terminal-green',
  amber: 'text-terminal-amber',
  red: 'text-terminal-red',
  blue: 'text-terminal-blue',
  muted: 'text-ink-muted',
  bold: 'text-ink-strong font-semibold',
};

const QUICK_COMMANDS = [
  'vrai status',
  'vrai log --graph',
  'vrai diff',
  'vrai fsck',
  'vrai stats',
  'ls -la',
];

const TEST_SCENARIOS: Array<{
  id: string;
  title: string;
  detail: string;
  commands: string[];
}> = [
  {
    id: 'lockfree',
    title: '01. Lock-free snapshot',
    detail: 'Edit src/engine.rs via shell and verify auto-snapshot in DAG.',
    commands: [
      'echo "// tuned chunk size" >> src/engine.rs',
      'vrai diff src/engine.rs',
      'vrai commit -m "perf: tune FastCDC note" --agent agent:rust-coder-01 --verify passed',
    ],
  },
  {
    id: 'fastcdc',
    title: '02. FastCDC binary dedup',
    detail: 'Ingest a 128 KB binary, mutate 18 bytes, measure chunk reuse.',
    commands: [
      'vrai ingest bin/model.bin --size 128',
      'vrai mutate bin/model.bin',
      'vrai chunks bin/model.bin',
    ],
  },
  {
    id: 'conflict',
    title: '03. Multi-agent conflict',
    detail: 'Two agents edit src/auth.rs concurrently without detached HEAD.',
    commands: ['vrai conflict-demo', 'vrai status', 'vrai log --graph --limit 6'],
  },
  {
    id: 'zerotrust',
    title: '04. Zero Trust tamper gate',
    detail: 'Tamper compiler status on main and catch bad MAC via fsck.',
    commands: ['vrai tamper main', 'vrai verify main', 'vrai fsck'],
  },
  {
    id: 'training',
    title: '05. Pinerung Zero Trust DAG',
    detail: 'Training project with policy.toml, Docker SonarQube, UML RAG, and PO gate.',
    commands: [
      'vrai training-demo',
      'vrai policy',
      'vrai attestations',
      'vrai channels',
    ],
  },
  {
    id: 'ignore-secrets',
    title: '06. Ignore, Secrets & skills.md',
    detail: 'Test .vrignore, hard secret denylist, inline token scan & protected skills.md gate.',
    commands: [
      'vrai ignore-demo',
      'vrai ignore',
      'vrai audit --limit 10',
    ],
  },
];

export const ConsoleView: React.FC<ConsoleViewProps> = ({
  repo,
  lines,
  runningScenario,
  onRunCommand,
  onRunScenario,
  onClearConsole,
  onResetRepo,
  onRepoChange,
}) => {
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [copied, setCopied] = useState(false);
  const [editingFile, setEditingFile] = useState<WorkingFile | null>(null);
  const [draftText, setDraftText] = useState('');
  const [editorMode, setEditorMode] = useState<'edit' | 'split' | 'preview'>('edit');

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lines]);

  const head = repo.commits[repo.headCommitId];
  const commitsList = Object.values(repo.commits);
  const verifiedCount = commitsList.filter((c) => verifyCommitProvenance(repo, c).valid).length;
  const unresolvedConflicts = head?.conflicts.filter((c) => !c.resolved).length ?? 0;
  const workingFiles = Object.values(repo.workingFiles).sort((a, b) => a.path.localeCompare(b.path));

  const submit = () => {
    const cmd = input.trim();
    if (!cmd) return;
    setHistory((prev) => [cmd, ...prev.slice(0, 49)]);
    setHistoryIdx(-1);
    setInput('');
    onRunCommand(cmd);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length === 0) return;
      const nextIdx = Math.min(history.length - 1, historyIdx + 1);
      setHistoryIdx(nextIdx);
      setInput(history[nextIdx]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx <= 0) {
        setHistoryIdx(-1);
        setInput('');
      } else {
        const nextIdx = historyIdx - 1;
        setHistoryIdx(nextIdx);
        setInput(history[nextIdx]);
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      setInput((cur) => autocompleteInput(cur, repo));
    } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      onClearConsole();
    }
  };

  const handleCopyOutput = async () => {
    const plain = lines.map((l) => l.segments.map((s) => s.text).join('')).join('\n');
    try {
      await navigator.clipboard.writeText(plain);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  const openEditor = (file: WorkingFile) => {
    if (file.mode === 'dir') {
      onRunCommand(`vrai ignore-check ${file.path}`);
      return;
    }
    if (file.mode !== 'text') {
      onRunCommand(`vrai chunks ${file.path}`);
      return;
    }
    setEditingFile(file);
    setDraftText(file.content);
    setEditorMode(isMarkdownPath(file.path) ? 'split' : 'edit');
  };

  const saveEditor = () => {
    if (!editingFile) return;
    const bytes = textToBytes(draftText);
    const nextDraft: VraiRepoState = JSON.parse(JSON.stringify(repo));
    nextDraft.workingFiles[editingFile.path] = {
      ...editingFile,
      content: draftText,
      size: bytes.length,
      updatedAt: new Date().toISOString(),
    };
    const snap = snapshotWorkingCopy(nextDraft, {
      reason: `editor save ${editingFile.path}`,
      actor: 'human:dev',
    });
    const path = editingFile.path;
    setEditingFile(null);
    if (snap.blockedPaths.length > 0) {
      const b = snap.blockedPaths[0];
      onRepoChange(snap.state, {
        id: `ed-${Date.now()}`,
        segments: [
          { text: `[SECURITY BLOCK] ${path}: `, tone: 'red' },
          { text: `${b.reason} (reverted to last clean snapshot)`, tone: 'muted' },
        ],
      });
    } else {
      onRepoChange(snap.state, {
        id: `ed-${Date.now()}`,
        segments: [
          { text: `[editor] saved ${path} (${formatBytes(bytes.length)}) -> `, tone: 'muted' },
          { text: `auto-snapshot @ ${shortHash(snap.commit.id, 10)}`, tone: 'green' },
        ],
      });
    }
    inputRef.current?.focus();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-0 flex-1 min-h-0">
      {/* Primary Linux Console Testing Screen */}
      <section
        aria-label="Linux console testing screen"
        className="flex flex-col min-h-[520px] lg:min-h-0 border-b lg:border-b-0 lg:border-r border-border-hairline bg-canvas"
      >
        {/* Terminal chrome row */}
        <div className="flex items-center justify-between gap-4 px-4 py-2.5 bg-surface border-b border-border-hairline shrink-0">
          <div className="flex items-center gap-2 min-w-0 text-xs font-mono text-ink-muted">
            <Terminal className="w-3.5 h-3.5 text-terminal-green shrink-0" aria-hidden="true" />
            <span className="truncate">bash — dev@linux:~/{repo.repoName}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleCopyOutput}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-ink-muted hover:text-ink hover:bg-surface-raised rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-terminal-green" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={onClearConsole}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-ink-muted hover:text-ink hover:bg-surface-raised rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
            <button
              type="button"
              onClick={onResetRepo}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-ink-muted hover:text-terminal-red hover:bg-surface-raised rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Scrollback output buffer */}
        <div
          ref={scrollRef}
          onClick={() => inputRef.current?.focus()}
          className="flex-1 overflow-y-auto px-4 py-3 font-mono text-[13px] leading-[1.58] select-text cursor-text"
        >
          {lines.map((line) => (
            <div key={line.id} className="whitespace-pre-wrap break-words min-h-[1.35em]">
              {line.segments.map((seg, i) => (
                <span key={i} className={TONE_CLASS[seg.tone ?? 'plain']}>
                  {seg.text}
                </span>
              ))}
            </div>
          ))}
        </div>

        {/* Live shell input bar */}
        <div className="border-t border-border-hairline bg-header shrink-0">
          <div className="flex items-center gap-2 px-4 py-3 font-mono text-[13px]">
            <label htmlFor="vrai-shell-input" className="shrink-0 select-none">
              <span className="text-terminal-green">dev@linux</span>
              <span className="text-ink">:</span>
              <span className="text-terminal-blue">~/{repo.repoName}</span>
              <span className="text-ink">$</span>
            </label>
            <input
              id="vrai-shell-input"
              ref={inputRef}
              type="text"
              autoFocus
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="vrai status  (Tab to complete, ↑/↓ history)"
              className="flex-1 min-w-0 bg-transparent text-ink-strong placeholder:text-ink-dim focus:outline-none font-mono text-[13px]"
            />
            <button
              type="button"
              onClick={submit}
              className="px-3 py-1.5 text-xs font-sans font-medium bg-surface-raised hover:bg-surface-hover text-ink border border-border-hairline rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Run
            </button>
          </div>

          {/* Quick command triggers */}
          <div className="flex items-center gap-2 px-4 py-2 border-t border-border-subtle overflow-x-auto">
            <span className="text-[11px] text-ink-dim shrink-0 mr-1">Quick run</span>
            {QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => {
                  setHistory((prev) => [cmd, ...prev.slice(0, 49)]);
                  onRunCommand(cmd);
                  inputRef.current?.focus();
                }}
                className="px-2.5 py-1 text-xs font-mono text-ink-muted hover:text-terminal-green hover:bg-surface-raised rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {cmd}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Right Companion Panel: Repo Summary, Guided Tests, Working Tree Files */}
      <aside className="flex flex-col bg-surface overflow-y-auto">
        {/* Live Repository Metrics (unboxed, tabular) */}
        <div className="p-4 border-b border-border-hairline">
          <h2 className="text-xs font-semibold text-ink-muted mb-3">Repository State</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 font-mono tabular-nums">
            <div>
              <dt className="text-[11px] font-sans text-ink-dim">Working Copy @</dt>
              <dd className="text-sm text-terminal-blue mt-0.5">{head ? head.changeId.slice(0, 8) : '—'}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-sans text-ink-dim">Commits</dt>
              <dd className="text-sm text-ink mt-0.5">{commitsList.length}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-sans text-ink-dim">BLAKE3 Chunks</dt>
              <dd className="text-sm text-ink mt-0.5">{Object.keys(repo.chunks).length}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-sans text-ink-dim">Valid Signatures</dt>
              <dd className={`text-sm mt-0.5 ${verifiedCount === commitsList.length ? 'text-terminal-green' : 'text-terminal-red'}`}>
                {verifiedCount} / {commitsList.length}
              </dd>
            </div>
          </dl>
          {unresolvedConflicts > 0 && (
            <div className="mt-3 pt-3 border-t border-border-hairline flex items-center justify-between gap-2 text-xs">
              <span className="text-terminal-red font-medium">
                {unresolvedConflicts} unresolved conflict
              </span>
              <button
                type="button"
                onClick={() => onRunCommand('vrai resolve src/auth.rs combined')}
                className="text-terminal-green hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Resolve now
              </button>
            </div>
          )}
          {repo.lastChunkDiff && (
            <div className="mt-3 pt-3 border-t border-border-hairline text-xs text-ink-muted flex items-center justify-between gap-2 tabular-nums">
              <span className="truncate">Last dedup ({repo.lastChunkDiff.path})</span>
              <span className="font-mono text-terminal-green shrink-0">{repo.lastChunkDiff.dedupPercent}%</span>
            </div>
          )}
        </div>

        {/* Guided MVP Test Suite */}
        <div className="p-4 border-b border-border-hairline">
          <h2 className="text-xs font-semibold text-ink-muted mb-2">Interactive Test Suite</h2>
          <p className="text-xs text-ink-dim leading-relaxed mb-3">
            Stream real CLI sequences directly into the Linux console to verify each MVP invariant.
          </p>
          <div className="divide-y divide-border-subtle">
            {TEST_SCENARIOS.map((sc) => {
              const isRunning = runningScenario === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  disabled={Boolean(runningScenario)}
                  onClick={() => onRunScenario(sc.id, sc.commands)}
                  className="w-full py-2.5 text-left group disabled:opacity-50 cursor-pointer disabled:cursor-wait flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink group-hover:text-terminal-green transition-colors">
                      {sc.title}
                    </div>
                    <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">{sc.detail}</div>
                  </div>
                  <span className="mt-0.5 text-ink-dim group-hover:text-terminal-green shrink-0">
                    {isRunning ? (
                      <span className="text-[11px] font-mono text-terminal-amber">Run</span>
                    ) : (
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Working Copy Files */}
        <div className="p-4 flex-1">
          <h2 className="text-xs font-semibold text-ink-muted mb-2">Working Copy Files</h2>
          <p className="text-[11px] text-ink-dim mb-2.5">
            Click a source file to edit and trigger an automatic lock-free snapshot.
          </p>
          {workingFiles.length === 0 ? (
            <div className="py-4 text-xs text-ink-dim leading-relaxed">
              Empty repository — create your first file in the console with{' '}
              <span className="font-mono text-ink-muted">echo &quot;hello&quot; &gt; README.md</span> or{' '}
              <span className="font-mono text-ink-muted">vrai ingest model.bin</span>.
            </div>
          ) : (
            <ul className="divide-y divide-border-subtle">
              {workingFiles.map((f) => (
                <li key={f.path}>
                  <button
                    type="button"
                    onClick={() => openEditor(f)}
                    className="w-full py-2 flex items-center justify-between gap-2 text-left hover:text-terminal-green transition-colors cursor-pointer group"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0 font-mono text-xs text-ink group-hover:text-terminal-green">
                      {isMarkdownPath(f.path) ? (
                        <FileText className="w-3.5 h-3.5 text-terminal-blue shrink-0" aria-hidden="true" />
                      ) : (
                        <FileCode2 className="w-3.5 h-3.5 text-ink-dim shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">{f.path}</span>
                    </span>
                    <span className="font-mono text-[11px] text-ink-dim tabular-nums shrink-0">
                      {formatBytes(f.size)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      {/* Inline Working-Copy File Editor Modal */}
      {editingFile && (() => {
        const isMd = isMarkdownPath(editingFile.path);
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Edit ${editingFile.path}`}
            style={{ backgroundColor: 'var(--v-scrim)' }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div
              className={`w-full bg-surface border border-border-strong rounded-md overflow-hidden flex flex-col max-h-[85vh] ${
                isMd && editorMode === 'split' ? 'max-w-5xl' : 'max-w-3xl'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-border-hairline">
                <div className="min-w-0">
                  <h3 className="text-sm font-mono font-semibold text-ink truncate">{editingFile.path}</h3>
                  <p className="text-[11px] text-ink-muted">
                    Saving automatically hashes via FastCDC + BLAKE3 and snapshots @
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isMd && (
                    <div
                      role="group"
                      aria-label="Markdown editor view mode"
                      className="inline-flex items-center gap-0.5 p-0.5 bg-surface-raised border border-border-hairline rounded"
                    >
                      {(
                        [
                          { id: 'edit', label: 'Edit', Icon: Pencil },
                          { id: 'split', label: 'Split', Icon: Columns2 },
                          { id: 'preview', label: 'Preview', Icon: Eye },
                        ] as const
                      ).map(({ id, label, Icon }) => {
                        const selected = editorMode === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setEditorMode(id)}
                            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                              selected
                                ? 'bg-canvas text-ink-strong border border-border-strong'
                                : 'border border-transparent text-ink-muted hover:text-ink'
                            }`}
                          >
                            <Icon className="w-3 h-3" aria-hidden="true" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditingFile(null)}
                    aria-label="Close editor"
                    className="p-1.5 text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 min-h-[320px] flex overflow-hidden">
                {(!isMd || editorMode === 'edit' || editorMode === 'split') && (
                  <textarea
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    spellCheck={false}
                    className={`min-h-[320px] p-4 bg-canvas text-ink font-mono text-[13px] leading-relaxed focus:outline-none resize-none ${
                      isMd && editorMode === 'split' ? 'w-1/2 border-r border-border-hairline' : 'w-full'
                    }`}
                  />
                )}
                {isMd && (editorMode === 'preview' || editorMode === 'split') && (
                  <div
                    className={`min-h-[320px] overflow-y-auto p-5 bg-canvas ${
                      editorMode === 'split' ? 'w-1/2' : 'w-full'
                    }`}
                  >
                    <MarkdownPreview content={draftText} />
                  </div>
                )}
              </div>
              <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border-hairline">
                <button
                  type="button"
                  onClick={() => setEditingFile(null)}
                  className="px-3.5 py-1.5 text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveEditor}
                  className="px-4 py-1.5 text-xs font-medium bg-terminal-green text-accent-ink hover:bg-terminal-green-hover rounded transition-colors cursor-pointer"
                >
                  Save & Snapshot
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

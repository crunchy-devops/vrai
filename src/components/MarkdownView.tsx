import React, { useMemo, useRef, useState } from 'react';
import { Check, Code2, Copy, Download, Eye, FileText, Upload } from 'lucide-react';
import type { VraiRepoState } from '../engine/types';
import { RUST_CRATE_FILES } from '../rustCrate/files';
import rootReadme from '../../README.md?raw';
import { MarkdownPreview, isMarkdownPath } from './MarkdownPreview';

type DisplayMode = 'preview' | 'raw';

interface DocSource {
  id: string;
  label: string;
  group: 'working' | 'crate' | 'local';
  path: string;
  content: string;
}

interface MarkdownViewProps {
  repo: VraiRepoState;
}

export const MarkdownView: React.FC<MarkdownViewProps> = ({ repo }) => {
  const workingDocs = useMemo<DocSource[]>(
    () =>
      Object.values(repo.workingFiles)
        .filter((f) => f.mode === 'text' && isMarkdownPath(f.path))
        .sort((a, b) => a.path.localeCompare(b.path))
        .map((f) => ({
          id: `working:${f.path}`,
          label: f.path,
          group: 'working',
          path: f.path,
          content: f.content,
        })),
    [repo.workingFiles]
  );

  const crateDocs = useMemo<DocSource[]>(
    () =>
      RUST_CRATE_FILES.filter((f) => isMarkdownPath(f.path)).map((f) => ({
        id: `crate:${f.path}`,
        label: f.path,
        group: 'crate',
        path: f.path,
        content: f.content,
      })),
    []
  );

  const projectDocs = useMemo<DocSource[]>(
    () => [
      {
        id: 'root:README.md',
        label: 'README.md',
        group: 'crate',
        path: 'README.md',
        content: rootReadme,
      },
    ],
    []
  );

  const [localDocs, setLocalDocs] = useState<DocSource[]>([]);
  const [selectedId, setSelectedId] = useState<string>('root:README.md');
  const [mode, setMode] = useState<DisplayMode>('preview');
  const [copied, setCopied] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allDocs = useMemo(
    () => [...localDocs, ...projectDocs, ...workingDocs, ...crateDocs],
    [localDocs, projectDocs, workingDocs, crateDocs]
  );
  const activeDoc = allDocs.find((d) => d.id === selectedId) ?? allDocs[0] ?? null;
  const activeContent = activeDoc?.content ?? '';

  const loadLocalFile = async (file: File) => {
    const content = await file.text();
    const id = `local:${file.name}:${Date.now()}`;
    const doc: DocSource = {
      id,
      label: file.name,
      group: 'local',
      path: file.name,
      content,
    };
    setLocalDocs((prev) => [doc, ...prev]);
    setSelectedId(doc.id);
    setMode('preview');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await loadLocalFile(file);
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await loadLocalFile(file);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked in sandbox
    }
  };

  const handleDownload = () => {
    const filename = activeDoc?.path.split('/').pop() || 'document.md';
    const blob = new Blob([activeContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const renderDocGroup = (title: string, docs: DocSource[]) => {
    if (docs.length === 0) return null;
    return (
      <div className="mb-4 last:mb-0">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-dim px-2.5 mb-1.5">
          {title}
        </div>
        <ul className="space-y-0.5">
          {docs.map((doc) => {
            const active = activeDoc?.id === doc.id;
            return (
              <li key={doc.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(doc.id)}
                  className={`w-full px-2.5 py-2 rounded text-left transition-colors cursor-pointer flex items-center gap-2 font-mono text-xs ${
                    active
                      ? 'bg-surface-raised text-terminal-green'
                      : 'text-ink-muted hover:text-ink hover:bg-surface-raised/60'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />
                  <span className="truncate">{doc.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <div
      className={`grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] flex-1 min-h-0 relative ${
        isDragging ? 'ring-2 ring-inset ring-terminal-green' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      {/* Left Document Picker */}
      <aside className="bg-surface border-b lg:border-b-0 lg:border-r border-border-hairline p-4 overflow-y-auto flex flex-col">
        <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-border-hairline">
          <div>
            <h2 className="text-xs font-semibold text-ink-strong">Markdown Files</h2>
            <p className="text-[11px] text-ink-dim mt-0.5">Read-only .md preview</p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.markdown,.mdx,text/markdown,text/plain"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-surface-raised hover:bg-surface-hover text-ink border border-border-hairline rounded transition-colors cursor-pointer shrink-0"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open</span>
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          {renderDocGroup('Opened Local Files', localDocs)}
          {renderDocGroup('Overview', projectDocs)}
          {renderDocGroup('Working Copy', workingDocs)}
          {renderDocGroup('Rust Crate Docs', crateDocs)}
        </div>
      </aside>

      {/* Right Read-Only Preview / Raw Pane */}
      <section className="flex flex-col min-h-[480px] lg:min-h-0 bg-canvas overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 bg-surface border-b border-border-hairline shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-terminal-blue shrink-0" aria-hidden="true" />
            <span className="font-mono text-xs font-semibold text-ink-strong truncate">
              {activeDoc?.path ?? 'No file selected'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Markdown view mode"
              className="inline-flex items-center gap-0.5 p-0.5 bg-surface-raised border border-border-hairline rounded"
            >
              {(
                [
                  { id: 'preview', label: 'Preview', Icon: Eye },
                  { id: 'raw', label: 'Raw', Icon: Code2 },
                ] as const
              ).map(({ id, label, Icon }) => {
                const selected = mode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMode(id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                      selected
                        ? 'bg-canvas text-ink-strong border border-border-strong'
                        : 'border border-transparent text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-surface-raised hover:bg-surface-hover text-ink border border-border-hairline rounded transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-terminal-green" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              aria-label="Download Markdown file"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-surface-raised hover:bg-surface-hover text-ink border border-border-hairline rounded transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-6 bg-canvas">
          {mode === 'preview' ? (
            <MarkdownPreview content={activeContent} />
          ) : (
            <div className="font-mono text-[12.5px] leading-[1.65] text-ink">
              <table className="border-collapse w-full">
                <tbody>
                  {activeContent.split('\n').map((line, i) => (
                    <tr key={i} className="hover:bg-surface">
                      <td className="select-none pr-5 text-right text-ink-dim align-top w-10 tabular-nums">
                        {i + 1}
                      </td>
                      <td className="whitespace-pre">{line || ' '}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {isDragging && (
        <div
          style={{ backgroundColor: 'var(--v-scrim)' }}
          className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none"
        >
          <div className="px-6 py-4 rounded-md bg-surface border border-terminal-green text-sm font-medium text-ink-strong">
            Drop a .md file to preview
          </div>
        </div>
      )}
    </div>
  );
};

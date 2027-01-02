import React, { useState } from 'react';
import { Check, Code2, Copy, Download, Eye, FileCode2, FileText } from 'lucide-react';
import { RUST_CRATE_FILES, downloadRustCrateZip } from '../rustCrate/files';
import { MarkdownPreview, isMarkdownPath } from './MarkdownPreview';

export const RustCrateView: React.FC = () => {
  const [activePath, setActivePath] = useState<string>('crates/vcs-core/src/storage.rs');
  const [copied, setCopied] = useState(false);
  const [mdMode, setMdMode] = useState<'preview' | 'raw'>('preview');

  const activeFile = RUST_CRATE_FILES.find((f) => f.path === activePath) ?? RUST_CRATE_FILES[0];
  const isMd = isMarkdownPath(activeFile.path);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked in restricted sandbox
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] flex-1 min-h-0">
      {/* Cargo workspace tree */}
      <aside className="bg-surface border-b lg:border-b-0 lg:border-r border-border-hairline p-4 overflow-y-auto">
        <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-border-hairline">
          <div>
            <h2 className="text-xs font-semibold text-ink-strong">vrai-rust-mvp/</h2>
            <p className="text-[11px] text-ink-dim mt-0.5">Cargo workspace ({RUST_CRATE_FILES.length} files)</p>
          </div>
          <button
            type="button"
            onClick={downloadRustCrateZip}
            aria-label="Download Rust crate zip"
            className="p-1.5 text-ink-muted hover:text-terminal-green transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>

        <ul className="space-y-0.5">
          {RUST_CRATE_FILES.map((file) => {
            const active = file.path === activeFile.path;
            return (
              <li key={file.path}>
                <button
                  type="button"
                  onClick={() => setActivePath(file.path)}
                  className={`w-full px-2.5 py-2 rounded text-left transition-colors cursor-pointer flex items-center gap-2 font-mono text-xs ${
                    active ? 'bg-surface-raised text-terminal-green' : 'text-ink-muted hover:text-ink hover:bg-surface-raised/60'
                  }`}
                >
                  {isMarkdownPath(file.path) ? (
                    <FileText className="w-3.5 h-3.5 shrink-0 text-terminal-blue opacity-90" aria-hidden="true" />
                  ) : (
                    <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
                  )}
                  <span className="truncate">{file.path}</span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-5 pt-4 border-t border-border-hairline text-xs text-ink-muted space-y-2">
          <div className="font-semibold text-ink-strong">Linux Build & Test</div>
          <pre className="p-2.5 rounded bg-canvas border border-border-hairline font-mono text-[11px] text-terminal-green overflow-x-auto">
{`cargo test --workspace
cargo build --release
./target/release/vrai status`}
          </pre>
        </div>
      </aside>

      {/* Source code viewer */}
      <section className="flex flex-col min-h-[480px] lg:min-h-0 bg-canvas overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-3 bg-surface border-b border-border-hairline shrink-0">
          <div className="min-w-0">
            <div className="font-mono text-xs font-semibold text-ink-strong truncate">{activeFile.path}</div>
            <div className="text-[11px] text-ink-muted truncate">{activeFile.summary}</div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isMd && (
              <div
                role="group"
                aria-label="Markdown display mode"
                className="inline-flex items-center gap-0.5 p-0.5 bg-surface-raised border border-border-hairline rounded"
              >
                <button
                  type="button"
                  onClick={() => setMdMode('preview')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                    mdMode === 'preview'
                      ? 'bg-canvas text-ink-strong border border-border-strong'
                      : 'border border-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMdMode('raw')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                    mdMode === 'raw'
                      ? 'bg-canvas text-ink-strong border border-border-strong'
                      : 'border border-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Raw</span>
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-surface-raised hover:bg-surface-hover text-ink border border-border-hairline rounded transition-colors whitespace-nowrap cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-terminal-green" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy file'}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-5">
          {isMd && mdMode === 'preview' ? (
            <MarkdownPreview content={activeFile.content} />
          ) : (
            <div className="font-mono text-[12.5px] leading-[1.65] text-ink">
              <table className="border-collapse w-full">
                <tbody>
                  {activeFile.content.split('\n').map((line, i) => (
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
    </div>
  );
};

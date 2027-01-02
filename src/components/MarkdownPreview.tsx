import React, { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';

export function isMarkdownPath(path: string): boolean {
  const lower = path.toLowerCase();
  return lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.mdx');
}

function sanitizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('#') || trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

interface CodeBlockProps {
  language: string;
  code: string;
}

const CodeBlock: React.FC<CodeBlockProps> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked in sandbox
    }
  };

  return (
    <div className="my-4 rounded-md border border-border-hairline bg-surface overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-surface-raised border-b border-border-hairline">
        <span className="font-mono text-[11px] text-ink-dim">{language || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-ink-muted hover:text-ink rounded transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-terminal-green" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto font-mono text-[12.5px] leading-[1.6] text-ink">
        <code>{code}</code>
      </pre>
    </div>
  );
};

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let remaining = text;
  let idx = 0;

  // Matches inline code, images, links, bold+italic, bold, strikethrough, italic
  const pattern =
    /(`([^`]+)`)|(!\[([^\]]*)\]\(([^)]+)\))|(\[([^\]]+)\]\(([^)]+)\))|(\*\*\*([^*]+)\*\*\*)|(\*\*([^*]+)\*\*)|(__([^_]+)__)|(~~([^~]+)~~)|(\*([^*]+)\*)|(_([^_\s](?:[^_]*[^_\s])?)_)/;

  while (remaining.length > 0) {
    const match = pattern.exec(remaining);
    if (!match || match.index === undefined) {
      nodes.push(remaining);
      break;
    }

    if (match.index > 0) {
      nodes.push(remaining.slice(0, match.index));
    }

    const key = `${keyPrefix}-${idx++}`;
    if (match[1]) {
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-surface-raised border border-border-subtle font-mono text-[0.875em] text-terminal-green"
        >
          {match[2]}
        </code>
      );
    } else if (match[3]) {
      const safeSrc = sanitizeUrl(match[5]);
      if (safeSrc) {
        nodes.push(
          <img
            key={key}
            src={safeSrc}
            alt={match[4] || ''}
            loading="lazy"
            className="inline-block max-w-full rounded-md border border-border-hairline my-1"
          />
        );
      } else {
        nodes.push(match[0]);
      }
    } else if (match[6]) {
      const safeHref = sanitizeUrl(match[8]);
      if (safeHref) {
        const external = safeHref.startsWith('http://') || safeHref.startsWith('https://');
        nodes.push(
          <a
            key={key}
            href={safeHref}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
            className="text-terminal-blue hover:underline underline-offset-2"
          >
            {renderInline(match[7], `${key}-a`)}
          </a>
        );
      } else {
        nodes.push(renderInline(match[7], `${key}-t`));
      }
    } else if (match[9]) {
      nodes.push(
        <strong key={key} className="font-semibold text-ink-strong">
          <em>{renderInline(match[10], `${key}-bi`)}</em>
        </strong>
      );
    } else if (match[11]) {
      nodes.push(
        <strong key={key} className="font-semibold text-ink-strong">
          {renderInline(match[12], `${key}-b`)}
        </strong>
      );
    } else if (match[13]) {
      nodes.push(
        <strong key={key} className="font-semibold text-ink-strong">
          {renderInline(match[14], `${key}-bu`)}
        </strong>
      );
    } else if (match[15]) {
      nodes.push(
        <del key={key} className="line-through text-ink-dim">
          {renderInline(match[16], `${key}-s`)}
        </del>
      );
    } else if (match[17]) {
      nodes.push(
        <em key={key} className="italic">
          {renderInline(match[18], `${key}-i`)}
        </em>
      );
    } else if (match[19]) {
      nodes.push(
        <em key={key} className="italic">
          {renderInline(match[20], `${key}-iu`)}
        </em>
      );
    }

    remaining = remaining.slice(match.index + match[0].length);
  }

  return nodes;
}

type TableAlign = 'left' | 'center' | 'right';

function parseTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): TableAlign[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes('|') && !trimmed.includes('-')) return null;
  const cells = parseTableRow(trimmed);
  if (cells.length === 0) return null;
  const aligns: TableAlign[] = [];
  for (const cell of cells) {
    if (!/^:?-{3,}:?$/.test(cell)) return null;
    if (cell.startsWith(':') && cell.endsWith(':')) aligns.push('center');
    else if (cell.endsWith(':')) aligns.push('right');
    else aligns.push('left');
  }
  return aligns;
}

const ALIGN_CLASS: Record<TableAlign, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

function parseBlocks(markdown: string): React.ReactNode[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (/^\s*$/.test(line)) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^\s*(`{3,}|~{3,})\s*([^\s`~]*)/.exec(line);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const lang = fenceMatch[2] || '';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !new RegExp(`^\\s*${fence[0]}{${fence.length},}\\s*$`).test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(<CodeBlock key={`code-${i}`} language={lang} code={codeLines.join('\n')} />);
      continue;
    }

    // ATX Heading (# to ######)
    const headingMatch = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2], `h-${i}`);
      const key = `heading-${i}`;
      if (level === 1) {
        blocks.push(
          <h1
            key={key}
            className="text-2xl font-bold tracking-tight text-ink-strong pb-2 mt-6 first:mt-0 mb-3 border-b border-border-hairline"
          >
            {content}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={key}
            className="text-lg font-semibold tracking-tight text-ink-strong pb-1.5 mt-6 first:mt-0 mb-2.5 border-b border-border-subtle"
          >
            {content}
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3 key={key} className="text-base font-semibold text-ink-strong mt-5 first:mt-0 mb-2">
            {content}
          </h3>
        );
      } else if (level === 4) {
        blocks.push(
          <h4 key={key} className="text-sm font-semibold text-ink-strong mt-4 first:mt-0 mb-1.5">
            {content}
          </h4>
        );
      } else {
        blocks.push(
          <h5 key={key} className="text-xs font-semibold uppercase tracking-wide text-ink-muted mt-4 first:mt-0 mb-1.5">
            {content}
          </h5>
        );
      }
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      blocks.push(<hr key={`hr-${i}`} className="my-5 border-border-hairline" />);
      i++;
      continue;
    }

    // Blockquote
    if (/^\s*>/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="my-4 pl-4 py-1 border-l-2 border-terminal-green/70 bg-surface/60 text-ink-muted rounded-r"
        >
          {parseBlocks(quoteLines.join('\n'))}
        </blockquote>
      );
      continue;
    }

    // GFM Table
    if (line.includes('|') && i + 1 < lines.length) {
      const aligns = isTableSeparator(lines[i + 1]);
      if (aligns) {
        const headers = parseTableRow(line);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
          rows.push(parseTableRow(lines[i]));
          i++;
        }
        blocks.push(
          <div key={`tbl-${i}`} className="my-4 overflow-x-auto rounded-md border border-border-hairline">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-surface-raised">
                <tr>
                  {headers.map((cell, colIdx) => (
                    <th
                      key={colIdx}
                      className={`px-3 py-2 font-semibold text-ink-strong border-b border-border-hairline ${
                        ALIGN_CLASS[aligns[colIdx] ?? 'left']
                      }`}
                    >
                      {renderInline(cell, `th-${i}-${colIdx}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle bg-canvas">
                {rows.map((row, rowIdx) => (
                  <tr key={rowIdx} className="hover:bg-surface/60">
                    {headers.map((_, colIdx) => (
                      <td
                        key={colIdx}
                        className={`px-3 py-2 text-ink align-top ${ALIGN_CLASS[aligns[colIdx] ?? 'left']}`}
                      >
                        {renderInline(row[colIdx] ?? '', `td-${i}-${rowIdx}-${colIdx}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }
    }

    // Unordered list (including task checkboxes)
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: Array<{ text: string; checked?: boolean }> = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const raw = lines[i].replace(/^\s*[-*+]\s+/, '');
        const taskMatch = /^\[( |x|X)\]\s+(.*)$/.exec(raw);
        if (taskMatch) {
          items.push({ text: taskMatch[2], checked: taskMatch[1].toLowerCase() === 'x' });
        } else {
          items.push({ text: raw });
        }
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-3 space-y-1.5 pl-5 list-disc marker:text-ink-dim">
          {items.map((item, itemIdx) => (
            <li
              key={itemIdx}
              className={`leading-relaxed text-ink ${item.checked !== undefined ? 'list-none -ml-5 flex items-start gap-2' : ''}`}
            >
              {item.checked !== undefined && (
                <input
                  type="checkbox"
                  checked={item.checked}
                  readOnly
                  tabIndex={-1}
                  className="mt-1 accent-[var(--v-accent)]"
                />
              )}
              <span>{renderInline(item.text, `li-${i}-${itemIdx}`)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-3 space-y-1.5 pl-5 list-decimal marker:text-ink-muted">
          {items.map((item, itemIdx) => (
            <li key={itemIdx} className="leading-relaxed text-ink">
              {renderInline(item, `oli-${i}-${itemIdx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (coalesce consecutive non-block lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^\s*(`{3,}|~{3,})/.test(lines[i]) &&
      !/^#{1,6}\s+/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push(
        <p key={`p-${i}`} className="my-3 first:mt-0 last:mb-0 leading-[1.68] text-ink">
          {renderInline(paraLines.join(' '), `p-in-${i}`)}
        </p>
      );
    } else {
      blocks.push(
        <p key={`p-${i}`} className="my-3 leading-[1.68] text-ink">
          {renderInline(line, `p-fb-${i}`)}
        </p>
      );
      i++;
    }
  }

  return blocks;
}

interface MarkdownPreviewProps {
  content: string;
  className?: string;
}

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = ({ content, className = '' }) => {
  const rendered = useMemo(() => parseBlocks(content), [content]);

  if (!content.trim()) {
    return (
      <div className={`text-sm text-ink-dim italic ${className}`}>
        Empty Markdown file — switch to Edit mode to write content.
      </div>
    );
  }

  return <article className={`text-sm max-w-[78ch] break-words ${className}`}>{rendered}</article>;
};

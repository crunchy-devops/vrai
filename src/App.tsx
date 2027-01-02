import React, { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { executeCommand, welcomeBanner } from './engine/cli';
import { createInitialRepo, loadRepo, saveRepo } from './engine/repo';
import type { ConsoleLine, VraiRepoState } from './engine/types';
import { ChunkStoreView } from './components/ChunkStoreView';
import { ConsoleView } from './components/ConsoleView';
import { DagView } from './components/DagView';
import { MarkdownView } from './components/MarkdownView';
import { RustCrateView } from './components/RustCrateView';
import { downloadRustCrateZip } from './rustCrate/files';

type ActiveTab = 'console' | 'dag' | 'chunks' | 'markdown' | 'crate';
export type ThemeMode = 'dark' | 'light' | 'yellowish' | 'white';

const THEME_STORAGE_KEY = 'vrai_theme_mode_v1';

const THEME_OPTIONS: Array<{ id: ThemeMode; label: string; swatchClass: string }> = [
  { id: 'dark', label: 'Dark', swatchClass: 'bg-[#0b0e11] border-[#4b5563]' },
  { id: 'light', label: 'Light', swatchClass: 'bg-[#f3f5f8] border-[#94a3b8]' },
  { id: 'yellowish', label: 'Yellowish', swatchClass: 'bg-[#fdf6dc] border-[#bfa65e]' },
  { id: 'white', label: 'White', swatchClass: 'bg-[#ffffff] border-[#a1a1aa]' },
];

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'markdown', label: 'README' },
  { id: 'console', label: 'Console' },
  { id: 'dag', label: 'Commit Graph' },
  { id: 'chunks', label: 'Chunk Store' },
  { id: 'crate', label: 'Rust Crate' },
];

function loadInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'yellowish' || saved === 'white') {
      return saved;
    }
  } catch {
    // Fallback to dark theme
  }
  return 'dark';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('markdown');
  const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);
  const initialRepoRef = useRef<VraiRepoState | null>(null);
  if (initialRepoRef.current === null) {
    initialRepoRef.current = loadRepo();
  }
  const [repo, setRepo] = useState<VraiRepoState>(() => initialRepoRef.current as VraiRepoState);
  const [consoleLines, setConsoleLines] = useState<ConsoleLine[]>(() =>
    welcomeBanner(initialRepoRef.current as VraiRepoState)
  );
  const [runningScenario, setRunningScenario] = useState<string | null>(null);
  const repoRef = useRef<VraiRepoState>(repo);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme]);

  useEffect(() => {
    repoRef.current = repo;
    saveRepo(repo);
  }, [repo]);

  const handleRunCommand = (rawCmd: string) => {
    const result = executeCommand(rawCmd, repoRef.current);
    repoRef.current = result.nextState;
    setRepo(result.nextState);
    if (result.clear) {
      setConsoleLines([]);
    } else {
      setConsoleLines((prev) => [...prev, ...result.lines]);
    }
  };

  const handleRunScenario = async (scenarioId: string, commands: string[]) => {
    if (runningScenario) return;
    setRunningScenario(scenarioId);
    for (const cmd of commands) {
      await new Promise((resolve) => window.setTimeout(resolve, 260));
      handleRunCommand(cmd);
    }
    setRunningScenario(null);
  };

  const handleResetRepo = () => {
    const fresh = createInitialRepo();
    repoRef.current = fresh;
    setRepo(fresh);
    setConsoleLines(welcomeBanner(fresh));
  };

  const handleRepoChange = (next: VraiRepoState, noticeLine?: ConsoleLine) => {
    repoRef.current = next;
    setRepo(next);
    if (noticeLine) {
      setConsoleLines((prev) => [...prev, noticeLine]);
    }
  };

  const activeNavLabel = NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Console';

  return (
    <div className="min-h-screen h-screen flex flex-col bg-canvas text-ink overflow-hidden transition-colors duration-150">
      {/* Strict 3-Zone Top Bar */}
      <header className="h-14 px-5 flex items-center justify-between gap-8 bg-header border-b border-border-hairline shrink-0">
        {/* Zone 1: Single-line brand mark + wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('markdown')}
          className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-ink-strong whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terminal-green rounded"
        >
          <img
            src="/assets/aistudio/vrai_favicon_7052c79a.png"
            alt=""
            className="w-6 h-6 rounded-md object-cover shrink-0"
          />
          <span>Vrai</span>
        </button>

        {/* Zone 2: Clean single-line text navigation tabs */}
        <nav aria-label="Workspace views" className="flex items-center gap-6 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terminal-green ${
                  active
                    ? 'border-terminal-green text-ink-strong'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={downloadRustCrateZip}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-terminal-green text-accent-ink hover:bg-terminal-green-hover rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terminal-green"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Crate</span>
          </button>
        </div>
      </header>

      {/* Workspace Sub-Toolbar: Context + 4-Mode Appearance Switcher (visible on every screen) */}
      <div className="px-5 py-2 bg-surface border-b border-border-hairline flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 text-xs text-ink-muted min-w-0">
          <span className="font-medium text-ink">{activeNavLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono truncate">{repo.repoName}</span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-xs text-ink-dim hidden sm:inline">Theme</span>
          <div
            role="radiogroup"
            aria-label="Appearance mode"
            className="inline-flex items-center gap-1 p-0.5 bg-surface-raised border border-border-hairline rounded-md"
          >
            {THEME_OPTIONS.map((opt) => {
              const selected = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setTheme(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-terminal-green ${
                    selected
                      ? 'bg-canvas text-ink-strong border border-border-strong'
                      : 'border border-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-[2px] border shrink-0 ${opt.swatchClass}`}
                    aria-hidden="true"
                  />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Viewport */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {activeTab === 'console' && (
          <ConsoleView
            repo={repo}
            lines={consoleLines}
            runningScenario={runningScenario}
            onRunCommand={handleRunCommand}
            onRunScenario={handleRunScenario}
            onClearConsole={() => setConsoleLines([])}
            onResetRepo={handleResetRepo}
            onRepoChange={handleRepoChange}
          />
        )}
        {activeTab === 'dag' && (
          <DagView repo={repo} onRepoChange={(next) => handleRepoChange(next)} />
        )}
        {activeTab === 'chunks' && (
          <ChunkStoreView repo={repo} onRepoChange={(next) => handleRepoChange(next)} />
        )}
        {activeTab === 'markdown' && <MarkdownView repo={repo} />}
        {activeTab === 'crate' && <RustCrateView />}
      </main>
    </div>
  );
}

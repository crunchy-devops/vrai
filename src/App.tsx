import React, { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { executeCommand, welcomeBanner } from './engine/cli';
import { createInitialRepo, loadRepo, saveRepo } from './engine/repo';
import type { ConsoleLine, VraiRepoState } from './engine/types';
import { ChunkStoreView } from './components/ChunkStoreView';
import { ConsoleView } from './components/ConsoleView';
import { DagView } from './components/DagView';
import { RustCrateView } from './components/RustCrateView';
import { downloadRustCrateZip } from './rustCrate/files';

type ActiveTab = 'console' | 'dag' | 'chunks' | 'crate';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'console', label: 'Console' },
  { id: 'dag', label: 'Commit Graph' },
  { id: 'chunks', label: 'Chunk Store' },
  { id: 'crate', label: 'Rust Crate' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('console');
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

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#0b0e11] text-[#e6edf3] overflow-hidden">
      {/* Strict 3-Zone Top Bar */}
      <header className="h-14 px-5 flex items-center justify-between gap-8 bg-[#0e1217] border-b border-[#232a35] shrink-0">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('console')}
          className="text-lg font-bold tracking-tight text-[#f0f6fc] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Vrai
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
                className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-[#3fb950] text-[#f0f6fc]'
                    : 'border-transparent text-[#9ba6b2] hover:text-[#e6edf3]'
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
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#3fb950] text-[#0b0e11] hover:bg-[#4ec85f] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Crate</span>
          </button>
        </div>
      </header>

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
        {activeTab === 'crate' && <RustCrateView />}
      </main>
    </div>
  );
}

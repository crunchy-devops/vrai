import { base64ToBytes, blake3Hex, bytesToBase64, formatBytes, shortHash, textToBytes } from './crypto';
import {
  DEFAULT_VRIGNORE_TEXT,
  HARD_SECRET_DENYLIST,
  POLICY_TOML_TEXT,
  attachAttestation,
  checkoutCommit,
  commitWithProvenance,
  computeLineDiff,
  createEmptyRepo,
  createInitialRepo,
  evaluateFileIngestionPolicy,
  evaluatePolicyGate,
  findCommit,
  generateSyntheticBinary,
  mutateBinaryBytes,
  newWorkingCopy,
  parseVrignoreLines,
  promoteChannel,
  readFileFromCommit,
  resolveConflict,
  restorePaths,
  revertCommit,
  runBranchlessTrainingDemo,
  runFsck,
  runIgnoreTrainingDemo,
  runRagUmlReview,
  runSonarDockerScan,
  setBookmark,
  setWorkspace,
  simulateAgentConflict,
  snapshotWorkingCopy,
  tamperCommit,
  verifyAttestation,
  verifyCommitProvenance,
} from './repo';
import type {
  AttestationKind,
  ConsoleLine,
  ConsoleSegment,
  DagCommit,
  VerificationStatus,
  VraiRepoState,
} from './types';

function makeLine(...segments: ConsoleSegment[]): ConsoleLine {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    segments,
  };
}

function textLine(text: string, tone: ConsoleSegment['tone'] = 'plain'): ConsoleLine {
  return makeLine({ text, tone });
}

/** Splits a shell command line preserving quoted strings */
export function tokenizeCommand(input: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur.length > 0) {
        tokens.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0) tokens.push(cur);
  return tokens;
}

function getFlag(tokens: string[], names: string[]): string | undefined {
  for (let i = 0; i < tokens.length; i++) {
    if (names.includes(tokens[i]) && tokens[i + 1] !== undefined) {
      return tokens[i + 1];
    }
  }
  return undefined;
}

function verificationTone(v: VerificationStatus): ConsoleSegment['tone'] {
  if (v === 'passed') return 'green';
  if (v === 'failed') return 'red';
  return 'amber';
}

function verificationTag(v: VerificationStatus): string {
  if (v === 'passed') return '[VERIFIED]';
  if (v === 'failed') return '[FAILED]';
  return '[UNVERIFIED]';
}

export interface CliResult {
  nextState: VraiRepoState;
  lines: ConsoleLine[];
  clear?: boolean;
}

export const VRAI_SUBCOMMANDS = [
  'help',
  'status',
  'init',
  'snapshot',
  'commit',
  'describe',
  'amend',
  'restore',
  'revert',
  'new',
  'checkout',
  'bookmark',
  'branch',
  'workspace',
  'promote',
  'channels',
  'policy',
  'attest',
  'attestations',
  'sonar-scan',
  'rag-review',
  'training-demo',
  'ignore',
  'ignore-check',
  'ignore-demo',
  'log',
  'show',
  'diff',
  'ingest',
  'mutate',
  'chunks',
  'conflict-demo',
  'resolve',
  'verify',
  'tamper',
  'audit',
  'fsck',
  'stats',
];

export const LINUX_COMMANDS = ['ls', 'pwd', 'cat', 'echo', 'touch', 'mkdir', 'rm', 'b3sum', 'uname', 'whoami', 'date', 'clear', 'help'];

export function autocompleteInput(raw: string, state: VraiRepoState): string {
  const trimmed = raw.trimStart();
  if (!trimmed) return raw;
  const parts = trimmed.split(/\s+/);
  const last = parts[parts.length - 1];
  const filePaths = Object.keys(state.workingFiles).sort();

  if (parts.length === 1) {
    const candidates = ['vrai', ...LINUX_COMMANDS];
    const match = candidates.find((c) => c.startsWith(last) && c !== last);
    return match ?? raw;
  }

  if (parts[0] === 'vrai' && parts.length === 2) {
    const match = VRAI_SUBCOMMANDS.find((s) => s.startsWith(last));
    return match ? `vrai ${match}` : raw;
  }

  const fileMatch = filePaths.find((p) => p.startsWith(last));
  if (fileMatch) {
    parts[parts.length - 1] = fileMatch;
    return parts.join(' ');
  }
  return raw;
}

function renderAsciiDag(state: VraiRepoState, limit = 14): ConsoleLine[] {
  const commits = Object.values(state.commits)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);

  const lines: ConsoleLine[] = [];
  for (let i = 0; i < commits.length; i++) {
    const c = commits[i];
    const isHead = c.id === state.headCommitId;
    const isConflict = c.conflicts.some((cf) => !cf.resolved);
    const sigCheck = verifyCommitProvenance(state, c);

    const bookmarks = Object.entries(state.bookmarks)
      .filter(([, cid]) => cid === c.id)
      .map(([name]) => name);
    const workspaces = Object.entries(state.workspaces ?? {})
      .filter(([name, cid]) => cid === c.id && name !== 'ws:dev')
      .map(([name]) => name);
    const ptrs = [...bookmarks, ...workspaces];

    const glyph = isHead ? '@' : isConflict ? '×' : c.parents.length > 1 ? '◆' : '○';
    const glyphTone: ConsoleSegment['tone'] = isConflict
      ? 'red'
      : isHead
        ? 'green'
        : c.anonymous
          ? 'amber'
          : 'blue';

    const headerSegs: ConsoleSegment[] = [
      { text: `${glyph}  `, tone: glyphTone },
      { text: c.changeId.slice(0, 8), tone: 'blue' },
      { text: '  ', tone: 'plain' },
      { text: shortHash(c.id, 10), tone: 'muted' },
      { text: '  ', tone: 'plain' },
      { text: verificationTag(c.provenance.verification), tone: verificationTone(c.provenance.verification) },
    ];

    if (!sigCheck.valid) {
      headerSegs.push({ text: ' [BAD-SIG]', tone: 'red' });
    }
    if (isConflict) {
      headerSegs.push({ text: ' [CONFLICT]', tone: 'red' });
    }
    if (ptrs.length > 0) {
      headerSegs.push({ text: `  (${ptrs.join(', ')})`, tone: 'green' });
    }
    if (isHead) {
      headerSegs.push({ text: '  <-- working copy', tone: 'muted' });
    }

    lines.push(makeLine(...headerSegs));

    const pipe = i < commits.length - 1 ? '│  ' : '   ';
    lines.push(
      makeLine(
        { text: pipe, tone: 'muted' },
        { text: c.message, tone: c.anonymous ? 'muted' : 'plain' },
        { text: `  — ${c.provenance.agentId}`, tone: 'muted' }
      )
    );

    if (c.parents.length > 1) {
      lines.push(
        makeLine(
          { text: '├─╮  ', tone: 'muted' },
          {
            text: `parents: ${c.parents.map((p) => shortHash(p, 8)).join(' + ')}`,
            tone: 'muted',
          }
        )
      );
    } else if (i < commits.length - 1) {
      lines.push(textLine('│', 'muted'));
    }
  }
  return lines;
}

export function welcomeBanner(state: VraiRepoState): ConsoleLine[] {
  const chunks = Object.keys(state.chunks).length;
  const commits = Object.keys(state.commits).length;
  return [
    makeLine(
      { text: 'Vrai ', tone: 'green' },
      { text: '0.1.0-mvp  ', tone: 'bold' },
      { text: 'VeRsioning AI · Solo Monolith Console (Linux x86_64 simulation)', tone: 'muted' }
    ),
    textLine(
      `Store: .vrai/store.redb (in-memory + localStorage) · Key fp: ${state.keyFingerprint} · ${commits} commits · ${chunks} BLAKE3 chunks`,
      'muted'
    ),
    makeLine(
      { text: 'Type ', tone: 'muted' },
      { text: 'vrai help', tone: 'green' },
      { text: ' or click a test scenario in the right panel.', tone: 'muted' }
    ),
    textLine('', 'plain'),
  ];
}

export function executeCommand(rawInput: string, currentState: VraiRepoState): CliResult {
  const trimmed = rawInput.trim();
  const repoPathLabel = `~/${currentState.repoName}`;
  const promptLine = makeLine(
    { text: 'dev@linux', tone: 'green' },
    { text: ':', tone: 'plain' },
    { text: repoPathLabel, tone: 'blue' },
    { text: '$ ', tone: 'plain' },
    { text: rawInput, tone: 'bold' }
  );

  if (!trimmed) {
    return { nextState: currentState, lines: [promptLine] };
  }

  // Handle shell redirection: echo "content" > path  OR  echo "content" >> path
  const redirMatch = trimmed.match(/^echo\s+(["']?)(.*?)\1\s*(>>?)\s*(\S+)$/);
  if (redirMatch) {
    const [, , content, op, targetPath] = redirMatch;
    const cleanPath = targetPath.replace(/^\.\//, '');
    const draft = JSON.parse(JSON.stringify(currentState)) as VraiRepoState;
    const existing = draft.workingFiles[cleanPath];
    const nextText =
      op === '>>' && existing && existing.mode === 'text' ? `${existing.content}${existing.content.endsWith('\n') ? '' : '\n'}${content}\n` : `${content}\n`;
    const bytes = textToBytes(nextText);
    draft.workingFiles[cleanPath] = {
      path: cleanPath,
      mode: 'text',
      content: nextText,
      size: bytes.length,
      updatedAt: new Date().toISOString(),
    };
    const snap = snapshotWorkingCopy(draft, { reason: `echo > ${cleanPath}`, actor: 'human:dev' });
    if (snap.blockedPaths.length > 0) {
      const b = snap.blockedPaths[0];
      return {
        nextState: snap.state,
        lines: [
          promptLine,
          textLine(`[SECURITY BLOCK] ${b.path}: ${b.reason}`, 'red'),
          textLine(`  0 bytes written to BLAKE3 CAS · logged to immutable audit trail`, 'muted'),
        ],
      };
    }
    if (snap.ignoredPaths.length > 0) {
      const ig = snap.ignoredPaths[0];
      return {
        nextState: snap.state,
        lines: [
          promptLine,
          textLine(`[IGNORED] ${ig.path}: ${ig.reason}`, 'amber'),
        ],
      };
    }
    return {
      nextState: snap.state,
      lines: [
        promptLine,
        makeLine(
          { text: `wrote ${bytes.length} B to ${cleanPath}  `, tone: 'plain' },
          { text: `auto-snapshot -> @ ${shortHash(snap.commit.id, 10)}`, tone: 'green' }
        ),
      ],
    };
  }

  const tokens = tokenizeCommand(trimmed);
  const cmd = tokens[0];
  const args = tokens.slice(1);

  if (cmd === 'clear') {
    return { nextState: currentState, lines: [], clear: true };
  }

  if (cmd === 'pwd') {
    return { nextState: currentState, lines: [promptLine, textLine(currentState.cwd)] };
  }

  if (cmd === 'whoami') {
    return { nextState: currentState, lines: [promptLine, textLine('dev')] };
  }

  if (cmd === 'uname') {
    return {
      nextState: currentState,
      lines: [
        promptLine,
        textLine('Linux vrai-solo 6.8.0-generic #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux'),
      ],
    };
  }

  if (cmd === 'date') {
    return { nextState: currentState, lines: [promptLine, textLine(new Date().toUTCString())] };
  }

  if (cmd === 'echo') {
    return { nextState: currentState, lines: [promptLine, textLine(args.join(' '))] };
  }

  if (cmd === 'ls') {
    const showAll = args.some((a) => a.startsWith('-') && a.includes('a'));
    const showLong = args.some((a) => a.startsWith('-') && a.includes('l'));
    const entries = Object.values(currentState.workingFiles).sort((a, b) => a.path.localeCompare(b.path));
    const lines: ConsoleLine[] = [promptLine];
    if (showAll) {
      if (showLong) {
        lines.push(textLine('drwxr-xr-x  dev dev    4096 .vrai/', 'blue'));
      } else {
        lines.push(makeLine({ text: '.vrai/  ', tone: 'blue' }, { text: entries.map((e) => e.path).join('  '), tone: 'plain' }));
        return { nextState: currentState, lines };
      }
    }
    if (showLong) {
      for (const e of entries) {
        const perm = e.mode === 'dir' ? 'drwxr-xr-x' : e.mode === 'binary' ? '-rwxr-xr-x' : '-rw-r--r--';
        lines.push(
          makeLine(
            { text: `${perm}  dev dev  ${String(e.size).padStart(7)}  `, tone: 'muted' },
            { text: e.path, tone: e.mode === 'dir' ? 'blue' : e.mode === 'binary' ? 'green' : 'plain' }
          )
        );
      }
      if (!showAll && entries.length === 0) {
        lines.push(textLine('(empty directory)', 'muted'));
      }
    } else if (entries.length > 0) {
      lines.push(textLine(entries.map((e) => e.path).join('  ')));
    } else {
      lines.push(textLine('(empty directory)', 'muted'));
    }
    return { nextState: currentState, lines };
  }

  if (cmd === 'cat') {
    const path = args[0]?.replace(/^\.\//, '');
    if (!path) return { nextState: currentState, lines: [promptLine, textLine('cat: missing file operand', 'red')] };
    const f = currentState.workingFiles[path];
    if (!f) return { nextState: currentState, lines: [promptLine, textLine(`cat: ${path}: No such file`, 'red')] };
    if (f.mode === 'binary') {
      const bytes = base64ToBytes(f.content);
      const preview = Array.from(bytes.slice(0, 64))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join(' ');
      return {
        nextState: currentState,
        lines: [
          promptLine,
          textLine(`[binary artefact: ${formatBytes(f.size)} · showing first 64 bytes hex]`, 'amber'),
          textLine(preview, 'muted'),
        ],
      };
    }
    return {
      nextState: currentState,
      lines: [promptLine, ...f.content.replace(/\n$/, '').split('\n').map((l) => textLine(l))],
    };
  }

  if (cmd === 'touch') {
    const path = args[0]?.replace(/^\.\//, '');
    if (!path) return { nextState: currentState, lines: [promptLine, textLine('touch: missing file operand', 'red')] };
    const draft = JSON.parse(JSON.stringify(currentState)) as VraiRepoState;
    if (!draft.workingFiles[path]) {
      draft.workingFiles[path] = {
        path,
        mode: 'text',
        content: '',
        size: 0,
        updatedAt: new Date().toISOString(),
      };
    }
    const snap = snapshotWorkingCopy(draft, { reason: `touch ${path}`, actor: 'human:dev' });
    if (snap.blockedPaths.length > 0) {
      const b = snap.blockedPaths[0];
      return {
        nextState: snap.state,
        lines: [promptLine, textLine(`[SECURITY BLOCK] ${b.path}: ${b.reason}`, 'red')],
      };
    }
    if (snap.ignoredPaths.length > 0) {
      const ig = snap.ignoredPaths[0];
      return {
        nextState: snap.state,
        lines: [promptLine, textLine(`[IGNORED] ${ig.path}: ${ig.reason}`, 'amber')],
      };
    }
    return {
      nextState: snap.state,
      lines: [promptLine, textLine(`created ${path} (auto-snapshot @ ${shortHash(snap.commit.id, 10)})`, 'green')],
    };
  }

  if (cmd === 'mkdir') {
    const rawTarget = args.find((a) => !a.startsWith('-'))?.replace(/^\.\//, '');
    if (!rawTarget) {
      return { nextState: currentState, lines: [promptLine, textLine('mkdir: missing operand', 'red')] };
    }
    const dirPath = rawTarget.endsWith('/') ? rawTarget : `${rawTarget}/`;
    const draft = JSON.parse(JSON.stringify(currentState)) as VraiRepoState;
    draft.workingFiles[dirPath] = {
      path: dirPath,
      mode: 'dir',
      content: '',
      size: 0,
      updatedAt: new Date().toISOString(),
    };
    const snap = snapshotWorkingCopy(draft, { reason: `mkdir ${dirPath}`, actor: 'human:dev' });
    if (snap.blockedPaths.length > 0) {
      const b = snap.blockedPaths[0];
      return { nextState: snap.state, lines: [promptLine, textLine(`[SECURITY BLOCK] ${b.path}: ${b.reason}`, 'red')] };
    }
    if (snap.ignoredPaths.length > 0) {
      const ig = snap.ignoredPaths[0];
      return { nextState: snap.state, lines: [promptLine, textLine(`[IGNORED] ${ig.path}: ${ig.reason}`, 'amber')] };
    }
    return {
      nextState: snap.state,
      lines: [
        promptLine,
        textLine(`created empty directory ${dirPath} (tracked in DAG tree, 0 chunks stored @ ${shortHash(snap.commit.id, 10)})`, 'blue'),
      ],
    };
  }

  if (cmd === 'rm') {
    const path = args[0]?.replace(/^\.\//, '');
    if (!path || !currentState.workingFiles[path]) {
      return { nextState: currentState, lines: [promptLine, textLine(`rm: cannot remove '${path ?? ''}': No such file`, 'red')] };
    }
    const draft = JSON.parse(JSON.stringify(currentState)) as VraiRepoState;
    delete draft.workingFiles[path];
    const snap = snapshotWorkingCopy(draft, { reason: `rm ${path}`, actor: 'human:dev' });
    return {
      nextState: snap.state,
      lines: [promptLine, textLine(`removed ${path} (auto-snapshot @ ${shortHash(snap.commit.id, 10)})`, 'amber')],
    };
  }

  if (cmd === 'b3sum') {
    const path = args[0]?.replace(/^\.\//, '');
    if (!path || !currentState.workingFiles[path]) {
      return { nextState: currentState, lines: [promptLine, textLine(`b3sum: ${path ?? ''}: No such file`, 'red')] };
    }
    const f = currentState.workingFiles[path];
    const bytes = f.mode === 'binary' ? base64ToBytes(f.content) : textToBytes(f.content);
    const digest = blake3Hex(bytes);
    return {
      nextState: currentState,
      lines: [promptLine, makeLine({ text: digest, tone: 'blue' }, { text: `  ${path}`, tone: 'plain' })],
    };
  }

  if (cmd === 'help' || (cmd === 'vrai' && (args.length === 0 || args[0] === 'help' || args[0] === '--help' || args[0] === '-h'))) {
    return {
      nextState: currentState,
      lines: [
        promptLine,
        textLine('vrai — VeRsioning AI (local-first solo monolith CLI)', 'bold'),
        textLine(''),
        textLine('Core DAG & Working Copy (Jujutsu-style lock-free):', 'blue'),
        textLine('  vrai init [--empty] [name]        Init demo workspace, or empty repo with 0 files (--empty)'),
        textLine('  vrai status                       Show working copy @, tree hash, conflicts, and CAS summary'),
        textLine('  vrai log [--graph] [--limit N]    Render commit DAG with provenance verification tags'),
        textLine('  vrai show [ref]                   Inspect commit tree, BLAKE3 hashes, and signed provenance'),
        textLine('  vrai diff [path] [--rev REF]      Diff working copy vs parent (or diff commit REF)'),
        textLine('  vrai restore [path] [--rev REF]   Reverse edits by restoring file(s) from REF (default @^)'),
        textLine('  vrai revert [ref]                 Reverse a committed change with a signed revert commit'),
        textLine('  vrai snapshot                     Manually trigger anonymous working-copy snapshot'),
        textLine('  vrai commit -m "msg" [--agent ID] [--verify passed|failed|unverified]'),
        textLine('  vrai describe -m "new msg"        Change the commit message on @ (re-signs provenance)'),
        textLine('  vrai amend [-m "msg"]             Amend @ with working-tree edits (keeps change_id)'),
        textLine('  vrai new [ref]                    Create a fresh lock-free working copy @ on top of ref'),
        textLine('  vrai checkout <ref>               Move @ to any commit or bookmark (never detached HEAD)'),
        textLine(''),
        textLine('FastCDC Chunk Storage & Large Binaries:', 'blue'),
        textLine('  vrai ingest [.|path] [--size KB]  Ingest whole tree (incl. empty files & empty dirs) or single file'),
        textLine('  vrai mutate <path>                Patch 18 bytes inside binary & measure chunk reuse'),
        textLine('  vrai chunks <path>                List FastCDC chunk boundaries, shards, and sizes'),
        textLine('  vrai stats                        Show raw vs deduplicated vs compressed store sizes'),
        textLine(''),
        textLine('Branchless DAG & Judge-of-Law Gates (policy.toml):', 'blue'),
        textLine('  vrai policy                       Show active policy.toml quorum & SonarQube thresholds'),
        textLine('  vrai attestations [ref]           Show signed attestations[] chain & distinct role keys'),
        textLine('  vrai attest <role> [--pass|--fail] [ref]   Sign compiler|sonarqube|rag-review|human'),
        textLine('  vrai sonar-scan [ref] [--fail]    Simulate Docker SonarQube scanner (sonarsource/sonar-scanner-cli:5.0.1)'),
        textLine('  vrai rag-review [ref] [--fail]    Review diff against PO-validated Pinerung UML & patterns'),
        textLine('  vrai bookmark [name] [ref]        List or move lightweight bookmark pointers (O(1) ref)'),
        textLine('  vrai workspace [name] [ref]       List or point per-agent ws:<name> sandbox pointer'),
        textLine('  vrai channels                     Show incoming / verified / main gated channel pointers'),
        textLine('  vrai promote <channel> [ref]      Promote node through policy.toml attestation gate'),
        textLine('  vrai training-demo                Run full Option B Pinerung training-files test'),
        textLine(''),
        textLine('Ignore Rules (.vrignore), Secret Blocking & skills.md Governance:', 'blue'),
        textLine('  vrai ignore                       Show .vrignore rules, hard secret denylist & protected paths'),
        textLine('  vrai ignore-check <path>          Test whether a path is allowed, ignored, blocked, or protected'),
        textLine('  vrai ignore-demo                  Run training demo for .vrignore, secrets & skills.md governance'),
        textLine(''),
        textLine('Zero Trust Provenance & Multi-Agent Conflicts:', 'blue'),
        textLine('  vrai conflict-demo                Simulate two concurrent agents conflicting on src/auth.rs'),
        textLine('  vrai resolve <path> [ours|theirs|combined]'),
        textLine('  vrai verify [ref]                 Verify BLAKE3-Keyed provenance signature on commit'),
        textLine('  vrai tamper [ref]                 Mutate compiler status without re-signing (gate test)'),
        textLine('  vrai audit [--limit N]            Print immutable provenance audit trail'),
        textLine('  vrai fsck                         Full Merkle audit across chunks, manifests, and DAG'),
        textLine(''),
        textLine('Linux Shell Helpers:', 'blue'),
        textLine('  ls [-la]  cat <file>  echo "txt" > <file>  touch <file>  mkdir <dir>  rm <file>  b3sum <file>  clear'),
      ],
    };
  }

  if (cmd !== 'vrai') {
    return {
      nextState: currentState,
      lines: [
        promptLine,
        textLine(`bash: ${cmd}: command not found (try 'vrai help' or 'ls -la')`, 'red'),
      ],
    };
  }

  const sub = args[0];
  const rest = args.slice(1);

  switch (sub) {
    case 'init': {
      const isEmpty = rest.includes('--empty') || rest.includes('-e');
      const customName = rest.find((a) => !a.startsWith('-'));
      const fresh = isEmpty ? createEmptyRepo(customName) : createInitialRepo();
      return {
        nextState: fresh,
        lines: isEmpty
          ? [
              promptLine,
              textLine(`Initialized empty Vrai repository at ${fresh.cwd}/.vrai`, 'green'),
              textLine(`Signing key fingerprint: ${fresh.keyFingerprint} (BLAKE3-Keyed MAC)`, 'muted'),
              textLine(
                `Working copy (@): ${shortHash(fresh.headCommitId, 12)} · 0 files · 0 chunks · 1 empty root commit`,
                'muted'
              ),
              makeLine(
                { text: 'Next: ', tone: 'muted' },
                { text: 'echo "fn main() {}" > main.rs', tone: 'green' },
                { text: '  or  ', tone: 'muted' },
                { text: 'vrai ingest bin/model.bin', tone: 'green' }
              ),
            ]
          : [
              promptLine,
              textLine(`Initialized demo Vrai workspace at ${fresh.cwd}/.vrai`, 'green'),
              textLine(`Signing key fingerprint: ${fresh.keyFingerprint} (BLAKE3-Keyed MAC)`, 'muted'),
              textLine('Tip: run "vrai init --empty my-repo" for a blank repository with zero files.', 'muted'),
            ],
      };
    }

    case 'status': {
      const head = currentState.commits[currentState.headCommitId];
      const sig = verifyCommitProvenance(currentState, head);
      const chunksCount = Object.keys(currentState.chunks).length;
      const unresolved = head.conflicts.filter((c) => !c.resolved);
      const lines: ConsoleLine[] = [
        promptLine,
        makeLine(
          { text: 'Working copy (@): ', tone: 'muted' },
          { text: head.changeId.slice(0, 8), tone: 'blue' },
          { text: `  ${shortHash(head.id, 12)}  `, tone: 'plain' },
          { text: verificationTag(head.provenance.verification), tone: verificationTone(head.provenance.verification) },
          ...(!sig.valid ? [{ text: ' [BAD-SIG]', tone: 'red' as const }] : [])
        ),
        makeLine(
          { text: 'Parent commit:    ', tone: 'muted' },
          { text: head.parents.length ? head.parents.map((p) => shortHash(p, 12)).join(', ') : '(root)', tone: 'plain' }
        ),
        makeLine(
          { text: 'Tree BLAKE3:      ', tone: 'muted' },
          { text: head.treeHash, tone: 'blue' }
        ),
        makeLine(
          { text: 'CAS Objects:      ', tone: 'muted' },
          { text: `${chunksCount} unique chunks · ${Object.keys(currentState.manifests).length} manifests · ${Object.keys(currentState.commits).length} commits`, tone: 'plain' }
        ),
      ];
      if (unresolved.length > 0) {
        lines.push(textLine(''));
        lines.push(textLine(`Unresolved conflict objects (${unresolved.length}):`, 'red'));
        for (const c of unresolved) {
          lines.push(textLine(`  [CONFLICT] ${c.path}  (${c.oursLabel} vs ${c.theirsLabel})`, 'red'));
        }
        lines.push(textLine('Run: vrai resolve src/auth.rs combined', 'amber'));
      } else {
        lines.push(textLine('Conflicts:        none (lock-free working copy clean)', 'green'));
      }
      if (Object.keys(currentState.bookmarks).length > 0) {
        lines.push(
          makeLine(
            { text: 'Bookmarks:        ', tone: 'muted' },
            {
              text: Object.entries(currentState.bookmarks)
                .map(([k, v]) => `${k}=${shortHash(v, 8)}`)
                .join('  '),
              tone: 'green',
            }
          )
        );
      }
      return { nextState: currentState, lines };
    }

    case 'snapshot': {
      const snap = snapshotWorkingCopy(currentState, { reason: 'manual vrai snapshot', actor: 'human:dev' });
      return {
        nextState: snap.state,
        lines: [
          promptLine,
          textLine(
            `Snapshotted working copy -> @ ${shortHash(snap.commit.id, 12)} (${snap.changedPaths.length} changed)`,
            'green'
          ),
          ...(snap.stats.length > 0
            ? snap.stats.map((s) =>
                textLine(
                  `  ${s.path}: ${s.totalChunks} chunks (${s.reusedChunks} reused, ${s.newChunks} new, ${s.dedupPercent}% dedup)`,
                  'muted'
                )
              )
            : [textLine('  no byte changes detected; existing BLAKE3 tree reused', 'muted')]),
        ],
      };
    }

    case 'commit':
    case 'describe':
    case 'amend': {
      const head = currentState.commits[currentState.headCommitId];
      const msgFlag = getFlag(rest, ['-m', '--message']);
      const positionalMsg = rest.filter((t) => !t.startsWith('-')).join(' ');
      const msg = msgFlag ?? (positionalMsg || (sub === 'amend' ? head.message : undefined));
      if (!msg) {
        return {
          nextState: currentState,
          lines: [promptLine, textLine(`usage: vrai ${sub} -m "commit message" [--agent id] [--verify passed|failed|unverified]`, 'red')],
        };
      }
      const agentId = getFlag(rest, ['--agent', '-a']) ?? 'human:dev';
      const prompt = getFlag(rest, ['--prompt']) ?? msg;
      const vRaw = getFlag(rest, ['--verify']) as VerificationStatus | undefined;
      const verification: VerificationStatus =
        vRaw === 'passed' || vRaw === 'failed' || vRaw === 'unverified' ? vRaw : 'passed';
      const bookmark = getFlag(rest, ['--bookmark', '-b']);

      const res = commitWithProvenance(currentState, {
        message: msg,
        agentId,
        prompt,
        verification,
        bookmark,
      });
      const verb = sub === 'describe' ? 'Updated message on' : sub === 'amend' ? 'Amended' : 'Committed';
      return {
        nextState: res.state,
        lines: [
          promptLine,
          makeLine(
            { text: `${verb} `, tone: 'plain' },
            { text: shortHash(res.commit.id, 12), tone: 'blue' },
            { text: `  ${verificationTag(res.commit.provenance.verification)}  `, tone: verificationTone(res.commit.provenance.verification) },
            { text: res.commit.message, tone: 'bold' }
          ),
          textLine(`  change_id:   ${res.commit.changeId.slice(0, 8)}`, 'muted'),
          textLine(`  agent:       ${res.commit.provenance.agentId}`, 'muted'),
          textLine(`  prompt hash: ${res.commit.provenance.promptHash}`, 'muted'),
          textLine(`  signature:   ${res.commit.provenance.signature.slice(0, 32)}… (BLAKE3-Keyed)`, 'muted'),
        ],
      };
    }

    case 'restore': {
      const rev = getFlag(rest, ['--rev', '-r']) ?? '@^';
      const targetPaths: string[] = [];
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--rev' || rest[i] === '-r') {
          i++;
          continue;
        }
        if (!rest[i].startsWith('-')) targetPaths.push(rest[i]);
      }
      const res = restorePaths(currentState, targetPaths, rev);
      if (res.error || !res.target) {
        return { nextState: currentState, lines: [promptLine, textLine(res.error ?? 'restore failed', 'red')] };
      }
      return {
        nextState: res.state,
        lines: [
          promptLine,
          textLine(`Restored ${res.restored.length} path(s) from ${rev} (${shortHash(res.target.id, 10)}):`, 'green'),
          ...res.restored.slice(0, 20).map((p) => textLine(`  ${p}`, 'muted')),
        ],
      };
    }

    case 'revert': {
      const rev = rest.find((t) => !t.startsWith('-')) ?? '@';
      const agentId = getFlag(rest, ['--agent', '-a']) ?? 'human:dev';
      const res = revertCommit(currentState, rev, agentId);
      if (res.error || !res.commit) {
        return { nextState: currentState, lines: [promptLine, textLine(res.error ?? 'revert failed', 'red')] };
      }
      return {
        nextState: res.state,
        lines: [
          promptLine,
          textLine(`Reverted ${rev} -> new commit ${shortHash(res.commit.id, 12)}`, 'green'),
          textLine(`  ${res.commit.message}`, 'muted'),
        ],
      };
    }

    case 'new': {
      const parentRef = rest[0];
      const parent = parentRef ? findCommit(currentState, parentRef) : undefined;
      if (parentRef && !parent) {
        return { nextState: currentState, lines: [promptLine, textLine(`parent commit not found: ${parentRef}`, 'red')] };
      }
      const res = newWorkingCopy(currentState, parent?.id);
      return {
        nextState: res.state,
        lines: [
          promptLine,
          textLine(`Created new lock-free working copy @ ${res.commit.changeId.slice(0, 8)} (${shortHash(res.commit.id, 10)})`, 'green'),
          textLine(`Parent: ${shortHash(res.commit.parents[0], 10)}`, 'muted'),
        ],
      };
    }

    case 'checkout':
    case 'edit': {
      const targetRef = rest[0];
      if (!targetRef) {
        return { nextState: currentState, lines: [promptLine, textLine(`usage: vrai ${sub} <commit-prefix|bookmark>`, 'red')] };
      }
      const res = checkoutCommit(currentState, targetRef);
      if (res.error || !res.commit) {
        return { nextState: currentState, lines: [promptLine, textLine(res.error ?? 'error', 'red')] };
      }
      return {
        nextState: res.state,
        lines: [
          promptLine,
          textLine(`Working copy @ moved to ${shortHash(res.commit.id, 12)} (no detached HEAD)`, 'green'),
          textLine(`  ${res.commit.message}`, 'muted'),
        ],
      };
    }

    case 'log': {
      const limitStr = getFlag(rest, ['--limit', '-n']);
      const limit = limitStr ? Math.max(1, parseInt(limitStr, 10) || 14) : 14;
      return {
        nextState: currentState,
        lines: [promptLine, ...renderAsciiDag(currentState, limit)],
      };
    }

    case 'show': {
      const ref = rest[0] ?? '@';
      const commit: DagCommit | undefined = findCommit(currentState, ref);
      if (!commit) {
        return { nextState: currentState, lines: [promptLine, textLine(`commit not found: ${ref}`, 'red')] };
      }
      const sig = verifyCommitProvenance(currentState, commit);
      const lines: ConsoleLine[] = [
        promptLine,
        makeLine({ text: 'commit  ', tone: 'muted' }, { text: commit.id, tone: 'blue' }),
        makeLine({ text: 'change  ', tone: 'muted' }, { text: commit.changeId, tone: 'plain' }),
        makeLine({ text: 'tree    ', tone: 'muted' }, { text: commit.treeHash, tone: 'plain' }),
        makeLine({ text: 'author  ', tone: 'muted' }, { text: `${commit.author}  ·  ${commit.createdAt}`, tone: 'plain' }),
        makeLine({ text: 'message ', tone: 'muted' }, { text: commit.message, tone: 'bold' }),
        textLine(''),
        textLine('Signed Provenance Envelope:', 'blue'),
        textLine(`  agent_id:     ${commit.provenance.agentId}`),
        textLine(`  prompt_hash:  ${commit.provenance.promptHash}`),
        textLine(`  tool_trace:   ${commit.provenance.toolTrace.join(' -> ')}`),
        makeLine(
          { text: '  verification: ', tone: 'plain' },
          { text: verificationTag(commit.provenance.verification), tone: verificationTone(commit.provenance.verification) },
          { text: `  ${commit.provenance.compilerOutput}`, tone: 'muted' }
        ),
        makeLine(
          { text: '  signature:    ', tone: 'plain' },
          { text: sig.valid ? '[SIGNATURE OK]' : '[INVALID SIGNATURE]', tone: sig.valid ? 'green' : 'red' },
          { text: `  ${commit.provenance.signature.slice(0, 32)}…`, tone: 'muted' }
        ),
        textLine(''),
        textLine(`Files in tree (${Object.keys(commit.tree).length}):`, 'blue'),
      ];
      for (const [p, mh] of Object.entries(commit.tree).sort()) {
        const m = currentState.manifests[mh];
        lines.push(
          textLine(
            `  ${p.padEnd(22)} ${m ? formatBytes(m.totalSize).padStart(9) : '      ?'}  ${m ? `${m.chunks.length} ch` : ''}  ${mh.slice(0, 12)}`,
            'muted'
          )
        );
      }
      return { nextState: currentState, lines };
    }

    case 'diff': {
      const revFlag = getFlag(rest, ['--rev', '-r']);
      const head = revFlag ? findCommit(currentState, revFlag) : currentState.commits[currentState.headCommitId];
      if (!head) {
        return { nextState: currentState, lines: [promptLine, textLine(`revision not found: ${revFlag}`, 'red')] };
      }
      const parentId = head.parents[0];
      const parent = parentId ? currentState.commits[parentId] : undefined;
      if (!parent) {
        return { nextState: currentState, lines: [promptLine, textLine('root commit has no parent to diff against', 'muted')] };
      }
      let targetPath: string | undefined;
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--rev' || rest[i] === '-r') {
          i++;
          continue;
        }
        if (!rest[i].startsWith('-')) {
          targetPath = rest[i].replace(/^\.\//, '');
          break;
        }
      }
      const paths = targetPath
        ? [targetPath]
        : Array.from(new Set([...Object.keys(parent.tree), ...Object.keys(head.tree)])).sort();

      const lines: ConsoleLine[] = [promptLine];
      let anyDiff = false;
      for (const p of paths) {
        if (parent.tree[p] === head.tree[p]) continue;
        anyDiff = true;
        lines.push(textLine(`diff --vrai a/${p} b/${p}`, 'bold'));
        const mOld = parent.tree[p] ? currentState.manifests[parent.tree[p]] : undefined;
        const mNew = head.tree[p] ? currentState.manifests[head.tree[p]] : undefined;
        if (mOld?.mode === 'binary' || mNew?.mode === 'binary') {
          lines.push(
            textLine(
              `binary manifest ${shortHash(mOld?.manifestHash ?? 'none', 8)} -> ${shortHash(mNew?.manifestHash ?? 'none', 8)}`,
              'amber'
            )
          );
          continue;
        }
        const beforeBytes = readFileFromCommit(currentState, parent, p);
        const afterBytes = readFileFromCommit(currentState, head, p);
        const before = beforeBytes ? new TextDecoder().decode(beforeBytes) : '';
        const after = afterBytes ? new TextDecoder().decode(afterBytes) : '';
        const hunks = computeLineDiff(before, after).slice(0, 40);
        for (const h of hunks) {
          if (h.type === 'same') lines.push(textLine(`  ${h.line}`, 'muted'));
          if (h.type === 'del') lines.push(textLine(`- ${h.line}`, 'red'));
          if (h.type === 'add') lines.push(textLine(`+ ${h.line}`, 'green'));
        }
      }
      if (!anyDiff) {
        lines.push(textLine('no differences between @ and parent commit', 'muted'));
      }
      return { nextState: currentState, lines };
    }

    case 'ingest': {
      const rawArg = rest.find((a) => !a.startsWith('-'));
      const targetPath = rawArg ? rawArg.replace(/^\.\//, '') : '.';
      const kbStr = getFlag(rest, ['--size', '-s']);

      // Recursive whole-tree ingestion: files + empty files + empty directories
      if (targetPath === '.' || targetPath === './' || targetPath === '') {
        const snap = snapshotWorkingCopy(currentState, { reason: 'ingest .', actor: 'human:dev' });
        const entries = Object.values(snap.commit.tree)
          .map((mh) => snap.state.manifests[mh])
          .filter(Boolean);
        const dirEntries = entries.filter((m) => m.mode === 'dir');
        const fileEntries = entries.filter((m) => m.mode !== 'dir');
        const emptyFiles = fileEntries.filter((m) => m.totalSize === 0).length;
        const emptyDirs = dirEntries.filter(
          (d) => !entries.some((other) => other.path !== d.path && other.path.startsWith(d.path))
        ).length;
        return {
          nextState: snap.state,
          lines: [
            promptLine,
            makeLine(
              { text: 'Ingested directory tree ', tone: 'green' },
              { text: '.', tone: 'bold' },
              { text: ` into DAG snapshot @ ${shortHash(snap.commit.id, 10)}`, tone: 'plain' }
            ),
            textLine(
              `  files: ${fileEntries.length} (${emptyFiles} empty) · dirs: ${dirEntries.length} (${emptyDirs} empty)`,
              'plain'
            ),
            textLine(
              `  ignored (.vrignore): ${snap.ignoredPaths.length} · blocked (secrets): ${snap.blockedPaths.length}`,
              snap.blockedPaths.length > 0 ? 'red' : 'muted'
            ),
            textLine(`  tree BLAKE3: ${snap.commit.treeHash}`, 'blue'),
          ],
        };
      }

      const draft = JSON.parse(JSON.stringify(currentState)) as VraiRepoState;
      const existing = draft.workingFiles[targetPath];

      // Explicit empty directory path (trailing '/') or existing dir entry
      if (targetPath.endsWith('/') || existing?.mode === 'dir') {
        const dirPath = targetPath.endsWith('/') ? targetPath : `${targetPath}/`;
        draft.workingFiles[dirPath] = {
          path: dirPath,
          mode: 'dir',
          content: '',
          size: 0,
          updatedAt: new Date().toISOString(),
        };
        const snap = snapshotWorkingCopy(draft, { reason: `ingest ${dirPath}`, actor: 'human:dev' });
        if (snap.blockedPaths.length > 0) {
          const b = snap.blockedPaths[0];
          return { nextState: snap.state, lines: [promptLine, textLine(`[SECURITY BLOCK] ${b.path}: ${b.reason}`, 'red')] };
        }
        if (snap.ignoredPaths.length > 0) {
          const ig = snap.ignoredPaths[0];
          return { nextState: snap.state, lines: [promptLine, textLine(`[IGNORED] ${ig.path}: ${ig.reason}`, 'amber')] };
        }
        return {
          nextState: snap.state,
          lines: [
            promptLine,
            textLine(`Ingested directory ${dirPath} (0 chunks stored · tracked in DAG @ ${shortHash(snap.commit.id, 10)})`, 'blue'),
          ],
        };
      }

      const sizeBytes = kbStr ? Math.min(512, Math.max(16, parseInt(kbStr, 10) || 128)) * 1024 : 128 * 1024;
      let bytes: Uint8Array;
      let created = false;
      if (existing) {
        bytes = existing.mode === 'binary' ? base64ToBytes(existing.content) : textToBytes(existing.content);
      } else {
        bytes = generateSyntheticBinary(sizeBytes, targetPath);
        draft.workingFiles[targetPath] = {
          path: targetPath,
          mode: 'binary',
          content: bytesToBase64(bytes),
          size: bytes.length,
          updatedAt: new Date().toISOString(),
        };
        created = true;
      }

      const snap = snapshotWorkingCopy(draft, { reason: `ingest ${targetPath}`, actor: 'human:dev' });
      if (snap.blockedPaths.length > 0) {
        const b = snap.blockedPaths[0];
        return {
          nextState: snap.state,
          lines: [
            promptLine,
            textLine(`[SECURITY BLOCK] ${b.path}: ${b.reason}`, 'red'),
            textLine('  0 chunks stored in .vrai/objects/ · recorded in audit log', 'muted'),
          ],
        };
      }
      if (snap.ignoredPaths.length > 0) {
        const ig = snap.ignoredPaths[0];
        return {
          nextState: snap.state,
          lines: [promptLine, textLine(`[IGNORED] ${ig.path}: ${ig.reason}`, 'amber')],
        };
      }
      const mHash = snap.commit.tree[targetPath];
      const manifest = snap.state.manifests[mHash];
      if (!manifest) {
        return { nextState: snap.state, lines: [promptLine, textLine(`ingest skipped for ${targetPath}`, 'amber')] };
      }
      const stat = snap.stats.find((s) => s.path === targetPath);

      const totalComp = manifest.chunks.reduce((acc, c) => acc + (snap.state.chunks[c.hash]?.compressedSize ?? c.length), 0);
      const compPct = manifest.totalSize > 0 ? ((1 - totalComp / manifest.totalSize) * 100).toFixed(1) : '0.0';

      const lines: ConsoleLine[] = [
        promptLine,
        makeLine(
          { text: created ? `Generated & ingested ` : `Ingested `, tone: 'green' },
          { text: targetPath, tone: 'bold' },
          { text: ` (${formatBytes(manifest.totalSize)}) via FastCDC + BLAKE3`, tone: 'plain' }
        ),
        textLine(`  content BLAKE3: ${manifest.contentHash}`, 'blue'),
        textLine(`  chunks created: ${manifest.chunks.length} variable-size slices (min 1 KB, avg 4 KB, max 16 KB)`, 'plain'),
        textLine(
          `  zstd estimate:  ${formatBytes(totalComp)} on disk (${compPct}% compression savings)`,
          'muted'
        ),
      ];
      if (stat) {
        lines.push(
          textLine(
            `  deduplication:  ${stat.reusedChunks}/${stat.totalChunks} chunks reused (${stat.dedupPercent}% saved)`,
            stat.reusedChunks > 0 ? 'green' : 'muted'
          )
        );
      }
      lines.push(textLine(`  snapshot @:     ${shortHash(snap.commit.id, 12)}`, 'muted'));
      return { nextState: snap.state, lines };
    }

    case 'mutate': {
      const targetPath = rest[0]?.replace(/^\.\//, '') ?? 'bin/model.bin';
      const existing = currentState.workingFiles[targetPath];
      if (!existing) {
        return {
          nextState: currentState,
          lines: [promptLine, textLine(`file not found: ${targetPath} (run 'vrai ingest ${targetPath}' first)`, 'red')],
        };
      }
      const draft = JSON.parse(JSON.stringify(currentState)) as VraiRepoState;
      const origBytes = existing.mode === 'binary' ? base64ToBytes(existing.content) : textToBytes(existing.content);
      const patched =
        existing.mode === 'binary'
          ? mutateBinaryBytes(origBytes)
          : textToBytes(`${existing.content}\n// agent patched line\n`);

      draft.workingFiles[targetPath] = {
        ...existing,
        content: existing.mode === 'binary' ? bytesToBase64(patched) : new TextDecoder().decode(patched),
        size: patched.length,
        updatedAt: new Date().toISOString(),
      };

      const snap = snapshotWorkingCopy(draft, { reason: `mutate ${targetPath}`, actor: 'agent:optimizer-02' });
      const stat = snap.stats.find((s) => s.path === targetPath);
      const lines: ConsoleLine[] = [
        promptLine,
        textLine(`Applied 18-byte surgical mutation to ${targetPath} (size: ${formatBytes(patched.length)})`, 'amber'),
      ];
      if (stat) {
        lines.push(
          makeLine(
            { text: `FastCDC result: `, tone: 'plain' },
            { text: `${stat.reusedChunks} reused`, tone: 'green' },
            { text: ` · `, tone: 'muted' },
            { text: `${stat.newChunks} new chunk(s)`, tone: 'amber' },
            { text: ` · `, tone: 'muted' },
            { text: `${stat.dedupPercent}% bytes deduplicated`, tone: 'green' }
          )
        );
        lines.push(
          textLine(
            `  stored delta: ${formatBytes(stat.newBytes)} instead of duplicating ${formatBytes(stat.totalBytes)}`,
            'muted'
          )
        );
      }
      lines.push(textLine(`  auto-snapshot: @ ${shortHash(snap.commit.id, 12)}`, 'muted'));
      return { nextState: snap.state, lines };
    }

    case 'chunks': {
      const targetPath = rest[0]?.replace(/^\.\//, '');
      const head = currentState.commits[currentState.headCommitId];
      if (!targetPath || !head.tree[targetPath]) {
        return {
          nextState: currentState,
          lines: [promptLine, textLine(`usage: vrai chunks <tracked-file> (e.g. bin/model.bin or src/main.rs)`, 'red')],
        };
      }
      const manifest = currentState.manifests[head.tree[targetPath]];
      const lines: ConsoleLine[] = [
        promptLine,
        textLine(`FastCDC Manifest: ${targetPath} (${formatBytes(manifest.totalSize)}, ${manifest.chunks.length} chunks)`, 'bold'),
        textLine(`IDX   OFFSET     RAW       ZSTD-EST   REFS  SHARD / BLAKE3`, 'muted'),
      ];
      for (let i = 0; i < Math.min(manifest.chunks.length, 24); i++) {
        const ref = manifest.chunks[i];
        const ch = currentState.chunks[ref.hash];
        lines.push(
          makeLine(
            { text: `${String(i).padStart(3)}   `, tone: 'muted' },
            { text: `${String(ref.offset).padStart(7)}  `, tone: 'plain' },
            { text: `${formatBytes(ref.length).padStart(8)}  `, tone: 'plain' },
            { text: `${formatBytes(ch?.compressedSize ?? ref.length).padStart(9)}  `, tone: 'muted' },
            { text: `${String(ch?.refCount ?? 1).padStart(4)}  `, tone: (ch?.refCount ?? 1) > 1 ? 'green' : 'muted' },
            { text: `${ch?.shard ?? ref.hash.slice(0, 2)}/${ref.hash.slice(0, 22)}…`, tone: 'blue' }
          )
        );
      }
      if (manifest.chunks.length > 24) {
        lines.push(textLine(`… and ${manifest.chunks.length - 24} more chunks (open Chunk Store tab to visualize all)`, 'muted'));
      }
      return { nextState: currentState, lines };
    }

    case 'conflict-demo': {
      const res = simulateAgentConflict(currentState);
      return {
        nextState: res.state,
        lines: [
          promptLine,
          textLine('Spawned 2 concurrent agent branches editing src/auth.rs:', 'blue'),
          textLine(`  agent/alpha  ${shortHash(res.branchA.id, 10)}  (enforce ed25519 hardware key prefix)`, 'plain'),
          textLine(`  agent/beta   ${shortHash(res.branchB.id, 10)}  (allow federated agent:* allowlist)`, 'plain'),
          textLine(''),
          textLine(`[CONFLICT] Stored first-class conflict tree object in @ ${shortHash(res.mergeCommit.id, 10)}`, 'red'),
          textLine('Working copy remains valid and inspectable (no detached-HEAD limbo).', 'muted'),
          textLine('Inspect with: vrai status   or   cat src/auth.rs', 'muted'),
          textLine('Resolve with: vrai resolve src/auth.rs combined', 'green'),
        ],
      };
    }

    case 'resolve': {
      const path = rest[0]?.replace(/^\.\//, '') ?? 'src/auth.rs';
      const stratRaw = rest[1] ?? 'combined';
      const strategy = stratRaw === 'ours' || stratRaw === 'theirs' ? stratRaw : 'combined';
      const res = resolveConflict(currentState, currentState.headCommitId, path, strategy);
      if (res.error || !res.commit) {
        return { nextState: currentState, lines: [promptLine, textLine(res.error ?? 'error', 'red')] };
      }
      return {
        nextState: res.state,
        lines: [
          promptLine,
          textLine(`Resolved conflict on ${path} using '${strategy}' strategy`, 'green'),
          textLine(`  new verified commit: ${shortHash(res.commit.id, 12)} [VERIFIED]`, 'green'),
          textLine(`  ${res.commit.provenance.compilerOutput}`, 'muted'),
        ],
      };
    }

    case 'verify': {
      const ref = rest[0] ?? '@';
      const commit = findCommit(currentState, ref);
      if (!commit) return { nextState: currentState, lines: [promptLine, textLine(`commit not found: ${ref}`, 'red')] };
      const check = verifyCommitProvenance(currentState, commit);
      return {
        nextState: currentState,
        lines: [
          promptLine,
          makeLine(
            { text: check.valid ? '[SIGNATURE VALID] ' : '[ZERO TRUST GATE BLOCKED] ', tone: check.valid ? 'green' : 'red' },
            { text: `${shortHash(commit.id, 12)}  ${commit.message}`, tone: 'bold' }
          ),
          textLine(`  ${check.reason}`, check.valid ? 'muted' : 'red'),
          textLine(`  expected MAC: ${check.expectedSignature.slice(0, 32)}…`, 'muted'),
          textLine(`  stored MAC:   ${check.actualSignature.slice(0, 32)}…`, check.valid ? 'muted' : 'red'),
        ],
      };
    }

    case 'tamper': {
      const ref = rest[0] ?? 'main';
      const res = tamperCommit(currentState, ref);
      if (res.error || !res.commit) {
        return { nextState: currentState, lines: [promptLine, textLine(res.error ?? 'error', 'red')] };
      }
      return {
        nextState: res.state,
        lines: [
          promptLine,
          textLine(`Simulated unauthorized tamper on ${shortHash(res.commit.id, 12)}`, 'red'),
          textLine('  compilerOutput altered without updating BLAKE3-Keyed signature.', 'muted'),
          textLine(`Run 'vrai verify ${shortHash(res.commit.id, 8)}' or 'vrai fsck' to verify Zero Trust detection.`, 'amber'),
        ],
      };
    }

    case 'audit': {
      const limitStr = getFlag(rest, ['--limit', '-n']);
      const limit = limitStr ? Math.max(1, parseInt(limitStr, 10) || 12) : 12;
      const entries = currentState.auditLog.slice(0, limit);
      return {
        nextState: currentState,
        lines: [
          promptLine,
          textLine(`Immutable Audit Log (latest ${entries.length}):`, 'bold'),
          ...entries.map((e) =>
            makeLine(
              { text: `${e.timestamp.slice(11, 19)}  `, tone: 'muted' },
              { text: `[${e.action.toUpperCase().padEnd(8)}] `, tone: e.status === 'error' ? 'red' : e.status === 'warn' ? 'amber' : 'green' },
              { text: `${e.actor.padEnd(18)} `, tone: 'blue' },
              { text: e.detail, tone: 'plain' }
            )
          ),
        ],
      };
    }

    case 'fsck': {
      const report = runFsck(currentState);
      return {
        nextState: currentState,
        lines: [
          promptLine,
          textLine(
            report.ok ? '[OK] Full Merkle integrity audit passed' : '[ALERT] Integrity or signature failures detected',
            report.ok ? 'green' : 'red'
          ),
          textLine(`  chunks verified:    ${report.chunksChecked} (${report.chunksCorrupt.length} corrupt)`),
          textLine(`  manifests verified: ${report.manifestsChecked} (${report.manifestsCorrupt.length} corrupt)`),
          textLine(`  commits verified:   ${report.commitsChecked} (${report.invalidSignatures.length} bad signatures)`),
          textLine(
            `  CAS storage:        ${formatBytes(report.totalRawBytes)} raw -> ${formatBytes(report.totalCompressedBytes)} zstd-est`,
            'muted'
          ),
          ...(report.invalidSignatures.length > 0
            ? [
                textLine(
                  `  invalid commits:    ${report.invalidSignatures.map((id) => shortHash(id, 10)).join(', ')}`,
                  'red'
                ),
              ]
            : []),
        ],
      };
    }

    case 'stats': {
      const fsck = runFsck(currentState);
      let logicalBytes = 0;
      for (const commit of Object.values(currentState.commits)) {
        for (const mh of Object.values(commit.tree)) {
          logicalBytes += currentState.manifests[mh]?.totalSize ?? 0;
        }
      }
      const savings = logicalBytes > 0 ? ((1 - fsck.totalCompressedBytes / logicalBytes) * 100).toFixed(1) : '0.0';
      return {
        nextState: currentState,
        lines: [
          promptLine,
          textLine('Vrai Monolith Storage Summary:', 'bold'),
          textLine(`  Logical bytes across all commits: ${formatBytes(logicalBytes)}`),
          textLine(`  Unique BLAKE3 chunk raw bytes:    ${formatBytes(fsck.totalRawBytes)}`),
          textLine(`  Estimated zstd on-disk bytes:     ${formatBytes(fsck.totalCompressedBytes)}`),
          textLine(`  Combined CDC + zstd savings:      ${savings}%`, 'green'),
          textLine(`  Unique chunks in .vrai/objects:   ${fsck.chunksChecked}`, 'muted'),
          textLine(`  Signing key fingerprint:          ${currentState.keyFingerprint}`, 'muted'),
        ],
      };
    }

    case 'bookmark':
    case 'branch': {
      const name = rest[0];
      const ref = rest[1] ?? '@';
      const lines: ConsoleLine[] = [promptLine];
      if (sub === 'branch') {
        lines.push(
          textLine('Note: Vrai is branchless — aliasing `vrai branch` to lightweight DAG bookmarks.', 'muted')
        );
      }
      if (!name) {
        const entries = Object.entries(currentState.bookmarks);
        lines.push(textLine(`Bookmarks & Channels (${entries.length}):`, 'bold'));
        if (entries.length === 0) {
          lines.push(textLine('  (none yet — DAG nodes are anonymous until bookmarked)', 'muted'));
        } else {
          for (const [k, cid] of entries.sort()) {
            const c = currentState.commits[cid];
            lines.push(
              makeLine(
                { text: `  ${k.padEnd(16)} -> `, tone: 'green' },
                { text: `${shortHash(cid, 10)}  `, tone: 'blue' },
                { text: c ? verificationTag(c.provenance.verification) : '', tone: c ? verificationTone(c.provenance.verification) : 'muted' },
                { text: c ? `  ${c.message}` : '', tone: 'muted' }
              )
            );
          }
        }
        return { nextState: currentState, lines };
      }
      const res = setBookmark(currentState, name, ref);
      if (res.error || !res.commit) {
        return { nextState: currentState, lines: [...lines, textLine(res.error ?? 'error', 'red')] };
      }
      return {
        nextState: res.state,
        lines: [
          ...lines,
          textLine(`Bookmark "${name}" -> ${shortHash(res.commit.id, 10)} (O(1) pointer update, 0 files copied)`, 'green'),
        ],
      };
    }

    case 'workspace': {
      const name = rest[0];
      const ref = rest[1] ?? '@';
      if (!name) {
        const entries = Object.entries(currentState.workspaces ?? {});
        return {
          nextState: currentState,
          lines: [
            promptLine,
            textLine(`Agent Workspaces (${entries.length}) — shared FastCDC CAS:`, 'bold'),
            ...entries.sort().map(([k, cid]) => {
              const c = currentState.commits[cid];
              return makeLine(
                { text: `  ${k.padEnd(18)} -> `, tone: 'blue' },
                { text: `${shortHash(cid, 10)}  `, tone: 'plain' },
                { text: c ? `chg:${c.changeId.slice(0, 8)}  ` : '', tone: 'muted' },
                { text: c ? c.message : '', tone: 'muted' }
              );
            }),
          ],
        };
      }
      const res = setWorkspace(currentState, name, ref);
      if (res.error || !res.commit || !res.workspaceKey) {
        return { nextState: currentState, lines: [promptLine, textLine(res.error ?? 'error', 'red')] };
      }
      return {
        nextState: res.state,
        lines: [
          promptLine,
          textLine(
            `Workspace ${res.workspaceKey} -> ${shortHash(res.commit.id, 10)} (zero branch lock, shared chunks)`,
            'green'
          ),
        ],
      };
    }

    case 'policy': {
      return {
        nextState: currentState,
        lines: [
          promptLine,
          ...POLICY_TOML_TEXT.trimEnd().split('\n').map((line) =>
            textLine(line, line.startsWith('#') ? 'muted' : line.startsWith('[') ? 'blue' : 'plain')
          ),
        ],
      };
    }

    case 'attestations': {
      const ref = rest[0] ?? '@';
      const commit = findCommit(currentState, ref);
      if (!commit) {
        return { nextState: currentState, lines: [promptLine, textLine(`commit not found: ${ref}`, 'red')] };
      }
      const list = commit.provenance.attestations ?? [];
      const gateVerified = evaluatePolicyGate(currentState, commit, 'verified');
      const gateMain = evaluatePolicyGate(currentState, commit, 'main');
      return {
        nextState: currentState,
        lines: [
          promptLine,
          textLine(`Attestations for ${shortHash(commit.id, 12)} (tree ${shortHash(commit.treeHash, 12)}):`, 'bold'),
          ...(list.length === 0
            ? [textLine('  (no signed attestations yet — run vrai sonar-scan, vrai rag-review, or vrai attest)', 'muted')]
            : list.map((a) => {
                const okSig = verifyAttestation(currentState, commit.treeHash, a);
                return makeLine(
                  { text: `  [${a.kind.padEnd(10)}] `, tone: 'blue' },
                  { text: `${a.status.toUpperCase().padEnd(7)} `, tone: a.status === 'passed' ? 'green' : 'red' },
                  { text: `${okSig ? 'SIG-OK' : 'BAD-SIG'} `, tone: okSig ? 'green' : 'red' },
                  { text: `${a.signerId} (fp:${a.keyFingerprint.slice(0, 8)}) · `, tone: 'muted' },
                  { text: a.summary, tone: 'plain' }
                );
              })),
          textLine(''),
          textLine(
            `Gate verified: ${gateVerified.allowed ? 'PASS' : `BLOCKED (${gateVerified.reasons.join('; ')})`}`,
            gateVerified.allowed ? 'green' : 'amber'
          ),
          textLine(
            `Gate main:     ${gateMain.allowed ? 'PASS' : `BLOCKED (${gateMain.reasons.join('; ')})`}`,
            gateMain.allowed ? 'green' : 'amber'
          ),
        ],
      };
    }

    case 'attest': {
      const kindRaw = rest[0] as AttestationKind | undefined;
      if (kindRaw !== 'compiler' && kindRaw !== 'sonarqube' && kindRaw !== 'rag-review' && kindRaw !== 'human') {
        return {
          nextState: currentState,
          lines: [promptLine, textLine('usage: vrai attest <compiler|sonarqube|rag-review|human> [--pass|--fail] [ref]', 'red')],
        };
      }
      const isFail = rest.includes('--fail');
      const ref = rest.slice(1).find((a) => !a.startsWith('-')) ?? '@';
      if (kindRaw === 'sonarqube') {
        const res = runSonarDockerScan(currentState, ref, isFail);
        if (res.error || !res.attestation || !res.commit) {
          return { nextState: currentState, lines: [promptLine, textLine(res.error ?? 'error', 'red')] };
        }
        return {
          nextState: res.state,
          lines: [
            promptLine,
            textLine(`Signed sonarqube attestation on ${shortHash(res.commit.id, 10)} (fp:${res.attestation.keyFingerprint.slice(0, 8)})`, isFail ? 'red' : 'green'),
            textLine(`  ${res.attestation.summary}`, 'muted'),
          ],
        };
      }
      if (kindRaw === 'rag-review') {
        const res = runRagUmlReview(currentState, ref, isFail);
        if (res.error || !res.attestation || !res.commit) {
          return { nextState: currentState, lines: [promptLine, textLine(res.error ?? 'error', 'red')] };
        }
        return {
          nextState: res.state,
          lines: [
            promptLine,
            textLine(`Signed rag-review attestation on ${shortHash(res.commit.id, 10)} (fp:${res.attestation.keyFingerprint.slice(0, 8)})`, isFail ? 'red' : 'green'),
            textLine(`  ${res.attestation.summary}`, 'muted'),
          ],
        };
      }
      const res = attachAttestation(currentState, ref, {
        kind: kindRaw,
        status: isFail ? 'failed' : 'passed',
        summary:
          kindRaw === 'human'
            ? isFail
              ? 'PO rejected change pending fixes'
              : 'PO final approval after SonarQube OK + Pinerung UML RAG'
            : isFail
              ? 'cargo check failed'
              : 'cargo check && cargo test passed (0 warnings)',
      });
      if (res.error || !res.attestation || !res.commit) {
        return { nextState: currentState, lines: [promptLine, textLine(res.error ?? 'error', 'red')] };
      }
      return {
        nextState: res.state,
        lines: [
          promptLine,
          textLine(
            `Signed ${kindRaw}=${res.attestation.status.toUpperCase()} on ${shortHash(res.commit.id, 10)} by ${res.attestation.signerId} (fp:${res.attestation.keyFingerprint.slice(0, 8)})`,
            isFail ? 'red' : 'green'
          ),
        ],
      };
    }

    case 'sonar-scan': {
      const isFail = rest.includes('--fail');
      const ref = rest.find((a) => !a.startsWith('-')) ?? '@';
      const res = runSonarDockerScan(currentState, ref, isFail);
      if (res.error || !res.attestation || !res.commit) {
        return { nextState: currentState, lines: [promptLine, textLine(res.error ?? 'error', 'red')] };
      }
      return {
        nextState: res.state,
        lines: [
          promptLine,
          textLine(
            `$ docker run --rm --network=vrai-sonar -e SONAR_HOST_URL=http://sonarqube:9000 -v $PWD:/usr/src ${currentState.policy.scannerImage}`,
            'muted'
          ),
          textLine(`Server: ${currentState.policy.sonarImage} · Project: pinerung-vrai-training`, 'muted'),
          textLine(
            `[${res.attestation.status === 'passed' ? 'QUALITY GATE OK' : 'QUALITY GATE FAILED'}] ${res.attestation.summary}`,
            res.attestation.status === 'passed' ? 'green' : 'red'
          ),
          textLine(
            `  stored report BLAKE3: ${res.attestation.reportHash?.slice(0, 24)}… · signer fp: ${res.attestation.keyFingerprint.slice(0, 10)}`,
            'muted'
          ),
        ],
      };
    }

    case 'rag-review': {
      const isFail = rest.includes('--fail');
      const ref = rest.find((a) => !a.startsWith('-')) ?? '@';
      const res = runRagUmlReview(currentState, ref, isFail);
      if (res.error || !res.attestation || !res.commit) {
        return { nextState: currentState, lines: [promptLine, textLine(res.error ?? 'error', 'red')] };
      }
      return {
        nextState: res.state,
        lines: [
          promptLine,
          textLine(`Pinerung UML RAG Review (${currentState.policy.guidelinesSource} · PO + Team validated)`, 'blue'),
          textLine(
            `[${res.attestation.status === 'passed' ? 'APPROVED' : 'BLOCKED'}] ${res.attestation.summary}`,
            res.attestation.status === 'passed' ? 'green' : 'red'
          ),
          textLine(`  guidelinesTreeHash: ${res.attestation.guidelinesTreeHash} · signer fp: ${res.attestation.keyFingerprint.slice(0, 10)}`, 'muted'),
          textLine(`  cited rules: ${(res.attestation.ruleRefs ?? []).join(', ')}`, 'muted'),
        ],
      };
    }

    case 'channels': {
      const order = ['incoming', 'verified', 'main'] as const;
      return {
        nextState: currentState,
        lines: [
          promptLine,
          textLine('Verification-Gated Channels (policy.toml quorum):', 'bold'),
          ...order.map((ch) => {
            const cid = currentState.bookmarks[ch];
            const c = cid ? currentState.commits[cid] : undefined;
            const req = currentState.policy[ch];
            const gate = req.length === 0 ? 'open' : req.join('+');
            return makeLine(
              { text: `  ${ch.padEnd(10)}  `, tone: ch === 'main' ? 'green' : ch === 'verified' ? 'blue' : 'amber' },
              { text: cid ? shortHash(cid, 10) : '(unset)   ', tone: cid ? 'plain' : 'muted' },
              { text: `  [${gate}]`, tone: 'muted' },
              { text: c ? `  ${c.message}` : '', tone: 'plain' }
            );
          }),
        ],
      };
    }

    case 'promote': {
      const chRaw = rest[0];
      const ref = rest[1] ?? '@';
      if (chRaw !== 'incoming' && chRaw !== 'verified' && chRaw !== 'main') {
        return {
          nextState: currentState,
          lines: [promptLine, textLine('usage: vrai promote <incoming|verified|main> [commit|change-id|ws:name]', 'red')],
        };
      }
      const res = promoteChannel(currentState, chRaw, ref);
      if (res.error || !res.commit) {
        return { nextState: currentState, lines: [promptLine, textLine(res.error ?? 'blocked', 'red')] };
      }
      return {
        nextState: res.state,
        lines: [
          promptLine,
          textLine(
            `[PROMOTED] channel "${chRaw}" -> ${shortHash(res.commit.id, 10)} (quorum: ${res.report?.presentValid.join('+') || 'open'})`,
            'green'
          ),
          textLine(`  change_id: ${res.commit.changeId} · distinct signers enforced`, 'muted'),
        ],
      };
    }

    case 'training-demo': {
      const demo = runBranchlessTrainingDemo();
      return {
        nextState: demo.state,
        lines: [
          promptLine,
          textLine('Option B in Option A — Pinerung Training Project (pinerung-training)', 'bold'),
          textLine(`  Docker judge: ${demo.state.policy.sonarImage} + ${demo.state.policy.scannerImage} · UML hash: ${demo.guidelinesHash}`, 'muted'),
          textLine(''),
          textLine('1. Seeded policy.toml, Docker SonarQube, PO-validated Pinerung UML & 96 KB weights:', 'blue'),
          textLine(`   ${shortHash(demo.baseCommit.id, 10)}  4/4 distinct attestations (compiler + sonarqube + rag-review + human)`),
          textLine('2. ws:lr-tuner (blocked BEFORE human review by Judge of Law):', 'amber'),
          textLine(`   ${shortHash(demo.wsLrCommit.id, 10)}  SonarQube QG ERROR -> ${demo.lrBlockedReport.reasons.join('; ')}`, 'red'),
          textLine('3. ws:fp8-quant (FastCDC weights dedup + Judge-of-Law pass):', 'blue'),
          textLine(`   ${shortHash(demo.wsFp8Commit.id, 10)}  weights dedup: ${demo.weightsStats.dedupPercent}% (${demo.weightsStats.reusedChunks}/${demo.weightsStats.totalChunks} chunks reused)`),
          textLine(`   main before PO sign-off: BLOCKED (${demo.mainBlockedBeforeHuman.reasons.join('; ')})`, 'amber'),
          textLine('4. Product Owner signed attestation[human] -> promoted main:', 'green'),
          textLine(`   incoming -> verified -> main = ${shortHash(demo.wsFp8Commit.id, 10)} (4/4 distinct keys OK)`, 'green'),
          textLine(''),
          textLine('Inspect: vrai attestations   ·   vrai policy   ·   vrai channels   ·   vrai log --graph', 'muted'),
        ],
      };
    }

    case 'ignore': {
      const vrignoreContent = currentState.workingFiles['.vrignore']?.content ?? DEFAULT_VRIGNORE_TEXT;
      const rules = parseVrignoreLines(vrignoreContent);
      const protectedPaths = currentState.policy.protectedPaths ?? [];
      return {
        nextState: currentState,
        lines: [
          promptLine,
          textLine('Vrai 3-Layer Ingestion & Governance Policy', 'bold'),
          textLine(''),
          textLine('Layer 1 — Immutable Zero Trust Secret Denylist (cannot be overridden):', 'red'),
          textLine(`  ${HARD_SECRET_DENYLIST.join('  ')}`, 'plain'),
          textLine('  + inline content scanner: PEM private keys, SONAR_TOKEN / squ_*, sk-*, AKIA*, ghp_*', 'muted'),
          textLine(''),
          textLine(`Layer 2 — Repo .vrignore rules (${currentState.workingFiles['.vrignore'] ? 'tracked in @' : 'default ruleset'}):`, 'amber'),
          textLine(`  ${rules.join('  ')}`, 'plain'),
          textLine('  Note: large binaries (training/weights.bin, *.uml) stay tracked via FastCDC + zstd.', 'muted'),
          textLine(''),
          textLine('Layer 3 — Protected Governance Paths (edits require human PO attestation):', 'blue'),
          textLine(`  ${protectedPaths.join('  ')}`, 'plain'),
        ],
      };
    }

    case 'ignore-check': {
      const target = rest[0]?.replace(/^\.\//, '');
      if (!target) {
        return { nextState: currentState, lines: [promptLine, textLine('usage: vrai ignore-check <path>', 'red')] };
      }
      const existing = currentState.workingFiles[target];
      const res = evaluateFileIngestionPolicy(
        currentState,
        target,
        existing && existing.mode === 'text' ? existing.content : undefined
      );
      const badge =
        res.decision === 'allow'
          ? res.isProtectedGovernance
            ? '[ALLOWED · PROTECTED GOVERNANCE]'
            : '[ALLOWED]'
          : res.decision === 'ignored-vrignore'
            ? '[IGNORED · .vrignore]'
            : '[HARD BLOCKED · SECRET]';
      const tone: ConsoleSegment['tone'] =
        res.decision === 'allow'
          ? res.isProtectedGovernance
            ? 'blue'
            : 'green'
          : res.decision === 'ignored-vrignore'
            ? 'amber'
            : 'red';
      return {
        nextState: currentState,
        lines: [
          promptLine,
          makeLine({ text: `${badge} `, tone }, { text: res.path, tone: 'bold' }),
          textLine(`  ${res.reason}`, 'muted'),
        ],
      };
    }

    case 'ignore-demo': {
      const demo = runIgnoreTrainingDemo();
      return {
        nextState: demo.state,
        lines: [
          promptLine,
          textLine('Vrai Training Demo — .vrignore, Hard Secret Blocker & skills.md Governance', 'bold'),
          textLine(
            `  repo: ${demo.state.repoName} · base commit ${shortHash(demo.baseCommit.id, 10)} · skills.md hash: ${demo.skillsHash}`,
            'muted'
          ),
          textLine(''),
          textLine('1. Ephemeral build noise (.vrignore -> skipped, 0 BLAKE3 chunks stored):', 'amber'),
          ...demo.ignoredAttempts.map((r) =>
            textLine(`   [IGNORED]  ${r.path.padEnd(26)} matched "${r.matchedRule}"`, 'amber')
          ),
          textLine(''),
          textLine('2. Secret files (built-in Zero Trust denylist -> HARD BLOCKED, cannot be overridden):', 'red'),
          ...demo.blockedSecretPathAttempts.map((r) =>
            textLine(`   [BLOCKED]  ${r.path.padEnd(26)} rule "${r.matchedRule}" -> 0 bytes in CAS`, 'red')
          ),
          textLine(''),
          textLine('3. Secret token snuck inside normal code (training/train.py -> inline content scan):', 'red'),
          textLine(
            `   [BLOCKED]  ${demo.blockedSecretContentAttempt.path.padEnd(26)} ${demo.blockedSecretContentAttempt.reason}`,
            'red'
          ),
          textLine(''),
          textLine('4. Large binary ML weights (training/weights.bin -> NOT ignored, FastCDC deduplicated):', 'green'),
          textLine(
            `   [ALLOWED]  training/weights.bin        ${demo.weightsStats.dedupPercent}% dedup (${demo.weightsStats.reusedChunks}/${demo.weightsStats.totalChunks} chunks reused)`,
            'green'
          ),
          textLine(''),
          textLine('5. Agent edits protected skills/pinerung-coder/skills.md (anti-self-approval gate):', 'blue'),
          textLine(
            `   ws:trainer-01 (${shortHash(demo.tamperAttemptCommit.id, 10)}) passed compiler + sonarqube + rag-review`,
            'plain'
          ),
          textLine(
            `   verified gate BEFORE PO sign-off: [BLOCKED] ${demo.governanceBlockedReport.reasons.join('; ')}`,
            'red'
          ),
          textLine(
            `   verified gate AFTER  PO human sig: [${demo.governanceAfterHumanReport.allowed ? 'ALLOWED' : 'BLOCKED'}] (4/4 distinct signers)`,
            'green'
          ),
          textLine(''),
          textLine('Try interactively:', 'muted'),
          textLine('  echo "SONAR_TOKEN=squ_secret_99123" > .env     ·   vrai ignore-check target/app.o', 'muted'),
          textLine('  vrai ignore-check skills/pinerung-coder/skills.md  ·   vrai audit --limit 10', 'muted'),
        ],
      };
    }

    default:
      return {
        nextState: currentState,
        lines: [promptLine, textLine(`vrai: unknown subcommand '${sub}'. Try 'vrai help'.`, 'red')],
      };
  }
}

# Chapter 5: Ignore Rules (`.vrignore`), Secret Blocking, and `skills.md` Governance

When AI coding agents edit code rapidly, a version control system must solve three distinct storage problems at once:

1. **Skip noisy build artifacts** (`target/`, `node_modules/`, `*.log`) without hiding real binaries you *do* want tracked (`weights.bin`, `.uml` assets).
2. **Hard-block secrets before bytes ever enter the chunk store**—even if an agent deletes or edits `.vrignore`.
3. **Version-control agent instructions (`skills.md`, `policy.toml`, UML specs)** inside the DAG while requiring human approval whenever those governance rules change.

Vrai handles all three with a **3-layer ingestion guard**.

## 5.1 How the 3-Layer Guard Evaluates Every Path

| Layer | Scope | Can `.vrignore` Override? | Action |
| :--- | :--- | :--- | :--- |
| **Layer 1: Hard Secret Denylist** | `.vrai/**`, `.env`, `.env.*`, `*.key`, `*.pem`, `*.p12`, `*id_rsa*`, `*secret*`, `*credentials*`, `sonar-token.txt` | **No (immutable)** | Blocked before CAS write |
| **Layer 2: Inline Secret Content Scanner** | Private key PEM headers (`-----BEGIN ... PRIVATE KEY-----`), Sonar tokens (`squ_...`), AWS keys (`AKIA...`), GitHub PATs (`ghp_...`) | **No (immutable)** | Blocked before CAS write |
| **Layer 3: Repo-Tracked `.vrignore`** | Project rules such as `target/`, `node_modules/`, `__pycache__/`, `.scannerwork/`, `*.log`, `*.tmp`, `*.o` | Yes (repo-tracked) | Silently skipped |

## 5.2 Basic Test 13: Verify `.vrignore` Filtering and Secret Blocking

Create a `.vrignore` file alongside ephemeral build outputs, secret files, and a source file with an accidentally hardcoded token:

```bash
cd ~/vrai-lab

cat <<'EOF' > .vrignore
# Ephemeral build caches and logs
target/
node_modules/
__pycache__/
.scannerwork/
*.log
*.tmp
EOF

# Ephemeral artifacts (should be ignored)
mkdir -p target
printf 'compiled artifact\n' > target/app.bin
printf '2027-01-01 INFO boot\n' > debug.log

# Secrets (must be hard-blocked)
printf 'DATABASE_URL=postgres://admin:supersecret@db/app\n' > .env
printf 'SONAR_TOKEN=squ_9f8a7b6c5d4e3f2a1b0c\n' > src/leaked_config.txt
```

Run `vrai status` first to preview what Vrai sees:

```bash
vrai status
```

Expected output:

```text
WORK:   uncommitted changes vs HEAD:
  A  .vrignore
BLOCKED (secrets): .env, src/leaked_config.txt
```

Now run `vrai ingest .`:

```bash
vrai ingest .
```

Expected output:

```text
Ingested . -> 5 files (1 empty), 5 dirs (2 empty)
  ignored (.vrignore): debug.log, target/
  BLOCKED (secrets):   .env, src/leaked_config.txt
```

Confirm neither `.env` nor `src/leaked_config.txt` enters the commit when you snapshot:

```bash
vrai commit -m "chore: add .vrignore and verify secret guard"
vrai show @
```

You will see `.vrignore` tracked in the commit tree, while `target/`, `debug.log`, `.env`, and `src/leaked_config.txt` are completely absent from both the commit tree and `.vrai/objects/`.

Clean up the simulated leaked files from your sandbox when finished:

```bash
rm -f .env src/leaked_config.txt debug.log
rm -rf target
```

## 5.3 Basic Test 14: Tracking and Governing `skills.md`

AI coding skills (such as `skills/pinerung-coder/skills.md`) directly control how an agent writes code, runs tests, and obeys architecture constraints. Storing them inside Vrai's DAG gives you:

- **Exact behavioral provenance**: Every commit records the exact BLAKE3 hash of the `skills.md` instructions active at that moment.
- **Protected governance escalation**: Paths listed under `[governance].protected_paths` in `policy.toml` (`policy.toml`, `.vrignore`, `docs/pinerung-uml/`, `skills/`) require a signed **`human` (Product Owner)** attestation before promoting to `verified` or `main`.

Test tracking a skill definition in your lab repository:

```bash
mkdir -p skills/pinerung-coder
cat <<'EOF' > skills/pinerung-coder/skills.md
# Pinerung Coder Skill

- Always run `cargo test --workspace` before committing.
- Never bypass SonarQube quality-gate thresholds.
- Follow `docs/pinerung-uml/patterns.md`.
EOF

vrai commit -m "docs: add pinerung-coder agent skill"
vrai attest human @ --status passed --signer human:product-owner -s "PO approved skill definition"
vrai verify @
```

Expected output:

```text
Verify 7c31e9a4b02d (change 4e18a2f7) -> [VALID]
  signature=OK  tree_hash=OK  manifests=OK  chunks=OK
  attestations: 1 valid, 0 invalid
```

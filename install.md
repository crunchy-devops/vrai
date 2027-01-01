# Installing Vrai on Linux

This guide covers building and installing the **Vrai (VeRsioning AI)** solo-monolith Rust MVP (`vcs-core` + `vrai-cli`) from the exported `vrai-rust-mvp.zip` workspace on Linux.

## 1. Prerequisites

- **Linux x86_64 or arm64** (Ubuntu, Debian, Fedora, Arch, Alpine, WSL2)
- **Rust toolchain** (1.75 or newer, 2021 edition) via `rustup`
- **C toolchain & headers** (`gcc`/`clang`, `pkg-config`, `libzstd-dev` or bundled build via `zstd-sys`)

Install system packages on Debian/Ubuntu:

```bash
sudo apt update
sudo apt install -y build-essential pkg-config curl unzip
```

Install Rust if not already installed:

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"
rustc --version
cargo --version
```

## 2. Get the Rust Source Bundle (`vrai-rust-mvp.zip`)

In Rust, a **crate** is simply a software package or project. You export the Vrai Rust crate from the Vrai web app:

1. **Open or start the Vrai web app**:
   - **Hosted preview**: Open the Vrai app directly in your browser preview pane.
   - **Local machine (requires Node.js)**: From the web app project folder, run:
     ```bash
     npm install
     npm run dev
     ```
     Then open `http://localhost:3000` in your browser.
2. **Download the crate**:
   - Click the green **Download Crate** button in the top-right corner of the header bar (or click the download icon inside the **Rust Crate** tab).
   - Your browser will save **`vrai-rust-mvp.zip`**, which contains the Rust source code (`crates/vcs-core`, `crates/vrai-cli`), tests, `policy.toml`, Docker SonarQube files, and Pinerung UML rules.

Unpack the zip file and run the test suite:

```bash
unzip vrai-rust-mvp.zip
cd vrai-rust-mvp
cargo test --workspace
```

## 3. Build and Install the `vrai` Binary

Compile the optimized release binary:

```bash
cargo build --release --bin vrai
```

Install it for your current user (`~/.local/bin`):

```bash
mkdir -p ~/.local/bin
cp target/release/vrai ~/.local/bin/vrai
chmod +x ~/.local/bin/vrai
```

Ensure `~/.local/bin` is on your `PATH` (add this line to `~/.bashrc` or `~/.zshrc` if needed):

```bash
export PATH="$HOME/.local/bin:$PATH"
```

Or install system-wide:

```bash
sudo install -m 0755 target/release/vrai /usr/local/bin/vrai
```

Confirm installation:

```bash
vrai --help
```

## 4. Create Your First Empty Repository

```bash
mkdir ~/my-project && cd ~/my-project
vrai init
vrai status
```

`vrai init` creates:

- `.vrai/store.redb` — embedded ACID B-tree for commits, manifests, refs, and audit logs
- `.vrai/objects/` — sharded BLAKE3 content-addressable chunk store (`<2-hex>/<hash>.zst`)
- `.vrai/signing.key` — local Ed25519 private signing key for commit provenance

> Keep `.vrai/signing.key` private and out of shared remotes.

## 5. Basic Linux Workflow

```bash
# Ingest the whole working tree (nested files, empty files, and empty directories; no workspace needed)
vrai ingest .

# Or ingest a single file or directory
vrai ingest ./model.bin
vrai ingest ./empty-dir/

# Snapshot the working tree and create a signed commit with Zero Trust provenance
vrai commit -m "feat: add initial model" --agent human:dev --verify passed

# Check modified / added / deleted files and quick line diffs
vrai status
vrai diff                    # diff working tree vs HEAD
vrai diff src/main.rs        # diff a single file
vrai diff --rev @            # diff a commit against its parent

# Reverse changes (uncommitted or already committed)
vrai restore src/main.rs     # discard uncommitted edit to one file (back to HEAD)
vrai restore .               # discard all uncommitted edits
vrai restore src/main.rs --rev @^   # restore file from previous commit
vrai revert @                # revert the last commit cleanly (creates a signed revert commit)

# Amend edits or change the commit message on HEAD
vrai describe -m "feat: clearer commit message"   # reword HEAD & re-sign (keeps change_id)
vrai amend                                        # fold working edits into HEAD (keeps message)
vrai amend -m "feat: updated message"             # fold working edits + update message

# Validate a change cryptographically & attach attestations
vrai verify @                                     # verify Ed25519 signature, tree hash & chunks
vrai attest compiler @ --status passed -s "cargo test ok"
vrai attest human @ --status passed -s "PO approved"
vrai show @                                       # inspect commit metadata, files & attestations

# Inspect the DAG, audit trail, and full integrity
vrai log --graph
vrai audit --limit 10
vrai fsck
```

## 6. Run Pinerung SonarQube Docker Stack (Judge of Law)

The exported `vrai-rust-mvp.zip` workspace ships with the exact Docker container versions used in the Pinerung project:

- **Server**: `sonarqube:10.6-community`
- **Scanner**: `sonarsource/sonar-scanner-cli:5.0.1`
- **Config files**: `docker-compose.sonarqube.yml`, `sonar-project.properties`, `policy.toml`, and `docs/pinerung-uml/`

Start the local SonarQube server:

```bash
docker compose -f docker-compose.sonarqube.yml up -d sonarqube
```

Wait for the health check to pass, open `http://localhost:9000`, sign in with default credentials (`admin` / `admin`), set a new password, and generate a project token for `pinerung-vrai-training`.

Run the containerized scanner against your repository:

```bash
export SONAR_TOKEN="squ_your_token_here"
docker compose -f docker-compose.sonarqube.yml --profile scan run --rm sonar-scanner
```

The quality gate thresholds enforced in `policy.toml` require `bugs = 0`, `vulnerabilities = 0`, `security_hotspots = 0`, `coverage >= 80.0%`, `duplication <= 3.0%`, and `quality_gate = "OK"` before any change escalates for Product Owner `human` sign-off.

### Run the Multi-Attestation Training Test

```bash
cargo test --test branchless_training
```

This verifies:
- FastCDC chunk reuse across `training/weights.bin` variants
- Distinct Ed25519 keys per role (`compiler`, `sonarqube`, `rag-review`, `human`)
- Blocking `verified` on a failing SonarQube gate before human review
- Blocking `main` until PO-validated Pinerung UML review and final `human` attestation are attached

## 7. Quick Rebuild After `git pull`, Updating, or Uninstalling

Use the bundled Ubuntu rebuild script to pull, rebuild incrementally (keeping `target/` warm), and atomically replace `~/.local/bin/vrai`:

```bash
chmod +x scripts/rebuild-vrai.sh
./scripts/rebuild-vrai.sh          # git pull + incremental release build + install
./scripts/rebuild-vrai.sh --fast   # git pull + fast incremental debug build
./scripts/rebuild-vrai.sh --test   # git pull + cargo test --workspace + release build
```

It works both inside an extracted `vrai-rust-mvp` folder and directly inside the web-app git repo (where there is no root `Cargo.toml`): in the web-app repo it auto-syncs `src/rustCrate/files.ts` into `~/.cache/vrai-rust-mvp` (only writing changed files so `target/` stays warm), or you can pass `--crate-dir /path/to/vrai-rust-mvp`. It also auto-enables `sccache` and `clang` + `mold` if installed on the VM. Override the target directory with `--install-dir /usr/local/bin` (or `INSTALL_DIR=/usr/local/bin`).

To uninstall:

```bash
rm -f ~/.local/bin/vrai
# or, if installed system-wide:
sudo rm -f /usr/local/bin/vrai
```

## Troubleshooting

- **`error: linker 'cc' not found`**: Install `build-essential` (Debian/Ubuntu) or `gcc` (Fedora/Arch).
- **zstd compile error**: Install `pkg-config` and `libzstd-dev` (`sudo apt install -y pkg-config libzstd-dev`).
- **`vrai: command not found`**: Check `echo $PATH` and confirm `~/.local/bin` (or `/usr/local/bin`) is listed.
- **SonarQube exits during startup on Linux**: Raise `vm.max_map_count` (`sudo sysctl -w vm.max_map_count=262144`) so Elasticsearch boots cleanly.
- **`npm error code ERESOLVE` (esbuild / vite) when running `npm install`**: Make sure `package.json` has `"esbuild": "^0.28.0"` (matching `vite@8.4.6` and `tsx@4.21.0`), or on an older copy run `npm install --legacy-peer-deps` before `npm run dev`.


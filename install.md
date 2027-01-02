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

## 8. CrowdSec Management & Hardening (Ubuntu Testing VM)

When running Vrai, AI coding agents, and the Docker SonarQube server on an Ubuntu VM (especially if SSH or SonarQube is reachable over a LAN or public IP), **CrowdSec** provides collaborative intrusion detection and automated firewall blocking for brute-force logins, port scans, and HTTP exploit attempts.

### 8.1 Install CrowdSec & Firewall Bouncer on Ubuntu

```bash
# Add the official CrowdSec APT repository and install the Security Engine
curl -s https://install.crowdsec.net | sudo sh
sudo apt update
sudo apt install -y crowdsec

# Install the firewall remediation bouncer (Ubuntu 22.04/24.04 uses nftables)
sudo apt install -y crowdsec-firewall-bouncer-nftables
# On older iptables-based VMs, use:
# sudo apt install -y crowdsec-firewall-bouncer-iptables
```

Verify both services are active and registered:

```bash
sudo systemctl status crowdsec crowdsec-firewall-bouncer --no-pager
sudo cscli bouncers list
```

### 8.2 Install Recommended Hub Collections

```bash
sudo cscli hub update
sudo cscli collections install \
  crowdsecurity/linux \
  crowdsecurity/sshd \
  crowdsecurity/base-http-scenarios \
  crowdsecurity/http-cve

# Optional: if SonarQube sits behind Nginx or Caddy on the same VM
# sudo cscli collections install crowdsecurity/nginx
# sudo cscli collections install crowdsecurity/caddy

sudo systemctl reload crowdsec
sudo cscli collections list
```

### 8.3 Allowlist Local, Docker, and CI/Agent Subnets (Prevent Self-Bans)

Add an allowlist so automated `sonar-scanner` runs, Docker bridge traffic, and your local admin IP are never banned during testing:

```bash
sudo tee /etc/crowdsec/parsers/s02-enrich/vrai-whitelist.yaml >/dev/null <<'EOF'
name: local/vrai-whitelist
description: "Allowlist localhost, private Docker bridges, and Vrai CI/SonarQube runners"
whitelist:
  reason: "Vrai testing VM & SonarQube internal traffic"
  ip:
    - "127.0.0.1"
    - "::1"
    # Add your workstation or CI runner IP if remote:
    # - "203.0.113.10"
  cidr:
    - "10.0.0.0/8"
    - "172.16.0.0/12"
    - "192.168.0.0/16"
EOF

sudo cscli explain --log "test" --type syslog >/dev/null 2>&1 || true
sudo systemctl reload crowdsec
```

### 8.4 Configure Log Acquisition for SSH, Docker & SonarQube

Create a dedicated acquisition file watching systemd SSH logs and SonarQube logs (adjust the log path if you mount SonarQube logs elsewhere or front it with a reverse proxy):

```bash
sudo tee /etc/crowdsec/acquis.d/vrai-sonarqube.yaml >/dev/null <<'EOF'
---
# SSH authentication events via systemd journal
source: journalctl
journalctl_filter:
  - "_SYSTEMD_UNIT=ssh.service"
labels:
  type: syslog
---
# Optional: Nginx reverse-proxy access logs in front of SonarQube (:9000)
# filenames:
#   - /var/log/nginx/sonarqube.access.log
#   - /var/log/nginx/sonarqube.error.log
# labels:
#   type: nginx
---
# Optional: SonarQube container stdout/stderr via Docker engine
# source: docker
# container_name:
#   - vrai-sonarqube
# labels:
#   type: syslog
EOF

sudo systemctl reload crowdsec
sudo cscli metrics
```

> **Binding SonarQube Safely:** Keep port `9000` bound to localhost (`127.0.0.1:9000:9000`) when running locally, or expose it only through TLS behind a reverse proxy protected by CrowdSec. Never commit CrowdSec bouncer API keys or Console enrollment keys into Vrai—store them in `/etc/crowdsec/` or ignored environment variables.

### 8.5 Day-to-Day CrowdSec Management (`cscli`)

```bash
# Inspect active bans / decisions
sudo cscli decisions list

# Manually ban or unban an IP
sudo cscli decisions add --ip 198.51.100.42 --duration 4h --reason "manual test ban"
sudo cscli decisions delete --ip 198.51.100.42

# Review triggered security alerts & drill into one event
sudo cscli alerts list
sudo cscli alerts inspect <ALERT_ID>

# Verify parser/bucket/bouncer health and throughput
sudo cscli metrics

# Check bouncer API connectivity and firewall rules
sudo cscli bouncers list
sudo nft list table ip crowdsec

# Keep detection scenarios and parsers updated
sudo cscli hub update
sudo cscli hub upgrade
sudo systemctl reload crowdsec
```

### 8.6 Optional: Enroll in the CrowdSec Console Dashboard

If you manage multiple Vrai testing VMs or CI runners, enroll the instance with your CrowdSec Console key (from `app.crowdsec.net`—never commit the key to Git/Vrai):

```bash
export CROWDSEC_ENROLL_KEY="your_enrollment_key_here"
sudo cscli console enroll "$CROWDSEC_ENROLL_KEY"
sudo systemctl restart crowdsec
```

### 8.7 Uninstall CrowdSec (If Needed)

```bash
sudo apt remove --purge -y crowdsec-firewall-bouncer-nftables crowdsec
sudo rm -rf /etc/crowdsec /var/lib/crowdsec
```

## 9. HTTPS Access with ngrok (Ubuntu Testing VM)

When testing the Vrai web console (`:3000`) or local SonarQube (`:9000`) on an Ubuntu VM without configuring a domain, TLS certificates, or opening router/firewall ports, **ngrok** creates an outbound TLS tunnel with an automatic `https://` endpoint.

### 9.1 Install ngrok on Ubuntu

```bash
curl -sSL https://ngrok-agent.s3.amazonaws.com/ngrok.asc \
  | sudo tee /etc/apt/trusted.gpg.d/ngrok.asc >/dev/null
echo "deb https://ngrok-agent.s3.amazonaws.com buster main" \
  | sudo tee /etc/apt/sources.list.d/ngrok.list >/dev/null
sudo apt update
sudo apt install -y ngrok
ngrok version
```

### 9.2 Configure Your Authtoken Safely

Copy your authtoken from the [ngrok Dashboard](https://dashboard.ngrok.com/get-started/your-authtoken) and save it in your user config (`~/.config/ngrok/ngrok.yml`)—never commit it inside a Vrai repository:

```bash
export NGROK_AUTHTOKEN="your_ngrok_authtoken_here"
ngrok config add-authtoken "$NGROK_AUTHTOKEN"
chmod 600 ~/.config/ngrok/ngrok.yml
```

### 9.3 Start an Instant HTTPS Tunnel

**Expose the Vrai web console (`http://127.0.0.1:3000`):**

```bash
# Rewrite the Host header so Vite accepts requests coming through the ngrok HTTPS URL
ngrok http --host-header=rewrite 127.0.0.1:3000
```

**Expose local SonarQube (`http://127.0.0.1:9000`):**

```bash
ngrok http 127.0.0.1:9000
```

**Use your static ngrok domain (free tier includes one reserved domain):**

```bash
ngrok http --url=your-subdomain.ngrok-free.app --host-header=rewrite 127.0.0.1:3000
```

ngrok prints the live `https://...` forwarding URL in the terminal and exposes a local request inspector at `http://127.0.0.1:4040`.

### 9.4 Multi-Tunnel Config (Vrai Web + SonarQube Together)

Free ngrok accounts allow one running agent session, so define multiple tunnels inside `~/.config/ngrok/ngrok.yml` and start them together:

```bash
cat >> ~/.config/ngrok/ngrok.yml <<'EOF'

tunnels:
  vrai-web:
    proto: http
    addr: 127.0.0.1:3000
    host_header: rewrite
    # Optional: pin your reserved static domain
    # domain: your-subdomain.ngrok-free.app
  sonarqube:
    proto: http
    addr: 127.0.0.1:9000
EOF
```

Start all configured tunnels (or a single named tunnel):

```bash
ngrok start --all
# Or only one tunnel:
ngrok start vrai-web
```

Retrieve the active HTTPS URLs programmatically from the local ngrok API:

```bash
curl -s http://127.0.0.1:4040/api/tunnels | grep -o '"public_url":"https://[^"]*"'
```

### 9.5 Access Control & Security Notes

- **Protect exposed endpoints**: Add authentication when exposing dev tools over the internet, for example:
  ```bash
  ngrok http --host-header=rewrite --basic-auth="vrai:change-this-strong-password" 127.0.0.1:3000
  ```
  Or attach an ngrok Traffic Policy (`--traffic-policy-file`) to enforce OAuth or IP allowlists (`restrict-ips`) at the ngrok edge.
- **Keep local services bound to loopback**: Bind Vite and SonarQube to `127.0.0.1` so they are unreachable directly from public interfaces.
- **Interaction with CrowdSec**: Because ngrok forwards traffic through the local agent from `127.0.0.1`, the host-level `crowdsec-firewall-bouncer` will not block remote client IPs traversing an ngrok tunnel. Restrict remote callers with ngrok Basic Auth / OAuth / IP Traffic Policy, and close the tunnel when testing finishes.
- **Never commit secrets**: Keep `~/.config/ngrok/ngrok.yml` outside any Vrai repo and never hardcode `NGROK_AUTHTOKEN` in scripts or tracked configs.

### 9.6 Optional: Run ngrok as a Background `systemd` Service

```bash
# Register and start the systemd unit using your config
sudo ngrok service install --config "$HOME/.config/ngrok/ngrok.yml"
sudo ngrok service start

# Manage lifecycle & inspect logs
sudo systemctl status ngrok --no-pager
sudo journalctl -u ngrok -n 50 --no-pager
sudo ngrok service stop
```

### 9.7 Uninstall ngrok (If Needed)

```bash
sudo ngrok service stop 2>/dev/null || true
sudo ngrok service uninstall 2>/dev/null || true
sudo apt remove --purge -y ngrok
rm -rf ~/.config/ngrok
```

## 10. Run the Vrai Web Interface with Docker

The repository includes a multi-stage `Dockerfile`, unprivileged `nginx.conf`, `.dockerignore`, and hardened `docker-compose.yml` to run the Vrai web console without installing Node.js on the host VM.

### 10.1 Build and Start with Docker Compose

Copy `.env.example` to `.env` and fill in `NGROK_AUTHTOKEN` and `NGROK_DOMAIN` (or pass `vrai-web` to run only the web interface):

```bash
cp .env.example .env && chmod 600 .env
docker compose up -d --build
# Or only the web interface (no ngrok):
# docker compose up -d --build vrai-web
docker compose ps
```

Open `http://127.0.0.1:8080` (or verify health with `curl -sf http://127.0.0.1:8080/healthz`).

The container runs as non-root (`nginxinc/nginx-unprivileged:1.27-alpine`) with a read-only root filesystem, dropped Linux capabilities, and `127.0.0.1:8080` binding by default.

Optional host/port overrides:

```bash
# Listen on a different port
VRAI_WEB_PORT=3000 docker compose up -d

# Listen on all LAN interfaces (only recommended behind firewall/CrowdSec)
VRAI_WEB_BIND=0.0.0.0 docker compose up -d
```

### 10.2 Rebuild, Logs, and Stop

```bash
# After git pull, rebuild and restart the container
git pull && docker compose up -d --build

# Follow nginx logs or stop the service
docker compose logs -f vrai-web
docker compose down
```

### 10.3 Standalone `docker build` / `docker run`

```bash
docker build -t vrai-web:local .
docker run -d --name vrai-web --restart unless-stopped \
  -p 127.0.0.1:8080:8080 \
  --read-only \
  --tmpfs /tmp:uid=101,gid=101,mode=1777 \
  --tmpfs /var/cache/nginx:uid=101,gid=101,mode=0755 \
  --security-opt no-new-privileges:true \
  --cap-drop ALL \
  vrai-web:local
```

### 10.4 Expose the Docker Web Interface via the Hardened `ngrok` Container

`docker-compose.yml` includes a companion `ngrok` container (`vrai-ngrok`, pinned to `ngrok/ngrok:3`) that waits for `vrai-web` to pass its health check and forwards your reserved HTTPS domain directly to `http://vrai-web:8080` over the internal Docker network.

The built-in ngrok **Traffic Policy** enforces:
- **HTTP Basic Auth via ngrok Vault** (`secrets.get('vrai', 'NGROK_BASIC_AUTH')` — encrypted at rest, never stored in `.env` or YAML; value format `username:password`, password 8–128 characters)
- **Per-IP rate limiting** (`60` requests / `60s` sliding window before auth checks)
- **Read-only HTTP methods** (`405` for anything other than `GET`/`HEAD`/`OPTIONS`)
- **HSTS** (`Strict-Transport-Security`) at the HTTPS edge
- Optional commented **`restrict-ips`** allowlist block inside `docker-compose.yml`

`nginx.conf` also enforces a strict **Content-Security-Policy** (`script-src 'self'`, `object-src 'none'`, `default-src 'none'`), `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, dotfile blocking, and repeats all security headers in every `location` block so nginx inheritance never drops them.

1. Store `NGROK_BASIC_AUTH` inside **ngrok Vault** (once, via the ngrok Dashboard under *Vaults & Secrets* or via CLI using an API key):
   ```bash
   # Create the vault (note the returned vault ID)
   ngrok api vaults create --name "vrai" --description "Vrai console credentials"

   # Store the Basic Auth pair as "username:password" (password 8-128 chars)
   export NGROK_VAULT_ID="vault_your_id_here"
   ngrok api secrets create \
     --name "NGROK_BASIC_AUTH" \
     --value "vrai:your_strong_8plus_char_password" \
     --vault-id "$NGROK_VAULT_ID"
   ```
   > If you prefer to keep only the password in the vault, change the credential line in `docker-compose.yml` to `"vrai:$${secrets.get('vrai', 'NGROK_BASIC_AUTH')}"`. Rotating the secret in ngrok Vault takes effect immediately without rebuilding or restarting the container.

2. Create a local `.env` file (already gitignored—never commit `NGROK_AUTHTOKEN`):
   ```bash
   cp .env.example .env
   # Edit .env and set:
   # NGROK_AUTHTOKEN="your_real_authtoken"
   # NGROK_DOMAIN="your-subdomain.ngrok-free.app"
   # Optional overrides (defaults shown):
   # NGROK_VAULT_NAME="vrai"
   # NGROK_BASIC_AUTH_SECRET="NGROK_BASIC_AUTH"
   chmod 600 .env
   ```
3. Start both containers together (requires Docker Compose v2.24+ for inline `configs.content`):
   ```bash
   docker compose up -d --build
   docker compose logs -f ngrok
   ```
   Open `https://<your-subdomain.ngrok-free.app>` for the Vrai web interface, or inspect requests locally at `http://127.0.0.1:4040`.

To run **only** the web interface without ngrok:

```bash
docker compose up -d --build vrai-web
```

> **Note:** The web console persists its simulated repository inside browser `localStorage`, so recreating the container does not require any Docker data volume.

## Troubleshooting

- **`error: linker 'cc' not found`**: Install `build-essential` (Debian/Ubuntu) or `gcc` (Fedora/Arch).
- **zstd compile error**: Install `pkg-config` and `libzstd-dev` (`sudo apt install -y pkg-config libzstd-dev`).
- **`vrai: command not found`**: Check `echo $PATH` and confirm `~/.local/bin` (or `/usr/local/bin`) is listed.
- **SonarQube exits during startup on Linux**: Raise `vm.max_map_count` (`sudo sysctl -w vm.max_map_count=262144`) so Elasticsearch boots cleanly.
- **CrowdSec bouncer not blocking traffic**: Confirm `sudo cscli bouncers list` shows a valid last-pull timestamp, check `sudo journalctl -u crowdsec-firewall-bouncer -n 50`, and ensure `crowdsec-firewall-bouncer-nftables` matches your VM firewall backend.
- **Accidentally locked out of your own IP by CrowdSec**: From the VM console run `sudo cscli decisions delete --ip <YOUR_IP>` and add it to `/etc/crowdsec/parsers/s02-enrich/vrai-whitelist.yaml`, then `sudo systemctl reload crowdsec`.
- **Vite shows `Blocked request. This host is not allowed` over ngrok**: Start ngrok with `--host-header=rewrite` (or set `host_header: rewrite` in `~/.config/ngrok/ngrok.yml`).
- **`ERR_NGROK_108` (simultaneous agent session limit)**: Stop other running ngrok instances and launch both tunnels from one agent via `ngrok start --all`.
- **SonarQube OAuth/redirect URLs mismatch behind ngrok**: Set **Server base URL** under *Administration → Configuration → General* in SonarQube to your active `https://` ngrok domain.
- **`npm error code ERESOLVE` (esbuild / vite) when running `npm install`**: Make sure `package.json` has `"esbuild": "^0.28.0"` (matching `vite@8.4.6` and `tsx@4.21.0`), or on an older copy run `npm install --legacy-peer-deps` before `npm run dev`.

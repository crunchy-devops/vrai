# Chapter 4: Zero Trust Validation, Attestations, and Quality Gates

Traditional version control trusts whatever metadata a client claims. Vrai treats every commit as an auditable **Zero Trust artifact** with two complementary verification layers:

1. **Commit Provenance Envelope**: An Ed25519 signature binding `change_id`, `parents`, `tree_hash`, `author`, `message`, `agent_id`, `prompt_hash`, `tool_trace`, and initial `verification` status.
2. **Post-Commit Multi-Attestation Chain (`attestations[]`)**: Independent signatures from separate roles (`compiler`, `sonarqube`, `rag-review`, `human`) bound to the commit's exact `tree_hash`. Attaching an attestation never mutates `commit.id`.

## 4.1 Basic Test 10: Cryptographically Verify a Commit (`vrai verify`)

Validate `HEAD` (or any earlier revision):

```bash
vrai verify @
```

Expected output:

```text
Verify 58f3a1c20b9e (change b410e729) -> [VALID]
  signature=OK  tree_hash=OK  manifests=OK  chunks=OK
  attestations: 0 valid, 0 invalid
```

`vrai verify` checks all five invariants:
- Ed25519 signature over the canonical provenance payload
- Recomputed Merkle `tree_hash` matches the signed `tree_hash`
- Every manifest referenced by `commit.tree` exists in `redb`
- Every BLAKE3 chunk referenced by each manifest decompresses cleanly and matches its digest
- Every attached post-commit attestation verifies against its signer's public key

## 4.2 Basic Test 11: Attach Role-Signed Attestations (`vrai attest`)

In Vrai's **Judge-of-Law** model, automated gates sign off *before* a human Product Owner reviews the change. Each role signs with its own cryptographically distinct Ed25519 key derived from the repository key via BLAKE3 KDF:

```bash
# 1. CI compiler & unit tests gate
vrai attest compiler @ --status passed -s "cargo test --workspace passed (0 warnings)"

# 2. Docker SonarQube quality gate (sonarqube:10.6-community / sonar-scanner-cli:5.0.1)
vrai attest sonarqube @ --status passed -s "bugs=0 vulns=0 hotspots=0 coverage=92.0%"

# 3. RAG architecture review against PO-validated UML & design patterns
vrai attest rag-review @ --status passed -s "matches docs/pinerung-uml/patterns.md"

# 4. Final human Product Owner approval
vrai attest human @ --status passed --signer human:product-owner -s "PO approved for release"
```

Inspect the commit and its full attestation chain:

```bash
vrai show @
```

Expected output (abbreviated):

```text
commit  58f3a1c20b9e...
change  b410e729...
tree    d09a41f2c8b1...
author  human:dev
message revert: wip: broken experiment
sig     [SIG OK]
verify  Passed
attestations (4):
  - Compiler [Passed] ci:cargo-runner — cargo test --workspace passed (0 warnings)
  - Sonarqube [Passed] scanner:sonarqube-10.6 — bugs=0 vulns=0 hotspots=0 coverage=92.0%
  - RagReview [Passed] agent:pinerung-rag-reviewer — matches docs/pinerung-uml/patterns.md
  - Human [Passed] human:product-owner — PO approved for release
```

Re-run `vrai verify @` to verify every single attestation signature:

```bash
vrai verify @
```

Expected output:

```text
Verify 58f3a1c20b9e (change b410e729) -> [VALID]
  signature=OK  tree_hash=OK  manifests=OK  chunks=OK
  attestations: 4 valid, 0 invalid
```

## 4.3 Basic Test 12: Audit Trail and Full Repository Integrity (`vrai audit` & `vrai fsck`)

Every mutation (`init`, `ingest`, `commit`, `restore`, `describe`, `amend`, `attest`) appends an immutable timestamped entry to the `audit` table in `redb`:

```bash
vrai audit --limit 10
```

Example output:

```text
1798801422310 [attest] human:product-owner — attached human attestation (Passed): PO approved for release
1798801419105 [attest] agent:pinerung-rag-reviewer — attached rag-review attestation (Passed): matches docs/pinerung-uml/patterns.md
1798801415880 [attest] scanner:sonarqube-10.6 — attached sonarqube attestation (Passed): bugs=0 vulns=0 hotspots=0 coverage=92.0%
1798801411420 [attest] ci:cargo-runner — attached compiler attestation (Passed): cargo test --workspace passed (0 warnings)
1798801380210 [commit] human:dev — committed: revert: wip: broken experiment
```

Run a full Merkle + Ed25519 audit across every chunk and commit in the repository:

```bash
vrai fsck
```

Expected output:

```text
fsck: 21 chunks verified, 8 commits verified (0 bad signatures)
```

## 4.4 Policy Gate Reference (`policy.toml` & Docker SonarQube)

When running Vrai with the bundled `policy.toml` and `docker-compose.sonarqube.yml`, promotion channels enforce strict thresholds before human sign-off:

| Channel | Required Attestations | Automated Thresholds |
| :--- | :--- | :--- |
| `incoming` | *(none)* | Accepts untrusted agent runs |
| `verified` | `compiler`, `sonarqube`, `rag-review` | `bugs = 0`, `vulnerabilities = 0`, `security_hotspots = 0`, `coverage >= 80%`, `duplication <= 3%`, distinct signer keys |
| `main` | `compiler`, `sonarqube`, `rag-review`, `human` | All `verified` checks + Product Owner `human` sign-off |

To run the real containerized SonarQube scanner locally on Linux:

```bash
docker compose -f docker-compose.sonarqube.yml up -d sonarqube
export SONAR_TOKEN="squ_your_project_token"
docker compose -f docker-compose.sonarqube.yml --profile scan run --rm sonar-scanner
```

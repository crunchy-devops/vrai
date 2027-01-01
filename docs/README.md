# Vrai Practical Guide — Leanpub Manuscript (`docs/`)

This folder contains the Markdown chapters for a hands-on book on **Vrai (VeRsioning AI)**, structured for direct import into **Leanpub** (Markua / GitHub sync).

Every chapter is written as a reproducible Linux terminal lab with exact commands, realistic outputs, and verification checks matching the `vrai` Rust CLI and its automated integration tests.

## Chapters (`Book.txt`)

1. **[01-getting-started.md](./01-getting-started.md)** — Installing Rust & `vrai` on Ubuntu, fast incremental rebuilds (`scripts/rebuild-vrai.sh`), initializing a `.vrai` repository, and understanding `redb` + BLAKE3 CAS.
2. **[02-ingesting-files-and-directories.md](./02-ingesting-files-and-directories.md)** — Ingesting nested files, empty (0-byte) files, empty directories, and large binaries with FastCDC deduplication, then committing full snapshots.
3. **[03-everyday-workflow-diff-undo-amend.md](./03-everyday-workflow-diff-undo-amend.md)** — Daily workflow lab: `vrai status`, `vrai diff`, reversing uncommitted edits (`vrai restore`), reverting commits (`vrai revert`), amending `HEAD` (`vrai amend`), and changing commit messages (`vrai describe`).
4. **[04-zero-trust-validation-and-attestations.md](./04-zero-trust-validation-and-attestations.md)** — Cryptographic commit validation (`vrai verify`, `vrai fsck`, `vrai audit`), role-signed attestations (`compiler`, `sonarqube`, `rag-review`, `human`), and Docker SonarQube + Pinerung UML policy gates.
5. **[05-ignore-rules-secrets-and-governance.md](./05-ignore-rules-secrets-and-governance.md)** — Configuring `.vrignore`, testing the immutable secret blocker (`.env`, private keys, inline tokens), and protecting governance files (`skills.md`, `policy.toml`).
6. **[06-automated-test-suite-and-cheat-sheet.md](./06-automated-test-suite-and-cheat-sheet.md)** — Running the Rust integration test suite (`cargo test --workspace`) and a one-page CLI command reference.

## Publishing with Leanpub

Leanpub reads `Book.txt` (full book) and `Sample.txt` (free sample) from a `manuscript/` folder:

- **GitHub Writing Mode**: Connect your repository in Leanpub and point Leanpub to `docs/` (or copy/symlink `docs/` into `manuscript/` if using Leanpub's default folder name).
- **Formatting**: Standard fenced code blocks (` ```bash `) and Markdown tables work natively in Leanpub's Markua processor without extra plugins.

# Vrai — VeRsioning AI

**Vrai** (short for *VeRsioning AI*) is a local-first, cryptographic version control system designed for Linux and built in Rust. It replaces legacy SHA-1 loose-file Git assumptions with a high-concurrency architecture suited for both solo developers and fleets of AI coding agents.

## Why Vrai?

Traditional version control proves *what* changed and roughly *who* claimed to push it. When AI agents generate code, diagrams, or compiled binaries at scale, that leaves two gaps:

1. **Fragile Working Trees & Binary Bloat**: Rebases leave detached-HEAD states, and large files (`.uml`, `.exe`, model weights) need bolted-on extensions like Git LFS.
2. **Unverified Provenance**: A standard commit does not cryptographically bind the agent identity, prompt hash, tool-call trace, and compiler/test verification result to the commit node.

Vrai closes both gaps by treating every change as a BLAKE3-addressed, FastCDC-chunked object inside a lock-free Directed Acyclic Graph (DAG) with mandatory signed provenance—turning version control itself into a **Zero Trust verification gate**.

## Core Architecture

| Layer | Solo Monolith Mode (MVP) | Federated Multi-Agent Server |
| :--- | :--- | :--- |
| **Hashing & CAS** | BLAKE3 (SIMD Merkle parallelism) | BLAKE3 |
| **Large File Chunking** | Native FastCDC + Zstandard (`zstd`) | Native FastCDC + Zstandard (`zstd`) |
| **DAG & Audit Metadata** | Embedded `redb` (pure-Rust ACID B-tree) | PostgreSQL (MVCC + indexing) |
| **Chunk / Blob Store** | Local sharded `.vrai/objects/<aa>/<hash>.zst` | S3-compatible (MinIO / Cloudflare R2) |
| **CLI & Transport** | `clap` v4 in-process calls | `tonic` (gRPC) + HTTP/3 |
| **Concurrency** | Lock-free optimistic transactions | Distributed MVCC + actor queues |

### Key Concepts

- **Lock-Free Working Copy (Jujutsu-style `@`)**: Every workspace edit is automatically snapshotted as an anonymous commit in the DAG. Conflicts are stored as first-class resolvable tree objects rather than leaving a corrupted index or detached-HEAD limbo.
- **Native Binary Deduplication**: FastCDC slices source files, UML diagrams, and multi-hundred-megabyte binaries into variable-sized chunks using rolling Gear hashes. Small edits only store the modified chunks.
- **Zero Trust Signed Provenance**: Each commit carries a signed envelope binding `change_id`, `parents`, `tree_hash`, `agent_id`, `prompt_hash`, `tool_trace`, and `verification` (`passed`, `failed`, `unverified`). Tampering with any field invalidates the signature during `vrai verify` or `vrai fsck`.

## Quick Start

### In the Browser Testing Console

- Inspect the demo workspace: `vrai status`, `vrai log --graph`, `vrai fsck`
- Create a truly empty repository (0 files, 0 chunks, 1 empty root commit):
  ```bash
  vrai init --empty my-repo
  ```
- Test FastCDC binary deduplication:
  ```bash
  vrai ingest bin/model.bin --size 128
  vrai mutate bin/model.bin
  vrai chunks bin/model.bin
  ```
- Simulate and resolve a multi-agent conflict:
  ```bash
  vrai conflict-demo
  vrai resolve src/auth.rs combined
  ```
- Test Zero Trust tamper detection:
  ```bash
  vrai tamper main
  vrai verify main
  vrai fsck
  ```

### On Linux (Rust MVP Crate)

Click **Download Crate** in the app header to export `vrai-rust-mvp.zip`, then see [`install.md`](./install.md) for full Linux build and installation instructions.

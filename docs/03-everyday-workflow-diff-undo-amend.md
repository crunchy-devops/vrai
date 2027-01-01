# Chapter 3: Everyday Workflow — Diff, Restore, Revert, Amend, and Describe

Once files are tracked by Vrai, day-to-day development follows a fast, predictable loop: edit files, inspect diffs, reverse mistakes safely, amend commits, or fix commit messages without ever breaking cryptographic provenance.

## 3.1 Basic Test 5: Edit a File and Check the Diff Quickly

Modify `src/main.rs` inside `~/vrai-lab`:

```bash
cat <<'EOF' > src/main.rs
fn main() {
    println!("hello vrai v2");
    println!("cryptographic vcs ready");
}
EOF
```

Check working-tree status:

```bash
vrai status
```

Expected output:

```text
HEAD:   91c4e08a31f2 (change 7a12b409) — perf: patch 16 bytes in model.bin
TREE:   4 files, 5 dirs tracked
DAG:    4 commits · 19 unique BLAKE3 chunks
WORK:   uncommitted changes vs HEAD:
  M  src/main.rs
```

View the line-by-line diff against `HEAD` (either for the whole repository or for a single path):

```bash
vrai diff
# or restrict to one file or folder:
vrai diff src/main.rs
```

Expected output:

```text
diff --vrai src/main.rs (modified)
  fn main() {
-     println!("hello vrai");
+     println!("hello vrai v2");
+     println!("cryptographic vcs ready");
  }
```

> **Tip:** To inspect the diff of a *past* commit against its parent rather than uncommitted edits, pass `--rev`:
>
> ```bash
> vrai diff --rev @
> vrai diff src/main.rs --rev @^
> ```

## 3.2 Basic Test 6: Reverse an Uncommitted Change (`vrai restore`)

Suppose your edit to `src/main.rs` was an experiment you want to discard. Restore the file directly from `HEAD` (`@`) out of the BLAKE3 chunk store:

```bash
vrai restore src/main.rs
```

Expected output:

```text
Restored 1 entry/entries from @:
  src/main.rs
```

Confirm the working tree is clean again and the original contents are back:

```bash
vrai status
cat src/main.rs
```

Expected output:

```text
WORK:   clean (no uncommitted changes)
fn main() {
    println!("hello vrai");
}
```

You can also restore **all** tracked files at once, or pull a file from an earlier revision (`@^` for parent, or any commit/change prefix):

```bash
# Discard all uncommitted edits across the repo
vrai restore .

# Restore one file from the previous commit
vrai restore src/main.rs --rev @^
```

## 3.3 Basic Test 7: Amend `HEAD` with New Edits (`vrai amend`)

Make a real change and commit it:

```bash
printf 'fn main() {\n    println!("release candidate 1");\n}\n' > src/main.rs
vrai commit -m "feat: add release banner"
```

Now suppose you forgot to update `README.md` in the same logical change. Edit `README.md` and fold it into `HEAD` with `vrai amend`:

```bash
printf '# Vrai Lab\n\nIncludes release banner.\n' > README.md
vrai amend
```

Expected output:

```text
Amended change 3d90f12a -> commit c61b82f90e44 (4 files, 5 dirs)
  message: feat: add release banner
```

Notice two important properties of `vrai amend`:
1. The stable **`change_id`** (`3d90f12a`) and parent link stay identical—no extra clutter commit is stacked on top.
2. Because the tree contents changed, Vrai computes a new BLAKE3 `commit_id` and re-signs the Ed25519 provenance envelope automatically.

To update both the files **and** the commit message in one step:

```bash
vrai amend -m "feat: add release banner and README note"
```

## 3.4 Basic Test 8: Change Only the Commit Message (`vrai describe`)

If your files are already committed and you only want to fix a typo or clarify the commit message on `HEAD`, run `vrai describe`:

```bash
vrai describe -m "feat: add release banner and document setup"
```

Expected output:

```text
Updated message on change 3d90f12a -> commit e42d09a71c03 (re-signed)
  message: feat: add release banner and document setup
```

Because `tree_hash` did **not** change, any existing post-commit attestations (`compiler`, `sonarqube`, `rag-review`, `human`) bound to that `tree_hash` remain cryptographically valid after rewording!

## 3.5 Basic Test 9: Reverse an Already-Committed Change (`vrai revert`)

Suppose you commit a broken experiment by mistake:

```bash
printf 'BROKEN SYNTAX {{{{\n' > src/main.rs
vrai commit -m "wip: broken experiment" --verify failed
```

Reverse the committed change cleanly without erasing history:

```bash
vrai revert @
```

Expected output:

```text
Reverted @ -> new commit 58f3a1c20b9e (revert: wip: broken experiment)
```

Verify both the file contents on disk and the commit log:

```bash
cat src/main.rs
vrai log --graph -n 5
```

Expected output:

```text
fn main() {
    println!("release candidate 1");
}
@  b410e729 58f3a1c20b [SIG OK] revert: wip: broken experiment — human:dev
○  6f8a91c0 19e2d401ab [SIG OK] wip: broken experiment — human:dev
○  3d90f12a e42d09a71c [SIG OK] feat: add release banner and document setup — human:dev
```

Both the original mistake and the signed revert remain permanently auditable in `.vrai/store.redb`.

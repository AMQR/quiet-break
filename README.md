# quiet-break

[![npm version](https://img.shields.io/npm/v/quiet-break)](https://www.npmjs.com/package/quiet-break)
[![npm downloads](https://img.shields.io/npm/dm/quiet-break)](https://www.npmjs.com/package/quiet-break)
[![CI](https://github.com/AMQR/quiet-break/actions/workflows/ci.yml/badge.svg)](https://github.com/AMQR/quiet-break/actions/workflows/ci.yml)
[![GitHub Marketplace](https://img.shields.io/badge/Marketplace-quiet--break-blue?logo=github)](https://github.com/marketplace/actions/quiet-break)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

> **Static linters check how your code looks. `quiet-break` checks what your PR quietly weakened.**

A zero-dependency CLI and GitHub Action that inspects **pull request diffs (`base → head`)** for the silent regressions AI coding agents (and hurried humans) commonly slip into clean-looking PRs:

- **Suppression directives added** (`@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `# noqa`, `# type: ignore`, `// nolint`, coverage ignores)
- **Swallowed errors** (empty `catch {}`, fallback `return null`/`[]`/`{}`, broad `except Exception: pass`, `.catch(() => {})`, Go `if err != nil { return nil }` / `_ = err`)
- **Weakened tests** (`.skip()`, `.only()`, `xit()`, `@pytest.mark.skip`, `t.Skip()`, or net assertion count drops)
- **Removed guards** (`throw`, `raise`, `assert`, `panic()`, `return false` deleted without replacement)
- **Type loosening** (new `: any`, `as any`, `as unknown as`, `<any>` in TypeScript)
- **Rust panic risk** (new `.unwrap()` / `.expect()` in production Rust files)
- **Scope drift** (PR spans too many top-level directories or modifies dependency manifests with no test changes)

No background services. No API keys required. Posts **one** sticky summary comment per PR instead of spamming inline threads. Supports **SARIF 2.1.0** for GitHub Code Scanning and optional **`--ai`** second-pass review (any OpenAI-compatible endpoint).

**Live demo:** See it catch 3 silent regressions on [PR #1](https://github.com/AMQR/quiet-break/pull/1).

---

## Quick Start (CLI)

Requires Node.js >= 18.

```bash
# Check working tree changes against origin/main
npx quiet-break check --base origin/main

# Check staged changes before committing
npx quiet-break check --staged

# Output Markdown, JSON, or SARIF 2.1.0 (for GitHub Code Scanning)
npx quiet-break check --base origin/main --format markdown
npx quiet-break check --base origin/main --format json
npx quiet-break check --base origin/main --format sarif > quiet-break.sarif

# Optional AI review pass (filters false positives & suggests fixes)
OPENAI_API_KEY=... npx quiet-break check --base origin/main --ai

# Fail CI on medium+ findings instead of high only
npx quiet-break check --base origin/main --fail-on medium
```

---

## GitHub Action

Add `.github/workflows/quiet-break.yml`:

```yaml
name: quiet-break

on:
  pull_request:
    types: [opened, synchronize, reopened]

permissions:
  contents: read
  pull-requests: write

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: AMQR/quiet-break@v0.1.1
        with:
          fail-on: high
```

### Example PR Comment

```markdown
### quiet-break PR Report

⚠️ Review recommended: **3** finding(s) across **1** file(s) (🔴 2 high · 🟡 1 medium · 🔵 0 low)

| Severity | Rule | Location | Finding |
| :--- | :--- | :--- | :--- |
| 🔴 HIGH | `suppression-added` | `demo-sample.ts:3` | Added suppression directive (@ts-ignore) instead of fixing the underlying issue. |
| 🔴 HIGH | `error-swallowed` | `demo-sample.ts:7` | Catch block silently returns a fallback value. |
| 🟡 MED | `type-loosened` | `demo-sample.ts:2` | Type safety loosened with `<any>` type assertion. |
```

---

## Configuration (Optional)

Create `.quiet-break.json` in your repository root:

```json
{
  "failOn": "high",
  "ignore": [
    "node_modules/**",
    "dist/**",
    "*.lock",
    "generated/**"
  ],
  "disable": [],
  "maxTopLevelDirs": 4
}
```

| Option | Default | Description |
| :--- | :--- | :--- |
| `failOn` | `"high"` | Exit `1` on `"high"`, `"medium"`, `"low"`, or `"none"` (advisory only). |
| `ignore` | lockfiles, `dist/**`, etc. | Glob patterns to skip. |
| `disable` | `[]` | Rule IDs to turn off. |
| `maxTopLevelDirs` | `4` | Threshold for `scope-drift` directory warning. |

---

## Rules Reference

| Rule | Severity | What it catches |
| :--- | :--- | :--- |
| `suppression-added` | `high` | Newly added `@ts-ignore`, `eslint-disable`, `# noqa`, `# type: ignore`, `// nolint`, etc. |
| `error-swallowed` | `high` | Empty `catch {}`, `catch { return null }`, `.catch(() => {})`, broad `except: pass`, Go `if err != nil { return nil }` / `_ = err`. |
| `test-weakened` | `high` / `medium` | `.skip()`/`.only()`/`xit`/`pytest.mark.skip`/`t.Skip()`, or net assertion drop in tests. |
| `guard-removed` | `medium` | `throw`/`raise`/`assert`/`panic()`/`return false` removed without replacement. |
| `type-loosened` | `medium` | Newly introduced `: any`, `as any`, `as unknown as`, `<any>` in TS/TSX. |
| `unsafe-unwrap` | `medium` | Newly added `.unwrap()` / `.expect()` in production Rust files. |
| `scope-drift` | `low` | Cross-directory PR sprawl or dependency edits with no test edits. |

---

## Why diff-scoped instead of repo-wide?

Repo-wide scanners catch boilerplate everywhere—including legacy code you didn't touch. `quiet-break` only inspects what your PR changed relative to `base`, so:
- Moved lines aren't flagged as newly introduced issues.
- Zero legacy noise on day one.
- Runs in milliseconds inside any CI pipeline.

---

## Development

```bash
npm test
```

## License

MIT

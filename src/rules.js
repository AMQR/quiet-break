/**
 * @typedef {'high' | 'medium' | 'low'} Severity
 * @typedef {{
 *   rule: string,
 *   severity: Severity,
 *   file: string,
 *   line: number,
 *   message: string,
 *   snippet?: string,
 *   aiNote?: string,
 *   aiSuggestion?: string,
 *   likelyFalsePositive?: boolean
 * }} Finding
 */

export const RULE_METADATA = {
  'suppression-added': {
    shortDescription: 'Lint, type, or coverage suppression directive added in diff',
    defaultLevel: 'error',
  },
  'error-swallowed': {
    shortDescription: 'Exception or error silently swallowed or downgraded',
    defaultLevel: 'error',
  },
  'test-weakened': {
    shortDescription: 'Test skipped, narrowed, or net assertions removed',
    defaultLevel: 'error',
  },
  'guard-removed': {
    shortDescription: 'Validation or error guard removed without replacement',
    defaultLevel: 'warning',
  },
  'type-loosened': {
    shortDescription: 'TypeScript type safety loosened with any/double cast',
    defaultLevel: 'warning',
  },
  'unsafe-unwrap': {
    shortDescription: 'Rust .unwrap() or .expect() added in production code',
    defaultLevel: 'warning',
  },
  'scope-drift': {
    shortDescription: 'Broad cross-directory change or manifest edit without tests',
    defaultLevel: 'note',
  },
};

const SEVERITY_RANK = {
  low: 1,
  medium: 2,
  high: 3,
};

/** @param {string} filePath */
function isCodeFile(filePath) {
  return /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|rb|php)$/.test(filePath);
}

/** @param {string} filePath */
function isTsFile(filePath) {
  return /\.(?:[cm]?ts|tsx)$/.test(filePath);
}

/** @param {string} filePath */
function isGoFile(filePath) {
  return /\.go$/.test(filePath);
}

/** @param {string} filePath */
function isRustFile(filePath) {
  return /\.rs$/.test(filePath);
}

/** @param {string} filePath */
function isTestFile(filePath) {
  return (
    /(?:^|\/)(?:tests?|__tests__|spec)\//.test(filePath) ||
    /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(filePath) ||
    /(?:^|\/)test_[^/]+\.py$/.test(filePath) ||
    /_test\.(?:py|go|rs)$/.test(filePath)
  );
}

/** @param {string} filePath */
function isManifestFile(filePath) {
  return /(?:^|\/)(?:package\.json|pyproject\.toml|requirements.*\.txt|go\.mod|Cargo\.toml)$/.test(
    filePath
  );
}

const SUPPRESSION_PATTERNS = [
  { regex: /@ts-ignore\b/, label: '@ts-ignore' },
  { regex: /@ts-expect-error\b/, label: '@ts-expect-error' },
  { regex: /@ts-nocheck\b/, label: '@ts-nocheck' },
  { regex: /eslint-disable(?:-next-line|-line)?\b/, label: 'eslint-disable' },
  { regex: /biome-ignore\b/, label: 'biome-ignore' },
  { regex: /#\s*noqa\b/i, label: '# noqa' },
  { regex: /#\s*type:\s*ignore\b/i, label: '# type: ignore' },
  { regex: /\/\/\s*nolint\b/, label: '// nolint' },
  { regex: /(?:istanbul|c8)\s+ignore\b/, label: 'coverage ignore' },
];

const SWALLOWED_ERROR_PATTERNS = [
  {
    regex: /catch\s*(?:\([^)]*\))?\s*\{\s*\}/,
    label: 'Empty catch block silently drops error',
  },
  {
    regex: /catch\s*(?:\([^)]*\))?\s*\{\s*return\s+(?:null|undefined|false|\[\]|\{\})\s*;?\s*\}/,
    label: 'Catch block silently returns a fallback value',
  },
  {
    regex: /\.catch\(\s*(?:\([^)]*\)|[a-zA-Z_$][\w$]*)?\s*=>\s*(?:\{\s*\}|null|undefined|false|\[\]|\{\})\s*\)/,
    label: 'Promise .catch() silently swallows rejection',
  },
  {
    regex: /^\s*except(?:\s+(?:BaseException|Exception))?(?:\s+as\s+\w+)?\s*:\s*pass\b/,
    label: 'Broad except ...: pass silently swallows error',
  },
  {
    regex: /\bif\s+err\s*!=\s*nil\s*\{\s*(?:return(?:\s+nil)?\s*)?\}/,
    label: 'Go error check silently ignores or drops err',
  },
  {
    regex: /^\s*_\s*=\s*err\b/,
    label: 'Go error explicitly discarded via `_ = err`',
  },
];

const SKIP_TEST_PATTERNS = [
  { regex: /\b(?:it|test|describe)\.skip\s*\(/, label: '.skip()' },
  { regex: /\b(?:it|test|describe)\.only\s*\(/, label: '.only() focuses test and skips others' },
  { regex: /\bx(?:it|test|describe)\s*\(/, label: 'Disabled test (xit/xtest/xdescribe)' },
  { regex: /@pytest\.mark\.skip\b/, label: '@pytest.mark.skip' },
  { regex: /@unittest\.skip\b/, label: '@unittest.skip' },
  { regex: /\bpytest\.skip\s*\(/, label: 'pytest.skip()' },
  { regex: /\bt\.Skip(?:f|Now)?\s*\(/, label: 't.Skip()' },
];

const ASSERTION_PATTERN =
  /\b(?:expect|assert|assertEqual|assertRaises|assertThrows|assert_eq|assert_ne|t\.(?:Error|Errorf|Fatal|Fatalf))\b/;

const GUARD_PATTERN =
  /\b(?:throw\s+new\s+\w+|throw\s+\w+|raise\s+\w+|assert\s+|panic\(|process\.exit\(|return\s+false\b)/;

const TYPE_LOOSEN_PATTERNS = [
  { regex: /:\s*any\b/, label: '`: any`' },
  { regex: /\bas\s+any\b/, label: '`as any`' },
  { regex: /\bas\s+unknown\s+as\b/, label: '`as unknown as` double cast' },
  { regex: /<any>/, label: '`<any>` type assertion' },
];

/**
 * Check if a line is a plain comment (excluding known suppression directives).
 * @param {string} line
 * @returns {boolean}
 */
function isCommentOnly(line) {
  const trimmed = line.trim();
  return (
    trimmed.startsWith('//') ||
    trimmed.startsWith('/*') ||
    trimmed.startsWith('*') ||
    trimmed.startsWith('#')
  );
}

/**
 * Check whether an added line is genuinely newly introduced vs moved verbatim from removed lines.
 * @param {string} content
 * @param {Set<string>} removedNormalized
 * @returns {boolean}
 */
function isMovedLine(content, removedNormalized) {
  return removedNormalized.has(content.trim());
}

/**
 * Detect newly added lint/type/coverage suppressions.
 * @param {import('./diff.js').DiffFile} file
 * @returns {Finding[]}
 */
function checkSuppressions(file) {
  if (!isCodeFile(file.path)) return [];
  const removedSet = new Set(file.removed.map((r) => r.content.trim()));
  /** @type {Finding[]} */
  const findings = [];

  for (const entry of file.added) {
    if (isMovedLine(entry.content, removedSet)) continue;
    for (const { regex, label } of SUPPRESSION_PATTERNS) {
      if (regex.test(entry.content)) {
        findings.push({
          rule: 'suppression-added',
          severity: 'high',
          file: file.path,
          line: entry.line,
          message: `Added suppression directive (${label}) instead of fixing the underlying issue.`,
          snippet: entry.content.trim(),
        });
        break;
      }
    }
  }
  return findings;
}

/**
 * Detect swallowed exceptions and silent fallback returns in added code.
 * Also handles 2-3 line empty catch blocks in JS/TS and except/pass in Python.
 * @param {import('./diff.js').DiffFile} file
 * @returns {Finding[]}
 */
function checkSwallowedErrors(file) {
  if (!isCodeFile(file.path)) return [];
  const removedSet = new Set(file.removed.map((r) => r.content.trim()));
  /** @type {Finding[]} */
  const findings = [];

  for (const hunk of file.hunks) {
    const added = hunk.added;
    for (let i = 0; i < added.length; i += 1) {
      const entry = added[i];
      if (isMovedLine(entry.content, removedSet)) continue;
      if (isCommentOnly(entry.content)) continue;

      let matched = false;
      for (const { regex, label } of SWALLOWED_ERROR_PATTERNS) {
        if (regex.test(entry.content)) {
          findings.push({
            rule: 'error-swallowed',
            severity: 'high',
            file: file.path,
            line: entry.line,
            message: `${label}.`,
            snippet: entry.content.trim(),
          });
          matched = true;
          break;
        }
      }
      if (matched) continue;

      // Multi-line JS/TS empty catch or fallback return
      const trimmed = entry.content.trim();
      if (/catch\s*(?:\([^)]*\))?\s*\{$/.test(trimmed)) {
        const next1 = added[i + 1]?.content.trim() ?? '';
        const next2 = added[i + 2]?.content.trim() ?? '';
        if (next1 === '}') {
          findings.push({
            rule: 'error-swallowed',
            severity: 'high',
            file: file.path,
            line: entry.line,
            message: 'Empty catch block silently drops error.',
            snippet: `${trimmed} ${next1}`,
          });
        } else if (
          /^return\s+(?:null|undefined|false|\[\]|\{\})\s*;?$/.test(next1) &&
          next2 === '}'
        ) {
          findings.push({
            rule: 'error-swallowed',
            severity: 'high',
            file: file.path,
            line: entry.line,
            message: 'Catch block silently returns a fallback value.',
            snippet: `${trimmed} ${next1} ${next2}`,
          });
        }
      }

      // Multi-line Python broad except followed by pass
      if (/^except(?:\s+(?:BaseException|Exception))?(?:\s+as\s+\w+)?\s*:$/.test(trimmed)) {
        const next1 = added[i + 1]?.content.trim() ?? '';
        if (next1 === 'pass') {
          findings.push({
            rule: 'error-swallowed',
            severity: 'high',
            file: file.path,
            line: entry.line,
            message: 'Broad except block followed by pass silently swallows error.',
            snippet: `${trimmed} ${next1}`,
          });
        }
      }

      // Multi-line Go `if err != nil {` followed by empty block or bare `return` / `return nil`
      if (isGoFile(file.path) && /^if\s+err\s*!=\s*nil\s*\{$/.test(trimmed)) {
        const next1 = added[i + 1]?.content.trim() ?? '';
        const next2 = added[i + 2]?.content.trim() ?? '';
        if (next1 === '}') {
          findings.push({
            rule: 'error-swallowed',
            severity: 'high',
            file: file.path,
            line: entry.line,
            message: 'Go error check has an empty body and silently drops err.',
            snippet: `${trimmed} ${next1}`,
          });
        } else if (/^return(?:\s+nil)?$/.test(next1) && next2 === '}') {
          findings.push({
            rule: 'error-swallowed',
            severity: 'high',
            file: file.path,
            line: entry.line,
            message: 'Go error check returns without propagating err.',
            snippet: `${trimmed} ${next1} ${next2}`,
          });
        }
      }
    }
  }
  return findings;
}

/**
 * Detect skipped tests or net assertion loss in test files.
 * @param {import('./diff.js').DiffFile} file
 * @returns {Finding[]}
 */
function checkTestWeakened(file) {
  if (!isTestFile(file.path) || !isCodeFile(file.path)) return [];
  const removedSet = new Set(file.removed.map((r) => r.content.trim()));
  /** @type {Finding[]} */
  const findings = [];

  for (const entry of file.added) {
    if (isMovedLine(entry.content, removedSet)) continue;
    if (isCommentOnly(entry.content)) continue;
    for (const { regex, label } of SKIP_TEST_PATTERNS) {
      if (regex.test(entry.content)) {
        findings.push({
          rule: 'test-weakened',
          severity: 'high',
          file: file.path,
          line: entry.line,
          message: `Test skipped or narrowed via ${label}.`,
          snippet: entry.content.trim(),
        });
        break;
      }
    }
  }

  const removedAssertions = file.removed.filter(
    (r) => !isCommentOnly(r.content) && ASSERTION_PATTERN.test(r.content)
  ).length;
  const addedAssertions = file.added.filter(
    (a) => !isCommentOnly(a.content) && ASSERTION_PATTERN.test(a.content)
  ).length;

  if (removedAssertions > addedAssertions) {
    const firstRemoved = file.removed.find((r) => ASSERTION_PATTERN.test(r.content));
    findings.push({
      rule: 'test-weakened',
      severity: 'medium',
      file: file.path,
      line: firstRemoved?.line ?? 1,
      message: `Net assertion count dropped (${removedAssertions} removed vs ${addedAssertions} added).`,
      snippet: firstRemoved?.content.trim(),
    });
  }

  return findings;
}

/**
 * Detect removed guard / throw / raise / assert statements without equivalent additions.
 * @param {import('./diff.js').DiffFile} file
 * @returns {Finding[]}
 */
function checkGuardRemoved(file) {
  if (!isCodeFile(file.path) || isTestFile(file.path)) return [];
  if (file.status === 'deleted') return [];

  const removedGuards = file.removed.filter(
    (r) => !isCommentOnly(r.content) && GUARD_PATTERN.test(r.content)
  );
  if (removedGuards.length === 0) return [];

  const addedGuardsCount = file.added.filter(
    (a) => !isCommentOnly(a.content) && GUARD_PATTERN.test(a.content)
  ).length;

  if (removedGuards.length > addedGuardsCount) {
    const netDropped = removedGuards.length - addedGuardsCount;
    const sample = removedGuards[0];
    return [
      {
        rule: 'guard-removed',
        severity: 'medium',
        file: file.path,
        line: sample.line,
        message: `${netDropped} validation/error guard${netDropped === 1 ? '' : 's'} removed without replacement (${removedGuards.length} removed vs ${addedGuardsCount} added).`,
        snippet: sample.content.trim(),
      },
    ];
  }

  return [];
}

/**
 * Detect TypeScript type loosening (`any`, `as any`, `as unknown as`).
 * @param {import('./diff.js').DiffFile} file
 * @returns {Finding[]}
 */
function checkTypeLoosened(file) {
  if (!isTsFile(file.path) || isTestFile(file.path)) return [];
  const removedSet = new Set(file.removed.map((r) => r.content.trim()));
  /** @type {Finding[]} */
  const findings = [];

  for (const entry of file.added) {
    if (isMovedLine(entry.content, removedSet)) continue;
    if (isCommentOnly(entry.content)) continue;
    for (const { regex, label } of TYPE_LOOSEN_PATTERNS) {
      if (regex.test(entry.content)) {
        findings.push({
          rule: 'type-loosened',
          severity: 'medium',
          file: file.path,
          line: entry.line,
          message: `Type safety loosened with ${label}.`,
          snippet: entry.content.trim(),
        });
        break;
      }
    }
  }
  return findings;
}

/**
 * Detect newly added Rust `.unwrap()` / `.expect(` calls in production code.
 * @param {import('./diff.js').DiffFile} file
 * @returns {Finding[]}
 */
function checkUnsafeUnwrap(file) {
  if (!isRustFile(file.path) || isTestFile(file.path)) return [];
  const removedSet = new Set(file.removed.map((r) => r.content.trim()));
  /** @type {Finding[]} */
  const findings = [];

  for (const entry of file.added) {
    if (isMovedLine(entry.content, removedSet)) continue;
    if (isCommentOnly(entry.content)) continue;
    if (/\.unwrap\s*\(\s*\)/.test(entry.content)) {
      findings.push({
        rule: 'unsafe-unwrap',
        severity: 'medium',
        file: file.path,
        line: entry.line,
        message: 'Added .unwrap() in production Rust code can panic at runtime.',
        snippet: entry.content.trim(),
      });
    } else if (/\.expect\s*\(/.test(entry.content)) {
      findings.push({
        rule: 'unsafe-unwrap',
        severity: 'medium',
        file: file.path,
        line: entry.line,
        message: 'Added .expect() in production Rust code can panic at runtime.',
        snippet: entry.content.trim(),
      });
    }
  }
  return findings;
}

/**
 * Detect broad cross-directory edits or dependency changes without tests.
 * @param {import('./diff.js').DiffFile[]} files
 * @param {import('./config.js').QuietBreakConfig} config
 * @returns {Finding[]}
 */
function checkScopeDrift(files, config) {
  /** @type {Finding[]} */
  const findings = [];
  const topDirs = new Set();
  let touchedManifest = false;
  let touchedTest = false;

  for (const file of files) {
    const parts = file.path.split('/');
    if (parts.length > 1) {
      topDirs.add(parts[0]);
    }
    if (isManifestFile(file.path) && file.added.length > 0) {
      touchedManifest = true;
    }
    if (isTestFile(file.path)) {
      touchedTest = true;
    }
  }

  if (topDirs.size > config.maxTopLevelDirs) {
    findings.push({
      rule: 'scope-drift',
      severity: 'low',
      file: '(PR scope)',
      line: 1,
      message: `Changes span ${topDirs.size} top-level directories (${[...topDirs].sort().join(', ')}), exceeding threshold of ${config.maxTopLevelDirs}.`,
    });
  }

  if (touchedManifest && !touchedTest) {
    const manifest = files.find((f) => isManifestFile(f.path));
    findings.push({
      rule: 'scope-drift',
      severity: 'low',
      file: manifest ? manifest.path : '(dependencies)',
      line: 1,
      message: 'Dependency manifest modified with no accompanying test changes.',
    });
  }

  return findings;
}

/**
 * Run all enabled rules across parsed diff files.
 * @param {import('./diff.js').DiffFile[]} files
 * @param {import('./config.js').QuietBreakConfig} config
 * @returns {Finding[]}
 */
export function runRules(files, config) {
  const disabled = new Set(config.disable || []);
  /** @type {Finding[]} */
  const findings = [];

  for (const file of files) {
    if (!disabled.has('suppression-added')) {
      findings.push(...checkSuppressions(file));
    }
    if (!disabled.has('error-swallowed')) {
      findings.push(...checkSwallowedErrors(file));
    }
    if (!disabled.has('test-weakened')) {
      findings.push(...checkTestWeakened(file));
    }
    if (!disabled.has('guard-removed')) {
      findings.push(...checkGuardRemoved(file));
    }
    if (!disabled.has('type-loosened')) {
      findings.push(...checkTypeLoosened(file));
    }
    if (!disabled.has('unsafe-unwrap')) {
      findings.push(...checkUnsafeUnwrap(file));
    }
  }

  if (!disabled.has('scope-drift')) {
    findings.push(...checkScopeDrift(files, config));
  }

  return findings.sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    if (a.file !== b.file) return a.file.localeCompare(b.file);
    return a.line - b.line;
  });
}

/**
 * Determine whether findings meet or exceed the configured fail-on severity.
 * @param {Finding[]} findings
 * @param {'high' | 'medium' | 'low' | 'none'} failOn
 * @returns {boolean}
 */
export function shouldFail(findings, failOn) {
  if (failOn === 'none') return false;
  const threshold = SEVERITY_RANK[failOn] ?? SEVERITY_RANK.high;
  return findings.some((f) => SEVERITY_RANK[f.severity] >= threshold);
}

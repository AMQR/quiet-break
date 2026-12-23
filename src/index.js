import { parseDiff } from './diff.js';
import { DEFAULT_CONFIG, isIgnored, loadConfig } from './config.js';
import { runRules, shouldFail } from './rules.js';

/**
 * Analyze a raw unified git diff string and return structured findings.
 * @param {string} rawDiff
 * @param {Partial<import('./config.js').QuietBreakConfig>} [overrides]
 */
export function analyzeDiff(rawDiff, overrides = {}) {
  const config = {
    ...DEFAULT_CONFIG,
    ...overrides,
  };

  const allFiles = parseDiff(rawDiff);
  const files = allFiles.filter((f) => !isIgnored(f.path, config.ignore));
  const findings = runRules(files, config);
  const failed = shouldFail(findings, config.failOn);

  return {
    filesScanned: files.length,
    findings,
    failed,
    failOn: config.failOn,
  };
}

export { parseDiff, runRules, shouldFail, loadConfig, DEFAULT_CONFIG };
export { reviewFindingsWithAI } from './ai.js';
export { formatSarif, formatMarkdown, formatJson, formatText } from './reporter.js';

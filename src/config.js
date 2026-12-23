import fs from 'node:fs';
import path from 'node:path';

/**
 * @typedef {{
 *   failOn: 'high' | 'medium' | 'low' | 'none',
 *   ignore: string[],
 *   disable: string[],
 *   maxTopLevelDirs: number
 * }} QuietBreakConfig
 */

/** @type {QuietBreakConfig} */
export const DEFAULT_CONFIG = {
  failOn: 'high',
  ignore: [
    'node_modules/**',
    'dist/**',
    'build/**',
    'coverage/**',
    '*.lock',
    'package-lock.json',
    'pnpm-lock.yaml',
    'yarn.lock',
    '*.min.js',
    '*.map',
  ],
  disable: [],
  maxTopLevelDirs: 4,
};

/**
 * Load `.quiet-break.json` if present and merge with defaults.
 * @param {string | undefined} configPath
 * @param {string} [cwd]
 * @returns {QuietBreakConfig}
 */
export function loadConfig(configPath, cwd = process.cwd()) {
  const target = configPath
    ? path.resolve(cwd, configPath)
    : path.resolve(cwd, '.quiet-break.json');

  if (!fs.existsSync(target)) {
    return { ...DEFAULT_CONFIG };
  }

  const raw = JSON.parse(fs.readFileSync(target, 'utf8'));
  return {
    failOn: raw.failOn ?? DEFAULT_CONFIG.failOn,
    ignore: Array.isArray(raw.ignore) ? raw.ignore : DEFAULT_CONFIG.ignore,
    disable: Array.isArray(raw.disable) ? raw.disable : DEFAULT_CONFIG.disable,
    maxTopLevelDirs:
      typeof raw.maxTopLevelDirs === 'number'
        ? raw.maxTopLevelDirs
        : DEFAULT_CONFIG.maxTopLevelDirs,
  };
}

/**
 * Simple glob matcher supporting `*`, `**`, and `?`.
 * @param {string} filePath
 * @param {string[]} patterns
 * @returns {boolean}
 */
export function isIgnored(filePath, patterns) {
  const normalized = filePath.replace(/\\/g, '/');
  const basename = path.posix.basename(normalized);

  for (const pattern of patterns) {
    const regex = globToRegex(pattern);
    if (regex.test(normalized) || (!pattern.includes('/') && regex.test(basename))) {
      return true;
    }
  }
  return false;
}

/**
 * @param {string} glob
 * @returns {RegExp}
 */
function globToRegex(glob) {
  const escaped = glob
    .replace(/\\/g, '/')
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '__GLOBSTAR__')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '.')
    .replace(/__GLOBSTAR__/g, '.*');
  return new RegExp(`^${escaped}$`);
}

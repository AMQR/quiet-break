import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { analyzeDiff, loadConfig, reviewFindingsWithAI } from './index.js';
import { formatJson, formatMarkdown, formatSarif, formatText } from './reporter.js';

const HELP = `quiet-break — catch silent regressions in pull request diffs

Usage:
  quiet-break check [options]

Options:
  --base <ref>         Base git ref to diff against (e.g. origin/main)
  --head <ref>         Head git ref (defaults to working tree or HEAD)
  --staged             Inspect staged changes (git diff --cached)
  --diff-file <path>   Read a unified diff from a file instead of git
  --format <fmt>       Output format: text | markdown | json | sarif (default: text)
  --fail-on <level>    Exit 1 on: high | medium | low | none (default: high)
  --ai                 Run optional OpenAI-compatible review pass (uses OPENAI_API_KEY)
  --ai-model <model>   Model for --ai review (default: OPENAI_MODEL or gpt-4.1-mini)
  --config <path>      Path to .quiet-break.json config file
  -h, --help           Show this help message
`;

/**
 * @param {string[]} argv
 */
function parseArgs(argv) {
  /** @type {Record<string, string | boolean>} */
  const opts = {
    command: 'check',
    format: 'text',
    staged: false,
    help: false,
  };

  const args = [...argv];
  if (args.length > 0 && !args[0].startsWith('-')) {
    opts.command = args.shift() ?? 'check';
  }

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--staged') {
      opts.staged = true;
    } else if (arg === '--ai') {
      opts.ai = true;
    } else if (arg === '--ai-model') {
      opts.aiModel = args[++i];
    } else if (arg === '--base') {
      opts.base = args[++i];
    } else if (arg === '--head') {
      opts.head = args[++i];
    } else if (arg === '--diff-file') {
      opts.diffFile = args[++i];
    } else if (arg === '--format') {
      opts.format = args[++i];
    } else if (arg === '--fail-on') {
      opts.failOn = args[++i];
    } else if (arg === '--config') {
      opts.config = args[++i];
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return opts;
}

/**
 * @param {Record<string, string | boolean>} opts
 * @returns {string}
 */
function readDiff(opts) {
  if (typeof opts.diffFile === 'string') {
    return fs.readFileSync(opts.diffFile, 'utf8');
  }

  const gitArgs = ['diff', '--unified=3', '--no-color'];
  if (opts.staged) {
    gitArgs.push('--cached');
  } else if (typeof opts.base === 'string') {
    if (typeof opts.head === 'string') {
      gitArgs.push(`${opts.base}...${opts.head}`);
    } else {
      gitArgs.push(opts.base);
    }
  }

  return execFileSync('git', gitArgs, {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
}

/**
 * Run the CLI.
 * @param {string[]} argv
 * @returns {Promise<number>}
 */
export async function main(argv) {
  const opts = parseArgs(argv);

  if (opts.help) {
    process.stdout.write(HELP);
    return 0;
  }

  if (opts.command !== 'check') {
    process.stderr.write(`Unknown command: ${opts.command}\n\n${HELP}`);
    return 2;
  }

  const config = loadConfig(typeof opts.config === 'string' ? opts.config : undefined);
  if (typeof opts.failOn === 'string') {
    config.failOn = /** @type {any} */ (opts.failOn);
  }

  const rawDiff = readDiff(opts);
  const result = analyzeDiff(rawDiff, config);

  if (opts.ai && result.findings.length > 0) {
    const aiResult = await reviewFindingsWithAI(result.findings, {
      model: typeof opts.aiModel === 'string' ? opts.aiModel : undefined,
    });
    if (aiResult.warning) {
      process.stderr.write(`quiet-break: ${aiResult.warning}\n`);
    }
    result.findings = aiResult.findings;
  }

  let output;
  if (opts.format === 'markdown') {
    output = formatMarkdown(result);
  } else if (opts.format === 'json') {
    output = formatJson(result);
  } else if (opts.format === 'sarif') {
    output = formatSarif(result);
  } else if (opts.format === 'text') {
    output = formatText(result);
  } else {
    throw new Error(`Unsupported format: ${opts.format}`);
  }

  process.stdout.write(`${output}\n`);
  return result.failed ? 1 : 0;
}

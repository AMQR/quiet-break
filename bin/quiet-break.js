#!/usr/bin/env node
import { main } from '../src/cli.js';

try {
  const code = await main(process.argv.slice(2));
  process.exitCode = code;
} catch (err) {
  process.stderr.write(`quiet-break error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 2;
}

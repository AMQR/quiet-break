import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDiff, formatSarif, formatMarkdown, formatText, reviewFindingsWithAI } from '../src/index.js';

test('detects Go swallowed error patterns', () => {
  const diff = `diff --git a/pkg/client.go b/pkg/client.go
--- a/pkg/client.go
+++ b/pkg/client.go
@@ -1,2 +1,9 @@
 func fetch() error {
+  if err != nil {
+    return nil
+  }
+  if err != nil {}
+  _ = err
+  return nil
 }`;

  const result = analyzeDiff(diff);
  const swallowed = result.findings.filter((f) => f.rule === 'error-swallowed');
  assert.equal(swallowed.length, 3);
  assert.equal(result.failed, true);
});

test('detects Rust .unwrap() and .expect() in production code only', () => {
  const diff = `diff --git a/src/parser.rs b/src/parser.rs
--- a/src/parser.rs
+++ b/src/parser.rs
@@ -1,1 +1,3 @@
+let val = input.parse::<i32>().unwrap();
+let cfg = load().expect("config missing");
diff --git a/src/parser_test.rs b/src/parser_test.rs
--- a/src/parser_test.rs
+++ b/src/parser_test.rs
@@ -1,1 +1,2 @@
+let val = input.parse::<i32>().unwrap();`;

  const result = analyzeDiff(diff, { failOn: 'medium' });
  const unwraps = result.findings.filter((f) => f.rule === 'unsafe-unwrap');
  assert.equal(unwraps.length, 2);
  assert.ok(unwraps.every((f) => f.file === 'src/parser.rs'));
  assert.equal(result.failed, true);
});

test('formats valid SARIF 2.1.0 output', () => {
  const diff = `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,1 +1,2 @@
+// @ts-ignore
 export const x = 1;`;

  const result = analyzeDiff(diff);
  const sarif = JSON.parse(formatSarif(result));

  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs.length, 1);
  assert.equal(sarif.runs[0].tool.driver.name, 'quiet-break');
  assert.ok(sarif.runs[0].tool.driver.rules.length >= 7);
  assert.equal(sarif.runs[0].results.length, 1);
  assert.equal(sarif.runs[0].results[0].ruleId, 'suppression-added');
  assert.equal(sarif.runs[0].results[0].level, 'error');
  assert.equal(
    sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri,
    'src/app.ts'
  );
  assert.equal(
    sarif.runs[0].results[0].locations[0].physicalLocation.region.startLine,
    1
  );
});

test('AI review enriches findings and surfaces suggestions in markdown and text', async () => {
  const diff = `diff --git a/src/api.ts b/src/api.ts
--- a/src/api.ts
+++ b/src/api.ts
@@ -1,1 +1,2 @@
+// @ts-ignore
 export const x = 1;`;

  const result = analyzeDiff(diff);
  const mockFetch = async () => ({
    ok: true,
    async json() {
      return {
        choices: [
          {
            message: {
              content: JSON.stringify({
                reviews: [
                  {
                    index: 0,
                    likelyFalsePositive: false,
                    note: 'Real suppression',
                    suggestion: 'Fix the underlying type mismatch instead of suppressing it.',
                  },
                ],
              }),
            },
          },
        ],
      };
    },
  });

  const aiResult = await reviewFindingsWithAI(result.findings, {
    apiKey: 'test-key',
    fetchFn: mockFetch,
  });

  assert.equal(aiResult.reviewed, 1);
  assert.equal(aiResult.skipped, 0);
  result.findings = aiResult.findings;

  const md = formatMarkdown(result);
  assert.ok(md.includes('**AI:** Fix the underlying type mismatch'));
  const text = formatText(result);
  assert.ok(text.includes('AI fix: Fix the underlying type mismatch'));
});

test('AI review gracefully skips when API key is missing or HTTP fails', async () => {
  const findings = [
    { rule: 'suppression-added', severity: 'high', file: 'a.ts', line: 1, message: 'msg' },
  ];

  const prev = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    const missing = await reviewFindingsWithAI(findings, {});
    assert.equal(missing.reviewed, 0);
    assert.equal(missing.skipped, 1);
    assert.ok(missing.warning);
  } finally {
    if (prev !== undefined) process.env.OPENAI_API_KEY = prev;
  }

  const failed = await reviewFindingsWithAI(findings, {
    apiKey: 'test-key',
    fetchFn: async () => ({ ok: false, status: 500 }),
  });
  assert.equal(failed.reviewed, 0);
  assert.ok(failed.warning?.includes('HTTP 500'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDiff } from '../src/index.js';
import { COMMENT_MARKER, formatMarkdown, formatText } from '../src/reporter.js';

test('detects newly added suppression directives', () => {
  const diff = `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,2 +1,3 @@
+// @ts-ignore
 const user = getUser();
 export { user };`;

  const result = analyzeDiff(diff);
  assert.equal(result.failed, true);
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].rule, 'suppression-added');
  assert.equal(result.findings[0].severity, 'high');
});

test('does not flag suppression directives that were only moved', () => {
  const diff = `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,3 +1,3 @@
 const a = 1;
-// @ts-ignore
 const user = getUser();
+// @ts-ignore`;

  const result = analyzeDiff(diff);
  assert.equal(result.findings.filter((f) => f.rule === 'suppression-added').length, 0);
});

test('detects single-line and multi-line swallowed errors', () => {
  const diff = `diff --git a/src/api.ts b/src/api.ts
--- a/src/api.ts
+++ b/src/api.ts
@@ -1,2 +1,9 @@
+try {
+  await fetchData();
+} catch (e) {
+}
+try {
+  await fetchMore();
+} catch { return null; }
 export const ok = true;`;

  const result = analyzeDiff(diff);
  const swallowed = result.findings.filter((f) => f.rule === 'error-swallowed');
  assert.equal(swallowed.length, 2);
  assert.equal(result.failed, true);
});

test('detects Python broad except pass', () => {
  const diff = `diff --git a/app/worker.py b/app/worker.py
--- a/app/worker.py
+++ b/app/worker.py
@@ -1,2 +1,4 @@
 def run():
+    try:
+        do_work()
+    except Exception:
+        pass`;

  const result = analyzeDiff(diff);
  const swallowed = result.findings.filter((f) => f.rule === 'error-swallowed');
  assert.equal(swallowed.length, 1);
});

test('detects skipped tests and net assertion loss', () => {
  const diff = `diff --git a/test/auth.test.ts b/test/auth.test.ts
--- a/test/auth.test.ts
+++ b/test/auth.test.ts
@@ -1,5 +1,4 @@
-it('rejects bad token', () => {
-  expect(verify('bad')).toBe(false);
-  expect(verify('')).toBe(false);
+it.skip('rejects bad token', () => {
+  expect(verify('bad')).toBe(false);
 });`;

  const result = analyzeDiff(diff);
  const testFindings = result.findings.filter((f) => f.rule === 'test-weakened');
  assert.equal(testFindings.length, 2);
  assert.equal(testFindings[0].severity, 'high');
  assert.equal(testFindings[1].severity, 'medium');
});

test('detects removed validation guards in production code', () => {
  const diff = `diff --git a/src/billing.ts b/src/billing.ts
--- a/src/billing.ts
+++ b/src/billing.ts
@@ -1,5 +1,3 @@
 export function charge(amount: number) {
-  if (amount <= 0) {
-    throw new Error('Invalid amount');
-  }
   return amount * 100;
 }`;

  const result = analyzeDiff(diff, { failOn: 'medium' });
  const guards = result.findings.filter((f) => f.rule === 'guard-removed');
  assert.equal(guards.length, 1);
  assert.equal(guards[0].severity, 'medium');
  assert.equal(result.failed, true);
});

test('detects TypeScript type loosening', () => {
  const diff = `diff --git a/src/parser.ts b/src/parser.ts
--- a/src/parser.ts
+++ b/src/parser.ts
@@ -1,2 +1,3 @@
-export function parse(input: string): Record<string, string> {
+export function parse(input: string): any {
   return JSON.parse(input);
 }`;

  const result = analyzeDiff(diff);
  const loosened = result.findings.filter((f) => f.rule === 'type-loosened');
  assert.equal(loosened.length, 1);
  assert.equal(loosened[0].severity, 'medium');
  assert.equal(result.failed, false); // default failOn is 'high'
});

test('formats clean sticky markdown comment and text output', () => {
  const diff = `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,1 +1,2 @@
+// @ts-ignore
 export const x = 1;`;

  const result = analyzeDiff(diff);
  const md = formatMarkdown(result);
  assert.ok(md.startsWith(COMMENT_MARKER));
  assert.ok(md.includes('suppression-added'));
  assert.ok(md.includes('`src/app.ts:1`'));

  const text = formatText(result);
  assert.ok(text.includes('[HIGH] suppression-added'));
  assert.ok(text.includes('Status: FAIL'));
});

test('flags manifest changes without accompanying tests', () => {
  const diff = `diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -1,3 +1,4 @@
   "dependencies": {
+    "lodash": "^4.17.21"
   }`;

  const result = analyzeDiff(diff);
  const drift = result.findings.filter((f) => f.rule === 'scope-drift');
  assert.equal(drift.length, 1);
  assert.equal(drift[0].severity, 'low');
});

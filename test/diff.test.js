import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDiff } from '../src/diff.js';

test('parseDiff extracts added/removed lines and line numbers', () => {
  const raw = `diff --git a/src/auth.ts b/src/auth.ts
index 1111111..2222222 100644
--- a/src/auth.ts
+++ b/src/auth.ts
@@ -10,4 +10,4 @@ export function check(user: User) {
   if (!user) {
-    throw new Error('Unauthorized');
+    return null;
   }
 }`;

  const files = parseDiff(raw);
  assert.equal(files.length, 1);
  assert.equal(files[0].path, 'src/auth.ts');
  assert.equal(files[0].status, 'modified');
  assert.deepEqual(files[0].removed, [{ line: 11, content: "    throw new Error('Unauthorized');" }]);
  assert.deepEqual(files[0].added, [{ line: 11, content: '    return null;' }]);
});

test('parseDiff returns empty array on empty input', () => {
  assert.deepEqual(parseDiff(''), []);
  assert.deepEqual(parseDiff('   \n  '), []);
});

test('parseDiff tracks added and deleted file statuses', () => {
  const raw = `diff --git a/src/new.js b/src/new.js
new file mode 100644
--- /dev/null
+++ b/src/new.js
@@ -0,0 +1,2 @@
+export const a = 1;
+export const b = 2;
diff --git a/src/old.js b/src/old.js
deleted file mode 100644
--- a/src/old.js
+++ /dev/null
@@ -1,1 +0,0 @@
-export const legacy = true;`;

  const files = parseDiff(raw);
  assert.equal(files.length, 2);
  assert.equal(files[0].status, 'added');
  assert.equal(files[0].added.length, 2);
  assert.equal(files[1].status, 'deleted');
  assert.equal(files[1].removed.length, 1);
});

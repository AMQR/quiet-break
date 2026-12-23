/**
 * @typedef {{ line: number, content: string }} DiffLine
 * @typedef {{ oldStart: number, newStart: number, added: DiffLine[], removed: DiffLine[] }} DiffHunk
 * @typedef {{
 *   path: string,
 *   oldPath: string,
 *   status: 'added' | 'modified' | 'deleted' | 'renamed',
 *   hunks: DiffHunk[],
 *   added: DiffLine[],
 *   removed: DiffLine[]
 * }} DiffFile
 */

/**
 * Parse a unified git diff string into structured file entries.
 * @param {string} rawDiff
 * @returns {DiffFile[]}
 */
export function parseDiff(rawDiff) {
  if (!rawDiff || !rawDiff.trim()) {
    return [];
  }

  /** @type {DiffFile[]} */
  const files = [];
  const lines = rawDiff.replace(/\r\n/g, '\n').split('\n');

  /** @type {DiffFile | null} */
  let currentFile = null;
  /** @type {DiffHunk | null} */
  let currentHunk = null;
  let oldLine = 0;
  let newLine = 0;

  for (const line of lines) {
    if (line.startsWith('diff --git ')) {
      const match = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
      const oldPath = match ? match[1] : '';
      const newPath = match ? match[2] : '';
      currentFile = {
        path: newPath,
        oldPath,
        status: 'modified',
        hunks: [],
        added: [],
        removed: [],
      };
      files.push(currentFile);
      currentHunk = null;
      continue;
    }

    if (!currentFile) {
      continue;
    }

    if (line.startsWith('new file mode ')) {
      currentFile.status = 'added';
      continue;
    }
    if (line.startsWith('deleted file mode ')) {
      currentFile.status = 'deleted';
      continue;
    }
    if (line.startsWith('rename from ')) {
      currentFile.status = 'renamed';
      currentFile.oldPath = line.slice('rename from '.length).trim();
      continue;
    }
    if (line.startsWith('rename to ')) {
      currentFile.path = line.slice('rename to '.length).trim();
      continue;
    }
    if (line.startsWith('--- ')) {
      const p = line.slice(4).trim();
      if (p !== '/dev/null') {
        currentFile.oldPath = p.replace(/^a\//, '');
      }
      continue;
    }
    if (line.startsWith('+++ ')) {
      const p = line.slice(4).trim();
      if (p !== '/dev/null') {
        currentFile.path = p.replace(/^b\//, '');
      }
      continue;
    }

    if (line.startsWith('@@ ')) {
      const match = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (match) {
        oldLine = Number.parseInt(match[1], 10);
        newLine = Number.parseInt(match[2], 10);
        currentHunk = {
          oldStart: oldLine,
          newStart: newLine,
          added: [],
          removed: [],
        };
        currentFile.hunks.push(currentHunk);
      }
      continue;
    }

    if (!currentHunk) {
      continue;
    }

    if (line.startsWith('+')) {
      const entry = { line: newLine, content: line.slice(1) };
      currentHunk.added.push(entry);
      currentFile.added.push(entry);
      newLine += 1;
    } else if (line.startsWith('-')) {
      const entry = { line: oldLine, content: line.slice(1) };
      currentHunk.removed.push(entry);
      currentFile.removed.push(entry);
      oldLine += 1;
    } else if (line.startsWith(' ')) {
      oldLine += 1;
      newLine += 1;
    }
  }

  return files;
}

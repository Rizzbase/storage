'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_ERROR_SAMPLES = 50;
const MAX_TREE_CHILDREN = 200;

/**
 * Read-only folder/drive scanner.
 *
 * Walks `root` without following symlinks or reparse points, records
 * access-denied and other per-entry errors instead of failing, and
 * aggregates folder sizes, extension totals and the largest files.
 * It never creates, moves or deletes anything it scans.
 */
async function scan(root, options = {}) {
  const onProgress = options.onProgress || null;
  const files = new Map(); // relative path -> { size, mtimeMs }
  const errors = [];
  let errorCount = 0;
  let scanned = 0;

  const recordError = (entryPath, err) => {
    errorCount += 1;
    if (errors.length < MAX_ERROR_SAMPLES) {
      errors.push({ path: entryPath, message: err.code || err.message || String(err) });
    }
  };

  // Iterative stack walk: no recursion depth limit on deep trees.
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (err) {
      recordError(dir, err);
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      try {
        // Dirent type bits come from the directory entry itself, so
        // symlinks/junctions are identified without following them.
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.isFile()) {
          const stat = await fs.lstat(full);
          if (!stat.isFile()) continue;
          const rel = path.relative(root, full).split(path.sep).join('/');
          files.set(rel, { size: stat.size, mtimeMs: stat.mtimeMs });
          scanned += 1;
          if (onProgress && scanned % 2000 === 0) onProgress(scanned);
        }
        // Sockets, FIFOs and devices are ignored: they hold no disk space.
      } catch (err) {
        recordError(full, err);
      }
    }
  }

  return buildSnapshot(root, files, errors, errorCount);
}

function buildSnapshot(root, files, errors = [], errorCount = errors.length) {
  const folderTotals = new Map(); // folder rel path -> bytes (recursive)
  const extensionTotals = new Map(); // ".mkv" -> { size, count }
  let totalBytes = 0;

  for (const [rel, info] of files) {
    totalBytes += info.size;
    const parts = rel.split('/');
    for (let i = 1; i < parts.length; i += 1) {
      const folder = parts.slice(0, i).join('/');
      folderTotals.set(folder, (folderTotals.get(folder) || 0) + info.size);
    }
    const ext = extensionOf(parts[parts.length - 1]);
    const bucket = extensionTotals.get(ext) || { size: 0, count: 0 };
    bucket.size += info.size;
    bucket.count += 1;
    extensionTotals.set(ext, bucket);
  }

  const folders = [...folderTotals.entries()]
    .map(([folderPath, size]) => ({ path: folderPath, size }))
    .sort((a, b) => b.size - a.size);

  const extensions = [...extensionTotals.entries()]
    .map(([ext, bucket]) => ({ ext, size: bucket.size, count: bucket.count }))
    .sort((a, b) => b.size - a.size);

  const largestFiles = [...files.entries()]
    .map(([filePath, info]) => ({ path: filePath, size: info.size, mtimeMs: info.mtimeMs }))
    .sort((a, b) => b.size - a.size)
    .slice(0, 100);

  return {
    root,
    rootLabel: path.basename(root) || root,
    scannedAt: new Date().toISOString(),
    totalBytes,
    fileCount: files.size,
    files,
    folders,
    extensions,
    largestFiles,
    tree: buildTree(files),
    errors,
    errorCount,
  };
}

/** Nested { name, path, size, children } tree, children sorted by size. */
function buildTree(files) {
  const rootNode = { name: '', path: '', size: 0, children: new Map() };
  for (const [rel, info] of files) {
    const parts = rel.split('/');
    let node = rootNode;
    node.size += info.size;
    for (let i = 0; i < parts.length; i += 1) {
      const name = parts[i];
      if (!node.children.has(name)) {
        node.children.set(name, {
          name,
          path: parts.slice(0, i + 1).join('/'),
          size: 0,
          children: new Map(),
          isFile: i === parts.length - 1,
        });
      }
      node = node.children.get(name);
      node.size += info.size;
    }
  }
  return finalizeNode(rootNode);
}

function finalizeNode(node) {
  let children = [...node.children.values()]
    .sort((a, b) => b.size - a.size)
    .map(finalizeNode);
  if (children.length > MAX_TREE_CHILDREN) {
    const rest = children.slice(MAX_TREE_CHILDREN);
    children = children.slice(0, MAX_TREE_CHILDREN);
    children.push({
      name: `…and ${rest.length} smaller items`,
      path: node.path,
      size: rest.reduce((sum, child) => sum + child.size, 0),
      children: [],
      isFile: false,
      isOther: true,
    });
  }
  return {
    name: node.name,
    path: node.path,
    size: node.size,
    isFile: Boolean(node.isFile),
    isOther: Boolean(node.isOther),
    children,
  };
}

function extensionOf(fileName) {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return '(none)';
  return fileName.slice(dot).toLowerCase();
}

module.exports = { scan, buildSnapshot, buildTree, extensionOf };

'use strict';

/**
 * Growth diff between two snapshots of the same root.
 * Answers "what changed since the last scan?" — new, grown, shrunk
 * and deleted files, biggest movers first.
 */
function diffSnapshots(previous, current, limit = 100) {
  const changes = [];
  const paths = new Set([...previous.files.keys(), ...current.files.keys()]);
  for (const filePath of paths) {
    const before = previous.files.get(filePath);
    const after = current.files.get(filePath);
    if (!before && after) {
      changes.push({ kind: 'new', path: filePath, delta: after.size, size: after.size });
    } else if (before && !after) {
      changes.push({ kind: 'deleted', path: filePath, delta: -before.size, size: 0 });
    } else if (before.size !== after.size) {
      changes.push({
        kind: after.size > before.size ? 'grown' : 'shrunk',
        path: filePath,
        delta: after.size - before.size,
        size: after.size,
      });
    }
  }
  changes.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.path.localeCompare(b.path));

  const summary = { new: 0, grown: 0, shrunk: 0, deleted: 0, netDelta: 0 };
  for (const change of changes) {
    summary[change.kind] += 1;
    summary.netDelta += change.delta;
  }

  return {
    fromScannedAt: previous.scannedAt,
    toScannedAt: current.scannedAt,
    summary,
    topMovers: changes.slice(0, limit),
    totalChanges: changes.length,
  };
}

/**
 * Folder-level diff against a stored memory layer (see
 * src/history/memory-layer.js). History deliberately keeps aggregates,
 * not every file, so cross-session growth is reported per folder.
 */
function diffMemoryLayer(previousLayer, current, limit = 50) {
  const before = new Map((previousLayer.folders || []).map((f) => [f.path, f.size]));
  const after = new Map(current.folders.map((f) => [f.path, f.size]));
  const changes = [];
  for (const folderPath of new Set([...before.keys(), ...after.keys()])) {
    const delta = (after.get(folderPath) || 0) - (before.get(folderPath) || 0);
    if (delta !== 0) {
      changes.push({
        kind: !before.has(folderPath) ? 'new' : !after.has(folderPath) ? 'deleted' : delta > 0 ? 'grown' : 'shrunk',
        path: folderPath,
        delta,
        size: after.get(folderPath) || 0,
      });
    }
  }
  changes.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.path.localeCompare(b.path));
  return {
    fromScannedAt: previousLayer.scannedAt,
    toScannedAt: current.scannedAt,
    netDelta: current.totalBytes - (previousLayer.totalBytes || 0),
    topMovers: changes.slice(0, limit),
    totalChanges: changes.length,
  };
}

module.exports = { diffSnapshots, diffMemoryLayer };

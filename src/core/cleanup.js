'use strict';

const { extensionOf } = require('./scanner');

/**
 * Safe cleanup planner.
 *
 * Proposal only: this module classifies files into safe / review /
 * never-touch and reports how much space each group represents.
 * It deletes and moves nothing — ever. Acting on a plan is a later,
 * explicitly approved step with a quarantine folder and undo log.
 */

// System binaries and OS locations: hands off, no exceptions.
const NEVER_TOUCH_EXTS = new Set(['.dll', '.sys', '.drv', '.ocx']);
const NEVER_TOUCH_DIRS = new Set(['windows', 'system32', 'syswow64', 'program files', 'program files (x86)']);

// Regenerable clutter: temp and cache locations/extensions.
const SAFE_DIRS = new Set(['temp', 'tmp', 'cache', 'caches', '.cache', 'crashpad']);
const SAFE_EXTS = new Set(['.tmp', '.log', '.cache', '.dmp', '.old']);

// Big things a human should decide on: installers, images, archives, media.
const REVIEW_EXTS = new Set([
  '.msi', '.iso', '.img', '.zip', '.rar', '.7z', '.tar', '.gz',
  '.mkv', '.mp4', '.avi', '.mov', '.webm',
]);

const MAX_ITEMS_PER_CATEGORY = 50;

function classify(relPath) {
  const parts = relPath.split('/');
  const dirs = parts.slice(0, -1).map((part) => part.toLowerCase());
  const ext = extensionOf(parts[parts.length - 1]);

  if (NEVER_TOUCH_EXTS.has(ext) || dirs.some((dir) => NEVER_TOUCH_DIRS.has(dir))) {
    return { category: 'neverTouch', reason: 'System file or protected location' };
  }
  if (SAFE_EXTS.has(ext) || dirs.some((dir) => SAFE_DIRS.has(dir))) {
    return { category: 'safe', reason: 'Temporary or cache data, regenerated as needed' };
  }
  if (REVIEW_EXTS.has(ext)) {
    return { category: 'review', reason: 'Large installer, archive or media — your call' };
  }
  return null;
}

function cleanupPlan(snapshot) {
  const plan = {
    safe: { items: [], totalBytes: 0, fileCount: 0 },
    review: { items: [], totalBytes: 0, fileCount: 0 },
    neverTouch: { items: [], totalBytes: 0, fileCount: 0 },
  };

  const sorted = [...snapshot.files.entries()]
    .map(([filePath, info]) => ({ path: filePath, size: info.size, mtimeMs: info.mtimeMs }))
    .sort((a, b) => b.size - a.size);

  for (const file of sorted) {
    const verdict = classify(file.path);
    if (!verdict) continue;
    const bucket = plan[verdict.category];
    bucket.totalBytes += file.size;
    bucket.fileCount += 1;
    if (bucket.items.length < MAX_ITEMS_PER_CATEGORY) {
      bucket.items.push({ ...file, reason: verdict.reason });
    }
  }

  return plan;
}

module.exports = { cleanupPlan, classify };

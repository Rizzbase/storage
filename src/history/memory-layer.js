'use strict';

/**
 * The memory layer: the only thing scan history stores.
 *
 * A full drive scan can name hundreds of thousands of files. History
 * keeps aggregates instead — totals, top folders, extension breakdown,
 * largest files, the cleanup plan summary and top growth — so the
 * encrypted .rizz project stays far below the SDK's 64 MiB whole-file
 * limit and answers "what changed?" without becoming a second copy
 * of the drive's directory listing.
 */

const MAX_HISTORY_BYTES = 64 * 1024 * 1024; // Rizzbase SDK whole-file cap
const TOP_FOLDERS = 200;
const TOP_EXTENSIONS = 50;
const TOP_FILES = 100;
const TOP_MOVERS = 100;

function buildMemoryLayer(snapshot, plan, diff) {
  return {
    schema: 1,
    rootLabel: snapshot.rootLabel,
    scannedAt: snapshot.scannedAt,
    totalBytes: snapshot.totalBytes,
    fileCount: snapshot.fileCount,
    errorCount: snapshot.errorCount,
    folders: snapshot.folders.slice(0, TOP_FOLDERS),
    extensions: snapshot.extensions.slice(0, TOP_EXTENSIONS),
    largestFiles: snapshot.largestFiles.slice(0, TOP_FILES),
    cleanup: plan
      ? {
          safeBytes: plan.safe.totalBytes,
          safeFiles: plan.safe.fileCount,
          reviewBytes: plan.review.totalBytes,
          reviewFiles: plan.review.fileCount,
          neverTouchBytes: plan.neverTouch.totalBytes,
        }
      : null,
    growth: diff
      ? {
          fromScannedAt: diff.fromScannedAt,
          netDelta: diff.summary ? diff.summary.netDelta : diff.netDelta,
          topMovers: (diff.topMovers || []).slice(0, TOP_MOVERS),
        }
      : null,
    // Reserved for the quarantine step: approved moves land here with
    // enough detail to undo them. Empty until that feature ships.
    undoLog: [],
  };
}

function estimateBytes(layer) {
  return Buffer.byteLength(JSON.stringify(layer), 'utf8');
}

/** Throws if a layer would breach the SDK cap. Returns its byte size. */
function assertWithinCap(layer) {
  const bytes = estimateBytes(layer);
  if (bytes > MAX_HISTORY_BYTES) {
    const err = new Error(
      `Scan history entry is ${(bytes / 1024 / 1024).toFixed(1)} MiB, over the 64 MiB Rizzbase limit. ` +
        'Refusing to store it rather than truncating silently.',
    );
    err.code = 'HISTORY_TOO_LARGE';
    throw err;
  }
  return bytes;
}

module.exports = { buildMemoryLayer, estimateBytes, assertWithinCap, MAX_HISTORY_BYTES };

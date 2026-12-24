'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { scan } = require('../src/core/scanner');
const { cleanupPlan } = require('../src/core/cleanup');
const { buildMemoryLayer, assertWithinCap, MAX_HISTORY_BYTES } = require('../src/history/memory-layer');
const { RizzHistory, describeHistoryError } = require('../src/history/rizz-history');

test('memory layer keeps aggregates only, well under the 64 MiB cap', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rizzbase-storage-history-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'Movies'));
  await fs.writeFile(path.join(root, 'Movies/a.mkv'), Buffer.alloc(1_000_000));

  const snapshot = await scan(root);
  const layer = buildMemoryLayer(snapshot, cleanupPlan(snapshot), null);

  assert.equal(layer.rootLabel, path.basename(root));
  assert.equal(layer.totalBytes, 1_000_000);
  assert.equal(layer.cleanup.reviewBytes, 1_000_000);
  assert.deepEqual(layer.undoLog, []);
  assert.ok(assertWithinCap(layer) < MAX_HISTORY_BYTES);
  // No full file map and no absolute root path in what gets stored.
  assert.equal(layer.files, undefined);
  assert.ok(!JSON.stringify(layer).includes(root));
});

test('cap guard refuses oversized layers instead of truncating', () => {
  const huge = { blob: 'x'.repeat(MAX_HISTORY_BYTES + 1) };
  assert.throws(() => assertWithinCap(huge), /64 MiB/);
});

test('history adapter drives the official SDK shape', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rizzbase-storage-sdk-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const filePath = path.join(dir, 'scan-history.rizz');

  // In-memory stand-in with the documented SDK surface, so the adapter
  // logic is tested without the engine binary. The real SDK is the
  // npm `rizzbase` package; this fake never touches .rizz bytes.
  const store = { collections: [], documents: new Map() };
  class FakeRizzbase {
    constructor(file, passphrase) {
      this.file = file;
      this.passphrase = passphrase;
    }
    async create() { await fs.writeFile(this.file, 'sealed'); }
    async open() { await fs.access(this.file); }
    async listCollections() { return store.collections; }
    async createCollection(name) {
      const collection = { id: `col-${store.collections.length + 1}`, name };
      store.collections.push(collection);
      return collection;
    }
    async createDocument(collectionId, id, data) {
      store.documents.set(`${collectionId}/${id}`, { id, data });
    }
    async listDocuments(collectionId) {
      return [...store.documents.entries()]
        .filter(([key]) => key.startsWith(`${collectionId}/`))
        .map(([, doc]) => doc);
    }
  }
  const deps = { loadSdk: () => ({ Rizzbase: FakeRizzbase }) };

  const layer = {
    schema: 1, rootLabel: 'Drive', scannedAt: '2026-12-24T00:00:00.000Z',
    totalBytes: 42, fileCount: 1, folders: [], extensions: [], largestFiles: [],
    cleanup: null, growth: null, undoLog: [],
  };

  const first = new RizzHistory(filePath, 'correct horse', deps);
  await first.appendScan(layer);
  first.close();
  assert.equal(first.passphrase, null);

  const second = new RizzHistory(filePath, 'correct horse', deps);
  const scans = await second.listScans();
  assert.equal(scans.length, 1);
  assert.equal(scans[0].totalBytes, 42);
  assert.equal((await second.latestScan()).rootLabel, 'Drive');
  second.close();
});

test('engine-missing and wrong-passphrase errors read plainly', () => {
  assert.match(describeHistoryError({ code: 'BINARY_UNAVAILABLE' }), /engine is not installed/);
  assert.match(describeHistoryError({ code: 'AUTHENTICATION_FAILED' }), /no recovery/);
});

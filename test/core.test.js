'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { scan } = require('../src/core/scanner');
const { diffSnapshots } = require('../src/core/diff');
const { cleanupPlan } = require('../src/core/cleanup');
const { squarify } = require('../src/renderer/treemap');

const MB = 1_000_000;

async function makeTree(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rizzbase-storage-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const make = async (rel, megabytes) => {
    const full = path.join(root, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, Buffer.alloc(Math.round(megabytes * MB)));
  };
  // Same shape as the original logic prototype.
  await make('Movies/a.mkv', 5);
  await make('Movies/b.mkv', 3);
  await make('App/x.dll', 4);
  await make('Temp/junk.tmp', 2);
  await make('Cache/c.cache', 0.5);
  await make('Downloads/setup.msi', 1.5);
  await make('Docs/note.txt', 0);
  return { root, make };
}

test('scanner aggregates folders, extensions and totals', async (t) => {
  const { root } = await makeTree(t);
  const snapshot = await scan(root);

  assert.equal(snapshot.fileCount, 7);
  assert.equal(snapshot.totalBytes, 16 * MB);
  assert.equal(snapshot.errorCount, 0);
  assert.deepEqual(snapshot.folders[0], { path: 'Movies', size: 8 * MB });
  assert.deepEqual(snapshot.extensions[0], { ext: '.mkv', size: 8 * MB, count: 2 });
  assert.equal(snapshot.largestFiles[0].path, 'Movies/a.mkv');
  assert.equal(snapshot.tree.size, 16 * MB);
  assert.equal(snapshot.tree.children[0].name, 'Movies');
});

test('cleanup plan splits safe, review and never-touch, deleting nothing', async (t) => {
  const { root } = await makeTree(t);
  const snapshot = await scan(root);
  const plan = cleanupPlan(snapshot);

  assert.equal(plan.safe.totalBytes, 2.5 * MB); // temp + cache
  assert.equal(plan.review.totalBytes, 9.5 * MB); // movies + installer
  assert.equal(plan.neverTouch.totalBytes, 4 * MB); // the .dll
  assert.equal(plan.neverTouch.items[0].path, 'App/x.dll');

  // Everything is still on disk afterwards.
  const after = await scan(root);
  assert.equal(after.totalBytes, snapshot.totalBytes);
  assert.equal(after.fileCount, snapshot.fileCount);
});

test('diff catches exactly the new, grown and deleted files', async (t) => {
  const { root, make } = await makeTree(t);
  const before = await scan(root);

  await make('Movies/c.mkv', 2);
  await fs.appendFile(path.join(root, 'Cache/c.cache'), Buffer.alloc(1.5 * MB));
  await fs.rm(path.join(root, 'Downloads/setup.msi'));

  const after = await scan(root);
  const diff = diffSnapshots(before, after);

  assert.equal(diff.totalChanges, 3);
  assert.deepEqual(
    diff.topMovers.map((c) => [c.kind, c.path, c.delta]),
    [
      ['new', 'Movies/c.mkv', 2 * MB],
      ['grown', 'Cache/c.cache', 1.5 * MB],
      ['deleted', 'Downloads/setup.msi', -1.5 * MB],
    ],
  );
  assert.equal(diff.summary.netDelta, 2 * MB);
});

test('scanner survives symlinks without following them', async (t) => {
  const { root } = await makeTree(t);
  try {
    await fs.symlink(path.join(root, 'Movies'), path.join(root, 'MoviesLink'), 'junction');
  } catch {
    t.skip('symlink creation not permitted here');
    return;
  }
  const snapshot = await scan(root);
  assert.equal(snapshot.totalBytes, 16 * MB);
});

test('squarify fills the rectangle proportionally', () => {
  const items = [{ size: 8 }, { size: 4 }, { size: 2 }, { size: 1 }, { size: 1 }];
  const rects = squarify(items, 0, 0, 400, 300);
  assert.equal(rects.length, items.length);
  const areas = rects.map((r) => r.width * r.height);
  const total = areas.reduce((sum, area) => sum + area, 0);
  assert.ok(Math.abs(total - 400 * 300) < 1);
  // Largest item gets roughly half the area (8 of 16).
  assert.ok(Math.abs(areas[0] / total - 0.5) < 0.01);
  for (const rect of rects) {
    assert.ok(rect.x >= 0 && rect.y >= 0);
    assert.ok(rect.x + rect.width <= 400.01 && rect.y + rect.height <= 300.01);
  }
});

'use strict';

/* global squarify */

const els = {
  pick: document.getElementById('pick'),
  rescan: document.getElementById('rescan'),
  status: document.getElementById('status'),
  results: document.getElementById('results'),
  stats: document.getElementById('stats'),
  breadcrumb: document.getElementById('breadcrumb'),
  treemap: document.getElementById('treemap'),
  folderTree: document.getElementById('folder-tree'),
  extensions: document.getElementById('extensions'),
  largestFiles: document.getElementById('largest-files'),
  growthPanel: document.getElementById('growth-panel'),
  growth: document.getElementById('growth'),
  plan: document.getElementById('plan'),
  passphrase: document.getElementById('passphrase'),
  unlock: document.getElementById('unlock'),
  saveHistory: document.getElementById('save-history'),
  lock: document.getElementById('lock'),
  historyState: document.getElementById('history-state'),
};

let currentRoot = null;
let currentTree = null;
let trail = []; // nodes from scan root down to the treemap focus
let drawnBlocks = [];

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  const sign = bytes < 0 ? '-' : '';
  let value = Math.abs(bytes);
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${sign}${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function setStatus(message) {
  els.status.textContent = message;
}

window.storage.onScanProgress((count) => {
  setStatus(`Scanning… ${count.toLocaleString()} files so far. Nothing is being changed.`);
});

async function runScan(root) {
  currentRoot = root;
  els.pick.disabled = true;
  els.rescan.disabled = true;
  setStatus('Scanning… this only reads. Nothing is moved or deleted.');
  try {
    const result = await window.storage.scan(root);
    render(result);
    setStatus(
      `Scanned ${result.rootLabel}: ${formatBytes(result.totalBytes)} across ` +
      `${result.fileCount.toLocaleString()} files` +
      (result.errorCount ? ` (${result.errorCount} entries skipped — no access).` : '.'),
    );
  } catch (err) {
    setStatus(`Scan failed: ${err.message || err}`);
  } finally {
    els.pick.disabled = false;
    els.rescan.disabled = !currentRoot;
  }
}

els.pick.addEventListener('click', async () => {
  const root = await window.storage.pickFolder();
  if (root) runScan(root);
});
els.rescan.addEventListener('click', () => {
  if (currentRoot) runScan(currentRoot);
});

function render(result) {
  els.results.hidden = false;
  currentTree = result.tree;
  trail = [result.tree];

  const reclaimable = result.plan.safe.totalBytes;
  els.stats.innerHTML = [
    [formatBytes(result.totalBytes), `in ${escapeHtml(result.rootLabel)}`],
    [result.fileCount.toLocaleString(), 'files scanned'],
    [formatBytes(reclaimable), 'looks safely reclaimable'],
    [result.diff ? formatBytes(result.diff.summary ? result.diff.summary.netDelta : result.diff.netDelta) : '—',
      result.diff ? 'change since last scan' : 'scan again to see growth'],
  ].map(([value, label]) =>
    `<div class="stat"><div class="value">${escapeHtml(value)}</div><div class="label">${escapeHtml(label)}</div></div>`,
  ).join('');

  drawTreemap();
  renderBreadcrumb(result.rootLabel);
  els.folderTree.innerHTML = renderTree(result.tree.children, 0) || '<p class="hint">No folders found.</p>';

  const maxExt = result.extensions.length ? result.extensions[0].size : 1;
  els.extensions.innerHTML = result.extensions.map((entry) => `
    <div class="bar-row">
      <div class="bar-label"><span>${escapeHtml(entry.ext)} · ${entry.count.toLocaleString()} files</span><span>${formatBytes(entry.size)}</span></div>
      <div class="bar"><div style="width:${Math.max(1, (entry.size / maxExt) * 100)}%"></div></div>
    </div>`).join('') || '<p class="hint">No files found.</p>';

  els.largestFiles.innerHTML = result.largestFiles.slice(0, 15).map((file) =>
    `<div class="row"><span class="path" title="${escapeHtml(file.path)}">${escapeHtml(file.path)}</span><span class="size">${formatBytes(file.size)}</span></div>`,
  ).join('') || '<p class="hint">No files found.</p>';

  if (result.diff && result.diff.topMovers.length > 0) {
    els.growthPanel.hidden = false;
    els.growth.innerHTML = result.diff.topMovers.slice(0, 20).map((change) => `
      <div class="row">
        <span class="path">${escapeHtml(change.kind)} · ${escapeHtml(change.path)}</span>
        <span class="size ${change.delta >= 0 ? 'delta-up' : 'delta-down'}">${change.delta >= 0 ? '+' : ''}${formatBytes(change.delta)}</span>
      </div>`).join('');
  } else {
    els.growthPanel.hidden = true;
  }

  els.plan.innerHTML = [
    ['safe', 'Safe to remove', result.plan.safe],
    ['review', 'Review first', result.plan.review],
    ['never', 'Never touch', result.plan.neverTouch],
  ].map(([cls, title, bucket]) => `
    <div class="plan-card ${cls}">
      <h3>${title}</h3>
      <div class="total">${formatBytes(bucket.totalBytes)}</div>
      <div class="count">${bucket.fileCount.toLocaleString()} files</div>
      ${bucket.items.slice(0, 8).map((item) =>
        `<div class="row"><span class="path" title="${escapeHtml(item.path)} — ${escapeHtml(item.reason)}">${escapeHtml(item.path)}</span><span class="size">${formatBytes(item.size)}</span></div>`,
      ).join('')}
    </div>`).join('');
}

function renderTree(children, depth) {
  if (depth > 3) return '';
  return children.slice(0, 30).map((node) => {
    const label = `${escapeHtml(node.name)} — ${formatBytes(node.size)}`;
    if (!node.children || node.children.length === 0) {
      return `<div class="row leaf"><span class="path">${label}</span></div>`;
    }
    return `<details ${depth === 0 ? 'open' : ''}><summary>${label}</summary>${renderTree(node.children, depth + 1)}</details>`;
  }).join('');
}

function renderBreadcrumb(rootLabel) {
  els.breadcrumb.innerHTML = trail.map((node, index) => {
    const name = index === 0 ? rootLabel : node.name;
    const sep = index < trail.length - 1 ? '<span>›</span>' : '';
    return `<button data-depth="${index}">${escapeHtml(name)}</button>${sep}`;
  }).join('');
  els.breadcrumb.querySelectorAll('button').forEach((button) => {
    button.addEventListener('click', () => {
      trail = trail.slice(0, Number(button.dataset.depth) + 1);
      renderBreadcrumb(rootLabel);
      drawTreemap();
    });
  });
}

const PALETTE = ['#4cc38a', '#5b8def', '#e5b567', '#b07fe8', '#e06c5f', '#4fb8c9', '#8a9a5b', '#d17fb0'];

function colorFor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

function drawTreemap() {
  const focus = trail[trail.length - 1];
  const canvas = els.treemap;
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.clearRect(0, 0, width, height);

  const children = (focus.children || []).filter((child) => child.size > 0);
  drawnBlocks = [];
  if (children.length === 0) {
    ctx.fillStyle = '#93a1b0';
    ctx.font = '14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Nothing to map here.', 16, 28);
    return;
  }

  const rects = squarify(children, 0, 0, width, height);
  children.forEach((child, index) => {
    const rect = rects[index];
    if (!rect || rect.width < 2 || rect.height < 2) return;
    ctx.fillStyle = colorFor(child.name);
    ctx.globalAlpha = 0.82;
    ctx.fillRect(rect.x + 1, rect.y + 1, rect.width - 2, rect.height - 2);
    ctx.globalAlpha = 1;
    drawnBlocks.push({ node: child, rect });

    if (rect.width > 90 && rect.height > 36) {
      ctx.fillStyle = 'rgba(8, 12, 10, 0.88)';
      ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
      const label = child.name.length > 28 ? `${child.name.slice(0, 27)}…` : child.name;
      ctx.fillText(label, rect.x + 8, rect.y + 20, rect.width - 14);
      ctx.font = '12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(formatBytes(child.size), rect.x + 8, rect.y + 38, rect.width - 14);
    }
  });
}

els.treemap.addEventListener('click', (event) => {
  const bounds = els.treemap.getBoundingClientRect();
  const x = event.clientX - bounds.left;
  const y = event.clientY - bounds.top;
  const hit = drawnBlocks.find(({ rect }) =>
    x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height);
  if (hit && hit.node.children && hit.node.children.length > 0 && !hit.node.isOther) {
    trail.push(hit.node);
    renderBreadcrumb(currentTree ? els.breadcrumb.querySelector('button').textContent : 'Root');
    drawTreemap();
  }
});

window.addEventListener('resize', () => {
  if (!els.results.hidden) drawTreemap();
});

// --- Encrypted history -------------------------------------------------

els.unlock.addEventListener('click', async () => {
  const passphrase = els.passphrase.value;
  if (!passphrase) {
    els.historyState.textContent = 'Enter a passphrase first. It is never stored and cannot be recovered.';
    return;
  }
  els.unlock.disabled = true;
  const result = await window.storage.unlockHistory(passphrase);
  els.passphrase.value = '';
  els.unlock.disabled = false;
  if (result.ok) {
    els.saveHistory.disabled = false;
    els.lock.disabled = false;
    els.historyState.textContent = result.scanCount > 0
      ? `Unlocked. ${result.scanCount} saved scan${result.scanCount === 1 ? '' : 's'}; latest ${new Date(result.latest.scannedAt).toLocaleString()} (${result.latest.rootLabel}).`
      : 'Unlocked. No saved scans yet — run a scan, then save it here.';
  } else {
    els.historyState.textContent = result.message;
  }
});

els.saveHistory.addEventListener('click', async () => {
  const result = await window.storage.saveToHistory();
  els.historyState.textContent = result.message;
});

els.lock.addEventListener('click', async () => {
  await window.storage.lockHistory();
  els.saveHistory.disabled = true;
  els.lock.disabled = true;
  els.historyState.textContent = 'Locked. History stays sealed in its .rizz file on this machine.';
});

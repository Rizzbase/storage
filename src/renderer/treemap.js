'use strict';

/**
 * Squarified treemap layout (Bruls, Huizing & van Wijk).
 * Lays `items` ({ size, ... }) into a rectangle, keeping blocks as
 * close to square as possible so sizes stay easy to compare.
 * Returns rects in the same order as the input.
 */
function squarify(items, x, y, width, height) {
  const total = items.reduce((sum, item) => sum + item.size, 0);
  if (total <= 0 || width <= 0 || height <= 0) return items.map(() => null);

  const scale = (width * height) / total;
  const scaled = items.map((item) => ({ item, area: item.size * scale }));
  const rects = new Map();

  let row = [];
  let rect = { x, y, width, height };

  const worstRatio = (candidateRow, side) => {
    const rowArea = candidateRow.reduce((sum, entry) => sum + entry.area, 0);
    if (rowArea <= 0) return Infinity;
    const thickness = rowArea / side;
    let worst = 0;
    for (const entry of candidateRow) {
      const length = entry.area / thickness;
      worst = Math.max(worst, thickness / length, length / thickness);
    }
    return worst;
  };

  const layoutRow = () => {
    const rowArea = row.reduce((sum, entry) => sum + entry.area, 0);
    if (rect.width >= rect.height) {
      const thickness = rowArea / rect.height;
      let cy = rect.y;
      for (const entry of row) {
        const length = entry.area / thickness;
        rects.set(entry.item, { x: rect.x, y: cy, width: thickness, height: length });
        cy += length;
      }
      rect = { x: rect.x + thickness, y: rect.y, width: rect.width - thickness, height: rect.height };
    } else {
      const thickness = rowArea / rect.width;
      let cx = rect.x;
      for (const entry of row) {
        const length = entry.area / thickness;
        rects.set(entry.item, { x: cx, y: rect.y, width: length, height: thickness });
        cx += length;
      }
      rect = { x: rect.x, y: rect.y + thickness, width: rect.width, height: rect.height - thickness };
    }
    row = [];
  };

  for (const entry of scaled) {
    const side = Math.min(rect.width, rect.height);
    if (row.length === 0 || worstRatio([...row, entry], side) <= worstRatio(row, side)) {
      row.push(entry);
    } else {
      layoutRow();
      row.push(entry);
    }
  }
  if (row.length > 0) layoutRow();

  return items.map((item) => rects.get(item) || null);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { squarify };
}

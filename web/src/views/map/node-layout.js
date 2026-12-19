// Reserve one non-overlapping cell per dot and its label. Use the actual canvas,
// after the card, search, zoom controls and legend have taken their own space.
export function nodeSlots({ w, h }, bilingual = true) {
  const cols = Math.max(2, Math.floor(w / (bilingual ? 144 : 120)));
  const rows = Math.max(3, 2 * Math.floor((h / (bilingual ? 112 : 96) - 1) / 2) + 1);
  const mid = Math.floor(rows / 2);
  const width = w / cols;
  const slots = [];
  for (let row = 0; row < rows; row++) {
    // When columns are even, leave a whole cell on either side of the centre.
    const count = row === mid && cols % 2 === 0 ? cols - 1 : cols;
    for (let col = 0; col < count; col++) {
      if (row === mid && col === (count - 1) / 2) continue;
      slots.push({
        x: (col + 0.5) * w / count,
        y: (row + 0.5) * h / rows - (bilingual ? 14 : 8),
      });
    }
  }
  return { slots, width: width - 12, center: { x: w / 2, y: h / 2 } };
}

// Keep the strongest connections and, at depth two, some neighbours of those
// words. A second-step word must always have its path back to the centre.
export function visibleEgo(ego, capacity) {
  if (ego.nodes.length <= capacity + 1) return ego;
  const first = ego.nodes.filter((n) => n.ring === 1);
  const second = ego.nodes.filter((n) => n.ring === 2);
  const via = new Set(second.map((n) => n.via));
  const kept = new Set([ego.center]);
  const reserve = Math.min(second.length, Math.ceil(capacity / 3));
  const parent = first.find((n) => via.has(n.id));
  if (parent) kept.add(parent.id);
  for (const n of first) if (kept.size <= capacity - reserve) kept.add(n.id);
  for (const n of second) if (kept.size <= capacity && kept.has(n.via)) kept.add(n.id);
  for (const n of first) if (kept.size <= capacity) kept.add(n.id);
  return {
    center: ego.center,
    nodes: ego.nodes.filter((n) => kept.has(n.id)),
    edges: ego.edges.filter((e) => kept.has(e.a) && kept.has(e.b)),
  };
}

// Snap force/radial positions to distinct slots, keeping the original direction.
export function placeNodes(nodes, box, preferred) {
  const { center } = box;
  const free = [...box.slots];
  const positions = new Map();
  for (const n of nodes) {
    if (n.ring === 0) { positions.set(n.id, center); continue; }
    const { x, y } = preferred(n);
    const distance = (p) => Math.hypot((p.x - center.x) / center.x - x, (p.y - center.y) / center.y - y);
    let best = 0;
    for (let i = 1; i < free.length; i++) if (distance(free[i]) < distance(free[best])) best = i;
    positions.set(n.id, free.splice(best, 1)[0]);
  }
  return positions;
}

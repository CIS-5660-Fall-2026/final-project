// Layout composition
export function composeLayout(source, style, rng, complexity) {
  const shortcuts =
    {
      shanghai: [
        [6, 7, 8],
        [12, 13],
        [17, 18, 19],
      ],
      spa: [
        [6, 7, 8],
        [12, 13],
        [19, 20, 21],
      ],
      silverstone: [
        [6, 7],
        [12, 13, 14],
        [19, 20],
      ],
    }[style] || [];
  const omit = new Set();
  const selected = shortcuts.filter(() => rng() < 0.48);
  for (const group of selected.slice(0, 2)) {
    for (const index of group) {
      omit.add(index);
    }
  }
  const points = source.filter((_, i) => !omit.has(i)).map(([x, z]) => [x, z]);

  const weights = Array.from({ length: 6 }, () => 0.72 + rng() * 0.6);
  const phase = rng() * Math.PI * 2;
  for (let i = 0; i < points.length; i++) {
    const sector = (i / points.length) * weights.length;
    const a = Math.floor(sector);
    const t = sector - a;
    const k = weights[a] * (1 - t) + weights[(a + 1) % weights.length] * t;
    const [x, z] = points[i];
    points[i] = [
      x * k,
      z * (1 + Math.sin((i / points.length) * Math.PI * 2 + phase) * 0.16),
    ];
  }
  const result = [];
  let chicanes = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    result.push(a);
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length < 85 || chicanes >= 2 || rng() > 0.2 + complexity * 0.025) {
      continue;
    }
    const depth = (12 + rng() * 12) * (rng() < 0.5 ? -1 : 1);
    for (const [t, sign] of [
      [0.32, 1],
      [0.68, -1],
    ]) {
      result.push([
        a[0] + dx * t - (dz / length) * depth * sign,
        a[1] + dz * t + (dx / length) * depth * sign,
      ]);
    }
    chicanes++;
  }
  return {
    points: result,
    shortcuts: selected.slice(0, 2).length,
    chicanes,
  };
}

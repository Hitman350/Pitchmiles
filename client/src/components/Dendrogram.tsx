import type { DendrogramNode } from '../api/types.ts';

/** A plain SVG dendrogram: leaves along the left, merge height (travel hours) to the right. */
export function Dendrogram({
  root,
  names,
  clusterOf,
}: {
  root: DendrogramNode;
  names: Record<string, string>;
  clusterOf: Record<string, number>;
}) {
  const leaves: string[] = [];
  const collect = (n: DendrogramNode) => (n.venue ? leaves.push(n.venue) : n.children?.forEach(collect));
  collect(root);

  const rowH = 22;
  const labelW = 150;
  const width = 560;
  const plotW = width - labelW - 20;
  const height = leaves.length * rowH + 30;
  const x = (h: number) => labelW + (h / root.height) * plotW;
  const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];

  // Returns the y of a node's horizontal stem.
  const draw = (n: DendrogramNode): number => {
    if (n.venue) return leaves.indexOf(n.venue) * rowH + rowH / 2;
    const ys = (n.children ?? []).map((c) => {
      const y = draw(c);
      lines.push({ x1: x(c.height), y1: y, x2: x(n.height), y2: y });
      return y;
    });
    lines.push({ x1: x(n.height), y1: Math.min(...ys), x2: x(n.height), y2: Math.max(...ys) });
    return (Math.min(...ys) + Math.max(...ys)) / 2;
  };
  draw(root);

  const ticks = [0, 1, 2, 3, 4, 5].filter((t) => t <= root.height);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Venue dendrogram">
      {lines.map((l, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static drawing
        <line key={i} {...l} stroke="var(--text-secondary)" strokeWidth={1.5} />
      ))}
      {leaves.map((v, i) => (
        <text
          key={v}
          x={labelW - 8}
          y={i * rowH + rowH / 2 + 4}
          textAnchor="end"
          fontSize={12}
          fill="var(--text-primary)"
        >
          {names[v] ?? v} · {String.fromCharCode(65 + (clusterOf[v] ?? 0))}
        </text>
      ))}
      {ticks.map((t) => (
        <text key={t} x={x(t)} y={height - 6} fontSize={11} textAnchor="middle" fill="var(--text-secondary)">
          {t} h
        </text>
      ))}
    </svg>
  );
}

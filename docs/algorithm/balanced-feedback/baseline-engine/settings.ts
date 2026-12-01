import { normalizeParameters } from "./generator.ts";
import { DEFAULT_DRAWING, DEFAULT_PARAMETERS } from "./types.ts";
import type { DrawingSettings, Parameters } from "./types.ts";
export function normalizeDrawing(
  input: Partial<DrawingSettings>,
): DrawingSettings {
  const s = { ...DEFAULT_DRAWING, ...input };
  const choice = <T>(value: T, values: readonly T[], fallback: T) =>
    values.includes(value) ? value : fallback;
  s.view = choice(s.view, ["ink", "geometry", "graph"], "ink");
  s.style = choice(
    s.style,
    ["parchment", "graphite", "blueprint", "ancient", "minimal"],
    "parchment",
  );
  s.shading = choice(
    s.shading,
    ["hatching", "stone", "bricks", "dots", "none"],
    "hatching",
  );
  s.gridMode = choice(
    s.gridMode,
    ["solid", "dotted", "dashed", "broken"],
    "dotted",
  );
  s.notes = choice(
    s.notes,
    ["off", "floating", "tailed", "legend", "symbols", "numbers"],
    "symbols",
  );
  s.font = choice(s.font, ["serif", "sans", "mono"], "serif");
  const number = (v: unknown, lo: number, hi: number, fallback: number) =>
    Math.max(
      lo,
      Math.min(hi, typeof v === "number" && Number.isFinite(v) ? v : fallback),
    );
  s.hatch = number(s.hatch, 0, 1, 0.8);
  s.stage = Math.round(number(s.stage, 0, 4, 4));
  s.rotate = number(s.rotate, -180, 180, 0);
  s.lineWidth = number(s.lineWidth, 0.4, 2.5, 1);
  s.fontSize = number(s.fontSize, 11, 22, 15);
  for (const name of [
    "grid",
    "route",
    "smallGrid",
    "showProps",
    "showWater",
    "showSecrets",
    "showTitle",
    "showExits",
    "shadows",
    "monochrome",
    "autoRotate",
    "showProgram",
    "showComponents",
  ] as const)
    s[name] =
      typeof s[name] === "boolean"
        ? s[name]
        : (DEFAULT_DRAWING[name] as boolean);
  for (const name of [
    "inkColor",
    "paperColor",
    "floorColor",
    "waterColor",
  ] as const)
    if (s[name] && !/^#[\da-f]{6}$/i.test(s[name]!)) delete s[name];
  delete s.selectedRoom;
  return s;
}
export function readSettings(search: string): {
  parameters: Parameters;
  drawing: DrawingSettings;
} {
  const q = new URLSearchParams(search),
    p = { ...DEFAULT_PARAMETERS },
    drawing = { ...DEFAULT_DRAWING };
  for (const [name, defaultValue] of Object.entries(p))
    if (q.has(name)) {
      const v = q.get(name)!;
      (p as unknown as Record<string, unknown>)[name] =
        typeof defaultValue === "number"
          ? Number(v)
          : typeof defaultValue === "boolean"
            ? v === "1"
            : v;
    }
  for (const [name, defaultValue] of Object.entries(drawing))
    if (q.has(name)) {
      const v = q.get(name)!;
      (drawing as unknown as Record<string, unknown>)[name] =
        typeof defaultValue === "number"
          ? Number(v)
          : typeof defaultValue === "boolean"
            ? v === "1"
            : v;
    }
  for (const name of [
    "inkColor",
    "paperColor",
    "floorColor",
    "waterColor",
  ] as const)
    if (q.has(name)) drawing[name] = q.get(name)!;
  return {
    parameters: normalizeParameters(p),
    drawing: normalizeDrawing(drawing),
  };
}
export function writeSettings(
  parameters: Parameters,
  drawing: DrawingSettings,
): string {
  const q = new URLSearchParams({ v: "0.3" });
  for (const [name, value] of Object.entries({
    ...normalizeParameters(parameters),
    ...normalizeDrawing(drawing),
  }))
    if (value !== undefined)
      q.set(
        name,
        typeof value === "boolean" ? (value ? "1" : "0") : String(value),
      );
  return q.toString();
}

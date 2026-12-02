import type { Layout, Parameters } from "../src/types.ts";
import { DEFAULT_PARAMETERS } from "../src/types.ts";
/** Cross-cutting cases include all layouts, four shape policies, four themes and 8–48 rooms. */
export const VALIDATION_CASES: Parameters[] = (
  ["axial", "radial", "clusters", "organic", "string"] as Layout[]
).flatMap((layout, j) =>
  Array.from({ length: 40 }, (_, i) => ({
    ...DEFAULT_PARAMETERS,
    seed: `validation-${i}`,
    layout,
    rooms: [8, 16, 24, 36, 48][i % 5],
    loops: (i % 4) / 3,
    theme: (["temple", "crypt", "fortress", "ruins"] as const)[(i + j) % 4],
    shapes: (["mixed", "rectangular", "round", "polygonal"] as const)[i % 4],
    props: (i % 3) / 2,
    water: (i % 5) / 4,
    secrets: (i % 3) / 2,
    symmetry: (i % 3) / 2,
  })),
);

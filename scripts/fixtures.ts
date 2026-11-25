export const VALIDATION_PRESETS = [
  { rooms: 8, symmetry: 0, loops: 0 },
  { rooms: 16, symmetry: .65, loops: .5 },
  { rooms: 24, symmetry: 1, loops: 1 },
  { rooms: 8, symmetry: 1, loops: 1 },
  { rooms: 24, symmetry: 0, loops: 1 },
];
export const VALIDATION_SEEDS = Array.from({ length: 100 }, (_, i) => 'validation-' + i);

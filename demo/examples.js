// Scene presets
export const EXAMPLES = [
  {
    seed: '2401',
    style: 'shanghai',
    terrainStyle: 'hills',
    terrain: 20,
    elevation: 6,
  },
  {
    seed: '5660',
    style: 'shanghai',
    terrainStyle: 'mesas',
    terrain: 32,
    elevation: 12,
  },
  {
    seed: '1031',
    style: 'shanghai',
    terrainStyle: 'caldera',
    terrain: 30,
    elevation: 12,
  },
  {
    seed: '2026',
    style: 'spa',
    terrainStyle: 'ridges',
    terrain: 32,
  },
  {
    seed: '1107',
    style: 'silverstone',
    terrainStyle: 'hills',
    terrain: 18,
  },
];

export function exampleSettings(example, presets) {
  return {
    ...presets[example.style],
    width: 14,
    scale: 1,
    frequency: 0.004,
    octaves: 4,
    persistence: 0.5,
    terrainStyle: 'hills',
    ...example,
  };
}

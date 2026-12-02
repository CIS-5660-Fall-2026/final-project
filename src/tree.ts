import { sheet } from './paper'

const PLEATS = 8

// A paper tree: a stack of pleated cones
export function tree(random: () => number) {
  const points: number[] = []
  const triangles: number[] = []
  const tiers = 3 + Math.floor(2 * random())
  for (let tier = 0; tier < tiers; tier++) {
    const base = 0.45 * tier
    const width = 0.55 - 0.1 * tier
    const top = points.length / 3
    points.push(0, base + 1, 0)
    for (let k = 0; k < 2 * PLEATS; k++) {
      const angle = (k / PLEATS) * Math.PI
      const reach = width * (k % 2 ? 0.6 : 1)
      points.push(reach * Math.cos(angle), base + (k % 2 ? 0.12 : 0), reach * Math.sin(angle))
      triangles.push(top, top + 1 + k, top + 1 + ((k + 1) % (2 * PLEATS)))
    }
  }
  return sheet(points, triangles, () => true)
}

// A clump of reeds, each blade folded down its middle
export function reeds(random: () => number) {
  const points: number[] = []
  const triangles: number[] = []
  const blades = 5 + Math.floor(5 * random())
  for (let blade = 0; blade < blades; blade++) {
    const angle = random() * Math.PI * 2
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    const x = 0.3 * (random() - 0.5)
    const z = 0.3 * (random() - 0.5)
    const height = 0.9 + 1.2 * random()
    const lean = 0.3 * random() * height
    const at = points.length / 3
    points.push(x - 0.05 * s, 0, z + 0.05 * c, x + 0.03 * c, 0, z + 0.03 * s, x + 0.05 * s, 0, z - 0.05 * c)
    points.push(x + lean * c, height, z + lean * s)
    triangles.push(at, at + 1, at + 3, at + 1, at + 2, at + 3)
  }
  return sheet(points, triangles, () => true)
}

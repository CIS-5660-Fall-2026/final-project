import { Group, Material, MathUtils, Mesh } from 'three'
import { sheet } from './paper'

const SPEED = 4.5
const BACK = 0.06
const LEG = 0.025
const UNFOLDED = ['1 13', '1 14']

// A traditional crane facing +x, laid out from its crease pattern with the paper side as 1
const BODY = sheet(
  [
    0, 0.11, 0, 0, 0, 0, 0, 0, BACK, 0, 0, -BACK,
    0.1, 0, BACK, 0.1, 0, -BACK, -0.1, 0, BACK, -0.1, 0, -BACK,
    0.09, -0.04, LEG, 0.09, -0.04, -LEG, -0.09, -0.04, LEG, -0.09, -0.04, -LEG,
    0.25, 0.22, 0, 0.3, 0.22, 0.01, 0.3, 0.22, -0.01, 0.4, 0.15, 0, -0.38, 0.33, 0,
  ],
  [
    0, 4, 2, 0, 2, 6, 0, 7, 3, 0, 3, 5, 0, 4, 1, 0, 1, 5, 0, 6, 1, 0, 1, 7,
    1, 8, 4, 1, 5, 9, 1, 10, 6, 1, 7, 11,
    1, 8, 13, 1, 13, 12, 1, 14, 9, 1, 12, 14, 12, 13, 15, 12, 15, 14, 1, 10, 16, 1, 16, 11,
  ],
  (a, b) => !UNFOLDED.includes(`${Math.min(a, b)} ${Math.max(a, b)}`),
)

const WING = sheet(
  [0, 0, 0, 0, 0, 0.5, 0.1, 0, 0, 0.14, 0, 0.18, -0.14, 0, 0.18, -0.1, 0, 0],
  [0, 2, 3, 0, 3, 1, 0, 1, 4, 0, 4, 5],
  (a, b) => a + b === 1,
)

export class Crane extends Group {
  heading = 0
  private wings: Mesh[]

  constructor(paper: Material) {
    super()
    this.rotation.order = 'YXZ'
    this.scale.setScalar(2.6)
    this.wings = [1, -1].map((side) => {
      const wing = new Mesh(WING, paper)
      wing.position.z = side * BACK
      wing.scale.z = side
      return wing
    })
    const parts = [new Mesh(BODY, paper), ...this.wings]
    parts.forEach((part) => (part.castShadow = part.receiveShadow = true))
    this.add(...parts)
  }

  fly(dt: number, time: number, turn: number, climb: number, limit: number) {
    if (Math.hypot(this.position.x, this.position.z) > limit) {
      const home = Math.atan2(-this.position.z, -this.position.x)
      turn = Math.sign(Math.sin(home - this.heading))
    }
    this.heading += 1.4 * turn * dt
    this.position.x += SPEED * Math.cos(this.heading) * dt
    this.position.z += SPEED * Math.sin(this.heading) * dt
    this.position.y = MathUtils.clamp(this.position.y + 2 * climb * dt, 0.8, 7)

    this.rotation.set(MathUtils.lerp(this.rotation.x, 0.5 * turn, 3 * dt), -this.heading, 0.25 * climb)
    const flap = 0.5 + 0.35 * Math.sin(6 * time)
    this.wings[0].rotation.x = -flap
    this.wings[1].rotation.x = flap
  }
}

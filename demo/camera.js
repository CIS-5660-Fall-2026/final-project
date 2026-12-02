// Camera clearance
export function clearCameraView(position, target, heightAt) {
  let lift = 0;
  for (let i = 1; i <= 48; i++) {
    const t = i / 48;
    const x = target.x + (position.x - target.x) * t;
    const z = target.z + (position.z - target.z) * t;
    const y = target.y + (position.y - target.y) * t;
    const clearance = 0.5 + 2 * t;
    lift = Math.max(lift, (heightAt(x, z) + clearance - y) / t);
  }
  position.y += Math.max(0, lift);
  return position;
}

import * as T from './vendor/three.module.js';

export function createRaceCar() {
  const car = new T.Group();
  car.rotation.order = 'YXZ';

  // Materials
  const paint = new T.MeshStandardMaterial({
    color: 0xc43b2d,
    roughness: 0.34,
    metalness: 0.25,
  });
  const carbon = new T.MeshStandardMaterial({
    color: 0x20262a,
    roughness: 0.7,
  });
  const rubber = new T.MeshStandardMaterial({
    color: 0x131619,
    roughness: 0.95,
  });
  const alloy = new T.MeshStandardMaterial({
    color: 0x929a9e,
    metalness: 0.75,
    roughness: 0.3,
  });
  const white = new T.MeshStandardMaterial({
    color: 0xf1eee3,
    roughness: 0.45,
  });

  function mesh(geometry, material, x, y, z, parent = car) {
    const object = new T.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = object.receiveShadow = true;
    parent.add(object);
    return object;
  }

  const box = (w, h, d, material, x, y, z) =>
    mesh(new T.BoxGeometry(w, h, d), material, x, y, z);

  // Body mesh
  function body(sections, material, offset = 0) {
    const vertices = [];
    const indices = [];
    for (const [z, width, bottom, top] of sections) {
      for (const [x, y] of [
        [-width * 0.8, bottom],
        [-width, bottom + 0.07],
        [-width, top - 0.05],
        [-width * 0.7, top],
        [width * 0.7, top],
        [width, top - 0.05],
        [width, bottom + 0.07],
        [width * 0.8, bottom],
      ]) {
        vertices.push(x + offset, y, z);
      }
    }
    for (let i = 0; i < sections.length - 1; i++) {
      for (let j = 0; j < 8; j++) {
        const a = i * 8 + j;
        const b = i * 8 + ((j + 1) % 8);
        const c = a + 8;
        const d = b + 8;
        indices.push(a, b, c, b, d, c);
      }
    }
    for (let j = 1; j < 7; j++) {
      indices.push(
        0,
        j + 1,
        j,
        (sections.length - 1) * 8,
        (sections.length - 1) * 8 + j,
        (sections.length - 1) * 8 + j + 1
      );
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    mesh(geometry, material, 0, 0, 0);
  }

  box(1.55, 0.09, 3.4, carbon, 0, 0.22, -0.05);
  body(
    [
      [-1.65, 0.24, 0.28, 0.55],
      [-0.65, 0.36, 0.27, 0.7],
      [0.35, 0.32, 0.29, 0.69],
      [1.7, 0.12, 0.29, 0.43],
      [2.03, 0.08, 0.27, 0.35],
    ],
    paint
  );
  for (const side of [-1, 1]) {
    body(
      [
        [-1.35, 0.18, 0.3, 0.45],
        [-0.65, 0.28, 0.28, 0.63],
        [0.35, 0.25, 0.29, 0.57],
        [0.65, 0.14, 0.3, 0.48],
      ],
      paint,
      side * 0.48
    );
    box(0.12, 0.33, 0.48, carbon, side * 0.7, 0.44, 0.42);
    box(0.08, 0.28, 0.55, paint, side * 0.94, 0.3, 1.72);
    box(0.07, 0.4, 0.65, paint, side * 0.73, 0.87, -1.8);
    for (const z of [-1.18, 1.12]) {
      for (const y of [0.28, 0.47]) {
        const from = new T.Vector3(side * 0.27, y, z - 0.12);
        const to = new T.Vector3(side * 0.91, 0.36, z);
        const rod = mesh(
          new T.CylinderGeometry(0.025, 0.025, from.distanceTo(to), 6),
          carbon,
          0,
          0,
          0
        );
        rod.position.copy(from).add(to).multiplyScalar(0.5);
        rod.quaternion.setFromUnitVectors(
          new T.Vector3(0, 1, 0),
          to.sub(from).normalize()
        );
      }
    }
  }

  box(1.95, 0.07, 0.48, carbon, 0, 0.22, 1.8);
  box(1.8, 0.045, 0.18, paint, 0, 0.3, 1.92);
  box(1.5, 0.075, 0.56, carbon, 0, 1.02, -1.8);
  box(1.45, 0.05, 0.19, paint, 0, 1.13, -1.93);
  box(0.5, 0.15, 0.7, carbon, 0, 0.68, -0.22);
  mesh(new T.SphereGeometry(0.19, 16, 10), white, 0, 0.86, -0.14);
  box(0.32, 0.07, 0.12, carbon, 0, 0.9, 0.01);
  const haloPoints = [
    [-0.31, 0.73, 0.3],
    [-0.31, 0.95, -0.5],
    [0.31, 0.95, -0.5],
    [0.31, 0.73, 0.3],
  ].map((p) => new T.Vector3(...p));
  mesh(
    new T.TubeGeometry(new T.CatmullRomCurve3(haloPoints), 20, 0.035, 6, false),
    carbon,
    0,
    0,
    0
  );
  const stripe = box(0.065, 0.018, 1.55, white, 0, 0.53, 1.05);
  stripe.rotation.x = 0.13;

  // Wheels
  const wheels = [];
  for (const side of [-1, 1]) {
    for (const z of [-1.18, 1.12]) {
      const wheel = new T.Group();
      wheel.position.set(side * 0.91, 0.37, z);
      car.add(wheel);
      const tire = mesh(
        new T.CylinderGeometry(0.34, 0.34, 0.29, 20),
        rubber,
        0,
        0,
        0,
        wheel
      );
      tire.rotation.z = Math.PI / 2;
      const rim = mesh(
        new T.CylinderGeometry(0.18, 0.18, 0.305, 12),
        alloy,
        0,
        0,
        0,
        wheel
      );
      rim.rotation.z = Math.PI / 2;
      wheels.push(wheel);
    }
  }

  car.userData.wheels = wheels;
  return car;
}

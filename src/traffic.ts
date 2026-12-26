import * as T from "three";

// Two instanced draws for the entire fleet. Simulation time keeps replay and pause in sync.
export function traffic(root: T.Group) {
  const lanes: { x: number; speed: number; start: number }[] = [];
  for (let j = -9; j <= 8; j++) {
    const highway = j === 2 || j === -6;
    for (const sign of [-1, 1])
      for (const offset of highway ? [6, 12] : [4])
        for (let k = 0; k < (highway ? 32 : 9); k++)
          lanes.push({
            x: j * 120 + 60 + sign * offset,
            speed: sign * (highway ? (offset === 6 ? 33 : 26) : 14),
            start:
              (k * 317 + j * 137 + offset * 263 + sign * 233 + 5000) % 2664,
          });
  }
  function cars(w: number, h: number, d: number, color: number) {
    const mesh = new T.InstancedMesh(
      new T.BoxGeometry(w, h, d),
      new T.MeshStandardMaterial({ color }),
      lanes.length,
    );
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);
    return mesh;
  }
  const body = cars(2.3, 1.05, 5.4, 0xffffff),
    glass = cars(2, 0.75, 3, 0x253844);
  const palette = [0xfef9ef, 0xe34625, 0x347ac5, 0xffbe31, 0xe3ebef, 0x505f70];
  lanes.forEach((_, i) =>
    body.setColorAt(i, new T.Color(palette[i % palette.length])),
  );
  const matrix = new T.Matrix4();
  function update(time: number) {
    for (let i = 0; i < lanes.length; i++) {
      const { x, speed, start } = lanes[i];
      const z =
        T.MathUtils.euclideanModulo(start + speed * time, 2664) - 1609.5;
      body.setMatrixAt(i, matrix.makeTranslation(x, 0.65, z));
      glass.setMatrixAt(i, matrix.makeTranslation(x, 1.5, z));
    }
    body.instanceMatrix.needsUpdate = glass.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return update;
}

import { Forest, Tree } from "./trees";
import { extent, segments, terrainHeight } from "./terrain";
import { oceanSurface, seabed } from "./water";
import { ControlTower } from "./control-tower";
import { VillageHouse } from "./village";
import { traffic } from "./traffic";
import { mission } from "./history";
import { elevation, scenery } from "./locations";
import * as T from "three";
import { batch, builder, V } from "./fleet";
import { militaryBase, militaryMap } from "./military-base";
export const maps = ["Airport", "City", "Mountains", "Islands", "Military Base"];
export function height(i: number, x: number, z: number) {
  const c = mission(i);
  if (c) return elevation(c, x, z);
  if (i === 2 || i === 3) return terrainHeight(i, x, z);
  return 0;
}
export function world(i: number) {
  const root = new T.Group(),
    fixed = new T.Group(),
    { box } = builder(fixed);
  let seed = 123;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const objects: {
    center: T.Vector3;
    size: T.Vector3;
    mesh?: ReturnType<typeof batch>;
    tree?: Tree;
    broken: boolean;
  }[] = [];
  const trees: Tree[] = [];
  function plant(x: number, y: number, z: number, t: number, color: number) {
    const tree = new Tree(trees.length, new V(x, y, z), t, color);
    trees.push(tree);
    const width = t * (i === 0 ? 0.72 : 0.44);
    objects.push({
      tree,
      center: new V(x, y + t / 2, z),
      size: new V(width, t, width),
      broken: false,
    });
  }
  const houses: VillageHouse[] = [];
  const towers: ControlTower[] = [];
  function tower(x: number, z: number, city = false) {
    const structure = new ControlTower(x, z, city);
    towers.push(structure);
    root.add(structure.root);
  }
  function obstacle(
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    windows = false,
  ) {
    const g = new T.Group(),
      b = builder(g).box;
    b(color, 0, 0, 0, w, h, d);
    if (windows) {
      for (let y = -h / 2 + 3; y < h / 2; y += 4)
        b(0x34556d, 0, y, 0, w + 0.2, 2.4, d + 0.2);
      for (let j = -2; j <= 2; j++) {
        b(color, (j * w) / 5, 0, 0, 0.7, h, d + 0.4);
        b(color, 0, 0, (j * d) / 5, w + 0.4, h, 0.7);
      }
      b(0x89969c, 0, h / 2, 0, w * 0.52, 4, d * 0.56);
    }
    const mesh = batch(g);
    mesh.position.set(x, h / 2, z);
    root.add(mesh);
    objects.push({
      center: mesh.position.clone(),
      size: new V(w, h, d),
      mesh,
      broken: false,
    });
  }
  const c = mission(i);
  if (c) {
    seed = 123 + i * 357;
    scenery(c, root, rand, obstacle);
    return { root, objects, houses, towers };
  }
  const terrain = new T.PlaneGeometry(
    extent * 2,
    extent * 2,
    i === 2 || i === 3 ? segments : 1,
    i === 2 || i === 3 ? segments : 1,
  );
  terrain.rotateX(-Math.PI / 2);
  const a = terrain.attributes.position,
    colors = [];
  for (let j = 0; j < a.count; j++) {
    const x = a.getX(j),
      z = a.getZ(j),
      h = height(i, x, z);
    a.setY(j, h);
    const c = new T.Color(
      i === 3
        ? h > 8
          ? 0x5d963f
          : h > 0
            ? 0xf5d998
            : 0x139fbe
        : i === 2
          ? h > 320
            ? 0xeaf2fa
            : h > 170
              ? 0x74786b
              : 0x547744
          : i === 0
            ? 0x829154
            : 0x728658,
    );
    colors.push(
      ...c
        .multiplyScalar(i === 3 && !h ? 0.98 : 0.85 + rand() * 0.24)
        .toArray(),
    );
  }
  terrain.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  // The terrain grid still defines the shoreline. Open cells use a separate
  // seabed so the translucent surface cannot occlude submerged wreckage.
  const ocean = i === 3 ? oceanSurface(2 * extent) : undefined;
  if (ocean) {
    const indices = terrain.index!;
    const dry = [];
    for (let j = 0; j < indices.count; j += 3) {
      const u = indices.getX(j), v = indices.getX(j + 1), w = indices.getX(j + 2);
      if (a.getY(u) || a.getY(v) || a.getY(w)) dry.push(u, v, w);
    }
    terrain.setIndex(dry);
    const bed = new T.Mesh(
      new T.PlaneGeometry(2 * extent, 2 * extent).rotateX(-Math.PI / 2),
      new T.MeshLambertMaterial({ color: 0x467f7e }),
    );
    bed.position.y = seabed;
    bed.receiveShadow = true;
    root.add(bed, ocean);
  }
  const land = new T.Mesh(
    terrain,
    new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }),
  );
  land.receiveShadow = true;
  // Separate the grass from paved surfaces at long viewing distances.
  if (i === 0 || i === 1 || i === militaryMap) land.position.y = -0.22;
  root.add(land);
  const base = i === militaryMap ? militaryBase(root, fixed) : undefined;
  if (base) {
    for (const side of [-1, 1]) {
      tower(side * 125, side * 550);
      for (let j = -5; j <= 5; j++) {
        const z = j * 110;
        houses.push(
          new VillageHouse(side * 250, z, 7 + rand() * 3, -side, 0x904935),
        );
        for (let k = 0; k < 5; k++)
          plant(
            side * (221 + rand() * 64),
            0,
            z + 23 + k * 13,
            11 + rand() * 9,
            0x285836,
          );
      }
    }
    VillageHouse.render(root, houses);
  }
  let updateTraffic;
  if (i === 0 || i === 1 || i === militaryMap) {
    const runway = i === 1 ? 1260 : 0;
    box(0x424953, runway, -0.07, 0, 86, 0.2, 4200);
    for (let k = -60; k <= 60; k++)
      box(0xf6f6ef, runway, 0.05, k * 33, 0.75, 0.02, 18);
    for (const sign of [-1, 1]) {
      box(0xffffff, runway + sign * 39, 0.04, 0, 0.45, 0.02, 4200);
      for (let k = -6; k <= 6; k++)
        box(0xf6f6ef, runway + sign * 13, 0.05, k * 330 + 23, 3, 0.02, 29);
      for (let k = -60; k <= 60; k++)
        box(0xffce63, runway + sign * 40, 0.3, k * 33, 0.46, 0.56, 0.46);
      for (let j = -5; j <= 5; j++)
        box(0xffffff, runway + j * 5, 0.05, sign * 2050, 2, 0.02, 32);
    }
    if (i === 0) {
      box(0x747b7f, -140, -0.1, 0, 198, 0.23, 2700);
      for (let k = -9; k <= 9; k++) {
        const z = k * 127;
        obstacle(-183, z, 72, 22, 95, 0xb8c4d0);
        box(0x38495a, -146.8, 9, z, 0.5, 18, 80);
        box(0x536579, -183, 22, z, 75, 1.3, 100);
        for (let j = -4; j <= 4; j++) {
          box(0x273b51, -146.4, 15, z + j * 9, 0.5, 2.3, 8);
          box(0xd7742c, -146.4, 4, z + j * 9, 0.5, 0.45, 9);
        }
        for (let j = -4; j <= 4; j++)
          box(0x96a6b2, -146.4, 9, z + j * 9, 0.5, 18, 0.44);
      }
      for (const z of [-105, 185]) tower(-96, z);
      for (let k = 0; k < 1100; k++)
        box(
          0x393e44,
          rand() * 29 - 14,
          0.042,
          rand() * 900 - 450,
          0.04 + rand() * 0.15,
          0.002,
          rand() * 16,
        );
      // Villages on either side of the airfield, outside the apron and approaches.
      for (const side of [-1, 1])
        for (let row = 0; row < 4; row++) {
          const x = side * ((side < 0 ? 310 : 150) + row * 215);
          box(0x636566, x, 0, 0, 10, 0.04, 3750);
          for (let k = -30; k <= 30; k++) {
            if (rand() < 0.32) continue;
            const dir = rand() < 0.5 ? -1 : 1,
              h = 6 + rand() * 4,
              z = k * 60 + rand() * 14,
              cx = x + dir * 28;
            houses.push(
              new VillageHouse(
                cx,
                z,
                h,
                -dir,
                [0xb04c33, 0x794342, 0x4d6171][Math.abs(k) % 3],
              ),
            );
            box(0xc6baa0, x + dir * 11, 0.02, z, 12, 0.04, 4);
          }
        }
      VillageHouse.render(root, houses);
      for (let j = 0; j < 2200; j++) {
        const side = rand() < 0.5 ? -1 : 1,
          offset = rand() * 1300 - 60,
          x = side * ((side < 0 ? 310 : 150) + offset);
        if (
          offset < 700 &&
          Math.abs(offset - Math.round(offset / 215) * 215) < 46
        )
          continue;
        const z = rand() * 4200 - 2100,
          t = 9 + rand() * 14;
        plant(x, 0, z, t, rand() < 0.5 ? 0x376734 : 0x577b34);
      }
    }
  }
  if (i === 1) {
    // Terminal, apron and access road on the east side of the street grid.
    box(0x94999a, 1120, -0.1, 0, 198, 0.23, 1900);
    for (let k = -6; k <= 6; k++)
      obstacle(1075, k * 140, 70, 19, 95, 0xd6dce0, true);
    tower(1150, -160, true);
    for (let j = -9; j <= 8; j++) {
      const x = j * 120 + 60,
        freeway = j === 2 || j === -6;
      box(0x393f47, x, 0, -277.5, freeway ? 36 : 16, 0.08, 2680);
      box(
        freeway ? 0x94a77a : 0xffce63,
        x,
        0.05,
        -277.5,
        freeway ? 3 : 0.38,
        0.02,
        2664,
      );
      if (freeway)
        for (const side of [-1, 1]) {
          box(0xffffff, x + side * 16, 0.05, -277.5, 0.45, 0.02, 2664);
          for (let k = -80; k <= 52; k++)
            box(0xffffff, x + side * 9, 0.05, k * 20, 0.4, 0.02, 10);
        }
      if (j === -9) continue;
      for (let k = -14; k <= 9; k++) {
        const z = k * 111,
          cx = j * 120;
        if (!j && k > -5) continue;
        const downtown = Math.hypot(cx, z + 580) < 680;
        box(0xa6a59c, cx, 0, z, 80, 0.16, 90);
        if ((j || k !== -5) && rand() < 0.08) continue;
        const h =
          !j && k === -5
            ? 165
            : downtown
              ? 48 + rand() * 154
              : 14 + rand() * 53;
        obstacle(
          cx,
          z,
          44 + rand() * 24,
          h,
          42 + rand() * 28,
          [0xc4ced3, 0x9babb3, 0xdac9af, 0xb78569][Math.floor(rand() * 4)],
          true,
        );
      }
    }
    for (let k = -15; k <= 9; k++) {
      const z = k * 111 + 55.5;
      box(0x393f47, 0, 0, z, 2056, 0.07, 16);
      box(0xffce63, 0, 0.04, z, 2040, 0.01, 0.4);
    }
    updateTraffic = traffic(root);
  }
  if (i === 2 || i === 3) {
    for (let j = 0; j < 3800; j++) {
      const x = rand() * 2000 - 1000,
        z = rand() * 3000 - 2100,
        h = height(i, x, z);
      if (h < 10 || h > 290 || Math.abs(x) < 25) continue;
      const t = 5 + rand() * 16;
      plant(x, h, z, t, rand() < 0.5 ? 0x164d39 : 0x2d6744);
    }
  }
  if (fixed.children.length) {
    const mesh = batch(fixed);
    mesh.castShadow = false;
    root.add(mesh);
  }
  const forest = trees.length ? new Forest(root, trees, i !== 0) : undefined;
  return { root, objects, houses, towers, base, updateTraffic, ocean, forest };
}
export function sky(scene: T.Scene) {
  scene.background = new T.Color(0xb7d4e9);
  scene.fog = new T.FogExp2(0xc2d9e9, 0.00052);
  const hemi = new T.HemisphereLight(0xe5f3ff, 0xa1adbf, 1.66),
    sun = new T.DirectionalLight(0xfff1d7, 2.28);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -65,
    right: 65,
    top: 65,
    bottom: -65,
    near: 1,
    far: 300,
  });
  sun.shadow.normalBias = 0.05;
  const dome = new T.Mesh(
    new T.SphereGeometry(5600, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
 varying vec3 v;
 float hash(vec2 p){return fract(sin(dot(p,vec2(43.1,91.7)))*4375.86);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 void main(){vec3 d=normalize(v);float y=max(0.,d.y);vec2 uv=d.xz/(y+.04)*1.8;float a=0.;float w=.52;for(int i=0;i<6;i++){a+=w*noise(uv);uv=uv*2.08+7.;w*=.51;}
 vec3 c=mix(vec3(.62,.78,.92),vec3(.035,.25,.60),smoothstep(.0,.59,y));c=mix(c,vec3(1.),smoothstep(.47,.72,a)*smoothstep(.01,.16,y)*.92);gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
 }`,
    }),
  );
  // Let opaque scenery reject covered pixels before running cloud noise.
  dome.renderOrder = 1;
  scene.add(dome, hemi, sun, sun.target);
  return (pos: T.Vector3) => {
    dome.position.copy(pos);
    sun.target.position.copy(pos);
    sun.position.copy(pos).add(new V(65, 104, -60));
  };
}

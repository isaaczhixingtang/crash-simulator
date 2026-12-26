import { mission } from "./history";
import { elevation, scenery } from "./locations";
import * as T from "three";
import { batch, builder, V } from "./fleet";
export const maps = ["Airport", "City", "Mountains", "Islands", "Sandbox"];
export function height(i: number, x: number, z: number) {
  const c = mission(i);
  if (c) return elevation(c, x, z);
  if (i === 2)
    return (
      (1 - Math.exp((-x * x) / 145000)) *
        (280 +
          145 * Math.cos(z * 0.006 + x * 0.007) +
          85 * Math.sin(x * 0.019 - z * 0.012) +
          40 * Math.cos(z * 0.032 + x * 0.043)) +
      18 * Math.sin(z * 0.009) +
      18
    );
  if (i === 3)
    return Math.max(
      0,
      115 * Math.sin(x * 0.005) * Math.cos(z * 0.005) +
        20 * Math.sin(x * 0.015 + z * 0.013) -
        47,
    );
  return 0;
}
export function world(i: number) {
  const root = new T.Group(),
    fixed = new T.Group(),
    { box, tube, put } = builder(fixed);
  let seed = 123;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const objects: {
    center: T.Vector3;
    size: T.Vector3;
    mesh?: ReturnType<typeof batch>;
    ramp: boolean;
    broken: boolean;
  }[] = [];
  function obstacle(
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    windows = false,
    ramp = false,
  ) {
    const g = new T.Group(),
      b = builder(g).box;
    const body = b(color, 0, 0, 0, w, h, d);
    if (ramp) {
      const a = body.geometry.attributes.position;
      for (let k = 0; k < a.count; k++) if (a.getZ(k) > 0) a.setY(k, -h / 2);
      body.geometry.computeVertexNormals();
    }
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
      ramp,
      broken: false,
    });
  }
  const c = mission(i);
  if (c) {
    seed = 123 + i * 357;
    scenery(c, root, rand, obstacle);
    return { root, objects };
  }
  const terrain = new T.PlaneGeometry(
    7000,
    7000,
    i === 2 || i === 3 ? 300 : 1,
    i === 2 || i === 3 ? 300 : 1,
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
          ? h > 397
            ? 0xeaf2fa
            : h > 220
              ? 0x74786b
              : 0x547744
          : [0x829154, 0x555e64, 0, 0, 0xaeb6bd][i],
    );
    colors.push(...c.multiplyScalar(0.85 + rand() * 0.24).toArray());
  }
  terrain.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  const land = new T.Mesh(
    terrain,
    new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }),
  );
  land.receiveShadow = true;
  if (i === 0 || i === 4) land.position.y = -0.22;
  root.add(land);
  if (i === 0 || i === 4) {
    box(i === 0 ? 0x424953 : 0x858d94, 0, -0.07, 0, 86, 0.2, 4200);
    for (const s of [-1, 1]) {
      box(0xffffff, s * 39, 0.04, 0, 0.45, 0.02, 4200);
      box(0xffbd37, s * 41, 0.04, 0, 0.15, 0.02, 4200);
      for (let k = -60; k <= 60; k++) {
        box(0xf6f6ef, 0, 0.05, k * 33, 0.75, 0.02, 18);
        box(0xf6f6ef, s * 13, 0.05, k * 330 + 23, 3, 0.02, 29);
        box(0xffce63, s * 40, 0.3, k * 33, 0.46, 0.56, 0.46);
      }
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
      for (const z of [-105, 185]) {
        obstacle(-96, z, 12, 46, 12, 0xd6dee4);
        for (const [y, r, c] of [
          [46, 13, 0x394b5b],
          [52, 14, 0x1d394e],
          [56, 15, 0xe1e4ec],
        ])
          tube(c, -96, y, z, r * 0.81, r, 5, 8).rotation.x = 0;
        box(0xffffff, -96, 62, z, 0.7, 14, 0.7);
      }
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
    } else {
      for (let j = -25; j <= 25; j++) {
        box(0xe3e7e9, j * 25, 0.07, 0, 0.12, 0.02, 2800);
        box(0xe3e7e9, 0, 0.07, j * 50, 1500, 0.02, 0.18);
      }
      for (let k = 0; k < 7; k++) {
        const z = -340 - k * 310;
        obstacle(k % 2 ? 45 : 0, z, 48, 22, 75, 0xff6921, false, true);
        for (let j = -3; j <= 3; j++)
          obstacle(
            j * 22,
            z - 150,
            18,
            30 + Math.abs(j) * 32,
            14,
            j % 2 ? 0xf07825 : 0xe7e6dd,
          );
      }
    }
  }
  if (i === 1) {
    for (let j = -5; j <= 5; j++)
      for (let k = -12; k <= 4; k++) {
        const x = j * 97,
          z = k * 111;
        if (!j && k > -5) continue;
        obstacle(
          x,
          z,
          42 + rand() * 26,
          28 + rand() * 168,
          52,
          [0xc4ced3, 0x9babb3, 0xdac9af][Math.floor(rand() * 3)],
          true,
        );
        box(0x94999a, x, 0.02, z, 82, 0.2, 90);
      }
    for (let j = -5; j <= 5; j++)
      box(0xffcc56, j * 97 + 48, 0.04, -450, 0.38, 0.05, 2000);
  }
  if (i === 2 || i === 3) {
    for (let j = 0; j < 3800; j++) {
      const x = rand() * 2000 - 1000,
        z = rand() * 3000 - 2100,
        h = height(i, x, z);
      if (h < 10 || h > 290 || Math.abs(x) < 25) continue;
      const t = 5 + rand() * 16;
      put(
        new T.ConeGeometry(t * 0.22, t, 5),
        rand() < 0.5 ? 0x164d39 : 0x2d6744,
        x,
        h + t * 0.36,
        z,
      );
      objects.push({
        center: new V(x, h + t * 0.4, z),
        size: new V(t * 0.22, t, t * 0.22),
        ramp: false,
        broken: false,
      });
    }
    if (i === 3)
      for (let j = 0; j < 4500; j++)
        box(
          0x74d4df,
          rand() * 2100 - 1050,
          0.08,
          rand() * 3400 - 2200,
          rand() * 8,
          0.07,
          0.39,
        );
  }
  if (i !== 3)
    for (let k = 0; k < 100; k++) {
      const t = k * 2.4;
      put(
        new T.ConeGeometry(380 + rand() * 530, 210 + rand() * 340, 7),
        0x637d91,
        Math.cos(t) * 2700,
        -55,
        Math.sin(t) * 2700,
      );
    }
  const mesh = batch(fixed);
  mesh.castShadow = false;
  root.add(mesh);
  return { root, objects };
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

import * as T from "three";

const finishes = {
  paint: [0.32, 0],
  matte: [0.54, 0],
  glass: [0.14, 0.28],
  alloy: [0.32, 0.72],
  steel: [0.44, 0.57],
  rubber: [0.85, 0],
  lining: [0.72, 0],
} as const;

export type Finish = keyof typeof finishes;

export function paintGeometry(g: T.BufferGeometry, finish: Finish) {
  const parameters = new Float32Array(g.attributes.position.count * 2);
  const [roughness, metalness] = finishes[finish];
  for (let i = 0; i < parameters.length; i += 2) {
    parameters[i] = roughness;
    parameters[i + 1] = metalness;
  }
  g.setAttribute("surfaceFinish", new T.BufferAttribute(parameters, 2));
  return g;
}

let reflection: T.DataTexture | undefined;
function skyReflection() {
  if (reflection) return reflection;
  const width = 128,
    height = 64;
  const data = new Uint8Array(width * height * 4);
  // Linear-light sky, horizon and apron, with a broad highlight for curved glass and metal.
  for (let y = 0; y < height; y++) {
    const elevation = Math.sin(Math.PI * ((y + 0.5) / height - 0.5));
    const sky = Math.max(0, elevation);
    const horizon = Math.exp(-18 * elevation ** 2);
    for (let x = 0; x < width; x++) {
      const highlight = Math.exp(
        -7 *
          ((elevation - 0.48) ** 2 +
            Math.sin(Math.PI * (x / width - 0.28)) ** 2),
      );
      const offset = (y * width + x) * 4;
      data[offset] =
        255 * (0.16 + 0.22 * sky + 0.31 * horizon + 0.33 * highlight);
      data[offset + 1] =
        255 * (0.17 + 0.31 * sky + 0.33 * horizon + 0.31 * highlight);
      data[offset + 2] =
        255 * (0.18 + 0.47 * sky + 0.35 * horizon + 0.28 * highlight);
      data[offset + 3] = 255;
    }
  }
  reflection = new T.DataTexture(data, width, height);
  reflection.mapping = T.EquirectangularReflectionMapping;
  reflection.needsUpdate = true;
  return reflection;
}

export function aircraftMaterial() {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    envMap: skyReflection(),
    envMapIntensity: 0.65,
  });
  // One mesh and damage tint per breakaway part, with a finish per vertex.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec2 surfaceFinish; varying vec2 vSurfaceFinish;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvSurfaceFinish = surfaceFinish;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <opaque_fragment>",
        `#ifdef DOUBLE_SIDED
        if (!gl_FrontFacing) outgoingLight = vec3(0.013, 0.016, 0.021);
        #endif
        #include <opaque_fragment>`,
      )
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec2 vSurfaceFinish;",
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "float roughnessFactor = vSurfaceFinish.x;",
      )
      .replace(
        "#include <metalnessmap_fragment>",
        "float metalnessFactor = vSurfaceFinish.y;",
      );
  };
  return material;
}

type Surface = (u: number, v: number) => T.Vector3;

export function surface(
  point: Surface,
  columns: number,
  rows: number,
  reverse = false,
  normal?: Surface,
) {
  const positions: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const u = i / columns,
        v = j / rows;
      const p = point(u, v);
      positions.push(p.x, p.y, p.z);
      if (normal) {
        const n = normal(u, v);
        normals.push(n.x, n.y, n.z);
      }
      if (i === columns || j === rows) continue;
      const a = j * (columns + 1) + i,
        b = a + columns + 1;
      if (reverse) indices.push(a, a + 1, b, a + 1, b + 1, b);
      else indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  if (normal)
    geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  else geometry.computeVertexNormals();
  return geometry;
}

export function surfaceNormal(point: Surface, u: number, v: number) {
  const along = point(u, v + 0.0001).sub(point(u, v - 0.0001));
  const across = point(u + 0.0001, v).sub(point(u - 0.0001, v));
  return along.cross(across).normalize();
}

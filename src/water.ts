import * as T from "three";

export const seabed = -42;
export const swimEye = 0.5;

export function waterDamageScale(speed: number, force: number) {
  const speedLoad = T.MathUtils.clamp((speed - 25) / 65, 0, 1);
  const contactLoad = T.MathUtils.clamp((force - 12) / 58, 0, 1);
  return 0.7 + 0.1 * (speedLoad * 0.45 + contactLoad * 0.55);
}

export function floodSurface(y: number, radius: number, level: number) {
  return Math.min(-0.02, y + (level * 2 - 1) * radius * 0.78);
}

export function floodRate(damage: number, openEnds: number) {
  return 0.058 + 0.077 * T.MathUtils.clamp(damage, 0, 1) + 0.023 * openEnds;
}

export function moveSwimmer(
  eye: T.Vector3,
  direction: T.Vector3,
  rise: number,
  elapsed: number,
  extent: number,
  heightAt: (x: number, z: number) => number,
) {
  const x = T.MathUtils.clamp(
    eye.x + direction.x * elapsed * 6,
    -extent,
    extent,
  );
  const z = T.MathUtils.clamp(
    eye.z + direction.z * elapsed * 6,
    -extent,
    extent,
  );
  const shore = heightAt(x, z);
  if (!shore || (eye.y >= 0 && shore <= 0.35)) {
    eye.x = x;
    eye.z = z;
    if (shore) {
      eye.y = shore + 1.2;
      return false;
    }
  }
  eye.y = T.MathUtils.clamp(eye.y + rise * elapsed * 4, seabed + 0.85, swimEye);
  return true;
}

export function oceanSurface(size: number) {
  const material = new T.ShaderMaterial({
    uniforms: T.UniformsUtils.merge([
      T.UniformsLib.fog,
      { time: { value: 0 } },
    ]),
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    fog: true,
    vertexShader: `
      varying vec2 sea;
      #include <fog_pars_vertex>
      void main() {
        sea = position.xz;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float time;
      varying vec2 sea;
      #include <fog_pars_fragment>
      void main() {
        float wave = sin(sea.x * 0.19 + sea.y * 0.43 + time * 1.8)
          + 0.45 * sin(sea.x * 0.74 - sea.y * 0.23 - time * 1.2);
        float streak = smoothstep(1.06, 1.43, wave);
        float distanceFade = 1.0 - smoothstep(40.0, 1400.0, vFogDepth);
        vec3 view = normalize(cameraPosition - vec3(sea.x, 0.0, sea.y));
        float grazing = pow(1.0 - abs(view.y), 4.0);
        vec3 color = mix(vec3(0.012, 0.32, 0.42), vec3(0.28, 0.52, 0.58), grazing);
        color += streak * distanceFade * 0.085;
        float opacity = 0.34 + grazing * 0.26 + streak * distanceFade * 0.10;
        if (cameraPosition.y < 0.0) opacity = mix(opacity, 0.96, smoothstep(10.0, 120.0, vFogDepth));
        gl_FragColor = vec4(color, opacity);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const geometry = new T.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
  const surface = new T.Mesh(geometry, material);
  surface.renderOrder = 2;
  return surface;
}

export function cabinWater(radius: number, length: number) {
  const geometry = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const material = new T.ShaderMaterial({
    uniforms: {
      worldToHull: { value: new T.Matrix4() },
      radius: { value: radius },
      halfLength: { value: length / 2 },
      breaches: { value: new T.Vector2() },
      time: { value: 0 },
    },
    side: T.DoubleSide,
    forceSinglePass: true,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 waterPosition;
      void main() {
        vec4 point = modelMatrix * vec4(position, 1.0);
        waterPosition = point.xyz;
        gl_Position = projectionMatrix * viewMatrix * point;
      }
    `,
    fragmentShader: `
      uniform mat4 worldToHull;
      uniform float radius, halfLength, time;
      uniform vec2 breaches;
      varying vec3 waterPosition;
      void main() {
        vec3 cabin = (worldToHull * vec4(waterPosition, 1.0)).xyz;
        if (abs(cabin.z) > halfLength || length(cabin.xy) > radius) discard;
        float ripples = 0.5 + 0.5 * sin(cabin.z * 5.0 + cabin.x * 7.0 - time * 4.0);
        float entry = cabin.z < 0.0 ? breaches.x : breaches.y;
        float inflow = exp(-(halfLength - abs(cabin.z)) * 1.8) * entry;
        float foam = inflow * smoothstep(0.65, 0.98, ripples) * (0.65 + 0.35 * sin(cabin.x * 18.0 + time * 7.0));
        vec3 color = mix(vec3(0.025, 0.37 + 0.09 * ripples, 0.46 + 0.10 * ripples), vec3(0.64, 0.91, 0.91), foam);
        gl_FragColor = vec4(color, 0.72);
        #include <colorspace_fragment>
      }
    `,
  });
  const fill = new T.Mesh(geometry, material);
  fill.renderOrder = 1;
  fill.scale.setScalar(Math.hypot(radius, length / 2));
  fill.visible = false;
  return fill;
}

import * as T from "three";
import { stepFragment, type Fragment } from "./fragments";
import { dispose } from "./dispose";

// Batched scenery still has its source primitives. Keep aircraft sections and
// small parts intact, but divide the large hangar boxes into sheets.
function* fragments(geometry: T.BufferGeometry) {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const size = bounds.getSize(new T.Vector3());
  if (!(geometry instanceof T.BoxGeometry) || size.length() < 12) {
    yield {
      shape: geometry.clone().center(),
      offset: bounds.getCenter(new T.Vector3()),
    };
    return;
  }
  const tiles = size.clone().divideScalar(12).ceil();
  const span = size.clone().divide(tiles);
  for (let x = 0; x < tiles.x; x++)
    for (let y = 0; y < tiles.y; y++)
      for (let z = 0; z < tiles.z; z++) {
        const offset = new T.Vector3(x + 0.5, y + 0.5, z + 0.5)
          .multiply(span)
          .add(bounds.min);
        const panel = span.clone();
        // The collision solid represents a hollow building with a separate roof.
        if (tiles.x > 1 && tiles.y > 1 && tiles.z > 1) {
          if (x === 0 || x === tiles.x - 1) {
            panel.x = 0.6;
            offset.x = x === 0 ? bounds.min.x + 0.3 : bounds.max.x - 0.3;
          } else if (z === 0 || z === tiles.z - 1) {
            panel.z = 0.6;
            offset.z = z === 0 ? bounds.min.z + 0.3 : bounds.max.z - 0.3;
          } else continue;
        }
        yield { shape: new T.BoxGeometry(panel.x, panel.y, panel.z), offset };
      }
}

// Keep scenery out of the aircraft fragment budget and crash camera bounds.
export class BaseDebris {
  root = new T.Group();
  pieces: (Fragment & { mesh: T.Mesh; reach: number })[] = [];
  private seed = 1;

  private rand() {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  }

  clear() {
    dispose(this.root);
    this.root.clear();
    this.pieces.length = 0;
    this.seed = 1;
  }

  scatter(source: T.Object3D, center: T.Vector3, velocity: T.Vector3) {
    source.updateWorldMatrix(true, true);
    source.traverse((part) => {
      if (!(part instanceof T.Mesh)) return;
      for (const { shape, offset } of fragments(part.geometry)) {
        const mesh = new T.Mesh(
          shape,
          new T.MeshLambertMaterial({
            color: part.material.color,
            vertexColors: !!shape.attributes.color,
          }),
        );
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.position.copy(offset).applyMatrix4(part.matrixWorld);
        part.getWorldQuaternion(mesh.quaternion);
        // Orient thin panels flat in local space so they land on their broad face.
        if (shape instanceof T.BoxGeometry) {
          const { width, height, depth } = shape.parameters;
          if (width < height && width < depth) {
            shape.rotateZ(Math.PI / 2);
            mesh.rotateZ(-Math.PI / 2);
          } else if (depth < height) {
            shape.rotateX(Math.PI / 2);
            mesh.rotateX(-Math.PI / 2);
          }
        }
        shape.computeBoundingSphere();
        const reach = shape.boundingSphere!.radius;
        const direction = mesh.position.clone().sub(center);
        direction.y *= 0.35;
        direction.add(
          new T.Vector3(
            this.rand() - 0.5,
            this.rand() * 0.5,
            this.rand() - 0.5,
          ),
        );
        const vel = direction
          .normalize()
          .multiplyScalar(9 + this.rand() * 18)
          .addScaledVector(velocity, 0.38 + this.rand() * 0.32);
        vel.y += 7 + this.rand() * 13;
        const spin = new T.Vector3(
          this.rand() - 0.5,
          this.rand() - 0.5,
          this.rand() - 0.5,
        ).multiplyScalar(22 / Math.sqrt(1 + reach * 2));
        this.root.add(mesh);
        this.pieces.push({
          mesh,
          pos: mesh.position,
          rotation: mesh.rotation,
          size: mesh.scale,
          reach,
          vel,
          spin,
          asleep: false,
        });
      }
    });
    while (this.pieces.length > 256) {
      const { mesh } = this.pieces.shift()!;
      mesh.removeFromParent();
      dispose(mesh);
    }
  }

  step(map: number, dt: number) {
    for (const piece of this.pieces)
      if (!piece.asleep)
        stepFragment(piece, piece.mesh.geometry, map, dt, piece.reach);
  }
}

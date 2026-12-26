import * as T from "three";

export function dispose(root: T.Object3D) {
  root.traverse((m) => {
    if (m instanceof T.Mesh) {
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
      if (m instanceof T.InstancedMesh) m.dispose();
    }
  });
}

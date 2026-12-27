import * as T from "three";

const gravity = 9.81;
const up = new T.Vector3(0, 1, 0);

// The tower falls in the plane of the strike. Projecting the visible vertices
// into that plane retains the cabin edges and torn shaft as contact points.
export class TowerFall {
  readonly pivot: T.Group;
  private readonly origin: T.Vector3;
  private readonly direction: T.Vector3;
  private readonly axis: T.Vector3;
  private readonly outline: T.Vector2[];
  private readonly centerHeight: number;
  private readonly inertia: number;
  private readonly position = new T.Vector2();
  private readonly velocity = new T.Vector2();
  private angle = 0;
  private spin = 0.46;
  private hinged = true;
  private resting = false;

  constructor(
    pivot: T.Group,
    origin: T.Vector3,
    direction: T.Vector3,
    vertices: T.Vector3[],
  ) {
    this.pivot = pivot;
    this.origin = origin;
    this.direction = direction;
    this.axis = up.clone().cross(direction);
    const top = vertices.reduce(
      (height, vertex) => Math.max(height, vertex.y),
      0,
    );
    this.centerHeight = top * 0.55;
    this.inertia = Math.max(1, (top * top) / 10);
    this.outline = vertices.map(
      (vertex) =>
        new T.Vector2(vertex.dot(direction), vertex.y - this.centerHeight),
    );
  }

  step(dt: number) {
    if (this.resting) return;
    // The remaining edge guides the initial lean. Release with the same
    // linear and angular momentum once the broken shaft pulls clear.
    if (this.hinged) {
      const arm = this.centerHeight;
      this.spin +=
        (gravity * arm * Math.sin(this.angle) * dt) /
        (this.inertia + arm * arm);
      this.angle += this.spin * dt;
      const sin = Math.sin(this.angle);
      const cos = Math.cos(this.angle);
      this.position.set(arm * sin, this.origin.y + arm * cos);
      if (
        this.angle < 0.26 &&
        this.outline.every(
          (point) => this.position.y + point.y * cos - point.x * sin > 0,
        )
      ) {
        this.pivot.quaternion.setFromAxisAngle(this.axis, this.angle);
        return;
      }
      this.velocity.set(arm * cos * this.spin, -arm * sin * this.spin);
      this.hinged = false;
    }

    // Substep to catch corners that swing quickly into the tarmac.
    for (let i = 0; i < 2 && !this.resting; i++) this.integrate(dt / 2);
    this.pivot.quaternion.setFromAxisAngle(this.axis, this.angle);
    this.pivot.position
      .copy(this.origin)
      .setY(this.position.y - this.centerHeight * Math.cos(this.angle))
      .addScaledVector(
        this.direction,
        this.position.x - this.centerHeight * Math.sin(this.angle),
      );
  }

  private integrate(dt: number) {
    this.velocity.y -= gravity * dt;
    this.position.addScaledVector(this.velocity, dt);
    this.angle += this.spin * dt;

    const sin = Math.sin(this.angle);
    const cos = Math.cos(this.angle);
    let bottom = Infinity;
    let contactX = 0;
    for (const point of this.outline) {
      const y = point.y * cos - point.x * sin;
      if (y >= bottom) continue;
      bottom = y;
      contactX = point.x * cos + point.y * sin;
    }
    if (this.position.y + bottom > 0) return;
    this.position.y = -bottom;

    const closing = contactX * this.spin - this.velocity.y;
    if (closing > 0) {
      const bounce = closing > 2 ? 0.06 : 0;
      const impulse =
        ((1 + bounce) * closing) / (1 + (contactX * contactX) / this.inertia);
      this.velocity.y += impulse;
      this.spin -= (contactX * impulse) / this.inertia;

      // Friction acts at the same contact. An edge can convert the remaining
      // slide into a short roll before the shaft and cabin come to rest.
      const slip = this.velocity.x + bottom * this.spin;
      const traction = slip / (1 + (bottom * bottom) / this.inertia);
      const friction = T.MathUtils.clamp(
        traction,
        -0.78 * impulse,
        0.78 * impulse,
      );
      this.velocity.x -= friction;
      this.spin -= (bottom * friction) / this.inertia;

      // Crushed edges absorb energy as the wreck rocks between contacts.
      const damping = 1 / (1 + 0.11 * impulse);
      this.velocity.multiplyScalar(damping);
      this.spin *= damping;
    }

    if (this.velocity.lengthSq() > 0.04 || Math.abs(this.spin) > 0.018) return;
    // Only stop if contacts bracket the center of mass. On a single edge,
    // gravity must still be able to roll the tower over to the next face.
    let left = Infinity;
    let right = -Infinity;
    for (const point of this.outline) {
      const y = point.y * cos - point.x * sin;
      if (y - bottom > 0.1) continue;
      const x = point.x * cos + point.y * sin;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    this.resting = left <= 0 && right >= 0;
  }
}

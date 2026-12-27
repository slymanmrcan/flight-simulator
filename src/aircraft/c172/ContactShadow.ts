import { Mesh, PlaneGeometry, Quaternion, ShaderMaterial, Vector2, Vector3 } from 'three';
import type { EnvironmentQuery, FlightState } from '@/physics/FlightDynamics';

/** Local occlusion under the belly and each tire, independent of the sun angle. */
export function createContactShadow(wheels: readonly { gear: { position: Vector3 }; r: number }[]) {
  const tires = wheels.map(() => new Vector3());
  const slope = new Vector2();
  const height = { value: 0 };
  const material = new ShaderMaterial({
    uniforms: { tires: { value: tires }, slope: { value: slope }, height },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform vec2 slope;
      varying vec2 ground;
      void main() {
        ground = position.xz;
        vec3 p = (modelMatrix * vec4(position, 1.)).xyz;
        p.y -= dot(p.xz - modelMatrix[3].xz, slope);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }
    `,
    fragmentShader: `
      varying vec2 ground;
      uniform vec3 tires[3];
      uniform float height;
      float patchAt(vec2 d) {
        float t = max(0., 1. - dot(d,d));
        return t*t*t;
      }
      void main() {
        float body = patchAt((ground-vec2(0.,.42))/vec2(1.98,4.15));
        float wing = patchAt(ground/vec2(6.45,1.83));
        float shade = (.34*body + .14*wing) * (1.-smoothstep(1.38,5.,height));
        for (int i=0; i<3; i++) {
          float gap = max(0.,tires[i].y);
          vec2 d = (ground - tires[i].xz) / (vec2(.36,.53) + gap);
          shade += (.67*patchAt(d) + .24*patchAt(d*.48)) * (1.-smoothstep(0.,.52,gap));
        }
        gl_FragColor = vec4(0.,0.,0.,min(.87,shade));
      }
    `,
  });
  const mesh = new Mesh(new PlaneGeometry(13, 10).rotateX(-Math.PI / 2), material);
  mesh.name = 'C172 contact';
  mesh.visible = false;
  const local = new Quaternion();
  return {
    mesh,
    update(state: Readonly<FlightState>, orientation: Quaternion, environment: EnvironmentQuery) {
      mesh.visible = state.altitudeAGL < 5 && state.groundSurface !== 'water';
      if (!mesh.visible) return;
      const { x, y, z } = state.position;
      const ground = environment.groundAt(x, z);
      const n = ground.normal;
      slope.set(n.x, n.z).divideScalar(Math.max(0.1, n.y));
      height.value = y - ground.height;
      // The painted runway and apron sit a few centimetres above the terrain.
      mesh.position.set(x, ground.height + (ground.surface === 'asphalt' ? 0.055 : 0.018), z);
      mesh.rotation.y = -state.heading;
      local.copy(mesh.quaternion).invert();
      for (let i = 0; i < wheels.length; i++) {
        const { gear, r } = wheels[i];
        const p = tires[i].copy(gear.position).applyQuaternion(orientation);
        p.y += height.value - r + slope.x * p.x + slope.y * p.z;
        p.applyQuaternion(local);
      }
    },
  };
}

import { Matrix4, Mesh, MeshLambertMaterial, MeshStandardMaterial, type Object3D } from 'three';

// Project the two closely spaced cowling lamps as a single beam into the
// existing surface shaders. No shadow camera or light loop on sky, trees or water.
export function createLandingLight(receivers: Object3D[], daylight: { value: number }) {
  const enabled = { value: true };
  const nearGround = { value: false };
  const toAircraft = { value: new Matrix4() };
  const materials = new Set<MeshStandardMaterial | MeshLambertMaterial>();
  for (const root of receivers) {
    root.traverse((part) => {
      if (
        part instanceof Mesh &&
        (part.material instanceof MeshStandardMaterial ||
          part.material instanceof MeshLambertMaterial)
      )
        materials.add(part.material);
    });
  }
  for (const material of materials) {
    const compile = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + '-landing';
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      Object.assign(shader.uniforms, {
        landingOn: enabled,
        nearGround,
        toAircraft,
        landingDay: daylight,
      });
      shader.fragmentShader =
        `
        uniform bool landingOn, nearGround;
        uniform float landingDay;
        uniform mat4 toAircraft;
      ` +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        if (landingOn && nearGround && dot(vViewPosition,vViewPosition)<48400.) {
          vec3 surface = cameraPosition - vViewPosition * mat3(viewMatrix);
          vec3 lamp = (toAircraft*vec4(surface,1.)).xyz - vec3(0.,-.105,-1.93);
          float d = -lamp.z;
          if (d>0. && d<155.) {
            // A narrow hot spot tilted down four degrees and a wider taxi spill.
            vec2 offset = vec2(lamp.x, lamp.y + d*.07);
            vec2 ellipse = offset / (vec2(.235,.103)*d + .42);
            float q = dot(ellipse,ellipse);
            float cone = 1.85*exp2(-3.4*q)+.42*exp2(-.58*q);
            float falloff = (1.-smoothstep(85.,155.,d))/(1.+.00092*d*d);
            outgoingLight += diffuseColor.rgb * vec3(1.,.856,.667) *
              cone * falloff * mix(1.72,.125,landingDay);
          }
        }
        #include <opaque_fragment>
      `,
        );
    };
  }
  return {
    enabled,
    update(aircraft: Object3D, altitudeAGL: number) {
      nearGround.value = altitudeAGL < 165;
      if (!nearGround.value) return;
      toAircraft.value.compose(aircraft.position, aircraft.quaternion, aircraft.scale).invert();
    },
  };
}

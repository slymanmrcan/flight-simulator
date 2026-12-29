import {
  BoxGeometry,
  CanvasTexture,
  Color,
  Group,
  InstancedMesh,
  LinearMipmapLinearFilter,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import type { RunwayDefinition } from '@/airports/MainAirport';

/**
 * Deterministic fast PRNG (Mulberry32) so procedural asphalt & tyre wear
 * look identical across runs without external texture downloads in Phase 1.
 */
function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildRunwayCanvasTexture(runway: RunwayDefinition, maxAnisotropy: number): CanvasTexture {
  const texW = runway.lengthM < 1000 ? 256 : 512;
  const texH = texW * 8;
  const canvas = document.createElement('canvas');
  canvas.width = texW;
  canvas.height = texH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context oluşturulamadı');

  const pxPerMeterX = texW / runway.widthM;
  const pxPerMeterY = texH / runway.lengthM;
  const rng = mulberry32(17236);

  // 1. Base weathered asphalt fill + subtle lane paving seams.
  ctx.fillStyle = '#2d3034';
  ctx.fillRect(0, 0, texW, texH);

  // Longitudinal paver strips (subtle tonal variation across 4 paving lanes).
  const laneCount = 4;
  const laneW = texW / laneCount;
  for (let i = 0; i < laneCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.025)';
    ctx.fillRect(i * laneW, 0, laneW, texH);
  }

  // Asphalt aggregate speckle & tar expansion joints.
  const speckles = Math.round((texW * texH * 18000) / (512 * 4096));
  for (let i = 0; i < speckles; i++) {
    const x = rng() * texW;
    const y = rng() * texH;
    const bright = rng() > 0.5;
    ctx.fillStyle = bright ? 'rgba(210,215,222,0.055)' : 'rgba(12,13,15,0.075)';
    ctx.fillRect(x, y, 1.5, 2.5);
  }

  ctx.strokeStyle = 'rgba(15,16,18,0.28)';
  ctx.lineWidth = 1.2;
  for (let m = 25; m < runway.lengthM; m += 25) {
    const y = m * pxPerMeterY;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(texW, y);
    ctx.stroke();
  }

  // 2. ICAO white runway markings (weathered off-white, never neon).
  ctx.fillStyle = '#dcdad2';

  // Continuous side edge stripes (0.9 m wide, inset 0.6 m from pavement edge).
  const edgeInsetPx = 0.6 * pxPerMeterX;
  const edgeWidthPx = 0.9 * pxPerMeterX;
  ctx.fillRect(edgeInsetPx, 0, edgeWidthPx, texH);
  ctx.fillRect(texW - edgeInsetPx - edgeWidthPx, 0, edgeWidthPx, texH);

  // Dashed centerline: 30 m stripe + 20 m gap between the designation zones (115 m .. L-115 m).
  const centerLineWidthPx = 0.75 * pxPerMeterX;
  const centerLineX = (texW - centerLineWidthPx) * 0.5;
  for (let m = 115; m <= runway.lengthM - 145; m += 50) {
    ctx.fillRect(centerLineX, m * pxPerMeterY, centerLineWidthPx, 30 * pxPerMeterY);
  }

  // Helper to paint threshold piano keys, designator digits, aiming points & TDZ bars
  // in meter coordinates measured inward from a threshold (`fromSouth = true` -> RWY 36).
  const drawThresholdPackage = (designator: string, fromSouth: boolean) => {
    ctx.save();
    if (!fromSouth) {
      // North end (RWY 18): rotate 180° around canvas center so layout mirrors symmetrically.
      ctx.translate(texW * 0.5, texH * 0.5);
      ctx.rotate(Math.PI);
      ctx.translate(-texW * 0.5, -texH * 0.5);
    }

    const yAtMetersFromEnd = (mFromThreshold: number, heightM: number) =>
      texH - (mFromThreshold + heightM) * pxPerMeterY;

    // Transverse threshold bar (1.8 m deep at 6 m from runway end).
    ctx.fillStyle = '#dcdad2';
    ctx.fillRect(edgeInsetPx, yAtMetersFromEnd(6, 1.8), texW - 2 * edgeInsetPx, 1.8 * pxPerMeterY);

    // Keep the threshold stripes inside the edge lines on the narrower strips.
    const keyOffsetsM = [-11.2, -8.4, -5.6, -2.8, 2.8, 5.6, 8.4, 11.2];
    const keyW = 1.45 * pxPerMeterX;
    const keyH = 28 * pxPerMeterY;
    const keyY = yAtMetersFromEnd(11, 28);
    for (const offM of keyOffsetsM) {
      if (Math.abs(offM) + 2.25 > runway.widthM / 2) continue;
      const cx = texW * 0.5 + offM * pxPerMeterX;
      ctx.fillRect(cx - keyW * 0.5, keyY, keyW, keyH);
    }

    // Runway designator number (e.g. "36" / "18") at 62 m from threshold.
    ctx.save();
    const textCenterY = texH - 74 * pxPerMeterY;
    ctx.translate(texW * 0.5, textCenterY);
    // Stretch vertically so digits maintain proper aviation foreshortened aspect ratio from cockpit view.
    ctx.scale(1.0, 0.74);
    ctx.fillStyle = '#dcdad2';
    ctx.font = `700 ${Math.round(5.6 * pxPerMeterX)}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(designator, 0, 0);
    ctx.restore();

    // Move the aiming points nearer each threshold on the short island and mountain strips.
    const aimStart = runway.lengthM < 800 ? 150 : runway.lengthM < 1200 ? 225 : 285;
    for (let m = 150; m < aimStart; m += 75) {
      const y = yAtMetersFromEnd(m, 22.5);
      for (const side of [-1, 1]) {
        const bx = texW * 0.5 + side * 6.5 * pxPerMeterX;
        ctx.fillRect(bx - 0.9 * pxPerMeterX, y, 1.8 * pxPerMeterX, 22.5 * pxPerMeterY);
      }
    }

    const aimY = yAtMetersFromEnd(aimStart, 45);
    const aimW = 4.2 * pxPerMeterX;
    const aimH = 45 * pxPerMeterY;
    const offsetM = Math.min(7.8, runway.widthM / 2 - 4.5);
    for (const side of [-1, 1]) {
      const cx = texW * 0.5 + side * offsetM * pxPerMeterX;
      ctx.fillRect(cx - aimW * 0.5, aimY, aimW, aimH);
    }

    // Subtle rubber touchdown skid streaks over the aiming & touchdown zone (140 m .. 420 m).
    for (let s = 0; s < 220; s++) {
      const lateralM = (rng() - 0.5) * 10.5;
      const startM = 135 + rng() * 260;
      const lenM = 14 + rng() * 34;
      const sx = texW * 0.5 + lateralM * pxPerMeterX;
      const sy = yAtMetersFromEnd(startM, lenM);
      ctx.fillStyle = 'rgba(14, 15, 17, 0.16)';
      ctx.fillRect(sx - 0.35 * pxPerMeterX, sy, 0.7 * pxPerMeterX, lenM * pxPerMeterY);
    }

    ctx.restore();
  };

  drawThresholdPackage(runway.primaryDesignator, true);
  drawThresholdPackage(runway.reciprocalDesignator, false);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = Math.max(1, maxAnisotropy);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Builds the 3D paved runway assembly (compacted gravel/dirt shoulder pad + marked
 * asphalt strip) positioned strictly from `RunwayDefinition`.
 */
export function createRunwayMesh(
  runway: RunwayDefinition,
  maxAnisotropy = 8,
  daylight = { value: 1 },
  wet = { value: false },
): Group {
  const group = new Group();
  group.name = runway.id;
  group.position.set(runway.center.x, runway.center.y, runway.center.z);
  group.rotation.y = -runway.headingRad;

  // Compacted shoulder + blast overrun pad beneath the asphalt strip.
  const shoulderGeo = new PlaneGeometry(
    runway.widthM + runway.shoulderM * 2,
    runway.lengthM + runway.overrunM * 2,
  );
  const shoulderMat = new MeshStandardMaterial({
    color: 0x5c5646,
    roughness: 0.94,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const shoulderMesh = new Mesh(shoulderGeo, shoulderMat);
  shoulderMesh.receiveShadow = true;
  shoulderMesh.renderOrder = 2;
  shoulderMesh.rotation.x = -Math.PI / 2;
  shoulderMesh.position.y = 0.012;
  group.add(shoulderMesh);

  // Marked asphalt surface.
  const runwayTex = buildRunwayCanvasTexture(runway, maxAnisotropy);
  const asphaltGeo = new PlaneGeometry(runway.widthM, runway.lengthM);
  const asphaltMat = new MeshStandardMaterial({
    map: runwayTex,
    roughness: 0.86,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const asphaltMesh = new Mesh(asphaltGeo, asphaltMat);
  // A thin film reflects the overcast sky most strongly at grazing angles.
  // Reuse the surface shader so wet pavement needs no reflection camera.
  asphaltMat.onBeforeCompile = (shader) => {
    shader.uniforms.wet = wet;
    shader.uniforms.runwayDay = daylight;
    shader.fragmentShader =
      'uniform bool wet; uniform float runwayDay;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        if (wet) {
          float grazing = 1.-saturate(dot(normal, normalize(vViewPosition)));
          float film = .02+.27*pow(grazing,4.);
          outgoingLight = outgoingLight*.72+vec3(.29,.36,.42)*(.06+runwayDay)*film;
        }
        #include <opaque_fragment>
      `,
      );
  };
  asphaltMesh.receiveShadow = true;
  asphaltMesh.renderOrder = 1;
  asphaltMesh.rotation.x = -Math.PI / 2;
  asphaltMesh.position.y = 0.024;
  group.add(asphaltMesh);

  // Flush edge lights give height and speed cues on final approach.
  const count = Math.ceil(runway.lengthM / 50);
  const lights = new InstancedMesh(
    new BoxGeometry(0.24, 0.08, 0.24),
    new MeshBasicMaterial({ color: new Color(0xffe0a0).multiplyScalar(3) }),
    count * 2,
  );
  // Keep distant lamps roughly two pixels wide at night without a separate pass.
  lights.material.onBeforeCompile = (shader) => {
    shader.uniforms.daylight = daylight;
    shader.vertexShader =
      'uniform float daylight;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
       float d=length((modelViewMatrix*instanceMatrix)[3].xyz);
       float glow=min(2.4,d*.0018)*(1.-daylight);
       transformed.xz*=1.+glow/.24;
       transformed.y+=glow*(position.y/.08+.5);`,
      );
  };
  const matrix = new Matrix4();
  for (let i = 0; i < count; i++) {
    const z = ((i + 0.5) / count - 0.5) * runway.lengthM;
    const x = runway.widthM / 2 + 0.35;
    lights.setMatrixAt(i * 2, matrix.makeTranslation(x, 0.05, z));
    lights.setMatrixAt(i * 2 + 1, matrix.makeTranslation(-x, 0.05, z));
  }
  group.add(lights);
  return group;
}

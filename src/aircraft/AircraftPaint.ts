import { CanvasTexture, SRGBColorSpace } from 'three';
import { fleet, type AircraftId } from './fleet';

const TAU = 2 * Math.PI;

export function paintMap(
  width: number,
  height: number,
  draw: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Uçak kaplaması oluşturulamadı');
  draw(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// The unwrapped skin runs nose to tail. Each side spans roof (0) to belly (512).
export function fuselagePaint(id: AircraftId) {
  const { paint, trim, accent, registration } = fleet[id];
  const canopy = id === 'poyraz' || id === 'simsek';
  return paintMap(2048, 1024, (c) => {
    c.fillStyle = paint;
    c.fillRect(0, 0, 2048, 1024);
    for (const side of [-1, 1]) {
      c.save();
      c.translate(0, 512);
      c.scale(1, side);
      if (id === 'simsek') {
        c.fillStyle = trim;
        c.fill(new Path2D('M0 294 L686 336 L2048 38 V512 H0Z'));
        c.fillStyle = accent;
        c.fill(new Path2D('M0 258 L798 292 L650 335 L2048 38 L910 338 L1040 283 L0 315Z'));
        c.fillStyle = paint;
        c.fill(new Path2D('M0 390 L1307 419 L2048 250 V512 H0Z'));
      } else if (id === 'poyraz') {
        c.fillStyle = trim;
        c.fill(new Path2D('M0 62 C520 423 1070 284 2048 0 V512 H0Z'));
        c.fillStyle = accent;
        c.fill(new Path2D('M0 145 Q535 483 1140 356 Q534 524 0 188Z'));
        c.fill(new Path2D('M540 255 Q1040 254 2048 0 V42 Q1060 260 540 255Z'));
        c.fillStyle = paint;
        c.fill(new Path2D('M0 382 Q730 576 2048 345 V512 H0Z'));
      } else if (id === 'toros') {
        c.fillStyle = trim;
        c.fill(new Path2D('M0 0 H335 L392 92 L0 119Z M0 282 H910 L2048 27 V512 H0Z'));
        c.fillStyle = accent;
        c.fill(new Path2D('M0 254 H890 L2048 0 V20 L910 273 H0Z'));
        c.fillStyle = paint;
        c.fill(new Path2D('M690 440 L1730 350 L2048 234 V293 L1730 382Z'));
      } else {
        c.fillStyle = trim;
        c.fill(new Path2D('M0 272 C400 351 819 276 1180 303 S1730 293 2048 54 V512 H0Z'));
        c.fillStyle = paint;
        c.fill(new Path2D('M0 325 C480 394 880 324 1190 364 S1760 342 2048 121 V390 H0Z'));
        c.fillStyle = accent;
        c.fill(
          new Path2D(
            'M0 253 C581 326 811 241 1250 288 Q1660 347 2048 39 Q1690 336 1250 267 C811 222 490 321 0 253Z',
          ),
        );
        c.fill(new Path2D('M0 345 C480 408 880 338 1190 383 S1760 379 2048 145 V512 H0Z'));
        c.fillStyle = trim;
        c.fill(new Path2D('M0 377 C480 433 880 362 1190 413 S1760 379 2048 220 V512 H0Z'));
      }
      const shade = c.createLinearGradient(0, 0, 0, 512);
      shade.addColorStop(0, '#0a152800');
      shade.addColorStop(0.55, '#0a152800');
      shade.addColorStop(1, '#06101d66');
      c.fillStyle = shade;
      c.fillRect(0, 0, 2048, 512);
      // Small cowl cooling slots and the screws on their inset face.
      c.fillStyle = '#0f1925';
      for (let x = 202; x < 290; x += 19) {
        c.beginPath();
        c.roundRect(x, 191, 11, 54, 6);
        c.fill();
        c.fillStyle = '#ffffff69';
        c.fillRect(x + 10, 196, 2, 45);
        c.fillStyle = '#0f1925';
      }
      // Door seals, cowl split, access panel, body seams and handle.
      c.lineWidth = 1.5;
      c.strokeStyle = 'rgba(23,39,50,0.55)';
      c.stroke(new Path2D('M315 0V512 M142 0V512 M0 245 H315'));
      if (!canopy) {
        c.stroke(
          new Path2D(
            'M508 81 H682 V402 Q682 432 655 432 H436 Q401 432 401 399 L391 220Z M890 265 h120 v103 H890Z',
          ),
        );
        c.fillRect(621, 249, 38, 6);
        c.fillRect(614, 247, 12, 11);
      }
      c.fillStyle = 'rgba(20,32,52,.38)';
      for (const x of [144, 318, 869, 1052, 1342, 1592, 1792]) {
        for (let y = 6; y < 512; y += 15) c.fillRect(x + 3, y, 2.2, 2.2);
      }
      c.strokeStyle = 'rgba(22,38,48,0.24)';
      for (const x of [867, 1050, 1340, 1590, 1790, 1940]) {
        c.strokeRect(x, 0, 0.3, 512);
      }
      c.save();
      c.translate(1380, id === 'c172' ? 196 : 288);
      c.fillStyle = id === 'c172' ? trim : '#f9fcff';
      c.scale(side, 1);
      c.textAlign = 'center';
      c.font = 'italic 800 125px Arial, sans-serif';
      if (id !== 'c172') {
        c.lineWidth = 16;
        c.strokeStyle = trim;
        c.strokeText(registration, 0, 42, 448);
      }
      c.fillText(registration, 0, 42, id === 'c172' ? 487 : 448);
      c.font = 'bold 23px Arial, sans-serif';
      c.fillStyle = id === 'poyraz' ? paint : trim;
      c.fillText('A L T I T U D E', -side * 1144, id === 'c172' ? -30 : -127, 138);
      c.restore();

      // Open the windscreen, door panes, rear side lights and wraparound rear window.
      const windows = canopy
        ? new Path2D(
            'M308 -1 H493 L439 190 Q434 204 411 204 Q339 168 308 -1Z M514 -1 H924 Q836 202 729 210 H483 Q455 210 460 190Z',
          )
        : new Path2D(
            'M298 -1 L411 -1 L456 132 Q458 170 397 198 L335 135 Q298 94 298 -1Z ' +
              'M431 230 Q401 230 413 201 L476 105 Q483 90 507 90 H633 Q658 90 658 115 V208 Q658 230 634 230Z ' +
              'M727 90 H799 Q850 90 868 181 Q880 226 845 226 H728 Q702 226 702 208 V109 Q702 90 727 90Z ' +
              (id === 'toros'
                ? 'M892 102 H945 Q967 102 988 190 Q990 215 969 215 H901Z'
                : 'M887 -1 H1093 C1065 129 986 191 921 201 Q904 202 894 177 L880 87Z'),
          );
      c.lineWidth = 8;
      c.strokeStyle = '#24394a';
      c.stroke(windows);
      c.fillStyle = '#000';
      c.globalCompositeOperation = 'destination-out';
      c.fill(windows);
      c.restore();
    }
  });
}

export function wingPaint(id: AircraftId) {
  const { paint, trim, accent } = fleet[id];
  return paintMap(2048, 512, (c) => {
    c.fillStyle = paint;
    c.fillRect(0, 0, 2048, 512);
    if (id === 'simsek') {
      c.fillStyle = trim;
      c.fill(
        new Path2D(
          'M0 0 H680 L1160 300 L1030 0 H1250 L1810 512 H1440 L720 180 L910 512 H734Z M1820 0 H2048 V512 H1990Z',
        ),
      );
      c.fillStyle = accent;
      c.fill(
        new Path2D(
          'M218 0 H447 L924 252 L792 0 L1660 512 L1030 235 L1160 512Z M1660 0 H1752 L1922 512 H1830Z',
        ),
      );
    } else if (id === 'poyraz') {
      c.fillStyle = trim;
      c.fill(new Path2D('M0 0 H2048 V512 H1840 Q1140 12 0 185Z'));
      c.fillStyle = accent;
      c.fill(new Path2D('M0 78 Q1300 -35 1974 512 H1886 Q1200 6 0 130Z'));
      c.fill(new Path2D('M1640 0 H2048 V512Z'));
      c.fillStyle = '#14212e';
      c.fillRect(223, 166, 152, 344);
      c.fillStyle = '#ffffffbb';
      c.font = 'bold 17px Arial';
      c.fillText('STEP', 275, 480);
      for (let y = 182; y < 451; y += 8) c.fillRect(234, y, 130, 1);
    } else if (id === 'toros') {
      c.fillStyle = trim;
      c.fill(
        new Path2D(
          'M0 0 H2048 V512 H1840 L1700 91 H0Z M1480 90 H1550 L1690 512 H1620Z M1590 90 H1655 L1795 512 H1730Z',
        ),
      );
      c.fillStyle = accent;
      c.fillRect(1912, 0, 78, 512);
    } else {
      c.fillStyle = trim;
      c.fill(new Path2D('M1694 0 H1760 L1905 512 H1850Z'));
      c.fillStyle = accent;
      c.fill(new Path2D('M1780 0 H2048 V512 H1929Z'));
    }
    // Soft occlusion where a low wing meets the cabin. A high wing passes over the roof.
    if (id === 'poyraz' || id === 'simsek') {
      const root = c.createLinearGradient(168, 0, 458, 0);
      root.addColorStop(0, '#0c152b80');
      root.addColorStop(0.5, '#0c152b12');
      root.addColorStop(1, '#0c152b00');
      c.fillStyle = root;
      c.fillRect(0, 0, 460, 512);
    }
    // Spanwise panel joints, doubler plates, rivets and the fuel access cap.
    c.fillStyle = 'rgba(43,55,66,0.30)';
    for (let x = 192; x < 2048; x += 206) {
      c.fillRect(x, 0, 2.1, 512);
      for (let y = 6; y < 512; y += 13) c.fillRect(x + 5, y, 2, 2);
    }
    for (const y of [85, 342]) c.fillRect(0, y, 2048, 1);
    c.strokeStyle = 'rgba(27,45,58,0.32)';
    c.strokeRect(250, 90, 554, 249);
    // Aileron and flap seams and shallow stamped ribs on their metal skin.
    c.fillStyle = 'rgba(30,46,55,.51)';
    c.fillRect(210, 382, 1764, 4);
    c.fillRect(1051, 385, 4, 127);
    c.fillStyle = 'rgba(26,36,47,.14)';
    for (let x = 224; x < 1965; x += 26) c.fillRect(x, 407, 5, 94);
    c.fillStyle = 'rgba(65,76,88,.05)';
    c.fillRect(260, 95, 538, 239);
    c.fillRect(0, 0, 2048, 56);
    c.fillStyle = '#344354';
    c.beginPath();
    c.arc(620, 212, 18, 0, TAU);
    c.fill();
    c.fillStyle = '#a9a8a5';
    c.beginPath();
    c.arc(620, 212, 14, 0, TAU);
    c.fill();
    c.fillStyle = '#8c2820';
    c.fillRect(608, 210, 24, 5);
    c.fillStyle = 'rgba(26,38,52,.65)';
    c.font = '700 14px Arial';
    c.fillText('100 LL', 597, 252);
    for (const x of [797, 1415]) {
      c.fillText('NO STEP', x, 365);
      c.fillRect(x - 5, 370, 76, 2);
    }
  });
}

export function finPaint(id: AircraftId) {
  const { paint, trim, accent } = fleet[id];
  return paintMap(512, 512, (c) => {
    c.fillStyle = id === 'c172' ? accent : trim;
    c.fillRect(0, 0, 512, 512);
    if (id === 'toros') {
      c.fillStyle = paint;
      for (let row = 0; row < 3; row++) {
        for (let i = row % 2; i < 8; i += 2) c.fillRect(i * 64, row * 42, 64, 42);
      }
      c.fill(
        new Path2D(
          'M0 312 L112 223 L185 283 L294 166 L512 353 L512 415 L268 238 L160 348 L112 284 L0 377Z',
        ),
      );
      c.fillStyle = accent;
      c.fill(new Path2D('M0 414 L512 455 V482 L0 462Z'));
      return;
    }
    if (id === 'simsek') {
      c.fillStyle = paint;
      c.fill(new Path2D('M0 0 H512 V52 H0Z M0 374 L512 211 V512 H0Z'));
      c.fillStyle = accent;
      c.fill(new Path2D('M322 56 L81 274 L216 245 L126 410 L403 163 L257 197Z'));
      return;
    }
    if (id === 'poyraz') {
      c.fillStyle = accent;
      c.fill(new Path2D('M0 0 H512 V52 H0Z M0 418 Q316 351 512 104 V163 Q324 406 0 447Z'));
    }
    c.fillStyle = paint;
    if (id === 'c172') c.fill(new Path2D('M0 188 L512 397 V512 H0Z'));
    c.fillStyle = trim;
    if (id === 'c172') c.fill(new Path2D('M0 224 L512 412 V482 L0 335Z'));
    c.fillStyle = paint;
    c.fill(
      new Path2D(
        'M153 236 L263 79 L391 297 L296 236 L264 176 L231 218Z M200 260 L270 216 L249 262Z',
      ),
    );
  });
}

export function tailPaint(id: AircraftId) {
  const { paint, trim, accent } = fleet[id];
  return paintMap(512, 256, (c) => {
    c.fillStyle = paint;
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = trim;
    if (id === 'simsek') {
      c.fill(new Path2D('M0 0 H207 L455 256 H352Z M420 0 H512 V256Z'));
      c.fillStyle = accent;
      c.fill(new Path2D('M0 0 H108 L401 256 H352Z M346 0 H391 L483 256 H438Z'));
    } else if (id === 'poyraz') {
      c.fill(new Path2D('M0 0 H512 V256 H449 Q294 55 0 36Z'));
      c.fillStyle = accent;
      c.fill(new Path2D('M0 9 Q309 10 490 256 H468 Q294 29 0 22Z'));
    } else if (id === 'toros') {
      c.fill(new Path2D('M0 0 H512 V256 H463 L385 38 H0Z M323 38 H354 L430 256 H400Z'));
    } else {
      c.fill(new Path2D('M370 0 H398 L471 256 H443Z'));
      c.fillStyle = accent;
      c.fill(new Path2D('M415 0 H512 V256 H484Z'));
    }
    c.fillStyle = '#0a1c3140';
    c.fillRect(0, 158, 512, 2);
    for (let x = 48; x < 475; x += 86) {
      c.fillRect(x, 0, 1, 256);
      for (let y = 8; y < 256; y += 9) c.fillRect(x + 3, y, 1.5, 1.5);
    }
    for (let x = 57; x < 470; x += 16) {
      c.fillStyle = '#0a1c3126';
      c.fillRect(x, 177, 3, 69);
      c.fillStyle = '#ffffff60';
      c.fillRect(x + 3, 177, 2, 69);
    }
    const shade = c.createLinearGradient(18, 0, 128, 0);
    shade.addColorStop(0, '#06101d85');
    shade.addColorStop(1, '#06101d00');
    c.fillStyle = shade;
    c.fillRect(0, 0, 128, 256);
  });
}

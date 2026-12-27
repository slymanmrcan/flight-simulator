import type { FlightControls } from '@/controls/FlightControls';
import { clamp } from '@/utils/math';

const fullscreen =
  '<svg viewBox="0 0 24 24" width="19" height="19" stroke="currentColor" stroke-width="2" fill="none"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/></svg>';
const camera =
  '<svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="1.8" fill="none"><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/></svg>';

export function attachTouchControls(
  root: HTMLElement,
  controls: FlightControls,
  center: () => void,
) {
  const pad = document.createElement('div');
  pad.className = 'touch-pad';
  pad.innerHTML = `
    <input type="range" id="lever" aria-label="Gaz kolu" min="0" max="100" value="0">
    <div class="flight-buttons">
      <button id="flap-up" aria-label="Flap kapat">F−</button>
      <button id="flap-down" aria-label="Flap aç">F+</button>
      <button id="brake">Fren</button>
    </div>
    <div id="stick" aria-label="Uçuş kolu"><i></i></div>
    <div class="view-buttons">
      <button id="camera" aria-label="Kamerayı ortala veya yakınlaştır">${camera}</button>
      <button id="screen" aria-label="Tam ekran">${fullscreen}</button>
    </div>`;
  root.insertBefore(pad, root.querySelector('.veil'));
  const rotate = document.createElement('div');
  rotate.id = 'rotate';
  rotate.innerHTML = `
    <svg viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
      <rect x="7" y="23" width="50" height="29" rx="5"/><path d="M49 35v5M13 16Q22 3 39 10l5 4m-1-9 2 10-10 1"/>
    </svg>
    <b>Telefonunu yatay çevir</b>
    <span>Uçuş kumandaları yatay ekranda açılır.</span>
    <button>Tam ekrana geç</button>`;
  document.body.append(rotate);
  const screenButton = pad.querySelector<HTMLButtonElement>('#screen')!;
  const rotateButton = rotate.querySelector('button')!;
  screenButton.hidden = rotateButton.hidden = !document.fullscreenEnabled;
  screenButton.onclick = rotateButton.onclick = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      return;
    }
    try {
      await document.documentElement.requestFullscreen();
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      await orientation?.lock?.('landscape');
    } catch {
      // Rotation by hand remains available on browsers without orientation lock.
    }
  };
  pad.querySelector<HTMLButtonElement>('#camera')!.onclick = center;
  pad.querySelector<HTMLButtonElement>('#flap-up')!.onclick = () => controls.stepFlaps(-1);
  pad.querySelector<HTMLButtonElement>('#flap-down')!.onclick = () => controls.stepFlaps(1);
  const lever = pad.querySelector<HTMLInputElement>('#lever')!;
  lever.oninput = () => controls.setThrottle(lever.valueAsNumber / 100);

  const stick = pad.querySelector<HTMLElement>('#stick')!;
  const knob = stick.querySelector('i')!;
  const brake = pad.querySelector<HTMLButtonElement>('#brake')!;
  // Each thumb keeps its own pointer until release, cancellation or pause.
  function hold(element: HTMLElement, move: (event: PointerEvent) => void, end: () => void) {
    let id: number | null = null;
    const release = () => {
      if (id !== null && element.hasPointerCapture(id)) element.releasePointerCapture(id);
      id = null;
      end();
    };
    element.onpointerdown = (event) => {
      if (id !== null) return;
      id = event.pointerId;
      element.setPointerCapture(id);
      move(event);
    };
    element.onpointermove = (event) => {
      if (id === event.pointerId) move(event);
    };
    element.onpointerup =
      element.onpointercancel =
      element.onlostpointercapture =
        (event) => {
          if (id === event.pointerId) release();
        };
    return release;
  }

  const centerStick = hold(
    stick,
    (event) => {
      const rect = stick.getBoundingClientRect();
      const radius = rect.width / 2;
      const x = (event.clientX - rect.left - radius) / (radius * 0.72);
      const y = (event.clientY - rect.top - radius) / (radius * 0.72);
      const scale = Math.max(1, Math.hypot(x, y));
      knob.style.transform = `translate(${(x * radius * 0.64) / scale}px,${(y * radius * 0.64) / scale}px)`;
      const axis = (v: number) => Math.sign(v) * clamp((Math.abs(v) - 0.09) / 0.91, 0, 1);
      controls.setStick(axis(x), axis(y));
    },
    () => {
      knob.style.transform = '';
      controls.setStick(0, 0);
    },
  );
  const releaseBrake = hold(
    brake,
    () => controls.setBrake(true),
    () => controls.setBrake(false),
  );
  const release = () => {
    centerStick();
    releaseBrake();
    lever.value = String(Math.round(controls.throttle * 100));
  };
  window.addEventListener('blur', release);
  return release;
}

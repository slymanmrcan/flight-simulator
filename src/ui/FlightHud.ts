import { fleet, type AircraftId } from '@/aircraft/fleet';
import { FOV, VIEWS, type CameraView } from '@/camera/ChaseCamera';
import { QUALITY, type QualityChoice } from '@/core/quality';
import type { FlightControls } from '@/controls/FlightControls';
import type { CrashReason, FlightState } from '@/physics/FlightDynamics';
import type { createDaylight } from '@/environment/Daylight';
import { gates, turnHint, type Slalom } from '@/environment/Slalom';
import { WEATHER, type WeatherId } from '@/environment/Weather';
import { describePlace } from '@/terrain/places';
import { flightCue, type InputDevice } from '@/ui/flightCue';
import { clamp, MPS_TO_FPM, MPS_TO_KT, M_TO_FT, RAD2DEG, type Vec3 } from '@/utils/math';

const compassPoints = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
const shortcuts = [
  ['W / S', 'Gaz artır / azalt'],
  ['↓ / ↑', 'Burun yukarı / aşağı'],
  ['← / →', 'Sola / sağa yatış'],
  ['A / D', 'Yerde yön ver / dümen'],
  ['F / V', 'Flap aç / kapat'],
  ['B', 'Fren (basılı tut)'],
  ['I', 'Motoru aç / kapat'],
  ['L', 'İniş farlarını aç / kapat'],
  ['K', 'Sesi aç / kapat'],
  ['T', 'Uçuş modunu değiştir'],
  [', / .', 'Trim azalt / artır (gerçekçi)'],
  ['M', 'Haritayı aç / kapat'],
  ['C / ⇧ C', 'Sonraki / önceki kamera'],
  ['Z / X', 'Yakınlaş / uzaklaş'],
  ['Fare', 'Sürükle / tekerlekle yakınlaş / çift tıkla ortala'],
  ['R', 'Piste dön'],
  ['P', 'Uçak seç / duraklat'],
  ['U', 'Göstergeleri gizle / göster'],
];

const padShortcuts = [
  ['RT / LT', 'Gaz artır / azalt'],
  ['Sol kol', 'Burun ve yatış, yerde yön'],
  ['LB / RB', 'Dümen'],
  ['Sağ kol', 'Etrafa bak (basınca ortala)'],
  ['A', 'Fren (basılı tut)'],
  ['B / X', 'Flap aç / kapat'],
  ['Y', 'Sonraki kamera'],
  ['Yön ↑ / ↓', 'İniş farları / motor'],
  ['Yön ← / →', 'Trim (gerçekçi)'],
  ['View / Menu', 'Harita / duraklat'],
];

/** On/off choices in the settings panel. */
const switches = {
  assisted: ['Yardımlı uçuş', 'Kapatınca tüm kumanda sende (T)'],
  minimap: ['Mini harita', 'Uçuşta çevreni gösterir'],
  hints: ['Uçuş ipuçları', 'Kalkış ve akrobasi adımları'],
  invertPad: ['Gamepad ekseni ters', 'Kolu yukarı itince burun kalkar'],
} as const;
export type SwitchId = keyof typeof switches;

function dial(id: string, label: string, unit: string, caption: string) {
  const ticks = Array.from(
    { length: 41 },
    (_, i) => `<path transform="rotate(${i * 6.75 - 135} 100 100)" d="M100 10v${i % 5 ? 5 : 10}"/>`,
  ).join('');
  return `<section class="dial ${id}">
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <g stroke="currentColor" opacity=".78" stroke-width="1.6">${ticks}</g>
      <g transform="rotate(135 100 100)" fill="none" stroke-width="4">
        <circle r="80" cx="100" cy="100" pathLength="100" stroke="#fff4" stroke-dasharray="75 100"/>
        <circle id="${id}-arc" r="80" cx="100" cy="100" pathLength="100" stroke="var(--accent)" stroke-dasharray="75 100"/>
      </g>
      <path id="${id}-needle" fill="var(--accent)" d="M96 5h8l-4 16z"/>
    </svg>
    <div><small>${label}</small><strong id="${id}">0</strong><small>${unit}</small></div>
    <span>${caption}</span>
  </section>`;
}

function icon(path: string) {
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="${path}"/></svg>`;
}

const pause = icon('M8 5v14M16 5v14');
const speaker = 'M3 9h4l5-4v14l-5-4H3z';
const soundOn = icon(speaker + 'M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12');
const soundOff = icon(speaker + 'M16 9.5l5 5m0-5-5 5');
const play = icon('M7 4l12 8-12 8z');
const keyboard = icon(
  'M2 5h20v14H2zM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
);
const retry = icon('M3 11a9 9 0 1 1 2 7M3 4v7h7');
const flag = icon('M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0');
const plane = icon(
  'M12 2q1.5 0 1.5 3v4l8 5v2l-8-2v4l2 2v1l-3.5-1-3.5 1v-1l2-2v-4l-8 2v-2l8-5V5q0-3 1.5-3Z',
);
const wind = icon('M2 8h9a3 3 0 1 0-3-3M5 12h14a3 3 0 1 0-3-3M2 16h10a3 3 0 1 1-3 3');
const keyList = (rows: string[][]) =>
  rows.map(([key, text]) => `<li><span>${text}</span><kbd>${key}</kbd></li>`).join('');
const switchList = Object.entries(switches)
  .map(
    ([id, [label, text]]) => `
  <button class="switch" data-switch="${id}" role="switch" aria-checked="false" aria-label="${label}">
    <span>${label}</span><small>${text}</small><i></i>
  </button>`,
  )
  .join('');

const aircraftOptions = Object.entries(fleet)
  .map(
    ([id, plane]) => `
  <button data-aircraft="${id}" aria-pressed="false">
    <img src="./assets/aircraft/${id}.webp" alt="">
    <strong>${plane.name}</strong>
    <small>${plane.role} · ${plane.rotateKt}&nbsp;kt</small>
  </button>
`,
  )
  .join('');

const weatherOptions = Object.entries(WEATHER)
  .map(
    ([id, { label }]) =>
      `<option value="${id}"${id === 'scattered' ? ' selected' : ''}>${label}</option>`,
  )
  .join('');

const qualityOptions = [
  ['auto', 'Otomatik'],
  ...Object.entries(QUALITY).map(([id, { label }]) => [id, label]),
]
  .map(([id, label]) => `<option value="${id}">${label}</option>`)
  .join('');

const viewOptions = Object.entries(VIEWS)
  .map(([id, { label }]) => `<option value="${id}">${label}</option>`)
  .join('');

const template = `
  <div class="brand">
    <svg viewBox="0 0 44 36" width="43" height="36" aria-hidden="true">
      <path fill="currentColor" d="M1 32 22 2l5 8L12 32zm16 0 12-18 14 18H32l-3-5-3 5z"/>
      <path fill="var(--accent)" d="M12 32h5l11-16-2-4z"/>
    </svg>
    <div>ALTITUDE<button id="choose-plane" aria-label="Uçak seç" title="Uçak seç (P)"><small><span id="aircraft-name">C172</span> <i></i> <span id="registration">TC-ALT</span></small>${icon('M6 9l6 6 6-6')}</button></div>
  </div>
  <div class="heading">
    <div class="compass"><div id="tape"></div></div>
    <b id="hdg">000°</b>
    <div id="place"></div>
  </div>
  <div id="wind" hidden>${wind}<span>Rüzgâr</span><b id="wind-reading"></b></div>
  <div class="tools">
    <button data-action="mode" title="Uçuş modunu değiştir (T)"><i></i><span id="mode">Yardımlı</span></button>
    <small class="trim">Trim <b id="trim"></b></small>
    <button data-action="help" title="Kontroller (H)" aria-label="Kontroller">${keyboard}<span>Kontroller</span></button>
    <button id="sound-toggle" data-action="sound" aria-label="Uçuş sesi"></button>
    <button data-action="pause" title="Duraklat (P)" aria-label="Duraklat">${pause}</button>
  </div>
  <div id="view-name" role="status"></div>
  ${dial('ias', 'Hava hızı', 'KT', 'IAS')}
  ${dial('alt', 'İrtifa', 'FT', 'VS <b id="vs">0</b> FT/DK')}
  <div class="readouts">
    <div class="course-row">
      <button id="quick-flight" hidden title="Uçak ve rota seç (P)">${plane}Uçak ve rota</button>
      <div id="course" hidden>
        <div><strong id="gate-number"></strong><span id="gate-guide"></span><b id="gate-distance"></b></div>
        <div id="gate-progress">${'<i></i>'.repeat(gates.length)}</div>
      </div>
      <button id="quick-slalom" hidden>${flag}<span id="quick-label"></span></button>
    </div>
    <div id="cue" role="status"></div>
    <div class="engine">
      <div><small>Gaz</small><strong id="throttle">0</strong><em>%</em><div class="track"><i id="power"></i></div></div>
      <div><small>Motor</small><strong id="rpm">0</strong><em>RPM</em></div>
      <div><small>Flap</small><strong id="flaps">0</strong><em>°</em></div>
      <div><small>Yakıt</small><strong id="fuel">0</strong><em>%</em></div>
    </div>
  </div>
  <div class="veil" hidden>
    <section role="dialog" aria-modal="true" aria-labelledby="panel-title" tabindex="-1">
      <small>ALTITUDE &nbsp; / &nbsp; <span id="current-plane">C172</span></small>
      <header>
        <h2 id="panel-title"></h2>
        <span id="offline" role="status" hidden></span>
      </header>
      <p id="crash-reason" hidden></p>
      <div id="flight-settings" hidden>
        <button id="power-mode" class="switch" data-action="power" role="switch" aria-checked="false" aria-label="Tasarruf modu">
          <span>Tasarruf modu</span>
          <span id="recent-fps"></span>
          <small id="render-limit"></small>
          <i></i>
        </button>
        <label for="weather">Hava durumu</label>
        <select id="weather">${weatherOptions}</select>
      </div>
      <div class="settings">
        <div id="sun-settings" hidden>
          <label for="solar-time">Günün saati <output id="clock" for="solar-time"></output></label>
          <input id="solar-time" type="range" min="0" max="1439" step="1">
          <select aria-label="Gün döngüsü" id="sun-speed">
            <option value="0">Sabit</option>
            <option value="1" selected>Gerçek hız</option>
            <option value="60">60× hız</option>
            <option value="600">600× hız</option>
          </select>
        </div>
        <div id="sound-settings" hidden>
          <label for="sound-volume">Ses <output id="sound-level" for="sound-volume"></output></label>
          <input id="sound-volume" type="range" min="0" max="100" step="1">
        </div>
        <div id="quality-settings" hidden>
          <label for="quality">Görüntü kalitesi</label>
          <select id="quality">${qualityOptions}</select>
          <output id="quality-now" for="quality"></output>
        </div>
        <div id="camera-settings" hidden>
          <label for="camera-view">Kamera</label>
          <select id="camera-view">${viewOptions}</select>
          <label for="fov">Görüş açısı <output id="fov-value" for="fov">${FOV.initial}°</output></label>
          <input id="fov" type="range" min="${FOV.min}" max="${FOV.max}" step="1" value="${FOV.initial}">
        </div>
      </div>
      <div id="switches" hidden>${switchList}</div>
      <div id="departures">
        <h3><b id="departures-title"></b> <span id="aircraft-hint" role="status"></span></h3>
        <div id="hangar" role="group" aria-label="Uçak seçimi">${aircraftOptions}</div>
        <button data-action="slalom">${flag}Kıyı slalomu<small>${gates.length} halka · Havada başla</small></button>
        <div>
          <button data-action="main">Ana meydan<small>Pist 36 · 1500 m</small></button>
          <button data-action="island">Ada<small>Pist 06 · 900 m</small></button>
          <button data-action="mountain">Yayla<small>Pist 12 · 650 m</small></button>
          <button data-action="bay">Kıyı turu<small>Havada · 2100 ft</small></button>
          <button data-action="valley">Göl vadisi<small>Havada · 2230 ft</small></button>
          <button data-action="ridge">Zirveler<small>Havada · 6330 ft</small></button>
        </div>
      </div>
      <p id="acro-guide" hidden>Şimşek X ile hemen akrobasiye başlamak için Yardımlı modda Kıyı turu’nu seç. Düz uçuşta <span id="acro-input"></span> Gerçekçi modda tüm manevraları kendin yaparsın.</p>
      <p id="slalom-guide" hidden>Kıyı slalomunda turuncu halkadan geç. Mavi halkalar sıradaki dönüşleri gösterir. Bir halkayı kaçırırsan diğerine devam et. Parkur boyunca Şimşek X’in yardımlı akrobasi hareketleri kapalıdır.</p>
      <div id="guide"><ul>${keyList(shortcuts)}</ul>
        <p>Yardımlı modda W ile tam gaz ver. <span id="guide-speed">55</span> kt’de ↓ tuşunu uçak yükselene kadar tut, sonra bırak. Tam gazda tırmanış sürer. Düz uçuş için gazı %75’e indir. Dar dönüş için ← veya → ile ↓ tuşunu birlikte tut. Hızlı alçalmak için S ile gazı azalt ve ↑ tuşunu basılı tut. Yere yaklaşırken ↑ tuşunu bırak. Tekerler yere değince B ile frenle.</p>
      </div>
      <div id="pad-guide" hidden><h3>Gamepad</h3><ul>${keyList(padShortcuts)}</ul></div>
      <div id="mobile-guide" hidden>
        <p>Sol kolu yukarı kaydırıp tam gaz ver. <span id="mobile-speed">55</span> kt’de sağ kolu uçak yükselene kadar aşağı çek, sonra bırak. Düz uçuş için gazı %75’e indir. Hızlı alçalmak için gazı azalt ve sağ kolu yukarı it. Yere yaklaşırken kolu bırak.</p>
        <p>Sağa veya sola sürükleyerek yerde yön ver, havada yatış yap. Hız ve irtifa kazanınca daha dar dönüş için kolu yana yatırıp hafifçe aşağı çek. F+ ve F− ile flapları ayarla. İnişte gazı kes ve Fren’e basılı tut.</p>
        <p>Manzarayı sürükleyerek etrafa bak, iki parmakla yakınlaş. Kamera simgesiyle takip, kokpit, yakın takip, kanat ve serbest kamera arasında geçiş yap. Küçük haritaya dokununca büyük harita açılır.</p>
      </div>
      <div class="actions">
        <button data-action="start" hidden>${play}Pistten başla</button>
        <button data-action="resume">${play}<span id="resume-label"></span></button>
        <button data-action="reset">${retry}Piste dön</button>
        <button data-action="settings" hidden>Ayarlar</button>
        <button data-action="help" id="menu-help" hidden>Kontroller</button>
        <button data-action="lights" id="landing-lights" aria-pressed="true" hidden>İniş farları açık</button>
        <button data-action="engine" id="ignition" hidden>Motoru durdur</button>
        <button data-action="menu" hidden>Ana menü</button>
      </div>
    </section>
  </div>
`;

export type HudAction =
  | 'slalom'
  | 'mode'
  | 'pause'
  | 'help'
  | 'settings'
  | 'menu'
  | 'start'
  | 'map'
  | 'reset'
  | 'resume'
  | 'power'
  | 'sound'
  | 'lights'
  | 'engine'
  | 'main'
  | 'island'
  | 'mountain'
  | 'bay'
  | 'valley'
  | 'ridge';
const crashReasons: Record<CrashReason, string> = {
  ground:
    'Yere çok sert veya ters açıyla çarptın. İnişte gazı kes, alçalmayı yere yakınken yumuşat.',
  water: 'Suya çarptın. Bu uçaklar suya inemez.',
  obstacle: 'Kanat bir ağaca, binaya veya yamaca çarptı. Alçak uçarken daha fazla mesafe bırak.',
  overload: 'Uçak aşırı G yükünden dağıldı. Yüksek hızda kumandayı yumuşak kullan.',
  overspeed: 'Uçak aşırı hızdan dağıldı. “AŞIRI HIZ” uyarısında gazı kes ve burnu yavaşça kaldır.',
};
export type Panel = 'menu' | 'pause' | 'settings' | 'help' | 'map' | 'crash' | null;

export class FlightHud {
  readonly root = document.createElement('div');
  private readonly fields: Record<string, HTMLElement> = {};
  private readonly ticks: HTMLElement[] = [];
  private lastMark = -1;
  private nextUpdate = 0;
  private readonly portions = { ias: -1, alt: -1 };
  private flew = false;
  private rotateKt = 55;
  private vneKt: number = fleet.c172.vneKt;
  private device: InputDevice;
  private padSeen = false;
  selectedAircraft: AircraftId = 'c172';
  /** Called when the pilot picks another aircraft in the menu. */
  onSelect: (id: AircraftId) => void = () => {};

  constructor(
    action: (command: HudAction) => void,
    private readonly touch: boolean,
  ) {
    this.device = touch ? 'touch' : 'keys';
    this.root.className = touch ? 'hud touch' : 'hud';
    this.root.innerHTML = template;
    if (touch) {
      this.root.querySelector('[data-action=help]')!.innerHTML = icon(
        'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2M12 17h.01',
      );
    }
    this.root.querySelectorAll<HTMLElement>('[id]').forEach((el) => (this.fields[el.id] = el));
    this.text(
      'acro-input',
      touch
        ? 'takla için kolu tam aşağı, tono için tam sağa veya sola çekip tut. Kolu bırakınca uçak toparlar.'
        : 'takla için ↓, tono için ← veya → tuşunu basılı tut. Bırakınca uçak toparlar. Küçük düzeltmeler için kısa bas.',
    );
    for (let i = -10; i <= 10; i++) {
      const tick = document.createElement('span');
      this.fields.tape.append(tick);
      this.ticks.push(tick);
    }
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('button[data-action]')) {
      button.onclick = () => {
        button.blur();
        action(button.dataset.action as HudAction);
      };
    }
    for (const button of this.fields.hangar.querySelectorAll('button')) {
      button.onclick = () => {
        this.selectAircraft(button.dataset.aircraft as AircraftId);
        this.onSelect(this.selectedAircraft);
      };
    }
    this.fields['quick-flight'].onclick = this.fields['choose-plane'].onclick = () =>
      action('pause');
    this.fields['quick-slalom'].onclick = () => action('slalom');
    document.body.append(this.root);
  }

  private selectAircraft(id: AircraftId) {
    this.selectedAircraft = id;
    // The main menu shows the choice at once. The pause screen keeps the one in flight.
    if (this.root.classList.contains('menu')) this.text('current-plane', fleet[id].name);
    for (const button of this.fields.hangar.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.aircraft === id));
    }
    this.text('aircraft-hint', 'Başlangıç noktası seç');
  }

  /** Show hints for the controls last used. A gamepad also adds its own help list. */
  setDevice(device: InputDevice) {
    this.device = device;
    this.padSeen ||= device === 'pad';
    this.root.classList.toggle('pad', device === 'pad');
    this.nextUpdate = 0;
  }

  bindSwitches(onChange: (id: SwitchId, on: boolean) => void) {
    for (const button of this.switchButtons()) {
      button.onclick = () =>
        onChange(button.dataset.switch as SwitchId, button.getAttribute('aria-checked') !== 'true');
    }
  }

  setSwitch(id: SwitchId, on: boolean) {
    for (const button of this.switchButtons()) {
      if (button.dataset.switch === id) button.setAttribute('aria-checked', String(on));
    }
    this.root.classList.toggle('no-' + id, !on);
  }

  private switchButtons() {
    return this.fields.switches.querySelectorAll('button');
  }

  setFov(degrees: number) {
    (this.fields.fov as HTMLInputElement).valueAsNumber = degrees;
    this.text('fov-value', degrees + '°');
  }

  showAircraftError() {
    this.text('aircraft-hint', 'Uçak yüklenemedi. Tekrar dene.');
  }

  toggle() {
    this.root.classList.toggle('clean');
    this.nextUpdate = 0;
  }

  reset() {
    this.flew = false;
    this.nextUpdate = 0;
    this.root.classList.remove('clean');
  }

  setLandingLights(enabled: boolean) {
    this.fields['landing-lights'].setAttribute('aria-pressed', String(enabled));
    this.text('landing-lights', enabled ? 'İniş farları açık' : 'İniş farları kapalı');
  }

  bindVolume(onChange: (percent: number) => void) {
    const slider = this.fields['sound-volume'] as HTMLInputElement;
    slider.oninput = () => onChange(slider.valueAsNumber);
  }

  bindCamera(onView: (view: CameraView) => void, onFov: (degrees: number) => void) {
    const select = this.fields['camera-view'] as HTMLSelectElement;
    const slider = this.fields.fov as HTMLInputElement;
    select.onchange = () => onView(select.value as CameraView);
    slider.oninput = () => {
      this.text('fov-value', slider.value + '°');
      onFov(slider.valueAsNumber);
    };
  }

  setView(view: CameraView, announce: boolean) {
    this.root.classList.toggle('cockpit', view === 'cockpit');
    (this.fields['camera-view'] as HTMLSelectElement).value = view;
    if (!announce) return;
    const name = this.fields['view-name'];
    this.text('view-name', VIEWS[view].label);
    name.getAnimations().forEach((animation) => animation.cancel());
    name.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], 1600);
  }

  bindWeather(onChange: (id: WeatherId) => void) {
    const select = this.fields.weather as HTMLSelectElement;
    select.onchange = () => onChange(select.value as WeatherId);
  }

  setWind({ x, z }: Readonly<Vec3>) {
    const kt = Math.round(Math.hypot(x, z) * MPS_TO_KT);
    this.fields.wind.toggleAttribute('hidden', !kt);
    if (!kt) return;
    // Report the bearing the wind comes from, with north along world -Z.
    const from = (Math.round(Math.atan2(-x, z) * RAD2DEG) + 360) % 360;
    this.text('wind-reading', `${String(from).padStart(3, '0')}° · ${kt} kt`);
  }

  setVolume(percent: number) {
    const volume = clamp(Math.round(percent), 0, 100);
    (this.fields['sound-volume'] as HTMLInputElement).valueAsNumber = volume;
    this.text('sound-level', '%' + volume);
    const button = this.fields['sound-toggle'];
    const audible = volume > 0;
    if (button.getAttribute('aria-pressed') === String(audible)) return;
    button.setAttribute('aria-pressed', String(audible));
    button.title = audible ? 'Sesi kapat (K)' : 'Sesi aç (K)';
    button.innerHTML = audible ? soundOn : soundOff;
  }

  bindQuality(onChange: (choice: QualityChoice) => void) {
    const select = this.fields.quality as HTMLSelectElement;
    select.onchange = () => onChange(select.value as QualityChoice);
  }

  /** Show the chosen level and, where it adapts, the one in use. */
  setQuality(choice: QualityChoice, label: string, scale: number, saving: boolean) {
    const select = this.fields.quality as HTMLSelectElement;
    select.value = choice;
    select.disabled = saving;
    this.fields['power-mode'].setAttribute('aria-checked', String(saving));
    const size = scale < 1 ? ` · %${Math.round(scale * 100)} çözünürlük` : '';
    this.text(
      'quality-now',
      saving
        ? 'Tasarruf modunda Düşük kullanılır'
        : choice === 'auto'
          ? `Şu an ${label}${size}`
          : '',
    );
    this.text(
      'render-limit',
      saving
        ? 'Düşük çözünürlük · 30 FPS sınırı'
        : `${choice === 'auto' ? 'Otomatik kalite' : label + ' kalite'} · 60 FPS sınırı`,
    );
  }

  bindTime(time: ReturnType<typeof createDaylight>, preview: () => void) {
    const slider = this.fields['solar-time'] as HTMLInputElement;
    const speed = this.fields['sun-speed'] as HTMLSelectElement;
    slider.oninput = () => {
      time.setTime(slider.valueAsNumber);
      this.showTime(time.minutes);
      preview();
    };
    speed.onchange = () => {
      time.rate = Number(speed.value);
    };
  }

  private showTime(minutes: number) {
    const twoDigits = (n: number) => String(Math.floor(n)).padStart(2, '0');
    this.text('clock', twoDigits(minutes / 60) + ':' + twoDigits(minutes % 60));
    (this.fields['solar-time'] as HTMLInputElement).value = String(Math.floor(minutes));
  }

  panel(
    which: Panel,
    engineRunning: boolean,
    minutes: number,
    fps: number,
    active: AircraftId,
    reason: CrashReason | null = null,
    nested = false,
  ) {
    const plane = fleet[active];
    this.text('aircraft-name', plane.name);
    this.text('registration', plane.registration);
    this.text('current-plane', plane.name);
    this.rotateKt = plane.rotateKt;
    this.vneKt = plane.vneKt;
    this.text('guide-speed', this.rotateKt);
    this.text('mobile-speed', this.rotateKt);
    const veil = this.root.querySelector<HTMLElement>('.veil')!;
    // The full map is a panel of its own.
    veil.hidden = !which || which === 'map';
    this.root.querySelector<HTMLElement>('.tools')!.inert = !!which;
    this.fields['choose-plane'].inert = !!which;
    this.root.querySelector<HTMLElement>('.course-row')!.inert = !!which;
    if (which) {
      this.root.classList.remove('clean');
      this.fields['crash-reason'].hidden = which !== 'crash' || !reason;
      if (reason) this.text('crash-reason', crashReasons[reason]);
      this.fields['panel-title'].textContent = {
        menu: 'Nereden başlayalım?',
        pause: 'Uçuş duraklatıldı',
        settings: 'Ayarlar',
        help: 'Kontroller',
        map: 'Harita',
        crash: 'Kaza',
      }[which];
      const choosing = which === 'menu' || which === 'pause';
      const show = (element: Element | null, visible: boolean) =>
        element!.toggleAttribute('hidden', !visible);
      const action = (name: HudAction) => this.root.querySelector(`.actions [data-action=${name}]`);
      const help = which === 'help';
      show(this.fields.guide, help && !this.touch);
      show(this.fields['pad-guide'], help && this.padSeen);
      show(this.fields['slalom-guide'], help);
      show(this.fields['acro-guide'], help && active === 'simsek');
      show(this.fields['mobile-guide'], help && this.touch);
      show(this.fields.departures, choosing);
      show(this.fields['flight-settings'], choosing || which === 'settings');
      show(this.fields['sun-settings'], choosing || which === 'settings');
      show(this.fields['sound-settings'], choosing || which === 'settings');
      show(this.fields['quality-settings'], which === 'settings');
      show(this.fields['camera-settings'], which === 'settings');
      show(this.fields.switches, which === 'settings');
      show(action('start'), which === 'menu');
      show(action('resume'), which !== 'menu' && which !== 'crash');
      show(action('reset'), which === 'crash' || (!nested && which !== 'menu'));
      show(action('settings'), choosing);
      show(action('help'), which === 'menu');
      show(action('lights'), which === 'pause');
      show(action('engine'), which === 'pause' && (this.touch || this.device === 'pad'));
      show(action('menu'), which === 'pause' || which === 'crash');
      show(action('resume')!.querySelector('svg'), !nested);
      this.text('resume-label', nested ? 'Geri' : 'Devam et');
      this.text('departures-title', which === 'menu' ? 'Uçağın ve rotan' : 'Yeni uçuş');
      this.showTime(minutes);
      if (choosing) {
        this.selectAircraft(active);
        this.text('recent-fps', fps ? `Son ölçüm ${fps} FPS` : '');
      }
      this.text('ignition', engineRunning ? 'Motoru durdur' : 'Motoru çalıştır');
      const dialog = veil.querySelector('section')!;
      dialog.scrollTop = 0;
      if (which !== 'map') dialog.focus({ preventScroll: true });
    }
  }

  private text(id: string, value: number | string) {
    if (this.fields[id].textContent !== String(value)) this.fields[id].textContent = String(value);
  }

  private dial(id: 'ias' | 'alt', value: number, portion: number) {
    this.text(id, Math.round(value));
    // Sub-pixel fluctuations at idle otherwise invalidate both SVGs on every frame.
    portion = Math.round(portion * 2000) / 2000;
    if (this.portions[id] === portion) return;
    this.portions[id] = portion;
    this.fields[id + '-needle'].setAttribute('transform', `rotate(${portion * 270 - 135} 100 100)`);
    this.fields[id + '-arc'].setAttribute('stroke-dasharray', `${portion * 75} 100`);
  }

  private heading(degrees: number) {
    const base = Math.floor(degrees / 5);
    if (this.lastMark !== base) {
      this.lastMark = base;
      this.ticks.forEach((tick, i) => {
        const angle = ((base + i - 10) * 5 + 360) % 360;
        tick.textContent =
          angle % 15 ? '' : (compassPoints[angle / 45] ?? String(angle).padStart(3, '0'));
      });
    }
    this.fields.tape.style.transform = `translateX(${(base * 5 - degrees) * 4}px)`;
    this.text('hdg', String(Math.round(degrees) % 360).padStart(3, '0') + '°');
  }

  private showCourse(course: Slalom, s: Readonly<FlightState>, elapsed: number) {
    const { results, target, lastGateAt } = course;
    const count = results.length;
    const progress = this.fields['gate-progress'];
    if (progress.dataset.count !== String(count)) {
      progress.dataset.count = String(count);
      for (let i = 0; i < gates.length; i++) {
        progress.children[i].className =
          i < count ? (results[i] ? 'hit' : 'miss') : i === count ? 'next' : '';
      }
    }
    if (!target) {
      this.text('gate-number', 'Slalom bitti');
      this.text('gate-guide', '');
      this.text('gate-distance', results.filter(Boolean).length + '/' + count + ' halka');
      return;
    }
    const dx = target.x - s.position.x;
    const dy = target.y - s.position.y;
    const dz = s.position.z - target.z;
    const turn = turnHint(dx, dz, s.heading);
    let guide = turn < 0 ? '← Sola' : turn > 0 ? 'Sağa →' : 'Düz uç';
    if (Math.abs(dy) > 35) guide = dy > 0 ? 'Yüksel' : 'Alçal';
    let label = 'Halka ' + (count + 1) + '/' + gates.length;
    if (count && elapsed - lastGateAt < 1.1) label = results[count - 1] ? 'Geçtin!' : 'Kaçtı';
    this.text('gate-number', label);
    this.text('gate-guide', guide);
    this.text('gate-distance', Math.round(Math.hypot(dx, dy, dz)) + ' m');
  }

  update(
    s: Readonly<FlightState>,
    assisted: boolean,
    trim: number,
    elapsed: number,
    maneuver: ReturnType<FlightControls['maneuverStatus']>,
    course?: Slalom,
    terrain = false,
  ) {
    if (s.altitudeAGL > 3) this.flew = true;
    if (elapsed + 0.0005 < this.nextUpdate || this.root.classList.contains('clean')) return;
    if (elapsed - this.nextUpdate >= 1 / 30) this.nextUpdate = elapsed;
    this.nextUpdate += 1 / 30;
    const kt = s.ias * MPS_TO_KT;
    const altitude = Math.max(0, s.altitudeMSL * M_TO_FT);
    const vs = Math.round((s.verticalSpeed * MPS_TO_FPM) / 10) * 10;
    this.heading(Math.round(((s.heading * RAD2DEG + 360) % 360) * 20) / 20);
    this.dial('ias', kt, clamp(kt / 160, 0, 1));
    this.dial('alt', altitude, (altitude % 1000) / 1000);
    this.text('place', describePlace(s.position.x, s.position.z));
    this.text('vs', vs > 0 ? '+' + vs : vs);
    this.text('throttle', Math.round(s.throttle * 100));
    this.fields.power.style.transform = `scaleX(${s.throttle})`;
    this.text('rpm', Math.round(s.rpm));
    this.text('flaps', Math.round(s.flaps * 30));
    this.text('fuel', Math.round(s.fuel * 100));
    this.text('mode', assisted ? 'Yardımlı' : 'Gerçekçi');
    if (!assisted) this.text('trim', Math.round(trim * 100) + '%');
    this.root.classList.toggle('manual', !assisted);

    const quick = this.fields['quick-slalom'];
    const finished = course && !course.target;
    const groundSpeed = Math.hypot(s.velocity.x, s.velocity.z);
    const parked = !this.flew && s.onGround && s.throttle <= 0.01 && groundSpeed < 0.5;
    this.fields['quick-flight'].toggleAttribute('hidden', !parked);
    quick.toggleAttribute('hidden', !parked && !finished);
    if (!quick.hidden) this.text('quick-label', finished ? 'Tekrar uç' : 'Kıyı slalomu');
    this.fields.course.toggleAttribute('hidden', !course);
    if (course) this.showCourse(course, s, elapsed);

    const message = flightCue(s, {
      device: this.device,
      invertPad: !this.root.classList.contains('no-invertPad'),
      rotateKt: this.rotateKt,
      vneKt: this.vneKt,
      flew: this.flew,
      terrain,
      racing: !!course,
      maneuver,
    });
    const hidden = message?.level === 'hint' && this.root.classList.contains('no-hints');
    const cue = message && !hidden ? message.html : '';
    const el = this.fields.cue;
    if (el.dataset.cue !== cue) {
      el.dataset.cue = cue;
      el.innerHTML = cue;
      el.className = message?.level ?? '';
      el.hidden = !cue;
    }
  }
}

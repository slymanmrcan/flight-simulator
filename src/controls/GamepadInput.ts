import type { FlightControls } from '@/controls/FlightControls';
import { clamp } from '@/utils/math';

/** Button indices of the W3C "standard" layout, named after an Xbox controller. */
export const PAD = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  VIEW: 8,
  MENU: 9,
  R3: 11,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
} as const;

export type PadCommand = 'pause' | 'map' | 'camera' | 'centre' | 'lights' | 'engine' | 'back';
export type Direction = 'up' | 'down' | 'left' | 'right';

export interface PadTarget {
  controls: Pick<
    FlightControls,
    'setStick' | 'setRudder' | 'setLever' | 'setTrim' | 'setBrake' | 'stepFlaps'
  >;
  /** Which screen takes the input. */
  mode(): 'flight' | 'menu' | 'map' | 'off';
  inverted(): boolean;
  command(name: PadCommand): void;
  look(right: number, down: number): void;
  moveFocus(direction: Direction): void;
  activate(): void;
  moveMap(right: number, down: number, zoom: number): void;
  /** First input after connecting, or the pad going away. */
  connected(present: boolean): void;
}

const DEAD_ZONE = 0.13;
const REPEAT_DELAY_S = 0.42;
const REPEAT_S = 0.13;

/** Remove the drift around centre, then soften small movements. */
export function shapeAxis(value: number): number {
  const size = clamp((Math.abs(value) - DEAD_ZONE) / (1 - DEAD_ZONE), 0, 1);
  return Math.sign(value) * (0.35 * size + 0.65 * size ** 2);
}

type PadState = Pick<Gamepad, 'axes' | 'buttons' | 'mapping' | 'connected'>;

export class GamepadInput {
  private held = new Set<number>();
  /** Buttons still down from the previous screen. They do nothing until released. */
  private stale = new Set<number>();
  private lastMode = 'off';
  private steering = false;
  private pedalling = false;
  private levering = false;
  private trimming = false;
  private braking = false;
  private direction: Direction | null = null;
  private repeatIn = 0;
  private active = false;

  constructor(
    private readonly target: PadTarget,
    private readonly pads: () => readonly (PadState | null)[] = () =>
      navigator.getGamepads?.() ?? [],
  ) {}

  /** Poll on animation frames for as long as a controller is plugged in. */
  listen() {
    let running = false;
    let last = 0;
    const frame = (time: number) => {
      this.poll(Math.min(0.1, (time - last) / 1000));
      last = time;
      running = this.pads().some((pad) => pad?.connected);
      if (running) requestAnimationFrame(frame);
    };
    const start = () => {
      if (running) return;
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
    };
    window.addEventListener('gamepadconnected', start);
    if (this.pads().some((pad) => pad?.connected)) start();
  }

  poll(dt: number) {
    const pad = this.pads().find((p) => p?.connected && p.mapping === 'standard');
    if (!pad) {
      if (!this.active) return;
      this.active = false;
      this.releaseFlight();
      this.held.clear();
      this.target.connected(false);
      return;
    }
    const down = new Set<number>();
    pad.buttons.forEach((button, i) => {
      if (button.pressed || button.value > 0.5) down.add(i);
    });
    const axes = [0, 1, 2, 3].map((i) => shapeAxis(pad.axes[i] ?? 0));
    if (!this.active && (down.size || axes.some(Boolean))) {
      this.active = true;
      this.target.connected(true);
    }
    const mode = this.target.mode();
    if (mode !== this.lastMode) {
      this.lastMode = mode;
      this.stale = new Set(this.held);
      this.direction = null;
      this.releaseFlight();
    }
    for (const i of this.stale) if (!down.has(i)) this.stale.delete(i);
    const pressed = (i: number) => down.has(i) && !this.held.has(i) && !this.stale.has(i);
    const holding = (i: number) => down.has(i) && !this.stale.has(i);
    const analog = (i: number) => (this.stale.has(i) ? 0 : (pad.buttons[i]?.value ?? 0));
    const pair = (positive: number, negative: number) => analog(positive) - analog(negative);
    if (mode === 'flight') this.fly(axes, pressed, holding, pair, dt);
    else if (mode === 'menu') this.navigate(axes, pressed, holding, dt);
    else if (mode === 'map') {
      const [x, y] = axes;
      const zoom = pair(PAD.RT, PAD.LT);
      if (x || y || zoom) this.target.moveMap(x * dt, y * dt, zoom * dt);
      if (pressed(PAD.B) || pressed(PAD.VIEW) || pressed(PAD.MENU)) this.target.command('back');
    }
    this.held = down;
  }

  private fly(
    [x, y, lookX, lookY]: number[],
    pressed: (i: number) => boolean,
    holding: (i: number) => boolean,
    pair: (positive: number, negative: number) => number,
    dt: number,
  ) {
    const { controls } = this.target;
    // Write a neutral value once, then leave the keyboard and touch controls alone.
    if (x || y || this.steering) controls.setStick(x, this.target.inverted() ? -y : y);
    this.steering = !!(x || y);
    const rudder = pair(PAD.RB, PAD.LB);
    if (rudder || this.pedalling) controls.setRudder(rudder);
    this.pedalling = !!rudder;
    const lever = pair(PAD.RT, PAD.LT);
    if (lever || this.levering) controls.setLever(lever);
    this.levering = !!lever;
    const trim = pair(PAD.RIGHT, PAD.LEFT);
    if (trim || this.trimming) controls.setTrim(trim);
    this.trimming = !!trim;
    const brake = holding(PAD.A);
    if (brake !== this.braking) controls.setBrake(brake);
    this.braking = brake;
    if (pressed(PAD.B)) controls.stepFlaps(1);
    if (pressed(PAD.X)) controls.stepFlaps(-1);
    if (lookX || lookY) this.target.look(lookX * dt, lookY * dt);
    for (const [button, command] of [
      [PAD.Y, 'camera'],
      [PAD.R3, 'centre'],
      [PAD.UP, 'lights'],
      [PAD.DOWN, 'engine'],
      [PAD.VIEW, 'map'],
      [PAD.MENU, 'pause'],
    ] as const) {
      if (pressed(button)) this.target.command(command);
    }
  }

  private navigate(
    [x, y]: number[],
    pressed: (i: number) => boolean,
    holding: (i: number) => boolean,
    dt: number,
  ) {
    let direction: Direction | null = null;
    if (holding(PAD.UP) || y < -0.4) direction = 'up';
    else if (holding(PAD.DOWN) || y > 0.4) direction = 'down';
    else if (holding(PAD.LEFT) || x < -0.4) direction = 'left';
    else if (holding(PAD.RIGHT) || x > 0.4) direction = 'right';
    this.repeatIn -= dt;
    if (direction && (direction !== this.direction || this.repeatIn <= 0)) {
      this.repeatIn = direction === this.direction ? REPEAT_S : REPEAT_DELAY_S;
      this.target.moveFocus(direction);
    }
    this.direction = direction;
    if (pressed(PAD.A)) this.target.activate();
    else if (pressed(PAD.B) || pressed(PAD.MENU)) this.target.command('back');
  }

  private releaseFlight() {
    const { controls } = this.target;
    if (this.steering) controls.setStick(0, 0);
    if (this.pedalling) controls.setRudder(0);
    if (this.levering) controls.setLever(0);
    if (this.trimming) controls.setTrim(0);
    if (this.braking) controls.setBrake(false);
    this.steering = this.pedalling = this.levering = this.trimming = this.braking = false;
  }
}

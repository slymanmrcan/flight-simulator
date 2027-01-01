import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GamepadInput, PAD, shapeAxis, type PadTarget } from '@/controls/GamepadInput';

const makePad = () => ({
  connected: true,
  mapping: 'standard' as GamepadMappingType,
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
});

describe('GamepadInput', () => {
  let pad: ReturnType<typeof makePad>;
  let input: GamepadInput;
  let mode: ReturnType<PadTarget['mode']>;
  let inverted: boolean;
  const controls = {
    setStick: vi.fn(),
    setRudder: vi.fn(),
    setLever: vi.fn(),
    setTrim: vi.fn(),
    setBrake: vi.fn(),
    stepFlaps: vi.fn(),
  };
  const target = {
    controls,
    mode: () => mode,
    inverted: () => inverted,
    command: vi.fn(),
    look: vi.fn(),
    moveFocus: vi.fn(),
    activate: vi.fn(),
    moveMap: vi.fn(),
    connected: vi.fn(),
  };
  const press = (i: number, value = 1) => {
    pad.buttons[i].pressed = value > 0.1;
    pad.buttons[i].value = value;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    pad = makePad();
    mode = 'flight';
    inverted = false;
    input = new GamepadInput(target, () => [null, pad]);
    input.poll(0.016);
  });

  it('ignores stick drift and keeps full travel', () => {
    expect(Math.abs(shapeAxis(0.1))).toBe(0);
    expect(shapeAxis(1)).toBeCloseTo(1);
    expect(shapeAxis(-1)).toBeCloseTo(-1);
    expect(shapeAxis(0.5)).toBeLessThan(0.4);
  });

  it('leaves the other controls alone until the stick moves, then releases once', () => {
    pad.axes[0] = 0.08;
    input.poll(0.016);
    expect(controls.setStick).not.toHaveBeenCalled();
    pad.axes[1] = 1;
    input.poll(0.016);
    expect(controls.setStick.mock.lastCall![1]).toBeCloseTo(1);
    inverted = true;
    input.poll(0.016);
    expect(controls.setStick.mock.lastCall![1]).toBeCloseTo(-1);
    pad.axes[1] = 0;
    input.poll(0.016);
    input.poll(0.016);
    expect(controls.setStick).toHaveBeenCalledTimes(3);
    expect(Math.abs(controls.setStick.mock.lastCall![1])).toBe(0);
  });

  it('acts once per press and drives the throttle by trigger travel', () => {
    press(PAD.B);
    press(PAD.RT, 0.4);
    input.poll(0.016);
    input.poll(0.016);
    expect(controls.stepFlaps).toHaveBeenCalledTimes(1);
    expect(controls.setLever).toHaveBeenLastCalledWith(0.4);
  });

  it('does not carry a held button from the menu into the flight', () => {
    mode = 'menu';
    press(PAD.A);
    input.poll(0.016);
    expect(target.activate).toHaveBeenCalledTimes(1);
    mode = 'flight';
    input.poll(0.016);
    expect(controls.setBrake).not.toHaveBeenCalledWith(true);
    press(PAD.A, 0);
    input.poll(0.016);
    press(PAD.A);
    input.poll(0.016);
    expect(controls.setBrake).toHaveBeenLastCalledWith(true);
  });

  it('repeats menu steps while the direction is held', () => {
    mode = 'menu';
    press(PAD.DOWN);
    for (let i = 0; i < 20; i++) input.poll(0.05);
    expect(target.moveFocus.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(target.moveFocus.mock.calls.length).toBeLessThanOrEqual(7);
  });

  it('centres the controls and reports when the pad disconnects', () => {
    pad.axes[0] = 1;
    press(PAD.A);
    input.poll(0.016);
    pad.connected = false;
    input.poll(0.016);
    expect(controls.setStick).toHaveBeenLastCalledWith(0, 0);
    expect(controls.setBrake).toHaveBeenLastCalledWith(false);
    expect(target.connected).toHaveBeenLastCalledWith(false);
    input.poll(0.016);
    expect(target.connected).toHaveBeenCalledTimes(2);
  });
});

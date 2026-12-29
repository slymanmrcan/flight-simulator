import type { Weather } from '@/environment/Weather';
import type { FlightState } from '@/physics/FlightDynamics';
import { clamp } from '@/utils/math';
import { flightSounds, REFERENCE_RPM, SAMPLE_RATE } from './flightSounds';

type WeatherSound = Pick<Weather, 'wind' | 'turbulence' | 'rain'>;

export function createFlightMix(ctx: BaseAudioContext) {
  const samples = flightSounds();
  const output = ctx.createGain();
  output.gain.value = 0;
  output.connect(ctx.destination);
  const cabin = ctx.createBiquadFilter();
  cabin.type = 'lowpass';
  cabin.Q.value = -3;
  const rumbleCut = ctx.createBiquadFilter();
  rumbleCut.type = 'highpass';
  rumbleCut.frequency.value = 32;
  rumbleCut.Q.value = -3;
  cabin.connect(rumbleCut).connect(output);

  function buffer(data: Float32Array, stereo = false) {
    const b = ctx.createBuffer(stereo ? 2 : 1, data.length, SAMPLE_RATE);
    b.getChannelData(0).set(data);
    if (stereo) {
      const right = b.getChannelData(1);
      for (let i = 0; i < data.length; i++) right[i] = data[(i + 17933) % data.length];
    }
    return b;
  }
  function loop(sound: AudioBuffer, offset = 0, destination = cabin) {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.buffer = sound;
    source.loop = true;
    source.connect(gain).connect(destination);
    source.start(0, offset);
    return { level: gain.gain, rate: source.playbackRate };
  }
  const air = buffer(samples.air, true);
  const motor = loop(buffer(samples.motor));
  const prop = loop(buffer(samples.prop));
  const wind = loop(air);
  const ambient = loop(air, 1);
  const rain = loop(buffer(samples.rain, true));
  // Impacts on the glass are heard inside the cabin, after the exterior filter.
  const glass = loop(buffer(samples.glass), 0, rumbleCut);
  const tires = loop(buffer(samples.tires));
  const starter = buffer(samples.start);
  const contact = buffer(samples.contact);

  // The stall horn is in the cabin, so the windshield filter never muffles it.
  const horn = ctx.createOscillator();
  const warning = ctx.createGain();
  horn.type = 'triangle';
  horn.frequency.value = 940;
  warning.gain.value = 0;
  horn.connect(warning).connect(output);
  horn.start();

  const events = new Set<AudioBufferSourceNode>();
  function play(sound: AudioBuffer, level: number, time: number) {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    gain.gain.value = level;
    source.buffer = sound;
    source.connect(gain).connect(cabin);
    events.add(source);
    source.onended = () => {
      events.delete(source);
      gain.disconnect();
    };
    source.start(time);
  }

  let running: boolean | undefined;
  let grounded = false;
  let sink = 0;
  return {
    output,
    reset() {
      for (const event of events) event.stop();
      events.clear();
      running = undefined;
    },
    update(
      s: Readonly<FlightState>,
      cockpit: boolean,
      time = ctx.currentTime,
      weather?: WeatherSound,
    ) {
      const first = running === undefined;
      const starting = running === false && s.engineRunning;
      if (starting) play(starter, 0.6, time);
      if (!first && !grounded && s.onGround && !s.crashed) {
        play(contact, s.hardLanding ? 0.8 : 0.22 + 0.14 * clamp(sink, 0, 3), time);
      }
      running = s.engineRunning;
      grounded = s.onGround;
      sink = -s.verticalSpeed;

      // Smooth between simulation frames, including 30 FPS power-saving mode.
      const rpm = clamp(s.rpm / 2700, 0, 1.35);
      const idle = clamp(1 - s.rpm / 1450, 0, 1);
      const flutter = idle * (0.025 * Math.sin(9 * time) + 0.012 * Math.sin(17 * time));
      const shaft = clamp((s.rpm / REFERENCE_RPM) * (1 + flutter), 0.06, 2);
      const load = clamp(s.throttle, 0, 1);
      const speed = clamp(s.tas / 70, 0, 1.6);
      const ground = s.onGround ? Math.hypot(s.velocity.x, s.velocity.z) : 0;
      const road = s.groundSurface === 'asphalt' ? 0.15 : 0.3;
      const spin = Math.min(1, s.rpm / 550);
      const outside = cockpit ? 0.66 : 1;
      const response = first ? 0.003 : 0.045;
      cabin.frequency.setTargetAtTime(cockpit ? 1150 : 8500, time, first ? response : 0.08);
      motor.rate.setTargetAtTime(shaft, time, response);
      prop.rate.setTargetAtTime(shaft, time, response);
      motor.level.setTargetAtTime(
        running ? outside * spin * (0.3 + 0.1 * rpm + 0.18 * load) : 0,
        time,
        starting ? 0.19 : response,
      );
      prop.level.setTargetAtTime(outside * spin * (0.095 + 0.21 * rpm), time, response);
      wind.rate.setTargetAtTime(0.82 + speed * 0.52, time, response);
      wind.level.setTargetAtTime(outside * 0.24 * speed ** 1.6, time, response);
      // TAS already accounts for the mean wind aloft. Near the surface we
      // also hear wind over the ground. In gusts this layer becomes a low buffet.
      const breeze = weather ? Math.min(1, Math.hypot(weather.wind.x, weather.wind.z) / 12) : 0;
      const gust = s.onGround ? 0 : (weather?.turbulence ?? 0);
      const groundNoise = (s.groundSurface === 'water' ? 0.1 : 0.042) + 0.2 * breeze;
      ambient.rate.setTargetAtTime((0.53 + 0.42 * breeze) * (1 - 0.58 * gust), time, response);
      ambient.level.setTargetAtTime(
        outside * groundNoise * clamp(1 - s.altitudeAGL / 140, 0, 1) + 0.35 * gust,
        time,
        response,
      );
      const wet = weather?.rain ?? 0;
      rain.level.setTargetAtTime(wet * outside * 0.25, time, response);
      glass.rate.setTargetAtTime(0.95 + 0.38 * speed, time, response);
      glass.level.setTargetAtTime(wet * (cockpit ? 0.31 + 0.12 * speed : 0.04), time, response);
      tires.rate.setTargetAtTime(clamp(ground / 16, 0.23, 2.4), time, response);
      tires.level.setTargetAtTime(
        (road + 0.095 * s.brakes) * Math.min(1, ground / 18),
        time,
        response,
      );
      warning.gain.setTargetAtTime(s.stalling && !s.onGround ? 0.15 : 0, time, 0.014);
    },
  };
}

/** One context for the entire flight session. Unlock only from a user gesture. */
export class FlightAudio {
  context?: AudioContext;
  private mix?: ReturnType<typeof createFlightMix>;
  private paused = true;
  private suspendTimer = 0;
  private volume = 65;
  private previous = 65;

  get level() {
    return this.volume;
  }

  toggle() {
    this.setVolume(this.volume ? 0 : this.previous);
  }

  setVolume(percent: number) {
    // Discard old one-shots and transitions if the flight continued on mute.
    if (!this.volume && percent > 0) this.reset();
    this.volume = clamp(percent, 0, 100);
    if (this.volume) this.previous = this.volume;
    this.sync();
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.sync();
  }

  unlock() {
    if (this.context?.state === 'running') return;
    if (!this.context && this.volume && typeof AudioContext !== 'undefined') {
      try {
        this.context = new AudioContext();
        this.mix = createFlightMix(this.context);
      } catch {
        // Graphics and controls must still work when audio output is unavailable.
        void this.context?.close().catch(() => {});
        this.context = undefined;
        return;
      }
    }
    this.sync();
  }

  private sync() {
    const ctx = this.context;
    if (!ctx || !this.mix) return;
    window.clearTimeout(this.suspendTimer);
    const gain = this.mix.output.gain;
    if (this.paused || !this.volume) {
      gain.setTargetAtTime(0, ctx.currentTime, 0.006);
      this.suspendTimer = window.setTimeout(() => {
        void ctx.suspend().catch(() => {});
      }, 42);
    } else {
      void ctx.resume().catch(() => {});
      gain.setTargetAtTime(this.volume / 100, ctx.currentTime, 0.025);
    }
  }

  reset() {
    this.mix?.reset();
  }

  update(state: Readonly<FlightState>, cockpit: boolean, weather?: WeatherSound) {
    if (!this.paused && this.volume && this.context?.state === 'running') {
      this.mix?.update(state, cockpit, this.context.currentTime, weather);
    }
  }
}

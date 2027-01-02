import { JSBSimSdk, type JSBSimLogOptions } from '@0x62/jsbsim-wasm';
import createJSBSimModule from '@0x62/jsbsim-wasm/wasm/module';

// The package's own URL helper also emits an unused second copy of the module above.
const wasmBinaryUrl = new URL(
  '../../../node_modules/@0x62/jsbsim-wasm/dist/wasm/jsbsim_wasm.wasm',
  import.meta.url,
);

export interface CreateJsbsimOptions {
  /** Forward JSBSim stdout/stderr to console; defaults to `false` to keep 120 Hz runs quiet. */
  consoleLog?: boolean;
  log?: JSBSimLogOptions;
}

/**
 * Instantiates a configured JSBSim WASM executive (`FGFDMExec`) with standard
 * `/runtime/{aircraft,engine,systems,output}` virtual filesystem paths.
 *
 * Passes `moduleFactory` and `wasmBinaryUrl` explicitly so both Node (Vitest)
 * and Vite static browser bundles resolve the `.wasm` artifact without dynamic
 * import path breakage.
 */
export async function createJsbsimSdk(options: CreateJsbsimOptions = {}): Promise<JSBSimSdk> {
  const sdk = await JSBSimSdk.create({
    moduleFactory: createJSBSimModule,
    wasmUrl: wasmBinaryUrl,
    log: {
      console: options.consoleLog ?? false,
      stripAnsi: true,
      ...options.log,
    },
  });

  sdk.configurePaths({
    rootDir: '/runtime',
    aircraftPath: 'aircraft',
    enginePath: 'engine',
    systemsPath: 'systems',
    outputPath: 'output',
  });

  return sdk;
}

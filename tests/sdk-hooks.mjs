import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SHIM_URL = pathToFileURL(
  path.resolve(import.meta.dirname, '../src/preview/sdkShim.ts')
).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@sidelineos/plugin-sdk') {
    return { url: SHIM_URL, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

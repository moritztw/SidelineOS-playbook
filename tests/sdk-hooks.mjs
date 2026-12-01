import fs from 'node:fs/promises';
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

export async function load(url, context, nextLoad) {
  if (url.endsWith('.sql')) {
    const content = await fs.readFile(new URL(url), 'utf8');
    return {
      format: 'module',
      source: `export default ${JSON.stringify(content)};`,
      shortCircuit: true,
    };
  }
  return nextLoad(url, context);
}

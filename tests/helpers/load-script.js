import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadScript(relativePath, context = {}) {
  const absolutePath = path.resolve(__dirname, '..', '..', relativePath);
  const code = fs.readFileSync(absolutePath, 'utf8');

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    URL,
    fetch: async () => ({ ok: true, json: async () => ({}), text: async () => '' }),
    ...context
  };

  sandbox.globalThis = sandbox;
  const vmContext = vm.createContext(sandbox);
  vm.runInContext(code, vmContext, { filename: absolutePath });
  return vmContext;
}

export { loadScript };

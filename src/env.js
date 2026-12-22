import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function graveshiftHome() {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
}

export function loadDotEnv({ cwd = process.cwd(), fileName = '.env', env = process.env } = {}) {
  const filePath = path.resolve(cwd, fileName);
  if (!fs.existsSync(filePath)) {
    return { loaded: false, path: filePath, keys: [] };
  }

  let raw = '';
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch {
    return { loaded: false, path: filePath, keys: [] };
  }

  const loadedKeys = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const withoutExport = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eqIdx = withoutExport.indexOf('=');
    if (eqIdx <= 0) continue;

    const key = withoutExport.slice(0, eqIdx).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (Object.prototype.hasOwnProperty.call(env, key) && env[key] !== undefined && env[key] !== '') {
      continue;
    }

    let val = withoutExport.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
    loadedKeys.push(key);
  }

  return { loaded: true, path: filePath, keys: loadedKeys };
}

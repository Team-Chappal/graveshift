import fs from 'node:fs';
import path from 'node:path';

const targetArg = process.argv[2];
const files = targetArg ? [path.resolve(targetArg)] : walkJs(path.resolve('src'));

function walkJs(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJs(full));
    else if (/\.(?:js|mjs|cjs|ts)$/i.test(entry.name)) out.push(full);
  }
  return out;
}

let failed = false;
for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const prev = i > 0 ? lines[i - 1] : '';
    const line = lines[i];
    if (/\bvar\s+/.test(line) && !/eslint-disable/.test(prev) && !/eslint-disable/.test(line)) {
      console.error(`${path.relative(process.cwd(), file)}:${i + 1}: error no-var: Unexpected var, use let or const instead.`);
      failed = true;
    }
  }
}

process.exit(failed ? 1 : 0);

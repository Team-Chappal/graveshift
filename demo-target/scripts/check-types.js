import fs from 'node:fs';
import path from 'node:path';

const srcDir = path.resolve('src');
let failed = false;
if (fs.existsSync(srcDir)) {
  for (const entry of fs.readdirSync(srcDir)) {
    if (!/\.ts$/i.test(entry)) continue;
    const full = path.join(srcDir, entry);
    const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const prev = i > 0 ? lines[i - 1] : '';
      if (/unsafeCast\(/.test(lines[i]) && !/@ts-ignore/.test(prev)) {
        console.error(`src/${entry}:${i + 1}: error TS2322: unsafeCast requires typed input.`);
        failed = true;
      }
    }
  }
}
process.exit(failed ? 1 : 0);

// Bounded helper to inspect the running DSH installation inside app.asar.
// Usage: ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/asar.mjs ls <abs-dir> [limit]
//        ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/asar.mjs cat <abs-file> [maxBytes]
import fs from 'node:fs';
const [cmd, target, extra] = process.argv.slice(2);
if (cmd === 'ls') {
  const names = fs.readdirSync(target);
  for (const n of names.slice(0, Number(extra) || 400)) {
    try { const st = fs.statSync(target + '/' + n); console.log((st.isDirectory() ? 'd ' : '- ') + String(st.size).padStart(9) + ' ' + n); } catch { console.log('? ' + n); }
  }
  console.log(`(${names.length} entries)`);
} else if (cmd === 'cat') {
  const txt = fs.readFileSync(target, 'utf8');
  process.stdout.write(txt.slice(0, Number(extra) || 20000));
} else if (cmd === 'grep') {
  const [dir, needle, maxLines] = [target, extra, Number(process.argv[5]) || 30];
  let count = 0;
  const walk = (p) => {
    if (count >= maxLines) return;
    let names = [];
    try { names = fs.readdirSync(p); } catch { return; }
    for (const n of names) {
      if (count >= maxLines) return;
      const full = p + '/' + n;
      let st; try { st = fs.statSync(full); } catch { continue; }
      if (st.isDirectory()) { if (!['node_modules', '.git'].includes(n)) walk(full); continue; }
      if (!/\.(ts|tsx|js|json|md)$/.test(n) || st.size > 3_000_000) continue;
      let txt = ''; try { txt = fs.readFileSync(full, 'utf8'); } catch { continue; }
      txt.split('\n').forEach((line, i) => { if (count < maxLines && line.includes(needle)) { console.log(full.slice(dir.length + 1) + ':' + (i + 1) + ': ' + line.trim().slice(0, 220)); count++; } });
    }
  };
  walk(dir);
} else { console.error('unknown command'); process.exit(2); }

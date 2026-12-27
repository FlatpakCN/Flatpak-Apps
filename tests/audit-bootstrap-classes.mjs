import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync('node_modules/bootstrap/dist/css/bootstrap.css', 'utf8');
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (/\.(vue|js)$/.test(name) && !p.includes('assets')) out.push(p);
  }
  return out;
}
const tokens = new Set();
for (const file of walk('app')) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/(?:class|:class)="([^"]+)"/g)) {
    for (const tok of m[1].split(/\s+/)) {
      if (/^[a-z][a-z0-9-]*(?::[a-z0-9-]+)?$/.test(tok)) tokens.add(tok);
    }
  }
  for (const m of text.matchAll(/'([a-z][a-z0-9-]*\s+[a-z0-9 -]+)'/g)) {
    for (const tok of m[1].split(/\s+/)) {
      if (/^[a-z][a-z0-9-]*$/.test(tok)) tokens.add(tok);
    }
  }
}
const bsPrefixes = ['d-','flex-','align-items-','align-self-','align-content-','justify-content-','gap-','col-','row','g-','m-','mt-','mb-','ms-','me-','mx-','my-','p-','pt-','pb-','ps-','pe-','px-','py-','text-','fw-','fs-','badge','btn','card','form-','modal','spinner-','alert','progress','position-','fixed-','sticky-','navbar','w-','h-','rounded','border','bg-','opacity-','font-','visually-hidden','overflow-','float-','order-','list-','nav','dropdown','toast','pagination','close','ratio','vr','z-'];
function esc(tok) { return tok.replace(/[:.]/g, (c) => '\\' + c); }
const missing = [];
for (const tok of tokens) {
  if (!bsPrefixes.some((p) => tok === p || tok.startsWith(p))) continue;
  if (tok.startsWith('text-decoration') || tok.startsWith('border-radius') || tok.startsWith('font-monospace')) continue;
  const selector = '.' + esc(tok);
  if (css.includes(selector + ' ') || css.includes(selector + ',') || css.includes(selector + '{') || css.includes(selector + ':') || css.includes(selector + '>') || css.includes(selector + '.')) continue;
  missing.push(tok);
}
console.log('missing bootstrap-ish classes:', [...new Set(missing)].sort().join(', '));

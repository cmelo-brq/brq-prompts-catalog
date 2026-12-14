// Lê a contagem de usos de cada prompt no GoatCounter e grava data/uso.json.
// Roda no workflow diário "Atualizar uso" (ci/uso.yml). Uso local: GOATCOUNTER_CODE=meu-codigo node scripts/atualizar-uso.mjs
import { readFile, writeFile } from 'node:fs/promises';

const code = String(process.env.GOATCOUNTER_CODE || '').trim().toLowerCase();
if (!/^[a-z0-9-]+$/.test(code)) {
  console.log('GOATCOUNTER_CODE não configurado: nada a fazer.');
  process.exit(0);
}

const catalog = JSON.parse(await readFile(new URL('../data/prompts.json', import.meta.url), 'utf8'));
const ids = catalog.prompts.map((p) => p.id);
const usos = {};
let ok = 0;
let falhas = 0;

async function countFor(id) {
  const url = `https://${code}.goatcounter.com/counter/${encodeURIComponent(`uso/${id}`)}.json`;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (res.status === 404) return 0; // caminho ainda sem nenhum uso
    if (res.ok) {
      const j = await res.json();
      return parseInt(String(j.count ?? '0').replace(/\D/g, ''), 10) || 0;
    }
    if (res.status === 429 || res.status >= 500) { await new Promise((r) => setTimeout(r, 1500 * tentativa)); continue; }
    throw new Error(`HTTP ${res.status} em ${url}`);
  }
  throw new Error(`Sem resposta para ${id}`);
}

for (const id of ids) {
  try {
    const n = await countFor(id);
    if (n > 0) usos[id] = n;
    ok++;
  } catch (e) {
    falhas++;
    console.warn(`! ${id}: ${e.message}`);
  }
  await new Promise((r) => setTimeout(r, 300)); // respeita o limite de requisições
}

if (ok === 0) {
  console.error('Nenhuma contagem lida. Confira o código do GoatCounter e se "Allow adding visitor counts on your website" está ligado.');
  process.exit(1);
}

const file = new URL('../data/uso.json', import.meta.url);
const total = Object.values(usos).reduce((a, b) => a + b, 0);
const out = { fonte: 'goatcounter', updatedAt: new Date().toISOString(), total, usos };
await writeFile(file, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
console.log(`✓ uso.json atualizado: ${total} usos em ${Object.keys(usos).length} prompts (${falhas} falhas).`);

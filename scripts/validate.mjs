// Valida data/prompts.json. Roda no CI antes de publicar e localmente com `npm run validate`.
import { readFile } from 'node:fs/promises';
import { access } from 'node:fs/promises';
import { validateCatalog, validateMarket } from '../assets/js/validate.js';

const file = new URL('../data/prompts.json', import.meta.url);
let data;
try {
  data = JSON.parse(await readFile(file, 'utf8'));
} catch (e) {
  console.error(`✗ data/prompts.json não é um JSON válido: ${e.message}`);
  process.exit(1);
}

const { errors, warnings } = validateCatalog(data);

const marketFile = new URL('../data/mercado.json', import.meta.url);
if (await access(marketFile).then(() => true, () => false)) {
  try {
    const m = validateMarket(JSON.parse(await readFile(marketFile, 'utf8')), data);
    errors.push(...m.errors);
    warnings.push(...m.warnings);
  } catch (e) {
    errors.push(`data/mercado.json não é um JSON válido: ${e.message}`);
  }
}
for (const w of warnings) console.warn(`! ${w}`);
for (const e of errors) console.error(`✗ ${e}`);
if (errors.length) {
  console.error(`\n${errors.length} erro(s). O site não será publicado até corrigir.`);
  process.exit(1);
}
console.log(`✓ Catálogo válido: versão ${data.version}, ${data.prompts.length} prompts em ${data.categories.length} categorias.`);

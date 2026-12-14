// Valida data/prompts.json. Roda no CI antes de publicar e localmente com `npm run validate`.
import { readFile } from 'node:fs/promises';
import { validateCatalog } from '../assets/js/validate.js';

const file = new URL('../data/prompts.json', import.meta.url);
let data;
try {
  data = JSON.parse(await readFile(file, 'utf8'));
} catch (e) {
  console.error(`✗ data/prompts.json não é um JSON válido: ${e.message}`);
  process.exit(1);
}

const { errors, warnings } = validateCatalog(data);
for (const w of warnings) console.warn(`! ${w}`);
for (const e of errors) console.error(`✗ ${e}`);
if (errors.length) {
  console.error(`\n${errors.length} erro(s). O site não será publicado até corrigir.`);
  process.exit(1);
}
console.log(`✓ Catálogo válido: versão ${data.version}, ${data.prompts.length} prompts em ${data.categories.length} categorias.`);

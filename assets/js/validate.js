// Validação do catálogo. Usada no navegador (antes de salvar) e no CI (scripts/validate.mjs).

export const ACCENTS = ['roxo', 'verde', 'laranja', 'azul', 'ink'];
export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const VAR_RE = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const PROMPT_KEYS = ['id', 'title', 'category', 'summary', 'tags', 'skill', 'prompt', 'variables', 'createdAt', 'updatedAt'];
const CATEGORY_KEYS = ['id', 'name', 'accent', 'description', 'separate', 'link'];
const ROOT_KEYS = ['$schema', 'version', 'updatedAt', 'categories', 'prompts'];

export function variablesIn(text) {
  const names = [];
  for (const m of String(text || '').matchAll(VAR_RE)) if (!names.includes(m[1])) names.push(m[1]);
  return names;
}

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

export function validateCatalog(data) {
  const errors = [];
  const warnings = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { errors: ['O arquivo não é um objeto JSON.'], warnings };

  for (const k of Object.keys(data)) if (!ROOT_KEYS.includes(k)) errors.push(`Campo desconhecido na raiz: "${k}".`);
  if (!Number.isInteger(data.version) || data.version < 1) errors.push('"version" deve ser um inteiro ≥ 1.');
  if (!DATE.test(data.updatedAt || '')) errors.push('"updatedAt" deve ser uma data AAAA-MM-DD.');
  if (!Array.isArray(data.categories) || data.categories.length === 0) errors.push('"categories" deve ser uma lista com pelo menos uma categoria.');
  if (!Array.isArray(data.prompts)) errors.push('"prompts" deve ser uma lista.');
  if (errors.length) return { errors, warnings };

  const catIds = new Set();
  data.categories.forEach((c, i) => {
    const where = `Categoria #${i + 1}${c && c.id ? ` (${c.id})` : ''}`;
    if (!c || typeof c !== 'object') { errors.push(`${where}: não é um objeto.`); return; }
    for (const k of Object.keys(c)) if (!CATEGORY_KEYS.includes(k)) errors.push(`${where}: campo desconhecido "${k}".`);
    if (!SLUG.test(c.id || '')) errors.push(`${where}: "id" deve ser minúsculo, com hífens (ex.: dados-ia).`);
    else if (catIds.has(c.id)) errors.push(`${where}: id repetido.`);
    else catIds.add(c.id);
    if (!isStr(c.name)) errors.push(`${where}: "name" é obrigatório.`);
    if (!ACCENTS.includes(c.accent)) errors.push(`${where}: "accent" deve ser um de ${ACCENTS.join(', ')}.`);
    if (c.separate !== undefined && typeof c.separate !== 'boolean') errors.push(`${where}: "separate" deve ser true ou false.`);
    if (c.link !== undefined && (!c.link || !isStr(c.link.label) || !/^https:\/\//.test(c.link.url || ''))) errors.push(`${where}: "link" precisa de "label" e de uma "url" https.`);
  });

  const ids = new Set();
  const used = new Set();
  data.prompts.forEach((p, i) => {
    const where = `Prompt #${i + 1}${p && p.id ? ` (${p.id})` : ''}`;
    if (!p || typeof p !== 'object') { errors.push(`${where}: não é um objeto.`); return; }
    for (const k of Object.keys(p)) if (!PROMPT_KEYS.includes(k)) errors.push(`${where}: campo desconhecido "${k}".`);
    if (!SLUG.test(p.id || '')) errors.push(`${where}: "id" deve ser minúsculo, com hífens.`);
    else if (ids.has(p.id)) errors.push(`${where}: id repetido.`);
    else ids.add(p.id);
    for (const k of ['title', 'summary', 'prompt']) if (!isStr(p[k])) errors.push(`${where}: "${k}" é obrigatório.`);
    if (!catIds.has(p.category)) errors.push(`${where}: categoria "${p.category}" não existe.`);
    else used.add(p.category);
    if (p.tags !== undefined && (!Array.isArray(p.tags) || p.tags.some((t) => !isStr(t)))) errors.push(`${where}: "tags" deve ser uma lista de textos.`);
    if (p.skill !== undefined && !isStr(p.skill)) errors.push(`${where}: "skill" deve ser um texto.`);
    for (const k of ['createdAt', 'updatedAt']) if (!DATE.test(p[k] || '')) errors.push(`${where}: "${k}" deve ser uma data AAAA-MM-DD.`);
    if (p.variables !== undefined) {
      if (!p.variables || typeof p.variables !== 'object' || Array.isArray(p.variables)) {
        errors.push(`${where}: "variables" deve ser um objeto.`);
      } else {
        const inText = new Set(variablesIn(p.prompt));
        for (const [name, meta] of Object.entries(p.variables)) {
          if (!inText.has(name)) warnings.push(`${where}: a variável "${name}" está em "variables" mas não aparece no texto.`);
          if (!meta || typeof meta !== 'object' || Array.isArray(meta)) { errors.push(`${where}: variável "${name}" deve ser um objeto.`); continue; }
          for (const k of Object.keys(meta)) if (!['label', 'hint', 'multiline'].includes(k)) errors.push(`${where}: variável "${name}" tem campo desconhecido "${k}".`);
          if (meta.multiline !== undefined && typeof meta.multiline !== 'boolean') errors.push(`${where}: "multiline" de "${name}" deve ser true ou false.`);
        }
      }
    }
  });

  for (const id of catIds) if (!used.has(id)) warnings.push(`Categoria "${id}" não tem nenhum prompt.`);
  return { errors, warnings };
}

// data/mercado.json: estatísticas de uso de IA no mercado, ligadas aos prompts do catálogo.
export function validateMarket(market, catalog) {
  const errors = [];
  const warnings = [];
  if (!market || typeof market !== 'object') return { errors: ['mercado.json não é um objeto JSON.'], warnings };
  const fontes = new Set((market.fontes || []).map((f) => f.id));
  (market.fontes || []).forEach((f, i) => {
    if (!isStr(f.id) || !isStr(f.titulo) || !/^https:\/\//.test(f.url || '')) errors.push(`mercado.json: fonte #${i + 1} precisa de id, titulo e url https.`);
  });
  const ids = new Set(((catalog && catalog.prompts) || []).map((p) => p.id));
  (market.destaques || []).forEach((d, i) => {
    if (!isStr(d.valor) || !isStr(d.rotulo)) errors.push(`mercado.json: destaque #${i + 1} precisa de valor e rotulo.`);
    if (!fontes.has(d.fonte)) errors.push(`mercado.json: destaque #${i + 1} cita a fonte "${d.fonte}", que não existe.`);
  });
  (market.rankings || []).forEach((r, i) => {
    const where = `mercado.json: ranking ${r.id || `#${i + 1}`}`;
    if (!isStr(r.titulo) || !Array.isArray(r.itens)) { errors.push(`${where}: precisa de titulo e itens.`); return; }
    if (!fontes.has(r.fonte)) errors.push(`${where}: cita a fonte "${r.fonte}", que não existe.`);
    r.itens.forEach((it) => {
      if (!isStr(it.nome) || typeof it.valor !== 'number') errors.push(`${where}: cada item precisa de nome e valor numérico.`);
      for (const pid of it.prompts || []) if (!ids.has(pid)) warnings.push(`${where}: o prompt "${pid}" não existe no catálogo.`);
    });
  });
  return { errors, warnings };
}

// Catálogo de prompts BRQ — leitura pública, scorecard de uso e modo editor (grava no GitHub).
import { validateCatalog, variablesIn, VAR_RE, SLUG } from './validate.js';
import { GitHub, detectRepo } from './github.js';
import { Usage, scoreOf } from './usage.js';

const cfg = Object.assign({ branch: 'main', dataPath: 'data/prompts.json', marketPath: 'data/mercado.json' }, window.CATALOG_CONFIG || {});
const repo = detectRepo(cfg);
const usage = new Usage(cfg);
const TOKEN_KEY = 'brq-prompts-token';

const state = {
  data: null,
  sha: null,
  market: null,
  query: '',
  category: 'all',
  sort: 'catalogo',
  view: 'catalogo',
  showAllRank: false,
  values: {},
  gh: null,
  editor: null,
};

const $ = (id) => document.getElementById(id);
const el = {
  list: $('lista'), filters: $('filters'), count: $('count'), search: $('busca'), empty: $('empty'), emptyText: $('empty-text'),
  loading: $('loading'), toast: $('toast'), detail: $('detail'), login: $('login'), edit: $('edit'), editorBar: $('editor-bar'),
};

/* ------------------------------------------------------------------ utilitários */

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) node.append(c instanceof Node ? c : String(c));
  return node;
}

const normalize = (s) => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const pad = (n) => String(n).padStart(2, '0');
const today = () => new Date().toLocaleDateString('sv-SE');
const fmtNum = (n, d = 0) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtScore = (s) => fmtNum(s, 1);
function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}
function slugify(s) {
  return normalize(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

const ACCENTED = {
  descricao: 'descrição', repositorio: 'repositório', reuniao: 'reunião', negocio: 'negócio', tecnico: 'técnico',
  numero: 'número', analise: 'análise', conteudo: 'conteúdo', codigo: 'código', restricoes: 'restrições', acoes: 'ações',
  convencoes: 'convenções', padroes: 'padrões', estrategia: 'estratégia', situacao: 'situação', aplicacoes: 'aplicações',
  historico: 'histórico', cotacao: 'cotação', regiao: 'região', decisao: 'decisão', opcoes: 'opções', criterios: 'critérios',
  autenticacao: 'autenticação', titulo: 'título', modulos: 'módulos', prioritarios: 'prioritários', periodo: 'período',
  destinatarios: 'destinatários', anotacoes: 'anotações', saida: 'saída', publico: 'público', inventario: 'inventário',
  execucao: 'execução', transcricao: 'transcrição', usuario: 'usuário', url: 'URL', sql: 'SQL', ddl: 'DDL', api: 'API',
  md: 'MD', po: 'PO', okr: 'OKR', okrs: 'OKRs', rfp: 'RFP', solucao: 'solução', iniciativa: 'iniciativa', funcao: 'função',
  proposito: 'propósito', area: 'área', papeis: 'papéis', organizacao: 'organização', avaliacao: 'avaliação', visao: 'visão',
  metodo: 'método', premissas: 'premissas', informacoes: 'informações', dominio: 'domínio', evidencias: 'evidências',
  duracao: 'duração', objecoes: 'objeções', produto: 'produto',
  vencimento: 'vencimento', servico: 'serviço', patrocinador: 'patrocinador', decisor: 'decisor', concorrente: 'concorrente',
  necessidades: 'necessidades', integracao: 'integração', implantacao: 'implantação', diff: 'diff', ticket: 'ticket',
};
function humanize(name) {
  const words = name.split('_').filter(Boolean).map((w) => ACCENTED[w.toLowerCase()] || w);
  const s = words.join(' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

let toastTimer;
function toast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('is-on'), 3000);
}

async function copyText(text, okMsg = 'Copiado') {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = h('textarea', { style: 'position:fixed;opacity:0;top:0;left:0' }, text);
    document.body.append(ta); ta.select();
    try { document.execCommand('copy'); } finally { ta.remove(); }
  }
  toast(okMsg);
}

/* ------------------------------------------------------------------ dados */

const cats = () => state.data.categories;
const catById = (id) => cats().find((c) => c.id === id) || { id, name: id, accent: 'ink' };
const isApart = (p) => !!catById(p.category).separate;
const promptById = (id) => state.data.prompts.find((p) => p.id === id);
const numbered = () => state.data.prompts.map((p, i) => ({ p, n: i + 1 }));

function varMeta(p, name) {
  const m = (p.variables && p.variables[name]) || {};
  return { label: m.label || humanize(name), hint: m.hint || '', multiline: !!m.multiline };
}

function filledText(p) {
  const vals = state.values[p.id] || {};
  return p.prompt.replace(VAR_RE, (all, name) => (vals[name] && vals[name].trim() ? vals[name] : all));
}

function pendingVars(p) {
  const vals = state.values[p.id] || {};
  return variablesIn(p.prompt).filter((n) => !(vals[n] || '').trim());
}

function matches(p, terms) {
  if (!terms.length) return true;
  const hay = normalize([p.title, p.summary, p.id, p.skill, catById(p.category).name, (p.tags || []).join(' '), p.prompt].join(' \n '));
  return terms.every((t) => hay.includes(t));
}

function maxUses() {
  return Math.max(0, ...state.data.prompts.map((p) => usage.count(p.id)));
}

function filtered() {
  const terms = normalize(state.query).split(/\s+/).filter(Boolean);
  const list = numbered().filter(({ p }) => !isApart(p) && (state.category === 'all' || p.category === state.category) && matches(p, terms));
  if (state.sort === 'uso') list.sort((a, b) => usage.count(b.p.id) - usage.count(a.p.id) || a.n - b.n);
  if (state.sort === 'az') list.sort((a, b) => a.p.title.localeCompare(b.p.title, 'pt-BR'));
  return list;
}

/* ------------------------------------------------------------------ render */

function catTag(cat, small = true) {
  const mod = cat.accent && cat.accent !== 'ink' ? ` brq-tag--${cat.accent}` : '';
  return h('span', { class: `brq-tag${small ? ' brq-tag--sm' : ''}${mod}` }, cat.name);
}

function renderHero() {
  const d = state.data;
  const usedCats = new Set(d.prompts.map((p) => p.category));
  $('m-prompts').textContent = d.prompts.length;
  $('m-cats').textContent = cats().filter((c) => !c.separate && usedCats.has(c.id)).length;
  $('m-version').textContent = `v${d.version}`;
  $('hero-version').textContent = `v${d.version} · ${fmtDate(d.updatedAt)}`;
}

function renderFilters() {
  const counts = {};
  let total = 0;
  for (const p of state.data.prompts) if (!isApart(p)) { counts[p.category] = (counts[p.category] || 0) + 1; total++; }
  const mk = (id, name, n, accent) => h('button', {
    type: 'button', class: `chip accent-${accent || 'ink'}`, 'aria-pressed': String(state.category === id),
    onclick: () => { state.category = id; renderFilters(); renderList(); },
  }, id === 'all' ? null : h('span', { class: 'chip__swatch', 'aria-hidden': 'true' }), name, h('span', { class: 'chip__n' }, n));
  el.filters.replaceChildren(
    mk('all', 'Todos', total, 'ink'),
    ...cats().filter((c) => !c.separate && counts[c.id]).map((c) => mk(c.id, c.name, counts[c.id], c.accent)),
  );
}

function card(p, n, max) {
  const vars = variablesIn(p.prompt);
  const uses = usage.count(p.id);
  const info = [vars.length ? `${vars.length} ${vars.length === 1 ? 'variável' : 'variáveis'}` : 'Sem variáveis', p.skill ? 'Skill' : null].filter(Boolean).join(' · ');
  const action = vars.length
    ? h('a', { class: 'brq-btn brq-btn--outline item__copy', href: `#/p/${p.id}`, 'aria-label': `Usar o prompt “${p.title}”: preencher as variáveis e copiar` }, 'Usar', h('span', { class: 'brq-btn__arrow', 'aria-hidden': 'true' }, '→'))
    : h('button', {
      type: 'button', class: 'brq-btn brq-btn--outline item__copy', 'aria-label': `Copiar o prompt “${p.title}”`,
      onclick: () => { copyText(p.prompt, 'Prompt copiado'); usage.track(p); refreshUsage(); },
    }, 'Copiar');
  return h('article', { class: 'item' },
    h('div', { class: 'item__meta' },
      h('span', { class: 'brq-mono brq-mono--sm item__num' }, pad(n)),
      catTag(catById(p.category))),
    h('h3', { class: 'item__title' }, h('a', { href: `#/p/${p.id}` }, p.title)),
    h('p', { class: 'item__summary' }, p.summary),
    h('div', { class: 'item__foot' },
      h('span', { class: 'item__info' }, info, uses ? h('span', { class: 'item__score' }, ` · Nota ${fmtScore(scoreOf(uses, max))}`) : null),
      action));
}

function renderList() {
  const items = filtered();
  const max = maxUses();
  el.list.replaceChildren(...items.map(({ p, n }) => card(p, n, max)));
  const total = state.data.prompts.filter((p) => !isApart(p)).length;
  el.count.textContent = items.length === total ? `${total} prompts` : `${items.length} de ${total} prompts`;
  el.empty.hidden = items.length > 0;
  if (!items.length) el.emptyText.textContent = state.query ? `Nenhum prompt encontrado para “${state.query}”.` : 'Nenhum prompt nesta categoria.';
}

function renderApart() {
  const max = maxUses();
  const groups = cats().filter((c) => c.separate && state.data.prompts.some((p) => p.category === c.id));
  $('apart').hidden = groups.length === 0;
  $('apart-groups').replaceChildren(...groups.map((c) => h('div', { class: 'apart__group' },
    h('div', { class: 'apart__group-head' },
      h('div', {}, catTag(c, false), c.description ? h('p', {}, c.description) : null),
      c.link ? h('a', { class: 'brq-btn brq-btn--on-ink', href: c.link.url, target: '_blank', rel: 'noopener' }, c.link.label, h('span', { class: 'brq-btn__arrow', 'aria-hidden': 'true' }, '↗')) : null),
    h('div', { class: 'grid' }, ...numbered().filter(({ p }) => p.category === c.id).map(({ p, n }) => card(p, n, max))))));
}

function render() {
  el.loading.hidden = true;
  if (state.category !== 'all' && !state.data.prompts.some((p) => p.category === state.category && !isApart(p))) state.category = 'all';
  renderHero();
  renderFilters();
  renderList();
  renderApart();
  renderEditorBar();
  if (state.view === 'scorecard') renderScorecard();
}

function refreshUsage() {
  renderList();
  renderApart();
  if (state.view === 'scorecard') renderScorecard();
}

/* ------------------------------------------------------------------ scorecard */

function track(pct, top) {
  return h('div', { class: `track${top ? ' track--top' : ''}`, 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.max(0, Math.min(100, pct))}%` } }));
}

function renderScorecard() {
  if (!state.data) return;
  const all = numbered().map(({ p, n }) => ({ p, n, uses: usage.count(p.id) }));
  const total = all.reduce((a, x) => a + x.uses, 0);
  const max = Math.max(0, ...all.map((x) => x.uses));
  const used = all.filter((x) => x.uses > 0).sort((a, b) => b.uses - a.uses || a.n - b.n);

  $('sc-mode').textContent = usage.mode === 'global'
    ? `Contagem de todas as pessoas que usam o catálogo, atualizada uma vez por dia${usage.updatedAt ? ` (última atualização em ${fmtDate(usage.updatedAt)})` : ''}, mais os seus usos desta visita.`
    : 'Contagem só deste navegador. Para somar o uso de todas as pessoas, ative a contagem global (seção "Scorecard" do README do repositório).';

  const byCat = {};
  for (const x of all) byCat[x.p.category] = (byCat[x.p.category] || 0) + x.uses;
  const catRows = cats().filter((c) => all.some((x) => x.p.category === c.id))
    .map((c) => ({ c, uses: byCat[c.id] || 0 })).sort((a, b) => b.uses - a.uses);
  const topCat = total ? catRows[0].c.name : '–';
  const topPrompt = used[0] ? used[0].p.title : '–';

  const kpi = (n, l, text) => h('div', { class: 'brq-metric' }, h('span', { class: `brq-metric__n${text ? ' brq-metric__n--text' : ''}` }, n), h('span', { class: 'brq-metric__l' }, l));
  $('sc-kpis').replaceChildren(
    kpi(fmtNum(total), 'Usos registrados'),
    kpi(`${used.length}/${all.length}`, 'Prompts já usados'),
    kpi(topCat, 'Categoria mais usada', true),
    kpi(topPrompt, 'Prompt mais usado', true),
  );

  const rows = state.showAllRank ? used : used.slice(0, 10);
  $('sc-rank').replaceChildren(...rows.map((x, i) => {
    const c = catById(x.p.category);
    return h('li', {},
      h('span', { class: 'rank__n' }, pad(i + 1)),
      h('span', { class: 'rank__title' },
        h('a', { href: `#/p/${x.p.id}` }, x.p.title),
        h('span', { class: `rank__cat accent-${c.accent || 'ink'}` }, h('i', { 'aria-hidden': 'true' }), c.name)),
      track((100 * x.uses) / max, i === 0),
      h('span', { class: 'rank__uses', title: 'Usos' }, fmtNum(x.uses)),
      h('span', { class: 'rank__score', title: 'Nota de 0 a 10' }, fmtScore(scoreOf(x.uses, max))));
  }));
  $('sc-rank-empty').hidden = used.length > 0;
  const more = $('sc-more');
  more.hidden = used.length <= 10;
  more.textContent = state.showAllRank ? 'Ver só os 10 primeiros' : `Ver todos (${used.length})`;

  const maxCat = Math.max(0, ...catRows.map((r) => r.uses));
  $('sc-cats').replaceChildren(...catRows.map((r) => h('div', { class: 'bar-row' },
    h('span', { class: `bar-row__name accent-${r.c.accent || 'ink'}` }, h('i', { 'aria-hidden': 'true' }), r.c.name),
    track(maxCat ? (100 * r.uses) / maxCat : 0, false),
    h('span', { class: 'bar-row__val' }, total ? `${fmtNum((100 * r.uses) / total)}%` : '0%'))));

  const unused = all.filter((x) => !x.uses);
  $('sc-unused-n').textContent = `${unused.length} de ${all.length}`;
  const shown = unused.slice(0, 24);
  const links = [];
  shown.forEach((x, i) => { if (i) links.push(', '); links.push(h('a', { href: `#/p/${x.p.id}` }, x.p.title)); });
  if (unused.length > shown.length) links.push(` e mais ${unused.length - shown.length}.`);
  $('sc-unused').replaceChildren(...(unused.length ? links : ['Todos os prompts já foram usados pelo menos uma vez.']));

  renderMarket();
}

function renderMarket() {
  const m = state.market;
  const section = document.querySelector('.market');
  if (!m) { section.hidden = true; return; }
  section.hidden = false;
  const fonte = Object.fromEntries((m.fontes || []).map((f) => [f.id, f]));
  const srcLabel = (id) => (fonte[id] ? `${fonte[id].curto || fonte[id].autor} · ${fonte[id].data}` : '');
  $('mk-date').textContent = m.updatedAt ? `Compilado em ${fmtDate(m.updatedAt)}` : '';
  $('mk-note').textContent = m.aviso || '';
  $('mk-highlights').replaceChildren(...(m.destaques || []).map((d) => h('div', { class: 'hl' },
    h('span', { class: 'hl__n' }, d.valor), h('p', { class: 'hl__l' }, d.rotulo), h('span', { class: 'hl__src' }, srcLabel(d.fonte)))));
  $('mk-rankings').replaceChildren(...(m.rankings || []).map((r) => {
    const maxV = Math.max(...r.itens.map((it) => it.valor));
    return h('section', { class: 'sc-block' },
      h('div', { class: 'sc-block__head' }, h('h3', { class: 'brq-h3' }, r.titulo), h('span', { class: 'brq-mono brq-mono--sm' }, r.unidade || '')),
      ...r.itens.map((it) => {
        const ps = (it.prompts || []).map(promptById).filter(Boolean);
        return h('div', { class: 'mk-item' },
          h('div', { class: 'mk-item__top' },
            h('span', { class: 'mk-item__name' }, it.nome, it.detalhe ? h('span', { class: 'mk-item__detail' }, it.detalhe) : null),
            h('span', { class: 'mk-item__val' }, `${fmtNum(it.valor, Number.isInteger(it.valor) ? 0 : 1)}%`)),
          track((100 * it.valor) / maxV, false),
          ps.length ? h('div', { class: 'mk-links' }, h('span', {}, 'No catálogo'), ...ps.map((p) => h('a', { href: `#/p/${p.id}` }, p.title))) : null);
      }),
      h('p', { class: 'mk-note' }, `${r.nota || ''} Fonte: ${srcLabel(r.fonte)}.`));
  }));
  $('mk-sources').replaceChildren(...(m.fontes || []).map((f) => h('li', {},
    h('a', { href: f.url, target: '_blank', rel: 'noopener' }, f.titulo), ` — ${f.autor}, ${f.data}.`)));
}

/* ------------------------------------------------------------------ detalhe */

let currentId = null;
let copyArmed = null;

function resetCopy() {
  copyArmed = null;
  $('d-copy').textContent = 'Copiar prompt';
}

function renderPreview(p) {
  const vals = state.values[p.id] || {};
  const parts = [];
  let last = 0;
  const names = variablesIn(p.prompt);
  for (const m of p.prompt.matchAll(VAR_RE)) {
    parts.push(p.prompt.slice(last, m.index));
    const v = (vals[m[1]] || '').trim();
    parts.push(v ? h('span', { class: 'var var--filled' }, vals[m[1]]) : h('span', { class: 'var var--empty' }, m[0]));
    last = m.index + m[0].length;
  }
  parts.push(p.prompt.slice(last));
  const pending = pendingVars(p).length;
  $('d-prompt').replaceChildren(...parts);
  $('d-pending').textContent = names.length ? (pending ? `${pending} de ${names.length} sem valor` : 'Tudo preenchido') : '';
  const text = encodeURIComponent(filledText(p));
  $('d-claude').href = `https://claude.ai/new?q=${text}`;
  $('d-chatgpt').href = `https://chatgpt.com/?q=${text}`;
  resetCopy();
}

function renderVarInputs(p) {
  const names = variablesIn(p.prompt);
  $('d-vars-section').hidden = names.length === 0;
  const vals = (state.values[p.id] ||= {});
  $('d-vars').replaceChildren(...names.map((name) => {
    const meta = varMeta(p, name);
    const id = `v-${name}`;
    const common = {
      id, name, placeholder: meta.hint || meta.label, spellcheck: 'true',
      oninput: (e) => { vals[name] = e.target.value; renderPreview(p); },
    };
    const input = meta.multiline ? h('textarea', { ...common, rows: '4' }) : h('input', { ...common, type: 'text' });
    input.value = vals[name] || '';
    return h('div', { class: `brq-field${meta.multiline ? ' brq-field--wide' : ''}` }, h('label', { for: id }, meta.label), input);
  }));
}

function renderDetailMeta(p) {
  const meta = [];
  if (p.skill) meta.push(['Skill', p.skill]);
  const uses = usage.count(p.id);
  if (uses) meta.push(['Uso', `${fmtNum(uses)} ${uses === 1 ? 'vez' : 'vezes'} · nota ${fmtScore(scoreOf(uses, maxUses()))}`]);
  meta.push(['Atualizado', fmtDate(p.updatedAt)]);
  $('d-meta').replaceChildren(...meta.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))));
}

function openDetail(p) {
  currentId = p.id;
  const cat = catById(p.category);
  const tagEl = $('d-cat');
  tagEl.className = `brq-tag brq-tag--sm${cat.accent && cat.accent !== 'ink' ? ` brq-tag--${cat.accent}` : ''}`;
  tagEl.textContent = cat.name;
  $('d-id').textContent = p.id;
  $('d-title').textContent = p.title;
  $('d-summary').textContent = p.summary;
  renderDetailMeta(p);
  $('d-tags').replaceChildren(...(p.tags || []).map((t) => h('span', { class: 'tagline' }, t)));
  renderVarInputs(p);
  renderPreview(p);
  const hist = $('d-history');
  if (state.gh || repo) { hist.hidden = false; hist.href = historyUrl(); } else hist.hidden = true;
  $('d-editor-actions').hidden = !state.editor;
  $('d-confirm').hidden = true;
  if (!el.detail.open) { el.detail.showModal(); document.body.classList.add('has-dialog'); }
  el.detail.scrollTop = 0;
}

function copyCurrent() {
  const p = promptById(currentId);
  if (!p) return;
  const pending = pendingVars(p);
  if (pending.length && copyArmed !== p.id) {
    copyArmed = p.id;
    const first = document.getElementById(`v-${pending[0]}`);
    if (first) { first.focus(); first.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    toast(pending.length === 1 ? 'Falta 1 variável. Clique de novo para copiar assim mesmo.' : `Faltam ${pending.length} variáveis. Clique de novo para copiar assim mesmo.`);
    $('d-copy').textContent = 'Copiar assim mesmo';
    return;
  }
  resetCopy();
  copyText(filledText(p), 'Prompt copiado');
  usage.track(p);
  renderDetailMeta(p);
  refreshUsage();
}

function historyUrl() {
  const r = state.gh || (repo && new GitHub({ ...repo, branch: cfg.branch, path: cfg.dataPath }));
  return r ? r.historyUrl : '#';
}

function clearHash() {
  const keep = state.view === 'scorecard' ? '#scorecard' : '';
  history.replaceState(null, '', location.pathname + location.search + keep);
}

function setView(view) {
  state.view = view;
  $('view-catalogo').hidden = view !== 'catalogo';
  $('view-scorecard').hidden = view !== 'scorecard';
  for (const [id, v] of [['tab-catalogo', 'catalogo'], ['tab-scorecard', 'scorecard']]) {
    if (view === v) $(id).setAttribute('aria-current', 'page'); else $(id).removeAttribute('aria-current');
  }
  if (view === 'scorecard') renderScorecard();
}

function route() {
  if (!state.data) return;
  const hash = location.hash;
  const m = hash.match(/^#\/p\/([a-z0-9-]+)$/);
  if (m) {
    const p = promptById(m[1]);
    if (p) openDetail(p);
    else { toast('Prompt não encontrado'); clearHash(); }
    return;
  }
  if (el.detail.open) el.detail.close();
  const next = hash === '#scorecard' ? 'scorecard' : 'catalogo';
  if (next !== state.view || next === 'scorecard') setView(next);
  if (hash === '#scorecard' || hash === '#catalogo') document.querySelector('.tabs').scrollIntoView({ block: 'start' });
}

/* ------------------------------------------------------------------ modo editor */

function storedToken() {
  try { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
function storeToken(token, remember) {
  try {
    sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY);
    if (token) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  } catch { /* armazenamento indisponível: o token vale só enquanto a página estiver aberta */ }
}

async function enterEditor(token, remember) {
  const gh = new GitHub({ ...repo, branch: cfg.branch, path: cfg.dataPath, token });
  const [user, info] = await Promise.all([gh.user(), gh.repoInfo()]);
  if (!info.permissions || !info.permissions.push) {
    const err = new Error(`A conta ${user.login} não tem permissão de escrita em ${repo.owner}/${repo.repo}.`);
    err.status = 403;
    throw err;
  }
  const { sha, text } = await gh.readCatalog();
  state.data = JSON.parse(text);
  state.sha = sha;
  state.gh = gh;
  state.editor = { login: user.login };
  storeToken(token, remember);
  render();
  if (el.detail.open && currentId) { const p = promptById(currentId); if (p) openDetail(p); }
}

function logout() {
  state.gh = null; state.editor = null; state.sha = null;
  storeToken('');
  renderEditorBar();
  $('d-editor-actions').hidden = true;
  toast('Você saiu do modo editor');
}

function renderEditorBar() {
  el.editorBar.hidden = !state.editor;
  $('btn-login').textContent = state.editor ? 'Sair do modo editor' : 'Área do editor';
  if (state.editor) $('editor-who').textContent = `@${state.editor.login} · ${repo.owner}/${repo.repo}`;
}

function openLogin() {
  if (state.editor) { logout(); return; }
  $('l-error').hidden = true;
  $('l-repo').textContent = repo ? `${repo.owner}/${repo.repo}` : 'não identificado';
  if (!repo) {
    $('l-error').textContent = 'Não consegui identificar o repositório pelo endereço do site. Preencha owner e repo em assets/js/config.js.';
    $('l-error').hidden = false;
  }
  el.login.showModal();
  document.body.classList.add('has-dialog');
  $('l-token').focus();
}

async function saveCatalog(mutate, message) {
  const next = structuredClone(state.data);
  mutate(next);
  next.version = (Number.isInteger(next.version) ? next.version : 0) + 1;
  next.updatedAt = today();
  const { errors } = validateCatalog(next);
  if (errors.length) throw new Error(errors.join('\n'));
  const text = `${JSON.stringify(next, null, 2)}\n`;
  try {
    const r = await state.gh.writeCatalog(text, state.sha, message);
    state.sha = r.sha;
    state.data = next;
    render();
    setLastCommit({ sha: r.commit, date: new Date().toISOString(), url: r.commitUrl });
    toast(`Salvo · versão ${next.version} · ${r.commit.slice(0, 7)}`);
    return r;
  } catch (e) {
    if (e.status === 409 || (e.status === 422 && /sha/i.test(e.message))) {
      const fresh = await state.gh.readCatalog();
      state.data = JSON.parse(fresh.text);
      state.sha = fresh.sha;
      render();
      throw new Error('O catálogo mudou no GitHub depois que você abriu a página. Carreguei a versão mais nova: confira e salve de novo.');
    }
    if (e.status === 401) { logout(); throw new Error('Token inválido ou expirado. Entre de novo na Área do editor.'); }
    if (e.status === 403 || e.status === 404) throw new Error('O GitHub recusou a gravação. Confira se o token tem "Contents: Read and write" neste repositório.');
    throw e;
  }
}

/* ------------------------------------------------------------------ edição */

let editState = null; // { originalId, idTouched, vars: {name: {label, hint, multiline}} }

function fillCategorySelect(selected) {
  const sel = $('e-f-cat');
  sel.replaceChildren(
    ...cats().map((c) => h('option', { value: c.id }, c.name)),
    h('option', { value: '__new__' }, '+ Nova categoria…'),
  );
  sel.value = selected && cats().some((c) => c.id === selected) ? selected : cats()[0].id;
  toggleNewCat();
}

function toggleNewCat() {
  const isNew = $('e-f-cat').value === '__new__';
  $('e-newcat-name-f').hidden = !isNew;
  $('e-newcat-accent-f').hidden = !isNew;
}

function renderVarEditor() {
  const names = variablesIn($('e-f-prompt').value);
  $('e-var-count').textContent = names.length ? String(names.length) : 'nenhuma';
  $('e-vars').replaceChildren(...names.map((name) => {
    const meta = (editState.vars[name] ||= { label: '', hint: '', multiline: false });
    const label = h('input', { type: 'text', placeholder: humanize(name), 'aria-label': `Rótulo de ${name}`, oninput: (e) => { meta.label = e.target.value; } });
    label.value = meta.label;
    const hint = h('input', { type: 'text', placeholder: 'Dica ou exemplo (opcional)', 'aria-label': `Dica de ${name}`, oninput: (e) => { meta.hint = e.target.value; } });
    hint.value = meta.hint;
    const multi = h('input', { type: 'checkbox', onchange: (e) => { meta.multiline = e.target.checked; } });
    multi.checked = meta.multiline;
    return h('div', { class: 'var-row brq-field' },
      h('span', { class: 'var-row__name' }, `{{${name}}}`), label, hint,
      h('label', { class: 'check' }, multi, 'Texto longo'));
  }));
}

function openEdit(p, { duplicate = false } = {}) {
  const isNew = !p || duplicate;
  editState = { originalId: isNew ? null : p.id, idTouched: !isNew, vars: {} };
  if (p && p.variables) for (const [k, v] of Object.entries(p.variables)) editState.vars[k] = { label: v.label || '', hint: v.hint || '', multiline: !!v.multiline };
  const title = p ? (duplicate ? `${p.title} (cópia)` : p.title) : '';
  $('e-mode').textContent = isNew ? 'Novo prompt' : `Editando · ${p.id}`;
  $('e-title').textContent = isNew ? (duplicate ? 'Duplicar prompt' : 'Novo prompt') : 'Editar prompt';
  $('e-f-title').value = title;
  $('e-f-id').value = isNew ? (p ? uniqueId(`${p.id}-copia`) : '') : p.id;
  $('e-f-id').readOnly = !isNew;
  $('e-f-summary').value = p ? p.summary : '';
  $('e-f-tags').value = p && p.tags ? p.tags.join(', ') : '';
  $('e-f-skill').value = p && p.skill ? p.skill : '';
  $('e-f-prompt').value = p ? p.prompt : '';
  $('e-f-newcat').value = '';
  $('e-f-msg').value = '';
  fillCategorySelect(p ? p.category : (state.category !== 'all' ? state.category : null));
  updateMsgPlaceholder();
  renderVarEditor();
  $('e-error').hidden = true;
  el.edit.showModal();
  document.body.classList.add('has-dialog');
  el.edit.scrollTop = 0;
  $('e-f-title').focus();
}

function uniqueId(base) {
  let id = slugify(base) || 'prompt';
  let i = 2;
  const taken = new Set(state.data.prompts.map((x) => x.id));
  const root = id;
  while (taken.has(id)) id = `${root}-${i++}`;
  return id;
}

function updateMsgPlaceholder() {
  const t = $('e-f-title').value.trim() || 'sem título';
  $('e-f-msg').placeholder = editState && editState.originalId ? `Atualiza prompt: ${t}` : `Adiciona prompt: ${t}`;
}

async function submitEdit(ev) {
  ev.preventDefault();
  const errBox = $('e-error');
  errBox.hidden = true;
  const v = (id) => $(id).value.trim();
  const problems = [];
  const title = v('e-f-title');
  const id = v('e-f-id');
  const summary = v('e-f-summary');
  const promptText = $('e-f-prompt').value.replace(/\s+$/, '');
  if (!title) problems.push('Informe o título.');
  if (!SLUG.test(id)) problems.push('O identificador deve ter só letras minúsculas, números e hífens (ex.: ata-de-reuniao).');
  else if (id !== editState.originalId && promptById(id)) problems.push(`Já existe um prompt com o identificador "${id}".`);
  if (!summary) problems.push('Escreva o resumo.');
  if (!promptText.trim()) problems.push('O texto do prompt está vazio.');

  let category = $('e-f-cat').value;
  let newCat = null;
  if (category === '__new__') {
    const name = v('e-f-newcat');
    if (!name) problems.push('Dê um nome para a nova categoria.');
    else {
      category = slugify(name);
      if (cats().some((c) => c.id === category)) newCat = null;
      else newCat = { id: category, name, accent: $('e-f-accent').value };
    }
  }
  if (problems.length) { errBox.textContent = problems.join('\n'); errBox.hidden = false; return; }

  const names = variablesIn(promptText);
  const variables = {};
  for (const n of names) {
    const m = editState.vars[n];
    if (!m) continue;
    const o = {};
    if (m.label.trim()) o.label = m.label.trim();
    if (m.hint.trim()) o.hint = m.hint.trim();
    if (m.multiline) o.multiline = true;
    if (Object.keys(o).length) variables[n] = o;
  }
  const tags = [...new Set(v('e-f-tags').split(',').map((t) => t.trim()).filter(Boolean))];
  const old = editState.originalId ? promptById(editState.originalId) : null;
  const item = { id, title, category, summary };
  if (tags.length) item.tags = tags;
  if (v('e-f-skill')) item.skill = v('e-f-skill');
  item.prompt = promptText;
  if (Object.keys(variables).length) item.variables = variables;
  item.createdAt = old ? old.createdAt : today();
  item.updatedAt = today();

  const message = v('e-f-msg') || $('e-f-msg').placeholder;
  const btn = $('e-submit');
  btn.disabled = true; btn.textContent = 'Salvando…';
  try {
    await saveCatalog((d) => {
      if (newCat) d.categories.push(newCat);
      const idx = editState.originalId ? d.prompts.findIndex((x) => x.id === editState.originalId) : -1;
      if (idx >= 0) d.prompts[idx] = item;
      else {
        let at = -1;
        d.prompts.forEach((x, i) => { if (x.category === item.category) at = i; });
        if (at >= 0) d.prompts.splice(at + 1, 0, item); else d.prompts.push(item);
      }
    }, message);
    el.edit.close();
    if (location.hash === `#/p/${id}`) openDetail(promptById(id)); else location.hash = `#/p/${id}`;
  } catch (e) {
    errBox.textContent = e.message; errBox.hidden = false;
  } finally {
    btn.disabled = false; btn.textContent = 'Salvar no GitHub';
  }
}

async function deleteCurrent() {
  const p = promptById(currentId);
  if (!p) return;
  const btn = $('d-confirm-yes');
  btn.disabled = true;
  try {
    await saveCatalog((d) => { d.prompts = d.prompts.filter((x) => x.id !== p.id); }, `Remove prompt: ${p.title}`);
    el.detail.close();
  } catch (e) {
    toast(e.message.length > 90 ? 'Não foi possível excluir. Tente de novo.' : e.message);
  } finally {
    btn.disabled = false;
  }
}

/* ------------------------------------------------------------------ rodapé: última versão */

function setLastCommit(c) {
  const link = $('link-history');
  link.hidden = false;
  link.href = historyUrl();
  if (c) $('foot-note').textContent = `Leitura pública. Edição restrita ao mantenedor; cada alteração vira um commit no GitHub. Última alteração: ${fmtDate(c.date)} · ${c.sha.slice(0, 7)}.`;
}

async function loadLastCommit() {
  if (!repo) return;
  setLastCommit(null);
  try {
    const gh = state.gh || new GitHub({ ...repo, branch: cfg.branch, path: cfg.dataPath });
    setLastCommit(await gh.lastCommit());
  } catch { /* sem rede ou limite da API: mantém o texto padrão */ }
}

/* ------------------------------------------------------------------ eventos */

function wireDialogs() {
  for (const dlg of [el.detail, el.login, el.edit]) {
    dlg.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) { dlg.close(); return; }
      if (e.target === dlg) {
        const r = dlg.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!inside) dlg.close();
      }
    });
    dlg.addEventListener('close', () => {
      if (![el.detail, el.login, el.edit].some((d) => d.open)) document.body.classList.remove('has-dialog');
    });
  }
  el.detail.addEventListener('close', () => { currentId = null; resetCopy(); if (location.hash.startsWith('#/p/')) clearHash(); });
}

function wire() {
  wireDialogs();
  el.search.addEventListener('input', (e) => { state.query = e.target.value; renderList(); });
  $('btn-clear').addEventListener('click', () => { state.query = ''; state.category = 'all'; el.search.value = ''; render(); el.search.focus(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !document.querySelector('dialog[open]')) {
      e.preventDefault(); el.search.focus();
    }
  });
  window.addEventListener('hashchange', route);

  $('d-vars').addEventListener('submit', (e) => e.preventDefault());
  $('d-copy').addEventListener('click', copyCurrent);
  for (const id of ['d-claude', 'd-chatgpt']) $(id).addEventListener('click', () => { const p = promptById(currentId); if (p) { usage.track(p); renderDetailMeta(p); refreshUsage(); } });
  $('ordem').addEventListener('change', (e) => { state.sort = e.target.value; renderList(); });
  $('sc-more').addEventListener('click', () => { state.showAllRank = !state.showAllRank; renderScorecard(); });
  $('d-link').addEventListener('click', () => copyText(`${location.origin}${location.pathname}#/p/${currentId}`, 'Link copiado'));
  $('d-reset').addEventListener('click', () => { const p = promptById(currentId); if (!p) return; state.values[p.id] = {}; renderVarInputs(p); renderPreview(p); });
  $('d-edit').addEventListener('click', () => openEdit(promptById(currentId)));
  $('d-duplicate').addEventListener('click', () => openEdit(promptById(currentId), { duplicate: true }));
  $('d-delete').addEventListener('click', () => { $('d-confirm').hidden = false; $('d-confirm-no').focus(); });
  $('d-confirm-no').addEventListener('click', () => { $('d-confirm').hidden = true; });
  $('d-confirm-yes').addEventListener('click', deleteCurrent);

  $('btn-login').addEventListener('click', openLogin);
  $('btn-logout').addEventListener('click', logout);
  $('btn-new').addEventListener('click', () => openEdit(null));
  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!repo) return;
    const token = $('l-token').value.trim();
    if (!token) return;
    const btn = $('l-submit');
    btn.disabled = true; btn.textContent = 'Verificando…';
    $('l-error').hidden = true;
    try {
      await enterEditor(token, $('l-remember').checked);
      $('l-token').value = '';
      el.login.close();
      toast(`Modo editor ativo · @${state.editor.login}`);
    } catch (err) {
      $('l-error').textContent = err.status === 401 ? 'Token inválido ou expirado.' : err.message;
      $('l-error').hidden = false;
    } finally {
      btn.disabled = false; btn.textContent = 'Entrar';
    }
  });

  $('edit-form').addEventListener('submit', submitEdit);
  $('e-f-cat').addEventListener('change', toggleNewCat);
  $('e-f-prompt').addEventListener('input', renderVarEditor);
  $('e-f-title').addEventListener('input', () => {
    if (!editState.idTouched) $('e-f-id').value = uniqueId($('e-f-title').value);
    updateMsgPlaceholder();
  });
  $('e-f-id').addEventListener('input', () => { editState.idTouched = true; });
}

/* ------------------------------------------------------------------ início */

async function start() {
  wire();
  $('year').textContent = new Date().getFullYear();
  try {
    const res = await fetch(cfg.dataPath, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
  } catch (e) {
    el.loading.textContent = `Não foi possível carregar o catálogo (${e.message}).`;
    return;
  }
  render();
  route();
  const loadMarket = fetch(cfg.marketPath, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((m) => { state.market = m; })
    .catch(() => { state.market = null; });
  await Promise.all([usage.load(), loadMarket]);
  refreshUsage();
  const token = storedToken();
  if (token && repo) {
    try { await enterEditor(token, !!localStorage.getItem(TOKEN_KEY)); } catch { storeToken(''); }
  }
  loadLastCommit();
}

start();

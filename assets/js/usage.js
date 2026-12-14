// Contagem de uso dos prompts ("usos" = copiar o prompt ou abri-lo no Claude/ChatGPT).
//
// Dois modos:
// - global: o site envia cada uso para o GoatCounter (anônimo, sem cookies) e lê data/uso.json,
//   que um workflow diário do GitHub Actions atualiza e versiona no repositório.
// - local: sem GoatCounter configurado, conta só os usos feitos neste navegador.

const LOCAL_KEY = 'brq-prompts-usos';

function readLocal() {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}') || {}; } catch { return {}; }
}
function writeLocal(obj) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(obj)); } catch { /* armazenamento indisponível */ }
}

export class Usage {
  constructor(cfg = {}) {
    this.code = String(cfg.goatcounter || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    this.path = cfg.usagePath || 'data/uso.json';
    this.mode = 'local';
    this.updatedAt = null;
    this.base = {};
    this.session = {};
    this.local = readLocal();
    if (this.code) this.injectScript();
  }

  injectScript() {
    if (document.querySelector('script[data-goatcounter]')) return;
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://gc.zgo.at/count.js';
    s.dataset.goatcounter = `https://${this.code}.goatcounter.com/count`;
    document.head.append(s);
  }

  async load() {
    try {
      const res = await fetch(this.path, { cache: 'no-cache' });
      if (res.ok) {
        const j = await res.json();
        if (j && j.fonte === 'goatcounter' && j.usos && typeof j.usos === 'object') {
          this.mode = 'global';
          this.base = j.usos;
          this.updatedAt = j.updatedAt || null;
          return;
        }
      }
    } catch { /* sem arquivo de uso: fica no modo local */ }
    this.mode = 'local';
  }

  count(id) {
    if (this.mode === 'global') return (Number(this.base[id]) || 0) + (this.session[id] || 0);
    return Number(this.local[id]) || 0;
  }

  all(ids) {
    const out = {};
    for (const id of ids) out[id] = this.count(id);
    return out;
  }

  track(prompt) {
    const id = prompt.id;
    this.session[id] = (this.session[id] || 0) + 1;
    this.local[id] = (Number(this.local[id]) || 0) + 1;
    writeLocal(this.local);
    try {
      if (this.code && window.goatcounter && typeof window.goatcounter.count === 'function') {
        window.goatcounter.count({ path: `uso/${id}`, title: prompt.title, event: true });
      }
    } catch { /* contagem é opcional: nunca atrapalha o uso */ }
  }
}

// Nota de 0 a 10 em escala logarítmica: o mais usado tem 10; quem nunca foi usado tem 0.
export function scoreOf(n, max) {
  if (!max || !n) return 0;
  return Math.round((100 * Math.log1p(n)) / Math.log1p(max)) / 10;
}

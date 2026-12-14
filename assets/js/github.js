// Cliente mínimo da API do GitHub para ler e gravar data/prompts.json.

const API = 'https://api.github.com';

export function detectRepo(cfg = {}) {
  if (cfg.owner && cfg.repo) return { owner: cfg.owner, repo: cfg.repo };
  const m = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
  if (!m) return null;
  const first = location.pathname.split('/').filter(Boolean)[0];
  const repo = first && !first.includes('.') ? first : `${m[1]}.github.io`;
  return { owner: m[1], repo };
}

export function encodeUtf8Base64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function decodeUtf8Base64(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export class GitHubError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export class GitHub {
  constructor({ owner, repo, branch = 'main', path = 'data/prompts.json', token = '' }) {
    Object.assign(this, { owner, repo, branch, path, token });
  }

  get repoUrl() { return `https://github.com/${this.owner}/${this.repo}`; }
  get historyUrl() { return `${this.repoUrl}/commits/${this.branch}/${this.path}`; }

  async req(method, url, body) {
    const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (body) headers['Content-Type'] = 'application/json';
    let res;
    try {
      res = await fetch(API + url, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    } catch {
      throw new GitHubError('Não foi possível falar com o GitHub. Verifique a conexão.', 0);
    }
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new GitHubError(j.message || `Erro ${res.status} na API do GitHub.`, res.status);
    }
    return res.status === 204 ? null : res.json();
  }

  user() { return this.req('GET', '/user'); }
  repoInfo() { return this.req('GET', `/repos/${this.owner}/${this.repo}`); }

  async readCatalog() {
    const j = await this.req('GET', `/repos/${this.owner}/${this.repo}/contents/${this.path}?ref=${encodeURIComponent(this.branch)}`);
    return { sha: j.sha, text: decodeUtf8Base64(j.content) };
  }

  async writeCatalog(text, sha, message) {
    const j = await this.req('PUT', `/repos/${this.owner}/${this.repo}/contents/${this.path}`, {
      message, content: encodeUtf8Base64(text), sha, branch: this.branch,
    });
    return { sha: j.content.sha, commit: j.commit.sha, commitUrl: j.commit.html_url };
  }

  // Último commit que mexeu no catálogo (funciona sem token; limite de 60 chamadas/hora por IP).
  async lastCommit() {
    const list = await this.req('GET', `/repos/${this.owner}/${this.repo}/commits?path=${encodeURIComponent(this.path)}&sha=${encodeURIComponent(this.branch)}&per_page=1`);
    return list && list[0] ? { sha: list[0].sha, date: list[0].commit.committer.date, url: list[0].html_url, message: list[0].commit.message } : null;
  }
}

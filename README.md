# Catálogo de prompts BRQ

Site estático no GitHub Pages com os prompts que usamos na consultoria da BRQ: documentos, templates e artefatos (Kanban, roadmap, dashboards), apresentações, comercial, consultoria, engenharia, arquitetura e diagramas, squads e produtividade. Os prompts são agnósticos: funcionam no Claude, no ChatGPT, no Gemini ou no Copilot. Os que dependem de skills do Claude (como o [BRQ Software X-Ray](https://cmelo-brq.github.io/brq-software-xray/)) ficam numa seção à parte.

- **Scorecard:** conta quantas vezes cada prompt é usado (copiado ou aberto no Claude ou no ChatGPT), dá uma nota de 0 a 10 aos mais usados e mostra o que o mercado mais pede à IA.

- **Leitura pública:** qualquer pessoa com o link busca, filtra, preenche as variáveis e copia um prompt.
- **Edição só do mantenedor:** os prompts ficam em [`data/prompts.json`](data/prompts.json). Só quem tem permissão de escrita no repositório consegue salvar, e cada alteração vira um commit.
- **Versionado:** o histórico completo do catálogo é o histórico do arquivo no Git. O campo `version` do JSON sobe 1 a cada alteração.

Endereço: https://cmelo-brq.github.io/brq-prompts-catalog/

## Estrutura

```
index.html                 página do catálogo
data/prompts.json          os prompts (fonte da verdade)
data/prompts.schema.json   formato do JSON (autocompletar no VS Code)
data/mercado.json          estatísticas de mercado do scorecard, com fontes
data/uso.json              contagem de uso por prompt (atualizada todo dia pelo workflow)
assets/css/                tokens e componentes do BRQ Design System + estilos da página
assets/js/app.js           catálogo, painel do prompt e modo editor
assets/js/github.js        leitura e gravação do JSON pela API do GitHub
assets/js/validate.js      regras de validação (usadas no site e no CI)
assets/js/usage.js         contagem de uso e nota do scorecard
assets/js/config.js        owner/repo (vazio = descobre pelo endereço do site) e código do GoatCounter
assets/fonts/, assets/brand/   fontes e logo da BRQ
scripts/validate.mjs       validação rodada pelo GitHub Actions antes de publicar
scripts/atualizar-uso.mjs  lê a contagem no GoatCounter e grava data/uso.json
.github/workflows/pages.yml    valida e publica no GitHub Pages a cada push em main
.github/workflows/uso.yml      atualiza data/uso.json todo dia e republica o site
                           (os dois vêm em ci/; o primeiro passo abaixo move para .github/workflows)
```

## Publicar

Repositório: [cmelo-brq/brq-prompts-catalog](https://github.com/cmelo-brq/brq-prompts-catalog) · Site: https://cmelo-brq.github.io/brq-prompts-catalog/

A publicação é feita pelo GitHub Actions: o workflow **Validar e publicar** valida o JSON e publica o site a cada push em `main`. Para ligar (uma vez só), no PowerShell, dentro da pasta do repositório:

```powershell
# move os workflows para o lugar que o GitHub Actions lê (eles vêm na pasta ci/)
New-Item -ItemType Directory -Force .github\workflows | Out-Null
Move-Item ci\*.yml .github\workflows\ -Force
Remove-Item ci

git add -A
git commit -m "Liga a publicação pelo GitHub Actions"
git push
```

Depois, em *Settings → Pages → Build and deployment*, escolha **Source: GitHub Actions** (ou, com o GitHub CLI: `gh api -X POST "repos/{owner}/{repo}/pages" -f build_type=workflow`; se o Pages já existir, use `-X PUT`). Se o primeiro workflow falhar porque o Pages ainda não estava ligado, rode de novo em *Actions → Validar e publicar → Run workflow*.

> O repositório precisa ser público para usar o GitHub Pages no plano gratuito. Público aqui quer dizer **visível**, não aberto: veja a seção abaixo.

## Público, mas não aberto

O GitHub já garante o principal: num repositório pessoal, **só o dono e os colaboradores que ele convidar podem fazer push**. Qualquer pessoa pode ler e fazer fork, mas um fork não altera o seu repositório. Para fechar o resto:

1. **Não adicione colaboradores** (*Settings → Collaborators*).
2. **Proteja a branch `main`**: *Settings → Rules → Rulesets → New branch ruleset*, alvo `main`, marque **Restrict deletions** e **Block force pushes**. Não exija pull request, senão o salvamento pelo site deixa de funcionar.
3. **Desligue o que não usa**: *Settings → General → Features*, desmarque Issues, Wiki, Discussions e Projects.
4. **Limite interações** (opcional): *Settings → Moderation options → Interaction limits*.
5. **Licença**: o [`LICENSE`](LICENSE) diz "todos os direitos reservados". Sem licença aberta, ninguém tem direito de reutilizar o conteúdo.

## Editar os prompts

### Pelo site (modo editor)

1. Crie um [fine-grained token](https://github.com/settings/personal-access-tokens/new):
   - *Repository access*: **Only select repositories** → `brq-prompts-catalog`.
   - *Permissions → Repository permissions*: **Contents: Read and write**. Mais nada.
   - Validade curta (por exemplo, 90 dias).
2. No rodapé do site, clique em **Área do editor** e cole o token.
3. Aparecem os botões **+ Novo prompt**, **Editar**, **Duplicar** e **Excluir**. Cada salvamento grava `data/prompts.json` com um commit em `main`, e o workflow republica o site.

O site confere com a API do GitHub se a conta do token tem permissão de escrita no repositório; quem não tem não vê os botões. O token fica só no navegador (na aba, ou no navegador todo se marcar "Lembrar") e só é enviado para `api.github.com`.

Se o arquivo mudou no GitHub enquanto a página estava aberta, o site recusa sobrescrever, carrega a versão nova e pede para salvar de novo.

### Pelo VS Code

Edite `data/prompts.json` (o `$schema` do arquivo dá autocompletar e validação), suba o número de `version`, atualize `updatedAt`, rode `npm run validate` e faça commit e push. Se o JSON estiver inválido, o workflow falha e o site continua na versão anterior.

### Formato de um prompt

```json
{
  "id": "ata-reuniao",
  "title": "Ata de reunião a partir da transcrição",
  "category": "documentos",
  "summary": "Converte a transcrição do Teams em ata objetiva.",
  "tags": ["ata", "reunião"],
  "skill": "nome-da-skill (opcional)",
  "prompt": "Texto do prompt com {{variaveis}} para preencher.",
  "variables": {
    "transcricao": { "label": "Transcrição", "hint": "Cole a transcrição do Teams", "multiline": true }
  },
  "createdAt": "2026-12-14",
  "updatedAt": "2026-12-14"
}
```

- `id`: minúsculo com hífens. Vira o link do prompt (`#/p/ata-reuniao`); não mude depois de publicado.
- Variáveis: `{{nome_da_variavel}}` no texto. O site gera um campo para cada uma. `variables` é opcional e só serve para dar rótulo, dica ou campo de texto longo.
- Categorias ficam em `categories`, com `accent` em `roxo`, `verde`, `laranja`, `azul` ou `ink` (cores de tag do BRQ Design System). Com `"separate": true` a categoria vai para a seção à parte (usada pelo X-Ray e pelas skills do Claude), e `link` mostra um botão para o projeto.

## Scorecard e contagem de uso

Cada vez que alguém copia um prompt ou o abre no Claude ou no ChatGPT conta como um **uso**. A **nota** vai de 0 a 10 em escala logarítmica: o prompt mais usado tem 10 e um prompt nunca usado tem 0. A aba *Scorecard* mostra o ranking, o uso por categoria, os prompts nunca usados e as estatísticas de mercado.

Sem configuração, cada navegador vê só os próprios usos. Para somar o uso de todas as pessoas:

1. Crie uma conta gratuita no [GoatCounter](https://www.goatcounter.com/) (contagem anônima, sem cookies) e escolha um código, por exemplo `brq-prompts`. Confira no site as condições do plano gratuito para uso em empresa.
2. No GoatCounter, em *Settings*, ligue **Allow adding visitor counts on your website**.
3. Em `assets/js/config.js`, preencha `goatcounter: "brq-prompts"`.
4. No GitHub, em *Settings → Secrets and variables → Actions → Variables*, crie a variável `GOATCOUNTER_CODE` com o mesmo código.
5. Faça commit e push. O workflow **Atualizar uso** roda todo dia às 06:17 (Brasília), grava `data/uso.json` com um commit e republica o site. Para rodar na hora: *Actions → Atualizar uso → Run workflow*.

O histórico de uso fica versionado junto com o catálogo (`git log -- data/uso.json`).

### Estatísticas de mercado

Ficam em `data/mercado.json`, com as fontes (Anthropic Economic Index e o estudo "How People Use ChatGPT", da OpenAI com o NBER). A primeira versão foi montada sem busca na web: confira os números nas fontes antes de citar para clientes e atualize o arquivo quando sair um estudo novo. Cada item pode apontar para os prompts do catálogo que cobrem aquele uso.

## Versões e histórico

- Histórico do catálogo: *Histórico de versões* no rodapé do site, ou `git log -- data/prompts.json`.
- Comparar duas versões: `git diff <commit-antigo> <commit-novo> -- data/prompts.json`.
- Voltar uma versão: `git checkout <commit> -- data/prompts.json`, suba o `version`, commit e push.

## Rodar localmente

```powershell
npm run dev        # abre em http://localhost:8080
npm run validate   # valida o JSON
```

Para testar o modo editor localmente, preencha `owner` e `repo` em `assets/js/config.js` (no GitHub Pages isso não é necessário).

## Design

Segue o BRQ Design System: preto e off-white, Aspekta nos títulos, Inter no texto, Geist Mono em rótulos e botões, moldura editorial com hairlines e cores de acento só nas tags de categoria.

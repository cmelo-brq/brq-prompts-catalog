# Catálogo de prompts BRQ

Site estático no GitHub Pages com os prompts que usamos na BRQ: skills do Claude, documentos, apresentações, engenharia, arquitetura, squads e pré-venda.

- **Leitura pública:** qualquer pessoa com o link busca, filtra, preenche as variáveis e copia um prompt.
- **Edição só do mantenedor:** os prompts ficam em [`data/prompts.json`](data/prompts.json). Só quem tem permissão de escrita no repositório consegue salvar, e cada alteração vira um commit.
- **Versionado:** o histórico completo do catálogo é o histórico do arquivo no Git. O campo `version` do JSON sobe 1 a cada alteração.

Endereço depois de publicado: `https://<seu-usuario>.github.io/prompts-catalog/`

## Estrutura

```
index.html                 página do catálogo
data/prompts.json          os prompts (fonte da verdade)
data/prompts.schema.json   formato do JSON (autocompletar no VS Code)
assets/css/                tokens e componentes do BRQ Design System + estilos da página
assets/js/app.js           catálogo, painel do prompt e modo editor
assets/js/github.js        leitura e gravação do JSON pela API do GitHub
assets/js/validate.js      regras de validação (usadas no site e no CI)
assets/js/config.js        owner/repo (vazio = descobre pelo endereço do site)
assets/fonts/, assets/brand/   fontes e logo da BRQ
scripts/validate.mjs       validação rodada pelo GitHub Actions antes de publicar
.github/workflows/pages.yml    valida e publica no GitHub Pages a cada push em main
                           (vem em ci/pages.yml; o primeiro passo abaixo move para cá)
```

## Publicar pela primeira vez

No PowerShell, com o [GitHub CLI](https://cli.github.com/) (`gh auth login` feito):

```powershell
cd C:\Users\camilomelo\Workspace\github.com
Rename-Item promtps-catalog prompts-catalog
cd prompts-catalog

# move o workflow de publicação para o lugar que o GitHub Actions lê
New-Item -ItemType Directory -Force .github\workflows | Out-Null
Move-Item ci\pages.yml .github\workflows\pages.yml
Remove-Item ci

git init -b main
git add .
git commit -m "Catálogo de prompts BRQ: versão inicial"

gh repo create prompts-catalog --public --source . --remote origin --description "Catálogo de prompts BRQ"
gh api -X POST "repos/{owner}/{repo}/pages" -f build_type=workflow
git push -u origin main
```

O push dispara o workflow **Validar e publicar**. Em um ou dois minutos o site está no ar; o endereço aparece em *Settings → Pages* e na aba *Actions*.

Sem o GitHub CLI: crie o repositório público `prompts-catalog` no site do GitHub, faça o push e, em *Settings → Pages → Build and deployment*, escolha **Source: GitHub Actions**. Depois rode o workflow de novo em *Actions → Validar e publicar → Run workflow*.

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
   - *Repository access*: **Only select repositories** → `prompts-catalog`.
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
- Categorias ficam em `categories`, com `accent` em `roxo`, `verde`, `laranja`, `azul` ou `ink` (cores de tag do BRQ Design System).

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

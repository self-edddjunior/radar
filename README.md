# 📡 Radar de vagas

Timeline própria dos posts do LinkedIn que pedem currículo por e-mail, sem a aba de Vagas,
sem abrir link por link no Google e sem tocar na sua conta do LinkedIn.

**Zero dependências.** Node 22+ (`node:sqlite` e `fetch` embutidos). Não existe `npm install`.

```bash
node server.mjs          # http://127.0.0.1:7676
node tests/radar.test.mjs
```

---

## Como funciona

```
consultas booleanas → provedor de busca → só links de /posts/ → dedupe por url
                                                                      ↓
front (timeline)  ←  SQLite  ←  extrai e-mail + pontua relevância
```

O LinkedIn não tem API pública para buscar posts. As duas saídas são raspar a API interna
(Voyager, com o cookie `li_at`) ou buscar pelo índice público. **Aqui é sempre a segunda** —
raspar a interna funciona, mas põe a sua conta em risco de restrição, e não vale a pena.

### A pontuação

Cada post ganha nota por sinais de candidatura real e perde por ruído:

| Sinal | |
|---|---|
| e-mail visível no texto | +4 |
| "currículo" / "cv" / "resume" | +3 |
| "enviar" / "encaminhar" | +2 |
| "100% remoto" / "anywhere" | +2 |
| "remoto" / "home office" · "vaga" / "contratando" · "inbox" / "dm" | +1 cada |
| **"híbrido" / "presencial"** | **−3** |
| **"estágio" / "trainee"** | **−2** |
| **"comente EU QUERO…"** (caça-engajamento) | **−2** |
| **"parabéns" / "feliz em anunciar"** | **−2** |

A lista fica no fim de `lib/extrair.mjs`, é só editar. Nota ≥ 7 ganha selo verde.

---

## Escolher a fonte de busca

Em `config.json`, campo `provedor`:

| Provedor | Chave? | Observação |
|---|---|---|
| `arquivo` | não | **Padrão.** Lê `fixtures/exemplo.json`. Para testar sem rede nem cota |
| `serper` | sim | [serper.dev](https://serper.dev) — 2.500 buscas grátis. **O mais confiável** |
| `searxng` | não | Aponte `base` para uma instância **sua**. As públicas desligam o `format=json` |
| `googleCse` | sim | Google Custom Search — 100 buscas/dia grátis, 10 resultados por busca |

```bash
export SERPER_API_KEY="sua-chave"
# em config.json: "provedor": "serper"
node server.mjs
```

> A chave vem de variável de ambiente (`chaveEnv`). **Nunca coloque a chave dentro do
> `config.json`** — o arquivo é versionado.

### SearXNG é o caminho natural aqui

Você já tem home-server com Ansible, domínio e VPN. Subir um SearXNG lá e apontar
`"provedor": "searxng"` com `base` no endereço interno resolve isso para sempre: sem chave,
sem cota, sem terceiro no meio. Fica como um role novo, no padrão dos seus outros.

---

## As consultas

Em `config.json`, array `consultas`. Vêm quatro: vagas gerais com contato, times
contratando, por stack (java/node/ts/react/python) e em inglês para LATAM.

`janela` aceita `d` (24h), `w` (semana), `m` (mês) ou `""`. Vale para `serper` e `googleCse`.

Operadores booleanos funcionam aqui porque quem interpreta é o buscador, **não** a aba de
Publicações do LinkedIn — que é justamente onde eles quebram com mais de um `AND`.

---

## A interface

`http://127.0.0.1:7676`

- **Abas** com contador: Novos · Com e-mail · Todos · Vistos · Ocultos
- **Buscar agora** roda todas as consultas e traz só o que ainda não está no banco
- **Clique no e-mail** copia para a área de transferência
- **Já vi** / **Ocultar** tiram o post da fila sem perder o registro
- Campo de filtro por palavra, sobre o que já foi coletado

---

## Hospedar como site

O front funciona de dois jeitos, com **um arquivo só** (`public/index.html`):

| Modo | Dados | Lido/oculto | Quando |
|---|---|---|---|
| **servidor** | API + SQLite | no banco | `node server.mjs`, na sua máquina |
| **estático** | `posts.json` | `localStorage` | GitHub Pages, nginx, Cloudflare, arquivo local |

Ele detecta sozinho: tenta `/api/config` e, se não houver backend, cai no `posts.json`.

```bash
node build-site.mjs      # → site/ (index.html + posts.json + .nojekyll)
```

O `build-site.mjs` **lê o `site/posts.json` anterior antes de coletar**, então a história
não se perde entre execuções e o git mostra o diff de cada coleta. Se *todas* as consultas
falharem (chave vencida, cota estourada, rede fora), ele sai com erro em vez de publicar um
site vazio por cima de um que estava bom.

### GitHub Actions + Pages

`.github/workflows/coletar.yml` já está pronto: roda 8h, 12h e 16h (Brasília) em dias de
semana, commita o `site/posts.json` e publica no Pages.

1. **Settings → Secrets and variables → Actions** → `SERPER_API_KEY`
2. **Settings → Pages** → Source: **GitHub Actions**
3. Aba **Actions** → *coletar* → **Run workflow** para a primeira rodada

> ⚠️ **Pages em repositório privado de organização exige plano pago.** No plano gratuito,
> ou o repositório vira público — e aí suas consultas e o que você está procurando ficam
> visíveis — ou use uma das opções abaixo.

### As alternativas, por ordem de recomendação

| Onde | Custo | Repo privado | Observação |
|---|---|---|---|
| **Cloudflare Pages** | grátis | ✅ | Conecta no repo privado, build `node build-site.mjs`, diretório `site`. **A melhor opção se o Pages não liberar** |
| **Seu home-server** | grátis | ✅ | `site/` servido pelo nginx atrás da VPN. Mais privado de todos; depende da VPN voltar |
| **GitHub Pages** | Pro | ✅ | Workflow já pronto |
| GitHub Pages em repo público | grátis | ❌ | Expõe o que você procura. Não recomendo |

### Rodar o coletor sozinho na sua máquina

```cron
*/30 8-20 * * 1-5  cd ~/radar && curl -s -X POST localhost:7676/api/coletar >/dev/null
```

Ou um `systemd` timer, no mesmo padrão do `jardim-commit` do outro repositório.

---

## Avisos

- **O banco (`radar.db`) não vai para o git.** Ele tem o que você está procurando e o que
  descartou. Já está no `.gitignore`.
- **Não rode isso na máquina nem na rede da empresa.** O conteúdo é busca de emprego, o
  tráfego sai pela rede corporativa e as buscas em lote costumam acionar bloqueio de
  proxy — na construção deste projeto o DuckDuckGo já bloqueou essa rede. Rode em casa.
- O snippet do buscador corta textos longos. O card mostra o que o índice devolveu; o post
  completo é um clique em "Abrir no LinkedIn".

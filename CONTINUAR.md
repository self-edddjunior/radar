# Continuar daqui — 08/12/2026

Sessão interrompida no meio de um ajuste. **Leia antes de rodar qualquer coisa.**

O projeto irmão é `self-edddjunior/jardim` (jardim digital / vault do Obsidian) — tem
`HANDOFF.md` e `DIARIO.md` com todo o contexto do dono e de como ele trabalha.

## Estado

- Site no ar: **https://self-edddjunior.github.io/radar/** (repo público, Pages por workflow)
- Última coleta publicada: **118 posts, 5 com e-mail**
- 22 testes verdes: `node tests/radar.test.mjs`
- Workflow `coletar.yml` roda 8h/12h/16h (BRT), com SearXNG efêmero em container (sem chave de API)

## O que estava sendo feito quando parou

Pedido do dono: *"só 5 com e-mail? quero tipo 50"* + filtro pt-BR / en.

**Diagnóstico:** o snippet do buscador corta o texto e o e-mail quase sempre fica de fora.
A solução não é coletar mais posts — é **consultar o próprio e-mail** (`"vagas@"`, `"rh@"`,
`"gmail.com"`, `"enviar currículo para"`): aí o trecho devolvido contém o endereço.

### Já implementado e commitado (⚠️ NÃO testado ponta a ponta)

| | |
|---|---|
| `lib/coletar.mjs` | `planoDeBusca()` — grupos por idioma + paginação; aceita `"string"` ou `{q, idioma}` |
| `lib/provedores.mjs` | `searxng` aceita `idioma`, `pagina` e `engines` |
| `lib/banco.mjs` | coluna `idioma`, filtro por idioma em `listar()`/`contar()` |
| `config.json` | `grupos` (16 consultas pt-BR + 8 en), `engines`, `paginas: 2`, `intervaloMs: 3000` |
| `build-site.mjs` | corrigido (olhava `config.consultas`, que virou `grupos`); falha se nada vier |

### Falta fazer

1. **Rodar a coleta nova ponta a ponta** e medir quantos vêm com e-mail. Era exatamente
   isso que estava rodando quando a sessão foi interrompida.
2. **Atualizar `tests/radar.test.mjs`** — ainda usa `config.consultas`. Deve cobrir
   `planoDeBusca()` (grupos, paginação, string vs objeto) e o campo `idioma`.
3. **Filtro de idioma no front** (`public/index.html`): não foi feito. Precisa de um
   seletor Todos / PT / EN, passando `idioma` para `/api/posts` no modo servidor e
   filtrando em memória no modo estático.
4. **`server.mjs` e o front ainda leem `config.consultas.length`** para o rótulo — quebra
   com a config nova. Trocar por contagem dos `grupos`.

## A descoberta técnica que não pode se perder

Rodar **72 buscas em rajada suspende o Google**:

```
google cse: Suspended: too many requests
duckduckgo: CAPTCHA
```

Testados um a um, de uma rede comum:

| Motor | |
|---|---|
| `brave` | ✅ 20 resultados |
| `bing` | ✅ 10 |
| `yahoo` | ✅ 7 |
| `google` | ⚠️ ótimo, mas suspende em rajada |
| `duckduckgo` | ❌ CAPTCHA |
| startpage, qwant, mojeek, presearch, marginalia | ❌ |

Por isso `config.engines = "google,bing,brave,yahoo,duckduckgo"`: o SearXNG agrega e
deduplica, a carga se espalha e nenhum motor apanha sozinho. **Não aumente o número de
buscas sem aumentar o `intervaloMs` junto.**

## Como testar localmente

```bash
docker run -d --name sx -p 8899:8080 \
  -v "$PWD/.github/searxng/settings.yml:/etc/searxng/settings.yml:ro" searxng/searxng
sleep 20
SEARXNG_URL=http://127.0.0.1:8899 node build-site.mjs
node server.mjs      # http://127.0.0.1:7676
```

## Avisos

- O repositório é **público** por decisão explícita do dono (ele foi avisado do que isso
  expõe). `radar.db` segue no `.gitignore`.
- Não raspar a API interna do LinkedIn (Voyager / cookie `li_at`): põe a conta dele em
  risco de restrição. Sempre pelo índice público.
- A VPN da casa dele está quebrada (card do celular na política de acesso). Diagnóstico
  completo e comandos de reparo estão no `HANDOFF.md` do repo `jardim`.

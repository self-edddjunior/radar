// Fontes de busca. Todas devolvem o mesmo formato:
//   { titulo, url, texto }
//
// Nenhuma delas é o LinkedIn direto — isso é de propósito. Raspar a API interna
// (Voyager) com o cookie li_at funciona, mas põe a conta em risco de restrição.
// Buscar pelo índice público não toca na sua conta.

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'

async function json(url, opcoes = {}) {
  const resposta = await fetch(url, {
    ...opcoes,
    headers: { 'User-Agent': UA, ...(opcoes.headers || {}) },
    signal: AbortSignal.timeout(20000),
  })
  if (!resposta.ok) throw new Error(`${resposta.status} ${resposta.statusText}`)
  return resposta.json()
}

// ── serper.dev ───────────────────────────────────────────────
// Plano gratuito: 2.500 buscas. É o mais confiável.
// Janela: 'd' (24h), 'w' (semana), 'm' (mês) ou vazio.
async function serper({ consulta, janela, chave, limite = 100 }) {
  if (!chave) throw new Error('SERPER_API_KEY não definida')
  const corpo = { q: consulta, num: Math.min(limite, 100), gl: 'br', hl: 'pt-br' }
  if (janela) corpo.tbs = `qdr:${janela}`

  const dados = await json('https://google.serper.dev/search', {
    method: 'POST',
    headers: { 'X-API-KEY': chave, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  })
  return (dados.organic || []).map(r => ({
    titulo: r.title || '',
    url: r.link || '',
    texto: [r.snippet, r.snippetHighlighted?.join(' ')].filter(Boolean).join(' '),
    publicadoEm: r.date || null,
  }))
}

// ── SearXNG ──────────────────────────────────────────────────
// A instância precisa ter o formato json habilitado. As públicas quase sempre
// desligam isso; a sua, auto-hospedada, você liga em `search.formats`.
// Vários motores por consulta: o SearXNG junta e deduplica. Isso espalha a carga
// (um motor sozinho é suspenso por excesso de requisições) e rende mais por busca.
async function searxng({ consulta, base, idioma, engines, pagina = 1, limite = 50 }) {
  if (!base) throw new Error('SEARXNG_URL não definida')
  const u = new URL('/search', base)
  u.searchParams.set('q', consulta)
  u.searchParams.set('format', 'json')
  u.searchParams.set('language', idioma || 'pt-BR')
  if (engines) u.searchParams.set('engines', engines)
  if (pagina > 1) u.searchParams.set('pageno', String(pagina))

  const dados = await json(u.toString())
  return (dados.results || []).slice(0, limite).map(r => ({
    titulo: r.title || '',
    url: r.url || '',
    texto: r.content || '',
    publicadoEm: r.publishedDate || null,
  }))
}

// ── Google Custom Search JSON API ────────────────────────────
// 100 buscas por dia de graça. Exige key e o id do mecanismo (cx).
async function googleCse({ consulta, janela, chave, cx, limite = 10 }) {
  if (!chave || !cx) throw new Error('GOOGLE_API_KEY ou GOOGLE_CSE_ID não definidas')
  const u = new URL('https://www.googleapis.com/customsearch/v1')
  u.searchParams.set('key', chave)
  u.searchParams.set('cx', cx)
  u.searchParams.set('q', consulta)
  u.searchParams.set('num', String(Math.min(limite, 10)))
  if (janela) u.searchParams.set('dateRestrict', `${janela}1`)

  const dados = await json(u.toString())
  return (dados.items || []).map(r => ({
    titulo: r.title || '',
    url: r.link || '',
    texto: r.snippet || '',
    publicadoEm: null,
  }))
}

// ── arquivo local ────────────────────────────────────────────
// Para desenvolver e testar sem gastar cota nem depender de rede.
async function arquivo({ caminho }) {
  const { readFileSync } = await import('node:fs')
  return JSON.parse(readFileSync(caminho, 'utf8'))
}

export const provedores = { serper, searxng, googleCse, arquivo }

export function escolher(config) {
  const nome = config.provedor
  const fn = provedores[nome]
  if (!fn) throw new Error(`provedor desconhecido: ${nome} (use ${Object.keys(provedores).join(', ')})`)
  return ({ consulta, idioma, pagina }) => fn({
    consulta,
    idioma,
    pagina,
    janela: config.janela,
    chave: process.env[config.chaveEnv || ''] || config.chave,
    base: process.env.SEARXNG_URL || config.base,
    engines: config.engines,
    cx: process.env.GOOGLE_CSE_ID || config.cx,
    caminho: config.caminho,
    limite: config.limite,
  })
}

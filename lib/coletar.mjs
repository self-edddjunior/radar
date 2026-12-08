import { autorDaUrl, emails, limparTexto, normalizarUrl, pontuar } from './extrair.mjs'
import { salvar } from './banco.mjs'
import { escolher } from './provedores.mjs'

const ehPostDoLinkedin = url => /linkedin\.com\/posts\//i.test(url || '')

export function normalizar(bruto, consulta, idioma) {
  const url = normalizarUrl(bruto.url)
  const texto = limparTexto([bruto.titulo, bruto.texto].filter(Boolean).join(' — '))
  return {
    url,
    autor: autorDaUrl(url),
    titulo: limparTexto(bruto.titulo),
    texto,
    idioma: idioma || 'pt-BR',
    emails: JSON.stringify(emails(texto)),
    pontos: pontuar(texto),
    consulta,
    publicadoEm: bruto.publicadoEm || null,
  }
}

// Aceita "uma string" ou { q, idioma }. Grupos viram uma lista achatada.
export function planoDeBusca(config) {
  const paginas = Math.max(1, config.paginas || 1)
  const plano = []

  const adicionar = (entrada, idiomaPadrao) => {
    const consulta = typeof entrada === 'string' ? entrada : entrada.q
    const idioma = (typeof entrada === 'string' ? idiomaPadrao : entrada.idioma) || idiomaPadrao || 'pt-BR'
    for (let pagina = 1; pagina <= paginas; pagina++) plano.push({ consulta, idioma, pagina })
  }

  for (const grupo of config.grupos || []) {
    for (const entrada of grupo.consultas || []) adicionar(entrada, grupo.idioma)
  }
  for (const entrada of config.consultas || []) adicionar(entrada, config.idioma)

  return plano
}

export async function coletar(db, config, { aoAndar } = {}) {
  const buscar = escolher(config)
  const plano = planoDeBusca(config)
  const resultado = { novos: 0, revistos: 0, buscas: plano.length, erros: [] }

  // Página vazia costuma significar "acabou": não insiste nas seguintes da mesma consulta.
  const esgotadas = new Set()

  for (const passo of plano) {
    const chave = `${passo.idioma}|${passo.consulta}`
    if (esgotadas.has(chave)) continue

    try {
      const brutos = await buscar(passo)
      if (!brutos.length && passo.pagina > 1) esgotadas.add(chave)

      let novosAqui = 0
      for (const bruto of brutos) {
        if (!ehPostDoLinkedin(bruto.url)) continue
        const post = normalizar(bruto, passo.consulta, passo.idioma)
        if (!post.url) continue
        if (salvar(db, post)) { resultado.novos++; novosAqui++ }
        else resultado.revistos++
      }
      aoAndar?.({ ...passo, achados: brutos.length, novos: novosAqui })
    } catch (erro) {
      resultado.erros.push({ consulta: passo.consulta, pagina: passo.pagina, erro: String(erro.message || erro) })
    }
    await new Promise(r => setTimeout(r, config.intervaloMs ?? 1200))
  }

  return resultado
}

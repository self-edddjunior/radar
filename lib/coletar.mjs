import { autorDaUrl, emails, limparTexto, normalizarUrl, pontuar } from './extrair.mjs'
import { salvar } from './banco.mjs'
import { escolher } from './provedores.mjs'

const ehPostDoLinkedin = url => /linkedin\.com\/posts\//i.test(url || '')

export function normalizar(bruto, consulta) {
  const url = normalizarUrl(bruto.url)
  const texto = limparTexto([bruto.titulo, bruto.texto].filter(Boolean).join(' — '))
  return {
    url,
    autor: autorDaUrl(url),
    titulo: limparTexto(bruto.titulo),
    texto,
    emails: JSON.stringify(emails(texto)),
    pontos: pontuar(texto),
    consulta,
    publicadoEm: bruto.publicadoEm || null,
  }
}

export async function coletar(db, config, { aoAndar } = {}) {
  const buscar = escolher(config)
  const resultado = { novos: 0, revistos: 0, erros: [] }

  for (const consulta of config.consultas) {
    try {
      const brutos = await buscar(consulta, config.janela)
      for (const bruto of brutos) {
        if (!ehPostDoLinkedin(bruto.url)) continue
        const post = normalizar(bruto, consulta)
        if (!post.url) continue
        if (salvar(db, post)) resultado.novos++
        else resultado.revistos++
      }
      aoAndar?.({ consulta, achados: brutos.length })
    } catch (erro) {
      resultado.erros.push({ consulta, erro: String(erro.message || erro) })
    }
    // O índice público não gosta de rajada; e isto não é uma corrida.
    await new Promise(r => setTimeout(r, config.intervaloMs ?? 1200))
  }
  return resultado
}

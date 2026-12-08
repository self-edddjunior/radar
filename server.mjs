import { createServer } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { abrir, contar, listar, marcar } from './lib/banco.mjs'
import { coletar } from './lib/coletar.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const PORTA = Number(process.env.PORT || 7676)
const configPath = join(here, 'config.json')

const db = abrir(join(here, 'radar.db'))
const lerConfig = () => JSON.parse(readFileSync(configPath, 'utf8'))

const enviar = (res, status, corpo, tipo = 'application/json; charset=utf-8') => {
  const dados = tipo.startsWith('application/json') ? JSON.stringify(corpo) : corpo
  res.writeHead(status, { 'Content-Type': tipo, 'Cache-Control': 'no-store' })
  res.end(dados)
}

const corpoDe = req => new Promise((resolve, reject) => {
  let bruto = ''
  req.on('data', d => { bruto += d; if (bruto.length > 1e6) req.destroy() })
  req.on('end', () => { try { resolve(bruto ? JSON.parse(bruto) : {}) } catch (e) { reject(e) } })
  req.on('error', reject)
})

let coletando = false

const servidor = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORTA}`)
  const rota = url.pathname

  try {
    if (rota === '/' || rota === '/index.html') {
      return enviar(res, 200, readFileSync(join(here, 'public/index.html'), 'utf8'),
        'text/html; charset=utf-8')
    }

    if (rota === '/api/posts') {
      const posts = listar(db, {
        filtro: url.searchParams.get('filtro') || 'novos',
        busca: url.searchParams.get('busca') || '',
        limite: Math.min(Number(url.searchParams.get('limite')) || 50, 200),
        offset: Number(url.searchParams.get('offset')) || 0,
      })
      return enviar(res, 200, { posts, contagem: contar(db) })
    }

    if (rota === '/api/coletar' && req.method === 'POST') {
      if (coletando) return enviar(res, 409, { erro: 'já existe uma coleta em andamento' })
      coletando = true
      try {
        const resultado = await coletar(db, lerConfig())
        return enviar(res, 200, { ...resultado, contagem: contar(db) })
      } finally {
        coletando = false
      }
    }

    if (rota === '/api/marcar' && req.method === 'POST') {
      const { url: alvo, campo, valor } = await corpoDe(req)
      marcar(db, alvo, campo, valor)
      return enviar(res, 200, { ok: true, contagem: contar(db) })
    }

    if (rota === '/api/config') {
      if (req.method === 'PUT') {
        const nova = await corpoDe(req)
        const atual = lerConfig()
        writeFileSync(configPath, JSON.stringify({ ...atual, ...nova }, null, 2) + '\n')
        return enviar(res, 200, { ok: true })
      }
      const { chave, ...publico } = lerConfig()
      return enviar(res, 200, publico)
    }

    return enviar(res, 404, { erro: 'não encontrado' })
  } catch (erro) {
    return enviar(res, 500, { erro: String(erro.message || erro) })
  }
})

servidor.listen(PORTA, '127.0.0.1', () => {
  const { provedor, consultas } = lerConfig()
  console.log(`radar em http://127.0.0.1:${PORTA}`)
  console.log(`provedor: ${provedor} · ${consultas.length} consultas · ${contar(db).todos} posts no banco`)
})

// Gera site/ — a versão estática, sem backend.
//
//   node build-site.mjs
//
// Lê o site/posts.json anterior (se houver), coleta de novo, junta e grava.
// A história vive no próprio JSON versionado: o git mostra o diff a cada coleta,
// e não existe banco binário para carregar no CI.

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { abrir, listar } from './lib/banco.mjs'
import { coletar } from './lib/coletar.mjs'
import { salvar } from './lib/banco.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const site = join(here, 'site')
const saida = join(site, 'posts.json')

const MAX_POSTS = Number(process.env.RADAR_MAX_POSTS || 600)

const config = JSON.parse(readFileSync(join(here, 'config.json'), 'utf8'))
const db = abrir(':memory:')

// ── semeia com o que já foi coletado antes ───────────────────
let anteriores = 0
if (existsSync(saida)) {
  const antigo = JSON.parse(readFileSync(saida, 'utf8'))
  for (const p of antigo.posts || []) {
    salvar(db, {
      ...p,
      emails: JSON.stringify(p.emails || []),
      publicadoEm: p.publicado_em || null,
    })
    anteriores++
  }
}

// ── coleta ───────────────────────────────────────────────────
const resultado = await coletar(db, config, {
  aoAndar: ({ consulta, achados }) => console.log(`  ${achados} resultados · ${consulta.slice(0, 60)}…`),
})

for (const { consulta, erro } of resultado.erros) {
  console.error(`  ERRO em "${consulta.slice(0, 50)}…": ${erro}`)
}

// Falhar o build quando nenhuma consulta funcionou evita publicar um site vazio
// por cima de um que estava bom (chave expirada, cota estourada, rede fora).
if (resultado.erros.length === config.consultas.length) {
  console.error('\ntodas as consultas falharam — o site anterior fica como está')
  process.exit(1)
}

// ── grava ────────────────────────────────────────────────────
const posts = listar(db, { filtro: 'todos', limite: MAX_POSTS })

mkdirSync(site, { recursive: true })
writeFileSync(saida, JSON.stringify({
  geradoEm: new Date().toISOString(),
  total: posts.length,
  consultas: config.consultas.length,
  posts,
}, null, 1) + '\n')

copyFileSync(join(here, 'public/index.html'), join(site, 'index.html'))
writeFileSync(join(site, '.nojekyll'), '')

console.log(`\nsite/ gerado — ${posts.length} posts (${anteriores} vinham de antes, ${resultado.novos} novos)`)

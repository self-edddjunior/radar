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
let vazias = 0
const resultado = await coletar(db, config, {
  aoAndar: ({ consulta, idioma, pagina, achados, novos }) => {
    if (!achados) vazias++
    console.log(`  [${idioma} p${pagina}] ${String(achados).padStart(2)} achados, ${novos} novos · ${consulta.slice(0, 52)}…`)
  },
})

for (const { consulta, pagina, erro } of resultado.erros) {
  console.error(`  ERRO [p${pagina}] "${consulta.slice(0, 45)}…": ${erro}`)
}

// Publicar um site vazio por cima de um que estava bom é pior do que não publicar.
// Falha quando nada veio: buscador fora, bloqueio do motor, rede caída.
if (resultado.novos === 0 && resultado.revistos === 0) {
  console.error('\nnenhuma busca trouxe resultado — o site anterior fica como está')
  process.exit(1)
}
console.log(`\n${resultado.buscas} buscas · ${vazias} vazias · ${resultado.erros.length} com erro`)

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

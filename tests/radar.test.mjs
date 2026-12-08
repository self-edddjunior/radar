import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { autorDaUrl, emails, normalizarUrl, pontuar } from '../lib/extrair.mjs'
import { abrir, contar, listar, marcar } from '../lib/banco.mjs'
import { coletar, normalizar } from '../lib/coletar.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const tmp = mkdtempSync(join(tmpdir(), 'radar-'))

let passou = 0
const teste = async (nome, fn) => { await fn(); console.log('  ✓ ' + nome); passou++ }

console.log('extração')

await teste('acha e-mail no meio do texto', () => {
  assert.deepEqual(emails('manda pra vagas@empresa.com.br com assunto X'), ['vagas@empresa.com.br'])
})

await teste('tira pontuação grudada no fim', () => {
  assert.deepEqual(emails('envie para rh@acme.io.'), ['rh@acme.io'])
})

await teste('ignora e-mail de boilerplate', () => {
  assert.deepEqual(emails('contato: noreply@linkedin.com e vagas@real.com.br'), ['vagas@real.com.br'])
})

await teste('não inventa e-mail quando não há', () => {
  assert.deepEqual(emails('chama no inbox'), [])
})

await teste('tira o autor da url do post', () => {
  assert.equal(
    autorDaUrl('https://www.linkedin.com/posts/ana-ribeiro-tech-4a1b2c3d_vagas-activity-727193'),
    'Ana Ribeiro Tech',
  )
})

await teste('url sem autor não quebra', () => {
  assert.equal(autorDaUrl('https://exemplo.com/x'), '')
})

console.log('\nnormalização de url')

await teste('remove query, hash e barra final', () => {
  const a = normalizarUrl('https://www.linkedin.com/posts/abc_x-activity-1/?utm_source=share#c')
  assert.equal(a, 'https://www.linkedin.com/posts/abc_x-activity-1')
})

await teste('br.linkedin e www.linkedin viram a mesma url', () => {
  assert.equal(
    normalizarUrl('https://br.linkedin.com/posts/abc_x-activity-1/'),
    normalizarUrl('https://www.linkedin.com/posts/abc_x-activity-1'),
  )
})

console.log('\npontuação')

await teste('post com e-mail e currículo pontua alto', () => {
  assert.ok(pontuar('Vaga remota, envie currículo para vagas@x.com.br') >= 8)
})

await teste('híbrido e presencial derrubam a nota', () => {
  const remoto = pontuar('vaga remoto desenvolvedor cv')
  const hibrido = pontuar('vaga híbrido presencial desenvolvedor cv')
  assert.ok(hibrido < remoto, `${hibrido} deveria ser menor que ${remoto}`)
})

await teste('caça-engajamento e autocongratulação perdem ponto', () => {
  assert.ok(pontuar('comente EU QUERO que mando o link') < pontuar('vaga remoto'))
  assert.ok(pontuar('Parabéns ao time, feliz em anunciar') < 0)
})

console.log('\ncoleta ponta a ponta (provedor de arquivo)')

const db = abrir(join(tmp, 'teste.db'))
const config = {
  provedor: 'arquivo',
  caminho: join(here, '..', 'fixtures', 'exemplo.json'),
  consultas: ['consulta de teste'],
  intervaloMs: 0,
}

let primeira
await teste('coleta a fixture e descarta o que não é post', async () => {
  primeira = await coletar(db, config)
  assert.equal(primeira.erros.length, 0)
  // 7 itens na fixture: 1 é /company/ (descartado) e 1 é duplicado
  assert.equal(primeira.novos, 5, 'esperava 5 posts únicos')
})

await teste('dedupe: a url duplicada virou atualização, não novo registro', () => {
  assert.equal(primeira.revistos, 1)
  assert.equal(contar(db).todos, 5)
})

await teste('o texto mais completo da duplicata venceu', () => {
  const p = listar(db, { filtro: 'todos', limite: 50 })
    .find(x => x.autor === 'Ana Ribeiro Tech')
  assert.match(p.texto, /Vaga aberta até sexta/)
})

await teste('coletar de novo não cria nada', async () => {
  const segunda = await coletar(db, config)
  assert.equal(segunda.novos, 0)
  assert.equal(contar(db).todos, 5)
})

await teste('e-mails ficaram extraídos e consultáveis', () => {
  const comEmail = listar(db, { filtro: 'email', limite: 50 })
  const todos = comEmail.flatMap(p => p.emails)
  assert.ok(todos.includes('vagas@nimbustech.com.br'))
  assert.ok(todos.includes('careers@techhub.io'))
})

await teste('o post de parabéns ficou no fim da ordenação', () => {
  const lista = listar(db, { filtro: 'todos', limite: 50 })
  assert.match(lista.at(-1).texto, /Parabéns/)
})

await teste('busca por palavra filtra', () => {
  assert.equal(listar(db, { filtro: 'todos', busca: 'TypeScript' }).length, 1)
  assert.equal(listar(db, { filtro: 'todos', busca: 'jamaisexistira' }).length, 0)
})

console.log('\nestado de leitura')

await teste('marcar como visto tira dos novos', () => {
  const alvo = listar(db, { filtro: 'novos', limite: 1 })[0]
  const antes = contar(db).novos
  marcar(db, alvo.url, 'visto', 1)
  assert.equal(contar(db).novos, antes - 1)
})

await teste('ocultar some de todas as visões menos ocultos', () => {
  const alvo = listar(db, { filtro: 'todos', limite: 1 })[0]
  marcar(db, alvo.url, 'oculto', 1)
  assert.equal(contar(db).ocultos, 1)
  assert.ok(!listar(db, { filtro: 'todos', limite: 50 }).some(p => p.url === alvo.url))
})

await teste('campo inválido é recusado', () => {
  assert.throws(() => marcar(db, 'x', 'visto; DROP TABLE posts', 1), /campo inválido/)
})

console.log('\nnormalização de item')

await teste('título e snippet viram um texto só', () => {
  const p = normalizar({ titulo: 'Fulano on LinkedIn', url: 'https://www.linkedin.com/posts/a_b-activity-1', texto: 'Vaga remota' }, 'q')
  assert.equal(p.texto, 'Fulano on LinkedIn — Vaga remota')
})

db.close()
rmSync(tmp, { recursive: true, force: true })
console.log(`\n${passou} testes, todos passaram`)

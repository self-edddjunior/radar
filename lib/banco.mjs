// SQLite do próprio Node (node:sqlite, 22+). Nenhuma dependência.

import { DatabaseSync } from 'node:sqlite'

export function abrir(caminho) {
  const db = new DatabaseSync(caminho)
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS posts (
      url          TEXT PRIMARY KEY,
      autor        TEXT,
      titulo       TEXT,
      texto        TEXT,
      idioma       TEXT DEFAULT 'pt-BR',
      emails       TEXT,
      pontos       INTEGER DEFAULT 0,
      consulta     TEXT,
      publicado_em TEXT,
      visto_em     TEXT,
      coletado_em  TEXT NOT NULL,
      visto        INTEGER DEFAULT 0,
      oculto       INTEGER DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_posts_ordem ON posts (oculto, visto, pontos DESC, coletado_em DESC);
  `)
  return db
}

export function salvar(db, post) {
  const existe = db.prepare('SELECT url FROM posts WHERE url = ?').get(post.url)
  if (existe) {
    // Já conhecido: só enriquece o texto se a nova busca trouxe mais conteúdo.
    db.prepare(`
      UPDATE posts SET
        texto  = CASE WHEN length(?) > length(texto) THEN ? ELSE texto END,
        emails = CASE WHEN length(?) > length(emails) THEN ? ELSE emails END,
        pontos = MAX(pontos, ?)
      WHERE url = ?
    `).run(post.texto, post.texto, post.emails, post.emails, post.pontos, post.url)
    return false
  }
  db.prepare(`
    INSERT INTO posts (url, autor, titulo, texto, idioma, emails, pontos, consulta, publicado_em, coletado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(post.url, post.autor, post.titulo, post.texto, post.idioma || 'pt-BR', post.emails,
         post.pontos, post.consulta, post.publicadoEm, new Date().toISOString())
  return true
}

const FILTROS = {
  novos: 'oculto = 0 AND visto = 0',
  email: "oculto = 0 AND emails != '[]'",
  vistos: 'oculto = 0 AND visto = 1',
  todos: 'oculto = 0',
  ocultos: 'oculto = 1',
}

export function listar(db, { filtro = 'novos', busca = '', idioma = '', limite = 50, offset = 0 } = {}) {
  const onde = [FILTROS[filtro] || FILTROS.novos]
  const args = []
  if (busca) {
    onde.push('(texto LIKE ? OR titulo LIKE ? OR autor LIKE ?)')
    const like = `%${busca}%`
    args.push(like, like, like)
  }
  if (idioma) {
    onde.push('idioma = ?')
    args.push(idioma)
  }
  const sql = `SELECT * FROM posts WHERE ${onde.join(' AND ')}
               ORDER BY pontos DESC, coletado_em DESC LIMIT ? OFFSET ?`
  return db.prepare(sql).all(...args, limite, offset)
    .map(p => ({ ...p, emails: JSON.parse(p.emails || '[]') }))
}

export function contar(db, idioma = '') {
  const extra = idioma ? ' AND idioma = ?' : ''
  const args = idioma ? [idioma] : []
  const linha = onde => db.prepare(`SELECT COUNT(*) n FROM posts WHERE ${onde}${extra}`).get(...args).n
  return {
    novos: linha(FILTROS.novos),
    email: linha(FILTROS.email),
    todos: linha(FILTROS.todos),
    vistos: linha(FILTROS.vistos),
    ocultos: linha(FILTROS.ocultos),
  }
}

export function marcar(db, url, campo, valor) {
  if (!['visto', 'oculto'].includes(campo)) throw new Error('campo inválido')
  db.prepare(`UPDATE posts SET ${campo} = ?, visto_em = ? WHERE url = ?`)
    .run(valor ? 1 : 0, new Date().toISOString(), url)
}

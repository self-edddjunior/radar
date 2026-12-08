// Tudo que transforma um resultado cru de busca em algo útil na timeline.

const RE_EMAIL = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g

// Domínios que aparecem em rodapé/boilerplate e não são contato de vaga.
const EMAIL_RUIDO = /@(linkedin|example|sentry|wixpress|godaddy)\./i

export function emails(texto) {
  const achados = String(texto || '').match(RE_EMAIL) || []
  return [...new Set(achados.map(e => e.toLowerCase().replace(/[.,;:)\]]+$/, '')))]
    .filter(e => !EMAIL_RUIDO.test(e))
}

// linkedin.com/posts/ana-silva-tech-123abc_vaga-backend-... → "Ana Silva Tech"
export function autorDaUrl(url) {
  const m = String(url).match(/linkedin\.com\/posts\/([^/_?#]+)/i)
  if (!m) return ''
  return m[1]
    .replace(/-[0-9a-f]{6,}$/i, '')
    .split('-')
    .filter(p => p && !/^\d+$/.test(p))
    .map(p => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ')
}

// O mesmo post chega com ?utm_source, /?trk=..., com e sem barra final.
export function normalizarUrl(url) {
  try {
    const u = new URL(url)
    u.hash = ''
    u.search = ''
    u.pathname = u.pathname.replace(/\/+$/, '')
    u.hostname = u.hostname.replace(/^[a-z]{2,3}\.linkedin\.com$/i, 'www.linkedin.com')
    return u.toString()
  } catch {
    return String(url || '').split('?')[0].replace(/\/+$/, '')
  }
}

export function limparTexto(texto) {
  return String(texto || '')
    .replace(/\s*\.\.\.\s*$/, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

// Um post que pede candidatura vale mais do que um que só comemora contratação.
const SINAIS = [
  [/\b(curr[ií]culo|cv|resume)\b/i, 3],
  [/@[a-z0-9.-]+\.[a-z]{2,}/i, 4],
  [/\b(enviar|envie|encaminh\w+|mandar?|manda)\b/i, 2],
  [/\b(100% remoto|totalmente remoto|anywhere|remote first)\b/i, 2],
  [/\b(remoto|home office|remote)\b/i, 1],
  [/\b(vaga|vagas|oportunidade|contratando|hiring)\b/i, 1],
  [/\b(inbox|dm|direct|chama no privado)\b/i, 1],
]

const CONTRA = [
  [/\b(h[ií]brido|presencial|on-?site)\b/i, -3],
  [/\b(est[áa]gio|estagi[áa]rio|trainee|jovem aprendiz)\b/i, -2],
  [/\bcomente?\s+(eu quero|interesse)/i, -2],   // caça-engajamento
  [/\b(parab[ée]ns|feliz em anunciar|orgulho)\b/i, -2],
]

export function pontuar(texto) {
  const t = String(texto || '')
  let n = 0
  for (const [re, peso] of [...SINAIS, ...CONTRA]) if (re.test(t)) n += peso
  return n
}

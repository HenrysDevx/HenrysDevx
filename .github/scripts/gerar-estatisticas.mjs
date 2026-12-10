/**
 * Gera os cartões de estatística do perfil como SVG, a partir da API do GitHub.
 *
 * Existe para não depender de serviço externo de renderização: os cartões
 * passam a ser arquivos do próprio repositório, publicados na branch `output`.
 *
 * Uso: node .github/scripts/gerar-estatisticas.mjs <usuario> <pasta-de-saida>
 */

const [usuario, saida = 'dist'] = process.argv.slice(2);
if (!usuario) {
  console.error('uso: gerar-estatisticas.mjs <usuario> [pasta]');
  process.exit(1);
}

const COR = {
  fundo: '#141C18',
  borda: '#26342D',
  titulo: '#00E6A0',
  texto: '#F2F5F3',
  fraco: '#9AA7A0',
};

const cabecalhos = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'perfil-estatisticas',
  ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
};

/** Base da API. Sobrescrita nos testes para apontar para um servidor local. */
const BASE = process.env.API_BASE || 'https://api.github.com';

async function api(caminho) {
  const r = await fetch(`${BASE}${caminho}`, { headers: cabecalhos });
  if (!r.ok) throw new Error(`${caminho} respondeu ${r.status}`);
  return r.json();
}

/** Escapa texto que vai para dentro do SVG. */
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

function moldura(largura, altura, titulo, conteudo) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}" role="img" aria-label="${esc(titulo)}">
  <style>
    .t { font: 600 15px 'Segoe UI', Ubuntu, sans-serif; fill: ${COR.titulo} }
    .r { font: 400 13px 'Segoe UI', Ubuntu, sans-serif; fill: ${COR.fraco} }
    .v { font: 700 13px 'Segoe UI', Ubuntu, sans-serif; fill: ${COR.texto} }
  </style>
  <rect x="0.5" y="0.5" width="${largura - 1}" height="${altura - 1}" rx="10" fill="${COR.fundo}" stroke="${COR.borda}"/>
  <text x="24" y="32" class="t">${esc(titulo)}</text>
  ${conteudo}
</svg>`;
}

function cartaoNumeros(linhas) {
  const corpo = linhas
    .map(([rotulo, valor], i) => {
      const y = 66 + i * 26;
      return `<text x="24" y="${y}" class="r">${esc(rotulo)}</text><text x="276" y="${y}" class="v" text-anchor="end">${esc(valor)}</text>`;
    })
    .join('\n  ');
  return moldura(300, 86 + linhas.length * 26, 'Estatísticas do GitHub', corpo);
}

function cartaoLinguagens(linguagens) {
  const L = 300;
  const barraX = 24;
  const barraL = L - 48;
  let x = barraX;
  const segmentos = linguagens
    .map((l) => {
      const w = (l.pct / 100) * barraL;
      const s = `<rect x="${x.toFixed(1)}" y="52" width="${Math.max(w, 1).toFixed(1)}" height="9" fill="${l.cor}"/>`;
      x += w;
      return s;
    })
    .join('\n  ');
  const legenda = linguagens
    .map((l, i) => {
      const col = i % 2;
      const lin = Math.floor(i / 2);
      const lx = 24 + col * 136;
      const ly = 88 + lin * 22;
      return `<circle cx="${lx + 5}" cy="${ly - 4}" r="5" fill="${l.cor}"/><text x="${lx + 17}" y="${ly}" class="r">${esc(l.nome)} ${l.pct}%</text>`;
    })
    .join('\n  ');
  const altura = 104 + Math.ceil(linguagens.length / 2) * 22;
  return moldura(L, altura, 'Linguagens mais usadas', `${segmentos}\n  ${legenda}`);
}

const PALETA = ['#00E6A0', '#3178C6', '#F7DF1E', '#00B77A', '#7AA2F7', '#E0AF68', '#9AA7A0'];

const usuarioDados = await api(`/users/${usuario}`);
const repos = await api(`/users/${usuario}/repos?per_page=100&type=owner`);
const proprios = repos.filter((r) => !r.fork && !r.archived);

const estrelas = proprios.reduce((s, r) => s + r.stargazers_count, 0);
const forks = proprios.reduce((s, r) => s + r.forks_count, 0);

const bytes = {};
for (const r of proprios) {
  try {
    const langs = await api(`/repos/${usuario}/${r.name}/languages`);
    for (const [nome, n] of Object.entries(langs)) bytes[nome] = (bytes[nome] || 0) + n;
  } catch {
    /* um repositório sem linguagem detectada não impede o resto */
  }
}

const total = Object.values(bytes).reduce((a, b) => a + b, 0);
const linguagens = Object.entries(bytes)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 6)
  .map(([nome, n], i) => ({ nome, pct: Math.round((n / total) * 1000) / 10, cor: PALETA[i % PALETA.length] }));

const { writeFileSync, mkdirSync } = await import('node:fs');
mkdirSync(saida, { recursive: true });

writeFileSync(
  `${saida}/estatisticas.svg`,
  cartaoNumeros([
    ['Repositórios públicos', usuarioDados.public_repos],
    ['Estrelas recebidas', estrelas],
    ['Forks recebidos', forks],
    ['Seguidores', usuarioDados.followers],
    ['Seguindo', usuarioDados.following],
  ]),
);
writeFileSync(`${saida}/linguagens.svg`, cartaoLinguagens(linguagens));

console.log(`gerado em ${saida}: estatisticas.svg, linguagens.svg`);
console.log(`repositórios: ${proprios.length} | linguagens: ${linguagens.map((l) => `${l.nome} ${l.pct}%`).join(', ')}`);

// Leitura das batidas a partir do texto de um print da tela "Cartão Ponto"
// do app do ponto (visão Resumido ou Completo). Sem dependência de navegador.
//
// Resumido:  "Quinta-Feira, 17/12" + "08:08 - 12:04 • 12:35 - 16:30 • X - X"  (+07:51 = total)
// Completo:  "17/12/2026 - Qui   08:08   12:04"
// Cada horário encontrado depois de uma data pertence a essa data, até a próxima.
// Totais ("+07:51"), o relógio da barra do celular (antes da 1ª data) e
// "Nenhum ponto registrado" são ignorados.

const RE_DATA = /\b(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?\b/g;
// Total do dia vem colado no sinal ("+07:51"); "+ 12:47" com espaço é o OCR lendo o "•".
const RE_HORA = /(\+(?=\d))?\b([01]?\d|2[0-3])\s*[:.;]\s*([0-5]\d)\b/g;

const pad = (n) => String(n).padStart(2, '0');

// Ano da data sem ano: o mais próximo da data de referência (dezembro lido em janeiro = ano anterior).
function anoProvavel(dia, mes, ref) {
  let melhor = null;
  for (const y of [ref.getFullYear() - 1, ref.getFullYear(), ref.getFullYear() + 1]) {
    const dist = Math.abs(new Date(y, mes - 1, dia) - ref);
    if (!melhor || dist < melhor.dist) melhor = { y, dist };
  }
  return melhor.y;
}

export function extrairBatidas(texto, ref = new Date()) {
  // Troca letras que o OCR confunde com números só dentro de prováveis horários/datas.
  const t = String(texto || '')
    .replace(/(?<=\d)[oO](?=\d)|(?<=[:.;]\s?)[oO](?=\d)|(?<=[:.;]\s?\d)[oO]|(?<=\d)[oO](?=\s?[:.;\/])/g, '0')
    .replace(/[•·]/g, ' ');
  // Posições de datas e horários, em ordem.
  const marcas = [];
  for (const m of t.matchAll(RE_DATA)) {
    const d = Number(m[1]), mes = Number(m[2]);
    if (d < 1 || d > 31 || mes < 1 || mes > 12) continue;
    let y = m[3] ? Number(m[3]) : anoProvavel(d, mes, ref);
    if (y < 100) y += 2000;
    marcas.push({ pos: m.index, fim: m.index + m[0].length, tipo: 'data', key: `${y}-${pad(mes)}-${pad(d)}` });
  }
  for (const m of t.matchAll(RE_HORA)) {
    if (m[1]) continue; // total do dia (+07:51)
    // Não confundir "17/12" (sem dois-pontos) — RE_HORA exige separador de hora.
    const ini = m.index + (m[1] ? m[1].length : 0);
    if (marcas.some((x) => x.tipo === 'data' && ini >= x.pos && ini < x.fim)) continue;
    marcas.push({ pos: ini, tipo: 'hora', h: `${pad(Number(m[2]))}:${m[3]}` });
  }
  marcas.sort((a, b) => a.pos - b.pos);
  const dias = {};
  let atual = null;
  for (const x of marcas) {
    if (x.tipo === 'data') { atual = x.key; if (!dias[atual]) dias[atual] = []; continue; }
    if (!atual) continue;
    const lista = dias[atual];
    if (lista[lista.length - 1] !== x.h) lista.push(x.h);
  }
  // Mantém a ordem lida, mas só horários crescentes (descarta lixo fora de ordem).
  for (const k of Object.keys(dias)) {
    const ok = [];
    for (const h of dias[k]) if (!ok.length || h > ok[ok.length - 1]) ok.push(h);
    dias[k] = ok;
  }
  return dias;
}

// Junta leituras de vários prints; para o mesmo dia fica a leitura com mais batidas.
export function juntarLeituras(lista) {
  const r = {};
  for (const dias of lista) {
    for (const [k, p] of Object.entries(dias)) {
      if (!r[k] || p.length > r[k].length) r[k] = p;
    }
  }
  return r;
}

// Regras de cálculo de horas, extras e diárias. Sem dependência de navegador
// para poder ser testado no Node.

export const MESES = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO',
  'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
export const DIAS_SEMANA = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

export const DEFAULT_SETTINGS = {
  jornadaMin: 480,            // 8h de segunda a sexta (manhã + tarde)
  jornadaManha: 240,          // 4h de manhã
  jornadaTarde: 240,          // 4h à tarde
  tolerancia: 5,              // minutos, para mais ou para menos, em cada período
  salarioBase: 6391.23,
  periculosidade: 1958.64,
  divisor: 200,
  valorHora50: 56.172,        // valor usado na planilha original
  valorHora100: 83.50,
  dsrPct: 20,                 // H. REPO. = 20% do valor das extras (planilha: 144,92 / 724,62)
  valorDiaria: 78,
  municipiosDiaria: ['Balneário Gaivota', 'Sombrio', 'Santa Rosa do Sul', 'Balneário Arroio do Silva'],
  destinoPadrao: 'receber',
};

export const pad = (n) => String(n).padStart(2, '0');

export function toMin(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function fmtMin(min, { sign = false } = {}) {
  if (min == null || Number.isNaN(min)) return '';
  const neg = min < 0;
  const a = Math.abs(Math.round(min));
  const s = `${Math.floor(a / 60)}:${pad(a % 60)}`;
  if (neg) return '-' + s;
  return sign && a > 0 ? '+' + s : s;
}

export const dateKey = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const daysInMonth = (y, m) => new Date(y, m, 0).getDate();

export function normalize(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase()
    .replace(/\bBALNEARIO\b/g, 'BAL').replace(/\bSTA\b/g, 'SANTA');
}

function pascoa(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, mes - 1, dia);
}

// Feriados nacionais. Outros (municipais, pontos facultativos) são marcados no dia.
export function feriadosNacionais(y) {
  const fixos = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
  const set = new Set(fixos.map((md) => `${y}-${md}`));
  const p = pascoa(y);
  const sexta = new Date(p.getFullYear(), p.getMonth(), p.getDate() - 2);
  set.add(dateKey(sexta.getFullYear(), sexta.getMonth() + 1, sexta.getDate()));
  return set;
}

// Soma dos pares de batidas (entrada/saída). Um par aberto é ignorado,
// a não ser que `agoraMin` seja passado (dia em andamento).
export function trabalhado(punches, agoraMin = null) {
  const t = (punches || []).map(toMin).filter((v) => v != null);
  let total = 0;
  for (let i = 0; i + 1 < t.length; i += 2) {
    let d = t[i + 1] - t[i];
    if (d < 0) d += 1440; // virou a meia-noite
    total += d;
  }
  if (t.length % 2 === 1 && agoraMin != null) {
    let d = agoraMin - t[t.length - 1];
    if (d < 0) d += 1440;
    total += d;
  }
  return total;
}

export function tipoDia(key, day, feriados) {
  const [y, m, d] = key.split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  const feriado = day && day.feriado != null ? day.feriado : feriados.has(key);
  if (feriado) return { dow, tipo: 'feriado' };
  if (dow === 0) return { dow, tipo: 'dom' };
  if (dow === 6) return { dow, tipo: 'sab' };
  return { dow, tipo: 'util' };
}

export function ehMunicipioDiaria(municipio, settings) {
  const n = normalize(municipio);
  if (!n) return false;
  return settings.municipiosDiaria.some((m) => {
    const x = normalize(m);
    return x && n.includes(x);
  });
}

// Durações de cada par de batidas (entrada/saída); o par aberto conta até agora.
export function periodos(punches, agoraMin = null) {
  const t = (punches || []).map(toMin).filter((v) => v != null);
  const r = [];
  for (let i = 0; i < t.length; i += 2) {
    let fim = i + 1 < t.length ? t[i + 1] : agoraMin;
    if (fim == null) break;
    let d = fim - t[i];
    if (d < 0) d += 1440;
    r.push(d);
  }
  return r;
}

export function jornadas(settings) {
  const manha = parseNum(settings.jornadaManha);
  const tarde = parseNum(settings.jornadaTarde);
  const tol = parseNum(settings.tolerancia);
  const total = parseNum(settings.jornadaMin) || 480;
  return {
    manha: Number.isFinite(manha) && manha != null ? manha : total / 2,
    tarde: Number.isFinite(tarde) && tarde != null ? tarde : total / 2,
    tol: Number.isFinite(tol) && tol != null ? tol : 5,
  };
}

// Extra e falta de um dia útil, em minutos. Cada período é avaliado sozinho,
// sem compensar um com o outro: manhã e tarde são comparadas cada uma com sua
// jornada; diferença de até `tol` minutos (para mais ou para menos) não conta,
// acima disso conta inteira (a mais = extra, a menos = a compensar).
// Um par só (sem intervalo) é comparado com a jornada inteira. Pares além do
// segundo (voltou a trabalhar à noite) contam inteiros como extra.
// Dia em andamento (agoraMin informado): o último período ainda não acusa falta.
export function saldoUtil(punches, settings, agoraMin = null) {
  const p = periodos(punches, agoraMin);
  const r = { extra: 0, falta: 0 };
  if (!p.length) return r;
  const emAndamento = agoraMin != null;
  const { manha, tarde, tol } = jornadas(settings);
  const conta = (d, podeFaltar) => {
    if (Math.abs(d) <= tol) return;
    if (d > 0) r.extra += d;
    else if (podeFaltar) r.falta += -d;
  };
  if (p.length === 1) { conta(p[0] - (manha + tarde), !emAndamento); return r; }
  conta(p[0] - manha, true);
  conta(p[1] - tarde, !emAndamento || p.length > 2);
  for (let i = 2; i < p.length; i++) r.extra += p[i];
  return r;
}

export function calcDia(key, day, settings, feriados, agoraMin = null) {
  day = day || {};
  const { dow, tipo } = tipoDia(key, day, feriados);
  const trab = trabalhado(day.punches, agoraMin);
  const temBatida = (day.punches || []).length > 0;
  let extraAuto = 0;
  let faltaAuto = 0;
  if (tipo === 'util') {
    const s = saldoUtil(day.punches, settings, agoraMin);
    extraAuto = s.extra;
    faltaAuto = s.falta;
  } else extraAuto = trab;
  const extra = day.extraManual != null ? day.extraManual : extraAuto;
  const falta = day.extraManual != null ? 0 : faltaAuto;
  const pct = tipo === 'dom' || tipo === 'feriado' ? 100 : 50;
  const destino = day.destino || settings.destinoPadrao;
  const receber = destino === 'receber';
  // Diária: 1 por dia se o município do dia ou de qualquer serviço do dia estiver na lista.
  const candidatos = [day.municipio, ...servicosAtivos(day).map((s) => s.municipio)].filter(Boolean);
  const municipioDiaria = candidatos.find((m) => ehMunicipioDiaria(m, settings)) || '';
  const diaria = day.diaria != null ? day.diaria : !!municipioDiaria;
  return {
    key, dow, tipo, temBatida, trab, extraAuto, extra, pct, destino,
    h50: receber && pct === 50 ? extra : 0,
    h100: receber && pct === 100 ? extra : 0,
    compensar: !receber ? extra : 0,
    falta,
    diaria: !!diaria,
    municipioDiaria: diaria ? (municipioDiaria || day.municipio || '') : '',
    manual: day.extraManual != null,
  };
}

export function resumoMes(y, m, days, settings, { hoje = null, agoraMin = null } = {}) {
  const feriados = feriadosNacionais(y);
  const linhas = [];
  const tot = { trab: 0, extra: 0, h50: 0, h100: 0, compensar: 0, falta: 0, diarias: 0, diasTrab: 0 };
  for (let d = 1; d <= daysInMonth(y, m); d++) {
    const key = dateKey(y, m, d);
    const c = calcDia(key, days[key], settings, feriados, key === hoje ? agoraMin : null);
    linhas.push(c);
    tot.trab += c.trab; tot.extra += c.extra; tot.h50 += c.h50; tot.h100 += c.h100;
    tot.compensar += c.compensar; tot.falta += c.falta; tot.diarias += c.diaria ? 1 : 0; tot.diasTrab += c.temBatida ? 1 : 0;
  }
  const v = valoresHora(settings);
  const valorHora = v.hora;
  const valorExtras = round2((tot.h50 / 60) * v.v50 + (tot.h100 / 60) * v.v100);
  const valorDsr = round2(valorExtras * (parseNum(settings.dsrPct) || 0) / 100);
  const valorDiarias = round2(tot.diarias * (parseNum(settings.valorDiaria) || 0));
  return {
    linhas, tot, valorHora: round2(valorHora), v50: v.v50, v100: v.v100, auto50: v.auto50, auto100: v.auto100,
    valorExtras, valorDsr,
    valorTotalExtras: round2(valorExtras + valorDsr), valorDiarias,
    receber: tot.h50 + tot.h100,
    saldoBanco: tot.compensar - tot.falta,
  };
}

export const round2 = (v) => Math.round(v * 100) / 100;
// Aceita número ou texto digitado ("6.391,23", "6391.23", "56,172", "R$ 78").
// Vazio vira null; texto inválido vira NaN.
export function parseNum(v) {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  let t = String(v).replace(/R\$|\s/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  return /^-?\d*\.?\d+$/.test(t) ? Number(t) : NaN;
}

// Valor da hora normal e das extras. Hora 50%/100% em branco = calculada pelo salário.
export function valoresHora(s) {
  const base = (parseNum(s.salarioBase) || 0) + (parseNum(s.periculosidade) || 0);
  const hora = base / (parseNum(s.divisor) || 200);
  const v50 = parseNum(s.valorHora50);
  const v100 = parseNum(s.valorHora100);
  const auto50 = v50 == null || !Number.isFinite(v50);
  const auto100 = v100 == null || !Number.isFinite(v100);
  return { hora, v50: auto50 ? hora * 1.5 : v50, v100: auto100 ? hora * 2 : v100, auto50, auto100 };
}

export const brl = (v) => (Number.isFinite(v) ? v : 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const horasDecimal = (min) => round2(min / 60);

// ---------- Serviços (fotos de documentos) ----------
export const ROTULO_TIPO = { nota: 'NOTA', protocolo: 'PROTOCOLO', outro: 'DOC' };
export const servicosAtivos = (d) => ((d && d.servicos) || []).filter((s) => !s.removido);

// Texto da coluna "Documento atendido": o que foi digitado + os serviços fotografados.
export function documentoDoDia(d) {
  if (!d) return '';
  const manual = d.documento || '';
  const docs = servicosAtivos(d)
    .filter((s) => s.numero && !manual.includes(s.numero))
    .map((s) => `${ROTULO_TIPO[s.tipo] || 'DOC'} ${s.numero}`);
  return [manual, ...docs].filter(Boolean).join('; ');
}

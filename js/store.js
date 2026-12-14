// Armazenamento local no aparelho. Cada dia guarda `updatedAt` para, ao juntar
// com a nuvem ou com um backup, saber qual versão do dia é a mais nova.
import { DEFAULT_SETTINGS } from './calc.js';

const KEY = 'registro-horas.v1';

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) },
      settingsUpdatedAt: raw.settingsUpdatedAt || 0,
      days: raw.days || {},
    };
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, settingsUpdatedAt: 0, days: {} };
  }
}

export const db = load();

// Avisados a cada alteração: { tipo: 'dia', key } ou { tipo: 'ajustes' }.
const ouvintes = new Set();
export function aoAlterar(fn) { ouvintes.add(fn); }
const avisar = (ev) => ouvintes.forEach((fn) => fn(ev));

export function save() {
  localStorage.setItem(KEY, JSON.stringify(db));
}

export function getDay(key) {
  return db.days[key] || { punches: [] };
}

export function setDay(key, day) {
  const clean = { ...day, punches: (day.punches || []).filter(Boolean).sort(), updatedAt: Date.now() };
  db.days[key] = clean;
  save();
  avisar({ tipo: 'dia', key });
  return clean;
}

// Grava um dia vindo da nuvem, sem mudar o updatedAt e sem avisar.
export function gravarDiaRemoto(key, day) {
  db.days[key] = day;
}

export function saveSettings(s) {
  db.settings = { ...db.settings, ...s };
  db.settingsUpdatedAt = Date.now();
  save();
  avisar({ tipo: 'ajustes' });
}

export function gravarAjustesRemotos(settings, updatedAt) {
  db.settings = { ...DEFAULT_SETTINGS, ...settings };
  db.settingsUpdatedAt = updatedAt;
  save();
}

// Dia "apagado": sem batidas e com os serviços marcados como removidos,
// para a remoção valer também nos outros aparelhos.
export function diaApagado(dia) {
  const agora = Date.now();
  return {
    punches: [],
    servicos: ((dia && dia.servicos) || []).map((s) => (s.removido ? s : { id: s.id, removido: true, updatedAt: agora })),
  };
}

export function limparDia(key) {
  return setDay(key, diaApagado(db.days[key]));
}

// Grava (ou atualiza) um serviço fotografado no dia.
export function salvarServico(key, servico) {
  const dia = getDay(key);
  const lista = (dia.servicos || []).filter((s) => s.id !== servico.id);
  lista.push({ ...servico, updatedAt: Date.now() });
  lista.sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));
  const novo = { ...dia, servicos: lista };
  // O município do serviço vale para a diária, se o dia ainda não tem município.
  if (!novo.municipio && servico.municipio) novo.municipio = servico.municipio;
  return setDay(key, novo);
}

export function removerServico(key, id) {
  const dia = getDay(key);
  const lista = (dia.servicos || []).map((s) => (s.id === id ? { id, removido: true, updatedAt: Date.now() } : s));
  return setDay(key, { ...dia, servicos: lista });
}

// Troca todos os dados locais (restaurar backup). Dias que existiam aqui e não
// estão nos novos dados viram "apagados", para a nuvem também apagar.
export function substituirDados({ days, settings, settingsUpdatedAt }) {
  const novos = days || {};
  const agora = Date.now();
  const resultado = {};
  for (const [k, d] of Object.entries(db.days)) {
    if (!novos[k]) resultado[k] = { ...diaApagado(d), updatedAt: agora };
  }
  for (const [k, d] of Object.entries(novos)) resultado[k] = { ...d, updatedAt: agora };
  db.days = resultado;
  db.settings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  db.settingsUpdatedAt = agora;
  save();
  Object.keys(resultado).forEach((key) => avisar({ tipo: 'dia', key }));
  avisar({ tipo: 'ajustes' });
}

// Grava o resultado de juntar um backup com os dados atuais.
export function aplicarMesclado({ days, settings, settingsUpdatedAt }) {
  const antes = db.days;
  db.days = days;
  db.settings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  db.settingsUpdatedAt = settingsUpdatedAt || 0;
  save();
  for (const k of Object.keys(days)) {
    if (JSON.stringify(antes[k]) !== JSON.stringify(days[k])) avisar({ tipo: 'dia', key: k });
  }
  avisar({ tipo: 'ajustes' });
}

// Apaga batidas e serviços de todos os dias (os Ajustes ficam).
export function apagarDias() {
  const agora = Date.now();
  for (const [k, d] of Object.entries(db.days)) db.days[k] = { ...diaApagado(d), updatedAt: agora };
  save();
  Object.keys(db.days).forEach((key) => avisar({ tipo: 'dia', key }));
}

// Esquece os dados deste aparelho (outra conta vai entrar). Não mexe na nuvem.
export function zerarLocal() {
  db.days = {};
  db.settingsUpdatedAt = 0;
  save();
}

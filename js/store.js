// Armazenamento local no aparelho. Cada dia guarda `updatedAt` para a
// sincronização com o Google Drive saber qual versão é a mais nova.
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

const ouvintes = new Set();
// Avisado a cada alteração feita pelo usuário (para agendar a sincronização).
export function aoAlterar(fn) { ouvintes.add(fn); }
function avisar() { ouvintes.forEach((fn) => fn()); }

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
  avisar();
  return clean;
}

export function saveSettings(s) {
  db.settings = { ...db.settings, ...s };
  db.settingsUpdatedAt = Date.now();
  save();
  avisar();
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

// Troca os dados locais pelo resultado da sincronização.
export function aplicarSincronizado({ days, settings, settingsUpdatedAt }) {
  db.days = days;
  db.settings = { ...DEFAULT_SETTINGS, ...settings };
  db.settingsUpdatedAt = settingsUpdatedAt;
  save();
}

export function exportBackup() {
  return JSON.stringify({ app: 'registro-horas', versao: 1, exportadoEm: new Date().toISOString(), ...db }, null, 2);
}

// Junta um backup com os dados atuais; em conflito fica o dia editado por último.
export function importBackup(json) {
  const data = JSON.parse(json);
  if (!data.days) throw new Error('Arquivo de backup inválido');
  let n = 0;
  for (const [k, d] of Object.entries(data.days)) {
    const atual = db.days[k];
    if (!atual || (d.updatedAt || 0) >= (atual.updatedAt || 0)) { db.days[k] = { ...d, updatedAt: Date.now() }; n++; }
  }
  if (data.settings) { db.settings = { ...db.settings, ...data.settings }; db.settingsUpdatedAt = Date.now(); }
  save();
  avisar();
  return n;
}

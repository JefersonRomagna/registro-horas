// Armazenamento local no aparelho. Cada dia guarda `updatedAt` para, ao juntar
// um backup com os dados atuais, saber qual versão do dia é a mais nova.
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
  return clean;
}

export function saveSettings(s) {
  db.settings = { ...db.settings, ...s };
  db.settingsUpdatedAt = Date.now();
  save();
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

// Troca todos os dados locais (restaurar backup, apagar tudo).
export function substituirDados({ days, settings, settingsUpdatedAt }) {
  db.days = days || {};
  db.settings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  db.settingsUpdatedAt = settingsUpdatedAt || 0;
  save();
}

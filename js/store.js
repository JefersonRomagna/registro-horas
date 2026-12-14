// Armazenamento local no aparelho. Cada dia guarda `updatedAt` para a
// sincronização com o Google Drive (etapa 2) saber qual versão é a mais nova.
import { DEFAULT_SETTINGS } from './calc.js';

const KEY = 'registro-horas.v1';

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) },
      days: raw.days || {},
    };
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, days: {} };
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
    if (!atual || (d.updatedAt || 0) >= (atual.updatedAt || 0)) { db.days[k] = d; n++; }
  }
  if (data.settings) db.settings = { ...db.settings, ...data.settings };
  save();
  return n;
}

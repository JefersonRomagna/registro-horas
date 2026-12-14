// Junta os dados do aparelho com os do Google Drive.
// Regra: em cada dia vale a versão editada por último (`updatedAt`).
// Um dia "limpo" continua existindo com `updatedAt`, para a limpeza também sincronizar.

export function mesclar(local, remoto) {
  const r = remoto || { days: {}, settings: null, settingsUpdatedAt: 0 };
  const days = {};
  let mudouLocal = false;
  let mudouRemoto = false;
  const chaves = new Set([...Object.keys(local.days || {}), ...Object.keys(r.days || {})]);
  for (const k of chaves) {
    const a = local.days?.[k];
    const b = r.days?.[k];
    const ta = a?.updatedAt || 0;
    const tb = b?.updatedAt || 0;
    if (a && (!b || ta > tb)) { days[k] = a; mudouRemoto = true; }
    else if (b && (!a || tb > ta)) { days[k] = b; mudouLocal = true; }
    else days[k] = a || b;
  }
  let settings = local.settings;
  let settingsUpdatedAt = local.settingsUpdatedAt || 0;
  const tr = r.settingsUpdatedAt || 0;
  if (r.settings && tr > settingsUpdatedAt) {
    settings = { ...local.settings, ...r.settings };
    settingsUpdatedAt = tr;
    mudouLocal = true;
  } else if (settingsUpdatedAt > tr) {
    mudouRemoto = true;
  }
  return { dados: { days, settings, settingsUpdatedAt }, mudouLocal, mudouRemoto };
}

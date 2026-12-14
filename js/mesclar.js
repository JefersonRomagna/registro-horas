// Junta os dados do aparelho com os de um backup (opção "Juntar" do restaurar).
// Regra: em cada dia vale a versão editada por último (`updatedAt`).
// Os serviços (fotos) de um dia são juntados um a um, para uma foto tirada
// no celular não sumir se o mesmo dia foi editado no PC.
// Um dia "limpo" ou serviço "removido" continua existindo com `updatedAt`,
// para a remoção também valer ao juntar.

function juntarServicos(a = [], b = []) {
  const porId = new Map();
  for (const s of [...a, ...b]) {
    const atual = porId.get(s.id);
    if (!atual || (s.updatedAt || 0) > (atual.updatedAt || 0)) porId.set(s.id, s);
  }
  return [...porId.values()].sort((x, y) => (x.hora || '').localeCompare(y.hora || ''));
}

const igual = (x, y) => JSON.stringify(x) === JSON.stringify(y);

export function juntarDia(a, b) {
  const base = (a.updatedAt || 0) >= (b.updatedAt || 0) ? a : b;
  const servicos = juntarServicos(a.servicos, b.servicos);
  const dia = { ...base };
  if (servicos.length) dia.servicos = servicos;
  return dia;
}

export function mesclar(local, remoto) {
  const r = remoto || { days: {}, settings: null, settingsUpdatedAt: 0 };
  const days = {};
  let mudouLocal = false;
  let mudouRemoto = false;
  const chaves = new Set([...Object.keys(local.days || {}), ...Object.keys(r.days || {})]);
  for (const k of chaves) {
    const a = local.days?.[k];
    const b = r.days?.[k];
    const d = a && b ? juntarDia(a, b) : (a || b);
    days[k] = d;
    if (!a || !igual(a, d)) mudouLocal = true;
    if (!b || !igual(b, d)) mudouRemoto = true;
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

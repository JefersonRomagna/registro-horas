import {
  MESES, DIAS_SEMANA, calcDia, resumoMes, feriadosNacionais, fmtMin, toMin, dateKey, pad, brl,
  horasDecimal, servicosAtivos, parseNum, valoresHora,
} from './calc.js';
import {
  db, getDay, setDay, saveSettings, exportBackup, importBackup, save, aoAlterar, aplicarSincronizado,
} from './store.js';
import { mesclar } from './sync.js';
import { iniciarServicos, renderLista, enviarFotosPendentes } from './servicos.js';
import { lerFoto } from './fotos.js';
import * as drive from './drive.js';
import { exportarExcel, exportarPdf, lerPlanilha, baixarTexto } from './export.js';

const VERSAO = '1.2.2';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ROTULOS = ['Entrada', 'Saída almoço', 'Volta almoço', 'Saída'];
const rotulo = (i) => ROTULOS[i] || (i % 2 === 0 ? 'Entrada extra' : 'Saída extra');

const agora = () => new Date();
const hojeKey = () => { const d = agora(); return dateKey(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
const agoraHHMM = () => { const d = agora(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const agoraMin = () => { const d = agora(); return d.getHours() * 60 + d.getMinutes(); };

let mesSel = (() => { const d = agora(); return { y: d.getFullYear(), m: d.getMonth() + 1 }; })();

function aviso(msg) {
  const el = $('#aviso');
  el.textContent = msg;
  el.classList.add('mostrar');
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => el.classList.remove('mostrar'), 2600);
}

// ---------- Abas ----------
function irPara(tela) {
  $$('.abas button').forEach((b) => b.classList.toggle('ativa', b.dataset.tela === tela));
  $$('.tela').forEach((s) => s.classList.toggle('ativa', s.id === `tela-${tela}`));
  render();
}
$$('.abas button').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.tela)));

// ---------- Hoje ----------
function renderHoje() {
  const key = hojeKey();
  const dia = getDay(key);
  const p = dia.punches || [];
  $('#hoje-data').textContent = agora().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  $('#relogio').textContent = agoraHHMM();
  $('#btn-ponto').textContent = `Bater ponto: ${rotulo(p.length)}`;
  $('#hoje-batidas').innerHTML = p.map((h, i) => `<li><span>${rotulo(i)}</span><strong>${h}</strong></li>`).join('')
    || '<li><span>Nenhuma batida hoje</span></li>';
  const aberto = p.length % 2 === 1;
  const c = calcDia(key, dia, db.settings, feriadosNacionais(agora().getFullYear()), aberto ? agoraMin() : null);
  $('#hoje-trab').textContent = fmtMin(c.trab);
  $('#hoje-extra').textContent = fmtMin(c.extra);
  $('#btn-desfazer').hidden = p.length === 0;
  renderLista($('#hoje-servicos'), key);
}

$('#btn-ponto').addEventListener('click', () => {
  const key = hojeKey();
  const dia = getDay(key);
  const p = [...(dia.punches || [])];
  const h = agoraHHMM();
  if (p[p.length - 1] === h) { aviso('Batida já registrada neste minuto.'); return; }
  p.push(h);
  setDay(key, { ...dia, punches: p });
  if (navigator.vibrate) navigator.vibrate(60);
  aviso(`${rotulo(p.length - 1)} registrada às ${h}`);
  render();
});

$('#btn-desfazer').addEventListener('click', () => {
  const key = hojeKey();
  const dia = getDay(key);
  const p = [...(dia.punches || [])];
  if (!p.length) return;
  if (!confirm(`Apagar a batida das ${p[p.length - 1]}?`)) return;
  p.pop();
  setDay(key, { ...dia, punches: p });
  render();
});

$('#btn-editar-hoje').addEventListener('click', () => abrirDia(hojeKey()));

// ---------- Mês ----------
function tituloMes() { const n = MESES[mesSel.m - 1]; return `${n[0]}${n.slice(1).toLowerCase()} de ${mesSel.y}`; }

$$('[data-mes]').forEach((b) => b.addEventListener('click', () => {
  let { y, m } = mesSel;
  m += Number(b.dataset.mes);
  if (m < 1) { m = 12; y--; }
  if (m > 12) { m = 1; y++; }
  mesSel = { y, m };
  render();
}));

function cardsResumo(r) {
  return [
    ['Horas extras', fmtMin(r.tot.extra)],
    ['Receber 50%', fmtMin(r.tot.h50)],
    ['Receber 100%', fmtMin(r.tot.h100)],
    ['Compensar', fmtMin(r.tot.compensar)],
    ['Diárias', `${r.tot.diarias} · ${brl(r.valorDiarias)}`],
    ['Extras + DSR', brl(r.valorTotalExtras)],
  ].map(([a, b]) => `<div><span>${a}</span><strong>${b}</strong></div>`).join('');
}

function renderMes() {
  $('#titulo-mes').textContent = tituloMes();
  const r = resumoMes(mesSel.y, mesSel.m, db.days, db.settings);
  $('#resumo-mes').innerHTML = cardsResumo(r);
  const hk = hojeKey();
  $('#lista-dias').innerHTML = r.linhas.map((c, i) => {
    const d = db.days[c.key] || {};
    const p = d.punches || [];
    const tags = [];
    if (c.extra) tags.push(c.destino === 'compensar' ? '<span class="tag c">C</span>' : '<span class="tag r">R</span>');
    if (c.diaria) tags.push('<span class="tag d">D</span>');
    if (c.tipo === 'feriado') tags.push('<span class="tag f">F</span>');
    const nServ = servicosAtivos(d).length;
    if (nServ) tags.push(`<span class="tag s">📷${nServ}</span>`);
    const docs = servicosAtivos(d).map((s) => s.numero).filter(Boolean);
    const txt = [d.justificativa, d.documento, ...docs].filter(Boolean).map(esc).join(' · ');
    const cls = [c.tipo !== 'util' ? 'fds' : '', c.key === hk ? 'hoje' : ''].join(' ');
    return `<tr data-key="${c.key}" class="${cls}">
      <td class="dia"><b>${pad(i + 1)}</b><small>${DIAS_SEMANA[c.dow]}</small></td>
      <td class="bat">${p.join(' ') || '—'}</td>
      <td>${c.temBatida ? fmtMin(c.trab) : ''}</td>
      <td class="extra">${c.extra ? fmtMin(c.extra) + (c.manual ? ' ✎' : '') : ''}<div>${tags.join('')}</div></td>
      <td class="pc texto">${txt}</td>
    </tr>`;
  }).join('');
}
$('#lista-dias').addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-key]');
  if (tr) abrirDia(tr.dataset.key);
});

// ---------- Diálogo do dia ----------
let diaAberto = null;

function camposBatidas(punches) {
  const n = Math.max(4, punches.length + (punches.length % 2));
  $('#dlg-batidas').innerHTML = Array.from({ length: n }, (_, i) =>
    `<label>${rotulo(i)}<input type="time" data-i="${i}" value="${punches[i] || ''}"></label>`).join('');
}

function lerBatidasDialogo() {
  return $$('#dlg-batidas input').map((i) => i.value).filter(Boolean);
}

function diaDoFormulario() {
  const f = $('#form-dia');
  const sel = (v) => (v === '' ? null : v === '1');
  const em = f.extraManual.value.trim();
  return {
    ...getDay(diaAberto),
    punches: lerBatidasDialogo(),
    justificativa: f.justificativa.value.trim(),
    municipio: f.municipio.value.trim(),
    documento: f.documento.value.trim(),
    destino: f.destino.value,
    feriado: sel(f.feriado.value),
    diaria: sel(f.diaria.value),
    extraManual: em ? toMin(em) : null,
  };
}

function atualizarCalcDialogo() {
  const d = diaDoFormulario();
  const [y] = diaAberto.split('-').map(Number);
  const c = calcDia(diaAberto, d, db.settings, feriadosNacionais(y));
  const tipo = { util: 'dia útil', sab: 'sábado (50%)', dom: 'domingo (100%)', feriado: 'feriado (100%)' }[c.tipo];
  $('#dlg-calc').innerHTML = `Trabalhado <b>${fmtMin(c.trab)}</b> · extra automática <b>${fmtMin(c.extraAuto)}</b>`
    + (c.manual ? ` · usando <b>${fmtMin(c.extra)}</b> (à mão)` : '') + ` · ${tipo}`
    + (c.diaria ? ` · <b>conta diária</b>${c.municipioDiaria ? ' (' + esc(c.municipioDiaria) + ')' : ''}` : '');
}

function abrirDia(key) {
  diaAberto = key;
  const d = getDay(key);
  const [y, m, dd] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, dd);
  $('#dlg-titulo').textContent = dt.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  camposBatidas(d.punches || []);
  const f = $('#form-dia');
  f.justificativa.value = d.justificativa || '';
  f.municipio.value = d.municipio || '';
  f.documento.value = d.documento || '';
  f.destino.value = d.destino || db.settings.destinoPadrao;
  f.feriado.value = d.feriado == null ? '' : d.feriado ? '1' : '0';
  f.diaria.value = d.diaria == null ? '' : d.diaria ? '1' : '0';
  f.extraManual.value = d.extraManual != null ? fmtMin(d.extraManual) : '';
  $('#lista-municipios').innerHTML = municipiosConhecidos().map((x) => `<option value="${esc(x)}">`).join('');
  atualizarCalcDialogo();
  renderLista($('#dlg-lista-servicos'), key);
  $('#dlg-dia').showModal();
}

function municipiosConhecidos() {
  const s = new Set(db.settings.municipiosDiaria);
  Object.values(db.days).forEach((d) => d.municipio && s.add(d.municipio));
  return [...s].sort();
}

$('#form-dia').addEventListener('input', atualizarCalcDialogo);
$('#btn-add-par').addEventListener('click', () => {
  const p = lerBatidasDialogo();
  const n = $$('#dlg-batidas input').length;
  camposBatidas(p.concat(Array(Math.max(0, n - p.length)).fill('')).slice(0, n));
  const box = $('#dlg-batidas');
  for (let i = n; i < n + 2; i++) box.insertAdjacentHTML('beforeend', `<label>${rotulo(i)}<input type="time" data-i="${i}"></label>`);
});
$('#btn-limpar-dia').addEventListener('click', () => {
  if (!confirm('Apagar todas as batidas e informações deste dia?')) return;
  setDay(diaAberto, { punches: [] });
  $('#dlg-dia').close();
  render();
});
$('#form-dia').addEventListener('submit', (e) => {
  if (e.submitter && e.submitter.value === 'cancelar') return;
  const em = $('#form-dia').extraManual.value.trim();
  if (em && toMin(em) == null) { e.preventDefault(); aviso('Extra à mão: use o formato h:mm, ex.: 1:30'); return; }
  setDay(diaAberto, diaDoFormulario());
  aviso('Dia salvo');
  render();
});

// ---------- Relatório ----------
function renderRelatorio() {
  $('.titulo-mes-rel').textContent = tituloMes();
  const r = resumoMes(mesSel.y, mesSel.m, db.days, db.settings);
  const s = db.settings;
  const linhas = [
    ['Dias com batida', r.tot.diasTrab],
    ['Horas trabalhadas', fmtMin(r.tot.trab)],
    ['Total de horas extras', fmtMin(r.tot.extra)],
    ['Compensar (banco)', fmtMin(r.tot.compensar)],
    [`Receber 50% (${horasDecimal(r.tot.h50).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} h × ${brl(r.v50)})`, fmtMin(r.tot.h50)],
    [`Receber 100% (${horasDecimal(r.tot.h100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} h × ${brl(r.v100)})`, fmtMin(r.tot.h100)],
    ['Valor das extras', brl(r.valorExtras)],
    [`Repouso (DSR ${s.dsrPct}%)`, brl(r.valorDsr)],
    [`Diárias (${r.tot.diarias} × ${brl(parseNum(s.valorDiaria) || 0)})`, brl(r.valorDiarias)],
  ];
  $('#relatorio').innerHTML = `<table class="rel-tabela">${linhas.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}
    <tr class="total"><td>Extras + DSR</td><td>${brl(r.valorTotalExtras)}</td></tr></table>`
    + (r.tot.compensar && !r.receber
      ? '<p class="dica">As extras deste mês estão marcadas como <b>compensar</b>, por isso não geram valor. Para receber, abra o dia na aba Mês e troque para "Receber".</p>'
      : '')
    + (!r.tot.extra ? '<p class="dica">Nenhuma hora extra neste mês ainda.</p>' : '');
}

async function comAviso(fn, ok) {
  try { await fn(); if (ok) aviso(ok); } catch (e) { console.error(e); alert('Erro: ' + e.message); }
}
$('#btn-excel').addEventListener('click', () => comAviso(() => exportarExcel(mesSel.y, mesSel.m, db.days, db.settings), 'Excel gerado'));
$('#btn-pdf').addEventListener('click', () => comAviso(() => exportarPdf(mesSel.y, mesSel.m, db.days, db.settings), 'PDF gerado'));
$('#btn-pdf-fotos').addEventListener('click', () => comAviso(() => exportarPdf(mesSel.y, mesSel.m, db.days, db.settings, { comFotos: true, lerFoto }), 'PDF gerado'));
$('#btn-backup').addEventListener('click', () => {
  baixarTexto(exportBackup(), `registro-horas-backup-${hojeKey()}.json`);
});
$('#btn-restaurar').addEventListener('click', () => $('#arq-json').click());
$('#arq-json').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  await comAviso(async () => { const n = importBackup(await f.text()); aviso(`${n} dia(s) restaurado(s)`); render(); });
});
$('#btn-importar-xlsx').addEventListener('click', () => $('#arq-xlsx').click());
$('#arq-xlsx').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  await comAviso(async () => {
    const { ano, mes, dias } = await lerPlanilha(f, db.settings);
    const n = Object.keys(dias).length;
    const existentes = Object.keys(dias).filter((k) => (db.days[k]?.punches || []).length).length;
    let msg = `Encontrei ${n} dia(s) em ${MESES[mes - 1].toLowerCase()} de ${ano}.`;
    if (existentes) msg += `\n${existentes} já têm lançamento no app e serão substituídos.`;
    if (!confirm(msg + '\nImportar?')) return;
    for (const [k, d] of Object.entries(dias)) setDay(k, d);
    mesSel = { y: ano, m: mes };
    aviso('Planilha importada');
    render();
  });
});

// ---------- Ajustes ----------
function preencherAjustes() {
  const f = $('#form-ajustes');
  const s = db.settings;
  const fmt = (v) => {
    const n = parseNum(v);
    return n == null || !Number.isFinite(n) ? '' : n.toLocaleString('pt-BR', { maximumFractionDigits: 4, useGrouping: false });
  };
  f.jornadaHoras.value = fmt(s.jornadaMin / 60);
  f.destinoPadrao.value = s.destinoPadrao;
  for (const k of ['salarioBase', 'periculosidade', 'divisor', 'valorHora50', 'valorHora100', 'dsrPct', 'valorDiaria']) f[k].value = fmt(s[k]);
  $$('#form-ajustes label').forEach((l) => l.classList.remove('conferir'));
  f.municipiosDiaria.value = s.municipiosDiaria.join('\n');
  mostrarValorHora();
}
function mostrarValorHora() {
  const f = $('#form-ajustes');
  const v = valoresHora({
    salarioBase: f.salarioBase.value, periculosidade: f.periculosidade.value, divisor: f.divisor.value,
    valorHora50: f.valorHora50.value, valorHora100: f.valorHora100.value,
  });
  $('#valor-hora').textContent = `Valor da hora normal: ${brl(v.hora)} · hora 50%: ${brl(v.v50)}${v.auto50 ? ' (automático)' : ''}`
    + ` · hora 100%: ${brl(v.v100)}${v.auto100 ? ' (automático)' : ''}`;
}
$('#form-ajustes').addEventListener('input', mostrarValorHora);
$('#form-ajustes').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  // Campos obrigatórios precisam ser número; hora 50%/100% podem ficar em branco (automático).
  const opcionais = ['valorHora50', 'valorHora100'];
  const errados = [];
  const vals = {};
  for (const k of ['jornadaHoras', 'salarioBase', 'periculosidade', 'divisor', 'valorHora50', 'valorHora100', 'dsrPct', 'valorDiaria']) {
    const v = parseNum(f[k].value);
    const ok = opcionais.includes(k) ? (v == null || (Number.isFinite(v) && v >= 0)) : (Number.isFinite(v) && v >= 0);
    const label = f[k].closest('label');
    label.classList.toggle('conferir', !ok);
    if (!ok) errados.push(label.childNodes[0].textContent.trim());
    vals[k] = v;
  }
  if (errados.length) { aviso('Confira: ' + errados.join(', ')); return; }
  const num = (k) => vals[k];
  saveSettings({
    jornadaMin: Math.round(num('jornadaHoras') * 60),
    destinoPadrao: f.destinoPadrao.value,
    salarioBase: num('salarioBase'), periculosidade: num('periculosidade'), divisor: num('divisor') || 200,
    valorHora50: num('valorHora50'), valorHora100: num('valorHora100'), dsrPct: num('dsrPct'),
    valorDiaria: num('valorDiaria'),
    municipiosDiaria: f.municipiosDiaria.value.split('\n').map((x) => x.trim()).filter(Boolean),
  });
  aviso('Ajustes salvos');
});

// ---------- Sincronização com o Google Drive ----------
const K_SYNC = 'registro-horas.sync';
const estadoSync = () => { try { return JSON.parse(localStorage.getItem(K_SYNC) || '{}'); } catch { return {}; } };
const gravarSync = (v) => localStorage.setItem(K_SYNC, JSON.stringify({ ...estadoSync(), ...v }));
let sincronizando = false;
let repetir = false;
let erroSync = '';
let timerSync;

aoAlterar(() => {
  gravarSync({ pendente: true });
  statusSync();
  clearTimeout(timerSync);
  timerSync = setTimeout(() => sincronizar(), 3000);
});

// interativo = veio de um toque do usuário, então pode abrir a janela do Google.
async function sincronizar(interativo = false) {
  if (!navigator.onLine) { statusSync(); return; }
  if (!drive.conectado() && !interativo) { statusSync(); return; }
  if (sincronizando) { repetir = true; return; }
  sincronizando = true;
  erroSync = '';
  statusSync();
  try {
    if (!drive.conectado() || !drive.temTokenValido()) {
      if (!interativo) throw new drive.SemToken('Toque para reconectar');
      await drive.entrar();
    }
    await enviarFotosPendentes(db);
    const remoto = await drive.baixarDados();
    const m = mesclar(db, remoto);
    if (m.mudouLocal) { aplicarSincronizado(m.dados); render(); }
    if (m.mudouRemoto || !remoto) {
      await drive.enviarDados({ app: 'registro-horas', versao: 1, atualizadoEm: new Date().toISOString(), ...m.dados });
    }
    gravarSync({ pendente: false, ultima: Date.now() });
  } catch (e) {
    erroSync = e instanceof drive.SemToken ? 'reconectar' : e.message;
    if (interativo && !(e instanceof drive.SemToken)) aviso('Sincronização: ' + e.message);
    console.warn('sync', e);
  } finally {
    sincronizando = false;
    statusSync();
    if ($('#tela-ajustes').classList.contains('ativa')) renderDrive();
    if (repetir) { repetir = false; sincronizar(); }
  }
}

function statusSync() {
  const el = $('#status-sync');
  const s = estadoSync();
  let txt; let cls = '';
  if (!drive.conectado()) { txt = 'Conectar Drive'; cls = 'aviso-sync'; }
  else if (sincronizando) txt = 'Sincronizando…';
  else if (!navigator.onLine) { txt = s.pendente ? 'Offline · pendente' : 'Offline'; cls = 'off'; }
  else if (erroSync === 'reconectar') { txt = 'Toque para sincronizar'; cls = 'aviso-sync'; }
  else if (erroSync) { txt = 'Erro ao sincronizar'; cls = 'erro'; }
  else if (s.pendente) { txt = 'Pendente'; cls = 'aviso-sync'; }
  else if (s.ultima) txt = `Sincronizado ${new Date(s.ultima).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  else txt = 'Sincronizar';
  el.textContent = '☁ ' + txt;
  el.className = 'rede ' + cls;
  el.title = erroSync && erroSync !== 'reconectar' ? erroSync : '';
}
$('#status-sync').addEventListener('click', () => {
  if (!drive.clientId()) { irPara('ajustes'); aviso('Configure o Client ID do Google primeiro.'); return; }
  sincronizar(true);
});

function renderDrive() {
  const s = estadoSync();
  $('#drive-client').value = drive.clientId();
  const lig = drive.conectado();
  $('#drive-status').textContent = lig
    ? `Conectado: ${drive.emailConectado()}` + (s.ultima ? ` · última sincronização ${new Date(s.ultima).toLocaleString('pt-BR')}` : '')
    : 'Não conectado. Os dados ficam só neste aparelho.';
  $('#btn-drive-conectar').hidden = lig;
  $('#btn-drive-sync').hidden = !lig;
  $('#btn-drive-trocar').hidden = !lig;
  $('#btn-drive-sair').hidden = !lig;
}
$('#btn-drive-client').addEventListener('click', () => {
  drive.setClientId($('#drive-client').value);
  aviso('Client ID salvo');
});
$('#btn-drive-conectar').addEventListener('click', () => {
  drive.setClientId($('#drive-client').value);
  sincronizar(true);
});
$('#btn-drive-sync').addEventListener('click', () => sincronizar(true));
$('#btn-drive-trocar').addEventListener('click', async () => {
  if (!confirm('Trocar a conta Google usada na sincronização?')) return;
  await comAviso(async () => { await drive.entrar({ trocarConta: true }); await sincronizar(true); });
  renderDrive();
});
$('#btn-drive-sair').addEventListener('click', () => {
  if (!confirm('Desconectar do Google Drive? Os dados continuam neste aparelho e no Drive.')) return;
  drive.sair();
  erroSync = '';
  statusSync();
  renderDrive();
});

// ---------- Geral ----------
function render() {
  const ativa = $('.tela.ativa').id;
  if (ativa === 'tela-hoje') renderHoje();
  if (ativa === 'tela-mes') renderMes();
  if (ativa === 'tela-relatorio') renderRelatorio();
  if (ativa === 'tela-ajustes') { preencherAjustes(); renderDrive(); }
  if ($('#dlg-dia').open && diaAberto) {
    renderLista($('#dlg-lista-servicos'), diaAberto);
    const f = $('#form-dia');
    const d = getDay(diaAberto);
    if (!f.municipio.value && d.municipio) { f.municipio.value = d.municipio; atualizarCalcDialogo(); }
  }
}

window.addEventListener('online', () => { statusSync(); sincronizar(); });
window.addEventListener('offline', statusSync);

// Outra aba ou janela mudou os dados: recarrega.
window.addEventListener('storage', (e) => { if (e.key === 'registro-horas.v1') location.reload(); });

setInterval(() => { if ($('#tela-hoje').classList.contains('ativa')) renderHoje(); }, 15000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  render();
  sincronizar();
});

iniciarServicos({ aviso, render, hojeKey, agoraHHMM, diaAtual: () => diaAberto });

$('#versao').textContent = VERSAO;
save();
render();
statusSync();
sincronizar();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
}

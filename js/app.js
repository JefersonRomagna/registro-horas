import {
  MESES, DIAS_SEMANA, calcDia, resumoMes, feriadosNacionais, fmtMin, toMin, dateKey, pad, brl,
  horasDecimal, servicosAtivos, parseNum, valoresHora, jornadas,
} from './calc.js';
import { db, getDay, setDay, saveSettings, save, limparDia, aoAlterar } from './store.js';
import * as nuvem from './nuvem.js';
import { iniciarServicos, renderLista } from './servicos.js';
import { lerFoto, listarFotos } from './fotos.js';
import { lerTexto } from './ocr.js';
import { extrairBatidas, juntarLeituras } from './secullum.js';
import { gerarBackup, lerBackup, restaurarBackup, apagarTudo } from './backup.js';
import { exportarExcel, exportarPdf, lerPlanilha, baixarArquivo } from './export.js';

const VERSAO = '1.8.1';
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
  const c = calcDia(key, dia, db.settings, feriadosNacionais(agora().getFullYear()), agoraMin());
  $('#hoje-trab').textContent = fmtMin(c.trab);
  $('#hoje-extra').innerHTML = fmtMin(c.extra) + (c.falta ? ` <span class="neg">-${fmtMin(c.falta)}</span>` : '');
  $('#hoje-extra-rot').textContent = c.falta ? 'Extra / a compensar' : 'Extra';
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
    ['Horas a menos', r.tot.falta ? '-' + fmtMin(r.tot.falta) : '0:00'],
    ['Diárias', `${r.tot.diarias} · ${brl(r.valorDiarias)}`],
    ['Extras + DSR', brl(r.valorTotalExtras)],
  ].map(([a, b]) => `<div><span>${a}</span><strong>${b}</strong></div>`).join('');
}

function renderMes() {
  $('#titulo-mes').textContent = tituloMes();
  const r = resumoMes(mesSel.y, mesSel.m, db.days, db.settings, { hoje: hojeKey(), agoraMin: agoraMin() });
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
      <td class="extra">${c.extra ? fmtMin(c.extra) + (c.manual ? ' ✎' : '') : ''}${c.falta ? `<span class="neg">-${fmtMin(c.falta)}</span>` : ''}<div>${tags.join('')}</div></td>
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
    + (c.falta ? ` · <b class="neg">a compensar ${fmtMin(c.falta)}</b>` : '')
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
  limparDia(diaAberto);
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

// ---------- Importar print do Cartão Ponto ----------
let leituraSecullum = {};
$('#btn-secullum').addEventListener('click', () => $('#arq-secullum').click());
$('#arq-secullum').addEventListener('change', async (e) => {
  const arquivos = [...e.target.files];
  e.target.value = '';
  if (!arquivos.length) return;
  const dlg = $('#dlg-secullum');
  $('#sec-lista').innerHTML = '';
  $('#sec-ok').disabled = true;
  dlg.showModal();
  const leituras = [];
  try {
    for (let i = 0; i < arquivos.length; i++) {
      const st = (p) => { $('#sec-status').textContent = `Lendo print ${i + 1} de ${arquivos.length}… ${Math.round((p || 0) * 100)}%`; };
      st(0);
      leituras.push(extrairBatidas(await lerTexto(arquivos[i], st), agora()));
    }
  } catch (err) {
    console.error(err);
    $('#sec-status').textContent = 'Não consegui ler o print: ' + err.message;
    return;
  }
  leituraSecullum = juntarLeituras(leituras);
  const keys = Object.keys(leituraSecullum).sort().reverse();
  let marcados = 0;
  $('#sec-lista').innerHTML = keys.map((k) => {
    const doApp = getDay(k).punches || [];
    const doPrint = leituraSecullum[k];
    const igual = doApp.join() === doPrint.join();
    // Marca quando o print traz algo novo e não tem menos batidas que o app.
    const marcar = !igual && doPrint.length > 0 && doPrint.length >= doApp.length;
    if (marcar) marcados++;
    const [y, m, d] = k.split('-').map(Number);
    const dow = DIAS_SEMANA[new Date(y, m - 1, d).getDay()];
    return `<tr class="${igual ? 'igual' : 'dif'}">
      <td><input type="checkbox" data-key="${k}" ${marcar ? 'checked' : ''} ${igual || !doPrint.length ? 'disabled' : ''}></td>
      <td>${pad(d)}/${pad(m)} <small>${dow}</small></td>
      <td>${doApp.join(' ') || '—'}</td>
      <td>${doPrint.join(' ') || '—'}${igual ? ' ✓' : ''}</td>
    </tr>`;
  }).join('');
  $('#sec-status').textContent = keys.length
    ? `${keys.length} dia(s) encontrados no print, ${marcados} com batidas diferentes do app.`
    : 'Não encontrei datas e horários no print. Use a tela Cartão Ponto, visão Resumido, e tire o print com as datas visíveis.';
  $('#sec-ok').disabled = !keys.length;
});
$('#form-secullum').addEventListener('submit', (e) => {
  if (e.submitter?.value !== 'ok') return;
  const marcados = $$('#sec-lista input:checked').map((c) => c.dataset.key);
  if (!marcados.length) { e.preventDefault(); aviso('Nenhum dia marcado.'); return; }
  for (const k of marcados) setDay(k, { ...getDay(k), punches: [...leituraSecullum[k]] });
  aviso(`${marcados.length} dia(s) atualizados com as batidas do print`);
  render();
});

// ---------- Relatório ----------
function renderRelatorio() {
  $('.titulo-mes-rel').textContent = tituloMes();
  const r = resumoMes(mesSel.y, mesSel.m, db.days, db.settings, { hoje: hojeKey(), agoraMin: agoraMin() });
  const s = db.settings;
  const linhas = [
    ['Dias com batida', r.tot.diasTrab],
    ['Horas trabalhadas', fmtMin(r.tot.trab)],
    ['Total de horas extras', fmtMin(r.tot.extra)],
    ['Extras para o banco (compensar)', fmtMin(r.tot.compensar)],
    ['Horas a menos (a compensar)', r.tot.falta ? '-' + fmtMin(r.tot.falta) : '0:00'],
    ['Saldo do banco de horas', (r.saldoBanco < 0 ? '-' : '') + fmtMin(Math.abs(r.saldoBanco))],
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
  try { await fn(); if (ok) aviso(ok); } catch (e) { console.error(e); alert(e.message); }
}
$('#btn-excel').addEventListener('click', () => comAviso(() => exportarExcel(mesSel.y, mesSel.m, db.days, db.settings), 'Excel gerado'));
$('#btn-pdf').addEventListener('click', () => comAviso(() => exportarPdf(mesSel.y, mesSel.m, db.days, db.settings), 'PDF gerado'));
$('#btn-pdf-fotos').addEventListener('click', () => comAviso(() => exportarPdf(mesSel.y, mesSel.m, db.days, db.settings, { comFotos: true, lerFoto }), 'PDF gerado'));
// ---------- Backup, restaurar e apagar ----------
$('#btn-backup').addEventListener('click', () => comAviso(async () => {
  aviso('Gerando backup…');
  const { blob, dias, fotos } = await gerarBackup();
  baixarArquivo(blob, `registro-horas-backup-${hojeKey()}.json`);
  localStorage.setItem('registro-horas.ultimo-backup', JSON.stringify({ em: Date.now(), tamanho: blob.size }));
  aviso(`Backup baixado: ${dias} dia(s) e ${fotos} foto(s)`);
  renderMemoria();
}));

let backupLido = null;
$('#btn-restaurar').addEventListener('click', () => $('#arq-json').click());
$('#arq-json').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  await comAviso(async () => {
    backupLido = await lerBackup(f);
    const quando = backupLido.exportadoEm ? new Date(backupLido.exportadoEm).toLocaleString('pt-BR') : 'data desconhecida';
    $('#rst-info').innerHTML = `Backup de <b>${esc(quando)}</b> com <b>${backupLido.dias}</b> dia(s) lançado(s) `
      + `e <b>${backupLido.fotos}</b> foto(s).`;
    $('#dlg-restaurar').showModal();
  });
});
$('#form-restaurar').addEventListener('submit', async (e) => {
  const modo = e.submitter?.value;
  if (!backupLido || (modo !== 'juntar' && modo !== 'substituir')) { backupLido = null; return; }
  if (modo === 'substituir' && !confirm('Substituir TODOS os dados deste aparelho pelos do backup? O que foi lançado aqui e não está no backup será perdido.')) {
    e.preventDefault();
    return;
  }
  const dados = backupLido.dados;
  backupLido = null;
  await comAviso(async () => {
    await restaurarBackup(dados, modo);
    render();
  }, modo === 'substituir' ? 'Backup restaurado' : 'Backup juntado aos dados atuais');
});

$('#btn-apagar-tudo').addEventListener('click', async () => {
  const n = Object.values(db.days).filter((d) => (d.punches || []).length || (d.servicos || []).some((s) => !s.removido)).length;
  const u = nuvem.usuario();
  const onde = u ? `deste aparelho, da nuvem e dos outros aparelhos da conta ${u.email}` : 'deste aparelho';
  const r = prompt(`Isto apaga as batidas, os serviços e as fotos de ${n} dia(s) ${onde}. Os Ajustes são mantidos.\n\n`
    + 'Baixe um backup antes, se quiser guardar.\n\nPara confirmar, digite APAGAR:');
  if (r == null) return;
  if (r.trim().toUpperCase() !== 'APAGAR') { aviso('Nada foi apagado.'); return; }
  await comAviso(async () => {
    if (u) {
      if (!navigator.onLine) throw new Error('Para apagar também da nuvem, conecte-se à internet.');
      await nuvem.apagarFotosDaNuvem();
    }
    await apagarTudo();
    render();
    if (u) await sincronizarAgora();
  }, 'Todos os dados foram apagados');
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
  const j = jornadas(s);
  f.jornadaManha.value = fmt(j.manha / 60);
  f.jornadaTarde.value = fmt(j.tarde / 60);
  f.tolerancia.value = fmt(j.tol);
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
  for (const k of ['jornadaManha', 'jornadaTarde', 'tolerancia', 'salarioBase', 'periculosidade', 'divisor', 'valorHora50', 'valorHora100', 'dsrPct', 'valorDiaria']) {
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
    jornadaManha: Math.round(num('jornadaManha') * 60),
    jornadaTarde: Math.round(num('jornadaTarde') * 60),
    jornadaMin: Math.round(num('jornadaManha') * 60) + Math.round(num('jornadaTarde') * 60),
    tolerancia: num('tolerancia'),
    destinoPadrao: f.destinoPadrao.value,
    salarioBase: num('salarioBase'), periculosidade: num('periculosidade'), divisor: num('divisor') || 200,
    valorHora50: num('valorHora50'), valorHora100: num('valorHora100'), dsrPct: num('dsrPct'),
    valorDiaria: num('valorDiaria'),
    municipiosDiaria: f.municipiosDiaria.value.split('\n').map((x) => x.trim()).filter(Boolean),
  });
  aviso('Ajustes salvos');
});

// ---------- Memória e backup ----------
function tamanho(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} KB`;
  const mb = bytes / 1024 / 1024;
  if (mb < 1024) return `${mb.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
  return `${(mb / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} GB`;
}
let memoriaEmAndamento = null;
function renderMemoria() {
  if (memoriaEmAndamento) return memoriaEmAndamento;
  memoriaEmAndamento = (async () => {
    const dias = Object.entries(db.days).filter(([, d]) => (d.punches || []).length || servicosAtivos(d).length);
    const nServ = dias.reduce((t, [, d]) => t + servicosAtivos(d).length, 0);
    const texto = new Blob([localStorage.getItem('registro-horas.v1') || '']).size;
    let nFotos = 0, bytesFotos = 0;
    try { for (const f of await listarFotos()) { nFotos++; bytesFotos += f.blob?.size || 0; } } catch { /* sem IndexedDB */ }
    // No backup as fotos vão em texto (base64), que ocupa ~4/3 do tamanho.
    const backup = texto + Math.ceil(bytesFotos * 4 / 3);
    const ult = JSON.parse(localStorage.getItem('registro-horas.ultimo-backup') || 'null');
    const linhas = [
      ['Dias com registro', dias.length],
      ['Serviços', nServ],
      ['Fotos guardadas', `${nFotos} · ${tamanho(bytesFotos)}`],
      ['Dados (batidas e ajustes)', tamanho(texto)],
      ['Tamanho do backup (aprox.)', tamanho(backup)],
      ['Último backup', ult ? `${new Date(ult.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · ${tamanho(ult.tamanho)}` : 'nunca feito neste aparelho'],
    ];
    let dica = '';
    const barra = $('.barra-mem');
    if (navigator.storage?.estimate) {
      const { usage = 0, quota = 0 } = await navigator.storage.estimate();
      linhas.push(['Espaço usado pelo app', `${tamanho(usage)} de ${tamanho(quota)} liberados`]);
      if (quota) {
        const pct = Math.min(100, (usage / quota) * 100);
        barra.hidden = false;
        $('#barra-mem').style.width = `${Math.max(1, pct)}%`;
        $('#barra-mem').classList.toggle('cheia', pct > 80);
        if (pct > 80) dica = 'O espaço liberado para o app está quase cheio. Faça um backup e apague fotos antigas. ';
      }
      dica += 'O espaço usado inclui o leitor de texto (~13 MB) guardado para funcionar sem internet.';
    }
    if (ult && Date.now() - ult.em > 30 * 864e5) dica = 'Último backup há mais de 30 dias. ' + dica;
    $('#memoria').innerHTML = linhas.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
    $('#memoria-dica').textContent = dica;
  })().catch((e) => console.warn('memória', e)).finally(() => { memoriaEmAndamento = null; });
  return memoriaEmAndamento;
}

// Uso na nuvem: consulta no máximo a cada 5 min (ou ao tocar em Atualizar).
const LIMITE_FOTOS_GRATIS = 1024 ** 3;   // plano grátis do Supabase: 1 GB de arquivos
let usoNuvemCache = null;
async function renderMemoriaNuvem(forcar = false) {
  const tabela = $('#memoria-nuvem'), dica = $('#memoria-nuvem-dica'), barra = $('#barra-nuvem').parentElement;
  const btn = $('#btn-uso-nuvem');
  if (!nuvem.usuario()) {
    tabela.innerHTML = ''; barra.hidden = true; btn.hidden = true;
    dica.textContent = 'Entre na sua conta (acima) para guardar o backup na nuvem e ver quanto ele ocupa.';
    return;
  }
  btn.hidden = false;
  if (usoNuvemCache?.uid !== nuvem.usuario().id) usoNuvemCache = null;
  if (!forcar && usoNuvemCache && Date.now() - usoNuvemCache.em < 5 * 60 * 1000) return mostrar(usoNuvemCache);
  if (!navigator.onLine) { dica.textContent = 'Sem internet: não dá para consultar a nuvem agora.'; return; }
  dica.textContent = 'Consultando a nuvem…';
  btn.disabled = true;
  try {
    usoNuvemCache = { ...(await nuvem.usoNuvem()), em: Date.now(), uid: nuvem.usuario().id };
    mostrar(usoNuvemCache);
  } catch (e) {
    console.warn(e);
    dica.textContent = 'Não consegui consultar a nuvem: ' + e.message;
  } finally { btn.disabled = false; }

  function mostrar(u) {
    const pend = nuvem.temPendencias();
    const ult = nuvem.ultimaSincronizacao();
    tabela.innerHTML = [
      ['Dias guardados', u.dias],
      ['Dados (batidas e serviços)', tamanho(u.bytesDias)],
      ['Fotos guardadas', `${u.fotos} · ${tamanho(u.bytesFotos)}`],
      ['Total da sua conta', tamanho(u.bytesDias + u.bytesFotos)],
      ['Última sincronização', ult ? new Date(ult).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'],
      ['Pendente de enviar', pend ? 'sim (vai na próxima sincronização)' : 'nada, está tudo na nuvem'],
    ].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
    const pct = (u.bytesFotos / LIMITE_FOTOS_GRATIS) * 100;
    barra.hidden = false;
    $('#barra-nuvem').style.width = `${Math.max(1, Math.min(100, pct))}%`;
    $('#barra-nuvem').classList.toggle('cheia', pct > 80);
    dica.textContent = `Suas fotos usam ${pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% de 1 GB, `
      + 'o espaço de arquivos do plano grátis do Supabase. Esse 1 GB (e os 500 MB de dados) é dividido entre todos os usuários do app; '
      + 'o total do projeto aparece no painel do Supabase, em Usage.'
      + ` Consultado às ${new Date(u.em).toLocaleTimeString('pt-BR', { timeStyle: 'short' })}.`;
  }
}
$('#btn-uso-nuvem').addEventListener('click', () => renderMemoriaNuvem(true));

// ---------- Geral ----------
function render() {
  const ativa = $('.tela.ativa').id;
  if (ativa === 'tela-hoje') renderHoje();
  if (ativa === 'tela-mes') renderMes();
  if (ativa === 'tela-relatorio') renderRelatorio();
  if (ativa === 'tela-ajustes') { preencherAjustes(); renderConta(); renderMemoria(); renderMemoriaNuvem(); }
  if ($('#dlg-dia').open && diaAberto) {
    renderLista($('#dlg-lista-servicos'), diaAberto);
    const f = $('#form-dia');
    const d = getDay(diaAberto);
    if (!f.municipio.value && d.municipio) { f.municipio.value = d.municipio; atualizarCalcDialogo(); }
  }
}

function statusRede() {
  const el = $('#status-rede');
  el.textContent = navigator.onLine ? 'online' : 'offline';
  el.classList.toggle('off', !navigator.onLine);
  statusSync();
}
window.addEventListener('online', () => { statusRede(); agendarSync(500); });
window.addEventListener('offline', statusRede);

// ---------- Conta e sincronização (Supabase) ----------
let sincronizando = false;
let erroSync = '';
let timerSync;

aoAlterar((ev) => {
  nuvem.marcarPendente(ev);
  statusSync();
  agendarSync(4000);
});

function agendarSync(ms) {
  clearTimeout(timerSync);
  if (!nuvem.configurado() || !nuvem.usuario()) return;
  timerSync = setTimeout(() => sincronizarAgora(), ms);
}

async function sincronizarAgora({ manual = false } = {}) {
  if (!nuvem.configurado()) return;
  if (!nuvem.usuario()) {
    if (manual) { irPara('ajustes'); aviso('Entre na sua conta para sincronizar.'); $('#conta-email')?.focus(); }
    return;
  }
  if (!navigator.onLine) { if (manual) aviso('Sem internet. Os dados ficam guardados e sobem quando a conexão voltar.'); statusSync(); return; }
  sincronizando = true;
  erroSync = '';
  statusSync();
  try {
    const { baixados } = await nuvem.sincronizar();
    if (baixados) render();
    if (manual) aviso(baixados ? `Sincronizado: ${baixados} alteração(ões) recebida(s)` : 'Tudo sincronizado');
  } catch (e) {
    console.warn('sync', e);
    erroSync = e.message;
    if (e instanceof nuvem.SemSessao) { renderConta(); if (manual) { irPara('ajustes'); aviso(e.message); } }
    else if (manual) aviso('Não sincronizou: ' + e.message);
  } finally {
    sincronizando = false;
    statusSync();
    if ($('#tela-ajustes').classList.contains('ativa')) renderConta();
  }
}

function statusSync() {
  const b = $('#btn-sync');
  if (!nuvem.configurado()) { b.hidden = true; return; }
  b.hidden = false;
  let txt;
  let cls = '';
  const ult = nuvem.ultimaSincronizacao();
  if (!nuvem.usuario()) { txt = 'Entrar'; cls = 'aviso-sync'; }
  else if (sincronizando) { txt = '…'; cls = 'girando'; }
  else if (erroSync) { txt = 'erro'; cls = 'erro'; }
  else if (nuvem.temPendencias()) { txt = 'pendente'; cls = 'aviso-sync'; }
  else if (ult) txt = new Date(ult).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  else txt = 'Sincronizar';
  b.innerHTML = `<span class="seta">⟳</span> ${esc(txt)}`;
  b.className = 'rede ' + cls;
  b.title = erroSync || (ult ? `Última sincronização: ${new Date(ult).toLocaleString('pt-BR')}` : 'Sincronizar');
}
$('#btn-sync').addEventListener('click', () => sincronizarAgora({ manual: true }));

function renderConta() {
  const u = nuvem.usuario();
  const cfg = nuvem.configurado();
  $('#conta-nao-config').hidden = cfg;
  $('#conta-off').hidden = !cfg || !!u || modoNovaSenha;
  $('#conta-on').hidden = !cfg || !u || modoNovaSenha;
  $('#conta-nova-senha').hidden = !modoNovaSenha;
  if (u) {
    const ult = nuvem.ultimaSincronizacao();
    $('#conta-info').innerHTML = `Conectado como <b>${esc(u.email)}</b>`
      + (ult ? `<br><small>Última sincronização: ${new Date(ult).toLocaleString('pt-BR')}</small>` : '')
      + (erroSync ? `<br><small class="txt-erro">${esc(erroSync)}</small>` : '');
  }
}

let modoNovaSenha = false;
const credenciais = () => ({ email: $('#conta-email').value.trim(), senha: $('#conta-senha').value });

// Antes de entrar: se o aparelho tem dados de outra conta, pergunta.
async function concluirEntrada(r) {
  if (r.outro) {
    const ok = confirm(`Este aparelho tem dados da conta ${r.outro}. Para entrar com outra conta, eles serão apagados deste aparelho `
      + '(continuam guardados na nuvem da outra conta, exceto o que ainda não tinha sincronizado). Continuar?');
    if (!ok) return false;
    await nuvem.esquecerDadosLocais();
  }
  r.confirmar();
  $('#conta-senha').value = '';
  erroSync = '';
  renderConta();
  statusSync();
  render();
  await sincronizarAgora();
  return true;
}

$('#btn-entrar').addEventListener('click', () => comAviso(async () => {
  const { email, senha } = credenciais();
  if (!email || !senha) throw new Error('Preencha e-mail e senha.');
  const r = await nuvem.entrar(email, senha);
  if (await concluirEntrada(r)) aviso('Conta conectada');
}));
$('#btn-criar').addEventListener('click', () => comAviso(async () => {
  const { email, senha } = credenciais();
  if (!email || senha.length < 6) throw new Error('Preencha o e-mail e uma senha com pelo menos 6 caracteres.');
  const r = await nuvem.criarConta(email, senha);
  if (r.logado) { if (await concluirEntrada(r)) aviso('Conta criada'); }
  else alert('Conta criada! Enviamos um link de confirmação para ' + email + '. Abra o e-mail, toque no link e depois entre aqui com e-mail e senha.');
}));
$('#btn-esqueci').addEventListener('click', () => comAviso(async () => {
  const { email } = credenciais();
  if (!email) throw new Error('Digite seu e-mail no campo acima.');
  await nuvem.esqueciSenha(email);
  alert('Se o e-mail tiver conta, enviamos um link para criar uma nova senha.');
}));
$('#btn-sync-agora').addEventListener('click', () => sincronizarAgora({ manual: true }));
$('#btn-trocar-senha').addEventListener('click', () => { modoNovaSenha = true; renderConta(); $('#conta-nova').focus(); });
$('#btn-salvar-senha').addEventListener('click', () => comAviso(async () => {
  const nova = $('#conta-nova').value;
  if (nova.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
  await nuvem.trocarSenha(nova);
  $('#conta-nova').value = '';
  modoNovaSenha = false;
  renderConta();
}, 'Senha alterada'));
$('#btn-sair').addEventListener('click', () => comAviso(async () => {
  if (nuvem.temPendencias() && navigator.onLine) await sincronizarAgora();
  const aviso2 = nuvem.temPendencias() ? '\n\nAtenção: há alterações que ainda não subiram para a nuvem.' : '';
  if (!confirm('Sair da conta? Os dados continuam neste aparelho e na nuvem.' + aviso2)) return;
  await nuvem.sair();
  renderConta();
  statusSync();
}, ''));

// Voltou do link do e-mail (confirmação de cadastro ou nova senha).
async function tratarRetornoDoEmail() {
  if (!nuvem.configurado()) return;
  try {
    const r = await nuvem.lerRetornoDoEmail();
    if (!r) return;
    if (r.erro) { alert('Link do e-mail: ' + r.erro); return; }
    if (!(await concluirEntrada(r))) return;
    if (r.tipo === 'recovery') {
      modoNovaSenha = true;
      irPara('ajustes');
      aviso('Digite a nova senha');
    } else {
      aviso('E-mail confirmado. Conta conectada!');
    }
  } catch (e) {
    alert('Não consegui concluir o login pelo link: ' + e.message);
  }
}

// Outra aba ou janela mudou os dados: recarrega.
window.addEventListener('storage', (e) => { if (e.key === 'registro-horas.v1') location.reload(); });

setInterval(() => { if ($('#tela-hoje').classList.contains('ativa')) renderHoje(); }, 15000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  render();
  agendarSync(300);
});
setInterval(() => { if (!document.hidden) agendarSync(0); }, 5 * 60 * 1000);

iniciarServicos({ aviso, render, hojeKey, agoraHHMM, diaAtual: () => diaAberto, buscarFoto: nuvem.buscarFoto });

$('#versao').textContent = VERSAO;
save();
render();
statusRede();
tratarRetornoDoEmail().then(() => agendarSync(300));

// Limpa chaves de versões antigas (login Google, que foi removido).
['google-token', 'drive-ids', 'client-id', 'google-email', 'sync'].forEach((k) => localStorage.removeItem(`registro-horas.${k}`));

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
}

// ---------- Atualização do app ----------
// Procura uma versão nova publicada; se houver, baixa, instala e recarrega a tela
// (os dados ficam no aparelho, nada se perde).
async function verificarAtualizacao() {
  const st = (t) => { $('#atualizar-status').textContent = t; };
  const btn = $('#btn-atualizar');
  if (!navigator.onLine) { st('Sem internet agora. Tente quando estiver online.'); return; }
  if (!('serviceWorker' in navigator)) { location.reload(); return; }
  btn.disabled = true;
  st('Procurando versão nova…');
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) { location.reload(); return; }
    await reg.update();
    const novo = reg.installing || reg.waiting;
    if (!novo) { st(`Você já está na versão mais nova (${VERSAO}).`); return; }
    st('Versão nova encontrada. Instalando…');
    let recarregou = false;
    const recarregar = () => { if (!recarregou) { recarregou = true; sessionStorage.setItem('registro-horas.atualizou', VERSAO); location.reload(); } };
    navigator.serviceWorker.addEventListener('controllerchange', recarregar);
    if (novo.state === 'installed') novo.postMessage('pular-espera');
    novo.addEventListener('statechange', () => {
      if (novo.state === 'installed') novo.postMessage('pular-espera');
      if (novo.state === 'activated') recarregar();
      if (novo.state === 'redundant') { st('Não consegui instalar a versão nova. Tente de novo.'); btn.disabled = false; }
    });
    setTimeout(recarregar, 60000); // garantia, se o navegador não avisar
  } catch (e) {
    console.error(e);
    st('Não consegui verificar: ' + e.message);
  } finally {
    if (!$('#atualizar-status').textContent.startsWith('Versão nova')) btn.disabled = false;
  }
}
$('#btn-atualizar').addEventListener('click', verificarAtualizacao);
{
  const antes = sessionStorage.getItem('registro-horas.atualizou');
  if (antes) {
    sessionStorage.removeItem('registro-horas.atualizou');
    if (antes !== VERSAO) aviso(`App atualizado para a versão ${VERSAO}`);
  }
}

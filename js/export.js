// Exportação para Excel (mesmo layout da planilha de horas extras) e PDF,
// e importação da planilha antiga. As bibliotecas só carregam quando usadas.
import {
  MESES, DIAS_SEMANA, resumoMes, dateKey, daysInMonth, fmtMin, brl, horasDecimal,
  calcDia, feriadosNacionais, pad, documentoDoDia, servicosAtivos, ROTULO_TIPO, parseNum,
} from './calc.js';

const TIPO_EXTENSO = { nota: 'Nota de serviço', protocolo: 'Protocolo', outro: 'Documento' };

function servicosDoMes(y, m, days) {
  const out = [];
  for (let d = 1; d <= daysInMonth(y, m); d++) {
    const key = dateKey(y, m, d);
    for (const s of servicosAtivos(days[key])) out.push({ key, dia: d, ...s });
  }
  return out;
}

const carregados = {};
function loadScript(src) {
  if (!carregados[src]) {
    carregados[src] = new Promise((ok, erro) => {
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = () => erro(new Error('Falha ao carregar ' + src));
      document.head.appendChild(s);
    });
  }
  return carregados[src];
}

const fracDia = (min) => (min == null ? null : min / 1440);
const tMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

function baixar(blob, nome) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function nomeArquivo(y, m, ext) {
  return `horas_extras_${y}-${pad(m)}.${ext}`;
}

export async function exportarExcel(y, m, days, settings) {
  await loadScript('vendor/exceljs.min.js');
  const r = resumoMes(y, m, days, settings);
  const wb = new window.ExcelJS.Workbook();
  const ws = wb.addWorksheet('Planilha1', { views: [{ showGridLines: false }] });
  const borda = { style: 'thin', color: { argb: 'FF999999' } };
  const caixa = { top: borda, left: borda, bottom: borda, right: borda };
  const larguras = { A: 3, B: 5, C: 6, D: 7, E: 7, F: 7, G: 7, H: 10, I: 10, J: 8, K: 8, L: 48, M: 2, N: 24, O: 22, P: 22 };
  for (const [c, w] of Object.entries(larguras)) ws.getColumn(c).width = w;

  ws.mergeCells('B3:L3');
  ws.getCell('B3').value = `${MESES[m - 1]} DE ${y}`;
  ws.getCell('B3').font = { bold: true, size: 14 };
  ws.getCell('B3').alignment = { horizontal: 'center' };
  ws.mergeCells('N4:P4');
  ws.getCell('N4').value = 'DIÁRIAS PARA LANÇAMENTO';
  ws.getCell('N4').font = { bold: true };
  ws.getCell('N4').alignment = { horizontal: 'center' };

  const cab = { B: 'DIA', C: '', D: 'E1', E: 'S1', F: 'E2', G: 'S2', H: 'H. DIÁRIA', I: 'H. EXTRAS', J: 0.5, K: 1, L: 'JUSTIFICATIVA', N: 'MUNICÍPIO', O: 'DOCUMENTO ATENDIDO' };
  ws.mergeCells('O5:P5');
  for (const [c, v] of Object.entries(cab)) {
    const cell = ws.getCell(`${c}5`);
    cell.value = v;
    cell.font = { bold: true };
    cell.alignment = { horizontal: 'center' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E2F3' } };
    cell.border = caixa;
    if (c === 'J' || c === 'K') cell.numFmt = '0%';
  }

  const primeira = 6;
  r.linhas.forEach((c, i) => {
    const row = primeira + i;
    const d = days[c.key] || {};
    const p = d.punches || [];
    ws.mergeCells(`O${row}:P${row}`);
    ws.getCell(`B${row}`).value = i + 1;
    ws.getCell(`C${row}`).value = DIAS_SEMANA[c.dow];
    ['D', 'E', 'F', 'G'].forEach((col, j) => { if (p[j]) ws.getCell(`${col}${row}`).value = fracDia(tMin(p[j])); });
    if (c.temBatida) ws.getCell(`H${row}`).value = fracDia(c.trab);
    if (c.extra) ws.getCell(`I${row}`).value = fracDia(c.extra);
    if (c.h50) ws.getCell(`J${row}`).value = fracDia(c.h50);
    if (c.h100) ws.getCell(`K${row}`).value = fracDia(c.h100);
    let just = d.justificativa || '';
    if (p.length > 4) just += ` (batidas extras: ${p.slice(4).join(' ')})`;
    if (c.tipo === 'feriado') just = ('FERIADO ' + just).trim();
    ws.getCell(`L${row}`).value = just;
    if (c.diaria) ws.getCell(`N${row}`).value = c.municipioDiaria.toUpperCase();
    ws.getCell(`O${row}`).value = documentoDoDia(d);
    for (const col of ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'N', 'O', 'P']) {
      const cell = ws.getCell(`${col}${row}`);
      cell.border = caixa;
      if ('DEFGHIJK'.includes(col)) { cell.numFmt = '[h]:mm'; cell.alignment = { horizontal: 'center' }; }
      if (c.dow === 0 || c.dow === 6 || c.tipo === 'feriado') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
      }
    }
  });
  const ultima = primeira + r.linhas.length - 1;
  const tot = ultima + 2;

  const negrito = (ref, v, fmt) => {
    const cell = ws.getCell(ref);
    cell.value = v; cell.font = { bold: true };
    if (fmt) cell.numFmt = fmt;
    return cell;
  };
  ws.mergeCells(`G${tot}:H${tot}`);
  negrito(`G${tot}`, 'TOTAL H.E.:');
  for (const col of ['I', 'J', 'K']) negrito(`${col}${tot}`, { formula: `SUM(${col}${primeira}:${col}${ultima})` }, '[h]:mm');
  negrito(`N${tot}`, 'TOTAL DIÁRIAS:');
  negrito(`O${tot}`, r.tot.diarias);

  let lin = tot + 3;
  negrito(`H${lin}`, 'CONV.');
  negrito(`I${lin}`, horasDecimal(r.tot.extra), '0.00');
  negrito(`J${lin}`, horasDecimal(r.tot.h50), '0.00');
  negrito(`K${lin}`, horasDecimal(r.tot.h100), '0.00');
  negrito(`N${lin}`, 'VALOR POR DIÁRIA:');
  negrito(`O${lin}`, parseNum(settings.valorDiaria) || 0, '"R$" #,##0.00');
  lin += 3;
  negrito(`B${lin}`, 'H.E. TOTAL:');
  negrito(`D${lin}`, r.valorTotalExtras, '"R$" #,##0.00');
  negrito(`H${lin}`, 'H. E.:');
  negrito(`I${lin}`, r.valorExtras, '"R$" #,##0.00');
  negrito(`N${lin}`, 'TOTAL EM DIÁRIAS MÊS:');
  negrito(`O${lin}`, r.valorDiarias, '"R$" #,##0.00');
  lin += 2;
  negrito(`H${lin}`, 'H. REPO.:');
  negrito(`I${lin}`, r.valorDsr, '"R$" #,##0.00');
  lin += 3;
  negrito(`H${lin}`, 'COMPENSA:');
  negrito(`I${lin}`, fracDia(r.tot.compensar), '[h]:mm');
  lin += 1;
  negrito(`H${lin}`, 'RECEBER:');
  negrito(`I${lin}`, fracDia(r.receber), '[h]:mm');
  lin += 1;
  negrito(`H${lin}`, 'H. A MENOS:');
  negrito(`I${lin}`, fracDia(r.tot.falta), '[h]:mm');
  lin += 1;
  negrito(`H${lin}`, 'SALDO BANCO:');
  negrito(`I${lin}`, (r.saldoBanco < 0 ? '-' : '') + fmtMin(Math.abs(r.saldoBanco)));
  lin += 2;
  negrito(`B${lin}`, 'H. DIÁRIAS:');
  negrito(`D${lin}`, fracDia(settings.jornadaMin), '[h]:mm');
  lin += 2;
  negrito(`B${lin}`, 'H');
  negrito(`D${lin}`, r.valorHora, '0.00');
  negrito(`B${lin + 1}`, 'H50');
  negrito(`D${lin + 1}`, r.v50, '0.00');
  negrito(`B${lin + 2}`, 'H100');
  negrito(`D${lin + 2}`, r.v100, '0.00');
  negrito(`A${lin + 4}`, 'S.B.');
  negrito(`B${lin + 4}`, parseNum(settings.salarioBase) || 0, '#,##0.00');
  negrito(`A${lin + 5}`, 'PE');
  negrito(`B${lin + 5}`, parseNum(settings.periculosidade) || 0, '#,##0.00');

  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };

  const servs = servicosDoMes(y, m, days);
  if (servs.length) {
    const w2 = wb.addWorksheet('Serviços');
    w2.columns = [
      { header: 'DIA', key: 'dia', width: 6 }, { header: 'HORA', key: 'hora', width: 8 },
      { header: 'TIPO', key: 'tipo', width: 16 }, { header: 'NÚMERO', key: 'numero', width: 16 },
      { header: 'CLIENTE', key: 'cliente', width: 28 }, { header: 'INSTALAÇÃO', key: 'instalacao', width: 18 },
      { header: 'ENDEREÇO', key: 'endereco', width: 40 }, { header: 'MUNICÍPIO', key: 'municipio', width: 20 },
      { header: 'DOCUMENTO', key: 'titulo', width: 30 }, { header: 'OBSERVAÇÃO', key: 'obs', width: 36 },
    ];
    w2.getRow(1).font = { bold: true };
    w2.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E2F3' } };
    for (const sv of servs) w2.addRow({ ...sv, dia: sv.dia, tipo: TIPO_EXTENSO[sv.tipo] || '' });
    w2.views = [{ state: 'frozen', ySplit: 1 }];
  }
  const buf = await wb.xlsx.writeBuffer();
  baixar(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), nomeArquivo(y, m, 'xlsx'));
}

export async function exportarPdf(y, m, days, settings, { comFotos = false, lerFoto = null } = {}) {
  await loadScript('vendor/jspdf.umd.min.js');
  await loadScript('vendor/jspdf.plugin.autotable.min.js');
  const r = resumoMes(y, m, days, settings);
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFontSize(14);
  doc.text(`Horas extras: ${MESES[m - 1]} DE ${y}`, 14, 14);
  doc.setFontSize(9);
  doc.text(`Gerado em ${new Date().toLocaleString('pt-BR')}`, 14, 19);

  const corpo = r.linhas.map((c, i) => {
    const d = days[c.key] || {};
    const p = d.punches || [];
    return [
      pad(i + 1), DIAS_SEMANA[c.dow] + (c.tipo === 'feriado' ? ' (F)' : ''),
      p[0] || '', p[1] || '', p[2] || '', p[3] || '',
      c.temBatida ? fmtMin(c.trab) : '', c.extra ? fmtMin(c.extra) : '', c.falta ? '-' + fmtMin(c.falta) : '',
      c.h50 ? fmtMin(c.h50) : '', c.h100 ? fmtMin(c.h100) : '',
      (d.justificativa || '') + (p.length > 4 ? ` (+ ${p.slice(4).join(' ')})` : ''),
      c.diaria ? c.municipioDiaria.toUpperCase() : '', documentoDoDia(d),
    ];
  });
  doc.autoTable({
    startY: 23,
    head: [['Dia', 'Sem', 'E1', 'S1', 'E2', 'S2', 'H. dia', 'H. extra', 'A menos', '50%', '100%', 'Justificativa', 'Município (diária)', 'Documento atendido']],
    body: corpo,
    styles: { fontSize: 7, cellPadding: 1 },
    headStyles: { fillColor: [11, 92, 173] },
    columnStyles: { 11: { cellWidth: 64 }, 12: { cellWidth: 30 }, 13: { cellWidth: 45 } },
    didParseCell: (h) => {
      if (h.section === 'body') {
        const c = r.linhas[h.row.index];
        if (c.dow === 0 || c.dow === 6 || c.tipo === 'feriado') h.cell.styles.fillColor = [240, 240, 240];
        if (h.column.index === 8 && c.falta) h.cell.styles.textColor = [198, 40, 40];
      }
    },
  });

  const y0 = doc.lastAutoTable.finalY + 6;
  doc.autoTable({
    startY: y0,
    tableWidth: 120,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 1.2 },
    body: [
      ['Total horas extras', fmtMin(r.tot.extra)],
      ['Extras 50% (receber)', `${fmtMin(r.tot.h50)}  (${horasDecimal(r.tot.h50).toFixed(2)} h)`],
      ['Extras 100% (receber)', `${fmtMin(r.tot.h100)}  (${horasDecimal(r.tot.h100).toFixed(2)} h)`],
      ['Extras para o banco (compensar)', fmtMin(r.tot.compensar)],
      ['Horas a menos (a compensar)', r.tot.falta ? '-' + fmtMin(r.tot.falta) : '0:00'],
      ['Saldo do banco de horas', (r.saldoBanco < 0 ? '-' : '') + fmtMin(Math.abs(r.saldoBanco))],
      ['Valor extras', brl(r.valorExtras)],
      ['H. repouso (DSR)', brl(r.valorDsr)],
      ['Total extras + DSR', brl(r.valorTotalExtras)],
      [`Diárias (${r.tot.diarias} × ${brl(parseNum(settings.valorDiaria) || 0)})`, brl(r.valorDiarias)],
    ],
  });
  const servs = servicosDoMes(y, m, days);
  if (servs.length) {
    doc.addPage();
    doc.setFontSize(13);
    doc.text('Serviços executados', 14, 14);
    doc.autoTable({
      startY: 18,
      head: [['Dia', 'Hora', 'Tipo', 'Número', 'Cliente', 'Instalação', 'Endereço', 'Município', 'Observação']],
      body: servs.map((sv) => [pad(sv.dia), sv.hora || '', TIPO_EXTENSO[sv.tipo] || '', sv.numero || '', sv.cliente || '',
        sv.instalacao || '', sv.endereco || '', sv.municipio || '', sv.obs || '']),
      styles: { fontSize: 7.5, cellPadding: 1.2 },
      headStyles: { fillColor: [11, 92, 173] },
    });
  }

  if (comFotos && lerFoto) {
    for (const sv of servs) {
      if (!sv.fotoId) continue;
      const blob = await lerFoto(sv.fotoId).catch(() => null);
      if (!blob) continue;
      const url = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
      const img = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = url; });
      doc.addPage();
      doc.setFontSize(11);
      doc.text(`${pad(sv.dia)}/${pad(m)}/${y} ${sv.hora || ''} · ${TIPO_EXTENSO[sv.tipo] || ''} ${sv.numero || ''}`, 14, 12);
      doc.setFontSize(8);
      doc.text([sv.cliente, sv.endereco, sv.municipio].filter(Boolean).join(' · '), 14, 17);
      const W = 297 - 28, H = 210 - 30;
      const esc = Math.min(W / img.width, H / img.height);
      doc.addImage(url, 'JPEG', 14 + (W - img.width * esc) / 2, 22, img.width * esc, img.height * esc);
    }
  }
  doc.save(nomeArquivo(y, m, 'pdf'));
}

// ---------- Importação da planilha antiga ----------

function lerHora(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return v.getUTCHours() * 60 + v.getUTCMinutes() + Math.round(v.getUTCSeconds() / 60);
  if (typeof v === 'number') return Math.round(v * 1440);
  if (typeof v === 'object' && 'result' in v) return lerHora(v.result);
  if (typeof v === 'string' && /^\d{1,2}:\d{2}/.test(v)) { const [h, m] = v.split(':').map(Number); return h * 60 + m; }
  return null;
}
const hhmm = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
const texto = (v) => {
  if (v == null) return '';
  if (typeof v === 'object' && v.richText) return v.richText.map((t) => t.text).join('');
  if (typeof v === 'object' && 'result' in v) return String(v.result ?? '');
  return String(v).trim();
};

// Lê uma planilha no layout "horas extras" e devolve os dias encontrados.
export async function lerPlanilha(arquivo, settings) {
  await loadScript('vendor/exceljs.min.js');
  const wb = new window.ExcelJS.Workbook();
  await wb.xlsx.load(await arquivo.arrayBuffer());
  const ws = wb.worksheets[0];
  const titulo = texto(ws.getCell('B3').value).toUpperCase();
  const mi = MESES.findIndex((n) => titulo.includes(n));
  const ano = Number((titulo.match(/(20\d\d)/) || [])[1]);
  if (mi < 0 || !ano) throw new Error('Não encontrei o mês e o ano na célula B3 (ex.: "DEZEMBRO DE 2026").');
  const m = mi + 1;
  const feriados = feriadosNacionais(ano);
  const dias = {};
  for (let row = 6; row <= 40; row++) {
    const dia = Number(ws.getCell(`B${row}`).value);
    if (!dia || dia < 1 || dia > daysInMonth(ano, m)) continue;
    const punches = ['D', 'E', 'F', 'G'].map((c) => lerHora(ws.getCell(`${c}${row}`).value)).filter((v) => v != null).map(hhmm);
    const justificativa = texto(ws.getCell(`L${row}`).value);
    const municipio = texto(ws.getCell(`N${row}`).value);
    const documento = texto(ws.getCell(`O${row}`).value);
    if (!punches.length && !justificativa && !municipio && !documento) continue;
    const key = dateKey(ano, m, dia);
    const d = { punches, justificativa, municipio, documento };
    const ext = lerHora(ws.getCell(`I${row}`).value) || 0;
    const j = lerHora(ws.getCell(`J${row}`).value) || 0;
    const k = lerHora(ws.getCell(`K${row}`).value) || 0;
    const auto = calcDia(key, d, settings, feriados);
    if (ext !== auto.extraAuto) d.extraManual = ext;
    d.destino = ext > 0 && !j && !k ? 'compensar' : 'receber';
    dias[key] = d;
  }
  return { ano, mes: m, dias };
}

export function baixarArquivo(blob, nome) {
  baixar(blob, nome);
}

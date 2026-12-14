import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcDia, resumoMes, trabalhado, feriadosNacionais, DEFAULT_SETTINGS, fmtMin, toMin, ehMunicipioDiaria,
} from '../js/calc.js';

const S = DEFAULT_SETTINGS;
const F = feriadosNacionais(2026);

test('horas trabalhadas somam os pares de batidas', () => {
  assert.equal(fmtMin(trabalhado(['07:55', '11:50', '12:20', '15:02'])), '6:37');
  assert.equal(fmtMin(trabalhado(['08:06', '12:01', '12:31', '17:27'])), '8:51');
  assert.equal(fmtMin(trabalhado(['08:00', '12:00', '13:00', '17:00', '19:00', '20:30'])), '9:30');
  assert.equal(trabalhado(['08:00']), 0);
  assert.equal(trabalhado(['08:00'], toMin('10:30')), 150);
});

test('dia útil: extra é o que passa de 8h', () => {
  const c = calcDia('2026-12-09', { punches: ['07:35', '11:41', '12:11', '17:12'] }, S, F);
  assert.equal(c.tipo, 'util');
  assert.equal(fmtMin(c.extra), '1:07');
  assert.equal(c.h50, c.extra);
  assert.equal(c.h100, 0);
});

test('sábado: tudo é extra 50%', () => {
  const c = calcDia('2026-12-12', { punches: ['06:35', '12:02', '12:32', '15:08'] }, S, F);
  assert.equal(c.tipo, 'sab');
  assert.equal(fmtMin(c.h50), '8:03');
});

test('domingo e feriado: tudo é extra 100%', () => {
  const dom = calcDia('2026-12-13', { punches: ['08:00', '10:00'] }, S, F);
  assert.equal(dom.h100, 120);
  const natal = calcDia('2026-12-25', { punches: ['08:00', '09:00'] }, S, F);
  assert.equal(natal.tipo, 'feriado');
  assert.equal(natal.h100, 60);
  const sextaSanta = calcDia('2026-04-03', { punches: ['08:00', '09:00'] }, S, F);
  assert.equal(sextaSanta.tipo, 'feriado');
  const marcado = calcDia('2026-12-14', { punches: ['08:00', '09:00'], feriado: true }, S, F);
  assert.equal(marcado.h100, 60);
});

test('compensar não entra no valor a receber', () => {
  const c = calcDia('2026-12-02', { punches: ['08:00', '12:00', '13:00', '18:00'], destino: 'compensar' }, S, F);
  assert.equal(c.compensar, 60);
  assert.equal(c.h50, 0);
});

test('extra ajustada à mão prevalece', () => {
  const c = calcDia('2026-12-01', { punches: ['07:55', '11:50', '12:20', '15:02'], extraManual: 10 }, S, F);
  assert.equal(c.extra, 10);
  assert.equal(c.extraAuto, 0);
});

test('diária pelos municípios configurados', () => {
  assert.ok(ehMunicipioDiaria('BAL. GAIVOTA / SOMBRIO', S));
  assert.ok(ehMunicipioDiaria('santa rosa do sul', S));
  assert.ok(ehMunicipioDiaria('Balneário Gaivota', S));
  assert.ok(ehMunicipioDiaria('BAL. ARROIO DO SILVA', S));
  assert.ok(!ehMunicipioDiaria('CRICIUMA', S));
});

test('mês de dezembro/2026 confere com a planilha', () => {
  const R = 'receber', C = 'compensar';
  const days = {
    '2026-12-01': { punches: ['07:55', '11:50', '12:20', '15:02'], extraManual: 10, destino: C },
    '2026-12-02': { punches: ['08:06', '12:01', '12:31', '17:27'], extraManual: 56, destino: C },
    '2026-12-03': { punches: ['08:13', '12:08', '12:39', '17:26'], destino: C },
    '2026-12-07': { punches: ['08:02', '11:57', '12:27', '17:13'], extraManual: 46, destino: C },
    '2026-12-08': { punches: ['07:57', '12:25', '12:55', '14:57'], extraManual: 28, destino: C },
    '2026-12-09': { punches: ['07:35', '11:41', '12:11', '17:12'], destino: R, municipio: 'BAL. GAIVOTA / SOMBRIO' },
    '2026-12-10': { punches: ['07:52', '12:15', '12:45', '17:24'], destino: R },
    '2026-12-11': { punches: ['08:01', '12:34', '13:04', '18:31'], destino: R, municipio: 'BAL. ARROIO DO SILVA' },
    '2026-12-12': { punches: ['06:35', '12:02', '12:32', '15:08'], destino: R },
    '2026-12-14': { punches: ['08:15', '12:10', '12:40', '16:00'], extraManual: 0 },
  };
  const r = resumoMes(2026, 12, days, S);
  // Planilha: 15:14 e 3:02. Pela regra por período (4h + 4h, tolerância 5 min)
  // o dia 03 vira 0:47 (manhã 3:55 cai na tolerância; tarde 4:47), não 0:42.
  assert.equal(fmtMin(r.tot.extra), '15:19');
  assert.equal(fmtMin(r.tot.compensar), '3:07');
  assert.equal(r.tot.falta, 0);
  assert.equal(fmtMin(r.tot.h50), '12:12');        // soma de J14..J17
  assert.equal(r.tot.diarias, 2);
  assert.equal(r.valorHora, 41.75);
  // Com 12,9 h (valor da planilha) daria 724,62 e DSR 144,92
  assert.equal(Math.round(12.9 * S.valorHora50 * 100) / 100, 724.62);
});

test('documento atendido junta o digitado com os serviços fotografados', async () => {
  const { documentoDoDia } = await import('../js/calc.js');
  const d = {
    documento: 'NOTAS SR 8024081966',
    servicos: [
      { id: 'a', tipo: 'nota', numero: '70700123456' },
      { id: 'b', tipo: 'protocolo', numero: '8052000781' },
      { id: 'c', tipo: 'nota', numero: '8024081966' },
      { id: 'd', removido: true },
    ],
  };
  assert.equal(documentoDoDia(d), 'NOTAS SR 8024081966; NOTA 70700123456; PROTOCOLO 8052000781');
});

test('valores digitados com vírgula ou ponto', async () => {
  const { parseNum } = await import('../js/calc.js');
  assert.equal(parseNum('6.391,23'), 6391.23);
  assert.equal(parseNum('6391.23'), 6391.23);
  assert.equal(parseNum('56,172'), 56.172);
  assert.equal(parseNum('R$ 78'), 78);
  assert.equal(parseNum(''), null);
  assert.ok(Number.isNaN(parseNum('abc')));
});

test('hora 50%/100% em branco é calculada pelo salário', async () => {
  const { valoresHora } = await import('../js/calc.js');
  const v = valoresHora({ salarioBase: 6391.23, periculosidade: 1958.64, divisor: 200, valorHora50: '', valorHora100: null });
  assert.equal(Math.round(v.hora * 100) / 100, 41.75);
  assert.equal(Math.round(v.v50 * 100) / 100, 62.62);
  assert.equal(Math.round(v.v100 * 100) / 100, 83.5);
  assert.ok(v.auto50 && v.auto100);
  const fixo = valoresHora({ salarioBase: 6391.23, periculosidade: 1958.64, divisor: 200, valorHora50: 56.172, valorHora100: 83.5 });
  assert.equal(fixo.v50, 56.172);
  assert.ok(!fixo.auto50);
});

test('diária: um serviço em município da lista conta 1 diária no dia', () => {
  const dia = {
    punches: ['11:40', '11:54', '12:40', '13:23'],
    municipio: 'MARACAJA',
    servicos: [
      { id: 'a', municipio: 'MARACAJA' },
      { id: 'b', municipio: 'SOMBRIO' },
      { id: 'c', municipio: 'BAL. GAIVOTA' },
    ],
  };
  const c = calcDia('2026-12-14', dia, S, F);
  assert.equal(c.diaria, true);
  assert.equal(c.municipioDiaria, 'SOMBRIO');
  const r = resumoMes(2026, 12, { '2026-12-14': dia }, S);
  assert.equal(r.tot.diarias, 1);
  assert.equal(r.valorDiarias, 78);
});

test('diária: serviço removido ou fora da lista não conta; marcação manual prevalece', () => {
  const dia = { municipio: 'CRICIUMA', servicos: [{ id: 'b', removido: true }, { id: 'c', municipio: 'MARACAJA' }] };
  assert.equal(calcDia('2026-12-14', dia, S, F).diaria, false);
  assert.equal(calcDia('2026-12-14', { ...dia, diaria: true }, S, F).diaria, true);
  const comSombrio = { ...dia, servicos: [{ id: 'd', municipio: 'Sombrio' }], diaria: false };
  assert.equal(calcDia('2026-12-14', comSombrio, S, F).diaria, false);
});

test('tolerância de 5 minutos por período (manhã 4h, tarde 4h)', () => {
  const dia = (p) => calcDia('2026-12-09', { punches: p }, S, F);
  // dentro da tolerância nos dois períodos: nada
  let c = dia(['08:00', '12:05', '13:00', '16:55']);
  assert.equal(c.extra, 0); assert.equal(c.falta, 0);
  // 6 min a mais de manhã conta inteiro
  c = dia(['08:00', '12:06', '13:00', '17:00']);
  assert.equal(c.extra, 6); assert.equal(c.falta, 0);
  // 6 min a menos à tarde vira hora a compensar
  c = dia(['08:00', '12:00', '13:00', '16:54']);
  assert.equal(c.extra, 0); assert.equal(c.falta, 6);
  // a menos de manhã e a mais à tarde: um período não compensa o outro
  c = dia(['08:20', '12:00', '13:00', '17:50']);
  assert.equal(c.extra, 50); assert.equal(c.falta, 20);
  c = dia(['08:30', '12:00', '13:00', '17:10']);
  assert.equal(c.extra, 10); assert.equal(c.falta, 30);
  // planilha dia 08: manhã +28, tarde curta
  c = dia(['07:57', '12:25', '12:55', '14:57']);
  assert.equal(c.extra, 28); assert.equal(c.falta, 118);
  // hora do almoço com só a manhã fechada: não acusa falta do dia inteiro
  c = calcDia('2026-12-09', { punches: ['08:00', '12:00'] }, S, F, toMin('12:30'));
  assert.equal(c.falta, 0); assert.equal(c.extra, 0);
  // manhã curta já fechada e tarde em andamento: a falta da manhã aparece
  c = calcDia('2026-12-09', { punches: ['08:30', '12:00', '13:00'] }, S, F, toMin('14:00'));
  assert.equal(c.falta, 30);
  // terceiro par (voltou à noite) é todo extra
  c = dia(['08:00', '12:00', '13:00', '17:00', '19:00', '20:00']);
  assert.equal(c.extra, 60);
  // um par só: compara com 8h
  c = dia(['08:00', '15:00']);
  assert.equal(c.falta, 60);
  // dia em andamento não acusa falta
  c = calcDia('2026-12-09', { punches: ['08:00', '12:00', '13:00'] }, S, F, toMin('14:00'));
  assert.equal(c.falta, 0);
  // extra à mão anula a falta
  c = calcDia('2026-12-09', { punches: ['08:00', '12:00', '13:00', '16:00'], extraManual: 0 }, S, F);
  assert.equal(c.falta, 0);
  // sábado continua tudo extra
  c = calcDia('2026-12-12', { punches: ['08:00', '10:00'] }, S, F);
  assert.equal(c.extra, 120); assert.equal(c.falta, 0);
});

test('relatório soma horas a menos e saldo do banco', () => {
  const days = {
    '2026-12-07': { punches: ['08:00', '12:00', '13:00', '17:40'], destino: 'compensar' },
    '2026-12-08': { punches: ['08:00', '12:00', '13:00', '16:00'] },
  };
  const r = resumoMes(2026, 12, days, S);
  assert.equal(r.tot.compensar, 40);
  assert.equal(r.tot.falta, 60);
  assert.equal(r.saldoBanco, -20);
});

test('ajustes antigos só com jornadaMin continuam funcionando', () => {
  const antigo = { ...S }; delete antigo.jornadaManha; delete antigo.jornadaTarde; delete antigo.tolerancia;
  const c = calcDia('2026-12-09', { punches: ['08:00', '12:00', '13:00', '17:30'] }, antigo, F);
  assert.equal(c.extra, 30);
});

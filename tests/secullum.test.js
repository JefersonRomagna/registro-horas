import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrairBatidas, juntarLeituras } from '../js/secullum.js';

const REF = new Date(2026, 11, 18, 10, 46);

test('lê a visão Resumido (horários fictícios)', () => {
  const txt = `10:46 © 77%
Cartão Ponto
Filtrar
Insira o Período
dez 4, 2026 - dez 18, 2026
Resumido Completo
Sexta-Feira, 18/12
08:21 - X • X - X • X - X • X - X
Quinta-Feira, 17/12 +07:51
08:08 - 12:04 • 12:35 - 16:30 • X - X • X - X
Quarta-Feira, 16/12 +08:46
08:17 - 12:12 * 12:42 - 17:33 • X - X
Domingo, 13/12
Nenhum ponto registrado
Sábado, 12/12
Nenhum ponto registrado`;
  const d = extrairBatidas(txt, REF);
  assert.deepEqual(d['2026-12-18'], ['08:21']);
  assert.deepEqual(d['2026-12-17'], ['08:08', '12:04', '12:35', '16:30']);
  assert.deepEqual(d['2026-12-16'], ['08:17', '12:12', '12:42', '17:33']);
  assert.deepEqual(d['2026-12-13'], []);
  assert.equal(Object.keys(d).includes('2026-12-04'), false);
});

test('lê a visão Completo e erros comuns do OCR', () => {
  const txt = `Data Entrada 1 Saída 1
15/12/2026 - Ter 07:45 11:45
14/12/2026 - Seg 08:18 12:17
13/12/2026 - Dom`;
  const d = extrairBatidas(txt, REF);
  assert.deepEqual(d['2026-12-15'], ['07:45', '11:45']);
  assert.deepEqual(d['2026-12-14'], ['08:18', '12:17']);
  const e = extrairBatidas('Terça-Feira, 15/12\n07:45 - 11.45 • 12;20 - 17:1O', REF);
  assert.deepEqual(e['2026-12-15'], ['07:45', '11:45', '12:20', '17:10']);
});

test('ano: dezembro lido em janeiro é do ano anterior', () => {
  const d = extrairBatidas('Quinta-Feira, 31/12\n08:00 - 12:00', new Date(2027, 0, 5));
  assert.deepEqual(d['2026-12-31'], ['08:00', '12:00']);
});

test('junta vários prints ficando com a leitura mais completa', () => {
  const r = juntarLeituras([{ '2026-12-17': ['08:08', '12:04'] }, { '2026-12-17': ['08:08', '12:04', '12:35', '16:30'], '2026-12-16': [] }]);
  assert.equal(r['2026-12-17'].length, 4);
  assert.deepEqual(r['2026-12-16'], []);
});

test('bolinha lida como "+" não é confundida com total', () => {
  const d = extrairBatidas('() Segunda-Feira, 14/12 +08:40\n08:16 - 12:15 + 12:47 - 17:28  X -X*X-X', REF);
  assert.deepEqual(d['2026-12-14'], ['08:16', '12:15', '12:47', '17:28']);
});

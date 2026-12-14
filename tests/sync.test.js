import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mesclar } from '../js/sync.js';

const S = { jornadaMin: 480 };

test('primeira sincronização: Drive vazio recebe tudo do aparelho', () => {
  const local = { days: { '2026-12-01': { punches: ['08:00'], updatedAt: 10 } }, settings: S, settingsUpdatedAt: 0 };
  const m = mesclar(local, null);
  assert.deepEqual(m.dados.days, local.days);
  assert.equal(m.mudouRemoto, true);
  assert.equal(m.mudouLocal, false);
});

test('celular e PC editaram dias diferentes: os dois ficam', () => {
  const celular = { days: { '2026-12-15': { punches: ['08:00', '12:00'], updatedAt: 100 } }, settings: S };
  const drive = { days: { '2026-12-14': { punches: ['07:50'], justificativa: 'PC', updatedAt: 90 } }, settings: S };
  const m = mesclar(celular, drive);
  assert.deepEqual(Object.keys(m.dados.days).sort(), ['2026-12-14', '2026-12-15']);
  assert.equal(m.mudouLocal, true);
  assert.equal(m.mudouRemoto, true);
});

test('mesmo dia editado nos dois: vale o mais recente', () => {
  const local = { days: { d: { punches: ['08:00'], updatedAt: 200 } }, settings: S };
  const remoto = { days: { d: { punches: ['07:00'], updatedAt: 100 } }, settings: S };
  assert.deepEqual(mesclar(local, remoto).dados.days.d.punches, ['08:00']);
  remoto.days.d.updatedAt = 300;
  const m = mesclar(local, remoto);
  assert.deepEqual(m.dados.days.d.punches, ['07:00']);
  assert.equal(m.mudouLocal, true);
  assert.equal(m.mudouRemoto, false);
});

test('dia limpo em um aparelho também é limpo no outro', () => {
  const local = { days: { d: { punches: [], updatedAt: 500 } }, settings: S };
  const remoto = { days: { d: { punches: ['08:00', '17:00'], updatedAt: 100 } }, settings: S };
  assert.deepEqual(mesclar(local, remoto).dados.days.d.punches, []);
});

test('nada mudou: não envia nem altera', () => {
  const dia = { punches: ['08:00'], updatedAt: 1 };
  const m = mesclar({ days: { d: dia }, settings: S, settingsUpdatedAt: 5 }, { days: { d: dia }, settings: S, settingsUpdatedAt: 5 });
  assert.equal(m.mudouLocal, false);
  assert.equal(m.mudouRemoto, false);
});

test('ajustes: vale o salvo por último', () => {
  const local = { days: {}, settings: { valorDiaria: 78 }, settingsUpdatedAt: 10 };
  const remoto = { days: {}, settings: { valorDiaria: 90 }, settingsUpdatedAt: 20 };
  assert.equal(mesclar(local, remoto).dados.settings.valorDiaria, 90);
  local.settingsUpdatedAt = 30;
  const m = mesclar(local, remoto);
  assert.equal(m.dados.settings.valorDiaria, 78);
  assert.equal(m.mudouRemoto, true);
});

test('serviços do mesmo dia são juntados um a um', () => {
  const celular = { days: { d: { punches: ['08:00'], updatedAt: 100, servicos: [{ id: 'a', hora: '09:00', numero: '1', updatedAt: 100 }] } }, settings: S };
  const pc = { days: { d: { punches: ['08:00'], justificativa: 'PC', updatedAt: 200, servicos: [{ id: 'b', hora: '10:00', numero: '2', updatedAt: 150 }] } }, settings: S };
  const m = mesclar(celular, pc);
  const d = m.dados.days.d;
  assert.equal(d.justificativa, 'PC');
  assert.deepEqual(d.servicos.map((s) => s.id), ['a', 'b']);
  assert.equal(m.mudouLocal, true);
  assert.equal(m.mudouRemoto, true);
});

test('serviço removido num aparelho é removido no outro', () => {
  const a = { days: { d: { updatedAt: 300, servicos: [{ id: 'a', removido: true, updatedAt: 300 }] } }, settings: S };
  const b = { days: { d: { updatedAt: 100, servicos: [{ id: 'a', numero: '1', updatedAt: 100 }] } }, settings: S };
  assert.equal(mesclar(a, b).dados.days.d.servicos[0].removido, true);
});

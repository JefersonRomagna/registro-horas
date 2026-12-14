// Backup completo (batidas, serviços, ajustes e fotos) em um arquivo .json,
// restauração (juntar ou substituir) e limpeza de todos os dados.
import { db, substituirDados } from './store.js';
import { listarFotos, salvarFoto, limparFotos } from './fotos.js';
import { mesclar } from './mesclar.js';

const blobParaDataUrl = (blob) => new Promise((ok, erro) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => erro(r.error);
  r.readAsDataURL(blob);
});

async function dataUrlParaBlob(url) {
  return (await fetch(url)).blob();
}

// Monta o arquivo aos pedaços, para não juntar tudo num único texto gigante.
export async function gerarBackup() {
  const fotos = await listarFotos();
  const cabecalho = {
    app: 'registro-horas',
    versao: 2,
    exportadoEm: new Date().toISOString(),
    settings: db.settings,
    settingsUpdatedAt: db.settingsUpdatedAt,
    days: db.days,
  };
  const partes = [JSON.stringify(cabecalho).slice(0, -1), ',"fotos":{'];
  for (let i = 0; i < fotos.length; i++) {
    const { id, blob } = fotos[i];
    partes.push(`${i ? ',' : ''}${JSON.stringify(id)}:${JSON.stringify(await blobParaDataUrl(blob))}`);
  }
  partes.push('}}');
  return { blob: new Blob(partes, { type: 'application/json' }), fotos: fotos.length, dias: Object.keys(db.days).length };
}

export async function lerBackup(arquivo) {
  let dados;
  try { dados = JSON.parse(await arquivo.text()); } catch { throw new Error('Este arquivo não é um backup do Registro de Horas.'); }
  if (!dados || dados.app !== 'registro-horas' || !dados.days) throw new Error('Este arquivo não é um backup do Registro de Horas.');
  const dias = Object.values(dados.days).filter((d) => (d.punches || []).length || (d.servicos || []).some((s) => !s.removido)).length;
  return { dados, dias, fotos: Object.keys(dados.fotos || {}).length, exportadoEm: dados.exportadoEm };
}

async function gravarFotos(fotos = {}) {
  for (const [id, url] of Object.entries(fotos)) await salvarFoto(id, await dataUrlParaBlob(url));
}

// modo 'substituir': o aparelho fica igual ao backup.
// modo 'juntar': mantém o que já existe; num mesmo dia vale a edição mais recente.
export async function restaurarBackup(dados, modo) {
  if (modo === 'substituir') {
    await limparFotos();
    await gravarFotos(dados.fotos);
    substituirDados({ days: dados.days, settings: dados.settings || db.settings, settingsUpdatedAt: dados.settingsUpdatedAt || Date.now() });
    return;
  }
  await gravarFotos(dados.fotos);
  const m = mesclar(db, { days: dados.days, settings: dados.settings, settingsUpdatedAt: dados.settingsUpdatedAt || 0 });
  substituirDados(m.dados);
}

// Apaga batidas, serviços e fotos. Os Ajustes (salário, valores, municípios) ficam.
export async function apagarTudo() {
  await limparFotos();
  substituirDados({ days: {}, settings: db.settings, settingsUpdatedAt: db.settingsUpdatedAt });
}

// Tela de serviços: fotografar o documento, ler os campos, conferir e salvar.
import { getDay, salvarServico, removerServico } from './store.js';
import { servicosAtivos, ROTULO_TIPO } from './calc.js';
import { salvarFoto, lerFoto, apagarFoto, novoId, prepararImagem } from './fotos.js';
import { lerDocumento } from './ocr.js';
import { TIPOS } from './extrair.js';
import * as drive from './drive.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CAMPOS = ['tipo', 'numero', 'cliente', 'instalacao', 'endereco', 'municipio', 'obs', 'titulo'];

let ctx;
let atual = null; // { key, servico, arquivo, blob, graus, leitura, mexidos:Set }
const urlsLista = new Set();

export function iniciarServicos(c) {
  ctx = c;
  const form = $('#form-servico');
  let destinoFoto = null;

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-foto]');
    if (!b) return;
    const modo = b.dataset.foto;
    destinoFoto = modo === 'galeria-dia' ? ctx.diaAtual() : ctx.hojeKey();
    $(modo === 'camera' ? '#arq-foto-camera' : '#arq-foto').click();
  });
  for (const sel of ['#arq-foto-camera', '#arq-foto']) {
    $(sel).addEventListener('change', (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f) abrirNovo(f, destinoFoto || ctx.hojeKey());
    });
  }

  form.addEventListener('input', (e) => {
    if (!atual || !e.target.name) return;
    atual.mexidos.add(e.target.name);
    e.target.closest('label')?.classList.remove('conferir');
  });
  $('#btn-srv-girar').addEventListener('click', () => {
    if (!atual?.arquivo && !atual?.blob) return;
    atual.graus = ((atual.graus || 0) + 90) % 360;
    ler(atual.graus);
  });
  $('#btn-srv-remover').addEventListener('click', async () => {
    if (!atual?.servico) return;
    if (!confirm('Remover este serviço e a foto?')) return;
    removerServico(atual.key, atual.servico.id);
    if (atual.servico.fotoId) await apagarFoto(atual.servico.fotoId).catch(() => {});
    fechar();
    ctx.aviso('Serviço removido');
    ctx.render();
  });
  form.addEventListener('submit', async (e) => {
    if (e.submitter?.value === 'cancelar') { fechar(); return; }
    e.preventDefault();
    if (!form.reportValidity()) return;
    await salvar();
  });
  $('#dlg-servico').addEventListener('close', limparPreview);
}

function preencher(dados, { soNaoMexidos = false } = {}) {
  const f = $('#form-servico');
  for (const k of CAMPOS) {
    if (dados[k] == null) continue;
    if (soNaoMexidos && atual.mexidos.has(k)) continue;
    f[k].value = dados[k];
  }
}

function marcarConferir(avisos = []) {
  $$('#form-servico label[data-campo]').forEach((l) => {
    l.classList.toggle('conferir', avisos.includes(l.dataset.campo) && !atual.mexidos.has(l.dataset.campo));
  });
}

function status(html) { $('#srv-status').innerHTML = html; }

let previewUrl;
function mostrarImagem(blob) {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = blob ? URL.createObjectURL(blob) : '';
  $('#srv-img').src = previewUrl;
  $('#srv-img').hidden = !blob;
}
function limparPreview() { mostrarImagem(null); atual = null; }
function fechar() { if ($('#dlg-servico').open) $('#dlg-servico').close(); }

function abrirDialogo(key, servico) {
  const f = $('#form-servico');
  f.reset();
  marcarConferir([]);
  f.dia.value = key;
  $('#srv-titulo').textContent = servico ? 'Serviço' : 'Novo serviço';
  $('#btn-srv-remover').hidden = !servico;
  status(servico ? '' : 'Preparando a foto…');
  if (!$('#dlg-servico').open) $('#dlg-servico').showModal();
}

async function abrirNovo(arquivo, key) {
  atual = { key, servico: null, arquivo, blob: null, graus: 0, mexidos: new Set(), leitura: 0 };
  abrirDialogo(key, null);
  const f = $('#form-servico');
  f.hora.value = key === ctx.hojeKey() ? ctx.agoraHHMM() : '';
  try {
    atual.blob = await prepararImagem(arquivo, { max: 1600 });
    mostrarImagem(atual.blob);
  } catch (e) {
    status('Não consegui abrir esta imagem.');
    return;
  }
  ler(null);
}

// Roda o OCR. graus = null tenta achar a rotação certa sozinho.
async function ler(graus) {
  const meu = ++atual.leitura;
  const fonte = atual.arquivo || atual.blob;
  status('Lendo o documento… <div class="barra"><i></i></div>');
  if (graus != null) {
    const girada = await prepararImagem(fonte, { max: 1600, graus });
    if (meu !== atual?.leitura) return;
    mostrarImagem(girada);
  }
  try {
    const r = await lerDocumento(fonte, {
      graus,
      progresso: ({ etapa, total, p }) => {
        if (meu !== atual?.leitura) return;
        const barra = $('#srv-status .barra i');
        if (barra) barra.style.width = `${Math.round(((etapa - 1 + p) / total) * 100)}%`;
      },
    });
    if (!atual || meu !== atual.leitura) return;
    atual.graus = r.graus;
    if (r.graus && graus == null) mostrarImagem(await prepararImagem(fonte, { max: 1600, graus: r.graus }));
    const pronta = await prepararImagem(fonte, { max: 1600, graus: r.graus });
    if (!atual || meu !== atual.leitura) return;
    atual.blob = pronta;
    const c = r.campos;
    preencher({ ...c, tipo: c.tipo }, { soNaoMexidos: true });
    marcarConferir(c.avisos);
    if (r.pts === 0) status('Não consegui ler os campos. Tente “Girar e ler de novo”, tire outra foto mais de perto, ou preencha à mão.');
    else status(`Li ${r.pts} de 5 campos (${esc(TIPOS[c.tipo])}). <b>Confira antes de salvar.</b>`);
  } catch (e) {
    console.error(e);
    if (meu === atual?.leitura) status('Erro ao ler o documento: ' + esc(e.message) + '. Preencha à mão.');
  }
}

async function abrirExistente(key, servico) {
  atual = { key, servico, arquivo: null, blob: null, graus: 0, mexidos: new Set(CAMPOS), leitura: 0 };
  abrirDialogo(key, servico);
  const f = $('#form-servico');
  preencher(servico);
  f.hora.value = servico.hora || '';
  status('');
  mostrarImagem(null);
  const blob = await obterFoto(servico);
  if (atual?.servico !== servico) return;
  if (blob) { atual.blob = blob; mostrarImagem(blob); }
  else status(servico.fotoDrive ? 'Foto no Google Drive: conecte-se para ver.' : 'Sem foto neste aparelho.');
}

// Foto do aparelho; se não estiver aqui, busca no Drive (quando conectado).
async function obterFoto(s) {
  if (!s.fotoId) return null;
  let blob = await lerFoto(s.fotoId).catch(() => null);
  if (!blob && s.fotoDrive && navigator.onLine && drive.temTokenValido()) {
    try { blob = await drive.baixarFoto(s.fotoDrive); await salvarFoto(s.fotoId, blob); } catch { blob = null; }
  }
  return blob;
}

async function salvar() {
  const f = $('#form-servico');
  const s = atual.servico;
  const novoKey = f.dia.value;
  const dados = Object.fromEntries(CAMPOS.map((k) => [k, f[k].value.trim()]));
  let fotoId = s?.fotoId;
  let fotoDrive = s?.fotoDrive;
  const fotoNova = atual.arquivo && atual.blob;
  if (fotoNova || (atual.blob && atual.graus && s)) {
    fotoId = fotoId || novoId();
    await salvarFoto(fotoId, atual.blob);
    fotoDrive = undefined; // foto nova ou girada: enviar de novo
  }
  const servico = { id: s?.id || novoId(), ...dados, hora: f.hora.value, fotoId, fotoDrive };
  if (s && novoKey !== atual.key) removerServico(atual.key, s.id);
  if (s && novoKey !== atual.key) servico.id = novoId();
  salvarServico(novoKey, servico);
  fechar();
  ctx.aviso('Serviço salvo');
  ctx.render();
}

// Cartões de serviços de um dia, com miniatura da foto.
export function renderLista(el, key) {
  urlsLista.forEach((u) => URL.revokeObjectURL(u));
  urlsLista.clear();
  const lista = servicosAtivos(getDay(key));
  if (!lista.length) { el.innerHTML = '<p class="dica">Nenhum serviço registrado.</p>'; return; }
  el.innerHTML = lista.map((s) => `<button type="button" class="servico" data-servico="${esc(s.id)}">
      <span class="sem-foto" data-thumb="${esc(s.fotoId || '')}">📄</span>
      <span><b>${esc(s.hora || '')} · ${esc(ROTULO_TIPO[s.tipo] || 'DOC')} ${esc(s.numero || 's/ nº')}</b>
      <small>${esc([s.cliente, s.instalacao && 'Inst. ' + s.instalacao].filter(Boolean).join(' · '))}</small>
      <small>${esc([s.endereco, s.municipio].filter(Boolean).join(' · '))}</small>
      ${s.obs ? `<small>${esc(s.obs)}</small>` : ''}</span></button>`).join('');
  el.onclick = (e) => {
    const b = e.target.closest('[data-servico]');
    if (!b) return;
    const s = servicosAtivos(getDay(key)).find((x) => x.id === b.dataset.servico);
    if (s) abrirExistente(key, s);
  };
  $$('[data-thumb]', el).forEach(async (span) => {
    const id = span.dataset.thumb;
    if (!id) return;
    const blob = await lerFoto(id).catch(() => null);
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    urlsLista.add(u);
    const img = document.createElement('img');
    img.src = u; img.alt = '';
    span.replaceWith(img);
  });
}

// Envia ao Drive as fotos que ainda não foram. Chamado pela sincronização.
export async function enviarFotosPendentes(db) {
  let n = 0;
  for (const [key, dia] of Object.entries(db.days)) {
    for (const s of servicosAtivos(dia)) {
      if (!s.fotoId || s.fotoDrive) continue;
      const blob = await lerFoto(s.fotoId).catch(() => null);
      if (!blob) continue;
      const id = await drive.enviarFoto(blob, `${key}_${(s.hora || '').replace(':', 'h')}_${s.tipo}_${s.numero || s.id}.jpg`);
      salvarServico(key, { ...s, fotoDrive: id });
      n++;
    }
  }
  return n;
}

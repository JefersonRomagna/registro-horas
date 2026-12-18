// Contas e sincronização com o Supabase (banco na nuvem), direto pela API REST.
// Cada usuário só lê e grava os próprios dados (regras RLS em supabase/schema.sql).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { db, save, gravarDiaRemoto, gravarAjustesRemotos, zerarLocal } from './store.js';
import { juntarDia } from './mesclar.js';
import { servicosAtivos } from './calc.js';
import { lerFoto, salvarFoto, limparFotos } from './fotos.js';

const K_SESSAO = 'registro-horas.sessao';
const K_ESTADO = 'registro-horas.nuvem';
const URL_APP = () => location.origin + location.pathname;

// Permite apontar para outro projeto (testes) sem mudar o código.
function conf() {
  try {
    const o = JSON.parse(localStorage.getItem('registro-horas.supabase') || 'null');
    if (o && o.url && o.key) return { url: o.url.replace(/\/$/, ''), key: o.key };
  } catch { /* usa o padrão */ }
  return { url: SUPABASE_URL.replace(/\/$/, ''), key: SUPABASE_KEY };
}
export const configurado = () => !!(conf().url && conf().key);

// ---------- Estado local da sincronização ----------
function ler(k, padrao) { try { return JSON.parse(localStorage.getItem(k)) ?? padrao; } catch { return padrao; } }
const estado = () => ({ pendentes: {}, ajustesPendente: false, cursor: null, fotosEnviadas: [], dono: null, ultima: null, ...ler(K_ESTADO, {}) });
function gravarEstado(mudanca) { localStorage.setItem(K_ESTADO, JSON.stringify({ ...estado(), ...mudanca })); }
export const ultimaSincronizacao = () => estado().ultima;
export const temPendencias = () => Object.keys(estado().pendentes).length > 0 || estado().ajustesPendente;

// Chamado pelo app a cada alteração local.
export function marcarPendente(ev) {
  const e = estado();
  if (ev.tipo === 'dia') e.pendentes[ev.key] = true;
  if (ev.tipo === 'ajustes') e.ajustesPendente = true;
  gravarEstado(e);
}

// ---------- Sessão ----------
export const sessao = () => ler(K_SESSAO, null);
export const usuario = () => sessao()?.user || null;
function gravarSessao(r) {
  const s = {
    access_token: r.access_token,
    refresh_token: r.refresh_token,
    expira: Date.now() + (Number(r.expires_in) || 3600) * 1000,
    user: { id: r.user.id, email: r.user.email },
  };
  localStorage.setItem(K_SESSAO, JSON.stringify(s));
  return s;
}

export class SemSessao extends Error {}

const TRADUCAO = [
  [/invalid login credentials/i, 'E-mail ou senha incorretos.'],
  [/email not confirmed/i, 'Confirme o e-mail pelo link que enviamos antes de entrar.'],
  [/already registered|already been registered|user already exists/i, 'Este e-mail já tem conta. Use "Entrar".'],
  [/password should be at least|weak password/i, 'A senha precisa ter pelo menos 6 caracteres.'],
  [/rate limit|too many/i, 'Muitas tentativas. Espere alguns minutos e tente de novo.'],
  [/unable to validate email|invalid email|email address .* is invalid/i, 'E-mail inválido.'],
  [/signups not allowed/i, 'A criação de contas está desativada neste projeto.'],
];
function traduzir(msg) {
  for (const [re, t] of TRADUCAO) if (re.test(msg)) return t;
  return msg;
}

async function chamar(caminho, { metodo = 'GET', corpo, token, cabecalhos = {}, tipo = 'json' } = {}) {
  const { url, key } = conf();
  if (!url) throw new Error('Sincronização não configurada.');
  const h = { apikey: key, ...cabecalhos };
  if (token) h.Authorization = `Bearer ${token}`;
  let body = corpo;
  if (corpo !== undefined && !(corpo instanceof Blob)) { h['Content-Type'] = 'application/json'; body = JSON.stringify(corpo); }
  let r;
  try {
    r = await fetch(url + caminho, { method: metodo, headers: h, body });
  } catch {
    throw new Error('Sem conexão com o servidor.');
  }
  if (!r.ok) {
    let msg = `Erro ${r.status}`;
    try { const j = await r.json(); msg = j.error_description || j.msg || j.message || j.error || msg; } catch { /* sem corpo */ }
    const e = new Error(traduzir(String(msg)));
    e.status = r.status;
    throw e;
  }
  if (tipo === 'blob') return r.blob();
  if (r.status === 204) return null;
  const txt = await r.text();
  return txt ? JSON.parse(txt) : null;
}

async function token() {
  const s = sessao();
  if (!s) throw new SemSessao('Entre na sua conta para sincronizar.');
  if (s.expira - 60_000 > Date.now()) return s.access_token;
  try {
    const r = await chamar('/auth/v1/token?grant_type=refresh_token', { metodo: 'POST', corpo: { refresh_token: s.refresh_token } });
    return gravarSessao(r).access_token;
  } catch (e) {
    if (e.status === 400 || e.status === 401 || e.status === 403) {
      localStorage.removeItem(K_SESSAO);
      throw new SemSessao('Sua sessão expirou. Entre de novo.');
    }
    throw e;
  }
}

const api = async (caminho, op = {}) => chamar(caminho, { ...op, token: await token() });

// Se o aparelho tem dados de outra conta, devolve o e-mail dela (para perguntar antes de entrar).
export function donoDiferente(userId) {
  const e = estado();
  return e.dono && e.dono.id !== userId ? e.dono.email : null;
}

// Troca de conta: esquece os dados locais da conta anterior.
export async function esquecerDadosLocais() {
  zerarLocal();
  await limparFotos();
  localStorage.removeItem(K_ESTADO);
}

function aposEntrar(s) {
  const e = estado();
  if (!e.dono) {
    // Primeira conta neste aparelho: o que já está aqui sobe para a conta.
    const pend = {};
    Object.keys(db.days).forEach((k) => { pend[k] = true; });
    gravarEstado({ dono: { id: s.user.id, email: s.user.email }, pendentes: pend, ajustesPendente: true, cursor: null });
  }
  return s.user;
}

export async function entrar(email, senha) {
  const r = await chamar('/auth/v1/token?grant_type=password', { metodo: 'POST', corpo: { email: email.trim(), password: senha } });
  const outro = donoDiferente(r.user.id);
  return { usuario: r.user, outro, confirmar: () => aposEntrar(gravarSessao(r)) };
}

export async function criarConta(email, senha) {
  const r = await chamar(`/auth/v1/signup?redirect_to=${encodeURIComponent(URL_APP())}`, { metodo: 'POST', corpo: { email: email.trim(), password: senha } });
  if (r && r.access_token) return { logado: true, outro: donoDiferente(r.user.id), confirmar: () => aposEntrar(gravarSessao(r)) };
  return { logado: false };
}

export async function esqueciSenha(email) {
  await chamar(`/auth/v1/recover?redirect_to=${encodeURIComponent(URL_APP())}`, { metodo: 'POST', corpo: { email: email.trim() } });
}

export async function trocarSenha(nova) {
  await api('/auth/v1/user', { metodo: 'PUT', corpo: { password: nova } });
}

export async function sair() {
  try { await api('/auth/v1/logout', { metodo: 'POST' }); } catch { /* sai mesmo assim */ }
  localStorage.removeItem(K_SESSAO);
}

// Volta do link do e-mail (confirmação de cadastro ou troca de senha):
// a sessão vem no endereço (#access_token=...&type=...).
export async function lerRetornoDoEmail() {
  if (!location.hash.includes('access_token') && !location.hash.includes('error')) return null;
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);
  if (p.get('error')) return { erro: traduzir(p.get('error_description') || p.get('error')) };
  const access = p.get('access_token');
  const user = await chamar('/auth/v1/user', { token: access });
  const r = { access_token: access, refresh_token: p.get('refresh_token'), expires_in: p.get('expires_in'), user };
  const outro = donoDiferente(user.id);
  return { tipo: p.get('type'), usuario: user, outro, confirmar: () => aposEntrar(gravarSessao(r)) };
}

// ---------- Fotos ----------
const caminhoFoto = (uid, id) => `${uid}/${encodeURIComponent(id)}.jpg`;

async function enviarFoto(uid, id, blob) {
  await api(`/storage/v1/object/fotos/${caminhoFoto(uid, id)}`, {
    metodo: 'POST', corpo: blob, cabecalhos: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true' },
  });
}

async function baixarFoto(uid, id) {
  return api(`/storage/v1/object/authenticated/fotos/${caminhoFoto(uid, id)}`, { tipo: 'blob' });
}

// Foto que não está neste aparelho: busca na nuvem (se estiver logado e online).
export async function buscarFoto(id) {
  const u = usuario();
  if (!u || !navigator.onLine) return null;
  try {
    const blob = await baixarFoto(u.id, id);
    await salvarFoto(id, blob);
    const e = estado();
    if (!e.fotosEnviadas.includes(id)) gravarEstado({ fotosEnviadas: [...e.fotosEnviadas, id] });
    return blob;
  } catch { return null; }
}

export async function apagarFotosDaNuvem() {
  const u = usuario();
  if (!u) return;
  for (;;) {
    const lista = await api('/storage/v1/object/list/fotos', { metodo: 'POST', corpo: { prefix: `${u.id}/`, limit: 100, offset: 0 } });
    const nomes = (lista || []).filter((o) => o.name).map((o) => `${u.id}/${o.name}`);
    if (!nomes.length) break;
    await api('/storage/v1/object/fotos', { metodo: 'DELETE', corpo: { prefixes: nomes } });
    if (nomes.length < 100) break;
  }
  gravarEstado({ fotosEnviadas: [] });
}

// Quanto a conta ocupa no Supabase: dias (texto) e fotos (Storage).
export async function usoNuvem() {
  const u = usuario();
  if (!u) throw new SemSessao('Entre na sua conta para ver o uso na nuvem.');
  const dias = (await api('/rest/v1/dias?select=dados')) || [];
  const bytesDias = dias.reduce((t, r) => t + new Blob([JSON.stringify(r.dados)]).size, 0);
  let fotos = 0, bytesFotos = 0;
  for (let offset = 0; ; offset += 1000) {
    const lista = (await api('/storage/v1/object/list/fotos', {
      metodo: 'POST', corpo: { prefix: `${u.id}/`, limit: 1000, offset },
    })) || [];
    for (const o of lista) {
      if (!o.name || !o.id) continue; // pastas não têm id
      fotos++;
      bytesFotos += Number(o.metadata?.size) || 0;
    }
    if (lista.length < 1000) break;
  }
  return { dias: dias.length, bytesDias, fotos, bytesFotos };
}

// ---------- Sincronização ----------
let rodando = null;

// Sobe o que mudou aqui, baixa o que mudou nos outros aparelhos e junta.
// Devolve { baixados } (dias que mudaram neste aparelho).
export function sincronizar() {
  if (!rodando) rodando = executar().finally(() => { rodando = null; });
  return rodando;
}

async function executar() {
  const u = usuario();
  if (!u) throw new SemSessao('Entre na sua conta para sincronizar.');
  await token();
  const ini = estado();

  // 1. Fotos novas deste aparelho
  const enviadas = new Set(ini.fotosEnviadas);
  for (const dia of Object.values(db.days)) {
    for (const s of servicosAtivos(dia)) {
      if (!s.fotoId || enviadas.has(s.fotoId)) continue;
      const blob = await lerFoto(s.fotoId).catch(() => null);
      if (!blob) continue;
      await enviarFoto(u.id, s.fotoId, blob);
      enviadas.add(s.fotoId);
      gravarEstado({ fotosEnviadas: [...enviadas] });
    }
  }

  // 2. Dias que mudaram na nuvem desde a última vez (com 2 min de folga)
  let filtro = '';
  if (ini.cursor) filtro = `&alterado_em=gt.${encodeURIComponent(new Date(new Date(ini.cursor).getTime() - 120_000).toISOString())}`;
  const linhas = (await api(`/rest/v1/dias?select=dia,dados,updated_at,alterado_em&order=alterado_em.asc${filtro}`)) || [];
  let cursor = ini.cursor;
  const pend = { ...estado().pendentes };
  let baixados = 0;
  for (const l of linhas) {
    if (!cursor || l.alterado_em > cursor) cursor = l.alterado_em;
    const remoto = { ...l.dados, updatedAt: Number(l.updated_at) || 0 };
    const local = db.days[l.dia];
    const junto = local ? juntarDia(local, remoto) : remoto;
    if (JSON.stringify(junto) !== JSON.stringify(local)) { gravarDiaRemoto(l.dia, junto); baixados++; }
    if (JSON.stringify(junto) !== JSON.stringify(remoto)) pend[l.dia] = true;
  }
  if (baixados) save();
  gravarEstado({ pendentes: pend });

  // 3. Sobe os dias pendentes (já juntados com a nuvem)
  const chaves = Object.keys(pend).filter((k) => db.days[k]);
  for (let i = 0; i < chaves.length; i += 200) {
    const lote = chaves.slice(i, i + 200);
    const enviadosAgora = lote.map((k) => ({ k, updatedAt: db.days[k].updatedAt || 0 }));
    await api('/rest/v1/dias?on_conflict=user_id,dia', {
      metodo: 'POST',
      cabecalhos: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      corpo: lote.map((k) => {
        const { updatedAt, ...dados } = db.days[k];
        return { user_id: u.id, dia: k, dados, updated_at: updatedAt || 0 };
      }),
    });
    // Só tira da fila o que não foi alterado de novo durante o envio.
    const atual = estado().pendentes;
    for (const { k, updatedAt } of enviadosAgora) if ((db.days[k]?.updatedAt || 0) === updatedAt) delete atual[k];
    gravarEstado({ pendentes: atual });
  }

  // 4. Ajustes (vale o salvo por último)
  const [aj] = (await api('/rest/v1/ajustes?select=dados,updated_at')) || [];
  const remotoAt = aj ? Number(aj.updated_at) || 0 : 0;
  if (aj && remotoAt > (db.settingsUpdatedAt || 0)) {
    gravarAjustesRemotos(aj.dados, remotoAt);
    baixados++;
    gravarEstado({ ajustesPendente: false });
  } else if (estado().ajustesPendente || !aj || (db.settingsUpdatedAt || 0) > remotoAt) {
    await api('/rest/v1/ajustes?on_conflict=user_id', {
      metodo: 'POST',
      cabecalhos: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      corpo: [{ user_id: u.id, dados: db.settings, updated_at: db.settingsUpdatedAt || Date.now() }],
    });
    gravarEstado({ ajustesPendente: false });
  }

  // 5. Fotos dos últimos 45 dias que ainda não estão aqui (as mais antigas vêm quando forem abertas)
  const limite = new Date(Date.now() - 45 * 86400_000).toISOString().slice(0, 10);
  for (const [k, dia] of Object.entries(db.days)) {
    if (k < limite) continue;
    for (const s of servicosAtivos(dia)) {
      if (!s.fotoId) continue;
      if (await lerFoto(s.fotoId).catch(() => null)) continue;
      try {
        await salvarFoto(s.fotoId, await baixarFoto(u.id, s.fotoId));
        enviadas.add(s.fotoId);
      } catch { /* foto ainda não subiu do outro aparelho */ }
    }
  }

  gravarEstado({ cursor, ultima: Date.now(), fotosEnviadas: [...enviadas], dono: { id: u.id, email: u.email } });
  return { baixados };
}

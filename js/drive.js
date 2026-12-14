// Login com Google e leitura/gravação no Google Drive, direto do navegador.
// Usa a permissão "drive.file": o app só enxerga os arquivos que ele mesmo criou.
import { GOOGLE_CLIENT_ID } from './config.js';

const ESCOPO = 'https://www.googleapis.com/auth/drive.file';
const PASTA = 'Registro de Horas';
const ARQUIVO = 'registro-horas-dados.json';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const K_TOKEN = 'registro-horas.google-token';
const K_IDS = 'registro-horas.drive-ids';
const K_CLIENT = 'registro-horas.client-id';
const K_EMAIL = 'registro-horas.google-email';

export const clientId = () => localStorage.getItem(K_CLIENT) || GOOGLE_CLIENT_ID;
export const setClientId = (v) => (v ? localStorage.setItem(K_CLIENT, v.trim()) : localStorage.removeItem(K_CLIENT));
export const emailConectado = () => localStorage.getItem(K_EMAIL) || '';
export const conectado = () => !!localStorage.getItem(K_EMAIL);

function tokenSalvo() {
  try {
    const t = JSON.parse(localStorage.getItem(K_TOKEN) || 'null');
    return t && t.exp > Date.now() + 60_000 ? t.token : null;
  } catch { return null; }
}
export const temTokenValido = () => !!tokenSalvo();

let gis;
function carregarGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!gis) {
    gis = new Promise((ok, erro) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.onload = ok;
      s.onerror = () => { gis = null; erro(new Error('Não consegui carregar o login do Google. Verifique a internet.')); };
      document.head.appendChild(s);
    });
  }
  return gis;
}

// Pede um token ao Google. Precisa ser chamado a partir de um toque do usuário,
// porque abre uma janela do Google (na primeira vez, para escolher a conta e autorizar).
export async function entrar({ trocarConta = false } = {}) {
  if (!clientId()) throw new Error('Falta configurar o Client ID do Google em Ajustes.');
  await carregarGis();
  const token = await new Promise((ok, erro) => {
    const cliente = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId(),
      scope: `${ESCOPO} email`,
      prompt: trocarConta ? 'select_account' : '',
      login_hint: emailConectado() || undefined,
      callback: (r) => (r.error ? erro(new Error(r.error_description || r.error)) : ok(r)),
      error_callback: (e) => erro(new Error(e.type === 'popup_closed' ? 'Login cancelado.' : (e.message || e.type))),
    });
    cliente.requestAccessToken();
  });
  localStorage.setItem(K_TOKEN, JSON.stringify({ token: token.access_token, exp: Date.now() + token.expires_in * 1000 }));
  if (!emailConectado() || trocarConta) {
    try {
      const u = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${token.access_token}` } }).then((r) => r.json());
      localStorage.setItem(K_EMAIL, u.email || 'conta Google');
    } catch { localStorage.setItem(K_EMAIL, 'conta Google'); }
  }
  if (trocarConta) localStorage.removeItem(K_IDS);
}

export function sair() {
  const t = tokenSalvo();
  if (t && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(t, () => {});
  [K_TOKEN, K_IDS, K_EMAIL].forEach((k) => localStorage.removeItem(k));
}

export class SemToken extends Error {}

async function api(url, opcoes = {}) {
  const t = tokenSalvo();
  if (!t) throw new SemToken('Login expirado');
  const r = await fetch(url, { ...opcoes, headers: { ...(opcoes.headers || {}), Authorization: `Bearer ${t}` } });
  if (r.status === 401) { localStorage.removeItem(K_TOKEN); throw new SemToken('Login expirado'); }
  if (!r.ok) throw new Error(`Google Drive respondeu ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r;
}

const ids = () => { try { return JSON.parse(localStorage.getItem(K_IDS) || '{}'); } catch { return {}; } };
const salvarIds = (v) => localStorage.setItem(K_IDS, JSON.stringify({ ...ids(), ...v }));

async function procurar(q) {
  const url = `${API}/files?spaces=drive&fields=files(id,name,modifiedTime)&orderBy=createdTime&q=${encodeURIComponent(q)}`;
  const { files } = await (await api(url)).json();
  return files[0] || null;
}

async function pastaId() {
  if (ids().pasta) return ids().pasta;
  let p = await procurar(`name='${PASTA}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  if (!p) {
    p = await (await api(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: PASTA, mimeType: 'application/vnd.google-apps.folder' }),
    })).json();
  }
  salvarIds({ pasta: p.id });
  return p.id;
}

async function arquivoId() {
  if (ids().arquivo) return ids().arquivo;
  const pasta = await pastaId();
  const f = await procurar(`name='${ARQUIVO}' and '${pasta}' in parents and trashed=false`);
  if (f) salvarIds({ arquivo: f.id });
  return f ? f.id : null;
}

// Lê os dados guardados no Drive (ou null se ainda não existem).
export async function baixarDados() {
  let id = await arquivoId();
  if (!id) return null;
  try {
    return await (await api(`${API}/files/${id}?alt=media`)).json();
  } catch (e) {
    if (/ 404/.test(e.message)) { salvarIds({ arquivo: null }); id = await arquivoId(); if (id) return (await api(`${API}/files/${id}?alt=media`)).json(); return null; }
    throw e;
  }
}

export async function enviarDados(dados) {
  const corpo = JSON.stringify(dados);
  const id = await arquivoId();
  if (id) {
    await api(`${UPLOAD}/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: corpo });
    return;
  }
  const pasta = await pastaId();
  const limite = 'rh' + Math.random().toString(36).slice(2);
  const multipart = `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`
    + JSON.stringify({ name: ARQUIVO, parents: [pasta], mimeType: 'application/json' })
    + `\r\n--${limite}\r\nContent-Type: application/json\r\n\r\n${corpo}\r\n--${limite}--`;
  const r = await (await api(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${limite}` }, body: multipart,
  })).json();
  salvarIds({ arquivo: r.id });
}

// ---------- Fotos ----------
async function pastaFotosId() {
  if (ids().fotos) return ids().fotos;
  const pai = await pastaId();
  let p = await procurar(`name='Fotos' and '${pai}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  if (!p) {
    p = await (await api(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Fotos', mimeType: 'application/vnd.google-apps.folder', parents: [pai] }),
    })).json();
  }
  salvarIds({ fotos: p.id });
  return p.id;
}

export async function enviarFoto(blob, nome) {
  const pasta = await pastaFotosId();
  const ini = await api(`${UPLOAD}/files?uploadType=resumable&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': 'image/jpeg' },
    body: JSON.stringify({ name: nome, parents: [pasta], mimeType: 'image/jpeg' }),
  });
  const destino = ini.headers.get('Location');
  const r = await api(destino, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
  return (await r.json()).id;
}

export async function baixarFoto(id) {
  return (await api(`${API}/files/${id}?alt=media`)).blob();
}

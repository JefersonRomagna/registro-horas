// Fotos dos serviços guardadas no aparelho (IndexedDB), para funcionar offline.

const BANCO = 'registro-horas';
const LOJA = 'fotos';

let conexao;
function abrir() {
  if (!conexao) {
    conexao = new Promise((ok, erro) => {
      const r = indexedDB.open(BANCO, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(LOJA);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => erro(r.error);
    });
  }
  return conexao;
}

async function operacao(modo, fn) {
  const db = await abrir();
  return new Promise((ok, erro) => {
    const tx = db.transaction(LOJA, modo);
    const r = fn(tx.objectStore(LOJA));
    tx.oncomplete = () => ok(r?.result);
    tx.onerror = () => erro(tx.error);
  });
}

export const salvarFoto = (id, blob) => operacao('readwrite', (s) => s.put(blob, id));
export const lerFoto = (id) => operacao('readonly', (s) => s.get(id));
export const apagarFoto = (id) => operacao('readwrite', (s) => s.delete(id));

export const novoId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// Reduz a foto para no máximo `max` px no lado maior (fica ~200-400 KB) e
// opcionalmente gira em múltiplos de 90°.
export async function prepararImagem(arquivo, { max = 2000, graus = 0, qualidade = 0.82 } = {}) {
  const bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  const esc = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * esc);
  const h = Math.round(bmp.height * esc);
  const lado = graus % 180 !== 0;
  const c = document.createElement('canvas');
  c.width = lado ? h : w;
  c.height = lado ? w : h;
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((graus * Math.PI) / 180);
  ctx.drawImage(bmp, -w / 2, -h / 2, w, h);
  bmp.close?.();
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', qualidade));
}

// Todas as fotos guardadas: [{ id, blob }]
export async function listarFotos() {
  const db = await abrir();
  return new Promise((ok, erro) => {
    const tx = db.transaction(LOJA, 'readonly');
    const loja = tx.objectStore(LOJA);
    const out = [];
    const r = loja.openCursor();
    r.onsuccess = () => {
      const c = r.result;
      if (c) { out.push({ id: c.key, blob: c.value }); c.continue(); }
    };
    tx.oncomplete = () => ok(out);
    tx.onerror = () => erro(tx.error);
  });
}

export const limparFotos = () => operacao('readwrite', (s) => s.clear());

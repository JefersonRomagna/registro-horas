// Guarda o app no aparelho para abrir sem internet.
// Ao publicar uma versão nova, mude CACHE para o navegador baixar os arquivos de novo.
const CACHE = 'registro-horas-v1.7.0';
// Leitor de texto (~13 MB): fica num cache separado para não baixar de novo a cada versão.
const CACHE_OCR = 'registro-horas-ocr-v7';
const ARQUIVOS_OCR = [
  'vendor/tesseract/tesseract.min.js', 'vendor/tesseract/worker.min.js',
  'vendor/tesseract/core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js',
  'vendor/tesseract/core/tesseract-core-lstm.wasm.js',
  'vendor/tesseract/lang/por.traineddata.gz',
];
const ARQUIVOS = [
  './', 'index.html', 'manifest.webmanifest', 'css/styles.css',
  'js/app.js', 'js/calc.js', 'js/store.js', 'js/export.js', 'js/mesclar.js', 'js/backup.js', 'js/nuvem.js', 'js/config.js',
  'js/extrair.js', 'js/fotos.js', 'js/ocr.js', 'js/servicos.js', 'js/secullum.js',
  'vendor/exceljs.min.js', 'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js',
  'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all([
    // cache: 'reload' busca da rede de verdade, sem pegar cópia velha do navegador.
    caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' })))),
    caches.open(CACHE_OCR).then(async (c) => {
      for (const a of ARQUIVOS_OCR) if (!(await c.match(a))) await c.add(a);
    }),
  ]).then(() => self.skipWaiting()));
});

self.addEventListener('message', (e) => { if (e.data === 'pular-espera') self.skipWaiting(); });

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== CACHE_OCR).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Arquivos do app: usa o que está guardado e atualiza em segundo plano.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/vendor/tesseract/')) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const guardado = await c.match(e.request, { ignoreSearch: true });
    const rede = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => guardado);
    return guardado || rede;
  }));
});

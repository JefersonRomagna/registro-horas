// Leitura do texto da foto no próprio aparelho (Tesseract), sem internet.
import { extrairCampos, pontuacao } from './extrair.js';
import { prepararImagem } from './fotos.js';

const abs = (p) => new URL(p, location.href).href;
let worker;
let aoProgresso = () => {};

function carregarScript(src) {
  return new Promise((ok, erro) => {
    if (window.Tesseract) return ok();
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => erro(new Error('Não consegui carregar o leitor de texto.'));
    document.head.appendChild(s);
  });
}

async function obterWorker() {
  if (!worker) {
    worker = (async () => {
      await carregarScript('vendor/tesseract/tesseract.min.js');
      return window.Tesseract.createWorker('por', 1, {
        workerPath: abs('vendor/tesseract/worker.min.js'),
        corePath: abs('vendor/tesseract/core'),
        langPath: abs('vendor/tesseract/lang'),
        gzip: true,
        logger: (m) => { if (m.status === 'recognizing text') aoProgresso(m.progress); },
      });
    })().catch((e) => { worker = null; throw e; });
  }
  return worker;
}

// Lê a foto. Se quase nada for reconhecido, tenta com a foto girada
// (documento fotografado de lado) e fica com a melhor leitura.
export async function lerDocumento(arquivo, { progresso = () => {}, graus = null } = {}) {
  const w = await obterWorker();
  const tentativas = graus != null ? [graus] : [0, 90, 270, 180];
  let melhor = null;
  for (let i = 0; i < tentativas.length; i++) {
    const g = tentativas[i];
    aoProgresso = (p) => progresso({ etapa: i + 1, total: tentativas.length, graus: g, p });
    const img = await prepararImagem(arquivo, { max: 2000, graus: g });
    const { data } = await w.recognize(img);
    const campos = extrairCampos(data.text);
    const pts = pontuacao(campos);
    if (!melhor || pts > melhor.pts) melhor = { pts, campos, texto: data.text, graus: g };
    if (pts >= 3) break;
  }
  return melhor;
}

// Lê só o texto de uma imagem (sem girar), por exemplo um print de tela.
export async function lerTexto(arquivo, progresso = () => {}) {
  const w = await obterWorker();
  aoProgresso = progresso;
  const img = await prepararImagem(arquivo, { max: 2400, graus: 0 });
  const { data } = await w.recognize(img);
  return data.text;
}

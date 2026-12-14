// Extrai os campos de um documento da Celesc a partir do texto lido pelo OCR.
// Os documentos têm rótulos fixos ("Nº Nota de serviço:", "Nome do Cliente:" ...);
// os valores vêm em MAIÚSCULAS, então o valor termina quando aparece uma palavra
// com minúsculas ou um novo rótulo (palavra terminando em ":").

const N = 'N\\s*[º°ºo0*.]?\\s*';

function linhas(texto) {
  return String(texto || '').split(/\r?\n/).map((l) => l.replace(/[|=]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// Pega o texto depois do rótulo, na mesma linha.
function aposRotulo(ls, rotulo) {
  const re = new RegExp(rotulo + '\\s*:\\s*(.*)$', 'i');
  for (const l of ls) {
    const m = l.match(re);
    if (m) return m[1];
  }
  return null;
}

// Mantém só as palavras em maiúsculas/números do começo do valor.
function valorMaiusculo(resto) {
  if (resto == null) return '';
  const out = [];
  for (const tok of resto.split(' ')) {
    if (!tok) continue;
    if (tok.includes(':') || /^N[º°]/.test(tok)) break;
    if (/[a-zà-ÿ]/.test(tok)) break;
    out.push(tok);
  }
  // Uma letra solta no fim costuma ser sujeira do OCR ("SL 03 A").
  while (out.length > 1 && /^[A-Z]$/.test(out[out.length - 1])) out.pop();
  return out.join(' ').replace(/[,;.]+$/, '').trim();
}

function numero(resto) {
  if (resto == null) return '';
  const m = resto.match(/^[\s]*([0-9OoIl|\]\[.\-\/]{4,})/);
  if (!m) return '';
  return m[1].replace(/[Oo]/g, '0').replace(/[.\-\/]+$/, '');
}

const campo = (ls, rotulos) => {
  for (const r of rotulos) {
    const v = valorMaiusculo(aposRotulo(ls, r));
    if (v) return v;
  }
  return '';
};
const campoNumero = (ls, rotulos) => {
  for (const r of rotulos) {
    const v = numero(aposRotulo(ls, r));
    if (v) return v;
  }
  return '';
};

export const TIPOS = {
  nota: 'Nota de serviço',
  protocolo: 'Protocolo',
  outro: 'Documento',
};

export function extrairCampos(texto) {
  const ls = linhas(texto);
  const tudo = ls.join('\n');
  const r = { tipo: 'outro', titulo: '', numero: '', cliente: '', instalacao: '', endereco: '', municipio: '', avisos: [] };

  const protocolo = campoNumero(ls, [`${N}do Protocolo`, 'Protocolo']);
  const nota = campoNumero(ls, [`${N}Nota de servi[cç]o`, 'Nota de servi[cç]o']);
  if (nota) { r.tipo = 'nota'; r.numero = nota; }
  else if (protocolo) { r.tipo = 'protocolo'; r.numero = protocolo; }
  else {
    const sr = tudo.match(/\b(?:SR|NOTA|PROTOCOLO)\s*:?\s*(\d{8,12})/i);
    if (sr) r.numero = sr[1];
  }

  if (/Modifica[cç][aã]o Inst/i.test(tudo)) r.titulo = 'Modificação Inst.';
  const tit = tudo.match(/(An[aá]lise [^\n]*?Projeto [A-Za-zÀ-ÿ]+)/i);
  if (tit) r.titulo = tit[1];
  const tipoNota = campo(ls, ['Tipo de nota de servi[cç]o']);
  if (tipoNota) r.titulo = [r.titulo, tipoNota].filter(Boolean).join(' · ');

  r.cliente = campo(ls, ['Nome do Cliente', 'Nome do PN', 'Nome Solicitante', 'Cliente']);
  r.instalacao = campoNumero(ls, [`${N}instala[cç][aã]o`, 'Instala[cç][aã]o', 'UC']);

  const rua = campo(ls, ['Logradouro', 'Endere[cç]o', 'Rua']);
  const num = tudo.match(/(?:^|\s)N\s*[º°]\s*:?\s*(\d{1,6}[A-Z]?)(?![\d.])/m);
  const bairro = campo(ls, ['Bairro']);
  r.municipio = campo(ls, ['Munic[ií]pio', 'Cidade']);
  r.endereco = [rua && num ? `${rua}, ${num[1]}` : rua, bairro].filter(Boolean).join(' - ');

  // Avisos para conferir: número com tamanho fora do comum ou caractere estranho.
  const so = r.numero.replace(/\D/g, '');
  if (!r.numero) r.avisos.push('numero');
  else if (/[^\d]/.test(r.numero) || (r.tipo === 'nota' && so.length !== 11) || (r.tipo === 'protocolo' && so.length !== 10)) r.avisos.push('numero');
  if (r.instalacao && /[^\d.\-]/.test(r.instalacao)) r.avisos.push('instalacao');
  if (!r.cliente) r.avisos.push('cliente');
  return r;
}

// Quantos campos foram achados: usado para escolher a melhor rotação da foto.
export function pontuacao(r) {
  return ['numero', 'cliente', 'instalacao', 'endereco', 'municipio'].filter((k) => r[k]).length;
}

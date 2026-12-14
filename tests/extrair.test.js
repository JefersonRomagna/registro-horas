import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrairCampos, pontuacao } from '../js/extrair.js';

// Texto no mesmo formato que o OCR leu de documentos reais, com dados fictícios.
const NOTA = `VV
— —— ren tata DD o eu e
>» Celesc Modificação Inst.
" Dados da Nota
Tipo de nota de serviço: MODIF-BT Nº Nota de serviço: 70700123456 Data Agendamento:
Codigo de nota de serviço: Modificação da Instalação Portal Data Criação: 23.11.2026 Período Agendamento:
Técnico Data Fim Planejado: 26.11.2026
Grupo de medida: MI-VISPT
Dados do solicitante
Nome do PN:JOAOSILVA Nome Solicitante: A
Doc. indentificação PN: ***1234** Telefone solicitante: po
Telefone do PN: 48999990000 Numero do PN: 0028000000
PRTAEDTInanNhahte: ses e a OR So a ge SRA DADO mo ce ce
Complemeto: ENTREGUE M Nº: 250 Endereço: RUA DAS FLORES
CEP: 88800-000 Cidade: CRICIUMA Bairro: CENTRO
UF: SC Nº instalação: 3.791.000.011-52 Ponto de referencia: SL 03
Dados Técnicos
: Disjuntor da instalação: 50 MO Fase ligada: CN Fases: *00`;

const PROTOCOLO = `| .. : " À
| Celesc Análise Projeto Coletivo
|Dados do Projeto Data de emissão: 15.10.2025
| À
AF | Instalação: 0057000000 Nº do Protocolo: 805200078] À
| Título do Projeto: Coletivo Silva
Nº do Documento de Responsabilidade Técnica: 10100000-6
Dados da Solicitação
Logradouro: RUA DAS FLORES Nº: 250
= | Bairro: CENTRO Complemento:SL 03 =
2 Município: SOMBRIO Atividade Principal: Outras obras de instalações em constr ==
O Er Dados do Consumidor =
ee Nome do Cliente: JOAO DA SILVA CPF/CNPJ: 00000000000 ==
TE E-mail: Celular: 48999990000 =`;

test('nota de serviço (Modificação Inst.)', () => {
  const r = extrairCampos(NOTA);
  assert.equal(r.tipo, 'nota');
  assert.equal(r.numero, '70700123456');
  assert.equal(r.cliente, 'JOAOSILVA');
  assert.equal(r.instalacao, '3.791.000.011-52');
  assert.equal(r.endereco, 'RUA DAS FLORES, 250 - CENTRO');
  assert.equal(r.municipio, 'CRICIUMA');
  assert.match(r.titulo, /Modificação Inst\..*MODIF-BT/);
  assert.deepEqual(r.avisos, []);
});

test('análise de projeto (protocolo), com dígito mal lido', () => {
  const r = extrairCampos(PROTOCOLO);
  assert.equal(r.tipo, 'protocolo');
  assert.equal(r.numero, '805200078]');
  assert.equal(r.cliente, 'JOAO DA SILVA');
  assert.equal(r.instalacao, '0057000000');
  assert.equal(r.endereco, 'RUA DAS FLORES, 250 - CENTRO');
  assert.equal(r.municipio, 'SOMBRIO');
  assert.match(r.titulo, /Análise Projeto Coletivo/);
  // o "]" não é dígito: o app marca o número para conferir em vez de adivinhar
  assert.deepEqual(r.avisos, ['numero']);
});

test('texto sem rótulos: nada inventado', () => {
  const r = extrairCampos('foto borrada sem nada legivel');
  assert.equal(r.numero, '');
  assert.equal(r.cliente, '');
  assert.equal(pontuacao(r), 0);
  assert.ok(r.avisos.includes('numero'));
});

test('foto de lado lê lixo: pontuação baixa para tentar girar', () => {
  assert.ok(pontuacao(extrairCampos(NOTA)) >= 4);
  assert.ok(pontuacao(extrairCampos('Cee ãs 3 ii lã | = 2 o')) < 2);
});

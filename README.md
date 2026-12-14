# Registro de Horas

App web instalável (PWA) para registro de ponto, horas extras, diárias e serviços executados.
Funciona no celular e no PC, inclusive sem internet.

## Usar
Abra o endereço do app no navegador do celular e toque em **Adicionar à tela inicial**.

## Estrutura
- `index.html`, `css/`: interface
- `js/calc.js`: regras de cálculo (jornada, extras 50%/100%, compensar/receber, diárias, valores)
- `js/store.js`: dados guardados no aparelho
- `js/export.js`: exportação Excel/PDF e importação da planilha antiga
- `js/drive.js`, `js/sync.js`, `js/config.js`: login Google e sincronização com o Google Drive
- `sw.js`: deixa o app disponível offline. **Ao publicar mudanças, aumente a versão em `CACHE`.**
- `vendor/`: ExcelJS, jsPDF e jsPDF-AutoTable

## Testes
```bash
npm test
```

## Etapas
1. Ponto offline, cálculo do mês, Excel/PDF ✅
2. Login Google e sincronização com o Google Drive ✅
3. Foto do documento com leitura automática (OCR) ✅

## Sincronização com o Google Drive

O app cria no seu Drive a pasta **Registro de Horas** com o arquivo `registro-horas-dados.json`.
Ele usa a permissão `drive.file`: só enxerga os arquivos que ele mesmo criou.
Em cada dia vale a versão editada por último. O Drive guarda versões antigas do arquivo por 30 dias.

O login do Google dura cerca de 1 hora. Depois disso, o botão ☁ no topo mostra
"Toque para sincronizar": um toque renova o login e envia o que estiver pendente.

### Configurar o Google (uma vez)
1. https://console.cloud.google.com → criar projeto `registro-horas`.
2. APIs e serviços → Biblioteca → **Google Drive API** → Ativar.
3. Tela de permissão OAuth (Google Auth Platform) → Externo → nome do app, seu e-mail →
   Público-alvo: adicione seu Gmail como **usuário de teste**.
4. Clientes → Criar cliente → **Aplicativo da Web** →
   Origens JavaScript autorizadas: `https://jefersonromagna.github.io`
5. Copie o **Client ID** (termina em `.apps.googleusercontent.com`) e coloque em `js/config.js`
   (ou em Ajustes → Client ID do Google).

## Foto do serviço (leitura automática)
- **Hoje → 📷 Fotografar documento** (ou "Da galeria"; no PC, pela edição do dia).
- O texto é lido no próprio aparelho, sem internet (Tesseract, `vendor/tesseract/`).
  Se a foto estiver de lado, o app gira e lê de novo sozinho.
- Os campos são extraídos pelos rótulos dos documentos Celesc (`js/extrair.js`):
  nº da nota de serviço ou protocolo, cliente, instalação, endereço e município.
  Campos duvidosos ficam marcados em laranja para conferir.
- A foto fica no aparelho (IndexedDB) e, com o Drive conectado, vai para a pasta `Registro de Horas/Fotos`.
- O número entra na coluna "Documento atendido" do Excel/PDF, e o mês ganha a aba "Serviços".

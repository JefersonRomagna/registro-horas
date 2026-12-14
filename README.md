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
- `js/backup.js`, `js/mesclar.js`: backup completo (com fotos), restaurar (juntar ou substituir) e apagar dados
- `sw.js`: deixa o app disponível offline. **Ao publicar mudanças, aumente a versão em `CACHE`.**
- `vendor/`: ExcelJS, jsPDF e jsPDF-AutoTable

## Testes
```bash
npm test
```

## Etapas
1. Ponto offline, cálculo do mês, Excel/PDF ✅
2. Backup completo com fotos, restaurar e apagar dados ✅ (a sincronização com o Google foi removida)
3. Foto do documento com leitura automática (OCR) ✅

## Dados e backup
Os dados ficam só no aparelho (navegador). Nada vai para o GitHub nem para servidor nenhum.
- **Relatório → Baixar backup**: um arquivo `.json` com batidas, serviços, ajustes e fotos.
- **Restaurar backup**: *Juntar* (mantém o que existe; no mesmo dia vale a edição mais recente)
  ou *Substituir tudo* (o aparelho fica igual ao backup).
- **Apagar todos os dados**: pede para digitar APAGAR. Os Ajustes são mantidos.

## Foto do serviço (leitura automática)
- **Hoje → 📷 Fotografar documento** (ou "Da galeria"; no PC, pela edição do dia).
- O texto é lido no próprio aparelho, sem internet (Tesseract, `vendor/tesseract/`).
  Se a foto estiver de lado, o app gira e lê de novo sozinho.
- Os campos são extraídos pelos rótulos dos documentos Celesc (`js/extrair.js`):
  nº da nota de serviço ou protocolo, cliente, instalação, endereço e município.
  Campos duvidosos ficam marcados em laranja para conferir.
- A foto fica no aparelho (IndexedDB) e vai junto no backup.
- O número entra na coluna "Documento atendido" do Excel/PDF, e o mês ganha a aba "Serviços".

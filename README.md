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
- `sw.js`: deixa o app disponível offline. **Ao publicar mudanças, aumente a versão em `CACHE`.**
- `vendor/`: ExcelJS, jsPDF e jsPDF-AutoTable

## Testes
```bash
npm test
```

## Etapas
1. Ponto offline, cálculo do mês, Excel/PDF ✅
2. Login Google e sincronização com o Google Drive
3. Foto do documento com leitura automática (OCR)

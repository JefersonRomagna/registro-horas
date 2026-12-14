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
- `js/nuvem.js`, `js/config.js`, `supabase/schema.sql`: contas e sincronização pelo Supabase
- `sw.js`: deixa o app disponível offline. **Ao publicar mudanças, aumente a versão em `CACHE`.**
- `vendor/`: ExcelJS, jsPDF e jsPDF-AutoTable

## Testes
```bash
npm test
```

## Etapas
1. Ponto offline, cálculo do mês, Excel/PDF ✅
2. Backup completo com fotos, restaurar e apagar dados ✅
4. Contas (vários usuários) e sincronização automática pelo Supabase ✅
3. Foto do documento com leitura automática (OCR) ✅

## Contas e sincronização (Supabase)
Cada pessoa cria a própria conta (e-mail e senha) em **Ajustes → Conta e sincronização**
e só enxerga os próprios dados (regras RLS no banco). O app continua funcionando offline:
o que for lançado sem internet sobe quando a conexão voltar. O botão **⟳** no topo sincroniza na hora;
o app também sincroniza ao abrir, ao voltar a internet e alguns segundos depois de cada alteração.

O que vai para a nuvem: dias (batidas, justificativa, serviços), Ajustes e fotos
(as fotos dos últimos 45 dias descem sozinhas; as mais antigas, quando abertas).

### Configurar o Supabase (uma vez)
1. Crie uma conta em https://supabase.com e um projeto (plano Free; região São Paulo).
2. **SQL Editor** → New query → cole o conteúdo de `supabase/schema.sql` → **Run**.
3. **Authentication → URL Configuration**: Site URL = `https://jefersonromagna.github.io/registro-horas/`
   (e o mesmo endereço em Redirect URLs).
4. **Authentication → Sign In / Providers → Email**: recomendado desligar *Confirm email*
   (o e-mail grátis do Supabase manda poucas mensagens por hora).
5. **Project Settings → API**: copie a *Project URL* e a chave *anon/publishable* para `js/config.js`.

Plano Free: projeto sem uso por 7 dias é pausado (os dados ficam; reative no painel).

## Dados e backup
Sem conta conectada, os dados ficam só no aparelho. O GitHub guarda só o código.
- **Relatório → Baixar backup**: um arquivo `.json` com batidas, serviços, ajustes e fotos.
- **Restaurar backup**: *Juntar* (mantém o que existe; no mesmo dia vale a edição mais recente)
  ou *Substituir tudo* (o aparelho fica igual ao backup).
- **Apagar todos os dados**: pede para digitar APAGAR. Os Ajustes são mantidos.
  Com conta conectada, apaga também da nuvem e dos outros aparelhos.

## Foto do serviço (leitura automática)
- **Hoje → 📷 Fotografar documento** (ou "Da galeria"; no PC, pela edição do dia).
- O texto é lido no próprio aparelho, sem internet (Tesseract, `vendor/tesseract/`).
  Se a foto estiver de lado, o app gira e lê de novo sozinho.
- Os campos são extraídos pelos rótulos dos documentos Celesc (`js/extrair.js`):
  nº da nota de serviço ou protocolo, cliente, instalação, endereço e município.
  Campos duvidosos ficam marcados em laranja para conferir.
- A foto fica no aparelho (IndexedDB) e vai junto no backup.
- O número entra na coluna "Documento atendido" do Excel/PDF, e o mês ganha a aba "Serviços".

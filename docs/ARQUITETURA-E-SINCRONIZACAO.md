# Arquitetura e sincronização — fundação

Status: fundação. Nenhum dado real migrado; login e banco dependem da criação do
projeto Supabase de teste pelo proprietário.

- **Web/PWA:** Next.js + TypeScript. Dashboard é a tela principal; Buscar é a
  segunda opção do menu. Demais módulos estão navegáveis como estrutura em
  construção, sem dados inventados.
- **Auth:** Supabase Auth, Google principal e e-mail alternativo, cadastro
  somente por convite. Novo perfil nasce inativo; ADM Master ativa e define papel.
- **Banco:** PostgreSQL no Supabase, migrations em `supabase/migrations`, RLS em
  todas as tabelas do negócio e seed somente fictício.
- **Planilhas:** Google Sheets conectado somente pelo servidor. Eventos geram
  itens idempotentes em `sheet_sync_queue`; a tela mostra sincronizando,
  sincronizado, pendente ou erro. IDs/links reais só em variáveis de ambiente.
- **Ponte Muse:** tarefas pré-definidas em `search_tasks`, com trava de
  execução única, status por fonte e retorno para lote aguardando aprovação
  manual. Sem comando livre, sem envio automático ou em massa.
- **Studio:** somente “Gerar texto Markdown” (visualizar/copiar/baixar/versionar).
- **Segurança:** segredos fora do repositório e do navegador; service worker sem
  cache de dados; CI com lint, typecheck, testes, build e varredura de segredos.
- **Backup/restauração:** antes da importação real, cópia privada das planilhas
  e inventário de contagens; restauração testada em ambiente de teste antes de
  produção.

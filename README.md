# InVertex Solutions OS

Sistema interno único da InVertex Solutions: prospecção (Buscar/Leads), contratos,
Studio, projetos, financeiro e estoque de placas NFC — em um só site/PWA,
substituindo gradualmente os três aplicativos atuais sem desligá-los antes da
paridade ser conferida.

> **Status: Fases 2–5 locais implementadas sobre a fundação.** Domínio testado,
> módulos interativos em modo local, camada de dados Supabase preparada e
> migrations ampliadas. Nenhum dado real foi migrado, nenhuma busca real é
> disparada e nenhum indicador é inventado: sem Supabase conectado, as telas
> mostram estados vazios honestos e demonstrações fictícias rotuladas.

## Regras do produto (resumo)

- **Dashboard** é a primeira tela e a primeira opção do menu; **Buscar** é a segunda.
- Login principal **“Continuar com Google”**, e-mail como alternativa, **cadastro
  somente por convite** (conta desconhecida não ganha acesso sozinha).
- Pablo e Matheus serão **ADM Master** após o primeiro login autorizado.
- Busca automática diária às **07h** (America/Sao_Paulo), 1–30 por fonte
  (Google Maps, Instagram, Threads, Facebook, Google), com filtros de atividade
  (≤ 7 dias), contato confirmado e deduplicação.
- **Nenhum lead entra aprovado automaticamente.** O lote aguarda aprovação manual;
  envio sempre individual e manual, sem disparo em massa.
- **Studio gera somente “Gerar texto Markdown”** (visualizar/copiar/baixar/versionar).
  Não existe botão de gerar projeto/site automaticamente.
- Design branco/preto/azul-marinho com azul vivo `#0057FF`, no estilo do site
  InVertex Solutions. PWA instalável, sem cache de dados do negócio.

## Arquitetura

| Camada | Escolha |
|---|---|
| Web/PWA | Next.js (App Router) + TypeScript, manifest + service worker mínimo seguro |
| Banco/Auth | Supabase (PostgreSQL + Auth Google/e-mail + RLS em todas as tabelas do negócio) |
| Hospedagem | Vercel, preview antes de produção |
| Código | GitHub público, **sem licença de reutilização** (nenhum arquivo de licença; todos os direitos reservados por padrão) |
| Planilhas | Google Sheets como “cérebro” conectado somente pelo servidor, com fila de sincronização |
| Ponte Muse | Fila de tarefas no Supabase (`search_tasks`); a Muse executa e devolve leads para aprovação manual |

Estrutura principal:

```
src/app/login            login Google + e-mail (convite)
src/app/auth/callback    retorno do OAuth/link mágico
src/app/(app)/dashboard  tela principal (1º menu)
src/app/(app)/buscar     fontes, 07h, fila e aprovação (2º menu)
src/app/(app)/...        leads, contratos, studio, projetos, financeiro, estoque, usuários, configurações
src/lib/supabase         cliente de navegador/servidor (null sem env — nunca finge sessão)
src/lib/domain           regras puras testadas (leads, busca/fila, contratos, Studio,
                         financeiro, estoque, papéis, sincronização idempotente)
src/lib/data             repositórios Supabase preparados (vazio honesto sem conexão)
src/components/modules   telas funcionais locais de cada módulo
src/proxy.ts        protege telas internas quando o Supabase está configurado
supabase/migrations      modelo de dados + RLS versionados
supabase/seed.sql        somente dados fictícios de teste
public/manifest.webmanifest, public/sw.js, public/icons  PWA
```

## Rodar localmente

Pré-requisitos: Node.js 20.9+ (recomendado 22).

```bash
npm install
cp .env.example .env.local   # preencha só localmente; nunca commite valores reais
npm run dev                  # http://localhost:3000
```

Sem preencher o `.env.local`, o sistema abre em modo fundação: login desabilitado
com aviso honesto e telas com estados vazios. Comandos de qualidade:

```bash
npm run lint
npm run typecheck
npm test
npm run check:secrets
npm run build
```

## Criar o Supabase (passos para Pabllo)

Faça primeiro um projeto de **teste**; produção é outro projeto, sem misturar dados.

1. Entre em [supabase.com](https://supabase.com) com a sua conta e clique em
   **New project**.
2. Nome sugerido: `invertex-solutions-os-teste`. Região: **South America (São
   Paulo) — `sa-east-1`**, se estiver disponível no plano; se não estiver, escolha
   a mais próxima e registre a decisão antes de migrar dados.
3. Defina uma senha forte do banco e guarde no seu cofre de senhas. **Não cole
   senha nem chaves em chat, issue ou commit.**
4. Em **Project Settings → API**, copie a **Project URL** e a chave pública
   (**Publishable key**; em projetos antigos, `anon` key) para o `.env.local` /
   variáveis da Vercel:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (o código também aceita o nome legado
     `NEXT_PUBLIC_SUPABASE_ANON_KEY`)
   - A chave secreta (`service_role`/secret) **nunca** vai para o navegador nem
     para o repositório; quando for necessária, fica só em variável de servidor.
5. **Auth → Providers → Google:** ative e informe o Client ID/Secret criados no
   Google Cloud Console (OAuth consent + credencial Web). No Google Cloud, o
   redirect autorizado é o callback do Supabase mostrado nessa tela
   (`https://<projeto>.supabase.co/auth/v1/callback`).
6. **Auth → URL Configuration:**
   - Site URL: URL do ambiente (local `http://localhost:3000`, depois o preview/produção).
   - Redirect URLs: `<site>/auth/callback` para cada ambiente (local, preview e produção).
7. **Auth → Providers → Email:** mantenha o login por e-mail/link mágico e
   **desative cadastro público** (“Allow new users to sign up” desligado), pois a
   entrada é somente por convite/lista autorizada.
8. Aplique as migrations (escolha uma forma):
   - **CLI:** instale a Supabase CLI, rode `supabase link --project-ref <ref>` e
     `supabase db push` a partir da raiz deste repositório; ou
   - **Dashboard:** abra **SQL Editor**, cole o conteúdo de
     `supabase/migrations/202612160001_foundation.sql` e depois
   `202612160002_modules.sql`, nessa ordem, e execute. Confira em
     **Table Editor** se as tabelas foram criadas com RLS ativa.
9. Seed fictício (opcional, **somente teste**): execute `supabase/seed.sql` no SQL
   Editor ou `supabase db seed`. Nunca rode seed em produção.
10. Primeiro acesso: convide os e-mails autorizados em **Auth → Users → Invite
    user** (ou pela tela Usuários, quando ela estiver ligada). Depois do primeiro
    login, promova Pablo e Matheus a ADM Master no SQL Editor:

    ```sql
    update public.profiles
       set role = 'admin_master', status = 'active'
     where email in ('email-autorizado-1', 'email-autorizado-2');
    ```

    Substitua pelos e-mails reais **somente no SQL Editor**, nunca neste repositório.

## Publicar preview na Vercel

1. Importe o repositório no time da Vercel e crie o projeto (framework Next.js é
   detectado automaticamente).
2. Em **Settings → Environment Variables**, cadastre para **Preview** (e depois
   Production, com o Supabase de produção):
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e
   `NEXT_PUBLIC_APP_URL` com a URL daquele ambiente.
3. Faça deploy de **preview** primeiro e confira login, menu e PWA no celular e
   no desktop. Produção e domínio próprio só após aprovação expressa.
4. Atualize as Redirect URLs do Supabase com a URL do preview (`/auth/callback`).

## Colaboração e proteção da `main`

- Matheus terá permissão **Write**: pode clonar/pull, commitar e dar push em
  branches e abrir pull requests.
- **Merge na `main`/produção somente com aprovação de Pabllo.** Configuração
  recomendada em **Settings → Rules → Rulesets** (ou Branch protection) para a
  `main`: exigir pull request antes do merge, exigir aprovação do proprietário
  (CODEOWNERS `@PablloSpit`), exigir checks da CI verdes, bloquear force-push e
  exclusão da branch.
- **Limite real:** em repositório público de conta pessoal, alguns recursos de
  proteção podem depender do plano do GitHub. Se o ruleset completo não estiver
  disponível, a regra continua valendo por processo: ninguém faz merge na `main`
  sem aprovação de Pabllo, e a CI + CODEOWNERS deixam isso visível no PR.
- O usuário exato do Matheus no GitHub ainda será informado; até lá, nenhum
  convite é enviado e nenhum `@usuário` é inventado neste repositório.

## Segurança

- Nenhum segredo, dado real, ID/link editável de planilha ou documento interno
  entra neste repositório público. Variáveis aparecem só pelo nome (`.env.example`).
- RLS ativa nas tabelas do negócio; usuário sem login ativo não acessa dados;
  financeiro e usuários restritos por papel; novo usuário nasce inativo.
- Chave pública do Supabase só é segura com RLS correta e testada; chave secreta
  somente no servidor/cofre.
- Service worker cacheia apenas o shell estático público — nunca HTML
  autenticado, API ou dados do negócio.
- CI roda lint, typecheck, testes, build e varredura de segredos.
- Antes de ação financeira, destrutiva, irreversível ou publicação: aprovação específica.

## Fases

1. **Fundação:** base Next.js/PWA, login preparado, menu, modelo de dados + RLS.
2. **Núcleo (local):** tipos/domínio, repositórios, papéis/convites, auditoria,
   notificações e filas (Muse + sincronização) como lógica e UI estrutural.
3. **Prospectador/CRM/Contratos (local):** lote aguardando aprovação com trava,
   assumir lead, follow-up 2 dias, reativação 60 dias, nunca abordar, modelos
   com assinatura só do nome, contrato Markdown, sync imediata idempotente.
4. **Studio/Projetos (local):** wizard, checklist, biblioteca/domínios e somente
   “Gerar texto Markdown” com versões/copiar/baixar.
5. **Financeiro/Estoque/Usuários/Configurações (local):** gross-up, comissões,
   margem, divisão de lucro, estoque NFC sem baixa dupla; [DEFINIR] editáveis.
6. Migração com operação paralela e conferência de paridade — exige Supabase
   real, repositório, preview e aprovação.
7. Produção somente após aprovação expressa.

Detalhes de colaboração e decisões: [`docs/COLABORACAO.md`](docs/COLABORACAO.md).

# Segurança e cookies — correções preparadas em 28/12/2026

Auditoria somente leitura de 28/12/2026 (pedido do Pabllo) e o que este
PR faz com cada achado. Nada aqui foi publicado sem aprovação: este PR
fica aguardando o Pabllo, pela regra de deploy agrupado.

## Feito neste PR

1. **Cookie de sessão com Secure explícito** — `sessionCookieOptions`
   em `src/lib/supabase/config.ts`, aplicado no cliente de servidor, no
   proxy e no cliente de navegador: `Secure` em produção (só HTTPS),
   `SameSite=Lax`, `Path=/`.
   **HttpOnly continua desligado de propósito**: o cliente de navegador
   do `@supabase/ssr` lê a sessão de `document.cookie`; ligar HttpOnly
   quebra o login no navegador e no APK (WebView). Mitigação do risco
   de XSS: CSP + Secure + SameSite. Só rever se a sessão sair do JS.
2. **CSP apertada no que é viável sem quebrar** — entrou
   `script-src-attr 'none'` (nenhum handler inline) e
   `upgrade-insecure-requests`, espelhado em `next.config.ts` e
   `src/lib/domain/security.ts`.
3. **Aviso de cookies LGPD nas páginas públicas** — banner
   `CookieConsent` só em `/fideliza/`, `/link/`, `/app/`, `/assinar/` e
   `/aprovacao/` (cliente final), aceite guardado no aparelho, e página
   pública simples `/cookies`. O sistema interno não mostra banner: lá
   o cookie é só o de sessão essencial. Não há cookie de publicidade
   nem rastreamento neste sistema — o texto diz exatamente isso.
4. **RLS de `client_references` só ADM Master** — migration
   `202612280074_client_references_admin_master.sql` derruba qualquer
   policy anterior da tabela e recria select/insert/update/delete só
   para `is_admin_master()` (perfil ativo). **Não aplicada no banco**:
   aplicar no SQL Editor depois da aprovação, por cópia literal.

## Pendências honestas (não fingir pronto)

- **`'unsafe-inline'` em script/style continua.** O Next injeta script
  e estilo inline na hidratação. Remover exige CSP com nonce por
  requisição gerado no proxy, o que torna as páginas dinâmicas e pode
  quebrar cache/APK. Fazer como etapa própria, com teste no aparelho
  do Pabllo antes de publicar.
- **Rate limit continua em memória por instância serverless.** Limite
  distribuído de verdade pede um armazenamento compartilhado (ex.:
  Upstash Redis) com credencial nova, ou tabela no Supabase consultada
  a cada requisição de API (latência + chave de serviço no proxy +
  risco de abuso da própria tabela). Sem credencial nova aprovada,
  fica documentado como pendência; o limite atual já aperta login
  (10/min) e APIs públicas (60/min) por IP.
- **`npm audit`** — ver resultado registrado no PR. Se o registry
  estiver bloqueado no ambiente, rodar no notebook/CI antes de
  publicar.

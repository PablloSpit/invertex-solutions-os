# Segurança de acesso

Regra de Pabllo: ninguém cria conta nem entra sem autorização. Quem tentar
conectar com Google ou e-mail sem estar cadastrado/autorizado no banco é
recusado e tem o IP bloqueado após tentativas repetidas.

## Como funciona

- **Cadastro público fechado**: o login por e-mail usa
  `shouldCreateUser: false` (link mágico só para e-mail convidado) e o
  Google só entra se o perfil estiver ativo no banco.
- **Perfil ativo é a chave**: sessão do Supabase sozinha não basta. No
  retorno do Google/e-mail (`/auth/callback`) e em toda rota interna
  (proxy), o perfil precisa estar `active`. Sem isso: sessão encerrada,
  tentativa registrada e tela limpa de **Acesso negado**.
- **Convite vale na entrada**: convite pendente válido para o e-mail ativa
  o perfil com o papel convidado (mesma regra do trigger de novo usuário),
  para quem foi convidado depois de já ter conta não ficar trancado.
- **Registro de tentativas**: IP, e-mail tentado, método
  (google/email/sessao), motivo e data em `auth_attempts`.
- **Bloqueio de IP**: 3 tentativas não autorizadas em 24h bloqueiam o IP
  por 24h (`blocked_ips`). Perfil ativo **nunca** é barrado pelo bloqueio —
  ele vale para tentativa não autorizada, para Pabllo/Matheus não ficarem
  trancados se alguém na mesma rede tentar entrar.
- **Gestão**: em **Usuários → Tentativas de acesso e IPs bloqueados**
  (só ADM Master) dá para ver as tentativas recentes e **Desbloquear**
  um IP.
- **RLS**: leitura das tabelas só ADM Master; registro e bloqueio só pelo
  servidor (service_role), sem policy de insert para usuário comum.

Migration: `supabase/migrations/202612170018_seguranca_acesso.sql`.
Domínio: `src/lib/domain/access-guard.ts`. Servidor:
`src/lib/server/accessGuard.ts`.

# Colaboração — InVertex Solutions OS

## Papéis

- **Pabllo** — proprietário do repositório e da produção. Aprova merge na `main`
  e qualquer publicação.
- **Matheus** — colaborador com permissão **Write** (quando o usuário exato do
  GitHub for informado e o convite for aceito): clona/pull, cria branches,
  commita, dá push nas branches dele e abre pull requests. Não faz merge na
  `main` sem aprovação de Pabllo.

> O nome de usuário do Matheus no GitHub ainda não foi enviado. Não inventar,
> não convidar outra conta e não colocar `@usuário` falso em CODEOWNERS.
> Placeholder interno para quando ele informar: `<usuario-github-do-matheus>`.

## Fluxo de trabalho

1. Criar branch a partir da `main`: `feat/...`, `fix/...` ou `docs/...`.
2. Commits pequenos e descritivos; nada de segredo ou dado real.
3. Abrir pull request para a `main` preenchendo o template (testes + segurança).
4. CI verde (lint, typecheck, testes, build, varredura de segredos) e preview da
   Vercel conferido no celular e no desktop.
5. **Merge somente com aprovação de Pabllo.** Produção só muda a partir da `main`
   aprovada.

## Proteção da `main` (configurar no GitHub)

Em **Settings → Rules → Rulesets → New ruleset** (alvo: branch `main`):

- Require a pull request before merging;
- Require approvals (1) e Require review from Code Owners (`@PablloSpit`);
- Require status checks to pass (job `check` da CI);
- Block force pushes; restrict deletions.

Limite real: a disponibilidade de rulesets/proteção completa pode variar conforme
o plano da conta. Se algum item não estiver disponível, manter a regra por
processo e registrar aqui o que foi efetivamente ativado, sem afirmar proteção
que não existe.

## Regras que nenhum PR pode quebrar

- Dashboard 1º menu, Buscar 2º.
- Login Google principal + e-mail alternativo; cadastro somente por convite.
- Nenhum lead aprovado automaticamente; envio manual, sem disparo em massa.
- Studio somente “Gerar texto Markdown”.
- Sem segredos, dados reais, IDs/links de planilhas ou métricas inventadas no repo.

# PWA sempre atualizado e notificações push

## Atualização sem reinstalar

O aplicativo instalado **não precisa ser desinstalado** quando o sistema
muda. Cada deploy publica uma versão nova; o aparelho detecta ao abrir,
ao voltar para o aplicativo, ao reconectar e a cada 30 minutos. Quando
há versão nova, aparece o aviso discreto **“Nova versão disponível —
Atualizar”**; tocar ativa a versão nova e recarrega uma vez. Páginas são
sempre buscadas na rede primeiro; o cache guarda só a casca pública
(ícones, manifest, tela offline) e arquivos estáticos com hash — nunca
dados logados, API ou autenticação.

## Notificações (celular e computador)

Web Push real (VAPID), ativado por aparelho em **Configurações →
Notificações → Ativar notificações** (a permissão só é pedida ao tocar
no botão). Eventos:

- **Busca pronta para aprovação** — avisa o dono da busca quando o lote
  fica aguardando aprovação (nada é enviado automaticamente).
- **Venda fechada** — contrato gerado avisa os ADM Master dizendo quem
  vendeu (ex.: “Venda fechada — Matheus vendeu”), com empresa e valor.
  Com o aplicativo aberto, toca o **som de caixa registradora** (~1s,
  gerado no aparelho); liga/desliga em Configurações → Notificações.
- **Lead respondeu / interessado** — ao registrar na tela de Leads.
- **Follow-up vencido** — lead enviado sem resposta com follow-up de
  2 dias vencido: o sistema pergunta **“cliente X respondeu?”** (cron
  diário das 07h e, como rede de segurança, ao abrir a tela de Leads;
  no máximo um aviso por dia por lead). Tocar abre o aplicativo direto
  no lead, com as opções **Respondeu / Não respondeu / Interessado /
  Não quis**. “Não respondeu” nas tentativas 1ª/2ª volta o lead para a
  fila de quem chamou, com novo follow-up em 2 dias; na 3ª tentativa
  sem resposta entra no processo de recusas (reativação em 60 dias,
  bloqueio permanente na 3ª recusa).

Cada fato notifica uma única vez (deduplicação no banco); assinatura de
aparelho que desinstalou/revogou é removida automaticamente.

## Configuração (uma vez)

1. Gerar o par de chaves: `node scripts/generate-vapid.mjs email-do-dono`
2. Na Vercel (Settings → Environment Variables, **Production + Preview**):
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY` — chave pública gerada
   - `VAPID_PRIVATE_KEY` — chave privada gerada (**nunca** commitar)
   - `VAPID_SUBJECT` — `mailto:email-do-dono`
3. Aplicar a migration `202612160011_push_notifications.sql` (merge na
   `main` aplica pela integração com o Supabase).
4. Novo deploy. Depois, cada pessoa toca em **Ativar notificações** em
   cada aparelho (celular e computador). Sem as envs, a tela mostra o
   aviso honesto de “ainda não configuradas” e nada quebra.

Trocar o par de chaves depois invalida as assinaturas: cada aparelho
precisa ativar de novo. Não troque sem necessidade.

## Limites honestos

- **iPhone/iPad**: push só com o aplicativo **instalado na tela inicial**
  e iOS 16.4+; no Safari aberto como site, não funciona.
- **Android/Chrome e computador** (Chrome, Edge, Firefox, Safari macOS):
  funciona instalado ou no navegador, após conceder a permissão.
- O **som de venda** toca com o aplicativo aberto (regra dos navegadores:
  áudio precisa de um toque prévio na página). Com o aplicativo fechado,
  quem apita é o aviso do próprio celular/computador.
- Entrega depende do serviço de push do navegador (Google/Apple/Mozilla)
  e da internet do aparelho; aviso pode atrasar com o aparelho offline
  (validade de 24h).

# WhatsApp Auto — QR e status dentro da aba (27/12/2026)

Pedido de Pabllo: testar pela própria aba do sistema.

## Fluxo

1. Aba `/whatsapp-auto` → botão **Conectar WhatsApp**.
2. Worker em modo ponte gera o QR e posta na API; a aba mostra o QR
   real e atualiza sozinha a cada 4 segundos (QR novo quando vence).
3. Pabllo escaneia: WhatsApp → Configurações → Aparelhos conectados
   → Conectar aparelho.
4. Worker posta "conectado" com o número; a aba mostra conectado e a
   data de reconexão (90 dias). O QR some do banco.
5. Mensagem recebida vira conversa na aba (nome, telefone, tipo,
   texto/transcrição), com notificação na central. Resposta da IA
   continua **piloto sugerida**: nada sai sem aprovação do dono.
   Nesta etapa o worker ponte **não envia mensagem nenhuma**.

## Peças

- Migration `202612270057_whatsapp_auto_qr_na_aba.sql`: colunas
  `qr_code` e `qr_expires_at` em `whatsapp_sessions` (aditiva).
  Ordem: aplicar 057 → merge → deploy → reiniciar o worker ponte.
- API `POST /api/whatsapp-auto/worker`: autenticada pela chave de
  agente existente (mesma validação de `/api/agent/*`, escopo
  `tasks:work`). Dono da sessão/conversas = dono da chave.
  Eventos: `qr`, `conectado`, `desconectado`, `mensagem`.
  Mensagem repetida pelo id externo não duplica.
- Aba: QR renderizado pelo gerador próprio do sistema
  (`src/lib/domain/qr-code.ts`, estendido até a versão 20 para o
  texto longo do WhatsApp), atualização automática, conversas e
  aprovações do piloto como já estavam.
- Worker modo ponte (sem service role, sem envio):

```bash
WHATSAPP_BRIDGE_URL=https://invertex-solutions-os.vercel.app/api/whatsapp-auto/worker \
WHATSAPP_AGENT_KEY_FILE=/caminho/fora/do/github/agent-key.txt \
WHATSAPP_SESSION_DIR=/caminho/fora/do/github/whatsapp-auto-session \
node worker/whatsapp-auto/src/index.mjs
```

A chave é lida do arquivo local em tempo de execução; nunca vai para
código, log ou `.env` versionado. Um worker por sócio/número, cada um
com a própria chave e sessão. O modo local-test continua existindo
(sem ponte, só log local) e a sessão já conectada é reaproveitada:
ao reiniciar em modo ponte com a mesma pasta de sessão, o worker
posta "conectado" sem precisar escanear de novo.

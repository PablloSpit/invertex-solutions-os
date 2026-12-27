# Worker WhatsApp Auto

Processo contínuo que conecta o WhatsApp por QR Code (Baileys, sem API
oficial) e alimenta a aba WhatsApp auto do sistema. Roda fora da
Vercel: VPS, servidor ou computador sempre ligado. **Um worker por
sócio/número.**

Risco real: automação por QR pode bloquear o número. Piloto em número
secundário por 7 dias, aprovando cada resposta na aba, antes de
liberar automático.

## Instalação

1. Servidor com Node 20+.
2. Copie esta pasta, rode `npm install`.
3. Copie `.env.example` para `.env` e preencha no servidor:
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (só no servidor, nunca
   no GitHub nem no chat), `WHATSAPP_OWNER_PROFILE_ID` (profiles.id do
   sócio), e opcionalmente `AI_API_KEY`/`AI_MODEL` e VAPID.
4. Antes: migration 056 aplicada no Supabase.
5. `npm start` e escaneie o QR com o WhatsApp do número secundário.
6. Mantenha rodando com pm2/systemd:
   `pm2 start src/index.mjs --name whatsapp-auto-pabllo`.

## Comportamento

- Sessão separada por dono, reconexão a cada 90 dias, reconecta
  sozinho se cair; sessão caiu avisa na central de notificações.
- Grupos, status e broadcast ignorados; só conversa individual de
  quem chamou primeiro.
- Áudio vira texto se houver chave de transcrição; sem chave, fica
  registrado e aguarda o dono.
- Piloto ligado: resposta da IA nasce "sugerida" na aba; aprovada,
  sai pela fila com atraso humano (~60s + variação) e limite/hora.
- Emergência e "Assumir conversa" param a IA. Cliente irritado,
  pedindo humano ou golpe transfere e notifica. Desconfiou de robô:
  notifica para o dono mandar áudio próprio. Pediu para parar:
  bloqueia e nunca recebe de novo.
- Sem chave de IA, nada é simulado: conversa fica aguardando o dono.
- Diagnóstico Maps/Instagram e PDF: preparados, pendentes de
  credencial (`GOOGLE_PLACES_API_KEY`) e modelo aprovado.

## Segurança

- `.env` e pasta `session/` nunca sobem ao GitHub (gitignore).
- Service role só neste servidor; a aba usa RLS por dono.

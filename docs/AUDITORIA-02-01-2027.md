# Auditoria completa — 02/01/2027

Ordem de Pabllo: atualização completa com auditoria, corrigindo defeito
real, preservando identidade e tudo aprovado, sem redesenho.

## Corrigido neste pacote

- Gerente de briefing no Studio: site final não começa com briefing
  essencial faltando (comércio, cidade, WhatsApp, objetivo, serviços,
  fotos, logo, depoimentos, referências). Pendência no projeto e na
  central de notificações, mensagem pronta ao cliente (envio só com
  aprovação), liberação manual registrada e liberação automática ao
  completar, com nota do supervisor.
- Editor visual simples do preview: clique no texto, ajuste de texto,
  cor dos botões e fonte dos títulos, desfazer, salvar, prévia
  celular/tablet/computador. Ajuste salvo entra no comando oficial da
  próxima versão. Limite: ajuste fino; estrutura/animação é construção.
- Intensidade de animação (discreta/marcante/nenhuma) e rolagem suave
  (leve/média/forte) no pedido do site, padrão salvo do dono, dentro do
  comando oficial com referências, Craft Anything e economia de tokens;
  supervisor confere na entrega.
- Erro técnico desconhecido não aparece mais cru na tela: aviso curto
  em português (`friendlyError`).
- Tela de integrações não promete mais "status verdadeiro" de lista
  registrada à mão: agora diz "situação registrada".
- Textos técnicos removidos da tela: `location_id`, OAuth, webhook e
  código interno (DP-18) viraram português de uso.
- Teste de automação do Social Media Hub agora usa cliente, pacote e
  materiais na avaliação registrada (antes calculava e descartava).
- Bolinha do WhatsApp pausa a recarga na aba WhatsApp Auto, que já
  recarrega sozinha (era busca duplicada a cada 4s).
- Código morto removido: `ModulePlaceholder` sem uso e 5 warnings do
  lint (imports/variáveis sem uso).

## Corrigido na auditoria total (segunda passada)

- Abertura do app: o script da página tinha erro e nunca rodava.
- Venda fechada abre a ficha também em Fideliza, mini app, link
  inteligente (todos desligados) e Makers no Hub de quem vendeu; o
  comércio Fideliza fica ligado ao cliente.
- Cakto: evento interrompido no meio é retomado no reenvio, sem repetir
  pagamento, conciliação ou fila; busca por documento, e-mail e nome.
- Arquivo grande (referências, Social Media Hub e diagnóstico) vai direto
  ao armazenamento privado; antes o servidor recusava acima de ~4,5 MB.
- AI Hub: chave recusada ou resposta vazia passa para o próximo modelo.
- Prévia pública do site roda isolada da sessão do sistema.
- Erro técnico e texto de configuração não aparecem crus na tela.

## Achado, não corrigido aqui (decisão/risco maior)

- Buscar não é o 2º item visível do menu: fica no grupo Prospecção,
  que nasce fechado. Mover muda o menu aprovado — decisão de Pabllo.
- City pesa ~40 MB em `public/cidade-3d` (pessoas 31 MB). Comprimir
  assets sem mexer no visual aprovado é pacote próprio com prova visual.
- CSS com seletores repetidos em cascata (globals + visual): corrigir
  um seletor por vez com conferência mobile/desktop, nunca reescrever.
- Botões crus fora do design system em telas antigas: migrar quando a
  tela for mexida, fixando tamanhos únicos de ícone.
- Duplicação entre módulos de busca e bancos de mídia do WhatsApp:
  extrair base comum quando uma dessas telas for mexida.

## Pendente de chave/conta/decisão (não fingido)

Google Connect (Calendar/GA4/Search Console/Ads/Perfil da Empresa),
Reviews Google, Ads, Creative AI, WhatsApp Business oficial, assinatura
eletrônica externa, Apple Wallet, provedores gratuitos do AI Hub ainda
não conectados (Groq, Vercel AI Gateway, Google AI Studio) e teste da
Cloudflare na tela. Worker do WhatsApp precisa reiniciar para a vigia
de 30 minutos valer com o código novo.

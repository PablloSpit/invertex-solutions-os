# Auditoria de layout página por página — 23/12/2026

Método: leitura estática de todos os módulos/páginas + CSS global
(celular 390px e desktop) e capturas do Pabllo. Telas logadas não foram
abertas com sessão nesta rodada; a conferência visual final é no
aparelho dele. Hoje é a aba agenda de Leads (`/leads?aba=hoje`).

## Corrigido nesta rodada

- Topbar no celular: botão Sair cortado em 390px — escondido no topbar
  (continua no menu lateral).
- Espião Ticket: texto em classe decorativa `empty-line` (72×3px)
  transbordava — virou `note`; print da oferta mais baixo no celular.
- Assinar: classe de sucesso inexistente, card colado nas bordas e
  canvas de assinatura distorcido — corrigidos.
- Próximo Lead: destinos salvos estreitos (76px) quebrando
  Editar/Apagar, ícone invisível no escuro e slider de raio como campo
  de texto — corrigidos.
- Global: botões de ação em 2 colunas no celular (não largura total),
  quebra de palavra menos agressiva, contraste de placeholder/grupo do
  menu/"Online", fonte 16px em campos que disparavam zoom no iOS,
  abas com fade indicando rolagem, mapa de calor sem overflow em tela
  estreita, KPI sem quebrar valor, mapa de Criar lista mais baixo no
  celular, nome/e-mail em Usuários quebrando sem empurrar controles,
  erro de Configurações com cor do tema (legível no escuro).
- Comércio Fideliza: upload com tamanho, prévia nova, página pública e
  do cartão sem corte, proximidade alinhada, apagar cliente.

## Conferido sem problema estrutural

Login e Estoque (só ressalvas menores). Checkbox pequeno e alinhado em
todo o sistema já estava corrigido e foi reconferido.

## Achados que ficam como melhoria (sem mudar regra de negócio agora)

- Leads/Hoje: 13 abas roláveis e métricas/meta/ranking antes da lista,
  com meta duplicada na aba Hoje — reorganizar exige decisão de produto.
- Dashboard/Financeiro: gráfico SVG com rótulos pequenos no celular e
  cores fixas no modo escuro; páginas longas sem acordeões.
- Listas sem teto no JSX (Leads Todos, Contratos, Financeiro, filas de
  busca, Espião): paginar/"mostrar mais" é evolução recomendada.
- Formulários longos em 1 coluna (Contratos, NFC/Otimização Buscar,
  Studio detalhe) e ficha da Otimização Google abrindo depois da lista.
- Kanban de Leads rola na horizontal também no desktop (6 colunas).

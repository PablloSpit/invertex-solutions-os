# Esquema das planilhas (saneado)

Este diretório descreve a estrutura esperada das duas planilhas Google conectadas
ao sistema. **IDs, links e dados reais nunca entram neste repositório** — eles
ficam somente em variáveis de ambiente do servidor.

## Planilha Cérebro / CRM

Abas esperadas: Regras e Especificações; Leads Frios; Leads Quentes; Leads
Mornos; Leads Bloqueados; Busca e Limites; Fontes Sociais; Controle de Envio;
Contratos Fechados; Dashboard_Financeiro.

Campos principais de lead: data, empresa, endereço, telefone, e-mail, site,
ID do Lead, segmento, último/próximo contato, status, observações, links
(site/Google Maps/Instagram), primeiro contato, última resposta, tentativas,
entrou em contato, origem, última atividade, quem chamou/prospectou/criou/
vendeu/atendeu, motivo da perda, valor fechado, pagamento, gateway, parcelas,
extras, ID do projeto e data de entrega.

Regras: nunca apagar linhas; um lead em uma aba principal por vez; ID do Lead
estável e único; lead aguardando aprovação não entra como aprovado.

**Controle de Envio é aba derivada**: deve ser regenerado a partir das abas de
leads, nunca acumulado em snapshots. Contagem válida exige
`não chamados + enviados = total`; divergência gera alerta, não resumo gravado.

## Planilha do Dashboard Financeiro

Abas esperadas: Inicio_e_Conexoes, Config, Pessoas, Produtos, Estoque,
Estoque_Movimentos, Projetos, Projeto_Itens, Pagamentos, Taxas_Gateway,
Assinaturas, Custos, Lancamentos, Metas, Pos_Venda, Comissoes, Divisao_Lucros,
Cidades_Geo, Historico, Backups, Dashboard_Quem_Vendeu, Mapeamento_Cerebro,
Sincronizacao.

Configurações ainda não definidas permanecem editáveis e marcadas como
pendentes; taxas e percentuais reais ficam na configuração privada, não no
código público.

## Sincronização

- Supabase é a base transacional; as planilhas são o espelho editável conectado.
- Toda alteração relevante gera evento imediato em `sheet_sync_queue`
  (idempotente, com tentativas, erro e versão). A conferência periódica é só
  rede de segurança.
- Edição manual na planilha volta ao sistema pela conferência; conflito nunca
  sobrescreve silenciosamente.
- Credencial do Google somente no servidor/cofre.

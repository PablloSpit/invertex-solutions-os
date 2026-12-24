# Assinatura eletrônica — comparação de fornecedores (DP-11)

Levantamento em 24/12/2026 a partir de documentação/páginas oficiais e
guias públicos dos fornecedores. Custos NÃO são afirmados aqui: preço
depende de plano/volume e deve ser cotado na contratação. Tipo de
assinatura exigido (simples/avançada/qualificada ICP-Brasil) é decisão
dos sócios com orientação jurídica (DP-12; MP 2.200-2/2001 e Lei
14.063/2020). Módulo nasce desativado até a escolha.

| Critério | Clicksign | ZapSign | Autentique |
|---|---|---|---|
| API | REST API 3.0 (JSON:API), envelopes/documentos/modelos | REST, documentos/modelos/signatários | GraphQL, documentos/signatários/pastas |
| Webhooks | Sim, eventos de documento/signatário, segurança HMAC documentada | Sim, eventos doc_created/doc_signed/doc_refused/doc_viewed/doc_expired | Sim, eventos de documento/assinatura, assinatura HMAC |
| Ambiente de teste | Sandbox separado da produção | Sandbox (`sandbox.api.zapsign.com.br`) | Modo sandbox (documentos de teste) |
| Autenticação do signatário | Métodos configuráveis por documento (e-mail, SMS, WhatsApp, certificado etc., conforme plano) | Modos de autenticação configuráveis (tela, e-mail, SMS etc.) | E-mail/telefone e verificações adicionais conforme plano |
| Trilha de evidências | Relatório do documento/envelope com eventos | Registro de eventos e documento assinado | Registro de eventos e documento assinado |
| Armazenamento | Documento assinado baixável; guardar cópia no bucket privado | Links de download temporários: baixar e guardar cópia própria | Links do documento; guardar cópia própria |
| LGPD/legislação BR | Fornecedor brasileiro, assinatura eletrônica/digital | Fornecedor brasileiro | Fornecedor brasileiro |
| Custos | Cotar (plano/volume); não inventado aqui | API em planos superiores segundo guia público; cotar | Cotar por plano/créditos |
| Risco de integração | API mais completa, curva maior | API simples, webhook sem assinatura própria em alguns guias: usar header secreto + consulta de confirmação | GraphQL e limite de requisições menor |

Fontes consultadas (24/12/2026): documentação oficial Clicksign
(developers.clicksign.com), guia oficial ZapSign API
(blog.zapsign.com.br/zapsign-api) e documentação/guias públicos da
Autentique. Reconfirmar na contratação: API, webhook e plano mudam.

## Recomendação técnica (decisão é dos sócios)

Para o volume atual da InVertex, começar pelo fornecedor com sandbox +
webhook assinado + relatório de evidências baixável, testar um contrato
real em sandbox e só então ligar a flag `assinatura_eletronica`.
O adaptador já isola a troca: estados, signatários, webhook validado,
hash e evidências ficam no sistema; trocar de fornecedor não muda o
restante dos módulos.

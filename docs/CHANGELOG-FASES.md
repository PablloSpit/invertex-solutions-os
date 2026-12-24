# Registro de fases — Especificação Mestra (24/12/2026)

Formato do TXT §12 por fase: implementado, reutilizado,
tabelas/rotas/componentes alterados, integrações e testes, pendências
dos sócios, riscos, como testar manualmente e como reverter.

## Fase 0 — Auditoria e proteção (24/12/2026)

1. **Implementado:** auditoria completa em
   `docs/AUDITORIA-INVERTEX-OS-2026-12-24.md`; cópia da especificação em
   `docs/ESPECIFICACAO-MESTRA-INVERTEX-OS.txt`; rodada dos 4 pedidos das
   07:38 no PR #52 (abas Fideliza no topo, excluir comércio lógico e
   visível, cards compactos, Conexões IA preparadas).
2. **Reutilizado:** todo o sistema atual; nada apagado ou migrado.
3. **Alterados (PR #52):** Fideliza, Usuários, Configurações, ponte de
   agentes, `/api/mcp`, manifesto/OpenAPI, migration 032 (aditiva).
4. **Integrações/testes:** 254/254 testes, typecheck, lint, build,
   check-secrets; MCP sem chave = 401. Codex/Claude **não conectados**.
5. **Pendências dos sócios:** aplicar migration 032 no Supabase;
   decisão sobre backup do banco (exportação manual × plano pago);
   decisão da planilha CRM divergente; percentuais/reserva/metas
   [DEFINIR]; chave do Matheus.
6. **Riscos:** CSS em camadas; backup automático inexistente no plano
   Free; conferência visual logada pendente no aparelho.
7. **Testar manualmente:** Fideliza (abas no topo, botão excluir com
   digitar o nome — cancelar), Usuários (linhas compactas, Conexões IA
   "Preparado — não conectado"), Configurações compacta.
8. **Reverter:** fechar o PR #52 sem merge; após merge, revert do
   commit (migration 032 é aditiva e não quebra código anterior).

## Fases 1–5

Plano, escopo, migrations previstas e critérios de aceite na seção 9 da
auditoria. Cada fase entra aqui ao ser entregue, uma por vez.

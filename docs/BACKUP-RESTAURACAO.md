# Backup e restauração — InVertex Solutions

Atualizado em 02/01/2027: a cópia diária automática e o passo a passo
atual estão em `docs/PLANO-DE-RECUPERACAO.md`. O texto abaixo vale para a
exportação manual completa.

Limite real: o plano Free do Supabase não oferece backup automático
restaurável nem PITR verificável. Sem exportação manual, não há como
voltar o banco. Código volta pelo GitHub/Vercel; dado, só pela
exportação. Decisão dos sócios pendente: manter exportação manual ou
subir de plano.

## O que exportar (antes de cada migration e 1x por semana)

1. **Banco (schema + dados):** dump completo do Postgres.
2. **Arquivos:** bucket privado de documentos e bucket de marca do
   Fideliza (`fideliza-brand`) — dump de banco não traz arquivo.
3. **Configuração:** lista de variáveis de ambiente da Vercel (só
   nomes no registro; valores ficam no cofre dos sócios, nunca no
   GitHub nem em chat) e a chave do cofre (`VAULT_ENCRYPTION_KEY`),
   guardada separada do dump — sem ela, segredo cifrado não abre.
4. **Planilhas:** cópia da planilha CRM/financeiro (backup semanal do
   Apps Script, ver `docs/BACKUP-PLANILHA.md`, depende de ativação).

## Como exportar o banco

Opção A — painel: Supabase → projeto `invertex-solutions-os` →
Database → Backups/Export (quando o plano mostrar a opção), baixar e
guardar fora do GitHub.

Opção B — `pg_dump` no computador de um sócio (tutorial passo a passo
na hora de executar; a senha do banco nunca vai para chat/repo):

```bash
pg_dump "postgresql://postgres:[SENHA]@db.[REF].supabase.co:5432/postgres" \
  --no-owner --no-privileges -Fc \
  -f invertex-backup-AAAA-MM-DD.dump
```

Guardar em pasta privada dos sócios (nunca no repositório público),
com data no nome. Conferir tamanho > 0 e guardar pelo menos as 4
últimas exportações.

## Como restaurar (testar antes de precisar)

1. Criar projeto Supabase separado de teste (nunca restaurar por cima
   da produção sem decisão dos sócios).
2. `pg_restore --no-owner --no-privileges -d "postgresql://..." invertex-backup-AAAA-MM-DD.dump`
3. Subir os arquivos dos buckets no projeto de teste.
4. Apontar um ambiente de teste (variáveis próprias) e conferir:
   login, Dashboard, Leads, Clientes, Financeiro, Fideliza e Portal
   abrem com os dados da data do dump.
5. Registrar data, quem testou e resultado neste arquivo (abaixo).

Restauração em produção é ação destrutiva: só com ordem explícita do
Pabllo, exportação fresca antes e janela combinada com o Matheus.

## Registro de testes de restauração

| Data | Exportação | Restaurada em | Resultado | Quem |
| --- | --- | --- | --- | --- |
| — | nenhuma registrada ainda | — | pendente do primeiro teste dos sócios | — |

A prova automática que existe hoje é de schema: migrations 001–037
executadas em sequência em Postgres descartável (Fase 5), o que prova
que o banco pode ser recriado do zero pelo código — não substitui o
dump dos dados reais.

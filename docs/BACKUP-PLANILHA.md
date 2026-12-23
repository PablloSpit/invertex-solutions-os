# Backup semanal da planilha cérebro (preparado)

O backup roda no Apps Script da conta dona da planilha CRM, porque é ela
que tem acesso ao Drive. O código já está em
`spreadsheet/apps-script/Code.gs` (`createWeeklyBackup` +
`installWeeklyBackupTrigger`), mas **depende de acesso do dono para
ativar uma vez**:

1. Abrir o projeto do Apps Script da ponte (mesmo do Code.gs).
2. Colar o Code.gs atualizado e implantar nova versão da implantação
   existente (mesma URL /exec) — isso também libera a aba
   "Metas e Listas" e as colunas Nota/Decisor/Cargo do decisor/Lista.
3. Em Configurações do projeto → Propriedades do script, adicionar:
   - `BACKUP_FOLDER_ID` = ID da pasta de backups no Drive
   - `BACKUP_EDITOR_EMAILS` = e-mails de Pablo e Matheus, separados por
     vírgula (só eles recebem acesso de editor à cópia)
4. Rodar `installWeeklyBackupTrigger()` uma vez no editor e autorizar.
   A partir daí, todo domingo às 3h (America/Sao_Paulo) nasce
   `BACKUP CRM LEADS PROSPECT AAAA-MM-DD` na pasta, privada, só
   Pablo/Matheus como editores. Nada é apagado.

Sem esse passo do dono, nenhum backup é criado — o sistema não finge.

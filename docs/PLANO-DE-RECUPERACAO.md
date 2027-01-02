# Plano de recuperação — InVertex Solutions

Documento sem valor secreto: só nomes e passos.

## O que protege o sistema hoje

- Cópia diária do banco às 6h (horário de Brasília), cifrada, em pasta
  privada do Supabase (`system-backups`). Ficam 7 cópias diárias e 4
  semanais. Se a cópia do dia falhar, nenhuma antiga é apagada.
- Cada cópia é baixada, aberta e contada logo depois de criada. Só vira
  "boa" se as partes essenciais existirem e a quantidade de registros
  bater. O resultado fica em Monitor, Saúde do sistema.
- A cópia leva os dados das tabelas, a lista de acessos (sem senha) e a
  relação dos arquivos guardados (nome, tamanho e data).

## Limites do plano gratuito

- A cópia fica no mesmo projeto Supabase. Se o projeto inteiro for
  apagado, ela vai junto: baixe uma cópia por semana em Monitor.
- O conteúdo dos arquivos (fotos, PDFs, áudios) não entra na cópia, só a
  relação deles. Cópia dos arquivos em outro lugar exige espaço pago.
- Não há volta a um minuto exato. O plano pago do Supabase oferece isso.
- Senhas de acesso não são copiadas: após uma restauração completa, cada
  pessoa redefine a própria.
- A estrutura do banco é recriada pelas migrations do repositório.
- A verificação automática roda uma vez por dia e no botão do Monitor.

## Se o sistema sair do ar

1. Abra o endereço em outra rede. Se abrir, o problema é da internet local.
2. Na Vercel, veja a última publicação. Se ela falhou ou trouxe o
   problema, use "Instant Rollback" para a anterior.
3. No Supabase, veja se o projeto está pausado e reative.

## Se um dado for apagado por erro

1. Pare de alterar aquela parte do sistema.
2. Em Monitor, baixe a última cópia boa no computador de um sócio.
3. Localize o registro no arquivo e recoloque pela tela do módulo.
4. Nunca restaure por cima da produção sem ordem do Pabllo.

## Se o banco inteiro falhar

1. Crie um projeto Supabase novo, sem apagar o antigo.
2. Rode as migrations de `supabase/migrations` em ordem.
3. Abra a cópia com a `VAULT_ENCRYPTION_KEY` e insira as tabelas,
   começando por pessoas, clientes e contratos.
4. Recrie os acessos e peça a troca de senha.
5. Aponte a Vercel para o projeto novo e confira entrada, Clientes,
   Contratos e Financeiro antes de liberar o uso.

## Configurações que precisam existir no servidor (só nomes)

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `VAULT_ENCRYPTION_KEY`, `CRON_SECRET`.
As demais conexões estão em Configurações e no arquivo de exemplo.

A `VAULT_ENCRYPTION_KEY` nunca pode ser apagada nem trocada sem plano:
sem ela, chaves de IA, Cérebro Mestre, mesa do Diretor e cópias ficam
ilegíveis. Guarde uma via fora da Vercel, com os sócios.

## O que depende do Pabllo

- Guardar a via da `VAULT_ENCRYPTION_KEY` e baixar uma cópia por semana.
- Decidir se contrata plano pago para ter volta a minuto exato.

## Registro de provas

| Data | Prova | Resultado |
| --- | --- | --- |
| A cada cópia | Abrir, contar e conferir as partes essenciais, sem tocar na produção | Em Monitor |
| Pendente | Reerguer o sistema completo num projeto separado | Depende de projeto de teste |

# Assinatura de contratos

Aba interna: **Assinatura de contratos** (`/assinatura-contratos`), no grupo
Comercial, logo depois de Contratos.

Fluxo definido pelo Pabllo em 26/12/2026:

1. Na aba, gerar o link de assinatura do contrato e mandar para o cliente.
2. O link é único e temporário: vale **15 minutos**. Se o cliente não
   assinar nesse prazo, expira e é preciso gerar outro. Gerar um link novo
   revoga o anterior do mesmo contrato.
3. Na página do link, o cliente lê **todas as cláusulas**, informa o nome,
   desenha a assinatura no quadro, marca as caixinhas de aceite do contrato
   e da política de privacidade e clica em **Finalizar assinatura**.
4. Ao finalizar, a tela mostra **Contrato assinado** com o botão
   **Baixar contrato**: PDF com as cláusulas, o desenho da assinatura e a
   evidência do aceite (nome, data/hora, IP e os aceites marcados).
5. Depois de assinar, o link **não funciona mais**: reabrir mostra que já
   foi usado, sem exibir o contrato de novo. Por isso o download acontece
   na mesma tela, logo após finalizar.

Registro simples de aceite eletrônico por link (nome, desenho, data/hora,
IP e navegador guardados). Não é assinatura eletrônica qualificada nem
promete validade jurídica de provedor: a contratação de um provedor de
assinatura segue pendente (DP-11/DP-12).

Banco: migration `202612260053_assinatura_contrato_link_15min.sql`
(colunas de aceite/revogação e validade padrão de 15 minutos) precisa estar
aplicada no Supabase antes de publicar o código.

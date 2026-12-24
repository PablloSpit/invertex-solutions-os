# InVertex Design System v1.0 (Fase 1 — 24/12/2026)

Identidade vigente do Pabllo, sem migração para os hex do TXT
(#0B5EF1/#0B141F) sem aprovação dele. Nome na tela: só
**InVertex Solutions**, sem "OS". Logo oficial sem redesenhar,
distorcer ou recolorir.

## Tokens (`src/app/globals.css`, `:root`)

| Token | Valor | Uso |
| --- | --- | --- |
| `--navy` | `#0A1628` | navegação, títulos fortes |
| `--blue` | `#0057FF` | ação primária, link ativo, seleção |
| `--muted` | `#5B6B82` | texto secundário |
| `--bg` / `--surface` | `#f6f8fc` / `#ffffff` | fundo claro / card |
| `--ok` / `--warn` / `--danger` | verde / âmbar / vermelho | **só estado**, nunca decoração |
| `--space-1..8` | 4, 8, 12, 16, 20, 24, 32px | espaçamento (múltiplos de 4) |
| `--radius` / `--radius-sm` / `--radius-xs` | 18 / 12 / 8px | card / controle / detalhe |
| `--text-xs..xl` | 12–24px | escala tipográfica (Inter) |
| `--control-h` / `--control-h-sm` | 44 / 38px | altura de botão e campo |
| `--shadow` / `--shadow-sm` | sombra discreta | card e popover |
| `--z-overlay..toast` | 55–140 | camadas (menu, popover, modal, toast) |

Alterar um token reflete em todos os componentes. Valor solto em tela
nova é defeito: usar token ou justificar.

## Componentes (`src/components/ui/index.tsx`)

Biblioteca reutilizável que consolida os padrões já aprovados nas telas
(classes `.btn`, `.field`, `.card`, `.tabs`, `.badge`, `.empty-state`):

- **Botões:** `Button` (primary azul, secondary azul-marinho, ghost
  branco com borda, danger vermelho; `loading` impede envio duplicado),
  `IconButton` (sempre com `label` acessível).
- **Campos:** `Field` (rótulo + dica curta), `TextInput`, `Select`,
  `Textarea`, `SearchInput`, `FilterBar`.
- **Dados:** `StatCard`, `StatusBadge` (ok/warn/danger/neutral/info),
  `DataTable` (rolagem dentro do contêiner, nunca na página).
- **Estados:** `EmptyState`, `LoadingState`, `ErrorState` — toda
  listagem tem carregando, vazio e erro honestos.
- **Navegação:** `Tabs` (rolagem interna, contador opcional),
  `PageHeader` (título + ajuda de **uma linha** + ações).
- **Sobreposição:** `Modal`, `ConfirmDialog` (ação crítica/destrutiva
  sempre confirma), `Drawer`, `Toast`/`useToast` (feedback objetivo).
- **Permissão:** `PermissionGate` esconde por papel/módulo/ação — a
  validação que vale é a do servidor/banco.
- **Avatar:** `UserAvatar` (foto do Google ou iniciais).

Componentes de módulo existentes (38) continuam valendo; tela nova usa
a biblioteca, tela antiga migra aos poucos sem redesenho.

## Ícones

Uma biblioteca/estilo só: SVG de traço 1,8–2px, cantos arredondados,
24×24 (mesmo desenho do menu). Sem emoji como ícone de interface.
Ícone de marca (WhatsApp, Google etc.) é arquivo real, nunca redesenhado.

## Responsividade

- Desktop: sidebar fixa recolhível (ícones), grupos recolhíveis,
  página atual destacada.
- Celular: menu em drawer que fecha ao navegar; tabelas e abas rolam
  dentro do próprio contêiner; formulário em coluna única; botão com
  toque confortável (mín. 38–44px).
- Sem rolagem horizontal global (`overflow-x: clip`); texto longo quebra.
- Foco visível (`:focus-visible`), contraste e navegação por teclado
  utilizáveis; campo com 16px no celular para não dar zoom no iOS.

## Tema

Claro é o padrão. O modo escuro opcional já publicado continua
consistente nos componentes novos; não criar alternância incompleta.

## Regras de interação

- Botão sem ação não existe; toda ação dá feedback de sucesso/erro.
- Erro explica o problema sem expor dado sensível nem erro técnico cru.
- Dado fictício sempre rotulado (ex.: comércio de teste); comércio real
  sem rótulo.
- Ajuda de tela: uma linha curta. Sem texto explicativo longo, sem
  cara de IA, sem poluição visual.

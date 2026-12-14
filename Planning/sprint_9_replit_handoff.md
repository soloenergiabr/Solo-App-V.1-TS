# Sprint 9 — Solo Pro no Replit: o que precisa ser feito

Contexto: estamos migrando todos os clientes com inversor para o Solo App (soloapp.com.br). O Solo Pro
é a fonte da verdade do cliente: ele puxa do Solo App a lista de usinas das nossas contas de
monitoramento, uma pessoa confirma qual usina é de qual cliente, preenche o que falta e clica em
"Enviar para o Solo App". O código já está pronto na branch `sprint-9-migracao` (9 commits, rebaseada sobre o `main` de
2026-12-14 "Published your App" 64484e8; typecheck limpo, testes passando). Falta colocar no ar no Replit.

**Importante:** a migração não pode mandar nenhuma mensagem a cliente (e-mail/WhatsApp). O código já
garante isso; não ligue nada de notificação para esses fluxos.

## 1. Merge e banco

1. `git fetch && git checkout main && git merge --ff-only origin/sprint-9-migracao` (fast-forward:
   a branch já está em cima do `main` atual; se o `main` andou de novo, me avise que eu rebaseio).
2. Aplicar o banco. O `post-merge.sh` já roda `pnpm --filter db push` e depois
   `pnpm --filter db migrate`. **Se o `push` travar no prompt interativo** (acontece neste repo),
   cancele e rode só `pnpm --filter @workspace/db migrate`: o arquivo novo
   `lib/db/migrations/047_migracao_solo_app.sql` cria tudo de forma idempotente:
   - tabela nova `provider_plant_matches`;
   - em `plants`: `soloapp_plant_id`, `enel_installation_number`, `enel_login`, `enel_password_enc`,
     `soloapp_synced_at`, `soloapp_sync_error`.
3. Conferir: `psql "$DATABASE_URL" -c "\d provider_plant_matches"` e
   `psql "$DATABASE_URL" -c "select filename from schema_migrations order by 1 desc limit 3"`.

## 2. Secrets (Replit → Secrets, nunca no código nem no `.replit`)

| Secret | Valor |
|---|---|
| `SOLOAPP_URL` | `https://soloapp.com.br` |
| `SOLOAPP_API_TOKEN` | o Mateus te passa por canal privado. É o mesmo valor de `SOLO_PRO_API_TOKEN` no servidor do Solo App. |
| `ENEL_CREDENTIALS_KEY` | gere você: `openssl rand -hex 32` (64 caracteres hex). Guarde só no Secrets. Se essa chave mudar ou se perder, as senhas Enel já gravadas no Pro ficam ilegíveis (é preciso digitar de novo). |

## 3. Testes e publicação

1. `pnpm --filter @workspace/api-server test` → 203 testes passam. Sem `DATABASE_URL` de teste, 9 arquivos
   que precisam de banco falham ao carregar, igual no `main`.
2. `pnpm --filter @workspace/solo-energia exec tsc --noEmit` → limpo.
3. Publicar. Conferir que o menu interno tem o item **"Migração Solo App"** (`/interno/migracao`).

## 4. Clientes legados do Jestor

Não precisa fazer nada: o import (`import:jestor-usinas`) já rodou no banco em 2026-12-14 (58 clientes,
65 usinas). Ele criou só clientes/usinas de projetos concluídos, com `origem = 'jestor'` e "Legado Jestor" nas observações.

## 5. Teste de ponta a ponta (com o Mateus)

Só funciona depois que o Solo App estiver no ar com o token (o Mateus avisa).
1. Em `/interno/migracao`, clicar **"Atualizar inventário"**: devem aparecer ~91 usinas.
2. Não confirmar nem enviar nada sozinho: o Mateus revisa os casamentos e envia o primeiro cliente
   (Egilson Barroso) para validar que ele é atualizado no Solo App, não duplicado.

## O que mudou no código (para revisão)

- `lib/db`: schema `migracao.ts`, colunas novas em `plants`, migração SQL 047.
- `api-server`: rotas `/internal/migracao*` e `PATCH /internal/plants/:id/enel`; libs
  `plant-matching`, `soloapp-client`, `soloapp-payload`, `enel-credentials` (AES-256-GCM),
  `migracao-sync`. A senha Enel nunca aparece em resposta de API nem em log, e é apagada do Pro
  depois que o Solo App a usa.
- `solo-energia` (front): página `pages/interno/migracao.tsx`, botão "Enviar ao Solo App" na usina.
- `scripts`: `import-jestor-usinas.ts` + `jestor-usinas-map.ts`.

Dúvidas: falar com o Mateus antes de mudar qualquer coisa nesses fluxos.

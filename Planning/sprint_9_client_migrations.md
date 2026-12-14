# Sprint 9 — Migração de clientes: inversores ↔ clientes, Solo Pro → Solo App

## Status: design aprovado (2026-12-13), plano de implementação abaixo

## Intenção

Colocar no Solo App **todo cliente que tem inversor**, com usina, inversores e o histórico real de
geração. A base atual é legada (Jestor) e imprecisa, então o ponto de partida é o que é verdade hoje:
**os inversores que estão nas nossas contas de monitoramento**. Cada inversor é casado com o cliente
real, o que faltar é preenchido à mão, e o cliente é enviado ao Solo App.

O **Solo Pro é a fonte da verdade do cliente**. A migração usa o mesmo caminho que todo projeto novo
vai usar depois: "Enviar para o Solo App" a partir do Solo Pro. Construímos a ponte uma vez e ela
serve aos dois casos.

Login da Enel: **desejável, não obrigatório**. O cliente pode ir para o Solo App sem ele e o login
entra depois (decisão do usuário, 2026-12-13). O Pro marca "Enel pendente" e um reenvio completa.

## Objetivos

1. **Inventário:** listar todas as usinas de todas as contas de provedor que o Solo App já acessa
   (Solarman, CSI, Leapton, Solis, Hoymiles, Solplanet, Deye, Auxsol), indicando quais já estão
   vinculadas a cliente no Solo App.
2. **Base de clientes no Pro completa:** trazer para o Pro os clientes e usinas concluídos do Jestor
   que ainda não estão lá (o Pro tem 54 clientes e 44 usinas; o Jestor tem 62 usinas ativas e 96
   projetos concluídos). Sem isso o casamento não tem com quem casar.
3. **Casamento:** sugerir automaticamente o cliente/usina do Pro para cada usina de provedor.
   Uma pessoa confirma, troca ou marca como "sem cliente" / "ignorar".
4. **Preenchimento manual:** uma tela no Pro mostra, por cliente, o que falta. **Bloqueiam o envio:**
   CPF/CNPJ e e-mail (obrigatórios e únicos no Solo App). **Pendências que não bloqueiam:** login e
   senha da Enel, nº de instalação (UC), telefone e data de ativação; podem ser enviados depois.
5. **Envio ao Solo App:** cria ou atualiza no Solo App o Client, Plant, Inverter(s), ConsumerUnit
   e a conexão Faturapi com o login da Enel. O Pro guarda o `soloapp_id` retornado.
6. **Histórico de geração:** depois do envio, o Solo App puxa o histórico completo de cada inversor
   desde a ativação e preenche os gráficos.

## Fora do escopo (backlog, ver `Planning/todo.md`)

- Faturas desde o início da geração para todos os clientes (backfill Faturapi).
- Ciclo de faturamento Enel: defasagem entre o ciclo da UC geradora e o da UC do rateio.
- Chamado/manutenção no Solo App → ordem de serviço de O&M no Solo Pro.
- Plano de adesão com os clientes.
- Senha SMTP em texto puro em `Planning/assets/env_dokploy.md` (trocar a senha e tirar do arquivo).

## Antiobjetivos (falha mesmo que "funcione")

- **Nenhuma mensagem a cliente durante a migração.** O contato vem com o plano de adesão. A importação
  não dispara e-mail nem WhatsApp (respeitar `CLIENT_NOTIFICATIONS_ENABLED` e não criar notificação).
- **Nenhum cliente duplicado** no Solo App. Os já onboarded (Deda Studart, Egilson Barroso, Samia)
  devem ser atualizados, não recriados. Reenviar o mesmo cliente é idempotente.
- **Nenhum inversor ligado ao cliente errado** sem confirmação humana. Sugestão automática nunca é
  enviada sozinha.
- **Senha da Enel nunca em texto puro** em planilha, log, CSV ou banco.
- Não travar contas de provedor (CSI bloqueia por 5 min após falhas de login; Solarman tem fila por host).

## Restrições conhecidas

- **Banco do Solo Pro** (Replit, host `helium`) só é acessível de dentro do Replit. Escrita no Pro =
  rotas da API do Pro ou script rodado no Replit. Sempre `git fetch` antes de trabalhar no Pro.
- **Banco do Solo App** (Postgres em Docker na VPS `openclaw-vps`, container `solo-energy-postgres-prod`)
  via ssh. Build na VPS leva ~1 h, disco apertado, a VPS também roda o OpenClaw.
- As credenciais dos provedores ficam no Solo App (`.env` e criptografadas). Por isso **o inventário
  é feito pelo Solo App** e o Pro o consome via API.
- `Client` no Solo App exige `email` e `cpfCnpj` únicos. Esses dois campos bloqueiam o envio.
- O histórico completo hoje só existe para a família Solarman (`solarman`, `csi`, via
  `solarman-backfill.service.ts`). Os outros provedores só têm dia/mês/ano corrente (Solis com stubs).
- O trabalho da Sprint 8 (CSI/Leapton/Solis) está **sem commit** no Solo App. Precisa ser commitado
  antes de começar.

## Abordagens consideradas

| | Abordagem | Troca |
|---|---|---|
| **A (escolhida)** | Pro é o mestre. O Pro puxa o inventário do Solo App, casa, preenche e envia ao Solo App por API. | Exige tela no Pro e API de entrada no Solo App, mas a migração e a integração definitiva viram o mesmo caminho. |
| B | Planilha intermediária + script de importação único | Mais rápido para esta migração, mas a integração Pro→App continua por fazer, a planilha desatualiza e as senhas da Enel ficariam em planilha. |
| C | Solo App faz o casamento, o Pro copia | Contraria a regra de que o cliente nasce no Pro. |

Escolhida pelo usuário: **A**.

## Desenho

### Fluxo

```
Contas de provedor ──listPlants──▶ Solo App  GET /api/integration/provider-plants
                                                  │ (token de serviço)
                                                  ▼
Jestor CSVs ──import──▶ Solo Pro: clients / plants ◀── casamento ── provider_plant_matches
                                     │  tela /interno/migracao (confirmar + preencher)
                                     ▼
                     POST /api/integration/clients/import  (Solo App, idempotente)
                                     │
                                     ├─ Client / Plant / Inverter / ConsumerUnit
                                     ├─ Faturapi: conexão com login Enel
                                     └─ fila de backfill de histórico por inversor
```

### Solo App: dois endpoints novos (`/api/integration/*`)

Autenticação por token de serviço (`SOLO_PRO_API_TOKEN` no header `Authorization: Bearer`), separada
da sessão de admin. Rate limit próprio.

**`GET /api/integration/provider-plants`**: percorre os provedores configurados na factory e chama
`listPlants()` em cada um. Retorna uma lista normalizada: `provider`, `providerPlantId`, nome,
potência kWp, endereço/cidade, status, último dado, nº de inversores/seriais quando o provedor informa,
e `linked` (`clientId`/`inverterId` no Solo App, se já existir `Inverter` com esse provider+id).
Um provedor que falha não derruba os outros: o erro dele vai em `errors[]`. O resultado fica em cache
de alguns minutos para não martelar as contas.

**`POST /api/integration/clients/import`**: payload com cliente, usina, inversores, UC e credencial Enel.
- Upsert do `Client` por `cpfCnpj`, depois por `soloappId`, depois por `email`. Conflito (CPF de um,
  e-mail de outro) devolve 409 com os dois ids e não grava nada.
- Upsert da `Plant` por (cliente, `provider`+`providerPlantId`), e do `Inverter` por
  (`provider`, `providerId`). Um inversor já ligado a **outro** cliente devolve 409.
- `ConsumerUnit` (geradora) pelo nº de instalação.
- Credencial Enel (opcional) → `faturapi-admin.service.createConnection` (a Faturapi guarda a credencial).
  O Solo App guarda só o `credentialsHint`.
- Cria o `User` do cliente sem enviar convite nem notificação.
- Enfileira o backfill de histórico e responde logo, sem esperar o backfill:
  `{ clientId, plantId, inverterIds, consumerUnitId, backfill: 'queued' | 'unsupported' }`.
- Tudo numa transação, menos a chamada à Faturapi. Se ela falhar, o cliente fica criado e
  `faturapi: 'error'` vem na resposta para reenvio.

### Solo App: backfill de histórico genérico

- Adicionar ao `InverterApiRepository` um método opcional `getDailyHistory(from, to)` e/ou
  `getMonthlyHistory(from, to)` que devolve séries. O padrão lança "não suportado".
- Um `HistoryBackfillService` genérico grava `GenerationUnit` (tipos daily/monthly/yearly) com
  `providerRecordId` determinístico, o que torna a reexecução idempotente. Ele reusa a lógica do
  `solarman-backfill.service.ts`, que passa a ser só uma implementação.
- Fila com 1 job por vez por provedor e checkpoint de progresso. Status no `Inverter`
  (`providerMetadata.backfill`).
- Ordem de implementação dos provedores: **pelo número de usinas que o inventário (tarefa 1)
  mostrar**. Solarman/CSI já existem. Provedor sem histórico importa com `backfill: 'unsupported'`
  e passa a gerar dados do dia em diante.

### Solo Pro: importação do Jestor

Script `scripts/src/import-jestor-usinas.ts` (roda no Replit, idempotente):
- Lê a planilha de Usinas (`ccbb54e9…csv`, 98 linhas) e a de Projetos (`6f3f47f5…csv`, 150 linhas).
  O arquivo `702b8a…csv` é o daily report pessoal e **não entra**.
- Para cada usina **Ativa** ou projeto **Concluído** do tipo Usina: acha ou cria o `client`
  (telefone normalizado, depois nome normalizado) com `origem = 'jestor'`, e cria a `plant` se ainda
  não existe (potência, data de início/ativação, Drive, tipo).
- Gera um relatório (criados / já existentes / ambíguos). Os ambíguos são resolvidos na tela.

### Solo Pro: tabela `provider_plant_matches`

```
id, provider, provider_plant_id (único com provider), provider_name, kwp, city, address,
last_data_at, raw jsonb, soloapp_linked_client_id,
suggested_plant_id, suggestion_score, suggestion_reason,
status: 'sugerido' | 'confirmado' | 'sem_cliente' | 'ignorado',
plant_id (confirmado), confirmed_by, confirmed_at, created_at, updated_at
```

E em `plants`: `soloapp_plant_id`, `enel_installation_number`, `enel_login`, `enel_password_enc`
(AES-GCM com `ENEL_CREDENTIALS_KEY`, apagada depois de um envio bem-sucedido), `soloapp_synced_at`,
`soloapp_sync_error`.

### Solo Pro: casamento automático

Score de 0 a 100 entre a usina do provedor e cada `plant` do Pro:
- semelhança de nome, com tokens normalizados sem acento e sem "kWp", "residência" etc.
  (o nome da usina no provedor costuma ser o nome do cliente);
- potência dentro de ±10 %;
- cidade igual;
- se o Solo App já vincula essa usina a um cliente com `soloappId` conhecido no Pro, o casamento é
  automático com score 100, mas ainda aparece para confirmação.

A melhor sugestão é gravada. Abaixo de 50 vira "sem sugestão". Nada é confirmado sozinho.

### Solo Pro: tela `/interno/migracao`

```
Migração para o Solo App          [Atualizar inventário]   312 usinas · 41 confirmadas · 12 prontas
Filtros: provedor ▾  status ▾  pronto p/ enviar ☐

Provedor   Usina no provedor     kWp   Cidade      Sugestão Pro              Score  Status
solarman   Samia Sombra          11.2  Fortaleza   Samira Sombra – 11.16 kWp  92    [Confirmar][Trocar][Ignorar]
leapton    BW-2231…              8.5   Eusébio     —                           —     [Escolher cliente][Novo cliente]
```

Ao confirmar abre o painel do cliente: campos que faltam (CPF/CNPJ, e-mail, telefone, login/senha
Enel, nº instalação, data de ativação) e o botão **Enviar para o Solo App**, que fica habilitado
quando CPF/CNPJ e e-mail estão preenchidos. As pendências restantes aparecem como selos
("Enel pendente", "UC pendente") e um reenvio depois de preenchê-las atualiza o Solo App. Também há envio em lote dos prontos. Cada linha mostra o resultado do
envio (ok / erro com mensagem / backfill em andamento).

O mesmo botão "Enviar para o Solo App" aparece no card da usina dentro do projeto, para projetos novos.

## Decisões de quem escreveu o design (revisar)

- Migração não contata cliente: login criado em silêncio, sem e-mail/WhatsApp.
- Senha Enel criptografada no Pro e apagada após envio bem-sucedido; a cópia real fica na Faturapi.
- Usinas do Pro sem usina de provedor correspondente ficam listadas como "sem inversor nas nossas
  contas" e saem desta sprint.
- Primeiro passo: commitar o trabalho da Sprint 8 que está pendente no Solo App.

## Deixado para quem constrói

- Nomes exatos de arquivos e rotas, e a forma de reaproveitar `register-inverter` / `create-inverter`.
- Detalhe do algoritmo de semelhança de nome (biblioteca ou implementação própria).
- Tamanho do cache do inventário e limites de rate.

## Pedido original (2026-12-13)

> Preparação para migrar todos os clientes para o Solo App; nem todos têm inversor integrado, alguns
> são O&M. Começar saneando (dado legado). Primeiro puxar todos os inversores sob nosso controle e
> casar com os clientes certos numa lista; o que não casar, fazer à mão. Depois importar todos no
> Solo App com usinas, inversores e o histórico completo do monitoramento. [Faturas desde o início
> da geração, ciclo de faturamento Enel e chamado → OS no Pro: backlog.] Quando o cliente vem do
> Solo Pro, ele já precisa ter o login da Enel.

Fontes: Jestor Usinas `Downloads/ccbb54e9…csv`, Jestor Projetos `Downloads/6f3f47f5…csv`,
export do Pro `Downloads/clientes-projetos-fichas-usinas.csv`, repo Pro
`Desktop/Projetos/Solo Energia/Apps/solo-pro`.

---

# Plano de implementação — Sprint 9

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** inventário de usinas dos provedores → casamento com clientes no Solo Pro → envio idempotente ao Solo App com histórico de geração.

**Architecture:** o Solo App expõe `/api/integration/*` (token de serviço): inventário e importação. O Solo Pro guarda o casamento (`provider_plant_matches`), mostra a tela `/interno/migracao` e chama o Solo App. O backfill de histórico vira um serviço genérico com fila por provedor.

**Tech Stack:** Solo App: Next.js route handlers + Prisma 6 + Vitest (`npm test`). Solo Pro: Express 5 + Drizzle + Vitest (`pnpm --filter @workspace/api-server test`), React/Vite + wouter + react-query.

**Spec:** este arquivo, seções acima.

## Global Constraints

- Repos: Solo App = `Solo-App-V.1-TS` (push `main`); Solo Pro = `Desktop/Projetos/Solo Energia/Apps/solo-pro` (`git fetch` antes; push `main`, Replit publica).
- Token de serviço: env `SOLO_PRO_API_TOKEN` no Solo App = `SOLOAPP_API_TOKEN` no Pro; header `Authorization: Bearer <token>`; comparação em tempo constante.
- Pro precisa de `SOLOAPP_URL` (prod `https://soloapp.com.br`) e `ENEL_CREDENTIALS_KEY` (32 bytes base64).
- CPF/CNPJ trafega e é comparado **só com dígitos**; e-mail em minúsculas e sem espaços.
- Bloqueiam o envio: CPF/CNPJ (11 ou 14 dígitos) e e-mail. O resto é pendência.
- Importação nunca cria `Notification`, nunca envia e-mail/WhatsApp.
- Senha Enel: nunca em log, nunca em resposta de API, nunca em texto puro no banco.
- Provedores no inventário: `solis, solplanet, solarman, csi, leapton, hoymiles, deye, auxsol` (um por vez, sequencial).
- Textos de UI em português.

## Review Focus

1. **Mesmo cliente com 2 usinas** (2 usinas de provedor, 1 cliente no Pro) → 1 `Client` no Solo App e 2 `Plant`. Teste na Task 4.
2. **Uma usina de provedor com vários inversores** → todos os inversores vão na mesma `Plant`. Teste na Task 4.
3. **Nome aproximado** ("Samia Sombra" × "Samira Sombra – 11.16 kWp"): sugere com score alto, mas nunca confirma sozinho. Teste na Task 9.
4. **Reenvio depois de falha parcial** (Faturapi falhou) → reenviar não duplica nada e tenta a Faturapi de novo. Teste na Task 4.
5. **CPF formatado diferente** ("123.456.789-00" × "12345678900") → mesmo cliente. Testes nas Tasks 4 e 11.

---

### Task 0: Commitar a Sprint 8 pendente (Solo App)

- [ ] `npm test -- --run src/backend/generation` → PASS (incl. `csi-leapton.inverter-api.repository.test.ts`).
- [ ] `npm run typecheck` → sem erros novos.
- [ ] Commit só dos arquivos da Sprint 8 listados em `git status` (adapters CSI/Leapton, Solis fix, rota de alertas, admin UI, `scripts/test-csi-leapton.ts`, `Planning/sprint_8_*.md`): `feat(inverters): integração CSI e Leapton, fix Solis (sprint 8)`.

### Task 1: Serviço de inventário (Solo App)

**Files:**
- Create: `src/backend/integration/provider-inventory.service.ts`
- Test: `src/backend/integration/__tests__/provider-inventory.service.test.ts`

**Interfaces — Produces:**
```ts
export const INVENTORY_PROVIDERS = ['solis','solplanet','solarman','csi','leapton','hoymiles','deye','auxsol'] as const
export type InventoryPlant = ProviderPlant & {
  provider: string
  linked: { clientId: string; clientName: string; inverterId: string; plantId: string | null } | null
}
export type InventoryResult = { generatedAt: string; plants: InventoryPlant[]; errors: { provider: string; message: string }[] }
export async function getProviderInventory(opts?: { force?: boolean; now?: Date }): Promise<InventoryResult>
```

- [ ] **Teste (falha):** com `InverterApiFactory.createForProvider` mockado: `solarman` devolve 2 usinas, `csi` lança `Error('USER_LOCKED')`, o resto devolve `[]` →
  `plants.length === 2`, `errors` contém `{ provider: 'csi', message: 'USER_LOCKED' }`.
- [ ] **Teste (falha):** `prisma.inverter.findMany` devolve inversor `{provider:'solarman', providerId:'3113634', clientId:'client_1', client:{name:'Samia'}}` → a usina `id:'3113634'` tem `linked.clientId === 'client_1'`; a outra tem `linked === null`. Casar por `providerId` OU `providerPlantId`.
- [ ] **Teste (falha):** duas chamadas em 5 min chamam `listPlants` uma vez só; `force: true` ignora o cache; após `now + 5 min` busca de novo.
- [ ] Rodar `npm test -- --run src/backend/integration` → FAIL.
- [ ] Implementar. Provedores em sequência (não paralelo: Solarman/CSI travam). Ignorar inversores com `deletedAt`.
- [ ] Rodar → PASS. Commit `feat(integration): inventário de usinas de todos os provedores`.

### Task 2: Token de serviço + `GET /api/integration/provider-plants` (Solo App)

**Files:**
- Create: `src/backend/integration/service-auth.ts`, `src/app/api/integration/provider-plants/route.ts`
- Test: `src/app/api/integration/provider-plants/route.test.ts`
- Modify: `env.example` (+ `SOLO_PRO_API_TOKEN=`)

**Interfaces — Produces:** `export function requireServiceToken(req: NextRequest): void` — lança erro com `status 401` (token errado/ausente) ou `503` (env não configurada), usando `crypto.timingSafeEqual`.

- [ ] **Testes (falha):** sem header → 401; token errado → 401; env vazia → 503; token certo → 200 com o corpo de `getProviderInventory()`; `?force=1` passa `{force:true}`.
- [ ] **Teste (falha):** 31ª chamada no mesmo minuto → 429 (limite em memória de 30/min por rota `/api/integration/*`).
- [ ] Implementar com `withHandle`. Não usar `AuthMiddleware`.
- [ ] PASS. Commit `feat(integration): rota de inventário com token de serviço`.

### Task 3: Fila de backfill de histórico genérica (Solo App)

**Files:**
- Modify: `src/backend/generation/repositories/inverter-api.repository.ts`
- Create: `src/backend/generation/history-backfill.service.ts`, `src/backend/generation/backfill-queue.ts`
- Test: `src/backend/generation/__tests__/history-backfill.service.test.ts`

**Interfaces — Produces:**
```ts
// InverterApiRepository (métodos com implementação padrão)
supportsHistory(): boolean                                   // padrão false
async getMonthlyHistory(year: number): Promise<{ month: number; energyKwh: number }[]>   // padrão lança UnsupportedHistoryError
async getDailyHistory(year: number, month: number): Promise<{ day: number; energyKwh: number }[]>
export class UnsupportedHistoryError extends Error {}

// history-backfill.service.ts
export function canBackfill(provider: string): boolean       // SOLARMAN_FAMILY ou supportsHistory()
export async function backfillInverterHistory(inverter: InverterModel, opts: { from: Date; now?: Date; dailyMonths?: number }): Promise<{ created: number; updated: number }>

// backfill-queue.ts
export function enqueueBackfill(inverterId: string): 'queued' | 'unsupported'
```

- [ ] **Testes (falha):**
  - provider `solarman` → delega a `backfillSolarmanHistory`.
  - provider com `supportsHistory()` → grava `GenerationUnit` `month` de `from` até `now` e `day` dos últimos `dailyMonths` meses, `providerRecordId = "<provider>:<type>:<YYYY-MM[-DD]>"`, timestamp meio-dia UTC (igual ao Solarman).
  - rodar 2× → 2ª vez só `updated`, nenhum `created`.
  - `enqueueBackfill` de provider sem histórico → `'unsupported'` e não chama nada.
  - fila: 2 inversores do mesmo provider rodam em série; status gravado em `inverter.providerMetadata.backfill = { status: 'queued'|'running'|'done'|'error', finishedAt?, error? }`.
- [ ] Implementar. Extrair a lógica de `upsert`/`periodKey` do `solarman-backfill.service.ts` para reuso, sem mudar o comportamento dele (os testes existentes continuam passando).
- [ ] PASS em `npm test -- --run src/backend/generation`. Commit `feat(generation): backfill de histórico genérico com fila por provedor`.

### Task 4: Caso de uso de importação (Solo App)

**Files:**
- Create: `src/backend/integration/import-client.schema.ts`, `src/backend/integration/import-client.use-case.ts`
- Test: `src/backend/integration/__tests__/import-client.use-case.test.ts`

**Interfaces — Produces:**
```ts
export const ProImportPayloadSchema = z.object({
  source: z.object({ proClientId: z.number().int(), proPlantId: z.number().int() }),
  client: z.object({ name: z.string().min(1), cpfCnpj: z.string(), email: z.string().email(),
                     phone: z.string().optional(), address: z.string().optional(), soloappId: z.string().optional() }),
  plant: z.object({ name: z.string().min(1), installedPowerKw: z.number().optional(), address: z.string().optional(),
                    city: z.string().optional(), state: z.string().optional(), activatedAt: z.string().date().optional() }),
  inverters: z.array(z.object({ provider: z.string(), providerId: z.string(), providerPlantId: z.string().optional(),
                    providerPlantName: z.string().optional(), serialNumber: z.string().optional(),
                    manufacturer: z.string().optional(), nominalPowerKw: z.number().optional() })).min(1),
  consumerUnit: z.object({ installationNumber: z.string(), clientNumber: z.string().optional(),
                    accountHolder: z.string().optional(), distributor: z.string().default('Enel CE') }).optional(),
  enel: z.object({ login: z.string(), password: z.string(), source: z.enum(['pessoa','empresa']).default('pessoa') }).optional(),
})
// cpfCnpj é normalizado para dígitos e precisa ter 11 ou 14; email vira lowercase/trim.
export type ImportResult = {
  clientId: string; clientCreated: boolean; plantId: string; inverterIds: string[]; consumerUnitId: string | null
  faturapi: 'connected' | 'already_connected' | 'skipped' | 'error'; faturapiError?: string
  backfill: Record<string, 'queued' | 'unsupported'>
}
export class ImportConflictError extends Error { constructor(message: string, public details: Record<string, string>) }
export async function importClientFromPro(input: unknown): Promise<ImportResult>
```

- [ ] **Testes (falha)** — Prisma de teste com mocks no estilo de `src/app/api/client/plants/route.test.ts`:
  - cliente novo → cria `Client` (status `client`, `indicationCode` gerado), `User` do cliente (senha padrão `solo@2026` com o mesmo hash do seed, sem convite), `Plant` (`validationStatus: 'approved'`), inversores (`syncEnabled: true`, `installedAt = activatedAt`), UC geradora; `clientCreated: true`.
  - reenviar o mesmo payload → nada criado de novo, `clientCreated: false`, mesmos ids.
  - lookup: CPF `"123.456.789-00"` acha cliente salvo como `"12345678900"`; sem CPF igual, acha por `soloappId`; depois por e-mail.
  - CPF acha cliente A e e-mail pertence a cliente B → `ImportConflictError` com `{ byCpf, byEmail }`, nada gravado.
  - inversor (`provider`,`providerId`) já ligado a outro cliente → `ImportConflictError`.
  - mesmo cliente, segunda usina (outro `providerPlantId`) → 1 cliente, 2 plants.
  - 3 inversores no payload → 3 `Inverter` na mesma `plantId`.
  - sem `enel` → `faturapi: 'skipped'`; com `enel` e Faturapi lançando → cliente persiste, `faturapi: 'error'`, `faturapiError` sem a senha; reenvio chama a Faturapi de novo; cliente que já tem `FaturapiConnection` → `'already_connected'`.
  - nenhum `prisma.notification.create`, nenhum `mail`/WhatsApp chamado.
  - `backfill` = resultado de `enqueueBackfill` (Task 3) por inversor.
- [ ] Implementar: tudo menos Faturapi e fila em `prisma.$transaction`; Faturapi via `FaturapiAdminService.createConnection(clientId, { source, credentials: { login, password } })` depois do commit; fila depois.
- [ ] PASS. Commit `feat(integration): importação idempotente de cliente vindo do Solo Pro`.

### Task 5: `POST /api/integration/clients/import` (Solo App)

**Files:** Create `src/app/api/integration/clients/import/route.ts` + `route.test.ts`.

- [ ] **Testes (falha):** sem token → 401; payload inválido → 400 com `issues` do zod; `ImportConflictError` → 409 `{ message, details }`; sucesso → 200 `ImportResult`; a senha Enel não aparece em nenhum `console.*` (espiar `console.error`/`log` com payload que tem `enel.password: 'SEGREDO'`).
- [ ] Implementar. PASS. Commit `feat(integration): rota de importação`.

### Task 6: Deploy Solo App + inventário real (checkpoint com o usuário)

- [ ] Push `main`; deploy segundo a memória `solo-app-prod` (VPS, ~1 h, prune depois). Migração Prisma: nenhuma nesta sprint (o status do backfill fica em `providerMetadata`).
- [ ] Gerar token (`openssl rand -hex 32`), pôr `SOLO_PRO_API_TOKEN` no env de prod.
- [ ] `curl -H "Authorization: Bearer …" https://soloapp.com.br/api/integration/provider-plants` → salvar contagem por provedor e `errors[]`.
- [ ] **Mostrar ao usuário:** usinas por provedor, quantas já vinculadas, quais provedores falharam (credencial faltando). Decidir a ordem das Tasks 7.x por contagem.

### Task 7.x: Histórico por provedor (Solo App) — uma task por provedor, na ordem da Task 6

Para cada provedor com usinas e sem histórico (candidatos: Leapton `getEnergyStatistics`, Solis, Hoymiles, Solplanet, Deye, Auxsol):

**Files:** Modify `src/backend/generation/repositories/implementations/<provider>.inverter-api.repository.ts`; Test `src/backend/generation/__tests__/<provider>-history.test.ts`.

- [ ] **Teste (falha):** com a resposta HTTP real gravada como fixture (capturar 1 vez, sem senha), `getMonthlyHistory(2025)` devolve 12 meses com os kWh da fixture; `supportsHistory() === true`.
- [ ] Implementar `getMonthlyHistory` / `getDailyHistory` e `supportsHistory`. Respeitar a fila anti-bloqueio do adapter.
- [ ] PASS. Commit `feat(<provider>): histórico mensal/diário para backfill`.

### Task 8: Schema do Solo Pro

**Files:**
- Create: `lib/db/src/schema/migracao.ts` (exportar em `schema/index.ts`)
- Modify: `lib/db/src/schema/clients.ts` (tabela `plants`)

**Interfaces — Produces:** `providerPlantMatchesTable` com as colunas do design (`provider`, `provider_plant_id`, único em `(provider, provider_plant_id)`, `provider_name`, `kwp real`, `city`, `address`, `last_data_at timestamp`, `raw jsonb`, `soloapp_linked_client_id`, `suggested_plant_id int`, `suggestion_score int`, `suggestion_reason text`, `status text default 'sugerido'`, `plant_id int`, `confirmed_by`, `confirmed_at`, timestamps). Em `plants`: `soloappPlantId`, `enelInstallationNumber`, `enelLogin`, `enelPasswordEnc`, `soloappSyncedAt`, `soloappSyncError`. Tipos `ProviderPlantMatch`, `MatchStatus = 'sugerido'|'confirmado'|'sem_cliente'|'ignorado'`.

- [ ] `pnpm --filter @workspace/db exec tsc --noEmit` → OK.
- [ ] Commit `feat(db): tabela de casamento de usinas e campos Solo App/Enel`. **Push do schema (`pnpm --filter @workspace/db run push`) é feito no Replit pelo usuário** (o host `helium` não é acessível de fora).

### Task 9: Casamento automático (Solo Pro)

**Files:** Create `artifacts/api-server/src/lib/plant-matching.ts` + `__tests__/plant-matching.test.ts`.

**Interfaces — Produces:**
```ts
export function normalizeName(s: string): string        // minúsculas, sem acento, sem "kwp", números de potência, "residência|residencial|usina|casa|ltda|me"
export type Candidate = { plantId: number; clientName: string; plantName: string | null; kwp: number | null; city: string | null; soloappId: string | null }
export type ProviderSide = { name: string; kwp: number | null; city: string | null; soloappLinkedClientId: string | null }
export function scoreMatch(p: ProviderSide, c: Candidate): { score: number; reason: string }
export function bestMatch(p: ProviderSide, cs: Candidate[]): { plantId: number; score: number; reason: string } | null   // null se < 50
```
Pesos: nome até 60 (semelhança de tokens + Jaro-Winkler, implementação própria), kWp ±10 % = 25 (±20 % = 10), cidade igual = 15. `soloappLinkedClientId === c.soloappId` → 100.

- [ ] **Testes (falha):** `"Samia Sombra"` 11.2 kWp × `"Samira Sombra - 11.16 kWp"` 11.16 → score ≥ 80; `"Usina 01"` × qualquer → `bestMatch === null`; vínculo Solo App → 100 com reason `"já vinculado no Solo App"`; `normalizeName("Residência José Brasil - 7.4 kWp") === "jose brasil"`; dois candidatos, ganha o de kWp mais próximo.
- [ ] Implementar. PASS. Commit `feat(migracao): sugestão de casamento usina ↔ cliente`.

### Task 10: Importação Jestor → Pro (script)

**Files:** Create `scripts/src/import-jestor-usinas.ts` (+ `"import:jestor-usinas"` em `scripts/package.json`), lógica pura em `scripts/src/jestor-usinas-map.ts`, teste `scripts/src/__tests__/jestor-usinas-map.test.ts` (adicionar vitest ao pacote `scripts` se faltar).

**Interfaces — Produces:**
```ts
export function parseJestorCsv(text: string): Record<string, string>[]          // vírgula, aspas, detecta UTF-8/latin-1
export function selectPlants(usinas: Row[], projetos: Row[]): JestorPlant[]       // Status "Ativo" + projetos Tipo "Usina" Concluído, dedup por nome normalizado
export type JestorPlant = { clientName: string; plantName: string; kwp: number | null; tipo: string | null; dataInicio: string | null; dataAtivacao: string | null; driveUrl: string | null }
export function planImport(js: JestorPlant[], existing: { clients: {id:number;name:string;phoneNormalized:string|null}[]; plants: {id:number;clientId:number|null;name:string|null}[] }):
  { createClients: ...; createPlants: ...; existing: ...; ambiguous: { plant: JestorPlant; candidates: number[] }[] }
```
Uso: `pnpm --filter @workspace/scripts run import:jestor-usinas -- <usinas.csv> <projetos.csv> [--dry-run]`. Transacional, `origem='jestor'`. Ambíguos não são criados, só listados.

- [ ] **Testes (falha):** "Execução" fica de fora; "Option 2" fica de fora; cliente já existente (nome normalizado igual) não é recriado; 2 clientes com o mesmo nome normalizado → vai para `ambiguous`; potência "7.4 kWp" do nome é usada quando a coluna está vazia.
- [ ] Implementar. PASS. `--dry-run` local com os CSVs de `Downloads` → conferir o relatório. Commit `feat(scripts): importa usinas ativas do Jestor para o Pro`.

### Task 11: API de migração (Solo Pro)

**Files:**
- Create: `artifacts/api-server/src/lib/soloapp-client.ts`, `artifacts/api-server/src/lib/enel-credentials.ts`, `artifacts/api-server/src/lib/soloapp-payload.ts`, `artifacts/api-server/src/routes/internal/migracao.ts` (registrar em `internal/index.ts`)
- Test: `__tests__/enel-credentials.test.ts`, `__tests__/soloapp-payload.test.ts`

**Interfaces — Produces:**
```ts
// enel-credentials.ts (AES-256-GCM, ENEL_CREDENTIALS_KEY)
export function encryptSecret(plain: string): string      // "v1:<iv>:<tag>:<data>" base64
export function decryptSecret(enc: string): string
// soloapp-client.ts
export async function fetchProviderPlants(force?: boolean): Promise<InventoryResult>
export async function importClient(payload: ProImportPayload): Promise<ImportResult>   // lança SoloAppError { status, body }
// soloapp-payload.ts
export function buildImportPayload(client: Client, plant: Plant, matches: ProviderPlantMatch[]):
  { ok: true; payload: ProImportPayload } | { ok: false; blocking: string[]; pending: string[] }
export function pendencias(client: Client, plant: Plant): { blocking: string[]; pending: string[] }
```
Rotas (`requireAdmin` já aplicado):
- `POST /internal/migracao/inventario` → busca no Solo App, faz upsert em `provider_plant_matches` e recalcula a sugestão só de quem está em `sugerido`. Responde `{ total, novos, errors }`.
- `GET /internal/migracao` → linhas + plant/cliente sugerido e confirmado + `pendencias`.
- `PATCH /internal/migracao/:id` → `{ status, plantId? }` (confirmar/trocar/sem_cliente/ignorar); `confirmed_by` = admin da sessão.
- `PATCH /internal/plants/:id/enel` → `{ login, password, installationNumber }` grava `enelPasswordEnc` criptografada; resposta nunca devolve a senha.
- `POST /internal/migracao/enviar` → `{ plantIds: number[] }`, em série; por usina monta o payload com os matches `confirmado`; em sucesso grava `clients.soloappId`, `plants.soloappPlantId`, `plantaCriadaNoSoloApp=true`, `soloappSyncedAt`, e apaga `enelPasswordEnc` se `faturapi` for `connected`/`already_connected`; em erro grava `soloappSyncError`. Responde a lista de resultados por usina.

- [ ] **Testes (falha):** `decryptSecret(encryptSecret('x')) === 'x'`; ciphertext muda a cada chamada; chave errada lança. `pendencias`: sem CPF → `blocking: ['cpf_cnpj']`; CPF com 10 dígitos → blocking; sem Enel → `pending: ['enel_login']` e `ok: true`; CPF `"123.456.789-00"` vira `"12345678900"` no payload; 2 matches confirmados com a mesma plant → 2 inversores no payload; `activatedAt` vem de `dataAtivacao` em `YYYY-MM-DD` (aceitar `DD/MM/YYYY` do Jestor).
- [ ] Implementar. PASS em `pnpm --filter @workspace/api-server test`. Commit `feat(migracao): API de inventário, casamento e envio ao Solo App`.

### Task 12: Tela `/interno/migracao` + botão na usina (Solo Pro)

**Files:**
- Create: `artifacts/solo-energia/src/pages/interno/migracao.tsx`
- Modify: `artifacts/solo-energia/src/App.tsx` (rota), `src/lib/internal-api.ts` (tipos + chamadas), `src/components/internal-layout.tsx` (item de menu "Migração"), `pages/interno/usinas.tsx` e `pages/interno/projeto-detalhe.tsx` (botão "Enviar para o Solo App" + selo de status)

Conteúdo da tela conforme o esboço do design: cabeçalho com contadores e "Atualizar inventário"; filtros provedor/status/pronto; tabela com ações Confirmar / Trocar (combobox de usinas do Pro) / Sem cliente / Ignorar; painel lateral do cliente com campos que bloqueiam (CPF/CNPJ, e-mail) e pendências (Enel login/senha, nº de instalação, telefone, ativação), salvando por `PATCH /internal/clients/:id` e `PATCH /internal/plants/:id/enel`; botão "Enviar" desabilitado com tooltip listando o que bloqueia; "Enviar prontos (N)" em lote; resultado por linha (ok / erro / Enel pendente / histórico em andamento). Campo de senha Enel é `type="password"` e nunca é pré-preenchido.

- [ ] `pnpm --filter @workspace/solo-energia exec tsc --noEmit` → OK.
- [ ] Rodar o front local contra a API local com dados fake e conferir no navegador: confirmar, trocar, preencher, enviar (Solo App mockado devolvendo 409 e 200).
- [ ] Commit `feat(migracao): tela de casamento e envio ao Solo App`.

### Task 13: Rodar a migração (com o usuário)

- [ ] Push do Pro; no Replit: `pnpm --filter @workspace/db run push`, setar `SOLOAPP_URL`, `SOLOAPP_API_TOKEN`, `ENEL_CREDENTIALS_KEY`, publicar.
- [ ] No Replit: `import:jestor-usinas` com `--dry-run`, mostrar o relatório ao usuário, depois sem `--dry-run`.
- [ ] Na tela: "Atualizar inventário" → conferir números com a Task 6.
- [ ] Usuário revisa e confirma os casamentos e preenche CPF/e-mail.
- [ ] Enviar **um** cliente primeiro (sugestão: Egilson Barroso, já existe no Solo App → deve atualizar, não duplicar). Conferir no Solo App: sem cliente duplicado, inversores na usina certa, gráfico com histórico, nenhuma notificação enviada.
- [ ] Enviar o resto em lote; listar erros e pendências (Enel/UC) para o usuário.
- [ ] Atualizar o status deste arquivo e as memórias.

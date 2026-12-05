# 🧭 Roadmap Solo App v1 — Do código pronto ao lançamento

> **Versão:** 2.0 — 2026-10-15 · **Autor:** Claude (PM), sobre as diretrizes do
> PO Mateus de 2026-10-15
> **Substitui:** v1.1 (2026-07-04) — disponível no histórico do git
> **Base:** estado verificado no código (`main` @ `a2aa350`), no repositório do
> Bot-Enel (`origin/main` @ `4ab425e`) e nos registros das Sprints 7 e 7.1.
> **Apêndice:** as visões originais (PO + AGY) seguem preservadas ao final.

---

## 1. O Norte

> **Colocar cada cliente no controle da própria energia.**

Hoje, quem tem uma usina solar vive no escuro: a conta chega, o valor
surpreende, e ninguém sabe dizer se a usina gerou o prometido, se os créditos
foram para a UC certa ou por que se pagou aquilo. O Solo App existe para acabar
com essa opacidade.

O app faz isso cruzando as duas pontas que ninguém cruza: **o que a usina gerou**
(dados direto dos inversores) e **o que a distribuidora cobrou** (a fatura,
puxada da Enel). Com as duas na mesma tela, a IA explica o mês em linguagem de
gente, e a Solo Energia opera a carteira inteira de um painel só.

**O v1 está lançado quando isso acontece sozinho, todo mês, para toda a base da
Solo Energia.**

---

## 2. Onde estamos (verificado em 2026-10-15)

### O código está à frente da operação

Em sete sprints o app ganhou um motor completo. O que ele ainda não tem é
**operação real**: produção estável, dados reais entrando sozinhos e a base de
clientes dentro. Daqui até o lançamento o trabalho é menos construir e mais
**ligar, alimentar e provar**.

| Camada | Estado | Evidência |
| --- | --- | --- |
| Análise de fatura por IA (upload → OCR → extração → flags → explicação) | ✅ Pronta | Sprints 3–5; bucket auto-provisionado no boot (`817a1de`) |
| Drivers de inversores: Hoymiles, Solis, Deye, Solplanet, Auxsol | ✅ Prontos | `inverter-api.factory.ts` |
| Sync de telemetria em background + rota protegida | ✅ Pronto | `instrumentation.ts`, `GENERATION_SYNC_TOKEN` (Sprint 7) |
| Fila de aprovações no admin (fim do "buraco negro") | ✅ Pronta | `/admin/approvals` + badge (Sprint 7) |
| Rateio (`CreditAllocation`) com proposta, timeline e auditoria | ✅ Pronto | `/rateio` |
| Geração Distribuída: cobrança por UC, login do pagador, convite | ✅ Pronta, não deployada | Sprint 7.1, PR #1 (`d52eaf3`), 568 testes verdes |
| Solo Club (ofertas, coins, vouchers, indicações) | ✅ Funcional, sem ofertas reais | — |
| **Deploy de produção** (Dokploy, `soloapp.com.br`) | ⚠️ Pendente | Smoke test da S7 não marcado; S7.1 bloqueada pelo runbook de drift |
| **Integridade do banco** | ⚠️ Risco ativo | 4 migrations com drift (`already exists`); `set -e` no entrypoint pode derrubar o container em loop |
| **Bot-Enel** | ⚠️ Fora do app | Último commit no remoto: 2026-04-20. A versão melhorada do dev **não está publicada nem deployada** |
| Cofre de credenciais Enel / coletor de logins | ❌ Não existe | Nenhum model de credencial no `schema.prisma` |
| API de ingestão de faturas do bot | ❌ Não existe | Nenhuma rota `api/integrations` |
| Notificações (model + central) | ❌ Não existe | E-mail hoje via `lib/mail.ts` direto |
| Tickets de suporte | ❌ Não existe | `api/support` tem só `chat` e `faqs` |
| Importador de planilha (migração da base) | ❌ Não existe | — |

### O que o Bot-Enel já sabe fazer

O bot no remoto tem dois caminhos de captura, e isso muda a estratégia:

- **Login + senha do portal** (`POST /`) — síncrono, decripta o PDF com a senha.
  É o caminho que o novo coletor de logins vai alimentar.
- **Segunda via com nº do cliente + CPF/CNPJ** (`POST /extract-via-segunda-via`)
  — assíncrono em fila BullMQ, com `webhookUrl` e tratamento de código por
  SMS/e-mail. **Não exige senha.**

A segunda via é a rede de segurança natural: para o cliente que não quer (ou
não lembra) a senha da Enel, ainda dá para puxar a fatura sem atrito.

> 🔐 **Achado de segurança — agir já:** o `src/app.ts` do Bot-Enel tem um login
> e senha reais da Enel num comentário, presente no histórico desde o
> `first commit`. A senha precisa ser **trocada no portal** e o comentário,
> removido. Reescrever o histórico é opcional; trocar a senha não é.

---

## 3. A métrica que governa tudo

> **Loop fechado:** a fatura do mês entrou **sozinha** → a IA explicou →
> o cliente viu → a geração real da usina estava ao lado.

**Meta de lançamento:** 100% dos clientes ativos da Solo Energia com o loop
fechado, **≥ 70% sem nenhum toque humano**, por dois ciclos de faturamento
consecutivos.

Tudo que não move esse número espera o pós-lançamento.

---

## 4. As diretrizes do PO (2026-10-15) e onde cada uma entra

| # | Diretriz | Onde vive no roadmap |
| --- | --- | --- |
| 1 | Integrar a automação da Enel e criar o coletor de logins | **Sprint 9 — Fatura Sozinha** (o coração do v1) |
| 2 | Entender melhor o banco, ou adotar Supabase | **Sprint 8 — Chão Firme** (decisão com critério, §6) |
| 3 | Melhorar a UI | **Trilha contínua**, com fechamento na **Sprint 12** |
| 4 | Ter dados reais dos inversores | **Sprint 10 — Usina Viva** |
| 5 | Migrar os clientes reais | **Sprint 11 — Casa Cheia** |
| 6 | Melhorar o Solo Club | **Sprint 12** (ofertas reais = trabalho comercial em paralelo) |
| 7 | Melhorar o Painel Admin | **Sprint 11** (cockpit de operação) — o admin cresce junto com a base |

A ordem respeita a prioridade do PO com um ajuste deliberado: **a fundação vem
antes da Enel**. Não se coleta a senha de um cliente para guardá-la num banco
com drift de migrations, nem se pluga um bot num app que ainda não está de pé
em produção.

---

## 5. O caminho até o lançamento

Cinco sprints, cada uma com um trabalho a ser feito claro. Não é um plano
detalhado — cada sprint ganha seu próprio arquivo `sprint_N_*.md` quando
começar. Aqui fica a direção, o porquê e o critério de saída.

```
  S8 CHÃO FIRME      S9 FATURA SOZINHA     S10 USINA VIVA      S11 CASA CHEIA        S12 BRILHO           🚀 LANÇAMENTO v1
  produção estável ─► Enel entra sozinha ─► inversores reais ─► base inteira dentro ─► app que encanta ─► 2 ciclos de loop fechado
  banco confiável     cofre + coletor       hub de integrações  importador + cockpit   UI, notificações,
  S7/7.1 no ar        bot em produção       alertas de geração  admin                  Solo Club, analisador
       │                    ▲
       └─ Trilha B: dev do Bot-Enel publica o código e sobe o bot ──┘
```

### Sprint 8 — "Chão Firme" · fundação de produção

**Trabalho a ser feito:** _"Quando eu abro o Solo App em produção, confio que o
que está ali é real, está salvo e não vai cair."_

Tudo que já foi construído (Sprints 7 e 7.1) vai ao ar, e o banco deixa de ser
uma caixa-preta.

- **Saneamento do banco:** rodar o runbook de drift (`migrate status` →
  `migrate resolve --applied` conferido objeto a objeto); garantir que nenhum
  `db push` volte a acontecer fora do fluxo de migrations.
- **Deploy das Sprints 7 + 7.1** e smoke test completo em produção (login,
  upload de PDF real, geração, aprovações, Geração Distribuída).
- **Backup automático e restore testado** — antes de guardar senhas de
  clientes, precisamos provar que sabemos recuperar o banco.
- **Mapa do banco:** um documento vivo com o modelo de dados (entidades,
  relações, quem escreve o quê) — a resposta direta à diretriz "entender
  melhor o DB".
- **Decisão Supabase** (critérios no §6), registrada e executada.
- **Observabilidade mínima:** logs estruturados acessíveis e alerta quando o
  container reinicia ou o sync de inversores falha.
- **Trilha B em paralelo:** o dev publica no GitHub o código melhorado do
  Bot-Enel (branch + PR) e a senha exposta é trocada.

**Sai quando:** produção está no ar com 7 + 7.1, `migrate status` limpo, um
restore foi feito com sucesso e o código novo do bot está no remoto.

---

### Sprint 9 — "Fatura Sozinha" · integração Enel

**Trabalho a ser feito:** _"Eu informo meu acesso à Enel uma vez, e nunca mais
preciso mandar uma fatura para ninguém."_

É a feature que transforma o Solo App de ferramenta em piloto automático. Três
peças, um contrato só:

1. **Coletor de logins (app).** Uma tela de onboarding elegante, para o cliente
   e para o admin em nome do cliente: login e senha da Enel **ou** nº do
   cliente + CPF/CNPJ (segunda via). Consentimento LGPD explícito e registrado,
   teste de login na hora ("✓ conectado"), status visível por UC.
2. **Cofre de credenciais (app).** `DistributorCredential` criptografada
   (AES-256-GCM, chave fora do banco), acesso do bot por service-token,
   leitura efêmera, log de cada uso, revogação pelo cliente a qualquer
   momento. O mesmo cofre vai servir para os inversores na S10.
3. **Ingestão + agendamento (app ↔ bot).** O bot entra em produção (Redis,
   Chrome headless/Xvfb, captcha), puxa a fatura no dia certo de cada UC e
   entrega via webhook em `POST /api/integrations/enel/bills`: **idempotente
   por UC + mês de referência**, alimentando exatamente o mesmo pipeline do
   upload manual.

Mais o que torna isso confiável: painel de captura no admin (última captura,
sucesso/falha, motivo) e **fallback automático** — falhou, a UC é marcada como
"upload manual necessário" e alguém fica sabendo. O upload manual continua
para sempre como rede de segurança.

**Divisão com o dev do Bot-Enel:** nós entregamos o cofre, a API de ingestão e
o contrato documentado no início da sprint; o dev adapta o bot ao contrato e o
coloca em produção. **Se o lado do bot não estiver em produção ao fim da
sprint, nós absorvemos** — o código passa a ser nosso também.

**Sai quando:** em 10 UCs reais, a fatura do mês entra sozinha, é analisada e
aparece para o cliente, e toda falha aparece no admin.

---

### Sprint 10 — "Usina Viva" · dados reais dos inversores

**Trabalho a ser feito:** _"Eu abro o app e vejo minha usina de verdade, agora,
e sou avisado quando algo está errado — antes de a conta chegar."_

Os cinco drivers existem; falta ligá-los à frota real.

- **Hub de Integrações** (estilo GDASH): grid com os providers suportados, em
  dois modos — **instalador** (a Solo conecta a conta dela, vê todas as usinas
  e libera cada uma para o cliente certo) e **usuário final** (o cliente
  conecta a própria conta, inclusive de usinas que a Solo não instalou).
- **Credenciais dos providers no cofre** da S9 — um cofre, todos os acessos.
- **Frota real conectada:** toda usina instalada pela Solo vinculada ao seu
  cliente, com geração atualizando sozinha.
- **Qualidade do dado:** detectar inversor offline, buraco de telemetria e
  geração abaixo do esperado; transformar isso em alerta visível.
- **"Solicitar integração"** para providers ainda não suportados — a fila real
  de demanda decide o próximo driver.

**Sai quando:** 100% das usinas instaladas pela Solo estão no app com dados
reais, e um cliente novo conecta seu inversor em menos de 5 minutos.

---

### Sprint 11 — "Casa Cheia" · migração da base + cockpit do admin

**Trabalho a ser feito:** _"Toda a carteira da Solo Energia está aqui dentro, e
a equipe opera tudo de uma tela só."_

Com fatura e geração fluindo sozinhas, a base inteira entra — e o admin vira o
centro de operação da empresa.

- **Template de planilha** com dicionário de colunas: clientes, usuários, UCs,
  usinas, inversores, rateios, **regras de cobrança e pagadores da GD**,
  **acesso Enel** e investimentos. Tudo que ficar de fora agora vira uma
  segunda migração depois.
- **Importador com dry-run obrigatório:** valida, gera relatório de
  erros/avisos sem gravar; só grava com dry-run limpo; idempotente.
- **Convite em massa:** cada cliente recebe o acesso e é guiado no onboarding
  (definir senha → conectar Enel → ver a usina).
- **Cockpit de operação no admin:** numa tela só, tudo que pede ação —
  aprovações, faturas em revisão, falhas de captura Enel, inversores offline,
  cobranças vencidas da GD. Mais a visão 360° por cliente.
- **Tickets mínimos de suporte:** o cliente abre (manutenção, problema,
  dúvida), o admin responde numa fila — o app vira o backend de suporte da
  Solo Energia.

**Sai quando:** 100% da base está dentro, todos os clientes conseguem entrar, e
a equipe não precisa de planilha paralela para operar.

---

### Sprint 12 — "Brilho" · o app que o cliente ama abrir

**Trabalho a ser feito:** _"Todo mês eu entendo minha energia em 30 segundos, e
tenho orgulho de mostrar o app para alguém."_

O produto funciona; agora ele precisa encantar.

- **UI refinada:** hierarquia visual, gráficos, light/dark, estados vazios e
  mobile impecável (PWA instalável). A trilha de UI corre desde a S8 em
  pequenos passos; aqui ela fecha.
- **Notificações:** model `Notification`, central no app e e-mail para os
  momentos que importam — fatura analisada ("você pagou R$ X, veja por quê"),
  vencimento próximo, anomalia na fatura, problema de geração e o **resumo do
  mês**. Convites e cobranças da GD migram para esse mesmo trilho.
- **Paridade com o Analisador de Contas** (gap do WP-8): grade de 12 meses por
  UC, evolução do saldo de créditos, FAQ contextual que abre o chat, e a
  correção do bug que exibe kWh como R$.
- **Solo Club com vida:** lógica de coins revisada e ofertas reais — a
  curadoria de parceiros é trabalho comercial do PO, em paralelo desde já.

**Sai quando:** o cliente recebe o resumo do mês sem ninguém da Solo tocar em
nada, e o app passa no teste do celular de um cliente real.

---

### 🚀 Lançamento v1

O lançamento não é uma data, é uma condição. O v1 está lançado quando, por
**dois ciclos de faturamento consecutivos**:

- [ ] 100% dos clientes ativos estão no app, com acesso funcionando
- [ ] ≥ 70% das faturas entraram sozinhas (Enel → bot → análise), e 100% das
      falhas ficaram visíveis no admin
- [ ] 100% das usinas instaladas pela Solo mostram geração real
- [ ] Todo cliente recebeu a explicação do mês por e-mail
- [ ] Nenhum incidente de produção sem alerta; backup diário com restore
      testado
- [ ] A operação da Solo roda sem planilha paralela

**Ritmo sugerido:** sprints de 1 a 2 semanas → lançamento na virada de
2026/2027, com os dois ciclos de prova em janeiro. A data é do PO; o critério
é inegociável.

---

## 6. Decisão: o banco de dados e o Supabase

A dor real não é o motor do banco — é a **falta de visibilidade e o drift de
migrations**. O Postgres + Prisma atual é sólido, e o app inteiro (568 testes)
está escrito sobre ele.

**Recomendação:** manter Prisma + Postgres como estão no código. Avaliar o
Supabase **apenas como hospedagem gerenciada do Postgres** — ganha backups
automáticos, restore point-in-time e um painel para navegar nos dados, sem
reescrever uma linha (o Prisma conecta no Postgres do Supabase normalmente).
**Não** adotar Supabase Auth, Storage ou o SDK no v1: isso seria reescrever o
que já funciona, no meio do caminho para o lançamento.

**Critério de decisão na Sprint 8:** se o Dokploy entregar backup automático,
restore testado e um painel de consulta (ex.: Adminer/pgweb) com esforço baixo,
fica no Dokploy. Se não, o Postgres migra para o Supabase. Em ambos os casos, o
mapa do banco é entregue.

---

## 7. Trilha B — Bot-Enel (dev externo)

| Marco | Quando | Responsável |
| --- | --- | --- |
| Publicar no GitHub o código melhorado (branch + PR revisável) | Início da S8 | Dev |
| Trocar a senha Enel exposta e remover do código | Início da S8 | Dev + PO |
| Contrato da integração (cofre, ingestão, webhook, erros) documentado | Início da S9 | Nós |
| Bot adaptado ao contrato e rodando em produção | Fim da S9 | Dev — **senão, absorvemos** |
| Rateio automático no portal Enel (ler `CreditAllocation`, aplicar, callback) | Pós-lançamento | Dev |

O código do bot só tem valor quando está no remoto e em produção. Até lá, ele
é um risco, não um ativo.

---

## 8. Fora do v1 (de propósito)

| Item | Por quê | Quando |
| --- | --- | --- |
| Pagamento de fatura in-app, boleto/PIX | Escopo financeiro e regulatório | v2 |
| Rateio e troca de titularidade automáticos na Enel | Depende do bot estável em produção | v1.1 |
| Previsão de geração e correlação clima × geração | O v1 responde "por que paguei isso?" | v1.5 |
| WhatsApp como canal | E-mail primeiro; WhatsApp se o engajamento pedir | v1.1 |
| App nativo, mapa de usinas, dashboard customizável | PWA resolve; valor marginal agora | Pós-v1 |
| Planos Free/Pro e permissionamento por plano | Só faz sentido com clientes fora da base Solo | Pós-v1 |
| Multi-tenant, CRM, O&M completo (SLA, agenda) | A Solo é o único operador hoje | Gatilho: 2º integrador |
| SEO, landing pages, docs públicas | Aquisição só depois de o produto reter | Pós-v1 |

---

## 9. Riscos que podem atrasar o lançamento

| Risco | Prob. | Impacto | Mitigação |
| --- | --- | --- | --- |
| Código melhorado do bot não chega ao remoto | Alta | Alto | Marco no início da S8; absorção ao fim da S9 |
| Portal da Enel muda (layout, captcha, 2FA por SMS) | Alta | Alto | Dois caminhos de captura (login e segunda via), fallback manual permanente, painel de falhas |
| Senhas de clientes = passivo LGPD | Média | Crítico | Cofre criptografado, consentimento, log de uso, revogação; backup testado antes de coletar |
| Drift de migrations derruba produção no deploy | Média | Alto | Runbook na S8; nenhum `db push` fora do fluxo |
| Planilha da migração com dados sujos | Alta | Médio | Dry-run obrigatório; o template inclui GD e acesso Enel |
| IA erra em layouts de fatura novos | Média | Médio | Fila de revisão no admin; PDFs reais validados na S9 |
| UI vira um poço sem fundo | Média | Médio | Trilha contínua em passos pequenos; fecha com critério na S12 |

---

## 10. Em uma tela

1. **S8 — Chão Firme:** produção de pé, banco saneado e com backup, decisão
   sobre o Supabase, código do bot no remoto.
2. **S9 — Fatura Sozinha:** coletor de logins + cofre + bot em produção. A
   fatura passa a chegar sozinha.
3. **S10 — Usina Viva:** hub de integrações e toda a frota da Solo com dados
   reais e alertas.
4. **S11 — Casa Cheia:** a base inteira dentro, convite em massa, cockpit do
   admin e tickets.
5. **S12 — Brilho:** UI, notificações, paridade com o analisador e Solo Club.
6. **🚀 Lançamento:** dois ciclos com ≥ 70% das faturas entrando sozinhas e
   100% dos clientes com o loop fechado.

**Uma frase para orientar cada decisão até lá:** _se não ajuda a fatura entrar
sozinha, a geração aparecer de verdade ou o cliente entender o próprio mês,
espera._

---

---

# 📎 Apêndice — Visões Originais

> Conteúdo original deste documento, preservado na íntegra para referência: a
> visão do PM Mateus e a análise do engenheiro AGY.

---

View of the Project Manager: Mateus

---

## 🗺️ Roadmap Estratégico — Solo App v1

> **Propósito:** Este documento define a visão estratégica, sequenciamento e
> lógica de negócio para o lançamento do Solo App v1 em produção.
>
> **Data:** 2026-07-02 **Visão:** Solo Ventures — plataforma de software para
> energia solar **Produto:** Solo App — app do cliente final + admin da
> operadora

---

### Sumário Estratégico

1. [Princípios Estratégicos](#princípios-estratégicos)
2. [Os 13 Pontos do V1](#os-13-pontos-do-v1)
3. [Mapa de Dependências](#mapa-de-dependências)
4. [Sequenciamento Estratégico — Sprint Series](#sequenciamento-estratégico)
5. [O Que NÃO Fazer no V1](#o-que-não-fazer-no-v1)

---

### Princípios Estratégicos

**O Core Loop do Valor:**

```
Dados entram sozinhos  →  IA processa e explica  →  Admin opera sem dor  →  Cliente ama e fica  →  Escala acontece
       (A)                      (B)                       (C)                     (D)                  (E)
```

Cada bloco depende do anterior. Pular etapas gera dívida técnica de produto.

**Regras de Decisão:**

1. **Cliente propõe, Solo valida, automação executa** — core contract do v1
2. **IA explica, não decide** — IA dá clareza, humano decide
3. **Transparência radical** — status real sempre visível (pending vs applied)
4. **Mobile first, web melhor** — toda feature funciona em mobile
5. **Dado que não entra = não existe** — automatizar ingestão é prioridade
   máxima
6. **Valor real > funcionalidade nova** — cada sprint deve entregar algo que o
   cliente sente

---

### Os 13 Pontos do V1

For have the Solo App v1 in production we need to build and deliver these
points:

**1. Consumo:** Integrate the automatic bill pull of the Enel inside the
workflow of the system with an Onboarding Page to have the credentials of the
clients to can made the pull, also the microservice of the enel whel integrated.

**2. Consumo:** Integrate the analizador project inside the workflow of the app
trough the complete frontend to input manually or autopull and generate total
descriptive in multistep analyzes of the billing, made the ocr of the billing
and have all the data stored, run the analyzes, extract the credits that is flag
in the billing, analyze if the rateios is running correctly, made the report,
trigger some notification or flag if something is out of the desired and have
the posibility to client talk with your own account.

- Example of error in AI analyze: Erro na análise Object storage upload failed:
  404 <?xml version="1.0" encoding="UTF-8"?>
  <Error><Code>NoSuchBucket</Code><Message>The specified bucket does not
  exist</Message>...

- In the visualization for the per account we can have something more aproximade
  of the analizador project with the reference month:
  "C:\Users\mateus\OneDrive\Desktop\MSM\Solo Energia - Painel de Cliente (APP)"

- We want something like: Day x, pull account, register in the right place /
  monthly / client, run analyzes, take all the data and organize correctly:
  Generation, Consuption, Injected, Credits, Compare with the Rateios, see if
  the Solar generate the proposed and also if supplier all the energy necessary,
  understand the values that was paid, like the telemetry of the account but
  also comparede with all the other thing: generation telemetry, rateios,
  potency of the system, prevision of generation based in the telemetry but also
  the correlation between potency and real wether data, the idea is put the
  client in the real control of the energy, to this we need to thin back to the
  begin to understand what generate value for the client and how to build this
  information, put them in the right place and utilize ai to empower.

- storage credits balance, monthly and month to month to client can see this
  variation.

- an clear information: why the client paid this value this month? with all the
  data and information organized in the right place.

- About the table of historic, to have the real consumo of the enel, instant
  consumo, injected and generated to have this balance we also need have the
  correlation with the data of the track period of the Enel like medição days,
  with it we will fetch this days like an filter of our database points of
  monitoring.

- Rateio: We need to develop the api for do the Rateio automatically.
- Also develop the api for the owner change automatically.

https://infosimples.com/consultas/contas-enel-ce-download/
https://github.com/mpfarias/tarifas-energia-api

- Pay billing inside the app, send the payment to the responsible for that
  account.

**3. Energia:** We need to have an onboarding process to conect the inverter.

Has the providers integrations api and will scaling with more inverters and
after have an easy way of the client conect your inverter in platform and also
the admin.

- Have an full vision picture for all the Usinas (Plants) of the client with the
  real time data and all the inverters, and so can filter by plant, inverter,
  data, etc.

- Have an specific view for each plant, inverter to can analyze the data trough
  the time.

- bring more telemetry data if possible of the apis

- have the roadmap of the suppliers to integrate, read here:
  C:\Users\mateus\Documents\MSM\Solo-App-v1.1\Solo-App-V.1-TS\scripts\Planning\benchmarking_1_gdash.md

to know how to work better in this integrations session.

- Improve the view of the data and also have the inverter section to see if the
  % of the potency in the moment, some notification of problem, internet
  connection and so on.

- Have the filter for specific days like: day 3 to 7 etc.

**4. Notifications:** Have an workflow for notifications:

- New billing
- Billing with issues
- Vencimento day of the billing
- Payment done
- report of the month
- generation issues

**5. Solo Club:**

- Imporve the Solo Club logic
- Input real offers

**6. Improve the Admin page** to have full suport control, 360 system view,
granular client control and permissioning, onboarding (have to function like the
backend support system of Solo Energia)

**7. Populate the System** with the real clients data.

**8. Create the permissioning logic** with the evolving subscription: like plan
free - Generation only, plan pro: full system use.

**9. refining the ux / ui** with the design of the pages, improve the light /
dark mode, refining the desigh of the charts and visual hierarchy.

**10. adapt to mobile,** responsiveness, pwa and possbilite of native app.

**11. SEO, tracking and growth.**

**12. Full docs.**

**13. Landing Pages.**

---

### Mapa de Dependências

```
Auto Pull Enel (1) ──► Analyzer Completo (2) ──► Notificações (4)
       │                                              │
       │                                              ▼
       └──────────────────────┐              Admin 360° (6)
                              │                  │
Inversor Onboarding (3) ──────┼──────────────────┤
                              │                  │
                              ▼                  ▼
                     Permissionamento (8) ◄── Planos (8)
                              │
                              ▼
                     Solo Club (5) ──► UX/UI (9) ──► Mobile (10)
                                                          │
                                                          ▼
                                                  SEO (11) + Docs (12) + LPs (13)
```

**Dependências críticas:**

- **Item 1 (auto pull)** bloqueia **item 2 (analyzer)** em escala — sem fatura
  automática, analyzer depende de upload manual
- **Item 3 (inversor onboarding)** é independente de 1/2 — pode rodar em
  paralelo
- **Item 8 (permissionamento)** é pré-requisito para produção real com múltiplos
  planos
- **Item 6 (admin 360°)** depende de 1, 2, 3 estarem funcionando — sem dados,
  admin não tem o que mostrar
- **Itens 11-13 (growth)** só fazem sentido depois que o produto está rodando e
  retendo

---

### Sequenciamento Estratégico

#### Sprint Series A — "Auto-pilot" (Data In)

**Objetivo:** Dados entram sozinhos. Fim da dependência de processos manuais.

| Item  | Descrição                                   | Justificativa                                              |
| ----- | ------------------------------------------- | ---------------------------------------------------------- |
| **1** | Auto pull Enel + onboarding credenciais     | Sem isso, toda análise de consumo depende de upload manual |
| **3** | Onboarding inversor + providers API scaling | Sem isso, novos clientes não entram no fluxo de geração    |

**Por que primeiro:** Itens 1 e 3 são os **gargalos de toda a cadeia de valor**.
Tudo que vem depois depende deles. Rodam em paralelo por serem independentes.

**Critério de sucesso:** Novo cliente conecta seu inversor e tem faturas puxadas
automaticamente em < 5 minutos de onboarding.

---

#### Sprint Series B — "AI Engine" (Core Processing)

**Objetivo:** Transformar dados brutos em informação de valor com IA
explicativa.

| Item  | Descrição                                                             | Justificativa                                  |
| ----- | --------------------------------------------------------------------- | ---------------------------------------------- |
| **2** | Analyzer completo (OCR + extração + análise + reports + notificações) | Diferencial competitivo mais forte do Solo App |
| **7** | Povoar com dados reais de clientes                                    | Validação real do analyzer em produção         |

**Por que segundo:** O analyzer é o coração do produto — entrega o valor que o
cliente sente. Mas ele só funciona se os dados estiverem entrando (Series A).

**Critério de sucesso:** Cliente recebe fatura, sistema puxa automaticamente,
analisa com IA e gera report completo em < 60 segundos.

---

#### Sprint Series C — "Ops Hub" (Operations)

**Objetivo:** A Solo Energia opera dezenas de clientes sem trabalho manual.

| Item  | Descrição                                           | Justificativa                          |
| ----- | --------------------------------------------------- | -------------------------------------- |
| **6** | Admin 360° — visão completa + controle granular     | Hub de operações para equipe Solo      |
| **4** | Notificações — billing, vencimento, issues, reports | Redução de chamados de suporte         |
| **8** | Permissionamento por plano (Free vs Pro)            | Modelo de negócio + gating de features |

**Por que terceiro:** Admin precisa de dados (A) e análises (B) para agir.
Notificações só fazem sentido quando há eventos para notificar.

**Critério de sucesso:** Admin vê status de todos os clientes em uma tela,
recebe alertas proativos, gerencia onboarding sem sair do sistema.

---

#### Sprint Series D — "Client Delight" (Retenção)

**Objetivo:** Transformar cliente satisfeito em cliente fiel e promotor.

| Item   | Descrição                                         | Justificativa                                      |
| ------ | ------------------------------------------------- | -------------------------------------------------- |
| **5**  | Solo Club com ofertas reais                       | Ecossistema de incentivos (ninguém no mercado tem) |
| **9**  | UX/UI refinement + empty states + micro-animações | Percepção de qualidade premium                     |
| **10** | Mobile / PWA / push / biometria                   | Mercado mobile-first brasileiro                    |

**Por que quarto:** Clube e UX são diferenciais de **retenção**, não de
aquisição. Primeiro o produto precisa funcionar (A+B+C).

**Critério de sucesso:** Cliente abre o app todo dia (engajamento mensal > 80%),
indica amigos espontaneamente (NPS > 70).

---

#### Sprint Series E — "Growth" (Escala)

**Objetivo:** Escalar aquisição e preparar o terreno para multi-tenant.

| Item   | Descrição                                     | Justificativa                                    |
| ------ | --------------------------------------------- | ------------------------------------------------ |
| **11** | SEO + analytics + tracking                    | Aquisição orgânica                               |
| **12** | Documentação completa                         | Pré-requisito para terceiros usarem a plataforma |
| **13** | Landing Pages                                 | Aquisição paga/orgânica                          |
| —      | Preparação multi-tenant (schema TenantConfig) | "Prepare the soil, plant later"                  |

**Por que quinto:** SEO e LPs trazem tráfego, mas se o produto não retém, o
tráfego é desperdiçado.

**Multi-tenant:** Não implementar agora. Apenas preparar schema (campo
`tenantId` opcional, `TenantConfig` model). O gatilho para implementar de
verdade é quando um segundo integrador quiser usar a plataforma.

**Critério de sucesso:** Tráfego orgânico crescente, clientes se autodocumentam,
primeiro integrador avalia a plataforma.

---

### O Que NÃO Fazer no V1

| Item                                        | Motivo                                                                 | Quando Fazer                                |
| ------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------- |
| **CRM de Vendas** (pipeline, leads, kanban) | Solo Energia não é integradora que vende para terceiros                | Pós-v1 se entrar em mercado de integradores |
| **O&M Tickets** (chamados de manutenção)    | Solo opera usinas próprias — ticket é complexidade desnecessária       | Pós-v1 se multi-tenant com integradores     |
| **Multi-tenant completo**                   | Solo Energia é único cliente hoje. Refatorar agora = risco sem retorno | Gatilho: segundo cliente integrador         |
| **Dashboard customizável** (drag-and-drop)  | Legal mas valor marginal vs esforço para v1                            | Pós-v1                                      |
| **Mobile nativo (React Native/Expo)**       | PWA resolve para v1                                                    | Pós-v1 validado                             |
| **Mapa de usinas (Google Maps)**            | Visualmente legal, não crítico para o core loop                        | Pós-v1                                      |
| **Relatórios automáticos p/ cliente**       | Killer feature, mas depende de A+B+C sólidos                           | Sprint Series C/D                           |

---

### Apêndice: Referências

- [Benchmarking GDASH → Solo App](./benchmarking_1_gdash.md) — Análise
  competitiva completa
- Commits base: Sprint 5 (Economia), Sprint 6 (Consumo), Sprint 6.1 (Controle
  fixes)
- Arquitetura: Next.js 15 + DDD + Prisma + PostgreSQL + Gemini AI

---

### 🛡️ Flag: AGY — Análise Estratégica, Priorização e Caminho Crítico (Integração Bot-Enel)

Após analisar o status atual da base de código do **Solo App v1** e a existência
do projeto autônomo de automação **`Bot-Enel`** (localizado em `../Bot-Enel`),
apresento uma revisão estratégica focada em **otimização de esforço, caminho
crítico e sequenciamento de entrega**.

Não estamos construindo robôs de captura e automação do zero. O trabalho do
desenvolvedor disponível é de **integração**, o que reduz drasticamente os
prazos e redefine o que é gargalo.

---

#### 1. 🗺️ O Caminho Crítico para Produção (Critical Path)

O objetivo principal é colocar o aplicativo no ar com o menor atrito técnico
possível, validando o valor no mundo real.

```
[Lançamento Base: Dia 1]              [Lançamento Auto: Semana 2]            [Lançamento Ops: Semana 4]
   Manual Upload & IA      ────────►    Integração Bot-Enel      ────────►    Automação de Rateio (Enel)
   (Já está pronto!)                    (Captura Automática)                  (Envio Automático via Bot)
```

1. **Fase 0 (Pronta no Main): Upload Manual + IA + Inversores (Dia 1)**
   - _Por que:_ A infraestrutura de upload de faturas, OCR com Gemini/Claude, e
     onboarding básico de inversores já está integrada e testada localmente. O
     aplicativo pode ir para produção imediatamente neste modelo semi-assistido.
2. **Fase 1: Integração de Ingestão de Dados (Bot-Enel Auto-Pull) (Semana 2)**
   - _Por que:_ Conectar o projeto `Bot-Enel` existente para buscar as faturas.
     O cliente digita as credenciais Enel, o app as armazena de forma
     criptografada, o bot busca a fatura em background e envia para a API do
     Solo App via webhook.
3. **Fase 2: Integração de Operações (Automação de Rateio) (Semana 4)**
   - _Por que:_ O cliente ajusta os percentuais no Solo App, e o desenvolvedor
     integra a API de regras do Solo App com a rotina de envio de rateio do
     `Bot-Enel`, que entra no site da distribuidora e executa a operação.

---

#### 2. 🔗 Correlações e Dependências de Integração

A integração do `Bot-Enel` conecta três módulos do Solo App:

- **Criptografia de Credenciais ↔ Bot-Enel:** Para que o `Bot-Enel` busque
  faturas em background, o Solo App precisa criptografar de forma segura as
  credenciais de acesso da distribuidora do cliente no banco. O bot deve
  decodificar isso de forma efêmera e segura na execução.
- **Webhook de Entrada ↔ Pipeline de IA:** O `Bot-Enel` funciona como um
  "cliente automático". Ao puxar o PDF da fatura, o bot deve disparar um POST
  para o endpoint `/api/client/energy-bills/upload`. Esse endpoint executará o
  _mesmo_ pipeline de IA que processa uploads manuais, garantindo
  reaproveitamento de 100% do motor de IA.
- **Tabela `credit_allocation` ↔ Script de Rateio:** As regras configuradas na
  tabela `credit_allocation` (percentuais, datas de vigência) devem ser expostas
  em um endpoint estruturado JSON para que o desenvolvedor do `Bot-Enel` consiga
  ler as ordens de rateio pendentes e submetê-las ao portal da Enel.

---

#### 3. 🎯 Matriz de Priorização para Go-Live

Esta matriz divide o backlog entre o que é **essencial para o lançamento
imediato** e o que pode ser construído **em paralelo ou postergado** para
otimizar o tempo do desenvolvedor.

| Item / Funcionalidade              | Prioridade             | Esforço (com Bot-Enel) | Justificativa Estratégica                                                                                                          |
| ---------------------------------- | ---------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **1. Upload Manual + IA**          | ⭐ **Crítica (Dia 1)** | Praticamente Zero      | Já está integrado no `main`. Serve como o fallback imediato caso a automação do portal caia.                                       |
| **2. Conexão do Inversor**         | ⭐ **Crítica (Dia 1)** | Baixo (Já mapeado)     | Essencial para cruzar geração real com dados de consumo. Os drivers (Solis, Deye, Hoymiles) já existem.                            |
| **3. Cofre de Credenciais (Enel)** | 🟢 **Alta (Fase 1)**   | Baixo                  | Tela simples de formulário coletando login/senha da Enel e criptografando no BD.                                                   |
| **4. Webhook Bot-Enel (Pull)**     | 🟢 **Alta (Fase 1)**   | Médio (Integração)     | Conexão do script existente de download de faturas com o pipeline de IA da aplicação.                                              |
| **5. Automação de Rateio**         | 🟡 **Média (Fase 2)**  | Médio (Integração)     | Pode rodar depois do lançamento. No início, o time da Solo pode fazer o rateio manualmente ou via console usando o script isolado. |
| **6. Notificações Básicas**        | 🟡 **Média (Fase 2)**  | Baixo                  | Notificações de "Fatura Disponível" ou "Problema na Geração" via webhook simples de e-mail/WhatsApp.                               |
| **7. Solo Club & Vouchers**        | 🔴 **Baixa (Post-v1)** | Alto                   | Recursos de engajamento do clube. O core do negócio é eficiência energética e controle operacional, não marketplace.               |
| **8. Mobile Nativo / PWA**         | 🔴 **Baixa (Post-v1)** | Alto                   | A aplicação web responsiva já cobre as necessidades de v1. Converter em app nativo agora gera custo desnecessário.                 |
| **9. Multi-Tenant Completo**       | 🔴 **Baixa (Post-v1)** | Alto                   | O único cliente no v1 é a Solo Energia. Deixar o schema preparado com `clientId` é suficiente.                                     |

#### 4. 🚀 Próximos Passos Recomendados para o Desenvolvedor

1. **Realizar o deploy imediato** da branch atual em um ambiente de homologação
   e validar o fluxo de **Upload Manual + AI Analyzer** com faturas reais dos
   clientes (Validando o pipeline Gemini/Claude).
2. **Desenhar a API de integração para o Bot-Enel:** Criar o endpoint seguro que
   receberá o PDF baixado pelo bot e a rota de consulta de credenciais
   encriptadas.
3. **Habilitar o cron de sincronização de telemetria dos inversores** em segundo
   plano, garantindo que o banco de dados seja alimentado independentemente das
   requisições do frontend.


---

### Diretrizes do PO — 2026-10-15 (insumo da v2.0)

1. Integrate the Enel Automation and create the colector of logins

2. Have an better understand of the DB or use Supabase

3. Improve the UI

4. Have real data from the inverters

5. Migrate Real Clients

6. Improve Solo Club

7. Improve the Admin Panel

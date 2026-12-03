# 🧭 Roadmap Solo App v1 — Do motor pronto ao produto operando

> **Versão:** 3.0 — 2026-11-12 · **Autor:** Claude (PM), a pedido do PO Mateus
> **Substitui:** v2.0 (2026-10-15), preservada na íntegra — com as visões
> originais do PO e do AGY — em
> [`archive/ROADMAP_v2.0_2026-10-15.md`](./archive/ROADMAP_v2.0_2026-10-15.md)
> **Base:** código em `main` @ `5b51573` (2026-11-06), `schema.prisma`, as 21
> migrations, os registros das Sprints 7 e 7.1, o gap do analisador (WP-8) e o
> `todo.md`.
> **O que eu não consegui verificar daqui:** o estado real da produção e o
> tamanho da base de clientes. Tudo que depende disso está marcado como
> **[confirmar]** e listado no §11.

---

## 1. O Norte (não mudou)

> **Colocar cada cliente no controle da própria energia.**

O Solo App cruza as duas pontas que ninguém cruza — **o que a usina gerou**
(inversores) e **o que a distribuidora cobrou** (fatura) — e explica o mês em
linguagem de gente. Para a Solo Energia, é o painel único de operação da
carteira.

**O v1 está lançado quando isso acontece sozinho, todo mês, para toda a base.**

---

## 2. O que mudou desde a v2.0 — e por que o plano precisa ser outro

A v2.0 foi escrita em 15/10. Dez dias depois, a premissa central dela caiu.

### 2.1 A fatura já entra sozinha — por outro caminho

Entre 25/10 e 06/11 o Sérgio entregou a integração com a **Faturapi** (PRs #2 a
#6, ~8 mil linhas, com testes). Isso é a "Sprint 9 — Fatura Sozinha" da v2.0,
feita por uma rota que a v2.0 não previa:

| A v2.0 planejava | O que existe hoje em `main` |
| --- | --- |
| Bot-Enel próprio em produção (Redis, Chrome headless, captcha) | Faturapi faz a captura; nós só recebemos o webhook |
| Cofre de credenciais AES-256 no nosso banco | **A senha da Enel nunca é salva aqui** — vai direto para a Faturapi |
| API de ingestão `POST /api/integrations/enel/bills` | `POST /api/webhooks/faturapi` com assinatura HMAC, dedupe por evento e reprocessamento |
| Coletor de logins (cliente + admin) | Só o lado **admin**: conexão por login, descoberta de UCs, vínculo, backfill |
| Painel de captura no admin | `/admin/faturapi`: saldo, uso, conexões, extrações, eventos com falha |

Três consequências estratégicas:

1. **O maior risco técnico do v1 saiu do caminho.** Manter um robô contra o
   portal da Enel era o item mais frágil do plano. Agora é um fornecedor.
2. **O passivo LGPD encolheu.** Sem senha de cliente no nosso banco, o "cofre"
   deixa de ser pré-requisito. Sobra o que é obrigatório de qualquer forma:
   consentimento registrado e contrato de operador com a Faturapi.
3. **Nasceu uma dependência nova.** Um fornecedor único, com saldo pré-pago e
   cobertura declarada só de `enel-ce`. Se o saldo zera ou o serviço cai, a
   fatura para de entrar. Isso precisa de alerta, de plano B e de conta na
   ponta do lápis (§9).

### 2.2 O que continua exatamente onde estava

- **A fundação da v2.0 ("Chão Firme") nunca foi fechada.** Não há registro de
  `migrate status` limpo em produção, de restore testado nem de alerta de
  queda. E duas migrations novas entraram por cima do drift conhecido.
- **O piloto da Sprint 7 nunca rodou.** As caixas "3–5 clientes reais" e "smoke
  test em produção" seguem abertas desde julho.
- **Nada do que o cliente sente foi construído:** notificações, resumo do mês,
  onboarding, tickets, PWA. Os eventos existem no `event-bus` e ninguém escuta.
- **A base real não está dentro.** Não existe importador.

### 2.3 O diagnóstico em uma frase

> O Solo App tem um motor completo e **zero ciclos de faturamento rodados com
> clientes reais**. O que falta para o v1 não é mais código de integração — é
> **base dentro, mês explicado e porta aberta**.

---

## 3. A decisão estratégica da v3.0: o relógio é o ciclo, não a sprint

A v2.0 enfileirava cinco sprints de construção e só então começava a provar. O
problema: **a prova é mensal**. Cada fatura da Enel sai uma vez por mês; cada
aprendizado real custa 30 dias. Construir tudo antes de ligar a base significa
descobrir os problemas de dado em fevereiro.

A v3.0 inverte a ordem com três movimentos:

**1. Admin primeiro, cliente depois.** A Solo já tem tudo que precisa para
conectar a base sem depender de nenhum cliente: os logins da Enel que já usa na
operação e as contas de instalador dos inversores. A base inteira entra pelo
admin, em **modo silencioso** — dados fluindo, ninguém convidado ainda.

**2. Ciclo zero em dezembro.** As faturas de dezembro entram sozinhas para a
base inteira enquanto ainda estamos construindo a camada do cliente. É um
ensaio geral de graça: mede a taxa de captura real, expõe layouts que a IA
erra e limpa o cadastro, sem nenhum cliente vendo erro.

**3. O cliente só entra quando a conta dele já tem história.** O backfill da
Faturapi traz até 24 meses de faturas. Quando o convite chegar, o primeiro
login mostra 12 meses de contas analisadas e a usina gerando — não uma tela
vazia pedindo senha da Enel. O primeiro minuto do produto é o "uau", não o
cadastro.

```
 NOV                DEZ                    JAN                     FEV              MAR
 ├─ S9 ────────┤├─ S10 ──────────┤├─ S11 ──────────┤├─ S12 ───────────┤
 Verdade de     Casa Cheia         O Mês Explicado   Portas Abertas       🚀
 produção       (modo silencioso)  (notificações,    (convite em ondas,
 + piloto       importador,        resumo, grade     onboarding, mobile,
                frota, cockpit     12 meses, alertas) tickets)

 ciclos Enel →  │ CICLO 0 (dez) │   │ CICLO 1 (jan) │   │ CICLO 2 (fev) │
                  ensaio silencioso   1ª prova — ondas    2ª prova — base toda
```

---

## 4. Onde estamos — matriz de conclusão por módulo

"Terminar o software de ponta a ponta" significa levar cada linha desta tabela
à coluna da direita. É o escopo fechado do v1.

| Módulo | Hoje (`main` @ `5b51573`) | Falta para o v1 | Sprint |
| --- | --- | --- | --- |
| **Fatura — captura** | Faturapi integrada; operada só pelo admin; fatura chega como `draft` | Regra de publicação automática; alerta de saldo e de falha; "Conectar Enel" pelo cliente com consentimento | S9 · S10 · S12 |
| **Fatura — análise IA** | Pipeline completo (upload manual e Faturapi no mesmo motor); fila de revisão | Validação com faturas reais de layouts diferentes; correção do bug kWh→R$ | S9 · S11 |
| **Consumo / Economia** | Detalhe da conta, chat, histórico, comparação | Grade de 12 meses por UC, evolução do saldo de créditos, FAQ contextual, vencimento dos créditos | S11 |
| **Energia — geração** | 5 drivers (Hoymiles, Solis, Deye, Solplanet, Auxsol); sync em background a cada 15 min | Frota real conectada; saúde do inversor; geração ao vivo (hoje fixa em `0` no cockpit); esperado × realizado | S10 · S11 |
| **Energia — conexão** | Cadastro técnico de inversor; credenciais criptografadas | Hub de Integrações (modo instalador no admin; modo cliente) | S10 · S12 |
| **Rateio** | Proposta, timeline, auditoria | Conferência "rateio cadastrado × créditos que a fatura mostra" | S11 |
| **Geração Distribuída** | Cobrança por UC, login do pagador, convite — mergeada | Teste e2e do caso Afonso em produção; e-mails migrados para o trilho de notificações | S9 · S11 |
| **Controle (cockpit do cliente)** | Visão geral, checklist de onboarding | Dados ao vivo; "o seu mês" em destaque; primeiro login guiado | S11 · S12 |
| **Notificações** | ❌ Nada. 16 tipos de evento emitidos, 1 ouvinte (Jestor) | Model `Notification`, central no app, e-mails transacionais, **resumo do mês** | S11 |
| **Admin** | Clientes, aprovações, fila de faturas, painel Faturapi | Cockpit "o que pede ação hoje"; visão 360° do cliente; importador | S10 |
| **Suporte** | Chat IA + FAQs | Tickets mínimos (cliente abre, admin responde) | S12 |
| **Solo Club** | Ofertas, coins, vouchers, indicações — sem ofertas reais | Decisão de lançamento (§8); indicação apontando para o ERP novo, não para o Jestor | S12 |
| **Mobile** | Responsivo; sem manifest, sem PWA | PWA instalável; passada de celular nas 5 telas principais | S12 |
| **Onboarding / convite** | Só o convite do pagador da GD | Convite em massa; primeiro acesso; aceite de termos e LGPD | S12 |
| **Produção** | Dokploy + Docker; `migrate deploy` no boot com `set -e` | Drift resolvido, backup com restore testado, alertas, builds sem `ignoreBuildErrors` | S9 |

---

## 5. A métrica que governa tudo

> **Loop fechado:** a fatura do mês entrou **sozinha** → a IA explicou → o
> cliente foi avisado e viu → a geração real da usina estava ao lado.

A v2.0 media só o fim do funil. Agora que o funil existe, medimos cada degrau —
é assim que se descobre onde ele vaza:

| Degrau | Como medir | Meta de lançamento |
| --- | --- | --- |
| 1. UC monitorada | UCs ativas com `faturapiStatus = active` | ≥ 95% |
| 2. Fatura capturada sozinha | Faturas do mês com `faturapiInvoiceId` ÷ UCs ativas | ≥ 85% |
| 3. Publicada sem toque humano | Faturas que saíram de `draft` pela regra automática | ≥ 70% |
| 4. Usina com geração real | Usinas com telemetria nas últimas 24 h | 100% das instaladas pela Solo |
| 5. Cliente avisado | Resumo do mês entregue por e-mail | 100% |
| 6. Cliente viu | Clientes com login no mês | ≥ 60% |

**Meta de lançamento:** degraus 1 a 5 batidos por **dois ciclos consecutivos**
(janeiro e fevereiro), com 100% das falhas visíveis no admin.

Este painel de funil é a primeira tela do cockpit do admin (S10). Tudo que não
move um desses números espera o pós-lançamento.

---

## 6. O caminho — quatro sprints e dois ciclos de prova

Cada sprint ganha seu arquivo `sprint_N_*.md` ao começar. Aqui ficam a direção,
o porquê e o critério de saída. As datas são proposta; o critério não é.

### Sprint 9 — "Verdade de Produção" · 13/11 → 27/11

**Trabalho a ser feito:** _"Eu sei exatamente o que está no ar, sei que consigo
recuperar se cair, e vi o loop inteiro funcionar com cliente de verdade."_

É a dívida da v2.0 (S8) somada ao piloto que a Sprint 7 deixou aberto. Curta e
sem feature nova — de propósito.

**Fundação**
- **Fotografia da produção:** qual commit está no ar, `prisma migrate status`,
  quais envs existem. Rodar o runbook de drift da Sprint 7.1 e deixar o status
  limpo.
- **Entrypoint que não derruba o app:** hoje migration falha → `set -e` →
  crash loop com `restart: always`. Migration falha deve manter a versão
  anterior no ar e gritar, não reiniciar em loop. Conferir também a espera por
  `postgres:5432` fixa no script contra o `DATABASE_URL` real do Dokploy.
- **Backup diário automático + um restore de verdade** feito num banco
  descartável. Vale para o Postgres **e** para o bucket de PDFs.
- **Alertas mínimos:** container reiniciou, sync de inversores falhou, webhook
  da Faturapi com evento `failed`, **saldo da Faturapi abaixo de N dias de
  uso**. Um canal só (e-mail ou WhatsApp da operação).
- **Decisão Supabase — encerrada:** fica Postgres + Prisma. Supabase entra
  apenas como hospedagem gerenciada **se** o Dokploy não entregar backup e
  restore com esforço baixo nesta sprint. Auth, Storage e SDK do Supabase estão
  fora do v1.
- **Mapa do banco:** documento vivo do modelo de dados (20 models hoje) —
  entidades, relações, quem escreve o quê.
- **Trocar a senha Enel exposta** no histórico do Bot-Enel **[confirmar se já
  foi feito]**.

**Piloto (o que a Sprint 7 devia)**
- 5 clientes reais escolhidos pelo PO, cobrindo: residencial simples, cliente
  com várias UCs e rateio, um caso de Geração Distribuída (o prédio do Afonso)
  e pelo menos dois fabricantes de inversor.
- Para cada um, pelo admin: cadastro → conexão Faturapi com backfill de 12
  meses → inversor conectado → conferir fatura analisada e geração na tela.
- **Definir a regra de publicação automática** a partir do que o piloto
  mostrar: quais conferências uma fatura precisa passar (valor bate com a
  Faturapi, UC e mês corretos, campos essenciais preenchidos) para sair de
  `draft` sem ninguém olhar. É isso que move o degrau 3 do funil.
- Registrar cada problema em `sprint_9_piloto_notas.md` — essa lista é o
  insumo real das próximas sprints.

**Sai quando:** `migrate status` limpo em produção, um restore foi feito com
sucesso, os alertas disparam em teste, e os 5 pilotos têm 12 meses de faturas
analisadas e geração real na tela.

---

### Sprint 10 — "Casa Cheia" · 28/11 → 18/12

**Trabalho a ser feito:** _"Toda a carteira da Solo Energia está aqui dentro,
com fatura e geração entrando sozinhas, e a equipe opera de uma tela só."_

A base inteira entra em modo silencioso, a tempo de pegar o **ciclo zero**
(faturas de dezembro).

- **Importador da base com dry-run obrigatório.** Fonte: a planilha/exportação
  de onde a base vive hoje **[confirmar: Jestor, ERP novo ou planilha]**.
  Colunas: cliente, usuários, UCs (com nº do cliente Enel), usinas, inversores,
  rateios, regras de cobrança e pagadores da GD, investimentos. Valida, gera
  relatório de erros sem gravar, só grava com dry-run limpo, idempotente.
  _Se a base tiver menos de ~30 clientes, o importador vira um roteiro de
  cadastro pelo admin e o tempo vai para o cockpit._
- **Conexão em massa na Faturapi:** uma conexão por login Enel, descoberta das
  UCs, vínculo e backfill de 12 meses — o fluxo já existe por cliente; falta a
  operação em lote e a fila de "UCs descobertas sem dono".
- **Hub de Integrações — modo instalador.** A Solo conecta as contas de
  instalador de cada fabricante, enxerga todas as usinas e atribui cada uma ao
  cliente certo. É o que coloca a frota inteira no ar sem pedir nada ao
  cliente.
- **Saúde da frota:** inversor offline, buraco de telemetria e geração zerada
  em horário de sol viram estado visível por usina.
- **Cockpit do admin** — a tela de abertura da operação:
  - o **funil do §5** do mês corrente;
  - a fila única "pede ação": aprovações, faturas em revisão, falhas de
    captura, credenciais inválidas, inversores offline, cobranças GD vencidas;
  - a visão 360° por cliente (UCs, usinas, faturas, rateio, GD, histórico).
- **Fechamento técnico em paralelo:** zerar os erros de `tsc` e desligar
  `ignoreBuildErrors`; fechar os dois buracos de escopo anotados no `todo.md`
  (`requireRole('master')` em `seed-consumo`/`admin/faqs`; `?clientId=` em
  `/api/economia/bills`).

**Sai quando:** 100% dos clientes ativos, UCs e usinas estão cadastrados; ≥ 95%
das UCs monitoradas; 100% das usinas instaladas pela Solo com telemetria; e a
equipe passa uma semana operando só pelo cockpit, sem planilha paralela.

> **Ciclo zero (faturas de dezembro):** primeira medição real do funil, sem
> cliente olhando. O resultado calibra a regra de publicação automática e
> decide quanto esforço de IA/layout entra na S11.

---

### Sprint 11 — "O Mês Explicado" · 19/12 → 15/01

**Trabalho a ser feito:** _"Todo mês eu recebo uma mensagem que me diz, em 30
segundos, quanto paguei, por quê, e se a minha usina fez a parte dela."_

É a sprint que transforma dados em produto. Quatro semanas no calendário, três
de trabalho — o recesso de fim de ano está dentro.

- **Trilho de notificações.** Model `Notification`, central no app e e-mail,
  ligados aos eventos que **já são emitidos** e hoje caem no vazio: fatura
  analisada, vencimento próximo, fatura vencida, anomalia na fatura,
  credencial Enel inválida, problema de geração. Convites e cobranças da GD
  migram de `lib/mail.ts` para o mesmo trilho.
- **O resumo do mês** — a peça central do v1. Um e-mail (e uma tela) por
  cliente: quanto pagou, quanto pagaria sem solar, o que a usina gerou contra o
  esperado, para onde foram os créditos, o saldo que sobrou, e uma frase da IA
  explicando a variação contra o mês anterior.
- **Cruzamento geração × fatura** — o diferencial que só o Solo App tem:
  - geração real do período de medição da Enel (as datas de leitura da fatura
    filtram a telemetria) contra a energia injetada que a fatura declara;
  - geração esperada (potência instalada) contra a realizada;
  - rateio cadastrado contra os créditos que cada UC de fato recebeu.
  Divergência vira alerta para o admin antes de virar reclamação do cliente.
- **Paridade com o Analisador** (WP-8): grade de 12 meses por UC com
  cartões-resumo do ano; evolução do saldo de créditos mês a mês; FAQ
  contextual que abre o chat com a pergunta pronta; `creditExpiryDate` na tela;
  **correção do bug que mostra kWh como R$** (`technical-data-viewer.tsx`).
- **Geração ao vivo no cockpit do cliente** — trocar o `liveGenerationKw = 0`
  fixo pela última leitura real. Polling simples; WebSocket não é v1.

**Sai quando:** o resumo de dezembro foi gerado para a base inteira (enviado só
aos pilotos e à equipe), as divergências geração × fatura aparecem no cockpit,
e os 5 pilotos confirmam que entenderam o próprio mês sem ajuda.

---

### Sprint 12 — "Portas Abertas" · 16/01 → 05/02

**Trabalho a ser feito:** _"Recebi o convite, entrei pelo celular, e a minha
energia já estava lá. Tenho orgulho de mostrar isso para alguém."_

A base inteira recebe acesso — em ondas, com o produto já cheio de dados.

- **Convite em ondas:** 10 clientes próximos → 30% → 100%, com uma semana entre
  ondas para corrigir o que aparecer. Convite em massa pelo admin, com reenvio
  e status por cliente.
- **Primeiro acesso:** definir senha → aceite de termos e política de
  privacidade → tela "o seu mês" já preenchida. Nada de checklist vazio.
- **LGPD de verdade:** termos de uso, política de privacidade, registro do
  consentimento para captura de fatura, e o caminho para o cliente revogar e
  pedir exclusão. Contrato de operador com a Faturapi assinado.
- **Autosserviço do cliente** (o que na v2.0 era pré-requisito e agora é
  conveniência): "Conectar minha Enel" e "Conectar meu inversor" pelo próprio
  cliente, reaproveitando os fluxos do admin. Inclui "Solicitar integração"
  para fabricantes não suportados.
- **Tickets mínimos de suporte:** o cliente abre (manutenção, problema,
  dúvida), o admin responde numa fila dentro do cockpit, cada mudança notifica.
- **Mobile e acabamento:** PWA instalável (manifest, ícones, tela inicial) e
  passada de celular nas cinco telas que importam — Controle, conta do mês,
  Energia, Consumo, Suporte. Estados vazios, light/dark, hierarquia visual. A
  trilha de UI fecha aqui com critério: essas cinco telas, não o app inteiro.
- **Solo Club — decisão de lançamento (§8).**

**Sai quando:** 100% dos clientes ativos foram convidados, ≥ 60% entraram, o
app passa no teste do celular de três clientes reais, e nenhum ticket da
primeira onda ficou sem resposta.

---

### 🚀 Ciclos de prova e lançamento · janeiro e fevereiro → março/2027

O lançamento não é uma data, é uma condição. Os ciclos correm em paralelo às
sprints 11 e 12 — o trabalho de março é só estabilizar.

- **Ciclo 1 (faturas de janeiro):** primeira prova com clientes vendo. Resumo
  do mês enviado a quem já foi convidado.
- **Ciclo 2 (faturas de fevereiro):** base inteira dentro e convidada.

**O v1 está lançado quando, nos dois ciclos:**

- [ ] 100% dos clientes ativos têm acesso funcionando
- [ ] ≥ 85% das faturas entraram sozinhas e ≥ 70% foram publicadas sem toque
      humano; 100% das falhas apareceram no cockpit
- [ ] 100% das usinas instaladas pela Solo mostram geração real
- [ ] Todo cliente recebeu o resumo do mês
- [ ] Nenhum incidente de produção sem alerta; backup diário com restore
      testado no período
- [ ] A operação da Solo rodou sem planilha paralela
- [ ] O custo por UC/mês (Faturapi + IA) está medido e cabe na conta (§9)

**Previsão honesta:** lançamento declarado na **primeira quinzena de março de
2027**. A v2.0 mirava a virada do ano; ela dependia de uma fundação que não
fechou em outubro. O atalho possível é contar dezembro como ciclo 1 — só vale
se a S10 fechar antes das faturas de dezembro saírem e o PO aceitar provar o
primeiro ciclo sem o cliente vendo.

---

## 7. Quem faz o quê

A integração Faturapi mostrou que o time tem duas frentes reais. O roadmap usa
isso em vez de fingir uma fila única.

| Frente | Dono | S9 | S10 | S11 | S12 |
| --- | --- | --- | --- | --- | --- |
| **Plataforma e integrações** | Sérgio | Produção, drift, backup, alertas | Conexão em massa Faturapi, hub instalador, saúde da frota | Cruzamento geração × fatura, geração ao vivo | Autosserviço Enel/inversor, PWA |
| **Produto e operação** | Mateus + Claude Code | Piloto, regra de publicação, mapa do banco | Importador, cockpit do admin, fechamento de tipos | Notificações, resumo do mês, paridade do analisador | Convite, primeiro acesso, tickets, acabamento |
| **Negócio** | Mateus (PO) | Escolher pilotos; contrato e preço Faturapi | Base de clientes saneada; logins Enel e contas de instalador em mãos | Curadoria de ofertas do Club; texto do resumo do mês | Termos e política; comunicação do lançamento |

A coluna "Negócio" é caminho crítico tanto quanto o código: sem a base saneada
e os logins em mãos na S10, não há ciclo zero.

---

## 8. Decisões tomadas nesta versão

| # | Decisão | Por quê |
| --- | --- | --- |
| D1 | **Faturapi é o caminho de captura do v1.** | Já está em `main`, testada, e tira de nós a manutenção de um robô contra o portal da Enel. |
| D2 | **Bot-Enel sai do caminho crítico e vira plano B documentado.** A "Trilha B" da v2.0 está encerrada. | Não se mantém dois caminhos de captura antes de lançar. Ele volta se a Faturapi falhar no critério do §9 — e segue sendo o candidato natural para o rateio automático no portal (v1.1). |
| D3 | **Sem cofre de credenciais Enel no nosso banco.** | A senha vai direto à Faturapi. Menos superfície, menos passivo. |
| D4 | **Banco: Postgres + Prisma ficam.** Supabase só como hospedagem, e só se o backup no Dokploy não sair na S9. | A dor era visibilidade e drift, não o motor. |
| D5 | **Admin conecta a base; autosserviço do cliente vai para a S12.** | Destrava o ciclo zero sem depender de nenhum cliente e garante primeiro login com dados. |
| D6 | **Upload manual continua para sempre.** | É a rede de segurança de qualquer falha de captura e o caminho para distribuidoras fora da cobertura. |
| D7 | **Solo Club só aparece no lançamento se tiver ≥ 5 ofertas reais.** Senão, fica oculto para o cliente e entra no v1.1. | Clube vazio comunica abandono. O código está pronto; o que falta é comercial. A indicação continua ativa em qualquer cenário. |
| D8 | **UI fecha em cinco telas, não no app inteiro.** | "Melhorar a UI" sem fronteira é o risco clássico de nunca lançar. |

---

## 9. A dependência Faturapi — o que precisa estar resolvido

É a peça mais nova e mais crítica do v1. Quatro frentes, todas na S9 ou S10:

- **Comercial:** preço por extração, forma de recarga do saldo, SLA, contrato
  de operador de dados (LGPD). **[confirmar a relação atual com o fornecedor]**
- **Custo unitário:** o painel já lê saldo e uso. Falta transformar em
  **R$ por UC por mês** (captura + análise de IA) e decidir se o backfill de 12
  meses para a base inteira cabe no orçamento.
- **Operacional:** alerta de saldo baixo, alerta de `credentials_invalid` e de
  UC `overdue`, reprocessamento de evento com falha (já existe, por evento).
- **Cobertura:** o tipo declara `enel-ce`. Clientes de outras distribuidoras
  **[confirmar se existem na base]** ficam no upload manual no v1.

**Critério de acionamento do plano B:** se nos ciclos zero e 1 a captura
automática ficar abaixo de 70%, ou houver uma indisponibilidade que perca um
ciclo, o Bot-Enel (segunda via por nº do cliente + CPF, sem senha) volta para o
roadmap como segundo caminho, plugado no mesmo webhook.

---

## 10. Riscos que podem atrasar o lançamento

| Risco | Prob. | Impacto | Mitigação |
| --- | --- | --- | --- |
| Produção em estado desconhecido; drift derruba o app num deploy | Média | Alto | S9 inteira; entrypoint que não entra em crash loop |
| Faturapi fora do ar, sem saldo ou mudando preço | Média | Alto | Alerta de saldo, contrato, upload manual permanente, plano B com gatilho (§9) |
| Base de clientes suja ou espalhada (Jestor, ERP, planilhas) | Alta | Alto | Dry-run obrigatório; saneamento é tarefa do PO na S9, antes do importador |
| Logins Enel desatualizados → muitas UCs em `needs_credentials` | Alta | Médio | Ciclo zero existe para isso; fila no cockpit; segunda via como fallback |
| IA erra em layouts de fatura reais; fila de revisão vira gargalo | Média | Médio | Piloto com layouts variados; dados estruturados da Faturapi têm precedência sobre a IA; regra de publicação conservadora no início |
| Recesso de fim de ano come a S11 | Alta | Médio | S11 já planejada com três semanas úteis em quatro |
| Sérgio com disponibilidade parcial | Média | Alto | Frentes separadas (§7); S10 é a única sprint onde as duas frentes se travam |
| Primeiro contato do cliente decepciona | Média | Alto | Cliente só entra com 12 meses de dados; ondas de 10 → 30% → 100% |
| UI vira poço sem fundo | Média | Médio | D8: cinco telas, critério de saída explícito |
| Custo de IA + Faturapi não fecha por UC | Baixa | Alto | Medir no piloto (S9), antes do backfill em massa |

---

## 11. O que eu preciso do PO para travar este plano

Seis respostas mudam datas ou escopo. Enquanto não chegam, o roadmap assume a
hipótese entre parênteses.

1. **Produção hoje:** o `main` @ `5b51573` está deployado e o `migrate status`
   está limpo? _(Hipótese: está no ar com a Faturapi — os fixes de 06/11
   parecem vir de teste real — mas sem verificação formal.)_
2. **Tamanho e origem da base:** quantos clientes, UCs e usinas, e onde está a
   fonte da verdade — Jestor, o ERP novo no Replit, planilha? _(Hipótese:
   dezenas de clientes, exportação em planilha.)_ Isso decide se a S10 tem um
   importador ou um roteiro.
3. **Faturapi:** qual é a relação comercial, o preço por extração e quem
   recarrega o saldo? _(Hipótese: fornecedor externo, pré-pago.)_
4. **Senha Enel exposta no Bot-Enel:** já foi trocada?
5. **Disponibilidade do Sérgio** até março. _(Hipótese: meio período.)_
6. **Data:** março/2027 serve, ou existe um compromisso externo que obrigue a
   antecipar? Antecipar significa cortar S12 (autosserviço, tickets e PWA vão
   para o v1.1), não comprimir S9 e S10.

---

## 12. Fora do v1 (de propósito)

| Item | Por quê | Quando |
| --- | --- | --- |
| Rateio e troca de titularidade automáticos no portal Enel | Exige robô próprio; o v1 confere o rateio, não o executa | v1.1 |
| Segundo caminho de captura (Bot-Enel) | Só se o gatilho do §9 disparar | Condicional |
| WhatsApp como canal de notificação | E-mail primeiro; WhatsApp se a abertura for baixa | v1.1 |
| Pagamento in-app, boleto/PIX, gateway | Escopo financeiro e regulatório | v2 |
| Previsão de geração e correlação com clima | O v1 responde "por que paguei isso?" | v1.5 |
| Geração em tempo real por WebSocket/SSE | Polling da última leitura resolve | Pós-v1 |
| Fusão profunda das telas de Energia e Consumo, redesenho "Carteira de Energia" | Os hubs atuais funcionam; é refino, não lançamento | Pós-v1 |
| Planos Free/Pro e permissionamento por plano | Só com clientes fora da base Solo | Pós-v1 |
| Multi-tenant, white-label, CRM, O&M completo | A Solo é o único operador | Gatilho: 2º integrador |
| App nativo, mapa de usinas, dashboard customizável | PWA resolve | Pós-v1 |
| SEO, landing pages, documentação pública | Aquisição só depois de reter | Pós-v1 |
| Outras distribuidoras além da Enel CE | Segue a cobertura da Faturapi e a demanda real | Pós-v1 |

---

## 13. Em uma tela

1. **S9 — Verdade de Produção (até 27/11):** produção conferida, backup com
   restore, alertas, 5 pilotos com o loop inteiro funcionando.
2. **S10 — Casa Cheia (até 18/12):** a base inteira dentro pelo admin, fatura e
   geração entrando sozinhas, cockpit de operação. **Ciclo zero em dezembro.**
3. **S11 — O Mês Explicado (até 15/01):** notificações, resumo do mês,
   cruzamento geração × fatura, paridade com o analisador.
4. **S12 — Portas Abertas (até 05/02):** convite em ondas, primeiro acesso,
   LGPD, tickets, autosserviço, PWA.
5. **🚀 Lançamento (março/2027):** dois ciclos — janeiro e fevereiro — com o
   funil batido.

**A frase que orienta cada decisão até lá:** _se não ajuda a fatura entrar
sozinha, a geração aparecer de verdade ou o cliente entender o próprio mês,
espera._

---

## Histórico

| Versão | Data | O que mudou |
| --- | --- | --- |
| 3.0 | 2026-11-12 | Reescrita após a integração Faturapi: Bot-Enel e cofre saem do caminho crítico; ordem invertida (base pelo admin → mês explicado → cliente convidado); funil de métricas; matriz de conclusão por módulo; lançamento reprevisto para março/2027. |
| 2.0 | 2026-10-15 | Cinco sprints S8–S12 centradas no Bot-Enel próprio. [Arquivo](./archive/ROADMAP_v2.0_2026-10-15.md), inclui as visões originais do PO e do AGY. |
| 1.1 | 2026-07-04 | Visão consolidada do PM + WBS do Bot-Enel. No histórico do git (`331c3d0`). |

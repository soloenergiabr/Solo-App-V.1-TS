# Sprint 8 — Integração CSI Solar & Leapton (somente leitura)

## Status: CSI, Leapton e Solis testados ao vivo em 2026-12-13

### Entregue
- **CSI Cl- **CSI SmartEnergy** (`provider = 'csi'`): `csi.inverter-api.repository.ts`. Os dados das usinas CSI estão no **CSI SmartEnergy** (app "Smart Energy", web smartenergy.csisolar.com), NÃO no CSI CloudPro (webmonitoring-gl, white-label Solarman, que só tem usinas sem logger).
  - API `https://sep-api.csisolar.com/api`. Login `POST /ups/user/login` {username, password = hex(HMAC-SHA512(senha, chave fixa do portal)), region: GLOBAL}.
  - Carteira: `POST /bps/plant/page`, 1 chamada por ciclo, com kW ao vivo, kWh dia/mês/ano/total, status (1 online, 2 offline), última leitura (UTC) e a curva de 5 min do dia.
  - Alertas: `POST /bps/plant/getPlantAlertPage`; ativo = sem `endTime`.
  - plantId tem 19 dígitos: lido como string (`parseCsiJson`), senão perde precisão.
  - A conta trava (USER_LOCKED, depois 429) após poucas tentativas erradas: nunca testar login em loop.
  - Env: `CSI_ACCOUNT`, `CSI_PASSWORD`, `CSI_REGION` (opcional), `CSI_API_URL` (opcional).
  - 5 usinas: Aryberg 2115131081889480706, Carmona 2114711786118311937, Alhadef 2086150983121616897, Savio Sampaio 2057587836720836609, Leandro 2057085637425246209.
- **Solis**: corrigido bug (a API devolve `code` como string "0"). Conta fgmsolar01 com API key própria (por inversor), 3 usinas.
n / BW Cloud** (`provider = 'leapton'`): `leapton.inverter-api.repository.ts`, portado (só leitura) de `candreacchio/neovoltBattery_HomeAssistantPlugin`.
  - Login `POST /api/usercenter/cloud/user/login` (senha AES-256-CBC, chave sha256(usuário), IV md5(usuário)); renova em 401 ou code 6069.
  - Lista: `GET /api/stable/home/getCustomMenuEssList` (snapshot de 25 min). Ao vivo: `getLastPowerData?sysSn=` (`ppv`, em W) + `getSumDataForCustomer` (`epvtoday`), com cache de 10 min por sistema, ou seja 2 chamadas por ciclo. Mês/ano: `getEnergyStatistics` (`epvT`).
  - Alertas vêm do `emsStatus` da lista (Fault/Protection/Offline), porque a conta de usuário não tem feed global.
  - `providerId` = `sysSn`. Env: `LEAPTON_ACCOUNT`, `LEAPTON_PASSWORD`, `LEAPTON_API_URL` (padrão `https://monitor.byte-watt.com`).
  - Nenhum endpoint de escrita portado.
- Factory, zod (`create-inverter`), `ADMIN_INVERTER_PROVIDERS`, os dois selects do admin e o novo `GET /api/admin/inverters/alerts?provider=solarman|csi|leapton`.
- Testes: `__tests__/csi-leapton.inverter-api.repository.test.ts` (13/13 com Solarman).

### Pendente (precisa do usuário)
1. Criar **sub-usuário somente leitura** no CSI CloudPro e no Leapton e pôr as credenciais no `.env` / Dokploy.
2. `npx tsx scripts/test-csi-leapton.ts`: confirmar domínio (Leapton pode ter subdomínio próprio, então usar `LEAPTON_API_URL`) e se a conta de instalador lista todos os sistemas.
3. Cadastrar os inversores (`provider` csi/leapton, `providerId` = id da usina / sysSn) e observar 48 h sem 403/429.

/**
 * Smoke test (somente leitura) das integrações CSI CloudPro e Leapton/BW Cloud.
 *   npx tsx scripts/test-csi-leapton.ts [csi|leapton]
 * Credenciais: CSI_ACCOUNT/CSI_PASSWORD[/CSI_ORG_ID/CSI_API_URL] e LEAPTON_ACCOUNT/LEAPTON_PASSWORD[/LEAPTON_API_URL].
 */
import 'dotenv/config'
import { InverterApiFactory } from '../src/backend/generation/repositories/inverter-api.factory'
import { InverterModel } from '../src/backend/generation/models/inverter.model'
import { ProviderAlert } from '../src/backend/generation/models/provider-plant.model'

async function run(provider: 'csi' | 'leapton') {
  const t0 = Date.now()
  const lister = InverterApiFactory.createForProvider(provider)
  const plants = await lister.listPlants()
  console.log(`[${provider}] ${plants.length} usinas`, plants.slice(0, 5).map(p => `${p.name}|${p.id}|${p.status}|${p.capacityKw ?? '?'}kWp`))
  const alerts = await (lister as unknown as { listActiveAlerts(): Promise<ProviderAlert[]> }).listActiveAlerts()
  console.log(`[${provider}] ${alerts.length} alertas ativos`, alerts.slice(0, 5))
  if (plants[0]) {
    const repo = InverterApiFactory.create(new InverterModel('t', 't', provider, plants[0].id))
    console.log(`[${provider}] ${plants[0].name}: agora`, await repo.getRealTimeGeneration(),
      'mês', await repo.getGenerationByMonth(), 'ano', await repo.getGenerationByYear())
  }
  console.log(`[${provider}] ok em ${((Date.now() - t0) / 1000).toFixed(1)}s`)
}

async function main() {
  const only = process.argv[2]
  for (const p of ['csi', 'leapton'] as const) {
    if (only && only !== p) continue
    try { await run(p) } catch (e) { console.error(`[${p}] FALHOU:`, (e as Error).message) }
  }
}
main()

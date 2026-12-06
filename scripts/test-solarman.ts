import 'dotenv/config'
import { InverterApiFactory } from '../src/backend/generation/repositories/inverter-api.factory'
import { SolarmanInverterApiRepository } from '../src/backend/generation/repositories/implementations/solarman.inverter-api.repository'
import { InverterModel } from '../src/backend/generation/models/inverter.model'
async function main() {
  const t0 = Date.now()
  const lister = InverterApiFactory.createForProvider('solarman')
  const plants = await lister.listPlants()
  console.log('plants', plants.length, plants.slice(0, 3).map(p => `${p.name}|${p.id}|${p.status}`))
  for (const id of ['63346236', '64982401', '63626867']) {
    const repo = InverterApiFactory.create(new InverterModel('t', 't', 'solarman', id))
    console.log(id, await repo.getRealTimeGeneration())
  }
  const nv = InverterApiFactory.create(new InverterModel('t', 't', 'solarman', '63346236'))
  console.log('month', await nv.getGenerationByMonth(), 'year', await nv.getGenerationByYear())
  const alerts = await (lister as SolarmanInverterApiRepository).listActiveAlerts()
  console.log('alerts', alerts.length, alerts.slice(0, 2))
  console.log('elapsed s', (Date.now() - t0) / 1000)
}
main().catch(e => { console.error(e); process.exit(1) })

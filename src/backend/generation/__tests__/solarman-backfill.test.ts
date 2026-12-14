import { describe, it, expect } from 'vitest'
import { SOLARMAN_FAMILY } from '../solarman-backfill.service'

describe('SOLARMAN_FAMILY', () => {
    // CSI é a SmartEnergy (sep-api.csisolar.com), não a nuvem Solarman: não tem o histórico Solarman.
    it('does not include csi', () => {
        expect(SOLARMAN_FAMILY).toEqual(['solarman'])
    })
})

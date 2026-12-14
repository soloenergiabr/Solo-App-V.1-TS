/**
 * Decodificador mínimo do protobuf "LineChart" que a nuvem Hoymiles (S-Miles) devolve nos
 * gráficos de energia (/pvm-data/api/0/station/data/count_eq_by_*):
 *
 *   message LineChart { repeated string x = 1; repeated Series y = 2; }
 *   message Series    { string name = 1; repeated float values = 2 [packed]; }
 *
 * Valores de energia vêm em Wh. Engenharia reversa do bundle web (2026-12-14).
 */
export type LineChart = { labels: string[]; series: { name: string; values: number[] }[] }

export function decodeLineChart(buf: Uint8Array): LineChart {
    const chart: LineChart = { labels: [], series: [] }
    for (const field of readFields(buf)) {
        if (field.no === 1 && field.bytes) chart.labels.push(utf8(field.bytes))
        if (field.no === 2 && field.bytes) chart.series.push(decodeSeries(field.bytes))
    }
    return chart
}

function decodeSeries(buf: Uint8Array) {
    const series = { name: '', values: [] as number[] }
    for (const field of readFields(buf)) {
        if (field.no === 1 && field.bytes) series.name = utf8(field.bytes)
        if (field.no === 2 && field.bytes) {
            const view = new DataView(field.bytes.buffer, field.bytes.byteOffset, field.bytes.byteLength)
            for (let i = 0; i + 4 <= field.bytes.byteLength; i += 4) series.values.push(view.getFloat32(i, true))
        }
        if (field.no === 2 && field.float !== undefined) series.values.push(field.float) // não empacotado
    }
    return series
}

type Field = { no: number; bytes?: Uint8Array; float?: number }

function* readFields(buf: Uint8Array): Generator<Field> {
    let i = 0
    const varint = () => {
        let result = 0, shift = 0, byte: number
        do {
            if (i >= buf.length) throw new Error('Hoymiles protobuf truncado')
            byte = buf[i++]
            result += (byte & 0x7f) * 2 ** shift
            shift += 7
        } while (byte & 0x80)
        return result
    }
    while (i < buf.length) {
        const key = varint()
        const no = Math.floor(key / 8), wire = key & 7
        if (wire === 0) { varint(); continue }
        if (wire === 1) { i += 8; continue }
        if (wire === 2) {
            const len = varint()
            yield { no, bytes: buf.subarray(i, i + len) }
            i += len
            continue
        }
        if (wire === 5) {
            yield { no, float: new DataView(buf.buffer, buf.byteOffset + i, 4).getFloat32(0, true) }
            i += 4
            continue
        }
        throw new Error(`Hoymiles protobuf: wire type ${wire} não suportado`)
    }
}

function utf8(bytes: Uint8Array): string {
    return new TextDecoder().decode(bytes)
}

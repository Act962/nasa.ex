import "server-only";

// ZIP sem compressão (as fotos já são JPEG), montado em fluxo: cada arquivo sai assim que é lido,
// com o CRC e o tamanho no "data descriptor" depois dos dados. Sem arquivo no disco (spec 0215, RNF-2).

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index++) {
    let value = index;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

function updateCrc(crc: number, chunk: Uint8Array): number {
  let value = crc;
  for (let index = 0; index < chunk.length; index++) value = CRC_TABLE[(value ^ chunk[index]) & 0xff] ^ (value >>> 8);
  return value;
}

export type ZipEntrySource = { name: string; date: Date; open: () => Promise<AsyncIterable<Uint8Array> | null> };

function dosTimeDate(date: Date): { time: number; day: number } {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((Math.max(1980, date.getFullYear()) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

async function* zipChunks(entries: ZipEntrySource[]): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  const central: Uint8Array[] = [];
  let offset = 0;
  let written = 0;

  for (const entry of entries) {
    const source = await entry.open();
    if (!source) continue;
    const name = encoder.encode(entry.name);
    const { time, day } = dosTimeDate(entry.date);
    const localOffset = offset;

    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 0x0808, true); // data descriptor + nome em UTF-8
    header.setUint16(8, 0, true);
    header.setUint16(10, time, true);
    header.setUint16(12, day, true);
    header.setUint16(26, name.length, true);
    yield new Uint8Array(header.buffer);
    yield name;

    let crc = 0xffffffff;
    let size = 0;
    for await (const chunk of source) {
      crc = updateCrc(crc, chunk);
      size += chunk.length;
      yield chunk;
    }
    crc = (crc ^ 0xffffffff) >>> 0;

    const descriptor = new DataView(new ArrayBuffer(16));
    descriptor.setUint32(0, 0x08074b50, true);
    descriptor.setUint32(4, crc, true);
    descriptor.setUint32(8, size, true);
    descriptor.setUint32(12, size, true);
    yield new Uint8Array(descriptor.buffer);
    offset += 30 + name.length + size + 16;

    const record = new DataView(new ArrayBuffer(46));
    record.setUint32(0, 0x02014b50, true);
    record.setUint16(4, 20, true);
    record.setUint16(6, 20, true);
    record.setUint16(8, 0x0808, true);
    record.setUint16(10, 0, true);
    record.setUint16(12, time, true);
    record.setUint16(14, day, true);
    record.setUint32(16, crc, true);
    record.setUint32(20, size, true);
    record.setUint32(24, size, true);
    record.setUint16(28, name.length, true);
    record.setUint32(42, localOffset, true);
    central.push(new Uint8Array(record.buffer), name);
    written += 1;
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, written, true);
  end.setUint16(10, written, true);
  end.setUint32(12, central.reduce((total, part) => total + part.length, 0), true);
  end.setUint32(16, offset, true);
  yield* central;
  yield new Uint8Array(end.buffer);
}

/** Lê a próxima parte só quando o navegador pede: 200 fotos nunca ficam juntas na memória. */
export function createZipStream(entries: ZipEntrySource[]): ReadableStream<Uint8Array> {
  const chunks = zipChunks(entries);
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await chunks.next();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    async cancel() {
      await chunks.return(undefined);
    },
  });
}

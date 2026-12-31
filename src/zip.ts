/** Arquivo ZIP feito e lido aqui mesmo: abre no Windows sem programa nenhum. */
export type Entry = { name: string; bytes: Uint8Array };
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const through = async (b: Uint8Array, t: GenericTransformStream) => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(t)).arrayBuffer());
/** Já vem compactado: tentar de novo só gasta tempo. */
const PACKED = /\.(pdf|jpe?g|png|webp|xlsx)$/i;

export async function zip(files: Entry[], when = new Date()): Promise<Uint8Array> {
  const parts: Uint8Array[] = [], index: Uint8Array[] = [], enc = new TextEncoder();
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1), day = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  let at = 0;
  for (const f of files) {
    const name = enc.encode(f.name), small = typeof CompressionStream !== 'undefined' && !PACKED.test(f.name) && f.bytes.length > 60 ? await through(f.bytes, new CompressionStream('deflate-raw')) : null;
    const body = small && small.length < f.bytes.length ? small : f.bytes, head = new Uint8Array(30 + name.length), v = new DataView(head.buffer), end = new Uint8Array(46 + name.length), w = new DataView(end.buffer);
    v.setUint32(0, 0x04034b50, true); w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true);
    for (const [d, o] of [[v, 4], [w, 6]] as [DataView, number][]) {
      d.setUint16(o, 20, true); d.setUint16(o + 2, 0x800, true); d.setUint16(o + 4, body === small ? 8 : 0, true); d.setUint16(o + 6, time, true); d.setUint16(o + 8, day, true);
      d.setUint32(o + 10, crc32(f.bytes), true); d.setUint32(o + 14, body.length, true); d.setUint32(o + 18, f.bytes.length, true); d.setUint16(o + 22, name.length, true);
    }
    w.setUint32(42, at, true); head.set(name, 30); end.set(name, 46);
    parts.push(head, body); index.push(end); at += head.length + body.length;
  }
  const size = index.reduce((s, x) => s + x.length, 0), last = new Uint8Array(22), z = new DataView(last.buffer);
  z.setUint32(0, 0x06054b50, true); z.setUint16(8, files.length, true); z.setUint16(10, files.length, true); z.setUint32(12, size, true); z.setUint32(16, at, true);
  const out = new Uint8Array(at + size + 22); let o = 0;
  for (const p of [...parts, ...index, last]) { out.set(p, o); o += p.length; }
  return out;
}

/** O que tem dentro. Cada arquivo só é aberto quando pedem, e o conteúdo é conferido. */
export function unzip(bytes: Uint8Array): Map<string, () => Promise<Uint8Array>> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = new Map<string, () => Promise<Uint8Array>>(), broken = () => new Error('arquivo incompleto');
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw broken();
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (at + 46 > bytes.length || v.getUint32(at, true) !== 0x02014b50) throw broken();
    const how = v.getUint16(at + 10, true), crc = v.getUint32(at + 16, true), size = v.getUint32(at + 20, true), len = v.getUint16(at + 28, true), from = v.getUint32(at + 42, true), name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + len));
    out.set(name, async () => {
      const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true), raw = bytes.subarray(start, start + size);
      if (raw.length !== size || (how !== 0 && how !== 8)) throw broken();
      const body = how === 8 ? await through(raw, new DecompressionStream('deflate-raw')) : raw;
      if (crc32(body) !== crc) throw broken();
      return body;
    });
    at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return out;
}

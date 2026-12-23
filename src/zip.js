// Plain zip files without compression (pictures are compressed already), so a
// backup can be opened by anything that knows zip.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export function crc32(bytes, crc = 0) {
  let c = ~crc;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

/** files: [{ name, data: Uint8Array }], or anything that yields them one by one. */
export async function makeZip(files, type = 'application/zip') {
  const parts = [], index = [], text = new TextEncoder();
  let at = 0;
  for await (const { name, data } of files) {
    const title = text.encode(name), crc = crc32(data);
    const fields = [20, 0x800, 0, 0, 0x21, crc, data.length, data.length, title.length, 0];
    const write = (view, from) => { let p = from; for (const [i, v] of fields.entries()) { if (i >= 5 && i <= 7) { view.setUint32(p, v, true); p += 4; } else { view.setUint16(p, v, true); p += 2; } } };
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    write(head, 4);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    write(entry, 6);
    entry.setUint32(42, at, true);
    parts.push(new Blob([head, title, data])); // lets go of the bytes right away
    index.push(entry, title);
    at += 30 + title.length + data.length;
    if (at > 0xfffff000) throw new Error('too big');
  }
  const size = index.reduce((s, p) => s + p.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, index.length / 2, true); end.setUint16(10, index.length / 2, true);
  end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...index, end], { type });
}

/** Opens a zip from makeZip: { names, read(name) }. Other zips may be refused. */
export async function openZip(blob) {
  const bad = () => new Error('not a readable zip');
  const tail = new DataView(await blob.slice(-22 - 65535).arrayBuffer());
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw bad();
  const count = tail.getUint16(e + 10, true), from = tail.getUint32(e + 16, true), size = tail.getUint32(e + 12, true);
  if (from + size > blob.size) throw bad();
  const dir = new DataView(await blob.slice(from, from + size).arrayBuffer()), files = new Map(), text = new TextDecoder();
  for (let i = 0, p = 0; i < count; i++) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== 0x02014b50) throw bad();
    const n = dir.getUint16(p + 28, true);
    if (p + 46 + n > dir.byteLength) throw bad();
    files.set(text.decode(new Uint8Array(dir.buffer, p + 46, n)), { way: dir.getUint16(p + 10, true), crc: dir.getUint32(p + 16, true), size: dir.getUint32(p + 24, true), at: dir.getUint32(p + 42, true) });
    p += 46 + n + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }
  return {
    names: [...files.keys()],
    async read(name) {
      const f = files.get(name);
      if (!f || f.way !== 0) throw bad();
      const head = new DataView(await blob.slice(f.at, f.at + 30).arrayBuffer());
      if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw bad();
      const start = f.at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      const data = new Uint8Array(await blob.slice(start, start + f.size).arrayBuffer());
      if (data.length !== f.size || crc32(data) !== f.crc) throw bad();
      return data;
    },
  };
}

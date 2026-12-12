/**
 * Erzeugt ein minimales sRGB-ICC-Profil (Version 2, Matrix/TRC). PDF/A verlangt ein
 * eingebettetes Farbprofil als OutputIntent; so brauchen wir keine fremde Profildatei.
 */
export function srgbIccProfile(): Uint8Array {
  const s15Fixed16 = (n: number) => {
    const b = Buffer.alloc(4);
    b.writeInt32BE(Math.round(n * 65536));
    return b;
  };
  const u32 = (n: number) => {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n);
    return b;
  };
  const ascii = (s: string) => Buffer.from(s, "ascii");

  const xyzType = (x: number, y: number, z: number) =>
    Buffer.concat([ascii("XYZ "), u32(0), s15Fixed16(x), s15Fixed16(y), s15Fixed16(z)]);

  const textDescription = (text: string) =>
    Buffer.concat([
      ascii("desc"),
      u32(0),
      u32(text.length + 1),
      ascii(text + "\0"),
      Buffer.alloc(4 + 4 + 2 + 1 + 67), // keine Unicode- und ScriptCode-Variante
    ]);

  const textType = (text: string) => Buffer.concat([ascii("text"), u32(0), ascii(text + "\0")]);

  // sRGB-Tonwertkurve als Tabelle
  const points = 1024;
  const curve = Buffer.alloc(12 + points * 2);
  curve.write("curv", 0, "ascii");
  curve.writeUInt32BE(points, 8);
  for (let i = 0; i < points; i++) {
    const v = i / (points - 1);
    const linear = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    curve.writeUInt16BE(Math.round(linear * 65535), 12 + i * 2);
  }

  // Primärfarben bereits auf D50 adaptiert (wie im ICC-PCS verlangt)
  const tags: [string, Buffer][] = [
    ["desc", textDescription("sRGB IEC61966-2.1")],
    ["cprt", textType("No copyright, use freely")],
    ["wtpt", xyzType(0.9642, 1.0, 0.8249)],
    ["rXYZ", xyzType(0.4361, 0.2225, 0.0139)],
    ["gXYZ", xyzType(0.3851, 0.7169, 0.0971)],
    ["bXYZ", xyzType(0.1431, 0.0606, 0.7141)],
    ["rTRC", curve],
    ["gTRC", curve],
    ["bTRC", curve],
  ];

  const tableSize = 4 + tags.length * 12;
  let offset = 128 + tableSize;
  const table: Buffer[] = [u32(tags.length)];
  const data: Buffer[] = [];
  const written = new Map<Buffer, number>();

  for (const [signature, content] of tags) {
    let at = written.get(content);
    if (at === undefined) {
      at = offset;
      written.set(content, at);
      const padded = Buffer.concat([content, Buffer.alloc((4 - (content.length % 4)) % 4)]);
      data.push(padded);
      offset += padded.length;
    }
    table.push(ascii(signature), u32(at), u32(content.length));
  }

  const header = Buffer.alloc(128);
  header.writeUInt32BE(offset, 0); // Profilgröße
  header.writeUInt32BE(0x02100000, 8); // Version 2.1
  header.write("mntr", 12, "ascii");
  header.write("RGB ", 16, "ascii");
  header.write("XYZ ", 20, "ascii");
  header.writeUInt16BE(2025, 24);
  header.writeUInt16BE(1, 26);
  header.writeUInt16BE(1, 28);
  header.write("acsp", 36, "ascii");
  s15Fixed16(0.9642).copy(header, 68); // Beleuchtung D50
  s15Fixed16(1.0).copy(header, 72);
  s15Fixed16(0.8249).copy(header, 76);

  return new Uint8Array(Buffer.concat([header, ...table, ...data]));
}

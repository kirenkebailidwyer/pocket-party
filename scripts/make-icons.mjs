import fs from "node:fs";
import zlib from "node:zlib";
import path from "node:path";

function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let i = 0; i < 8; i += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([name, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size, paint) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0;
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = paint(x, y, size);
      const i = y * stride + 1 + x * 4;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function paint(x, y, size, inset) {
  const radius = size * 0.22;
  const dx = Math.max(inset - x, 0, x - (size - 1 - inset));
  const dy = Math.max(inset - y, 0, y - (size - 1 - inset));
  if (dx * dx + dy * dy > radius * radius && (x < inset + radius || x > size - inset - radius || y < inset + radius || y > size - inset - radius)) {
    const left = x < inset + radius;
    const right = x > size - 1 - inset - radius;
    const top = y < inset + radius;
    const bottom = y > size - 1 - inset - radius;
    if ((left || right) && (top || bottom)) {
      const cx = left ? inset + radius : size - 1 - inset - radius;
      const cy = top ? inset + radius : size - 1 - inset - radius;
      const dist = Math.hypot(x - cx, y - cy);
      if (dist > radius) return [0, 0, 0, 0];
    }
  }
  const nx = x / size;
  const ny = y / size;
  const inBottle =
    nx > 0.38 && nx < 0.62 && ny > 0.22 && ny < 0.78 &&
    !(ny < 0.32 && (nx < 0.44 || nx > 0.56));
  if (inBottle) {
    const fill = ny > 0.48;
    return fill ? [60, 157, 255, 255] : [255, 246, 232, 255];
  }
  return [36, 21, 51, 255];
}

const out = path.resolve("public");
fs.writeFileSync(path.join(out, "icon-192.png"), png(192, (x, y, size) => paint(x, y, size, 0)));
fs.writeFileSync(path.join(out, "icon-512.png"), png(512, (x, y, size) => paint(x, y, size, 0)));
fs.writeFileSync(path.join(out, "apple-touch-icon.png"), png(180, (x, y, size) => paint(x, y, size, 0)));
fs.writeFileSync(path.join(out, "icon-maskable-512.png"), png(512, (x, y, size) => paint(x, y, size, Math.floor(size * 0.08))));
console.log("icons written");

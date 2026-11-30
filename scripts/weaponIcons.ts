// White weapon silhouettes for the HUD weapon bar, from the flat-background previews.
// bun scripts/weaponIcons.ts art/weapons/previews src/ui/weaponIcons pistol assault_rifle ...
// biome-ignore-all lint/style/noNonNullAssertion: offline tool over known-size pixel buffers
import { readFileSync, writeFileSync } from 'node:fs'
import { deflateSync, inflateSync } from 'node:zlib'

function crcTable() {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
}
const CRC = crcTable()
function crc(buf: Uint8Array) {
  let c = 0xffffffff
  for (const b of buf) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function decode(file: string) {
  const b = readFileSync(file)
  let o = 8
  let w = 0,
    h = 0,
    ct = 0
  const idat: Buffer[] = []
  while (o < b.length) {
    const len = b.readUInt32BE(o)
    const type = b.toString('ascii', o + 4, o + 8)
    const data = b.subarray(o + 8, o + 8 + len)
    if (type === 'IHDR') {
      w = data.readUInt32BE(0)
      h = data.readUInt32BE(4)
      if (data[8] !== 8) throw new Error('bit depth')
      ct = data[9]!
    } else if (type === 'IDAT') idat.push(data)
    o += 12 + len
  }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : ct === 4 ? 2 : 1
  const raw = inflateSync(Buffer.concat(idat))
  const stride = w * bpp
  const out = new Uint8Array(w * h * 4)
  const prev = new Uint8Array(stride)
  const cur = new Uint8Array(stride)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]!
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x]!
      const a = x >= bpp ? cur[x - bpp]! : 0
      const up = prev[x]!
      const c = x >= bpp ? prev[x - bpp]! : 0
      let r = v
      if (f === 1) r = v + a
      else if (f === 2) r = v + up
      else if (f === 3) r = v + ((a + up) >> 1)
      else if (f === 4) {
        const p = a + up - c
        const pa = Math.abs(p - a),
          pb = Math.abs(p - up),
          pc = Math.abs(p - c)
        r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c)
      }
      cur[x] = r & 0xff
    }
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      if (bpp >= 3) {
        out[i] = cur[x * bpp]!
        out[i + 1] = cur[x * bpp + 1]!
        out[i + 2] = cur[x * bpp + 2]!
        out[i + 3] = bpp === 4 ? cur[x * bpp + 3]! : 255
      } else {
        out[i] = out[i + 1] = out[i + 2] = cur[x * bpp]!
        out[i + 3] = bpp === 2 ? cur[x * bpp + 1]! : 255
      }
    }
    prev.set(cur)
  }
  return { w, h, px: out }
}

function encode(w: number, h: number, px: Uint8Array) {
  const raw = new Uint8Array(h * (w * 4 + 1))
  for (let y = 0; y < h; y++) raw.set(px.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1)
  const chunk = (type: string, data: Uint8Array) => {
    const b = Buffer.alloc(12 + data.length)
    b.writeUInt32BE(data.length, 0)
    b.write(type, 4, 'ascii')
    Buffer.from(data).copy(b, 8)
    b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length)
    return b
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array()),
  ])
}

const [inDir, outDir, ...ids] = process.argv.slice(2)
const H = 72
for (const id of ids) {
  const { w, h, px } = decode(`${inDir}/${id}.png`)
  const bg = [px[0]!, px[1]!, px[2]!]
  const alpha = new Float32Array(w * h)
  let x0 = w,
    y0 = h,
    x1 = 0,
    y1 = 0
  for (let i = 0; i < w * h; i++) {
    const d =
      Math.abs(px[i * 4]! - bg[0]!) +
      Math.abs(px[i * 4 + 1]! - bg[1]!) +
      Math.abs(px[i * 4 + 2]! - bg[2]!)
    const a = Math.min(1, Math.max(0, (d - 6) / 30))
    alpha[i] = a
    if (a > 0.5) {
      const x = i % w,
        y = (i / w) | 0
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  const cw = x1 - x0 + 1,
    ch = y1 - y0 + 1
  const scale = Math.min(H / ch, 240 / cw)
  const ow = Math.max(1, Math.round(cw * scale))
  const oh = Math.max(1, Math.round(ch * scale))
  const out = new Uint8Array(ow * oh * 4)
  for (let oy = 0; oy < oh; oy++) {
    for (let ox = 0; ox < ow; ox++) {
      const sx0 = x0 + ox / scale,
        sx1 = x0 + (ox + 1) / scale
      const sy0 = y0 + oy / scale,
        sy1 = y0 + (oy + 1) / scale
      let sum = 0,
        n = 0
      for (let sy = Math.floor(sy0); sy < Math.ceil(sy1); sy++)
        for (let sx = Math.floor(sx0); sx < Math.ceil(sx1); sx++) {
          sum += alpha[sy * w + sx] ?? 0
          n++
        }
      const i = (oy * ow + ox) * 4
      out[i] = out[i + 1] = out[i + 2] = 255
      out[i + 3] = Math.round((sum / Math.max(1, n)) * 255)
    }
  }
  writeFileSync(`${outDir}/${id}.png`, encode(ow, oh, out))
  console.log(id, ow, oh)
}

// Minimal baseline-DCT JPEG pixel sampler for images exceeding Chrome 160's
// 16,384 px Blink decoder cap while preserving R2Shot's 32,767 px output limit.

const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40,
  48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29,
  22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54,
  47, 55, 62, 63,
];

const COS = Array.from({ length: 8 }, (_, u) =>
  Array.from(
    { length: 8 },
    (_, x) =>
      Math.cos(((2 * x + 1) * u * Math.PI) / 16) *
      (u === 0 ? 1 / Math.SQRT2 : 1) *
      0.5,
  ),
);

function clampByte(value) {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}

function buildHuffmanTable(counts, symbols) {
  const table = new Map();
  let code = 0;
  let offset = 0;
  for (let length = 1; length <= 16; length++) {
    for (let i = 0; i < counts[length - 1]; i++) {
      table.set((length << 16) | code, symbols[offset++]);
      code++;
    }
    code <<= 1;
  }
  return table;
}

function idctBlock(coeffs, quant) {
  const spatial = new Float64Array(64);
  for (let i = 0; i < 64; i++) {
    spatial[ZIGZAG[i]] = coeffs[i] * quant[i];
  }
  const temp = new Float64Array(64);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let sum = 0;
      for (let u = 0; u < 8; u++) {
        sum += spatial[y * 8 + u] * COS[u][x];
      }
      temp[y * 8 + x] = sum;
    }
  }
  const out = new Float64Array(64);
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 8; y++) {
      let sum = 0;
      for (let v = 0; v < 8; v++) {
        sum += temp[v * 8 + x] * COS[v][y];
      }
      out[y * 8 + x] = sum + 128;
    }
  }
  return out;
}

function decodeJpegPixels(bytes, points) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error("Invalid JPEG header");
  }

  const quantTables = new Map();
  const huffDC = new Map();
  const huffAC = new Map();
  let width = 0;
  let height = 0;
  let components = [];
  let maxH = 1;
  let maxV = 1;
  let restartInterval = 0;
  let scanOrder = [];
  let scanStart = -1;

  for (let pos = 2; pos < bytes.length;) {
    if (bytes[pos++] !== 0xff) continue;
    while (bytes[pos] === 0xff) pos++;
    const marker = bytes[pos++];
    if (marker === 0xd8 || marker === 0xd9) break;
    const length = bytes.readUInt16BE(pos);
    const end = pos + length;
    let p = pos + 2;

    if (marker === 0xdb) {
      while (p < end) {
        const info = bytes[p++];
        const precision = info >> 4;
        const id = info & 0x0f;
        const table = new Int32Array(64);
        for (let i = 0; i < 64; i++) {
          table[i] =
            precision === 0 ? bytes[p++] : (bytes[p++] << 8) | bytes[p++];
        }
        quantTables.set(id, table);
      }
    } else if (marker === 0xc4) {
      while (p < end) {
        const info = bytes[p++];
        const cls = info >> 4;
        const id = info & 0x0f;
        const counts = bytes.subarray(p, p + 16);
        p += 16;
        let total = 0;
        for (let i = 0; i < 16; i++) total += counts[i];
        const symbols = bytes.subarray(p, p + total);
        p += total;
        (cls === 0 ? huffDC : huffAC).set(
          id,
          buildHuffmanTable(counts, symbols),
        );
      }
    } else if (marker === 0xdd) {
      restartInterval = bytes.readUInt16BE(p);
    } else if (marker === 0xc0) {
      const precision = bytes[p++];
      if (precision !== 8) {
        throw new Error(`Unsupported JPEG precision: ${precision}`);
      }
      height = bytes.readUInt16BE(p);
      width = bytes.readUInt16BE(p + 2);
      const count = bytes[p + 4];
      p += 5;
      components = [];
      maxH = 1;
      maxV = 1;
      for (let i = 0; i < count; i++) {
        const id = bytes[p++];
        const hv = bytes[p++];
        const h = hv >> 4;
        const v = hv & 0x0f;
        const qId = bytes[p++];
        maxH = Math.max(maxH, h);
        maxV = Math.max(maxV, v);
        components.push({ id, h, v, qId, dcId: 0, acId: 0, pred: 0 });
      }
    } else if (marker === 0xda) {
      const count = bytes[p++];
      scanOrder = [];
      for (let i = 0; i < count; i++) {
        const id = bytes[p++];
        const tdTa = bytes[p++];
        const comp = components.find((c) => c.id === id);
        if (!comp) throw new Error(`Unknown JPEG component ${id}`);
        comp.dcId = tdTa >> 4;
        comp.acId = tdTa & 0x0f;
        scanOrder.push(comp);
      }
      scanStart = end;
      break;
    }

    pos = end;
  }

  if (scanStart < 0 || !width || !height) {
    throw new Error("Unsupported or incomplete baseline JPEG");
  }

  const mcuWidth = maxH * 8;
  const mcuHeight = maxV * 8;
  const mcusPerRow = Math.ceil(width / mcuWidth);
  const mcuRows = Math.ceil(height / mcuHeight);

  const targetsByMcu = new Map();
  for (let index = 0; index < points.length; index++) {
    const { x, y } = points[index];
    const mcuIndex =
      Math.floor(y / mcuHeight) * mcusPerRow + Math.floor(x / mcuWidth);
    const list = targetsByMcu.get(mcuIndex) ?? [];
    list.push({ index, localX: x % mcuWidth, localY: y % mcuHeight });
    targetsByMcu.set(mcuIndex, list);
  }

  let bytePos = scanStart;
  let bitBuf = 0;
  let bitCount = 0;

  function readBit() {
    if (bitCount === 0) {
      let b = bytes[bytePos++];
      if (b === 0xff) {
        const next = bytes[bytePos++];
        if (next !== 0x00) {
          throw new Error(`Unexpected JPEG marker 0xFF${next.toString(16)}`);
        }
      }
      bitBuf = b;
      bitCount = 8;
    }
    bitCount--;
    return (bitBuf >> bitCount) & 1;
  }

  function readBits(count) {
    let value = 0;
    for (let i = 0; i < count; i++) {
      value = (value << 1) | readBit();
    }
    return value;
  }

  function extend(value, bits) {
    if (bits === 0) return 0;
    const threshold = 1 << (bits - 1);
    return value < threshold ? value - ((1 << bits) - 1) : value;
  }

  function decodeSymbol(table) {
    let code = 0;
    for (let length = 1; length <= 16; length++) {
      code = (code << 1) | readBit();
      const sym = table.get((length << 16) | code);
      if (sym !== undefined) return sym;
    }
    throw new Error("Invalid JPEG Huffman code");
  }

  const coeffs = new Int32Array(64);
  const results = new Array(points.length);
  const totalMcus = mcusPerRow * mcuRows;
  let remainingTargets = targetsByMcu.size;

  for (let mcu = 0; mcu < totalMcus && remainingTargets > 0; mcu++) {
    if (restartInterval > 0 && mcu > 0 && mcu % restartInterval === 0) {
      bitBuf = 0;
      bitCount = 0;
      while (bytePos < bytes.length && bytes[bytePos] !== 0xff) bytePos++;
      while (bytePos < bytes.length && bytes[bytePos] === 0xff) bytePos++;
      bytePos++; // skip RSTm marker
      for (const comp of scanOrder) comp.pred = 0;
    }

    const targets = targetsByMcu.get(mcu);
    const decodedBlocks = targets ? [] : null;

    for (const comp of scanOrder) {
      const dcTable = huffDC.get(comp.dcId);
      const acTable = huffAC.get(comp.acId);
      const quant = quantTables.get(comp.qId);
      const compBlocks = decodedBlocks ? [] : null;

      for (let bv = 0; bv < comp.v; bv++) {
        for (let bh = 0; bh < comp.h; bh++) {
          coeffs.fill(0);
          const dcSize = decodeSymbol(dcTable);
          comp.pred += extend(readBits(dcSize), dcSize);
          coeffs[0] = comp.pred;

          for (let k = 1; k < 64;) {
            const rs = decodeSymbol(acTable);
            if (rs === 0x00) break;
            if (rs === 0xf0) {
              k += 16;
              continue;
            }
            const run = rs >> 4;
            const size = rs & 0x0f;
            k += run;
            if (k >= 64) break;
            coeffs[k++] = extend(readBits(size), size);
          }

          if (compBlocks) {
            compBlocks.push(idctBlock(coeffs, quant));
          }
        }
      }

      if (decodedBlocks) {
        decodedBlocks.push({ comp, blocks: compBlocks });
      }
    }

    if (targets) {
      const sampleChannel = (entry, localX, localY) => {
        const cx = Math.floor((localX * entry.comp.h) / maxH);
        const cy = Math.floor((localY * entry.comp.v) / maxV);
        const blockIdx = Math.floor(cy / 8) * entry.comp.h + Math.floor(cx / 8);
        return entry.blocks[blockIdx][(cy % 8) * 8 + (cx % 8)];
      };
      for (const { index, localX, localY } of targets) {
        const yVal = sampleChannel(decodedBlocks[0], localX, localY);
        if (decodedBlocks.length === 1) {
          const g = clampByte(yVal);
          results[index] = [g, g, g];
        } else {
          const cb = sampleChannel(decodedBlocks[1], localX, localY) - 128;
          const cr = sampleChannel(decodedBlocks[2], localX, localY) - 128;
          results[index] = [
            clampByte(yVal + 1.402 * cr),
            clampByte(yVal - 0.344136 * cb - 0.714136 * cr),
            clampByte(yVal + 1.772 * cb),
          ];
        }
      }
      remainingTargets--;
    }
  }

  return results;
}

module.exports = { decodeJpegPixels };

// Pure-JS Offline QR Code Generator (ISO/IEC 18004, Byte Mode, EC Level M, Versions 1-14)
// Zero external dependencies. Renders crisp SVG or draws on Canvas.

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecCount) {
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// EC Level M tables for versions 1..14: [totalCodewords, ecPerBlock, [block1Count, block1DataCw], [block2Count, block2DataCw]]
const VERSION_M = {
  1:  [26,  10, [1, 16]],
  2:  [44,  16, [1, 28]],
  3:  [70,  26, [1, 44]],
  4:  [100, 18, [2, 32]],
  5:  [134, 24, [2, 43]],
  6:  [172, 16, [4, 27]],
  7:  [196, 18, [4, 31]],
  8:  [242, 22, [2, 38], [2, 39]],
  9:  [292, 22, [3, 36], [2, 37]],
  10: [346, 26, [4, 43], [1, 44]],
  11: [404, 30, [1, 50], [4, 51]],
  12: [466, 22, [6, 36], [2, 37]],
  13: [532, 22, [8, 37], [1, 38]],
  14: [581, 24, [4, 40], [5, 41]]
};

const ALIGNMENT_POS = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
  7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
  11: [6, 30, 54], 12: [6, 32, 58], 13: [6, 34, 62], 14: [6, 26, 46, 66]
};

function selectVersion(byteLen) {
  for (let v = 1; v <= 14; v++) {
    const spec = VERSION_M[v];
    const dataCap = spec.slice(2).reduce((sum, [cnt, cw]) => sum + cnt * cw, 0);
    const headerBits = 4 + (v < 10 ? 8 : 16);
    const maxBytes = Math.floor((dataCap * 8 - headerBits) / 8);
    if (byteLen <= maxBytes) return v;
  }
  return 14;
}

function buildCodewords(bytes, version) {
  const spec = VERSION_M[version];
  const ecPerBlock = spec[1];
  const groups = spec.slice(2);
  const dataCap = groups.reduce((s, [c, w]) => s + c * w, 0);

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  // Mode: Byte (0100)
  pushBits(0b0100, 4);
  const countBits = version < 10 ? 8 : 16;
  const maxBytes = Math.floor((dataCap * 8 - 4 - countBits) / 8);
  const payload = bytes.slice(0, maxBytes);
  pushBits(payload.length, countBits);
  for (const b of payload) pushBits(b, 8);

  const capBits = dataCap * 8;
  const term = Math.min(4, capBits - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    dataBytes.push(val);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataBytes.length < dataCap) {
    dataBytes.push(padBytes[padIdx % 2]);
    padIdx++;
  }

  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const [count, cw] of groups) {
    for (let i = 0; i < count; i++) {
      const blk = dataBytes.slice(offset, offset + cw);
      offset += cw;
      dataBlocks.push(blk);
      ecBlocks.push(rsEncode(blk, ecPerBlock));
    }
  }

  const interleaved = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) interleaved.push(blk[i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      interleaved.push(ec[i]);
    }
  }
  return interleaved;
}

function createMatrix(version) {
  const size = version * 4 + 17;
  const mod = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));

  const setFixed = (r, c, val) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      mod[r][c] = val ? 1 : 0;
      reserved[r][c] = 1;
    }
  };

  const placeFinder = (row, col) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = row + dr;
        const c = col + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFixed(r, c, inOuter && (onBorder || inInner));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  // Dark module
  setFixed(size - 8, 8, true);

  // Alignment patterns
  const pos = ALIGNMENT_POS[version];
  for (const r of pos) {
    for (const c of pos) {
      if (reserved[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const isDark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setFixed(r + dr, c + dc, isDark);
        }
      }
    }
  }

  // Reserve format info areas
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) reserved[8][i] = 1;
    if (!reserved[i][8]) reserved[i][8] = 1;
  }
  for (let i = size - 8; i < size; i++) {
    reserved[8][i] = 1;
    reserved[i][8] = 1;
  }

  // Reserve version info if version >= 7
  if (version >= 7) {
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        reserved[i][size - 11 + j] = 1;
        reserved[size - 11 + j][i] = 1;
      }
    }
  }

  return { size, mod, reserved };
}

function placeDataBits(size, mod, reserved, codewords) {
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let dirUp = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const r = dirUp ? size - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!reserved[r][c]) {
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          mod[r][c] = bit;
        }
      }
    }
    dirUp = !dirUp;
  }
}

function maskCondition(maskId, r, c) {
  switch (maskId) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
    case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
    case 7: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
    default: return false;
  }
}

function computeFormatBits(ecLevelBits, maskId) {
  const data = (ecLevelBits << 3) | maskId; // EC M = 00
  let rem = data << 10;
  const gen = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= gen << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function computeVersionBits(version) {
  let rem = version << 12;
  const gen = 0b1111100100101;
  for (let i = 17; i >= 12; i--) {
    if ((rem >> i) & 1) rem ^= gen << (i - 12);
  }
  return (version << 12) | rem;
}

function applyMaskAndFormat(size, baseMod, reserved, version, maskId) {
  const m = baseMod.map((row) => Int8Array.from(row));
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!reserved[r][c] && maskCondition(maskId, r, c)) {
        m[r][c] ^= 1;
      }
    }
  }
  // Format info (EC Level M = 0b00)
  const fmt = computeFormatBits(0b00, maskId);
  for (let i = 0; i < 6; i++) {
    const bit = (fmt >> i) & 1;
    m[8][i] = bit;
    m[size - 1 - i][8] = bit;
  }
  m[8][7] = (fmt >> 6) & 1;
  m[8][8] = (fmt >> 7) & 1;
  m[7][8] = (fmt >> 8) & 1;
  for (let i = 9; i < 15; i++) {
    const bit = (fmt >> i) & 1;
    m[14 - i][8] = bit;
    m[8][size - 15 + i] = bit;
  }
  m[size - 7][8] = (fmt >> 6) & 1;
  m[8][size - 8] = (fmt >> 7) & 1;

  if (version >= 7) {
    const vBits = computeVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = (vBits >> i) & 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      m[r][c] = bit;
      m[c][r] = bit;
    }
  }
  return m;
}

function penaltyScore(m, size) {
  let score = 0;
  // Rule 1: runs of 5+
  for (let r = 0; r < size; r++) {
    let run = 1;
    for (let c = 1; c < size; c++) {
      if (m[r][c] === m[r][c - 1]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else {
        run = 1;
      }
    }
  }
  for (let c = 0; c < size; c++) {
    let run = 1;
    for (let r = 1; r < size; r++) {
      if (m[r][c] === m[r - 1][c]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else {
        run = 1;
      }
    }
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = m[r][c];
      if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) {
        score += 3;
      }
    }
  }
  return score;
}

export function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || 'LifeProof'));
  const version = selectVersion(bytes.length);
  const codewords = buildCodewords(bytes, version);
  const { size, mod, reserved } = createMatrix(version);
  placeDataBits(size, mod, reserved, codewords);

  let bestMatrix = null;
  let bestScore = Infinity;
  for (let maskId = 0; maskId < 8; maskId++) {
    const candidate = applyMaskAndFormat(size, mod, reserved, version, maskId);
    const s = penaltyScore(candidate, size);
    if (s < bestScore) {
      bestScore = s;
      bestMatrix = candidate;
    }
  }
  return { size, matrix: bestMatrix };
}

export function createQrSvg(text, pixelSize = 200) {
  const { size, matrix } = encodeQrMatrix(text);
  const quiet = 3;
  const total = size + quiet * 2;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(pixelSize));
  svg.setAttribute('height', String(pixelSize));
  svg.setAttribute('viewBox', `0 0 ${total} ${total}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Offline Emergency QR Code');

  const bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('width', String(total));
  bg.setAttribute('height', String(total));
  bg.setAttribute('fill', '#FFFFFF');
  svg.appendChild(bg);

  let d = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c] === 1) {
        d += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', '#0B0D12');
  svg.appendChild(path);
  return svg;
}

export function drawQrOnCanvas(ctx, text, x, y, drawSize) {
  const { size, matrix } = encodeQrMatrix(text);
  const quiet = 2;
  const total = size + quiet * 2;
  const cell = drawSize / total;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y, drawSize, drawSize);
  ctx.fillStyle = '#0B0D12';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c] === 1) {
        ctx.fillRect(
          Math.floor(x + (c + quiet) * cell),
          Math.floor(y + (r + quiet) * cell),
          Math.ceil(cell),
          Math.ceil(cell)
        );
      }
    }
  }
}

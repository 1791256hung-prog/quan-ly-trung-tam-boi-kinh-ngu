/* ==========================================================================
   KÌNH NGƯ HUẾ — MODULE HỘ CHIẾU KÌNH NGƯ & CHỨNG NHẬN QR (ĐỢT 6C)
   - Bộ sinh mã QR thuần JS chuẩn ISO/IEC 18004 (Byte mode, ECC-M, V1..V10, 100% offline)
   - Xuất Chứng nhận PNG độ phân giải cao bằng Canvas kèm mã QR thật
   - Giao diện Hộ chiếu (hocvien.html), Chấm kỹ năng HLV (giaovien.html),
     Quản lý Chứng nhận (quanly.html) & Xác thực công khai (xac-thuc-chung-nhan.html)
   ========================================================================== */
(function (global) {
  'use strict';

  function escHtml(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateVN(iso) {
    if (!iso) return '—';
    const s = String(iso).slice(0, 10);
    const p = s.split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s;
  }

  function formatFormalDateVN(iso) {
    if (iso) {
      const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) return `ngày ${m[3]} tháng ${m[2]} năm ${m[1]}`;
      const d = new Date(iso);
      if (!isNaN(d.getTime())) {
        return `ngày ${String(d.getDate()).padStart(2, '0')} tháng ${String(d.getMonth() + 1).padStart(2, '0')} năm ${d.getFullYear()}`;
      }
    }
    const now = new Date();
    return `ngày ${String(now.getDate()).padStart(2, '0')} tháng ${String(now.getMonth() + 1).padStart(2, '0')} năm ${now.getFullYear()}`;
  }

  function getDiplomaLeadAndBadge(xepLoai) {
    const xl = String(xepLoai || '').trim();
    if (/xuất sắc/i.test(xl)) {
      return {
        lead: 'Đã hoàn thành xuất sắc chương trình đào tạo',
        badgeText: 'ĐẠT CHUẨN ĐẦU RA • XUẤT SẮC'
      };
    }
    if (/giỏi/i.test(xl)) {
      return {
        lead: 'Đã hoàn thành loại giỏi chương trình đào tạo',
        badgeText: 'ĐẠT CHUẨN ĐẦU RA • GIỎI'
      };
    }
    return {
      lead: 'Đã hoàn thành xuất sắc chương trình đào tạo',
      badgeText: 'ĐẠT CHUẨN ĐẦU RA'
    };
  }

  function drawFivePointStar(ctx, cx, cy, outerR, innerR, fillStyle) {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const ang = (Math.PI / 5) * i - Math.PI / 2;
      const px = cx + Math.cos(ang) * r;
      const py = cy + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
    ctx.restore();
  }

  // ==================== 1. PURE-JS ISO 18004 QR CODE GENERATOR (OFFLINE, ECC LEVEL M) ====================
  const QR = (function () {
    // GF(256) with primitive polynomial 0x11D
    const EXP = new Uint8Array(512);
    const LOG = new Uint8Array(256);
    (function initGF() {
      let x = 1;
      for (let i = 0; i < 255; i++) {
        EXP[i] = x;
        LOG[x] = i;
        x <<= 1;
        if (x & 0x100) x ^= 0x11d;
      }
      for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
    })();

    function gfMul(a, b) {
      return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
    }

    function rsGenPoly(ecLen) {
      let poly = [1];
      for (let i = 0; i < ecLen; i++) {
        const next = new Array(poly.length + 1).fill(0);
        const factor = EXP[i];
        for (let j = 0; j < poly.length; j++) {
          next[j] ^= poly[j];
          next[j + 1] ^= gfMul(poly[j], factor);
        }
        poly = next;
      }
      return poly;
    }

    function rsEncode(data, ecLen) {
      const gen = rsGenPoly(ecLen);
      const rem = new Uint8Array(ecLen);
      for (let i = 0; i < data.length; i++) {
        const factor = data[i] ^ rem[0];
        for (let j = 0; j < ecLen - 1; j++) rem[j] = rem[j + 1];
        rem[ecLen - 1] = 0;
        if (factor !== 0) {
          for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
      return rem;
    }

    // Version 1..10 specs for ECC Level M: [totalCodewords, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, alignCoords]
    const VERSIONS_M = {
      1:  [26,  10, 1, 16, 0, 0,  []],
      2:  [44,  16, 1, 28, 0, 0,  [6, 18]],
      3:  [70,  26, 1, 44, 0, 0,  [6, 22]],
      4:  [100, 18, 2, 32, 0, 0,  [6, 26]],
      5:  [134, 24, 2, 43, 0, 0,  [6, 30]],
      6:  [172, 16, 4, 27, 0, 0,  [6, 34]],
      7:  [196, 18, 4, 31, 0, 0,  [6, 22, 38]],
      8:  [242, 22, 2, 38, 2, 39, [6, 24, 42]],
      9:  [292, 22, 3, 36, 2, 37, [6, 26, 46]],
      10: [346, 26, 4, 43, 1, 44, [6, 28, 50]]
    };

    const VERSION_BITS = {
      7: 0x07C94, 8: 0x085BC, 9: 0x09A99, 10: 0x0A4D3
    };

    // Format info for ECC Level M (00) + mask 0..7, precomputed BCH(15,5) XOR 0x5412
    const FORMAT_M = [0x5412, 0x5125, 0x5E7C, 0x5B4B, 0x45F9, 0x40CE, 0x4F97, 0x4AA0];

    function utf8Bytes(str) {
      if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(str));
      const out = [];
      for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c < 128) out.push(c);
        else if (c < 2048) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
        else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      }
      return out;
    }

    function pickVersion(byteLen) {
      for (let v = 1; v <= 10; v++) {
        const s = VERSIONS_M[v];
        const capBytes = s[2] * s[3] + s[4] * s[5];
        const countBits = v >= 10 ? 16 : 8;
        const neededBits = 4 + countBits + byteLen * 8;
        if (neededBits <= capBytes * 8) return v;
      }
      throw new Error('Dữ liệu QR quá dài (> V10-M).');
    }

    function buildCodewords(bytes, v) {
      const s = VERSIONS_M[v];
      const ecPerBlock = s[1], g1B = s[2], g1D = s[3], g2B = s[4], g2D = s[5];
      const totalData = g1B * g1D + g2B * g2D;

      const bits = [];
      const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
      };

      pushBits(0b0100, 4); // Byte mode
      pushBits(bytes.length, v >= 10 ? 16 : 8);
      for (const b of bytes) pushBits(b, 8);

      const maxBits = totalData * 8;
      const term = Math.min(4, maxBits - bits.length);
      for (let i = 0; i < term; i++) bits.push(0);
      while (bits.length % 8 !== 0) bits.push(0);

      const dataBytes = [];
      for (let i = 0; i < bits.length; i += 8) {
        let b = 0;
        for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
        dataBytes.push(b);
      }
      let padToggle = 0;
      while (dataBytes.length < totalData) {
        dataBytes.push(padToggle ? 0x11 : 0xEC);
        padToggle ^= 1;
      }

      const blocks = [];
      const eccBlocks = [];
      let offset = 0;
      for (let i = 0; i < g1B; i++) {
        const blk = dataBytes.slice(offset, offset + g1D);
        offset += g1D;
        blocks.push(blk);
        eccBlocks.push(rsEncode(blk, ecPerBlock));
      }
      for (let i = 0; i < g2B; i++) {
        const blk = dataBytes.slice(offset, offset + g2D);
        offset += g2D;
        blocks.push(blk);
        eccBlocks.push(rsEncode(blk, ecPerBlock));
      }

      const finalBytes = [];
      const maxD = Math.max(g1D, g2D);
      for (let i = 0; i < maxD; i++) {
        for (const blk of blocks) if (i < blk.length) finalBytes.push(blk[i]);
      }
      for (let i = 0; i < ecPerBlock; i++) {
        for (const eb of eccBlocks) finalBytes.push(eb[i]);
      }
      return finalBytes;
    }

    function createBaseMatrix(v) {
      const size = 21 + 4 * (v - 1);
      const mod = Array.from({ length: size }, () => new Int8Array(size)); // 0=light, 1=dark
      const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

      const setFunc = (r, c, dark) => {
        if (r < 0 || c < 0 || r >= size || c >= size) return;
        mod[r][c] = dark ? 1 : 0;
        isFunc[r][c] = 1;
      };

      const drawFinder = (tr, tc) => {
        for (let dr = -1; dr <= 7; dr++) {
          for (let dc = -1; dc <= 7; dc++) {
            const r = tr + dr, c = tc + dc;
            if (r < 0 || c < 0 || r >= size || c >= size) continue;
            const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
            const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
            const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
            setFunc(r, c, inOuter && (onBorder || inCore));
          }
        }
      };

      drawFinder(0, 0);
      drawFinder(0, size - 7);
      drawFinder(size - 7, 0);

      // Alignment patterns
      const coords = VERSIONS_M[v][6];
      for (const r of coords) {
        for (const c of coords) {
          if (isFunc[r][c]) continue;
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
              const dist = Math.max(Math.abs(dr), Math.abs(dc));
              setFunc(r + dr, c + dc, dist === 0 || dist === 2);
            }
          }
        }
      }

      // Timing patterns
      for (let i = 8; i < size - 8; i++) {
        if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
        if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
      }

      // Dark module & reserve format areas
      setFunc(size - 8, 8, true);
      for (let i = 0; i <= 8; i++) {
        if (!isFunc[8][i]) setFunc(8, i, false);
        if (!isFunc[i][8]) setFunc(i, 8, false);
      }
      for (let i = size - 8; i < size; i++) {
        if (!isFunc[8][i]) setFunc(8, i, false);
        if (!isFunc[i][8]) setFunc(i, 8, false);
      }

      // Version info for V >= 7
      if (v >= 7 && VERSION_BITS[v]) {
        const vb = VERSION_BITS[v];
        for (let i = 0; i < 18; i++) {
          const bit = ((vb >> i) & 1) === 1;
          const a = Math.floor(i / 3);
          const b = size - 11 + (i % 3);
          setFunc(a, b, bit);
          setFunc(b, a, bit);
        }
      }

      return { size, mod, isFunc };
    }

    function placeData(base, codewords) {
      const { size, mod, isFunc } = base;
      let bitIdx = 0;
      const totalBits = codewords.length * 8;
      let up = true;
      for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let step = 0; step < size; step++) {
          const r = up ? (size - 1 - step) : step;
          for (let dx = 0; dx < 2; dx++) {
            const c = right - dx;
            if (isFunc[r][c]) continue;
            let bit = 0;
            if (bitIdx < totalBits) {
              bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            mod[r][c] = bit;
          }
        }
        up = !up;
      }
    }

    function maskBit(mask, r, c) {
      switch (mask) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
        case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      }
    }

    function writeFormat(grid, size, mask) {
      const f = FORMAT_M[mask];
      for (let i = 0; i <= 5; i++) grid[8][i] = (f >> (14 - i)) & 1;
      grid[8][7] = (f >> 8) & 1;
      grid[8][8] = (f >> 7) & 1;
      grid[7][8] = (f >> 6) & 1;
      for (let i = 9; i < 15; i++) grid[14 - i][8] = (f >> (14 - i)) & 1;
      for (let i = 0; i < 8; i++) grid[8][size - 1 - i] = (f >> i) & 1;
      for (let i = 0; i < 7; i++) grid[size - 7 + i][8] = (f >> (14 - i)) & 1;
    }

    function scorePenalty(grid, size) {
      let score = 0;
      // N1: 5+ consecutive same-color modules
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
          if (grid[r][c] === grid[r][c - 1]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) {
          if (grid[r][c] === grid[r - 1][c]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      // N2: 2x2 blocks
      for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
          const v = grid[r][c];
          if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
        }
      }
      // N4: dark/light balance
      let dark = 0;
      for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) dark += grid[r][c];
      const pct = Math.abs(Math.round((dark * 100) / (size * size)) - 50);
      score += Math.floor(pct / 5) * 10;
      return score;
    }

    function generateMatrix(text) {
      const bytes = utf8Bytes(String(text || ''));
      const v = pickVersion(bytes.length);
      const cw = buildCodewords(bytes, v);
      const base = createBaseMatrix(v);
      placeData(base, cw);

      let bestGrid = null;
      let bestScore = Infinity;
      for (let mask = 0; mask < 8; mask++) {
        const g = base.mod.map(row => Int8Array.from(row));
        for (let r = 0; r < base.size; r++) {
          for (let c = 0; c < base.size; c++) {
            if (!base.isFunc[r][c] && maskBit(mask, r, c)) g[r][c] ^= 1;
          }
        }
        writeFormat(g, base.size, mask);
        const sc = scorePenalty(g, base.size);
        if (sc < bestScore) {
          bestScore = sc;
          bestGrid = g;
        }
      }
      return { version: v, size: base.size, modules: bestGrid };
    }

    function toSvg(text, pxSize = 112) {
      const { size, modules } = generateMatrix(text);
      const quiet = 3;
      const total = size + quiet * 2;
      let pathD = '';
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (modules[r][c]) pathD += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${pxSize}" height="${pxSize}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="Mã QR xác thực chứng nhận"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${pathD}" fill="#041b3a"/></svg>`;
    }

    function drawToCanvas(ctx, text, x, y, drawSize) {
      const { size, modules } = generateMatrix(text);
      const quiet = 3;
      const total = size + quiet * 2;
      const cell = drawSize / total;
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y, drawSize, drawSize);
      ctx.fillStyle = '#041b3a';
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (modules[r][c]) {
            ctx.fillRect(
              Math.floor(x + (c + quiet) * cell),
              Math.floor(y + (r + quiet) * cell),
              Math.ceil(cell),
              Math.ceil(cell)
            );
          }
        }
      }
      ctx.restore();
    }

    return { generateMatrix, toSvg, drawToCanvas };
  })();

  // ==================== 2. INLINE SVG ICON SET (ZERO EMOJIS) ====================
  const ICONS = {
    water: '<path d="M12 2.7l5.5 6.4a7.5 7.5 0 1 1-11 0L12 2.7z"/>',
    breath: '<path d="M9.59 4.59A2 2 0 1 1 11 8H2"/><path d="M12.59 19.41A2 2 0 1 0 14 16H2"/><path d="M17.73 7.73A2.5 2.5 0 1 1 19.5 12H2"/>',
    float: '<circle cx="12" cy="7" r="3"/><path d="M4 15c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 4 0"/><path d="M6 12h12"/>',
    kick: '<path d="M3 16c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M7 11l4-4 4 3 4-4"/>',
    swim25: '<circle cx="17" cy="6" r="2.2"/><path d="M5 13l5-3 4 2 5-2"/><path d="M2 18c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0"/>',
    swimmer: '<circle cx="17" cy="6" r="2.2"/><path d="M4 13l5.5-3.5L14 12l5-2.5"/><path d="M2 18c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/>',
    medal: '<circle cx="12" cy="14" r="6"/><path d="M8.5 8.5L6 2h12l-2.5 6.5"/><polyline points="10 14 11.5 15.5 14.5 12.5"/>',
    trophy: '<path d="M6 4h12v5a6 6 0 0 1-12 0V4z"/><path d="M6 6H3v2a3 3 0 0 0 3 3"/><path d="M18 6h3v2a3 3 0 0 1-3 3"/><line x1="12" y1="15" x2="12" y2="20"/><line x1="8" y1="20" x2="16" y2="20"/>',
    shield: '<path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/><polyline points="9 12 11 14 15 10"/>',
    award: '<circle cx="12" cy="9" r="6"/><path d="M8.5 14.5L7 22l5-2.5L17 22l-1.5-7.5"/>',
    passport: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><line x1="8" y1="16" x2="16" y2="16"/>',
    check: '<circle cx="12" cy="12" r="9"/><polyline points="8.5 12.5 11 15 16 9.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2"/>',
    printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    revoke: '<circle cx="12" cy="12" r="9"/><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"/>',
    home: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/>',
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="currentColor" stroke="none"/>',
    minus: '<circle cx="12" cy="12" r="9"/><line x1="8" y1="12" x2="16" y2="12"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    trend: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>'
  };

  function icon(name) {
    const inner = ICONS[name] || ICONS.award;
    return `<svg class="hc-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  }

  function showToast(msg, isErr) {
    const old = document.getElementById('hcToastEl');
    if (old) old.remove();
    const div = document.createElement('div');
    div.id = 'hcToastEl';
    div.className = `hc-toast ${isErr ? 'is-err' : ''}`;
    div.innerHTML = `${icon(isErr ? 'alert' : 'check')} <span>${escHtml(msg)}</span>`;
    document.body.appendChild(div);
    setTimeout(() => { if (div.parentNode) div.remove(); }, 3200);
  }

  async function copyCode(text, btnEl) {
    const val = String(text || '').trim();
    if (!val) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(val);
      } else {
        const ta = document.createElement('textarea');
        ta.value = val;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      if (btnEl) {
        const old = btnEl.innerHTML;
        btnEl.innerHTML = `${icon('check')} Đã sao chép`;
        setTimeout(() => { btnEl.innerHTML = old; }, 1600);
      } else {
        showToast(`Đã sao chép mã ${val}`, false);
      }
    } catch (_) {
      alert('Mã xác thực: ' + val);
    }
  }

  // ==================== 3. HIGH-RES CANVAS PNG EXPORT (UNIFIED FORMAL A4 LANDSCAPE) ====================
  function downloadCertificatePng(cert) {
    if (!cert) return;
    const W = 1600, H = 1131;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const { lead, badgeText } = getDiplomaLeadAndBadge(cert.XepLoai);
    const formalDate = `Huế, ${formatFormalDateVN(cert.NgayCap || cert.NgayTotNghiep)}`;
    const soBuoi = Number(cert.SoBuoiHoanThanh ?? cert.SoBuoiDaHoc ?? 0);
    const chuan = Number(cert.SoBuoiChuan || 15);
    const tenHLV = String(cert.TenHLV || 'Ban Huấn luyện Kình Ngư').trim();
    const maLop = String(cert.MaLop || '').trim();
    const hoTenUpper = String(cert.HoTenHV || cert.TenHocVien || '').trim().toUpperCase();
    const serialText = `Số hiệu: ${cert.MaChungNhan || ''}`;

    // 1. Cream -> White -> Soft Sky background
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#fffef9');
    bgGrad.addColorStop(0.55, '#ffffff');
    bgGrad.addColorStop(1, '#f0f9ff');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. Soft blue water waves clipped strictly inside the inner gold frame (100% left-to-right)
    const innerX = 48, innerY = 48, innerW = W - 96, innerH = H - 96;
    const innerRight = innerX + innerW;
    const innerBottom = innerY + innerH;
    ctx.save();
    ctx.beginPath();
    ctx.rect(innerX, innerY, innerW, innerH);
    ctx.clip();

    ctx.globalAlpha = 0.14;
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.moveTo(innerX, innerBottom - 118);
    ctx.bezierCurveTo(innerX + innerW * 0.2, innerBottom - 178, innerX + innerW * 0.42, innerBottom - 74, innerX + innerW * 0.62, innerBottom - 116);
    ctx.bezierCurveTo(innerX + innerW * 0.8, innerBottom - 154, innerX + innerW * 0.92, innerBottom - 134, innerRight, innerBottom - 122);
    ctx.lineTo(innerRight, innerBottom);
    ctx.lineTo(innerX, innerBottom);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0b2545';
    ctx.globalAlpha = 0.08;
    ctx.beginPath();
    ctx.moveTo(innerX, innerBottom - 76);
    ctx.bezierCurveTo(innerX + innerW * 0.24, innerBottom - 128, innerX + innerW * 0.5, innerBottom - 54, innerX + innerW * 0.74, innerBottom - 84);
    ctx.bezierCurveTo(innerX + innerW * 0.88, innerBottom - 102, innerX + innerW * 0.95, innerBottom - 92, innerRight, innerBottom - 96);
    ctx.lineTo(innerRight, innerBottom);
    ctx.lineTo(innerX, innerBottom);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Double Navy + Champagne Gold Frame + 4 Corner L-Ornaments
    ctx.strokeStyle = '#0b2545';
    ctx.lineWidth = 7;
    ctx.strokeRect(32, 32, W - 64, H - 64);

    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(46, 46, W - 92, H - 92);

    const drawCornerL = (x, y, dx, dy) => {
      ctx.save();
      ctx.strokeStyle = '#c89b3c';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x, y + dy * 48);
      ctx.lineTo(x, y);
      ctx.lineTo(x + dx * 48, y);
      ctx.stroke();
      ctx.restore();
    };
    drawCornerL(62, 62, 1, 1);
    drawCornerL(W - 62, 62, -1, 1);
    drawCornerL(62, H - 62, 1, -1);
    drawCornerL(W - 62, H - 62, -1, -1);

    // 4. Centered Round Navy-Gold Emblem
    const ex = W / 2, ey = 128;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ex, ey, 40, 0, Math.PI * 2);
    ctx.fillStyle = '#0b2545';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#c89b3c';
    ctx.stroke();

    ctx.beginPath();
    ctx.setLineDash([4, 3]);
    ctx.arc(ex, ey, 32, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#c89b3c';
    ctx.stroke();
    ctx.setLineDash([]);

    // Emblem blue waves
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - 21, ey + 6);
    ctx.bezierCurveTo(ex - 14, ey - 1, ex - 6, ey - 1, ex, ey + 6);
    ctx.bezierCurveTo(ex + 6, ey + 13, ex + 14, ey + 13, ex + 21, ey + 6);
    ctx.stroke();

    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ex - 18, ey + 15);
    ctx.bezierCurveTo(ex - 11, ey + 10, ex - 5, ey + 10, ex, ey + 15);
    ctx.bezierCurveTo(ex + 5, ey + 20, ex + 11, ey + 20, ex + 18, ey + 15);
    ctx.stroke();
    ctx.restore();

    drawFivePointStar(ctx, ex, ey - 11, 13, 5.5, '#e5b84b');

    // 5. Organization Titles
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0b2545';
    ctx.font = '700 20px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('TRUNG TÂM DẠY BƠI KÌNH NGƯ', W / 2, 198);

    ctx.fillStyle = '#64748b';
    ctx.font = '600 17px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('BỂ BƠI KHÁCH SẠN PARK VIEW — THÀNH PHỐ HUẾ', W / 2, 224);

    // 6. Main Serif Title + Gold Subtitle + Gold Divider
    ctx.fillStyle = '#0b2545';
    ctx.font = '800 62px "Playfair Display", Georgia, "Times New Roman", serif';
    ctx.fillText('GIẤY CHỨNG NHẬN', W / 2, 304);

    ctx.fillStyle = '#b48327';
    ctx.font = '700 22px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('HOÀN THÀNH KHÓA HỌC BƠI LỘI', W / 2, 344);

    const divGrad = ctx.createLinearGradient(W / 2 - 200, 0, W / 2 + 200, 0);
    divGrad.addColorStop(0, 'rgba(200,155,60,0)');
    divGrad.addColorStop(0.5, '#c89b3c');
    divGrad.addColorStop(1, 'rgba(200,155,60,0)');
    ctx.strokeStyle = divGrad;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 200, 366);
    ctx.lineTo(W / 2 + 200, 366);
    ctx.stroke();

    // 7. Recipient Name (0 PII)
    ctx.fillStyle = '#475569';
    ctx.font = 'italic 500 23px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('Trân trọng chứng nhận học viên', W / 2, 424);

    let nameSize = 58;
    ctx.font = `800 ${nameSize}px "Playfair Display", Georgia, "Times New Roman", serif`;
    while (ctx.measureText(hoTenUpper).width > W - 260 && nameSize > 34) {
      nameSize -= 3;
      ctx.font = `800 ${nameSize}px "Playfair Display", Georgia, "Times New Roman", serif`;
    }
    ctx.fillStyle = '#0369a1';
    ctx.fillText(hoTenUpper, W / 2, 496);

    // 8. Course Info Box
    const boxX = 160, boxY = 538, boxW = W - 320, boxH = 198;
    ctx.save();
    ctx.fillStyle = 'rgba(240, 249, 255, 0.92)';
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(boxX, boxY, boxW, boxH, 16);
    else ctx.rect(boxX, boxY, boxW, boxH);
    ctx.fill();
    ctx.stroke();

    // Left & Right sky-blue accent bars
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(boxX, boxY + 8, 7, boxH - 16);
    ctx.fillRect(boxX + boxW - 7, boxY + 8, 7, boxH - 16);
    ctx.restore();

    ctx.fillStyle = '#334155';
    ctx.font = '500 22px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(lead, W / 2, boxY + 44);

    ctx.fillStyle = '#0b2545';
    ctx.font = '700 31px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(String(cert.TenKhoaHoc || ''), W / 2, boxY + 90);

    const detailParts = [];
    if (maLop) detailParts.push(`Lớp: ${maLop}`);
    detailParts.push(`HLV phụ trách: ${tenHLV}`);
    detailParts.push(`Chuyên cần: ${soBuoi}/${chuan} buổi`);
    ctx.fillStyle = '#334155';
    ctx.font = '600 21px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(detailParts.join('   •   '), W / 2, boxY + 132);

    // Gold Pill Badge
    ctx.font = '700 18px "Be Vietnam Pro", "Segoe UI", sans-serif';
    const bText = `★  ${badgeText}`;
    const pillW = Math.max(290, ctx.measureText(bText).width + 48);
    const pillH = 38;
    const pillX = (W - pillW) / 2;
    const pillY = boxY + 148;
    const pGrad = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY + pillH);
    pGrad.addColorStop(0, '#d4a437');
    pGrad.addColorStop(1, '#b47d19');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(pillX, pillY, pillW, pillH, 19);
    else ctx.rect(pillX, pillY, pillW, pillH);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(bText, W / 2, pillY + 25);

    // 9. Balanced 3-Column Footer
    const leftX = 330, midX = W / 2, rightX = W - 330;

    // Left: Huấn luyện viên
    ctx.fillStyle = '#0b2545';
    ctx.font = '700 22px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('HUẤN LUYỆN VIÊN', leftX, 846);

    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftX - 135, 952);
    ctx.lineTo(leftX + 135, 952);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 25px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(tenHLV, leftX, 992);

    // Center: Round Gold Ribbon Seal + Official Serial Number
    const sy = 880;
    ctx.save();
    // Ribbons
    ctx.fillStyle = '#0b2545';
    ctx.beginPath();
    ctx.moveTo(midX - 28, sy + 44);
    ctx.lineTo(midX - 9, sy + 44);
    ctx.lineTo(midX - 18, sy + 98);
    ctx.lineTo(midX - 34, sy + 82);
    ctx.lineTo(midX - 50, sy + 92);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0369a1';
    ctx.beginPath();
    ctx.moveTo(midX + 28, sy + 44);
    ctx.lineTo(midX + 9, sy + 44);
    ctx.lineTo(midX + 18, sy + 98);
    ctx.lineTo(midX + 34, sy + 82);
    ctx.lineTo(midX + 50, sy + 92);
    ctx.closePath();
    ctx.fill();

    const sealGrad = ctx.createLinearGradient(midX - 56, sy - 56, midX + 56, sy + 56);
    sealGrad.addColorStop(0, '#f7df8b');
    sealGrad.addColorStop(0.5, '#d4a437');
    sealGrad.addColorStop(1, '#b47d19');
    ctx.beginPath();
    ctx.arc(midX, sy, 56, 0, Math.PI * 2);
    ctx.fillStyle = sealGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#926314';
    ctx.stroke();

    ctx.beginPath();
    ctx.setLineDash([5, 3]);
    ctx.arc(midX, sy, 45, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff7d6';
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#5c3a04';
    ctx.font = '800 15px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('KÌNH NGƯ', midX, sy - 9);
    ctx.fillStyle = '#0b2545';
    ctx.font = '700 13.5px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('ĐẠT CHUẨN', midX, sy + 11);
    drawFivePointStar(ctx, midX - 18, sy + 27, 5.5, 2.4, '#7c4d08');
    drawFivePointStar(ctx, midX, sy + 27, 5.5, 2.4, '#7c4d08');
    drawFivePointStar(ctx, midX + 18, sy + 27, 5.5, 2.4, '#7c4d08');
    ctx.restore();

    ctx.fillStyle = '#475569';
    ctx.font = '700 17px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(serialText, midX, 1006);

    // Right: Ban Quản lý Trung tâm
    ctx.fillStyle = '#475569';
    ctx.font = 'italic 500 20px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(formalDate, rightX, 814);

    ctx.fillStyle = '#0b2545';
    ctx.font = '700 22px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('BAN QUẢN LÝ TRUNG TÂM', rightX, 846);

    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rightX - 135, 952);
    ctx.lineTo(rightX + 135, 952);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 25px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('Hoàng Phi Hùng', rightX, 992);

    // 10. Revoked Watermark if ThuHoi
    if (cert.TrangThai === 'ThuHoi') {
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(-0.3);
      ctx.fillStyle = 'rgba(254, 242, 242, 0.84)';
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.9)';
      ctx.lineWidth = 8;
      ctx.fillRect(-310, -56, 620, 112);
      ctx.strokeRect(-310, -56, 620, 112);
      ctx.fillStyle = 'rgba(220, 38, 38, 0.92)';
      ctx.font = '900 54px "Be Vietnam Pro", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ĐÃ THU HỒI', 0, 18);
      ctx.restore();
    }

    const a = document.createElement('a');
    a.download = `GiayChungNhan_${cert.MaChungNhan || 'KinhNgu'}.png`;
    a.href = canvas.toDataURL('image/png');
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Đã tải ảnh Giấy chứng nhận ${cert.MaChungNhan || ''}.png`, false);
  }

  // ==================== 4. SINGLE UNIFIED FORMAL CERTIFICATE MODAL ====================
  let certEscHandler = null;

  function closeCertModal() {
    const el = document.getElementById('hcCertModalBackdrop');
    if (el) el.remove();
    document.body.classList.remove('hc-printing');
    if (certEscHandler) {
      document.removeEventListener('keydown', certEscHandler);
      certEscHandler = null;
    }
  }

  function openCertModal(cert) {
    if (!cert) return;
    closeCertModal();

    const maXacThuc = String(cert.MaXacThuc || '').trim();
    const verifyPath = cert.duongDanXacThuc || (maXacThuc ? `/xac-thuc-chung-nhan.html?code=${encodeURIComponent(maXacThuc)}` : '');
    const isRevoked = cert.TrangThai === 'ThuHoi';
    const { lead, badgeText } = getDiplomaLeadAndBadge(cert.XepLoai);
    const formalDate = `Huế, ${formatFormalDateVN(cert.NgayCap || cert.NgayTotNghiep)}`;
    const soBuoi = Number(cert.SoBuoiHoanThanh ?? cert.SoBuoiDaHoc ?? 0);
    const chuan = Number(cert.SoBuoiChuan || 15);
    const tenHLV = String(cert.TenHLV || 'Ban Huấn luyện Kình Ngư').trim();
    const maLop = String(cert.MaLop || '').trim();
    const hoTen = String(cert.HoTenHV || cert.TenHocVien || '').trim();
    const sealGradId = 'hcGoldSealGrad_' + Math.random().toString(36).slice(2, 8);

    const backdrop = document.createElement('div');
    backdrop.id = 'hcCertModalBackdrop';
    backdrop.className = 'hc-modal-backdrop';
    backdrop.innerHTML = `
      <div class="hc-cert-modal-wrap" role="dialog" aria-modal="true" aria-label="Giấy chứng nhận hoàn thành khóa học bơi lội">
        <div class="hc-cert-toolbar">
          <div style="display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:800;">
            ${icon('award')} Giấy chứng nhận • ${escHtml(cert.MaChungNhan || '')}
          </div>
          <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
            <button type="button" class="hc-btn-gold" id="hcCertPrintBtn">${icon('printer')} In / Lưu PDF (A4 Ngang)</button>
            <button type="button" class="hc-btn-outline-light" id="hcCertPngBtn">${icon('download')} Tải ảnh PNG</button>
            ${verifyPath ? `<a href="${escHtml(verifyPath)}" target="_blank" rel="noopener noreferrer" class="hc-btn-outline-light">${icon('external')} Xác thực trực tuyến</a>` : ''}
            <button type="button" class="hc-btn-outline-light" id="hcCertCloseBtn" aria-label="Đóng">${icon('close')}</button>
          </div>
        </div>

        <div class="hc-diploma">
          ${isRevoked ? '<div class="hc-revoked-stamp">ĐÃ THU HỒI</div>' : ''}

          <div class="hc-frame-outer">
            <div class="hc-frame-inner">
              <div class="hc-diploma-waves" aria-hidden="true">
                <svg viewBox="0 0 1200 160" preserveAspectRatio="none">
                  <path fill="#0284c7" d="M0,84 C200,36 420,126 640,86 C860,46 1040,62 1200,74 L1200,160 L0,160 Z"></path>
                  <path fill="#0b2545" fill-opacity="0.48" d="M0,114 C240,74 520,138 780,108 C960,88 1090,96 1200,92 L1200,160 L0,160 Z"></path>
                </svg>
              </div>
              <div class="hc-corner tl" aria-hidden="true"></div>
              <div class="hc-corner tr" aria-hidden="true"></div>
              <div class="hc-corner bl" aria-hidden="true"></div>
              <div class="hc-corner br" aria-hidden="true"></div>

              <div class="hc-cert-header">
                <svg class="hc-cert-emblem" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                  <circle cx="32" cy="32" r="30" fill="#0b2545" stroke="#c89b3c" stroke-width="2.5"/>
                  <circle cx="32" cy="32" r="24" stroke="#c89b3c" stroke-width="1" stroke-dasharray="3 2"/>
                  <path d="M16 36 C21 31, 27 31, 32 36 C37 41, 43 41, 48 36" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/>
                  <path d="M18 43 C23 39, 28 39, 32 43 C36 47, 41 47, 46 43" stroke="#bae6fd" stroke-width="2.2" stroke-linecap="round"/>
                  <polygon points="32,14 34.8,20.2 41.5,20.9 36.4,25.3 37.9,31.8 32,28.4 26.1,31.8 27.6,25.3 22.5,20.9 29.2,20.2" fill="#e5b84b"/>
                </svg>
                <div class="hc-org-name">TRUNG TÂM DẠY BƠI KÌNH NGƯ</div>
                <div class="hc-org-sub">Bể bơi Khách sạn Park View — Thành phố Huế</div>
              </div>

              <div class="hc-title-block">
                <h1 class="hc-diploma-h1">GIẤY CHỨNG NHẬN</h1>
                <div class="hc-diploma-subtitle">Hoàn thành khóa học bơi lội</div>
                <div class="hc-gold-divider"></div>
              </div>

              <div class="hc-recipient-block">
                <div class="hc-presented-to">Trân trọng chứng nhận học viên</div>
                <h2 class="hc-diploma-student">${escHtml(hoTen)}</h2>
              </div>

              <div class="hc-course-box">
                <div class="hc-course-lead">${escHtml(lead)}</div>
                <div class="hc-course-name">${escHtml(cert.TenKhoaHoc || '')}</div>
                <div class="hc-course-details">
                  ${maLop ? `<span>Lớp: <strong>${escHtml(maLop)}</strong></span><span>•</span>` : ''}
                  <span>HLV phụ trách: <strong>${escHtml(tenHLV)}</strong></span>
                  <span>•</span>
                  <span>Chuyên cần: <strong>${soBuoi}/${chuan} buổi</strong></span>
                  <span class="hc-result-badge">${icon('star')} ${escHtml(badgeText)}</span>
                </div>
              </div>

              <div class="hc-diploma-footer">
                <div class="hc-sig-box">
                  <div class="hc-sig-date">&nbsp;</div>
                  <div class="hc-sig-role">Huấn luyện viên</div>
                  <div class="hc-sig-space"></div>
                  <div class="hc-sig-line"></div>
                  <div class="hc-sig-name">${escHtml(tenHLV)}</div>
                </div>

                <div class="hc-seal-box">
                  <svg class="hc-seal-svg" viewBox="0 0 100 112" fill="none" aria-hidden="true">
                    <polygon points="32,74 44,74 38,108 28,98 18,105" fill="#0b2545"/>
                    <polygon points="68,74 56,74 62,108 72,98 82,105" fill="#0369a1"/>
                    <circle cx="50" cy="44" r="36" fill="url(#${sealGradId})" stroke="#926314" stroke-width="2"/>
                    <circle cx="50" cy="44" r="29" fill="none" stroke="#fff7d6" stroke-width="1.5" stroke-dasharray="3 2"/>
                    <text x="50" y="38" text-anchor="middle" fill="#5c3a04" font-size="9.5" font-weight="800" font-family="Be Vietnam Pro, sans-serif">KÌNH NGƯ</text>
                    <text x="50" y="51" text-anchor="middle" fill="#0b2545" font-size="8.5" font-weight="700" font-family="Be Vietnam Pro, sans-serif">ĐẠT CHUẨN</text>
                    <polygon points="38,57 39.2,59.5 42,59.8 39.9,61.6 40.5,64.2 38,62.8 35.5,64.2 36.1,61.6 34,59.8 36.8,59.5" fill="#7c4d08"/>
                    <polygon points="50,57 51.2,59.5 54,59.8 51.9,61.6 52.5,64.2 50,62.8 47.5,64.2 48.1,61.6 46,59.8 48.8,59.5" fill="#7c4d08"/>
                    <polygon points="62,57 63.2,59.5 66,59.8 63.9,61.6 64.5,64.2 62,62.8 59.5,64.2 60.1,61.6 58,59.8 60.8,59.5" fill="#7c4d08"/>
                    <defs>
                      <linearGradient id="${sealGradId}" x1="14" y1="8" x2="86" y2="80" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stop-color="#f7df8b"/>
                        <stop offset="50%" stop-color="#d4a437"/>
                        <stop offset="100%" stop-color="#b47d19"/>
                      </linearGradient>
                    </defs>
                  </svg>
                  <div class="hc-serial-no">Số hiệu: ${escHtml(cert.MaChungNhan || '')}</div>
                </div>

                <div class="hc-sig-box">
                  <div class="hc-sig-date">${escHtml(formalDate)}</div>
                  <div class="hc-sig-role">Ban Quản lý Trung tâm</div>
                  <div class="hc-sig-space"></div>
                  <div class="hc-sig-line"></div>
                  <div class="hc-sig-name">Hoàng Phi Hùng</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeCertModal(); });
    backdrop.querySelector('#hcCertCloseBtn')?.addEventListener('click', closeCertModal);
    backdrop.querySelector('#hcCertPngBtn')?.addEventListener('click', () => downloadCertificatePng(cert));
    backdrop.querySelector('#hcCertPrintBtn')?.addEventListener('click', () => {
      document.body.classList.add('hc-printing');
      setTimeout(() => {
        global.print();
        setTimeout(() => document.body.classList.remove('hc-printing'), 400);
      }, 60);
    });
    certEscHandler = e => { if (e.key === 'Escape') closeCertModal(); };
    document.addEventListener('keydown', certEscHandler);
  }

  // ==================== 5. STUDENT PASSPORT (HOCVIEN.HTML) ====================
  const BADGE_CATALOG = [
    { ma: 'ChuyenCan', ten: 'Chuyên cần', iconName: 'clock', hint: 'Hoàn thành từ 5 buổi học trở lên hoặc duy trì điểm danh đều đặn' },
    { ma: 'BoiDocLap25m', ten: 'Bơi độc lập 25m', iconName: 'swim25', hint: 'Đạt mốc kỹ năng KN05: Bơi độc lập 25m không cần phao trợ lực' },
    { ma: 'ChinhPhuc5KyNang', ten: 'Chinh phục 5/5 kỹ năng', iconName: 'trophy', hint: 'Hoàn thành trọn bộ 5 mốc kỹ năng chuẩn trong Hộ chiếu Kình Ngư' },
    { ma: 'TotNghiepSom', ten: 'Tốt nghiệp sớm', iconName: 'medal', hint: 'Được chốt tốt nghiệp đạt chuẩn đầu ra sớm hơn số buổi chuẩn' }
  ];

  const hvState = {
    data: null,
    selectedPdk: '',
    selectedSkillCode: ''
  };

  function computeSwimmerLeftPct(kyNang) {
    if (!Array.isArray(kyNang) || !kyNang.length) return 0;
    let activeIdx = 0;
    for (let i = 0; i < kyNang.length; i++) {
      if (kyNang[i].TrangThai === 'DaDat') activeIdx = i;
      else if (kyNang[i].TrangThai === 'DangLuyen') { activeIdx = i; break; }
    }
    const maxIdx = Math.max(1, kyNang.length - 1);
    return Math.round((activeIdx / maxIdx) * 100);
  }

  function renderHocVienPassportUI() {
    const mount = document.getElementById('hvPassportContent');
    if (!mount || !hvState.data) return;

    const list = Array.isArray(hvState.data.hoChieu) ? hvState.data.hoChieu : [];
    if (!list.length) {
      mount.innerHTML = `
        <div style="text-align:center;padding:34px 20px;background:#f8fafc;border:1.5px dashed #cbd5e1;border-radius:16px;color:#64748b;">
          <div style="font-size:34px;color:#0284c7;margin-bottom:8px;">${icon('passport')}</div>
          <div style="font-size:16px;font-weight:800;color:#0f172a;margin-bottom:4px;">Chưa có Hộ chiếu Kình Ngư nào</div>
          <div style="font-size:13.5px;">Sau khi phiếu đăng ký khóa học của bạn được Quản lý duyệt, Hộ chiếu 5 mốc kỹ năng và Chứng nhận QR sẽ tự động xuất hiện tại đây.</div>
        </div>
      `;
      return;
    }

    const cur = list.find(x => x.MaPhieuDK === hvState.selectedPdk) || list[0];
    hvState.selectedPdk = cur.MaPhieuDK;
    const kyNang = Array.isArray(cur.kyNang) ? cur.kyNang : [];
    if (!hvState.selectedSkillCode || !kyNang.some(k => k.MaKyNang === hvState.selectedSkillCode)) {
      const firstActive = kyNang.find(k => k.TrangThai === 'DangLuyen') || kyNang.filter(k => k.TrangThai === 'DaDat').pop() || kyNang[0];
      hvState.selectedSkillCode = firstActive?.MaKyNang || '';
    }

    const selSkill = kyNang.find(k => k.MaKyNang === hvState.selectedSkillCode) || kyNang[0];
    const swimmerPct = computeSwimmerLeftPct(kyNang);
    const earnedSet = new Set((cur.huyHieu || []).map(b => b.ma));
    const notes = Array.isArray(cur.nhatKyKyNang) ? cur.nhatKyKyNang : [];
    const cn = cur.chungNhan;

    const selectorHtml = list.length > 1 ? `
      <div class="hc-selector-bar" role="tablist" aria-label="Chọn hộ chiếu học viên">
        ${list.map(item => `
          <button type="button" class="hc-sel-pill ${item.MaPhieuDK === cur.MaPhieuDK ? 'active' : ''}" data-hc-pdk="${escHtml(item.MaPhieuDK)}">
            ${icon('passport')}
            <span>${escHtml(item.HoTen)} • ${escHtml(item.TenKhoaHoc)} (#${escHtml(item.MaPhieuDK)})</span>
          </button>
        `).join('')}
      </div>
    ` : '';

    const certCardHtml = cn ? `
      <div class="hc-cert-banner">
        <div>
          <div style="display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;background:rgba(253,224,71,0.2);border:1px solid rgba(253,224,71,0.55);color:#fef08a;font-size:11px;font-weight:800;">
            ${icon('shield')} ${cn.TrangThai === 'HieuLuc' ? 'CHỨNG NHẬN TỐT NGHIỆP HỢP LỆ' : 'CHỨNG NHẬN ĐÃ THU HỒI'}
          </div>
          <h4 style="margin:7px 0 3px;font-size:18px;font-weight:800;">${escHtml(cn.MaChungNhan)} — Xếp loại: ${escHtml(cn.XepLoai)}</h4>
          <div style="font-size:12.5px;color:rgba(224,242,254,0.9);">
            Mã xác thực QR: <strong style="font-family:ui-monospace,Consolas,monospace;color:#fde047;">${escHtml(cn.MaXacThuc)}</strong> • Cấp ngày ${escHtml(formatDateVN(cn.NgayCap))}
          </div>
        </div>
        <div class="hc-cert-actions">
          <button type="button" class="hc-btn-gold" id="hvOpenCertModalBtn">${icon('printer')} Xem &amp; In Chứng nhận</button>
          <button type="button" class="hc-btn-outline-light" id="hvDownloadPngBtn">${icon('download')} Tải ảnh PNG</button>
          <a href="${escHtml(cn.duongDanXacThuc)}" target="_blank" rel="noopener noreferrer" class="hc-btn-outline-light">${icon('qr')} Trang xác thực QR</a>
          <button type="button" class="hc-btn-outline-light" id="hvCopyCertCodeBtn">${icon('copy')} Sao chép mã</button>
        </div>
      </div>
    ` : '';

    mount.innerHTML = `
      <div class="hc-root">
        ${selectorHtml}

        <div class="hc-hero-card">
          <div>
            <div style="font-size:11.5px;font-weight:800;color:#fde047;letter-spacing:0.06em;text-transform:uppercase;">
              ${icon('passport')} Hộ chiếu Kình Ngư • Phiếu #${escHtml(cur.MaPhieuDK)}
            </div>
            <h3 style="margin:4px 0 0;font-size:21px;font-weight:900;">${escHtml(cur.HoTen)} — ${escHtml(cur.TenKhoaHoc)}</h3>
            <div class="hc-hero-meta">
              <span>HLV: <strong>${escHtml(cur.TenHLV)}</strong></span>
              <span>•</span>
              <span>Lớp: <strong>${escHtml(cur.MaLop || 'Chưa xếp')}</strong></span>
              <span>•</span>
              <span>Trạng thái: <strong>${escHtml(cur.TrangThaiKhoaHoc)}</strong></span>
            </div>
          </div>
          <div class="hc-hero-stat">
            <div>
              <div style="font-size:11px;opacity:0.82;font-weight:700;">KỸ NĂNG ĐẠT</div>
              <div style="font-size:22px;font-weight:900;color:#fde047;">${Number(cur.soKyNangDat || 0)}/${Number(cur.tongKyNang || 5)}</div>
            </div>
            <div style="width:1px;height:32px;background:rgba(255,255,255,0.22);"></div>
            <div>
              <div style="font-size:11px;opacity:0.82;font-weight:700;">BUỔI HỌC</div>
              <div style="font-size:22px;font-weight:900;">${Number(cur.SoBuoiDaHoc || 0)}/${Number(cur.SoBuoiChuan || 15)}</div>
            </div>
          </div>
        </div>

        ${certCardHtml}

        <!-- ĐƯỜNG BƠI TIẾN ĐỘ 5 MỐC KỸ NĂNG -->
        <div class="hc-panel">
          <div class="hc-panel-title">
            <span style="display:inline-flex;align-items:center;gap:7px;">${icon('swimmer')} Đường bơi tiến độ 5 mốc kỹ năng</span>
            <span style="font-size:12px;color:#64748b;font-weight:600;">Bấm vào từng mốc để xem mô tả &amp; nhận xét của HLV</span>
          </div>

          <div class="hc-track-stage">
            <div class="hc-track-line-bg" aria-hidden="true">
              <div class="hc-track-line-fill" style="width:${swimmerPct}%;"></div>
              <div class="hc-swimmer-marker" style="left:${swimmerPct}%;">${icon('swimmer')}</div>
            </div>

            <div class="hc-stations-grid">
              ${kyNang.map(k => {
                const stCls = k.TrangThai === 'DaDat' ? 'st-dadat' : (k.TrangThai === 'DangLuyen' ? 'st-dangluyen' : 'st-chuadat');
                const stLabel = k.TrangThai === 'DaDat'
                  ? `Đạt • ${formatDateVN(k.NgayDat)}`
                  : (k.TrangThai === 'DangLuyen' ? 'Đang luyện tập' : 'Chưa đạt');
                const stColor = k.TrangThai === 'DaDat' ? '#047857' : (k.TrangThai === 'DangLuyen' ? '#b45309' : '#64748b');
                return `
                  <button type="button" class="hc-station ${stCls} ${k.MaKyNang === hvState.selectedSkillCode ? 'is-selected' : ''}" data-hc-skill="${escHtml(k.MaKyNang)}">
                    <div class="hc-station-node">
                      ${icon(k.IconKey || 'water')}
                      ${k.TrangThai === 'DaDat' ? `<span class="hc-station-check">${icon('check')}</span>` : ''}
                    </div>
                    <div>
                      <div class="hc-station-code">${escHtml(k.MaKyNang)}</div>
                      <div class="hc-station-name">${escHtml(k.TenKyNang)}</div>
                      <div class="hc-station-status" style="color:${stColor};">${escHtml(stLabel)}</div>
                    </div>
                  </button>
                `;
              }).join('')}
            </div>

            ${selSkill ? `
              <div class="hc-station-detail">
                <div style="font-weight:800;color:#0f172a;margin-bottom:3px;">
                  ${escHtml(selSkill.MaKyNang)} — ${escHtml(selSkill.TenKyNang)}
                </div>
                <div>${escHtml(selSkill.MoTa || '')}</div>
                ${selSkill.GhiChu ? `<div style="margin-top:5px;color:#0369a1;font-weight:600;">Nhận xét HLV: ${escHtml(selSkill.GhiChu)}</div>` : ''}
                ${selSkill.TenNguoiXacNhan ? `<div style="margin-top:3px;font-size:12px;color:#64748b;">Xác nhận bởi: <strong>${escHtml(selSkill.TenNguoiXacNhan)}</strong>${selSkill.NgayDat ? ' • ' + formatDateVN(selSkill.NgayDat) : ''}</div>` : ''}
              </div>
            ` : ''}
          </div>
        </div>

        <!-- KỆ HUY HIỆU THÀNH TÍCH -->
        <div class="hc-panel">
          <div class="hc-panel-title">
            <span style="display:inline-flex;align-items:center;gap:7px;">${icon('trophy')} Kệ Huy hiệu thành tích (${earnedSet.size}/${BADGE_CATALOG.length})</span>
          </div>
          <div class="hc-badges-grid">
            ${BADGE_CATALOG.map(b => {
              const earned = earnedSet.has(b.ma);
              const earnedObj = (cur.huyHieu || []).find(x => x.ma === b.ma);
              return `
                <div class="hc-medal-card ${earned ? 'is-earned' : 'is-locked'}">
                  <div class="hc-medal-disc">${icon(earned ? b.iconName : 'lock')}</div>
                  <div class="hc-medal-name">${escHtml(b.ten)}</div>
                  <div class="hc-medal-desc">${escHtml(earned ? (earnedObj?.moTa || b.hint) : 'Cách mở khóa: ' + b.hint)}</div>
                  <span class="hc-badge ${earned ? 'hc-badge-valid' : 'hc-badge-pending'}" style="${earned ? '' : 'background:#f1f5f9;color:#64748b;border-color:#cbd5e1;'}">
                    ${earned ? `${icon('check')} Đã đạt` : `${icon('lock')} Chưa mở khóa`}
                  </span>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- NHẬT KÝ NHẬN XÉT KỸ NĂNG CỦA HLV -->
        <div class="hc-panel">
          <div class="hc-panel-title">
            <span style="display:inline-flex;align-items:center;gap:7px;">${icon('clock')} Nhật ký nhận xét kỹ năng gần nhất của HLV</span>
          </div>
          ${notes.length ? `
            <div class="hc-timeline">
              ${notes.map(n => `
                <div class="hc-tl-item">
                  <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                    <strong style="color:#0369a1;">${escHtml(formatDateVN(n.NgayDiemDanh))} • HLV ${escHtml(n.TenHLV || 'Phụ trách')}</strong>
                    <span style="font-size:11.5px;color:#64748b;font-weight:700;">${escHtml(n.LoaiBuoi || 'ChinhKhoa')}</span>
                  </div>
                  <div style="color:#1e293b;">${escHtml(n.GhiChuKyNang)}</div>
                </div>
              `).join('')}
            </div>
          ` : '<div style="font-size:13px;color:#64748b;">Chưa có ghi chú kỹ năng theo buổi từ Huấn luyện viên. Các nhận xét khi điểm danh sẽ hiển thị tại đây.</div>'}
        </div>
      </div>
    `;

    mount.querySelectorAll('[data-hc-pdk]').forEach(btn => {
      btn.addEventListener('click', () => {
        hvState.selectedPdk = btn.getAttribute('data-hc-pdk');
        hvState.selectedSkillCode = '';
        renderHocVienPassportUI();
      });
    });

    mount.querySelectorAll('[data-hc-skill]').forEach(btn => {
      btn.addEventListener('click', () => {
        hvState.selectedSkillCode = btn.getAttribute('data-hc-skill');
        renderHocVienPassportUI();
      });
    });

    if (cn) {
      const certPayload = {
        MaChungNhan: cn.MaChungNhan,
        MaXacThuc: cn.MaXacThuc,
        HoTenHV: cur.HoTen,
        TenKhoaHoc: cur.TenKhoaHoc,
        LoaiLop: cur.LoaiLop,
        MaLop: cur.MaLop || '',
        TenHLV: cur.TenHLV,
        NgayCap: cn.NgayCap,
        XepLoai: cn.XepLoai,
        SoBuoiHoanThanh: cur.SoBuoiDaHoc,
        SoBuoiChuan: cur.SoBuoiChuan,
        TrangThai: cn.TrangThai,
        duongDanXacThuc: cn.duongDanXacThuc
      };
      mount.querySelector('#hvOpenCertModalBtn')?.addEventListener('click', () => openCertModal(certPayload));
      mount.querySelector('#hvDownloadPngBtn')?.addEventListener('click', () => downloadCertificatePng(certPayload));
      mount.querySelector('#hvCopyCertCodeBtn')?.addEventListener('click', function () {
        copyCode(cn.MaXacThuc, this);
      });
    }
  }

  async function openStudentCertByPhieu(maPhieuDK) {
    if (!maPhieuDK) return;
    try {
      let list = Array.isArray(hvState.data?.hoChieu) ? hvState.data.hoChieu : null;
      if (!list || !list.some(x => x.MaPhieuDK === maPhieuDK)) {
        const res = await fetch('/api/hocvien/ho-chieu', { credentials: 'same-origin' });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Không tải được dữ liệu chứng nhận.');
        hvState.data = data || { hoChieu: [] };
        list = Array.isArray(hvState.data.hoChieu) ? hvState.data.hoChieu : [];
      }
      const cur = list.find(x => x.MaPhieuDK === maPhieuDK);
      if (!cur || !cur.chungNhan) {
        showToast('Chứng nhận cho phiếu này đang chờ Trung tâm cấp số hiệu.', true);
        return;
      }
      const cn = cur.chungNhan;
      openCertModal({
        MaChungNhan: cn.MaChungNhan,
        MaXacThuc: cn.MaXacThuc,
        HoTenHV: cur.HoTen,
        TenKhoaHoc: cur.TenKhoaHoc,
        LoaiLop: cur.LoaiLop,
        MaLop: cur.MaLop || '',
        TenHLV: cur.TenHLV,
        NgayCap: cn.NgayCap,
        XepLoai: cn.XepLoai,
        SoBuoiHoanThanh: cur.SoBuoiDaHoc,
        SoBuoiChuan: cur.SoBuoiChuan,
        TrangThai: cn.TrangThai,
        duongDanXacThuc: cn.duongDanXacThuc
      });
    } catch (err) {
      showToast(err.message || 'Không mở được giấy chứng nhận.', true);
    }
  }

  async function loadHocVienPassport() {
    const mount = document.getElementById('hvPassportContent');
    if (mount) {
      mount.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;padding:20px;border-radius:14px;background:#f8fafc;border:1px solid #e2e8f0;color:#475569;font-size:13.5px;font-weight:600;">
          ${icon('clock')} <span>Đang tải Hộ chiếu Kình Ngư và 5 mốc kỹ năng...</span>
        </div>
      `;
    }
    try {
      const res = await fetch('/api/hocvien/ho-chieu', { credentials: 'same-origin' });
      let data = null;
      try { data = await res.json(); } catch (_) {}

      if (res.status === 401) {
        if (mount) {
          mount.innerHTML = `
            <div style="padding:18px 20px;border-radius:14px;background:#fff7ed;border:1.5px solid #fdba74;color:#9a3412;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
              <div>
                <div style="font-weight:800;font-size:14.5px;">${icon('alert')} Phiên đăng nhập đã hết hạn</div>
                <div style="font-size:13px;margin-top:3px;">${escHtml(data?.error || 'Vui lòng đăng nhập lại để xem Hộ chiếu Kình Ngư của bạn.')}</div>
              </div>
              <a href="login.html" style="padding:8px 15px;border-radius:10px;background:#ea580c;color:#fff;font-weight:800;font-size:13px;text-decoration:none;">Đăng nhập lại</a>
            </div>
          `;
        }
        return;
      }

      if (!res.ok) {
        throw new Error(data?.error || `Máy chủ trả về lỗi HTTP ${res.status}.`);
      }

      hvState.data = data || { hoChieu: [] };
      renderHocVienPassportUI();
    } catch (err) {
      if (mount) {
        mount.innerHTML = `
          <div style="padding:18px 20px;border-radius:14px;background:#fef2f2;border:1.5px solid #fecaca;color:#b91c1c;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
            <div>
              <div style="font-weight:800;font-size:14.5px;">${icon('alert')} Không tải được Hộ chiếu Kình Ngư</div>
              <div style="font-size:13px;margin-top:3px;">${escHtml(err.message || 'Lỗi kết nối máy chủ.')}</div>
            </div>
            <button type="button" onclick="window.KNHoChieu && window.KNHoChieu.loadHocVienPassport()" style="display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border:none;border-radius:10px;background:#dc2626;color:#fff;font-weight:800;font-size:13px;cursor:pointer;">
              ${icon('refresh')} Thử lại
            </button>
          </div>
        `;
      }
    }
  }

  // ==================== 6. COACH 1-TAP SKILL GRADING DRAWER (GIAOVIEN.HTML) ====================
  let gvEscHandler = null;

  function closeGiaoVienDrawer() {
    const el = document.getElementById('hcGvDrawerBackdrop');
    if (el) el.remove();
    if (gvEscHandler) {
      document.removeEventListener('keydown', gvEscHandler);
      gvEscHandler = null;
    }
  }

  async function openGiaoVienDrawer(maPhieuDK) {
    if (!maPhieuDK) return;
    closeGiaoVienDrawer();

    const backdrop = document.createElement('div');
    backdrop.id = 'hcGvDrawerBackdrop';
    backdrop.className = 'hc-drawer-backdrop';
    backdrop.innerHTML = `
      <aside class="hc-drawer" role="dialog" aria-modal="true" aria-label="Chấm kỹ năng Hộ chiếu Kình Ngư">
        <div class="hc-drawer-head">
          <div>
            <div style="font-size:11.5px;font-weight:800;color:#fde047;letter-spacing:0.05em;text-transform:uppercase;">Hộ chiếu Kình Ngư • Chấm kỹ năng</div>
            <h3 style="margin:4px 0 0;font-size:17px;font-weight:800;">Phiếu #${escHtml(maPhieuDK)}</h3>
          </div>
          <button type="button" id="hcGvCloseBtn" style="width:34px;height:34px;border-radius:10px;border:1px solid rgba(255,255,255,0.34);background:rgba(255,255,255,0.14);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;">${icon('close')}</button>
        </div>
        <div class="hc-drawer-body" id="hcGvDrawerBody">
          <div style="color:#64748b;font-size:13.5px;">Đang tải 5 mốc kỹ năng của học viên...</div>
        </div>
      </aside>
    `;
    document.body.appendChild(backdrop);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeGiaoVienDrawer(); });
    backdrop.querySelector('#hcGvCloseBtn')?.addEventListener('click', closeGiaoVienDrawer);
    gvEscHandler = e => { if (e.key === 'Escape') closeGiaoVienDrawer(); };
    document.addEventListener('keydown', gvEscHandler);

    try {
      const res = await fetch(`/api/giaovien/ho-chieu/${encodeURIComponent(maPhieuDK)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không tải được hộ chiếu kỹ năng.');

      const p = data.phieu || {};
      const skills = (data.kyNang || []).map(k => ({
        maKyNang: k.MaKyNang,
        tenKyNang: k.TenKyNang,
        iconKey: k.IconKey,
        trangThai: k.TrangThai || 'ChuaDat',
        ghiChu: k.GhiChu || ''
      }));

      const drawer = backdrop.querySelector('.hc-drawer');
      const renderRows = () => {
        const body = document.getElementById('hcGvDrawerBody');
        if (!body) return;
        const datCnt = skills.filter(s => s.trangThai === 'DaDat').length;
        body.innerHTML = `
          <div style="padding:12px 14px;border-radius:12px;background:#f0f9ff;border:1px solid #bae6fd;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <div>
              <div style="font-size:15.5px;font-weight:800;color:#0f172a;">${escHtml(p.HoTen)} (${escHtml(p.MaHV)})</div>
              <div style="font-size:12.5px;color:#475569;">${escHtml(p.TenKhoaHoc)} • Lớp ${escHtml(p.MaLop || '—')} • ${Number(p.SoBuoiDaHoc || 0)}/${Number(p.SoBuoiChuan || 15)} buổi</div>
            </div>
            <span class="hc-badge hc-badge-valid">${datCnt}/${skills.length} mốc đạt</span>
          </div>

          ${skills.map((s, idx) => `
            <div class="hc-skill-grade-row">
              <div style="display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:800;color:#0f172a;">
                <span style="color:#0284c7;font-size:16px;">${icon(s.iconKey || 'water')}</span>
                <span>${escHtml(s.maKyNang)} — ${escHtml(s.tenKyNang)}</span>
              </div>
              <div class="hc-seg-group">
                <button type="button" class="hc-seg-btn ${s.trangThai === 'ChuaDat' ? 'active-chuadat' : ''}" data-g-idx="${idx}" data-g-st="ChuaDat">Chưa đạt</button>
                <button type="button" class="hc-seg-btn ${s.trangThai === 'DangLuyen' ? 'active-dangluyen' : ''}" data-g-idx="${idx}" data-g-st="DangLuyen">Đang luyện</button>
                <button type="button" class="hc-seg-btn ${s.trangThai === 'DaDat' ? 'active-dadat' : ''}" data-g-idx="${idx}" data-g-st="DaDat">${icon('check')} Đã đạt</button>
              </div>
              <input type="text" maxlength="300" data-g-note="${idx}" value="${escHtml(s.ghiChu)}" placeholder="Ghi chú ngắn cho mốc ${escHtml(s.maKyNang)} (tùy chọn)..." style="width:100%;padding:7px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12.5px;box-sizing:border-box;" />
            </div>
          `).join('')}
        `;

        body.querySelectorAll('[data-g-st]').forEach(btn => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-g-idx'));
            skills[idx].trangThai = btn.getAttribute('data-g-st');
            renderRows();
          });
        });
        body.querySelectorAll('[data-g-note]').forEach(inp => {
          inp.addEventListener('input', () => {
            const idx = Number(inp.getAttribute('data-g-note'));
            skills[idx].ghiChu = inp.value;
          });
        });
      };

      const oldFoot = drawer.querySelector('.hc-drawer-foot');
      if (oldFoot) oldFoot.remove();
      const foot = document.createElement('div');
      foot.className = 'hc-drawer-foot';
      foot.innerHTML = `
        <button type="button" id="hcGvMarkAllBtn" style="padding:8px 12px;border:1px solid #10b981;background:#ecfdf5;color:#065f46;border-radius:9px;font-size:12.5px;font-weight:800;cursor:pointer;">
          ${icon('check')} Đánh dấu đạt 5/5
        </button>
        <div style="display:flex;gap:8px;">
          <button type="button" id="hcGvCancelBtn" style="padding:8px 14px;border:1px solid #cbd5e1;background:#fff;border-radius:9px;font-size:13px;font-weight:700;cursor:pointer;">Đóng</button>
          <button type="button" id="hcGvSaveBtn" style="padding:8px 16px;border:none;background:#0284c7;color:#fff;border-radius:9px;font-size:13px;font-weight:800;cursor:pointer;">Lưu đánh giá kỹ năng</button>
        </div>
      `;
      drawer.appendChild(foot);

      renderRows();

      foot.querySelector('#hcGvCancelBtn')?.addEventListener('click', closeGiaoVienDrawer);
      foot.querySelector('#hcGvMarkAllBtn')?.addEventListener('click', () => {
        skills.forEach(s => { s.trangThai = 'DaDat'; });
        renderRows();
      });
      foot.querySelector('#hcGvSaveBtn')?.addEventListener('click', async function () {
        this.disabled = true;
        try {
          const putRes = await fetch(`/api/giaovien/ho-chieu/${encodeURIComponent(maPhieuDK)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kyNang: skills.map(s => ({ maKyNang: s.maKyNang, trangThai: s.trangThai, ghiChu: s.ghiChu })) })
          });
          const putData = await putRes.json();
          if (!putRes.ok) throw new Error(putData.error || 'Không lưu được đánh giá kỹ năng.');
          showToast(putData.message || 'Đã lưu đánh giá 5 mốc kỹ năng!', false);
          closeGiaoVienDrawer();
          if (gvMatrixState.selectedLop && gvMatrixState.data?.hocVien?.some(x => x.MaPhieuDK === maPhieuDK)) {
            loadGiaoVienClassProgress(gvMatrixState.selectedLop, true);
          }
        } catch (err) {
          showToast(err.message, true);
          this.disabled = false;
        }
      });
    } catch (err) {
      const body = document.getElementById('hcGvDrawerBody');
      if (body) body.innerHTML = `<div style="padding:14px;border-radius:12px;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;">${escHtml(err.message)}</div>`;
    }
  }

  // ==================== 6B. COACH CLASS PROGRESS MATRIX (GIAOVIEN.HTML) ====================
  const SHORT_SKILL_LABELS = {
    KN01: 'Làm quen',
    KN02: 'Thở nhịp',
    KN03: 'Đứng nước',
    KN04: 'Đạp chân',
    KN05: 'Bơi 25m'
  };

  const gvMatrixState = {
    lopList: [],
    selectedLop: '',
    filter: 'ALL',
    keyword: '',
    data: null,
    controlsWired: false
  };

  let mxPopOutsideHandler = null;
  let mxPopEscHandler = null;

  function closeSkillQuickPopover() {
    const pop = document.getElementById('hcMxSkillPopover');
    if (pop) pop.remove();
    if (mxPopOutsideHandler) {
      document.removeEventListener('click', mxPopOutsideHandler, true);
      mxPopOutsideHandler = null;
    }
    if (mxPopEscHandler) {
      document.removeEventListener('keydown', mxPopEscHandler);
      mxPopEscHandler = null;
    }
  }

  function recomputeMatrixStats() {
    if (!gvMatrixState.data) return;
    const d = gvMatrixState.data;
    const tongKN = (d.kyNangChuan || []).length || 5;
    (d.hocVien || []).forEach(hv => {
      const dat = (hv.kyNang || []).filter(k => k.TrangThai === 'DaDat').length;
      hv.soKyNangDat = dat;
      hv.phanTramKyNang = Math.round((dat / tongKN) * 100);
      const isGrad = hv.TrangThaiPhieu === 'DaTotNghiep';
      hv.canKemThem = !isGrad && (
        (Number(hv.SoBuoiDaHoc || 0) >= 8 && dat < 3) ||
        (Number(hv.SoBuoiDaHoc || 0) >= 12 && dat < 5)
      );
    });
    const siSo = (d.hocVien || []).length;
    d.thongKeLop = {
      siSo,
      trungBinhKyNangPct: siSo
        ? Math.round(d.hocVien.reduce((acc, x) => acc + Number(x.phanTramKyNang || 0), 0) / siSo)
        : 0,
      soDatFull5: d.hocVien.filter(x => x.soKyNangDat >= tongKN).length,
      soCanKemThem: d.hocVien.filter(x => x.canKemThem).length
    };
  }

  function openSkillQuickPopover(btnEl, maPhieuDK, maKyNang) {
    closeSkillQuickPopover();
    const d = gvMatrixState.data;
    if (!d) return;
    const hv = (d.hocVien || []).find(x => x.MaPhieuDK === maPhieuDK);
    if (!hv) return;
    const kn = (hv.kyNang || []).find(k => k.MaKyNang === maKyNang);
    if (!kn) return;

    let draftStatus = kn.TrangThai || 'ChuaDat';
    let draftNote = kn.GhiChu || '';

    const pop = document.createElement('div');
    pop.id = 'hcMxSkillPopover';
    pop.className = 'hc-mx-popover';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', `Cập nhật nhanh kỹ năng ${maKyNang}`);

    const renderPop = () => {
      pop.innerHTML = `
        <div class="hc-mx-pop-head">
          <div>
            <div style="font-size:11px;font-weight:800;color:#0284c7;text-transform:uppercase;letter-spacing:0.04em;">${escHtml(kn.MaKyNang)} • ${escHtml(hv.HoTen)}</div>
            <div style="font-size:13.5px;font-weight:800;color:#0f172a;margin-top:2px;">${escHtml(kn.TenKyNang)}</div>
          </div>
          <button type="button" class="hc-mx-pop-close" id="hcMxPopClose" aria-label="Đóng">${icon('close')}</button>
        </div>

        <div class="hc-seg-group" style="margin-bottom:10px;">
          <button type="button" class="hc-seg-btn ${draftStatus === 'ChuaDat' ? 'active-chuadat' : ''}" data-pop-st="ChuaDat">Chưa học</button>
          <button type="button" class="hc-seg-btn ${draftStatus === 'DangLuyen' ? 'active-dangluyen' : ''}" data-pop-st="DangLuyen">Đang luyện</button>
          <button type="button" class="hc-seg-btn ${draftStatus === 'DaDat' ? 'active-dadat' : ''}" data-pop-st="DaDat">${icon('check')} Đạt</button>
        </div>

        <input type="text" id="hcMxPopNote" maxlength="300" value="${escHtml(draftNote)}"
               placeholder="Ghi chú ngắn cho mốc này (tùy chọn)..."
               style="width:100%;padding:8px 10px;border:1.5px solid #cbd5e1;border-radius:9px;font-family:inherit;font-size:12.5px;box-sizing:border-box;margin-bottom:10px;" />

        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" id="hcMxPopCancel" style="padding:7px 12px;border:1px solid #cbd5e1;background:#fff;border-radius:8px;font-size:12.5px;font-weight:700;cursor:pointer;">Đóng</button>
          <button type="button" id="hcMxPopSave" style="padding:7px 14px;border:none;background:#0284c7;color:#fff;border-radius:8px;font-size:12.5px;font-weight:800;cursor:pointer;">Lưu mốc</button>
        </div>
      `;

      pop.querySelector('#hcMxPopClose')?.addEventListener('click', closeSkillQuickPopover);
      pop.querySelector('#hcMxPopCancel')?.addEventListener('click', closeSkillQuickPopover);
      pop.querySelectorAll('[data-pop-st]').forEach(b => {
        b.addEventListener('click', () => {
          draftStatus = b.getAttribute('data-pop-st');
          draftNote = pop.querySelector('#hcMxPopNote')?.value ?? draftNote;
          renderPop();
        });
      });
      pop.querySelector('#hcMxPopNote')?.addEventListener('input', e => {
        draftNote = e.target.value;
      });
      pop.querySelector('#hcMxPopSave')?.addEventListener('click', async function () {
        this.disabled = true;
        this.textContent = 'Đang lưu...';
        try {
          const noteVal = (pop.querySelector('#hcMxPopNote')?.value || '').trim();
          const res = await fetch(`/api/giaovien/ho-chieu/${encodeURIComponent(maPhieuDK)}`, {
            method: 'PUT',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              maKyNang,
              trangThai: draftStatus,
              ghiChu: noteVal
            })
          });
          const resp = await res.json();
          if (!res.ok) throw new Error(resp.error || 'Không lưu được trạng thái kỹ năng.');

          kn.TrangThai = draftStatus;
          kn.GhiChu = noteVal;
          kn.NgayCapNhat = draftStatus === 'DaDat' ? new Date().toISOString().slice(0, 10) : null;
          recomputeMatrixStats();
          closeSkillQuickPopover();
          renderGiaoVienClassProgress();
          showToast(`Đã cập nhật ${kn.MaKyNang} cho ${hv.HoTen}`, false);
        } catch (err) {
          showToast(err.message || 'Lỗi lưu kỹ năng.', true);
          this.disabled = false;
          this.textContent = 'Lưu mốc';
        }
      });
    };

    document.body.appendChild(pop);
    renderPop();

    // Position neatly next to clicked button within viewport bounds
    const rect = btnEl.getBoundingClientRect();
    const popW = Math.min(310, global.innerWidth - 24);
    const popH = pop.offsetHeight || 195;
    let left = rect.left + rect.width / 2 - popW / 2;
    left = Math.max(12, Math.min(global.innerWidth - popW - 12, left));
    let top = rect.bottom + 8;
    if (top + popH > global.innerHeight - 12) {
      top = Math.max(12, rect.top - popH - 8);
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;

    setTimeout(() => {
      mxPopOutsideHandler = e => {
        if (!pop.contains(e.target) && !btnEl.contains(e.target)) closeSkillQuickPopover();
      };
      mxPopEscHandler = e => { if (e.key === 'Escape') closeSkillQuickPopover(); };
      document.addEventListener('click', mxPopOutsideHandler, true);
      document.addEventListener('keydown', mxPopEscHandler);
    }, 0);
  }

  function renderGiaoVienClassProgress() {
    const mount = document.getElementById('gvTdTableMount');
    const bar = document.getElementById('gvTdClassBar');
    if (!mount) return;
    const d = gvMatrixState.data;
    if (!d) return;

    const lop = d.lop || {};
    const stats = d.thongKeLop || {};
    const skills = Array.isArray(d.kyNangChuan) ? d.kyNangChuan : [];
    const tongKN = skills.length || 5;
    const allStudents = Array.isArray(d.hocVien) ? d.hocVien : [];

    // Update Class Info Banner
    if (bar) {
      bar.style.display = 'flex';
      bar.innerHTML = `
        <div>
          <div style="font-size:11px;font-weight:800;color:#fde047;letter-spacing:0.06em;text-transform:uppercase;">
            Lớp ${escHtml(lop.MaLop)} • ${escHtml(lop.LoaiLop || 'Tiêu chuẩn')}
          </div>
          <div style="font-size:17px;font-weight:900;margin-top:2px;">${escHtml(lop.TenKhoaHoc || '')}</div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:12.5px;color:#e0f2fe;font-weight:600;">
          <span>Lịch học: <strong style="color:#fff;">${escHtml(lop.LichHoc || 'Linh hoạt')}</strong></span>
          <span>•</span>
          <span>Ca: <strong style="color:#fff;">${escHtml(lop.CaHoc || '—')}</strong></span>
          <span>•</span>
          <span>Định biên: <strong style="color:#fde047;">${Number(lop.SiSoHienTai || 0)}/${Number(lop.SiSoToiDa || 0)} HV</strong></span>
        </div>
      `;
    }

    // Update 4 KPI Cards
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    setTxt('gvTdKpiSiSo', Number(stats.siSo || 0));
    setTxt('gvTdKpiAvgPct', `${Number(stats.trungBinhKyNangPct || 0)}%`);
    setTxt('gvTdKpiFull5', Number(stats.soDatFull5 || 0));
    setTxt('gvTdKpiNeedHelp', Number(stats.soCanKemThem || 0));

    // Update Filter Pill Counters
    setTxt('gvTdCntAll', allStudents.length);
    setTxt('gvTdCntWarn', allStudents.filter(x => x.canKemThem).length);
    setTxt('gvTdCntFull', allStudents.filter(x => x.soKyNangDat >= tongKN).length);

    document.querySelectorAll('[data-gv-td-filter]').forEach(btn => {
      const f = btn.getAttribute('data-gv-td-filter');
      btn.classList.toggle('active', f === gvMatrixState.filter);
    });

    // Apply Search + Filter
    const kw = (gvMatrixState.keyword || '').trim().toLowerCase();
    const filtered = allStudents.filter(hv => {
      if (gvMatrixState.filter === 'WARN' && !hv.canKemThem) return false;
      if (gvMatrixState.filter === 'FULL' && hv.soKyNangDat < tongKN) return false;
      if (kw) {
        const hay = `${hv.HoTen || ''} ${hv.MaHV || ''} ${hv.MaPhieuDK || ''}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    if (!allStudents.length) {
      mount.innerHTML = `
        <div style="text-align:center;padding:34px 18px;color:#64748b;font-size:13.5px;">
          Lớp <strong>${escHtml(lop.MaLop)}</strong> hiện chưa có học viên đã duyệt để theo dõi tiến độ.
        </div>
      `;
      return;
    }

    if (!filtered.length) {
      mount.innerHTML = `
        <div style="text-align:center;padding:30px 18px;color:#64748b;font-size:13.5px;">
          Không có học viên nào khớp từ khóa tìm kiếm hoặc bộ lọc hiện tại.
        </div>
      `;
      return;
    }

    const headCols = skills.map(k => {
      const shortName = SHORT_SKILL_LABELS[k.MaKyNang] || k.TenKyNang;
      const tip = `${k.MaKyNang}: ${k.TenKyNang}${k.MoTa ? ' — ' + k.MoTa : ''}`;
      return `<th title="${escHtml(tip)}"><div>${escHtml(k.MaKyNang)}</div><div style="font-size:11px;font-weight:700;color:#475569;margin-top:2px;">${escHtml(shortName)}</div></th>`;
    }).join('');

    const rowsHtml = filtered.map(hv => {
      const buoiDa = Number(hv.SoBuoiDaHoc || 0);
      const buoiTong = Math.max(1, Number(hv.TongSoBuoi || 15));
      const buoiPct = Math.min(100, Math.round((buoiDa / buoiTong) * 100));
      const datCnt = Number(hv.soKyNangDat || 0);
      const knPct = Number(hv.phanTramKyNang || 0);
      const isGrad = hv.TrangThaiPhieu === 'DaTotNghiep';
      const isFull = datCnt >= tongKN;

      let statusBadge = `<span class="hc-badge" style="background:#e0f2fe;color:#0369a1;border:1px solid #bae6fd;">Đúng tiến độ</span>`;
      let barCls = '';
      if (isFull || isGrad) {
        statusBadge = `<span class="hc-badge hc-badge-valid">${icon('check')} Đủ chuẩn</span>`;
        barCls = 'is-ok';
      } else if (hv.canKemThem) {
        statusBadge = `<span class="hc-badge hc-badge-pending">${icon('alert')} Cần kèm thêm</span>`;
        barCls = 'is-warn';
      }

      const certTag = hv.DaCapChungNhan
        ? `<span class="hc-badge hc-badge-valid" style="font-size:10.5px;padding:2px 7px;" title="Đã cấp chứng nhận ${escHtml(hv.MaChungNhan || '')}">${icon('award')} Đã cấp CN</span>`
        : (isGrad ? `<span class="hc-badge hc-badge-valid" style="font-size:10.5px;padding:2px 7px;">Đã tốt nghiệp</span>` : '');

      const subStatus = hv.TrangThaiPhieu === 'HocBoSung'
        ? `<span class="hc-badge" style="background:#ede9fe;color:#6d28d9;border:1px solid #c4b5fd;font-size:10.5px;padding:2px 7px;">Bổ sung 16+</span>`
        : '';

      const skillCells = (hv.kyNang || []).map(k => {
        const st = k.TrangThai || 'ChuaDat';
        const stCls = st === 'DaDat' ? 'st-dadat' : (st === 'DangLuyen' ? 'st-dangluyen' : 'st-chuadat');
        const stIco = st === 'DaDat' ? 'check' : (st === 'DangLuyen' ? 'clock' : 'minus');
        const stLabel = st === 'DaDat' ? 'Đạt' : (st === 'DangLuyen' ? 'Đang luyện' : 'Chưa học');
        const tipParts = [`${k.MaKyNang} — ${k.TenKyNang}: ${stLabel}`];
        if (k.NgayCapNhat) tipParts.push(`Đạt ngày ${formatDateVN(k.NgayCapNhat)}`);
        if (k.GhiChu) tipParts.push(`Ghi chú: ${k.GhiChu}`);
        return `
          <td style="text-align:center;">
            <button type="button" class="hc-mx-cell-btn ${stCls}"
                    data-mx-pdk="${escHtml(hv.MaPhieuDK)}" data-mx-kn="${escHtml(k.MaKyNang)}"
                    title="${escHtml(tipParts.join(' • '))}">
              ${icon(stIco)}
              <span>${stLabel}</span>
              ${k.GhiChu ? '<span class="hc-mx-note-dot" aria-hidden="true"></span>' : ''}
            </button>
          </td>
        `;
      }).join('');

      const transferTag = Number(hv.SoLanChuyenLop || 0) > 0
        ? `<span style="display:inline-flex;align-items:center;gap:3px;padding:2px 7px;border-radius:999px;background:#fef3c7;color:#b45309;border:1px solid #fde68a;font-size:10.5px;font-weight:800;">Đã chuyển lớp</span>`
        : '';

      return `
        <tr class="${hv.canKemThem ? 'is-needs-help' : ''}">
          <td class="hc-mx-col-student">
            <div style="font-weight:800;color:#0f172a;font-size:13.5px;line-height:1.3;">${escHtml(hv.HoTen)}</div>
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:4px;">
              <span style="font-size:11.5px;font-weight:700;color:#64748b;">${escHtml(hv.MaHV)}</span>
              ${transferTag}
              ${certTag}
              ${subStatus}
            </div>
          </td>
          <td style="min-width:118px;">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:800;color:#0f2942;">
              <span>${buoiDa}/${buoiTong} buổi</span>
              <span style="color:#64748b;font-weight:700;">${buoiPct}%</span>
            </div>
            <div class="hc-mx-bar-bg">
              <div class="hc-mx-bar-fill ${buoiPct >= 100 ? 'is-ok' : ''}" style="width:${buoiPct}%;"></div>
            </div>
          </td>
          ${skillCells}
          <td style="min-width:196px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:5px;flex-wrap:wrap;">
              <strong style="font-size:12.5px;color:#0f172a;">${datCnt}/${tongKN} mốc</strong>
              <div style="display:inline-flex;gap:4px;">
                <button type="button" class="hc-mx-passport-btn" style="background:#f0fdf4;color:#15803d;border-color:#86efac;" data-mx-diary="${escHtml(hv.MaHV)}" data-mx-name="${escHtml(hv.HoTen)}" title="Xem Sổ liên lạc & lịch sử chuyển lớp">
                  Sổ theo dõi
                </button>
                <button type="button" class="hc-mx-passport-btn" data-mx-drawer="${escHtml(hv.MaPhieuDK)}" title="Mở Hộ chiếu kỹ năng chi tiết">
                  ${icon('passport')} Hộ chiếu
                </button>
              </div>
            </div>
            <div class="hc-mx-bar-bg" style="margin-bottom:6px;">
              <div class="hc-mx-bar-fill ${barCls}" style="width:${knPct}%;"></div>
            </div>
            <div>${statusBadge}</div>
          </td>
        </tr>
      `;
    }).join('');

    mount.innerHTML = `
      <div class="hc-mx-table-wrap">
        <table class="hc-mx-table">
          <thead>
            <tr>
              <th class="hc-mx-col-student">Học viên</th>
              <th>Tiến độ buổi học</th>
              ${headCols}
              <th>Tổng tiến độ</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;

    mount.querySelectorAll('[data-mx-pdk][data-mx-kn]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        openSkillQuickPopover(btn, btn.getAttribute('data-mx-pdk'), btn.getAttribute('data-mx-kn'));
      });
    });

    mount.querySelectorAll('[data-mx-drawer]').forEach(btn => {
      btn.addEventListener('click', () => {
        openGiaoVienDrawer(btn.getAttribute('data-mx-drawer'));
      });
    });

    mount.querySelectorAll('[data-mx-diary]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (window.KNSoLienLac && typeof window.KNSoLienLac.openDiaryModal === 'function') {
          window.KNSoLienLac.openDiaryModal(btn.getAttribute('data-mx-diary'), {
            hoTen: btn.getAttribute('data-mx-name') || ''
          });
        }
      });
    });
  }

  async function loadGiaoVienClassProgress(maLop, silent) {
    const targetLop = String(maLop || gvMatrixState.selectedLop || '').trim();
    const mount = document.getElementById('gvTdTableMount');
    const bar = document.getElementById('gvTdClassBar');
    closeSkillQuickPopover();

    if (!targetLop) {
      if (bar) bar.style.display = 'none';
      if (mount) {
        mount.innerHTML = '<div style="text-align:center;padding:30px;color:#64748b;font-size:13.5px;">Bạn chưa được phân công lớp học nào.</div>';
      }
      return;
    }

    gvMatrixState.selectedLop = targetLop;
    const sel = document.getElementById('gvTdMaLop');
    if (sel && sel.value !== targetLop) sel.value = targetLop;

    if (!silent && mount) {
      mount.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;gap:8px;padding:32px;color:#475569;font-size:13.5px;font-weight:600;">${icon('clock')} Đang tải bảng tiến độ lớp ${escHtml(targetLop)}...</div>`;
    }

    try {
      const res = await fetch(`/api/giaovien/lop/${encodeURIComponent(targetLop)}/tien-do`, { credentials: 'same-origin' });
      let data = null;
      try { data = await res.json(); } catch (_) {}
      if (!res.ok) {
        throw new Error(data?.error || `Không tải được bảng tiến độ (HTTP ${res.status}).`);
      }
      gvMatrixState.data = data;
      renderGiaoVienClassProgress();
    } catch (err) {
      if (mount) {
        mount.innerHTML = `
          <div style="margin:16px;padding:16px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
            <div><strong>${icon('alert')} Lỗi tải bảng tiến độ:</strong> ${escHtml(err.message)}</div>
            <button type="button" onclick="window.KNHoChieu && window.KNHoChieu.loadGiaoVienClassProgress()" style="padding:7px 13px;border:none;border-radius:8px;background:#dc2626;color:#fff;font-weight:700;cursor:pointer;">Thử lại</button>
          </div>
        `;
      }
    }
  }

  function printGiaoVienProgressMatrix() {
    closeSkillQuickPopover();
    document.body.classList.add('hc-printing-matrix');
    setTimeout(() => {
      global.print();
      setTimeout(() => document.body.classList.remove('hc-printing-matrix'), 400);
    }, 60);
  }

  function initGiaoVienProgressTab(lopList) {
    if (Array.isArray(lopList)) gvMatrixState.lopList = lopList;

    const sel = document.getElementById('gvTdMaLop');
    if (sel) {
      const curVal = sel.value || gvMatrixState.selectedLop;
      sel.innerHTML = gvMatrixState.lopList.length
        ? gvMatrixState.lopList.map(l => `<option value="${escHtml(l.MaLop)}">${escHtml(l.MaLop)} • ${escHtml(l.TenKhoaHoc)} (${escHtml(l.NhomNgayHoc || 'Linh hoạt')})</option>`).join('')
        : '<option value="">-- Chưa có lớp phụ trách --</option>';

      if (curVal && gvMatrixState.lopList.some(l => l.MaLop === curVal)) {
        sel.value = curVal;
        gvMatrixState.selectedLop = curVal;
      } else if (gvMatrixState.lopList.length) {
        gvMatrixState.selectedLop = gvMatrixState.lopList[0].MaLop;
        sel.value = gvMatrixState.selectedLop;
      } else {
        gvMatrixState.selectedLop = '';
      }
    }

    if (!gvMatrixState.controlsWired) {
      gvMatrixState.controlsWired = true;
      sel?.addEventListener('change', () => {
        gvMatrixState.selectedLop = sel.value;
        loadGiaoVienClassProgress(sel.value);
      });
      document.getElementById('gvTdSearch')?.addEventListener('input', e => {
        gvMatrixState.keyword = e.target.value || '';
        renderGiaoVienClassProgress();
      });
      document.querySelectorAll('[data-gv-td-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
          gvMatrixState.filter = btn.getAttribute('data-gv-td-filter') || 'ALL';
          renderGiaoVienClassProgress();
        });
      });
      document.getElementById('gvTdRefreshBtn')?.addEventListener('click', () => {
        loadGiaoVienClassProgress(gvMatrixState.selectedLop);
      });
      document.getElementById('gvTdPrintBtn')?.addEventListener('click', printGiaoVienProgressMatrix);
    }

    loadGiaoVienClassProgress(gvMatrixState.selectedLop);
  }

  // ==================== 7. MANAGER CERTIFICATES TAB (QUANLY.HTML) ====================
  const qlCertState = {
    kpi: {},
    daCap: [],
    chuaCap: []
  };

  function renderQuanLyChungNhanTable() {
    const tbody = document.getElementById('qlCnTbody');
    if (!tbody) return;
    const kw = (document.getElementById('qlCnSearch')?.value || '').trim().toLowerCase();
    const stFilter = document.getElementById('qlCnStatusFilter')?.value || 'ALL';

    const rows = [];
    if (stFilter === 'ALL' || stFilter === 'HieuLuc' || stFilter === 'ThuHoi') {
      qlCertState.daCap.forEach(c => {
        if (stFilter !== 'ALL' && c.TrangThai !== stFilter) return;
        rows.push({ kind: 'issued', ...c });
      });
    }
    if (stFilter === 'ALL' || stFilter === 'ChuaCap') {
      qlCertState.chuaCap.forEach(p => {
        rows.push({ kind: 'pending', ...p });
      });
    }

    const filtered = kw
      ? rows.filter(r => `${r.TenHocVien || ''} ${r.MaChungNhan || ''} ${r.MaXacThuc || ''} ${r.MaPhieuDK || ''} ${r.TenKhoaHoc || ''}`.toLowerCase().includes(kw))
      : rows;

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:24px;">Không tìm thấy chứng nhận hoặc phiếu tốt nghiệp nào khớp bộ lọc.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(r => {
      if (r.kind === 'pending') {
        return `
          <tr style="border-bottom:1px solid #f1f5f9;background:#fffbeb;">
            <td style="padding:11px;"><span style="color:#b45309;font-weight:800;">Chưa cấp</span><div style="font-size:11.5px;color:#64748b;">Phiếu #${escHtml(r.MaPhieuDK)}</div></td>
            <td style="padding:11px;"><strong>${escHtml(r.TenHocVien)}</strong><div style="font-size:12px;color:#64748b;">${escHtml(r.MaHV)}</div></td>
            <td style="padding:11px;">${escHtml(r.TenKhoaHoc)}<div style="font-size:12px;color:#64748b;">${Number(r.SoBuoiDaHoc || 0)}/${Number(r.SoBuoiChuan || 15)} buổi</div></td>
            <td style="padding:11px;">—</td>
            <td style="padding:11px;">${escHtml(formatDateVN(r.NgayTotNghiep))}</td>
            <td style="padding:11px;"><span class="hc-badge hc-badge-pending">${icon('clock')} Chờ cấp</span></td>
            <td style="padding:11px;">
              <button type="button" data-cn-issue="${escHtml(r.MaPhieuDK)}" style="padding:7px 12px;border:none;border-radius:9px;background:#16a34a;color:#fff;font-size:12.5px;font-weight:700;cursor:pointer;">
                ${icon('award')} Cấp chứng nhận
              </button>
            </td>
          </tr>
        `;
      }

      const isValid = r.TrangThai === 'HieuLuc';
      return `
        <tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:11px;">
            <div style="font-weight:800;color:#0f172a;">${escHtml(r.MaChungNhan)}</div>
            <div style="font-size:11.5px;color:#64748b;">Phiếu #${escHtml(r.MaPhieuDK)}</div>
          </td>
          <td style="padding:11px;">
            <div style="font-weight:700;color:#0f172a;">${escHtml(r.TenHocVien)}</div>
            <div style="font-size:12px;color:#64748b;">${escHtml(r.MaHV)} • ${escHtml(r.SoDienThoai || '—')}</div>
          </td>
          <td style="padding:11px;">
            <div style="font-weight:700;color:#0369a1;">${escHtml(r.TenKhoaHoc)}</div>
            <div style="font-size:12px;color:#64748b;">${escHtml(r.XepLoai)} • ${Number(r.SoBuoiDaHoc || 0)}/${Number(r.SoBuoiChuan || 15)} buổi</div>
          </td>
          <td style="padding:11px;">
            <span style="font-family:ui-monospace,Consolas,monospace;font-weight:800;color:#041b3a;">${escHtml(r.MaXacThuc)}</span>
          </td>
          <td style="padding:11px;font-size:12.5px;color:#475569;">${escHtml(formatDateVN(r.NgayCap))}</td>
          <td style="padding:11px;">
            <span class="hc-badge ${isValid ? 'hc-badge-valid' : 'hc-badge-revoked'}">
              ${icon(isValid ? 'shield' : 'revoke')} ${isValid ? 'Hiệu lực' : 'Đã thu hồi'}
            </span>
          </td>
          <td style="padding:11px;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" data-cn-view="${escHtml(r.MaXacThuc)}" style="padding:6px 10px;border:none;border-radius:8px;background:#0284c7;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">
                ${icon('printer')} Xem / PNG
              </button>
              <a href="${escHtml(r.duongDanXacThuc)}" target="_blank" rel="noopener noreferrer" style="padding:6px 9px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#334155;font-size:12px;font-weight:700;text-decoration:none;">
                ${icon('external')} Xác thực
              </a>
              <button type="button" data-cn-toggle="${escHtml(r.MaChungNhan)}" data-cn-next="${isValid ? 'ThuHoi' : 'HieuLuc'}"
                      style="padding:6px 10px;border:1px solid ${isValid ? '#fca5a5' : '#86efac'};border-radius:8px;background:${isValid ? '#fef2f2' : '#f0fdf4'};color:${isValid ? '#b91c1c' : '#15803d'};font-size:12px;font-weight:700;cursor:pointer;">
                ${isValid ? 'Thu hồi' : 'Khôi phục'}
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-cn-view]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const code = btn.getAttribute('data-cn-view');
        try {
          const r = await fetch(`/api/public/chung-nhan/${encodeURIComponent(code)}`);
          const d = await r.json();
          if (!r.ok) throw new Error(d.error || 'Không tải được chi tiết chứng nhận.');
          const matchRow = qlCertState.daCap.find(x => x.MaXacThuc === code);
          const hvMatch = matchRow && Array.isArray(global.hvDataCache?.hocVien)
            ? global.hvDataCache.hocVien.find(x => x.MaPhieuDK === matchRow.MaPhieuDK)
            : null;
          if (hvMatch?.MaLop) d.MaLop = hvMatch.MaLop;
          openCertModal(d);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    tbody.querySelectorAll('[data-cn-toggle]').forEach(btn => {
      btn.addEventListener('click', () => {
        const maCN = btn.getAttribute('data-cn-toggle');
        const nextSt = btn.getAttribute('data-cn-next');
        openConfirmToggleCertModal(maCN, nextSt);
      });
    });

    tbody.querySelectorAll('[data-cn-issue]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const pdk = btn.getAttribute('data-cn-issue');
        btn.disabled = true;
        try {
          const r = await fetch(`/api/quanly/chung-nhan/cap/${encodeURIComponent(pdk)}`, { method: 'POST' });
          const d = await r.json();
          if (!r.ok) throw new Error(d.error || 'Không cấp được chứng nhận.');
          showToast(d.message || `Đã cấp chứng nhận cho ${pdk}`, false);
          await loadQuanLyChungNhanTab();
        } catch (err) {
          showToast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  function openConfirmToggleCertModal(maChungNhan, nextTrangThai) {
    const old = document.getElementById('hcConfirmToggleBackdrop');
    if (old) old.remove();
    const isRevoke = nextTrangThai === 'ThuHoi';

    const backdrop = document.createElement('div');
    backdrop.id = 'hcConfirmToggleBackdrop';
    backdrop.className = 'hc-modal-backdrop';
    backdrop.innerHTML = `
      <div style="background:#fff;width:440px;max-width:94vw;border-radius:18px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,.35);color:#0f172a;">
        <h3 style="margin:0 0 8px;font-size:17.5px;color:${isRevoke ? '#b91c1c' : '#15803d'};display:flex;align-items:center;gap:8px;">
          ${icon(isRevoke ? 'alert' : 'shield')} ${isRevoke ? 'Xác nhận thu hồi chứng nhận' : 'Khôi phục hiệu lực chứng nhận'}
        </h3>
        <p style="margin:0 0 16px;font-size:13.5px;color:#475569;line-height:1.55;">
          ${isRevoke
            ? `Bạn có chắc chắn muốn <strong>thu hồi</strong> chứng nhận <strong>${escHtml(maChungNhan)}</strong>? Khi quét mã QR, trang xác thực công khai sẽ hiển thị cảnh báo đỏ "Chứng nhận đã bị thu hồi".`
            : `Xác nhận <strong>khôi phục hiệu lực</strong> cho chứng nhận <strong>${escHtml(maChungNhan)}</strong>?`
          }
        </p>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" id="hcCancelToggle" style="padding:8px 14px;border:1px solid #cbd5e1;background:#fff;border-radius:9px;font-weight:700;cursor:pointer;">Hủy</button>
          <button type="button" id="hcConfirmToggle" style="padding:8px 16px;border:none;background:${isRevoke ? '#dc2626' : '#16a34a'};color:#fff;border-radius:9px;font-weight:800;cursor:pointer;">
            ${isRevoke ? 'Xác nhận thu hồi' : 'Khôi phục hiệu lực'}
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
    const close = () => backdrop.remove();
    backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
    backdrop.querySelector('#hcCancelToggle')?.addEventListener('click', close);
    backdrop.querySelector('#hcConfirmToggle')?.addEventListener('click', async function () {
      this.disabled = true;
      try {
        const r = await fetch(`/api/quanly/chung-nhan/${encodeURIComponent(maChungNhan)}/trang-thai`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trangThai: nextTrangThai })
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Không thể đổi trạng thái.');
        close();
        showToast(d.message || 'Đã cập nhật trạng thái chứng nhận.', false);
        await loadQuanLyChungNhanTab();
      } catch (err) {
        showToast(err.message, true);
        this.disabled = false;
      }
    });
  }

  async function openManagerCertByPhieu(maPhieuDK, fallbackMeta) {
    if (!maPhieuDK) return;
    try {
      let certRow = qlCertState.daCap.find(x => x.MaPhieuDK === maPhieuDK);
      if (!certRow) {
        const res = await fetch('/api/quanly/chung-nhan', { credentials: 'same-origin' });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Không tải được danh sách chứng nhận.');
        qlCertState.kpi = data.kpi || {};
        qlCertState.daCap = Array.isArray(data.daCap) ? data.daCap : [];
        qlCertState.chuaCap = Array.isArray(data.chuaCap) ? data.chuaCap : [];
        certRow = qlCertState.daCap.find(x => x.MaPhieuDK === maPhieuDK);
      }
      if (!certRow) {
        showToast(`Phiếu #${maPhieuDK} chưa được cấp số hiệu chứng nhận CNKN. Vui lòng cấp tại tab Chứng nhận & Hộ chiếu.`, true);
        return;
      }
      openCertModal({
        MaChungNhan: certRow.MaChungNhan,
        MaXacThuc: certRow.MaXacThuc,
        HoTenHV: certRow.TenHocVien || fallbackMeta?.HoTen || '',
        TenKhoaHoc: certRow.TenKhoaHoc || fallbackMeta?.TenKhoaHoc || '',
        LoaiLop: certRow.LoaiLop || fallbackMeta?.LoaiLop || '',
        MaLop: fallbackMeta?.MaLop || '',
        TenHLV: certRow.TenHLV || fallbackMeta?.TenHLV || 'Ban Huấn luyện Kình Ngư',
        NgayCap: certRow.NgayCap,
        XepLoai: certRow.XepLoai,
        SoBuoiHoanThanh: certRow.SoBuoiDaHoc,
        SoBuoiChuan: certRow.SoBuoiChuan,
        TrangThai: certRow.TrangThai,
        duongDanXacThuc: certRow.duongDanXacThuc
      });
    } catch (err) {
      showToast(err.message || 'Không mở được giấy chứng nhận.', true);
    }
  }

  async function loadQuanLyChungNhanTab() {
    const tbody = document.getElementById('qlCnTbody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#64748b;padding:20px;">Đang tải danh sách chứng nhận...</td></tr>';
    try {
      const res = await fetch('/api/quanly/chung-nhan');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không tải được danh sách chứng nhận.');
      qlCertState.kpi = data.kpi || {};
      qlCertState.daCap = Array.isArray(data.daCap) ? data.daCap : [];
      qlCertState.chuaCap = Array.isArray(data.chuaCap) ? data.chuaCap : [];

      const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
      setTxt('qlCnKpiTotal', Number(qlCertState.kpi.tongDaCap || 0));
      setTxt('qlCnKpiValid', Number(qlCertState.kpi.hieuLuc || 0));
      setTxt('qlCnKpiRevoked', Number(qlCertState.kpi.thuHoi || 0));
      setTxt('qlCnKpiPending', Number(qlCertState.kpi.chuaCap || 0));

      renderQuanLyChungNhanTable();
    } catch (err) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#b91c1c;padding:20px;">Lỗi: ${escHtml(err.message)}</td></tr>`;
    }
  }

  // ==================== 8. PUBLIC QR VERIFICATION PAGE CONTROLLER ====================
  async function lookupPublicCertificate(rawCode) {
    const code = String(rawCode || '').trim();
    const out = document.getElementById('verifyResultBox');
    if (!out) return;
    if (!code) {
      out.innerHTML = `<div style="text-align:center;padding:28px;color:#64748b;font-size:14px;">Nhập mã xác thực (ví dụ <strong>KN26-37E514D1</strong>) vào ô phía trên rồi bấm <strong>Tra cứu</strong>.</div>`;
      return;
    }

    out.innerHTML = '<div style="text-align:center;padding:28px;color:#0284c7;font-weight:700;">Đang tra cứu xác thực trên hệ thống Kình Ngư Huế...</div>';
    try {
      const res = await fetch(`/api/public/chung-nhan/${encodeURIComponent(code)}`);
      const data = await res.json();

      if (res.status === 404) {
        out.innerHTML = `
          <div style="border-radius:18px;padding:26px 22px;background:#ffffff;border:1.5px solid #cbd5e1;text-align:center;">
            <div style="width:56px;height:56px;margin:0 auto 10px;border-radius:50%;background:#f1f5f9;color:#64748b;display:flex;align-items:center;justify-content:center;font-size:26px;">
              ${icon('search')}
            </div>
            <h3 style="margin:0 0 6px;font-size:19px;color:#0f172a;">Không tìm thấy chứng nhận</h3>
            <p style="margin:0 0 14px;font-size:13.5px;color:#64748b;">
              Mã xác thực <strong>${escHtml(code)}</strong> không tồn tại trong hệ thống Trung tâm Dạy Bơi Kình Ngư Huế. Vui lòng kiểm tra lại ký tự mã hoặc quét lại mã QR trên bản chứng nhận.
            </p>
            <button type="button" onclick="document.getElementById('verifyCodeInput').focus(); document.getElementById('verifyCodeInput').select();" style="padding:9px 18px;border:none;border-radius:10px;background:#0284c7;color:#fff;font-weight:700;cursor:pointer;">
              Nhập mã khác
            </button>
          </div>
        `;
        return;
      }

      if (!res.ok) throw new Error(data.error || 'Lỗi tra cứu chứng nhận.');

      const isValid = Boolean(data.hopLe) && data.TrangThai === 'HieuLuc';
      const skills = Array.isArray(data.kyNangDatDuoc) ? data.kyNangDatDuoc : [];

      out.innerHTML = `
        <div style="border-radius:20px;overflow:hidden;background:#ffffff;border:2px solid ${isValid ? '#10b981' : '#dc2626'};box-shadow:0 16px 40px rgba(4,27,58,0.12);">
          <div style="padding:18px 22px;background:${isValid ? 'linear-gradient(135deg,#065f46,#0d9488)' : 'linear-gradient(135deg,#991b1b,#dc2626)'};color:#ffffff;display:flex;align-items:center;gap:14px;">
            <div style="width:48px;height:48px;border-radius:50%;background:rgba(255,255,255,0.18);display:flex;align-items:center;justify-content:center;font-size:24px;flex-shrink:0;">
              ${icon(isValid ? 'shield' : 'alert')}
            </div>
            <div>
              <div style="font-size:16px;font-weight:900;letter-spacing:0.03em;">
                ${isValid ? 'CHỨNG NHẬN CHÍNH CHỦ HỢP LỆ' : 'CHỨNG NHẬN ĐÃ BỊ THU HỒI — KHÔNG CÒN HIỆU LỰC'}
              </div>
              <div style="font-size:12.5px;opacity:0.92;margin-top:2px;">
                ${isValid
                  ? 'Được xác thực trực tiếp từ cơ sở dữ liệu Trung tâm Dạy Bơi Kình Ngư Huế.'
                  : 'Chứng nhận này đã bị Ban quản lý trung tâm thu hồi hiệu lực.'
                }
              </div>
            </div>
          </div>

          <div style="padding:22px;">
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-bottom:16px;">
              <div style="padding:12px 14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
                <div style="font-size:11px;font-weight:800;color:#64748b;text-transform:uppercase;">Học viên tốt nghiệp</div>
                <div style="font-size:18px;font-weight:900;color:#041b3a;margin-top:2px;">${escHtml(data.HoTenHV)}</div>
              </div>
              <div style="padding:12px 14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
                <div style="font-size:11px;font-weight:800;color:#64748b;text-transform:uppercase;">Số chứng nhận / Mã QR</div>
                <div style="font-size:15px;font-weight:800;color:#0369a1;margin-top:3px;font-family:ui-monospace,Consolas,monospace;">${escHtml(data.MaChungNhan)} • ${escHtml(data.MaXacThuc)}</div>
              </div>
              <div style="padding:12px 14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
                <div style="font-size:11px;font-weight:800;color:#64748b;text-transform:uppercase;">Khóa học</div>
                <div style="font-size:14.5px;font-weight:800;color:#0f172a;margin-top:3px;">${escHtml(data.TenKhoaHoc)} (${escHtml(data.LoaiLop || '')})</div>
              </div>
              <div style="padding:12px 14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
                <div style="font-size:11px;font-weight:800;color:#64748b;text-transform:uppercase;">Xếp loại &amp; Tiến độ</div>
                <div style="font-size:14.5px;font-weight:800;color:#0f766e;margin-top:3px;">${escHtml(data.XepLoai)} (${Number(data.SoBuoiHoanThanh || 0)}/${Number(data.SoBuoiChuan || 15)} buổi)</div>
              </div>
              <div style="padding:12px 14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
                <div style="font-size:11px;font-weight:800;color:#64748b;text-transform:uppercase;">Huấn luyện viên phụ trách</div>
                <div style="font-size:14.5px;font-weight:800;color:#0f172a;margin-top:3px;">${escHtml(data.TenHLV)}</div>
              </div>
              <div style="padding:12px 14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
                <div style="font-size:11px;font-weight:800;color:#64748b;text-transform:uppercase;">Ngày cấp &amp; Trạng thái</div>
                <div style="font-size:14.5px;font-weight:800;color:${isValid ? '#15803d' : '#b91c1c'};margin-top:3px;">${escHtml(formatDateVN(data.NgayCap))} • ${isValid ? 'Hiệu lực' : 'Đã thu hồi'}</div>
              </div>
            </div>

            ${skills.length ? `
              <div style="margin-bottom:18px;">
                <div style="font-size:12.5px;font-weight:800;color:#334155;margin-bottom:8px;">5 mốc kỹ năng đạt chuẩn Hộ chiếu Kình Ngư:</div>
                <div style="display:flex;flex-wrap:wrap;gap:7px;">
                  ${skills.map(s => `<span class="hc-skill-chip">${icon('check')} ${escHtml(s.TenKyNang)}</span>`).join('')}
                </div>
              </div>
            ` : ''}

            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding-top:14px;border-top:1px solid #e2e8f0;">
              <div style="font-size:12px;color:#64748b;">
                ${escHtml(data.trungTam?.ten || 'Trung tâm Dạy Bơi Kình Ngư Huế')} • ${escHtml(data.trungTam?.diaDiem || '')}
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${isValid ? `<button type="button" id="verifyOpenDiplomaBtn" class="hc-btn-gold">${icon('printer')} Xem / In bản chứng nhận</button>` : ''}
                ${isValid ? `<button type="button" id="verifyDownloadPngBtn" style="display:inline-flex;align-items:center;gap:6px;padding:9px 14px;border:1px solid #0284c7;border-radius:11px;background:#f0f9ff;color:#0369a1;font-weight:800;font-size:13px;cursor:pointer;">${icon('download')} Tải PNG</button>` : ''}
                <a href="index.html" style="display:inline-flex;align-items:center;gap:6px;padding:9px 14px;border:1px solid #cbd5e1;border-radius:11px;background:#fff;color:#334155;font-weight:700;font-size:13px;text-decoration:none;">${icon('home')} Về trang chủ</a>
              </div>
            </div>
          </div>
        </div>
      `;

      out.querySelector('#verifyOpenDiplomaBtn')?.addEventListener('click', () => openCertModal(data));
      out.querySelector('#verifyDownloadPngBtn')?.addEventListener('click', () => downloadCertificatePng(data));
    } catch (err) {
      out.innerHTML = `<div style="padding:16px;border-radius:12px;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;">Lỗi tra cứu: ${escHtml(err.message)}</div>`;
    }
  }

  function initPublicVerifyPage() {
    const form = document.getElementById('verifyForm');
    const inp = document.getElementById('verifyCodeInput');
    if (form && inp) {
      form.addEventListener('submit', e => {
        e.preventDefault();
        const code = inp.value.trim();
        if (code) {
          const url = new URL(global.location.href);
          url.searchParams.set('code', code);
          global.history.replaceState({}, '', url.toString());
        }
        lookupPublicCertificate(code);
      });
    }
    const codeFromUrl = new URLSearchParams(global.location.search).get('code') || '';
    if (inp && codeFromUrl) inp.value = codeFromUrl.trim();
    lookupPublicCertificate(codeFromUrl.trim());
  }

  global.KNHoChieu = {
    escHtml,
    icon,
    QR,
    openCertModal,
    closeCertModal,
    downloadCertificatePng,
    openStudentCertByPhieu,
    openManagerCertByPhieu,
    loadHocVienPassport,
    openGiaoVienDrawer,
    closeGiaoVienDrawer,
    initGiaoVienProgressTab,
    loadGiaoVienClassProgress,
    printGiaoVienProgressMatrix,
    loadQuanLyChungNhanTab,
    renderQuanLyChungNhanTable,
    initPublicVerifyPage,
    lookupPublicCertificate
  };
})(window);

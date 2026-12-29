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
    home: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/>'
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

  // ==================== 3. HIGH-RES CANVAS PNG EXPORT (1600x1130 + REAL QR) ====================
  function downloadCertificatePng(cert) {
    const W = 1600, H = 1130;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Cream background
    ctx.fillStyle = '#fffdf7';
    ctx.fillRect(0, 0, W, H);

    // Soft top gold radial sheen
    const grad = ctx.createRadialGradient(W / 2, 120, 40, W / 2, 120, 760);
    grad.addColorStop(0, 'rgba(254, 243, 199, 0.55)');
    grad.addColorStop(1, 'rgba(255, 253, 247, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle bottom water waves
    ctx.save();
    ctx.fillStyle = 'rgba(2, 132, 199, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, H - 140);
    ctx.bezierCurveTo(380, H - 200, 720, H - 90, 1120, H - 150);
    ctx.bezierCurveTo(1320, H - 180, 1480, H - 120, W, H - 140);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Double navy + champagne gold borders
    ctx.strokeStyle = '#041b3a';
    ctx.lineWidth = 14;
    ctx.strokeRect(28, 28, W - 56, H - 56);

    ctx.strokeStyle = '#d4a23c';
    ctx.lineWidth = 4;
    ctx.strokeRect(48, 48, W - 96, H - 96);

    ctx.strokeStyle = 'rgba(200, 155, 60, 0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(60, 60, W - 120, H - 120);

    // Header crest & center title
    ctx.fillStyle = '#041b3a';
    ctx.beginPath();
    ctx.arc(140, 138, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d4a23c';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.font = '800 28px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KN', 140, 148);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#041b3a';
    ctx.font = '800 24px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('TRUNG TÂM BƠI LỘI KÌNH NGƯ HUẾ', 202, 130);
    ctx.fillStyle = '#0369a1';
    ctx.font = '600 18px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('Bể bơi Khách sạn Park View — 09 Ngô Quyền & 02 Trần Cao Vân, TP. Huế', 202, 158);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748b';
    ctx.font = '700 17px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(`Số chứng nhận: ${cert.MaChungNhan || ''}`, W - 96, 132);
    ctx.fillText(`Ngày cấp: ${formatDateVN(cert.NgayCap)}`, W - 96, 158);

    // Divider
    ctx.strokeStyle = 'rgba(200, 155, 60, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(96, 198);
    ctx.lineTo(W - 96, 198);
    ctx.stroke();

    // Main title
    ctx.textAlign = 'center';
    ctx.fillStyle = '#b45309';
    ctx.font = '800 20px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('CERTIFICATE OF SWIMMING COMPLETION', W / 2, 260);

    ctx.fillStyle = '#041b3a';
    ctx.font = '900 54px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('CHỨNG NHẬN TỐT NGHIỆP', W / 2, 330);

    ctx.fillStyle = '#475569';
    ctx.font = '600 22px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('Trân trọng chứng nhận học viên', W / 2, 386);

    // Student Name
    ctx.fillStyle = '#035388';
    ctx.font = '900 58px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(String(cert.HoTenHV || ''), W / 2, 464);

    // Underline under name
    ctx.strokeStyle = '#d4a23c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 280, 484);
    ctx.lineTo(W / 2 + 280, 484);
    ctx.stroke();

    // Course & Honors
    ctx.fillStyle = '#1e293b';
    ctx.font = '700 26px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(`Đã hoàn thành xuất sắc chương trình: ${cert.TenKhoaHoc || ''} (${cert.LoaiLop || ''})`, W / 2, 542);

    ctx.fillStyle = '#0f766e';
    ctx.font = '800 24px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(
      `Xếp loại: ${cert.XepLoai || 'Hoàn thành'}   •   Tiến độ: ${Number(cert.SoBuoiHoanThanh || 0)}/${Number(cert.SoBuoiChuan || 15)} buổi   •   HLV: ${cert.TenHLV || 'Kình Ngư'}`,
      W / 2, 588
    );

    // 5 Skill Chips
    const skills = Array.isArray(cert.kyNangDatDuoc) && cert.kyNangDatDuoc.length
      ? cert.kyNangDatDuoc
      : [
          { TenKyNang: 'Làm quen nước & An toàn' },
          { TenKyNang: 'Nín thở & Thở nhịp' },
          { TenKyNang: 'Nổi người & Đứng nước' },
          { TenKyNang: 'Đạp chân & Phối hợp tay' },
          { TenKyNang: 'Bơi độc lập 25m chuẩn Kình Ngư' }
        ];
    ctx.fillStyle = '#334155';
    ctx.font = '700 18px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('5 MỐC KỸ NĂNG ĐẠT CHUẨN HỘ CHIẾU KÌNH NGƯ:', W / 2, 650);

    const row1 = skills.slice(0, 3);
    const row2 = skills.slice(3, 5);
    const drawChipRow = (arr, yPos) => {
      const chipW = 410, chipH = 44, gap = 22;
      const totalW = arr.length * chipW + (arr.length - 1) * gap;
      let startX = (W - totalW) / 2;
      ctx.font = '700 17px "Be Vietnam Pro", "Segoe UI", sans-serif';
      for (const s of arr) {
        ctx.fillStyle = '#ecfdf5';
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(startX, yPos, chipW, chipH, 22);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#065f46';
        ctx.textAlign = 'center';
        ctx.fillText(`✓  ${s.TenKyNang || ''}`, startX + chipW / 2, yPos + 28);
        startX += chipW + gap;
      }
    };
    drawChipRow(row1, 672);
    if (row2.length) drawChipRow(row2, 730);

    // Footer: Left signature, Center QR, Right official seal
    const verifyUrl = `${global.location.origin}/xac-thuc-chung-nhan.html?code=${encodeURIComponent(cert.MaXacThuc || '')}`;
    const qrSize = 186;
    const qrX = (W - qrSize) / 2;
    const qrY = 824;

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20);
    ctx.strokeRect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20);
    QR.drawToCanvas(ctx, verifyUrl, qrX, qrY, qrSize);

    ctx.fillStyle = '#0f172a';
    ctx.font = '800 18px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`MÃ XÁC THỰC QR: ${cert.MaXacThuc || ''}`, W / 2, qrY + qrSize + 34);

    // Left block: HLV
    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.font = '700 18px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('HUẤN LUYỆN VIÊN PHỤ TRÁCH', 310, 868);
    ctx.fillStyle = '#041b3a';
    ctx.font = '800 24px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(cert.TenHLV || 'Ban Huấn luyện Kình Ngư', 310, 960);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(190, 976); ctx.lineTo(430, 976); ctx.stroke();

    // Right block: Trung tâm
    ctx.fillStyle = '#475569';
    ctx.font = '700 18px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('ĐẠI DIỆN TRUNG TÂM KÌNH NGƯ', W - 310, 868);
    ctx.fillStyle = '#041b3a';
    ctx.font = '800 24px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('Bể bơi KS Park View Huế', W - 310, 960);
    ctx.beginPath(); ctx.moveTo(W - 430, 976); ctx.lineTo(W - 190, 976); ctx.stroke();

    // Revoked watermark if ThuHoi
    if (cert.TrangThai === 'ThuHoi') {
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(-0.28);
      ctx.fillStyle = 'rgba(254, 242, 242, 0.9)';
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 8;
      ctx.fillRect(-360, -56, 720, 112);
      ctx.strokeRect(-360, -56, 720, 112);
      ctx.fillStyle = '#dc2626';
      ctx.font = '900 48px "Be Vietnam Pro", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CHỨNG NHẬN ĐÃ THU HỒI', 0, 16);
      ctx.restore();
    }

    const a = document.createElement('a');
    a.download = `ChungNhan_${cert.MaChungNhan || 'KinhNgu'}_${cert.MaXacThuc || ''}.png`;
    a.href = canvas.toDataURL('image/png');
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Đã tải ảnh chứng nhận ${cert.MaChungNhan || ''}.png`, false);
  }

  // ==================== 4. SHARED LUXURY CERTIFICATE MODAL ====================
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

    const verifyPath = cert.duongDanXacThuc || `/xac-thuc-chung-nhan.html?code=${encodeURIComponent(cert.MaXacThuc || '')}`;
    const fullVerifyUrl = `${global.location.origin}${verifyPath}`;
    const qrSvg = QR.toSvg(fullVerifyUrl, 108);
    const skills = Array.isArray(cert.kyNangDatDuoc) && cert.kyNangDatDuoc.length
      ? cert.kyNangDatDuoc
      : [];
    const isRevoked = cert.TrangThai === 'ThuHoi';

    const backdrop = document.createElement('div');
    backdrop.id = 'hcCertModalBackdrop';
    backdrop.className = 'hc-modal-backdrop';
    backdrop.innerHTML = `
      <div class="hc-cert-modal-wrap" role="dialog" aria-modal="true" aria-label="Chứng nhận tốt nghiệp điện tử">
        <div class="hc-cert-toolbar">
          <div style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:800;">
            ${icon('award')} Chứng nhận điện tử • ${escHtml(cert.MaChungNhan)}
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="button" class="hc-btn-gold" id="hcCertPrintBtn">${icon('printer')} In chứng nhận</button>
            <button type="button" class="hc-btn-outline-light" id="hcCertPngBtn">${icon('download')} Tải ảnh PNG</button>
            <a href="${escHtml(verifyPath)}" target="_blank" rel="noopener noreferrer" class="hc-btn-outline-light">${icon('external')} Xác thực QR</a>
            <button type="button" class="hc-btn-outline-light" id="hcCertCloseBtn" aria-label="Đóng">${icon('close')}</button>
          </div>
        </div>

        <div class="hc-diploma">
          ${isRevoked ? '<div class="hc-revoked-stamp">ĐÃ THU HỒI</div>' : ''}
          <div class="hc-diploma-inner">
            <div class="hc-diploma-top">
              <div class="hc-diploma-seal">
                <div class="hc-seal-circle">${icon('swimmer')}</div>
                <div>
                  <div style="font-size:13.5px;font-weight:900;color:#041b3a;letter-spacing:0.03em;">TRUNG TÂM BƠI LỘI KÌNH NGƯ • PARK VIEW HUẾ</div>
                  <div style="font-size:11.5px;color:#0369a1;font-weight:600;">09 Ngô Quyền &amp; 02 Trần Cao Vân, TP. Huế • Hotline: 0911.345.369</div>
                </div>
              </div>
              <div style="text-align:right;font-size:12px;color:#475569;font-weight:700;">
                <div>Số: <strong style="color:#041b3a;">${escHtml(cert.MaChungNhan)}</strong></div>
                <div>Ngày cấp: ${escHtml(formatDateVN(cert.NgayCap))}</div>
              </div>
            </div>

            <div class="hc-diploma-center">
              <div class="hc-diploma-kicker">Certificate of Swimming Completion</div>
              <h2 class="hc-diploma-h1">CHỨNG NHẬN TỐT NGHIỆP</h2>
              <div style="font-size:13.5px;color:#475569;font-weight:600;">Trân trọng chứng nhận học viên</div>
              <div class="hc-diploma-student">${escHtml(cert.HoTenHV)}</div>
              <div style="font-size:14.5px;color:#1e293b;font-weight:700;margin-top:8px;">
                Đã hoàn thành khóa học: <strong style="color:#041b3a;">${escHtml(cert.TenKhoaHoc)}</strong> (${escHtml(cert.LoaiLop || 'Chuẩn')})
              </div>
              <div style="font-size:13.5px;color:#0f766e;font-weight:800;margin-top:5px;">
                Xếp loại: ${escHtml(cert.XepLoai || 'Hoàn thành')} • Tiến độ: ${Number(cert.SoBuoiHoanThanh || 0)}/${Number(cert.SoBuoiChuan || 15)} buổi
              </div>
            </div>

            ${skills.length ? `
              <div class="hc-diploma-skills">
                ${skills.map(s => `<span class="hc-skill-chip">${icon('check')} ${escHtml(s.TenKyNang)}</span>`).join('')}
              </div>
            ` : ''}

            <div class="hc-diploma-footer">
              <div style="text-align:center;">
                <div style="font-size:11px;font-weight:800;color:#64748b;letter-spacing:0.04em;">HUẤN LUYỆN VIÊN PHỤ TRÁCH</div>
                <div style="margin-top:22px;font-size:15px;font-weight:800;color:#041b3a;">${escHtml(cert.TenHLV || 'Ban Huấn luyện Kình Ngư')}</div>
              </div>

              <div class="hc-qr-box">
                ${qrSvg}
                <div style="font-family:ui-monospace,Consolas,monospace;font-size:11px;font-weight:800;color:#041b3a;">${escHtml(cert.MaXacThuc)}</div>
              </div>

              <div style="text-align:center;">
                <div style="font-size:11px;font-weight:800;color:#64748b;letter-spacing:0.04em;">ĐẠI DIỆN TRUNG TÂM</div>
                <div style="margin-top:22px;font-size:15px;font-weight:800;color:#041b3a;">CLB Bơi Kình Ngư Huế</div>
              </div>
            </div>
          </div>

          <svg class="hc-diploma-waves" viewBox="0 0 1440 70" preserveAspectRatio="none" aria-hidden="true">
            <path fill="#0284c7" d="M0,32 C320,70 680,4 1060,40 C1240,56 1360,42 1440,30 L1440,70 L0,70 Z"></path>
          </svg>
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
        TenHLV: cur.TenHLV,
        NgayCap: cn.NgayCap,
        XepLoai: cn.XepLoai,
        SoBuoiHoanThanh: cur.SoBuoiDaHoc,
        SoBuoiChuan: cur.SoBuoiChuan,
        kyNangDatDuoc: kyNang,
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
    loadHocVienPassport,
    openGiaoVienDrawer,
    closeGiaoVienDrawer,
    loadQuanLyChungNhanTab,
    renderQuanLyChungNhanTable,
    initPublicVerifyPage,
    lookupPublicCertificate
  };
})(window);

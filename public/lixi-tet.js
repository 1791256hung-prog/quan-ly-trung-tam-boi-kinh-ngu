// public/lixi-tet.js — Lì xì Tết 2027: Cành Mai Treo Chữ (dành riêng cho học viên đang học khóa)
(function () {
  let lxState = null;
  const WORDS = [
    { w: 'An',    sub: 'Bình An',     left: '11%', top: '34%', delay: '0s' },
    { w: 'Khang', sub: 'Khang Kiện',  left: '26%', top: '46%', delay: '.4s' },
    { w: 'Thịnh', sub: 'Thịnh Vượng', left: '41%', top: '28%', delay: '.2s' },
    { w: 'Phúc',  sub: 'Phúc Đức',    left: '56%', top: '44%', delay: '.6s' },
    { w: 'Lộc',   sub: 'Tài Lộc',     left: '71%', top: '30%', delay: '.1s' },
    { w: 'Tài',   sub: 'Phát Tài',    left: '86%', top: '43%', delay: '.5s' }
  ];

  function esc(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function getIdentity() {
    try {
      if (window.hvDashboardData?.hocVien) {
        return { maHV: window.hvDashboardData.hocVien.MaHV || '', username: window.hvDashboardData.hocVien.TenDangNhap || '' };
      }
    } catch {}
    for (const k of ['currentUser', 'user', 'hocvienUser', 'kinhngu_user']) {
      for (const st of [localStorage, sessionStorage]) {
        try {
          const raw = st.getItem(k);
          if (raw && raw[0] === '{') {
            const u = JSON.parse(raw);
            if (u && (u.maHV || u.MaHV || u.username || u.TenDangNhap)) {
              return { maHV: u.maHV || u.MaHV || '', username: u.username || u.TenDangNhap || '' };
            }
          }
        } catch {}
      }
    }
    const subTxt = document.getElementById('hvProfileSub')?.textContent || '';
    const m = subTxt.match(/@([a-zA-Z0-9_.-]+)/);
    return { maHV: '', username: m ? m[1] : '' };
  }

  function injectStyles() {
    if (document.getElementById('knLiXiStyles')) return;
    const st = document.createElement('style');
    st.id = 'knLiXiStyles';
    st.textContent = `
      .kn-lx-fab{position:fixed;right:22px;bottom:24px;z-index:9990;display:flex;align-items:center;gap:9px;padding:11px 16px;border-radius:999px;border:2px solid #fde047;background:linear-gradient(135deg,#dc2626,#991b1b);color:#fef08a;font-weight:800;font-size:13px;cursor:pointer;box-shadow:0 12px 28px rgba(185,28,28,.45);animation:knLxFloat 2.4s ease-in-out infinite;}
      .kn-lx-fab:hover{transform:scale(1.06);}
      @keyframes knLxFloat{0%,100%{transform:translateY(0) rotate(-1.5deg)}50%{transform:translateY(-6px) rotate(1.5deg)}}
      .kn-lx-overlay{position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,.68);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:16px;}
      .kn-lx-modal{width:100%;max-width:720px;border-radius:26px;overflow:hidden;background:linear-gradient(180deg,#7f1d1d 0%,#991b1b 42%,#450a0a 100%);border:2px solid #fbbf24;box-shadow:0 28px 70px rgba(0,0,0,.55);color:#fef3c7;position:relative;}
      .kn-lx-stage{position:relative;height:290px;background:radial-gradient(circle at 50% 15%,rgba(251,191,36,.22),transparent 65%);overflow:hidden;}
      .kn-lx-env{position:absolute;transform:translateX(-50%);width:74px;height:108px;border-radius:12px;background:linear-gradient(160deg,#ef4444,#b91c1c 65%,#7f1d1d);border:2px solid #fcd34d;box-shadow:0 10px 22px rgba(0,0,0,.38);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;transition:transform .2s,box-shadow .2s;transform-origin:top center;animation:knLxSway 3.2s ease-in-out infinite;}
      .kn-lx-env::before{content:'';position:absolute;top:-38px;left:50%;width:2px;height:38px;background:linear-gradient(#fbbf24,#fef08a);}
      .kn-lx-env:hover{transform:translateX(-50%) scale(1.12) rotate(0deg) !important;box-shadow:0 0 24px rgba(253,224,71,.75);z-index:5;}
      .kn-lx-env.locked{opacity:.75;filter:grayscale(.2);}
      @keyframes knLxSway{0%,100%{transform:translateX(-50%) rotate(-3deg)}50%{transform:translateX(-50%) rotate(3deg)}}
      .kn-lx-char{width:50px;height:50px;border-radius:999px;background:radial-gradient(circle,#fef08a,#f59e0b);color:#7f1d1d;font-family:Georgia,serif;font-weight:900;font-size:14px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.25);}
      .kn-lx-sub{font-size:10px;font-weight:700;color:#fef08a;margin-top:6px;letter-spacing:.3px;}
      .kn-lx-petal{position:absolute;width:10px;height:10px;border-radius:50% 0 50% 50%;background:#fde047;opacity:.75;pointer-events:none;animation:knPetal 6s linear infinite;}
      @keyframes knPetal{0%{transform:translateY(-20px) rotate(0deg);opacity:0}15%{opacity:.85}100%{transform:translateY(310px) translateX(40px) rotate(360deg);opacity:0}}
      .kn-lx-card{background:linear-gradient(145deg,#fffbeb,#fef3c7);color:#7f1d1d;border:2px solid #f59e0b;border-radius:20px;padding:22px;text-align:center;box-shadow:0 16px 36px rgba(0,0,0,.3);}
    `;
    document.head.appendChild(st);
  }

  function burstTetConfetti() {
    const colors = ['#fde047', '#ef4444', '#f59e0b', '#fb7185', '#ffffff'];
    const cx = window.innerWidth / 2, cy = window.innerHeight / 2.6;
    for (let i = 0; i < 48; i++) {
      const el = document.createElement('div');
      el.style.cssText = `position:fixed;left:${cx}px;top:${cy}px;width:9px;height:9px;border-radius:2px;background:${colors[i % colors.length]};pointer-events:none;z-index:99999;transition:transform 1.1s cubic-bezier(.15,.85,.35,1),opacity 1.1s;`;
      document.body.appendChild(el);
      const a = (Math.PI * 2 * i) / 48 + (Math.random() - 0.5) * 0.4;
      const d = 90 + Math.random() * 200;
      requestAnimationFrame(() => {
        el.style.transform = `translate(${Math.cos(a) * d}px,${Math.sin(a) * d + 70}px) rotate(540deg)`;
        el.style.opacity = '0';
      });
      setTimeout(() => el.remove(), 1150);
    }
  }

  async function fetchLiXiState() {
    const iden = getIdentity();
    if (!iden.maHV && !iden.username) return null;
    const qs = new URLSearchParams(iden).toString();
    const res = await fetch('/api/hoivien/lixi-tet/trang-thai?' + qs);
    if (!res.ok) return null;
    lxState = await res.json();
    return lxState;
  }

  window.knCloseLiXiModal = function () {
    const m = document.getElementById('knLiXiOverlay');
    if (m) m.remove();
  };

  window.knDownloadLiXiPNG = function () {
    const kq = lxState?.ketQua;
    if (!kq) return;
    const c = document.createElement('canvas');
    c.width = 800; c.height = 500;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 800, 500);
    g.addColorStop(0, '#991b1b'); g.addColorStop(1, '#450a0a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 800, 500);
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 8; ctx.strokeRect(20, 20, 760, 460);

    ctx.fillStyle = '#fde047'; ctx.font = 'bold 24px Segoe UI, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('KÌNH NGƯ SWIM CLUB • XUÂN 2027', 400, 76);

    ctx.beginPath(); ctx.arc(400, 162, 52, 0, Math.PI * 2); ctx.fillStyle = '#fbbf24'; ctx.fill();
    ctx.fillStyle = '#7f1d1d'; ctx.font = 'bold 42px Georgia, serif'; ctx.fillText(kq.ChuChon || 'Lộc', 400, 176);

    ctx.fillStyle = '#fffbeb'; ctx.font = 'bold 22px Segoe UI, sans-serif';
    ctx.fillText('Chúc mừng ' + (lxState?.hoTen || 'Học viên Kình Ngư'), 400, 255);

    ctx.fillStyle = '#fde047'; ctx.font = 'bold 26px Segoe UI, sans-serif';
    ctx.fillText('🎁 ' + (kq.TenQua || ''), 400, 310);

    ctx.fillStyle = '#fef3c7'; ctx.font = 'italic 18px Segoe UI, sans-serif';
    const words = String(kq.LoiChuc || '').split(' ');
    let line = '', y = 365;
    for (const w of words) {
      if (ctx.measureText(line + w).width > 640) { ctx.fillText(line.trim(), 400, y); line = w + ' '; y += 28; }
      else line += w + ' ';
    }
    if (line) ctx.fillText(line.trim(), 400, y);

    const a = document.createElement('a');
    a.download = `Thiep-Loc-Kinh-Ngu-2027-${kq.ChuChon || 'Loc'}.png`;
    a.href = c.toDataURL('image/png');
    a.click();
  };

  window.knPickLiXiWord = async function (chu) {
    if (!lxState?.duDieuKien) {
      alert('Lì xì Tết dành riêng cho học viên đang theo học khóa tại Kình Ngư. Đăng ký khóa học ngay để vừa nhận Kính bơi miễn phí vừa mở khóa Lì xì nhé!');
      return;
    }
    const iden = getIdentity();
    const res = await fetch('/api/hoivien/lixi-tet/mo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...iden, chuChon: chu })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return alert(data.error || 'Không mở được lì xì.');
    lxState = { ...lxState, daMo: true, ketQua: data.ketQua, hoTen: data.hoTen || lxState.hoTen };
    burstTetConfetti();
    renderLiXiModal();
  };

  function renderLiXiModal() {
    let ov = document.getElementById('knLiXiOverlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'knLiXiOverlay';
      ov.className = 'kn-lx-overlay';
      ov.onclick = (e) => { if (e.target === ov) window.knCloseLiXiModal(); };
      document.body.appendChild(ov);
    }

    if (lxState?.daMo && lxState?.ketQua) {
      const kq = lxState.ketQua;
      ov.innerHTML = `
        <div class="kn-lx-modal" style="max-width:520px;padding:24px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <div style="font-weight:900;font-size:16px;color:#fde047;">🧧 THIỆP LỘC ĐẦU NĂM 2027</div>
            <button type="button" onclick="window.knCloseLiXiModal()" style="background:rgba(255,255,255,.15);border:none;color:#fff;width:32px;height:32px;border-radius:999px;cursor:pointer;font-weight:800;">✕</button>
          </div>
          <div class="kn-lx-card">
            <div style="width:74px;height:74px;margin:0 auto 10px;border-radius:999px;background:linear-gradient(135deg,#dc2626,#991b1b);color:#fde047;border:3px solid #f59e0b;font-family:Georgia,serif;font-size:28px;font-weight:900;display:flex;align-items:center;justify-content:center;">${esc(kq.ChuChon)}</div>
            <div style="font-size:13px;font-weight:700;color:#b45309;text-transform:uppercase;">Lộc Xuân Kình Ngư dành tặng ${esc(lxState.hoTen || 'bạn')}</div>
            <div style="font-size:19px;font-weight:900;color:#b91c1c;margin:8px 0;">🎁 ${esc(kq.TenQua)}</div>
            ${kq.MaNhanQua ? `<div style="display:inline-block;background:#fef2f2;border:1.5px dashed #dc2626;color:#991b1b;font-weight:900;padding:6px 14px;border-radius:10px;margin-bottom:8px;">Mã nhận tại quầy: ${esc(kq.MaNhanQua)}</div>` : ''}
            <p style="font-size:14px;line-height:1.6;color:#78350f;font-style:italic;margin:8px 0 16px;">“${esc(kq.LoiChuc)}”</p>
            <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
              <button type="button" onclick="window.knDownloadLiXiPNG()" style="background:linear-gradient(135deg,#dc2626,#b91c1c);color:#fef08a;border:none;padding:10px 18px;border-radius:12px;font-weight:800;cursor:pointer;">⬇ Lưu Thiệp Lộc (PNG)</button>
              <button type="button" onclick="window.knCloseLiXiModal()" style="background:#fde68a;color:#78350f;border:none;padding:10px 18px;border-radius:12px;font-weight:800;cursor:pointer;">Đóng</button>
            </div>
          </div>
        </div>
      `;
      return;
    }

    const locked = !lxState?.duDieuKien;
    const petals = Array.from({ length: 10 }, (_, i) => `<span class="kn-lx-petal" style="left:${8 + i * 9}%;animation-delay:${(i * 0.55).toFixed(2)}s;"></span>`).join('');
    const envs = WORDS.map(x => `
      <div class="kn-lx-env ${locked ? 'locked' : ''}" style="left:${x.left};top:${x.top};animation-delay:${x.delay};" onclick="window.knPickLiXiWord('${x.w}')">
        <div class="kn-lx-char">${x.w}</div>
        <div class="kn-lx-sub">${locked ? '🔒 Khóa' : x.sub}</div>
      </div>`).join('');

    ov.innerHTML = `
      <div class="kn-lx-modal">
        <div style="padding:18px 22px 6px;display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-size:18px;font-weight:900;color:#fde047;">🌼 CÀNH MAI TREO CHỮ • LÌ XÌ TẾT 2027</div>
            <div style="font-size:12px;color:#fecaca;margin-top:2px;">${locked ? 'Dành riêng cho học viên đang theo học khóa tại Kình Ngư' : 'Chọn 1 chữ thư pháp bạn thích trên cành mai để hái lộc đầu năm!'}</div>
          </div>
          <button type="button" onclick="window.knCloseLiXiModal()" style="background:rgba(255,255,255,.15);border:none;color:#fff;width:34px;height:34px;border-radius:999px;cursor:pointer;font-weight:800;">✕</button>
        </div>

        <div class="kn-lx-stage">
          ${petals}
          <svg viewBox="0 0 720 120" style="position:absolute;top:0;left:0;width:100%;height:120px;pointer-events:none;">
            <path d="M-10,25 Q180,68 370,38 T730,52" fill="none" stroke="#78350f" stroke-width="9" stroke-linecap="round"/>
            <path d="M140,48 Q200,20 260,30" fill="none" stroke="#78350f" stroke-width="5" stroke-linecap="round"/>
            <path d="M440,36 Q520,12 590,26" fill="none" stroke="#78350f" stroke-width="5" stroke-linecap="round"/>
            <g fill="#fde047" stroke="#f59e0b" stroke-width="1">
              <circle cx="95" cy="36" r="7"/><circle cx="185" cy="48" r="8"/><circle cx="295" cy="42" r="7"/>
              <circle cx="420" cy="36" r="8"/><circle cx="535" cy="24" r="7"/><circle cx="635" cy="46" r="8"/>
            </g>
          </svg>
          ${envs}
        </div>

        <div style="padding:14px 22px 20px;background:rgba(0,0,0,.22);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          ${locked
            ? `<div style="font-size:13px;color:#fef08a;">🔒 Bạn chưa đăng ký khóa học nào. Đăng ký ngay để vừa nhận <b>Kính bơi miễn phí</b> vừa mở khóa Lì xì Tết!</div>
               <button type="button" onclick="window.knCloseLiXiModal();if(typeof window.switchHvView==='function')window.switchHvView('other-courses');" style="background:#fde047;color:#7f1d1d;border:none;padding:9px 16px;border-radius:12px;font-weight:900;cursor:pointer;">Xem khóa học ngay →</button>`
            : `<div style="font-size:12px;color:#fde68a;">✨ Quà bên trong: Điểm tích lũy thăng hạng (+20/+50 pts), Lì xì Ví (20k–50k) hoặc Quà tại quầy Park View.</div>`}
        </div>
      </div>
    `;
  }

  window.knOpenLiXiModal = async function () {
    injectStyles();
    await fetchLiXiState();
    renderLiXiModal();
  };

  function mountFab() {
    injectStyles();
    if (document.getElementById('knLiXiFab')) return;
    const btn = document.createElement('button');
    btn.id = 'knLiXiFab';
    btn.type = 'button';
    btn.className = 'kn-lx-fab';
    btn.innerHTML = '🧧 Lì xì Tết 2027';
    btn.onclick = () => window.knOpenLiXiModal();
    document.body.appendChild(btn);
  }

 if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(mountFab, 500));
  } else {
    setTimeout(mountFab, 300);
  }
})();
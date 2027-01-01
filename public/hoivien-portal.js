// public/hoivien-portal.js — Cổng Hội viên Kình Ngư (Thẻ 3D lật 2 mặt, Card Studio, Ví & Thẻ bơi)
(function () {
  let portalData = null;
  let currentSkinId = null;
  let isFlipped = false;

  const TIER_ORDER = { Chuan: 0, Bac: 1, Vang: 2, VIP: 3 };
  const TIER_META = {
    Chuan: {
      name: 'Hạng Chuẩn',
      badge: 'STANDARD',
      defaultSkin: 'ocean',
      perks: ['Cấp thẻ Hội viên Kình Ngư định danh QR', 'Tích điểm mỗi lần bơi & mua Pro-Shop', 'Miễn phí kích hoạt Ví trả trước']
    },
    Bac: {
      name: 'Hạng Bạc',
      badge: 'SILVER',
      defaultSkin: 'titanium',
      perks: ['Giảm 5% toàn bộ Pro-Shop & thuê đồ', 'Tặng 1 lượt bơi tự do mỗi tháng', 'Mở khóa skin Kim loại Titan Xước']
    },
    Vang: {
      name: 'Hạng Vàng',
      badge: 'GOLD',
      defaultSkin: 'champagne',
      perks: ['Giảm 10% Pro-Shop & ưu tiên làn bơi', 'Tặng 2 lượt bơi tự do mỗi tháng', 'Mở khóa skin Vàng Sâm-panh & Vàng Hồng']
    },
    VIP: {
      name: 'Kình Ngư VIP',
      badge: 'VIP BLACK',
      defaultSkin: 'obsidian',
      perks: ['Giảm 15% Pro-Shop & miễn cọc tủ đồ trọn đời', 'Tặng 4 lượt bơi tự do mỗi tháng', 'Mở khóa Đen Obsidian & Cực Quang Hologram']
    }
  };

  const SKINS = [
    { id: 'ocean',     name: 'Xanh Đại Dương',       minTier: 'Chuan', swatch: 'linear-gradient(135deg,#0284c7,#0ea5e9,#38bdf8)', bg: 'linear-gradient(135deg,#0c4a6e 0%,#0284c7 52%,#38bdf8 100%)', text: '#f8fafc', accent: '#bae6fd', border: 'rgba(255,255,255,0.35)', fx: 'glass' },
    { id: 'sunrise',   name: 'Bình Minh',            minTier: 'Chuan', swatch: 'linear-gradient(135deg,#fb7185,#f59e0b)',         bg: 'linear-gradient(135deg,#9f1239 0%,#e11d48 48%,#f59e0b 100%)', text: '#fff7ed', accent: '#fde68a', border: 'rgba(255,255,255,0.32)', fx: 'glass' },
    { id: 'emerald',   name: 'Ngọc Bích',            minTier: 'Chuan', swatch: 'linear-gradient(135deg,#047857,#10b981)',         bg: 'linear-gradient(135deg,#064e3b 0%,#059669 55%,#34d399 100%)', text: '#ecfdf5', accent: '#a7f3d0', border: 'rgba(255,255,255,0.32)', fx: 'glass' },
    { id: 'lavender',  name: 'Tím Oải Hương',        minTier: 'Chuan', swatch: 'linear-gradient(135deg,#4f46e5,#a855f7)',         bg: 'linear-gradient(135deg,#312e81 0%,#6366f1 50%,#a855f7 100%)', text: '#f5f3ff', accent: '#ddd6fe', border: 'rgba(255,255,255,0.32)', fx: 'glass' },
    { id: 'hue',       name: 'Hoàng Hôn Sông Hương', minTier: 'Chuan', swatch: 'linear-gradient(135deg,#6d28d9,#ec4899,#f97316)', bg: 'linear-gradient(135deg,#4c1d95 0%,#be185d 52%,#f97316 100%)', text: '#fff1f2', accent: '#fbcfe8', border: 'rgba(255,255,255,0.34)', fx: 'glass' },
    { id: 'titanium',  name: 'Titan Xước',           minTier: 'Bac',   swatch: 'linear-gradient(135deg,#cbd5e1,#64748b)',         bg: 'linear-gradient(135deg,#334155 0%,#94a3b8 48%,#475569 100%)', text: '#f8fafc', accent: '#e2e8f0', border: 'rgba(255,255,255,0.45)', fx: 'metal' },
    { id: 'champagne', name: 'Vàng Sâm-panh',        minTier: 'Vang',  swatch: 'linear-gradient(135deg,#fde68a,#b45309)',         bg: 'linear-gradient(135deg,#78350f 0%,#d97706 48%,#f59e0b 100%)', text: '#fffbeb', accent: '#fef3c7', border: 'rgba(254,243,199,0.55)', fx: 'metal' },
    { id: 'rosegold',  name: 'Vàng Hồng',            minTier: 'Vang',  swatch: 'linear-gradient(135deg,#fecdd3,#be123c)',         bg: 'linear-gradient(135deg,#881337 0%,#e11d48 45%,#fda4af 100%)', text: '#fff1f2', accent: '#ffe4e6', border: 'rgba(255,228,230,0.5)',  fx: 'metal' },
    { id: 'obsidian',  name: 'Đen Obsidian',         minTier: 'VIP',   swatch: 'linear-gradient(135deg,#0f172a,#334155)',         bg: 'linear-gradient(135deg,#020617 0%,#0f172a 55%,#1e293b 100%)', text: '#f8fafc', accent: '#fbbf24', border: 'rgba(251,191,36,0.45)',  fx: 'vip' },
    { id: 'aurora',    name: 'Cực Quang Hologram',   minTier: 'VIP',   swatch: 'linear-gradient(135deg,#06b6d4,#8b5cf6,#ec4899)', bg: 'linear-gradient(135deg,#0f172a 0%,#1e1b4b 35%,#0e7490 70%,#701a75 100%)', text: '#f8fafc', accent: '#67e8f9', border: 'rgba(103,232,249,0.55)', fx: 'holo' }
  ];

  function esc(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmt(n) {
    return Number(n || 0).toLocaleString('vi-VN') + ' đ';
  }
  function fmtDT(d) {
    if (!d) return '—';
    return new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function formatCardNumber(h) {
    const raw = String(h.SoDienThoai || h.TenDangNhap || h.MaHV || '00000000').replace(/\D/g, '');
    const tail = (raw + '20270000').slice(0, 8);
    return `KN 2027  •  ${tail.slice(0, 4)}  •  ${tail.slice(4, 8)}`;
  }

  function injectStyles() {
    if (document.getElementById('knPortalStudioStyles')) return;
    const st = document.createElement('style');
    st.id = 'knPortalStudioStyles';
    st.textContent = `
      .kn-portal-wrap{display:flex;flex-direction:column;gap:20px;animation:knFadeIn .35s ease;}
      @keyframes knFadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
      .kn-hero-grid{display:grid;grid-template-columns:minmax(310px,430px) 1fr;gap:22px;align-items:start;}
      @media(max-width:960px){.kn-hero-grid{grid-template-columns:1fr;}}
      .kn-card-stage{perspective:1300px;width:100%;max-width:430px;margin:0 auto;}
      .kn-card-3d{position:relative;width:100%;aspect-ratio:1.586/1;transform-style:preserve-3d;transition:transform .72s cubic-bezier(.22,1,.36,1);cursor:pointer;border-radius:22px;}
      .kn-card-3d.is-flipped{transform:rotateY(180deg) !important;}
      .kn-card-face{position:absolute;inset:0;border-radius:22px;backface-visibility:hidden;-webkit-backface-visibility:hidden;overflow:hidden;padding:22px 24px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 22px 45px -18px rgba(15,23,42,.45),inset 0 1px 0 rgba(255,255,255,.35);}
      .kn-card-back{transform:rotateY(180deg);}
      .kn-card-shine{position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at var(--mx,30%) var(--my,20%),rgba(255,255,255,.32),transparent 55%);mix-blend-mode:overlay;transition:opacity .25s;}
      .kn-card-wave{position:absolute;inset:0;pointer-events:none;opacity:.16;background-image:radial-gradient(circle at 85% 18%,rgba(255,255,255,.7) 0,transparent 42%),repeating-linear-gradient(-25deg,rgba(255,255,255,.22) 0 1px,transparent 1px 14px);}
      .kn-card-holo::after{content:'';position:absolute;inset:-40%;pointer-events:none;background:conic-gradient(from 0deg,rgba(6,182,212,.22),rgba(168,85,247,.22),rgba(236,72,153,.22),rgba(250,204,21,.22),rgba(6,182,212,.22));animation:knSpin 9s linear infinite;mix-blend-mode:color-dodge;}
      @keyframes knSpin{to{transform:rotate(360deg)}}
      .kn-chip{width:44px;height:32px;border-radius:7px;background:linear-gradient(135deg,#fef08a,#d97706 55%,#fef08a);border:1px solid rgba(255,255,255,.5);position:relative;box-shadow:inset 0 0 6px rgba(0,0,0,.25);}
      .kn-chip::before{content:'';position:absolute;inset:6px;border:1px solid rgba(120,53,15,.45);border-radius:3px;}
      .kn-tier-pill{font-size:11px;font-weight:800;letter-spacing:1.4px;padding:5px 11px;border-radius:999px;background:rgba(255,255,255,.16);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.32);text-transform:uppercase;}
      .kn-card-num{font-family:'Courier New',monospace;font-size:17px;font-weight:700;letter-spacing:1.6px;text-shadow:0 2px 6px rgba(0,0,0,.28);}
      .kn-card-holder{font-size:15px;font-weight:800;letter-spacing:1px;text-transform:uppercase;text-shadow:0 1px 4px rgba(0,0,0,.25);}
      .kn-studio-bar{margin-top:14px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:12px 14px;box-shadow:0 4px 14px rgba(15,23,42,.04);}
      .kn-swatches{display:flex;flex-wrap:wrap;gap:9px;margin-top:9px;align-items:center;}
      .kn-swatch{width:28px;height:28px;border-radius:999px;border:2px solid #fff;box-shadow:0 0 0 1.5px #cbd5e1;cursor:pointer;position:relative;transition:transform .18s,box-shadow .18s;}
      .kn-swatch:hover{transform:scale(1.14);}
      .kn-swatch.active{box-shadow:0 0 0 2.5px #0284c7;transform:scale(1.14);}
      .kn-swatch.locked::after{content:'🔒';font-size:10px;position:absolute;right:-4px;bottom:-4px;background:#fff;border-radius:999px;padding:1px;line-height:1;box-shadow:0 1px 3px rgba(0,0,0,.25);}
      .kn-panel{background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:18px 20px;box-shadow:0 4px 16px rgba(15,23,42,.04);}
      .kn-btn{border:none;border-radius:10px;padding:9px 14px;font-weight:700;font-size:13px;cursor:pointer;transition:transform .15s,opacity .15s;}
      .kn-btn:hover{opacity:.92;transform:translateY(-1px);}
      .kn-btn-primary{background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;}
      .kn-btn-ghost{background:#f1f5f9;color:#0f172a;}
      .kn-confetti{position:fixed;width:9px;height:9px;border-radius:2px;pointer-events:none;z-index:99999;animation:knDrop 1.2s cubic-bezier(.15,.85,.35,1) forwards;}
      @keyframes knDrop{0%{opacity:1;transform:translate(0,0) rotate(0deg)}100%{opacity:0;transform:translate(var(--dx),var(--dy)) rotate(540deg)}}
    `;
    document.head.appendChild(st);
  }

  function getIdentity() {
    try {
      if (typeof window.hvDashboardData !== 'undefined' && window.hvDashboardData?.hocVien) {
        return { maHV: window.hvDashboardData.hocVien.MaHV || '', username: window.hvDashboardData.hocVien.TenDangNhap || '' };
      }
    } catch {}
    const keys = ['currentUser', 'user', 'hocvienUser', 'kinhngu_user'];
    for (const k of keys) {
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
    return { maHV: '', username: '' };
  }

  function getStorageKey(prefix, h) {
    return `kn_${prefix}_${h?.TenDangNhap || h?.MaHV || 'guest'}`;
  }

  function burstConfetti() {
    const colors = ['#0284c7', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6', '#38bdf8'];
    const cx = window.innerWidth / 2, cy = window.innerHeight / 3;
    for (let i = 0; i < 42; i++) {
      const el = document.createElement('div');
      el.className = 'kn-confetti';
      const angle = (Math.PI * 2 * i) / 42 + (Math.random() - 0.5) * 0.4;
      const dist = 90 + Math.random() * 190;
      el.style.left = cx + 'px';
      el.style.top = cy + 'px';
      el.style.background = colors[i % colors.length];
      el.style.setProperty('--dx', Math.cos(angle) * dist + 'px');
      el.style.setProperty('--dy', Math.sin(angle) * dist + 80 + 'px');
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1250);
    }
  }

  function initPortalButton() {
    injectStyles();
    const navMenu = document.querySelector('.hv-nav-menu');
    if (!navMenu || navMenu.querySelector('[data-view="hoivien-portal"]')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hv-nav-btn';
    btn.setAttribute('data-view', 'hoivien-portal');
    btn.innerHTML = '💳 Thẻ bơi, Hạng & Ví';
    btn.onclick = () => window.openHoiVienPortal();
    navMenu.insertBefore(btn, navMenu.firstChild);

    loadPortalData(false);

    const origSwitch = window.switchHvView;
    if (typeof origSwitch === 'function') {
      window.switchHvView = function (v) {
        hidePortalView();
        origSwitch(v);
      };
    }
  }

  function hidePortalView() {
    const box = document.getElementById('knHvPortalBox');
    if (box) box.style.display = 'none';
    const layout = document.getElementById('catalogView');
    if (layout) {
      Array.from(layout.children).forEach(ch => {
        if (ch.tagName !== 'ASIDE' && ch.id !== 'knHvPortalBox') ch.style.display = '';
      });
    }
  }

  async function loadPortalData(shouldRender = true) {
    const showErr = (msg) => {
      if (!shouldRender) return;
      const box = document.getElementById('knHvPortalBox');
      if (box) box.innerHTML = `<div style="padding:28px;text-align:center;color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;border-radius:16px;font-weight:600;">${esc(msg)}</div>`;
    };
    const iden = getIdentity();
    if (!iden.maHV && !iden.username) {
      const subTxt = (document.getElementById('hvProfileSub')?.textContent || '');
      const m = subTxt.match(/@([a-zA-Z0-9_.-]+)/);
      if (m) iden.username = m[1];
    }
    if (!iden.maHV && !iden.username) return showErr('Không xác định được tài khoản đang đăng nhập.');
    try {
      const qs = new URLSearchParams(iden).toString();
      const res = await fetch('/api/hoivien/tong-quan-hoivien?' + qs);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showErr(data.error || `Không tải được dữ liệu hội viên (HTTP ${res.status}).`);
      portalData = data;
      const nameEl = document.getElementById('hvProfileName');
      const subEl = document.getElementById('hvProfileSub');
      if (nameEl && data.hoSo?.HoTen) nameEl.textContent = data.hoSo.HoTen;
      if (subEl && data.hoSo && data.hoSo.MaHV && data.hoSo.MaHV !== 'NEW') {
        subEl.innerHTML = `${esc(data.hoSo.MaHV)} • <b style="color:#0284c7;">${esc(data.hoSo.TenHang)}</b>`;
      }
      if (shouldRender) renderPortalBox();
    } catch (e) {
      showErr('Lỗi kết nối máy chủ khi tải thẻ hội viên: ' + (e.message || 'Unknown'));
    }
  }

  window.openHoiVienPortal = async function () {
    injectStyles();
    const layout = document.getElementById('catalogView');
    if (!layout) return;

    Array.from(layout.children).forEach(ch => {
      if (ch.tagName !== 'ASIDE' && ch.id !== 'knHvPortalBox') ch.style.display = 'none';
    });

    document.querySelectorAll('.hv-nav-btn').forEach(b => b.classList.remove('active'));
    const btn = document.querySelector('[data-view="hoivien-portal"]');
    if (btn) btn.classList.add('active');

    let box = document.getElementById('knHvPortalBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'knHvPortalBox';
      layout.appendChild(box);
    }
    box.style.display = 'block';
    box.innerHTML = '<div style="padding:34px;text-align:center;color:#64748b;">Đang tải thẻ hội viên & ví trả trước...</div>';
    isFlipped = false;
    await loadPortalData(true);
  };

  function getActiveSkin(h) {
    const tier = TIER_META[h.HangThanhVien] ? h.HangThanhVien : 'Chuan';
    if (!currentSkinId) {
      const saved = localStorage.getItem(getStorageKey('card_skin', h));
      currentSkinId = saved || TIER_META[tier].defaultSkin;
    }
    return SKINS.find(s => s.id === currentSkinId) || SKINS[0];
  }

  window.knSelectCardSkin = function (skinId) {
    if (!portalData?.hoSo) return;
    const h = portalData.hoSo;
    const skin = SKINS.find(s => s.id === skinId);
    if (!skin) return;
    currentSkinId = skin.id;
    const userLevel = TIER_ORDER[h.HangThanhVien] ?? 0;
    const reqLevel = TIER_ORDER[skin.minTier] ?? 0;
    if (userLevel >= reqLevel) {
      localStorage.setItem(getStorageKey('card_skin', h), skin.id);
    }
    renderPortalBox();
  };

  window.knActivateNewCard = function () {
    if (!portalData?.hoSo) return;
    localStorage.setItem(getStorageKey('card_activated', portalData.hoSo), '1');
    burstConfetti();
    renderPortalBox();
  };

  window.knFlipCard = function () {
    isFlipped = !isFlipped;
    const el = document.getElementById('knCard3D');
    if (el) el.classList.toggle('is-flipped', isFlipped);
  };

  window.knDownloadCardPNG = function () {
    if (!portalData?.hoSo) return;
    const h = portalData.hoSo;
    const skin = getActiveSkin(h);
    const tierInfo = TIER_META[h.HangThanhVien] || TIER_META.Chuan;
    const canvas = document.createElement('canvas');
    canvas.width = 860;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');

    const cols = skin.swatch.match(/#[0-9a-fA-F]{3,6}/g) || ['#0284c7', '#0c4a6e'];
    const grad = ctx.createLinearGradient(0, 0, 860, 540);
    grad.addColorStop(0, cols[0]);
    grad.addColorStop(1, cols[cols.length - 1]);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(0, 0, 860, 540, 36);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.arc(740, 110, 180, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = skin.text;
    ctx.font = 'bold 28px Segoe UI, sans-serif';
    ctx.fillText('KÌNH NGƯ SWIM CLUB', 52, 82);
    ctx.font = 'bold 20px Segoe UI, sans-serif';
    ctx.fillStyle = skin.accent;
    ctx.fillText(tierInfo.badge + ' MEMBER', 620, 80);

    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.roundRect(52, 165, 86, 62, 12);
    ctx.fill();

    ctx.fillStyle = skin.text;
    ctx.font = 'bold 34px Courier New, monospace';
    ctx.fillText(formatCardNumber(h), 52, 330);

    ctx.font = '18px Segoe UI, sans-serif';
    ctx.fillStyle = skin.accent;
    ctx.fillText('CHỦ THẺ HỘI VIÊN', 52, 425);
    ctx.fillStyle = skin.text;
    ctx.font = 'bold 30px Segoe UI, sans-serif';
    ctx.fillText(String(h.HoTen || 'HỘI VIÊN').toUpperCase(), 52, 468);

    ctx.font = 'bold 22px Segoe UI, sans-serif';
    ctx.fillStyle = skin.accent;
    ctx.fillText(tierInfo.name, 650, 468);

    const a = document.createElement('a');
    a.download = `The-Hoi-Vien-Kinh-Ngu-${h.TenDangNhap || h.MaHV || 'card'}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  };

  function bindCardTilt() {
    const card = document.getElementById('knCard3D');
    if (!card) return;
    card.onmousemove = (e) => {
      if (isFlipped) return;
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      const rx = (0.5 - y) * 14;
      const ry = (x - 0.5) * 16;
      card.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      card.querySelectorAll('.kn-card-shine').forEach(sh => {
        sh.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
        sh.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      });
    };
    card.onmouseleave = () => {
      if (!isFlipped) card.style.transform = 'rotateX(0deg) rotateY(0deg)';
    };
  }

  function renderPortalBox() {
    const box = document.getElementById('knHvPortalBox');
    if (!box || !portalData) return;
    const h = portalData.hoSo || {};
    const tier = TIER_META[h.HangThanhVien] ? h.HangThanhVien : 'Chuan';
    const tierInfo = TIER_META[tier];
    const userLevel = TIER_ORDER[tier] ?? 0;
    const skin = getActiveSkin(h);
    const isLockedPreview = (TIER_ORDER[skin.minTier] ?? 0) > userLevel;
    const isNewPending = h.MaHV === 'NEW' && localStorage.getItem(getStorageKey('card_activated', h)) !== '1';
    const qrData = h.MaQRDinhDanh || ('KN-' + (h.TenDangNhap || h.MaHV || 'MEMBER'));
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(qrData)}`;

    if (isNewPending) {
      box.innerHTML = `
        <div class="kn-portal-wrap">
          <div class="kn-panel" style="text-align:center;padding:34px 24px;background:linear-gradient(180deg,#f0f9ff,#ffffff);">
            <div style="font-size:13px;font-weight:800;color:#0284c7;letter-spacing:1px;text-transform:uppercase;">Chào mừng đến với Kình Ngư Swim Club</div>
            <h2 style="margin:8px 0 10px;font-size:24px;color:#0f172a;">Kích hoạt Thẻ Hội viên Điện tử của bạn</h2>
            <p style="max-width:520px;margin:0 auto 22px;color:#475569;font-size:14px;line-height:1.6;">
              Tài khoản <b>${esc(h.HoTen || h.TenDangNhap)}</b> đã sẵn sàng nhận thẻ <b>Hạng Chuẩn</b> miễn phí với mã QR định danh, tùy chỉnh màu thẻ và tích điểm thăng hạng lên Bạc, Vàng, Kình Ngư VIP.
            </p>
            <div style="max-width:360px;margin:0 auto 24px;aspect-ratio:1.586/1;border-radius:20px;background:${skin.bg};opacity:.85;display:flex;flex-direction:column;justify-content:center;align-items:center;color:#fff;box-shadow:0 18px 36px -14px rgba(2,132,199,.45);border:1.5px solid rgba(255,255,255,.4);">
              <div style="font-size:34px;margin-bottom:6px;">🌊</div>
              <div style="font-weight:800;font-size:16px;letter-spacing:1px;">${esc(String(h.HoTen || 'HỘI VIÊN').toUpperCase())}</div>
              <div style="font-size:12px;opacity:.85;margin-top:4px;">THẺ HẠNG CHUẨN • CHỜ KÍCH HOẠT</div>
            </div>
            <button type="button" class="kn-btn kn-btn-primary" style="padding:13px 26px;font-size:15px;border-radius:14px;" onclick="window.knActivateNewCard()">
              ✨ Kích hoạt Thẻ Hội viên Kình Ngư (Miễn phí)
            </button>
          </div>
        </div>
      `;
      return;
    }

    const swatchesHtml = SKINS.map(s => {
      const locked = (TIER_ORDER[s.minTier] ?? 0) > userLevel;
      const active = s.id === skin.id;
      return `<button type="button" class="kn-swatch ${active ? 'active' : ''} ${locked ? 'locked' : ''}"
        style="background:${s.swatch};" title="${esc(s.name)}${locked ? ' (Mở khóa từ ' + TIER_META[s.minTier].name + ')' : ''}"
        onclick="window.knSelectCardSkin('${s.id}')"></button>`;
    }).join('');

    const walletHtml = !h.DaKichHoatVi
      ? `<div class="kn-panel" style="background:#f8fafc;border:1.5px dashed #94a3b8;">
           <div style="font-weight:800;font-size:15px;color:#0f172a;">💳 Ví trả trước Kình Ngư (Chưa kích hoạt)</div>
           <p style="font-size:13px;color:#475569;margin:6px 0 12px;line-height:1.55;">
             Bơi không cần mang tiền mặt, <b>miễn cọc 50.000đ</b> khi nhận tủ đồ & vòng tay QR, thanh toán Pro-Shop 1 chạm.
           </p>
           <button type="button" class="kn-btn kn-btn-primary" onclick="alert('Để kích hoạt Ví trả trước (miễn phí, nạp tối thiểu 50.000đ), bạn chỉ cần báo SĐT tại quầy Lễ tân Kình Ngư!')">
             Hướng dẫn mở Ví tại quầy
           </button>
         </div>`
      : `<div class="kn-panel" style="background:linear-gradient(135deg,#ecfdf5,#ffffff);border-color:#a7f3d0;">
           <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
             <div>
               <div style="font-size:12px;font-weight:700;color:#047857;text-transform:uppercase;">Số dư Ví trả trước</div>
               <div style="font-size:26px;font-weight:900;color:#065f46;margin-top:2px;">${fmt(h.SoDuVi)}</div>
             </div>
             <span style="background:#d1fae5;color:#065f46;font-weight:800;font-size:12px;padding:6px 12px;border-radius:999px;">Đã kích hoạt</span>
           </div>
         </div>`;

    const theBoiList = Array.isArray(portalData.danhSachThe) ? portalData.danhSachThe : (Array.isArray(portalData.theBoi) ? portalData.theBoi : []);
    const theBoiHtml = theBoiList.length
      ? theBoiList.map(t => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc;">
            <div>
              <div style="font-weight:800;color:#0f172a;font-size:14px;">🎫 ${esc(t.TenGoi || 'Thẻ Swim Pass')}</div>
              <div style="font-size:12px;color:#64748b;margin-top:2px;">Hạn dùng: ${fmtDT(t.NgayHetHan)}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-weight:900;color:#0284c7;font-size:15px;">${t.SoLuotConLai != null ? (t.SoLuotConLai + ' lượt') : 'Không giới hạn'}</div>
              <div style="font-size:11px;color:#059669;font-weight:700;">${esc(t.TrangThai || 'Đang hoạt động')}</div>
            </div>
          </div>`).join('')
      : `<div style="font-size:13px;color:#64748b;padding:12px 0;">Bạn chưa có thẻ Swim Pass nào đang hoạt động. Ghé quầy Lễ tân để mua gói 10 lượt / tháng với ưu đãi hội viên nhé!</div>`;

    box.innerHTML = `
      <div class="kn-portal-wrap">
        <div class="kn-hero-grid">
          <div>
            <div class="kn-card-stage">
              <div id="knCard3D" class="kn-card-3d ${isFlipped ? 'is-flipped' : ''}" onclick="window.knFlipCard()" title="Bấm để lật xem mã QR mặt sau">
                <div class="kn-card-face ${skin.fx === 'holo' ? 'kn-card-holo' : ''}" style="background:${skin.bg};color:${skin.text};border:1.5px solid ${skin.border};">
                  <div class="kn-card-wave"></div>
                  <div class="kn-card-shine"></div>
                  <div style="display:flex;justify-content:space-between;align-items:center;position:relative;z-index:2;">
                    <div style="display:flex;align-items:center;gap:8px;">
                      <span style="font-size:20px;">🌊</span>
                      <div>
                        <div style="font-weight:900;font-size:13px;letter-spacing:1.2px;">KÌNH NGƯ</div>
                        <div style="font-size:10px;opacity:.8;letter-spacing:1px;">SWIM CLUB</div>
                      </div>
                    </div>
                    <span class="kn-tier-pill" style="color:${skin.accent};">${esc(tierInfo.badge)}</span>
                  </div>
                  <div style="display:flex;align-items:center;justify-content:space-between;position:relative;z-index:2;">
                    <div class="kn-chip"></div>
                    <div style="font-size:11px;opacity:.82;font-weight:600;">↺ Bấm lật xem QR</div>
                  </div>
                  <div style="position:relative;z-index:2;">
                    <div class="kn-card-num">${esc(formatCardNumber(h))}</div>
                    <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:10px;">
                      <div>
                        <div style="font-size:10px;opacity:.75;letter-spacing:1px;">CHỦ THẺ</div>
                        <div class="kn-card-holder">${esc(h.HoTen || h.TenDangNhap || 'HỘI VIÊN')}</div>
                      </div>
                      <div style="text-align:right;">
                        <div style="font-size:10px;opacity:.75;">ĐIỂM TÍCH LŨY</div>
                        <div style="font-weight:900;font-size:15px;color:${skin.accent};">${Number(h.DiemTichLuy || 0).toLocaleString('vi-VN')} pts</div>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="kn-card-face kn-card-back" style="background:${skin.bg};color:${skin.text};border:1.5px solid ${skin.border};">
                  <div class="kn-card-wave"></div>
                  <div style="display:flex;justify-content:space-between;align-items:center;position:relative;z-index:2;">
                    <div style="font-size:12px;font-weight:800;letter-spacing:1px;">MÃ QR ĐỊNH DANH HỘI VIÊN</div>
                    <span class="kn-tier-pill" style="color:${skin.accent};">${esc(tierInfo.name)}</span>
                  </div>
                  <div style="display:flex;gap:16px;align-items:center;position:relative;z-index:2;">
                    <div style="background:#fff;padding:7px;border-radius:12px;box-shadow:0 8px 20px rgba(0,0,0,.22);">
                      <img src="${qrUrl}" alt="QR Hội viên" style="width:96px;height:96px;display:block;" />
                    </div>
                    <div style="font-size:12px;line-height:1.55;">
                      <div style="font-weight:800;font-size:14px;">${esc(h.HoTen || '')}</div>
                      <div style="opacity:.85;">Mã: <b>${esc(qrData)}</b></div>
                      <div style="opacity:.85;margin-top:4px;">Đưa mã này tại quầy Lễ tân để check-in, trừ lượt Swim Pass hoặc thanh toán Ví.</div>
                    </div>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;opacity:.85;position:relative;z-index:2;">
                    <span>Kình Ngư Swim Club • Huế</span>
                    <span>↺ Bấm để quay mặt trước</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="kn-studio-bar">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <div style="font-size:12px;font-weight:800;color:#0f172a;">🎨 Card Studio: <span style="color:#0284c7;">${esc(skin.name)}</span></div>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="kn-btn kn-btn-ghost" style="padding:5px 10px;font-size:12px;" onclick="window.knFlipCard()">↺ Lật thẻ</button>
                  <button type="button" class="kn-btn kn-btn-primary" style="padding:5px 10px;font-size:12px;" onclick="window.knDownloadCardPNG()">⬇ Lưu PNG</button>
                </div>
              </div>
              <div class="kn-swatches">${swatchesHtml}</div>
              ${isLockedPreview ? `<div style="margin-top:9px;font-size:12px;color:#b45309;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:7px 10px;">🔒 Đang xem trước skin độc quyền của <b>${esc(TIER_META[skin.minTier].name)}</b>. Tích điểm thăng hạng để mở khóa lưu vĩnh viễn!</div>` : ''}
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:14px;">
            <div class="kn-panel">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                <div>
                  <div style="font-size:12px;font-weight:700;color:#64748b;text-transform:uppercase;">Hạng thành viên hiện tại</div>
                  <div style="font-size:22px;font-weight:900;color:#0f172a;margin-top:2px;">${esc(tierInfo.name)}</div>
                </div>
                <div style="text-align:right;">
                  <div style="font-size:12px;color:#64748b;">Lượt tặng tháng này</div>
                  <div style="font-size:18px;font-weight:900;color:#0284c7;">${Number(h.LuotBoiTangConLai ?? h.LuotTangThangConLai ?? 0)} lượt</div>
                </div>
              </div>
              <div style="margin-top:12px;">
                <div style="display:flex;justify-content:space-between;font-size:12px;color:#475569;margin-bottom:5px;">
                  <span>Tiến trình thăng hạng</span>
                  <b>${h.HangTiepTheo ? `Cần thêm ${Number(h.DiemCanThem || 0)} điểm lên ${esc(h.HangTiepTheo)}` : 'Đã đạt hạng cao nhất 🏆'}</b>
                </div>
                <div style="height:9px;background:#e2e8f0;border-radius:999px;overflow:hidden;">
                  <div style="height:100%;width:${Math.min(100, Math.max(4, Number(h.PhanTramTienTrinh || 0)))}%;background:linear-gradient(90deg,#0284c7,#38bdf8);border-radius:999px;"></div>
                </div>
              </div>
              <div style="margin-top:14px;display:flex;flex-direction:column;gap:6px;">
                ${tierInfo.perks.map(p => `<div style="font-size:13px;color:#334155;">✔ ${esc(p)}</div>`).join('')}
              </div>
            </div>

            ${walletHtml}
          </div>
        </div>

        <div class="kn-panel">
          
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
            <div style="font-weight:800;font-size:15px;color:#0f172a;">🎫 Thẻ bơi Swim Pass của bạn</div>
            <button type="button" class="kn-btn kn-btn-primary" style="padding:7px 14px;font-size:13px;" onclick="window.knOpenBuySwimPass()">+ Đăng ký thẻ mới</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">${theBoiHtml}</div>
        </div>
      </div>
    `;
    bindCardTilt();
  }

  
  let swimPassPackages = [];
  let selectedPkgId = null;
  let selectedPayMethod = 'ViTraTruoc';

  window.knCloseBuySwimPass = function () {
    const m = document.getElementById('knSwimPassModal');
    if (m) m.remove();
  };

  window.knSelectSwimPkg = function (maGoi) {
    selectedPkgId = maGoi;
    renderSwimPassModal();
  };

  window.knSelectSwimPay = function (pt) {
    selectedPayMethod = pt;
    renderSwimPassModal();
  };

  window.knOpenBuySwimPass = async function () {
    if (!portalData?.hoSo) return;
    const h = portalData.hoSo;
    selectedPayMethod = h.DaKichHoatVi ? 'ViTraTruoc' : 'ChuyenKhoan';
    let modal = document.getElementById('knSwimPassModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'knSwimPassModal';
      modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);backdrop-filter:blur(4px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';
      modal.onclick = (e) => { if (e.target === modal) window.knCloseBuySwimPass(); };
      document.body.appendChild(modal);
    }
    modal.innerHTML = '<div style="background:#fff;border-radius:20px;padding:28px;max-width:560px;width:100%;text-align:center;color:#64748b;">Đang tải danh sách gói Swim Pass...</div>';
    try {
      const res = await fetch('/api/hoivien/goi-swim-pass?hang=' + encodeURIComponent(h.HangThanhVien || 'Chuan'));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không tải được gói thẻ');
      swimPassPackages = Array.isArray(data) ? data : [];
      selectedPkgId = swimPassPackages[0]?.MaGoi || null;
      renderSwimPassModal();
    } catch (e) {
      modal.innerHTML = `<div style="background:#fff;border-radius:20px;padding:26px;max-width:460px;width:100%;text-align:center;color:#b91c1c;">${esc(e.message)}<div style="margin-top:14px;"><button class="kn-btn kn-btn-ghost" onclick="window.knCloseBuySwimPass()">Đóng</button></div></div>`;
    }
  };

  function renderSwimPassModal() {
    const modal = document.getElementById('knSwimPassModal');
    if (!modal || !portalData?.hoSo) return;
    const h = portalData.hoSo;
    const pkg = swimPassPackages.find(p => p.MaGoi === selectedPkgId) || swimPassPackages[0];
    const notEnoughWallet = selectedPayMethod === 'ViTraTruoc' && (!h.DaKichHoatVi || Number(h.SoDuVi || 0) < Number(pkg?.GiaSauUuDai || 0));

    const cardsHtml = swimPassPackages.map(g => {
      const active = g.MaGoi === pkg?.MaGoi;
      const discounted = Number(g.GiaSauUuDai) < Number(g.DonGiaGoc);
      return `<div onclick="window.knSelectSwimPkg('${esc(g.MaGoi)}')" style="cursor:pointer;padding:12px 14px;border-radius:14px;border:2px solid ${active ? '#0284c7' : '#e2e8f0'};background:${active ? '#f0f9ff' : '#fff'};display:flex;justify-content:space-between;align-items:center;gap:10px;transition:.15s;">
        <div>
          <div style="font-weight:800;font-size:14px;color:#0f172a;">${esc(g.TenGoi)} ${g.LaTheGiaDinh ? '<span style="font-size:11px;background:#fef3c7;color:#b45309;padding:2px 7px;border-radius:999px;margin-left:4px;">Cả nhà</span>' : ''}</div>
          <div style="font-size:12px;color:#64748b;margin-top:3px;">${g.SoLuot ? (g.SoLuot + ' lượt bơi') : 'Bơi không giới hạn'} • Hạn ${g.ThoiHanNgay || 30} ngày</div>
        </div>
        <div style="text-align:right;white-space:nowrap;">
          ${discounted ? `<div style="font-size:11px;color:#94a3b8;text-decoration:line-through;">${fmt(g.DonGiaGoc)}</div>` : ''}
          <div style="font-weight:900;font-size:15px;color:#0284c7;">${fmt(g.GiaSauUuDai)}</div>
        </div>
      </div>`;
    }).join('');

    const qrContent = `KINHNGU ${h.TenDangNhap || h.MaHV || ''} ${pkg?.MaGoi || ''}`;
    const ckHtml = selectedPayMethod === 'ChuyenKhoan' && pkg ? `
      <div style="margin-top:10px;padding:12px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;display:flex;gap:12px;align-items:center;">
        <img src="https://api.qrserver.com/v1/create-qr-code/?size=96x96&data=${encodeURIComponent(qrContent)}" style="width:76px;height:76px;border-radius:8px;background:#fff;padding:4px;" />
        <div style="font-size:12px;color:#334155;line-height:1.5;">
          <div><b>Chuyển khoản nhanh Kình Ngư Swim Club</b></div>
          <div>Số tiền: <b style="color:#0284c7;">${fmt(pkg.GiaSauUuDai)}</b></div>
          <div>Nội dung: <b>${esc(qrContent)}</b></div>
        </div>
      </div>` : '';

    modal.innerHTML = `
      <div style="background:#fff;border-radius:22px;padding:22px 24px;max-width:560px;width:100%;max-height:90vh;overflow:auto;box-shadow:0 24px 60px rgba(15,23,42,.28);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div>
            <div style="font-size:18px;font-weight:900;color:#0f172a;">🎫 Đăng ký Thẻ bơi Swim Pass</div>
            <div style="font-size:12px;color:#64748b;">Giá đã tự động áp dụng ưu đãi <b>${esc(h.TenHang || 'Hạng Chuẩn')}</b></div>
          </div>
          <button type="button" class="kn-btn kn-btn-ghost" style="padding:6px 10px;" onclick="window.knCloseBuySwimPass()">✕</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:8px;max-height:250px;overflow:auto;padding-right:2px;">${cardsHtml || '<div style="color:#64748b;">Chưa có gói thẻ nào.</div>'}</div>

        <div style="margin-top:16px;">
          <div style="font-size:12px;font-weight:800;color:#334155;margin-bottom:8px;text-transform:uppercase;">Phương thức thanh toán</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button type="button" onclick="window.knSelectSwimPay('ViTraTruoc')" style="padding:10px;border-radius:12px;border:2px solid ${selectedPayMethod === 'ViTraTruoc' ? '#0284c7' : '#e2e8f0'};background:${selectedPayMethod === 'ViTraTruoc' ? '#f0f9ff' : '#fff'};cursor:pointer;text-align:left;">
              <div style="font-weight:800;font-size:13px;color:#0f172a;">💳 Ví trả trước</div>
              <div style="font-size:11px;color:#64748b;margin-top:2px;">Số dư: ${h.DaKichHoatVi ? fmt(h.SoDuVi) : 'Chưa kích hoạt'}</div>
            </button>
            <button type="button" onclick="window.knSelectSwimPay('ChuyenKhoan')" style="padding:10px;border-radius:12px;border:2px solid ${selectedPayMethod === 'ChuyenKhoan' ? '#0284c7' : '#e2e8f0'};background:${selectedPayMethod === 'ChuyenKhoan' ? '#f0f9ff' : '#fff'};cursor:pointer;text-align:left;">
              <div style="font-weight:800;font-size:13px;color:#0f172a;">🏦 Chuyển khoản QR</div>
              <div style="font-size:11px;color:#64748b;margin-top:2px;">Kích hoạt thẻ ngay</div>
            </button>
          </div>
          ${notEnoughWallet ? '<div style="margin-top:8px;font-size:12px;color:#b91c1c;background:#fef2f2;padding:7px 10px;border-radius:9px;">Số dư Ví chưa đủ cho gói này — hãy chọn <b>Chuyển khoản QR</b> hoặc nạp thêm tại quầy.</div>' : ''}
          ${ckHtml}
        </div>

        <div id="knSwimPassErr" style="margin-top:10px;font-size:12px;color:#b91c1c;font-weight:600;"></div>
        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="kn-btn kn-btn-ghost" onclick="window.knCloseBuySwimPass()">Hủy</button>
          <button type="button" id="knBtnConfirmSwimPass" class="kn-btn kn-btn-primary" ${(!pkg || notEnoughWallet) ? 'disabled style="opacity:.5;cursor:not-allowed;"' : ''} onclick="window.knSubmitBuySwimPass()">
            Xác nhận đăng ký • ${pkg ? fmt(pkg.GiaSauUuDai) : ''}
          </button>
        </div>
      </div>
    `;
  }

  window.knSubmitBuySwimPass = async function () {
    if (!portalData?.hoSo || !selectedPkgId) return;
    const btn = document.getElementById('knBtnConfirmSwimPass');
    const errEl = document.getElementById('knSwimPassErr');
    if (errEl) errEl.textContent = '';
    if (btn) { btn.disabled = true; btn.textContent = 'Đang kích hoạt thẻ...'; }
    try {
      const h = portalData.hoSo;
      const iden = getIdentity();
      const res = await fetch('/api/hoivien/dang-ky-swim-pass', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          maHV: h.MaHV || iden.maHV || '',
          username: h.TenDangNhap || h.SoDienThoai || iden.username || '',
          maGoi: selectedPkgId,
          phuongThucTT: selectedPayMethod
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Đăng ký thất bại.');
      window.knCloseBuySwimPass();
      burstConfetti();
      alert(data.message || 'Đăng ký thẻ Swim Pass thành công!');
      await loadPortalData(true);
    } catch (e) {
      if (errEl) errEl.textContent = e.message || 'Có lỗi xảy ra.';
      if (btn) { btn.disabled = false; btn.textContent = 'Thử lại'; }
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    initPortalButton();
    setTimeout(initPortalButton, 600);
    setTimeout(initPortalButton, 1600);
  });
})();
(function(){var s=document.createElement('script');s.src='/lixi-tet.js?v=2027';document.head.appendChild(s);})();

(function(){var s=document.createElement('script');s.src='/lixi-tet.js?v=2027';document.head.appendChild(s);})();

/* ==========================================================================
   KÌNH NGƯ HUẾ — MODULE LOGIC SỰ KIỆN ƯU ĐÃI & QUÀ TẶNG (ĐỢT 5B — KIỂU 2)
   Promo Topbar mảnh + Popup Chiến Dịch 3D + Inline Rules + SVG Icons
   Dùng chung cho public/index.html, public/hocvien.html, public/quanly.html
   ========================================================================== */
(function (global) {
  'use strict';

  const STORAGE_SELECTED_EVENT = 'kn_selected_event_id';
  const STORAGE_TOPBAR_CLOSED_AT = 'kn_event_topbar_closed_at';
  const STORAGE_MODAL_CLOSED_AT = 'kn_event_modal_closed_at';
  const STORAGE_MODAL_MUTE = 'kn_event_modal_mute_session';
  const STORAGE_QUICKPILL_CLOSED = 'kn_event_quickpill_closed';

  const INTERNAL_REFERRER_PATHS = [
    '/hocvien.html',
    '/giaovien.html',
    '/quanly.html',
    '/xac-thuc-chung-nhan.html'
  ];

  function isReturningFromInternalPage() {
    try {
      const ref = String(document.referrer || '').toLowerCase();
      return INTERNAL_REFERRER_PATHS.some(p => ref.includes(p));
    } catch (_) {
      return false;
    }
  }

  function escHtml(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatVND(val) {
    return Number(val || 0).toLocaleString('vi-VN') + 'đ';
  }

  function formatDateVN(iso) {
    if (!iso) return '—';
    const s = String(iso).slice(0, 10);
    const p = s.split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s;
  }

  function normalizeLoaiLop(val) {
    const s = String(val || '').trim().toLowerCase();
    if (!s) return '';
    if (s === 'trẻ em' || s === 'treem' || s === 'tre em') return 'treem';
    if (s === 'người lớn' || s === 'nguoilon' || s === 'nguoi lon') return 'nguoilon';
    return s.replace(/\s+/g, '');
  }

  function getThemeClass(chuDeMau) {
    const t = String(chuDeMau || 'ocean').trim().toLowerCase();
    if (t === 'sunset') return 'sk-theme-sunset';
    if (t === 'emerald') return 'sk-theme-emerald';
    return 'sk-theme-ocean';
  }

  function getScopeLabel(ev) {
    if (!ev) return 'Mọi khóa học';
    if (ev.TenKhoaHocApDung) return `Chỉ khóa ${ev.TenKhoaHocApDung}`;
    if (ev.MaKhoaHocApDung) return `Chỉ khóa ${ev.MaKhoaHocApDung}`;
    if (ev.LoaiLopApDung) return `Áp dụng khóa ${ev.LoaiLopApDung}`;
    return 'Áp dụng mọi khóa học';
  }

  // ==================== CRISP INLINE SVG ICON HELPER ====================
  const SVG_ICONS = {
    gift: '<path d="M20 12v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8"/><rect x="2" y="7" width="20" height="5" rx="1"/><path d="M12 22V7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/>',
    goggles: '<path d="M2 13c0-3 2.5-5 5.5-5 2.2 0 3.7 1.1 4.5 2.2.8-1.1 2.3-2.2 4.5-2.2 3 0 5.5 2 5.5 5 0 3.2-2.4 5-5.5 5-2.3 0-3.8-1.1-4.5-2.4-.7 1.3-2.2 2.4-4.5 2.4C4.4 18 2 16.2 2 13z"/><circle cx="7.5" cy="13" r="2.2"/><circle cx="16.5" cy="13" r="2.2"/>',
    bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    flame: '<path d="M12 2c.6 3.2-1.2 5.3-2.5 6.8C8 10.5 7 12.1 7 14a5 5 0 0 0 10 0c0-2.6-1.5-4.7-3.2-6.5-.3 1.4-1.2 2.2-2 2.5.4-2.2 1.2-4.6.2-8z"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
    clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
    check: '<circle cx="12" cy="12" r="9"/><polyline points="8.5 12.5 11 15 16 9.5"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    sparkles: '<path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8-4.8-1.7 4.8-1.7L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    arrow: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/>',
    arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="11 6 5 12 11 18"/>',
    ticket: '<path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4V7z"/><line x1="13" y1="5" x2="13" y2="19" stroke-dasharray="2 2"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    mapPin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    chevLeft: '<polyline points="15 18 9 12 15 6"/>',
    chevRight: '<polyline points="9 18 15 12 9 6"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    home: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/>'
  };

  function icon(name, extraClass) {
    const inner = SVG_ICONS[name] || SVG_ICONS.sparkles;
    const cls = extraClass ? `sk-ico ${escHtml(extraClass)}` : 'sk-ico';
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  }

  function getGiftStatusMeta(status) {
    switch (String(status || '').trim()) {
      case 'ChoDuyetPhieu':
        return { label: 'Chờ duyệt phiếu', cls: 'sk-badge-wait-approve', iconName: 'clock' };
      case 'ChoNhan':
        return { label: 'Sẵn sàng nhận quà', cls: 'sk-badge-ready', iconName: 'gift' };
      case 'DaNhan':
        return { label: 'Đã nhận quà', cls: 'sk-badge-done', iconName: 'check' };
      case 'DaHuy':
        return { label: 'Đã hủy', cls: 'sk-badge-cancel', iconName: 'close' };
      default:
        return { label: status || 'Khác', cls: 'sk-badge-draft', iconName: 'ticket' };
    }
  }

  function getEventStatusMeta(status) {
    switch (String(status || '').trim()) {
      case 'DangChay':
        return { label: 'Đang chạy', cls: 'sk-badge-done' };
      case 'TamDung':
        return { label: 'Tạm dừng', cls: 'sk-badge-paused' };
      case 'KetThuc':
        return { label: 'Đã kết thúc', cls: 'sk-badge-cancel' };
      default:
        return { label: 'Bản nháp', cls: 'sk-badge-draft' };
    }
  }

  function goggleSvgFallback(theme) {
    const stroke = theme === 'sunset' ? '#ea580c' : (theme === 'emerald' ? '#059669' : '#0284c7');
    const lens = theme === 'sunset' ? '#fb923c' : (theme === 'emerald' ? '#10b981' : '#0ea5e9');
    return `
      <svg class="sk-goggle-fallback" viewBox="0 0 220 110" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Kính bơi chống sương Kình Ngư">
        <path d="M12 56C12 42 28 32 54 32C78 32 95 40 100 50H120C125 40 142 32 166 32C192 32 208 42 208 56C208 75 188 86 164 86C140 86 124 76 118 62H102C96 76 80 86 56 86C32 86 12 75 12 56Z" fill="#0f172a" stroke="${stroke}" stroke-width="5"/>
        <ellipse cx="60" cy="59" rx="34" ry="20" fill="${lens}" stroke="#e0f2fe" stroke-width="2.5"/>
        <ellipse cx="160" cy="59" rx="34" ry="20" fill="${lens}" stroke="#e0f2fe" stroke-width="2.5"/>
        <path d="M38 51C46 44 62 43 74 47" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" opacity="0.85"/>
        <path d="M138 51C146 44 162 43 174 47" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" opacity="0.85"/>
        <rect x="98" y="48" width="24" height="12" rx="6" fill="${stroke}"/>
      </svg>`;
  }

  function renderProductDiscMedia(imgUrl, altText, theme) {
    const safeAlt = escHtml(altText || 'Kính bơi ưu đãi');
    const fallbackSvg = goggleSvgFallback(theme);
    if (!imgUrl) return fallbackSvg;
    return `
      <img src="${escHtml(imgUrl)}" alt="${safeAlt}"
           onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';" />
      <div style="display:none;width:100%;height:100%;align-items:center;justify-content:center;">${fallbackSvg}</div>
    `;
  }

  function checkCourseEligibility(ev, khoaHoc) {
    if (!ev) return { ok: true, reason: '', giamSuKien: 0 };
    if (!khoaHoc) return { ok: false, reason: 'Vui lòng chọn khóa học để kiểm tra điều kiện áp dụng.', giamSuKien: 0 };

    const maKH = String(khoaHoc.MaKhoaHoc || khoaHoc.MaKH || khoaHoc.ma || '').trim();
    const loaiLop = String(khoaHoc.LoaiLop || khoaHoc.loai || '').trim();
    const hocPhi = Number(khoaHoc.HocPhiNiemyet || khoaHoc.hocPhi || 0);

    if (Number(ev.SoSuatConLai ?? (Number(ev.SoSuatToiDa || 0) - Number(ev.SoSuatDaDung || 0))) <= 0) {
      return { ok: false, reason: `Sự kiện "${ev.TenSuKien}" đã hết suất ưu đãi.`, giamSuKien: 0 };
    }
    if (ev.MaKhoaHocApDung && String(ev.MaKhoaHocApDung).trim() !== maKH) {
      return {
        ok: false,
        reason: `Sự kiện "${ev.TenSuKien}" chỉ áp dụng cho khóa ${ev.TenKhoaHocApDung || ev.MaKhoaHocApDung}. Khóa bạn đang chọn không thuộc phạm vi sự kiện này.`,
        giamSuKien: 0
      };
    }
    if (ev.LoaiLopApDung && normalizeLoaiLop(ev.LoaiLopApDung) !== normalizeLoaiLop(loaiLop)) {
      return {
        ok: false,
        reason: `Sự kiện "${ev.TenSuKien}" chỉ áp dụng cho khóa ${ev.LoaiLopApDung} (bạn đang chọn khóa ${loaiLop || 'khác'}). Hãy chọn khóa ${ev.LoaiLopApDung} để nhận quà nhé!`,
        giamSuKien: 0
      };
    }

    const giamTien = Math.max(0, Number(ev.GiaTriGiamTien || 0));
    const phanTram = Math.max(0, Math.min(100, Number(ev.PhanTramGiam || 0)));
    const giamSuKien = giamTien + Math.round((hocPhi * phanTram) / 100);
    return { ok: true, reason: '', giamSuKien };
  }

  // ==================== SHARED LIVE COUNTDOWN ====================
  let countdownInterval = null;

  function computeRemaining(dateStr) {
    if (!dateStr) return { d: 0, h: 0, m: 0, s: 0, expired: true };
    const parts = String(dateStr).slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return { d: 0, h: 0, m: 0, s: 0, expired: true };
    const target = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);
    const diff = target.getTime() - Date.now();
    if (diff <= 0) return { d: 0, h: 0, m: 0, s: 0, expired: true };
    const totalSec = Math.floor(diff / 1000);
    return {
      d: Math.floor(totalSec / 86400),
      h: Math.floor((totalSec % 86400) / 3600),
      m: Math.floor((totalSec % 3600) / 60),
      s: totalSec % 60,
      expired: false
    };
  }

  function pad2(n) {
    return String(Math.max(0, Number(n || 0))).padStart(2, '0');
  }

  function tickAllCountdowns() {
    document.querySelectorAll('[data-sk-countdown]').forEach(el => {
      const endDate = el.getAttribute('data-sk-countdown');
      const mode = el.getAttribute('data-sk-cd-mode') || 'boxes';
      const rem = computeRemaining(endDate);
      if (mode === 'topbar') {
        el.textContent = rem.expired
          ? 'Hết hạn'
          : `${rem.d}n : ${pad2(rem.h)}g : ${pad2(rem.m)}p`;
      } else if (mode === 'compact') {
        el.textContent = rem.expired
          ? 'Đã hết hạn'
          : `${rem.d}n : ${pad2(rem.h)}g : ${pad2(rem.m)}p : ${pad2(rem.s)}s`;
      } else {
        const dEl = el.querySelector('[data-cd="d"]');
        const hEl = el.querySelector('[data-cd="h"]');
        const mEl = el.querySelector('[data-cd="m"]');
        const sEl = el.querySelector('[data-cd="s"]');
        if (dEl) dEl.textContent = pad2(rem.d);
        if (hEl) hEl.textContent = pad2(rem.h);
        if (mEl) mEl.textContent = pad2(rem.m);
        if (sEl) sEl.textContent = pad2(rem.s);
      }
    });
  }

  function startCountdownLoop() {
    tickAllCountdowns();
    if (!countdownInterval) {
      countdownInterval = setInterval(tickAllCountdowns, 1000);
    }
  }

  // ==================== COPY & CELEBRATION POPUP ====================
  async function copyText(text, btnEl) {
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
        const oldHtml = btnEl.innerHTML;
        btnEl.innerHTML = `${icon('check')} Đã sao chép`;
        setTimeout(() => { btnEl.innerHTML = oldHtml; }, 1600);
      }
    } catch (_) {
      alert('Mã nhận quà của bạn: ' + val);
    }
  }

  function showCelebratePopup({ maPhieuDK, maNhanQua, tenDungCu, tenSuKien, message, onOpenGifts }) {
    const old = document.getElementById('skCelebrateOverlay');
    if (old) old.remove();

    const colors = ['#0284c7', '#fbbf24', '#10b981', '#f97316', '#38bdf8', '#ec4899'];
    let confettiHtml = '';
    for (let i = 0; i < 24; i++) {
      const left = Math.round((i / 24) * 96) + 2;
      const color = colors[i % colors.length];
      const delay = ((i % 7) * 0.10).toFixed(2);
      const dur = (1.7 + (i % 4) * 0.35).toFixed(2);
      confettiHtml += `<span class="sk-confetti-piece" style="left:${left}%;background:${color};--delay:${delay}s;--dur:${dur}s;"></span>`;
    }

    const overlay = document.createElement('div');
    overlay.id = 'skCelebrateOverlay';
    overlay.className = 'sk-modal-backdrop';
    overlay.innerHTML = `
      <div class="sk-celebrate-card" role="dialog" aria-modal="true" aria-label="Chúc mừng nhận quà sự kiện">
        <div class="sk-confetti-layer">${confettiHtml}</div>
        <div style="position:relative;z-index:2;">
          <div style="width:58px;height:58px;margin:0 auto 10px;border-radius:50%;background:linear-gradient(135deg,#0284c7,#06b6d4);color:#fff;display:flex;align-items:center;justify-content:center;font-size:28px;box-shadow:0 10px 24px rgba(2,132,199,0.32);">
            ${icon('gift')}
          </div>
          <h3 style="margin:0 0 6px;font-size:20px;font-weight:800;color:#0f172a;">Đăng ký thành công &amp; Giữ suất quà!</h3>
          <p style="margin:0 0 8px;font-size:13.5px;color:#475569;">
            Phiếu <strong>#${escHtml(maPhieuDK)}</strong> đã được ghi nhận ưu đãi từ sự kiện
            <strong>${escHtml(tenSuKien || 'Ưu đãi Kình Ngư')}</strong>${tenDungCu ? ` — quà tặng <strong>${escHtml(tenDungCu)}</strong>` : ''}.
          </p>
          ${maNhanQua ? `
            <div style="font-size:11.5px;font-weight:700;color:#64748b;margin-top:8px;letter-spacing:0.05em;">MÃ NHẬN QUÀ CỦA BẠN</div>
            <div class="sk-celebrate-code">${escHtml(maNhanQua)}</div>
          ` : ''}
          <p style="margin:0 0 16px;font-size:12.5px;color:#64748b;">
            ${escHtml(message || 'Sau khi Quản lý duyệt phiếu, xuất trình mã này tại quầy lễ tân Park View để nhận quà.')}
          </p>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
            <button type="button" id="skCelebrateOpenGifts" style="display:inline-flex;align-items:center;gap:6px;padding:10px 18px;border:none;border-radius:12px;background:linear-gradient(135deg,#0284c7,#0ea5e9);color:#fff;font-weight:800;font-size:13.5px;cursor:pointer;">
              ${icon('ticket')} Xem Quà tặng của tôi
            </button>
            <button type="button" id="skCelebrateClose" style="padding:10px 16px;border:1px solid #cbd5e1;border-radius:12px;background:#fff;color:#334155;font-weight:700;font-size:13.5px;cursor:pointer;">
              Đóng
            </button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    let autoCloseTimer = setTimeout(() => {
      if (overlay.parentNode) overlay.remove();
    }, 2800);

    const card = overlay.querySelector('.sk-celebrate-card');
    const stopAuto = () => {
      if (autoCloseTimer) { clearTimeout(autoCloseTimer); autoCloseTimer = null; }
    };
    card.addEventListener('mouseenter', stopAuto);
    card.addEventListener('focusin', stopAuto);

    const closePopup = () => { stopAuto(); overlay.remove(); };
    overlay.addEventListener('click', e => { if (e.target === overlay) closePopup(); });
    overlay.querySelector('#skCelebrateClose').addEventListener('click', closePopup);
    overlay.querySelector('#skCelebrateOpenGifts').addEventListener('click', () => {
      closePopup();
      if (typeof onOpenGifts === 'function') onOpenGifts();
    });
  }

  // ==================== 1. CAMPAIGN 3D MODAL (SHARED BY INDEX & HOCVIEN RULES) ====================
  const modalState = {
    events: [],
    activeIdx: 0,
    view: 'offer', // 'offer' | 'rules'
    escHandler: null
  };

  function renderModalBubbles() {
    const specs = [
      { left: '8%', size: 12, dur: '9.5s', delay: '0s' },
      { left: '24%', size: 18, dur: '12s', delay: '1.8s' },
      { left: '46%', size: 10, dur: '8.5s', delay: '3.2s' },
      { left: '70%', size: 22, dur: '13s', delay: '0.9s' },
      { left: '88%', size: 14, dur: '10.5s', delay: '2.4s' }
    ];
    return specs.map(b =>
      `<span class="sk-bubble" style="left:${b.left};width:${b.size}px;height:${b.size}px;--dur:${b.dur};--delay:${b.delay};"></span>`
    ).join('');
  }

  function closeCampaignModal(recordClose = true) {
    const el = document.getElementById('skCampaignModalBackdrop');
    if (el) {
      if (recordClose) {
        try {
          const muteChk = el.querySelector('#skModalMuteCheckbox');
          if (muteChk && muteChk.checked) {
            sessionStorage.setItem(STORAGE_MODAL_MUTE, '1');
          }
          sessionStorage.setItem(STORAGE_MODAL_CLOSED_AT, String(Date.now()));
        } catch (_) {}
      }
      el.remove();
    }
    if (modalState.escHandler) {
      document.removeEventListener('keydown', modalState.escHandler);
      modalState.escHandler = null;
    }
  }

  function openCampaignModal(eventsList, startIdx, startView) {
    const list = Array.isArray(eventsList) && eventsList.length ? eventsList : modalState.events;
    if (!list.length) return;

    modalState.events = list;
    modalState.activeIdx = Math.max(0, Math.min(list.length - 1, Number(startIdx) || 0));
    modalState.view = startView === 'rules' ? 'rules' : 'offer';

    closeCampaignModal(false);

    const backdrop = document.createElement('div');
    backdrop.id = 'skCampaignModalBackdrop';
    backdrop.className = 'sk-modal-backdrop';
    document.body.appendChild(backdrop);

    const renderBody = () => {
      const ev = modalState.events[modalState.activeIdx];
      const themeCls = getThemeClass(ev.ChuDeMau);
      const toiDa = Math.max(1, Number(ev.SoSuatToiDa || 1));
      const daDung = Math.max(0, Number(ev.SoSuatDaDung || 0));
      const conLai = Math.max(0, Number(ev.SoSuatConLai ?? (toiDa - daDung)));
      const pctUsed = Math.min(100, Math.round((daDung / toiDa) * 100));
      const pctBar = Math.max(8, pctUsed);
      const isHot = conLai <= 5;
      const stockOk = ev.TonKhoQuaDu !== false;
      const ctaUrl = `hocvien.html?suKien=${encodeURIComponent(ev.MaSuKien)}`;
      const badgeText = ev.BadgeText || 'TẶNG KÍNH BƠI MIỄN PHÍ';

      const benefitParts = [];
      if (ev.TenQua) benefitParts.push(`Tặng ${Number(ev.SoLuongQuaMoiPhieu || 1)} ${ev.TenQua} miễn phí`);
      if (Number(ev.GiaTriGiamTien || 0) > 0) benefitParts.push(`Giảm trực tiếp ${formatVND(ev.GiaTriGiamTien)}`);
      if (Number(ev.PhanTramGiam || 0) > 0) benefitParts.push(`Giảm ${Number(ev.PhanTramGiam)}% học phí`);

      const paneHtml = modalState.view === 'rules'
        ? `
          <div class="sk-modal-pane">
            <div class="sk-rules-head">
              <button type="button" class="sk-rules-back" id="skRulesBackBtn">
                ${icon('arrowLeft')} Quay lại ưu đãi
              </button>
              <span class="sk-pill">${icon('file')} Thể lệ chương trình</span>
            </div>
            <h2 class="sk-title" style="font-size:22px;">${escHtml(ev.TenSuKien)}</h2>
            ${ev.MoTa ? `<p class="sk-subtitle" style="margin-bottom:10px;">${escHtml(ev.MoTa)}</p>` : ''}

            <div class="sk-rules-grid">
              <div class="sk-rule-item">
                <div>${icon('clock')} <strong>Thời gian áp dụng</strong></div>
                Từ ${formatDateVN(ev.NgayBatDau)} đến hết ${formatDateVN(ev.NgayKetThuc)} (hoặc đến khi hết suất).
              </div>
              <div class="sk-rule-item">
                <div>${icon('target')} <strong>Phạm vi áp dụng</strong></div>
                ${escHtml(getScopeLabel(ev))}.
              </div>
              <div class="sk-rule-item">
                <div>${icon('gift')} <strong>Quyền lợi ưu đãi</strong></div>
                ${escHtml(benefitParts.join(' + ') || 'Quà tặng ưu đãi tại quầy')}.
              </div>
              <div class="sk-rule-item">
                <div>${icon('sparkles')} <strong>Cộng dồn ưu đãi nhóm</strong></div>
                ${ev.ChoPhepCongDon ? 'Được cộng dồn cùng ưu đãi nhóm khóa Trẻ em.' : 'Áp dụng mức giảm cao nhất (không cộng dồn giảm tiền nhóm).'}
              </div>
              <div class="sk-rule-item">
                <div>${icon('ticket')} <strong>Xác nhận giữ suất</strong></div>
                Còn <strong>${conLai}/${toiDa}</strong> suất. Suất được giữ chính thức khi Quản lý duyệt phiếu đăng ký.
              </div>
              <div class="sk-rule-item">
                <div>${icon('mapPin')} <strong>Cách nhận quà</strong></div>
                Xuất trình mã nhận quà (<code>QSK-XXXXXX</code>) trong mục <em>Quà tặng của tôi</em> tại quầy lễ tân KS Park View.
              </div>
            </div>

            <div class="sk-cta-row">
              <a href="${ctaUrl}" class="sk-btn-cta">
                ${icon('gift')} Đăng ký giữ kính ngay ${icon('arrow')}
              </a>
              <button type="button" class="sk-btn-ghost" id="skRulesBackBtn2">
                ${icon('arrowLeft')} Xem lại quà tặng
              </button>
            </div>
          </div>
        `
        : `
          <div class="sk-modal-pane">
            <div class="sk-modal-grid">
              <div>
                <div class="sk-pill-row">
                  <span class="sk-pill">
                    <span class="sk-pill-dot" aria-hidden="true"></span>
                    ${icon('sparkles')} ${escHtml(badgeText)}
                  </span>
                  <span class="sk-scope-chip">${icon('target')} ${escHtml(getScopeLabel(ev))}</span>
                </div>

                <h2 class="sk-title">${escHtml(ev.TenSuKien)}</h2>
                <p class="sk-subtitle">${escHtml(ev.TieuDeNgan || ev.MoTa || 'Đăng ký khóa bơi tại Bể bơi KS Park View để giữ ngay suất quà tặng ưu đãi.')}</p>

                <div class="sk-cd-wrap">
                  <span class="sk-cd-label">${icon('clock')} Kết thúc sau:</span>
                  <div class="sk-countdown" data-sk-countdown="${escHtml(ev.NgayKetThuc)}" data-sk-cd-mode="boxes">
                    <div class="sk-cd-box"><span class="sk-cd-num" data-cd="d">00</span><span class="sk-cd-unit">Ngày</span></div>
                    <span class="sk-cd-sep">:</span>
                    <div class="sk-cd-box"><span class="sk-cd-num" data-cd="h">00</span><span class="sk-cd-unit">Giờ</span></div>
                    <span class="sk-cd-sep">:</span>
                    <div class="sk-cd-box"><span class="sk-cd-num" data-cd="m">00</span><span class="sk-cd-unit">Phút</span></div>
                    <span class="sk-cd-sep">:</span>
                    <div class="sk-cd-box"><span class="sk-cd-num" data-cd="s">00</span><span class="sk-cd-unit">Giây</span></div>
                  </div>
                </div>

                <div class="sk-progress-card">
                  <div class="sk-progress-head">
                    <span>${icon('ticket')} Đã giữ <strong>${daDung}/${toiDa}</strong> • Còn <strong style="color:var(--sk-accent);">${conLai} suất</strong></span>
                    ${isHot
                      ? `<span class="sk-hot-tag">${icon('flame')} Sắp cháy suất!</span>`
                      : `<span style="font-size:11.5px;opacity:0.86;">Hạn ${formatDateVN(ev.NgayKetThuc)}</span>`
                    }
                  </div>
                  <div class="sk-bar-track">
                    <div class="sk-bar-fill ${isHot ? 'is-hot' : ''}" style="width:${pctBar}%;"></div>
                  </div>
                  ${!stockOk ? `<div class="sk-stock-warn">${icon('alert')} Kho quà đang bổ sung — suất quà vẫn được ghi nhận cho bạn.</div>` : ''}
                </div>

                <div class="sk-cta-row">
                  <a href="${ctaUrl}" class="sk-btn-cta">
                    ${icon('gift')} Đăng ký giữ kính ngay ${icon('arrow')}
                  </a>
                  <button type="button" class="sk-btn-ghost" id="skOpenRulesInlineBtn">
                    ${icon('file')} Xem thể lệ
                  </button>
                </div>
              </div>

              <div class="sk-stage-col">
                <div class="sk-stage-card">
                  <div class="sk-free-seal" aria-label="Miễn phí 100 phần trăm">
                    <strong>MIỄN PHÍ</strong>
                    <span>100%</span>
                  </div>
                  <div class="sk-orbit-stage">
                    <div class="sk-orbit-ring" aria-hidden="true"></div>
                    <div class="sk-spotlight-disc">
                      ${renderProductDiscMedia(ev.HinhAnhQua, ev.TenQua || ev.TenSuKien, ev.ChuDeMau)}
                    </div>
                  </div>
                  <p class="sk-stage-name">${escHtml(ev.TenQua || 'Kính bơi Kình Ngư')}</p>
                  <p class="sk-stage-meta">
                    Tặng ${String(Number(ev.SoLuongQuaMoiPhieu || 1)).padStart(2, '0')} ${escHtml(ev.DonViTinhQua || 'cái')}/phiếu • Nhận tại quầy Park View
                  </p>
                </div>
              </div>
            </div>
          </div>
        `;

      backdrop.innerHTML = `
        <div class="sk-campaign-modal ${themeCls}" role="dialog" aria-modal="true" aria-label="Ưu đãi sự kiện Kình Ngư Huế">
          <div class="sk-caustic-layer" aria-hidden="true">
            <div class="sk-caustic-beam-a"></div>
            <div class="sk-caustic-beam-b"></div>
          </div>
          <div class="sk-bubbles" aria-hidden="true">${renderModalBubbles()}</div>
          <button type="button" class="sk-modal-x" id="skModalCloseX" aria-label="Đóng cửa sổ ưu đãi">
            ${icon('close', 'sk-ico-lg')}
          </button>

          <div class="sk-modal-content">
            ${paneHtml}

            <div class="sk-modal-footbar">
              <label class="sk-mute-opt">
                <input type="checkbox" id="skModalMuteCheckbox" />
                <span>Không hiện lại trong phiên này</span>
              </label>

              ${modalState.events.length > 1 ? `
                <div style="display:flex;align-items:center;gap:12px;">
                  <div class="sk-carousel-dots" role="tablist" aria-label="Chuyển sự kiện ưu đãi">
                    ${modalState.events.map((item, idx) => `
                      <button type="button" class="sk-dot ${idx === modalState.activeIdx ? 'active' : ''}" data-sk-dot="${idx}" aria-label="${escHtml(item.TenSuKien)}"></button>
                    `).join('')}
                  </div>
                  <div style="display:flex;gap:7px;">
                    <button type="button" class="sk-arrow-btn" id="skModalPrev" aria-label="Sự kiện trước">${icon('chevLeft')}</button>
                    <button type="button" class="sk-arrow-btn" id="skModalNext" aria-label="Sự kiện tiếp theo">${icon('chevRight')}</button>
                  </div>
                </div>
              ` : ''}
            </div>
          </div>

          <div class="sk-modal-waves" aria-hidden="true">
            <svg viewBox="0 0 1440 60" preserveAspectRatio="none">
              <path class="sk-wave-back" fill="#ffffff" d="M0,24 C260,60 520,0 780,28 C1040,56 1260,12 1440,30 L1440,60 L0,60 Z"></path>
              <path class="sk-wave-front" fill="#ffffff" d="M0,38 C320,8 660,56 980,28 C1200,10 1350,40 1440,32 L1440,60 L0,60 Z"></path>
            </svg>
          </div>
        </div>
      `;

      const muteChk = backdrop.querySelector('#skModalMuteCheckbox');
      if (muteChk) {
        try { muteChk.checked = sessionStorage.getItem(STORAGE_MODAL_MUTE) === '1'; } catch (_) {}
        muteChk.addEventListener('change', () => {
          try {
            if (muteChk.checked) sessionStorage.setItem(STORAGE_MODAL_MUTE, '1');
            else sessionStorage.removeItem(STORAGE_MODAL_MUTE);
          } catch (_) {}
        });
      }

      backdrop.querySelector('#skModalCloseX')?.addEventListener('click', () => closeCampaignModal(true));
      backdrop.querySelector('#skOpenRulesInlineBtn')?.addEventListener('click', () => {
        modalState.view = 'rules';
        renderBody();
      });
      backdrop.querySelector('#skRulesBackBtn')?.addEventListener('click', () => {
        modalState.view = 'offer';
        renderBody();
      });
      backdrop.querySelector('#skRulesBackBtn2')?.addEventListener('click', () => {
        modalState.view = 'offer';
        renderBody();
      });
      if (modalState.events.length > 1) {
        backdrop.querySelector('#skModalPrev')?.addEventListener('click', () => {
          modalState.activeIdx = (modalState.activeIdx - 1 + modalState.events.length) % modalState.events.length;
          modalState.view = 'offer';
          renderBody();
        });
        backdrop.querySelector('#skModalNext')?.addEventListener('click', () => {
          modalState.activeIdx = (modalState.activeIdx + 1) % modalState.events.length;
          modalState.view = 'offer';
          renderBody();
        });
        backdrop.querySelectorAll('[data-sk-dot]').forEach(btn => {
          btn.addEventListener('click', () => {
            modalState.activeIdx = Number(btn.getAttribute('data-sk-dot')) || 0;
            modalState.view = 'offer';
            renderBody();
          });
        });
      }

      startCountdownLoop();
    };

    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) closeCampaignModal(true);
    });
    modalState.escHandler = e => {
      if (e.key === 'Escape') closeCampaignModal(true);
    };
    document.addEventListener('keydown', modalState.escHandler);

    renderBody();
  }

  function mountBottomLeftQuickPill(events, topbarEl, fromInternal) {
    if (!Array.isArray(events) || !events.length) return;
    if (fromInternal) {
      try { sessionStorage.removeItem(STORAGE_QUICKPILL_CLOSED); } catch (_) {}
    }
    try {
      if (sessionStorage.getItem(STORAGE_QUICKPILL_CLOSED) === '1') return;
    } catch (_) {}

    const old = document.getElementById('skLeftQuickPill');
    if (old) old.remove();

    const ev = events[0];
    const themeCls = getThemeClass(ev.ChuDeMau);
    const conLai = Math.max(0, Number(ev.SoSuatConLai ?? (Number(ev.SoSuatToiDa || 0) - Number(ev.SoSuatDaDung || 0))));
    const isHot = conLai <= 5;

    const pill = document.createElement('div');
    pill.id = 'skLeftQuickPill';
    pill.className = `sk-quick-pill ${themeCls}`;
    pill.setAttribute('aria-hidden', 'true');
    pill.innerHTML = `
      <button type="button" class="sk-qp-trigger" id="skQpOpenBtn">
        <span class="sk-qp-ico">${icon('goggles')}</span>
        <span class="sk-qp-text">Tặng kính</span>
        <span class="sk-qp-sep">•</span>
        <span class="sk-qp-slot ${isHot ? 'is-hot' : ''}">Còn ${conLai} suất</span>
      </button>
      <button type="button" class="sk-qp-close" id="skQpCloseBtn" title="Ẩn nút ưu đãi" aria-label="Ẩn nút ưu đãi nhanh">
        ${icon('close')}
      </button>
    `;
    document.body.appendChild(pill);

    let dismissed = false;
    let topbarIntersecting = true;

    const syncVisibility = () => {
      if (dismissed) return;
      const y = global.scrollY || document.documentElement.scrollTop || 0;
      const showNow = y > 120 || (!topbarIntersecting && y > 44);
      pill.classList.toggle('is-visible', showNow);
      pill.setAttribute('aria-hidden', showNow ? 'false' : 'true');
    };

    if (topbarEl && typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver(entries => {
        topbarIntersecting = Boolean(entries[0] && entries[0].isIntersecting);
        syncVisibility();
      }, { threshold: 0.05 });
      io.observe(topbarEl);
    }

    global.addEventListener('scroll', syncVisibility, { passive: true });
    syncVisibility();

    pill.querySelector('#skQpOpenBtn')?.addEventListener('click', () => {
      openCampaignModal(events, 0, 'offer');
    });
    pill.querySelector('#skQpCloseBtn')?.addEventListener('click', () => {
      dismissed = true;
      try { sessionStorage.setItem(STORAGE_QUICKPILL_CLOSED, '1'); } catch (_) {}
      pill.classList.remove('is-visible');
      setTimeout(() => { if (pill.parentNode) pill.remove(); }, 280);
    });
  }

  // ==================== 2. TRANG CHỦ (INDEX.HTML — KIỂU 2: PROMO TOPBAR + POPUP 3D + NÚT GÓC TRÁI) ====================
  async function initIndexPage(options) {
    const mountSelector = options?.mountSelector || '#knEventTopbarMount';
    const mount = document.querySelector(mountSelector);
    if (!mount) return;

    try {
      const res = await fetch('/api/public/su-kien?trangChu=1');
      if (!res.ok) return;
      const data = await res.json();
      const events = Array.isArray(data?.danhSach) ? data.danhSach : [];
      if (!events.length) {
        mount.innerHTML = '';
        mount.classList.add('is-collapsed');
        return;
      }

      modalState.events = events;
      const ev = events[0];
      const themeCls = getThemeClass(ev.ChuDeMau);
      const conLai = Math.max(0, Number(ev.SoSuatConLai ?? (Number(ev.SoSuatToiDa || 0) - Number(ev.SoSuatDaDung || 0))));
      const isHot = conLai <= 5;
      const shortBadge = (ev.BadgeText && ev.BadgeText.length <= 22) ? ev.BadgeText : 'TẶNG KÍNH BƠI';
      const ctaUrl = `hocvien.html?suKien=${encodeURIComponent(ev.MaSuKien)}`;
      const fromInternal = isReturningFromInternalPage();

      // Topbar: quay về từ trang nội bộ thì hiện lại ngay; nếu bấm × trực tiếp thì chỉ ẩn 3 phút (180s)
      let showTopbar = true;
      if (fromInternal) {
        try { sessionStorage.removeItem(STORAGE_TOPBAR_CLOSED_AT); } catch (_) {}
      } else {
        try {
          const closedAt = Number(sessionStorage.getItem(STORAGE_TOPBAR_CLOSED_AT) || 0);
          if (closedAt > 0 && (Date.now() - closedAt) < 180000) {
            showTopbar = false;
          }
        } catch (_) {}
      }

      if (showTopbar) {
        mount.className = `sk-topbar-mount ${themeCls}`;
        mount.innerHTML = `
          <div class="sk-promo-topbar" role="region" aria-label="Thông báo sự kiện ưu đãi">
            <div class="sk-promo-topbar-inner">
              <span class="sk-tb-badge">
                ${icon('goggles')} ${escHtml(shortBadge)}
              </span>
              <span class="sk-tb-title" title="${escHtml(ev.TenSuKien)}">${escHtml(ev.TenSuKien)}</span>
              <span class="sk-tb-cd" title="Thời gian còn lại">
                ${icon('clock')} <span data-sk-countdown="${escHtml(ev.NgayKetThuc)}" data-sk-cd-mode="topbar">...</span>
              </span>
              <span class="sk-tb-slot ${isHot ? 'is-hot' : ''}">
                ${isHot ? icon('flame') : icon('bolt')} Còn ${conLai} suất
              </span>
              <div class="sk-tb-actions">
                <button type="button" class="sk-tb-btn-view" id="skTopbarViewBtn">
                  ${icon('sparkles')} Xem ưu đãi
                </button>
                <a href="${ctaUrl}" class="sk-tb-btn-cta">
                  Nhận ngay ${icon('arrow')}
                </a>
              </div>
            </div>
            <button type="button" class="sk-tb-close" id="skTopbarCloseBtn" title="Ẩn thanh ưu đãi (3 phút)" aria-label="Đóng thanh ưu đãi">
              ${icon('close')}
            </button>
          </div>
        `;

        mount.querySelector('#skTopbarViewBtn')?.addEventListener('click', () => {
          openCampaignModal(events, 0, 'offer');
        });
        mount.querySelector('#skTopbarCloseBtn')?.addEventListener('click', () => {
          try { sessionStorage.setItem(STORAGE_TOPBAR_CLOSED_AT, String(Date.now())); } catch (_) {}
          mount.classList.add('is-collapsed');
          setTimeout(() => { mount.innerHTML = ''; }, 360);
        });

        startCountdownLoop();
      } else {
        mount.classList.add('is-collapsed');
      }

      // Gắn nút mở nhanh góc dưới bên trái (chỉ trượt hiện khi đã cuộn qua Topbar > 120px)
      mountBottomLeftQuickPill(events, mount, fromInternal);

      // Quy tắc Cooldown tự bật Popup 3D:
      // - Tắt hẳn nếu người dùng đã tick "Không hiện lại trong phiên này"
      // - Từ trang nội bộ quay về: bật lại nếu >= 20s từ lần đóng trước
      // - Mở trực tiếp / F5: bật lại nếu >= 120s (2 phút) từ lần đóng trước
      let isMuted = false;
      let lastClosedAt = 0;
      try {
        isMuted = sessionStorage.getItem(STORAGE_MODAL_MUTE) === '1';
        lastClosedAt = Number(sessionStorage.getItem(STORAGE_MODAL_CLOSED_AT) || 0);
      } catch (_) {}

      if (!isMuted) {
        const cooldownMs = fromInternal ? 20000 : 120000;
        const elapsedMs = lastClosedAt > 0 ? (Date.now() - lastClosedAt) : Infinity;
        if (!lastClosedAt || elapsedMs >= cooldownMs) {
          setTimeout(() => {
            openCampaignModal(events, 0, 'offer');
          }, 450);
        }
      }
    } catch (_) {
      mount.classList.add('is-collapsed');
    }
  }

  // ==================== 3. CỔNG HỌC VIÊN (HOCVIEN.HTML) ====================
  const hvState = {
    events: [],
    preferredEventId: '',
    gifts: []
  };

  function captureUrlEventParam() {
    try {
      const sp = new URLSearchParams(window.location.search);
      const fromUrl = String(sp.get('suKien') || '').trim();
      if (fromUrl) {
        hvState.preferredEventId = fromUrl;
        sessionStorage.setItem(STORAGE_SELECTED_EVENT, fromUrl);
        return fromUrl;
      }
      const fromStore = String(sessionStorage.getItem(STORAGE_SELECTED_EVENT) || '').trim();
      if (fromStore) hvState.preferredEventId = fromStore;
    } catch (_) {}
    return hvState.preferredEventId;
  }

  async function initHocVienEvents(opts) {
    captureUrlEventParam();
    try {
      const res = await fetch('/api/public/su-kien');
      if (!res.ok) return [];
      const data = await res.json();
      hvState.events = Array.isArray(data?.danhSach) ? data.danhSach : [];
    } catch (_) {
      hvState.events = [];
    }

    renderHocVienMiniBanner(opts?.onClickRegister);
    populateHocVienRegEventSelect();
    startCountdownLoop();
    return hvState.events;
  }

  function renderHocVienMiniBanner(onClickRegister) {
    const mount = document.getElementById('hvEventMiniBanner');
    if (!mount) return;
    if (!hvState.events.length) {
      mount.style.display = 'none';
      mount.innerHTML = '';
      return;
    }

    const ev = hvState.events.find(e => e.MaSuKien === hvState.preferredEventId) || hvState.events[0];
    const themeCls = getThemeClass(ev.ChuDeMau);
    const conLai = Math.max(0, Number(ev.SoSuatConLai ?? (Number(ev.SoSuatToiDa || 0) - Number(ev.SoSuatDaDung || 0))));
    const isHot = conLai <= 5;

    mount.style.display = 'block';
    mount.innerHTML = `
      <div class="sk-mini-banner ${themeCls}">
        <div class="sk-media-disc sk-mini-disc">
          ${renderProductDiscMedia(ev.HinhAnhQua, ev.TenQua || ev.TenSuKien, ev.ChuDeMau)}
        </div>
        <div style="min-width:0;">
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
            <span class="sk-pill" style="padding:2px 9px;font-size:10.5px;">
              <span class="sk-pill-dot"></span> ${escHtml(ev.BadgeText || 'SỰ KIỆN ƯU ĐÃI')}
            </span>
            <span class="sk-mini-cd">
              ${icon('clock')} <span data-sk-countdown="${escHtml(ev.NgayKetThuc)}" data-sk-cd-mode="compact">...</span>
            </span>
          </div>
          <div class="sk-mini-title">${escHtml(ev.TenSuKien)}</div>
          <div class="sk-mini-meta">
            <span>${icon('target')} ${escHtml(getScopeLabel(ev))}</span>
            <span>•</span>
            <span>${isHot ? icon('flame') : icon('ticket')} Còn <strong>${conLai}/${Number(ev.SoSuatToiDa || 0)}</strong> suất</span>
            ${ev.TonKhoQuaDu === false ? `<span style="color:#fecaca;font-weight:800;">• ${icon('alert')} Kho quà đang bổ sung</span>` : ''}
          </div>
        </div>
        <div class="sk-mini-actions">
          <button type="button" class="sk-btn-cta" id="hvMiniBannerCta" style="padding:8px 14px;font-size:13px;white-space:nowrap;">
            ${icon('goggles')} Đăng ký nhận kính ${icon('arrow')}
          </button>
          <button type="button" class="sk-btn-ghost" id="hvMiniBannerRules" style="padding:8px 11px;font-size:12px;">
            ${icon('file')} Thể lệ
          </button>
        </div>
      </div>
    `;

    mount.querySelector('#hvMiniBannerCta')?.addEventListener('click', () => {
      hvState.preferredEventId = ev.MaSuKien;
      try { sessionStorage.setItem(STORAGE_SELECTED_EVENT, ev.MaSuKien); } catch (_) {}
      const sel = document.getElementById('regSuKienSelect');
      if (sel) sel.value = ev.MaSuKien;
      if (typeof onClickRegister === 'function') onClickRegister(ev);
    });
    mount.querySelector('#hvMiniBannerRules')?.addEventListener('click', () => {
      const idx = Math.max(0, hvState.events.findIndex(e => e.MaSuKien === ev.MaSuKien));
      openCampaignModal(hvState.events, idx, 'rules');
    });
    startCountdownLoop();
  }

  function populateHocVienRegEventSelect() {
    const wrap = document.getElementById('hvRegEventWrap');
    const sel = document.getElementById('regSuKienSelect');
    if (!wrap || !sel) return;

    if (!hvState.events.length) {
      wrap.style.display = 'none';
      sel.innerHTML = '<option value="">-- Không áp dụng sự kiện --</option>';
      return;
    }

    wrap.style.display = 'block';
    const opts = ['<option value="">-- Không áp dụng sự kiện ưu đãi --</option>'].concat(
      hvState.events.map(ev => {
        const conLai = Math.max(0, Number(ev.SoSuatConLai ?? (Number(ev.SoSuatToiDa || 0) - Number(ev.SoSuatDaDung || 0))));
        return `<option value="${escHtml(ev.MaSuKien)}">${escHtml(`${ev.TenSuKien} (${getScopeLabel(ev)} • còn ${conLai} suất)`)}</option>`;
      })
    );
    sel.innerHTML = opts.join('');

    if (hvState.preferredEventId && hvState.events.some(e => e.MaSuKien === hvState.preferredEventId)) {
      sel.value = hvState.preferredEventId;
    }
  }

  function syncHocVienRegEventForCourse(selectedCourse, slNhom) {
    const wrap = document.getElementById('hvRegEventWrap');
    const sel = document.getElementById('regSuKienSelect');
    const fb = document.getElementById('regEventFeedback');
    if (!wrap || !sel || !fb) return { maSuKien: '', eligible: false, giamSuKien: 0 };

    if (!hvState.events.length) {
      wrap.style.display = 'none';
      return { maSuKien: '', eligible: false, giamSuKien: 0 };
    }
    wrap.style.display = 'block';

    if (!sel.dataset.userTouched) {
      if (hvState.preferredEventId && hvState.events.some(e => e.MaSuKien === hvState.preferredEventId)) {
        sel.value = hvState.preferredEventId;
      } else if (selectedCourse) {
        const autoMatch = hvState.events.find(e => checkCourseEligibility(e, selectedCourse).ok);
        sel.value = autoMatch ? autoMatch.MaSuKien : '';
      }
    }

    const chosenId = String(sel.value || '').trim();
    if (!chosenId) {
      fb.style.display = 'none';
      fb.className = 'sk-reg-event-feedback';
      fb.innerHTML = '';
      return { maSuKien: '', eligible: false, giamSuKien: 0 };
    }

    const ev = hvState.events.find(e => e.MaSuKien === chosenId);
    if (!ev) {
      fb.style.display = 'none';
      return { maSuKien: '', eligible: false, giamSuKien: 0 };
    }

    const chk = checkCourseEligibility(ev, selectedCourse);
    const hocPhiGoc = Number(selectedCourse?.HocPhiNiemyet || 0);
    const laTreEm = normalizeLoaiLop(selectedCourse?.LoaiLop) === 'treem';
    const giamNhom = (laTreEm && Number(slNhom || 1) >= 3) ? 100000 : 0;

    fb.style.display = 'block';
    if (chk.ok) {
      const tongGiam = ev.ChoPhepCongDon
        ? (giamNhom + chk.giamSuKien)
        : Math.max(giamNhom, chk.giamSuKien);
      const thucThu = Math.max(0, hocPhiGoc - tongGiam);
      const giftLine = ev.TenQua
        ? `${icon('sparkles')} <strong>Chúc mừng!</strong> Đơn này được nhận <strong>${String(Number(ev.SoLuongQuaMoiPhieu || 1)).padStart(2, '0')} ${escHtml(ev.TenQua)} miễn phí</strong>`
        : `${icon('sparkles')} <strong>Chúc mừng!</strong> Đơn này đủ điều kiện hưởng ưu đãi <strong>${escHtml(ev.TenSuKien)}</strong>`;
      const extraDetails = [];
      if (chk.giamSuKien > 0) extraDetails.push(`Giảm sự kiện: <strong>${formatVND(chk.giamSuKien)}</strong>`);
      if (giamNhom > 0) {
        extraDetails.push(ev.ChoPhepCongDon
          ? `Cộng dồn giảm nhóm Trẻ em: <strong>${formatVND(giamNhom)}</strong>`
          : `Áp dụng mức giảm cao nhất (không cộng dồn giảm nhóm)`);
      }
      extraDetails.push(`Tạm tính: <strong>${formatVND(thucThu)}/HV</strong>`);
      if (ev.TonKhoQuaDu === false) {
        extraDetails.push(`${icon('alert')} Kho kính đang bổ sung, suất quà vẫn được ghi nhận cho bạn.`);
      }

      fb.className = 'sk-reg-event-feedback is-eligible';
      fb.innerHTML = `<div>${giftLine}</div><div style="margin-top:4px;font-weight:600;">${extraDetails.join(' • ')}</div>`;
      return { maSuKien: ev.MaSuKien, eligible: true, suKien: ev, giamSuKien: chk.giamSuKien, thucThu };
    } else {
      fb.className = 'sk-reg-event-feedback is-ineligible';
      fb.innerHTML = `${icon('alert')} ${escHtml(chk.reason)}<div style="margin-top:4px;font-size:12px;opacity:0.9;">Nếu tiếp tục đăng ký khóa này, đơn sẽ gửi như đăng ký thông thường (không áp dụng mã sự kiện này).</div>`;
      return { maSuKien: '', eligible: false, suKien: ev, giamSuKien: 0 };
    }
  }

  function renderHocVienGiftsSection(list) {
    const container = document.getElementById('hvMyGiftsContent');
    const badgeCnt = document.getElementById('navCntGifts');
    hvState.gifts = Array.isArray(list) ? list : [];
    if (badgeCnt) badgeCnt.textContent = String(hvState.gifts.length);
    if (!container) return;

    const eventGifts = hvState.gifts.filter(q => q.NguonQua === 'SuKien');
    const otherGifts = hvState.gifts.filter(q => q.NguonQua !== 'SuKien');

    if (!hvState.gifts.length) {
      container.innerHTML = `
        <div style="text-align:center;padding:34px 20px;background:#f8fafc;border:1.5px dashed #cbd5e1;border-radius:16px;color:#64748b;">
          <div style="width:52px;height:52px;margin:0 auto 10px;border-radius:50%;background:#e0f2fe;color:#0284c7;display:flex;align-items:center;justify-content:center;font-size:24px;">
            ${icon('gift')}
          </div>
          <div style="font-size:16px;font-weight:800;color:#0f172a;margin-bottom:4px;">Bạn chưa có quà tặng nào</div>
          <div style="font-size:13.5px;margin-bottom:14px;">Đăng ký khóa học đang áp dụng Sự kiện ưu đãi hoặc đăng ký nhóm Trẻ em từ 2 bé để nhận ngay kính bơi/quà tặng tại quầy Park View!</div>
          <button type="button" onclick="switchHvView('other')" style="display:inline-flex;align-items:center;gap:6px;padding:9px 18px;border:none;border-radius:11px;background:#0284c7;color:#fff;font-weight:700;cursor:pointer;">
            ${icon('sparkles')} Xem khóa học &amp; ưu đãi
          </button>
        </div>
      `;
      return;
    }

    let html = '';

    if (eventGifts.length) {
      html += `
        <div style="margin-bottom:22px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;">
            <h4 style="margin:0;font-size:15.5px;color:#0f172a;display:flex;align-items:center;gap:7px;">
              ${icon('ticket')} Vé quà tặng Sự kiện ưu đãi (${eventGifts.length})
            </h4>
          </div>
          <div class="sk-ticket-grid">
            ${eventGifts.map(q => {
              const st = getGiftStatusMeta(q.TrangThaiNhan || q.TrangThai);
              const ngayText = q.NgayPhat
                ? `Đã phát ngày ${formatDateVN(q.NgayPhat)}`
                : (q.NgayCap ? `Cấp ngày ${formatDateVN(q.NgayCap)}` : '');
              return `
                <article class="sk-ticket">
                  <div class="sk-ticket-stub">
                    <div class="sk-media-disc sk-ticket-disc">
                      ${renderProductDiscMedia(q.HinhAnh, q.TenDungCu, 'ocean')}
                    </div>
                    <span style="font-size:11px;font-weight:800;letter-spacing:0.04em;color:#fef08a;">SL: ×${Number(q.SoLuong || q.SoLuongPhat || 1)}</span>
                  </div>
                  <div class="sk-ticket-body">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                      <div>
                        <div style="font-size:11.5px;font-weight:800;color:#0284c7;text-transform:uppercase;">${escHtml(q.TenSuKien || 'Sự kiện Kình Ngư')}</div>
                        <div style="font-size:15.5px;font-weight:800;color:#0f172a;margin-top:2px;">${escHtml(q.TenDungCu || 'Kính bơi ưu đãi')}</div>
                      </div>
                      <span class="sk-badge ${st.cls}">${icon(st.iconName)} ${escHtml(st.label)}</span>
                    </div>

                    <div class="sk-ticket-code-row">
                      <div>
                        <div style="font-size:10.5px;font-weight:700;color:#64748b;text-transform:uppercase;">Mã nhận quà</div>
                        <div class="sk-ticket-code">${escHtml(q.MaNhanQua || q.MaPhatQua)}</div>
                      </div>
                      <button type="button" class="sk-copy-btn" data-copy-code="${escHtml(q.MaNhanQua || '')}">
                        ${icon('copy')} Sao chép
                      </button>
                    </div>

                    <div style="font-size:12.5px;color:#475569;">
                      Phiếu <strong>#${escHtml(q.MaPhieuDK)}</strong> • ${escHtml(q.HoTen || '')}${q.TenKhoaHoc ? ` • ${escHtml(q.TenKhoaHoc)}` : ''}${ngayText ? ` • ${escHtml(ngayText)}` : ''}
                    </div>
                    ${q.GhiChu ? `<div style="font-size:12px;color:#64748b;">Ghi chú: ${escHtml(q.GhiChu)}</div>` : ''}
                    <div class="sk-ticket-hint">
                      ${icon('mapPin')} Xuất trình mã tại quầy lễ tân Park View để nhận quà.
                    </div>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    if (otherGifts.length) {
      html += `
        <div>
          <h4 style="margin:0 0 12px;font-size:15.5px;color:#0f172a;display:flex;align-items:center;gap:7px;">
            ${icon('gift')} Quà tặng ưu đãi nhóm (${otherGifts.length})
          </h4>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px;">
            ${otherGifts.map(q => {
              const isChoNhan = q.TrangThai === 'ChoNhan';
              const ngay = q.NgayPhat ? formatDateVN(q.NgayPhat) : '';
              return `
                <div style="padding:14px 16px;border-radius:14px;background:${isChoNhan ? '#fffbeb' : '#f0fdf4'};border:1px solid ${isChoNhan ? '#fcd34d' : '#86efac'};display:flex;justify-content:space-between;align-items:center;gap:12px;">
                  <div style="font-size:13px;color:#0f172a;line-height:1.5;">
                    <div style="font-weight:800;color:${isChoNhan ? '#b45309' : '#15803d'};display:flex;align-items:center;gap:5px;">
                      ${isChoNhan ? `${icon('gift')} Quà ưu đãi nhóm • Chờ nhận` : `${icon('check')} Quà ưu đãi nhóm • Đã nhận`}
                    </div>
                    <div><strong>${escHtml(q.TenDungCu)}</strong> × ${Number(q.SoLuongPhat || 1)}</div>
                    <div style="font-size:12px;color:#475569;">Phiếu #${escHtml(q.MaPhieuDK)} • ${escHtml(q.HoTen || '')}${ngay ? ' • ' + escHtml(ngay) : ''}</div>
                  </div>
                  <button type="button" data-open-qr="${escHtml(q.MaPhatQua)}" style="padding:8px 12px;border:none;border-radius:10px;background:${isChoNhan ? '#d97706' : '#15803d'};color:#fff;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap;">
                    ${isChoNhan ? 'Mã QR' : 'Xem phiếu'}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    container.innerHTML = html;

    container.querySelectorAll('[data-copy-code]').forEach(btn => {
      btn.addEventListener('click', () => copyText(btn.getAttribute('data-copy-code'), btn));
    });
    container.querySelectorAll('[data-open-qr]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (typeof global.moModalQrQuaTang === 'function') {
          global.moModalQrQuaTang(btn.getAttribute('data-open-qr'));
        }
      });
    });
  }

  async function loadHocVienMyGifts() {
    try {
      const res = await fetch('/api/hocvien/qua-tang');
      if (!res.ok) return [];
      const list = await res.json();
      if (!Array.isArray(list)) return [];
      renderHocVienGiftsSection(list);
      return list;
    } catch (_) {
      return [];
    }
  }

  // ==================== 4. CỔNG QUẢN LÝ (QUANLY.HTML) ====================
  function isLeTanUser() {
    try {
      const u = JSON.parse(localStorage.getItem('currentUser') || 'null');
      return String((u && (u.role || u.VaiTro)) || '').trim().toLowerCase() === 'letan';
    } catch (_) {
      return false;
    }
  }

  const qlState = {
    events: [],
    kpi: {},
    gifts: [],
    dungCuList: [],
    khoaHocList: [],
    editingMaSuKien: null,
    selectedTheme: 'ocean',
    pendingIssueGift: null
  };

  async function loadQuanLySuKienTab() {
    const isLeTan = isLeTanUser();
    const createBtn = document.getElementById('btnTaoSuKienMoi') || document.querySelector('#sukien button[onclick*="openQuanLyEventModal"]');
    if (createBtn) createBtn.style.display = isLeTan ? 'none' : '';
    const subTitle = document.getElementById('qlSkSectionSub');
    if (subTitle && isLeTan) {
      subTitle.textContent = 'Xem danh sách chương trình ưu đãi đang chạy, đối chiếu mã QSK-XXXXXX và xác nhận trao quà cho khách tại quầy.';
    }

    const cardsBox = document.getElementById('qlSkCardsGrid');
    const tbody = document.getElementById('qlSkQuaTangTbody');
    if (cardsBox) cardsBox.innerHTML = '<p style="color:#64748b;">Đang tải danh sách sự kiện ưu đãi...</p>';
    if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#64748b;padding:18px;">Đang tải danh sách phiếu nhận quà...</td></tr>';

    try {
      const [evRes, khoRes, khRes] = await Promise.all([
        fetch('/api/quanly/su-kien'),
        fetch('/api/kho/tonghop').catch(() => null),
        fetch('/api/khoahoc').catch(() => null)
      ]);

      const evData = await evRes.json();
      if (!evRes.ok) throw new Error(evData.error || 'Không tải được danh sách sự kiện.');
      qlState.events = Array.isArray(evData.danhSach) ? evData.danhSach : [];
      qlState.kpi = evData.kpi || {};

      if (khoRes && khoRes.ok) {
        const khoData = await khoRes.json();
        qlState.dungCuList = Array.isArray(khoData?.dungCu) ? khoData.dungCu : (Array.isArray(khoData) ? khoData : []);
      }
      if (khRes && khRes.ok) {
        const khData = await khRes.json();
        qlState.khoaHocList = Array.isArray(khData) ? khData : (Array.isArray(khData?.danhSach) ? khData.danhSach : []);
      }

      renderQuanLyKpis();
      renderQuanLyEventCards();
      populateQuanLyGiftEventFilter();
      await loadQuanLySuKienQuaTang();
    } catch (err) {
      if (cardsBox) cardsBox.innerHTML = `<div style="padding:14px;border-radius:12px;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;">Lỗi tải dữ liệu sự kiện: ${escHtml(err.message)}</div>`;
    }
  }

  function renderQuanLyKpis() {
    const kpi = qlState.kpi || {};
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };

    setTxt('qlSkKpiRunning', `${Number(kpi.DangChay || 0)} / ${Number(kpi.TongSuKien || 0)}`);
    setTxt('qlSkKpiSlots', `${Number(kpi.TongSuatDaDung || 0)} / ${Number(kpi.TongSuatToiDa || 0)}`);
    setTxt('qlSkKpiGifts', `${Number(kpi.TongDaNhan || 0)} đã phát • ${Number(kpi.TongChoNhan || 0)} chờ nhận`);
    const subGift = document.getElementById('qlSkKpiGiftsSub');
    if (subGift) subGift.textContent = `Chờ duyệt phiếu: ${Number(kpi.TongChoDuyetPhieu || 0)} phiếu`;

    const seenDc = new Map();
    qlState.events.forEach(ev => {
      if (ev.MaDungCuQua && !seenDc.has(ev.MaDungCuQua)) {
        seenDc.set(ev.MaDungCuQua, { ten: ev.TenQua || ev.MaDungCuQua, ton: Number(ev.TonKhoQua || 0) });
      }
    });
    const tongTon = Array.from(seenDc.values()).reduce((s, x) => s + x.ton, 0);
    setTxt('qlSkKpiStock', `${tongTon} cái`);
    const subStock = document.getElementById('qlSkKpiStockSub');
    if (subStock) {
      subStock.textContent = seenDc.size
        ? Array.from(seenDc.entries()).map(([id, v]) => `${id}: ${v.ton}`).join(' • ')
        : 'Chưa gắn dụng cụ quà';
    }
  }

  function renderQuanLyEventCards() {
    const box = document.getElementById('qlSkCardsGrid');
    if (!box) return;
    const isLeTan = isLeTanUser();

    if (!qlState.events.length) {
      box.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:28px;background:#f8fafc;border:1.5px dashed #cbd5e1;border-radius:16px;color:#64748b;">Chưa có sự kiện ưu đãi nào.${isLeTan ? '' : ' Bấm <strong>"+ Tạo sự kiện mới"</strong> để khởi tạo chiến dịch đầu tiên.'}</div>`;
      return;
    }

    box.innerHTML = qlState.events.map(ev => {
      const themeCls = getThemeClass(ev.ChuDeMau);
      const st = getEventStatusMeta(ev.TrangThai);
      const isRunning = ev.TrangThai === 'DangChay';
      const toiDa = Math.max(1, Number(ev.SoSuatToiDa || 1));
      const daDung = Math.max(0, Number(ev.SoSuatDaDung || 0));
      const conLai = Math.max(0, Number(ev.SoSuatConLai ?? (toiDa - daDung)));
      const pct = Math.min(100, Math.round((daDung / toiDa) * 100));

      return `
        <div class="ql-sk-card">
          <div class="ql-sk-card-banner ${themeCls}">
            <div>
              <div style="font-size:11px;font-weight:800;opacity:0.88;letter-spacing:0.04em;">${escHtml(ev.MaSuKien)} • ${escHtml(ev.BadgeText || 'ƯU ĐÃI')}</div>
              <div style="font-size:15.5px;font-weight:800;margin-top:3px;line-height:1.3;">${escHtml(ev.TenSuKien)}</div>
            </div>
            <span class="sk-badge ${st.cls}">${escHtml(st.label)}</span>
          </div>

          <div class="ql-sk-card-body">
            <div style="display:flex;align-items:center;gap:12px;">
              <div class="sk-media-disc ql-sk-disc">
                ${renderProductDiscMedia(ev.HinhAnhQua, ev.TenQua || '', ev.ChuDeMau)}
              </div>
              <div style="font-size:12.5px;color:#334155;line-height:1.55;">
                <div><strong>Quà:</strong> ${ev.MaDungCuQua ? `${escHtml(ev.TenQua || ev.MaDungCuQua)} (Tồn: <strong>${Number(ev.TonKhoQua || 0)}</strong>)` : 'Chỉ giảm tiền'}</div>
                <div><strong>Phạm vi:</strong> ${escHtml(getScopeLabel(ev))}</div>
                <div><strong>Thời hạn:</strong> ${formatDateVN(ev.NgayBatDau)} → ${formatDateVN(ev.NgayKetThuc)}</div>
              </div>
            </div>

            <div>
              <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:#475569;margin-bottom:5px;">
                <span>Suất đã dùng: ${daDung}/${toiDa} (còn ${conLai})</span>
                <span>${pct}%</span>
              </div>
              <div style="height:8px;border-radius:999px;background:#e2e8f0;overflow:hidden;">
                <div style="height:100%;width:${pct}%;background:${conLai <= 5 ? 'linear-gradient(90deg,#f97316,#ef4444)' : 'linear-gradient(90deg,#0284c7,#10b981)'};"></div>
              </div>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:6px;font-size:11.5px;">
              <span class="sk-badge sk-badge-wait-approve">${icon('clock')} Chờ duyệt: ${Number(ev.SoChoDuyetPhieu || 0)}</span>
              <span class="sk-badge sk-badge-ready">${icon('gift')} Chờ nhận: ${Number(ev.SoChoNhan || 0)}</span>
              <span class="sk-badge sk-badge-done">${icon('check')} Đã phát: ${Number(ev.SoDaNhan || 0)}</span>
              ${ev.HienThiTrangChu ? `<span class="sk-badge sk-badge-draft">${icon('home')} Trang chủ</span>` : ''}
            </div>

            ${isLeTan ? '' : `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:auto;padding-top:10px;border-top:1px solid #f1f5f9;">
              <label class="ql-sk-switch">
                <input type="checkbox" ${isRunning ? 'checked' : ''} data-toggle-ev="${escHtml(ev.MaSuKien)}" />
                <span>${isRunning ? 'Đang bật' : 'Đang tắt'}</span>
              </label>
              <button type="button" data-edit-ev="${escHtml(ev.MaSuKien)}" style="display:inline-flex;align-items:center;gap:5px;padding:7px 13px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#0f172a;font-size:12.5px;font-weight:700;cursor:pointer;">
                ${icon('edit')} Chỉnh sửa
              </button>
            </div>
            `}
          </div>
        </div>
      `;
    }).join('');

    box.querySelectorAll('[data-toggle-ev]').forEach(chk => {
      chk.addEventListener('change', async () => {
        const maSK = chk.getAttribute('data-toggle-ev');
        const nextStatus = chk.checked ? 'DangChay' : 'TamDung';
        chk.disabled = true;
        try {
          const res = await fetch(`/api/quanly/su-kien/${encodeURIComponent(maSK)}/trang-thai`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ trangThai: nextStatus })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Không đổi được trạng thái.');
          await loadQuanLySuKienTab();
        } catch (err) {
          chk.checked = !chk.checked;
          alert('Lỗi chuyển trạng thái: ' + err.message);
        } finally {
          chk.disabled = false;
        }
      });
    });

    box.querySelectorAll('[data-edit-ev]').forEach(btn => {
      btn.addEventListener('click', () => {
        const maSK = btn.getAttribute('data-edit-ev');
        const ev = qlState.events.find(x => x.MaSuKien === maSK);
        if (ev) openQuanLyEventModal(ev);
      });
    });
  }

  function populateQuanLyGiftEventFilter() {
    const sel = document.getElementById('qlSkFilterEvent');
    if (!sel) return;
    const prev = sel.value || 'ALL';
    sel.innerHTML = ['<option value="ALL">Tất cả sự kiện</option>'].concat(
      qlState.events.map(ev => `<option value="${escHtml(ev.MaSuKien)}">${escHtml(ev.MaSuKien)} — ${escHtml(ev.TenSuKien)}</option>`)
    ).join('');
    sel.value = prev;
  }

  async function loadQuanLySuKienQuaTang() {
    const tbody = document.getElementById('qlSkQuaTangTbody');
    if (!tbody) return;
    const maSuKien = document.getElementById('qlSkFilterEvent')?.value || 'ALL';
    const trangThaiNhan = document.getElementById('qlSkFilterStatus')?.value || 'ALL';
    const keyword = (document.getElementById('qlSkFilterKeyword')?.value || '').trim();

    const params = new URLSearchParams();
    if (maSuKien && maSuKien !== 'ALL') params.set('maSuKien', maSuKien);
    if (trangThaiNhan && trangThaiNhan !== 'ALL') params.set('trangThaiNhan', trangThaiNhan);
    if (keyword) params.set('keyword', keyword);

    try {
      const res = await fetch(`/api/quanly/su-kien/qua-tang?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không tải được danh sách nhận quà.');
      qlState.gifts = Array.isArray(data.danhSach) ? data.danhSach : [];

      if (!qlState.gifts.length) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:22px;">Không có phiếu nhận quà sự kiện nào khớp bộ lọc.</td></tr>';
        return;
      }

      tbody.innerHTML = qlState.gifts.map(q => {
        const st = getGiftStatusMeta(q.TrangThaiNhan);
        const canIssue = q.TrangThaiNhan === 'ChoNhan';
        const tonHienTai = Number(q.TonKhoHienTai || 0);
        const sl = Number(q.SoLuong || 1);
        return `
          <tr style="border-bottom:1px solid #f1f5f9;">
            <td style="padding:11px;">
              <div style="font-family:ui-monospace,Consolas,monospace;font-weight:800;color:#0f172a;">${escHtml(q.MaNhanQua)}</div>
              <div style="font-size:11.5px;color:#64748b;">Phiếu #${escHtml(q.MaPhieuDK)}</div>
            </td>
            <td style="padding:11px;">
              <div style="font-weight:700;color:#0f172a;">${escHtml(q.TenHocVien)}</div>
              <div style="font-size:12px;color:#64748b;">${escHtml(q.MaHV)} • ${escHtml(q.SoDienThoai || '—')}</div>
            </td>
            <td style="padding:11px;">
              <div style="font-weight:700;color:#0369a1;">${escHtml(q.TenSuKien)}</div>
              <div style="font-size:12px;color:#64748b;">${escHtml(q.TenKhoaHoc || '')}</div>
            </td>
            <td style="padding:11px;">
              <div style="font-weight:700;color:#0f172a;">${escHtml(q.TenDungCu)} × ${sl}</div>
              <div style="font-size:12px;color:${tonHienTai < sl ? '#b91c1c' : '#64748b'};">Tồn kho: <strong>${tonHienTai}</strong> ${escHtml(q.DonViTinh || '')}</div>
            </td>
            <td style="padding:11px;"><span class="sk-badge ${st.cls}">${icon(st.iconName)} ${escHtml(st.label)}</span></td>
            <td style="padding:11px;font-size:12px;color:#475569;">
              ${q.NgayPhat ? `Phát: ${escHtml(q.NgayPhat)}<br/>Bởi: <strong>${escHtml(q.TenNguoiPhat || q.NguoiPhat || '—')}</strong>` : `Cấp: ${escHtml(q.NgayCap || '—')}`}
            </td>
            <td style="padding:11px;">
              ${canIssue
                ? `<button type="button" data-issue-gift="${Number(q.MaQuaSuKien)}" style="display:inline-flex;align-items:center;gap:5px;padding:7px 12px;border:none;border-radius:9px;background:#16a34a;color:#fff;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap;">${icon('gift')} Phát quà &amp; Trừ kho</button>`
                : `<span style="font-size:12px;color:#94a3b8;">${q.TrangThaiNhan === 'ChoDuyetPhieu' ? 'Chờ duyệt ĐK' : '—'}</span>`
              }
            </td>
          </tr>
        `;
      }).join('');

      tbody.querySelectorAll('[data-issue-gift]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = Number(btn.getAttribute('data-issue-gift'));
          const gift = qlState.gifts.find(x => Number(x.MaQuaSuKien) === id);
          if (gift) openConfirmIssueGiftModal(gift);
        });
      });
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#b91c1c;padding:18px;">Lỗi: ${escHtml(err.message)}</td></tr>`;
    }
  }

  function openQuanLyEventModal(ev) {
    if (isLeTanUser()) {
      alert('Tài khoản Lễ tân chỉ được xem sự kiện và xác nhận trao quà cho khách, không có quyền tạo hoặc chỉnh sửa sự kiện.');
      return;
    }
    qlState.editingMaSuKien = ev ? ev.MaSuKien : null;
    qlState.selectedTheme = ev?.ChuDeMau || 'ocean';

    const modal = document.getElementById('modalQuanLySuKien');
    if (!modal) return;

    const dcSel = document.getElementById('qlSkMaDungCu');
    if (dcSel) {
      dcSel.innerHTML = ['<option value="">-- Không tặng dụng cụ (chỉ giảm tiền) --</option>'].concat(
        qlState.dungCuList.map(dc =>
          `<option value="${escHtml(dc.MaDungCu)}">${escHtml(dc.MaDungCu)} — ${escHtml(dc.TenDungCu)} (Tồn: ${Number(dc.SoLuongTon || 0)} ${escHtml(dc.DonViTinh || '')})</option>`
        )
      ).join('');
    }

    const khSel = document.getElementById('qlSkMaKhoaHoc');
    if (khSel) {
      khSel.innerHTML = ['<option value="">-- Mọi khóa học --</option>'].concat(
        qlState.khoaHocList.map(kh =>
          `<option value="${escHtml(kh.MaKhoaHoc)}">${escHtml(kh.MaKhoaHoc)} — ${escHtml(kh.TenKhoaHoc)} (${escHtml(kh.LoaiLop || '')})</option>`
        )
      ).join('');
    }

    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ?? ''; };
    const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };

    document.getElementById('qlSkModalTitle').textContent = ev
      ? `Chỉnh sửa sự kiện (${ev.MaSuKien})`
      : 'Tạo sự kiện ưu đãi mới';

    const maInput = document.getElementById('qlSkMaSuKien');
    if (maInput) {
      maInput.value = ev ? ev.MaSuKien : '';
      maInput.readOnly = Boolean(ev);
      maInput.placeholder = ev ? ev.MaSuKien : 'Để trống để tự sinh (VD: SK2027_HE)';
    }

    const today = new Date().toISOString().slice(0, 10);
    const nextMonth = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

    setVal('qlSkTenSuKien', ev?.TenSuKien || '');
    setVal('qlSkTieuDeNgan', ev?.TieuDeNgan || '');
    setVal('qlSkBadgeText', ev?.BadgeText || 'TẶNG KÍNH BƠI MIỄN PHÍ');
    setVal('qlSkMoTa', ev?.MoTa || '');
    setVal('qlSkMaDungCu', ev?.MaDungCuQua || '');
    setVal('qlSkSoLuongQua', ev?.SoLuongQuaMoiPhieu || 1);
    setVal('qlSkSoSuatToiDa', ev?.SoSuatToiDa || 20);
    setVal('qlSkLoaiLop', ev?.LoaiLopApDung || '');
    setVal('qlSkMaKhoaHoc', ev?.MaKhoaHocApDung || '');
    setVal('qlSkGiaTriGiam', ev?.GiaTriGiamTien || 0);
    setVal('qlSkPhanTramGiam', ev?.PhanTramGiam || 0);
    setVal('qlSkNgayBatDau', ev?.NgayBatDau || today);
    setVal('qlSkNgayKetThuc', ev?.NgayKetThuc || nextMonth);
    setVal('qlSkTrangThai', ev?.TrangThai || 'DangChay');
    setChk('qlSkCongDon', ev ? ev.ChoPhepCongDon : true);
    setChk('qlSkHienTrangChu', ev ? ev.HienThiTrangChu : true);

    selectQuanLyThemeSwatch(qlState.selectedTheme);
    modal.style.display = 'flex';
  }

  function selectQuanLyThemeSwatch(theme) {
    qlState.selectedTheme = ['ocean', 'sunset', 'emerald'].includes(theme) ? theme : 'ocean';
    document.querySelectorAll('[data-sk-theme-btn]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-sk-theme-btn') === qlState.selectedTheme);
    });
  }

  async function submitQuanLyEventForm(e) {
    if (e) e.preventDefault();
    const getVal = id => (document.getElementById(id)?.value || '').trim();
    const getChk = id => Boolean(document.getElementById(id)?.checked);

    const payload = {
      maSuKien: getVal('qlSkMaSuKien'),
      tenSuKien: getVal('qlSkTenSuKien'),
      tieuDeNgan: getVal('qlSkTieuDeNgan'),
      badgeText: getVal('qlSkBadgeText'),
      moTa: getVal('qlSkMoTa'),
      maDungCuQua: getVal('qlSkMaDungCu') || null,
      soLuongQuaMoiPhieu: parseInt(getVal('qlSkSoLuongQua') || '1', 10) || 1,
      soSuatToiDa: parseInt(getVal('qlSkSoSuatToiDa') || '0', 10),
      loaiLopApDung: getVal('qlSkLoaiLop') || null,
      maKhoaHocApDung: getVal('qlSkMaKhoaHoc') || null,
      giaTriGiamTien: Number(getVal('qlSkGiaTriGiam') || 0),
      phanTramGiam: parseInt(getVal('qlSkPhanTramGiam') || '0', 10) || 0,
      choPhepCongDon: getChk('qlSkCongDon'),
      ngayBatDau: getVal('qlSkNgayBatDau'),
      ngayKetThuc: getVal('qlSkNgayKetThuc'),
      chuDeMau: qlState.selectedTheme,
      trangThai: getVal('qlSkTrangThai') || 'DangChay',
      hienThiTrangChu: getChk('qlSkHienTrangChu')
    };

    if (!payload.tenSuKien) return alert('Vui lòng nhập tên sự kiện.');
    if (!payload.ngayBatDau || !payload.ngayKetThuc || payload.ngayKetThuc <= payload.ngayBatDau) {
      return alert('Ngày kết thúc phải lớn hơn ngày bắt đầu.');
    }
    if (!Number.isInteger(payload.soSuatToiDa) || payload.soSuatToiDa <= 0) {
      return alert('Số suất tối đa phải lớn hơn 0.');
    }

    const isEdit = Boolean(qlState.editingMaSuKien);
    const url = isEdit
      ? `/api/quanly/su-kien/${encodeURIComponent(qlState.editingMaSuKien)}`
      : '/api/quanly/su-kien';

    try {
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể lưu sự kiện.');

      document.getElementById('modalQuanLySuKien').style.display = 'none';
      alert(data.message || 'Đã lưu sự kiện thành công!');
      await loadQuanLySuKienTab();
    } catch (err) {
      alert('Lỗi lưu sự kiện: ' + err.message);
    }
  }

  function openConfirmIssueGiftModal(gift) {
    qlState.pendingIssueGift = gift;
    const modal = document.getElementById('modalPhatQuaSuKien');
    const body = document.getElementById('qlSkPhatQuaBody');
    const noteEl = document.getElementById('qlSkPhatQuaGhiChu');
    const confirmBtn = document.getElementById('qlSkBtnConfirmPhat');
    if (!modal || !body) return;

    const tonTruoc = Number(gift.TonKhoHienTai || 0);
    const sl = Number(gift.SoLuong || 1);
    const tonSau = tonTruoc - sl;
    const duKho = tonTruoc >= sl;

    body.innerHTML = `
      <div style="font-size:13.5px;color:#334155;line-height:1.7;">
        <div>${icon('ticket')} Mã nhận quà: <strong style="font-family:ui-monospace,Consolas,monospace;color:#0f172a;">${escHtml(gift.MaNhanQua)}</strong> (Phiếu #${escHtml(gift.MaPhieuDK)})</div>
        <div>Học viên: <strong>${escHtml(gift.TenHocVien)}</strong> (${escHtml(gift.MaHV)})</div>
        <div>${icon('gift')} Quà tặng: <strong>${escHtml(gift.TenDungCu)}</strong> × <strong>${sl}</strong> ${escHtml(gift.DonViTinh || '')}</div>
      </div>
      <div class="ql-sk-stock-diff">
        <div>
          <div style="font-size:11.5px;color:#64748b;font-weight:700;">TỒN KHO HIỆN TẠI</div>
          <div style="font-size:24px;font-weight:800;color:#0f172a;">${tonTruoc}</div>
        </div>
        <div style="font-size:22px;font-weight:800;color:#0284c7;">${icon('arrow')}</div>
        <div>
          <div style="font-size:11.5px;color:#64748b;font-weight:700;">SAU KHI PHÁT (−${sl})</div>
          <div style="font-size:24px;font-weight:800;color:${duKho ? '#15803d' : '#b91c1c'};">${tonSau}</div>
        </div>
      </div>
      ${!duKho ? `<div style="padding:9px 12px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:12.5px;font-weight:700;">${icon('alert')} Tồn kho hiện không đủ để phát ${sl} ${escHtml(gift.DonViTinh || 'cái')}. Vui lòng nhập thêm kho trước khi xác nhận.</div>` : ''}
    `;

    if (noteEl) noteEl.value = gift.GhiChu || '';
    if (confirmBtn) confirmBtn.disabled = !duKho;
    modal.style.display = 'flex';
  }

  async function confirmIssueGift() {
    const gift = qlState.pendingIssueGift;
    if (!gift) return;
    const btn = document.getElementById('qlSkBtnConfirmPhat');
    const ghiChu = (document.getElementById('qlSkPhatQuaGhiChu')?.value || '').trim();
    if (btn) btn.disabled = true;

    try {
      const res = await fetch(`/api/quanly/su-kien/qua-tang/${encodeURIComponent(gift.MaQuaSuKien)}/phat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ghiChu })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể phát quà.');

      document.getElementById('modalPhatQuaSuKien').style.display = 'none';
      alert(data.message || `Đã phát quà ${gift.MaNhanQua} thành công!`);
      await loadQuanLySuKienTab();
      if (typeof global.loadKhoVaQuaTang === 'function') global.loadKhoVaQuaTang();
    } catch (err) {
      alert('Lỗi phát quà: ' + err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // ==================== 5. QUẢN LÝ — ĐĂNG KÝ TRỰC TIẾP TẠI QUẦY ====================
  let walkinEventsCache = [];

  async function populateWalkinEventSelect() {
    const sel = document.getElementById('dkttSuKienSelect');
    const warn = document.getElementById('dkttSuKienWarn');
    if (!sel) return;
    if (warn) { warn.style.display = 'none'; warn.innerHTML = ''; }

    try {
      const res = await fetch('/api/public/su-kien');
      const data = await res.json();
      walkinEventsCache = Array.isArray(data?.danhSach) ? data.danhSach : [];
    } catch (_) {
      walkinEventsCache = [];
    }

    sel.innerHTML = ['<option value="">-- Không áp dụng sự kiện ưu đãi --</option>'].concat(
      walkinEventsCache.map(ev => {
        const conLai = Math.max(0, Number(ev.SoSuatConLai ?? (Number(ev.SoSuatToiDa || 0) - Number(ev.SoSuatDaDung || 0))));
        return `<option value="${escHtml(ev.MaSuKien)}">${escHtml(ev.TenSuKien)} (${escHtml(getScopeLabel(ev))} • còn ${conLai} suất)</option>`;
      })
    ).join('');
  }

  function checkWalkinEventEligibility(rows) {
    const sel = document.getElementById('dkttSuKienSelect');
    const warn = document.getElementById('dkttSuKienWarn');
    if (!sel || !warn) return { maSuKien: '', mismatchMessages: [] };

    const maSuKien = String(sel.value || '').trim();
    if (!maSuKien) {
      warn.style.display = 'none';
      warn.innerHTML = '';
      return { maSuKien: '', mismatchMessages: [] };
    }

    const ev = walkinEventsCache.find(e => e.MaSuKien === maSuKien);
    if (!ev) {
      warn.style.display = 'none';
      return { maSuKien: '', mismatchMessages: [] };
    }

    const mismatchMessages = [];
    const rowList = Array.from(rows || document.querySelectorAll('#dkttDanhSachBe .dktt-be-row'));
    rowList.forEach((row, idx) => {
      const khSel = row.querySelector('.b-kh');
      const opt = khSel?.selectedOptions?.[0];
      const maKH = khSel?.value || '';
      const loaiLop = opt?.dataset?.loailop || '';
      const tenKH = opt?.textContent || maKH;
      const chk = checkCourseEligibility(ev, {
        MaKhoaHoc: maKH,
        LoaiLop: loaiLop,
        HocPhiNiemyet: Number(opt?.dataset?.gia || opt?.dataset?.hocphi || 0)
      });
      if (!chk.ok) mismatchMessages.push(`Học viên #${idx + 1} (${tenKH}): ${chk.reason}`);
    });

    const conLai = Math.max(0, Number(ev.SoSuatConLai ?? (Number(ev.SoSuatToiDa || 0) - Number(ev.SoSuatDaDung || 0))));
    if (rowList.length > conLai) {
      mismatchMessages.push(`Sự kiện "${ev.TenSuKien}" chỉ còn ${conLai} suất, không đủ cho ${rowList.length} học viên cùng lúc.`);
    }

    if (mismatchMessages.length) {
      warn.style.display = 'block';
      warn.style.background = '#fff7ed';
      warn.style.border = '1px solid #fdba74';
      warn.style.color = '#9a3412';
      warn.innerHTML = `${icon('alert')} <strong>Cảnh báo điều kiện sự kiện:</strong><br/>${mismatchMessages.map(m => '• ' + escHtml(m)).join('<br/>')}`;
    } else {
      const giftDesc = ev.TenQua ? `tặng ${Number(ev.SoLuongQuaMoiPhieu || 1)} ${ev.TenQua}` : 'ưu đãi sự kiện';
      warn.style.display = 'block';
      warn.style.background = '#f0fdf4';
      warn.style.border = '1px solid #86efac';
      warn.style.color = '#166534';
      warn.innerHTML = `${icon('check')} Tất cả ${rowList.length} học viên khớp điều kiện <strong>${escHtml(ev.TenSuKien)}</strong> (${escHtml(giftDesc)} • còn ${conLai} suất).`;
    }

    return { maSuKien, suKien: ev, mismatchMessages };
  }

  // Export clean global namespace
  global.KNSuKien = {
    escHtml,
    formatVND,
    formatDateVN,
    normalizeLoaiLop,
    getThemeClass,
    getScopeLabel,
    getGiftStatusMeta,
    getEventStatusMeta,
    icon,
    goggleSvgFallback,
    renderProductDiscMedia,
    checkCourseEligibility,
    startCountdownLoop,
    copyText,
    showCelebratePopup,
    openCampaignModal,
    closeCampaignModal,
    // Index page (Kiểu 2: Promo Topbar + 3D Modal)
    initIndexPage,
    // HocVien portal
    initHocVienEvents,
    syncHocVienRegEventForCourse,
    loadHocVienMyGifts,
    renderHocVienGiftsSection,
    getHocVienEvents: () => hvState.events,
    // QuanLy portal
    loadQuanLySuKienTab,
    loadQuanLySuKienQuaTang,
    openQuanLyEventModal,
    selectQuanLyThemeSwatch,
    submitQuanLyEventForm,
    openConfirmIssueGiftModal,
    confirmIssueGift,
    populateWalkinEventSelect,
    checkWalkinEventEligibility
  };
})(window);

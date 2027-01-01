/* ==========================================================================
   KÌNH NGƯ SWIM — SMART MAKEUP PASS • GỢI Ý CA CÙNG KHÓA HỌC
   • Cổng Giáo viên: Chọn ngày muốn học bù -> Nấc 1 (Cùng HLV) & Nấc 2 (Bù chéo HLV)
   • Cổng Quản lý: Quả chuông nổi 🔔 + Chấm đỏ menu + Hộp thư Thẻ Đối chiếu 2 vế
   ========================================================================== */
(function () {
  if (window.__KN_SMART_MAKEUP__) return;
  window.__KN_SMART_MAKEUP__ = true;

  const API_ROOT = (typeof API_BASE !== 'undefined' && API_BASE)
    ? API_BASE
    : ((window.location.port === '5500' || window.location.protocol === 'file:')
      ? 'http://localhost:3000/api'
      : '/api');

  const isGVPage = (window.location.pathname || '').toLowerCase().includes('giaovien');
  const isQLPage = (window.location.pathname || '').toLowerCase().includes('quanly');

  let currentCtx = null;      // { maGV, maPhieuDK, ngayNghi, ngayHocBu }
  let currentData = null;     // Response từ /radar
  let selectedSlot = null;
  let selectedReason = '📚 Trùng lịch học / thi';

  let lastPendingCount = -1;
  let isLoadingQlInbox = false;

  const REASONS = [
    '🤒 Sức khỏe / Ốm',
    '📚 Trùng lịch học / thi',
    '🌧️ Thời tiết xấu',
    '✈️ Việc gia đình',
    '📝 Lý do khác'
  ];

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function addDaysISO(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function defaultMakeupDateISO() {
    const d = new Date();
    // Nếu hôm nay là Chủ nhật (CLB nghỉ) thì mặc định nhảy sang Thứ 2 ngày mai
    if (d.getDay() === 0) d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function fmtDateVN(iso) {
    if (!iso) return '—';
    const p = String(iso).slice(0, 10).split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso;
  }

  function getMaGVCurrent() {
    if (typeof gvHienTai !== 'undefined' && gvHienTai?.MaGV) return gvHienTai.MaGV;
    for (const k of ['currentUser', 'gvHienTai', 'giaovien', 'user']) {
      try {
        const u = JSON.parse(localStorage.getItem(k) || 'null');
        if (u?.MaGV || u?.maGV || u?.MaLienKet) return u.MaGV || u.maGV || u.MaLienKet;
      } catch (_) {}
    }
    return '';
  }

  function notify(msg, isErr = false) {
    if (typeof window.showToast === 'function') {
      window.showToast(msg, isErr ? 'error' : 'success');
      return;
    }
    let el = document.getElementById('knMkToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'knMkToast';
      el.style.cssText = 'position:fixed;top:20px;right:20px;z-index:11000;padding:12px 18px;border-radius:12px;font-weight:800;font-size:13.5px;color:#fff;box-shadow:0 12px 28px rgba(0,0,0,0.22);transition:opacity .25s;';
      document.body.appendChild(el);
    }
    el.style.background = isErr ? '#dc2626' : '#059669';
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; }, 3500);
  }

  function injectStyles() {
    if (document.getElementById('knMkStyles')) return;
    const style = document.createElement('style');
    style.id = 'knMkStyles';
    style.textContent = `
      /* Modal Xin học bù (Giáo viên) */
      #knMkBackdrop {
        position: fixed;
        inset: 0;
        z-index: 10200;
        background: rgba(9, 18, 33, 0.65);
        backdrop-filter: blur(7px);
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      }
      .kn-mk-modal {
        width: 100%;
        max-width: 730px;
        max-height: 92vh;
        background: #fff;
        border-radius: 22px;
        box-shadow: 0 28px 70px rgba(2, 12, 27, 0.42);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        animation: knMkPop 0.2s cubic-bezier(0.22, 1, 0.36, 1);
      }
      @keyframes knMkPop {
        from { opacity: 0; transform: translateY(14px) scale(0.97); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      .kn-mk-head {
        background: linear-gradient(135deg, #0b1c2e 0%, #0f3a60 55%, #f59e0b 145%);
        color: #fff;
        padding: 16px 20px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
      }
      .kn-mk-close {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        border: none;
        background: rgba(255,255,255,0.18);
        color: #fff;
        font-size: 16px;
        font-weight: 800;
        cursor: pointer;
      }
      .kn-mk-body {
        padding: 16px 20px;
        overflow-y: auto;
        flex: 1;
      }
      .kn-mk-student-bar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
        padding: 12px 14px;
        border-radius: 14px;
        background: linear-gradient(135deg, #f0f9ff 0%, #fffbeb 100%);
        border: 1px solid #bae6fd;
      }
      .kn-date-picker-bar {
        margin-top: 13px;
        padding: 12px 14px;
        border-radius: 14px;
        background: #f8fafc;
        border: 1.5px solid #cbd5e1;
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
      }
      .kn-quick-dates {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      .kn-qdate-btn {
        padding: 6px 11px;
        border-radius: 999px;
        border: 1px solid #cbd5e1;
        background: #fff;
        color: #334155;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
      }
      .kn-qdate-btn.active {
        background: #0284c7;
        color: #fff;
        border-color: #0284c7;
      }
      .kn-tier-label {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin: 13px 0 8px;
        font-size: 12.5px;
        font-weight: 900;
        letter-spacing: 0.2px;
      }
      .kn-tier-label.t1 { color: #047857; }
      
      .kn-tier-label.t2 { color: #0369a1; }
      .kn-cute-pill {
        position: relative;
        overflow: hidden;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 13px;
        border-radius: 999px;
        background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%);
        color: #9a4a06;
        border: 1px solid #fcd34d;
        font-size: 12.5px;
        font-weight: 800;
        letter-spacing: 0.1px;
        box-shadow: 0 3px 10px rgba(245, 158, 11, 0.18);
      }
      .kn-cute-pill::after {
        content: "";
        position: absolute;
        top: 0;
        left: 0;
        width: 42%;
        height: 100%;
        background: linear-gradient(90deg, transparent, rgba(255,255,255,0.68), transparent);
        animation: knPillShimmer 3.4s ease-in-out infinite;
      }
      @keyframes knPillShimmer {
        0%, 52% { transform: translateX(-160%) skewX(-24deg); }
        100% { transform: translateX(320%) skewX(-24deg); }
      }
      .kn-pill-star {
        display: inline-block;
        animation: knStarTwinkle 2.4s ease-in-out infinite;
      }
      @keyframes knStarTwinkle {
        0%, 100% { transform: scale(1) rotate(0deg); }
        50% { transform: scale(1.22) rotate(12deg); }
      }
      .kn-cute-pill.alt {
        background: linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%);
        color: #0369a1;
        border-color: #7dd3fc;
        box-shadow: 0 3px 10px rgba(14, 165, 233, 0.15);
      }
      .kn-sub-tag {
        font-size: 12px;
        font-weight: 700;
        color: #64748b;
      }
      @keyframes knCheckPop {
        0% { transform: scale(0.35); opacity: 0; }
        70% { transform: scale(1.2); opacity: 1; }
        100% { transform: scale(1); opacity: 1; }
      }
      .kn-slot-card.selected::after {
        animation: knCheckPop 0.26s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      .kn-radar-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(205px, 1fr));
        gap: 10px;
      }
      .kn-slot-card {
        border-radius: 14px;
        padding: 11px 12px;
        border: 2px solid #cbd5e1;
        background: #fff;
        text-align: left;
        cursor: pointer;
        transition: all 0.15s ease;
        position: relative;
      }
      .kn-slot-card.tier-1 { border-color: #6ee7b7; background: #f0fdf4; }
      .kn-slot-card.tier-2 { border-color: #93c5fd; background: #eff6ff; }
      .kn-slot-card:hover { transform: translateY(-2px); box-shadow: 0 8px 18px rgba(15, 23, 42, 0.08); }
      .kn-slot-card.selected {
        border-color: #0284c7 !important;
        background: linear-gradient(145deg, #e0f2fe 0%, #f0f9ff 100%) !important;
        box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.24);
      }
      .kn-slot-card.selected::after {
        content: "✓";
        position: absolute;
        top: 8px;
        right: 9px;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        background: #0284c7;
        color: #fff;
        font-size: 12px;
        font-weight: 900;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .kn-mk-step-title {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin: 14px 0 8px;
        font-size: 12.5px;
        font-weight: 900;
        color: #0f172a;
        text-transform: uppercase;
      }
      .kn-reason-chips { display: flex; flex-wrap: wrap; gap: 7px; }
      .kn-chip {
        padding: 6px 12px;
        border-radius: 999px;
        border: 1.5px solid #cbd5e1;
        background: #fff;
        color: #334155;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .kn-chip.active { background: #0b1c2e; color: #fff; border-color: #0b1c2e; }
      .kn-mk-foot {
        padding: 13px 20px;
        background: #f8fafc;
        border-top: 1px solid #e2e8f0;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
      }
      .kn-mk-btn {
        padding: 9px 15px;
        border-radius: 10px;
        border: 1px solid #cbd5e1;
        background: #fff;
        color: #0f172a;
        font-size: 13px;
        font-weight: 800;
        cursor: pointer;
      }
      .kn-mk-btn-go {
        background: linear-gradient(135deg, #0284c7, #0ea5e9);
        color: #fff;
        border-color: transparent;
      }
      .kn-mk-btn-go:disabled { opacity: 0.5; cursor: not-allowed; }

      /* Khay theo dõi đề xuất ở Cổng Giáo viên */
      .kn-gv-inbox {
        margin-top: 18px;
        background: #fff;
        border: 1px solid #e2e8f0;
        border-radius: 16px;
        padding: 16px 18px;
        box-shadow: 0 4px 16px rgba(15, 23, 42, 0.04);
      }
      .kn-stepper-list {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
        gap: 10px;
        margin-top: 12px;
      }
      .kn-step-card {
        border: 1px solid #e2e8f0;
        border-radius: 14px;
        padding: 12px 14px;
        background: #f8fafc;
      }
      .kn-step-track {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 9px;
        font-size: 11px;
        font-weight: 800;
        flex-wrap: wrap;
      }
      .kn-st-node { padding: 3px 8px; border-radius: 999px; background: #e2e8f0; color: #64748b; }
      .kn-st-node.on-wait { background: #fef3c7; color: #b45309; }
      .kn-st-node.on-ok   { background: #dcfce7; color: #15803d; }
      .kn-st-node.on-done { background: #dbeafe; color: #0369a1; }
      .kn-st-node.on-no   { background: #fee2e2; color: #b91c1c; }

      /* Quả chuông thông báo nổi ở Cổng Quản lý */
      #knQlBellWrap {
        position: fixed;
        right: 24px;
        bottom: 88px;
        z-index: 9995;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      }
      .kn-bell-btn {
        position: relative;
        width: 54px;
        height: 54px;
        border-radius: 50%;
        border: 2px solid #fde68a;
        background: linear-gradient(135deg, #0b1c2e 0%, #1e3a5f 100%);
        color: #fff;
        font-size: 23px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        box-shadow: 0 10px 26px rgba(11, 28, 46, 0.35);
        transition: transform 0.16s ease, box-shadow 0.16s ease;
      }
      .kn-bell-btn:hover { transform: translateY(-2px) scale(1.05); }
      .kn-bell-btn.has-new {
        background: linear-gradient(135deg, #d97706 0%, #f59e0b 100%);
        border-color: #fef3c7;
        box-shadow: 0 10px 28px rgba(245, 158, 11, 0.5);
      }
      .kn-bell-btn.has-new .kn-bell-ico {
        display: inline-block;
        animation: knBellShake 2.2s ease-in-out infinite;
      }
      @keyframes knBellShake {
        0%, 60%, 100% { transform: rotate(0); }
        10% { transform: rotate(15deg); }
        20% { transform: rotate(-14deg); }
        30% { transform: rotate(10deg); }
        40% { transform: rotate(-8deg); }
        50% { transform: rotate(4deg); }
      }
      .kn-bell-count {
        position: absolute;
        top: -5px;
        right: -5px;
        min-width: 22px;
        height: 22px;
        padding: 0 6px;
        border-radius: 999px;
        background: #ef4444;
        color: #fff;
        font-size: 11.5px;
        font-weight: 900;
        border: 2px solid #fff;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .kn-bell-pop {
        position: absolute;
        right: 0;
        bottom: 66px;
        width: 370px;
        max-width: calc(100vw - 32px);
        background: #fff;
        border-radius: 18px;
        border: 1px solid #e2e8f0;
        box-shadow: 0 22px 54px rgba(15, 23, 42, 0.28);
        overflow: hidden;
        display: none;
        animation: knMkPop 0.18s ease-out;
      }
      .kn-bell-pop.open { display: block; }
      .kn-bell-pop-head {
        background: linear-gradient(135deg, #0b1c2e 0%, #0f3a60 70%, #f59e0b 160%);
        color: #fff;
        padding: 13px 16px;
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .kn-bell-pop-list {
        max-height: 320px;
        overflow-y: auto;
        padding: 10px 12px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .kn-bell-item {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        padding: 10px 11px;
        font-size: 12.5px;
      }
      .kn-bell-pop-foot {
        padding: 10px 12px;
        border-top: 1px solid #e2e8f0;
        background: #f8fafc;
      }

      /* Hộp thư Thẻ Đối chiếu 2 vế ở Cổng Quản lý */
      #knQlMakeupInbox {
        margin-bottom: 18px;
        border-radius: 18px;
        padding: 16px 18px;
        background: linear-gradient(135deg, #fffbeb 0%, #f0f9ff 100%);
        border: 1.5px solid #fcd34d;
        box-shadow: 0 8px 24px rgba(245, 158, 11, 0.12);
      }
      .kn-ticket-grid { display: flex; flex-direction: column; gap: 12px; margin-top: 12px; }
      .kn-ticket-card {
        background: #fff;
        border: 1px solid #e2e8f0;
        border-radius: 16px;
        padding: 14px 16px;
        box-shadow: 0 4px 14px rgba(15, 23, 42, 0.05);
      }
      .kn-ticket-split {
        display: grid;
        grid-template-columns: 1fr auto 1fr;
        gap: 12px;
        align-items: center;
        margin: 10px 0 12px;
      }
      @media (max-width: 720px) {
        .kn-ticket-split { grid-template-columns: 1fr; }
        .kn-ticket-arrow { transform: rotate(90deg); justify-self: center; }
      }
      .kn-ticket-side {
        padding: 10px 12px;
        border-radius: 12px;
        background: #f8fafc;
        border: 1px dashed #cbd5e1;
      }
      .kn-ticket-side.right { background: #f0fdf4; border-color: #6ee7b7; }
      .kn-ticket-side.right.cross { background: #eff6ff; border-color: #93c5fd; }
      .kn-ticket-arrow {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        background: #e0f2fe;
        color: #0284c7;
        font-weight: 900;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .kn-ticket-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        flex-wrap: wrap;
        border-top: 1px solid #f1f5f9;
        padding-top: 10px;
      }
    `;
    document.head.appendChild(style);
  }

  // ==================== PHẦN A: CỔNG GIÁO VIÊN (CHỌN NGÀY + 2 NẤC CÙNG KHÓA) ====================
  function ensureGvModal() {
    if (document.getElementById('knMkBackdrop')) return;
    const bd = document.createElement('div');
    bd.id = 'knMkBackdrop';
    bd.onclick = (e) => { if (e.target === bd) closeSmartMakeupModal(); };
    bd.innerHTML = `
      <div class="kn-mk-modal">
        <div class="kn-mk-head">
          <div>
            <div style="font-size:11px;font-weight:800;letter-spacing:.4px;opacity:.9;">QUY CHẾ HỌC BÙ • BẮT BUỘC CÙNG KHÓA HỌC (2 NẤC ƯU TIÊN)</div>
            <div style="font-size:17px;font-weight:900;margin-top:2px;">🔄 Xin học bù &amp; Gửi Quản lý duyệt</div>
          </div>
          <button type="button" class="kn-mk-close" onclick="closeSmartMakeupModal()">✕</button>
        </div>
        <div class="kn-mk-body" id="knMkBody"></div>
        <div class="kn-mk-foot" id="knMkFoot"></div>
      </div>
    `;
    document.body.appendChild(bd);
  }

  window.closeSmartMakeupModal = function () {
    const bd = document.getElementById('knMkBackdrop');
    if (bd) bd.style.display = 'none';
  };

  window.openSmartMakeupModal = async function (info = {}) {
    injectStyles();
    ensureGvModal();

    currentCtx = {
      maGV: info.maGV || getMaGVCurrent() || 'AUTO',
      maPhieuDK: info.maPhieuDK,
      ngayNghi: info.ngayNghi || document.getElementById('ddNgay')?.value || addDaysISO(0),
      ngayHocBu: info.ngayHocBu || defaultMakeupDateISO()
    };
    selectedSlot = null;
    selectedReason = REASONS[1];

    const bd = document.getElementById('knMkBackdrop');
    bd.style.display = 'flex';
    document.getElementById('knMkBody').innerHTML = '<div style="text-align:center;padding:32px;color:#64748b;font-weight:700;">📡 Đang tải danh sách ca học bù cùng khóa...</div>';
    document.getElementById('knMkFoot').innerHTML = '';

    await fetchSlotsForDate(currentCtx.ngayHocBu, true);
  };

  async function fetchSlotsForDate(ngayISO, isInitial = false) {
    if (!currentCtx) return;
    currentCtx.ngayHocBu = ngayISO;
    selectedSlot = null;

    if (!isInitial) {
      const area = document.getElementById('knMkSlotsArea');
      if (area) area.innerHTML = '<div style="text-align:center;padding:20px;color:#64748b;font-weight:700;">⏳ Đang lọc các ca cùng khóa ngày ' + fmtDateVN(ngayISO) + '...</div>';
    }

    try {
      const qs = new URLSearchParams({
        maPhieuDK: currentCtx.maPhieuDK,
        ngayHocBu: ngayISO
      });
      const res = await fetch(`${API_ROOT}/giaovien/${encodeURIComponent(currentCtx.maGV)}/hocbu/radar?${qs.toString()}`);
      const rawText = await res.text();
      let data = {};
      try { data = JSON.parse(rawText); } catch (_) {}

      if (!res.ok) {
        const msg = (res.status === 404 && !data.error)
          ? 'Chưa tìm thấy API trên server — hãy lưu server.js và khởi động lại node server.js!'
          : (data.error || `Lỗi máy chủ (${res.status}).`);
        document.getElementById('knMkBody').innerHTML = `<div style="padding:20px;color:#b91c1c;background:#fef2f2;border-radius:12px;font-weight:700;">${esc(msg)}</div>`;
        return;
      }

      currentData = data;
      selectedSlot = (data.slots || [])[0] || null;

      if (isInitial) renderGvModalShell();
      else updateQuickDateButtons();

      renderSlotsArea();
      renderGvFooter();
    } catch (err) {
      document.getElementById('knMkBody').innerHTML = `<div style="padding:20px;color:#b91c1c;background:#fef2f2;border-radius:12px;font-weight:700;">Lỗi kết nối máy chủ: ${esc(err.message || err)}</div>`;
    }
  }

  function renderGvModalShell() {
    const hv = currentData.hocVien;
    const d0 = addDaysISO(0);
    const d1 = addDaysISO(1);
    const d2 = addDaysISO(2);

    document.getElementById('knMkBody').innerHTML = `
      <div class="kn-mk-student-bar">
        <div>
          <div style="font-size:16px;font-weight:900;color:#0f172a;">${esc(hv.hoTen)} <span style="font-size:12.5px;color:#0284c7;">(${esc(hv.maHV)})</span></div>
          <div style="font-size:12.5px;color:#475569;margin-top:2px;">
            Phiếu <b>#${esc(hv.maPhieuDK)}</b> • Lớp gốc: <b>${esc(hv.maLopGoc)}</b> • HLV gốc: <b>${esc(hv.tenHLVGoc)}</b>
          </div>
          <div style="font-size:12px;color:#0369a1;font-weight:800;margin-top:2px;">
            📘 Khóa học bắt buộc khớp: ${esc(hv.tenKhoaHoc || hv.maKhoaHoc || '—')}
          </div>
        </div>
        <div>
          <label style="display:block;font-size:11px;font-weight:800;color:#64748b;margin-bottom:2px;">NGÀY VẮNG (GỐC)</label>
          <input type="date" id="knMkNgayNghi" value="${esc(currentCtx.ngayNghi)}" style="padding:6px 9px;border:1px solid #cbd5e1;border-radius:8px;font-weight:700;font-size:13px;" />
        </div>
      </div>

      <div class="kn-date-picker-bar">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <label for="knMkNgayBu" style="font-size:12.5px;font-weight:900;color:#0f172a;">📅 1. CHỌN NGÀY MUỐN HỌC BÙ:</label>
          <input type="date" id="knMkNgayBu" value="${esc(currentCtx.ngayHocBu)}"
            style="padding:7px 11px;border:2px solid #0284c7;border-radius:10px;font-weight:800;font-size:13.5px;color:#0f172a;background:#fff;" />
        </div>
        <div class="kn-quick-dates">
          <button type="button" class="kn-qdate-btn" data-qdate="${d0}">Hôm nay</button>
          <button type="button" class="kn-qdate-btn" data-qdate="${d1}">Ngày mai</button>
          <button type="button" class="kn-qdate-btn" data-qdate="${d2}">Ngày kia</button>
        </div>
      </div>

      <div id="knMkSlotsArea" style="margin-top:8px;"></div>

      <div class="kn-mk-step-title"><span>3. Lý do &amp; Ghi chú gửi Quản lý</span></div>
      <div class="kn-reason-chips">
        ${REASONS.map(r => `<button type="button" class="kn-chip ${r === selectedReason ? 'active' : ''}" data-reason="${esc(r)}">${esc(r)}</button>`).join('')}
      </div>

      <div style="margin-top:9px;">
        <input type="text" id="knMkNote" placeholder="Ghi chú thêm cho Quản lý (VD: Phụ huynh xin bù sang chiều Thứ 5)..."
          style="width:100%;box-sizing:border-box;padding:9px 12px;border:1px solid #cbd5e1;border-radius:10px;font-size:13px;" />
      </div>
    `;

    updateQuickDateButtons();

    document.getElementById('knMkNgayBu').addEventListener('change', (e) => {
      if (e.target.value) fetchSlotsForDate(e.target.value, false);
    });
    document.querySelectorAll('.kn-qdate-btn').forEach(btn => {
      btn.onclick = () => {
        const val = btn.dataset.qdate;
        document.getElementById('knMkNgayBu').value = val;
        fetchSlotsForDate(val, false);
      };
    });
    document.querySelectorAll('.kn-chip').forEach(ch => {
      ch.onclick = () => {
        selectedReason = ch.dataset.reason;
        document.querySelectorAll('.kn-chip').forEach(x => x.classList.toggle('active', x === ch));
      };
    });
  }

  function updateQuickDateButtons() {
    document.querySelectorAll('.kn-qdate-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.qdate === currentCtx?.ngayHocBu);
    });
  }

  function renderSlotCard(s, idx) {
    const isSel = selectedSlot && selectedSlot.maLop === s.maLop && selectedSlot.maCa === s.maCa && selectedSlot.ngay === s.ngay;
    const hvTxt = s.dangGhepBu > 0 ? `${s.siSoCoDinh} HV (+${s.dangGhepBu} bù)` : `${s.siSoCoDinh} HV`;
    return `
      <button type="button" class="kn-slot-card ${s.cungHLV ? 'tier-1' : 'tier-2'} ${isSel ? 'selected' : ''}" data-sidx="${idx}">
        <div style="font-size:13px;font-weight:900;color:#0369a1;padding-right:26px;line-height:1.35;">
          ⏰ ${esc(s.tenCa)} ${s.khungGio ? `(${esc(s.khungGio)})` : ''}
        </div>
        <div style="font-size:12px;color:#0f172a;margin-top:4px;display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <span><b>${esc(s.maLop)}</b>${s.laLopGoc ? ' (Lớp gốc)' : ''}</span>
          <span style="font-size:11.5px;font-weight:800;color:${s.cungHLV ? '#047857' : '#0369a1'};">👥 ${hvTxt}</span>
        </div>
        <div style="font-size:11.5px;color:#475569;margin-top:3px;">
          👨‍🏫 HLV: <b>${esc(s.tenHLV)}</b>
        </div>
      </button>
    `;
  }

  function renderSlotsArea() {
    const area = document.getElementById('knMkSlotsArea');
    if (!area || !currentData) return;

    if (currentData.laChuNhat) {
      area.innerHTML = `
        <div style="padding:18px;border-radius:14px;background:#fff7ed;border:1px dashed #fdba74;color:#9a3412;font-size:13px;font-weight:700;text-align:center;">
          🏖️ Ngày ${fmtDateVN(currentData.ngayHocBu)} là Chủ nhật (CLB không có lịch học). Hãy chọn ngày từ Thứ 2 đến Thứ 7 nhé!
        </div>
      `;
      return;
    }

    const slots = (currentData.slots || []).filter(s => s.cungHLV !== false);
    if (!slots.length) {
      area.innerHTML = `
        <div style="padding:18px;border-radius:14px;background:#f8fafc;border:1px dashed #cbd5e1;color:#475569;font-size:13px;font-weight:700;text-align:center;">
          Không có lớp cùng khóa học mở vào ${esc(currentData.thu)} (${fmtDateVN(currentData.ngayHocBu)}). Hãy chọn ngày khác!
        </div>
      `;
      return;
    }

    area.innerHTML = `
      <div style="font-size:12px;color:#475569;font-weight:700;margin-top:4px;">
        📋 2. CHỌN CA HỌC BÙ NGÀY <b>${esc(currentData.thu)} (${fmtDateVN(currentData.ngayHocBu)})</b> — <i>Không giới hạn sĩ số</i>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin:12px 0 9px;">
        <span class="kn-cute-pill"><span class="kn-pill-star">⭐</span> Cùng khóa học</span>
        <span style="font-size:12px;color:#64748b;font-weight:700;">${slots.length} ca</span>
      </div>
      <div class="kn-radar-grid">${slots.map((s, idx) => renderSlotCard(s, idx)).join('')}</div>
    `;

    area.querySelectorAll('.kn-slot-card').forEach(btn => {
      btn.onclick = () => {
        selectedSlot = slots[Number(btn.dataset.sidx)];
        renderSlotsArea();
        renderGvFooter();
      };
    });
  }

  function renderGvFooter() {
    const foot = document.getElementById('knMkFoot');
    if (!foot) return;

    const summary = selectedSlot
      ? `Đã chọn: <b>${selectedSlot.thu} ${fmtDateVN(selectedSlot.ngay)}</b> • <b>${esc(selectedSlot.tenCa)}</b> • Lớp <b>${esc(selectedSlot.maLop)}</b> ${selectedSlot.cungHLV ? '<span style="color:#059669;font-weight:800;">(Cùng HLV)</span>' : `<span style="color:#0284c7;font-weight:800;">(Bù chéo: ${esc(selectedSlot.tenHLV)})</span>`}`
      : '<span style="color:#dc2626;font-weight:700;">Chưa chọn suất học bù</span>';

    foot.innerHTML = `
      <div style="font-size:12.5px;color:#334155;">${summary}</div>
      <div style="display:flex;gap:8px;">
        <button type="button" class="kn-mk-btn" onclick="closeSmartMakeupModal()">Đóng</button>
        <button type="button" class="kn-mk-btn kn-mk-btn-go" id="knMkSubmitBtn" ${selectedSlot ? '' : 'disabled'}>
          🚀 Gửi đề xuất cho Quản lý
        </button>
      </div>
    `;

    document.getElementById('knMkSubmitBtn')?.addEventListener('click', submitGvMakeupRequest);
  }

  async function submitGvMakeupRequest() {
    if (!currentData || !selectedSlot) return;
    const btn = document.getElementById('knMkSubmitBtn');
    const ngayNghi = document.getElementById('knMkNgayNghi')?.value || addDaysISO(0);
    const extraNote = (document.getElementById('knMkNote')?.value || '').trim();
    const hv = currentData.hocVien;

    btn.disabled = true;
    btn.textContent = '⏳ Đang gửi Quản lý...';

    try {
      const tagCheo = selectedSlot.cungHLV ? '' : ` [Bù chéo sang HLV ${selectedSlot.tenHLV}]`;
      const ghiChuFull = `[HLV ${hv.tenHLVGoc} đề xuất]${tagCheo} ${selectedReason}${extraNote ? ' — ' + extraNote : ''}`;

      const res = await fetch(`${API_ROOT}/hocbu`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          maPhieuDK: hv.maPhieuDK,
          ngayNghi,
          ngayHocBu: selectedSlot.ngay,
          maCaBu: selectedSlot.maCa,
          caHocBu: selectedSlot.maCa,
          maLopBu: selectedSlot.maLop,
          lyDo: selectedReason,
          ghiChu: ghiChuFull,
          cheDo: 'CHO'
        })
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || 'Không gửi được đề xuất học bù.', true);
        btn.disabled = false;
        btn.textContent = '🚀 Gửi đề xuất cho Quản lý';
        return;
      }

      notify(`Đã gửi đề xuất học bù cho ${hv.hoTen} tới Quản lý!`);
      closeSmartMakeupModal();
      loadGvMakeupStepper();
    } catch (_) {
      notify('Mất kết nối máy chủ khi gửi đề xuất.', true);
      btn.disabled = false;
      btn.textContent = '🚀 Gửi đề xuất cho Quản lý';
    }
  }

  // Khay Mini Stepper theo dõi đề xuất đã gửi ở tab Điểm danh (Cổng Giáo viên)
  async function loadGvMakeupStepper() {
    if (!isGVPage) return;
    const maGV = getMaGVCurrent();
    if (!maGV) return;

    const tabDD = document.getElementById('tab-diemdanh');
    if (!tabDD) return;

    let box = document.getElementById('knGvMakeupStepperBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'knGvMakeupStepperBox';
      box.className = 'kn-gv-inbox';
      tabDD.appendChild(box);
    }

    try {
      const res = await fetch(`${API_ROOT}/giaovien/${encodeURIComponent(maGV)}/hocbu/de-xuat`);
      if (!res.ok) return;
      const list = await res.json();

      if (!list.length) {
        box.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:15px;color:#0f172a;">🔄 Theo dõi phiếu xin học bù đã gửi Quản lý</strong>
            <span style="font-size:12px;color:#64748b;">Chưa có đề xuất nào</span>
          </div>
        `;
        return;
      }

      const waitCount = list.filter(x => x.trangThaiCode === 'CHO').length;
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <div>
            <strong style="font-size:15px;color:#0f172a;">🔄 Phiếu xin học bù đã gửi Quản lý</strong>
            <span style="margin-left:8px;font-size:12px;font-weight:800;padding:3px 9px;border-radius:999px;background:${waitCount ? '#fef3c7;color:#b45309' : '#dcfce7;color:#15803d'};">
              ${waitCount ? `⏳ ${waitCount} đang chờ duyệt` : '✓ Đã xử lý hết'}
            </span>
          </div>
          <button type="button" class="kn-mk-btn" style="padding:5px 11px;font-size:12px;" onclick="window._reloadGvStepper()">↻ Làm mới</button>
        </div>
        <div class="kn-stepper-list">
          ${list.slice(0, 6).map(item => {
            const st = item.trangThaiCode;
            const stepHtml = st === 'HUY'
              ? `<span class="kn-st-node on-no">✕ Quản lý từ chối / Đã hủy</span>`
              : `
                <span class="kn-st-node ${st === 'CHO' ? 'on-wait' : 'on-ok'}">1. Chờ QL duyệt</span>
                <span>→</span>
                <span class="kn-st-node ${st === 'DA_XEP' || st === 'HOAN_THANH' ? 'on-ok' : ''}">2. Đã xếp lịch</span>
                <span>→</span>
                <span class="kn-st-node ${st === 'HOAN_THANH' ? 'on-done' : ''}">3. Đã đi bù</span>
              `;
            return `
              <div class="kn-step-card">
                <div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;">
                  <strong>${esc(item.tenHV)} <span style="color:#64748b;font-weight:600;">(${esc(item.maLopGoc)})</span></strong>
                  <span style="font-size:11.5px;color:#0284c7;font-weight:800;">#${esc(item.maPhieuHB)}</span>
                </div>
                <div style="font-size:12px;color:#475569;margin-top:4px;">
                  📅 Bù <b>${fmtDateVN(item.ngayHocBu)}</b> • <b>${esc(item.tenCa || item.maCaBu)}</b> • Lớp <b>${esc(item.maLopBu || 'Chờ ghép')}</b>
                  ${!item.cungHLV && item.tenHLVBu ? `<span style="color:#0284c7;font-weight:700;"> (Bù chéo: ${esc(item.tenHLVBu)})</span>` : ''}
                </div>
                ${item.ghiChu ? `<div style="font-size:11.5px;color:#64748b;margin-top:3px;">💬 ${esc(item.ghiChu)}</div>` : ''}
                <div class="kn-step-track">${stepHtml}</div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } catch (_) {}
  }
  window._reloadGvStepper = loadGvMakeupStepper;

  // ==================== PHẦN B: CỔNG QUẢN LÝ (CHUÔNG 🔔 + HỘP THƯ ĐỐI CHIẾU 2 VẾ) ====================
  function updateQlBellAndBadge(pending) {
    const count = pending.length;

    // 1. Chấm đỏ trên menu "Điều phối học bù"
    const menuBadge = document.getElementById('menuBadgeHocBu');
    if (menuBadge) {
      if (count > 0) {
        menuBadge.textContent = `🔔 ${count}`;
        menuBadge.classList.remove('hidden');
        menuBadge.style.display = 'inline-flex';
      } else {
        menuBadge.textContent = '0';
        menuBadge.classList.add('hidden');
        menuBadge.style.display = '';
      }
    }

    // 2. Quả chuông nổi góc phải dưới (ngay trên nút Quét QR)
    let wrap = document.getElementById('knQlBellWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'knQlBellWrap';
      wrap.innerHTML = `
        <div class="kn-bell-pop" id="knQlBellPop"></div>
        <button type="button" class="kn-bell-btn" id="knQlBellBtn" title="Thông báo đề xuất học bù từ HLV">
          <span class="kn-bell-ico">🔔</span>
          <span class="kn-bell-count" id="knQlBellCount" style="display:none;">0</span>
        </button>
      `;
      document.body.appendChild(wrap);

      document.getElementById('knQlBellBtn').onclick = (e) => {
        e.stopPropagation();
        document.getElementById('knQlBellPop').classList.toggle('open');
      };
      document.addEventListener('click', (e) => {
        if (!wrap.contains(e.target)) {
          document.getElementById('knQlBellPop')?.classList.remove('open');
        }
      });
    }

    const btn = document.getElementById('knQlBellBtn');
    const badge = document.getElementById('knQlBellCount');
    const pop = document.getElementById('knQlBellPop');

    btn.classList.toggle('has-new', count > 0);
    badge.style.display = count > 0 ? 'flex' : 'none';
    badge.textContent = count > 99 ? '99+' : String(count);

    if (lastPendingCount >= 0 && count > lastPendingCount) {
      notify(`🔔 Có ${count - lastPendingCount} đề xuất học bù mới từ HLV!`);
    }
    lastPendingCount = count;

    const listHtml = count ? pending.slice(0, 6).map(r => {
      const maHB = esc(String(r.MaPhieuHB || '').trim());
      const caTxt = r.TenCaBu || r.MaCaBu || '';
      const coLop = Boolean(r.MaLopBu);
      const tierBadge = r.CungHLV
        ? '<span style="font-size:10.5px;font-weight:800;padding:2px 6px;border-radius:999px;background:#fef3c7;color:#9a4a06;border:1px solid #fcd34d;">⭐ Cùng khóa học</span>'
        : `<span style="font-size:10.5px;font-weight:800;padding:2px 6px;border-radius:999px;background:#dbeafe;color:#1d4ed8;">Bù chéo: ${esc(r.TenHLVBu)}</span>`;
      return `
        <div class="kn-bell-item">
          <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;">
            <strong style="color:#0f172a;">${esc(r.TenHV || r.MaHV)}</strong>
            ${tierBadge}
          </div>
          <div style="color:#475569;margin-top:3px;">
            🎫 #${maHB} • HLV gốc: <b>${esc(r.TenHLVGoc)}</b> (${esc(r.MaLopGoc)})
          </div>
          <div style="color:#047857;font-weight:700;margin-top:2px;">
            ➜ Bù ${r.NgayHocBu ? fmtDateVN(r.NgayHocBu) : '—'} • ${esc(caTxt)} ${coLop ? `• ${esc(r.MaLopBu)}` : ''}
          </div>
          <div style="display:flex;gap:6px;margin-top:7px;">
            ${coLop ? `<button type="button" class="kn-mk-btn" style="padding:5px 10px;font-size:11.5px;background:#059669;color:#fff;border-color:transparent;" onclick="window._qlQuickApproveHB('${maHB}')">✅ Duyệt ngay</button>` : ''}
            <button type="button" class="kn-mk-btn" style="padding:5px 10px;font-size:11.5px;" onclick="window._qlGoHocBuTab()">Xem chi tiết</button>
          </div>
        </div>
      `;
    }).join('') : `
      <div style="text-align:center;padding:24px 12px;color:#64748b;font-size:13px;">
        <div style="font-size:26px;margin-bottom:4px;">✨</div>
        Không có đề xuất học bù nào đang chờ duyệt.
      </div>
    `;

    pop.innerHTML = `
      <div class="kn-bell-pop-head">
        <strong style="font-size:13.5px;">🔔 Đề xuất học bù chờ duyệt (${count})</strong>
        <button type="button" style="border:none;background:rgba(255,255,255,0.2);color:#fff;border-radius:8px;padding:3px 8px;font-size:11px;font-weight:800;cursor:pointer;" onclick="window._qlRefreshBell()">↻</button>
      </div>
      <div class="kn-bell-pop-list">${listHtml}</div>
      <div class="kn-bell-pop-foot">
        <button type="button" class="kn-mk-btn kn-mk-btn-go" style="width:100%;padding:8px 12px;font-size:12.5px;" onclick="window._qlGoHocBuTab()">
          Mở tab Điều phối lịch học bù →
        </button>
      </div>
    `;
  }

  window._qlGoHocBuTab = function () {
    document.getElementById('knQlBellPop')?.classList.remove('open');
    const li = document.querySelector('li[data-tab="hocbu"]');
    if (typeof window.switchTab === 'function' && li) window.switchTab('hocbu', li);
    else if (li) li.click();
    setTimeout(() => {
      document.getElementById('knQlMakeupInbox')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 250);
  };

  window._qlRefreshBell = function () { renderQlMakeupInbox(); };

  async function renderQlMakeupInbox() {
    if (!isQLPage || isLoadingQlInbox) return;
    isLoadingQlInbox = true;

    try {
      const res = await fetch(`${API_ROOT}/hocbu/hop-thu`);
      if (!res.ok) return;
      const data = await res.json();
      const pending = data.danhSach || [];

      updateQlBellAndBadge(pending);

      const sec = document.getElementById('hocbu');
      if (!sec) return;

      let box = document.getElementById('knQlMakeupInbox');
      if (!pending.length) {
        if (box) box.remove();
        return;
      }

      if (!box) {
        box = document.createElement('div');
        box.id = 'knQlMakeupInbox';
        const toolbar = sec.querySelector('.pdk-toolbar') || sec.firstElementChild;
        if (toolbar) sec.insertBefore(box, toolbar);
        else sec.prepend(box);
      }

      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-size:22px;">📬</span>
            <div>
              <div style="font-size:15.5px;font-weight:900;color:#0f172a;">
                Hộp thư Đề xuất học bù chờ duyệt
                <span style="margin-left:6px;padding:2px 9px;border-radius:999px;background:#ef4444;color:#fff;font-size:12px;">${pending.length} phiếu mới</span>
              </div>
              <div style="font-size:12.5px;color:#64748b;">Đã đối chiếu điều kiện Cùng Khóa học. Duyệt nhanh 1 chạm, đổi ca khác hoặc từ chối có phản hồi.</div>
            </div>
          </div>
        </div>

        <div class="kn-ticket-grid">
          ${pending.map(r => {
            const maHB = esc(String(r.MaPhieuHB || '').trim());
            const caTxt = r.TenCaBu || r.MaCaBu || 'Chưa chọn ca';
            const coLopBu = Boolean(r.MaLopBu);
            const badgeHtml = r.CungHLV
              ? '<span style="font-size:11.5px;font-weight:800;padding:3px 10px;border-radius:999px;background:#dcfce7;color:#15803d;">🟢 Nấc 1: Cùng HLV &amp; Cùng khóa</span>'
              : `<span style="font-size:11.5px;font-weight:800;padding:3px 10px;border-radius:999px;background:#dbeafe;color:#1d4ed8;">🔵 Nấc 2: Bù chéo HLV (${esc(r.TenHLVGoc)} ➔ ${esc(r.TenHLVBu)})</span>`;

            return `
              <div class="kn-ticket-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                  <div style="font-size:13px;font-weight:800;color:#0369a1;">
                    🎫 Phiếu #${maHB} • Khóa: <u>${esc(r.TenKhoaHoc || '—')}</u>
                  </div>
                  ${badgeHtml}
                </div>

                <div class="kn-ticket-split">
                  <div class="kn-ticket-side">
                    <div style="font-size:11px;font-weight:800;color:#64748b;text-transform:uppercase;">Lịch gốc</div>
                    <div style="font-size:14.5px;font-weight:900;color:#0f172a;margin-top:2px;">${esc(r.TenHV || r.MaHV)} <span style="font-size:12px;color:#64748b;">(#${esc(r.MaPhieuDK)})</span></div>
                    <div style="font-size:12.5px;color:#475569;margin-top:3px;">
                      Lớp gốc: <b>${esc(r.MaLopGoc || '—')}</b> • HLV: <b>${esc(r.TenHLVGoc)}</b>
                    </div>
                    ${(r.GhiChu || r.LyDo) ? `<div style="font-size:12px;color:#92400e;margin-top:4px;font-weight:600;">💬 ${esc(r.GhiChu || r.LyDo)}</div>` : ''}
                  </div>

                  <div class="kn-ticket-arrow">➜</div>

                  <div class="kn-ticket-side right ${r.CungHLV ? '' : 'cross'}">
                    <div style="font-size:11px;font-weight:800;color:${r.CungHLV ? '#047857' : '#1d4ed8'};text-transform:uppercase;">Lịch học bù đề xuất</div>
                    <div style="font-size:14.5px;font-weight:900;color:#0f172a;margin-top:2px;">
                      📅 ${r.NgayHocBu ? fmtDateVN(r.NgayHocBu) : 'Chưa chọn'} • ${esc(caTxt)} ${r.KhungGio ? `(${esc(r.KhungGio)})` : ''}
                    </div>
                    <div style="font-size:12.5px;color:#334155;margin-top:3px;">
                      Lớp bù: <b>${coLopBu ? esc(r.MaLopBu) : 'Chưa chỉ định'}</b> • HLV đứng lớp: <b>${esc(r.TenHLVBu)}</b>
                    </div>
                  </div>
                </div>

                <div class="kn-ticket-actions">
                  ${coLopBu ? `
                    <button type="button" class="kn-mk-btn" style="background:#059669;color:#fff;border-color:transparent;" onclick="window._qlQuickApproveHB('${maHB}')">
                      ✅ Duyệt xếp lịch ngay
                    </button>
                  ` : ''}
                  <button type="button" class="kn-mk-btn" style="background:#e0f2fe;color:#0369a1;border-color:#7dd3fc;" onclick="if(typeof openHocBuModal==='function') openHocBuModal('${maHB}')">
                    🔀 ${coLopBu ? 'Đổi ca khác' : 'Chọn lớp & Duyệt'}
                  </button>
                  <button type="button" class="kn-mk-btn" style="background:#fef2f2;color:#b91c1c;border-color:#fecaca;" onclick="window._qlQuickRejectHB('${maHB}')">
                    ✕ Từ chối
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } catch (_) {
    } finally {
      isLoadingQlInbox = false;
    }
  }

  window._qlQuickApproveHB = async function (maHB) {
    try {
      const res = await fetch(`${API_ROOT}/hocbu/${encodeURIComponent(maHB)}/duyet-nhanh`, { method: 'PUT' });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || 'Không duyệt nhanh được phiếu này.', true);
        return;
      }
      notify(data.message || 'Đã duyệt xếp lịch học bù!');
      if (typeof window.loadHocBu === 'function') await window.loadHocBu();
      renderQlMakeupInbox();
    } catch (_) {
      notify('Lỗi kết nối khi duyệt học bù.', true);
    }
  };

  window._qlQuickRejectHB = async function (maHB) {
    const lyDo = window.prompt(`Nhập lý do từ chối phiếu học bù ${maHB} (gửi ngược về cho HLV):`, 'Ca đề xuất chưa phù hợp, vui lòng chọn ngày/ca khác');
    if (lyDo === null) return;
    try {
      const res = await fetch(`${API_ROOT}/hocbu/${encodeURIComponent(maHB)}/tu-choi`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lyDo })
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || 'Không thể từ chối phiếu.', true);
        return;
      }
      notify(data.message || 'Đã từ chối đề xuất.');
      if (typeof window.loadHocBu === 'function') await window.loadHocBu();
      renderQlMakeupInbox();
    } catch (_) {
      notify('Lỗi kết nối khi từ chối học bù.', true);
    }
  };

  function isLeTanCurrentUser() {
    try {
      const u = JSON.parse(localStorage.getItem('currentUser') || 'null');
      return String((u && (u.role || u.VaiTro)) || '').trim().toLowerCase() === 'letan';
    } catch (_) {
      return false;
    }
  }

  function boot() {
    injectStyles();
    if (isGVPage) {
      setTimeout(loadGvMakeupStepper, 900);
    }
    if (isQLPage && !isLeTanCurrentUser()) {
      setTimeout(renderQlMakeupInbox, 600);
      setInterval(() => {
        if (!document.hidden) renderQlMakeupInbox();
      }, 15000);

      let obsTimer = null;
      const tbody = document.getElementById('tableHocBu');
      if (tbody) {
        const obs = new MutationObserver(() => {
          clearTimeout(obsTimer);
          obsTimer = setTimeout(renderQlMakeupInbox, 200);
        });
        obs.observe(tbody, { childList: true });
      }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
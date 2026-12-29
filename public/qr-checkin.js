/* ==========================================================================
   KÌNH NGƯ SWIM — MÔ-ĐUN QUÉT MÃ QR 2 NHÁNH (XÁC NHẬN ĐIỂM DANH | HỒ SƠ 360°)
   Dùng chung cho Cổng Quản lý (quanly.html) & Cổng Giáo viên (giaovien.html)
   ========================================================================== */
(function () {
  if (window.__KN_QR_INIT__) return;
  window.__KN_QR_INIT__ = true;

  const API_ROOT = '/api';
  let qrScanner = null;
  let cameraRunning = false;
  let currentData = null;
  let selectedPhieuIdx = 0;
  let sessionLogs = [];
  let countdownTimer = null;
  let isProcessingScan = false;

  // 1. Tự nhận diện vai trò (Quản lý hay Giáo viên)
  function detectAuthContext() {
    const path = (window.location.pathname || '').toLowerCase();
    const isGVPage = path.includes('giaovien');
    let user = null;
    for (const k of ['currentUser', 'user', 'giaovien', 'gvHienTai', 'quanly', 'authUser']) {
      try {
        const raw = localStorage.getItem(k);
        if (raw && raw.startsWith('{')) {
          user = JSON.parse(raw);
          break;
        }
      } catch (_) {}
    }
    const roleRaw = String(user?.role || user?.VaiTro || '').toLowerCase();
    const role = (isGVPage || roleRaw.includes('giao') || roleRaw === 'gv') ? 'GiaoVien' : 'QuanLy';
    const maGV = user?.MaGV || user?.maGV || user?.MaLienKet || user?.maLienKet || '';
    const username = user?.username || user?.TenDangNhap || '';
    return { role, maGV, username };
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtDateVN(iso) {
    if (!iso) return '—';
    const p = String(iso).slice(0, 10).split('-');
    if (p.length !== 3) return iso;
    const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    const thu = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][d.getDay()] || '';
    return `${thu}, ${p[2]}/${p[1]}/${p[0]}`;
  }

  // Tiếng "tít" nhẹ bằng Web Audio API khi quét trúng mã
  function playBeep(success = true) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(success ? 1046 : 320, ctx.currentTime);
      if (success) osc.frequency.setValueAtTime(1318, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.24);
    } catch (_) {}
  }

  // Nạp thư viện html5-qrcode tự động khi mở modal
  function ensureQrLib() {
    return new Promise((resolve, reject) => {
      if (window.Html5Qrcode) return resolve(window.Html5Qrcode);
      const s = document.createElement('script');
      s.src = 'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js';
      s.onload = () => resolve(window.Html5Qrcode);
      s.onerror = () => reject(new Error('Không tải được thư viện camera QR (kiểm tra kết nối mạng).'));
      document.head.appendChild(s);
    });
  }

  // 2. Bơm CSS + Nút nổi Quét QR + Khung Modal kính mờ
  function injectUI() {
    if (document.getElementById('knQrBackdrop')) return;
    const ctx = detectAuthContext();

    const style = document.createElement('style');
    style.textContent = `
      .kn-qr-fab {
        position: fixed;
        right: 24px;
        bottom: 24px;
        z-index: 9990;
        display: inline-flex;
        align-items: center;
        gap: 10px;
        padding: 12px 18px;
        border: 1.5px solid rgba(125, 211, 252, 0.55);
        border-radius: 999px;
        background: linear-gradient(135deg, #0b1c2e 0%, #0369a1 60%, #0ea5e9 100%);
        color: #ffffff;
        font-family: inherit;
        font-size: 14px;
        font-weight: 800;
        cursor: pointer;
        box-shadow: 0 12px 30px rgba(2, 132, 199, 0.38), 0 0 0 0 rgba(14, 165, 233, 0.45);
        animation: knQrPulse 2.6s infinite;
        transition: transform 0.18s ease, box-shadow 0.18s ease;
      }
      .kn-qr-fab:hover {
        transform: translateY(-2px) scale(1.02);
        box-shadow: 0 16px 36px rgba(2, 132, 199, 0.48);
      }
      .kn-qr-fab-ico {
        width: 26px;
        height: 26px;
        border-radius: 50%;
        background: rgba(255,255,255,0.16);
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      @keyframes knQrPulse {
        0%, 100% { box-shadow: 0 12px 30px rgba(2, 132, 199, 0.38), 0 0 0 0 rgba(14, 165, 233, 0.4); }
        60% { box-shadow: 0 12px 30px rgba(2, 132, 199, 0.38), 0 0 0 11px rgba(14, 165, 233, 0); }
      }

      #knQrBackdrop {
        position: fixed;
        inset: 0;
        z-index: 10050;
        background: rgba(9, 18, 33, 0.68);
        backdrop-filter: blur(8px);
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      }
      .kn-qr-modal {
        width: 100%;
        max-width: 640px;
        max-height: 92vh;
        background: #ffffff;
        border-radius: 22px;
        box-shadow: 0 28px 70px rgba(2, 12, 27, 0.45);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        animation: knQrSlide 0.22s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .kn-qr-modal.is-wide { max-width: 720px; }
      @keyframes knQrSlide {
        from { opacity: 0; transform: translateY(14px) scale(0.97); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }

      .kn-qr-head {
        background: linear-gradient(135deg, #0b1c2e 0%, #0f3a60 55%, #0284c7 100%);
        color: #fff;
        padding: 16px 20px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .kn-qr-role-tag {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11px;
        font-weight: 800;
        padding: 3px 9px;
        border-radius: 999px;
        background: rgba(56, 189, 248, 0.22);
        border: 1px solid rgba(125, 211, 252, 0.4);
        color: #e0f2fe;
        margin-bottom: 4px;
      }
      .kn-qr-close {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        border: none;
        background: rgba(255,255,255,0.16);
        color: #fff;
        font-size: 16px;
        font-weight: 800;
        cursor: pointer;
        flex-shrink: 0;
      }
      .kn-qr-close:hover { background: rgba(255,255,255,0.28); }

      .kn-qr-toolbar {
        background: #f8fafc;
        border-bottom: 1px solid #e2e8f0;
        padding: 10px 18px;
        display: grid;
        grid-template-columns: 155px 1fr;
        gap: 10px;
        align-items: center;
      }
      @media (max-width: 520px) {
        .kn-qr-toolbar { grid-template-columns: 1fr; }
      }
      .kn-qr-toolbar label {
        display: block;
        font-size: 11px;
        font-weight: 800;
        color: #64748b;
        margin-bottom: 3px;
        text-transform: uppercase;
        letter-spacing: 0.3px;
      }
      .kn-qr-toolbar input, .kn-qr-toolbar select {
        width: 100%;
        padding: 7px 10px;
        border-radius: 9px;
        border: 1px solid #cbd5e1;
        background: #fff;
        font-size: 13px;
        font-weight: 700;
        color: #0f172a;
        box-sizing: border-box;
      }

      .kn-qr-body {
        padding: 18px 20px;
        overflow-y: auto;
        flex: 1;
      }

      /* Bước 1: Khung camera có tia laser */
      .kn-cam-stage {
        position: relative;
        width: 100%;
        min-height: 250px;
        border-radius: 16px;
        background: radial-gradient(circle at center, #132c47 0%, #091524 100%);
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 1px solid #1e3a5f;
      }
      #knQrVideoHost { width: 100%; }
      #knQrVideoHost video { border-radius: 14px; object-fit: cover; }
      .kn-scan-frame {
        position: absolute;
        width: 200px;
        height: 200px;
        pointer-events: none;
        z-index: 4;
      }
      .kn-scan-corner {
        position: absolute;
        width: 26px;
        height: 26px;
        border: 3.5px solid #38bdf8;
      }
      .kn-scan-corner.tl { top: 0; left: 0; border-right: 0; border-bottom: 0; border-radius: 10px 0 0 0; }
      .kn-scan-corner.tr { top: 0; right: 0; border-left: 0; border-bottom: 0; border-radius: 0 10px 0 0; }
      .kn-scan-corner.bl { bottom: 0; left: 0; border-right: 0; border-top: 0; border-radius: 0 0 0 10px; }
      .kn-scan-corner.br { bottom: 0; right: 0; border-left: 0; border-top: 0; border-radius: 0 0 10px 0; }
      .kn-laser {
        position: absolute;
        left: 8px;
        right: 8px;
        height: 2.5px;
        background: linear-gradient(90deg, transparent, #38bdf8, #7dd3fc, #38bdf8, transparent);
        box-shadow: 0 0 12px #38bdf8;
        animation: knLaserMove 2s ease-in-out infinite;
      }
      @keyframes knLaserMove {
        0%, 100% { top: 12px; opacity: 0.85; }
        50% { top: calc(100% - 14px); opacity: 1; }
      }
      .kn-cam-placeholder {
        text-align: center;
        color: #cbd5e1;
        padding: 36px 20px;
        z-index: 2;
      }

      .kn-cam-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 12px;
      }
      .kn-btn {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #0f172a;
        padding: 9px 14px;
        border-radius: 10px;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: all 0.15s ease;
      }
      .kn-btn:hover { background: #f1f5f9; }
      .kn-btn-primary {
        background: linear-gradient(135deg, #0284c7, #0ea5e9);
        color: #fff;
        border-color: transparent;
      }
      .kn-btn-primary:hover { filter: brightness(1.06); background: linear-gradient(135deg, #0369a1, #0284c7); }
      .kn-btn-success {
        background: linear-gradient(135deg, #059669, #10b981);
        color: #fff;
        border-color: transparent;
      }
      .kn-btn-success:hover { filter: brightness(1.06); }
      .kn-btn:disabled { opacity: 0.55; cursor: not-allowed; }

      .kn-manual-row {
        display: flex;
        gap: 8px;
        margin-top: 12px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        padding: 10px;
        border-radius: 12px;
      }
      .kn-manual-row input {
        flex: 1;
        border: 1px solid #cbd5e1;
        border-radius: 9px;
        padding: 8px 12px;
        font-size: 13.5px;
        font-weight: 600;
      }

      .kn-err-box {
        margin-top: 10px;
        padding: 10px 13px;
        border-radius: 10px;
        background: #fef2f2;
        border: 1px solid #fecaca;
        color: #b91c1c;
        font-size: 13px;
        font-weight: 600;
        display: none;
      }

      /* Bước 2: Thẻ quyết định 2 nhánh */
      .kn-hv-banner {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 14px 16px;
        border-radius: 16px;
        background: linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%);
        border: 1px solid #bae6fd;
      }
      .kn-avatar {
        width: 52px;
        height: 52px;
        border-radius: 16px;
        background: linear-gradient(135deg, #0b1c2e, #0284c7);
        color: #fff;
        font-size: 20px;
        font-weight: 900;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        box-shadow: 0 6px 14px rgba(2, 132, 199, 0.25);
      }
      .kn-health-alert {
        margin-top: 10px;
        padding: 10px 14px;
        border-radius: 12px;
        background: #fef2f2;
        border: 1.5px solid #f87171;
        color: #991b1b;
        font-size: 13px;
        font-weight: 700;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .kn-phieu-tabs {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
        margin-top: 12px;
      }
      .kn-phieu-pill {
        padding: 5px 11px;
        border-radius: 999px;
        border: 1px solid #cbd5e1;
        background: #fff;
        font-size: 12px;
        font-weight: 700;
        color: #475569;
        cursor: pointer;
      }
      .kn-phieu-pill.active {
        background: #0284c7;
        color: #fff;
        border-color: #0284c7;
      }

      /* Làn bơi mini đồng bộ */
      .kn-mini-lane {
        margin-top: 12px;
        padding: 11px 14px;
        border-radius: 14px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
      }
      .kn-lane-track {
        position: relative;
        height: 10px;
        border-radius: 999px;
        background: #dbeafe;
        margin: 10px 0 6px;
      }
      .kn-lane-bar {
        height: 100%;
        border-radius: 999px;
        background: linear-gradient(90deg, #38bdf8, #0284c7);
        transition: width 0.5s ease;
      }
      .kn-lane-bar.done { background: linear-gradient(90deg, #34d399, #16a34a); }
      .kn-lane-ico {
        position: absolute;
        top: 50%;
        transform: translate(-50%, -50%);
        width: 22px;
        height: 22px;
        border-radius: 50%;
        background: #fff;
        border: 2px solid #0284c7;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 12px;
      }

      .kn-question-title {
        text-align: center;
        font-size: 14px;
        font-weight: 800;
        color: #334155;
        margin: 16px 0 11px;
      }
      .kn-choice-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
      }
      @media (max-width: 540px) {
        .kn-choice-grid { grid-template-columns: 1fr; }
      }
      .kn-choice-card {
        border-radius: 16px;
        padding: 18px 16px;
        text-align: left;
        cursor: pointer;
        border: 2px solid transparent;
        transition: transform 0.16s ease, box-shadow 0.16s ease;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 10px;
        min-height: 145px;
      }
      .kn-choice-card:hover:not(:disabled) {
        transform: translateY(-3px);
        box-shadow: 0 14px 28px rgba(15, 23, 42, 0.14);
      }
      .kn-choice-card.checkin {
        background: linear-gradient(145deg, #ecfdf5 0%, #d1fae5 100%);
        border-color: #34d399;
        color: #065f46;
      }
      .kn-choice-card.checkin.locked {
        background: #f1f5f9;
        border-color: #cbd5e1;
        color: #64748b;
        cursor: not-allowed;
      }
      .kn-choice-card.profile {
        background: linear-gradient(145deg, #0b1c2e 0%, #0f3a60 55%, #0284c7 100%);
        border-color: #38bdf8;
        color: #ffffff;
      }
      .kn-choice-icon {
        width: 42px;
        height: 42px;
        border-radius: 12px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 21px;
        background: rgba(255,255,255,0.75);
      }
      .kn-choice-card.profile .kn-choice-icon { background: rgba(255,255,255,0.16); }

      /* Bước 3: Hồ sơ 360° */
      .kn-360-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
        margin-top: 12px;
      }
      @media (max-width: 520px) {
        .kn-360-grid { grid-template-columns: 1fr; }
      }
      .kn-info-box {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        padding: 10px 12px;
      }
      .kn-info-box .k { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; }
      .kn-info-box .v { font-size: 13.5px; font-weight: 800; color: #0f172a; margin-top: 2px; }

      .kn-passport-15 {
        display: grid;
        grid-template-columns: repeat(15, minmax(0, 1fr));
        gap: 4px;
        margin-top: 8px;
      }
      @media (max-width: 540px) {
        .kn-passport-15 { grid-template-columns: repeat(8, minmax(0, 1fr)); }
      }
      .kn-p-dot {
        height: 22px;
        border-radius: 6px;
        font-size: 10px;
        font-weight: 800;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .kn-p-dot.reg { background: #0284c7; color: #fff; }
      .kn-p-dot.bu { background: #f59e0b; color: #fff; }
      .kn-p-dot.next { background: #fff; color: #0284c7; border: 1.5px dashed #38bdf8; }
      .kn-p-dot.rem { background: #fff; color: #94a3b8; border: 1px solid #cbd5e1; }

      .kn-qr-foot {
        padding: 13px 20px;
        background: #f8fafc;
        border-top: 1px solid #e2e8f0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }

      /* Bước 4: Thành công */
      .kn-success-wrap {
        text-align: center;
        padding: 20px 10px;
      }
      .kn-tick-circle {
        width: 74px;
        height: 74px;
        border-radius: 50%;
        margin: 0 auto 14px;
        background: linear-gradient(135deg, #059669, #10b981);
        color: #fff;
        font-size: 36px;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 12px 26px rgba(16, 185, 129, 0.35);
        animation: knPopTick 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      @keyframes knPopTick {
        from { transform: scale(0.4); opacity: 0; }
        to { transform: scale(1); opacity: 1; }
      }
    `;
    document.head.appendChild(style);

    // Nút nổi Quét QR
    const fab = document.createElement('button');
    fab.type = 'button';
    fab.id = 'knQrFloatingBtn';
    fab.className = 'kn-qr-fab';
    fab.innerHTML = `
      <span class="kn-qr-fab-ico">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <rect x="3" y="3" width="7" height="7" rx="1"></rect>
          <rect x="14" y="3" width="7" height="7" rx="1"></rect>
          <rect x="3" y="14" width="7" height="7" rx="1"></rect>
          <path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2"></path>
        </svg>
      </span>
      <span>Quét QR</span>
    `;
    fab.onclick = () => window.openKinhNguQrScanner();
    document.body.appendChild(fab);

    // Modal chính
    const backdrop = document.createElement('div');
    backdrop.id = 'knQrBackdrop';
    backdrop.onclick = (e) => { if (e.target === backdrop) closeModal(); };
    backdrop.innerHTML = `
      <div class="kn-qr-modal" id="knQrDialog">
        <div class="kn-qr-head">
          <div>
            <div class="kn-qr-role-tag">
              ${ctx.role === 'GiaoVien' ? '🏊 CỔNG HUẤN LUYỆN VIÊN' : '🏢 CỔNG QUẢN LÝ LỄ TÂN'} • KÌNH NGƯ HUẾ
            </div>
            <div style="font-size:17px;font-weight:900;">Trạm Quét Mã QR Thông Minh</div>
          </div>
          <button type="button" class="kn-qr-close" id="knQrCloseBtn">✕</button>
        </div>

        <div class="kn-qr-toolbar">
          <div>
            <label>Ngày điểm danh</label>
            <input type="date" id="knQrNgay" value="${todayISO()}" />
          </div>
          <div>
            <label>Ca học thực tế (tự gợi ý theo giờ)</label>
            <select id="knQrCa"><option value="">Đang tải danh sách ca...</option></select>
          </div>
        </div>

        <div class="kn-qr-body" id="knQrBody"></div>
        <div class="kn-qr-foot" id="knQrFoot" style="display:none;"></div>
      </div>
      <input type="file" id="knQrFileInput" accept="image/*" style="display:none;" />
    `;
    document.body.appendChild(backdrop);

    document.getElementById('knQrCloseBtn').onclick = closeModal;
    document.getElementById('knQrNgay').onchange = () => {
      if (currentData?.hocVien?.maHV) {
        traCuuMaQR(currentData.hocVien.maHV, false);
      }
    };
    document.getElementById('knQrFileInput').onchange = handleQrFileUpload;
  }

  async function loadCaHocDropdown() {
    const sel = document.getElementById('knQrCa');
    if (!sel || sel.dataset.loaded === '1') return;
    try {
      const res = await fetch(`${API_ROOT}/cahoc`).catch(() => null);
      if (res && res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length) {
          fillCaDropdown(list.map(c => ({
            maCa: c.MaCa || c.maCa,
            nhan: `${c.TenCa || c.MaCa}${c.GioBatDau ? ` (${String(c.GioBatDau).slice(0,5)}–${String(c.GioKetThuc || '').slice(0,5)})` : ''}`,
            gioBatDau: String(c.GioBatDau || '').slice(0, 5)
          })));
          return;
        }
      }
    } catch (_) {}
    // Dự phòng 9 ca chuẩn Kình Ngư
    fillCaDropdown([
      { maCa: 'CA01', nhan: 'Suất 1 • Sáng (05:30–06:30)', gioBatDau: '05:30' },
      { maCa: 'CA02', nhan: 'Suất 2 • Sáng (06:30–07:30)', gioBatDau: '06:30' },
      { maCa: 'CA03', nhan: 'Suất 3 • Sáng (07:30–08:30)', gioBatDau: '07:30' },
      { maCa: 'CA04', nhan: 'Suất 4 • Sáng (08:30–09:30)', gioBatDau: '08:30' },
      { maCa: 'CA05', nhan: 'Suất 5 • Chiều (15:30–16:30)', gioBatDau: '15:30' },
      { maCa: 'CA06', nhan: 'Suất 6 • Chiều (16:30–17:30)', gioBatDau: '16:30' },
      { maCa: 'CA07', nhan: 'Suất 7 • Chiều (17:30–18:30)', gioBatDau: '17:30' },
      { maCa: 'CA08', nhan: 'Suất 8 • Tối (18:30–19:30)', gioBatDau: '18:30' },
      { maCa: 'CA09', nhan: 'Suất 9 • Tối (19:30–20:30)', gioBatDau: '19:30' }
    ]);
  }

  function fillCaDropdown(dsCa, caGoiY = '') {
    const sel = document.getElementById('knQrCa');
    if (!sel || !dsCa.length) return;
    const prevVal = sel.value;
    sel.innerHTML = dsCa.map(c => `<option value="${esc(c.maCa)}">${esc(c.nhan)}</option>`).join('');
    sel.dataset.loaded = '1';

    if (caGoiY && dsCa.some(c => c.maCa === caGoiY)) {
      sel.value = caGoiY;
    } else if (prevVal && dsCa.some(c => c.maCa === prevVal)) {
      sel.value = prevVal;
    } else {
      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      let pick = dsCa[0].maCa;
      let best = Infinity;
      dsCa.forEach(c => {
        if (!c.gioBatDau) return;
        const [h, m] = c.gioBatDau.split(':').map(Number);
        const diff = Math.abs((h * 60 + m) - nowMin);
        if (diff < best) { best = diff; pick = c.maCa; }
      });
      sel.value = pick;
    }
  }

  // ==================== BƯỚC 1: MÀN HÌNH QUÉT CAMERA ====================
  function renderStepScan() {
    clearTimeout(countdownTimer);
    currentData = null;
    document.getElementById('knQrDialog').classList.remove('is-wide');
    document.getElementById('knQrFoot').style.display = 'none';

    const logHtml = sessionLogs.length ? `
      <div style="margin-top:14px;border-top:1px solid #e2e8f0;padding-top:12px;">
        <div style="font-size:12px;font-weight:800;color:#475569;margin-bottom:6px;">
          ⚡ Vừa check-in trong phiên này (${sessionLogs.length})
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;max-height:110px;overflow-y:auto;">
          ${sessionLogs.slice(0, 5).map(l => `
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:9px;padding:6px 10px;">
              <span><b>${esc(l.tenHV)}</b> • Buổi ${l.soBuoiMoi}/${l.soBuoiChuan}</span>
              <span style="color:#15803d;font-weight:700;">✓ ${l.gio}</span>
            </div>
          `).join('')}
        </div>
      </div>
    ` : '';

    document.getElementById('knQrBody').innerHTML = `
      <div class="kn-cam-stage">
        <div id="knQrVideoHost"></div>
        <div class="kn-scan-frame" id="knScanOverlay" style="display:none;">
          <span class="kn-scan-corner tl"></span>
          <span class="kn-scan-corner tr"></span>
          <span class="kn-scan-corner bl"></span>
          <span class="kn-scan-corner br"></span>
          <div class="kn-laser"></div>
        </div>
        <div class="kn-cam-placeholder" id="knCamPlaceholder">
          <div style="font-size:34px;margin-bottom:8px;">📷</div>
          <div style="font-size:14.5px;font-weight:800;color:#fff;">Đưa mã QR của học viên vào trước Camera</div>
          <div style="font-size:12.5px;opacity:.85;margin-top:4px;">Hoặc chọn ảnh mã QR / nhập nhanh Mã HV bên dưới</div>
        </div>
      </div>

      <div class="kn-cam-actions">
        <button type="button" class="kn-btn kn-btn-primary" id="knBtnToggleCam">📷 Bật Camera quét</button>
        <button type="button" class="kn-btn" id="knBtnUploadQr">🖼️ Quét từ ảnh QR</button>
      </div>

      <div class="kn-manual-row">
        <input type="text" id="knQrManualInput" placeholder="Nhập Mã HV (VD: HV76), Phiếu ĐK (PDK81) hoặc dán chuỗi QR..." />
        <button type="button" class="kn-btn kn-btn-primary" id="knBtnManualGo">Tra cứu →</button>
      </div>

      <div class="kn-err-box" id="knQrErr"></div>
      ${logHtml}
    `;

    document.getElementById('knBtnToggleCam').onclick = () => {
      if (cameraRunning) stopCamera();
      else startCamera();
    };
    document.getElementById('knBtnUploadQr').onclick = () => {
      document.getElementById('knQrFileInput').value = '';
      document.getElementById('knQrFileInput').click();
    };
    const manualInp = document.getElementById('knQrManualInput');
    document.getElementById('knBtnManualGo').onclick = () => traCuuMaQR(manualInp.value);
    manualInp.onkeydown = (e) => { if (e.key === 'Enter') traCuuMaQR(manualInp.value); };

    // Tự động bật camera khi mở
    startCamera();
  }

  function showErr(msg) {
    const el = document.getElementById('knQrErr');
    if (!el) return;
    el.textContent = msg;
    el.style.display = msg ? 'block' : 'none';
  }

  async function startCamera() {
    showErr('');
    const btn = document.getElementById('knBtnToggleCam');
    try {
      await ensureQrLib();
      await stopCamera();

      const host = document.getElementById('knQrVideoHost');
      if (!host) return;
      qrScanner = new window.Html5Qrcode('knQrVideoHost');

      const config = { fps: 10, qrbox: { width: 200, height: 200 }, aspectRatio: 1.4 };
      const onSuccess = (decodedText) => {
        if (isProcessingScan) return;
        isProcessingScan = true;
        playBeep(true);
        stopCamera().finally(() => traCuuMaQR(decodedText));
      };

      try {
        await qrScanner.start({ facingMode: 'environment' }, config, onSuccess, () => {});
      } catch (_) {
        await qrScanner.start({ facingMode: 'user' }, config, onSuccess, () => {});
      }

      cameraRunning = true;
      document.getElementById('knCamPlaceholder')?.style.setProperty('display', 'none');
      document.getElementById('knScanOverlay')?.style.setProperty('display', 'block');
      if (btn) btn.textContent = '⏹ Tắt Camera';
    } catch (err) {
      cameraRunning = false;
      if (btn) btn.textContent = '📷 Thử bật lại Camera';
      showErr('Không mở được webcam trên thiết bị này. Bạn có thể bấm "Quét từ ảnh QR" hoặc gõ trực tiếp Mã HV bên dưới để thao tác ngay!');
    }
  }

  async function stopCamera() {
    if (qrScanner) {
      try {
        if (cameraRunning) await qrScanner.stop();
        await qrScanner.clear();
      } catch (_) {}
      qrScanner = null;
    }
    cameraRunning = false;
    document.getElementById('knScanOverlay')?.style.setProperty('display', 'none');
    const ph = document.getElementById('knCamPlaceholder');
    if (ph) ph.style.display = 'block';
    const btn = document.getElementById('knBtnToggleCam');
    if (btn) btn.textContent = '📷 Bật Camera quét';
  }

  async function handleQrFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    showErr('');
    try {
      await ensureQrLib();
      await stopCamera();
      const tempId = 'knQrTempFileScan';
      let tempDiv = document.getElementById(tempId);
      if (!tempDiv) {
        tempDiv = document.createElement('div');
        tempDiv.id = tempId;
        tempDiv.style.display = 'none';
        document.body.appendChild(tempDiv);
      }
      const reader = new window.Html5Qrcode(tempId);
      const decoded = await reader.scanFile(file, true);
      reader.clear();
      playBeep(true);
      await traCuuMaQR(decoded);
    } catch (_) {
      playBeep(false);
      showErr('Không đọc được mã QR từ ảnh vừa chọn. Hãy chọn ảnh chụp rõ mã QR hơn hoặc nhập Mã HV.');
    }
  }

  // ==================== TRA CỨU API & BƯỚC 2: CHỌN 2 NHÁNH ====================
  async function traCuuMaQR(rawCode, playAudioOnErr = true) {
    const code = String(rawCode || '').trim();
    if (!code) {
      isProcessingScan = false;
      showErr('Vui lòng quét mã QR hoặc nhập Mã học viên (VD: HV76).');
      return;
    }
// Rẽ nhánh quét mã QR nhận quà ưu đãi (GIFT|PQ1002 hoặc PQ1002)
    if (/^GIFT\|/i.test(code) || /^#?PQ\d+$/i.test(code)) {
      const ctxGift = detectAuthContext();
      if (ctxGift.role !== 'QuanLy') {
        isProcessingScan = false;
        if (playAudioOnErr) playBeep(false);
        showErr('Chỉ tài khoản Quản lý mới có quyền quét QR trao quà tặng.');
        return;
      }
      try {
        const resG = await fetch(`${API_ROOT}/qr/qua-tang?code=${encodeURIComponent(code)}`);
        const gift = await resG.json();
        isProcessingScan = false;
        if (!resG.ok) {
          if (playAudioOnErr) playBeep(false);
          showErr(gift.error || 'Không tìm thấy phiếu quà tặng.');
          return;
        }
        playBeep(true);
        hienThiXacNhanTraoQua(gift);
      } catch (_) {
        isProcessingScan = false;
        showErr('Mất kết nối máy chủ khi tra cứu mã QR quà tặng.');
      }
      return;
    }
    const ctx = detectAuthContext();
    const ngay = document.getElementById('knQrNgay')?.value || todayISO();

    try {
      const qs = new URLSearchParams({
        code,
        role: ctx.role,
        maGV: ctx.maGV,
        username: ctx.username,
        ngay
      });
      const res = await fetch(`${API_ROOT}/qr/tra-cuu?${qs.toString()}`);
      const data = await res.json();
      isProcessingScan = false;

      if (!res.ok) {
        if (playAudioOnErr) playBeep(false);
        showErr(data.error || 'Không tìm thấy dữ liệu học viên.');
        return;
      }

      currentData = data;
      selectedPhieuIdx = 0;
      if (data.dsCaHoc?.length) {
        const p0 = data.dsPhieu?.[0];
        const caUuTien = p0?.phieuHocBuHomNay?.maCaBu || data.caGoiY;
        fillCaDropdown(data.dsCaHoc, caUuTien);
      }
      renderStepDecision();
    } catch (err) {
      isProcessingScan = false;
      showErr('Mất kết nối máy chủ khi tra cứu mã QR.');
    }
  }

  function inPhieuQuaTuQR(gift) {
    const escP = (v) => String(v ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const now = new Date();
    const ngayGio = now.toLocaleString('vi-VN', {
      hour: '2-digit', minute: '2-digit',
      day: '2-digit', month: '2-digit', year: 'numeric'
    });
    const tenQL = (typeof window.currentUser !== 'undefined' && window.currentUser?.name)
      ? window.currentUser.name
      : 'Hoàng Phi Hùng';

    const win = window.open('', '_blank', 'width=760,height=640');
    if (!win) {
      alert('Trình duyệt đang chặn cửa sổ in (popup). Vui lòng cho phép popup rồi bấm lại.');
      return;
    }

    win.document.write(`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>Phiếu bàn giao quà #PQ${escP(gift.maPhatQua)}</title>
  <style>
    @page { size: A5 landscape; margin: 10mm; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 18px; }
    .box { border: 1.5px solid #cbd5e1; border-radius: 12px; padding: 18px 22px; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0284c7; padding-bottom: 10px; margin-bottom: 14px; }
    .brand { font-size: 15px; font-weight: 800; color: #0369a1; }
    .sub { font-size: 12px; color: #475569; margin-top: 2px; }
    .title { text-align: center; font-size: 18px; font-weight: 800; margin: 6px 0 4px; text-transform: uppercase; color: #0f172a; }
    .code { text-align: center; font-size: 12.5px; color: #475569; margin-bottom: 14px; }
    .info { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; font-size: 13px; margin-bottom: 14px; background: #f8fafc; padding: 10px 12px; border-radius: 8px; border: 1px solid #e2e8f0; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px; }
    th, td { border: 1px solid #94a3b8; padding: 7px 9px; }
    th { background: #e0f2fe; text-align: center; font-weight: 700; }
    .sign { display: flex; justify-content: space-around; margin-top: 22px; text-align: center; font-size: 13px; }
    .sign i { font-size: 11px; color: #64748b; }
    .no-print { text-align: right; margin-bottom: 10px; }
    .no-print button { padding: 7px 14px; background: #0284c7; color: #fff; border: none; border-radius: 7px; font-weight: 700; cursor: pointer; }
    @media print { .no-print { display: none; } body { padding: 0; } .box { border: none; padding: 0; } }
  </style>
</head>
<body>
  <div class="no-print"><button onclick="window.print()">🖨️ In ngay / Lưu PDF</button></div>
  <div class="box">
    <div class="hdr">
      <div>
        <div class="brand">TRUNG TÂM BƠI LỘI KÌNH NGƯ HUẾ</div>
        <div class="sub">Bể bơi KS Park View Huế • Quầy Lễ tân & Kho dụng cụ</div>
      </div>
      <div style="text-align:right;font-size:12px;color:#334155;">
        <div>Số chứng từ: <b>#PQ${escP(gift.maPhatQua)}</b></div>
        <div>Ngày giờ trao: <b>${ngayGio}</b></div>
      </div>
    </div>

    <div class="title">Phiếu Bàn Giao Quà Tặng Ưu Đãi</div>
    <div class="code">Xác thực bằng mã QR • Trạng thái: <b style="color:#15803d;">Đã bàn giao</b></div>

    <div class="info">
      <div>Học viên: <b>${escP(gift.hoTen)}</b> (${escP(gift.maHV)})</div>
      <div>Phiếu đăng ký: <b>${escP(gift.maPhieuDK)}</b></div>
      <div>Khóa học: <b>${escP(gift.tenKhoaHoc)}</b></div>
      <div>Người bàn giao: <b>${escP(tenQL)}</b></div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:45px;">STT</th>
          <th>Tên quà tặng / Dụng cụ</th>
          <th style="width:90px;">Mã DC</th>
          <th style="width:80px;">Số lượng</th>
          <th style="width:110px;">Giá trị thu</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="text-align:center;">1</td>
          <td><b>${escP(gift.tenDungCu)}</b></td>
          <td style="text-align:center;">${escP(gift.maDungCu)}</td>
          <td style="text-align:center;"><b>${gift.soLuongPhat}</b></td>
          <td style="text-align:right;font-weight:700;color:#15803d;">0 đ (Quà tặng)</td>
        </tr>
      </tbody>
    </table>

    <div style="font-size:12px;color:#475569;margin-bottom:8px;">
      <i>Ghi chú: Học viên / Phụ huynh đã kiểm tra đầy đủ số lượng và chất lượng dụng cụ quà tặng tại quầy.</i>
    </div>

    <div class="sign">
      <div><b>Người nhận quà</b><br/><i>(Học viên / Phụ huynh ký, ghi rõ họ tên)</i></div>
      <div><b>Quản lý bàn giao</b><br/><i>(Ký, ghi rõ họ tên)</i></div>
    </div>
  </div>
</body>
</html>`);
    win.document.close();
    setTimeout(() => { win.focus(); win.print(); }, 250);
  }

  function hienThiXacNhanTraoQua(gift) {
    const escG = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const old = document.getElementById('knQrGiftConfirmOverlay');
    if (old) old.remove();

    const isChoNhan = gift.trangThai === 'ChoNhan';
    const isDaPhat = gift.trangThai === 'DaPhat';
    const duTonKho = Number(gift.soLuongTon) >= Number(gift.soLuongPhat);
    const badgeBg = isChoNhan ? '#fef3c7' : (isDaPhat ? '#dcfce7' : '#fee2e2');
    const badgeColor = isChoNhan ? '#b45309' : (isDaPhat ? '#15803d' : '#b91c1c');
    const badgeText = isChoNhan ? '⏳ Chờ nhận' : (isDaPhat ? '✅ Đã phát' : '❌ Đã hủy');

    const ov = document.createElement('div');
    ov.id = 'knQrGiftConfirmOverlay';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.62);z-index:100001;display:flex;align-items:center;justify-content:center;padding:16px;';
    ov.innerHTML = `
      <div style="background:#fff;border-radius:18px;max-width:460px;width:100%;padding:20px;box-shadow:0 24px 60px rgba(15,23,42,.3);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <strong style="font-size:17px;color:#0f172a;">🎁 Xác nhận trao quà ưu đãi</strong>
          <span id="knQrGiftBadge" style="padding:4px 10px;border-radius:999px;font-size:12px;font-weight:800;background:${badgeBg};color:${badgeColor};">${badgeText}</span>
        </div>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;font-size:13.5px;color:#334155;line-height:1.7;">
          <div>📌 Phiếu quà: <b>#PQ${escG(gift.maPhatQua)}</b> • Phiếu ĐK: <b>${escG(gift.maPhieuDK)}</b></div>
          <div>👤 Học viên: <b>${escG(gift.hoTen)}</b> (${escG(gift.maHV)})</div>
          <div>🏊 Khóa học: <b>${escG(gift.tenKhoaHoc)}</b></div>
          <div>🎁 Món quà: <b style="color:#0284c7;">${escG(gift.tenDungCu)}</b> (${escG(gift.maDungCu)}) — SL: <b>${gift.soLuongPhat}</b></div>
          <div>📦 Tồn kho hiện tại: <b id="knQrGiftTonText" style="color:${duTonKho ? '#15803d' : '#dc2626'};">${gift.soLuongTon}</b>${!duTonKho && isChoNhan ? ' (Không đủ tồn kho!)' : ''}</div>
        </div>
        <div id="knQrGiftMsg" style="margin-top:10px;font-size:13px;font-weight:600;"></div>
        <div id="knQrGiftActions" style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;flex-wrap:wrap;">
          <button type="button" id="knQrGiftCloseBtn" style="padding:9px 14px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc;color:#334155;font-weight:700;cursor:pointer;">Đóng</button>
          <button type="button" id="knQrGiftPrintBtn" style="display:${isDaPhat ? 'inline-block' : 'none'};padding:9px 15px;border-radius:10px;border:none;background:#0284c7;color:#fff;font-weight:700;cursor:pointer;">🖨️ In phiếu quà</button>
          ${isChoNhan ? `<button type="button" id="knQrGiftConfirmBtn" ${duTonKho ? '' : 'disabled'} style="padding:9px 16px;border-radius:10px;border:none;background:${duTonKho ? '#16a34a' : '#94a3b8'};color:#fff;font-weight:700;cursor:${duTonKho ? 'pointer' : 'not-allowed'};">✅ Xác nhận đã trao quà</button>` : ''}
        </div>
      </div>`;
    document.body.appendChild(ov);

    const msgEl = ov.querySelector('#knQrGiftMsg');
    const printBtn = ov.querySelector('#knQrGiftPrintBtn');
    const badgeEl = ov.querySelector('#knQrGiftBadge');
    const tonEl = ov.querySelector('#knQrGiftTonText');

    if (isDaPhat) {
      msgEl.style.color = '#d97706';
      msgEl.textContent = '⚠️ Phiếu quà này đã được trao trước đó, không thể nhận lại.';
    } else if (!isChoNhan) {
      msgEl.style.color = '#dc2626';
      msgEl.textContent = '❌ Phiếu quà này đã bị hủy.';
    }

    ov.querySelector('#knQrGiftCloseBtn').onclick = () => ov.remove();
    printBtn.onclick = () => inPhieuQuaTuQR(gift);

    const confirmBtn = ov.querySelector('#knQrGiftConfirmBtn');
    if (confirmBtn && duTonKho) {
      confirmBtn.onclick = async () => {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Đang xác nhận...';
        try {
          const r = await fetch(`${API_ROOT}/kho/phatqua/${gift.maPhatQua}/trangthai`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ trangThaiMoi: 'DaPhat' })
          });
          const rs = await r.json();
          if (!r.ok) {
            playBeep(false);
            msgEl.style.color = '#dc2626';
            msgEl.textContent = '❌ ' + (rs.error || 'Không thể xác nhận phát quà.');
            confirmBtn.disabled = false;
            confirmBtn.textContent = '✅ Xác nhận đã trao quà';
            return;
          }
          playBeep(true);
          gift.trangThai = 'DaPhat';
          gift.soLuongTon = Math.max(0, Number(gift.soLuongTon) - Number(gift.soLuongPhat));

          // Cập nhật nhãn trạng thái & tồn kho mới ngay trên popup
          badgeEl.textContent = '✅ Đã phát';
          badgeEl.style.background = '#dcfce7';
          badgeEl.style.color = '#15803d';
          tonEl.textContent = `${gift.soLuongTon} (vừa trừ ${gift.soLuongPhat})`;

          msgEl.style.color = '#15803d';
          msgEl.textContent = '✅ ' + (rs.message || 'Đã trao quà và tự động trừ tồn kho!');
          confirmBtn.remove();
          printBtn.style.display = 'inline-block';

          if (typeof window.loadKhoTongHop === 'function') window.loadKhoTongHop();
          if (typeof window.loadKhoData === 'function') window.loadKhoData();
          if (typeof window.loadKhoVaQuaTang === 'function') window.loadKhoVaQuaTang();
        } catch (_) {
          msgEl.style.color = '#dc2626';
          msgEl.textContent = '❌ Lỗi kết nối khi cập nhật trạng thái phiếu quà.';
          confirmBtn.disabled = false;
          confirmBtn.textContent = '✅ Xác nhận đã trao quà';
        }
      };
    }
  }
  function getActivePhieu() {
    return currentData?.dsPhieu?.[selectedPhieuIdx] || null;
  }

  function renderStepDecision() {
    document.getElementById('knQrDialog').classList.remove('is-wide');
    const hv = currentData.hocVien;
    const p = getActivePhieu();
    const initial = (hv.hoTen || hv.maHV || 'H').trim().split(/\s+/).pop().charAt(0).toUpperCase();

    const phieuTabs = currentData.dsPhieu.length > 1 ? `
      <div class="kn-phieu-tabs">
        ${currentData.dsPhieu.map((item, idx) => `
          <button type="button" class="kn-phieu-pill ${idx === selectedPhieuIdx ? 'active' : ''}" data-pidx="${idx}">
            #${esc(item.maPhieuDK)} • ${esc(item.maLop || item.tenKhoaHoc)}
          </button>
        `).join('')}
      </div>
    ` : '';

    let laneHtml = '';
    let checkinTitle = 'Xác nhận điểm danh';
    let checkinSub = 'Ghi nhận buổi học ngay cho ca đang chọn';
    let checkinDisabled = false;
    let checkinBadge = '';

    if (!p) {
      checkinDisabled = true;
      checkinTitle = 'Chưa có khóa học';
      checkinSub = 'Học viên chưa có phiếu đăng ký khóa học nào.';
    } else {
      const pct = Math.min(100, Math.round((p.soBuoiDaHoc / p.soBuoiChuan) * 100));
      const isDone = p.trangThaiKhoaHoc === 'DaTotNghiep';
      const swimPos = Math.max(7, Math.min(93, isDone ? 93 : pct));

      laneHtml = `
        <div class="kn-mini-lane">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;">
            <span style="font-weight:800;color:#0369a1;">🌊 ${esc(p.tenKhoaHoc)} ${p.maLop ? `• Lớp ${esc(p.maLop)}` : ''}</span>
            <span style="font-weight:900;color:#0f172a;">${p.soBuoiDaHoc}/${p.soBuoiChuan} buổi (${pct}%)</span>
          </div>
          <div class="kn-lane-track">
            <div class="kn-lane-bar ${isDone ? 'done' : ''}" style="width:${isDone ? 100 : pct}%"></div>
            <div class="kn-lane-ico" style="left:${swimPos}%">${isDone ? '🎓' : '🏊'}</div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:11.5px;color:#64748b;font-weight:600;">
            <span>HLV: <b>${esc(p.tenGVLop)}</b></span>
            <span>${p.phieuHocBuHomNay ? '🔄 Có lịch học bù hôm nay' : (p.daDiemDanhHomNay ? `✅ Đã điểm danh (${esc(p.caDaDiemDanhHomNay)})` : 'Chưa điểm danh hôm nay')}</span>
          </div>
        </div>
      `;

      if (p.daDiemDanhHomNay) {
        checkinDisabled = true;
        checkinTitle = 'Đã điểm danh hôm nay';
        checkinSub = `Đã ghi nhận lúc ${p.caDaDiemDanhHomNay}. Mỗi ngày chỉ điểm danh 1 buổi.`;
      } else if (!p.coQuyenDiemDanh) {
        checkinDisabled = true;
        checkinTitle = 'Không thể điểm danh';
        checkinSub = p.lyDoChan;
      } else if (p.phieuHocBuHomNay) {
        checkinBadge = '🔄 HỌC BÙ HÔM NAY';
        checkinTitle = `Điểm danh Học bù (Buổi ${p.soBuoiDaHoc + 1}/${p.soBuoiChuan})`;
        checkinSub = `Khớp phiếu bù #${p.phieuHocBuHomNay.maPhieuBu} • Tự cập nhật trạng thái phiếu bù.`;
      } else if (p.trangThaiKhoaHoc === 'HocBoSung') {
        checkinBadge = '✨ PHỤ ĐẠO MIỄN PHÍ 16+';
        checkinTitle = `Điểm danh Bổ sung (Buổi ${p.soBuoiDaHoc + 1})`;
        checkinSub = 'Ghi nhận buổi học bổ sung miễn phí theo cam kết đầu ra.';
      } else {
        checkinBadge = '🏊 CHÍNH KHÓA';
        checkinTitle = `Điểm danh Buổi ${p.soBuoiDaHoc + 1}/${p.soBuoiChuan}`;
        checkinSub = 'Xác nhận xuống hồ ngay cho ca đang chọn ở thanh trên.';
      }
    }

    document.getElementById('knQrBody').innerHTML = `
      <div class="kn-hv-banner">
        <div class="kn-avatar">${esc(initial)}</div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:17px;font-weight:900;color:#0f172a;">${esc(hv.hoTen)}</div>
          <div style="font-size:12.5px;color:#475569;font-weight:600;margin-top:2px;">
            Mã HV: <b style="color:#0284c7;">${esc(hv.maHV)}</b>
            ${hv.namSinh ? ` • Năm sinh: <b>${esc(hv.namSinh)}</b>` : ''}
            ${hv.sdt ? ` • SĐT: <b>${esc(hv.sdt)}</b>` : ''}
          </div>
        </div>
      </div>

      ${hv.coCanhBaoSucKhoe ? `
        <div class="kn-health-alert">
          <span style="font-size:18px;">⚠️</span>
          <span>Lưu ý sức khỏe: <u>${esc(hv.sucKhoe)}</u></span>
        </div>
      ` : ''}

      ${phieuTabs}
      ${laneHtml}

      <div class="kn-question-title">Bạn muốn thực hiện thao tác nào cho học viên này?</div>

      ${!checkinDisabled ? `
        <div style="margin-bottom:10px;">
          <input type="text" id="knQrSkillNote" maxlength="500"
            placeholder="📝 Ghi chú kỹ năng buổi học (tùy chọn, VD: đạp chân ếch ổn, cần luyện thở)..."
            style="width:100%;box-sizing:border-box;padding:9px 12px;border:1.5px solid #cbd5e1;border-radius:10px;font-size:12.5px;outline:none;" />
        </div>
      ` : ''}

      <div class="kn-choice-grid">
        <button type="button" class="kn-choice-card checkin ${checkinDisabled ? 'locked' : ''}" id="knChoiceCheckin" ${checkinDisabled ? 'disabled' : ''}>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <div class="kn-choice-icon">${checkinDisabled ? '🔒' : '✅'}</div>
            ${checkinBadge ? `<span style="font-size:10.5px;font-weight:900;background:rgba(6,95,70,0.12);padding:3px 8px;border-radius:999px;">${checkinBadge}</span>` : ''}
          </div>
          <div>
            <div style="font-size:15px;font-weight:900;line-height:1.3;">${esc(checkinTitle)}</div>
            <div style="font-size:12px;margin-top:5px;line-height:1.45;opacity:.9;">${esc(checkinSub)}</div>
          </div>
        </button>

        <button type="button" class="kn-choice-card profile" id="knChoiceProfile">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div class="kn-choice-icon">🪪</div>
            <span style="font-size:10.5px;font-weight:800;background:rgba(255,255,255,0.18);padding:3px 8px;border-radius:999px;">HỒ SƠ 360°</span>
          </div>
          <div>
            <div style="font-size:15px;font-weight:900;line-height:1.3;">Xem hồ sơ học viên</div>
            <div style="font-size:12px;margin-top:5px;line-height:1.45;opacity:.88;">
              Xem hộ chiếu 15 buổi, lịch sử điểm danh, sức khỏe, quà tặng — vẫn có nút điểm danh ngay bên trong.
            </div>
          </div>
        </button>
      </div>
      ${(currentData.role === 'GiaoVien' && p && p.trangThaiKhoaHoc !== 'DaTotNghiep' && (p.coQuyenDiemDanh || p.daDiemDanhHomNay)) ? `
        <button type="button" id="knQrSuggestMakeup"
          style="width:100%;margin-top:11px;padding:10px 14px;border-radius:12px;border:1.5px dashed #fbbf24;background:#fffbeb;color:#92400e;font-size:12.5px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:space-between;">
          <span>🔄 Học viên báo bận buổi tới? Đề xuất lịch học bù cho Quản lý</span>
          <span>Mở Radar Ca Xanh →</span>
        </button>
      ` : ''}
      <div class="kn-err-box" id="knQrErr"></div>
    `;

    const foot = document.getElementById('knQrFoot');
    foot.style.display = 'flex';
    foot.innerHTML = `
      <button type="button" class="kn-btn" id="knBackToScan">← Quét học viên khác</button>
      <span style="font-size:12px;color:#64748b;font-weight:600;">Ngày ${fmtDateVN(currentData.ngay)}</span>
    `;

    document.querySelectorAll('.kn-phieu-pill').forEach(btn => {
      btn.onclick = () => {
        selectedPhieuIdx = Number(btn.dataset.pidx);
        renderStepDecision();
      };
    });
    document.getElementById('knBackToScan').onclick = renderStepScan;
    document.getElementById('knChoiceProfile').onclick = renderStepProfile360;
    document.getElementById('knQrSuggestMakeup')?.addEventListener('click', () => {
      closeModal();
      if (typeof window.openSmartMakeupModal === 'function') {
        window.openSmartMakeupModal({ maPhieuDK: p.maPhieuDK, hoTen: hv.hoTen, maHV: hv.maHV });
      }
    });
    const btnCheckin = document.getElementById('knChoiceCheckin');
    if (btnCheckin && !checkinDisabled) {
      btnCheckin.onclick = () => thucHienDiemDanhQR(btnCheckin);
    }
  }

  // ==================== BƯỚC 3: HỒ SƠ HỌC VIÊN 360° ====================
  function renderStepProfile360() {
    document.getElementById('knQrDialog').classList.add('is-wide');
    const hv = currentData.hocVien;
    const p = getActivePhieu();

    const statusBadgeMap = {
      DangHoc: '<span style="background:#e0f2fe;color:#0369a1;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:800;">Đang học</span>',
      ChoDanhGia: '<span style="background:#fef3c7;color:#b45309;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:800;">Chờ đánh giá (15+)</span>',
      HocBoSung: '<span style="background:#f3e8ff;color:#7e22ce;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:800;">Học bổ sung 16+</span>',
      DaTotNghiep: '<span style="background:#dcfce7;color:#15803d;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:800;">🎓 Đã tốt nghiệp</span>'
    };

    let courseSection = '<div style="padding:18px;text-align:center;color:#64748b;background:#f8fafc;border-radius:12px;margin-top:12px;">Học viên chưa đăng ký khóa học nào.</div>';
    let canCheckin = false;
    let footerActionLabel = '';

    if (p) {
      const chuan = p.soBuoiChuan || 15;
      const daHoc = p.soBuoiDaHoc || 0;
      const pct = Math.min(100, Math.round((daHoc / chuan) * 100));
      const isDone = p.trangThaiKhoaHoc === 'DaTotNghiep';
      const soBuoiTruocDo = p.soBuoiTruocDo || 0;

      const dots15 = Array.from({ length: chuan }, (_, i) => {
        const idx = i + 1;
        if (idx <= daHoc) {
          const log = idx > soBuoiTruocDo ? p.lichSu[idx - 1 - soBuoiTruocDo] : null;
          const cls = (log && log.loai === 'HocBu') ? 'bu' : 'reg';
          return `<span class="kn-p-dot ${cls}" title="Buổi ${idx}${log ? ' • ' + fmtDateVN(log.ngay) : ''}">${idx}</span>`;
        }
        if (!isDone && idx === daHoc + 1) return `<span class="kn-p-dot next" title="Buổi tiếp theo">${idx}</span>`;
        return `<span class="kn-p-dot rem">${idx}</span>`;
      }).join('');

      const recent5 = [...(p.lichSu || [])].reverse().slice(0, 5);
      const historyHtml = recent5.length ? recent5.map(item => `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;padding:8px 10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:12.5px;">
          <div style="flex:1;min-width:0;">
            <b>Buổi ${item.buoiThu}</b> • ${fmtDateVN(item.ngay)}
            <div style="font-size:11.5px;color:#64748b;">⏰ ${esc(item.tenCa)} ${item.khungGio ? `(${esc(item.khungGio)})` : ''} • 👨‍🏫 ${esc(item.tenGV)}</div>
            ${item.ghiChuKyNang ? `<div style="margin-top:4px;font-size:12px;color:#0f172a;background:#f0f9ff;padding:4px 8px;border-radius:6px;border-left:3px solid #0284c7;">📝 ${esc(item.ghiChuKyNang)}</div>` : ''}
          </div>
          <span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;white-space:nowrap;background:${item.loai === 'HocBu' ? '#fef3c7;color:#b45309' : ((item.loai === 'HocBoSung' || item.loaiBuoi === 'BoSung') ? '#f3e8ff;color:#7e22ce' : '#e0f2fe;color:#0369a1')};">
            ${item.loai === 'HocBu' ? 'Học bù' : ((item.loai === 'HocBoSung' || item.loaiBuoi === 'BoSung') ? 'Bổ sung 16+' : 'Chính khóa')}
          </span>
        </div>
      `).join('') : '<div style="font-size:12.5px;color:#64748b;padding:8px 0;">Chưa có lịch sử điểm danh chi tiết.</div>';

      const quaHtml = currentData.quaTang?.length ? `
        <div class="kn-info-box" style="margin-top:10px;">
          <div class="k">🎁 Quà tặng ưu đãi</div>
          <div style="margin-top:5px;display:flex;gap:6px;flex-wrap:wrap;">
            ${currentData.quaTang.map(q => `<span style="font-size:12px;font-weight:700;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;padding:3px 9px;border-radius:999px;">${esc(q.tenQua)} (${esc(q.trangThai)})</span>`).join('')}
          </div>
        </div>
      ` : '';

      courseSection = `
        <div class="kn-360-grid">
          <div class="kn-info-box">
            <div class="k">Khóa học & Phiếu ĐK</div>
            <div class="v">${esc(p.tenKhoaHoc)}</div>
            <div style="font-size:12px;color:#64748b;margin-top:2px;">Phiếu #${esc(p.maPhieuDK)} • ${esc(p.loaiLop || 'Chuẩn')}</div>
          </div>
          <div class="kn-info-box">
            <div class="k">Lớp & Huấn luyện viên</div>
            <div class="v">${esc(p.maLop || 'Chưa xếp lớp')} • ${esc(p.tenGVLop)}</div>
            <div style="font-size:12px;color:#64748b;margin-top:2px;">
              ${statusBadgeMap[p.trangThaiKhoaHoc] || esc(p.trangThaiKhoaHoc)}
              ${p.hocPhiThucThu ? ` • ${Number(p.hocPhiThucThu).toLocaleString('vi-VN')} đ` : ''}
            </div>
          </div>
        </div>

        <div class="kn-mini-lane" style="margin-top:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;">
            <span style="font-weight:800;color:#0369a1;">🏊 Hộ chiếu xuống hồ (${daHoc}/${chuan} buổi)</span>
            <span style="font-weight:800;color:#0f172a;">${isDone ? '100% Hoàn thành' : `${pct}% • Còn ${Math.max(0, chuan - daHoc)} buổi`}</span>
          </div>
          <div class="kn-lane-track">
            <div class="kn-lane-bar ${isDone ? 'done' : ''}" style="width:${isDone ? 100 : pct}%"></div>
            <div class="kn-lane-ico" style="left:${Math.max(6, Math.min(94, isDone ? 94 : pct))}%">${isDone ? '🎓' : '🏊'}</div>
          </div>
          <div class="kn-passport-15">${dots15}</div>
        </div>

        ${p.nhanXetHLV ? `
          <div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:#f0f9ff;border-left:4px solid #0284c7;font-size:12.5px;color:#1e293b;">
            <b>💬 Nhận xét của HLV:</b> ${esc(p.nhanXetHLV)}
          </div>
        ` : ''}

        ${quaHtml}

        <div style="margin-top:12px;">
          <div style="font-size:12px;font-weight:800;color:#475569;margin-bottom:6px;text-transform:uppercase;">
            📋 5 lượt điểm danh gần nhất
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;">${historyHtml}</div>
        </div>
      `;

      canCheckin = p.coQuyenDiemDanh && !p.daDiemDanhHomNay;
      if (p.daDiemDanhHomNay) {
        footerActionLabel = `✓ Đã điểm danh hôm nay (${p.caDaDiemDanhHomNay})`;
      } else if (!p.coQuyenDiemDanh) {
        footerActionLabel = p.trangThaiKhoaHoc === 'DaTotNghiep' ? '🎓 Đã tốt nghiệp' : '🔒 Không đủ điều kiện điểm danh';
      } else if (p.phieuHocBuHomNay) {
        footerActionLabel = `✅ Điểm danh Học bù ngay (Buổi ${daHoc + 1})`;
      } else {
        footerActionLabel = `✅ Điểm danh ca học này ngay (Buổi ${daHoc + 1}/${chuan})`;
      }
    }

    document.getElementById('knQrBody').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding-bottom:10px;border-bottom:1px solid #e2e8f0;">
        <div>
          <div style="font-size:18px;font-weight:900;color:#0f172a;">${esc(hv.hoTen)} <span style="font-size:13px;color:#0284c7;">(${esc(hv.maHV)})</span></div>
          <div style="font-size:12.5px;color:#475569;margin-top:2px;">
            🎂 Năm sinh: <b>${esc(hv.namSinh || '—')}</b> •
            📞 SĐT: ${hv.sdt ? `<a href="tel:${esc(hv.sdt)}" style="color:#0284c7;font-weight:800;text-decoration:none;">${esc(hv.sdt)}</a>` : '<b>—</b>'} •
            🩺 Sức khỏe: <b style="color:${hv.coCanhBaoSucKhoe ? '#dc2626' : '#15803d'};">${esc(hv.sucKhoe)}</b>
          </div>
        </div>
        <button type="button" class="kn-btn" id="knBackDecision">← Đổi lựa chọn</button>
      </div>

      ${courseSection}
      ${canCheckin ? `
        <div style="margin-top:12px;">
          <input type="text" id="knQrSkillNote" maxlength="500"
            placeholder="📝 Ghi chú kỹ năng buổi học (tùy chọn)..."
            style="width:100%;box-sizing:border-box;padding:9px 12px;border:1.5px solid #cbd5e1;border-radius:10px;font-size:12.5px;outline:none;" />
        </div>
      ` : ''}
      <div class="kn-err-box" id="knQrErr"></div>
    `;

    const foot = document.getElementById('knQrFoot');
    foot.style.display = 'flex';
    foot.innerHTML = `
      <button type="button" class="kn-btn" id="kn360ScanNext">📷 Quét người khác</button>
      ${p ? `
        <button type="button" class="kn-btn ${canCheckin ? 'kn-btn-success' : ''}" id="kn360CheckinBtn" ${canCheckin ? '' : 'disabled'}>
          ${esc(footerActionLabel)}
        </button>
      ` : ''}
    `;

    document.getElementById('knBackDecision').onclick = renderStepDecision;
    document.getElementById('kn360ScanNext').onclick = renderStepScan;
    const btn = document.getElementById('kn360CheckinBtn');
    if (btn && canCheckin) {
      btn.onclick = () => thucHienDiemDanhQR(btn);
    }
  }

  // ==================== GỌI API ĐIỂM DANH & BƯỚC 4: THÀNH CÔNG ====================
  async function thucHienDiemDanhQR(triggerBtn) {
    const p = getActivePhieu();
    if (!p) return;
    const maCa = document.getElementById('knQrCa')?.value || '';
    const ngay = document.getElementById('knQrNgay')?.value || todayISO();
    if (!maCa) {
      showErr('Vui lòng chọn Ca học thực tế ở thanh trên trước khi điểm danh.');
      return;
    }

    const oldText = triggerBtn?.innerHTML;
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.innerHTML = '⏳ Đang ghi nhận...';
    }
    showErr('');

    const ghiChuKyNang = (document.getElementById('knQrSkillNote')?.value || '').trim().slice(0, 500) || null;
    const ctx = detectAuthContext();
    try {
      const res = await fetch(`${API_ROOT}/qr/diem-danh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: ctx.role,
          maGV: ctx.maGV,
          username: ctx.username,
          maPhieuDK: p.maPhieuDK,
          ngayDiemDanh: ngay,
          maCaThucTe: maCa,
          maPhieuBu: p.phieuHocBuHomNay?.maPhieuBu || null,
          loai: p.loaiGoiY,
          ghiChuKyNang
        })
      });
      const result = await res.json();
      if (!res.ok) {
        playBeep(false);
        showErr(result.error || 'Điểm danh thất bại.');
        if (triggerBtn) {
          triggerBtn.disabled = false;
          triggerBtn.innerHTML = oldText;
        }
        return;
      }

      playBeep(true);
      const nowStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      sessionLogs.unshift({
        tenHV: result.tenHV,
        soBuoiMoi: result.soBuoiMoi,
        soBuoiChuan: result.soBuoiChuan,
        gio: nowStr
      });

      // Tự động làm mới dữ liệu bảng nền của Quản lý hoặc Giáo viên
      try {
        if (typeof window.taiToanBoDuLieu === 'function') window.taiToanBoDuLieu();
        if (typeof window.taiLichDay === 'function') window.taiLichDay();
        if (typeof window.loadDashboard === 'function') window.loadDashboard();
      } catch (_) {}

      renderStepSuccess(result);
    } catch (_) {
      showErr('Lỗi kết nối máy chủ khi gửi điểm danh.');
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.innerHTML = oldText;
      }
    }
  }

  function renderStepSuccess(result) {
    document.getElementById('knQrDialog').classList.remove('is-wide');
    let sec = 3;
    document.getElementById('knQrBody').innerHTML = `
      <div class="kn-success-wrap">
        <div class="kn-tick-circle">✓</div>
        <div style="font-size:20px;font-weight:900;color:#065f46;">Điểm danh thành công!</div>
        <div style="font-size:14.5px;color:#334155;margin-top:6px;">
          Học viên <b>${esc(result.tenHV)}</b> • Phiếu <b>#${esc(result.maPhieuDK)}</b>
        </div>
        <div style="display:inline-flex;align-items:center;gap:10px;margin-top:14px;padding:10px 18px;border-radius:14px;background:#ecfdf5;border:1px solid #a7f3d0;font-size:15px;font-weight:900;color:#047857;">
          <span>Buổi ${result.soBuoiCu}</span>
          <span>→</span>
          <span style="font-size:18px;">Buổi ${result.soBuoiMoi} / ${result.soBuoiChuan}</span>
        </div>
        ${result.trangThaiMoi === 'ChoDanhGia' ? `
          <div style="margin-top:12px;padding:9px 14px;border-radius:10px;background:#fef3c7;color:#92400e;font-size:13px;font-weight:700;">
            🏁 Học viên vừa chạm mốc ${result.soBuoiChuan} buổi — Hệ thống đã tự chuyển sang <b>Chờ đánh giá cuối khóa</b>!
          </div>
        ` : ''}
        <div style="font-size:12.5px;color:#64748b;margin-top:14px;">
          Tự động mở lại Camera sau <b id="knCountSec">${sec}</b> giây...
        </div>
      </div>
    `;

    const foot = document.getElementById('knQrFoot');
    foot.style.display = 'flex';
    foot.innerHTML = `
      <button type="button" class="kn-btn" id="knStayDone">Đóng cửa sổ</button>
      <button type="button" class="kn-btn kn-btn-primary" id="knNextNow">📷 Quét học viên tiếp theo ngay</button>
    `;

    document.getElementById('knStayDone').onclick = closeModal;
    document.getElementById('knNextNow').onclick = renderStepScan;

    clearInterval(countdownTimer);
    countdownTimer = setInterval(() => {
      sec -= 1;
      const el = document.getElementById('knCountSec');
      if (el) el.textContent = sec;
      if (sec <= 0) {
        clearInterval(countdownTimer);
        renderStepScan();
      }
    }, 1000);
  }

  function closeModal() {
    clearInterval(countdownTimer);
    stopCamera();
    const bd = document.getElementById('knQrBackdrop');
    if (bd) bd.style.display = 'none';
  }

  window.openKinhNguQrScanner = async function () {
    injectUI();
    document.getElementById('knQrBackdrop').style.display = 'flex';
    await loadCaHocDropdown();
    renderStepScan();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectUI);
  } else {
    injectUI();
  }
})();
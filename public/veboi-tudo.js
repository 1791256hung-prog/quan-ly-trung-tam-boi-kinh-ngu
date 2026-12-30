// public/veboi-tudo.js — Quầy Vé bơi tự do, Sơ đồ 80 Tủ đồ, Vòng tay QR, Ví & Phân quyền Lễ tân (RBAC)
(function () {
  const state = {
    tuDo: [],
    ketCa: {},
    goiVe: [],
    activeSubTab: 'quay-tudo',
    mode: 'IDLE', // IDLE | CHECKIN | CHECKOUT | VANGLAI
    selectedTu: null,
    selectedTus: [],
    currentHV: null,
    currentTheList: [],
    currentGD: [],
    currentPhien: null,
    canhBaoDangBoi: null,
    banTheHV: null,
    nhatKy: [],
    logFilter: 'ALL',
    logKeyword: '',
    banTheGD: []
  };

  function esc(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmt(n) {
    return Number(n || 0).toLocaleString('vi-VN') + ' đ';
  }
  function fmtTime(d) {
    if (!d) return '--:--';
    const dt = new Date(d);
    return dt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  }

  function getLoggedUser() {
    if (typeof window.currentUser !== 'undefined' && window.currentUser) return window.currentUser;
    const keys = ['currentUser', 'user', 'quanlyUser', 'kinhngu_user', 'userInfo'];
    for (const k of keys) {
      for (const st of [localStorage, sessionStorage]) {
        try {
          const raw = st.getItem(k);
          if (raw && raw[0] === '{') {
            const u = JSON.parse(raw);
            if (u && (u.role || u.VaiTro || u.username)) return u;
          }
        } catch {}
      }
    }
    return { role: 'QuanLy', name: 'Quản lý', maQL: 'QL01' };
  }

  function getMaQL() {
    const u = getLoggedUser();
    return u.maQL || u.MaQL || (u.role === 'LeTan' ? 'LT01' : 'QL01');
  }

  function toast(msg, isErr = false) {
    let el = document.getElementById('knVbToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'knVbToast';
      el.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:99999;padding:12px 18px;border-radius:12px;color:#fff;font-weight:700;font-size:13.5px;box-shadow:0 10px 30px rgba(0,0,0,0.22);max-width:420px;transition:opacity 0.25s;';
      document.body.appendChild(el);
    }
    el.style.background = isErr ? '#dc2626' : '#0f766e';
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; }, 4200);
  }

  // =========================================================================
  // CSS RIÊNG CHO MODULE QUẦY DỊCH VỤ (KHÔNG ẢNH HƯỞNG STYLE CŨ)
  // =========================================================================
  function injectStyles() {
    if (document.getElementById('knVbStyles')) return;
    const st = document.createElement('style');
    st.id = 'knVbStyles';
    st.textContent = `
      .kn-vb-hidden { display: none !important; }
      #knVeBoiRoot { padding: 18px 22px 40px; font-family: 'Segoe UI', system-ui, sans-serif; color: #0f172a; }
      .vb-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px; box-shadow: 0 2px 8px rgba(15,23,42,0.04); }
      .vb-grid-2 { display: grid; grid-template-columns: 1.45fr 1fr; gap: 18px; align-items: start; }
      @media (max-width: 1120px) { .vb-grid-2 { grid-template-columns: 1fr; } }
      .vb-scan-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 14px; }
      .vb-input { flex: 1; min-width: 220px; padding: 10px 14px; border: 1.5px solid #cbd5e1; border-radius: 10px; font-size: 14px; outline: none; }
      .vb-input:focus { border-color: #0284c7; box-shadow: 0 0 0 3px rgba(2,132,199,0.14); }
      .vb-btn { padding: 9px 14px; border-radius: 10px; border: none; font-weight: 700; font-size: 13px; cursor: pointer; transition: 0.15s; display: inline-flex; align-items: center; gap: 6px; }
      .vb-btn-primary { background: #0284c7; color: #fff; }
      .vb-btn-primary:hover { background: #0369a1; }
      .vb-btn-green { background: #059669; color: #fff; }
      .vb-btn-green:hover { background: #047857; }
      .vb-btn-amber { background: #d97706; color: #fff; }
      .vb-btn-red { background: #dc2626; color: #fff; }
      .vb-btn-soft { background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; }
      .vb-btn-soft:hover { background: #e2e8f0; }
      .vb-chip { padding: 5px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; cursor: pointer; }
      .vb-chip:hover { background: #bae6fd; }
      .vb-locker-grid { display: grid; grid-template-columns: repeat(8, 1fr); gap: 6px; margin-top: 8px; }
      .vb-locker { padding: 7px 4px; border-radius: 8px; text-align: center; font-size: 12px; font-weight: 800; cursor: pointer; border: 2px solid transparent; transition: 0.15s; line-height: 1.25; }
      .vb-locker small { display: block; font-size: 9.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: 0.92; }
      .vb-st-Trong { background: #dcfce7; color: #166534; border-color: #86efac; }
      .vb-st-DangSuDung { background: #dbeafe; color: #1d4ed8; border-color: #93c5fd; }
      .vb-st-SapHetGio { background: #fef3c7; color: #b45309; border-color: #fcd34d; }
      .vb-st-QuaGio { background: #fee2e2; color: #b91c1c; border-color: #f87171; animation: vbPulse 1.4s infinite; }
      .vb-st-BaoTri { background: #e2e8f0; color: #64748b; border-color: #cbd5e1; }
      .vb-locker.selected { outline: 3px solid #0f172a; transform: scale(1.04); }
      @keyframes vbPulse { 0%,100% { opacity: 1; } 50% { opacity: 0.65; } }
      .vb-badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; }
      .vb-panel-sticky { position: sticky; top: 16px; }
      .vb-row-between { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin: 6px 0; font-size: 13.5px; }
      .vb-kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 18px; }
      @media (max-width: 960px) { .vb-kpi-grid { grid-template-columns: repeat(2, 1fr); } }
      .vb-kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 15px; }
      .vb-kpi-label { font-size: 12px; color: #64748b; font-weight: 600; }
      .vb-kpi-val { font-size: 22px; font-weight: 800; margin-top: 4px; color: #0f172a; }
      .vb-pos-btn { padding: 8px 10px; border-radius: 10px; border: 1px solid #bae6fd; background: #f0f9ff; color: #0369a1; font-weight: 700; font-size: 12.5px; cursor: pointer; display: flex; justify-content: space-between; }
      .vb-pos-btn:hover { background: #e0f2fe; }
      .vb-modal-bg { position: fixed; inset: 0; background: rgba(15,23,42,0.55); z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 16px; }
      .vb-modal { background: #fff; border-radius: 16px; padding: 20px; width: 100%; max-width: 440px; box-shadow: 0 20px 50px rgba(0,0,0,0.25); }
      .vb-log-toolbar { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:14px; }
.vb-log-pills { display:flex; gap:6px; flex-wrap:wrap; }
.vb-log-pill {
  padding:6px 12px; border-radius:999px; border:1px solid #e2e8f0; background:#f8fafc;
  color:#475569; font-size:12.5px; font-weight:700; cursor:pointer; transition:0.15s;
}
.vb-log-pill:hover { border-color:#94a3b8; color:#0f172a; }
.vb-log-pill.active { background:#0f172a; color:#ffffff; border-color:#0f172a; }
.vb-log-table { width:100%; border-collapse:separate; border-spacing:0; font-size:13px; }
.vb-log-table th {
  text-align:left; padding:10px 12px; font-size:11.5px; text-transform:uppercase;
  letter-spacing:0.04em; color:#64748b; background:#f8fafc; border-bottom:1px solid #e2e8f0;
}
.vb-log-table td { padding:11px 12px; border-bottom:1px solid #f1f5f9; vertical-align:middle; }
.vb-log-table tr:hover td { background:#f8fafc; }
.vb-tag { display:inline-flex; align-items:center; gap:4px; padding:3px 9px; border-radius:999px; font-size:11.5px; font-weight:700; white-space:nowrap; }
.vb-tag-the { background:#e0f2fe; color:#0369a1; }
.vb-tag-ban { background:#dcfce7; color:#15803d; }
.vb-tag-vi { background:#ede9fe; color:#6d28d9; }
.vb-tag-suco { background:#fee2e2; color:#b91c1c; }
.vb-tag-huy { background:#f1f5f9; color:#64748b; text-decoration:line-through; }
    `;
    
    
    document.head.appendChild(st);
  }

  // =========================================================================
  // PHÂN QUYỀN RBAC & GẮN MENU QUẦY DỊCH VỤ VÀO QUANLY.HTML
  // =========================================================================
  function setupMenuAndRBAC() {
    const user = getLoggedUser();
    const role = user.role || user.VaiTro || 'QuanLy';
    const menu = document.querySelector('.sidebar .menu');
    const main = document.querySelector('.main-content');
    if (!menu || !main) return;

    // Hiển thị đúng vai trò ở góc phải topbar
    const userBadge = document.getElementById('userInfo');
    if (userBadge && role === 'LeTan') {
      userBadge.textContent = `💁 Lễ tân: ${user.name || user.username || 'Quầy dịch vụ'}`;
    }

    // Chèn cụm menu Quầy dịch vụ ngay sau tab Tổng quan
    if (!menu.querySelector('[data-tab="quay-tudo"]')) {
      const frag = document.createElement('div');
      frag.innerHTML = `
        <li class="kn-menu-group">Quầy dịch vụ & Tủ đồ</li>
        <li data-tab="quay-tudo" onclick="switchTab('quay-tudo', this)">🔑 Trạm QR & Sơ đồ 80 Tủ</li>
        <li data-tab="quay-banthe" onclick="switchTab('quay-banthe', this)">🎟️ Bán Thẻ bơi & Nạp Ví</li>
        <li data-tab="quay-ketca" onclick="switchTab('quay-ketca', this)">🧾 Đối soát két ca</li>
      `;
      const firstItem = menu.querySelector('li[data-tab="tongquan"]');
      const nodes = Array.from(frag.children);
      if (firstItem && firstItem.nextSibling) {
        nodes.forEach(n => menu.insertBefore(n, firstItem.nextSibling));
      } else {
        nodes.forEach(n => menu.appendChild(n));
      }
    }

    // RBAC: Nếu là Lễ tân -> ẩn sạch các tab tài chính / lương / hệ thống nhạy cảm
    if (role === 'LeTan') {
      const tabBiAn = ['tongquan', 'doanhthu', 'luong', 'taikhoan', 'giaovien', 'danhgia', 'khoahoc'];
      tabBiAn.forEach(t => {
        const li = menu.querySelector(`li[data-tab="${t}"]`);
        if (li) li.remove();
      });
      // Xóa tiêu đề nhóm bị trống (vd Hệ thống)
      menu.querySelectorAll('li.kn-menu-group').forEach(g => {
        const next = g.nextElementSibling;
        if (!next || next.classList.contains('kn-menu-group')) g.remove();
      });
    }

    // Tạo container chứa giao diện Quầy dịch vụ
    if (!document.getElementById('knVeBoiRoot')) {
      const root = document.createElement('div');
      root.id = 'knVeBoiRoot';
      root.className = 'kn-vb-hidden';
      main.appendChild(root);
    }

    // Bọc hàm switchTab gốc của quanly.html để chuyển tab mượt mà
    const origSwitchTab = window.switchTab;
    window.switchTab = function (tabName, el) {
      const root = document.getElementById('knVeBoiRoot');
      const isVbTab = ['quay-tudo', 'quay-banthe', 'quay-ketca'].includes(tabName);

      if (isVbTab) {
        // Ẩn tất cả các section cũ của quanly.html (trừ .topbar và #knVeBoiRoot)
        Array.from(main.children).forEach(ch => {
          if (ch.id !== 'knVeBoiRoot' && !ch.classList.contains('topbar')) {
            ch.classList.add('kn-vb-hidden');
          }
        });
        root.classList.remove('kn-vb-hidden');

        // Đánh dấu active trên sidebar
        menu.querySelectorAll('li').forEach(li => li.classList.remove('active'));
        const activeLi = el || menu.querySelector(`li[data-tab="${tabName}"]`);
        if (activeLi) activeLi.classList.add('active');

        const titles = {
          'quay-tudo': 'Trạm quét QR Check-in & Sơ đồ 80 Tủ đồ',
          'quay-banthe': 'Bán 7 Gói Vé bơi tự do & Kích hoạt Ví trả trước',
          'quay-ketca': 'Đối soát két ca & Quỹ cọc tạm giữ hôm nay'
        };
        const titleEl = document.getElementById('pageTitle');
        if (titleEl) titleEl.textContent = titles[tabName] || 'Quầy dịch vụ';

        state.activeSubTab = tabName;
        loadAllDataAndRender();
      } else {
        // Khôi phục giao diện tab cũ
        root.classList.add('kn-vb-hidden');
        Array.from(main.children).forEach(ch => {
          if (ch.id !== 'knVeBoiRoot' && !ch.classList.contains('topbar')) {
            ch.classList.remove('kn-vb-hidden');
          }
        });
        if (typeof origSwitchTab === 'function') {
          origSwitchTab(tabName, el);
        }
      }
    };

    // Nếu đăng nhập bằng tài khoản Lễ tân -> tự mở thẳng Trạm QR & 80 Tủ
    if (role === 'LeTan') {
      setTimeout(() => window.switchTab('quay-tudo'), 120);
    }
  }

  // =========================================================================
  // TẢI DỮ LIỆU THẬT TỪ BACKEND API
  // =========================================================================
  async function loadAllDataAndRender() {
    try {
      const [r1, r2, r3] = await Promise.all([
        fetch('/api/veboi/so-do-tu'),
        fetch('/api/veboi/goi-ve'),
        fetch('/api/veboi/nhat-ky-tong-hop')
      ]);
      const d1 = await r1.json();
      const d2 = await r2.json();
      const d3 = r3.ok ? await r3.json() : [];
      if (r1.ok) {
        state.tuDo = d1.tuDo || [];
        state.ketCa = d1.ketCa || {};
      }
      if (r2.ok && Array.isArray(d2)) state.goiVe = d2;
      if (Array.isArray(d3)) state.nhatKy = d3;
    } catch (e) {
      toast('Lỗi tải dữ liệu quầy: ' + e.message, true);
    }
    render();
  }

  function render() {
    const root = document.getElementById('knVeBoiRoot');
    if (!root) return;
    if (state.activeSubTab === 'quay-tudo') root.innerHTML = renderTabTuDo();
    else if (state.activeSubTab === 'quay-banthe') root.innerHTML = renderTabBanThe();
    else root.innerHTML = renderTabKetCa();
  }

  // =========================================================================
  // TAB 1: TRẠM QUÉT QR & SƠ ĐỒ 80 TỦ + 20 VÒNG TRƠN
  // =========================================================================
  function renderTabTuDo() {
    const tuNam = state.tuDo.filter(t => t.KhuVuc === 'Nam');
    const tuNu = state.tuDo.filter(t => t.KhuVuc === 'Nu');
    const trongCount = state.tuDo.filter(t => t.TrangThai === 'Trong').length;
    const dangDungCount = state.tuDo.filter(t => t.TrangThai === 'DangSuDung').length;

    const renderLocker = (t) => {
      let stCls = 'vb-st-' + t.TrangThai;
      if (t.CanhBao === 'QuaGio') stCls = 'vb-st-QuaGio';
      else if (t.CanhBao === 'SapHetGio') stCls = 'vb-st-SapHetGio';
      const isSel = (state.selectedTus || []).includes(t.MaTu) ? 'selected' : '';
      const sub = t.TrangThai === 'DangSuDung' ? (t.TenKhach || 'Đang dùng') : (t.TrangThai === 'BaoTri' ? 'Bảo trì' : 'Trống');
      return `<div class="vb-locker ${stCls} ${isSel}" onclick="VB.clickTu('${t.MaTu}')" title="${esc(t.MaTu)} - ${esc(sub)}">
        ${esc(t.MaTu)}<small>${esc(sub)}</small>
      </div>`;
    };



    return `
      <div class="vb-card" style="margin-bottom:16px;">
        <div class="vb-scan-bar">
          <input id="vbScanInput" class="vb-input" placeholder="Quét QR vòng tay (M01, F08) hoặc nhập SĐT hội viên (vd: 0905111222)..."
                 onkeydown="if(event.key==='Enter') VB.traCuu()" />
          <button class="vb-btn vb-btn-primary" onclick="VB.traCuu()">🔍 Quét / Tra cứu</button>
          <button class="vb-btn vb-btn-amber" onclick="VB.chonVangLai()">🚶 Khách vãng lai</button>
          <button class="vb-btn vb-btn-green" onclick="VB.moModalTaoNhanh()">+ Tạo nhanh TV (15s)</button>
          <button class="vb-btn vb-btn-soft" onclick="VB.reload()">↻ Làm mới</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:7px;align-items:center;font-size:12px;color:#475569;">
          <span>Test nhanh:</span>
          <span class="vb-chip" onclick="VB.traCuu('0905111222')">Anh Minh (Hạng Bạc • Thẻ GĐ • Ví 500k)</span>
          <span class="vb-chip" onclick="VB.traCuu('0905111223')">Bé Bi (Con Anh Minh • Hạn mức 30k/ngày)</span>
          <span class="vb-chip" onclick="VB.traCuu('0905333444')">Chị Lan (Hạng Chuẩn • Không Ví • Gói 10 lượt)</span>
        </div>
      </div>

      <div class="vb-grid-2">
        <!-- CỘT TRÁI: SƠ ĐỒ 80 TỦ + 20 VÒNG TRƠN -->
        <div class="vb-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <div style="font-weight:800;font-size:15px;">Sơ đồ 80 Tủ đồ khóa cơ gắn Vòng tay QR</div>
            <div style="display:flex;gap:8px;font-size:11.5px;flex-wrap:wrap;">
              <span class="vb-badge vb-st-Trong">Trống: ${trongCount}</span>
              <span class="vb-badge vb-st-DangSuDung">Đang dùng: ${dangDungCount}</span>
              <span class="vb-badge vb-st-SapHetGio">Sắp hết giờ</span>
              <span class="vb-badge vb-st-QuaGio">Quá giờ</span>
              <span class="vb-badge vb-st-BaoTri">Bảo trì</span>
            </div>
          </div>

          <div style="font-weight:700;font-size:13px;color:#0369a1;margin-top:6px;">👨 Khu Nam (M01 – M40)</div>
          <div class="vb-locker-grid">${tuNam.map(renderLocker).join('')}</div>

          <div style="font-weight:700;font-size:13px;color:#be185d;margin-top:16px;">👩 Khu Nữ (F01 – F40)</div>
          <div class="vb-locker-grid">${tuNu.map(renderLocker).join('')}</div>

          
        </div>

        <!-- CỘT PHẢI: PANEL THAO TÁC CHECK-IN / CHECK-OUT -->
        <div class="vb-card vb-panel-sticky" id="vbRightPanel">
          ${renderRightPanel()}
        </div>
      </div>
    `;
  }

  function renderRightPanel() {
    if (state.mode === 'CHECKOUT' && state.currentPhien) {
      return renderCheckoutPanel(state.currentPhien);
    }
    if (state.mode === 'CHECKIN' && state.currentHV) {
      return renderCheckinHVPanel();
    }
    if (state.mode === 'VANGLAI') {
      return renderCheckinVangLaiPanel();
    }
    return `
      <div style="text-align:center;padding:36px 14px;color:#64748b;">
        <div style="font-size:38px;margin-bottom:8px;">📲</div>
        <div style="font-weight:800;color:#0f172a;font-size:15px;">Sẵn sàng tiếp nhận khách tại quầy</div>
        <p style="font-size:13px;line-height:1.6;margin:8px 0 0;">
          • Quét SĐT/QR hội viên hoặc bấm <b>Khách vãng lai</b> để Check-in.<br>
          • Click vào ô tủ <b>màu xanh dương / vàng / đỏ</b> (hoặc quét lại vòng tay) để ghi sổ nước uống và trả tủ Check-out.
        </p>
      </div>
    `;
  }

  function renderCheckinHVPanel() {
    const hv = state.currentHV;
    const theList = state.currentTheList || [];
        const dsTu = state.selectedTus || [];
    const soTu = dsTu.length;
    const targetVong = dsTu.join(', ') || 'KHONG-TU';
    const coThueTu = soTu > 0;

    const phiTu1 = hv.MienPhiTu ? 0 : 10000;
    const phiTu = coThueTu ? phiTu1 * soTu : 0;
    const isBacTroLen = ['Bac', 'Vang', 'KimCuong'].includes(hv.HangThanhVien);
    const coViDuCoc = Boolean(hv.DaKichHoatVi) && Number(hv.SoDuVi || 0) >= 50000 * Math.max(1, soTu);
    const tienCoc1 = (isBacTroLen || coViDuCoc) ? 0 : 50000;
    const tienCoc = coThueTu ? tienCoc1 * soTu : 0;

    return `
      <div style="background:#0f172a;color:#fff;padding:13px 15px;border-radius:12px;margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div style="font-weight:800;font-size:16px;">${esc(hv.HoTen)}</div>
          <span class="vb-badge" style="background:#0284c7;color:#fff;">${esc(hv.TenHang)}</span>
        </div>
        <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">
          SĐT: ${esc(hv.SoDienThoai)} • Điểm quỹ hộ: <b>${hv.DiemTichLuy}</b>
          ${!hv.LaChuHo ? ` • Gia đình chủ hộ <b>${esc(hv.TenChuHo)}</b>` : ''}
        </div>
        <div style="font-size:12px;margin-top:6px;display:flex;gap:10px;flex-wrap:wrap;">
          <span>💳 Ví: <b>${hv.DaKichHoatVi ? fmt(hv.SoDuVi) : 'Chưa kích hoạt'}</b></span>
          ${hv.HanMucChiTieuNgay ? `<span style="color:#fde68a;">🔒 Hạn mức bé: ${fmt(hv.HanMucChiTieuNgay)}/ngày</span>` : ''}
          ${hv.LuotBoiTangConLai > 0 ? `<span style="color:#86efac;">🎁 Lượt tặng: ${hv.LuotBoiTangConLai}</span>` : ''}
        </div>
      </div>

      ${hv.CongNo > 0 ? `<div style="background:#fef2f2;border:1px solid #fca5a5;color:#b91c1c;padding:8px 10px;border-radius:10px;font-size:12.5px;font-weight:700;margin-bottom:10px;">⚠️ Tài khoản đang có công nợ: ${fmt(hv.CongNo)}</div>` : ''}

            ${(() => {
        const defCheDo = theList.length ? ('THE_BOI|' + theList[0].MaThe) : (hv.LuotBoiTangConLai > 0 ? 'LUOT_TANG|' : (hv.DangHocKhoaBoi ? 'HOC_VIEN_LOP|' : 'VE_LE|'));
        const defNL = defCheDo === 'VE_LE|' ? 1 : 0;
        ensureCheckinState('HV:' + hv.MaHV, defCheDo, defNL);
        const [cdCur, subCur] = (state.ckCheDo || defCheDo).split('|');
        const theCur = cdCur === 'THE_BOI' ? theList.find(t => String(t.MaThe) === String(subCur)) : null;
        const maxLuotThe = (theCur && theCur.SoLuotConLai !== null) ? Number(theCur.SoLuotConLai) : 1;
        if (state.ckLuotThe > maxLuotThe) state.ckLuotThe = Math.max(1, maxLuotThe);
        const slNL = Number(state.ckNL || 0);
        const slTE = Number(state.ckTE || 0);
        const hangCode = hv.HangThanhVien || 'Chuan';
        const pctGiam = ({ Bac: 5, Vang: 10, KimCuong: 15 }[hangCode] || 0);
        const tienVeGoc = slNL * 50000 + slTE * 35000;
        const tienVeEst = Math.round(tienVeGoc * (100 - pctGiam) / 100);
        const phiTuThuc = (coThueTu && cdCur !== 'HOC_VIEN_LOP') ? phiTu : 0;
        const cocThuc = (coThueTu && cdCur !== 'HOC_VIEN_LOP') ? tienCoc : 0;
        const tongThuEst = tienVeEst + phiTuThuc + cocThuc;
        const moTaArr = [];
        if (slNL > 0) moTaArr.push(slNL + ' NL');
        if (slTE > 0) moTaArr.push(slTE + ' TE');
        const moTaStr = moTaArr.join(' + ');
        return `
      <div style="margin-bottom:10px;">
        <label style="font-size:12.5px;font-weight:700;display:block;margin-bottom:4px;">1. Chọn hình thức vào bể:</label>
        <select id="vbCheDoVao" class="vb-input" style="width:100%;" onchange="VB.onChangeCheDo(this.value)">
          ${theList.map(t => `<option value="THE_BOI|${esc(t.MaThe)}" ${state.ckCheDo === ('THE_BOI|' + t.MaThe) ? 'selected' : ''}>✅ Duyệt ${esc(t.TenGoi)} (${t.SoLuotConLai === null ? 'Không giới hạn' : 'Còn ' + t.SoLuotConLai + ' lượt'})</option>`).join('')}
          ${hv.LuotBoiTangConLai > 0 ? `<option value="LUOT_TANG|" ${state.ckCheDo === 'LUOT_TANG|' ? 'selected' : ''}>🎁 Dùng lượt bơi tặng hạng (${hv.LuotBoiTangConLai} lượt)</option>` : ''}
          ${hv.DangHocKhoaBoi ? `<option value="HOC_VIEN_LOP|" ${state.ckCheDo === 'HOC_VIEN_LOP|' ? 'selected' : ''}>🎓 Học viên đi học đúng ca (Miễn phí vé & tủ)</option>` : ''}
          <option value="VE_LE|" ${cdCur === 'VE_LE' ? 'selected' : ''}>🎟️ Mua Vé lượt ngày (chọn số lượng bên dưới — tự giảm theo hạng)</option>
        </select>
      </div>

      ${(theCur && theCur.SoLuotConLai !== null && theCur.SoLuotConLai > 1) ? `
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:8px 11px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:12.5px;font-weight:700;color:#166534;">Số lượt trừ từ thẻ (tối đa ${maxLuotThe}):</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <button type="button" class="vb-btn vb-btn-soft" style="padding:2px 10px;" onclick="VB.adjQty('ckLuotThe', -1, 1, ${maxLuotThe})">-</button>
          <b style="min-width:22px;text-align:center;">${state.ckLuotThe}</b>
          <button type="button" class="vb-btn vb-btn-soft" style="padding:2px 10px;" onclick="VB.adjQty('ckLuotThe', 1, 1, ${maxLuotThe})">+</button>
        </div>
      </div>` : ''}

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:9px 11px;margin-bottom:10px;">
        <div style="font-size:12px;font-weight:700;color:#334155;margin-bottom:6px;">${cdCur === 'VE_LE' ? 'Chọn số lượng vé (ghép nhiều loại):' : 'Mua thêm vé lẻ cho người đi cùng (tùy chọn):'}</div>
        <div class="vb-row-between" style="margin-bottom:6px;">
          <span style="font-size:12.5px;">🎟️ Vé lượt Người lớn <small style="color:#64748b;">(50.000đ)</small></span>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="vb-btn vb-btn-soft" style="padding:2px 10px;" onclick="VB.adjQty('ckNL', -1, 0, 20)">-</button>
            <b style="min-width:22px;text-align:center;">${slNL}</b>
            <button type="button" class="vb-btn vb-btn-soft" style="padding:2px 10px;" onclick="VB.adjQty('ckNL', 1, 0, 20)">+</button>
          </div>
        </div>
        <div class="vb-row-between">
          <span style="font-size:12.5px;">🧒 Vé lượt Trẻ em &lt; 1m3 <small style="color:#64748b;">(35.000đ)</small></span>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="vb-btn vb-btn-soft" style="padding:2px 10px;" onclick="VB.adjQty('ckTE', -1, 0, 20)">-</button>
            <b style="min-width:22px;text-align:center;">${slTE}</b>
            <button type="button" class="vb-btn vb-btn-soft" style="padding:2px 10px;" onclick="VB.adjQty('ckTE', 1, 0, 20)">+</button>
          </div>
        </div>
      </div>

            <div style="margin-bottom:10px;">
        <label style="font-size:12.5px;font-weight:700;display:block;margin-bottom:4px;">2. Tủ đồ / Vòng tay QR (click nhiều ô màu xanh bên trái):</label>
        <div style="padding:9px 12px;border-radius:10px;background:#f8fafc;border:1px dashed #94a3b8;font-weight:700;color:#0369a1;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;">
            ${soTu ? dsTu.map(t => `<span style="display:inline-flex;align-items:center;gap:4px;background:#e0f2fe;color:#0369a1;border:1px solid #7dd3fc;border-radius:7px;padding:2px 8px;font-size:12.5px;">🔑 ${esc(t)} <button type="button" onclick="VB.removeTu('${esc(t)}')" style="border:none;background:none;color:#dc2626;font-weight:800;cursor:pointer;padding:0 2px;">✕</button></span>`).join('') : '<span>🏊 Không thuê tủ (0đ tủ • Không cần vòng tay)</span>'}
          </div>
          ${soTu ? `<button type="button" onclick="VB.clearTu()" style="border:none;background:#fee2e2;color:#b91c1c;border-radius:6px;padding:2px 8px;font-size:11.5px;font-weight:700;cursor:pointer;">✕ Bỏ hết</button>` : ''}
        </div>
      </div>

      <div style="margin-bottom:10px;">
        <label style="font-size:12.5px;font-weight:700;display:block;margin-bottom:4px;">3. Phương thức thanh toán:</label>
        <select id="vbPhuongThucVao" class="vb-input" style="width:100%;" onchange="state.ckPT=this.value">
          <option value="TienMat" ${state.ckPT === 'TienMat' ? 'selected' : ''}>💵 Tiền mặt</option>
          <option value="ChuyenKhoan" ${state.ckPT === 'ChuyenKhoan' ? 'selected' : ''}>🏦 Chuyển khoản VietQR</option>
          ${hv.DaKichHoatVi ? `<option value="ViTraTruoc" ${state.ckPT === 'ViTraTruoc' ? 'selected' : ''}>💳 Trừ Ví trả trước (${fmt(hv.SoDuVi)})</option>` : ''}
        </select>
      </div>

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin-bottom:12px;">
        <div class="vb-row-between"><span>Tiền vé vào bể${moTaStr ? ` (${moTaStr})` : ''}${pctGiam > 0 && tienVeGoc > 0 ? ` <small style="color:#059669;">(-${pctGiam}%)</small>` : ''}:</span><b>${fmt(tienVeEst)}</b></div>
                <div class="vb-row-between"><span>Phí thuê tủ (${coThueTu ? `${soTu} tủ: ${dsTu.join(', ')}` : 'Không thuê'}):</span><b>${phiTuThuc === 0 ? '0 đ (Miễn phí)' : fmt(phiTuThuc)}</b></div>
        <div class="vb-row-between"><span>Tiền cọc khóa & vòng${soTu > 1 ? ` (${soTu} tủ)` : ''}:</span><b>${cocThuc === 0 ? '0 đ (Miễn cọc)' : fmt(cocThuc)}</b></div>
        <div class="vb-row-between" style="border-top:1px dashed #cbd5e1;padding-top:6px;margin-top:6px;font-size:15px;color:#0f766e;">
          <b>Tổng thu tạm tính:</b><b>${fmt(tongThuEst)}</b>
        </div>
      </div>

      <div style="display:flex;gap:8px;">
        <button class="vb-btn vb-btn-green" style="flex:1;justify-content:center;padding:11px;" onclick="VB.submitCheckinHV()">✅ Xác nhận Check-in${coThueTu ? ` & Giao ${soTu} vòng` : ''}</button>
        <button class="vb-btn vb-btn-soft" onclick="VB.resetRight()">Hủy</button>
      </div>`;
      })()}
    `;
  }

    function ensureCheckinState(key, defCheDo, defNL) {
    if (state._ckKey !== key) {
      state._ckKey = key;
      state.ckCheDo = defCheDo;
      state.ckNL = defNL;
      state.ckTE = 0;
      state.ckLuotThe = 1;
      state.ckPT = 'TienMat';
      state.ckTenVL = '';
    }
  }

  function renderCheckinVangLaiPanel() {
    ensureCheckinState('VL', 'VE_LE|', 1);
        const dsTu = state.selectedTus || [];
    const soTu = dsTu.length;
    const coThueTu = soTu > 0;
    const slNL = Number(state.ckNL || 0);
    const slTE = Number(state.ckTE || 0);
    const tienVe = slNL * 50000 + slTE * 35000;
    const phiTu = soTu * 10000;
    const tienCoc = soTu * 50000;
    const tongThu = tienVe + phiTu + tienCoc;
    const moTaArr = [];
    if (slNL > 0) moTaArr.push(slNL + ' NL');
    if (slTE > 0) moTaArr.push(slTE + ' TE');
    const moTaStr = moTaArr.join(' + ') || 'Chưa chọn';
    return `
      <div style="background:#b45309;color:#fff;padding:12px 15px;border-radius:12px;margin-bottom:12px;">
        <div style="font-weight:800;font-size:15.5px;">🚶 Check-in Khách vãng lai (Bơi buổi lẻ)</div>
        <div style="font-size:12px;opacity:0.92;margin-top:2px;">Mua nhiều vé / ghép Người lớn & Trẻ em trong 1 lượt</div>
      </div>

      <div style="margin-bottom:10px;">
        <label style="font-size:12.5px;font-weight:700;display:block;margin-bottom:4px;">Tên ghi chú (tùy chọn):</label>
        <input id="vbTenVL" class="vb-input" style="width:100%;" value="${esc(state.ckTenVL || '')}" oninput="state.ckTenVL=this.value" placeholder="VD: Gia đình anh Hùng / Nhóm 3 người" />
      </div>

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;margin-bottom:10px;">
        <div style="font-size:12.5px;font-weight:700;margin-bottom:7px;">1. Chọn số lượng vé lượt ngày:</div>
        <div class="vb-row-between" style="margin-bottom:7px;">
          <span style="font-size:13px;">🎟️ Vé lượt Người lớn <small style="color:#64748b;">(50.000 đ)</small></span>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="vb-btn vb-btn-soft" style="padding:2px 10px;" onclick="VB.adjQty('ckNL', -1, 0, 20)">-</button>
            <b style="min-width:22px;text-align:center;">${slNL}</b>
            <button type="button" class="vb-btn vb-btn-soft" style="padding:2px 10px;" onclick="VB.adjQty('ckNL', 1, 0, 20)">+</button>
          </div>
        </div>
        <div class="vb-row-between">
          <span style="font-size:13px;">🧒 Vé lượt Trẻ em &lt; 1m3 <small style="color:#64748b;">(35.000 đ)</small></span>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="vb-btn vb-btn-soft" style="padding:2px 10px;" onclick="VB.adjQty('ckTE', -1, 0, 20)">-</button>
            <b style="min-width:22px;text-align:center;">${slTE}</b>
            <button type="button" class="vb-btn vb-btn-soft" style="padding:2px 10px;" onclick="VB.adjQty('ckTE', 1, 0, 20)">+</button>
          </div>
        </div>
      </div>

            <div style="margin-bottom:10px;">
        <label style="font-size:12.5px;font-weight:700;display:block;margin-bottom:4px;">2. Tủ đồ / Vòng tay QR (click nhiều ô màu xanh bên trái):</label>
        <div style="padding:9px 12px;border-radius:10px;background:#f8fafc;border:1px dashed #94a3b8;font-weight:700;color:#0369a1;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;">
            ${soTu ? dsTu.map(t => `<span style="display:inline-flex;align-items:center;gap:4px;background:#e0f2fe;color:#0369a1;border:1px solid #7dd3fc;border-radius:7px;padding:2px 8px;font-size:12.5px;">🔑 ${esc(t)} <button type="button" onclick="VB.removeTu('${esc(t)}')" style="border:none;background:none;color:#dc2626;font-weight:800;cursor:pointer;padding:0 2px;">✕</button></span>`).join('') : '<span>🏊 Không thuê tủ (0đ tủ • Không cần vòng tay)</span>'}
          </div>
          ${soTu ? `<button type="button" onclick="VB.clearTu()" style="border:none;background:#fee2e2;color:#b91c1c;border-radius:6px;padding:2px 8px;font-size:11.5px;font-weight:700;cursor:pointer;">✕ Bỏ hết</button>` : ''}
        </div>
      </div>

      <div style="margin-bottom:10px;">
        <label style="font-size:12.5px;font-weight:700;display:block;margin-bottom:4px;">3. Phương thức thanh toán:</label>
        <select id="vbPhuongThucVL" class="vb-input" style="width:100%;" onchange="state.ckPT=this.value">
          <option value="TienMat" ${state.ckPT === 'TienMat' ? 'selected' : ''}>💵 Tiền mặt</option>
          <option value="ChuyenKhoan" ${state.ckPT === 'ChuyenKhoan' ? 'selected' : ''}>🏦 Chuyển khoản VietQR</option>
        </select>
      </div>

      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:12px;margin-bottom:12px;">
        <div class="vb-row-between"><span>Tiền vé (${moTaStr}):</span><b>${fmt(tienVe)}</b></div>
                <div class="vb-row-between"><span>Phí thuê tủ${soTu ? ` (${soTu} tủ: ${dsTu.join(', ')})` : ''}:</span><b>${fmt(phiTu)}</b></div>
        <div class="vb-row-between"><span>Tiền cọc vòng/khóa${soTu > 1 ? ` (${soTu} tủ)` : ''}:</span><b>${tienCoc === 0 ? '0 đ (Không cọc)' : fmt(tienCoc)}</b></div>
        <div class="vb-row-between" style="border-top:1px dashed #f59e0b;padding-top:6px;margin-top:6px;font-size:15px;color:#b45309;">
          <b>Tổng thu ngay lúc vào:</b><b id="vbVLTong">${fmt(tongThu)}</b>
        </div>
      </div>

      <div style="display:flex;gap:8px;">
        <button class="vb-btn vb-btn-amber" style="flex:1;justify-content:center;padding:11px;" onclick="VB.submitCheckinVL()">✅ Thu tiền & Check-in</button>
        <button class="vb-btn vb-btn-soft" onclick="VB.resetRight()">Hủy</button>
      </div>
    `;
  }

  function renderCheckoutPanel(ph) {
    const itemsHtml = (ph.PhatSinh && ph.PhatSinh.length)
      ? ph.PhatSinh.map(it => `
          <div class="vb-row-between" style="font-size:12.5px;border-bottom:1px dashed #e2e8f0;padding-bottom:5px;">
            <span>${esc(it.TenDichVu)} ×${it.SoLuong} <small style="color:${it.DaThanhToanBangVi ? '#059669' : '#b45309'};">(${it.DaThanhToanBangVi ? 'Đã trừ Ví' : 'Ghi sổ'})</small></span>
            <span style="display:inline-flex;align-items:center;gap:8px;">
              <b>${fmt(it.ThanhTien)}</b>
              <button type="button" onclick="VB.thuHoiBanCheo(${ph.MaPhien}, ${it.MaPhatSinh})"
                      title="Thu hồi món bấm nhầm"
                      style="border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;padding:1px 7px;font-size:11.5px;font-weight:800;cursor:pointer;">✕</button>
            </span>
          </div>`).join('')
      : '<div style="font-size:12.5px;color:#94a3b8;font-style:italic;text-align:center;">Chưa gọi đồ uống / thuê dụng cụ.</div>';

    return `
      ${state.canhBaoDangBoi ? `<div style="background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:9px 11px;border-radius:10px;font-size:12.5px;font-weight:700;margin-bottom:10px;">⚡ ${esc(state.canhBaoDangBoi)}</div>` : ''}

      <div style="background:#0c4a6e;color:#fff;padding:13px 15px;border-radius:12px;margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div style="font-weight:800;font-size:16px;">${esc(ph.TenKhach)}</div>
          <span class="vb-badge" style="background:#38bdf8;color:#0f172a;">Vòng ${esc(ph.MaVongTayQR)}</span>
        </div>
        <div style="font-size:12px;color:#e0f2fe;margin-top:4px;">
          ${esc(ph.TenHang)} • Vào lúc: <b>${fmtTime(ph.GioVao)}</b> • Hạn trả: <b>${fmtTime(ph.GioHanTra)}</b>
          ${ph.PhutTre > 0 ? `<span style="color:#fca5a5;font-weight:800;"> (Trễ ${ph.PhutTre}p)</span>` : ''}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;">
        <div style="background:#fff7ed;border:1px solid #fed7aa;padding:9px;border-radius:10px;">
          <div style="font-size:11px;color:#9a3412;">Tiền cọc đang giữ</div>
          <div style="font-weight:800;font-size:15px;color:#c2410c;">${fmt(ph.TienCoc)}</div>
        </div>
        <div style="background:#f0fdf4;border:1px solid #bbf7d0;padding:9px;border-radius:10px;">
          <div style="font-size:11px;color:#166534;">Ví trả trước</div>
          <div style="font-weight:800;font-size:15px;color:#15803d;">${ph.CoVi ? fmt(ph.SoDuViHienTai) : 'Không dùng Ví'}</div>
        </div>
      </div>

      <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:12px;padding:11px;margin-bottom:12px;">
        <div style="font-weight:800;font-size:12.5px;color:#0369a1;margin-bottom:8px;">🛒 Quét vòng mua đồ (Bán chéo — tự trừ Ví hoặc ghi sổ)</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:10px;">
          <button class="vb-pos-btn" onclick="VB.banCheo(${ph.MaPhien}, 'Nước suối lạnh', 'NuocUong', 10000)"><span>Nước suối</span><span>10k</span></button>
          <button class="vb-pos-btn" onclick="VB.banCheo(${ph.MaPhien}, 'Nước điện giải Revive', 'NuocUong', 15000)"><span>Điện giải</span><span>15k</span></button>
          <button class="vb-pos-btn" onclick="VB.banCheo(${ph.MaPhien}, 'Thuê kính bơi', 'ThueDo', 20000)"><span>Thuê kính</span><span>20k</span></button>
          <button class="vb-pos-btn" onclick="VB.banCheo(${ph.MaPhien}, 'Thuê phao bơi', 'ThueDo', 15000)"><span>Thuê phao</span><span>15k</span></button>
        </div>
        <div style="background:#fff;border-radius:8px;padding:8px;border:1px solid #e2e8f0;">${itemsHtml}</div>
      </div>

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin-bottom:12px;">
        <div class="vb-row-between"><span>Phát sinh ghi sổ chưa thanh toán:</span><b>${fmt(ph.PhatSinhChuaTra)}</b></div>
        <div class="vb-row-between"><span>Phụ thu quá giờ (miễn 15p đầu):</span><b>${fmt(ph.PhiQuaGioTamTinh)}</b></div>
        <div class="vb-row-between" style="color:#c2410c;"><span>Trừ tiền cọc đang giữ:</span><b>- ${fmt(ph.TienCoc)}</b></div>
        <div style="margin-top:8px;padding:10px;border-radius:10px;background:${ph.CanThuThem > 0 ? '#fef2f2' : '#dcfce7'};color:${ph.CanThuThem > 0 ? '#b91c1c' : '#15803d'};display:flex;justify-content:space-between;font-weight:800;font-size:15px;">
          <span>${ph.CanThuThem > 0 ? 'CẦN THU THÊM KHÁCH:' : 'HOÀN LẠI KHÁCH:'}</span>
          <span>${fmt(ph.CanThuThem > 0 ? ph.CanThuThem : ph.HoanLaiKhach)}</span>
        </div>
      </div>

      <button class="vb-btn vb-btn-green" style="width:100%;justify-content:center;padding:11px;margin-bottom:8px;" onclick="VB.checkout(${ph.MaPhien}, 'HOAN_TAT')">
        ✅ Trả vòng & Hoàn tất Check-out
      </button>
      <div style="display:flex;gap:8px;">
        ${ph.MaTu ? `<button class="vb-btn vb-btn-soft" style="flex:1;justify-content:center;" onclick="VB.doiTu(${ph.MaPhien})">🔄 Đổi tủ</button>` : ''}
        <button class="vb-btn vb-btn-red" style="flex:1;justify-content:center;" onclick="VB.checkout(${ph.MaPhien}, 'MAT_KHOA')">⚠️ Báo mất khóa (-50k)</button>
      </div>
    `;
  }

  // =========================================================================
  // TAB 2: BÁN 7 GÓI VÉ & NẠP VÍ TRẢ TRƯỚC
  // =========================================================================
  function renderTabBanThe() {
    const hv = state.banTheHV;
    const goiBan = state.goiVe.filter(g => g.NhomVe !== 'VeLuotNgay');

    return `
      <div class="vb-card" style="margin-bottom:16px;">
        <div class="vb-scan-bar" style="margin-bottom:0;">
          <input id="vbBanTheSearch" class="vb-input" placeholder="Nhập SĐT hội viên cần mua Thẻ bơi / Kích hoạt Ví (vd: 0905333444)..."
                 onkeydown="if(event.key==='Enter') VB.timHVBanThe()" />
          <button class="vb-btn vb-btn-primary" onclick="VB.timHVBanThe()">🔍 Chọn hội viên</button>
          <button class="vb-btn vb-btn-green" onclick="VB.moModalTaoNhanh()">+ Tạo nhanh TV / Thêm thành viên gia đình</button>
        </div>
      </div>

      ${hv ? `
        <div class="vb-grid-2">
          <!-- BÁN THẺ BƠI -->
          <div class="vb-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
              <div>
                <div style="font-weight:800;font-size:16px;">${esc(hv.HoTen)} — <span style="color:#0284c7;">${esc(hv.TenHang)}</span></div>
                <div style="font-size:12.5px;color:#64748b;">Điểm tích lũy: <b>${hv.DiemTichLuy}</b> • Ví: <b>${hv.DaKichHoatVi ? fmt(hv.SoDuVi) : 'Chưa kích hoạt'}</b></div>
              </div>
              <select id="vbPTTTBanThe" class="vb-input" style="max-width:190px;flex:none;">
                <option value="TienMat">💵 Tiền mặt</option>
                <option value="ChuyenKhoan">🏦 Chuyển khoản</option>
                ${hv.DaKichHoatVi ? '<option value="ViTraTruoc">💳 Ví trả trước</option>' : ''}
              </select>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              ${goiBan.map(g => `
                <div style="border:1.5px solid #e2e8f0;border-radius:12px;padding:12px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
                  <div>
                    <span class="vb-badge" style="background:#e0f2fe;color:#0369a1;">${esc(g.NhomVe)}</span>
                    <div style="font-weight:800;font-size:14px;margin-top:6px;">${esc(g.TenGoi)}</div>
                    <div style="font-size:12px;color:#64748b;margin-top:3px;">Hạn ${g.ThoiHanNgay} ngày • ${g.SoLuot ? g.SoLuot + ' lượt' : 'Bơi không giới hạn'}${g.SoNgayBaoLuuToiDa ? ` • Bảo lưu ${g.SoNgayBaoLuuToiDa} ngày` : ''}</div>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <b style="color:#0284c7;font-size:15px;">${fmt(g.DonGia)}</b>
                    <button class="vb-btn vb-btn-primary" onclick="VB.banThe('${hv.MaHV}', '${g.MaGoi}')">Bán thẻ</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- NẠP VÍ & TÀI KHOẢN GIA ĐÌNH -->
          <div style="display:flex;flex-direction:column;gap:14px;">
            <div class="vb-card">
              <div style="font-weight:800;font-size:15px;margin-bottom:8px;">💳 Kích hoạt & Nạp Ví trả trước (Opt-in)</div>
              <div style="font-size:12.5px;color:#64748b;margin-bottom:10px;">
                Ví gắn với Chủ hộ <b>${esc(hv.TenChuHo)}</b>. Số dư hiện tại: <b style="color:#059669;">${hv.DaKichHoatVi ? fmt(hv.SoDuVi) : 'Chưa kích hoạt'}</b>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
                ${[100000, 200000, 500000, 1000000].map(v => `<span class="vb-chip" onclick="document.getElementById('vbSoTienNap').value=${v}">${(v/1000)}k</span>`).join('')}
              </div>
              <div style="display:flex;gap:8px;margin-bottom:8px;">
                <input id="vbSoTienNap" type="number" class="vb-input" placeholder="Nhập số tiền nạp (>= 50.000)" value="200000" />
                <select id="vbPTNapVi" class="vb-input" style="max-width:150px;flex:none;">
                  <option value="TienMat">Tiền mặt</option>
                  <option value="ChuyenKhoan">Chuyển khoản</option>
                </select>
              </div>
              <button class="vb-btn vb-btn-green" style="width:100%;justify-content:center;" onclick="VB.napVi('${hv.MaHV}')">✅ Xác nhận Nạp Ví</button>
            </div>

            <div class="vb-card">
              <div style="font-weight:800;font-size:15px;margin-bottom:8px;">👨‍👩‍👧 Thành viên Tài khoản Gia đình & Hạn mức bé</div>
              ${(state.banTheGD || []).map(tv => `
                <div class="vb-row-between" style="padding:8px 0;border-bottom:1px solid #f1f5f9;">
                  <div>
                    <b>${esc(tv.HoTen)}</b> ${!tv.ChuHoID ? '<span class="vb-badge" style="background:#dcfce7;color:#166534;">Chủ hộ</span>' : ''}
                    <div style="font-size:11.5px;color:#64748b;">SĐT: ${esc(tv.SoDienThoai)} • Hạn mức ngày: <b>${tv.HanMucChiTieuNgay ? fmt(tv.HanMucChiTieuNgay) : 'Không giới hạn'}</b></div>
                  </div>
                  ${tv.ChuHoID ? `<button class="vb-btn vb-btn-soft" onclick="VB.doiHanMuc('${tv.MaHV}', ${tv.HanMucChiTieuNgay || 0})">Sửa hạn mức</button>` : ''}
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      ` : `<div class="vb-card" style="text-align:center;padding:34px;color:#64748b;">Nhập SĐT hội viên ở ô trên (vd: <b>0905333444</b> Chị Lan hoặc <b>0905111222</b> Anh Minh) để bán thẻ bơi, tích điểm thăng hạng hoặc nạp Ví trả trước.</div>`}
    `;
  }

  // =========================================================================
  // TAB 3: ĐỐI SOÁT KÉT CA HÔM NAY
  // =========================================================================
  function renderTabKetCa() {
    const k = state.ketCa || {};
    const dtThuc = Number(k.ThuVaoTienMat || 0) + Number(k.ThuVaoCK || 0) + Number(k.ThuVaoVi || 0)
      + Number(k.BanTheTienMat || 0) + Number(k.BanTheCK || 0)
      + Number(k.DoanhThuBanCheo || 0) + Number(k.ThuPhatQuaGioDenBu || 0);
    const tongNapVi = Number(k.NapViTienMat || 0) + Number(k.NapViCK || 0);

    return `
      <div class="vb-kpi-grid">
        <div class="vb-kpi"><div class="vb-kpi-label">Doanh thu quầy hôm nay</div><div class="vb-kpi-val" style="color:#0284c7;">${fmt(dtThuc)}</div></div>
        <div class="vb-kpi"><div class="vb-kpi-label">Quỹ cọc khóa đang giữ (không gộp DT)</div><div class="vb-kpi-val" style="color:#d97706;">${fmt(k.QuyCocDangGiu)}</div></div>
        <div class="vb-kpi"><div class="vb-kpi-label">Tiền khách Nạp Ví hôm nay</div><div class="vb-kpi-val" style="color:#059669;">${fmt(tongNapVi)}</div></div>
        <div class="vb-kpi"><div class="vb-kpi-label">Khách đang bơi trong bể</div><div class="vb-kpi-val">${k.SoNguoiDangBoi || 0} người</div></div>
      </div>

      <div class="vb-card">
        <div style="font-weight:800;font-size:15px;margin-bottom:12px;">Bảng đối soát dòng tiền bàn giao ca</div>
        <table style="width:100%;border-collapse:collapse;font-size:13.5px;">
          <tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;"><th style="text-align:left;padding:10px;">Khoản mục</th><th style="text-align:right;padding:10px;">Tiền mặt</th><th style="text-align:right;padding:10px;">Chuyển khoản</th><th style="text-align:right;padding:10px;">Ví / Khác</th></tr>
          <tr style="border-bottom:1px solid #f1f5f9;"><td style="padding:10px;">Vé lượt ngày & Phí thuê tủ</td><td style="text-align:right;padding:10px;">${fmt(k.ThuVaoTienMat)}</td><td style="text-align:right;padding:10px;">${fmt(k.ThuVaoCK)}</td><td style="text-align:right;padding:10px;">${fmt(k.ThuVaoVi)}</td></tr>
          <tr style="border-bottom:1px solid #f1f5f9;"><td style="padding:10px;">Bán Thẻ bơi (Combo / Tháng / Gia đình)</td><td style="text-align:right;padding:10px;">${fmt(k.BanTheTienMat)}</td><td style="text-align:right;padding:10px;">${fmt(k.BanTheCK)}</td><td style="text-align:right;padding:10px;">—</td></tr>
          <tr style="border-bottom:1px solid #f1f5f9;"><td style="padding:10px;">Nạp Ví trả trước (Dòng tiền giữ hộ)</td><td style="text-align:right;padding:10px;">${fmt(k.NapViTienMat)}</td><td style="text-align:right;padding:10px;">${fmt(k.NapViCK)}</td><td style="text-align:right;padding:10px;">—</td></tr>
          <tr style="border-bottom:1px solid #f1f5f9;"><td style="padding:10px;">Bán chéo căng-tin & Thuê kính/phao</td><td colspan="3" style="text-align:right;padding:10px;font-weight:700;">${fmt(k.DoanhThuBanCheo)}</td></tr>
          <tr><td style="padding:10px;">Phụ thu quá giờ & Đền bù mất khóa</td><td colspan="3" style="text-align:right;padding:10px;font-weight:700;">${fmt(k.ThuPhatQuaGioDenBu)}</td></tr>
        </table>
      </div>
      ${renderNhatKyTongHop()}
    `;
  }
  function renderNhatKyTongHop() {
    const all = state.nhatKy || [];
    const kw = (state.logKeyword || '').trim().toLowerCase();
    const list = all.filter(x => {
      if (state.logFilter !== 'ALL' && x.nhom !== state.logFilter) return false;
      if (!kw) return true;
      return `${x.khach} ${x.sdt} ${x.viTri} ${x.noiDung} ${x.nhan}`.toLowerCase().includes(kw);
    });

    const cnt = (nhom) => all.filter(x => x.nhom === nhom).length;
    const pills = [
      { id: 'ALL', label: `Tất cả (${all.length})` },
      { id: 'THE_VE', label: `🎟️ Thẻ & Vé (${cnt('THE_VE')})` },
      { id: 'BAN_CHEO', label: `🛒 Nước & Thuê đồ (${cnt('BAN_CHEO')})` },
      { id: 'VI', label: `💳 Ví trả trước (${cnt('VI')})` },
      { id: 'SU_CO', label: `⚠️ Sự cố & Hủy món (${cnt('SU_CO')})` }
    ];

    const fmtDate = (d) => {
      if (!d) return '';
      const dt = new Date(d);
      return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
    };

    return `
      <div class="vb-card" style="margin-top:16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
          <div>
            <div style="font-weight:800;font-size:15.5px;color:#0f172a;">📜 Sổ Nhật Ký Giao Dịch & Vận Hành </div>
            <div style="font-size:12px;color:#64748b;margin-top:2px;">Lưu vết đầy đủ mọi lượt mua thẻ, mua nước, nạp/hoàn ví, mất khóa và hủy món bấm nhầm.</div>
          </div>
          <input class="vb-input" style="max-width:260px;flex:none;padding:8px 12px;"
                 value="${esc(state.logKeyword)}" placeholder="Tìm tên khách, SĐT, mã tủ F40..."
                 oninput="VB.setLogKeyword(this.value)" />
        </div>

        <div class="vb-log-toolbar">
          <div class="vb-log-pills">
            ${pills.map(p => `
              <button type="button" class="vb-log-pill ${state.logFilter === p.id ? 'active' : ''}"
                      onclick="VB.setLogFilter('${p.id}')">${p.label}</button>
            `).join('')}
          </div>
        </div>

        <div style="overflow-x:auto;">
          <table class="vb-log-table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Phân loại</th>
                <th>Khách hàng</th>
                <th>Nội dung chi tiết</th>
                <th style="text-align:right;">Số tiền</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.map(x => {
                const tagCls = x.trangThai === 'DaHuy' ? 'vb-tag-huy'
                  : (x.nhom === 'SU_CO' ? 'vb-tag-suco'
                  : (x.nhom === 'VI' ? 'vb-tag-vi'
                  : (x.nhom === 'BAN_CHEO' ? 'vb-tag-ban' : 'vb-tag-the')));
                const moneyColor = x.trangThai === 'DaHuy' ? '#94a3b8'
                  : (x.trangThai === 'HoanTien' ? '#7c3aed'
                  : (x.nhom === 'SU_CO' ? '#dc2626' : '#0f172a'));
                const prefix = x.soTien > 0 ? (x.trangThai === 'HoanTien' ? '↩ ' : (x.trangThai === 'DaHuy' ? '' : '+')) : '';
                return `
                  <tr>
                    <td style="white-space:nowrap;">
                      <div style="font-weight:800;color:#0f172a;">${fmtTime(x.thoiGian)}</div>
                      <div style="font-size:11.5px;color:#94a3b8;">${fmtDate(x.thoiGian)}</div>
                    </td>
                    <td><span class="vb-tag ${tagCls}">${esc(x.nhan)}</span></td>
                    <td>
                      <div style="font-weight:700;color:#0f172a;">${esc(x.khach)}</div>
                      <div style="font-size:11.5px;color:#64748b;">
                        ${x.viTri ? `<span style="background:#f1f5f9;padding:1px 6px;border-radius:4px;font-weight:700;color:#334155;">${esc(x.viTri)}</span>` : ''}
                        ${x.sdt ? ` • ${esc(x.sdt)}` : ''}
                      </div>
                    </td>
                    <td style="max-width:300px;${x.trangThai === 'DaHuy' ? 'text-decoration:line-through;color:#94a3b8;' : 'color:#334155;'}">
                      ${esc(x.noiDung)}
                    </td>
                    <td style="text-align:right;white-space:nowrap;">
                      <div style="font-weight:800;color:${moneyColor};${x.trangThai === 'DaHuy' ? 'text-decoration:line-through;' : ''}">
                        ${x.soTien > 0 ? prefix + fmt(x.soTien) : '0 đ'}
                      </div>
                      <div style="font-size:11px;color:#94a3b8;">${esc(x.phuongThuc)}</div>
                    </td>
                  </tr>`;
              }).join('') : `<tr><td colspan="5" style="text-align:center;padding:24px;color:#94a3b8;">Không có giao dịch nào khớp bộ lọc.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // CÁC HÀNH ĐỘNG TƯƠNG TÁC (GỌI API THẬT)
  // =========================================================================
  window.VB = {
    reload: loadAllDataAndRender,
    setLogFilter(f) { state.logFilter = f; render(); },
    setLogKeyword(v) { state.logKeyword = v; render(); },

    resetRight() {
      state.mode = 'IDLE'; state.selectedTu = null; state.selectedTus = []; state.currentHV = null; state.currentPhien = null; state.canhBaoDangBoi = null;
      render();
    },

    async traCuu(val) {
      const q = (val || document.getElementById('vbScanInput')?.value || '').trim();
      if (!q) return toast('Vui lòng nhập SĐT hoặc mã vòng tay QR!', true);
      try {
        const res = await fetch('/api/veboi/tra-cuu?q=' + encodeURIComponent(q));
        const data = await res.json();
        if (!res.ok) return toast(data.error || 'Không tìm thấy!', true);

        if (data.mode === 'CHECKOUT') {
          state.mode = 'CHECKOUT';
          state.currentPhien = data.phien;
          state.canhBaoDangBoi = data.canhBaoDangBoi || null;
          state.selectedTu = data.phien.MaTu; state.selectedTus = data.phien.MaTu ? [data.phien.MaTu] : [];        } else {
          if (state.mode === 'CHECKOUT') { state.selectedTu = null; state.selectedTus = []; }
          state.mode = 'CHECKIN';
          state.currentHV = data.hocVien;
          state.currentTheList = data.theHoatDong || [];
          state.currentGD = data.thanhVienGiaDinh || [];
          state.currentPhien = null;
          state.canhBaoDangBoi = null;
        }
        render();
      } catch (e) { toast(e.message, true); }
    },

    chonVangLai() {
      state.mode = 'VANGLAI';
      state.currentHV = null; state.currentPhien = null;
      render();
    },

        updateVLTotal() { render(); },
    updateCheckinPreview() { render(); },

    onChangeCheDo(val) {
      state.ckCheDo = val;
      if (val === 'VE_LE|' && Number(state.ckNL || 0) + Number(state.ckTE || 0) === 0) {
        state.ckNL = 1;
      }
      render();
    },

    adjQty(field, delta, minVal, maxVal) {
      const cur = Number(state[field] || 0);
      state[field] = Math.min(maxVal, Math.max(minVal, cur + delta));
      render();
    },

        clearTu() {
      state.selectedTus = [];
      state.selectedTu = null;
      render();
    },

    removeTu(maTu) {
      state.selectedTus = (state.selectedTus || []).filter(x => x !== maTu);
      state.selectedTu = state.selectedTus[0] || null;
      render();
    },

    async clickTu(maTu) {
      const tu = state.tuDo.find(t => t.MaTu === maTu);
      if (!tu) return;
      if (tu.TrangThai === 'DangSuDung') return this.traCuu(maTu);
      if (tu.TrangThai === 'BaoTri') {
        if (confirm(`Tủ ${maTu} đang bảo trì (${tu.GhiChuBaoTri || 'chờ sửa'}). Bạn muốn mở lại về trạng thái Trống?`)) {
          const r = await fetch(`/api/veboi/tu-do/${maTu}/mo-bao-tri`, { method: 'POST' });
          const d = await r.json();
          toast(d.message || d.error, !r.ok);
          loadAllDataAndRender();
        }
        return;
      }
      if (state.mode === 'CHECKOUT') {
        state.selectedTus = [];
        state.currentPhien = null;
        state.canhBaoDangBoi = null;
        state.mode = 'VANGLAI';
      }
      if (state.mode === 'IDLE') state.mode = 'VANGLAI';
      const list = Array.isArray(state.selectedTus) ? [...state.selectedTus] : [];
      const idx = list.indexOf(maTu);
      if (idx >= 0) list.splice(idx, 1); else list.push(maTu);
      state.selectedTus = list;
      state.selectedTu = list[0] || null;
      render();
    },

    async submitCheckinHV() {
      const [cheDoVao, subVal] = (state.ckCheDo || document.getElementById('vbCheDoVao')?.value || 'VE_LE|').split('|');
      const slNL = Number(state.ckNL || 0);
      const slTE = Number(state.ckTE || 0);
      if (cheDoVao === 'VE_LE' && slNL + slTE <= 0) {
        return toast('Vui lòng chọn ít nhất 1 vé bơi!', true);
      }
      const phuongThucTT = document.getElementById('vbPhuongThucVao')?.value || state.ckPT || 'TienMat';
      const body = {
        maHV: state.currentHV.MaHV,
        maTu: (state.selectedTus && state.selectedTus[0]) || null,
        dsTu: state.selectedTus || [],
        maVongTayQR: (state.selectedTus && state.selectedTus[0]) || '',
        cheDoVao,
        maThe: cheDoVao === 'THE_BOI' ? subVal : null,
        maGoiVeLe: slNL > 0 ? 'VE_NGUOILON' : (slTE > 0 ? 'VE_TREEM' : null),
        soLuongNL: slNL,
        soLuongTE: slTE,
        soLuotTruThe: Number(state.ckLuotThe || 1),
        phuongThucTT,
        maQL: getMaQL()
      };
      const res = await fetch('/api/veboi/checkin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) return toast(data.error || 'Lỗi Check-in', true);
      let msg = data.message;
      if (data.canhBaoThe) msg += ' | ' + data.canhBaoThe;
      if (data.tichDiem?.vuaThangHang) msg += ` 🎉 THĂNG HẠNG ${data.tichDiem.hangMoi}!`;
      toast(msg);
      state._ckKey = null;
      this.resetRight();
      loadAllDataAndRender();
    },

    async submitCheckinVL() {
      const slNL = Number(state.ckNL || 0);
      const slTE = Number(state.ckTE || 0);
      if (slNL + slTE <= 0) {
        return toast('Vui lòng chọn ít nhất 1 vé bơi!', true);
      }
      const body = {
        tenKhachVangLai: document.getElementById('vbTenVL')?.value || state.ckTenVL || null,
        maTu: (state.selectedTus && state.selectedTus[0]) || null,
        dsTu: state.selectedTus || [],
        maVongTayQR: (state.selectedTus && state.selectedTus[0]) || '',
        cheDoVao: 'VE_LE',
        maGoiVeLe: slNL > 0 ? 'VE_NGUOILON' : 'VE_TREEM',
        soLuongNL: slNL,
        soLuongTE: slTE,
        phuongThucTT: document.getElementById('vbPhuongThucVL')?.value || state.ckPT || 'TienMat',
        maQL: getMaQL()
      };
      const res = await fetch('/api/veboi/checkin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) return toast(data.error || 'Lỗi Check-in', true);
      toast(`${data.message} (Thu tại quầy: ${fmt(data.tongThuTaiQuay)})`);
      state._ckKey = null;
      this.resetRight();
      loadAllDataAndRender();
    },

    async banCheo(maPhien, tenDichVu, loaiDichVu, donGia) {
      const res = await fetch(`/api/veboi/phien/${maPhien}/ban-cheo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenDichVu, loaiDichVu, donGia, soLuong: 1, maQL: getMaQL() })
      });
      const data = await res.json();
      if (!res.ok) return toast(data.error || 'Không thể ghi nhận', true);
      toast(data.message);
      state.currentPhien = data.phien;
      render();
    },
    async thuHoiBanCheo(maPhien, maPhatSinh) {
      const it = (state.currentPhien?.PhatSinh || []).find(x => x.MaPhatSinh === maPhatSinh);
      const ten = it ? it.TenDichVu : 'món này';
      const noteVi = it?.DaThanhToanBangVi ? ' (tiền sẽ tự hoàn lại vào Ví)' : '';
      if (!confirm(`Xác nhận thu hồi "${ten}" do bấm nhầm?${noteVi}`)) return;

      try {
        const res = await fetch(`/api/veboi/phien/${maPhien}/ban-cheo/${maPhatSinh}?maQL=${encodeURIComponent(getMaQL())}`, {
          method: 'DELETE'
        });
        const text = await res.text();
        let data = {};
        try { data = JSON.parse(text); } catch {
          return toast(`Server chưa nhận API xóa (HTTP ${res.status}) — hãy lưu routes-veboi.js và chạy lại node server.js!`, true);
        }
        if (!res.ok) return toast(data.error || 'Không thể thu hồi món', true);
        toast(data.message || 'Đã thu hồi món thành công!');
        state.currentPhien = data.phien;
        render();
      } catch (e) {
        toast('Lỗi kết nối khi thu hồi: ' + e.message, true);
      }
    },

    async checkout(maPhien, loaiKetThuc) {
      if (loaiKetThuc === 'MAT_KHOA' && !confirm('Xác nhận khách làm mất khóa? Hệ thống sẽ tính phí đền bù 50.000đ và chuyển tủ sang Bảo trì.')) return;
      const res = await fetch(`/api/veboi/phien/${maPhien}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loaiKetThuc, phuongThucTT: 'TienMat', maQL: getMaQL() })
      });
      const data = await res.json();
      if (!res.ok) return toast(data.error || 'Lỗi Check-out', true);
      toast(data.message);
      this.resetRight();
      loadAllDataAndRender();
    },

    async doiTu(maPhien) {
      const maTuMoi = prompt('Nhập mã tủ trống muốn đổi sang (vd: M15 hoặc F12):');
      if (!maTuMoi) return;
      const res = await fetch(`/api/veboi/phien/${maPhien}/doi-tu`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maTuMoi: maTuMoi.trim().toUpperCase(), lyDo: 'Kẹt khóa / cần kiểm tra' })
      });
      const data = await res.json();
      toast(data.message || data.error, !res.ok);
      if (res.ok) { this.resetRight(); loadAllDataAndRender(); }
    },

    async timHVBanThe(val) {
      const q = (val || document.getElementById('vbBanTheSearch')?.value || '').trim();
      if (!q) return toast('Nhập SĐT hội viên!', true);
      const res = await fetch('/api/veboi/tra-cuu?q=' + encodeURIComponent(q));
      const data = await res.json();
      if (!res.ok) return toast(data.error || 'Không tìm thấy!', true);
      if (data.mode === 'CHECKOUT') return toast('Hội viên đang trong bể, vui lòng tìm bằng SĐT khác hoặc hoàn tất phiên trước.', true);
      state.banTheHV = data.hocVien;
      state.banTheGD = data.thanhVienGiaDinh || [];
      render();
    },

    async banThe(maHV, maGoi) {
      const pt = document.getElementById('vbPTTTBanThe')?.value || 'TienMat';
      const res = await fetch('/api/veboi/ban-the', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maHV, maGoi, phuongThucTT: pt, maQL: getMaQL() })
      });
      const data = await res.json();
      if (!res.ok) return toast(data.error || 'Lỗi bán thẻ', true);
      let msg = data.message;
      if (data.tichDiem?.vuaThangHang) msg += ` 🎉 CHÚC MỪNG THĂNG HẠNG ${data.tichDiem.hangMoi}!`;
      toast(msg);
      this.timHVBanThe(state.banTheHV.SoDienThoai);
    },

    async napVi(maHV) {
      const soTien = Number(document.getElementById('vbSoTienNap')?.value || 0);
      const phuongThuc = document.getElementById('vbPTNapVi')?.value || 'TienMat';
      const res = await fetch('/api/veboi/vi/nap-tien', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maHV, soTien, phuongThuc, maQL: getMaQL() })
      });
      const data = await res.json();
      toast(data.message || data.error, !res.ok);
      if (res.ok) this.timHVBanThe(state.banTheHV.SoDienThoai);
    },

    async doiHanMuc(maHV, hienTai) {
      const v = prompt('Nhập hạn mức chi tiêu tối đa/ngày cho bé (để trống = không giới hạn):', hienTai || 30000);
      if (v === null) return;
      const res = await fetch('/api/veboi/vi/han-muc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maHV, hanMucChiTieuNgay: v.trim() ? Number(v) : null })
      });
      const data = await res.json();
      toast(data.message || data.error, !res.ok);
      if (res.ok) this.timHVBanThe(state.banTheHV.SoDienThoai);
    },

    moModalTaoNhanh() {
      const bg = document.createElement('div');
      bg.className = 'vb-modal-bg';
      bg.id = 'vbModalTaoNhanh';
      bg.innerHTML = `
        <div class="vb-modal">
          <h3 style="margin:0 0 12px;">✨ Tạo nhanh Tài khoản Thành viên (15s)</h3>
          <div style="display:flex;flex-direction:column;gap:9px;">
            <input id="tnHoTen" class="vb-input" placeholder="Họ và tên khách hàng *" />
            <input id="tnSDT" class="vb-input" placeholder="Số điện thoại (dùng đăng nhập, MK: 123456) *" />
            <input id="tnNamSinh" type="number" class="vb-input" placeholder="Năm sinh (vd: 1995)" />
            <input id="tnChuHo" class="vb-input" placeholder="Mã HV Chủ hộ (nếu thêm con vào Gia đình, vd: HV901)" />
            <input id="tnHanMuc" type="number" class="vb-input" placeholder="Hạn mức tiêu/ngày cho bé (vd: 30000)" />
          </div>
          <div style="display:flex;gap:8px;margin-top:14px;">
            <button class="vb-btn vb-btn-green" style="flex:1;justify-content:center;" onclick="VB.submitTaoNhanh()">Tạo tài khoản</button>
            <button class="vb-btn vb-btn-soft" onclick="document.getElementById('vbModalTaoNhanh').remove()">Đóng</button>
          </div>
        </div>`;
      document.body.appendChild(bg);
    },

    async submitTaoNhanh() {
      const body = {
        hoTen: document.getElementById('tnHoTen')?.value,
        soDienThoai: document.getElementById('tnSDT')?.value,
        namSinh: document.getElementById('tnNamSinh')?.value || null,
        chuHoID: document.getElementById('tnChuHo')?.value?.trim() || null,
        hanMucChiTieuNgay: document.getElementById('tnHanMuc')?.value || null
      };
      const res = await fetch('/api/veboi/tao-nhanh-thanh-vien', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) return toast(data.error || 'Lỗi tạo tài khoản', true);
      toast(data.message);
      document.getElementById('vbModalTaoNhanh')?.remove();
      if (state.activeSubTab === 'quay-tudo') this.traCuu(data.soDienThoai);
      else this.timHVBanThe(data.soDienThoai);
    }
  };

  window.addEventListener('DOMContentLoaded', () => {
    injectStyles();
    setTimeout(setupMenuAndRBAC, 80);
  });
})();
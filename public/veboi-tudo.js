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
  // PHÂN QUYỀN RBAC WHITELIST 7 MỤC & GẮN MENU QUẦY DỊCH VỤ VÀO QUANLY.HTML
  // =========================================================================
  const VB_TABS = ['quay-tudo', 'quay-banthe', 'quay-proshop', 'quay-ketca'];
  const LETAN_ALLOWED_TABS = ['quay-ketca', 'quay-proshop', 'quay-banthe', 'quay-tudo', 'kho', 'sukien', 'hoso'];
  function isLeTanRole(rawRole) {
    return String(rawRole || '').trim().toLowerCase() === 'letan';
  }
  function syncRevenueIfManager() {
    try {
      const u = getLoggedUser();
      if (!isLeTanRole(u.role || u.VaiTro) && typeof window.loadDoanhThu === 'function') {
        window.loadDoanhThu();
      }
    } catch (_) {}
  }

  function setupMenuAndRBAC() {
    const user = getLoggedUser();
    const role = user.role || user.VaiTro || 'QuanLy';
    const isLeTan = isLeTanRole(role);
    const menu = document.querySelector('.sidebar .menu');
    const main = document.querySelector('.main-content');
    if (!menu || !main) return;

    // Hiển thị đúng vai trò ở góc phải topbar (Lễ tân được bấm vào Hồ sơ & Mật khẩu cá nhân)
    const userBadge = document.getElementById('userInfo');
    if (userBadge && isLeTan) {
      userBadge.textContent = `💁 Lễ tân: ${user.name || user.username || 'Quầy dịch vụ'}`;
      userBadge.title = 'Xem Hồ sơ & Đổi mật khẩu cá nhân';
    }

    // Chèn cụm menu Quầy dịch vụ ngay sau tab Tổng quan
    if (!menu.querySelector('[data-tab="quay-tudo"]')) {
      const frag = document.createElement('div');
      frag.innerHTML = `
        <li class="kn-menu-group">Quầy dịch vụ & Tủ đồ</li>
        <li data-tab="quay-tudo" onclick="switchTab('quay-tudo', this)">🔑 Trạm QR & Sơ đồ 80 Tủ</li>
        <li data-tab="quay-banthe" onclick="switchTab('quay-banthe', this)">🎟️ Bán Thẻ bơi & Nạp Ví</li>
        <li data-tab="quay-proshop" onclick="switchTab('quay-proshop', this)">🛍️ Quầy Pro-Shop & F&B</li>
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

    // RBAC WHITELIST 7 MỤC: Nếu là Lễ tân -> CHỈ giữ đúng 7 mục được phép, ẩn sạch toàn bộ mục khác & nhóm rỗng
    if (isLeTan) {
      Array.from(menu.querySelectorAll('li[data-tab]')).forEach(li => {
        const tabKey = li.getAttribute('data-tab') || '';
        if (!LETAN_ALLOWED_TABS.includes(tabKey)) {
          li.remove();
        }
      });
      // Đổi tiêu đề nhóm "Tài chính & Kho" thành "Kho & Quà tặng" cho gọn rõ và xóa toàn bộ nhóm rỗng
      Array.from(menu.querySelectorAll('li.kn-menu-group')).forEach(g => {
        if (/tài chính/i.test(g.textContent || '')) {
          g.textContent = 'Kho & Quà tặng';
        }
        let next = g.nextElementSibling;
        let hasValidTab = false;
        while (next && !next.classList.contains('kn-menu-group')) {
          if (next.matches('li[data-tab]') && LETAN_ALLOWED_TABS.includes(next.getAttribute('data-tab') || '')) {
            hasValidTab = true;
            break;
          }
          next = next.nextElementSibling;
        }
        if (!hasValidTab) g.remove();
      });
      // Ẩn các nút/shortcut chuyển nhanh sang mục quản lý đào tạo nếu có trên topbar
      const makeupBell = document.getElementById('knQlMakeupBell');
      if (makeupBell) makeupBell.remove();
      // Ẩn ngay các section quản lý cũ tránh lóe hình
      Array.from(main.children).forEach(ch => {
        if (ch.id !== 'knVeBoiRoot' && !ch.classList.contains('topbar')) {
          ch.classList.add('kn-vb-hidden');
        }
      });
    }

    // Tạo container chứa giao diện Quầy dịch vụ
    if (!document.getElementById('knVeBoiRoot')) {
      const root = document.createElement('div');
      root.id = 'knVeBoiRoot';
      root.className = 'kn-vb-hidden';
      main.appendChild(root);
    }

    // Bọc hàm switchTab gốc của quanly.html để chuyển tab mượt mà & chặn cứng ngoài whitelist 7 mục đối với Lễ tân
    const origSwitchTab = window.switchTab;
    window.switchTab = function (tabName, el) {
      const curUser = getLoggedUser();
      const curIsLeTan = isLeTanRole(curUser.role || curUser.VaiTro);
      if (curIsLeTan && !LETAN_ALLOWED_TABS.includes(tabName)) {
        tabName = 'quay-ketca';
        el = null;
      }

      const root = document.getElementById('knVeBoiRoot');
      const isVbTab = VB_TABS.includes(tabName);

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
          'quay-proshop': 'Quầy Pro-Shop, F&B & Kho Cho thuê',
          'quay-ketca': 'Đối soát két ca & Quỹ cọc tạm giữ hôm nay'
        };
        const titleEl = document.getElementById('pageTitle');
        if (titleEl) titleEl.textContent = titles[tabName] || 'Quầy dịch vụ';

        state.activeSubTab = tabName;
        loadAllDataAndRender();
        if (tabName === 'quay-tudo' && state.mode === 'CHECKOUT' && state.currentPhien) { window.knSyncLockerAfterProShop && window.knSyncLockerAfterProShop(); }
      } else {
        // Khôi phục giao diện tab cũ (chỉ áp dụng cho Quản lý)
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
    if (isLeTan) {
      setTimeout(() => window.switchTab('quay-tudo'), 60);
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
        if (typeof window.setConnStatus === 'function') window.setConnStatus(true);
      } else if (typeof window.setConnStatus === 'function') {
        window.setConnStatus(false);
      }
      if (r2.ok && Array.isArray(d2)) state.goiVe = d2;
      if (Array.isArray(d3)) state.nhatKy = d3;
    } catch (e) {
      if (typeof window.setConnStatus === 'function') window.setConnStatus(false);
      toast('Lỗi tải dữ liệu quầy: ' + e.message, true);
    }
    render();
  }

  function render() {
    const root = document.getElementById('knVeBoiRoot');
    if (!root) return;
    if (state.activeSubTab === 'quay-tudo') root.innerHTML = renderTabTuDo();
    else if (state.activeSubTab === 'quay-banthe') root.innerHTML = renderTabBanThe();
    else if (state.activeSubTab === 'quay-proshop') { if (window.ProShop) window.ProShop.render(root); return; }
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
          <button type="button" class="vb-btn" style="background:#0f2942;color:#fff;" onclick="window.knOpenVbCam()">📷 Quét Camera</button>
          <button class="vb-btn vb-btn-amber" onclick="VB.chonVangLai()">🚶 Khách vãng lai</button>
          <button type="button" class="vb-btn vb-btn-soft" onclick="window.knOpenQrTu()">🪪 QR Tủ</button>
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
    const isBacTroLen = ['Bac', 'Vang', 'VIP', 'KimCuong'].includes(hv.HangThanhVien);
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
        <div style="font-weight:800;font-size:12.5px;color:#0369a1;margin-bottom:8px;">🛒 Dịch vụ phát sinh theo vòng (Tự trừ Ví hoặc ghi sổ)</div>
        <div style="background:#fff;border-radius:8px;padding:8px;border:1px solid #e2e8f0;">${itemsHtml}<button type="button" onclick="window.ProShop && window.ProShop.openForPhien(${ph.MaPhien})" style="width:100%;margin-top:8px;padding:7px 10px;border-radius:9px;border:1.5px dashed #0284c7;background:#f0f9ff;color:#0369a1;font-weight:700;font-size:12.5px;cursor:pointer;">🛍️ Mở Quầy Pro-Shop chọn món (F&B / Đồ bơi / Cho thuê)</button></div>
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
  window.knChonGoiBanThe = function (maGoi, tenGoi) {
    state.selectedGoiBan = maGoi;
    if (state.banTheHV) return window.VB.banThe(state.banTheHV.MaHV, maGoi);
    render();
    toast('Đã chọn "' + tenGoi + '" — Nhập SĐT hội viên ở ô trên để xuất thẻ!');
    const inp = document.getElementById('vbBanTheSearch');
    if (inp) { inp.focus(); inp.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  };

  function renderTabBanThe() {
/*KN_HV_DIR_TAB_START*/
    const _subNav = renderBanTheSubNav();
    if (state.banTheSubView === 'danhsach') return _subNav + renderBanTheDanhSachHV();
/*KN_HV_DIR_TAB_END*/
    const hv = state.banTheHV;
    const goiBan = state.goiVe.filter(g => g.NhomVe !== 'VeLuotNgay');
    const goiLuot = state.goiVe.filter(g => g.NhomVe === 'VeLuotNgay');

    const cardHtml = (g) => {
      const isLuot = !!g.SoLuot;
      const isVip = !isLuot && (Number(g.ThoiHanNgay || 0) >= 180 || /năm|vip|gia đình/i.test(g.TenGoi || ''));
      const isSel = state.selectedGoiBan === g.MaGoi;
      const bg = isVip
        ? 'linear-gradient(135deg,#0b192c 0%,#1e293b 100%)'
        : (!isLuot ? 'linear-gradient(135deg,#0f2942 0%,#1d4e78 100%)' : '#ffffff');
      const dark = !isLuot;
      const bd = isSel ? '2.5px solid #0284c7' : (isVip ? '1.5px solid #ca8a04' : (dark ? '1.5px solid #1e3a5f' : '1.5px solid #cbd5e1'));
      const badgeText = isVip ? '★ Ưu đãi nhất' : (!isLuot ? 'Không giới hạn' : 'Thẻ theo lượt');
      const badgeCss = isVip
        ? 'background:rgba(234,179,8,.18);color:#fde047;border:1px solid rgba(234,179,8,.4);'
        : (dark ? 'background:rgba(255,255,255,.14);color:#e0f2fe;' : 'background:#e0f2fe;color:#0369a1;');
      const perUnit = isLuot && g.DonGia ? ('~' + Math.round(g.DonGia / g.SoLuot).toLocaleString('vi-VN') + ' đ/lượt') : '';
      const btnCss = isVip
        ? 'background:#eab308;color:#0f172a;border:none;'
        : (dark ? 'background:#ffffff;color:#0f2942;border:none;' : 'background:#0f2942;color:#ffffff;border:none;');

      return `
        <div onclick="window.knChonGoiBanThe('${g.MaGoi}', '${esc(g.TenGoi).replace(/'/g, '')}')" style="background:${bg};color:${dark ? '#f8fafc' : '#0f172a'};border:${bd};border-radius:16px;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;cursor:pointer;position:relative;box-shadow:${isSel ? '0 0 0 4px rgba(2,132,199,.18)' : '0 4px 14px rgba(15,41,66,.07)'};transition:.15s;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <span style="font-size:10.5px;font-weight:800;letter-spacing:.7px;opacity:${dark ? '.72' : '.55'};">KÌNH NGƯ • SWIM PASS</span>
              <span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;${badgeCss}">${isSel ? '✓ Đang chọn' : badgeText}</span>
            </div>
            <div style="font-weight:800;font-size:16px;margin-top:10px;line-height:1.3;">${esc(g.TenGoi)}</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;font-size:11.5px;opacity:${dark ? '.88' : '.8'};">
              <span style="padding:3px 8px;border-radius:6px;background:${dark ? 'rgba(255,255,255,.1)' : '#f1f5f9'};">Hạn ${g.ThoiHanNgay} ngày</span>
              <span style="padding:3px 8px;border-radius:6px;background:${dark ? 'rgba(255,255,255,.1)' : '#f1f5f9'};">${g.SoLuot ? (g.SoLuot + ' lượt bơi') : 'Bơi không giới hạn'}</span>
              ${g.SoNgayBaoLuuToiDa ? `<span style="padding:3px 8px;border-radius:6px;background:${dark ? 'rgba(255,255,255,.1)' : '#f1f5f9'};">Bảo lưu ${g.SoNgayBaoLuuToiDa} ngày</span>` : ''}
              ${perUnit ? `<span style="padding:3px 8px;border-radius:6px;background:#ecfdf5;color:#047857;font-weight:700;">${perUnit}</span>` : ''}
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px dashed ${dark ? 'rgba(255,255,255,.22)' : '#e2e8f0'};">
            <b style="font-size:18px;color:${isVip ? '#fde047' : (dark ? '#ffffff' : '#0f2942')};">${fmt(g.DonGia)}</b>
            <button type="button" class="vb-btn" style="${btnCss}padding:7px 13px;font-weight:700;" onclick="event.stopPropagation();window.knChonGoiBanThe('${g.MaGoi}', '${esc(g.TenGoi).replace(/'/g, '')}')">${hv ? 'Chọn gói này' : 'Chọn gói'}</button>
          </div>
        </div>
      `;
    };

    const luotBar = goiLuot.length ? `
      <div class="vb-card" style="margin-top:14px;background:#f8fafc;border:1px solid #e2e8f0;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;">
            <span style="font-weight:800;font-size:13.5px;color:#0f2942;">🎟️ Vé lượt ngày (Bán tại Trạm QR):</span>
            ${goiLuot.map(g => `<span style="background:#fff;border:1px solid #cbd5e1;border-radius:999px;padding:5px 12px;font-size:12.5px;"><b>${esc(g.TenGoi)}:</b> <span style="color:#0284c7;font-weight:800;">${fmt(g.DonGia)}</span></span>`).join('')}
          </div>
          <button type="button" class="vb-btn vb-btn-soft" onclick="window.switchTab && window.switchTab('quay-tudo', document.querySelector('[data-tab=\'quay-tudo\']'))">Mở Trạm QR bán vé lượt →</button>
        </div>
      </div>
    ` : '';

    const cardsBlock = `
      <div class="vb-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
          ${hv ? `
            <div>
              <div style="font-weight:800;font-size:16px;color:#0f2942;">${esc(hv.HoTen)} — <span style="color:#0284c7;">${esc(hv.TenHang)}</span></div>
              <div style="font-size:12.5px;color:#64748b;">Điểm tích lũy: <b>${hv.DiemTichLuy}</b> • Ví: <b>${hv.DaKichHoatVi ? fmt(hv.SoDuVi) : 'Chưa kích hoạt'}</b> <button type="button" class="vb-btn vb-btn-soft" style="padding:3px 9px;font-size:11.5px;margin-left:6px;" data-hv="${esc(hv.MaHV)}" onclick="VB.moLichSuThe(this.dataset.hv)">🎫 Lịch sử thẻ</button></div>
            </div>
            <select id="vbPTTTBanThe" class="vb-input" style="max-width:190px;flex:none;">
              <option value="TienMat">💵 Tiền mặt</option>
              <option value="ChuyenKhoan">🏦 Chuyển khoản</option>
              ${hv.DaKichHoatVi ? '<option value="ViTraTruoc">💳 Ví trả trước</option>' : ''}
            </select>
          ` : `
            <div>
              <div style="font-weight:800;font-size:15.5px;color:#0f2942;">Danh mục Thẻ bơi tự do (${goiBan.length} gói thẻ)</div>
              <div style="font-size:12.5px;color:#64748b;">Bấm chọn gói thẻ hoặc nhập SĐT hội viên ở trên (vd: <b>0905333444</b>, <b>0905111222</b>) để xuất thẻ & nạp Ví.</div>
            </div>
          `}
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(${hv ? '245px' : '270px'},1fr));gap:14px;">
          ${goiBan.map(cardHtml).join('')}
        </div>
      </div>
    `;

    return `${_subNav}
      <div class="vb-card" style="margin-bottom:14px;">
        <div class="vb-scan-bar" style="margin-bottom:0;">
          <input id="vbBanTheSearch" class="vb-input" placeholder="Nhập SĐT hội viên cần mua Thẻ bơi / Kích hoạt Ví (vd: 0905333444)..."
                 onkeydown="if(event.key==='Enter') VB.timHVBanThe()" />
          <button class="vb-btn vb-btn-primary" onclick="VB.timHVBanThe()">🔍 Chọn hội viên</button>
          <button class="vb-btn vb-btn-soft" onclick="VB.setBanTheView('danhsach')">📋 Danh sách HV</button>
          <button class="vb-btn vb-btn-green" onclick="VB.moModalTaoNhanh()">+ Tạo nhanh TV / Thêm thành viên gia đình</button>
        </div>
      </div>

      ${hv ? `
        <div class="vb-grid-2">
          ${cardsBlock}
          <div style="display:flex;flex-direction:column;gap:14px;">
            <div class="vb-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;"><div style="font-weight:800;font-size:15px;">💳 Kích hoạt & Nạp Ví trả trước (Opt-in)</div><button type="button" class="vb-btn vb-btn-soft" style="padding:5px 10px;font-size:12px;" onclick="VB.moLichSuVi('${hv.MaHV}')">📜 Sao kê Ví</button></div>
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
      ` : cardsBlock}
      ${luotBar}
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
  window.knSyncLockerAfterProShop = function (qOverride) {
    clearTimeout(window._knSyncT);
    window._knSyncT = setTimeout(() => {
      const q = qOverride || (state.currentPhien && (state.currentPhien.MaVongTayQR || state.currentPhien.MaTu));
      if (q && window.VB && typeof window.VB.traCuu === 'function') window.VB.traCuu(q);
    }, 120);
  };

  /*KN_VB_CAM_START*/
  let _vbCam = null, _vbCamOn = false;
  function _vbLoadQrLib() {
    return new Promise((res, rej) => {
      if (window.Html5Qrcode) return res(window.Html5Qrcode);
      const sc = document.createElement('script');
      sc.src = 'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js';
      sc.onload = () => res(window.Html5Qrcode);
      sc.onerror = () => rej(new Error('Không tải được thư viện camera QR.'));
      document.head.appendChild(sc);
    });
  }
  function _vbBeep() {
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ac.createOscillator(), g = ac.createGain();
      osc.type = 'sine'; osc.frequency.value = 1100; g.gain.value = 0.08;
      osc.connect(g); g.connect(ac.destination); osc.start();
      setTimeout(() => { osc.stop(); ac.close(); }, 110);
    } catch (_) {}
  }
  function _vbParseQr(raw) {
    const t = String(raw || '').trim();
    if (!t) return '';
    if (t.startsWith('{') && t.endsWith('}')) {
      try {
        const o = JSON.parse(t);
        const v = o.MaVongTayQR || o.maVongTayQR || o.MaTu || o.maTu || o.SoDienThoai || o.soDienThoai || o.sdt || o.MaHV || o.maHV || o.code || o.id;
        if (v) return String(v).trim();
      } catch (_) {}
    }
    const p = t.match(/\b0\d{9}\b/); if (p) return p[0];
    const hv = t.match(/\bHV\d+\b/i); if (hv) return hv[0].toUpperCase();
    const tu = t.match(/\b(?:[MF]\d{2}|VT\d{2})\b/i); if (tu && t.length < 40) return tu[0].toUpperCase();
    return t;
  }
  window.knCloseVbCam = async function () {
    if (_vbCam) {
      try { if (_vbCamOn) await _vbCam.stop(); await _vbCam.clear(); } catch (_) {}
      _vbCam = null;
    }
    _vbCamOn = false;
    const bd = document.getElementById('knVbCamBackdrop');
    if (bd) bd.style.display = 'none';
  };
  async function _vbApplyScanned(rawText) {
    _vbBeep();
    await window.knCloseVbCam();
    const code = _vbParseQr(rawText);
    if (!code) return toast('Mã QR trống hoặc không hợp lệ!', true);
    const inp = document.getElementById('vbScanInput');
    if (inp) inp.value = code;
    if (window.VB && typeof window.VB.traCuu === 'function') window.VB.traCuu(code);
  }
  window.knScanVbFile = async function (inp) {
    const file = inp && inp.files && inp.files[0];
    if (!file) return;
    const st = document.getElementById('knVbCamSt');
    if (st) st.textContent = 'Đang đọc mã QR từ ảnh...';
    try {
      await _vbLoadQrLib();
      let tmp = document.getElementById('knVbCamTmp');
      if (!tmp) { tmp = document.createElement('div'); tmp.id = 'knVbCamTmp'; tmp.style.display = 'none'; document.body.appendChild(tmp); }
      const r = new window.Html5Qrcode('knVbCamTmp');
      const txt = await r.scanFile(file, true);
      try { r.clear(); } catch (_) {}
      inp.value = '';
      await _vbApplyScanned(txt);
    } catch (e) {
      inp.value = '';
      if (st) st.textContent = 'Không tìm thấy mã QR trong ảnh này.';
    }
  };
  window.knOpenVbCam = async function () {
    let bd = document.getElementById('knVbCamBackdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'knVbCamBackdrop';
      bd.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.62);backdrop-filter:blur(4px);z-index:10050;display:none;align-items:center;justify-content:center;padding:16px;';
      bd.onclick = (e) => { if (e.target === bd) window.knCloseVbCam(); };
      bd.innerHTML =
        '<div style="width:100%;max-width:430px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.28);">' +
          '<div style="background:#0f2942;color:#fff;padding:13px 16px;display:flex;justify-content:space-between;align-items:center;">' +
            '<b style="font-size:15px;">📷 Quét QR Vòng tay / Hội viên</b>' +
            '<button type="button" onclick="window.knCloseVbCam()" style="background:rgba(255,255,255,.15);border:none;color:#fff;width:28px;height:28px;border-radius:8px;cursor:pointer;font-weight:700;">✕</button>' +
          '</div>' +
          '<div style="padding:14px;">' +
            '<div id="knVbCamHost" style="width:100%;min-height:240px;background:#0f172a;border-radius:12px;overflow:hidden;"></div>' +
            '<div id="knVbCamSt" style="margin-top:10px;font-size:12.5px;color:#475569;text-align:center;">Đang khởi động camera...</div>' +
            '<div style="display:flex;gap:8px;margin-top:12px;">' +
              '<label style="flex:1;text-align:center;padding:9px 12px;border-radius:10px;background:#f1f5f9;color:#0f2942;font-weight:700;font-size:13px;cursor:pointer;border:1px solid #cbd5e1;">🖼️ Quét từ ảnh QR<input type="file" accept="image/*" style="display:none;" onchange="window.knScanVbFile(this)"/></label>' +
              '<button type="button" onclick="window.knCloseVbCam()" style="padding:9px 16px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-weight:700;font-size:13px;cursor:pointer;">Đóng</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      document.body.appendChild(bd);
    }
    bd.style.display = 'flex';
    const st = document.getElementById('knVbCamSt');
    if (st) st.textContent = 'Đang mở camera — đưa mã QR vào giữa khung...';
    try {
      await _vbLoadQrLib();
      if (_vbCam) { try { if (_vbCamOn) await _vbCam.stop(); await _vbCam.clear(); } catch (_) {} }
      _vbCam = new window.Html5Qrcode('knVbCamHost');
      let done = false;
      const cfg = { fps: 10, qrbox: { width: 210, height: 210 } };
      const ok = (txt) => { if (done) return; done = true; _vbApplyScanned(txt); };
      try { await _vbCam.start({ facingMode: 'environment' }, cfg, ok, () => {}); }
      catch (_) { await _vbCam.start({ facingMode: 'user' }, cfg, ok, () => {}); }
      _vbCamOn = true;
    } catch (e) {
      if (st) st.textContent = 'Không mở được camera (' + (e.message || 'chưa cấp quyền / thiếu webcam') + '). Bạn có thể dùng nút Quét từ ảnh QR bên dưới.';
    }
  };
/*KN_VB_CAM_END*/

  /*KN_QR_TU_START*/

  let _qtTab = 'Nam', _qtKw = '', _qtSel = null;
  function _qtLib() {
    return new Promise((res, rej) => {
      if (window.qrcode) return res(window.qrcode);
      const sc = document.createElement('script');
      sc.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js';
      sc.onload = () => res(window.qrcode);
      sc.onerror = () => rej(new Error('Khong tai duoc lib QR'));
      document.head.appendChild(sc);
    });
  }
  function _qtAll() {
    const out = [], nk = (k, m) => (/vong|tr\u01a1n|tron/i.test(k) || /^VT/i.test(m)) ? 'VongTron' : ((/n[\u1eef\u01b0u]/i.test(k) || /^F/i.test(m)) ? 'Nu' : 'Nam');
    (state.tuDo || []).forEach(t => out.push({ ma: String(t.MaTu || ''), qr: String(t.MaVongTayQR || t.MaTu || ''), khu: nk(String(t.KhuVuc || ''), String(t.MaTu || '')), st: String(t.TrangThai || 'Trong') }));
    (state.vongTron || []).forEach(v => { const m = String(v.MaVong || v.MaTu || v.MaVongTayQR || ''); if (m && !out.some(x => x.ma === m)) out.push({ ma: m, qr: String(v.MaVongTayQR || m), khu: 'VongTron', st: String(v.TrangThai || 'Trong') }); });
    return out;
  }
  function _qtList() {
    const kw = _qtKw.trim().toLowerCase();
    return _qtAll().filter(x => (_qtTab === 'ALL' || x.khu === _qtTab) && (!kw || x.ma.toLowerCase().includes(kw) || x.qr.toLowerCase().includes(kw)));
  }
  function _qtImg(text, sz) {
    if (!window.qrcode) return 'https://api.qrserver.com/v1/create-qr-code/?size=' + sz + 'x' + sz + '&margin=6&data=' + encodeURIComponent(text);
    const q = window.qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(), p = 10, c = Math.max(2, Math.floor((sz - p * 2) / n)), d = c * n + p * 2;
    const cv = document.createElement('canvas'); cv.width = d; cv.height = d;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, d, d); g.fillStyle = '#0f2942';
    for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (q.isDark(r, col)) g.fillRect(p + col * c, p + r * c, c, c);
    return cv.toDataURL('image/png');
  }
  function _qtPng(it) {
    const cv = document.createElement('canvas'); cv.width = 300; cv.height = 370;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 300, 370);
    g.strokeStyle = '#cbd5e1'; g.lineWidth = 4; g.strokeRect(4, 4, 292, 362);
    g.fillStyle = '#0f2942'; g.fillRect(4, 4, 292, 46);
    g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.fillText('K\u00ccNH NG\u01af HU\u1ebe \u2022 QR V\u00d2NG TAY', 150, 32);
    if (window.qrcode) {
      const q = window.qrcode(0, 'M'); q.addData(it.qr); q.make();
      const n = q.getModuleCount(), c = Math.floor(210 / n), o = Math.floor((300 - n * c) / 2);
      g.fillStyle = '#0f2942';
      for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (q.isDark(r, col)) g.fillRect(o + col * c, 66 + r * c, c, c);
    }
    g.fillStyle = '#0f2942'; g.font = 'bold 26px sans-serif'; g.fillText(it.ma, 150, 318);
    g.fillStyle = '#64748b'; g.font = '13px monospace'; g.fillText(it.qr, 150, 344);
    return cv.toDataURL('image/png');
  }
  window.knQrTuDown = function () {
    const it = _qtAll().find(x => x.ma === _qtSel); if (!it) return;
    const a = document.createElement('a'); a.href = window.qrcode ? _qtPng(it) : _qtImg(it.qr, 240); a.download = 'QR_' + it.ma + '.png'; a.click();
  };
  window.knQrTuPrint = function (one) {
    const list = one ? _qtAll().filter(x => x.ma === _qtSel) : _qtList();
    if (!list.length) return toast('Kh\u00f4ng c\u00f3 t\u1ee7 n\u00e0o \u0111\u1ec3 in!', true);
    const w = window.open('', '_blank', 'width=820,height=640');
    if (!w) return toast('Tr\u00ecnh duy\u1ec7t \u0111ang ch\u1eb7n c\u1eeda s\u1ed5 in.', true);
    const html = list.map(it => '<div style="border:1px solid #cbd5e1;border-radius:10px;padding:10px;text-align:center;break-inside:avoid;"><div style="font-size:10px;font-weight:800;color:#0f2942;">K\u00ccNH NG\u01af HU\u1ebe</div><img src="' + _qtImg(it.qr, 150) + '" style="width:128px;height:128px;margin:6px auto;display:block;"/><div style="font-size:16px;font-weight:800;color:#0f2942;">' + esc(it.ma) + '</div><div style="font-size:10.5px;color:#64748b;font-family:monospace;">' + esc(it.qr) + '</div></div>').join('');
    w.document.write('<html><head><title>In tem QR T\u1ee7</title><style>@page{margin:10mm}body{font-family:system-ui,sans-serif;margin:0;padding:12px}.g{display:grid;grid-template-columns:repeat(' + (one ? 1 : 4) + ',1fr);gap:10px;max-width:' + (one ? '220px' : '100%') + ';margin:auto}</style></head><body><div class="g">' + html + '</div><scr' + 'ipt>window.onload=function(){setTimeout(function(){window.print();},180);}</scr' + 'ipt></body></html>');
    w.document.close();
  };
  function _qtRender() {
    const list = _qtList(), all = _qtAll(), hasVT = all.some(x => x.khu === 'VongTron');
    if (!_qtSel || !list.some(x => x.ma === _qtSel)) _qtSel = list[0] ? list[0].ma : null;
    const cur = list.find(x => x.ma === _qtSel);
    const tb = document.getElementById('knQrTuTabs');
    if (tb) {
      const ts = [['Nam', 'T\u1ee7 Nam'], ['Nu', 'T\u1ee7 N\u1eef'], ...(hasVT ? [['VongTron', 'V\u00f2ng tr\u01a1n']] : []), ['ALL', 'T\u1ea5t c\u1ea3']];
      tb.innerHTML = ts.map(([k, l]) => '<button type="button" data-k="' + k + '" style="padding:5px 11px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid ' + (_qtTab === k ? '#0f2942' : '#cbd5e1') + ';background:' + (_qtTab === k ? '#0f2942' : '#fff') + ';color:' + (_qtTab === k ? '#fff' : '#334155') + ';">' + l + '</button>').join('');
      tb.querySelectorAll('button').forEach(b => { b.onclick = () => { _qtTab = b.dataset.k; _qtRender(); }; });
    }
    const gr = document.getElementById('knQrTuGrid');
    if (gr) {
      gr.innerHTML = list.length ? list.map(it => {
        const act = it.ma === _qtSel, busy = it.st !== 'Trong';
        return '<button type="button" data-m="' + esc(it.ma) + '" style="padding:7px 4px;border-radius:9px;cursor:pointer;font-weight:800;font-size:12.5px;display:flex;align-items:center;justify-content:center;gap:5px;border:1.5px solid ' + (act ? '#0284c7' : '#e2e8f0') + ';background:' + (act ? '#e0f2fe' : '#fff') + ';color:#0f2942;"><span style="width:7px;height:7px;border-radius:50%;background:' + (busy ? '#f59e0b' : '#10b981') + ';"></span>' + esc(it.ma) + '</button>';
      }).join('') : '<div style="grid-column:1/-1;text-align:center;color:#94a3b8;padding:24px;font-size:13px;">Kh\u00f4ng t\u00ecm th\u1ea5y t\u1ee7 ph\u00f9 h\u1ee3p.</div>';
      gr.querySelectorAll('button').forEach(b => { b.onclick = () => { _qtSel = b.dataset.m; _qtRender(); }; });
    }
    const pv = document.getElementById('knQrTuPreview');
    if (pv) {
      if (!cur) { pv.innerHTML = '<div style="color:#94a3b8;font-size:13px;padding:30px 10px;">Ch\u1ecdn 1 t\u1ee7 b\u00ean tr\u00e1i \u0111\u1ec3 xem m\u00e3 QR.</div>'; return; }
      const lb = cur.khu === 'Nu' ? 'Khu N\u1eef' : (cur.khu === 'VongTron' ? 'V\u00f2ng tr\u01a1n' : 'Khu Nam');
      pv.innerHTML = '<div style="border:1.5px solid #e2e8f0;border-radius:14px;padding:14px;background:#fff;width:100%;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><span style="font-size:10.5px;font-weight:800;color:#64748b;">K\u00ccNH NG\u01af HU\u1ebe</span><span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:#f1f5f9;color:#0f2942;">' + lb + '</span></div><img src="' + _qtImg(cur.qr, 196) + '" style="width:176px;height:176px;margin:4px auto;display:block;border-radius:8px;"/><div style="font-size:20px;font-weight:800;color:#0f2942;margin-top:6px;">T\u1ee7 ' + esc(cur.ma) + '</div><div style="font-size:11.5px;color:#64748b;font-family:monospace;margin-top:2px;">' + esc(cur.qr) + '</div></div><div style="display:flex;gap:8px;width:100%;margin-top:10px;"><button type="button" onclick="window.knQrTuDown()" style="flex:1;padding:8px 10px;border-radius:9px;border:none;background:#0f2942;color:#fff;font-weight:700;font-size:12.5px;cursor:pointer;">\u2B07\uFE0F T\u1ea3i PNG</button><button type="button" onclick="window.knQrTuPrint(true)" style="flex:1;padding:8px 10px;border-radius:9px;border:1px solid #cbd5e1;background:#fff;color:#0f2942;font-weight:700;font-size:12.5px;cursor:pointer;">\u{1F5A8}\uFE0F In tem</button></div>';
    }
  }
  window.knCloseQrTu = function () { const b = document.getElementById('knQrTuBackdrop'); if (b) b.style.display = 'none'; };
  window.knOpenQrTu = async function () {
    let bd = document.getElementById('knQrTuBackdrop');
    if (!bd) {
      bd = document.createElement('div'); bd.id = 'knQrTuBackdrop';
      bd.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);backdrop-filter:blur(3px);z-index:10040;display:none;align-items:center;justify-content:center;padding:14px;';
      bd.onclick = e => { if (e.target === bd) window.knCloseQrTu(); };
      bd.innerHTML = '<div style="width:100%;max-width:740px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.25);"><div style="background:#0f2942;color:#fff;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;"><b style="font-size:14.5px;">\u{1FAAA} Xem & In m\u00e3 QR T\u1ee7 / V\u00f2ng tay</b><button type="button" onclick="window.knCloseQrTu()" style="background:rgba(255,255,255,.15);border:none;color:#fff;width:28px;height:28px;border-radius:8px;cursor:pointer;font-weight:700;">\u2715</button></div><div style="padding:12px 16px;border-bottom:1px solid #e2e8f0;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;background:#f8fafc;"><div id="knQrTuTabs" style="display:flex;gap:6px;flex-wrap:wrap;"></div><div style="display:flex;gap:6px;align-items:center;"><input id="knQrTuKw" type="text" placeholder="T\u00ecm M01, F08..." style="padding:5px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12.5px;width:130px;outline:none;"/><button type="button" onclick="window.knQrTuPrint(false)" style="padding:6px 11px;border-radius:8px;border:none;background:#0284c7;color:#fff;font-weight:700;font-size:12px;cursor:pointer;">\u{1F5A8}\uFE0F In c\u1ea3 nh\u00f3m</button></div></div><div style="display:grid;grid-template-columns:1fr 250px;gap:14px;padding:14px 16px;max-height:420px;"><div id="knQrTuGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(66px,1fr));gap:7px;overflow-y:auto;align-content:start;padding-right:4px;"></div><div id="knQrTuPreview" style="display:flex;flex-direction:column;align-items:center;text-align:center;justify-content:center;background:#f8fafc;border-radius:14px;padding:12px;"></div></div></div>';
      document.body.appendChild(bd);
      bd.querySelector('#knQrTuKw').oninput = e => { _qtKw = e.target.value || ''; _qtRender(); };
    }
    bd.style.display = 'flex';
    try { await _qtLib(); } catch (_) {}
    _qtRender();
  };

/*KN_QR_TU_END*/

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
      syncRevenueIfManager();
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
      syncRevenueIfManager();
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
      syncRevenueIfManager();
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
      this.timHVBanThe(state.banTheHV.SoDienThoai || state.banTheHV.MaHV);
      syncRevenueIfManager();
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


/*KN_HV_DIR_START*/
function fmtDateVN(d) { if (!d) return '--'; const x = new Date(d); return isNaN(x) ? '--' : x.toLocaleDateString('vi-VN'); }
  function renderBanTheSubNav() {
    const view = state.banTheSubView || 'banthe';
    const total = state.dsHoiVienStats ? state.dsHoiVienStats.total : null;
    const act = 'background:#0f2942;color:#fff;border:1px solid #0f2942;', idle = 'background:#fff;color:#334155;border:1px solid #cbd5e1;';
    return `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      <button type="button" class="vb-btn" style="${view !== 'danhsach' ? act : idle}" onclick="VB.setBanTheView('banthe')">\uD83C\uDFAB B\u00e1n g\u00f3i th\u1ebb &amp; N\u1ea1p V\u00ed</button>
      <button type="button" class="vb-btn" style="${view === 'danhsach' ? act : idle}" onclick="VB.setBanTheView('danhsach')">\uD83D\uDC65 Danh s\u00e1ch H\u1ed9i vi\u00ean &amp; Th\u1ebb${total !== null ? ' (' + total + ')' : ''}</button>
    </div>`;
  }
  function getFilteredHvDir() {
    const q = String(state.dsHoiVienQuery || '').trim().toLowerCase(), f = state.dsHoiVienFilter || 'ALL';
    return (state.dsHoiVien || []).filter(x => {
      if (f === 'CO_THE_VI' && !(x.soTheHoatDong > 0 || x.DaKichHoatVi)) return false;
      if (f === 'CO_THE' && !(x.soTheHoatDong > 0)) return false;
      if (f === 'CO_VI' && !x.DaKichHoatVi) return false;
      if (f === 'HOC_VIEN_LOP' && !x.laHocVienLop) return false;
      if (f === 'BOI_TU_DO' && !x.laBoiTuDo) return false;
      if (f === 'TAI_KHOAN_MOI' && !x.laTaiKhoanMoi) return false;
      if (f === 'CHUA_THE' && x.soTheHoatDong > 0) return false;
      if (q && !(x.HoTen + ' ' + x.SoDienThoai + ' ' + x.MaHV).toLowerCase().includes(q)) return false;
      return true;
    });
  }
  function renderHvDirTableHtml() {
    if (state.dsHoiVienLoading) return '<div style="padding:28px;text-align:center;color:#64748b;">\u0110ang t\u1ea3i danh s\u00e1ch h\u1ed9i vi\u00ean &amp; th\u1ebb b\u01a1i...</div>';
    const list = getFilteredHvDir();
    if (!list.length) return '<div style="padding:28px;text-align:center;color:#64748b;">Kh\u00f4ng c\u00f3 h\u1ed9i vi\u00ean n\u00e0o kh\u1edbp b\u1ed9 l\u1ecdc hi\u1ec7n t\u1ea1i.</div>';
    const hangBadge = h => {
      const m = { VIP: 'background:#ede9fe;color:#6d28d9;', KimCuong: 'background:#ede9fe;color:#6d28d9;', Vang: 'background:#fef3c7;color:#b45309;', Bac: 'background:#e2e8f0;color:#334155;' };
      return '<span class="vb-badge" style="' + (m[h] || 'background:#e0f2fe;color:#0369a1;') + '">' + esc(h || 'ThanhVien') + '</span>';
    };
    const roleTags = hv => {
      const tags = [];
      if (hv.laHocVienLop) tags.push('<span style="background:#eef2ff;color:#4338ca;border:1px solid #c7d2fe;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:700;">\uD83C\uDFCA H\u1ecdc vi\u00ean l\u1edbp' + (hv.soKhoaHoc > 1 ? (' (' + hv.soKhoaHoc + ')') : '') + '</span>');
      if (hv.laBoiTuDo) tags.push('<span style="background:#ecfeff;color:#0e7490;border:1px solid #a5f3fc;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:700;">\uD83C\uDF9F B\u01a1i t\u1ef1 do</span>');
      if (hv.laTaiKhoanMoi) tags.push('<span style="background:#f1f5f9;color:#64748b;border:1px solid #e2e8f0;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:600;">\uD83C\uDD95 T\u00e0i kho\u1ea3n m\u1edbi</span>');
      return '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">' + tags.join('') + '</div>';
    };
    return `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:13px;">
      <thead><tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;text-align:left;color:#475569;">
        <th style="padding:10px 12px;">H\u1ed9i vi\u00ean &amp; Ph\u00e2n lo\u1ea1i</th><th style="padding:10px 12px;">H\u1ea1ng &amp; \u0110i\u1ec3m</th>
        <th style="padding:10px 12px;">Th\u1ebb Swim Pass \u0111ang ho\u1ea1t \u0111\u1ed9ng</th><th style="padding:10px 12px;">V\u00ed tr\u1ea3 tr\u01b0\u1edbc</th>
        <th style="padding:10px 12px;text-align:right;">Thao t\u00e1c</th>
      </tr></thead>
      <tbody>${list.map(hv => {
        const cardsHtml = (hv.theList && hv.theList.length)
          ? hv.theList.map(t => {
              const luotTxt = (t.SoLuotConLai != null) ? ('C\u00f2n <b>' + t.SoLuotConLai + '</b>/' + (t.SoLuotBanDau || t.SoLuotConLai) + ' l\u01b0\u1ee3t') : 'Kh\u00f4ng gi\u1edbi h\u1ea1n';
              return '<div data-hv="' + esc(hv.MaHV) + '" data-the="' + esc(t.MaThe) + '" onclick="VB.moLichSuThe(this.dataset.hv,this.dataset.the)" title="B\u1ea5m xem l\u1ecbch s\u1eed s\u1eed d\u1ee5ng th\u1ebb n\u00e0y" style="margin-bottom:4px;padding:5px 8px;border-radius:8px;background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;font-size:12px;cursor:pointer;"><b>' + esc(t.TenGoi) + '</b> \u2022 ' + luotTxt + ' \u2022 HSD: ' + fmtDateVN(t.NgayHetHan) + '</div>';
            }).join('')
          : '<span style="color:#94a3b8;font-size:12px;">Ch\u01b0a c\u00f3 th\u1ebb ho\u1ea1t \u0111\u1ed9ng</span>';
        const keyVal = esc(hv.SoDienThoai || hv.MaHV || '');
        return `<tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:10px 12px;">
            <div style="font-weight:700;color:#0f172a;">${esc(hv.HoTen)}${hv.ChuHoID ? ' <span class="vb-badge" style="background:#f1f5f9;color:#475569;">TV G\u0110</span>' : ''}</div>
            <div style="font-size:12px;color:#64748b;">${esc(hv.MaHV)} \u2022 ${esc(hv.SoDienThoai || 'Ch\u01b0a c\u00f3 S\u0110T')}</div>
            ${roleTags(hv)}
          </td>
          <td style="padding:10px 12px;"><div>${hangBadge(hv.HangThanhVien)}</div><div style="font-size:11.5px;color:#64748b;margin-top:3px;">${hv.DiemTichLuy} \u0111i\u1ec3m</div></td>
          <td style="padding:10px 12px;min-width:230px;">${cardsHtml}</td>
          <td style="padding:10px 12px;">${hv.DaKichHoatVi ? '<b data-hv="' + esc(hv.MaHV) + '" onclick="VB.moLichSuVi(this.dataset.hv)" title="B\u1ea5m xem l\u1ecbch s\u1eed V\u00ed" style="color:#059669;cursor:pointer;text-decoration:underline;">' + fmt(hv.SoDuVi) + '</b>' : '<span style="color:#94a3b8;font-size:12px;">Ch\u01b0a k\u00edch ho\u1ea1t</span>'}</td>
          <td style="padding:10px 12px;text-align:right;white-space:nowrap;">
            <button type="button" class="vb-btn vb-btn-soft" style="padding:6px 10px;font-size:12px;margin-right:6px;" data-hv="${esc(hv.MaHV)}" onclick="VB.moLichSuVi(this.dataset.hv)">\uD83D\uDCDC L\u1ecbch s\u1eed V\u00ed</button>
            <button type="button" class="vb-btn vb-btn-soft" style="padding:6px 10px;font-size:12px;margin-right:6px;" data-hv="${esc(hv.MaHV)}" onclick="VB.moLichSuThe(this.dataset.hv)">\uD83C\uDFAB L\u1ecbch s\u1eed th\u1ebb</button>
            <button type="button" class="vb-btn vb-btn-primary" style="padding:6px 12px;font-size:12px;" data-k="${keyVal}" onclick="VB.chonHVTudanhSach(this.dataset.k)">\uD83C\uDFAB Ch\u1ecdn b\u00e1n th\u1ebb</button>
          </td>
        </tr>`;
      }).join('')}</tbody></table></div>`;
  }
  function renderBanTheDanhSachHV() {
    const st = state.dsHoiVienStats || { total: 0, coThe: 0, coVi: 0, coTheVi: 0, hocVienLop: 0, boiTuDo: 0, taiKhoanMoi: 0 };
    const f = state.dsHoiVienFilter || 'ALL';
    const chip = (id, label) => {
      const act = f === id, css = act ? 'background:#0284c7;color:#fff;border:1px solid #0284c7;' : 'background:#f8fafc;color:#334155;border:1px solid #cbd5e1;';
      return `<button type="button" class="vb-btn" style="padding:6px 11px;font-size:12px;${css}" onclick="VB.setHvDirFilter('${id}')">${label}</button>`;
    };
    return `<div class="vb-kpi-grid" style="margin-bottom:14px;">
        <div class="vb-kpi"><div class="vb-kpi-label">T\u1ed5ng s\u1ed1 h\u1ed9i vi\u00ean</div><div class="vb-kpi-val" style="color:#0f2942;">${st.total}</div></div>
        <div class="vb-kpi"><div class="vb-kpi-label">\u0110ang c\u00f3 th\u1ebb Swim Pass</div><div class="vb-kpi-val" style="color:#0284c7;">${st.coThe}</div></div>
        <div class="vb-kpi"><div class="vb-kpi-label">\u0110\u00e3 k\u00edch ho\u1ea1t V\u00ed tr\u1ea3 tr\u01b0\u1edbc</div><div class="vb-kpi-val" style="color:#059669;">${st.coVi}</div></div>
      </div>
      <div class="vb-card">
        <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <input id="vbHvDirSearch" class="vb-input" style="max-width:290px;" placeholder="T\u00ecm nhanh t\u00ean, S\u0110T, m\u00e3 HV..." value="${esc(state.dsHoiVienQuery || '')}" oninput="VB.setHvDirQuery(this.value)" />
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${chip('ALL', 'T\u1ea5t c\u1ea3 (' + st.total + ')')}
            ${chip('CO_THE_VI', 'C\u00f3 th\u1ebb / V\u00ed (' + (st.coTheVi || 0) + ')')}
            ${chip('BOI_TU_DO', '\uD83C\uDF9F B\u01a1i t\u1ef1 do (' + (st.boiTuDo || 0) + ')')}
            ${chip('HOC_VIEN_LOP', '\uD83C\uDFCA H\u1ecdc vi\u00ean l\u1edbp (' + (st.hocVienLop || 0) + ')')}
            ${chip('TAI_KHOAN_MOI', '\uD83C\uDD95 TK m\u1edbi (' + (st.taiKhoanMoi || 0) + ')')}
            <button type="button" class="vb-btn vb-btn-soft" style="padding:6px 11px;font-size:12px;" onclick="VB.taiDanhSachHV()">\u21BB L\u00e0m m\u1edbi</button>
          </div>
        </div>
        <div id="vbHvDirTableWrap">${renderHvDirTableHtml()}</div>
      </div>`;
  }
  if (window.VB) {
    window.VB.setBanTheView = function (view) { state.banTheSubView = view || 'banthe'; render(); if (state.banTheSubView === 'danhsach') window.VB.taiDanhSachHV(); };
    window.VB.taiDanhSachHV = async function () {
      state.dsHoiVienLoading = true;
      const wrap = document.getElementById('vbHvDirTableWrap');
      if (wrap) wrap.innerHTML = renderHvDirTableHtml();
      try {
        const res = await fetch('/api/veboi/hoi-vien');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Kh\u00f4ng t\u1ea3i \u0111\u01b0\u1ee3c danh s\u00e1ch h\u1ed9i vi\u00ean');
        state.dsHoiVien = data.items || [];
        state.dsHoiVienStats = { total: data.total || 0, coThe: data.coThe || 0, coVi: data.coVi || 0, coTheVi: data.coTheVi || 0, hocVienLop: data.hocVienLop || 0, boiTuDo: data.boiTuDo || 0, taiKhoanMoi: data.taiKhoanMoi || 0 };
      } catch (e) { if (typeof toast === 'function') toast(e.message, true); }
      finally { state.dsHoiVienLoading = false; if (state.banTheSubView === 'danhsach') render(); }
    };
    window.VB.setHvDirFilter = function (f) { state.dsHoiVienFilter = f || 'ALL'; render(); };
    window.VB.setHvDirQuery = function (val) { state.dsHoiVienQuery = val || ''; const w = document.getElementById('vbHvDirTableWrap'); if (w) w.innerHTML = renderHvDirTableHtml(); };
    window.VB.chonHVTudanhSach = async function (key) { state.banTheSubView = 'banthe'; render(); await window.VB.timHVBanThe(key); };
  }
/*KN_HV_DIR_END*/

/*KN_VI_HIST_UI_START*/
let _viHistData = null;
  let _viHistFilter = 'ALL';

  function _fmtDateTimeVN(d) {
    if (!d) return '--';
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return '--';
    return dt.toLocaleString('vi-VN', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  }

  function _fmtPtLabel(pt) {
    const map = {
      TienMat: 'Tiền mặt',
      ChuyenKhoan: 'Chuyển khoản',
      ViTraTruoc: 'Ví trả trước'
    };
    return map[pt] || pt || '';
  }

  function _renderViHistBody() {
    const body = document.getElementById('knViHistBody');
    if (!body || !_viHistData) return;
    const hv = _viHistData.hocVien || {};
    const tk = _viHistData.thongKe || { tongNap: 0, tongChi: 0, tongGD: 0 };
    const all = _viHistData.giaoDich || [];
    const list = all.filter(g => {
      const isNap = g.LoaiGD === 'NapTien';
      if (_viHistFilter === 'NAP' && !isNap) return false;
      if (_viHistFilter === 'CHI' && isNap) return false;
      return true;
    });

    const chip = (id, label) => {
      const act = _viHistFilter === id;
      return `<button type="button" onclick="window.knSetViHistFilter('${id}')" style="padding:6px 12px;border-radius:8px;border:1px solid ${act ? '#0f2942' : '#cbd5e1'};background:${act ? '#0f2942' : '#fff'};color:${act ? '#fff' : '#334155'};font-size:12px;font-weight:700;cursor:pointer;">${label}</button>`;
    };

    const rowsHtml = list.length ? `
      <div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px;">
        <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
          <thead>
            <tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;text-align:left;color:#475569;">
              <th style="padding:9px 10px;">Thời gian</th>
              <th style="padding:9px 10px;">Loại</th>
              <th style="padding:9px 10px;">Nội dung &amp; Người dùng</th>
              <th style="padding:9px 10px;text-align:right;">Biến động</th>
              <th style="padding:9px 10px;text-align:right;">Số dư sau GD</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(g => {
              const isNap = g.LoaiGD === 'NapTien';
              const badge = isNap
                ? '<span style="background:#dcfce7;color:#166534;padding:3px 8px;border-radius:999px;font-weight:700;font-size:11px;white-space:nowrap;">+ Nạp Ví</span>'
                : '<span style="background:#fee2e2;color:#b91c1c;padding:3px 8px;border-radius:999px;font-weight:700;font-size:11px;white-space:nowrap;">− Chi tiêu</span>';
              const nguoiTieu = g.TenNguoiTieu && g.MaHVNguoiTieu && g.MaHVNguoiTieu !== g.MaHV
                ? `<div style="font-size:11.5px;color:#0369a1;margin-top:2px;">👤 Người tiêu: <b>${esc(g.TenNguoiTieu)}</b> (${esc(g.MaHVNguoiTieu)})</div>`
                : '';
              const ptTxt = _fmtPtLabel(g.PhuongThuc);
              const metaSub = [ptTxt ? ('PT: ' + ptTxt) : '', g.MaQL ? ('NV: ' + g.MaQL) : ''].filter(Boolean).join(' • ');
              return `
                <tr style="border-bottom:1px solid #f1f5f9;">
                  <td style="padding:9px 10px;white-space:nowrap;color:#475569;">${_fmtDateTimeVN(g.ThoiGian)}</td>
                  <td style="padding:9px 10px;">${badge}</td>
                  <td style="padding:9px 10px;">
                    <div style="font-weight:600;color:#0f172a;">${esc(g.MoTa || (isNap ? 'Nạp tiền vào Ví trả trước' : 'Thanh toán bằng Ví'))}</div>
                    ${nguoiTieu}
                    ${metaSub ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${esc(metaSub)}</div>` : ''}
                  </td>
                  <td style="padding:9px 10px;text-align:right;white-space:nowrap;font-weight:800;color:${isNap ? '#059669' : '#dc2626'};">
                    ${isNap ? '+' : '−'}${fmt(g.SoTien)}
                  </td>
                  <td style="padding:9px 10px;text-align:right;white-space:nowrap;font-weight:700;color:#0f2942;">
                    ${fmt(g.SoDuSauGD)}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    ` : `
      <div style="padding:28px;text-align:center;color:#64748b;background:#f8fafc;border-radius:12px;border:1px dashed #cbd5e1;">
        Chưa có giao dịch Ví nào${_viHistFilter !== 'ALL' ? ' khớp bộ lọc này' : ''}.
      </div>
    `;

    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;padding:10px 12px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
        <div>
          <div style="font-weight:800;font-size:15px;color:#0f2942;">${esc(hv.HoTen)} <span style="font-weight:600;color:#64748b;font-size:12.5px;">(${esc(hv.MaHV)}${hv.SoDienThoai ? ' • ' + esc(hv.SoDienThoai) : ''})</span></div>
          <div style="font-size:12px;color:#475569;margin-top:2px;">
            ${hv.ChuHoID ? `Ví dùng chung theo Chủ hộ <b>${esc(hv.TenChuHo)}</b> • ` : ''}Trạng thái Ví: <b>${hv.DaKichHoatVi ? 'Đã kích hoạt' : 'Chưa kích hoạt'}</b>
          </div>
        </div>
        <div style="font-size:12px;color:#64748b;">Tổng số giao dịch: <b>${tk.tongGD}</b></div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px;">
        <div style="padding:10px 12px;border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0;">
          <div style="font-size:11.5px;color:#047857;font-weight:700;">Số dư hiện tại</div>
          <div style="font-size:17px;font-weight:800;color:#065f46;margin-top:2px;">${fmt(hv.SoDuVi)}</div>
        </div>
        <div style="padding:10px 12px;border-radius:12px;background:#eff6ff;border:1px solid #bfdbfe;">
          <div style="font-size:11.5px;color:#1d4ed8;font-weight:700;">Tổng tiền đã nạp</div>
          <div style="font-size:17px;font-weight:800;color:#1e40af;margin-top:2px;">+${fmt(tk.tongNap)}</div>
        </div>
        <div style="padding:10px 12px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;">
          <div style="font-size:11.5px;color:#b91c1c;font-weight:700;">Tổng đã chi tiêu</div>
          <div style="font-size:17px;font-weight:800;color:#991b1b;margin-top:2px;">−${fmt(tk.tongChi)}</div>
        </div>
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
        ${chip('ALL', 'Tất cả (' + all.length + ')')}
        ${chip('NAP', '+ Nạp tiền (' + all.filter(x => x.LoaiGD === 'NapTien').length + ')')}
        ${chip('CHI', '− Chi tiêu (' + all.filter(x => x.LoaiGD !== 'NapTien').length + ')')}
      </div>

      ${rowsHtml}
    `;
  }

  window.knCloseViHistModal = function () {
    const bd = document.getElementById('knViHistBackdrop');
    if (bd) bd.style.display = 'none';
  };

  window.knSetViHistFilter = function (f) {
    _viHistFilter = f || 'ALL';
    _renderViHistBody();
  };

  if (window.VB) {
    window.VB.moLichSuVi = async function (maHV) {
      if (!maHV) return;
      let bd = document.getElementById('knViHistBackdrop');
      if (!bd) {
        bd = document.createElement('div');
        bd.id = 'knViHistBackdrop';
        bd.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);backdrop-filter:blur(3px);z-index:10070;display:none;align-items:center;justify-content:center;padding:14px;';
        bd.onclick = e => { if (e.target === bd) window.knCloseViHistModal(); };
        bd.innerHTML = `
          <div style="width:100%;max-width:760px;max-height:86vh;background:#fff;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(0,0,0,.28);">
            <div style="background:#0f2942;color:#fff;padding:13px 16px;display:flex;justify-content:space-between;align-items:center;">
              <b style="font-size:15px;">📜 Sao kê &amp; Lịch sử giao dịch Ví trả trước</b>
              <button type="button" onclick="window.knCloseViHistModal()" style="background:rgba(255,255,255,.15);border:none;color:#fff;width:28px;height:28px;border-radius:8px;cursor:pointer;font-weight:700;">✕</button>
            </div>
            <div id="knViHistBody" style="padding:16px;overflow-y:auto;flex:1;"></div>
          </div>
        `;
        document.body.appendChild(bd);
      }
      _viHistFilter = 'ALL';
      bd.style.display = 'flex';
      const body = document.getElementById('knViHistBody');
      if (body) body.innerHTML = '<div style="padding:28px;text-align:center;color:#64748b;">Đang tải sao kê giao dịch Ví...</div>';
      try {
        const res = await fetch('/api/veboi/hoi-vien/' + encodeURIComponent(maHV) + '/lich-su-vi');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Không tải được lịch sử Ví');
        _viHistData = data;
        _renderViHistBody();
      } catch (e) {
        if (body) body.innerHTML = '<div style="padding:24px;text-align:center;color:#dc2626;">' + esc(e.message) + '</div>';
      }
    };
  }
/*KN_VI_HIST_UI_END*/

/*KN_THE_HIST_UI_START*/
let _theHistData = null, _theHistMa = 'ALL';
  const _fD = d => { if (!d) return '--'; const x = new Date(d); return isNaN(x) ? '--' : x.toLocaleDateString('vi-VN'); };
  const _fDT = d => { if (!d) return '--'; const x = new Date(d); return isNaN(x) ? '--' : x.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  function _renderTheHistBody() {
    const body = document.getElementById('knTheHistBody');
    if (!body || !_theHistData) return;
    const hv = _theHistData.hocVien || {}, cards = _theHistData.danhSachThe || [], allLogs = _theHistData.lichSu || [];
    const selCard = _theHistMa === 'ALL' ? null : cards.find(c => String(c.MaThe) === String(_theHistMa));
    const logs = selCard ? allLogs.filter(x => String(x.MaThe) === String(selCard.MaThe)) : allLogs;
    const stBadge = s => s === 'DangBoi'
      ? '<span style="background:#dbeafe;color:#1d4ed8;padding:3px 8px;border-radius:999px;font-weight:700;font-size:11px;">\u0110ang b\u01a1i</span>'
      : (s === 'MatKhoa'
        ? '<span style="background:#fee2e2;color:#b91c1c;padding:3px 8px;border-radius:999px;font-weight:700;font-size:11px;">M\u1ea5t kh\u00f3a</span>'
        : '<span style="background:#dcfce7;color:#166534;padding:3px 8px;border-radius:999px;font-weight:700;font-size:11px;">Ho\u00e0n t\u1ea5t</span>');
    const pills = `<button type="button" data-m="ALL" onclick="window.knSetTheHistFilter(this.dataset.m)" style="padding:6px 11px;border-radius:8px;border:1px solid ${_theHistMa === 'ALL' ? '#0f2942' : '#cbd5e1'};background:${_theHistMa === 'ALL' ? '#0f2942' : '#fff'};color:${_theHistMa === 'ALL' ? '#fff' : '#334155'};font-size:12px;font-weight:700;cursor:pointer;">T\u1ea5t c\u1ea3 th\u1ebb (${cards.length})</button>` +
      cards.map(c => {
        const act = String(_theHistMa) === String(c.MaThe);
        const luot = (c.SoLuotConLai !== null && c.SoLuotConLai !== undefined) ? ('C\u00f2n ' + c.SoLuotConLai + '/' + (c.SoLuotBanDau || c.SoLuotConLai)) : 'Kh\u00f4ng GH';
        return `<button type="button" data-m="${esc(c.MaThe)}" onclick="window.knSetTheHistFilter(this.dataset.m)" style="padding:6px 11px;border-radius:8px;border:1px solid ${act ? '#0284c7' : '#cbd5e1'};background:${act ? '#0284c7' : (c.dangHoatDong ? '#f0fdf4' : '#f8fafc')};color:${act ? '#fff' : '#0f172a'};font-size:12px;font-weight:600;cursor:pointer;">${esc(c.TenGoi)} (${luot})</button>`;
      }).join('');
    const daTruTrenThe = (selCard && selCard.SoLuotBanDau != null && selCard.SoLuotConLai != null) ? Math.max(0, Number(selCard.SoLuotBanDau) - Number(selCard.SoLuotConLai)) : null;
    const kpiHtml = selCard ? `
      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px;">
        <div style="padding:10px 12px;border-radius:12px;background:#f0fdf4;border:1px solid #bbf7d0;"><div style="font-size:11.5px;color:#15803d;font-weight:700;">L\u01b0\u1ee3t c\u00f2n l\u1ea1i</div><div style="font-size:16px;font-weight:800;color:#166534;margin-top:2px;">${selCard.SoLuotConLai != null ? (selCard.SoLuotConLai + ' / ' + (selCard.SoLuotBanDau || selCard.SoLuotConLai) + ' l\u01b0\u1ee3t') : 'Kh\u00f4ng gi\u1edbi h\u1ea1n'}</div></div>
        <div style="padding:10px 12px;border-radius:12px;background:#eff6ff;border:1px solid #bfdbfe;"><div style="font-size:11.5px;color:#1d4ed8;font-weight:700;">L\u01b0\u1ee3t qu\u1eb9t ghi nh\u1eadn</div><div style="font-size:16px;font-weight:800;color:#1e40af;margin-top:2px;">${logs.length} l\u1ea7n${daTruTrenThe !== null ? (' <span style="font-size:11.5px;font-weight:600;color:#475569;">(\u0110\u00e3 tr\u1eeb: ' + daTruTrenThe + ')</span>') : ''}</div></div>
        <div style="padding:10px 12px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;"><div style="font-size:11.5px;color:#475569;font-weight:700;">Th\u1eddi h\u1ea1n th\u1ebb (${esc(selCard.MaThe)})</div><div style="font-size:13px;font-weight:700;color:#0f2942;margin-top:4px;">Mua: ${_fD(selCard.NgayMua)} \u2022 HSD: ${_fD(selCard.NgayHetHan)}</div></div>
      </div>` : `
      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px;">
        <div style="padding:10px 12px;border-radius:12px;background:#f0fdf4;border:1px solid #bbf7d0;"><div style="font-size:11.5px;color:#15803d;font-weight:700;">Th\u1ebb \u0111ang ho\u1ea1t \u0111\u1ed9ng</div><div style="font-size:17px;font-weight:800;color:#166534;margin-top:2px;">${cards.filter(c => c.dangHoatDong).length} / ${cards.length} th\u1ebb</div></div>
        <div style="padding:10px 12px;border-radius:12px;background:#eff6ff;border:1px solid #bfdbfe;"><div style="font-size:11.5px;color:#1d4ed8;font-weight:700;">T\u1ed5ng l\u01b0\u1ee3t \u0111\u00e3 qu\u1eb9t</div><div style="font-size:17px;font-weight:800;color:#1e40af;margin-top:2px;">${allLogs.length} l\u1ea7n</div></div>
        <div style="padding:10px 12px;border-radius:12px;background:#fefce8;border:1px solid #fde68a;"><div style="font-size:11.5px;color:#a16207;font-weight:700;">\u0110ang b\u01a1i hi\u1ec7n t\u1ea1i</div><div style="font-size:17px;font-weight:800;color:#854d0e;margin-top:2px;">${allLogs.filter(x => x.TrangThai === 'DangBoi').length} phi\u00ean</div></div>
      </div>`;
    const noteSeed = (daTruTrenThe !== null && daTruTrenThe > logs.length)
      ? `<div style="margin-bottom:10px;padding:8px 11px;border-radius:10px;background:#fffbeb;border:1px solid #fde68a;font-size:12px;color:#92400e;">Th\u1ebb n\u00e0y \u0111\u00e3 tr\u1eeb t\u1ed5ng c\u1ed9ng <b>${daTruTrenThe} l\u01b0\u1ee3t</b> (${daTruTrenThe - logs.length} l\u01b0\u1ee3t t\u1eeb d\u1eef li\u1ec7u m\u1eabu tr\u01b0\u1edbc \u0111\u00f3 ch\u01b0a c\u00f3 phi\u00ean check-in). M\u1ecdi l\u1ea7n qu\u1eb9t th\u1ebb m\u1edbi \u0111\u1ec1u \u0111\u01b0\u1ee3c l\u01b0u chi ti\u1ebft b\u00ean d\u01b0\u1edbi.</div>` : '';
    const tbl = logs.length ? `
      <div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px;">
        <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
          <thead><tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;text-align:left;color:#475569;">
            <th style="padding:9px 10px;">Ng\u00e0y &amp; Gi\u1edd v\u00e0o / ra</th><th style="padding:9px 10px;">Ng\u01b0\u1eddi s\u1eed d\u1ee5ng</th>
            <th style="padding:9px 10px;">Th\u1ebb s\u1eed d\u1ee5ng</th><th style="padding:9px 10px;">T\u1ee7 / V\u00f2ng QR</th><th style="padding:9px 10px;">Tr\u1ea1ng th\u00e1i</th>
          </tr></thead>
          <tbody>${logs.map(r => {
            const qrClean = r.MaVongTayQR && !/^KHONG-TU-/i.test(r.MaVongTayQR) ? r.MaVongTayQR : '';
            const tuTxt = r.MaTu ? ('T\u1ee7 ' + esc(r.MaTu) + (qrClean && qrClean !== r.MaTu ? (' \u2022 ' + esc(qrClean)) : '')) : (qrClean ? esc(qrClean) : 'Kh\u00f4ng thu\u00ea t\u1ee7');
            const phat = Number(r.PhiQuaGio || 0) + Number(r.PhiDenBu || 0);
            return `<tr style="border-bottom:1px solid #f1f5f9;">
              <td style="padding:9px 10px;white-space:nowrap;"><div style="font-weight:700;color:#0f172a;">${_fDT(r.GioVao)}</div><div style="font-size:11.5px;color:#64748b;">Ra: ${r.GioRaThucTe ? _fDT(r.GioRaThucTe) : (r.TrangThai === 'DangBoi' ? 'Ch\u01b0a check-out' : '--')}</div></td>
              <td style="padding:9px 10px;"><div style="font-weight:700;color:#0f2942;">${esc(r.TenNguoiSuDung)} ${r.LaKhachDiCung ? '<span style="background:#fef3c7;color:#92400e;padding:2px 6px;border-radius:6px;font-size:10.5px;">Kh\u00e1ch \u0111i c\u00f9ng</span>' : ''}</div><div style="font-size:11px;color:#64748b;">${r.MaHVBoi ? ('M\u00e3: ' + esc(r.MaHVBoi)) : ''}</div></td>
              <td style="padding:9px 10px;"><div style="font-weight:600;color:#166534;">${esc(r.TenGoi)}</div><div style="font-size:11px;color:#64748b;">${esc(r.MaThe)}</div></td>
              <td style="padding:9px 10px;"><div>${tuTxt}</div>${r.MaQLVao ? ('<div style="font-size:11px;color:#64748b;">NV: ' + esc(r.MaQLVao) + '</div>') : ''}</td>
              <td style="padding:9px 10px;white-space:nowrap;">${stBadge(r.TrangThai)}${phat > 0 ? ('<div style="font-size:11px;color:#dc2626;margin-top:2px;">Ph\u1ee5 thu: ' + fmt(phat) + '</div>') : ''}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </div>` : `<div style="padding:26px;text-align:center;color:#64748b;background:#f8fafc;border-radius:12px;border:1px dashed #cbd5e1;">Ch\u01b0a c\u00f3 l\u01b0\u1ee3t qu\u1eb9t th\u1ebb chi ti\u1ebft n\u00e0o \u0111\u01b0\u1ee3c ghi nh\u1eadn.</div>`;
    body.innerHTML = `<div style="margin-bottom:12px;padding:10px 12px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;"><div><b style="font-size:15px;color:#0f2942;">${esc(hv.HoTen)}</b> <span style="color:#64748b;font-size:12.5px;">(${esc(hv.MaHV)}${hv.SoDienThoai ? (' \u2022 ' + esc(hv.SoDienThoai)) : ''})</span></div><span style="font-size:12px;color:#64748b;">H\u1ea1ng: <b>${esc(hv.HangThanhVien || 'ThanhVien')}</b></span></div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">${pills}</div>${kpiHtml}${noteSeed}${tbl}`;
  }
  window.knCloseTheHistModal = () => { const bd = document.getElementById('knTheHistBackdrop'); if (bd) bd.style.display = 'none'; };
  window.knSetTheHistFilter = m => { _theHistMa = m || 'ALL'; _renderTheHistBody(); };
  if (window.VB) {
    window.VB.moLichSuThe = async function (maHV, maThe) {
      if (!maHV) return;
      let bd = document.getElementById('knTheHistBackdrop');
      if (!bd) {
        bd = document.createElement('div');
        bd.id = 'knTheHistBackdrop';
        bd.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);backdrop-filter:blur(3px);z-index:10075;display:none;align-items:center;justify-content:center;padding:14px;';
        bd.onclick = e => { if (e.target === bd) window.knCloseTheHistModal(); };
        bd.innerHTML = '<div style="width:100%;max-width:820px;max-height:86vh;background:#fff;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(0,0,0,.28);"><div style="background:#0f2942;color:#fff;padding:13px 16px;display:flex;justify-content:space-between;align-items:center;"><b style="font-size:15px;">\uD83C\uDFAB L\u1ecbch s\u1eed s\u1eed d\u1ee5ng th\u1ebb Swim Pass</b><button type="button" onclick="window.knCloseTheHistModal()" style="background:rgba(255,255,255,.15);border:none;color:#fff;width:28px;height:28px;border-radius:8px;cursor:pointer;font-weight:700;">\u2715</button></div><div id="knTheHistBody" style="padding:16px;overflow-y:auto;flex:1;"></div></div>';
        document.body.appendChild(bd);
      }
      _theHistMa = maThe || 'ALL';
      bd.style.display = 'flex';
      const body = document.getElementById('knTheHistBody');
      if (body) body.innerHTML = '<div style="padding:28px;text-align:center;color:#64748b;">\u0110ang t\u1ea3i l\u1ecbch s\u1eed s\u1eed d\u1ee5ng th\u1ebb...</div>';
      try {
        const res = await fetch('/api/veboi/hoi-vien/' + encodeURIComponent(maHV) + '/lich-su-the');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Kh\u00f4ng t\u1ea3i \u0111\u01b0\u1ee3c l\u1ecbch s\u1eed th\u1ebb');
        _theHistData = data;
        _renderTheHistBody();
      } catch (e) { if (body) body.innerHTML = '<div style="padding:24px;text-align:center;color:#dc2626;">' + esc(e.message) + '</div>'; }
    };
  }
/*KN_THE_HIST_UI_END*/
/*KN_BANTHE_MODAL_START*/

  let _btGoi = null, _btPt = 'TienMat', _btPaid = false;

  function _btRender() {
    const body = document.getElementById('knBtModalBody');
    const hv = state.banTheHV, g = _btGoi;
    if (!body || !hv || !g) return;

    const gia = Number(g.DonGia || 0);
    const coVi = Boolean(hv.DaKichHoatVi);
    const duVi = coVi && Number(hv.SoDuVi || 0) >= gia;
    if (_btPt === 'ViTraTruoc' && !duVi) _btPt = 'TienMat';

    const qrNote = ('MUA THE ' + g.MaGoi + ' ' + (hv.SoDienThoai || hv.MaHV || '')).trim();
    const qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=6&data=' + encodeURIComponent('KINH NGU HUE | ' + qrNote + ' | ' + gia + ' VND');

    const ptBtn = (id, lb, dis) => {
      const act = _btPt === id;
      return '<button type="button" data-pt="' + id + '" ' + (dis ? 'disabled' : '') +
        ' style="flex:1;padding:9px 8px;border-radius:10px;font-size:12.5px;font-weight:700;cursor:' + (dis ? 'not-allowed' : 'pointer') + ';opacity:' + (dis ? '.45' : '1') + ';border:1.5px solid ' + (act ? '#0f2942' : '#cbd5e1') + ';background:' + (act ? '#0f2942' : '#fff') + ';color:' + (act ? '#fff' : '#334155') + ';">' + lb + '</button>';
    };

    body.innerHTML =
      '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;margin-bottom:12px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">' +
          '<span style="font-size:12px;color:#64748b;font-weight:600;">Kh\u00e1ch h\u00e0ng</span>' +
          '<b style="font-size:13.5px;color:#0f2942;">' + esc(hv.HoTen || '') + (hv.SoDienThoai ? ' (' + esc(hv.SoDienThoai) + ')' : '') + '</b>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">' +
          '<span style="font-size:12px;color:#64748b;font-weight:600;">G\u00f3i th\u1ebb b\u01a1i</span>' +
          '<b style="font-size:13.5px;color:#0284c7;">' + esc(g.TenGoi || '') + '</b>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;font-size:12px;color:#475569;">' +
          '<span>H\u1ea1n d\u00f9ng: <b>' + (g.ThoiHanNgay || 0) + ' ng\u00e0y</b></span>' +
          '<span>Quy\u1ec1n l\u1ee3i: <b>' + (g.SoLuot ? (g.SoLuot + ' l\u01b0\u1ee3t b\u01a1i') : 'B\u01a1i kh\u00f4ng gi\u1edbi h\u1ea1n') + '</b></span>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px dashed #cbd5e1;">' +
          '<span style="font-size:13px;font-weight:700;color:#0f2942;">T\u1ed5ng ti\u1ec1n c\u1ea7n thu</span>' +
          '<b style="font-size:20px;color:#0f2942;">' + fmt(gia) + '</b>' +
        '</div>' +
      '</div>' +
      '<div style="font-size:12.5px;font-weight:700;color:#0f2942;margin-bottom:6px;">H\u00ecnh th\u1ee9c thanh to\u00e1n (Kh\u00f4ng b\u1eaft bu\u1ed9c n\u1ea1p V\u00ed):</div>' +
      '<div id="knBtPtRow" style="display:flex;gap:8px;margin-bottom:8px;">' +
        ptBtn('TienMat', '\u{1F4B5} Ti\u1ec1n m\u1eb7t', false) +
        ptBtn('ChuyenKhoan', '\u{1F3E6} Chuy\u1ec3n kho\u1ea3n', false) +
        ptBtn('ViTraTruoc', '\u{1F4B3} Tr\u1eeb V\u00ed', !duVi) +
      '</div>' +
      (!coVi
        ? '<div style="font-size:11.5px;color:#64748b;margin-bottom:10px;">V\u00ed tr\u1ea3 tr\u01b0\u1edbc ch\u01b0a k\u00edch ho\u1ea1t \u2014 kh\u00e1ch thanh to\u00e1n Ti\u1ec1n m\u1eb7t ho\u1eb7c Chuy\u1ec3n kho\u1ea3n b\u00ecnh th\u01b0\u1eddng.</div>'
        : (!duVi ? '<div style="font-size:11.5px;color:#b45309;margin-bottom:10px;">S\u1ed1 d\u01b0 V\u00ed hi\u1ec7n t\u1ea1i (' + fmt(hv.SoDuVi || 0) + ') ch\u01b0a \u0111\u1ee7 \u0111\u1ec3 tr\u1eeb g\u00f3i n\u00e0y.</div>' : '')) +
      (_btPt === 'ChuyenKhoan'
        ? '<div style="text-align:center;background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:10px;margin-bottom:12px;">' +
            '<div style="font-size:12px;font-weight:700;color:#1e3a8a;margin-bottom:6px;">Qu\u00e9t m\u00e3 VietQR \u0111\u1ec3 chuy\u1ec3n kho\u1ea3n \u0111\u00fang ' + fmt(gia) + '</div>' +
            '<img src="' + qrUrl + '" style="width:144px;height:144px;border-radius:8px;background:#fff;padding:4px;"/>' +
            '<div style="font-size:11.5px;color:#334155;margin-top:4px;font-family:monospace;">ND: ' + esc(qrNote) + '</div>' +
          '</div>'
        : '') +
      '<label style="display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:10px;background:' + (_btPaid ? '#ecfdf5' : '#fffbeb') + ';border:1px solid ' + (_btPaid ? '#86efac' : '#fde68a') + ';cursor:pointer;margin-bottom:14px;font-size:13px;font-weight:600;color:#0f172a;">' +
        '<input id="knBtPaidChk" type="checkbox" ' + (_btPaid ? 'checked' : '') + ' style="width:17px;height:17px;accent-color:#059669;cursor:pointer;"/>' +
        '<span>T\u00f4i x\u00e1c nh\u1eadn \u0111\u00e3 nh\u1eadn \u0111\u1ee7 <b>' + fmt(gia) + '</b> (' + (_btPt === 'ChuyenKhoan' ? 'Chuy\u1ec3n kho\u1ea3n' : (_btPt === 'ViTraTruoc' ? 'Tr\u1eeb V\u00ed' : 'Ti\u1ec1n m\u1eb7t')) + ')</span>' +
      '</label>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end;">' +
        '<button type="button" onclick="window.knCloseBtModal()" style="padding:9px 16px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-weight:700;cursor:pointer;">H\u1ee7y</button>' +
        '<button type="button" id="knBtConfirmBtn" ' + (_btPaid ? '' : 'disabled') + ' style="padding:9px 18px;border-radius:10px;border:none;background:' + (_btPaid ? '#059669' : '#94a3b8') + ';color:#fff;font-weight:700;cursor:' + (_btPaid ? 'pointer' : 'not-allowed') + ';">\u2705 X\u00e1c nh\u1eadn & C\u1ea5p th\u1ebb b\u01a1i</button>' +
      '</div>';

    body.querySelectorAll('#knBtPtRow button[data-pt]').forEach(b => {
      b.onclick = () => { if (!b.disabled) { _btPt = b.dataset.pt; _btRender(); } };
    });
    const chk = body.querySelector('#knBtPaidChk');
    if (chk) chk.onchange = () => { _btPaid = chk.checked; _btRender(); };
    const btn = body.querySelector('#knBtConfirmBtn');
    if (btn) btn.onclick = async () => {
      if (!_btPaid || !_btGoi) return;
      btn.disabled = true; btn.textContent = '\u0110ang x\u1eed l\u00fd...';
      const sel = document.getElementById('vbPTTTBanThe');
      if (sel) {
        if (!Array.from(sel.options).some(o => o.value === _btPt)) {
          const o = document.createElement('option'); o.value = _btPt; o.textContent = _btPt; sel.appendChild(o);
        }
        sel.value = _btPt;
      }
      window.knCloseBtModal();
      const _maHV = state.banTheHV && state.banTheHV.MaHV; if (window.VB && typeof window.VB.banThe === 'function') await window.VB.banThe(_maHV, _btGoi.MaGoi);
    };
  }

  window.knCloseBtModal = function () {
    const bd = document.getElementById('knBtBackdrop');
    if (bd) bd.style.display = 'none';
  };

  window.knChonGoiBanThe = function (maGoi) {
    state.selectedGoiBan = maGoi;
    if (!state.banTheHV) {
      render();
      if (typeof toast === 'function') toast('Vui l\u00f2ng t\u00ecm & ch\u1ecdn h\u1ed9i vi\u00ean \u1edf \u00f4 b\u00ean tr\u00ean tr\u01b0\u1edbc khi b\u00e1n th\u1ebb.', true);
      return;
    }
    const g = (state.goiVe || []).find(x => String(x.MaGoi) === String(maGoi));
    if (!g) return;
    _btGoi = g;
    const sel = document.getElementById('vbPTTTBanThe');
    _btPt = (sel && sel.value) ? sel.value : 'TienMat';
    _btPaid = false;

    let bd = document.getElementById('knBtBackdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'knBtBackdrop';
      bd.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);backdrop-filter:blur(3px);z-index:10050;display:none;align-items:center;justify-content:center;padding:14px;';
      bd.onclick = e => { if (e.target === bd) window.knCloseBtModal(); };
      bd.innerHTML =
        '<div style="width:100%;max-width:460px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.25);">' +
          '<div style="background:#0f2942;color:#fff;padding:13px 16px;display:flex;justify-content:space-between;align-items:center;">' +
            '<b style="font-size:15px;">\u{1F3AB} X\u00e1c nh\u1eadn b\u00e1n th\u1ebb & Thanh to\u00e1n</b>' +
            '<button type="button" onclick="window.knCloseBtModal()" style="background:rgba(255,255,255,.15);border:none;color:#fff;width:28px;height:28px;border-radius:8px;cursor:pointer;font-weight:700;">\u2715</button>' +
          '</div>' +
          '<div id="knBtModalBody" style="padding:16px;"></div>' +
        '</div>';
      document.body.appendChild(bd);
    }
    bd.style.display = 'flex';
    _btRender();
  };

/*KN_BANTHE_MODAL_END*/
})();
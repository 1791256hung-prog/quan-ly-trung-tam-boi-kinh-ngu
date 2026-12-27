(function () {
  if (document.getElementById('knAdminBot')) return;

  // Đổi tên file ở đây nếu bạn lưu ảnh bằng tên khác
  const MASCOT_IMG = 'images/sua-quanly.jpg';

  /* ---------- 1. CSS hiệu ứng sứa phát sáng & bong bóng ---------- */
  const style = document.createElement('style');
  style.textContent = `
    #knAdminBot {
      position: fixed;
      right: 22px;
      bottom: 22px;
      z-index: 9990;
      font-family: inherit;
    }
    #knAdminBot * { box-sizing: border-box; }

    /* Bong bóng nhắc việc tự ẩn sau vài giây */
    .kn-adm-toast {
      position: absolute;
      right: 78px;
      bottom: 10px;
      width: max-content;
      max-width: 285px;
      background: #ffffff;
      color: #0f172a;
      border: 1px solid #bae6fd;
      border-radius: 14px;
      padding: 10px 30px 10px 14px;
      font-size: 13px;
      line-height: 1.4;
      box-shadow: 0 10px 26px rgba(2, 132, 199, 0.18);
      cursor: pointer;
      opacity: 0;
      transform: translateY(8px) scale(0.96);
      pointer-events: none;
      transition: all 0.28s ease;
    }
    .kn-adm-toast.show {
      opacity: 1;
      transform: translateY(0) scale(1);
      pointer-events: auto;
    }
    .kn-adm-toast b { color: #0369a1; }
    .kn-adm-toast-close {
      position: absolute;
      top: 6px;
      right: 8px;
      border: none;
      background: transparent;
      color: #94a3b8;
      font-size: 15px;
      cursor: pointer;
      line-height: 1;
      padding: 2px 4px;
    }
    .kn-adm-toast-close:hover { color: #0f172a; }

    /* Nút linh vật sứa tròn phát sáng */
    .kn-adm-fab {
      width: 64px;
      height: 64px;
      padding: 0;
      border-radius: 50%;
      border: 2px solid rgba(56, 189, 248, 0.85);
      background: #ffffff;
      box-shadow:
        0 8px 24px rgba(2, 132, 199, 0.32),
        0 0 18px rgba(56, 189, 248, 0.45);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      transition: transform 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease;
      animation: knFloatOrb 3.6s ease-in-out infinite;
    }
    .kn-adm-fab:hover {
      border-color: #0284c7;
      box-shadow:
        0 12px 30px rgba(2, 132, 199, 0.42),
        0 0 28px rgba(56, 189, 248, 0.75);
      transform: translateY(-4px) scale(1.07);
    }
    .kn-adm-fab:active {
      transform: scale(0.96);
    }

    /* Khung bọc ảnh sứa bên trong (hòa tan nền trắng + viền sáng nội) */
    .kn-adm-img-wrap {
      width: 100%;
      height: 100%;
      border-radius: 50%;
      overflow: hidden;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      z-index: 2;
    }
    .kn-adm-img-wrap::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: 50%;
      box-shadow: inset 0 0 12px rgba(56, 189, 248, 0.35);
      pointer-events: none;
    }
    .kn-adm-img {
      width: 92%;
      height: 92%;
      object-fit: contain;
      display: block;
      user-select: none;
      pointer-events: none;
      filter: drop-shadow(0 0 6px rgba(56, 189, 248, 0.55));
      animation: knJellyPulse 3.2s ease-in-out infinite;
    }
    .kn-adm-fab:hover .kn-adm-img {
      filter: drop-shadow(0 0 10px rgba(14, 165, 233, 0.85)) saturate(1.18);
    }

    /* 2 vòng sóng nước lan tỏa */
    .kn-adm-ring {
      position: absolute;
      inset: -3px;
      border-radius: 50%;
      border: 2px solid rgba(56, 189, 248, 0.65);
      pointer-events: none;
      z-index: 1;
      animation: knRippleOut 2.8s cubic-bezier(0.2, 0.6, 0.3, 1) infinite;
    }
    .kn-adm-ring.r2 {
      animation-delay: 1.4s;
    }

    /* Hạt bong bóng nước trôi lên */
    .kn-adm-bubble {
      position: absolute;
      border-radius: 50%;
      background: radial-gradient(circle at 30% 30%, #ffffff, #38bdf8);
      box-shadow: 0 0 6px rgba(56, 189, 248, 0.8);
      pointer-events: none;
      z-index: 3;
      opacity: 0;
    }
    .kn-adm-bubble.b1 {
      width: 7px; height: 7px; left: 4px; top: 8px;
      animation: knBubbleRise 3.2s ease-in infinite;
    }
    .kn-adm-bubble.b2 {
      width: 5px; height: 5px; right: 2px; top: 18px;
      animation: knBubbleRise 2.7s ease-in 1.1s infinite;
    }
    .kn-adm-bubble.b3 {
      width: 6px; height: 6px; left: 14px; top: -2px;
      animation: knBubbleRise 3.6s ease-in 2s infinite;
    }

    @keyframes knFloatOrb {
      0%, 100% { transform: translateY(0); }
      50%      { transform: translateY(-6px); }
    }
    @keyframes knJellyPulse {
      0%, 100% { transform: scale(1, 1) rotate(-3deg); }
      35%      { transform: scale(1.08, 0.93) rotate(3deg); }
      70%      { transform: scale(0.95, 1.06) rotate(-2deg); }
    }
    @keyframes knRippleOut {
      0%   { transform: scale(1); opacity: 0.7; }
      100% { transform: scale(1.52); opacity: 0; }
    }
    @keyframes knBubbleRise {
      0%   { transform: translateY(8px) scale(0.5); opacity: 0; }
      25%  { opacity: 0.9; }
      100% { transform: translateY(-24px) translateX(-4px) scale(1.1); opacity: 0; }
    }

    /* Chấm đỏ đếm phiếu chờ duyệt */
    .kn-adm-badge {
      position: absolute;
      top: -4px;
      right: -4px;
      min-width: 23px;
      height: 23px;
      padding: 0 6px;
      border-radius: 999px;
      background: #ef4444;
      color: #ffffff;
      font-size: 11px;
      font-weight: 800;
      display: none;
      align-items: center;
      justify-content: center;
      border: 2px solid #ffffff;
      box-shadow: 0 2px 8px rgba(239, 68, 68, 0.45);
      z-index: 5;
    }
    .kn-adm-badge.show { display: flex; }

    /* Khung trợ lý khi mở */
    .kn-adm-panel {
      position: absolute;
      right: 0;
      bottom: 78px;
      width: 345px;
      max-width: calc(100vw - 32px);
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 18px;
      box-shadow: 0 18px 42px rgba(15, 23, 42, 0.18);
      overflow: hidden;
      display: none;
      flex-direction: column;
    }
    .kn-adm-panel.open {
      display: flex;
      animation: knPop 0.22s ease;
    }
    @keyframes knPop {
      from { opacity: 0; transform: translateY(10px) scale(0.97); }
      to   { opacity: 1; transform: translateY(0) scale(1); }
    }
    .kn-adm-head {
      background: linear-gradient(135deg, #0f172a, #0369a1);
      color: #ffffff;
      padding: 13px 15px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .kn-adm-head-left {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .kn-adm-head-avatar {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      background: #ffffff;
      border: 2px solid #7dd3fc;
      box-shadow: 0 0 10px rgba(125, 211, 252, 0.55);
      overflow: hidden;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .kn-adm-head-avatar img {
      width: 92%;
      height: 92%;
      object-fit: contain;
    }
    .kn-adm-head-title {
      font-size: 14px;
      font-weight: 700;
      line-height: 1.2;
    }
    .kn-adm-head-sub {
      font-size: 11.5px;
      color: #bae6fd;
      margin-top: 2px;
    }
    .kn-adm-min {
      background: rgba(255, 255, 255, 0.14);
      border: none;
      color: #ffffff;
      width: 28px;
      height: 28px;
      border-radius: 8px;
      cursor: pointer;
      font-size: 15px;
      font-weight: 700;
    }
    .kn-adm-min:hover { background: rgba(255, 255, 255, 0.26); }

    .kn-adm-body {
      padding: 13px;
      max-height: 310px;
      overflow-y: auto;
      background: #f8fafc;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .kn-adm-msg {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 10px 12px;
      font-size: 13px;
      color: #1e293b;
      line-height: 1.5;
    }
    .kn-adm-msg.user {
      align-self: flex-end;
      background: #0284c7;
      color: #ffffff;
      border-color: #0284c7;
      max-width: 85%;
    }
    .kn-adm-stat-row {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;
    }
    .kn-adm-stat {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 8px 10px;
    }
    .kn-adm-stat-label { font-size: 11px; color: #64748b; font-weight: 600; }
    .kn-adm-stat-val { font-size: 16px; font-weight: 800; color: #0f172a; margin-top: 2px; }
    .kn-adm-stat-val.warn { color: #dc2626; }
    .kn-adm-stat-val.ok { color: #059669; }

    .kn-adm-quick {
      padding: 10px 12px;
      background: #ffffff;
      border-top: 1px solid #e2e8f0;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .kn-adm-chip {
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #334155;
      border-radius: 999px;
      padding: 5px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.16s ease;
    }
    .kn-adm-chip:hover {
      background: #e0f2fe;
      border-color: #38bdf8;
      color: #0369a1;
    }
    .kn-adm-form {
      display: flex;
      gap: 6px;
      padding: 10px 12px;
      border-top: 1px solid #e2e8f0;
      background: #ffffff;
    }
    .kn-adm-input {
      flex: 1;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 7px 11px;
      font-size: 12.5px;
      outline: none;
    }
    .kn-adm-input:focus { border-color: #0284c7; }
    .kn-adm-send {
      background: #0284c7;
      color: #ffffff;
      border: none;
      border-radius: 10px;
      padding: 0 13px;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .kn-adm-send:hover { background: #0369a1; }
  `;
  document.head.appendChild(style);

  /* ---------- 2. Đọc dữ liệu thực tế từ giao diện Quản lý ---------- */
  function getNavElements() {
    return Array.from(document.querySelectorAll('[data-tab], aside a, aside button, .sidebar a, .sidebar button, .nav-item, .menu-item'));
  }

  function findPendingCount() {
    const navs = getNavElements();
    for (const el of navs) {
      const txt = (el.innerText || '').toLowerCase();
      if (txt.includes('duyệt phiếu') || txt.includes('đăng ký')) {
        const numMatch = txt.match(/\d+/);
        if (numMatch) return parseInt(numMatch[0], 10);
      }
    }
    return 0;
  }

  function findReviewSummary() {
    const cards = Array.from(document.querySelectorAll('#qlDanhGiaStats > div'));
    const coaches = cards.map(c => {
      const lines = (c.innerText || '').split('\n').map(s => s.trim()).filter(Boolean);
      const starMatch = (c.innerText || '').match(/★\s*([\d.]+)/);
      const countMatch = (c.innerText || '').match(/(\d+)\s*lượt/i);
      return {
        name: lines[0] || '',
        star: starMatch ? parseFloat(starMatch[1]) : 0,
        count: countMatch ? parseInt(countMatch[1], 10) : 0
      };
    }).filter(x => x.name && !x.name.toLowerCase().includes('đang tải'));

    const totalReviews = coaches.reduce((s, c) => s + c.count, 0);
    const best = coaches.slice().sort((a, b) => b.star - a.star || b.count - a.count)[0] || null;
    return { coaches, totalReviews, best };
  }

  function goToTab(dataTabs, textKeywords) {
    for (const key of dataTabs) {
      const exact = document.querySelector(`[data-tab="${key}"]`);
      if (exact) { exact.click(); return true; }
    }
    const navs = getNavElements();
    for (const el of navs) {
      const txt = (el.innerText || '').toLowerCase();
      if (textKeywords.some(kw => txt.includes(kw))) {
        el.click();
        return true;
      }
    }
    return false;
  }

  function exportDanhGiaCSV() {
    const tbody = document.getElementById('qlDanhGiaTableBody');
    if (!tbody) return false;
    const rows = Array.from(tbody.querySelectorAll('tr')).filter(
      tr => tr.style.display !== 'none' && !tr.querySelector('td[colspan]')
    );
    if (!rows.length) return false;

    const esc = (v) => `"${String(v || '').replace(/\s+/g, ' ').trim().replace(/"/g, '""')}"`;
    const lines = ['"Học viên","HLV / Lớp","Đánh giá","Nhận xét","Ngày gửi"'];
    rows.forEach(tr => {
      const cells = Array.from(tr.querySelectorAll('td')).map(td => esc(td.innerText));
      if (cells.length >= 5) lines.push(cells.slice(0, 5).join(','));
    });

    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `BaoCao_DanhGia_HLV_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    return rows.length;
  }

  /* ---------- 3. Tạo giao diện Trợ lý Quản trị ---------- */
  const root = document.createElement('div');
  root.id = 'knAdminBot';
  root.innerHTML = `
    <div id="knAdmToast" class="kn-adm-toast" title="Bấm để mở trợ lý">
      <button type="button" id="knAdmToastClose" class="kn-adm-toast-close" aria-label="Đóng">×</button>
      <div id="knAdmToastText">✨ Trợ lý Sứa Biển đã sẵn sàng hỗ trợ điều hành!</div>
    </div>

    <div id="knAdmPanel" class="kn-adm-panel">
      <div class="kn-adm-head">
        <div class="kn-adm-head-left">
          <div class="kn-adm-head-avatar">
            <img src="${MASCOT_IMG}" alt="Trợ lý Quản trị" />
          </div>
          <div>
            <div class="kn-adm-head-title">Kình Ngư • Trợ lý Quản trị</div>
            <div class="kn-adm-head-sub">Điều phối nhanh & giám sát dữ liệu</div>
          </div>
        </div>
        <button type="button" id="knAdmMin" class="kn-adm-min" title="Thu gọn">–</button>
      </div>

      <div id="knAdmBody" class="kn-adm-body"></div>

      <div class="kn-adm-quick">
        <button type="button" class="kn-adm-chip" data-act="summary">📊 Tóm tắt nhanh</button>
        <button type="button" class="kn-adm-chip" data-act="duyet">📋 Duyệt phiếu chờ</button>
        <button type="button" class="kn-adm-chip" data-act="danhgia">⭐ Đánh giá HLV</button>
        <button type="button" class="kn-adm-chip" data-act="hocbu">🔄 Điều phối học bù</button>
        <button type="button" class="kn-adm-chip" data-act="luong">💰 Tính lương HLV</button>
        <button type="button" class="kn-adm-chip" data-act="export">📥 Xuất Excel đánh giá</button>
      </div>

      <form id="knAdmForm" class="kn-adm-form">
        <input id="knAdmInput" class="kn-adm-input" type="text" placeholder="Gõ nhanh: duyệt phiếu, lương, đánh giá..." autocomplete="off" />
        <button type="submit" class="kn-adm-send">Gửi</button>
      </form>
    </div>

    <button type="button" id="knAdmFab" class="kn-adm-fab" title="Mở Trợ lý Quản trị">
      <span class="kn-adm-ring"></span>
      <span class="kn-adm-ring r2"></span>
      <span class="kn-adm-bubble b1"></span>
      <span class="kn-adm-bubble b2"></span>
      <span class="kn-adm-bubble b3"></span>
      <span class="kn-adm-img-wrap">
        <img class="kn-adm-img" src="${MASCOT_IMG}" alt="Trợ lý Quản trị" />
      </span>
      <span id="knAdmBadge" class="kn-adm-badge">0</span>
    </button>
  `;
  document.body.appendChild(root);

  const toast = document.getElementById('knAdmToast');
  const toastText = document.getElementById('knAdmToastText');
  const toastClose = document.getElementById('knAdmToastClose');
  const panel = document.getElementById('knAdmPanel');
  const body = document.getElementById('knAdmBody');
  const fab = document.getElementById('knAdmFab');
  const badge = document.getElementById('knAdmBadge');
  const minBtn = document.getElementById('knAdmMin');
  const form = document.getElementById('knAdmForm');
  const input = document.getElementById('knAdmInput');

  let toastTimer = null;

  function appendMsg(html, isUser) {
    const div = document.createElement('div');
    div.className = 'kn-adm-msg' + (isUser ? ' user' : '');
    div.innerHTML = html;
    body.appendChild(div);
    body.scrollTop = body.scrollHeight;
  }

  let _autoLoadedDG = false;

  function renderSummaryCard() {
    const pending = findPendingCount();
    const rv = findReviewSummary();

    // Nếu chưa vào tab Đánh giá bao giờ -> tự nạp ngầm 1 lần để lấy đúng 9 lượt ★
    if (!rv.totalReviews && !_autoLoadedDG && typeof loadQuanLyDanhGia === 'function') {
      _autoLoadedDG = true;
      loadQuanLyDanhGia();
      setTimeout(() => {
        if (panel.classList.contains('open')) renderSummaryCard();
      }, 600);
    }

    const hlvEl = document.getElementById('kpiTongHLV');
    const hlvNum = hlvEl ? parseInt(hlvEl.innerText, 10) : 0;
    const hlvCount = hlvNum > 0 ? `${hlvNum} HLV` : `${rv.coaches.length || 3} HLV`;

    let tip = pending > 0
      ? `Hiện có <b>${pending} phiếu đăng ký</b> đang chờ duyệt. Nên ưu tiên xử lý sớm để kịp xếp lớp.`
      : `Không có phiếu đăng ký tồn đọng. Tiến độ vận hành đang rất ổn định!`;

    if (rv.best) {
      tip += `<br>🏆 HLV nổi bật: <b>${rv.best.name}</b> (${rv.best.star.toFixed(1)}★ / ${rv.best.count} lượt).`;
    }

    body.innerHTML = `
      <div class="kn-adm-stat-row">
        <div class="kn-adm-stat">
          <div class="kn-adm-stat-label">Phiếu chờ duyệt</div>
          <div class="kn-adm-stat-val ${pending > 0 ? 'warn' : 'ok'}">${pending} phiếu</div>
        </div>
        <div class="kn-adm-stat">
          <div class="kn-adm-stat-label">Đội ngũ / Đánh giá</div>
          <div class="kn-adm-stat-val">${rv.totalReviews ? rv.totalReviews + ' lượt ★' : hlvCount}</div>
        </div>
      </div>
    `;
    appendMsg(tip, false);
  }

  function updateBadgeAndToast(showToast) {
    const pending = findPendingCount();
    if (pending > 0) {
      badge.textContent = pending > 99 ? '99+' : String(pending);
      badge.classList.add('show');
      toastText.innerHTML = `🔔 Có <b>${pending} phiếu đăng ký</b> chờ duyệt! Chạm để xử lý nhanh.`;
    } else {
      badge.classList.remove('show');
      toastText.innerHTML = `✨ Chào Quản lý! Chạm vào trợ lý để xem tóm tắt vận hành.`;
    }

    if (showToast && !panel.classList.contains('open')) {
      toast.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.remove('show'), 5200);
    }
  }

  function togglePanel(forceOpen) {
    const willOpen = typeof forceOpen === 'boolean' ? forceOpen : !panel.classList.contains('open');
    panel.classList.toggle('open', willOpen);
    if (willOpen) {
      toast.classList.remove('show');
      if (!body.children.length) renderSummaryCard();
    }
  }

  function handleAction(act) {
    if (act === 'summary') {
      renderSummaryCard();
      return;
    }
    if (act === 'duyet') {
      const ok = goToTab(['dangky', 'duyetphieu', 'phieudangky'], ['duyệt phiếu']);
      appendMsg(ok ? '✅ Đã mở mục <b>Duyệt phiếu đăng ký</b> cho bạn.' : '⚠️ Không tìm thấy tab Duyệt phiếu.', false);
      return;
    }
    if (act === 'danhgia') {
      const ok = goToTab(['danhgia'], ['đánh giá hlv', 'đánh giá']);
      if (ok && typeof loadQuanLyDanhGia === 'function') loadQuanLyDanhGia();
      setTimeout(() => {
        const rv = findReviewSummary();
        appendMsg(
          rv.totalReviews
            ? `⭐ Đã mở <b>Đánh giá HLV</b> (${rv.totalReviews} lượt). Bạn có thể lọc 1–5 sao hoặc bấm vào từng thẻ HLV.`
            : '⭐ Đã chuyển sang mục <b>Đánh giá HLV</b>.',
          false
        );
      }, 300);
      return;
    }
    if (act === 'hocbu') {
      const ok = goToTab(['hocbu'], ['học bù']);
      appendMsg(ok ? '🔄 Đã mở mục <b>Điều phối học bù</b>.' : '⚠️ Không tìm thấy tab Học bù.', false);
      return;
    }
    if (act === 'luong') {
      const ok = goToTab(['luong', 'tinhluong'], ['tính lương']);
      appendMsg(ok ? '💰 Đã mở mục <b>Tính lương HLV</b>.' : '⚠️ Không tìm thấy tab Tính lương.', false);
      return;
    }
    if (act === 'export') {
      const count = exportDanhGiaCSV();
      if (count) {
        appendMsg(`📥 Đã xuất <b>${count} lượt đánh giá</b> ra file Excel (.csv) thành công!`, false);
      } else {
        goToTab(['danhgia'], ['đánh giá hlv']);
        appendMsg('📌 Mình vừa mở tab <b>Đánh giá HLV</b> để nạp dữ liệu — bạn bấm lại nút <b>Xuất Excel đánh giá</b> một lần nữa nhé!', false);
      }
    }
  }

  /* ---------- 4. Sự kiện ---------- */
  fab.addEventListener('click', () => togglePanel());
  minBtn.addEventListener('click', () => togglePanel(false));
  toast.addEventListener('click', (e) => {
    if (e.target === toastClose) return;
    togglePanel(true);
  });
  toastClose.addEventListener('click', (e) => {
    e.stopPropagation();
    toast.classList.remove('show');
  });

  root.querySelectorAll('.kn-adm-chip').forEach(btn => {
    btn.addEventListener('click', () => handleAction(btn.getAttribute('data-act')));
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    appendMsg(q.replace(/</g, '&lt;'), true);
    input.value = '';
    const low = q.toLowerCase();

    if (low.includes('duyệt') || low.includes('đăng ký') || low.includes('phiếu')) {
      handleAction('duyet');
    } else if (low.includes('đánh giá') || low.includes('sao') || low.includes('nhận xét')) {
      handleAction('danhgia');
    } else if (low.includes('học bù') || low.includes('bù')) {
      handleAction('hocbu');
    } else if (low.includes('lương')) {
      handleAction('luong');
    } else if (low.includes('xuất') || low.includes('excel') || low.includes('csv')) {
      handleAction('export');
    } else if (low.includes('hlv') || low.includes('giáo viên') || low.includes('huấn luyện')) {
      goToTab(['giaovien'], ['quản lý huấn luyện viên']);
      appendMsg('👨‍🏫 Đã mở mục <b>Quản lý Huấn luyện viên</b>.', false);
    } else if (low.includes('doanh thu') || low.includes('tiền')) {
      goToTab(['doanhthu'], ['doanh thu']);
      appendMsg('📈 Đã mở mục <b>Quản lý Doanh thu</b>.', false);
    } else if (low.includes('kho') || low.includes('dụng cụ') || low.includes('quà')) {
      goToTab(['kho'], ['kho dụng cụ']);
      appendMsg('🎁 Đã mở mục <b>Kho dụng cụ & Quà tặng</b>.', false);
    } else {
      renderSummaryCard();
    }
  });

  setTimeout(() => updateBadgeAndToast(true), 1400);
  setInterval(() => updateBadgeAndToast(false), 6000);
})();
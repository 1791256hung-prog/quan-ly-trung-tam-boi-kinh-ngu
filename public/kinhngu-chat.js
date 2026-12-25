(function () {
  if (document.getElementById('kn-chat-root')) return;

  // Đổi đường dẫn này nếu bạn lưu ảnh cá voi tên khác (VD: 'images/ca-voi.jpg')
  const WHALE_IMG = 'images/ca-voi.png';

  // Hình cá voi dự phòng nền trong suốt nếu chưa kịp bỏ ảnh vào thư mục public/images
  const WHALE_FALLBACK_SVG =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
        <path d="M58 26c-6-9-16-8-14-1 2 5 9 7 14 7 5 0 12-2 14-7 2-7-8-8-14 1z" fill="#38bdf8" stroke="#0f172a" stroke-width="3.2"/>
        <path d="M24 70c0-21 17-33 38-33 23 0 38 12 38 29 0 14-11 23-28 23H45c-12 0-21-6-21-19z" fill="#60a5fa" stroke="#0f172a" stroke-width="3.5"/>
        <path d="M25 72c-10-1-16-9-15-16 6 2 10 6 12 10 2-5 6-9 11-10-1 7-2 12-8 16z" fill="#60a5fa" stroke="#0f172a" stroke-width="3.2"/>
        <path d="M43 86c15 2 36 1 49-7-4 7-15 11-28 11-9 0-17-1-21-4z" fill="#e0f2fe"/>
        <circle cx="67" cy="67" r="3.6" fill="#0f172a"/>
        <circle cx="88" cy="66" r="3.6" fill="#0f172a"/>
        <circle cx="62" cy="73" r="3.6" fill="#fda4af"/>
        <circle cx="92" cy="72" r="3.6" fill="#fda4af"/>
        <path d="M74 71c2 3 6 3 8 0" fill="none" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round"/>
      </svg>`
    );

  // ===== 1. CHÈN CSS GIAO DIỆN HỘP CHAT =====
  const style = document.createElement('style');
  style.textContent = `
    #kn-chat-root {
      position: fixed;
      right: 22px;
      bottom: 22px;
      z-index: 9998;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    }

    /* Bong bóng mời chat nổi cạnh cá voi */
    .kn-teaser {
      position: absolute;
      right: 88px;
      bottom: 16px;
      background: #ffffff;
      color: #0c4a6e;
      border: 1.5px solid #bae6fd;
      border-radius: 16px;
      padding: 10px 30px 10px 14px;
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
      box-shadow: 0 10px 26px rgba(2, 132, 199, 0.18);
      cursor: pointer;
      animation: knFloat 2.6s ease-in-out infinite;
    }
    .kn-teaser.hidden { display: none; }
    .kn-teaser-close {
      position: absolute;
      top: 5px;
      right: 8px;
      border: none;
      background: transparent;
      color: #94a3b8;
      font-size: 15px;
      cursor: pointer;
      line-height: 1;
    }
    .kn-teaser-close:hover { color: #0284c7; }

    /* Nút tròn chú cá voi hiệu ứng bong bóng kính trong veo */
    .kn-launcher {
      position: relative;
      width: 74px;
      height: 74px;
      border-radius: 50%;
      border: none;
      background: transparent;
      padding: 0;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.25s ease;
      animation: knFloat 3s ease-in-out infinite;
    }
    .kn-launcher:hover {
      transform: translateY(-5px) scale(1.06);
    }

    /* Quả cầu kính trong suốt + viền đôi xanh trắng */
    .kn-orb-glass {
      position: relative;
      width: 100%;
      height: 100%;
      border-radius: 50%;
      border: 2.5px solid #93c5fd;
      box-shadow:
        inset 0 0 0 3.5px rgba(255, 255, 255, 0.95),
        inset 0 10px 18px rgba(255, 255, 255, 0.85),
        inset 0 -8px 16px rgba(125, 211, 252, 0.45),
        0 10px 26px rgba(56, 189, 248, 0.34);
      background: radial-gradient(
        circle at 35% 28%,
        rgba(255, 255, 255, 0.92) 0%,
        rgba(224, 242, 254, 0.78) 58%,
        rgba(186, 230, 253, 0.72) 100%
      );
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      isolation: isolate;
    }

    /* Vệt bóng kính cong ở nửa trên quả cầu */
    .kn-orb-glass::before {
      content: "";
      position: absolute;
      top: 5px;
      left: 14%;
      width: 72%;
      height: 44%;
      border-radius: 50%;
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.78) 0%, rgba(255, 255, 255, 0) 100%);
      pointer-events: none;
      z-index: 2;
    }

    /* Tự khử sạch nền trắng của ảnh cá voi để hòa vào nền kính trong */
    .kn-orb-glass img {
      width: 82%;
      height: 82%;
      object-fit: contain;
      background: transparent;
      mix-blend-mode: multiply;
      position: relative;
      z-index: 1;
      pointer-events: none;
      transition: transform 0.3s ease;
    }
    .kn-launcher:hover .kn-orb-glass img {
      transform: scale(1.08) rotate(-5deg);
    }

    /* 2 ngôi sao 4 cánh xanh (trái) & vàng (phải) nhô ra ngoài viền */
    .kn-star {
      position: absolute;
      pointer-events: none;
      z-index: 4;
      filter: drop-shadow(0 2px 4px rgba(14, 165, 233, 0.25));
      animation: knTwinkle 2.4s ease-in-out infinite;
    }
    .kn-star-blue {
      top: 3px;
      left: 1px;
      width: 15px;
      height: 15px;
      animation-delay: 0.4s;
    }
    .kn-star-gold {
      top: -3px;
      right: 1px;
      width: 22px;
      height: 22px;
    }

    /* Chấm xanh online viền trắng dày góc dưới phải */
    .kn-launcher-dot {
      position: absolute;
      right: -1px;
      bottom: -1px;
      width: 19px;
      height: 19px;
      border-radius: 50%;
      background: #22c55e;
      border: 3.5px solid #ffffff;
      box-shadow: 0 3px 8px rgba(34, 197, 94, 0.35);
      z-index: 5;
    }

    /* Cửa sổ hộp chat kiểu mái vòm đại dương */
    .kn-window {
      position: fixed;
      right: 22px;
      bottom: 22px;
      width: 375px;
      max-width: calc(100vw - 24px);
      height: 575px;
      max-height: calc(100vh - 32px);
      display: flex;
      flex-direction: column;
      background: #f0f9ff;
      border-radius: 26px;
      border: 2px solid #7dd3fc;
      box-shadow: 0 24px 60px rgba(12, 74, 110, 0.28);
      overflow: hidden;
      z-index: 9999;
      animation: knPopIn 0.22s ease-out;
    }
    .kn-window.hidden { display: none; }

    /* Phần mái sóng biển trên cùng */
    .kn-dome {
      position: relative;
      background: linear-gradient(180deg, #bae6fd 0%, #7dd3fc 52%, #e0f2fe 100%);
      padding: 18px 18px 22px;
      text-align: center;
      border-bottom: 1px solid #bae6fd;
      flex-shrink: 0;
    }
    .kn-dome::before {
      content: "";
      position: absolute;
      left: 50%;
      top: -28px;
      transform: translateX(-50%);
      width: 220px;
      height: 82px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.42);
      border: 2px solid rgba(255, 255, 255, 0.7);
      pointer-events: none;
    }
    .kn-dome-badge {
      position: relative;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
      color: #ffffff;
      font-size: 14.5px;
      font-weight: 800;
      padding: 7px 20px;
      border-radius: 999px;
      box-shadow: 0 6px 16px rgba(3, 105, 161, 0.35);
      letter-spacing: 0.2px;
    }
    .kn-close-btn {
      position: absolute;
      top: 10px;
      right: 12px;
      z-index: 3;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: 1.5px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .kn-close-btn:hover { background: #e0f2fe; color: #0369a1; }

    /* Thanh thông tin tư vấn viên */
    .kn-agent-bar {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 16px;
      background: #ffffff;
      border-bottom: 1px solid #e0f2fe;
      flex-shrink: 0;
    }
    .kn-agent-avatar-wrap {
      width: 50px;
      height: 50px;
      border-radius: 50%;
      border: 2px solid #93c5fd;
      box-shadow: inset 0 0 0 2.5px #ffffff, 0 4px 10px rgba(56, 189, 248, 0.22);
      background: radial-gradient(circle at 35% 30%, #ffffff 0%, #e0f2fe 70%, #bae6fd 100%);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      isolation: isolate;
      flex-shrink: 0;
    }
    .kn-agent-avatar {
      width: 82%;
      height: 82%;
      object-fit: contain;
      mix-blend-mode: multiply;
    }
    .kn-agent-name-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .kn-agent-name {
      font-size: 15.5px;
      font-weight: 800;
      color: #0f172a;
    }
    .kn-agent-tag {
      background: #e0f2fe;
      color: #0369a1;
      font-size: 11px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 999px;
    }
    .kn-agent-status {
      font-size: 12px;
      color: #16a34a;
      font-weight: 600;
      margin-top: 2px;
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .kn-agent-status::before {
      content: "";
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #22c55e;
      display: inline-block;
    }

    /* Khu vực tin nhắn */
    .kn-messages {
      flex: 1;
      overflow-y: auto;
      padding: 14px 14px 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      scroll-behavior: smooth;
    }
    .kn-messages::-webkit-scrollbar { width: 5px; }
    .kn-messages::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 999px; }

    .kn-msg {
      max-width: 88%;
      padding: 11px 14px;
      border-radius: 16px;
      font-size: 13.5px;
      line-height: 1.5;
      word-wrap: break-word;
    }
    .kn-msg.bot {
      align-self: flex-start;
      background: #ffffff;
      color: #1e293b;
      border: 1px solid #dbeafe;
      border-top-left-radius: 6px;
      box-shadow: 0 3px 10px rgba(15, 23, 42, 0.04);
    }
    .kn-msg.user {
      align-self: flex-end;
      background: linear-gradient(135deg, #0284c7, #0369a1);
      color: #ffffff;
      border-bottom-right-radius: 6px;
      box-shadow: 0 4px 12px rgba(2, 132, 199, 0.22);
    }
    .kn-msg p { margin: 0 0 6px; }
    .kn-msg p:last-child { margin-bottom: 0; }
    .kn-msg ul { margin: 6px 0; padding-left: 18px; }
    .kn-msg li { margin-bottom: 4px; }

    /* Các nút lựa chọn nằm trong tin nhắn bot */
    .kn-inline-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 9px;
    }
    .kn-inline-btn {
      background: #f0f9ff;
      color: #0369a1;
      border: 1px solid #7dd3fc;
      border-radius: 999px;
      padding: 6px 11px;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.16s ease;
    }
    .kn-inline-btn:hover {
      background: #0284c7;
      color: #ffffff;
      border-color: #0284c7;
    }
    .kn-cta-link {
      display: inline-block;
      margin-top: 8px;
      background: linear-gradient(135deg, #f59e0b, #ea580c);
      color: #ffffff !important;
      text-decoration: none;
      font-weight: 700;
      font-size: 12.5px;
      padding: 7px 14px;
      border-radius: 999px;
    }
    .kn-cta-link:hover { filter: brightness(1.06); }

    /* Thẻ hiển thị lớp học / phiếu tra cứu */
    .kn-mini-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-left: 3.5px solid #0284c7;
      border-radius: 10px;
      padding: 8px 10px;
      margin-top: 7px;
      font-size: 12.5px;
      line-height: 1.45;
    }

    /* Thanh nút gợi ý kéo ngang phía trên ô nhập */
    .kn-quick-bar {
      display: flex;
      gap: 7px;
      overflow-x: auto;
      padding: 8px 12px 6px;
      background: #e0f2fe;
      border-top: 1px solid #bae6fd;
      flex-shrink: 0;
      scrollbar-width: thin;
      scrollbar-color: #94a3b8 transparent;
    }
    .kn-quick-bar::-webkit-scrollbar { height: 5px; }
    .kn-quick-bar::-webkit-scrollbar-thumb { background: #94a3b8; border-radius: 999px; }
    .kn-quick-chip {
      flex: 0 0 auto;
      background: #ffffff;
      color: #0c4a6e;
      border: 1px solid #bae6fd;
      border-radius: 999px;
      padding: 6px 12px;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.16s ease;
    }
    .kn-quick-chip:hover {
      background: #0284c7;
      color: #ffffff;
      border-color: #0284c7;
    }

    /* Thanh nhập tin nhắn dưới cùng */
    .kn-input-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 12px 12px;
      background: #e0f2fe;
      flex-shrink: 0;
    }
    .kn-input {
      flex: 1;
      border: 1.5px solid #bae6fd;
      background: #ffffff;
      border-radius: 999px;
      padding: 10px 15px;
      font-size: 13.5px;
      color: #0f172a;
      outline: none;
    }
    .kn-input:focus { border-color: #0284c7; }
    .kn-send-btn {
      border: none;
      border-radius: 999px;
      background: linear-gradient(135deg, #0284c7, #0369a1);
      color: #ffffff;
      font-weight: 700;
      font-size: 13.5px;
      padding: 10px 16px;
      cursor: pointer;
      white-space: nowrap;
      box-shadow: 0 4px 12px rgba(2, 132, 199, 0.28);
    }
    .kn-send-btn:hover { filter: brightness(1.07); }

    @keyframes knPopIn {
      from { opacity: 0; transform: translateY(16px) scale(0.95); }
      to   { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes knFloat {
      0%, 100% { transform: translateY(0); }
      50%      { transform: translateY(-4px); }
    }
    @keyframes knTwinkle {
      0%, 100% { transform: scale(1); opacity: 0.9; }
      50%      { transform: scale(1.25); opacity: 1; }
    }
  `;
  document.head.appendChild(style);

  // ===== 2. TẠO KHUNG HTML HỘP CHAT =====
  const root = document.createElement('div');
  root.id = 'kn-chat-root';
  root.innerHTML = `
    <div id="knTeaser" class="kn-teaser hidden">
      <span>Chạm vào Kình Ngư để chọn lớp nhé! 🐳</span>
      <button type="button" class="kn-teaser-close" id="knTeaserClose" title="Ẩn">×</button>
    </div>

    <button type="button" id="knLauncher" class="kn-launcher" title="Trò chuyện với Bé Kình Ngư">
      <div class="kn-orb-glass">
        <img id="knLauncherImg" src="${WHALE_IMG}" alt="Bé Kình Ngư" />
      </div>
      <!-- Sao xanh nhỏ góc trái trên -->
      <svg class="kn-star kn-star-blue" viewBox="0 0 24 24">
        <path d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2Z" fill="#60a5fa"/>
      </svg>
      <!-- Sao vàng góc phải trên -->
      <svg class="kn-star kn-star-gold" viewBox="0 0 24 24">
        <path d="M12 1L15 9L23 12L15 15L12 23L9 15L1 12L9 9Z" fill="#fbbf24"/>
      </svg>
      <span class="kn-launcher-dot"></span>
    </button>

    <div id="knWindow" class="kn-window hidden">
      <div class="kn-dome">
        <div class="kn-dome-badge">🐳 Nhà Kình Ngư</div>
        <button type="button" id="knCloseBtn" class="kn-close-btn" title="Thu gọn">×</button>
      </div>

      <div class="kn-agent-bar">
        <div class="kn-agent-avatar-wrap">
          <img id="knAgentImg" class="kn-agent-avatar" src="${WHALE_IMG}" alt="Bé Kình Ngư" />
        </div>
        <div>
          <div class="kn-agent-name-row">
            <span class="kn-agent-name">Bé Kình Ngư</span>
            <span class="kn-agent-tag">Tư vấn viên</span>
          </div>
          <div class="kn-agent-status">Kình Ngư đang nghe nè</div>
        </div>
      </div>

      <div id="knMessages" class="kn-messages"></div>

      <div class="kn-quick-bar">
        <button type="button" class="kn-quick-chip" data-action="goi_y">🎯 Gợi ý khóa</button>
        <button type="button" class="kn-quick-chip" data-action="lop_trong">📅 Lớp còn chỗ</button>
        <button type="button" class="kn-quick-chip" data-action="tinh_tien">💰 Tính học phí</button>
        <button type="button" class="kn-quick-chip" data-action="tra_cuu">🔍 Tra cứu phiếu</button>
        <button type="button" class="kn-quick-chip" data-action="nhat_nuoc">🏊 Nhát nước</button>
        <button type="button" class="kn-quick-chip" data-action="suat_hoc">⏰ 9 suất học</button>
        <button type="button" class="kn-quick-chip" data-action="dia_diem">📍 Vé & Bể bơi</button>
        <button type="button" class="kn-quick-chip" data-action="lien_he">📞 Gặp Mr. Thuận</button>
      </div>

      <form id="knForm" class="kn-input-bar">
        <input id="knInput" class="kn-input" type="text" placeholder="Hỏi Kình Ngư..." autocomplete="off" />
        <button type="submit" class="kn-send-btn">💬 Gửi</button>
      </form>
    </div>
  `;
  document.body.appendChild(root);

  // Gắn ảnh dự phòng nếu file ca-voi.png chưa tồn tại
  ['knLauncherImg', 'knAgentImg'].forEach(id => {
    const img = document.getElementById(id);
    img.onerror = function () {
      this.onerror = null;
      this.src = WHALE_FALLBACK_SVG;
    };
  });

  // ===== 3. TRẠNG THÁI & TIỆN ÍCH =====
  const launcher = document.getElementById('knLauncher');
  const win = document.getElementById('knWindow');
  const closeBtn = document.getElementById('knCloseBtn');
  const teaser = document.getElementById('knTeaser');
  const teaserClose = document.getElementById('knTeaserClose');
  const messagesEl = document.getElementById('knMessages');
  const form = document.getElementById('knForm');
  const input = document.getElementById('knInput');

  let hasGreeted = false;
  let waitingLookup = false;
  let recommendState = { doiTuong: null };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normText(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .trim();
  }

  function formatVnd(n) {
    return Number(n || 0).toLocaleString('vi-VN') + ' ₫';
  }

  function scrollBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function addUserMsg(text) {
    const div = document.createElement('div');
    div.className = 'kn-msg user';
    div.textContent = text;
    messagesEl.appendChild(div);
    scrollBottom();
  }

  function addBotMsg(html, buttons = []) {
    const div = document.createElement('div');
    div.className = 'kn-msg bot';
    div.innerHTML = html;

    if (buttons.length > 0) {
      const wrap = document.createElement('div');
      wrap.className = 'kn-inline-actions';
      buttons.forEach(btn => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'kn-inline-btn';
        b.textContent = btn.label;
        b.onclick = () => btn.onClick();
        wrap.appendChild(b);
      });
      div.appendChild(wrap);
    }

    messagesEl.appendChild(div);
    scrollBottom();
  }

  async function fetchFirstArray(urls) {
    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const data = await res.json();
        if (Array.isArray(data)) return data;
        if (data && Array.isArray(data.data)) return data.data;
        if (data && Array.isArray(data.recordset)) return data.recordset;
      } catch (_) {}
    }
    return null;
  }

  // ===== 4. CÁC LUỒNG TƯƠNG TÁC THÔNG MINH =====

  // 4A. Gợi ý khóa học (hỏi nhanh 2 câu)
  function startRecommendFlow() {
    waitingLookup = false;
    recommendState = { doiTuong: null };
    addBotMsg(
      `<p>Để Kình Ngư chọn khóa chuẩn nhất cho bạn nhé! 🐳</p>
       <p><strong>Câu 1/2:</strong> Bạn đang tìm lớp học bơi cho ai nè?</p>`,
      [
        { label: '👶 Trẻ em (6–14 tuổi)', onClick: () => pickRecommendStep2('tre_em', 'Trẻ em (6–14 tuổi)') },
        { label: '🧑 Người lớn', onClick: () => pickRecommendStep2('nguoi_lon', 'Người lớn') },
        { label: '👨‍👩‍👧 Nhóm bạn / Gia đình', onClick: () => pickRecommendStep2('nhom', 'Nhóm bạn / Gia đình') }
      ]
    );
  }

  function pickRecommendStep2(doiTuong, label) {
    addUserMsg(label);
    recommendState.doiTuong = doiTuong;
    addBotMsg(
      `<p><strong>Câu 2/2:</strong> Bạn ưu tiên hình thức học nào nhất?</p>`,
      [
        { label: '💰 Tiết kiệm (Lớp nhóm 1,6tr)', onClick: () => finishRecommend('nhom_tiet_kiem', 'Tiết kiệm (Lớp nhóm)') },
        { label: '🎯 Kèm sát 1:1 / 1:2 nhanh biết bơi', onClick: () => finishRecommend('kem_rieng', 'Kèm sát 1:1 / 1:2') },
        { label: '🏆 Bơi nâng cao 4 kiểu', onClick: () => finishRecommend('nang_cao', 'Bơi nâng cao 4 kiểu') }
      ]
    );
  }

  function finishRecommend(kieuHoc, label) {
    addUserMsg(label);
    const dt = recommendState.doiTuong;
    let html = '';

    if (kieuHoc === 'kem_rieng') {
      html =
        `<p>🐳 <strong>Gợi ý chuẩn nhất cho bạn:</strong></p>
         <div class="kn-mini-card">
           <strong>Khóa Kèm riêng 1:1 hoặc 1:2</strong><br/>
           • Kèm 1:1: <strong>5.000.000 ₫/HV</strong> (lịch linh hoạt, nhanh biết bơi nhất)<br/>
           • Kèm 1:2: <strong>3.000.000 ₫/HV</strong> (đi cùng bạn bè/người thân)<br/>
           • Kèm 1:3: <strong>2.500.000 ₫/HV</strong><br/>
           • HLV gợi ý: <strong>HLV Phạm Hải Nam</strong> (8+ năm KN kèm riêng)
         </div>
         <a class="kn-cta-link" href="hocvien.html">Đăng ký khóa học ngay ›</a>`;
    } else if (kieuHoc === 'nang_cao') {
      html =
        `<p>🐳 <strong>Gợi ý chuẩn nhất cho bạn:</strong></p>
         <div class="kn-mini-card">
           <strong>Khóa 2 – Bơi Nâng Cao (Sải, Ngửa, Bướm)</strong><br/>
           • Học phí lớp nhóm: <strong>1.600.000 ₫/khóa</strong> (15 buổi, đã gồm vé bể)<br/>
           • HLV gợi ý: <strong>HLV Lê Thùy Linh</strong> (Cựu VĐV đội tuyển tỉnh)
         </div>
         <a class="kn-cta-link" href="hocvien.html">Xem lớp & Đăng ký ngay ›</a>`;
    } else if (dt === 'tre_em') {
      html =
        `<p>🐳 <strong>Gợi ý chuẩn nhất cho bé:</strong></p>
         <div class="kn-mini-card">
           <strong>Khóa 1 – Cơ bản Trẻ em</strong><br/>
           • Học phí: <strong>1.600.000 ₫/khóa</strong> (15 buổi, 5–7 bé/lớp, đã gồm vé bể)<br/>
           • Ưu đãi nhóm bé: Từ <strong>2 bé</strong> tặng kính/mũ bơi; từ <strong>3 bé</strong> giảm thêm <strong>100.000 ₫/bé</strong>!<br/>
           • HLV gợi ý: <strong>HLV Trần Anh Tuấn</strong> (chuyên tâm lý bé nhát nước)
         </div>
         <a class="kn-cta-link" href="hocvien.html">Đăng ký cho bé ngay ›</a>`;
    } else if (dt === 'nhom') {
      html =
        `<p>🐳 <strong>Gợi ý cho nhóm bạn / gia đình:</strong></p>
         <div class="kn-mini-card">
           • Nếu là <strong>nhóm 2–3 người thân/bạn bè muốn học riêng:</strong> Chọn <strong>Kèm 1:2 (3.000.000 ₫/HV)</strong> hoặc <strong>Kèm 1:3 (2.500.000 ₫/HV)</strong>.<br/>
           • Nếu là <strong>nhóm từ 2 bé trở lên học lớp Trẻ em (1.600.000 ₫/bé):</strong> Được tặng kính/mũ bơi; từ 3 bé giảm thêm 100.000 ₫/bé!
         </div>
         <a class="kn-cta-link" href="hocvien.html">Đăng ký nhóm ngay ›</a>`;
    } else {
      html =
        `<p>🐳 <strong>Gợi ý chuẩn nhất cho bạn:</strong></p>
         <div class="kn-mini-card">
           <strong>Khóa 1 – Cơ bản Người lớn</strong><br/>
           • Học phí: <strong>1.600.000 ₫/khóa</strong> (15 buổi, 5–7 HV/lớp, đã gồm vé bể)<br/>
           • Cam kết biết bơi Ếch & đứng nước an toàn, linh hoạt 9 suất học/ngày.<br/>
           • HLV gợi ý: <strong>HLV Lê Thùy Linh</strong>
         </div>
         <a class="kn-cta-link" href="hocvien.html">Đăng ký khóa học ngay ›</a>`;
    }
    addBotMsg(html);
  }

  // 4B. Tính thử học phí & ưu đãi
  function startTuitionCalc() {
    waitingLookup = false;
    addBotMsg(
      `<p>Bạn muốn Kình Ngư tính thử học phí cho loại lớp nào nè? 💰</p>`,
      [
        { label: '👶 Lớp Trẻ em (1,6tr)', onClick: () => askStudentCount('tre_em', 'Lớp nhóm Trẻ em') },
        { label: '🧑 Lớp Người lớn (1,6tr)', onClick: () => askStudentCount('nguoi_lon', 'Lớp nhóm Người lớn') },
        { label: '👥 Kèm 1:2 (3tr/HV)', onClick: () => showTuitionResult('kem12', 2) },
        { label: '👥 Kèm 1:3 (2,5tr/HV)', onClick: () => showTuitionResult('kem13', 3) },
        { label: '⭐ Kèm 1:1 (5tr)', onClick: () => showTuitionResult('kem11', 1) }
      ]
    );
  }

  function askStudentCount(type, label) {
    addUserMsg(label);
    addBotMsg(
      `<p>Bạn dự định đăng ký cho <strong>mấy học viên</strong>?</p>`,
      [
        { label: '1 học viên', onClick: () => showTuitionResult(type, 1) },
        { label: '2 học viên', onClick: () => showTuitionResult(type, 2) },
        { label: '3 học viên', onClick: () => showTuitionResult(type, 3) },
        { label: '4 học viên', onClick: () => showTuitionResult(type, 4) }
      ]
    );
  }

  function showTuitionResult(type, count) {
    const labels = {
      tre_em: `${count} bé (Lớp Trẻ em)`,
      nguoi_lon: `${count} người (Lớp Người lớn)`,
      kem12: 'Kèm 1:2 (2 học viên)',
      kem13: 'Kèm 1:3 (3 học viên)',
      kem11: 'Kèm 1:1 (1 học viên)'
    };
    addUserMsg(labels[type]);

    let donGia = 1600000;
    let giamMoiHV = 0;
    let quaTang = 'Không áp dụng';
    let tenGoi = 'Lớp nhóm';

    if (type === 'tre_em') {
      tenGoi = 'Lớp nhóm Trẻ em';
      if (count >= 2) quaTang = '🎁 Tặng Kính bơi hoặc Mũ bơi cho mỗi bé';
      if (count >= 3) giamMoiHV = 100000;
    } else if (type === 'nguoi_lon') {
      tenGoi = 'Lớp nhóm Người lớn';
    } else if (type === 'kem12') {
      tenGoi = 'Lớp Kèm 1:2';
      donGia = 3000000;
    } else if (type === 'kem13') {
      tenGoi = 'Lớp Kèm 1:3';
      donGia = 2500000;
    } else if (type === 'kem11') {
      tenGoi = 'Lớp Kèm 1:1';
      donGia = 5000000;
    }

    const thucThuMoiHV = donGia - giamMoiHV;
    const tongTien = thucThuMoiHV * count;

    addBotMsg(
      `<p>📊 <strong>Bảng dự tính học phí (${tenGoi}):</strong></p>
       <div class="kn-mini-card">
         • Số lượng: <strong>${count} học viên</strong><br/>
         • Học phí niêm yết: <strong>${formatVnd(donGia)}/HV</strong><br/>
         • Giảm ưu đãi nhóm: <strong>${giamMoiHV > 0 ? '-' + formatVnd(giamMoiHV) + '/HV' : '0 ₫'}</strong><br/>
         • Quà tặng: <strong>${quaTang}</strong><br/>
         👉 <strong>Tổng dự kiến: ${formatVnd(tongTien)}</strong><br/>
         <em>(Đã bao gồm toàn bộ vé vào bể bơi KS Park View)</em>
       </div>
       <a class="kn-cta-link" href="hocvien.html">Đăng ký giữ chỗ ngay ›</a>`
    );
  }

  // 4C. Kéo dữ liệu thật từ SQL: Xem lớp còn chỗ theo buổi
  function askOpenClassesShift() {
    waitingLookup = false;
    addBotMsg(
      `<p>Bạn muốn Kình Ngư kiểm tra <strong>lớp còn chỗ</strong> theo khung giờ nào? 📅</p>`,
      [
        { label: '🌅 Buổi Sáng', onClick: () => fetchOpenClasses('sang', 'Lớp còn chỗ Buổi Sáng') },
        { label: '🌤️ Buổi Chiều', onClick: () => fetchOpenClasses('chieu', 'Lớp còn chỗ Buổi Chiều') },
        { label: '🌙 Buổi Tối', onClick: () => fetchOpenClasses('toi', 'Lớp còn chỗ Buổi Tối') },
        { label: '📋 Tất cả lớp', onClick: () => fetchOpenClasses('all', 'Xem tất cả lớp còn chỗ') }
      ]
    );
  }

  function detectShift(lop) {
    const ca = String(lop.MaCa || lop.TenCa || '').toUpperCase();
    const gio = String(lop.GioBatDau || lop.KhungGio || lop.ThoiGian || '');
    const matchHour = gio.match(/(\d{1,2})[:h]/);
    if (matchHour) {
      const h = parseInt(matchHour[1], 10);
      if (h < 12) return 'sang';
      if (h < 18) return 'chieu';
      return 'toi';
    }
    if (/CA0?[1-4]\b/.test(ca) || normText(ca).includes('sang')) return 'sang';
    if (/CA0?[5-7]\b/.test(ca) || normText(ca).includes('chieu')) return 'chieu';
    if (/CA0?[8-9]\b/.test(ca) || normText(ca).includes('toi')) return 'toi';
    return 'other';
  }

  async function fetchOpenClasses(shift, userLabel) {
    if (userLabel) addUserMsg(userLabel);
    const ds = await fetchFirstArray([
      '/api/lophoc',
      '/api/lophoc/dangmo',
      '/api/lop-hoc',
      '/api/lop'
    ]);

    if (!ds) {
      addBotMsg(
        `<p>Kình Ngư đang chưa kết nối được danh sách lớp trực tiếp từ máy chủ. Bạn xem lịch lớp đang mở mới nhất tại trang đăng ký nhé! 🐳</p>
         <a class="kn-cta-link" href="hocvien.html">Xem danh sách lớp đang mở ›</a>`
      );
      return;
    }

    const filtered = ds.filter(l => {
      const tt = normText(l.TrangThai || 'dangmo');
      if (tt.includes('dong') || tt.includes('ketthuc') || tt.includes('huy') || tt.includes('daday')) return false;
      const siSo = Number(l.SiSoHienTai ?? l.SoHocVien ?? l.DaDangKy ?? 0);
      const max = Number(l.SiSoToiDa ?? l.SoLuongToiDa ?? l.MaxHV ?? 7);
      if (max > 0 && siSo >= max) return false;
      if (shift === 'all') return true;
      return detectShift(l) === shift;
    });

    if (filtered.length === 0) {
      addBotMsg(
        `<p>Hiện khung giờ này chưa có lớp trống hoặc các lớp đã đủ học viên rồi 🐳 Bạn thử chọn buổi khác hoặc gọi <strong>Mr. Thuận (0911.345.369)</strong> để mở thêm ca nhé!</p>`,
        [
          { label: '📋 Xem tất cả lớp còn chỗ', onClick: () => fetchOpenClasses('all', 'Xem tất cả lớp còn chỗ') }
        ]
      );
      return;
    }

    const top = filtered.slice(0, 5);
    const cardsHtml = top.map(l => {
      const ma = escapeHtml(l.MaLop || 'Lớp');
      const khoa = escapeHtml(l.TenKhoaHoc || l.TenKhoa || l.MaKhoaHoc || 'Khóa bơi Kình Ngư');
      const lich = escapeHtml(l.LichHoc || 'Linh hoạt');
      const caText = escapeHtml(
        l.GioBatDau && l.GioKetThuc
          ? `${l.MaCa ? l.MaCa + ' ' : ''}(${String(l.GioBatDau).slice(0, 5)}–${String(l.GioKetThuc).slice(0, 5)})`
          : (l.TenCa || l.MaCa || 'Theo ca đăng ký')
      );
      const gv = escapeHtml(l.TenGV || l.HoTenGV || l.TenHLV || 'HLV Kình Ngư');
      const siSo = Number(l.SiSoHienTai ?? l.SoHocVien ?? l.DaDangKy ?? 0);
      const max = Number(l.SiSoToiDa ?? l.SoLuongToiDa ?? l.MaxHV ?? 7);
      const conCho = Math.max(0, max - siSo);
      return `
        <div class="kn-mini-card">
          <strong>${ma} — ${khoa}</strong><br/>
          📅 Lịch: ${lich} • ⏰ ${caText}<br/>
          🧑‍🏫 HLV: ${gv} • ✅ Còn <strong>${conCho}/${max} chỗ</strong>
        </div>`;
    }).join('');

    const extra = filtered.length > 5 ? `<p style="margin-top:6px;"><em>...và còn ${filtered.length - 5} lớp khác trên trang đăng ký.</em></p>` : '';
    addBotMsg(
      `<p>🐳 Hiện có <strong>${filtered.length} lớp</strong> đang còn chỗ:</p>
       ${cardsHtml}${extra}
       <a class="kn-cta-link" href="hocvien.html">Chọn lớp & Đăng ký ngay ›</a>`
    );
  }

  // 4D. Tra cứu phiếu đăng ký theo SĐT hoặc mã PDK
  function askLookupPrompt() {
    waitingLookup = true;
    addBotMsg(
      `<p>Bạn nhập <strong>Số điện thoại</strong> (VD: <code>0911345369</code>) hoặc <strong>Mã phiếu</strong> (VD: <code>PDK80</code>) vào ô bên dưới rồi bấm Gửi, Kình Ngư kiểm tra ngay cho bạn nhé! 🔍</p>`
    );
    input.focus();
  }

  async function runLookup(queryText) {
    waitingLookup = false;
    const q = String(queryText || '').trim().toUpperCase();
    const digits = q.replace(/\D/g, '');

    const ds = await fetchFirstArray([
      '/api/phieudangky',
      '/api/phieu-dang-ky'
    ]);

    if (!ds) {
      addBotMsg(
        `<p>Kình Ngư chưa truy vấn được danh sách phiếu lúc này. Bạn nhắn Zalo/gọi <strong>Mr. Thuận (0911.345.369)</strong> để kiểm tra nhanh nhé! 🐳</p>`
      );
      return;
    }

    const found = ds.filter(p => {
      const ma = String(p.MaPhieu || p.MaPDK || '').toUpperCase();
      const sdt = String(p.SoDienThoai || p.SDT || p.DienThoai || '').replace(/\D/g, '');
      if (q.startsWith('PDK') && ma === q) return true;
      if (digits.length >= 9 && sdt && sdt === digits) return true;
      return false;
    });

    if (found.length === 0) {
      addBotMsg(
        `<p>Kình Ngư chưa tìm thấy phiếu đăng ký nào khớp với <strong>${escapeHtml(queryText)}</strong> 🐳 Bạn kiểm tra lại đúng SĐT/mã phiếu hoặc đăng ký mới nhé!</p>`,
        [{ label: '🔍 Thử tra cứu số khác', onClick: () => askLookupPrompt() }]
      );
      return;
    }

    const statusLabel = (tt) => {
      const k = normText(tt);
      if (k.includes('choduyet')) return '⏳ Chờ quản lý duyệt';
      if (k.includes('chothanhtoan')) return '💳 Đã duyệt — Chờ thanh toán';
      if (k.includes('daxeplop') || k.includes('dathanhtoan') || k.includes('hoanthanh')) return '✅ Đã xác nhận & Xếp lớp';
      if (k.includes('huy')) return '❌ Đã hủy';
      return tt || 'Đang xử lý';
    };

    const cards = found.slice(0, 3).map(p => {
      const ma = escapeHtml(p.MaPhieu || p.MaPDK || '');
      const ten = escapeHtml(p.HoTen || p.HoTenHV || p.TenHocVien || 'Học viên');
      const khoa = escapeHtml(p.TenKhoaHoc || p.MaKhoaHoc || '');
      const lop = escapeHtml(p.MaLop || p.MaLopDeXuat || 'Đang xếp lớp');
      const hp = p.HocPhiThucThu || p.HocPhiNiemyet;
      return `
        <div class="kn-mini-card">
          <strong>${ma} — ${ten}</strong><br/>
          📘 Khóa: ${khoa}<br/>
          🏊 Lớp: <strong>${lop}</strong>${hp ? ` • 💰 ${formatVnd(hp)}` : ''}<br/>
          📌 Trạng thái: <strong>${escapeHtml(statusLabel(p.TrangThai))}</strong>
        </div>`;
    }).join('');

    addBotMsg(`<p>🔍 Kình Ngư tìm thấy <strong>${found.length} phiếu</strong> khớp thông tin:</p>${cards}`);
  }

  // ===== 5. XỬ LÝ NÚT GỢI Ý NHANH & TỪ KHÓA TỰ DO =====
  function handleAction(action) {
    const actionLabels = {
      goi_y: 'Gợi ý khóa học cho mình',
      lop_trong: 'Xem lớp đang còn chỗ',
      tinh_tien: 'Tính thử học phí & ưu đãi',
      tra_cuu: 'Tra cứu phiếu đăng ký',
      nhat_nuoc: 'Nhát nước / Chưa biết bơi học được không?',
      suat_hoc: '9 suất học mỗi ngày gồm mấy giờ?',
      dia_diem: 'Địa điểm bể bơi & vé vào cổng',
      lien_he: 'Liên hệ tư vấn trực tiếp Mr. Thuận'
    };
    if (actionLabels[action]) addUserMsg(actionLabels[action]);

    switch (action) {
      case 'goi_y':
        return startRecommendFlow();
      case 'lop_trong':
        return askOpenClassesShift();
      case 'tinh_tien':
        return startTuitionCalc();
      case 'tra_cuu':
        return askLookupPrompt();
      case 'nhat_nuoc':
        waitingLookup = false;
        return addBotMsg(
          `<p>Hoàn toàn học được bạn nhé! 💙</p>
           <ul>
             <li>100% HLV <strong>trực tiếp xuống nước kèm sát</strong> từng động tác, giúp làm quen nước và hết sợ chỉ sau 2–3 buổi đầu.</li>
             <li>Cam kết <strong>biết bơi chuẩn kỹ thuật & đứng nước an toàn</strong> sau khóa 15 buổi.</li>
             <li>Gợi ý: <strong>HLV Trần Anh Tuấn</strong> (chuyên bé nhát nước) hoặc <strong>HLV Phạm Hải Nam</strong> (kèm 1:1 cho người lớn).</li>
           </ul>
           <a class="kn-cta-link" href="hocvien.html">Đăng ký học thử / Khóa cơ bản ›</a>`
        );
      case 'suat_hoc':
        waitingLookup = false;
        return addBotMsg(
          `<p>⏰ Trung tâm Kình Ngư mở <strong>9 suất học mỗi ngày</strong> rất dễ xếp lịch:</p>
           <ul>
             <li><strong>Buổi Sáng (4 suất):</strong> Bắt đầu từ 05:30 – 09:30</li>
             <li><strong>Buổi Chiều (3 suất):</strong> Bắt đầu từ 15:30 – 18:30</li>
             <li><strong>Buổi Tối (2 suất):</strong> Bắt đầu từ 18:30 – 20:30</li>
           </ul>
           <p>Bận việc đột xuất hoặc trời mưa đều được hỗ trợ <strong>bảo lưu & xếp lịch học bù</strong> linh hoạt!</p>`,
          [{ label: '📅 Kiểm tra lớp còn chỗ ngay', onClick: () => askOpenClassesShift() }]
        );
      case 'dia_diem':
        waitingLookup = false;
        return addBotMsg(
          `<p>📍 <strong>Địa điểm học:</strong> Bể bơi Khách sạn Park View, TP. Huế (nước sạch chuẩn khách sạn, có mái che & khu ngồi chờ thoáng mát).</p>
           <p>🎟️ <strong>Vé vào bể bơi:</strong> Học phí đã <strong>bao gồm 100% vé vào cổng</strong> suốt khóa học — không thu thêm bất kỳ phụ phí nào!</p>`
        );
      case 'lien_he':
        waitingLookup = false;
        return addBotMsg(
          `<p>📞 Bạn cần xếp lịch riêng hoặc tư vấn gấp, liên hệ trực tiếp Quản lý trung tâm nhé:</p>
           <div class="kn-mini-card">
             <strong>Mr. Thuận — CLB Bơi Kình Ngư Huế</strong><br/>
             ☎️ Hotline / Zalo 1: <a href="tel:0911345369"><strong>0911.345.369</strong></a><br/>
             ☎️ Hotline / Zalo 2: <a href="tel:0935152267"><strong>0935.152.267</strong></a>
           </div>`
        );
    }
  }

  function handleUserText(raw) {
    const text = raw.trim();
    if (!text) return;
    addUserMsg(text);

    const n = normText(text);
    const digits = text.replace(/\D/g, '');

    // Tự động nhận diện mã PDK hoặc số điện thoại để tra cứu luôn
    if (waitingLookup || /^pdk\d+/i.test(text) || (digits.length >= 9 && digits.length <= 11 && /^\+?[\d\s.-]+$/.test(text))) {
      return runLookup(text);
    }

    if (n.includes('tra cuu') || n.includes('phieu') || n.includes('trang thai')) {
      return askLookupPrompt();
    }
    if (n.includes('con cho') || n.includes('lop nao') || n.includes('lich mo') || n.includes('buoi sang') || n.includes('buoi chieu') || n.includes('buoi toi')) {
      if (n.includes('sang')) return fetchOpenClasses('sang');
      if (n.includes('chieu')) return fetchOpenClasses('chieu');
      if (n.includes('toi')) return fetchOpenClasses('toi');
      return askOpenClassesShift();
    }
    if (n.includes('kem 1:2') || n.includes('kem 1-2') || n.includes('1:2') || n.includes('1-2')) {
      return showTuitionResult('kem12', 2);
    }
    if (n.includes('kem 1:3') || n.includes('kem 1-3') || n.includes('1:3') || n.includes('1-3')) {
      return showTuitionResult('kem13', 3);
    }
    if (n.includes('kem 1:1') || n.includes('kem 1-1') || n.includes('1:1') || n.includes('1-1')) {
      return showTuitionResult('kem11', 1);
    }
    if (n.includes('hoc phi') || n.includes('gia') || n.includes('bao nhieu') || n.includes('tien')) {
      return addBotMsg(
        `<p>💰 <strong>Bảng học phí Kình Ngư Huế</strong> (đã gồm vé bể bơi):</p>
         <ul>
           <li><strong>Lớp nhóm (Trẻ em / Người lớn):</strong> 1.600.000 ₫/khóa (15 buổi)</li>
           <li><strong>Kèm 1:3:</strong> 2.500.000 ₫/HV</li>
           <li><strong>Kèm 1:2:</strong> 3.000.000 ₫/HV</li>
           <li><strong>Kèm 1:1:</strong> 5.000.000 ₫/HV</li>
         </ul>`,
        [{ label: '💰 Tính thử học phí & ưu đãi', onClick: () => startTuitionCalc() }]
      );
    }
    if (n.includes('uu dai') || n.includes('giam gia') || n.includes('qua') || n.includes('kinh') || n.includes('mu')) {
      return addBotMsg(
        `<p>🎁 <strong>Chính sách ưu đãi nhóm Trẻ em:</strong></p>
         <ul>
           <li>Nhóm từ <strong>2 bé trở lên:</strong> Tặng ngay <strong>Kính bơi hoặc Mũ bơi</strong> cho mỗi bé.</li>
           <li>Nhóm từ <strong>3 bé trở lên:</strong> Giảm thêm <strong>100.000 ₫/bé</strong> (cộng kèm quà tặng).</li>
         </ul>
         <p><em>Lưu ý: Các lớp Kèm riêng (1:1, 1:2, 1:3) và Người lớn thu đúng giá niêm yết.</em></p>`
      );
    }
    if (n.includes('hlv') || n.includes('giao vien') || n.includes('thay') || n.includes('co')) {
      return addBotMsg(
        `<p>🧑‍🏫 <strong>Đội ngũ HLV tiêu biểu của Kình Ngư:</strong></p>
         <ul>
           <li><strong>HLV Trần Anh Tuấn:</strong> Chuyên Trẻ em & xử lý tâm lý sợ nước (7+ năm KN).</li>
           <li><strong>HLV Lê Thùy Linh:</strong> Chuyên Người lớn & 4 kiểu bơi nâng cao (6+ năm KN).</li>
           <li><strong>HLV Phạm Hải Nam:</strong> Chuyên kèm riêng 1:1, 1:2 & cấp tốc (8+ năm KN).</li>
         </ul>`
      );
    }
    if (n.includes('hoc bu') || n.includes('bao luu') || n.includes('mua') || n.includes('ban') || n.includes('nghi')) {
      return addBotMsg(
        `<p>☔ Nếu bé hoặc bạn bận việc, bị ốm hay gặp trời mưa, chỉ cần báo trước cho trung tâm/HLV — hệ thống sẽ <strong>bảo lưu buổi học và xếp lịch học bù</strong> miễn phí vào ca phù hợp!</p>`
      );
    }
    if (n.includes('nhat nuoc') || n.includes('so nuoc') || n.includes('chua biet boi')) {
      return handleAction('nhat_nuoc');
    }
    if (n.includes('gio') || n.includes('suat') || n.includes('lich hoc')) {
      return handleAction('suat_hoc');
    }
    if (n.includes('dia chi') || n.includes('o dau') || n.includes('ve') || n.includes('park view')) {
      return handleAction('dia_diem');
    }
    if (n.includes('goi') || n.includes('sdt') || n.includes('zalo') || n.includes('thuan') || n.includes('lien he')) {
      return handleAction('lien_he');
    }
    if (n.includes('goi y') || n.includes('chon khoa') || n.includes('tu van')) {
      return startRecommendFlow();
    }
    if (n.includes('xin chao') || n.includes('hello') || n === 'hi' || n.includes('chao')) {
      return addBotMsg(`<p>Hí chào bạn! 🐳 Bạn cần Kình Ngư tư vấn khóa học, tính học phí hay kiểm tra lớp còn chỗ nè?</p>`, [
        { label: '🎯 Gợi ý khóa cho mình', onClick: () => startRecommendFlow() },
        { label: '📅 Xem lớp còn chỗ', onClick: () => askOpenClassesShift() }
      ]);
    }

    // Câu hỏi ngoài phạm vi
    addBotMsg(
      `<p>Kình Ngư chưa hiểu rõ câu này lắm 🐳 Mình chuyên tư vấn về <strong>khóa học, học phí, lịch lớp còn chỗ và tra cứu phiếu</strong> của trung tâm Kình Ngư.</p>
       <p>Bạn chọn nhanh mục bên dưới hoặc gọi <strong>Mr. Thuận (0911.345.369)</strong> nhé!</p>`,
      [
        { label: '🎯 Gợi ý khóa học', onClick: () => startRecommendFlow() },
        { label: '📅 Lớp còn chỗ', onClick: () => askOpenClassesShift() },
        { label: '💰 Tính học phí', onClick: () => startTuitionCalc() }
      ]
    );
  }

  // ===== 6. GẮN SỰ KIỆN ĐÓNG / MỞ =====
  function openChat() {
    win.classList.remove('hidden');
    launcher.style.display = 'none';
    teaser.classList.add('hidden');
    if (!hasGreeted) {
      hasGreeted = true;
      addBotMsg(
        `<p>Hí, <strong>Bé Kình Ngư</strong> đây! 🐳 Hôm nay bạn tìm lớp bơi cho bé hay cho người lớn nè?</p>
         <p>Cứ hỏi mình <em>"học phí kèm 1:2 bao nhiêu?"</em> hay <em>"buổi chiều còn lớp nào?"</em> nha. Chưa biết chọn khóa nào thì để mình hỏi nhanh 2 câu rồi chọn cùng bạn nhé!</p>`,
        [
          { label: '🎯 Gợi ý khóa cho mình', onClick: () => startRecommendFlow() },
          { label: '📅 Lớp nào đang còn chỗ?', onClick: () => askOpenClassesShift() }
        ]
      );
    }
    setTimeout(() => input.focus(), 120);
  }

  function closeChat() {
    win.classList.add('hidden');
    launcher.style.display = 'flex';
  }

  launcher.addEventListener('click', openChat);
  teaser.addEventListener('click', (e) => {
    if (e.target === teaserClose) return;
    openChat();
  });
  teaserClose.addEventListener('click', (e) => {
    e.stopPropagation();
    teaser.classList.add('hidden');
  });
  closeBtn.addEventListener('click', closeChat);

  document.querySelectorAll('.kn-quick-chip').forEach(btn => {
    btn.addEventListener('click', () => handleAction(btn.dataset.action));
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = input.value;
    input.value = '';
    handleUserText(val);
  });

  // Hiện bong bóng mời chat sau 2.5 giây
  setTimeout(() => {
    if (win.classList.contains('hidden')) {
      teaser.classList.remove('hidden');
    }
  }, 2500);
})();
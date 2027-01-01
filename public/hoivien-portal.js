// public/hoivien-portal.js — Cổng Khách hàng & Hội viên (Mã QR, Hạng thành viên, Ví opt-in, Thẻ bơi & Gợi ý khóa học)
(function () {
  let portalData = null;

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

  function initPortalButton() {
    const navMenu = document.querySelector('.hv-nav-menu');
    if (!navMenu || navMenu.querySelector('[data-view="hoivien-portal"]')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hv-nav-btn';
    btn.setAttribute('data-view', 'hoivien-portal');
    btn.innerHTML = '💳 Thẻ bơi, Hạng & Ví';
    btn.onclick = () => window.openHoiVienPortal();
    navMenu.insertBefore(btn, navMenu.firstChild);

    // Tự động load dữ liệu hội viên ngầm để gắn huy hiệu Hạng lên hồ sơ trái
    loadPortalData(false);

    // Khi bấm nút cũ khác -> ẩn bảng Hội viên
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
    const iden = getIdentity();
    try {
      const params = {};
      if (iden.maHV) params.maHV = iden.maHV;
      const qs = new URLSearchParams(params).toString();
      const res = await fetch('/api/hoivien/tong-quan-hoivien' + (qs ? '?' + qs : ''), {
        credentials: 'same-origin'
      });
      const data = await res.json();
      if (!res.ok) {
        if (shouldRender) {
          const box = document.getElementById('knHvPortalBox');
          if (box) {
            box.innerHTML = `<div style="padding:20px;border-radius:14px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:13.5px;">
              <b>Không tải được thông tin Hội viên &amp; Ví:</b> ${esc(data.error || ('HTTP ' + res.status))}
            </div>`;
          }
        }
        return;
      }
      portalData = data;

      // Cập nhật tên & hạng lên thẻ hồ sơ cột trái
      const nameEl = document.getElementById('hvProfileName');
      const subEl = document.getElementById('hvProfileSub');
      if (nameEl && data.hoSo?.HoTen) nameEl.textContent = data.hoSo.HoTen;
      if (subEl && data.hoSo) {
        subEl.innerHTML = `${esc(data.hoSo.MaHV)} • <b style="color:#0284c7;">${esc(data.hoSo.TenHang)}</b>`;
      }
      if (shouldRender) renderPortalBox();
    } catch (err) {
      if (shouldRender) {
        const box = document.getElementById('knHvPortalBox');
        if (box) {
          box.innerHTML = `<div style="padding:20px;border-radius:14px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:13.5px;">
            Lỗi kết nối khi tải Thẻ bơi, Hạng &amp; Ví: ${esc(err?.message || 'Vui lòng thử lại.')}
          </div>`;
        }
      }
    }
  }

  window.openHoiVienPortal = async function () {
    const layout = document.getElementById('catalogView');
    if (!layout) return;

    // Ẩn cột phải mặc định, bật khối Cổng Hội viên
    Array.from(layout.children).forEach(ch => {
      if (ch.tagName !== 'ASIDE' && ch.id !== 'knHvPortalBox') ch.style.display = 'none';
    });

    document.querySelectorAll('.hv-nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelector('.hv-nav-btn[data-view="hoivien-portal"]')?.classList.add('active');

    let box = document.getElementById('knHvPortalBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'knHvPortalBox';
      layout.appendChild(box);
    }
    box.style.display = 'block';
    box.innerHTML = '<div style="padding:30px;text-align:center;color:#64748b;">Đang tải thẻ hội viên & ví trả trước...</div>';
    await loadPortalData(true);
  };

  function renderPortalBox() {
    const box = document.getElementById('knHvPortalBox');
    if (!box || !portalData) return;
    const h = portalData.hoSo;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(h.MaQRDinhDanh)}`;

    const rankColors = {
      Chuan: 'linear-gradient(135deg,#334155,#475569)',
      Bac: 'linear-gradient(135deg,#0284c7,#0369a1)',
      Vang: 'linear-gradient(135deg,#d97706,#b45309)',
      VIP: 'linear-gradient(135deg,#0f172a,#1e3a8a)'
    };

    const walletHtml = !h.DaKichHoatVi
      ? `
        <div style="background:#f8fafc;border:1.5px dashed #94a3b8;border-radius:16px;padding:18px;">
          <div style="font-weight:800;font-size:15px;color:#0f172a;">💳 Ví trả trước Kình Ngư (Tùy chọn — Chưa kích hoạt)</div>
          <p style="font-size:13px;color:#475569;margin:6px 0 12px;line-height:1.55;">
            Bơi không cần mang tiền mặt xuống nước, <b>miễn cọc 50.000đ</b> khi nhận tủ đồ & vòng tay QR, và cài đặt hạn mức chi tiêu theo ngày cho bé.
          </p>
          <button type="button" onclick="alert('Để kích hoạt Ví trả trước (miễn phí, nạp tối thiểu 50.000đ), bạn chỉ cần báo SĐT tại quầy Lễ tân Kình Ngư để mở ví và dùng ngay!')"
                  style="background:#0284c7;color:#fff;border:none;padding:9px 16px;border-radius:10px;font-weight:700;cursor:pointer;">
            Tìm hiểu / Kích hoạt tại quầy
          </button>
        </div>`
      : `
        <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:16px;padding:18px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <div style="font-size:12.5px;color:#166534;font-weight:700;">💳 Ví trả trước (${h.LaChuHo ? 'Chủ hộ' : 'Dùng chung ví ' + esc(h.TenChuHo)})</div>
              <div style="font-size:26px;font-weight:800;color:#15803d;margin-top:2px;">${fmt(h.SoDuVi)}</div>
            </div>
            <span style="background:#dcfce7;color:#166534;padding:5px 11px;border-radius:999px;font-size:12px;font-weight:700;">✅ Miễn cọc tủ 50k</span>
          </div>

          ${h.LaChuHo && portalData.giaDinh.length > 1 ? `
            <div style="margin-top:12px;padding-top:12px;border-top:1px dashed #86efac;">
              <div style="font-weight:700;font-size:13px;color:#166534;margin-bottom:6px;">👨‍👩‍👧 Thành viên Gia đình & Hạn mức chi tiêu/ngày</div>
              ${portalData.giaDinh.filter(x => x.ChuHoID).map(c => `
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;padding:5px 0;">
                  <span><b>${esc(c.HoTen)}</b> — Hạn mức: <b>${c.HanMucChiTieuNgay ? fmt(c.HanMucChiTieuNgay) : 'Không giới hạn'}</b></span>
                  <button type="button" onclick="window.HVPortal.suaHanMuc('${c.MaHV}', ${c.HanMucChiTieuNgay || 0})"
                          style="padding:4px 10px;border-radius:8px;border:1px solid #16a34a;background:#fff;color:#15803d;font-weight:700;font-size:12px;cursor:pointer;">Cài hạn mức</button>
                </div>
              `).join('')}
            </div>` : ''}

          <div style="margin-top:12px;">
            <div style="font-weight:700;font-size:12.5px;color:#475569;margin-bottom:6px;">Giao dịch Ví gần đây:</div>
            ${portalData.lichSuVi.length ? portalData.lichSuVi.slice(0, 6).map(g => `
              <div style="display:flex;justify-content:space-between;font-size:12.5px;padding:5px 0;border-bottom:1px solid #dcfce7;">
                <span>${esc(g.MoTa)} ${g.TenNguoiTieu ? `<small>(${esc(g.TenNguoiTieu)})</small>` : ''}<br><small style="color:#64748b;">${fmtDT(g.ThoiGian)}</small></span>
                <b style="color:${g.LoaiGD === 'NapTien' ? '#15803d' : '#dc2626'};">${g.LoaiGD === 'NapTien' ? '+' : '-'}${fmt(g.SoTien)}</b>
              </div>`).join('') : '<div style="font-size:12.5px;color:#64748b;">Chưa có giao dịch ví.</div>'}
          </div>
        </div>`;

    const upsellKhoaHoc = h.SoKhoaHocDaDangKy === 0
      ? `
        <div style="background:linear-gradient(135deg,#e0f2fe,#f0f9ff);border:1px solid #7dd3fc;border-radius:16px;padding:18px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div>
            <div style="font-weight:800;font-size:15px;color:#0369a1;">🏊 Bạn chưa tham gia khóa đào tạo bơi nào</div>
            <div style="font-size:13px;color:#334155;margin-top:4px;">Đăng ký 1 khóa bơi tại Kình Ngư Huế để vừa vững kỹ thuật, vừa cộng ngay 200+ điểm thăng <b>Hạng Bạc</b>!</div>
          </div>
          <button type="button" onclick="switchHvView('all')" style="background:#0284c7;color:#fff;border:none;padding:10px 16px;border-radius:10px;font-weight:700;cursor:pointer;">
            Xem lịch khai giảng các khóa bơi Kình Ngư →
          </button>
        </div>` : '';

    box.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:16px;">
        <!-- THẺ HỘI VIÊN & MÃ QR ĐỊNH DANH -->
        <div style="background:${rankColors[h.HangThanhVien] || rankColors.Chuan};color:#fff;border-radius:18px;padding:22px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:18px;">
          <div style="flex:1;min-width:240px;">
            <span style="background:rgba(255,255,255,0.2);padding:4px 12px;border-radius:999px;font-size:12px;font-weight:700;">✨ ${esc(h.TenHang)}</span>
            <h2 style="margin:8px 0 4px;font-size:22px;">${esc(h.HoTen)}</h2>
            <div style="font-size:13px;opacity:0.9;">Mã định danh: <b>${esc(h.MaQRDinhDanh)}</b> • Điểm tích lũy: <b>${h.DiemTichLuy} điểm</b> (10.000đ = 1 điểm)</div>

            <div style="margin-top:14px;">
              <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:5px;">
                <span>Tiến trình thăng hạng</span>
                <b>${h.HangTiepTheo ? `Còn ${h.DiemCanThem} điểm (${fmt(h.DiemCanThem * 10000)}) lên ${esc(h.HangTiepTheo)}` : '🏆 Đã đạt hạng cao nhất Kình Ngư VIP!'}</b>
              </div>
              <div style="height:10px;background:rgba(255,255,255,0.25);border-radius:999px;overflow:hidden;">
                <div style="height:100%;width:${h.PhanTramTienTrinh}%;background:#38bdf8;border-radius:999px;"></div>
              </div>
            </div>

            ${h.LuotBoiTangConLai > 0 ? `<div style="margin-top:10px;font-size:13px;color:#fde68a;font-weight:700;">🎁 Bạn đang có ${h.LuotBoiTangConLai} lượt bơi tự do miễn phí trong tháng này!</div>` : ''}
          </div>

          <div style="background:#fff;padding:10px;border-radius:14px;text-align:center;color:#0f172a;">
            <img src="${qrUrl}" alt="QR Hội viên" style="width:128px;height:128px;display:block;" />
            <div style="font-size:11px;font-weight:800;margin-top:4px;">Đưa quầy quét Check-in</div>
          </div>
        </div>

        ${walletHtml}
        ${upsellKhoaHoc}

        <!-- THẺ BƠI TỰ DO ĐANG SỞ HỮU -->
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:18px;">
          <div style="font-weight:800;font-size:15.5px;margin-bottom:10px;">🎟️ Thẻ bơi tự do của tôi</div>
          ${portalData.danhSachThe.length ? `
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;">
              ${portalData.danhSachThe.map(t => `
                <div style="border:1.5px solid #bae6fd;background:#f0f9ff;border-radius:12px;padding:13px;">
                  <div style="font-weight:800;color:#0369a1;">${esc(t.TenGoi)}</div>
                  <div style="font-size:13px;margin-top:5px;">Còn lại: <b style="color:#0f172a;">${t.SoLuotConLai === null ? 'Không giới hạn lượt' : t.SoLuotConLai + '/' + t.SoLuotBanDau + ' lượt'}</b></div>
                  <div style="font-size:12px;color:#64748b;margin-top:3px;">Hạn dùng: ${new Date(t.NgayHetHan).toLocaleDateString('vi-VN')} • ${esc(t.TrangThai)}</div>
                </div>`).join('')}
            </div>` : '<div style="font-size:13px;color:#64748b;">Bạn chưa mua gói thẻ bơi tự do nào. Liên hệ quầy lễ tân để mua Gói 10 lượt, 30 lượt hoặc Thẻ Gia đình!</div>'}
        </div>

        <!-- LỊCH SỬ LƯỢT BƠI -->
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:18px;">
          <div style="font-weight:800;font-size:15.5px;margin-bottom:10px;">🕒 Lịch sử quét vòng tay vào bể</div>
          ${portalData.lichSuBoi.length ? `
            <table style="width:100%;border-collapse:collapse;font-size:13px;">
              <tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;"><th style="text-align:left;padding:8px;">Giờ vào</th><th style="text-align:left;padding:8px;">Vòng / Tủ</th><th style="text-align:left;padding:8px;">Gói / Vé</th><th style="text-align:right;padding:8px;">Trạng thái</th></tr>
              ${portalData.lichSuBoi.map(ls => `
                <tr style="border-bottom:1px solid #f1f5f9;">
                  <td style="padding:8px;">${fmtDT(ls.GioVao)}</td>
                  <td style="padding:8px;font-weight:700;">${esc(ls.MaVongTayQR)}</td>
                  <td style="padding:8px;">${esc(ls.TenGoi || 'Lượt tặng / Lớp học')}</td>
                  <td style="padding:8px;text-align:right;font-weight:700;color:${ls.TrangThai === 'DangBoi' ? '#0284c7' : '#15803d'};">${ls.TrangThai === 'DangBoi' ? 'Đang bơi' : 'Hoàn tất'}</td>
                </tr>`).join('')}
            </table>` : '<div style="font-size:13px;color:#64748b;">Chưa có lượt bơi tự do nào.</div>'}
        </div>
      </div>
    `;
  }

  window.HVPortal = {
    async suaHanMuc(maHV, hienTai) {
      const v = prompt('Nhập hạn mức chi tiêu tối đa/ngày cho bé (để trống = không giới hạn):', hienTai || 30000);
      if (v === null) return;
      const res = await fetch('/api/veboi/vi/han-muc', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maHV, hanMucChiTieuNgay: v.trim() ? Number(v) : null })
      });
      const d = await res.json();
      alert(d.message || d.error);
      if (res.ok) loadPortalData(true);
    }
  };

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(initPortalButton, 150);
  });
})();
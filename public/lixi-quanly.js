// public/lixi-quanly.js — Bảng lịch sử bốc Lì xì Tết 2027 (chỉ xem) cho Quản lý
(function () {
  let cacheRows = [];
  let cacheStats = { tongLuot: 0, tongTienVi: 0, tongDiem: 0, soQuaQuay: 0 };
  let searchText = '';

  const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fmt = n => Number(n || 0).toLocaleString('vi-VN') + 'đ';
  const fmtTime = d => {
    if (!d) return '—';
    const dt = new Date(d);
    return isNaN(dt) ? String(d) : dt.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  function findEventsAnchor() {
    const headings = document.querySelectorAll('h1,h2,h3,h4,div,span');
    for (const el of headings) {
      if (el.children.length === 0 && el.textContent && el.textContent.includes('Danh sách nhận quà sự kiện')) {
        let card = el.parentElement;
        while (card && card.parentElement && card.parentElement.tagName !== 'BODY') {
          const st = getComputedStyle(card);
          if ((st.backgroundColor && st.backgroundColor !== 'rgba(0, 0, 0, 0)' && parseFloat(st.borderRadius) >= 10) || card.className.includes('card')) {
            return card;
          }
          card = card.parentElement;
        }
        return el.parentElement;
      }
    }
    return null;
  }

  function renderTable() {
    const box = document.getElementById('knAdminLiXiBox');
    if (!box) return;
    const q = searchText.trim().toLowerCase();
    const filtered = cacheRows.filter(r => {
      if (!q) return true;
      return [r.HoTen, r.MaHV, r.SoDienThoai, r.ChuChon, r.TenQua, r.MaNhanQua]
        .some(x => String(x || '').toLowerCase().includes(q));
    });

    const rowsHtml = filtered.length ? filtered.map(r => `
      <tr style="border-top:1px solid #f1f5f9;">
        <td style="padding:11px 12px;font-size:13px;color:#475569;white-space:nowrap;">${esc(fmtTime(r.NgayMo))}</td>
        <td style="padding:11px 12px;">
          <div style="font-weight:700;color:#0f172a;font-size:13px;">${esc(r.HoTen || r.MaHV)}</div>
          <div style="font-size:12px;color:#64748b;">${esc(r.MaHV)}${r.SoDienThoai ? ' • ' + esc(r.SoDienThoai) : ''}</div>
        </td>
        <td style="padding:11px 12px;text-align:center;">
          <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;font-weight:800;font-size:12px;">${esc(r.ChuChon)}</span>
        </td>
        <td style="padding:11px 12px;font-size:13px;color:#0f172a;font-weight:600;">${esc(r.TenQua)}</td>
        <td style="padding:11px 12px;white-space:nowrap;">
          ${r.MaNhanQua
            ? `<span style="padding:4px 9px;border-radius:8px;background:#fffbeb;border:1px dashed #f59e0b;color:#b45309;font-weight:800;font-size:12px;">${esc(r.MaNhanQua)}</span>`
            : `<span style="font-size:12px;color:#16a34a;font-weight:700;">Đã cộng tự động</span>`}
        </td>
      </tr>`).join('') : `<tr><td colspan="5" style="padding:22px;text-align:center;color:#94a3b8;font-size:13px;">Chưa có học viên nào bốc Lì xì Tết 2027.</td></tr>`;

    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
        <div>
          <div style="font-size:17px;font-weight:800;color:#0f172a;">🧧 Lịch sử bốc Lì xì Tết 2027 (Cành Mai Treo Chữ)</div>
          <div style="font-size:13px;color:#64748b;margin-top:2px;">Theo dõi quà lì xì đã phát tự động và đối chiếu mã LX27- khi học viên nhận nước/khăn tại quầy Park View.</div>
        </div>
        <button type="button" id="knLiXiReloadBtn" style="padding:8px 14px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-weight:700;font-size:13px;cursor:pointer;">🔄 Làm mới</button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:14px;">
        <div style="padding:12px 14px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;">
          <div style="font-size:12px;color:#991b1b;font-weight:700;">Tổng lượt bốc</div>
          <div style="font-size:20px;font-weight:900;color:#b91c1c;margin-top:2px;">${cacheStats.tongLuot} lượt</div>
        </div>
        <div style="padding:12px 14px;border-radius:12px;background:#f0fdf4;border:1px solid #bbf7d0;">
          <div style="font-size:12px;color:#166534;font-weight:700;">Tiền Ví đã lì xì</div>
          <div style="font-size:20px;font-weight:900;color:#15803d;margin-top:2px;">${fmt(cacheStats.tongTienVi)}</div>
        </div>
        <div style="padding:12px 14px;border-radius:12px;background:#eff6ff;border:1px solid #bfdbfe;">
          <div style="font-size:12px;color:#1e40af;font-weight:700;">Điểm tích lũy đã tặng</div>
          <div style="font-size:20px;font-weight:900;color:#1d4ed8;margin-top:2px;">+${cacheStats.tongDiem} pts</div>
        </div>
        <div style="padding:12px 14px;border-radius:12px;background:#fffbeb;border:1px solid #fde68a;">
          <div style="font-size:12px;color:#92400e;font-weight:700;">Quà nhận tại quầy</div>
          <div style="font-size:20px;font-weight:900;color:#b45309;margin-top:2px;">${cacheStats.soQuaQuay} suất</div>
        </div>
      </div>

      <div style="margin-bottom:12px;">
        <input id="knLiXiSearchInput" type="text" value="${esc(searchText)}" placeholder="Tìm theo tên học viên, SĐT, chữ bốc, mã LX27-..." style="width:100%;max-width:380px;padding:9px 13px;border-radius:10px;border:1px solid #cbd5e1;font-size:13px;outline:none;" />
      </div>

      <div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px;">
        <table style="width:100%;border-collapse:collapse;text-align:left;">
          <thead style="background:#f8fafc;font-size:12px;color:#475569;text-transform:uppercase;">
            <tr>
              <th style="padding:10px 12px;">Thời gian</th>
              <th style="padding:10px 12px;">Học viên</th>
              <th style="padding:10px 12px;text-align:center;">Chữ bốc</th>
              <th style="padding:10px 12px;">Phần quà lì xì</th>
              <th style="padding:10px 12px;">Mã quầy / Trạng thái</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;

    const inp = document.getElementById('knLiXiSearchInput');
    if (inp) {
      inp.oninput = (e) => { searchText = e.target.value; renderTable(); const el = document.getElementById('knLiXiSearchInput'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } };
    }
    const btn = document.getElementById('knLiXiReloadBtn');
    if (btn) btn.onclick = () => loadData();
  }

  async function loadData() {
    try {
      const res = await fetch('/api/veboi/lixi-tet/lich-su');
      if (!res.ok) return;
      const data = await res.json();
      cacheRows = Array.isArray(data.danhSach) ? data.danhSach : [];
      cacheStats = data.thongKe || cacheStats;
      renderTable();
    } catch {}
  }

  function tryMount() {
    if (document.getElementById('knAdminLiXiBox')) return;
    const anchor = findEventsAnchor();
    if (!anchor || !anchor.parentElement) return;
    const box = document.createElement('div');
    box.id = 'knAdminLiXiBox';
    box.style.cssText = 'margin-top:20px;background:#fff;border-radius:16px;padding:20px 22px;border:1px solid #e2e8f0;box-shadow:0 4px 16px rgba(15,23,42,.04);';
    anchor.insertAdjacentElement('afterend', box);
    renderTable();
    loadData();
  }

  setInterval(tryMount, 800);
  if (document.readyState !== 'loading') tryMount();
  else document.addEventListener('DOMContentLoaded', tryMount);
})();

// public/proshop-pos.js — Quầy Pro-Shop, F&B, Kho Cho thuê & In Hóa đơn K80
(function () {
  const st = {
    subView: 'pos', // pos | uv | history
    mainTab: 'noibat', // noibat | fb | doboi | thue | giamgia
    subFilter: 'ALL',
    keyword: '',
    products: [],
    combos: [],
    activeSessions: [],
    uvSummary: { dangThue: 0, choUV: 0 },
    uvData: { kho: [], nhatKy: [] },
    hoaDonList: [],
    cart: [], // [{ maDungCu, soLuong }]
    comboIds: [],
    customerMode: 'KhachLe', // KhachLe | VongQR | HoiVien
    selectedPhienId: '',
    fromLocker: false,
    khachLeTen: '',
    hvQuery: '',
    hvResults: [],
    selectedHV: null,
    phuongThucTT: 'TienMat',
    ghiChu: '',
    promoFilter: ''
  };

  let rootEl = null;

  function esc(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmt(n) {
    return Number(n || 0).toLocaleString('vi-VN') + ' đ';
  }
  function fmtDT(d) {
    if (!d) return '--';
    const dt = new Date(d);
    return dt.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function getMaQL() {
    try {
      for (const k of ['currentUser', 'user', 'quanlyUser', 'kinhngu_user']) {
        const raw = localStorage.getItem(k) || sessionStorage.getItem(k);
        if (raw && raw[0] === '{') {
          const u = JSON.parse(raw);
          if (u.maQL || u.MaQL) return u.maQL || u.MaQL;
        }
      }
    } catch {}
    return 'QL01';
  }
  function toast(msg, isErr = false) {
    let el = document.getElementById('knVbToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'knVbToast';
      el.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:99999;padding:12px 18px;border-radius:12px;color:#fff;font-weight:700;font-size:13.5px;box-shadow:0 10px 30px rgba(0,0,0,0.22);max-width:440px;transition:opacity 0.25s;';
      document.body.appendChild(el);
    }
    el.style.background = isErr ? '#be123c' : '#0f2942';
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; }, 4200);
  }
  function tierPct(hang) {
    const h = String(hang || '').trim().toLowerCase();
    if (h === 'vip' || h.includes('vip') || h.includes('kim')) return 15;
    if (h.includes('vàng') || h.includes('vang')) return 10;
    if (h.includes('bạc') || h.includes('bac')) return 5;
    return 0;
  }

  function injectStyles() {
    if (document.getElementById('knProShopStyles')) return;
    const s = document.createElement('style');
    s.id = 'knProShopStyles';
    s.textContent = `
      .ps-wrap { font-family: 'Segoe UI', system-ui, sans-serif; color: #0f172a; }
      .ps-topbar { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; margin-bottom:16px; background:#0f2942; color:#fff; padding:12px 16px; border-radius:14px; }
      .ps-subtabs { display:flex; gap:8px; flex-wrap:wrap; }
      .ps-subtab { border:1px solid rgba(255,255,255,0.2); background:rgba(255,255,255,0.08); color:#e2e8f0; padding:8px 14px; border-radius:10px; font-weight:700; font-size:13px; cursor:pointer; transition:0.15s; display:inline-flex; align-items:center; gap:7px; }
      .ps-subtab:hover { background:rgba(255,255,255,0.16); }
      .ps-subtab.active { background:#fff; color:#0f2942; border-color:#fff; }
      .ps-pill-cnt { background:#dc2626; color:#fff; border-radius:999px; padding:1px 7px; font-size:11px; font-weight:800; }

      .ps-layout { display:grid; grid-template-columns: 1.75fr 1fr; gap:18px; align-items:start; }
      @media (max-width: 1180px) { .ps-layout { grid-template-columns: 1fr; } }

      .ps-panel { background:#fff; border:1px solid #e2e8f0; border-radius:14px; padding:16px; box-shadow:0 2px 10px rgba(15,23,42,0.04); }
      .ps-filter-row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between; margin-bottom:10px; }
      .ps-tabs { display:flex; flex-wrap:wrap; gap:6px; }
      .ps-tab { border:1px solid #cbd5e1; background:#f8fafc; color:#334155; padding:7px 12px; border-radius:10px; font-size:12.5px; font-weight:700; cursor:pointer; transition:0.15s; }
      .ps-tab:hover { border-color:#0f2942; color:#0f2942; }
      .ps-tab.active { background:#0f2942; color:#fff; border-color:#0f2942; }
      .ps-search { padding:8px 12px; border:1.5px solid #cbd5e1; border-radius:10px; font-size:13px; min-width:210px; outline:none; }
      .ps-search:focus { border-color:#0f2942; }

      .ps-subfilters { display:flex; flex-wrap:wrap; gap:6px; padding:8px 10px; background:#f8fafc; border-radius:10px; margin-bottom:12px; border:1px solid #e2e8f0; }
      .ps-chip { border:1px solid #cbd5e1; background:#fff; color:#475569; padding:4px 11px; border-radius:999px; font-size:12px; font-weight:600; cursor:pointer; }
      .ps-chip.active { background:#1e3a5f; color:#fff; border-color:#1e3a5f; }

      .ps-combo-strip { display:grid; grid-template-columns: repeat(3, 1fr); gap:10px; margin-bottom:14px; }
      @media (max-width: 820px) { .ps-combo-strip { grid-template-columns: 1fr; } }
      .ps-combo { border:1px solid #cbd5e1; background:linear-gradient(135deg,#f8fafc 0%,#eff6ff 100%); border-radius:12px; padding:10px 12px; cursor:pointer; transition:0.15s; display:flex; flex-direction:column; gap:4px; text-align:left; }
      .ps-combo:hover { border-color:#0f2942; transform:translateY(-1px); box-shadow:0 4px 12px rgba(15,41,66,0.08); }
      .ps-combo.disabled { opacity:0.48; cursor:not-allowed; }
      .ps-combo-title { font-size:13px; font-weight:800; color:#0f2942; display:flex; justify-content:space-between; align-items:center; }
      .ps-combo-desc { font-size:11.5px; color:#475569; }
      .ps-combo-price { font-size:12.5px; font-weight:800; color:#047857; }
      .ps-combo-price s { color:#94a3b8; font-weight:600; margin-right:5px; font-size:11.5px; }

      .ps-grid { display:grid; grid-template-columns: repeat(4, 1fr); gap:12px; }
      @media (max-width: 1440px) { .ps-grid { grid-template-columns: repeat(3, 1fr); } }
      @media (max-width: 720px) { .ps-grid { grid-template-columns: repeat(2, 1fr); } }
      .ps-card { position:relative; background:#fff; border:1.5px solid #e2e8f0; border-radius:12px; padding:10px; cursor:pointer; transition:0.15s; display:flex; flex-direction:column; gap:6px; }
      .ps-card:hover { border-color:#0f2942; box-shadow:0 6px 16px rgba(15,41,66,0.08); transform:translateY(-1px); }
      .ps-card.in-cart { border-color:#0f2942; background:#f8fbff; }
      .ps-card.out { opacity:0.48; cursor:not-allowed; }
      .ps-card-head { display:flex; justify-content:space-between; align-items:center; min-height:20px; gap:4px; }
      .ps-badge { font-size:10.5px; font-weight:800; padding:2px 7px; border-radius:999px; white-space:nowrap; }
      .ps-b-sale { background:#ffe4e6; color:#be123c; }
      .ps-b-hot { background:#fef3c7; color:#b45309; }
      .ps-b-new { background:#e0e7ff; color:#1e3a8a; }
      .ps-stock { font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:999px; background:#ecfdf5; color:#047857; }
      .ps-stock.low { background:#ffedd5; color:#c2410c; }
      .ps-stock.zero { background:#f1f5f9; color:#64748b; }
      .ps-img-box { height:112px; display:flex; align-items:center; justify-content:center; background:#fff; border-radius:8px; overflow:hidden; padding:4px; }
      .ps-img-box img { max-width:100%; max-height:100%; object-fit:contain; }
      .ps-name { font-size:12.5px; font-weight:700; color:#0f172a; line-height:1.35; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; min-height:34px; }
      .ps-price-row { display:flex; justify-content:space-between; align-items:baseline; margin-top:auto; }
      .ps-price { font-size:13.5px; font-weight:800; color:#0f2942; }
      .ps-price-old { font-size:11px; color:#94a3b8; text-decoration:line-through; margin-right:5px; }
      .ps-cart-qty { background:#0f2942; color:#fff; font-size:11px; font-weight:800; padding:1px 7px; border-radius:999px; }

      .ps-sticky { position:sticky; top:14px; }
      .ps-modes { display:grid; grid-template-columns: repeat(3, 1fr); gap:6px; margin-bottom:12px; }
      .ps-mode { padding:8px 6px; border-radius:10px; border:1.5px solid #cbd5e1; background:#f8fafc; color:#334155; font-size:12px; font-weight:700; cursor:pointer; text-align:center; }
      .ps-mode.active { background:#0f2942; color:#fff; border-color:#0f2942; }
      .ps-box-soft { background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px; margin-bottom:12px; font-size:12.5px; }
      .ps-cart-list { max-height:280px; overflow-y:auto; display:flex; flex-direction:column; gap:8px; margin-bottom:12px; }
      .ps-cart-item { display:flex; justify-content:space-between; align-items:center; gap:8px; padding-bottom:8px; border-bottom:1px dashed #e2e8f0; font-size:12.5px; }
      .ps-qty-ctrl { display:inline-flex; align-items:center; gap:4px; }
      .ps-qty-btn { width:24px; height:24px; border-radius:6px; border:1px solid #cbd5e1; background:#fff; font-weight:800; cursor:pointer; }
      .ps-qty-btn:hover { background:#e2e8f0; }
      .ps-sum-row { display:flex; justify-content:space-between; font-size:13px; margin:5px 0; color:#334155; }
      .ps-sum-total { display:flex; justify-content:space-between; font-size:16px; font-weight:800; color:#0f2942; border-top:1.5px solid #e2e8f0; padding-top:8px; margin-top:8px; }
      .ps-pay-btn { width:100%; padding:12px; border:none; border-radius:11px; background:#0f2942; color:#fff; font-size:14px; font-weight:800; cursor:pointer; margin-top:10px; }
      .ps-pay-btn:hover { background:#1e3a5f; }
      .ps-pay-btn:disabled { opacity:0.45; cursor:not-allowed; }
      .ps-btn-sm { padding:6px 11px; border-radius:8px; border:1px solid #cbd5e1; background:#fff; color:#0f2942; font-size:12px; font-weight:700; cursor:pointer; }
      .ps-btn-sm:hover { background:#f1f5f9; }
      .ps-btn-navy { background:#0f2942; color:#fff; border-color:#0f2942; }
      .ps-btn-navy:hover { background:#1e3a5f; }
      .ps-btn-emerald { background:#047857; color:#fff; border-color:#047857; }
      .ps-tbl { width:100%; border-collapse:collapse; font-size:13px; }
      .ps-tbl th { text-align:left; padding:9px 10px; background:#f8fafc; color:#475569; border-bottom:1.5px solid #e2e8f0; font-size:12px; }
      .ps-tbl td { padding:9px 10px; border-bottom:1px solid #f1f5f9; vertical-align:middle; }
    `;
    document.head.appendChild(s);
  }

  async function loadCatalog() {
    const res = await fetch('/api/proshop/catalog');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Lỗi tải danh mục Pro-Shop');
    st.products = data.products || [];
    st.combos = data.combos || [];
    st.activeSessions = data.activeSessions || [];
    st.uvSummary = data.uvSummary || { dangThue: 0, choUV: 0 };
  }

  async function loadUV() {
    const res = await fetch('/api/proshop/uv');
    const data = await res.json();
    if (res.ok) st.uvData = data;
  }

  async function loadHistory() {
    const res = await fetch('/api/proshop/hoadon');
    const data = await res.json();
    if (res.ok) st.hoaDonList = data || [];
  }

  function getProd(ma) {
    return st.products.find(p => p.MaDungCu === ma);
  }

  function calcCartTotals() {
    let tamTinh = 0;
    let giamSP = 0;
    let tienCocThue = 0;
    let coDoThue = false;

    for (const c of st.cart) {
      const p = getProd(c.maDungCu);
      if (!p) continue;
      tamTinh += p.GiaBan * c.soLuong;
      giamSP += Math.round((p.GiaBan * p.PhanTramGiam) / 100) * c.soLuong;
      if (p.NhomPOS === 'Thue_UV' || p.MaDungCu.startsWith('TH_')) {
        coDoThue = true;
        if (st.customerMode !== 'VongQR') tienCocThue += Number(p.TienCocThue || 0) * c.soLuong;
      }
    }

    // Kiểm tra các combo hợp lệ trong giỏ
    let giamCombo = 0;
    const avail = new Map(st.cart.map(c => [c.maDungCu, c.soLuong]));
    for (const cid of st.comboIds) {
      const cb = st.combos.find(x => x.id === cid);
      if (!cb) continue;
      const ok = cb.items.every(ci => (avail.get(ci.maDungCu) || 0) >= ci.soLuong);
      if (ok) {
        cb.items.forEach(ci => avail.set(ci.maDungCu, avail.get(ci.maDungCu) - ci.soLuong));
        giamCombo += cb.giamVND;
      }
    }

    let hang = 'Thường';
    if (st.customerMode === 'VongQR') {
      const ss = st.activeSessions.find(x => String(x.MaPhien) === String(st.selectedPhienId));
      if (ss) hang = ss.HangThanhVien || 'Thường';
    } else if (st.customerMode === 'HoiVien' && st.selectedHV) {
      hang = st.selectedHV.HangThanhVien || 'Thường';
    }
    const pctHang = tierPct(hang);
    const giamHang = pctHang > 0 ? Math.round((tamTinh * pctHang) / 100) : 0;
    const giamQuay = giamSP + giamCombo;

    let giamGia = 0;
    let lyDo = '';
    if (giamHang > 0 && giamHang >= giamQuay) {
      giamGia = giamHang;
      lyDo = `Hạng ${hang} (-${pctHang}%) — áp 1 mức cao nhất`;
    } else if (giamQuay > 0) {
      giamGia = giamQuay;
      lyDo = giamCombo > 0 && giamSP > 0 ? 'Sale SP & Combo (cao nhất)' : (giamCombo > 0 ? 'Ưu đãi Combo 1 chạm' : 'Khuyến mãi sản phẩm');
    }

    return {
      tamTinh,
      giamGia,
      lyDo,
      tongThanhToan: Math.max(0, tamTinh - giamGia),
      tienCocThue,
      coDoThue,
      hang,
      pctHang
    };
  }

  function filteredProducts() {
    const kw = st.keyword.trim().toLowerCase();
    return st.products.filter(p => {
      if (kw) {
        return p.TenDungCu.toLowerCase().includes(kw) || p.MaDungCu.toLowerCase().includes(kw);
      }
      if (st.mainTab === 'noibat') return p.LaBanChay || p.LaNoiBat;
      if (st.mainTab === 'fb') {
        if (p.NhomPOS !== 'FB_Nuoc' && p.NhomPOS !== 'FB_Snack') return false;
        if (st.subFilter !== 'ALL' && p.NhomPOS !== st.subFilter) return false;
        return true;
      }
      if (st.mainTab === 'doboi') {
        if (!['DB_BeTrai', 'DB_BeGai', 'DB_Nam', 'DB_Nu', 'PK_Boi'].includes(p.NhomPOS)) return false;
        if (st.subFilter !== 'ALL' && p.NhomPOS !== st.subFilter) return false;
        return true;
      }
      if (st.mainTab === 'thue') return p.NhomPOS === 'Thue_UV';
      if (st.mainTab === 'giamgia') return p.PhanTramGiam > 0;
      return true;
    });
  }

  function printK80(hd) {
    const ptLabels = {
      TienMat: 'Tiền mặt',
      ChuyenKhoan: 'Chuyển khoản VietQR',
      ViTraTruoc: 'Đã trừ Ví trả trước',
      GhiSoVong: 'Ghi sổ vòng (chốt lúc Check-out)'
    };
    const rows = (hd.items || []).map(i => `
      <tr>
        <td style="padding:4px 0;">${esc(i.tenDungCu || i.TenDungCu)}<br><small style="color:#555;">${i.soLuong} × ${Number(i.donGiaThuc || i.giaGoc || 0).toLocaleString('vi-VN')}đ</small></td>
        <td style="text-align:right;font-weight:700;vertical-align:top;padding:4px 0;">${Number(i.thanhTienThuc || 0).toLocaleString('vi-VN')}đ</td>
      </tr>
    `).join('');

    const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Hóa đơn ${esc(hd.MaHD)}</title>
<style>
  @page { size: 80mm auto; margin: 4mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; width: 72mm; margin: 0 auto; color: #111; font-size: 12px; }
  .center { text-align: center; }
  .hr { border-top: 1px dashed #444; margin: 7px 0; }
  table { width: 100%; border-collapse: collapse; }
  .row { display: flex; justify-content: space-between; margin: 3px 0; }
  .copy { border: 1.5px solid #111; display: inline-block; padding: 2px 10px; font-weight: 800; letter-spacing: 1px; margin: 4px 0; }
  @media print { .no-print { display: none; } }
</style></head><body>
  <div class="center">
    <div style="font-weight:800;font-size:14px;">TRUNG TÂM BƠI KÌNH NGƯ HUẾ</div>
    <div style="font-size:11px;color:#444;">Quầy Pro-Shop • F&B • Cho thuê dụng cụ</div>
    <div style="font-weight:800;font-size:13px;margin-top:6px;">HÓA ĐƠN BÁN HÀNG</div>
    ${hd.isCopy ? '<div class="copy">*** BẢN SAO ***</div>' : ''}
  </div>
  <div class="hr"></div>
  <div class="row"><span>Mã HĐ:</span><b>${esc(hd.MaHD)}</b></div>
  <div class="row"><span>Thời gian:</span><span>${fmtDT(hd.NgayLap)}</span></div>
  <div class="row"><span>Khách hàng:</span><b>${esc(hd.TenKhach)}</b></div>
  ${hd.HangThanhVien && hd.HangThanhVien !== 'Thường' ? `<div class="row"><span>Hạng TV:</span><span>${esc(hd.HangThanhVien)}</span></div>` : ''}
  <div class="row"><span>Thu ngân:</span><span>${esc(hd.MaQL || 'QL01')}</span></div>
  <div class="hr"></div>
  <table>${rows}</table>
  <div class="hr"></div>
  <div class="row"><span>Tạm tính:</span><span>${fmt(hd.TamTinh)}</span></div>
  ${Number(hd.GiamGia) > 0 ? `<div class="row"><span>Giảm giá:</span><b>-${fmt(hd.GiamGia)}</b></div><div style="font-size:10.5px;color:#555;text-align:right;">(${esc(hd.LyDoGiam || '')})</div>` : ''}
  ${Number(hd.TienCocThue) > 0 ? `<div class="row"><span>Cọc đồ thuê (hoàn khi trả):</span><b>+${fmt(hd.TienCocThue)}</b></div>` : ''}
  <div class="row" style="font-size:14px;font-weight:800;margin-top:5px;"><span>TỔNG CỘNG:</span><span>${fmt(Number(hd.TongThanhToan) + Number(hd.TienCocThue || 0))}</span></div>
  <div class="row" style="margin-top:4px;"><span>Thanh toán:</span><b>${ptLabels[hd.PhuongThucTT] || esc(hd.PhuongThucTT)}</b></div>
  ${hd.SoDuViConLai !== null && hd.SoDuViConLai !== undefined ? `<div class="row"><span>Số dư Ví còn lại:</span><b>${fmt(hd.SoDuViConLai)}</b></div>` : ''}
  <div class="hr"></div>
  <div class="center" style="font-size:11px;color:#444;">Cảm ơn Quý khách đã sử dụng dịch vụ!<br>Đồ thuê vui lòng hoàn trả tại quầy sau khi bơi.</div>
  <div class="center no-print" style="margin-top:12px;">
    <button onclick="window.print()" style="padding:8px 18px;background:#0f2942;color:#fff;border:none;border-radius:8px;font-weight:700;cursor:pointer;">🖨️ In hóa đơn K80</button>
  </div>
</body></html>`;

    const w = window.open('', '_blank', 'width=360,height=640');
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
      setTimeout(() => { try { w.focus(); w.print(); } catch {} }, 250);
    } else {
      toast('Trình duyệt đang chặn cửa sổ in — bạn có thể bấm In lại trong tab Hóa đơn.', true);
    }
  }

  function renderPOS() {
    const saleCount = st.products.filter(p => p.PhanTramGiam > 0).length;
    const list = filteredProducts();
    const cartMap = new Map(st.cart.map(c => [c.maDungCu, c.soLuong]));
    const totals = calcCartTotals();

    let subFilterHtml = '';
    if (!st.keyword.trim() && st.mainTab === 'doboi') {
      const opts = [
        ['ALL', 'Tất cả'], ['DB_BeTrai', 'Bé trai'], ['DB_BeGai', 'Bé gái'],
        ['DB_Nam', 'Nam lớn'], ['DB_Nu', 'Nữ lớn'], ['PK_Boi', 'Phụ kiện']
      ];
      subFilterHtml = `<div class="ps-subfilters">${opts.map(([k, l]) =>
        `<button class="ps-chip ${st.subFilter === k ? 'active' : ''}" onclick="ProShop.setSubFilter('${k}')">${l}</button>`
      ).join('')}</div>`;
    } else if (!st.keyword.trim() && st.mainTab === 'fb') {
      const opts = [['ALL', 'Tất cả'], ['FB_Nuoc', 'Nước uống'], ['FB_Snack', 'Bánh & Snack']];
      subFilterHtml = `<div class="ps-subfilters">${opts.map(([k, l]) =>
        `<button class="ps-chip ${st.subFilter === k ? 'active' : ''}" onclick="ProShop.setSubFilter('${k}')">${l}</button>`
      ).join('')}</div>`;
    }

    const comboHtml = (!st.keyword.trim() && st.mainTab === 'noibat') ? `
      <div class="ps-combo-strip">
        ${st.combos.map(cb => `
          <button type="button" class="ps-combo ${cb.conHang ? '' : 'disabled'}" ${cb.conHang ? `onclick="ProShop.addCombo('${cb.id}')"` : 'disabled'}>
            <div class="ps-combo-title"><span>${cb.icon} ${esc(cb.ten)}</span><span style="font-size:11px;color:#be123c;">-${fmt(cb.giamVND)}</span></div>
            <div class="ps-combo-desc">${esc(cb.moTa)}</div>
            <div class="ps-combo-price"><s>${fmt(cb.giaLe)}</s>${fmt(cb.giaCombo)}${cb.conHang ? '' : ' • Hết hàng'}</div>
          </button>
        `).join('')}
      </div>
    ` : '';

    const cardsHtml = list.length ? list.map(p => {
      const qtyInCart = cartMap.get(p.MaDungCu) || 0;
      const out = p.SoLuongTon <= 0;
      let leftBadge = '';
      if (p.PhanTramGiam > 0) leftBadge = `<span class="ps-badge ps-b-sale">-${p.PhanTramGiam}%</span>`;
      else if (p.LaBanChay) leftBadge = `<span class="ps-badge ps-b-hot">🔥 Bán chạy</span>`;
      else if (p.NhanTag === 'MOI') leftBadge = `<span class="ps-badge ps-b-new">✨ Mới</span>`;
      else if (p.NhanTag === 'XAKHO') leftBadge = `<span class="ps-badge ps-b-sale">Xả kho</span>`;

      const stockCls = out ? 'zero' : (p.SoLuongTon <= 5 ? 'low' : '');
      const stockLabel = out ? 'Hết hàng' : `Còn ${p.SoLuongTon}`;

      return `
        <div class="ps-card ${qtyInCart ? 'in-cart' : ''} ${out ? 'out' : ''}" onclick="${out ? '' : `ProShop.addToCart('${p.MaDungCu}')`}">
          <div class="ps-card-head">
            <span>${leftBadge}</span>
            <span class="ps-stock ${stockCls}">${stockLabel}</span>
          </div>
          <div class="ps-img-box">
            <img src="${esc(p.HinhAnh)}" alt="${esc(p.TenDungCu)}" onerror="this.style.opacity='0.25';this.alt='Chưa có ảnh';">
          </div>
          <div class="ps-name" title="${esc(p.TenDungCu)}">${esc(p.TenDungCu)}</div>
          <div class="ps-price-row">
            <div>
              ${p.PhanTramGiam > 0 ? `<span class="ps-price-old">${fmt(p.GiaBan)}</span>` : ''}
              <span class="ps-price">${fmt(p.GiaSauGiam)}</span>
            </div>
            ${qtyInCart ? `<span class="ps-cart-qty">×${qtyInCart}</span>` : ''}
          </div>
        </div>
      `;
    }).join('') : `<div style="grid-column:1/-1;text-align:center;padding:34px;color:#64748b;">Không có sản phẩm phù hợp.</div>`;

    // Cột phải: Khách hàng theo 3 chế độ
    let customerBox = '';
    const _vongList = (st.activeSessions || []).filter(s => { const v = String(s.MaVongTayQR || s.MaTu || '').trim(); return v && !/^KHONG-TU/i.test(v); });
    if (st.customerMode === 'KhachLe') {
      customerBox = `
        <div class="ps-box-soft">
          <div style="font-weight:700;color:#0f2942;margin-bottom:5px;">Khách vãng lai mua tại quầy (không cần QR)</div>
          <input class="ps-search" style="width:100%;box-sizing:border-box;" placeholder="Tên / SĐT khách (chỉ bắt buộc khi có đồ thuê)..."
                 value="${esc(st.khachLeTen)}" oninput="ProShop.setKhachLe(this.value)">
        </div>`;
    } else if (st.customerMode === 'VongQR') {
      const ss = st.activeSessions.find(x => String(x.MaPhien) === String(st.selectedPhienId));
      customerBox = `
        <div class="ps-box-soft">
          <div style="font-weight:700;color:#0f2942;margin-bottom:6px;">Chọn Vòng tay QR đang bơi (${_vongList.length} phiên)</div>
          <select class="ps-search" style="width:100%;box-sizing:border-box;" onchange="ProShop.setPhien(this.value)">
            <option value="">-- Chọn tủ / vòng tay đang bơi --</option>
            ${_vongList.map(s => `<option value="${s.MaPhien}" ${String(st.selectedPhienId) === String(s.MaPhien) ? 'selected' : ''}>Tủ ${esc(s.MaTu)} • ${esc(s.TenKhach || 'Khách lẻ')} (${esc(s.MaVongTayQR)})</option>`).join('')}
          </select>
          ${ss ? `
            <div style="margin-top:8px;display:flex;justify-content:space-between;font-size:12px;">
              <span>Hạng: <b>${esc(ss.HangThanhVien)}</b></span>
              <span>Ví: <b style="color:${ss.CoVi ? '#047857' : '#64748b'};">${ss.CoVi ? fmt(ss.SoDuVi) : 'Không dùng Ví (Ghi sổ)'}</b></span>
            </div>
            ${ss.HanMucChiTieuNgay ? `<div style="margin-top:3px;font-size:11.5px;color:#b45309;">Hạn mức chi tiêu ngày: <b>${fmt(ss.HanMucChiTieuNgay)}</b></div>` : ''}
          ` : ''}
        </div>`;
    } else {
      customerBox = `
        <div class="ps-box-soft">
          <div style="display:flex;gap:6px;">
            <input class="ps-search" style="flex:1;min-width:0;" placeholder="Nhập SĐT / Mã HV / Tên..." value="${esc(st.hvQuery)}"
                   oninput="ProShop.setHvQuery(this.value)" onkeydown="if(event.key==='Enter')ProShop.timHV()">
            <button class="ps-btn-sm ps-btn-navy" onclick="ProShop.timHV()">Tìm</button>
            <button type="button" class="ps-btn-sm" style="background:#e0f2fe;color:#0369a1;border:1px solid #bae6fd;white-space:nowrap;" onclick="window.knPsOpenHvModal()">📋 Danh sách</button>
          </div>
          ${st.hvResults.length ? `<div style="margin-top:6px;display:flex;flex-direction:column;gap:4px;">
            ${st.hvResults.map(h => `
              <button type="button" class="ps-btn-sm" style="text-align:left;display:flex;justify-content:space-between;" onclick="ProShop.chonHV('${h.MaHV}')">
                <span><b>${esc(h.HoTen)}</b> (${esc(h.SoDienThoai || h.MaHV)})</span>
                <span style="color:#047857;">${esc(h.HangThanhVien)}</span>
              </button>
            `).join('')}
          </div>` : ''}
          ${st.selectedHV ? `
            <div style="margin-top:8px;padding-top:7px;border-top:1px dashed #cbd5e1;font-size:12px;">
              <div>Đã chọn: <b>${esc(st.selectedHV.HoTen)}</b> — Hạng <b>${esc(st.selectedHV.HangThanhVien)}</b> ${st.selectedHV.PhanTramHang ? `(-${st.selectedHV.PhanTramHang}%)` : ''}</div>
              <div>Số dư Ví: <b style="color:#047857;">${st.selectedHV.CoVi ? fmt(st.selectedHV.SoDuVi) : 'Chưa kích hoạt'}</b></div>
            </div>
          ` : ''}
        </div>`;
    }

    const cartHtml = st.cart.length ? st.cart.map(c => {
      const p = getProd(c.maDungCu);
      if (!p) return '';
      return `
        <div class="ps-cart-item">
          <div style="flex:1;">
            <div style="font-weight:700;color:#0f172a;">${esc(p.TenDungCu)}</div>
            <div style="font-size:11.5px;color:#64748b;">
              ${fmt(p.GiaSauGiam)}${p.PhanTramGiam > 0 ? ` <span style="color:#be123c;">(-${p.PhanTramGiam}%)</span>` : ''}
              ${p.NhomPOS === 'Thue_UV' && st.customerMode !== 'VongQR' ? ` • Cọc ${fmt(p.TienCocThue)}` : ''}
            </div>
          </div>
          <div class="ps-qty-ctrl">
            <button class="ps-qty-btn" onclick="ProShop.changeQty('${c.maDungCu}', -1)">−</button>
            <b style="min-width:20px;text-align:center;">${c.soLuong}</b>
            <button class="ps-qty-btn" onclick="ProShop.changeQty('${c.maDungCu}', 1)">+</button>
          </div>
        </div>
      `;
    }).join('') : `<div style="text-align:center;padding:24px 8px;color:#94a3b8;font-size:12.5px;">Bấm vào sản phẩm hoặc Combo bên trái để thêm vào giỏ.</div>`;

    const payMethodsHtml = st.customerMode === 'VongQR'
      ? `<div class="ps-box-soft" style="background:#eff6ff;border-color:#bfdbfe;color:#1e3a8a;font-size:12px;">Hệ thống sẽ <b>tự ưu tiên trừ Ví trả trước</b> (có kiểm tra hạn mức ngày), nếu không có Ví sẽ <b>Ghi sổ vòng</b> chốt chung lúc Check-out.</div>`
      : `
        <div style="display:flex;gap:6px;margin-top:8px;">
          <button type="button" class="ps-mode ${st.phuongThucTT === 'TienMat' ? 'active' : ''}" style="flex:1;" onclick="ProShop.setPT('TienMat')">💵 Tiền mặt</button>
          <button type="button" class="ps-mode ${st.phuongThucTT === 'ChuyenKhoan' ? 'active' : ''}" style="flex:1;" onclick="ProShop.setPT('ChuyenKhoan')">🏦 VietQR</button>
          ${st.customerMode === 'HoiVien' && st.selectedHV?.CoVi ? `<button type="button" class="ps-mode ${st.phuongThucTT === 'ViTraTruoc' ? 'active' : ''}" style="flex:1;" onclick="ProShop.setPT('ViTraTruoc')">💳 Trừ Ví</button>` : ''}
        </div>
      `;

    return `
      <div class="ps-layout">
        <div class="ps-panel">
          <div class="ps-filter-row">
            <div class="ps-tabs">
              <button class="ps-tab ${st.mainTab === 'noibat' ? 'active' : ''}" onclick="ProShop.setMainTab('noibat')">⭐ Nổi bật</button>
              <button class="ps-tab ${st.mainTab === 'fb' ? 'active' : ''}" onclick="ProShop.setMainTab('fb')">🥤 Nước & Ăn vặt</button>
              <button class="ps-tab ${st.mainTab === 'doboi' ? 'active' : ''}" onclick="ProShop.setMainTab('doboi')">🩱 Đồ bơi & Phụ kiện</button>
              <button class="ps-tab ${st.mainTab === 'thue' ? 'active' : ''}" onclick="ProShop.setMainTab('thue')">🔄 Cho thuê dụng cụ</button>
              <button class="ps-tab ${st.mainTab === 'giamgia' ? 'active' : ''}" onclick="ProShop.setMainTab('giamgia')">🏷️ Đang giảm giá (${saleCount})</button>
            </div>
            <input class="ps-search" placeholder="🔍 Tìm nhanh tên / mã..." value="${esc(st.keyword)}" oninput="ProShop.setKeyword(this.value)">
          </div>
          ${subFilterHtml}
          ${comboHtml}
          <div class="ps-grid">${cardsHtml}</div>
        </div>

        <div class="ps-panel ps-sticky">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <b style="font-size:15px;color:#0f2942;">🧾 Giỏ hàng & Thanh toán</b>
            ${st.cart.length ? `<button class="ps-btn-sm" onclick="ProShop.clearCart()">Xóa giỏ</button>` : ''}
          </div>
          <div class="ps-modes">
            <button type="button" class="ps-mode ${st.customerMode === 'KhachLe' ? 'active' : ''}" onclick="ProShop.setMode('KhachLe')">👤 Khách lẻ</button>
            <button type="button" class="ps-mode ${st.customerMode === 'VongQR' ? 'active' : ''}" onclick="ProShop.setMode('VongQR')">⌚ Vòng QR</button>
            <button type="button" class="ps-mode ${st.customerMode === 'HoiVien' ? 'active' : ''}" onclick="ProShop.setMode('HoiVien')">💳 Hội viên</button>
          </div>
          ${customerBox}
          <div class="ps-cart-list">${cartHtml}</div>
          <div>
            <div class="ps-sum-row"><span>Tạm tính</span><b>${fmt(totals.tamTinh)}</b></div>
            ${totals.giamGia > 0 ? `<div class="ps-sum-row" style="color:#be123c;"><span>Giảm giá (${esc(totals.lyDo)})</span><b>-${fmt(totals.giamGia)}</b></div>` : ''}
            ${totals.tienCocThue > 0 ? `<div class="ps-sum-row" style="color:#b45309;"><span>Tiền cọc đồ thuê (hoàn khi trả)</span><b>+${fmt(totals.tienCocThue)}</b></div>` : ''}
            <div class="ps-sum-total"><span>Tổng thu</span><span>${fmt(totals.tongThanhToan + totals.tienCocThue)}</span></div>
          </div>
          ${payMethodsHtml}
          <button type="button" class="ps-pay-btn" ${st.cart.length ? '' : 'disabled'} onclick="ProShop.checkout()">
            ${st.customerMode === 'VongQR' ? '✅ Xác nhận gắn Vòng QR' : '🖨️ Thanh toán & In Hóa đơn K80'}
          </button>
        </div>
      </div>
    `;
  }

  function renderUV() {
    const kho = st.uvData.kho || [];
    const logs = st.uvData.nhatKy || [];
    const choCount = logs.filter(l => l.TrangThai === 'ChoUV').length;

    return `
      <div class="ps-panel" style="margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <div>
            <b style="font-size:15px;color:#0f2942;">🧼 Kho Cho thuê & Quy trình Vệ sinh</b>
            <div style="font-size:12.5px;color:#64748b;">Vòng đời chuẩn: Sẵn sàng → Đang cho thuê → Chờ xử lý (giặt / vệ sinh) → Sẵn sàng (đồ gắn Vòng QR tự chuyển sang Chờ xử lý khi Check-out).</div>
          </div>
          ${choCount ? `<button class="ps-btn-sm ps-btn-emerald" onclick="ProShop.xongUVTatCa()">✅ Hoàn tất xử lý tất cả (${choCount})</button>` : ''}
        </div>
        <div class="ps-grid">
          ${kho.map(k => `
            <div class="ps-card" style="cursor:default;">
              <div class="ps-img-box" style="height:86px;"><img src="${esc(k.HinhAnh)}" alt=""></div>
              <div class="ps-name" style="min-height:auto;">${esc(k.TenDungCu)}</div>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;text-align:center;font-size:11.5px;margin-top:4px;">
                <div style="background:#ecfdf5;color:#047857;padding:5px 2px;border-radius:7px;"><b>${k.SanSang}</b><br>Sẵn sàng</div>
                <div style="background:#eff6ff;color:#1d4ed8;padding:5px 2px;border-radius:7px;"><b>${k.DangThue}</b><br>Đang thuê</div>
                <div style="background:#fef3c7;color:#b45309;padding:5px 2px;border-radius:7px;"><b>${k.ChoUV}</b><br>Chờ xử lý</div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="ps-panel">
        <b style="font-size:14.5px;color:#0f2942;display:block;margin-bottom:10px;">📋 Nhật ký Thu hồi & Chờ xử lý (Giặt / Vệ sinh)</b>
        <table class="ps-tbl">
          <thead><tr><th>#</th><th>Dụng cụ</th><th>Khách / Vòng QR</th><th>SL</th><th>Cọc</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
          <tbody>
            ${logs.length ? logs.map(l => {
              const badge = l.TrangThai === 'DangThue'
                ? '<span class="ps-badge ps-b-new">Đang cho thuê</span>'
                : (l.TrangThai === 'ChoUV' ? '<span class="ps-badge ps-b-hot">🧼 Chờ xử lý</span>' : '<span class="ps-stock">Đã xử lý</span>');
              const btn = l.TrangThai === 'DangThue'
                ? `<button class="ps-btn-sm ps-btn-navy" onclick="ProShop.thuHoiUV(${l.MaThue})">📥 Thu hồi → Chờ xử lý</button>`
                : (l.TrangThai === 'ChoUV' ? `<button class="ps-btn-sm ps-btn-emerald" onclick="ProShop.xongUV(${l.MaThue})">✅ Xong xử lý → Sẵn sàng</button>` : '<span style="color:#94a3b8;">Hoàn tất</span>');
              return `<tr>
                <td>#${l.MaThue}</td>
                <td><b>${esc(l.TenDichVu)}</b><div style="font-size:11.5px;color:#64748b;">${fmtDT(l.ThoiGianThue)}</div></td>
                <td>${esc(l.TenKhach || '')}${l.MaVongTayQR ? ` <small style="color:#0369a1;">(${esc(l.MaVongTayQR)})</small>` : ''}</td>
                <td><b>×${l.SoLuong}</b></td>
                <td>${Number(l.TienCoc) > 0 ? fmt(l.TienCoc) : 'Theo vòng'}</td>
                <td>${badge}</td>
                <td>${btn}</td>
              </tr>`;
            }).join('') : `<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:24px;">Chưa có lượt cho thuê nào.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderHistoryAndPromo() {
    const kw = st.promoFilter.trim().toLowerCase();
    const prods = st.products.filter(p => !kw || p.TenDungCu.toLowerCase().includes(kw) || p.MaDungCu.toLowerCase().includes(kw));

    return `
      <div class="ps-panel" style="margin-bottom:16px;">
        <b style="font-size:15px;color:#0f2942;display:block;margin-bottom:10px;">🧾 Lịch sử Hóa đơn Pro-Shop & In lại K80</b>
        <table class="ps-tbl">
          <thead><tr><th>Mã HĐ</th><th>Thời gian</th><th>Khách hàng</th><th>Thanh toán</th><th>Giảm giá</th><th>Tổng tiền</th><th>In lại</th></tr></thead>
          <tbody>
            ${st.hoaDonList.length ? st.hoaDonList.map(h => `
              <tr>
                <td><b>${esc(h.MaHD)}</b></td>
                <td>${fmtDT(h.NgayLap)}</td>
                <td>${esc(h.TenKhach)}</td>
                <td>${esc(h.PhuongThucTT)}</td>
                <td style="color:#be123c;">${Number(h.GiamGia) > 0 ? '-' + fmt(h.GiamGia) : '—'}</td>
                <td><b>${fmt(h.TongThanhToan)}</b></td>
                <td><button class="ps-btn-sm" onclick="ProShop.inLai('${h.MaHD}')">🖨️ In lại (${h.SoLanIn || 1})</button></td>
              </tr>
            `).join('') : `<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:20px;">Chưa có hóa đơn Pro-Shop nào.</td></tr>`}
          </tbody>
        </table>
      </div>

      <div class="ps-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
          <b style="font-size:15px;color:#0f2942;">🏷️ Bật/Tắt Giảm giá & Nhãn nổi bật nhanh</b>
          <input class="ps-search" placeholder="Lọc theo tên / mã..." value="${esc(st.promoFilter)}" oninput="ProShop.setPromoFilter(this.value)">
        </div>
        <div style="max-height:360px;overflow-y:auto;">
          <table class="ps-tbl">
            <thead><tr><th>Mã</th><th>Sản phẩm</th><th>Giá gốc</th><th>% Giảm</th><th>Nhãn</th><th>Ghim Nổi bật</th><th></th></tr></thead>
            <tbody>
              ${prods.map(p => `
                <tr>
                  <td><b>${esc(p.MaDungCu)}</b></td>
                  <td>${esc(p.TenDungCu)}</td>
                  <td>${fmt(p.GiaBan)}</td>
                  <td><input id="psGiam_${p.MaDungCu}" type="number" min="0" max="80" value="${p.PhanTramGiam}" style="width:62px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;">%</td>
                  <td>
                    <select id="psTag_${p.MaDungCu}" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;">
                      <option value="" ${!p.NhanTag ? 'selected' : ''}>Không</option>
                      <option value="MOI" ${p.NhanTag === 'MOI' ? 'selected' : ''}>✨ Mới</option>
                      <option value="XAKHO" ${p.NhanTag === 'XAKHO' ? 'selected' : ''}>Xả kho</option>
                    </select>
                  </td>
                  <td><input id="psNB_${p.MaDungCu}" type="checkbox" ${p.LaNoiBat ? 'checked' : ''}></td>
                  <td><button class="ps-btn-sm ps-btn-navy" onclick="ProShop.savePromo('${p.MaDungCu}')">Lưu</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function paint() {
    if (!rootEl) return;
    injectStyles();
    const uvBadge = st.uvSummary.choUV > 0 ? `<span class="ps-pill-cnt">${st.uvSummary.choUV}</span>` : '';
    rootEl.innerHTML = `
      <div class="ps-wrap">
        <div class="ps-topbar">
          <div>
            <div style="font-size:16px;font-weight:800;">🛍️ Quầy Pro-Shop, F&B & Kho Cho thuê</div>
            <div style="font-size:12px;color:#cbd5e1;">Liên kết 2 chiều Vòng QR • Trừ kho thực tế • Áp 1 mức giảm giá cao nhất</div>
          </div>
          <div class="ps-subtabs">
            <button class="ps-subtab ${st.subView === 'pos' ? 'active' : ''}" onclick="ProShop.setSubView('pos')">🏪 Bán hàng POS</button>
            <button class="ps-subtab ${st.subView === 'uv' ? 'active' : ''}" onclick="ProShop.setSubView('uv')">🧼 Kho Thuê & Vệ sinh ${uvBadge}</button>
            <button class="ps-subtab ${st.subView === 'history' ? 'active' : ''}" onclick="ProShop.setSubView('history')">🧾 Hóa đơn & Khuyến mãi</button>
          </div>
        </div>
        ${st.subView === 'pos' ? renderPOS() : (st.subView === 'uv' ? renderUV() : renderHistoryAndPromo())}
      </div>
    `;
  }

  window.ProShop = {
    async render(container) {
      rootEl = container;
      rootEl.innerHTML = '<div style="padding:28px;color:#64748b;">Đang tải dữ liệu Quầy Pro-Shop & F&B...</div>';
      try {
        await loadCatalog();
        if (st.subView === 'uv') await loadUV();
        if (st.subView === 'history') await loadHistory();
        paint();
      } catch (e) {
        rootEl.innerHTML = `<div style="padding:24px;color:#be123c;">Lỗi: ${esc(e.message)}</div>`;
      }
    },
    async refreshCatalog() {
      try {
        await loadCatalog();
        if (rootEl && !rootEl.classList.contains('kn-vb-hidden') && rootEl.querySelector('.ps-wrap')) {
          paint();
        }
      } catch (_) {}
    },
    openForPhien(maPhien) {
      st.subView = 'pos';
      st.customerMode = 'VongQR';
      st.selectedPhienId = String(maPhien);
      st.fromLocker = true;
      if (typeof window.switchTab === 'function') {
        window.switchTab('quay-proshop', document.querySelector('[data-tab="quay-proshop"]'));
      }
    },
    async setSubView(v) {
      st.subView = v;
      if (v === 'pos') await loadCatalog();
      if (v === 'uv') await loadUV();
      if (v === 'history') { await loadCatalog(); await loadHistory(); }
      paint();
    },
    setMainTab(t) { st.mainTab = t; st.subFilter = 'ALL'; st.keyword = ''; paint(); },
    setSubFilter(f) { st.subFilter = f; paint(); },
    setKeyword(k) { st.keyword = k; paint(); },
    setMode(m) { st.customerMode = m; if (m !== 'HoiVien' && st.phuongThucTT === 'ViTraTruoc') st.phuongThucTT = 'TienMat'; paint(); },
    setPhien(id) { st.selectedPhienId = id; paint(); },
    setKhachLe(v) { st.khachLeTen = v; },
    setHvQuery(v) { st.hvQuery = v; },
    setPT(p) { st.phuongThucTT = p; paint(); },
    setPromoFilter(v) { st.promoFilter = v; paint(); },

    addToCart(ma) {
      const p = getProd(ma);
      if (!p || p.SoLuongTon <= 0) return;
      const ex = st.cart.find(c => c.maDungCu === ma);
      if (ex) {
        if (ex.soLuong >= p.SoLuongTon) return toast(`"${p.TenDungCu}" chỉ còn ${p.SoLuongTon} trong kho.`, true);
        ex.soLuong += 1;
      } else {
        st.cart.push({ maDungCu: ma, soLuong: 1 });
      }
      paint();
    },
    addCombo(id) {
      const cb = st.combos.find(x => x.id === id);
      if (!cb || !cb.conHang) return;
      for (const ci of cb.items) {
        const p = getProd(ci.maDungCu);
        const ex = st.cart.find(c => c.maDungCu === ci.maDungCu);
        const nextQty = (ex ? ex.soLuong : 0) + ci.soLuong;
        if (!p || nextQty > p.SoLuongTon) return toast(`Không đủ tồn kho cho ${cb.ten}.`, true);
      }
      for (const ci of cb.items) {
        const ex = st.cart.find(c => c.maDungCu === ci.maDungCu);
        if (ex) ex.soLuong += ci.soLuong;
        else st.cart.push({ maDungCu: ci.maDungCu, soLuong: ci.soLuong });
      }
      st.comboIds.push(cb.id);
      toast(`Đã thêm ${cb.ten} (-${fmt(cb.giamVND)})`);
      paint();
    },
    changeQty(ma, delta) {
      const idx = st.cart.findIndex(c => c.maDungCu === ma);
      if (idx < 0) return;
      const p = getProd(ma);
      const next = st.cart[idx].soLuong + delta;
      if (next <= 0) st.cart.splice(idx, 1);
      else if (p && next > p.SoLuongTon) return toast(`Chỉ còn ${p.SoLuongTon} trong kho.`, true);
      else st.cart[idx].soLuong = next;
      paint();
    },
    clearCart() { st.cart = []; st.comboIds = []; paint(); },

    async timHV() {
      if (!st.hvQuery.trim()) return;
      const r = await fetch(`/api/proshop/khach-hang?q=${encodeURIComponent(st.hvQuery.trim())}`);
      st.hvResults = await r.json();
      paint();
    },
    chonHV(maHV) {
      st.selectedHV = st.hvResults.find(h => h.MaHV === maHV) || null;
      st.hvResults = [];
      paint();
    },

    async checkout() {
      if (!st.cart.length) return;
      if (st.customerMode === 'HoiVien' && !st.selectedHV) {
        return toast('Vui lòng tìm và chọn Hội viên trước khi thanh toán (hoặc chuyển sang Khách lẻ).', true);
      }
      if (st.customerMode === 'VongQR' && !st.selectedPhienId) {
        return toast('Vui lòng chọn Vòng tay QR đang bơi trước khi xác nhận.', true);
      }
      try {
        const res = await fetch('/api/proshop/thanh-toan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cheDoKhach: st.customerMode,
            maPhien: st.customerMode === 'VongQR' ? Number(st.selectedPhienId) : null,
            maHV: st.customerMode === 'HoiVien' ? (st.selectedHV?.MaHV || null) : null,
            tenKhachLe: st.khachLeTen,
            phuongThucTT: st.phuongThucTT,
            items: st.cart,
            comboIds: st.comboIds,
            ghiChu: st.ghiChu,
            maQL: getMaQL()
          })
        });
        const data = await res.json();
        if (!res.ok) return toast(data.error || 'Lỗi thanh toán', true);
        toast(data.message);
        const syncedSess = st.customerMode === 'VongQR' ? st.activeSessions.find(x => String(x.MaPhien) === String(st.selectedPhienId)) : null;
        const goBack = st.customerMode === 'VongQR' && st.fromLocker;
        st.cart = [];
        st.comboIds = [];
        st.khachLeTen = '';
        st.selectedHV = null;
        st.hvQuery = '';
        st.hvResults = [];
        await loadCatalog();
        paint();
        if (typeof window.loadKhoVaQuaTang === 'function') window.loadKhoVaQuaTang();
        try {
          const u = JSON.parse(localStorage.getItem('currentUser') || 'null') || {};
          const role = String(u.role || u.VaiTro || '').trim().toLowerCase();
          if (role !== 'letan' && typeof window.loadDoanhThu === 'function') window.loadDoanhThu();
        } catch (_) {}
        if (data.hoaDon && st.customerMode !== 'VongQR') printK80(data.hoaDon);
        if (syncedSess && goBack && typeof window.switchTab === 'function') {
          st.fromLocker = false;
          window.switchTab('quay-tudo', document.querySelector('[data-tab="quay-tudo"]'));
          if (window.knSyncLockerAfterProShop) window.knSyncLockerAfterProShop(syncedSess.MaVongTayQR || syncedSess.MaTu);
        }
      } catch (e) {
        toast(e.message, true);
      }
    },

    async thuHoiUV(maThue) {
      const r = await fetch(`/api/proshop/uv/${maThue}/thu-hoi`, { method: 'POST' });
      const d = await r.json();
      if (!r.ok) return toast(d.error || 'Lỗi', true);
      toast(d.message);
      await Promise.all([loadCatalog(), loadUV()]);
      paint();
    },
    async xongUV(maThue) {
      const r = await fetch(`/api/proshop/uv/${maThue}/xong-uv`, { method: 'POST' });
      const d = await r.json();
      if (!r.ok) return toast(d.error || 'Lỗi', true);
      toast(d.message);
      await Promise.all([loadCatalog(), loadUV()]);
      paint();
    },
    async xongUVTatCa() {
      const r = await fetch('/api/proshop/uv/xong-uv-tat-ca', { method: 'POST' });
      const d = await r.json();
      if (!r.ok) return toast(d.error || 'Lỗi', true);
      toast(d.message);
      await Promise.all([loadCatalog(), loadUV()]);
      paint();
    },
    async savePromo(ma) {
      const giam = Number(document.getElementById('psGiam_' + ma)?.value || 0);
      const tag = document.getElementById('psTag_' + ma)?.value || '';
      const nb = Boolean(document.getElementById('psNB_' + ma)?.checked);
      const r = await fetch(`/api/proshop/san-pham/${encodeURIComponent(ma)}/khuyen-mai`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phanTramGiam: giam, nhanTag: tag || null, laNoiBat: nb })
      });
      const d = await r.json();
      if (!r.ok) return toast(d.error || 'Lỗi lưu khuyến mãi', true);
      toast(d.message);
      await loadCatalog();
      paint();
    },
    async inLai(maHD) {
      const r = await fetch(`/api/proshop/hoadon/${encodeURIComponent(maHD)}/in-lai`, { method: 'POST' });
      const hd = await r.json();
      if (!r.ok) return toast(hd.error || 'Không in lại được', true);
      printK80(hd);
      await loadHistory();
      paint();
    }
  };

/*KN_PS_HV_MODAL_START*/
let _psHvCache = [];
  let _psHvFilter = 'ALL';

  function _psRenderHvModalList() {
    const box = document.getElementById('knPsHvList');
    if (!box) return;
    const q = String(document.getElementById('knPsHvSearch')?.value || '').trim().toLowerCase();
    const list = _psHvCache.filter(h => {
      if (_psHvFilter === 'CO_VI' && !h.DaKichHoatVi) return false;
      if (_psHvFilter === 'CO_THE' && !(h.soTheHoatDong > 0)) return false;
      if (q) {
        const hay = (h.HoTen + ' ' + h.SoDienThoai + ' ' + h.MaHV).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!list.length) {
      box.innerHTML = '<div style="padding:22px;text-align:center;color:#64748b;font-size:13px;">Không tìm thấy hội viên phù hợp.</div>';
      return;
    }

    box.innerHTML = list.map(h => {
      const viTxt = h.DaKichHoatVi
        ? `<span style="color:#059669;font-weight:700;">Ví: ${fmt(h.SoDuVi)}</span>`
        : '<span style="color:#94a3b8;">Chưa mở Ví</span>';
      const theTxt = h.soTheHoatDong > 0
        ? `<span style="background:#e0f2fe;color:#0369a1;padding:2px 6px;border-radius:6px;font-size:11px;font-weight:700;">${h.soTheHoatDong} thẻ</span>`
        : '';
      const qKey = esc((h.MaHV || '').replace(/'/g, ''));
      return `
        <button type="button" onclick="window.knPsPickHv('${qKey}')" style="width:100%;text-align:left;padding:10px 12px;border:1px solid #e2e8f0;border-radius:10px;background:#fff;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <div style="font-weight:700;color:#0f172a;font-size:13.5px;">${esc(h.HoTen)} ${theTxt}</div>
            <div style="font-size:12px;color:#64748b;">${esc(h.MaHV)} • ${esc(h.SoDienThoai || 'Chưa có SĐT')}</div>
          </div>
          <div style="text-align:right;font-size:12px;">
            <div style="font-weight:700;color:#0284c7;">${esc(h.HangThanhVien)}</div>
            <div>${viTxt}</div>
          </div>
        </button>
      `;
    }).join('');
  }

  window.knPsFilterHvList = _psRenderHvModalList;

  window.knPsCloseHvModal = function () {
    const bd = document.getElementById('knPsHvBackdrop');
    if (bd) bd.style.display = 'none';
  };

  window.knPsSetHvFilter = function (f) {
    _psHvFilter = f || 'ALL';
    document.querySelectorAll('#knPsHvFilters button[data-f]').forEach(b => {
      const act = b.dataset.f === _psHvFilter;
      b.style.background = act ? '#0f2942' : '#f1f5f9';
      b.style.color = act ? '#fff' : '#334155';
    });
    _psRenderHvModalList();
  };

  window.knPsPickHv = async function (maHV) {
    window.knPsCloseHvModal();
    if (!window.ProShop) return;
    if (typeof ProShop.setHvQuery === 'function') ProShop.setHvQuery(maHV);
    if (typeof ProShop.timHV === 'function') await ProShop.timHV();
    if (typeof ProShop.chonHV === 'function') ProShop.chonHV(maHV);
  };

  window.knPsOpenHvModal = async function () {
    let bd = document.getElementById('knPsHvBackdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'knPsHvBackdrop';
      bd.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);backdrop-filter:blur(3px);z-index:10060;display:none;align-items:center;justify-content:center;padding:14px;';
      bd.onclick = e => { if (e.target === bd) window.knPsCloseHvModal(); };
      bd.innerHTML = `
        <div style="width:100%;max-width:520px;max-height:82vh;background:#fff;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(0,0,0,.25);">
          <div style="background:#0f2942;color:#fff;padding:13px 16px;display:flex;justify-content:space-between;align-items:center;">
            <b style="font-size:15px;">👥 Chọn nhanh Hội viên</b>
            <button type="button" onclick="window.knPsCloseHvModal()" style="background:rgba(255,255,255,.15);border:none;color:#fff;width:28px;height:28px;border-radius:8px;cursor:pointer;font-weight:700;">✕</button>
          </div>
          <div style="padding:12px 14px;border-bottom:1px solid #e2e8f0;display:flex;flex-direction:column;gap:8px;">
            <input id="knPsHvSearch" class="ps-search" style="width:100%;box-sizing:border-box;" placeholder="Gõ tên, SĐT hoặc mã HV để lọc nhanh..." oninput="window.knPsFilterHvList()" />
            <div id="knPsHvFilters" style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" data-f="ALL" onclick="window.knPsSetHvFilter('ALL')" style="padding:5px 10px;border-radius:8px;border:none;cursor:pointer;font-size:12px;font-weight:700;background:#0f2942;color:#fff;">Tất cả</button>
              <button type="button" data-f="CO_VI" onclick="window.knPsSetHvFilter('CO_VI')" style="padding:5px 10px;border-radius:8px;border:none;cursor:pointer;font-size:12px;font-weight:700;background:#f1f5f9;color:#334155;">Đã mở Ví</button>
              <button type="button" data-f="CO_THE" onclick="window.knPsSetHvFilter('CO_THE')" style="padding:5px 10px;border-radius:8px;border:none;cursor:pointer;font-size:12px;font-weight:700;background:#f1f5f9;color:#334155;">Đang có thẻ</button>
            </div>
          </div>
          <div id="knPsHvList" style="padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;flex:1;"></div>
        </div>
      `;
      document.body.appendChild(bd);
    }
    _psHvFilter = 'ALL';
    bd.style.display = 'flex';
    const inp = document.getElementById('knPsHvSearch');
    if (inp) { inp.value = ''; setTimeout(() => inp.focus(), 50); }
    const box = document.getElementById('knPsHvList');
    if (box) box.innerHTML = '<div style="padding:22px;text-align:center;color:#64748b;font-size:13px;">Đang tải danh sách hội viên...</div>';
    try {
      const res = await fetch('/api/veboi/hoi-vien');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi tải danh sách hội viên');
      _psHvCache = data.items || [];
      window.knPsSetHvFilter('ALL');
    } catch (e) {
      if (box) box.innerHTML = '<div style="padding:22px;text-align:center;color:#dc2626;font-size:13px;">' + esc(e.message) + '</div>';
    }
  };
/*KN_PS_HV_MODAL_END*/
})();
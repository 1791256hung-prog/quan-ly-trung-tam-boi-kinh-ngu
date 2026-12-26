// public/in-phieu.js — Dùng chung cho chức năng In phiếu CLB Bơi Kình Ngư Huế

function _escHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function _formatVND(amount) {
    return Number(amount || 0).toLocaleString('vi-VN') + ' đ';
}

function _formatDateVN(dateVal) {
    const d = dateVal ? new Date(dateVal) : new Date();
    if (isNaN(d.getTime())) return '';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `Ngày ${dd} tháng ${mm} năm ${yyyy}`;
}

function _docTienBangChu(so) {
    so = Math.round(Number(so || 0));
    if (so <= 0) return 'Không đồng';
    const chuSo = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
    const donViNhom = ['', 'nghìn', 'triệu', 'tỷ'];

    function doc3So(n, dayDu) {
        const tram = Math.floor(n / 100);
        const chuc = Math.floor((n % 100) / 10);
        const dv = n % 10;
        let kq = '';
        if (tram > 0 || dayDu) kq += chuSo[tram] + ' trăm';
        if (chuc === 0 && dv > 0 && (tram > 0 || dayDu)) kq += ' linh';
        if (chuc === 1) kq += ' mười';
        else if (chuc > 1) kq += ' ' + chuSo[chuc] + ' mươi';
        if (dv === 1) kq += (chuc > 1 ? ' mốt' : ' một');
        else if (dv === 5) kq += (chuc > 0 ? ' lăm' : ' năm');
        else if (dv > 0) kq += ' ' + chuSo[dv];
        return kq.trim();
    }

    const nhom = [];
    while (so > 0) {
        nhom.push(so % 1000);
        so = Math.floor(so / 1000);
    }

    let chuoi = '';
    for (let i = nhom.length - 1; i >= 0; i--) {
        if (nhom[i] === 0) continue;
        const dayDu = i < nhom.length - 1;
        chuoi += (chuoi ? ' ' : '') + doc3So(nhom[i], dayDu) + (donViNhom[i] ? ' ' + donViNhom[i] : '');
    }
    chuoi = chuoi.trim();
    return chuoi.charAt(0).toUpperCase() + chuoi.slice(1) + ' đồng chẵn.';
}

function _layTenQuanLyHienTai() {
    try {
        const raw = localStorage.getItem('user') || localStorage.getItem('currentUser') || localStorage.getItem('taiKhoan');
        if (raw) {
            const u = JSON.parse(raw);
            return u.HoTen || u.TenQL || u.TenHienThi || u.TenDangNhap || '';
        }
        return localStorage.getItem('hoTen') || localStorage.getItem('tenQL') || '';
    } catch (_) {
        return '';
    }
}

async function inBienLaiHocPhi(maPhieuDK, tenNguoiThu) {
    if (!maPhieuDK) return alert('Thiếu mã phiếu đăng ký để in!');

    try {
        const res = await fetch(`/api/bien-lai-hoc-phi/${encodeURIComponent(maPhieuDK)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Không lấy được dữ liệu biên lai.');

        const nguoiThu = tenNguoiThu || _layTenQuanLyHienTai();
        const ghiChuMacDinh = data.GhiChu
            ? data.GhiChu
            : 'Đã thanh toán chuyển khoản';
        const lopVaSuat = data.SuatHoc && data.SuatHoc !== 'Theo lịch lớp'
            ? `${data.TenLop} (${data.SuatHoc})`
            : data.TenLop;

        const html = `<!DOCTYPE html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <title>Biên lai thu học phí - ${_escHtml(data.MaPhieuDK)}</title>
    <style>
        @page { size: A5 landscape; margin: 10mm; }
        * { box-sizing: border-box; }
        body {
            font-family: "Times New Roman", Times, serif;
            color: #111;
            margin: 0;
            padding: 16px;
            background: #eef2f7;
            font-size: 14px;
            line-height: 1.45;
        }
        .toolbar {
            max-width: 780px;
            margin: 0 auto 14px;
            background: #fff;
            padding: 10px 14px;
            border-radius: 10px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.08);
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            align-items: center;
            justify-content: space-between;
            font-family: system-ui, -apple-system, sans-serif;
            font-size: 13px;
        }
        .toolbar select, .toolbar input {
            padding: 6px 10px;
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            font-size: 13px;
        }
        .toolbar-actions { display: flex; gap: 8px; }
        .btn {
            border: none;
            border-radius: 7px;
            padding: 7px 14px;
            font-weight: 600;
            cursor: pointer;
            font-size: 13px;
        }
        .btn-print { background: #0284c7; color: #fff; }
        .btn-close { background: #e2e8f0; color: #334155; }

        .sheet {
            max-width: 780px;
            margin: 0 auto;
            background: #fff;
            padding: 22px 28px;
            border: 1px solid #cbd5e1;
            box-shadow: 0 4px 16px rgba(0,0,0,0.06);
        }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2px solid #0369a1;
            padding-bottom: 10px;
            margin-bottom: 14px;
        }
        .club-name {
            font-size: 16px;
            font-weight: 700;
            color: #0369a1;
            text-transform: uppercase;
        }
        .club-sub { font-size: 12.5px; color: #334155; }
        .receipt-code { text-align: right; font-size: 13px; }
        .receipt-code strong { font-size: 14px; color: #0f172a; }

        .title-block { text-align: center; margin-bottom: 14px; }
        .title-block h1 {
            margin: 0;
            font-size: 21px;
            letter-spacing: 0.5px;
            text-transform: uppercase;
        }
        .title-block .date-line { font-style: italic; font-size: 13px; margin-top: 2px; }

        .info-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 6px 20px;
            margin-bottom: 12px;
        }
        .info-row span.label { color: #334155; }
        .info-row strong { color: #0f172a; }

        table.fee-table {
            width: 100%;
            border-collapse: collapse;
            margin: 10px 0 8px;
        }
        table.fee-table th, table.fee-table td {
            border: 1px solid #475569;
            padding: 7px 10px;
        }
        table.fee-table th {
            background: #f1f5f9;
            text-align: left;
            font-size: 13.5px;
        }
        .text-right { text-align: right; }
        .total-row td {
            font-weight: 700;
            font-size: 15px;
            background: #f8fafc;
        }
        .money-words {
            font-style: italic;
            margin: 6px 0;
            font-size: 13.5px;
        }
        .note-line { margin: 4px 0 18px; font-size: 13.5px; }

        .signatures {
            display: flex;
            justify-content: space-around;
            text-align: center;
            margin-top: 12px;
        }
        .sig-box { width: 42%; }
        .sig-title { font-weight: 700; text-transform: uppercase; font-size: 13.5px; }
        .sig-sub { font-style: italic; font-size: 12px; color: #475569; }
        .sig-space { height: 58px; }
        .sig-name { font-weight: 700; }

        @media print {
            body { background: #fff; padding: 0; }
            .toolbar { display: none !important; }
            .sheet {
                border: none;
                box-shadow: none;
                padding: 0;
                max-width: 100%;
            }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <div>
            <label>Hình thức:
                <select id="selHTTT" onchange="capNhatGhiChu()">
                    <option value="Đã thanh toán chuyển khoản">Chuyển khoản</option>
                    <option value="Đã thanh toán tiền mặt">Tiền mặt</option>
                    <option value="khac">Tùy chỉnh...</option>
                </select>
            </label>
            <input id="inpGhiChu" type="text" value="${_escHtml(ghiChuMacDinh)}" style="width: 240px;" oninput="document.getElementById('txtGhiChu').textContent = this.value">
        </div>
        <div class="toolbar-actions">
            <button class="btn btn-print" onclick="window.print()">🖨️ In / Lưu PDF</button>
            <button class="btn btn-close" onclick="window.close()">Đóng</button>
        </div>
    </div>

    <div class="sheet">
        <div class="header">
            <div>
                <div class="club-name">CLB Bơi Kình Ngư Huế</div>
                <div class="club-sub">Bể bơi Khách sạn Park View — 02 Trần Cao Vân, TP. Huế</div>
                <div class="club-sub">Hotline / Zalo: 0911 345 369</div>
            </div>
            <div class="receipt-code">
                <div>Mã phiếu: <strong>#${_escHtml(data.MaPhieuDK)}</strong></div>
                <div>Mã HV: <strong>${_escHtml(data.MaHV)}</strong></div>
            </div>
        </div>

        <div class="title-block">
            <h1>Biên Lai Thu Học Phí</h1>
            <div class="date-line">${_formatDateVN(data.NgayThu)}</div>
        </div>

        <div class="info-grid">
            <div class="info-row"><span class="label">Họ tên học viên: </span><strong>${_escHtml(data.TenHV)}</strong></div>
            <div class="info-row"><span class="label">Số điện thoại: </span><strong>${_escHtml(data.SDT || '—')}</strong></div>
            <div class="info-row"><span class="label">Khóa học: </span><strong>${_escHtml(data.TenKhoaHoc)}</strong></div>
            <div class="info-row"><span class="label">Lớp / Suất học: </span><strong>${_escHtml(lopVaSuat)}</strong></div>
        </div>

        <table class="fee-table">
            <thead>
                <tr>
                    <th>Nội dung thu</th>
                    <th class="text-right" style="width: 190px;">Số tiền</th>
                </tr>
            </thead>
            <tbody>
                <tr>
                    <td>Học phí gốc (${_escHtml(data.TenKhoaHoc)})</td>
                    <td class="text-right">${_formatVND(data.HocPhiGoc)}</td>
                </tr>
                <tr>
                    <td>Ưu đãi được giảm</td>
                    <td class="text-right">${data.UuDaiGiam > 0 ? '-' + _formatVND(data.UuDaiGiam) : '0 đ'}</td>
                </tr>
                <tr class="total-row">
                    <td>THỰC THU</td>
                    <td class="text-right">${_formatVND(data.ThucThu)}</td>
                </tr>
            </tbody>
        </table>

        <div class="money-words"><strong>Bằng chữ:</strong> ${_escHtml(_docTienBangChu(data.ThucThu))}</div>
        <div class="note-line"><strong>Ghi chú:</strong> <span id="txtGhiChu">${_escHtml(ghiChuMacDinh)}</span></div>

        <div class="signatures">
            <div class="sig-box">
                <div class="sig-title">Người nộp tiền</div>
                <div class="sig-sub">(Ký, ghi rõ họ tên)</div>
                <div class="sig-space"></div>
                <div class="sig-name">${_escHtml(data.TenHV)}</div>
            </div>
            <div class="sig-box">
                <div class="sig-title">Người thu tiền (Quản lý)</div>
                <div class="sig-sub">(Ký, ghi rõ họ tên)</div>
                <div class="sig-space"></div>
                <div class="sig-name">${_escHtml(nguoiThu)}</div>
            </div>
        </div>
    </div>

    <script>
        function capNhatGhiChu() {
            const sel = document.getElementById('selHTTT').value;
            const inp = document.getElementById('inpGhiChu');
            if (sel !== 'khac') {
                inp.value = sel;
                document.getElementById('txtGhiChu').textContent = sel;
            } else {
                inp.focus();
            }
        }
    </script>
</body>
</html>`;

        const win = window.open('', '_blank', 'width=860,height=640');
        if (!win) {
            alert('Trình duyệt đang chặn cửa sổ bật lên (Popup). Hãy cho phép Popup cho localhost:3000 để in biên lai.');
            return;
        }
        win.document.open();
        win.document.write(html);
        win.document.close();
    } catch (err) {
        alert('Không thể tạo biên lai: ' + err.message);
    }
}
// ==================== IN 3 LOẠI PHIẾU XUẤT KHO (BÁN LẺ / QUÀ TẶNG / HAO HỤT) ====================

function _layTenQuanLyDangNhap() {
    try {
        const raw = localStorage.getItem('currentUser') || localStorage.getItem('user') || localStorage.getItem('taiKhoan');
        if (raw) {
            const u = JSON.parse(raw);
            return u.name || u.HoTen || u.TenQL || u.TenHienThi || u.TenDangNhap || '';
        }
        return localStorage.getItem('hoTen') || localStorage.getItem('tenQL') || '';
    } catch (_) {
        return '';
    }
}

async function inPhieuXuatKho(maChungTu, fallbackData = null) {
    if (!maChungTu && !fallbackData) return alert('Thiếu thông tin phiếu xuất kho để in!');
    let payload = null;

    if (maChungTu) {
        try {
            const res = await fetch(`/api/in-phieu-xuat-kho/${encodeURIComponent(maChungTu)}`);
            if (res.ok) payload = await res.json();
        } catch (_) {
            // Chuyển sang dùng dữ liệu dự phòng từ giao diện nếu có
        }
    }

    if (!payload && fallbackData) payload = fallbackData;
    if (!payload) return alert('Không lấy được dữ liệu phiếu xuất kho để in.');

    inPhieuXuatKhoTrucTiep(payload);
}

function inPhieuXuatKhoTrucTiep(data) {
    const loai = data.LoaiXuat || 'BanLe';
    const items = Array.isArray(data.Items) ? data.Items : [];
    const tenQL = data.TenQuanLy || _layTenQuanLyDangNhap();
    const ngayStr = _formatDateVN(data.NgayLap);

    let html = '';

    // 1. HÓA ĐƠN BÁN LẺ (BanLe) — Khổ K80 hoặc A5, không cần khách ký
    if (loai === 'BanLe') {
        const tongTien = items.reduce((s, it) => s + Number(it.SoLuong || 0) * Number(it.DonGiaBan || 0), 0);
        const rowsHtml = items.map((it, idx) => {
            const sl = Number(it.SoLuong || 0);
            const gia = Number(it.DonGiaBan || 0);
            return `
                <tr>
                    <td class="col-stt">${idx + 1}</td>
                    <td>${_escHtml(it.TenDungCu)}</td>
                    <td class="text-center">${sl}</td>
                    <td class="text-right">${Number(gia).toLocaleString('vi-VN')}</td>
                    <td class="text-right"><strong>${Number(sl * gia).toLocaleString('vi-VN')}</strong></td>
                </tr>`;
        }).join('');

        html = `<!DOCTYPE html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <title>Hóa đơn bán lẻ - ${_escHtml(data.MaPhieu)}</title>
    <style id="pageSizeStyle">@page { size: 80mm auto; margin: 4mm; }</style>
    <style>
        * { box-sizing: border-box; }
        body {
            font-family: "Segoe UI", Arial, sans-serif;
            margin: 0; padding: 16px;
            background: #eef2f7; color: #111;
            font-size: 13px; line-height: 1.4;
        }
        .toolbar {
            max-width: 720px; margin: 0 auto 14px;
            background: #fff; padding: 10px 14px; border-radius: 10px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.08);
            display: flex; flex-wrap: wrap; gap: 8px;
            align-items: center; justify-content: space-between;
        }
        .btn { border: none; border-radius: 7px; padding: 7px 13px; font-weight: 600; cursor: pointer; font-size: 13px; }
        .btn-mode { background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; }
        .btn-mode.active { background: #0f172a; color: #fff; border-color: #0f172a; }
        .btn-print { background: #0284c7; color: #fff; }
        .btn-close { background: #e2e8f0; color: #334155; }

        .sheet {
            margin: 0 auto; background: #fff;
            border: 1px solid #cbd5e1; box-shadow: 0 4px 16px rgba(0,0,0,0.06);
        }
        /* Chế độ K80 */
        .sheet.mode-k80 { width: 310px; padding: 14px 12px; font-size: 12px; }
        .sheet.mode-k80 .col-stt { display: none; }
        .sheet.mode-k80 .club-name { font-size: 14px; text-align: center; }
        .sheet.mode-k80 .club-sub { font-size: 11px; text-align: center; }
        .sheet.mode-k80 .bill-title { font-size: 15px; margin: 10px 0 4px; }
        .sheet.mode-k80 table th, .sheet.mode-k80 table td { padding: 4px 3px; border: none; border-bottom: 1px dashed #94a3b8; }

        /* Chế độ A5 */
        .sheet.mode-a5 { width: 720px; padding: 24px 28px; font-family: "Times New Roman", serif; font-size: 14px; }
        .sheet.mode-a5 table th, .sheet.mode-a5 table td { padding: 7px 9px; border: 1px solid #475569; }
        .sheet.mode-a5 table th { background: #f1f5f9; }

        .club-name { font-weight: 800; color: #0369a1; text-transform: uppercase; font-size: 16px; }
        .club-sub { color: #475569; font-size: 12px; }
        .divider { border-top: 1px dashed #64748b; margin: 8px 0; }
        .bill-title { text-align: center; font-weight: 800; text-transform: uppercase; font-size: 19px; margin: 10px 0 2px; }
        .meta { font-size: 12.5px; margin-bottom: 8px; }
        table { width: 100%; border-collapse: collapse; margin: 8px 0; }
        th { text-align: left; }
        .text-center { text-align: center; }
        .text-right { text-align: right; }
        .total-box {
            display: flex; justify-content: space-between; align-items: center;
            font-size: 15px; font-weight: 800; padding: 8px 0 4px;
            border-top: 1.5px solid #0f172a; margin-top: 6px;
        }
        .words { font-style: italic; font-size: 12px; color: #334155; margin-bottom: 10px; }
        .footer-sig { display: flex; justify-content: flex-end; margin-top: 14px; text-align: center; }
        .sig-box { min-width: 170px; }
        .thanks { text-align: center; font-style: italic; font-size: 11.5px; color: #475569; margin-top: 14px; }

        @media print {
            body { background: #fff; padding: 0; }
            .toolbar { display: none !important; }
            .sheet { border: none; box-shadow: none; width: 100% !important; padding: 0 !important; }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <div style="display:flex; gap:6px; align-items:center;">
            <span>Khổ giấy:</span>
            <button id="btnK80" class="btn btn-mode active" onclick="doiKho('k80')">🧾 Bill K80</button>
            <button id="btnA5" class="btn btn-mode" onclick="doiKho('a5')">📄 Khổ A5</button>
        </div>
        <div style="display:flex; gap:8px;">
            <button class="btn btn-print" onclick="window.print()">🖨️ In / Lưu PDF</button>
            <button class="btn btn-close" onclick="window.close()">Đóng</button>
        </div>
    </div>

    <div id="sheetBox" class="sheet mode-k80">
        <div class="club-name">CLB Bơi Kình Ngư Huế</div>
        <div class="club-sub">Bể bơi KS Park View — 02 Trần Cao Vân, TP. Huế</div>
        <div class="club-sub">Hotline / Zalo: 0911 345 369</div>
        <div class="divider"></div>

        <div class="bill-title">Hóa Đơn Bán Lẻ</div>
        <div style="text-align:center; font-style:italic; font-size:12px; margin-bottom:8px;">${ngayStr}</div>

        <div class="meta">
            <div>Mã phiếu: <strong>#${_escHtml(data.MaPhieu)}</strong></div>
            <div>Quản lý trực quầy: <strong>${_escHtml(tenQL || 'Quản lý')}</strong></div>
            ${data.GhiChu ? `<div>Ghi chú: ${_escHtml(data.GhiChu)}</div>` : ''}
        </div>

        <table>
            <thead>
                <tr>
                    <th class="col-stt" style="width:36px;">STT</th>
                    <th>Dụng cụ</th>
                    <th class="text-center" style="width:36px;">SL</th>
                    <th class="text-right">Đơn giá</th>
                    <th class="text-right">Thành tiền</th>
                </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
        </table>

        <div class="total-box">
            <span>TỔNG TIỀN KHÁCH TRẢ:</span>
            <span>${_formatVND(tongTien)}</span>
        </div>
        <div class="words">Bằng chữ: ${_escHtml(_docTienBangChu(tongTien))}</div>

        <div class="footer-sig">
            <div class="sig-box">
                <div style="font-weight:700; text-transform:uppercase; font-size:12.5px;">Quản lý trực quầy</div>
                <div style="font-style:italic; font-size:11px; color:#64748b;">(Ký, ghi rõ họ tên)</div>
                <div style="height:44px;"></div>
                <div style="font-weight:700;">${_escHtml(tenQL)}</div>
            </div>
        </div>
        <div class="thanks">Cảm ơn Quý khách đã tin tưởng CLB Bơi Kình Ngư Huế!</div>
    </div>

    <script>
        function doiKho(mode) {
            const box = document.getElementById('sheetBox');
            const st = document.getElementById('pageSizeStyle');
            box.className = 'sheet mode-' + mode;
            document.getElementById('btnK80').classList.toggle('active', mode === 'k80');
            document.getElementById('btnA5').classList.toggle('active', mode === 'a5');
            st.textContent = mode === 'k80'
                ? '@page { size: 80mm auto; margin: 4mm; }'
                : '@page { size: A5 landscape; margin: 10mm; }';
        }
    </script>
</body>
</html>`;
    }

    // 2. PHIẾU XUẤT QUÀ TẶNG ƯU ĐÃI (TangUuDai) — Thành tiền 0đ, 2 ô ký
    else if (loai === 'TangUuDai') {
        const nguoiNhan = data.NguoiNhan || 'Học viên / Phụ huynh';
        const chuongTrinh = data.ChuongTrinhUuDai || 'Ưu đãi nhóm Trẻ em (Tặng kính/mũ bơi)';
        const rowsHtml = items.map((it, idx) => `
            <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td><strong>${_escHtml(it.TenDungCu)}</strong> <span style="color:#64748b;">(${_escHtml(it.MaDungCu)})</span></td>
                <td style="text-align:center;">${_escHtml(it.DonViTinh || 'Cái')}</td>
                <td style="text-align:center; font-weight:700;">${Number(it.SoLuong || 1)}</td>
                <td style="text-align:right; font-weight:700; color:#15803d;">0 đ (Quà tặng)</td>
            </tr>`).join('');

        html = `<!DOCTYPE html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <title>Phiếu xuất quà tặng ưu đãi - ${_escHtml(data.MaPhieu)}</title>
    <style>
        @page { size: A5 landscape; margin: 10mm; }
        * { box-sizing: border-box; }
        body { font-family: "Times New Roman", Times, serif; margin: 0; padding: 16px; background: #eef2f7; color: #111; font-size: 14px; line-height: 1.45; }
        .toolbar {
            max-width: 780px; margin: 0 auto 14px; background: #fff; padding: 10px 14px; border-radius: 10px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.08); display: flex; flex-wrap: wrap; gap: 8px;
            align-items: center; justify-content: space-between; font-family: system-ui, sans-serif; font-size: 13px;
        }
        .toolbar input { padding: 6px 9px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 13px; }
        .btn { border: none; border-radius: 7px; padding: 7px 14px; font-weight: 600; cursor: pointer; font-size: 13px; }
        .btn-print { background: #16a34a; color: #fff; }
        .btn-close { background: #e2e8f0; color: #334155; }
        .sheet { max-width: 780px; margin: 0 auto; background: #fff; padding: 22px 28px; border: 1px solid #cbd5e1; box-shadow: 0 4px 16px rgba(0,0,0,0.06); }
        .header { display: flex; justify-content: space-between; border-bottom: 2px solid #15803d; padding-bottom: 10px; margin-bottom: 14px; }
        .club-name { font-size: 16px; font-weight: 700; color: #15803d; text-transform: uppercase; }
        .club-sub { font-size: 12.5px; color: #334155; }
        .title-block { text-align: center; margin-bottom: 14px; }
        .title-block h1 { margin: 0; font-size: 20px; text-transform: uppercase; }
        .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 18px; margin-bottom: 12px; }
        .info-full { grid-column: 1 / -1; }
        table { width: 100%; border-collapse: collapse; margin: 10px 0 8px; }
        th, td { border: 1px solid #475569; padding: 7px 10px; }
        th { background: #f0fdf4; text-align: left; }
        .signatures { display: flex; justify-content: space-around; text-align: center; margin-top: 18px; }
        .sig-box { width: 44%; }
        .sig-title { font-weight: 700; text-transform: uppercase; font-size: 13.5px; }
        .sig-sub { font-style: italic; font-size: 12px; color: #475569; }
        .sig-space { height: 56px; }
        .sig-name { font-weight: 700; }
        @media print {
            body { background: #fff; padding: 0; }
            .toolbar { display: none !important; }
            .sheet { border: none; box-shadow: none; padding: 0; max-width: 100%; }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
            <label>Người nhận: <input type="text" value="${_escHtml(nguoiNhan)}" oninput="document.getElementById('txtNhan').textContent=this.value; document.getElementById('sigNhan').textContent=this.value;" style="width:170px;"></label>
            <label>Ưu đãi: <input type="text" value="${_escHtml(chuongTrinh)}" oninput="document.getElementById('txtCT').textContent=this.value" style="width:230px;"></label>
        </div>
        <div style="display:flex; gap:8px;">
            <button class="btn btn-print" onclick="window.print()">🖨️ In / Lưu PDF</button>
            <button class="btn btn-close" onclick="window.close()">Đóng</button>
        </div>
    </div>

    <div class="sheet">
        <div class="header">
            <div>
                <div class="club-name">CLB Bơi Kình Ngư Huế</div>
                <div class="club-sub">Bể bơi Khách sạn Park View — 02 Trần Cao Vân, TP. Huế</div>
                <div class="club-sub">Hotline / Zalo: 0911 345 369</div>
            </div>
            <div style="text-align:right; font-size:13px;">
                <div>Mã phiếu: <strong>#${_escHtml(data.MaPhieu)}</strong></div>
                ${data.MaPhieuDK ? `<div>Phiếu ĐK: <strong>${_escHtml(data.MaPhieuDK)}</strong></div>` : ''}
            </div>
        </div>

        <div class="title-block">
            <h1>Phiếu Xuất Quà Tặng Ưu Đãi</h1>
            <div style="font-style:italic; font-size:13px;">${ngayStr}</div>
        </div>

        <div class="info-grid">
            <div>Học viên / Phụ huynh nhận: <strong id="txtNhan">${_escHtml(nguoiNhan)}</strong></div>
            <div>Số điện thoại: <strong>${_escHtml(data.SDTNguoiNhan || '—')}</strong></div>
            <div class="info-full">Chương trình ưu đãi áp dụng: <strong id="txtCT">${_escHtml(chuongTrinh)}</strong></div>
            ${data.GhiChu ? `<div class="info-full">Ghi chú: ${_escHtml(data.GhiChu)}</div>` : ''}
        </div>

        <table>
            <thead>
                <tr>
                    <th style="width:44px; text-align:center;">STT</th>
                    <th>Tên món quà tặng</th>
                    <th style="width:70px; text-align:center;">ĐVT</th>
                    <th style="width:80px; text-align:center;">Số lượng</th>
                    <th style="width:160px; text-align:right;">Thành tiền</th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
                <tr style="background:#f8fafc; font-weight:700;">
                    <td colspan="4" style="text-align:right;">TỔNG THANH TOÁN:</td>
                    <td style="text-align:right; color:#15803d;">0 đ (Quà tặng)</td>
                </tr>
            </tbody>
        </table>

        <div class="signatures">
            <div class="sig-box">
                <div class="sig-title">Quản lý xuất kho</div>
                <div class="sig-sub">(Ký, ghi rõ họ tên)</div>
                <div class="sig-space"></div>
                <div class="sig-name">${_escHtml(tenQL)}</div>
            </div>
            <div class="sig-box">
                <div class="sig-title">Học viên / Phụ huynh ký đã nhận</div>
                <div class="sig-sub">(Ký, ghi rõ họ tên)</div>
                <div class="sig-space"></div>
                <div class="sig-name" id="sigNhan">${_escHtml(nguoiNhan)}</div>
            </div>
        </div>
    </div>
</body>
</html>`;
    }

    // 3. PHIẾU XUẤT HỦY / HAO HỤT KHO (HaoHut) — Tổn thất tính theo GiaNhap, Chủ trung tâm ký duyệt
    else {
        const tongTonThat = items.reduce((s, it) => s + Number(it.SoLuong || 0) * Number(it.DonGiaNhap || 0), 0);
        const lyDo = data.GhiChu || 'Hư hỏng / hao hụt trong quá trình sử dụng và bảo quản';
        const rowsHtml = items.map((it, idx) => {
            const sl = Number(it.SoLuong || 0);
            const giaNhap = Number(it.DonGiaNhap || 0);
            return `
                <tr>
                    <td style="text-align:center;">${idx + 1}</td>
                    <td><strong>${_escHtml(it.TenDungCu)}</strong> <span style="color:#64748b;">(${_escHtml(it.MaDungCu)})</span></td>
                    <td style="text-align:center;">${_escHtml(it.DonViTinh || 'Cái')}</td>
                    <td style="text-align:center; font-weight:700;">${sl}</td>
                    <td style="text-align:right;">${_formatVND(giaNhap)}</td>
                    <td style="text-align:right; font-weight:700; color:#b91c1c;">${_formatVND(sl * giaNhap)}</td>
                </tr>`;
        }).join('');

        html = `<!DOCTYPE html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <title>Phiếu xuất hủy / Hao hụt kho - ${_escHtml(data.MaPhieu)}</title>
    <style>
        @page { size: A5 landscape; margin: 10mm; }
        * { box-sizing: border-box; }
        body { font-family: "Times New Roman", Times, serif; margin: 0; padding: 16px; background: #eef2f7; color: #111; font-size: 14px; line-height: 1.45; }
        .toolbar {
            max-width: 780px; margin: 0 auto 14px; background: #fff; padding: 10px 14px; border-radius: 10px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.08); display: flex; flex-wrap: wrap; gap: 8px;
            align-items: center; justify-content: space-between; font-family: system-ui, sans-serif; font-size: 13px;
        }
        .toolbar input { padding: 6px 9px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 13px; }
        .btn { border: none; border-radius: 7px; padding: 7px 14px; font-weight: 600; cursor: pointer; font-size: 13px; }
        .btn-print { background: #dc2626; color: #fff; }
        .btn-close { background: #e2e8f0; color: #334155; }
        .sheet { max-width: 780px; margin: 0 auto; background: #fff; padding: 22px 28px; border: 1px solid #cbd5e1; box-shadow: 0 4px 16px rgba(0,0,0,0.06); }
        .header { display: flex; justify-content: space-between; border-bottom: 2px solid #b91c1c; padding-bottom: 10px; margin-bottom: 14px; }
        .club-name { font-size: 16px; font-weight: 700; color: #b91c1c; text-transform: uppercase; }
        .club-sub { font-size: 12.5px; color: #334155; }
        .title-block { text-align: center; margin-bottom: 12px; }
        .title-block h1 { margin: 0; font-size: 20px; text-transform: uppercase; }
        .meta-box { margin-bottom: 10px; }
        table { width: 100%; border-collapse: collapse; margin: 10px 0 8px; }
        th, td { border: 1px solid #475569; padding: 7px 9px; }
        th { background: #fef2f2; text-align: left; }
        .words { font-style: italic; font-size: 13.5px; margin: 6px 0 14px; }
        .signatures { display: flex; justify-content: space-around; text-align: center; margin-top: 14px; }
        .sig-box { width: 44%; }
        .sig-title { font-weight: 700; text-transform: uppercase; font-size: 13.5px; }
        .sig-sub { font-style: italic; font-size: 12px; color: #475569; }
        .sig-space { height: 56px; }
        .sig-name { font-weight: 700; }
        @media print {
            body { background: #fff; padding: 0; }
            .toolbar { display: none !important; }
            .sheet { border: none; box-shadow: none; padding: 0; max-width: 100%; }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <label>Lý do hỏng / mất:
            <input type="text" value="${_escHtml(lyDo)}" oninput="document.getElementById('txtLyDo').textContent=this.value" style="width:340px;">
        </label>
        <div style="display:flex; gap:8px;">
            <button class="btn btn-print" onclick="window.print()">🖨️ In / Lưu PDF</button>
            <button class="btn btn-close" onclick="window.close()">Đóng</button>
        </div>
    </div>

    <div class="sheet">
        <div class="header">
            <div>
                <div class="club-name">CLB Bơi Kình Ngư Huế</div>
                <div class="club-sub">Bể bơi Khách sạn Park View — 02 Trần Cao Vân, TP. Huế</div>
                <div class="club-sub">Hotline / Zalo: 0911 345 369</div>
            </div>
            <div style="text-align:right; font-size:13px;">
                <div>Mã phiếu: <strong>#${_escHtml(data.MaPhieu)}</strong></div>
                <div>Loại: <strong>Xuất hủy / Hao hụt</strong></div>
            </div>
        </div>

        <div class="title-block">
            <h1>Phiếu Xuất Hủy / Hao Hụt Kho</h1>
            <div style="font-style:italic; font-size:13px;">Ngày kiểm kê: ${ngayStr}</div>
        </div>

        <div class="meta-box">
            <div><strong>Lý do hỏng / mất:</strong> <span id="txtLyDo">${_escHtml(lyDo)}</span></div>
        </div>

        <table>
            <thead>
                <tr>
                    <th style="width:42px; text-align:center;">STT</th>
                    <th>Tên dụng cụ</th>
                    <th style="width:65px; text-align:center;">ĐVT</th>
                    <th style="width:65px; text-align:center;">SL</th>
                    <th style="width:125px; text-align:right;">Giá nhập (Vốn)</th>
                    <th style="width:135px; text-align:right;">Giá trị tổn thất</th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
                <tr style="background:#fef2f2; font-weight:700;">
                    <td colspan="5" style="text-align:right;">TỔNG GIÁ TRỊ TỔN THẤT (THEO GIÁ NHẬP):</td>
                    <td style="text-align:right; color:#b91c1c; font-size:15px;">${_formatVND(tongTonThat)}</td>
                </tr>
            </tbody>
        </table>

        <div class="words"><strong>Bằng chữ:</strong> ${_escHtml(_docTienBangChu(tongTonThat))}</div>

        <div class="signatures">
            <div class="sig-box">
                <div class="sig-title">Người lập phiếu</div>
                <div class="sig-sub">(Ký, ghi rõ họ tên)</div>
                <div class="sig-space"></div>
                <div class="sig-name">${_escHtml(tenQL)}</div>
            </div>
            <div class="sig-box">
                <div class="sig-title">Chủ trung tâm ký duyệt</div>
                <div class="sig-sub">(Ký, ghi rõ họ tên)</div>
                <div class="sig-space"></div>
                <div class="sig-name">Hoàng Phi Hùng</div>
            </div>
        </div>
    </div>
</body>
</html>`;
    }

    const win = window.open('', '_blank', loai === 'BanLe' ? 'width=820,height=680' : 'width=880,height=660');
    if (!win) {
        alert('Trình duyệt đang chặn cửa sổ bật lên (Popup). Hãy cho phép Popup cho localhost:3000 để in phiếu.');
        return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
}

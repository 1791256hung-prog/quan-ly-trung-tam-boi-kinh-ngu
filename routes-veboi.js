// routes-veboi.js — Module API Vé bơi tự do, Tủ đồ 80 ô, Vòng tay QR, Hạng thành viên & Ví trả trước
module.exports = function registerVeBoiRoutes(app, poolPromise, sql) {

  // =========================================================================
  // HÀM TIỆN ÍCH NGHIỆP VỤ (HẠNG THÀNH VIÊN, LÀM TRÒN GIÁ, PHÂN CA, QUÁ GIỜ)
  // =========================================================================
  function tinhHangTuDiem(diem) {
    const d = Number(diem || 0);
    if (d >= 1000) return 'VIP';
    if (d >= 500) return 'Vang';
    if (d >= 200) return 'Bac';
    return 'Chuan';
  }

  function tenHangHienThi(hang) {
    const map = { Chuan: 'Thành viên Chuẩn', Bac: 'Hạng Bạc', Vang: 'Hạng Vàng', VIP: 'Kình Ngư VIP' };
    return map[hang] || 'Thành viên Chuẩn';
  }

  // Giảm giá theo hạng & làm tròn xuống bội số 1.000đ để dễ thối tiền mặt
  function tinhGiaSauUuDai(donGia, hang, loaiDichVu) {
    const gia = Number(donGia || 0);
    let giam = 0;
    if (hang === 'Bac' && (loaiDichVu === 'VeTuDo' || loaiDichVu === 'ThueDo')) giam = 0.05;
    else if (hang === 'Vang' && (loaiDichVu === 'VeTuDo' || loaiDichVu === 'ThueDo' || loaiDichVu === 'MuaDo')) giam = 0.10;
    else if (hang === 'VIP') giam = (loaiDichVu === 'KhoaNangCao') ? 0.05 : 0.15;
    if (giam <= 0) return gia;
    return Math.floor((gia * (1 - giam)) / 1000) * 1000;
  }

  function laHangBacTroLen(hang) {
    return ['Bac', 'Vang', 'VIP', 'KimCuong'].includes(String(hang || '').trim());
  }

  function makeReq(connOrTx) {
    return new sql.Request(connOrTx);
  }

  // Lấy tập MaHV được phép thao tác của 1 tài khoản Học viên (chính chủ + thành viên chung hộ gia đình ChuHoID)
  async function getAllowedMemberIdsForMaTK(connOrTx, maTK) {
    if (!maTK) return { ownIds: [], householdIds: [] };
    const ownRes = await makeReq(connOrTx)
      .input('maTK', sql.VarChar(20), maTK)
      .query(`SELECT MaHV, ChuHoID FROM dbo.HOC_VIEN WHERE MaTK = @maTK ORDER BY CASE WHEN ChuHoID IS NULL THEN 0 ELSE 1 END, MaHV`);
    const ownRows = ownRes.recordset || [];
    const ownIds = ownRows.map(r => String(r.MaHV).trim()).filter(Boolean);
    if (!ownIds.length) return { ownIds: [], householdIds: [] };

    const chuHoRoots = new Set(ownIds);
    for (const r of ownRows) {
      if (r.ChuHoID) chuHoRoots.add(String(r.ChuHoID).trim());
    }
    const rootArr = Array.from(chuHoRoots);
    const reqFam = makeReq(connOrTx);
    const pNames = rootArr.map((id, i) => {
      reqFam.input(`r${i}`, sql.VarChar(20), id);
      return `@r${i}`;
    });
    const famRes = await reqFam.query(`
      SELECT MaHV FROM dbo.HOC_VIEN
      WHERE MaHV IN (${pNames.join(', ')}) OR ChuHoID IN (${pNames.join(', ')})
    `);
    const householdIds = Array.from(new Set((famRes.recordset || []).map(r => String(r.MaHV).trim()).filter(Boolean)));
    return { ownIds, householdIds };
  }

  function fixSqlDate(d) {
    if (!d) return null;
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return d;
    return new Date(dt.getTime() + dt.getTimezoneOffset() * 60000);
  }

  function fixRowDates(row) {
    if (!row) return row;
    const copy = { ...row };
    ['GioVao', 'GioHanTra', 'GioRaThucTe', 'ThoiGian', 'NgayMua'].forEach(k => {
      if (copy[k]) copy[k] = fixSqlDate(copy[k]);
    });
    return copy;
  }
  let _auditColReady = false;
  async function ensureAuditColumns(pool) {
    if (_auditColReady) return;
    await pool.request().query(`
      IF COL_LENGTH('dbo.PHAT_SINH_PHIEN_BOI', 'TrangThai') IS NULL
        ALTER TABLE dbo.PHAT_SINH_PHIEN_BOI ADD TrangThai NVARCHAR(20) NOT NULL CONSTRAINT DF_PS_TT DEFAULT N'HopLe';
      IF COL_LENGTH('dbo.PHAT_SINH_PHIEN_BOI', 'ThoiGianHuy') IS NULL
        ALTER TABLE dbo.PHAT_SINH_PHIEN_BOI ADD ThoiGianHuy DATETIME NULL;
      IF COL_LENGTH('dbo.PHAT_SINH_PHIEN_BOI', 'NguoiHuy') IS NULL
        ALTER TABLE dbo.PHAT_SINH_PHIEN_BOI ADD NguoiHuy VARCHAR(20) NULL;
    `);
    _auditColReady = true;
  }

  function tinhPhiQuaGio(gioHanTra) {
    const now = Date.now();
    const han = new Date(gioHanTra).getTime();
    const phutTre = Math.floor((now - han) / 60000);
    if (phutTre <= 15) return { phutTre: Math.max(0, phutTre), phiQuaGio: 0 }; // Linh động 15p tắm tráng
    const block30 = Math.ceil((phutTre - 15) / 30);
    return { phutTre, phiQuaGio: block30 * 10000 };
  }

  function layKhungCaHienTai() {
    const h = new Date().getHours();
    if (h < 12) return { start: 0, end: 12, ten: 'Ca Sáng' };
    if (h < 17) return { start: 12, end: 17, ten: 'Ca Chiều' };
    return { start: 17, end: 24, ten: 'Ca Tối' };
  }

  async function resolveMaQL(connOrTx, maQL) {
    if (!maQL) return null;
    const r = await makeReq(connOrTx).input('maQL', sql.VarChar(20), String(maQL).trim())
      .query(`SELECT TOP 1 MaQL FROM dbo.QUAN_LY WHERE MaQL = @maQL`);
    return r.recordset.length ? r.recordset[0].MaQL : null;
  }

  // Cộng điểm tích lũy (10.000đ = 1 điểm) về Chủ hộ & tự động đồng bộ Hạng cho cả gia đình
  async function congDiemVaNangHang(connOrTx, maHV, soTienThucChi) {
    if (!maHV) return null;
    const diemCong = Math.floor(Number(soTienThucChi || 0) / 10000);
    if (diemCong <= 0) return null;

    const hvRes = await makeReq(connOrTx).input('maHV', sql.VarChar(20), maHV)
      .query(`SELECT MaHV, ChuHoID FROM dbo.HOC_VIEN WHERE MaHV = @maHV`);
    if (!hvRes.recordset.length) return null;

    const chuHoID = hvRes.recordset[0].ChuHoID || hvRes.recordset[0].MaHV;
    const chuHoRes = await makeReq(connOrTx).input('id', sql.VarChar(20), chuHoID)
      .query(`SELECT DiemTichLuy, HangThanhVien FROM dbo.HOC_VIEN WITH (UPDLOCK, ROWLOCK) WHERE MaHV = @id`);
    if (!chuHoRes.recordset.length) return null;

    const hangCu = chuHoRes.recordset[0].HangThanhVien;
    const diemMoi = Number(chuHoRes.recordset[0].DiemTichLuy || 0) + diemCong;
    const hangMoi = tinhHangTuDiem(diemMoi);

    await makeReq(connOrTx)
      .input('id', sql.VarChar(20), chuHoID)
      .input('diem', sql.Int, diemMoi)
      .input('hang', sql.NVarChar(20), hangMoi)
      .query(`
        UPDATE dbo.HOC_VIEN SET DiemTichLuy = @diem, HangThanhVien = @hang WHERE MaHV = @id;
        UPDATE dbo.HOC_VIEN SET HangThanhVien = @hang WHERE ChuHoID = @id;
      `);

    return {
      diemCong,
      diemMoi,
      hangCu,
      hangMoi,
      vuaThangHang: hangMoi !== hangCu
    };
  }

  // Tự động cấp lượt bơi miễn phí hằng tháng cho Hạng Vàng (2 lượt) & VIP (4 lượt)
  async function dongBoLuotTangThang(pool, chuHoID, hang) {
    const luotTheoHang = hang === 'VIP' ? 4 : (hang === 'Vang' ? 2 : 0);
    if (luotTheoHang === 0) return 0;
    const thangNay = new Date().toISOString().slice(0, 7); // YYYY-MM
    const r = await pool.request().input('id', sql.VarChar(20), chuHoID)
      .query(`SELECT LuotBoiTangConLai, ThangCongLuotTang FROM dbo.HOC_VIEN WHERE MaHV = @id`);
    if (!r.recordset.length) return 0;
    if (r.recordset[0].ThangCongLuotTang !== thangNay) {
      await pool.request()
        .input('id', sql.VarChar(20), chuHoID)
        .input('luot', sql.Int, luotTheoHang)
        .input('thang', sql.VarChar(7), thangNay)
        .query(`UPDATE dbo.HOC_VIEN SET LuotBoiTangConLai = @luot, ThangCongLuotTang = @thang WHERE MaHV = @id`);
      return luotTheoHang;
    }
    return Number(r.recordset[0].LuotBoiTangConLai || 0);
  }

  // Lấy chi tiết 1 phiên đang bơi (dùng chung cho Quét vòng tay / Quét SĐT đang bơi / Click ô tủ)
  async function layChiTietPhienDangBoi(pool, maPhien) {
    const phRes = await pool.request().input('id', sql.Int, maPhien).query(`
      SELECT pb.*, hv.HoTen AS HoTenHV, hv.SoDienThoai, hv.HangThanhVien, hv.ChuHoID,
             hv.DaKichHoatVi, hv.SoDuVi, hv.HanMucChiTieuNgay,
             ch.DaKichHoatVi AS ChuHoKichHoatVi, ch.SoDuVi AS ChuHoSoDuVi, ch.HoTen AS TenChuHo
      FROM dbo.PHIEN_BOI pb
      LEFT JOIN dbo.HOC_VIEN hv ON pb.MaHV = hv.MaHV
      LEFT JOIN dbo.HOC_VIEN ch ON ISNULL(hv.ChuHoID, hv.MaHV) = ch.MaHV
      WHERE pb.MaPhien = @id
    `);
    if (!phRes.recordset.length) return null;
    await ensureAuditColumns(pool);
    const ph = fixRowDates(phRes.recordset[0]);
    const psRes = await pool.request().input('id', sql.Int, maPhien)
      .query(`SELECT * FROM dbo.PHAT_SINH_PHIEN_BOI WHERE MaPhien = @id AND ISNULL(TrangThai, N'HopLe') <> N'DaHuy' ORDER BY ThoiGian ASC`);

    const { phutTre, phiQuaGio } = tinhPhiQuaGio(ph.GioHanTra);
    const phatSinhChuaTra = psRes.recordset
      .filter(x => !x.DaThanhToanBangVi)
      .reduce((s, x) => s + Number(x.ThanhTien || 0), 0);
    const phatSinhDaTraVi = psRes.recordset
      .filter(x => x.DaThanhToanBangVi)
      .reduce((s, x) => s + Number(x.ThanhTien || 0), 0);

    const tongCanThanhToan = phatSinhChuaTra + phiQuaGio;
    const tienCoc = Number(ph.TienCoc || 0);
    const chenhLech = tienCoc - tongCanThanhToan; // >0 hoàn khách, <0 thu thêm

    return {
      ...ph,
      TenKhach: ph.HoTenHV || ph.TenKhachVangLai || `Khách vãng lai #${ph.MaPhien}`,
      TenHang: ph.MaHV ? tenHangHienThi(ph.HangThanhVien) : 'Khách vãng lai',
      CoVi: Boolean(ph.ChuHoKichHoatVi),
      SoDuViHienTai: Number(ph.ChuHoSoDuVi || 0),
      PhatSinh: psRes.recordset.map(fixRowDates),
      PhatSinhChuaTra: phatSinhChuaTra,
      PhatSinhDaTraVi: phatSinhDaTraVi,
      PhutTre: phutTre,
      PhiQuaGioTamTinh: phiQuaGio,
      HoanLaiKhach: chenhLech > 0 ? chenhLech : 0,
      CanThuThem: chenhLech < 0 ? Math.abs(chenhLech) : 0
    };
  }

  // =========================================================================
  // 1. DANH MỤC 7 GÓI VÉ BƠI TỰ DO
  // =========================================================================
  app.get('/api/veboi/goi-ve', async (req, res) => {
    try {
      const pool = await poolPromise;
      const r = await pool.request().query(`SELECT * FROM dbo.GOI_VE_TU_DO WHERE TrangThai = N'DangBan' ORDER BY DonGia ASC`);
      res.json(r.recordset);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 2. SƠ ĐỒ 80 TỦ ĐỒ + 20 VÒNG TRƠN + KÉT CA HÔM NAY
  // =========================================================================
  app.get('/api/veboi/so-do-tu', async (req, res) => {
    try {
      const pool = await poolPromise;
      const tuRes = await pool.request().query(`
        SELECT td.MaTu, td.KhuVuc, td.TrangThai, td.GhiChuBaoTri,
               pb.MaPhien, pb.MaVongTayQR, pb.MaHV, pb.TenKhachVangLai,
               pb.GioVao, pb.GioHanTra, pb.TienCoc,
               hv.HoTen AS HoTenHV, hv.HangThanhVien
        FROM dbo.TU_DO td
        LEFT JOIN dbo.PHIEN_BOI pb ON td.MaTu = pb.MaTu AND pb.TrangThai = N'DangBoi'
        LEFT JOIN dbo.HOC_VIEN hv ON pb.MaHV = hv.MaHV
        ORDER BY td.KhuVuc ASC, td.MaTu ASC
      `);

      // Các phiên dùng vòng trơn (không thuê tủ)
      const vtRes = await pool.request().query(`
        SELECT pb.MaPhien, pb.MaVongTayQR, pb.MaHV, pb.TenKhachVangLai,
               pb.GioVao, pb.GioHanTra, pb.TienCoc,
               hv.HoTen AS HoTenHV, hv.HangThanhVien
        FROM dbo.PHIEN_BOI pb
        LEFT JOIN dbo.HOC_VIEN hv ON pb.MaHV = hv.MaHV
        WHERE pb.TrangThai = N'DangBoi' AND pb.MaTu IS NULL
      `);

      // Thống kê két ca hôm nay (tách bạch Doanh thu thực & Quỹ cọc tạm giữ)
      const ketRes = await pool.request().query(`
        SELECT
          ISNULL((SELECT SUM(TienCoc) FROM dbo.PHIEN_BOI WHERE TrangThai = N'DangBoi'), 0) AS QuyCocDangGiu,
          ISNULL((SELECT COUNT(*) FROM dbo.PHIEN_BOI WHERE TrangThai = N'DangBoi'), 0) AS SoNguoiDangBoi,
          ISNULL((SELECT SUM(TienVe + PhiThueTu) FROM dbo.PHIEN_BOI WHERE CAST(GioVao AS DATE) = CAST(GETDATE() AS DATE) AND PhuongThucTTVao = N'TienMat'), 0) AS ThuVaoTienMat,
          ISNULL((SELECT SUM(TienVe + PhiThueTu) FROM dbo.PHIEN_BOI WHERE CAST(GioVao AS DATE) = CAST(GETDATE() AS DATE) AND PhuongThucTTVao = N'ChuyenKhoan'), 0) AS ThuVaoCK,
          ISNULL((SELECT SUM(TienVe + PhiThueTu) FROM dbo.PHIEN_BOI WHERE CAST(GioVao AS DATE) = CAST(GETDATE() AS DATE) AND PhuongThucTTVao = N'ViTraTruoc'), 0) AS ThuVaoVi,
          ISNULL((SELECT SUM(PhiQuaGio + PhiDenBu) FROM dbo.PHIEN_BOI WHERE CAST(GioRaThucTe AS DATE) = CAST(GETDATE() AS DATE)), 0) AS ThuPhatQuaGioDenBu,
          ISNULL((SELECT SUM(ps.ThanhTien) FROM dbo.PHAT_SINH_PHIEN_BOI ps JOIN dbo.PHIEN_BOI pb ON ps.MaPhien = pb.MaPhien
                  WHERE CAST(ps.ThoiGian AS DATE) = CAST(GETDATE() AS DATE) AND (ps.DaThanhToanBangVi = 1 OR pb.TrangThai IN (N'HoanTat', N'MatKhoa'))), 0) AS DoanhThuBanCheo,
          ISNULL((SELECT SUM(TienThucThu) FROM dbo.THE_BOI_KHACH_HANG WHERE CAST(NgayMua AS DATE) = CAST(GETDATE() AS DATE) AND PhuongThucTT = N'TienMat'), 0) AS BanTheTienMat,
          ISNULL((SELECT SUM(TienThucThu) FROM dbo.THE_BOI_KHACH_HANG WHERE CAST(NgayMua AS DATE) = CAST(GETDATE() AS DATE) AND PhuongThucTT = N'ChuyenKhoan'), 0) AS BanTheCK,
          ISNULL((SELECT SUM(SoTien) FROM dbo.LICH_SU_GIAO_DICH_VI WHERE CAST(ThoiGian AS DATE) = CAST(GETDATE() AS DATE) AND LoaiGD = N'NapTien' AND PhuongThuc = N'TienMat'), 0) AS NapViTienMat,
          ISNULL((SELECT SUM(SoTien) FROM dbo.LICH_SU_GIAO_DICH_VI WHERE CAST(ThoiGian AS DATE) = CAST(GETDATE() AS DATE) AND LoaiGD = N'NapTien' AND PhuongThuc = N'ChuyenKhoan'), 0) AS NapViCK
      `);

      const now = Date.now();
      const dsTu = tuRes.recordset.map(raw => {
        const t = fixRowDates(raw);
        let canhBao = null;
        if (t.TrangThai === 'DangSuDung' && t.GioHanTra) {
          const conLaiPhut = Math.floor((new Date(t.GioHanTra).getTime() - now) / 60000);
          if (conLaiPhut < 0) canhBao = 'QuaGio';
          else if (conLaiPhut <= 15) canhBao = 'SapHetGio';
        }
        return {
          ...t,
          TenKhach: t.HoTenHV || t.TenKhachVangLai || (t.MaPhien ? `Khách lẻ #${t.MaPhien}` : null),
          CanhBao: canhBao
        };
      });

      res.json({
        tuDo: dsTu,
        vongTronDangDung: vtRes.recordset.map(fixRowDates),
        ketCa: ketRes.recordset[0]
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 3. TRA CỨU THÔNG MINH (QUÉT VÒNG TAY QR HOẶC SĐT/QR HỘI VIÊN)
  // =========================================================================
  app.get('/api/veboi/tra-cuu', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q) return res.status(400).json({ error: 'Vui lòng nhập SĐT, mã HV hoặc quét mã vòng tay QR.' });
      const pool = await poolPromise;

      // 3a. Kiểm tra trước xem mã quét có phải là Vòng tay QR / Mã tủ đang có phiên mở không
      const phByVong = await pool.request().input('q', sql.VarChar(20), q.toUpperCase()).query(`
        SELECT TOP 1 MaPhien FROM dbo.PHIEN_BOI
        WHERE TrangThai = N'DangBoi' AND (UPPER(MaVongTayQR) = @q OR UPPER(MaTu) = @q)
      `);
      if (phByVong.recordset.length) {
        const phien = await layChiTietPhienDangBoi(pool, phByVong.recordset[0].MaPhien);
        return res.json({ mode: 'CHECKOUT', phien });
      }

      // 3b. Tìm Hội viên theo SĐT, MaHV hoặc TenDangNhap
      const hvRes = await pool.request().input('q', sql.NVarChar(100), q).query(`
        SELECT TOP 1 * FROM dbo.HOC_VIEN
        WHERE SoDienThoai = @q OR MaHV = @q OR TenDangNhap = @q
      `);
      if (!hvRes.recordset.length) {
        return res.status(404).json({ error: 'Không tìm thấy hội viên hoặc phiên bơi đang mở khớp với mã này.', notFound: true });
      }
      const hv = hvRes.recordset[0];

      // 3c. Nếu hội viên NÀY đang trong 1 phiên bơi chưa trả vòng -> bật thẳng CHECKOUT (chặn trừ lượt lần 2!)
      const phByHV = await pool.request().input('maHV', sql.VarChar(20), hv.MaHV).query(`
        SELECT TOP 1 MaPhien FROM dbo.PHIEN_BOI
        WHERE MaHV = @maHV AND TrangThai = N'DangBoi'
      `);
      if (phByHV.recordset.length) {
        const phien = await layChiTietPhienDangBoi(pool, phByHV.recordset[0].MaPhien);
        return res.json({
          mode: 'CHECKOUT',
          canhBaoDangBoi: `Khách ${hv.HoTen} đang trong phiên bơi (Vòng ${phien.MaVongTayQR}) — mở màn hình quản lý phiên & trả vòng!`,
          phien
        });
      }

      // 3d. Lấy thông tin Chủ hộ (nếu là Tài khoản Gia đình), Thẻ đang hoạt động, Ví, Công nợ
      const chuHoID = hv.ChuHoID || hv.MaHV;
      const chuHoRes = await pool.request().input('id', sql.VarChar(20), chuHoID)
        .query(`SELECT * FROM dbo.HOC_VIEN WHERE MaHV = @id`);
      const chuHo = chuHoRes.recordset[0];

      // Đồng bộ lượt bơi tặng hàng tháng (Vàng / VIP)
      const luotTang = await dongBoLuotTangThang(pool, chuHoID, chuHo.HangThanhVien);

      // Cập nhật trạng thái thẻ hết hạn tự động trước khi trả về
      await pool.request().query(`
        UPDATE dbo.THE_BOI_KHACH_HANG
        SET TrangThai = N'HetHan'
        WHERE TrangThai = N'DangHoatDong' AND NgayHetHan < CAST(GETDATE() AS DATE)
      `);

      // Lấy các thẻ cá nhân của hv + Thẻ Gia đình của chủ hộ
      const theRes = await pool.request()
        .input('maHV', sql.VarChar(20), hv.MaHV)
        .input('chuHoID', sql.VarChar(20), chuHoID)
        .query(`
          SELECT tb.*, gv.TenGoi, gv.NhomVe, gv.LaTheGiaDinh
          FROM dbo.THE_BOI_KHACH_HANG tb
          JOIN dbo.GOI_VE_TU_DO gv ON tb.MaGoi = gv.MaGoi
          WHERE tb.TrangThai = N'DangHoatDong'
            AND (tb.MaHV = @maHV OR (tb.MaHV = @chuHoID AND gv.LaTheGiaDinh = 1))
            AND (tb.SoLuotConLai IS NULL OR tb.SoLuotConLai > 0)
          ORDER BY CASE gv.NhomVe WHEN N'DinhKy' THEN 1 WHEN N'GiaDinh' THEN 2 ELSE 3 END, tb.NgayHetHan ASC
        `);

      // Lấy danh sách thành viên trong gia đình (nếu có)
      const gdRes = await pool.request().input('chuHoID', sql.VarChar(20), chuHoID)
        .query(`SELECT MaHV, HoTen, NamSinh, SoDienThoai, HanMucChiTieuNgay, ChuHoID FROM dbo.HOC_VIEN WHERE MaHV = @chuHoID OR ChuHoID = @chuHoID`);

      // Kiểm tra xem hôm nay có phải học viên đang theo học khóa bơi không
      const khRes = await pool.request().input('maHV', sql.VarChar(20), hv.MaHV)
        .query(`SELECT COUNT(*) AS DangHoc FROM dbo.PHIEU_DANG_KY WHERE MaHV = @maHV AND TrangThaiDuyet = N'DaDuyet' AND TrangThaiKhoaHoc IN (N'DangHoc', N'HocBoSung')`);

      const hang = chuHo.HangThanhVien || 'Chuan';
      const mienPhiTu = laHangBacTroLen(hang);
      const mienCoc = laHangBacTroLen(hang) || (Boolean(chuHo.DaKichHoatVi) && Number(chuHo.SoDuVi || 0) >= 50000);

      res.json({
        mode: 'CHECKIN',
        hocVien: {
          ...hv,
          HangThanhVien: hang,
          TenHang: tenHangHienThi(hang),
          DiemTichLuy: Number(chuHo.DiemTichLuy || 0),
          ChuHoID: chuHoID,
          LaChuHo: hv.MaHV === chuHoID,
          TenChuHo: chuHo.HoTen,
          DaKichHoatVi: Boolean(chuHo.DaKichHoatVi),
          SoDuVi: Number(chuHo.SoDuVi || 0),
          LuotBoiTangConLai: luotTang,
          CongNo: Number(hv.CongNo || 0) + (hv.MaHV !== chuHoID ? Number(chuHo.CongNo || 0) : 0),
          DangHocKhoaBoi: khRes.recordset[0].DangHoc > 0,
          MienPhiTu: mienPhiTu,
          MienCoc: mienCoc
        },
        theHoatDong: theRes.recordset,
        thanhVienGiaDinh: gdRes.recordset
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 4. TẠO NHANH THÀNH VIÊN KIỂU WINMART (15 GIÂY TẠI QUẦY)
  // =========================================================================
  app.post('/api/veboi/tao-nhanh-thanh-vien', async (req, res) => {
    const { hoTen, soDienThoai, namSinh, chuHoID, hanMucChiTieuNgay } = req.body;
    if (!hoTen || !soDienThoai) {
      return res.status(400).json({ error: 'Vui lòng nhập đầy đủ Họ tên và Số điện thoại.' });
    }
    const cleanHoTen = String(hoTen).trim();
    const sdt = String(soDienThoai).trim();
    if (cleanHoTen.length < 2) {
      return res.status(400).json({ error: 'Họ tên phải có ít nhất 2 ký tự.' });
    }
    if (!/^0\d{8,10}$/.test(sdt)) {
      return res.status(400).json({ error: 'Số điện thoại không hợp lệ (bắt đầu bằng 0 và gồm 9–11 chữ số).' });
    }

    const currentYear = new Date().getFullYear();
    let validNamSinh = 2000;
    if (namSinh !== undefined && namSinh !== null && String(namSinh).trim() !== '') {
      const ns = Number(namSinh);
      if (!Number.isInteger(ns) || ns < 1940 || ns > currentYear) {
        return res.status(400).json({ error: `Năm sinh không hợp lệ (từ 1940 đến ${currentYear}).` });
      }
      validNamSinh = ns;
    }

    let validHanMuc = null;
    if (hanMucChiTieuNgay !== undefined && hanMucChiTieuNgay !== null && String(hanMucChiTieuNgay).trim() !== '') {
      const hm = Number(hanMucChiTieuNgay);
      if (!Number.isFinite(hm) || hm < 0) {
        return res.status(400).json({ error: 'Hạn mức chi tiêu/ngày không hợp lệ.' });
      }
      validHanMuc = hm;
    }

    const pool = await poolPromise;
    const tx = new sql.Transaction(pool);
    let txStarted = false;
    try {
      await tx.begin();
      txStarted = true;

      const existHV = await makeReq(tx).input('sdt', sql.VarChar(50), sdt)
        .query(`SELECT TOP 1 MaHV FROM dbo.HOC_VIEN WITH (UPDLOCK, HOLDLOCK) WHERE SoDienThoai = @sdt OR TenDangNhap = @sdt`);
      if (existHV.recordset.length) {
        await tx.rollback();
        txStarted = false;
        return res.status(400).json({ error: `Số điện thoại ${sdt} đã có tài khoản thành viên (${existHV.recordset[0].MaHV}).` });
      }

      const existTK = await makeReq(tx).input('sdt', sql.VarChar(50), sdt)
        .query(`SELECT TOP 1 MaTK FROM dbo.TAI_KHOAN WITH (UPDLOCK, HOLDLOCK) WHERE TenDangNhap = @sdt`);
      if (existTK.recordset.length) {
        await tx.rollback();
        txStarted = false;
        return res.status(400).json({ error: `Tên đăng nhập/SĐT ${sdt} đã tồn tại trong hệ thống tài khoản.` });
      }

      let hangKhoiTao = 'Chuan';
      let validChuHo = null;
      if (chuHoID) {
        const ch = await makeReq(tx).input('id', sql.VarChar(20), String(chuHoID).trim())
          .query(`SELECT MaHV, ChuHoID, HangThanhVien FROM dbo.HOC_VIEN WHERE MaHV = @id`);
        if (ch.recordset.length) {
          validChuHo = ch.recordset[0].ChuHoID || ch.recordset[0].MaHV;
          hangKhoiTao = ch.recordset[0].HangThanhVien || 'Chuan';
        }
      }

      const suffix = String(Date.now()).slice(-7) + Math.floor(Math.random() * 10);
      const maTK = 'TK' + suffix;
      const maHV = 'HV' + suffix;

      await makeReq(tx)
        .input('maTK', sql.VarChar(20), maTK)
        .input('u', sql.VarChar(50), sdt)
        .query(`INSERT INTO dbo.TAI_KHOAN (MaTK, TenDangNhap, MatKhau, VaiTro, TrangThai) VALUES (@maTK, @u, '123456', N'HocVien', N'HoatDong')`);

      await makeReq(tx)
        .input('maHV', sql.VarChar(20), maHV)
        .input('maTK', sql.VarChar(20), maTK)
        .input('hoTen', sql.NVarChar(100), cleanHoTen)
        .input('namSinh', sql.Int, validNamSinh)
        .input('sdt', sql.VarChar(15), sdt)
        .input('chuHo', sql.VarChar(20), validChuHo)
        .input('hang', sql.NVarChar(20), hangKhoiTao)
        .input('hanMuc', sql.Decimal(18, 0), validHanMuc)
        .query(`
          INSERT INTO dbo.HOC_VIEN (MaHV, MaTK, HoTen, NamSinh, SoDienThoai, TenDangNhap, ChuHoID, HangThanhVien, HanMucChiTieuNgay)
          VALUES (@maHV, @maTK, @hoTen, @namSinh, @sdt, @sdt, @chuHo, @hang, @hanMuc)
        `);

      await tx.commit();
      txStarted = false;

      res.json({
        message: `Tạo thành viên thành công! Đăng nhập web bằng SĐT ${sdt} (MK mặc định: 123456).`,
        maHV,
        soDienThoai: sdt,
        hoTen: cleanHoTen
      });
    } catch (err) {
      if (txStarted) {
        try { await tx.rollback(); } catch {}
      }
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 5. BÁN THẺ BƠI (COMBO LƯỢT / ĐỊNH KỲ / GIA ĐÌNH) + TÍCH ĐIỂM NÂNG HẠNG
  // =========================================================================
  app.post('/api/veboi/ban-the', async (req, res) => {
    try {
      const { maHV, maGoi, phuongThucTT = 'TienMat', maQL } = req.body;
      if (!maHV || !maGoi) return res.status(400).json({ error: 'Thiếu mã hội viên hoặc gói vé.' });
      const pool = await poolPromise;

      const hvRes = await pool.request().input('maHV', sql.VarChar(20), maHV)
        .query(`SELECT * FROM dbo.HOC_VIEN WHERE MaHV = @maHV`);
      if (!hvRes.recordset.length) return res.status(404).json({ error: 'Không tìm thấy hội viên.' });
      const hv = hvRes.recordset[0];
      const chuHoID = hv.ChuHoID || hv.MaHV;

      const chRes = await pool.request().input('id', sql.VarChar(20), chuHoID)
        .query(`SELECT * FROM dbo.HOC_VIEN WHERE MaHV = @id`);
      const chuHo = chRes.recordset[0];

      const goiRes = await pool.request().input('maGoi', sql.VarChar(20), maGoi)
        .query(`SELECT * FROM dbo.GOI_VE_TU_DO WHERE MaGoi = @maGoi`);
      if (!goiRes.recordset.length) return res.status(404).json({ error: 'Không tìm thấy gói vé.' });
      const goi = goiRes.recordset[0];

      const tienThucThu = tinhGiaSauUuDai(goi.DonGia, chuHo.HangThanhVien, 'VeTuDo');
      const validMaQL = await resolveMaQL(pool, maQL);

      if (phuongThucTT === 'ViTraTruoc') {
        if (!chuHo.DaKichHoatVi || Number(chuHo.SoDuVi || 0) < tienThucThu) {
          return res.status(400).json({ error: 'Ví trả trước chưa kích hoạt hoặc không đủ số dư để mua thẻ.' });
        }
        const soDuMoi = Number(chuHo.SoDuVi) - tienThucThu;
        await pool.request().input('id', sql.VarChar(20), chuHoID).input('sd', sql.Decimal(18, 0), soDuMoi)
          .query(`UPDATE dbo.HOC_VIEN SET SoDuVi = @sd WHERE MaHV = @id`);
        await pool.request()
          .input('id', sql.VarChar(20), chuHoID).input('nguoiTieu', sql.VarChar(20), maHV)
          .input('soTien', sql.Decimal(18, 0), tienThucThu).input('sd', sql.Decimal(18, 0), soDuMoi)
          .input('moTa', sql.NVarChar(255), `Mua thẻ ${goi.TenGoi}`)
          .input('maQL', sql.VarChar(20), validMaQL)
          .query(`INSERT INTO dbo.LICH_SU_GIAO_DICH_VI (MaHV, MaHVNguoiTieu, LoaiGD, SoTien, SoDuSauGD, MoTa, MaQL)
                  VALUES (@id, @nguoiTieu, N'ChiTieu', @soTien, @sd, @moTa, @maQL)`);
      }

      const maThe = 'TB' + String(Date.now()).slice(-10);
      const chuTheID = goi.LaTheGiaDinh ? chuHoID : maHV;

      await pool.request()
        .input('maThe', sql.VarChar(20), maThe)
        .input('maHV', sql.VarChar(20), chuTheID)
        .input('maGoi', sql.VarChar(20), maGoi)
        .input('ngayHan', sql.Int, goi.ThoiHanNgay)
        .input('soLuot', sql.Int, goi.SoLuot)
        .input('tien', sql.Decimal(18, 0), tienThucThu)
        .input('pt', sql.NVarChar(20), phuongThucTT)
        .input('maQL', sql.VarChar(20), validMaQL)
        .query(`
          INSERT INTO dbo.THE_BOI_KHACH_HANG (MaThe, MaHV, MaGoi, NgayHetHan, SoLuotBanDau, SoLuotConLai, TienThucThu, PhuongThucTT, TrangThai, MaQL)
          VALUES (@maThe, @maHV, @maGoi, DATEADD(DAY, @ngayHan, CAST(GETDATE() AS DATE)), @soLuot, @soLuot, @tien, @pt, N'DangHoatDong', @maQL)
        `);

      const kqDiem = await congDiemVaNangHang(pool, maHV, tienThucThu);

      res.json({
        message: `Đã bán ${goi.TenGoi} thành công (${tienThucThu.toLocaleString('vi-VN')}đ).`,
        maThe,
        tienThucThu,
        tichDiem: kqDiem
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 6. KÍCH HOẠT & NẠP VÍ TRẢ TRƯỚC + CÀI ĐẶT HẠN MỨC CHO CON
  // =========================================================================
  app.post('/api/veboi/vi/nap-tien', async (req, res) => {
    try {
      const { maHV, soTien, phuongThuc = 'TienMat', maQL } = req.body;
      const tien = Number(soTien || 0);
      if (!maHV || tien < 50000) {
        return res.status(400).json({ error: 'Vui lòng chọn hội viên và nhập số tiền nạp tối thiểu 50.000đ.' });
      }
      const pool = await poolPromise;
      const hvRes = await pool.request().input('maHV', sql.VarChar(20), maHV)
        .query(`SELECT MaHV, ChuHoID FROM dbo.HOC_VIEN WHERE MaHV = @maHV`);
      if (!hvRes.recordset.length) return res.status(404).json({ error: 'Không tìm thấy hội viên.' });

      // Ví luôn thuộc về Chủ hộ (nếu là Gia đình)
      const chuHoID = hvRes.recordset[0].ChuHoID || hvRes.recordset[0].MaHV;
      const chRes = await pool.request().input('id', sql.VarChar(20), chuHoID)
        .query(`SELECT HoTen, SoDuVi FROM dbo.HOC_VIEN WHERE MaHV = @id`);
      const soDuMoi = Number(chRes.recordset[0].SoDuVi || 0) + tien;
      const validMaQL = await resolveMaQL(pool, maQL);

      await pool.request()
        .input('id', sql.VarChar(20), chuHoID)
        .input('sd', sql.Decimal(18, 0), soDuMoi)
        .query(`UPDATE dbo.HOC_VIEN SET DaKichHoatVi = 1, SoDuVi = @sd WHERE MaHV = @id`);

      await pool.request()
        .input('id', sql.VarChar(20), chuHoID)
        .input('soTien', sql.Decimal(18, 0), tien)
        .input('sd', sql.Decimal(18, 0), soDuMoi)
        .input('pt', sql.NVarChar(20), phuongThuc)
        .input('moTa', sql.NVarChar(255), `Nạp Ví trả trước tại quầy (${phuongThuc === 'ChuyenKhoan' ? 'Chuyển khoản' : 'Tiền mặt'})`)
        .input('maQL', sql.VarChar(20), validMaQL)
        .query(`
          INSERT INTO dbo.LICH_SU_GIAO_DICH_VI (MaHV, LoaiGD, SoTien, SoDuSauGD, PhuongThuc, MoTa, MaQL)
          VALUES (@id, N'NapTien', @soTien, @sd, @pt, @moTa, @maQL)
        `);

      const kqDiem = await congDiemVaNangHang(pool, chuHoID, tien);
      const bonusMsg = kqDiem ? ` (+${kqDiem.diemCong} điểm tích lũy)` : '';

      res.json({
        message: `Đã kích hoạt & nạp ${tien.toLocaleString('vi-VN')}đ vào ví của ${chRes.recordset[0].HoTen}. Số dư mới: ${soDuMoi.toLocaleString('vi-VN')}đ.${bonusMsg}`,
        soDuMoi,
        diemThuong: kqDiem
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/veboi/vi/han-muc', async (req, res) => {
    try {
      const maHV = String(req.body?.maHV || '').trim();
      const rawHm = req.body?.hanMucChiTieuNgay;
      if (!maHV) return res.status(400).json({ error: 'Thiếu mã thành viên.' });

      let hm = null;
      if (rawHm !== undefined && rawHm !== null && String(rawHm).trim() !== '') {
        const parsed = Number(rawHm);
        if (!Number.isFinite(parsed) || parsed < 0) {
          return res.status(400).json({ error: 'Hạn mức chi tiêu/ngày không hợp lệ.' });
        }
        hm = parsed;
      }

      const pool = await poolPromise;

      // Chống IDOR: Học viên chỉ được sửa hạn mức cho chính mình hoặc thành viên trong hộ gia đình thuộc req.user.maTK
      if (req.user?.roleLane === 'hocvien') {
        const { householdIds } = await getAllowedMemberIdsForMaTK(pool, req.user.maTK);
        if (!householdIds.includes(maHV)) {
          return res.status(403).json({ error: 'Bạn chỉ được cài đặt hạn mức cho thành viên thuộc tài khoản / hộ gia đình của mình.' });
        }
      }

      const upd = await pool.request()
        .input('maHV', sql.VarChar(20), maHV)
        .input('hm', sql.Decimal(18, 0), hm)
        .query(`UPDATE dbo.HOC_VIEN SET HanMucChiTieuNgay = @hm WHERE MaHV = @maHV`);
      if (!upd.rowsAffected?.[0]) {
        return res.status(404).json({ error: 'Không tìm thấy thành viên cần cập nhật hạn mức.' });
      }
      res.json({ message: 'Đã cập nhật hạn mức chi tiêu/ngày thành công!' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 7. CHECK-IN VÀO BỂ (TRANSACTION + UPDLOCK + DUYỆT TRỪ LƯỢT / VÉ + NHIỀU TỦ)
  // =========================================================================
  app.post('/api/veboi/checkin', async (req, res) => {
    const pool = await poolPromise;
    const tx = new sql.Transaction(pool);
    let txStarted = false;
    const abort = async (status, msg) => {
      if (txStarted) {
        try { await tx.rollback(); } catch {}
        txStarted = false;
      }
      return res.status(status).json({ error: msg });
    };

    try {
      let {
        maHV = null,
        tenKhachVangLai = null,
        maTu = null,
        dsTu = null,
        maVongTayQR,
        cheDoVao = 'VE_LE',
        maThe = null,
        maGoiVeLe = 'VE_NGUOILON',
        soLuongNL = null,
        soLuongTE = null,
        soLuotTruThe = 1,
        phuongThucTT = 'TienMat',
        maQL = null
      } = req.body;

      const dsTuClean = Array.from(new Set(
        (Array.isArray(dsTu) ? dsTu : (maTu ? [maTu] : []))
          .map(x => String(x || '').trim().toUpperCase())
          .filter(Boolean)
      ));
      const soTu = dsTuClean.length;
      maTu = dsTuClean[0] || null;
      let vong = soTu ? dsTuClean.join(', ') : String(maVongTayQR || ('KHONG-TU-' + String(Date.now()).slice(-6))).trim().toUpperCase();

      await tx.begin();
      txStarted = true;

      // 1. Khóa UPDLOCK toàn bộ tủ cần mở để chống race-condition / double-booking
      for (const tuCode of dsTuClean) {
        if (tuCode.length > 10) {
          return abort(400, `Mã tủ ${tuCode} không hợp lệ.`);
        }
        const tuCheck = await makeReq(tx).input('t', sql.VarChar(10), tuCode)
          .query(`SELECT TrangThai FROM dbo.TU_DO WITH (UPDLOCK, HOLDLOCK) WHERE MaTu = @t`);
        if (!tuCheck.recordset.length || tuCheck.recordset[0].TrangThai !== 'Trong') {
          return abort(400, `Tủ ${tuCode} không ở trạng thái Trống.`);
        }
        const vongBusy = await makeReq(tx).input('v', sql.VarChar(20), tuCode)
          .query(`SELECT TOP 1 MaPhien FROM dbo.PHIEN_BOI WITH (UPDLOCK, HOLDLOCK) WHERE MaVongTayQR = @v AND TrangThai = N'DangBoi'`);
        if (vongBusy.recordset.length) {
          return abort(400, `Vòng tay ${tuCode} hiện đang có khách sử dụng.`);
        }
      }

      let hang = 'VangLai';
      let chuHo = null;
      let hv = null;
      if (maHV) {
        const hvRes = await makeReq(tx).input('id', sql.VarChar(20), maHV)
          .query(`SELECT * FROM dbo.HOC_VIEN WITH (UPDLOCK, ROWLOCK) WHERE MaHV = @id`);
        if (!hvRes.recordset.length) return abort(404, 'Không tìm thấy hội viên.');
        hv = hvRes.recordset[0];

        // Chặn check-in trùng 2 phiên độc lập (kiểm tra trước vòng lặp để không chặn nhầm tủ kèm cùng 1 lần check-in)
        const dangBoi = await makeReq(tx).input('id', sql.VarChar(20), maHV)
          .query(`SELECT TOP 1 MaVongTayQR FROM dbo.PHIEN_BOI WITH (UPDLOCK, HOLDLOCK) WHERE MaHV = @id AND TrangThai = N'DangBoi'`);
        if (dangBoi.recordset.length) {
          return abort(400, `${hv.HoTen} đang trong bể (vòng ${dangBoi.recordset[0].MaVongTayQR}), không thể Check-in trùng!`);
        }

        const chuHoID = hv.ChuHoID || hv.MaHV;
        const chRes = await makeReq(tx).input('id', sql.VarChar(20), chuHoID)
          .query(`SELECT * FROM dbo.HOC_VIEN WITH (UPDLOCK, ROWLOCK) WHERE MaHV = @id`);
        chuHo = chRes.recordset[0];
        hang = chuHo.HangThanhVien || 'Chuan';
      }

      // 2. Tính tiền vé & trừ lượt thẻ (có UPDLOCK)
      let tienVe = 0;
      let maTheSuDung = null;
      let maGoiLeSuDung = null;
      let dungLuotTang = 0;
      let canhBaoThe = null;

      let slNL = soLuongNL !== null && soLuongNL !== undefined ? Math.max(0, parseInt(soLuongNL, 10) || 0) : null;
      let slTE = soLuongTE !== null && soLuongTE !== undefined ? Math.max(0, parseInt(soLuongTE, 10) || 0) : null;
      if (slNL === null && slTE === null) {
        if (cheDoVao === 'VE_LE') {
          slNL = maGoiVeLe === 'VE_TREEM' ? 0 : 1;
          slTE = maGoiVeLe === 'VE_TREEM' ? 1 : 0;
        } else {
          slNL = 0; slTE = 0;
        }
      } else {
        slNL = slNL || 0; slTE = slTE || 0;
      }
      const luotTru = Math.max(1, parseInt(soLuotTruThe, 10) || 1);

      if (cheDoVao === 'THE_BOI') {
        if (!maThe) return abort(400, 'Vui lòng chọn thẻ bơi cần duyệt.');
        const tRes = await makeReq(tx).input('mt', sql.VarChar(20), maThe).query(`
          SELECT tb.*, gv.NhomVe, gv.TenGoi
          FROM dbo.THE_BOI_KHACH_HANG tb WITH (UPDLOCK, ROWLOCK)
          JOIN dbo.GOI_VE_TU_DO gv ON tb.MaGoi = gv.MaGoi
          WHERE tb.MaThe = @mt AND tb.TrangThai = N'DangHoatDong'
        `);
        if (!tRes.recordset.length) return abort(400, 'Thẻ bơi không tồn tại hoặc đã hết hạn/hết lượt.');
        const the = tRes.recordset[0];

        if (the.NhomVe === 'DinhKy') {
          const ca = layKhungCaHienTai();
          const trungCa = await makeReq(tx)
            .input('mt', sql.VarChar(20), maThe)
            .input('h1', sql.Int, ca.start).input('h2', sql.Int, ca.end)
            .query(`
              SELECT COUNT(*) AS Cnt FROM dbo.PHIEN_BOI WITH (UPDLOCK, HOLDLOCK)
              WHERE MaThe = @mt AND CAST(GioVao AS DATE) = CAST(GETDATE() AS DATE)
                AND DATEPART(HOUR, GioVao) >= @h1 AND DATEPART(HOUR, GioVao) < @h2
            `);
          if (trungCa.recordset[0].Cnt > 0) {
            return abort(400, `Thẻ định kỳ này đã quét vào trong ${ca.ten} hôm nay — chặn quét trùng cùng ca!`);
          }
        } else {
          const conLai = Number(the.SoLuotConLai || 0) - luotTru;
          if (conLai < 0) return abort(400, `Thẻ chỉ còn ${Number(the.SoLuotConLai || 0)} lượt, không đủ trừ ${luotTru} lượt.`);
          await makeReq(tx).input('mt', sql.VarChar(20), maThe).input('cl', sql.Int, conLai)
            .query(`UPDATE dbo.THE_BOI_KHACH_HANG SET SoLuotConLai = @cl, TrangThai = CASE WHEN @cl <= 0 THEN N'HetLuot' ELSE N'DangHoatDong' END WHERE MaThe = @mt`);
          if (conLai <= 2) canhBaoThe = `Lưu ý: ${the.TenGoi} chỉ còn ${conLai} lượt!`;
        }
        maTheSuDung = maThe;
      } else if (cheDoVao === 'LUOT_TANG') {
        if (!chuHo || Number(chuHo.LuotBoiTangConLai || 0) <= 0) {
          return abort(400, 'Tài khoản không còn lượt bơi tặng trong tháng.');
        }
        await makeReq(tx).input('id', sql.VarChar(20), chuHo.MaHV)
          .query(`UPDATE dbo.HOC_VIEN SET LuotBoiTangConLai = LuotBoiTangConLai - 1 WHERE MaHV = @id`);
        dungLuotTang = 1;
      } else if (cheDoVao === 'HOC_VIEN_LOP') {
        tienVe = 0;
      } else {
        if (slNL + slTE <= 0) {
          return abort(400, 'Vui lòng chọn ít nhất 1 vé bơi (Người lớn hoặc Trẻ em).');
        }
      }

      const moTaVeArr = [];
      if (slNL > 0) moTaVeArr.push(`${slNL} NL`);
      if (slTE > 0) moTaVeArr.push(`${slTE} TE`);
      const moTaVe = moTaVeArr.join(' + ');

      if (slNL > 0 || slTE > 0) {
        const gRes = await makeReq(tx)
          .query(`SELECT MaGoi, DonGia FROM dbo.GOI_VE_TU_DO WHERE MaGoi IN ('VE_NGUOILON', 'VE_TREEM')`);
        const priceMap = {};
        for (const r of gRes.recordset) priceMap[r.MaGoi] = Number(r.DonGia);
        const giaNL = priceMap.VE_NGUOILON || 50000;
        const giaTE = priceMap.VE_TREEM || 35000;
        const tongVeGoc = slNL * giaNL + slTE * giaTE;
        tienVe += maHV ? tinhGiaSauUuDai(tongVeGoc, hang, 'VeTuDo') : tongVeGoc;
        maGoiLeSuDung = slNL > 0 ? 'VE_NGUOILON' : 'VE_TREEM';
      }

      if (!maHV && (slNL + slTE > 1 || (slNL > 0 && slTE > 0))) {
        const baseName = (tenKhachVangLai || '').trim() || 'Khách lẻ';
        tenKhachVangLai = `${baseName} [${moTaVe}]`.slice(0, 100);
      }

      // 3. Tính phí tủ & kiểm tra miễn cọc ví SAU KHI trừ trước tongPhiVao nếu thanh toán bằng ví
      const phiThueTu1Tu = (cheDoVao === 'HOC_VIEN_LOP' || laHangBacTroLen(hang)) ? 0 : 10000;
      let phiThueTu = soTu * phiThueTu1Tu;
      const tongPhiVao = tienVe + phiThueTu;

      const soDuHienTai = chuHo ? Number(chuHo.SoDuVi || 0) : 0;
      const soDuSauPhiVao = soDuHienTai - (phuongThucTT === 'ViTraTruoc' ? tongPhiVao : 0);
      const coViDuCoc = Boolean(chuHo && chuHo.DaKichHoatVi && soDuSauPhiVao >= 50000 * Math.max(1, soTu));
      const tienCoc1Tu = (cheDoVao === 'HOC_VIEN_LOP' || laHangBacTroLen(hang) || coViDuCoc) ? 0 : 50000;
      let tienCoc = soTu * tienCoc1Tu;

      const validMaQL = await resolveMaQL(tx, maQL || req.user?.maQL);

      // 4. Trừ Ví trả trước nếu thanh toán phí vào bằng Ví (trong cùng Transaction)
      if (phuongThucTT === 'ViTraTruoc' && tongPhiVao > 0) {
        if (!chuHo || !chuHo.DaKichHoatVi || soDuHienTai < tongPhiVao) {
          return abort(400, 'Ví trả trước chưa kích hoạt hoặc không đủ số dư thanh toán.');
        }
        const soDuMoi = soDuHienTai - tongPhiVao;
        await makeReq(tx).input('id', sql.VarChar(20), chuHo.MaHV).input('sd', sql.Decimal(18, 0), soDuMoi)
          .query(`UPDATE dbo.HOC_VIEN SET SoDuVi = @sd WHERE MaHV = @id`);
        await makeReq(tx)
          .input('id', sql.VarChar(20), chuHo.MaHV).input('nt', sql.VarChar(20), maHV)
          .input('st', sql.Decimal(18, 0), tongPhiVao).input('sd', sql.Decimal(18, 0), soDuMoi)
          .input('mt', sql.NVarChar(255), `Thanh toán Check-in vòng ${vong}`)
          .input('ql', sql.VarChar(20), validMaQL)
          .query(`INSERT INTO dbo.LICH_SU_GIAO_DICH_VI (MaHV, MaHVNguoiTieu, LoaiGD, SoTien, SoDuSauGD, MoTa, MaQL)
                  VALUES (@id, @nt, N'ChiTieu', @st, @sd, @mt, @ql)`);
      }

      const phutHanTra = laHangBacTroLen(hang) ? 150 : 120; // Hạng Bạc trở lên 2h30p, thường 2h

      const _maHVOrig = maHV;
      const _tienVeTong = tienVe;
      const _phiThueTuTong = phiThueTu;
      const _tienCocTong = tienCoc;
      const _tenChuChinh = hv ? hv.HoTen : ((tenKhachVangLai || '').trim() || 'Khách lẻ');
      const _tuLoop = soTu > 0 ? dsTuClean : [null];
      let firstMaPhien = null;
      const maPhienList = [];

      // 5. Tạo phiên bơi cho từng tủ — giữ liên kết MaHV (người bảo lãnh) cho tủ kèm #2+ để hỗ trợ MAT_KHOA / CHOT_NO
      for (let _tuIdx = 0; _tuIdx < _tuLoop.length; _tuIdx++) {
        const _isFirst = _tuIdx === 0;
        maTu = _tuLoop[_tuIdx];
        vong = maTu || ('KHONG-TU-' + String(Date.now()).slice(-6));
        maVongTayQR = vong;
        const rowMaHV = _maHVOrig || null;
        const rowTenVL = _isFirst
          ? (tenKhachVangLai ? String(tenKhachVangLai).trim() : null)
          : `${_tenChuChinh} (Tủ kèm #${_tuIdx + 1})`.slice(0, 100);
        const rowTienVe = _isFirst ? _tienVeTong : 0;
        const rowMaThe = _isFirst ? maTheSuDung : null;
        const rowMaGoi = _isFirst ? maGoiLeSuDung : null;
        const rowLuotTang = _isFirst ? dungLuotTang : 0;
        phiThueTu = maTu ? phiThueTu1Tu : 0;
        tienCoc = maTu ? tienCoc1Tu : 0;

        const ins = await makeReq(tx)
          .input('vong', sql.VarChar(20), vong)
          .input('maTu', sql.VarChar(10), maTu || null)
          .input('maHV', sql.VarChar(20), rowMaHV)
          .input('tenVL', sql.NVarChar(100), rowTenVL)
          .input('maThe', sql.VarChar(20), rowMaThe)
          .input('maGoi', sql.VarChar(20), rowMaGoi)
          .input('luotTang', sql.Bit, rowLuotTang)
          .input('phut', sql.Int, phutHanTra)
          .input('tienVe', sql.Decimal(18, 0), rowTienVe)
          .input('phiTu', sql.Decimal(18, 0), phiThueTu)
          .input('coc', sql.Decimal(18, 0), tienCoc)
          .input('pt', sql.NVarChar(20), phuongThucTT)
          .input('ql', sql.VarChar(20), validMaQL)
          .query(`
            INSERT INTO dbo.PHIEN_BOI
              (MaVongTayQR, MaTu, MaHV, TenKhachVangLai, MaThe, MaGoiVeLe, DungLuotTang,
               GioHanTra, TienVe, PhiThueTu, TienCoc, PhuongThucTTVao, TrangThai, MaQLVao)
            OUTPUT INSERTED.MaPhien
            VALUES
              (@vong, @maTu, @maHV, @tenVL, @maThe, @maGoi, @luotTang,
               DATEADD(MINUTE, @phut, GETDATE()), @tienVe, @phiTu, @coc, @pt, N'DangBoi', @ql)
          `);

        if (maTu) {
          await makeReq(tx).input('t', sql.VarChar(10), maTu)
            .query(`UPDATE dbo.TU_DO SET TrangThai = N'DangSuDung' WHERE MaTu = @t`);
        }

        if (ins && ins.recordset && ins.recordset[0]) {
          if (firstMaPhien === null) firstMaPhien = ins.recordset[0].MaPhien;
          maPhienList.push(ins.recordset[0].MaPhien);
        }
      }

      maHV = _maHVOrig;
      tienVe = _tienVeTong;
      phiThueTu = _phiThueTuTong;
      tienCoc = _tienCocTong;

      // Chỉ cộng điểm cho phần Doanh thu thực (Tiền vé + Phí tủ), KHÔNG cộng điểm cho tiền cọc 50k
      const kqDiem = maHV ? await congDiemVaNangHang(tx, maHV, tongPhiVao) : null;

      await tx.commit();
      txStarted = false;

      res.json({
        message: `Check-in thành công! ${soTu ? `Giao ${soTu} vòng tủ (${dsTuClean.join(', ')})` : 'Không thuê tủ'}${moTaVe ? ` • ${moTaVe}` : ''}.`,
        chiTietVe: { slNL, slTE, moTaVe },
        maPhien: firstMaPhien,
        maPhienList,
        dsTu: dsTuClean,
        tienVe,
        phiThueTu,
        tienCoc,
        tongThuTaiQuay: (phuongThucTT === 'ViTraTruoc' ? 0 : tongPhiVao) + tienCoc,
        canhBaoThe,
        tichDiem: kqDiem
      });
    } catch (err) {
      if (txStarted) {
        try { await tx.rollback(); } catch {}
      }
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 8. QUÉT VÒNG TAY BÁN CHÉO TRONG BỂ (NƯỚC, THUÊ KÍNH, MUA ĐỒ)
  // =========================================================================
  app.post('/api/veboi/phien/:maPhien/ban-cheo', async (req, res) => {
    try {
      const maPhien = Number(req.params.maPhien);
      const { tenDichVu, loaiDichVu = 'NuocUong', donGia, soLuong = 1, maDungCu = null, maQL = null } = req.body;
      const pool = await poolPromise;

      const phien = await layChiTietPhienDangBoi(pool, maPhien);
      if (!phien || phien.TrangThai !== 'DangBoi') {
        return res.status(400).json({ error: 'Phiên bơi không tồn tại hoặc đã kết thúc.' });
      }

      const sl = Math.max(1, Number(soLuong || 1));
      const giaSauUuDai = phien.MaHV ? tinhGiaSauUuDai(donGia, phien.HangThanhVien, loaiDichVu) : Number(donGia || 0);
      const thanhTien = giaSauUuDai * sl;
      const validMaQL = await resolveMaQL(pool, maQL);

      let daTruVi = 0;
      let ghiChuTT = 'Ghi sổ phiên tủ (chốt khi Check-out)';

      // Kiểm tra ưu tiên trừ Ví trả trước nếu chủ hộ có kích hoạt Ví
      if (phien.MaHV && phien.CoVi && phien.SoDuViHienTai >= thanhTien) {
        // Kiểm tra hạn mức chi tiêu/ngày của bé (nếu phụ huynh có cài đặt)
        let vuotHanMuc = false;
        if (phien.HanMucChiTieuNgay) {
          const spentRes = await pool.request().input('hv', sql.VarChar(20), phien.MaHV).query(`
            SELECT ISNULL(SUM(SoTien), 0) AS DaTieuHomNay
            FROM dbo.LICH_SU_GIAO_DICH_VI
            WHERE MaHVNguoiTieu = @hv AND LoaiGD = N'ChiTieu' AND CAST(ThoiGian AS DATE) = CAST(GETDATE() AS DATE)
          `);
          const daTieu = Number(spentRes.recordset[0].DaTieuHomNay || 0);
          if (daTieu + thanhTien > Number(phien.HanMucChiTieuNgay)) {
            vuotHanMuc = true;
            return res.status(400).json({
              error: `Vượt hạn mức chi tiêu ngày phụ huynh cài đặt (${Number(phien.HanMucChiTieuNgay).toLocaleString('vi-VN')}đ/ngày; bé đã tiêu ${daTieu.toLocaleString('vi-VN')}đ hôm nay)!`
            });
          }
        }

        if (!vuotHanMuc) {
          const chuHoID = phien.ChuHoID || phien.MaHV;
          const soDuMoi = phien.SoDuViHienTai - thanhTien;
          await pool.request().input('id', sql.VarChar(20), chuHoID).input('sd', sql.Decimal(18, 0), soDuMoi)
            .query(`UPDATE dbo.HOC_VIEN SET SoDuVi = @sd WHERE MaHV = @id`);
          await pool.request()
            .input('id', sql.VarChar(20), chuHoID).input('nt', sql.VarChar(20), phien.MaHV)
            .input('st', sql.Decimal(18, 0), thanhTien).input('sd', sql.Decimal(18, 0), soDuMoi)
            .input('mt', sql.NVarChar(255), `${tenDichVu} x${sl} (Vòng ${phien.MaVongTayQR})`)
            .input('ql', sql.VarChar(20), validMaQL)
            .query(`INSERT INTO dbo.LICH_SU_GIAO_DICH_VI (MaHV, MaHVNguoiTieu, LoaiGD, SoTien, SoDuSauGD, MoTa, MaQL)
                    VALUES (@id, @nt, N'ChiTieu', @st, @sd, @mt, @ql)`);
          daTruVi = 1;
          ghiChuTT = `Đã trừ thẳng vào Ví trả trước (còn ${soDuMoi.toLocaleString('vi-VN')}đ)`;
          await congDiemVaNangHang(pool, phien.MaHV, thanhTien);
        }
      }

      await pool.request()
        .input('mp', sql.Int, maPhien)
        .input('mdc', sql.VarChar(20), maDungCu || null)
        .input('ten', sql.NVarChar(100), tenDichVu)
        .input('loai', sql.NVarChar(20), loaiDichVu)
        .input('sl', sql.Int, sl)
        .input('dg', sql.Decimal(18, 0), giaSauUuDai)
        .input('tt', sql.Decimal(18, 0), thanhTien)
        .input('vi', sql.Bit, daTruVi)
        .query(`
          INSERT INTO dbo.PHAT_SINH_PHIEN_BOI (MaPhien, MaDungCu, TenDichVu, LoaiDichVu, SoLuong, DonGia, ThanhTien, DaThanhToanBangVi)
          VALUES (@mp, @mdc, @ten, @loai, @sl, @dg, @tt, @vi)
        `);

      const phienMoi = await layChiTietPhienDangBoi(pool, maPhien);
      res.json({ message: `${tenDichVu}: ${ghiChuTT}`, phien: phienMoi });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 8b. THU HỒI / XÓA MÓN BÁN CHÉO BẤM NHẦM (TỰ HOÀN VÍ NẾU ĐÃ TRỪ VÍ)
  // =========================================================================
  app.delete('/api/veboi/phien/:maPhien/ban-cheo/:maPhatSinh', async (req, res) => {
    try {
      const maPhien = Number(req.params.maPhien);
      const maPhatSinh = Number(req.params.maPhatSinh);
      const maQL = req.body?.maQL || req.query?.maQL || null;
      const pool = await poolPromise;
      await ensureAuditColumns(pool);

      const phien = await layChiTietPhienDangBoi(pool, maPhien);
      if (!phien || phien.TrangThai !== 'DangBoi') {
        return res.status(400).json({ error: 'Phiên bơi đã đóng, không thể thu hồi món.' });
      }

      const psRes = await pool.request()
        .input('mp', sql.Int, maPhien)
        .input('mps', sql.Int, maPhatSinh)
        .query(`SELECT TOP 1 * FROM dbo.PHAT_SINH_PHIEN_BOI WHERE MaPhien = @mp AND MaPhatSinh = @mps`);
      if (!psRes.recordset.length) {
        return res.status(404).json({ error: 'Không tìm thấy món cần thu hồi.' });
      }

      const item = psRes.recordset[0];
      const tienHoan = Number(item.ThanhTien || 0);
      const validMaQL = await resolveMaQL(pool, maQL);
      let thongBao = `Đã thu hồi "${item.TenDichVu}" (Ghi sổ).`;

      // Nếu món đã trừ thẳng Ví -> hoàn tiền về Ví Chủ hộ & ghi vết HoanTien + trừ lại điểm
      if (item.DaThanhToanBangVi && phien.MaHV && tienHoan > 0) {
        const chuHoID = phien.ChuHoID || phien.MaHV;
        const soDuMoi = Number(phien.SoDuViHienTai || 0) + tienHoan;

        await pool.request()
          .input('id', sql.VarChar(20), chuHoID)
          .input('sd', sql.Decimal(18, 0), soDuMoi)
          .query(`UPDATE dbo.HOC_VIEN SET SoDuVi = @sd WHERE MaHV = @id`);

        await pool.request()
          .input('id', sql.VarChar(20), chuHoID)
          .input('nt', sql.VarChar(20), phien.MaHV)
          .input('st', sql.Decimal(18, 0), tienHoan)
          .input('sd', sql.Decimal(18, 0), soDuMoi)
          .input('mt', sql.NVarChar(255), `Hoàn tiền hủy món bấm nhầm: ${item.TenDichVu} (Vòng ${phien.MaVongTayQR})`)
          .input('ql', sql.VarChar(20), validMaQL)
          .query(`
            INSERT INTO dbo.LICH_SU_GIAO_DICH_VI (MaHV, MaHVNguoiTieu, LoaiGD, SoTien, SoDuSauGD, MoTa, MaQL)
            VALUES (@id, @nt, N'HoanTien', @st, @sd, @mt, @ql)
          `);

        // Trừ lại điểm đã cộng cho món bị hủy
        const diemTru = Math.floor(tienHoan / 10000);
        if (diemTru > 0) {
          const dRes = await pool.request().input('id', sql.VarChar(20), chuHoID)
            .query(`SELECT DiemTichLuy FROM dbo.HOC_VIEN WHERE MaHV = @id`);
          const diemMoi = Math.max(0, Number(dRes.recordset[0]?.DiemTichLuy || 0) - diemTru);
          const hangMoi = tinhHangTuDiem(diemMoi);
          await pool.request()
            .input('id', sql.VarChar(20), chuHoID)
            .input('d', sql.Int, diemMoi)
            .input('h', sql.NVarChar(20), hangMoi)
            .query(`
              UPDATE dbo.HOC_VIEN SET DiemTichLuy = @d, HangThanhVien = @h WHERE MaHV = @id;
              UPDATE dbo.HOC_VIEN SET HangThanhVien = @h WHERE ChuHoID = @id;
            `);
        }

        thongBao = `Đã thu hồi "${item.TenDichVu}" và hoàn ${tienHoan.toLocaleString('vi-VN')}đ vào Ví trả trước.`;
      }

      await pool.request()
      .input('mp', sql.Int, maPhien)
      .input('mps', sql.Int, maPhatSinh)
      .input('ql', sql.VarChar(20), validMaQL)
      .query(`
        UPDATE dbo.PHAT_SINH_PHIEN_BOI
        SET TrangThai = N'DaHuy', ThoiGianHuy = GETDATE(), NguoiHuy = @ql
        WHERE MaPhien = @mp AND MaPhatSinh = @mps
      `);

      const phienMoi = await layChiTietPhienDangBoi(pool, maPhien);
      res.json({ message: thongBao, phien: phienMoi });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
  // =========================================================================
  // 9. CHECK-OUT (TRẢ VÒNG / CẤN TRỪ CỌC 50K / BÁO MẤT KHÓA / CHỐT NỢ)
  // =========================================================================
  app.post('/api/veboi/phien/:maPhien/checkout', async (req, res) => {
    try {
      const maPhien = Number(req.params.maPhien);
      const { loaiKetThuc = 'HOAN_TAT', phuongThucTT = 'TienMat', maQL = null } = req.body; // HOAN_TAT | MAT_KHOA | CHOT_NO
      const pool = await poolPromise;

      const phien = await layChiTietPhienDangBoi(pool, maPhien);
      if (!phien || phien.TrangThai !== 'DangBoi') {
        return res.status(400).json({ error: 'Phiên bơi đã đóng trước đó.' });
      }

      const validMaQL = await resolveMaQL(pool, maQL);
      const phiQuaGio = phien.PhiQuaGioTamTinh;
      const phiDenBu = (loaiKetThuc === 'MAT_KHOA') ? 50000 : 0;
      const tongPhatSinhChuaTra = phien.PhatSinhChuaTra + phiQuaGio + phiDenBu;
      const tienCoc = Number(phien.TienCoc || 0);

      let trangThaiMoi = 'HoanTat';
      let thongBao = '';

      if (loaiKetThuc === 'CHOT_NO') {
        if (!phien.MaHV) return res.status(400).json({ error: 'Khách vãng lai không có tài khoản để ghi nợ.' });
        const noThem = Math.max(0, tongPhatSinhChuaTra + 50000 - tienCoc);
        await pool.request().input('id', sql.VarChar(20), phien.MaHV).input('no', sql.Decimal(18, 0), noThem)
          .query(`UPDATE dbo.HOC_VIEN SET CongNo = CongNo + @no WHERE MaHV = @id`);
        trangThaiMoi = 'ChotNo';
        thongBao = `Đã chốt nợ ${noThem.toLocaleString('vi-VN')}đ vào tài khoản ${phien.TenKhach}.`;
      } else if (loaiKetThuc === 'MAT_KHOA') {
        trangThaiMoi = 'MatKhoa';
        const chenh = tienCoc - tongPhatSinhChuaTra;
        if (chenh < 0 && phien.MaHV && phien.CoVi && phien.SoDuViHienTai >= Math.abs(chenh)) {
          // Trừ phần thiếu từ Ví
          const chuHoID = phien.ChuHoID || phien.MaHV;
          const tru = Math.abs(chenh);
          const sdMoi = phien.SoDuViHienTai - tru;
          await pool.request().input('id', sql.VarChar(20), chuHoID).input('sd', sql.Decimal(18, 0), sdMoi)
            .query(`UPDATE dbo.HOC_VIEN SET SoDuVi = @sd WHERE MaHV = @id`);
          await pool.request()
            .input('id', sql.VarChar(20), chuHoID).input('nt', sql.VarChar(20), phien.MaHV)
            .input('st', sql.Decimal(18, 0), tru).input('sd', sql.Decimal(18, 0), sdMoi)
            .input('mt', sql.NVarChar(255), `Phí mất khóa & phát sinh phiên #${maPhien}`)
            .input('ql', sql.VarChar(20), validMaQL)
            .query(`INSERT INTO dbo.LICH_SU_GIAO_DICH_VI (MaHV, MaHVNguoiTieu, LoaiGD, SoTien, SoDuSauGD, MoTa, MaQL)
                    VALUES (@id, @nt, N'PhatMatKhoa', @st, @sd, @mt, @ql)`);
        }
        thongBao = `Đã báo mất khóa vòng ${phien.MaVongTayQR} (phạt 50.000đ)${phien.MaTu ? ` và chuyển tủ ${phien.MaTu} sang Bảo trì chờ thay ổ!` : '.'}`;
      } else {
        const chenh = tienCoc - tongPhatSinhChuaTra;
        thongBao = chenh >= 0
          ? `Hoàn tất Check-out! Hoàn lại tiền cọc cho khách: ${chenh.toLocaleString('vi-VN')}đ.`
          : `Hoàn tất Check-out! Đã thu thêm từ khách: ${Math.abs(chenh).toLocaleString('vi-VN')}đ.`;
      }

      await pool.request()
        .input('mp', sql.Int, maPhien)
        .input('pqg', sql.Decimal(18, 0), phiQuaGio)
        .input('pdb', sql.Decimal(18, 0), phiDenBu)
        .input('pt', sql.NVarChar(20), phuongThucTT)
        .input('tt', sql.NVarChar(20), trangThaiMoi)
        .input('ql', sql.VarChar(20), validMaQL)
        .query(`
          UPDATE dbo.PHIEN_BOI
          SET GioRaThucTe = GETDATE(), PhiQuaGio = @pqg, PhiDenBu = @pdb,
              PhuongThucTTRa = @pt, TrangThai = @tt, MaQLRa = @ql
          WHERE MaPhien = @mp
        `);

      // Cập nhật trạng thái tủ đồ
      if (phien.MaTu) {
        if (loaiKetThuc === 'MAT_KHOA' || loaiKetThuc === 'CHOT_NO') {
          await pool.request().input('t', sql.VarChar(10), phien.MaTu)
            .query(`UPDATE dbo.TU_DO SET TrangThai = N'BaoTri', GhiChuBaoTri = N'Mất chìa / chưa trả khóa - chờ thay ổ' WHERE MaTu = @t`);
        } else {
          await pool.request().input('t', sql.VarChar(10), phien.MaTu)
            .query(`UPDATE dbo.TU_DO SET TrangThai = N'Trong' WHERE MaTu = @t`);
        }
      }

      // Cộng điểm cho phần phát sinh ghi sổ + quá giờ vừa thanh toán
      const kqDiem = (phien.MaHV && loaiKetThuc !== 'CHOT_NO')
        ? await congDiemVaNangHang(pool, phien.MaHV, phien.PhatSinhChuaTra + phiQuaGio)
        : null;

      res.json({ message: thongBao, tichDiem: kqDiem });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 10. ĐỔI TỦ (KẸT KHÓA) & MỞ LẠI TỦ BẢO TRÌ
  // =========================================================================
  app.post('/api/veboi/phien/:maPhien/doi-tu', async (req, res) => {
    try {
      const maPhien = Number(req.params.maPhien);
      const { maTuMoi, lyDo = 'Kẹt khóa / cần vệ sinh' } = req.body;
      if (!maTuMoi) return res.status(400).json({ error: 'Vui lòng chọn tủ mới còn trống.' });
      const pool = await poolPromise;

      const ph = await pool.request().input('mp', sql.Int, maPhien)
        .query(`SELECT MaTu, MaVongTayQR FROM dbo.PHIEN_BOI WHERE MaPhien = @mp AND TrangThai = N'DangBoi'`);
      if (!ph.recordset.length) return res.status(404).json({ error: 'Không tìm thấy phiên đang mở.' });
      const maTuCu = ph.recordset[0].MaTu;

      const tuMoi = await pool.request().input('t', sql.VarChar(10), maTuMoi)
        .query(`SELECT TrangThai FROM dbo.TU_DO WHERE MaTu = @t`);
      if (!tuMoi.recordset.length || tuMoi.recordset[0].TrangThai !== 'Trong') {
        return res.status(400).json({ error: `Tủ ${maTuMoi} hiện không trống.` });
      }

      if (maTuCu) {
        await pool.request().input('t', sql.VarChar(10), maTuCu).input('gc', sql.NVarChar(255), lyDo)
          .query(`UPDATE dbo.TU_DO SET TrangThai = N'BaoTri', GhiChuBaoTri = @gc WHERE MaTu = @t`);
      }
      await pool.request().input('t', sql.VarChar(10), maTuMoi)
        .query(`UPDATE dbo.TU_DO SET TrangThai = N'DangSuDung' WHERE MaTu = @t`);
      await pool.request().input('mp', sql.Int, maPhien).input('t', sql.VarChar(10), maTuMoi)
        .query(`UPDATE dbo.PHIEN_BOI SET MaTu = @t, MaVongTayQR = @t WHERE MaPhien = @mp`);

      res.json({ message: `Đã đổi từ tủ ${maTuCu || 'Vòng trơn'} sang tủ ${maTuMoi}${maTuCu ? ` (Tủ ${maTuCu} chuyển sang Bảo trì)` : ''}.` });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/veboi/tu-do/:maTu/mo-bao-tri', async (req, res) => {
    try {
      const pool = await poolPromise;
      await pool.request().input('t', sql.VarChar(10), req.params.maTu)
        .query(`UPDATE dbo.TU_DO SET TrangThai = N'Trong', GhiChuBaoTri = NULL WHERE MaTu = @t AND TrangThai = N'BaoTri'`);
      res.json({ message: `Đã mở lại tủ ${req.params.maTu} về trạng thái Trống.` });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 11. CỔNG KHÁCH HÀNG & HỘI VIÊN (NÂNG CẤP HOCVIEN.HTML — CHỐNG IDOR THEO req.user.maTK)
  // =========================================================================
  app.get('/api/hoivien/tong-quan-hoivien', async (req, res) => {
    try {
      const reqMaHV = String(req.query.maHV || '').trim();
      const reqUsername = String(req.query.username || '').trim();
      const pool = await poolPromise;

      const buildNewAccountPayload = (tenDangNhap, hoTenFallback) => ({
        hoSo: {
          MaHV: 'NEW',
          HoTen: hoTenFallback || tenDangNhap,
          SoDienThoai: tenDangNhap,
          TenDangNhap: tenDangNhap,
          HangThanhVien: 'Chuan',
          TenHang: 'Hạng Chuẩn (Tài khoản mới)',
          DiemTichLuy: 0,
          DaKichHoatVi: false,
          SoDuVi: 0,
          MaQRDinhDanh: 'TK-' + tenDangNhap,
          HangTiepTheo: 'Hạng Bạc',
          DiemCanThem: 200,
          PhanTramTienTrinh: 0,
          LuotTangThangConLai: 0
        },
        theBoi: [],
        lichSuVi: [],
        lichSuBoi: [],
        thanhVienGiaDinh: [],
        goiYKhoaHoc: []
      });

      let targetMaHV = '';
      if (req.user?.roleLane === 'hocvien') {
        const { ownIds, householdIds } = await getAllowedMemberIdsForMaTK(pool, req.user.maTK);
        if (reqUsername && reqUsername.toLowerCase() !== String(req.user.username || '').toLowerCase()) {
          return res.status(403).json({ error: 'Bạn không có quyền xem thông tin hội viên của tài khoản khác.' });
        }
        if (reqMaHV) {
          if (!householdIds.includes(reqMaHV)) {
            return res.status(403).json({ error: 'Bạn không có quyền xem thông tin hội viên của tài khoản khác.' });
          }
          targetMaHV = reqMaHV;
        } else {
          targetMaHV = ownIds[0] || '';
        }
        if (!targetMaHV) {
          const tkRes = await pool.request()
            .input('maTK', sql.VarChar(20), req.user.maTK)
            .query(`SELECT TOP 1 TenDangNhap FROM dbo.TAI_KHOAN WHERE MaTK = @maTK`);
          if (tkRes.recordset.length) {
            const tenDN = tkRes.recordset[0].TenDangNhap;
            return res.json(buildNewAccountPayload(tenDN, req.user.name || tenDN));
          }
          return res.status(404).json({ error: 'Tài khoản này chưa có hồ sơ hội viên.' });
        }
      }

      let hvRes;
      if (targetMaHV) {
        hvRes = await pool.request()
          .input('maHV', sql.VarChar(20), targetMaHV)
          .query(`SELECT TOP 1 * FROM dbo.HOC_VIEN WHERE MaHV = @maHV`);
      } else {
        if (!reqMaHV && !reqUsername) {
          return res.status(400).json({ error: 'Thiếu thông tin định danh hội viên.' });
        }
        hvRes = await pool.request()
          .input('maHV', sql.VarChar(20), reqMaHV)
          .input('u', sql.VarChar(50), reqUsername)
          .query(`
            SELECT TOP 1 hv.*
            FROM dbo.HOC_VIEN hv
            LEFT JOIN dbo.TAI_KHOAN tk ON hv.MaTK = tk.MaTK
            WHERE (@maHV <> '' AND hv.MaHV = @maHV)
               OR (@u <> '' AND (tk.TenDangNhap = @u OR hv.TenDangNhap = @u OR hv.SoDienThoai = @u))
            ORDER BY CASE WHEN hv.ChuHoID IS NULL THEN 0 ELSE 1 END, hv.MaHV
          `);
      }
      if (!hvRes.recordset.length) {
        if (reqUsername) {
          const tkRes = await pool.request()
            .input('u', sql.VarChar(50), reqUsername)
            .query(`SELECT TOP 1 TenDangNhap FROM dbo.TAI_KHOAN WHERE TenDangNhap = @u`);
          if (tkRes.recordset.length) {
            return res.json(buildNewAccountPayload(tkRes.recordset[0].TenDangNhap));
          }
        }
        return res.status(404).json({ error: 'Không tìm thấy hồ sơ hội viên.' });
      }

      const hv = hvRes.recordset[0];
      const chuHoID = hv.ChuHoID || hv.MaHV;
      const chRes = await pool.request().input('id', sql.VarChar(20), chuHoID).query(`SELECT * FROM dbo.HOC_VIEN WHERE MaHV = @id`);
      const chuHo = chRes.recordset[0];

      const hang = chuHo.HangThanhVien || 'Chuan';
      const diem = Number(chuHo.DiemTichLuy || 0);
      const luotTang = await dongBoLuotTangThang(pool, chuHoID, hang);

      // Tính mốc thăng hạng tiếp theo
      let hangTiepTheo = null, diemCanThem = 0, phanTramTienTrinh = 100;
      if (hang === 'Chuan') { hangTiepTheo = 'Hạng Bạc'; diemCanThem = Math.max(0, 200 - diem); phanTramTienTrinh = Math.min(100, Math.round((diem / 200) * 100)); }
      else if (hang === 'Bac') { hangTiepTheo = 'Hạng Vàng'; diemCanThem = Math.max(0, 500 - diem); phanTramTienTrinh = Math.min(100, Math.round(((diem - 200) / 300) * 100)); }
      else if (hang === 'Vang') { hangTiepTheo = 'Kình Ngư VIP'; diemCanThem = Math.max(0, 1000 - diem); phanTramTienTrinh = Math.min(100, Math.round(((diem - 500) / 500) * 100)); }

      const theRes = await pool.request().input('hv', sql.VarChar(20), hv.MaHV).input('ch', sql.VarChar(20), chuHoID).query(`
        SELECT tb.*, gv.TenGoi, gv.NhomVe, gv.LaTheGiaDinh
        FROM dbo.THE_BOI_KHACH_HANG tb
        JOIN dbo.GOI_VE_TU_DO gv ON tb.MaGoi = gv.MaGoi
        WHERE tb.MaHV = @hv OR (tb.MaHV = @ch AND gv.LaTheGiaDinh = 1)
        ORDER BY tb.NgayMua DESC
      `);

      const lichSuBoi = await pool.request().input('hv', sql.VarChar(20), hv.MaHV).query(`
        SELECT TOP 20 pb.MaPhien, pb.MaVongTayQR, pb.MaTu, pb.GioVao, pb.GioRaThucTe, pb.TienVe, pb.PhiThueTu, pb.TrangThai, gv.TenGoi
        FROM dbo.PHIEN_BOI pb
        LEFT JOIN dbo.THE_BOI_KHACH_HANG tb ON pb.MaThe = tb.MaThe
        LEFT JOIN dbo.GOI_VE_TU_DO gv ON ISNULL(tb.MaGoi, pb.MaGoiVeLe) = gv.MaGoi
        WHERE pb.MaHV = @hv
        ORDER BY pb.GioVao DESC
      `);

      const lichSuVi = await pool.request().input('ch', sql.VarChar(20), chuHoID).query(`
        SELECT TOP 20 ls.*, hv.HoTen AS TenNguoiTieu
        FROM dbo.LICH_SU_GIAO_DICH_VI ls
        LEFT JOIN dbo.HOC_VIEN hv ON ls.MaHVNguoiTieu = hv.MaHV
        WHERE ls.MaHV = @ch
        ORDER BY ls.ThoiGian DESC
      `);

      const giaDinh = await pool.request().input('ch', sql.VarChar(20), chuHoID)
        .query(`SELECT MaHV, HoTen, NamSinh, SoDienThoai, HanMucChiTieuNgay, ChuHoID FROM dbo.HOC_VIEN WHERE MaHV = @ch OR ChuHoID = @ch`);

      const khoaHocRes = await pool.request().input('hv', sql.VarChar(20), hv.MaHV)
        .query(`SELECT COUNT(*) AS SoKhoa FROM dbo.PHIEU_DANG_KY WHERE MaHV = @hv`);

      res.json({
        hoSo: {
          MaHV: hv.MaHV,
          HoTen: hv.HoTen,
          SoDienThoai: hv.SoDienThoai,
          MaQRDinhDanh: hv.SoDienThoai || hv.MaHV,
          LaChuHo: hv.MaHV === chuHoID,
          TenChuHo: chuHo.HoTen,
          HangThanhVien: hang,
          TenHang: tenHangHienThi(hang),
          DiemTichLuy: diem,
          HangTiepTheo: hangTiepTheo,
          DiemCanThem: diemCanThem,
          PhanTramTienTrinh: phanTramTienTrinh,
          DaKichHoatVi: Boolean(chuHo.DaKichHoatVi),
          SoDuVi: Number(chuHo.SoDuVi || 0),
          LuotBoiTangConLai: luotTang,
          CongNo: Number(hv.CongNo || 0),
          SoKhoaHocDaDangKy: khoaHocRes.recordset[0].SoKhoa
        },
        danhSachThe: theRes.recordset,
        lichSuBoi: lichSuBoi.recordset.map(fixRowDates),
        lichSuVi: lichSuVi.recordset.map(fixRowDates),
        giaDinh: giaDinh.recordset
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 11B. HỘI VIÊN TỰ XEM & ĐĂNG KÝ THẺ SWIM PASS
  app.get('/api/hoivien/goi-swim-pass', async (req, res) => {
    try {
      const hang = String(req.query.hang || 'Chuan').trim();
      const pool = await poolPromise;
      let rs = await pool.request().query(`
        SELECT * FROM dbo.GOI_VE_TU_DO
        WHERE ISNULL(ThoiHanNgay, 0) > 1 OR ISNULL(SoLuot, 0) > 1 OR SoLuot IS NULL
        ORDER BY DonGia ASC
      `);
      if (!rs.recordset.length) {
        rs = await pool.request().query(`SELECT * FROM dbo.GOI_VE_TU_DO ORDER BY DonGia ASC`);
      }
      const list = rs.recordset.map(g => ({
        ...g,
        DonGiaGoc: Number(g.DonGia || 0),
        GiaSauUuDai: tinhGiaSauUuDai(g.DonGia, hang, 'VeTuDo')
      }));
      res.json(list);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  
  // 11C. LÌ XÌ TẾT 2027 — CÀNH MAI TREO CHỮ (CHỈ DÀNH CHO HỌC VIÊN ĐÃ ĐĂNG KÝ KHÓA)
  async function ensureLiXiTable(pool) {
    await pool.request().query(`
      IF OBJECT_ID('dbo.LI_XI_TET_2027', 'U') IS NULL
      CREATE TABLE dbo.LI_XI_TET_2027 (
        MaLiXi INT IDENTITY(1,1) PRIMARY KEY,
        MaHV VARCHAR(20) NOT NULL UNIQUE,
        ChuChon NVARCHAR(20) NOT NULL,
        LoaiQua NVARCHAR(30) NOT NULL,
        GiaTri INT DEFAULT 0,
        TenQua NVARCHAR(150) NOT NULL,
        LoiChuc NVARCHAR(300) NOT NULL,
        MaNhanQua VARCHAR(30) NULL,
        NgayMo DATETIME DEFAULT GETDATE()
      );
    `);
  }

  async function resolveHocVienLiXi(pool, maHV, username) {
    const r = await pool.request()
      .input('maHV', sql.VarChar(20), maHV === 'NEW' ? '' : String(maHV || ''))
      .input('u', sql.VarChar(50), String(username || ''))
      .query(`SELECT TOP 1 * FROM dbo.HOC_VIEN WHERE (@maHV <> '' AND MaHV = @maHV) OR (@u <> '' AND (TenDangNhap = @u OR SoDienThoai = @u))`);
    return r.recordset[0] || null;
  }

  app.get('/api/veboi/lixi-tet/lich-su', async (req, res) => {
    try {
      const pool = await poolPromise;
      await ensureLiXiTable(pool);
      const rs = await pool.request().query(`
        SELECT lx.*, hv.HoTen, hv.SoDienThoai, hv.HangThanhVien
        FROM dbo.LI_XI_TET_2027 lx
        LEFT JOIN dbo.HOC_VIEN hv ON lx.MaHV = hv.MaHV
        ORDER BY lx.NgayMo DESC
      `);
      const rows = rs.recordset || [];
      let tongTienVi = 0, tongDiem = 0, soQuaQuay = 0;
      for (const r of rows) {
        if (r.LoaiQua === 'VI') tongTienVi += Number(r.GiaTri || 0);
        else if (r.LoaiQua === 'DIEM') tongDiem += Number(r.GiaTri || 0);
        else soQuaQuay += 1;
      }
      res.json({
        thongKe: { tongLuot: rows.length, tongTienVi, tongDiem, soQuaQuay },
        danhSach: rows
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/hoivien/lixi-tet/trang-thai', async (req, res) => {
    try {
      const { maHV = '', username = '' } = req.query;
      const pool = await poolPromise;
      await ensureLiXiTable(pool);
      const hv = await resolveHocVienLiXi(pool, maHV, username);
      if (!hv) return res.json({ duDieuKien: false, daMo: false, soKhoaHoc: 0, ketQua: null });

      const khRes = await pool.request().input('hv', sql.VarChar(20), hv.MaHV)
        .query(`SELECT COUNT(*) AS SoKhoa FROM dbo.PHIEU_DANG_KY WHERE MaHV = @hv`);
      const soKhoaHoc = Number(khRes.recordset[0]?.SoKhoa || 0);

      const lxRes = await pool.request().input('hv', sql.VarChar(20), hv.MaHV)
        .query(`SELECT TOP 1 * FROM dbo.LI_XI_TET_2027 WHERE MaHV = @hv`);

      res.json({
        duDieuKien: soKhoaHoc > 0,
        soKhoaHoc,
        daMo: lxRes.recordset.length > 0,
        ketQua: lxRes.recordset[0] || null,
        hoTen: hv.HoTen
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/hoivien/lixi-tet/mo', async (req, res) => {
    try {
      const { maHV = '', username = '', chuChon = 'Lộc' } = req.body || {};
      const pool = await poolPromise;
      await ensureLiXiTable(pool);
      const hv = await resolveHocVienLiXi(pool, maHV, username);
      if (!hv) return res.status(403).json({ error: 'Chỉ học viên đã đăng ký khóa học mới được mở Lì xì Tết.' });

      const khRes = await pool.request().input('hv', sql.VarChar(20), hv.MaHV)
        .query(`SELECT COUNT(*) AS SoKhoa FROM dbo.PHIEU_DANG_KY WHERE MaHV = @hv`);
      if (Number(khRes.recordset[0]?.SoKhoa || 0) <= 0) {
        return res.status(403).json({ error: 'Lì xì Tết dành riêng cho học viên đang theo học khóa tại Kình Ngư.' });
      }

      const existed = await pool.request().input('hv', sql.VarChar(20), hv.MaHV)
        .query(`SELECT TOP 1 * FROM dbo.LI_XI_TET_2027 WHERE MaHV = @hv`);
      if (existed.recordset.length) {
        return res.json({ daMoTruocDo: true, ketQua: existed.recordset[0] });
      }

      const WISHES = {
        'An':    'Năm mới 2027 vạn sự bình an, tâm luôn an nhiên, gia đình sum vầy hạnh phúc!',
        'Khang': 'Chúc bạn năm mới sức khỏe dồi dào, dẻo dai bền bỉ, luôn tràn đầy năng lượng tích cực!',
        'Thịnh': 'Chúc một năm 2027 hưng thịnh, học tập & công việc thăng hoa, mọi dự định đều thành công rực rỡ!',
        'Phúc':  'Phúc lộc đầy nhà, niềm vui gõ cửa mỗi ngày, năm mới gặp nhiều quý nhân và may mắn!',
        'Lộc':   'Khai xuân đón lộc Kình Ngư, tài lộc dồi dào, tiền bạc rủng rỉnh suốt cả năm 2027!',
        'Tài':   'Chúc năm mới phát tài phát lộc, cơ hội rộng mở, gặt hái thật nhiều thành quả ngọt ngào!'
      };
      const REWARDS = [
        { loai: 'DIEM', giaTri: 50,    ten: 'Lì xì +50 Điểm tích lũy thăng hạng', weight: 30 },
        { loai: 'DIEM', giaTri: 20,    ten: 'Lì xì +20 Điểm tích lũy thăng hạng', weight: 30 },
        { loai: 'VI',   giaTri: 20000, ten: 'Lì xì 20.000đ cộng thẳng Ví trả trước', weight: 20 },
        { loai: 'VI',   giaTri: 50000, ten: 'Lì xì Đặc biệt 50.000đ cộng thẳng Ví', weight: 8 },
        { loai: 'QUAY', giaTri: 1,     ten: 'Tặng 1 Nước suối & Khăn lạnh tại quầy Park View', weight: 12 }
      ];
      let r = Math.random() * 100, picked = REWARDS[0];
      for (const item of REWARDS) { if ((r -= item.weight) <= 0) { picked = item; break; } }

      const chuHoID = hv.ChuHoID || hv.MaHV;
      let maNhanQua = null;

      if (picked.loai === 'DIEM') {
        const ch = await pool.request().input('id', sql.VarChar(20), chuHoID)
          .query(`SELECT DiemTichLuy FROM dbo.HOC_VIEN WHERE MaHV = @id`);
        const diemMoi = Number(ch.recordset[0]?.DiemTichLuy || 0) + picked.giaTri;
        const hangMoi = tinhHangTuDiem(diemMoi);
        await pool.request().input('id', sql.VarChar(20), chuHoID).input('d', sql.Int, diemMoi).input('h', sql.NVarChar(20), hangMoi)
          .query(`UPDATE dbo.HOC_VIEN SET DiemTichLuy = @d, HangThanhVien = @h WHERE MaHV = @id; UPDATE dbo.HOC_VIEN SET HangThanhVien = @h WHERE ChuHoID = @id;`);
      } else if (picked.loai === 'VI') {
        const ch = await pool.request().input('id', sql.VarChar(20), chuHoID)
          .query(`SELECT SoDuVi FROM dbo.HOC_VIEN WHERE MaHV = @id`);
        const sdMoi = Number(ch.recordset[0]?.SoDuVi || 0) + picked.giaTri;
        const validMaQL = await resolveMaQL(pool, null);
        await pool.request().input('id', sql.VarChar(20), chuHoID).input('sd', sql.Decimal(18, 0), sdMoi)
          .query(`UPDATE dbo.HOC_VIEN SET DaKichHoatVi = 1, SoDuVi = @sd WHERE MaHV = @id`);
        await pool.request()
          .input('id', sql.VarChar(20), chuHoID).input('st', sql.Decimal(18, 0), picked.giaTri).input('sd', sql.Decimal(18, 0), sdMoi)
          .input('moTa', sql.NVarChar(255), `Lì xì Tết 2027 — Cành Mai Treo Chữ (${chuChon})`).input('maQL', sql.VarChar(20), validMaQL)
          .query(`INSERT INTO dbo.LICH_SU_GIAO_DICH_VI (MaHV, LoaiGD, SoTien, SoDuSauGD, PhuongThuc, MoTa, MaQL) VALUES (@id, N'NapTien', @st, @sd, N'LiXiTet', @moTa, @maQL)`);
      } else {
        maNhanQua = 'LX27-' + String(Math.floor(1000 + Math.random() * 9000));
      }

      const loiChuc = WISHES[chuChon] || WISHES['Lộc'];
      await pool.request()
        .input('maHV', sql.VarChar(20), hv.MaHV)
        .input('chu', sql.NVarChar(20), chuChon)
        .input('loai', sql.NVarChar(30), picked.loai)
        .input('gt', sql.Int, picked.giaTri)
        .input('ten', sql.NVarChar(150), picked.ten)
        .input('chuc', sql.NVarChar(300), loiChuc)
        .input('maQ', sql.VarChar(30), maNhanQua)
        .query(`INSERT INTO dbo.LI_XI_TET_2027 (MaHV, ChuChon, LoaiQua, GiaTri, TenQua, LoiChuc, MaNhanQua) VALUES (@maHV, @chu, @loai, @gt, @ten, @chuc, @maQ)`);

      const saved = await pool.request().input('hv', sql.VarChar(20), hv.MaHV)
        .query(`SELECT TOP 1 * FROM dbo.LI_XI_TET_2027 WHERE MaHV = @hv`);
      res.json({ daMoTruocDo: false, ketQua: saved.recordset[0], hoTen: hv.HoTen });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/hoivien/dang-ky-swim-pass', async (req, res) => {
    try {
      const { maHV = '', username = '', maGoi, phuongThucTT = 'ViTraTruoc' } = req.body || {};
      if (!maGoi) return res.status(400).json({ error: 'Vui lòng chọn gói thẻ Swim Pass.' });
      const pool = await poolPromise;

      let hvRes = await pool.request()
        .input('maHV', sql.VarChar(20), maHV === 'NEW' ? '' : maHV)
        .input('u', sql.VarChar(50), username)
        .query(`SELECT TOP 1 * FROM dbo.HOC_VIEN WHERE (@maHV <> '' AND MaHV = @maHV) OR (@u <> '' AND (TenDangNhap = @u OR SoDienThoai = @u))`);

      if (!hvRes.recordset.length && username) {
        const tkRes = await pool.request().input('u', sql.VarChar(50), username)
          .query(`SELECT TOP 1 MaTK, TenDangNhap, HoTen FROM dbo.TAI_KHOAN WHERE TenDangNhap = @u`);
        if (tkRes.recordset.length) {
          const tk = tkRes.recordset[0];
          const newMaHV = 'HV' + String(Date.now()).slice(-6);
          await pool.request()
            .input('maHV', sql.VarChar(20), newMaHV)
            .input('maTK', sql.Int, tk.MaTK || null)
            .input('hoTen', sql.NVarChar(100), tk.HoTen || tk.TenDangNhap)
            .input('sdt', sql.VarChar(50), tk.TenDangNhap)
            .query(`INSERT INTO dbo.HOC_VIEN (MaHV, MaTK, HoTen, SoDienThoai, TenDangNhap, HangThanhVien) VALUES (@maHV, @maTK, @hoTen, @sdt, @sdt, N'Chuan')`);
          hvRes = await pool.request().input('maHV', sql.VarChar(20), newMaHV)
            .query(`SELECT TOP 1 * FROM dbo.HOC_VIEN WHERE MaHV = @maHV`);
        }
      }
      if (!hvRes.recordset.length) return res.status(404).json({ error: 'Không tìm thấy hồ sơ hội viên.' });
      const hv = hvRes.recordset[0];
      const chuHoID = hv.ChuHoID || hv.MaHV;
      const chRes = await pool.request().input('id', sql.VarChar(20), chuHoID).query(`SELECT * FROM dbo.HOC_VIEN WHERE MaHV = @id`);
      const chuHo = chRes.recordset[0];

      const goiRes = await pool.request().input('maGoi', sql.VarChar(20), maGoi).query(`SELECT * FROM dbo.GOI_VE_TU_DO WHERE MaGoi = @maGoi`);
      if (!goiRes.recordset.length) return res.status(404).json({ error: 'Không tìm thấy gói Swim Pass.' });
      const goi = goiRes.recordset[0];

      const tienThucThu = tinhGiaSauUuDai(goi.DonGia, chuHo.HangThanhVien, 'VeTuDo');
      const validMaQL = await resolveMaQL(pool, null);

      if (phuongThucTT === 'ViTraTruoc') {
        if (!chuHo.DaKichHoatVi || Number(chuHo.SoDuVi || 0) < tienThucThu) {
          return res.status(400).json({ error: 'Ví trả trước chưa kích hoạt hoặc không đủ số dư. Bạn có thể chọn Chuyển khoản QR nhé!' });
        }
        const soDuMoi = Number(chuHo.SoDuVi) - tienThucThu;
        await pool.request().input('id', sql.VarChar(20), chuHoID).input('sd', sql.Decimal(18, 0), soDuMoi)
          .query(`UPDATE dbo.HOC_VIEN SET SoDuVi = @sd WHERE MaHV = @id`);
        await pool.request()
          .input('id', sql.VarChar(20), chuHoID).input('nguoiTieu', sql.VarChar(20), hv.MaHV)
          .input('soTien', sql.Decimal(18, 0), tienThucThu).input('sd', sql.Decimal(18, 0), soDuMoi)
          .input('moTa', sql.NVarChar(255), `Tự đăng ký thẻ ${goi.TenGoi}`)
          .input('maQL', sql.VarChar(20), validMaQL)
          .query(`INSERT INTO dbo.LICH_SU_GIAO_DICH_VI (MaHV, MaHVNguoiTieu, LoaiGD, SoTien, SoDuSauGD, MoTa, MaQL) VALUES (@id, @nguoiTieu, N'ChiTieu', @soTien, @sd, @moTa, @maQL)`);
      }

      const maThe = 'TB' + String(Date.now()).slice(-10);
      const chuTheID = goi.LaTheGiaDinh ? chuHoID : hv.MaHV;
      await pool.request()
        .input('maThe', sql.VarChar(20), maThe)
        .input('maHV', sql.VarChar(20), chuTheID)
        .input('maGoi', sql.VarChar(20), maGoi)
        .input('ngayHan', sql.Int, goi.ThoiHanNgay || 30)
        .input('soLuot', sql.Int, goi.SoLuot)
        .input('tien', sql.Decimal(18, 0), tienThucThu)
        .input('pt', sql.NVarChar(20), phuongThucTT)
        .input('maQL', sql.VarChar(20), validMaQL)
        .query(`
          INSERT INTO dbo.THE_BOI_KHACH_HANG (MaThe, MaHV, MaGoi, NgayHetHan, SoLuotBanDau, SoLuotConLai, TienThucThu, PhuongThucTT, TrangThai, MaQL)
          VALUES (@maThe, @maHV, @maGoi, DATEADD(DAY, @ngayHan, CAST(GETDATE() AS DATE)), @soLuot, @soLuot, @tien, @pt, N'DangHoatDong', @maQL)
        `);

      const kqDiem = await congDiemVaNangHang(pool, hv.MaHV, tienThucThu);
      res.json({
        message: `Đăng ký thành công ${goi.TenGoi} (${tienThucThu.toLocaleString('vi-VN')}đ)${kqDiem ? ` • +${kqDiem.diemCong} điểm tích lũy` : ''}!`,
        maThe,
        tienThucThu,
        tichDiem: kqDiem
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
// =========================================================================
  // 12. SỔ NHẬT KÝ GIAO DỊCH & VẬN HÀNH TỔNG HỢP (AUDIT TRAIL)
  // =========================================================================
  app.get('/api/veboi/nhat-ky-tong-hop', async (req, res) => {
    try {
      const pool = await poolPromise;
      await ensureAuditColumns(pool);

      const [theRes, psRes, viRes, phRes] = await Promise.all([
        // 1. Lịch sử bán thẻ bơi
        pool.request().query(`
          SELECT TOP 40 tb.MaThe, tb.NgayMua AS ThoiGian, ISNULL(gv.DonGia, 0) AS SoTien, tb.TrangThai,
                 gv.TenGoi, hv.HoTen, hv.SoDienThoai
          FROM dbo.THE_BOI_KHACH_HANG tb
          LEFT JOIN dbo.GOI_VE_TU_DO gv ON gv.MaGoi = tb.MaGoi
          LEFT JOIN dbo.HOC_VIEN hv ON hv.MaHV = tb.MaHV
          ORDER BY tb.NgayMua DESC
        `),
        // 2. Lịch sử mua nước / thuê đồ (gồm cả món đã hủy để đối soát)
        pool.request().query(`
          SELECT TOP 60 ps.MaPhatSinh, ps.ThoiGian, ps.TenDichVu, ps.SoLuong, ps.ThanhTien AS SoTien,
                 ps.DaThanhToanBangVi, ISNULL(ps.TrangThai, N'HopLe') AS TrangThai,
                 ps.ThoiGianHuy, ps.NguoiHuy,
                 p.MaTu, p.MaVongTayQR, p.TenKhachVangLai, hv.HoTen, hv.SoDienThoai
          FROM dbo.PHAT_SINH_PHIEN_BOI ps
          JOIN dbo.PHIEN_BOI p ON p.MaPhien = ps.MaPhien
          LEFT JOIN dbo.HOC_VIEN hv ON hv.MaHV = p.MaHV
          ORDER BY ps.ThoiGian DESC
        `),
        // 3. Lịch sử Nạp / Hoàn Ví trả trước
        pool.request().query(`
          SELECT TOP 40 ls.MaGD, ls.ThoiGian, ls.LoaiGD, ls.SoTien, ls.SoDuSauGD, ls.MoTa, ls.MaQL,
                 hv.HoTen, hv.SoDienThoai
          FROM dbo.LICH_SU_GIAO_DICH_VI ls
          LEFT JOIN dbo.HOC_VIEN hv ON hv.MaHV = ls.MaHV
          WHERE ls.LoaiGD IN (N'NapTien', N'HoanTien')
          ORDER BY ls.ThoiGian DESC
        `),
        // 4. Lịch sử phiên bơi (Check-out, mất khóa, quá giờ)
        pool.request().query(`
          SELECT TOP 80 p.MaPhien, ISNULL(p.GioRaThucTe, p.GioVao) AS ThoiGian, p.GioVao, p.GioRaThucTe,
                 p.MaTu, p.MaVongTayQR, p.TrangThai, p.TenKhachVangLai,
                 ISNULL(p.PhiQuaGio, 0) AS PhiQuaGio, ISNULL(p.PhiDenBu, 0) AS PhiDenBu,
                 0 AS TienVe,
                 0 AS PhiThueTu,
                 N'TienMat' AS PhuongThucTT,
                 p.MaThe AS MaThe,
                 ISNULL(p.DungLuotTang, 0) AS LuotTang,
                 hv.HoTen, hv.SoDienThoai
          FROM dbo.PHIEN_BOI p
          LEFT JOIN dbo.HOC_VIEN hv ON hv.MaHV = p.MaHV
          ORDER BY ISNULL(p.GioRaThucTe, p.GioVao) DESC
        `)
      ]);

      const logs = [];

      theRes.recordset.forEach(r => {
        const d = fixRowDates(r);
        logs.push({
          id: 'THE-' + d.MaThe,
          nhom: 'THE_VE',
          nhan: 'Bán thẻ bơi',
          thoiGian: d.ThoiGian,
          khach: d.HoTen || 'Hội viên',
          sdt: d.SoDienThoai || '',
          viTri: d.MaThe,
          noiDung: d.TenGoi || 'Gói thẻ bơi',
          phuongThuc: 'Tại quầy',
          soTien: Number(d.SoTien || 0),
          trangThai: 'HopLe'
        });
      });

      psRes.recordset.forEach(r => {
        const d = fixRowDates(r);
        const isHuy = d.TrangThai === 'DaHuy';
        logs.push({
          id: 'PS-' + d.MaPhatSinh,
          nhom: isHuy ? 'SU_CO' : 'BAN_CHEO',
          nhan: isHuy ? 'Hủy món bấm nhầm' : 'Mua nước / Thuê đồ',
          thoiGian: d.ThoiGian,
          khach: d.HoTen || d.TenKhachVangLai || 'Khách vãng lai',
          sdt: d.SoDienThoai || '',
          viTri: d.MaTu || d.MaVongTayQR || '',
          noiDung: `${d.TenDichVu} ×${d.SoLuong}${isHuy && d.NguoiHuy ? ` (NV ${d.NguoiHuy} thu hồi)` : ''}`,
          phuongThuc: d.DaThanhToanBangVi ? 'Ví trả trước' : 'Ghi sổ',
          soTien: Number(d.SoTien || 0),
          trangThai: isHuy ? 'DaHuy' : 'HopLe'
        });
      });

      viRes.recordset.forEach(r => {
        const d = fixRowDates(r);
        const isHoan = d.LoaiGD === 'HoanTien';
        logs.push({
          id: 'VI-' + d.MaGD,
          nhom: 'VI',
          nhan: isHoan ? 'Hoàn tiền Ví' : 'Nạp Ví trả trước',
          thoiGian: d.ThoiGian,
          khach: d.HoTen || 'Hội viên',
          sdt: d.SoDienThoai || '',
          viTri: d.MaQL ? `NV ${d.MaQL}` : 'Hệ thống',
          noiDung: d.MoTa || (isHoan ? 'Hoàn tiền vào ví' : 'Nạp tiền vào ví'),
          phuongThuc: 'Ví trả trước',
          soTien: Number(d.SoTien || 0),
          trangThai: isHoan ? 'HoanTien' : 'HopLe'
        });
      });

      phRes.recordset.forEach(r => {
        const d = fixRowDates(r);
        const phat = Number(d.PhiQuaGio || 0) + Number(d.PhiDenBu || 0);
        const tienVao = Number(d.TienVe || 0) + Number(d.PhiThueTu || 0);
        const isSuCo = d.TrangThai === 'MatKhoa' || phat > 0;
        const khongTu = !d.MaTu && (!d.MaVongTayQR || !/^VT/i.test(String(d.MaVongTayQR)));
        const mapPT = { TienMat: 'Tiền mặt', ChuyenKhoan: 'Chuyển khoản', ViTraTruoc: 'Ví trả trước' };
        const ptLabel = mapPT[d.PhuongThucTT] || 'Tại quầy';
        const tenKhach = d.HoTen || d.TenKhachVangLai || 'Khách vãng lai';

        if (khongTu || d.TrangThai === 'DangBoi' || tienVao > 0) {
          const nhanCI = khongTu
            ? (d.MaThe ? 'Quẹt thẻ (Không tủ)' : (d.LuotTang ? 'Lượt tặng (Không tủ)' : 'Check-in không tủ'))
            : (d.MaThe ? 'Quẹt thẻ & Mở tủ' : (d.LuotTang ? 'Lượt tặng & Mở tủ' : 'Check-in & Mở tủ'));
          const ndCI = khongTu
            ? (d.MaThe ? 'Quẹt thẻ bơi — Không thuê tủ' : (d.LuotTang ? 'Dùng lượt tặng — Không thuê tủ' : 'Vé lượt ngày — Không thuê tủ'))
            : ('Mở tủ ' + (d.MaTu || d.MaVongTayQR || '') + (d.MaThe ? ' (Thẻ bơi)' : (d.LuotTang ? ' (Lượt tặng)' : (tienVao > 0 ? ' (Vé lượt & Tủ)' : ''))));
          logs.push({
            id: 'CI-' + d.MaPhien,
            nhom: 'THE_VE',
            nhan: nhanCI,
            thoiGian: d.GioVao || d.ThoiGian,
            khach: tenKhach,
            sdt: d.SoDienThoai || '',
            viTri: khongTu ? 'Không thuê tủ' : (d.MaTu || d.MaVongTayQR || ''),
            noiDung: ndCI,
            phuongThuc: ptLabel,
            soTien: tienVao,
            trangThai: 'HopLe'
          });
        }

        if (d.TrangThai !== 'DangBoi') {
          logs.push({
            id: 'PH-' + d.MaPhien,
            nhom: isSuCo ? 'SU_CO' : 'THE_VE',
            nhan: d.TrangThai === 'MatKhoa' ? 'Mất khóa tủ' : (d.PhiQuaGio > 0 ? 'Phụ thu quá giờ' : 'Check-out tủ'),
            thoiGian: d.ThoiGian,
            khach: tenKhach,
            sdt: d.SoDienThoai || '',
            viTri: d.MaTu || d.MaVongTayQR || '',
            noiDung: d.TrangThai === 'MatKhoa'
              ? ('Báo mất khóa vòng ' + (d.MaTu || d.MaVongTayQR) + ' — chuyển tủ sang Bảo trì')
              : (d.PhiQuaGio > 0 ? ('Quá giờ bơi tiêu chuẩn (Phụ thu ' + d.PhiQuaGio.toLocaleString('vi-VN') + 'đ)') : 'Trả vòng & hoàn tất phiên bơi'),
            phuongThuc: isSuCo ? 'Cấn trừ cọc / Thu thêm' : 'Hoàn tất',
            soTien: phat,
            trangThai: isSuCo ? 'SuCo' : 'HopLe'
          });
        }
      });

      logs.sort((a, b) => new Date(b.thoiGian || 0) - new Date(a.thoiGian || 0));
      res.json(logs.slice(0, 100));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });



/*KN_HV_LIST_START*/
app.get('/api/veboi/hoi-vien', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const filter = String(req.query.filter || 'ALL').trim().toUpperCase();
      const pool = await poolPromise;
      const [hvRes, theRes, dkRes, pbRes] = await Promise.all([
        pool.request().query(`
          SELECT hv.MaHV, hv.HoTen, hv.SoDienThoai, hv.ChuHoID, hv.HanMucChiTieuNgay,
            ISNULL(ch.HangThanhVien, hv.HangThanhVien) AS HangThanhVien,
            ISNULL(ch.DiemTichLuy, hv.DiemTichLuy) AS DiemTichLuy,
            ISNULL(ch.DaKichHoatVi, hv.DaKichHoatVi) AS DaKichHoatVi,
            ISNULL(ch.SoDuVi, hv.SoDuVi) AS SoDuVi,
            ISNULL(ch.HoTen, hv.HoTen) AS TenChuHo
          FROM dbo.HOC_VIEN hv LEFT JOIN dbo.HOC_VIEN ch ON hv.ChuHoID = ch.MaHV
          ORDER BY hv.MaHV DESC`),
        pool.request().query(`
          SELECT t.MaThe, t.MaHV, t.MaGoi, g.TenGoi, t.NgayMua, t.NgayHetHan, t.SoLuotBanDau, t.SoLuotConLai, t.TrangThai
          FROM dbo.THE_BOI_KHACH_HANG t JOIN dbo.GOI_VE_TU_DO g ON t.MaGoi = g.MaGoi
          ORDER BY t.NgayMua DESC, t.MaThe DESC`),
        pool.request().query(`SELECT MaHV, COUNT(*) AS SoKhoa FROM dbo.PHIEU_DANG_KY WHERE MaHV IS NOT NULL GROUP BY MaHV`).catch(() => ({ recordset: [] })),
        pool.request().query(`SELECT MaHV, COUNT(*) AS SoPhien FROM dbo.PHIEN_BOI WHERE MaHV IS NOT NULL GROUP BY MaHV`).catch(() => ({ recordset: [] }))
      ]);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const cardMap = new Map(), dkMap = new Map(), pbMap = new Map();
      for (const r of (dkRes.recordset || [])) dkMap.set(r.MaHV, Number(r.SoKhoa || 0));
      for (const r of (pbRes.recordset || [])) pbMap.set(r.MaHV, Number(r.SoPhien || 0));
      for (const t of (theRes.recordset || [])) {
        const hh = t.NgayHetHan ? new Date(t.NgayHetHan) : null;
        if (hh) hh.setHours(23, 59, 59, 999);
        const conHan = !hh || hh >= today;
        const conLuot = t.SoLuotConLai === null || t.SoLuotConLai === undefined || Number(t.SoLuotConLai) > 0;
        if (String(t.TrangThai || '') !== 'DangHoatDong' || !conHan || !conLuot) continue;
        if (!cardMap.has(t.MaHV)) cardMap.set(t.MaHV, []);
        cardMap.get(t.MaHV).push({ MaThe: t.MaThe, MaGoi: t.MaGoi, TenGoi: t.TenGoi, SoLuotBanDau: t.SoLuotBanDau, SoLuotConLai: t.SoLuotConLai, NgayHetHan: t.NgayHetHan });
      }
      let items = (hvRes.recordset || []).map(hv => {
        const theList = cardMap.get(hv.MaHV) || [];
        const soKhoaHoc = dkMap.get(hv.MaHV) || 0, soPhienBoi = pbMap.get(hv.MaHV) || 0;
        const diem = Number(hv.DiemTichLuy || 0), coVi = !!hv.DaKichHoatVi;
        const laHocVienLop = soKhoaHoc > 0;
        const laBoiTuDo = theList.length > 0 || coVi || soPhienBoi > 0 || diem > 0;
        return {
          MaHV: hv.MaHV, HoTen: hv.HoTen || '', SoDienThoai: hv.SoDienThoai || '',
          ChuHoID: hv.ChuHoID || null, TenChuHo: hv.TenChuHo || hv.HoTen || '',
          HanMucChiTieuNgay: hv.HanMucChiTieuNgay || null, HangThanhVien: hv.HangThanhVien || 'ThanhVien',
          DiemTichLuy: diem, DaKichHoatVi: coVi, SoDuVi: Number(hv.SoDuVi || 0),
          soTheHoatDong: theList.length, theList, soKhoaHoc, soPhienBoi,
          laHocVienLop, laBoiTuDo, laTaiKhoanMoi: !laHocVienLop && !laBoiTuDo
        };
      });
      const stats = {
        total: items.length, coThe: items.filter(x => x.soTheHoatDong > 0).length,
        coVi: items.filter(x => x.DaKichHoatVi).length,
        coTheVi: items.filter(x => x.soTheHoatDong > 0 || x.DaKichHoatVi).length,
        hocVienLop: items.filter(x => x.laHocVienLop).length,
        boiTuDo: items.filter(x => x.laBoiTuDo).length,
        taiKhoanMoi: items.filter(x => x.laTaiKhoanMoi).length
      };
      items.sort((a, b) => {
        const sc = x => (x.soTheHoatDong > 0 ? 4 : 0) + (x.DaKichHoatVi ? 2 : 0) + (x.laBoiTuDo ? 1 : 0) + (x.laHocVienLop ? 0.5 : 0);
        return sc(b) !== sc(a) ? sc(b) - sc(a) : String(a.HoTen).localeCompare(String(b.HoTen), 'vi');
      });
      if (filter === 'CO_THE_VI') items = items.filter(x => x.soTheHoatDong > 0 || x.DaKichHoatVi);
      else if (filter === 'CO_THE') items = items.filter(x => x.soTheHoatDong > 0);
      else if (filter === 'CO_VI') items = items.filter(x => x.DaKichHoatVi);
      else if (filter === 'HOC_VIEN_LOP') items = items.filter(x => x.laHocVienLop);
      else if (filter === 'BOI_TU_DO') items = items.filter(x => x.laBoiTuDo);
      else if (filter === 'TAI_KHOAN_MOI') items = items.filter(x => x.laTaiKhoanMoi);
      else if (filter === 'CHUA_THE') items = items.filter(x => x.soTheHoatDong === 0);
      if (q) items = items.filter(x => (x.HoTen + ' ' + x.SoDienThoai + ' ' + x.MaHV).toLowerCase().includes(q));
      res.json({ ...stats, items });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });
/*KN_HV_LIST_END*/

/*KN_VI_HIST_ROUTE_START*/
app.get('/api/veboi/hoi-vien/:maHV/lich-su-vi', async (req, res) => {
    try {
      const maHV = String(req.params.maHV || '').trim();
      if (!maHV) return res.status(400).json({ error: 'Thiếu mã hội viên.' });
      const pool = await poolPromise;

      const hvRes = await pool.request()
        .input('maHV', sql.VarChar(20), maHV)
        .query(`SELECT MaHV, HoTen, SoDienThoai, ChuHoID, DaKichHoatVi, SoDuVi, HangThanhVien FROM dbo.HOC_VIEN WHERE MaHV = @maHV`);
      if (!hvRes.recordset.length) return res.status(404).json({ error: 'Không tìm thấy hội viên.' });

      const hv = hvRes.recordset[0];
      const chuHoID = hv.ChuHoID || hv.MaHV;

      const [chRes, sumRes, listRes] = await Promise.all([
        pool.request().input('id', sql.VarChar(20), chuHoID)
          .query(`SELECT MaHV, HoTen, SoDienThoai, DaKichHoatVi, SoDuVi, HangThanhVien FROM dbo.HOC_VIEN WHERE MaHV = @id`),
        pool.request().input('chuHoID', sql.VarChar(20), chuHoID).input('maHV', sql.VarChar(20), maHV)
          .query(`
            SELECT
              ISNULL(SUM(CASE WHEN LoaiGD = N'NapTien' THEN SoTien ELSE 0 END), 0) AS TongNap,
              ISNULL(SUM(CASE WHEN LoaiGD <> N'NapTien' THEN SoTien ELSE 0 END), 0) AS TongChi,
              COUNT(*) AS TongGD
            FROM dbo.LICH_SU_GIAO_DICH_VI
            WHERE MaHV = @chuHoID OR MaHVNguoiTieu = @maHV
          `),
        pool.request().input('chuHoID', sql.VarChar(20), chuHoID).input('maHV', sql.VarChar(20), maHV)
          .query(`
            SELECT TOP 150
              ls.*,
              nt.HoTen AS TenNguoiTieu
            FROM dbo.LICH_SU_GIAO_DICH_VI ls
            LEFT JOIN dbo.HOC_VIEN nt ON ls.MaHVNguoiTieu = nt.MaHV
            WHERE ls.MaHV = @chuHoID OR ls.MaHVNguoiTieu = @maHV
            ORDER BY ls.ThoiGian DESC
          `)
      ]);

      const chuHo = chRes.recordset[0] || hv;
      const tong = sumRes.recordset[0] || { TongNap: 0, TongChi: 0, TongGD: 0 };

      res.json({
        hocVien: {
          MaHV: hv.MaHV,
          HoTen: hv.HoTen,
          SoDienThoai: hv.SoDienThoai || '',
          ChuHoID: hv.ChuHoID || null,
          TenChuHo: chuHo.HoTen,
          DaKichHoatVi: !!chuHo.DaKichHoatVi,
          SoDuVi: Number(chuHo.SoDuVi || 0),
          HangThanhVien: chuHo.HangThanhVien || 'ThanhVien'
        },
        thongKe: {
          tongNap: Number(tong.TongNap || 0),
          tongChi: Number(tong.TongChi || 0),
          tongGD: Number(tong.TongGD || 0)
        },
        giaoDich: (listRes.recordset || []).map(fixRowDates)
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
/*KN_VI_HIST_ROUTE_END*/

/*KN_THE_HIST_ROUTE_START*/
app.get('/api/veboi/hoi-vien/:maHV/lich-su-the', async (req, res) => {
    try {
      const maHV = String(req.params.maHV || '').trim();
      if (!maHV) return res.status(400).json({ error: 'Thi\u1ebfu m\u00e3 h\u1ed9i vi\u00ean.' });
      const pool = await poolPromise;
      const hvRes = await pool.request().input('maHV', sql.VarChar(20), maHV)
        .query('SELECT MaHV, HoTen, SoDienThoai, ChuHoID, HangThanhVien FROM dbo.HOC_VIEN WHERE MaHV = @maHV');
      if (!hvRes.recordset.length) return res.status(404).json({ error: 'Kh\u00f4ng t\u00ecm th\u1ea5y h\u1ed9i vi\u00ean.' });
      const hv = hvRes.recordset[0];
      const chuHoID = hv.ChuHoID || hv.MaHV;
      const [theRes, phienRes] = await Promise.all([
        pool.request().input('maHV', sql.VarChar(20), maHV).input('chuHoID', sql.VarChar(20), chuHoID).query(`
          SELECT t.MaThe, t.MaHV, chu.HoTen AS TenChuThe, t.MaGoi, g.TenGoi, t.NgayMua, t.NgayHetHan,
                 t.SoLuotBanDau, t.SoLuotConLai, t.TienThucThu, t.PhuongThucTT, t.TrangThai, t.MaQL
          FROM dbo.THE_BOI_KHACH_HANG t
          JOIN dbo.GOI_VE_TU_DO g ON t.MaGoi = g.MaGoi
          LEFT JOIN dbo.HOC_VIEN chu ON t.MaHV = chu.MaHV
          WHERE t.MaHV = @maHV OR t.MaHV = @chuHoID
          ORDER BY t.NgayMua DESC, t.MaThe DESC
        `),
        pool.request().input('maHV', sql.VarChar(20), maHV).input('chuHoID', sql.VarChar(20), chuHoID).query(`
          SELECT TOP 200 pb.MaPhien, pb.MaThe, g.TenGoi, t.MaHV AS MaChuThe, chu.HoTen AS TenChuThe,
                 pb.MaHV AS MaHVBoi, hvBoi.HoTen AS HoTenHVBoi, pb.TenKhachVangLai,
                 pb.MaTu, pb.MaVongTayQR, pb.GioVao, pb.GioHanTra, pb.GioRaThucTe,
                 pb.PhiQuaGio, pb.PhiDenBu, pb.TrangThai, pb.MaQLVao
          FROM dbo.PHIEN_BOI pb
          JOIN dbo.THE_BOI_KHACH_HANG t ON pb.MaThe = t.MaThe
          JOIN dbo.GOI_VE_TU_DO g ON t.MaGoi = g.MaGoi
          LEFT JOIN dbo.HOC_VIEN hvBoi ON pb.MaHV = hvBoi.MaHV
          LEFT JOIN dbo.HOC_VIEN chu ON t.MaHV = chu.MaHV
          WHERE t.MaHV = @maHV OR t.MaHV = @chuHoID OR pb.MaHV = @maHV
          ORDER BY pb.GioVao DESC, pb.MaPhien DESC
        `)
      ]);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const danhSachThe = (theRes.recordset || []).map(raw => {
        const t = fixRowDates(raw);
        const hh = t.NgayHetHan ? new Date(t.NgayHetHan) : null;
        if (hh) hh.setHours(23, 59, 59, 999);
        const conHan = !hh || hh >= today;
        const conLuot = t.SoLuotConLai === null || t.SoLuotConLai === undefined || Number(t.SoLuotConLai) > 0;
        return { ...t, dangHoatDong: String(t.TrangThai || '') === 'DangHoatDong' && conHan && conLuot };
      });
      const lichSu = (phienRes.recordset || []).map(raw => {
        const r = fixRowDates(raw);
        const tenVL = String(r.TenKhachVangLai || '').trim();
        const tenND = tenVL || r.HoTenHVBoi || r.TenChuThe || 'Kh\u00e1ch s\u1eed d\u1ee5ng th\u1ebb';
        const laKhach = !!tenVL && (!r.HoTenHVBoi || tenVL.toLowerCase() !== String(r.HoTenHVBoi).trim().toLowerCase());
        return { ...r, TenNguoiSuDung: tenND, LaKhachDiCung: laKhach };
      });
      res.json({ hocVien: hv, danhSachThe, lichSu });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });
/*KN_THE_HIST_ROUTE_END*/
};
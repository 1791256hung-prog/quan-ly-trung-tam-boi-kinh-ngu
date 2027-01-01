USE QUANLY_BOILOI_KINHNGU;
GO

-- =====================================================================
-- 1. CẬP NHẬT RÀNG BUỘC VAI TRÒ BẢNG TAI_KHOAN (THÊM 'LeTan', DÙNG SQL ĐỘNG IDEMPOTENT)
-- =====================================================================
DECLARE @dropCkSql NVARCHAR(MAX) = N'';
SELECT @dropCkSql = @dropCkSql + N'ALTER TABLE dbo.TAI_KHOAN DROP CONSTRAINT ' + QUOTENAME(cc.name) + N';' + CHAR(13) + CHAR(10)
FROM sys.check_constraints cc
LEFT JOIN sys.columns c
  ON c.object_id = cc.parent_object_id
 AND c.column_id = cc.parent_column_id
WHERE cc.parent_object_id = OBJECT_ID(N'dbo.TAI_KHOAN')
  AND cc.name <> N'CK_TAI_KHOAN_VaiTro_V2'
  AND (c.name = N'VaiTro' OR cc.definition LIKE N'%VaiTro%');

IF LEN(@dropCkSql) > 0
    EXEC sp_executesql @dropCkSql;
GO
IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE parent_object_id = OBJECT_ID(N'dbo.TAI_KHOAN')
      AND name = N'CK_TAI_KHOAN_VaiTro_V2'
)
    ALTER TABLE dbo.TAI_KHOAN ADD CONSTRAINT CK_TAI_KHOAN_VaiTro_V2
        CHECK (VaiTro IN (N'QuanLy', N'LeTan', N'HLV', N'GiaoVien', N'HocVien'));
GO

-- Mở rộng ràng buộc NamSinh trên dbo.HOC_VIEN (tránh chặn năm sinh từ 2027 trở đi, dùng SQL động idempotent)
DECLARE @dropNsCkSql NVARCHAR(MAX) = N'';
SELECT @dropNsCkSql = @dropNsCkSql + N'ALTER TABLE dbo.HOC_VIEN DROP CONSTRAINT ' + QUOTENAME(cc.name) + N';' + CHAR(13) + CHAR(10)
FROM sys.check_constraints cc
LEFT JOIN sys.columns c
  ON c.object_id = cc.parent_object_id
 AND c.column_id = cc.parent_column_id
WHERE cc.parent_object_id = OBJECT_ID(N'dbo.HOC_VIEN')
  AND cc.name <> N'CK_HOC_VIEN_NamSinh'
  AND (c.name = N'NamSinh' OR cc.definition LIKE N'%NamSinh%');

IF LEN(@dropNsCkSql) > 0
    EXEC sp_executesql @dropNsCkSql;
GO
IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE parent_object_id = OBJECT_ID(N'dbo.HOC_VIEN')
      AND name = N'CK_HOC_VIEN_NamSinh'
)
    ALTER TABLE dbo.HOC_VIEN ADD CONSTRAINT CK_HOC_VIEN_NamSinh
        CHECK (NamSinh >= 1940 AND NamSinh <= 2100);
GO

-- =====================================================================
-- 2. MỞ RỘNG BẢNG HOC_VIEN THÀNH HỘI VIÊN / KHÁCH HÀNG & GIA ĐÌNH
-- =====================================================================
IF COL_LENGTH('HOC_VIEN', 'ChuHoID') IS NULL
    ALTER TABLE HOC_VIEN ADD ChuHoID VARCHAR(20) NULL REFERENCES HOC_VIEN(MaHV);

IF COL_LENGTH('HOC_VIEN', 'DiemTichLuy') IS NULL
    ALTER TABLE HOC_VIEN ADD DiemTichLuy INT NOT NULL CONSTRAINT DF_HV_Diem DEFAULT 0;

IF COL_LENGTH('HOC_VIEN', 'HangThanhVien') IS NULL
    ALTER TABLE HOC_VIEN ADD HangThanhVien NVARCHAR(20) NOT NULL CONSTRAINT DF_HV_Hang DEFAULT N'Chuan'
        CONSTRAINT CK_HV_HangThanhVien CHECK (HangThanhVien IN (N'Chuan', N'Bac', N'Vang', N'VIP'));

IF COL_LENGTH('HOC_VIEN', 'DaKichHoatVi') IS NULL
    ALTER TABLE HOC_VIEN ADD DaKichHoatVi BIT NOT NULL CONSTRAINT DF_HV_KichHoatVi DEFAULT 0;

IF COL_LENGTH('HOC_VIEN', 'SoDuVi') IS NULL
    ALTER TABLE HOC_VIEN ADD SoDuVi DECIMAL(18,0) NOT NULL CONSTRAINT DF_HV_SoDuVi DEFAULT 0
        CONSTRAINT CK_HV_SoDuVi CHECK (SoDuVi >= 0);

IF COL_LENGTH('HOC_VIEN', 'HanMucChiTieuNgay') IS NULL
    ALTER TABLE HOC_VIEN ADD HanMucChiTieuNgay DECIMAL(18,0) NULL;

IF COL_LENGTH('HOC_VIEN', 'CongNo') IS NULL
    ALTER TABLE HOC_VIEN ADD CongNo DECIMAL(18,0) NOT NULL CONSTRAINT DF_HV_CongNo DEFAULT 0;

IF COL_LENGTH('HOC_VIEN', 'LuotBoiTangConLai') IS NULL
    ALTER TABLE HOC_VIEN ADD LuotBoiTangConLai INT NOT NULL CONSTRAINT DF_HV_LuotTang DEFAULT 0;

IF COL_LENGTH('HOC_VIEN', 'ThangCongLuotTang') IS NULL
    ALTER TABLE HOC_VIEN ADD ThangCongLuotTang VARCHAR(7) NULL; -- Lưu 'YYYY-MM' tránh cộng trùng trong tháng
GO

-- =====================================================================
-- 3. BẢNG DANH MỤC 4 NHÓM VÉ (7 GÓI CỤ THỂ TẠI HUẾ)
-- =====================================================================
IF OBJECT_ID('GOI_VE_TU_DO', 'U') IS NULL
BEGIN
    CREATE TABLE GOI_VE_TU_DO (
        MaGoi VARCHAR(20) PRIMARY KEY,
        NhomVe NVARCHAR(30) NOT NULL CHECK (NhomVe IN (N'VeLuotNgay', N'ComboLuot', N'DinhKy', N'GiaDinh')),
        TenGoi NVARCHAR(100) NOT NULL,
        DonGia DECIMAL(18,0) NOT NULL CHECK (DonGia >= 0),
        SoLuot INT NULL,                         -- NULL = Không giới hạn lượt (Thẻ định kỳ)
        ThoiHanNgay INT NOT NULL CHECK (ThoiHanNgay > 0),
        SoNgayBaoLuuToiDa INT NOT NULL DEFAULT 0,
        LaTheGiaDinh BIT NOT NULL DEFAULT 0,
        TrangThai NVARCHAR(20) NOT NULL DEFAULT N'DangBan'
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM GOI_VE_TU_DO WHERE MaGoi = 'VE_TREEM')
INSERT INTO GOI_VE_TU_DO (MaGoi, NhomVe, TenGoi, DonGia, SoLuot, ThoiHanNgay, SoNgayBaoLuuToiDa, LaTheGiaDinh) VALUES
('VE_TREEM', N'VeLuotNgay', N'Vé lượt Trẻ em (< 1m3)',         35000,   1,    1,   0, 0),
('VE_NGUOILON', N'VeLuotNgay', N'Vé lượt Người lớn',           50000,   1,    1,   0, 0),
('CB_10LUOT', N'ComboLuot', N'Gói 10 lượt linh hoạt',          400000,  10,   60,  0, 0),
('CB_30LUOT', N'ComboLuot', N'Gói 30 lượt linh hoạt',          1050000, 30,   120, 0, 0),
('THANG_1', N'DinhKy',      N'Thẻ Tháng cá nhân (30 ngày)',    700000,  NULL, 30,  0, 0),
('MUAHE_3', N'DinhKy',      N'Thẻ Mùa hè (3 tháng)',           1800000, NULL, 90,  15, 0),
('GD_30LUOT', N'GiaDinh',   N'Thẻ 30 lượt Dùng Chung Cả Nhà',  1150000, 30,   120, 0, 1);
GO

-- =====================================================================
-- 4. BẢNG THẺ BƠI KHÁCH HÀNG ĐÃ MUA (DÙNG DUYỆT TRỪ LƯỢT TẠI QUẦY)
-- =====================================================================
IF OBJECT_ID('THE_BOI_KHACH_HANG', 'U') IS NULL
BEGIN
    CREATE TABLE THE_BOI_KHACH_HANG (
        MaThe VARCHAR(20) PRIMARY KEY,           -- VD: TB20261230001
        MaHV VARCHAR(20) NOT NULL REFERENCES HOC_VIEN(MaHV), -- Nếu Thẻ Gia đình -> trỏ về Chủ hộ
        MaGoi VARCHAR(20) NOT NULL REFERENCES GOI_VE_TU_DO(MaGoi),
        NgayMua DATETIME NOT NULL DEFAULT GETDATE(),
        NgayHetHan DATE NOT NULL,
        SoLuotBanDau INT NULL,
        SoLuotConLai INT NULL,
        SoNgayBaoLuuDaDung INT NOT NULL DEFAULT 0,
        NgayBatDauBaoLuu DATE NULL,
        TienThucThu DECIMAL(18,0) NOT NULL DEFAULT 0,
        PhuongThucTT NVARCHAR(20) NOT NULL DEFAULT N'TienMat', -- TienMat | ChuyenKhoan | ViTraTruoc
        TrangThai NVARCHAR(20) NOT NULL DEFAULT N'DangHoatDong'
            CHECK (TrangThai IN (N'DangHoatDong', N'HetLuot', N'HetHan', N'DangBaoLuu')),
        MaQL VARCHAR(20) NULL REFERENCES QUAN_LY(MaQL)
    );
END
GO

-- =====================================================================
-- 5. BẢNG TỦ ĐỒ (80 TỦ: M01-M40 NAM, F01-F40 NỮ)
-- =====================================================================
IF OBJECT_ID('TU_DO', 'U') IS NULL
BEGIN
    CREATE TABLE TU_DO (
        MaTu VARCHAR(10) PRIMARY KEY,
        KhuVuc NVARCHAR(10) NOT NULL CHECK (KhuVuc IN (N'Nam', N'Nu')),
        TrangThai NVARCHAR(20) NOT NULL DEFAULT N'Trong'
            CHECK (TrangThai IN (N'Trong', N'DangSuDung', N'BaoTri')),
        GhiChuBaoTri NVARCHAR(255) NULL
    );
END
GO

DECLARE @i INT = 1;
WHILE @i <= 40
BEGIN
    DECLARE @mCode VARCHAR(10) = 'M' + RIGHT('0' + CAST(@i AS VARCHAR), 2);
    DECLARE @fCode VARCHAR(10) = 'F' + RIGHT('0' + CAST(@i AS VARCHAR), 2);
    IF NOT EXISTS (SELECT 1 FROM TU_DO WHERE MaTu = @mCode)
        INSERT INTO TU_DO (MaTu, KhuVuc) VALUES (@mCode, N'Nam');
    IF NOT EXISTS (SELECT 1 FROM TU_DO WHERE MaTu = @fCode)
        INSERT INTO TU_DO (MaTu, KhuVuc) VALUES (@fCode, N'Nu');
    SET @i = @i + 1;
END;
GO

-- =====================================================================
-- 6. BẢNG PHIÊN BƠI & VÒNG TAY QR (CHECK-IN / CHECK-OUT / CỌC 50K)
-- =====================================================================
IF OBJECT_ID('PHIEN_BOI', 'U') IS NULL
BEGIN
    CREATE TABLE PHIEN_BOI (
        MaPhien INT IDENTITY(1,1) PRIMARY KEY,
        MaVongTayQR VARCHAR(20) NOT NULL,        -- Trùng MaTu ('M14','F08') hoặc vòng trơn ('VT-01'..'VT-20')
        MaTu VARCHAR(10) NULL REFERENCES TU_DO(MaTu), -- NULL nếu dùng vòng trơn không thuê tủ
        MaHV VARCHAR(20) NULL REFERENCES HOC_VIEN(MaHV), -- NULL = Khách vãng lai
        TenKhachVangLai NVARCHAR(100) NULL,
        MaThe VARCHAR(20) NULL REFERENCES THE_BOI_KHACH_HANG(MaThe), -- NULL nếu mua vé lẻ hoặc dùng lượt tặng
        MaGoiVeLe VARCHAR(20) NULL REFERENCES GOI_VE_TU_DO(MaGoi),   -- 'VE_TREEM' hoặc 'VE_NGUOILON'
        DungLuotTang BIT NOT NULL DEFAULT 0,
        GioVao DATETIME NOT NULL DEFAULT GETDATE(),
        GioHanTra DATETIME NOT NULL,             -- +2h (Chuẩn/Lẻ) hoặc +2.5h (Bạc trở lên)
        GioRaThucTe DATETIME NULL,
        TienVe DECIMAL(18,0) NOT NULL DEFAULT 0,
        PhiThueTu DECIMAL(18,0) NOT NULL DEFAULT 0,
        TienCoc DECIMAL(18,0) NOT NULL DEFAULT 0,      -- Quỹ cọc tạm giữ (50.000 hoặc 0)
        PhiQuaGio DECIMAL(18,0) NOT NULL DEFAULT 0,
        PhiDenBu DECIMAL(18,0) NOT NULL DEFAULT 0,
        PhuongThucTTVao NVARCHAR(20) NOT NULL DEFAULT N'TienMat',
        PhuongThucTTRa NVARCHAR(20) NULL,
        TrangThai NVARCHAR(20) NOT NULL DEFAULT N'DangBoi'
            CHECK (TrangThai IN (N'DangBoi', N'HoanTat', N'MatKhoa', N'ChotNo')),
        MaQLVao VARCHAR(20) NULL REFERENCES QUAN_LY(MaQL),
        MaQLRa VARCHAR(20) NULL REFERENCES QUAN_LY(MaQL),
        GhiChu NVARCHAR(300) NULL
    );
END
GO

-- =====================================================================
-- 7. BẢNG PHÁT SINH TRONG PHIÊN BƠI (BÁN CHÉO CĂNG-TIN / THUÊ ĐỒ)
-- =====================================================================
IF OBJECT_ID('PHAT_SINH_PHIEN_BOI', 'U') IS NULL
BEGIN
    CREATE TABLE PHAT_SINH_PHIEN_BOI (
        MaPhatSinh INT IDENTITY(1,1) PRIMARY KEY,
        MaPhien INT NOT NULL REFERENCES PHIEN_BOI(MaPhien),
        MaDungCu VARCHAR(20) NULL REFERENCES DUNG_CU_KHO(MaDungCu), -- Liên kết kho nếu bán đồ trong DUNG_CU_KHO
        TenDichVu NVARCHAR(100) NOT NULL,
        LoaiDichVu NVARCHAR(20) NOT NULL CHECK (LoaiDichVu IN (N'NuocUong', N'ThueDo', N'MuaDo')),
        SoLuong INT NOT NULL DEFAULT 1 CHECK (SoLuong > 0),
        DonGia DECIMAL(18,0) NOT NULL CHECK (DonGia >= 0),
        ThanhTien DECIMAL(18,0) NOT NULL CHECK (ThanhTien >= 0),
        DaThanhToanBangVi BIT NOT NULL DEFAULT 0, -- 1 = Đã trừ Ví ngay; 0 = Ghi sổ chốt lúc Check-out
        ThoiGian DATETIME NOT NULL DEFAULT GETDATE()
    );
END
GO

-- =====================================================================
-- 8. BẢNG LỊCH SỬ GIAO DỊCH VÍ TRẢ TRƯỚC (ĐỐI SOÁT DÒNG TIỀN)
-- =====================================================================
IF OBJECT_ID('LICH_SU_GIAO_DICH_VI', 'U') IS NULL
BEGIN
    CREATE TABLE LICH_SU_GIAO_DICH_VI (
        MaGD INT IDENTITY(1,1) PRIMARY KEY,
        MaHV VARCHAR(20) NOT NULL REFERENCES HOC_VIEN(MaHV), -- Luôn trỏ về Chủ hộ nếu là Gia đình
        MaHVNguoiTieu VARCHAR(20) NULL REFERENCES HOC_VIEN(MaHV), -- Ghi rõ bé nào vừa quét mua nước
        LoaiGD NVARCHAR(20) NOT NULL CHECK (LoaiGD IN (N'NapTien', N'ChiTieu', N'PhatMatKhoa', N'HoanTien')),
        SoTien DECIMAL(18,0) NOT NULL CHECK (SoTien > 0),
        SoDuSauGD DECIMAL(18,0) NOT NULL,
        PhuongThuc NVARCHAR(20) NULL,            -- TienMat | ChuyenKhoan (khi NapTien/HoanTien)
        MoTa NVARCHAR(255) NULL,
        MaQL VARCHAR(20) NULL REFERENCES QUAN_LY(MaQL),
        ThoiGian DATETIME NOT NULL DEFAULT GETDATE()
    );
END
GO

PRINT N'Nâng cấp CSDL QUANLY_BOILOI_KINHNGU thành công!';
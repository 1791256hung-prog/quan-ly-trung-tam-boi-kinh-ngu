USE [QUANLY_BOILOI_KINHNGU];
GO

-- ============================================================================
-- PHẦN 1: BỔ SUNG CÁC CỘT MỚI CHO CÁC BẢNG HIỆN CÓ (AN TOÀN KHI CHẠY LẠI)
-- ============================================================================

-- 1.1. Bảng DUNG_CU_KHO: thêm cột GiaNhap
IF COL_LENGTH('dbo.DUNG_CU_KHO', 'GiaNhap') IS NULL
BEGIN
    ALTER TABLE dbo.DUNG_CU_KHO
    ADD GiaNhap DECIMAL(18, 0) NOT NULL
        CONSTRAINT DF_DUNG_CU_KHO_GiaNhap DEFAULT (0);
END
GO

-- 1.2. Bảng CHI_TIET_XUAT_KHO: thêm cột GiaVon
IF COL_LENGTH('dbo.CHI_TIET_XUAT_KHO', 'GiaVon') IS NULL
BEGIN
    ALTER TABLE dbo.CHI_TIET_XUAT_KHO
    ADD GiaVon DECIMAL(18, 0) NOT NULL
        CONSTRAINT DF_CT_XUAT_GiaVon DEFAULT (0);
END
GO

-- 1.3. Bảng PHIEU_XUAT_KHO: thêm cột TrangThai (HoanThanh / Huy)
IF COL_LENGTH('dbo.PHIEU_XUAT_KHO', 'TrangThai') IS NULL
BEGIN
    ALTER TABLE dbo.PHIEU_XUAT_KHO
    ADD TrangThai NVARCHAR(20) NULL
        CONSTRAINT DF_PHIEU_XUAT_KHO_TrangThai DEFAULT N'HoanThanh';
END
GO

-- 1.4. Bảng DANH_GIA_HLV: thêm các cột mở rộng & hiển thị trang chủ
IF COL_LENGTH('dbo.DANH_GIA_HLV', 'MaHV') IS NULL
    ALTER TABLE dbo.DANH_GIA_HLV ADD MaHV VARCHAR(20) NULL;
IF COL_LENGTH('dbo.DANH_GIA_HLV', 'MaLop') IS NULL
    ALTER TABLE dbo.DANH_GIA_HLV ADD MaLop VARCHAR(20) NULL;
IF COL_LENGTH('dbo.DANH_GIA_HLV', 'SaoTanTam') IS NULL
    ALTER TABLE dbo.DANH_GIA_HLV ADD SaoTanTam TINYINT NULL;
IF COL_LENGTH('dbo.DANH_GIA_HLV', 'SaoDeHieu') IS NULL
    ALTER TABLE dbo.DANH_GIA_HLV ADD SaoDeHieu TINYINT NULL;
IF COL_LENGTH('dbo.DANH_GIA_HLV', 'SaoAnToan') IS NULL
    ALTER TABLE dbo.DANH_GIA_HLV ADD SaoAnToan TINYINT NULL;
IF COL_LENGTH('dbo.DANH_GIA_HLV', 'NgayCapNhat') IS NULL
    ALTER TABLE dbo.DANH_GIA_HLV ADD NgayCapNhat DATETIME NULL;
IF COL_LENGTH('dbo.DANH_GIA_HLV', 'HienThiTrangChu') IS NULL
BEGIN
    ALTER TABLE dbo.DANH_GIA_HLV
    ADD HienThiTrangChu BIT NOT NULL
        CONSTRAINT DF_DANH_GIA_HLV_HienThiTrangChu DEFAULT (1);
END
GO

-- 1.5. Bảng GIAO_VIEN: thêm cột Email
IF COL_LENGTH('dbo.GIAO_VIEN', 'Email') IS NULL
BEGIN
    ALTER TABLE dbo.GIAO_VIEN
    ADD Email VARCHAR(100) NULL;
END
GO

-- 1.6. Bảng QUAN_LY: thêm cột Email
IF COL_LENGTH('dbo.QUAN_LY', 'Email') IS NULL
BEGIN
    ALTER TABLE dbo.QUAN_LY
    ADD Email VARCHAR(100) NULL;
END
GO

-- 1.7. Bảng PHIEU_HOC_BU: mở rộng ràng buộc CHECK cột TrangThaiBu (tự dò và gỡ CHECK cũ bằng SQL động)
DECLARE @sqlDropCheck NVARCHAR(MAX) = N'';

SELECT @sqlDropCheck = @sqlDropCheck
    + N'ALTER TABLE dbo.PHIEU_HOC_BU DROP CONSTRAINT ' + QUOTENAME(cc.name) + N';' + CHAR(13) + CHAR(10)
FROM sys.check_constraints cc
LEFT JOIN sys.columns c
    ON cc.parent_object_id = c.object_id
   AND cc.parent_column_id = c.column_id
WHERE cc.parent_object_id = OBJECT_ID(N'dbo.PHIEU_HOC_BU')
  AND (c.name = N'TrangThaiBu' OR cc.definition LIKE N'%TrangThaiBu%');

IF LEN(@sqlDropCheck) > 0
    EXEC sp_executesql @sqlDropCheck;

ALTER TABLE dbo.PHIEU_HOC_BU
ADD CONSTRAINT CK_PHIEU_HOC_BU_TrangThaiBu
    CHECK (TrangThaiBu IN (N'ChoDuyet', N'DaXepLich', N'DaDiemDanh', N'TuChoi', N'Huy'));
GO

-- 1.8. Bảng DIEM_DANH: thêm cột GhiChuKyNang (phục vụ ghi chú kỹ năng từng buổi ở Đợt 3)
IF COL_LENGTH('dbo.DIEM_DANH', 'GhiChuKyNang') IS NULL
BEGIN
    ALTER TABLE dbo.DIEM_DANH
    ADD GhiChuKyNang NVARCHAR(500) NULL;
END
GO

-- 1.9. Bảng PHIEU_DANG_KY: thêm DEFAULT N'DangHoc' cho cột TrangThaiKhoaHoc (nếu chưa có)
IF NOT EXISTS (
    SELECT 1
    FROM sys.default_constraints dc
    JOIN sys.columns c
      ON dc.parent_object_id = c.object_id
     AND dc.parent_column_id = c.column_id
    WHERE dc.parent_object_id = OBJECT_ID(N'dbo.PHIEU_DANG_KY')
      AND c.name = N'TrangThaiKhoaHoc'
)
BEGIN
    ALTER TABLE dbo.PHIEU_DANG_KY
    ADD CONSTRAINT DF_PHIEU_DANG_KY_TrangThaiKhoaHoc
        DEFAULT N'DangHoc' FOR TrangThaiKhoaHoc;
END
GO

-- ============================================================================
-- PHẦN 2: TẠO CÁC BẢNG NGHIỆP VỤ BỔ SUNG (LICH_SU_CHUYEN_LOP, PHAN_HOI_TRUNG_TAM)
-- ============================================================================

-- 2.1. Bảng LICH_SU_CHUYEN_LOP (lưu lịch sử chuyển lẻ / gộp lớp của học viên)
IF OBJECT_ID('dbo.LICH_SU_CHUYEN_LOP', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.LICH_SU_CHUYEN_LOP (
        MaChuyen    INT IDENTITY(1,1) NOT NULL,
        MaPhieuDK   VARCHAR(20)       NOT NULL,
        MaLopCu     VARCHAR(20)       NOT NULL,
        MaLopMoi    VARCHAR(20)       NOT NULL,
        LoaiThaoTac NVARCHAR(30)      NOT NULL
            CONSTRAINT DF_LichSuChuyenLop_LoaiThaoTac DEFAULT N'ChuyenLe',
        LyDo        NVARCHAR(300)     NULL,
        MaQL        VARCHAR(20)       NULL,
        NgayChuyen  DATETIME          NOT NULL
            CONSTRAINT DF_LichSuChuyenLop_NgayChuyen DEFAULT (GETDATE()),
        CONSTRAINT PK_LichSuChuyenLop PRIMARY KEY CLUSTERED (MaChuyen ASC),
        CONSTRAINT FK_LichSuChuyenLop_PhieuDK FOREIGN KEY (MaPhieuDK) REFERENCES dbo.PHIEU_DANG_KY (MaPhieuDK),
        CONSTRAINT FK_LichSuChuyenLop_LopCu   FOREIGN KEY (MaLopCu)   REFERENCES dbo.LOP_HOC (MaLop),
        CONSTRAINT FK_LichSuChuyenLop_LopMoi  FOREIGN KEY (MaLopMoi)  REFERENCES dbo.LOP_HOC (MaLop),
        CONSTRAINT FK_LichSuChuyenLop_QuanLy  FOREIGN KEY (MaQL)      REFERENCES dbo.QUAN_LY (MaQL)
    );
END
GO

-- 2.2. Bảng PHAN_HOI_TRUNG_TAM (học viên / phụ huynh gửi góp ý, phản hồi cho quản lý)
IF OBJECT_ID('dbo.PHAN_HOI_TRUNG_TAM', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.PHAN_HOI_TRUNG_TAM (
        MaPhanHoi     INT IDENTITY(1,1) NOT NULL,
        MaHV          VARCHAR(20)       NOT NULL,
        MaPhieuDK     VARCHAR(20)       NULL,
        MaLop         VARCHAR(20)       NULL,
        MaGV          VARCHAR(20)       NULL,
        LoaiPhanHoi   NVARCHAR(60)      NOT NULL,
        TieuDe        NVARCHAR(150)     NOT NULL,
        NoiDung       NVARCHAR(1000)    NOT NULL,
        TrangThai     NVARCHAR(30)      NOT NULL
            CONSTRAINT DF_PHAN_HOI_TRUNG_TAM_TrangThai DEFAULT N'MoiGui',
        PhanHoiQuanLy NVARCHAR(1000)    NULL,
        MaQL          VARCHAR(20)       NULL,
        NgayGui       DATETIME          NOT NULL
            CONSTRAINT DF_PHAN_HOI_TRUNG_TAM_NgayGui DEFAULT (GETDATE()),
        NgayXuLy      DATETIME          NULL,
        CONSTRAINT PK_PhanHoiTrungTam PRIMARY KEY CLUSTERED (MaPhanHoi ASC),
        CONSTRAINT FK_PH_HocVien  FOREIGN KEY (MaHV)      REFERENCES dbo.HOC_VIEN (MaHV),
        CONSTRAINT FK_PH_PhieuDK  FOREIGN KEY (MaPhieuDK) REFERENCES dbo.PHIEU_DANG_KY (MaPhieuDK),
        CONSTRAINT FK_PH_LopHoc   FOREIGN KEY (MaLop)     REFERENCES dbo.LOP_HOC (MaLop),
        CONSTRAINT FK_PH_GiaoVien FOREIGN KEY (MaGV)      REFERENCES dbo.GIAO_VIEN (MaGV),
        CONSTRAINT FK_PH_QuanLy   FOREIGN KEY (MaQL)      REFERENCES dbo.QUAN_LY (MaQL)
    );
END
GO

-- ============================================================================
-- PHẦN 3: TRIGGERS TỰ ĐỘNG ĐỒNG BỘ TỒN KHO (NHẬP KHO / XUẤT KHO / PHÁT QUÀ)
-- ============================================================================

-- 3.1. Trigger tự động CỘNG tồn kho khi nhập
CREATE OR ALTER TRIGGER dbo.TRG_NHAP_KHO_CONG_TON
ON dbo.CHI_TIET_NHAP_KHO
AFTER INSERT
AS
BEGIN
    UPDATE dc
    SET dc.SoLuongTon = ISNULL(dc.SoLuongTon, 0) + i.TongSL
    FROM dbo.DUNG_CU_KHO dc
    JOIN (SELECT MaDungCu, SUM(SoLuong) AS TongSL FROM inserted GROUP BY MaDungCu) i
      ON dc.MaDungCu = i.MaDungCu;
END;
GO

-- 3.2. Trigger tự động KIỂM TRA & TRỪ tồn kho khi xuất (chặn xuất âm)
CREATE OR ALTER TRIGGER dbo.TRG_XUAT_KHO_TRU_TON
ON dbo.CHI_TIET_XUAT_KHO
AFTER INSERT
AS
BEGIN
    IF EXISTS (
        SELECT 1
        FROM dbo.DUNG_CU_KHO dc
        JOIN (SELECT MaDungCu, SUM(SoLuong) AS TongSL FROM inserted GROUP BY MaDungCu) i
          ON dc.MaDungCu = i.MaDungCu
        WHERE ISNULL(dc.SoLuongTon, 0) < i.TongSL
    )
    BEGIN
        RAISERROR(N'Không đủ số lượng tồn kho để xuất!', 16, 1);
        ROLLBACK TRANSACTION;
        RETURN;
    END

    UPDATE dc
    SET dc.SoLuongTon = dc.SoLuongTon - i.TongSL
    FROM dbo.DUNG_CU_KHO dc
    JOIN (SELECT MaDungCu, SUM(SoLuong) AS TongSL FROM inserted GROUP BY MaDungCu) i
      ON dc.MaDungCu = i.MaDungCu;
END;
GO

-- 3.3. Trigger tự động CẬP NHẬT tồn kho khi phát / hủy / xóa quà tặng ưu đãi
CREATE OR ALTER TRIGGER dbo.TRG_PHAT_QUA_TANG_TONKHO
ON dbo.PHAT_QUA_TANG
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @TongBienDong TABLE (
        MaDungCu    VARCHAR(20) PRIMARY KEY,
        TongThayDoi INT NOT NULL
    );

    -- + Hoàn kho khi xóa hoặc rời trạng thái 'DaPhat' (vd: DaPhat -> Huy)
    -- - Trừ kho khi thêm mới hoặc chuyển sang trạng thái 'DaPhat'
    INSERT INTO @TongBienDong (MaDungCu, TongThayDoi)
    SELECT MaDungCu, SUM(ThayDoi)
    FROM (
        SELECT MaDungCu, SoLuongPhat AS ThayDoi
        FROM deleted
        WHERE TrangThai = N'DaPhat'

        UNION ALL

        SELECT MaDungCu, -SoLuongPhat AS ThayDoi
        FROM inserted
        WHERE TrangThai = N'DaPhat'
    ) AS BienDong
    GROUP BY MaDungCu
    HAVING SUM(ThayDoi) <> 0;

    IF NOT EXISTS (SELECT 1 FROM @TongBienDong)
        RETURN;

    -- Kiểm tra nếu có dụng cụ nào bị âm tồn kho -> Hủy giao dịch
    IF EXISTS (
        SELECT 1
        FROM dbo.DUNG_CU_KHO dc
        JOIN @TongBienDong t ON dc.MaDungCu = t.MaDungCu
        WHERE dc.SoLuongTon + t.TongThayDoi < 0
    )
    BEGIN
        RAISERROR(N'Không đủ số lượng tồn kho trong DUNG_CU_KHO để phát quà!', 16, 1);
        ROLLBACK TRANSACTION;
        RETURN;
    END

    -- Cập nhật tồn kho tự động
    UPDATE dc
    SET dc.SoLuongTon = dc.SoLuongTon + t.TongThayDoi
    FROM dbo.DUNG_CU_KHO dc
    JOIN @TongBienDong t ON dc.MaDungCu = t.MaDungCu;
END;
GO

-- ============================================================================
-- PHẦN 4: CHUẨN HÓA & BỔ SUNG DỮ LIỆU MẪU
-- ============================================================================

-- 4.1. Điền đủ 3 điểm thành phần cho các phiếu đánh giá cũ đang bị NULL (khớp với SoSao)
UPDATE dbo.DANH_GIA_HLV
SET
    SaoTanTam = ISNULL(SaoTanTam, SoSao),
    SaoDeHieu = ISNULL(SaoDeHieu, SoSao),
    SaoAnToan = ISNULL(SaoAnToan, SoSao)
WHERE SaoTanTam IS NULL OR SaoDeHieu IS NULL OR SaoAnToan IS NULL;
GO

-- 4.2. Gán lại MaHV, MaPhieuDK, MaLop thật theo đúng HLV (không trùng phiếu đã đánh giá)
;WITH NullDG AS (
    SELECT
        MaDanhGia,
        MaGV,
        ROW_NUMBER() OVER (PARTITION BY MaGV ORDER BY MaDanhGia) AS rn
    FROM dbo.DANH_GIA_HLV
    WHERE MaHV IS NULL OR MaPhieuDK IS NULL OR MaLop IS NULL
),
AvailablePDK AS (
    SELECT
        p.MaPhieuDK,
        p.MaHV,
        p.MaLop,
        l.MaGV,
        ROW_NUMBER() OVER (PARTITION BY l.MaGV ORDER BY p.MaPhieuDK DESC) AS rn
    FROM dbo.PHIEU_DANG_KY p
    JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
    WHERE p.MaHV IS NOT NULL
      AND p.MaPhieuDK NOT IN (
          SELECT MaPhieuDK FROM dbo.DANH_GIA_HLV WHERE MaPhieuDK IS NOT NULL
      )
)
UPDATE dg
SET
    dg.MaHV      = a.MaHV,
    dg.MaPhieuDK = a.MaPhieuDK,
    dg.MaLop     = a.MaLop
FROM dbo.DANH_GIA_HLV dg
JOIN NullDG n       ON dg.MaDanhGia = n.MaDanhGia
JOIN AvailablePDK a ON n.MaGV = a.MaGV AND n.rn = a.rn;
GO

-- 4.3. Gán trạng thái mặc định cho các phiếu xuất kho cũ
UPDATE dbo.PHIEU_XUAT_KHO
SET TrangThai = N'HoanThanh'
WHERE TrangThai IS NULL;
GO

-- 4.4. Thêm dụng cụ Chân vịt tập bơi vào khu Hỗ trợ học bơi
IF NOT EXISTS (SELECT 1 FROM dbo.DUNG_CU_KHO WHERE MaDungCu = 'DC_HT03')
BEGIN
    INSERT INTO dbo.DUNG_CU_KHO
        (MaDungCu, TenDungCu, SoLuongTon, DonViTinh, LoaiDungCu, GiaBan, GiaNhap)
    VALUES
        ('DC_HT03', N'Chân vịt tập bơi', 15, N'Đôi', N'HoTroHocBoi', 0, 180000);
END
GO

-- ============================================================================
-- PHẦN 5: VÁ DỮ LIỆU THEO BÁO CÁO KIỂM THỬ NGÀY 29/12/2026 (IDEMPOTENT)
-- Lưu ý: Không tạo bản ghi điểm danh giả cho PDK42, PDK45, PDK59.
-- ============================================================================

-- 5.1. Chuẩn hóa các phiếu DaDuyet có TrangThaiKhoaHoc IS NULL sang N'DangHoc'
UPDATE dbo.PHIEU_DANG_KY
SET TrangThaiKhoaHoc = N'DangHoc'
WHERE TrangThaiDuyet = N'DaDuyet'
  AND TrangThaiKhoaHoc IS NULL;
GO

-- 5.2. Chuẩn hóa LoaiBuoi trong dbo.DIEM_DANH cho dữ liệu cũ
-- 5.2a. 6 lượt Học bổ sung 16+ của GV02 (HV48/HV49/HV50) & buổi 16/15 của PDK46 (MaDiemDanh = 16) -> N'BoSung'
UPDATE dbo.DIEM_DANH
SET LoaiBuoi = N'BoSung'
WHERE MaDiemDanh IN (16, 2005, 2006, 2007, 2011, 2012, 2013)
  AND ISNULL(LoaiBuoi, N'ChinhKhoa') = N'ChinhKhoa';
GO

-- 5.2b. Các lượt điểm danh khớp PHIEU_HOC_BU (như PHB03, PHB04) -> N'HocBu'
UPDATE d
SET d.LoaiBuoi = N'HocBu'
FROM dbo.DIEM_DANH d
JOIN dbo.PHIEU_HOC_BU hb
  ON d.MaPhieuDK = hb.MaPhieuDK
 AND CAST(d.NgayDiemDanh AS DATE) = CAST(hb.NgayHocBu AS DATE)
WHERE hb.TrangThaiBu NOT IN (N'Huy', N'TuChoi')
  AND ISNULL(d.LoaiBuoi, N'ChinhKhoa') = N'ChinhKhoa';
GO

-- 5.3. Đồng bộ SiSoHienTai và TrangThaiLop trong dbo.LOP_HOC theo thực tế chưa tốt nghiệp
-- (Sửa LOP01: 7 -> 6, LOP08: 3 -> 2 & DaDay -> DangMo; giữ nguyên các lớp đã khớp)
UPDATE l
SET
    l.SiSoHienTai = (
        SELECT COUNT(*)
        FROM dbo.PHIEU_DANG_KY p
        WHERE p.MaLop = l.MaLop
          AND p.TrangThaiDuyet = N'DaDuyet'
          AND ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') <> N'DaTotNghiep'
    ),
    l.TrangThaiLop = CASE
        WHEN l.TrangThaiLop = N'KetThuc' THEN N'KetThuc'
        WHEN (
            SELECT COUNT(*)
            FROM dbo.PHIEU_DANG_KY p
            WHERE p.MaLop = l.MaLop
              AND p.TrangThaiDuyet = N'DaDuyet'
              AND ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') <> N'DaTotNghiep'
        ) >= kh.SiSoToiDa THEN N'DaDay'
        ELSE N'DangMo'
    END
FROM dbo.LOP_HOC l
JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc;
GO

-- 5.4. Sửa PDK71, PDK72 (KH_CB_12 Kèm 1:2, tối đa 2 HV, học phí niêm yết 3.000.000đ)
UPDATE dbo.PHIEU_DANG_KY
SET
    SoLuongNhom   = 2,
    HocPhiThucThu = 3000000
WHERE MaPhieuDK IN ('PDK71', 'PDK72')
  AND MaKhoaHoc = 'KH_CB_12'
  AND (SoLuongNhom <> 2 OR HocPhiThucThu <> 3000000);
GO

-- 5.5. Sửa MaDanhGia = 1 đang gắn nhầm vào PDK77 (ChoThanhToan, 0 buổi) sang PDK42 (HV42 đã tốt nghiệp tại LOP08, GV01)
UPDATE dbo.DANH_GIA_HLV
SET
    MaPhieuDK = 'PDK42',
    MaLop     = 'LOP08',
    MaGV      = 'GV01'
WHERE MaDanhGia = 1
  AND MaHV = 'HV42'
  AND MaPhieuDK = 'PDK77'
  AND NOT EXISTS (SELECT 1 FROM dbo.DANH_GIA_HLV WHERE MaPhieuDK = 'PDK42');
GO

-- 5.6. Hủy phiếu học bù PHB05 đang ChoDuyet do đề xuất sai lịch Thứ 4 cho LOP04 (3-5-7) từ lỗi radar cũ
UPDATE dbo.PHIEU_HOC_BU
SET TrangThaiBu = N'Huy'
WHERE MaPhieuBu = 'PHB05'
  AND TrangThaiBu = N'ChoDuyet';
GO

-- ============================================================================
-- PHẦN 6: SỰ KIỆN ƯU ĐÃI TẶNG KÍNH BƠI (ĐỢT 5A — IDEMPOTENT)
-- ============================================================================
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- 6.1. Bảng dbo.SU_KIEN_UU_DAI (cấu hình chiến dịch sự kiện ưu đãi & quà tặng)
IF OBJECT_ID('dbo.SU_KIEN_UU_DAI', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.SU_KIEN_UU_DAI (
        MaSuKien           VARCHAR(20)    NOT NULL,
        TenSuKien          NVARCHAR(150)  NOT NULL,
        TieuDeNgan         NVARCHAR(120)  NULL,
        MoTa               NVARCHAR(500)  NULL,
        BadgeText          NVARCHAR(60)   NULL,
        MaDungCuQua        VARCHAR(20)    NULL,
        SoLuongQuaMoiPhieu INT            NOT NULL CONSTRAINT DF_SKUD_SoLuongQua DEFAULT (1),
        SoSuatToiDa        INT            NOT NULL,
        SoSuatDaDung       INT            NOT NULL CONSTRAINT DF_SKUD_SoSuatDaDung DEFAULT (0),
        LoaiLopApDung      NVARCHAR(50)   NULL,
        MaKhoaHocApDung    VARCHAR(20)    NULL,
        GiaTriGiamTien     DECIMAL(18, 0) NOT NULL CONSTRAINT DF_SKUD_GiaTriGiamTien DEFAULT (0),
        PhanTramGiam       INT            NOT NULL CONSTRAINT DF_SKUD_PhanTramGiam DEFAULT (0),
        ChoPhepCongDon     BIT            NOT NULL CONSTRAINT DF_SKUD_ChoPhepCongDon DEFAULT (1),
        NgayBatDau         DATE           NOT NULL,
        NgayKetThuc        DATE           NOT NULL,
        ChuDeMau           NVARCHAR(20)   NOT NULL CONSTRAINT DF_SKUD_ChuDeMau DEFAULT N'ocean',
        TrangThai          NVARCHAR(20)   NOT NULL CONSTRAINT DF_SKUD_TrangThai DEFAULT N'Nhap',
        HienThiTrangChu    BIT            NOT NULL CONSTRAINT DF_SKUD_HienThiTrangChu DEFAULT (1),
        NgayTao            DATETIME       NOT NULL CONSTRAINT DF_SKUD_NgayTao DEFAULT (GETDATE()),
        CONSTRAINT PK_SU_KIEN_UU_DAI PRIMARY KEY CLUSTERED (MaSuKien ASC),
        CONSTRAINT FK_SKUD_DungCu        FOREIGN KEY (MaDungCuQua)     REFERENCES dbo.DUNG_CU_KHO (MaDungCu),
        CONSTRAINT FK_SKUD_KhoaHoc       FOREIGN KEY (MaKhoaHocApDung) REFERENCES dbo.KHOA_HOC (MaKhoaHoc),
        CONSTRAINT CK_SKUD_SoLuongQua    CHECK (SoLuongQuaMoiPhieu >= 1),
        CONSTRAINT CK_SKUD_SoSuatToiDa   CHECK (SoSuatToiDa > 0),
        CONSTRAINT CK_SKUD_SoSuatDaDung  CHECK (SoSuatDaDung >= 0 AND SoSuatDaDung <= SoSuatToiDa),
        CONSTRAINT CK_SKUD_GiaTriGiam    CHECK (GiaTriGiamTien >= 0),
        CONSTRAINT CK_SKUD_PhanTramGiam  CHECK (PhanTramGiam >= 0 AND PhanTramGiam <= 100),
        CONSTRAINT CK_SKUD_NgayHopLe     CHECK (NgayKetThuc > NgayBatDau),
        CONSTRAINT CK_SKUD_ChuDeMau      CHECK (ChuDeMau IN (N'ocean', N'sunset', N'emerald')),
        CONSTRAINT CK_SKUD_TrangThai     CHECK (TrangThai IN (N'Nhap', N'DangChay', N'TamDung', N'KetThuc'))
    );
END
GO

-- 6.2. Bảng dbo.SU_KIEN_QUA_TANG (phiếu nhận quà gắn từng phiếu đăng ký hưởng sự kiện)
IF OBJECT_ID('dbo.SU_KIEN_QUA_TANG', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.SU_KIEN_QUA_TANG (
        MaQuaSuKien   INT IDENTITY(1,1) NOT NULL,
        MaSuKien      VARCHAR(20)       NOT NULL,
        MaPhieuDK     VARCHAR(20)       NOT NULL,
        MaHV          VARCHAR(20)       NOT NULL,
        MaDungCu      VARCHAR(20)       NOT NULL,
        SoLuong       INT               NOT NULL CONSTRAINT DF_SKQT_SoLuong DEFAULT (1),
        MaNhanQua     VARCHAR(30)       NOT NULL,
        TrangThaiNhan NVARCHAR(20)      NOT NULL CONSTRAINT DF_SKQT_TrangThaiNhan DEFAULT N'ChoDuyetPhieu',
        NgayCap       DATETIME          NOT NULL CONSTRAINT DF_SKQT_NgayCap DEFAULT (GETDATE()),
        NgayPhat      DATETIME          NULL,
        NguoiPhat     VARCHAR(20)       NULL,
        GhiChu        NVARCHAR(300)     NULL,
        CONSTRAINT PK_SU_KIEN_QUA_TANG PRIMARY KEY CLUSTERED (MaQuaSuKien ASC),
        CONSTRAINT UQ_SKQT_MaNhanQua   UNIQUE (MaNhanQua),
        CONSTRAINT FK_SKQT_SuKien      FOREIGN KEY (MaSuKien)  REFERENCES dbo.SU_KIEN_UU_DAI (MaSuKien),
        CONSTRAINT FK_SKQT_PhieuDK     FOREIGN KEY (MaPhieuDK) REFERENCES dbo.PHIEU_DANG_KY (MaPhieuDK),
        CONSTRAINT FK_SKQT_HocVien     FOREIGN KEY (MaHV)      REFERENCES dbo.HOC_VIEN (MaHV),
        CONSTRAINT FK_SKQT_DungCu      FOREIGN KEY (MaDungCu)  REFERENCES dbo.DUNG_CU_KHO (MaDungCu),
        CONSTRAINT FK_SKQT_NguoiPhat   FOREIGN KEY (NguoiPhat) REFERENCES dbo.TAI_KHOAN (MaTK),
        CONSTRAINT CK_SKQT_SoLuong     CHECK (SoLuong >= 1),
        CONSTRAINT CK_SKQT_TrangThai   CHECK (TrangThaiNhan IN (N'ChoDuyetPhieu', N'ChoNhan', N'DaNhan', N'DaHuy'))
    );
END
GO

-- 6.2b. Chống cấp trùng phiếu quà sự kiện còn hiệu lực cho cùng 1 phiếu đăng ký
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'UX_SKQT_Active_SuKien_PhieuDK'
      AND object_id = OBJECT_ID(N'dbo.SU_KIEN_QUA_TANG')
)
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX UX_SKQT_Active_SuKien_PhieuDK
    ON dbo.SU_KIEN_QUA_TANG (MaSuKien, MaPhieuDK)
    WHERE TrangThaiNhan <> N'DaHuy';
END
GO

-- 6.3. Bổ sung cột tùy chọn MaSuKien trên dbo.PHIEU_DANG_KY (lưu vết phiếu hưởng sự kiện nào)
IF COL_LENGTH('dbo.PHIEU_DANG_KY', 'MaSuKien') IS NULL
BEGIN
    ALTER TABLE dbo.PHIEU_DANG_KY
    ADD MaSuKien VARCHAR(20) NULL;
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = N'FK_PHIEU_DANG_KY_SuKien'
      AND parent_object_id = OBJECT_ID(N'dbo.PHIEU_DANG_KY')
)
BEGIN
    ALTER TABLE dbo.PHIEU_DANG_KY
    ADD CONSTRAINT FK_PHIEU_DANG_KY_SuKien
        FOREIGN KEY (MaSuKien) REFERENCES dbo.SU_KIEN_UU_DAI (MaSuKien);
END
GO

-- 6.4. Seed 1 sự kiện mẫu ĐANG CHẠY (dùng mã DC01 — Kính bơi trẻ em, tồn kho thực tế 34 cái > 0)
IF NOT EXISTS (SELECT 1 FROM dbo.SU_KIEN_UU_DAI WHERE MaSuKien = 'SK2027_KINHBOI')
BEGIN
    INSERT INTO dbo.SU_KIEN_UU_DAI (
        MaSuKien, TenSuKien, TieuDeNgan, MoTa, BadgeText,
        MaDungCuQua, SoLuongQuaMoiPhieu, SoSuatToiDa, SoSuatDaDung,
        LoaiLopApDung, MaKhoaHocApDung, GiaTriGiamTien, PhanTramGiam, ChoPhepCongDon,
        NgayBatDau, NgayKetThuc, ChuDeMau, TrangThai, HienThiTrangChu
    )
    VALUES (
        'SK2027_KINHBOI',
        N'Chào Năm Mới 2027 – Tặng Kính Bơi Chống Sương',
        N'Đăng ký khóa bơi hôm nay – Nhận ngay kính bơi miễn phí',
        N'Chương trình ưu đãi chào năm mới 2027 tại Trung tâm bơi lội Kình Ngư – KS Park View. Tặng ngay 01 kính bơi trẻ em miễn phí cho 20 học viên đăng ký khóa Trẻ em và hoàn tất duyệt sớm nhất.',
        N'TẶNG KÍNH BƠI MIỄN PHÍ',
        'DC01', 1, 20, 0,
        N'Trẻ em', NULL, 0, 0, 1,
        '2026-12-25', '2027-01-31', N'ocean', N'DangChay', 1
    );
END
ELSE
BEGIN
    UPDATE dbo.SU_KIEN_UU_DAI
    SET LoaiLopApDung = N'Trẻ em'
    WHERE MaSuKien = 'SK2027_KINHBOI'
      AND LoaiLopApDung IS NULL;
END
GO

-- ============================================================================
-- PHẦN 7: SƠ ĐỒ LÀN BƠI, HỘ CHIẾU KÌNH NGƯ & CHỨNG NHẬN QR (ĐỢT 6A — IDEMPOTENT)
-- ============================================================================
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- 7.1. Bổ sung cột SoLanBoi (1..6) cho dbo.LOP_HOC kèm CHECK constraint đặt tên tường minh
IF COL_LENGTH('dbo.LOP_HOC', 'SoLanBoi') IS NULL
BEGIN
    ALTER TABLE dbo.LOP_HOC
    ADD SoLanBoi TINYINT NULL;
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = N'CK_LOP_HOC_SoLanBoi'
      AND parent_object_id = OBJECT_ID(N'dbo.LOP_HOC')
)
BEGIN
    ALTER TABLE dbo.LOP_HOC
    ADD CONSTRAINT CK_LOP_HOC_SoLanBoi CHECK (SoLanBoi BETWEEN 1 AND 6);
END
GO

-- 7.2. Seed gán SoLanBoi (1..6) cho LOP01..LOP12 (chỉ UPDATE khi SoLanBoi IS NULL)
-- Đảm bảo KHÔNG có 2 lớp đang mở/đã đầy cùng một MaCa bị trùng SoLanBoi:
--   CA01: LOP02 (Làn 2), LOP08 (Làn 5)
--   CA02: LOP09 (Làn 1), LOP05 (Làn 3)
--   CA04: LOP12 (Làn 2)
--   CA05: LOP01 (Làn 1)
--   CA06: LOP04 (Làn 1), LOP07 (Làn 4), LOP11 (Làn 6)
--   CA07: LOP06 (Làn 6)
--   CA08: LOP03 (Làn 5)
--   CA09: LOP10 (Làn 4)
UPDATE dbo.LOP_HOC
SET SoLanBoi = CASE MaLop
    WHEN 'LOP01' THEN 1
    WHEN 'LOP02' THEN 2
    WHEN 'LOP03' THEN 5
    WHEN 'LOP04' THEN 1
    WHEN 'LOP05' THEN 3
    WHEN 'LOP06' THEN 6
    WHEN 'LOP07' THEN 4
    WHEN 'LOP08' THEN 5
    WHEN 'LOP09' THEN 1
    WHEN 'LOP10' THEN 4
    WHEN 'LOP11' THEN 6
    WHEN 'LOP12' THEN 2
    ELSE SoLanBoi
END
WHERE SoLanBoi IS NULL
  AND MaLop IN ('LOP01','LOP02','LOP03','LOP04','LOP05','LOP06','LOP07','LOP08','LOP09','LOP10','LOP11','LOP12');
GO

-- 7.3. Bảng dbo.KY_NANG_BOI (5 mốc kỹ năng chuẩn Hộ chiếu Kình Ngư)
IF OBJECT_ID('dbo.KY_NANG_BOI', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.KY_NANG_BOI (
        MaKyNang  VARCHAR(20)   NOT NULL,
        TenKyNang NVARCHAR(120) NOT NULL,
        MoTa      NVARCHAR(300) NULL,
        ThuTu     INT           NOT NULL,
        IconKey   VARCHAR(30)   NOT NULL CONSTRAINT DF_KNB_IconKey DEFAULT ('water'),
        TrangThai NVARCHAR(20)  NOT NULL CONSTRAINT DF_KNB_TrangThai DEFAULT N'HoatDong',
        CONSTRAINT PK_KY_NANG_BOI PRIMARY KEY CLUSTERED (MaKyNang ASC),
        CONSTRAINT CK_KNB_ThuTu     CHECK (ThuTu >= 1),
        CONSTRAINT CK_KNB_TrangThai CHECK (TrangThai IN (N'HoatDong', N'TamDung'))
    );
END
GO

-- Seed 5 mốc kỹ năng chuẩn (idempotent)
IF NOT EXISTS (SELECT 1 FROM dbo.KY_NANG_BOI WHERE MaKyNang = 'KN01')
    INSERT INTO dbo.KY_NANG_BOI (MaKyNang, TenKyNang, MoTa, ThuTu, IconKey, TrangThai)
    VALUES ('KN01', N'Làm quen nước & An toàn hồ bơi', N'Tự tin xuống bể, giữ thăng bằng, di chuyển an toàn và nắm vững quy tắc an toàn dưới nước.', 1, 'water', N'HoatDong');

IF NOT EXISTS (SELECT 1 FROM dbo.KY_NANG_BOI WHERE MaKyNang = 'KN02')
    INSERT INTO dbo.KY_NANG_BOI (MaKyNang, TenKyNang, MoTa, ThuTu, IconKey, TrangThai)
    VALUES ('KN02', N'Nín thở & Thở nhịp dưới nước', N'Úp mặt xuống nước bình tĩnh, thổi bóng bằng mũi/miệng và lấy hơi nhịp nhàng không sặc nước.', 2, 'breath', N'HoatDong');

IF NOT EXISTS (SELECT 1 FROM dbo.KY_NANG_BOI WHERE MaKyNang = 'KN03')
    INSERT INTO dbo.KY_NANG_BOI (MaKyNang, TenKyNang, MoTa, ThuTu, IconKey, TrangThai)
    VALUES ('KN03', N'Nổi người & Đứng nước cơ bản', N'Thả nổi sấp/ngửa ổn định, lướt nước thẳng trục và đứng nước tự tin ở mực nước sâu.', 3, 'float', N'HoatDong');

IF NOT EXISTS (SELECT 1 FROM dbo.KY_NANG_BOI WHERE MaKyNang = 'KN04')
    INSERT INTO dbo.KY_NANG_BOI (MaKyNang, TenKyNang, MoTa, ThuTu, IconKey, TrangThai)
    VALUES ('KN04', N'Đạp chân & Phối hợp tay chuẩn', N'Thực hiện đúng kỹ thuật đạp chân, quạt tay và phối hợp nhịp thở chuẩn theo kiểu bơi đăng ký.', 4, 'kick', N'HoatDong');

IF NOT EXISTS (SELECT 1 FROM dbo.KY_NANG_BOI WHERE MaKyNang = 'KN05')
    INSERT INTO dbo.KY_NANG_BOI (MaKyNang, TenKyNang, MoTa, ThuTu, IconKey, TrangThai)
    VALUES ('KN05', N'Bơi độc lập 25m chuẩn Kình Ngư', N'Hoàn thành cự ly 25m liên tục không cần phao trợ lực, đúng tư thế và đạt chuẩn đầu ra Kình Ngư.', 5, 'swim25', N'HoatDong');
GO

-- 7.4. Bảng dbo.HO_CHIEU_KY_NANG (tiến độ đạt kỹ năng từng phiếu đăng ký)
IF OBJECT_ID('dbo.HO_CHIEU_KY_NANG', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.HO_CHIEU_KY_NANG (
        MaHoChieuKN  INT IDENTITY(1,1) NOT NULL,
        MaPhieuDK    VARCHAR(20)       NOT NULL,
        MaHV         VARCHAR(20)       NOT NULL,
        MaKyNang     VARCHAR(20)       NOT NULL,
        TrangThai    NVARCHAR(20)      NOT NULL CONSTRAINT DF_HCKN_TrangThai DEFAULT N'ChuaDat',
        NgayDat      DATETIME          NULL,
        NguoiXacNhan VARCHAR(20)       NULL,
        GhiChu       NVARCHAR(300)     NULL,
        CONSTRAINT PK_HO_CHIEU_KY_NANG PRIMARY KEY CLUSTERED (MaHoChieuKN ASC),
        CONSTRAINT UQ_HCKN_Phieu_KyNang UNIQUE (MaPhieuDK, MaKyNang),
        CONSTRAINT FK_HCKN_PhieuDK      FOREIGN KEY (MaPhieuDK)    REFERENCES dbo.PHIEU_DANG_KY (MaPhieuDK),
        CONSTRAINT FK_HCKN_HocVien      FOREIGN KEY (MaHV)         REFERENCES dbo.HOC_VIEN (MaHV),
        CONSTRAINT FK_HCKN_KyNang       FOREIGN KEY (MaKyNang)     REFERENCES dbo.KY_NANG_BOI (MaKyNang),
        CONSTRAINT FK_HCKN_NguoiXacNhan FOREIGN KEY (NguoiXacNhan) REFERENCES dbo.TAI_KHOAN (MaTK),
        CONSTRAINT CK_HCKN_TrangThai    CHECK (TrangThai IN (N'ChuaDat', N'DangLuyen', N'DaDat'))
    );
END
GO

-- Seed idempotent HO_CHIEU_KY_NANG cho các phiếu đã tốt nghiệp (5/5 DaDat)
INSERT INTO dbo.HO_CHIEU_KY_NANG (MaPhieuDK, MaHV, MaKyNang, TrangThai, NgayDat, NguoiXacNhan, GhiChu)
SELECT
    p.MaPhieuDK,
    p.MaHV,
    k.MaKyNang,
    N'DaDat',
    COALESCE(CAST(p.NgayTotNghiep AS DATETIME), p.NgayDangKy, GETDATE()),
    COALESCE(gv.MaTK, 'TK_QL01'),
    N'Hoàn thành chuẩn đầu ra tốt nghiệp khóa học'
FROM dbo.PHIEU_DANG_KY p
CROSS JOIN dbo.KY_NANG_BOI k
LEFT JOIN dbo.LOP_HOC l    ON p.MaLop = l.MaLop
LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
WHERE p.TrangThaiKhoaHoc = N'DaTotNghiep'
  AND k.TrangThai = N'HoatDong'
  AND NOT EXISTS (
      SELECT 1 FROM dbo.HO_CHIEU_KY_NANG h
      WHERE h.MaPhieuDK = p.MaPhieuDK AND h.MaKyNang = k.MaKyNang
  );
GO

-- Seed idempotent HO_CHIEU_KY_NANG cho các phiếu đang học / chờ đánh giá / học bổ sung đã có tiến độ học
INSERT INTO dbo.HO_CHIEU_KY_NANG (MaPhieuDK, MaHV, MaKyNang, TrangThai, NgayDat, NguoiXacNhan, GhiChu)
SELECT
    p.MaPhieuDK,
    p.MaHV,
    k.MaKyNang,
    CASE
        WHEN k.ThuTu = 1 AND ISNULL(p.SoBuoiDaHoc, 0) >= 3  THEN N'DaDat'
        WHEN k.ThuTu = 1 AND ISNULL(p.SoBuoiDaHoc, 0) >= 1  THEN N'DangLuyen'
        WHEN k.ThuTu = 2 AND ISNULL(p.SoBuoiDaHoc, 0) >= 6  THEN N'DaDat'
        WHEN k.ThuTu = 2 AND ISNULL(p.SoBuoiDaHoc, 0) >= 3  THEN N'DangLuyen'
        WHEN k.ThuTu = 3 AND ISNULL(p.SoBuoiDaHoc, 0) >= 9  THEN N'DaDat'
        WHEN k.ThuTu = 3 AND ISNULL(p.SoBuoiDaHoc, 0) >= 6  THEN N'DangLuyen'
        WHEN k.ThuTu = 4 AND ISNULL(p.SoBuoiDaHoc, 0) >= 12 THEN N'DaDat'
        WHEN k.ThuTu = 4 AND ISNULL(p.SoBuoiDaHoc, 0) >= 9  THEN N'DangLuyen'
        WHEN k.ThuTu = 5 AND ISNULL(p.SoBuoiDaHoc, 0) >= 12 THEN N'DangLuyen'
        ELSE N'ChuaDat'
    END AS TrangThai,
    CASE
        WHEN (k.ThuTu = 1 AND ISNULL(p.SoBuoiDaHoc, 0) >= 3)
          OR (k.ThuTu = 2 AND ISNULL(p.SoBuoiDaHoc, 0) >= 6)
          OR (k.ThuTu = 3 AND ISNULL(p.SoBuoiDaHoc, 0) >= 9)
          OR (k.ThuTu = 4 AND ISNULL(p.SoBuoiDaHoc, 0) >= 12)
        THEN COALESCE(p.NgayDangKy, GETDATE())
        ELSE NULL
    END AS NgayDat,
    CASE
        WHEN (k.ThuTu = 1 AND ISNULL(p.SoBuoiDaHoc, 0) >= 3)
          OR (k.ThuTu = 2 AND ISNULL(p.SoBuoiDaHoc, 0) >= 6)
          OR (k.ThuTu = 3 AND ISNULL(p.SoBuoiDaHoc, 0) >= 9)
          OR (k.ThuTu = 4 AND ISNULL(p.SoBuoiDaHoc, 0) >= 12)
        THEN COALESCE(gv.MaTK, 'TK_QL01')
        ELSE NULL
    END AS NguoiXacNhan,
    NULL
FROM dbo.PHIEU_DANG_KY p
CROSS JOIN dbo.KY_NANG_BOI k
LEFT JOIN dbo.LOP_HOC l    ON p.MaLop = l.MaLop
LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
WHERE p.TrangThaiDuyet = N'DaDuyet'
  AND ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') <> N'DaTotNghiep'
  AND (
      ISNULL(p.SoBuoiDaHoc, 0) >= 1
      OR EXISTS (SELECT 1 FROM dbo.DIEM_DANH dd WHERE dd.MaPhieuDK = p.MaPhieuDK)
  )
  AND k.TrangThai = N'HoatDong'
  AND NOT EXISTS (
      SELECT 1 FROM dbo.HO_CHIEU_KY_NANG h
      WHERE h.MaPhieuDK = p.MaPhieuDK AND h.MaKyNang = k.MaKyNang
  );
GO

-- 7.5. Bảng dbo.CHUNG_NHAN_TOT_NGHIEP (Chứng nhận tốt nghiệp điện tử có mã QR xác thực)
IF OBJECT_ID('dbo.CHUNG_NHAN_TOT_NGHIEP', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.CHUNG_NHAN_TOT_NGHIEP (
        MaChungNhan VARCHAR(30)  NOT NULL,
        MaPhieuDK   VARCHAR(20)  NOT NULL,
        MaHV        VARCHAR(20)  NOT NULL,
        MaXacThuc   VARCHAR(40)  NOT NULL,
        NgayCap     DATETIME     NOT NULL CONSTRAINT DF_CNTN_NgayCap DEFAULT (GETDATE()),
        NguoiCap    VARCHAR(20)  NULL,
        XepLoai     NVARCHAR(50) NOT NULL CONSTRAINT DF_CNTN_XepLoai DEFAULT N'Hoàn thành',
        TrangThai   NVARCHAR(20) NOT NULL CONSTRAINT DF_CNTN_TrangThai DEFAULT N'HieuLuc',
        CONSTRAINT PK_CHUNG_NHAN_TOT_NGHIEP PRIMARY KEY CLUSTERED (MaChungNhan ASC),
        CONSTRAINT UQ_CNTN_MaPhieuDK UNIQUE (MaPhieuDK),
        CONSTRAINT UQ_CNTN_MaXacThuc UNIQUE (MaXacThuc),
        CONSTRAINT FK_CNTN_PhieuDK   FOREIGN KEY (MaPhieuDK) REFERENCES dbo.PHIEU_DANG_KY (MaPhieuDK),
        CONSTRAINT FK_CNTN_HocVien   FOREIGN KEY (MaHV)      REFERENCES dbo.HOC_VIEN (MaHV),
        CONSTRAINT FK_CNTN_NguoiCap  FOREIGN KEY (NguoiCap)  REFERENCES dbo.TAI_KHOAN (MaTK),
        CONSTRAINT CK_CNTN_TrangThai CHECK (TrangThai IN (N'HieuLuc', N'ThuHoi'))
    );
END
GO

-- Seed idempotent: tự cấp sẵn chứng nhận HieuLuc cho toàn bộ các phiếu đã DaTotNghiep hiện có
;WITH BaseSeq AS (
    SELECT ISNULL(MAX(TRY_CAST(RIGHT(MaChungNhan, 4) AS INT)), 0) AS MaxSeq
    FROM dbo.CHUNG_NHAN_TOT_NGHIEP
    WHERE MaChungNhan LIKE 'CNKN-2026-%'
),
PendingGrad AS (
    SELECT
        p.MaPhieuDK,
        p.MaHV,
        p.SoBuoiDaHoc,
        ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
        COALESCE(CAST(p.NgayTotNghiep AS DATETIME), p.NgayDangKy, GETDATE()) AS NgayCapSeed,
        ROW_NUMBER() OVER (ORDER BY p.MaPhieuDK) AS RN
    FROM dbo.PHIEU_DANG_KY p
    JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
    WHERE p.TrangThaiKhoaHoc = N'DaTotNghiep'
      AND NOT EXISTS (
          SELECT 1 FROM dbo.CHUNG_NHAN_TOT_NGHIEP cn WHERE cn.MaPhieuDK = p.MaPhieuDK
      )
)
INSERT INTO dbo.CHUNG_NHAN_TOT_NGHIEP (MaChungNhan, MaPhieuDK, MaHV, MaXacThuc, NgayCap, NguoiCap, XepLoai, TrangThai)
SELECT
    'CNKN-2026-' + RIGHT('0000' + CAST((b.MaxSeq + pg.RN) AS VARCHAR(10)), 4),
    pg.MaPhieuDK,
    pg.MaHV,
    'KN26-' + UPPER(SUBSTRING(CONVERT(VARCHAR(64), HASHBYTES('SHA2_256', CONCAT('KINHNGU_CERT_2026|', pg.MaPhieuDK, '|', pg.MaHV)), 2), 1, 8)),
    pg.NgayCapSeed,
    'TK_QL01',
    CASE
        WHEN ISNULL(pg.SoBuoiDaHoc, 0) > 0 AND ISNULL(pg.SoBuoiDaHoc, 0) < pg.SoBuoiChuan THEN N'Xuất sắc (Tốt nghiệp sớm)'
        WHEN ISNULL(pg.SoBuoiDaHoc, 0) <= pg.SoBuoiChuan THEN N'Giỏi'
        ELSE N'Hoàn thành'
    END,
    N'HieuLuc'
FROM PendingGrad pg
CROSS JOIN BaseSeq b;
GO

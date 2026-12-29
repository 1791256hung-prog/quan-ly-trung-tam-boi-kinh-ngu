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

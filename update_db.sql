-- 1. Điền đủ 3 điểm thành phần cho các phiếu cũ đang bị NULL (khớp với SoSao)
UPDATE dbo.DANH_GIA_HLV
SET
    SaoTanTam = ISNULL(SaoTanTam, SoSao),
    SaoDeHieu = ISNULL(SaoDeHieu, SoSao),
    SaoAnToan = ISNULL(SaoAnToan, SoSao)
WHERE SaoTanTam IS NULL OR SaoDeHieu IS NULL OR SaoAnToan IS NULL;

-- 2. Gán lại MaHV, MaPhieuDK, MaLop thật theo đúng HLV (không trùng phiếu đã đánh giá)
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

-- 3. Kiểm tra lại dữ liệu sau khi cập nhật
SELECT MaDanhGia, MaGV, MaHV, MaPhieuDK, MaLop, SoSao, SaoTanTam, SaoDeHieu, SaoAnToan
FROM dbo.DANH_GIA_HLV
ORDER BY MaDanhGia DESC;
USE [QUANLY_BOILOI_KINHNGU];
GO

-- Thêm cột TrangThai cho bảng PHIEU_XUAT_KHO (HoanThanh / Huy)
IF COL_LENGTH('dbo.PHIEU_XUAT_KHO', 'TrangThai') IS NULL
BEGIN
    ALTER TABLE dbo.PHIEU_XUAT_KHO
    ADD TrangThai NVARCHAR(20) NULL CONSTRAINT DF_PHIEU_XUAT_KHO_TrangThai DEFAULT N'HoanThanh';
END
GO

UPDATE dbo.PHIEU_XUAT_KHO
SET TrangThai = N'HoanThanh'
WHERE TrangThai IS NULL;
GO
USE [QUANLY_BOILOI_KINHNGU];
GO

-- Thêm cột HienThiTrangChu cho bảng DANH_GIA_HLV (1 = Hiện trên trang chủ, 0 = Ẩn)
IF COL_LENGTH('dbo.DANH_GIA_HLV', 'HienThiTrangChu') IS NULL
BEGIN
    ALTER TABLE dbo.DANH_GIA_HLV
    ADD HienThiTrangChu BIT NOT NULL
        CONSTRAINT DF_DANH_GIA_HLV_HienThiTrangChu DEFAULT 1;
END
GO
-- Thêm dụng cụ Chân vịt tập bơi vào khu Hỗ trợ học bơi
IF NOT EXISTS (SELECT 1 FROM dbo.DUNG_CU_KHO WHERE MaDungCu = 'DC_HT03')
BEGIN
    INSERT INTO dbo.DUNG_CU_KHO
        (MaDungCu, TenDungCu, SoLuongTon, DonViTinh, LoaiDungCu, GiaBan, GiaNhap)
    VALUES
        ('DC_HT03', N'Chân vịt tập bơi', 15, N'Đôi', N'HoTroHocBoi', 0, 180000);
END
GO

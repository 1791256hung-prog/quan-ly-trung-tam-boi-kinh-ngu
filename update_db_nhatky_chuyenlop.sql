SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

USE QUANLY_BOILOI_KINHNGU;
GO

-- =====================================================================
-- SỔ LIÊN LẠC BƠI ONLINE:
-- (A) LỊCH SỬ CHUYỂN LỚP / ĐỔI HUẤN LUYỆN VIÊN (dbo.LICH_SU_CHUYEN_LOP)
-- (B) NHẬT KÝ ĐIỂM DANH & TIẾN ĐỘ TỪNG BUỔI (dbo.DIEM_DANH)
-- Script viết theo chuẩn idempotent: chạy lại nhiều lần không báo lỗi.
-- =====================================================================

-- 1. MỞ RỘNG BẢNG dbo.DIEM_DANH (thêm NoiDungHoc, CaiThienHomNay, MaGV_Day, MaLopLucDiemDanh)
IF COL_LENGTH(N'dbo.DIEM_DANH', N'NoiDungHoc') IS NULL
    ALTER TABLE dbo.DIEM_DANH ADD NoiDungHoc NVARCHAR(300) NULL;
GO

IF COL_LENGTH(N'dbo.DIEM_DANH', N'CaiThienHomNay') IS NULL
    ALTER TABLE dbo.DIEM_DANH ADD CaiThienHomNay NVARCHAR(500) NULL;
GO

IF COL_LENGTH(N'dbo.DIEM_DANH', N'MaGV_Day') IS NULL
    ALTER TABLE dbo.DIEM_DANH ADD MaGV_Day VARCHAR(20) NULL;
GO

IF COL_LENGTH(N'dbo.DIEM_DANH', N'MaLopLucDiemDanh') IS NULL
    ALTER TABLE dbo.DIEM_DANH ADD MaLopLucDiemDanh VARCHAR(20) NULL;
GO

-- Đồng bộ dữ liệu cũ cho MaGV_Day & MaLopLucDiemDanh (chỉ cập nhật dòng đang NULL)
UPDATE dbo.DIEM_DANH
SET MaGV_Day = MaGV
WHERE MaGV_Day IS NULL AND MaGV IS NOT NULL;
GO

UPDATE dd
SET dd.MaLopLucDiemDanh = p.MaLop
FROM dbo.DIEM_DANH dd
JOIN dbo.PHIEU_DANG_KY p ON dd.MaPhieuDK = p.MaPhieuDK
WHERE dd.MaLopLucDiemDanh IS NULL AND p.MaLop IS NOT NULL;
GO

-- 2. TẠO HOẶC MỞ RỘNG BẢNG dbo.LICH_SU_CHUYEN_LOP (tương thích 100% với bảng hiện có)
IF OBJECT_ID(N'dbo.LICH_SU_CHUYEN_LOP', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.LICH_SU_CHUYEN_LOP (
        MaChuyen INT IDENTITY(1,1) PRIMARY KEY,
        MaPhieuDK VARCHAR(20) NOT NULL,
        MaHV VARCHAR(20) NULL,
        MaLopCu VARCHAR(20) NOT NULL,
        TenLopCu NVARCHAR(150) NULL,
        MaGVCu VARCHAR(20) NULL,
        TenGVCu NVARCHAR(100) NULL,
        MaLopMoi VARCHAR(20) NOT NULL,
        TenLopMoi NVARCHAR(150) NULL,
        MaGVMoi VARCHAR(20) NULL,
        TenGVMoi NVARCHAR(100) NULL,
        SoBuoiDaHocLucChuyen INT NOT NULL CONSTRAINT DF_LSCL_SoBuoi DEFAULT 0,
        LoaiThaoTac NVARCHAR(30) NOT NULL CONSTRAINT DF_LSCL_Loai DEFAULT N'ChuyenLe',
        LyDo NVARCHAR(300) NULL,
        MaQL VARCHAR(20) NULL,
        NguoiThucHien NVARCHAR(100) NULL,
        NgayChuyen DATETIME NOT NULL CONSTRAINT DF_LSCL_Ngay DEFAULT GETDATE()
    );
END
GO

IF COL_LENGTH(N'dbo.LICH_SU_CHUYEN_LOP', N'MaHV') IS NULL
    ALTER TABLE dbo.LICH_SU_CHUYEN_LOP ADD MaHV VARCHAR(20) NULL;
GO

IF COL_LENGTH(N'dbo.LICH_SU_CHUYEN_LOP', N'TenLopCu') IS NULL
    ALTER TABLE dbo.LICH_SU_CHUYEN_LOP ADD TenLopCu NVARCHAR(150) NULL;
GO

IF COL_LENGTH(N'dbo.LICH_SU_CHUYEN_LOP', N'MaGVCu') IS NULL
    ALTER TABLE dbo.LICH_SU_CHUYEN_LOP ADD MaGVCu VARCHAR(20) NULL;
GO

IF COL_LENGTH(N'dbo.LICH_SU_CHUYEN_LOP', N'TenGVCu') IS NULL
    ALTER TABLE dbo.LICH_SU_CHUYEN_LOP ADD TenGVCu NVARCHAR(100) NULL;
GO

IF COL_LENGTH(N'dbo.LICH_SU_CHUYEN_LOP', N'TenLopMoi') IS NULL
    ALTER TABLE dbo.LICH_SU_CHUYEN_LOP ADD TenLopMoi NVARCHAR(150) NULL;
GO

IF COL_LENGTH(N'dbo.LICH_SU_CHUYEN_LOP', N'MaGVMoi') IS NULL
    ALTER TABLE dbo.LICH_SU_CHUYEN_LOP ADD MaGVMoi VARCHAR(20) NULL;
GO

IF COL_LENGTH(N'dbo.LICH_SU_CHUYEN_LOP', N'TenGVMoi') IS NULL
    ALTER TABLE dbo.LICH_SU_CHUYEN_LOP ADD TenGVMoi NVARCHAR(100) NULL;
GO

IF COL_LENGTH(N'dbo.LICH_SU_CHUYEN_LOP', N'SoBuoiDaHocLucChuyen') IS NULL
    ALTER TABLE dbo.LICH_SU_CHUYEN_LOP ADD SoBuoiDaHocLucChuyen INT NOT NULL CONSTRAINT DF_LSCL_SoBuoi DEFAULT 0;
GO

IF COL_LENGTH(N'dbo.LICH_SU_CHUYEN_LOP', N'NguoiThucHien') IS NULL
    ALTER TABLE dbo.LICH_SU_CHUYEN_LOP ADD NguoiThucHien NVARCHAR(100) NULL;
GO

-- Khóa ngoại tới HOC_VIEN (chỉ tạo nếu chưa có)
IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = N'FK_LICH_SU_CHUYEN_LOP_HOC_VIEN'
      AND parent_object_id = OBJECT_ID(N'dbo.LICH_SU_CHUYEN_LOP')
)
BEGIN
    ALTER TABLE dbo.LICH_SU_CHUYEN_LOP WITH NOCHECK
        ADD CONSTRAINT FK_LICH_SU_CHUYEN_LOP_HOC_VIEN
        FOREIGN KEY (MaHV) REFERENCES dbo.HOC_VIEN(MaHV);
END
GO

-- Index tra cứu nhanh theo MaHV và MaPhieuDK
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_LSCL_MaHV_NgayChuyen'
      AND object_id = OBJECT_ID(N'dbo.LICH_SU_CHUYEN_LOP')
)
    CREATE INDEX IX_LSCL_MaHV_NgayChuyen ON dbo.LICH_SU_CHUYEN_LOP (MaHV, NgayChuyen DESC);
GO

-- Backfill dữ liệu bổ sung cho các dòng lịch sử cũ nếu có
UPDATE ls
SET
    ls.MaHV      = ISNULL(ls.MaHV, p.MaHV),
    ls.MaGVCu    = ISNULL(ls.MaGVCu, lCu.MaGV),
    ls.TenGVCu   = ISNULL(ls.TenGVCu, gvCu.HoTen),
    ls.TenLopCu  = ISNULL(ls.TenLopCu, CASE WHEN lCu.MaLop IS NOT NULL THEN lCu.MaLop + N' - ' + ISNULL(khCu.TenKhoaHoc, N'') ELSE ls.MaLopCu END),
    ls.MaGVMoi   = ISNULL(ls.MaGVMoi, lMoi.MaGV),
    ls.TenGVMoi  = ISNULL(ls.TenGVMoi, gvMoi.HoTen),
    ls.TenLopMoi = ISNULL(ls.TenLopMoi, CASE WHEN lMoi.MaLop IS NOT NULL THEN lMoi.MaLop + N' - ' + ISNULL(khMoi.TenKhoaHoc, N'') ELSE ls.MaLopMoi END),
    ls.NguoiThucHien = ISNULL(ls.NguoiThucHien, ISNULL(ql.HoTen, ls.MaQL))
FROM dbo.LICH_SU_CHUYEN_LOP ls
LEFT JOIN dbo.PHIEU_DANG_KY p  ON ls.MaPhieuDK = p.MaPhieuDK
LEFT JOIN dbo.LOP_HOC lCu      ON ls.MaLopCu = lCu.MaLop
LEFT JOIN dbo.KHOA_HOC khCu    ON lCu.MaKhoaHoc = khCu.MaKhoaHoc
LEFT JOIN dbo.GIAO_VIEN gvCu   ON lCu.MaGV = gvCu.MaGV
LEFT JOIN dbo.LOP_HOC lMoi     ON ls.MaLopMoi = lMoi.MaLop
LEFT JOIN dbo.KHOA_HOC khMoi   ON lMoi.MaKhoaHoc = khMoi.MaKhoaHoc
LEFT JOIN dbo.GIAO_VIEN gvMoi  ON lMoi.MaGV = gvMoi.MaGV
LEFT JOIN dbo.QUAN_LY ql       ON ls.MaQL = ql.MaQL
WHERE ls.MaHV IS NULL OR ls.TenGVCu IS NULL OR ls.TenGVMoi IS NULL;
GO

-- =====================================================================
-- 3. SEED DỮ LIỆU MẪU THỰC TẾ (IDEMPOTENT — CHỈ GHI KHI CHƯA CÓ)
-- =====================================================================

-- 3a. Bổ sung nội dung học & nhận xét cải thiện cho các lượt điểm danh gần nhất (không tạo lượt điểm danh giả)
UPDATE dbo.DIEM_DANH
SET NoiDungHoc = N'Phối hợp tay chân bơi ếch & nín thở nhịp 5 giây',
    CaiThienHomNay = N'Bé đỡ sợ nước sâu hơn hẳn, quạt tay đều và tự tin lướt nước được 12m liên tục.'
WHERE MaDiemDanh = 3005 AND NoiDungHoc IS NULL;

UPDATE dbo.DIEM_DANH
SET NoiDungHoc = N'Đạp chân ếch bám phao & thở nhịp dưới nước',
    CaiThienHomNay = N'Nhịp thở dưới nước đã đều 4–5 nhịp, cần chỉnh nhẹ góc bẻ cổ chân khi đạp.'
WHERE MaDiemDanh = 2008 AND NoiDungHoc IS NULL;

UPDATE dbo.DIEM_DANH
SET NoiDungHoc = N'Phối hợp bơi ếch hoàn chỉnh & đứng nước cơ bản',
    CaiThienHomNay = N'Tư thế lướt nước thẳng người, giữ nhịp thở tốt; buổi tới có thể tập tăng cự ly lên 20m.'
WHERE MaDiemDanh = 2010 AND NoiDungHoc IS NULL;

UPDATE dbo.DIEM_DANH
SET NoiDungHoc = N'Làm quen nước, thả nổi sấp/ngửa & đạp chân ếch',
    CaiThienHomNay = N'Bé rất hợp tác và vui vẻ, đã tự nổi sấp được 6 giây không cần thầy đỡ.'
WHERE MaDiemDanh = 3004 AND NoiDungHoc IS NULL;

UPDATE dbo.DIEM_DANH
SET NoiDungHoc = N'Ôn kỹ thuật quạt tay ếch & sửa lỗi hụt hơi cuối bể',
    CaiThienHomNay = N'Động tác quạt tay gọn hơn, không còn ngẩng đầu quá cao khi lấy hơi.'
WHERE MaDiemDanh = 2011 AND NoiDungHoc IS NULL;
GO

-- 3b. Seed 2 bản ghi mẫu lịch sử chuyển lớp / đổi HLV (chỉ chèn nếu chưa tồn tại)
IF EXISTS (SELECT 1 FROM dbo.PHIEU_DANG_KY WHERE MaPhieuDK = 'PDK59' AND MaHV = 'HV59')
   AND NOT EXISTS (
       SELECT 1 FROM dbo.LICH_SU_CHUYEN_LOP
       WHERE MaPhieuDK = 'PDK59' AND MaLopCu = 'LOP04' AND MaLopMoi = 'LOP01'
   )
BEGIN
    INSERT INTO dbo.LICH_SU_CHUYEN_LOP (
        MaPhieuDK, MaHV, MaLopCu, TenLopCu, MaGVCu, TenGVCu,
        MaLopMoi, TenLopMoi, MaGVMoi, TenGVMoi,
        SoBuoiDaHocLucChuyen, LoaiThaoTac, LyDo, MaQL, NguoiThucHien, NgayChuyen
    )
    VALUES (
        'PDK59', 'HV59',
        'LOP04', N'LOP04 - Khóa 1 - Cơ bản Trẻ em (3-5-7)', 'GV02', N'Lê Thùy Linh',
        'LOP01', N'LOP01 - Khóa 1 - Cơ bản Trẻ em (2-4-6)', 'GV01', N'Trần Anh Tuấn',
        4, N'ChuyenLe',
        N'Phụ huynh xin đổi từ lịch 3-5-7 sang 2-4-6 để thuận tiện đưa đón bé sau giờ học',
        'QL01', N'Hoàng Phi Hùng (admin)', '2026-12-22 09:30:00'
    );
END
GO

IF EXISTS (SELECT 1 FROM dbo.PHIEU_DANG_KY WHERE MaPhieuDK = 'PDK01' AND MaHV = 'HV01')
   AND NOT EXISTS (
       SELECT 1 FROM dbo.LICH_SU_CHUYEN_LOP
       WHERE MaPhieuDK = 'PDK01' AND MaLopCu = 'LOP09' AND MaLopMoi = 'LOP01'
   )
BEGIN
    INSERT INTO dbo.LICH_SU_CHUYEN_LOP (
        MaPhieuDK, MaHV, MaLopCu, TenLopCu, MaGVCu, TenGVCu,
        MaLopMoi, TenLopMoi, MaGVMoi, TenGVMoi,
        SoBuoiDaHocLucChuyen, LoaiThaoTac, LyDo, MaQL, NguoiThucHien, NgayChuyen
    )
    VALUES (
        'PDK01', 'HV01',
        'LOP09', N'LOP09 - Khóa 1 - Cơ bản Trẻ em', 'GV03', N'Phạm Hải Nam',
        'LOP01', N'LOP01 - Khóa 1 - Cơ bản Trẻ em (2-4-6)', 'GV01', N'Trần Anh Tuấn',
        3, N'ChuyenLe',
        N'Chuyển sang ca chiều 15:30–16:30 phù hợp lịch sinh hoạt gia đình',
        'QL01', N'Hoàng Phi Hùng (admin)', '2026-11-18 14:15:00'
    );
END
GO

PRINT N'Cập nhật CSDL Sổ liên lạc bơi Online & Lịch sử chuyển lớp thành công!';
GO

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
ORDER BY MaDanhGia DESC;<!-- Modal Thêm / Sửa Huấn luyện viên -->
<style>
  #modalGiaoVien.hidden,
  #modalGiaoVien .hidden {
    display: none !important;
  }
  #modalGiaoVien {
    position: fixed;
    inset: 0;
    z-index: 9999;
    background: rgba(15, 23, 42, 0.55);
    backdrop-filter: blur(3px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  #modalGiaoVien .gv-modal-box {
    width: 100%;
    max-width: 480px;
    background: #ffffff;
    border-radius: 16px;
    box-shadow: 0 20px 50px rgba(15, 23, 42, 0.25);
    overflow: hidden;
  }
  #modalGiaoVien .gv-modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 20px;
    background: linear-gradient(135deg, #0f172a, #0369a1);
    color: #ffffff;
  }
  #modalGiaoVien .gv-modal-head h3 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
  }
  #modalGiaoVien .gv-modal-close {
    background: rgba(255, 255, 255, 0.16);
    border: none;
    color: #ffffff;
    width: 30px;
    height: 30px;
    border-radius: 8px;
    font-size: 18px;
    cursor: pointer;
    line-height: 1;
  }
  #modalGiaoVien .gv-modal-close:hover {
    background: rgba(255, 255, 255, 0.28);
  }
  #modalGiaoVien .gv-modal-body {
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  #modalGiaoVien .gv-field label {
    display: block;
    font-size: 13px;
    font-weight: 700;
    color: #334155;
    margin-bottom: 6px;
  }
  #modalGiaoVien .gv-field input {
    width: 100%;
    padding: 10px 12px;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    font-size: 14px;
    outline: none;
    box-sizing: border-box;
  }
  #modalGiaoVien .gv-field input:focus {
    border-color: #0284c7;
    box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.14);
  }
  #modalGiaoVien .gv-modal-foot {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    padding: 14px 20px;
    background: #f8fafc;
    border-top: 1px solid #e2e8f0;
  }
  #modalGiaoVien .gv-btn-cancel {
    padding: 9px 16px;
    border-radius: 10px;
    border: 1px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-weight: 600;
    cursor: pointer;
  }
  #modalGiaoVien .gv-btn-save {
    padding: 9px 18px;
    border-radius: 10px;
    border: none;
    background: #0284c7;
    color: #ffffff;
    font-weight: 700;
    cursor: pointer;
  }
  #modalGiaoVien .gv-btn-save:hover {
    background: #0369a1;
  }
</style>

<div id="modalGiaoVien" class="hidden" onclick="if (event.target === this) closeModalGiaoVien()">
  <div class="gv-modal-box">
    <div class="gv-modal-head">
      <h3 id="modalGVTitle">👨‍🏫 Thêm Huấn luyện viên mới</h3>
      <button type="button" class="gv-modal-close" onclick="closeModalGiaoVien()">×</button>
    </div>

    <form id="formGiaoVien" onsubmit="submitGiaoVien(event)">
      <input type="hidden" id="gvEditMa" value="" />

      <div class="gv-modal-body">
        <div class="gv-field">
          <label for="gvHoTen">Họ và tên HLV *</label>
          <input type="text" id="gvHoTen" required placeholder="VD: Nguyễn Văn An" />
        </div>

        <div class="gv-field">
          <label for="gvSDT">Số điện thoại</label>
          <input type="tel" id="gvSDT" placeholder="VD: 0905123456" />
        </div>

        <div class="gv-field">
          <label for="gvChuyenMon">Chuyên môn giảng dạy</label>
          <input type="text" id="gvChuyenMon" placeholder="VD: Bơi ếch, Bơi sải, Bơi trẻ em..." />
        </div>

        <div id="gvUserWrap" class="gv-field">
          <label for="gvUsername">Tên đăng nhập (Tài khoản HLV) *</label>
          <input type="text" id="gvUsername" placeholder="VD: hlv_an" autocomplete="off" />
        </div>

        <div id="gvPassWrap" class="gv-field">
          <label for="gvPassword">Mật khẩu khởi tạo *</label>
          <input type="text" id="gvPassword" value="123456" placeholder="Mặc định: 123456" autocomplete="off" />
        </div>
      </div>

      <div class="gv-modal-foot">
        <button type="button" class="gv-btn-cancel" onclick="closeModalGiaoVien()">Hủy</button>
        <button type="submit" class="gv-btn-save">💾 Lưu thông tin</button>
      </div>
    </form>
  </div>
</div>
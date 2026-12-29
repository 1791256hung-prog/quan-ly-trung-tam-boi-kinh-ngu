# Hệ thống quản lý trung tâm dạy bơi Kình Ngư tại khách sạn Park View

## 1. Thông tin chung

- **Đề tài:** Hệ thống quản lý trung tâm dạy bơi Kình Ngư tại khách sạn Park View
- **Môn học:** Hệ cơ sở dữ liệu — **Mã học phần:** `INF04135` (Nộp lần chấm 1 — 29/12/2026)
- **Giảng viên hướng dẫn (GVHD):** ThS. Nguyễn Thị Hương Giang
- **Nhóm thực hiện:** **Nhóm 07**
  - Hoàng Phi Hùng — MSSV: `25S1020042`
  - Phạm Thị Khánh Linh — MSSV: `25S1020062`

## 2. Đường dẫn liên kết

- **Link GitHub Repository (Public):** https://github.com/1791256hung-prog/quan-ly-trung-tam-boi-kinh-ngu
- **Link Video Demo YouTube (Unlisted):** https://youtu.be/6FvZ382jFWg

## 3. Công nghệ sử dụng

- **Frontend:** HTML5, CSS3, JavaScript (Vanilla JS)
- **Backend:** Node.js, Express.js (`express`, `cors`, `mssql`)
- **Hệ quản trị cơ sở dữ liệu:** Microsoft SQL Server (`QUANLY_BOILOI_KINHNGU`)

## 4. Cấu trúc thư mục

```text
.
├── database.sql               # Kịch bản tạo CSDL QUANLY_BOILOI_KINHNGU, 19 bảng nền, ràng buộc và dữ liệu mẫu (Phụ lục A)
├── update_db.sql              # Kịch bản bổ sung 2 bảng mới (LICH_SU_CHUYEN_LOP, PHAN_HOI_TRUNG_TAM), cột mở rộng, 3 Trigger tồn kho & chuẩn hóa dữ liệu (Phụ lục A)
├── server.js                  # Máy chủ API Express.js kết nối Microsoft SQL Server
├── package.json               # Khai báo thông tin dự án và các thư viện phụ thuộc
├── package-lock.json          # Khóa phiên bản thư viện cài đặt
├── bat_server.bat             # Tập lệnh hỗ trợ khởi chạy nhanh máy chủ trên Windows
├── .env.example               # Tệp mẫu hướng dẫn cấu hình kết nối CSDL (không chứa mật khẩu thật)
├── .gitignore                 # Danh sách tệp/thư mục loại trừ khỏi Git
├── README.md                  # Tài liệu giới thiệu và hướng dẫn cài đặt, chạy dự án
├── diagram_export/            # Ảnh sơ đồ mô hình dữ liệu quan hệ (tổng thể và theo cụm)
│   ├── Mo_hinh_du_lieu_quan_he_tong_the.png
│   ├── Mo_hinh_du_lieu_quan_he_tong_the.svg
│   ├── Mo_hinh_quan_he_Cum1_DaoTao.png
│   └── Mo_hinh_quan_he_Cum2_Kho_DanhGia_Luong.png
└── public/                    # Mã nguồn giao diện web (HTML/CSS/JS) và tài nguyên hình ảnh
    ├── index.html             # Trang chủ giới thiệu & đăng ký khóa học
    ├── login.html             # Trang đăng nhập hệ thống theo vai trò
    ├── quanly.html            # Giao diện Quản lý trung tâm
    ├── giaovien.html          # Giao diện Huấn luyện viên (HLV)
    ├── hocvien.html           # Giao diện Học viên / Phụ huynh
    ├── thoikhoabieu.html      # Tra cứu thời khóa biểu
    ├── kythuat.html           # Kiến thức & kỹ thuật bơi
    ├── style.css              # Định dạng giao diện chung
    ├── *.js                   # Các module JS giao diện (điều hướng, QR điểm danh, học bù, in phiếu, tư vấn)
    └── images/                # Hình ảnh bể bơi, khóa học, HLV và dụng cụ
```

## 5. Hướng dẫn cài đặt và chạy hệ thống

### Yêu cầu môi trường
- **Microsoft SQL Server** (đã bật giao thức TCP/IP cổng `1433` và hỗ trợ SQL Server Authentication) + **SSMS**.
- **Node.js** (khuyến nghị phiên bản 18 trở lên) kèm `npm`.

### Thứ tự thực hiện

1. **Khởi tạo cơ sở dữ liệu (`database.sql`):**
   - Mở SQL Server Management Studio (SSMS) và chạy tệp `database.sql` để tạo cơ sở dữ liệu `QUANLY_BOILOI_KINHNGU`, 19 bảng nền, khóa chính/khóa ngoại, ràng buộc, chỉ mục và dữ liệu mẫu.

2. **Chạy kịch bản cập nhật bổ sung (`update_db.sql`):**
   - Chạy toàn bộ tệp `update_db.sql` trên SSMS để bổ sung 2 bảng mới (`LICH_SU_CHUYEN_LOP`, `PHAN_HOI_TRUNG_TAM`), các cột mở rộng (`GIAO_VIEN.Email`, `QUAN_LY.Email`, `DUNG_CU_KHO.GiaNhap`, `CHI_TIET_XUAT_KHO.GiaVon`, `PHIEU_XUAT_KHO.TrangThai`, các cột mở rộng của `DANH_GIA_HLV`), 3 Trigger đồng bộ tồn kho (`TRG_NHAP_KHO_CONG_TON`, `TRG_XUAT_KHO_TRU_TON`, `TRG_PHAT_QUA_TANG_TONKHO`) và chuẩn hóa dữ liệu mẫu.

3. **Cài đặt thư viện Node.js:**
   Mở Terminal / PowerShell tại thư mục gốc dự án và chạy:
   ```bash
   npm install
   ```

4. **Cấu hình kết nối cơ sở dữ liệu:**
   - Tham khảo các tham số mẫu trong tệp `.env.example`.
   - Mở tệp `server.js` (biến `dbConfig` tại dòng 12–22) và cập nhật `user`, `password`, `server`, `port`, `database` khớp với cấu hình SQL Server trên máy của bạn.

5. **Khởi chạy máy chủ:**
   ```bash
   node server.js
   ```
   *(Hoặc chạy tệp `bat_server.bat` trên Windows).*

6. **Truy cập ứng dụng trên trình duyệt:**
   - Mở trình duyệt và truy cập: `http://localhost:3000`

## 6. Tài khoản đăng nhập mẫu

Các tài khoản dưới đây được trích theo dữ liệu mẫu trong bảng `TAI_KHOAN` của tệp `database.sql`:

| Vai trò | Tên đăng nhập | Mật khẩu | Ghi chú |
| :--- | :--- | :--- | :--- |
| **Quản lý (`QuanLy`)** | `admin` | `123` | Quản lý Hoàng Phi Hùng (`QL01`) |
| **Huấn luyện viên (`HLV`)** | `hlv_tuan` | `1234` | HLV Trần Anh Tuấn (`GV01`) |
| **Huấn luyện viên (`HLV`)** | `hlv_linh` | `123` | HLV Lê Thùy Linh (`GV02`) |
| **Huấn luyện viên (`HLV`)** | `hlv_nam` | `123` | HLV Phạm Hải Nam (`GV03`) |
| **Học viên / Phụ huynh (`HocVien`)** | `nguyengiabinh` | `123` | Học viên Nguyễn Gia Bình (`TK_HV02`) |
| **Học viên / Phụ huynh (`HocVien`)** | `phuhuynh_an` | `123` | Phụ huynh học viên (`TK_PH01`) |
| **Học viên / Phụ huynh (`HocVien`)** | `phihung2026` | `123` | Học viên (`TK_HV12`) |

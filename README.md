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

2. **Chạy kịch bản cập nhật bổ sung (`update_db.sql` — UTF-8, idempotent):**
   - Chạy toàn bộ tệp `update_db.sql` trên SSMS để bổ sung 2 bảng mới (`LICH_SU_CHUYEN_LOP`, `PHAN_HOI_TRUNG_TAM`), các cột mở rộng (`GIAO_VIEN.Email`, `QUAN_LY.Email`, `DIEM_DANH.GhiChuKyNang`, `DUNG_CU_KHO.GiaNhap`, `CHI_TIET_XUAT_KHO.GiaVon`, `PHIEU_XUAT_KHO.TrangThai`, các cột mở rộng của `DANH_GIA_HLV`), ràng buộc `CK_PHIEU_HOC_BU_TrangThaiBu` & `DF_PHIEU_DANG_KY_TrangThaiKhoaHoc`, 3 Trigger đồng bộ tồn kho (`TRG_NHAP_KHO_CONG_TON`, `TRG_XUAT_KHO_TRU_TON`, `TRG_PHAT_QUA_TANG_TONKHO`) và chuẩn hóa dữ liệu mẫu.
   - **Lưu ý:** Tệp `update_db.sql` dùng bảng mã **UTF-8** và được viết theo dạng **idempotent** (tự kiểm tra tồn tại cột/bảng/ràng buộc qua SQL động), có thể chạy lại nhiều lần mà không gây lỗi trùng lặp.

3. **Cài đặt thư viện Node.js:**
   Mở Terminal / PowerShell tại thư mục gốc dự án và chạy:
   ```bash
   npm install
   ```

4. **Cấu hình kết nối cơ sở dữ liệu:**
   - Tham khảo các tham số mẫu trong tệp `.env.example`.
   - Mở tệp `server.js` (biến `dbConfig`) và cập nhật `user`, `password`, `server`, `port`, `database` khớp với cấu hình SQL Server trên máy của bạn (hỗ trợ biến môi trường `PORT`, mặc định `3000`).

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

## 7. Bảo mật phiên, phân quyền & các API bổ sung

- **Xác thực phiên (Authentication):** `POST /api/login` cấp phiên ký `HMAC-SHA256` lưu phía server và gắn **HttpOnly Cookie** (`kn_session`, `SameSite=Lax`, hiệu lực 24 giờ), đồng thời hỗ trợ `Authorization: Bearer <token>` cho kiểm thử API. `POST /api/logout` thu hồi phiên và xóa cookie; khi Quản lý khóa tài khoản, phiên đang mở của tài khoản đó cũng bị thu hồi ngay.
- **Phân quyền (RBAC) & Chống IDOR:**
  - **Route công khai:** `GET /api/khoahoc` (đã loại `DonGiaHLV`), `GET /api/cahoc`, `GET /api/public/danh-gia`, `GET /api/public/gianhang`, `POST /api/login`, `POST /api/register`, `POST /api/logout`.
  - Mọi API nội bộ/cá nhân còn lại yêu cầu phiên hợp lệ (chưa đăng nhập trả `401`), kiểm tra đúng vai trò (`QuanLy` / `HLV`–`GiaoVien` / `HocVien`, sai quyền trả `403`) và ràng buộc danh tính từ phiên (`req.user.maTK` / `req.user.maGV`) để chặn thao tác chéo tài khoản (IDOR).
- **API & trường dữ liệu bổ sung:**
  - `GET /api/cahoc`: trả danh mục ca học chuẩn `HH:mm`.
  - `GET /api/public/gianhang`: API công khai cho Gian hàng dụng cụ (không trả `GiaNhap` hay danh sách phát quà nội bộ).
  - `PUT /api/hocvien/ho-so` & `POST /api/hocvien/doi-mat-khau`: quản lý hồ sơ cá nhân và đổi mật khẩu học viên (thống nhất mật khẩu mới tối thiểu 6 ký tự trên toàn hệ thống).
  - `dbo.DIEM_DANH.GhiChuKyNang` (`NVARCHAR(500) NULL`): lưu ghi chú kỹ năng theo từng buổi khi HLV điểm danh lẻ, điểm danh cả lớp hoặc quét QR, hiển thị đồng bộ trên nhật ký học viên và Hồ sơ 360°.

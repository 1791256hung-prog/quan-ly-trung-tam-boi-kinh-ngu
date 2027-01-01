const fs = require('fs');
const path = require('path');

module.exports = function (app, poolPromise, sql) {
  const IMAGES_DIR = path.join(__dirname, 'public', 'images');
  const TH_IMAGE_FALLBACK = {
    TH_01: 'DC_KD37',
    TH_02: 'DC_KD38',
    TH_03: 'DC_KD39',
    TH_04: 'DC_KD40',
    TH_05: 'DC_KD42'
  };

  function findImageFile(code) {
    const key = TH_IMAGE_FALLBACK[code] || code;
    const exts = ['.jpg', '.jpeg', '.png', '.webp'];
    for (const prefix of [code, key]) {
      for (const ext of exts) {
        const f = prefix + ext;
        if (fs.existsSync(path.join(IMAGES_DIR, f))) return `/images/${f}`;
      }
    }
    return `/images/${key}.jpg`;
  }

  // Fallback phục vụ ảnh cho cả trang Kho cũ (quanly.html) lẫn POS nếu lệch đuôi .jpg/.png hoặc dùng chung ảnh TH_01-04
  app.get('/images/:filename', (req, res, next) => {
    const raw = path.basename(req.params.filename || '');
    const m = raw.match(/^([A-Za-z0-9_-]+)\.(jpg|jpeg|png|webp)$/i);
    if (!m) return next();
    const code = m[1];
    const resolved = findImageFile(code);
    const full = path.join(__dirname, 'public', resolved.replace(/^\//, ''));
    if (fs.existsSync(full)) return res.sendFile(full);
    return next();
  });

  // Danh mục chuẩn 62 sản phẩm Khu Kinh doanh (giữ nguyên 100% Khu Tặng ưu đãi & Khu Hỗ trợ học bơi)
  const SEED_ITEMS = [
    // Đồ bơi & Phụ kiện bán lẻ (DC_KD01-03 giữ nguyên giá/tồn cũ, chỉ gán metadata POS)
    { ma: 'DC_KD01', ten: 'Kính bơi người lớn (Bán)', dvt: 'Cái', giaBan: 150000, giaNhap: 90000, ton: 15, nhom: 'PK_Boi', noiBat: 1, tag: null, giam: 0 },
    { ma: 'DC_KD02', ten: 'Mũ bơi silicon (Bán)', dvt: 'Cái', giaBan: 80000, giaNhap: 45000, ton: 24, nhom: 'PK_Boi', noiBat: 1, tag: null, giam: 0 },
    { ma: 'DC_KD03', ten: 'Bộ áo quần bơi tiêu chuẩn', dvt: 'Bộ', giaBan: 280000, giaNhap: 170000, ton: 15, nhom: 'DB_Nam', noiBat: 0, tag: null, giam: 0 },

    { ma: 'DC_KD04', ten: 'Váy bơi bé gái dài tay Hồng Cam – Xanh Than', dvt: 'Bộ', giaBan: 210000, giaNhap: 125000, ton: 14, nhom: 'DB_BeGai', noiBat: 0, tag: 'MOI', giam: 0 },
    { ma: 'DC_KD05', ten: 'Bộ bơi bé trai dài tay SPK Xanh Than', dvt: 'Bộ', giaBan: 220000, giaNhap: 130000, ton: 14, nhom: 'DB_BeTrai', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD06', ten: 'Bộ bơi bé trai dài tay Sea Star Xanh Biển – Đen', dvt: 'Bộ', giaBan: 220000, giaNhap: 130000, ton: 12, nhom: 'DB_BeTrai', noiBat: 0, tag: 'MOI', giam: 0 },
    { ma: 'DC_KD07', ten: 'Bộ váy bơi bé gái ngắn tay Xanh Pastel họa tiết', dvt: 'Bộ', giaBan: 190000, giaNhap: 115000, ton: 15, nhom: 'DB_BeGai', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD08', ten: 'Bộ váy bơi bé gái ngắn tay Vàng Nhiệt Đới', dvt: 'Bộ', giaBan: 190000, giaNhap: 115000, ton: 15, nhom: 'DB_BeGai', noiBat: 0, tag: null, giam: 10 },
    { ma: 'DC_KD09', ten: 'Bộ váy bơi bé gái ngắn tay Xanh Dương Underwater', dvt: 'Bộ', giaBan: 190000, giaNhap: 115000, ton: 15, nhom: 'DB_BeGai', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD10', ten: 'Bộ bơi bé trai ngắn tay Khủng Long T-Rex', dvt: 'Bộ', giaBan: 195000, giaNhap: 115000, ton: 16, nhom: 'DB_BeTrai', noiBat: 1, tag: null, giam: 0 },
    { ma: 'DC_KD11', ten: 'Bộ bơi bé trai ngắn tay Cá Mập Xanh Dương', dvt: 'Bộ', giaBan: 195000, giaNhap: 115000, ton: 15, nhom: 'DB_BeTrai', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD12', ten: 'Bộ bơi bé trai ngắn tay Cá Sấu Cam Xanh', dvt: 'Bộ', giaBan: 195000, giaNhap: 115000, ton: 14, nhom: 'DB_BeTrai', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD13', ten: 'Bộ bơi bé gái ngắn tay Hồng Pastel Sunday', dvt: 'Bộ', giaBan: 190000, giaNhap: 115000, ton: 14, nhom: 'DB_BeGai', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD14', ten: 'Bộ váy bơi bé gái dài tay Xanh Pastel Sunday', dvt: 'Bộ', giaBan: 215000, giaNhap: 130000, ton: 12, nhom: 'DB_BeGai', noiBat: 0, tag: 'MOI', giam: 0 },
    { ma: 'DC_KD15', ten: 'Bộ bơi trẻ em ngắn tay Đen Lá Nhiệt Đới', dvt: 'Bộ', giaBan: 195000, giaNhap: 115000, ton: 15, nhom: 'DB_BeTrai', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD16', ten: 'Bộ bơi bé gái dài tay khóa kéo Hồng Phấn UPF50+', dvt: 'Bộ', giaBan: 220000, giaNhap: 130000, ton: 14, nhom: 'DB_BeGai', noiBat: 0, tag: 'MOI', giam: 0 },
    { ma: 'DC_KD17', ten: 'Bộ bơi bé trai 3 món kèm mũ Khủng Long Ghi-ta', dvt: 'Bộ', giaBan: 230000, giaNhap: 135000, ton: 12, nhom: 'DB_BeTrai', noiBat: 0, tag: null, giam: 10 },
    { ma: 'DC_KD18', ten: 'Bộ bơi bé trai 3 món kèm mũ Khủng Long Cam Xanh', dvt: 'Bộ', giaBan: 230000, giaNhap: 135000, ton: 12, nhom: 'DB_BeTrai', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD19', ten: 'Bộ bơi bé trai 3 món kèm mũ Tên Lửa Apollo', dvt: 'Bộ', giaBan: 230000, giaNhap: 135000, ton: 12, nhom: 'DB_BeTrai', noiBat: 0, tag: null, giam: 0 },

    { ma: 'DC_KD20', ten: 'Bộ đồ bơi nữ dài tay California tay đen quần đùi', dvt: 'Bộ', giaBan: 320000, giaNhap: 190000, ton: 12, nhom: 'DB_Nu', noiBat: 0, tag: null, giam: 15 },
    { ma: 'DC_KD21', ten: 'Quần bơi nam 2 lớp Liclac Xanh Bạc Hà', dvt: 'Cái', giaBan: 180000, giaNhap: 105000, ton: 16, nhom: 'DB_Nam', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD22', ten: 'Quần bơi nam 2 lớp Liclac Đen Xám', dvt: 'Cái', giaBan: 180000, giaNhap: 105000, ton: 16, nhom: 'DB_Nam', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD23', ten: 'Đồ bơi nam liền thân tay ngắn Đen – Xanh Dương', dvt: 'Bộ', giaBan: 350000, giaNhap: 210000, ton: 10, nhom: 'DB_Nam', noiBat: 0, tag: 'MOI', giam: 0 },
    { ma: 'DC_KD24', ten: 'Bộ quần áo bơi nam dài tay thể thao JYSWMST Đen', dvt: 'Bộ', giaBan: 360000, giaNhap: 220000, ton: 10, nhom: 'DB_Nam', noiBat: 0, tag: null, giam: 10 },
    { ma: 'DC_KD25', ten: 'Quần bơi nam họa tiết Hồng Hạc & Cây Dừa', dvt: 'Cái', giaBan: 170000, giaNhap: 100000, ton: 15, nhom: 'DB_Nam', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD26', ten: 'Đồ bơi nữ liền thân thể thao Đen phối Hồng', dvt: 'Bộ', giaBan: 290000, giaNhap: 175000, ton: 12, nhom: 'DB_Nu', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD27', ten: 'Đồ bơi nữ liền thân ngắn tay khóa kéo Sobie Đen', dvt: 'Bộ', giaBan: 340000, giaNhap: 205000, ton: 12, nhom: 'DB_Nu', noiBat: 0, tag: 'MOI', giam: 0 },
    { ma: 'DC_KD28', ten: 'Bộ đồ bơi nữ 2 mảnh chân váy Đen phối Hồng', dvt: 'Bộ', giaBan: 310000, giaNhap: 185000, ton: 12, nhom: 'DB_Nu', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD29', ten: 'Đồ bơi nữ liền thân dài tay khóa kéo Sobie Hồng Phấn', dvt: 'Bộ', giaBan: 360000, giaNhap: 215000, ton: 10, nhom: 'DB_Nu', noiBat: 0, tag: 'MOI', giam: 0 },
    { ma: 'DC_KD30', ten: 'Bộ đồ bơi nữ dài tay quần đùi XOXO Hoa Nhiệt Đới', dvt: 'Bộ', giaBan: 330000, giaNhap: 195000, ton: 10, nhom: 'DB_Nu', noiBat: 0, tag: null, giam: 0 },

    { ma: 'DC_KD31', ten: 'Mũ bơi silicon trơn nhiều màu (Người lớn)', dvt: 'Cái', giaBan: 85000, giaNhap: 48000, ton: 25, nhom: 'PK_Boi', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD32', ten: 'Mũ bơi silicon trẻ em Khủng Long Xanh', dvt: 'Cái', giaBan: 75000, giaNhap: 42000, ton: 24, nhom: 'PK_Boi', noiBat: 1, tag: 'MOI', giam: 0 },
    { ma: 'DC_KD33', ten: 'Mũ bơi silicon trẻ em Thỏ Tím', dvt: 'Cái', giaBan: 75000, giaNhap: 42000, ton: 24, nhom: 'PK_Boi', noiBat: 0, tag: 'MOI', giam: 0 },
    { ma: 'DC_KD34', ten: 'Kính bơi trẻ em View Xanh Lá', dvt: 'Cái', giaBan: 120000, giaNhap: 70000, ton: 22, nhom: 'PK_Boi', noiBat: 1, tag: null, giam: 0 },
    { ma: 'DC_KD35', ten: 'Túi chống nước điện thoại trong suốt', dvt: 'Cái', giaBan: 45000, giaNhap: 20000, ton: 30, nhom: 'PK_Boi', noiBat: 0, tag: null, giam: 15 },
    { ma: 'DC_KD36', ten: 'Nút bịt tai bơi silicon chống nước', dvt: 'Đôi', giaBan: 35000, giaNhap: 15000, ton: 35, nhom: 'PK_Boi', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD37', ten: 'Kính bơi Hydro-Swim (Bán mới)', dvt: 'Cái', giaBan: 135000, giaNhap: 80000, ton: 20, nhom: 'PK_Boi', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD38', ten: 'Phao lưng tập bơi (Bán mới)', dvt: 'Cái', giaBan: 120000, giaNhap: 70000, ton: 18, nhom: 'PK_Boi', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD39', ten: 'Áo phao bơi cứu hộ có còi (Bán mới)', dvt: 'Cái', giaBan: 165000, giaNhap: 95000, ton: 16, nhom: 'PK_Boi', noiBat: 0, tag: null, giam: 0 },
    { ma: 'DC_KD40', ten: 'Chân vịt tập bơi (Bán mới)', dvt: 'Đôi', giaBan: 260000, giaNhap: 160000, ton: 14, nhom: 'PK_Boi', noiBat: 0, tag: null, giam: 10 },
    { ma: 'DC_KD41', ten: 'Khăn tắm bơi nhanh khô Microfiber Xanh Rêu (Bán mới)', dvt: 'Cái', giaBan: 120000, giaNhap: 70000, ton: 15, nhom: 'PK_Boi', noiBat: 0, tag: 'MOI', giam: 0 },
    { ma: 'DC_KD42', ten: 'Khăn tắm bơi nhanh khô Microfiber Xanh Biển (Bán mới)', dvt: 'Cái', giaBan: 120000, giaNhap: 70000, ton: 15, nhom: 'PK_Boi', noiBat: 1, tag: 'MOI', giam: 0 },
    { ma: 'DC_KD43', ten: 'Khăn tắm bơi nhanh khô Microfiber Hồng Phấn (Bán mới)', dvt: 'Cái', giaBan: 120000, giaNhap: 70000, ton: 15, nhom: 'PK_Boi', noiBat: 0, tag: 'MOI', giam: 0 },

    // F&B: Nước uống & Ăn vặt (FB_01 - FB_18)
    { ma: 'FB_01', ten: 'Pepsi lon 320ml', dvt: 'Lon', giaBan: 15000, giaNhap: 9000, ton: 48, nhom: 'FB_Nuoc', noiBat: 1, tag: null, giam: 0 },
    { ma: 'FB_02', ten: 'Trà Xanh Không Độ vị chanh 500ml', dvt: 'Chai', giaBan: 15000, giaNhap: 9000, ton: 40, nhom: 'FB_Nuoc', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_03', ten: 'Bánh mì tươi Kinh Đô Pizza Xúc Xích Phô Mai', dvt: 'Cái', giaBan: 15000, giaNhap: 10000, ton: 36, nhom: 'FB_Snack', noiBat: 1, tag: null, giam: 0 },
    { ma: 'FB_04', ten: 'Snack mực Bento Max Extreme cay nóng', dvt: 'Gói', giaBan: 25000, giaNhap: 17000, ton: 32, nhom: 'FB_Snack', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_05', ten: 'Bánh que Mix Thái vị ớt cay (Hot Chilli)', dvt: 'Gói', giaBan: 20000, giaNhap: 13000, ton: 30, nhom: 'FB_Snack', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_06', ten: "Snack khoai tây Lay's Wavy Muối Nguyên Bản", dvt: 'Gói', giaBan: 15000, giaNhap: 10000, ton: 35, nhom: 'FB_Snack', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_07', ten: 'Snack khoai tây Swing vị Bít Tết', dvt: 'Gói', giaBan: 12000, giaNhap: 8000, ton: 35, nhom: 'FB_Snack', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_08', ten: 'Snack bắp Corn Chip vị Bắp Nướng Bơ', dvt: 'Gói', giaBan: 12000, giaNhap: 8000, ton: 35, nhom: 'FB_Snack', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_09', ten: 'Snack Toonies vị Gà Rán Giòn Tan', dvt: 'Gói', giaBan: 12000, giaNhap: 8000, ton: 35, nhom: 'FB_Snack', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_10', ten: 'Snack Oishi Tôm Cay', dvt: 'Gói', giaBan: 10000, giaNhap: 6000, ton: 40, nhom: 'FB_Snack', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_11', ten: 'Trà Đào Hạt Chia Fuze Tea 1L', dvt: 'Chai', giaBan: 25000, giaNhap: 16000, ton: 24, nhom: 'FB_Nuoc', noiBat: 0, tag: null, giam: 12 },
    { ma: 'FB_12', ten: 'Trà Ô Long TEA+ Plus 320ml', dvt: 'Chai', giaBan: 15000, giaNhap: 9000, ton: 36, nhom: 'FB_Nuoc', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_13', ten: 'Trà Tắc Mật Ong Cozy 455ml', dvt: 'Chai', giaBan: 15000, giaNhap: 9000, ton: 36, nhom: 'FB_Nuoc', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_14', ten: 'Mirinda Hương Cam ít đường', dvt: 'Lon', giaBan: 15000, giaNhap: 9000, ton: 36, nhom: 'FB_Nuoc', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_15', ten: 'Oishi Snack Bắp Vị Phô Mai 42g', dvt: 'Gói', giaBan: 12000, giaNhap: 8000, ton: 35, nhom: 'FB_Snack', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_16', ten: 'Snack Poca Vị Gà Quay Da Giòn', dvt: 'Gói', giaBan: 12000, giaNhap: 8000, ton: 35, nhom: 'FB_Snack', noiBat: 0, tag: null, giam: 0 },
    { ma: 'FB_17', ten: 'Nước suối Aquafina 500ml', dvt: 'Chai', giaBan: 10000, giaNhap: 5000, ton: 60, nhom: 'FB_Nuoc', noiBat: 1, tag: null, giam: 0 },
    { ma: 'FB_18', ten: 'Nước điện giải Pocari Sweat 500ml', dvt: 'Chai', giaBan: 15000, giaNhap: 9000, ton: 50, nhom: 'FB_Nuoc', noiBat: 1, tag: null, giam: 0 },

    // Kho Cho thuê dụng cụ cứng & Khử khuẩn UV (dùng chung ảnh DC_KD37-40)
    { ma: 'TH_01', ten: 'Thuê kính bơi Hydro-Swim', dvt: 'Cái', giaBan: 20000, giaNhap: 0, ton: 20, nhom: 'Thue_UV', noiBat: 1, tag: null, giam: 0, coc: 30000 },
    { ma: 'TH_02', ten: 'Thuê phao lưng tập bơi', dvt: 'Cái', giaBan: 15000, giaNhap: 0, ton: 20, nhom: 'Thue_UV', noiBat: 1, tag: null, giam: 0, coc: 30000 },
    { ma: 'TH_03', ten: 'Thuê áo phao bơi cứu hộ', dvt: 'Cái', giaBan: 20000, giaNhap: 0, ton: 15, nhom: 'Thue_UV', noiBat: 0, tag: null, giam: 0, coc: 40000 },
    { ma: 'TH_04', ten: 'Thuê chân vịt tập bơi', dvt: 'Đôi', giaBan: 25000, giaNhap: 0, ton: 12, nhom: 'Thue_UV', noiBat: 0, tag: null, giam: 0, coc: 50000 },
    { ma: 'TH_05', ten: 'Thuê khăn tắm bơi nhanh khô', dvt: 'Cái', giaBan: 20000, giaNhap: 0, ton: 25, nhom: 'Thue_UV', noiBat: 1, tag: null, giam: 0, coc: 50000 }
  ];

  const COMBOS = [
    {
      id: 'CB_NANGLUONG',
      ten: 'Combo Nạp Năng Lượng',
      icon: '⚡',
      moTa: '1 Pocari Sweat + 1 Bánh mì Kinh Đô',
      giamVND: 3000,
      items: [{ maDungCu: 'FB_18', soLuong: 1 }, { maDungCu: 'FB_03', soLuong: 1 }]
    },
    {
      id: 'CB_THUENHANH',
      ten: 'Combo Thuê Nhanh',
      icon: '🏊',
      moTa: '1 Thuê kính bơi + 1 Thuê phao lưng',
      giamVND: 5000,
      items: [{ maDungCu: 'TH_01', soLuong: 1 }, { maDungCu: 'TH_02', soLuong: 1 }]
    },
    {
      id: 'CB_BEHOCBOI',
      ten: 'Combo Bé Học Bơi',
      icon: '🎒',
      moTa: 'Kính trẻ em + Mũ Khủng Long + Bịt tai',
      giamVND: 20000,
      items: [{ maDungCu: 'DC_KD34', soLuong: 1 }, { maDungCu: 'DC_KD32', soLuong: 1 }, { maDungCu: 'DC_KD36', soLuong: 1 }]
    }
  ];

  let schemaInfo = null;
  let allowedLoaiDV = [];
  function pickLoaiDichVu(isRental, nhomPOS) {
    if (!allowedLoaiDV.length) {
      if (isRental) return 'ThueDo';
      if (nhomPOS === 'FB_Nuoc' || nhomPOS === 'FB_Snack') return 'NuocUong';
      return 'MuaDo';
    }
    const find = (re) => allowedLoaiDV.find(v => re.test(v));
    if (isRental) return find(/thue/i) || find(/khac/i) || allowedLoaiDV[0];
    if (nhomPOS === 'FB_Nuoc') return find(/nuoc|uong|fb/i) || find(/mua/i) || allowedLoaiDV[0];
    if (nhomPOS === 'FB_Snack') return find(/anvat|doan|snack/i) || find(/nuoc|fb/i) || find(/mua/i) || allowedLoaiDV[0];
    return find(/doboi|mua|dungcu|ban|proshop/i) || find(/khac/i) || allowedLoaiDV[0];
  }

  let initPromise = null;

  function tierDiscountPct(hang) {
    const h = String(hang || '').trim().toLowerCase();
    if (h === 'vip' || h.includes('vip') || h.includes('kim')) return 15;
    if (h.includes('vàng') || h.includes('vang')) return 10;
    if (h.includes('bạc') || h.includes('bac')) return 5;
    return 0;
  }

  async function resolveMaQL(pool, maQL) {
    try {
      if (maQL) {
        const r = await pool.request().input('m', sql.VarChar(20), maQL).query(`SELECT TOP 1 MaQL FROM dbo.QUAN_LY WHERE MaQL = @m`);
        if (r.recordset.length) return r.recordset[0].MaQL;
      }
      const r2 = await pool.request().query(`SELECT TOP 1 MaQL FROM dbo.QUAN_LY ORDER BY MaQL`);
      return r2.recordset[0]?.MaQL || 'QL01';
    } catch {
      return maQL || 'QL01';
    }
  }

  async function detectSchema(pool) {
    const colsRes = await pool.request().query(`
      SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'DUNG_CU_KHO'
    `);
    const cols = colsRes.recordset.map(r => r.COLUMN_NAME);
    const pick = (re, fallback = null) => cols.find(c => re.test(c)) || fallback;

    let loaiKDValue = 'Kinh doanh';
    const colLoai = pick(/^loaidungcu$|^phanloai$|^nhom$/i);
    if (colLoai) {
      const sample = await pool.request().query(`SELECT TOP 1 [${colLoai}] AS L FROM dbo.DUNG_CU_KHO WHERE MaDungCu = 'DC_KD01'`);
      if (sample.recordset[0]?.L) loaiKDValue = sample.recordset[0].L;
    }

    return {
      cols,
      colMa: pick(/^madungcu$/i, 'MaDungCu'),
      colTen: pick(/^tendungcu$|^ten/i, 'TenDungCu'),
      colLoai,
      colDvt: pick(/^donvitinh$|^dvt$/i),
      colGiaBan: pick(/^giaban$|^dongiaban$|^dongia$/i, 'DonGiaBan'),
      colGiaNhap: pick(/^gianhap$|^giavon$/i, 'GiaNhap'),
      colTon: pick(/^soluongton$|^tonkho$/i, 'SoLuongTon'),
      colAnh: pick(/^hinhanh$|^anh/i),
      loaiKDValue
    };
  }

  async function ensureProShopReady() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      const pool = await poolPromise;

      // 1. Bổ sung các cột POS & UV trên DUNG_CU_KHO nếu chưa có
      await pool.request().query(`
        IF COL_LENGTH('dbo.DUNG_CU_KHO', 'NhomPOS') IS NULL ALTER TABLE dbo.DUNG_CU_KHO ADD NhomPOS NVARCHAR(40) NULL;
        IF COL_LENGTH('dbo.DUNG_CU_KHO', 'PhanTramGiam') IS NULL ALTER TABLE dbo.DUNG_CU_KHO ADD PhanTramGiam INT NOT NULL DEFAULT 0;
        IF COL_LENGTH('dbo.DUNG_CU_KHO', 'NhanTag') IS NULL ALTER TABLE dbo.DUNG_CU_KHO ADD NhanTag NVARCHAR(30) NULL;
        IF COL_LENGTH('dbo.DUNG_CU_KHO', 'LaNoiBat') IS NULL ALTER TABLE dbo.DUNG_CU_KHO ADD LaNoiBat BIT NOT NULL DEFAULT 0;
        IF COL_LENGTH('dbo.DUNG_CU_KHO', 'TienCocThue') IS NULL ALTER TABLE dbo.DUNG_CU_KHO ADD TienCocThue DECIMAL(18,0) NOT NULL DEFAULT 0;
        IF COL_LENGTH('dbo.DUNG_CU_KHO', 'SoLuongDangThue') IS NULL ALTER TABLE dbo.DUNG_CU_KHO ADD SoLuongDangThue INT NOT NULL DEFAULT 0;
        IF COL_LENGTH('dbo.DUNG_CU_KHO', 'SoLuongChoUV') IS NULL ALTER TABLE dbo.DUNG_CU_KHO ADD SoLuongChoUV INT NOT NULL DEFAULT 0;
        IF COL_LENGTH('dbo.DUNG_CU_KHO', 'HinhAnhPOS') IS NULL ALTER TABLE dbo.DUNG_CU_KHO ADD HinhAnhPOS NVARCHAR(255) NULL;
      `);

      // 2. Bảng Nhật ký Cho thuê & Khử khuẩn UV
      await pool.request().query(`
        IF OBJECT_ID('dbo.NHAT_KY_THUE_UV', 'U') IS NULL
        CREATE TABLE dbo.NHAT_KY_THUE_UV (
          MaThue INT IDENTITY(1,1) PRIMARY KEY,
          MaPhien INT NULL,
          MaDungCu VARCHAR(20) NOT NULL,
          TenDichVu NVARCHAR(120) NOT NULL,
          SoLuong INT NOT NULL DEFAULT 1,
          TienThue DECIMAL(18,0) NOT NULL DEFAULT 0,
          TienCoc DECIMAL(18,0) NOT NULL DEFAULT 0,
          TenKhach NVARCHAR(120) NULL,
          MaVongTayQR VARCHAR(50) NULL,
          TrangThai NVARCHAR(30) NOT NULL DEFAULT N'DangThue',
          ThoiGianThue DATETIME NOT NULL DEFAULT GETDATE(),
          ThoiGianTra DATETIME NULL,
          ThoiGianXongUV DATETIME NULL,
          MaQL VARCHAR(20) NULL
        );
      `);

      // 3. Bảng Hóa đơn Pro-Shop & F&B (hỗ trợ in K80 & in lại Bản sao)
      await pool.request().query(`
        IF OBJECT_ID('dbo.HOA_DON_PROSHOP', 'U') IS NULL
        CREATE TABLE dbo.HOA_DON_PROSHOP (
          MaHD VARCHAR(30) PRIMARY KEY,
          MaPX VARCHAR(20) NULL,
          NgayLap DATETIME NOT NULL DEFAULT GETDATE(),
          CheDoKhach NVARCHAR(30) NOT NULL,
          MaPhien INT NULL,
          MaHV VARCHAR(20) NULL,
          TenKhach NVARCHAR(120) NULL,
          HangThanhVien NVARCHAR(40) NULL,
          PhuongThucTT NVARCHAR(30) NOT NULL,
          TamTinh DECIMAL(18,0) NOT NULL DEFAULT 0,
          GiamGia DECIMAL(18,0) NOT NULL DEFAULT 0,
          LyDoGiam NVARCHAR(120) NULL,
          TienCocThue DECIMAL(18,0) NOT NULL DEFAULT 0,
          TongThanhToan DECIMAL(18,0) NOT NULL DEFAULT 0,
          SoDuViConLai DECIMAL(18,0) NULL,
          ChiTietJSON NVARCHAR(MAX) NULL,
          GhiChu NVARCHAR(255) NULL,
          MaQL VARCHAR(20) NULL,
          SoLanIn INT NOT NULL DEFAULT 1
        );
      `);

      schemaInfo = await detectSchema(pool);

      // 4. Nạp các mã Khu Kinh doanh còn thiếu (không đụng DC01, DC02, DC_HT*)
      for (const it of SEED_ITEMS) {
        const imgUrl = findImageFile(it.ma);
        const ex = await pool.request()
          .input('ma', sql.VarChar(20), it.ma)
          .query(`SELECT MaDungCu, NhomPOS FROM dbo.DUNG_CU_KHO WHERE MaDungCu = @ma`);

        if (!ex.recordset.length) {
          const colNames = [schemaInfo.colMa, schemaInfo.colTen, schemaInfo.colGiaBan, schemaInfo.colGiaNhap, schemaInfo.colTon, 'NhomPOS', 'PhanTramGiam', 'NhanTag', 'LaNoiBat', 'TienCocThue', 'HinhAnhPOS'];
          const valParams = ['@ma', '@ten', '@giaBan', '@giaNhap', '@ton', '@nhom', '@giam', '@tag', '@noiBat', '@coc', '@img'];
          const req = pool.request()
            .input('ma', sql.VarChar(20), it.ma)
            .input('ten', sql.NVarChar(150), it.ten)
            .input('giaBan', sql.Decimal(18, 0), it.giaBan)
            .input('giaNhap', sql.Decimal(18, 0), it.giaNhap)
            .input('ton', sql.Int, it.ton)
            .input('nhom', sql.NVarChar(40), it.nhom)
            .input('giam', sql.Int, it.giam || 0)
            .input('tag', sql.NVarChar(30), it.tag || null)
            .input('noiBat', sql.Bit, it.noiBat ? 1 : 0)
            .input('coc', sql.Decimal(18, 0), it.coc || 0)
            .input('img', sql.NVarChar(255), imgUrl);

          if (schemaInfo.colLoai) {
            colNames.push(schemaInfo.colLoai);
            valParams.push('@loai');
            req.input('loai', sql.NVarChar(60), schemaInfo.loaiKDValue);
          }
          if (schemaInfo.colDvt) {
            colNames.push(schemaInfo.colDvt);
            valParams.push('@dvt');
            req.input('dvt', sql.NVarChar(30), it.dvt || 'Cái');
          }
          if (schemaInfo.colAnh) {
            colNames.push(schemaInfo.colAnh);
            valParams.push('@img');
          }

          await req.query(`INSERT INTO dbo.DUNG_CU_KHO (${colNames.map(c => `[${c}]`).join(', ')}) VALUES (${valParams.join(', ')})`);
        } else if (!ex.recordset[0].NhomPOS) {
          await pool.request()
            .input('ma', sql.VarChar(20), it.ma)
            .input('nhom', sql.NVarChar(40), it.nhom)
            .input('giam', sql.Int, it.giam || 0)
            .input('tag', sql.NVarChar(30), it.tag || null)
            .input('noiBat', sql.Bit, it.noiBat ? 1 : 0)
            .input('coc', sql.Decimal(18, 0), it.coc || 0)
            .input('img', sql.NVarChar(255), imgUrl)
            .query(`
              UPDATE dbo.DUNG_CU_KHO
              SET NhomPOS = @nhom, PhanTramGiam = @giam, NhanTag = @tag, LaNoiBat = @noiBat, TienCocThue = @coc, HinhAnhPOS = @img
              WHERE MaDungCu = @ma
            `);
        } else {
          await pool.request()
            .input('ma', sql.VarChar(20), it.ma)
            .input('img', sql.NVarChar(255), imgUrl)
            .query(`UPDATE dbo.DUNG_CU_KHO SET HinhAnhPOS = @img WHERE MaDungCu = @ma`);
        }
      }

            try {
        const ckRes = await pool.request().query(`
          SELECT definition FROM sys.check_constraints
          WHERE parent_object_id = OBJECT_ID('dbo.PHAT_SINH_PHIEN_BOI') AND definition LIKE '%LoaiDichVu%'
        `);
        const vals = [];
        for (const row of ckRes.recordset) {
          const matches = String(row.definition || '').matchAll(/N?'([^']+)'/g);
          for (const m of matches) {
            if (m[1] && !vals.includes(m[1])) vals.push(m[1]);
          }
        }
        allowedLoaiDV = vals;
        await pool.request().query(`UPDATE dbo.DUNG_CU_KHO SET [${schemaInfo.colTen}] = REPLACE([${schemaInfo.colTen}], N' (UV)', N'') WHERE [${schemaInfo.colMa}] LIKE 'TH_%'`);
      console.log('[Pro-Shop & UV] LoaiDichVu hop le:', allowedLoaiDV.join(', ') || '(khong rang buoc)');
      } catch {}
      console.log('[Pro-Shop & UV] Đã khởi tạo & đồng bộ 62 sản phẩm Khu Kinh doanh.');
      return schemaInfo;
    })().catch(err => {
      initPromise = null;
      console.error('[Pro-Shop & UV] Lỗi khởi tạo:', err.message);
      throw err;
    });
    return initPromise;
  }

  // Tự chuyển các dụng cụ thuê thuộc phiên bơi đã Check-out sang hàng chờ khử khuẩn UV
  async function reconcileReturnedUV(pool) {
    try {
      const doneRes = await pool.request().query(`
        SELECT uv.MaThue, uv.MaDungCu, uv.SoLuong
        FROM dbo.NHAT_KY_THUE_UV uv
        JOIN dbo.PHIEN_BOI pb ON pb.MaPhien = uv.MaPhien
        WHERE uv.TrangThai = N'DangThue' AND pb.TrangThai <> N'DangBoi'
      `);
      for (const row of doneRes.recordset) {
        await pool.request().input('mt', sql.Int, row.MaThue).query(`
          UPDATE dbo.NHAT_KY_THUE_UV SET TrangThai = N'ChoUV', ThoiGianTra = GETDATE() WHERE MaThue = @mt
        `);
        await pool.request().input('ma', sql.VarChar(20), row.MaDungCu).input('sl', sql.Int, row.SoLuong).query(`
          UPDATE dbo.DUNG_CU_KHO
          SET SoLuongDangThue = CASE WHEN SoLuongDangThue >= @sl THEN SoLuongDangThue - @sl ELSE 0 END,
              SoLuongChoUV = SoLuongChoUV + @sl
          WHERE MaDungCu = @ma
        `);
      }
    } catch {}
  }

  // Hook để routes-veboi.js gọi khi bấm 4 nút bán nhanh trong khung Quét vòng mua đồ
  app.locals.proShopSyncBanCheo = async function ({ maPhien, maDungCu, tenDichVu, sl, giaSauUuDai, validMaQL, maVongTayQR, tenKhach }) {
    try {
      if (!maDungCu) return;
      const pool = await poolPromise;
      const s = await ensureProShopReady();
      const qty = Math.max(1, Number(sl || 1));
      if (maDungCu.startsWith('TH_')) {
        const dcRes = await pool.request().input('ma', sql.VarChar(20), maDungCu)
          .query(`SELECT SoLuongTon, TienCocThue FROM dbo.DUNG_CU_KHO WHERE MaDungCu = @ma`);
        if (dcRes.recordset.length) {
          await pool.request().input('ma', sql.VarChar(20), maDungCu).input('sl', sql.Int, qty).query(`
            UPDATE dbo.DUNG_CU_KHO
            SET SoLuongTon = CASE WHEN SoLuongTon >= @sl THEN SoLuongTon - @sl ELSE 0 END,
                SoLuongDangThue = SoLuongDangThue + @sl
            WHERE MaDungCu = @ma
          `);
          await pool.request()
            .input('mp', sql.Int, maPhien)
            .input('ma', sql.VarChar(20), maDungCu)
            .input('ten', sql.NVarChar(120), tenDichVu)
            .input('sl', sql.Int, qty)
            .input('tt', sql.Decimal(18, 0), Number(giaSauUuDai || 0) * qty)
            .input('coc', sql.Decimal(18, 0), Number(dcRes.recordset[0].TienCocThue || 0) * qty)
            .input('kh', sql.NVarChar(120), tenKhach || 'Khách đang bơi')
            .input('qr', sql.VarChar(50), maVongTayQR || '')
            .input('ql', sql.VarChar(20), validMaQL)
            .query(`
              INSERT INTO dbo.NHAT_KY_THUE_UV (MaPhien, MaDungCu, TenDichVu, SoLuong, TienThue, TienCoc, TenKhach, MaVongTayQR, TrangThai, MaQL)
              VALUES (@mp, @ma, @ten, @sl, @tt, @coc, @kh, @qr, N'DangThue', @ql)
            `);
        }
      } else {
        const dcRes = await pool.request().input('ma', sql.VarChar(20), maDungCu)
          .query(`SELECT [${s.colGiaNhap}] AS GiaNhap FROM dbo.DUNG_CU_KHO WHERE MaDungCu = @ma`);
        if (dcRes.recordset.length) {
          const maPX = 'PX' + Date.now().toString().slice(-10) + Math.floor(Math.random() * 90 + 10);
          const giaVon = Number(dcRes.recordset[0].GiaNhap || 0);
          const tongTien = Number(giaSauUuDai || 0) * qty;
          await pool.request()
            .input('MaPX', sql.VarChar(20), maPX)
            .input('MaQL', sql.VarChar(20), validMaQL)
            .input('LoaiXuat', sql.VarChar(30), 'BanLe')
            .input('TongTien', sql.Decimal(18, 0), tongTien)
            .input('GhiChu', sql.NVarChar(255), `Bán chéo vòng ${maVongTayQR || maPhien}`)
            .query(`INSERT INTO dbo.PHIEU_XUAT_KHO (MaPX, NgayXuat, MaQL, LoaiXuat, MaPDK, TongTien, GhiChu) VALUES (@MaPX, GETDATE(), @MaQL, @LoaiXuat, NULL, @TongTien, @GhiChu)`);

          const trg = await pool.request().query(`SELECT COUNT(*) AS Cnt FROM sys.triggers WHERE parent_id = OBJECT_ID('dbo.CHI_TIET_XUAT_KHO') AND is_disabled = 0`);
          const coTrg = Number(trg.recordset[0]?.Cnt || 0) > 0;
          await pool.request()
            .input('MaPX', sql.VarChar(20), maPX)
            .input('MaDungCu', sql.VarChar(20), maDungCu)
            .input('SoLuong', sql.Int, qty)
            .input('DonGiaXuat', sql.Decimal(18, 0), Number(giaSauUuDai || 0))
            .input('GiaVon', sql.Decimal(18, 0), giaVon)
            .query(`INSERT INTO dbo.CHI_TIET_XUAT_KHO (MaPX, MaDungCu, SoLuong, DonGiaXuat, GiaVon) VALUES (@MaPX, @MaDungCu, @SoLuong, @DonGiaXuat, @GiaVon)`);
          if (!coTrg) {
            await pool.request().input('ma', sql.VarChar(20), maDungCu).input('sl', sql.Int, qty)
              .query(`UPDATE dbo.DUNG_CU_KHO SET SoLuongTon = CASE WHEN SoLuongTon >= @sl THEN SoLuongTon - @sl ELSE 0 END WHERE MaDungCu = @ma`);
          }
        }
      }
    } catch (e) {
      console.error('[Pro-Shop sync ban-cheo]', e.message);
    }
  };

  // Tự chạy khởi tạo sau khi server khởi động
  setTimeout(() => { ensureProShopReady().catch(() => {}); }, 1200);

  // =========================================================================
  // 1. DANH MỤC PRO-SHOP, TOP BÁN CHẠY TỰ ĐỘNG, COMBO & DANH SÁCH VÒNG ĐANG BƠI
  // =========================================================================
  app.get('/api/proshop/catalog', async (req, res) => {
    try {
      const pool = await poolPromise;
      const s = await ensureProShopReady();
      await reconcileReturnedUV(pool);

      const dvtSel = s.colDvt ? `ISNULL(dc.[${s.colDvt}], N'Cái')` : `N'Cái'`;
      const [prodRes, salesRes, sessionsRes, uvRes] = await Promise.all([
        pool.request().query(`
          SELECT
            dc.[${s.colMa}] AS MaDungCu,
            dc.[${s.colTen}] AS TenDungCu,
            ${dvtSel} AS DonViTinh,
            ISNULL(dc.[${s.colGiaBan}], 0) AS GiaBan,
            ISNULL(dc.[${s.colGiaNhap}], 0) AS GiaNhap,
            ISNULL(dc.[${s.colTon}], 0) AS SoLuongTon,
            ISNULL(dc.NhomPOS, N'PK_Boi') AS NhomPOS,
            ISNULL(dc.PhanTramGiam, 0) AS PhanTramGiam,
            dc.NhanTag,
            ISNULL(dc.LaNoiBat, 0) AS LaNoiBat,
            ISNULL(dc.TienCocThue, 0) AS TienCocThue,
            ISNULL(dc.SoLuongDangThue, 0) AS SoLuongDangThue,
            ISNULL(dc.SoLuongChoUV, 0) AS SoLuongChoUV,
            dc.HinhAnhPOS
          FROM dbo.DUNG_CU_KHO dc
          WHERE dc.NhomPOS IS NOT NULL
             OR dc.[${s.colMa}] LIKE 'DC_KD%'
             OR dc.[${s.colMa}] LIKE 'FB_%'
             OR dc.[${s.colMa}] LIKE 'TH_%'
          ORDER BY dc.[${s.colMa}]
        `),
        pool.request().query(`
          SELECT ct.MaDungCu, SUM(ct.SoLuong) AS DaBan
          FROM dbo.CHI_TIET_XUAT_KHO ct
          JOIN dbo.PHIEU_XUAT_KHO px ON px.MaPX = ct.MaPX
          WHERE px.LoaiXuat = 'BanLe' AND px.NgayXuat >= DATEADD(DAY, -30, GETDATE())
          GROUP BY ct.MaDungCu
        `),
        pool.request().query(`
          SELECT pb.*,
                 hv.HoTen AS HoTenHV,
                 hv.SoDienThoai,
                 ISNULL(hv.HangThanhVien, N'Thường') AS HangThanhVien,
                 ISNULL(ch.DaKichHoatVi, 0) AS CoVi,
                 ISNULL(ch.SoDuVi, 0) AS SoDuVi,
                 hv.HanMucChiTieuNgay
          FROM dbo.PHIEN_BOI pb
          LEFT JOIN dbo.HOC_VIEN hv ON hv.MaHV = pb.MaHV
          LEFT JOIN dbo.HOC_VIEN ch ON ISNULL(hv.ChuHoID, hv.MaHV) = ch.MaHV
          WHERE pb.TrangThai = N'DangBoi' AND ISNULL(pb.MaVongTayQR, N'') NOT LIKE N'KHONG-TU%' AND (pb.MaTu IS NOT NULL OR LTRIM(RTRIM(ISNULL(pb.MaVongTayQR, N''))) <> N'')
          ORDER BY pb.MaPhien DESC
        `).catch(() => ({ recordset: [] })),
        pool.request().query(`
          SELECT
            SUM(CASE WHEN TrangThai = N'DangThue' THEN SoLuong ELSE 0 END) AS DangThue,
            SUM(CASE WHEN TrangThai = N'ChoUV' THEN SoLuong ELSE 0 END) AS ChoUV
          FROM dbo.NHAT_KY_THUE_UV
        `)
      ]);

      const salesMap = new Map();
      for (const r of salesRes.recordset) salesMap.set(r.MaDungCu, Number(r.DaBan || 0));

      const products = prodRes.recordset.map(p => {
        const giaBan = Number(p.GiaBan || 0);
        const giam = Math.max(0, Math.min(80, Number(p.PhanTramGiam || 0)));
        const giaSauGiam = giam > 0 ? Math.round((giaBan * (100 - giam)) / 100) : giaBan;
        return {
          ...p,
          GiaBan: giaBan,
          GiaNhap: Number(p.GiaNhap || 0),
          SoLuongTon: Number(p.SoLuongTon || 0),
          PhanTramGiam: giam,
          GiaSauGiam: giaSauGiam,
          LaNoiBat: Boolean(p.LaNoiBat),
          DaBan30Ngay: salesMap.get(p.MaDungCu) || 0,
          HinhAnh: findImageFile(p.MaDungCu)
        };
      });

      // Xác định Top 8 Bán chạy tự động (ưu tiên DaBan30Ngay > 0, bù thêm món LaNoiBat khi mới vận hành)
      const ranked = [...products]
        .filter(p => p.DaBan30Ngay > 0)
        .sort((a, b) => b.DaBan30Ngay - a.DaBan30Ngay)
        .slice(0, 8)
        .map(p => p.MaDungCu);
      const topSet = new Set(ranked);
      if (topSet.size < 8) {
        for (const p of products) {
          if (p.LaNoiBat && !topSet.has(p.MaDungCu)) {
            topSet.add(p.MaDungCu);
            if (topSet.size >= 8) break;
          }
        }
      }
      products.forEach(p => { p.LaBanChay = topSet.has(p.MaDungCu); });

      const prodMap = new Map(products.map(p => [p.MaDungCu, p]));
      const combos = COMBOS.map(cb => {
        let giaLe = 0;
        let conHang = true;
        const chiTiet = cb.items.map(ci => {
          const p = prodMap.get(ci.maDungCu);
          if (!p || p.SoLuongTon < ci.soLuong) conHang = false;
          giaLe += (p ? p.GiaBan : 0) * ci.soLuong;
          return { ...ci, ten: p?.TenDungCu || ci.maDungCu, donGia: p?.GiaBan || 0, ton: p?.SoLuongTon || 0 };
        });
        return { ...cb, giaLe, giaCombo: Math.max(0, giaLe - cb.giamVND), conHang, chiTiet };
      });

      res.json({
        products,
        combos,
        activeSessions: (sessionsRes.recordset || []).map(r => ({
          MaPhien: r.MaPhien,
          MaTu: r.MaTu || r.MaTuDo || r.SoTu || r.MaVongTayQR || ('#' + r.MaPhien),
          MaVongTayQR: r.MaVongTayQR || '',
          MaHV: r.MaHV || null,
          TenKhach: r.HoTenHV || r.TenKhachVangLai || ('Khách vãng lai #' + r.MaPhien),
          SoDienThoai: r.SoDienThoai || '',
          HangThanhVien: r.HangThanhVien || 'Thường',
          CoVi: Boolean(r.CoVi),
          SoDuVi: Number(r.SoDuVi || 0),
          HanMucChiTieuNgay: r.HanMucChiTieuNgay || null
        })),
        uvSummary: {
          dangThue: Number(uvRes.recordset[0]?.DangThue || 0),
          choUV: Number(uvRes.recordset[0]?.ChoUV || 0)
        }
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 2. TRA CỨU HỘI VIÊN BẰNG SĐT / MÃ HV (CHO CHẾ ĐỘ HỘI VIÊN MUA TẠI QUẦY)
  // =========================================================================
  app.get('/api/proshop/khach-hang', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q) return res.json([]);
      const pool = await poolPromise;
      const r = await pool.request()
        .input('q', sql.NVarChar(100), `%${q}%`)
        .query(`
          SELECT TOP 8
            hv.MaHV, hv.HoTen, hv.SoDienThoai,
            ISNULL(hv.HangThanhVien, N'Thường') AS HangThanhVien,
            ISNULL(ch.DaKichHoatVi, 0) AS CoVi,
            ISNULL(ch.SoDuVi, 0) AS SoDuVi,
            hv.ChuHoID, hv.HanMucChiTieuNgay
          FROM dbo.HOC_VIEN hv
          LEFT JOIN dbo.HOC_VIEN ch ON ISNULL(hv.ChuHoID, hv.MaHV) = ch.MaHV
          WHERE hv.SoDienThoai LIKE @q OR hv.MaHV LIKE @q OR hv.HoTen LIKE @q
          ORDER BY hv.MaHV
        `);
      res.json(r.recordset.map(x => ({ ...x, PhanTramHang: tierDiscountPct(x.HangThanhVien) })));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 3. THANH TOÁN POS (3 CHẾ ĐỘ: KHÁCH LẺ | VÒNG QR | HỘI VIÊN) + K80 + UV
  // =========================================================================
  app.post('/api/proshop/thanh-toan', async (req, res) => {
    try {
      const pool = await poolPromise;
      const s = await ensureProShopReady();
      const {
        cheDoKhach = 'KhachLe', // KhachLe | VongQR | HoiVien
        maPhien = null,
        maHV = null,
        tenKhachLe = '',
        phuongThucTT = 'TienMat', // TienMat | ChuyenKhoan | ViTraTruoc | GhiSoVong
        items = [],
        comboIds = [],
        ghiChu = '',
        maQL = null
      } = req.body || {};

      if (!Array.isArray(items) || !items.length) {
        return res.status(400).json({ error: 'Giỏ hàng đang trống.' });
      }

      const validMaQL = await resolveMaQL(pool, maQL);

      // Gom các món trùng trong payload
      const merged = new Map();
      for (const raw of items) {
        const ma = String(raw.maDungCu || '').trim();
        const sl = Math.max(1, parseInt(raw.soLuong, 10) || 1);
        if (!ma) continue;
        merged.set(ma, (merged.get(ma) || 0) + sl);
      }

      // Kiểm tra sản phẩm & tồn kho thực tế
      const lineItems = [];
      let coDoThue = false;
      for (const [ma, sl] of merged.entries()) {
        const r = await pool.request().input('ma', sql.VarChar(20), ma).query(`
          SELECT
            [${s.colMa}] AS MaDungCu,
            [${s.colTen}] AS TenDungCu,
            ISNULL([${s.colGiaBan}], 0) AS GiaBan,
            ISNULL([${s.colGiaNhap}], 0) AS GiaNhap,
            ISNULL([${s.colTon}], 0) AS SoLuongTon,
            ISNULL(NhomPOS, N'PK_Boi') AS NhomPOS,
            ISNULL(PhanTramGiam, 0) AS PhanTramGiam,
            ISNULL(TienCocThue, 0) AS TienCocThue
          FROM dbo.DUNG_CU_KHO WHERE [${s.colMa}] = @ma
        `);
        if (!r.recordset.length) return res.status(400).json({ error: `Không tìm thấy mã sản phẩm ${ma}.` });
        const dbIt = r.recordset[0];
        if (Number(dbIt.SoLuongTon) < sl) {
          return res.status(400).json({ error: `"${dbIt.TenDungCu}" chỉ còn ${dbIt.SoLuongTon}, không đủ bán ${sl}.` });
        }
        const isRental = dbIt.NhomPOS === 'Thue_UV' || ma.startsWith('TH_');
        if (isRental) coDoThue = true;
        lineItems.push({
          maDungCu: dbIt.MaDungCu,
          tenDungCu: dbIt.TenDungCu,
          nhomPOS: dbIt.NhomPOS,
          isRental,
          soLuong: sl,
          giaGoc: Number(dbIt.GiaBan || 0),
          giaNhap: Number(dbIt.GiaNhap || 0),
          phanTramGiamSP: Math.max(0, Math.min(80, Number(dbIt.PhanTramGiam || 0))),
          tienCocUnit: isRental ? Number(dbIt.TienCocThue || 0) : 0
        });
      }

      // Kiểm tra quy tắc riêng cho đồ Cho thuê UV khi Khách lẻ mua
      if (coDoThue && cheDoKhach === 'KhachLe' && !String(tenKhachLe || '').trim()) {
        return res.status(400).json({ error: 'Đơn có đồ Cho thuê: vui lòng gắn Vòng QR đang bơi hoặc nhập Tên/SĐT khách để thu cọc đối chiếu.' });
      }

      // Lấy thông tin Phiên bơi hoặc Hội viên
      let phienInfo = null;
      let hvInfo = null;
      if (cheDoKhach === 'VongQR') {
        if (!maPhien) return res.status(400).json({ error: 'Vui lòng chọn Vòng tay QR đang bơi.' });
        const pr = await pool.request().input('mp', sql.Int, Number(maPhien)).query(`
          SELECT pb.*, hv.HoTen, hv.HangThanhVien, hv.ChuHoID, hv.HanMucChiTieuNgay,
                 ISNULL(ch.DaKichHoatVi, 0) AS CoViHienTai,
                 ISNULL(ch.SoDuVi, 0) AS SoDuViHienTai
          FROM dbo.PHIEN_BOI pb
          LEFT JOIN dbo.HOC_VIEN hv ON hv.MaHV = pb.MaHV
          LEFT JOIN dbo.HOC_VIEN ch ON ISNULL(hv.ChuHoID, hv.MaHV) = ch.MaHV
          WHERE pb.MaPhien = @mp AND pb.TrangThai = N'DangBoi' AND ISNULL(pb.MaVongTayQR, N'') NOT LIKE N'KHONG-TU%' AND (pb.MaTu IS NOT NULL OR LTRIM(RTRIM(ISNULL(pb.MaVongTayQR, N''))) <> N'')
        `);
        if (!pr.recordset.length) return res.status(400).json({ error: 'Phiên vòng tay QR không tồn tại hoặc đã kết thúc.' });
        phienInfo = pr.recordset[0];
      } else if (cheDoKhach === 'HoiVien') {
        if (!maHV) return res.status(400).json({ error: 'Vui lòng tìm và chọn Hội viên trước khi thanh toán (hoặc chuyển sang Khách lẻ).' });
        const hr = await pool.request().input('id', sql.VarChar(20), maHV).query(`
          SELECT hv.MaHV, hv.HoTen, hv.SoDienThoai, ISNULL(hv.HangThanhVien, N'Thường') AS HangThanhVien,
                 hv.ChuHoID, hv.HanMucChiTieuNgay,
                 ISNULL(ch.DaKichHoatVi, 0) AS CoViHienTai,
                 ISNULL(ch.SoDuVi, 0) AS SoDuViHienTai
          FROM dbo.HOC_VIEN hv
          LEFT JOIN dbo.HOC_VIEN ch ON ISNULL(hv.ChuHoID, hv.MaHV) = ch.MaHV
          WHERE hv.MaHV = @id
        `);
        if (!hr.recordset.length) return res.status(400).json({ error: 'Không tìm thấy thông tin Hội viên đã chọn.' });
        hvInfo = hr.recordset[0];
      }

      // Quy tắc áp 1 mức giảm giá cao nhất (không cộng dồn Sale SP/Combo với Hạng thành viên)
      const hangTV = phienInfo?.HangThanhVien || hvInfo?.HangThanhVien || 'Thường';
      const pctHang = tierDiscountPct(hangTV);
      const tamTinh = lineItems.reduce((sum, i) => sum + i.giaGoc * i.soLuong, 0);

      // Tính giảm theo Sale SP + Combo hợp lệ
      const giamSaleSP = lineItems.reduce((sum, i) => sum + Math.round((i.giaGoc * i.phanTramGiamSP) / 100) * i.soLuong, 0);
      let giamCombo = 0;
      const usedForCombo = new Map(lineItems.map(i => [i.maDungCu, i.soLuong]));
      for (const cid of (Array.isArray(comboIds) ? comboIds : [])) {
        const cb = COMBOS.find(c => c.id === cid);
        if (!cb) continue;
        const ok = cb.items.every(ci => (usedForCombo.get(ci.maDungCu) || 0) >= ci.soLuong);
        if (ok) {
          cb.items.forEach(ci => usedForCombo.set(ci.maDungCu, usedForCombo.get(ci.maDungCu) - ci.soLuong));
          giamCombo += cb.giamVND;
        }
      }
      const tongGiamUuDaiQuay = giamSaleSP + giamCombo;
      const tongGiamTheoHang = pctHang > 0 ? Math.round((tamTinh * pctHang) / 100) : 0;

      let giamGia = 0;
      let lyDoGiam = 'Không áp dụng';
      let modeGiam = 'NONE';
      if (tongGiamTheoHang > 0 && tongGiamTheoHang >= tongGiamUuDaiQuay) {
        giamGia = tongGiamTheoHang;
        lyDoGiam = `Ưu đãi Hạng ${hangTV} (-${pctHang}%) — áp 1 mức cao nhất`;
        modeGiam = 'TIER';
      } else if (tongGiamUuDaiQuay > 0) {
        giamGia = tongGiamUuDaiQuay;
        lyDoGiam = giamCombo > 0 && giamSaleSP > 0
          ? 'Giảm giá SP & Combo — áp 1 mức cao nhất'
          : (giamCombo > 0 ? 'Ưu đãi Combo 1 chạm' : 'Khuyến mãi sản phẩm');
        modeGiam = 'PROMO';
      }

      const tongThanhToan = Math.max(0, tamTinh - giamGia);
      // Nếu gắn Vòng QR đang bơi thì đã giữ cọc tủ chung, không cần thu thêm cọc lẻ; Khách lẻ/Hội viên tại quầy thu cọc đồ thuê
      const tienCocThue = cheDoKhach === 'VongQR'
        ? 0
        : lineItems.reduce((sum, i) => sum + (i.isRental ? i.tienCocUnit * i.soLuong : 0), 0);

      // Phân bổ đơn giá thực thu về từng món để lưu sổ kho/phiên chuẩn số liệu
      const tyLeThuc = tamTinh > 0 ? (tongThanhToan / tamTinh) : 1;
      const finalItems = lineItems.map(i => {
        const dgThuc = Math.round(i.giaGoc * tyLeThuc);
        return { ...i, donGiaThuc: dgThuc, thanhTienThuc: dgThuc * i.soLuong };
      });
      // Điều chỉnh chênh lệch làm tròn vài đồng vào món cuối
      const sumAlloc = finalItems.reduce((s0, i) => s0 + i.thanhTienThuc, 0);
      if (finalItems.length && sumAlloc !== tongThanhToan) {
        finalItems[finalItems.length - 1].thanhTienThuc += (tongThanhToan - sumAlloc);
      }

      // Xử lý Ví trả trước & Hạn mức chi tiêu ngày
      let thucTePT = phuongThucTT;
      let daTruVi = 0;
      let soDuViConLai = null;
      const tenKhach = cheDoKhach === 'VongQR'
        ? `${phienInfo.HoTen || phienInfo.TenKhachVangLai || 'Khách bơi'} (Tủ ${phienInfo.MaTu || phienInfo.MaTuDo || phienInfo.MaVongTayQR || phienInfo.MaPhien})`
        : (cheDoKhach === 'HoiVien' && hvInfo ? hvInfo.HoTen : (String(tenKhachLe || '').trim() || 'Khách lẻ tại quầy'));
      const activeMaHV = cheDoKhach === 'VongQR' ? phienInfo.MaHV : (hvInfo?.MaHV || null);

      if (cheDoKhach === 'VongQR') {
        if (phienInfo.MaHV && phienInfo.CoViHienTai && Number(phienInfo.SoDuViHienTai) >= tongThanhToan) {
          if (phienInfo.HanMucChiTieuNgay) {
            const sp = await pool.request().input('hv', sql.VarChar(20), phienInfo.MaHV).query(`
              SELECT ISNULL(SUM(SoTien), 0) AS DaTieu
              FROM dbo.LICH_SU_GIAO_DICH_VI
              WHERE MaHVNguoiTieu = @hv AND LoaiGD = N'ChiTieu' AND CAST(ThoiGian AS DATE) = CAST(GETDATE() AS DATE)
            `);
            const daTieu = Number(sp.recordset[0]?.DaTieu || 0);
            if (daTieu + tongThanhToan > Number(phienInfo.HanMucChiTieuNgay)) {
              return res.status(400).json({
                error: `Vượt hạn mức chi tiêu ngày phụ huynh cài đặt (${Number(phienInfo.HanMucChiTieuNgay).toLocaleString('vi-VN')}đ/ngày; bé đã tiêu ${daTieu.toLocaleString('vi-VN')}đ hôm nay)!`
              });
            }
          }
          const chuHoID = phienInfo.ChuHoID || phienInfo.MaHV;
          soDuViConLai = Number(phienInfo.SoDuViHienTai) - tongThanhToan;
          await pool.request().input('id', sql.VarChar(20), chuHoID).input('sd', sql.Decimal(18, 0), soDuViConLai)
            .query(`UPDATE dbo.HOC_VIEN SET SoDuVi = @sd WHERE MaHV = @id`);
          await pool.request()
            .input('id', sql.VarChar(20), chuHoID)
            .input('nt', sql.VarChar(20), phienInfo.MaHV)
            .input('st', sql.Decimal(18, 0), tongThanhToan)
            .input('sd', sql.Decimal(18, 0), soDuViConLai)
            .input('mt', sql.NVarChar(255), `Pro-Shop (${finalItems.length} món) — Vòng ${phienInfo.MaVongTayQR}`)
            .input('ql', sql.VarChar(20), validMaQL)
            .query(`INSERT INTO dbo.LICH_SU_GIAO_DICH_VI (MaHV, MaHVNguoiTieu, LoaiGD, SoTien, SoDuSauGD, MoTa, MaQL) VALUES (@id, @nt, N'ChiTieu', @st, @sd, @mt, @ql)`);
          daTruVi = 1;
          thucTePT = 'ViTraTruoc';
        } else {
          thucTePT = 'GhiSoVong';
        }
      } else if (cheDoKhach === 'HoiVien' && phuongThucTT === 'ViTraTruoc') {
        if (!hvInfo || !hvInfo.CoViHienTai) {
          return res.status(400).json({ error: 'Hội viên này chưa kích hoạt Ví trả trước.' });
        }
        if (Number(hvInfo.SoDuViHienTai) < tongThanhToan) {
          return res.status(400).json({ error: `Số dư Ví không đủ (hiện còn ${Number(hvInfo.SoDuViHienTai).toLocaleString('vi-VN')}đ).` });
        }
        const chuHoID = hvInfo.ChuHoID || hvInfo.MaHV;
        soDuViConLai = Number(hvInfo.SoDuViHienTai) - tongThanhToan;
        await pool.request().input('id', sql.VarChar(20), chuHoID).input('sd', sql.Decimal(18, 0), soDuViConLai)
          .query(`UPDATE dbo.HOC_VIEN SET SoDuVi = @sd WHERE MaHV = @id`);
        await pool.request()
          .input('id', sql.VarChar(20), chuHoID)
          .input('nt', sql.VarChar(20), hvInfo.MaHV)
          .input('st', sql.Decimal(18, 0), tongThanhToan)
          .input('sd', sql.Decimal(18, 0), soDuViConLai)
          .input('mt', sql.NVarChar(255), `Mua tại Quầy Pro-Shop (${finalItems.length} món)`)
          .input('ql', sql.VarChar(20), validMaQL)
          .query(`INSERT INTO dbo.LICH_SU_GIAO_DICH_VI (MaHV, MaHVNguoiTieu, LoaiGD, SoTien, SoDuSauGD, MoTa, MaQL) VALUES (@id, @nt, N'ChiTieu', @st, @sd, @mt, @ql)`);
      }

      // 1. Ghi PHIEU_XUAT_KHO + CHI_TIET_XUAT_KHO cho toàn bộ hàng bán lẻ (DC_KD*, FB_*)
      const retailItems = finalItems.filter(i => !i.isRental);
      let maPX = null;
      if (retailItems.length) {
        maPX = 'PX' + Date.now().toString().slice(-10) + Math.floor(Math.random() * 90 + 10);
        const tongBanLe = retailItems.reduce((acc, i) => acc + i.thanhTienThuc, 0);
        const notePX = `POS ${cheDoKhach}: ${tenKhach}${ghiChu ? ' | ' + ghiChu : ''}`.slice(0, 250);
        await pool.request()
          .input('MaPX', sql.VarChar(20), maPX)
          .input('MaQL', sql.VarChar(20), validMaQL)
          .input('LoaiXuat', sql.VarChar(30), 'BanLe')
          .input('TongTien', sql.Decimal(18, 0), tongBanLe)
          .input('GhiChu', sql.NVarChar(255), notePX)
          .query(`INSERT INTO dbo.PHIEU_XUAT_KHO (MaPX, NgayXuat, MaQL, LoaiXuat, MaPDK, TongTien, GhiChu) VALUES (@MaPX, GETDATE(), @MaQL, @LoaiXuat, NULL, @TongTien, @GhiChu)`);

        const trg = await pool.request().query(`SELECT COUNT(*) AS Cnt FROM sys.triggers WHERE parent_id = OBJECT_ID('dbo.CHI_TIET_XUAT_KHO') AND is_disabled = 0`);
        const coTrg = Number(trg.recordset[0]?.Cnt || 0) > 0;

        for (const it of retailItems) {
          await pool.request()
            .input('MaPX', sql.VarChar(20), maPX)
            .input('MaDungCu', sql.VarChar(20), it.maDungCu)
            .input('SoLuong', sql.Int, it.soLuong)
            .input('DonGiaXuat', sql.Decimal(18, 0), it.donGiaThuc)
            .input('GiaVon', sql.Decimal(18, 0), it.giaNhap)
            .query(`INSERT INTO dbo.CHI_TIET_XUAT_KHO (MaPX, MaDungCu, SoLuong, DonGiaXuat, GiaVon) VALUES (@MaPX, @MaDungCu, @SoLuong, @DonGiaXuat, @GiaVon)`);
          if (!coTrg) {
            await pool.request().input('ma', sql.VarChar(20), it.maDungCu).input('sl', sql.Int, it.soLuong)
              .query(`UPDATE dbo.DUNG_CU_KHO SET SoLuongTon = SoLuongTon - @sl WHERE MaDungCu = @ma`);
          }
        }
      }

      // 2. Ghi kho Cho thuê UV cho các món TH_*
      const rentalItems = finalItems.filter(i => i.isRental);
      for (const it of rentalItems) {
        await pool.request().input('ma', sql.VarChar(20), it.maDungCu).input('sl', sql.Int, it.soLuong).query(`
          UPDATE dbo.DUNG_CU_KHO
          SET SoLuongTon = SoLuongTon - @sl, SoLuongDangThue = SoLuongDangThue + @sl
          WHERE MaDungCu = @ma
        `);
        await pool.request()
          .input('mp', sql.Int, cheDoKhach === 'VongQR' ? Number(maPhien) : null)
          .input('ma', sql.VarChar(20), it.maDungCu)
          .input('ten', sql.NVarChar(120), it.tenDungCu)
          .input('sl', sql.Int, it.soLuong)
          .input('tt', sql.Decimal(18, 0), it.thanhTienThuc)
          .input('coc', sql.Decimal(18, 0), cheDoKhach === 'VongQR' ? 0 : it.tienCocUnit * it.soLuong)
          .input('kh', sql.NVarChar(120), tenKhach)
          .input('qr', sql.VarChar(50), phienInfo?.MaVongTayQR || '')
          .input('ql', sql.VarChar(20), validMaQL)
          .query(`
            INSERT INTO dbo.NHAT_KY_THUE_UV (MaPhien, MaDungCu, TenDichVu, SoLuong, TienThue, TienCoc, TenKhach, MaVongTayQR, TrangThai, MaQL)
            VALUES (@mp, @ma, @ten, @sl, @tt, @coc, @kh, @qr, N'DangThue', @ql)
          `);
      }

      // 3. Nếu gắn Vòng QR đang bơi -> đồng bộ 2 chiều thẳng sang PHAT_SINH_PHIEN_BOI
      if (cheDoKhach === 'VongQR') {
        for (const it of finalItems) {
          const loaiDV = pickLoaiDichVu(it.isRental, it.nhomPOS);
          await pool.request()
            .input('mp', sql.Int, Number(maPhien))
            .input('mdc', sql.VarChar(20), it.maDungCu)
            .input('ten', sql.NVarChar(100), it.tenDungCu.slice(0, 95))
            .input('loai', sql.NVarChar(20), loaiDV)
            .input('sl', sql.Int, it.soLuong)
            .input('dg', sql.Decimal(18, 0), it.donGiaThuc)
            .input('tt', sql.Decimal(18, 0), it.thanhTienThuc)
            .input('vi', sql.Bit, daTruVi)
            .query(`
              INSERT INTO dbo.PHAT_SINH_PHIEN_BOI (MaPhien, MaDungCu, TenDichVu, LoaiDichVu, SoLuong, DonGia, ThanhTien, DaThanhToanBangVi)
              VALUES (@mp, @mdc, @ten, @loai, @sl, @dg, @tt, @vi)
            `);
        }
      }

      // 4. Lưu Hóa đơn POS để in K80 & in lại Bản sao
      const maHD = 'HDPS' + Date.now().toString().slice(-10);
      await pool.request()
        .input('MaHD', sql.VarChar(30), maHD)
        .input('MaPX', sql.VarChar(20), maPX)
        .input('CheDoKhach', sql.NVarChar(30), cheDoKhach)
        .input('MaPhien', sql.Int, cheDoKhach === 'VongQR' ? Number(maPhien) : null)
        .input('MaHV', sql.VarChar(20), activeMaHV)
        .input('TenKhach', sql.NVarChar(120), tenKhach)
        .input('HangThanhVien', sql.NVarChar(40), hangTV)
        .input('PhuongThucTT', sql.NVarChar(30), thucTePT)
        .input('TamTinh', sql.Decimal(18, 0), tamTinh)
        .input('GiamGia', sql.Decimal(18, 0), giamGia)
        .input('LyDoGiam', sql.NVarChar(120), lyDoGiam)
        .input('TienCocThue', sql.Decimal(18, 0), tienCocThue)
        .input('TongThanhToan', sql.Decimal(18, 0), tongThanhToan)
        .input('SoDuViConLai', sql.Decimal(18, 0), soDuViConLai)
        .input('ChiTietJSON', sql.NVarChar(sql.MAX), JSON.stringify(finalItems))
        .input('GhiChu', sql.NVarChar(255), String(ghiChu || '').slice(0, 250))
        .input('MaQL', sql.VarChar(20), validMaQL)
        .query(`
          INSERT INTO dbo.HOA_DON_PROSHOP
            (MaHD, MaPX, CheDoKhach, MaPhien, MaHV, TenKhach, HangThanhVien, PhuongThucTT, TamTinh, GiamGia, LyDoGiam, TienCocThue, TongThanhToan, SoDuViConLai, ChiTietJSON, GhiChu, MaQL, SoLanIn)
          VALUES
            (@MaHD, @MaPX, @CheDoKhach, @MaPhien, @MaHV, @TenKhach, @HangThanhVien, @PhuongThucTT, @TamTinh, @GiamGia, @LyDoGiam, @TienCocThue, @TongThanhToan, @SoDuViConLai, @ChiTietJSON, @GhiChu, @MaQL, 1)
        `);

      res.json({
        success: true,
        message: thucTePT === 'GhiSoVong'
          ? `Đã ghi sổ ${tongThanhToan.toLocaleString('vi-VN')}đ vào vòng ${phienInfo.MaTu || phienInfo.MaTuDo || phienInfo.MaVongTayQR || phienInfo.MaPhien}!`
          : `Thanh toán thành công hóa đơn ${maHD} (${(tongThanhToan + tienCocThue).toLocaleString('vi-VN')}đ)!`,
        hoaDon: {
          MaHD: maHD,
          MaPX: maPX,
          NgayLap: new Date().toISOString(),
          CheDoKhach: cheDoKhach,
          TenKhach: tenKhach,
          HangThanhVien: hangTV,
          PhuongThucTT: thucTePT,
          TamTinh: tamTinh,
          GiamGia: giamGia,
          LyDoGiam: lyDoGiam,
          TienCocThue: tienCocThue,
          TongThanhToan: tongThanhToan,
          SoDuViConLai: soDuViConLai,
          MaQL: validMaQL,
          GhiChu: ghiChu,
          items: finalItems,
          isCopy: false
        }
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 4. QUẢN LÝ KHO CHO THUÊ & KHỬ KHUẨN UV
  // =========================================================================
  app.get('/api/proshop/uv', async (req, res) => {
    try {
      const pool = await poolPromise;
      const s = await ensureProShopReady();
      await reconcileReturnedUV(pool);

      const [khoRes, logsRes] = await Promise.all([
        pool.request().query(`
          SELECT [${s.colMa}] AS MaDungCu, [${s.colTen}] AS TenDungCu,
                 ISNULL([${s.colGiaBan}], 0) AS GiaThue,
                 ISNULL(TienCocThue, 0) AS TienCocThue,
                 ISNULL([${s.colTon}], 0) AS SanSang,
                 ISNULL(SoLuongDangThue, 0) AS DangThue,
                 ISNULL(SoLuongChoUV, 0) AS ChoUV
          FROM dbo.DUNG_CU_KHO
          WHERE NhomPOS = N'Thue_UV' OR [${s.colMa}] LIKE 'TH_%'
          ORDER BY [${s.colMa}]
        `),
        pool.request().query(`
          SELECT TOP 60 * FROM dbo.NHAT_KY_THUE_UV
          ORDER BY CASE TrangThai WHEN N'ChoUV' THEN 1 WHEN N'DangThue' THEN 2 ELSE 3 END, MaThue DESC
        `)
      ]);

      res.json({
        kho: khoRes.recordset.map(k => ({ ...k, HinhAnh: findImageFile(k.MaDungCu) })),
        nhatKy: logsRes.recordset
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/proshop/uv/:maThue/thu-hoi', async (req, res) => {
    try {
      const pool = await poolPromise;
      const maThue = Number(req.params.maThue);
      const r = await pool.request().input('mt', sql.Int, maThue).query(`SELECT * FROM dbo.NHAT_KY_THUE_UV WHERE MaThue = @mt`);
      if (!r.recordset.length || r.recordset[0].TrangThai !== 'DangThue') {
        return res.status(400).json({ error: 'Phiếu thuê không còn ở trạng thái Đang cho thuê.' });
      }
      const row = r.recordset[0];
      await pool.request().input('mt', sql.Int, maThue).query(`
        UPDATE dbo.NHAT_KY_THUE_UV SET TrangThai = N'ChoUV', ThoiGianTra = GETDATE() WHERE MaThue = @mt
      `);
      await pool.request().input('ma', sql.VarChar(20), row.MaDungCu).input('sl', sql.Int, row.SoLuong).query(`
        UPDATE dbo.DUNG_CU_KHO
        SET SoLuongDangThue = CASE WHEN SoLuongDangThue >= @sl THEN SoLuongDangThue - @sl ELSE 0 END,
            SoLuongChoUV = SoLuongChoUV + @sl
        WHERE MaDungCu = @ma
      `);
      res.json({ success: true, message: `Đã thu hồi ${row.TenDichVu} ×${row.SoLuong} → chuyển sang Chờ xử lý (giặt / vệ sinh)!` });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/proshop/uv/:maThue/xong-uv', async (req, res) => {
    try {
      const pool = await poolPromise;
      const maThue = Number(req.params.maThue);
      const r = await pool.request().input('mt', sql.Int, maThue).query(`SELECT * FROM dbo.NHAT_KY_THUE_UV WHERE MaThue = @mt`);
      if (!r.recordset.length || r.recordset[0].TrangThai !== 'ChoUV') {
        return res.status(400).json({ error: 'Món này không ở trạng thái Chờ xử lý.' });
      }
      const row = r.recordset[0];
      await pool.request().input('mt', sql.Int, maThue).query(`
        UPDATE dbo.NHAT_KY_THUE_UV SET TrangThai = N'HoanTat', ThoiGianXongUV = GETDATE() WHERE MaThue = @mt
      `);
      await pool.request().input('ma', sql.VarChar(20), row.MaDungCu).input('sl', sql.Int, row.SoLuong).query(`
        UPDATE dbo.DUNG_CU_KHO
        SET SoLuongChoUV = CASE WHEN SoLuongChoUV >= @sl THEN SoLuongChoUV - @sl ELSE 0 END,
            SoLuongTon = SoLuongTon + @sl
        WHERE MaDungCu = @ma
      `);
      res.json({ success: true, message: `Đã xử lý vệ sinh xong ${row.TenDichVu} ×${row.SoLuong} → cộng lại kho Sẵn sàng!` });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/proshop/uv/xong-uv-tat-ca', async (req, res) => {
    try {
      const pool = await poolPromise;
      const list = await pool.request().query(`SELECT MaThue, MaDungCu, SoLuong FROM dbo.NHAT_KY_THUE_UV WHERE TrangThai = N'ChoUV'`);
      for (const row of list.recordset) {
        await pool.request().input('mt', sql.Int, row.MaThue).query(`
          UPDATE dbo.NHAT_KY_THUE_UV SET TrangThai = N'HoanTat', ThoiGianXongUV = GETDATE() WHERE MaThue = @mt
        `);
        await pool.request().input('ma', sql.VarChar(20), row.MaDungCu).input('sl', sql.Int, row.SoLuong).query(`
          UPDATE dbo.DUNG_CU_KHO
          SET SoLuongChoUV = CASE WHEN SoLuongChoUV >= @sl THEN SoLuongChoUV - @sl ELSE 0 END,
              SoLuongTon = SoLuongTon + @sl
          WHERE MaDungCu = @ma
        `);
      }
      res.json({ success: true, message: `Đã hoàn tất xử lý vệ sinh cho ${list.recordset.length} lượt dụng cụ!` });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 5. CHỈNH KHUYẾN MÃI / NHÃN NỔI BẬT NHANH + LỊCH SỬ HÓA ĐƠN K80 (IN LẠI)
  // =========================================================================
  app.put('/api/proshop/san-pham/:maDungCu/khuyen-mai', async (req, res) => {
    try {
      const pool = await poolPromise;
      const s = await ensureProShopReady();
      const ma = req.params.maDungCu;
      const giam = Math.max(0, Math.min(80, parseInt(req.body?.phanTramGiam, 10) || 0));
      const tag = req.body?.nhanTag ? String(req.body.nhanTag).slice(0, 30) : null;
      const noiBat = req.body?.laNoiBat ? 1 : 0;

      await pool.request()
        .input('ma', sql.VarChar(20), ma)
        .input('giam', sql.Int, giam)
        .input('tag', sql.NVarChar(30), tag)
        .input('nb', sql.Bit, noiBat)
        .query(`UPDATE dbo.DUNG_CU_KHO SET PhanTramGiam = @giam, NhanTag = @tag, LaNoiBat = @nb WHERE [${s.colMa}] = @ma`);
      res.json({ success: true, message: `Đã cập nhật khuyến mãi & nhãn cho mã ${ma}!` });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/proshop/hoadon', async (req, res) => {
    try {
      const pool = await poolPromise;
      await ensureProShopReady();
      const r = await pool.request().query(`SELECT TOP 40 * FROM dbo.HOA_DON_PROSHOP ORDER BY NgayLap DESC`);
      res.json(r.recordset.map(h => {
        let items = [];
        try { items = JSON.parse(h.ChiTietJSON || '[]'); } catch {}
        return { ...h, items };
      }));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/proshop/hoadon/:maHD/in-lai', async (req, res) => {
    try {
      const pool = await poolPromise;
      const maHD = req.params.maHD;
      await pool.request().input('id', sql.VarChar(30), maHD)
        .query(`UPDATE dbo.HOA_DON_PROSHOP SET SoLanIn = ISNULL(SoLanIn, 1) + 1 WHERE MaHD = @id`);
      const r = await pool.request().input('id', sql.VarChar(30), maHD)
        .query(`SELECT * FROM dbo.HOA_DON_PROSHOP WHERE MaHD = @id`);
      if (!r.recordset.length) return res.status(404).json({ error: 'Không tìm thấy hóa đơn.' });
      const hd = r.recordset[0];
      let items = [];
      try { items = JSON.parse(hd.ChiTietJSON || '[]'); } catch {}
      res.json({ ...hd, items, isCopy: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
};
const express = require('express');
const sql = require('mssql');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

// ==================== XÁC THỰC PHIÊN (SESSION COOKIE / BEARER) & PHÂN QUYỀN (RBAC) ====================
const SESSION_COOKIE_NAME = 'kn_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const activeSessions = new Map();

function normalizeLoginLane(rawRole) {
    const s = String(rawRole || '').trim().toLowerCase();
    if (!s) return '';
    if (['quanly', 'admin', 'ql'].includes(s)) return 'quanly';
    if (['giaovien', 'hlv', 'huanluyenvien', 'gv'].includes(s)) return 'hlv';
    if (['hocvien', 'hv', 'phuhuynh'].includes(s)) return 'hocvien';
    return s;
}

function signSessionId(sid) {
    return crypto.createHmac('sha256', SESSION_SECRET).update(sid).digest('hex');
}

function createSession(payload) {
    const sid = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const sessionData = {
        ...payload,
        sid,
        createdAt: now,
        expiresAt: now + SESSION_TTL_MS
    };
    activeSessions.set(sid, sessionData);
    return `${sid}.${signSessionId(sid)}`;
}

function verifySessionToken(token) {
    if (!token || typeof token !== 'string') return null;
    const dotIdx = token.indexOf('.');
    if (dotIdx <= 0) return null;
    const sid = token.slice(0, dotIdx);
    const sig = token.slice(dotIdx + 1);
    if (!sid || !sig) return null;
    const expected = signSessionId(sid);
    try {
        const a = Buffer.from(sig, 'hex');
        const b = Buffer.from(expected, 'hex');
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    } catch {
        return null;
    }
    const session = activeSessions.get(sid);
    if (!session) return null;
    if (Date.now() > session.expiresAt) {
        activeSessions.delete(sid);
        return null;
    }
    return session;
}

function revokeSessionToken(token) {
    const session = verifySessionToken(token);
    if (session) activeSessions.delete(session.sid);
}

function revokeSessionsByMaTK(maTK) {
    if (!maTK) return;
    for (const [sid, sess] of activeSessions.entries()) {
        if (sess.maTK === maTK) activeSessions.delete(sid);
    }
}

function parseCookies(cookieHeader) {
    const out = {};
    if (!cookieHeader) return out;
    String(cookieHeader).split(';').forEach(part => {
        const idx = part.indexOf('=');
        if (idx > 0) {
            const k = part.slice(0, idx).trim();
            const v = part.slice(idx + 1).trim();
            try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
        }
    });
    return out;
}

function extractSessionToken(req) {
    const authHeader = String(req.headers.authorization || '');
    if (authHeader.startsWith('Bearer ')) {
        const bearer = authHeader.slice(7).trim();
        if (bearer) return bearer;
    }
    const cookies = parseCookies(req.headers.cookie);
    return cookies[SESSION_COOKIE_NAME] || '';
}

function setSessionCookie(res, token) {
    res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
    );
}

function clearSessionCookie(res) {
    res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`
    );
}

// ==================== BẢO VỆ TRANG HTML CỔNG VAI TRÒ & CHỐNG BFCACHE ====================
function getPortalHomeUrl(roleLane) {
    if (roleLane === 'quanly' || roleLane === 'letan') return '/quanly.html';
    if (roleLane === 'hlv') return '/giaovien.html';
    if (roleLane === 'hocvien') return '/hocvien.html';
    return '/login.html';
}

function setNoCacheHeaders(res) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
}

const PORTAL_HTML_ROLES = {
    '/quanly.html': { file: 'quanly.html', roles: ['quanly', 'letan'] },
    '/giaovien.html': { file: 'giaovien.html', roles: ['hlv'] },
    '/hocvien.html': { file: 'hocvien.html', roles: ['hocvien'] }
};

function portalHtmlAuthGuard(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const pathLower = String(req.path || '').toLowerCase();
    const rule = PORTAL_HTML_ROLES[pathLower];
    if (!rule) return next();

    // Luôn gắn header chống cache & chống bfcache cho mọi trang cổng vai trò
    setNoCacheHeaders(res);

    const token = extractSessionToken(req);
    const session = verifySessionToken(token);
    if (!session) {
        return res.redirect(302, '/login.html');
    }

    if (!rule.roles.includes(session.roleLane)) {
        return res.redirect(302, getPortalHomeUrl(session.roleLane));
    }

    return res.sendFile(path.join(__dirname, 'public', rule.file), {
        cacheControl: false,
        etag: false,
        lastModified: false
    });
}

// Đặt guard HTML vai trò TRƯỚC express.static('public')
app.use(portalHtmlAuthGuard);
app.use(express.static(path.join(__dirname, 'public')));

async function getStudentIdsForMaTK(connOrTx, maTK) {
    if (!maTK) return [];
    const rs = await new sql.Request(connOrTx)
        .input('maTK', sql.VarChar(20), maTK)
        .query(`SELECT MaHV FROM dbo.HOC_VIEN WHERE MaTK = @maTK ORDER BY MaHV`);
    return (rs.recordset || []).map(r => String(r.MaHV).trim()).filter(Boolean);
}

function assertCoachIdentity(req, res, requestedMaGV = '') {
    const sessionMaGV = String(req.user?.maGV || '').trim();
    if (!sessionMaGV) {
        res.status(403).json({ error: 'Không xác định được mã Huấn luyện viên từ phiên đăng nhập.' });
        return null;
    }
    const reqGV = String(requestedMaGV || '').trim();
    if (reqGV && reqGV.toUpperCase() !== 'AUTO' && reqGV !== sessionMaGV) {
        res.status(403).json({ error: 'Bạn không có quyền truy cập hoặc thao tác dữ liệu của Huấn luyện viên khác.' });
        return null;
    }
    return sessionMaGV;
}

function isPublicApiRoute(method, pathNorm) {
    if (method === 'GET' && [
        '/auth/me',
        '/khoahoc',
        '/cahoc',
        '/public/danh-gia',
        '/public/gianhang',
        '/public/su-kien',
        '/public/so-do-lan-boi'
    ].includes(pathNorm)) {
        return true;
    }
    if (method === 'GET' && /^\/public\/chung-nhan\/[^/]+$/.test(pathNorm)) {
        return true;
    }
    if (method === 'POST' && ['/login', '/register', '/logout'].includes(pathNorm)) {
        return true;
    }
    return false;
}

function apiAuthAndRbacGuard(req, res, next) {
    const method = req.method.toUpperCase();
    if (method === 'OPTIONS') return next();

    const pathNorm = (req.path || '/').replace(/\/+$/, '') || '/';
    if (isPublicApiRoute(method, pathNorm)) {
        return next();
    }

    const token = extractSessionToken(req);
    const session = verifySessionToken(token);
    if (!session) {
        return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.' });
    }
    req.user = session;

    const lane = session.roleLane;

    // 0. WHITELIST CHẶT 7 MỤC CHO VAI TRÒ LỄ TÂN
    // 1) Đối soát két ca  2) Quầy Pro-Shop & F&B  3) Bán Thẻ bơi & Nạp Ví  4) Trạm QR & Sơ đồ 80 Tủ
    // 5) Kho dụng cụ & Quà tặng (chỉ xem tồn kho + xuất bán/phát quà tại quầy; CHẶN nhập kho, thêm/sửa/xóa sản phẩm)
    // 6) Sự kiện & Ưu đãi (chỉ xem danh sách + đối chiếu/phát quà; CHẶN tạo/sửa/bật-tắt/xóa sự kiện)
    // 7) Hồ sơ & Mật khẩu cá nhân (IDOR ràng buộc đúng req.user.maTK trong route)
    if (lane === 'letan') {
        const isLeTanWhitelisted =
            pathNorm === '/veboi' || pathNorm.startsWith('/veboi/') ||
            pathNorm === '/proshop' || pathNorm.startsWith('/proshop/') ||
            pathNorm === '/qr' || pathNorm.startsWith('/qr/') ||
            (method === 'GET' && ['/kho/tonghop', '/quanly/kho/tonghop', '/quanly/kho/lich-su-xuat'].includes(pathNorm)) ||
            (method === 'GET' && pathNorm.startsWith('/in-phieu-xuat-kho/')) ||
            (method === 'POST' && ['/kho/phatqua', '/quanly/kho/xuat'].includes(pathNorm)) ||
            (method === 'PUT' && /^\/kho\/phatqua\/[^/]+\/trangthai$/.test(pathNorm)) ||
            (method === 'GET' && ['/quanly/su-kien', '/quanly/su-kien/qua-tang'].includes(pathNorm)) ||
            (method === 'POST' && /^\/quanly\/su-kien\/qua-tang\/[^/]+\/phat$/.test(pathNorm)) ||
            ((method === 'GET' || method === 'PUT') && pathNorm === '/quanly/ho-so') ||
            (method === 'PUT' && pathNorm === '/quanly/doi-mat-khau');
        if (!isLeTanWhitelisted) {
            return res.status(403).json({
                error: 'Tài khoản Lễ tân không có quyền truy cập chức năng Quản trị / Đào tạo / Nhập kho / Quản trị sự kiện này.'
            });
        }
        return next();
    }

    // 1. Nhóm Học viên & Cổng Hội viên (bao gồm Swim Pass & Lì xì Tết PR #20; IDOR kiểm tra chặt theo req.user.maTK trong route)
    if (pathNorm.startsWith('/hoivien/')) {
        if (!['hocvien', 'quanly'].includes(lane)) {
            return res.status(403).json({ error: 'Chức năng này chỉ dành cho Học viên hoặc Quản lý.' });
        }
        return next();
    }
    if (method === 'POST' && pathNorm === '/veboi/vi/han-muc') {
        if (!['hocvien', 'quanly'].includes(lane)) {
            return res.status(403).json({ error: 'Chức năng này chỉ dành cho Học viên, Lễ tân hoặc Quản lý.' });
        }
        return next();
    }
    // 1b. Sổ liên lạc bơi Online & Lịch sử chuyển lớp
    // - GET /hocvien/:maHV/(so-lien-lac|nhat-ky-hoc|lich-su-chuyen-lop): Học viên (chính mình), HLV (lớp mình dạy), Quản lý (tất cả); Lễ tân đã bị chặn 403 ở mục 0
    if (method === 'GET' && /^\/hocvien\/[^/]+\/(so-lien-lac|nhat-ky-hoc|lich-su-chuyen-lop)$/.test(pathNorm)) {
        if (!['hocvien', 'hlv', 'quanly'].includes(lane)) {
            return res.status(403).json({ error: 'Bạn không có quyền xem sổ liên lạc học viên.' });
        }
        return next();
    }
    // - POST /hocvien/:maHV/chuyen-lop: chỉ Quản lý
    if (method === 'POST' && /^\/hocvien\/[^/]+\/chuyen-lop$/.test(pathNorm)) {
        if (lane !== 'quanly') {
            return res.status(403).json({ error: 'Chỉ tài khoản Quản lý mới được phép chuyển lớp cho học viên.' });
        }
        return next();
    }

    if (pathNorm.startsWith('/hocvien/') || pathNorm === '/danhgia-hlv' || pathNorm === '/phanhoi') {
        if (lane !== 'hocvien') {
            return res.status(403).json({ error: 'Chức năng này chỉ dành cho tài khoản Học viên.' });
        }
        return next();
    }

    // 2a. Hộ chiếu kỹ năng & cập nhật nhật ký điểm danh do HLV hoặc Quản lý thực hiện
    if (pathNorm.startsWith('/giaovien/ho-chieu/') || (method === 'PUT' && /^\/giaovien\/diem-danh\/[^/]+\/nhat-ky$/.test(pathNorm))) {
        if (!['hlv', 'quanly'].includes(lane)) {
            return res.status(403).json({ error: 'Chức năng này chỉ dành cho Huấn luyện viên hoặc Quản lý.' });
        }
        return next();
    }

    // 2. Nhóm Huấn luyện viên / Giáo viên (/api/giaovien/*, không gồm GET /api/giaovien của Quản lý)
    if (pathNorm.startsWith('/giaovien/')) {
        if (lane !== 'hlv') {
            return res.status(403).json({ error: 'Chức năng này chỉ dành cho Huấn luyện viên.' });
        }
        return next();
    }

    // 3. Nhóm Quét QR & đề xuất học bù (Quản lý hoặc HLV; Lễ tân đã kiểm soát theo whitelist ở mục 0)
    if (pathNorm.startsWith('/qr/') || (method === 'POST' && pathNorm === '/hocbu')) {
        if (!['hlv', 'quanly'].includes(lane)) {
            return res.status(403).json({ error: 'Chức năng này chỉ dành cho Quản lý hoặc Huấn luyện viên.' });
        }
        return next();
    }

    // 4. Thời khóa biểu (Học viên, HLV, Quản lý được xem; Lễ tân đã bị chặn ở mục 0)
    if (method === 'GET' && pathNorm.startsWith('/thoikhoabieu/')) {
        return next();
    }

    // 5. Toàn bộ API quản trị còn lại -> chỉ Quản lý
    if (lane !== 'quanly') {
        return res.status(403).json({ error: 'Chức năng này chỉ dành cho tài khoản Quản lý.' });
    }
    return next();
}

app.use('/api', apiAuthAndRbacGuard);

// Cấu hình kết nối SQL Server
const dbConfig = {
    user: 'sa',
    password: '123',
    server: '127.0.0.1',
    port: 1433,
    database: 'QUANLY_BOILOI_KINHNGU',
    options: {
        encrypt: false,
        trustServerCertificate: true
    }
};
let pool
let poolPromise = sql.connect(dbConfig)
    .then(p => {
        pool=p;
        console.log('Đã kết nối SQL Server: QUANLY_BOILOI_KINHNGU');
        return p;
    })
    .catch(err => {
        console.error('Lỗi kết nối SQL Server:', err);
        throw err;
    });

// 1. API lấy danh sách Khóa học kèm Số lớp đang mở (không trả DonGiaHLV nội bộ)
app.get('/api/khoahoc', async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT
                kh.MaKhoaHoc,
                kh.TenKhoaHoc,
                kh.CapDo,
                kh.LoaiLop,
                kh.HocPhiNiemyet,
                kh.SoBuoiChuan,
                kh.SiSoToiDa,
                kh.MoTaNoiDung,
                (
                    SELECT COUNT(*)
                    FROM dbo.LOP_HOC lh
                    WHERE lh.MaKhoaHoc = kh.MaKhoaHoc
                      AND lh.TrangThaiLop = N'DangMo'
                ) AS SoLopDangMo
            FROM dbo.KHOA_HOC kh
            ORDER BY kh.MaKhoaHoc
        `);
        res.json(result.recordset);
    } catch (err) {
        console.error('Lỗi lấy danh sách khóa học:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1a. API lấy danh mục Ca học chuẩn HH:mm
app.get('/api/cahoc', async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT
                MaCa,
                TenCa,
                CONVERT(VARCHAR(5), GioBatDau, 108) AS GioBatDau,
                CONVERT(VARCHAR(5), GioKetThuc, 108) AS GioKetThuc
            FROM dbo.CA_HOC
            ORDER BY GioBatDau, MaCa
        `);
        res.json(result.recordset);
    } catch (err) {
        console.error('Lỗi lấy danh mục ca học:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1b-public. API công khai Gian hàng dụng cụ (không trả GiaNhap, phatQua hay dữ liệu nội bộ)
app.get('/api/public/gianhang', async (req, res) => {
    try {
        const pool = await poolPromise;
        const dcRes = await pool.request().query(`
            SELECT
                MaDungCu,
                TenDungCu,
                ISNULL(LoaiDungCu, N'TangUuDai') AS LoaiDungCu,
                ISNULL(GiaBan, 0) AS GiaBan,
                DonViTinh,
                ISNULL(SoLuongTon, 0) AS SoLuongTon
            FROM dbo.DUNG_CU_KHO
            ORDER BY
                CASE ISNULL(LoaiDungCu, N'TangUuDai')
                    WHEN N'KinhDoanh' THEN 1
                    WHEN N'HoTroHocBoi' THEN 2
                    WHEN N'TangUuDai' THEN 3
                    ELSE 4
                END,
                MaDungCu
        `);

        const dungCu = (dcRes.recordset || []).map(item => {
            const tonKho = Number(item.SoLuongTon || 0);
            return {
                MaDungCu: item.MaDungCu,
                TenDungCu: item.TenDungCu,
                LoaiDungCu: item.LoaiDungCu,
                GiaBan: Number(item.GiaBan || 0),
                DonViTinh: item.DonViTinh,
                SoLuongTon: tonKho,
                TonKho: tonKho,
                TinhTrang: tonKho > 0 ? 'ConHang' : 'TamHet',
                HinhAnh: resolveDungCuImage(item.MaDungCu)
            };
        });

        res.json({ dungCu });
    } catch (err) {
        console.error('Lỗi lấy gian hàng công khai:', err);
        res.status(500).json({ error: err.message });
    }
});

// ==================== MODULE SỰ KIỆN ƯU ĐÃI & QUÀ TẶNG (ĐỢT 5A) ====================
function resolveDungCuImage(maDungCu) {
    const cleanId = String(maDungCu || '').trim();
    if (!cleanId) return null;
    const imgDir = path.join(__dirname, 'public', 'images');
    for (const ext of ['.jpg', '.png', '.webp', '.jpeg']) {
        const candidate = path.join(imgDir, `${cleanId}${ext}`);
        if (fs.existsSync(candidate)) {
            return `images/${cleanId}${ext}`;
        }
    }
    return null;
}

let _hasSuKienTablesCache = false;
async function hasSuKienTables(connOrTx) {
    if (_hasSuKienTablesCache) return true;
    try {
        const rs = await new sql.Request(connOrTx).query(`
            SELECT
                OBJECT_ID(N'dbo.SU_KIEN_UU_DAI', 'U')  AS T1,
                OBJECT_ID(N'dbo.SU_KIEN_QUA_TANG', 'U') AS T2,
                COL_LENGTH(N'dbo.PHIEU_DANG_KY', N'MaSuKien') AS C3
        `);
        const r = rs.recordset[0] || {};
        if (r.T1 && r.T2 && r.C3) {
            _hasSuKienTablesCache = true;
            return true;
        }
    } catch (_) {}
    return false;
}

function normalizeLoaiLopKey(val) {
    const s = String(val || '').trim().toLowerCase();
    if (!s) return '';
    if (s === 'trẻ em' || s === 'treem' || s === 'tre em') return 'treem';
    if (s === 'người lớn' || s === 'nguoilon' || s === 'nguoi lon') return 'nguoilon';
    return s.replace(/\s+/g, '');
}

async function generateMaNhanQua(tx) {
    for (let attempt = 0; attempt < 10; attempt++) {
        const code = 'QSK-' + crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6);
        const dup = await new sql.Request(tx)
            .input('code', sql.VarChar(30), code)
            .query(`SELECT 1 FROM dbo.SU_KIEN_QUA_TANG WHERE MaNhanQua = @code`);
        if (!dup.recordset.length) return code;
    }
    return 'QSK-' + Date.now().toString(36).toUpperCase().slice(-6);
}

async function validateAndCalculateEvent(tx, {
    maSuKien,
    khoaHoc,
    laKhoaTreEm,
    soLuongNhom = 1,
    lockSlot = false
}) {
    const cleanMaSK = String(maSuKien || '').trim();
    const hocPhiNiemYet = Number(khoaHoc.HocPhiNiemyet || 0);
    const giamGiaNhom = (laKhoaTreEm && soLuongNhom >= 3) ? 100000 : 0;

    if (!cleanMaSK) {
        return {
            suKien: null,
            giamGiaNhom,
            giamSuKien: 0,
            tongGiam: giamGiaNhom,
            hocPhiThucThu: Math.max(0, hocPhiNiemYet - giamGiaNhom)
        };
    }

    const ready = await hasSuKienTables(tx);
    if (!ready) {
        throw new Error('Hệ thống chưa chạy cập nhật CSDL sự kiện (update_db.sql).');
    }

    const lockHint = lockSlot ? 'WITH (UPDLOCK, HOLDLOCK)' : '';
    const skRes = await new sql.Request(tx)
        .input('maSuKien', sql.VarChar(20), cleanMaSK)
        .query(`
            SELECT
                sk.MaSuKien, sk.TenSuKien, sk.BadgeText, sk.MaDungCuQua,
                sk.SoLuongQuaMoiPhieu, sk.SoSuatToiDa, sk.SoSuatDaDung,
                sk.LoaiLopApDung, sk.MaKhoaHocApDung,
                sk.GiaTriGiamTien, sk.PhanTramGiam, sk.ChoPhepCongDon,
                CONVERT(VARCHAR(10), sk.NgayBatDau, 23) AS NgayBatDau,
                CONVERT(VARCHAR(10), sk.NgayKetThuc, 23) AS NgayKetThuc,
                sk.TrangThai,
                CASE WHEN CAST(GETDATE() AS DATE) BETWEEN sk.NgayBatDau AND sk.NgayKetThuc THEN 1 ELSE 0 END AS TrongThoiHan
            FROM dbo.SU_KIEN_UU_DAI sk ${lockHint}
            WHERE sk.MaSuKien = @maSuKien
        `);

    if (!skRes.recordset.length) {
        throw new Error(`Không tìm thấy sự kiện ưu đãi "${cleanMaSK}".`);
    }
    const sk = skRes.recordset[0];
    if (sk.TrangThai !== 'DangChay') {
        throw new Error(`Sự kiện "${sk.TenSuKien}" hiện không ở trạng thái đang chạy.`);
    }
    if (!sk.TrongThoiHan) {
        throw new Error(`Sự kiện "${sk.TenSuKien}" chưa đến ngày áp dụng hoặc đã hết hạn (${sk.NgayBatDau} – ${sk.NgayKetThuc}).`);
    }
    if (Number(sk.SoSuatDaDung || 0) >= Number(sk.SoSuatToiDa || 0)) {
        throw new Error(`Sự kiện "${sk.TenSuKien}" đã hết suất ưu đãi (${sk.SoSuatDaDung}/${sk.SoSuatToiDa}).`);
    }
    if (sk.LoaiLopApDung && normalizeLoaiLopKey(sk.LoaiLopApDung) !== normalizeLoaiLopKey(khoaHoc.LoaiLop)) {
        throw new Error(`Sự kiện "${sk.TenSuKien}" chỉ áp dụng cho lớp ${sk.LoaiLopApDung}.`);
    }
    if (sk.MaKhoaHocApDung && String(sk.MaKhoaHocApDung).trim() !== String(khoaHoc.MaKhoaHoc).trim()) {
        throw new Error(`Sự kiện "${sk.TenSuKien}" chỉ áp dụng cho khóa học ${sk.MaKhoaHocApDung}.`);
    }

    const giamTien = Math.max(0, Number(sk.GiaTriGiamTien || 0));
    const phanTram = Math.max(0, Math.min(100, Number(sk.PhanTramGiam || 0)));
    const giamSuKien = giamTien + Math.round((hocPhiNiemYet * phanTram) / 100);
    const choPhepCongDon = Boolean(sk.ChoPhepCongDon);
    const tongGiam = choPhepCongDon
        ? (giamGiaNhom + giamSuKien)
        : Math.max(giamGiaNhom, giamSuKien);
    const hocPhiThucThu = Math.max(0, hocPhiNiemYet - tongGiam);

    return {
        suKien: sk,
        giamGiaNhom,
        giamSuKien,
        tongGiam,
        hocPhiThucThu
    };
}

async function createEventGiftRecord(tx, { suKien, maPhieuDK, maHV, trangThaiNhan = 'ChoDuyetPhieu', ghiChu = null }) {
    if (!suKien || !suKien.MaDungCuQua) return null;
    const maNhanQua = await generateMaNhanQua(tx);
    const soLuong = Math.max(1, Number(suKien.SoLuongQuaMoiPhieu || 1));
    const insRes = await new sql.Request(tx)
        .input('maSuKien', sql.VarChar(20), suKien.MaSuKien)
        .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
        .input('maHV', sql.VarChar(20), maHV)
        .input('maDungCu', sql.VarChar(20), suKien.MaDungCuQua)
        .input('soLuong', sql.Int, soLuong)
        .input('maNhanQua', sql.VarChar(30), maNhanQua)
        .input('trangThaiNhan', sql.NVarChar(20), trangThaiNhan)
        .input('ghiChu', sql.NVarChar(300), ghiChu ? String(ghiChu).trim().slice(0, 300) : null)
        .query(`
            INSERT INTO dbo.SU_KIEN_QUA_TANG
                (MaSuKien, MaPhieuDK, MaHV, MaDungCu, SoLuong, MaNhanQua, TrangThaiNhan, GhiChu)
            OUTPUT INSERTED.MaQuaSuKien
            VALUES
                (@maSuKien, @maPhieuDK, @maHV, @maDungCu, @soLuong, @maNhanQua, @trangThaiNhan, @ghiChu)
        `);
    return {
        maQuaSuKien: insRes.recordset[0]?.MaQuaSuKien || null,
        maSuKien: suKien.MaSuKien,
        maDungCu: suKien.MaDungCuQua,
        soLuong,
        maNhanQua,
        trangThaiNhan
    };
}

async function activateEventSlotOnApproval(tx, maPhieuDK) {
    const ready = await hasSuKienTables(tx);
    if (!ready) return null;

    const pdkRes = await new sql.Request(tx)
        .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
        .query(`
            SELECT MaPhieuDK, MaHV, MaSuKien, TrangThaiDuyet
            FROM dbo.PHIEU_DANG_KY WITH (UPDLOCK, ROWLOCK)
            WHERE MaPhieuDK = @maPhieuDK
        `);
    if (!pdkRes.recordset.length) return null;
    const pdk = pdkRes.recordset[0];
    if (!pdk.MaSuKien) return null;

    // Kiểm tra phiếu quà sự kiện hiện có (khóa dòng để chống cấp trùng song song)
    const giftRes = await new sql.Request(tx)
        .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
        .input('maSuKien', sql.VarChar(20), pdk.MaSuKien)
        .query(`
            SELECT TOP 1 MaQuaSuKien, MaNhanQua, TrangThaiNhan
            FROM dbo.SU_KIEN_QUA_TANG WITH (UPDLOCK, ROWLOCK)
            WHERE MaPhieuDK = @maPhieuDK AND MaSuKien = @maSuKien AND TrangThaiNhan <> N'DaHuy'
            ORDER BY MaQuaSuKien DESC
        `);
    const existingGift = giftRes.recordset[0] || null;

    // Đã giữ suất & chuyển ChoNhan / DaNhan ở bước duyệt trước -> idempotent, không tăng suất lần 2
    if (existingGift && ['ChoNhan', 'DaNhan'].includes(existingGift.TrangThaiNhan)) {
        return { alreadyActivated: true, maSuKien: pdk.MaSuKien, maNhanQua: existingGift.MaNhanQua };
    }

    // Khóa bản ghi sự kiện với UPDLOCK, HOLDLOCK để chống vượt SoSuatToiDa khi duyệt đồng thời
    const skRes = await new sql.Request(tx)
        .input('maSuKien', sql.VarChar(20), pdk.MaSuKien)
        .query(`
            SELECT MaSuKien, TenSuKien, MaDungCuQua, SoLuongQuaMoiPhieu, SoSuatToiDa, SoSuatDaDung, TrangThai
            FROM dbo.SU_KIEN_UU_DAI WITH (UPDLOCK, HOLDLOCK)
            WHERE MaSuKien = @maSuKien
        `);
    if (!skRes.recordset.length) {
        throw new Error(`Không tìm thấy sự kiện ưu đãi "${pdk.MaSuKien}" gắn với phiếu ${maPhieuDK}.`);
    }
    const sk = skRes.recordset[0];

    // Trường hợp sự kiện chỉ giảm tiền (không có quà) đã duyệt từ ChoDuyet -> ChoThanhToan trước đó
    if (!sk.MaDungCuQua && pdk.TrangThaiDuyet === 'ChoThanhToan') {
        return { alreadyActivated: true, maSuKien: pdk.MaSuKien };
    }

    if (sk.TrangThai !== 'DangChay') {
        throw new Error(`Sự kiện "${sk.TenSuKien}" không còn ở trạng thái Đang chạy, không thể kích hoạt suất ưu đãi cho phiếu ${maPhieuDK}.`);
    }
    if (Number(sk.SoSuatDaDung || 0) >= Number(sk.SoSuatToiDa || 0)) {
        throw new Error(`Sự kiện "${sk.TenSuKien}" đã hết suất (${sk.SoSuatDaDung}/${sk.SoSuatToiDa}), không thể duyệt thêm suất ưu đãi!`);
    }

    const updSlot = await new sql.Request(tx)
        .input('maSuKien', sql.VarChar(20), sk.MaSuKien)
        .query(`
            UPDATE dbo.SU_KIEN_UU_DAI
            SET SoSuatDaDung = SoSuatDaDung + 1
            WHERE MaSuKien = @maSuKien AND SoSuatDaDung < SoSuatToiDa
        `);
    if (!updSlot.rowsAffected || updSlot.rowsAffected[0] === 0) {
        throw new Error(`Sự kiện "${sk.TenSuKien}" vừa hết suất cuối cùng, vui lòng kiểm tra lại.`);
    }

    let maNhanQua = existingGift?.MaNhanQua || null;
    if (existingGift) {
        await new sql.Request(tx)
            .input('id', sql.Int, existingGift.MaQuaSuKien)
            .query(`
                UPDATE dbo.SU_KIEN_QUA_TANG
                SET TrangThaiNhan = N'ChoNhan'
                WHERE MaQuaSuKien = @id AND TrangThaiNhan = N'ChoDuyetPhieu'
            `);
    } else if (sk.MaDungCuQua) {
        const created = await createEventGiftRecord(tx, {
            suKien: sk,
            maPhieuDK: pdk.MaPhieuDK,
            maHV: pdk.MaHV,
            trangThaiNhan: 'ChoNhan'
        });
        maNhanQua = created?.maNhanQua || null;
    }

    return { activated: true, maSuKien: sk.MaSuKien, maNhanQua };
}

async function cancelEventSlotOnReject(tx, maPhieuDK) {
    const ready = await hasSuKienTables(tx);
    if (!ready) return null;

    const pdkRes = await new sql.Request(tx)
        .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
        .query(`SELECT MaPhieuDK, MaSuKien, TrangThaiDuyet FROM dbo.PHIEU_DANG_KY WHERE MaPhieuDK = @maPhieuDK`);
    if (!pdkRes.recordset.length) return null;
    const pdk = pdkRes.recordset[0];
    if (!pdk.MaSuKien) return null;

    const giftRes = await new sql.Request(tx)
        .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
        .input('maSuKien', sql.VarChar(20), pdk.MaSuKien)
        .query(`
            SELECT MaQuaSuKien, TrangThaiNhan
            FROM dbo.SU_KIEN_QUA_TANG WITH (UPDLOCK, ROWLOCK)
            WHERE MaPhieuDK = @maPhieuDK AND MaSuKien = @maSuKien
        `);

    const allGifts = giftRes.recordset || [];
    let needRefundSlot = false;
    for (const g of allGifts) {
        if (!['ChoDuyetPhieu', 'ChoNhan'].includes(g.TrangThaiNhan)) continue;
        if (g.TrangThaiNhan === 'ChoNhan') needRefundSlot = true;
        await new sql.Request(tx)
            .input('id', sql.Int, g.MaQuaSuKien)
            .query(`UPDATE dbo.SU_KIEN_QUA_TANG SET TrangThaiNhan = N'DaHuy' WHERE MaQuaSuKien = @id`);
    }

    // Sự kiện chỉ giảm tiền (không có dòng quà nào) nhưng đã giữ suất lúc duyệt ChoThanhToan
    if (allGifts.length === 0 && pdk.TrangThaiDuyet === 'ChoThanhToan') {
        needRefundSlot = true;
    }

    if (needRefundSlot) {
        await new sql.Request(tx)
            .input('maSuKien', sql.VarChar(20), pdk.MaSuKien)
            .query(`
                UPDATE dbo.SU_KIEN_UU_DAI WITH (UPDLOCK, HOLDLOCK)
                SET SoSuatDaDung = CASE WHEN SoSuatDaDung > 0 THEN SoSuatDaDung - 1 ELSE 0 END
                WHERE MaSuKien = @maSuKien
            `);
    }

    return { cancelled: true, refundedSlot: needRefundSlot };
}

// 1c-public. API công khai danh sách Sự kiện ưu đãi đang chạy (KHÔNG lộ GiaNhap hay danh sách học viên)
app.get('/api/public/su-kien', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasSuKienTables(pool))) {
            return res.json({ danhSach: [] });
        }
        const includeUpcoming = ['1', 'true', 'yes'].includes(String(req.query.includeUpcoming || req.query.sapDienRa || '').trim().toLowerCase());
        const onlyHomepage = ['1', 'true'].includes(String(req.query.trangChu || '').trim().toLowerCase());

        const whereParts = [`sk.TrangThai = N'DangChay'`];
        if (includeUpcoming) {
            whereParts.push(`CAST(GETDATE() AS DATE) <= sk.NgayKetThuc`);
        } else {
            whereParts.push(`CAST(GETDATE() AS DATE) BETWEEN sk.NgayBatDau AND sk.NgayKetThuc`);
        }
        if (onlyHomepage) {
            whereParts.push(`sk.HienThiTrangChu = 1`);
        }

        const rs = await pool.request().query(`
            SELECT
                sk.MaSuKien,
                sk.TenSuKien,
                sk.TieuDeNgan,
                sk.MoTa,
                sk.BadgeText,
                sk.MaDungCuQua,
                dc.TenDungCu AS TenQua,
                dc.DonViTinh AS DonViTinhQua,
                ISNULL(dc.SoLuongTon, 0) AS _TonKhoInternal,
                sk.SoLuongQuaMoiPhieu,
                sk.SoSuatToiDa,
                sk.SoSuatDaDung,
                sk.LoaiLopApDung,
                sk.MaKhoaHocApDung,
                kh.TenKhoaHoc AS TenKhoaHocApDung,
                sk.GiaTriGiamTien,
                sk.PhanTramGiam,
                sk.ChoPhepCongDon,
                CONVERT(VARCHAR(10), sk.NgayBatDau, 23)  AS NgayBatDau,
                CONVERT(VARCHAR(10), sk.NgayKetThuc, 23) AS NgayKetThuc,
                sk.ChuDeMau,
                sk.TrangThai,
                sk.HienThiTrangChu,
                CASE WHEN CAST(GETDATE() AS DATE) < sk.NgayBatDau THEN 1 ELSE 0 END AS SapDienRa
            FROM dbo.SU_KIEN_UU_DAI sk
            LEFT JOIN dbo.DUNG_CU_KHO dc ON sk.MaDungCuQua = dc.MaDungCu
            LEFT JOIN dbo.KHOA_HOC kh    ON sk.MaKhoaHocApDung = kh.MaKhoaHoc
            WHERE ${whereParts.join(' AND ')}
            ORDER BY sk.HienThiTrangChu DESC, sk.NgayBatDau ASC, sk.MaSuKien ASC
        `);

        const danhSach = (rs.recordset || []).map(r => {
            const toiDa = Number(r.SoSuatToiDa || 0);
            const daDung = Number(r.SoSuatDaDung || 0);
            const slQua = Number(r.SoLuongQuaMoiPhieu || 1);
            const tonKhoQuaDu = !r.MaDungCuQua || Number(r._TonKhoInternal || 0) >= slQua;
            return {
                MaSuKien: r.MaSuKien,
                TenSuKien: r.TenSuKien,
                TieuDeNgan: r.TieuDeNgan || '',
                MoTa: r.MoTa || '',
                BadgeText: r.BadgeText || '',
                MaDungCuQua: r.MaDungCuQua || null,
                TenQua: r.TenQua || null,
                DonViTinhQua: r.DonViTinhQua || null,
                HinhAnhQua: r.MaDungCuQua ? resolveDungCuImage(r.MaDungCuQua) : null,
                SoLuongQuaMoiPhieu: slQua,
                SoSuatToiDa: toiDa,
                SoSuatDaDung: daDung,
                SoSuatConLai: Math.max(0, toiDa - daDung),
                TonKhoQuaDu: tonKhoQuaDu,
                LoaiLopApDung: r.LoaiLopApDung || null,
                MaKhoaHocApDung: r.MaKhoaHocApDung || null,
                TenKhoaHocApDung: r.TenKhoaHocApDung || null,
                GiaTriGiamTien: Number(r.GiaTriGiamTien || 0),
                PhanTramGiam: Number(r.PhanTramGiam || 0),
                ChoPhepCongDon: Boolean(r.ChoPhepCongDon),
                NgayBatDau: r.NgayBatDau,
                NgayKetThuc: r.NgayKetThuc,
                ChuDeMau: r.ChuDeMau || 'ocean',
                TrangThai: r.TrangThai,
                HienThiTrangChu: Boolean(r.HienThiTrangChu),
                SapDienRa: Boolean(r.SapDienRa)
            };
        });

        res.json({ danhSach });
    } catch (err) {
        console.error('Lỗi GET /api/public/su-kien:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1d-quanly. Danh sách Sự kiện ưu đãi + KPI + tồn kho quà + đếm ChoNhan/DaNhan
app.get('/api/quanly/su-kien', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasSuKienTables(pool))) {
            return res.status(500).json({ error: 'Chưa chạy update_db.sql tạo bảng sự kiện ưu đãi.' });
        }

        const rs = await pool.request().query(`
            SELECT
                sk.MaSuKien,
                sk.TenSuKien,
                sk.TieuDeNgan,
                sk.MoTa,
                sk.BadgeText,
                sk.MaDungCuQua,
                dc.TenDungCu AS TenQua,
                dc.DonViTinh AS DonViTinhQua,
                ISNULL(dc.SoLuongTon, 0) AS TonKhoQua,
                sk.SoLuongQuaMoiPhieu,
                sk.SoSuatToiDa,
                sk.SoSuatDaDung,
                sk.LoaiLopApDung,
                sk.MaKhoaHocApDung,
                kh.TenKhoaHoc AS TenKhoaHocApDung,
                sk.GiaTriGiamTien,
                sk.PhanTramGiam,
                sk.ChoPhepCongDon,
                CONVERT(VARCHAR(10), sk.NgayBatDau, 23)  AS NgayBatDau,
                CONVERT(VARCHAR(10), sk.NgayKetThuc, 23) AS NgayKetThuc,
                sk.ChuDeMau,
                sk.TrangThai,
                sk.HienThiTrangChu,
                CONVERT(VARCHAR(19), sk.NgayTao, 120) AS NgayTao,
                ISNULL(qt.SoChoDuyetPhieu, 0) AS SoChoDuyetPhieu,
                ISNULL(qt.SoChoNhan, 0)       AS SoChoNhan,
                ISNULL(qt.SoDaNhan, 0)        AS SoDaNhan,
                ISNULL(qt.SoDaHuy, 0)         AS SoDaHuy
            FROM dbo.SU_KIEN_UU_DAI sk
            LEFT JOIN dbo.DUNG_CU_KHO dc ON sk.MaDungCuQua = dc.MaDungCu
            LEFT JOIN dbo.KHOA_HOC kh    ON sk.MaKhoaHocApDung = kh.MaKhoaHoc
            LEFT JOIN (
                SELECT
                    MaSuKien,
                    SUM(CASE WHEN TrangThaiNhan = N'ChoDuyetPhieu' THEN 1 ELSE 0 END) AS SoChoDuyetPhieu,
                    SUM(CASE WHEN TrangThaiNhan = N'ChoNhan'       THEN 1 ELSE 0 END) AS SoChoNhan,
                    SUM(CASE WHEN TrangThaiNhan = N'DaNhan'        THEN 1 ELSE 0 END) AS SoDaNhan,
                    SUM(CASE WHEN TrangThaiNhan = N'DaHuy'         THEN 1 ELSE 0 END) AS SoDaHuy
                FROM dbo.SU_KIEN_QUA_TANG
                GROUP BY MaSuKien
            ) qt ON sk.MaSuKien = qt.MaSuKien
            ORDER BY
                CASE sk.TrangThai WHEN N'DangChay' THEN 1 WHEN N'Nhap' THEN 2 WHEN N'TamDung' THEN 3 ELSE 4 END,
                sk.NgayTao DESC
        `);

        const danhSach = (rs.recordset || []).map(r => {
            const toiDa = Number(r.SoSuatToiDa || 0);
            const daDung = Number(r.SoSuatDaDung || 0);
            return {
                ...r,
                SoSuatToiDa: toiDa,
                SoSuatDaDung: daDung,
                SoSuatConLai: Math.max(0, toiDa - daDung),
                TonKhoQua: r.MaDungCuQua ? Number(r.TonKhoQua || 0) : null,
                TonKhoQuaDu: !r.MaDungCuQua || Number(r.TonKhoQua || 0) >= Number(r.SoLuongQuaMoiPhieu || 1),
                HinhAnhQua: r.MaDungCuQua ? resolveDungCuImage(r.MaDungCuQua) : null,
                GiaTriGiamTien: Number(r.GiaTriGiamTien || 0),
                PhanTramGiam: Number(r.PhanTramGiam || 0),
                ChoPhepCongDon: Boolean(r.ChoPhepCongDon),
                HienThiTrangChu: Boolean(r.HienThiTrangChu)
            };
        });

        const kpi = {
            TongSuKien: danhSach.length,
            DangChay: danhSach.filter(x => x.TrangThai === 'DangChay').length,
            TongSuatToiDa: danhSach.reduce((s, x) => s + x.SoSuatToiDa, 0),
            TongSuatDaDung: danhSach.reduce((s, x) => s + x.SoSuatDaDung, 0),
            TongChoDuyetPhieu: danhSach.reduce((s, x) => s + Number(x.SoChoDuyetPhieu || 0), 0),
            TongChoNhan: danhSach.reduce((s, x) => s + Number(x.SoChoNhan || 0), 0),
            TongDaNhan: danhSach.reduce((s, x) => s + Number(x.SoDaNhan || 0), 0)
        };

        res.json({ kpi, danhSach });
    } catch (err) {
        console.error('Lỗi GET /api/quanly/su-kien:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1e-quanly. Tạo mới Sự kiện ưu đãi
app.post('/api/quanly/su-kien', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasSuKienTables(pool))) {
            return res.status(500).json({ error: 'Chưa chạy update_db.sql tạo bảng sự kiện ưu đãi.' });
        }

        const {
            maSuKien = '',
            tenSuKien,
            tieuDeNgan = '',
            moTa = '',
            badgeText = '',
            maDungCuQua = null,
            soLuongQuaMoiPhieu = 1,
            soSuatToiDa,
            loaiLopApDung = null,
            maKhoaHocApDung = null,
            giaTriGiamTien = 0,
            phanTramGiam = 0,
            choPhepCongDon = true,
            ngayBatDau,
            ngayKetThuc,
            chuDeMau = 'ocean',
            trangThai = 'DangChay',
            hienThiTrangChu = true
        } = req.body || {};

        const cleanTen = String(tenSuKien || '').trim();
        const cleanStart = String(ngayBatDau || '').trim().slice(0, 10);
        const cleanEnd = String(ngayKetThuc || '').trim().slice(0, 10);
        const maxSlots = parseInt(soSuatToiDa, 10);
        const qtyPerOrder = parseInt(soLuongQuaMoiPhieu, 10) || 1;
        const giamTien = Number(giaTriGiamTien) || 0;
        const giamPT = parseInt(phanTramGiam, 10) || 0;
        const cleanTheme = String(chuDeMau || 'ocean').trim();
        const cleanStatus = String(trangThai || 'DangChay').trim();
        const cleanMaDC = maDungCuQua ? String(maDungCuQua).trim() : null;
        const cleanLoaiLop = loaiLopApDung ? String(loaiLopApDung).trim() : null;
        const cleanMaKH = maKhoaHocApDung ? String(maKhoaHocApDung).trim() : null;

        if (!cleanTen) return res.status(400).json({ error: 'Vui lòng nhập tên sự kiện ưu đãi.' });
        if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanStart) || !/^\d{4}-\d{2}-\d{2}$/.test(cleanEnd)) {
            return res.status(400).json({ error: 'Ngày bắt đầu và ngày kết thúc phải theo định dạng YYYY-MM-DD.' });
        }
        if (cleanEnd <= cleanStart) {
            return res.status(400).json({ error: 'Ngày kết thúc phải lớn hơn ngày bắt đầu.' });
        }
        if (!Number.isInteger(maxSlots) || maxSlots <= 0) {
            return res.status(400).json({ error: 'Số suất tối đa phải là số nguyên dương (> 0).' });
        }
        if (qtyPerOrder < 1) {
            return res.status(400).json({ error: 'Số lượng quà mỗi phiếu phải >= 1.' });
        }
        if (giamTien < 0 || giamPT < 0 || giamPT > 100) {
            return res.status(400).json({ error: 'Giá trị giảm tiền (>= 0) hoặc phần trăm giảm (0–100) không hợp lệ.' });
        }
        if (!['ocean', 'sunset', 'emerald'].includes(cleanTheme)) {
            return res.status(400).json({ error: 'Chủ đề màu chỉ chấp nhận: ocean, sunset, emerald.' });
        }
        if (!['Nhap', 'DangChay', 'TamDung', 'KetThuc'].includes(cleanStatus)) {
            return res.status(400).json({ error: 'Trạng thái sự kiện không hợp lệ (Nhap, DangChay, TamDung, KetThuc).' });
        }

        if (cleanMaDC) {
            const dcChk = await pool.request()
                .input('maDC', sql.VarChar(20), cleanMaDC)
                .query(`SELECT MaDungCu FROM dbo.DUNG_CU_KHO WHERE MaDungCu = @maDC`);
            if (!dcChk.recordset.length) {
                return res.status(400).json({ error: `Mã dụng cụ quà tặng "${cleanMaDC}" không tồn tại trong kho.` });
            }
        }
        if (cleanMaKH) {
            const khChk = await pool.request()
                .input('maKH', sql.VarChar(20), cleanMaKH)
                .query(`SELECT MaKhoaHoc FROM dbo.KHOA_HOC WHERE MaKhoaHoc = @maKH`);
            if (!khChk.recordset.length) {
                return res.status(400).json({ error: `Mã khóa học áp dụng "${cleanMaKH}" không tồn tại.` });
            }
        }

        let finalMaSK = String(maSuKien || '').trim();
        if (finalMaSK) {
            if (!/^[A-Za-z0-9_-]{3,20}$/.test(finalMaSK)) {
                return res.status(400).json({ error: 'Mã sự kiện chỉ gồm chữ, số, _, - (từ 3 đến 20 ký tự).' });
            }
            const dup = await pool.request()
                .input('maSK', sql.VarChar(20), finalMaSK)
                .query(`SELECT 1 FROM dbo.SU_KIEN_UU_DAI WHERE MaSuKien = @maSK`);
            if (dup.recordset.length) {
                return res.status(400).json({ error: `Mã sự kiện "${finalMaSK}" đã tồn tại.` });
            }
        } else {
            const maxRes = await pool.request().query(`
                SELECT ISNULL(MAX(TRY_CAST(SUBSTRING(MaSuKien, 3, 10) AS INT)), 0) AS MaxNum
                FROM dbo.SU_KIEN_UU_DAI
                WHERE MaSuKien LIKE 'SK%' AND TRY_CAST(SUBSTRING(MaSuKien, 3, 10) AS INT) IS NOT NULL
            `);
            finalMaSK = 'SK' + String((maxRes.recordset[0]?.MaxNum || 0) + 1).padStart(2, '0');
        }

        await pool.request()
            .input('maSK', sql.VarChar(20), finalMaSK)
            .input('tenSK', sql.NVarChar(150), cleanTen)
            .input('tieuDe', sql.NVarChar(120), String(tieuDeNgan || '').trim() || null)
            .input('moTa', sql.NVarChar(500), String(moTa || '').trim() || null)
            .input('badge', sql.NVarChar(60), String(badgeText || '').trim() || null)
            .input('maDC', sql.VarChar(20), cleanMaDC)
            .input('slQua', sql.Int, qtyPerOrder)
            .input('soSuat', sql.Int, maxSlots)
            .input('loaiLop', sql.NVarChar(50), cleanLoaiLop)
            .input('maKH', sql.VarChar(20), cleanMaKH)
            .input('giamTien', sql.Decimal(18, 0), giamTien)
            .input('giamPT', sql.Int, giamPT)
            .input('congDon', sql.Bit, choPhepCongDon ? 1 : 0)
            .input('ngayBD', sql.Date, cleanStart)
            .input('ngayKT', sql.Date, cleanEnd)
            .input('chuDe', sql.NVarChar(20), cleanTheme)
            .input('trangThai', sql.NVarChar(20), cleanStatus)
            .input('hienThi', sql.Bit, hienThiTrangChu ? 1 : 0)
            .query(`
                INSERT INTO dbo.SU_KIEN_UU_DAI (
                    MaSuKien, TenSuKien, TieuDeNgan, MoTa, BadgeText,
                    MaDungCuQua, SoLuongQuaMoiPhieu, SoSuatToiDa, SoSuatDaDung,
                    LoaiLopApDung, MaKhoaHocApDung, GiaTriGiamTien, PhanTramGiam, ChoPhepCongDon,
                    NgayBatDau, NgayKetThuc, ChuDeMau, TrangThai, HienThiTrangChu
                )
                VALUES (
                    @maSK, @tenSK, @tieuDe, @moTa, @badge,
                    @maDC, @slQua, @soSuat, 0,
                    @loaiLop, @maKH, @giamTien, @giamPT, @congDon,
                    @ngayBD, @ngayKT, @chuDe, @trangThai, @hienThi
                )
            `);

        res.status(201).json({
            message: `Đã tạo sự kiện ưu đãi "${cleanTen}" (${finalMaSK}) thành công!`,
            maSuKien: finalMaSK
        });
    } catch (err) {
        console.error('Lỗi POST /api/quanly/su-kien:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1f-quanly. Cập nhật Sự kiện ưu đãi
app.put('/api/quanly/su-kien/:maSuKien', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasSuKienTables(pool))) {
            return res.status(500).json({ error: 'Chưa chạy update_db.sql tạo bảng sự kiện ưu đãi.' });
        }

        const maSuKien = String(req.params.maSuKien || '').trim();
        const curRes = await pool.request()
            .input('maSK', sql.VarChar(20), maSuKien)
            .query(`
                SELECT *, CONVERT(VARCHAR(10), NgayBatDau, 23) AS NgayBatDauStr,
                       CONVERT(VARCHAR(10), NgayKetThuc, 23) AS NgayKetThucStr
                FROM dbo.SU_KIEN_UU_DAI
                WHERE MaSuKien = @maSK
            `);
        if (!curRes.recordset.length) {
            return res.status(404).json({ error: `Không tìm thấy sự kiện "${maSuKien}".` });
        }
        const cur = curRes.recordset[0];
        const b = req.body || {};

        const cleanTen = b.tenSuKien !== undefined ? String(b.tenSuKien).trim() : cur.TenSuKien;
        const cleanTieuDe = b.tieuDeNgan !== undefined ? (String(b.tieuDeNgan || '').trim() || null) : cur.TieuDeNgan;
        const cleanMoTa = b.moTa !== undefined ? (String(b.moTa || '').trim() || null) : cur.MoTa;
        const cleanBadge = b.badgeText !== undefined ? (String(b.badgeText || '').trim() || null) : cur.BadgeText;
        const cleanMaDC = b.maDungCuQua !== undefined ? (b.maDungCuQua ? String(b.maDungCuQua).trim() : null) : cur.MaDungCuQua;
        const qtyPerOrder = b.soLuongQuaMoiPhieu !== undefined ? parseInt(b.soLuongQuaMoiPhieu, 10) : Number(cur.SoLuongQuaMoiPhieu || 1);
        const maxSlots = b.soSuatToiDa !== undefined ? parseInt(b.soSuatToiDa, 10) : Number(cur.SoSuatToiDa);
        const cleanLoaiLop = b.loaiLopApDung !== undefined ? (b.loaiLopApDung ? String(b.loaiLopApDung).trim() : null) : cur.LoaiLopApDung;
        const cleanMaKH = b.maKhoaHocApDung !== undefined ? (b.maKhoaHocApDung ? String(b.maKhoaHocApDung).trim() : null) : cur.MaKhoaHocApDung;
        const giamTien = b.giaTriGiamTien !== undefined ? Number(b.giaTriGiamTien) : Number(cur.GiaTriGiamTien || 0);
        const giamPT = b.phanTramGiam !== undefined ? parseInt(b.phanTramGiam, 10) : Number(cur.PhanTramGiam || 0);
        const congDon = b.choPhepCongDon !== undefined ? Boolean(b.choPhepCongDon) : Boolean(cur.ChoPhepCongDon);
        const cleanStart = b.ngayBatDau !== undefined ? String(b.ngayBatDau).trim().slice(0, 10) : cur.NgayBatDauStr;
        const cleanEnd = b.ngayKetThuc !== undefined ? String(b.ngayKetThuc).trim().slice(0, 10) : cur.NgayKetThucStr;
        const cleanTheme = b.chuDeMau !== undefined ? String(b.chuDeMau).trim() : cur.ChuDeMau;
        const cleanStatus = b.trangThai !== undefined ? String(b.trangThai).trim() : cur.TrangThai;
        const hienThi = b.hienThiTrangChu !== undefined ? Boolean(b.hienThiTrangChu) : Boolean(cur.HienThiTrangChu);

        if (!cleanTen) return res.status(400).json({ error: 'Tên sự kiện không được để trống.' });
        if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanStart) || !/^\d{4}-\d{2}-\d{2}$/.test(cleanEnd) || cleanEnd <= cleanStart) {
            return res.status(400).json({ error: 'Ngày kết thúc phải lớn hơn ngày bắt đầu (định dạng YYYY-MM-DD).' });
        }
        if (!Number.isInteger(maxSlots) || maxSlots <= 0 || maxSlots < Number(cur.SoSuatDaDung || 0)) {
            return res.status(400).json({ error: `Số suất tối đa phải >= số suất đã dùng hiện tại (${cur.SoSuatDaDung}).` });
        }
        if (!Number.isInteger(qtyPerOrder) || qtyPerOrder < 1) {
            return res.status(400).json({ error: 'Số lượng quà mỗi phiếu phải >= 1.' });
        }
        if (giamTien < 0 || Number.isNaN(giamTien) || giamPT < 0 || giamPT > 100 || Number.isNaN(giamPT)) {
            return res.status(400).json({ error: 'Mức giảm tiền / phần trăm giảm không hợp lệ.' });
        }
        if (!['ocean', 'sunset', 'emerald'].includes(cleanTheme)) {
            return res.status(400).json({ error: 'Chủ đề màu chỉ chấp nhận: ocean, sunset, emerald.' });
        }
        if (!['Nhap', 'DangChay', 'TamDung', 'KetThuc'].includes(cleanStatus)) {
            return res.status(400).json({ error: 'Trạng thái sự kiện không hợp lệ.' });
        }

        if (cleanMaDC) {
            const dcChk = await pool.request()
                .input('maDC', sql.VarChar(20), cleanMaDC)
                .query(`SELECT MaDungCu FROM dbo.DUNG_CU_KHO WHERE MaDungCu = @maDC`);
            if (!dcChk.recordset.length) {
                return res.status(400).json({ error: `Mã dụng cụ quà tặng "${cleanMaDC}" không tồn tại.` });
            }
        }
        if (cleanMaKH) {
            const khChk = await pool.request()
                .input('maKH', sql.VarChar(20), cleanMaKH)
                .query(`SELECT MaKhoaHoc FROM dbo.KHOA_HOC WHERE MaKhoaHoc = @maKH`);
            if (!khChk.recordset.length) {
                return res.status(400).json({ error: `Mã khóa học "${cleanMaKH}" không tồn tại.` });
            }
        }

        await pool.request()
            .input('maSK', sql.VarChar(20), maSuKien)
            .input('tenSK', sql.NVarChar(150), cleanTen)
            .input('tieuDe', sql.NVarChar(120), cleanTieuDe)
            .input('moTa', sql.NVarChar(500), cleanMoTa)
            .input('badge', sql.NVarChar(60), cleanBadge)
            .input('maDC', sql.VarChar(20), cleanMaDC)
            .input('slQua', sql.Int, qtyPerOrder)
            .input('soSuat', sql.Int, maxSlots)
            .input('loaiLop', sql.NVarChar(50), cleanLoaiLop)
            .input('maKH', sql.VarChar(20), cleanMaKH)
            .input('giamTien', sql.Decimal(18, 0), giamTien)
            .input('giamPT', sql.Int, giamPT)
            .input('congDon', sql.Bit, congDon ? 1 : 0)
            .input('ngayBD', sql.Date, cleanStart)
            .input('ngayKT', sql.Date, cleanEnd)
            .input('chuDe', sql.NVarChar(20), cleanTheme)
            .input('trangThai', sql.NVarChar(20), cleanStatus)
            .input('hienThi', sql.Bit, hienThi ? 1 : 0)
            .query(`
                UPDATE dbo.SU_KIEN_UU_DAI
                SET TenSuKien          = @tenSK,
                    TieuDeNgan         = @tieuDe,
                    MoTa               = @moTa,
                    BadgeText          = @badge,
                    MaDungCuQua        = @maDC,
                    SoLuongQuaMoiPhieu = @slQua,
                    SoSuatToiDa        = @soSuat,
                    LoaiLopApDung      = @loaiLop,
                    MaKhoaHocApDung    = @maKH,
                    GiaTriGiamTien     = @giamTien,
                    PhanTramGiam       = @giamPT,
                    ChoPhepCongDon     = @congDon,
                    NgayBatDau         = @ngayBD,
                    NgayKetThuc        = @ngayKT,
                    ChuDeMau           = @chuDe,
                    TrangThai          = @trangThai,
                    HienThiTrangChu    = @hienThi
                WHERE MaSuKien = @maSK
            `);

        res.json({ message: `Đã cập nhật sự kiện "${cleanTen}" (${maSuKien}) thành công!` });
    } catch (err) {
        console.error('Lỗi PUT /api/quanly/su-kien/:maSuKien:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1g-quanly. Bật/tắt nhanh trạng thái sự kiện (DangChay / TamDung / KetThuc / Nhap)
app.patch('/api/quanly/su-kien/:maSuKien/trang-thai', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasSuKienTables(pool))) {
            return res.status(500).json({ error: 'Chưa chạy update_db.sql tạo bảng sự kiện ưu đãi.' });
        }
        const maSuKien = String(req.params.maSuKien || '').trim();
        const trangThai = String(req.body?.trangThai || '').trim();
        if (!['Nhap', 'DangChay', 'TamDung', 'KetThuc'].includes(trangThai)) {
            return res.status(400).json({ error: 'Trạng thái chỉ chấp nhận: Nhap, DangChay, TamDung, KetThuc.' });
        }

        const upd = await pool.request()
            .input('maSK', sql.VarChar(20), maSuKien)
            .input('trangThai', sql.NVarChar(20), trangThai)
            .query(`UPDATE dbo.SU_KIEN_UU_DAI SET TrangThai = @trangThai WHERE MaSuKien = @maSK`);

        if (!upd.rowsAffected || upd.rowsAffected[0] === 0) {
            return res.status(404).json({ error: `Không tìm thấy sự kiện "${maSuKien}".` });
        }
        res.json({ message: `Đã chuyển trạng thái sự kiện ${maSuKien} sang "${trangThai}".`, trangThai });
    } catch (err) {
        console.error('Lỗi PATCH /api/quanly/su-kien/:maSuKien/trang-thai:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1h-quanly. Danh sách phiếu nhận quà sự kiện (lọc theo sự kiện, trạng thái, từ khóa)
app.get('/api/quanly/su-kien/qua-tang', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasSuKienTables(pool))) {
            return res.status(500).json({ error: 'Chưa chạy update_db.sql tạo bảng sự kiện ưu đãi.' });
        }

        const maSuKien = String(req.query.maSuKien || '').trim();
        const trangThaiNhan = String(req.query.trangThaiNhan || req.query.trangThai || 'ALL').trim();
        const keyword = String(req.query.keyword || '').trim();

        const reqDb = pool.request();
        const conds = [];
        if (maSuKien && maSuKien !== 'ALL') {
            reqDb.input('maSK', sql.VarChar(20), maSuKien);
            conds.push('qt.MaSuKien = @maSK');
        }
        if (trangThaiNhan && trangThaiNhan !== 'ALL') {
            reqDb.input('tt', sql.NVarChar(20), trangThaiNhan);
            conds.push('qt.TrangThaiNhan = @tt');
        }
        if (keyword) {
            reqDb.input('kw', sql.NVarChar(120), `%${keyword}%`);
            conds.push(`(
                qt.MaNhanQua LIKE @kw
                OR qt.MaPhieuDK LIKE @kw
                OR hv.HoTen LIKE @kw
                OR hv.SoDienThoai LIKE @kw
                OR sk.TenSuKien LIKE @kw
            )`);
        }

        const whereSql = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
        const rs = await reqDb.query(`
            SELECT
                qt.MaQuaSuKien,
                qt.MaSuKien,
                sk.TenSuKien,
                sk.BadgeText,
                qt.MaPhieuDK,
                p.TrangThaiDuyet,
                qt.MaHV,
                hv.HoTen AS TenHocVien,
                hv.SoDienThoai,
                kh.TenKhoaHoc,
                qt.MaDungCu,
                dc.TenDungCu,
                dc.DonViTinh,
                ISNULL(dc.SoLuongTon, 0) AS TonKhoHienTai,
                qt.SoLuong,
                qt.MaNhanQua,
                qt.TrangThaiNhan,
                CONVERT(VARCHAR(19), qt.NgayCap, 120)  AS NgayCap,
                CONVERT(VARCHAR(19), qt.NgayPhat, 120) AS NgayPhat,
                qt.NguoiPhat,
                COALESCE(ql.HoTen, tk.TenDangNhap, qt.NguoiPhat) AS TenNguoiPhat,
                qt.GhiChu
            FROM dbo.SU_KIEN_QUA_TANG qt
            JOIN dbo.SU_KIEN_UU_DAI sk    ON qt.MaSuKien = sk.MaSuKien
            JOIN dbo.HOC_VIEN hv          ON qt.MaHV = hv.MaHV
            JOIN dbo.DUNG_CU_KHO dc       ON qt.MaDungCu = dc.MaDungCu
            JOIN dbo.PHIEU_DANG_KY p      ON qt.MaPhieuDK = p.MaPhieuDK
            LEFT JOIN dbo.KHOA_HOC kh     ON p.MaKhoaHoc = kh.MaKhoaHoc
            LEFT JOIN dbo.TAI_KHOAN tk    ON qt.NguoiPhat = tk.MaTK
            LEFT JOIN dbo.QUAN_LY ql      ON qt.NguoiPhat = ql.MaTK
            ${whereSql}
            ORDER BY
                CASE qt.TrangThaiNhan
                    WHEN N'ChoNhan'       THEN 1
                    WHEN N'ChoDuyetPhieu' THEN 2
                    WHEN N'DaNhan'        THEN 3
                    ELSE 4
                END,
                qt.MaQuaSuKien DESC
        `);

        const danhSach = (rs.recordset || []).map(r => ({
            ...r,
            HinhAnh: resolveDungCuImage(r.MaDungCu)
        }));
        res.json({ danhSach });
    } catch (err) {
        console.error('Lỗi GET /api/quanly/su-kien/qua-tang:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1i-quanly. Xác nhận phát quà sự kiện (Transaction UPDLOCK — trừ kho atomic, chống phát trùng)
app.post('/api/quanly/su-kien/qua-tang/:maQuaSuKien/phat', async (req, res) => {
    const maQuaSuKien = Number(req.params.maQuaSuKien);
    const ghiChu = String(req.body?.ghiChu || '').trim().slice(0, 300);

    if (!Number.isInteger(maQuaSuKien) || maQuaSuKien <= 0) {
        return res.status(400).json({ error: 'Mã phiếu quà sự kiện không hợp lệ.' });
    }

    const pool = await poolPromise;
    if (!(await hasSuKienTables(pool))) {
        return res.status(500).json({ error: 'Chưa chạy update_db.sql tạo bảng sự kiện ưu đãi.' });
    }

    const transaction = new sql.Transaction(pool);
    let started = false;
    try {
        await transaction.begin();
        started = true;

        // 1. Khóa dòng phiếu quà sự kiện bằng UPDLOCK, ROWLOCK
        const qtRes = await new sql.Request(transaction)
            .input('id', sql.Int, maQuaSuKien)
            .query(`
                SELECT qt.MaQuaSuKien, qt.MaSuKien, qt.MaPhieuDK, qt.MaHV, qt.MaDungCu,
                       qt.SoLuong, qt.MaNhanQua, qt.TrangThaiNhan, qt.GhiChu,
                       sk.TenSuKien, hv.HoTen AS TenHocVien
                FROM dbo.SU_KIEN_QUA_TANG qt WITH (UPDLOCK, ROWLOCK)
                JOIN dbo.SU_KIEN_UU_DAI sk ON qt.MaSuKien = sk.MaSuKien
                JOIN dbo.HOC_VIEN hv       ON qt.MaHV = hv.MaHV
                WHERE qt.MaQuaSuKien = @id
            `);

        if (!qtRes.recordset.length) {
            await transaction.rollback();
            started = false;
            return res.status(404).json({ error: `Không tìm thấy phiếu quà sự kiện #${maQuaSuKien}.` });
        }

        const qt = qtRes.recordset[0];
        if (qt.TrangThaiNhan !== 'ChoNhan') {
            await transaction.rollback();
            started = false;
            const errMsg = qt.TrangThaiNhan === 'DaNhan'
                ? `Phiếu quà ${qt.MaNhanQua} đã được phát trước đó.`
                : (qt.TrangThaiNhan === 'ChoDuyetPhieu'
                    ? `Phiếu đăng ký ${qt.MaPhieuDK} chưa được duyệt nên chưa thể phát quà.`
                    : `Phiếu quà ${qt.MaNhanQua} đã bị hủy.`);
            return res.status(400).json({ error: errMsg });
        }

        // 2. Khóa dòng kho dụng cụ bằng UPDLOCK, ROWLOCK & kiểm tra tồn kho > 0 đủ số lượng
        const dcRes = await new sql.Request(transaction)
            .input('maDC', sql.VarChar(20), qt.MaDungCu)
            .query(`
                SELECT MaDungCu, TenDungCu, ISNULL(SoLuongTon, 0) AS SoLuongTon
                FROM dbo.DUNG_CU_KHO WITH (UPDLOCK, ROWLOCK)
                WHERE MaDungCu = @maDC
            `);

        if (!dcRes.recordset.length) {
            throw new Error(`Không tìm thấy dụng cụ "${qt.MaDungCu}" trong kho.`);
        }
        const dc = dcRes.recordset[0];
        const soLuongPhat = Number(qt.SoLuong || 1);
        if (Number(dc.SoLuongTon || 0) < soLuongPhat) {
            await transaction.rollback();
            started = false;
            return res.status(400).json({
                error: `Tồn kho "${dc.TenDungCu}" chỉ còn ${dc.SoLuongTon}, không đủ để phát ${soLuongPhat}.`
            });
        }

        // 3. Trừ tồn kho trực tiếp (atomic check SoLuongTon >= @sl)
        const updKho = await new sql.Request(transaction)
            .input('maDC', sql.VarChar(20), qt.MaDungCu)
            .input('sl', sql.Int, soLuongPhat)
            .query(`
                UPDATE dbo.DUNG_CU_KHO
                SET SoLuongTon = SoLuongTon - @sl
                WHERE MaDungCu = @maDC AND SoLuongTon >= @sl
            `);
        if (!updKho.rowsAffected || updKho.rowsAffected[0] === 0) {
            throw new Error(`Không đủ tồn kho "${dc.TenDungCu}" để trừ khi phát quà.`);
        }

        // 4. Chuyển TrangThaiNhan -> DaNhan, ghi NgayPhat & NguoiPhat = req.user.maTK
        const ghiChuMoi = ghiChu || qt.GhiChu || null;
        await new sql.Request(transaction)
            .input('id', sql.Int, maQuaSuKien)
            .input('nguoiPhat', sql.VarChar(20), req.user.maTK)
            .input('ghiChu', sql.NVarChar(300), ghiChuMoi)
            .query(`
                UPDATE dbo.SU_KIEN_QUA_TANG
                SET TrangThaiNhan = N'DaNhan',
                    NgayPhat      = GETDATE(),
                    NguoiPhat     = @nguoiPhat,
                    GhiChu        = @ghiChu
                WHERE MaQuaSuKien = @id AND TrangThaiNhan = N'ChoNhan'
            `);

        await transaction.commit();
        started = false;

        res.json({
            message: `Đã phát thành công ${soLuongPhat} "${dc.TenDungCu}" (${qt.MaNhanQua}) cho học viên ${qt.TenHocVien}. Tồn kho còn ${Number(dc.SoLuongTon) - soLuongPhat}.`,
            maQuaSuKien,
            maNhanQua: qt.MaNhanQua,
            trangThaiNhan: 'DaNhan',
            tonKhoConLai: Number(dc.SoLuongTon) - soLuongPhat
        });
    } catch (err) {
        if (started) {
            try { await transaction.rollback(); } catch {}
        }
        console.error('Lỗi POST /api/quanly/su-kien/qua-tang/:id/phat:', err);
        res.status(400).json({ error: err.message });
    }
});

// ==================== MODULE SƠ ĐỒ LÀN BƠI, HỘ CHIẾU KÌNH NGƯ & CHỨNG NHẬN QR (ĐỢT 6A) ====================
const TRUNG_TAM_CERT_INFO = {
    ten: 'Trung tâm Dạy Bơi Kình Ngư Huế',
    diaDiem: 'Bể bơi Khách sạn Park View — 09 Ngô Quyền & 02 Trần Cao Vân, TP. Huế',
    hotline: '0911.345.369'
};

let _hasLanBoiColCache = false;
async function hasLanBoiColumn(connOrTx) {
    if (_hasLanBoiColCache) return true;
    try {
        const rs = await new sql.Request(connOrTx).query(`
            SELECT COL_LENGTH(N'dbo.LOP_HOC', N'SoLanBoi') AS ColLen
        `);
        if (rs.recordset[0]?.ColLen) {
            _hasLanBoiColCache = true;
            return true;
        }
    } catch (_) {}
    return false;
}

let _hasHoChieuTablesCache = false;
async function hasHoChieuTables(connOrTx) {
    if (_hasHoChieuTablesCache) return true;
    try {
        const rs = await new sql.Request(connOrTx).query(`
            SELECT
                OBJECT_ID(N'dbo.KY_NANG_BOI', 'U')           AS T1,
                OBJECT_ID(N'dbo.HO_CHIEU_KY_NANG', 'U')      AS T2,
                OBJECT_ID(N'dbo.CHUNG_NHAN_TOT_NGHIEP', 'U') AS T3
        `);
        const r = rs.recordset[0] || {};
        if (r.T1 && r.T2 && r.T3) {
            _hasHoChieuTablesCache = true;
            return true;
        }
    } catch (_) {}
    return false;
}

function computeLaneDensityStatus(siSo, toiDa, trangThaiLop) {
    const cur = Number(siSo || 0);
    const max = Number(toiDa || 0);
    if (trangThaiLop === 'DaDay' || (max > 0 && cur >= max)) return 'Day';
    if (max > 0 && cur / max >= 0.75) return 'GanDay';
    if (cur === 0) return 'Trong';
    return 'Thoang';
}

function computeXepLoaiTotNghiep(soBuoiDaHoc, soBuoiChuan) {
    const daHoc = Number(soBuoiDaHoc || 0);
    const chuan = Math.max(1, Number(soBuoiChuan || 15));
    if (daHoc > 0 && daHoc < chuan) return 'Xuất sắc (Tốt nghiệp sớm)';
    if (daHoc <= chuan) return 'Giỏi';
    return 'Hoàn thành';
}

function computePassportBadges({ trangThaiKhoaHoc, soBuoiDaHoc, soBuoiChuan, soDiemDanhThuc, kyNang }) {
    const badges = [];
    const list = Array.isArray(kyNang) ? kyNang : [];
    const daDatCount = list.filter(k => k.TrangThai === 'DaDat').length;
    const kn05 = list.find(k => k.MaKyNang === 'KN05');
    const daHoc = Number(soBuoiDaHoc || 0);
    const chuan = Math.max(1, Number(soBuoiChuan || 15));

    if (daHoc >= 5 || Number(soDiemDanhThuc || 0) >= 3) {
        badges.push({
            ma: 'ChuyenCan',
            ten: 'Chuyên cần',
            moTa: 'Duy trì nhịp độ tập luyện đều đặn trên đường bơi'
        });
    }
    if (kn05 && kn05.TrangThai === 'DaDat') {
        badges.push({
            ma: 'BoiDocLap25m',
            ten: 'Bơi độc lập 25m',
            moTa: 'Hoàn thành cự ly 25m liên tục không cần phao trợ lực'
        });
    }
    if (list.length > 0 && daDatCount >= list.length) {
        badges.push({
            ma: 'ChinhPhuc5KyNang',
            ten: 'Chinh phục 5/5 kỹ năng',
            moTa: 'Hoàn thành trọn bộ 5 mốc kỹ năng chuẩn Kình Ngư'
        });
    }
    if (trangThaiKhoaHoc === 'DaTotNghiep' && daHoc > 0 && daHoc < chuan) {
        badges.push({
            ma: 'TotNghiepSom',
            ten: 'Tốt nghiệp sớm',
            moTa: `Đạt chuẩn đầu ra sớm sau ${daHoc}/${chuan} buổi học`
        });
    }
    return badges;
}

async function resolveSessionMaGV(connOrTx, user) {
    if (!user) return '';
    if (user.maGV) return String(user.maGV).trim();
    if (!user.maTK) return '';
    const rs = await new sql.Request(connOrTx)
        .input('maTK', sql.VarChar(20), user.maTK)
        .query(`SELECT TOP 1 MaGV FROM dbo.GIAO_VIEN WHERE MaTK = @maTK`);
    return rs.recordset[0]?.MaGV ? String(rs.recordset[0].MaGV).trim() : '';
}

// Helper idempotent: tự cấp Chứng nhận tốt nghiệp điện tử có QR cho phiếu đã DaTotNghiep
async function issueCertificateIfGraduated(poolOrTx, maPhieuDK, nguoiCapMaTK = 'TK_QL01') {
    const cleanPdk = String(maPhieuDK || '').trim();
    if (!cleanPdk) throw new Error('Thiếu mã phiếu đăng ký.');

    const isTx = poolOrTx instanceof sql.Transaction;
    const ready = await hasHoChieuTables(poolOrTx);
    if (!ready) {
        return { skipped: true, reason: 'Chưa chạy PHẦN 7 trong update_db.sql.' };
    }

    const tx = isTx ? poolOrTx : new sql.Transaction(poolOrTx);
    let localStarted = false;
    try {
        if (!isTx) {
            await tx.begin();
            localStarted = true;
        }

        const pdkRes = await new sql.Request(tx)
            .input('maPhieuDK', sql.VarChar(20), cleanPdk)
            .query(`
                SELECT p.MaPhieuDK, p.MaHV, p.TrangThaiDuyet, p.TrangThaiKhoaHoc,
                       ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
                       ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
                       p.NgayTotNghiep
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
                WHERE p.MaPhieuDK = @maPhieuDK
            `);

        if (!pdkRes.recordset.length) {
            throw Object.assign(new Error(`Không tìm thấy phiếu đăng ký "${cleanPdk}".`), { statusCode: 404 });
        }
        const pdk = pdkRes.recordset[0];
        if (pdk.TrangThaiKhoaHoc !== 'DaTotNghiep') {
            throw Object.assign(new Error(`Phiếu "${cleanPdk}" chưa ở trạng thái Đã tốt nghiệp nên không thể cấp chứng nhận.`), { statusCode: 400 });
        }

        // Khóa bảng chứng nhận để kiểm tra tồn tại + sinh số thứ tự an toàn khi gọi song song
        const existRes = await new sql.Request(tx)
            .input('maPhieuDK', sql.VarChar(20), cleanPdk)
            .query(`
                SELECT MaChungNhan, MaPhieuDK, MaHV, MaXacThuc,
                       CONVERT(VARCHAR(19), NgayCap, 120) AS NgayCap,
                       NguoiCap, XepLoai, TrangThai
                FROM dbo.CHUNG_NHAN_TOT_NGHIEP WITH (UPDLOCK, HOLDLOCK)
                WHERE MaPhieuDK = @maPhieuDK
            `);

        if (existRes.recordset.length) {
            const cur = existRes.recordset[0];
            if (localStarted) { await tx.commit(); localStarted = false; }
            return {
                alreadyIssued: true,
                chungNhan: {
                    ...cur,
                    duongDanXacThuc: `/xac-thuc-chung-nhan.html?code=${encodeURIComponent(cur.MaXacThuc)}`
                }
            };
        }

        // Đồng bộ 5/5 mốc kỹ năng sang DaDat khi tốt nghiệp (không ghi đè NgayDat cũ nếu đã DaDat)
        const capMaTK = nguoiCapMaTK || 'TK_QL01';
        await new sql.Request(tx)
            .input('maPhieuDK', sql.VarChar(20), cleanPdk)
            .input('maHV', sql.VarChar(20), pdk.MaHV)
            .input('nguoiXN', sql.VarChar(20), capMaTK)
            .query(`
                UPDATE dbo.HO_CHIEU_KY_NANG
                SET TrangThai    = N'DaDat',
                    NgayDat      = ISNULL(NgayDat, GETDATE()),
                    NguoiXacNhan = ISNULL(NguoiXacNhan, @nguoiXN)
                WHERE MaPhieuDK = @maPhieuDK
                  AND TrangThai <> N'DaDat';

                INSERT INTO dbo.HO_CHIEU_KY_NANG (MaPhieuDK, MaHV, MaKyNang, TrangThai, NgayDat, NguoiXacNhan, GhiChu)
                SELECT @maPhieuDK, @maHV, k.MaKyNang, N'DaDat', GETDATE(), @nguoiXN, N'Đạt chuẩn đầu ra tốt nghiệp khóa học'
                FROM dbo.KY_NANG_BOI k
                WHERE k.TrangThai = N'HoatDong'
                  AND NOT EXISTS (
                      SELECT 1 FROM dbo.HO_CHIEU_KY_NANG h
                      WHERE h.MaPhieuDK = @maPhieuDK AND h.MaKyNang = k.MaKyNang
                  );
            `);

        // Sinh mã chứng nhận CNKN-YYYY-XXXX & mã xác thực KNYY-XXXXXXXX khó đoán
        const yearNow = new Date().getFullYear();
        const prefixCN = `CNKN-${yearNow}-`;
        const maxRes = await new sql.Request(tx)
            .input('likePrefix', sql.VarChar(30), `${prefixCN}%`)
            .query(`
                SELECT ISNULL(MAX(TRY_CAST(RIGHT(MaChungNhan, 4) AS INT)), 0) AS MaxSeq
                FROM dbo.CHUNG_NHAN_TOT_NGHIEP WITH (UPDLOCK, HOLDLOCK)
                WHERE MaChungNhan LIKE @likePrefix
            `);
        const nextSeq = Number(maxRes.recordset[0]?.MaxSeq || 0) + 1;
        const maChungNhan = `${prefixCN}${String(nextSeq).padStart(4, '0')}`;

        const yy = String(yearNow).slice(-2);
        let maXacThuc = `KN${yy}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        for (let attempt = 0; attempt < 8; attempt++) {
            const dup = await new sql.Request(tx)
                .input('code', sql.VarChar(40), maXacThuc)
                .query(`SELECT 1 FROM dbo.CHUNG_NHAN_TOT_NGHIEP WHERE MaXacThuc = @code`);
            if (!dup.recordset.length) break;
            maXacThuc = `KN${yy}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        }

        const xepLoai = computeXepLoaiTotNghiep(pdk.SoBuoiDaHoc, pdk.SoBuoiChuan);
        await new sql.Request(tx)
            .input('maCN', sql.VarChar(30), maChungNhan)
            .input('maPhieuDK', sql.VarChar(20), cleanPdk)
            .input('maHV', sql.VarChar(20), pdk.MaHV)
            .input('maXT', sql.VarChar(40), maXacThuc)
            .input('nguoiCap', sql.VarChar(20), capMaTK)
            .input('xepLoai', sql.NVarChar(50), xepLoai)
            .query(`
                INSERT INTO dbo.CHUNG_NHAN_TOT_NGHIEP
                    (MaChungNhan, MaPhieuDK, MaHV, MaXacThuc, NgayCap, NguoiCap, XepLoai, TrangThai)
                VALUES
                    (@maCN, @maPhieuDK, @maHV, @maXT, GETDATE(), @nguoiCap, @xepLoai, N'HieuLuc')
            `);

        const createdRes = await new sql.Request(tx)
            .input('maCN', sql.VarChar(30), maChungNhan)
            .query(`
                SELECT MaChungNhan, MaPhieuDK, MaHV, MaXacThuc,
                       CONVERT(VARCHAR(19), NgayCap, 120) AS NgayCap,
                       NguoiCap, XepLoai, TrangThai
                FROM dbo.CHUNG_NHAN_TOT_NGHIEP
                WHERE MaChungNhan = @maCN
            `);

        if (localStarted) {
            await tx.commit();
            localStarted = false;
        }
        const cn = createdRes.recordset[0];
        return {
            alreadyIssued: false,
            chungNhan: {
                ...cn,
                duongDanXacThuc: `/xac-thuc-chung-nhan.html?code=${encodeURIComponent(cn.MaXacThuc)}`
            }
        };
    } catch (err) {
        if (localStarted) {
            try { await tx.rollback(); } catch {}
        }
        throw err;
    }
}

// 1j-public. Sơ đồ 6 Làn Bơi công khai theo ca (TUYỆT ĐỐI KHÔNG lộ tên HV, SĐT, Email, doanh thu)
app.get('/api/public/so-do-lan-boi', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasLanBoiColumn(pool))) {
            return res.json({ caHoc: [], soDoTheoCa: [], tongQuan: { tongLan: 6, tongLopHoatDong: 0 } });
        }

        const maCaFilter = String(req.query.maCa || '').trim();
        const caRes = await pool.request().query(`
            SELECT MaCa, TenCa,
                   CONVERT(VARCHAR(5), GioBatDau, 108) AS GioBatDau,
                   CONVERT(VARCHAR(5), GioKetThuc, 108) AS GioKetThuc
            FROM dbo.CA_HOC
            ORDER BY GioBatDau, MaCa
        `);
        const allCa = caRes.recordset || [];
        const targetCa = maCaFilter ? allCa.filter(c => c.MaCa === maCaFilter) : allCa;

        const lopRes = await pool.request().query(`
            SELECT
                l.MaLop,
                l.SoLanBoi,
                l.MaKhoaHoc,
                kh.TenKhoaHoc,
                kh.LoaiLop,
                kh.CapDo,
                ISNULL(kh.SiSoToiDa, 0) AS SiSoToiDa,
                gv.HoTen AS TenHLV,
                l.NhomNgayHoc,
                ISNULL(l.SiSoHienTai, 0) AS SiSoHienTai,
                l.TrangThaiLop,
                lch.MaCa
            FROM dbo.LOP_HOC l
            JOIN dbo.LOP_CA_HOC lch ON l.MaLop = lch.MaLop
            JOIN dbo.KHOA_HOC kh    ON l.MaKhoaHoc = kh.MaKhoaHoc
            LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
            WHERE l.TrangThaiLop <> N'KetThuc'
            ORDER BY lch.MaCa, l.SoLanBoi, l.MaLop
        `);

        const lopRows = lopRes.recordset || [];
        const byCaLane = new Map();
        for (const r of lopRows) {
            if (!r.SoLanBoi) continue;
            const key = `${r.MaCa}|${r.SoLanBoi}`;
            if (!byCaLane.has(key)) byCaLane.set(key, []);
            const siSo = Number(r.SiSoHienTai || 0);
            const toiDa = Number(r.SiSoToiDa || 0);
            byCaLane.get(key).push({
                MaLop: r.MaLop,
                MaKhoaHoc: r.MaKhoaHoc,
                TenKhoaHoc: r.TenKhoaHoc,
                LoaiLop: r.LoaiLop,
                CapDo: r.CapDo,
                TenHLV: r.TenHLV || 'Đang phân công',
                NhomNgayHoc: r.NhomNgayHoc,
                SiSoHienTai: siSo,
                SiSoToiDa: toiDa,
                ConTrong: Math.max(0, toiDa - siSo),
                TrangThaiLop: r.TrangThaiLop,
                MucDoKin: computeLaneDensityStatus(siSo, toiDa, r.TrangThaiLop)
            });
        }

        const soDoTheoCa = targetCa.map(ca => {
            const lanBoi = [];
            let soLanCoLop = 0;
            for (let lane = 1; lane <= 6; lane++) {
                const classes = byCaLane.get(`${ca.MaCa}|${lane}`) || [];
                const primary = classes[0] || null;
                if (primary) soLanCoLop++;
                lanBoi.push({
                    soLan: lane,
                    tenLan: `Làn ${lane}`,
                    trangThaiLan: primary ? primary.MucDoKin : 'Trong',
                    lop: primary,
                    cacLop: classes
                });
            }
            return {
                MaCa: ca.MaCa,
                TenCa: ca.TenCa,
                GioBatDau: ca.GioBatDau,
                GioKetThuc: ca.GioKetThuc,
                soLanCoLop,
                soLanTrong: 6 - soLanCoLop,
                lanBoi
            };
        });

        res.json({
            trungTam: TRUNG_TAM_CERT_INFO,
            caHoc: allCa,
            soDoTheoCa,
            tongQuan: {
                tongLan: 6,
                tongCa: allCa.length,
                tongLopHoatDong: new Set(lopRows.map(r => r.MaLop)).size
            }
        });
    } catch (err) {
        console.error('Lỗi GET /api/public/so-do-lan-boi:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1k-public. Tra cứu xác thực Chứng nhận tốt nghiệp điện tử bằng mã QR (KHÔNG lộ SĐT/Email/NamSinh/MaTK/MaHV)
app.get('/api/public/chung-nhan/:maXacThuc', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasHoChieuTables(pool))) {
            return res.status(404).json({ error: 'Chưa khởi tạo dữ liệu chứng nhận.' });
        }

        const maXacThuc = String(req.params.maXacThuc || '').trim();
        if (!maXacThuc || maXacThuc.length > 40) {
            return res.status(404).json({ error: 'Không tìm thấy chứng nhận tương ứng với mã xác thực này.' });
        }

        const rs = await pool.request()
            .input('code', sql.VarChar(40), maXacThuc)
            .query(`
                SELECT
                    cn.MaChungNhan,
                    cn.MaXacThuc,
                    cn.MaPhieuDK,
                    CONVERT(VARCHAR(10), cn.NgayCap, 23)        AS NgayCap,
                    CONVERT(VARCHAR(10), p.NgayTotNghiep, 23)   AS NgayTotNghiep,
                    cn.XepLoai,
                    cn.TrangThai,
                    hv.HoTen                                    AS HoTenHV,
                    kh.TenKhoaHoc,
                    kh.LoaiLop,
                    kh.CapDo,
                    ISNULL(p.SoBuoiDaHoc, 0)                    AS SoBuoiHoanThanh,
                    ISNULL(kh.SoBuoiChuan, 15)                  AS SoBuoiChuan,
                    gv.HoTen                                    AS TenHLV
                FROM dbo.CHUNG_NHAN_TOT_NGHIEP cn
                JOIN dbo.PHIEU_DANG_KY p  ON cn.MaPhieuDK = p.MaPhieuDK
                JOIN dbo.HOC_VIEN hv      ON cn.MaHV = hv.MaHV
                JOIN dbo.KHOA_HOC kh      ON p.MaKhoaHoc = kh.MaKhoaHoc
                LEFT JOIN dbo.LOP_HOC l   ON p.MaLop = l.MaLop
                LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
                WHERE cn.MaXacThuc = @code
            `);

        if (!rs.recordset.length) {
            return res.status(404).json({ error: 'Không tìm thấy chứng nhận hợp lệ với mã xác thực đã nhập.' });
        }

        const row = rs.recordset[0];
        const knRes = await pool.request()
            .input('maPhieuDK', sql.VarChar(20), row.MaPhieuDK)
            .query(`
                SELECT
                    k.MaKyNang,
                    k.TenKyNang,
                    k.ThuTu,
                    k.IconKey,
                    ISNULL(h.TrangThai, N'DaDat') AS TrangThai,
                    CONVERT(VARCHAR(10), h.NgayDat, 23) AS NgayDat
                FROM dbo.KY_NANG_BOI k
                LEFT JOIN dbo.HO_CHIEU_KY_NANG h
                  ON h.MaKyNang = k.MaKyNang AND h.MaPhieuDK = @maPhieuDK
                WHERE k.TrangThai = N'HoatDong'
                ORDER BY k.ThuTu, k.MaKyNang
            `);

        res.json({
            MaChungNhan: row.MaChungNhan,
            MaXacThuc: row.MaXacThuc,
            HoTenHV: row.HoTenHV,
            TenKhoaHoc: row.TenKhoaHoc,
            LoaiLop: row.LoaiLop,
            CapDo: row.CapDo,
            TenHLV: row.TenHLV || 'Ban Huấn luyện Kình Ngư',
            NgayCap: row.NgayCap,
            NgayTotNghiep: row.NgayTotNghiep || row.NgayCap,
            XepLoai: row.XepLoai,
            SoBuoiHoanThanh: Number(row.SoBuoiHoanThanh || 0),
            SoBuoiChuan: Number(row.SoBuoiChuan || 15),
            kyNangDatDuoc: knRes.recordset || [],
            TrangThai: row.TrangThai,
            hopLe: row.TrangThai === 'HieuLuc',
            trungTam: TRUNG_TAM_CERT_INFO
        });
    } catch (err) {
        console.error('Lỗi GET /api/public/chung-nhan/:maXacThuc:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1l-quanly. Sơ đồ Làn Bơi chi tiết cho Quản lý (?maCa=&nhomNgay=ALL|2-4-6|3-5-7)
app.get('/api/quanly/so-do-lan-boi', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasLanBoiColumn(pool))) {
            return res.status(500).json({ error: 'Chưa chạy PHẦN 7 trong update_db.sql để tạo cột SoLanBoi.' });
        }

        const maCaFilter = String(req.query.maCa || '').trim();
        const rawNhomNgay = String(req.query.nhomNgay || 'ALL').trim();
        const nhomNgayFilter = ['2-4-6', '3-5-7', 'LinhHoat'].includes(rawNhomNgay) ? rawNhomNgay : 'ALL';

        const [caRes, lopRes, hvRes] = await Promise.all([
            pool.request().query(`
                SELECT MaCa, TenCa,
                       CONVERT(VARCHAR(5), GioBatDau, 108) AS GioBatDau,
                       CONVERT(VARCHAR(5), GioKetThuc, 108) AS GioKetThuc
                FROM dbo.CA_HOC
                ORDER BY GioBatDau, MaCa
            `),
            pool.request().query(`
                SELECT
                    l.MaLop, l.SoLanBoi, l.MaKhoaHoc, kh.TenKhoaHoc, kh.LoaiLop, kh.CapDo,
                    ISNULL(kh.SiSoToiDa, 0) AS SiSoToiDa, ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
                    l.MaGV, gv.HoTen AS TenHLV, l.NhomNgayHoc,
                    ISNULL(l.SiSoHienTai, 0) AS SiSoHienTai, l.TrangThaiLop,
                    lch.MaCa
                FROM dbo.LOP_HOC l
                LEFT JOIN dbo.LOP_CA_HOC lch ON l.MaLop = lch.MaLop
                JOIN dbo.KHOA_HOC kh         ON l.MaKhoaHoc = kh.MaKhoaHoc
                LEFT JOIN dbo.GIAO_VIEN gv   ON l.MaGV = gv.MaGV
                WHERE l.TrangThaiLop <> N'KetThuc'
                ORDER BY l.MaLop, lch.MaCa
            `),
            pool.request().query(`
                SELECT
                    p.MaPhieuDK, p.MaHV, hv.HoTen, hv.SoDienThoai, p.MaLop,
                    ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
                    ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
                    ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') AS TrangThaiKhoaHoc
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
                JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
                WHERE p.TrangThaiDuyet = N'DaDuyet'
                  AND ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') <> N'DaTotNghiep'
                  AND p.MaLop IS NOT NULL
                ORDER BY p.MaLop, hv.HoTen
            `)
        ]);

        const allCa = caRes.recordset || [];
        const targetCa = maCaFilter ? allCa.filter(c => c.MaCa === maCaFilter) : allCa;
        const allLopRows = lopRes.recordset || [];
        const matchNhomNgay = (val) => {
            if (nhomNgayFilter === 'ALL') return true;
            const norm = String(val || '').trim();
            if (nhomNgayFilter === 'LinhHoat') return norm === 'LinhHoat' || !norm;
            return norm === nhomNgayFilter || norm === 'LinhHoat';
        };
        const lopRows = allLopRows.filter(r => matchNhomNgay(r.NhomNgayHoc));
        const hvRows = hvRes.recordset || [];

        const hvByLop = new Map();
        for (const h of hvRows) {
            if (!hvByLop.has(h.MaLop)) hvByLop.set(h.MaLop, []);
            hvByLop.get(h.MaLop).push(h);
        }

        const byCaLane = new Map();
        const uniqueClasses = new Map();
        const lopChuaGanLanMap = new Map();

        for (const r of lopRows) {
            if (!uniqueClasses.has(r.MaLop)) {
                uniqueClasses.set(r.MaLop, {
                    MaLop: r.MaLop,
                    SoLanBoi: r.SoLanBoi ? Number(r.SoLanBoi) : null,
                    MaKhoaHoc: r.MaKhoaHoc,
                    TenKhoaHoc: r.TenKhoaHoc,
                    LoaiLop: r.LoaiLop,
                    CapDo: r.CapDo,
                    MaGV: r.MaGV,
                    TenHLV: r.TenHLV || 'Chưa phân công',
                    NhomNgayHoc: r.NhomNgayHoc,
                    SiSoHienTai: Number(r.SiSoHienTai || 0),
                    SiSoToiDa: Number(r.SiSoToiDa || 0),
                    TrangThaiLop: r.TrangThaiLop,
                    danhSachCa: []
                });
            }
            if (r.MaCa) uniqueClasses.get(r.MaLop).danhSachCa.push(r.MaCa);

            if (!r.SoLanBoi) {
                if (!lopChuaGanLanMap.has(r.MaLop)) {
                    lopChuaGanLanMap.set(r.MaLop, {
                        ...uniqueClasses.get(r.MaLop),
                        hocVien: hvByLop.get(r.MaLop) || []
                    });
                }
                continue;
            }
            if (!r.MaCa) continue;

            const key = `${r.MaCa}|${r.SoLanBoi}`;
            if (!byCaLane.has(key)) byCaLane.set(key, []);
            const siSo = Number(r.SiSoHienTai || 0);
            const toiDa = Number(r.SiSoToiDa || 0);

            byCaLane.get(key).push({
                MaLop: r.MaLop,
                SoLanBoi: Number(r.SoLanBoi),
                MaKhoaHoc: r.MaKhoaHoc,
                TenKhoaHoc: r.TenKhoaHoc,
                LoaiLop: r.LoaiLop,
                CapDo: r.CapDo,
                MaGV: r.MaGV,
                TenHLV: r.TenHLV || 'Chưa phân công',
                NhomNgayHoc: r.NhomNgayHoc,
                SiSoHienTai: siSo,
                SiSoToiDa: toiDa,
                ConTrong: Math.max(0, toiDa - siSo),
                TrangThaiLop: r.TrangThaiLop,
                MucDoKin: computeLaneDensityStatus(siSo, toiDa, r.TrangThaiLop),
                hocVien: hvByLop.get(r.MaLop) || []
            });
        }

        let caDongNhat = null;
        const soDoTheoCa = targetCa.map(ca => {
            const lanBoi = [];
            let soLanCoLop = 0;
            let tongHVTrongCa = 0;
            for (let lane = 1; lane <= 6; lane++) {
                const classes = byCaLane.get(`${ca.MaCa}|${lane}`) || [];
                const primary = classes[0] || null;
                if (primary) {
                    soLanCoLop++;
                    tongHVTrongCa += classes.reduce((s, c) => s + Number(c.SiSoHienTai || 0), 0);
                }
                lanBoi.push({
                    soLan: lane,
                    tenLan: `Làn ${lane}`,
                    trangThaiLan: primary ? primary.MucDoKin : 'Trong',
                    lop: primary,
                    cacLop: classes
                });
            }
            if (!caDongNhat || soLanCoLop > caDongNhat.soLanCoLop || (soLanCoLop === caDongNhat.soLanCoLop && tongHVTrongCa > caDongNhat.tongHV)) {
                caDongNhat = { MaCa: ca.MaCa, TenCa: ca.TenCa, GioBatDau: ca.GioBatDau, GioKetThuc: ca.GioKetThuc, soLanCoLop, tongHV: tongHVTrongCa };
            }
            return {
                MaCa: ca.MaCa,
                TenCa: ca.TenCa,
                GioBatDau: ca.GioBatDau,
                GioKetThuc: ca.GioKetThuc,
                soLanCoLop,
                soLanTrong: 6 - soLanCoLop,
                tongHVTrongCa,
                lanBoi
            };
        });

        const allUniqueList = Array.from(uniqueClasses.values());
        const tongSucChua = allUniqueList.reduce((s, c) => s + Number(c.SiSoToiDa || 0), 0);
        const tongHVDangHoc = allUniqueList.reduce((s, c) => s + Number(c.SiSoHienTai || 0), 0);

        res.json({
            nhomNgay: nhomNgayFilter,
            caHoc: allCa,
            kpi: {
                tongLan: 6,
                tongLopHoatDong: allUniqueList.length,
                soLopDaGanLan: allUniqueList.filter(c => c.SoLanBoi !== null).length,
                soLopChuaGanLan: lopChuaGanLanMap.size,
                tongHocVienDangHoc: tongHVDangHoc,
                tongSucChua,
                tyLeLapDay: tongSucChua > 0 ? Math.round((tongHVDangHoc / tongSucChua) * 100) : 0,
                caDongNhat
            },
            soDoTheoCa,
            lopChuaGanLan: Array.from(lopChuaGanLanMap.values())
        });
    } catch (err) {
        console.error('Lỗi GET /api/quanly/so-do-lan-boi:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1m-quanly. Phân / đổi làn bơi cho lớp (Transaction UPDLOCK, HOLDLOCK chống trùng làn cùng MaCa)
app.patch('/api/quanly/lop/:maLop/lan-boi', async (req, res) => {
    const maLop = String(req.params.maLop || '').trim();
    const rawLan = req.body?.soLanBoi;
    const isClear = rawLan === null || rawLan === undefined || String(rawLan).trim() === '';
    const soLanBoi = isClear ? null : parseInt(rawLan, 10);

    if (!maLop) return res.status(400).json({ error: 'Thiếu mã lớp học.' });
    if (!isClear && (!Number.isInteger(soLanBoi) || soLanBoi < 1 || soLanBoi > 6)) {
        return res.status(400).json({ error: 'Số làn bơi phải nằm trong khoảng từ 1 đến 6 (hoặc để trống để bỏ gán làn).' });
    }

    const pool = await poolPromise;
    if (!(await hasLanBoiColumn(pool))) {
        return res.status(500).json({ error: 'Chưa chạy PHẦN 7 trong update_db.sql để tạo cột SoLanBoi.' });
    }

    const tx = new sql.Transaction(pool);
    let started = false;
    try {
        await tx.begin();
        started = true;

        // 1. Lấy các ca của lớp và khóa CA_HOC theo thứ tự tăng dần để chống phantom read khi gọi song song
        const caRes = await new sql.Request(tx)
            .input('maLop', sql.VarChar(20), maLop)
            .query(`
                SELECT c.MaCa
                FROM dbo.CA_HOC c WITH (UPDLOCK, HOLDLOCK)
                WHERE c.MaCa IN (SELECT MaCa FROM dbo.LOP_CA_HOC WHERE MaLop = @maLop)
                ORDER BY c.MaCa
            `);

        // 2. Khóa chính dòng lớp học cần cập nhật
        const lopRes = await new sql.Request(tx)
            .input('maLop', sql.VarChar(20), maLop)
            .query(`
                SELECT MaLop, SoLanBoi, TrangThaiLop
                FROM dbo.LOP_HOC WITH (UPDLOCK, HOLDLOCK)
                WHERE MaLop = @maLop
            `);

        if (!lopRes.recordset.length) {
            await tx.rollback();
            started = false;
            return res.status(404).json({ error: `Không tìm thấy lớp học "${maLop}".` });
        }

        const lop = lopRes.recordset[0];
        if (soLanBoi !== null && lop.TrangThaiLop !== 'KetThuc' && (caRes.recordset || []).length > 0) {
            const conflictRes = await new sql.Request(tx)
                .input('maLop', sql.VarChar(20), maLop)
                .input('soLanBoi', sql.TinyInt, soLanBoi)
                .query(`
                    SELECT TOP 1
                        l2.MaLop AS LopTrung,
                        kh2.TenKhoaHoc,
                        c.MaCa,
                        CONVERT(VARCHAR(5), c.GioBatDau, 108) AS GioBatDau,
                        CONVERT(VARCHAR(5), c.GioKetThuc, 108) AS GioKetThuc
                    FROM dbo.LOP_HOC l2 WITH (UPDLOCK, HOLDLOCK)
                    JOIN dbo.LOP_CA_HOC lch2 ON l2.MaLop = lch2.MaLop
                    JOIN dbo.LOP_CA_HOC lch1 ON lch1.MaCa = lch2.MaCa AND lch1.MaLop = @maLop
                    JOIN dbo.CA_HOC c        ON c.MaCa = lch2.MaCa
                    LEFT JOIN dbo.KHOA_HOC kh2 ON l2.MaKhoaHoc = kh2.MaKhoaHoc
                    WHERE l2.MaLop <> @maLop
                      AND l2.TrangThaiLop <> N'KetThuc'
                      AND l2.SoLanBoi = @soLanBoi
                `);

            if (conflictRes.recordset.length) {
                const cf = conflictRes.recordset[0];
                await tx.rollback();
                started = false;
                return res.status(409).json({
                    error: `Làn ${soLanBoi} trong ca ${cf.MaCa} (${cf.GioBatDau}–${cf.GioKetThuc}) đã được gán cho lớp ${cf.LopTrung} (${cf.TenKhoaHoc || ''}). Vui lòng chọn làn trống khác.`,
                    conflict: cf
                });
            }
        }

        await new sql.Request(tx)
            .input('maLop', sql.VarChar(20), maLop)
            .input('soLanBoi', sql.TinyInt, soLanBoi)
            .query(`UPDATE dbo.LOP_HOC SET SoLanBoi = @soLanBoi WHERE MaLop = @maLop`);

        await tx.commit();
        started = false;

        res.json({
            message: soLanBoi
                ? `Đã xếp lớp ${maLop} vào Làn ${soLanBoi} thành công!`
                : `Đã gỡ phân làn cho lớp ${maLop}.`,
            maLop,
            soLanBoi
        });
    } catch (err) {
        if (started) {
            try { await tx.rollback(); } catch {}
        }
        console.error('Lỗi PATCH /api/quanly/lop/:maLop/lan-boi:', err);
        res.status(400).json({ error: err.message });
    }
});

// 1n-hocvien. Hộ chiếu Kình Ngư của Học viên (RBAC hocvien + chống IDOR theo req.user.maTK)
app.get('/api/hocvien/ho-chieu', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasHoChieuTables(pool))) {
            return res.status(500).json({ error: 'Chưa chạy PHẦN 7 trong update_db.sql để tạo bảng Hộ chiếu Kình Ngư.' });
        }

        const sessionMaTK = req.user.maTK;
        const reqMaHV = String(req.query.maHV || '').trim();
        const hvThuocTK = await getStudentIdsForMaTK(pool, sessionMaTK);

        if (reqMaHV && !hvThuocTK.includes(reqMaHV)) {
            return res.status(403).json({ error: 'Bạn không có quyền xem Hộ chiếu Kình Ngư của học viên thuộc tài khoản khác.' });
        }

        const dsHvRes = await pool.request()
            .input('maTK', sql.VarChar(20), sessionMaTK)
            .query(`SELECT MaHV, HoTen, NamSinh FROM dbo.HOC_VIEN WHERE MaTK = @maTK ORDER BY MaHV`);
        const dsHocVien = dsHvRes.recordset || [];

        const knMasterRes = await pool.request().query(`
            SELECT MaKyNang, TenKyNang, MoTa, ThuTu, IconKey
            FROM dbo.KY_NANG_BOI
            WHERE TrangThai = N'HoatDong'
            ORDER BY ThuTu, MaKyNang
        `);
        const kyNangChuan = knMasterRes.recordset || [];

        const pdkReq = pool.request().input('maTK', sql.VarChar(20), sessionMaTK);
        let filterHvSql = '';
        if (reqMaHV) {
            pdkReq.input('maHV', sql.VarChar(20), reqMaHV);
            filterHvSql = 'AND p.MaHV = @maHV';
        }

        const pdkRes = await pdkReq.query(`
            SELECT
                p.MaPhieuDK, p.MaHV, hv.HoTen,
                p.MaKhoaHoc, kh.TenKhoaHoc, kh.LoaiLop, kh.CapDo,
                ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
                ISNULL(p.SoBuoiDaHoc, 0)   AS SoBuoiDaHoc,
                ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') AS TrangThaiKhoaHoc,
                CONVERT(VARCHAR(10), p.NgayDangKy, 23)    AS NgayDangKy,
                CONVERT(VARCHAR(10), p.NgayTotNghiep, 23) AS NgayTotNghiep,
                p.MaLop, l.NhomNgayHoc, gv.HoTen AS TenHLV,
                (SELECT COUNT(*) FROM dbo.DIEM_DANH dd WHERE dd.MaPhieuDK = p.MaPhieuDK) AS SoDiemDanhThuc
            FROM dbo.PHIEU_DANG_KY p
            JOIN dbo.HOC_VIEN hv      ON p.MaHV = hv.MaHV
            JOIN dbo.KHOA_HOC kh      ON p.MaKhoaHoc = kh.MaKhoaHoc
            LEFT JOIN dbo.LOP_HOC l   ON p.MaLop = l.MaLop
            LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
            WHERE hv.MaTK = @maTK
              AND p.TrangThaiDuyet = N'DaDuyet'
              ${filterHvSql}
            ORDER BY
                CASE ISNULL(p.TrangThaiKhoaHoc, N'DangHoc')
                    WHEN N'DangHoc'     THEN 1
                    WHEN N'HocBoSung'   THEN 2
                    WHEN N'ChoDanhGia'  THEN 3
                    WHEN N'DaTotNghiep' THEN 4
                    ELSE 5
                END,
                p.NgayDangKy DESC, p.MaPhieuDK DESC
        `);

        const pdkList = pdkRes.recordset || [];
        if (!pdkList.length) {
            return res.json({
                dsHocVien,
                maHVDangChon: reqMaHV || (dsHocVien[0]?.MaHV || null),
                danhSachKyNangChuan: kyNangChuan,
                hoChieu: []
            });
        }

        const [hcknRes, cnRes, ddNoteRes] = await Promise.all([
            pool.request()
                .input('maTK', sql.VarChar(20), sessionMaTK)
                .query(`
                    SELECT
                        h.MaPhieuDK, h.MaKyNang, h.TrangThai,
                        CONVERT(VARCHAR(10), h.NgayDat, 23) AS NgayDat,
                        h.GhiChu,
                        COALESCE(gv.HoTen, ql.HoTen, tk.TenDangNhap) AS TenNguoiXacNhan
                    FROM dbo.HO_CHIEU_KY_NANG h
                    JOIN dbo.HOC_VIEN hv       ON h.MaHV = hv.MaHV
                    LEFT JOIN dbo.TAI_KHOAN tk ON h.NguoiXacNhan = tk.MaTK
                    LEFT JOIN dbo.GIAO_VIEN gv ON h.NguoiXacNhan = gv.MaTK
                    LEFT JOIN dbo.QUAN_LY ql   ON h.NguoiXacNhan = ql.MaTK
                    WHERE hv.MaTK = @maTK
                `),
            pool.request()
                .input('maTK', sql.VarChar(20), sessionMaTK)
                .query(`
                    SELECT
                        cn.MaChungNhan, cn.MaPhieuDK, cn.MaXacThuc,
                        CONVERT(VARCHAR(10), cn.NgayCap, 23) AS NgayCap,
                        cn.XepLoai, cn.TrangThai
                    FROM dbo.CHUNG_NHAN_TOT_NGHIEP cn
                    JOIN dbo.HOC_VIEN hv ON cn.MaHV = hv.MaHV
                    WHERE hv.MaTK = @maTK
                `),
            pool.request()
                .input('maTK', sql.VarChar(20), sessionMaTK)
                .query(`
                    SELECT
                        dd.MaDiemDanh, dd.MaPhieuDK,
                        CONVERT(VARCHAR(10), dd.NgayDiemDanh, 23) AS NgayDiemDanh,
                        dd.LoaiBuoi, dd.GhiChuKyNang,
                        gv.HoTen AS TenHLV
                    FROM dbo.DIEM_DANH dd
                    JOIN dbo.PHIEU_DANG_KY p ON dd.MaPhieuDK = p.MaPhieuDK
                    JOIN dbo.HOC_VIEN hv     ON p.MaHV = hv.MaHV
                    LEFT JOIN dbo.GIAO_VIEN gv ON dd.MaGV = gv.MaGV
                    WHERE hv.MaTK = @maTK
                      AND dd.GhiChuKyNang IS NOT NULL
                      AND LTRIM(RTRIM(dd.GhiChuKyNang)) <> N''
                    ORDER BY dd.NgayDiemDanh DESC, dd.MaDiemDanh DESC
                `)
        ]);

        const hcknByPdk = new Map();
        for (const h of hcknRes.recordset || []) {
            if (!hcknByPdk.has(h.MaPhieuDK)) hcknByPdk.set(h.MaPhieuDK, new Map());
            hcknByPdk.get(h.MaPhieuDK).set(h.MaKyNang, h);
        }

        const cnByPdk = new Map();
        for (const c of cnRes.recordset || []) {
            cnByPdk.set(c.MaPhieuDK, {
                ...c,
                duongDanXacThuc: `/xac-thuc-chung-nhan.html?code=${encodeURIComponent(c.MaXacThuc)}`
            });
        }

        const notesByPdk = new Map();
        for (const n of ddNoteRes.recordset || []) {
            if (!notesByPdk.has(n.MaPhieuDK)) notesByPdk.set(n.MaPhieuDK, []);
            if (notesByPdk.get(n.MaPhieuDK).length < 10) notesByPdk.get(n.MaPhieuDK).push(n);
        }

        const hoChieu = pdkList.map(p => {
            const skillMap = hcknByPdk.get(p.MaPhieuDK) || new Map();
            const kyNang = kyNangChuan.map(k => {
                const st = skillMap.get(k.MaKyNang);
                return {
                    MaKyNang: k.MaKyNang,
                    TenKyNang: k.TenKyNang,
                    MoTa: k.MoTa,
                    ThuTu: k.ThuTu,
                    IconKey: k.IconKey,
                    TrangThai: st?.TrangThai || 'ChuaDat',
                    NgayDat: st?.NgayDat || null,
                    GhiChu: st?.GhiChu || '',
                    TenNguoiXacNhan: st?.TenNguoiXacNhan || null
                };
            });
            const soKyNangDat = kyNang.filter(k => k.TrangThai === 'DaDat').length;
            const soBuoiChuan = Math.max(1, Number(p.SoBuoiChuan || 15));
            const soBuoiDaHoc = Number(p.SoBuoiDaHoc || 0);

            return {
                MaPhieuDK: p.MaPhieuDK,
                MaHV: p.MaHV,
                HoTen: p.HoTen,
                MaKhoaHoc: p.MaKhoaHoc,
                TenKhoaHoc: p.TenKhoaHoc,
                LoaiLop: p.LoaiLop,
                CapDo: p.CapDo,
                MaLop: p.MaLop,
                NhomNgayHoc: p.NhomNgayHoc,
                TenHLV: p.TenHLV || 'Ban Huấn luyện Kình Ngư',
                TrangThaiKhoaHoc: p.TrangThaiKhoaHoc,
                SoBuoiDaHoc: soBuoiDaHoc,
                SoBuoiChuan: soBuoiChuan,
                PhanTramTienDo: Math.min(100, Math.round((soBuoiDaHoc / soBuoiChuan) * 100)),
                NgayDangKy: p.NgayDangKy,
                NgayTotNghiep: p.NgayTotNghiep,
                soKyNangDat,
                tongKyNang: kyNang.length,
                kyNang,
                huyHieu: computePassportBadges({
                    trangThaiKhoaHoc: p.TrangThaiKhoaHoc,
                    soBuoiDaHoc,
                    soBuoiChuan,
                    soDiemDanhThuc: p.SoDiemDanhThuc,
                    kyNang
                }),
                nhatKyKyNang: notesByPdk.get(p.MaPhieuDK) || [],
                chungNhan: cnByPdk.get(p.MaPhieuDK) || null
            };
        });

        res.json({
            dsHocVien,
            maHVDangChon: reqMaHV || null,
            danhSachKyNangChuan: kyNangChuan,
            hoChieu
        });
    } catch (err) {
        console.error('Lỗi GET /api/hocvien/ho-chieu:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1o-giaovien. HLV / Quản lý xem chi tiết Hộ chiếu kỹ năng của 1 phiếu (chống IDOR theo MaGV)
app.get('/api/giaovien/ho-chieu/:maPhieuDK', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasHoChieuTables(pool))) {
            return res.status(500).json({ error: 'Chưa chạy PHẦN 7 trong update_db.sql để tạo bảng Hộ chiếu Kình Ngư.' });
        }

        const maPhieuDK = String(req.params.maPhieuDK || '').trim();
        const pdkRes = await pool.request()
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .query(`
                SELECT
                    p.MaPhieuDK, p.MaHV, hv.HoTen,
                    p.MaKhoaHoc, kh.TenKhoaHoc, kh.LoaiLop, ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
                    ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
                    p.TrangThaiDuyet, ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') AS TrangThaiKhoaHoc,
                    p.MaLop, l.MaGV, gv.HoTen AS TenHLV,
                    (SELECT COUNT(*) FROM dbo.DIEM_DANH dd WHERE dd.MaPhieuDK = p.MaPhieuDK) AS SoDiemDanhThuc
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.HOC_VIEN hv      ON p.MaHV = hv.MaHV
                JOIN dbo.KHOA_HOC kh      ON p.MaKhoaHoc = kh.MaKhoaHoc
                LEFT JOIN dbo.LOP_HOC l   ON p.MaLop = l.MaLop
                LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
                WHERE p.MaPhieuDK = @maPhieuDK
            `);

        if (!pdkRes.recordset.length) {
            return res.status(404).json({ error: `Không tìm thấy phiếu đăng ký "${maPhieuDK}".` });
        }
        const pdk = pdkRes.recordset[0];

        if (req.user.roleLane === 'hlv') {
            const sessionMaGV = await resolveSessionMaGV(pool, req.user);
            if (!sessionMaGV || String(pdk.MaGV || '').trim() !== sessionMaGV) {
                return res.status(403).json({ error: 'Bạn chỉ được xem Hộ chiếu kỹ năng của học viên thuộc lớp mình phụ trách.' });
            }
        }

        const [knRes, cnRes, noteRes] = await Promise.all([
            pool.request()
                .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
                .query(`
                    SELECT
                        k.MaKyNang, k.TenKyNang, k.MoTa, k.ThuTu, k.IconKey,
                        ISNULL(h.TrangThai, N'ChuaDat') AS TrangThai,
                        CONVERT(VARCHAR(10), h.NgayDat, 23) AS NgayDat,
                        ISNULL(h.GhiChu, N'') AS GhiChu,
                        h.NguoiXacNhan,
                        COALESCE(gv.HoTen, ql.HoTen, tk.TenDangNhap) AS TenNguoiXacNhan
                    FROM dbo.KY_NANG_BOI k
                    LEFT JOIN dbo.HO_CHIEU_KY_NANG h
                      ON h.MaKyNang = k.MaKyNang AND h.MaPhieuDK = @maPhieuDK
                    LEFT JOIN dbo.TAI_KHOAN tk ON h.NguoiXacNhan = tk.MaTK
                    LEFT JOIN dbo.GIAO_VIEN gv ON h.NguoiXacNhan = gv.MaTK
                    LEFT JOIN dbo.QUAN_LY ql   ON h.NguoiXacNhan = ql.MaTK
                    WHERE k.TrangThai = N'HoatDong'
                    ORDER BY k.ThuTu, k.MaKyNang
                `),
            pool.request()
                .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
                .query(`
                    SELECT MaChungNhan, MaXacThuc, CONVERT(VARCHAR(10), NgayCap, 23) AS NgayCap, XepLoai, TrangThai
                    FROM dbo.CHUNG_NHAN_TOT_NGHIEP
                    WHERE MaPhieuDK = @maPhieuDK
                `),
            pool.request()
                .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
                .query(`
                    SELECT TOP 10
                        dd.MaDiemDanh, CONVERT(VARCHAR(10), dd.NgayDiemDanh, 23) AS NgayDiemDanh,
                        dd.LoaiBuoi, dd.GhiChuKyNang
                    FROM dbo.DIEM_DANH dd
                    WHERE dd.MaPhieuDK = @maPhieuDK
                      AND dd.GhiChuKyNang IS NOT NULL
                      AND LTRIM(RTRIM(dd.GhiChuKyNang)) <> N''
                    ORDER BY dd.NgayDiemDanh DESC, dd.MaDiemDanh DESC
                `)
        ]);

        const kyNang = knRes.recordset || [];
        const cn = cnRes.recordset[0] || null;

        res.json({
            phieu: pdk,
            soKyNangDat: kyNang.filter(k => k.TrangThai === 'DaDat').length,
            tongKyNang: kyNang.length,
            kyNang,
            huyHieu: computePassportBadges({
                trangThaiKhoaHoc: pdk.TrangThaiKhoaHoc,
                soBuoiDaHoc: pdk.SoBuoiDaHoc,
                soBuoiChuan: pdk.SoBuoiChuan,
                soDiemDanhThuc: pdk.SoDiemDanhThuc,
                kyNang
            }),
            nhatKyKyNang: noteRes.recordset || [],
            chungNhan: cn ? { ...cn, duongDanXacThuc: `/xac-thuc-chung-nhan.html?code=${encodeURIComponent(cn.MaXacThuc)}` } : null
        });
    } catch (err) {
        console.error('Lỗi GET /api/giaovien/ho-chieu/:maPhieuDK:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1p-giaovien. HLV / Quản lý cập nhật 1 hoặc nhiều mốc kỹ năng (chống IDOR theo MaGV)
app.put('/api/giaovien/ho-chieu/:maPhieuDK', async (req, res) => {
    const maPhieuDK = String(req.params.maPhieuDK || '').trim();
    const rawItems = Array.isArray(req.body?.kyNang)
        ? req.body.kyNang
        : (req.body?.maKyNang ? [req.body] : []);

    if (!rawItems.length) {
        return res.status(400).json({ error: 'Vui lòng gửi danh sách kỹ năng cần cập nhật (kyNang hoặc maKyNang).' });
    }

    const pool = await poolPromise;
    if (!(await hasHoChieuTables(pool))) {
        return res.status(500).json({ error: 'Chưa chạy PHẦN 7 trong update_db.sql để tạo bảng Hộ chiếu Kình Ngư.' });
    }

    const tx = new sql.Transaction(pool);
    let started = false;
    try {
        await tx.begin();
        started = true;

        const pdkRes = await new sql.Request(tx)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .query(`
                SELECT p.MaPhieuDK, p.MaHV, p.TrangThaiDuyet, p.MaLop, l.MaGV
                FROM dbo.PHIEU_DANG_KY p
                LEFT JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
                WHERE p.MaPhieuDK = @maPhieuDK
            `);

        if (!pdkRes.recordset.length) {
            await tx.rollback();
            started = false;
            return res.status(404).json({ error: `Không tìm thấy phiếu đăng ký "${maPhieuDK}".` });
        }
        const pdk = pdkRes.recordset[0];

        if (req.user.roleLane === 'hlv') {
            const sessionMaGV = await resolveSessionMaGV(tx, req.user);
            if (!sessionMaGV || String(pdk.MaGV || '').trim() !== sessionMaGV) {
                await tx.rollback();
                started = false;
                return res.status(403).json({ error: 'Bạn chỉ được cập nhật kỹ năng cho học viên thuộc lớp mình phụ trách.' });
            }
        }

        const masterRes = await new sql.Request(tx).query(`SELECT MaKyNang FROM dbo.KY_NANG_BOI WHERE TrangThai = N'HoatDong'`);
        const validSet = new Set((masterRes.recordset || []).map(r => r.MaKyNang));

        for (const item of rawItems) {
            const maKyNang = String(item.maKyNang || item.MaKyNang || '').trim();
            const trangThai = String(item.trangThai || item.TrangThai || '').trim();
            const ghiChu = item.ghiChu !== undefined
                ? (String(item.ghiChu || '').trim().slice(0, 300) || null)
                : (item.GhiChu !== undefined ? (String(item.GhiChu || '').trim().slice(0, 300) || null) : null);

            if (!validSet.has(maKyNang)) {
                throw new Error(`Mã kỹ năng "${maKyNang}" không tồn tại.`);
            }
            if (!['ChuaDat', 'DangLuyen', 'DaDat'].includes(trangThai)) {
                throw new Error(`Trạng thái kỹ năng "${trangThai}" không hợp lệ (ChuaDat, DangLuyen, DaDat).`);
            }

            const existRes = await new sql.Request(tx)
                .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
                .input('maKyNang', sql.VarChar(20), maKyNang)
                .query(`
                    SELECT MaHoChieuKN, TrangThai, NgayDat
                    FROM dbo.HO_CHIEU_KY_NANG WITH (UPDLOCK, ROWLOCK)
                    WHERE MaPhieuDK = @maPhieuDK AND MaKyNang = @maKyNang
                `);

            if (existRes.recordset.length) {
                const cur = existRes.recordset[0];
                const keepDate = trangThai === 'DaDat' && cur.NgayDat;
                await new sql.Request(tx)
                    .input('id', sql.Int, cur.MaHoChieuKN)
                    .input('trangThai', sql.NVarChar(20), trangThai)
                    .input('nguoiXN', sql.VarChar(20), req.user.maTK)
                    .input('ghiChu', sql.NVarChar(300), ghiChu)
                    .query(`
                        UPDATE dbo.HO_CHIEU_KY_NANG
                        SET TrangThai    = @trangThai,
                            NgayDat      = ${trangThai === 'DaDat' ? (keepDate ? 'NgayDat' : 'GETDATE()') : 'NULL'},
                            NguoiXacNhan = @nguoiXN,
                            GhiChu       = @ghiChu
                        WHERE MaHoChieuKN = @id
                    `);
            } else {
                await new sql.Request(tx)
                    .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
                    .input('maHV', sql.VarChar(20), pdk.MaHV)
                    .input('maKyNang', sql.VarChar(20), maKyNang)
                    .input('trangThai', sql.NVarChar(20), trangThai)
                    .input('nguoiXN', sql.VarChar(20), req.user.maTK)
                    .input('ghiChu', sql.NVarChar(300), ghiChu)
                    .query(`
                        INSERT INTO dbo.HO_CHIEU_KY_NANG
                            (MaPhieuDK, MaHV, MaKyNang, TrangThai, NgayDat, NguoiXacNhan, GhiChu)
                        VALUES
                            (@maPhieuDK, @maHV, @maKyNang, @trangThai, ${trangThai === 'DaDat' ? 'GETDATE()' : 'NULL'}, @nguoiXN, @ghiChu)
                    `);
            }
        }

        await tx.commit();
        started = false;

        res.json({
            message: `Đã cập nhật ${rawItems.length} mốc kỹ năng cho phiếu ${maPhieuDK} thành công!`,
            maPhieuDK,
            soMocCapNhat: rawItems.length
        });
    } catch (err) {
        if (started) {
            try { await tx.rollback(); } catch {}
        }
        console.error('Lỗi PUT /api/giaovien/ho-chieu/:maPhieuDK:', err);
        res.status(400).json({ error: err.message });
    }
});

// 1p2-giaovien. Bảng theo dõi tiến độ lớp học tổng hợp (5 mốc kỹ năng + buổi học, chống IDOR theo MaGV)
app.get('/api/giaovien/lop/:maLop/tien-do', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasHoChieuTables(pool))) {
            return res.status(500).json({ error: 'Chưa chạy PHẦN 7 trong update_db.sql để tạo bảng Hộ chiếu Kình Ngư.' });
        }

        const maLop = String(req.params.maLop || '').trim();
        if (!maLop) {
            return res.status(400).json({ error: 'Thiếu mã lớp cần xem tiến độ.' });
        }

        const sessionMaGV = await resolveSessionMaGV(pool, req.user);
        if (!sessionMaGV) {
            return res.status(403).json({ error: 'Không xác định được mã Huấn luyện viên từ phiên đăng nhập.' });
        }

        const lopRes = await pool.request()
            .input('maLop', sql.VarChar(20), maLop)
            .query(`
                SELECT
                    l.MaLop,
                    l.MaGV,
                    l.MaKhoaHoc,
                    kh.TenKhoaHoc,
                    kh.LoaiLop,
                    l.NhomNgayHoc AS LichHoc,
                    ISNULL(l.SiSoHienTai, 0) AS SiSoHienTai,
                    ISNULL(kh.SiSoToiDa, 0) AS SiSoToiDa,
                    ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
                    l.TrangThaiLop,
                    STRING_AGG(
                        c.MaCa + N' (' + CONVERT(VARCHAR(5), c.GioBatDau, 108) + N'-' + CONVERT(VARCHAR(5), c.GioKetThuc, 108) + N')',
                        N', '
                    ) WITHIN GROUP (ORDER BY c.GioBatDau) AS CaHoc
                FROM dbo.LOP_HOC l
                JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
                LEFT JOIN dbo.LOP_CA_HOC lch ON l.MaLop = lch.MaLop
                LEFT JOIN dbo.CA_HOC c ON lch.MaCa = c.MaCa
                WHERE l.MaLop = @maLop
                GROUP BY
                    l.MaLop, l.MaGV, l.MaKhoaHoc, kh.TenKhoaHoc, kh.LoaiLop,
                    l.NhomNgayHoc, l.SiSoHienTai, kh.SiSoToiDa, kh.SoBuoiChuan, l.TrangThaiLop
            `);

        if (!lopRes.recordset.length) {
            return res.status(404).json({ error: `Không tìm thấy lớp học "${maLop}".` });
        }

        const lopRow = lopRes.recordset[0];
        if (String(lopRow.MaGV || '').trim() !== sessionMaGV) {
            return res.status(403).json({ error: 'Bạn chỉ được xem bảng tiến độ của các lớp do chính mình phụ trách.' });
        }

        const [knMasterRes, hvRes, hcRes] = await Promise.all([
            pool.request().query(`
                SELECT MaKyNang, TenKyNang, MoTa, ThuTu, IconKey
                FROM dbo.KY_NANG_BOI
                WHERE TrangThai = N'HoatDong'
                ORDER BY ThuTu, MaKyNang
            `),
            pool.request()
                .input('maLop', sql.VarChar(20), maLop)
                .query(`
                    SELECT
                        p.MaPhieuDK,
                        p.MaHV,
                        hv.HoTen,
                        ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
                        ISNULL(kh.SoBuoiChuan, 15) AS TongSoBuoi,
                        ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') AS TrangThaiPhieu,
                        cn.MaChungNhan,
                        cn.MaXacThuc,
                        cn.TrangThai AS TrangThaiChungNhan
                    FROM dbo.PHIEU_DANG_KY p
                    JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
                    JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
                    LEFT JOIN dbo.CHUNG_NHAN_TOT_NGHIEP cn
                      ON cn.MaPhieuDK = p.MaPhieuDK AND cn.TrangThai = N'HieuLuc'
                    WHERE p.MaLop = @maLop
                      AND p.TrangThaiDuyet = N'DaDuyet'
                    ORDER BY
                        CASE WHEN ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') = N'DaTotNghiep' THEN 1 ELSE 0 END,
                        hv.HoTen ASC,
                        p.MaPhieuDK ASC
                `),
            pool.request()
                .input('maLop', sql.VarChar(20), maLop)
                .query(`
                    SELECT
                        h.MaPhieuDK,
                        h.MaKyNang,
                        h.TrangThai,
                        ISNULL(h.GhiChu, N'') AS GhiChu,
                        CONVERT(VARCHAR(10), h.NgayDat, 23) AS NgayCapNhat
                    FROM dbo.HO_CHIEU_KY_NANG h
                    JOIN dbo.PHIEU_DANG_KY p ON h.MaPhieuDK = p.MaPhieuDK
                    WHERE p.MaLop = @maLop
                      AND p.TrangThaiDuyet = N'DaDuyet'
                `)
        ]);

        const kyNangChuan = knMasterRes.recordset || [];
        const tongKyNang = kyNangChuan.length || 5;

        const hcMap = new Map();
        for (const r of (hcRes.recordset || [])) {
            hcMap.set(`${r.MaPhieuDK}::${r.MaKyNang}`, r);
        }

        const hvTransferCountMap = new Map();
        try {
            const trRes = await pool.request()
                .input('maLop', sql.VarChar(20), maLop)
                .query(`
                    SELECT ls.MaHV, COUNT(*) AS Cnt
                    FROM dbo.LICH_SU_CHUYEN_LOP ls
                    WHERE ls.MaHV IN (SELECT MaHV FROM dbo.PHIEU_DANG_KY WHERE MaLop = @maLop)
                    GROUP BY ls.MaHV
                `);
            for (const r of trRes.recordset || []) hvTransferCountMap.set(r.MaHV, Number(r.Cnt || 0));
        } catch (_) {}

        const hocVien = (hvRes.recordset || []).map(hv => {
            const kyNang = kyNangChuan.map(k => {
                const found = hcMap.get(`${hv.MaPhieuDK}::${k.MaKyNang}`);
                const st = found?.TrangThai || 'ChuaDat';
                return {
                    MaKyNang: k.MaKyNang,
                    TenKyNang: k.TenKyNang,
                    ThuTu: k.ThuTu,
                    TrangThai: st,
                    GhiChu: found?.GhiChu || '',
                    NgayCapNhat: found?.NgayCapNhat || null
                };
            });

            const soKyNangDat = kyNang.filter(k => k.TrangThai === 'DaDat').length;
            const phanTramKyNang = Math.round((soKyNangDat / tongKyNang) * 100);
            const soBuoiDaHoc = Number(hv.SoBuoiDaHoc || 0);
            const tongSoBuoi = Number(hv.TongSoBuoi || 15);
            const isGrad = hv.TrangThaiPhieu === 'DaTotNghiep';
            const canKemThem = !isGrad && (
                (soBuoiDaHoc >= 8 && soKyNangDat < 3) ||
                (soBuoiDaHoc >= 12 && soKyNangDat < 5)
            );

            return {
                MaPhieuDK: hv.MaPhieuDK,
                MaHV: hv.MaHV,
                HoTen: hv.HoTen,
                SoBuoiDaHoc: soBuoiDaHoc,
                TongSoBuoi: tongSoBuoi,
                TrangThaiPhieu: hv.TrangThaiPhieu,
                DaCapChungNhan: Boolean(hv.MaChungNhan),
                MaChungNhan: hv.MaChungNhan || null,
                MaXacThuc: hv.MaXacThuc || null,
                SoLanChuyenLop: hvTransferCountMap.get(hv.MaHV) || 0,
                kyNang,
                soKyNangDat,
                phanTramKyNang,
                canKemThem
            };
        });

        const siSo = hocVien.length;
        const trungBinhKyNangPct = siSo
            ? Math.round(hocVien.reduce((acc, x) => acc + x.phanTramKyNang, 0) / siSo)
            : 0;
        const soDatFull5 = hocVien.filter(x => x.soKyNangDat >= tongKyNang).length;
        const soCanKemThem = hocVien.filter(x => x.canKemThem).length;

        res.json({
            lop: {
                MaLop: lopRow.MaLop,
                MaKhoaHoc: lopRow.MaKhoaHoc,
                TenKhoaHoc: lopRow.TenKhoaHoc,
                LoaiLop: lopRow.LoaiLop,
                LichHoc: lopRow.LichHoc || '',
                CaHoc: lopRow.CaHoc || 'Linh hoạt',
                SiSo: siSo,
                SiSoHienTai: Number(lopRow.SiSoHienTai || 0),
                SiSoToiDa: Number(lopRow.SiSoToiDa || 0),
                SoBuoiChuan: Number(lopRow.SoBuoiChuan || 15),
                TrangThaiLop: lopRow.TrangThaiLop
            },
            kyNangChuan,
            hocVien,
            thongKeLop: {
                siSo,
                trungBinhKyNangPct,
                soDatFull5,
                soCanKemThem
            }
        });
    } catch (err) {
        console.error('Lỗi GET /api/giaovien/lop/:maLop/tien-do:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1q-quanly. Danh sách Chứng nhận tốt nghiệp đã cấp + phiếu đã tốt nghiệp chưa cấp
app.get('/api/quanly/chung-nhan', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasHoChieuTables(pool))) {
            return res.status(500).json({ error: 'Chưa chạy PHẦN 7 trong update_db.sql để tạo bảng Chứng nhận.' });
        }

        const [daCapRes, chuaCapRes] = await Promise.all([
            pool.request().query(`
                SELECT
                    cn.MaChungNhan, cn.MaPhieuDK, cn.MaHV, hv.HoTen AS TenHocVien, hv.SoDienThoai,
                    cn.MaXacThuc,
                    CONVERT(VARCHAR(19), cn.NgayCap, 120) AS NgayCap,
                    cn.NguoiCap, COALESCE(ql.HoTen, tk.TenDangNhap, cn.NguoiCap) AS TenNguoiCap,
                    cn.XepLoai, cn.TrangThai,
                    kh.TenKhoaHoc, kh.LoaiLop, ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
                    ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
                    gv.HoTen AS TenHLV
                FROM dbo.CHUNG_NHAN_TOT_NGHIEP cn
                JOIN dbo.PHIEU_DANG_KY p   ON cn.MaPhieuDK = p.MaPhieuDK
                JOIN dbo.HOC_VIEN hv       ON cn.MaHV = hv.MaHV
                JOIN dbo.KHOA_HOC kh       ON p.MaKhoaHoc = kh.MaKhoaHoc
                LEFT JOIN dbo.LOP_HOC l    ON p.MaLop = l.MaLop
                LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
                LEFT JOIN dbo.TAI_KHOAN tk ON cn.NguoiCap = tk.MaTK
                LEFT JOIN dbo.QUAN_LY ql   ON cn.NguoiCap = ql.MaTK
                ORDER BY cn.NgayCap DESC, cn.MaChungNhan DESC
            `),
            pool.request().query(`
                SELECT
                    p.MaPhieuDK, p.MaHV, hv.HoTen AS TenHocVien, hv.SoDienThoai,
                    kh.TenKhoaHoc, kh.LoaiLop, ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
                    ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
                    CONVERT(VARCHAR(10), p.NgayTotNghiep, 23) AS NgayTotNghiep,
                    gv.HoTen AS TenHLV
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.HOC_VIEN hv       ON p.MaHV = hv.MaHV
                JOIN dbo.KHOA_HOC kh       ON p.MaKhoaHoc = kh.MaKhoaHoc
                LEFT JOIN dbo.LOP_HOC l    ON p.MaLop = l.MaLop
                LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
                WHERE p.TrangThaiKhoaHoc = N'DaTotNghiep'
                  AND NOT EXISTS (
                      SELECT 1 FROM dbo.CHUNG_NHAN_TOT_NGHIEP cn WHERE cn.MaPhieuDK = p.MaPhieuDK
                  )
                ORDER BY p.NgayTotNghiep DESC, p.MaPhieuDK DESC
            `)
        ]);

        const daCap = (daCapRes.recordset || []).map(c => ({
            ...c,
            duongDanXacThuc: `/xac-thuc-chung-nhan.html?code=${encodeURIComponent(c.MaXacThuc)}`
        }));
        const chuaCap = chuaCapRes.recordset || [];

        res.json({
            kpi: {
                tongDaCap: daCap.length,
                hieuLuc: daCap.filter(x => x.TrangThai === 'HieuLuc').length,
                thuHoi: daCap.filter(x => x.TrangThai === 'ThuHoi').length,
                chuaCap: chuaCap.length
            },
            daCap,
            chuaCap
        });
    } catch (err) {
        console.error('Lỗi GET /api/quanly/chung-nhan:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1r-quanly. Cấp chứng nhận thủ công (chỉ cho phiếu DaTotNghiep, idempotent)
app.post('/api/quanly/chung-nhan/cap/:maPhieuDK', async (req, res) => {
    try {
        const pool = await poolPromise;
        const maPhieuDK = String(req.params.maPhieuDK || '').trim();
        const result = await issueCertificateIfGraduated(pool, maPhieuDK, req.user?.maTK || 'TK_QL01');
        if (result.skipped) {
            return res.status(500).json({ error: result.reason });
        }
        res.status(result.alreadyIssued ? 200 : 201).json({
            message: result.alreadyIssued
                ? `Phiếu ${maPhieuDK} đã được cấp chứng nhận ${result.chungNhan.MaChungNhan} trước đó.`
                : `Đã cấp chứng nhận tốt nghiệp ${result.chungNhan.MaChungNhan} cho phiếu ${maPhieuDK} thành công!`,
            alreadyIssued: result.alreadyIssued,
            chungNhan: result.chungNhan
        });
    } catch (err) {
        console.error('Lỗi POST /api/quanly/chung-nhan/cap/:maPhieuDK:', err);
        res.status(err.statusCode || 400).json({ error: err.message });
    }
});

// 1s-quanly. Thu hồi hoặc khôi phục hiệu lực Chứng nhận tốt nghiệp
app.patch('/api/quanly/chung-nhan/:maChungNhan/trang-thai', async (req, res) => {
    try {
        const pool = await poolPromise;
        if (!(await hasHoChieuTables(pool))) {
            return res.status(500).json({ error: 'Chưa chạy PHẦN 7 trong update_db.sql để tạo bảng Chứng nhận.' });
        }

        const maChungNhan = String(req.params.maChungNhan || '').trim();
        const trangThai = String(req.body?.trangThai || '').trim();
        if (!['HieuLuc', 'ThuHoi'].includes(trangThai)) {
            return res.status(400).json({ error: 'Trạng thái chứng nhận chỉ chấp nhận HieuLuc hoặc ThuHoi.' });
        }

        const upd = await pool.request()
            .input('maCN', sql.VarChar(30), maChungNhan)
            .input('trangThai', sql.NVarChar(20), trangThai)
            .query(`UPDATE dbo.CHUNG_NHAN_TOT_NGHIEP SET TrangThai = @trangThai WHERE MaChungNhan = @maCN`);

        if (!upd.rowsAffected || upd.rowsAffected[0] === 0) {
            return res.status(404).json({ error: `Không tìm thấy chứng nhận "${maChungNhan}".` });
        }

        res.json({
            message: trangThai === 'HieuLuc'
                ? `Đã khôi phục hiệu lực chứng nhận ${maChungNhan}.`
                : `Đã thu hồi chứng nhận ${maChungNhan}.`,
            maChungNhan,
            trangThai
        });
    } catch (err) {
        console.error('Lỗi PATCH /api/quanly/chung-nhan/:maChungNhan/trang-thai:', err);
        res.status(500).json({ error: err.message });
    }
});
// Hàm chuẩn hóa giá trị CapDo khớp ràng buộc CHECK (CoBan / NangCao)
function normalizeCapDo(val) {
    if (!val) return 'CoBan';
    const v = String(val).trim();
    if (v === 'NangCao' || v === 'Nâng cao') return 'NangCao';
    return 'CoBan';
}

// 1b. API Thêm mới Khóa học vào SQL Server
app.post('/api/khoahoc', async (req, res) => {
    try {
        const {
            MaKhoaHoc, TenKhoaHoc, CapDo, LoaiLop,
            HocPhiNiemyet, SoBuoiChuan = 15, SiSoToiDa, MoTaNoiDung = null
        } = req.body;

        if (!MaKhoaHoc || !TenKhoaHoc || !LoaiLop) {
            return res.status(400).json({ error: 'Vui lòng nhập đầy đủ mã khóa, tên khóa và nhóm lớp.' });
        }
        if (Number(HocPhiNiemyet) < 0 || Number(SiSoToiDa) <= 0 || Number(SoBuoiChuan) <= 0) {
            return res.status(400).json({ error: 'Học phí, sĩ số tối đa và số buổi chuẩn không hợp lệ.' });
        }

        const pool = await poolPromise;
        const existed = await pool.request()
            .input('MaKhoaHoc', sql.VarChar(20), MaKhoaHoc.trim())
            .query(`SELECT 1 FROM dbo.KHOA_HOC WHERE MaKhoaHoc = @MaKhoaHoc`);

        if (existed.recordset.length > 0) {
            return res.status(400).json({ error: `Mã khóa học "${MaKhoaHoc}" đã tồn tại.` });
        }

        await pool.request()
            .input('MaKhoaHoc', sql.VarChar(20), MaKhoaHoc.trim())
            .input('TenKhoaHoc', sql.NVarChar(100), TenKhoaHoc.trim())
            .input('CapDo', sql.NVarChar(20), normalizeCapDo(CapDo))
            .input('LoaiLop', sql.NVarChar(50), LoaiLop.trim())
            .input('HocPhiNiemyet', sql.Decimal(18, 0), Number(HocPhiNiemyet))
            .input('SoBuoiChuan', sql.Int, Number(SoBuoiChuan))
            .input('SiSoToiDa', sql.Int, Number(SiSoToiDa))
            .input('MoTaNoiDung', sql.NVarChar(255), MoTaNoiDung ? MoTaNoiDung.trim() : null)
            .query(`
                INSERT INTO dbo.KHOA_HOC (
                    MaKhoaHoc, TenKhoaHoc, CapDo, LoaiLop,
                    HocPhiNiemyet, SoBuoiChuan, SiSoToiDa, MoTaNoiDung
                )
                VALUES (
                    @MaKhoaHoc, @TenKhoaHoc, @CapDo, @LoaiLop,
                    @HocPhiNiemyet, @SoBuoiChuan, @SiSoToiDa, @MoTaNoiDung
                )
            `);

        res.json({ message: 'Thêm khóa học thành công!' });
    } catch (err) {
        console.error('Lỗi thêm khóa học:', err);
        res.status(500).json({ error: err.message });
    }
});

// 1c. API Cập nhật Khóa học theo MaKhoaHoc
app.put('/api/khoahoc/:maKhoaHoc', async (req, res) => {
    try {
        const { maKhoaHoc } = req.params;
        const {
            TenKhoaHoc, CapDo, LoaiLop,
            HocPhiNiemyet, SoBuoiChuan, SiSoToiDa, MoTaNoiDung = null
        } = req.body;

        if (!TenKhoaHoc || !LoaiLop) {
            return res.status(400).json({ error: 'Tên khóa học và nhóm lớp không được để trống.' });
        }
        if (Number(HocPhiNiemyet) < 0 || Number(SiSoToiDa) <= 0 || Number(SoBuoiChuan) <= 0) {
            return res.status(400).json({ error: 'Học phí phải >= 0; sĩ số tối đa và số buổi chuẩn phải > 0.' });
        }

        const pool = await poolPromise;
        const result = await pool.request()
            .input('MaKhoaHoc', sql.VarChar(20), maKhoaHoc)
            .input('TenKhoaHoc', sql.NVarChar(100), TenKhoaHoc.trim())
            .input('CapDo', sql.NVarChar(20), normalizeCapDo(CapDo))
            .input('LoaiLop', sql.NVarChar(50), LoaiLop.trim())
            .input('HocPhiNiemyet', sql.Decimal(18, 0), Number(HocPhiNiemyet))
            .input('SoBuoiChuan', sql.Int, Number(SoBuoiChuan))
            .input('SiSoToiDa', sql.Int, Number(SiSoToiDa))
            .input('MoTaNoiDung', sql.NVarChar(255), MoTaNoiDung ? MoTaNoiDung.trim() : null)
            .query(`
                UPDATE dbo.KHOA_HOC
                SET TenKhoaHoc    = @TenKhoaHoc,
                    CapDo         = @CapDo,
                    LoaiLop       = @LoaiLop,
                    HocPhiNiemyet = @HocPhiNiemyet,
                    SoBuoiChuan   = @SoBuoiChuan,
                    SiSoToiDa     = @SiSoToiDa,
                    MoTaNoiDung   = @MoTaNoiDung
                WHERE MaKhoaHoc = @MaKhoaHoc
            `);

        if (result.rowsAffected[0] === 0) {
            return res.status(404).json({ error: 'Không tìm thấy khóa học cần cập nhật.' });
        }

        res.json({ message: 'Cập nhật khóa học thành công!' });
    } catch (err) {
        console.error('Lỗi cập nhật khóa học:', err);
        res.status(500).json({ error: err.message });
    }
});
// 1d. API Xóa Khóa học theo MaKhoaHoc (có kiểm tra ràng buộc khóa ngoại)
app.delete('/api/khoahoc/:maKhoaHoc', async (req, res) => {
    try {
        const { maKhoaHoc } = req.params;
        const pool = await poolPromise;

        // Kiểm tra xem khóa học đã có lớp học hoặc phiếu đăng ký chưa
        const checkRef = await pool.request()
            .input('MaKhoaHoc', sql.VarChar(20), maKhoaHoc)
            .query(`
                SELECT
                    (SELECT COUNT(*) FROM dbo.LOP_HOC WHERE MaKhoaHoc = @MaKhoaHoc) AS SoLop,
                    (SELECT COUNT(*) FROM dbo.PHIEU_DANG_KY WHERE MaKhoaHoc = @MaKhoaHoc) AS SoPhieu
            `);

        const { SoLop, SoPhieu } = checkRef.recordset[0];
        if (SoLop > 0 || SoPhieu > 0) {
            return res.status(400).json({
                error: `Không thể xóa khóa học "${maKhoaHoc}" vì đang có ${SoLop} lớp học và ${SoPhieu} phiếu đăng ký liên quan.`
            });
        }

        const result = await pool.request()
            .input('MaKhoaHoc', sql.VarChar(20), maKhoaHoc)
            .query(`DELETE FROM dbo.KHOA_HOC WHERE MaKhoaHoc = @MaKhoaHoc`);

        if (result.rowsAffected[0] === 0) {
            return res.status(404).json({ error: 'Không tìm thấy khóa học cần xóa.' });
        }

        res.json({ message: `Đã xóa khóa học "${maKhoaHoc}" thành công!` });
    } catch (err) {
        console.error('Lỗi xóa khóa học:', err);
        res.status(500).json({ error: err.message });
    }
});

// 2. API Thời khóa biểu cố định (nối qua bảng trung gian LOP_CA_HOC)
app.get('/api/thoikhoabieu/codinh', async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT
                MaCa,
                TenCa,
                CONVERT(VARCHAR(5), GioBatDau, 108) AS GioBatDau,
                CONVERT(VARCHAR(5), GioKetThuc, 108) AS GioKetThuc
            FROM dbo.CA_HOC
            ORDER BY GioBatDau ASC;

            SELECT
                l.MaLop,
                l.MaKhoaHoc,
                kh.TenKhoaHoc,
                gv.HoTen AS TenHLV,
                lch.MaCa,
                l.NhomNgayHoc,
                l.SiSoHienTai,
                kh.SiSoToiDa,
                l.TrangThaiLop,
                lch.GhiChu AS GhiChuCa
            FROM dbo.LOP_HOC l
            JOIN dbo.LOP_CA_HOC lch ON l.MaLop = lch.MaLop
            JOIN dbo.KHOA_HOC kh    ON l.MaKhoaHoc = kh.MaKhoaHoc
            JOIN dbo.GIAO_VIEN gv   ON l.MaGV = gv.MaGV
            WHERE l.TrangThaiLop <> N'KetThuc'
            ORDER BY lch.MaCa, l.MaLop;
        `);

        res.json({
            danhSachCa: result.recordsets[0],
            danhSachLop: result.recordsets[1]
        });
    } catch (err) {
        console.error('Lỗi lấy thời khóa biểu cố định:', err);
        res.status(500).json({ error: err.message });
    }
});

// 3. API Thời khóa biểu vận hành theo ngày (T2 - CN & Học bù)
app.get('/api/thoikhoabieu/theongay', async (req, res) => {
    try {
        const ngay = req.query.ngay || new Date().toLocaleDateString('en-CA');
        const dateObj = new Date(`${ngay}T00:00:00`);
        if (Number.isNaN(dateObj.getTime())) {
            return res.status(400).json({ error: 'Định dạng ngày không hợp lệ (cần YYYY-MM-DD).' });
        }

        const dayOfWeek = dateObj.getDay();
        const nhomNgay = [1, 3, 5].includes(dayOfWeek)
            ? '2-4-6'
            : ([2, 4, 6].includes(dayOfWeek) ? '3-5-7' : 'CN');

        const pool = await poolPromise;
        const result = await pool.request()
            .input('ngay', sql.Date, ngay)
            .input('nhomNgay', sql.VarChar(20), nhomNgay)
            .query(`
                SELECT
                    MaCa,
                    TenCa,
                    CONVERT(VARCHAR(5), GioBatDau, 108) AS GioBatDau,
                    CONVERT(VARCHAR(5), GioKetThuc, 108) AS GioKetThuc
                FROM dbo.CA_HOC
                ORDER BY GioBatDau ASC;

                SELECT
                    l.MaLop,
                    l.MaKhoaHoc,
                    kh.TenKhoaHoc,
                    gv.HoTen AS TenHLV,
                    lch.MaCa,
                    l.NhomNgayHoc,
                    l.SiSoHienTai,
                    kh.SiSoToiDa,
                    l.TrangThaiLop,
                    lch.GhiChu AS GhiChuCa
                FROM dbo.LOP_HOC l
                JOIN dbo.LOP_CA_HOC lch ON l.MaLop = lch.MaLop
                JOIN dbo.KHOA_HOC kh    ON l.MaKhoaHoc = kh.MaKhoaHoc
                JOIN dbo.GIAO_VIEN gv   ON l.MaGV = gv.MaGV
                WHERE l.TrangThaiLop <> N'KetThuc'
                  AND (l.NhomNgayHoc = @nhomNgay OR l.NhomNgayHoc = 'LinhHoat')
                ORDER BY lch.MaCa, l.MaLop;

                SELECT
                    phb.MaPhieuBu,
                    phb.CaHocBu AS MaCa,
                    hv.HoTen AS TenHocVien,
                    p.MaLop AS MaLopGoc,
                    phb.MaLopBu,
                    phb.TrangThaiBu,
                    phb.GhiChu
                FROM dbo.PHIEU_HOC_BU phb
                JOIN dbo.PHIEU_DANG_KY p ON phb.MaPhieuDK = p.MaPhieuDK
                JOIN dbo.HOC_VIEN hv     ON p.MaHV = hv.MaHV
                WHERE phb.NgayHocBu = @ngay
                  AND phb.TrangThaiBu <> N'Huy'
                ORDER BY phb.CaHocBu, phb.MaPhieuBu;
            `);

        res.json({
            ngay,
            nhomNgay,
            danhSachCa: result.recordsets[0],
            danhSachLop: result.recordsets[1],
            danhSachHocBu: result.recordsets[2]
        });
    } catch (err) {
        console.error('Lỗi lấy thời khóa biểu theo ngày:', err);
        res.status(500).json({ error: err.message });
    }
});

// Helper ghi đầy đủ lịch sử chuyển lớp / đổi HLV vào dbo.LICH_SU_CHUYEN_LOP trong cùng Transaction
async function ghiLichSuChuyenLop(tx, {
    maPhieuDK,
    maHV = null,
    maLopCu,
    maLopMoi,
    soBuoiDaHoc = 0,
    loaiThaoTac = 'ChuyenLe',
    lyDo = '',
    maQL = null,
    nguoiThucHien = null
}) {
    const cuRes = maLopCu
        ? await new sql.Request(tx).input('id', sql.VarChar(20), maLopCu).query(`
            SELECT TOP 1 l.MaLop, l.MaGV, l.NhomNgayHoc, kh.TenKhoaHoc, gv.HoTen AS TenGV
            FROM dbo.LOP_HOC l
            LEFT JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
            LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
            WHERE l.MaLop = @id
        `)
        : { recordset: [] };

    const moiRes = await new sql.Request(tx).input('id', sql.VarChar(20), maLopMoi).query(`
        SELECT TOP 1 l.MaLop, l.MaGV, l.NhomNgayHoc, kh.TenKhoaHoc, gv.HoTen AS TenGV
        FROM dbo.LOP_HOC l
        LEFT JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
        LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
        WHERE l.MaLop = @id
    `);

    const pdkInfoRes = (!maHV || soBuoiDaHoc === null || soBuoiDaHoc === undefined)
        ? await new sql.Request(tx).input('p', sql.VarChar(20), maPhieuDK).query(`
            SELECT TOP 1 MaHV, ISNULL(SoBuoiDaHoc, 0) AS SoBuoiDaHoc FROM dbo.PHIEU_DANG_KY WHERE MaPhieuDK = @p
        `)
        : { recordset: [] };

    const cCu = cuRes.recordset[0] || {};
    const cMoi = moiRes.recordset[0] || {};
    const pInf = pdkInfoRes.recordset[0] || {};
    const finalMaHV = maHV || pInf.MaHV || null;
    const finalSoBuoi = Number(soBuoiDaHoc ?? pInf.SoBuoiDaHoc ?? 0);
    const tenLopCu = maLopCu
        ? `${maLopCu}${cCu.TenKhoaHoc ? ' - ' + cCu.TenKhoaHoc : ''}${cCu.NhomNgayHoc ? ' (' + cCu.NhomNgayHoc + ')' : ''}`.slice(0, 150)
        : 'Chưa xếp lớp';
    const tenLopMoi = `${maLopMoi}${cMoi.TenKhoaHoc ? ' - ' + cMoi.TenKhoaHoc : ''}${cMoi.NhomNgayHoc ? ' (' + cMoi.NhomNgayHoc + ')' : ''}`.slice(0, 150);

    const hasExtCols = await new sql.Request(tx).query(`SELECT COL_LENGTH(N'dbo.LICH_SU_CHUYEN_LOP', N'MaGVCu') AS HasCol`);
    const reqLog = new sql.Request(tx)
        .input('maPDK', sql.VarChar(20), maPhieuDK)
        .input('maLopCu', sql.VarChar(20), maLopCu || 'CHUA_XEP')
        .input('maLopMoi', sql.VarChar(20), maLopMoi)
        .input('loai', sql.NVarChar(30), loaiThaoTac || 'ChuyenLe')
        .input('lyDo', sql.NVarChar(300), String(lyDo || '').trim().slice(0, 300) || null)
        .input('maQL', sql.VarChar(20), maQL || null);

    if (hasExtCols.recordset[0]?.HasCol) {
        reqLog
            .input('maHV', sql.VarChar(20), finalMaHV)
            .input('tenLopCu', sql.NVarChar(150), tenLopCu)
            .input('maGVCu', sql.VarChar(20), cCu.MaGV || null)
            .input('tenGVCu', sql.NVarChar(100), cCu.TenGV || null)
            .input('tenLopMoi', sql.NVarChar(150), tenLopMoi)
            .input('maGVMoi', sql.VarChar(20), cMoi.MaGV || null)
            .input('tenGVMoi', sql.NVarChar(100), cMoi.TenGV || null)
            .input('soBuoi', sql.Int, finalSoBuoi)
            .input('nguoiTH', sql.NVarChar(100), String(nguoiThucHien || maQL || 'Quản lý').slice(0, 100));

        await reqLog.query(`
            INSERT INTO dbo.LICH_SU_CHUYEN_LOP (
                MaPhieuDK, MaHV, MaLopCu, TenLopCu, MaGVCu, TenGVCu,
                MaLopMoi, TenLopMoi, MaGVMoi, TenGVMoi,
                SoBuoiDaHocLucChuyen, LoaiThaoTac, LyDo, MaQL, NguoiThucHien
            )
            VALUES (
                @maPDK, @maHV, @maLopCu, @tenLopCu, @maGVCu, @tenGVCu,
                @maLopMoi, @tenLopMoi, @maGVMoi, @tenGVMoi,
                @soBuoi, @loai, @lyDo, @maQL, @nguoiTH
            )
        `);
    } else {
        await reqLog.query(`
            INSERT INTO dbo.LICH_SU_CHUYEN_LOP (MaPhieuDK, MaLopCu, MaLopMoi, LoaiThaoTac, LyDo, MaQL)
            VALUES (@maPDK, @maLopCu, @maLopMoi, @loai, @lyDo, @maQL)
        `);
    }

    return {
        maHV: finalMaHV,
        maLopCu: maLopCu || 'CHUA_XEP',
        tenLopCu,
        maGVCu: cCu.MaGV || null,
        tenGVCu: cCu.TenGV || null,
        maLopMoi,
        tenLopMoi,
        maGVMoi: cMoi.MaGV || null,
        tenGVMoi: cMoi.TenGV || null,
        soBuoiDaHocLucChuyen: finalSoBuoi
    };
}

// 4. API Chuyển lớp cố định (Transaction: kiểm tra cùng khóa, còn chỗ, bảo toàn SoBuoiDaHoc, ghi LICH_SU_CHUYEN_LOP)
app.post('/api/chuyen-lop', async (req, res) => {
    const { maPhieuDK, maLopMoi, lyDo = '' } = req.body;
    if (!maPhieuDK || !maLopMoi) {
        return res.status(400).json({ error: 'Thiếu mã phiếu đăng ký hoặc mã lớp mới.' });
    }

    const pool = await poolPromise;
    const transaction = new sql.Transaction(pool);
    let started = false;

    try {
        await transaction.begin();
        started = true;

        // 1. Lấy thông tin phiếu đăng ký hiện tại
        const cur = await new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .query(`
                SELECT MaHV, MaLop, MaKhoaHoc, SoBuoiDaHoc, TrangThaiDuyet
                FROM dbo.PHIEU_DANG_KY
                WHERE MaPhieuDK = @maPhieuDK
            `);

        if (!cur.recordset.length) {
            throw new Error('Không tìm thấy phiếu đăng ký của học viên.');
        }

        const pdk = cur.recordset[0];
        const maLopCu = pdk.MaLop;

        if (pdk.TrangThaiDuyet !== 'DaDuyet') {
            throw new Error('Chỉ có thể chuyển lớp cho phiếu đăng ký đã được duyệt.');
        }
        if (maLopCu === maLopMoi) {
            throw new Error('Học viên hiện đang học ở lớp này rồi.');
        }

        // 2. Kiểm tra lớp mới: phải tồn tại, cùng khóa học, đang mở và còn chỗ
        const lopMoiRes = await new sql.Request(transaction)
            .input('maLopMoi', sql.VarChar(20), maLopMoi)
            .query(`
                SELECT l.MaLop, l.MaKhoaHoc, l.SiSoHienTai, l.TrangThaiLop, kh.SiSoToiDa
                FROM dbo.LOP_HOC l
                JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
                WHERE l.MaLop = @maLopMoi
            `);

        if (!lopMoiRes.recordset.length) {
            throw new Error(`Không tìm thấy lớp mới "${maLopMoi}".`);
        }

        const lopMoi = lopMoiRes.recordset[0];
        if (lopMoi.MaKhoaHoc !== pdk.MaKhoaHoc) {
            throw new Error('Lớp chuyển đến phải thuộc cùng khóa học với phiếu đăng ký hiện tại.');
        }
        if (lopMoi.TrangThaiLop !== 'DangMo' || lopMoi.SiSoHienTai >= lopMoi.SiSoToiDa) {
            throw new Error(`Lớp "${maLopMoi}" đã đầy hoặc không còn mở để nhận thêm học viên.`);
        }

        // 3. Cập nhật MaLop mới (KHÔNG đụng vào SoBuoiDaHoc -> bảo toàn số buổi đã học)
        await new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .input('maLopCu', sql.VarChar(20), maLopCu)
            .input('maLopMoi', sql.VarChar(20), maLopMoi)
            .input('lyDo', sql.NVarChar(150), lyDo ? lyDo.trim() : '')
            .query(`
                UPDATE dbo.PHIEU_DANG_KY
                SET MaLop = @maLopMoi,
                    GhiChuQuanLy = CASE
                        WHEN @lyDo <> N'' THEN
                            LEFT(
                                CASE
                                    WHEN GhiChuQuanLy IS NULL OR LTRIM(RTRIM(GhiChuQuanLy)) = N''
                                        THEN N'Chuyển lớp (' + ISNULL(@maLopCu, N'Chưa xếp') + N' -> ' + @maLopMoi + N'): ' + @lyDo
                                    ELSE GhiChuQuanLy + N' | Chuyển lớp (' + ISNULL(@maLopCu, N'Chưa xếp') + N' -> ' + @maLopMoi + N'): ' + @lyDo
                                END,
                                255
                            )
                        ELSE GhiChuQuanLy
                    END
                WHERE MaPhieuDK = @maPhieuDK
            `);

        // 4. Giảm sĩ số lớp cũ (nếu có) và mở lại trạng thái DangMo nếu lớp chưa kết thúc
        if (maLopCu) {
            await new sql.Request(transaction)
                .input('maLopCu', sql.VarChar(20), maLopCu)
                .query(`
                    UPDATE dbo.LOP_HOC
                    SET SiSoHienTai = CASE WHEN SiSoHienTai > 0 THEN SiSoHienTai - 1 ELSE 0 END,
                        TrangThaiLop = CASE WHEN TrangThaiLop = N'KetThuc' THEN N'KetThuc' ELSE N'DangMo' END
                    WHERE MaLop = @maLopCu
                `);
        }

        // 5. Tăng sĩ số lớp mới và tự chuyển DaDay nếu chạm ngưỡng SiSoToiDa
        await new sql.Request(transaction)
            .input('maLopMoi', sql.VarChar(20), maLopMoi)
            .query(`
                UPDATE lh
                SET SiSoHienTai = lh.SiSoHienTai + 1,
                    TrangThaiLop = CASE WHEN lh.SiSoHienTai + 1 >= kh.SiSoToiDa THEN N'DaDay' ELSE N'DangMo' END
                FROM dbo.LOP_HOC lh
                JOIN dbo.KHOA_HOC kh ON lh.MaKhoaHoc = kh.MaKhoaHoc
                WHERE lh.MaLop = @maLopMoi
            `);

        // 6. Ghi lịch sử chuyển lớp / đổi HLV vào dbo.LICH_SU_CHUYEN_LOP trong cùng Transaction
        const nguoiTH = req.user ? `${req.user.name || req.user.username} (${req.user.username || req.user.maTK})` : 'Quản lý';
        const logInfo = await ghiLichSuChuyenLop(transaction, {
            maPhieuDK,
            maHV: pdk.MaHV,
            maLopCu,
            maLopMoi,
            soBuoiDaHoc: pdk.SoBuoiDaHoc,
            loaiThaoTac: 'ChuyenLe',
            lyDo: lyDo || 'Điều chuyển lớp theo yêu cầu quản lý',
            maQL: req.user?.maQL || null,
            nguoiThucHien: nguoiTH
        });

        await transaction.commit();
        started = false;

        res.json({
            message: `Chuyển lớp thành công (${maLopCu || 'Chưa xếp'} → ${maLopMoi})! Đã bảo toàn nguyên vẹn ${pdk.SoBuoiDaHoc} buổi đã học.`,
            maLopCu,
            maLopMoi,
            soBuoiDaHoc: pdk.SoBuoiDaHoc,
            lichSuChuyenLop: logInfo
        });
    } catch (err) {
        if (started) {
            try { await transaction.rollback(); } catch {}
        }
        console.error('Lỗi chuyển lớp:', err);
        res.status(400).json({ error: err.message });
    }
});

// 4b. API lấy các lớp đang mở (cùng khóa, còn chỗ) để chọn khi chuyển lớp
app.get('/api/lophoc/kha-dung', async (req, res) => {
    try {
        const { maKhoaHoc, maLopHienTai = '' } = req.query;
        if (!maKhoaHoc) {
            return res.status(400).json({ error: 'Thiếu tham số maKhoaHoc.' });
        }

        const pool = await poolPromise;
        const result = await pool.request()
            .input('maKhoaHoc', sql.VarChar(20), maKhoaHoc)
            .input('maLopHienTai', sql.VarChar(20), maLopHienTai)
            .query(`
                SELECT
                    l.MaLop,
                    l.NhomNgayHoc,
                    l.SiSoHienTai,
                    kh.SiSoToiDa,
                    gv.HoTen AS TenHLV,
                    STRING_AGG(
                        c.MaCa + N' (' + CONVERT(VARCHAR(5), c.GioBatDau, 108) + N'-' + CONVERT(VARCHAR(5), c.GioKetThuc, 108) + N')',
                        N', '
                    ) WITHIN GROUP (ORDER BY c.GioBatDau) AS DanhSachCa
                FROM dbo.LOP_HOC l
                JOIN dbo.KHOA_HOC kh    ON l.MaKhoaHoc = kh.MaKhoaHoc
                JOIN dbo.GIAO_VIEN gv   ON l.MaGV = gv.MaGV
                LEFT JOIN dbo.LOP_CA_HOC lch ON l.MaLop = lch.MaLop
                LEFT JOIN dbo.CA_HOC c       ON lch.MaCa = c.MaCa
                WHERE l.MaKhoaHoc = @maKhoaHoc
                  AND l.MaLop <> @maLopHienTai
                  AND l.TrangThaiLop = N'DangMo'
                  AND l.SiSoHienTai < kh.SiSoToiDa
                GROUP BY l.MaLop, l.NhomNgayHoc, l.SiSoHienTai, kh.SiSoToiDa, gv.HoTen
                ORDER BY l.MaLop
            `);

        res.json(result.recordset);
    } catch (err) {
        console.error('Lỗi lấy lớp khả dụng để chuyển lớp:', err);
        res.status(500).json({ error: err.message });
    }
});

// 5. API lấy danh sách học viên thuộc một lớp cụ thể
app.get('/api/lophoc/:maLop/hocvien', async (req, res) => {
    try {
        const { maLop } = req.params;
        const pool = await poolPromise;
        const result = await pool.request()
            .input('maLop', sql.VarChar(20), maLop)
            .query(`
                SELECT
                    hv.MaHV,
                    hv.HoTen,
                    hv.NamSinh,
                    hv.SoDienThoai,
                    hv.TinhTrangSucKhoe,
                    p.MaPhieuDK,
                    p.MaKhoaHoc,
                    kh.TenKhoaHoc,
                    p.MaLop,
                    p.SoBuoiDaHoc,
                    kh.SoBuoiChuan,
                    p.TrangThaiKhoaHoc,
                    p.GhiChuQuanLy
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
                JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
                WHERE p.MaLop = @maLop
                ORDER BY hv.MaHV
            `);
        res.json(result.recordset);
    } catch (err) {
        console.error('Lỗi lấy danh sách học viên theo lớp:', err);
        res.status(500).json({ error: err.message });
    }
});

// 6. API Quản lý Doanh thu & 3 dòng xuất kho (Bán lẻ / Quà tặng / Hao hụt)
app.get('/api/doanhthu', async (req, res) => {
    try {
        const todayStr = new Date().toLocaleDateString('en-CA');
        const kieuLoc = ['ngay', 'thang', 'quy', 'nam', 'khoang'].includes(req.query.kieuLoc)
            ? req.query.kieuLoc
            : 'thang';

        const ngay = req.query.ngay || todayStr;
        const tuNgay = req.query.tuNgay || todayStr;
        const denNgay = req.query.denNgay || todayStr;

        const refDate = new Date(`${(kieuLoc === 'khoang' ? denNgay : ngay)}T00:00:00`);
        const thang = Number(req.query.thang) || (refDate.getMonth() + 1);
        const nam = Number(req.query.nam) || refDate.getFullYear();
        const quy = Math.min(4, Math.max(1, Number(req.query.quy) || Math.ceil(thang / 3)));
        const maKhoaHoc = req.query.maKhoaHoc && req.query.maKhoaHoc !== 'ALL'
            ? req.query.maKhoaHoc
            : null;

        const pool = await poolPromise;
        const result = await pool.request()
            .input('kieuLoc', sql.VarChar(20), kieuLoc)
            .input('ngay', sql.Date, ngay)
            .input('thang', sql.Int, thang)
            .input('quy', sql.Int, quy)
            .input('nam', sql.Int, nam)
            .input('tuNgay', sql.Date, tuNgay)
            .input('denNgay', sql.Date, denNgay)
            .input('maKhoaHoc', sql.VarChar(20), maKhoaHoc)
            .query(`
                -- 1. KPI tổng quan Học phí
                SELECT
                    ISNULL(SUM(CASE WHEN p.TrangThaiDuyet = N'DaDuyet' THEN p.HocPhiThucThu ELSE 0 END), 0) AS DoanhThuHocPhi,
                    ISNULL(SUM(CASE WHEN p.TrangThaiDuyet IN (N'ChoDuyet', N'ChoThanhToan') THEN p.HocPhiThucThu ELSE 0 END), 0) AS DoanhThuChoDuyet,
                    ISNULL(SUM(CASE WHEN p.TrangThaiDuyet = N'DaDuyet' AND kh.HocPhiNiemyet > p.HocPhiThucThu
                                    THEN kh.HocPhiNiemyet - p.HocPhiThucThu ELSE 0 END), 0) AS TongUuDai,
                    ISNULL(SUM(CASE WHEN p.TrangThaiDuyet = N'DaDuyet' THEN 1 ELSE 0 END), 0) AS SoPhieuDaDuyet,
                    ISNULL(SUM(CASE WHEN p.TrangThaiDuyet IN (N'ChoDuyet', N'ChoThanhToan') THEN 1 ELSE 0 END), 0) AS SoPhieuChoDuyet
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
                WHERE (@maKhoaHoc IS NULL OR p.MaKhoaHoc = @maKhoaHoc)
                  AND (
                      (@kieuLoc = 'ngay'   AND CAST(COALESCE(p.NgayDuyet, p.NgayDangKy) AS DATE) = @ngay)
                   OR (@kieuLoc = 'thang'  AND MONTH(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @thang
                                           AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam)
                   OR (@kieuLoc = 'quy'    AND DATEPART(QUARTER, COALESCE(p.NgayDuyet, p.NgayDangKy)) = @quy
                                           AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam)
                   OR (@kieuLoc = 'nam'    AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam)
                   OR (@kieuLoc = 'khoang' AND CAST(COALESCE(p.NgayDuyet, p.NgayDangKy) AS DATE) BETWEEN @tuNgay AND @denNgay)
                  );

                -- 2. Doanh thu Học phí theo ngày
                SELECT
                    CONVERT(VARCHAR(10), CAST(COALESCE(p.NgayDuyet, p.NgayDangKy) AS DATE), 23) AS Ngay,
                    COUNT(*) AS SoPhieu,
                    ISNULL(SUM(p.HocPhiThucThu), 0) AS DoanhThu,
                    ISNULL(SUM(CASE WHEN kh.HocPhiNiemyet > p.HocPhiThucThu
                                    THEN kh.HocPhiNiemyet - p.HocPhiThucThu ELSE 0 END), 0) AS UuDai
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
                WHERE p.TrangThaiDuyet = N'DaDuyet'
                  AND (@maKhoaHoc IS NULL OR p.MaKhoaHoc = @maKhoaHoc)
                  AND (
                      (@kieuLoc = 'khoang' AND CAST(COALESCE(p.NgayDuyet, p.NgayDangKy) AS DATE) BETWEEN @tuNgay AND @denNgay)
                   OR (@kieuLoc = 'quy'    AND DATEPART(QUARTER, COALESCE(p.NgayDuyet, p.NgayDangKy)) = @quy
                                           AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam)
                   OR (@kieuLoc = 'nam'    AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam)
                   OR (@kieuLoc IN ('ngay', 'thang') AND MONTH(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @thang
                                                     AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam)
                  )
                GROUP BY CAST(COALESCE(p.NgayDuyet, p.NgayDangKy) AS DATE)
                ORDER BY Ngay ASC;

                -- 3. Doanh thu Học phí theo 12 tháng trong năm
                SELECT
                    MONTH(COALESCE(p.NgayDuyet, p.NgayDangKy)) AS Thang,
                    COUNT(*) AS SoPhieu,
                    ISNULL(SUM(p.HocPhiThucThu), 0) AS DoanhThu,
                    ISNULL(SUM(CASE WHEN kh.HocPhiNiemyet > p.HocPhiThucThu
                                    THEN kh.HocPhiNiemyet - p.HocPhiThucThu ELSE 0 END), 0) AS UuDai
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
                WHERE p.TrangThaiDuyet = N'DaDuyet'
                  AND (@maKhoaHoc IS NULL OR p.MaKhoaHoc = @maKhoaHoc)
                  AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam
                GROUP BY MONTH(COALESCE(p.NgayDuyet, p.NgayDangKy))
                ORDER BY Thang ASC;

                -- 4. Cơ cấu doanh thu theo Khóa học
                SELECT
                    kh.MaKhoaHoc,
                    kh.TenKhoaHoc,
                    kh.LoaiLop,
                    COUNT(*) AS SoPhieu,
                    ISNULL(SUM(p.HocPhiThucThu), 0) AS DoanhThu
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
                WHERE p.TrangThaiDuyet = N'DaDuyet'
                  AND (@maKhoaHoc IS NULL OR p.MaKhoaHoc = @maKhoaHoc)
                  AND (
                      (@kieuLoc = 'ngay'   AND CAST(COALESCE(p.NgayDuyet, p.NgayDangKy) AS DATE) = @ngay)
                   OR (@kieuLoc = 'thang'  AND MONTH(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @thang
                                           AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam)
                   OR (@kieuLoc = 'quy'    AND DATEPART(QUARTER, COALESCE(p.NgayDuyet, p.NgayDangKy)) = @quy
                                           AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam)
                   OR (@kieuLoc = 'nam'    AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam)
                   OR (@kieuLoc = 'khoang' AND CAST(COALESCE(p.NgayDuyet, p.NgayDangKy) AS DATE) BETWEEN @tuNgay AND @denNgay)
                  )
                GROUP BY kh.MaKhoaHoc, kh.TenKhoaHoc, kh.LoaiLop
                ORDER BY DoanhThu DESC;

                -- 5. Sổ chi tiết phiếu thu học phí
                SELECT
                    p.MaPhieuDK,
                    CONVERT(VARCHAR(10), CAST(COALESCE(p.NgayDuyet, p.NgayDangKy) AS DATE), 23) AS NgayThu,
                    p.NgayDangKy,
                    p.NgayDuyet,
                    hv.MaHV,
                    hv.HoTen AS TenHocVien,
                    kh.MaKhoaHoc,
                    kh.TenKhoaHoc,
                    p.MaLop,
                    ql.HoTen AS TenQuanLy,
                    p.SoLuongNhom,
                    kh.HocPhiNiemyet,
                    CASE WHEN kh.HocPhiNiemyet > p.HocPhiThucThu
                         THEN kh.HocPhiNiemyet - p.HocPhiThucThu ELSE 0 END AS GiamGia,
                    p.HocPhiThucThu,
                    p.TrangThaiDuyet,
                    p.GhiChuQuanLy
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.HOC_VIEN hv     ON p.MaHV = hv.MaHV
                JOIN dbo.KHOA_HOC kh     ON p.MaKhoaHoc = kh.MaKhoaHoc
                LEFT JOIN dbo.QUAN_LY ql ON p.MaQL = ql.MaQL
                WHERE (@maKhoaHoc IS NULL OR p.MaKhoaHoc = @maKhoaHoc)
                  AND (
                      (@kieuLoc = 'ngay'   AND CAST(COALESCE(p.NgayDuyet, p.NgayDangKy) AS DATE) = @ngay)
                   OR (@kieuLoc = 'thang'  AND MONTH(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @thang
                                           AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam)
                   OR (@kieuLoc = 'quy'    AND DATEPART(QUARTER, COALESCE(p.NgayDuyet, p.NgayDangKy)) = @quy
                                           AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam)
                   OR (@kieuLoc = 'nam'    AND YEAR(COALESCE(p.NgayDuyet, p.NgayDangKy)) = @nam)
                   OR (@kieuLoc = 'khoang' AND CAST(COALESCE(p.NgayDuyet, p.NgayDangKy) AS DATE) BETWEEN @tuNgay AND @denNgay)
                  )
                ORDER BY COALESCE(p.NgayDuyet, p.NgayDangKy) DESC, p.MaPhieuDK DESC;

                -- 6. Tổng hợp 3 dòng xuất kho (Bán lẻ / Quà tặng Marketing / Hao hụt kho) trong kỳ lọc
                ;WITH DongXuat AS (
                    SELECT
                        px.MaPX AS MaChungTu,
                        px.NgayXuat,
                        px.LoaiXuat,
                        ct.SoLuong,
                        CASE WHEN px.LoaiXuat = 'BanLe' THEN ct.SoLuong * ct.DonGiaXuat ELSE 0 END AS DoanhThuThu,
                        ct.SoLuong * COALESCE(NULLIF(ct.GiaVon, 0), dc.GiaNhap, 0) AS GiaTriVon
                    FROM dbo.PHIEU_XUAT_KHO px
                    JOIN dbo.CHI_TIET_XUAT_KHO ct ON px.MaPX = ct.MaPX
                    JOIN dbo.DUNG_CU_KHO dc       ON ct.MaDungCu = dc.MaDungCu
                    WHERE ISNULL(px.TrangThai, N'HoanThanh') <> N'Huy'
                      AND (
                        (@kieuLoc = 'ngay'   AND CAST(px.NgayXuat AS DATE) = @ngay)
                     OR (@kieuLoc = 'thang'  AND MONTH(px.NgayXuat) = @thang AND YEAR(px.NgayXuat) = @nam)
                     OR (@kieuLoc = 'quy'    AND DATEPART(QUARTER, px.NgayXuat) = @quy AND YEAR(px.NgayXuat) = @nam)
                     OR (@kieuLoc = 'nam'    AND YEAR(px.NgayXuat) = @nam)
                     OR (@kieuLoc = 'khoang' AND CAST(px.NgayXuat AS DATE) BETWEEN @tuNgay AND @denNgay)
                    )
                    UNION ALL
                    SELECT
                        'PQ' + CAST(pq.MaPhatQua AS VARCHAR(15)) AS MaChungTu,
                        pq.NgayPhat AS NgayXuat,
                        'TangUuDai' AS LoaiXuat,
                        pq.SoLuongPhat AS SoLuong,
                        CAST(0 AS DECIMAL(18, 0)) AS DoanhThuThu,
                        pq.SoLuongPhat * ISNULL(dc.GiaNhap, 0) AS GiaTriVon
                    FROM dbo.PHAT_QUA_TANG pq
                    JOIN dbo.DUNG_CU_KHO dc ON pq.MaDungCu = dc.MaDungCu
                    WHERE pq.TrangThai = N'DaPhat'
                      AND (
                        (@kieuLoc = 'ngay'   AND CAST(pq.NgayPhat AS DATE) = @ngay)
                     OR (@kieuLoc = 'thang'  AND MONTH(pq.NgayPhat) = @thang AND YEAR(pq.NgayPhat) = @nam)
                     OR (@kieuLoc = 'quy'    AND DATEPART(QUARTER, pq.NgayPhat) = @quy AND YEAR(pq.NgayPhat) = @nam)
                     OR (@kieuLoc = 'nam'    AND YEAR(pq.NgayPhat) = @nam)
                     OR (@kieuLoc = 'khoang' AND CAST(pq.NgayPhat AS DATE) BETWEEN @tuNgay AND @denNgay)
                      )
                )
                SELECT
                    ISNULL(SUM(CASE WHEN LoaiXuat = 'BanLe'     THEN DoanhThuThu ELSE 0 END), 0) AS DoanhThuBanLe,
                    ISNULL(SUM(CASE WHEN LoaiXuat = 'BanLe'     THEN GiaTriVon   ELSE 0 END), 0) AS GiaVonBanLe,
                    ISNULL(SUM(CASE WHEN LoaiXuat = 'BanLe'     THEN SoLuong     ELSE 0 END), 0) AS SoMonBanLe,
                    COUNT(DISTINCT CASE WHEN LoaiXuat = 'BanLe' THEN MaChungTu   END)            AS SoPhieuBanLe,

                    ISNULL(SUM(CASE WHEN LoaiXuat = 'TangUuDai' THEN GiaTriVon   ELSE 0 END), 0) AS ChiPhiQuaTang,
                    ISNULL(SUM(CASE WHEN LoaiXuat = 'TangUuDai' THEN SoLuong     ELSE 0 END), 0) AS SoMonQuaTang,
                    COUNT(DISTINCT CASE WHEN LoaiXuat = 'TangUuDai' THEN MaChungTu END)          AS SoPhieuQuaTang,

                    ISNULL(SUM(CASE WHEN LoaiXuat = 'HaoHut'    THEN GiaTriVon   ELSE 0 END), 0) AS TonThatHaoHut,
                    ISNULL(SUM(CASE WHEN LoaiXuat = 'HaoHut'    THEN SoLuong     ELSE 0 END), 0) AS SoMonHaoHut,
                    COUNT(DISTINCT CASE WHEN LoaiXuat = 'HaoHut' THEN MaChungTu  END)            AS SoPhieuHaoHut
                FROM DongXuat;

                -- 7. Doanh thu Bán lẻ theo ngày (để vẽ biểu đồ cột chồng với Học phí)
                SELECT
                    CONVERT(VARCHAR(10), CAST(px.NgayXuat AS DATE), 23) AS Ngay,
                    ISNULL(SUM(ct.SoLuong * ct.DonGiaXuat), 0) AS DoanhThuBanLe
                FROM dbo.PHIEU_XUAT_KHO px
                JOIN dbo.CHI_TIET_XUAT_KHO ct ON px.MaPX = ct.MaPX
                WHERE px.LoaiXuat = 'BanLe'
                  AND ISNULL(px.TrangThai, N'HoanThanh') <> N'Huy'
                  AND (
                      (@kieuLoc = 'khoang' AND CAST(px.NgayXuat AS DATE) BETWEEN @tuNgay AND @denNgay)
                   OR (@kieuLoc = 'quy'    AND DATEPART(QUARTER, px.NgayXuat) = @quy AND YEAR(px.NgayXuat) = @nam)
                   OR (@kieuLoc = 'nam'    AND YEAR(px.NgayXuat) = @nam)
                   OR (@kieuLoc IN ('ngay', 'thang') AND MONTH(px.NgayXuat) = @thang AND YEAR(px.NgayXuat) = @nam)
                  )
                GROUP BY CAST(px.NgayXuat AS DATE)
                ORDER BY Ngay ASC;

                -- 8. Doanh thu Bán lẻ theo 12 tháng trong năm
                SELECT
                    MONTH(px.NgayXuat) AS Thang,
                    ISNULL(SUM(ct.SoLuong * ct.DonGiaXuat), 0) AS DoanhThuBanLe
                FROM dbo.PHIEU_XUAT_KHO px
                JOIN dbo.CHI_TIET_XUAT_KHO ct ON px.MaPX = ct.MaPX
                WHERE px.LoaiXuat = 'BanLe'
                  AND ISNULL(px.TrangThai, N'HoanThanh') <> N'Huy'
                  AND YEAR(px.NgayXuat) = @nam
                GROUP BY MONTH(px.NgayXuat)
                ORDER BY Thang ASC;

                -- 9. Sổ chi tiết 3 dòng xuất kho (Bán lẻ / Quà tặng / Hao hụt)
                SELECT * FROM (
                    SELECT
                        px.MaPX AS MaChungTu,
                        CONVERT(VARCHAR(10), CAST(px.NgayXuat AS DATE), 23) AS NgayXuat,
                        px.NgayXuat AS SortTime,
                        px.LoaiXuat,
                        N'Phiếu xuất kho' AS Nguon,
                        ct.MaDungCu,
                        dc.TenDungCu,
                        dc.DonViTinh,
                        ct.SoLuong,
                        COALESCE(NULLIF(ct.GiaVon, 0), dc.GiaNhap, 0) AS DonGiaVon,
                        ct.SoLuong * COALESCE(NULLIF(ct.GiaVon, 0), dc.GiaNhap, 0) AS GiaTriVon,
                        CASE WHEN px.LoaiXuat = 'BanLe' THEN ct.DonGiaXuat ELSE 0 END AS DonGiaBan,
                        CASE WHEN px.LoaiXuat = 'BanLe' THEN ct.SoLuong * ct.DonGiaXuat ELSE 0 END AS DoanhThuThu,
                        px.MaPDK,
                        px.GhiChu,
                        ISNULL(ql.HoTen, px.MaQL) AS NguoiThucHien
                    FROM dbo.PHIEU_XUAT_KHO px
                    JOIN dbo.CHI_TIET_XUAT_KHO ct ON px.MaPX = ct.MaPX
                    JOIN dbo.DUNG_CU_KHO dc       ON ct.MaDungCu = dc.MaDungCu
                    LEFT JOIN dbo.QUAN_LY ql      ON px.MaQL = ql.MaQL
                    WHERE ISNULL(px.TrangThai, N'HoanThanh') <> N'Huy'
                      AND (
                        (@kieuLoc = 'ngay'   AND CAST(px.NgayXuat AS DATE) = @ngay)
                     OR (@kieuLoc = 'thang'  AND MONTH(px.NgayXuat) = @thang AND YEAR(px.NgayXuat) = @nam)
                     OR (@kieuLoc = 'quy'    AND DATEPART(QUARTER, px.NgayXuat) = @quy AND YEAR(px.NgayXuat) = @nam)
                     OR (@kieuLoc = 'nam'    AND YEAR(px.NgayXuat) = @nam)
                     OR (@kieuLoc = 'khoang' AND CAST(px.NgayXuat AS DATE) BETWEEN @tuNgay AND @denNgay)
                    )
                    UNION ALL
                    SELECT
                        'PQ' + CAST(pq.MaPhatQua AS VARCHAR(15)) AS MaChungTu,
                        CONVERT(VARCHAR(10), CAST(pq.NgayPhat AS DATE), 23) AS NgayXuat,
                        pq.NgayPhat AS SortTime,
                        'TangUuDai' AS LoaiXuat,
                        N'Quà ưu đãi nhóm' AS Nguon,
                        pq.MaDungCu,
                        dc.TenDungCu,
                        dc.DonViTinh,
                        pq.SoLuongPhat AS SoLuong,
                        ISNULL(dc.GiaNhap, 0) AS DonGiaVon,
                        pq.SoLuongPhat * ISNULL(dc.GiaNhap, 0) AS GiaTriVon,
                        CAST(0 AS DECIMAL(18, 0)) AS DonGiaBan,
                        CAST(0 AS DECIMAL(18, 0)) AS DoanhThuThu,
                        pq.MaPhieuDK AS MaPDK,
                        CASE
                            WHEN pq.GhiChu IS NULL OR LTRIM(RTRIM(pq.GhiChu)) = N''
                                THEN N'Tặng HV ' + ISNULL(hv.HoTen, N'') + N' (' + pq.MaPhieuDK + N')'
                            ELSE pq.GhiChu + N' — ' + ISNULL(hv.HoTen, N'')
                        END AS GhiChu,
                        ISNULL(ql.HoTen, pq.MaQL) AS NguoiThucHien
                    FROM dbo.PHAT_QUA_TANG pq
                    JOIN dbo.DUNG_CU_KHO dc       ON pq.MaDungCu = dc.MaDungCu
                    LEFT JOIN dbo.PHIEU_DANG_KY p ON pq.MaPhieuDK = p.MaPhieuDK
                    LEFT JOIN dbo.HOC_VIEN hv     ON p.MaHV = hv.MaHV
                    LEFT JOIN dbo.QUAN_LY ql      ON pq.MaQL = ql.MaQL
                    WHERE pq.TrangThai = N'DaPhat'
                      AND (
                        (@kieuLoc = 'ngay'   AND CAST(pq.NgayPhat AS DATE) = @ngay)
                     OR (@kieuLoc = 'thang'  AND MONTH(pq.NgayPhat) = @thang AND YEAR(pq.NgayPhat) = @nam)
                     OR (@kieuLoc = 'quy'    AND DATEPART(QUARTER, pq.NgayPhat) = @quy AND YEAR(pq.NgayPhat) = @nam)
                     OR (@kieuLoc = 'nam'    AND YEAR(pq.NgayPhat) = @nam)
                     OR (@kieuLoc = 'khoang' AND CAST(pq.NgayPhat AS DATE) BETWEEN @tuNgay AND @denNgay)
                      )
                ) AS AllXuat
                ORDER BY SortTime DESC, MaChungTu DESC;
            `);

        const hpTongQuan = result.recordsets[0][0] || {};
        const khoTongQuan = result.recordsets[5][0] || {
            DoanhThuBanLe: 0, GiaVonBanLe: 0, SoMonBanLe: 0, SoPhieuBanLe: 0,
            ChiPhiQuaTang: 0, SoMonQuaTang: 0, SoPhieuQuaTang: 0,
            TonThatHaoHut: 0, SoMonHaoHut: 0, SoPhieuHaoHut: 0
        };
        khoTongQuan.LaiGopBanLe = Number(khoTongQuan.DoanhThuBanLe || 0) - Number(khoTongQuan.GiaVonBanLe || 0);

        /*KN_REV_BTD_START*/
        // Chuẩn kế toán 3 nhánh thực thu:
        // 1) Học phí khóa học (PHIEU_DANG_KY DaDuyet)
        // 2) Vé bơi tự do & Tủ đồ (THE_BOI_KHACH_HANG + PHIEN_BOI: TienVe, PhiThueTu, PhiQuaGio, PhiDenBu — KHÔNG cộng TienCoc & KHÔNG cộng NapVi)
        // 3) Pro-Shop & F&B (PHIEU_XUAT_KHO BanLe + NHAT_KY_THUE_UV TienThue — KHÔNG cộng TienCoc thuê đồ)
        let doanhThuBanThe = 0, soTheBan = 0, doanhThuVeTuDo = 0, soPhienThu = 0, soGDBoiTuDo = 0;
        let doanhThuThueDo = 0, soLuotThueDo = 0;
        const mapNgayBTD = new Map(), mapThangBTD = new Map();
        const mapNgayThue = new Map(), mapThangThue = new Map();
        if (!maKhoaHoc) {
            try {
                const btdRes = await pool.request()
                    .input('kieuLoc', sql.VarChar(20), kieuLoc).input('ngay', sql.Date, ngay)
                    .input('thang', sql.Int, thang).input('quy', sql.Int, quy).input('nam', sql.Int, nam)
                    .input('tuNgay', sql.Date, tuNgay).input('denNgay', sql.Date, denNgay)
                    .query(`
                        IF OBJECT_ID(N'dbo.THE_BOI_KHACH_HANG','U') IS NOT NULL AND OBJECT_ID(N'dbo.PHIEN_BOI','U') IS NOT NULL
                        BEGIN
                            SELECT
                                ISNULL((SELECT SUM(TienThucThu) FROM dbo.THE_BOI_KHACH_HANG WHERE ISNULL(TrangThai,N'')<>N'DaHuy' AND ((@kieuLoc='ngay' AND CAST(NgayMua AS DATE)=@ngay) OR (@kieuLoc='thang' AND MONTH(NgayMua)=@thang AND YEAR(NgayMua)=@nam) OR (@kieuLoc='quy' AND DATEPART(QUARTER,NgayMua)=@quy AND YEAR(NgayMua)=@nam) OR (@kieuLoc='nam' AND YEAR(NgayMua)=@nam) OR (@kieuLoc='khoang' AND CAST(NgayMua AS DATE) BETWEEN @tuNgay AND @denNgay))),0) AS DoanhThuBanThe,
                                ISNULL((SELECT COUNT(*) FROM dbo.THE_BOI_KHACH_HANG WHERE ISNULL(TrangThai,N'')<>N'DaHuy' AND ((@kieuLoc='ngay' AND CAST(NgayMua AS DATE)=@ngay) OR (@kieuLoc='thang' AND MONTH(NgayMua)=@thang AND YEAR(NgayMua)=@nam) OR (@kieuLoc='quy' AND DATEPART(QUARTER,NgayMua)=@quy AND YEAR(NgayMua)=@nam) OR (@kieuLoc='nam' AND YEAR(NgayMua)=@nam) OR (@kieuLoc='khoang' AND CAST(NgayMua AS DATE) BETWEEN @tuNgay AND @denNgay))),0) AS SoTheBan,
                                ISNULL((SELECT SUM(ISNULL(TienVe,0)+ISNULL(PhiThueTu,0)) FROM dbo.PHIEN_BOI WHERE ((@kieuLoc='ngay' AND CAST(GioVao AS DATE)=@ngay) OR (@kieuLoc='thang' AND MONTH(GioVao)=@thang AND YEAR(GioVao)=@nam) OR (@kieuLoc='quy' AND DATEPART(QUARTER,GioVao)=@quy AND YEAR(GioVao)=@nam) OR (@kieuLoc='nam' AND YEAR(GioVao)=@nam) OR (@kieuLoc='khoang' AND CAST(GioVao AS DATE) BETWEEN @tuNgay AND @denNgay))),0)
                                + ISNULL((SELECT SUM(ISNULL(PhiQuaGio,0)+ISNULL(PhiDenBu,0)) FROM dbo.PHIEN_BOI WHERE ((@kieuLoc='ngay' AND CAST(COALESCE(GioRaThucTe,GioVao) AS DATE)=@ngay) OR (@kieuLoc='thang' AND MONTH(COALESCE(GioRaThucTe,GioVao))=@thang AND YEAR(COALESCE(GioRaThucTe,GioVao))=@nam) OR (@kieuLoc='quy' AND DATEPART(QUARTER,COALESCE(GioRaThucTe,GioVao))=@quy AND YEAR(COALESCE(GioRaThucTe,GioVao))=@nam) OR (@kieuLoc='nam' AND YEAR(COALESCE(GioRaThucTe,GioVao))=@nam) OR (@kieuLoc='khoang' AND CAST(COALESCE(GioRaThucTe,GioVao) AS DATE) BETWEEN @tuNgay AND @denNgay))),0) AS DoanhThuVeTuDo,
                                ISNULL((SELECT COUNT(*) FROM dbo.PHIEN_BOI WHERE (ISNULL(TienVe,0)+ISNULL(PhiThueTu,0)+ISNULL(PhiQuaGio,0)+ISNULL(PhiDenBu,0))>0 AND ((@kieuLoc='ngay' AND CAST(GioVao AS DATE)=@ngay) OR (@kieuLoc='thang' AND MONTH(GioVao)=@thang AND YEAR(GioVao)=@nam) OR (@kieuLoc='quy' AND DATEPART(QUARTER,GioVao)=@quy AND YEAR(GioVao)=@nam) OR (@kieuLoc='nam' AND YEAR(GioVao)=@nam) OR (@kieuLoc='khoang' AND CAST(GioVao AS DATE) BETWEEN @tuNgay AND @denNgay))),0) AS SoPhienThu;
                            SELECT Ngay, SUM(Tien) AS DoanhThuBoiTuDo FROM (
                                SELECT CONVERT(VARCHAR(10),CAST(NgayMua AS DATE),23) AS Ngay, ISNULL(TienThucThu,0) AS Tien FROM dbo.THE_BOI_KHACH_HANG WHERE ISNULL(TrangThai,N'')<>N'DaHuy' AND ((@kieuLoc='khoang' AND CAST(NgayMua AS DATE) BETWEEN @tuNgay AND @denNgay) OR (@kieuLoc='quy' AND DATEPART(QUARTER,NgayMua)=@quy AND YEAR(NgayMua)=@nam) OR (@kieuLoc='nam' AND YEAR(NgayMua)=@nam) OR (@kieuLoc IN ('ngay','thang') AND MONTH(NgayMua)=@thang AND YEAR(NgayMua)=@nam))
                                UNION ALL
                                SELECT CONVERT(VARCHAR(10),CAST(GioVao AS DATE),23) AS Ngay, ISNULL(TienVe,0)+ISNULL(PhiThueTu,0)+ISNULL(PhiQuaGio,0)+ISNULL(PhiDenBu,0) AS Tien FROM dbo.PHIEN_BOI WHERE ((@kieuLoc='khoang' AND CAST(GioVao AS DATE) BETWEEN @tuNgay AND @denNgay) OR (@kieuLoc='quy' AND DATEPART(QUARTER,GioVao)=@quy AND YEAR(GioVao)=@nam) OR (@kieuLoc='nam' AND YEAR(GioVao)=@nam) OR (@kieuLoc IN ('ngay','thang') AND MONTH(GioVao)=@thang AND YEAR(GioVao)=@nam))
                            ) X GROUP BY Ngay;
                            SELECT Thang, SUM(Tien) AS DoanhThuBoiTuDo FROM (
                                SELECT MONTH(NgayMua) AS Thang, ISNULL(TienThucThu,0) AS Tien FROM dbo.THE_BOI_KHACH_HANG WHERE ISNULL(TrangThai,N'')<>N'DaHuy' AND YEAR(NgayMua)=@nam
                                UNION ALL
                                SELECT MONTH(GioVao) AS Thang, ISNULL(TienVe,0)+ISNULL(PhiThueTu,0)+ISNULL(PhiQuaGio,0)+ISNULL(PhiDenBu,0) AS Tien FROM dbo.PHIEN_BOI WHERE YEAR(GioVao)=@nam
                            ) Y GROUP BY Thang;
                        END
                    `);
                if (btdRes.recordsets && btdRes.recordsets.length >= 3) {
                    const r0 = btdRes.recordsets[0][0] || {};
                    doanhThuBanThe = Number(r0.DoanhThuBanThe || 0);
                    soTheBan = Number(r0.SoTheBan || 0);
                    doanhThuVeTuDo = Number(r0.DoanhThuVeTuDo || 0);
                    soPhienThu = Number(r0.SoPhienThu || 0);
                    soGDBoiTuDo = soTheBan + soPhienThu;
                    for (const d of btdRes.recordsets[1] || []) mapNgayBTD.set(d.Ngay, Number(d.DoanhThuBoiTuDo || 0));
                    for (const m of btdRes.recordsets[2] || []) mapThangBTD.set(m.Thang, Number(m.DoanhThuBoiTuDo || 0));
                }
            } catch (_) {}

            // Thuê kính/phao UV trong Pro-Shop (NHAT_KY_THUE_UV.TienThue — KHÔNG cộng TienCoc)
            try {
                const thueRes = await pool.request()
                    .input('kieuLoc', sql.VarChar(20), kieuLoc).input('ngay', sql.Date, ngay)
                    .input('thang', sql.Int, thang).input('quy', sql.Int, quy).input('nam', sql.Int, nam)
                    .input('tuNgay', sql.Date, tuNgay).input('denNgay', sql.Date, denNgay)
                    .query(`
                        IF OBJECT_ID(N'dbo.NHAT_KY_THUE_UV', 'U') IS NOT NULL
                        BEGIN
                            SELECT
                                ISNULL(SUM(ISNULL(TienThue, 0)), 0) AS DoanhThuThueDo,
                                COUNT(*) AS SoLuotThueDo
                            FROM dbo.NHAT_KY_THUE_UV
                            WHERE ISNULL(TrangThai, N'') <> N'DaHuy'
                              AND (
                                  (@kieuLoc='ngay'   AND CAST(ThoiGianThue AS DATE)=@ngay)
                               OR (@kieuLoc='thang'  AND MONTH(ThoiGianThue)=@thang AND YEAR(ThoiGianThue)=@nam)
                               OR (@kieuLoc='quy'    AND DATEPART(QUARTER,ThoiGianThue)=@quy AND YEAR(ThoiGianThue)=@nam)
                               OR (@kieuLoc='nam'    AND YEAR(ThoiGianThue)=@nam)
                               OR (@kieuLoc='khoang' AND CAST(ThoiGianThue AS DATE) BETWEEN @tuNgay AND @denNgay)
                              );

                            SELECT CONVERT(VARCHAR(10), CAST(ThoiGianThue AS DATE), 23) AS Ngay,
                                   ISNULL(SUM(ISNULL(TienThue, 0)), 0) AS DoanhThuThueDo
                            FROM dbo.NHAT_KY_THUE_UV
                            WHERE ISNULL(TrangThai, N'') <> N'DaHuy'
                              AND (
                                  (@kieuLoc='khoang' AND CAST(ThoiGianThue AS DATE) BETWEEN @tuNgay AND @denNgay)
                               OR (@kieuLoc='quy'    AND DATEPART(QUARTER,ThoiGianThue)=@quy AND YEAR(ThoiGianThue)=@nam)
                               OR (@kieuLoc='nam'    AND YEAR(ThoiGianThue)=@nam)
                               OR (@kieuLoc IN ('ngay','thang') AND MONTH(ThoiGianThue)=@thang AND YEAR(ThoiGianThue)=@nam)
                              )
                            GROUP BY CAST(ThoiGianThue AS DATE);

                            SELECT MONTH(ThoiGianThue) AS Thang,
                                   ISNULL(SUM(ISNULL(TienThue, 0)), 0) AS DoanhThuThueDo
                            FROM dbo.NHAT_KY_THUE_UV
                            WHERE ISNULL(TrangThai, N'') <> N'DaHuy'
                              AND YEAR(ThoiGianThue) = @nam
                            GROUP BY MONTH(ThoiGianThue);
                        END
                    `);
                if (thueRes.recordsets && thueRes.recordsets.length >= 3) {
                    const t0 = thueRes.recordsets[0][0] || {};
                    doanhThuThueDo = Number(t0.DoanhThuThueDo || 0);
                    soLuotThueDo = Number(t0.SoLuotThueDo || 0);
                    for (const d of thueRes.recordsets[1] || []) mapNgayThue.set(d.Ngay, Number(d.DoanhThuThueDo || 0));
                    for (const m of thueRes.recordsets[2] || []) mapThangThue.set(m.Thang, Number(m.DoanhThuThueDo || 0));
                }
            } catch (_) {}
        }
        const doanhThuBoiTuDo = doanhThuBanThe + doanhThuVeTuDo;
        /*KN_REV_BTD_END*/
        const doanhThuHocPhi = Number(hpTongQuan.DoanhThuHocPhi || 0);
        const doanhThuBanLe = maKhoaHoc ? 0 : Number(khoTongQuan.DoanhThuBanLe || 0);
        const doanhThuProShop = maKhoaHoc ? 0 : (doanhThuBanLe + doanhThuThueDo);
        const tongDoanhThuToanTrungTam = doanhThuHocPhi + doanhThuBoiTuDo + doanhThuProShop;

        khoTongQuan.DoanhThuThueDo = doanhThuThueDo;
        khoTongQuan.SoLuotThueDo = soLuotThueDo;
        khoTongQuan.DoanhThuProShop = doanhThuProShop;

        const tongQuan = {
            ...hpTongQuan,
            DoanhThuHocPhi: doanhThuHocPhi,
            DoanhThuBanLe: doanhThuBanLe,
            DoanhThuThueDo: doanhThuThueDo,
            SoLuotThueDo: soLuotThueDo,
            DoanhThuProShop: doanhThuProShop,
            DoanhThuBanThe: doanhThuBanThe,
            SoTheBan: soTheBan,
            DoanhThuVeTuDo: doanhThuVeTuDo,
            SoPhienThu: soPhienThu,
            DoanhThuBoiTuDo: doanhThuBoiTuDo,
            SoGDBoiTuDo: soGDBoiTuDo,
            TongDoanhThuToanTrungTam: tongDoanhThuToanTrungTam,
            DoanhThuThucThu: tongDoanhThuToanTrungTam,
            baNhanh: {
                hocPhi: doanhThuHocPhi,
                veBoiTuDoVaTuDo: doanhThuBoiTuDo,
                proShopVaFnB: doanhThuProShop
            },
            chuanKeToan: {
                khongCongCocKhoaTu: true,
                khongCongNapViTraTruoc: true
            }
        };

        // Gộp 3 nhánh (Học phí + Pro-Shop & F&B + Vé bơi tự do & Tủ đồ) theo ngày
        const mapNgay = new Map();
        for (const r of result.recordsets[1] || []) {
            mapNgay.set(r.Ngay, {
                Ngay: r.Ngay,
                SoPhieu: r.SoPhieu,
                DoanhThuHocPhi: Number(r.DoanhThu || 0),
                DoanhThuBanLe: 0,
                DoanhThuThueDo: 0,
                DoanhThuProShop: 0,
                DoanhThuBoiTuDo: 0,
                DoanhThu: Number(r.DoanhThu || 0),
                UuDai: Number(r.UuDai || 0)
            });
        }
        if (!maKhoaHoc) {
            for (const b of result.recordsets[6] || []) {
                const cur = mapNgay.get(b.Ngay) || {
                    Ngay: b.Ngay, SoPhieu: 0, DoanhThuHocPhi: 0, DoanhThuBanLe: 0, DoanhThuThueDo: 0, DoanhThuProShop: 0, DoanhThuBoiTuDo: 0, DoanhThu: 0, UuDai: 0
                };
                cur.DoanhThuBanLe = Number(b.DoanhThuBanLe || 0);
                cur.DoanhThuProShop = cur.DoanhThuBanLe + cur.DoanhThuThueDo;
                cur.DoanhThu = cur.DoanhThuHocPhi + cur.DoanhThuProShop + cur.DoanhThuBoiTuDo;
                mapNgay.set(b.Ngay, cur);
            }
            for (const [ng, val] of mapNgayThue.entries()) {
                const cur = mapNgay.get(ng) || {
                    Ngay: ng, SoPhieu: 0, DoanhThuHocPhi: 0, DoanhThuBanLe: 0, DoanhThuThueDo: 0, DoanhThuProShop: 0, DoanhThuBoiTuDo: 0, DoanhThu: 0, UuDai: 0
                };
                cur.DoanhThuThueDo = val;
                cur.DoanhThuProShop = cur.DoanhThuBanLe + cur.DoanhThuThueDo;
                cur.DoanhThu = cur.DoanhThuHocPhi + cur.DoanhThuProShop + cur.DoanhThuBoiTuDo;
                mapNgay.set(ng, cur);
            }
        }
        /*KN_REV_BTD_DAY_START*/
        if (!maKhoaHoc) {
            for (const [ng, val] of mapNgayBTD.entries()) {
                const c = mapNgay.get(ng) || { Ngay: ng, SoPhieu: 0, DoanhThuHocPhi: 0, DoanhThuBanLe: 0, DoanhThuThueDo: 0, DoanhThuProShop: 0, DoanhThuBoiTuDo: 0, DoanhThu: 0, UuDai: 0 };
                c.DoanhThuBoiTuDo = val;
                c.DoanhThu = c.DoanhThuHocPhi + c.DoanhThuProShop + val;
                mapNgay.set(ng, c);
            }
        }
        /*KN_REV_BTD_DAY_END*/
        const theoNgay = [...mapNgay.values()].sort((a, b) => a.Ngay.localeCompare(b.Ngay));

        // Gộp 3 nhánh theo 12 tháng
        const mapThangHP = new Map((result.recordsets[2] || []).map(r => [r.Thang, r]));
        const mapThangBL = new Map((result.recordsets[7] || []).map(r => [r.Thang, Number(r.DoanhThuBanLe || 0)]));
        const theoThangDayDu = Array.from({ length: 12 }, (_, idx) => {
            const m = idx + 1;
            const row = mapThangHP.get(m);
            const dtHP = row ? Number(row.DoanhThu || 0) : 0;
            const dtBL = maKhoaHoc ? 0 : (mapThangBL.get(m) || 0);
            const dtThue = maKhoaHoc ? 0 : (mapThangThue.get(m) || 0);
            const dtPS = dtBL + dtThue;
            const dtBTD = maKhoaHoc ? 0 : (mapThangBTD.get(m) || 0);
            return {
                Thang: m,
                Nhan: `Tháng ${m}`,
                Nam: nam,
                SoPhieu: row ? row.SoPhieu : 0,
                DoanhThuHocPhi: dtHP,
                DoanhThuBanLe: dtBL,
                DoanhThuThueDo: dtThue,
                DoanhThuProShop: dtPS,
                DoanhThuBoiTuDo: dtBTD,
                DoanhThu: dtHP + dtPS + dtBTD,
                UuDai: row ? Number(row.UuDai || 0) : 0
            };
        });

        res.json({
            boLoc: { kieuLoc, ngay, thang, quy, nam, tuNgay, denNgay, maKhoaHoc: maKhoaHoc || 'ALL' },
            tongQuan,
            khoTongQuan,
            theoNgay,
            theoThang: theoThangDayDu,
            theoKhoaHoc: result.recordsets[3],
            chiTiet: result.recordsets[4],
            chiTietXuatKho: result.recordsets[8] || []
        });
    } catch (err) {
        console.error('Lỗi lấy báo cáo doanh thu:', err);
        res.status(500).json({ error: err.message });
    }
});



// 7. API lấy danh sách Huấn luyện viên (để chọn khi mở lớp mới)
app.get('/api/giaovien', async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT MaGV, HoTen, SoDienThoai, ChuyenMon
            FROM dbo.GIAO_VIEN
            ORDER BY MaGV
        `);
        res.json(result.recordset);
    } catch (err) {
        console.error('Lỗi lấy danh sách giáo viên:', err);
        res.status(500).json({ error: err.message });
    }
});

// 8. API Mở lớp học mới (Transaction: thêm LOP_HOC + nhiều ca vào LOP_CA_HOC)
app.post('/api/lophoc', async (req, res) => {
    const { MaLop, MaKhoaHoc, MaGV, NhomNgayHoc, danhSachCa, GhiChu = null } = req.body;

    if (!MaLop || !MaKhoaHoc || !MaGV || !NhomNgayHoc) {
        return res.status(400).json({ error: 'Vui lòng nhập đầy đủ mã lớp, khóa học, HLV và nhóm ngày học.' });
    }
    if (!['2-4-6', '3-5-7', 'LinhHoat'].includes(NhomNgayHoc)) {
        return res.status(400).json({ error: 'Nhóm ngày học chỉ nhận: 2-4-6, 3-5-7 hoặc LinhHoat.' });
    }
    const dsCa = Array.isArray(danhSachCa) ? [...new Set(danhSachCa.filter(Boolean))] : [];
    if (dsCa.length === 0) {
        return res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 ca học cho lớp.' });
    }

    const maLopClean = MaLop.trim().toUpperCase();
    const pool = await poolPromise;
    const transaction = new sql.Transaction(pool);
    let started = false;

    try {
        await transaction.begin();
        started = true;

        // 1. Kiểm tra trùng mã lớp & tồn tại khóa ngoại (KHOA_HOC, GIAO_VIEN)
        const checkBase = await new sql.Request(transaction)
            .input('MaLop', sql.VarChar(20), maLopClean)
            .input('MaKhoaHoc', sql.VarChar(20), MaKhoaHoc)
            .input('MaGV', sql.VarChar(20), MaGV)
            .query(`
                SELECT
                    (SELECT COUNT(*) FROM dbo.LOP_HOC   WHERE MaLop = @MaLop) AS TrungMaLop,
                    (SELECT COUNT(*) FROM dbo.KHOA_HOC  WHERE MaKhoaHoc = @MaKhoaHoc) AS CoKhoaHoc,
                    (SELECT COUNT(*) FROM dbo.GIAO_VIEN WHERE MaGV = @MaGV) AS CoGiaoVien
            `);

        const { TrungMaLop, CoKhoaHoc, CoGiaoVien } = checkBase.recordset[0];
        if (TrungMaLop > 0) throw new Error(`Mã lớp "${maLopClean}" đã tồn tại.`);
        if (CoKhoaHoc === 0) throw new Error('Khóa học được chọn không tồn tại.');
        if (CoGiaoVien === 0) throw new Error('Huấn luyện viên được chọn không tồn tại.');

        // 2. Thêm lớp mới vào bảng LOP_HOC
        await new sql.Request(transaction)
            .input('MaLop', sql.VarChar(20), maLopClean)
            .input('MaKhoaHoc', sql.VarChar(20), MaKhoaHoc)
            .input('MaGV', sql.VarChar(20), MaGV)
            .input('NhomNgayHoc', sql.VarChar(20), NhomNgayHoc)
            .query(`
                INSERT INTO dbo.LOP_HOC (MaLop, MaKhoaHoc, MaGV, NhomNgayHoc, SiSoHienTai, TrangThaiLop)
                VALUES (@MaLop, @MaKhoaHoc, @MaGV, @NhomNgayHoc, 0, N'DangMo')
            `);

        // 3. Kiểm tra từng ca học & thêm vào bảng trung gian LOP_CA_HOC
        for (const maCa of dsCa) {
            const checkCa = await new sql.Request(transaction)
                .input('MaCa', sql.VarChar(20), maCa)
                .query(`SELECT 1 FROM dbo.CA_HOC WHERE MaCa = @MaCa`);
            if (!checkCa.recordset.length) {
                throw new Error(`Ca học "${maCa}" không tồn tại.`);
            }

            // Chặn trùng lịch dạy cùng ca & cùng nhóm ngày cố định của cùng 1 HLV
            if (NhomNgayHoc !== 'LinhHoat') {
                const trungHLV = await new sql.Request(transaction)
                    .input('MaGV', sql.VarChar(20), MaGV)
                    .input('MaCa', sql.VarChar(20), maCa)
                    .input('NhomNgayHoc', sql.VarChar(20), NhomNgayHoc)
                    .input('MaLop', sql.VarChar(20), maLopClean)
                    .query(`
                        SELECT TOP 1 l.MaLop
                        FROM dbo.LOP_HOC l
                        JOIN dbo.LOP_CA_HOC lch ON l.MaLop = lch.MaLop
                        WHERE l.MaGV = @MaGV
                          AND lch.MaCa = @MaCa
                          AND l.NhomNgayHoc = @NhomNgayHoc
                          AND l.TrangThaiLop <> N'KetThuc'
                          AND l.MaLop <> @MaLop
                    `);
                if (trungHLV.recordset.length > 0) {
                    throw new Error(`HLV đã có lịch dạy lớp ${trungHLV.recordset[0].MaLop} vào ca ${maCa} (${NhomNgayHoc}).`);
                }
            }

            await new sql.Request(transaction)
                .input('MaLop', sql.VarChar(20), maLopClean)
                .input('MaCa', sql.VarChar(20), maCa)
                .input('GhiChu', sql.NVarChar(255), GhiChu ? GhiChu.trim() : null)
                .query(`
                    INSERT INTO dbo.LOP_CA_HOC (MaLop, MaCa, GhiChu)
                    VALUES (@MaLop, @MaCa, @GhiChu)
                `);
        }

        await transaction.commit();
        started = false;
        res.json({ message: `Mở lớp học "${maLopClean}" (${dsCa.length} ca học) thành công!` });
    } catch (err) {
        if (started) {
            try { await transaction.rollback(); } catch {}
        }
        console.error('Lỗi mở lớp học:', err);
        res.status(400).json({ error: err.message });
    }
});
// 9. API trang Học viên: Lấy danh sách Khóa học kèm các Lớp đang mở (HLV, lịch ngày, khung giờ ca)
app.get('/api/hocvien/khoahoc-lop', async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT
                MaKhoaHoc,
                TenKhoaHoc,
                CapDo,
                LoaiLop,
                HocPhiNiemyet,
                SoBuoiChuan,
                SiSoToiDa,
                MoTaNoiDung
            FROM dbo.KHOA_HOC
            ORDER BY MaKhoaHoc;

            SELECT
                l.MaLop,
                l.MaKhoaHoc,
                l.NhomNgayHoc,
                l.SiSoHienTai,
                l.TrangThaiLop,
                kh.SiSoToiDa,
                gv.MaGV,
                gv.HoTen AS TenHLV,
                gv.ChuyenMon,
                STRING_AGG(
                    c.TenCa + N' (' + CONVERT(VARCHAR(5), c.GioBatDau, 108) + N' - ' + CONVERT(VARCHAR(5), c.GioKetThuc, 108) + N')',
                    N' | '
                ) WITHIN GROUP (ORDER BY c.GioBatDau) AS LichCaHoc
            FROM dbo.LOP_HOC l
            JOIN dbo.KHOA_HOC kh        ON l.MaKhoaHoc = kh.MaKhoaHoc
            JOIN dbo.GIAO_VIEN gv       ON l.MaGV = gv.MaGV
            LEFT JOIN dbo.LOP_CA_HOC lch ON l.MaLop = lch.MaLop
            LEFT JOIN dbo.CA_HOC c       ON lch.MaCa = c.MaCa
            WHERE l.TrangThaiLop <> N'KetThuc'
            GROUP BY
                l.MaLop, l.MaKhoaHoc, l.NhomNgayHoc, l.SiSoHienTai,
                l.TrangThaiLop, kh.SiSoToiDa, gv.MaGV, gv.HoTen, gv.ChuyenMon
            ORDER BY l.MaLop;
        `);

        res.json({
            danhSachKhoaHoc: result.recordsets[0],
            danhSachLop: result.recordsets[1]
        });
    } catch (err) {
        console.error('Lỗi tải khóa học cho học viên:', err);
        res.status(500).json({ error: err.message });
    }
});

// 10. API Học viên gửi phiếu đăng ký trực tuyến (tự gán MaCaMongMuon từ lớp đã chọn)
app.post('/api/hocvien/dangky', async (req, res) => {
    const {
        hoTen,
        namSinh,
        soDienThoai,
        tinhTrangSucKhoe = 'Bình thường',
        maKhoaHoc,
        kieuBoi,
        maLopDeXuat = '',
        ngayMongMuon = '',
        soLuongNhom = 1,
        ghiChu = ''
    } = req.body;

    if (!hoTen || !soDienThoai || !maKhoaHoc || !kieuBoi) {
        return res.status(400).json({ error: 'Vui lòng nhập đầy đủ họ tên, số điện thoại, khóa học và kiểu bơi.' });
    }

    const slNhom = Math.max(1, parseInt(soLuongNhom, 10) || 1);

    const pool = await poolPromise;
    const transaction = new sql.Transaction(pool);
    let started = false;

    try {
        await transaction.begin();
        started = true;

        // 1. Lấy thông tin khóa học (học phí niêm yết, loại lớp, sĩ số tối đa)
        const khRes = await new sql.Request(transaction)
            .input('MaKhoaHoc', sql.VarChar(20), maKhoaHoc)
            .query(`
                SELECT MaKhoaHoc, TenKhoaHoc, LoaiLop, HocPhiNiemyet, SiSoToiDa
                FROM dbo.KHOA_HOC
                WHERE MaKhoaHoc = @MaKhoaHoc
            `);

        if (!khRes.recordset.length) {
            throw new Error('Khóa học không tồn tại.');
        }
        const khoaHoc = khRes.recordset[0];
        const siSoToiDa = Number(khoaHoc.SiSoToiDa || 0);
        if (siSoToiDa > 0 && slNhom > siSoToiDa) {
            throw new Error(`Khóa học "${khoaHoc.TenKhoaHoc}" có sĩ số tối đa ${siSoToiDa} học viên, không thể đăng ký nhóm ${slNhom} học viên.`);
        }

        // 2. Xác định MaCaMongMuon (và NhomNgayMongMuon) từ lớp học viên chọn
        let maCaMongMuon = null;
        let nhomNgayMongMuon = '2-4-6';

        if (maLopDeXuat) {
            const lopInfo = await new sql.Request(transaction)
                .input('MaLop', sql.VarChar(20), maLopDeXuat)
                .query(`
                    SELECT TOP 1 l.NhomNgayHoc, lch.MaCa
                    FROM dbo.LOP_HOC l
                    LEFT JOIN dbo.LOP_CA_HOC lch ON l.MaLop = lch.MaLop
                    WHERE l.MaLop = @MaLop
                    ORDER BY lch.MaCa
                `);
            if (lopInfo.recordset.length > 0) {
                if (lopInfo.recordset[0].MaCa) maCaMongMuon = lopInfo.recordset[0].MaCa;
                if (lopInfo.recordset[0].NhomNgayHoc) nhomNgayMongMuon = lopInfo.recordset[0].NhomNgayHoc;
            }
        }

        const ngayMongMuonReq = String(ngayMongMuon || '').trim();
        if (['2-4-6', '3-5-7', 'LinhHoat'].includes(ngayMongMuonReq)) {
            nhomNgayMongMuon = ngayMongMuonReq;
        }

        // Nếu chưa chọn lớp hoặc lớp chưa gán ca -> lấy ca đầu tiên trong CA_HOC
        if (!maCaMongMuon) {
            const caDef = await new sql.Request(transaction)
                .query(`SELECT TOP 1 MaCa FROM dbo.CA_HOC ORDER BY GioBatDau`);
            maCaMongMuon = caDef.recordset.length > 0 ? caDef.recordset[0].MaCa : 'CA01';
        }

        // 3. Xác thực chống IDOR: chỉ gắn với HOC_VIEN thuộc req.user.maTK hoặc tạo hồ sơ bé mới thuộc req.user.maTK
        const sessionMaTK = req.user.maTK;
        const sessionUsername = req.user.username;
        const requestedMaHV = String(req.body.maHV || '').trim();
        const hvThuocTK = await getStudentIdsForMaTK(transaction, sessionMaTK);

        let maHV;
        if (requestedMaHV) {
            if (!hvThuocTK.includes(requestedMaHV)) {
                await transaction.rollback();
                started = false;
                return res.status(403).json({ error: 'Bạn không có quyền đăng ký khóa học cho mã học viên thuộc tài khoản khác.' });
            }
            maHV = requestedMaHV;
        } else {
            const hvCheck = await new sql.Request(transaction)
                .input('MaTK', sql.VarChar(20), sessionMaTK)
                .input('HoTen', sql.NVarChar(100), hoTen.trim())
                .input('SoDienThoai', sql.VarChar(15), soDienThoai.trim())
                .query(`
                    SELECT TOP 1 MaHV
                    FROM dbo.HOC_VIEN
                    WHERE MaTK = @MaTK AND SoDienThoai = @SoDienThoai AND HoTen = @HoTen
                `);

            if (hvCheck.recordset.length > 0) {
                maHV = hvCheck.recordset[0].MaHV;
            } else {
                const maxHvRes = await new sql.Request(transaction).query(`
                    SELECT ISNULL(MAX(TRY_CAST(SUBSTRING(MaHV, 3, 10) AS INT)), 0) AS MaxNum
                    FROM dbo.HOC_VIEN
                    WHERE MaHV LIKE 'HV%'
                `);
                const nextHvNum = (maxHvRes.recordset[0].MaxNum || 0) + 1;
                maHV = 'HV' + String(nextHvNum).padStart(2, '0');

                await new sql.Request(transaction)
                    .input('MaHV', sql.VarChar(20), maHV)
                    .input('MaTK', sql.VarChar(20), sessionMaTK)
                    .input('HoTen', sql.NVarChar(100), hoTen.trim())
                    .input('NamSinh', sql.Int, Number(namSinh) || 2015)
                    .input('SoDienThoai', sql.VarChar(15), soDienThoai.trim())
                    .input('TinhTrangSucKhoe', sql.NVarChar(255), (tinhTrangSucKhoe || 'Bình thường').trim())
                    .input('TenDangNhap', sql.VarChar(50), sessionUsername)
                    .query(`
                        INSERT INTO dbo.HOC_VIEN (MaHV, MaTK, HoTen, NamSinh, SoDienThoai, TinhTrangSucKhoe, TenDangNhap)
                        VALUES (@MaHV, @MaTK, @HoTen, @NamSinh, @SoDienThoai, @TinhTrangSucKhoe, @TenDangNhap)
                    `);
            }
        }

        // 4. Sinh mã phiếu đăng ký mới PDKxx và áp dụng ưu đãi nhóm CHỈ cho khóa LoaiLop = N'Trẻ em'
        const maxPdkRes = await new sql.Request(transaction).query(`
            SELECT ISNULL(MAX(TRY_CAST(SUBSTRING(MaPhieuDK, 4, 10) AS INT)), 0) AS MaxNum
            FROM dbo.PHIEU_DANG_KY
            WHERE MaPhieuDK LIKE 'PDK%'
        `);
        const nextPdkNum = (maxPdkRes.recordset[0].MaxNum || 0) + 1;
        const maPhieuDK = 'PDK' + String(nextPdkNum).padStart(2, '0');

        const laKhoaTreEm = ['Trẻ em', 'TreEm'].includes(String(khoaHoc.LoaiLop || '').trim());
        const duocTangQuaNhom = laKhoaTreEm && slNhom >= 2;
        const maSuKienInput = String(req.body.maSuKien || '').trim();

        // Tự kiểm tra sự kiện ưu đãi (nếu truyền maSuKien) và tính học phí chuẩn ở server
        const evCalc = await validateAndCalculateEvent(transaction, {
            maSuKien: maSuKienInput,
            khoaHoc,
            laKhoaTreEm,
            soLuongNhom: slNhom,
            lockSlot: false
        });
        const giamGiaNhom = evCalc.giamGiaNhom;
        const hocPhiTam = evCalc.hocPhiThucThu;
        const suKienApDung = evCalc.suKien;

        const ghiChuTongHop = [
            `Kiểu bơi: ${kieuBoi}`,
            maLopDeXuat ? `Lớp chọn: ${maLopDeXuat}` : '',
            duocTangQuaNhom ? `Ưu đãi nhóm ${slNhom} HV Trẻ em (tặng quà${giamGiaNhom > 0 ? ', giảm 100.000đ/HV' : ''})` : '',
            suKienApDung ? `Sự kiện: ${suKienApDung.MaSuKien}` : '',
            ghiChu ? ghiChu.trim() : ''
        ].filter(Boolean).join(' | ').slice(0, 255);

        const hasEvCol = await hasSuKienTables(transaction);
        const insPdkReq = new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .input('maHV', sql.VarChar(20), maHV)
            .input('maKhoaHoc', sql.VarChar(20), maKhoaHoc)
            .input('maCaMongMuon', sql.VarChar(20), maCaMongMuon)
            .input('ngayMongMuon', sql.VarChar(20), nhomNgayMongMuon || '2-4-6')
            .input('soLuongNhom', sql.Int, slNhom)
            .input('hocPhiThucThu', sql.Decimal(18, 0), hocPhiTam)
            .input('ghiChuTongHop', sql.NVarChar(255), ghiChuTongHop);

        if (hasEvCol) {
            insPdkReq.input('maSuKien', sql.VarChar(20), suKienApDung ? suKienApDung.MaSuKien : null);
            await insPdkReq.query(`
                INSERT INTO dbo.PHIEU_DANG_KY (
                    MaPhieuDK, MaHV, MaKhoaHoc, MaLop, MaQL,
                    MaCaMongMuon, NgayMongMuon, SoLuongNhom, HocPhiThucThu,
                    NgayDangKy, TrangThaiDuyet, GhiChuQuanLy, SoBuoiDaHoc, MaSuKien
                )
                VALUES (
                    @maPhieuDK, @maHV, @maKhoaHoc, NULL, NULL,
                    @maCaMongMuon, @ngayMongMuon, @soLuongNhom, @hocPhiThucThu,
                    GETDATE(), N'ChoDuyet', @ghiChuTongHop, 0, @maSuKien
                )
            `);
        } else {
            await insPdkReq.query(`
                INSERT INTO dbo.PHIEU_DANG_KY (
                    MaPhieuDK, MaHV, MaKhoaHoc, MaLop, MaQL,
                    MaCaMongMuon, NgayMongMuon, SoLuongNhom, HocPhiThucThu,
                    NgayDangKy, TrangThaiDuyet, GhiChuQuanLy, SoBuoiDaHoc
                )
                VALUES (
                    @maPhieuDK, @maHV, @maKhoaHoc, NULL, NULL,
                    @maCaMongMuon, @ngayMongMuon, @soLuongNhom, @hocPhiThucThu,
                    GETDATE(), N'ChoDuyet', @ghiChuTongHop, 0
                )
            `);
        }

        // Tạo phiếu quà sự kiện ở trạng thái ChoDuyetPhieu (chưa trừ tồn kho, chưa tăng suất cho đến khi QL duyệt)
        let quaSuKien = null;
        if (suKienApDung && suKienApDung.MaDungCuQua) {
            quaSuKien = await createEventGiftRecord(transaction, {
                suKien: suKienApDung,
                maPhieuDK,
                maHV,
                trangThaiNhan: 'ChoDuyetPhieu'
            });
        }

        await transaction.commit();
        started = false;

        res.json({
            message: `Đăng ký thành công! Mã phiếu của bạn là ${maPhieuDK} (${kieuBoi} - ${maCaMongMuon}). Trung tâm sẽ liên hệ xác nhận sớm nhất.`,
            maPhieuDK,
            maHV,
            maCaMongMuon,
            ngayMongMuon: nhomNgayMongMuon,
            soLuongNhom: slNhom,
            hocPhiThucThu: hocPhiTam,
            uuDaiQuaTang: duocTangQuaNhom,
            giamGiaNhom,
            giamSuKien: evCalc.giamSuKien,
            maSuKien: suKienApDung ? suKienApDung.MaSuKien : null,
            quaSuKien
        });
    } catch (err) {
        if (started) {
            try { await transaction.rollback(); } catch {}
        }
        console.error('Lỗi học viên đăng ký khóa học:', err);
        res.status(400).json({ error: err.message });
    }
});
// 11. API Đăng nhập xác thực trực tiếp với bảng TAI_KHOAN & cấp phiên HttpOnly Cookie + Bearer Token
app.post('/api/login', async (req, res) => {
    try {
        const { username, password, role: requestedRole } = req.body;
        if (!username || !password) {
            return res.status(400).json({ error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.' });
        }

        const pool = await poolPromise;
        const result = await pool.request()
            .input('username', sql.VarChar(50), username.trim())
            .query(`
                SELECT TOP 1 MaTK, TenDangNhap, MatKhau, VaiTro, TrangThai
                FROM dbo.TAI_KHOAN
                WHERE TenDangNhap = @username
            `);

        if (result.recordset.length === 0) {
            return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu!' });
        }

        const tk = result.recordset[0];
        if (String(tk.MatKhau) !== String(password)) {
            return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu!' });
        }

        if (tk.TrangThai && tk.TrangThai !== 'HoatDong') {
            return res.status(403).json({ error: 'Tài khoản của bạn hiện đang bị khóa.' });
        }

        // Đối chiếu vai trò yêu cầu (req.body.role) với vai trò thực tế ngay tại backend
        // Cho phép tài khoản LeTan đăng nhập qua làn 'quanly' (trên login.html) nhưng vẫn giữ roleLane = 'letan' trong session
        const reqLane = normalizeLoginLane(requestedRole);
        const actualLane = normalizeLoginLane(tk.VaiTro);
        const isAllowedLane = !reqLane || reqLane === actualLane || (actualLane === 'letan' && reqLane === 'quanly');
        if (!isAllowedLane) {
            const roleLabels = { quanly: 'Quản lý', letan: 'Lễ tân', hlv: 'Huấn luyện viên', hocvien: 'Học viên' };
            return res.status(403).json({
                error: `Tài khoản "${tk.TenDangNhap}" thuộc vai trò ${roleLabels[actualLane] || tk.VaiTro}. Vui lòng chọn đúng làn đăng nhập!`
            });
        }

        // Lấy họ tên hiển thị + mã nghiệp vụ tương ứng theo vai trò (maQL / maGV)
        let displayName = tk.TenDangNhap;
        let maGV = null;
        let maQL = null;
        try {
            if (tk.VaiTro === 'QuanLy' || tk.VaiTro === 'LeTan') {
                const qlRes = await pool.request()
                    .input('maTK', sql.VarChar(20), tk.MaTK)
                    .query(`SELECT TOP 1 MaQL, HoTen FROM dbo.QUAN_LY WHERE MaTK = @maTK`);
                if (qlRes.recordset.length > 0) {
                    if (qlRes.recordset[0].HoTen) displayName = qlRes.recordset[0].HoTen;
                    if (qlRes.recordset[0].MaQL) maQL = qlRes.recordset[0].MaQL;
                }
            } else if (['GiaoVien', 'HLV'].includes(tk.VaiTro)) {
                const gvRes = await pool.request()
                    .input('maTK', sql.VarChar(20), tk.MaTK)
                    .query(`SELECT TOP 1 MaGV, HoTen FROM dbo.GIAO_VIEN WHERE MaTK = @maTK`);
                if (gvRes.recordset.length > 0) {
                    if (gvRes.recordset[0].HoTen) displayName = gvRes.recordset[0].HoTen;
                    if (gvRes.recordset[0].MaGV) maGV = gvRes.recordset[0].MaGV;
                }
            } else {
                const nameRes = await pool.request()
                    .input('maTK', sql.VarChar(20), tk.MaTK)
                    .query(`SELECT TOP 1 HoTen FROM dbo.HOC_VIEN WHERE MaTK = @maTK`);
                if (nameRes.recordset.length > 0 && nameRes.recordset[0].HoTen) {
                    displayName = nameRes.recordset[0].HoTen;
                }
            }
        } catch {}

        const token = createSession({
            maTK: tk.MaTK,
            username: tk.TenDangNhap,
            role: tk.VaiTro,
            roleLane: actualLane,
            name: displayName,
            maGV,
            maQL
        });
        setSessionCookie(res, token);

        res.json({
            message: 'Đăng nhập thành công!',
            token,
            user: {
                maTK: tk.MaTK,
                maQL: maQL,
                username: tk.TenDangNhap,
                role: tk.VaiTro,
                name: displayName,
                ...(maGV ? { maGV } : {}),
                ...(maQL ? { maQL } : {})
            }
        });
    } catch (err) {
        console.error('Lỗi đăng nhập:', err);
        res.status(500).json({ error: err.message });
    }
});

// 11a. API kiểm tra phiên đăng nhập hiện tại từ cookie (chống bfcache & đồng bộ vai trò frontend)
app.get('/api/auth/me', (req, res) => {
    setNoCacheHeaders(res);
    const token = extractSessionToken(req);
    const session = verifySessionToken(token);
    if (!session) {
        return res.json({
            authenticated: false,
            role: null,
            roleLane: null,
            homeUrl: '/login.html',
            user: null
        });
    }
    return res.json({
        authenticated: true,
        role: session.role,
        roleLane: session.roleLane,
        homeUrl: getPortalHomeUrl(session.roleLane),
        user: {
            maTK: session.maTK,
            username: session.username,
            role: session.role,
            roleLane: session.roleLane,
            name: session.name || session.username,
            ...(session.maGV ? { maGV: session.maGV } : {}),
            ...(session.maQL ? { maQL: session.maQL } : {})
        }
    });
});

// 11b. API Đăng xuất — hủy phiên trên server và xóa cookie phiên
app.post('/api/logout', (req, res) => {
    setNoCacheHeaders(res);
    const token = extractSessionToken(req);
    if (token) revokeSessionToken(token);
    clearSessionCookie(res);
    res.json({ message: 'Đăng xuất thành công!' });
});

// 12. API Đăng ký tài khoản Học viên mới -> lưu đồng bộ vào TAI_KHOAN và HOC_VIEN
app.post('/api/register', async (req, res) => {
    let transaction;
    let txStarted = false;

    try {
        const { username, password, hoTen, sdt, namSinh, tinhTrangSucKhoe } = req.body;

        const cleanUser = String(username || '').trim();
        const cleanPass = String(password || '');
        const cleanHoTen = String(hoTen || '').trim();
        const cleanSdt = String(sdt || '').trim();
        const parsedNamSinh = Number(namSinh);
        const cleanSucKhoe = String(tinhTrangSucKhoe || 'Bình thường').trim();

        // Kiểm tra dữ liệu đầu vào
        if (!cleanUser || !cleanPass || !cleanHoTen || !cleanSdt || !namSinh) {
            return res.status(400).json({ error: 'Vui lòng nhập đầy đủ các thông tin bắt buộc.' });
        }
        if (cleanHoTen.length < 2) {
            return res.status(400).json({ error: 'Vui lòng nhập đầy đủ họ và tên.' });
        }
        if (cleanUser.length < 3 || /\s/.test(cleanUser)) {
            return res.status(400).json({ error: 'Tên đăng nhập tối thiểu 3 ký tự và không chứa khoảng trắng.' });
        }
        if (cleanPass.length < 6) {
            return res.status(400).json({ error: 'Mật khẩu phải có ít nhất 6 ký tự.' });
        }
        if (!/^0\d{8,10}$/.test(cleanSdt)) {
            return res.status(400).json({ error: 'Số điện thoại không hợp lệ (bắt đầu bằng 0, gồm 9–11 chữ số).' });
        }
        if (!Number.isInteger(parsedNamSinh) || parsedNamSinh < 1940 || parsedNamSinh > 2026) {
            return res.status(400).json({ error: 'Năm sinh không hợp lệ (từ 1940 đến 2026).' });
        }

        const pool = await poolPromise;

        // Kiểm tra trùng tên đăng nhập
        const existed = await pool.request()
            .input('username', sql.VarChar(50), cleanUser)
            .query(`SELECT 1 FROM dbo.TAI_KHOAN WHERE TenDangNhap = @username`);

        if (existed.recordset.length > 0) {
            return res.status(400).json({ error: 'Tên đăng nhập này đã tồn tại, vui lòng chọn tên khác.' });
        }

        // Bắt đầu transaction để đảm bảo lưu đủ cả 2 bảng
        transaction = new sql.Transaction(pool);
        await transaction.begin();
        txStarted = true;

        // 1. Tự sinh mã tài khoản dạng TK_HVxx
        const maxTkRes = await new sql.Request(transaction).query(`
            SELECT ISNULL(MAX(TRY_CAST(SUBSTRING(MaTK, 6, 10) AS INT)), 0) AS MaxNum
            FROM dbo.TAI_KHOAN
            WHERE MaTK LIKE 'TK_HV%'
        `);
        const nextTkNum = (maxTkRes.recordset[0].MaxNum || 0) + 1;
        const maTK = 'TK_HV' + String(nextTkNum).padStart(2, '0');

        // 2. Tự sinh mã học viên dạng HVxx
        const maxHvRes = await new sql.Request(transaction).query(`
            SELECT ISNULL(MAX(TRY_CAST(SUBSTRING(MaHV, 3, 10) AS INT)), 0) AS MaxNum
            FROM dbo.HOC_VIEN
            WHERE MaHV LIKE 'HV%'
        `);
        const nextHvNum = (maxHvRes.recordset[0].MaxNum || 0) + 1;
        const maHV = 'HV' + String(nextHvNum).padStart(2, '0');

        // 3. Thêm vào bảng TAI_KHOAN
        await new sql.Request(transaction)
            .input('MaTK', sql.VarChar(20), maTK)
            .input('TenDangNhap', sql.VarChar(50), cleanUser)
            .input('MatKhau', sql.VarChar(100), cleanPass)
            .query(`
                INSERT INTO dbo.TAI_KHOAN (MaTK, TenDangNhap, MatKhau, VaiTro, TrangThai)
                VALUES (@MaTK, @TenDangNhap, @MatKhau, N'HocVien', N'HoatDong')
            `);

                // 4. Thêm vào bảng HOC_VIEN (khớp đúng 7 cột trong SQL Server)
        await new sql.Request(transaction)
            .input('MaHV', sql.VarChar(20), maHV)
            .input('MaTK', sql.VarChar(20), maTK)
            .input('HoTen', sql.NVarChar(100), cleanHoTen)
            .input('NamSinh', sql.Int, parsedNamSinh)
            .input('SoDienThoai', sql.VarChar(15), cleanSdt)
            .input('TinhTrangSucKhoe', sql.NVarChar(255), cleanSucKhoe)
            .input('TenDangNhap', sql.VarChar(50), cleanUser)
            .query(`
                INSERT INTO dbo.HOC_VIEN (MaHV, MaTK, HoTen, NamSinh, SoDienThoai, TinhTrangSucKhoe, TenDangNhap)
                VALUES (@MaHV, @MaTK, @HoTen, @NamSinh, @SoDienThoai, @TinhTrangSucKhoe, @TenDangNhap)
            `);


        await transaction.commit();
        txStarted = false;

        res.json({
            message: 'Đăng ký tài khoản và tạo hồ sơ học viên thành công!',
            maTK,
            maHV
        });
    } catch (err) {
        if (txStarted && transaction) {
            await transaction.rollback().catch(() => {});
        }
        console.error('Lỗi đăng ký tài khoản:', err);
        res.status(500).json({ error: 'Lỗi hệ thống: ' + err.message });
    }
});

// 13. API lấy danh sách Phiếu đăng ký (lọc theo trạng thái + tìm kiếm + thống kê)
app.get('/api/phieudangky', async (req, res) => {
    try {
        const { trangThai = 'ALL', keyword = '' } = req.query;
        const pool = await poolPromise;
        const reqDb = pool.request();

        const conditions = [];
        if (trangThai && trangThai !== 'ALL') {
            reqDb.input('trangThai', sql.NVarChar(30), trangThai);
            conditions.push('p.TrangThaiDuyet = @trangThai');
        }
        if (keyword && keyword.trim() !== '') {
            reqDb.input('kw', sql.NVarChar(100), `%${keyword.trim()}%`);
            conditions.push(`(
                p.MaPhieuDK LIKE @kw
                OR hv.HoTen LIKE @kw
                OR hv.SoDienThoai LIKE @kw
                OR kh.TenKhoaHoc LIKE @kw
                OR ISNULL(p.GhiChuQuanLy, N'') LIKE @kw
            )`);
        }

        const whereClause = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

        const result = await reqDb.query(`
            SELECT
                SUM(CASE WHEN TrangThaiDuyet = N'ChoDuyet'     THEN 1 ELSE 0 END) AS SoChoDuyet,
                SUM(CASE WHEN TrangThaiDuyet = N'ChoThanhToan' THEN 1 ELSE 0 END) AS SoChoThanhToan,
                SUM(CASE WHEN TrangThaiDuyet = N'DaDuyet'      THEN 1 ELSE 0 END) AS SoDaDuyet,
                SUM(CASE WHEN TrangThaiDuyet = N'TuChoi'       THEN 1 ELSE 0 END) AS SoTuChoi,
                ISNULL(SUM(CASE WHEN TrangThaiDuyet IN (N'ChoDuyet', N'ChoThanhToan') THEN ISNULL(HocPhiThucThu, 0) ELSE 0 END), 0) AS TongTienChoXuLy,
                COUNT(*) AS TongPhieu
            FROM dbo.PHIEU_DANG_KY;

            SELECT
                p.MaPhieuDK,
                p.MaHV,
                hv.HoTen AS TenHocVien,
                hv.NamSinh,
                hv.SoDienThoai,
                hv.TinhTrangSucKhoe,
                p.MaKhoaHoc,
                kh.TenKhoaHoc,
                kh.LoaiLop,
                kh.HocPhiNiemyet,
                kh.SoBuoiChuan,
                p.MaLop,
                p.MaQL,
                ql.HoTen AS TenQuanLy,
                CONVERT(VARCHAR(10), p.NgayDangKy, 23) AS NgayDangKy,
                CONVERT(VARCHAR(10), p.NgayDuyet, 23)  AS NgayDuyet,
                ISNULL(p.SoLuongNhom, 1) AS SoLuongNhom,
                p.HocPhiThucThu,
                p.TrangThaiDuyet,
                p.SoBuoiDaHoc,
                p.TrangThaiKhoaHoc,
                p.GhiChuQuanLy
            FROM dbo.PHIEU_DANG_KY p
            JOIN dbo.HOC_VIEN hv  ON p.MaHV = hv.MaHV
            JOIN dbo.KHOA_HOC kh  ON p.MaKhoaHoc = kh.MaKhoaHoc
            LEFT JOIN dbo.QUAN_LY ql ON p.MaQL = ql.MaQL
            ${whereClause}
            ORDER BY
                CASE p.TrangThaiDuyet
                    WHEN N'ChoDuyet'     THEN 1
                    WHEN N'ChoThanhToan' THEN 2
                    WHEN N'DaDuyet'      THEN 3
                    ELSE 4
                END,
                p.NgayDangKy DESC,
                p.MaPhieuDK DESC;
        `);

        const thongKe = result.recordsets[0][0] || {
            SoChoDuyet: 0,
            SoChoThanhToan: 0,
            SoDaDuyet: 0,
            SoTuChoi: 0,
            TongTienChoXuLy: 0,
            TongPhieu: 0
        };
        res.json({
            thongKe,
            TongTienChoXuLy: Number(thongKe.TongTienChoXuLy || 0),
            danhSach: result.recordsets[1] || []
        });
    } catch (err) {
        console.error('Lỗi lấy danh sách phiếu đăng ký:', err);
        res.status(500).json({ error: err.message });
    }
});


// Hàm hỗ trợ tìm MaQL từ maTK quản lý đang đăng nhập
async function resolveMaQL(transaction, maTK) {
    if (maTK) {
        try {
            const r = await new sql.Request(transaction)
                .input('maTK', sql.VarChar(20), maTK)
                .query(`SELECT TOP 1 MaQL FROM dbo.QUAN_LY WHERE MaTK = @maTK`);
            if (r.recordset.length > 0) return r.recordset[0].MaQL;
        } catch {}
    }
    const fallback = await new sql.Request(transaction)
        .query(`SELECT TOP 1 MaQL FROM dbo.QUAN_LY ORDER BY MaQL`);
    return fallback.recordset.length > 0 ? fallback.recordset[0].MaQL : null;
}

// 14. API Duyệt phiếu đăng ký lẻ (khóa cứng 1 HV -> chuyển sang Chờ thanh toán)
app.post('/api/phieudangky/:maPhieuDK/duyet', async (req, res) => {
    const { maPhieuDK } = req.params;
    const {
        maLop,
        giamThem = 0,
        ghiChuQuanLy = '',
        maTK = null
    } = req.body;

    const maLopClean = String(maLop || '').trim();
    if (!maLopClean) {
        return res.status(400).json({ error: 'Vui lòng chọn lớp học dự kiến để xếp cho học viên.' });
    }

    const pool = await poolPromise;
    const transaction = new sql.Transaction(pool);
    let started = false;

    try {
        await transaction.begin();
        started = true;

        const hasEv = await hasSuKienTables(transaction);
        const pdkRes = await new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .query(`
                SELECT p.MaPhieuDK, p.MaKhoaHoc, p.TrangThaiDuyet, p.HocPhiThucThu,
                       ${hasEv ? 'p.MaSuKien,' : 'CAST(NULL AS VARCHAR(20)) AS MaSuKien,'}
                       kh.HocPhiNiemyet
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
                WHERE p.MaPhieuDK = @maPhieuDK
            `);

        if (!pdkRes.recordset.length) {
            throw new Error(`Không tìm thấy phiếu đăng ký "${maPhieuDK}".`);
        }
        const phieu = pdkRes.recordset[0];
        if (phieu.TrangThaiDuyet !== 'ChoDuyet') {
            throw new Error(`Phiếu "${maPhieuDK}" đã được xử lý trước đó.`);
        }

        const lopRes = await new sql.Request(transaction)
            .input('maLop', sql.VarChar(20), maLopClean)
            .query(`
                SELECT
                    l.MaLop, l.MaKhoaHoc, l.TrangThaiLop, kh.SiSoToiDa,
                    (
                        SELECT COUNT(*)
                        FROM dbo.PHIEU_DANG_KY p2
                        WHERE p2.MaLop = l.MaLop
                          AND p2.TrangThaiDuyet = N'DaDuyet'
                          AND ISNULL(p2.TrangThaiKhoaHoc, N'DangHoc') <> N'DaTotNghiep'
                    ) AS SiSoThucTe
                FROM dbo.LOP_HOC l
                JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
                WHERE l.MaLop = @maLop
            `);

        if (!lopRes.recordset.length) {
            throw new Error(`Không tìm thấy lớp "${maLopClean}".`);
        }
        const lop = lopRes.recordset[0];
        if (lop.MaKhoaHoc !== phieu.MaKhoaHoc) {
            throw new Error('Lớp được chọn không thuộc cùng khóa học với phiếu đăng ký.');
        }
        if (lop.TrangThaiLop === 'KetThuc' || Number(lop.SiSoThucTe) >= Number(lop.SiSoToiDa)) {
            throw new Error(`Lớp "${maLopClean}" đã đầy hoặc đã kết thúc.`);
        }

        // Duyệt lẻ luôn khóa cứng 1 HV (không cho nhập tay nhóm >= 2)
        const slNhom = 1;
        const giam = Math.max(0, Number(giamThem) || 0);
        const baseHocPhi = phieu.MaSuKien
            ? Number(phieu.HocPhiThucThu ?? phieu.HocPhiNiemyet ?? 0)
            : Number(phieu.HocPhiNiemyet || 0);
        const hocPhiThucThu = Math.max(0, baseHocPhi - giam);
        const maQL = await resolveMaQL(transaction, req.user?.maTK || maTK);

        // Kích hoạt suất sự kiện (UPDLOCK/HOLDLOCK) & chuyển quà ChoDuyetPhieu -> ChoNhan nếu có MaSuKien
        const eventResult = await activateEventSlotOnApproval(transaction, maPhieuDK);

        await new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .input('maLop', sql.VarChar(20), maLopClean)
            .input('maQL', sql.VarChar(20), maQL)
            .input('soLuongNhom', sql.Int, slNhom)
            .input('hocPhiThucThu', sql.Decimal(18, 0), hocPhiThucThu)
            .input('ghiChu', sql.NVarChar(255), String(ghiChuQuanLy || '').trim().slice(0, 255))
            .query(`
                UPDATE dbo.PHIEU_DANG_KY
                SET MaLop          = @maLop,
                    MaQL           = @maQL,
                    NgayDuyet      = GETDATE(),
                    SoLuongNhom    = @soLuongNhom,
                    HocPhiThucThu  = @hocPhiThucThu,
                    TrangThaiDuyet = N'ChoThanhToan',
                    GhiChuQuanLy   = @ghiChu
                WHERE MaPhieuDK = @maPhieuDK
            `);

        await transaction.commit();
        started = false;

        res.json({
            message: `Đã duyệt phiếu "${maPhieuDK}" (lớp dự kiến ${maLopClean}) và chuyển sang Chờ thanh toán.`,
            maLop: maLopClean,
            hocPhiThucThu,
            suKien: eventResult
        });
    } catch (err) {
        if (started) {
            try { await transaction.rollback(); } catch {}
        }
        console.error('Lỗi duyệt phiếu lẻ:', err);
        res.status(400).json({ error: err.message });
    }
});

// 14B. API Duyệt theo nhóm nhiều phiếu đăng ký cùng lúc (Transaction)
app.post('/api/phieudangky/duyet-nhom', async (req, res) => {
    const {
        maPhieuList = [],
        maLop,
        giamThemMoiHV = 0,
        quaTang = '',
        ghiChuQuanLy = '',
        maTK = null
    } = req.body;

    const uniqueIds = [...new Set(
        (Array.isArray(maPhieuList) ? maPhieuList : [])
            .map(id => String(id || '').trim())
            .filter(Boolean)
    )];

    if (uniqueIds.length < 2) {
        return res.status(400).json({ error: 'Duyệt theo nhóm cần chọn ít nhất 2 phiếu đăng ký khác nhau.' });
    }

    const maLopClean = String(maLop || '').trim();
    if (!maLopClean) {
        return res.status(400).json({ error: 'Vui lòng chọn lớp học để xếp cho cả nhóm.' });
    }

    const pool = await poolPromise;
    const transaction = new sql.Transaction(pool);
    let started = false;

    try {
        await transaction.begin();
        started = true;

        const reqList = new sql.Request(transaction);
        const paramNames = uniqueIds.map((id, idx) => {
            const pName = `p${idx}`;
            reqList.input(pName, sql.VarChar(20), id);
            return `@${pName}`;
        });

        const pdkRes = await reqList.query(`
            SELECT p.MaPhieuDK, p.MaHV, p.MaKhoaHoc, p.TrangThaiDuyet, p.GhiChuQuanLy,
                   kh.TenKhoaHoc, kh.HocPhiNiemyet, kh.LoaiLop
            FROM dbo.PHIEU_DANG_KY p
            JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
            WHERE p.MaPhieuDK IN (${paramNames.join(', ')})
        `);

        if (pdkRes.recordset.length !== uniqueIds.length) {
            throw new Error('Có phiếu đăng ký không tồn tại trong hệ thống.');
        }

        const phieuList = pdkRes.recordset;

        const phieuDaXuLy = phieuList.find(p => !['ChoDuyet', 'ChoThanhToan'].includes(p.TrangThaiDuyet));
        if (phieuDaXuLy) {
            throw new Error(`Phiếu "${phieuDaXuLy.MaPhieuDK}" đã được xử lý trước đó.`);
        }

        const maKhoaHocChung = phieuList[0].MaKhoaHoc;
        const khacKhoa = phieuList.find(p => p.MaKhoaHoc !== maKhoaHocChung);
        if (khacKhoa) {
            throw new Error('Các phiếu duyệt nhóm bắt buộc phải đăng ký cùng một khóa học.');
        }

        const maHVSet = new Set(phieuList.map(p => p.MaHV));
        if (maHVSet.size !== phieuList.length) {
            throw new Error('Phát hiện trùng học viên trong nhóm chọn. Mỗi học viên chỉ được tính 1 suất trong nhóm.');
        }

        const lopRes = await new sql.Request(transaction)
            .input('maLop', sql.VarChar(20), maLopClean)
            .query(`
                SELECT
                    l.MaLop, l.MaKhoaHoc, l.TrangThaiLop, kh.SiSoToiDa,
                    (
                        SELECT COUNT(*)
                        FROM dbo.PHIEU_DANG_KY p2
                        WHERE p2.MaLop = l.MaLop
                          AND p2.TrangThaiDuyet = N'DaDuyet'
                          AND ISNULL(p2.TrangThaiKhoaHoc, N'DangHoc') <> N'DaTotNghiep'
                    ) AS SiSoThucTe
                FROM dbo.LOP_HOC l
                JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
                WHERE l.MaLop = @maLop
            `);

        if (!lopRes.recordset.length) {
            throw new Error(`Không tìm thấy lớp "${maLopClean}".`);
        }

        const lop = lopRes.recordset[0];
        if (lop.MaKhoaHoc !== maKhoaHocChung) {
            throw new Error('Lớp được chọn không thuộc cùng khóa học với nhóm phiếu đăng ký.');
        }

        const soChoTrong = Number(lop.SiSoToiDa) - Number(lop.SiSoThucTe);
        if (lop.TrangThaiLop === 'KetThuc' || soChoTrong < uniqueIds.length) {
            throw new Error(
                `Lớp "${maLopClean}" chỉ còn ${Math.max(0, soChoTrong)} chỗ trống, không đủ xếp chung nhóm ${uniqueIds.length} học viên.`
            );
        }

        const slNhom = uniqueIds.length;
        const firstPhieu = phieuList[0];
        const laTreEm = ['TreEm', 'Trẻ em'].includes(firstPhieu.LoaiLop)
            || String(maKhoaHocChung).toUpperCase().includes('_TE');
        const uuDaiNhom = (laTreEm && slNhom >= 3) ? 100000 : 0;
        const giamThem = Math.max(0, Number(giamThemMoiHV) || 0);
        const hocPhiMoiHV = Math.max(0, Number(firstPhieu.HocPhiNiemyet || 0) - uuDaiNhom - giamThem);

        const maQL = await resolveMaQL(transaction, maTK);
        const quaTangRaw = String(quaTang || '').trim();
        const quaTangClean = (laTreEm && quaTangRaw && quaTangRaw !== 'KhongNhan') ? quaTangRaw : '';
        const ghiChuThem = String(ghiChuQuanLy || '').trim();
        const tagNhom = `[Nhóm ${slNhom} HV: ${uniqueIds.join(', ')}]`;
        const tagQua = quaTangClean ? ` | Quà ưu đãi: ${quaTangClean}` : '';

        for (const p of phieuList) {
            await activateEventSlotOnApproval(transaction, p.MaPhieuDK);

            const ghiChuCu = String(p.GhiChuQuanLy || '').trim();
            const ghiChuDayDu = [tagNhom + tagQua, ghiChuThem, ghiChuCu]
                .filter(Boolean)
                .join(' | ')
                .slice(0, 255);

            await new sql.Request(transaction)
                .input('maPhieuDK', sql.VarChar(20), p.MaPhieuDK)
                .input('maLop', sql.VarChar(20), maLopClean)
                .input('maQL', sql.VarChar(20), maQL)
                .input('soLuongNhom', sql.Int, slNhom)
                .input('hocPhiThucThu', sql.Decimal(18, 0), hocPhiMoiHV)
                .input('ghiChu', sql.NVarChar(255), ghiChuDayDu)
                .query(`
                    UPDATE dbo.PHIEU_DANG_KY
                    SET MaLop            = @maLop,
                        MaQL             = @maQL,
                        NgayDuyet        = GETDATE(),
                        SoLuongNhom      = @soLuongNhom,
                        HocPhiThucThu    = @hocPhiThucThu,
                        TrangThaiDuyet   = N'DaDuyet',
                        TrangThaiKhoaHoc = N'DangHoc',
                        GhiChuQuanLy     = @ghiChu
                    WHERE MaPhieuDK = @maPhieuDK
                `);
        }

        await new sql.Request(transaction)
            .input('maLop', sql.VarChar(20), maLopClean)
            .query(`
                UPDATE l
                SET SiSoHienTai = (
                        SELECT COUNT(*)
                        FROM dbo.PHIEU_DANG_KY p
                        WHERE p.MaLop = l.MaLop
                          AND p.TrangThaiDuyet = N'DaDuyet'
                          AND ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') <> N'DaTotNghiep'
                    ),
                    TrangThaiLop = CASE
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
                JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
                WHERE l.MaLop = @maLop
            `);

        await transaction.commit();
        started = false;

        res.json({
            message: `Đã duyệt nhóm ${slNhom} học viên và xếp vào lớp ${maLopClean} thành công!`,
            maLop: maLopClean,
            soLuongNhom: slNhom,
            hocPhiMoiHV,
            tongThucThu: hocPhiMoiHV * slNhom,
            danhSachPhieu: uniqueIds
        });
    } catch (err) {
        if (started) {
            try { await transaction.rollback(); } catch {}
        }
        console.error('Lỗi duyệt nhóm phiếu đăng ký:', err);
        res.status(400).json({ error: err.message });
    }
});

// 14C. API Xác nhận thanh toán & xếp lớp chính thức (ChoThanhToan -> DaDuyet)
app.post('/api/phieudangky/:maPhieuDK/xac-nhan-thanh-toan', async (req, res) => {
    const { maPhieuDK } = req.params;
    const {
        maLop = '',
        phuongThucThanhToan = 'Tiền mặt tại quầy',
        maTK = null
    } = req.body;

    const pool = await poolPromise;
    const transaction = new sql.Transaction(pool);
    let started = false;

    try {
        await transaction.begin();
        started = true;

        const pdkRes = await new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .query(`
                SELECT MaPhieuDK, MaKhoaHoc, MaLop, TrangThaiDuyet, GhiChuQuanLy
                FROM dbo.PHIEU_DANG_KY
                WHERE MaPhieuDK = @maPhieuDK
            `);

        if (!pdkRes.recordset.length) {
            throw new Error(`Không tìm thấy phiếu đăng ký "${maPhieuDK}".`);
        }

        const phieu = pdkRes.recordset[0];
        if (phieu.TrangThaiDuyet !== 'ChoThanhToan') {
            throw new Error(`Phiếu "${maPhieuDK}" không ở trạng thái Chờ thanh toán.`);
        }

        const maLopFinal = String(maLop || phieu.MaLop || '').trim();
        if (!maLopFinal) {
            throw new Error('Chưa có lớp học để xếp cho phiếu đăng ký này.');
        }

        const lopRes = await new sql.Request(transaction)
            .input('maLop', sql.VarChar(20), maLopFinal)
            .query(`
                SELECT
                    l.MaLop, l.MaKhoaHoc, l.TrangThaiLop, kh.SiSoToiDa,
                    (
                        SELECT COUNT(*)
                        FROM dbo.PHIEU_DANG_KY p2
                        WHERE p2.MaLop = l.MaLop
                          AND p2.TrangThaiDuyet = N'DaDuyet'
                          AND ISNULL(p2.TrangThaiKhoaHoc, N'DangHoc') <> N'DaTotNghiep'
                    ) AS SiSoThucTe
                FROM dbo.LOP_HOC l
                JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
                WHERE l.MaLop = @maLop
            `);

        if (!lopRes.recordset.length) {
            throw new Error(`Không tìm thấy lớp "${maLopFinal}".`);
        }

        const lop = lopRes.recordset[0];
        if (lop.MaKhoaHoc !== phieu.MaKhoaHoc) {
            throw new Error('Lớp xếp vào không thuộc cùng khóa học với phiếu đăng ký.');
        }
        if (lop.TrangThaiLop === 'KetThuc' || Number(lop.SiSoThucTe) >= Number(lop.SiSoToiDa)) {
            throw new Error(`Lớp "${maLopFinal}" đã đầy hoặc đã kết thúc, không thể xếp thêm.`);
        }

        const maQL = await resolveMaQL(transaction, maTK);
        const ptText = String(phuongThucThanhToan || 'Tiền mặt tại quầy').trim();
        const ghiChuCu = String(phieu.GhiChuQuanLy || '').trim();
        const ghiChuMoi = [ghiChuCu, `Đã TT: ${ptText}`].filter(Boolean).join(' | ').slice(0, 255);

        const eventResult = await activateEventSlotOnApproval(transaction, maPhieuDK);

        await new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .input('maLop', sql.VarChar(20), maLopFinal)
            .input('maQL', sql.VarChar(20), maQL)
            .input('ghiChu', sql.NVarChar(255), ghiChuMoi)
            .query(`
                UPDATE dbo.PHIEU_DANG_KY
                SET MaLop            = @maLop,
                    MaQL             = ISNULL(MaQL, @maQL),
                    NgayDuyet        = GETDATE(),
                    TrangThaiDuyet   = N'DaDuyet',
                    TrangThaiKhoaHoc = N'DangHoc',
                    GhiChuQuanLy     = @ghiChu
                WHERE MaPhieuDK = @maPhieuDK
            `);

        await new sql.Request(transaction)
            .input('maLop', sql.VarChar(20), maLopFinal)
            .query(`
                UPDATE l
                SET SiSoHienTai = (
                        SELECT COUNT(*)
                        FROM dbo.PHIEU_DANG_KY p
                        WHERE p.MaLop = l.MaLop
                          AND p.TrangThaiDuyet = N'DaDuyet'
                          AND ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') <> N'DaTotNghiep'
                    ),
                    TrangThaiLop = CASE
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
                JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
                WHERE l.MaLop = @maLop
            `);

        await transaction.commit();
        started = false;

        res.json({
            message: `Đã xác nhận thanh toán (${ptText}) và xếp phiếu "${maPhieuDK}" vào lớp ${maLopFinal} thành công!`,
            maLop: maLopFinal
        });
    } catch (err) {
        if (started) {
            try { await transaction.rollback(); } catch {}
        }
        console.error('Lỗi xác nhận thanh toán:', err);
        res.status(400).json({ error: err.message });
    }
});
// 15. API Từ chối phiếu đăng ký
app.post('/api/phieudangky/:maPhieuDK/tuchoi', async (req, res) => {
    const { maPhieuDK } = req.params;
    const { lyDo = '', maTK = null } = req.body;

    if (!lyDo || !lyDo.trim()) {
        return res.status(400).json({ error: 'Vui lòng nhập lý do từ chối phiếu đăng ký.' });
    }

    const pool = await poolPromise;
    const transaction = new sql.Transaction(pool);
    let started = false;

    try {
        await transaction.begin();
        started = true;

        const check = await new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .query(`SELECT TrangThaiDuyet FROM dbo.PHIEU_DANG_KY WHERE MaPhieuDK = @maPhieuDK`);

        if (!check.recordset.length) {
            throw new Error(`Không tìm thấy phiếu đăng ký "${maPhieuDK}".`);
        }
        if (!['ChoDuyet', 'ChoThanhToan'].includes(check.recordset[0].TrangThaiDuyet)) {
            throw new Error(`Phiếu "${maPhieuDK}" đã được xử lý trước đó.`);
        }

        // Hủy quà sự kiện gắn với phiếu và hoàn suất nếu trước đó đã chuyển sang ChoNhan
        await cancelEventSlotOnReject(transaction, maPhieuDK);

        const maQL = await resolveMaQL(transaction, req.user?.maTK || maTK);

        await new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .input('maQL', sql.VarChar(20), maQL)
            .input('lyDo', sql.NVarChar(200), lyDo.trim())
            .query(`
                UPDATE dbo.PHIEU_DANG_KY
                SET TrangThaiDuyet = N'TuChoi',
                    MaQL           = @maQL,
                    NgayDuyet      = GETDATE(),
                    MaLop          = NULL,
                    GhiChuQuanLy   = LEFT(
                        CASE
                            WHEN GhiChuQuanLy IS NULL OR LTRIM(RTRIM(GhiChuQuanLy)) = N''
                                THEN N'Từ chối: ' + @lyDo
                            ELSE GhiChuQuanLy + N' | Từ chối: ' + @lyDo
                        END,
                        255
                    )
                WHERE MaPhieuDK = @maPhieuDK
            `);

        await transaction.commit();
        started = false;

        res.json({ message: `Đã từ chối phiếu đăng ký "${maPhieuDK}".` });
    } catch (err) {
        if (started) {
            try { await transaction.rollback(); } catch {}
        }
        console.error('Lỗi từ chối phiếu đăng ký:', err);
        res.status(400).json({ error: err.message });
    }
});
// =========================================================================
// 16. MODULE ĐIỀU PHỐI HỌC BÙ (Tự thích ứng cấu trúc bảng dbo.PHIEU_HOC_BU)
// =========================================================================
let cachedHocBuMeta = null;

async function getHocBuMeta(pool) {
    if (cachedHocBuMeta) return cachedHocBuMeta;

    const colsRes = await pool.request().query(`
        SELECT
            c.COLUMN_NAME,
            c.DATA_TYPE,
            c.IS_NULLABLE,
            COLUMNPROPERTY(OBJECT_ID('dbo.PHIEU_HOC_BU'), c.COLUMN_NAME, 'IsIdentity') AS IsIdentity
        FROM INFORMATION_SCHEMA.COLUMNS c
        WHERE c.TABLE_SCHEMA = 'dbo' AND c.TABLE_NAME = 'PHIEU_HOC_BU'
    `);

    const cols = colsRes.recordset || [];
    if (!cols.length) {
        throw new Error('Không tìm thấy bảng dbo.PHIEU_HOC_BU trong CSDL.');
    }

    const colNames = cols.map(c => c.COLUMN_NAME);
    const findCol = (patterns, exclude = []) => {
        const lowerEx = exclude.filter(Boolean).map(x => x.toLowerCase());
        const avail = colNames.filter(n => !lowerEx.includes(n.toLowerCase()));
        for (const p of patterns) {
            const exact = avail.find(n => n.toLowerCase() === p.toLowerCase());
            if (exact) return exact;
        }
        for (const p of patterns) {
            const partial = avail.find(n => n.toLowerCase().includes(p.toLowerCase()));
            if (partial) return partial;
        }
        return null;
    };

    const pkCol = findCol(['MaPhieuHB', 'MaPhieuBu', 'MaHocBu', 'MaHB', 'MaPhieu', 'ID']) || colNames[0];
    const pkInfo = cols.find(c => c.COLUMN_NAME === pkCol);
    const pdkCol = findCol(['MaPhieuDK']);
    const hvCol = findCol(['MaHV']);
    const lopGocCol = findCol(['MaLopGoc', 'MaLopCu']);
    const lopBuCol = findCol(['MaLopBu', 'MaLopGhep', 'MaLop'], [lopGocCol]);
    const ngayNghiCol = findCol(['NgayNghi', 'NgayVang']);
    const ngayBuCol = findCol(['NgayHocBu', 'NgayBu'], [ngayNghiCol]);
    const caBuCol = findCol(['MaCaBu', 'CaHocBu', 'MaCaHocBu', 'MaCa', 'CaBu']);

    const qlCol = findCol(['MaQL']);
    const lyDoCol = findCol(['LyDoNghi', 'LyDo']);
    const ghiChuCol = findCol(['GhiChu', 'GhiChuQuanLy'], [lyDoCol]);
    const trangThaiCol = findCol(['TrangThai', 'TrangThaiBu', 'TrangThaiDuyet']);
    const ngayTaoCol = findCol(['NgayTao', 'NgayYeuCau', 'NgayLap'], [ngayNghiCol, ngayBuCol]);

    // Tự đọc các giá trị hợp lệ nếu cột TrangThai có CHECK constraint
    const statusMap = {
        CHO: 'ChoDuyet',
        DA_XEP: 'DaDuyet',
        HOAN_THANH: 'DaHocBu',
        HUY: 'TuChoi'
    };

    if (trangThaiCol) {
        const chkRes = await pool.request().query(`
            SELECT cc.definition
            FROM sys.check_constraints cc
            WHERE cc.parent_object_id = OBJECT_ID('dbo.PHIEU_HOC_BU')
        `);
        for (const row of chkRes.recordset || []) {
            const def = row.definition || '';
            if (def.toLowerCase().includes(trangThaiCol.toLowerCase())) {
                const matches = [...def.matchAll(/N?'([^']+)'/g)].map(m => m[1]);
                if (matches.length) {
                    const pick = (re, fb, excl) => matches.find(v => re.test(v) && (!excl || !excl.test(v))) || fb;
                    statusMap.CHO = pick(/cho/i, matches[0], /tu.*choi/i);
                    statusMap.DA_XEP = pick(/xep|duyet|dieu/i, matches[0], /cho/i);
                    statusMap.HOAN_THANH = pick(/hoan|da.*hoc|da.*bu|diem.*danh|xong/i, statusMap.DA_XEP);

                    statusMap.HUY = pick(/huy|tu.*choi/i, matches[matches.length - 1]);
                }
            }
        }
    }

    cachedHocBuMeta = {
        cols, pkCol, pkIsIdentity: Boolean(pkInfo && pkInfo.IsIdentity === 1),
        pdkCol, hvCol, lopGocCol, lopBuCol,
        ngayNghiCol, ngayBuCol, caBuCol, qlCol,
        lyDoCol, ghiChuCol, trangThaiCol, ngayTaoCol,
        statusMap
    };
    return cachedHocBuMeta;
}

function normalizeHocBuStatus(rawVal) {
    const s = String(rawVal || '').toLowerCase();
    if (s.includes('huy') || s.includes('tuchoi') || s.includes('tu_choi')) return 'HUY';
    if (!s || s.includes('cho')) return 'CHO';
    if (s.includes('hoan') || s.includes('dahoc') || s.includes('dabu') || s.includes('xong')) return 'HOAN_THANH';
    if (/hoan|da.*hoc|da.*bu|diem.*danh|xong/i.test(s)) return 'HOAN_THANH';

    return 'DA_XEP';
}

// 16a. Danh sách học viên đang học (kèm MaGV & TenHLV phụ trách lớp gốc)
app.get('/api/hocbu/hocvien-danghoc', async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT
                p.MaPhieuDK,
                p.MaHV,
                hv.HoTen,
                hv.SoDienThoai,
                p.MaKhoaHoc,
                kh.TenKhoaHoc,
                kh.SoBuoiChuan,
                p.MaLop,
                l.NhomNgayHoc,
                l.MaGV,
                gv.HoTen AS TenHLV,
                ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc
            FROM dbo.PHIEU_DANG_KY p
            JOIN dbo.HOC_VIEN hv    ON p.MaHV = hv.MaHV
            JOIN dbo.KHOA_HOC kh    ON p.MaKhoaHoc = kh.MaKhoaHoc
            LEFT JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
            LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
            WHERE p.TrangThaiDuyet = N'DaDuyet'
              AND p.MaLop IS NOT NULL
              AND ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') <> N'DaTotNghiep'
            ORDER BY hv.HoTen
        `);
        res.json(result.recordset);
    } catch (err) {
        console.error('Lỗi lấy học viên đang học:', err);
        res.status(500).json({ error: err.message });
    }
});
// 16c. Lấy danh sách toàn bộ Phiếu học bù
app.get('/api/hocbu', async (req, res) => {
    try {
        const { trangThai = 'ALL', keyword = '' } = req.query;
        const pool = await poolPromise;
        const meta = await getHocBuMeta(pool);

        const joinPdk = meta.pdkCol
            ? `LEFT JOIN dbo.PHIEU_DANG_KY pdk ON hb.[${meta.pdkCol}] = pdk.MaPhieuDK`
            : `OUTER APPLY (
                   SELECT TOP 1 MaPhieuDK, MaHV, MaKhoaHoc, MaLop, SoBuoiDaHoc
                   FROM dbo.PHIEU_DANG_KY
                   WHERE MaHV = hb.[${meta.hvCol}] AND TrangThaiDuyet = N'DaDuyet'
                   ORDER BY NgayDangKy DESC
               ) pdk`;

        const hvJoinKey = meta.hvCol && meta.pdkCol
            ? `COALESCE(hb.[${meta.hvCol}], pdk.MaHV)`
            : (meta.hvCol ? `hb.[${meta.hvCol}]` : `pdk.MaHV`);

        const pdkKey = meta.pdkCol ? `hb.[${meta.pdkCol}]` : `pdk.MaPhieuDK`;

        const caBuExpr = meta.caBuCol
            ? `COALESCE(NULLIF(LTRIM(RTRIM(CAST(hb.[${meta.caBuCol}] AS VARCHAR(20)))), ''), ddBu.MaCaThucTe, lchBu.MaCa)`
            : `COALESCE(ddBu.MaCaThucTe, lchBu.MaCa)`;

        const result = await pool.request().query(`
            SELECT
                hb.[${meta.pkCol}] AS MaPhieuHB,
                ${pdkKey} AS MaPhieuDK,
                ${hvJoinKey} AS MaHV,
                hv.HoTen AS TenHocVien,
                hv.SoDienThoai,
                pdk.MaKhoaHoc,
                kh.TenKhoaHoc,
                ISNULL(pdk.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
                ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
                ${meta.lopGocCol ? `COALESCE(hb.[${meta.lopGocCol}], pdk.MaLop)` : `pdk.MaLop`} AS MaLopGoc,
                ${meta.ngayNghiCol ? `CONVERT(VARCHAR(10), hb.[${meta.ngayNghiCol}], 23)` : `NULL`} AS NgayNghi,
                ${meta.ngayBuCol ? `CONVERT(VARCHAR(10), hb.[${meta.ngayBuCol}], 23)` : `NULL`} AS NgayHocBu,
                ${caBuExpr} AS MaCaBu,
                c.TenCa,
                CONVERT(VARCHAR(5), c.GioBatDau, 108) AS GioBatDau,
                CONVERT(VARCHAR(5), c.GioKetThuc, 108) AS GioKetThuc,
                ${meta.lopBuCol ? `hb.[${meta.lopBuCol}]` : `NULL`} AS MaLopBu,
                lb.NhomNgayHoc AS NhomNgayLopBu,
                gv.HoTen AS TenHLVLopBu,
                gvDD.HoTen AS TenHlvDiemDanh,
                ${meta.lyDoCol ? `hb.[${meta.lyDoCol}]` : `NULL`} AS LyDo,
                ${meta.ghiChuCol ? `hb.[${meta.ghiChuCol}]` : `NULL`} AS GhiChu,
                ${meta.trangThaiCol ? `hb.[${meta.trangThaiCol}]` : `N'DaDuyet'`} AS TrangThaiRaw,
                ql.HoTen AS TenQuanLy
            FROM dbo.PHIEU_HOC_BU hb
            ${joinPdk}
            LEFT JOIN dbo.HOC_VIEN hv ON hv.MaHV = ${hvJoinKey}
            LEFT JOIN dbo.KHOA_HOC kh ON pdk.MaKhoaHoc = kh.MaKhoaHoc
            ${meta.lopBuCol ? `LEFT JOIN dbo.LOP_HOC lb ON hb.[${meta.lopBuCol}] = lb.MaLop` : `LEFT JOIN dbo.LOP_HOC lb ON 1 = 0`}
            OUTER APPLY (
                SELECT TOP 1 dd.MaCaThucTe, dd.MaGV
                FROM dbo.DIEM_DANH dd
                WHERE dd.MaPhieuDK = ${pdkKey}
                  ${meta.ngayBuCol ? `AND dd.NgayDiemDanh = CAST(hb.[${meta.ngayBuCol}] AS DATE)` : `AND 1 = 0`}
            ) ddBu
            LEFT JOIN dbo.GIAO_VIEN gvDD ON ddBu.MaGV = gvDD.MaGV
            OUTER APPLY (
                SELECT TOP 1 lch.MaCa
                FROM dbo.LOP_CA_HOC lch
                WHERE lch.MaLop = lb.MaLop
                ORDER BY lch.MaCa
            ) lchBu
            LEFT JOIN dbo.CA_HOC c ON c.MaCa = ${caBuExpr}
            LEFT JOIN dbo.GIAO_VIEN gv ON lb.MaGV = gv.MaGV
            ${meta.qlCol ? `LEFT JOIN dbo.QUAN_LY ql ON hb.[${meta.qlCol}] = ql.MaQL` : `LEFT JOIN dbo.QUAN_LY ql ON 1 = 0`}
            ORDER BY ${meta.ngayBuCol ? `hb.[${meta.ngayBuCol}] DESC,` : ''} hb.[${meta.pkCol}] DESC
        `);

        const allRows = (result.recordset || []).map(r => {
            const raw = String(r.TrangThaiRaw || '').trim().toLowerCase();
            let code = normalizeHocBuStatus(r.TrangThaiRaw);
            if (/diem.*danh|hoan.*thanh|da.*hoc.*bu|da.*bu/.test(raw)) {
                code = 'HOAN_THANH';
            }
            return { ...r, TrangThaiCode: code };
        });

        const thongKe = {
            SoCho: allRows.filter(r => r.TrangThaiCode === 'CHO').length,
            SoDaXep: allRows.filter(r => r.TrangThaiCode === 'DA_XEP').length,
            SoHoanThanh: allRows.filter(r => r.TrangThaiCode === 'HOAN_THANH').length,
            SoHuy: allRows.filter(r => r.TrangThaiCode === 'HUY').length,
            Tong: allRows.length
        };

        const kw = (keyword || '').trim().toLowerCase();
        const filtered = allRows.filter(r => {
            const okSt = trangThai === 'ALL' || r.TrangThaiCode === trangThai;
            const okKw = !kw || [r.MaPhieuHB, r.TenHocVien, r.SoDienThoai, r.MaLopGoc, r.MaLopBu, r.LyDo, r.GhiChu]
                .some(v => String(v || '').toLowerCase().includes(kw));
            return okSt && okKw;
        });

        res.json({ thongKe, danhSach: filtered });
    } catch (err) {
        console.error('Lỗi lấy danh sách học bù:', err);
        res.status(500).json({ error: err.message });
    }
});

// 16b. Gợi ý lớp ghép bù: CHỈ lấy các lớp do ĐÚNG HLV phụ trách lớp gốc giảng dạy
app.get('/api/hocbu/goi-y-lop', async (req, res) => {
    try {
        const { ngay, maCa = 'ALL', maKhoaHoc = '', maLopGoc = '', maPhieuDK = '' } = req.query;
        if (!ngay) {
            return res.status(400).json({ error: 'Vui lòng chọn ngày học bù.' });
        }

        const [y, m, d] = ngay.split('-').map(Number);
        const dObj = new Date(y, m - 1, d);
        const dow = dObj.getDay();
        const nhomNgay = [1, 3, 5].includes(dow) ? '2-4-6' : ([2, 4, 6].includes(dow) ? '3-5-7' : 'CN');

        const pool = await poolPromise;
        const meta = await getHocBuMeta(pool);

        // 1. Xác định HLV phụ trách lớp gốc của học viên
        let maGVGoc = null;
        let tenHLVGoc = null;

        if (maLopGoc && maLopGoc.trim() !== '') {
            const gvRes = await pool.request()
                .input('maLopGoc', sql.VarChar(20), maLopGoc.trim())
                .query(`
                    SELECT TOP 1 l.MaGV, gv.HoTen AS TenHLV
                    FROM dbo.LOP_HOC l
                    JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
                    WHERE l.MaLop = @maLopGoc
                `);
            if (gvRes.recordset.length > 0) {
                maGVGoc = gvRes.recordset[0].MaGV;
                tenHLVGoc = gvRes.recordset[0].TenHLV;
            }
        } else if (maPhieuDK && maPhieuDK.trim() !== '') {
            const gvRes = await pool.request()
                .input('maPhieuDK', sql.VarChar(20), maPhieuDK.trim())
                .query(`
                    SELECT TOP 1 l.MaGV, gv.HoTen AS TenHLV
                    FROM dbo.PHIEU_DANG_KY p
                    JOIN dbo.LOP_HOC l    ON p.MaLop = l.MaLop
                    JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
                    WHERE p.MaPhieuDK = @maPhieuDK
                `);
            if (gvRes.recordset.length > 0) {
                maGVGoc = gvRes.recordset[0].MaGV;
                tenHLVGoc = gvRes.recordset[0].TenHLV;
            }
        }

        const reqDb = pool.request()
            .input('nhomNgay', sql.VarChar(20), nhomNgay);

        let extraFilters = '';
        if (maGVGoc) {
            reqDb.input('maGVGoc', sql.VarChar(20), maGVGoc);
            extraFilters += ' AND l.MaGV = @maGVGoc';
        }
        if (maCa && maCa !== 'ALL') {
            reqDb.input('maCa', sql.VarChar(20), maCa);
            extraFilters += ' AND lch.MaCa = @maCa';
        }

        const lopRes = await reqDb.query(`
            SELECT
                l.MaLop,
                l.MaKhoaHoc,
                kh.TenKhoaHoc,
                kh.LoaiLop,
                l.NhomNgayHoc,
                l.SiSoHienTai,
                kh.SiSoToiDa,
                l.TrangThaiLop,
                l.MaGV,
                gv.HoTen AS TenHLV,
                c.MaCa,
                c.TenCa,
                CONVERT(VARCHAR(5), c.GioBatDau, 108) AS GioBatDau,
                CONVERT(VARCHAR(5), c.GioKetThuc, 108) AS GioKetThuc
            FROM dbo.LOP_HOC l
            JOIN dbo.KHOA_HOC kh    ON l.MaKhoaHoc = kh.MaKhoaHoc
            JOIN dbo.GIAO_VIEN gv   ON l.MaGV = gv.MaGV
            JOIN dbo.LOP_CA_HOC lch ON l.MaLop = lch.MaLop
            JOIN dbo.CA_HOC c       ON lch.MaCa = c.MaCa
            WHERE l.TrangThaiLop <> N'KetThuc'
              AND (l.NhomNgayHoc = @nhomNgay OR l.NhomNgayHoc = N'LinhHoat')
              ${extraFilters}
            ORDER BY c.GioBatDau, l.MaLop
        `);

        // Đếm số học viên đã ghép bù vào từng (Lớp, Ca) trong đúng ngày đó
        const countMap = {};
        if (meta.ngayBuCol && meta.caBuCol) {
            const cntRes = await pool.request()
                .input('ngayBu', sql.Date, ngay)
                .query(`
                    SELECT
                        ${meta.lopBuCol ? `ISNULL(hb.[${meta.lopBuCol}], '')` : `''`} AS MaLopBu,
                        hb.[${meta.caBuCol}] AS MaCaBu,
                        ${meta.trangThaiCol ? `hb.[${meta.trangThaiCol}]` : `N'DaDuyet'`} AS TrangThai
                    FROM dbo.PHIEU_HOC_BU hb
                    WHERE CAST(hb.[${meta.ngayBuCol}] AS DATE) = @ngayBu
                `);

            for (const r of cntRes.recordset || []) {
                if (normalizeHocBuStatus(r.TrangThai) === 'HUY') continue;
                const k = `${String(r.MaLopBu || '').trim()}__${String(r.MaCaBu || '').trim()}`;
                countMap[k] = (countMap[k] || 0) + 1;
            }
        }

        const list = (lopRes.recordset || []).map(l => {
            const key = `${String(l.MaLop).trim()}__${String(l.MaCa).trim()}`;
            return {
                ...l,
                CungKhoa: maKhoaHoc && String(l.MaKhoaHoc).trim() === String(maKhoaHoc).trim(),
                LaLopGoc: maLopGoc && String(l.MaLop).trim() === String(maLopGoc).trim(),
                SoNguoiGhepBu: countMap[key] || 0
            };
        });

        list.sort((a, b) => Number(b.CungKhoa) - Number(a.CungKhoa));

        res.json({
            ngay,
            nhomNgay,
            hlvPhuTrach: maGVGoc ? { maGV: maGVGoc, tenHLV: tenHLVGoc } : null,
            danhSachLop: list
        });
    } catch (err) {
        console.error('Lỗi gợi ý lớp ghép bù:', err);
        res.status(500).json({ error: err.message });
    }
});

// 16d. Lập phiếu điều phối học bù mới (Kiểm tra bắt buộc cùng 1 HLV)
app.post('/api/hocbu', async (req, res) => {
    const {
        maPhieuDK,
        ngayNghi = null,
        ngayHocBu,
        maCaBu,
        maLopBu = null,
        lyDo = '',
        ghiChu = '',
        cheDo: rawCheDo = 'DA_XEP'
    } = req.body;
    // Nếu là HLV đề xuất học bù -> ép trạng thái chờ Quản lý duyệt (CHO)
    const cheDo = req.user.roleLane === 'hlv' ? 'CHO' : rawCheDo;
    const maTK = req.user.roleLane === 'quanly' ? req.user.maTK : null;

    if (!maPhieuDK || !ngayHocBu || !maCaBu) {
        return res.status(400).json({ error: 'Vui lòng chọn học viên, ngày học bù và ca học bù.' });
    }
    if (cheDo === 'DA_XEP' && !maLopBu) {
        return res.status(400).json({ error: 'Vui lòng chọn lớp ghép bù của đúng HLV phụ trách.' });
    }

    const pool = await poolPromise;
    const meta = await getHocBuMeta(pool);
    const transaction = new sql.Transaction(pool);
    let started = false;

    try {
        await transaction.begin();
        started = true;

        // 1. Lấy thông tin lớp gốc & HLV phụ trách của học viên
        const pdkRes = await new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .query(`
                SELECT p.MaPhieuDK, p.MaHV, p.MaLop, lg.MaGV AS MaGVGoc, gvg.HoTen AS TenHLVGoc
                FROM dbo.PHIEU_DANG_KY p
                LEFT JOIN dbo.LOP_HOC lg    ON p.MaLop = lg.MaLop
                LEFT JOIN dbo.GIAO_VIEN gvg ON lg.MaGV = gvg.MaGV
                WHERE p.MaPhieuDK = @maPhieuDK
            `);

        if (!pdkRes.recordset.length) {
            throw new Error('Không tìm thấy thông tin phiếu đăng ký của học viên.');
        }
        const pdk = pdkRes.recordset[0];

        // Chống IDOR: HLV chỉ được đề xuất học bù cho học viên thuộc lớp mình phụ trách
        if (req.user.roleLane === 'hlv') {
            const sessionMaGV = String(req.user.maGV || '').trim();
            const gvGocCheck = String(pdk.MaGVGoc || '').trim();
            if (!sessionMaGV || !gvGocCheck || gvGocCheck !== sessionMaGV) {
                await transaction.rollback();
                started = false;
                return res.status(403).json({ error: 'Bạn chỉ được đề xuất học bù cho học viên thuộc lớp do mình phụ trách.' });
            }
        }

        // 2. RÀNG BUỘC 1 HLV: Lớp ghép bù bắt buộc phải có cùng MaGV với lớp gốc
        if (maLopBu) {
            const lopBuRes = await new sql.Request(transaction)
                .input('maLopBu', sql.VarChar(20), maLopBu)
                .query(`
                    SELECT l.MaLop, l.MaGV, l.MaKhoaHoc, gv.HoTen AS TenHLV
                    FROM dbo.LOP_HOC l
                    LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
                    WHERE l.MaLop = @maLopBu
                `);
            if (!lopBuRes.recordset.length) {
                throw new Error(`Không tìm thấy lớp ghép bù "${maLopBu}".`);
            }
            const lopBu = lopBuRes.recordset[0];
            const gvGoc = String(pdk.MaGVGoc || '').trim();
            const gvBu = String(lopBu.MaGV || '').trim();
            if (gvGoc && gvBu && gvGoc !== gvBu) {
                throw new Error(`Vi phạm quy chế: Lớp ghép bù (${maLopBu}) phải cùng HLV phụ trách (${pdk.TenHLVGoc || gvGoc}) với học viên.`);
            }
            const khoaGoc = String(pdk.MaKhoaHoc || pdk.MaKhoaHocLop || '').trim();
            const khoaBu = String(lopBu.MaKhoaHoc || '').trim();
            if (khoaGoc && khoaBu && khoaGoc !== khoaBu) {
                throw new Error(`Vi phạm quy chế: Lớp ghép bù (${maLopBu}) phải cùng khóa học (${khoaGoc}) với học viên.`);
            }
        }

        const maQL = await resolveMaQL(transaction, maTK);
        const reqIns = new sql.Request(transaction);
        const colList = [];
        const valList = [];

        let newId = null;
        if (!meta.pkIsIdentity) {
            const maxRes = await new sql.Request(transaction).query(`
                SELECT ISNULL(MAX(TRY_CAST(SUBSTRING([${meta.pkCol}], 4, 10) AS INT)), 0) AS MaxNum
                FROM dbo.PHIEU_HOC_BU
                WHERE [${meta.pkCol}] LIKE 'PHB%'
            `);
            const nextNum = (maxRes.recordset[0].MaxNum || 0) + 1;
            newId = 'PHB' + String(nextNum).padStart(2, '0');
            colList.push(`[${meta.pkCol}]`);
            valList.push('@pk');
            reqIns.input('pk', sql.VarChar(20), newId);
        }

        if (meta.pdkCol) {
            colList.push(`[${meta.pdkCol}]`);
            valList.push('@pdk');
            reqIns.input('pdk', sql.VarChar(20), pdk.MaPhieuDK);
        }
        if (meta.hvCol) {
            colList.push(`[${meta.hvCol}]`);
            valList.push('@hv');
            reqIns.input('hv', sql.VarChar(20), pdk.MaHV);
        }
        if (meta.lopGocCol) {
            colList.push(`[${meta.lopGocCol}]`);
            valList.push('@lopGoc');
            reqIns.input('lopGoc', sql.VarChar(20), pdk.MaLop || null);
        }
        if (meta.ngayNghiCol) {
            colList.push(`[${meta.ngayNghiCol}]`);
            valList.push('@ngayNghi');
            reqIns.input('ngayNghi', sql.Date, ngayNghi || ngayHocBu);
        }
        if (meta.ngayBuCol) {
            colList.push(`[${meta.ngayBuCol}]`);
            valList.push('@ngayBu');
            reqIns.input('ngayBu', sql.Date, ngayHocBu);
        }
        if (meta.caBuCol) {
            colList.push(`[${meta.caBuCol}]`);
            valList.push('@caBu');
            reqIns.input('caBu', sql.VarChar(20), maCaBu);
        }
        if (meta.lopBuCol) {
            colList.push(`[${meta.lopBuCol}]`);
            valList.push('@lopBu');
            reqIns.input('lopBu', sql.VarChar(20), maLopBu || null);
        }
        if (meta.qlCol) {
            colList.push(`[${meta.qlCol}]`);
            valList.push('@ql');
            reqIns.input('ql', sql.VarChar(20), maQL);
        }
        if (meta.lyDoCol) {
            colList.push(`[${meta.lyDoCol}]`);
            valList.push('@lyDo');
            reqIns.input('lyDo', sql.NVarChar(255), (lyDo || ghiChu || 'Xin học bù').trim());
        }
        if (meta.ghiChuCol) {
            const textNote = [lyDo && !meta.lyDoCol ? `Lý do: ${lyDo}` : '', ghiChu].filter(Boolean).join(' | ').trim();
            colList.push(`[${meta.ghiChuCol}]`);
            valList.push('@ghiChu');
            reqIns.input('ghiChu', sql.NVarChar(255), textNote || null);
        }
        if (meta.trangThaiCol) {
            const stVal = cheDo === 'CHO' ? meta.statusMap.CHO : meta.statusMap.DA_XEP;
            colList.push(`[${meta.trangThaiCol}]`);
            valList.push('@trangThai');
            reqIns.input('trangThai', sql.NVarChar(50), stVal);
        }
        if (meta.ngayTaoCol) {
            colList.push(`[${meta.ngayTaoCol}]`);
            valList.push('GETDATE()');
        }
 // Đảm bảo luôn có CaHocBu hợp lệ trước khi INSERT
        let _caHocBuFix =
            req.body.caHocBu ||
            req.body.CaHocBu ||
            req.body.maCaHocBu ||
            req.body.MaCaHocBu ||
            req.body.maCaBu ||
            req.body.maCa ||
            req.body.MaCa ||
            null;

        const _maLopBuFix =
            req.body.maLopHocBu ||
            req.body.MaLopHocBu ||
            req.body.maLopBu ||
            req.body.MaLopBu ||
            req.body.maLopGhep ||
            req.body.MaLopGhep ||
            req.body.maLop ||
            null;

        if (!_caHocBuFix && _maLopBuFix) {
            const _poolTmp = await poolPromise;
            const _lopCaRes = await _poolTmp.request()
                .input('maLopTmp', sql.VarChar(20), _maLopBuFix)
                .query(`SELECT TOP 1 MaCa FROM dbo.LOP_HOC WHERE MaLop = @maLopTmp`);
            if (_lopCaRes.recordset.length > 0) {
                _caHocBuFix = _lopCaRes.recordset[0].MaCa;
            }
        }

        if (!_caHocBuFix) {
            throw new Error('Thiếu thông tin ca học bù (CaHocBu). Vui lòng chọn lớp ghép bù!');
        }

        const _idxCa = colList.findIndex(c => String(c).replace(/[\[\]]/g, '').toLowerCase() === 'cahocbu');
        if (_idxCa === -1) {
            colList.push('CaHocBu');
            valList.push('@caHocBuFix');
        } else {
            valList[_idxCa] = '@caHocBuFix';
        }
        reqIns.input('caHocBuFix', sql.NVarChar(50), String(_caHocBuFix).trim());
        await reqIns.query(`
            INSERT INTO dbo.PHIEU_HOC_BU (${colList.join(', ')})
            VALUES (${valList.join(', ')})
        `);

        await transaction.commit();
        started = false;

        res.json({
            message: cheDo === 'CHO'
                ? `Đã tiếp nhận yêu cầu học bù${newId ? ' (' + newId + ')' : ''} ở trạng thái chờ điều phối!`
                : `Đã lập phiếu điều phối học bù${newId ? ' (' + newId + ')' : ''}: Ngày ${ngayHocBu.split('-').reverse().join('/')} • ${maCaBu} • Lớp ${maLopBu} (HLV ${pdk.TenHLVGoc})!`,
            maPhieuHB: newId
        });
    } catch (err) {
        if (started) {
            try { await transaction.rollback(); } catch {}
        }
        console.error('Lỗi lập phiếu học bù:', err);
        res.status(400).json({ error: err.message });
    }
});

// 16e. Cập nhật điều phối / Xác nhận đã học bù / Hủy (Kiểm tra bắt buộc cùng 1 HLV)
app.put('/api/hocbu/:maPhieuHB', async (req, res) => {
    const { maPhieuHB } = req.params;
    const {
        action = 'DIEU_PHOI',
        ngayHocBu,
        maCaBu,
        maLopBu,
        lyDo,
        ghiChu,
        congBuoi = false,
        maPhieuDK = null,
        maTK = null
    } = req.body;

    const pool = await poolPromise;
    const meta = await getHocBuMeta(pool);
    const transaction = new sql.Transaction(pool);
    let started = false;

    try {
        await transaction.begin();
        started = true;

        const maQL = await resolveMaQL(transaction, maTK);
        const reqUpd = new sql.Request(transaction);
        reqUpd.input('pk', sql.VarChar(30), maPhieuHB);

        const sets = [];
        if (meta.qlCol && maQL) {
            sets.push(`[${meta.qlCol}] = @ql`);
            reqUpd.input('ql', sql.VarChar(20), maQL);
        }

        if (action === 'DIEU_PHOI') {
            if (!ngayHocBu || !maCaBu || !maLopBu) {
                throw new Error('Vui lòng chọn đầy đủ ngày, ca và lớp ghép bù.');
            }

            // Kiểm tra ràng buộc cùng 1 HLV giữa lớp gốc và lớp ghép bù
            const curRes = await new sql.Request(transaction)
                .input('pkCheck', sql.VarChar(30), maPhieuHB)
                .query(`
                    SELECT TOP 1
                        ${meta.lopGocCol ? `hb.[${meta.lopGocCol}]` : `NULL`} AS MaLopGoc,
                        ${meta.pdkCol ? `hb.[${meta.pdkCol}]` : `NULL`} AS MaPhieuDK,
                        ${meta.hvCol ? `hb.[${meta.hvCol}]` : `NULL`} AS MaHV
                    FROM dbo.PHIEU_HOC_BU hb
                    WHERE CAST(hb.[${meta.pkCol}] AS VARCHAR(30)) = @pkCheck
                `);

            let maLopGocCheck = curRes.recordset[0]?.MaLopGoc || null;
            if (!maLopGocCheck && curRes.recordset[0]?.MaPhieuDK) {
                const p = await new sql.Request(transaction)
                    .input('pdkId', sql.VarChar(20), curRes.recordset[0].MaPhieuDK)
                    .query(`SELECT MaLop FROM dbo.PHIEU_DANG_KY WHERE MaPhieuDK = @pdkId`);
                maLopGocCheck = p.recordset[0]?.MaLop || null;
            } else if (!maLopGocCheck && curRes.recordset[0]?.MaHV) {
                const p = await new sql.Request(transaction)
                    .input('hvId', sql.VarChar(20), curRes.recordset[0].MaHV)
                    .query(`SELECT TOP 1 MaLop FROM dbo.PHIEU_DANG_KY WHERE MaHV = @hvId AND TrangThaiDuyet = N'DaDuyet' ORDER BY NgayDangKy DESC`);
                maLopGocCheck = p.recordset[0]?.MaLop || null;
            }

            if (maLopGocCheck) {
                const cmpRes = await new sql.Request(transaction)
                    .input('lopGoc', sql.VarChar(20), maLopGocCheck)
                    .input('lopBu', sql.VarChar(20), maLopBu)
                    .query(`
                        SELECT
                            lg.MaGV AS MaGVGoc, gvg.HoTen AS TenHLVGoc,
                            lb.MaGV AS MaGVBu,  gvb.HoTen AS TenHLVBu
                        FROM dbo.LOP_HOC lg
                        JOIN dbo.GIAO_VIEN gvg ON lg.MaGV = gvg.MaGV
                        JOIN dbo.LOP_HOC lb    ON lb.MaLop = @lopBu
                        JOIN dbo.GIAO_VIEN gvb ON lb.MaGV = gvb.MaGV
                        WHERE lg.MaLop = @lopGoc
                    `);
                if (cmpRes.recordset.length > 0) {
                    const row = cmpRes.recordset[0];
                    if (String(row.MaGVGoc).trim() !== String(row.MaGVBu).trim()) {
                        throw new Error(`Vi phạm quy định: Học viên chỉ được học bù với đúng HLV phụ trách (${row.TenHLVGoc}), không được ghép sang lớp của HLV ${row.TenHLVBu}.`);
                    }
                }
            }

            if (meta.ngayBuCol) {
                sets.push(`[${meta.ngayBuCol}] = @ngayBu`);
                reqUpd.input('ngayBu', sql.Date, ngayHocBu);
            }
            if (meta.caBuCol) {
                sets.push(`[${meta.caBuCol}] = @caBu`);
                reqUpd.input('caBu', sql.VarChar(20), maCaBu);
            }
            if (meta.lopBuCol) {
                sets.push(`[${meta.lopBuCol}] = @lopBu`);
                reqUpd.input('lopBu', sql.VarChar(20), maLopBu);
            }
            if (meta.lyDoCol && lyDo !== undefined) {
                sets.push(`[${meta.lyDoCol}] = @lyDo`);
                reqUpd.input('lyDo', sql.NVarChar(255), lyDo.trim());
            }
            if (meta.ghiChuCol && ghiChu !== undefined) {
                sets.push(`[${meta.ghiChuCol}] = @ghiChu`);
                reqUpd.input('ghiChu', sql.NVarChar(255), ghiChu.trim() || null);
            }
            if (meta.trangThaiCol) {
                sets.push(`[${meta.trangThaiCol}] = @st`);
                reqUpd.input('st', sql.NVarChar(50), meta.statusMap.DA_XEP);
            }
        } else if (action === 'HOAN_THANH') {
            if (meta.trangThaiCol) {
                sets.push(`[${meta.trangThaiCol}] = @st`);
                reqUpd.input('st', sql.NVarChar(50), meta.statusMap.HOAN_THANH);
            }
            if (congBuoi && maPhieuDK) {
                await new sql.Request(transaction)
                    .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
                    .query(`
                        UPDATE p
                        SET SoBuoiDaHoc = CASE
                            WHEN ISNULL(p.SoBuoiDaHoc, 0) < ISNULL(kh.SoBuoiChuan, 15)
                                THEN ISNULL(p.SoBuoiDaHoc, 0) + 1
                            ELSE p.SoBuoiDaHoc
                        END
                        FROM dbo.PHIEU_DANG_KY p
                        JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
                        WHERE p.MaPhieuDK = @maPhieuDK
                    `);
            }
        } else if (action === 'HUY') {
            if (meta.trangThaiCol) {
                sets.push(`[${meta.trangThaiCol}] = @st`);
                reqUpd.input('st', sql.NVarChar(50), meta.statusMap.HUY);
            }
            if (meta.ghiChuCol && ghiChu) {
                sets.push(`[${meta.ghiChuCol}] = @ghiChu`);
                reqUpd.input('ghiChu', sql.NVarChar(255), ghiChu.trim());
            }
        }

        if (sets.length > 0) {
            await reqUpd.query(`
                UPDATE dbo.PHIEU_HOC_BU
                SET ${sets.join(', ')}
                WHERE CAST([${meta.pkCol}] AS VARCHAR(30)) = @pk
            `);
        }

        await transaction.commit();
        started = false;

        const msgMap = {
            DIEU_PHOI: `Đã cập nhật lịch học bù cho phiếu ${maPhieuHB} (${maLopBu} • ${maCaBu})!`,
            HOAN_THANH: congBuoi
                ? `Đã xác nhận hoàn thành buổi học bù (${maPhieuHB}) và cộng +1 buổi vào tiến độ học viên!`
                : `Đã xác nhận hoàn thành buổi học bù (${maPhieuHB})!`,
            HUY: `Đã hủy phiếu học bù ${maPhieuHB}.`
        };
        res.json({ message: msgMap[action] || 'Cập nhật thành công!' });
    } catch (err) {
        if (started) {
            try { await transaction.rollback(); } catch {}
        }
        console.error('Lỗi cập nhật phiếu học bù:', err);
        res.status(400).json({ error: err.message });
    }
});

app.get('/', (req, res) => {
    res.redirect('/login.html');
});
// ==================== KHO DỤNG CỤ & PHÁT QUÀ TẶNG ====================
async function khoRequest(tx) {
    if (tx) return new sql.Request(tx);
    if (typeof getPool === 'function') return (await getPool()).request();
    if (typeof pool !== 'undefined' && pool) return pool.request();
    return new sql.Request();
}

async function khoTransaction() {
    if (typeof getPool === 'function') return new sql.Transaction(await getPool());
    if (typeof pool !== 'undefined' && pool) return new sql.Transaction(pool);
    return new sql.Transaction();
}

// 1. Tổng hợp kho (kèm LoaiDungCu, GiaBan & GiaNhap)
app.get('/api/kho/tonghop', async (req, res) => {
    try {
        const pool = await poolPromise;

        const dcRes = await pool.request().query(`
            SELECT MaDungCu, TenDungCu, DonViTinh, SoLuongTon,
                   ISNULL(LoaiDungCu, N'TangUuDai') AS LoaiDungCu,
                   ISNULL(GiaBan, 0) AS GiaBan,
                   ISNULL(GiaNhap, 0) AS GiaNhap
            FROM dbo.DUNG_CU_KHO
            ORDER BY
                CASE ISNULL(LoaiDungCu, N'TangUuDai')
                    WHEN N'HoTroHocBoi' THEN 1
                    WHEN N'TangUuDai' THEN 2
                    WHEN N'KinhDoanh' THEN 3
                    ELSE 4
                END,
                MaDungCu
        `);

        const pqRes = await pool.request().query(`
            SELECT
                pq.MaPhatQua, pq.MaPhieuDK, pq.MaDungCu, pq.SoLuongPhat,
                pq.NgayPhat, pq.TrangThai, pq.GhiChu,
                dc.TenDungCu, dc.DonViTinh,
                hv.HoTen AS TenHocVien,
                kh.TenKhoaHoc, p.SoLuongNhom,
                ISNULL(ql.HoTen, pq.MaQL) AS TenQL
            FROM dbo.PHAT_QUA_TANG pq
            JOIN dbo.DUNG_CU_KHO dc ON pq.MaDungCu = dc.MaDungCu
            JOIN dbo.PHIEU_DANG_KY p ON pq.MaPhieuDK = p.MaPhieuDK
            JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
            JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
            LEFT JOIN dbo.QUAN_LY ql ON pq.MaQL = ql.MaQL
            ORDER BY pq.MaPhatQua DESC
        `);

        const duDkRes = await pool.request().query(`
            SELECT p.MaPhieuDK, hv.HoTen AS TenHocVien, p.SoLuongNhom, kh.TenKhoaHoc
            FROM dbo.PHIEU_DANG_KY p
            JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
            JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
            WHERE p.TrangThaiDuyet = N'DaDuyet'
              AND (kh.LoaiLop IN (N'TreEm', N'Trẻ em') OR p.MaKhoaHoc LIKE '%_TE%')
              AND ISNULL(p.SoLuongNhom, 1) >= 2
              AND NOT EXISTS (
                  SELECT 1 FROM dbo.PHAT_QUA_TANG pq
                  WHERE pq.MaPhieuDK = p.MaPhieuDK AND pq.TrangThai <> N'Huy'
              )
            ORDER BY p.MaPhieuDK DESC
        `);

        res.json({
            dungCu: dcRes.recordset,
            phatQua: pqRes.recordset,
            phieuDuDieuKien: duDkRes.recordset
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2. Thêm dụng cụ mới (kèm phân loại, giá bán & giá nhập/vốn)
app.post('/api/kho/dungcu', async (req, res) => {
    try {
        const { tenDungCu, donViTinh, soLuongTon, loaiDungCu, giaBan, giaNhap } = req.body;
        const loai = ['HoTroHocBoi', 'TangUuDai', 'KinhDoanh'].includes(loaiDungCu) ? loaiDungCu : 'TangUuDai';
        const gia = loai === 'KinhDoanh' ? Math.max(0, Number(giaBan) || 0) : 0;
        const von = Math.max(0, Number(giaNhap) || 0);

        if (!tenDungCu || !tenDungCu.trim()) {
            return res.status(400).json({ error: 'Vui lòng nhập tên dụng cụ.' });
        }

        const pool = await poolPromise;
        const prefixMap = { HoTroHocBoi: 'DC_HT', TangUuDai: 'DC_QT', KinhDoanh: 'DC_KD' };
        const prefix = prefixMap[loai];

        const maxRes = await pool.request()
            .input('prefix', sql.VarChar(10), `${prefix}%`)
            .query(`SELECT COUNT(*) AS Cnt FROM dbo.DUNG_CU_KHO WHERE MaDungCu LIKE @prefix`);
        let nextNum = Number(maxRes.recordset[0].Cnt) + 1;
        let maMoi = `${prefix}${String(nextNum).padStart(2, '0')}`;

        while (true) {
            const chk = await pool.request()
                .input('ma', sql.VarChar(20), maMoi)
                .query('SELECT 1 FROM dbo.DUNG_CU_KHO WHERE MaDungCu = @ma');
            if (!chk.recordset.length) break;
            nextNum++;
            maMoi = `${prefix}${String(nextNum).padStart(2, '0')}`;
        }

        await pool.request()
            .input('ma', sql.VarChar(20), maMoi)
            .input('ten', sql.NVarChar(150), tenDungCu.trim())
            .input('dv', sql.NVarChar(30), (donViTinh || 'Cái').trim())
            .input('ton', sql.Int, Math.max(0, Number(soLuongTon) || 0))
            .input('loai', sql.NVarChar(30), loai)
            .input('gia', sql.Decimal(18, 0), gia)
            .input('von', sql.Decimal(18, 0), von)
            .query(`
                INSERT INTO dbo.DUNG_CU_KHO (MaDungCu, TenDungCu, DonViTinh, SoLuongTon, LoaiDungCu, GiaBan, GiaNhap)
                VALUES (@ma, @ten, @dv, @ton, @loai, @gia, @von)
            `);

        res.json({ message: `Đã thêm dụng cụ "${tenDungCu.trim()}" (${maMoi}) vào kho!`, maDungCu: maMoi });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// 3. Cập nhật dụng cụ / Nhập kho / Xuất bán nhanh (tự sinh phiếu BanLe để cộng Doanh thu)
app.put('/api/kho/dungcu/:maDungCu', async (req, res) => {
    try {
        const { maDungCu } = req.params;
        const { nhapThem, xuatBan, tenDungCu, donViTinh, soLuongTon, loaiDungCu, giaBan, giaNhap, maQL } = req.body;
        const pool = await poolPromise;

        // Nhập bổ sung tồn kho
        if (nhapThem !== undefined) {
            const sl = Number(nhapThem);
            if (!Number.isInteger(sl) || sl <= 0) {
                return res.status(400).json({ error: 'Số lượng nhập thêm phải là số nguyên dương.' });
            }
            await pool.request()
                .input('ma', sql.VarChar(20), maDungCu)
                .input('sl', sql.Int, sl)
                .query('UPDATE dbo.DUNG_CU_KHO SET SoLuongTon = SoLuongTon + @sl WHERE MaDungCu = @ma');
            return res.json({ message: `Đã nhập thêm ${sl} vào kho cho mã ${maDungCu}.` });
        }

        // Xuất bán nhanh -> Tự tạo PHIEU_XUAT_KHO (BanLe) + CHI_TIET_XUAT_KHO để ghi nhận Doanh thu
        if (xuatBan !== undefined) {
            const sl = Number(xuatBan);
            if (!Number.isInteger(sl) || sl <= 0) {
                return res.status(400).json({ error: 'Số lượng xuất bán phải là số nguyên dương.' });
            }

            const tx = new sql.Transaction(pool);
            let started = false;
            try {
                await tx.begin();
                started = true;

                const curRes = await new sql.Request(tx)
                    .input('ma', sql.VarChar(20), maDungCu)
                    .query(`
                        SELECT TenDungCu, SoLuongTon, ISNULL(GiaBan, 0) AS GiaBan, ISNULL(GiaNhap, 0) AS GiaNhap, LoaiDungCu
                        FROM dbo.DUNG_CU_KHO WITH (UPDLOCK, ROWLOCK)
                        WHERE MaDungCu = @ma
                    `);

                if (!curRes.recordset.length) throw new Error('Không tìm thấy dụng cụ.');
                const item = curRes.recordset[0];
                if (item.SoLuongTon < sl) throw new Error(`Tồn kho không đủ (hiện còn ${item.SoLuongTon}).`);

                const maPX = await sinhMaTiepTheo(tx, 'PHIEU_XUAT_KHO', 'MaPX', 'PX');
                const donGiaXuat = Number(item.GiaBan || 0);
                const giaVon = Number(item.GiaNhap || 0);
                const thanhTien = sl * donGiaXuat;

                await new sql.Request(tx)
                    .input('MaPX', sql.VarChar(20), maPX)
                    .input('MaQL', sql.VarChar(20), maQL || 'QL01')
                    .input('TongTien', sql.Decimal(18, 0), thanhTien)
                    .input('GhiChu', sql.NVarChar(255), `Xuất bán nhanh tại quầy: ${item.TenDungCu}`)
                    .query(`
                        INSERT INTO dbo.PHIEU_XUAT_KHO (MaPX, NgayXuat, MaQL, LoaiXuat, MaPDK, TongTien, GhiChu)
                        VALUES (@MaPX, GETDATE(), @MaQL, 'BanLe', NULL, @TongTien, @GhiChu)
                    `);

                await new sql.Request(tx)
                    .input('MaPX', sql.VarChar(20), maPX)
                    .input('MaDungCu', sql.VarChar(20), maDungCu)
                    .input('SoLuong', sql.Int, sl)
                    .input('DonGiaXuat', sql.Decimal(18, 0), donGiaXuat)
                    .input('GiaVon', sql.Decimal(18, 0), giaVon)
                    .query(`
                        INSERT INTO dbo.CHI_TIET_XUAT_KHO (MaPX, MaDungCu, SoLuong, DonGiaXuat, GiaVon)
                        VALUES (@MaPX, @MaDungCu, @SoLuong, @DonGiaXuat, @GiaVon)
                    `);

                // Nếu CSDL không có Trigger trừ kho trên CHI_TIET_XUAT_KHO thì tự trừ tay
                const trgRes = await new sql.Request(tx).query(`
                    SELECT COUNT(*) AS Cnt FROM sys.triggers
                    WHERE parent_id = OBJECT_ID('dbo.CHI_TIET_XUAT_KHO') AND is_disabled = 0
                `);
                if (Number(trgRes.recordset[0]?.Cnt || 0) === 0) {
                    await new sql.Request(tx)
                        .input('ma', sql.VarChar(20), maDungCu)
                        .input('sl', sql.Int, sl)
                        .query('UPDATE dbo.DUNG_CU_KHO SET SoLuongTon = SoLuongTon - @sl WHERE MaDungCu = @ma');
                }

                await tx.commit();
                started = false;
                return res.json({
                    message: `Đã lập phiếu xuất bán ${maPX} (${sl} "${item.TenDungCu}"). Doanh thu bán lẻ: +${thanhTien.toLocaleString('vi-VN')} đ.`
                });
            } catch (txErr) {
                if (started) try { await tx.rollback(); } catch {}
                return res.status(400).json({ error: txErr.message });
            }
        }

        // Sửa thông tin dụng cụ
        if (!tenDungCu || !tenDungCu.trim()) {
            return res.status(400).json({ error: 'Vui lòng nhập tên dụng cụ.' });
        }
        const ton = Number(soLuongTon);
        if (Number.isNaN(ton) || ton < 0) {
            return res.status(400).json({ error: 'Số lượng tồn kho không hợp lệ.' });
        }

        const hasLoai = ['HoTroHocBoi', 'TangUuDai', 'KinhDoanh'].includes(loaiDungCu);
        const loaiParam = hasLoai ? loaiDungCu : null;
        const giaParam = (giaBan !== undefined && giaBan !== null && giaBan !== '')
            ? Math.max(0, Number(giaBan) || 0)
            : null;
        const vonParam = (giaNhap !== undefined && giaNhap !== null && giaNhap !== '')
            ? Math.max(0, Number(giaNhap) || 0)
            : null;

        await pool.request()
            .input('ma', sql.VarChar(20), maDungCu)
            .input('ten', sql.NVarChar(150), tenDungCu.trim())
            .input('dv', sql.NVarChar(30), (donViTinh || 'Cái').trim())
            .input('ton', sql.Int, ton)
            .input('loai', sql.NVarChar(30), loaiParam)
            .input('gia', sql.Decimal(18, 0), giaParam)
            .input('von', sql.Decimal(18, 0), vonParam)
            .query(`
                UPDATE dbo.DUNG_CU_KHO
                SET TenDungCu  = @ten,
                    DonViTinh  = @dv,
                    SoLuongTon = @ton,
                    LoaiDungCu = ISNULL(@loai, LoaiDungCu),
                    GiaBan     = CASE
                                     WHEN ISNULL(@loai, LoaiDungCu) = N'KinhDoanh' THEN ISNULL(@gia, GiaBan)
                                     ELSE 0
                                 END,
                    GiaNhap    = ISNULL(@von, GiaNhap)
                WHERE MaDungCu = @ma
            `);

        res.json({ message: `Đã cập nhật dụng cụ ${maDungCu}.` });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});



// 4. Lập phiếu phát quà tặng ưu đãi (Trigger TRG_PHAT_QUA_TANG_TONKHO tự trừ kho khi TrangThai = 'DaPhat')
app.post('/api/kho/phatqua', async (req, res) => {
    const { maPhieuDK, maDungCu, soLuongPhat, trangThai, ghiChu, maQL } = req.body;
    const sl = Number(soLuongPhat) || 1;
    const tt = trangThai === 'DaPhat' ? 'DaPhat' : 'ChoNhan';

    if (!maPhieuDK || !maDungCu) {
        return res.status(400).json({ error: 'Vui lòng chọn phiếu đăng ký và dụng cụ quà tặng.' });
    }
    if (sl <= 0) {
        return res.status(400).json({ error: 'Số lượng phát phải lớn hơn 0.' });
    }

    const pool = await poolPromise;
    const transaction = new sql.Transaction(pool);
    let started = false;

    try {
        await transaction.begin();
        started = true;

        const pdkRes = await new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .query(`
                SELECT p.TrangThaiDuyet, ISNULL(p.SoLuongNhom, 1) AS SoLuongNhom,
                       kh.LoaiLop, p.MaKhoaHoc
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
                WHERE p.MaPhieuDK = @maPhieuDK
            `);

        if (!pdkRes.recordset.length) {
            throw new Error(`Không tìm thấy phiếu đăng ký ${maPhieuDK}.`);
        }
        const pdk = pdkRes.recordset[0];
        const laTreEm = ['TreEm', 'Trẻ em'].includes(pdk.LoaiLop) || String(pdk.MaKhoaHoc).includes('_TE');
        if (pdk.TrangThaiDuyet !== 'DaDuyet') {
            throw new Error('Chỉ được phát quà cho phiếu đăng ký đã ở trạng thái Đã duyệt.');
        }
        if (!laTreEm || pdk.SoLuongNhom < 2) {
            throw new Error('Phiếu không thuộc diện ưu đãi quà tặng (chỉ áp dụng nhóm Trẻ em từ 2 HV trở lên).');
        }

        const dupRes = await new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .query(`
                SELECT COUNT(*) AS Cnt
                FROM dbo.PHAT_QUA_TANG
                WHERE MaPhieuDK = @maPhieuDK AND TrangThai <> N'Huy'
            `);
        if (dupRes.recordset[0].Cnt > 0) {
            throw new Error(`Phiếu ${maPhieuDK} đã có phiếu phát quà đang hiệu lực.`);
        }

        const dcRes = await new sql.Request(transaction)
            .input('maDungCu', sql.VarChar(20), maDungCu)
            .query(`
                SELECT TenDungCu, SoLuongTon
                FROM dbo.DUNG_CU_KHO
                WHERE MaDungCu = @maDungCu
            `);

        if (!dcRes.recordset.length) {
            throw new Error(`Không tìm thấy dụng cụ ${maDungCu}.`);
        }
        if (tt === 'DaPhat' && dcRes.recordset[0].SoLuongTon < sl) {
            throw new Error(`Tồn kho "${dcRes.recordset[0].TenDungCu}" chỉ còn ${dcRes.recordset[0].SoLuongTon}, không đủ để phát ${sl}.`);
        }

        // Không UPDATE DUNG_CU_KHO tại đây vì Trigger TRG_PHAT_QUA_TANG_TONKHO tự trừ kho khi TrangThai = 'DaPhat'
        await new sql.Request(transaction)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .input('maDungCu', sql.VarChar(20), maDungCu)
            .input('maQL', sql.VarChar(20), maQL || 'QL01')
            .input('soLuongPhat', sql.Int, sl)
            .input('trangThai', sql.NVarChar(30), tt)
            .input('ghiChu', sql.NVarChar(255), (ghiChu || '').trim())
            .query(`
                INSERT INTO dbo.PHAT_QUA_TANG (MaPhieuDK, MaDungCu, MaQL, SoLuongPhat, NgayPhat, TrangThai, GhiChu)
                VALUES (@maPhieuDK, @maDungCu, @maQL, @soLuongPhat, GETDATE(), @trangThai, @ghiChu)
            `);

        await transaction.commit();
        started = false;

        const msg = tt === 'DaPhat'
            ? `Đã phát ngay ${sl} "${dcRes.recordset[0].TenDungCu}" cho ${maPhieuDK} (Trigger đã tự động trừ tồn kho).`
            : `Đã lập phiếu Chờ nhận ${sl} "${dcRes.recordset[0].TenDungCu}" cho ${maPhieuDK} (tồn kho sẽ tự trừ khi xác nhận Đã phát).`;
        res.json({ message: msg });
    } catch (err) {
        if (started) {
            try { await transaction.rollback(); } catch {}
        }
        res.status(400).json({ error: err.message });
    }
});

// 5. Cập nhật trạng thái hoặc hủy phiếu phát quà (Trigger tự trừ kho khi -> DaPhat và tự hoàn kho khi DaPhat -> Huy)
app.put('/api/kho/phatqua/:maPhatQua/trangthai', async (req, res) => {
    const maPhatQua = Number(req.params.maPhatQua);
    const { trangThaiMoi, ghiChu } = req.body;

    if (!['ChoNhan', 'DaPhat', 'Huy'].includes(trangThaiMoi)) {
        return res.status(400).json({ error: 'Trạng thái phiếu quà không hợp lệ.' });
    }

    const pool = await poolPromise;
    const transaction = new sql.Transaction(pool);
    let started = false;

    try {
        await transaction.begin();
        started = true;

        const curRes = await new sql.Request(transaction)
            .input('maPhatQua', sql.Int, maPhatQua)
            .query(`
                SELECT pq.MaPhatQua, pq.MaDungCu, pq.SoLuongPhat, pq.TrangThai, pq.GhiChu,
                       dc.TenDungCu, dc.SoLuongTon
                FROM dbo.PHAT_QUA_TANG pq WITH (UPDLOCK, ROWLOCK)
                JOIN dbo.DUNG_CU_KHO dc ON pq.MaDungCu = dc.MaDungCu
                WHERE pq.MaPhatQua = @maPhatQua
            `);

        if (!curRes.recordset.length) {
            throw new Error(`Không tìm thấy phiếu phát quà #${maPhatQua}.`);
        }
        const cur = curRes.recordset[0];
        if (cur.TrangThai === 'Huy') {
            throw new Error('Phiếu đã bị hủy trước đó, không thể cập nhật lại.');
        }
        if (cur.TrangThai === trangThaiMoi) {
            throw new Error('Phiếu đang ở trạng thái này.');
        }
        if (cur.TrangThai === 'ChoNhan' && trangThaiMoi === 'DaPhat' && cur.SoLuongTon < cur.SoLuongPhat) {
            throw new Error(`Tồn kho "${cur.TenDungCu}" chỉ còn ${cur.SoLuongTon}, không đủ để xác nhận phát ${cur.SoLuongPhat}.`);
        }

        // Chỉ UPDATE TrangThai — Trigger TRG_PHAT_QUA_TANG_TONKHO tự động trừ/hoàn kho
        await new sql.Request(transaction)
            .input('maPhatQua', sql.Int, maPhatQua)
            .input('trangThaiMoi', sql.NVarChar(30), trangThaiMoi)
            .input('ghiChu', sql.NVarChar(255), ghiChu !== undefined ? ghiChu.trim() : cur.GhiChu)
            .query(`
                UPDATE dbo.PHAT_QUA_TANG
                SET TrangThai = @trangThaiMoi, GhiChu = @ghiChu
                WHERE MaPhatQua = @maPhatQua
            `);

        await transaction.commit();
        started = false;

        let msg = `Đã cập nhật phiếu #${maPhatQua}.`;
        if (cur.TrangThai === 'ChoNhan' && trangThaiMoi === 'DaPhat') {
            msg = `Đã xác nhận phát quà phiếu #${maPhatQua} (Trigger đã tự động trừ ${cur.SoLuongPhat} sản phẩm khỏi kho).`;
        } else if (cur.TrangThai === 'DaPhat' && trangThaiMoi === 'Huy') {
            msg = `Đã hủy phiếu #${maPhatQua} (Trigger đã tự động hoàn lại ${cur.SoLuongPhat} sản phẩm vào kho).`;
        } else if (cur.TrangThai === 'ChoNhan' && trangThaiMoi === 'Huy') {
            msg = `Đã hủy phiếu chờ nhận #${maPhatQua} (chưa phát quà nên tồn kho giữ nguyên).`;
        }
        res.json({ message: msg });
    } catch (err) {
        if (started) {
            try { await transaction.rollback(); } catch {}
        }
        res.status(400).json({ error: err.message });
    }
});
// ==================== QUẢN LÝ HỌC VIÊN, TÀI KHOẢN & TỐT NGHIỆP ====================

// 1. Lấy tổng hợp hồ sơ học viên, tiến độ học, kết quả đánh giá HLV và danh sách tài khoản
app.get('/api/hocvien-totnghiep/tonghop', async (req, res) => {
    try {
        const pool = await poolPromise;

        const hvRes = await pool.request().query(`
            SELECT
                hv.MaHV, hv.MaTK, hv.HoTen, hv.NamSinh, hv.SoDienThoai, hv.TinhTrangSucKhoe,
                tk.TenDangNhap, tk.TrangThai AS TrangThaiTK,
                p.MaPhieuDK, p.MaKhoaHoc, kh.TenKhoaHoc, ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
                p.MaLop, gv.HoTen AS TenHLV,
                ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
                p.TrangThaiDuyet, p.TrangThaiKhoaHoc,
                p.DanhGiaHLV, p.NhanXetHLV, p.NgayTotNghiep, p.GhiChuQuanLy
            FROM dbo.HOC_VIEN hv
            LEFT JOIN dbo.TAI_KHOAN tk ON hv.MaTK = tk.MaTK
            LEFT JOIN dbo.PHIEU_DANG_KY p ON hv.MaHV = p.MaHV AND p.TrangThaiDuyet = N'DaDuyet'
            LEFT JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
            LEFT JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
            LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
            ORDER BY
                CASE p.TrangThaiKhoaHoc
                    WHEN N'ChoDanhGia' THEN 1
                    WHEN N'HocBoSung' THEN 2
                    WHEN N'DangHoc' THEN 3
                    WHEN N'DaTotNghiep' THEN 4
                    ELSE 5
                END,
                hv.MaHV
        `);

        let taiKhoan = [];
        try {
            const tkRes = await pool.request().query(`
                SELECT
                    tk.MaTK, tk.TenDangNhap, tk.VaiTro, tk.TrangThai,
                    COALESCE(hvAgg.HoTenHV, gvAgg.HoTenGV, qlAgg.HoTenQL, tk.TenDangNhap) AS HoTenLienKet,
                    COALESCE(hvAgg.MaHVList, gvAgg.MaGVList, qlAgg.MaQLList, N'') AS MaDoiTuong
                FROM dbo.TAI_KHOAN tk
                OUTER APPLY (
                    SELECT
                        STRING_AGG(CAST(hv.HoTen AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY hv.MaHV) AS HoTenHV,
                        STRING_AGG(CAST(hv.MaHV AS NVARCHAR(MAX)), N', ')  WITHIN GROUP (ORDER BY hv.MaHV) AS MaHVList
                    FROM dbo.HOC_VIEN hv
                    WHERE hv.MaTK = tk.MaTK
                ) hvAgg
                OUTER APPLY (
                    SELECT
                        STRING_AGG(CAST(gv.HoTen AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY gv.MaGV) AS HoTenGV,
                        STRING_AGG(CAST(gv.MaGV AS NVARCHAR(MAX)), N', ')  WITHIN GROUP (ORDER BY gv.MaGV) AS MaGVList
                    FROM dbo.GIAO_VIEN gv
                    WHERE gv.MaTK = tk.MaTK
                ) gvAgg
                OUTER APPLY (
                    SELECT
                        STRING_AGG(CAST(ql.HoTen AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY ql.MaQL) AS HoTenQL,
                        STRING_AGG(CAST(ql.MaQL AS NVARCHAR(MAX)), N', ')  WITHIN GROUP (ORDER BY ql.MaQL) AS MaQLList
                    FROM dbo.QUAN_LY ql
                    WHERE ql.MaTK = tk.MaTK
                ) qlAgg
                ORDER BY
                    CASE tk.VaiTro WHEN N'QuanLy' THEN 1 WHEN N'HLV' THEN 2 WHEN N'GiaoVien' THEN 2 ELSE 3 END,
                    tk.MaTK
            `);
            taiKhoan = tkRes.recordset;
        } catch {
            const tkFallback = await pool.request().query(`
                SELECT
                    tk.MaTK, tk.TenDangNhap, tk.VaiTro, tk.TrangThai,
                    ISNULL(hvAgg.HoTenHV, tk.TenDangNhap) AS HoTenLienKet,
                    ISNULL(hvAgg.MaHVList, N'') AS MaDoiTuong
                FROM dbo.TAI_KHOAN tk
                OUTER APPLY (
                    SELECT
                        STRING_AGG(CAST(hv.HoTen AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY hv.MaHV) AS HoTenHV,
                        STRING_AGG(CAST(hv.MaHV AS NVARCHAR(MAX)), N', ')  WITHIN GROUP (ORDER BY hv.MaHV) AS MaHVList
                    FROM dbo.HOC_VIEN hv
                    WHERE hv.MaTK = tk.MaTK
                ) hvAgg
                ORDER BY tk.MaTK
            `);
            taiKhoan = tkFallback.recordset;
        }

        res.json({
            hocVien: hvRes.recordset,
            taiKhoan
        });
    } catch (err) {
        console.error('Lỗi tải dữ liệu học viên & tốt nghiệp:', err);
        res.status(500).json({ error: err.message });
    }
});

// 2. Cập nhật trạng thái tài khoản (HoatDong / Khoa)
app.put('/api/taikhoan/:maTK/trangthai', async (req, res) => {
    try {
        const { maTK } = req.params;
        const { trangThai } = req.body;

        if (!['HoatDong', 'Khoa'].includes(trangThai)) {
            return res.status(400).json({ error: 'Trạng thái tài khoản chỉ chấp nhận HoatDong hoặc Khoa.' });
        }

        const pool = await poolPromise;
        const tkRes = await pool.request()
            .input('maTK', sql.VarChar(20), maTK)
            .query('SELECT MaTK, TenDangNhap, VaiTro, TrangThai FROM dbo.TAI_KHOAN WHERE MaTK = @maTK');

        if (!tkRes.recordset.length) {
            return res.status(404).json({ error: `Không tìm thấy tài khoản ${maTK}.` });
        }

        const tk = tkRes.recordset[0];
        // Chống khóa mất tài khoản Quản lý duy nhất đang hoạt động
        if (tk.VaiTro === 'QuanLy' && trangThai === 'Khoa') {
            const cntRes = await pool.request().query(`
                SELECT COUNT(*) AS Cnt FROM dbo.TAI_KHOAN
                WHERE VaiTro = N'QuanLy' AND TrangThai = N'HoatDong'
            `);
            if (cntRes.recordset[0].Cnt <= 1) {
                return res.status(400).json({ error: 'Không thể khóa tài khoản Quản lý đang hoạt động duy nhất của hệ thống.' });
            }
        }

        await pool.request()
            .input('maTK', sql.VarChar(20), maTK)
            .input('trangThai', sql.NVarChar(20), trangThai)
            .query('UPDATE dbo.TAI_KHOAN SET TrangThai = @trangThai WHERE MaTK = @maTK');

        if (trangThai === 'Khoa') {
            revokeSessionsByMaTK(maTK);
        }

        res.json({
            message: trangThai === 'Khoa'
                ? `Đã khóa tài khoản "${tk.TenDangNhap}" (${maTK}).`
                : `Đã mở khóa tài khoản "${tk.TenDangNhap}" (${maTK}).`
        });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// 3. Ghi nhận / cập nhật kết quả đánh giá từ HLV (Dat / ChuaDat) và nhận xét
app.put('/api/hocvien-totnghiep/:maPhieuDK/danhgia-hlv', async (req, res) => {
    try {
        const { maPhieuDK } = req.params;
        const { danhGiaHLV, nhanXetHLV, soBuoiDaHoc } = req.body;

        if (!['Dat', 'ChuaDat'].includes(danhGiaHLV)) {
            return res.status(400).json({ error: 'Kết quả đánh giá của HLV phải là Dat hoặc ChuaDat.' });
        }

        const pool = await poolPromise;
        const pdkRes = await pool.request()
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .query(`
                SELECT MaPhieuDK, TrangThaiDuyet, TrangThaiKhoaHoc, SoBuoiDaHoc
                FROM dbo.PHIEU_DANG_KY
                WHERE MaPhieuDK = @maPhieuDK
            `);

        if (!pdkRes.recordset.length) {
            return res.status(404).json({ error: `Không tìm thấy phiếu đăng ký ${maPhieuDK}.` });
        }
        const pdk = pdkRes.recordset[0];
        if (pdk.TrangThaiDuyet !== 'DaDuyet') {
            return res.status(400).json({ error: 'Chỉ ghi nhận đánh giá cho phiếu đã được duyệt.' });
        }
        if (pdk.TrangThaiKhoaHoc === 'DaTotNghiep') {
            return res.status(400).json({ error: 'Học viên đã tốt nghiệp, không thể sửa đánh giá.' });
        }

        const buoiMoi = soBuoiDaHoc !== undefined && !Number.isNaN(Number(soBuoiDaHoc)) && Number(soBuoiDaHoc) >= 0
            ? Number(soBuoiDaHoc)
            : pdk.SoBuoiDaHoc;

        await pool.request()
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .input('danhGiaHLV', sql.NVarChar(20), danhGiaHLV)
            .input('nhanXetHLV', sql.NVarChar(255), (nhanXetHLV || '').trim().slice(0, 255))
            .input('soBuoiDaHoc', sql.Int, buoiMoi)
            .query(`
                UPDATE dbo.PHIEU_DANG_KY
                SET DanhGiaHLV = @danhGiaHLV,
                    NhanXetHLV = @nhanXetHLV,
                    SoBuoiDaHoc = @soBuoiDaHoc,
                    TrangThaiKhoaHoc = N'ChoDanhGia'
                WHERE MaPhieuDK = @maPhieuDK
            `);

        res.json({
            message: `Đã ghi nhận đánh giá của HLV (${danhGiaHLV === 'Dat' ? 'Đạt chuẩn đầu ra' : 'Chưa đạt'}) cho phiếu ${maPhieuDK}.`
        });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// 4. Quản lý chốt tốt nghiệp hoặc chuyển học bổ sung miễn phí căn cứ đánh giá của HLV
app.put('/api/hocvien-totnghiep/:maPhieuDK/quyetdinh', async (req, res) => {
    try {
        const { maPhieuDK } = req.params;
        const { hanhDong, ghiChu } = req.body; // 'DaTotNghiep' | 'HocBoSung'

        if (!['DaTotNghiep', 'HocBoSung'].includes(hanhDong)) {
            return res.status(400).json({ error: 'Hành động không hợp lệ.' });
        }

        const pool = await poolPromise;
        const pdkRes = await pool.request()
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .query(`
                SELECT MaPhieuDK, TrangThaiDuyet, TrangThaiKhoaHoc, DanhGiaHLV, GhiChuQuanLy
                FROM dbo.PHIEU_DANG_KY
                WHERE MaPhieuDK = @maPhieuDK
            `);

        if (!pdkRes.recordset.length) {
            return res.status(404).json({ error: `Không tìm thấy phiếu ${maPhieuDK}.` });
        }

        const pdk = pdkRes.recordset[0];
        if (pdk.TrangThaiDuyet !== 'DaDuyet') {
            return res.status(400).json({ error: 'Phiếu đăng ký chưa ở trạng thái Đã duyệt.' });
        }

        if (hanhDong === 'DaTotNghiep') {
            if (pdk.DanhGiaHLV !== 'Dat') {
                return res.status(400).json({ error: 'Chỉ được chốt tốt nghiệp khi HLV đã đánh giá Đạt (Dat).' });
            }
            const note = (ghiChu && ghiChu.trim()) ? `Chốt tốt nghiệp: ${ghiChu.trim()}` : 'Đã chốt tốt nghiệp đạt chuẩn đầu ra';
            await pool.request()
                .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
                .input('note', sql.NVarChar(200), note)
                .query(`
                    UPDATE dbo.PHIEU_DANG_KY
                    SET TrangThaiKhoaHoc = N'DaTotNghiep',
                        NgayTotNghiep = CAST(GETDATE() AS DATE),
                        GhiChuQuanLy = LEFT(
                            CASE WHEN GhiChuQuanLy IS NULL OR LTRIM(RTRIM(GhiChuQuanLy)) = N''
                                 THEN @note ELSE GhiChuQuanLy + N' | ' + @note END,
                            255
                        )
                    WHERE MaPhieuDK = @maPhieuDK
                `);

            // Tự động cấp Chứng nhận tốt nghiệp điện tử (idempotent) + đánh dấu 5/5 kỹ năng đạt
            let chungNhan = null;
            try {
                const certRes = await issueCertificateIfGraduated(pool, maPhieuDK, req.user?.maTK || 'TK_QL01');
                if (certRes && certRes.chungNhan) chungNhan = certRes.chungNhan;
            } catch (certErr) {
                console.error('Cảnh báo tự cấp chứng nhận khi chốt tốt nghiệp:', certErr.message);
            }

            return res.json({
                message: chungNhan
                    ? `Đã chốt tốt nghiệp thành công cho phiếu ${maPhieuDK} và tự động cấp chứng nhận ${chungNhan.MaChungNhan}!`
                    : `Đã chốt tốt nghiệp thành công cho phiếu ${maPhieuDK}!`,
                chungNhan
            });
        }

        // Chuyển học bổ sung miễn phí
        if (pdk.DanhGiaHLV !== 'ChuaDat') {
            return res.status(400).json({ error: 'Chỉ chuyển học bổ sung miễn phí khi HLV đánh giá Chưa đạt (ChuaDat).' });
        }
        const noteBS = (ghiChu && ghiChu.trim())
            ? `Học bổ sung miễn phí: ${ghiChu.trim()}`
            : 'Chuyển học bổ sung miễn phí đến khi biết bơi (0đ học phí phát sinh)';

        await pool.request()
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .input('note', sql.NVarChar(200), noteBS)
            .query(`
                UPDATE dbo.PHIEU_DANG_KY
                SET TrangThaiKhoaHoc = N'HocBoSung',
                    NgayTotNghiep = NULL,
                    GhiChuQuanLy = LEFT(
                        CASE WHEN GhiChuQuanLy IS NULL OR LTRIM(RTRIM(GhiChuQuanLy)) = N''
                             THEN @note ELSE GhiChuQuanLy + N' | ' + @note END,
                        255
                    )
                WHERE MaPhieuDK = @maPhieuDK
            `);

        res.json({ message: `Đã chuyển phiếu ${maPhieuDK} sang chế độ Học bổ sung miễn phí!` });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// ==================== API DASHBOARD HỌC VIÊN ====================
app.get('/api/hocvien/dashboard', async (req, res) => {
    try {
        const pool = await poolPromise;
        const sessionMaTK = req.user.maTK;
        const sessionUsername = req.user.username;
        const reqMaHV = String(req.query.maHV || '').trim();
        const reqUsername = String(req.query.username || '').trim();

        // Chống IDOR: không cho phép truyền username của tài khoản khác
        if (reqUsername && reqUsername !== sessionUsername) {
            return res.status(403).json({ error: 'Bạn không có quyền xem bảng điều khiển của tài khoản khác.' });
        }

        // Lấy danh sách MaHV thuộc đúng tài khoản đang đăng nhập
        const hvThuocTK = await getStudentIdsForMaTK(pool, sessionMaTK);
        let maHV = '';
        if (reqMaHV) {
            if (!hvThuocTK.includes(reqMaHV)) {
                return res.status(403).json({ error: 'Mã học viên yêu cầu không thuộc tài khoản đang đăng nhập.' });
            }
            maHV = reqMaHV;
        } else {
            maHV = hvThuocTK[0] || '';
        }

        // 2. Lấy danh sách hồ sơ các bé thuộc tài khoản & hồ sơ học viên đang chọn
        const dsHvRes = await pool.request()
            .input('maTK', sql.VarChar(20), sessionMaTK)
            .query(`
                SELECT MaHV, HoTen, NamSinh, SoDienThoai, TinhTrangSucKhoe, TenDangNhap
                FROM dbo.HOC_VIEN
                WHERE MaTK = @maTK
                ORDER BY MaHV
            `);
        const dsHocVien = dsHvRes.recordset || [];
        let hocVien = null;
        if (maHV) {
            const hvRes = await pool.request()
                .input('maHV', sql.VarChar(20), maHV)
                .query('SELECT TOP 1 * FROM dbo.HOC_VIEN WHERE MaHV = @maHV');
            hocVien = hvRes.recordset[0] || null;
        }

        // 3. Lấy danh mục khóa học & lớp học để ghép thông tin (không trả DonGiaHLV nội bộ)
        const khRes = await pool.request().query(`
            SELECT MaKhoaHoc, TenKhoaHoc, CapDo, LoaiLop, HocPhiNiemyet, SoBuoiChuan, SiSoToiDa, MoTaNoiDung
            FROM dbo.KHOA_HOC
            ORDER BY MaKhoaHoc
        `);
        const tatCaKhoaHoc = khRes.recordset;
        const khMap = {};
        tatCaKhoaHoc.forEach(kh => { khMap[kh.MaKhoaHoc] = kh; });

        const stripInternalFields = (obj) => {
            if (!obj || typeof obj !== 'object') return obj;
            const copy = { ...obj };
            delete copy.DonGiaHLV;
            delete copy.DonGiaHLVChot;
            return copy;
        };

        const lopMap = {};
        try {
            const lopRes = await pool.request().query('SELECT * FROM dbo.LOP_HOC');
            lopRes.recordset.forEach(l => { lopMap[l.MaLop] = l; });
        } catch {}

        // 4. Lấy danh sách khóa học từ PHIEU_DANG_KY + tự kiểm tra bảng xếp lớp thực tế (nếu có)
        let khoaHocCuaToi = [];
        if (maHV) {
            const pdkRes = await pool.request()
                .input('maHV', sql.VarChar(20), maHV)
                .query(`
                    SELECT
                        MaPhieuDK, MaHV, MaKhoaHoc, MaLop, MaQL,
                        MaCaMongMuon, NgayMongMuon, SoLuongNhom, HocPhiThucThu,
                        NgayDangKy, TrangThaiDuyet, GhiChuQuanLy, SoBuoiDaHoc,
                        ISNULL(TrangThaiKhoaHoc, N'DangHoc') AS TrangThaiKhoaHoc,
                        DanhGiaHLV, NhanXetHLV, NgayTotNghiep, NgayDuyet, KenhDangKy
                    FROM dbo.PHIEU_DANG_KY
                    WHERE MaHV = @maHV
                    ORDER BY MaPhieuDK DESC
                `);

            khoaHocCuaToi = pdkRes.recordset.map(p => {
                const maLop = p.MaLop || p.MaLopChinhThuc || p.MaLopDeXuat || '';
                const lop = lopMap[maLop] || {};
                const maKH = p.MaKhoaHoc || lop.MaKhoaHoc || '';
                return stripInternalFields({
                    ...(khMap[maKH] || {}),
                    ...lop,
                    ...p,
                    MaKhoaHoc: maKH,
                    MaLop: maLop
                });
            });

            // Kiểm tra thêm bảng xếp lớp/chi tiết lớp (trường hợp HV được xếp thẳng vào lớp)
            const extraTables = [
                'CHI_TIET_LOP', 'CHI_TIET_LOP_HOC', 'HOC_VIEN_LOP',
                'DANG_KY_HOC', 'DANG_KY_LOP', 'LOP_HOC_VIEN'
            ];
            for (const tbl of extraTables) {
                const chk = await pool.request().query(`
                    SELECT OBJECT_ID('dbo.${tbl}', 'U') AS ObjId,
                           COL_LENGTH('dbo.${tbl}', 'MaHV') AS HasHV,
                           COL_LENGTH('dbo.${tbl}', 'MaLop') AS HasLop
                `);
                const r = chk.recordset[0];
                if (r && r.ObjId && r.HasHV && r.HasLop) {
                    const enrRes = await pool.request()
                        .input('maHV', sql.VarChar(20), maHV)
                        .query(`SELECT * FROM dbo.${tbl} WHERE MaHV = @maHV`);
                    enrRes.recordset.forEach((row, idx) => {
                        const maLop = row.MaLop || '';
                        const lop = lopMap[maLop] || {};
                        const maKH = row.MaKhoaHoc || lop.MaKhoaHoc || '';
                        const daCo = khoaHocCuaToi.some(
                            x => (maLop && x.MaLop === maLop) || (maKH && x.MaKhoaHoc === maKH && x.TrangThaiDuyet === 'DaDuyet')
                        );
                        if (!daCo && (maLop || maKH)) {
                            khoaHocCuaToi.push({
                                ...(khMap[maKH] || {}),
                                ...lop,
                                ...row,
                                MaPhieuDK: row.MaPhieuDK || row.MaDK || `${maLop}-${idx + 1}`,
                                MaKhoaHoc: maKH,
                                MaLop: maLop,
                                TrangThaiDuyet: 'DaDuyet'
                            });
                        }
                    });
                }
            }

            // Trường hợp dự phòng nếu HOC_VIEN có cột MaLop trực tiếp
            if (hocVien && hocVien.MaLop && !khoaHocCuaToi.some(x => x.MaLop === hocVien.MaLop)) {
                const lop = lopMap[hocVien.MaLop] || {};
                const maKH = lop.MaKhoaHoc || '';
                khoaHocCuaToi.push({
                    ...(khMap[maKH] || {}),
                    ...lop,
                    MaPhieuDK: hocVien.MaLop,
                    MaKhoaHoc: maKH,
                    MaLop: hocVien.MaLop,
                    TrangThaiDuyet: 'DaDuyet'
                });
            }
        }

        // 5. Lọc ra các khóa học khác (chưa đăng ký hoặc phiếu cũ đã bị hủy/từ chối)
        const maDaDangKy = new Set(
            khoaHocCuaToi
                .filter(p => !['TuChoi', 'DaHuy', 'Huy'].includes(p.TrangThaiDuyet))
                .map(p => p.MaKhoaHoc)
        );
        const khoaHocChuaDangKy = tatCaKhoaHoc.filter(kh => !maDaDangKy.has(kh.MaKhoaHoc));

        res.json({
            maHV: maHV || null,
            hocVien,
            dsHocVien,
            khoaHocCuaToi: khoaHocCuaToi.map(stripInternalFields),
            khoaHocChuaDangKy,
            tatCaKhoaHoc
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==================== API HỒ SƠ & ĐỔI MẬT KHẨU HỌC VIÊN ====================
app.put('/api/hocvien/ho-so', async (req, res) => {
    try {
        const sessionMaTK = req.user.maTK;
        const sessionUsername = req.user.username;
        const maHVInput = String(req.body.maHV || req.body.MaHV || '').trim();
        const maTKInput = String(req.body.maTK || req.body.MaTK || '').trim();
        const usernameInput = String(req.body.username || req.body.tenDangNhap || '').trim();
        const hoTen = String(req.body.hoTen ?? req.body.HoTen ?? '').trim();
        const soDienThoai = String(req.body.soDienThoai ?? req.body.SoDienThoai ?? req.body.sdt ?? '').trim();
        const namSinhRaw = req.body.namSinh ?? req.body.NamSinh;
        const tinhTrangSucKhoe = String(req.body.tinhTrangSucKhoe ?? req.body.TinhTrangSucKhoe ?? req.body.sucKhoe ?? 'Bình thường').trim();

        // Chống IDOR: không cho phép sửa hồ sơ của tài khoản khác
        if ((maTKInput && maTKInput !== sessionMaTK) || (usernameInput && usernameInput !== sessionUsername)) {
            return res.status(403).json({ error: 'Bạn không có quyền cập nhật hồ sơ của tài khoản khác.' });
        }
        if (!hoTen || hoTen.length < 2) {
            return res.status(400).json({ error: 'Vui lòng nhập đầy đủ họ và tên học viên.' });
        }
        if (!/^0\d{8,10}$/.test(soDienThoai)) {
            return res.status(400).json({ error: 'Số điện thoại không hợp lệ (bắt đầu bằng 0 và gồm 9–11 chữ số).' });
        }
        const parsedNamSinh = Number(namSinhRaw);
        const maxYear = new Date().getFullYear();
        if (!Number.isInteger(parsedNamSinh) || parsedNamSinh < 1940 || parsedNamSinh > maxYear) {
            return res.status(400).json({ error: `Năm sinh không hợp lệ (từ 1940 đến ${maxYear}).` });
        }

        const pool = await poolPromise;
        const hvThuocTK = await getStudentIdsForMaTK(pool, sessionMaTK);
        let targetMaHV = '';
        if (maHVInput) {
            if (!hvThuocTK.includes(maHVInput)) {
                return res.status(403).json({ error: 'Mã học viên không thuộc tài khoản đang đăng nhập.' });
            }
            targetMaHV = maHVInput;
        } else {
            targetMaHV = hvThuocTK[0] || '';
        }

        if (!targetMaHV) {
            return res.status(404).json({ error: 'Không tìm thấy hồ sơ học viên để cập nhật.' });
        }

        const updRes = await pool.request()
            .input('maHV', sql.VarChar(20), targetMaHV)
            .input('maTK', sql.VarChar(20), sessionMaTK)
            .input('hoTen', sql.NVarChar(100), hoTen)
            .input('soDienThoai', sql.VarChar(15), soDienThoai)
            .input('namSinh', sql.Int, parsedNamSinh)
            .input('tinhTrangSucKhoe', sql.NVarChar(255), tinhTrangSucKhoe || 'Bình thường')
            .query(`
                UPDATE dbo.HOC_VIEN
                SET HoTen = @hoTen,
                    SoDienThoai = @soDienThoai,
                    NamSinh = @namSinh,
                    TinhTrangSucKhoe = @tinhTrangSucKhoe
                WHERE MaHV = @maHV AND MaTK = @maTK
            `);

        if (!updRes.rowsAffected || updRes.rowsAffected[0] === 0) {
            return res.status(404).json({ error: `Không tìm thấy hồ sơ học viên "${targetMaHV}".` });
        }

        res.json({
            message: 'Cập nhật hồ sơ học viên thành công!',
            hocVien: {
                MaHV: targetMaHV,
                HoTen: hoTen,
                SoDienThoai: soDienThoai,
                NamSinh: parsedNamSinh,
                TinhTrangSucKhoe: tinhTrangSucKhoe || 'Bình thường'
            }
        });
    } catch (err) {
        console.error('Lỗi cập nhật hồ sơ học viên:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/hocvien/doi-mat-khau', async (req, res) => {
    try {
        const sessionMaTK = req.user.maTK;
        const sessionUsername = req.user.username;
        const maTKInput = String(req.body.maTK || req.body.MaTK || '').trim();
        const usernameInput = String(req.body.username || req.body.tenDangNhap || '').trim();
        const matKhauCu = req.body.matKhauCu ?? req.body.oldPassword ?? '';
        const matKhauMoi = req.body.matKhauMoi ?? req.body.newPassword ?? '';

        // Chống IDOR: tuyệt đối không cho đổi mật khẩu tài khoản khác
        if ((maTKInput && maTKInput !== sessionMaTK) || (usernameInput && usernameInput !== sessionUsername)) {
            return res.status(403).json({ error: 'Bạn không có quyền đổi mật khẩu của tài khoản khác.' });
        }

        const oldPass = String(matKhauCu);
        const newPass = String(matKhauMoi);

        if (!oldPass || !newPass) {
            return res.status(400).json({ error: 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.' });
        }
        if (newPass.length < 6) {
            return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
        }
        if (newPass === oldPass) {
            return res.status(400).json({ error: 'Mật khẩu mới phải khác mật khẩu hiện tại.' });
        }

        const pool = await poolPromise;
        const tkRes = await pool.request()
            .input('maTK', sql.VarChar(20), sessionMaTK)
            .query(`
                SELECT TOP 1 MaTK, TenDangNhap, MatKhau, VaiTro
                FROM dbo.TAI_KHOAN
                WHERE MaTK = @maTK
            `);

        if (tkRes.recordset.length === 0) {
            return res.status(404).json({ error: 'Không tìm thấy tài khoản học viên.' });
        }

        const tk = tkRes.recordset[0];
        if (String(tk.MatKhau) !== oldPass) {
            return res.status(400).json({ error: 'Mật khẩu hiện tại không đúng!' });
        }

        await pool.request()
            .input('maTK', sql.VarChar(20), sessionMaTK)
            .input('matKhauMoi', sql.VarChar(255), newPass)
            .query(`UPDATE dbo.TAI_KHOAN SET MatKhau = @matKhauMoi WHERE MaTK = @maTK`);

        res.json({ message: 'Đổi mật khẩu tài khoản học viên thành công!' });
    } catch (err) {
        console.error('Lỗi đổi mật khẩu học viên:', err);
        res.status(500).json({ error: err.message });
    }
});

async function sinhMaTiepTheo(tx, bang, cotMa, tienTo) {
  const rs = await new sql.Request(tx).query(`
    SELECT TOP 1 ${cotMa} AS MaCuoi
    FROM ${bang} WITH (UPDLOCK, HOLDLOCK)
    WHERE ${cotMa} LIKE '${tienTo}%'
    ORDER BY LEN(${cotMa}) DESC, ${cotMa} DESC
  `);
  if (!rs.recordset.length) return `${tienTo}01`;
  const so = parseInt(String(rs.recordset[0].MaCuoi).replace(tienTo, ''), 10) || 0;
  return `${tienTo}${String(so + 1).padStart(2, '0')}`;
}
// Lấy danh sách Khóa học và Lớp học đang mở (kèm tên HLV, ca học, sĩ số) cho Đăng ký trực tiếp
app.get('/api/quanly/danhmuc-dktt', async (req, res) => {
  try {
    const pool = await poolPromise;
    const [kh, lop] = await Promise.all([
      pool.request().query(`SELECT * FROM dbo.KHOA_HOC ORDER BY MaKhoaHoc`),
      pool.request().query(`
        SELECT
          l.MaLop,
          l.MaKhoaHoc,
          l.NhomNgayHoc,
          ISNULL(l.SiSoHienTai, 0) AS SiSoHienTai,
          ISNULL(kh.SiSoToiDa, 0) AS SiSoToiDa,
          l.TrangThaiLop,
          gv.HoTen AS TenHLV,
          STRING_AGG(
            c.MaCa + N' (' + CONVERT(VARCHAR(5), c.GioBatDau, 108) + N'-' + CONVERT(VARCHAR(5), c.GioKetThuc, 108) + N')',
            N', '
          ) WITHIN GROUP (ORDER BY c.GioBatDau) AS DanhSachCa
        FROM dbo.LOP_HOC l
        JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
        LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
        LEFT JOIN dbo.LOP_CA_HOC lch ON l.MaLop = lch.MaLop
        LEFT JOIN dbo.CA_HOC c ON lch.MaCa = c.MaCa
        WHERE l.TrangThaiLop = N'DangMo'
          AND ISNULL(l.SiSoHienTai, 0) < ISNULL(kh.SiSoToiDa, 999)
        GROUP BY l.MaLop, l.MaKhoaHoc, l.NhomNgayHoc, l.SiSoHienTai, kh.SiSoToiDa, l.TrangThaiLop, gv.HoTen
        ORDER BY l.MaKhoaHoc, l.MaLop
      `)
    ]);
    res.json({ khoaHoc: kh.recordset, lopHoc: lop.recordset });
  } catch (err) {
    console.error('Lỗi lấy danh mục đăng ký trực tiếp:', err);
    res.status(500).json({ error: err.message });
  }
});



// 1. Lấy danh sách dụng cụ & lịch sử phiếu nhập / xuất gần nhất
app.get('/api/quanly/kho/tonghop', async (req, res) => {
  try {
    const [dc, nhap, xuat] = await Promise.all([
      pool.request().query(`SELECT * FROM DUNG_CU_KHO ORDER BY MaDungCu`),
      pool.request().query(`
        SELECT TOP 30 pn.*,
               (SELECT COUNT(*) FROM CHI_TIET_NHAP_KHO ct WHERE ct.MaPN = pn.MaPN) AS SoMatHang
        FROM PHIEU_NHAP_KHO pn
        ORDER BY pn.NgayNhap DESC, pn.MaPN DESC
      `),
      pool.request().query(`
        SELECT TOP 30 px.*,
               (SELECT COUNT(*) FROM CHI_TIET_XUAT_KHO ct WHERE ct.MaPX = px.MaPX) AS SoMatHang
        FROM PHIEU_XUAT_KHO px
        ORDER BY px.NgayXuat DESC, px.MaPX DESC
      `)
    ]);
    res.json({ dungCu: dc.recordset, phieuNhap: nhap.recordset, phieuXuat: xuat.recordset });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
// 1b. Lấy lịch sử phiếu NHẬP KHO kèm chi tiết từng dụng cụ (phục vụ bảng lịch sử & in phiếu nhập)
app.get('/api/quanly/kho/lichsu-nhap', async (req, res) => {
  try {
    const dbPool = await poolPromise;
    const [nhapRes, ctRes] = await Promise.all([
      dbPool.request().query(`
        SELECT TOP 50 pn.MaPN, pn.NgayNhap, pn.MaQL, pn.NhaCungCap,
               ISNULL(pn.TongTien, 0) AS TongTien, ISNULL(pn.GhiChu, N'') AS GhiChu
        FROM dbo.PHIEU_NHAP_KHO pn
        ORDER BY pn.NgayNhap DESC, pn.MaPN DESC
      `),
      dbPool.request().query(`
        SELECT ct.MaPN, ct.MaDungCu, ct.SoLuong, ISNULL(ct.DonGiaNhap, 0) AS DonGiaNhap,
               dc.TenDungCu, ISNULL(dc.DonViTinh, N'Cái') AS DonViTinh
        FROM dbo.CHI_TIET_NHAP_KHO ct
        LEFT JOIN dbo.DUNG_CU_KHO dc ON ct.MaDungCu = dc.MaDungCu
        ORDER BY ct.MaPN DESC, ct.MaDungCu ASC
      `)
    ]);

    const ctMap = new Map();
    for (const row of ctRes.recordset) {
      const key = String(row.MaPN || '').trim();
      if (!ctMap.has(key)) ctMap.set(key, []);
      ctMap.get(key).push({
        MaDungCu: row.MaDungCu,
        TenDungCu: row.TenDungCu || row.MaDungCu,
        DonViTinh: row.DonViTinh || 'Cái',
        SoLuong: Number(row.SoLuong || 0),
        DonGiaNhap: Number(row.DonGiaNhap || 0)
      });
    }

    const data = nhapRes.recordset.map(pn => ({
      ...pn,
      Items: ctMap.get(String(pn.MaPN || '').trim()) || []
    }));

    res.json(data);
  } catch (err) {
    console.error('Lỗi GET /api/quanly/kho/lichsu-nhap:', err);
    res.status(500).json({ error: 'Không thể tải lịch sử phiếu nhập kho.' });
  }
});
// 2. Lập phiếu NHẬP KHO (tự cập nhật GiaNhap + kiểm tra Trigger cộng tồn)
app.post('/api/quanly/kho/nhap', async (req, res) => {
  const { maQL, nhaCungCap, ghiChu, chiTiet } = req.body;
  if (!Array.isArray(chiTiet) || chiTiet.length === 0) {
    return res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 dụng cụ nhập kho.' });
  }

  const dbPool = await poolPromise;
  const tx = new sql.Transaction(dbPool);
  let started = false;
  try {
    await tx.begin();
    started = true;
    const maPN = await sinhMaTiepTheo(tx, 'PHIEU_NHAP_KHO', 'MaPN', 'PN');
    const tongTien = chiTiet.reduce((s, i) => s + Number(i.soLuong) * Number(i.donGiaNhap), 0);

    await new sql.Request(tx)
      .input('MaPN', sql.VarChar(20), maPN)
      .input('MaQL', sql.VarChar(20), maQL || 'QL01')
      .input('NhaCungCap', sql.NVarChar(150), nhaCungCap || 'Nhà cung cấp')
      .input('TongTien', sql.Decimal(18, 0), tongTien)
      .input('GhiChu', sql.NVarChar(255), ghiChu || '')
      .query(`
        INSERT INTO PHIEU_NHAP_KHO (MaPN, NgayNhap, MaQL, NhaCungCap, TongTien, GhiChu)
        VALUES (@MaPN, GETDATE(), @MaQL, @NhaCungCap, @TongTien, @GhiChu)
      `);

    const trgRes = await new sql.Request(tx).query(`
      SELECT COUNT(*) AS Cnt FROM sys.triggers
      WHERE parent_id = OBJECT_ID('dbo.CHI_TIET_NHAP_KHO') AND is_disabled = 0
    `);
    const coTriggerNhap = Number(trgRes.recordset[0]?.Cnt || 0) > 0;

    for (const item of chiTiet) {
      const maDC = item.maDungCu || item.maDC;
      const sl = Number(item.soLuong);
      const giaNhap = Math.max(0, Number(item.donGiaNhap) || 0);

      await new sql.Request(tx)
        .input('MaPN', sql.VarChar(20), maPN)
        .input('MaDungCu', sql.VarChar(20), maDC)
        .input('SoLuong', sql.Int, sl)
        .input('DonGiaNhap', sql.Decimal(18, 0), giaNhap)
        .query(`
          INSERT INTO CHI_TIET_NHAP_KHO (MaPN, MaDungCu, SoLuong, DonGiaNhap)
          VALUES (@MaPN, @MaDungCu, @SoLuong, @DonGiaNhap)
        `);

      // Cập nhật giá nhập mới nhất (và cộng tồn nếu máy không có Trigger)
      await new sql.Request(tx)
        .input('MaDungCu', sql.VarChar(20), maDC)
        .input('SoLuong', sql.Int, sl)
        .input('GiaNhap', sql.Decimal(18, 0), giaNhap)
        .input('CongTon', sql.Int, coTriggerNhap ? 0 : sl)
        .query(`
          UPDATE dbo.DUNG_CU_KHO
          SET SoLuongTon = SoLuongTon + @CongTon,
              GiaNhap    = CASE WHEN @GiaNhap > 0 THEN @GiaNhap ELSE GiaNhap END
          WHERE MaDungCu = @MaDungCu
        `);
    }

    await tx.commit();
    started = false;
    res.json({ success: true, maPN, message: `Đã lập phiếu nhập ${maPN} thành công!` });
  } catch (err) {
    if (started) try { await tx.rollback(); } catch {}
    res.status(400).json({ error: err.message });
  }
});

// 3. Lập phiếu XUẤT KHO: BanLe / TangUuDai / HaoHut (lưu cứng GiaVon & tự kiểm tra Trigger)
app.post('/api/quanly/kho/xuat', async (req, res) => {
  const { maQL, loaiXuat, maPDK, ghiChu, chiTiet } = req.body;
  if (!['BanLe', 'TangUuDai', 'HaoHut'].includes(loaiXuat)) {
    return res.status(400).json({ error: 'Loại xuất không hợp lệ.' });
  }
  if (req.user?.roleLane === 'letan' && loaiXuat === 'HaoHut') {
    return res.status(403).json({ error: 'Tài khoản Lễ tân chỉ được xuất bán lẻ hoặc phát quà tại quầy, không được ghi nhận hao hụt kho.' });
  }
  if (!Array.isArray(chiTiet) || chiTiet.length === 0) {
    return res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 dụng cụ xuất kho.' });
  }
  if (loaiXuat === 'HaoHut' && (!ghiChu || !ghiChu.trim())) {
    return res.status(400).json({ error: 'Với phiếu Hao hụt, vui lòng nhập rõ lý do (rách mũ, trầy kính, hỏng phao, mất kiểm kê...).' });
  }

  const dbPool = await poolPromise;
  const tx = new sql.Transaction(dbPool);
  let started = false;
  try {
    await tx.begin();
    started = true;

    const maPX = await sinhMaTiepTheo(tx, 'PHIEU_XUAT_KHO', 'MaPX', 'PX');

    // Chụp giá vốn (GiaNhap) & kiểm tra tồn kho thực tế từng món
    const danhSachChuan = [];
    for (const i of chiTiet) {
      const maDC = i.maDungCu || i.maDC;
      const sl = Number(i.soLuong);
      const dcRes = await new sql.Request(tx)
        .input('MaDC', sql.VarChar(20), maDC)
        .query(`
          SELECT TenDungCu, SoLuongTon, ISNULL(GiaNhap, 0) AS GiaNhap, ISNULL(GiaBan, 0) AS GiaBan
          FROM dbo.DUNG_CU_KHO WITH (UPDLOCK, ROWLOCK)
          WHERE MaDungCu = @MaDC
        `);
      if (!dcRes.recordset.length) throw new Error(`Không tìm thấy dụng cụ ${maDC}.`);
      const dc = dcRes.recordset[0];
      if (dc.SoLuongTon < sl) {
        throw new Error(`Dụng cụ "${dc.TenDungCu}" chỉ còn tồn ${dc.SoLuongTon}, không đủ xuất ${sl}.`);
      }

      danhSachChuan.push({
        maDungCu: maDC,
        soLuong: sl,
        donGiaXuat: loaiXuat === 'BanLe' ? (Number(i.donGiaXuat) || Number(dc.GiaBan || 0)) : 0,
        giaVon: Number(dc.GiaNhap || 0)
      });
    }

    const tongTien = danhSachChuan.reduce((s, i) => s + i.soLuong * i.donGiaXuat, 0);
    const tongVon = danhSachChuan.reduce((s, i) => s + i.soLuong * i.giaVon, 0);

    await new sql.Request(tx)
      .input('MaPX', sql.VarChar(20), maPX)
      .input('MaQL', sql.VarChar(20), maQL || 'QL01')
      .input('LoaiXuat', sql.VarChar(30), loaiXuat)
      .input('MaPDK', sql.VarChar(20), maPDK || null)
      .input('TongTien', sql.Decimal(18, 0), tongTien)
      .input('GhiChu', sql.NVarChar(255), (ghiChu || '').trim())
      .query(`
        INSERT INTO PHIEU_XUAT_KHO (MaPX, NgayXuat, MaQL, LoaiXuat, MaPDK, TongTien, GhiChu)
        VALUES (@MaPX, GETDATE(), @MaQL, @LoaiXuat, @MaPDK, @TongTien, @GhiChu)
      `);

    const trgRes = await new sql.Request(tx).query(`
      SELECT COUNT(*) AS Cnt FROM sys.triggers
      WHERE parent_id = OBJECT_ID('dbo.CHI_TIET_XUAT_KHO') AND is_disabled = 0
    `);
    const coTriggerXuat = Number(trgRes.recordset[0]?.Cnt || 0) > 0;

    for (const item of danhSachChuan) {
      await new sql.Request(tx)
        .input('MaPX', sql.VarChar(20), maPX)
        .input('MaDungCu', sql.VarChar(20), item.maDungCu)
        .input('SoLuong', sql.Int, item.soLuong)
        .input('DonGiaXuat', sql.Decimal(18, 0), item.donGiaXuat)
        .input('GiaVon', sql.Decimal(18, 0), item.giaVon)
        .query(`
          INSERT INTO CHI_TIET_XUAT_KHO (MaPX, MaDungCu, SoLuong, DonGiaXuat, GiaVon)
          VALUES (@MaPX, @MaDungCu, @SoLuong, @DonGiaXuat, @GiaVon)
        `);

      if (!coTriggerXuat) {
        await new sql.Request(tx)
          .input('MaDungCu', sql.VarChar(20), item.maDungCu)
          .input('SoLuong', sql.Int, item.soLuong)
          .query(`UPDATE dbo.DUNG_CU_KHO SET SoLuongTon = SoLuongTon - @SoLuong WHERE MaDungCu = @MaDungCu`);
      }
    }

    await tx.commit();
    started = false;

    const nhanLoai = loaiXuat === 'BanLe'
      ? `Bán lẻ — Doanh thu: +${tongTien.toLocaleString('vi-VN')} đ`
      : (loaiXuat === 'TangUuDai'
        ? `Quà tặng Marketing — Chi phí vốn: ${tongVon.toLocaleString('vi-VN')} đ`
        : `Hao hụt kho — Tổn thất vốn: ${tongVon.toLocaleString('vi-VN')} đ`);

    res.json({ success: true, maPX, tongTien, tongVon, message: `Đã lập phiếu xuất ${maPX} (${nhanLoai})!` });
  } catch (err) {
    if (started) try { await tx.rollback(); } catch {}
    res.status(400).json({ error: err.message });
  }
});

// 1. Tra cứu SĐT để kiểm tra tài khoản phụ huynh & hồ sơ các bé hiện có
app.get('/api/quanly/tra-cuu-sdt', async (req, res) => {
  const { sdt } = req.query;
  if (!sdt) return res.json({ tonTai: false, danhSachBe: [] });
  try {
    const tk = await pool.request()
      .input('SDT', sql.VarChar(20), sdt.trim())
      .query(`SELECT MaTK, TenDangNhap, VaiTro, TrangThai FROM TAI_KHOAN WHERE TenDangNhap = @SDT`);

    const hv = await pool.request()
      .input('SDT', sql.VarChar(20), sdt.trim())
      .query(`
        SELECT MaHV, MaTK, HoTen, NamSinh, SoDienThoai, TinhTrangSucKhoe
        FROM HOC_VIEN
        WHERE SoDienThoai = @SDT OR TenDangNhap = @SDT
      `);

    res.json({
      tonTai: tk.recordset.length > 0,
      taiKhoan: tk.recordset[0] || null,
      danhSachBe: hv.recordset
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Lưu Đăng ký trực tiếp tại quầy (1 Tài khoản phụ huynh - N Hồ sơ bé)
app.post('/api/quanly/dangky-tructiep', async (req, res) => {
  const { sdt, matKhauMacDinh, maQL, ghiChuChung, maCaMacDinh, danhSachDangKy } = req.body;
  if (!sdt || !Array.isArray(danhSachDangKy) || danhSachDangKy.length === 0) {
    return res.status(400).json({ error: 'Thiếu SĐT phụ huynh hoặc danh sách học viên đăng ký.' });
  }

  const tx = new sql.Transaction(pool);
  let started = false;
  try {
    await tx.begin();
    started = true;

    // B0: Gom đếm số học viên đăng ký mới theo từng lớp & chặn vượt sĩ số tối đa
    const demTheoLop = {};
    for (const dk of danhSachDangKy) {
      const maLopClean = (dk.maLop && dk.maLop.trim()) ? dk.maLop.trim() : null;
      if (maLopClean) {
        demTheoLop[maLopClean] = (demTheoLop[maLopClean] || 0) + 1;
      }
    }

    for (const [maLopCheck, soNguoiMoi] of Object.entries(demTheoLop)) {
      const chkLop = await new sql.Request(tx)
        .input('MaLop', sql.VarChar(20), maLopCheck)
        .query(`
          SELECT
            l.MaLop,
            l.TrangThaiLop,
            kh.TenKhoaHoc,
            kh.SiSoToiDa,
            (
              SELECT COUNT(*)
              FROM dbo.PHIEU_DANG_KY p
              WHERE p.MaLop = l.MaLop
                AND p.TrangThaiDuyet = N'DaDuyet'
                AND ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') <> N'DaTotNghiep'
            ) AS SiSoThucTe
          FROM dbo.LOP_HOC l
          JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
          WHERE l.MaLop = @MaLop
        `);

      if (!chkLop.recordset.length) {
        throw new Error(`Không tìm thấy lớp học ${maLopCheck}.`);
      }

      const info = chkLop.recordset[0];
      const siSoThucTe = Number(info.SiSoThucTe || 0);
      const siSoToiDa = Number(info.SiSoToiDa || 0);
      const conTrong = Math.max(0, siSoToiDa - siSoThucTe);

      if (info.TrangThaiLop === 'KetThuc') {
        throw new Error(`Lớp ${maLopCheck} đã kết thúc, không thể xếp thêm học viên.`);
      }
      if (siSoToiDa > 0 && siSoThucTe + soNguoiMoi > siSoToiDa) {
        throw new Error(
          conTrong === 0
            ? `Lớp ${maLopCheck} (${info.TenKhoaHoc}) đã đủ sĩ số (${siSoThucTe}/${siSoToiDa}), không thể đăng ký thêm.`
            : `Lớp ${maLopCheck} (${info.TenKhoaHoc}) chỉ còn trống ${conTrong}/${siSoToiDa} chỗ, không thể xếp cùng lúc ${soNguoiMoi} học viên.`
        );
      }
    }

    const tenDN = sdt.trim();
    const matKhau = (matKhauMacDinh || '123456').trim();

    // B1: Kiểm tra tài khoản, nếu chưa có thì sinh MaTK mới
    const checkTK = await new sql.Request(tx)
      .input('TenDN', sql.VarChar(50), tenDN)
      .query(`SELECT MaTK, TenDangNhap FROM TAI_KHOAN WHERE TenDangNhap = @TenDN`);

    let maTK = checkTK.recordset[0]?.MaTK || null;
    let laTaiKhoanMoi = false;

    if (!maTK) {
      maTK = await sinhMaTiepTheo(tx, 'TAI_KHOAN', 'MaTK', 'TK_HV');
      await new sql.Request(tx)
        .input('MaTK', sql.VarChar(20), maTK)
        .input('TenDN', sql.VarChar(50), tenDN)
        .input('MatKhau', sql.VarChar(100), matKhau)
        .query(`
          INSERT INTO TAI_KHOAN (MaTK, TenDangNhap, MatKhau, VaiTro, TrangThai)
          VALUES (@MaTK, @TenDN, @MatKhau, 'HocVien', 'HoatDong')
        `);
      laTaiKhoanMoi = true;
    }

    // B2 & B3: Thêm hồ sơ từng học viên + lập phiếu đăng ký đã duyệt ngay
    const ketQua = [];
    const demTheoKhoa = {};
    for (const dk of danhSachDangKy) {
      demTheoKhoa[dk.maKH] = (demTheoKhoa[dk.maKH] || 0) + 1;
    }

    for (const dk of danhSachDangKy) {
      let maHV = dk.maHV;
      if (!maHV) {
        maHV = await sinhMaTiepTheo(tx, 'HOC_VIEN', 'MaHV', 'HV');
        await new sql.Request(tx)
          .input('MaHV', sql.VarChar(20), maHV)
          .input('MaTK', sql.VarChar(20), maTK)
          .input('HoTen', sql.NVarChar(100), dk.hoTen)
          .input('NamSinh', sql.Int, Number(dk.namSinh))
          .input('SDT', sql.VarChar(20), tenDN)
          .input('SucKhoe', sql.NVarChar(200), dk.sucKhoe || 'Bình thường')
          .input('TenDN', sql.VarChar(50), tenDN)
          .query(`
            INSERT INTO HOC_VIEN (MaHV, MaTK, HoTen, NamSinh, SoDienThoai, TinhTrangSucKhoe, TenDangNhap)
            VALUES (@MaHV, @MaTK, @HoTen, @NamSinh, @SDT, @SucKhoe, @TenDN)
          `);
      }

      const maLopClean = (dk.maLop && dk.maLop.trim()) ? dk.maLop.trim() : null;

      // Lấy SiSoToiDa, LoaiLop, HocPhiNiemyet từ KHOA_HOC để chặn vượt sĩ số & chặn giảm nhầm 100.000đ/HV cho khóa không phải Trẻ em
      const khInfoRes = await new sql.Request(tx)
        .input('MaKH', sql.VarChar(20), dk.maKH)
        .query(`SELECT TenKhoaHoc, LoaiLop, SiSoToiDa, HocPhiNiemyet FROM dbo.KHOA_HOC WHERE MaKhoaHoc = @MaKH`);
      const khInfo = khInfoRes.recordset[0];
      if (!khInfo) {
        throw new Error(`Không tìm thấy khóa học ${dk.maKH}.`);
      }

      const siSoToiDaKH = Number(khInfo.SiSoToiDa || 0);
      const soLuongCungKhoa = demTheoKhoa[dk.maKH] || 1;
      if (siSoToiDaKH > 0 && soLuongCungKhoa > siSoToiDaKH) {
        throw new Error(`Khóa học "${khInfo.TenKhoaHoc}" có sĩ số tối đa ${siSoToiDaKH} học viên, không thể đăng ký nhóm ${soLuongCungKhoa} học viên.`);
      }
      const soLuongNhom = soLuongCungKhoa;

      const hocPhiNiemYet = Number(khInfo.HocPhiNiemyet || 0);
      const laKhoaTreEm = ['Trẻ em', 'TreEm'].includes(String(khInfo.LoaiLop || '').trim());
      const maSuKienItem = String(dk.maSuKien || req.body.maSuKien || '').trim();

      // Kiểm tra sự kiện (UPDLOCK, HOLDLOCK) & tính học phí chuẩn server (tự xét ChoPhepCongDon)
      const evCalc = await validateAndCalculateEvent(tx, {
        maSuKien: maSuKienItem,
        khoaHoc: { MaKhoaHoc: dk.maKH, LoaiLop: khInfo.LoaiLop, HocPhiNiemyet: hocPhiNiemYet },
        laKhoaTreEm,
        soLuongNhom,
        lockSlot: Boolean(maSuKienItem)
      });
      const hocPhiThucThuFinal = evCalc.hocPhiThucThu;
      const suKienApDung = evCalc.suKien;

      // Nếu đăng ký tại quầy (DaDuyet ngay) có sự kiện -> tăng suất ngay trong cùng Transaction
      if (suKienApDung) {
        const updSlot = await new sql.Request(tx)
          .input('maSuKien', sql.VarChar(20), suKienApDung.MaSuKien)
          .query(`
            UPDATE dbo.SU_KIEN_UU_DAI
            SET SoSuatDaDung = SoSuatDaDung + 1
            WHERE MaSuKien = @maSuKien AND SoSuatDaDung < SoSuatToiDa
          `);
        if (!updSlot.rowsAffected || updSlot.rowsAffected[0] === 0) {
          throw new Error(`Sự kiện "${suKienApDung.TenSuKien}" vừa hết suất ưu đãi.`);
        }
      }

      // Lấy NhomNgayHoc từ LOP_HOC để điền vào NgayMongMuon (tránh lỗi NOT NULL)
      const lopInfo = await new sql.Request(tx)
        .input('MaLop', sql.VarChar(20), maLopClean)
        .query(`SELECT NhomNgayHoc FROM LOP_HOC WHERE MaLop = @MaLop`);
      const ngayMongMuon = lopInfo.recordset[0]?.NhomNgayHoc || '2-4-6';

      const maPhieuDK = await sinhMaTiepTheo(tx, 'PHIEU_DANG_KY', 'MaPhieuDK', 'PDK');
      const hasEvCol = await hasSuKienTables(tx);
      const insDkttReq = new sql.Request(tx)
        .input('MaPhieuDK', sql.VarChar(20), maPhieuDK)
        .input('MaHV', sql.VarChar(20), maHV)
        .input('MaKhoaHoc', sql.VarChar(20), dk.maKH)
        .input('MaLop', sql.VarChar(20), maLopClean)
        .input('MaQL', sql.VarChar(20), maQL || 'QL01')
        .input('MaCaMongMuon', sql.VarChar(20), dk.maCa || maCaMacDinh || 'CA01')
        .input('NgayMongMuon', sql.VarChar(50), ngayMongMuon)
        .input('SoLuongNhom', sql.Int, soLuongNhom)
        .input('HocPhiThucThu', sql.Decimal(18, 0), hocPhiThucThuFinal)
        .input('GhiChuQuanLy', sql.NVarChar(255), `[Tại quầy] ${suKienApDung ? `[SK:${suKienApDung.MaSuKien}] ` : ''}${ghiChuChung || ''}`.trim().slice(0, 255));

      if (hasEvCol) {
        insDkttReq.input('MaSuKien', sql.VarChar(20), suKienApDung ? suKienApDung.MaSuKien : null);
        await insDkttReq.query(`
          INSERT INTO PHIEU_DANG_KY
            (MaPhieuDK, MaHV, MaKhoaHoc, MaLop, MaQL, MaCaMongMuon, NgayMongMuon,
             SoLuongNhom, HocPhiThucThu, NgayDangKy, TrangThaiDuyet, TrangThaiKhoaHoc, GhiChuQuanLy, SoBuoiDaHoc, MaSuKien)
          VALUES
            (@MaPhieuDK, @MaHV, @MaKhoaHoc, @MaLop, @MaQL, @MaCaMongMuon, @NgayMongMuon,
             @SoLuongNhom, @HocPhiThucThu, GETDATE(), N'DaDuyet', N'DangHoc', @GhiChuQuanLy, 0, @MaSuKien)
        `);
      } else {
        await insDkttReq.query(`
          INSERT INTO PHIEU_DANG_KY
            (MaPhieuDK, MaHV, MaKhoaHoc, MaLop, MaQL, MaCaMongMuon, NgayMongMuon,
             SoLuongNhom, HocPhiThucThu, NgayDangKy, TrangThaiDuyet, TrangThaiKhoaHoc, GhiChuQuanLy, SoBuoiDaHoc)
          VALUES
            (@MaPhieuDK, @MaHV, @MaKhoaHoc, @MaLop, @MaQL, @MaCaMongMuon, @NgayMongMuon,
             @SoLuongNhom, @HocPhiThucThu, GETDATE(), N'DaDuyet', N'DangHoc', @GhiChuQuanLy, 0)
        `);
      }

      let quaSuKien = null;
      if (suKienApDung && suKienApDung.MaDungCuQua) {
        quaSuKien = await createEventGiftRecord(tx, {
          suKien: suKienApDung,
          maPhieuDK,
          maHV,
          trangThaiNhan: 'ChoNhan'
        });
      }

      ketQua.push({
        maHV,
        hoTen: dk.hoTen,
        maPDK: maPhieuDK,
        maLop: maLopClean,
        soLuongNhom,
        hocPhiThucThu: hocPhiThucThuFinal,
        maSuKien: suKienApDung ? suKienApDung.MaSuKien : null,
        quaSuKien
      });
    }

    // B4: Cập nhật lại SiSoHienTai và TrangThaiLop chuẩn theo dữ liệu thực tế
    for (const maLopUpd of Object.keys(demTheoLop)) {
      await new sql.Request(tx)
        .input('MaLop', sql.VarChar(20), maLopUpd)
        .query(`
          UPDATE l
          SET
            SiSoHienTai = (
              SELECT COUNT(*)
              FROM dbo.PHIEU_DANG_KY p
              WHERE p.MaLop = l.MaLop
                AND p.TrangThaiDuyet = N'DaDuyet'
                AND ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') <> N'DaTotNghiep'
            ),
            TrangThaiLop = CASE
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
          JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
          WHERE l.MaLop = @MaLop
        `);
    }

    await tx.commit();
    started = false;
    res.json({
      success: true,
      taiKhoan: { maTK, tenDangNhap: tenDN, matKhau: laTaiKhoanMoi ? matKhau : '(Dùng mật khẩu cũ)', laTaiKhoanMoi },
      ketQua
    });
  } catch (err) {
    if (started) {
      try { await tx.rollback(); } catch {}
    }
    res.status(400).json({ error: err.message });
  }
});


// =========================================================================
// =========================================================================
// PHÂN HỆ QUẢN LÝ: HỒ SƠ CÁ NHÂN & ĐỔI MẬT KHẨU
// =========================================================================

let _quanLyEmailColChecked = false;
async function ensureQuanLyEmailColumn(pool) {
  if (_quanLyEmailColChecked) return true;
  try {
    await pool.request().query(`
      IF COL_LENGTH('dbo.QUAN_LY', 'Email') IS NULL
      BEGIN
        ALTER TABLE dbo.QUAN_LY ADD Email VARCHAR(100) NULL;
      END
    `);
    _quanLyEmailColChecked = true;
    return true;
  } catch (err) {
    console.warn('Không thể tự động kiểm tra/thêm cột Email cho dbo.QUAN_LY:', err.message);
    try {
      const checkRes = await pool.request().query(`SELECT COL_LENGTH('dbo.QUAN_LY', 'Email') AS HasCol`);
      return Boolean(checkRes.recordset[0] && checkRes.recordset[0].HasCol);
    } catch {
      return false;
    }
  }
}

// 1. Lấy hồ sơ quản lý (ràng buộc đúng req.user.maTK để chống IDOR)
app.get('/api/quanly/ho-so', async (req, res) => {
  try {
    const sessionMaTK = req.user.maTK;
    const sessionUsername = req.user.username;
    const sessionMaQL = String(req.user.maQL || '').trim();
    const maTKReq = String(req.query.maTK || '').trim();
    const usernameReq = String(req.query.username || req.query.tenDangNhap || '').trim();
    const maQLReq = String(req.query.maQL || '').trim();

    if ((maTKReq && maTKReq !== sessionMaTK)
      || (usernameReq && usernameReq !== sessionUsername)
      || (maQLReq && sessionMaQL && maQLReq !== sessionMaQL)) {
      return res.status(403).json({ error: 'Bạn không có quyền xem hồ sơ của quản lý khác.' });
    }

    const pool = await poolPromise;
    const hasEmailCol = await ensureQuanLyEmailColumn(pool);

    const qlRes = await pool.request()
      .input('maTK', sql.VarChar(20), sessionMaTK)
      .query(`
        SELECT TOP 1
          ql.MaQL,
          tk.MaTK,
          tk.TenDangNhap,
          ISNULL(ql.HoTen, tk.TenDangNhap) AS HoTen,
          ql.SoDienThoai,
          ${hasEmailCol ? 'ql.Email' : 'CAST(NULL AS VARCHAR(100)) AS Email'},
          tk.VaiTro
        FROM dbo.TAI_KHOAN tk
        LEFT JOIN dbo.QUAN_LY ql ON ql.MaTK = tk.MaTK
        WHERE tk.MaTK = @maTK
      `);

    if (qlRes.recordset.length === 0) {
      return res.status(404).json({ error: 'Không tìm thấy hồ sơ tài khoản tương ứng.' });
    }

    const row = qlRes.recordset[0];
    res.json({
      maQL: row.MaQL || '',
      maTK: row.MaTK || '',
      tenDangNhap: row.TenDangNhap || '',
      hoTen: row.HoTen || '',
      soDienThoai: row.SoDienThoai || '',
      email: row.Email || '',
      vaiTro: row.VaiTro || 'QuanLy'
    });
  } catch (err) {
    console.error('Lỗi lấy hồ sơ quản lý:', err);
    res.status(500).json({ error: err.message });
  }
});

// 2. Cập nhật thông tin cá nhân quản lý (ràng buộc đúng req.user.maTK để chống IDOR)
app.put('/api/quanly/ho-so', async (req, res) => {
  try {
    const sessionMaTK = req.user.maTK;
    const sessionMaQL = String(req.user.maQL || '').trim();
    const maQLReq = String(req.body.maQL || '').trim();
    const maTKReq = String(req.body.maTK || '').trim();
    const hoTen = String(req.body.hoTen || '').trim();
    const soDienThoai = String(req.body.soDienThoai || '').trim();
    const email = String(req.body.email || '').trim();

    if ((maTKReq && maTKReq !== sessionMaTK) || (maQLReq && sessionMaQL && maQLReq !== sessionMaQL)) {
      return res.status(403).json({ error: 'Bạn không có quyền sửa hồ sơ của quản lý khác.' });
    }
    if (!hoTen) {
      return res.status(400).json({ error: 'Họ và tên không được để trống.' });
    }
    if (soDienThoai && !/^0\d{8,10}$/.test(soDienThoai)) {
      return res.status(400).json({ error: 'Số điện thoại không hợp lệ (bắt đầu bằng 0 và gồm 9–11 chữ số).' });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Địa chỉ email không đúng định dạng.' });
    }

    const pool = await poolPromise;
    const hasEmailCol = await ensureQuanLyEmailColumn(pool);

    const request = pool.request()
      .input('maTK', sql.VarChar(20), sessionMaTK)
      .input('hoTen', sql.NVarChar(100), hoTen)
      .input('sdt', sql.VarChar(15), soDienThoai || null);

    let updateSql = `
      UPDATE dbo.QUAN_LY
      SET HoTen = @hoTen,
          SoDienThoai = @sdt
    `;
    if (hasEmailCol) {
      request.input('email', sql.VarChar(100), email || null);
      updateSql += `, Email = @email`;
    }
    updateSql += `
      WHERE MaTK = @maTK
    `;

    const updRes = await request.query(updateSql);
    if (!updRes.rowsAffected || updRes.rowsAffected[0] === 0) {
      return res.status(404).json({ error: 'Không tìm thấy hồ sơ quản lý để cập nhật.' });
    }

    res.json({
      message: 'Cập nhật thông tin cá nhân thành công!',
      hoSo: { maQL: sessionMaQL || maQLReq, maTK: sessionMaTK, hoTen, soDienThoai, email }
    });
  } catch (err) {
    console.error('Lỗi cập nhật hồ sơ quản lý:', err);
    res.status(500).json({ error: err.message });
  }
});

// 3. Đổi mật khẩu tài khoản quản lý (ràng buộc đúng req.user.maTK để chống IDOR)
app.put('/api/quanly/doi-mat-khau', async (req, res) => {
  try {
    const sessionMaTK = req.user.maTK;
    const maTKReq = String(req.body.maTK || '').trim();
    const matKhauCu = req.body.matKhauCu !== undefined && req.body.matKhauCu !== null ? String(req.body.matKhauCu) : '';
    const matKhauMoi = req.body.matKhauMoi !== undefined && req.body.matKhauMoi !== null ? String(req.body.matKhauMoi) : '';

    if (maTKReq && maTKReq !== sessionMaTK) {
      return res.status(403).json({ error: 'Bạn không có quyền đổi mật khẩu của tài khoản khác.' });
    }
    if (!matKhauCu || !matKhauMoi) {
      return res.status(400).json({ error: 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.' });
    }
    if (matKhauMoi.length < 6) {
      return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
    }
    if (matKhauMoi === matKhauCu) {
      return res.status(400).json({ error: 'Mật khẩu mới phải khác mật khẩu hiện tại.' });
    }

    const pool = await poolPromise;
    const check = await pool.request()
      .input('maTK', sql.VarChar(20), sessionMaTK)
      .query(`SELECT MatKhau FROM dbo.TAI_KHOAN WHERE MaTK = @maTK`);

    if (check.recordset.length === 0) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản quản lý.' });
    }
    if (String(check.recordset[0].MatKhau) !== matKhauCu) {
      return res.status(400).json({ error: 'Mật khẩu hiện tại không đúng!' });
    }

    await pool.request()
      .input('maTK', sql.VarChar(20), sessionMaTK)
      .input('matKhauMoi', sql.VarChar(255), matKhauMoi)
      .query(`UPDATE dbo.TAI_KHOAN SET MatKhau = @matKhauMoi WHERE MaTK = @maTK`);

    res.json({ message: 'Đổi mật khẩu tài khoản thành công!' });
  } catch (err) {
    console.error('Lỗi đổi mật khẩu Quản lý:', err);
    res.status(500).json({ error: err.message });
  }
});

// PHÂN HỆ GIÁO VIÊN / HUẤN LUYỆN VIÊN
// =========================================================================

// 1. Lấy hồ sơ giáo viên (ràng buộc đúng req.user để chống IDOR)
app.get('/api/giaovien/ho-so', async (req, res) => {
  try {
    const reqMaGV = String(req.query.maGV || '').trim();
    const reqMaTK = String(req.query.maTK || '').trim();
    const reqTenDN = String(req.query.tenDangNhap || '').trim();

    if ((reqMaTK && reqMaTK !== req.user.maTK) || (reqTenDN && reqTenDN !== req.user.username)) {
      return res.status(403).json({ error: 'Bạn không có quyền xem hồ sơ của giáo viên khác.' });
    }
    const maGV = assertCoachIdentity(req, res, reqMaGV);
    if (!maGV) return;

    const pool = await poolPromise;
    const [gvRes, caRes] = await Promise.all([
      pool.request()
        .input('maGV', sql.VarChar(20), maGV)
        .input('maTK', sql.VarChar(20), req.user.maTK)
        .query(`
          SELECT TOP 1
            gv.MaGV, gv.MaTK, gv.HoTen, gv.SoDienThoai, gv.Email, gv.ChuyenMon,
            tk.TenDangNhap, tk.VaiTro, tk.TrangThai
          FROM dbo.GIAO_VIEN gv
          JOIN dbo.TAI_KHOAN tk ON gv.MaTK = tk.MaTK
          WHERE gv.MaGV = @maGV AND gv.MaTK = @maTK
        `),
      pool.request().query(`
        SELECT
          MaCa,
          CONVERT(VARCHAR(5), GioBatDau, 108) AS GioBatDau,
          CONVERT(VARCHAR(5), GioKetThuc, 108) AS GioKetThuc
        FROM dbo.CA_HOC
        ORDER BY GioBatDau
      `)
    ]);

    if (gvRes.recordset.length === 0) {
      return res.status(404).json({ error: 'Không tìm thấy hồ sơ giáo viên tương ứng.' });
    }
    res.json({ giaoVien: gvRes.recordset[0], dsCaHoc: caRes.recordset });
  } catch (err) {
    console.error('Lỗi lấy hồ sơ giáo viên:', err);
    res.status(500).json({ error: err.message });
  }
});

// 2. Cập nhật thông tin cá nhân & chuyên môn giáo viên (ràng buộc đúng req.user.maGV)
app.put('/api/giaovien/ho-so', async (req, res) => {
  try {
    const { maGV: reqMaGV, hoTen, soDienThoai = '', email = '', chuyenMon = '' } = req.body;
    const maGV = assertCoachIdentity(req, res, reqMaGV);
    if (!maGV) return;

    const cleanHoTen = String(hoTen || '').trim();
    const cleanSdt = String(soDienThoai || '').trim();
    const cleanEmail = String(email || '').trim();
    const cleanChuyenMon = String(chuyenMon || '').trim();

    if (!cleanHoTen) {
      return res.status(400).json({ error: 'Vui lòng nhập đầy đủ họ tên giáo viên.' });
    }
    if (cleanSdt && !/^0\d{8,10}$/.test(cleanSdt)) {
      return res.status(400).json({ error: 'Số điện thoại không hợp lệ (bắt đầu bằng 0 và gồm 9–11 chữ số).' });
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Địa chỉ email không đúng định dạng.' });
    }

    const pool = await poolPromise;
    await pool.request()
      .input('maGV', sql.VarChar(20), maGV)
      .input('maTK', sql.VarChar(20), req.user.maTK)
      .input('hoTen', sql.NVarChar(100), cleanHoTen)
      .input('sdt', sql.VarChar(20), cleanSdt)
      .input('email', sql.VarChar(100), cleanEmail || null)
      .input('chuyenMon', sql.NVarChar(255), cleanChuyenMon)
      .query(`
        UPDATE dbo.GIAO_VIEN
        SET HoTen = @hoTen, SoDienThoai = @sdt, Email = @email, ChuyenMon = @chuyenMon
        WHERE MaGV = @maGV AND MaTK = @maTK
      `);
    res.json({ message: 'Cập nhật thông tin cá nhân thành công!' });
  } catch (err) {
    console.error('Lỗi cập nhật hồ sơ giáo viên:', err);
    res.status(500).json({ error: err.message });
  }
});

// 3. Đổi mật khẩu tài khoản giáo viên (ràng buộc đúng req.user.maTK)
app.put('/api/giaovien/doi-mat-khau', async (req, res) => {
  try {
    const sessionMaTK = req.user.maTK;
    const reqMaTK = String(req.body.maTK || '').trim();
    const { matKhauCu, matKhauMoi } = req.body;

    if (reqMaTK && reqMaTK !== sessionMaTK) {
      return res.status(403).json({ error: 'Bạn không có quyền đổi mật khẩu của tài khoản khác.' });
    }
    if (!matKhauCu || !matKhauMoi) {
      return res.status(400).json({ error: 'Vui lòng nhập đủ mật khẩu cũ và mật khẩu mới.' });
    }
    if (String(matKhauMoi).length < 6) {
      return res.status(400).json({ error: 'Mật khẩu mới cần có ít nhất 6 ký tự.' });
    }
    if (String(matKhauMoi) === String(matKhauCu)) {
      return res.status(400).json({ error: 'Mật khẩu mới phải khác mật khẩu hiện tại.' });
    }

    const pool = await poolPromise;
    const check = await pool.request()
      .input('maTK', sql.VarChar(20), sessionMaTK)
      .query(`SELECT MatKhau FROM dbo.TAI_KHOAN WHERE MaTK = @maTK`);

    if (check.recordset.length === 0) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
    }
    if (String(check.recordset[0].MatKhau) !== String(matKhauCu)) {
      return res.status(400).json({ error: 'Mật khẩu hiện tại không đúng!' });
    }

    await pool.request()
      .input('maTK', sql.VarChar(20), sessionMaTK)
      .input('matKhauMoi', sql.VarChar(100), matKhauMoi)
      .query(`UPDATE dbo.TAI_KHOAN SET MatKhau = @matKhauMoi WHERE MaTK = @maTK`);

    res.json({ message: 'Đổi mật khẩu thành công!' });
  } catch (err) {
    console.error('Lỗi đổi mật khẩu GV:', err);
    res.status(500).json({ error: err.message });
  }
});

// Helper kiểm tra cột GhiChuKyNang & ghi nhận bản ghi DIEM_DANH kèm LoaiBuoi
let _diemDanhHasGhiChuCol = false;
async function hasDiemDanhGhiChuColumn(connOrTx) {
  if (_diemDanhHasGhiChuCol) return true;
  try {
    const chk = await new sql.Request(connOrTx).query(`
      SELECT COL_LENGTH('dbo.DIEM_DANH', 'GhiChuKyNang') AS HasCol
    `);
    if (chk.recordset[0] && chk.recordset[0].HasCol) {
      _diemDanhHasGhiChuCol = true;
      return true;
    }
  } catch (_) {}
  return false;
}

let _diemDanhHasNhatKyCols = false;
async function hasDiemDanhNhatKyColumns(connOrTx) {
  if (_diemDanhHasNhatKyCols) return true;
  try {
    const chk = await new sql.Request(connOrTx).query(`
      SELECT
        COL_LENGTH('dbo.DIEM_DANH', 'NoiDungHoc') AS HasND,
        COL_LENGTH('dbo.DIEM_DANH', 'CaiThienHomNay') AS HasCT,
        COL_LENGTH('dbo.DIEM_DANH', 'MaGV_Day') AS HasGVD,
        COL_LENGTH('dbo.DIEM_DANH', 'MaLopLucDiemDanh') AS HasLop
    `);
    const r = chk.recordset[0] || {};
    if (r.HasND && r.HasCT) {
      _diemDanhHasNhatKyCols = true;
      return true;
    }
  } catch (_) {}
  return false;
}

async function insertDiemDanhRecord(transaction, {
  maPhieuDK,
  maGV,
  ngayDiemDanh,
  maCaThucTe,
  loaiBuoi = 'ChinhKhoa',
  ghiChuKyNang = null,
  noiDungHoc = null,
  caiThienHomNay = null,
  maLopLucDiemDanh = null
}) {
  const hasGhiChu = await hasDiemDanhGhiChuColumn(transaction);
  const hasNhatKy = await hasDiemDanhNhatKyColumns(transaction);

  const cleanNoiDung = noiDungHoc !== undefined && noiDungHoc !== null
    ? String(noiDungHoc).trim().slice(0, 300) || null
    : null;
  const cleanCaiThien = caiThienHomNay !== undefined && caiThienHomNay !== null
    ? String(caiThienHomNay).trim().slice(0, 500) || null
    : null;
  const cleanNote = ghiChuKyNang !== undefined && ghiChuKyNang !== null
    ? String(ghiChuKyNang).trim().slice(0, 500) || null
    : (cleanCaiThien || cleanNoiDung || null);

  let lopLucDD = maLopLucDiemDanh ? String(maLopLucDiemDanh).trim() : null;
  if (!lopLucDD && hasNhatKy) {
    try {
      const lp = await new sql.Request(transaction)
        .input('pdk', sql.VarChar(20), maPhieuDK)
        .query(`SELECT TOP 1 MaLop FROM dbo.PHIEU_DANG_KY WHERE MaPhieuDK = @pdk`);
      lopLucDD = lp.recordset[0]?.MaLop || null;
    } catch (_) {}
  }

  const reqIns = new sql.Request(transaction)
    .input('maPhieuDK', sql.VarChar(30), maPhieuDK)
    .input('maGV', sql.VarChar(30), maGV)
    .input('ngay', sql.VarChar(10), ngayDiemDanh)
    .input('maCa', sql.VarChar(30), maCaThucTe)
    .input('loaiBuoi', sql.NVarChar(20), loaiBuoi);

  if (hasNhatKy && hasGhiChu) {
    reqIns
      .input('ghiChuKyNang', sql.NVarChar(500), cleanNote)
      .input('noiDungHoc', sql.NVarChar(300), cleanNoiDung)
      .input('caiThienHomNay', sql.NVarChar(500), cleanCaiThien)
      .input('maGVDay', sql.VarChar(20), maGV)
      .input('maLopDD', sql.VarChar(20), lopLucDD);
    await reqIns.query(`
      IF COLUMNPROPERTY(OBJECT_ID('dbo.DIEM_DANH'), 'MaDiemDanh', 'IsIdentity') = 1
        INSERT INTO dbo.DIEM_DANH (MaPhieuDK, MaGV, NgayDiemDanh, MaCaThucTe, LoaiBuoi, GhiChuKyNang, NoiDungHoc, CaiThienHomNay, MaGV_Day, MaLopLucDiemDanh)
        VALUES (@maPhieuDK, @maGV, CAST(@ngay AS DATE), @maCa, @loaiBuoi, @ghiChuKyNang, @noiDungHoc, @caiThienHomNay, @maGVDay, @maLopDD);
      ELSE
      BEGIN
        DECLARE @nextId INT = (SELECT ISNULL(MAX(MaDiemDanh), 0) + 1 FROM dbo.DIEM_DANH);
        INSERT INTO dbo.DIEM_DANH (MaDiemDanh, MaPhieuDK, MaGV, NgayDiemDanh, MaCaThucTe, LoaiBuoi, GhiChuKyNang, NoiDungHoc, CaiThienHomNay, MaGV_Day, MaLopLucDiemDanh)
        VALUES (@nextId, @maPhieuDK, @maGV, CAST(@ngay AS DATE), @maCa, @loaiBuoi, @ghiChuKyNang, @noiDungHoc, @caiThienHomNay, @maGVDay, @maLopDD);
      END
    `);
  } else if (hasGhiChu) {
    reqIns.input('ghiChuKyNang', sql.NVarChar(500), cleanNote);
    await reqIns.query(`
      IF COLUMNPROPERTY(OBJECT_ID('dbo.DIEM_DANH'), 'MaDiemDanh', 'IsIdentity') = 1
        INSERT INTO dbo.DIEM_DANH (MaPhieuDK, MaGV, NgayDiemDanh, MaCaThucTe, LoaiBuoi, GhiChuKyNang)
        VALUES (@maPhieuDK, @maGV, CAST(@ngay AS DATE), @maCa, @loaiBuoi, @ghiChuKyNang);
      ELSE
      BEGIN
        DECLARE @nextId INT = (SELECT ISNULL(MAX(MaDiemDanh), 0) + 1 FROM dbo.DIEM_DANH);
        INSERT INTO dbo.DIEM_DANH (MaDiemDanh, MaPhieuDK, MaGV, NgayDiemDanh, MaCaThucTe, LoaiBuoi, GhiChuKyNang)
        VALUES (@nextId, @maPhieuDK, @maGV, CAST(@ngay AS DATE), @maCa, @loaiBuoi, @ghiChuKyNang);
      END
    `);
  } else {
    await reqIns.query(`
      IF COLUMNPROPERTY(OBJECT_ID('dbo.DIEM_DANH'), 'MaDiemDanh', 'IsIdentity') = 1
        INSERT INTO dbo.DIEM_DANH (MaPhieuDK, MaGV, NgayDiemDanh, MaCaThucTe, LoaiBuoi)
        VALUES (@maPhieuDK, @maGV, CAST(@ngay AS DATE), @maCa, @loaiBuoi);
      ELSE
      BEGIN
        DECLARE @nextId INT = (SELECT ISNULL(MAX(MaDiemDanh), 0) + 1 FROM dbo.DIEM_DANH);
        INSERT INTO dbo.DIEM_DANH (MaDiemDanh, MaPhieuDK, MaGV, NgayDiemDanh, MaCaThucTe, LoaiBuoi)
        VALUES (@nextId, @maPhieuDK, @maGV, CAST(@ngay AS DATE), @maCa, @loaiBuoi);
      END
    `);
  }
}

// 4. Lấy lịch dạy T2-T7, danh sách lớp phụ trách & thống kê nhanh
app.get('/api/giaovien/:maGV/lich-day', async (req, res) => {
  try {
    const maGV = assertCoachIdentity(req, res, req.params.maGV);
    if (!maGV) return;
    const pool = await poolPromise;
    const [caRes, lopRes, statRes] = await Promise.all([
      pool.request().query(`
        SELECT
          MaCa,
          CONVERT(VARCHAR(5), GioBatDau, 108) AS GioBatDau,
          CONVERT(VARCHAR(5), GioKetThuc, 108) AS GioKetThuc
        FROM dbo.CA_HOC
        ORDER BY GioBatDau
      `),
      pool.request()
        .input('maGV', sql.VarChar(20), maGV)
        .query(`
          SELECT
            l.MaLop,
            l.MaKhoaHoc,
            kh.TenKhoaHoc,
            l.NhomNgayHoc,
            ISNULL(l.SiSoHienTai, 0) AS SiSoHienTai,
            ISNULL(kh.SiSoToiDa, 0) AS SiSoToiDa,
            ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
            l.TrangThaiLop,
            STRING_AGG(c.MaCa, ',') WITHIN GROUP (ORDER BY c.GioBatDau) AS MaCaList,
            STRING_AGG(
              c.MaCa + N' (' + CONVERT(VARCHAR(5), c.GioBatDau, 108) + N'-' + CONVERT(VARCHAR(5), c.GioKetThuc, 108) + N')',
              N', '
            ) WITHIN GROUP (ORDER BY c.GioBatDau) AS DanhSachCa
          FROM dbo.LOP_HOC l
          JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
          LEFT JOIN dbo.LOP_CA_HOC lch ON l.MaLop = lch.MaLop
          LEFT JOIN dbo.CA_HOC c ON lch.MaCa = c.MaCa
          WHERE l.MaGV = @maGV
          GROUP BY l.MaLop, l.MaKhoaHoc, kh.TenKhoaHoc, l.NhomNgayHoc, l.SiSoHienTai, kh.SiSoToiDa, kh.SoBuoiChuan, l.TrangThaiLop
          ORDER BY l.MaLop
        `),
      pool.request()
        .input('maGV', sql.VarChar(20), maGV)
        .query(`
          SELECT
            SUM(CASE WHEN ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') = N'DangHoc' THEN 1 ELSE 0 END) AS DangHoc,
            SUM(CASE WHEN ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') = N'ChoDanhGia'
                      OR (ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') = N'DangHoc' AND ISNULL(p.SoBuoiDaHoc,0) >= ISNULL(kh.SoBuoiChuan,15))
                     THEN 1 ELSE 0 END) AS ChoDanhGia,
            SUM(CASE WHEN ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') = N'HocBoSung' THEN 1 ELSE 0 END) AS HocBoSung
          FROM dbo.PHIEU_DANG_KY p
          JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
          JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
          WHERE l.MaGV = @maGV AND p.TrangThaiDuyet = N'DaDuyet'
        `)
    ]);

    res.json({
      caHoc: caRes.recordset,
      lopHoc: lopRes.recordset,
      thongKe: statRes.recordset[0] || { DangHoc: 0, ChoDanhGia: 0, HocBoSung: 0 }
    });
  } catch (err) {
    console.error('Lỗi lấy lịch dạy giáo viên:', err);
    res.status(500).json({ error: err.message });
  }
});

// 5. Lấy danh sách học viên chính thức của một lớp thuộc giáo viên
app.get('/api/giaovien/:maGV/lop/:maLop/hocvien', async (req, res) => {
  try {
    const maGV = assertCoachIdentity(req, res, req.params.maGV);
    if (!maGV) return;
    const { maLop } = req.params;
    const pool = await poolPromise;
    const result = await pool.request()
      .input('maGV', sql.VarChar(20), maGV)
      .input('maLop', sql.VarChar(20), maLop)
      .query(`
        SELECT
          hv.MaHV, hv.HoTen, hv.NamSinh, hv.SoDienThoai, hv.TinhTrangSucKhoe,
          p.MaPhieuDK, p.MaKhoaHoc, kh.TenKhoaHoc, p.MaLop,
          ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
          ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
          p.TrangThaiKhoaHoc, p.DanhGiaHLV, p.NhanXetHLV,
          ISNULL((SELECT COUNT(*) FROM dbo.LICH_SU_CHUYEN_LOP ls WHERE ls.MaHV = hv.MaHV OR ls.MaPhieuDK = p.MaPhieuDK), 0) AS SoLanChuyenLop
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
        JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
        JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
        WHERE p.MaLop = @maLop
          AND l.MaGV = @maGV
          AND p.TrangThaiDuyet = N'DaDuyet'
        ORDER BY hv.HoTen
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('Lỗi lấy học viên lớp của GV:', err);
    res.status(500).json({ error: err.message });
  }
});

// 6. Lấy danh sách Điểm danh hằng ngày (chính thức) + Học bù đúng ngày & ca
app.get('/api/giaovien/:maGV/diem-danh', async (req, res) => {
  try {
    const maGV = assertCoachIdentity(req, res, req.params.maGV);
    if (!maGV) return;
    const { maLop = '', ngay = '', maCa = '' } = req.query;
    if (!ngay) return res.status(400).json({ error: 'Thiếu ngày điểm danh.' });

    const pool = await poolPromise;
    const [chinhThucRes, hocBuRes, lichSuRes] = await Promise.all([
      maLop
        ? pool.request()
            .input('maGV', sql.VarChar(20), maGV)
            .input('maLop', sql.VarChar(20), maLop)
            .input('ngay', sql.VarChar(10), ngay)
            .input('maCa', sql.VarChar(20), maCa)
            .query(`
             SELECT
  p.MaPhieuDK, hv.MaHV, hv.HoTen, hv.NamSinh, hv.SoDienThoai, hv.TinhTrangSucKhoe,
  p.MaLop, kh.TenKhoaHoc,
  ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
  ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
  CASE
    WHEN ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') = N'HocBoSung' AND ISNULL(p.SoBuoiDaHoc, 0) < ISNULL(kh.SoBuoiChuan, 15)
    THEN N'DangHoc'
    ELSE ISNULL(p.TrangThaiKhoaHoc, N'DangHoc')
  END AS TrangThaiKhoaHoc,
  CASE WHEN EXISTS (
    SELECT 1 FROM dbo.DIEM_DANH dd
    WHERE dd.MaPhieuDK = p.MaPhieuDK
      AND dd.NgayDiemDanh = CAST(@ngay AS DATE)
  ) THEN 1 ELSE 0 END AS DaDiemDanhCaNay,
  ISNULL((SELECT COUNT(*) FROM dbo.LICH_SU_CHUYEN_LOP ls WHERE ls.MaHV = hv.MaHV OR ls.MaPhieuDK = p.MaPhieuDK), 0) AS SoLanChuyenLop
FROM dbo.PHIEU_DANG_KY p
JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
WHERE p.MaLop = @maLop
  AND l.MaGV = @maGV
  AND p.TrangThaiDuyet = N'DaDuyet'
  AND ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') IN (N'DangHoc', N'ChoDanhGia', N'HocBoSung')
ORDER BY hv.HoTen

            `)
        : Promise.resolve({ recordset: [] }),

      // Học viên thuộc quyền phụ trách có lịch học bù đúng ngày & ca hiện tại
      pool.request()
        .input('maGV', sql.VarChar(20), maGV)
        .input('ngay', sql.VarChar(10), ngay)
        .input('maCa', sql.VarChar(20), maCa)
        .query(`
          SELECT
            pb.MaPhieuBu, pb.MaPhieuDK,
            CONVERT(VARCHAR(10), pb.NgayHocBu, 23) AS NgayHocBu,
            pb.CaHocBu, pb.MaLopBu, pb.TrangThaiBu, pb.GhiChu,
            hv.MaHV, hv.HoTen, hv.NamSinh, hv.TinhTrangSucKhoe,
            p.MaLop AS MaLopGoc, kh.TenKhoaHoc,
            ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
            ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
            p.TrangThaiKhoaHoc
          FROM dbo.PHIEU_HOC_BU pb
          JOIN dbo.PHIEU_DANG_KY p ON pb.MaPhieuDK = p.MaPhieuDK
          JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
          JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
          LEFT JOIN dbo.LOP_HOC lBu ON pb.MaLopBu = lBu.MaLop
          LEFT JOIN dbo.LOP_HOC lGoc ON p.MaLop = lGoc.MaLop
          WHERE pb.NgayHocBu = CAST(@ngay AS DATE)
            AND (@maCa = '' OR pb.CaHocBu = @maCa)
            AND (lBu.MaGV = @maGV OR lGoc.MaGV = @maGV)
          ORDER BY pb.CaHocBu, hv.HoTen
        `),

      // Lịch sử đã điểm danh trong ngày của giáo viên (kèm LoaiBuoi, GhiChuKyNang, NoiDungHoc, CaiThienHomNay)
      (async () => {
        const [hasGhiChu, hasNhatKy] = await Promise.all([
          hasDiemDanhGhiChuColumn(pool),
          hasDiemDanhNhatKyColumns(pool)
        ]);
        return pool.request()
          .input('maGV', sql.VarChar(20), maGV)
          .input('ngay', sql.VarChar(10), ngay)
          .query(`
            SELECT
              dd.MaDiemDanh, dd.MaPhieuDK, hv.MaHV,
              CONVERT(VARCHAR(10), dd.NgayDiemDanh, 23) AS NgayDiemDanh,
              dd.MaCaThucTe,
              ISNULL(dd.LoaiBuoi, N'ChinhKhoa') AS LoaiBuoi,
              ${hasGhiChu ? 'dd.GhiChuKyNang' : 'CAST(NULL AS NVARCHAR(500)) AS GhiChuKyNang'},
              ${hasNhatKy ? 'dd.NoiDungHoc, dd.CaiThienHomNay' : 'CAST(NULL AS NVARCHAR(300)) AS NoiDungHoc, CAST(NULL AS NVARCHAR(500)) AS CaiThienHomNay'},
              hv.HoTen, p.MaLop, p.SoBuoiDaHoc, ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') AS TrangThaiKhoaHoc
            FROM dbo.DIEM_DANH dd
            JOIN dbo.PHIEU_DANG_KY p ON dd.MaPhieuDK = p.MaPhieuDK
            JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
            WHERE dd.MaGV = @maGV AND dd.NgayDiemDanh = CAST(@ngay AS DATE)
            ORDER BY dd.MaDiemDanh DESC
          `);
      })()
    ]);

    res.json({
      chinhThuc: chinhThucRes.recordset,
      hocBu: hocBuRes.recordset,
      lichSuNgay: lichSuRes.recordset
    });
  } catch (err) {
    console.error('Lỗi tải dữ liệu điểm danh:', err);
    res.status(500).json({ error: err.message });
  }
});

// 7. Thực hiện điểm danh (Dùng chung cho Buổi thường, Học bù & Học bổ sung 16+)
app.post('/api/giaovien/diem-danh', async (req, res) => {
  const {
    maGV: reqMaGV,
    maPhieuDK,
    ngayDiemDanh,
    maCaThucTe,
    maPhieuBu = null,
    loai = 'ChinhThuc',
    ghiChuKyNang = null,
    noiDungHoc = null,
    caiThienHomNay = null
  } = req.body;
  const maGV = assertCoachIdentity(req, res, reqMaGV);
  if (!maGV) return;
  if (!maPhieuDK || !ngayDiemDanh || !maCaThucTe) {
    return res.status(400).json({ error: 'Thiếu thông tin điểm danh (GV, Phiếu ĐK, Ngày hoặc Ca học).' });
  }

  const pool = await poolPromise;
  const transaction = new sql.Transaction(pool);
  try {
    await transaction.begin();

    // 7.1 Kiểm tra phiếu đăng ký & quyền phụ trách của HLV (lớp gốc hoặc phiếu học bù ghép vào lớp của @maGV)
    const pdkRes = await new sql.Request(transaction)
      .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
      .query(`
        SELECT p.MaPhieuDK, p.MaLop, p.TrangThaiDuyet,
               ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
               ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
               ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') AS TrangThaiKhoaHoc,
               l.MaGV AS MaGVLop
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
        LEFT JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
        WHERE p.MaPhieuDK = @maPhieuDK
      `);

    if (pdkRes.recordset.length === 0) {
      await transaction.rollback();
      return res.status(404).json({ error: 'Không tìm thấy phiếu đăng ký học viên.' });
    }
    const pdk = pdkRes.recordset[0];
    if (pdk.TrangThaiDuyet !== 'DaDuyet') {
      await transaction.rollback();
      return res.status(400).json({ error: 'Hồ sơ chưa được duyệt thanh toán/xếp lớp, không thể điểm danh.' });
    }

    // Kiểm tra phiếu học bù khớp (theo maPhieuBu hoặc theo ngày)
    const hbCheckRes = await new sql.Request(transaction)
      .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
      .input('ngay', sql.VarChar(10), ngayDiemDanh)
      .input('maPhieuBu', sql.VarChar(20), maPhieuBu ? String(maPhieuBu).trim() : '')
      .query(`
        SELECT TOP 1 pb.MaPhieuBu, pb.MaLopBu, pb.TrangThaiBu, lBu.MaGV AS MaGVBu
        FROM dbo.PHIEU_HOC_BU pb
        LEFT JOIN dbo.LOP_HOC lBu ON pb.MaLopBu = lBu.MaLop
        WHERE pb.MaPhieuDK = @maPhieuDK
          AND pb.TrangThaiBu NOT IN (N'Huy', N'TuChoi')
          AND (
            (@maPhieuBu <> '' AND pb.MaPhieuBu = @maPhieuBu)
            OR (@maPhieuBu = '' AND pb.NgayHocBu = CAST(@ngay AS DATE))
          )
      `);
    const phieuBuKhop = hbCheckRes.recordset[0] || null;

    const cleanMaGV = String(maGV).trim();
    const laGVLopGoc = pdk.MaGVLop && String(pdk.MaGVLop).trim() === cleanMaGV;
    const laGVHocBu = Boolean(phieuBuKhop && phieuBuKhop.MaGVBu && String(phieuBuKhop.MaGVBu).trim() === cleanMaGV);
    if (!laGVLopGoc && !laGVHocBu) {
      await transaction.rollback();
      return res.status(403).json({
        error: 'Học viên này không thuộc lớp do bạn phụ trách (và không có phiếu học bù ghép vào lớp của bạn).'
      });
    }

    if (pdk.TrangThaiKhoaHoc === 'DaTotNghiep') {
      await transaction.rollback();
      return res.status(400).json({ error: 'Học viên này đã tốt nghiệp, không thể điểm danh thêm.' });
    }
    if (loai === 'HocBoSung' && pdk.TrangThaiKhoaHoc !== 'HocBoSung') {
      await transaction.rollback();
      return res.status(400).json({ error: 'Học viên chưa ở trạng thái Học bổ sung miễn phí.' });
    }

    // 7.2 Chống điểm danh trùng trong cùng 1 ngày (tối đa 1 buổi/ngày)
    const dupRes = await new sql.Request(transaction)
      .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
      .input('ngay', sql.VarChar(10), ngayDiemDanh)
      .query(`
        SELECT TOP 1 MaCaThucTe FROM dbo.DIEM_DANH
        WHERE MaPhieuDK = @maPhieuDK
          AND NgayDiemDanh = CAST(@ngay AS DATE)
      `);
    if (dupRes.recordset.length > 0) {
      await transaction.rollback();
      return res.status(400).json({
        error: `Học viên đã được điểm danh ngày ${ngayDiemDanh} (${dupRes.recordset[0].MaCaThucTe}) rồi. Mỗi ngày chỉ điểm danh tối đa 1 buổi!`
      });
    }

    // 7.3 Tính số buổi mới & xác định đúng LoaiBuoi (BoSung / HocBu / ChinhKhoa)
    const soBuoiMoi = Number(pdk.SoBuoiDaHoc) + 1;
    const soBuoiChuan = Number(pdk.SoBuoiChuan || 15);
    const loaiBuoiGhi = (pdk.TrangThaiKhoaHoc === 'HocBoSung' || loai === 'HocBoSung' || soBuoiMoi > soBuoiChuan)
      ? 'BoSung'
      : ((maPhieuBu || phieuBuKhop) ? 'HocBu' : 'ChinhKhoa');

    // 7.4 Ghi bản ghi vào DIEM_DANH kèm LoaiBuoi, GhiChuKyNang, NoiDungHoc, CaiThienHomNay & MaGV_Day
    await insertDiemDanhRecord(transaction, {
      maPhieuDK,
      maGV: cleanMaGV,
      ngayDiemDanh,
      maCaThucTe,
      loaiBuoi: loaiBuoiGhi,
      ghiChuKyNang,
      noiDungHoc,
      caiThienHomNay,
      maLopLucDiemDanh: pdk.MaLop || null
    });

    // 7.5 Cộng dồn số buổi & tự chuyển sang ChoDanhGia khi chạm mốc buổi chuẩn
    let trangThaiMoi = pdk.TrangThaiKhoaHoc || 'DangHoc';
    let tuDongChuyen = false;

    if (trangThaiMoi === 'DangHoc' && soBuoiMoi >= soBuoiChuan) {
      trangThaiMoi = 'ChoDanhGia';
      tuDongChuyen = true;
    }

    await new sql.Request(transaction)
      .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
      .input('soBuoiMoi', sql.Int, soBuoiMoi)
      .input('trangThaiMoi', sql.NVarChar(50), trangThaiMoi)
      .query(`
        UPDATE dbo.PHIEU_DANG_KY
        SET SoBuoiDaHoc = @soBuoiMoi, TrangThaiKhoaHoc = @trangThaiMoi
        WHERE MaPhieuDK = @maPhieuDK
      `);

    // 7.6 Tự động chuyển phiếu học bù sang DaDiemDanh (kể cả khi HLV điểm danh ở bảng lớp gốc)
    if (maPhieuBu) {
      await new sql.Request(transaction)
        .input('maPhieuBu', sql.VarChar(20), maPhieuBu)
        .query(`
          UPDATE dbo.PHIEU_HOC_BU
          SET TrangThaiBu = N'DaDiemDanh'
          WHERE MaPhieuBu = @maPhieuBu
            AND TrangThaiBu NOT IN (N'Huy', N'TuChoi')
        `);
    } else if (phieuBuKhop) {
      await new sql.Request(transaction)
        .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
        .input('ngay', sql.VarChar(10), ngayDiemDanh)
        .query(`
          UPDATE dbo.PHIEU_HOC_BU
          SET TrangThaiBu = N'DaDiemDanh'
          WHERE MaPhieuDK = @maPhieuDK
            AND NgayHocBu = CAST(@ngay AS DATE)
            AND TrangThaiBu NOT IN (N'DaDiemDanh', N'Huy', N'TuChoi')
        `);
    }

    await transaction.commit();

    res.json({
      success: true,
      message: tuDongChuyen
        ? `Điểm danh thành công (${soBuoiMoi}/${soBuoiChuan} buổi). Học viên đã đủ buổi và tự động chuyển sang Chờ đánh giá!`
        : `Điểm danh thành công (${soBuoiMoi}/${soBuoiChuan} buổi).`,
      soBuoiDaHoc: soBuoiMoi,
      soBuoiChuan,
      trangThaiMoi,
      loaiBuoi: loaiBuoiGhi,
      tuDongChuyen
    });
  } catch (err) {
    try { await transaction.rollback(); } catch (_) {}
    console.error('Lỗi điểm danh:', err);
    res.status(500).json({ error: err.message });
  }
});

// 8. Danh sách học viên đánh giá & đã tốt nghiệp (Chờ đánh giá, Đang học, Đã tốt nghiệp)
app.get('/api/giaovien/:maGV/cho-danh-gia', async (req, res) => {
  try {
    const maGV = assertCoachIdentity(req, res, req.params.maGV);
    if (!maGV) return;
    const pool = await poolPromise;
    const result = await pool.request()
      .input('maGV', sql.VarChar(20), maGV)
      .query(`
        SELECT
          p.MaPhieuDK, hv.MaHV, hv.HoTen, hv.NamSinh, hv.SoDienThoai, hv.TinhTrangSucKhoe,
          p.MaLop, kh.TenKhoaHoc,
          ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
          ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
          ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') AS TrangThaiKhoaHoc,
          p.DanhGiaHLV, p.NhanXetHLV,
          CONVERT(VARCHAR(10), p.NgayTotNghiep, 23) AS NgayTotNghiep,
          p.GhiChuQuanLy,
          ql.HoTen AS TenQuanLy
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
        JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
        JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
        LEFT JOIN dbo.QUAN_LY ql ON p.MaQL = ql.MaQL
        WHERE l.MaGV = @maGV
          AND p.TrangThaiDuyet = N'DaDuyet'
          AND ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') IN (N'ChoDanhGia', N'DangHoc', N'DaTotNghiep')
        ORDER BY
          CASE
            WHEN ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') = N'ChoDanhGia'
              OR (ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') = N'DangHoc' AND ISNULL(p.SoBuoiDaHoc, 0) >= ISNULL(kh.SoBuoiChuan, 15)) THEN 0
            WHEN ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') = N'DangHoc' THEN 1
            ELSE 2
          END,
          p.NgayTotNghiep DESC,
          p.SoBuoiDaHoc DESC,
          hv.HoTen
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('Lỗi lấy DS đánh giá:', err);
    res.status(500).json({ error: err.message });
  }
});

// 9. Lưu đánh giá chuyên môn (Đạt: cho phép tốt nghiệp sớm bất kỳ buổi nào | Chưa đạt: yêu cầu đủ số buổi chuẩn)
app.put('/api/giaovien/danh-gia', async (req, res) => {
  try {
    const { maGV: reqMaGV, maPhieuDK, danhGiaHLV, nhanXetHLV = '' } = req.body;
    const maGV = assertCoachIdentity(req, res, reqMaGV);
    if (!maGV) return;
    if (!maPhieuDK || !['Dat', 'ChuaDat'].includes(danhGiaHLV)) {
      return res.status(400).json({ error: 'Vui lòng chọn kết quả đánh giá hợp lệ (Đạt hoặc Chưa đạt).' });
    }

    const pool = await poolPromise;
    const check = await pool.request()
      .input('maGV', sql.VarChar(20), maGV)
      .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
      .query(`
        SELECT ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
               ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
               p.TrangThaiKhoaHoc
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
        JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
        WHERE p.MaPhieuDK = @maPhieuDK AND l.MaGV = @maGV
      `);

    if (check.recordset.length === 0) {
      return res.status(403).json({ error: 'Học viên này không thuộc lớp do bạn phụ trách.' });
    }

    const row = check.recordset[0];
        if (row.TrangThaiKhoaHoc === 'DaTotNghiep') {
      return res.status(400).json({ error: 'Học viên này đã được Quản lý chốt tốt nghiệp, không thể chỉnh sửa đánh giá.' });
    }

    // Chỉ chặn "Chưa đạt" khi học viên chưa học hết số buổi chuẩn; còn "Đạt" cho phép tốt nghiệp sớm
    if (danhGiaHLV === 'ChuaDat' && row.SoBuoiDaHoc < row.SoBuoiChuan) {
      return res.status(400).json({
        error: `Học viên mới học ${row.SoBuoiDaHoc}/${row.SoBuoiChuan} buổi nên vẫn tiếp tục học bình thường. Chỉ đánh giá "Chưa đạt" (để học bổ sung miễn phí) khi đủ ${row.SoBuoiChuan} buổi; nếu học viên biết bơi sớm, vui lòng chọn "Đạt".`
      });
    }

    const nextTrangThai = row.TrangThaiKhoaHoc === 'DangHoc' ? 'ChoDanhGia' : row.TrangThaiKhoaHoc;
    const laTotNghiepSom = danhGiaHLV === 'Dat' && row.SoBuoiDaHoc < row.SoBuoiChuan;

    await pool.request()
      .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
      .input('danhGia', sql.NVarChar(50), danhGiaHLV)
      .input('nhanXet', sql.NVarChar(500), nhanXetHLV.trim())
      .input('trangThai', sql.NVarChar(50), nextTrangThai)
      .query(`
        UPDATE dbo.PHIEU_DANG_KY
        SET DanhGiaHLV = @danhGia, NhanXetHLV = @nhanXet, TrangThaiKhoaHoc = @trangThai
        WHERE MaPhieuDK = @maPhieuDK
      `);

    res.json({
      message: laTotNghiepSom
        ? `Đã đề xuất tốt nghiệp sớm (${row.SoBuoiDaHoc}/${row.SoBuoiChuan} buổi) và gửi sang Quản lý chốt!`
        : 'Đã lưu kết quả đánh giá và gửi sang bộ phận Quản lý chốt!'
    });
  } catch (err) {
    console.error('Lỗi lưu đánh giá HLV:', err);
    res.status(500).json({ error: err.message });
  }
});

// 10. Danh sách học viên đang Học bổ sung miễn phí (buổi thứ 16 trở đi)
app.get('/api/giaovien/:maGV/hoc-bo-sung', async (req, res) => {
  try {
    const maGV = assertCoachIdentity(req, res, req.params.maGV);
    if (!maGV) return;
    const pool = await poolPromise;
    const result = await pool.request()
      .input('maGV', sql.VarChar(20), maGV)
      .query(`
        SELECT
          p.MaPhieuDK, hv.MaHV, hv.HoTen, hv.NamSinh, hv.SoDienThoai, hv.TinhTrangSucKhoe,
          p.MaLop, kh.TenKhoaHoc,
          ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
          ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
          p.TrangThaiKhoaHoc, p.DanhGiaHLV, p.NhanXetHLV,
          (SELECT MAX(CONVERT(VARCHAR(10), dd.NgayDiemDanh, 23))
           FROM dbo.DIEM_DANH dd WHERE dd.MaPhieuDK = p.MaPhieuDK) AS NgayHocGanNhat
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
        JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
        JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
        WHERE l.MaGV = @maGV
          AND p.TrangThaiDuyet = N'DaDuyet'
          AND p.TrangThaiKhoaHoc = N'HocBoSung'
        ORDER BY p.SoBuoiDaHoc DESC, hv.HoTen
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error('Lỗi lấy DS học bổ sung:', err);
    res.status(500).json({ error: err.message });
  }
});
// 11. Điểm danh hàng loạt cả lớp (chỉ điểm danh học viên đang học, chưa đủ buổi & chưa điểm danh hôm nay)
app.post('/api/giaovien/diem-danh-ca-lop', async (req, res) => {
  const {
    maGV: reqMaGV, maLop, ngayDiemDanh, maCaThucTe,
    ghiChuKyNang = null, ghiChuMap = null,
    noiDungHoc = null, caiThienHomNay = null,
    noiDungMap = null, caiThienMap = null
  } = req.body;
  const maGV = assertCoachIdentity(req, res, reqMaGV);
  if (!maGV) return;
  if (!maLop || !ngayDiemDanh || !maCaThucTe) {
    return res.status(400).json({ error: 'Thiếu thông tin lớp, ngày hoặc ca học để điểm danh cả lớp.' });
  }

  const pool = await poolPromise;
  const transaction = new sql.Transaction(pool);
  let started = false;

  try {
    await transaction.begin();
    started = true;

    // Kiểm tra quyền sở hữu lớp học trước khi điểm danh cả lớp
    const lopOwnerRes = await new sql.Request(transaction)
      .input('maLop', sql.VarChar(20), maLop)
      .query(`SELECT MaLop, MaGV FROM dbo.LOP_HOC WHERE MaLop = @maLop`);
    if (!lopOwnerRes.recordset.length) {
      await transaction.rollback();
      started = false;
      return res.status(404).json({ error: `Không tìm thấy lớp học "${maLop}".` });
    }
    if (String(lopOwnerRes.recordset[0].MaGV || '').trim() !== maGV) {
      await transaction.rollback();
      started = false;
      return res.status(403).json({ error: `Lớp "${maLop}" không thuộc quyền phụ trách của bạn.` });
    }

    const dsRes = await new sql.Request(transaction)
      .input('maGV', sql.VarChar(20), maGV)
      .input('maLop', sql.VarChar(20), maLop)
      .input('ngay', sql.VarChar(10), ngayDiemDanh)
      .query(`
        SELECT
          p.MaPhieuDK,
          hv.HoTen,
          ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
          ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
          ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') AS TrangThaiKhoaHoc,
          CASE WHEN EXISTS (
            SELECT 1 FROM dbo.PHIEU_HOC_BU pb
            WHERE pb.MaPhieuDK = p.MaPhieuDK
              AND pb.NgayHocBu = CAST(@ngay AS DATE)
              AND pb.TrangThaiBu NOT IN (N'Huy', N'TuChoi')
          ) THEN 1 ELSE 0 END AS CoPhieuHocBu
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
        JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
        JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
        WHERE p.MaLop = @maLop
          AND l.MaGV = @maGV
          AND p.TrangThaiDuyet = N'DaDuyet'
          AND ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') = N'DangHoc'
          AND ISNULL(p.SoBuoiDaHoc, 0) < ISNULL(kh.SoBuoiChuan, 15)
          AND NOT EXISTS (
            SELECT 1 FROM dbo.DIEM_DANH dd
            WHERE dd.MaPhieuDK = p.MaPhieuDK
              AND dd.NgayDiemDanh = CAST(@ngay AS DATE)
          )
      `);

    const danhSach = dsRes.recordset || [];
    if (danhSach.length === 0) {
      await transaction.rollback();
      started = false;
      return res.status(400).json({
        error: 'Không còn học viên nào đủ điều kiện điểm danh (tất cả đã điểm danh hôm nay hoặc đã đủ buổi chờ đánh giá).'
      });
    }

    let soChuyenDanhGia = 0;

    for (const hv of danhSach) {
      const soBuoiMoi = Number(hv.SoBuoiDaHoc) + 1;
      const soBuoiChuan = Number(hv.SoBuoiChuan || 15);
      const loaiBuoiGhi = (hv.TrangThaiKhoaHoc === 'HocBoSung' || soBuoiMoi > soBuoiChuan)
        ? 'BoSung'
        : (hv.CoPhieuHocBu ? 'HocBu' : 'ChinhKhoa');
      const noteForHV = (ghiChuMap && typeof ghiChuMap === 'object' && ghiChuMap[hv.MaPhieuDK] !== undefined)
        ? ghiChuMap[hv.MaPhieuDK]
        : ghiChuKyNang;
      const ndForHV = (noiDungMap && typeof noiDungMap === 'object' && noiDungMap[hv.MaPhieuDK] !== undefined)
        ? noiDungMap[hv.MaPhieuDK]
        : noiDungHoc;
      const ctForHV = (caiThienMap && typeof caiThienMap === 'object' && caiThienMap[hv.MaPhieuDK] !== undefined)
        ? caiThienMap[hv.MaPhieuDK]
        : caiThienHomNay;

      await insertDiemDanhRecord(transaction, {
        maPhieuDK: hv.MaPhieuDK,
        maGV,
        ngayDiemDanh,
        maCaThucTe,
        loaiBuoi: loaiBuoiGhi,
        ghiChuKyNang: noteForHV,
        noiDungHoc: ndForHV,
        caiThienHomNay: ctForHV,
        maLopLucDiemDanh: maLop
      });

      const trangThaiMoi = soBuoiMoi >= soBuoiChuan ? 'ChoDanhGia' : (hv.TrangThaiKhoaHoc || 'DangHoc');
      if (soBuoiMoi >= soBuoiChuan) soChuyenDanhGia++;

      await new sql.Request(transaction)
        .input('maPhieuDK', sql.VarChar(20), hv.MaPhieuDK)
        .input('soBuoiMoi', sql.Int, soBuoiMoi)
        .input('trangThaiMoi', sql.NVarChar(50), trangThaiMoi)
        .query(`
          UPDATE dbo.PHIEU_DANG_KY
          SET SoBuoiDaHoc = @soBuoiMoi, TrangThaiKhoaHoc = @trangThaiMoi
          WHERE MaPhieuDK = @maPhieuDK
        `);

      await new sql.Request(transaction)
        .input('maPhieuDK', sql.VarChar(20), hv.MaPhieuDK)
        .input('ngay', sql.VarChar(10), ngayDiemDanh)
        .query(`
          UPDATE dbo.PHIEU_HOC_BU
          SET TrangThaiBu = N'DaDiemDanh'
          WHERE MaPhieuDK = @maPhieuDK
            AND NgayHocBu = CAST(@ngay AS DATE)
            AND TrangThaiBu NOT IN (N'DaDiemDanh', N'Huy', N'TuChoi')
        `);
    }

    await transaction.commit();
    started = false;

    const msg = soChuyenDanhGia > 0
      ? `Đã điểm danh cả lớp thành công cho ${danhSach.length} học viên (${soChuyenDanhGia} học viên đủ buổi đã tự chuyển sang Chờ đánh giá)!`
      : `Đã điểm danh cả lớp thành công cho ${danhSach.length} học viên!`;

    res.json({ success: true, soLuong: danhSach.length, soChuyenDanhGia, message: msg });
  } catch (err) {
    if (started) try { await transaction.rollback(); } catch (_) {}
    console.error('Lỗi điểm danh cả lớp:', err);
    res.status(500).json({ error: err.message });
  }
});

// 11b. Cập nhật nhật ký buổi học (NoiDungHoc, CaiThienHomNay) cho 1 lượt điểm danh đã ghi
app.put('/api/giaovien/diem-danh/:maDiemDanh/nhat-ky', async (req, res) => {
  try {
    const maDiemDanh = Number(req.params.maDiemDanh);
    if (!Number.isInteger(maDiemDanh) || maDiemDanh <= 0) {
      return res.status(400).json({ error: 'Mã điểm danh không hợp lệ.' });
    }
    const pool = await poolPromise;
    const ddRes = await pool.request()
      .input('id', sql.Int, maDiemDanh)
      .query(`
        SELECT dd.MaDiemDanh, dd.MaGV, dd.MaPhieuDK, l.MaGV AS MaGVLop
        FROM dbo.DIEM_DANH dd
        JOIN dbo.PHIEU_DANG_KY p ON dd.MaPhieuDK = p.MaPhieuDK
        LEFT JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
        WHERE dd.MaDiemDanh = @id
      `);
    if (!ddRes.recordset.length) {
      return res.status(404).json({ error: 'Không tìm thấy bản ghi điểm danh.' });
    }
    const row = ddRes.recordset[0];
    if (req.user?.roleLane === 'hlv') {
      const sessionMaGV = String(req.user.maGV || '').trim();
      if (String(row.MaGV || '').trim() !== sessionMaGV && String(row.MaGVLop || '').trim() !== sessionMaGV) {
        return res.status(403).json({ error: 'Bạn không có quyền sửa nhật ký buổi học của Huấn luyện viên khác.' });
      }
    }

    const cleanND = req.body?.noiDungHoc !== undefined && req.body?.noiDungHoc !== null
      ? String(req.body.noiDungHoc).trim().slice(0, 300) || null : null;
    const cleanCT = req.body?.caiThienHomNay !== undefined && req.body?.caiThienHomNay !== null
      ? String(req.body.caiThienHomNay).trim().slice(0, 500) || null : null;
    const cleanNote = req.body?.ghiChuKyNang !== undefined && req.body?.ghiChuKyNang !== null
      ? String(req.body.ghiChuKyNang).trim().slice(0, 500) || null : (cleanCT || cleanND || null);

    await pool.request()
      .input('id', sql.Int, maDiemDanh)
      .input('nd', sql.NVarChar(300), cleanND)
      .input('ct', sql.NVarChar(500), cleanCT)
      .input('gc', sql.NVarChar(500), cleanNote)
      .query(`
        UPDATE dbo.DIEM_DANH
        SET NoiDungHoc = @nd,
            CaiThienHomNay = @ct,
            GhiChuKyNang = @gc
        WHERE MaDiemDanh = @id
      `);

    res.json({ success: true, message: 'Đã cập nhật nhật ký tiến độ buổi học!', maDiemDanh, noiDungHoc: cleanND, caiThienHomNay: cleanCT });
  } catch (err) {
    console.error('Lỗi cập nhật nhật ký điểm danh:', err);
    res.status(500).json({ error: err.message });
  }
});

// 12. Hoàn tác (xóa) một lượt điểm danh bị bấm nhầm trong ngày
app.delete('/api/giaovien/diem-danh/:maDiemDanh', async (req, res) => {
  const maDiemDanh = Number(req.params.maDiemDanh);
  const maGV = assertCoachIdentity(req, res, req.query.maGV || req.body?.maGV || '');
  if (!maGV) return;

  if (!maDiemDanh) {
    return res.status(400).json({ error: 'Thiếu mã điểm danh.' });
  }

  const pool = await poolPromise;
  const transaction = new sql.Transaction(pool);
  let started = false;

  try {
    await transaction.begin();
    started = true;

    const ddRes = await new sql.Request(transaction)
      .input('maDD', sql.Int, maDiemDanh)
      .input('maGV', sql.VarChar(20), maGV)
      .query(`
        SELECT
          dd.MaDiemDanh, dd.MaPhieuDK, dd.MaGV,
          CONVERT(VARCHAR(10), dd.NgayDiemDanh, 23) AS NgayDiemDanh,
          ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
          ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
          p.TrangThaiKhoaHoc, p.DanhGiaHLV,
          hv.HoTen
        FROM dbo.DIEM_DANH dd
        JOIN dbo.PHIEU_DANG_KY p ON dd.MaPhieuDK = p.MaPhieuDK
        JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
        JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
        WHERE dd.MaDiemDanh = @maDD AND dd.MaGV = @maGV
      `);

    if (ddRes.recordset.length === 0) {
      await transaction.rollback();
      started = false;
      return res.status(404).json({ error: 'Không tìm thấy lượt điểm danh này hoặc không thuộc quyền của bạn.' });
    }

    const row = ddRes.recordset[0];
    if (row.TrangThaiKhoaHoc === 'DaTotNghiep') {
      await transaction.rollback();
      started = false;
      return res.status(400).json({ error: 'Học viên đã tốt nghiệp, không thể hoàn tác điểm danh.' });
    }

    await new sql.Request(transaction)
      .input('maDD', sql.Int, maDiemDanh)
      .query(`DELETE FROM dbo.DIEM_DANH WHERE MaDiemDanh = @maDD`);

    const soBuoiMoi = Math.max(0, Number(row.SoBuoiDaHoc) - 1);
    const soBuoiChuan = Number(row.SoBuoiChuan || 15);
    let trangThaiMoi = row.TrangThaiKhoaHoc;
    if (row.TrangThaiKhoaHoc === 'ChoDanhGia' && soBuoiMoi < soBuoiChuan && !row.DanhGiaHLV) {
      trangThaiMoi = 'DangHoc';
    }

    await new sql.Request(transaction)
      .input('maPhieuDK', sql.VarChar(20), row.MaPhieuDK)
      .input('soBuoiMoi', sql.Int, soBuoiMoi)
      .input('trangThaiMoi', sql.NVarChar(50), trangThaiMoi)
      .query(`
        UPDATE dbo.PHIEU_DANG_KY
        SET SoBuoiDaHoc = @soBuoiMoi, TrangThaiKhoaHoc = @trangThaiMoi
        WHERE MaPhieuDK = @maPhieuDK
      `);

    // Nếu hôm đó có phiếu học bù vừa chuyển sang DaDiemDanh thì trả lại trạng thái chờ điểm danh
    try {
      await new sql.Request(transaction)
        .input('maPhieuDK', sql.VarChar(20), row.MaPhieuDK)
        .input('ngay', sql.VarChar(10), row.NgayDiemDanh)
        .query(`
          UPDATE dbo.PHIEU_HOC_BU
          SET TrangThaiBu = N'DaXepLich'
          WHERE MaPhieuDK = @maPhieuDK
            AND NgayHocBu = CAST(@ngay AS DATE)
            AND TrangThaiBu = N'DaDiemDanh'
        `);
    } catch (_) {
      try {
        await new sql.Request(transaction)
          .input('maPhieuDK', sql.VarChar(20), row.MaPhieuDK)
          .input('ngay', sql.VarChar(10), row.NgayDiemDanh)
          .query(`
            UPDATE dbo.PHIEU_HOC_BU
            SET TrangThaiBu = N'DaDuyet'
            WHERE MaPhieuDK = @maPhieuDK
              AND NgayHocBu = CAST(@ngay AS DATE)
              AND TrangThaiBu = N'DaDiemDanh'
          `);
      } catch (_) {}
    }

    await transaction.commit();
    started = false;

    res.json({
      success: true,
      message: `Đã hoàn tác lượt điểm danh #${maDiemDanh} của ${row.HoTen} (còn ${soBuoiMoi}/${soBuoiChuan} buổi).`
    });
  } catch (err) {
    if (started) try { await transaction.rollback(); } catch (_) {}
    console.error('Lỗi hoàn tác điểm danh:', err);
    res.status(500).json({ error: err.message });
  }
});

// 13. Lấy danh sách đánh giá & phản hồi từ học viên gửi cho HLV (ẨN DANH tên học viên theo cam kết cổng HV)
app.get('/api/giaovien/:maGV/danh-gia-hoc-vien', async (req, res) => {
  try {
    const maGV = assertCoachIdentity(req, res, req.params.maGV);
    if (!maGV) return;
    const pool = await poolPromise;

    const rs = await pool.request()
      .input('maGV', sql.VarChar(20), maGV)
      .query(`
        SELECT
          dg.MaDanhGia,
          dg.MaGV,
          dg.MaLop,
          dg.SoSao,
          dg.SaoTanTam,
          dg.SaoDeHieu,
          dg.SaoAnToan,
          dg.NhanXet,
          dg.NgayDanhGia,
          dg.NgayCapNhat,
          dg.HienThiTrangChu,
          p.MaLop AS MaLopPDK,
          kh.TenKhoaHoc
        FROM dbo.DANH_GIA_HLV dg
        LEFT JOIN dbo.PHIEU_DANG_KY p ON dg.MaPhieuDK = p.MaPhieuDK
        LEFT JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
        WHERE dg.MaGV = @maGV
        ORDER BY dg.MaDanhGia DESC
      `);

    const danhSach = (rs.recordset || []).map(r => {
      const soSao = Number(r.SoSao || 0);
      return {
        MaDanhGia: r.MaDanhGia,
        MaHV: '',
        TenHocVien: 'Học viên ẩn danh',
        MaPhieuDK: '',
        MaLop: r.MaLop || r.MaLopPDK || '',
        TenKhoaHoc: r.TenKhoaHoc || '',
        SoSao: soSao,
        SaoTanTam: Number(r.SaoTanTam ?? soSao),
        SaoDeHieu: Number(r.SaoDeHieu ?? soSao),
        SaoAnToan: Number(r.SaoAnToan ?? soSao),
        NhanXet: r.NhanXet || '',
        NgayDanhGia: r.NgayCapNhat || r.NgayDanhGia || null,
        HienThiTrangChu: Boolean(r.HienThiTrangChu)
      };
    });

    const tongLuot = danhSach.length;
    const avg = (arr, key) => tongLuot
      ? Number((arr.reduce((s, x) => s + Number(x[key] || 0), 0) / tongLuot).toFixed(1))
      : 0;

    const phanBo = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    danhSach.forEach(x => {
      const s = Math.min(5, Math.max(1, Math.round(x.SoSao || 5)));
      phanBo[s] = (phanBo[s] || 0) + 1;
    });

    res.json({
      thongKe: {
        TongLuot: tongLuot,
        DiemTB: avg(danhSach, 'SoSao'),
        TanTamTB: avg(danhSach, 'SaoTanTam'),
        DeHieuTB: avg(danhSach, 'SaoDeHieu'),
        AnToanTB: avg(danhSach, 'SaoAnToan'),
        PhanBo: phanBo
      },
      danhSach
    });
  } catch (err) {
    console.error('Lỗi lấy đánh giá học viên cho HLV:', err);
    res.status(500).json({ error: err.message });
  }
});

// =========================================================================
// QUẢN LÝ HUẤN LUYỆN VIÊN (GIÁO VIÊN)
// =========================================================================

// 1. Lấy danh sách HLV kèm số lớp đang dạy & tài khoản đăng nhập
app.get('/api/quanly/giaovien', async (req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query(`
      SELECT
        gv.MaGV,
        gv.MaTK,
        gv.HoTen,
        gv.SoDienThoai,
        gv.Email,
        gv.ChuyenMon,
        tk.TenDangNhap,
        tk.TrangThai AS TrangThaiTK,
        (
          SELECT COUNT(*)
          FROM dbo.LOP_HOC l
          WHERE l.MaGV = gv.MaGV AND l.TrangThaiLop <> N'KetThuc'
        ) AS SoLopDangDay,
        (
          SELECT STRING_AGG(l.MaLop + N' (' + l.NhomNgayHoc + N')', N', ')
          FROM dbo.LOP_HOC l
          WHERE l.MaGV = gv.MaGV AND l.TrangThaiLop <> N'KetThuc'
        ) AS DanhSachLop
      FROM dbo.GIAO_VIEN gv
      LEFT JOIN dbo.TAI_KHOAN tk ON gv.MaTK = tk.MaTK
      ORDER BY gv.MaGV
    `);
    res.json(result.recordset);
  } catch (err) {
    console.error('Lỗi lấy danh sách HLV:', err);
    res.status(500).json({ error: err.message });
  }
});

// 2. Thêm HLV mới (Transaction: tự sinh MaTK + MaGV, lưu đồng bộ TAI_KHOAN & GIAO_VIEN)
app.post('/api/quanly/giaovien', async (req, res) => {
  const { hoTen, soDienThoai, email = '', chuyenMon = '', tenDangNhap, matKhau } = req.body;
  const cleanTen = String(hoTen || '').trim();
  const cleanSdt = String(soDienThoai || '').trim();
  const cleanUser = String(tenDangNhap || '').trim();
  const cleanPass = String(matKhau || '').trim();

  if (!cleanTen || !cleanSdt || !cleanUser || !cleanPass) {
    return res.status(400).json({ error: 'Vui lòng nhập đầy đủ Họ tên, SĐT, Tên đăng nhập và Mật khẩu.' });
  }

  const pool = await poolPromise;
  const tx = new sql.Transaction(pool);
  let started = false;

  try {
    await tx.begin();
    started = true;

    const dup = await new sql.Request(tx)
      .input('u', sql.VarChar(50), cleanUser)
      .query(`SELECT 1 FROM dbo.TAI_KHOAN WHERE TenDangNhap = @u`);
    if (dup.recordset.length > 0) {
      throw new Error(`Tên đăng nhập "${cleanUser}" đã tồn tại.`);
    }

    const maTK = await sinhMaTiepTheo(tx, 'dbo.TAI_KHOAN', 'MaTK', 'TK_GV');
    const maGV = await sinhMaTiepTheo(tx, 'dbo.GIAO_VIEN', 'MaGV', 'GV');

    await new sql.Request(tx)
      .input('MaTK', sql.VarChar(20), maTK)
      .input('TenDangNhap', sql.VarChar(50), cleanUser)
      .input('MatKhau', sql.VarChar(100), cleanPass)
      .query(`
        INSERT INTO dbo.TAI_KHOAN (MaTK, TenDangNhap, MatKhau, VaiTro, TrangThai)
        VALUES (@MaTK, @TenDangNhap, @MatKhau, N'GiaoVien', N'HoatDong')
      `);

    await new sql.Request(tx)
      .input('MaGV', sql.VarChar(20), maGV)
      .input('MaTK', sql.VarChar(20), maTK)
      .input('HoTen', sql.NVarChar(100), cleanTen)
      .input('SoDienThoai', sql.VarChar(20), cleanSdt)
      .input('Email', sql.VarChar(100), String(email || '').trim() || null)
      .input('ChuyenMon', sql.NVarChar(255), String(chuyenMon || '').trim())
      .query(`
        INSERT INTO dbo.GIAO_VIEN (MaGV, MaTK, HoTen, SoDienThoai, Email, ChuyenMon)
        VALUES (@MaGV, @MaTK, @HoTen, @SoDienThoai, @Email, @ChuyenMon)
      `);

    await tx.commit();
    started = false;
    res.json({
      message: `Đã thêm HLV "${cleanTen}" (${maGV}) và tạo tài khoản "${cleanUser}" thành công!`,
      maGV,
      maTK
    });
  } catch (err) {
    if (started) {
      try { await tx.rollback(); } catch {}
    }
    res.status(400).json({ error: err.message });
  }
});

// 3. Cập nhật thông tin HLV
app.put('/api/quanly/giaovien/:maGV', async (req, res) => {
  try {
    const { maGV } = req.params;
    const { hoTen, soDienThoai, email = '', chuyenMon = '' } = req.body;
    if (!hoTen || !hoTen.trim()) {
      return res.status(400).json({ error: 'Họ tên HLV không được để trống.' });
    }

    const pool = await poolPromise;
    await pool.request()
      .input('MaGV', sql.VarChar(20), maGV)
      .input('HoTen', sql.NVarChar(100), hoTen.trim())
      .input('SoDienThoai', sql.VarChar(20), String(soDienThoai || '').trim())
      .input('Email', sql.VarChar(100), String(email || '').trim() || null)
      .input('ChuyenMon', sql.NVarChar(255), String(chuyenMon || '').trim())
      .query(`
        UPDATE dbo.GIAO_VIEN
        SET HoTen = @HoTen, SoDienThoai = @SoDienThoai, Email = @Email, ChuyenMon = @ChuyenMon
        WHERE MaGV = @MaGV
      `);

    res.json({ message: `Đã cập nhật hồ sơ HLV ${maGV}.` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
// =========================================================================
// QUẢN LÝ TÍNH LƯƠNG HUẤN LUYỆN VIÊN
// =========================================================================

// Hàm dùng chung để tổng hợp dữ liệu lương tháng (tránh lệch số giữa xem & chốt)
async function tinhDuLieuLuongThang(pool, thang, nam) {
  // 1. Danh sách HLV + Điểm đánh giá + Bảng lương đã chốt (nếu có)
  const qGV = await pool.request()
    .input('Thang', sql.Int, thang)
    .input('Nam', sql.Int, nam)
    .query(`
      SELECT
        gv.MaGV, gv.HoTen, gv.SoDienThoai, gv.ChuyenMon,
        ISNULL(dg.DiemTB, 0) AS DiemDanhGiaTB,
        ISNULL(dg.SoLuotDG, 0) AS SoLuotDanhGia,
        bl.MaBangLuong,
        bl.TrangThai AS TrangThaiLuong,
        bl.SoLuotHopLe AS LuuSoLuotHopLe,
        bl.SoLuotBoSung AS LuuSoLuotBoSung,
        bl.TienCongDay AS LuuTienCongDay,
        bl.ThuongTotNghiepSom AS LuuThuongTNSom,
        bl.ThuongPhuCap AS LuuThuongPhuCap,
        bl.TamUngPhat AS LuuTamUngPhat,
        bl.TongThucLinh AS LuuTongThucLinh,
        bl.GhiChu AS LuuGhiChu,
        bl.NgayChot,
        bl.NgayChiTra
      FROM dbo.GIAO_VIEN gv
      LEFT JOIN (
        SELECT MaGV, CAST(AVG(CAST(SoSao AS FLOAT)) AS DECIMAL(3,1)) AS DiemTB, COUNT(*) AS SoLuotDG
        FROM dbo.DANH_GIA_HLV
        GROUP BY MaGV
      ) dg ON dg.MaGV = gv.MaGV
      LEFT JOIN dbo.BANG_LUONG bl ON bl.MaGV = gv.MaGV AND bl.Thang = @Thang AND bl.Nam = @Nam
      ORDER BY gv.MaGV
    `);

  // 2. Tổng hợp lượt điểm danh theo từng HLV & từng khóa (tính ROW_NUMBER trên toàn bộ lộ trình)
  const qDD = await pool.request()
    .input('Thang', sql.Int, thang)
    .input('Nam', sql.Int, nam)
    .query(`
      WITH DiemDanhRanked AS (
        SELECT
          dd.MaDiemDanh,
          dd.MaPhieuDK,
          dd.MaGV,
          dd.NgayDiemDanh,
          dd.MaCaThucTe,
          ISNULL(dd.LoaiBuoi, N'ChinhKhoa') AS LoaiBuoi,
          pdk.MaKhoaHoc,
          l.MaGV AS MaGVChinh,
          kh.TenKhoaHoc,
          ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
          ISNULL(pdk.DonGiaHLVChot, ISNULL(kh.DonGiaHLV, 0)) AS DonGiaApDung,
          ROW_NUMBER() OVER (
            PARTITION BY dd.MaPhieuDK
            ORDER BY dd.NgayDiemDanh ASC, dd.MaDiemDanh ASC
          ) AS ThuTuBuoi
        FROM dbo.DIEM_DANH dd
        INNER JOIN dbo.PHIEU_DANG_KY pdk ON dd.MaPhieuDK = pdk.MaPhieuDK
        INNER JOIN dbo.KHOA_HOC kh ON pdk.MaKhoaHoc = kh.MaKhoaHoc
        LEFT JOIN dbo.LOP_HOC l ON pdk.MaLop = l.MaLop
      )
      SELECT
        MaGV, MaKhoaHoc, TenKhoaHoc, DonGiaApDung,
        SUM(CASE WHEN ThuTuBuoi <= SoBuoiChuan AND LoaiBuoi <> N'BoSung' THEN 1 ELSE 0 END) AS SoLuotHopLe,
        SUM(CASE WHEN ThuTuBuoi > SoBuoiChuan OR LoaiBuoi = N'BoSung' THEN 1 ELSE 0 END) AS SoLuotBoSung,
        SUM(CASE WHEN ThuTuBuoi <= SoBuoiChuan AND LoaiBuoi <> N'BoSung' AND MaGVChinh IS NOT NULL AND MaGV <> MaGVChinh THEN 1 ELSE 0 END) AS SoLuotDayThay,
        SUM(CASE WHEN ThuTuBuoi <= SoBuoiChuan AND LoaiBuoi <> N'BoSung' THEN DonGiaApDung ELSE 0 END) AS ThanhTien
      FROM DiemDanhRanked
      WHERE MONTH(NgayDiemDanh) = @Thang AND YEAR(NgayDiemDanh) = @Nam
      GROUP BY MaGV, MaKhoaHoc, TenKhoaHoc, DonGiaApDung
      ORDER BY MaGV, MaKhoaHoc
    `);

  // 3. Thưởng hoàn thành sớm (học viên tốt nghiệp trong tháng khi chưa hết 15 buổi -> bù đủ 15 buổi)
  const qTNSom = await pool.request()
    .input('Thang', sql.Int, thang)
    .input('Nam', sql.Int, nam)
    .query(`
      SELECT
        COALESCE(l.MaGV, (
          SELECT TOP 1 dd2.MaGV
          FROM dbo.DIEM_DANH dd2
          WHERE dd2.MaPhieuDK = pdk.MaPhieuDK
          ORDER BY dd2.NgayDiemDanh DESC, dd2.MaDiemDanh DESC
        )) AS MaGV,
        pdk.MaPhieuDK,
        hv.HoTen AS TenHocVien,
        kh.TenKhoaHoc,
        pdk.NgayTotNghiep,
        ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
        CASE
          WHEN ISNULL(pdk.SoBuoiDaHoc, 0) > ISNULL(ddCnt.SoBuoiDD, 0) THEN ISNULL(pdk.SoBuoiDaHoc, 0)
          ELSE ISNULL(ddCnt.SoBuoiDD, 0)
        END AS SoBuoiThucHoc,
        ISNULL(pdk.DonGiaHLVChot, ISNULL(kh.DonGiaHLV, 0)) AS DonGiaApDung
      FROM dbo.PHIEU_DANG_KY pdk
      INNER JOIN dbo.KHOA_HOC kh ON pdk.MaKhoaHoc = kh.MaKhoaHoc
      LEFT JOIN dbo.HOC_VIEN hv ON pdk.MaHV = hv.MaHV
      LEFT JOIN dbo.LOP_HOC l ON pdk.MaLop = l.MaLop
      LEFT JOIN (
        SELECT MaPhieuDK, COUNT(*) AS SoBuoiDD
        FROM dbo.DIEM_DANH
        WHERE ISNULL(LoaiBuoi, N'ChinhKhoa') <> N'BoSung'
        GROUP BY MaPhieuDK
      ) ddCnt ON ddCnt.MaPhieuDK = pdk.MaPhieuDK
      WHERE pdk.TrangThaiKhoaHoc = N'DaTotNghiep'
        AND pdk.NgayTotNghiep IS NOT NULL
        AND MONTH(pdk.NgayTotNghiep) = @Thang
        AND YEAR(pdk.NgayTotNghiep) = @Nam
    `);

  // 4. Đếm số ca lớp nhóm bị vắng đột xuất (chỉ 1 HV đi học) để gợi ý Quản lý xét phụ cấp
  const qCaVang = await pool.request()
    .input('Thang', sql.Int, thang)
    .input('Nam', sql.Int, nam)
    .query(`
      SELECT MaGV, COUNT(*) AS SoCaNhom1HV
      FROM (
        SELECT dd.MaGV, dd.NgayDiemDanh, dd.MaCaThucTe
        FROM dbo.DIEM_DANH dd
        INNER JOIN dbo.PHIEU_DANG_KY pdk ON dd.MaPhieuDK = pdk.MaPhieuDK
        INNER JOIN dbo.KHOA_HOC kh ON pdk.MaKhoaHoc = kh.MaKhoaHoc
        WHERE MONTH(dd.NgayDiemDanh) = @Thang AND YEAR(dd.NgayDiemDanh) = @Nam
        GROUP BY dd.MaGV, dd.NgayDiemDanh, dd.MaCaThucTe
        HAVING COUNT(DISTINCT dd.MaPhieuDK) = 1 AND MAX(kh.SiSoToiDa) >= 5
      ) t
      GROUP BY MaGV
    `);

  const mapCaVang = {};
  for (const r of qCaVang.recordset) mapCaVang[r.MaGV] = r.SoCaNhom1HV;

  return qGV.recordset.map(gv => {
    const chiTietKhoa = qDD.recordset.filter(x => x.MaGV === gv.MaGV);
    const soLuotHopLeTinh = chiTietKhoa.reduce((s, x) => s + Number(x.SoLuotHopLe || 0), 0);
    const soLuotBoSungTinh = chiTietKhoa.reduce((s, x) => s + Number(x.SoLuotBoSung || 0), 0);
    const soLuotDayThay = chiTietKhoa.reduce((s, x) => s + Number(x.SoLuotDayThay || 0), 0);
    const tienCongDayTinh = chiTietKhoa.reduce((s, x) => s + Number(x.ThanhTien || 0), 0);

    const chiTietTNSom = qTNSom.recordset
      .filter(x => x.MaGV === gv.MaGV && x.SoBuoiThucHoc >= 1 && x.SoBuoiThucHoc < x.SoBuoiChuan)
      .map(x => {
        const soBuoiBu = x.SoBuoiChuan - x.SoBuoiThucHoc;
        return {
          ...x,
          SoBuoiBu: soBuoiBu,
          TienThuong: soBuoiBu * Number(x.DonGiaApDung || 0)
        };
      });
    const thuongTNSomTinh = chiTietTNSom.reduce((s, x) => s + x.TienThuong, 0);

    const daChiTra = gv.TrangThaiLuong === 'DaChiTra';
    const soLuotHopLe = daChiTra ? Number(gv.LuuSoLuotHopLe || 0) : soLuotHopLeTinh;
    const soLuotBoSung = daChiTra ? Number(gv.LuuSoLuotBoSung || 0) : soLuotBoSungTinh;
    const tienCongDay = daChiTra ? Number(gv.LuuTienCongDay || 0) : tienCongDayTinh;
    const thuongTotNghiepSom = daChiTra ? Number(gv.LuuThuongTNSom || 0) : thuongTNSomTinh;
    const thuongPhuCap = Number(gv.LuuThuongPhuCap || 0);
    const tamUngPhat = Number(gv.LuuTamUngPhat || 0);
    const tongThucLinh = daChiTra
      ? Number(gv.LuuTongThucLinh || 0)
      : Math.max(0, tienCongDay + thuongTotNghiepSom + thuongPhuCap - tamUngPhat);

    return {
      MaGV: gv.MaGV,
      HoTen: gv.HoTen,
      SoDienThoai: gv.SoDienThoai,
      ChuyenMon: gv.ChuyenMon,
      DiemDanhGiaTB: Number(gv.DiemDanhGiaTB || 0),
      SoLuotDanhGia: Number(gv.SoLuotDanhGia || 0),
      MaBangLuong: gv.MaBangLuong || null,
      TrangThai: gv.TrangThaiLuong || 'ChuaChot',
      SoLuotHopLe: soLuotHopLe,
      SoLuotBoSung: soLuotBoSung,
      SoLuotDayThay: soLuotDayThay,
      SoCaNhom1HV: mapCaVang[gv.MaGV] || 0,
      TienCongDay: tienCongDay,
      ThuongTotNghiepSom: thuongTotNghiepSom,
      ThuongPhuCap: thuongPhuCap,
      TamUngPhat: tamUngPhat,
      TongThucLinh: tongThucLinh,
      GhiChu: gv.LuuGhiChu || '',
      NgayChot: gv.NgayChot,
      NgayChiTra: gv.NgayChiTra,
      ChiTietKhoa: chiTietKhoa,
      ChiTietTNSom: chiTietTNSom
    };
  });
}

// 1. Lấy bảng tính lương theo Tháng / Năm
app.get('/api/quanly/luong', async (req, res) => {
  try {
    const now = new Date();
    const thang = parseInt(req.query.thang, 10) || (now.getMonth() + 1);
    const nam = parseInt(req.query.nam, 10) || now.getFullYear();
    const pool = await poolPromise;
    const data = await tinhDuLieuLuongThang(pool, thang, nam);
    res.json({ thang, nam, danhSach: data });
  } catch (err) {
    console.error('Lỗi tính lương HLV:', err);
    res.status(500).json({ error: err.message });
  }
});

// 2. Chốt lương 1 chạm (lưu cứng vào BANG_LUONG, chặn sửa nếu đã chi trả)
app.post('/api/quanly/luong/chot', async (req, res) => {
  try {
    const { maGV, thang, nam, thuongPhuCap = 0, tamUngPhat = 0, ghiChu = '' } = req.body;
    const t = parseInt(thang, 10);
    const n = parseInt(nam, 10);
    if (!maGV || !t || !n) {
      return res.status(400).json({ error: 'Thiếu thông tin HLV, Tháng hoặc Năm.' });
    }

    const pool = await poolPromise;
    const check = await pool.request()
      .input('MaGV', sql.VarChar(20), maGV)
      .input('Thang', sql.Int, t)
      .input('Nam', sql.Int, n)
      .query(`SELECT MaBangLuong, TrangThai FROM dbo.BANG_LUONG WHERE MaGV = @MaGV AND Thang = @Thang AND Nam = @Nam`);

    if (check.recordset.length > 0 && check.recordset[0].TrangThai === 'DaChiTra') {
      return res.status(400).json({ error: 'Bảng lương kỳ này đã chi trả và bị khóa, không thể chốt lại.' });
    }

    const ds = await tinhDuLieuLuongThang(pool, t, n);
    const item = ds.find(x => x.MaGV === maGV);
    if (!item) return res.status(404).json({ error: 'Không tìm thấy HLV.' });

    const thuong = Math.max(0, Number(thuongPhuCap) || 0);
    const phat = Math.max(0, Number(tamUngPhat) || 0);
    const tong = Math.max(0, item.TienCongDay + item.ThuongTotNghiepSom + thuong - phat);

    if (check.recordset.length > 0) {
      await pool.request()
        .input('MaBangLuong', sql.Int, check.recordset[0].MaBangLuong)
        .input('SoLuotHopLe', sql.Int, item.SoLuotHopLe)
        .input('SoLuotBoSung', sql.Int, item.SoLuotBoSung)
        .input('TienCongDay', sql.Decimal(18, 0), item.TienCongDay)
        .input('ThuongTNSom', sql.Decimal(18, 0), item.ThuongTotNghiepSom)
        .input('ThuongPhuCap', sql.Decimal(18, 0), thuong)
        .input('TamUngPhat', sql.Decimal(18, 0), phat)
        .input('TongThucLinh', sql.Decimal(18, 0), tong)
        .input('DiemTB', sql.Decimal(3, 1), item.DiemDanhGiaTB)
        .input('GhiChu', sql.NVarChar(300), String(ghiChu || '').trim())
        .query(`
          UPDATE dbo.BANG_LUONG
          SET SoLuotHopLe = @SoLuotHopLe,
              SoLuotBoSung = @SoLuotBoSung,
              TienCongDay = @TienCongDay,
              ThuongTotNghiepSom = @ThuongTNSom,
              ThuongPhuCap = @ThuongPhuCap,
              TamUngPhat = @TamUngPhat,
              TongThucLinh = @TongThucLinh,
              DiemDanhGiaTB = @DiemTB,
              GhiChu = @GhiChu,
              NgayChot = GETDATE()
          WHERE MaBangLuong = @MaBangLuong
        `);
    } else {
      await pool.request()
        .input('MaGV', sql.VarChar(20), maGV)
        .input('Thang', sql.Int, t)
        .input('Nam', sql.Int, n)
        .input('SoLuotHopLe', sql.Int, item.SoLuotHopLe)
        .input('SoLuotBoSung', sql.Int, item.SoLuotBoSung)
        .input('TienCongDay', sql.Decimal(18, 0), item.TienCongDay)
        .input('ThuongTNSom', sql.Decimal(18, 0), item.ThuongTotNghiepSom)
        .input('ThuongPhuCap', sql.Decimal(18, 0), thuong)
        .input('TamUngPhat', sql.Decimal(18, 0), phat)
        .input('TongThucLinh', sql.Decimal(18, 0), tong)
        .input('DiemTB', sql.Decimal(3, 1), item.DiemDanhGiaTB)
        .input('GhiChu', sql.NVarChar(300), String(ghiChu || '').trim())
        .query(`
          INSERT INTO dbo.BANG_LUONG
            (MaGV, Thang, Nam, SoLuotHopLe, SoLuotBoSung, TienCongDay, ThuongTotNghiepSom, ThuongPhuCap, TamUngPhat, TongThucLinh, DiemDanhGiaTB, TrangThai, GhiChu)
          VALUES
            (@MaGV, @Thang, @Nam, @SoLuotHopLe, @SoLuotBoSung, @TienCongDay, @ThuongTNSom, @ThuongPhuCap, @TamUngPhat, @TongThucLinh, @DiemTB, N'ChoThanhToan', @GhiChu)
        `);
    }

    res.json({ message: `Đã chốt lương tháng ${t}/${n} cho HLV ${item.HoTen} (${tong.toLocaleString('vi-VN')}đ).` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 3. Xác nhận đã chi trả (khóa vĩnh viễn lịch sử kỳ lương)
app.put('/api/quanly/luong/:maBangLuong/chitra', async (req, res) => {
  try {
    const id = parseInt(req.params.maBangLuong, 10);
    const pool = await poolPromise;
    await pool.request()
      .input('Id', sql.Int, id)
      .query(`
        UPDATE dbo.BANG_LUONG
        SET TrangThai = N'DaChiTra', NgayChiTra = GETDATE()
        WHERE MaBangLuong = @Id
      `);
    res.json({ message: 'Đã xác nhận chi trả và khóa bảng lương kỳ này.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
// API công khai lấy đánh giá đã ghim từ bảng DANH_GIA_HLV hiển thị ra trang chủ
app.get('/api/public/danh-gia', async (req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query(`
      SELECT TOP 6
        dg.MaDanhGia,
        dg.SoSao,
        dg.NhanXet,
        COALESCE(dg.NgayCapNhat, dg.NgayDanhGia) AS NgayDanhGia,
        gv.HoTen AS TenGV,
        hv.HoTen AS TenHV,
        kh.TenKhoaHoc
      FROM dbo.DANH_GIA_HLV dg
      LEFT JOIN dbo.GIAO_VIEN gv    ON dg.MaGV = gv.MaGV
      LEFT JOIN dbo.HOC_VIEN hv     ON dg.MaHV = hv.MaHV
      LEFT JOIN dbo.PHIEU_DANG_KY p ON dg.MaPhieuDK = p.MaPhieuDK
      LEFT JOIN dbo.KHOA_HOC kh     ON p.MaKhoaHoc = kh.MaKhoaHoc
      WHERE ISNULL(dg.HienThiTrangChu, 0) = 1
      ORDER BY COALESCE(dg.NgayCapNhat, dg.NgayDanhGia) DESC;
    `);

    res.json(result.recordset || []);
  } catch (err) {
    console.error('Lỗi lấy đánh giá trang chủ:', err);
    res.status(500).json({ error: err.message });
  }
});
// =========================================================================
// ĐÁNH GIÁ HLV & PHẢN HỒI LÊN TRUNG TÂM (3 VAI TRÒ: HỌC VIÊN / QUẢN LÝ / HLV)
// =========================================================================

// 1. Học viên tải: Map HLV theo phiếu + Danh sách đánh giá đã gửi + Danh sách phản hồi đã gửi
app.get('/api/hocvien/:maHV/danhgia-phanhoi', async (req, res) => {
    try {
        const maHV = String(req.params.maHV || '').trim();
        const pool = await poolPromise;
        const hvThuocTK = await getStudentIdsForMaTK(pool, req.user.maTK);
        if (!hvThuocTK.includes(maHV)) {
            return res.status(403).json({ error: 'Bạn không có quyền xem đánh giá/phản hồi của học viên thuộc tài khoản khác.' });
        }
        const result = await pool.request()
            .input('maHV', sql.VarChar(20), maHV)
            .query(`
                -- Map MaPhieuDK -> Lop + HLV
                SELECT
                    p.MaPhieuDK,
                    p.MaLop,
                    l.MaGV,
                    gv.HoTen AS TenGV
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.LOP_HOC l    ON p.MaLop = l.MaLop
                JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
                WHERE p.MaHV = @maHV AND p.MaLop IS NOT NULL;

                -- Các đánh giá HLV học viên đã gửi
                SELECT
                    dg.MaDanhGia,
                    dg.MaPhieuDK,
                    dg.MaLop,
                    dg.MaGV,
                    gv.HoTen AS TenGV,
                    dg.SoSao,
                    dg.SaoTanTam,
                    dg.SaoDeHieu,
                    dg.SaoAnToan,
                    dg.NhanXet,
                    dg.NgayDanhGia,
                    dg.NgayCapNhat
                FROM dbo.DANH_GIA_HLV dg
                JOIN dbo.GIAO_VIEN gv ON dg.MaGV = gv.MaGV
                WHERE dg.MaHV = @maHV
                ORDER BY dg.NgayDanhGia DESC;

                -- Các phản hồi riêng tư học viên gửi lên trung tâm
                SELECT
                    ph.MaPhanHoi,
                    ph.MaPhieuDK,
                    ph.MaLop,
                    ph.MaGV,
                    gv.HoTen AS TenGV,
                    kh.TenKhoaHoc,
                    ph.LoaiPhanHoi,
                    ph.TieuDe,
                    ph.NoiDung,
                    ph.TrangThai,
                    ph.PhanHoiQuanLy,
                    ql.HoTen AS TenQuanLy,
                    ph.NgayGui,
                    ph.NgayXuLy
                FROM dbo.PHAN_HOI_TRUNG_TAM ph
                LEFT JOIN dbo.GIAO_VIEN gv     ON ph.MaGV = gv.MaGV
                LEFT JOIN dbo.QUAN_LY ql       ON ph.MaQL = ql.MaQL
                LEFT JOIN dbo.PHIEU_DANG_KY p  ON ph.MaPhieuDK = p.MaPhieuDK
                LEFT JOIN dbo.KHOA_HOC kh      ON p.MaKhoaHoc = kh.MaKhoaHoc
                WHERE ph.MaHV = @maHV
                ORDER BY ph.NgayGui DESC;
            `);

        res.json({
            hlvTheoPhieu: result.recordsets[0] || [],
            danhGia: result.recordsets[1] || [],
            phanHoi: result.recordsets[2] || []
        });
    } catch (err) {
        console.error('Lỗi tải đánh giá & phản hồi học viên:', err);
        res.status(500).json({ error: err.message });
    }
});

// 2. Học viên gửi / cập nhật đánh giá HLV theo MaPhieuDK (chống IDOR theo req.user.maTK)
app.post('/api/danhgia-hlv', async (req, res) => {
    try {
        const { maPhieuDK, maHV: reqMaHV, soSao, saoTanTam, saoDeHieu, saoAnToan, nhanXet } = req.body;
        const sao = Number(soSao);
        if (!maPhieuDK || !sao || sao < 1 || sao > 5) {
            return res.status(400).json({ error: 'Vui lòng chọn số sao hợp lệ (từ 1 đến 5).' });
        }

        const pool = await poolPromise;
        const hvThuocTK = await getStudentIdsForMaTK(pool, req.user.maTK);
        const cleanReqMaHV = String(reqMaHV || '').trim();
        if (cleanReqMaHV && !hvThuocTK.includes(cleanReqMaHV)) {
            return res.status(403).json({ error: 'Bạn không có quyền gửi đánh giá thay cho học viên thuộc tài khoản khác.' });
        }

        // Xác thực phiếu thuộc đúng tài khoản req.user.maTK, đã duyệt, đã xếp lớp và đã học ít nhất 1 buổi
        const check = await pool.request()
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .query(`
                SELECT p.MaPhieuDK, p.MaHV, hv.MaTK AS HV_MaTK, p.MaLop, l.MaGV,
                       p.TrangThaiDuyet, ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc
                FROM dbo.PHIEU_DANG_KY p
                JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
                LEFT JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
                WHERE p.MaPhieuDK = @maPhieuDK
            `);

        if (!check.recordset.length) {
            return res.status(404).json({ error: 'Không tìm thấy phiếu đăng ký để đánh giá.' });
        }
        const row = check.recordset[0];
        if (String(row.HV_MaTK || '').trim() !== req.user.maTK || (cleanReqMaHV && row.MaHV !== cleanReqMaHV)) {
            return res.status(403).json({ error: 'Phiếu đăng ký này không thuộc tài khoản đang đăng nhập.' });
        }
        if (row.TrangThaiDuyet !== 'DaDuyet' || !row.MaLop || !row.MaGV) {
            return res.status(400).json({ error: 'Chỉ có thể đánh giá HLV cho lớp đã duyệt và đã xếp lịch học.' });
        }
        if (Number(row.SoBuoiDaHoc || 0) < 1) {
            return res.status(400).json({ error: 'Bạn cần hoàn thành ít nhất 1 buổi học trước khi gửi đánh giá Huấn luyện viên.' });
        }

        const maHV = row.MaHV;
        const { MaLop, MaGV } = row;
        await pool.request()
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .input('maHV', sql.VarChar(20), maHV)
            .input('maLop', sql.VarChar(20), MaLop)
            .input('maGV', sql.VarChar(20), MaGV)
            .input('soSao', sql.TinyInt, sao)
            .input('saoTanTam', sql.TinyInt, saoTanTam ? Number(saoTanTam) : null)
            .input('saoDeHieu', sql.TinyInt, saoDeHieu ? Number(saoDeHieu) : null)
            .input('saoAnToan', sql.TinyInt, saoAnToan ? Number(saoAnToan) : null)
            .input('nhanXet', sql.NVarChar(500), (nhanXet || '').trim() || null)
            .query(`
                IF EXISTS (SELECT 1 FROM dbo.DANH_GIA_HLV WHERE MaPhieuDK = @maPhieuDK)
                BEGIN
                    UPDATE dbo.DANH_GIA_HLV
                    SET SoSao       = @soSao,
                        SaoTanTam   = @saoTanTam,
                        SaoDeHieu   = @saoDeHieu,
                        SaoAnToan   = @saoAnToan,
                        NhanXet     = @nhanXet,
                        NgayCapNhat = GETDATE()
                    WHERE MaPhieuDK = @maPhieuDK;
                END
                ELSE
                BEGIN
                    INSERT INTO dbo.DANH_GIA_HLV
                        (MaPhieuDK, MaHV, MaLop, MaGV, SoSao, SaoTanTam, SaoDeHieu, SaoAnToan, NhanXet)
                    VALUES
                        (@maPhieuDK, @maHV, @maLop, @maGV, @soSao, @saoTanTam, @saoDeHieu, @saoAnToan, @nhanXet);
                END
            `);

        res.json({ message: 'Đã lưu đánh giá HLV thành công! Cảm ơn bạn đã góp ý.' });
    } catch (err) {
        console.error('Lỗi lưu đánh giá HLV:', err);
        res.status(500).json({ error: err.message });
    }
});

// 3. Học viên gửi phản hồi / khiếu nại riêng tư lên Trung tâm (HLV không thấy, chống IDOR)
app.post('/api/phanhoi', async (req, res) => {
    try {
        const { maHV: reqMaHV, maPhieuDK, loaiPhanHoi, tieuDe, noiDung } = req.body;
        if (!loaiPhanHoi || !tieuDe?.trim() || !noiDung?.trim()) {
            return res.status(400).json({ error: 'Vui lòng nhập đầy đủ loại phản hồi, tiêu đề và nội dung.' });
        }

        const pool = await poolPromise;
        const hvThuocTK = await getStudentIdsForMaTK(pool, req.user.maTK);
        const cleanMaHV = String(reqMaHV || '').trim();
        if (cleanMaHV && !hvThuocTK.includes(cleanMaHV)) {
            return res.status(403).json({ error: 'Bạn không có quyền gửi phản hồi thay cho học viên thuộc tài khoản khác.' });
        }
        const maHV = cleanMaHV || hvThuocTK[0] || '';
        if (!maHV) {
            return res.status(400).json({ error: 'Không tìm thấy hồ sơ học viên gắn với tài khoản của bạn.' });
        }

        let maLop = null;
        let maGV = null;

        if (maPhieuDK) {
            const pRes = await pool.request()
                .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
                .query(`
                    SELECT p.MaHV, hv.MaTK AS HV_MaTK, p.MaLop, l.MaGV
                    FROM dbo.PHIEU_DANG_KY p
                    JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
                    LEFT JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
                    WHERE p.MaPhieuDK = @maPhieuDK
                `);
            if (pRes.recordset.length) {
                const pRow = pRes.recordset[0];
                if (String(pRow.HV_MaTK || '').trim() !== req.user.maTK || pRow.MaHV !== maHV) {
                    return res.status(403).json({ error: 'Phiếu đăng ký không thuộc tài khoản đang đăng nhập.' });
                }
                maLop = pRow.MaLop;
                maGV = pRow.MaGV;
            }
        }

        await pool.request()
            .input('maHV', sql.VarChar(20), maHV)
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK || null)
            .input('maLop', sql.VarChar(20), maLop)
            .input('maGV', sql.VarChar(20), maGV)
            .input('loaiPhanHoi', sql.NVarChar(60), loaiPhanHoi.trim())
            .input('tieuDe', sql.NVarChar(150), tieuDe.trim())
            .input('noiDung', sql.NVarChar(1000), noiDung.trim())
            .query(`
                INSERT INTO dbo.PHAN_HOI_TRUNG_TAM
                    (MaHV, MaPhieuDK, MaLop, MaGV, LoaiPhanHoi, TieuDe, NoiDung, TrangThai)
                VALUES
                    (@maHV, @maPhieuDK, @maLop, @maGV, @loaiPhanHoi, @tieuDe, @noiDung, N'MoiGui')
            `);

        res.json({ message: 'Đã gửi phản hồi riêng tư tới Quản lý trung tâm.' });
    } catch (err) {
        console.error('Lỗi gửi phản hồi trung tâm:', err);
        res.status(500).json({ error: err.message });
    }
});

// 4. Quản lý xem thống kê & chi tiết đánh giá HLV (có đầy đủ thông tin để kiểm chứng)
app.get('/api/quanly/danhgia-hlv', async (req, res) => {
    try {
        const maGV = req.query.maGV && req.query.maGV !== 'ALL' ? req.query.maGV : null;
        const pool = await poolPromise;
        const result = await pool.request()
            .input('maGV', sql.VarChar(20), maGV)
            .query(`
                -- Điểm trung bình theo từng HLV
                SELECT
                    gv.MaGV,
                    gv.HoTen,
                    gv.ChuyenMon,
                    COUNT(dg.MaDanhGia) AS SoLuotDanhGia,
                    ISNULL(ROUND(AVG(CAST(dg.SoSao AS FLOAT)), 1), 0) AS DiemTrungBinh,
                    ISNULL(ROUND(AVG(CAST(dg.SaoTanTam AS FLOAT)), 1), 0) AS TBTanTam,
                    ISNULL(ROUND(AVG(CAST(dg.SaoDeHieu AS FLOAT)), 1), 0) AS TBDeHieu,
                    ISNULL(ROUND(AVG(CAST(dg.SaoAnToan AS FLOAT)), 1), 0) AS TBAnToan
                FROM dbo.GIAO_VIEN gv
                LEFT JOIN dbo.DANH_GIA_HLV dg ON gv.MaGV = dg.MaGV
                WHERE (@maGV IS NULL OR gv.MaGV = @maGV)
                GROUP BY gv.MaGV, gv.HoTen, gv.ChuyenMon
                ORDER BY DiemTrungBinh DESC, SoLuotDanhGia DESC;

                -- Chi tiết từng lượt đánh giá
                SELECT
                    dg.MaDanhGia,
                    dg.MaPhieuDK,
                    dg.MaLop,
                    dg.MaGV,
                    gv.HoTen AS TenGV,
                    dg.MaHV,
                    hv.HoTen AS TenHocVien,
                    kh.TenKhoaHoc,
                    dg.SoSao,
                    dg.SaoTanTam,
                    dg.SaoDeHieu,
                    dg.SaoAnToan,
                    dg.NhanXet,
                    dg.NgayDanhGia,
                    dg.NgayCapNhat,
                    ISNULL(dg.HienThiTrangChu, 0) AS HienThiTrangChu
                FROM dbo.DANH_GIA_HLV dg
                LEFT JOIN dbo.GIAO_VIEN gv    ON dg.MaGV = gv.MaGV
                LEFT JOIN dbo.HOC_VIEN hv     ON dg.MaHV = hv.MaHV
                LEFT JOIN dbo.PHIEU_DANG_KY p ON dg.MaPhieuDK = p.MaPhieuDK
                LEFT JOIN dbo.KHOA_HOC kh     ON p.MaKhoaHoc = kh.MaKhoaHoc
                WHERE (@maGV IS NULL OR dg.MaGV = @maGV)
                ORDER BY COALESCE(dg.NgayCapNhat, dg.NgayDanhGia) DESC;
            `);

        res.json({
            thongKeHLV: result.recordsets[0] || [],
            chiTiet: result.recordsets[1] || []
        });
    } catch (err) {
        console.error('Lỗi lấy đánh giá HLV (quản lý):', err);
        res.status(500).json({ error: err.message });
    }
});

// 4A. HLV xem đánh giá của riêng mình (ẨN DANH hoàn toàn học viên, không lộ phản hồi nội bộ)
app.get('/api/giaovien/:maGV/danhgia', async (req, res) => {
    try {
        const maGV = assertCoachIdentity(req, res, req.params.maGV);
        if (!maGV) return;
        const pool = await poolPromise;
        const result = await pool.request()
            .input('maGV', sql.VarChar(20), maGV)
            .query(`
                SELECT
                    COUNT(*) AS SoLuotDanhGia,
                    ISNULL(ROUND(AVG(CAST(SoSao AS FLOAT)), 1), 0) AS DiemTrungBinh,
                    ISNULL(ROUND(AVG(CAST(SaoTanTam AS FLOAT)), 1), 0) AS TBTanTam,
                    ISNULL(ROUND(AVG(CAST(SaoDeHieu AS FLOAT)), 1), 0) AS TBDeHieu,
                    ISNULL(ROUND(AVG(CAST(SaoAnToan AS FLOAT)), 1), 0) AS TBAnToan
                FROM dbo.DANH_GIA_HLV
                WHERE MaGV = @maGV;

                SELECT
                    dg.MaLop,
                    kh.TenKhoaHoc,
                    dg.SoSao,
                    dg.SaoTanTam,
                    dg.SaoDeHieu,
                    dg.SaoAnToan,
                    dg.NhanXet,
                    COALESCE(dg.NgayCapNhat, dg.NgayDanhGia) AS NgayDanhGia
                FROM dbo.DANH_GIA_HLV dg
                LEFT JOIN dbo.PHIEU_DANG_KY p ON dg.MaPhieuDK = p.MaPhieuDK
                LEFT JOIN dbo.KHOA_HOC kh     ON p.MaKhoaHoc = kh.MaKhoaHoc
                WHERE dg.MaGV = @maGV
                ORDER BY COALESCE(dg.NgayCapNhat, dg.NgayDanhGia) DESC;
            `);

        res.json({
            tongQuan: result.recordsets[0][0] || { SoLuotDanhGia: 0, DiemTrungBinh: 0, TBTanTam: 0, TBDeHieu: 0, TBAnToan: 0 },
            nhanXetAnDanh: result.recordsets[1] || []
        });
    } catch (err) {
        console.error('Lỗi lấy đánh giá ẩn danh HLV:', err);
        res.status(500).json({ error: err.message });
    }
});

// 5. Quản lý bật / tắt ghim đánh giá lên Trang chủ
app.put('/api/quanly/danhgia-hlv/:maPhieuDK/ghim', async (req, res) => {
    try {
        const maPhieuDK = String(req.params.maPhieuDK || '').trim();
        const hienThi = req.body.hienThi ? 1 : 0;
        const pool = await poolPromise;

        const result = await pool.request()
            .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
            .input('hienThi', sql.Bit, hienThi)
            .query(`
                UPDATE dbo.DANH_GIA_HLV
                SET HienThiTrangChu = @hienThi
                WHERE MaPhieuDK = @maPhieuDK
            `);

        if (!result.rowsAffected[0]) {
            return res.status(404).json({ error: 'Không tìm thấy đánh giá để cập nhật.' });
        }

        res.json({
            message: hienThi ? 'Đã ghim nhận xét lên Trang chủ!' : 'Đã gỡ nhận xét khỏi Trang chủ.',
            hienThi: Boolean(hienThi)
        });
    } catch (err) {
        console.error('Lỗi ghim đánh giá lên Trang chủ:', err);
        res.status(500).json({ error: err.message });
    }
});

// 5A. API công khai lấy các đánh giá đã ghim hiển thị trên index.html
app.get('/api/public/danhgia-trangchu', async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT TOP 6
                dg.MaPhieuDK,
                dg.SoSao,
                dg.NhanXet,
                COALESCE(dg.NgayCapNhat, dg.NgayDanhGia) AS NgayGui,
                hv.HoTen AS TenHocVien,
                kh.TenKhoaHoc,
                gv.HoTen AS TenGV
            FROM dbo.DANH_GIA_HLV dg
            LEFT JOIN dbo.GIAO_VIEN gv    ON dg.MaGV = gv.MaGV
            LEFT JOIN dbo.HOC_VIEN hv     ON dg.MaHV = hv.MaHV
            LEFT JOIN dbo.PHIEU_DANG_KY p ON dg.MaPhieuDK = p.MaPhieuDK
            LEFT JOIN dbo.KHOA_HOC kh     ON p.MaKhoaHoc = kh.MaKhoaHoc
            WHERE ISNULL(dg.HienThiTrangChu, 0) = 1
            ORDER BY COALESCE(dg.NgayCapNhat, dg.NgayDanhGia) DESC;
        `);

        res.json(result.recordset || []);
    } catch (err) {
        console.error('Lỗi lấy đánh giá trang chủ:', err);
        res.status(500).json({ error: err.message });
    }
});

// 6. Quản lý xem toàn bộ phản hồi / khiếu nại từ học viên
app.get('/api/quanly/phanhoi', async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT
                ph.MaPhanHoi,
                ph.MaHV,
                hv.HoTen AS TenHocVien,
                ph.MaPhieuDK,
                ph.MaLop,
                ph.MaGV,
                gv.HoTen AS TenGV,
                kh.TenKhoaHoc,
                ph.LoaiPhanHoi,
                ph.TieuDe,
                ph.NoiDung,
                ph.TrangThai,
                ph.PhanHoiQuanLy,
                ph.MaQL,
                ql.HoTen AS TenQuanLy,
                ph.NgayGui,
                ph.NgayXuLy
            FROM dbo.PHAN_HOI_TRUNG_TAM ph
            JOIN dbo.HOC_VIEN hv          ON ph.MaHV = hv.MaHV
            LEFT JOIN dbo.GIAO_VIEN gv    ON ph.MaGV = gv.MaGV
            LEFT JOIN dbo.QUAN_LY ql      ON ph.MaQL = ql.MaQL
            LEFT JOIN dbo.PHIEU_DANG_KY p ON ph.MaPhieuDK = p.MaPhieuDK
            LEFT JOIN dbo.KHOA_HOC kh     ON p.MaKhoaHoc = kh.MaKhoaHoc
            ORDER BY
                CASE ph.TrangThai WHEN N'MoiGui' THEN 1 WHEN N'DangXuLy' THEN 2 ELSE 3 END,
                ph.NgayGui DESC;
        `);

        const list = result.recordset || [];
        const soMoiGui = list.filter(x => x.TrangThai === 'MoiGui').length;
        res.json({ soMoiGui, danhSach: list });
    } catch (err) {
        console.error('Lỗi tải danh sách phản hồi:', err);
        res.status(500).json({ error: err.message });
    }
});

// 7. Quản lý cập nhật trạng thái và trả lời phản hồi của học viên
app.put('/api/quanly/phanhoi/:maPhanHoi', async (req, res) => {
    try {
        const maPhanHoi = Number(req.params.maPhanHoi);
        const { trangThai, phanHoiQuanLy, maQL } = req.body;
        if (!['MoiGui', 'DangXuLy', 'DaXuLy'].includes(trangThai)) {
            return res.status(400).json({ error: 'Trạng thái không hợp lệ.' });
        }

        const pool = await poolPromise;
        await pool.request()
            .input('maPhanHoi', sql.Int, maPhanHoi)
            .input('trangThai', sql.NVarChar(30), trangThai)
            .input('phanHoiQuanLy', sql.NVarChar(1000), (phanHoiQuanLy || '').trim() || null)
            .input('maQL', sql.VarChar(20), maQL || null)
            .query(`
                UPDATE dbo.PHAN_HOI_TRUNG_TAM
                SET TrangThai     = @trangThai,
                    PhanHoiQuanLy = @phanHoiQuanLy,
                    MaQL          = @maQL,
                    NgayXuLy      = GETDATE()
                WHERE MaPhanHoi = @maPhanHoi
            `);

        res.json({ message: 'Đã cập nhật xử lý phản hồi thành công.' });
    } catch (err) {
        console.error('Lỗi cập nhật phản hồi:', err);
        res.status(500).json({ error: err.message });
    }
});
// API lấy dữ liệu chi tiết để in Biên lai thu học phí
app.get('/api/bien-lai-hoc-phi/:maPhieuDK', async (req, res) => {
    try {
        const maPhieuDK = req.params.maPhieuDK;
        const request = new sql.Request();
        request.input('maPhieuDK', sql.VarChar(20), maPhieuDK);

        const rsPhieu = await request.query(`
            SELECT * FROM dbo.PHIEU_DANG_KY WHERE MaPhieuDK = @maPhieuDK
        `);
        if (!rsPhieu.recordset.length) {
            return res.status(404).json({ error: 'Không tìm thấy phiếu đăng ký.' });
        }
        const phieu = rsPhieu.recordset[0];

        // Lấy thông tin học viên
        let hv = {};
        if (phieu.MaHV) {
            const reqHV = new sql.Request();
            reqHV.input('maHV', sql.VarChar(20), phieu.MaHV);
            const rsHV = await reqHV.query(`SELECT * FROM dbo.HOC_VIEN WHERE MaHV = @maHV`);
            hv = rsHV.recordset[0] || {};
        }

        // Lấy thông tin lớp học
        let lop = {};
        if (phieu.MaLop) {
            const reqLop = new sql.Request();
            reqLop.input('maLop', sql.VarChar(20), phieu.MaLop);
            const rsLop = await reqLop.query(`SELECT * FROM dbo.LOP_HOC WHERE MaLop = @maLop`);
            lop = rsLop.recordset[0] || {};
        }

        // Lấy thông tin khóa học
        let khoa = {};
        const maKH = lop.MaKH || lop.MaKhoaHoc || phieu.MaKH || phieu.MaKhoaHoc;
        if (maKH) {
            const reqKH = new sql.Request();
            reqKH.input('maKH', sql.VarChar(20), maKH);
            try {
                const rsKH = await reqKH.query(`SELECT * FROM dbo.KHOA_HOC WHERE MaKH = @maKH`);
                khoa = rsKH.recordset[0] || {};
            } catch (_) {
                const rsKH = await reqKH.query(`SELECT * FROM dbo.KHOA_HOC WHERE MaKhoaHoc = @maKH`);
                khoa = rsKH.recordset[0] || {};
            }
        }

        // Lấy thông tin ca / suất học của lớp (nếu có)
        let suatHoc = lop.LichHoc || lop.SuatHoc || '';
        if (!suatHoc && phieu.MaLop) {
            try {
                const reqCa = new sql.Request();
                reqCa.input('maLop', sql.VarChar(20), phieu.MaLop);
                const rsCa = await reqCa.query(`
                    SELECT c.*
                    FROM dbo.LOP_CA_HOC lc
                    JOIN dbo.CA_HOC c ON lc.MaCa = c.MaCa
                    WHERE lc.MaLop = @maLop
                `);
                if (rsCa.recordset.length) {
                    suatHoc = rsCa.recordset.map(c => {
                        const thu = c.Thu || c.NgayHoc || c.TenCa || '';
                        const gio = (c.GioBatDau && c.GioKetThuc)
                            ? `${String(c.GioBatDau).slice(0, 5)}-${String(c.GioKetThuc).slice(0, 5)}`
                            : (c.KhungGio || '');
                        return [thu, gio].filter(Boolean).join(' ');
                    }).filter(Boolean).join(', ');
                }
            } catch (_) {
                // Giữ rỗng nếu tên cột ca học khác
            }
        }

                // Chuẩn hóa số tiền theo đúng cột trong QUANLY_BOILOI_KINHNGU
        let hocPhiGoc = Number(
            khoa.HocPhiNiemyet ?? khoa.HocPhiNiemYet ?? khoa.HocPhi ?? phieu.HocPhiNiemyet ?? 0
        );
        let thucThu = Number(
            phieu.HocPhiThucThu ?? phieu.TongTien ?? phieu.ThucThu ?? hocPhiGoc
        );
        let uuDaiGiam = Math.max(0, hocPhiGoc - thucThu);
        if (hocPhiGoc === 0 && thucThu > 0) hocPhiGoc = thucThu;

        const nhomNgay = lop.NhomNgayHoc ? `Lịch ${lop.NhomNgayHoc}` : '';
        const suatDayDu = [nhomNgay, suatHoc].filter(Boolean).join(' • ') || 'Theo lịch lớp';

        res.json({
            MaPhieuDK: String(phieu.MaPhieuDK).trim(),
            NgayThu: phieu.NgayDuyet || phieu.NgayDangKy || new Date(),
            TrangThai: phieu.TrangThaiDuyet || '',
            MaHV: String(phieu.MaHV || '').trim(),
            TenHV: hv.HoTen || 'Chưa cập nhật',
            SDT: hv.SoDienThoai || hv.SDT || '',
            TenKhoaHoc: khoa.TenKhoaHoc || 'Khóa học bơi',
            MaLop: String(phieu.MaLop || '').trim(),
            TenLop: lop.TenLop || String(phieu.MaLop || 'Chưa xếp').trim(),
            SuatHoc: suatDayDu,
            HocPhiGoc: hocPhiGoc,
            UuDaiGiam: uuDaiGiam,
            ThucThu: thucThu,
            GhiChu: phieu.GhiChuQuanLy || ''
        });

    } catch (err) {
        console.error('Lỗi lấy dữ liệu biên lai học phí:', err);
        res.status(500).json({ error: err.message });
    }
});
// API lấy dữ liệu chi tiết để in 3 loại phiếu Xuất kho (Bán lẻ / Tặng ưu đãi / Hao hụt)
app.get('/api/in-phieu-xuat-kho/:maChungTu', async (req, res) => {
    try {
        const rawMa = String(req.params.maChungTu || '').trim();
        const maClean = rawMa.replace(/^#/, '');

        // Trường hợp 1: Phiếu từ bảng PHAT_QUA_TANG (dạng PQ1, PQ2...)
        const pqMatch = maClean.match(/^PQ(\d+)$/i);
        if (pqMatch || req.query.nguon === 'phatqua') {
            const idPQ = Number(pqMatch ? pqMatch[1] : maClean);
            const reqPQ = new sql.Request();
            reqPQ.input('id', sql.Int, idPQ);
            const rsPQ = await reqPQ.query(`SELECT * FROM dbo.PHAT_QUA_TANG WHERE MaPhatQua = @id`);
            if (!rsPQ.recordset.length) {
                return res.status(404).json({ error: 'Không tìm thấy phiếu phát quà.' });
            }
            const pq = rsPQ.recordset[0];

            let dc = {}, pdk = {}, hv = {}, khoa = {};
            if (pq.MaDungCu) {
                const r = new sql.Request();
                r.input('ma', sql.VarChar(20), pq.MaDungCu);
                dc = (await r.query(`SELECT * FROM dbo.DUNG_CU_KHO WHERE MaDungCu = @ma`)).recordset[0] || {};
            }
            if (pq.MaPhieuDK) {
                const r = new sql.Request();
                r.input('ma', sql.VarChar(20), pq.MaPhieuDK);
                pdk = (await r.query(`SELECT * FROM dbo.PHIEU_DANG_KY WHERE MaPhieuDK = @ma`)).recordset[0] || {};
                if (pdk.MaHV) {
                    const rHV = new sql.Request();
                    rHV.input('maHV', sql.VarChar(20), pdk.MaHV);
                    hv = (await rHV.query(`SELECT * FROM dbo.HOC_VIEN WHERE MaHV = @maHV`)).recordset[0] || {};
                }
                if (pdk.MaKhoaHoc) {
                    const rKH = new sql.Request();
                    rKH.input('maKH', sql.VarChar(20), pdk.MaKhoaHoc);
                    khoa = (await rKH.query(`SELECT * FROM dbo.KHOA_HOC WHERE MaKhoaHoc = @maKH`)).recordset[0] || {};
                }
            }

            const slNhom = Number(pdk.SoLuongNhom || 2);
            const chuongTrinh = slNhom >= 3
                ? `Ưu đãi nhóm ${slNhom} trẻ em (Tặng quà + Giảm 100.000đ/HV)`
                : `Ưu đãi nhóm ${slNhom} trẻ em (Tặng kính/mũ bơi)`;

            return res.json({
                MaPhieu: `PQ${pq.MaPhatQua}`,
                LoaiXuat: 'TangUuDai',
                NgayLap: pq.NgayPhat || new Date(),
                MaPhieuDK: pq.MaPhieuDK || '',
                NguoiNhan: hv.HoTen || 'Học viên / Phụ huynh',
                SDTNguoiNhan: hv.SoDienThoai || '',
                TenKhoaHoc: khoa.TenKhoaHoc || '',
                ChuongTrinhUuDai: chuongTrinh,
                GhiChu: pq.GhiChu || '',
                Items: [{
                    MaDungCu: pq.MaDungCu || '',
                    TenDungCu: dc.TenDungCu || pq.MaDungCu || 'Quà tặng',
                    DonViTinh: dc.DonViTinh || 'Cái',
                    SoLuong: Number(pq.SoLuongPhat || 1),
                    DonGiaBan: 0,
                    DonGiaNhap: Number(dc.GiaNhap || 0)
                }]
            });
        }

        // Trường hợp 2: Phiếu từ bảng PHIEU_XUAT_KHO + CHI_TIET_XUAT_KHO
        let phieu = null;
        let chiTietRows = [];

        const thuTruyVanXuat = async (colMa) => {
            const r1 = new sql.Request();
            r1.input('ma', sql.VarChar(30), maClean);
            const rs1 = await r1.query(`SELECT * FROM dbo.PHIEU_XUAT_KHO WHERE ${colMa} = @ma`);
            if (!rs1.recordset.length) return false;
            phieu = rs1.recordset[0];

            const r2 = new sql.Request();
            r2.input('ma', sql.VarChar(30), maClean);
            const rs2 = await r2.query(`SELECT * FROM dbo.CHI_TIET_XUAT_KHO WHERE ${colMa} = @ma`);
            chiTietRows = rs2.recordset || [];
            return true;
        };

        try {
            const ok = await thuTruyVanXuat('MaPhieuXuat');
            if (!ok) await thuTruyVanXuat('MaPX');
        } catch (_) {
            try { await thuTruyVanXuat('MaPX'); } catch (__) {}
        }

        if (!phieu) {
            return res.status(404).json({ error: 'Không tìm thấy phiếu xuất kho.' });
        }

        const rsAllDC = await new sql.Request().query(`SELECT * FROM dbo.DUNG_CU_KHO`);
        const dcMap = {};
        (rsAllDC.recordset || []).forEach(d => {
            dcMap[String(d.MaDungCu).trim()] = d;
        });

        const items = chiTietRows.map(ct => {
            const maDC = String(ct.MaDungCu || ct.MaDC || '').trim();
            const dc = dcMap[maDC] || {};
            return {
                MaDungCu: maDC,
                TenDungCu: dc.TenDungCu || maDC,
                DonViTinh: dc.DonViTinh || 'Cái',
                SoLuong: Number(ct.SoLuong ?? ct.SoLuongXuat ?? 0),
                DonGiaBan: Number(ct.DonGiaXuat ?? ct.DonGia ?? dc.GiaBan ?? 0),
                DonGiaNhap: Number(ct.GiaVon || dc.GiaNhap || 0)
            };
        });

        const maPDK = phieu.MaPhieuDK || phieu.MaPDK || '';
        let nguoiNhan = '', sdtNhan = '', chuongTrinh = 'Ưu đãi nhóm Trẻ em (Tặng kính / mũ bơi)';
        if (maPDK) {
            try {
                const rP = new sql.Request();
                rP.input('ma', sql.VarChar(20), maPDK);
                const pdk = (await rP.query(`SELECT * FROM dbo.PHIEU_DANG_KY WHERE MaPhieuDK = @ma`)).recordset[0];
                if (pdk && pdk.MaHV) {
                    const rH = new sql.Request();
                    rH.input('maHV', sql.VarChar(20), pdk.MaHV);
                    const hv = (await rH.query(`SELECT * FROM dbo.HOC_VIEN WHERE MaHV = @maHV`)).recordset[0] || {};
                    nguoiNhan = hv.HoTen || '';
                    sdtNhan = hv.SoDienThoai || '';
                    const slNhom = Number(pdk.SoLuongNhom || 2);
                    chuongTrinh = slNhom >= 3
                        ? `Ưu đãi nhóm ${slNhom} trẻ em (Tặng quà + Giảm 100.000đ/HV)`
                        : `Ưu đãi nhóm ${slNhom} trẻ em (Tặng kính/mũ bơi)`;
                }
            } catch (_) {}
        }

        res.json({
            MaPhieu: String(phieu.MaPhieuXuat || phieu.MaPX || maClean).trim(),
            LoaiXuat: phieu.LoaiXuat || 'BanLe',
            NgayLap: phieu.NgayXuat || phieu.NgayLap || new Date(),
            MaPhieuDK: maPDK,
            NguoiNhan: nguoiNhan,
            SDTNguoiNhan: sdtNhan,
            ChuongTrinhUuDai: chuongTrinh,
            GhiChu: phieu.GhiChu || '',
            Items: items
        });
    } catch (err) {
        console.error('Lỗi lấy dữ liệu in phiếu xuất kho:', err);
        res.status(500).json({ error: err.message });
    }
});

// ============================================================
// CHUYỂN LỚP HỌC VIÊN & GỘP / CHUYỂN CẢ LỚP (TRANSACTION)
// ============================================================

// Hàm phụ: đồng bộ lại SiSoHienTai và TrangThaiLop chuẩn theo PHIEU_DANG_KY
async function _dongBoSiSoLopTrongTx(tx, maLop) {
  const rLop = await new sql.Request(tx)
    .input('maLop', sql.VarChar(20), maLop)
    .query(`
      SELECT l.MaLop, l.MaKhoaHoc, l.TrangThaiLop
      FROM dbo.LOP_HOC l
      WHERE l.MaLop = @maLop
    `);
  if (!rLop.recordset.length) return;
  const lop = rLop.recordset[0];

  const rKH = await new sql.Request(tx)
    .input('maKH', sql.VarChar(20), lop.MaKhoaHoc)
    .query(`SELECT * FROM dbo.KHOA_HOC WHERE MaKhoaHoc = @maKH`);
  const kh = rKH.recordset[0] || {};
  const siSoToiDa = Number(kh.SiSoToiDa ?? kh.SoLuongToiDa ?? kh.SiSoMax ?? 5);

  const rCnt = await new sql.Request(tx)
    .input('maLop', sql.VarChar(20), maLop)
    .query(`
      SELECT COUNT(*) AS Total
      FROM dbo.PHIEU_DANG_KY
      WHERE MaLop = @maLop
        AND ISNULL(TrangThaiKhoaHoc, N'') <> N'DaTotNghiep'
        AND ISNULL(TrangThaiDuyet, N'') NOT IN (N'TuChoi', N'Huy', N'DaHuy', N'Từ chối', N'Đã hủy', N'ChoDuyet', N'Chờ duyệt')
    `);
  const siSoMoi = Number(rCnt.recordset[0]?.Total || 0);

  // Giữ đúng kiểu chữ (có dấu / không dấu) mà bảng LOP_HOC đang dùng
  const dungTiengViet = /Đang|đầy|mở/i.test(String(lop.TrangThaiLop || ''));
  const ttMoi = siSoMoi >= siSoToiDa
    ? (dungTiengViet ? 'Đã đầy' : 'DaDay')
    : (dungTiengViet ? 'Đang mở' : 'DangMo');

  await new sql.Request(tx)
    .input('maLop', sql.VarChar(20), maLop)
    .input('siSo', sql.Int, siSoMoi)
    .input('tt', sql.NVarChar(30), ttMoi)
    .query(`
      UPDATE dbo.LOP_HOC
      SET SiSoHienTai = @siSo,
          TrangThaiLop = @tt
      WHERE MaLop = @maLop
    `);
}

// 1. Lấy danh sách lớp đích phù hợp (cùng khóa) + sĩ số thực tế + lịch sử chuyển lớp
app.get('/api/quanly/lop-chuyen-phu-hop', async (req, res) => {
  try {
    const maPhieuDK = String(req.query.maPhieuDK || '').trim();
    let maLopHienTai = String(req.query.maLopHienTai || '').trim();
    const pool = await poolPromise;

    let thongTinNguon = null;
    let maKhoaHoc = '';

    if (maPhieuDK) {
      const rPDK = await pool.request()
        .input('maPDK', sql.VarChar(20), maPhieuDK)
        .query(`
          SELECT
            p.MaPhieuDK, p.MaHV, p.MaKhoaHoc, p.MaLop,
            p.SoBuoiDaHoc, p.TrangThaiKhoaHoc,
            hv.HoTen AS TenHocVien, hv.SoDienThoai,
            kh.TenKhoaHoc,
            l.NhomNgayHoc, gv.HoTen AS TenGV
          FROM dbo.PHIEU_DANG_KY p
          JOIN dbo.HOC_VIEN hv       ON p.MaHV = hv.MaHV
          JOIN dbo.KHOA_HOC kh       ON p.MaKhoaHoc = kh.MaKhoaHoc
          LEFT JOIN dbo.LOP_HOC l    ON p.MaLop = l.MaLop
          LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
          WHERE p.MaPhieuDK = @maPDK
        `);
      if (!rPDK.recordset.length) {
        return res.status(404).json({ error: 'Không tìm thấy phiếu đăng ký.' });
      }
      thongTinNguon = rPDK.recordset[0];
      maLopHienTai = String(thongTinNguon.MaLop || '').trim();
      maKhoaHoc = String(thongTinNguon.MaKhoaHoc || '').trim();
    } else if (maLopHienTai) {
      const rLop = await pool.request()
        .input('maLop', sql.VarChar(20), maLopHienTai)
        .query(`
          SELECT
            l.MaLop, l.MaKhoaHoc, l.NhomNgayHoc, l.SiSoHienTai, l.TrangThaiLop,
            kh.TenKhoaHoc, gv.HoTen AS TenGV
          FROM dbo.LOP_HOC l
          JOIN dbo.KHOA_HOC kh       ON l.MaKhoaHoc = kh.MaKhoaHoc
          LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
          WHERE l.MaLop = @maLop
        `);
      if (!rLop.recordset.length) {
        return res.status(404).json({ error: 'Không tìm thấy lớp nguồn.' });
      }
      thongTinNguon = rLop.recordset[0];
      maKhoaHoc = String(thongTinNguon.MaKhoaHoc || '').trim();

      const rDSHV = await pool.request()
        .input('maLop', sql.VarChar(20), maLopHienTai)
        .query(`
          SELECT p.MaPhieuDK, p.MaHV, hv.HoTen, p.SoBuoiDaHoc
          FROM dbo.PHIEU_DANG_KY p
          JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
          WHERE p.MaLop = @maLop
            AND ISNULL(p.TrangThaiKhoaHoc, N'') <> N'DaTotNghiep'
            AND ISNULL(p.TrangThaiDuyet, N'') NOT IN (N'TuChoi', N'Huy', N'DaHuy', N'Từ chối', N'Đã hủy', N'ChoDuyet', N'Chờ duyệt')
          ORDER BY hv.HoTen
        `);
      thongTinNguon.DanhSachHocVien = rDSHV.recordset || [];
      thongTinNguon.SoHocVienDangHoc = thongTinNguon.DanhSachHocVien.length;
    } else {
      return res.status(400).json({ error: 'Thiếu mã phiếu đăng ký hoặc mã lớp hiện tại.' });
    }

    // Lấy sĩ số tối đa của khóa học
    const rKH = await pool.request()
      .input('maKH', sql.VarChar(20), maKhoaHoc)
      .query(`SELECT * FROM dbo.KHOA_HOC WHERE MaKhoaHoc = @maKH`);
    const khRow = rKH.recordset[0] || {};
    const siSoToiDa = Number(khRow.SiSoToiDa ?? khRow.SoLuongToiDa ?? khRow.SiSoMax ?? 5);

    // Lấy toàn bộ lớp đích cùng khóa (khác lớp hiện tại)
    const rDich = await pool.request()
      .input('maKH', sql.VarChar(20), maKhoaHoc)
      .input('maLopCu', sql.VarChar(20), maLopHienTai)
      .query(`
        SELECT
          l.MaLop, l.MaKhoaHoc, l.MaGV, l.NhomNgayHoc, l.TrangThaiLop,
          gv.HoTen AS TenGV,
          (
            SELECT COUNT(*)
            FROM dbo.PHIEU_DANG_KY p
            WHERE p.MaLop = l.MaLop
              AND ISNULL(p.TrangThaiKhoaHoc, N'') <> N'DaTotNghiep'
              AND ISNULL(p.TrangThaiDuyet, N'') NOT IN (N'TuChoi', N'Huy', N'DaHuy', N'Từ chối', N'Đã hủy', N'ChoDuyet', N'Chờ duyệt')
          ) AS SiSoThucTe
        FROM dbo.LOP_HOC l
        LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
        WHERE l.MaKhoaHoc = @maKH
          AND l.MaLop <> @maLopCu
        ORDER BY l.MaLop
      `);

    // Gắn thông tin ca học cho từng lớp đích (chuẩn HH:mm bằng CONVERT 108)
    const caMap = {};
    try {
      const rCa = await pool.request().query(`
        SELECT
          lc.MaLop,
          c.MaCa,
          c.TenCa,
          CONVERT(VARCHAR(5), c.GioBatDau, 108) AS GioBatDau,
          CONVERT(VARCHAR(5), c.GioKetThuc, 108) AS GioKetThuc
        FROM dbo.LOP_CA_HOC lc
        JOIN dbo.CA_HOC c ON lc.MaCa = c.MaCa
        ORDER BY c.GioBatDau, c.MaCa
      `);
      (rCa.recordset || []).forEach(c => {
        const key = String(c.MaLop || '').trim();
        const gio = (c.GioBatDau && c.GioKetThuc)
          ? `${c.GioBatDau}-${c.GioKetThuc}`
          : (c.TenCa || c.MaCa || '');
        if (!caMap[key]) caMap[key] = [];
        if (gio && !caMap[key].includes(gio)) caMap[key].push(gio);
      });
    } catch (_) {}

    const danhSachLopDich = (rDich.recordset || []).map(l => {
      const siSo = Number(l.SiSoThucTe || 0);
      const choTrong = Math.max(0, siSoToiDa - siSo);
      return {
        MaLop: String(l.MaLop).trim(),
        MaGV: String(l.MaGV || '').trim(),
        TenGV: l.TenGV || l.MaGV || 'Chưa phân công',
        NhomNgayHoc: l.NhomNgayHoc || '',
        CaHoc: (caMap[String(l.MaLop).trim()] || []).join(', '),
        SiSoThucTe: siSo,
        SiSoToiDa: siSoToiDa,
        ChoTrong: choTrong,
        TrangThaiLop: l.TrangThaiLop || ''
      };
    });

    // Lấy lịch sử chuyển lớp liên quan
    let lichSu = [];
    try {
      const reqLS = pool.request();
      let whereClause = '';
      if (maPhieuDK) {
        reqLS.input('maPDK', sql.VarChar(20), maPhieuDK);
        whereClause = 'WHERE ls.MaPhieuDK = @maPDK';
      } else {
        reqLS.input('maLop', sql.VarChar(20), maLopHienTai);
        whereClause = 'WHERE ls.MaLopCu = @maLop OR ls.MaLopMoi = @maLop';
      }
      const rLS = await reqLS.query(`
        SELECT TOP 10
          ls.MaChuyen, ls.MaPhieuDK, ls.MaLopCu, ls.MaLopMoi,
          ls.LoaiThaoTac, ls.LyDo, ls.NgayChuyen,
          hv.HoTen AS TenHocVien
        FROM dbo.LICH_SU_CHUYEN_LOP ls
        LEFT JOIN dbo.PHIEU_DANG_KY p ON ls.MaPhieuDK = p.MaPhieuDK
        LEFT JOIN dbo.HOC_VIEN hv     ON p.MaHV = hv.MaHV
        ${whereClause}
        ORDER BY ls.NgayChuyen DESC
      `);
      lichSu = rLS.recordset || [];
    } catch (_) {}

    res.json({ thongTinNguon, siSoToiDa, danhSachLopDich, lichSu });
  } catch (err) {
    console.error('Lỗi lấy lớp chuyển phù hợp:', err);
    res.status(500).json({ error: err.message });
  }
});

// 2. Chuyển 1 học viên sang lớp mới (kiểm tra sĩ số + trùng lịch + ghi lịch sử)
app.post('/api/quanly/chuyen-hoc-vien', async (req, res) => {
  const maPhieuDK = String(req.body.maPhieuDK || '').trim();
  const maLopMoi = String(req.body.maLopMoi || '').trim();
  const lyDo = String(req.body.lyDo || '').trim() || 'Điều chuyển theo yêu cầu quản lý';
  const maQL = req.body.maQL ? String(req.body.maQL).trim() : null;
  const boQuaTrungLich = Boolean(req.body.boQuaTrungLich);

  if (!maPhieuDK || !maLopMoi) {
    return res.status(400).json({ error: 'Thiếu mã phiếu đăng ký hoặc lớp đích.' });
  }

  const pool = await poolPromise;
  const tx = new sql.Transaction(pool);
  let txStarted = false;

  try {
    await tx.begin();
    txStarted = true;

    const rPDK = await new sql.Request(tx)
      .input('maPDK', sql.VarChar(20), maPhieuDK)
      .query(`
        SELECT p.MaPhieuDK, p.MaHV, p.MaKhoaHoc, p.MaLop, p.TrangThaiKhoaHoc, p.SoBuoiDaHoc, hv.HoTen
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
        WHERE p.MaPhieuDK = @maPDK
      `);
    if (!rPDK.recordset.length) {
      await tx.rollback(); txStarted = false;
      return res.status(404).json({ error: 'Không tìm thấy phiếu đăng ký.' });
    }
    const pdk = rPDK.recordset[0];
    const maLopCu = String(pdk.MaLop || '').trim();

    if (pdk.TrangThaiKhoaHoc === 'DaTotNghiep') {
      await tx.rollback(); txStarted = false;
      return res.status(400).json({ error: 'Học viên đã tốt nghiệp, không thể chuyển lớp.' });
    }
    if (!maLopCu) {
      await tx.rollback(); txStarted = false;
      return res.status(400).json({ error: 'Phiếu đăng ký chưa được xếp lớp ban đầu.' });
    }
    if (maLopCu === maLopMoi) {
      await tx.rollback(); txStarted = false;
      return res.status(400).json({ error: 'Lớp mới trùng với lớp hiện tại.' });
    }

    // Kiểm tra lớp đích cùng khóa học
    const rLopDich = await new sql.Request(tx)
      .input('maLopMoi', sql.VarChar(20), maLopMoi)
      .query(`SELECT MaLop, MaKhoaHoc, NhomNgayHoc FROM dbo.LOP_HOC WHERE MaLop = @maLopMoi`);
    if (!rLopDich.recordset.length) {
      await tx.rollback(); txStarted = false;
      return res.status(404).json({ error: 'Không tìm thấy lớp đích.' });
    }
    const lopDich = rLopDich.recordset[0];
    if (String(lopDich.MaKhoaHoc).trim() !== String(pdk.MaKhoaHoc).trim()) {
      await tx.rollback(); txStarted = false;
      return res.status(400).json({ error: 'Chỉ cho phép chuyển giữa các lớp trong cùng một Khóa học.' });
    }

    // Kiểm tra sĩ số tối đa của lớp đích
    const rKH = await new sql.Request(tx)
      .input('maKH', sql.VarChar(20), pdk.MaKhoaHoc)
      .query(`SELECT * FROM dbo.KHOA_HOC WHERE MaKhoaHoc = @maKH`);
    const kh = rKH.recordset[0] || {};
    const siSoToiDa = Number(kh.SiSoToiDa ?? kh.SoLuongToiDa ?? kh.SiSoMax ?? 5);

    const rCntDich = await new sql.Request(tx)
      .input('maLopMoi', sql.VarChar(20), maLopMoi)
      .query(`
        SELECT COUNT(*) AS Total
        FROM dbo.PHIEU_DANG_KY
        WHERE MaLop = @maLopMoi
          AND ISNULL(TrangThaiKhoaHoc, N'') <> N'DaTotNghiep'
          AND ISNULL(TrangThaiDuyet, N'') NOT IN (N'TuChoi', N'Huy', N'DaHuy', N'Từ chối', N'Đã hủy', N'ChoDuyet', N'Chờ duyệt')
      `);
    const siSoDich = Number(rCntDich.recordset[0]?.Total || 0);
    if (siSoDich >= siSoToiDa) {
      await tx.rollback(); txStarted = false;
      return res.status(400).json({ error: `Lớp ${maLopMoi} đã đủ sĩ số (${siSoDich}/${siSoToiDa}), không thể nhận thêm!` });
    }

    // Kiểm tra trùng lịch nếu học viên đang học song song lớp khác
    if (!boQuaTrungLich && lopDich.NhomNgayHoc && lopDich.NhomNgayHoc !== 'LinhHoat') {
      try {
        const rTrung = await new sql.Request(tx)
          .input('maHV', sql.VarChar(20), pdk.MaHV)
          .input('maPDK', sql.VarChar(20), maPhieuDK)
          .input('maLopMoi', sql.VarChar(20), maLopMoi)
          .input('nhomNgay', sql.VarChar(20), lopDich.NhomNgayHoc)
          .query(`
            SELECT TOP 1 p2.MaLop, l2.NhomNgayHoc
            FROM dbo.PHIEU_DANG_KY p2
            JOIN dbo.LOP_HOC l2      ON p2.MaLop = l2.MaLop
            JOIN dbo.LOP_CA_HOC lc2  ON l2.MaLop = lc2.MaLop
            JOIN dbo.LOP_CA_HOC lcM  ON lcM.MaLop = @maLopMoi AND lcM.MaCa = lc2.MaCa
            WHERE p2.MaHV = @maHV
              AND p2.MaPhieuDK <> @maPDK
              AND ISNULL(p2.TrangThaiKhoaHoc, N'') <> N'DaTotNghiep'
              AND l2.NhomNgayHoc = @nhomNgay
          `);
        if (rTrung.recordset.length) {
          const t = rTrung.recordset[0];
          await tx.rollback(); txStarted = false;
          return res.status(409).json({
            conflict: true,
            error: `Học viên ${pdk.HoTen} đang học lớp ${t.MaLop} trùng ca và lịch (${t.NhomNgayHoc}) với lớp ${maLopMoi}.`
          });
        }
      } catch (_) {}
    }

    // Cập nhật MaLop (giữ nguyên toàn bộ SoBuoiDaHoc & bảng DIEM_DANH)
    await new sql.Request(tx)
      .input('maPDK', sql.VarChar(20), maPhieuDK)
      .input('maLopMoi', sql.VarChar(20), maLopMoi)
      .query(`UPDATE dbo.PHIEU_DANG_KY SET MaLop = @maLopMoi WHERE MaPhieuDK = @maPDK`);

    // Đồng bộ lại sĩ số & trạng thái 2 lớp
    await _dongBoSiSoLopTrongTx(tx, maLopCu);
    await _dongBoSiSoLopTrongTx(tx, maLopMoi);

    // Lưu lịch sử chuyển lớp đầy đủ (MaHV, Lớp cũ/HLV cũ -> Lớp mới/HLV mới, số buổi lúc chuyển, người thực hiện)
    const nguoiTH = req.user ? `${req.user.name || req.user.username} (${req.user.username || req.user.maTK})` : (maQL || 'Quản lý');
    const logInfo = await ghiLichSuChuyenLop(tx, {
      maPhieuDK,
      maHV: pdk.MaHV,
      maLopCu,
      maLopMoi,
      soBuoiDaHoc: pdk.SoBuoiDaHoc,
      loaiThaoTac: 'ChuyenLe',
      lyDo,
      maQL: maQL || req.user?.maQL || null,
      nguoiThucHien: nguoiTH
    });

    await tx.commit();
    txStarted = false;

    res.json({
      message: `Đã chuyển học viên ${pdk.HoTen} từ ${maLopCu} sang ${maLopMoi} (bảo toàn ${pdk.SoBuoiDaHoc} buổi đã học).`,
      maLopCu,
      maLopMoi,
      lichSuChuyenLop: logInfo
    });
  } catch (err) {
    if (txStarted) { try { await tx.rollback(); } catch (_) {} }
    console.error('Lỗi chuyển học viên:', err);
    res.status(500).json({ error: 'Lỗi server: ' + err.message });
  }
});

// 3. Gộp / Chuyển toàn bộ học viên đang học từ lớp nguồn sang lớp đích
app.post('/api/quanly/gop-lop', async (req, res) => {
  const maLopNguon = String(req.body.maLopNguon || '').trim();
  const maLopDich = String(req.body.maLopDich || '').trim();
  const lyDo = String(req.body.lyDo || '').trim() || `Gộp lớp ${maLopNguon} sang ${maLopDich}`;
  const maQL = req.body.maQL ? String(req.body.maQL).trim() : null;

  if (!maLopNguon || !maLopDich) {
    return res.status(400).json({ error: 'Thiếu mã lớp nguồn hoặc lớp đích.' });
  }
  if (maLopNguon === maLopDich) {
    return res.status(400).json({ error: 'Lớp nguồn và lớp đích không được trùng nhau.' });
  }

  const pool = await poolPromise;
  const tx = new sql.Transaction(pool);
  let txStarted = false;

  try {
    await tx.begin();
    txStarted = true;

    const rLops = await new sql.Request(tx)
      .input('nguon', sql.VarChar(20), maLopNguon)
      .input('dich', sql.VarChar(20), maLopDich)
      .query(`SELECT MaLop, MaKhoaHoc FROM dbo.LOP_HOC WHERE MaLop IN (@nguon, @dich)`);
    const lopN = rLops.recordset.find(x => String(x.MaLop).trim() === maLopNguon);
    const lopD = rLops.recordset.find(x => String(x.MaLop).trim() === maLopDich);

    if (!lopN || !lopD) {
      await tx.rollback(); txStarted = false;
      return res.status(404).json({ error: 'Không tìm thấy lớp nguồn hoặc lớp đích.' });
    }
    if (String(lopN.MaKhoaHoc).trim() !== String(lopD.MaKhoaHoc).trim()) {
      await tx.rollback(); txStarted = false;
      return res.status(400).json({ error: 'Chỉ có thể gộp hai lớp thuộc cùng một Khóa học.' });
    }

    // Lấy danh sách học viên đang học ở lớp nguồn
    const rDS = await new sql.Request(tx)
      .input('nguon', sql.VarChar(20), maLopNguon)
      .query(`
        SELECT MaPhieuDK
        FROM dbo.PHIEU_DANG_KY
        WHERE MaLop = @nguon
          AND ISNULL(TrangThaiKhoaHoc, N'') <> N'DaTotNghiep'
          AND ISNULL(TrangThaiDuyet, N'') NOT IN (N'TuChoi', N'Huy', N'DaHuy', N'Từ chối', N'Đã hủy', N'ChoDuyet', N'Chờ duyệt')
      `);
    const dsChuyen = rDS.recordset || [];
    if (!dsChuyen.length) {
      await tx.rollback(); txStarted = false;
      return res.status(400).json({ error: `Lớp ${maLopNguon} hiện không có học viên đang học nào để chuyển.` });
    }

    // Kiểm tra tổng chỗ trống của lớp đích
    const rKH = await new sql.Request(tx)
      .input('maKH', sql.VarChar(20), lopD.MaKhoaHoc)
      .query(`SELECT * FROM dbo.KHOA_HOC WHERE MaKhoaHoc = @maKH`);
    const kh = rKH.recordset[0] || {};
    const siSoToiDa = Number(kh.SiSoToiDa ?? kh.SoLuongToiDa ?? kh.SiSoMax ?? 5);

    const rCntDich = await new sql.Request(tx)
      .input('dich', sql.VarChar(20), maLopDich)
      .query(`
        SELECT COUNT(*) AS Total
        FROM dbo.PHIEU_DANG_KY
        WHERE MaLop = @dich
          AND ISNULL(TrangThaiKhoaHoc, N'') <> N'DaTotNghiep'
          AND ISNULL(TrangThaiDuyet, N'') NOT IN (N'TuChoi', N'Huy', N'DaHuy', N'Từ chối', N'Đã hủy', N'ChoDuyet', N'Chờ duyệt')
      `);
    const siSoDich = Number(rCntDich.recordset[0]?.Total || 0);
    const choTrong = Math.max(0, siSoToiDa - siSoDich);

    if (dsChuyen.length > choTrong) {
      await tx.rollback(); txStarted = false;
      return res.status(400).json({
        error: `Lớp ${maLopDich} chỉ còn ${choTrong}/${siSoToiDa} chỗ trống, không đủ tiếp nhận ${dsChuyen.length} học viên từ ${maLopNguon}!`
      });
    }

    // Chuyển từng phiếu & ghi lịch sử đầy đủ
    const nguoiTH = req.user ? `${req.user.name || req.user.username} (${req.user.username || req.user.maTK})` : (maQL || 'Quản lý');
    for (const row of dsChuyen) {
      const maPDK = String(row.MaPhieuDK).trim();
      await new sql.Request(tx)
        .input('maPDK', sql.VarChar(20), maPDK)
        .input('dich', sql.VarChar(20), maLopDich)
        .query(`UPDATE dbo.PHIEU_DANG_KY SET MaLop = @dich WHERE MaPhieuDK = @maPDK`);

      await ghiLichSuChuyenLop(tx, {
        maPhieuDK: maPDK,
        maLopCu: maLopNguon,
        maLopMoi: maLopDich,
        loaiThaoTac: 'GopLop',
        lyDo,
        maQL: maQL || req.user?.maQL || null,
        nguoiThucHien: nguoiTH
      });
    }

    await _dongBoSiSoLopTrongTx(tx, maLopNguon);
    await _dongBoSiSoLopTrongTx(tx, maLopDich);

    await tx.commit();
    txStarted = false;

    res.json({
      message: `Đã chuyển toàn bộ ${dsChuyen.length} học viên từ ${maLopNguon} sang ${maLopDich} thành công!`,
      soLuongDaChuyen: dsChuyen.length,
      maLopNguon,
      maLopDich
    });
  } catch (err) {
    if (txStarted) { try { await tx.rollback(); } catch (_) {} }
    console.error('Lỗi gộp lớp:', err);
    res.status(500).json({ error: 'Lỗi server: ' + err.message });
  }
});


// API lấy Lịch sử phiếu xuất kho gộp cả 3 dòng (PHIEU_XUAT_KHO + PHAT_QUA_TANG)
app.get('/api/quanly/kho/lich-su-xuat', async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT
                px.MaPX,
                px.NgayXuat,
                px.LoaiXuat,
                ISNULL(px.TrangThai, N'HoanThanh') AS TrangThai,
                px.MaPDK,
                px.GhiChu,
                ISNULL(ql.HoTen, px.MaQL) AS TenQL,
                hv.HoTen AS TenHocVien,
                kh.TenKhoaHoc,
                ISNULL(p.SoLuongNhom, 0) AS SoLuongNhom
            FROM dbo.PHIEU_XUAT_KHO px
            LEFT JOIN dbo.QUAN_LY ql      ON px.MaQL = ql.MaQL
            LEFT JOIN dbo.PHIEU_DANG_KY p ON px.MaPDK = p.MaPhieuDK
            LEFT JOIN dbo.HOC_VIEN hv     ON p.MaHV = hv.MaHV
            LEFT JOIN dbo.KHOA_HOC kh     ON p.MaKhoaHoc = kh.MaKhoaHoc;

            SELECT
                ct.MaPX,
                ct.MaDungCu,
                dc.TenDungCu,
                dc.DonViTinh,
                ct.SoLuong,
                ct.DonGiaXuat,
                COALESCE(NULLIF(ct.GiaVon, 0), dc.GiaNhap, 0) AS DonGiaNhap
            FROM dbo.CHI_TIET_XUAT_KHO ct
            JOIN dbo.DUNG_CU_KHO dc ON ct.MaDungCu = dc.MaDungCu;

            SELECT
                pq.MaPhatQua,
                pq.NgayPhat,
                pq.TrangThai,
                pq.MaPhieuDK,
                pq.MaDungCu,
                pq.SoLuongPhat,
                pq.GhiChu,
                dc.TenDungCu,
                dc.DonViTinh,
                ISNULL(dc.GiaNhap, 0) AS DonGiaNhap,
                ISNULL(ql.HoTen, pq.MaQL) AS TenQL,
                hv.HoTen AS TenHocVien,
                kh.TenKhoaHoc,
                ISNULL(p.SoLuongNhom, 2) AS SoLuongNhom
            FROM dbo.PHAT_QUA_TANG pq
            JOIN dbo.DUNG_CU_KHO dc       ON pq.MaDungCu = dc.MaDungCu
            LEFT JOIN dbo.QUAN_LY ql      ON pq.MaQL = ql.MaQL
            LEFT JOIN dbo.PHIEU_DANG_KY p ON pq.MaPhieuDK = p.MaPhieuDK
            LEFT JOIN dbo.HOC_VIEN hv     ON p.MaHV = hv.MaHV
            LEFT JOIN dbo.KHOA_HOC kh     ON p.MaKhoaHoc = kh.MaKhoaHoc;
        `);

        const dsPX = result.recordsets[0] || [];
        const dsCT = result.recordsets[1] || [];
        const dsPQ = result.recordsets[2] || [];

        const ctByPX = {};
        for (const ct of dsCT) {
            const ma = String(ct.MaPX || '').trim();
            if (!ctByPX[ma]) ctByPX[ma] = [];
            ctByPX[ma].push(ct);
        }

        const ketQua = [];

        // 1. Phiếu từ PHIEU_XUAT_KHO
        for (const px of dsPX) {
            const maPX = String(px.MaPX || '').trim();
            const loaiXuat = px.LoaiXuat || 'BanLe';
            const items = (ctByPX[maPX] || []).map(ct => ({
                MaDungCu: ct.MaDungCu,
                TenDungCu: ct.TenDungCu || ct.MaDungCu,
                DonViTinh: ct.DonViTinh || 'Cái',
                SoLuong: Number(ct.SoLuong || 0),
                DonGiaBan: loaiXuat === 'BanLe' ? Number(ct.DonGiaXuat || 0) : 0,
                DonGiaNhap: Number(ct.DonGiaNhap || 0)
            }));

            ketQua.push({
                Nguon: 'XUAT_KHO',
                MaChungTu: maPX,
                MaPhatQua: null,
                NgayLap: px.NgayXuat,
                LoaiXuat: loaiXuat,
                TrangThai: px.TrangThai || 'HoanThanh',
                MaPhieuDK: px.MaPDK || '',
                TenHocVien: px.TenHocVien || '',
                TenKhoaHoc: px.TenKhoaHoc || '',
                SoLuongNhom: Number(px.SoLuongNhom || 0),
                TenQL: px.TenQL || 'Quản lý',
                GhiChu: px.GhiChu || '',
                TongSoLuong: items.reduce((s, i) => s + i.SoLuong, 0),
                TongGiaVon: items.reduce((s, i) => s + i.SoLuong * i.DonGiaNhap, 0),
                TongDoanhThu: loaiXuat === 'BanLe' ? items.reduce((s, i) => s + i.SoLuong * i.DonGiaBan, 0) : 0,
                Items: items
            });
        }

        // 2. Phiếu từ PHAT_QUA_TANG
        for (const pq of dsPQ) {
            const sl = Number(pq.SoLuongPhat || 1);
            const giaNhap = Number(pq.DonGiaNhap || 0);

            ketQua.push({
                Nguon: 'PHAT_QUA',
                MaChungTu: 'PQ' + pq.MaPhatQua,
                MaPhatQua: pq.MaPhatQua,
                NgayLap: pq.NgayPhat,
                LoaiXuat: 'TangUuDai',
                TrangThai: pq.TrangThai || 'DaPhat',
                MaPhieuDK: pq.MaPhieuDK || '',
                TenHocVien: pq.TenHocVien || '',
                TenKhoaHoc: pq.TenKhoaHoc || '',
                SoLuongNhom: Number(pq.SoLuongNhom || 2),
                TenQL: pq.TenQL || 'Quản lý',
                GhiChu: pq.GhiChu || '',
                TongSoLuong: sl,
                TongGiaVon: sl * giaNhap,
                TongDoanhThu: 0,
                Items: [{
                    MaDungCu: pq.MaDungCu || '',
                    TenDungCu: pq.TenDungCu || 'Quà tặng',
                    DonViTinh: pq.DonViTinh || 'Cái',
                    SoLuong: sl,
                    DonGiaBan: 0,
                    DonGiaNhap: giaNhap
                }]
            });
        }

        ketQua.sort((a, b) => {
            const tA = a.NgayLap ? new Date(a.NgayLap).getTime() : 0;
            const tB = b.NgayLap ? new Date(b.NgayLap).getTime() : 0;
            if (tB !== tA) return tB - tA;
            return String(b.MaChungTu).localeCompare(String(a.MaChungTu), 'vi', { numeric: true });
        });

        res.json(ketQua);
    } catch (err) {
        console.error('Lỗi lấy lịch sử phiếu xuất kho:', err);
        res.status(500).json({ error: err.message });
    }
});

// API Hủy phiếu xuất kho (PHIEU_XUAT_KHO) và tự động cộng hoàn tồn kho
app.put('/api/quanly/kho/xuat/:maPhieu/huy', async (req, res) => {
    const maClean = String(req.params.maPhieu || '').replace(/^#/, '').trim();
    const lyDo = String(req.body?.lyDo || '').trim();
    if (!maClean) return res.status(400).json({ error: 'Thiếu mã phiếu xuất kho.' });

    const pool = await poolPromise;
    const transaction = new sql.Transaction(pool);
    let txStarted = false;

    try {
        const rsCheck = await pool.request()
            .input('maPX', sql.VarChar(30), maClean)
            .query(`SELECT MaPX, TrangThai, GhiChu FROM dbo.PHIEU_XUAT_KHO WHERE MaPX = @maPX`);

        const phieu = rsCheck.recordset[0];
        if (!phieu) {
            return res.status(404).json({ error: `Không tìm thấy phiếu xuất #${maClean}.` });
        }
        if (String(phieu.TrangThai || '').toLowerCase() === 'huy') {
            return res.status(400).json({ error: `Phiếu #${maClean} đã được hủy trước đó.` });
        }

        await transaction.begin();
        txStarted = true;

        // 1. Lấy chi tiết dụng cụ và cộng hoàn vào DUNG_CU_KHO
        const rsCT = await new sql.Request(transaction)
            .input('maPX', sql.VarChar(30), maClean)
            .query(`SELECT MaDungCu, SoLuong FROM dbo.CHI_TIET_XUAT_KHO WHERE MaPX = @maPX`);

        for (const ct of (rsCT.recordset || [])) {
            const sl = Number(ct.SoLuong || 0);
            if (ct.MaDungCu && sl > 0) {
                await new sql.Request(transaction)
                    .input('sl', sql.Int, sl)
                    .input('maDC', sql.VarChar(30), ct.MaDungCu)
                    .query(`
                        UPDATE dbo.DUNG_CU_KHO
                        SET SoLuongTon = ISNULL(SoLuongTon, 0) + @sl
                        WHERE MaDungCu = @maDC
                    `);
            }
        }

        // 2. Cập nhật trạng thái phiếu thành Huy và lưu lý do
        const ghiChuCu = String(phieu.GhiChu || '').trim();
        const ghiChuMoi = lyDo
            ? (ghiChuCu ? `${ghiChuCu} | Hủy: ${lyDo}` : `Hủy: ${lyDo}`)
            : (ghiChuCu ? `${ghiChuCu} | Đã hủy & hoàn kho` : 'Đã hủy & hoàn kho');

        await new sql.Request(transaction)
            .input('maPX', sql.VarChar(30), maClean)
            .input('ghiChu', sql.NVarChar(500), ghiChuMoi)
            .query(`
                UPDATE dbo.PHIEU_XUAT_KHO
                SET TrangThai = N'Huy', GhiChu = @ghiChu
                WHERE MaPX = @maPX
            `);

        await transaction.commit();
        res.json({ message: `Đã hủy phiếu #${maClean} và cộng hoàn số lượng về kho thành công!` });
    } catch (err) {
        if (txStarted) {
            try { await transaction.rollback(); } catch (_) {}
        }
        console.error('Lỗi hủy phiếu xuất kho:', err);
        res.status(500).json({ error: err.message });
    }
});

// ==================== API TIẾN ĐỘ & NHẬT KÝ ĐIỂM DANH HỌC VIÊN ====================
app.get('/api/hocvien/phieu/:maPhieuDK/tiendo', async (req, res) => {
  try {
    const pool = await poolPromise;
    const { maPhieuDK } = req.params;

    const pdkRes = await pool.request()
      .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
      .query(`
        SELECT p.*, hv.MaTK AS HV_MaTK, ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan, kh.TenKhoaHoc, kh.LoaiLop
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
        LEFT JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
        WHERE p.MaPhieuDK = @maPhieuDK
      `);

    if (!pdkRes.recordset.length) {
      return res.status(404).json({ error: 'Không tìm thấy phiếu đăng ký.' });
    }
    const pdk = pdkRes.recordset[0];
    if (String(pdk.HV_MaTK || '').trim() !== req.user.maTK) {
      return res.status(403).json({ error: 'Bạn không có quyền xem tiến độ phiếu đăng ký của học viên khác.' });
    }

    const ddRes = await pool.request()
      .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
      .query(`
        SELECT * FROM dbo.DIEM_DANH
        WHERE MaPhieuDK = @maPhieuDK
        ORDER BY NgayDiemDanh ASC, MaDiemDanh ASC
      `);

    const [caRes, gvRes] = await Promise.all([
      pool.request().query('SELECT * FROM dbo.CA_HOC'),
      pool.request().query('SELECT * FROM dbo.GIAO_VIEN')
    ]);

    let hocBuRows = [];
    try {
      const hbRes = await pool.request()
        .input('maPhieuDK', sql.VarChar(20), maPhieuDK)
        .query('SELECT * FROM dbo.PHIEU_HOC_BU WHERE MaPhieuDK = @maPhieuDK');
      hocBuRows = hbRes.recordset || [];
    } catch (_) {}

    const fmtDate = (d) => {
      if (!d) return '';
      if (d instanceof Date) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      }
      return String(d).slice(0, 10);
    };

    const fmtTime = (t) => {
      if (!t) return '';
      if (t instanceof Date) {
        return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
      }
      return String(t).slice(0, 5);
    };

    const caMap = {};
    (caRes.recordset || []).forEach(c => {
      const bd = fmtTime(c.GioBatDau);
      const kt = fmtTime(c.GioKetThuc);
      caMap[c.MaCa] = {
        ten: c.TenCa || c.MaCa,
        gio: (bd && kt) ? `${bd}–${kt}` : ''
      };
    });

    const gvMap = {};
    (gvRes.recordset || []).forEach(g => {
      gvMap[g.MaGV] = g.HoTen || g.TenGV || g.MaGV;
    });

    const hocBuDateSet = new Set(
      hocBuRows
        .filter(hb => !['Huy', 'TuChoi'].includes(String(hb.TrangThaiBu || hb.TrangThai || '')))
        .map(hb => fmtDate(hb.NgayHocBu || hb.NgayBu || hb.Ngay))
        .filter(Boolean)
    );

    const soBuoiChuan = Number(pdk.SoBuoiChuan || 15);
    const lichSu = (ddRes.recordset || []).map((row, idx) => {
      const ngay = fmtDate(row.NgayDiemDanh);
      const caInfo = caMap[row.MaCaThucTe] || { ten: row.MaCaThucTe || 'Ca học', gio: '' };
      const rawLoai = String(row.LoaiBuoi || '').trim();
      let loai = 'ChinhKhoa';
      if (rawLoai === 'BoSung' || rawLoai === 'HocBoSung') loai = 'HocBoSung';
      else if (rawLoai === 'HocBu') loai = 'HocBu';
      else if (idx + 1 > soBuoiChuan) loai = 'HocBoSung';
      else if (hocBuDateSet.has(ngay)) loai = 'HocBu';

      const maGVDay = row.MaGV_Day || row.MaGV;
      return {
        buoiThu: idx + 1,
        ngay,
        maCa: row.MaCaThucTe || '',
        tenCa: caInfo.ten,
        khungGio: caInfo.gio,
        maGV: maGVDay || '',
        tenGV: gvMap[maGVDay] || maGVDay || 'HLV trung tâm',
        loai,
        loaiBuoi: rawLoai || loai,
        noiDungHoc: row.NoiDungHoc || '',
        caiThienHomNay: row.CaiThienHomNay || '',
        ghiChuKyNang: row.GhiChuKyNang || ''
      };
    });

    const soBuoiDaHoc = Math.max(Number(pdk.SoBuoiDaHoc || 0), lichSu.length);

    res.json({
      maPhieuDK: pdk.MaPhieuDK,
      tenKhoaHoc: pdk.TenKhoaHoc || pdk.MaKhoaHoc,
      maLop: pdk.MaLop || '',
      soBuoiDaHoc,
      soBuoiChuan,
      trangThaiKhoaHoc: pdk.TrangThaiKhoaHoc || 'DangHoc',
      danhGiaHLV: pdk.DanhGiaHLV || '',
      nhanXetHLV: pdk.NhanXetHLV || '',
      soBuoiHocBu: lichSu.filter(x => x.loai === 'HocBu').length,
      soBuoiBoSung: Math.max(lichSu.filter(x => x.loai === 'HocBoSung').length, Math.max(0, soBuoiDaHoc - soBuoiChuan)),
      lichSu
    });
  } catch (err) {
    console.error('Lỗi /api/hocvien/phieu/:maPhieuDK/tiendo:', err);
    res.status(500).json({ error: 'Không tải được tiến độ buổi học.' });
  }
});

// ==================== SỔ LIÊN LẠC BƠI ONLINE & LỊCH SỬ CHUYỂN LỚP ====================
async function resolveSoLienLacAccess(pool, req, res, rawMaHV) {
  const lane = req.user?.roleLane;
  const reqId = String(rawMaHV || '').trim();
  let targetMaHV = reqId;
  let danhSachBe = [];

  if (lane === 'hocvien') {
    const ownRes = await pool.request()
      .input('maTK', sql.VarChar(20), req.user.maTK)
      .query(`SELECT MaHV, HoTen, NamSinh, ChuHoID FROM dbo.HOC_VIEN WHERE MaTK = @maTK ORDER BY MaHV`);
    const ownRows = ownRes.recordset || [];
    const ownIds = ownRows.map(r => r.MaHV);
    const chuHoSet = new Set(ownRows.map(r => r.ChuHoID || r.MaHV).filter(Boolean));
    const allowedMap = new Map(ownRows.map(r => [r.MaHV, r]));

    for (const chId of chuHoSet) {
      const fam = await pool.request()
        .input('ch', sql.VarChar(20), chId)
        .query(`SELECT MaHV, HoTen, NamSinh, ChuHoID FROM dbo.HOC_VIEN WHERE MaHV = @ch OR ChuHoID = @ch ORDER BY MaHV`);
      for (const f of fam.recordset || []) allowedMap.set(f.MaHV, f);
    }

    danhSachBe = Array.from(allowedMap.values());
    const allowedIds = danhSachBe.map(x => x.MaHV);
    if (!allowedIds.length) {
      res.status(404).json({ error: 'Tài khoản này chưa có hồ sơ học viên.' });
      return null;
    }
    if (!reqId || reqId.toLowerCase() === 'me') {
      targetMaHV = ownIds[0] || allowedIds[0];
    } else if (!allowedIds.includes(reqId)) {
      res.status(403).json({ error: 'Bạn chỉ được phép xem sổ liên lạc và lịch sử học của chính mình hoặc thành viên trong hộ gia đình.' });
      return null;
    }
  } else if (lane === 'hlv') {
    const sessionMaGV = String(req.user?.maGV || '').trim();
    if (!sessionMaGV || !targetMaHV || targetMaHV.toLowerCase() === 'me') {
      res.status(403).json({ error: 'Không xác định được quyền Huấn luyện viên đối với học viên này.' });
      return null;
    }
    const ownChk = await pool.request()
      .input('maHV', sql.VarChar(20), targetMaHV)
      .input('maGV', sql.VarChar(20), sessionMaGV)
      .query(`
        SELECT TOP 1 1 AS Ok
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
        WHERE p.MaHV = @maHV
          AND l.MaGV = @maGV
          AND p.TrangThaiDuyet = N'DaDuyet'
        UNION ALL
        SELECT TOP 1 1 AS Ok
        FROM dbo.PHIEU_HOC_BU pb
        JOIN dbo.PHIEU_DANG_KY p ON pb.MaPhieuDK = p.MaPhieuDK
        JOIN dbo.LOP_HOC l ON pb.MaLopBu = l.MaLop
        WHERE p.MaHV = @maHV
          AND l.MaGV = @maGV
          AND pb.TrangThaiBu NOT IN (N'Huy', N'TuChoi')
      `);
    if (!ownChk.recordset.length) {
      res.status(403).json({ error: 'Bạn chỉ được xem sổ liên lạc của học viên thuộc lớp mình đang phụ trách.' });
      return null;
    }
  } else if (lane !== 'quanly') {
    res.status(403).json({ error: 'Bạn không có quyền truy cập sổ liên lạc học viên.' });
    return null;
  }

  if (!targetMaHV) {
    res.status(400).json({ error: 'Thiếu mã học viên.' });
    return null;
  }

  const hvRes = await pool.request()
    .input('maHV', sql.VarChar(20), targetMaHV)
    .query(`SELECT TOP 1 MaHV, HoTen, NamSinh, SoDienThoai, TinhTrangSucKhoe FROM dbo.HOC_VIEN WHERE MaHV = @maHV`);
  if (!hvRes.recordset.length) {
    res.status(404).json({ error: 'Không tìm thấy hồ sơ học viên.' });
    return null;
  }

  return { hocVien: hvRes.recordset[0], danhSachBe };
}

async function fetchSoLienLacData(pool, maHV, danhSachBe = []) {
  const [hasGhiChu, hasNhatKy] = await Promise.all([
    hasDiemDanhGhiChuColumn(pool),
    hasDiemDanhNhatKyColumns(pool)
  ]);

  const [pdkRes, ddRes, lsRes] = await Promise.all([
    pool.request()
      .input('maHV', sql.VarChar(20), maHV)
      .query(`
        SELECT
          p.MaPhieuDK, p.MaKhoaHoc, kh.TenKhoaHoc, kh.LoaiLop,
          p.MaLop, l.NhomNgayHoc, l.MaGV, gv.HoTen AS TenHLV,
          ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
          ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
          ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') AS TrangThaiKhoaHoc,
          p.TrangThaiDuyet, p.DanhGiaHLV, p.NhanXetHLV,
          CONVERT(VARCHAR(10), p.NgayDangKy, 23) AS NgayDangKy
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
        LEFT JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
        LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
        WHERE p.MaHV = @maHV
          AND p.TrangThaiDuyet = N'DaDuyet'
        ORDER BY CASE WHEN ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') = N'DaTotNghiep' THEN 1 ELSE 0 END, p.NgayDangKy DESC, p.MaPhieuDK DESC
      `),
    pool.request()
      .input('maHV', sql.VarChar(20), maHV)
      .query(`
        SELECT
          dd.MaDiemDanh,
          dd.MaPhieuDK,
          CONVERT(VARCHAR(10), dd.NgayDiemDanh, 23) AS NgayDiemDanh,
          dd.MaCaThucTe,
          ca.TenCa,
          CONVERT(VARCHAR(5), ca.GioBatDau, 108) AS GioBatDau,
          CONVERT(VARCHAR(5), ca.GioKetThuc, 108) AS GioKetThuc,
          ${hasNhatKy ? 'COALESCE(dd.MaLopLucDiemDanh, p.MaLop)' : 'p.MaLop'} AS MaLop,
          kh.TenKhoaHoc,
          ${hasNhatKy ? 'COALESCE(dd.MaGV_Day, dd.MaGV)' : 'dd.MaGV'} AS MaGVDay,
          gv.HoTen AS TenHLV,
          ISNULL(dd.LoaiBuoi, N'ChinhKhoa') AS LoaiBuoi,
          ${hasGhiChu ? 'dd.GhiChuKyNang' : 'CAST(NULL AS NVARCHAR(500)) AS GhiChuKyNang'},
          ${hasNhatKy ? 'dd.NoiDungHoc, dd.CaiThienHomNay' : 'CAST(NULL AS NVARCHAR(300)) AS NoiDungHoc, CAST(NULL AS NVARCHAR(500)) AS CaiThienHomNay'}
        FROM dbo.DIEM_DANH dd
        JOIN dbo.PHIEU_DANG_KY p ON dd.MaPhieuDK = p.MaPhieuDK
        LEFT JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
        LEFT JOIN dbo.CA_HOC ca ON dd.MaCaThucTe = ca.MaCa
        LEFT JOIN dbo.GIAO_VIEN gv ON ${hasNhatKy ? 'COALESCE(dd.MaGV_Day, dd.MaGV)' : 'dd.MaGV'} = gv.MaGV
        WHERE p.MaHV = @maHV
        ORDER BY dd.NgayDiemDanh DESC, dd.MaDiemDanh DESC
      `),
    pool.request()
      .input('maHV', sql.VarChar(20), maHV)
      .query(`
        SELECT
          ls.MaChuyen,
          ls.MaPhieuDK,
          ISNULL(ls.MaHV, p.MaHV) AS MaHV,
          ls.MaLopCu,
          ISNULL(ls.TenLopCu, CASE WHEN lCu.MaLop IS NOT NULL THEN lCu.MaLop + N' - ' + ISNULL(khCu.TenKhoaHoc, N'') ELSE ls.MaLopCu END) AS TenLopCu,
          ISNULL(ls.MaGVCu, lCu.MaGV) AS MaGVCu,
          ISNULL(ls.TenGVCu, gvCu.HoTen) AS TenGVCu,
          ls.MaLopMoi,
          ISNULL(ls.TenLopMoi, CASE WHEN lMoi.MaLop IS NOT NULL THEN lMoi.MaLop + N' - ' + ISNULL(khMoi.TenKhoaHoc, N'') ELSE ls.MaLopMoi END) AS TenLopMoi,
          ISNULL(ls.MaGVMoi, lMoi.MaGV) AS MaGVMoi,
          ISNULL(ls.TenGVMoi, gvMoi.HoTen) AS TenGVMoi,
          ISNULL(ls.SoBuoiDaHocLucChuyen, 0) AS SoBuoiDaHocLucChuyen,
          ls.LoaiThaoTac,
          ls.LyDo AS LyDoChuyen,
          ISNULL(ls.NguoiThucHien, ISNULL(ql.HoTen, ls.MaQL)) AS NguoiThucHien,
          ls.NgayChuyen
        FROM dbo.LICH_SU_CHUYEN_LOP ls
        LEFT JOIN dbo.PHIEU_DANG_KY p ON ls.MaPhieuDK = p.MaPhieuDK
        LEFT JOIN dbo.LOP_HOC lCu     ON ls.MaLopCu = lCu.MaLop
        LEFT JOIN dbo.KHOA_HOC khCu   ON lCu.MaKhoaHoc = khCu.MaKhoaHoc
        LEFT JOIN dbo.GIAO_VIEN gvCu  ON lCu.MaGV = gvCu.MaGV
        LEFT JOIN dbo.LOP_HOC lMoi    ON ls.MaLopMoi = lMoi.MaLop
        LEFT JOIN dbo.KHOA_HOC khMoi  ON lMoi.MaKhoaHoc = khMoi.MaKhoaHoc
        LEFT JOIN dbo.GIAO_VIEN gvMoi ON lMoi.MaGV = gvMoi.MaGV
        LEFT JOIN dbo.QUAN_LY ql      ON ls.MaQL = ql.MaQL
        WHERE ls.MaHV = @maHV OR p.MaHV = @maHV
        ORDER BY ls.NgayChuyen DESC, ls.MaChuyen DESC
      `).catch(() => ({ recordset: [] }))
  ]);

  const khoaHocList = pdkRes.recordset || [];
  const activePDK = khoaHocList[0] || null;
  const nhatKyDiemDanh = (ddRes.recordset || []).map(r => {
    const loai = String(r.LoaiBuoi || 'ChinhKhoa').trim();
    const trangThaiBuoi = loai === 'HocBu' ? 'Học bù' : (loai === 'BoSung' ? 'Học bổ sung' : 'Có mặt');
    const khungGio = (r.GioBatDau && r.GioKetThuc) ? `${r.GioBatDau}–${r.GioKetThuc}` : '';
    return {
      MaDiemDanh: r.MaDiemDanh,
      MaPhieuDK: r.MaPhieuDK,
      NgayDiemDanh: r.NgayDiemDanh,
      MaCaThucTe: r.MaCaThucTe || '',
      TenCa: r.TenCa || r.MaCaThucTe || 'Ca học',
      KhungGio: khungGio,
      MaLop: r.MaLop || '',
      TenKhoaHoc: r.TenKhoaHoc || '',
      MaGV: r.MaGVDay || '',
      TenHLV: r.TenHLV || r.MaGVDay || 'HLV trung tâm',
      LoaiBuoi: loai,
      TrangThaiBuoi: trangThaiBuoi,
      NoiDungHoc: r.NoiDungHoc || '',
      CaiThienHomNay: r.CaiThienHomNay || '',
      GhiChuKyNang: r.GhiChuKyNang || ''
    };
  });

  const lichSuChuyenLop = (lsRes.recordset || []).map(r => ({
    MaChuyen: r.MaChuyen,
    MaPhieuDK: r.MaPhieuDK,
    MaHV: r.MaHV,
    MaLopCu: r.MaLopCu,
    TenLopCu: r.TenLopCu || r.MaLopCu,
    MaGVCu: r.MaGVCu || '',
    TenGVCu: r.TenGVCu || 'Chưa phân công',
    MaLopMoi: r.MaLopMoi,
    TenLopMoi: r.TenLopMoi || r.MaLopMoi,
    MaGVMoi: r.MaGVMoi || '',
    TenGVMoi: r.TenGVMoi || 'Chưa phân công',
    SoBuoiDaHocLucChuyen: Number(r.SoBuoiDaHocLucChuyen || 0),
    LoaiThaoTac: r.LoaiThaoTac || 'ChuyenLe',
    LyDoChuyen: r.LyDoChuyen || '',
    NguoiThucHien: r.NguoiThucHien || 'Quản lý',
    NgayChuyen: r.NgayChuyen
  }));

  const latestWithContent = nhatKyDiemDanh.find(x => x.NoiDungHoc) || null;
  const latestWithImprovement = nhatKyDiemDanh.find(x => x.CaiThienHomNay || x.GhiChuKyNang) || null;
  const tongBuoiDaHoc = activePDK
    ? Number(activePDK.SoBuoiDaHoc || 0)
    : nhatKyDiemDanh.length;

  return {
    danhSachBe,
    khoaHocDangTheo: khoaHocList,
    tomTat: {
      soBuoiDaHoc: tongBuoiDaHoc,
      soBuoiChuan: activePDK ? Number(activePDK.SoBuoiChuan || 15) : 15,
      soLuotDiemDanh: nhatKyDiemDanh.length,
      kyNangGanNhat: latestWithContent ? latestWithContent.NoiDungHoc : (nhatKyDiemDanh[0]?.GhiChuKyNang || 'Chưa ghi nhận'),
      nhanXetGanNhat: latestWithImprovement ? (latestWithImprovement.CaiThienHomNay || latestWithImprovement.GhiChuKyNang) : '',
      soLanChuyenLop: lichSuChuyenLop.length,
      lopHienTai: activePDK?.MaLop || '',
      tenHLVHienTai: activePDK?.TenHLV || '',
      tenKhoaHocHienTai: activePDK?.TenKhoaHoc || ''
    },
    nhatKyDiemDanh,
    lichSuChuyenLop
  };
}

// 1. Tra cứu tổng hợp Sổ liên lạc & Lịch sử chuyển lớp
app.get('/api/hocvien/:maHV/so-lien-lac', async (req, res) => {
  try {
    const pool = await poolPromise;
    const access = await resolveSoLienLacAccess(pool, req, res, req.params.maHV);
    if (!access) return;
    const payload = await fetchSoLienLacData(pool, access.hocVien.MaHV, access.danhSachBe);
    res.json({ hocVien: access.hocVien, ...payload });
  } catch (err) {
    console.error('Lỗi GET /api/hocvien/:maHV/so-lien-lac:', err);
    res.status(500).json({ error: err.message });
  }
});

// 2. Endpoint tách riêng Nhật ký học
app.get('/api/hocvien/:maHV/nhat-ky-hoc', async (req, res) => {
  try {
    const pool = await poolPromise;
    const access = await resolveSoLienLacAccess(pool, req, res, req.params.maHV);
    if (!access) return;
    const payload = await fetchSoLienLacData(pool, access.hocVien.MaHV, access.danhSachBe);
    res.json({ hocVien: access.hocVien, tomTat: payload.tomTat, nhatKyDiemDanh: payload.nhatKyDiemDanh });
  } catch (err) {
    console.error('Lỗi GET /api/hocvien/:maHV/nhat-ky-hoc:', err);
    res.status(500).json({ error: err.message });
  }
});

// 3. Endpoint tách riêng Lịch sử chuyển lớp
app.get('/api/hocvien/:maHV/lich-su-chuyen-lop', async (req, res) => {
  try {
    const pool = await poolPromise;
    const access = await resolveSoLienLacAccess(pool, req, res, req.params.maHV);
    if (!access) return;
    const payload = await fetchSoLienLacData(pool, access.hocVien.MaHV, access.danhSachBe);
    res.json({ hocVien: access.hocVien, soLanChuyenLop: payload.lichSuChuyenLop.length, lichSuChuyenLop: payload.lichSuChuyenLop });
  } catch (err) {
    console.error('Lỗi GET /api/hocvien/:maHV/lich-su-chuyen-lop:', err);
    res.status(500).json({ error: err.message });
  }
});

// 4. API Chuyển lớp theo mã học viên (chỉ Quản lý — kiểm tra sĩ số, bảo toàn buổi học, tự động ghi LICH_SU_CHUYEN_LOP)
app.post('/api/hocvien/:maHV/chuyen-lop', async (req, res) => {
  const maHV = String(req.params.maHV || '').trim();
  const maLopMoi = String(req.body?.maLopMoi || '').trim();
  const maPhieuDKInput = String(req.body?.maPhieuDK || '').trim();
  const lyDo = String(req.body?.lyDo || req.body?.lyDoChuyen || '').trim() || 'Điều chuyển lớp theo yêu cầu quản lý';

  if (!maHV || !maLopMoi) {
    return res.status(400).json({ error: 'Thiếu mã học viên hoặc mã lớp mới.' });
  }

  const pool = await poolPromise;
  const tx = new sql.Transaction(pool);
  let txStarted = false;

  try {
    await tx.begin();
    txStarted = true;

    const pdkRes = await new sql.Request(tx)
      .input('maHV', sql.VarChar(20), maHV)
      .input('maPDK', sql.VarChar(20), maPhieuDKInput)
      .query(`
        SELECT TOP 1 p.MaPhieuDK, p.MaHV, p.MaKhoaHoc, p.MaLop, p.TrangThaiDuyet,
               ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') AS TrangThaiKhoaHoc,
               ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
               hv.HoTen
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
        WHERE p.MaHV = @maHV
          AND p.TrangThaiDuyet = N'DaDuyet'
          AND (@maPDK = '' OR p.MaPhieuDK = @maPDK)
        ORDER BY CASE WHEN ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') = N'DaTotNghiep' THEN 1 ELSE 0 END, p.NgayDangKy DESC
      `);

    if (!pdkRes.recordset.length) {
      await tx.rollback(); txStarted = false;
      return res.status(404).json({ error: 'Không tìm thấy phiếu đăng ký đã duyệt đang học của học viên này.' });
    }
    const pdk = pdkRes.recordset[0];
    const maLopCu = String(pdk.MaLop || '').trim();
    if (pdk.TrangThaiKhoaHoc === 'DaTotNghiep') {
      await tx.rollback(); txStarted = false;
      return res.status(400).json({ error: 'Học viên đã tốt nghiệp, không thể chuyển lớp.' });
    }
    if (maLopCu === maLopMoi) {
      await tx.rollback(); txStarted = false;
      return res.status(400).json({ error: 'Lớp mới trùng với lớp hiện tại của học viên.' });
    }

    const lopRes = await new sql.Request(tx)
      .input('maLopMoi', sql.VarChar(20), maLopMoi)
      .query(`
        SELECT l.MaLop, l.MaKhoaHoc, l.TrangThaiLop, ISNULL(kh.SiSoToiDa, 6) AS SiSoToiDa
        FROM dbo.LOP_HOC l
        JOIN dbo.KHOA_HOC kh ON l.MaKhoaHoc = kh.MaKhoaHoc
        WHERE l.MaLop = @maLopMoi
      `);
    if (!lopRes.recordset.length) {
      await tx.rollback(); txStarted = false;
      return res.status(404).json({ error: `Không tìm thấy lớp "${maLopMoi}".` });
    }
    const lopDich = lopRes.recordset[0];
    if (String(lopDich.MaKhoaHoc).trim() !== String(pdk.MaKhoaHoc).trim()) {
      await tx.rollback(); txStarted = false;
      return res.status(400).json({ error: 'Lớp chuyển đến phải thuộc cùng khóa học với học viên.' });
    }

    const cntRes = await new sql.Request(tx)
      .input('maLopMoi', sql.VarChar(20), maLopMoi)
      .query(`
        SELECT COUNT(*) AS Total
        FROM dbo.PHIEU_DANG_KY
        WHERE MaLop = @maLopMoi
          AND ISNULL(TrangThaiKhoaHoc, N'') <> N'DaTotNghiep'
          AND TrangThaiDuyet = N'DaDuyet'
      `);
    const siSoDich = Number(cntRes.recordset[0]?.Total || 0);
    if (siSoDich >= Number(lopDich.SiSoToiDa || 6)) {
      await tx.rollback(); txStarted = false;
      return res.status(400).json({ error: `Lớp ${maLopMoi} đã đủ sĩ số (${siSoDich}/${lopDich.SiSoToiDa}).` });
    }

    await new sql.Request(tx)
      .input('maPDK', sql.VarChar(20), pdk.MaPhieuDK)
      .input('maLopMoi', sql.VarChar(20), maLopMoi)
      .query(`UPDATE dbo.PHIEU_DANG_KY SET MaLop = @maLopMoi WHERE MaPhieuDK = @maPDK`);

    if (maLopCu) await _dongBoSiSoLopTrongTx(tx, maLopCu);
    await _dongBoSiSoLopTrongTx(tx, maLopMoi);

    const nguoiTH = req.user ? `${req.user.name || req.user.username} (${req.user.username || req.user.maTK})` : 'Quản lý';
    const logInfo = await ghiLichSuChuyenLop(tx, {
      maPhieuDK: pdk.MaPhieuDK,
      maHV: pdk.MaHV,
      maLopCu,
      maLopMoi,
      soBuoiDaHoc: pdk.SoBuoiDaHoc,
      loaiThaoTac: 'ChuyenLe',
      lyDo,
      maQL: req.user?.maQL || null,
      nguoiThucHien: nguoiTH
    });

    await tx.commit();
    txStarted = false;

    res.json({
      success: true,
      message: `Đã chuyển học viên ${pdk.HoTen} từ ${maLopCu || 'Chưa xếp'} sang ${maLopMoi} (bảo toàn ${pdk.SoBuoiDaHoc} buổi đã học).`,
      maPhieuDK: pdk.MaPhieuDK,
      maLopCu,
      maLopMoi,
      soBuoiDaHoc: pdk.SoBuoiDaHoc,
      lichSuChuyenLop: logInfo
    });
  } catch (err) {
    if (txStarted) { try { await tx.rollback(); } catch (_) {} }
    console.error('Lỗi POST /api/hocvien/:maHV/chuyen-lop:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==================== API QUÉT MÃ QR 2 NHÁNH (QUẢN LÝ & GIÁO VIÊN) ====================
async function timMaGVTuYeuCau(pool, maGVInput, usernameInput) {
  let maGV = (maGVInput || '').trim();
  if (maGV) return maGV;
  const u = (usernameInput || '').trim();
  if (!u) return '';

  const tkRes = await pool.request()
    .input('u', sql.NVarChar(100), u)
    .query('SELECT TOP 1 * FROM dbo.TAI_KHOAN WHERE TenDangNhap = @u');
  if (!tkRes.recordset.length) return '';

  const tk = tkRes.recordset[0];
  maGV = tk.MaGV || tk.MaGiaoVien || tk.MaLienKet || '';
  if (!maGV && tk.MaTK) {
    try {
      const gvTk = await pool.request()
        .input('maTK', sql.VarChar(20), tk.MaTK)
        .query('SELECT TOP 1 MaGV FROM dbo.GIAO_VIEN WHERE MaTK = @maTK');
      if (gvTk.recordset.length) maGV = gvTk.recordset[0].MaGV;
    } catch (_) {}
  }
  if (!maGV && (tk.HoTen || tk.TenHienThi)) {
    const ten = (tk.HoTen || tk.TenHienThi).trim();
    const gvTen = await pool.request()
      .input('ten', sql.NVarChar(150), ten)
      .query('SELECT TOP 1 MaGV FROM dbo.GIAO_VIEN WHERE LTRIM(RTRIM(HoTen)) = @ten');
    if (gvTen.recordset.length) maGV = gvTen.recordset[0].MaGV;
  }
  return maGV;
}

app.get('/api/qr/tra-cuu', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rawCode = String(req.query.code || '').trim();
    // Tuyệt đối không tin role / maGV từ query client: luôn lấy theo phiên xác thực
    const role = req.user.roleLane === 'quanly' ? 'QuanLy' : 'GiaoVien';
    const ngay = String(req.query.ngay || '').trim() || new Date().toISOString().slice(0, 10);
    const maGVCurrent = role === 'GiaoVien'
      ? String(req.user.maGV || '').trim()
      : '';

    if (!rawCode) {
      return res.status(400).json({ error: 'Chưa có dữ liệu mã QR hoặc mã học viên.' });
    }

    // Phân tích chuỗi QR: KINHNGU_CHECKIN|HV76|Phạm Minh Đức  hoặc HV76  hoặc PDK81
    let token = rawCode;
    if (rawCode.includes('|')) {
      const parts = rawCode.split('|').map(s => s.trim()).filter(Boolean);
      token = parts[0].toUpperCase().includes('KINHNGU') ? (parts[1] || '') : parts[0];
    }
    token = token.replace(/^#/, '').trim();

    let maHV = '';
    let uuTienPhieu = '';

    // 1. Thử tìm theo MaHV trước
    const hvDirect = await pool.request()
      .input('id', sql.VarChar(30), token)
      .query('SELECT TOP 1 * FROM dbo.HOC_VIEN WHERE MaHV = @id');

    let hocVien = hvDirect.recordset[0] || null;
    if (hocVien) {
      maHV = hocVien.MaHV;
    } else {
      // 2. Thử tìm theo MaPhieuDK
      const pdkDirect = await pool.request()
        .input('pdk', sql.VarChar(30), token)
        .query('SELECT TOP 1 MaHV, MaPhieuDK FROM dbo.PHIEU_DANG_KY WHERE MaPhieuDK = @pdk');
      if (pdkDirect.recordset.length) {
        maHV = pdkDirect.recordset[0].MaHV;
        uuTienPhieu = pdkDirect.recordset[0].MaPhieuDK;
        const hv2 = await pool.request()
          .input('id', sql.VarChar(30), maHV)
          .query('SELECT TOP 1 * FROM dbo.HOC_VIEN WHERE MaHV = @id');
        hocVien = hv2.recordset[0] || null;
      }
    }

    if (!hocVien) {
      return res.status(404).json({ error: `Không tìm thấy học viên khớp mã "${token}".` });
    }

    const fmtDate = (d) => {
      if (!d) return '';
      if (d instanceof Date) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }
      return String(d).slice(0, 10);
    };
    const fmtTime = (t) => {
      if (!t) return '';
      if (t instanceof Date) {
        return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
      }
      return String(t).slice(0, 5);
    };

    const [pdkRes, caRes, gvRes, lopRes] = await Promise.all([
      pool.request()
        .input('maHV', sql.VarChar(30), maHV)
        .query(`
          SELECT p.*, kh.TenKhoaHoc, kh.LoaiLop, kh.CapDo, ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan
          FROM dbo.PHIEU_DANG_KY p
          LEFT JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
          WHERE p.MaHV = @maHV
          ORDER BY
            CASE WHEN p.TrangThaiDuyet = 'DaDuyet' AND p.TrangThaiKhoaHoc <> 'DaTotNghiep' THEN 0
                 WHEN p.TrangThaiDuyet = 'DaDuyet' THEN 1
                 ELSE 2 END,
            p.MaPhieuDK DESC
        `),
      pool.request().query('SELECT * FROM dbo.CA_HOC ORDER BY GioBatDau, MaCa'),
      pool.request().query('SELECT * FROM dbo.GIAO_VIEN'),
      pool.request().query('SELECT * FROM dbo.LOP_HOC')
    ]);

    const dsCaHoc = (caRes.recordset || []).map(c => {
      const bd = fmtTime(c.GioBatDau);
      const kt = fmtTime(c.GioKetThuc);
      return {
        maCa: c.MaCa,
        tenCa: c.TenCa || c.MaCa,
        gioBatDau: bd,
        gioKetThuc: kt,
        nhan: `${c.TenCa || c.MaCa}${bd && kt ? ` (${bd}–${kt})` : ''}`
      };
    });

    const caMap = {};
    dsCaHoc.forEach(c => { caMap[c.maCa] = c; });

    const gvMap = {};
    (gvRes.recordset || []).forEach(g => {
      gvMap[g.MaGV] = g.HoTen || g.TenGV || g.MaGV;
    });

    const lopMap = {};
    (lopRes.recordset || []).forEach(l => { lopMap[l.MaLop] = l; });

    // Tự gợi ý ca gần nhất với giờ hiện tại
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    let caGoiY = dsCaHoc[0]?.maCa || '';
    let bestDiff = Infinity;
    dsCaHoc.forEach(c => {
      if (!c.gioBatDau) return;
      const [h, m] = c.gioBatDau.split(':').map(Number);
      const diff = Math.abs((h * 60 + m) - nowMin);
      if (diff < bestDiff) {
        bestDiff = diff;
        caGoiY = c.maCa;
      }
    });

    // Dựng danh sách hồ sơ phiếu đăng ký kèm điểm danh & học bù
    const dsPhieu = [];
    for (const p of (pdkRes.recordset || [])) {
      const lop = lopMap[p.MaLop] || null;
      const maGVLop = lop?.MaGV || '';
      const tenGVLop = gvMap[maGVLop] || maGVLop || 'Chưa phân công';

      const ddRes = await pool.request()
        .input('maPhieuDK', sql.VarChar(30), p.MaPhieuDK)
        .query('SELECT * FROM dbo.DIEM_DANH WHERE MaPhieuDK = @maPhieuDK ORDER BY NgayDiemDanh ASC, MaDiemDanh ASC');
      const rawLogs = ddRes.recordset || [];

      let hocBuRows = [];
      try {
        const hbRes = await pool.request()
          .input('maPhieuDK', sql.VarChar(30), p.MaPhieuDK)
          .query('SELECT * FROM dbo.PHIEU_HOC_BU WHERE MaPhieuDK = @maPhieuDK');
        hocBuRows = hbRes.recordset || [];
      } catch (_) {}

      const hocBuHomNayRow = hocBuRows.find(hb => {
        const ngayBu = fmtDate(hb.NgayHocBu || hb.NgayBu || hb.Ngay);
        const tt = String(hb.TrangThaiBu || hb.TrangThai || '');
        return ngayBu === ngay && tt !== 'Huy' && tt !== 'TuChoi' && tt !== 'DaDiemDanh';
      }) || null;

      let phieuHocBuHomNay = null;
      if (hocBuHomNayRow) {
        const maLopBu = hocBuHomNayRow.MaLopBu || hocBuHomNayRow.MaLopGhep || hocBuHomNayRow.MaLop || p.MaLop;
        const lopBu = lopMap[maLopBu] || lop;
        const maCaBu = hocBuHomNayRow.CaHocBu || hocBuHomNayRow.MaCaBu || hocBuHomNayRow.MaCa || '';
        phieuHocBuHomNay = {
          maPhieuBu: hocBuHomNayRow.MaPhieuBu || hocBuHomNayRow.MaHocBu || hocBuHomNayRow.ID,
          ngay: fmtDate(hocBuHomNayRow.NgayHocBu || hocBuHomNayRow.NgayBu || hocBuHomNayRow.Ngay),
          maLopBu,
          maCaBu,
          tenCaBu: caMap[maCaBu]?.nhan || maCaBu,
          maGVBu: lopBu?.MaGV || maGVLop
        };
      }

      const logHomNay = rawLogs.find(r => fmtDate(r.NgayDiemDanh) === ngay) || null;
      const soBuoiChuan = Number(p.SoBuoiChuan || 15);
      const soBuoiDaHoc = Math.max(Number(p.SoBuoiDaHoc || 0), rawLogs.length);
      const soBuoiTruocDo = Math.max(0, soBuoiDaHoc - rawLogs.length);

      const hocBuDateSet = new Set(
        hocBuRows
          .filter(hb => !['Huy', 'TuChoi'].includes(String(hb.TrangThaiBu || hb.TrangThai || '')))
          .map(hb => fmtDate(hb.NgayHocBu || hb.NgayBu || hb.Ngay))
          .filter(Boolean)
      );

      const lichSu = rawLogs.map((r, idx) => {
        const buoiThu = soBuoiTruocDo + idx + 1;
        const ngayDD = fmtDate(r.NgayDiemDanh);
        const caInfo = caMap[r.MaCaThucTe];
        const rawLoai = String(r.LoaiBuoi || '').trim();
        let loaiBuoi = 'ChinhKhoa';
        if (rawLoai === 'BoSung' || rawLoai === 'HocBoSung') loaiBuoi = 'HocBoSung';
        else if (rawLoai === 'HocBu') loaiBuoi = 'HocBu';
        else if (buoiThu > soBuoiChuan) loaiBuoi = 'HocBoSung';
        else if (hocBuDateSet.has(ngayDD)) loaiBuoi = 'HocBu';
        return {
          buoiThu,
          ngay: ngayDD,
          maCa: r.MaCaThucTe || '',
          tenCa: caInfo?.tenCa || r.MaCaThucTe || '',
          khungGio: caInfo ? `${caInfo.gioBatDau}–${caInfo.gioKetThuc}` : '',
          tenGV: gvMap[r.MaGV] || r.MaGV || '',
          loai: loaiBuoi,
          loaiBuoi: rawLoai || loaiBuoi,
          ghiChuKyNang: r.GhiChuKyNang || ''
        };
      });

      // Kiểm tra phân quyền cho Giáo viên
      let coQuyenDiemDanh = true;
      let lyDoChan = '';
      if (p.TrangThaiDuyet !== 'DaDuyet') {
        coQuyenDiemDanh = false;
        lyDoChan = p.TrangThaiDuyet === 'ChoThanhToan'
          ? 'Hồ sơ đang Chờ thanh toán học phí, chưa thể điểm danh.'
          : `Phiếu đang ở trạng thái "${p.TrangThaiDuyet}", chưa được xếp lớp chính thức.`;
      } else if (p.TrangThaiKhoaHoc === 'DaTotNghiep') {
        coQuyenDiemDanh = false;
        lyDoChan = 'Học viên đã chốt tốt nghiệp khóa này.';
      } else if (role === 'GiaoVien') {
        const dungGVLop = maGVCurrent && maGVLop === maGVCurrent;
        const dungGVBu = maGVCurrent && phieuHocBuHomNay && phieuHocBuHomNay.maGVBu === maGVCurrent;
        if (!dungGVLop && !dungGVBu) {
          coQuyenDiemDanh = false;
          lyDoChan = `Học viên thuộc lớp ${p.MaLop || '—'} do HLV ${tenGVLop} phụ trách (không thuộc quyền điểm danh của bạn).`;
        }
      }

      let loaiGoiY = 'ChinhThuc';
      if (phieuHocBuHomNay) loaiGoiY = 'HocBu';
      else if (p.TrangThaiKhoaHoc === 'HocBoSung' || soBuoiDaHoc >= soBuoiChuan) {
        loaiGoiY = p.TrangThaiKhoaHoc === 'HocBoSung' ? 'HocBoSung' : 'ChinhThuc';
      }

      dsPhieu.push({
        maPhieuDK: p.MaPhieuDK,
        tenKhoaHoc: p.TenKhoaHoc || p.MaKhoaHoc,
        loaiLop: p.LoaiLop || '',
        maLop: p.MaLop || '',
        lichLop: lop?.NhomNgayHoc || lop?.NhomNgay || lop?.LichHoc || '',
        maGVLop,
        tenGVLop,
        trangThaiDuyet: p.TrangThaiDuyet || '',
        trangThaiKhoaHoc: p.TrangThaiKhoaHoc || 'DangHoc',
        hocPhiThucThu: Number(p.HocPhiThucThu || p.TongTien || 0),
        soBuoiDaHoc,
        soBuoiChuan,
        soBuoiTruocDo,
        danhGiaHLV: p.DanhGiaHLV || '',
        nhanXetHLV: p.NhanXetHLV || '',
        daDiemDanhHomNay: Boolean(logHomNay),
        caDaDiemDanhHomNay: logHomNay ? (caMap[logHomNay.MaCaThucTe]?.nhan || logHomNay.MaCaThucTe) : '',
        phieuHocBuHomNay,
        loaiGoiY,
        coQuyenDiemDanh,
        lyDoChan,
        lichSu
      });
    }

    // Ưu tiên đưa phiếu được quét trực tiếp lên đầu
    if (uuTienPhieu) {
      dsPhieu.sort((a, b) => (a.maPhieuDK === uuTienPhieu ? -1 : b.maPhieuDK === uuTienPhieu ? 1 : 0));
    }

    // Tra quà tặng ưu đãi (an toàn nếu khác tên bảng)
    let quaTang = [];
    for (const tbl of ['PHIEU_QUA_TANG', 'PHIEU_PHAT_QUA', 'QUA_TANG_HOC_VIEN']) {
      try {
        const chk = await pool.request().query(`SELECT OBJECT_ID('dbo.${tbl}') AS ObjId`);
        if (chk.recordset[0]?.ObjId) {
          const qtRes = await pool.request()
            .input('maHV', sql.VarChar(30), maHV)
            .query(`
              SELECT TOP 5 q.*
              FROM dbo.${tbl} q
              LEFT JOIN dbo.PHIEU_DANG_KY p ON q.MaPhieuDK = p.MaPhieuDK
              WHERE p.MaHV = @maHV
            `);
          quaTang = (qtRes.recordset || []).map(q => ({
            tenQua: q.TenDungCu || q.TenQua || q.MaDungCu || 'Quà ưu đãi',
            trangThai: q.TrangThai || q.TrangThaiPhat || 'Chờ nhận'
          }));
          break;
        }
      } catch (_) {}
    }

    const sucKhoe = String(hocVien.TinhTrangSucKhoe || '').trim();
    const coCanhBaoSucKhoe = Boolean(
      sucKhoe && !/^(bình thường|binh thuong|tốt|tot|khỏe|khoe|không|khong|none|-|—)$/i.test(sucKhoe)
    );

    res.json({
      role,
      maGVCurrent,
      ngay,
      caGoiY,
      dsCaHoc,
      hocVien: {
        maHV: hocVien.MaHV,
        hoTen: hocVien.HoTen || '',
        sdt: hocVien.SoDienThoai || hocVien.SDT || '',
        namSinh: hocVien.NamSinh || (hocVien.NgaySinh ? fmtDate(hocVien.NgaySinh) : ''),
        sucKhoe: sucKhoe || 'Bình thường',
        coCanhBaoSucKhoe
      },
      quaTang,
      dsPhieu
    });
  } catch (err) {
    console.error('Lỗi GET /api/qr/tra-cuu:', err);
    res.status(500).json({ error: 'Lỗi hệ thống khi tra cứu mã QR.' });
  }
});

app.post('/api/qr/diem-danh', async (req, res) => {
  const {
    maPhieuDK,
    ngayDiemDanh,
    maCaThucTe,
    maPhieuBu = null,
    loai = 'ChinhThuc',
    ghiChuKyNang = null
  } = req.body || {};
  // Tuyệt đối không tin role / maGV từ body client: luôn lấy theo phiên xác thực
  const role = req.user.roleLane === 'quanly' ? 'QuanLy' : 'GiaoVien';

  if (!maPhieuDK || !ngayDiemDanh || !maCaThucTe) {
    return res.status(400).json({ error: 'Thiếu thông tin điểm danh (Phiếu ĐK, Ngày hoặc Ca học).' });
  }

  const pool = await poolPromise;
  const transaction = new sql.Transaction(pool);

  try {
    const maGVCurrent = role === 'GiaoVien'
      ? String(req.user.maGV || '').trim()
      : '';

    await transaction.begin();

    const pdkRes = await new sql.Request(transaction)
      .input('maPhieuDK', sql.VarChar(30), maPhieuDK)
      .query(`
        SELECT p.MaPhieuDK, p.MaHV, p.MaLop, p.TrangThaiDuyet,
               ISNULL(p.TrangThaiKhoaHoc, N'DangHoc') AS TrangThaiKhoaHoc,
               ISNULL(p.SoBuoiDaHoc, 0) AS SoBuoiDaHoc,
               ISNULL(kh.SoBuoiChuan, 15) AS SoBuoiChuan,
               l.MaGV AS MaGVLop,
               hv.HoTen AS TenHV
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
        LEFT JOIN dbo.LOP_HOC l ON p.MaLop = l.MaLop
        LEFT JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
        WHERE p.MaPhieuDK = @maPhieuDK
      `);

    if (!pdkRes.recordset.length) {
      await transaction.rollback();
      return res.status(404).json({ error: 'Không tìm thấy phiếu đăng ký học viên.' });
    }
    const pdk = pdkRes.recordset[0];

    if (pdk.TrangThaiDuyet !== 'DaDuyet') {
      await transaction.rollback();
      return res.status(400).json({ error: 'Hồ sơ chưa được duyệt thanh toán/xếp lớp, không thể điểm danh.' });
    }
    if (pdk.TrangThaiKhoaHoc === 'DaTotNghiep') {
      await transaction.rollback();
      return res.status(400).json({ error: 'Học viên này đã tốt nghiệp, không thể điểm danh thêm.' });
    }

    // Kiểm tra phiếu học bù khớp (theo maPhieuBu hoặc theo ngày)
    const hbCheckRes = await new sql.Request(transaction)
      .input('maPhieuDK', sql.VarChar(30), maPhieuDK)
      .input('ngay', sql.VarChar(10), ngayDiemDanh)
      .input('maPhieuBu', sql.VarChar(30), maPhieuBu ? String(maPhieuBu).trim() : '')
      .query(`
        SELECT TOP 1 pb.MaPhieuBu, pb.MaLopBu, pb.TrangThaiBu, lBu.MaGV AS MaGVBu
        FROM dbo.PHIEU_HOC_BU pb
        LEFT JOIN dbo.LOP_HOC lBu ON pb.MaLopBu = lBu.MaLop
        WHERE pb.MaPhieuDK = @maPhieuDK
          AND pb.TrangThaiBu NOT IN (N'Huy', N'TuChoi')
          AND (
            (@maPhieuBu <> '' AND pb.MaPhieuBu = @maPhieuBu)
            OR (@maPhieuBu = '' AND pb.NgayHocBu = CAST(@ngay AS DATE))
          )
      `);
    const phieuBuKhop = hbCheckRes.recordset[0] || null;

    // Xác định đúng MaGV ghi nhận công dạy (Quản lý quét thay vẫn giữ nguyên công dạy cho HLV của lớp!)
    let maGVGhiNhan = (phieuBuKhop && phieuBuKhop.MaGVBu) || pdk.MaGVLop || maGVCurrent;
    if (role === 'GiaoVien') {
      if (!maGVCurrent) {
        await transaction.rollback();
        return res.status(403).json({ error: 'Không xác định được tài khoản Huấn luyện viên đang đăng nhập.' });
      }
      const laGVLopGoc = pdk.MaGVLop && String(pdk.MaGVLop).trim() === String(maGVCurrent).trim();
      const laGVHocBu = Boolean(phieuBuKhop && phieuBuKhop.MaGVBu && String(phieuBuKhop.MaGVBu).trim() === String(maGVCurrent).trim());
      if (!laGVLopGoc && !laGVHocBu) {
        await transaction.rollback();
        return res.status(403).json({ error: 'Học viên này không thuộc lớp bạn phụ trách.' });
      }
      maGVGhiNhan = maGVCurrent;
    }

    if (!maGVGhiNhan) {
      const anyGV = await new sql.Request(transaction).query('SELECT TOP 1 MaGV FROM dbo.GIAO_VIEN');
      maGVGhiNhan = anyGV.recordset[0]?.MaGV || 'GV01';
    }

    // Chống điểm danh trùng trong cùng 1 ngày
    const dupRes = await new sql.Request(transaction)
      .input('maPhieuDK', sql.VarChar(30), maPhieuDK)
      .input('ngay', sql.VarChar(10), ngayDiemDanh)
      .query(`
        SELECT TOP 1 MaCaThucTe FROM dbo.DIEM_DANH
        WHERE MaPhieuDK = @maPhieuDK AND NgayDiemDanh = CAST(@ngay AS DATE)
      `);

    if (dupRes.recordset.length) {
      await transaction.rollback();
      return res.status(400).json({
        error: `Học viên đã được điểm danh ngày ${ngayDiemDanh} (${dupRes.recordset[0].MaCaThucTe}) rồi!`
      });
    }

    // Cộng dồn số buổi & xác định đúng LoaiBuoi (BoSung / HocBu / ChinhKhoa)
    const soBuoiMoi = Number(pdk.SoBuoiDaHoc || 0) + 1;
    const soBuoiChuan = Number(pdk.SoBuoiChuan || 15);
    const trangThaiGoc = pdk.TrangThaiKhoaHoc || 'DangHoc';
    const loaiBuoiGhi = (trangThaiGoc === 'HocBoSung' || loai === 'HocBoSung' || soBuoiMoi > soBuoiChuan)
      ? 'BoSung'
      : ((maPhieuBu || phieuBuKhop) ? 'HocBu' : 'ChinhKhoa');

    // Ghi bản ghi DIEM_DANH kèm LoaiBuoi & GhiChuKyNang (nếu có cột)
    await insertDiemDanhRecord(transaction, {
      maPhieuDK,
      maGV: maGVGhiNhan,
      ngayDiemDanh,
      maCaThucTe,
      loaiBuoi: loaiBuoiGhi,
      ghiChuKyNang
    });

    let trangThaiMoi = trangThaiGoc;
    if (trangThaiMoi === 'DangHoc' && soBuoiMoi >= soBuoiChuan) {
      trangThaiMoi = 'ChoDanhGia';
    }

    await new sql.Request(transaction)
      .input('maPhieuDK', sql.VarChar(30), maPhieuDK)
      .input('soBuoiMoi', sql.Int, soBuoiMoi)
      .input('trangThaiMoi', sql.NVarChar(50), trangThaiMoi)
      .query(`
        UPDATE dbo.PHIEU_DANG_KY
        SET SoBuoiDaHoc = @soBuoiMoi, TrangThaiKhoaHoc = @trangThaiMoi
        WHERE MaPhieuDK = @maPhieuDK
      `);

    // Nếu là học bù -> cập nhật phiếu học bù sang DaDiemDanh (không nuốt lỗi)
    if (maPhieuBu) {
      await new sql.Request(transaction)
        .input('maPhieuBu', sql.VarChar(30), String(maPhieuBu).trim())
        .query(`
          UPDATE dbo.PHIEU_HOC_BU
          SET TrangThaiBu = N'DaDiemDanh'
          WHERE MaPhieuBu = @maPhieuBu
            AND TrangThaiBu NOT IN (N'Huy', N'TuChoi')
        `);
    } else if (phieuBuKhop) {
      await new sql.Request(transaction)
        .input('maPhieuDK', sql.VarChar(30), maPhieuDK)
        .input('ngay', sql.VarChar(10), ngayDiemDanh)
        .query(`
          UPDATE dbo.PHIEU_HOC_BU
          SET TrangThaiBu = N'DaDiemDanh'
          WHERE MaPhieuDK = @maPhieuDK
            AND NgayHocBu = CAST(@ngay AS DATE)
            AND TrangThaiBu NOT IN (N'DaDiemDanh', N'Huy', N'TuChoi')
        `);
    }

    await transaction.commit();

    res.json({
      success: true,
      message: `Điểm danh thành công cho ${pdk.TenHV || pdk.MaHV} (Buổi ${soBuoiMoi}/${soBuoiChuan})!`,
      tenHV: pdk.TenHV || pdk.MaHV,
      maPhieuDK,
      soBuoiCu: Number(pdk.SoBuoiDaHoc || 0),
      soBuoiMoi,
      soBuoiChuan,
      trangThaiMoi,
      maGVGhiNhan,
      loai,
      loaiBuoi: loaiBuoiGhi
    });
  } catch (err) {
    try { await transaction.rollback(); } catch (_) {}
    console.error('Lỗi POST /api/qr/diem-danh:', err);
    res.status(500).json({ error: 'Không thể lưu điểm danh QR. Vui lòng thử lại.' });
  }
});
// ==================== SMART MAKEUP PASS (CHON NGAY + CUNG KHOA + CUNG HLV + CHUONG QL) ====================
app.get('/api/giaovien/:maGV/hocbu/radar', async (req, res) => {
  try {
    const maGV = assertCoachIdentity(req, res, req.params.maGV);
    if (!maGV) return;
    const pool = await poolPromise;
    const { maPhieuDK, ngayHocBu } = req.query;
    const meta = await getHocBuMeta(pool);

    if (!maPhieuDK) {
      return res.status(400).json({ error: 'Thiếu mã phiếu đăng ký học viên.' });
    }

    const pdkRes = await pool.request()
      .input('maPhieuDK', sql.VarChar(30), maPhieuDK)
      .query(`
        SELECT p.MaPhieuDK, p.MaHV, p.MaLop, p.MaKhoaHoc,
               hv.HoTen AS TenHV,
               lg.MaGV AS MaGVGoc, lg.MaKhoaHoc AS MaKhoaHocLop,
               gv.HoTen AS TenHLVGoc,
               kh.TenKhoaHoc
        FROM dbo.PHIEU_DANG_KY p
        LEFT JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
        LEFT JOIN dbo.LOP_HOC lg ON p.MaLop = lg.MaLop
        LEFT JOIN dbo.GIAO_VIEN gv ON lg.MaGV = gv.MaGV
        LEFT JOIN dbo.KHOA_HOC kh ON ISNULL(p.MaKhoaHoc, lg.MaKhoaHoc) = kh.MaKhoaHoc
        WHERE p.MaPhieuDK = @maPhieuDK
      `);

    if (!pdkRes.recordset.length) {
      return res.status(404).json({ error: 'Không tìm thấy phiếu đăng ký học viên.' });
    }
    const pdk = pdkRes.recordset[0];
    const maGVGocCheck = String(pdk.MaGVGoc || '').trim();
    if (maGVGocCheck && maGVGocCheck !== maGV) {
      return res.status(403).json({ error: 'Học viên này không thuộc lớp do bạn phụ trách.' });
    }
    const maGVMucTieu = maGV;
    const maKhoaMucTieu = String(pdk.MaKhoaHoc || pdk.MaKhoaHocLop || '').trim();

    const now = new Date();
    const fallbackIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const targetIso = /^\d{4}-\d{2}-\d{2}$/.test(String(ngayHocBu || '')) ? String(ngayHocBu) : fallbackIso;
    const [yy, mm, dd] = targetIso.split('-').map(Number);
    const targetDate = new Date(yy, mm - 1, dd);
    const dow = targetDate.getDay();
    const thuLabels = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

    const hocVienInfo = {
      maPhieuDK: pdk.MaPhieuDK,
      maHV: pdk.MaHV,
      hoTen: pdk.TenHV,
      maLopGoc: pdk.MaLop,
      maKhoaHoc: maKhoaMucTieu,
      tenKhoaHoc: pdk.TenKhoaHoc || maKhoaMucTieu,
      maGVGoc: maGVMucTieu,
      tenHLVGoc: pdk.TenHLVGoc || maGVMucTieu
    };

    if (dow === 0) {
      return res.json({ hocVien: hocVienInfo, ngayHocBu: targetIso, thu: thuLabels[0], laChuNhat: true, slots: [] });
    }

    const lopReq = pool.request()
      .input('maGV', sql.VarChar(30), maGVMucTieu)
      .input('maKhoa', sql.VarChar(30), maKhoaMucTieu);
    const lopQuery = maKhoaMucTieu
      ? `SELECT l.*, gv.HoTen AS TenHLV
         FROM dbo.LOP_HOC l
         LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
         WHERE LTRIM(RTRIM(l.MaGV)) = LTRIM(RTRIM(@maGV))
           AND LTRIM(RTRIM(l.MaKhoaHoc)) = LTRIM(RTRIM(@maKhoa))`
      : `SELECT l.*, gv.HoTen AS TenHLV
         FROM dbo.LOP_HOC l
         LEFT JOIN dbo.GIAO_VIEN gv ON l.MaGV = gv.MaGV
         WHERE LTRIM(RTRIM(l.MaGV)) = LTRIM(RTRIM(@maGV))`;

    const [lopRes, caRes, khRes] = await Promise.all([
      lopReq.query(lopQuery),
      pool.request().query('SELECT * FROM dbo.CA_HOC ORDER BY GioBatDau, MaCa'),
      pool.request().query('SELECT * FROM dbo.KHOA_HOC')
    ]);

    let lopCaRows = [];
    try {
      const lcRes = await pool.request().query('SELECT * FROM dbo.LOP_CA_HOC');
      lopCaRows = lcRes.recordset || [];
    } catch (_) {}

    const fmtTime = (t) => {
      if (!t) return '';
      if (t instanceof Date) return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
      return String(t).slice(0, 5);
    };
    const fmtDate = (d) => {
      if (!d) return '';
      if (d instanceof Date) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return String(d).slice(0, 10);
    };

    const caMap = {};
    const dsCaHoc = (caRes.recordset || []).map(c => {
      const bd = fmtTime(c.GioBatDau);
      const kt = fmtTime(c.GioKetThuc);
      const item = { maCa: c.MaCa, tenCa: c.TenCa || c.MaCa, khungGio: (bd && kt) ? `${bd}–${kt}` : '' };
      caMap[c.MaCa] = item;
      return item;
    });

    const khMap = {};
    (khRes.recordset || []).forEach(k => { khMap[k.MaKhoaHoc] = k; });

    const buCountMap = {};
    try {
      const hbRes = await pool.request().query('SELECT * FROM dbo.PHIEU_HOC_BU');
      (hbRes.recordset || []).forEach(r => {
        const rawSt = meta.trangThaiCol ? r[meta.trangThaiCol] : (r.TrangThaiBu || r.TrangThai);
        const st = normalizeHocBuStatus(rawSt);
        if (st !== 'CHO' && st !== 'DA_XEP') return;
        const ngayKey = fmtDate(meta.ngayBuCol ? r[meta.ngayBuCol] : r.NgayHocBu);
        if (ngayKey !== targetIso) return;
        const lopKey = meta.lopBuCol ? r[meta.lopBuCol] : r.MaLopBu;
        const caKey = meta.caBuCol ? r[meta.caBuCol] : (r.CaHocBu || r.MaCaBu);
        if (lopKey && caKey) {
          const key = `${String(lopKey).trim()}|${String(caKey).trim()}`;
          buCountMap[key] = (buCountMap[key] || 0) + 1;
        }
      });
    } catch (_) {}

    const matchNhomNgay = (nhomRaw, dayOfWeek) => {
      if (dayOfWeek === 0) return false;
      const s = String(nhomRaw || '').toLowerCase();
      if (!s || s.includes('linh') || s.includes('hang')) return true;
      const has246 = s.includes('2') && s.includes('4') && s.includes('6');
      const has357 = s.includes('3') && s.includes('5') && s.includes('7');
      if (has246 && !has357) return [1, 3, 5].includes(dayOfWeek);
      if (has357 && !has246) return [2, 4, 6].includes(dayOfWeek);
      return true;
    };

    const slots = [];
    for (const lop of (lopRes.recordset || [])) {
      const ttLop = String(lop.TrangThai || lop.TrangThaiLop || '').toLowerCase();
      if (ttLop.includes('dong') || ttLop.includes('huy') || ttLop.includes('ket')) continue;

      const nhomNgay = lop.NhomNgayHoc || lop.NhomNgay || lop.LichHoc || lop.LichDay || '';
      if (!matchNhomNgay(nhomNgay, dow)) continue;

      let caIds = lopCaRows
        .filter(lc => String(lc.MaLop).trim() === String(lop.MaLop).trim())
        .map(lc => lc.MaCa);
      if (!caIds.length && lop.MaCa) caIds = [lop.MaCa];
      if (!caIds.length) caIds = dsCaHoc.slice(0, 2).map(c => c.maCa);

      const kh = khMap[lop.MaKhoaHoc] || {};
      const siSoCoDinh = Number(lop.SiSoHienTai || 0);
      const maGVLop = String(lop.MaGV || '').trim();
      const laLopGoc = String(lop.MaLop).trim() === String(pdk.MaLop || '').trim();

      for (const maCa of [...new Set(caIds)]) {
        const caInfo = caMap[maCa] || { maCa, tenCa: maCa, khungGio: '' };
        const dangGhepBu = buCountMap[`${String(lop.MaLop).trim()}|${String(maCa).trim()}`] || 0;
        slots.push({
          ngay: targetIso,
          thu: thuLabels[dow],
          maLop: lop.MaLop,
          maKhoaHoc: lop.MaKhoaHoc || maKhoaMucTieu,
          tenKhoaHoc: kh.TenKhoaHoc || pdk.TenKhoaHoc || lop.MaKhoaHoc || '',
          maGV: maGVLop,
          tenHLV: lop.TenHLV || maGVLop || '—',
          cungHLV: true,
          laLopGoc,
          maCa,
          tenCa: caInfo.tenCa,
          khungGio: caInfo.khungGio,
          siSoCoDinh,
          dangGhepBu,
          tongDuKien: siSoCoDinh + dangGhepBu
        });
      }
    }

    slots.sort((a, b) => {
      if (a.laLopGoc !== b.laLopGoc) return Number(a.laLopGoc) - Number(b.laLopGoc);
      return String(a.maCa).localeCompare(String(b.maCa));
    });

    res.json({ hocVien: hocVienInfo, ngayHocBu: targetIso, thu: thuLabels[dow], laChuNhat: false, slots });
  } catch (err) {
    console.error('Loi GET /api/giaovien/:maGV/hocbu/radar:', err);
    res.status(500).json({ error: 'Không tải được danh sách ca học bù.' });
  }
});

app.get('/api/giaovien/:maGV/hocbu/de-xuat', async (req, res) => {
  try {
    const maGV = assertCoachIdentity(req, res, req.params.maGV);
    if (!maGV) return;
    const pool = await poolPromise;
    const meta = await getHocBuMeta(pool);
    const lopBuJoin = meta.lopBuCol ? `LEFT JOIN dbo.LOP_HOC lb ON hb.[${meta.lopBuCol}] = lb.MaLop` : 'LEFT JOIN dbo.LOP_HOC lb ON 1=0';
    const caBuJoin = meta.caBuCol ? `LEFT JOIN dbo.CA_HOC ca ON hb.[${meta.caBuCol}] = ca.MaCa` : 'LEFT JOIN dbo.CA_HOC ca ON 1=0';

    const rs = await pool.request()
      .input('maGV', sql.VarChar(30), maGV)
      .query(`
        SELECT hb.*, p.MaHV, p.MaLop AS MaLopGoc, hv.HoTen AS TenHV,
               lg.MaGV AS MaGVGoc, lb.MaGV AS MaGVBu, gvb.HoTen AS TenHLVBu,
               ca.TenCa
        FROM dbo.PHIEU_HOC_BU hb
        JOIN dbo.PHIEU_DANG_KY p ON hb.[${meta.pdkCol}] = p.MaPhieuDK
        LEFT JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
        LEFT JOIN dbo.LOP_HOC lg ON p.MaLop = lg.MaLop
        ${lopBuJoin}
        LEFT JOIN dbo.GIAO_VIEN gvb ON lb.MaGV = gvb.MaGV
        ${caBuJoin}
        WHERE LTRIM(RTRIM(lg.MaGV)) = LTRIM(RTRIM(@maGV))
        ORDER BY hb.[${meta.pkCol}] DESC
      `);

    const fmtDate = (d) => {
      if (!d) return '';
      if (d instanceof Date) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return String(d).slice(0, 10);
    };

    const list = (rs.recordset || []).slice(0, 20).map(r => {
      const rawSt = meta.trangThaiCol ? r[meta.trangThaiCol] : (r.TrangThaiBu || r.TrangThai);
      return {
        maPhieuHB: r[meta.pkCol],
        maPhieuDK: r[meta.pdkCol],
        maHV: r.MaHV,
        tenHV: r.TenHV || r.MaHV,
        maLopGoc: r.MaLopGoc || '',
        maLopBu: meta.lopBuCol ? (r[meta.lopBuCol] || '') : (r.MaLopBu || ''),
        tenHLVBu: r.TenHLVBu || '',
        cungHLV: true,
        ngayHocBu: meta.ngayBuCol ? fmtDate(r[meta.ngayBuCol]) : fmtDate(r.NgayHocBu),
        maCaBu: meta.caBuCol ? (r[meta.caBuCol] || '') : (r.CaHocBu || ''),
        tenCa: r.TenCa || (meta.caBuCol ? r[meta.caBuCol] : ''),
        ghiChu: meta.ghiChuCol ? (r[meta.ghiChuCol] || '') : (r.GhiChu || ''),
        trangThaiCode: normalizeHocBuStatus(rawSt)
      };
    });

    res.json(list);
  } catch (err) {
    console.error('Loi GET /api/giaovien/:maGV/hocbu/de-xuat:', err);
    res.status(500).json({ error: 'Không tải được danh sách đề xuất học bù.' });
  }
});

app.get('/api/hocbu/hop-thu', async (req, res) => {
  try {
    const pool = await poolPromise;
    const meta = await getHocBuMeta(pool);
    const lopBuJoin = meta.lopBuCol ? `LEFT JOIN dbo.LOP_HOC lb ON hb.[${meta.lopBuCol}] = lb.MaLop` : 'LEFT JOIN dbo.LOP_HOC lb ON 1=0';
    const caBuJoin = meta.caBuCol ? `LEFT JOIN dbo.CA_HOC ca ON hb.[${meta.caBuCol}] = ca.MaCa` : 'LEFT JOIN dbo.CA_HOC ca ON 1=0';

    const rs = await pool.request().query(`
      SELECT hb.*, p.MaHV, p.MaLop AS MaLopGoc, hv.HoTen AS TenHV, kh.TenKhoaHoc,
             lg.MaGV AS MaGVGoc, gvg.HoTen AS TenHLVGoc,
             lb.MaGV AS MaGVBu, gvb.HoTen AS TenHLVBu,
             ca.TenCa AS TenCaBu, ca.GioBatDau, ca.GioKetThuc
      FROM dbo.PHIEU_HOC_BU hb
      JOIN dbo.PHIEU_DANG_KY p ON hb.[${meta.pdkCol}] = p.MaPhieuDK
      LEFT JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
      LEFT JOIN dbo.LOP_HOC lg ON p.MaLop = lg.MaLop
      LEFT JOIN dbo.KHOA_HOC kh ON ISNULL(p.MaKhoaHoc, lg.MaKhoaHoc) = kh.MaKhoaHoc
      LEFT JOIN dbo.GIAO_VIEN gvg ON lg.MaGV = gvg.MaGV
      ${lopBuJoin}
      LEFT JOIN dbo.GIAO_VIEN gvb ON lb.MaGV = gvb.MaGV
      ${caBuJoin}
      ORDER BY hb.[${meta.pkCol}] DESC
    `);

    const fmtDate = (d) => {
      if (!d) return '';
      if (d instanceof Date) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return String(d).slice(0, 10);
    };
    const fmtTime = (t) => {
      if (!t) return '';
      if (t instanceof Date) return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
      return String(t).slice(0, 5);
    };

    const pending = [];
    for (const r of (rs.recordset || [])) {
      const rawSt = meta.trangThaiCol ? r[meta.trangThaiCol] : (r.TrangThaiBu || r.TrangThai);
      if (normalizeHocBuStatus(rawSt) !== 'CHO') continue;
      const bd = fmtTime(r.GioBatDau);
      const kt = fmtTime(r.GioKetThuc);
      pending.push({
        MaPhieuHB: r[meta.pkCol],
        MaPhieuDK: r[meta.pdkCol],
        MaHV: r.MaHV,
        TenHV: r.TenHV || r.MaHV,
        TenKhoaHoc: r.TenKhoaHoc || '',
        MaLopGoc: r.MaLopGoc || '',
        MaLopBu: meta.lopBuCol ? (r[meta.lopBuCol] || '') : (r.MaLopBu || ''),
        TenHLVGoc: r.TenHLVGoc || r.MaGVGoc || '—',
        TenHLVBu: r.TenHLVBu || r.MaGVBu || r.TenHLVGoc || '—',
        CungHLV: true,
        NgayHocBu: meta.ngayBuCol ? fmtDate(r[meta.ngayBuCol]) : fmtDate(r.NgayHocBu),
        MaCaBu: meta.caBuCol ? (r[meta.caBuCol] || '') : (r.CaHocBu || ''),
        TenCaBu: r.TenCaBu || (meta.caBuCol ? r[meta.caBuCol] : ''),
        KhungGio: (bd && kt) ? `${bd}–${kt}` : '',
        LyDo: meta.lyDoCol ? (r[meta.lyDoCol] || '') : '',
        GhiChu: meta.ghiChuCol ? (r[meta.ghiChuCol] || '') : (r.GhiChu || '')
      });
    }

    res.json({ tongCho: pending.length, danhSach: pending });
  } catch (err) {
    console.error('Loi GET /api/hocbu/hop-thu:', err);
    res.status(500).json({ error: 'Không tải được hộp thư đề xuất học bù.' });
  }
});

app.put('/api/hocbu/:maPhieuHB/duyet-nhanh', async (req, res) => {
  try {
    const pool = await poolPromise;
    const meta = await getHocBuMeta(pool);
    const { maPhieuHB } = req.params;

    const rs = await pool.request()
      .input('id', sql.VarChar(30), maPhieuHB)
      .query(`SELECT TOP 1 * FROM dbo.PHIEU_HOC_BU WHERE [${meta.pkCol}] = @id`);

    if (!rs.recordset.length) {
      return res.status(404).json({ error: 'Không tìm thấy phiếu học bù.' });
    }
    const rec = rs.recordset[0];
    const maPhieuDK = rec[meta.pdkCol];
    const maLopBu = meta.lopBuCol ? rec[meta.lopBuCol] : rec.MaLopBu;

    if (!maLopBu) {
      return res.status(400).json({ error: 'Phiếu này chưa có lớp ghép bù.' });
    }

    const chkRes = await pool.request()
      .input('maPhieuDK', sql.VarChar(30), maPhieuDK)
      .input('maLopBu', sql.VarChar(30), maLopBu)
      .query(`
        SELECT ISNULL(p.MaKhoaHoc, lg.MaKhoaHoc) AS KhoaGoc,
               lg.MaGV AS GVGoc,
               lb.MaKhoaHoc AS KhoaBu,
               lb.MaGV AS GVBu
        FROM dbo.PHIEU_DANG_KY p
        LEFT JOIN dbo.LOP_HOC lg ON p.MaLop = lg.MaLop
        LEFT JOIN dbo.LOP_HOC lb ON lb.MaLop = @maLopBu
        WHERE p.MaPhieuDK = @maPhieuDK
      `);

    if (chkRes.recordset.length) {
      const c = chkRes.recordset[0];
      if (c.GVGoc && c.GVBu && String(c.GVGoc).trim() !== String(c.GVBu).trim()) {
        return res.status(400).json({ error: `Lớp ${maLopBu} không cùng HLV phụ trách với lớp gốc.` });
      }
      if (c.KhoaGoc && c.KhoaBu && String(c.KhoaGoc).trim() !== String(c.KhoaBu).trim()) {
        return res.status(400).json({ error: `Lớp ${maLopBu} khác Khóa học với học viên (${c.KhoaGoc}).` });
      }
    }

    await pool.request()
      .input('id', sql.VarChar(30), maPhieuHB)
      .input('st', sql.NVarChar(50), meta.statusMap.DA_XEP)
      .query(`UPDATE dbo.PHIEU_HOC_BU SET [${meta.trangThaiCol}] = @st WHERE [${meta.pkCol}] = @id`);

    res.json({ success: true, message: `Đã duyệt xếp lịch học bù phiếu ${maPhieuHB} (Lớp ${maLopBu})!` });
  } catch (err) {
    console.error('Loi PUT /api/hocbu/:maPhieuHB/duyet-nhanh:', err);
    res.status(500).json({ error: 'Không thể duyệt nhanh phiếu học bù.' });
  }
});

app.put('/api/hocbu/:maPhieuHB/tu-choi', async (req, res) => {
  try {
    const pool = await poolPromise;
    const meta = await getHocBuMeta(pool);
    const { maPhieuHB } = req.params;
    const lyDoTuChoi = String(req.body?.lyDo || '').trim();

    const sets = [`[${meta.trangThaiCol}] = @st`];
    const request = pool.request()
      .input('id', sql.VarChar(30), maPhieuHB)
      .input('st', sql.NVarChar(50), meta.statusMap.HUY);

    if (meta.ghiChuCol && lyDoTuChoi) {
      sets.push(`[${meta.ghiChuCol}] = LTRIM(RTRIM(ISNULL([${meta.ghiChuCol}], N'') + N' | QL từ chối: ' + @lyDo))`);
      request.input('lyDo', sql.NVarChar(300), lyDoTuChoi);
    }

    await request.query(`UPDATE dbo.PHIEU_HOC_BU SET ${sets.join(', ')} WHERE [${meta.pkCol}] = @id`);
    res.json({ success: true, message: `Đã từ chối đề xuất học bù ${maPhieuHB}.` });
  } catch (err) {
    console.error('Loi PUT /api/hocbu/:maPhieuHB/tu-choi:', err);
    res.status(500).json({ error: 'Không thể từ chối phiếu học bù.' });
  }
});

// ==================== MÃ QR NHẬN QUÀ ƯU ĐÃI (GIFT|PQ...) ====================
// Lay danh sach lich hoc bu cua hoc vien (cho Cong Hoc vien - ràng buộc chặt theo req.user.maTK)
app.get('/api/hocvien/lich-hoc-bu', async (req, res) => {
  try {
    const pool = await poolPromise;
    const sessionMaTK = req.user.maTK;
    const sessionUsername = req.user.username;
    const maHV = String(req.query.maHV || '').trim();
    const reqMaTK = String(req.query.maTK || '').trim();
    const reqUsername = String(req.query.username || '').trim();

    if ((reqMaTK && reqMaTK !== sessionMaTK) || (reqUsername && reqUsername !== sessionUsername)) {
      return res.status(403).json({ error: 'Bạn không có quyền xem lịch học bù của tài khoản khác.' });
    }

    const maTK = sessionMaTK;
    const hvThuocTK = await getStudentIdsForMaTK(pool, maTK);
    let dsMaHV = [];
    if (maHV && maHV.toUpperCase() !== 'ALL') {
      if (hvThuocTK.includes(maHV)) {
        dsMaHV = [maHV];
      } else {
        return res.status(403).json({ error: 'Học viên được chọn không thuộc tài khoản đang đăng nhập.' });
      }
    } else {
      dsMaHV = hvThuocTK;
    }

    if (!dsMaHV.length) {
      return res.json({ maHV: maHV || '', maTK: maTK || '', danhSach: [] });
    }

    const meta = await getHocBuMeta(pool);
    const lopBuJoin = meta.lopBuCol
      ? `LEFT JOIN dbo.LOP_HOC lb ON hb.[${meta.lopBuCol}] = lb.MaLop`
      : 'LEFT JOIN dbo.LOP_HOC lb ON 1=0';
    const caBuJoin = meta.caBuCol
      ? `LEFT JOIN dbo.CA_HOC ca ON hb.[${meta.caBuCol}] = ca.MaCa`
      : 'LEFT JOIN dbo.CA_HOC ca ON 1=0';

    const reqHB = pool.request();
    const hvParams = dsMaHV.map((id, idx) => {
      const pName = `hv${idx}`;
      reqHB.input(pName, sql.VarChar(20), id);
      return `@${pName}`;
    });

    const rs = await reqHB.query(`
      SELECT hb.*,
             p.MaHV AS HV_MaHV,
             hv.HoTen AS TenHocVien,
             p.MaLop AS MaLopGoc,
             kh.TenKhoaHoc,
             gvg.HoTen AS TenHLVGoc,
             gvb.HoTen AS TenHLVBu,
             ca.TenCa AS TenCaBu,
             CONVERT(VARCHAR(5), ca.GioBatDau, 108) AS GioBatDauStr,
             CONVERT(VARCHAR(5), ca.GioKetThuc, 108) AS GioKetThucStr
      FROM dbo.PHIEU_HOC_BU hb
      JOIN dbo.PHIEU_DANG_KY p ON hb.[${meta.pdkCol}] = p.MaPhieuDK
      LEFT JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
      LEFT JOIN dbo.LOP_HOC lg ON p.MaLop = lg.MaLop
      LEFT JOIN dbo.KHOA_HOC kh ON ISNULL(p.MaKhoaHoc, lg.MaKhoaHoc) = kh.MaKhoaHoc
      LEFT JOIN dbo.GIAO_VIEN gvg ON lg.MaGV = gvg.MaGV
      ${lopBuJoin}
      LEFT JOIN dbo.GIAO_VIEN gvb ON lb.MaGV = gvb.MaGV
      ${caBuJoin}
      WHERE p.MaHV IN (${hvParams.join(', ')})
      ORDER BY hb.[${meta.pkCol}] DESC
    `);

    const fmtDate = (d) => {
      if (!d) return '';
      if (d instanceof Date) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }
      return String(d).slice(0, 10);
    };

    const danhSach = (rs.recordset || []).map(r => {
      const rawSt = meta.trangThaiCol ? r[meta.trangThaiCol] : (r.TrangThaiBu || r.TrangThai || '');
      const bd = r.GioBatDauStr || '';
      const kt = r.GioKetThucStr || '';
      const pdkRaw = r[meta.pdkCol];
      const maPhieuDKClean = Array.isArray(pdkRaw) ? (pdkRaw[0] || '') : (pdkRaw || '');
      const lyDoRaw = meta.lyDoCol ? String(r[meta.lyDoCol] || '').trim() : '';
      const ghiChuRaw = meta.ghiChuCol ? String(r[meta.ghiChuCol] || '').trim() : String(r.GhiChu || '').trim();
      return {
        MaPhieuHB: r[meta.pkCol],
        MaPhieuDK: maPhieuDKClean,
        MaHV: r.HV_MaHV || '',
        TenHocVien: r.TenHocVien || '',
        TenKhoaHoc: r.TenKhoaHoc || 'Khóa bơi',
        MaLopGoc: r.MaLopGoc || '',
        MaLopBu: meta.lopBuCol ? (r[meta.lopBuCol] || '') : (r.MaLopBu || ''),
        TenHLVBu: r.TenHLVBu || r.TenHLVGoc || 'HLV trung tâm',
        NgayNghi: meta.ngayNghiCol ? fmtDate(r[meta.ngayNghiCol]) : '',
        NgayHocBu: meta.ngayBuCol ? fmtDate(r[meta.ngayBuCol]) : fmtDate(r.NgayHocBu),
        MaCaBu: meta.caBuCol ? (r[meta.caBuCol] || '') : (r.CaHocBu || ''),
        TenCaBu: r.TenCaBu || (meta.caBuCol ? r[meta.caBuCol] : ''),
        KhungGio: (bd && kt) ? `${bd}–${kt}` : '',
        LyDo: lyDoRaw || ghiChuRaw || '',
        GhiChu: ghiChuRaw || '',
        TrangThaiRaw: rawSt || '',
        TrangThaiCode: normalizeHocBuStatus(rawSt)
      };
    });

    const rank = { DA_XEP: 1, CHO: 2, HOAN_THANH: 3, HUY: 4 };
    danhSach.sort((a, b) => (rank[a.TrangThaiCode] || 9) - (rank[b.TrangThaiCode] || 9));

    res.json({
      maHV: dsMaHV.length === 1 ? dsMaHV[0] : (maHV || ''),
      maTK: maTK || '',
      dsMaHV,
      danhSach
    });
  } catch (err) {
    console.error('Loi GET /api/hocvien/lich-hoc-bu:', err);
    res.status(500).json({ error: 'Không tải được lịch học bù của học viên.' });
  }
});

app.get('/api/hocvien/qua-tang', async (req, res) => {
  try {
    const pool = await poolPromise;
    const sessionMaTK = req.user.maTK;
    const rawDs = String(req.query.dsPhieu || '').trim();
    const maHV = String(req.query.maHV || '').trim();

    const hvThuocTK = await getStudentIdsForMaTK(pool, sessionMaTK);
    if (maHV && !hvThuocTK.includes(maHV)) {
      return res.status(403).json({ error: 'Bạn không có quyền xem quà tặng của học viên thuộc tài khoản khác.' });
    }

    const request = pool.request().input('sessionMaTK', sql.VarChar(20), sessionMaTK);
    let whereSql = `hv.MaTK = @sessionMaTK`;

    if (rawDs) {
      const ds = rawDs.split(',').map(s => s.trim()).filter(s => /^[A-Za-z0-9_-]{1,30}$/.test(s));
      if (!ds.length) return res.json([]);
      const ownReq = pool.request().input('sessionMaTK', sql.VarChar(20), sessionMaTK);
      const ownParams = ds.map((v, idx) => {
        ownReq.input(`op${idx}`, sql.VarChar(30), v);
        return `@op${idx}`;
      });
      const ownChk = await ownReq.query(`
        SELECT p.MaPhieuDK, hv.MaTK
        FROM dbo.PHIEU_DANG_KY p
        JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
        WHERE p.MaPhieuDK IN (${ownParams.join(', ')})
      `);
      if ((ownChk.recordset || []).some(r => String(r.MaTK || '').trim() !== sessionMaTK)) {
        return res.status(403).json({ error: 'Danh sách phiếu yêu cầu chứa phiếu không thuộc tài khoản của bạn.' });
      }
      const params = ds.map((v, idx) => {
        request.input(`p${idx}`, sql.VarChar(30), v);
        return `@p${idx}`;
      });
      whereSql += ` AND pq.MaPhieuDK IN (${params.join(', ')})`;
    } else if (maHV) {
      request.input('maHV', sql.VarChar(30), maHV);
      whereSql += ` AND p.MaHV = @maHV`;
    }

    const result = await request.query(`
      SELECT pq.MaPhatQua, pq.MaPhieuDK, pq.MaDungCu, pq.SoLuongPhat,
             pq.NgayPhat, pq.TrangThai, pq.GhiChu,
             dc.TenDungCu,
             p.MaHV, hv.HoTen, kh.TenKhoaHoc
      FROM dbo.PHAT_QUA_TANG pq
      JOIN dbo.DUNG_CU_KHO dc ON pq.MaDungCu = dc.MaDungCu
      JOIN dbo.PHIEU_DANG_KY p ON pq.MaPhieuDK = p.MaPhieuDK
      JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
      JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
      WHERE ${whereSql} AND pq.TrangThai <> N'Huy'
      ORDER BY pq.MaPhatQua DESC
    `);

    const quaNhom = (result.recordset || []).map(r => ({
      ...r,
      NguonQua: 'UuDaiNhom',
      HinhAnh: resolveDungCuImage(r.MaDungCu)
    }));

    // Gộp thêm danh sách quà tặng từ Sự kiện ưu đãi (giữ chặt IDOR theo req.user.maTK)
    let quaSuKien = [];
    if (await hasSuKienTables(pool)) {
      const skReq = pool.request().input('sessionMaTK', sql.VarChar(20), sessionMaTK);
      let skWhere = `hv.MaTK = @sessionMaTK AND qt.TrangThaiNhan <> N'DaHuy'`;
      if (rawDs) {
        const ds = rawDs.split(',').map(s => s.trim()).filter(s => /^[A-Za-z0-9_-]{1,30}$/.test(s));
        const params = ds.map((v, idx) => {
          skReq.input(`sp${idx}`, sql.VarChar(30), v);
          return `@sp${idx}`;
        });
        skWhere += ` AND qt.MaPhieuDK IN (${params.join(', ')})`;
      } else if (maHV) {
        skReq.input('maHV', sql.VarChar(30), maHV);
        skWhere += ` AND qt.MaHV = @maHV`;
      }

      const skRs = await skReq.query(`
        SELECT qt.MaQuaSuKien, qt.MaSuKien, sk.TenSuKien, sk.BadgeText,
               qt.MaPhieuDK, qt.MaHV, hv.HoTen, kh.TenKhoaHoc,
               qt.MaDungCu, dc.TenDungCu, qt.SoLuong, qt.MaNhanQua,
               qt.TrangThaiNhan, qt.NgayCap, qt.NgayPhat, qt.GhiChu
        FROM dbo.SU_KIEN_QUA_TANG qt
        JOIN dbo.SU_KIEN_UU_DAI sk ON qt.MaSuKien = sk.MaSuKien
        JOIN dbo.DUNG_CU_KHO dc    ON qt.MaDungCu = dc.MaDungCu
        JOIN dbo.PHIEU_DANG_KY p   ON qt.MaPhieuDK = p.MaPhieuDK
        JOIN dbo.HOC_VIEN hv       ON qt.MaHV = hv.MaHV
        JOIN dbo.KHOA_HOC kh       ON p.MaKhoaHoc = kh.MaKhoaHoc
        WHERE ${skWhere}
        ORDER BY qt.MaQuaSuKien DESC
      `);

      quaSuKien = (skRs.recordset || []).map(r => ({
        NguonQua: 'SuKien',
        MaPhatQua: `SK-${r.MaQuaSuKien}`,
        MaQuaSuKien: r.MaQuaSuKien,
        MaSuKien: r.MaSuKien,
        TenSuKien: r.TenSuKien,
        BadgeText: r.BadgeText || '',
        MaNhanQua: r.MaNhanQua,
        MaPhieuDK: r.MaPhieuDK,
        MaHV: r.MaHV,
        HoTen: r.HoTen,
        TenKhoaHoc: r.TenKhoaHoc,
        MaDungCu: r.MaDungCu,
        TenDungCu: r.TenDungCu,
        HinhAnh: resolveDungCuImage(r.MaDungCu),
        SoLuong: Number(r.SoLuong || 1),
        SoLuongPhat: Number(r.SoLuong || 1),
        TrangThaiNhan: r.TrangThaiNhan,
        TrangThai: r.TrangThaiNhan === 'DaNhan' ? 'DaPhat' : r.TrangThaiNhan,
        NgayCap: r.NgayCap,
        NgayPhat: r.NgayPhat,
        GhiChu: r.GhiChu || ''
      }));
    }

    res.json([...quaSuKien, ...quaNhom]);
  } catch (err) {
    console.error('Lỗi GET /api/hocvien/qua-tang:', err);
    res.status(500).json({ error: 'Không thể tải danh sách quà ưu đãi.' });
  }
});

app.get('/api/qr/qua-tang', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rawCode = String(req.query.code || '').trim();
    if (!rawCode) {
      return res.status(400).json({ error: 'Thiếu mã QR nhận quà.' });
    }

    // Hỗ trợ: GIFT|PQ1002|PDK19 , GIFT|PQ1002 , PQ1002 , #PQ1002 , GIFT|PDK19
    let token = rawCode;
    if (rawCode.includes('|')) {
      const parts = rawCode.split('|').map(s => s.trim()).filter(Boolean);
      token = parts[0].toUpperCase() === 'GIFT' ? (parts[1] || '') : parts[0];
    }
    token = token.replace(/^#/, '').trim().toUpperCase();

    const pqMatch = token.match(/^PQ(\d+)$/) || token.match(/^(\d+)$/);
    let rs;

    if (pqMatch) {
      const maPhatQua = Number(pqMatch[1]);
      rs = await pool.request()
        .input('maPhatQua', sql.Int, maPhatQua)
        .query(`
          SELECT TOP 1
                 pq.MaPhatQua, pq.MaPhieuDK, pq.MaDungCu, pq.SoLuongPhat,
                 pq.NgayPhat, pq.TrangThai, pq.GhiChu,
                 dc.TenDungCu, dc.SoLuongTon,
                 p.MaHV, hv.HoTen, kh.TenKhoaHoc
          FROM dbo.PHAT_QUA_TANG pq
          JOIN dbo.DUNG_CU_KHO dc ON pq.MaDungCu = dc.MaDungCu
          JOIN dbo.PHIEU_DANG_KY p ON pq.MaPhieuDK = p.MaPhieuDK
          JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
          JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
          WHERE pq.MaPhatQua = @maPhatQua
        `);
    } else {
      rs = await pool.request()
        .input('maPhieuDK', sql.VarChar(30), token)
        .query(`
          SELECT TOP 1
                 pq.MaPhatQua, pq.MaPhieuDK, pq.MaDungCu, pq.SoLuongPhat,
                 pq.NgayPhat, pq.TrangThai, pq.GhiChu,
                 dc.TenDungCu, dc.SoLuongTon,
                 p.MaHV, hv.HoTen, kh.TenKhoaHoc
          FROM dbo.PHAT_QUA_TANG pq
          JOIN dbo.DUNG_CU_KHO dc ON pq.MaDungCu = dc.MaDungCu
          JOIN dbo.PHIEU_DANG_KY p ON pq.MaPhieuDK = p.MaPhieuDK
          JOIN dbo.HOC_VIEN hv ON p.MaHV = hv.MaHV
          JOIN dbo.KHOA_HOC kh ON p.MaKhoaHoc = kh.MaKhoaHoc
          WHERE pq.MaPhieuDK = @maPhieuDK
          ORDER BY CASE WHEN pq.TrangThai = N'ChoNhan' THEN 0 ELSE 1 END, pq.MaPhatQua DESC
        `);
    }

    if (!rs.recordset.length) {
      return res.status(404).json({ error: `Không tìm thấy phiếu quà tặng khớp mã "${token}".` });
    }

    const r = rs.recordset[0];
    res.json({
      maPhatQua: r.MaPhatQua,
      maPhieuDK: r.MaPhieuDK,
      maHV: r.MaHV,
      hoTen: r.HoTen,
      tenKhoaHoc: r.TenKhoaHoc,
      maDungCu: r.MaDungCu,
      tenDungCu: r.TenDungCu,
      soLuongPhat: r.SoLuongPhat,
      soLuongTon: r.SoLuongTon,
      trangThai: r.TrangThai,
      ngayPhat: r.NgayPhat,
      ghiChu: r.GhiChu || ''
    });
  } catch (err) {
    console.error('Lỗi GET /api/qr/qua-tang:', err);
    res.status(500).json({ error: 'Không thể tra cứu mã QR quà tặng.' });
  }
});
const PORT = Number(process.env.PORT) || 3000;
require('./routes-veboi')(app, poolPromise, sql);
require('./routes-proshop')(app, poolPromise, sql);
app.listen(PORT, () => {
    console.log(`Server đang chạy tại: http://localhost:${PORT}`);
});
(function () {
  function initIconNav() {
    if (!document.getElementById('kn-icon-nav-style')) {
      const style = document.createElement('style');
      style.id = 'kn-icon-nav-style';
      style.textContent = `
        /* ===== CĂN TRÀN TOÀN CHIỀU NGANG & THẲNG LỀ CẢ 2 DÒNG ===== */
        .kn-full-bar-outer {
          width: 100% !important;
          max-width: 100% !important;
          overflow: visible !important;
        }
        .kn-full-bar-inner {
          width: 100% !important;
          max-width: 100% !important;
          margin-left: 0 !important;
          margin-right: 0 !important;
          padding-left: clamp(18px, 2.5vw, 36px) !important;
          padding-right: clamp(18px, 2.5vw, 36px) !important;
          box-sizing: border-box !important;
          overflow: visible !important;
        }
        .kn-topbar-flex {
          display: flex !important;
          align-items: center !important;
          justify-content: space-between !important;
          gap: 16px !important;
        }
        .kn-nav-overflow-fix {
          overflow: visible !important;
        }

        /* Bố cục 3 cột cân đối tuyệt đối trên màn hình máy tính */
        @media (min-width: 992px) {
          .kn-nav-grid-3 {
            display: grid !important;
            grid-template-columns: 1fr auto 1fr !important;
            align-items: center !important;
            column-gap: 20px !important;
          }
          .kn-nav-grid-3 > .kn-col-left {
            justify-self: start !important;
            margin: 0 !important;
          }
          .kn-nav-grid-3 > .kn-col-center {
            justify-self: center !important;
            margin: 0 !important;
          }
          .kn-nav-grid-3 > .kn-col-right {
            justify-self: end !important;
            margin: 0 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: flex-end !important;
            gap: 10px !important;
          }
          .kn-nav-flex-spread {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
          }
          .kn-nav-flex-spread > .kn-col-right {
            margin-left: auto !important;
            display: flex !important;
            align-items: center !important;
            gap: 10px !important;
          }
        }

        /* Cụm 5 icon thoáng đều ở chính giữa */
        .kn-nav-icon-group {
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          gap: clamp(14px, 2.3vw, 34px) !important;
          overflow: visible !important;
        }
        .kn-nav-icon-btn {
          position: relative !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          width: 44px !important;
          height: 42px !important;
          min-width: 42px !important;
          padding: 0 !important;
          border-radius: 12px !important;
          color: #848b96 !important;
          border-bottom: none !important;
          text-decoration: none !important;
          background: transparent !important;
          cursor: pointer !important;
          overflow: visible !important;
          transition: background 0.18s ease, color 0.18s ease, transform 0.15s ease !important;
        }
        .kn-nav-icon-btn::after,
        .kn-nav-icon-btn::before {
          display: none !important;
        }
        .kn-nav-icon-btn:hover {
          background: rgba(11, 92, 158, 0.07) !important;
          color: #0b5c9e !important;
          transform: translateY(-1px);
        }
        .kn-nav-icon-btn.kn-is-active {
          color: #0b5c9e !important;
          background: transparent !important;
        }
        .kn-nav-icon-btn.kn-is-active:hover {
          background: rgba(11, 92, 158, 0.07) !important;
        }
        .kn-nav-icon-btn .kn-svg-outline { display: block; }
        .kn-nav-icon-btn .kn-svg-filled  { display: none; }
        .kn-nav-icon-btn.kn-is-active .kn-svg-outline { display: none; }
        .kn-nav-icon-btn.kn-is-active .kn-svg-filled  { display: block; }

        /* Ẩn 2 nút gốc Đăng nhập & Đăng ký (giữ lại trong DOM để bấm gọi đúng sự kiện gốc) */
        .kn-nav-hidden-auth {
          display: none !important;
        }

        /* ===== NÚT TRÒN TÀI KHOẢN DUY NHẤT GÓC PHẢI ([ 👤 ▾ ]) ===== */
        .kn-acc-wrap {
          position: relative !important;
          display: inline-flex !important;
          align-items: center !important;
          font-family: inherit;
          z-index: 9999;
        }
        .kn-acc-trigger {
          display: inline-flex !important;
          align-items: center !important;
          gap: 6px !important;
          padding: 3px 8px 3px 3px !important;
          border-radius: 999px !important;
          border: 1.5px solid transparent !important;
          background: transparent !important;
          cursor: pointer !important;
          transition: background 0.18s ease, border-color 0.18s ease !important;
        }
        .kn-acc-trigger:hover,
        .kn-acc-wrap.kn-open .kn-acc-trigger {
          background: #f0f9ff !important;
          border-color: #bae6fd !important;
        }
        .kn-acc-circle {
          width: 38px;
          height: 38px;
          border-radius: 50%;
          border: 2px solid #93c5fd;
          background: linear-gradient(145deg, #ffffff 0%, #e0f2fe 100%);
          color: #0b5c9e;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 3px 10px rgba(2, 132, 199, 0.14);
          transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease;
        }
        .kn-acc-trigger:hover .kn-acc-circle,
        .kn-acc-wrap.kn-open .kn-acc-circle {
          border-color: #0284c7;
          box-shadow: 0 4px 14px rgba(2, 132, 199, 0.24);
        }
        .kn-acc-chevron {
          color: #64748b;
          display: inline-flex;
          align-items: center;
          transition: transform 0.2s ease, color 0.18s ease;
        }
        .kn-acc-trigger:hover .kn-acc-chevron,
        .kn-acc-wrap.kn-open .kn-acc-chevron {
          color: #0b5c9e;
        }
        .kn-acc-wrap.kn-open .kn-acc-chevron,
        .kn-acc-wrap:hover .kn-acc-chevron {
          transform: rotate(180deg);
        }

        /* Thẻ menu thả xuống chứa Đăng nhập & Đăng ký */
        .kn-acc-menu {
          position: absolute;
          top: calc(100% + 10px);
          right: 0;
          width: 248px;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 16px;
          padding: 8px;
          box-shadow: 0 16px 38px rgba(15, 23, 42, 0.14), 0 4px 12px rgba(2, 132, 199, 0.08);
          opacity: 0;
          visibility: hidden;
          transform: translateY(-6px) scale(0.98);
          transform-origin: top right;
          transition: opacity 0.18s ease, transform 0.18s ease, visibility 0.18s ease;
          z-index: 100000;
        }
        /* Cầu nối vô hình giúp rê chuột từ nút xuống thẻ không bị tắt */
        .kn-acc-menu::before {
          content: "";
          position: absolute;
          top: -12px;
          left: 0;
          right: 0;
          height: 12px;
        }
        .kn-acc-wrap:hover .kn-acc-menu,
        .kn-acc-wrap.kn-open .kn-acc-menu {
          opacity: 1;
          visibility: visible;
          transform: translateY(0) scale(1);
        }
        .kn-acc-item {
          width: 100%;
          display: flex;
          align-items: center;
          gap: 11px;
          padding: 10px 11px;
          border: none;
          border-radius: 11px;
          background: transparent;
          text-align: left;
          cursor: pointer;
          text-decoration: none;
          transition: background 0.16s ease, transform 0.14s ease;
        }
        .kn-acc-item:hover {
          background: #f0f9ff;
        }
        .kn-acc-item-ico {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .kn-acc-item-ico.login {
          background: #e0f2fe;
          color: #0284c7;
        }
        .kn-acc-item-ico.register {
          background: #ffedd5;
          color: #ea580c;
        }
        .kn-acc-item-title {
          display: block;
          font-size: 13.5px;
          font-weight: 700;
          color: #0f172a;
          line-height: 1.25;
        }
        .kn-acc-item-sub {
          display: block;
          font-size: 11.5px;
          color: #64748b;
          margin-top: 2px;
          line-height: 1.2;
        }
        .kn-acc-divider {
          height: 1px;
          background: #f1f5f9;
          margin: 4px 6px;
        }

        /* Nút cổng vai trò & Đăng xuất khi đã đăng nhập */
        .kn-nav-icon-btn.kn-role-btn {
          width: 40px !important;
          height: 40px !important;
          min-width: 40px !important;
          border-radius: 50% !important;
          border: none !important;
          color: #ffffff !important;
        }
        .kn-nav-icon-btn.kn-role-student {
          background: linear-gradient(135deg, #fb923c, #f97316) !important;
          box-shadow: 0 4px 12px rgba(249, 115, 22, 0.3) !important;
        }
        .kn-nav-icon-btn.kn-role-student:hover { color: #ffffff !important; filter: brightness(1.06); }
        .kn-nav-icon-btn.kn-role-coach {
          background: linear-gradient(135deg, #0ea5e9, #0284c7) !important;
          box-shadow: 0 4px 12px rgba(2, 132, 199, 0.3) !important;
        }
        .kn-nav-icon-btn.kn-role-coach:hover { color: #ffffff !important; filter: brightness(1.06); }
        .kn-nav-icon-btn.kn-role-admin {
          background: linear-gradient(135deg, #1e3a8a, #0f172a) !important;
          box-shadow: 0 4px 12px rgba(15, 23, 42, 0.3) !important;
        }
        .kn-nav-icon-btn.kn-role-admin:hover { color: #ffffff !important; filter: brightness(1.12); }
        .kn-nav-icon-btn.kn-role-logout {
          width: 40px !important;
          height: 40px !important;
          min-width: 40px !important;
          border-radius: 50% !important;
          background: #fff1f2 !important;
          border: 1.5px solid #fecdd3 !important;
          color: #e11d48 !important;
        }
        .kn-nav-icon-btn.kn-role-logout:hover {
          background: #ffe4e6 !important;
          color: #be123c !important;
          border-color: #fda4af !important;
        }

        /* Chấm xanh nhỏ báo hiệu mục Kỹ thuật bơi có menu xổ xuống */
        .kn-nav-has-dd-dot {
          position: absolute;
          right: 6px;
          bottom: 6px;
          width: 4.5px;
          height: 4.5px;
          border-radius: 50%;
          background: #0284c7;
          pointer-events: none;
        }

        /* Thẻ chữ nền đen bo tròn khi rê chuột / bấm icon */
        .kn-nav-tooltip {
          position: absolute;
          top: calc(100% + 10px);
          left: 50%;
          transform: translateX(-50%) translateY(-5px);
          background: #27272a;
          color: #ffffff;
          font-size: 13px;
          font-weight: 600;
          line-height: 1;
          padding: 9px 14px;
          border-radius: 10px;
          white-space: nowrap;
          box-shadow: 0 6px 18px rgba(15, 23, 42, 0.22);
          opacity: 0;
          visibility: hidden;
          pointer-events: none;
          z-index: 99999;
          transition: opacity 0.16s ease, transform 0.16s ease, visibility 0.16s ease;
        }
        .kn-nav-tooltip::before {
          content: "";
          position: absolute;
          bottom: 100%;
          left: 50%;
          transform: translateX(-50%);
          border: 5px solid transparent;
          border-bottom-color: #27272a;
        }
        .kn-nav-icon-btn.kn-tip-right .kn-nav-tooltip {
          left: auto;
          right: 0;
          transform: translateY(-5px);
        }
        .kn-nav-icon-btn.kn-tip-right .kn-nav-tooltip::before {
          left: auto;
          right: 14px;
          transform: none;
        }
        .kn-nav-icon-btn:hover .kn-nav-tooltip,
        .kn-nav-icon-btn:focus-visible .kn-nav-tooltip,
        .kn-nav-icon-btn.kn-show-tip .kn-nav-tooltip {
          opacity: 1;
          visibility: visible;
          transform: translateX(-50%) translateY(0);
        }
        .kn-nav-icon-btn.kn-tip-right:hover .kn-nav-tooltip,
        .kn-nav-icon-btn.kn-tip-right:focus-visible .kn-nav-tooltip,
        .kn-nav-icon-btn.kn-tip-right.kn-show-tip .kn-nav-tooltip {
          transform: translateY(0);
        }
        .kn-nav-icon-btn.kn-hide-tip .kn-nav-tooltip {
          opacity: 0 !important;
          visibility: hidden !important;
        }
      `;
      document.head.appendChild(style);
    }

    // ===== BỘ ICON CHUYÊN BIỆT CHO KÌNH NGƯ HUẾ =====
    const ICONS = {
      home: {
        outline: `<svg class="kn-svg-outline" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 21.5v-3.5"/><path d="M6 18c2-1 4-1 6 0s4 1 6 0" stroke-width="1.6" opacity="0.85"/></svg>`,
        filled:  `<svg class="kn-svg-filled" viewBox="0 0 24 24" width="23" height="23" fill="currentColor"><path d="M12 2.5a2 2 0 0 0-1.3.5L3.6 10a2 2 0 0 0-.6 1.5v8a2.5 2.5 0 0 0 2.5 2.5h13a2.5 2.5 0 0 0 2.5-2.5v-8c0-.6-.2-1.1-.6-1.5l-7.1-7a2 2 0 0 0-1.3-.5z"/><path d="M6 17c1.5-.8 3-.8 4.5 0s3 .8 4.5 0" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/></svg>`
      },
      swimmer: {
        outline: `<svg class="kn-svg-outline" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="15.5" cy="5.5" r="1.8"/><path d="M3 14c2.5-1 4.5-1 7 0s4.5 1 7 0 4.5-1 7 0" stroke-width="1.8"/><path d="M3 18c2.5-1 4.5-1 7 0s4.5 1 7 0 4.5-1 7 0" stroke-width="1.5" opacity="0.6"/><path d="M8.5 10c1.5-2 3.5-3.5 6-3.5h1.5l2.5 2"/><path d="M11 11.5l-3-2-2.5 1"/></svg>`,
        filled:  `<svg class="kn-svg-filled" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="15.5" cy="5.5" r="2.2" fill="currentColor" stroke="none"/><path d="M8.5 10c1.5-2 3.5-3.5 6-3.5h1.5l2.5 2" stroke="currentColor" stroke-width="2.3"/><path d="M11 11.5l-3-2-2.5 1" stroke="currentColor" stroke-width="2.3"/><path d="M2 14.5c2.5-1 4.5-1 7 0s4.5 1 7 0 4.5-1 7 0" stroke="#0b5c9e" stroke-width="2.2"/><path d="M2 18.5c2.5-1 4.5-1 7 0s4.5 1 7 0 4.5-1 7 0" stroke="#38bdf8" stroke-width="1.8"/></svg>`
      },
      course: {
        outline: `<svg class="kn-svg-outline" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 8.5L12 4l9.5 4.5L12 13 2.5 8.5Z"/><path d="M6 11v4.5c0 1.5 2.7 2.8 6 2.8s6-1.3 6-2.8V11"/><path d="M20.5 9.5v4.5"/><circle cx="12" cy="15" r="2.2"/></svg>`,
        filled:  `<svg class="kn-svg-filled" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 8.5L12 4l9.5 4.5L12 13 2.5 8.5Z" fill="currentColor"/><path d="M6 11v4.5c0 1.5 2.7 2.8 6 2.8s6-1.3 6-2.8V11" stroke="currentColor" stroke-width="2.2"/><path d="M20.5 9.5v4.5" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="15" r="2.5" fill="#ffffff" stroke="currentColor" stroke-width="1.8"/></svg>`
      },
      schedule: {
        outline: `<svg class="kn-svg-outline" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 5V2"/><path d="M5 3.5l1.5 1.5M19 3.5l-1.5 1.5"/><path d="M11.5 10.5v3h3"/><circle cx="12" cy="13" r="2" fill="currentColor"/></svg>`,
        filled:  `<svg class="kn-svg-filled" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8.5" fill="rgba(11,92,158,0.14)" stroke="currentColor" stroke-width="2.2"/><path d="M12 4.5V2" stroke="currentColor" stroke-width="2.2"/><path d="M5 3.5l1.5 1.5M19 3.5l-1.5 1.5" stroke="currentColor" stroke-width="2.2"/><path d="M11.5 9.5v3.5h3.5" stroke="currentColor" stroke-width="2.2"/></svg>`
      },
      location: {
        outline: `<svg class="kn-svg-outline" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 6-9 11-9 11s-9-5-9-11a9 9 0 0 1 18 0Z"/><circle cx="12" cy="10" r="3"/></svg>`,
        filled:  `<svg class="kn-svg-filled" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 6-9 11-9 11s-9-5-9-11a9 9 0 0 1 18 0Z" fill="currentColor"/><circle cx="12" cy="10" r="3" fill="#ffffff" stroke="none"/></svg>`
      },
      studentPortal: {
        outline: `<svg class="kn-svg-outline" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M16 11h6"/></svg>`,
        filled:  `<svg class="kn-svg-filled" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M16 11h6"/></svg>`
      },
      coachPortal: {
        outline: `<svg class="kn-svg-outline" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="17" rx="2.5"/><path d="M9 4V2.5h6V4"/><path d="M8.5 11l2 2 4.5-4.5"/><path d="M8.5 16.5h7"/></svg>`,
        filled:  `<svg class="kn-svg-filled" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="17" rx="2.5"/><path d="M9 4V2.5h6V4"/><path d="M8.5 11l2 2 4.5-4.5"/><path d="M8.5 16.5h7"/></svg>`
      },
      adminPortal: {
        outline: `<svg class="kn-svg-outline" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg>`,
        filled:  `<svg class="kn-svg-filled" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg>`
      },
      logout: {
        outline: `<svg class="kn-svg-outline" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
        filled:  `<svg class="kn-svg-filled" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`
      }
    };

    const path = (window.location.pathname || '').toLowerCase();
    const activeKey =
      path.includes('kythuat') ? 'swimmer' :
      path.includes('hocvien') ? 'course' :
      path.includes('giaovien') ? 'coach' :
      path.includes('quanly') ? 'admin' : 'home';

    const MAP_ITEMS = [
      { key: 'home',     matchFn: t => t === 'trang chu' || t === 've trang chu',                                                         label: 'Trang chủ',             icon: ICONS.home },
      { key: 'swimmer',  matchFn: t => t === 'ky thuat boi' || t === 'ky thuat boi v' || t === 'cam nang ky thuat',                       label: 'Kỹ thuật bơi',          icon: ICONS.swimmer,       isDropdown: true },
      { key: 'course',   matchFn: t => t === 'khoa hoc hoc phi' || t === 'khoa hoc & hoc phi' || t === 'khoa hoc',                        label: 'Khóa học & Học phí',    icon: ICONS.course },
      { key: 'schedule', matchFn: t => t === 'lich 9 suat',                                                                               label: 'Lịch 9 suất',           icon: ICONS.schedule },
      { key: 'location', matchFn: t => t === 'uu dai dia diem' || t === 'uu dai & dia diem',                                              label: 'Ưu đãi & Địa điểm',     icon: ICONS.location },
      { key: 'student',  matchFn: t => t === 'trang hoc vien' || t === 'cong hoc vien',                                                   label: 'Trang Học viên',        icon: ICONS.studentPortal, extraClass: 'kn-role-btn kn-role-student kn-tip-right' },
      { key: 'coach',    matchFn: t => t === 'trang hlv' || t === 'trang giao vien' || t === 'cong hlv' || t === 'trang huan luyen vien', label: 'Trang Huấn luyện viên', icon: ICONS.coachPortal,   extraClass: 'kn-role-btn kn-role-coach kn-tip-right' },
      { key: 'admin',    matchFn: t => t === 'trang quan ly' || t === 'cong quan ly' || t === 'trang quan tri',                           label: 'Trang Quản lý',         icon: ICONS.adminPortal,   extraClass: 'kn-role-btn kn-role-admin kn-tip-right' },
      { key: 'logout',   matchFn: t => t === 'dang xuat',                                                                                 label: 'Đăng xuất',             icon: ICONS.logout,        extraClass: 'kn-role-logout kn-tip-right' }
    ];

    function norm(s) {
      return String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/[^a-z0-9&\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    const usedNodes = new Map();
    const converted = [];
    let authLoginEl = null;
    let authRegEl = null;

    // Tạo hoặc cập nhật nút tròn Tài khoản duy nhất ([ 👤 ▾ ]) khi chưa đăng nhập
    function syncAccountDropdown() {
      const hasLogin = authLoginEl && document.body.contains(authLoginEl);
      const hasReg = authRegEl && document.body.contains(authRegEl);
      const existing = document.getElementById('kn-acc-wrap');

      if (!hasLogin && !hasReg) {
        if (existing) existing.remove();
        return;
      }

      const anchor = hasReg ? authRegEl : authLoginEl;
      if (existing && existing.parentElement === anchor.parentElement) return;
      if (existing) existing.remove();

      const wrap = document.createElement('div');
      wrap.id = 'kn-acc-wrap';
      wrap.className = 'kn-acc-wrap';
      wrap.innerHTML = `
        <button type="button" class="kn-acc-trigger" aria-label="Tài khoản" aria-haspopup="true" aria-expanded="false">
          <span class="kn-acc-circle">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="8.5" r="3.8"/>
              <path d="M5.5 19.5a6.5 6.5 0 0 1 13 0"/>
            </svg>
          </span>
          <span class="kn-acc-chevron">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </span>
        </button>

        <div class="kn-acc-menu" role="menu">
          <button type="button" class="kn-acc-item" data-kn-acc="login" role="menuitem">
            <span class="kn-acc-item-ico login">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>
                <polyline points="10 17 15 12 10 7"/>
                <line x1="15" y1="12" x2="3" y2="12"/>
              </svg>
            </span>
            <span>
              <span class="kn-acc-item-title">Đăng nhập</span>
              <span class="kn-acc-item-sub">Học viên • HLV • Quản lý</span>
            </span>
          </button>

          <div class="kn-acc-divider"></div>

          <button type="button" class="kn-acc-item" data-kn-acc="register" role="menuitem">
            <span class="kn-acc-item-ico register">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <line x1="19" y1="8" x2="19" y2="14"/>
                <line x1="16" y1="11" x2="22" y2="11"/>
              </svg>
            </span>
            <span>
              <span class="kn-acc-item-title">Đăng ký học bơi</span>
              <span class="kn-acc-item-sub">Tạo tài khoản & giữ chỗ</span>
            </span>
          </button>
        </div>
      `;

      const trigger = wrap.querySelector('.kn-acc-trigger');
      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = wrap.classList.toggle('kn-open');
        trigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      });

      wrap.querySelector('[data-kn-acc="login"]').addEventListener('click', () => {
        wrap.classList.remove('kn-open');
        if (authLoginEl && document.body.contains(authLoginEl)) {
          authLoginEl.click();
        } else if (authRegEl && document.body.contains(authRegEl)) {
          authRegEl.click();
        } else {
          window.location.href = 'login.html';
        }
      });

      wrap.querySelector('[data-kn-acc="register"]').addEventListener('click', () => {
        wrap.classList.remove('kn-open');
        if (authRegEl && document.body.contains(authRegEl)) {
          authRegEl.click();
        } else if (authLoginEl && document.body.contains(authLoginEl)) {
          authLoginEl.click();
        } else {
          window.location.href = 'hocvien.html';
        }
      });

      anchor.parentElement.appendChild(wrap);

      let p = wrap.parentElement;
      for (let i = 0; i < 4 && p && p !== document.body; i++) {
        p.classList.add('kn-nav-overflow-fix');
        p = p.parentElement;
      }
    }

    document.addEventListener('click', (e) => {
      const wrap = document.getElementById('kn-acc-wrap');
      if (wrap && !wrap.contains(e.target)) {
        wrap.classList.remove('kn-open');
      }
    });

    // Căn chỉnh cân đối toàn chiều ngang cho cả Dòng 1 (Topbar) và Dòng 2 (Navbar)
    function alignFullWidthHeader() {
      const topCandidates = document.querySelectorAll('div, section, header');
      let topbarInner = null;
      for (const el of topCandidates) {
        if (el.closest('main, footer')) continue;
        if (el.querySelector('img, nav')) continue;
        if (el.children.length < 2 || el.children.length > 4) continue;
        const txt = norm(el.textContent);
        if (txt.includes('park view') && (txt.includes('0911') || txt.includes('hotline')) && txt.length < 220) {
          topbarInner = el;
        }
      }
      if (topbarInner) {
        topbarInner.classList.add('kn-full-bar-inner', 'kn-topbar-flex');
        if (topbarInner.parentElement && topbarInner.parentElement !== document.body) {
          topbarInner.parentElement.classList.add('kn-full-bar-outer');
        }
      }

      const mainNavItems = document.querySelectorAll('[data-kn-main-nav="1"]');
      if (mainNavItems.length === 0) return;

      let navGroup = mainNavItems[0].parentElement;
      while (navGroup && navGroup !== document.body) {
        if (navGroup.querySelectorAll('[data-kn-main-nav="1"]').length >= Math.min(3, mainNavItems.length)) {
          break;
        }
        navGroup = navGroup.parentElement;
      }
      if (!navGroup || navGroup === document.body) return;
      navGroup.classList.add('kn-nav-icon-group');

      let navRow = navGroup.parentElement;
      while (navRow && navRow !== document.body) {
        const hasLogo = norm(navRow.textContent).includes('kinh ngu') || !!navRow.querySelector('img');
        if (hasLogo && navRow.children.length >= 2) break;
        navRow = navRow.parentElement;
      }
      if (!navRow || navRow === document.body) return;

      navRow.classList.add('kn-full-bar-inner');
      if (navRow.parentElement && navRow.parentElement !== document.body) {
        navRow.parentElement.classList.add('kn-full-bar-outer');
      }

      const visibleCols = Array.from(navRow.children).filter(c => {
        if (c.classList.contains('kn-nav-hidden-auth')) return false;
        const st = window.getComputedStyle(c);
        return st.display !== 'none' && st.visibility !== 'hidden';
      });

      const centerCol = visibleCols.find(c => c === navGroup || c.contains(navGroup));
      const centerIdx = visibleCols.indexOf(centerCol);

      if (visibleCols.length === 3 && centerIdx === 1) {
        navRow.classList.add('kn-nav-grid-3');
        navRow.classList.remove('kn-nav-flex-spread');
        visibleCols[0].classList.add('kn-col-left');
        visibleCols[1].classList.add('kn-col-center');
        visibleCols[2].classList.add('kn-col-right');
      } else if (centerCol) {
        navRow.classList.add('kn-nav-flex-spread');
        if (visibleCols[0] && visibleCols[0] !== centerCol) {
          visibleCols[0].classList.add('kn-col-left');
        }
        const lastCol = visibleCols[visibleCols.length - 1];
        if (lastCol && lastCol !== centerCol) {
          lastCol.classList.add('kn-col-right');
        }
      }
    }

    function convertNavItems() {
      const candidates = document.querySelectorAll(
        'header a, header button, nav a, nav button, .navbar a, .navbar button, .topbar a, .topbar button'
      );

      candidates.forEach(el => {
        if (el.dataset.knIconConverted || el.closest('#kn-acc-wrap')) return;
        if (el.closest('footer, main, table, form, .modal, .hero, [class*="dropdown-menu"], [class*="submenu"]')) return;

        const textNorm = norm(el.textContent);
        if (!textNorm || /^\d/.test(textNorm)) return;

        // 1. Gom nút "Đăng nhập" & "Đăng ký học ngay" vào 1 nút tròn Tài khoản duy nhất
        if (textNorm === 'dang nhap' || textNorm === 'cong quan ly dang nhap') {
          el.dataset.knIconConverted = '1';
          el.classList.add('kn-nav-hidden-auth');
          authLoginEl = el;
          return;
        }
        if (textNorm === 'dang ky hoc ngay' || textNorm === 'dang ky hoc boi' || textNorm === 'dang ky ngay') {
          el.dataset.knIconConverted = '1';
          el.classList.add('kn-nav-hidden-auth');
          authRegEl = el;
          return;
        }

        // 2. Chuyển các mục menu chính & nút vai trò sang icon
        const cfg = MAP_ITEMS.find(item => {
          const prev = usedNodes.get(item.key);
          if (prev && document.body.contains(prev)) return false;
          return item.matchFn(textNorm);
        });
        if (!cfg) return;

        usedNodes.set(cfg.key, el);
        el.dataset.knIconConverted = '1';
        el.removeAttribute('title');
        el.setAttribute('aria-label', cfg.label);
        el.classList.add('kn-nav-icon-btn');

        const isRoleOrLogout = !!cfg.extraClass;
        if (!isRoleOrLogout) {
          el.dataset.knMainNav = '1';
        }

        if (cfg.extraClass) {
          cfg.extraClass.split(' ').forEach(c => c && el.classList.add(c));
        }

        if (!isRoleOrLogout && (cfg.key === activeKey || el.classList.contains('active'))) {
          el.classList.add('kn-is-active');
        }

        const hasDropdown = cfg.isDropdown && (el.getAttribute('onclick') || el.closest('[class*="dropdown"]'));
        el.innerHTML = `
          ${cfg.icon.outline}
          ${cfg.icon.filled}
          ${hasDropdown ? '<span class="kn-nav-has-dd-dot"></span>' : ''}
          <span class="kn-nav-tooltip">${cfg.label}</span>
        `;

        let p = el.parentElement;
        for (let i = 0; i < 4 && p && p !== document.body; i++) {
          p.classList.add('kn-nav-overflow-fix');
          p = p.parentElement;
        }

        if (!isRoleOrLogout) {
          el.addEventListener('click', () => {
            converted.forEach(x => x.classList.remove('kn-is-active', 'kn-show-tip', 'kn-hide-tip'));
            el.classList.add('kn-is-active');
            if (hasDropdown) {
              el.classList.add('kn-hide-tip');
              setTimeout(() => el.classList.remove('kn-hide-tip'), 1200);
            } else {
              el.classList.add('kn-show-tip');
              setTimeout(() => el.classList.remove('kn-show-tip'), 1500);
            }
          });
          converted.push(el);
        }
      });

      syncAccountDropdown();
      alignFullWidthHeader();
    }

    convertNavItems();

    const headerRoot = document.querySelector('header, nav, .navbar, .topbar');
    if (headerRoot) {
      let timer = null;
      const obs = new MutationObserver((mutations) => {
        const onlySelf = mutations.every(m => m.target && m.target.closest && m.target.closest('#kn-acc-wrap'));
        if (onlySelf) return;
        clearTimeout(timer);
        timer = setTimeout(convertNavItems, 60);
      });
      obs.observe(headerRoot, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initIconNav);
  } else {
    initIconNav();
  }
})();
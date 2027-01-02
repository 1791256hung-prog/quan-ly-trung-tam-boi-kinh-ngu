/* ==========================================================================
   KÌNH NGƯ HUẾ — MODULE SƠ ĐỒ LÀN BƠI TRỰC QUAN (LIVE POOL LANE MAP — ĐỢT 6B)
   Dùng chung cho public/quanly.html (Quản trị + Drawer đổi làn) và public/index.html (Công khai 0 PII)
   100% inline SVG icons, 100% XSS escaped, zero external libraries.
   ========================================================================== */
(function (global) {
  'use strict';

  function escHtml(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const ICONS = {
    lanes: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/><circle cx="8" cy="6" r="1.5" fill="currentColor"/><circle cx="15" cy="12" r="1.5" fill="currentColor"/><circle cx="10" cy="18" r="1.5" fill="currentColor"/>',
    clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    arrow: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/>',
    check: '<circle cx="12" cy="12" r="9"/><polyline points="8.5 12.5 11 15 16 9.5"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    waves: '<path d="M2 10c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M2 16c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
    repeat: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>'
  };

  function icon(name) {
    const inner = ICONS[name] || ICONS.waves;
    return `<svg class="lb-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  }

  function getDensityClass(lop) {
    if (!lop) return 'st-thoang';
    const siSo = Number(lop.SiSoHienTai || 0);
    const toiDa = Math.max(1, Number(lop.SiSoToiDa || 1));
    const ratio = siSo / toiDa;
    if (lop.TrangThaiLop === 'DaDay' || lop.MucDoKin === 'Day' || ratio >= 1) return 'st-day';
    if (ratio >= 0.7 || lop.MucDoKin === 'GanDay') return 'st-ganday';
    return 'st-thoang';
  }

  function getLoaiLopMeta(loaiLop) {
    const s = String(loaiLop || '').trim();
    if (/trẻ em/i.test(s)) return { label: s, cls: 'lb-type-te' };
    if (/người lớn/i.test(s)) return { label: s, cls: 'lb-type-nl' };
    return { label: s || 'Kèm riêng', cls: 'lb-type-kem' };
  }

  function formatNhomNgay(raw) {
    const s = String(raw || '').trim();
    if (s === 'LinhHoat') return 'Linh hoạt';
    if (s === '2-4-6') return 'Thứ 2-4-6';
    if (s === '3-5-7') return 'Thứ 3-5-7';
    return s || 'Linh hoạt';
  }

  function pickDefaultShift(soDoTheoCa) {
    if (!Array.isArray(soDoTheoCa) || !soDoTheoCa.length) return '';
    // Ưu tiên ca có nhiều lớp đang dạy nhất (vd CA06 có 3 làn 1/4/6)
    let best = soDoTheoCa[0];
    for (const ca of soDoTheoCa) {
      if (Number(ca.soLanCoLop || 0) > Number(best.soLanCoLop || 0)) {
        best = ca;
      }
    }
    return best.MaCa;
  }

  function showToast(msg, isError) {
    const old = document.getElementById('lbToastEl');
    if (old) old.remove();
    const div = document.createElement('div');
    div.id = 'lbToastEl';
    div.className = `lb-toast ${isError ? 'is-err' : 'is-ok'}`;
    div.innerHTML = `${icon(isError ? 'alert' : 'check')} <span>${escHtml(msg)}</span>`;
    document.body.appendChild(div);
    setTimeout(() => { if (div.parentNode) div.remove(); }, 3400);
  }

  // Render dải pill chọn Ca học (CA01..CA09)
  function renderShiftPills(soDoTheoCa, activeMaCa) {
    return `
      <div class="lb-shift-bar" role="tablist" aria-label="Chọn ca học">
        ${soDoTheoCa.map(ca => {
          const cnt = Number(ca.soLanCoLop || 0);
          const isActive = ca.MaCa === activeMaCa;
          const dots = cnt > 0
            ? `<span class="lb-shift-dots" title="${cnt} lớp đang dạy">${Array.from({ length: Math.min(cnt, 6) }).map(() => '<span class="lb-shift-dot"></span>').join('')}</span>`
            : `<span class="lb-shift-empty-tag">Trống</span>`;
          return `
            <button type="button" role="tab" aria-selected="${isActive ? 'true' : 'false'}"
                    class="lb-shift-pill ${isActive ? 'active' : ''}" data-lb-shift="${escHtml(ca.MaCa)}">
              <span class="lb-shift-top">
                <span>${escHtml(ca.MaCa)}</span>
                ${dots}
              </span>
              <span class="lb-shift-time">${escHtml(ca.GioBatDau)}–${escHtml(ca.GioKetThuc)}</span>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  // Render mặt bể 6 làn dùng chung cho cả Public và Manager
  function renderPoolCanvas(caObj, { mode = 'public', unassignedInShift = [] } = {}) {
    if (!caObj) {
      return '<div style="padding:20px;text-align:center;color:#64748b;">Không có dữ liệu ca học.</div>';
    }
    const isManager = mode === 'manager';
    const compactCls = isManager ? '' : 'lb-pool-compact';
    const lanList = Array.isArray(caObj.lanBoi) ? caObj.lanBoi : [];

    const rowsHtml = lanList.map((lane, idx) => {
      const lop = lane.lop;
      let laneContent = '';

      if (!lop) {
        const canQuickAssign = isManager && unassignedInShift.length > 0;
        laneContent = `
          <div class="lb-lane-empty ${canQuickAssign ? 'is-clickable' : ''}"
               ${canQuickAssign ? `data-lb-empty-lane="${Number(lane.soLan)}" role="button" tabindex="0"` : ''}>
            <span style="display:inline-flex;align-items:center;gap:6px;">
              ${icon('waves')} ${isManager ? 'Làn trống — Sẵn sàng xếp lớp / Bơi tự do' : 'Làn trống sẵn sàng'}
            </span>
            ${canQuickAssign
              ? `<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:8px;background:rgba(255,255,255,0.20);color:#fef08a;font-size:11.5px;font-weight:800;">${icon('plus')} Gán lớp (${unassignedInShift.length})</span>`
              : `<span style="font-size:11px;opacity:0.75;">25m • Chuẩn Park View</span>`
            }
          </div>
        `;
      } else {
        const stCls = getDensityClass(lop);
        const typeMeta = getLoaiLopMeta(lop.LoaiLop);
        const siSo = Number(lop.SiSoHienTai || 0);
        const toiDa = Math.max(1, Number(lop.SiSoToiDa || 1));
        const conTrong = Math.max(0, Number(lop.ConTrong ?? (toiDa - siSo)));
        const pct = Math.min(100, Math.round((siSo / toiDa) * 100));

        const rightActionHtml = isManager
          ? `<button type="button" class="lb-open-cta" style="background:#0f2942;box-shadow:none;padding:6px 10px;" data-lb-open-lop="${escHtml(lop.MaLop)}">
               ${icon('sliders')} Chi tiết
             </button>`
          : (lop.TrangThaiLop === 'DangMo' && conTrong > 0
              ? `<span class="lb-open-tag">Còn ${conTrong} chỗ</span>
                 <a href="hocvien.html" class="lb-open-cta">Đăng ký ${icon('arrow')}</a>`
              : `<span class="lb-full-tag">Đã đầy</span>`
            );

        laneContent = `
          <div class="lb-lane-card ${stCls} ${isManager ? 'is-clickable' : ''}"
               ${isManager ? `data-lb-open-lop="${escHtml(lop.MaLop)}" role="button" tabindex="0"` : ''}>
            <div class="lb-card-left">
              <div class="lb-card-top">
                <span class="lb-code-pill">${escHtml(lop.MaLop)}</span>
                <span class="lb-course-name">${escHtml(lop.TenKhoaHoc)}</span>
                <span class="lb-type-badge ${typeMeta.cls}">${escHtml(typeMeta.label)}</span>
              </div>
              <div class="lb-card-meta">
                <span class="lb-meta-chip">${icon('user')} HLV ${escHtml(lop.TenHLV || 'Đang phân công')}</span>
                <span class="lb-meta-chip">${icon('calendar')} ${escHtml(formatNhomNgay(lop.NhomNgayHoc))}</span>
              </div>
            </div>
            <div class="lb-card-right">
              <div class="lb-occ-box">
                <div class="lb-occ-text">${siSo}/${toiDa} HV</div>
                <div class="lb-occ-bar"><div class="lb-occ-fill ${stCls}" style="width:${pct}%;"></div></div>
              </div>
              ${rightActionHtml}
            </div>
          </div>
        `;
      }

      const ropeHtml = idx < lanList.length - 1 ? '<div class="lb-rope" aria-hidden="true"></div>' : '';
      return `
        <div class="lb-lane-row">
          <div class="lb-block">
            <span class="lb-block-label">Làn</span>
            <span class="lb-block-num">${Number(lane.soLan)}</span>
          </div>
          <div class="lb-water-track">
            ${laneContent}
          </div>
        </div>
        ${ropeHtml}
      `;
    }).join('');

    return `
      <div class="lb-pool-deck ${compactCls}">
        <div class="lb-pool-basin">
          <div class="lb-pool-strip">
            <span style="display:inline-flex;align-items:center;gap:6px;">
              ${icon('clock')} ${escHtml(caObj.TenCa || caObj.MaCa)} (${escHtml(caObj.GioBatDau)} – ${escHtml(caObj.GioKetThuc)})
            </span>
            <span style="display:inline-flex;align-items:center;gap:12px;">
              <span>Đang sử dụng: <strong style="color:#fde047;">${Number(caObj.soLanCoLop || 0)}/6</strong> làn</span>
              <span>Trống: <strong style="color:#6ee7b7;">${Number(caObj.soLanTrong || 0)}</strong> làn</span>
            </span>
          </div>
          <div class="lb-lanes-stack">
            ${rowsHtml}
          </div>
        </div>
      </div>
    `;
  }

  // ==================== 1. PUBLIC VIEW (INDEX.HTML — 0 PII) ====================
  async function initPublicLaneMap(options) {
    const mountSelector = options?.mountSelector || '#knPublicLaneMapMount';
    const mount = document.querySelector(mountSelector);
    if (!mount) return;

    try {
      const res = await fetch('/api/public/so-do-lan-boi');
      if (!res.ok) {
        mount.style.display = 'none';
        return;
      }
      const data = await res.json();
      const soDoTheoCa = Array.isArray(data?.soDoTheoCa) ? data.soDoTheoCa : [];
      if (!soDoTheoCa.length) {
        mount.style.display = 'none';
        return;
      }

      let activeMaCa = pickDefaultShift(soDoTheoCa);

      const render = () => {
        const currentCa = soDoTheoCa.find(c => c.MaCa === activeMaCa) || soDoTheoCa[0];
        mount.style.display = 'block';
        mount.innerHTML = `
          <div class="lb-root lb-public-box">
            <div class="lb-header-bar">
              <div>
                <div style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:800;color:#0284c7;text-transform:uppercase;letter-spacing:0.05em;">
                  ${icon('lanes')} Sơ đồ mặt bể trực tiếp • 6 làn bơi Park View
                </div>
                <h3 style="margin:3px 0 0;font-size:19px;font-weight:800;color:#0f2942;">
                  Mật độ lớp &amp; Làn bơi còn chỗ theo từng ca
                </h3>
              </div>
              <div class="lb-legend">
                <span class="lb-legend-item"><span class="lb-dot-status is-thoang"></span> Còn thoáng</span>
                <span class="lb-legend-item"><span class="lb-dot-status is-ganday"></span> Sắp đầy</span>
                <span class="lb-legend-item"><span class="lb-dot-status is-day"></span> Đã đầy</span>
              </div>
            </div>

            ${renderShiftPills(soDoTheoCa, activeMaCa)}
            ${renderPoolCanvas(currentCa, { mode: 'public' })}
          </div>
        `;

        mount.querySelectorAll('[data-lb-daygroup]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextDay = btn.getAttribute('data-lb-daygroup') || 'ALL';
        if (nextDay === qlState.nhomNgay) return;
        qlState.nhomNgay = nextDay;
        loadQuanLyLanBoiTab({ keepShift: true });
      });
    });

    mount.querySelectorAll('[data-lb-shift]').forEach(btn => {
          btn.addEventListener('click', () => {
            activeMaCa = btn.getAttribute('data-lb-shift');
            render();
          });
        });
      };

      render();
    } catch (_) {
      mount.style.display = 'none';
    }
  }

  // ==================== 2. MANAGER VIEW (QUANLY.HTML — FULL CONTROL + DRAWER) ====================
  const qlState = {
    data: null,
    activeMaCa: '',
    nhomNgay: 'ALL',
    openDrawerLop: null,
    escHandler: null
  };

  function closeDrawer() {
    const el = document.getElementById('knLaneDrawerBackdrop');
    if (el) el.remove();
    qlState.openDrawerLop = null;
    if (qlState.escHandler) {
      document.removeEventListener('keydown', qlState.escHandler);
      qlState.escHandler = null;
    }
  }

  async function patchLaneAssignment(maLop, soLanBoi) {
    const res = await fetch(`/api/quanly/lop/${encodeURIComponent(maLop)}/lan-boi`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ soLanBoi })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `Không thể cập nhật làn (HTTP ${res.status}).`);
    }
    return data;
  }

  function findLopContextInState(maLop) {
    const data = qlState.data;
    if (!data) return null;
    for (const ca of data.soDoTheoCa || []) {
      for (const lane of ca.lanBoi || []) {
        const hit = (lane.cacLop || []).find(l => l.MaLop === maLop);
        if (hit) return { lop: hit, ca };
      }
    }
    const un = (data.lopChuaGanLan || []).find(l => l.MaLop === maLop);
    if (un) {
      const caMatch = (data.soDoTheoCa || []).find(c => (un.danhSachCa || []).includes(c.MaCa)) || (data.soDoTheoCa || [])[0];
      return { lop: un, ca: caMatch, isUnassigned: true };
    }
    return null;
  }

  function openManagerClassDrawer(maLop) {
    const ctx = findLopContextInState(maLop);
    if (!ctx) return;

    closeDrawer();
    qlState.openDrawerLop = maLop;

    const { lop, ca } = ctx;
    const typeMeta = getLoaiLopMeta(lop.LoaiLop);
    const currentLan = lop.SoLanBoi ? Number(lop.SoLanBoi) : null;
    const hocVien = Array.isArray(lop.hocVien) ? lop.hocVien : [];

    // Xác định các làn đã bị lớp KHÁC chiếm trong cùng ca học này
    const occupiedMap = new Map();
    if (ca && Array.isArray(ca.lanBoi)) {
      for (const ln of ca.lanBoi) {
        const other = (ln.cacLop || []).find(x => x.MaLop !== lop.MaLop);
        if (other) occupiedMap.set(Number(ln.soLan), other);
      }
    }

    const backdrop = document.createElement('div');
    backdrop.id = 'knLaneDrawerBackdrop';
    backdrop.className = 'lb-drawer-backdrop';
    backdrop.innerHTML = `
      <aside class="lb-drawer" role="dialog" aria-modal="true" aria-label="Chi tiết lớp và đổi làn bơi">
        <div class="lb-drawer-head">
          <div>
            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
              <span class="lb-code-pill" style="background:rgba(255,255,255,0.2);">${escHtml(lop.MaLop)}</span>
              <span class="lb-type-badge ${typeMeta.cls}">${escHtml(typeMeta.label)}</span>
              ${currentLan ? `<span style="font-size:11.5px;font-weight:800;color:#fde047;">• Làn ${currentLan}</span>` : `<span style="font-size:11.5px;font-weight:800;color:#fca5a5;">• Chưa gán làn</span>`}
            </div>
            <h3 style="margin:6px 0 3px;font-size:17px;font-weight:800;">${escHtml(lop.TenKhoaHoc)}</h3>
            <div style="font-size:12.5px;opacity:0.9;">
              HLV ${escHtml(lop.TenHLV || 'Chưa phân công')} • ${ca ? `${escHtml(ca.MaCa)} (${escHtml(ca.GioBatDau)}–${escHtml(ca.GioKetThuc)})` : ''} • ${escHtml(formatNhomNgay(lop.NhomNgayHoc))}
            </div>
          </div>
          <button type="button" class="lb-drawer-close" id="lbDrawerCloseBtn" aria-label="Đóng">${icon('close')}</button>
        </div>

        <div class="lb-drawer-body">
          <div class="lb-drawer-sec">
            <h4 class="lb-drawer-sec-title">${icon('sliders')} Đổi làn bơi nhanh (Làn 1 – 6)</h4>
            <div class="lb-lane-picker">
              ${[1, 2, 3, 4, 5, 6].map(num => {
                const isCur = currentLan === num;
                const occ = occupiedMap.get(num);
                const cls = isCur ? 'is-current' : (occ ? 'is-occupied' : '');
                const sub = isCur ? 'Đang chọn' : (occ ? `Bận: ${occ.MaLop}` : 'Trống');
                const title = occ ? `Làn ${num} đang có lớp ${occ.MaLop} (${occ.TenKhoaHoc})` : `Chuyển ${lop.MaLop} sang Làn ${num}`;
                return `
                  <button type="button" class="lb-lane-btn ${cls}" data-pick-lane="${num}"
                          title="${escHtml(title)}" ${occ ? 'disabled' : ''}>
                    <span class="lb-lane-btn-num">Làn ${num}</span>
                    <span class="lb-lane-btn-sub">${escHtml(sub)}</span>
                  </button>
                `;
              }).join('')}
            </div>
            ${currentLan ? `
              <button type="button" class="lb-unassign-btn" id="lbUnassignLaneBtn">
                ${icon('close')} Gỡ lớp ${escHtml(lop.MaLop)} khỏi Làn ${currentLan}
              </button>
            ` : ''}
          </div>

          <div class="lb-drawer-sec">
            <h4 class="lb-drawer-sec-title">
              ${icon('users')} Học viên đang học (${hocVien.length}/${Number(lop.SiSoToiDa || 0)})
            </h4>
            ${hocVien.length ? `
              <div class="lb-student-list">
                ${hocVien.map(h => `
                  <div class="lb-student-row">
                    <div>
                      <div style="font-weight:700;color:#0f172a;">${escHtml(h.HoTen)}</div>
                      <div style="font-size:11.5px;color:#64748b;">${escHtml(h.MaHV)} • Phiếu #${escHtml(h.MaPhieuDK)}</div>
                    </div>
                    <div style="text-align:right;">
                      <div style="font-weight:800;color:#0284c7;">${Number(h.SoBuoiDaHoc || 0)}/${Number(h.SoBuoiChuan || 15)} buổi</div>
                      <div style="font-size:11px;color:#64748b;">${escHtml(h.TrangThaiKhoaHoc || 'DangHoc')}</div>
                    </div>
                  </div>
                `).join('')}
              </div>
            ` : '<div style="font-size:12.5px;color:#64748b;">Chưa có học viên đang theo học trong lớp này.</div>'}
          </div>
        </div>
      </aside>
    `;

    document.body.appendChild(backdrop);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeDrawer(); });
    backdrop.querySelector('#lbDrawerCloseBtn')?.addEventListener('click', closeDrawer);
    qlState.escHandler = e => { if (e.key === 'Escape') closeDrawer(); };
    document.addEventListener('keydown', qlState.escHandler);

    backdrop.querySelectorAll('[data-pick-lane]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const targetLan = Number(btn.getAttribute('data-pick-lane'));
        if (targetLan === currentLan) return;
        btn.disabled = true;
        try {
          const out = await patchLaneAssignment(lop.MaLop, targetLan);
          showToast(out.message || `Đã chuyển ${lop.MaLop} sang Làn ${targetLan}`, false);
          await loadQuanLyLanBoiTab({ keepShift: true });
          openManagerClassDrawer(lop.MaLop);
        } catch (err) {
          showToast(err.message, true);
          btn.disabled = false;
        }
      });
    });

    backdrop.querySelector('#lbUnassignLaneBtn')?.addEventListener('click', async () => {
      try {
        const out = await patchLaneAssignment(lop.MaLop, null);
        showToast(out.message || `Đã gỡ làn cho lớp ${lop.MaLop}`, false);
        closeDrawer();
        await loadQuanLyLanBoiTab({ keepShift: true });
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  function openQuickAssignEmptyLaneDrawer(soLan, caObj, unassignedInShift) {
    closeDrawer();
    const backdrop = document.createElement('div');
    backdrop.id = 'knLaneDrawerBackdrop';
    backdrop.className = 'lb-drawer-backdrop';
    backdrop.innerHTML = `
      <aside class="lb-drawer" role="dialog" aria-modal="true" aria-label="Gán lớp vào làn trống">
        <div class="lb-drawer-head">
          <div>
            <div style="font-size:11.5px;font-weight:800;color:#fde047;text-transform:uppercase;">Gán nhanh vào làn trống</div>
            <h3 style="margin:4px 0 2px;font-size:18px;font-weight:800;">Làn ${Number(soLan)} • ${escHtml(caObj.MaCa)}</h3>
            <div style="font-size:12.5px;opacity:0.9;">Khung giờ ${escHtml(caObj.GioBatDau)} – ${escHtml(caObj.GioKetThuc)}</div>
          </div>
          <button type="button" class="lb-drawer-close" id="lbDrawerCloseBtn" aria-label="Đóng">${icon('close')}</button>
        </div>
        <div class="lb-drawer-body">
          <div class="lb-drawer-sec">
            <h4 class="lb-drawer-sec-title">${icon('plus')} Chọn lớp chưa phân làn thuộc ca ${escHtml(caObj.MaCa)}</h4>
            <div class="lb-student-list">
              ${unassignedInShift.map(u => `
                <div class="lb-student-row">
                  <div>
                    <div style="font-weight:800;color:#0f172a;">${escHtml(u.MaLop)} — ${escHtml(u.TenKhoaHoc)}</div>
                    <div style="font-size:11.5px;color:#64748b;">HLV ${escHtml(u.TenHLV)} • ${escHtml(formatNhomNgay(u.NhomNgayHoc))} • ${Number(u.SiSoHienTai || 0)}/${Number(u.SiSoToiDa || 0)} HV</div>
                  </div>
                  <button type="button" data-quick-assign="${escHtml(u.MaLop)}" style="padding:7px 12px;border:none;border-radius:9px;background:#0284c7;color:#fff;font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap;">
                    Xếp vào Làn ${Number(soLan)}
                  </button>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </aside>
    `;
    document.body.appendChild(backdrop);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeDrawer(); });
    backdrop.querySelector('#lbDrawerCloseBtn')?.addEventListener('click', closeDrawer);
    qlState.escHandler = e => { if (e.key === 'Escape') closeDrawer(); };
    document.addEventListener('keydown', qlState.escHandler);

    backdrop.querySelectorAll('[data-quick-assign]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const maLop = btn.getAttribute('data-quick-assign');
        btn.disabled = true;
        try {
          const out = await patchLaneAssignment(maLop, soLan);
          showToast(out.message || `Đã xếp ${maLop} vào Làn ${soLan}`, false);
          closeDrawer();
          await loadQuanLyLanBoiTab({ keepShift: true });
        } catch (err) {
          showToast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  function renderQuanLyLanBoiUI() {
    const mount = document.getElementById('qlLanBoiMount');
    if (!mount || !qlState.data) return;

    const data = qlState.data;
    const soDoTheoCa = Array.isArray(data.soDoTheoCa) ? data.soDoTheoCa : [];
    const currentCa = soDoTheoCa.find(c => c.MaCa === qlState.activeMaCa) || soDoTheoCa[0];
    if (currentCa) qlState.activeMaCa = currentCa.MaCa;

    const unassignedAll = Array.isArray(data.lopChuaGanLan) ? data.lopChuaGanLan : [];
    const unassignedInShift = currentCa
      ? unassignedAll.filter(u => (u.danhSachCa || []).includes(currentCa.MaCa))
      : [];

    const lanDungTrongCa = Number(currentCa?.soLanCoLop || 0);
    const hvTrongCa = Number(currentCa?.tongHVTrongCa || 0);
    const lanTrongTrongCa = Math.max(0, 6 - lanDungTrongCa);
    const soLopChuaGan = unassignedAll.length;

    const dayFilterOptions = [
      { key: 'ALL', label: 'Tất cả nhóm thứ' },
      { key: '2-4-6', label: 'Thứ 2 - 4 - 6' },
      { key: '3-5-7', label: 'Thứ 3 - 5 - 7' }
    ];

    mount.innerHTML = `
      <div class="lb-root">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <div style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;" role="group" aria-label="Lọc theo nhóm thứ học">
            <span style="font-size:12.5px;font-weight:700;color:#475569;display:inline-flex;align-items:center;gap:5px;margin-right:4px;">${icon('calendar')} Nhóm thứ học:</span>
            ${dayFilterOptions.map(opt => {
              const active = qlState.nhomNgay === opt.key;
              return `<button type="button" data-lb-daygroup="${opt.key}" style="padding:6px 13px;border-radius:999px;font-size:12.5px;font-weight:700;cursor:pointer;border:1.5px solid ${active ? '#0284c7' : '#cbd5e1'};background:${active ? '#0284c7' : '#fff'};color:${active ? '#fff' : '#334155'};transition:all .15s ease;">${opt.label}</button>`;
            }).join('')}
          </div>
          <span style="font-size:12px;color:#64748b;">Đang lọc: <strong style="color:#0f2942;">${escHtml(dayFilterOptions.find(o => o.key === qlState.nhomNgay)?.label || 'Tất cả')}</strong> (gồm cả lớp Linh hoạt)</span>
        </div>

        <div class="lb-kpi-row">
          <div class="lb-kpi-card">
            <div class="lb-kpi-ic" style="background:#e0f2fe;color:#0284c7;">${icon('lanes')}</div>
            <div>
              <div class="lb-kpi-val">${lanDungTrongCa} / 6</div>
              <div class="lb-kpi-lbl">Làn đang dùng (${escHtml(currentCa?.MaCa || '—')})</div>
            </div>
          </div>
          <div class="lb-kpi-card">
            <div class="lb-kpi-ic" style="background:#dcfce7;color:#15803d;">${icon('users')}</div>
            <div>
              <div class="lb-kpi-val">${hvTrongCa} HV</div>
              <div class="lb-kpi-lbl">Học viên trong ca ${escHtml(currentCa?.MaCa || '')}</div>
            </div>
          </div>
          <div class="lb-kpi-card">
            <div class="lb-kpi-ic" style="background:#f0fdfa;color:#0d9488;">${icon('waves')}</div>
            <div>
              <div class="lb-kpi-val">${lanTrongTrongCa} làn</div>
              <div class="lb-kpi-lbl">Làn còn trống sẵn sàng</div>
            </div>
          </div>
          <div class="lb-kpi-card">
            <div class="lb-kpi-ic" style="background:${soLopChuaGan > 0 ? '#fef3c7' : '#f1f5f9'};color:${soLopChuaGan > 0 ? '#b45309' : '#475569'};">${icon('alert')}</div>
            <div>
              <div class="lb-kpi-val">${soLopChuaGan}</div>
              <div class="lb-kpi-lbl">Lớp chưa gán làn</div>
            </div>
          </div>
        </div>

        ${renderShiftPills(soDoTheoCa, qlState.activeMaCa)}
        ${renderPoolCanvas(currentCa, { mode: 'manager', unassignedInShift })}

        ${unassignedAll.length > 0 ? `
          <div class="lb-unassigned-tray">
            <div style="font-size:13px;font-weight:800;color:#92400e;display:flex;align-items:center;gap:6px;">
              ${icon('alert')} Lớp đang hoạt động chưa phân làn (${unassignedAll.length}) — bấm để chọn làn nhanh:
            </div>
            <div class="lb-unassigned-grid">
              ${unassignedAll.map(u => `
                <div class="lb-unassigned-chip">
                  <span><strong>${escHtml(u.MaLop)}</strong> • ${escHtml(u.TenKhoaHoc)} (${escHtml((u.danhSachCa || []).join(', ') || 'Chưa gán ca')})</span>
                  <button type="button" data-lb-open-lop="${escHtml(u.MaLop)}" style="padding:4px 10px;border:none;border-radius:7px;background:#d97706;color:#fff;font-size:11.5px;font-weight:800;cursor:pointer;">
                    Gán làn
                  </button>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;

    mount.querySelectorAll('[data-lb-daygroup]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextDay = btn.getAttribute('data-lb-daygroup') || 'ALL';
        if (nextDay === qlState.nhomNgay) return;
        qlState.nhomNgay = nextDay;
        loadQuanLyLanBoiTab({ keepShift: true });
      });
    });

    mount.querySelectorAll('[data-lb-shift]').forEach(btn => {
      btn.addEventListener('click', () => {
        qlState.activeMaCa = btn.getAttribute('data-lb-shift');
        renderQuanLyLanBoiUI();
      });
    });

    mount.querySelectorAll('[data-lb-open-lop]').forEach(el => {
      const openHandler = e => {
        e.stopPropagation();
        const maLop = el.getAttribute('data-lb-open-lop');
        if (maLop) openManagerClassDrawer(maLop);
      };
      el.addEventListener('click', openHandler);
      if (el.getAttribute('role') === 'button') {
        el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openHandler(e); } });
      }
    });

    mount.querySelectorAll('[data-lb-empty-lane]').forEach(el => {
      const assignHandler = () => {
        const num = Number(el.getAttribute('data-lb-empty-lane'));
        if (num && currentCa && unassignedInShift.length) {
          openQuickAssignEmptyLaneDrawer(num, currentCa, unassignedInShift);
        }
      };
      el.addEventListener('click', assignHandler);
      el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); assignHandler(); } });
    });
  }

  async function loadQuanLyLanBoiTab(opts) {
    const mount = document.getElementById('qlLanBoiMount');
    if (opts?.nhomNgay && ['ALL', '2-4-6', '3-5-7'].includes(opts.nhomNgay)) {
      qlState.nhomNgay = opts.nhomNgay;
    }

    if (mount && !qlState.data) {
      mount.innerHTML = '<div style="padding:20px;color:#64748b;font-size:13.5px;">Đang tải sơ đồ 6 làn bơi Park View...</div>';
    }

    try {
      const qs = new URLSearchParams();
      if (qlState.nhomNgay && qlState.nhomNgay !== 'ALL') qs.set('nhomNgay', qlState.nhomNgay);
      const url = `/api/quanly/so-do-lan-boi${qs.toString() ? '?' + qs.toString() : ''}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không tải được sơ đồ làn bơi.');
      qlState.data = data;

      if (!opts?.keepShift || !qlState.activeMaCa) {
        qlState.activeMaCa = pickDefaultShift(data.soDoTheoCa || []);
      }
      renderQuanLyLanBoiUI();
    } catch (err) {
      if (mount) {
        mount.innerHTML = `<div style="padding:14px;border-radius:12px;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;">Lỗi tải sơ đồ làn bơi: ${escHtml(err.message)}</div>`;
      }
    }
  }

  global.KNLanBoi = {
    escHtml,
    icon,
    initPublicLaneMap,
    loadQuanLyLanBoiTab,
    openManagerClassDrawer,
    closeDrawer
  };
})(window);

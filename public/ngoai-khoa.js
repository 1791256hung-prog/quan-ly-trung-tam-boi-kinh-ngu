/* ==========================================================================
   KÌNH NGƯ HUẾ — MODULE LIGHTBOX & CTA NGOẠI KHÓA BƠI TRẢI NGHIỆM SÔNG HƯƠNG
   ========================================================================== */
(function (global) {
  'use strict';

  const PHOTOS = [
    {
      src: '/images/ngoai-khoa/standee.jpg',
      caption: 'Vinh danh học viên hoàn thành Bơi trải nghiệm Sông Hương'
    },
    {
      src: '/images/ngoai-khoa/khoi-dong.jpg',
      caption: 'Khởi động kỹ lưỡng cùng HLV trước khi xuống nước'
    },
    {
      src: '/images/ngoai-khoa/phao-an-toan.jpg',
      caption: 'Trang bị phao kéo an toàn vùng nước mở'
    },
    {
      src: '/images/ngoai-khoa/me-con.jpg',
      caption: 'Không khí gắn kết cùng phụ huynh đồng hành'
    },
    {
      src: '/images/ngoai-khoa/sup.jpg',
      caption: 'Đội ngũ HLV và ván SUP luôn túc trực hỗ trợ'
    },
    {
      src: '/images/ngoai-khoa/boi-song-huong-1.jpg',
      caption: 'Học viên đeo phao kéo an toàn bơi thực tế dưới sự kèm sát của HLV và ván SUP'
    },
    {
      src: '/images/ngoai-khoa/boi-song-huong-2.jpg',
      caption: 'Tự tin sải tay vượt dòng Sông Hương với đội ngũ hỗ trợ túc trực hai bên'
    }
  ];

  let currentIndex = 0;
  let isOpen = false;
  let lastTriggerEl = null;

  function ensureLightboxEl() {
    let el = document.getElementById('nkLightbox');
    if (el) return el;

    el = document.createElement('div');
    el.id = 'nkLightbox';
    el.className = 'nk-lb-backdrop';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Xem ảnh phóng to Bơi trải nghiệm Sông Hương');
    el.innerHTML = `
      <button type="button" class="nk-lb-close" id="nkLbClose" aria-label="Đóng ảnh">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
      <button type="button" class="nk-lb-nav nk-lb-prev" id="nkLbPrev" aria-label="Ảnh trước">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="15 18 9 12 15 6"></polyline>
        </svg>
      </button>
      <div class="nk-lb-stage">
        <div class="nk-lb-img-wrap">
          <img id="nkLbImg" class="nk-lb-img" src="" alt="" />
        </div>
        <div class="nk-lb-meta">
          <span id="nkLbCounter" class="nk-lb-counter">1 / ${PHOTOS.length}</span>
          <div id="nkLbCap" class="nk-lb-cap"></div>
        </div>
      </div>
      <button type="button" class="nk-lb-nav nk-lb-next" id="nkLbNext" aria-label="Ảnh tiếp theo">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="9 18 15 12 9 6"></polyline>
        </svg>
      </button>
    `;

    document.body.appendChild(el);

    el.addEventListener('click', function (e) {
      if (e.target === el) closeLightbox();
    });
    el.querySelector('#nkLbClose')?.addEventListener('click', closeLightbox);
    el.querySelector('#nkLbPrev')?.addEventListener('click', function (e) {
      e.stopPropagation();
      stepPhoto(-1);
    });
    el.querySelector('#nkLbNext')?.addEventListener('click', function (e) {
      e.stopPropagation();
      stepPhoto(1);
    });

    return el;
  }

  function renderSlide() {
    const item = PHOTOS[currentIndex];
    if (!item) return;
    const img = document.getElementById('nkLbImg');
    const cap = document.getElementById('nkLbCap');
    const counter = document.getElementById('nkLbCounter');
    if (img) {
      img.src = item.src;
      img.alt = item.caption;
    }
    if (cap) cap.textContent = item.caption;
    if (counter) counter.textContent = `${currentIndex + 1} / ${PHOTOS.length}`;
  }

  function openLightbox(idx, triggerEl) {
    const total = PHOTOS.length;
    currentIndex = ((Number(idx) || 0) % total + total) % total;
    lastTriggerEl = triggerEl || document.activeElement;
    const el = ensureLightboxEl();
    renderSlide();
    el.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    isOpen = true;
    el.querySelector('#nkLbClose')?.focus();
  }

  function closeLightbox() {
    const el = document.getElementById('nkLightbox');
    if (el) el.classList.remove('is-open');
    document.body.style.overflow = '';
    isOpen = false;
    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
      lastTriggerEl.focus();
    }
  }

  function stepPhoto(delta) {
    if (!isOpen) return;
    const total = PHOTOS.length;
    currentIndex = (currentIndex + delta + total) % total;
    renderSlide();
  }

  function scrollToHotline() {
    const target = document.querySelector('.faq-cta-card') || document.getElementById('faq') || document.getElementById('uudai');
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.remove('nk-hotline-highlight');
    void target.offsetWidth;
    target.classList.add('nk-hotline-highlight');
    setTimeout(function () {
      target.classList.remove('nk-hotline-highlight');
    }, 3200);
  }

  function initNgoaiKhoa() {
    const root = document.getElementById('ngoai-khoa-song-huong');
    if (!root) return;

    root.querySelectorAll('[data-nk-idx]').forEach(function (card) {
      card.addEventListener('click', function () {
        openLightbox(Number(card.getAttribute('data-nk-idx')), card);
      });
    });

    root.querySelector('#nkAskScheduleBtn')?.addEventListener('click', scrollToHotline);

    document.addEventListener('keydown', function (e) {
      if (!isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeLightbox();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPhoto(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepPhoto(1);
      }
    });
  }

  global.KNNgoaiKhoa = {
    PHOTOS,
    init: initNgoaiKhoa,
    openLightbox,
    closeLightbox,
    stepPhoto,
    scrollToHotline
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initNgoaiKhoa);
  } else {
    initNgoaiKhoa();
  }
})(window);

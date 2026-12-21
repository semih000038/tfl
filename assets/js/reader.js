/* ============================================================
   TFL E-DERGİ | 3D Dijital Dergi Okuyucu (reader.js)
   - StPageFlip gerçekçi 3D yaprak çevirme
   - PDF.js (file:// üzerinde CORS olmadan çalışır!)
   - Sağlı sollu çift sayfada: SOLDADAKİ sayfaya tıklayınca SOL sayfa büyüyerek açılır,
     SAĞDAKİ sayfaya tıklayınca SAĞ sayfa büyüyerek açılır!
   - Yakınlaştırma / Uzaklaştırma (Zoom + Pan + Tekerlek + Tam Ekran + Önizlemeler)
   ============================================================ */

(function () {
  'use strict';

  const { escapeHtml, formatDateTR, showToast } = window.TFLUtils;

  // Configure PDF.js for both file:// (in-memory worker) and http(s)://
  function ensurePdfWorkerConfigured() {
    if (!window.pdfjsLib) return;
    if (window.location.protocol !== 'file:') {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'libs/pdf.worker.min.js';
    }
    // On file:// we load libs/pdf.worker.min.js via classic <script>, so window.pdfjsWorker is ready!
  }

  const state = {
    magazine: null,
    isPdf: false,
    pdfDoc: null,
    totalPages: 0,
    aspectRatio: 0.707,
    currentPage: 1,
    orientation: 'landscape',
    zoom: 1,
    pan: { x: 0, y: 0 },
    clickMode: 'zoom', // 'zoom' => clicking left/right page opens THAT exact page enlarged; 'flip' => flips page
    showThumbs: false,
    flipInstance: null,
    pageNodes: [],
    pageImgCache: new Map(),
    thumbCache: new Map(),
    renderingPages: new Set(),
    renderingThumbs: new Set(),
    objectUrls: [],
    resizeTimer: null,
    // Single-page enlarged modal
    spmOpen: false,
    spmPage: 1,
    spmZoom: 1,
  };

  function cleanupObjectUrls() {
    state.objectUrls.forEach((u) => {
      try { URL.revokeObjectURL(u); } catch {}
    });
    state.objectUrls = [];
    state.pageImgCache.clear();
    state.thumbCache.clear();
    state.renderingPages.clear();
    state.renderingThumbs.clear();
  }

  function destroyFlip() {
    if (state.flipInstance) {
      try { state.flipInstance.destroy(); } catch {}
      state.flipInstance = null;
    }
    state.pageNodes = [];
  }

  function closeReader() {
    closeSinglePageModal();
    destroyFlip();
    if (state.pdfDoc) {
      try { state.pdfDoc.destroy(); } catch {}
      state.pdfDoc = null;
    }
    cleanupObjectUrls();
    const overlay = document.getElementById('reader-overlay');
    if (overlay) {
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
    }
    document.body.style.overflow = '';
    document.title = 'TFL E-DERGİ | Tomarza Fen Lisesi';
    state.magazine = null;
    if (window.location.hash.startsWith('#oku=')) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  function getSpreadPages(pageNum) {
    if (state.totalPages <= 0) return { left: null, right: null };
    if (pageNum === 1 || state.orientation === 'portrait') {
      return { left: null, right: pageNum };
    }
    if (pageNum === state.totalPages && state.totalPages % 2 === 0) {
      return { left: pageNum, right: null };
    }
    const left = pageNum % 2 === 0 ? pageNum : pageNum - 1;
    const right = left + 1 <= state.totalPages ? left + 1 : null;
    return { left, right };
  }

  function getSpreadLabel() {
    if (state.totalPages === 0) return '0 / 0';
    if (state.currentPage === 1) return `Kapak (1 / ${state.totalPages})`;
    if (state.orientation === 'portrait') return `${state.currentPage} / ${state.totalPages}`;
    const { left, right } = getSpreadPages(state.currentPage);
    if (left && right) return `${left} - ${right} / ${state.totalPages}`;
    if (left === state.totalPages) return `Arka Kapak (${left} / ${state.totalPages})`;
    return `${left || right} / ${state.totalPages}`;
  }

  const ICONS = {
    zoomIn: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/><path d="M11 8v6M8 11h6"/></svg>',
    book: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
    grid: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>',
    download: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    fullscreen: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>',
    close: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    chevronLeft: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>',
    chevronRight: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>',
  };

  function getSpreadSourceRect(pageNum) {
    const zoomWrap = document.getElementById('reader-zoom-wrap');
    if (!zoomWrap) return null;
    const rect = zoomWrap.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const { left, right } = getSpreadPages(state.currentPage);
    if (left && right) {
      if (pageNum === left) {
        return { left: rect.left, top: rect.top, width: rect.width / 2, height: rect.height };
      }
      if (pageNum === right) {
        return { left: rect.left + rect.width / 2, top: rect.top, width: rect.width / 2, height: rect.height };
      }
    }
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  }

  function updateToolbarUI() {
    const label = document.getElementById('reader-spread-label');
    if (label) label.textContent = getSpreadLabel();

    const jumpInput = document.getElementById('reader-jump-input');
    if (jumpInput) jumpInput.value = String(state.currentPage);

    const zoomLbl = document.getElementById('reader-zoom-pct');
    if (zoomLbl) zoomLbl.textContent = `${Math.round(state.zoom * 100)}%`;

    const zoomOutBtn = document.getElementById('reader-zoom-out');
    if (zoomOutBtn) zoomOutBtn.disabled = state.zoom <= 1;

    const zoomInBtn = document.getElementById('reader-zoom-in');
    if (zoomInBtn) zoomInBtn.disabled = state.zoom >= 2.75;

    const zoomResetBtn = document.getElementById('reader-zoom-reset');
    if (zoomResetBtn) zoomResetBtn.classList.toggle('hidden', state.zoom <= 1.01);

    const prevDisabled = state.currentPage <= 1 || state.totalPages === 0;
    const nextDisabled = state.currentPage >= state.totalPages || state.totalPages === 0;
    ['reader-arrow-left', 'reader-btn-prev', 'reader-btn-first'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.disabled = prevDisabled;
    });
    ['reader-arrow-right', 'reader-btn-next', 'reader-btn-last'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.disabled = nextDisabled;
    });

    const clickModeBtn = document.getElementById('reader-click-mode-btn');
    if (clickModeBtn) {
      clickModeBtn.classList.toggle('active', state.clickMode === 'zoom');
      clickModeBtn.innerHTML =
        state.clickMode === 'zoom'
          ? `${ICONS.zoomIn} <span>Tıkla: Sayfayı Büyüt</span>`
          : `${ICONS.book} <span>Tıkla: Sayfa Çevir</span>`;
    }

    const hint = document.getElementById('reader-hint');
    if (hint) {
      if (state.currentPage === 1) {
        hint.textContent =
          state.clickMode === 'zoom'
            ? 'Kapağa tıklayarak büyütebilirsiniz · Çevirmek için okları veya köşeyi sürükleyin'
            : 'Sayfayı çevirmek için sağ tarafa tıklayın, sürükleyin veya ok tuşlarını kullanın';
      } else {
        hint.textContent =
          state.clickMode === 'zoom'
            ? 'Sol veya sağ sayfaya tıklayarak animasyonla büyütün · Büyütülmüş halde sayfa değiştirebilirsiniz'
            : 'Sol/sağ tarafa tıklayarak çevirin · Çift tıklayarak sayfayı büyütün';
      }
      hint.classList.toggle('hidden', state.zoom > 1.02);
    }

    // Update spread hotzone badges (Left Page / Right Page)
    updateSpreadHotzones();

    // Highlight active thumbnails
    const { left, right } = getSpreadPages(state.currentPage);
    document.querySelectorAll('#reader-thumbs-track .thumb-btn').forEach((btn) => {
      const p = Number(btn.dataset.page);
      btn.classList.toggle('active', p === left || p === right);
    });
  }

  function updateSpreadHotzones() {
    const wrap = document.getElementById('reader-hotzones-layer');
    if (!wrap) return;
    const hideHotzones = state.zoom > 1.02 || state.totalPages === 0;
    wrap.classList.toggle('hidden', hideHotzones);
    if (hideHotzones) return;

    const { left, right } = getSpreadPages(state.currentPage);
    const leftZone = wrap.querySelector('.left-zone');
    const rightZone = wrap.querySelector('.right-zone');
    const singleZone = wrap.querySelector('.center-single');

    if (left && right) {
      // Double page spread side by side!
      leftZone.classList.remove('hidden');
      rightZone.classList.remove('hidden');
      singleZone.classList.add('hidden');
      leftZone.dataset.page = String(left);
      rightZone.dataset.page = String(right);
      leftZone.querySelector('.hotzone-pill').innerHTML =
        state.clickMode === 'zoom' ? `${ICONS.zoomIn} <span>${left}. Sayfayı Büyüt</span>` : `Önceki Sayfa`;
      rightZone.querySelector('.hotzone-pill').innerHTML =
        state.clickMode === 'zoom' ? `${ICONS.zoomIn} <span>${right}. Sayfayı Büyüt</span>` : `Sonraki Sayfa`;
    } else {
      // Single cover or portrait page
      const activePage = right || left || 1;
      leftZone.classList.add('hidden');
      rightZone.classList.add('hidden');
      singleZone.classList.remove('hidden');
      singleZone.dataset.page = String(activePage);
      singleZone.querySelector('.hotzone-pill').innerHTML =
        state.clickMode === 'zoom'
          ? `${ICONS.zoomIn} <span>${activePage === 1 ? 'Kapağı' : activePage + '. Sayfayı'} Büyüt</span>`
          : activePage === 1
            ? 'Dergiyi Aç'
            : 'Önceki Sayfa';
    }
  }

  function applyZoomTransform() {
    const wrap = document.getElementById('reader-zoom-wrap');
    const panOverlay = document.getElementById('reader-pan-overlay');
    if (wrap) {
      wrap.style.transform = `translate(${state.pan.x}px, ${state.pan.y}px) scale(${state.zoom})`;
    }
    if (panOverlay) {
      panOverlay.classList.toggle('hidden', state.zoom <= 1.02);
    }
    updateToolbarUI();
  }

  function setZoom(nextZoom) {
    state.zoom = Number(Math.max(1, Math.min(2.75, nextZoom)).toFixed(2));
    if (state.zoom <= 1.01) {
      state.pan = { x: 0, y: 0 };
    }
    applyZoomTransform();
  }

  async function renderPdfPage(pageNum, forHighRes = false) {
    if (!state.pdfDoc || pageNum < 1 || pageNum > state.totalPages) return null;
    const cacheKey = forHighRes ? `hi_${pageNum}` : String(pageNum);
    if (state.pageImgCache.has(cacheKey)) return state.pageImgCache.get(cacheKey);
    if (state.renderingPages.has(cacheKey)) return null;
    state.renderingPages.add(cacheKey);

    try {
      const page = await state.pdfDoc.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      const targetW = forHighRes ? 1560 : Math.min(1200, Math.max(900, window.devicePixelRatio > 1 ? 1160 : 960));
      const vp = page.getViewport({ scale: targetW / baseVp.width });

      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: vp }).promise;

      const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', forHighRes ? 0.92 : 0.88));
      const url = URL.createObjectURL(blob);
      state.objectUrls.push(url);
      state.pageImgCache.set(cacheKey, url);

      if (!forHighRes) {
        const pageEl = state.pageNodes[pageNum - 1];
        if (pageEl) {
          const img = pageEl.querySelector('img[data-page-img]');
          const loader = pageEl.querySelector('[data-page-loader]');
          if (img) {
            img.src = url;
            img.style.opacity = '1';
          }
          if (loader) loader.style.display = 'none';
        }
      }
      return url;
    } catch (err) {
      console.warn('PDF sayfa çizim hatası:', pageNum, err);
      return null;
    } finally {
      state.renderingPages.delete(cacheKey);
    }
  }

  async function ensureThumb(pageNum) {
    if (!state.isPdf || !state.pdfDoc || state.thumbCache.has(pageNum) || state.renderingThumbs.has(pageNum)) {
      return;
    }
    state.renderingThumbs.add(pageNum);
    try {
      const page = await state.pdfDoc.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 140 / baseVp.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.72));
      const url = URL.createObjectURL(blob);
      state.objectUrls.push(url);
      state.thumbCache.set(pageNum, url);

      const box = document.querySelector(`#reader-thumbs-track .thumb-btn[data-page="${pageNum}"] .thumb-box`);
      if (box) box.innerHTML = `<img src="${url}" alt="Sayfa ${pageNum}" loading="lazy" />`;
    } catch {
      // ignore
    } finally {
      state.renderingThumbs.delete(pageNum);
    }
  }

  function prefetchAround(pageNum) {
    if (!state.isPdf) return;
    const start = Math.max(1, pageNum - 2);
    const end = Math.min(state.totalPages, pageNum + 4);
    for (let i = start; i <= end; i++) {
      renderPdfPage(i, false);
    }
  }

  async function getPageImageSrc(pageNum, highRes = false) {
    if (state.isPdf) {
      if (highRes) {
        const hi = await renderPdfPage(pageNum, true);
        if (hi) return hi;
      }
      const cached = state.pageImgCache.get(String(pageNum));
      if (cached) return cached;
      return renderPdfPage(pageNum, false);
    }
    const p = state.magazine.pages[pageNum - 1];
    return p ? p.imageUrl : '';
  }

  // ==================== ANIMATED SINGLE PAGE FOCUS VIEW ====================
  // Smooth FLIP expand animation from clicked left/right page + seamless next/prev page flip WITHOUT shrinking!
  let spmAnimating = false;

  function syncUnderlyingFlipbook(pageNum) {
    if (!state.flipInstance) return;
    try {
      state.flipInstance.turnToPage(pageNum - 1);
      state.currentPage = pageNum;
      updateToolbarUI();
      if (state.isPdf) prefetchAround(pageNum);
    } catch {
      // ignore sync error
    }
  }

  function updateSpmControls() {
    const p = state.spmPage;
    const titleEl = document.getElementById('spm-title-text');
    if (titleEl) {
      titleEl.textContent = p === 1
        ? `Kapak (1 / ${state.totalPages})`
        : p === state.totalPages && state.totalPages > 1
          ? `Arka Kapak (${p} / ${state.totalPages})`
          : `Sayfa ${p} / ${state.totalPages}`;
    }
    const prevTop = document.getElementById('spm-prev-btn');
    const nextTop = document.getElementById('spm-next-btn');
    const prevFloat = document.getElementById('spm-arrow-left');
    const nextFloat = document.getElementById('spm-arrow-right');
    if (prevTop) prevTop.disabled = p <= 1;
    if (prevFloat) prevFloat.disabled = p <= 1;
    if (nextTop) nextTop.disabled = p >= state.totalPages;
    if (nextFloat) nextFloat.disabled = p >= state.totalPages;
  }

  async function turnSinglePage(targetPage, direction) {
    if (!state.spmOpen || spmAnimating) return;
    const clamped = Math.max(1, Math.min(state.totalPages, Number(targetPage) || 1));
    if (clamped === state.spmPage) return;

    spmAnimating = true;
    const dir = direction || (clamped > state.spmPage ? 'next' : 'prev');
    const wrap = document.getElementById('spm-img-wrap');
    const outClass = dir === 'next' ? 'turn-out-left' : 'turn-out-right';
    const inClass = dir === 'next' ? 'turn-in-right' : 'turn-in-left';

    // Start loading target high-res image in parallel with outgoing animation
    const imgPromise = getPageImageSrc(clamped, true);

    if (wrap) {
      wrap.classList.remove('turn-in-left', 'turn-in-right', 'turn-out-left', 'turn-out-right');
      void wrap.offsetWidth;
      wrap.classList.add(outClass);
    }

    const [src] = await Promise.all([
      imgPromise,
      new Promise((res) => setTimeout(res, 220)),
    ]);

    if (!state.spmOpen) {
      spmAnimating = false;
      return;
    }

    state.spmPage = clamped;
    syncUnderlyingFlipbook(clamped);
    updateSpmControls();

    // Preload neighbors for instant next turn
    if (state.isPdf) {
      if (clamped + 1 <= state.totalPages) renderPdfPage(clamped + 1, true);
      if (clamped - 1 >= 1) renderPdfPage(clamped - 1, true);
    }

    if (wrap) {
      if (src) {
        let img = wrap.querySelector('img');
        if (!img) {
          wrap.innerHTML = `<img src="${src}" alt="Sayfa ${clamped}" draggable="false" />`;
          img = wrap.querySelector('img');
          img.ondblclick = () => setSpmZoom(state.spmZoom > 1.2 ? 1 : 1.75);
        } else {
          img.src = src;
          img.alt = `Sayfa ${clamped}`;
        }
      }
      // Keep current zoom level so user can keep reading zoomed in across pages!
      setSpmZoom(state.spmZoom);
      wrap.classList.remove(outClass);
      void wrap.offsetWidth;
      wrap.classList.add(inClass);
      setTimeout(() => {
        wrap.classList.remove(inClass);
        spmAnimating = false;
      }, 340);
    } else {
      spmAnimating = false;
    }
  }

  async function openSinglePageModal(pageNum) {
    if (!state.magazine || state.totalPages < 1) return;
    const clamped = Math.max(1, Math.min(state.totalPages, Number(pageNum) || 1));

    // If already open, smoothly turn to requested page instead of rebuilding modal
    if (state.spmOpen) {
      return turnSinglePage(clamped);
    }

    const sourceRect = getSpreadSourceRect(clamped);
    state.spmOpen = true;
    state.spmPage = clamped;
    state.spmZoom = 1;
    spmAnimating = false;

    let modal = document.getElementById('single-page-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'single-page-modal';
      modal.className = 'single-page-modal';
      document.body.appendChild(modal);
    }

    // Grab instant preview (already-rendered flipbook image) so FLIP expand starts with ZERO delay!
    const quickSrc = state.isPdf
      ? state.pageImgCache.get(`hi_${clamped}`) || state.pageImgCache.get(String(clamped)) || ''
      : (state.magazine.pages[clamped - 1]?.imageUrl || '');

    modal.innerHTML = `
      <div class="spm-backdrop" id="spm-backdrop"></div>
      <div class="spm-topbar">
        <div style="display:flex;align-items:center;gap:12px;">
          <button type="button" class="reader-back-btn" id="spm-close-btn">${ICONS.close}<span>Çift Sayfaya Dön</span></button>
          <span class="spm-title" id="spm-title-text">Sayfa ${clamped} / ${state.totalPages}</span>
        </div>
        <div class="tb-group">
          <button type="button" class="tb-btn" id="spm-prev-btn">Önceki</button>
          <button type="button" class="tb-btn" id="spm-next-btn">Sonraki</button>
          <div class="tb-divider"></div>
          <button type="button" class="tb-btn" id="spm-zoom-out" title="Küçült">−</button>
          <span class="tb-page-indicator" id="spm-zoom-pct">100%</span>
          <button type="button" class="tb-btn" id="spm-zoom-in" title="Büyüt">+</button>
          <button type="button" class="tb-btn gold-outline" id="spm-zoom-reset">Sıfırla</button>
        </div>
      </div>

      <button type="button" class="spm-arrow left" id="spm-arrow-left" aria-label="Önceki sayfa">${ICONS.chevronLeft}</button>
      <button type="button" class="spm-arrow right" id="spm-arrow-right" aria-label="Sonraki sayfa">${ICONS.chevronRight}</button>

      <div class="spm-stage" id="spm-stage">
        <div class="spm-card-slot" id="spm-card-slot">
          <div class="spm-img-wrap" id="spm-img-wrap">
            ${quickSrc ? `<img src="${quickSrc}" alt="Sayfa ${clamped}" draggable="false" />` : `<div class="spinner" id="spm-loader"></div>`}
          </div>
        </div>
      </div>
    `;

    modal.classList.remove('hidden');
    updateSpmControls();

    // Bind controls
    document.getElementById('spm-close-btn').onclick = closeSinglePageModal;
    document.getElementById('spm-prev-btn').onclick = () => turnSinglePage(state.spmPage - 1, 'prev');
    document.getElementById('spm-next-btn').onclick = () => turnSinglePage(state.spmPage + 1, 'next');
    document.getElementById('spm-arrow-left').onclick = () => turnSinglePage(state.spmPage - 1, 'prev');
    document.getElementById('spm-arrow-right').onclick = () => turnSinglePage(state.spmPage + 1, 'next');
    document.getElementById('spm-zoom-in').onclick = () => setSpmZoom(state.spmZoom + 0.3);
    document.getElementById('spm-zoom-out').onclick = () => setSpmZoom(state.spmZoom - 0.3);
    document.getElementById('spm-zoom-reset').onclick = () => setSpmZoom(1);

    const stage = document.getElementById('spm-stage');
    stage.onclick = (e) => {
      if (e.target === stage || e.target === document.getElementById('spm-card-slot')) {
        closeSinglePageModal();
      }
    };

    // Swipe left/right inside enlarged view to turn pages without closing!
    let swipeStartX = null;
    let swipeStartY = null;
    stage.addEventListener('pointerdown', (e) => {
      if (state.spmZoom > 1.05 || e.target.closest('button')) return;
      swipeStartX = e.clientX;
      swipeStartY = e.clientY;
    });
    stage.addEventListener('pointerup', (e) => {
      if (swipeStartX === null) return;
      const dx = e.clientX - swipeStartX;
      const dy = e.clientY - swipeStartY;
      swipeStartX = null;
      swipeStartY = null;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0 && state.spmPage < state.totalPages) turnSinglePage(state.spmPage + 1, 'next');
        else if (dx > 0 && state.spmPage > 1) turnSinglePage(state.spmPage - 1, 'prev');
      }
    });

    // Ctrl + Wheel zoom inside enlarged view
    stage.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          setSpmZoom(state.spmZoom + (e.deltaY < 0 ? 0.25 : -0.25));
        }
      },
      { passive: false }
    );

    const wrap = document.getElementById('spm-img-wrap');
    const existingImg = wrap?.querySelector('img');
    if (existingImg) {
      existingImg.ondblclick = () => setSpmZoom(state.spmZoom > 1.2 ? 1 : 1.75);
    }

    // Smooth FLIP expand animation from clicked left/right page slot!
    const slot = document.getElementById('spm-card-slot');
    if (slot && sourceRect) {
      const targetRect = slot.getBoundingClientRect();
      if (targetRect.width > 0 && targetRect.height > 0) {
        const dx = (sourceRect.left + sourceRect.width / 2) - (targetRect.left + targetRect.width / 2);
        const dy = (sourceRect.top + sourceRect.height / 2) - (targetRect.top + targetRect.height / 2);
        const sx = Math.max(0.25, sourceRect.width / targetRect.width);
        const sy = Math.max(0.25, sourceRect.height / targetRect.height);
        slot.style.transition = 'none';
        slot.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
        slot.style.opacity = '0.92';
        void slot.offsetWidth;
      }
    }

    requestAnimationFrame(() => {
      modal.classList.add('is-open');
      if (slot) {
        slot.style.transition = 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease';
        slot.style.transform = 'translate(0px, 0px) scale(1, 1)';
        slot.style.opacity = '1';
      }
    });

    // Upgrade to crisp high-res image (especially for PDF.js) once/while animating
    const hiSrc = await getPageImageSrc(clamped, true);
    if (!state.spmOpen || state.spmPage !== clamped) return;

    const liveWrap = document.getElementById('spm-img-wrap');
    if (liveWrap && hiSrc) {
      const img = liveWrap.querySelector('img');
      if (img) {
        if (img.src !== hiSrc) img.src = hiSrc;
      } else {
        liveWrap.innerHTML = `<img src="${hiSrc}" alt="Sayfa ${clamped}" draggable="false" />`;
        const newImg = liveWrap.querySelector('img');
        newImg.ondblclick = () => setSpmZoom(state.spmZoom > 1.2 ? 1 : 1.75);
      }
    }

    // Preload next & previous PDF pages in high-res so flipping feels instant
    if (state.isPdf) {
      if (clamped + 1 <= state.totalPages) renderPdfPage(clamped + 1, true);
      if (clamped - 1 >= 1) renderPdfPage(clamped - 1, true);
    }
  }

  function setSpmZoom(val) {
    state.spmZoom = Number(Math.max(1, Math.min(3, val)).toFixed(2));
    const wrap = document.getElementById('spm-img-wrap');
    const lbl = document.getElementById('spm-zoom-pct');
    if (lbl) lbl.textContent = `${Math.round(state.spmZoom * 100)}%`;
    if (wrap) {
      const img = wrap.querySelector('img');
      if (state.spmZoom > 1.01) {
        wrap.classList.add('zoomed');
        if (img) img.style.width = `${Math.round(state.spmZoom * 68)}vw`;
      } else {
        wrap.classList.remove('zoomed');
        if (img) img.style.width = '';
      }
    }
  }

  function closeSinglePageModal() {
    if (!state.spmOpen) return;
    const modal = document.getElementById('single-page-modal');
    if (!modal || modal.classList.contains('hidden')) {
      state.spmOpen = false;
      return;
    }

    const closingPage = state.spmPage;
    state.spmOpen = false;
    spmAnimating = false;
    const slot = document.getElementById('spm-card-slot');
    const targetRect = getSpreadSourceRect(closingPage);

    modal.classList.remove('is-open');

    if (slot && targetRect && state.spmZoom <= 1.05) {
      const curRect = slot.getBoundingClientRect();
      if (curRect.width > 0 && curRect.height > 0) {
        const dx = (targetRect.left + targetRect.width / 2) - (curRect.left + curRect.width / 2);
        const dy = (targetRect.top + targetRect.height / 2) - (curRect.top + curRect.height / 2);
        const sx = Math.max(0.25, targetRect.width / curRect.width);
        const sy = Math.max(0.25, targetRect.height / curRect.height);
        slot.style.transition = 'transform 0.34s cubic-bezier(0.32, 0, 0.24, 1), opacity 0.28s ease';
        slot.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
        slot.style.opacity = '0.2';
      }
    }

    setTimeout(() => {
      if (state.spmOpen) return;
      modal.classList.add('hidden');
      modal.innerHTML = '';
    }, 340);
  }

  // ==================== BUILD STPAGEFLIP ====================
  function computeBookSize() {
    const stage = document.getElementById('reader-stage');
    const stageW = stage ? stage.clientWidth : window.innerWidth;
    const stageH = stage ? stage.clientHeight : window.innerHeight - 130;
    const compact = stageW < 860;

    const padX = compact ? 36 : 156;
    const padY = compact ? 28 : 42;
    const availW = Math.max(240, stageW - padX);
    const availH = Math.max(300, stageH - padY);

    let pageH = availH;
    let pageW = pageH * state.aspectRatio;
    const maxW = compact ? availW : availW / 2;
    if (pageW > maxW) {
      pageW = maxW;
      pageH = pageW / state.aspectRatio;
    }

    return {
      width: Math.max(200, Math.round(pageW)),
      height: Math.max(280, Math.round(pageH)),
      compact,
    };
  }

  function mountFlipbook(preservePage) {
    const host = document.getElementById('reader-book-host');
    if (!host || !state.totalPages || !window.St || !window.St.PageFlip) return;

    const startIndex = Math.max(0, Math.min(state.totalPages - 1, (preservePage || state.currentPage) - 1));
    destroyFlip();
    host.innerHTML = '';

    const { width, height, compact } = computeBookSize();
    state.orientation = compact ? 'portrait' : 'landscape';

    const bookWrap = document.createElement('div');
    bookWrap.className = 'reader-book-shadow';
    host.appendChild(bookWrap);

    const nodes = [];
    for (let i = 0; i < state.totalPages; i++) {
      const pageNum = i + 1;
      const isCover = pageNum === 1 || (pageNum === state.totalPages && state.totalPages > 1);
      const el = document.createElement('div');
      el.className = `tfl-page ${isCover ? 'tfl-page--cover' : ''}`;
      el.setAttribute('data-density', isCover ? 'hard' : 'soft');

      const img = document.createElement('img');
      img.setAttribute('data-page-img', String(pageNum));
      img.alt = `${state.magazine.title} - Sayfa ${pageNum}`;
      img.draggable = false;

      if (state.isPdf) {
        const cached = state.pageImgCache.get(String(pageNum));
        if (cached) {
          img.src = cached;
          img.style.opacity = '1';
        } else {
          img.style.opacity = '0';
          img.style.transition = 'opacity 0.25s ease';
          const loader = document.createElement('div');
          loader.setAttribute('data-page-loader', '1');
          loader.style.cssText =
            'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:#FCFBF8;color:#0B1F3A;';
          loader.innerHTML = `<div class="spinner dark"></div><span style="font-size:11px;font-weight:800;letter-spacing:0.1em;">SAYFA ${pageNum}</span>`;
          el.appendChild(loader);
        }
      } else {
        const pageObj = state.magazine.pages[i];
        img.src = pageObj ? pageObj.imageUrl : '';
      }

      el.appendChild(img);
      bookWrap.appendChild(el);
      nodes.push(el);
    }

    state.pageNodes = nodes;

    const pf = new window.St.PageFlip(bookWrap, {
      width,
      height,
      size: 'fixed',
      minWidth: 200,
      maxWidth: 980,
      minHeight: 280,
      maxHeight: 1320,
      drawShadow: true,
      maxShadowOpacity: 0.55,
      flippingTime: 780,
      showCover: true,
      mobileScrollSupport: false,
      usePortrait: compact,
      startPage: startIndex,
      autoSize: true,
      clickEventForward: false,
      useMouseEvents: true,
      swipeDistance: 28,
      showPageCorners: true,
      disableFlipByClick: true, // Quick clicks handled cleanly by our left/right page zones!
    });

    pf.loadFromHTML(nodes);

    pf.on('flip', (e) => {
      state.currentPage = e.data + 1;
      updateToolbarUI();
      if (state.isPdf) prefetchAround(state.currentPage);
    });

    pf.on('changeOrientation', (e) => {
      state.orientation = e.data;
      updateToolbarUI();
    });

    state.flipInstance = pf;
    updateToolbarUI();

    if (state.isPdf) prefetchAround(startIndex + 1);
  }

  function renderThumbnailsBar() {
    const wrap = document.getElementById('reader-thumbs');
    const track = document.getElementById('reader-thumbs-track');
    if (!wrap || !track) return;

    wrap.classList.toggle('hidden', !state.showThumbs);
    if (!state.showThumbs) return;

    track.innerHTML = Array.from({ length: state.totalPages }, (_, i) => {
      const p = i + 1;
      let thumbSrc = '';
      if (state.isPdf) {
        thumbSrc = state.thumbCache.get(p) || '';
      } else {
        const obj = state.magazine.pages[i];
        thumbSrc = obj ? obj.thumbUrl || obj.imageUrl : '';
      }
      const label = p === 1 ? 'Kapak' : p === state.totalPages && state.totalPages > 1 ? `${p} (Arka)` : `${p}`;
      return `
        <button type="button" class="thumb-btn" data-page="${p}">
          <div class="thumb-box">${thumbSrc ? `<img src="${thumbSrc}" alt="Sayfa ${p}" loading="lazy" />` : p}</div>
          <span>${label}</span>
        </button>
      `;
    }).join('');

    track.querySelectorAll('.thumb-btn').forEach((btn) => {
      const p = Number(btn.dataset.page);
      btn.onclick = () => {
        if (state.flipInstance) {
          state.flipInstance.turnToPage(p - 1);
          state.currentPage = p;
          updateToolbarUI();
          if (state.isPdf) prefetchAround(p);
        }
      };
      if (state.isPdf && !state.thumbCache.has(p)) {
        ensureThumb(p);
      }
    });

    updateToolbarUI();
  }

  // Non-blocking smart click vs drag detection:
  // - Quick click on LEFT page => opens LEFT page enlarged (in zoom mode) or flips prev (in flip mode)
  // - Quick click on RIGHT page => opens RIGHT page enlarged (in zoom mode) or flips next (in flip mode)
  // - Dragging any corner/page => StPageFlip performs silky 3D curl animation unobstructed!
  function bindBookClickAndPills() {
    const zoomWrap = document.getElementById('reader-zoom-wrap');
    const hz = document.getElementById('reader-hotzones-layer');
    if (!zoomWrap || !hz) return;

    // Pill button direct clicks (always immediately trigger left/right action)
    ['.left-zone', '.right-zone', '.center-single'].forEach((sel) => {
      const zone = hz.querySelector(sel);
      const pill = zone?.querySelector('.hotzone-pill');
      if (!pill) return;
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        const pageNum = Number(zone.dataset.page);
        if (state.clickMode === 'zoom') {
          openSinglePageModal(pageNum);
        } else if (sel === '.left-zone') {
          state.flipInstance?.flipPrev('bottom');
        } else {
          state.flipInstance?.flipNext('bottom');
        }
      });
    });

    // Non-blocking pointer tracking on book host
    let downX = 0;
    let downY = 0;
    let downTime = 0;

    zoomWrap.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.hotzone-pill')) return;
      downX = e.clientX;
      downY = e.clientY;
      downTime = Date.now();
    });

    zoomWrap.addEventListener('pointerup', (e) => {
      if (e.target.closest('.hotzone-pill')) return;
      if (state.zoom > 1.02) return;
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      const elapsed = Date.now() - downTime;
      if (moved > 8 || elapsed > 340) return; // User dragged to curl/flip page!

      const rect = zoomWrap.getBoundingClientRect();
      const clickedLeft = e.clientX < rect.left + rect.width / 2;
      const { left, right } = getSpreadPages(state.currentPage);

      if (left && right) {
        if (state.clickMode === 'zoom') {
          openSinglePageModal(clickedLeft ? left : right);
        } else if (clickedLeft) {
          state.flipInstance?.flipPrev('bottom');
        } else {
          state.flipInstance?.flipNext('bottom');
        }
      } else {
        const single = right || left || 1;
        if (state.clickMode === 'zoom') {
          openSinglePageModal(single);
        } else if (single === 1 || !clickedLeft) {
          state.flipInstance?.flipNext('bottom');
        } else {
          state.flipInstance?.flipPrev('bottom');
        }
      }
    });

    zoomWrap.addEventListener('dblclick', (e) => {
      if (e.target.closest('.hotzone-pill')) return;
      const rect = zoomWrap.getBoundingClientRect();
      const clickedLeft = e.clientX < rect.left + rect.width / 2;
      const { left, right } = getSpreadPages(state.currentPage);
      openSinglePageModal(left && right ? (clickedLeft ? left : right) : right || left || 1);
    });
  }

  async function openReader(magazineId) {
    const mag = await window.TFLStore.getMagazineById(magazineId);
    if (!mag) {
      showToast('Dergi bulunamadı.', 'error');
      return;
    }

    window.TFLStore.incrementViews(mag.id).catch(() => {});
    ensurePdfWorkerConfigured();
    cleanupObjectUrls();
    destroyFlip();

    state.magazine = mag;
    state.isPdf = mag.sourceType === 'pdf' && Boolean(mag.pdfKey);
    state.totalPages = state.isPdf ? mag.pageCount || 0 : (mag.pages || []).length;
    state.aspectRatio = 0.707;
    state.currentPage = 1;
    state.zoom = 1;
    state.pan = { x: 0, y: 0 };
    state.showThumbs = false;

    document.title = `${mag.title} | TFL E-DERGİ`;
    document.body.style.overflow = 'hidden';

    const overlay = document.getElementById('reader-overlay');
    overlay.innerHTML = `
      <header class="reader-topbar">
        <button type="button" class="reader-back-btn" id="reader-close-btn">← Arşive Dön</button>
        <div class="reader-title-box">
          <h2>${escapeHtml(mag.title)}</h2>
          <div class="reader-title-meta">
            ${mag.issueNumber ? `<span class="gold">${escapeHtml(mag.issueNumber)}</span> · ` : ''}
            ${escapeHtml(formatDateTR(mag.publishDate))} ·
            ${state.isPdf ? 'PDF Yayın' : `${state.totalPages} sayfa`}
          </div>
        </div>
        <button type="button" class="tb-btn gold-outline" id="reader-click-mode-btn" title="Tıklama davranışını değiştir">
          ${ICONS.zoomIn} <span>Tıkla: Sayfayı Büyüt</span>
        </button>
      </header>

      <div class="reader-stage" id="reader-stage">
        <div id="reader-loading" style="display:flex;flex-direction:column;align-items:center;gap:12px;">
          <div class="spinner"></div>
          <span style="font-size:13px;color:#CBD5E1;">${state.isPdf ? 'PDF sayfaları hazırlanıyor...' : 'Dergi açılıyor...'}</span>
        </div>

        <button type="button" class="reader-arrow left hidden" id="reader-arrow-left" aria-label="Önceki sayfa">‹</button>

        <div class="reader-zoom-wrap hidden" id="reader-zoom-wrap">
          <div id="reader-book-host"></div>
          <div id="reader-hotzones-layer">
            <div class="spread-hotzone left-zone hidden"><span class="hotzone-pill"></span></div>
            <div class="spread-hotzone right-zone hidden"><span class="hotzone-pill"></span></div>
            <div class="spread-hotzone center-single hidden"><span class="hotzone-pill"></span></div>
          </div>
        </div>

        <div class="reader-pan-overlay hidden" id="reader-pan-overlay"></div>
        <button type="button" class="reader-arrow right hidden" id="reader-arrow-right" aria-label="Sonraki sayfa">›</button>
        <div class="reader-hint hidden" id="reader-hint"></div>
      </div>

      <div class="reader-thumbs hidden" id="reader-thumbs">
        <div class="reader-thumbs-head">
          <span id="reader-thumbs-title">Sayfa Önizlemeleri</span>
          <button type="button" class="tb-btn" id="reader-thumbs-close" aria-label="Önizlemeleri kapat">${ICONS.close}</button>
        </div>
        <div class="reader-thumbs-track" id="reader-thumbs-track"></div>
      </div>

      <footer class="reader-toolbar">
        <div class="tb-group">
          <button type="button" class="tb-btn" id="reader-btn-first" title="Kapak">«</button>
          <button type="button" class="tb-btn" id="reader-btn-prev" title="Önceki">‹</button>
          <span class="tb-page-indicator" id="reader-spread-label">1 / ${state.totalPages}</span>
          <button type="button" class="tb-btn" id="reader-btn-next" title="Sonraki">›</button>
          <button type="button" class="tb-btn" id="reader-btn-last" title="Son sayfa">»</button>
        </div>

        <form class="jump-form" id="reader-jump-form">
          <label for="reader-jump-input">Sayfaya git:</label>
          <input type="number" id="reader-jump-input" class="jump-input" min="1" value="1" />
          <button type="submit" class="jump-submit">Git</button>
        </form>

        <div class="tb-group">
          <button type="button" class="tb-btn" id="reader-zoom-out" title="Uzaklaştır">−</button>
          <span class="tb-page-indicator" id="reader-zoom-pct" style="background:transparent;color:#E2E8F0;padding:4px 6px;">100%</span>
          <button type="button" class="tb-btn" id="reader-zoom-in" title="Yakınlaştır / Sayfayı Büyüt">+</button>
          <button type="button" class="tb-btn hidden" id="reader-zoom-reset" title="Sıfırla">↺</button>
          <div class="tb-divider"></div>
          <button type="button" class="tb-btn" id="reader-thumbs-toggle">${ICONS.grid} <span>Önizlemeler</span></button>
          ${mag.pdfFilePath ? `<a class="tb-btn" href="${escapeHtml(mag.pdfFilePath)}" download="${escapeHtml(mag.pdfOriginalName || 'dergi.pdf')}" title="PDF İndir">${ICONS.download}</a>` : ''}
          <button type="button" class="tb-btn" id="reader-fs-btn" title="Tam ekran">${ICONS.fullscreen}</button>
        </div>
      </footer>
    `;

    overlay.classList.remove('hidden');

    // Bind controls
    document.getElementById('reader-close-btn').onclick = closeReader;
    document.getElementById('reader-btn-first').onclick = () => {
      state.flipInstance?.turnToPage(0);
      state.currentPage = 1;
      updateToolbarUI();
    };
    document.getElementById('reader-btn-last').onclick = () => {
      state.flipInstance?.turnToPage(state.totalPages - 1);
      state.currentPage = state.totalPages;
      updateToolbarUI();
    };
    document.getElementById('reader-btn-prev').onclick = () => state.flipInstance?.flipPrev('bottom');
    document.getElementById('reader-btn-next').onclick = () => state.flipInstance?.flipNext('bottom');
    document.getElementById('reader-arrow-left').onclick = () => state.flipInstance?.flipPrev('bottom');
    document.getElementById('reader-arrow-right').onclick = () => state.flipInstance?.flipNext('bottom');

    document.getElementById('reader-click-mode-btn').onclick = () => {
      state.clickMode = state.clickMode === 'zoom' ? 'flip' : 'zoom';
      updateToolbarUI();
      showToast(
        state.clickMode === 'zoom'
          ? 'Tıklama modu: Sol/sağ sayfaya tıklayınca o sayfa büyütülerek açılır.'
          : 'Tıklama modu: Sol/sağ sayfaya tıklayınca sayfa çevrilir.',
        'info',
        2600
      );
    };

    document.getElementById('reader-jump-form').onsubmit = (e) => {
      e.preventDefault();
      const val = parseInt(document.getElementById('reader-jump-input').value, 10);
      if (!Number.isNaN(val)) {
        const clamped = Math.max(1, Math.min(state.totalPages, val));
        state.flipInstance?.turnToPage(clamped - 1);
        state.currentPage = clamped;
        updateToolbarUI();
        if (state.isPdf) prefetchAround(clamped);
      }
    };

    document.getElementById('reader-zoom-in').onclick = () => setZoom(state.zoom + 0.25);
    document.getElementById('reader-zoom-out').onclick = () => setZoom(state.zoom - 0.25);
    document.getElementById('reader-zoom-reset').onclick = () => setZoom(1);

    document.getElementById('reader-thumbs-toggle').onclick = () => {
      state.showThumbs = !state.showThumbs;
      document.getElementById('reader-thumbs-toggle').classList.toggle('active', state.showThumbs);
      renderThumbnailsBar();
    };
    document.getElementById('reader-thumbs-close').onclick = () => {
      state.showThumbs = false;
      document.getElementById('reader-thumbs-toggle').classList.remove('active');
      renderThumbnailsBar();
    };

    document.getElementById('reader-fs-btn').onclick = () => {
      if (!document.fullscreenElement) {
        overlay.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    };

    // Wheel zoom (Ctrl+Wheel or direct wheel when zoomed)
    document.getElementById('reader-stage').addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          setZoom(state.zoom + (e.deltaY < 0 ? 0.2 : -0.2));
        }
      },
      { passive: false }
    );

    // Panning when zoomed > 100%
    const panOverlay = document.getElementById('reader-pan-overlay');
    let panDrag = null;
    panOverlay.addEventListener('pointerdown', (e) => {
      panDrag = { sx: e.clientX, sy: e.clientY, ox: state.pan.x, oy: state.pan.y };
      panOverlay.setPointerCapture?.(e.pointerId);
    });
    panOverlay.addEventListener('pointermove', (e) => {
      if (!panDrag) return;
      state.pan = { x: panDrag.ox + (e.clientX - panDrag.sx), y: panDrag.oy + (e.clientY - panDrag.sy) };
      const wrap = document.getElementById('reader-zoom-wrap');
      if (wrap) wrap.style.transform = `translate(${state.pan.x}px, ${state.pan.y}px) scale(${state.zoom})`;
    });
    panOverlay.addEventListener('pointerup', () => { panDrag = null; });
    panOverlay.addEventListener('pointercancel', () => { panDrag = null; });

    // Bind non-blocking Left / Right / Single click-to-open-big & corner pill buttons
    bindBookClickAndPills();

    // Load PDF or Images
    const loader = document.getElementById('reader-loading');
    try {
      if (state.isPdf) {
        const bytes = await window.TFLStore.getPdfBinary(mag.pdfKey);
        if (!bytes) throw new Error('PDF verisi bulunamadı.');
        const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
        state.pdfDoc = pdf;
        state.totalPages = pdf.numPages;
        const first = await pdf.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        if (vp.height > 0) state.aspectRatio = Number((vp.width / vp.height).toFixed(4));
      } else if (mag.pages && mag.pages.length > 0 && mag.pages[0].width && mag.pages[0].height) {
        state.aspectRatio = Number((mag.pages[0].width / mag.pages[0].height).toFixed(4));
      }

      if (loader) loader.classList.add('hidden');

      if (state.totalPages === 0) {
        const stage = document.getElementById('reader-stage');
        stage.innerHTML = `<div style="text-align:center;max-width:400px;background:rgba(255,255,255,0.06);padding:32px;border-radius:18px;border:1px solid rgba(255,255,255,0.14);">
          <h3 style="font-family:var(--font-serif);margin:0 0 8px;">Henüz sayfa eklenmemiş</h3>
          <p style="font-size:13px;color:#CBD5E1;margin:0;">Bu dergiye yönetim panelinden PDF veya sayfa görselleri yükleyebilirsiniz.</p>
        </div>`;
        return;
      }

      document.getElementById('reader-zoom-wrap').classList.remove('hidden');
      document.getElementById('reader-arrow-left').classList.remove('hidden');
      document.getElementById('reader-arrow-right').classList.remove('hidden');
      document.getElementById('reader-jump-input').max = String(state.totalPages);
      const tTitle = document.getElementById('reader-thumbs-title');
      if (tTitle) tTitle.textContent = `Sayfa Önizlemeleri (${state.totalPages} sayfa)`;

      mountFlipbook(1);
    } catch (err) {
      console.error(err);
      if (loader) {
        loader.innerHTML = `<p style="color:#FDA4AF;font-weight:700;text-align:center;max-width:420px;">Dergi yüklenemedi: ${escapeHtml(err.message)}</p>`;
      }
    }
  }

  // Global keyboard & resize handling for reader
  window.addEventListener('keydown', (e) => {
    if (!state.magazine) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

    if (state.spmOpen) {
      if (e.key === 'Escape') closeSinglePageModal();
      else if (e.key === 'ArrowRight' && state.spmPage < state.totalPages) turnSinglePage(state.spmPage + 1, 'next');
      else if (e.key === 'ArrowLeft' && state.spmPage > 1) turnSinglePage(state.spmPage - 1, 'prev');
      else if (e.key === '+' || e.key === '=') setSpmZoom(state.spmZoom + 0.3);
      else if (e.key === '-') setSpmZoom(state.spmZoom - 0.3);
      else if (e.key === '0') setSpmZoom(1);
      return;
    }

    if (e.key === 'Escape') closeReader();
    else if (e.key === 'ArrowRight') state.flipInstance?.flipNext('bottom');
    else if (e.key === 'ArrowLeft') state.flipInstance?.flipPrev('bottom');
    else if (e.key === '+' || e.key === '=') setZoom(state.zoom + 0.25);
    else if (e.key === '-') setZoom(state.zoom - 0.25);
    else if (e.key === '0') setZoom(1);
  });

  window.addEventListener('resize', () => {
    if (!state.magazine || state.totalPages === 0) return;
    clearTimeout(state.resizeTimer);
    state.resizeTimer = setTimeout(() => {
      mountFlipbook(state.currentPage);
    }, 220);
  });

  window.TFLReader = { openReader, closeReader };
})();

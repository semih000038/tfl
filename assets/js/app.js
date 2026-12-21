/* ============================================================
   TFL E-DERGİ | Ana Sayfa Kontrolcüsü (app.js)
   - Tüm dergilerin listelenmesi
   - Canlı arama, kategori filtreleme ve Türkçe alfabetik (A→Z / Z→A) sıralama
   - Gizli admin paneline ait HİÇBİR görünür buton/link içermez!
   ============================================================ */

(function () {
  'use strict';

  const { naturalCompare, formatDateTR, escapeHtml } = window.TFLUtils;

  const state = {
    magazines: [],
    categories: [],
    search: '',
    selectedCategory: 'all',
    sort: 'date_desc',
  };

  async function refreshHome() {
    state.magazines = (await window.TFLStore.getAllMagazines()).filter((m) => m.isPublished !== false);
    state.categories = await window.TFLStore.getCategories();
    renderHeroStatsAndFeatured();
    renderCategories();
    renderGrid();
  }

  function renderHeroStatsAndFeatured() {
    const totalMagEl = document.getElementById('stat-total-mags');
    const totalPagesEl = document.getElementById('stat-total-pages');
    if (totalMagEl) totalMagEl.textContent = String(state.magazines.length);
    if (totalPagesEl) {
      totalPagesEl.textContent = String(state.magazines.reduce((a, m) => a + (m.pageCount || 0), 0));
    }

    const sortedByDate = [...state.magazines].sort((a, b) =>
      (b.publishDate || '').localeCompare(a.publishDate || '')
    );
    const featured = sortedByDate[0];

    const heroReadBtn = document.getElementById('hero-latest-btn');
    const heroCoverWrap = document.getElementById('hero-cover-wrap');

    if (featured) {
      if (heroReadBtn) {
        heroReadBtn.classList.remove('hidden');
        heroReadBtn.onclick = () => window.TFLReader.openReader(featured.id);
      }
      if (heroCoverWrap) {
        heroCoverWrap.innerHTML = `
          <div class="hero-cover-glow"></div>
          <button type="button" class="hero-cover-card" id="hero-cover-btn" aria-label="${escapeHtml(featured.title)} oku">
            <img src="${escapeHtml(featured.coverImage)}" alt="${escapeHtml(featured.title)}" />
            <span class="hero-cover-tag">Öne Çıkan Sayı</span>
          </button>
        `;
        document.getElementById('hero-cover-btn').onclick = () => window.TFLReader.openReader(featured.id);
      }
    } else {
      if (heroReadBtn) heroReadBtn.classList.add('hidden');
      if (heroCoverWrap) heroCoverWrap.innerHTML = '';
    }
  }

  function renderCategories() {
    const wrap = document.getElementById('category-pills');
    if (!wrap) return;

    const counts = {};
    state.magazines.forEach((m) => {
      const c = m.category || 'Genel';
      counts[c] = (counts[c] || 0) + 1;
    });

    const buttons = [
      `<button type="button" class="pill ${state.selectedCategory === 'all' ? 'active' : ''}" data-cat="all">Tümü (${state.magazines.length})</button>`,
      ...state.categories.map((cat) => {
        const cnt = counts[cat] || 0;
        const active = state.selectedCategory === cat;
        return `<button type="button" class="pill ${active ? 'active-bordo' : ''}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}${cnt > 0 ? ` (${cnt})` : ''}</button>`;
      }),
    ];

    wrap.innerHTML = buttons.join('');
    wrap.querySelectorAll('.pill').forEach((btn) => {
      btn.onclick = () => {
        state.selectedCategory = btn.dataset.cat;
        renderCategories();
        renderGrid();
      };
    });
  }

  function getFilteredMagazines() {
    let list = [...state.magazines];

    if (state.selectedCategory !== 'all') {
      list = list.filter((m) => (m.category || 'Genel') === state.selectedCategory);
    }

    if (state.search.trim()) {
      const q = state.search.trim().toLocaleLowerCase('tr');
      list = list.filter((m) =>
        `${m.title} ${m.description} ${m.category} ${m.issueNumber}`.toLocaleLowerCase('tr').includes(q)
      );
    }

    switch (state.sort) {
      case 'title_asc':
        list.sort((a, b) => naturalCompare(a.title, b.title));
        break;
      case 'title_desc':
        list.sort((a, b) => naturalCompare(b.title, a.title));
        break;
      case 'date_asc':
        list.sort((a, b) => (a.publishDate || '').localeCompare(b.publishDate || ''));
        break;
      case 'views_desc':
        list.sort((a, b) => (b.views || 0) - (a.views || 0));
        break;
      case 'date_desc':
      default:
        list.sort((a, b) => (b.publishDate || '').localeCompare(a.publishDate || ''));
        break;
    }

    return list;
  }

  function renderGrid() {
    const grid = document.getElementById('mag-grid');
    if (!grid) return;
    const list = getFilteredMagazines();

    if (list.length === 0) {
      grid.className = '';
      grid.innerHTML = `
        <div class="empty-state">
          <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="margin:0 auto;" aria-hidden="true">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
          </svg>
          <h3>Aradığınız kriterlere uygun dergi bulunamadı</h3>
          <p>Farklı bir arama kelimesi deneyebilir veya filtreleri temizleyebilirsiniz.</p>
          <button type="button" class="btn btn-navy btn-sm" id="clear-filters-btn" style="margin-top:16px;">Filtreleri Temizle</button>
        </div>
      `;
      document.getElementById('clear-filters-btn').onclick = () => {
        state.search = '';
        state.selectedCategory = 'all';
        ['global-search', 'mobile-search'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.value = '';
        });
        renderCategories();
        renderGrid();
      };
      return;
    }

    grid.className = 'mag-grid';
    grid.innerHTML = list
      .map(
        (m) => `
      <button type="button" class="mag-card" data-open-mag="${escapeHtml(m.id)}">
        <div class="mag-card-stage">
          <div class="mag-badges">
            ${m.issueNumber ? `<span class="badge badge-navy">${escapeHtml(m.issueNumber)}</span>` : ''}
            ${m.sourceType === 'pdf' ? `<span class="badge badge-bordo">PDF</span>` : ''}
          </div>
          <div class="mag-cover-3d">
            <img src="${escapeHtml(m.coverImage)}" alt="${escapeHtml(m.title)} kapağı" loading="lazy" />
          </div>
        </div>
        <div class="mag-card-body">
          <div class="mag-meta-top">
            <span class="mag-cat-tag">${escapeHtml(m.category || 'Genel')}</span>
            <span class="mag-date">${escapeHtml(formatDateTR(m.publishDate))}</span>
          </div>
          <h3 class="mag-card-title">${escapeHtml(m.title)}</h3>
          <p class="mag-card-desc">${escapeHtml(m.description || 'Tomarza Fen Lisesi dijital yayın arşivinden özel sayı.')}</p>
          <div class="mag-card-footer">
            <span>${m.pageCount || 0} sayfa · ${m.views || 0} okunma</span>
            <span class="mag-read-cta">Oku →</span>
          </div>
        </div>
      </button>
    `
      )
      .join('');

    grid.querySelectorAll('[data-open-mag]').forEach((btn) => {
      btn.onclick = () => window.TFLReader.openReader(btn.dataset.openMag);
    });
  }

  function init() {
    // Wire search inputs
    ['global-search', 'mobile-search'].forEach((id) => {
      const inp = document.getElementById(id);
      if (!inp) return;
      inp.addEventListener('input', (e) => {
        state.search = e.target.value;
        ['global-search', 'mobile-search'].forEach((otherId) => {
          const o = document.getElementById(otherId);
          if (o && o !== inp) o.value = state.search;
        });
        renderGrid();
      });
    });

    // Wire sort dropdown (Alfabetik A→Z / Z→A dahil)
    const sortSel = document.getElementById('magazine-sort');
    if (sortSel) {
      sortSel.addEventListener('change', (e) => {
        state.sort = e.target.value;
        renderGrid();
      });
    }

    // Wire mobile drawer
    const menuBtn = document.getElementById('mobile-menu-btn');
    const drawer = document.getElementById('mobile-drawer');
    if (menuBtn && drawer) {
      menuBtn.onclick = () => drawer.classList.toggle('open');
      drawer.querySelectorAll('a').forEach((a) => {
        a.onclick = () => drawer.classList.remove('open');
      });
    }

    // Footer year
    const yEl = document.getElementById('footer-year');
    if (yEl) yEl.textContent = String(new Date().getFullYear());

    // Bind hidden admin triggers (Ctrl+Shift+A, Alt+A, #yonetim, 5x logo click)
    window.TFLAdmin.bindSecretTriggers();

    // Load data from IndexedDB & render
    refreshHome().catch((err) => {
      console.error('Başlatma hatası:', err);
    });
  }

  window.TFLApp = { refreshHome };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

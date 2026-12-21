/* ============================================================
   TFL E-DERGİ | GİZLİ Yönetim Paneli (admin.js)
   - Ana sitede HİÇBİR yerde görünür admin butonu/linki YOKTUR!
   - Gizli erişim yolları:
       1) Klavye kısayolu: Ctrl + Shift + A  (veya Alt + A)
       2) URL adresi sonu: #yonetim  (veya #admin)
       3) Mobil/tablet için: TFL E-DERGİ logosuna hızlıca 5 kez tıklama
   - Giriş: KULLANICI ADI + ŞİFRE (varsayılan: admin / TFL2026!)
   - Gerçek PDF yükleme (PDF.js ile otomatik sayfa sayısı algılama)
   - Çoklu görsel yükleme (Doğal alfabetik sıralama: sayfa-1, sayfa-2... sayfa-10)
   - Sürükle-bırak sayfa sıralama, otomatik sıralama, kapak seçme, silme
   ============================================================ */

(function () {
  'use strict';

  const {
    naturalCompare,
    naturalSortBy,
    formatDateTR,
    escapeHtml,
    slugifyTR,
    optimizeImageFile,
    fileToArrayBuffer,
    showToast,
  } = window.TFLUtils;

  const SESSION_KEY = 'tfl_edergi_admin_logged_in';
  let currentView = 'dashboard'; // 'dashboard' | 'editor'
  let editingId = null;
  let editorDraft = null;
  let editorPages = [];
  let editorUploadTab = 'images';
  let pendingPdfData = null; // { buffer, name, pageCount }
  let adminSearch = '';
  let adminSort = 'created_desc';

  function isLoggedIn() {
    try { return sessionStorage.getItem(SESSION_KEY) === '1'; } catch { return false; }
  }

  function setLoggedIn(val) {
    try {
      if (val) sessionStorage.setItem(SESSION_KEY, '1');
      else sessionStorage.removeItem(SESSION_KEY);
    } catch {}
  }

  function openSecretAdmin() {
    if (isLoggedIn()) {
      openAdminShell('dashboard');
    } else {
      openLoginModal();
    }
  }

  function closeAdminAll() {
    const login = document.getElementById('admin-login-modal');
    if (login) { login.classList.add('hidden'); login.innerHTML = ''; }
    const shell = document.getElementById('admin-shell');
    if (shell) { shell.classList.add('hidden'); shell.innerHTML = ''; }
    document.body.style.overflow = '';
    if (['#yonetim', '#admin', '#gizli-panel'].includes(window.location.hash.toLowerCase())) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    window.TFLApp?.refreshHome?.();
  }

  // ==================== LOGIN MODAL (USERNAME + PASSWORD) ====================
  function openLoginModal() {
    const modal = document.getElementById('admin-login-modal');
    if (!modal) return;
    document.body.style.overflow = 'hidden';

    modal.innerHTML = `
      <div class="login-card">
        <div class="top-stripe"></div>
        <div class="login-body">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;">
            <div>
              <h2 style="margin:0;font-family:var(--font-serif);font-size:22px;color:var(--navy-900);">Yönetim Girişi</h2>
              <p style="margin:4px 0 0;font-size:12px;color:#64748B;">TFL E-DERGİ Gizli Yönetim Paneli</p>
            </div>
            <button type="button" id="login-close-btn" class="tile-icon-btn" style="font-size:16px;" aria-label="Kapat">Kapat</button>
          </div>
          <div id="login-error" class="alert-error hidden"></div>
          <form id="admin-login-form">
            <div class="form-group">
              <label class="form-label" for="admin-username">Kullanıcı Adı</label>
              <input id="admin-username" type="text" class="form-control" placeholder="Kullanıcı adınız" autocomplete="username" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="admin-password">Şifre</label>
              <input id="admin-password" type="password" class="form-control" placeholder="••••••••" autocomplete="current-password" required />
            </div>
            <button type="submit" class="btn btn-navy" style="width:100%;margin-top:6px;">Giriş Yap</button>
          </form>
        </div>
      </div>
    `;

    modal.classList.remove('hidden');
    document.getElementById('login-close-btn').onclick = closeAdminAll;
    modal.onclick = (e) => { if (e.target === modal) closeAdminAll(); };

    const uInput = document.getElementById('admin-username');
    setTimeout(() => uInput.focus(), 60);

    document.getElementById('admin-login-form').onsubmit = async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('login-error');
      errBox.classList.add('hidden');
      const username = document.getElementById('admin-username').value.trim();
      const password = document.getElementById('admin-password').value;

      const ok = await window.TFLStore.verifyAdminCredentials(username, password);
      if (!ok) {
        errBox.textContent = 'Kullanıcı adı veya şifre hatalı.';
        errBox.classList.remove('hidden');
        return;
      }
      setLoggedIn(true);
      modal.classList.add('hidden');
      modal.innerHTML = '';
      showToast('Yönetim paneline hoş geldiniz.');
      openAdminShell('dashboard');
    };
  }

  // ==================== ADMIN SHELL ====================
  async function openAdminShell(view = 'dashboard', magId = null) {
    currentView = view;
    editingId = magId;
    document.body.style.overflow = 'hidden';

    const auth = await window.TFLStore.getAdminAuth();
    const shell = document.getElementById('admin-shell');
    shell.innerHTML = `
      <aside class="admin-sidebar">
        <div class="admin-sb-head">
          <div style="font-family:var(--font-serif);font-weight:800;font-size:19px;color:#fff;">
            TFL <span style="color:var(--gold-400);">E-DERGİ</span>
          </div>
          <div style="font-size:9px;letter-spacing:0.2em;text-transform:uppercase;color:#CBD5E1;margin-top:3px;">Tomarza Fen Lisesi</div>
          <span class="admin-sb-badge">Gizli Yönetim Paneli</span>
        </div>
        <nav class="admin-nav">
          <button type="button" class="admin-nav-btn ${view === 'dashboard' ? 'active' : ''}" id="adm-nav-dash">Genel Bakış</button>
          <button type="button" class="admin-nav-btn ${view === 'editor' && !magId ? 'active' : ''}" id="adm-nav-new">Yeni Dergi Ekle</button>
          <button type="button" class="admin-nav-btn" id="adm-nav-account">Kullanıcı / Şifre</button>
          <button type="button" class="admin-nav-btn" id="adm-nav-site">Siteye Dön</button>
        </nav>
        <div class="admin-sb-foot">
          <div class="admin-user-card">
            <strong>${escapeHtml(auth?.displayName || 'Yönetici')}</strong>
            <span>@${escapeHtml(auth?.username || 'admin')}</span>
          </div>
          <button type="button" class="btn btn-ghost-light btn-sm" id="adm-logout-btn" style="width:100%;">Çıkış Yap</button>
        </div>
      </aside>
      <div class="admin-main">
        <div class="admin-topbar">
          <div>
            <h2 id="adm-title">Yönetim Paneli</h2>
            <p id="adm-subtitle">Tomarza Fen Lisesi E-Dergisi</p>
          </div>
          <div id="adm-top-actions" style="display:flex;gap:8px;"></div>
        </div>
        <div class="admin-content" id="adm-content"></div>
      </div>
    `;
    shell.classList.remove('hidden');

    document.getElementById('adm-nav-dash').onclick = () => openAdminShell('dashboard');
    document.getElementById('adm-nav-new').onclick = () => openAdminShell('editor', null);
    document.getElementById('adm-nav-account').onclick = openAccountModal;
    document.getElementById('adm-nav-site').onclick = closeAdminAll;
    document.getElementById('adm-logout-btn').onclick = () => {
      setLoggedIn(false);
      showToast('Çıkış yapıldı.', 'info');
      closeAdminAll();
    };

    if (view === 'editor') await renderEditor(magId);
    else await renderDashboard();
  }

  // ==================== DASHBOARD ====================
  async function renderDashboard() {
    document.getElementById('adm-title').textContent = 'Genel Bakış';
    document.getElementById('adm-subtitle').textContent = 'Toplam istatistikler, dergi listesi ve kategori yönetimi';
    document.getElementById('adm-top-actions').innerHTML = `
      <button type="button" class="btn btn-bordo btn-sm" id="dash-new-btn">Yeni Dergi Ekle</button>
    `;
    document.getElementById('dash-new-btn').onclick = () => openAdminShell('editor', null);

    const allMags = await window.TFLStore.getAllMagazines();
    const categories = await window.TFLStore.getCategories();

    const totalPages = allMags.reduce((a, m) => a + (m.pageCount || 0), 0);
    const totalViews = allMags.reduce((a, m) => a + (m.views || 0), 0);
    const pdfCount = allMags.filter((m) => m.sourceType === 'pdf').length;
    const imgCount = allMags.length - pdfCount;

    let filtered = [...allMags];
    if (adminSearch.trim()) {
      const q = adminSearch.trim().toLocaleLowerCase('tr');
      filtered = filtered.filter((m) =>
        `${m.title} ${m.description} ${m.category} ${m.issueNumber}`.toLocaleLowerCase('tr').includes(q)
      );
    }

    if (adminSort === 'title_asc') filtered.sort((a, b) => naturalCompare(a.title, b.title));
    else if (adminSort === 'title_desc') filtered.sort((a, b) => naturalCompare(b.title, a.title));
    else if (adminSort === 'date_desc') filtered.sort((a, b) => (b.publishDate || '').localeCompare(a.publishDate || ''));
    else filtered.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const content = document.getElementById('adm-content');
    content.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card">
          <div><div class="stat-label">Toplam Dergi</div><div class="stat-value">${allMags.length}</div><div class="stat-sub">${allMags.filter(m => m.isPublished !== false).length} yayında</div></div>
          <div class="stat-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg></div>
        </div>
        <div class="stat-card">
          <div><div class="stat-label">Toplam Sayfa</div><div class="stat-value">${totalPages}</div><div class="stat-sub">PDF + Görsel</div></div>
          <div class="stat-icon bordo"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></div>
        </div>
        <div class="stat-card">
          <div><div class="stat-label">Toplam Okunma</div><div class="stat-value">${totalViews}</div><div class="stat-sub">Tüm sayılar</div></div>
          <div class="stat-icon slate"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></div>
        </div>
        <div class="stat-card">
          <div><div class="stat-label">PDF / Görsel</div><div class="stat-value">${pdfCount} / ${imgCount}</div><div class="stat-sub">${categories.length} kategori</div></div>
          <div class="stat-icon gold"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg></div>
        </div>
      </div>

      <div class="panel-card">
        <div class="panel-head">
          <h3>Dergi Yönetimi (${filtered.length})</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="search" id="adm-search-input" class="form-control" style="width:200px;padding:7px 12px;" placeholder="Dergi ara..." value="${escapeHtml(adminSearch)}" />
            <select id="adm-sort-select" class="form-control" style="width:auto;padding:7px 12px;">
              <option value="created_desc" ${adminSort === 'created_desc' ? 'selected' : ''}>Son Eklenen</option>
              <option value="date_desc" ${adminSort === 'date_desc' ? 'selected' : ''}>Yayın Tarihi</option>
              <option value="title_asc" ${adminSort === 'title_asc' ? 'selected' : ''}>Alfabetik (A → Z)</option>
              <option value="title_desc" ${adminSort === 'title_desc' ? 'selected' : ''}>Alfabetik (Z → A)</option>
            </select>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Dergi</th>
                <th>Kategori</th>
                <th>Format</th>
                <th>Sayfa</th>
                <th>Yayın Tarihi</th>
                <th>Durum</th>
                <th style="text-align:right;">İşlemler</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0
                ? `<tr><td colspan="7" style="text-align:center;padding:36px;color:#64748B;">Kayıt bulunamadı.</td></tr>`
                : filtered.map((m) => `
                  <tr>
                    <td>
                      <div class="tbl-mag">
                        <div class="tbl-thumb">${m.coverImage ? `<img src="${escapeHtml(m.coverImage)}" alt="" />` : ''}</div>
                        <div>
                          <div style="font-family:var(--font-serif);font-weight:700;color:var(--navy-900);">${escapeHtml(m.title)}</div>
                          <div style="font-size:11px;color:#64748B;">${escapeHtml(m.issueNumber || '')} · ${m.views || 0} okunma</div>
                        </div>
                      </div>
                    </td>
                    <td>${escapeHtml(m.category || 'Genel')}</td>
                    <td><span class="badge ${m.sourceType === 'pdf' ? 'badge-bordo' : 'badge-navy'}">${m.sourceType === 'pdf' ? 'PDF' : 'Görsel'}</span></td>
                    <td><strong>${m.pageCount || 0}</strong></td>
                    <td>${escapeHtml(formatDateTR(m.publishDate))}</td>
                    <td>
                      <button type="button" class="pill ${m.isPublished !== false ? 'active' : ''}" data-toggle-pub="${m.id}" style="padding:4px 10px;font-size:11px;">
                        ${m.isPublished !== false ? 'Yayında' : 'Taslak'}
                      </button>
                    </td>
                    <td style="text-align:right;white-space:nowrap;">
                      <button type="button" class="btn btn-outline btn-sm" data-read="${m.id}" title="Okuyucuda aç">Oku</button>
                      <button type="button" class="btn btn-navy btn-sm" data-edit="${m.id}">Düzenle</button>
                      <button type="button" class="btn btn-danger btn-sm" data-del="${m.id}">Sil</button>
                    </td>
                  </tr>
                `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel-card">
        <div class="panel-head">
          <h3>Kategoriler</h3>
          <form id="adm-add-cat-form" style="display:flex;gap:8px;">
            <input type="text" id="adm-new-cat" class="form-control" style="width:190px;padding:7px 12px;" placeholder="Yeni kategori..." />
            <button type="submit" class="btn btn-navy btn-sm">Ekle</button>
          </form>
        </div>
        <div class="panel-body" style="display:flex;flex-wrap:wrap;gap:8px;">
          ${categories.map((cat) => `
            <span class="pill" style="display:inline-flex;align-items:center;gap:6px;cursor:default;">
              ${escapeHtml(cat)}
              <button type="button" data-del-cat="${escapeHtml(cat)}" style="border:none;background:none;color:var(--bordo-700);cursor:pointer;font-weight:800;">×</button>
            </span>
          `).join('')}
        </div>
      </div>
    `;

    document.getElementById('adm-search-input').oninput = (e) => {
      adminSearch = e.target.value;
      renderDashboard();
    };
    document.getElementById('adm-sort-select').onchange = (e) => {
      adminSort = e.target.value;
      renderDashboard();
    };

    content.querySelectorAll('[data-read]').forEach((btn) => {
      btn.onclick = () => window.TFLReader.openReader(btn.dataset.read);
    });
    content.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.onclick = () => openAdminShell('editor', btn.dataset.edit);
    });
    content.querySelectorAll('[data-toggle-pub]').forEach((btn) => {
      btn.onclick = async () => {
        const mag = await window.TFLStore.getMagazineById(btn.dataset.togglePub);
        if (!mag) return;
        mag.isPublished = mag.isPublished === false;
        await window.TFLStore.saveMagazine(mag);
        showToast(mag.isPublished ? 'Dergi yayına alındı.' : 'Dergi taslağa alındı.');
        renderDashboard();
      };
    });
    content.querySelectorAll('[data-del]').forEach((btn) => {
      btn.onclick = async () => {
        const mag = await window.TFLStore.getMagazineById(btn.dataset.del);
        if (!mag) return;
        if (!confirm(`"${mag.title}" dergisini ve tüm sayfalarını silmek istediğinize emin misiniz?`)) return;
        await window.TFLStore.deleteMagazine(mag.id);
        showToast('Dergi silindi.');
        renderDashboard();
      };
    });

    document.getElementById('adm-add-cat-form').onsubmit = async (e) => {
      e.preventDefault();
      const val = document.getElementById('adm-new-cat').value.trim();
      if (!val) return;
      const list = await window.TFLStore.getCategories();
      if (!list.includes(val)) {
        list.push(val);
        await window.TFLStore.saveCategories(naturalSortBy(list, (x) => x));
        showToast(`"${val}" kategorisi eklendi.`);
        renderDashboard();
      }
    };
    content.querySelectorAll('[data-del-cat]').forEach((btn) => {
      btn.onclick = async () => {
        const list = (await window.TFLStore.getCategories()).filter((c) => c !== btn.dataset.delCat);
        await window.TFLStore.saveCategories(list);
        showToast('Kategori kaldırıldı.');
        renderDashboard();
      };
    });
  }

  // ==================== MAGAZINE EDITOR (PDF + MULTI-IMAGE + DRAG-DROP) ====================
  async function renderEditor(magId) {
    const categories = await window.TFLStore.getCategories();
    pendingPdfData = null;

    if (magId) {
      const existing = await window.TFLStore.getMagazineById(magId);
      if (!existing) {
        showToast('Dergi bulunamadı.', 'error');
        return openAdminShell('dashboard');
      }
      editorDraft = { ...existing };
      editorPages = existing.pages ? existing.pages.map((p) => ({ ...p })) : [];
      editorUploadTab = existing.sourceType === 'pdf' ? 'pdf' : 'images';
    } else {
      editorDraft = {
        id: 'mag_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        title: '',
        issueNumber: '',
        category: categories[0] || 'Bilim ve Teknoloji',
        publishDate: new Date().toISOString().slice(0, 10),
        description: '',
        coverImage: '',
        sourceType: 'images',
        pdfKey: '',
        pdfOriginalName: '',
        pageCount: 0,
        views: 0,
        isPublished: true,
        createdAt: new Date().toISOString(),
      };
      editorPages = [];
      editorUploadTab = 'images';
    }

    drawEditorUI(categories, Boolean(magId));
  }

  function drawEditorUI(categories, isExisting) {
    document.getElementById('adm-title').textContent = isExisting ? 'Dergi Düzenle' : 'Yeni Dergi Ekle';
    document.getElementById('adm-subtitle').textContent = editorDraft.title || 'Dergi bilgilerini girip PDF veya sayfa görselleri yükleyin';
    document.getElementById('adm-top-actions').innerHTML = `
      <button type="button" class="btn btn-outline btn-sm" id="ed-back-btn">← Listeye Dön</button>
      ${isExisting ? `<button type="button" class="btn btn-navy btn-sm" id="ed-open-reader">Okuyucuda Aç</button>` : ''}
    `;
    document.getElementById('ed-back-btn').onclick = () => openAdminShell('dashboard');
    if (isExisting) {
      document.getElementById('ed-open-reader').onclick = () => window.TFLReader.openReader(editorDraft.id);
    }

    const content = document.getElementById('adm-content');
    content.innerHTML = `
      <div class="editor-grid">
        <div class="panel-card">
          <div class="panel-head"><h3>Dergi Bilgileri</h3></div>
          <div class="panel-body">
            <form id="ed-meta-form">
              <div class="form-group">
                <label class="form-label">Dergi Adı *</label>
                <input type="text" id="ed-title" class="form-control" required value="${escapeHtml(editorDraft.title)}" placeholder="Örn: TFL Bilim Dergisi" />
              </div>
              <div class="form-row">
                <div class="form-group">
                  <label class="form-label">Sayı No</label>
                  <input type="text" id="ed-issue" class="form-control" value="${escapeHtml(editorDraft.issueNumber)}" placeholder="Sayı 13" />
                </div>
                <div class="form-group">
                  <label class="form-label">Yayın Tarihi</label>
                  <input type="date" id="ed-date" class="form-control" value="${escapeHtml(editorDraft.publishDate)}" />
                </div>
              </div>
              <div class="form-group">
                <label class="form-label">Kategori</label>
                <select id="ed-category" class="form-control">
                  ${categories.map((c) => `<option value="${escapeHtml(c)}" ${editorDraft.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Açıklama</label>
                <textarea id="ed-desc" class="form-control" placeholder="Dergi sayısının içeriği...">${escapeHtml(editorDraft.description)}</textarea>
              </div>
              <div class="form-group">
                <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:13px;font-weight:700;">
                  <input type="checkbox" id="ed-published" ${editorDraft.isPublished !== false ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--bordo-700);" />
                  Ana sayfada yayınla
                </label>
              </div>

              <div class="form-group" style="padding-top:10px;border-top:1px solid var(--border);">
                <label class="form-label">Kapak Görseli</label>
                <div style="display:flex;gap:12px;align-items:flex-start;">
                  <div id="ed-cover-preview" style="width:74px;aspect-ratio:1/1.414;border-radius:6px;overflow:hidden;background:var(--navy-900);flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#CBD5E1;font-size:10px;text-align:center;">
                    ${editorDraft.coverImage ? `<img src="${escapeHtml(editorDraft.coverImage)}" style="width:100%;height:100%;object-fit:cover;" />` : 'Kapak Yok'}
                  </div>
                  <div style="flex:1;">
                    <input type="file" id="ed-cover-file" accept=".jpg,.jpeg,.png,.webp" class="hidden" />
                    <button type="button" class="btn btn-outline btn-sm" id="ed-cover-btn">Kapak Görseli Seç</button>
                    <p style="font-size:11px;color:#64748B;margin:6px 0 0;">JPG, PNG veya WEBP. İsterseniz sağdaki sayfalardan herhangi birinde "Kapak" butonuna basarak o sayfayı vitrin kapağı yapabilirsiniz.</p>
                  </div>
                </div>
              </div>

              <button type="submit" class="btn btn-bordo" style="width:100%;margin-top:8px;">Dergiyi Kaydet</button>
            </form>
          </div>
        </div>

        <div class="panel-card">
          <div class="panel-head">
            <h3>Sayfa ve Dosya Yükleme</h3>
            <div class="upload-tabs">
              <button type="button" class="upload-tab ${editorUploadTab === 'images' ? 'active' : ''}" id="tab-images">Görsel Yükleme</button>
              <button type="button" class="upload-tab ${editorUploadTab === 'pdf' ? 'active-bordo' : ''}" id="tab-pdf">PDF Yükleme</button>
            </div>
          </div>
          <div class="panel-body" id="ed-upload-body"></div>
        </div>
      </div>
    `;

    // Sync draft fields live
    const syncFields = () => {
      editorDraft.title = document.getElementById('ed-title').value.trim();
      editorDraft.issueNumber = document.getElementById('ed-issue').value.trim();
      editorDraft.publishDate = document.getElementById('ed-date').value;
      editorDraft.category = document.getElementById('ed-category').value;
      editorDraft.description = document.getElementById('ed-desc').value.trim();
      editorDraft.isPublished = document.getElementById('ed-published').checked;
    };

    document.getElementById('ed-cover-btn').onclick = () => document.getElementById('ed-cover-file').click();
    document.getElementById('ed-cover-file').onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const opt = await optimizeImageFile(f, 1000, 0.85);
      editorDraft.coverImage = opt.dataUrl;
      document.getElementById('ed-cover-preview').innerHTML = `<img src="${opt.dataUrl}" style="width:100%;height:100%;object-fit:cover;" />`;
      showToast('Kapak görseli seçildi. Kaydetmeyi unutmayın.');
    };

    document.getElementById('tab-images').onclick = () => {
      syncFields();
      editorUploadTab = 'images';
      drawEditorUI(categories, isExisting);
    };
    document.getElementById('tab-pdf').onclick = () => {
      syncFields();
      editorUploadTab = 'pdf';
      drawEditorUI(categories, isExisting);
    };

    document.getElementById('ed-meta-form').onsubmit = async (e) => {
      e.preventDefault();
      syncFields();
      if (!editorDraft.title) {
        showToast('Lütfen dergi adını girin.', 'error');
        return;
      }

      editorDraft.slug = slugifyTR(editorDraft.title);

      if (editorUploadTab === 'pdf' && pendingPdfData) {
        const key = 'pdf_' + editorDraft.id;
        await window.TFLStore.savePdfBinary(key, pendingPdfData.buffer, pendingPdfData.name);
        editorDraft.sourceType = 'pdf';
        editorDraft.pdfKey = key;
        editorDraft.pdfOriginalName = pendingPdfData.name;
        editorDraft.pageCount = pendingPdfData.pageCount;
        editorDraft.pages = [];
        pendingPdfData = null;
      } else if (editorUploadTab === 'images') {
        editorDraft.sourceType = 'images';
        editorPages.forEach((p, idx) => { p.pageNumber = idx + 1; });
        editorDraft.pages = editorPages;
        editorDraft.pageCount = editorPages.length;
        if (!editorDraft.coverImage && editorPages.length > 0) {
          editorDraft.coverImage = editorPages[0].imageUrl;
        }
      }

      if (!editorDraft.coverImage) {
        editorDraft.coverImage = window.TFLUtils.makeSvgCoverFallback(editorDraft.title, editorDraft.issueNumber);
      }

      await window.TFLStore.saveMagazine(editorDraft);
      showToast('Dergi başarıyla kaydedildi!');
      openAdminShell('editor', editorDraft.id);
    };

    renderUploadTabBody();
  }

  function renderUploadTabBody() {
    const body = document.getElementById('ed-upload-body');
    if (!body) return;

    if (editorUploadTab === 'pdf') {
      const pdfInfo = pendingPdfData
        ? { name: pendingPdfData.name, count: pendingPdfData.pageCount, pending: true }
        : editorDraft.sourceType === 'pdf' && editorDraft.pdfKey
          ? { name: editorDraft.pdfOriginalName || 'Yüklü PDF', count: editorDraft.pageCount, pending: false }
          : null;

      body.innerHTML = `
        <div class="dropzone" id="pdf-dropzone">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#7B1E32" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="margin:0 auto;">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
            <line x1="8" y1="13" x2="16" y2="13"/>
            <line x1="8" y1="17" x2="14" y2="17"/>
          </svg>
          <strong>PDF dosyasını sürükleyin veya seçin</strong>
          <p>Sistem PDF içindeki tüm sayfaları otomatik algılar ve PDF.js ile 3D okuyucuda gösterir.</p>
          <input type="file" id="ed-pdf-input" accept=".pdf,application/pdf" class="hidden" />
        </div>
        ${pdfInfo ? `
          <div style="margin-top:16px;padding:14px 16px;border-radius:12px;background:#ECFDF5;border:1px solid #A7F3D0;color:#065F46;font-size:13px;">
            <strong>${escapeHtml(pdfInfo.name)}</strong><br/>
            Otomatik algılanan sayfa sayısı: <strong>${pdfInfo.count}</strong>
            ${pdfInfo.pending ? ' · <em>(Kalıcı kaydetmek için soldaki "Dergiyi Kaydet" butonuna basın.)</em>' : ''}
          </div>
        ` : ''}
      `;

      const dz = document.getElementById('pdf-dropzone');
      const inp = document.getElementById('ed-pdf-input');
      dz.onclick = () => inp.click();
      dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('dragover'); };
      dz.ondragleave = () => dz.classList.remove('dragover');
      dz.ondrop = (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        if (e.dataTransfer.files?.[0]) handlePdfFile(e.dataTransfer.files[0]);
      };
      inp.onchange = (e) => {
        if (e.target.files?.[0]) handlePdfFile(e.target.files[0]);
        e.target.value = '';
      };
      return;
    }

    // IMAGES TAB
    body.innerHTML = `
      <div class="dropzone" id="img-dropzone">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#0B1F3A" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="margin:0 auto;">
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
          <circle cx="8.5" cy="8.5" r="1.5"/>
          <polyline points="21 15 16 10 5 21"/>
        </svg>
        <strong>Sayfa görsellerini sürükleyin veya çoklu seçin</strong>
        <p>JPG, JPEG, PNG ve WEBP desteklenir. Doğal alfabetik sıralama otomatik uygulanır (sayfa-1, sayfa-2... sayfa-10).</p>
        <input type="file" id="ed-imgs-input" accept=".jpg,.jpeg,.png,.webp,image/*" multiple class="hidden" />
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:18px;flex-wrap:wrap;gap:8px;">
        <strong style="font-size:13.5px;color:var(--navy-900);">Sayfalar (${editorPages.length} adet)</strong>
        ${editorPages.length > 1 ? `<button type="button" class="btn btn-outline btn-sm" id="ed-autosort-btn">↕ Doğal Alfabetik Sırala (1, 2... 10)</button>` : ''}
      </div>
      <div class="pages-grid" id="ed-pages-grid"></div>
    `;

    const dz = document.getElementById('img-dropzone');
    const inp = document.getElementById('ed-imgs-input');
    dz.onclick = () => inp.click();
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('dragover'); };
    dz.ondragleave = () => dz.classList.remove('dragover');
    dz.ondrop = (e) => {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer.files?.length) handleImageFiles(e.dataTransfer.files);
    };
    inp.onchange = (e) => {
      if (e.target.files?.length) handleImageFiles(e.target.files);
      e.target.value = '';
    };

    const autoSortBtn = document.getElementById('ed-autosort-btn');
    if (autoSortBtn) {
      autoSortBtn.onclick = () => {
        editorPages = naturalSortBy(editorPages, (p) => p.originalFilename || String(p.pageNumber));
        editorPages.forEach((p, idx) => { p.pageNumber = idx + 1; });
        renderEditorPagesGrid();
        showToast('Sayfalar doğal alfabetik sıraya dizildi.');
      };
    }

    renderEditorPagesGrid();
  }

  async function handlePdfFile(file) {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      showToast('Lütfen geçerli bir PDF dosyası seçin.', 'error');
      return;
    }
    try {
      showToast('PDF analiz ediliyor...', 'info', 2200);
      const buffer = await fileToArrayBuffer(file);
      const pdf = await window.pdfjsLib.getDocument({ data: buffer.slice(0) }).promise;
      const pageCount = pdf.numPages;

      // Auto-render page 1 as cover if magazine has no cover yet
      if (!editorDraft.coverImage) {
        const first = await pdf.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        const scale = 600 / vp.width;
        const c = document.createElement('canvas');
        c.width = Math.floor(vp.width * scale);
        c.height = Math.floor(vp.height * scale);
        await first.render({ canvasContext: c.getContext('2d'), viewport: first.getViewport({ scale }) }).promise;
        editorDraft.coverImage = c.toDataURL('image/webp', 0.85);
        const prev = document.getElementById('ed-cover-preview');
        if (prev) prev.innerHTML = `<img src="${editorDraft.coverImage}" style="width:100%;height:100%;object-fit:cover;" />`;
      }
      await pdf.destroy();

      pendingPdfData = { buffer, name: file.name, pageCount };
      editorDraft.sourceType = 'pdf';
      showToast(`PDF algılandı: Toplam ${pageCount} sayfa! Kaydetmeyi unutmayın.`);
      renderUploadTabBody();
    } catch (err) {
      console.error(err);
      showToast('PDF okunamadı: ' + err.message, 'error');
    }
  }

  async function handleImageFiles(fileList) {
    const allowed = Array.from(fileList).filter((f) => /\.(jpe?g|png|webp)$/i.test(f.name));
    if (allowed.length === 0) {
      showToast('Sadece JPG, JPEG, PNG veya WEBP dosyaları desteklenir.', 'error');
      return;
    }
    // Natural alphabetical sort! (sayfa-1, sayfa-2, sayfa-3, sayfa-10)
    const sorted = naturalSortBy(allowed, (f) => f.name);
    showToast(`${sorted.length} görsel hazırlanıyor ve doğal sıralanıyor...`, 'info', 2500);

    for (const file of sorted) {
      const opt = await optimizeImageFile(file, 1400, 0.84);
      editorPages.push({
        id: 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
        pageNumber: editorPages.length + 1,
        originalFilename: file.name,
        imageUrl: opt.dataUrl,
        thumbUrl: opt.thumbUrl,
        width: opt.width,
        height: opt.height,
      });
    }

    if (!editorDraft.coverImage && editorPages.length > 0) {
      editorDraft.coverImage = editorPages[0].imageUrl;
      const prev = document.getElementById('ed-cover-preview');
      if (prev) prev.innerHTML = `<img src="${editorDraft.coverImage}" style="width:100%;height:100%;object-fit:cover;" />`;
    }
    editorDraft.sourceType = 'images';
    showToast(`${sorted.length} sayfa doğal alfabetik sırayla eklendi. Kaydetmeyi unutmayın.`);
    renderUploadTabBody();
  }

  function renderEditorPagesGrid() {
    const grid = document.getElementById('ed-pages-grid');
    if (!grid) return;

    if (editorPages.length === 0) {
      grid.innerHTML = `<p style="grid-column:1/-1;color:#64748B;font-size:12.5px;text-align:center;padding:20px 0;">Henüz sayfa görseli eklenmedi.</p>`;
      return;
    }

    let dragIdx = null;

    grid.innerHTML = editorPages.map((p, idx) => {
      const isCover = editorDraft.coverImage && editorDraft.coverImage === p.imageUrl;
      return `
        <div class="page-tile ${isCover ? 'is-cover' : ''}" draggable="true" data-idx="${idx}">
          <div class="page-tile-head">
            <span>${idx === 0 ? '1 (Kapak)' : `Sayfa ${idx + 1}`}</span>
            ${isCover ? `<span style="color:#B45309;font-size:9px;">VİTRİN</span>` : ''}
          </div>
          <div class="page-tile-img">
            <img src="${escapeHtml(p.thumbUrl || p.imageUrl)}" alt="Sayfa ${idx + 1}" loading="lazy" draggable="false" />
          </div>
          <div class="page-tile-actions">
            <button type="button" class="tile-icon-btn star ${isCover ? 'active' : ''}" data-cover-idx="${idx}" title="Kapak yap" style="font-size:10.5px;">Kapak</button>
            <button type="button" class="tile-icon-btn" data-up="${idx}" ${idx === 0 ? 'disabled' : ''} title="Öne taşı">‹</button>
            <button type="button" class="tile-icon-btn" data-down="${idx}" ${idx === editorPages.length - 1 ? 'disabled' : ''} title="Arkaya taşı">›</button>
            <button type="button" class="tile-icon-btn del" data-del-idx="${idx}" title="Sil" style="font-size:10.5px;">Sil</button>
          </div>
          <div class="page-tile-name" title="${escapeHtml(p.originalFilename)}">${escapeHtml(p.originalFilename || '')}</div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('.page-tile').forEach((tile) => {
      const idx = Number(tile.dataset.idx);
      tile.ondragstart = (e) => {
        dragIdx = idx;
        e.dataTransfer.effectAllowed = 'move';
      };
      tile.ondragover = (e) => {
        e.preventDefault();
        tile.classList.add('drag-over');
      };
      tile.ondragleave = () => tile.classList.remove('drag-over');
      tile.ondrop = (e) => {
        e.preventDefault();
        tile.classList.remove('drag-over');
        if (dragIdx === null || dragIdx === idx) return;
        const [moved] = editorPages.splice(dragIdx, 1);
        editorPages.splice(idx, 0, moved);
        editorPages.forEach((p, i) => { p.pageNumber = i + 1; });
        dragIdx = null;
        renderEditorPagesGrid();
        showToast('Sayfa sırası güncellendi.');
      };
    });

    grid.querySelectorAll('[data-cover-idx]').forEach((btn) => {
      btn.onclick = () => {
        const p = editorPages[Number(btn.dataset.coverIdx)];
        if (!p) return;
        editorDraft.coverImage = p.imageUrl;
        const prev = document.getElementById('ed-cover-preview');
        if (prev) prev.innerHTML = `<img src="${p.imageUrl}" style="width:100%;height:100%;object-fit:cover;" />`;
        renderEditorPagesGrid();
        showToast('Kapak görseli güncellendi.');
      };
    });

    grid.querySelectorAll('[data-up]').forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.dataset.up);
        if (i <= 0) return;
        [editorPages[i - 1], editorPages[i]] = [editorPages[i], editorPages[i - 1]];
        editorPages.forEach((p, k) => { p.pageNumber = k + 1; });
        renderEditorPagesGrid();
      };
    });

    grid.querySelectorAll('[data-down]').forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.dataset.down);
        if (i >= editorPages.length - 1) return;
        [editorPages[i], editorPages[i + 1]] = [editorPages[i + 1], editorPages[i]];
        editorPages.forEach((p, k) => { p.pageNumber = k + 1; });
        renderEditorPagesGrid();
      };
    });

    grid.querySelectorAll('[data-del-idx]').forEach((btn) => {
      btn.onclick = () => {
        editorPages.splice(Number(btn.dataset.delIdx), 1);
        editorPages.forEach((p, k) => { p.pageNumber = k + 1; });
        renderUploadTabBody();
      };
    });
  }

  // ==================== CHANGE USERNAME & PASSWORD MODAL ====================
  async function openAccountModal() {
    const auth = await window.TFLStore.getAdminAuth();
    const modal = document.getElementById('admin-login-modal');
    modal.innerHTML = `
      <div class="login-card">
        <div class="top-stripe"></div>
        <div class="login-body">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
            <h2 style="margin:0;font-family:var(--font-serif);font-size:20px;color:var(--navy-900);">Kullanıcı Adı ve Şifre</h2>
            <button type="button" id="acc-close" class="tile-icon-btn" style="font-size:14px;" aria-label="Kapat">Kapat</button>
          </div>
          <div id="acc-err" class="alert-error hidden"></div>
          <form id="acc-form">
            <div class="form-group">
              <label class="form-label">Kullanıcı Adı</label>
              <input type="text" id="acc-username" class="form-control" required minlength="3" value="${escapeHtml(auth?.username || 'admin')}" />
            </div>
            <div class="form-group">
              <label class="form-label">Görünen İsim</label>
              <input type="text" id="acc-display" class="form-control" value="${escapeHtml(auth?.displayName || 'TFL Yönetici')}" />
            </div>
            <div class="form-group">
              <label class="form-label">Yeni Şifre (değiştirmek istemiyorsanız boş bırakın)</label>
              <input type="password" id="acc-password" class="form-control" placeholder="En az 6 karakter" />
            </div>
            <button type="submit" class="btn btn-bordo" style="width:100%;">Kaydet</button>
          </form>
        </div>
      </div>
    `;
    modal.classList.remove('hidden');
    document.getElementById('acc-close').onclick = () => { modal.classList.add('hidden'); modal.innerHTML = ''; };
    document.getElementById('acc-form').onsubmit = async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('acc-err');
      errBox.classList.add('hidden');
      const newUsername = document.getElementById('acc-username').value.trim();
      const displayName = document.getElementById('acc-display').value.trim();
      const newPassword = document.getElementById('acc-password').value;

      if (newPassword && newPassword.length < 6) {
        errBox.textContent = 'Yeni şifre en az 6 karakter olmalıdır.';
        errBox.classList.remove('hidden');
        return;
      }

      try {
        await window.TFLStore.updateAdminCredentials({ newUsername, newPassword, displayName });
        modal.classList.add('hidden');
        modal.innerHTML = '';
        showToast('Yönetici bilgileri güncellendi.');
        openAdminShell(currentView, editingId);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    };
  }

  // ==================== SECRET TRIGGERS ====================
  function bindSecretTriggers() {
    // 1. Keyboard shortcut: Ctrl+Shift+A OR Alt+A
    window.addEventListener('keydown', (e) => {
      const k = (e.key || '').toLowerCase();
      if ((e.ctrlKey && e.shiftKey && k === 'a') || (e.altKey && !e.ctrlKey && !e.shiftKey && k === 'a')) {
        e.preventDefault();
        openSecretAdmin();
      }
    });

    // 2. Hash trigger: #yonetim / #admin / #gizli-panel
    const checkHash = () => {
      const h = window.location.hash.toLowerCase();
      if (h === '#yonetim' || h === '#admin' || h === '#gizli-panel') {
        openSecretAdmin();
      }
    };
    window.addEventListener('hashchange', checkHash);
    setTimeout(checkHash, 150);

    // 3. Touch/mobile secret trigger: 5 rapid clicks on TFL E-DERGİ logo
    let clicks = 0;
    let timer = null;
    const logo = document.getElementById('brand-logo-btn');
    if (logo) {
      logo.addEventListener('click', () => {
        clicks += 1;
        clearTimeout(timer);
        timer = setTimeout(() => { clicks = 0; }, 1400);
        if (clicks >= 5) {
          clicks = 0;
          openSecretAdmin();
        }
      });
    }
  }

  window.TFLAdmin = { openSecretAdmin, bindSecretTriggers };
})();

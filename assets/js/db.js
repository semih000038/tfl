/* ============================================================
   TFL E-DERGİ | Kalıcı Tarayıcı Veritabanı (IndexedDB - db.js)
   Sunucu / Localhost gerektirmez! Tüm dergiler, sayfalar, PDF dosyaları
   ve yönetici bilgileri doğrudan tarayıcının IndexedDB deposunda saklanır.
   ============================================================ */

(function () {
  'use strict';

  const DB_NAME = 'TFL_EDERGI_STANDALONE_DB';
  const DB_VERSION = 1;
  let dbPromise = null;

  const DEFAULT_CATEGORIES = [
    'Bilim ve Teknoloji',
    'Kültür ve Sanat',
    'Edebiyat',
    'Okul Haberleri',
    'Özel Sayı',
    'Spor ve Yaşam',
  ];

  function buildSampleMagazines() {
    const mkPages = (dir) =>
      Array.from({ length: 8 }, (_, idx) => {
        const n = idx + 1;
        return {
          id: `seed_${dir}_p${n}`,
          pageNumber: n,
          originalFilename: `sayfa-${n}.jpg`,
          imageUrl: `assets/ornek-dergiler/${dir}/sayfa-${n}.webp`,
          thumbUrl: `assets/ornek-dergiler/${dir}/sayfa-${n}_thumb.webp`,
          width: 840,
          height: 1188,
        };
      });

    return [
      {
        id: 'mag_seed_1',
        title: 'TFL Bilim ve Kültür Dergisi',
        slug: 'tfl-bilim-ve-kultur-dergisi',
        issueNumber: 'Sayı 12',
        category: 'Bilim ve Teknoloji',
        publishDate: '2026-11-15',
        description:
          'Yapay zekâ çalışmaları, TÜBİTAK 2204-A proje deneyimleri, astronomi gözlemleri ve öğrencilerimizin röportajlarıyla dopdolu 12. sayımız.',
        coverImage: 'assets/ornek-dergiler/covers/dergi-1.webp',
        sourceType: 'images',
        pdfKey: '',
        pdfOriginalName: '',
        pages: mkPages('dergi-1'),
        pageCount: 8,
        views: 342,
        isPublished: true,
        createdAt: '2026-11-15T10:00:00Z',
      },
      {
        id: 'mag_seed_2',
        title: 'Fen Laboratuvarı Özel Sayısı',
        slug: 'fen-laboratuvari-ozel-sayisi',
        issueNumber: 'Sayı 11',
        category: 'Özel Sayı',
        publishDate: '2026-09-20',
        description:
          'PDF formatında hazırlanmış özel sayımız! Kimya deneyleri, mikroskobik dünya incelemeleri ve fizik atölyesinden özel karelerle 8 sayfalık dijital PDF yayın.',
        coverImage: 'assets/ornek-dergiler/covers/dergi-2.webp',
        sourceType: 'pdf',
        pdfKey: 'SAMPLE_EMBEDDED_PDF',
        pdfOriginalName: 'Fen-Laboratuvari-Ozel-Sayi-11.pdf',
        pdfFilePath: 'assets/ornek-dergiler/Fen-Laboratuvari-Ozel-Sayi-11.pdf',
        pages: [],
        pageCount: 8,
        views: 289,
        isPublished: true,
        createdAt: '2026-09-20T10:00:00Z',
      },
      {
        id: 'mag_seed_3',
        title: 'Edebiyat ve Sanat Bülteni',
        slug: 'edebiyat-ve-sanat-bulteni',
        issueNumber: 'Sayı 10',
        category: 'Edebiyat',
        publishDate: '2026-06-12',
        description:
          'Öğrencilerimizin kaleminden öyküler, şiirler, kitap tahlilleri, karakalem çizimler ve tiyatro kulübümüzün sezon değerlendirmesi.',
        coverImage: 'assets/ornek-dergiler/covers/dergi-3.webp',
        sourceType: 'images',
        pdfKey: '',
        pdfOriginalName: '',
        pages: mkPages('dergi-3'),
        pageCount: 8,
        views: 215,
        isPublished: true,
        createdAt: '2026-06-12T10:00:00Z',
      },
      {
        id: 'mag_seed_4',
        title: 'Anadolu Kültür ve Spor Yıllığı',
        slug: 'anadolu-kultur-ve-spor-yilligi',
        issueNumber: 'Sayı 9',
        category: 'Kültür ve Sanat',
        publishDate: '2026-04-18',
        description:
          'Kayseri ve Tomarza’nın kültürel mirası, okul turnuvaları, satranç şampiyonası ve geleneksel bahar şenliği fotoğraflarıyla 9. sayımız.',
        coverImage: 'assets/ornek-dergiler/covers/dergi-4.webp',
        sourceType: 'images',
        pdfKey: '',
        pdfOriginalName: '',
        pages: mkPages('dergi-4'),
        pageCount: 8,
        views: 178,
        isPublished: true,
        createdAt: '2026-04-18T10:00:00Z',
      },
    ];
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('magazines')) {
          db.createObjectStore('magazines', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('pdfs')) {
          db.createObjectStore('pdfs', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB açılamadı.'));
    });
    return dbPromise;
  }

  function txPromise(storeName, mode, operation) {
    return openDB().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(storeName, mode);
          const store = tx.objectStore(storeName);
          const req = operation(store);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        })
    );
  }

  async function initSeedIfNeeded() {
    const initialized = await txPromise('settings', 'readonly', (s) => s.get('initialized'));
    if (initialized) return;

    // Default hidden admin account (Username + Password)
    const salt = 'tfl_salt_2026';
    const passwordHash = await window.TFLUtils.hashPassword('TFL2026!', salt);
    await txPromise('settings', 'readwrite', (s) =>
      s.put({
        key: 'adminAuth',
        username: 'admin',
        displayName: 'TFL Yönetici',
        salt,
        passwordHash,
      })
    );

    await txPromise('settings', 'readwrite', (s) =>
      s.put({ key: 'categories', list: [...DEFAULT_CATEGORIES] })
    );

    const samples = buildSampleMagazines();
    for (const mag of samples) {
      await txPromise('magazines', 'readwrite', (s) => s.put(mag));
    }

    await txPromise('settings', 'readwrite', (s) =>
      s.put({ key: 'initialized', value: true, at: new Date().toISOString() })
    );
  }

  async function getAllMagazines() {
    await initSeedIfNeeded();
    return txPromise('magazines', 'readonly', (s) => s.getAll());
  }

  async function getMagazineById(id) {
    await initSeedIfNeeded();
    return txPromise('magazines', 'readonly', (s) => s.get(id));
  }

  async function saveMagazine(mag) {
    await initSeedIfNeeded();
    mag.updatedAt = new Date().toISOString();
    return txPromise('magazines', 'readwrite', (s) => s.put(mag));
  }

  async function deleteMagazine(id) {
    const mag = await getMagazineById(id);
    if (mag && mag.pdfKey && mag.pdfKey !== 'SAMPLE_EMBEDDED_PDF') {
      await txPromise('pdfs', 'readwrite', (s) => s.delete(mag.pdfKey));
    }
    return txPromise('magazines', 'readwrite', (s) => s.delete(id));
  }

  async function savePdfBinary(key, arrayBuffer, filename) {
    return txPromise('pdfs', 'readwrite', (s) =>
      s.put({ key, data: arrayBuffer, filename, savedAt: new Date().toISOString() })
    );
  }

  async function getPdfBinary(key) {
    if (!key) return null;
    if (key === 'SAMPLE_EMBEDDED_PDF' && window.TFL_SAMPLE_PDF_BASE64) {
      return window.TFLUtils.base64ToUint8Array(window.TFL_SAMPLE_PDF_BASE64);
    }
    const rec = await txPromise('pdfs', 'readonly', (s) => s.get(key));
    return rec ? new Uint8Array(rec.data) : null;
  }

  async function deletePdfBinary(key) {
    if (!key || key === 'SAMPLE_EMBEDDED_PDF') return;
    return txPromise('pdfs', 'readwrite', (s) => s.delete(key));
  }

  async function getCategories() {
    await initSeedIfNeeded();
    const rec = await txPromise('settings', 'readonly', (s) => s.get('categories'));
    return rec && Array.isArray(rec.list) ? rec.list : [...DEFAULT_CATEGORIES];
  }

  async function saveCategories(list) {
    return txPromise('settings', 'readwrite', (s) => s.put({ key: 'categories', list }));
  }

  async function getAdminAuth() {
    await initSeedIfNeeded();
    return txPromise('settings', 'readonly', (s) => s.get('adminAuth'));
  }

  async function verifyAdminCredentials(username, password) {
    const auth = await getAdminAuth();
    if (!auth) return false;
    const uname = String(username || '').trim().toLowerCase();
    if (uname !== String(auth.username || '').toLowerCase()) return false;
    const hash = await window.TFLUtils.hashPassword(password, auth.salt);
    return hash === auth.passwordHash;
  }

  async function updateAdminCredentials({ newUsername, newPassword, displayName }) {
    const auth = await getAdminAuth();
    const nextUsername = String(newUsername || auth.username).trim().toLowerCase();
    if (!nextUsername || nextUsername.length < 3) {
      throw new Error('Kullanıcı adı en az 3 karakter olmalıdır.');
    }
    const salt = `tfl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const passwordHash = newPassword
      ? await window.TFLUtils.hashPassword(newPassword, salt)
      : auth.passwordHash;
    const nextSalt = newPassword ? salt : auth.salt;
    await txPromise('settings', 'readwrite', (s) =>
      s.put({
        key: 'adminAuth',
        username: nextUsername,
        displayName: String(displayName || auth.displayName || 'TFL Yönetici').trim(),
        salt: nextSalt,
        passwordHash,
      })
    );
    return { username: nextUsername, displayName: displayName || auth.displayName };
  }

  async function incrementViews(id) {
    const mag = await getMagazineById(id);
    if (!mag) return;
    mag.views = (mag.views || 0) + 1;
    await saveMagazine(mag);
  }

  window.TFLStore = {
    initSeedIfNeeded,
    getAllMagazines,
    getMagazineById,
    saveMagazine,
    deleteMagazine,
    savePdfBinary,
    getPdfBinary,
    deletePdfBinary,
    getCategories,
    saveCategories,
    getAdminAuth,
    verifyAdminCredentials,
    updateAdminCredentials,
    incrementViews,
  };
})();

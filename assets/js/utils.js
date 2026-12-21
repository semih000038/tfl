/* ============================================================
   TFL E-DERGİ | Yardımcı Araçlar (utils.js)
   Doğal alfabetik sıralama, tarih biçimlendirme, SHA-256 şifreleme, toast
   ============================================================ */

(function () {
  'use strict';

  const TR_MONTHS = [
    'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
    'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
  ];

  const naturalCollator = new Intl.Collator('tr', {
    numeric: true,
    sensitivity: 'base',
  });

  function naturalCompare(a, b) {
    return naturalCollator.compare(String(a || ''), String(b || ''));
  }

  function naturalSortBy(arr, getKey) {
    return [...arr].sort((a, b) => naturalCompare(getKey(a), getKey(b)));
  }

  function formatDateTR(iso) {
    if (!iso) return '';
    const parts = String(iso).slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
    const [y, m, d] = parts;
    return `${d} ${TR_MONTHS[(m - 1) % 12]} ${y}`;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function slugifyTR(text) {
    const map = { ğ: 'g', Ğ: 'g', ü: 'u', Ü: 'u', ş: 's', Ş: 's', ı: 'i', İ: 'i', ö: 'o', Ö: 'o', ç: 'c', Ç: 'c' };
    return String(text || '')
      .split('')
      .map((ch) => map[ch] || ch)
      .join('')
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 80) || 'dergi';
  }

  // Fallback pure-JS hash (used only if crypto.subtle unavailable on old file:// browser)
  function simpleHashFallback(str) {
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }

  async function hashPassword(password, salt) {
    const input = `${salt}::TFL-EDERGI::${password}`;
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      try {
        const buf = new TextEncoder().encode(input);
        const digest = await window.crypto.subtle.digest('SHA-256', buf);
        return 's256_' + Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch {
        return 'fb_' + simpleHashFallback(input);
      }
    }
    return 'fb_' + simpleHashFallback(input);
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Dosya okunamadı.'));
      reader.readAsDataURL(file);
    });
  }

  function fileToArrayBuffer(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('PDF dosyası okunamadı.'));
      reader.readAsArrayBuffer(file);
    });
  }

  function base64ToUint8Array(base64) {
    const bin = atob(base64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function showToast(message, type = 'success', ms = 3600) {
    let wrap = document.getElementById('toast-container');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'toast-container';
      wrap.className = 'toast-container';
      document.body.appendChild(wrap);
    }
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, ms);
  }

  // Image optimization in-browser using canvas (keeps IndexedDB super fast & crisp)
  function optimizeImageFile(file, maxWidth = 1400, quality = 0.84) {
    return new Promise((resolve) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        try {
          let w = img.naturalWidth || 840;
          let h = img.naturalHeight || 1188;
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          // Main image dataURL
          const dataUrl = canvas.toDataURL('image/webp', quality);

          // Thumbnail
          const tw = Math.min(340, w);
          const th = Math.round((h * tw) / w);
          const tCanvas = document.createElement('canvas');
          tCanvas.width = tw;
          tCanvas.height = th;
          tCanvas.getContext('2d').drawImage(canvas, 0, 0, tw, th);
          const thumbUrl = tCanvas.toDataURL('image/webp', 0.74);

          URL.revokeObjectURL(objUrl);
          resolve({ dataUrl, thumbUrl, width: w, height: h });
        } catch {
          URL.revokeObjectURL(objUrl);
          fileToDataUrl(file).then((raw) => resolve({ dataUrl: raw, thumbUrl: raw, width: null, height: null }));
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        fileToDataUrl(file).then((raw) => resolve({ dataUrl: raw, thumbUrl: raw, width: null, height: null }));
      };
      img.src = objUrl;
    });
  }

  function makeSvgCoverFallback(title, issue) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="594" viewBox="0 0 420 594">
      <rect width="420" height="594" fill="#0B1F3A"/>
      <rect x="20" y="20" width="380" height="554" fill="none" stroke="#C9A24B" stroke-width="2" opacity="0.6"/>
      <rect x="20" y="20" width="380" height="8" fill="#7B1E32"/>
      <text x="210" y="230" text-anchor="middle" font-family="Georgia,serif" font-size="30" font-weight="bold" fill="#FFFFFF">TFL E-DERGİ</text>
      <text x="210" y="264" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" letter-spacing="3" fill="#D8B767">TOMARZA FEN LİSESİ</text>
      <text x="210" y="340" text-anchor="middle" font-family="Georgia,serif" font-size="22" font-weight="bold" fill="#FFFFFF">${escapeHtml(String(title || '').slice(0, 26))}</text>
      <text x="210" y="384" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" fill="#CBD5E1">${escapeHtml(issue || '')}</text>
    </svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  window.TFLUtils = {
    naturalCompare,
    naturalSortBy,
    formatDateTR,
    formatBytes,
    escapeHtml,
    slugifyTR,
    hashPassword,
    fileToDataUrl,
    fileToArrayBuffer,
    base64ToUint8Array,
    optimizeImageFile,
    makeSvgCoverFallback,
    showToast,
  };
})();

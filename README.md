# TFL E-DERGİ | Tomarza Fen Lisesi E-Dergisi

**Sunucu veya localhost kurulumu gerekmez!**  
Klasördeki **[index.html](index.html)** dosyasına çift tıklayarak doğrudan tarayıcıda açabilirsiniz.

## Özellikler

- **Doğrudan HTML (Çevrimdışı / Sunucusuz):** Tüm kütüphaneler (`StPageFlip`, `PDF.js`) ve örnek dergiler yerel olarak klasördedir. Eklenen dergiler, görseller ve PDF dosyaları tarayıcının kalıcı `IndexedDB` veritabanında saklanır.
- **3D Dergi Okuyucu:**
  - Açılışta tek kapak sayfası, masaüstünde yan yana çift sayfa (`2 - 3`, `4 - 5`…), mobilde otomatik tek sayfa görünümü.
  - **Sol/Sağ Sayfaya Tıklayarak Animasyonlu Büyütme:** İkili sayfa görünümünde **soldaki sayfaya tıkladığınızda soldaki sayfa**, **sağdaki sayfaya tıkladığınızda sağdaki sayfa** bulunduğu konumdan akıcı animasyonla büyüyerek açılır. Büyütülmüş görünümden çıkmadan doğrudan sağ/sol oklarla, klavye tuşlarıyla veya kaydırarak **önceki/sonraki sayfaya** geçebilirsiniz. Üstteki butonla tıklama modunu isterseniz *"Sayfa Çevir"* olarak da değiştirebilirsiniz.
  - Sayfa köşelerini tutup sürükleme, dokunmatik kaydırma, ok tuşları (`←`/`→`), yakınlaştırma/uzaklaştırma (`+`/`-`, `Ctrl + Fare Tekerleği`, çift tıklama), tam ekran modu ve küçük sayfa önizlemeleri.
- **Ana Sayfa:** Canlı arama, kategori filtreleri ve Türkçe duyarlı **Alfabetik (A→Z / Z→A)** / tarih sıralaması.

## Gizli Yönetim Paneli

Ana sayfada, üst menüde veya footer’da **hiçbir görünür admin butonu/linki yoktur**.

Panele ulaşmak için aşağıdaki **3 gizli yöntemden** birini kullanın:
1. Klavyeden **`Ctrl + Shift + A`** (veya **`Alt + A`**) tuşlarına basın.
2. Tarayıcı adres çubuğunun sonuna **`#yonetim`** ekleyin (örnek: `index.html#yonetim`).
3. Mobil/tablette **`TFL E-DERGİ`** logosuna hızlıca **5 kez tıklayın**.

### Varsayılan Giriş Bilgileri (Kullanıcı Adı + Şifre)
- **Kullanıcı Adı:** `admin`
- **Şifre:** `TFL2026!`

*(Panel içindeki **Kullanıcı / Şifre** menüsünden kullanıcı adınızı ve şifrenizi dilediğiniz zaman değiştirebilirsiniz.)*

## Yönetim Paneli Özellikleri
- Dergi ekleme, düzenleme, silme, taslak/yayın durumu, kapak seçme, kategori yönetimi
- **PDF yükleme** (PDF.js ile otomatik sayfa sayısı algılama)
- **Çoklu görsel yükleme** (JPG, JPEG, PNG, WEBP — doğal alfabetik sıralama: `sayfa-1, sayfa-2, sayfa-3... sayfa-10`)
- Sürükle-bırak sayfa sıralama, tek tıkla otomatik sıralama, sayfa silme ve kapak yapma

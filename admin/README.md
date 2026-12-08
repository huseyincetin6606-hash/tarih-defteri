# Tarih Defteri yönetim paneli

[Yönetim paneli](https://tarih-defteri.huseyincetin6606.workers.dev/) mevcut `tarih-defteri` Worker’ında çalışır. GitHub Pages genel siteyi sunar.

## Mevcut Worker kurulumu

1. Cloudflare **Workers & Pages → tarih-defteri → Settings** bölümünde mevcut `DRAFTS` KV bağını ve `SESSION_KEY` sırrını kontrol edin. KV adı altında mevcut taslak ad alanı varsa onu bağlayın. Ad alanı yoksa ücretsiz bir KV ad alanı oluşturun ve `DRAFTS` adıyla bağlayın. Oturum sırrı eksikse `openssl rand -base64 32` ile 32 rastgele baytlık bir anahtar üretip **Secret** olarak kaydedin. Anahtarı değiştirmek mevcut oturumları sonlandırır.
2. GitHub **Settings → Developer settings → GitHub Apps** bölümünde mevcut özel uygulamanın **Client ID** değerini Worker’daki `GITHUB_CLIENT_ID` ile karşılaştırın. Callback adresi `https://tarih-defteri.huseyincetin6606.workers.dev/auth/callback` olmalı. `GITHUB_CLIENT_SECRET` Cloudflare’da **Secret** olmalı. Uygulama yalnızca `tarih-defteri` deposuna kurulmalı ve **Contents: Read and write**, **Actions: Read-only**, **Metadata: Read-only** izinlerine sahip olmalı. Sırları GitHub dosyalarına veya sohbete yazmayın.
3. GitHub ile giriş yapın. Panel yalnızca GitHub kullanıcı numarası 362760088 olan hesabı kabul eder. İlk girişte GitHub uygulamayı yetkilendirmenizi isteyebilir.

Worker dağıtım ayarları `admin/wrangler.toml` dosyasındadır. Üretim dalı `main`, kök dizin `admin` ve dağıtım komutu `npx wrangler deploy` olmalıdır. `APP_ORIGIN` mevcut HTTPS adresine ayarlanmıştır. Wrangler üzerinden dağıtım yapıyorsanız mevcut KV ad alanının kimliğini `[[kv_namespaces]]` altında `binding = "DRAFTS"` ve `id = "<mevcut KV kimliği>"` ile tanımlayın. Dağıtımdan sonra Worker’da aynı ad alanının bağlı olduğunu doğrulayın.

## Günlük kullanım

Taslak, Cloudflare KV’de saklanan özel bir kopyadır. Yayın planı, makaleyi GitHub’a kaydeder ve Pages derlemesini tetikler. Sırası gelmemiş içerik de herkese açık deponun dosya geçmişinden okunabilir. Gizli içerik için taslak kullanın. Panelin silme işlemi etkin dosyayı kaldırır. Git geçmişi önceki sürümü korur.

Yayın takviminde planlı makaleler, özel taslaklar ve son GitHub Actions çalıştırmaları görünür. Hatalı bir çalıştırmanın **Ayrıntılar** bağlantısı doğrudan GitHub günlüğünü açar. Yayın durdurulursa kesim günü sabitlenir. Sonraki günlere ait makaleler otomatik olarak açılmaz. Yayını yeniden başlatınca o güne kadar tarihi gelen makaleler birlikte yayına girebilir.

Makale editöründe her kaynak için `Kaynak adı | https://…` yazın. En az iki farklı kaynak gerekir. Dipnot numaralarını metne `[1]` biçiminde koyun, dipnotları sırasıyla ayrı satırlara yazın. Fotoğraf ve logo JPEG, PNG veya WebP olabilir. Üst sınır 400 KB. Site ve SEO değişiklikleri bir sonraki başarılı Pages çalıştırmasında görünür.

## Google erişimi

Google sahiplik doğrulama dosyası her yayında korunur. Google verisi isteğe bağlıdır. Panel, bağlantı kurulana kadar veri yerine erişim durumunu gösterir.

Google Cloud’da Analytics Data API ve Search Console API’lerini etkinleştirin. Hizmet hesabına, yalnızca bu GitHub Pages URL ön eki mülkü için Search Console okuma erişimi ve gerekli ise ilgili GA4 mülkü için görüntüleyici erişimi verin. Hizmet hesabı JSON’unu Cloudflare’a `GOOGLE_SERVICE_ACCOUNT` adlı bir **Secret** olarak ekleyin. Ziyaretçi ölçümleri için `GA4_PROPERTY_ID` olarak sayısal mülk kimliğini girin. Bu bağlantı mevcut GA4 verisini okur. Ziyaretçileri ölçmek için ayrıca sitede yapılandırılmış bir GA4 veri kaynağı gerekir.

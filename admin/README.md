# Tarih Defteri yönetim paneli

Panelin giriş adresi, Cloudflare Workers’ın oluşturduğu `https://tarih-defteri-yonetim.<alt-alanınız>.workers.dev/` adresidir. Bu adres kurulumdan sonra çalışır. GitHub Pages genel siteyi sunar ve yönetici oturumlarını işlemez. Mevcut GitHub Pages yayın akışı aynı kalır.

## Ücretsiz kurulum

1. Cloudflare hesabınızın **Workers & Pages** bölümünde bu GitHub deposunu kullanarak bir Worker oluşturun. Worker adı `tarih-defteri-yonetim`, üretim dalı `main`, kök dizin `admin` ve dağıtım komutu `npx wrangler deploy` olsun. KV bölümünde bir ad alanı oluşturun ve Worker’a `DRAFTS` adıyla bağlayın. Taslaklar bu alanda saklanır.
2. GitHub’da **Settings → Developer settings → GitHub Apps → New GitHub App** ekranından bir özel GitHub App oluşturun. **Homepage URL** alanında Worker adresini, **Callback URL** alanında Worker adresinin sonuna `/auth/callback` eklenmiş adresi kullanın. Webhook’u kapatın, sona eren kullanıcı belirteçlerini etkin tutun ve kurulum alanını **Only on this account** seçin. Depo izinleri **Contents: Read and write**, **Actions: Read-only** ve varsayılan **Metadata: Read-only** olmalı. Uygulamayı yalnızca `tarih-defteri` deposuna kurun.
3. Cloudflare Worker’da **Settings → Variables and Secrets** bölümünden `APP_ORIGIN` değerine Worker’ın HTTPS adresini son eğik çizgi olmadan ekleyin. `GITHUB_CLIENT_ID` değerini GitHub App ekranından alın. `GITHUB_CLIENT_SECRET` ve `SESSION_KEY` değerlerini **Secret** olarak ekleyin. Oturum anahtarı için 32 rastgele baytın Base64 biçimi gerekir. Güvenilir bir bilgisayarda `openssl rand -base64 32` ile oluşturulabilir. Bunları GitHub dosyalarına veya sohbete yazmayın.
4. Worker adresini açıp **GitHub ile giriş yap** düğmesini kullanın. Panel, GitHub kullanıcı numarası 362760088 olan hesap için açılır. İlk girişte GitHub uygulamasını yetkilendirmeyi ister.

KV bağını ilk dağıtımda eklemek için `admin/wrangler.toml` dosyasına `[[kv_namespaces]]` altında `binding = "DRAFTS"` ve `id = "<KV kimliği>"` eklenebilir. Kimlik sır değildir. Cloudflare kontrol panelinden yönetilen bağlar için her dağıtımdan sonra Worker ayarlarında bağın bulunduğunu kontrol edin. KV alanı ve Cloudflare hesabı bu depoda oluşturulmaz.

## Günlük kullanım

Taslak, Cloudflare KV’de saklanan özel bir kopyadır. Yayın planı, makaleyi GitHub’a kaydeder ve Pages derlemesini tetikler. Sırası gelmemiş içerik de herkese açık deponun dosya geçmişinden okunabilir. Gizli içerik için taslak kullanın. Panelin silme işlemi etkin dosyayı kaldırır. Git geçmişi önceki sürümü korur.

Yayın takviminde planlı makaleler, özel taslaklar ve son GitHub Actions çalıştırmaları görünür. Hatalı bir çalıştırmanın **Ayrıntılar** bağlantısı doğrudan GitHub günlüğünü açar. Yayın durdurulursa kesim günü sabitlenir. Sonraki günlere ait makaleler otomatik olarak açılmaz. Yayını yeniden başlatınca o güne kadar tarihi gelen makaleler birlikte yayına girebilir.

Makale editöründe her kaynak için `Kaynak adı | https://…` yazın. En az iki farklı kaynak gerekir. Dipnot numaralarını metne `[1]` biçiminde koyun, dipnotları sırasıyla ayrı satırlara yazın. Fotoğraf ve logo JPEG, PNG veya WebP olabilir. Üst sınır 400 KB. Site ve SEO değişiklikleri bir sonraki başarılı Pages çalıştırmasında görünür.

## Google erişimi

Google sahiplik doğrulama dosyası her yayında korunur. Google verisi isteğe bağlıdır. Panel, bağlantı kurulana kadar veri yerine erişim durumunu gösterir.

Google Cloud’da Analytics Data API ve Search Console API’lerini etkinleştirin. Hizmet hesabına, yalnızca bu GitHub Pages URL ön eki mülkü için Search Console okuma erişimi ve gerekli ise ilgili GA4 mülkü için görüntüleyici erişimi verin. Hizmet hesabı JSON’unu Cloudflare’a `GOOGLE_SERVICE_ACCOUNT` adlı bir **Secret** olarak ekleyin. Ziyaretçi ölçümleri için `GA4_PROPERTY_ID` olarak sayısal mülk kimliğini girin. Bu bağlantı mevcut GA4 verisini okur. Ziyaretçileri ölçmek için ayrıca sitede yapılandırılmış bir GA4 veri kaynağı gerekir.

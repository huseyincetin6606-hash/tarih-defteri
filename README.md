# Tarih Defteri

Hüseyin Çetin’in kişisel akademik tarih sitesi. Yayın adresi [GitHub Pages](https://huseyincetin6606-hash.github.io/tarih-defteri/).

## Makale yayınlama

İlk kurulumda GitHub deposundaki **Settings → Pages → Build and deployment → Source** seçeneğini **GitHub Actions** olarak ayarlayın ve yayın akışını **Actions** sekmesinden çalıştırın.

`icerik/` altına örneklerle aynı yapıda bir JSON dosyası ekleyin. Dosya adı kalıcı makale adresini belirler. Her yayın günü için bir makale kullanın. `date` alanına İstanbul takvimine göre yayın gününü `YYYY-AA-GG` biçiminde yazın. `sources` alanına metindeki iddiaları destekleyen en az iki farklı HTTPS kaynak ve kaynak adlarını ekleyin. Planlanan gün, makalenin ilk kez yayımlanacağı gündür.

GitHub Actions, İstanbul saatiyle yaklaşık 06.17’de, `main` dalına gönderim yapıldığında ve elle tetiklendiğinde statik siteyi oluşturur. Gelecekteki makaleler yayın çıktısına ve site haritasına alınmaz. Yayın kuyruğu tükendiğinde yeni yazı eklenene kadar yayımlanmış makaleler görünmeye devam eder.

Yerel oluşturma ve önizleme

```sh
python3 scripts/build.py --output /tmp/tarih-defteri-onizleme
python3 -m http.server 3000 --directory /tmp/tarih-defteri-onizleme
```

Gelecekteki bir yayını test etmek için yeni bir çıktı diziniyle `--date YYYY-AA-GG` kullanın.

## Google Search Console

Google Search Console’da `https://huseyincetin6606-hash.github.io/tarih-defteri/` adresini **URL ön eki** mülkü olarak ekleyin ve **HTML etiketi** yöntemini seçin. Etiketin `content` değerini GitHub deposundaki **Settings → Secrets and variables → Actions → Variables** bölümünde `GOOGLE_SITE_VERIFICATION` değişkenine kaydedin. **Actions → Tarih Defteri · GitHub Pages → Run workflow** ile siteyi yeniden yayımlayın. Ardından Search Console’da mülkü doğrulayın ve `sitemap.xml` dosyasını gönderin.

Google, robots.txt kurallarını alan adının kökündeki `/robots.txt` dosyasından okur. Site bir GitHub Pages proje alt yolunda olduğundan bu depo `/tarih-defteri/robots.txt` dosyasını yayımlar. Google’a site haritasını bildirmek için Search Console gönderimini kullanın.

## Yönetim paneli

Türkçe yönetim paneli `admin/` dizininde bulunur. Giriş ve özel taslaklar ayrı bir Cloudflare Worker üzerinden çalışır. [Kurulum ve kullanım](admin/README.md).

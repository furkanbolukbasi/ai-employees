# Ajansı canlıya alma (LiteLLM, OpenRouter, LLM Council, Apify, OpenJarvis)

Bu belge, 8 AI Employee'yi (`employees/`) sunucuda otonom çalışan bir ajansa çevirir. Kit dosyalarına dokunulmaz; her şey `agency/`, `gateway/` ve `dashboard/` altındadır. Barındırma için Docker çalıştıran herhangi bir Linux VM yeterlidir (ARM64 veya x86).

## Mimari

```
Patron (Boss Command Center, dashboard/public)
   |  görev ata, sohbet, canlı defter
   v
agency/ sunucusu (server.js)  <--- zamanlayıcı (agency/schedule.json, her gün kendi başına)
   |  1) Apify: Google Search / Google Maps verisi
   |  2) taslak: LiteLLM -> OpenRouter modelleri
   |  3) müşteriye giden çıktıysa: LLM Council (3 üye + başkan)
   |  4) defter: data/ledger.jsonl + Google Sheet
   v
Çıktı = TASLAK. Gönderim/yayın/harcama yok (repo guardrail'i): durum "Draft Ready (held for boss)".
```

## 1. Anahtarlar

| Servis | Nereden | .env değişkeni |
|---|---|---|
| OpenRouter | https://openrouter.ai/keys | `OPENROUTER_API_KEY` |
| Apify | https://console.apify.com/account/integrations | `APIFY_TOKEN` |
| LiteLLM | kendiniz üretin (uzun rastgele metin) | `LITELLM_MASTER_KEY` |
| Panel parolası | kendiniz üretin | `DASHBOARD_TOKEN` |
| Google Sheet | mevcut Apps Script köprüsü | `HR_SHEET_WEBHOOK`, `HR_WEBHOOK_TOKEN` |

```
cp .env.example .env     # doldurun; .env commit edilmez
```

## 2. Çalıştırma

```
docker compose up -d --build
docker compose logs -f agency
```

Panel: `http://SUNUCU_IP:3000` (tarayıcı parola sorar, parola `DASHBOARD_TOKEN`). LiteLLM yalnızca `127.0.0.1:4000` dinler; dışarı açmayın.

Docker olmadan: `node server.js` (Node 18+). LiteLLM ayrıca çalışmalıdır: `pip install 'litellm[proxy]'` sonra `litellm --config gateway/litellm.config.yaml`.

## 3. LiteLLM ve OpenRouter

`gateway/litellm.config.yaml` tüm modellerin tek giriş noktasıdır. Kod yalnızca takma adları (`smart`, `fast`, `council-a/b/c`, `chairman`) bilir. Model değiştirmek için bu dosyayı düzenleyip `docker compose restart litellm` yeterlidir. Bir model hata verirse `fallbacks` zinciri devreye girer. Ücretsiz (`:free`) model kimlikleri zamanla değişir: güncel listeye https://openrouter.ai/models?q=free bakın. Fiyatlar: https://openrouter.ai/pricing.

Kalite için `chairman` takma adına ücretli bir model koymanız önerilir; yalnızca müşteri çıktılarında çağrıldığı için maliyeti düşük kalır.

## 4. LLM Council (müşteriye en iyi yanıt)

`agency/council.js`, karpathy/llm-council'in üç aşamasının Node portudur:

1. Her üye (`COUNCIL_MEMBERS`, farklı model aileleri) soruya bağımsız yanıt verir.
2. Yanıtlar anonimleştirilir (Response A, B, C); her üye hepsini değerlendirip sıralar.
3. Başkan (`chairman`) yanıtları ve ortalama sıralamayı görüp tek nihai metni yazar.

Yalnızca müşteriye dönük rollerde çalışır: SEO, Social Media, Ad Manager, Customer Satisfaction, Sales. İç işlerde (Chief of Staff, Web Dev, GTM) kapalıdır, çünkü maliyeti tek çağrının yaklaşık (2N+1) katıdır. Bir üye düşerse atlanır; konsey tamamen çökerse tek modelle devam edilir ve bu defterde `meta.note` içinde görünür. Genel kapatma: `COUNCIL_ENABLED=false`. Görev başına kapatma: panelde onay kutusu.

## 5. OpenJarvis (Stanford)

OpenJarvis yerel öncelikli bir kişisel AI çatısıdır. `jarvis serve`, OpenAI uyumlu bir API açar (varsayılan `http://localhost:8000`). Burada LiteLLM'in arkasında ek bir model olarak bağlanır:

```
scripts/install-openjarvis.sh      # resmi kurulum betiğini çalıştırır
jarvis init && jarvis serve &
curl -s http://localhost:8000/v1/models
```

Sonra `gateway/litellm.config.yaml` içinde `jarvis-local` bloğunun yorumunu kaldırın ve `docker compose restart litellm`. İsterseniz `MODEL_FAST=jarvis-local` ile iç işleri yerel modele verebilirsiniz. Uyarı: CPU'da yerel model yavaştır ve RAM ister; küçük bir model ile başlayın. Uç nokta yolu ve model adı için resmi dokümana bakın: https://open-jarvis.github.io/OpenJarvis/.

## 6. Apify

`agency/apify.js` Apify REST API'sini senkron çağırır. Varsayılan actor'lar: `apify~google-search-scraper` (SEO, Social, Web Dev, GTM) ve `compass~crawler-google-places` (Sales, işletme/şirket sourcing). Başka actor kullanmak için `APIFY_ACTOR_SEARCH` ve `APIFY_ACTOR_MAPS` değişkenlerini değiştirin. Ücretsiz kredi sınırlıdır: `APIFY_MAX_ITEMS` ile sonuç sayısı kısılır, görev başına tek çağrı yapılır, sorgu boşsa Apify hiç çağrılmaz.

## 7. Şirket kendi kendine çalışır

`agency/schedule.json` her çalışanın otomatik işlerini (saat, gün, talimat, Apify sorgusu) tanımlar. Zamanlayıcı `TZ` saat dilimine göre bunları tetikler; aynı iş günde bir kez çalışır, yeniden başlatmada tekrarlanmaz. Patron panelde her görevi görür (zaman, ajan, görev, durum, tam çıktı) ve ekstra komut verebilir: formdan veya sohbette `@sales-employee Riga'daki 5 yazılım şirketini bul`.

## 8. Test

```
npm test
```

Sahte LiteLLM ve sahte Apify sunucusu ile tüm hattı (council, Apify, orkestrasyon, auth, defter, zamanlayıcı saat hesabı) ağsız doğrular.

## 9. Güvenlik notları

- Eski `server.js` ve `api/index.js` içinde Sheet webhook adresi ve token koda gömülüydü. Artık yalnızca ortam değişkeninden okunur. Bu değerler git geçmişinde kaldığı için Apps Script'te `TOKEN` değerini değiştirin ve gerekirse web uygulamasını yeniden dağıtın.
- Canlıya almadan önce `DASHBOARD_TOKEN` tanımlayın. Panel, ajanlarınızın model ve Apify kredisini harcatır.
- Panel HTTP Basic ile korunur; internete açıyorsanız önüne HTTPS koyun (Caddy veya nginx).

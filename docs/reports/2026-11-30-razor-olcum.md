---
type: rapor
title: 2026-11-30 Razor neden yavaş — ölçüm ve XML ile yeni sequence denemesi
description: Razor maliyeti sequence'teki klip sayısıyla doğrusal artıyor (toplam süre karesel); uzunluk ve timeline çizimi etkisiz. FCP XML ile 3700 kliplik sequence 6.5 sn'de yeniden kuruluyor.
tags: [hoodoo, hoodoo-cut, razor, performans, xml]
proje: [hoodoo-cut]
sources:
  - com.hoodoocut/host/index.jsx
created: 2026-11-30
updated: 2026-11-30
---

# Razor neden yavaş (2026-11-30)

## Başlangıç: kullanıcının günlüğü

"Contained Opolis EP 6", sequence `ep6`, 59 dk 45 sn, sil + boşluk kalsın, Toplu (UXP):

| Adım | Süre |
|---|---|
| Ses dışa aktarma | 10.5 sn |
| Analiz | 3 sn |
| **Razor, 1048 kesik** | **191.6 sn (183 ms/kesik)** |
| Silme, 1572 klip (UXP) | 3.8 sn |

Kullanıcının önerisi 10 dk'lık parçalarla ses aktarmaktı. Ses toplamın %5'i; darboğaz razor.

## Ölçüm

Test projesi "HooDoo hız test", medya `Videos\ep6.mp4` (59 dk 45 sn, 60 fps, V1 + A1 + A2).
Her test `ACS_razorBatch(…, "all")` (`floor seqrazor`) ile, süre ExtendScript içinde ölçüldü.
Betik: scratchpad `razorbench.cjs` (kalıcı değil).

**A. Uzunluk etkisi yok** (aynı 40 kesik, 10–107.5 sn, başlangıçta 2 klip):

| Sequence | ms/kesik |
|---|---|
| 2 dk | 19 |
| 10 dk | 25 |
| 30 dk | 12 |
| 60 dk | 12 |

**B. Klip sayısı belirleyici** (60 dk'lık sequence, 1000 kesik daha, 40'lık partiler):

| V1 klip sayısı | ms/kesik |
|---|---|
| 82 | 30 |
| 242 | 56 |
| 402 | 109 |
| 602 | 142 |
| 802 | 150 |
| 1002 | 183 |
| 1042 | 227 |
| 1122–1242 | 249–284 |

- 10 dk'lık sequence'te aynı eğri: 82 klipte 40 ms, 562 klipte 120 ms. Uzunluk değil klip sayısı.
- Kabaca `kesik süresi ≈ 20 ms + 0.2 ms × (track başına klip)`. Her kesik klip eklediği için toplam süre kesik sayısının karesiyle büyür: 1000 kesik ≈ 20 sn + 100 sn.
- Kesiğin konumu etkisiz (kalabalık sequence'te 700, 1000, 2000, 3000. saniyede aynı).

**C. Timeline çizimi değil.** Kullanıcı timeline'ı birkaç klip görünecek kadar yakınlaştırdı: 249–267 ms/kesik, değişmedi.

**Bozulan kısım:** Test sırasında Premiere'de etkin sequence değişti; "kalabalık sequence'in sonunda kesik" testi ve 10 dk'lık testin ikinci yarısı geçersiz. Yukarıdaki sayılar etkilenmeyen kısımdan; sonradan `razor40.cjs` ile sequence adı doğrulanarak tekrarlandı.

## Sonuç

- Aynı sequence'te tek tek QE razor, klip sayısı büyüdükçe kaçınılmaz olarak yavaşlar. Parçalı ses aktarımı bunu değiştirmez.
- Kullanıcının "parçalara böl" sezgisi klip sayısı için doğru: 6 ayrı sequence'te aynı iş yaklaşık 3 kat hızlı olurdu, ama parçaları tek sequence'te birleştirecek API yok.
- UXP toplu silme 1572 klibi 0.3 sn'de siliyor: tek işlemde yapılan değişiklik bu maliyeti ödemiyor. UXP'de razor yok ([[reports/2026-11-04-uxp-api-taramasi|UXP taraması]]).

## Deneme: FCP XML ile yeni sequence

Kalabalık 60 dk'lık sequence (track başına 1242 klip, XML'de 6210 `clipitem`):

| Adım | Süre |
|---|---|
| `seq.exportAsFinalCutProXML(path, 1)` | 1.7 sn (13 MB) |
| `app.project.importFiles([xml], …)` | 4.7 sn |

- İçe aktarılan sequence: V1 / A1 / A2'de 1242'şer klip, linkler XML'de `link` öğeleriyle.
- Kaynak 60.00024 fps, XML timebase 60: klip başlangıcı 348.9986 → 349.0000 sn (aynı kare numarası). Parça başında görüntü ve ses aynı kaynağa oturuyor; toplam süre 4 ppm farklı.
- Yan etki: içe aktarma proje paneline medyanın ikinci bir kopyasını (`ep6.mp4`) ve yeni sequence'i ekliyor.
- Ölçülmedi: efekt / anahtar kare sadakati, çok kaynaklı ve düzenlenmiş sequence'ler, marker'lar.

**Öneri:** Yeni kesim motoru "Hızlı (yeni sequence)": mevcut sequence'in XML'i alınır, klipler kesim sınırlarında panelde bölünür, sessiz parçalar atılır (istenirse boşluklar kapatılır), sonuç yeni sequence olarak içe aktarılır. Asıl sequence değişmez. Beklenen: 195 sn → ~20 sn (export + analiz dahil).

Kullanıcı onayladı ("Evet, yap"; varsayılan motor Toplu kalır).

## Uygulama ve canlı sonuç (CEP 0.9.9.9)

Kod: `client/js/xmlcut.js`, `ACS_exportSeqXml` / `ACS_importSeqXml`, panelde Silme motoru → "Hızlı (yeni sequence)".
Ayrıntı: [[HooDoo Cut Kesim Akışı#Hızlı motor (0.9.9.9): yeni sequence, razor yok]].

**XML'den öğrenilenler**

- Anahtar kare zamanı (`<when>`) kaynak karesinde: in noktası 100 sn olan klipte sequence'in 31. saniyesindeki kare 7860 (= 6000 + 1860). Parçalara aynen kopyalanabiliyor.
- Ses seviyesi doğrusal kazanç olarak yazılıyor (1 = 0 dB, 0.251 = −12 dB).
- Medya tanımı (`<file id>`) yalnız ilk kullanan klipte; diğerleri referans.
- Stereo ses track'i XML'de iki track.

**Canlı test** (test projesi, `ep6.mp4`, 59 dk 45 sn, yalnız A1, Ölçülü, 380 kesim):

| Motor | Mod | Kesim süresi |
|---|---|---|
| **Hızlı** | sil, boşluk kalsın | **3.4 sn** (okuma 0.3, bölme 0.1, içe aktarma 3.0) |
| **Hızlı** | sil + boşlukları kapat | **3.6 sn** |
| Klasik (CEP) | sil, boşluk kalsın | 239.3 sn (razor 141.1, silme 98.2) |

**Doğruluk**

- Bilinen kesim listesiyle doğrudan sınama: V1 ve A1'de 381 parçanın hepsi beklenen karede, sınırlar tam karede, ses kaynak zamanı sapması 0 ms. A2'nin son parçası 1 kare kısa (ses akışı görüntüden 1 kare kısa).
- Boşluk kapatma: üç track'te 381'er klip, aralarında boşluk yok, süre 59 dk 45 sn → 40 dk 1.1 sn.
- Linkler: örneklenen kliplerde 3 bağlı öğe (V1 + A1 + A2), Klasik sonuçla aynı.
- Klasik ile karşılaştırma: 381 parçanın 378'i kare kare aynı. Üç sınırda 1–2 kare fark var; ikisinde Klasik hesaplanan kesim listesinden sapmış (136227 yerine 136229, 188944 yerine 188945). **Klasik razor'da ara sıra 1–2 karelik sapma olduğu görüldü; nedeni araştırılmadı.**

**Kare hızı farkı**

- Kaynak ve asıl sequence 60.00024 fps; XML timebase 60, yeni sequence tam 60 fps.
- Parçalar aynı kare numarasında başlar; saniye olarak konum 4 ppm kayar (bir saatin sonunda 14 ms).
- ~~Her parçanın başında görüntü ve ses aynı kaynak anına oturur.~~ **Yanlıştı** (düzeltme 2026-12-01, aşağıda).

## Düzeltme: senkron dışı işaretleri (CEP 0.9.9.11, 2026-12-01)

Kullanıcı 0.9.9.10'u kendi projesinde denedi ("Contained Opolis EP 7", 55 dk 41 sn, 416 kesim, 3.7 sn). Yeni sequence'te her parçada kırmızı senkron dışı işareti vardı (+0.55 … +0.63, ilerledikçe artıyor).

- **Sebep:** Premiere XML'i içe aktarırken görüntüde `<in>` karesini (kare / timebase), seste `pproTicksIn`'i kullanıyor. 0.9.9.9–0.9.9.10 tick'i klibin gerçek süresinden ölçekliyordu. Kare hızı tam olmayan kayıtta ikisi ayrışıyor.
- **Büyüklük:**
  - Kullanıcının sequence'inde ölçüldü (salt okuma): 1024. saniyede 6.5 ms, 2045. saniyede 13.3 ms (0.80 kare); videonun sonunda yaklaşık 22 ms.
  - Dünkü test sequence'inde de vardı (3585. saniyede 14.3 ms); dökümde görünüyordu, "raporlama farkı" sanılıp atlandı.
- **Düzeltme** (`xmlcut.js`): Bölünen parçalarda tick, klibin `<rate>` öğesindeki nominal kare süresiyle ilerletiliyor (`tIn + (in − eski in) × kare tick'i`; ntsc'de 1001/1000). Görüntü ve ses aynı kaynak anında başlıyor.
  - Bedeli: kesim noktaları kaynakta analizdekinden en fazla ~22 ms (bir saatte) kayar; görüntü ve ses birlikte kaydığı için senkron korunur.
- **Doğrulama:** Dünkü gerçek XML'de 1905 parçanın hepsinde tick = kare × 4233600000. İki yeni birim testi. Kullanıcı 0.9.9.11 ile yeniden kesti: **işaretler kalktı.**

## Düzeltme: A2'de yanlış ses kanalı (CEP 0.9.9.12, 2026-12-01)

0.9.9.11 ile kesilen sequence'te A2 kliplerinde "Ch. R (1):L" yazısı vardı; kullanıcı ne olduğunu sordu.

- **Anlamı:** A2'nin sol kanalına 1. ses akışının (mikrofon) sağ kanalı gidiyordu; A2 artık temiz oyun sesi değildi. Ekran görüntüsünde A2'nin üst şeridi konuşmaya benziyordu.
- **Sebep:** Premiere stereo klipte `<sourcetrack><trackindex>`'i dışa aktarırken kaynak ses akışının sırası olarak yazıyor (2. stereo akış = 2), içe aktarırken ilk kanalın sırası olarak okuyor (2 = 1. akışın sağ kanalı; stereo çift 2–3. kanallar olur). Premiere'in kendi XML gidiş-dönüşünde de olur; 0.9.9.9–0.9.9.11'in ürettiği bütün iki akışlı sequence'lerde A2 yanlıştı.
  - Asıl ve yanlış sequence'in yeniden dışa aktarımı aynı görünüyor (ikisi de `trackindex` 2); hata XML'e bakarak görülmüyor.
- **Düzeltme** (`xmlcut.js`, `stereoSourceChannel`): `premiereChannelType="stereo"` kliplerde akış sırası, medya tanımındaki önceki akışların `channelcount` toplamıyla kanal sırasına çevriliyor (2. akış → 3). 1. akış ve stereo olmayan klipler değişmiyor.
- **Doğrulama:** Kullanıcı kendi projesinde yeniden kesti: "yazı kalktı, A2'de sadece oyun sesi var". Birim testi eklendi.
- **Ders:** Canlı testte yalnız klip konumları ve linkler karşılaştırılmıştı; ses içeriği ve Premiere'in timeline'da gösterdiği uyarılar kontrol edilmedi. Yeni sequence üreten işlerde her track'in içeriği kaynakla karşılaştırılmalı.

**Sınanmayanlar**

- Efektli / düzenlenmiş sequence'ler, çok kaynaklı sequence, kullanıcının gerçek projesi.
- "Seçili clipler" kapsamı.
- Kilitli track içeren sequence (şu an diğer motorlar gibi reddediyor).

**Not:** `%TEMP%` altında 24–25 Kasım'dan kalma iki `hoodoo_audio_*.wav` (toplam 1.2 GB) bulundu; yarıda kesilen analizlerden kalmış, silindi.


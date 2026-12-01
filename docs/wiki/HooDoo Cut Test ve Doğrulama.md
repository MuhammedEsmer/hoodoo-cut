---
type: referans
title: HooDoo Cut Test ve Doğrulama
description: Premiere gerektirmeyen Node test paketleri, benchmark araçları ve canlı Premiere kontrol listesi.
tags: [hoodoo, hoodoo-cut, test, benchmark, doğrulama]
proje: [hoodoo-cut]
sources:
  - tools/
created: 2026-10-11
updated: 2026-11-24
---

# HooDoo Cut Test ve Doğrulama

Testler sistem Node'unda çalışır; Premiere nesneleri ve köprü taklit edilir
(`tools/host-fixture.js`), gerçek analiz/host/panel kodu VM içinde yüklenir.
Gerçek QE davranışı, efekt/transition, gerçek undo **kapsam dışıdır**.

## Test paketleri

```bash
node tools/test-analyzer.js
```

| Dosya | Kapsam |
|---|---|
| `tools/test-analyzer.js` | Sentetik WAV ile eşik + tespit; nefes modeli girdisi (kare sayısı, mel bandı, dB tabanı, sıfır geçiş, varyans), olasılık→nefes, 25 sn parçalama ve sessiz parça atlama, gerçek `client/lib/respiro` paketi (25) |
| `tools/test-regressions.js` | Ses/host regresyonları (26) |
| `tools/test-panel.js` | Panel ↔ host köprüsü akışı (19) |
| `tools/test-bulk.js` | Toplu motor: kanal karışımı, tek action/transaction, uyuşmazlıklar (17) |
| `tools/test-bulk-host.js` | Host bulk plan/kimlik (2) |
| `tools/test-bulk-bridge.js` | Yerel köprü: origin/token, tek seferlik iş, idempotent onay (3) |
| `tools/test-bulk-network.js` | UXP `network.js`: sabit loopback adresi, redirect/dış URL reddi (2) |
| `tools/test-bulk-companion.js` | Yardımcı panel bağlantı/onay kurtarma (2) |
| `tools/test-tick.js` | Tık ritmi planı, tık tespiti, melodi notaları (perde değişimi, yeniden vuruş, tutulan nota/davul nota değil, ızgara dışı atak, sönüm), (b)/(c) eşleşmesi: fazla tıklar arası bölümler, hafif ağır çekim, kısa donma, uzun donma yerine tık düşürme; Basic Pitch nota seçimi, yeniden örnekleme ve **gerçek paketle** sentetik piyano transkripsiyonu, tık sesinin (karesinin değil) notaya hizalanması; akış hedefi: ritim ızgarası (rock / four-on-the-floor sentetik davul, tempo, vuruş fazı), otomatik adım, ardışık sekizliklere oturma; kullanıcı editi kuralları: tıktan sonra 200 ms / önce 45 ms, kesimde tıktan sonrası, ilk tık ilk notaya, ızgaradaki melodi notaları, güçlü geç notanın ızgara noktasına alınması (37) |
| `tools/test-breath-host.js` | `ACS_duckBreaths`: medya zamanında 4 doğrusal kare, −N dB / tam sessiz, mevcut otomasyona göreli, nefes içindeki mevcut kare, kilitli/seçilmeyen track, klip sınırında kırpma, geçersiz değer (5) |
| `tools/test-tick-host.js` | `ACS_tickRetime`: çakışmasız yeniden zamanlama, silme, donan karenin sesi, kilitli track, hız tavanı, marker'lar; tık sesi dilimi hazırlığı (medya zamanı, ses akışı) (12) |
| `tools/test-xmlcut.js` | Hızlı motor (`xmlcut.js`): XML'i bayt bayt geri yazma, boşluk kalsın / kapat modları, marker ve süre kayması, benzersiz kimlik + link + medya tanımı, ilk klibi yutan kesim, sequence'ten farklı kare hızlı klip, desteklenmeyen yapıların reddi; kare hızı tam olmayan kayıtta tick, ntsc, ikinci stereo akışın kanal sırası (10) |

**2026-12-01 son koşu: 165 PASS, 0 FAIL** (CEP 0.9.9.13, motor 0.9.9).

**Nota doğruluğu ölçümü (geliştirme):** Kong piyano transkripsiyonu (Python, `piano_transcription_inference`)
referans olarak kullanılır; spektral akış referansı zayıf. Ayrıntı:
[[reports/2026-10-14-basic-pitch-entegrasyon|Basic Pitch raporu]]. Basic Pitch paketi:
`cd tools/basicpitch && npm install && node build.js`. Geçici
`test-speed-probe.js` tanı bitince kaldırıldı. Sentetik piyano sesinde aynı tel yeniden vurulunca
önceki titreşim kesilir (üst üste eklenen aynı frekanslı sinüsler birbirini söndürüp testi yanıltıyordu).

## Canlı test düzeneği (2026-10-14)

Kurulu panele `.debug` kopyalanınca CEP hata ayıklama portu (`localhost:8088`)
açılır. Scratchpad'deki sürücülerle Claude Premiere'i kendisi sınar:
`pp.cjs` (ExtendScript'i panelde `evalScript` ile çalıştırır), `pj.cjs` (panel
sayfasında JS — buton tıklama, alan doldurma). Deneyler test projesinde
`ep6`'nın taze kopyası (`HDtest`) üzerinde yapılır. Host değişince
`$.evalFile` **üst seviyede** çağrılmalı (fonksiyon içinde yüklenen tanımlar
global olmaz). Ayrıntı: [[HooDoo Cut Tık Ritmi]].

**2026-10-11 koşusu: 74 geçti, 0 başarısız** (sistem Node'u, UXP 0.9.8 / CEP 0.9.4.0
çalışma ağacı). Sayılar zamanla değişir; güncel sayı için testleri çalıştır.

> [!note]
> `tools/test-bulk-permissions.js` 0.9.6'da eklendi, 0.9.7'de kaldırıldı:
> sabit dize karşılaştırması UXP izin eşleştiricisini doğrulamıyordu.

## Benchmark

JSON'u stdout'a yazar; sonuçlar elle `docs/reports/` altına kaydedildi.

- `tools/benchmark-analyzer.js` (Node CPU + yerel WAV, Premiere export'u yok) → `2026-10-05-analyzer-benchmark.json`
- `tools/benchmark-delete.js` (sahte DOM; `legacy` / `prepared`) → `2026-10-05-delete-{baseline,prepared}.json`

## Canlı Premiere kontrol listesi

[[reports/2026-10-05-gelistirme#Gerçek Premiere doğrulaması|0.9.3.4 raporundaki adımlar]] hâlâ geçerli:
aynı içeriğin ayrı sequence kopyalarında fazları ayrı süreleyerek (export,
analiz, razor, hazırlık, silme) modları sına; linked klip, kilitli track,
seçili bölge, Ctrl+Z ve "analizden sonra sequence değişti" reddini kontrol et.
Toplu motor için ek: panelde `Motor X.Y.Z / Toplu motor hazır`, UPIA `/list all`, kurulu dosya hash'leri.

Her yol en az üç kez, soğuk/sıcak ayrı, medyan + en kötü süre
([[reports/2026-10-05-teknik-analiz|teknik analiz]] §7 benchmark matrisi).

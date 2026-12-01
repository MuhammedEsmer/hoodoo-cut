---
type: referans
title: HooDoo Cut Sürüm Geçmişi
description: CEP paneli ve UXP toplu motor sürümlerinin kronolojisi.
tags: [hoodoo, hoodoo-cut, sürüm, changelog]
proje: [hoodoo-cut]
sources:
  - com.hoodoocut/CSXS/manifest.xml
  - com.hoodoocut.bulk/manifest.json
  - README.md
created: 2026-10-11
updated: 2026-11-30
---

# HooDoo Cut Sürüm Geçmişi

En yeni en üstte. Ekim 2026 işleri (0.9.3.4 → 0.9.4.0 / motor 0.9.8) tek
commit'te toplandı: `85002f9` (2026-10-11).

> [!important] Release yok
> 0.9.4.0 için GitHub **Release bilinçli olarak oluşturulmadı** (kullanıcı
> kararı, 2026-10-11): kullanıcılara otomatik güncelleme gitmesin. Release
> açılmadıkça panel güncelleme bildirimi göstermez.

| Tarih | CEP | UXP motor | Commit | Özet |
|---|---|---|---|---|
| 2026-12-02 | 0.9.9.13 | 0.9.9 | `0d73f4c` | Hızlı motor düzeltmesi: yeni sequence 2x'te kasıyor, görüntüler üst üste biniyordu (kayıt 60.00024 fps, XML sequence'i tam 60; Premiere her kareyi yeniden örnekliyordu). İçe aktarmanın eklediği medya kopyası sequence'in kare hızıyla yorumlanıyor; asıl medya değişmiyor. Kullanıcının projesinde doğrulandı. Paket `HooDooCut-Kurulum-v0.9.9.13.zip` (15.2 MB, SHA-256 `9AA5BC44…BC3E9245`). Release yok |
| 2026-12-01 | 0.9.9.12 | 0.9.9 | `3e98129` | Hızlı motor düzeltmesi: iki stereo akışlı kayıtta (mikrofon + oyun) yeni sequence'in A2'si yanlış kanala gidiyordu ("Ch. R (1):L": mikrofonun sağı + oyunun solu). Stereo kliplerde kaynak akış sırası kanal sırasına çevriliyor. **0.9.9.9–0.9.9.11 ile üretilen "kesilmiş" sequence'lerin A2'si yanlış.** Kullanıcının projesinde doğrulandı (yazı kalktı, A2 yalnız oyun sesi; 0.9.9.11'in senkron düzeltmesi de doğrulandı). Paket `HooDooCut-Kurulum-v0.9.9.12.zip` (15.2 MB, SHA-256 `72B64CBC…280B05E5`). Release yok |
| 2026-12-01 | 0.9.9.11 | 0.9.9 | `6bcba66` | Hızlı motor düzeltmesi: kare hızı tam olmayan kayıtta (ör. 60.00024 fps) yeni sequence'teki parçalar senkron dışı işaretleniyordu (sonda ~22 ms). Parça tick'leri artık nominal kare süresiyle ilerliyor. Birim testleriyle doğrulandı; Premiere'de işaretlerin kalktığı kullanıcının yeniden kesmesiyle görülecek. Paket `HooDooCut-Kurulum-v0.9.9.11.zip` (15.2 MB, SHA-256 `448D46B8…67EA99B1`). Release yok |
| 2026-11-30 | 0.9.9.10 | 0.9.9 | `70ac618` | Hızlı (yeni sequence) **varsayılan** silme motoru (kullanıcı kararı); Toplu ve Klasik seçenek olarak duruyor. Paket `HooDooCut-Kurulum-v0.9.9.10.zip` (15.2 MB, SHA-256 `3FCBE2E5…4451FE9A`). Release yok |
| 2026-11-30 | 0.9.9.9 | 0.9.9 | `bf31c3d` | **Hızlı kesim motoru** (Silme motoru → Hızlı, yeni sequence): razor yok; sequence XML'i panelde kesilir (`xmlcut.js`), kesilmiş hali yeni sequence olarak içe aktarılır, asıl sequence değişmez. Ölçüm: razor maliyeti klip sayısıyla doğrusal. Canlı (test projesi, 60 dk, 380 kesim): 3.4 sn; Klasik 239 sn; kare kare doğru. Varsayılan motor Toplu. Paket `HooDooCut-Kurulum-v0.9.9.9.zip` (15.2 MB, SHA-256 `D33F8782…F6A9C565`). Release yok |
| 2026-11-30 | 0.9.9.8 | 0.9.9 | `4cb2b64` | **Ayrı Nefes modu** (Mod → Nefes: Nefesleri Bul → Nefesleri Kıs); sessizlik kesmedeki "Nefesler" seçimi kaldırıldı. Arama yardımcı süreçte (`client/py/breath.py`, yerel onnxruntime, tüm çekirdekler), yoksa panel içi WASM. Kullanıcının projesinde canlı: 59 dk 45 sn, 219 nefes, arama 15.5 sn, 12 dB kısma 4.4 sn. Paket `HooDooCut-Kurulum-v0.9.9.8.zip` (15.2 MB, SHA-256 `6CD67142…DA882AE7`). Release yok |
| 2026-11-24 | 0.9.9.7 | 0.9.9 | `ec50f36` | **Nefesler: Kıs** — Kes'te analiz sesi track'lerinde nefese ses seviyesi anahtar kareleri (6 / 12 / 20 dB ya da tam sessiz, varsayılan tam sessiz; 20 ms geçiş, mevcut otomasyona göreli). "Nefesleri işaretle" kutusu "Nefesler: Dokunma / İşaretle / Kıs" seçimine dönüştü. "Sil" kullanıcı kararıyla kaldırıldı. Canlı: 2 dk parçada 9 nefes susturuldu, razor + boşluk kapatma sonrası kareler yerinde, yeniden aramada 9 → 1. Paket `HooDooCut-Kurulum-v0.9.9.7.zip` (15.2 MB, SHA-256 `9938EB2A…4CE98488`). Release yok |
| 2026-11-24 | 0.9.9.6 | 0.9.9 | `f72cdba` | **Nefesleri işaretle** (isteğe bağlı): analizden sonra Respiro-en modeli (MIT, panelde ONNX Runtime Web WASM) nefesleri bulur, `HooDoo nefes` marker'ı koyar, kesmez. Kullanıcı dinleme kontrolü 40/40. Canlı: 57 dk ses, 265 nefes, 55 sn, çökme yok. Paket `HooDooCut-Kurulum-v0.9.9.6.zip` (15.2 MB, SHA-256 `FACDF0D1…5498D0284`; model + wasm ile ~14 MB büyüdü). Release yok |
| 2026-10-16 | 0.9.9.5 | 0.9.9 | `7ffe894` | **Güçlü geç notalar ritim noktasına** (kayan synth lead: Basic Pitch nota başını 40–100 ms geç buluyordu), piyano kanalı eşiği 0.4 → 0.3. Canlı HDsky (Sky High 46. saniyeden): ilk tık riff başında, Beat This'e medyan 5.6 ms. Paket `HooDooCut-Kurulum-v0.9.9.5.zip` (SHA-256 `7D1F1804…06A42023`). Release yok |
| 2026-10-16 | 0.9.9.4 | 0.9.9 | `ebcc6cc` | Kullanıcının elle editinden: **ritimdeki melodi notaları** (ızgara dışı notalar elenir), **ilk tık ilk notaya**, **klip penceresi** tıktan önce 45 ms / sonra 200 ms, kesimde tıktan sonrası tutulur; ızgara ilk belirgin atakta başlar. Canlı HDmel: ilk 6 sn kullanıcının seçimiyle birebir, Kong notasına %74 (önce %49). Paket `HooDooCut-Kurulum-v0.9.9.4.zip` (SHA-256 `512DBBC9…AF012940`). Release yok |
| 2026-10-16 | 0.9.9.3 | 0.9.9 | `fbc16d8` | **Hedef = Müzik ritmi (akış)**: tıklar müziğin ritim ızgarasında sabit aralıkla (1/16, 1/8, 1/4, otomatik). Panelde ritim takibi (`detectBeatGrid`), bant oylamalı vuruş fazı. Canlı HDflow: 158/158 tık sekizlikte, Beat This'e medyan 3.9 ms (%91 ≤10 ms). Paket `HooDooCut-Kurulum-v0.9.9.3.zip` (SHA-256 `53DCDC38…2D4BBC3A`). Release yok |
| 2026-10-14 | 0.9.9.2 | 0.9.9 | `fcee826` | **Tık sesleri ayrı** (tam hız, notaya örnek hassasiyetiyle, yeni ses track'i; asıl oyun sesi silinir); **vuruşa hızlanarak gir** (tıktan önceki 0.1 sn normal); **Demucs** seçeneği (piyano/davulsuz kanal, `tools/setup-ml.ps1`); tık atağı 1 ms çözünürlük. Canlı piyano: tık sesi-nota medyan 0.0 ms, Kong'a göre 10 ms içinde %82. Paket `HooDooCut-Kurulum-v0.9.9.2.zip` (SHA-256 `D56AE15C…3EC18F30`). Release yok |
| 2026-10-14 | 0.9.9.1 | 0.9.9 | `d11a769` | Tık **sesi** notaya hizalanır (kare içi kayma; tek yuvarlama): piyano medyan hata 8.8 → 5.7 ms, 10 ms içinde %62 → %76; In the End %99. Dosya sonrası sessizlik analiz edilmez (25.5 → 10.2 sn). Paket `HooDooCut-Kurulum-v0.9.9.1.zip` (SHA-256 `DAA327F5…9DBB7AB`). Canlı doğrulandı. Release yok |
| 2026-10-14 | 0.9.9.0 | 0.9.9 | `9694c2b` | **Melodi notaları Spotify Basic Pitch ile** (panelde TF.js WASM, `client/lib/basicpitch`, 4.2 MB; eski DSP yedek). Kong referansıyla solo piyano F1 0.85 → 0.97, zaman hatası 9.9 → 4.4 ms. Canlı: piyano donma 1.1 sn, In the End 4.1 sn, görünür fazla blok yok. Paket `HooDooCut-Kurulum-v0.9.9.0.zip` (1.2 MB, SHA-256 `DE7F604C…466006`). Release yok |
| 2026-10-14 | 0.9.8.1 | 0.9.9 | `6d33228` | **Donma azaltıldı:** donma pahalı (DP tık düşürüp keser), fazla tıklar arası temiz bölümler kullanılır, hafif ağır çekim (≥ %70), kesim fazla tıktan 1 kare önce / 175 ms sonra. Canlı: piyano donma 27.5 → 6.5 sn, In the End 35.7 → 5.4 sn, görünür fazla blok yok. Paket `HooDooCut-Kurulum-v0.9.8.1.zip` (SHA-256 `AEAC1E08…28AE77`). Release yok |
| 2026-10-14 | 0.9.8.0 | 0.9.9 | `2d42efd` | Melodi notası solo piyano ile ayarlandı (atağa taşıma, sönüm eleme, yeniden vuruş, dB tabanı); **seçenek (c)**: uzun nota aralarında donma, donan karenin sesi silinir, fazla tık kuyruğu (150 ms) atlanır. Paket `HooDooCut-Kurulum-v0.9.8.0.zip` (SHA-256 `0EFC6A05…ECEB68`). Canlı doğrulandı (HDpiano). Release yok |
| 2026-10-14 | 0.9.7.0 | 0.9.9 | `6f9b613` | Melodi hedefi yeniden: riff notaları (sekizlik takip + perde değişimi), seçenek (b) fazla tıkları kesme, host'ta silme. HPSS ve riff filtresi kaldırıldı. Release yok |
| 2026-10-14 | 0.9.6.1 | 0.9.9 | `28fb7b1` | Melodi hedefi piyano riff'ine odaklı: sönüm ağırlığı + riff (tekrar) filtresi. Release yok |
| 2026-10-14 | 0.9.6.0 | 0.9.9 | `949eff0` | **Tık ritmi hedefi: Müzik melodisi** — HPSS nota tespiti (`detectNotes`) + DP tık→nota eşleşmesi (`alignToNotes`), bölge başı da ayarlanır. Release yok |
| 2026-10-14 | 0.9.5.2 | 0.9.9 | `db59c4e` | Tık ritmi: kilitli track'ler (müzik) işlem dışı; Premiere'in yüksek hız tavanı kabul edilip raporlanıyor, track'ler arası hız farkı senkron hatası. Release yok |
| 2026-10-14 | 0.9.5.1 | 0.9.9 | `dc3c08c` | Tık tespiti tepe tabanlı, tam bant: marker'lar tıkın atağında (eskiden 12–62 ms erken); doğal tık aralığı + uyarı; en kısa aralık ≥100 ms. Release yok |
| 2026-10-14 | 0.9.5.0 | 0.9.9 | `0e024ee` | **Tık ritmi modu** ([[HooDoo Cut Tık Ritmi]]); razor tam kare tick'iyle seek (tam sayı olmayan fps'te 1 kare erken kesme düzeldi); ES3 ayrılmış kelime regresyon testi; geçici hız testi kaldırıldı. Release yok |
| 2026-10-14 | 0.9.4.7 | 0.9.9 | — | Hız testine `b` eki (önce end, sonra hız) + kaynak in/out raporu. Release yok |
| 2026-10-14 | 0.9.4.6 | 0.9.9 | — | Hız testine `e` eki (DOM end ile süre ayarı). Release yok |
| 2026-10-14 | 0.9.4.5 | 0.9.9 | — | Hız testine `d` eki (p1 = hedef süre timecode). Release yok |
| 2026-10-14 | 0.9.4.4 | 0.9.9 | — | Hız testi tüm linkli parçalara uygular, `r` = ripple adayı. Release yok |
| 2026-10-14 | 0.9.4.3 | 0.9.9 | `026b0b1` | Hız testi linkli seçimi (V+A) kabul eder, tüm parçaları raporlar. Release yok |
| 2026-10-14 | 0.9.4.2 | 0.9.9 | `1c8f1e7` | Geçici "🧪 Hız testi" butonu: QE `setSpeed` imza/davranış tanısı ([[plans/2026-10-14-tik-ritmi\|tık ritmi planı]]). Release yok |
| 2026-10-14 | 0.9.4.1 | 0.9.9 | `90a7552` | **Ripple ile boşluk kapatma:** "sil + boşlukları kapat" + Toplu modda silme `ripple=true` ile tek native işlemde; tüm track'lerde konum doğrulaması. Eski motor ripple dönmezse CEP kompaksiyonuna düşer. Release yok |
| 2026-10-07 | 0.9.4.0 | 0.9.8 | `85002f9` | Windows `\\?\` extended-path proje/medya yolu normalize ([[reports/2026-10-07-uxp-path-identity\|rapor]]) |
| 2026-10-07 | 0.9.4.0 | 0.9.7 | `85002f9` | Ağ izni `domains: "all"` + kodda URL kısıtı; eski 0.9.6 kaydı kaldırıldı ([[reports/2026-10-07-uxp-permission\|rapor]]) |
| 2026-10-06 | 0.9.4.0 | 0.9.6 | `85002f9` | `127.0.0.1:*` izin denemesi — başarısız ([[reports/2026-10-06-uxp-network-hotfix\|rapor]]) |
| 2026-10-06 | 0.9.4.0 | 0.9.5 | `85002f9` | **Toplu (UXP) silme motoru**; kurulum paketi CCX içerir ([[reports/2026-10-06-toplu-motor\|rapor]]) |
| 2026-10-06 | 0.9.3.5 | — | `85002f9` | Premiere 26.5.2 klip silme `true` dönüşü başarı ([[reports/2026-10-06-hotfix\|rapor]]) |
| 2026-10-05 | 0.9.3.4 | — | `85002f9` | Stereo kanal ayrı filtre, kare hizalı sınırlar, 80 ms taşma kaldırıldı, tek tarama hazırlık, yapısal plan imzası, WAV önbelleği kaldırıldı, hata gizleme yok ([[reports/2026-10-05-gelistirme\|rapor]]) |
| 2026-06-25 | 0.9.3.3 | — | `749a6ea` | Konuşma bandı band-pass, histerezis çift-eşik, WAV önbelleği |
| 2026-06-16 | 0.9.3.2 | — | `574b37f` | Tek-tık otomatik güncelleme (junction'da kapalı) |
| 2026-06-15 | 0.9.3.1 | — | `cb293cd` | Modern UI + sürüm şeması düzeltmesi |
| 2026-06-15 | (0.9.4.0) | — | `4cc73e7` | Beat özelliği tamamen kaldırıldı |
| 2026-06-15 | 0.9.3.0 | — | `e51cc06` | CSV'den BPM entegrasyonu |
| 2026-06-15 | 0.9.2.0 | — | `ff4680a` | Tap tempo + manuel BPM ile faz-kilitli ritim |
| 2026-06-15 | — | — | `b22b955` | Test müziği üreteci |
| 2026-06-15 | 0.9.1.0 | — | `2470b95` | Müzik ritmi tespiti + 4 parçalı sürüm şeması |
| 2026-06-15 | — | — | `2f1df71` | Tek-tık kurulum (Kur.bat) + güncelleme kontrolü düzeltmeleri |
| 2026-06-15 | 0.9.0 | — | `b7975ea` | İlk sürüm |

> [!note] Sürüm numarası çakışması
> `4cc73e7` commit'i "v0.9.4.0" etiketini beat kaldırma için kullandı; hemen
> ardından `cb293cd` şemayı düzeltip 0.9.3.1'e döndü. Ekim 2026'daki toplu
> motor sürümü 0.9.4.0 ayrı bir sürümdür. GitHub'da `v0.9.4.0` tag'i varsa
> hangisini gösterdiği kontrol edilmeli (doğrulanmadı).

> [!info] Beat/BPM dönemi
> 0.9.1–0.9.3.0 arasında müzik ritmine göre kesim denendi; 2026-06-15'te tamamen kaldırıldı.

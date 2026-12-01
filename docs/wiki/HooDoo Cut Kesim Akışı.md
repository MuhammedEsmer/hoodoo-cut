---
type: konsept
title: HooDoo Cut Kesim Akışı
description: Yedek, çok-track razor, silme/susturma modları, link-güvenli kompaksiyon ve güvenlik kontrolleri.
tags: [hoodoo, hoodoo-cut, kesim, razor, extendscript]
proje: [hoodoo-cut]
sources:
  - com.hoodoocut/client/js/main.js
  - com.hoodoocut/host/index.jsx
created: 2026-10-11
updated: 2026-12-02
---

# HooDoo Cut Kesim Akışı

Kesim **parçalı** (partiler halinde) yürür; Premiere kilitlenmez, butonda canlı
ilerleme görünür. Sıra:

1. **Ön kontrol:** plan kimliği ([[HooDoo Cut Analiz Motoru#Plan kimliği]]),
   kilitli track (`ACS_trackLocked`; belirsizse durur), toplu mod seçiliyse
   UXP motorunun bağlı ve aynı proje/sequence'i görmesi. Bu kontroller **razor'dan önce** yapılır.
2. **Yedek sequence** (`ACS_backupSequence`, kapatılabilir). Hata → işlem durur.
3. **Çok-track razor:** `qeSequence.razor()` tek çağrıda tüm track'leri böler,
   linkleri korur. Kalibre SMPTE timecode hesabıyla hızlandırılmıştır.
   Hâlâ baskın maliyettir (kullanıcı logunda 734 çağrı / ~127 s).
4. **Hazırlık:** tüm sessizlik aralıkları için hedef klipler **bir kez**
   bulunur (`ACS_prepareClipAction`); aralığı aşan klip varsa silme başlamaz.
   0.9.3.4'te silme aşamasındaki start/end okumaları %77 azaldı.
5. **Uygulama (moda göre):**
   - *Sil ve boşlukları kapat* · *Sil, boşluk kalsın* · *Sustur* (ses klipleri
     disable, süre değişmez) · *Sadece kes*.
   - Silme motoru: **Toplu (UXP)** → [[HooDoo Cut Toplu Motor]]; **Klasik (CEP)** → partiler halinde `ACS_applyClipAction`.
6. **Boşluk kapatma = link-güvenli kompaksiyon** (`ACS_compactPrepare` /
   `ACS_compactApply`): önce her klibin hedefi hesaplanır, sonra her klip
   mevcut konumuna göre göreli taşınır — idempotent, çift kayma imkânsız.
   Unlink/relink yok (v0.7'de kaldırıldı).
   **Toplu (UXP) modda 0.9.4.1+:** bu adım yapılmaz; boşluklar silmeyle aynı
   native işlemde ripple ile kapanır ve konumlar doğrulanır ([[HooDoo Cut Toplu Motor]]).
   CEP kompaksiyonu Klasik modda ve ripple desteklemeyen eski motorda kullanılır.
   Not: kompaksiyon sırasında linkli klipler geçici olarak senkron dışı
   görünür (kırmızı +N işaretleri); partner taşınınca düzelir.

## Hızlı motor (0.9.9.9): yeni sequence, razor yok

Silme motoru **Hızlı (yeni sequence)** seçilirse yukarıdaki 2–6. adımlar yerine:

1. `ACS_beginEdit` plan kimliğini ve kilitleri doğrular; `ACS_exportSeqXml` sequence'i Final Cut Pro XML olarak yazar (`exportAsFinalCutProXML`).
2. Panel XML'i dönüştürür (`client/js/xmlcut.js`, `cutSequenceXml`):
   - Her track'te klipler kesim karelerinde bölünür; kesilen aralıktaki parçalar atılır.
   - "Sil ve boşlukları kapat"ta parçalar, marker'lar ve süre geri kaydırılır.
   - Kaynak in/out klibin kendi kare hızına göre hesaplanır; `pproTicks` nominal kare süresiyle ilerler (0.9.9.11: kare hızı tam olmayan kayıtta görüntü–ses kayması düzeltildi).
   - Stereo kliplerde `sourcetrack` akış sırasından kanal sırasına çevrilir (0.9.9.12: iki akışlı kayıtta A2 yanlış kanala gidiyordu).
   - Linkler aynı korunan aralıktaki parçaya yeniden bağlanır; medya tanımı ilk kullanılan parçaya taşınır.
   - Efekt ve anahtar kareler parçalara aynen kopyalanır (XML'de anahtar kare zamanı kaynak karesindedir).
3. `ACS_importSeqXml` sonucu proje panelindeki "HooDoo Cut" klasörüne içe aktarır ve yeni sequence'i ("<ad> kesilmiş") açar.
   - Kayıt kare hızı tam sayı değilse (OBS: 60.00024) XML'den kurulan sequence tam 60 olur; Premiere her kareyi yeniden örnekler (2x'te kasma, üst üste binen görüntü).
   - Bu yüzden içe aktarmanın eklediği medya kopyası sequence'in kare hızıyla yorumlanır (`ACS_conformImportedMedia`, 0.9.9.13). Kullanıcının asıl medyası değişmez.

- **Asıl sequence değişmez**; yedek adımı yoktur.
- **Yalnız "sil" modlarında** çalışır; Sustur ve Sadece kes normal yoldan gider.
- **Reddedilenler** (hata verir, hiçbir şey değişmez): geçiş (transition) içeren track, iç içe sequence, bölünmesi gereken hızı değiştirilmiş klip.
- **Bilinen yan etki:** Her çalıştırma proje paneline medyanın bir kopyasını ekler. XML'in taşımadığı efektler yeni sequence'te olmaz (ölçülmedi).
- **Neden:** QE razor'un süresi sequence'teki klip sayısıyla doğrusal büyür, toplam süre kesik sayısının karesiyle. Ölçüm: [[reports/2026-11-30-razor-olcum|razor ölçümü]].

## Kararlar

- **QE `Empty.remove` terk edildi** — "Unknown error" veriyordu; resmi API kompaksiyonu kullanılır.
- **Silme toleransı 80 ms → 1 µs** (0.9.3.4): eski tolerans sessizlik dışı kısa klibi de siliyordu.
- **Kısmi hata başarı sayılmaz:** yedek, razor, mute geri yükleme, kompaksiyon hataları işlemi durdurur.
- **Silme dönüşü:** `0`, `undefined` ve Premiere 26.5.2'nin döndürdüğü `true`
  başarıdır; `false`/diğer değer/exception durdurur (0.9.3.5, [[reports/2026-10-06-hotfix|hotfix]]).
- **Undo kapatılamaz/temizlenemez** — ExtendScript'te API yok; hız yalnız işlem sayısını azaltarak artar.

## Kapsam

Tüm sequence ya da timeline'da seçili klipler. Bölge bölge farklı şablon:
bölgeyi seç → şablon → analiz → kes, tekrarla. Analiz track'i seçimi yalnız
tespiti etkiler; kesim tüm track'lerde uygulanır.

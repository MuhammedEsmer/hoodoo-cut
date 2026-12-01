/*
 * HooDoo Cut - ExtendScript host (Premiere Pro icinde calisir)
 * NOT: Bu dosya ES3 ExtendScript'tir; JSON, let/const, arrow fn YOK.
 * Tum fonksiyonlar panel'e "OK|..." veya "ERR|..." formatinda string doner.
 * Turkce ozel karakter kullanma (encoding sorunu cikarir).
 *
 * Kesim akisi PARCALI calisir (uzun videolarda donmayi onlemek icin);
 * panel su fonksiyonlari kucuk partiler halinde arka arkaya cagirir:
 *   0) ACS_backupSequence (istege bagli yedek)
 *   1) ACS_razorBatch   - razor (hicbir sey kaymaz, sira serbest)
 *   2) ACS_removeBatch  - ripple'siz silme / ACS_muteBatch - susturma
 *   3) ACS_unlinkAll + ACS_compactBatch - bosluklari kapatma (resmi API,
 *      klipler sola kaydirilir; soldan saga islenir)
 *   4) ACS_relinkBatch  - video/ses parcalarini yeniden linkle
 * NOT: ACS_closeGapsBatch (QE Empty.remove) KULLANIMDAN KALKTI - kullanicinin
 * sequence'inde "Unknown error" veriyordu; referans icin duruyor.
 */

var ACS_TICKS_PER_SECOND = 254016000000; // Premiere'in sabit tick cozunurlugu

function ACS_ping() {
    try {
        return 'OK|pong|' + app.version;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

function ACS_getEnv() {
    try {
        if (!app.project) return 'ERR|Acik proje yok';
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok. Timeline acin.';
        var durSec = 0;
        try { durSec = parseFloat(seq.end) / ACS_TICKS_PER_SECOND; } catch (e1) {}
        // Track basina clip sayisi (panel ses/video secim listelerini kurar)
        var aCounts = [];
        for (var i = 0; i < seq.audioTracks.numTracks; i++) {
            var c = 0;
            try { c = seq.audioTracks[i].clips.numItems; } catch (eC) {}
            aCounts.push(c);
        }
        var vCounts = [];
        for (var j = 0; j < seq.videoTracks.numTracks; j++) {
            var cv = 0;
            try { cv = seq.videoTracks[j].clips.numItems; } catch (eV) {}
            vCounts.push(cv);
        }
        return 'OK|' + app.project.name +
               '|' + seq.name +
               '|' + seq.videoTracks.numTracks +
               '|' + seq.audioTracks.numTracks +
               '|' + durSec +
               '|' + aCounts.join(',') +
               '|' + vCounts.join(',');
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* Timeline'da secili cliplerin zaman araliklarini doner: "s1,e1;s2,e2" (saniye).
 * Bolge bolge farkli mod uygulamak icin kullanilir. */
function ACS_getSelection() {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var sel = seq.getSelection();
        if (!sel || sel.length === 0) return 'ERR|Secili clip yok';
        var parts = [];
        for (var i = 0; i < sel.length; i++) {
            try {
                var it = sel[i];
                if (it.mediaType === 'Empty') continue;
                parts.push(it.start.seconds + ',' + it.end.seconds);
            } catch (e1) { throw e1; }
        }
        if (parts.length === 0) return 'ERR|Secili clip yok';
        var context = ACS_getAnalysisContext();
        if (context.split('|')[0] !== 'OK') return context;
        return 'OK|' + parts.join(';') + '|' + context.split('|')[1];
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* ---- Analiz icin track secimi (gecici mute) ----
 * Secilmeyen ses track'leri mute edilir -> export mix'ine girmezler.
 * Analiz bitince ACS_restoreMutes ile eski durum geri yuklenir. */

var ACS_savedMutes = null;

/* setMute API'si surume gore parametre alabilir ya da toggle olabilir;
 * her durumda isMuted() ile DOGRULAYARAK ayarla. */
function ACS_setTrackMute(tr, wantMuted) {
    try {
        var cur = tr.isMuted();
        if (cur === wantMuted) return true;
        try { tr.setMute(wantMuted ? 1 : 0); } catch (e1) {}
        try { if (tr.isMuted() === wantMuted) return true; } catch (e2) {}
        try { tr.setMute(); } catch (e3) {} // belki parametresiz toggle
        try { return tr.isMuted() === wantMuted; } catch (e4) {}
    } catch (e) {}
    return false;
}

function ACS_muteForAnalysis(includeStr) {
    try {
        if (ACS_savedMutes) {
            var restored = ACS_restoreMutes();
            if (restored.split('|')[0] !== 'OK') return restored;
        }
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var include = {};
        var parts = ('' + includeStr).split(',');
        for (var i = 0; i < parts.length; i++) {
            var n = parseInt(parts[i], 10);
            if (!isNaN(n)) include[n] = true;
        }
        ACS_savedMutes = [];
        var changed = 0, failed = 0;
        for (var t = 0; t < seq.audioTracks.numTracks; t++) {
            var tr = seq.audioTracks[t];
            var was = tr.isMuted();
            ACS_savedMutes.push({ ref: tr, muted: was });
        }
        for (var j = 0; j < ACS_savedMutes.length; j++) {
            var saved = ACS_savedMutes[j];
            var was = saved.muted;
            var want = include[j] ? false : true;
            if (was !== want) {
                if (ACS_setTrackMute(saved.ref, want)) changed++;
                else failed++;
            }
        }
        return 'OK|' + changed + '|' + failed;
    } catch (e) {
        var recovery = ACS_restoreMutes();
        return 'ERR|' + e.toString() + (recovery.split('|')[0] === 'OK' ? '' : '; ' + recovery);
    }
}

function ACS_restoreMutes() {
    try {
        if (!ACS_savedMutes) return 'OK|0';
        var n = 0, pending = [];
        for (var t = 0; t < ACS_savedMutes.length; t++) {
            var saved = ACS_savedMutes[t];
            if (ACS_setTrackMute(saved.ref, saved.muted)) n++;
            else pending.push(saved);
        }
        if (pending.length) {
            ACS_savedMutes = pending;
            return 'ERR|' + pending.length + ' track mute geri yuklenemedi';
        }
        ACS_savedMutes = null;
        return 'OK|' + n;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* ---- Export ---- */

/* Coklu preset deneyen export: presetsStr "yol1||yol2||..." formatinda.
 * Ilk calisani kullanir, hicbiri olmazsa tum denemelerin hatasini doner. */
function ACS_exportAudio2(outPath, presetsStr) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';

        var old = new File(outPath);
        if (old.exists) { try { old.remove(); } catch (e0) {} }

        var presets = ('' + presetsStr).split('||');
        var attempts = [];
        for (var i = 0; i < presets.length; i++) {
            var pf = new File(presets[i]);
            if (!pf.exists) { attempts.push('p' + i + ':dosya yok'); continue; }
            var res = '';
            try {
                res = seq.exportAsMediaDirect(outPath, pf.fsName, 0); // 0 = tum sequence
            } catch (e1) {
                res = 'exception: ' + e1.toString();
            }
            var f = new File(outPath);
            if (f.exists && f.length > 1000) {
                return 'OK|' + outPath + '|' + f.length + '|preset' + i;
            }
            attempts.push('p' + i + ':' + res);
        }
        return 'ERR|' + attempts.join(' ~ ');
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* Yedek plan: Adobe Media Encoder kuyruguyla export. Asenkron calisir;
 * panel dosyanin olusmasini bekler (poll). */
function ACS_exportAudioAME(outPath, presetPath) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var pf = new File(presetPath);
        if (!pf.exists) return 'ERR|Preset yok: ' + presetPath;

        var old = new File(outPath);
        if (old.exists) { try { old.remove(); } catch (e0) {} }

        app.encoder.launchEncoder();
        // (sequence, cikti, preset, workArea=0 tum sequence, bitince kuyruktan sil=1)
        var jobId = app.encoder.encodeSequence(seq, outPath, pf.fsName, 0, 1);
        app.encoder.startBatch();
        return 'OK|' + jobId;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* ---- Ortak yardimcilar ---- */

function ACS_parseSilences(silStr) {
    var out = [];
    var parts = ('' + silStr).split(';');
    for (var i = 0; i < parts.length; i++) {
        if (!parts[i]) continue;
        var se = parts[i].split(',');
        if (se.length !== 2) continue;
        var s = parseFloat(se[0]);
        var e = parseFloat(se[1]);
        if (!isNaN(s) && !isNaN(e) && e > s) out.push({ start: s, end: e });
    }
    return out;
}

/* Icinde clip olan track indekslerini bul (bos track'lere razor atmak israf) */
function ACS_getContentTrackIndices(seq) {
    var v = [], a = [], i;
    for (i = 0; i < seq.videoTracks.numTracks; i++) {
        if (seq.videoTracks[i].clips.numItems > 0) v.push(i);
    }
    for (i = 0; i < seq.audioTracks.numTracks; i++) {
        if (seq.audioTracks[i].clips.numItems > 0) a.push(i);
    }
    return { v: v, a: a };
}

function ACS_razorAllTracksAt(seq, qeSeq, seconds, tracks) {
    // Player'i tasiyip CTI timecode'unu oku: timecode formati/drop-frame otomatik dogru olur
    var t = new Time();
    t.seconds = seconds;
    seq.setPlayerPosition(t.ticks);
    ACS_razorTracksAtTimecode(qeSeq, qeSeq.CTI.timecode, tracks);
}

/* QE item zamanlari surume gore .secs ya da .seconds olabiliyor */
function ACS_qeItemSec(timeObj) {
    try {
        if (timeObj.secs !== undefined) return timeObj.secs;
        if (timeObj.seconds !== undefined) return timeObj.seconds;
    } catch (e) {}
    return null;
}

function ACS_pad2(n) { return (n < 10 ? '0' : '') + n; }

/* Kare numarasini timecode stringine cevir (drop-frame destekli, standart
 * SMPTE algoritmasi). fps: gercek fps (29.97 gibi), fpsR: yuvarlanmis. */
function ACS_frameToTimecode(frameNumber, fps, dropFrame) {
    var fpsR = Math.round(fps);
    var fn = frameNumber;
    if (dropFrame && (fpsR === 30 || fpsR === 60)) {
        var dropPer = (fpsR === 30) ? 2 : 4;
        var per10Min = Math.round(fps * 600);          // 30DF: 17982
        var perMin = fpsR * 60 - dropPer;              // 30DF: 1798
        var d = Math.floor(fn / per10Min);
        var m = fn % per10Min;
        if (m > dropPer) {
            fn += (dropPer * 9 * d) + dropPer * Math.floor((m - dropPer) / perMin);
        } else {
            fn += dropPer * 9 * d;
        }
    }
    var ff = fn % fpsR;
    var totalSec = Math.floor(fn / fpsR);
    var ss = totalSec % 60;
    var mm = Math.floor(totalSec / 60) % 60;
    var hh = Math.floor(totalSec / 3600);
    var sep = dropFrame ? ';' : ':';
    return ACS_pad2(hh) + sep + ACS_pad2(mm) + sep + ACS_pad2(ss) + sep + ACS_pad2(ff);
}

/* ---- Faz 1: Razor (parcali) ----
 * boundariesStr: "b1;b2;b3" (saniye). Hicbir sey kaymadigi icin sira serbest.
 *
 * Hiz: player'i her sinira tasiyip CTI okumak cok pahali (uzun videolarda
 * dakikalar). Bunun yerine parti basina BIR kalibrasyon seek'i yapilir:
 * hesapladigimiz timecode CTI ile birebir tutuyorsa partinin kalani saf
 * matematikle uretilir (fast mode). Tutmazsa eski guvenli yontem kullanilir. */
function ACS_razorBatch(boundariesStr, tracksMode) {
    try {
        ACS_checkEditSequence();
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        app.enableQE();
        var qeSeq = qe.project.getActiveSequence();
        if (!qeSeq) return 'ERR|QE sequence alinamadi';

        var seqDur = parseFloat(seq.end) / ACS_TICKS_PER_SECOND;
        var parts = ('' + boundariesStr).split(';');
        var bs = [];
        var skipped = 0;
        for (var i = 0; i < parts.length; i++) {
            var b = parseFloat(parts[i]);
            if (isNaN(b)) continue;
            if (b <= 0.01 || b >= seqDur - 0.01) { skipped++; continue; }
            bs.push(b);
        }
        if (bs.length === 0) return 'OK|0|' + skipped + '|0||seek';

        // Kalibrasyon: ilk sinira seek yap, CTI'yi hesabimizla karsilastir.
        // Seek tam kare tick'iyle yapilir: tam sayi olmayan fps'te (60.00024 gibi)
        // saniye->tick donusumu kare sinirinin altina dusup bir kare erken kesiyordu.
        var fps = ACS_TICKS_PER_SECOND / parseFloat(seq.timebase);
        function frameTicks(sec) { return String(Math.round(sec * fps) * parseFloat(seq.timebase)); }
        seq.setPlayerPosition(frameTicks(bs[0]));
        var cti = qeSeq.CTI.timecode;
        var dropFrame = cti.indexOf(';') >= 0;
        var mode = 'seek';
        if (cti === ACS_frameToTimecode(Math.floor(bs[0] * fps + 1e-6), fps, dropFrame)) {
            mode = 'floor';
        } else if (cti === ACS_frameToTimecode(Math.round(bs[0] * fps), fps, dropFrame)) {
            mode = 'round';
        }

        var tracks = ACS_getContentTrackIndices(seq);
        // Sustur modu yalniz ses kliplerini etkiler; videoyu kesmeye gerek yok
        if (tracksMode === 'audio') tracks = { v: [], a: tracks.a };

        // PERFORMANS: qeSeq.razor(tc) TUM track'leri TEK cagrida boler ve
        // linkleri korur (native cut davranisi). Track basina ayri razor'a
        // gore ~3x az cagri. Sustur modunda (sadece ses) per-track kalir.
        var useSeqRazor = (tracksMode !== 'audio');
        if (useSeqRazor) {
            try { useSeqRazor = (typeof qeSeq.razor === 'function'); }
            catch (eC) { useSeqRazor = false; }
        }

        var done = 0, errors = 0, firstErr = '';
        for (var k = 0; k < bs.length; k++) {
            try {
                var tc2;
                if (mode === 'seek') {
                    seq.setPlayerPosition(frameTicks(bs[k]));
                    tc2 = qeSeq.CTI.timecode;
                } else {
                    var frame = (mode === 'floor')
                        ? Math.floor(bs[k] * fps + 1e-6)
                        : Math.round(bs[k] * fps);
                    tc2 = ACS_frameToTimecode(frame, fps, dropFrame);
                }
                if (useSeqRazor) qeSeq.razor(tc2);
                else ACS_razorTracksAtTimecode(qeSeq, tc2, tracks);
                done++;
            } catch (e1) {
                return 'ERR|Razor durduruldu (' + done + ' sinir tamamlandi): ' + e1.toString();
            }
        }
        return 'OK|' + done + '|' + skipped + '|' + errors + '|' + firstErr + '|' + mode +
               ' ' + (useSeqRazor ? 'seqrazor' : ('pertrack V' + tracks.v.length + '+A' + tracks.a.length));
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

function ACS_razorTracksAtTimecode(qeSeq, tc, tracks) {
    var i, tr;
    for (i = 0; i < tracks.v.length; i++) {
        tr = qeSeq.getVideoTrackAt(tracks.v[i]);
        if (!tr) throw new Error('QE video track alinamadi');
        tr.razor(tc);
    }
    for (i = 0; i < tracks.a.length; i++) {
        tr = qeSeq.getAudioTrackAt(tracks.a[i]);
        if (!tr) throw new Error('QE ses track alinamadi');
        tr.razor(tc);
    }
}

/* ---- Faz 3 (v0.7): Link-guvenli kompaksiyon ----
 * Eski yaklasim unlink -> move -> relink yapiyordu; relink yavas ve buglu.
 * Yeni: HIC unlink YOK. Iki adim:
 *   ACS_compactPrepare: her klibin HEDEF pozisyonunu (orijinal - onceki
 *     kesimlerin toplami) bir kez hesaplar, global listede tutar.
 *   ACS_compactApply: her klibi MEVCUT pozisyonuna gore goreli tasir
 *     (delta = hedef - mevcut). Idempotent: linkli partner zaten tasidiysa
 *     delta~0 cikar, no-op olur; tasimadiysa biz tasiriz. Boylece linkin
 *     klipleri birlikte tasiyip tasimadigini BILMEK ZORUNDA degiliz ve cift
 *     tasima imkansiz. Linkler hic bozulmadigi icin relink de gereksiz.
 * Kesimler razor ile AYNI kare gridine snap'lenir ki bosluklar tam kapansin. */

var ACS_moveTargets = null;
var ACS_moveEps = 0.02;

function ACS_compactPrepare(cutsStr, tcMode) {
    try {
        ACS_checkEditSequence();
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var cuts = ACS_parseSilences(cutsStr);
        ACS_moveTargets = [];
        if (cuts.length === 0) return 'OK|0|0';

        var fps = ACS_TICKS_PER_SECOND / parseFloat(seq.timebase);
        ACS_moveEps = 0.5 / fps; // yarim kare toleransi
        var i;
        // Panel kesimleri onceden kareye hizalar; tekrar yuvarlama kayma uretir.
        cuts.sort(function (a, b) { return a.start - b.start; });

        var prefixEnd = [], prefixTot = [];
        var acc = 0;
        for (i = 0; i < cuts.length; i++) {
            acc += cuts[i].end - cuts[i].start;
            prefixEnd.push(cuts[i].end);
            prefixTot.push(acc);
        }
        var EPS = 0.000001;
        function offsetFor(s) {
            var lo = 0, hi = prefixEnd.length - 1, ans = 0;
            while (lo <= hi) {
                var mid = (lo + hi) >> 1;
                if (prefixEnd[mid] <= s + EPS) { ans = prefixTot[mid]; lo = mid + 1; }
                else hi = mid - 1;
            }
            return ans;
        }

        var tracks = ACS_getContentTrackIndices(seq);
        var lists = [], t;
        for (t = 0; t < tracks.v.length; t++) lists.push(seq.videoTracks[tracks.v[t]]);
        for (t = 0; t < tracks.a.length; t++) lists.push(seq.audioTracks[tracks.a[t]]);

        var total = 0;
        for (t = 0; t < lists.length; t++) {
            var track = lists[t];
            var cnt = track.clips.numItems;
            for (var c = 0; c < cnt; c++) {
                total++;
                try {
                    var item = track.clips[c];
                    var s = item.start.seconds;
                    var off = offsetFor(s);
                    if (off > 0.0005) {
                        ACS_moveTargets.push({ ref: item, target: s - off });
                    }
                } catch (eI) { throw eI; }
            }
        }
        return 'OK|' + ACS_moveTargets.length + '|' + total;
    } catch (e) {
        ACS_moveTargets = null;
        return 'ERR|' + e.toString();
    }
}

function ACS_compactApply(from, count) {
    try {
        ACS_checkEditSequence();
        if (!ACS_moveTargets) return 'ERR|compactPrepare cagrilmadi (global bos)';
        var f = parseInt(from, 10) || 0;
        var n = parseInt(count, 10) || 60;
        var to = Math.min(f + n, ACS_moveTargets.length);
        var moved = 0, errors = 0, firstErr = '';
        for (var i = f; i < to; i++) {
            var mt = ACS_moveTargets[i];
            try {
                var cur = mt.ref.start.seconds;       // partner zaten tasimis olabilir
                var delta = mt.target - cur;
                if (delta < -ACS_moveEps || delta > ACS_moveEps) {
                    mt.ref.move(delta);
                    if (Math.abs(mt.ref.start.seconds - mt.target) > ACS_moveEps) {
                        throw new Error('Klip hedef konuma tasinamadi');
                    }
                    moved++;
                }
            } catch (eM) {
                return 'ERR|' + eM.toString();
            }
        }
        return 'OK|' + (to - f) + '|' + moved + '|' + ACS_moveTargets.length +
               '|' + errors + '|' + firstErr;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* ---- Faz 2: Ripple'siz silme (parcali) ----
 * Track basina clip listesi BIR KEZ okunur (snapshot), eslestirme bellekte
 * merge-scan ile yapilir. Eski O(aralik x clip) DOM taramasi uzun videolarda
 * donduruyordu; bu surum O(aralik + clip). Ripple olmadigi icin hicbir sey
 * kaymaz, partiler arasi tutarlilik garantili. */
var ACS_editSequenceID = null;
var ACS_clipAction = null;

/* Premiere'in resmi Track DOM'u kilit bilgisini sunmayabilir; QE'ye dus.
 * Bilinmeyen durum kilitsiz varsayilmaz. */
function ACS_trackLocked(track, group, index) {
    if (typeof track.isLocked === 'function') return !!track.isLocked();
    app.enableQE();
    var qeSeq = qe.project.getActiveSequence();
    if (!qeSeq) throw new Error('Track kilidi okunamadi: QE sequence yok');
    var qeTrack = group === 0 ? qeSeq.getVideoTrackAt(index) : qeSeq.getAudioTrackAt(index);
    if (!qeTrack || typeof qeTrack.isLocked !== 'function') throw new Error('Track kilidi okunamadi');
    var locked = qeTrack.isLocked();
    if (locked !== true && locked !== false && locked !== 0 && locked !== 1) {
        throw new Error('Track kilit durumu belirsiz');
    }
    return !!locked;
}

/* Yapısal kimlik: ad ve sure ayni kalsa bile farkli sequence/kaynak/yerlesim
 * eski analizi gecersiz kilar. Ses efekti degisiklikleri icin tekrar analiz gerekir. */
function ACS_getAnalysisContext() {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var parts = [app.project.path, seq.sequenceID, seq.timebase, seq.end, seq.zeroPoint, seq.videoDisplayFormat];
        var groups = [seq.videoTracks, seq.audioTracks];
        for (var g = 0; g < groups.length; g++) {
            parts.push(groups[g].numTracks);
            for (var t = 0; t < groups[g].numTracks; t++) {
                var track = groups[g][t];
                parts.push(track.clips.numItems > 0 ? ACS_trackLocked(track, g, t) : '',
                    g === 1 ? track.isMuted() : '', track.clips.numItems);
                for (var c = 0; c < track.clips.numItems; c++) {
                    var it = track.clips[c];
                    parts.push(it.nodeId, it.start.seconds, it.end.seconds,
                        it.inPoint.seconds, it.outPoint.seconds, it.disabled);
                    if (typeof it.getSpeed === 'function') parts.push(it.getSpeed(), it.isSpeedReversed());
                    if (it.projectItem) parts.push(it.projectItem.nodeId, it.projectItem.getMediaPath());
                }
            }
        }
        // Uzun timeline kimligini CEP koprusune sabit boyutta aktar.
        var value = parts.join('\n'), h1 = 2166136261, h2 = 5381;
        for (var i = 0; i < value.length; i++) {
            h1 = ((h1 << 5) - h1) ^ value.charCodeAt(i);
            h2 = ((h2 << 5) + h2) ^ value.charCodeAt(i);
        }
        return 'OK|' + (h1 >>> 0) + ':' + (h2 >>> 0) + ':' + value.length +
            '|' + (ACS_TICKS_PER_SECOND / parseFloat(seq.timebase));
    } catch (e) { return 'ERR|' + e.toString(); }
}

function ACS_beginEdit(expectedContext, manage) {
    ACS_endEdit();
    var context = ACS_getAnalysisContext();
    if (context.split('|')[0] !== 'OK') return context;
    if (context.split('|')[1] !== expectedContext) return 'ERR|Timeline degisti. Tekrar analiz edin.';
    var seq = app.project.activeSequence;
    var groups = manage === 'mute' ? [seq.audioTracks] : [seq.videoTracks, seq.audioTracks];
    // Tik ritminde ve nefes kismada kilitli track (orn. muzik) bilerek islem disi birakilir.
    if (manage === 'tick' || manage === 'breath') groups = [];
    for (var g = 0; g < groups.length; g++) {
        for (var t = 0; t < groups[g].numTracks; t++) {
            var track = groups[g][t];
            if (track.clips.numItems > 0 && ACS_trackLocked(track, manage === 'mute' ? 1 : g, t)) {
                return 'ERR|Islemden once ilgili track kilitlerini acin';
            }
        }
    }
    ACS_editSequenceID = app.project.activeSequence.sequenceID;
    return 'OK';
}

function ACS_endEdit() {
    ACS_editSequenceID = null;
    ACS_clipAction = null;
    ACS_moveTargets = null;
    return 'OK';
}

function ACS_checkEditSequence() {
    if (ACS_editSequenceID !== null && (!app.project.activeSequence ||
        app.project.activeSequence.sequenceID !== ACS_editSequenceID)) {
        throw new Error('Aktif sequence degisti. Islem durduruldu.');
    }
}

/* Butun araliklar icin tek DOM taramasi. Ripple olmadan referanslar kalir. */
function ACS_prepareClipAction(silencesStr, action) {
    try {
        ACS_checkEditSequence();
        ACS_clipAction = null;
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        if (action !== 'remove' && action !== 'mute') return 'ERR|Gecersiz klip islemi';
        var ivs = ACS_parseSilences(silencesStr);
        ivs.sort(function (a, b) { return a.start - b.start; });
        var targets = [], EPS = 0.000001;
        var groups = action === 'mute' ? [seq.audioTracks] : [seq.videoTracks, seq.audioTracks];
        for (var g = 0; g < groups.length; g++) {
            for (var t = 0; t < groups[g].numTracks; t++) {
                var track = groups[g][t];
                if (track.clips.numItems > 0 && ACS_trackLocked(track, action === 'mute' ? 1 : g, t)) {
                    throw new Error('Ilgili track kilitli; islem durduruldu');
                }
                var snap = [];
                for (var c = 0; c < track.clips.numItems; c++) {
                    var it = track.clips[c];
                    snap.push({ ref: it, s: it.start.seconds, e: it.end.seconds,
                                g: action === 'mute' ? 1 : g, t: t });
                }
                snap.sort(function (a, b) { return a.s - b.s; });
                var trackTargets = [], k = 0;
                for (var i = 0; i < snap.length; i++) {
                    var sn = snap[i];
                    while (k < ivs.length && ivs[k].end < sn.s + EPS) k++;
                    if (k < ivs.length && sn.s >= ivs[k].start - EPS && sn.e <= ivs[k].end + EPS) {
                        trackTargets.push(sn);
                    } else if (k < ivs.length && sn.s < ivs[k].end - EPS && sn.e > ivs[k].start + EPS) {
                        throw new Error('Kesim sinirini asan klip bulundu; razor sonucunu kontrol edin.');
                    }
                }
                for (var r = trackTargets.length - 1; r >= 0; r--) targets.push(trackTargets[r]);
            }
        }
        ACS_clipAction = { targets: targets, action: action, next: 0, sequenceID: seq.sequenceID };
        return 'OK|' + targets.length;
    } catch (e) { ACS_clipAction = null; return 'ERR|' + e.toString(); }
}

/* URI escaping keeps paths and arbitrary names outside the pipe protocol. */
function ACS_getBulkIdentity() {
    try {
        ACS_checkEditSequence();
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        return 'OK|' + encodeURIComponent(app.project.path) + '|' + encodeURIComponent(seq.sequenceID);
    } catch (e) { return 'ERR|' + e.toString(); }
}

function ACS_getBulkPlan() {
    try {
        ACS_checkEditSequence();
        var job = ACS_clipAction;
        if (!job || job.action !== 'remove' || job.next !== 0) return 'ERR|Silme plani hazir degil';
        var lines = [ACS_getBulkIdentity()], checkedTracks = {};
        if (lines[0].indexOf('OK|') !== 0) return lines[0];
        for (var i = 0; i < job.targets.length; i++) {
            var sn = job.targets[i];
            var seq = app.project.activeSequence;
            var track = (sn.g === 0 ? seq.videoTracks : seq.audioTracks)[sn.t];
            var key = sn.g + ':' + sn.t;
            if (!checkedTracks[key]) {
                if (ACS_trackLocked(track, sn.g, sn.t)) throw new Error('Hedef track kilitli');
                checkedTracks[key] = true;
            }
            if (Math.abs(sn.ref.start.seconds - sn.s) > 0.000001 ||
                Math.abs(sn.ref.end.seconds - sn.e) > 0.000001) throw new Error('Hedef klip degisti');
            var source = sn.ref.projectItem;
            lines.push([sn.g, sn.t, sn.s, sn.e, sn.ref.inPoint.seconds, sn.ref.outPoint.seconds,
                encodeURIComponent(source.getMediaPath()), encodeURIComponent(source.name || '')].join(','));
        }
        return lines.join('\n');
    } catch (e) { return 'ERR|' + e.toString(); }
}

function ACS_applyClipAction(from, count) {
    try {
        ACS_checkEditSequence();
        var job = ACS_clipAction;
        if (!job) return 'ERR|Klip islemi hazirlanmadi';
        if (!app.project.activeSequence || app.project.activeSequence.sequenceID !== job.sequenceID) {
            return 'ERR|Aktif sequence degisti';
        }
        var f = parseInt(from, 10), n = parseInt(count, 10);
        if (f !== job.next || !(n > 0)) return 'ERR|Gecersiz klip partisi';
        var to = Math.min(f + n, job.targets.length), changed = 0;
        for (var i = f; i < to; i++) {
            var sn = job.targets[i];
            if (Math.abs(sn.ref.start.seconds - sn.s) > 0.000001 ||
                Math.abs(sn.ref.end.seconds - sn.e) > 0.000001) throw new Error('Hedef klip yeri degisti');
            if (job.action === 'remove') {
                // Host surumune gore basari 0 veya true; eski host'larda undefined olabilir.
                var result = sn.ref.remove(false, false);
                if (result !== undefined && result !== 0 && result !== true) {
                    throw new Error('Klip silinemedi: ' + result);
                }
            } else {
                sn.ref.disabled = true;
                if (!sn.ref.disabled) throw new Error('Klip susturulamadi');
            }
            changed++;
            job.next = i + 1;
        }
        return 'OK|' + (to - f) + '|' + changed + '|' + job.targets.length;
    } catch (e) { ACS_clipAction = null; return 'ERR|' + e.toString(); }
}

function ACS_removeBatch(silencesStr) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var ivs = ACS_parseSilences(silencesStr);
        if (ivs.length === 0) return 'OK|0';
        ivs.sort(function (a, b) { return a.start - b.start; });

        var EPS = 0.000001; // yalniz kayan nokta toleransi; komsu kareleri silme
        var removed = 0;
        var groups = [seq.videoTracks, seq.audioTracks];
        for (var g = 0; g < groups.length; g++) {
            var tracks = groups[g];
            for (var t = 0; t < tracks.numTracks; t++) {
                var track = tracks[t];
                try { if (track.isLocked()) continue; } catch (eL) {}

                // 1) Anlik goruntu: DOM'a track basina tek gecis
                var snap = [];
                var n = track.clips.numItems;
                for (var c = 0; c < n; c++) {
                    try {
                        var it = track.clips[c];
                        snap.push({ ref: it, s: it.start.seconds, e: it.end.seconds });
                    } catch (eS) {}
                }
                snap.sort(function (a, b) { return a.s - b.s; });

                // 2) Merge-scan: iki sirali liste tek gecis
                var toRemove = [];
                var k = 0;
                for (var si = 0; si < snap.length; si++) {
                    var sn = snap[si];
                    while (k < ivs.length && ivs[k].end + EPS < sn.s) k++;
                    for (var kk = k; kk < ivs.length && ivs[kk].start - EPS <= sn.s; kk++) {
                        if (sn.s >= ivs[kk].start - EPS && sn.e <= ivs[kk].end + EPS) {
                            toRemove.push(sn.ref);
                            break;
                        }
                    }
                }

                // 3) Sondan basa sil (index kaymasi olmasin)
                for (var r = toRemove.length - 1; r >= 0; r--) {
                    toRemove[r].remove(false, false); removed++;
                }
            }
        }
        return 'OK|' + removed;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* ---- Faz 2b: Susturma (parcali) ----
 * Sessizlik araligina oturan SES kliplerini devre disi birakir (disabled).
 * Hicbir sey kaymaz; "Mute silences" davranisi. removeBatch ile ayni
 * snapshot + merge-scan yaklasimi. */
function ACS_muteBatch(silencesStr) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var ivs = ACS_parseSilences(silencesStr);
        if (ivs.length === 0) return 'OK|0';
        ivs.sort(function (a, b) { return a.start - b.start; });

        var EPS = 0.000001;
        var muted = 0;
        var tracks = seq.audioTracks;
        for (var t = 0; t < tracks.numTracks; t++) {
            var track = tracks[t];
            try { if (track.isLocked()) continue; } catch (eL) {}

            var snap = [];
            var n = track.clips.numItems;
            for (var c = 0; c < n; c++) {
                try {
                    var it = track.clips[c];
                    snap.push({ ref: it, s: it.start.seconds, e: it.end.seconds });
                } catch (eS) {}
            }
            snap.sort(function (a, b) { return a.s - b.s; });

            var k = 0;
            for (var si = 0; si < snap.length; si++) {
                var sn = snap[si];
                while (k < ivs.length && ivs[k].end + EPS < sn.s) k++;
                for (var kk = k; kk < ivs.length && ivs[kk].start - EPS <= sn.s; kk++) {
                    if (sn.s >= ivs[kk].start - EPS && sn.e <= ivs[kk].end + EPS) {
                        sn.ref.disabled = true; muted++;
                        break;
                    }
                }
            }
        }
        return 'OK|' + muted;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* ---- Faz 3 (yeni): Kompaksiyon — bosluklari kapatma ----
 * QE Empty.remove bu kullanicinin sequence'inde "Unknown error" veriyor;
 * bunun yerine RESMI API ile kalan klipler sola kaydirilir:
 * yeni pozisyon = eski pozisyon - (clip'ten once biten kesimlerin toplami).
 * Kesim sinirlari razor'la AYNI kare hizalamasina oturtulur (tcMode), boylece
 * kaydirma miktarlari tam kare kati olur ve klipler boşluksuz birlesir.
 * Klipler soldan saga islenir: sola tasinan klip her zaman bosalmis alana gider.
 * ONEMLI: cagirmadan once ACS_unlinkAll ile linkler cozulmeli, yoksa linkli
 * partner birlikte suruklenip cift kayma olur. */

function ACS_snapSec(x, fps, tcMode) {
    if (tcMode === 'round') return Math.round(x * fps) / fps;
    return Math.floor(x * fps + 1e-6) / fps;
}

function ACS_compactBatch(cutsStr, globalFrom, count, tcMode) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var cuts = ACS_parseSilences(cutsStr);
        if (cuts.length === 0) return 'OK|0|0|0|0|';
        var fps = ACS_TICKS_PER_SECOND / parseFloat(seq.timebase);
        var i;
        for (i = 0; i < cuts.length; i++) {
            cuts[i].start = ACS_snapSec(cuts[i].start, fps, tcMode);
            cuts[i].end = ACS_snapSec(cuts[i].end, fps, tcMode);
        }
        cuts.sort(function (a, b) { return a.start - b.start; });

        // kumulatif kesim toplami (binary search ile sorgulanir)
        var prefixEnd = [], prefixTot = [];
        var acc = 0;
        for (i = 0; i < cuts.length; i++) {
            acc += cuts[i].end - cuts[i].start;
            prefixEnd.push(cuts[i].end);
            prefixTot.push(acc);
        }
        var EPS = 0.05;
        function offsetFor(s) {
            var lo = 0, hi = prefixEnd.length - 1, ans = 0;
            while (lo <= hi) {
                var mid = (lo + hi) >> 1;
                if (prefixEnd[mid] <= s + EPS) { ans = prefixTot[mid]; lo = mid + 1; }
                else hi = mid - 1;
            }
            return ans;
        }

        var tracks = ACS_getContentTrackIndices(seq);
        var lists = [], t;
        for (t = 0; t < tracks.v.length; t++) lists.push(seq.videoTracks[tracks.v[t]]);
        for (t = 0; t < tracks.a.length; t++) lists.push(seq.audioTracks[tracks.a[t]]);

        var total = 0;
        for (t = 0; t < lists.length; t++) total += lists[t].clips.numItems;

        var from = parseInt(globalFrom, 10) || 0;
        var n = parseInt(count, 10) || 60;
        var idx = 0, processed = 0, movedCount = 0, errors = 0, firstErr = '';

        for (t = 0; t < lists.length; t++) {
            if (processed >= n) break;
            var track = lists[t];
            var cnt = track.clips.numItems;
            if (idx + cnt <= from) { idx += cnt; continue; }
            for (var c = 0; c < cnt; c++) {
                if (idx < from) { idx++; continue; }
                if (processed >= n) break;
                idx++;
                processed++;
                try {
                    var item = track.clips[c];
                    var s = item.start.seconds;
                    var off = offsetFor(s);
                    if (off <= 0.0005) continue; // ilk kesimden onceki clipler kaymaz
                    item.move(-off); // resmi API: saniye cinsinden goreli kaydirma
                    var after = item.start.seconds;
                    if (Math.abs(after - (s - off)) > 0.05) {
                        // move beklenmedik davrandi: tek clip etkilenmisken DURDUR
                        return 'ERR|move dogrulanamadi: beklenen ' + (s - off).toFixed(3) +
                               ' gerceklesen ' + after.toFixed(3) + ' (clip #' + idx +
                               '). Ctrl+Z ile geri alin.';
                    }
                    movedCount++;
                } catch (eM) {
                    errors++;
                    if (!firstErr) firstErr = eM.toString();
                }
            }
        }
        return 'OK|' + processed + '|' + movedCount + '|' + total + '|' + errors + '|' + firstErr;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* Tum icerikli tracklerdeki kliplerin linklerini coz (kompaksiyon oncesi sart) */
function ACS_unlinkAll() {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var groups = [seq.videoTracks, seq.audioTracks];
        var sel = 0;
        for (var g = 0; g < groups.length; g++) {
            for (var t = 0; t < groups[g].numTracks; t++) {
                var track = groups[g][t];
                for (var c = 0; c < track.clips.numItems; c++) {
                    try { track.clips[c].setSelected(true, false); sel++; } catch (e1) {}
                }
            }
        }
        try { seq.unlinkSelection(); } catch (eU) {}
        ACS_clearSelection(seq);
        return 'OK|' + sel;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* ---- Faz 4: Yeniden linkleme (parcali) ----
 * QE razor track'leri bagimsiz boldugu icin parcalarin video-ses linki
 * kopabiliyor. Ticari AutoCut gibi sonucu linkli birakmak icin: ilk dolu
 * video track'in her clip'i, ayni zaman araligindaki ses clipleriyle
 * secilip resmi linkSelection() API'siyle baglanir.
 * fromIdx/count: video clip indeksine gore parti. doClear: ilk partide
 * timeline'daki mevcut secimi temizle. */
function ACS_relinkBatch(fromIdx, count, doClear) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        if (!seq.linkSelection) return 'ERR|linkSelection API bu surumde yok';
        var tracks = ACS_getContentTrackIndices(seq);
        if (tracks.v.length === 0 || tracks.a.length === 0) return 'OK|0|0|0';
        var vTrack = seq.videoTracks[tracks.v[0]];
        var total = vTrack.clips.numItems;
        var from = parseInt(fromIdx, 10) || 0;
        var n = parseInt(count, 10) || 25;
        var to = Math.min(from + n, total);
        var EPS = 0.12;

        if (doClear === 'true' || doClear === true) ACS_clearSelection(seq);

        // Ses track snapshotlari (sirali) + ilerleyen pointer'lar:
        // video clipleri de sirali oldugundan toplam tarama O(n+m)
        var aSnaps = [];
        var t, c, g;
        for (t = 0; t < tracks.a.length; t++) {
            var at = seq.audioTracks[tracks.a[t]];
            var snap = [];
            for (c = 0; c < at.clips.numItems; c++) {
                try {
                    var it = at.clips[c];
                    snap.push({ ref: it, s: it.start.seconds, e: it.end.seconds });
                } catch (eS) {}
            }
            snap.sort(function (a, b) { return a.s - b.s; });
            aSnaps.push({ snap: snap, ptr: 0 });
        }

        var linked = 0, misses = 0;
        for (var v = from; v < to; v++) {
            var vit = null, vs = 0, ve = 0;
            try {
                vit = vTrack.clips[v];
                vs = vit.start.seconds;
                ve = vit.end.seconds;
            } catch (eV) { misses++; continue; }

            var group = [];
            for (t = 0; t < aSnaps.length; t++) {
                var st = aSnaps[t];
                while (st.ptr < st.snap.length && st.snap[st.ptr].s < vs - EPS) st.ptr++;
                var k = st.ptr;
                while (k < st.snap.length && st.snap[k].s <= vs + EPS) {
                    if (Math.abs(st.snap[k].s - vs) <= EPS &&
                        Math.abs(st.snap[k].e - ve) <= EPS) {
                        group.push(st.snap[k].ref);
                        break;
                    }
                    k++;
                }
            }
            if (group.length === 0) { misses++; continue; }

            try {
                vit.setSelected(true, false);
                for (g = 0; g < group.length; g++) group[g].setSelected(true, false);
                try { seq.unlinkSelection(); } catch (eU) {} // eski/yarim linkleri temizle
                var ok = seq.linkSelection();
                if (ok !== false) linked++; else misses++;
            } catch (eL) {
                misses++;
            }
            // grubu her durumda desele (sonraki grup kirlenmesin)
            try { vit.setSelected(false, false); } catch (e1) {}
            for (g = 0; g < group.length; g++) {
                try { group[g].setSelected(false, false); } catch (e2) {}
            }
        }
        return 'OK|' + linked + '|' + misses + '|' + total;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

function ACS_clearSelection(seq) {
    var groups = [seq.videoTracks, seq.audioTracks];
    for (var g = 0; g < groups.length; g++) {
        for (var t = 0; t < groups[g].numTracks; t++) {
            var track = groups[g][t];
            for (var c = 0; c < track.clips.numItems; c++) {
                try { track.clips[c].setSelected(false, false); } catch (e) {}
            }
        }
    }
}

/* Islemden once yedek sequence olustur (clone). Clone aktif sequence'i
 * degistirirse orijinali geri aktif eder. */
function ACS_backupSequence() {
    try {
        ACS_checkEditSequence();
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var name = seq.name;
        var id = seq.sequenceID;
        if (!seq.clone()) return 'ERR|Sequence kopyalanamadi';
        if (!app.project.activeSequence || app.project.activeSequence.sequenceID !== id) {
            if (typeof app.project.openSequence === 'function') app.project.openSequence(id);
            else app.project.activeSequence = seq;
        }
        if (!app.project.activeSequence || app.project.activeSequence.sequenceID !== id) {
            return 'ERR|Yedek sonrasi asil sequence acilamadi';
        }
        return 'OK|' + name;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* ---- "Hizli (yeni sequence)" motoru ----
 * Aktif sequence Final Cut Pro XML olarak yazilir; panel (client/js/xmlcut.js) klipleri kesim
 * sinirlarinda bolup sessiz parcalari atar; sonuc "HooDoo Cut" klasorune yeni sequence olarak ice
 * aktarilir ve acilir. Asil sequence degismez. */
function ACS_exportSeqXml(outPath) {
    try {
        ACS_checkEditSequence();
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var f = new File(outPath);
        if (f.exists) f.remove();
        seq.exportAsFinalCutProXML(outPath, 1);
        f = new File(outPath);
        if (!f.exists || f.length < 100) return 'ERR|Sequence XML yazilamadi';
        return 'OK|' + encodeURIComponent(seq.name);
    } catch (e) { return 'ERR|' + e.toString(); }
}

function ACS_importSeqXml(xmlPath) {
    try {
        var root = app.project.rootItem, bin = null, i, known = {};
        for (i = 0; i < root.children.numItems; i++) {
            if (root.children[i].type === ProjectItemType.BIN && root.children[i].name === 'HooDoo Cut') bin = root.children[i];
        }
        if (!bin) bin = root.createBin('HooDoo Cut');
        if (!bin) return 'ERR|HooDoo Cut klasoru olusturulamadi';
        var seqs = app.project.sequences, knownItems = {};
        for (i = 0; i < seqs.numSequences; i++) known[seqs[i].sequenceID] = true;
        for (i = 0; i < bin.children.numItems; i++) knownItems[bin.children[i].nodeId] = true;
        if (!app.project.importFiles([xmlPath], true, bin, false)) return 'ERR|XML ice aktarilamadi';
        var made = null;
        seqs = app.project.sequences;
        for (i = 0; i < seqs.numSequences; i++) if (!known[seqs[i].sequenceID]) made = seqs[i];
        if (!made) return 'ERR|Yeni sequence bulunamadi';
        var conformed = ACS_conformImportedMedia(bin, knownItems, ACS_TICKS_PER_SECOND / parseFloat(made.timebase));
        app.project.openSequence(made.sequenceID);
        var clips = 0;
        for (i = 0; i < made.videoTracks.numTracks; i++) clips += made.videoTracks[i].clips.numItems;
        for (i = 0; i < made.audioTracks.numTracks; i++) clips += made.audioTracks[i].clips.numItems;
        return 'OK|' + encodeURIComponent(made.name) + '|' + clips + '|' + (parseFloat(made.end) / ACS_TICKS_PER_SECOND) + '|' + conformed;
    } catch (e) { return 'ERR|' + e.toString(); }
}

/* XML'in kare hizi tam sayidir; OBS kaydi 60.00024 fps olunca yeni sequence 60, medya 60.00024 kalir ve
 * Premiere her kareyi yeniden ornekler (kullanici: 2x'te kasma, ust uste binen goruntu). XML'in kendisi kare
 * n'yi n/fps sayar; bu yuzden yalniz bu ice aktarmanin ekledigi medya kopyasi sequence'in kare hiziyla
 * yorumlanir (kullanicinin asil medyasina dokunulmaz). Yalniz kucuk farklar (< %0.1) duzeltilir.
 * Donus: yorumu degistirilen medya sayisi. */
function ACS_conformImportedMedia(bin, knownItems, seqFps) {
    var n = 0;
    for (var i = 0; i < bin.children.numItems; i++) {
        var it = bin.children[i];
        if (knownItems[it.nodeId] || it.type !== ProjectItemType.CLIP || (it.isSequence && it.isSequence())) continue;
        var fi = null;
        try { fi = it.getFootageInterpretation(); } catch (e) { fi = null; }
        if (!fi || !(fi.frameRate > 0)) continue;
        var diff = Math.abs(fi.frameRate - seqFps) / seqFps;
        if (diff > 1e-7 && diff < 0.001) { it.setOverrideFrameRate(seqFps); n++; }
    }
    return n;
}

/* ---- Faz 3: Bosluk kapatma (parcali, SONDAN BASA) ----
 * Ripple delete tum timeline'i kaydirir; bu yuzden panel partileri kesinlikle
 * sondan basa gondermeli (bu fonksiyon da kendi icinde sondan basa isler).
 * Ilk video track uzerinde tek gecisli (lockstep) tarama yapilir: hem gap'ler
 * hem item'lar azalan sirada oldugundan her item en fazla bir kez okunur. */
function ACS_closeGapsBatch(silencesStr) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        app.enableQE();
        var qeSeq = qe.project.getActiveSequence();
        if (!qeSeq) return 'ERR|QE sequence alinamadi';

        var ivs = ACS_parseSilences(silencesStr);
        if (ivs.length === 0) return 'OK|0|0';
        ivs.sort(function (a, b) { return b.start - a.start; }); // azalan

        var vTrack = qeSeq.numVideoTracks > 0 ? qeSeq.getVideoTrackAt(0) : null;
        var aTrack = qeSeq.numAudioTracks > 0 ? qeSeq.getAudioTrackAt(0) : null;
        var primary = vTrack ? vTrack : aTrack;
        if (!primary) return 'ERR|Track yok';

        var EPS = 0.18;
        var closed = 0, notFound = 0, errors = 0, firstErr = '';
        var idx = primary.numItems - 1;

        for (var x = 0; x < ivs.length; x++) {
            var iv = ivs[x];
            var matched = false;
            while (idx >= 0) {
                var item = null;
                try { item = primary.getItemAt(idx); } catch (e0) { idx--; continue; }
                if (!item) { idx--; continue; }
                var s = ACS_qeItemSec(item.start);
                if (s === null) { idx--; continue; }
                if (s > iv.start + EPS) { idx--; continue; } // gap'ten sonraki item, gec
                // s <= iv.start + EPS: aday bolgeye geldik
                var isEmpty = false;
                try { isEmpty = (item.type === 'Empty'); } catch (e1) {}
                if (isEmpty) {
                    var e = ACS_qeItemSec(item.end);
                    if (e !== null &&
                        Math.abs(s - iv.start) < EPS && Math.abs(e - iv.end) < EPS) {
                        var err = ACS_tryRemoveGap(primary, item);
                        if (err === '') {
                            closed++;
                            matched = true;
                            idx--;
                        } else {
                            errors++;
                            if (!firstErr) firstErr = err;
                        }
                    }
                }
                break; // bu gap icin arama bitti (idx bir sonraki gap icin yerinde)
            }
            if (!matched) {
                // Birincil track'te yoksa/silinemediyse ses track'inde tam tarama dene
                var fb = (aTrack && primary !== aTrack)
                    ? ACS_findAndRemoveGap(aTrack, iv, EPS) : 'yok';
                if (fb === '') {
                    closed++;
                } else {
                    notFound++;
                    if (fb !== 'yok' && !firstErr) firstErr = fb;
                }
            }
        }
        return 'OK|' + closed + '|' + (notFound + errors) + '|' + firstErr;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* Gap silmeyi birden fazla imzayla dene; basariyi numItems'in azalmasiyla
 * DOGRULA (bazi QE cagrilari sessizce basarisiz olabiliyor).
 * Donus: '' = basarili, aksi halde ilk hata metni. */
function ACS_tryRemoveGap(track, item) {
    var before = -1;
    try { before = track.numItems; } catch (e0) {}
    var firstErr = '';

    try {
        item.remove(true, true);
        if (before < 0 || track.numItems < before) return '';
    } catch (e1) {
        firstErr = 'remove(t,t): ' + e1.toString();
    }
    try {
        item.remove(true);
        if (before < 0 || track.numItems < before) return '';
    } catch (e2) {
        if (!firstErr) firstErr = 'remove(t): ' + e2.toString();
    }
    try {
        item.remove();
        if (before < 0 || track.numItems < before) return '';
    } catch (e3) {
        if (!firstErr) firstErr = 'remove(): ' + e3.toString();
    }
    if (firstErr === '') firstErr = 'remove sessizce etkisiz kaldi (numItems degismedi)';
    return firstErr;
}

/* Yedek: verilen aralikla eslesen Empty item'i tam taramayla bul ve sil.
 * Donus: '' = basarili, 'yok' = bulunamadi, aksi halde hata metni. */
function ACS_findAndRemoveGap(track, iv, eps) {
    try {
        for (var i = track.numItems - 1; i >= 0; i--) {
            var item = null;
            try { item = track.getItemAt(i); } catch (e0) { continue; }
            if (!item) continue;
            var isEmpty = false;
            try { isEmpty = (item.type === 'Empty'); } catch (e1) {}
            if (!isEmpty) continue;
            var s = ACS_qeItemSec(item.start);
            var e = ACS_qeItemSec(item.end);
            if (s === null || e === null) continue;
            if (Math.abs(s - iv.start) < eps && Math.abs(e - iv.end) < eps) {
                return ACS_tryRemoveGap(track, item);
            }
        }
    } catch (eAll) {}
    return 'yok';
}

/* ---- Tik ritmi: ara parcalari yeniden zamanla ----
 * gapsStr: "bas,son,hedef,hiz;..." (sn, kare izgarasinda; razor sinirlari atilmis).
 * Canli tanidan: QE setSpeed sureyi KORUR, yalniz hizi degistirir; once end
 * yazilip sonra hiz verilirse kaynak araligi = hedef * hiz olur. Linkli parcalara
 * yayilmaz, DOM move da yalniz o klibi tasir -> her track'teki her parca ayri islenir.
 * Cakisma olmasin diye sira: 1) kisalacak parcalarin sonu kisaltilir + hiz;
 * 2) sola kayanlar soldan, saga kayanlar sagdan tasinir (mevcut boylariyla);
 * 3) uzayacak parcalarin sonu uzatilir + hiz. Sonunda butun yerlesim dogrulanir. */
function ACS_tickRetime(gapsStr) {
    try {
        ACS_checkEditSequence();
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var frameTicks = parseFloat(seq.timebase), fps = ACS_TICKS_PER_SECOND / frameTicks, half = 0.5 / fps;
        var gaps = [], parts = ('' + gapsStr).split(';'), i, k;
        for (i = 0; i < parts.length; i++) {
            if (!parts[i]) continue;
            var f = parts[i].split(','), gp = { start: parseFloat(f[0]), end: parseFloat(f[1]),
                target: parseFloat(f[2]), speed: parseFloat(f[3]), freeze: f[4] === 'f' };
            // hedef 0 + hiz 0 = parcayi sil (melodi hedefi, secenek b: fazla tiklarin goruntusu)
            var isDelete = gp.target === 0 && gp.speed === 0;
            if ((f.length !== 4 && !(f.length === 5 && gp.freeze)) || !(gp.end > gp.start) ||
                (!isDelete && (!(gp.target > 0) || !(gp.speed > 0)))) {
                return 'ERR|Gecersiz tik plani';
            }
            gaps.push(gp);
        }
        if (!gaps.length) return 'ERR|Tik plani bos';
        gaps.sort(function (a, b) { return a.start - b.start; });
        function shiftAt(sec) {
            var d = 0;
            for (var gi = 0; gi < gaps.length; gi++) {
                if (gaps[gi].end <= sec + half) d += gaps[gi].target - (gaps[gi].end - gaps[gi].start);
            }
            return d;
        }
        function setEnd(ref, sec) {
            var t = new Time();
            t.ticks = String(Math.round(sec * fps) * frameTicks);
            ref.end = t;
        }
        app.enableQE();
        var qs = qe.project.getActiveSequence();
        function setSpeed(item, startSec, speed) {
            var qt = item.g === 0 ? qs.getVideoTrackAt(item.t) : qs.getAudioTrackAt(item.t);
            for (var q = 0; q < qt.numItems; q++) {
                var it = qt.getItemAt(q);
                if (it && it.type !== 'Empty' && Math.abs(ACS_qeItemSec(it.start) - startSec) <= half) {
                    if (!it.setSpeed(speed, '', false, false, false)) throw new Error('Hiz verilemedi');
                    return;
                }
            }
            throw new Error('Hiz icin QE klibi bulunamadi');
        }

        // Plan: once hicbir sey degistirmeden butun parcalar eslestirilir.
        var tracks = ACS_getContentTrackIndices(seq), lists = [], items = [];
        for (i = 0; i < tracks.v.length; i++) lists.push({ g: 0, t: tracks.v[i], track: seq.videoTracks[tracks.v[i]] });
        for (i = 0; i < tracks.a.length; i++) lists.push({ g: 1, t: tracks.a[i], track: seq.audioTracks[tracks.a[i]] });
        for (var l = 0; l < lists.length; l++) {
            var tr = lists[l].track;
            // Kilitli track (orn. muzik) yerinde kalir; seq razor da kilitli track'i kesmez (canli).
            if (ACS_trackLocked(tr, lists[l].g, lists[l].t)) continue;
            for (var c = 0; c < tr.clips.numItems; c++) {
                var ref = tr.clips[c], s = ref.start.seconds, e = ref.end.seconds, gap = null;
                for (k = 0; k < gaps.length; k++) {
                    if (s < gaps[k].end - half && e > gaps[k].start + half) {
                        if (Math.abs(s - gaps[k].start) > half || Math.abs(e - gaps[k].end) > half) {
                            throw new Error('Tik parcasi razor sinirina oturmuyor (' + s.toFixed(3) + ')');
                        }
                        gap = gaps[k];
                    }
                }
                items.push({ ref: ref, g: lists[l].g, t: lists[l].t, s: s, len: e - s, gap: gap,
                    dest: s + shiftAt(s), destLen: gap ? gap.target : e - s });
            }
        }

        var speeded = 0, moved = 0, deleted = 0;
        // 0) Silinecek parcalar (ripple'siz); kalanlarin hedef konumu bunu zaten hesaba katar.
        // Donan karenin (secenek c) sesi de silinir: 2 karelik ses %3-18 hizda uzayip garip bir ses
        // oluyordu (canli: donma parcalarinda tik sanilan sesler); goruntu donarken ses sessiz.
        var kept = [];
        for (i = 0; i < items.length; i++) {
            if (items[i].gap && (items[i].gap.target === 0 || (items[i].gap.freeze && items[i].g === 1))) {
                var rr = items[i].ref.remove(false, false);
                if (rr !== undefined && rr !== 0 && rr !== true) throw new Error('Parca silinemedi: ' + rr);
                deleted++;
            } else kept.push(items[i]);
        }
        items = kept;
        // 1) Kisalacak parcalar
        for (i = 0; i < items.length; i++) {
            var it1 = items[i];
            if (it1.gap && it1.gap.target < it1.len - half) {
                setEnd(it1.ref, it1.s + it1.gap.target);
                setSpeed(it1, it1.s, it1.gap.speed); speeded++;
                it1.len = it1.gap.target;
            }
        }
        // 2) Tasima: sola kayanlar artan, saga kayanlar azalan mevcut konuma gore
        var left = [], right = [];
        for (i = 0; i < items.length; i++) {
            if (items[i].dest < items[i].s - half) left.push(items[i]);
            else if (items[i].dest > items[i].s + half) right.push(items[i]);
        }
        left.sort(function (a, b) { return a.s - b.s; });
        right.sort(function (a, b) { return b.s - a.s; });
        var order = left.concat(right);
        for (i = 0; i < order.length; i++) {
            var mv = order[i];
            mv.ref.move(mv.dest - mv.ref.start.seconds);
            if (Math.abs(mv.ref.start.seconds - mv.dest) > half) throw new Error('Klip hedef konuma tasinamadi');
            moved++;
        }
        // 3) Uzayacak parcalar
        for (i = 0; i < items.length; i++) {
            var it3 = items[i];
            if (it3.gap && it3.gap.target > it3.len + half) {
                setEnd(it3.ref, it3.dest + it3.gap.target);
                setSpeed(it3, it3.dest, it3.gap.speed); speeded++;
            }
        }
        // Dogrulama. Canli: Premiere yuksek hizlari sessizce sinirliyor (3.64 -> 3.2773, konuma
        // gore degisiyor); sure yine hedefte kalir, yalniz aranin son kaynak kareleri atlanir.
        // Plandan dusuk hiz kabul edilip sayilir; ayni aranin track'leri arasinda fark senkron hatasidir.
        var capped = 0, gapSpeeds = {};
        for (i = 0; i < items.length; i++) {
            var v = items[i];
            if (Math.abs(v.ref.start.seconds - v.dest) > half ||
                Math.abs(v.ref.end.seconds - (v.dest + v.destLen)) > half) {
                throw new Error('Sonuc dogrulanamadi (' + v.dest.toFixed(3) + '); timeline\'i kontrol edin');
            }
            if (!v.gap) continue;
            var actual = v.ref.getSpeed();
            if (actual > v.gap.speed + 0.001) throw new Error('Hiz plandan yuksek (' + v.dest.toFixed(3) + ')');
            var key = String(v.gap.start);
            if (!gapSpeeds[key]) {
                gapSpeeds[key] = { min: actual, max: actual };
                if (actual < v.gap.speed - 0.001) capped++;
            }
            gapSpeeds[key].min = Math.min(gapSpeeds[key].min, actual);
            gapSpeeds[key].max = Math.max(gapSpeeds[key].max, actual);
            if (gapSpeeds[key].max - gapSpeeds[key].min > 0.01) {
                throw new Error('Track\'ler arasi hiz farki, senkron bozulur (' + v.dest.toFixed(3) + ')');
            }
        }
        return 'OK|' + speeded + '|' + moved + '|' + items.length + '|' + capped + '|' + deleted;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

/* Tik sesleri ayri (0.9.9.2): eslesen her tikin sesi kaynak medyadan %100 hizda yeni bir ses track'ine,
 * sesi notaya dusecek sekilde ornek hassasiyetiyle konur; bolgedeki asil ses silinir. Boylece agir
 * cekimde ses perdesi dusmez, kesimlerde tik kuyrugu duyulmaz, kare yuvarlamasi (60 fps'te +-8 ms) kalkar.
 * Canli yoklama (Premiere 26): overwriteClip kareye oturtuyor ama sonradan move() kare arasina tasiyabiliyor;
 * cok akisli medyada akislar ardisik track'lere dagiliyor (A1 sessiz akis, A2 oyun sesi).
 * Hazirlik duzenlemeden ONCE (kaynak medya zamanlari), yerlestirme yeniden zamanlamadan SONRA. */
var ACS_SLICE_PREP = null;

function ACS_prepClickSlices(trackSel, timesStr) {
    try {
        ACS_SLICE_PREP = null;
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var tIdx = -1, i, k;
        if (trackSel === 'all') {
            var ct = ACS_getContentTrackIndices(seq).a;
            for (i = 0; i < ct.length && tIdx < 0; i++) if (!ACS_trackLocked(seq.audioTracks[ct[i]], 1, ct[i])) tIdx = ct[i];
        } else tIdx = parseInt(('' + trackSel).split(',')[0], 10);
        var tr = seq.audioTracks[tIdx];
        if (!tr) return 'ERR|Analiz ses track\'i bulunamadi';
        var times = ('' + timesStr).split(';'), media = [], item = null, stream = 0;
        for (i = 0; i < times.length; i++) {
            if (!times[i]) continue;
            var t = parseFloat(times[i]), clip = null;
            for (k = 0; k < tr.clips.numItems; k++) {
                var c = tr.clips[k];
                if (c.start.seconds <= t + 1e-6 && c.end.seconds > t) { clip = c; break; }
            }
            if (!clip || !clip.projectItem) return 'ERR|Tik ' + t.toFixed(3) + ' sn\'de ses klibi yok';
            if (!item) {
                item = clip.projectItem;
                // akis sirasi: ayni medyanin bu andaki klibini tasiyan, daha ustteki ses track'leri
                for (k = 0; k < tIdx; k++) {
                    var ot = seq.audioTracks[k];
                    for (var q = 0; q < ot.clips.numItems; q++) {
                        var oc = ot.clips[q];
                        if (oc.projectItem && oc.projectItem.nodeId === item.nodeId && oc.start.seconds <= t + 1e-6 && oc.end.seconds > t) { stream++; break; }
                    }
                }
            } else if (clip.projectItem.nodeId !== item.nodeId) return 'ERR|Tiklar tek bir medyadan olmali';
            var sp = clip.getSpeed();
            // DOM in noktasi hizli kliplerde hiza bolunmus raporlanir (gercek = deger x hiz)
            media.push(clip.inPoint.seconds * sp + (t - clip.start.seconds) * sp);
        }
        if (!media.length) return 'ERR|Tik yok';
        ACS_SLICE_PREP = { item: item, stream: stream, media: media, track: tIdx };
        return 'OK|' + media.length + '|' + stream;
    } catch (e) {
        return 'ERR|' + e.toString();
    }
}

function ACS_placeClickSlices(dataStr, regionStart, regionEnd) {
    var P = ACS_SLICE_PREP;
    try {
        ACS_checkEditSequence();
        var seq = app.project.activeSequence;
        if (!seq || !P) return 'ERR|Tik sesi hazirligi yok';
        var parts = ('' + dataStr).split(';'), dst = [], len = [], i, k;
        for (i = 0; i < parts.length; i++) {
            if (!parts[i]) continue;
            var f = parts[i].split(',');
            dst.push(parseFloat(f[0])); len.push(parseFloat(f[1]));
        }
        if (dst.length !== P.media.length) return 'ERR|Tik sayisi uyusmuyor (' + dst.length + '/' + P.media.length + ')';
        var frameTicks = parseFloat(seq.timebase), fps = ACS_TICKS_PER_SECOND / frameTicks, half = 0.5 / fps;
        var rs = parseFloat(regionStart), re = parseFloat(regionEnd);
        app.enableQE();
        var qs = qe.project.getActiveSequence(), cm = null;
        try { cm = P.item.getAudioChannelMapping(); } catch (e0) {}
        var streams = Math.max(P.stream + 1, cm && cm.audioClipsNumber ? cm.audioClipsNumber : 1);
        var base = seq.audioTracks.numTracks;
        qs.addTracks(0, 0, streams, 1, base, 0, 0);
        if (seq.audioTracks.numTracks < base + streams) return 'ERR|Ses track eklenemedi';
        var keep = seq.audioTracks[base + P.stream], PRE = 0.01, placed = 0, maxErr = 0;
        for (i = 0; i < dst.length; i++) {
            var inSec = P.media[i] - PRE;
            P.item.clearInPoint(); P.item.clearOutPoint();
            P.item.setInPoint(inSec, 4); P.item.setOutPoint(inSec + PRE + len[i], 4);
            var tm = new Time();
            tm.ticks = String(Math.round((dst[i] - PRE) * fps) * frameTicks);
            seq.audioTracks[base].overwriteClip(P.item, tm);
            var cl = null;
            for (k = 0; k < keep.clips.numItems; k++) if (Math.abs(keep.clips[k].start.seconds - tm.seconds) <= half) { cl = keep.clips[k]; break; }
            if (!cl) throw new Error('Tik sesi konamadi (' + dst[i].toFixed(3) + ')');
            // klip kaynagi kareye oturtulmus olabilir: tik sesi klip basindan (medya - in) sonra
            var onset = cl.start.seconds + (P.media[i] - cl.inPoint.seconds * cl.getSpeed());
            var mv = new Time();
            mv.ticks = String(Math.round((dst[i] - onset) * ACS_TICKS_PER_SECOND));
            cl.move(mv);
            var err = Math.abs(cl.start.seconds + (P.media[i] - cl.inPoint.seconds * cl.getSpeed()) - dst[i]);
            if (err > maxErr) maxErr = err;
            placed++;
        }
        P.item.clearInPoint(); P.item.clearOutPoint();
        // diger akislarin (sessiz) parcalari
        for (k = base; k < base + streams; k++) {
            if (k === base + P.stream) continue;
            var st = seq.audioTracks[k];
            for (i = st.clips.numItems - 1; i >= 0; i--) st.clips[i].remove(false, false);
        }
        // bolgedeki asil ses (kilitli muzik ve yeni track'ler haric)
        var removed = 0;
        for (k = 0; k < base; k++) {
            var at = seq.audioTracks[k];
            if (ACS_trackLocked(at, 1, k)) continue;
            for (i = at.clips.numItems - 1; i >= 0; i--) {
                var ac = at.clips[i];
                if (ac.start.seconds >= rs - half && ac.end.seconds <= re + half) { ac.remove(false, false); removed++; }
            }
        }
        ACS_SLICE_PREP = null;
        return 'OK|' + placed + '|' + removed + '|' + (maxErr * 1000).toFixed(2) + '|A' + (base + P.stream + 1);
    } catch (e) {
        try { if (P) { P.item.clearInPoint(); P.item.clearOutPoint(); } } catch (e2) {}
        return 'ERR|' + e.toString();
    }
}

/* Onizleme marker'lari: bulunan tiklar / nefesler sequence marker'i olarak isaretlenir.
 * Yalniz o adla konan marker'lar silinir; kullanicinin marker'lari kalir. */
var ACS_TICK_MARKER = 'HooDoo tik';
var ACS_BREATH_MARKER = 'HooDoo nefes';

function ACS_clearNamedMarkers(name) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var ms = seq.markers, doomed = [], m = ms.getFirstMarker();
        while (m) {
            if (m.name === name) doomed.push(m);
            m = ms.getNextMarker(m);
        }
        for (var i = 0; i < doomed.length; i++) ms.deleteMarker(doomed[i]);
        return 'OK|' + doomed.length;
    } catch (e) { return 'ERR|' + e.toString(); }
}

function ACS_setNamedMarkers(name, timesStr) {
    try {
        var cleared = ACS_clearNamedMarkers(name);
        if (cleared.split('|')[0] !== 'OK') return cleared;
        var seq = app.project.activeSequence, parts = ('' + timesStr).split(';'), n = 0;
        for (var i = 0; i < parts.length; i++) {
            var s = parseFloat(parts[i]);
            if (isNaN(s)) continue;
            var marker = seq.markers.createMarker(s);
            marker.name = name;
            n++;
        }
        return 'OK|' + n;
    } catch (e) { return 'ERR|' + e.toString(); }
}

/* Nefes kisma (Nefesler = Kis): analiz sesi track'lerinde her nefes araligina Volume > Level anahtar
 * kareleri. Volume = matchName "Internal Volume ..." (yoksa components[0]), Level = properties[1].
 * Kare zamani klibin medya zamaninda: inPoint + (sequence zamani - start) * hiz. Deger olcegi
 * 10^((dB-15)/20): N dB kisma = mevcut degeri 10^(-N/20) ile carpmak, 'mute' = 0. Kenarlarda 20 ms
 * dogrusal gecis; mevcut otomasyon korunur (her karede o anki deger okunup carpilir). Kilitli track
 * (muzik) atlanir. Kareler klibe bagli: sonraki razor / bosluk kapatmada klip parcasiyla kayar.
 * pairsStr "bas,son;..." (sequence sn), tracksSel 'all' ya da '0,2'. Donus: OK|islenen klip parcasi */
var ACS_DUCK_RAMP = 0.02;

function ACS_volumeLevel(clip) {
    var comps = clip.components, vol = null, i;
    if (!comps || !comps.numItems) return null;
    for (i = 0; i < comps.numItems && !vol; i++) {
        var mn = '' + comps[i].matchName;
        if (mn.indexOf('Internal Volume') === 0) vol = comps[i];
    }
    if (!vol) vol = comps[0];
    return vol && vol.properties && vol.properties.numItems > 1 ? vol.properties[1] : null;
}

function ACS_duckBreaths(pairsStr, tracksSel, db) {
    try {
        ACS_checkEditSequence();
        var seq = app.project.activeSequence;
        if (!seq) return 'ERR|Aktif sequence yok';
        var gain = db === 'mute' ? 0 : Math.pow(10, -parseFloat(db) / 20);
        if (!(gain >= 0 && gain < 1)) return 'ERR|Gecersiz kisma degeri: ' + db;
        var ivs = ACS_parseSilences(pairsStr), idx = [], i, k, t, n = 0, R = ACS_DUCK_RAMP;
        if (tracksSel === 'all') idx = ACS_getContentTrackIndices(seq).a;
        else {
            var parts = ('' + tracksSel).split(',');
            for (i = 0; i < parts.length; i++) if (parts[i] !== '') idx.push(parseInt(parts[i], 10));
        }
        for (t = 0; t < idx.length; t++) {
            var tr = seq.audioTracks[idx[t]];
            if (!tr || ACS_trackLocked(tr, 1, idx[t])) continue;
            for (k = 0; k < tr.clips.numItems; k++) {
                var c = tr.clips[k], cs = c.start.seconds, ce = c.end.seconds, p = null, speed = 1, base = null, inP = 0;
                for (i = 0; i < ivs.length; i++) {
                    var s = Math.max(ivs[i].start, cs), e = Math.min(ivs[i].end, ce);
                    if (e - s < 2 * R + 0.01) continue;
                    if (!p) {
                        p = ACS_volumeLevel(c);
                        if (!p) throw new Error('Ses seviyesi parametresi bulunamadi (A' + (idx[t] + 1) + ')');
                        if (typeof c.getSpeed === 'function') speed = Math.abs(c.getSpeed()) || 1;
                        inP = c.inPoint.seconds;
                        // sabit seviye: anahtar kare yoksa deger her yerde ayni, bir kez okunur
                        if (!p.isTimeVarying()) { base = p.getValue(); p.setTimeVarying(true); }
                    }
                    var times = [s, s + R, e - R, e], vals = [], j;
                    for (j = 0; j < 4; j++) times[j] = inP + (times[j] - cs) * speed;
                    // degerler kareler eklenmeden once okunur; ic kisimdaki mevcut kareler de kisilir
                    for (j = 0; j < 4; j++) vals.push(base !== null ? base : p.getValueAtTime(times[j]));
                    var keys = p.getKeys(), inner = [];
                    for (j = 0; keys && j < keys.length; j++) {
                        var kt = keys[j].seconds !== undefined ? keys[j].seconds : keys[j];
                        if (kt > times[1] && kt < times[2]) inner.push(kt);
                    }
                    for (j = 0; j < inner.length; j++) p.setValueAtKey(inner[j], p.getValueAtKey(inner[j]) * gain, false);
                    for (j = 0; j < 4; j++) {
                        p.addKey(times[j]);
                        p.setValueAtKey(times[j], j === 1 || j === 2 ? vals[j] * gain : vals[j], false);
                        p.setInterpolationTypeAtKey(times[j], 0, false);
                    }
                    n++;
                }
            }
        }
        return 'OK|' + n;
    } catch (e) { return 'ERR|' + e.toString(); }
}

function ACS_clearTickMarkers() { return ACS_clearNamedMarkers(ACS_TICK_MARKER); }
function ACS_setTickMarkers(clicksStr) { return ACS_setNamedMarkers(ACS_TICK_MARKER, clicksStr); }
function ACS_setBreathMarkers(timesStr) { return ACS_setNamedMarkers(ACS_BREATH_MARKER, timesStr); }

/*
 * HooDoo Cut - "Hızlı (yeni sequence)" kesim motoru
 * Sequence'in Final Cut Pro XML'inde (xmeml v4, Premiere'in exportAsFinalCutProXML çıktısı) klipleri
 * kesim sınırlarında böler, kesilen aralıkları atar ve istenirse boşlukları kapatır. Sonuç yeni bir
 * sequence olarak içe aktarılır; asıl sequence'e dokunulmaz.
 * Neden: QE razor'un maliyeti sequence'teki klip sayısıyla doğrusal artıyor (1000 kesik ≈ 3 dk);
 * XML ile 3700 kliplik sequence ~6 sn'de kuruluyor (docs/reports/2026-11-30-razor-olcum.md).
 * Hem CEP panelinde (window.ACSXmlCut) hem sistem Node'unda (require) çalışır.
 */
(function (root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.ACSXmlCut = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /* Küçük XML ağacı: öğe { tag, attrs (ham metin), children, selfClose }, diğer her şey { raw }
     * (metin, boşluk, bildirim, DOCTYPE, yorum). Ham metin değiştirilmeden geri yazılır. */
    function parse(xml) {
        var re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/([^\s>]+)\s*>|<([^\s\/>]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|[^<]+/g;
        var rootNode = { tag: '#root', attrs: '', children: [] }, stack = [rootNode], m;
        while ((m = re.exec(xml))) {
            var top = stack[stack.length - 1];
            if (m[1]) {
                if (top.tag !== m[1]) throw new Error('XML bozuk: </' + m[1] + '> beklenmiyordu');
                stack.pop();
            } else if (m[2]) {
                var node = { tag: m[2], attrs: m[3], children: [], selfClose: !!m[4] };
                top.children.push(node);
                if (!m[4]) stack.push(node);
            } else top.children.push({ raw: m[0] });
        }
        if (stack.length !== 1) throw new Error('XML bozuk: <' + stack[stack.length - 1].tag + '> kapanmadı');
        return rootNode;
    }

    function serialize(node) {
        var out = [];
        (function walk(n) {
            if (n.raw !== undefined) { out.push(n.raw); return; }
            if (n.tag !== '#root') out.push('<' + n.tag + n.attrs + (n.selfClose ? '/>' : '>'));
            for (var i = 0; i < n.children.length; i++) walk(n.children[i]);
            if (n.tag !== '#root' && !n.selfClose) out.push('</' + n.tag + '>');
        })(node);
        return out.join('');
    }

    function clone(n) {
        if (n.raw !== undefined) return { raw: n.raw };
        return { tag: n.tag, attrs: n.attrs, selfClose: n.selfClose, children: n.children.map(clone) };
    }
    function kids(n, tag) { return n.children.filter(function (c) { return c.tag === tag; }); }
    function kid(n, tag) { for (var i = 0; i < n.children.length; i++) if (n.children[i].tag === tag) return n.children[i]; return null; }
    function text(n, tag) { var c = kid(n, tag); return c && c.children.length ? c.children[0].raw : null; }
    function num(n, tag) { var t = text(n, tag); return t === null ? null : parseFloat(t); }
    function setText(n, tag, value) { var c = kid(n, tag); if (c) c.children = [{ raw: String(value) }]; }
    function attr(n, name) { var m = new RegExp('\\s' + name + '="([^"]*)"').exec(n.attrs); return m ? m[1] : null; }
    function has(n, tag) {
        for (var i = 0; i < n.children.length; i++) {
            var c = n.children[i];
            if (c.tag === tag || (c.tag && has(c, tag))) return true;
        }
        return false;
    }
    function hasEffect(n, effectId) {
        for (var i = 0; i < n.children.length; i++) {
            var c = n.children[i];
            if (!c.tag) continue;
            if (c.tag === 'effectid' && c.children.length && c.children[0].raw === effectId) return true;
            if (hasEffect(c, effectId)) return true;
        }
        return false;
    }
    function isItem(n) { return n.tag === 'clipitem' || n.tag === 'generatoritem'; }
    /* <rate> öğesinden bir karenin tick süresi (254016000000 tick = 1 sn; ntsc: 1001/1000 uzun). */
    function frameTicks(rate) {
        var tb = rate ? num(rate, 'timebase') : null;
        return tb > 0 ? 254016000000 / tb * (text(rate, 'ntsc') === 'TRUE' ? 1.001 : 1) : null;
    }

    /* Premiere stereo ses klibinde <sourcetrack><trackindex>'i dışa aktarırken kaynak ses akışının sırası
     * olarak yazar (2. stereo akış = 2), içe aktarırken ilk kanalın sırası olarak okur (2 = 1. akışın sağ
     * kanalı). İki stereo akışlı kayıtta (mikrofon + oyun) A2 "Ch. R (1):L" diye, yani mikrofonun sağı +
     * oyunun solu olarak geliyordu. Akış sırası, önceki akışların kanal sayısıyla kanal sırasına çevrilir. */
    function stereoSourceChannel(c, fileDef) {
        var st = kid(c, 'sourcetrack'), idx = st ? num(st, 'trackindex') : null, media = fileDef && kid(fileDef, 'media');
        if (!(idx > 1) || !media || attr(c, 'premiereChannelType') !== 'stereo') return;
        var streams = kids(media, 'audio'), channel = 1;
        if (idx > streams.length) return;
        for (var i = 0; i < idx - 1; i++) channel += num(streams[i], 'channelcount') || 1;
        setText(st, 'trackindex', channel);
    }

    /* xml: sequence XML'i. cuts: [{ start, end }] sn (kare ızgarasında). opts: fps (sequence'in gerçek
     * kare hızı), ripple (boşlukları kapat), name (yeni sequence adı), uuid (yeni kimlik).
     * Dönüş: { xml, clipsBefore, clipsAfter, cutFrames }. Desteklenmeyen yapı Error fırlatır. */
    function cutSequenceXml(xml, cuts, opts) {
        var doc = parse(xml), xmeml = kid(doc, 'xmeml'), seq = xmeml && kid(xmeml, 'sequence');
        var media = seq && kid(seq, 'media');
        if (!media) throw new Error('Sequence XML\'i tanınmadı');
        var fps = opts.fps, i, k;

        // kesimler kare olarak, sıralı ve birleşik
        var cf = cuts.map(function (c) { return [Math.round(c.start * fps), Math.round(c.end * fps)]; })
            .filter(function (c) { return c[1] > c[0]; }).sort(function (a, b) { return a[0] - b[0]; });
        var C = [];
        cf.forEach(function (c) {
            var last = C[C.length - 1];
            if (last && c[0] <= last[1]) last[1] = Math.max(last[1], c[1]);
            else C.push([c[0], c[1]]);
        });
        // korunan aralıklar ve her birinin (boşluk kapatmada) geri kayması
        var keep = [], removed = 0, pos = 0;
        for (i = 0; i < C.length; i++) {
            if (C[i][0] > pos) keep.push({ s: pos, e: C[i][0], shift: removed });
            removed += C[i][1] - C[i][0];
            pos = C[i][1];
        }
        keep.push({ s: pos, e: Infinity, shift: removed });
        function shiftAt(f) { // kesim içindeki nokta kesimin başına düşer
            var sh = 0;
            for (var c = 0; c < C.length && C[c][0] < f; c++) sh += Math.min(f, C[c][1]) - C[c][0];
            return sh;
        }

        var tracks = [];
        ['video', 'audio'].forEach(function (kind) {
            var group = kid(media, kind);
            if (group) kids(group, 'track').forEach(function (t) { tracks.push(t); });
        });

        // medya tanımı (<file id>) ilk kullanıldığı klipte durur; o klip atılabilir ya da bölünebilir
        var fileDefs = {};
        tracks.forEach(function (t) {
            t.children.forEach(function (c) {
                if (!isItem(c)) return;
                var f = kid(c, 'file');
                if (f && !f.selfClose && f.children.length && !fileDefs[attr(f, 'id')]) fileDefs[attr(f, 'id')] = f;
            });
        });

        var pieces = {}, serial = 0, before = 0, after = 0;
        tracks.forEach(function (t) {
            var outKids = [], index = 0;
            if (kid(t, 'transitionitem')) throw new Error('Geçiş (transition) içeren sequence desteklenmiyor; Toplu ya da Klasik motoru kullanın');
            t.children.forEach(function (c) {
                if (!isItem(c)) { outKids.push(c); return; }
                before++;
                var s = num(c, 'start'), e = num(c, 'end'), inF = num(c, 'in'), outF = num(c, 'out');
                if (!(s >= 0) || !(e > s) || inF === null || outF === null) throw new Error('Klip sınırları okunamadı (' + (text(c, 'name') || '?') + ')');
                if (has(c, 'sequence')) throw new Error('İç içe (nested) sequence desteklenmiyor; Toplu ya da Klasik motoru kullanın');
                var tIn = num(c, 'pproTicksIn'), id = attr(c, 'id'), made = 0;
                // kaynak karesi / sequence karesi: klibin kare hızı sequence'ten farklıysa 1 değildir
                var ratio = (outF - inF) / (e - s), ft = frameTicks(kid(c, 'rate') || kid(seq, 'rate'));
                for (k = 0; k < keep.length && keep[k].s < e; k++) {
                    var ps = Math.max(s, keep[k].s), pe = Math.min(e, keep[k].e);
                    if (pe <= ps) continue;
                    var whole = ps === s && pe === e, n = whole ? c : clone(c), sh = opts.ripple ? keep[k].shift : 0;
                    if (!whole) {
                        if (hasEffect(c, 'timeremap')) {
                            throw new Error('Hızı değiştirilmiş klip bölünemiyor (' + (text(c, 'name') || '?') + '); Toplu ya da Klasik motoru kullanın');
                        }
                        var inN = Math.round(inF + (ps - s) * ratio), outN = Math.round(inF + (pe - s) * ratio);
                        setText(n, 'in', inN);
                        setText(n, 'out', outN);
                        // Premiere içe aktarırken görüntüde kareyi (in / timebase), seste tick'i kullanır. Tick
                        // gerçek süreden ölçeklenirse kare hızı tam olmayan kayıtta (ör. 60.00024 fps) ikisi
                        // ayrışır: parçalar "senkron dışı" işaretlenir (saatte 0.86 kare). Bu yüzden tick, klibin
                        // nominal kare süresiyle ilerletilir: görüntü ve ses aynı kaynak anında başlar.
                        if (tIn !== null && ft) {
                            setText(n, 'pproTicksIn', Math.round(tIn + (inN - inF) * ft));
                            setText(n, 'pproTicksOut', Math.round(tIn + (outN - inF) * ft));
                        }
                    }
                    setText(n, 'start', ps - sh);
                    setText(n, 'end', pe - sh);
                    n.attrs = n.attrs.replace(/(\sid=")[^"]*"/, '$1clipitem-h' + (++serial) + '"');
                    n.hd = { orig: id, keep: k, id: 'clipitem-h' + serial, index: ++index };
                    (pieces[id] = pieces[id] || {})[k] = n.hd;
                    outKids.push(n);
                    made++; after++;
                }
            });
            t.children = outKids;
        });

        // medya tanımları ilk kullanımda tam, sonrakilerde referans; linkler aynı korunan aralıktaki parçaya
        var emitted = {};
        tracks.forEach(function (t) {
            t.children.forEach(function (c) {
                if (!c.hd) return;
                for (var j = 0; j < c.children.length; j++) {
                    var f = c.children[j];
                    if (f.tag !== 'file') continue;
                    var fid = attr(f, 'id');
                    stereoSourceChannel(c, fileDefs[fid]);
                    if (!emitted[fid] && fileDefs[fid]) { c.children[j] = clone(fileDefs[fid]); emitted[fid] = true; }
                    else c.children[j] = { tag: 'file', attrs: ' id="' + fid + '"', children: [], selfClose: true };
                }
                c.children = c.children.filter(function (l) {
                    if (l.tag !== 'link') return true;
                    var target = pieces[text(l, 'linkclipref')];
                    target = target && target[c.hd.keep];
                    if (!target) return false;
                    setText(l, 'linkclipref', target.id);
                    setText(l, 'clipindex', target.index);
                    return true;
                });
            });
        });

        if (opts.ripple) {
            kids(seq, 'marker').forEach(function (mk) {
                ['in', 'out'].forEach(function (tag) {
                    var v = num(mk, tag);
                    if (v !== null && v >= 0) setText(mk, tag, v - shiftAt(v));
                });
            });
            var dur = num(seq, 'duration');
            if (dur !== null) setText(seq, 'duration', dur - shiftAt(dur));
        }
        if (opts.name) setText(seq, 'name', String(opts.name).replace(/&/g, '&amp;').replace(/</g, '&lt;'));
        if (opts.uuid && kid(seq, 'uuid')) setText(seq, 'uuid', opts.uuid);
        return { xml: serialize(doc), clipsBefore: before, clipsAfter: after, cutFrames: removed };
    }

    return { parse: parse, serialize: serialize, cutSequenceXml: cutSequenceXml };
});

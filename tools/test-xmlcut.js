/*
 * "Hızlı (yeni sequence)" motoru: sequence XML'inin kesim listesine göre dönüştürülmesi — Premiere olmadan.
 * Örnek XML Premiere'in exportAsFinalCutProXML çıktısının yapısını taşır: medya tanımı ilk klipte,
 * linkler klip kimliği + track içi sıra numarasıyla, anahtar kareler kaynak karesinde. 60 fps.
 */
'use strict';
const assert = require('assert');
const X = require('../com.hoodoocut/client/js/xmlcut.js');
let failed = 0;
function test(name, fn) {
    try { fn(); console.log('PASS ' + name); }
    catch (e) { failed++; console.error('FAIL ' + name + ': ' + e.message); }
}
const TPF = 4233600000; // 60 fps'te kare başına tick

function clip(id, kind, s, e, inF, opts = {}) {
    const link = (ref, media, track, idx) => `<link><linkclipref>${ref}</linkclipref><mediatype>${media}</mediatype>` +
        `<trackindex>${track}</trackindex><clipindex>${idx}</clipindex></link>`;
    return `<clipitem id="${id}"><name>kayit.mp4</name><duration>36000</duration>` +
        `<rate><timebase>${opts.rate || 60}</timebase>${opts.ntsc ? '<ntsc>TRUE</ntsc>' : ''}</rate><start>${s}</start><end>${e}</end>` +
        `<in>${inF}</in><out>${opts.out !== undefined ? opts.out : inF + (e - s)}</out>` +
        `<pproTicksIn>${inF * TPF}</pproTicksIn><pproTicksOut>${opts.tOut !== undefined ? opts.tOut : (inF + (e - s)) * TPF}</pproTicksOut>` +
        (opts.fileDef ? '<file id="file-1"><name>kayit.mp4</name><pathurl>file://x/kayit.mp4</pathurl></file>' : '<file id="file-1"/>') +
        (opts.filter || '') +
        (opts.links || []).map(l => link(...l)).join('') +
        `<labels><label2>${kind}</label2></labels></clipitem>`;
}
const KEYS = '<filter><effect><effectid>audiolevels</effectid><parameter><parameterid>level</parameterid>' +
    '<keyframe><when>700</when><value>1</value></keyframe><keyframe><when>701</when><value>0</value></keyframe></parameter></effect></filter>';
function sequence(video, audio, extra = '') {
    return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4">\n<sequence id="sequence-1" MZ.EditLine="0">' +
        '<uuid>aaaa</uuid><duration>1200</duration><rate><timebase>60</timebase></rate><name>ham</name><media>' +
        `<video><format/><track MZ.TrackTargeted="1">${video}<enabled>TRUE</enabled><locked>FALSE</locked></track></video>` +
        `<audio><track>${audio}<enabled>TRUE</enabled></track></audio></media>${extra}</sequence>\n</xmeml>\n`;
}
// V1 ve A1'de tek klip: sequence 0-1200 kare (20 sn), kaynakta 600. kareden başlıyor
const L = [['v1', 'video', 1, 1], ['a1', 'audio', 1, 1]];
const RAW = sequence(clip('v1', 'video', 0, 1200, 600, { fileDef: true, links: L }),
    clip('a1', 'audio', 0, 1200, 600, { links: L, filter: KEYS }),
    '<marker><name>m1</name><in>60</in><out>-1</out></marker><marker><name>m2</name><in>300</in><out>-1</out></marker>' +
    '<marker><name>m3</name><in>900</in><out>960</out></marker>');
// kesimler: 2-4 sn ve 10-11 sn -> kareler 120-240 ve 600-660
const CUTS = [{ start: 10, end: 11 }, { start: 2, end: 4 }];

const items = xml => {
    const tracks = [];
    (function walk(n) {
        if (n.tag === 'track') tracks.push(n.children.filter(c => c.tag === 'clipitem'));
        (n.children || []).forEach(walk);
    })(X.parse(xml));
    const t = (n, tag) => { const c = n.children.find(k => k.tag === tag); return c && c.children[0] ? c.children[0].raw : null; };
    return tracks.map(list => list.map(c => ({
        id: /id="([^"]+)"/.exec(c.attrs)[1], start: +t(c, 'start'), end: +t(c, 'end'), in: +t(c, 'in'), out: +t(c, 'out'),
        tIn: +t(c, 'pproTicksIn'), tOut: +t(c, 'pproTicksOut'),
        file: c.children.find(k => k.tag === 'file'),
        links: c.children.filter(k => k.tag === 'link').map(l => [t(l, 'linkclipref'), +t(l, 'clipindex')]),
        keys: X.serialize(c).split('<keyframe>').length - 1
    })));
};

test('parse + serialize reproduces the document byte for byte', () => {
    assert.strictEqual(X.serialize(X.parse(RAW)), RAW);
    const odd = '<a x="1>2" y=\'<\'><!-- <b> --><b/>t&amp;x<![CDATA[<c>]]></a>';
    assert.strictEqual(X.serialize(X.parse(odd)), odd);
    assert.throws(() => X.parse('<a><b></a>'), /bozuk/);
});

test('keep-gaps mode splits every track at the cut frames and keeps timeline positions', () => {
    const r = X.cutSequenceXml(RAW, CUTS, { fps: 60, ripple: false, name: 'ham kesilmiş', uuid: 'bbbb' });
    const [v, a] = items(r.xml);
    assert.deepStrictEqual(v.map(c => [c.start, c.end, c.in, c.out]),
        [[0, 120, 600, 720], [240, 600, 840, 1200], [660, 1200, 1260, 1800]]);
    assert.deepStrictEqual(a.map(c => [c.start, c.end, c.in, c.out]), v.map(c => [c.start, c.end, c.in, c.out]));
    assert.deepStrictEqual(v.map(c => [c.tIn, c.tOut]), [[600 * TPF, 720 * TPF], [840 * TPF, 1200 * TPF], [1260 * TPF, 1800 * TPF]]);
    assert.deepStrictEqual([r.clipsBefore, r.clipsAfter, r.cutFrames], [2, 6, 180]);
    assert(r.xml.includes('<name>ham kesilmiş</name>') && r.xml.includes('<uuid>bbbb</uuid>'));
    assert(r.xml.includes('<duration>1200</duration>') && r.xml.includes('<in>300</in>'));   // süre ve marker yerinde
});

test('close-gaps mode shifts pieces, markers and the duration', () => {
    const r = X.cutSequenceXml(RAW, CUTS, { fps: 60, ripple: true });
    const [v] = items(r.xml);
    assert.deepStrictEqual(v.map(c => [c.start, c.end, c.in, c.out]),
        [[0, 120, 600, 720], [120, 480, 840, 1200], [480, 1020, 1260, 1800]]);
    assert(r.xml.includes('<duration>1020</duration>'));
    const marks = [...r.xml.matchAll(/<marker><name>(m\d)<\/name><in>(-?\d+)<\/in><out>(-?\d+)<\/out>/g)].map(m => [m[1], +m[2], +m[3]]);
    assert.deepStrictEqual(marks, [['m1', 60, -1], ['m2', 180, -1], ['m3', 720, 780]]);
});

test('ids are unique, links point to the piece in the same kept range, media is defined once and first', () => {
    const r = X.cutSequenceXml(RAW, CUTS, { fps: 60, ripple: true });
    const [v, a] = items(r.xml), all = v.concat(a);
    assert.strictEqual(new Set(all.map(c => c.id)).size, 6);
    v.forEach((c, i) => assert.deepStrictEqual(c.links, [[v[i].id, i + 1], [a[i].id, i + 1]]));
    a.forEach((c, i) => assert.deepStrictEqual(c.links, [[v[i].id, i + 1], [a[i].id, i + 1]]));
    assert.deepStrictEqual(all.map(c => c.file.selfClose ? 'ref' : 'def'), ['def', 'ref', 'ref', 'ref', 'ref', 'ref']);
    assert(a.every(c => c.keys === 2));   // anahtar kareler kaynak karesinde: her parçaya aynen taşınır
});

test('a cut that swallows the first clip moves the media definition to the next piece; untouched clips keep everything', () => {
    const raw = sequence(clip('v1', 'video', 0, 300, 0, { fileDef: true, links: [['v1', 'video', 1, 1]] }) +
        clip('v2', 'video', 300, 900, 300, { links: [['v2', 'video', 1, 2]] }), '');
    const r = X.cutSequenceXml(raw, [{ start: 0, end: 5 }], { fps: 60, ripple: false });
    const [v] = items(r.xml);
    assert.deepStrictEqual(v.map(c => [c.start, c.end, c.in, c.out, c.file.selfClose, c.links[0][1]]), [[300, 900, 300, 900, false, 1]]);
    assert(r.xml.includes('<pathurl>file://x/kayit.mp4</pathurl>'));
});

test('a clip whose frame rate differs from the sequence is split in its own frames', () => {
    // 30 fps klip 60 fps sequence'te: 600 sequence karesi = 300 kaynak karesi
    const raw = sequence(clip('v1', 'video', 0, 600, 100, { fileDef: true, rate: 30, out: 400 }), '');
    const [v] = items(X.cutSequenceXml(raw, [{ start: 2, end: 4 }], { fps: 60, ripple: true }).xml);
    assert.deepStrictEqual(v.map(c => [c.start, c.end, c.in, c.out]), [[0, 120, 100, 160], [120, 480, 220, 400]]);
});

test('odd-rate footage (60.00024 fps): piece ticks follow the frame numbers, so video and audio start at the same source time', () => {
    // Kayıt gerçekte 60.00024 fps: 1200 kare 1200 x 4233583066 tick sürer, XML timebase'i yine 60.
    // Premiere görüntüde <in> karesini, seste pproTicksIn'i kullanır; ikisi aynı anı göstermeli.
    const REAL = 4233583066, odd = { tOut: 1200 * REAL };
    const raw = sequence(clip('v1', 'video', 0, 1200, 0, Object.assign({ fileDef: true }, odd)), clip('a1', 'audio', 0, 1200, 0, odd));
    const [v, a] = items(X.cutSequenceXml(raw, [{ start: 10, end: 11 }], { fps: 60.00024, ripple: false }).xml);
    assert.deepStrictEqual(v.map(c => [c.in, c.out]), [[0, 600], [660, 1200]]);
    v.concat(a).forEach(c => assert.deepStrictEqual([c.tIn, c.tOut], [c.in * TPF, c.out * TPF]));
});

test('ntsc clips advance ticks by 1001/1000 frames', () => {
    const raw = sequence(clip('v1', 'video', 0, 600, 0, { fileDef: true, rate: 30, ntsc: true, out: 300, tOut: 300 * 8475667200 }), '');
    const [v] = items(X.cutSequenceXml(raw, [{ start: 2, end: 4 }], { fps: 60, ripple: true }).xml);
    assert.deepStrictEqual(v.map(c => [c.in, c.out, c.tIn, c.tOut]),
        [[0, 60, 0, 60 * 8475667200], [120, 300, 120 * 8475667200, 300 * 8475667200]]);
});

test('second stereo stream (game audio): source track index is rewritten to its first channel', () => {
    // Premiere dışa aktarırken akış sırasını (2) yazar, içe aktarırken kanal sırası (3) bekler; düzeltilmezse
    // A2 "Ch. R (1):L" olur: mikrofonun sağ kanalı + oyunun sol kanalı.
    const file = '<file id="file-1"><media><video/><audio><channelcount>2</channelcount></audio>' +
        '<audio><channelcount>2</channelcount></audio></media></file>';
    const st = n => `<sourcetrack><mediatype>audio</mediatype><trackindex>${n}</trackindex></sourcetrack>`;
    const item = (id, n, type) => `<clipitem id="${id}"${type ? ` premiereChannelType="${type}"` : ''}><name>k</name>` +
        `<rate><timebase>60</timebase></rate><start>0</start><end>600</end><in>0</in><out>600</out>FILE${st(n)}</clipitem>`;
    const track = body => `<track>${body}</track>`;
    const raw = ('<xmeml version="4"><sequence id="s"><duration>600</duration><rate><timebase>60</timebase></rate><name>n</name><media>' +
        '<video></video><audio>' + track(item('a1l', 1, 'stereo')) + track(item('a1r', 1, 'stereo')) +
        track(item('a2l', 2, 'stereo')) + track(item('a2r', 2, 'stereo')) + track(item('m', 2, 'mono')) +
        '</audio></media></sequence></xmeml>').replace('FILE', file).replace(/FILE/g, '<file id="file-1"/>');
    const out = X.cutSequenceXml(raw, [{ start: 2, end: 4 }], { fps: 60, ripple: false }).xml;
    const idx = [...out.matchAll(/<clipitem id="[^"]+"( premiereChannelType="(\w+)")?>[\s\S]*?<trackindex>(\d+)<\/trackindex>/g)].map(m => (m[2] || '-') + m[3]);
    // her klip iki parça: A1 (1. akış) 1 kalır, A2 (2. akış) 3 olur, stereo olmayan klibe dokunulmaz
    assert.deepStrictEqual(idx, ['stereo1', 'stereo1', 'stereo1', 'stereo1', 'stereo3', 'stereo3', 'stereo3', 'stereo3', 'mono2', 'mono2']);
});

test('unsupported structures are refused instead of producing a wrong sequence', () => {
    const remap = '<filter><effect><effectid>timeremap</effectid></effect></filter>';
    assert.throws(() => X.cutSequenceXml(sequence(clip('v1', 'video', 0, 600, 0, { fileDef: true, filter: remap }), ''),
        [{ start: 2, end: 4 }], { fps: 60 }), /Hızı değiştirilmiş/);
    assert.throws(() => X.cutSequenceXml(sequence(clip('v1', 'video', 0, 600, 0, { fileDef: true }) + '<transitionitem/>', ''),
        [{ start: 2, end: 4 }], { fps: 60 }), /Geçiş/);
    assert.throws(() => X.cutSequenceXml('<xmeml><bin/></xmeml>', [], { fps: 60 }), /tanınmadı/);
    // hızı değişmiş klip kesime denk gelmiyorsa sorun değil
    const ok = X.cutSequenceXml(sequence(clip('v1', 'video', 0, 600, 0, { fileDef: true, filter: remap }), ''),
        [{ start: 15, end: 16 }], { fps: 60 });
    assert.strictEqual(ok.clipsAfter, 1);
});

if (failed) process.exitCode = 1;

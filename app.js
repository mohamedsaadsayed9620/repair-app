/* استلام الشاشات - المركز الهندسي: نسخة مستقلة */
(function () {
'use strict';

var SHOP_PHONE = '01201893909';
var SHOP_ADDRESS = 'أول شارع رجائي، اتجاه صلاح سالم، بني سويف';
var DEVICE_TYPES = ['تلفزيون', 'شاشة كمبيوتر', 'لابتوب', 'رسيفر', 'أخرى'];
var STORE_KEY = 'mh-repair-v1';
var STATUS_LABEL = { received: 'استلمناه', repairing: 'في الصيانة', ready: 'جاهز', delivered: 'اتسلّم' };
var STATUS_ORDER = ['received', 'repairing', 'ready', 'delivered'];

/* ---------- البيانات ---------- */
function todayStr() {
    var t = new Date();
    var p = function (x) { return String(x).padStart(2, '0'); };
    return t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate());
}

function load() {
    try {
        var d = JSON.parse(localStorage.getItem(STORE_KEY));
        if (d && Array.isArray(d.records)) return {
            records: d.records, seq: typeof d.seq === 'number' ? d.seq : 1001,
            exps: Array.isArray(d.exps) ? d.exps : [], cats: Array.isArray(d.cats) ? d.cats : [],
            eseq: typeof d.eseq === 'number' ? d.eseq : 1
        };
    } catch (e) { /* storage unavailable or corrupt */ }
    return { records: [], seq: 1001, exps: [], cats: [], eseq: 1 };
}

var state = load();
var camStream = null;
var DEFAULT_CATS = ['كهرباء', 'مياه', 'إيجار', 'إنترنت', 'مرتبات', 'أدوات وعدة', 'أخرى'];
function allCats() { return DEFAULT_CATS.concat(state.cats.filter(function (c) { return DEFAULT_CATS.indexOf(c) < 0; })); }
function sumExps(list) { return list.reduce(function (t, e) { return t + (parseFloat(e.a) || 0); }, 0); }
function monthOf(m) { return state.exps.filter(function (e) { return String(e.d).indexOf(m) === 0; }).sort(function (x, y) { return x.d < y.d ? 1 : x.d > y.d ? -1 : y.k - x.k; }); }


function persist() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
}

function allRecords() {
    return state.records.slice().sort(function (x, y) {
        return parseInt(y.i.slice(3), 10) - parseInt(x.i.slice(3), 10);
    });
}

function findRec(id) {
    for (var k = 0; k < state.records.length; k++) if (state.records[k].i === id) return state.records[k];
    return null;
}

function saveRec(rec) {
    for (var k = 0; k < state.records.length; k++) {
        if (state.records[k].i === rec.i) { state.records[k] = rec; persist(); return; }
    }
    state.records.push(rec);
    persist();
}

function nextId() {
    var id = 'MH-' + state.seq;
    state.seq += 1;
    persist();
    return id;
}

function normalizeId(input) {
    var s = String(input || '').replace(/[٠-٩]/g, function (ch) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)); });
    var mh = s.match(/mh-?\s*(\d{2,})/i);
    if (mh) return 'MH-' + mh[1];
    var bare = s.trim().match(/^(\d{2,})$/);
    return bare ? 'MH-' + bare[1] : '';
}

function normalizePhone(p) {
    var d = String(p || '').replace(/[٠-٩]/g, function (ch) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)); }).replace(/\D/g, '');
    if (d.indexOf('00') === 0) d = d.slice(2);
    if (d.indexOf('0') === 0) d = '2' + d;
    return d;
}

function stickerWaLink(rec) {
    return 'https://wa.me/' + normalizePhone(SHOP_PHONE) + '?text=' + encodeURIComponent('استفسار عن جهاز رقم ' + rec.i);
}

function readyMessage(rec) {
    var cost = rec.c ? ' التكلفة: ' + rec.c + ' جنيه.' : '';
    var device = [rec.t, rec.b, rec.z, rec.f].filter(Boolean).join('، ');
    return 'أهلاً ' + rec.n + '، معاك المركز الهندسي لصيانة الشاشات 👋 جهازك رقم ' + rec.i + (device ? ' (' + device + ')' : '') + ' جاهز للاستلام.' + cost + ' العنوان: ' + SHOP_ADDRESS + '.';
}

function waLink(rec) {
    return 'https://wa.me/' + normalizePhone(rec.p) + '?text=' + encodeURIComponent(readyMessage(rec));
}

function sumCosts(list) {
    return list.reduce(function (t, r) { return t + (parseFloat(r.c) || 0); }, 0);
}

/* ---------- عرض ---------- */
function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
}

function qrSvg(text, size) {
    var qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    var n = qr.getModuleCount();
    var rects = '';
    for (var r = 0; r < n; r++) {
        for (var c = 0; c < n; c++) {
            if (qr.isDark(r, c)) rects += '<rect x="' + c + '" y="' + r + '" width="1" height="1"/>';
        }
    }
    return '<svg viewBox="-2 -2 ' + (n + 4) + ' ' + (n + 4) + '" width="' + size + '" height="' + size + '" shape-rendering="crispEdges" role="img" aria-label="باركود">' +
        '<rect x="-2" y="-2" width="' + (n + 4) + '" height="' + (n + 4) + '" fill="#ffffff"/>' +
        '<g fill="#000000">' + rects + '</g></svg>';
}

function factsHtml(items) {
    return '<dl class="facts">' + items.map(function (it) {
        return '<div class="row"><dt>' + esc(it.label) + '</dt><dd>' + it.value + '</dd></div>';
    }).join('') + '</dl>';
}

function groupHtml(label, inner, heading) {
    return '<section class="group">' + (heading ? '<h2>' + esc(label) + '</h2>' : '<p class="group-label">' + esc(label) + '</p>') + inner + '</section>';
}

function fieldHtml(id, label, value, attrs) {
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label>' +
        '<input id="' + id + '" value="' + esc(value) + '" ' + (attrs || '') + '></div>';
}

function fieldVal(id) {
    var el = document.getElementById(id);
    return el ? el.value.trim() : '';
}

function selectHtml(id, label, options, value, attrs) {
    var opts = options.map(function (o) {
        return '<option value="' + esc(o) + '"' + (o === value ? ' selected' : '') + '>' + esc(o) + '</option>';
    }).join('');
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label>' +
        '<select id="' + id + '" ' + (attrs || '') + '>' + opts + '</select></div>';
}

function tileHtml(k, v, cls) {
    return '<div class="tile ' + (cls || '') + '"><span class="k">' + esc(k) + '</span><span class="v">' + esc(v) + '</span></div>';
}

function deviceLine(r) {
    return [r.t, r.b, r.z, r.f].filter(Boolean).join(' · ');
}

function itemHtml(r, clickable) {
    var detail = [deviceLine(r), STATUS_LABEL[r.s], r.d].filter(Boolean).join(' · ');
    var inner = '<span class="rp-item-main"><span class="rp-item-name">' + esc(r.n) + '</span>' +
        '<span class="rp-item-detail">' + esc(detail) + '</span></span>' +
        '<span class="rp-item-value">' + (r.c ? esc(r.c) + ' ج' : '') + '</span>';
    if (clickable) return '<button type="button" class="rp-item" data-open="' + esc(r.i) + '">' + inner + '</button>';
    return '<div class="rp-item rp-item-static">' + inner + '</div>';
}

function stickerHtml(rec) {
    var body = '<div class="rp-sticker-id"><bdi>' + esc(rec.i) + '</bdi></div>' +
        '<div class="rp-sticker-line rp-sticker-strong">' + esc(rec.n) + '</div>' +
        '<div class="rp-sticker-line"><bdi dir="ltr">' + esc(rec.p) + '</bdi></div>' +
        (rec.t ? '<div class="rp-sticker-line">' + esc(rec.t) + '</div>' : '') +
        (rec.b ? '<div class="rp-sticker-line">' + esc(rec.b) + '</div>' : '') +
        (rec.z ? '<div class="rp-sticker-line">' + esc(rec.z) + '</div>' : '') +
        (rec.f ? '<div class="rp-sticker-line">' + esc(rec.f) + '</div>' : '') +
        '<div class="rp-sticker-line">' + esc(rec.d) + '</div>' +
        '<div class="rp-sticker-warranty">ضمان عام</div>';
    return '<div class="rp-sticker">' +
        '<div class="rp-sticker-head"><div class="shop">المركز الهندسي لصيانة الشاشات</div>' +
        '<div class="call">للاستعلام اتصل: <bdi dir="ltr">' + SHOP_PHONE + '</bdi></div>' +
        '<div class="addr">' + esc(SHOP_ADDRESS) + '</div></div>' +
        '<div class="rp-sticker-main"><div class="rp-sticker-qr">' + qrSvg(stickerWaLink(rec), 150) + '</div>' +
        '<div class="rp-sticker-body">' + body + '</div></div></div>';
}

function go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
}

/* ---------- الصفحات ---------- */
function viewHome() {
    var today = todayStr();
    var recs = allRecords();
    var todays = recs.filter(function (r) { return r.d === today; });
    var deliveredToday = recs.filter(function (r) { return r.dd === today; });
    var active = recs.filter(function (r) { return r.s !== 'delivered'; });
    var ready = recs.filter(function (r) { return r.s === 'ready'; });
    var html = groupHtml('النهارده',
        '<div class="tiles">' +
        tileHtml('أجهزة اتسجلت', String(todays.length)) +
        tileHtml('أجهزة اتسلّمت', String(deliveredToday.length)) +
        tileHtml('واقف في المحل', active.length + ' جهاز', 'accent') +
        tileHtml('جاهز للاستلام', ready.length + ' جهاز', 'accent') +
        '</div><p class="caption">إيراد التسليم النهارده: ' + sumCosts(deliveredToday) + ' جنيه</p>', true);
    var list = active.length === 0
        ? '<p>مفيش أجهزة واقفة في المحل. دوس «جهاز جديد» عشان تسجّل أول جهاز.</p>'
        : '<div class="rp-list">' + active.map(function (r) { return itemHtml(r, true); }).join('') + '</div>';
    html += groupHtml('الأجهزة في المحل', list, true);
    html += groupHtml('النسخة الاحتياطية',
        '<p>حمّل كل السجلات في ملف يتفتح بالإكسل وخليه عندك. لو بيانات الموبايل اتمسحت أو غيّرت الموبايل، ارجّعها من نفس الملف.</p>' +
        '<div class="actions"><button type="button" class="btn btn-secondary" id="dl-backup">حمّل نسخة احتياطية (Excel)</button>' +
        '<button type="button" class="btn btn-ghost" id="restore-btn">استرجاع من ملف</button></div>' +
        '<input type="file" id="restore-file" accept=".csv,text/csv" style="display:none">' +
        '<div id="backup-msg"></div>', true);
    return html;
}

function viewNew() {
    var html = '<div class="callout callout-info"><strong>رقم الطلب</strong>بيتولد لوحده وبيطبع على الستيكر، وتقدر تفتح بيه الجهاز من شاشة «مسح».</div>' +
        fieldHtml('f-n', 'اسم العميل', '') +
        fieldHtml('f-p', 'تليفون العميل', '', 'inputmode="tel" dir="ltr"') +
        selectHtml('f-t', 'نوع الجهاز', DEVICE_TYPES, 'تلفزيون') +
        fieldHtml('f-b', 'ماركة الجهاز (مثال: سامسونج)', '') +
        fieldHtml('f-z', 'مقاس الشاشة (مثال: ٤٣ بوصة)', '') +
        fieldHtml('f-f', 'العطل (مثال: شاشة مكسورة)', '') +
        fieldHtml('f-c', 'السعر للعميل بالجنيه', '', 'inputmode="decimal" dir="ltr"') +
        fieldHtml('f-x', 'مصاريفك على الجهاز (قطع غيار، خاصة بيك)', '', 'inputmode="decimal" dir="ltr"') +
        fieldHtml('f-d', 'تاريخ الاستلام', todayStr(), 'dir="ltr"') +
        fieldHtml('f-o', 'ملاحظات', '') +
        '<div id="err"></div>' +
        '<button type="button" class="btn btn-primary" id="save-new">سجّل الجهاز واطلع الستيكر</button>';
    return groupHtml('تسجيل جهاز جديد', html, true);
}

function bindNew() {
    document.getElementById('save-new').addEventListener('click', function () {
        var n = fieldVal('f-n'), p = fieldVal('f-p');
        if (!n || !p) {
            document.getElementById('err').innerHTML = '<div class="callout callout-danger"><strong>كمّل البيانات</strong>اكتب اسم العميل ورقم موبايله.</div>';
            return;
        }
        var rec = {
            i: nextId(), n: n, p: p, t: fieldVal('f-t'), b: fieldVal('f-b'), z: fieldVal('f-z'), f: fieldVal('f-f'),
            c: fieldVal('f-c'), x: fieldVal('f-x'), d: fieldVal('f-d') || todayStr(), s: 'received', o: fieldVal('f-o'), rd: '', dd: '',
        };
        saveRec(rec);
        go('#/device/' + encodeURIComponent(rec.i));
    });
}

function viewDevice(id) {
    var rec = findRec(id);
    if (!rec) {
        return groupHtml('الجهاز مش موجود',
            '<p>مفيش جهاز بالرقم <bdi>' + esc(id) + '</bdi>. اتأكد من الرقم وجرب تاني.</p>' +
            '<button type="button" class="btn btn-secondary" data-nav="#/scan">ارجع للمسح</button>', true);
    }
    var profit = (parseFloat(rec.c) || 0) - (parseFloat(rec.x) || 0);
    var facts = [
        { label: 'رقم الطلب', value: '<bdi>' + esc(rec.i) + '</bdi>' },
        { label: 'العميل', value: esc(rec.n) },
        { label: 'تليفون العميل', value: '<bdi dir="ltr">' + esc(rec.p) + '</bdi>' },
        { label: 'نوع الجهاز', value: esc(rec.t || 'مش مكتوب') },
        { label: 'ماركة الجهاز', value: esc(rec.b || 'مش مكتوبة') },
        { label: 'مقاس الشاشة', value: esc(rec.z || 'مش مكتوب') },
        { label: 'العطل', value: esc(rec.f || 'مش مكتوب') },
        { label: 'تاريخ الاستلام', value: '<bdi dir="ltr">' + esc(rec.d) + '</bdi>' },
    ];
    if (rec.o) facts.push({ label: 'ملاحظات', value: esc(rec.o) });
    var choice = '<div class="choice" role="group" aria-label="الحالة">' + STATUS_ORDER.map(function (s) {
        return '<button type="button" data-status="' + s + '" aria-pressed="' + (rec.s === s) + '">' + STATUS_LABEL[s] + '</button>';
    }).join('') + '</div>';
    var html = groupHtml('طلب رقم ' + rec.i, factsHtml(facts) + '<p class="group-label" style="margin-top:12px">الحالة</p>' + choice, true);
    html += groupHtml('الحساب (خاص بيك)', factsHtml([
        { label: 'السعر للعميل', value: rec.c ? esc(rec.c) + ' جنيه' : 'لسه' },
        { label: 'مصاريفك', value: rec.x ? esc(rec.x) + ' جنيه' : 'مفيش' },
        { label: 'صافي الربح', value: rec.c ? profit + ' جنيه' : 'لسه' },
    ]) + '<p class="caption">الأرقام دي ليك انت بس، ومش بتظهر على الستيكر اللي بيتلزق على جهاز العميل.</p>', true);
    var wa = '';
    if (rec.s === 'ready' || rec.s === 'delivered') {
        wa = '<p>' + esc(readyMessage(rec)) + '</p>' +
            '<div class="actions"><a class="btn btn-primary" href="' + waLink(rec) + '" target="_blank" rel="noopener">ابعت الرسالة على واتساب</a></div>';
    } else {
        wa = '<p>لما الجهاز يبقى جاهز، غيّر الحالة لـ«جاهز» وهيطلعلك زرار يبعت للعميل رسالة «جهازك جاهز للاستلام».</p>';
    }
    html += groupHtml('رسالة الواتساب', wa, true);
    var szOpts = STICKER_SIZES.map(function (sz, i) {
        return '<option value="' + i + '"' + (i === stickerSizeIdx() ? ' selected' : '') + '>' + arDigits(sz[0]) + '×' + arDigits(sz[1]) + ' سم</option>';
    }).join('');
    html += groupHtml('الستيكر', '<div class="rp-sticker-wrap">' + stickerHtml(rec) + '</div>' +
        '<div class="field"><label for="sticker-size">مقاس الستيكر</label><select id="sticker-size">' + szOpts + '</select></div>' +
        '<div class="actions"><button type="button" class="btn btn-secondary" id="dl-sticker">نزّل الستيكر صورة (جاهزة للطباعة)</button></div>' +
        '<p class="caption">اختار مقاس الستيكر حسب الرول اللي في الطابعة، والصورة هتتنزّل بنفس المقاس جاهزة للطباعة من تطبيق الطابعة الحرارية. الرقم المكتوب ينفع تدخل بيه من شاشة «مسح» من غير ما تمسح الباركود.</p>', true);
    html += groupHtml('تعديل البيانات', '<button type="button" class="btn btn-secondary" data-nav="#/edit/' + encodeURIComponent(rec.i) + '">عدّل بيانات الجهاز</button>', true);
    html += groupHtml('', '<button type="button" class="btn btn-ghost" data-nav="#/">رجوع للرئيسية</button>', false);
    return html;
}

function bindDevice(id) {
    var rec = findRec(id);
    if (!rec) return;
    var dlSt = document.getElementById('dl-sticker');
    if (dlSt) dlSt.addEventListener('click', function () {
        var cur = findRec(id);
        if (cur) downloadSticker(cur);
    });
    var szSel = document.getElementById('sticker-size');
    if (szSel) szSel.addEventListener('change', function () {
        localStorage.setItem(STICKER_SIZE_KEY, String(szSel.value));
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-status]'), function (btn) {
        btn.addEventListener('click', function () {
            var s = btn.getAttribute('data-status');
            var cur = findRec(id);
            if (!cur) return;
            saveRec(Object.assign({}, cur, {
                s: s,
                rd: s === 'ready' ? todayStr() : cur.rd,
                dd: s === 'delivered' ? todayStr() : cur.dd,
            }));
            render();
        });
    });
}

function viewEdit(id) {
    var rec = findRec(id);
    if (!rec) return groupHtml('الجهاز مش موجود', '<p>مفيش جهاز بالرقم <bdi>' + esc(id) + '</bdi>.</p>', true);
    var html = fieldHtml('e-n', 'اسم العميل', rec.n) +
        fieldHtml('e-p', 'تليفون العميل', rec.p, 'inputmode="tel" dir="ltr"') +
        selectHtml('e-t', 'نوع الجهاز', DEVICE_TYPES, rec.t || 'تلفزيون') +
        fieldHtml('e-b', 'ماركة الجهاز', rec.b) +
        fieldHtml('e-z', 'مقاس الشاشة', rec.z) +
        fieldHtml('e-f', 'العطل', rec.f) +
        fieldHtml('e-c', 'السعر للعميل بالجنيه', rec.c, 'inputmode="decimal" dir="ltr"') +
        fieldHtml('e-x', 'مصاريفك على الجهاز (خاصة بيك)', rec.x, 'inputmode="decimal" dir="ltr"') +
        fieldHtml('e-o', 'ملاحظات', rec.o) +
        '<div class="actions"><button type="button" class="btn btn-primary" id="save-edit">احفظ التعديل</button>' +
        '<button type="button" class="btn btn-ghost" data-nav="#/device/' + encodeURIComponent(rec.i) + '">إلغاء</button></div>';
    return groupHtml('تعديل البيانات', html, true);
}

function bindEdit(id) {
    var btn = document.getElementById('save-edit');
    if (!btn) return;
    btn.addEventListener('click', function () {
        var cur = findRec(id);
        if (!cur) return;
        saveRec(Object.assign({}, cur, {
            n: fieldVal('e-n'), p: fieldVal('e-p'), t: fieldVal('e-t'), b: fieldVal('e-b'), z: fieldVal('e-z'),
            f: fieldVal('e-f'), c: fieldVal('e-c'), x: fieldVal('e-x'), o: fieldVal('e-o'),
        }));
        go('#/device/' + encodeURIComponent(id));
    });
}

function viewScan() {
    var html = '<div id="cam-area"><button type="button" class="btn btn-primary" id="start-cam">افتح الكاميرا وامسح الباركود</button></div><div id="cam-err"></div>';
    var manual = groupHtml('أو اكتب رقم الجهاز',
        fieldHtml('manual-id', 'رقم الجهاز (مثال: MH-1001)', '', 'dir="ltr"') +
        '<div id="err"></div>' +
        '<button type="button" class="btn btn-primary" id="open-manual">افتح الجهاز</button>', true);
    return groupHtml('مسح ستيكر', html, true) + manual;
}

function stopCam() {
    if (camStream) {
        camStream.getTracks().forEach(function (t) { t.stop(); });
        camStream = null;
    }
}

function openId(raw) {
    var id = normalizeId(raw);
    var err = document.getElementById('err');
    if (!id) { if (err) err.innerHTML = '<div class="callout callout-danger"><strong>الرقم مش مظبوط</strong>اكتب رقم الجهاز زي MH-1001</div>'; return; }
    if (findRec(id)) { stopCam(); go('#/device/' + encodeURIComponent(id)); }
    else if (err) err.innerHTML = '<div class="callout callout-danger"><strong>الرقم مش مظبوط</strong>مفيش جهاز بالرقم ' + esc(id) + ' اتسجل على الموبايل ده.</div>';
}

function bindScan() {
    document.getElementById('open-manual').addEventListener('click', function () {
        openId(fieldVal('manual-id'));
    });
    document.getElementById('manual-id').addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') openId(fieldVal('manual-id'));
    });
    var startBtn = document.getElementById('start-cam');
    if (startBtn) startBtn.addEventListener('click', startCam);
}

function startCam() {
    var errBox = document.getElementById('cam-err');
    errBox.innerHTML = '';
    var Detector = window.BarcodeDetector;
    if (!Detector || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        errBox.innerHTML = '<div class="callout callout-warning"><strong>الكاميرا مش متاحة</strong>المسح بالكاميرا مش مدعوم من المتصفح ده. اكتب رقم الجهاز يدوي تحت، أو امسح الستيكر بكاميرا الموبايل العادية واقرأ الرقم.</div>';
        return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(function (stream) {
        camStream = stream;
        var area = document.getElementById('cam-area');
        area.innerHTML = '<video id="cam-video" class="rp-video" muted playsinline></video>' +
            '<button type="button" class="btn btn-secondary" id="stop-cam">قفل الكاميرا</button>';
        var video = document.getElementById('cam-video');
        video.srcObject = stream;
        video.play().catch(function () {});
        document.getElementById('stop-cam').addEventListener('click', function () {
            stopCam();
            area.innerHTML = '<button type="button" class="btn btn-primary" id="start-cam">افتح الكاميرا وامسح الباركود</button>';
            document.getElementById('start-cam').addEventListener('click', startCam);
        });
        var detector = new Detector({ formats: ['qr_code'] });
        var tick = function () {
            if (!camStream) return;
            if (video.readyState >= 2) {
                detector.detect(video).then(function (codes) {
                    if (codes.length > 0) { openId(codes[0].rawValue); return; }
                    window.setTimeout(tick, 350);
                }).catch(function () { window.setTimeout(tick, 350); });
            } else {
                window.setTimeout(tick, 350);
            }
        };
        tick();
    }).catch(function () {
        errBox.innerHTML = '<div class="callout callout-warning"><strong>الكاميرا مش متاحة</strong>مقدرناش نوصل للكاميرا. اكتب رقم الجهاز يدوي تحت، أو امسح الستيكر بكاميرا الموبايل العادية واقرأ الرقم.</div>';
    });
}

function viewExpenses() {
    var month = todayStr().slice(0, 7);
    var cats = allCats();
    var opts = cats.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
    var form = '<div class="field"><label for="x-cat">البند</label><select id="x-cat" class="sel">' + opts + '<option value="__new">+ بند جديد...</option></select></div>' +
        '<div class="field" id="x-newcat-wrap" style="display:none"><label for="x-newcat">اسم البند الجديد</label><input id="x-newcat"></div>' +
        fieldHtml('x-amt', 'المبلغ بالجنيه', '', 'inputmode="decimal" dir="ltr"') +
        fieldHtml('x-date', 'التاريخ', todayStr(), 'dir="ltr"') +
        fieldHtml('x-note', 'ملاحظة (اختياري)', '') +
        '<div id="x-err"></div><button type="button" class="btn btn-primary" id="x-save">احفظ المصروف</button>';
    var html = groupHtml('إضافة مصروف محل', form, true);
    var list = monthOf(month);
    var byCat = {};
    list.forEach(function (e) { byCat[e.c] = (byCat[e.c] || 0) + (parseFloat(e.a) || 0); });
    var catFacts = Object.keys(byCat).map(function (c) { return { label: c, value: byCat[c] + ' جنيه' }; });
    catFacts.push({ label: 'إجمالي الشهر ده', value: sumExps(list) + ' جنيه' });
    html += groupHtml('مصاريف الشهر ده', list.length ? factsHtml(catFacts) : '<p>لسه مفيش مصاريف الشهر ده.</p>', true);
    var items = list.length ? '<div class="rp-list">' + list.map(function (e) {
        return '<div class="rp-item rp-item-static"><span class="rp-item-main"><span class="rp-item-name">' + esc(e.c) + '</span>' +
            '<span class="rp-item-detail">' + esc([e.d, e.n].filter(Boolean).join(' · ')) + '</span></span>' +
            '<span class="rp-item-value">' + esc(e.a) + ' ج</span>' +
            '<button type="button" class="btn btn-ghost" data-delexp="' + e.k + '" aria-label="مسح">مسح</button></div>';
    }).join('') + '</div>' : '';
    if (items) html += groupHtml('تفاصيل المصاريف', items, true);
    return html;
}

function bindExpenses() {
    var sel = document.getElementById('x-cat');
    sel.addEventListener('change', function () {
        document.getElementById('x-newcat-wrap').style.display = sel.value === '__new' ? '' : 'none';
    });
    document.getElementById('x-save').addEventListener('click', function () {
        var cat = sel.value === '__new' ? fieldVal('x-newcat') : sel.value;
        var amt = parseFloat(fieldVal('x-amt').replace(/[٠-٩]/g, function (ch) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)); }));
        if (!cat || !(amt > 0)) {
            document.getElementById('x-err').innerHTML = '<div class="callout callout-danger"><strong>كمّل البيانات</strong>اختار البند واكتب المبلغ.</div>';
            return;
        }
        if (allCats().indexOf(cat) < 0) state.cats.push(cat);
        state.exps.push({ k: state.eseq, d: fieldVal('x-date') || todayStr(), c: cat, a: String(amt), n: fieldVal('x-note') });
        state.eseq += 1;
        persist();
        render();
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-delexp]'), function (b) {
        b.addEventListener('click', function () {
            if (!window.confirm('تمسح المصروف ده؟')) return;
            var k = parseInt(b.getAttribute('data-delexp'), 10);
            state.exps = state.exps.filter(function (e) { return e.k !== k; });
            persist(); render();
        });
    });
}

var reportFrom = '', reportTo = '';
function viewReport() {
    var today = todayStr();
    if (!reportFrom) reportFrom = today.slice(0, 8) + '01';
    if (!reportTo) reportTo = today;
    var from = reportFrom, to = reportTo;
    if (from > to) { var tmp = from; from = to; to = tmp; }
    var inR = function (d) { return !!d && String(d).slice(0, 10) >= from && String(d).slice(0, 10) <= to; };
    var recs = allRecords();
    var received = recs.filter(function (r) { return inR(r.d); });
    var delivered = recs.filter(function (r) { return r.s === 'delivered' && inR(r.dd); });
    var revenue = sumCosts(delivered);
    var expenses = delivered.reduce(function (t, r) { return t + (parseFloat(r.x) || 0); }, 0);
    var shopList = state.exps.filter(function (e) { return inR(e.d); });
    var shopTotal = sumExps(shopList);
    var html = groupHtml('اختار الفترة', '<div class="field"><label>من</label><input type="date" id="r-from" value="' + esc(from) + '" dir="ltr"></div>' +
        '<div class="field"><label>إلى</label><input type="date" id="r-to" value="' + esc(to) + '" dir="ltr"></div>' +
        '<div class="field"><button type="button" class="btn" id="r-today">النهارده</button> <button type="button" class="btn" id="r-month">الشهر ده</button></div>', true);
    html += groupHtml('الفترة من ' + from + ' إلى ' + to, factsHtml([
        { label: 'أجهزة اتسجلت', value: String(received.length) },
        { label: 'أجهزة اتسلّمت', value: String(delivered.length) },
        { label: 'الإيراد', value: revenue + ' جنيه' },
        { label: 'مصاريف الأجهزة (قطع غيار)', value: expenses + ' جنيه' },
        { label: 'مصاريف المحل (كهرباء، ميه، إيجار...)', value: shopTotal + ' جنيه' },
        { label: 'صافي الربح بعد كل المصاريف', value: (revenue - expenses - shopTotal) + ' جنيه' },
    ]), true);
    var list = delivered.length === 0
        ? '<p>مفيش أجهزة اتسلّمت في الفترة دي.</p>'
        : '<div class="rp-list">' + delivered.map(function (r) { return itemHtml(r, false); }).join('') + '</div>';
    html += groupHtml('الأجهزة المسلّمة في الفترة', list, true);
    return html;
}


/* ---------- النسخ الاحتياطي ---------- */
var CSV_COLS = ['id', 'name', 'phone', 'brand', 'size', 'fault', 'price', 'expenses', 'received', 'status', 'ready', 'delivered', 'notes', 'type'];

function backupCsv() {
    var q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
    var lines = [CSV_COLS.map(q).join(',')];
    allRecords().forEach(function (r) {
        lines.push([r.i, r.n, r.p, r.b, r.z, r.f, r.c, r.x, r.d, STATUS_LABEL[r.s] || r.s, r.rd, r.dd, r.o, r.t].map(q).join(','));
    });
    if (state.exps.length) {
        lines.push('');
        lines.push(['exp_id', 'date', 'category', 'amount', 'note'].map(q).join(','));
        state.exps.forEach(function (e) { lines.push([e.k, e.d, e.c, e.a, e.n].map(q).join(',')); });
    }
    return '\ufeff' + lines.join('\r\n');
}

function parseCsv(text) {
    text = String(text || '').replace(/^\ufeff/, '');
    var rows = [], row = [], cur = '', inQ = false;
    for (var i = 0; i < text.length; i++) {
        var ch = text[i];
        if (inQ) {
            if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
            else cur += ch;
        } else if (ch === '"') inQ = true;
        else if (ch === ',') { row.push(cur); cur = ''; }
        else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(cur); cur = '';
            if (row.length > 1 || row[0] !== '') rows.push(row);
            row = [];
        } else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
}

function restoreCsv(text) {
    var rows = parseCsv(text);
    if (rows.length < 2 || rows[0][0] !== 'id') throw new Error('bad file');
    var revStatus = {};
    Object.keys(STATUS_LABEL).forEach(function (k) { revStatus[STATUS_LABEL[k]] = k; });
    var recs = [], maxSeq = 1000;
    var exps = [], cats = [], eseq = 1, inExp = false;
    for (var i = 1; i < rows.length; i++) {
        var r = rows[i];
        if (r[0] === 'exp_id') { inExp = true; continue; }
        if (inExp) {
            var kk = parseInt(r[0], 10);
            if (isNaN(kk)) continue;
            exps.push({ k: kk, d: r[1] || todayStr(), c: r[2] || 'أخرى', a: r[3] || '0', n: r[4] || '' });
            if (DEFAULT_CATS.indexOf(r[2]) < 0 && cats.indexOf(r[2]) < 0 && r[2]) cats.push(r[2]);
            if (kk >= eseq) eseq = kk + 1;
            continue;
        }
        if (!r[0]) continue;
        recs.push({
            i: r[0], n: r[1] || '', p: r[2] || '', b: r[3] || '', z: r[4] || '', f: r[5] || '',
            c: r[6] || '', x: r[7] || '', d: r[8] || todayStr(), s: revStatus[r[9]] || r[9] || 'received',
            rd: r[10] || '', dd: r[11] || '', o: r[12] || '', t: r[13] || ''
        });
        var num = parseInt(String(r[0]).replace(/^MH-/, ''), 10);
        if (!isNaN(num) && num > maxSeq) maxSeq = num;
    }
    if (!recs.length) throw new Error('empty file');
    return { records: recs, seq: maxSeq + 1, exps: exps, cats: cats, eseq: eseq };
}

function downloadBackup() {
    var blob = new Blob([backupCsv()], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'نسخة-احتياطية-' + todayStr() + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function bindHome() {
    var dl = document.getElementById('dl-backup');
    if (dl) dl.addEventListener('click', downloadBackup);
    var rb = document.getElementById('restore-btn'), rf = document.getElementById('restore-file');
    if (rb && rf) {
        rb.addEventListener('click', function () { rf.click(); });
        rf.addEventListener('change', function () {
            var file = rf.files && rf.files[0];
            if (!file) return;
            var reader = new FileReader();
            reader.onload = function () {
                var msg = document.getElementById('backup-msg');
                try {
                    var restored = restoreCsv(reader.result);
                    if (!window.confirm('هيتم استبدال كل السجلات الحالية بالنسخة اللي في الملف (' + restored.records.length + ' جهاز). متأكد؟')) return;
                    state = restored;
                    persist();
                    render();
                } catch (e) {
                    if (msg) msg.innerHTML = '<div class="callout callout-danger"><strong>الملف مش مظبوط</strong>اختار ملف النسخة الاحتياطية اللي نزّلته من البرنامج.</div>';
                }
            };
            reader.readAsText(file, 'utf-8');
        });
    }
}

/* ---------- الستيكر كصورة ---------- */
var STICKER_SIZES = [[6, 4], [7, 5], [8, 5], [10, 5]];
var STICKER_SIZE_KEY = 'repair-sticker-size';
function stickerSizeIdx() {
    var v = parseInt(localStorage.getItem(STICKER_SIZE_KEY) || '0', 10);
    return (v >= 0 && v < STICKER_SIZES.length) ? v : 0;
}
function arDigits(str) {
    return String(str).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; });
}
function wrapLines(ctx, text, maxW, maxLines) {
    var words = String(text || '').split(/\s+/).filter(Boolean);
    var lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
        var test = cur ? cur + ' ' + words[i] : words[i];
        if (!cur || ctx.measureText(test).width <= maxW) cur = test;
        else { lines.push(cur); cur = words[i]; if (lines.length >= maxLines) { cur = ''; break; } }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    return lines;
}

function stickerCanvas(rec, idx) {
    if (idx == null) idx = stickerSizeIdx();
    if (!(idx >= 0 && idx < STICKER_SIZES.length)) idx = 0;
    var sz = STICKER_SIZES[idx];
    var W = sz[0] * 100, H = sz[1] * 100;
    var s = H / 400;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2 * s;
    ctx.setLineDash([8 * s, 6 * s]);
    ctx.strokeRect(4 * s, 4 * s, W - 8 * s, H - 8 * s);
    ctx.setLineDash([]);

    /* رأس الستيكر: اسم المحل + التليفون + العنوان */
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.font = 'bold ' + 23 * s + 'px sans-serif';
    ctx.fillText('المركز الهندسي لصيانة الشاشات', W / 2, 37 * s);
    ctx.font = 15 * s + 'px sans-serif';
    ctx.fillText('للاستعلام اتصل: ' + SHOP_PHONE, W / 2, 58 * s);
    ctx.font = 14 * s + 'px sans-serif';
    ctx.fillText(SHOP_ADDRESS, W / 2, 78 * s);
    ctx.beginPath();
    ctx.moveTo(16 * s, 88 * s);
    ctx.lineTo(W - 16 * s, 88 * s);
    ctx.stroke();

    /* الباركود */
    var qr = qrcode(0, 'M');
    qr.addData(stickerWaLink(rec));
    qr.make();
    var n = qr.getModuleCount(), cell = 5 * s, quiet = 2 * cell, total = (n + 4) * cell;
    var qx = W - 22 * s - total, qy = 98 * s;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qx, qy, total, total);
    ctx.fillStyle = '#000000';
    for (var r = 0; r < n; r++) {
        for (var c = 0; c < n; c++) {
            if (qr.isDark(r, c)) ctx.fillRect(qx + quiet + c * cell, qy + quiet + r * cell, cell, cell);
        }
    }

    /* بيانات الجهاز والعميل */
    var tx = qx - 18 * s;
    var maxW = tx - 16 * s;
    var ty = qy + 28 * s;
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.font = 'bold ' + 21 * s + 'px sans-serif';
    ctx.fillText(rec.i, tx, ty);
    ty += 25 * s;
    ctx.font = 'bold ' + 18 * s + 'px sans-serif';
    ctx.fillText(rec.n, tx, ty);
    ty += 23 * s;
    ctx.font = 15 * s + 'px sans-serif';
    ctx.direction = 'ltr';
    ctx.fillText(rec.p, tx, ty);
    ty += 22 * s;
    ctx.direction = 'rtl';
    var dev = [rec.t, rec.b, rec.z].filter(Boolean).join(' · ');
    if (dev) { ctx.fillText(dev, tx, ty); ty += 22 * s; }
    if (rec.f) {
        wrapLines(ctx, rec.f, maxW, 2).forEach(function (line) { ctx.fillText(line, tx, ty); ty += 20 * s; });
    }
    ctx.font = 13.5 * s + 'px sans-serif';
    ctx.fillText(rec.d, tx, ty);
    ty += 20 * s;
    ctx.font = 'bold ' + 19 * s + 'px sans-serif';
    var wy = ty + 6 * s;
    if (wy > H - 16 * s) wy = H - 16 * s;
    ctx.fillText('ضمان عام', tx, wy);
    return cv;
}

function downloadSticker(rec) {
    var idx = stickerSizeIdx();
    var sz = STICKER_SIZES[idx];
    stickerCanvas(rec, idx).toBlob(function (blob) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'sticker-' + rec.i + '-' + sz[0] + 'x' + sz[1] + '.png';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    });
}

var SAMPLE = { i: 'MH-1001', n: 'أحمد محمد', p: '01201893909', t: 'تلفزيون', b: 'سامسونج', z: '٤٣ بوصة', f: 'شاشة مكسورة', c: '350', x: '180', d: todayStr(), s: 'received', o: '', rd: '', dd: '' };

/* ---------- التوجيه ---------- */
function render() {
    stopCam();
    var hash = location.hash || '#/';
    var view = document.getElementById('view');
    var navName = 'home';
    if (hash.indexOf('#/new') === 0) { view.innerHTML = viewNew(); navName = 'new'; bindNew(); }
    else if (hash.indexOf('#/scan') === 0) { view.innerHTML = viewScan(); navName = 'scan'; bindScan(); }
    else if (hash.indexOf('#/expenses') === 0) { view.innerHTML = viewExpenses(); navName = 'exp'; bindExpenses(); }
    else if (hash.indexOf('#/report') === 0) {
        view.innerHTML = viewReport(); navName = 'report';
        var rf = document.getElementById('r-from'), rt = document.getElementById('r-to');
        if (rf) rf.addEventListener('change', function () { reportFrom = rf.value; render(); });
        if (rt) rt.addEventListener('change', function () { reportTo = rt.value; render(); });
        var b1 = document.getElementById('r-today'), b2 = document.getElementById('r-month');
        if (b1) b1.addEventListener('click', function () { reportFrom = reportTo = todayStr(); render(); });
        if (b2) b2.addEventListener('click', function () { reportFrom = todayStr().slice(0, 8) + '01'; reportTo = todayStr(); render(); });
    }
    else if (hash.indexOf('#/device/') === 0) {
        var id = decodeURIComponent(hash.slice('#/device/'.length));
        view.innerHTML = viewDevice(id); navName = 'home'; bindDevice(id);
    } else if (hash.indexOf('#/edit/') === 0) {
        var eid = decodeURIComponent(hash.slice('#/edit/'.length));
        view.innerHTML = viewEdit(eid); navName = 'home'; bindEdit(eid);
    } else if (hash.indexOf('#/sticker-sample') === 0) {
        view.innerHTML = groupHtml('الستيكر', '<div class="rp-sticker-wrap">' + stickerHtml(SAMPLE) + '</div>', true); navName = 'home';
    } else {
        view.innerHTML = viewHome(); navName = 'home'; bindHome();
    }
    var nav = document.getElementById('nav');
    var items = [['#/', 'home', 'الرئيسية'], ['#/new', 'new', 'جهاز جديد'], ['#/scan', 'scan', 'مسح'], ['#/expenses', 'exp', 'مصاريف'], ['#/report', 'report', 'التقرير']];
    nav.innerHTML = items.map(function (it) {
        return '<button type="button" data-nav="' + it[0] + '" aria-current="' + (navName === it[1] ? 'page' : 'false') + '">' + it[2] + '</button>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-nav]'), function (btn) {
        btn.addEventListener('click', function () { go(btn.getAttribute('data-nav')); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-open]'), function (btn) {
        btn.addEventListener('click', function () { go('#/device/' + encodeURIComponent(btn.getAttribute('data-open'))); });
    });
    window.scrollTo(0, 0);
}

window.addEventListener('hashchange', render);
if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(function () {}); }
var connEl = null;
function showConn() {
    if (!connEl) { connEl = document.createElement('div'); connEl.style.cssText = 'position:fixed;bottom:8px;left:8px;font-size:11.5px;padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.92);border:1px solid #c6d2e2;color:#12263f;z-index:9'; document.body.appendChild(connEl); }
    connEl.textContent = navigator.onLine ? '● أونلاين' : '● أوفلاين (شغال عادي)';
    connEl.style.color = navigator.onLine ? '#3d7a6d' : '#b3261e';
}
window.addEventListener('online', showConn); window.addEventListener('offline', showConn); showConn();
render();
})();

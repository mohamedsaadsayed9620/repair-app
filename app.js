/* استلام الشاشات - المركز الهندسي: نسخة مستقلة */
(function () {
'use strict';

var SHOP_PHONE = '01201893909';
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
        if (d && Array.isArray(d.records)) return { records: d.records, seq: typeof d.seq === 'number' ? d.seq : 1001 };
    } catch (e) { /* storage unavailable or corrupt */ }
    return { records: [], seq: 1001 };
}

var state = load();
var camStream = null;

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
    var device = [rec.b, rec.z, rec.f].filter(Boolean).join('، ');
    return 'أهلاً ' + rec.n + '، معاك المركز الهندسي لصيانة الشاشات 👋 جهازك رقم ' + rec.i + (device ? ' (' + device + ')' : '') + ' جاهز للاستلام.' + cost + ' العنوان: أول شارع رجائي، اتجاه صلاح سالم، بني سويف.';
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

function deviceLine(r) {
    return [r.b, r.z, r.f].filter(Boolean).join(' · ');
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
        (rec.b ? '<div class="rp-sticker-line">' + esc(rec.b) + '</div>' : '') +
        (rec.z ? '<div class="rp-sticker-line">' + esc(rec.z) + '</div>' : '') +
        (rec.f ? '<div class="rp-sticker-line">' + esc(rec.f) + '</div>' : '') +
        '<div class="rp-sticker-line">' + esc(rec.d) + '</div>' +
        '<div class="rp-sticker-warranty">ضمان عام</div>';
    return '<div class="rp-sticker">' +
        '<div class="rp-sticker-head"><div class="shop">المركز الهندسي لصيانة الشاشات</div>' +
        '<div class="call">للاستعلام اتصل: <bdi dir="ltr">' + SHOP_PHONE + '</bdi></div></div>' +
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
    var html = '<figure class="hero"><img src="hero.png" alt="رسم توضيحي لترابيزة صيانة شاشات تلفزيون"></figure>' +
        '<p class="caption">رسم توضيحي.</p>';
    html += groupHtml('النهارده', factsHtml([
        { label: 'أجهزة اتسجلت', value: String(todays.length) },
        { label: 'أجهزة اتسلّمت', value: String(deliveredToday.length) },
        { label: 'إيراد التسليم', value: sumCosts(deliveredToday) + ' جنيه' },
        { label: 'واقف في المحل', value: active.length + ' جهاز' },
    ]), true);
    var list = active.length === 0
        ? '<p>مفيش أجهزة واقفة في المحل. دوس «جهاز جديد» عشان تسجّل أول جهاز.</p>'
        : '<div class="rp-list">' + active.map(function (r) { return itemHtml(r, true); }).join('') + '</div>';
    html += groupHtml('الأجهزة في المحل', list, true);
    return html;
}

function viewNew() {
    var html = fieldHtml('f-n', 'اسم العميل', '') +
        fieldHtml('f-p', 'رقم الموبايل', '', 'inputmode="tel" dir="ltr"') +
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
            i: nextId(), n: n, p: p, b: fieldVal('f-b'), z: fieldVal('f-z'), f: fieldVal('f-f'),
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
        { label: 'رقم الجهاز', value: '<bdi>' + esc(rec.i) + '</bdi>' },
        { label: 'العميل', value: esc(rec.n) },
        { label: 'الموبايل', value: '<bdi dir="ltr">' + esc(rec.p) + '</bdi>' },
        { label: 'ماركة الجهاز', value: esc(rec.b || 'مش مكتوبة') },
        { label: 'مقاس الشاشة', value: esc(rec.z || 'مش مكتوب') },
        { label: 'العطل', value: esc(rec.f || 'مش مكتوب') },
        { label: 'تاريخ الاستلام', value: '<bdi dir="ltr">' + esc(rec.d) + '</bdi>' },
    ];
    if (rec.o) facts.push({ label: 'ملاحظات', value: esc(rec.o) });
    var choice = '<div class="choice" role="group" aria-label="الحالة">' + STATUS_ORDER.map(function (s) {
        return '<button type="button" data-status="' + s + '" aria-pressed="' + (rec.s === s) + '">' + STATUS_LABEL[s] + '</button>';
    }).join('') + '</div>';
    var html = groupHtml('جهاز رقم ' + rec.i, factsHtml(facts) + '<p class="group-label" style="margin-top:12px">الحالة</p>' + choice, true);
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
    html += groupHtml('الستيكر', '<div class="rp-sticker-wrap">' + stickerHtml(rec) + '</div>' +
        '<p class="caption">خود سكرين شوت للستيكر واطبعه من تطبيق الطابعة الحرارية. الرقم المكتوب ينفع تدخل بيه من شاشة «مسح» من غير ما تمسح الباركود.</p>', true);
    html += groupHtml('تعديل البيانات', '<button type="button" class="btn btn-secondary" data-nav="#/edit/' + encodeURIComponent(rec.i) + '">عدّل بيانات الجهاز</button>', true);
    html += groupHtml('', '<button type="button" class="btn btn-ghost" data-nav="#/">رجوع للرئيسية</button>', false);
    return html;
}

function bindDevice(id) {
    var rec = findRec(id);
    if (!rec) return;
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
        fieldHtml('e-p', 'رقم الموبايل', rec.p, 'inputmode="tel" dir="ltr"') +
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
            n: fieldVal('e-n'), p: fieldVal('e-p'), b: fieldVal('e-b'), z: fieldVal('e-z'),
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

function viewReport() {
    var today = todayStr();
    var month = today.slice(0, 7);
    var recs = allRecords();
    var todays = recs.filter(function (r) { return r.d === today; });
    var monthReceived = recs.filter(function (r) { return r.d.indexOf(month) === 0; });
    var monthDelivered = recs.filter(function (r) { return r.dd && r.dd.indexOf(month) === 0; });
    var revenue = sumCosts(monthDelivered);
    var expenses = monthDelivered.reduce(function (t, r) { return t + (parseFloat(r.x) || 0); }, 0);
    var lastDelivered = recs.filter(function (r) { return r.s === 'delivered'; }).slice(0, 10);
    var html = groupHtml('تقرير النهارده', factsHtml([
        { label: 'أجهزة اتسجلت', value: String(todays.length) },
        { label: 'قيمة شغل النهارده', value: sumCosts(todays) + ' جنيه' },
    ]), true);
    html += groupHtml('الشهر ده', factsHtml([
        { label: 'أجهزة اتسجلت', value: String(monthReceived.length) },
        { label: 'أجهزة اتسلّمت', value: String(monthDelivered.length) },
        { label: 'الإيراد', value: revenue + ' جنيه' },
        { label: 'المصاريف', value: expenses + ' جنيه' },
        { label: 'الصافي', value: (revenue - expenses) + ' جنيه' },
    ]), true);
    var list = lastDelivered.length === 0
        ? '<p>لسه مفيش أجهزة اتسلّمت.</p>'
        : '<div class="rp-list">' + lastDelivered.map(function (r) { return itemHtml(r, false); }).join('') + '</div>';
    html += groupHtml('آخر الأجهزة المسلّمة', list, true);
    return html;
}

var SAMPLE = { i: 'MH-1001', n: 'أحمد محمد', p: '01201893909', b: 'سامسونج', z: '٤٣ بوصة', f: 'شاشة مكسورة', c: '350', x: '180', d: todayStr(), s: 'received', o: '', rd: '', dd: '' };

/* ---------- التوجيه ---------- */
function render() {
    stopCam();
    var hash = location.hash || '#/';
    var view = document.getElementById('view');
    var navName = 'home';
    if (hash.indexOf('#/new') === 0) { view.innerHTML = viewNew(); navName = 'new'; bindNew(); }
    else if (hash.indexOf('#/scan') === 0) { view.innerHTML = viewScan(); navName = 'scan'; bindScan(); }
    else if (hash.indexOf('#/report') === 0) { view.innerHTML = viewReport(); navName = 'report'; }
    else if (hash.indexOf('#/device/') === 0) {
        var id = decodeURIComponent(hash.slice('#/device/'.length));
        view.innerHTML = viewDevice(id); navName = 'home'; bindDevice(id);
    } else if (hash.indexOf('#/edit/') === 0) {
        var eid = decodeURIComponent(hash.slice('#/edit/'.length));
        view.innerHTML = viewEdit(eid); navName = 'home'; bindEdit(eid);
    } else if (hash.indexOf('#/sticker-sample') === 0) {
        view.innerHTML = groupHtml('الستيكر', '<div class="rp-sticker-wrap">' + stickerHtml(SAMPLE) + '</div>', true); navName = 'home';
    } else {
        view.innerHTML = viewHome(); navName = 'home';
    }
    var nav = document.getElementById('nav');
    var items = [['#/', 'home', 'الرئيسية'], ['#/new', 'new', 'جهاز جديد'], ['#/scan', 'scan', 'مسح'], ['#/report', 'report', 'التقرير']];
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
render();
})();

/* =====================================================================
   LFL // LOST FROM LIGHT — Komuta Merkezi (ana sayfa) v5 davranışları
   index.html içindeki #lfl-home bölümünü canlandırır. Başka sayfaya dokunmaz.
   ===================================================================== */
(function () {
    'use strict';

    var home = document.getElementById('lfl-home');
    if (!home) return;

    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    home.classList.add('lh-js');

    /* ---------------- izometrik yardımcılar (2:1) ---------------- */
    function pts(a) { return a.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '); }
    function dia(cx, cy, w) { return [[cx, cy - w / 2], [cx + w, cy], [cx, cy + w / 2], [cx - w, cy]]; }
    function P(cx, cy, w, u, v) { return [cx + (u - v) * w / 2, cy + (u + v) * w / 4]; }
    function box(cx, cy, w, d, cls) {
        var h = w / 2; cls = cls || '';
        return '<polygon fill="#040a1a" points="' + pts([[cx - w, cy], [cx, cy - h], [cx + w, cy], [cx + w, cy + d], [cx, cy + h + d], [cx - w, cy + d]]) + '"/>' +
            '<polygon class="is-l ' + cls + '" points="' + pts([[cx - w, cy], [cx, cy + h], [cx, cy + h + d], [cx - w, cy + d]]) + '"/>' +
            '<polygon class="is-r ' + cls + '" points="' + pts([[cx, cy + h], [cx + w, cy], [cx + w, cy + d], [cx, cy + h + d]]) + '"/>' +
            '<polygon class="is-t ' + cls + '" points="' + pts(dia(cx, cy, w)) + '"/>';
    }
    function ln(a, b, cls) { return '<line class="' + cls + '" x1="' + a[0].toFixed(1) + '" y1="' + a[1].toFixed(1) + '" x2="' + b[0].toFixed(1) + '" y2="' + b[1].toFixed(1) + '"/>'; }
    function path(arr, cls) { return '<path class="' + cls + '" d="' + arr.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ') + '"/>'; }
    function node(x, y, r, delay) { return '<circle class="is-node" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (r || 3.5) + '" style="animation-delay:' + (delay || 0) + 's"/>'; }
    function rng(seed) {
        return function () {
            seed = seed + 0x6D2B79F5 | 0;
            var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    /* hero: "Işık Çekirdeği" — çok katmanlı platform, ışın ve yörüngedeki görev düğümleri */
    function heroSvg() {
        var cx = 300, cy = 200, w = 220, d = 40, m = .84;
        function p(u, v) { return P(cx, cy, w, u, v); }
        var s = '<svg viewBox="0 0 600 470" aria-hidden="true"><defs>' +
            '<radialGradient id="lhTop" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#00e5ff" stop-opacity=".55"/><stop offset="1" stop-color="#2563eb" stop-opacity="0"/></radialGradient>' +
            '<linearGradient id="lhBeam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#00e5ff" stop-opacity=".8"/><stop offset="1" stop-color="#00e5ff" stop-opacity="0"/></linearGradient>' +
            '<filter id="lhGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>' +
            '</defs>';

        // alt halkalar ve zemin katmanı
        s += '<polygon class="is-in" points="' + pts(dia(cx, cy + 62, w * 1.38)) + '"/>';
        s += '<polygon class="is-in" points="' + pts(dia(cx, cy + 62, w * 1.72)) + '" opacity=".45"/>';
        s += box(cx, cy + 46, w * .92, 12);
        s += box(cx, cy, w, d);
        s += '<polygon fill="url(#lhTop)" points="' + pts(dia(cx, cy, w)) + '"/>';
        s += '<polygon class="is-in" points="' + pts([p(-m, -m), p(m, -m), p(m, m), p(-m, m)]) + '"/>';
        [-.56, -.28, 0, .28, .56].forEach(function (t) { s += ln(p(t, -m), p(t, m), 'is-grid') + ln(p(-m, t), p(m, t), 'is-grid'); });

        // devre izleri — çekirdekten 4 yöne
        s += path([p(0, 0), p(.56, 0), p(.56, m)], 'is-trace');
        s += path([p(0, 0), p(-.56, 0), p(-.56, -m)], 'is-trace');
        s += path([p(0, 0), p(0, .56), p(-m, .56)], 'is-trace');
        s += path([p(0, 0), p(0, -.56), p(m, -.56)], 'is-trace');

        // küçük oda blokları (18 odanın bir kısmı)
        [[-.56, -.56], [.56, .56], [-.56, .28], [.28, -.56], [.56, -.28]].forEach(function (q, k) {
            var c = p(q[0], q[1]);
            s += box(c[0], c[1] - 3, 13, 6, k === 1 ? 'hot' : '');
        });

        // tarama çizgisi
        var a = p(-m, 0), b = p(m, 0), dx = m * w / 2, dy = m * w / 4;
        s += '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="#00e5ff" stroke-width="2" filter="url(#lhGlow)">' +
            (reduce ? '' : '<animateTransform attributeName="transform" type="translate" values="' + dx + ' ' + (-dy) + ';' + (-dx) + ' ' + dy + '" dur="3.8s" repeatCount="indefinite"/>') + '</line>';

        // ışın ve çekirdek
        s += '<polygon fill="url(#lhBeam)" points="' + pts([[cx - 26, cy - 14], [cx + 26, cy - 14], [cx + 8, cy - 220], [cx - 8, cy - 220]]) + '"/>';
        s += box(cx, cy - 14, 54, 24, 'hot');
        s += '<polygon points="' + pts(dia(cx, cy - 14, 26)) + '" fill="none" stroke="#fff" stroke-opacity=".75"/>';
        s += '<text x="' + cx + '" y="' + (cy - 11) + '" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="8" font-weight="700" fill="#021118" letter-spacing=".5">LFL</text>';

        // köşe antenleri
        [[-m, -m], [m, -m], [m, m], [-m, m]].forEach(function (c, k) {
            var q = p(c[0], c[1]);
            s += ln(q, [q[0], q[1] - 40], 'is-wire') + node(q[0], q[1] - 42, 4, k * .5);
        });

        // yörünge: 3 uzmanlık dalı (kırmızı / mavi / mor)
        s += '<ellipse cx="' + cx + '" cy="' + (cy - 14) + '" rx="270" ry="96" fill="none" stroke="rgba(148,197,255,.16)" stroke-dasharray="2 6"/>';
        var cols = ['#f87171', '#38bdf8', '#a78bfa'];
        cols.forEach(function (c, k) {
            s += '<circle r="5" fill="' + c + '" style="filter:drop-shadow(0 0 6px ' + c + ')">' +
                (reduce ? '' : '<animateMotion dur="14s" begin="-' + (k * 14 / 3).toFixed(2) + 's" repeatCount="indefinite" path="M' + (cx - 270) + ',' + (cy - 14) + ' a270,96 0 1,0 540,0 a270,96 0 1,0 -540,0"/>') +
                '</circle>';
        });
        return s + '</svg>';
    }

    /* dal illüstrasyonları */
    var SV = '<svg viewBox="0 0 240 170" aria-hidden="true">';
    function artRed() {          // saldırı zinciri: katmanları delen iz
        var s = SV, ys = [128, 98, 68, 38], i;
        for (i = 0; i < 3; i++) s += ln([52, ys[i + 1] + 9], [52, ys[i]], 'is-wire') + ln([188, ys[i + 1] + 9], [188, ys[i]], 'is-wire');
        for (i = 0; i < 4; i++) s += box(120, ys[i], 68, 9, i === 0 ? 'hot' : '');
        s += path([[150, 20], [120, 38], [120, 128]], 'is-trace');
        s += node(150, 18, 4);
        return s + '</svg>';
    }
    function artBlue() {         // gürültü süzgeci: çok paket → tek olay
        var s = SV, i, j;
        for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) s += box(120 + (i - j) * 17, 22 + (i + j) * 8.5, 9, 4, (i === 2 && j === 1) ? 'hot' : '');
        s += ln([120, 92], [120, 112], 'is-trace');
        s += box(120, 130, 38, 12, 'hot');
        s += '<polygon class="is-in" points="' + pts(dia(120, 130, 58)) + '"/>';
        return s + '</svg>';
    }
    function artPurple() {       // tatbikat: saldırı ve savunma birbirine bağlı
        var s = SV;
        s += '<ellipse class="is-in" cx="120" cy="92" rx="100" ry="44"/>';
        s += path([[42, 92], [120, 64], [198, 92]], 'is-trace');
        s += box(42, 90, 20, 8) + box(198, 90, 20, 8) + box(120, 80, 36, 14, 'hot');
        s += node(72, 58, 3.5) + node(170, 124, 3.5, .9);
        return s + '</svg>';
    }

    function fill(sel, html) {
        Array.prototype.forEach.call(home.querySelectorAll(sel), function (el) { el.innerHTML = html; });
    }
    fill('[data-lh-iso="hero"]', heroSvg());
    fill('[data-lh-iso="red"]', artRed());
    fill('[data-lh-iso="blue"]', artBlue());
    fill('[data-lh-iso="purple"]', artPurple());

    /* ---------------- ısı haritası ve puan çubuğu ---------------- */
    (function () {
        var el = home.querySelector('[data-lh-heat]');
        if (el) {
            var r = rng(18), out = '', i, col, row, a;
            for (i = 0; i < 26 * 5; i++) {
                col = i % 26; row = (i / 26) | 0;
                a = .1 + .55 * Math.pow(r(), 1.7) + .22 * Math.sin(col / 3.3) + .14 * Math.cos(row * 1.4 + col / 5);
                out += '<i style="--a:' + Math.max(.07, Math.min(1, a)).toFixed(2) + '"></i>';
            }
            el.innerHTML = out;
        }
        var t = home.querySelector('[data-lh-ticks]');
        if (t) {
            var on = +t.getAttribute('data-lh-ticks'), s = '';
            for (var k = 0; k < 50; k++) s += '<i' + (k < on ? ' class="on"' : '') + '></i>';
            t.innerHTML = s;
        }
    })();

    /* ---------------- daktilo vurgulu başlık ---------------- */
    (function () {
        var txt = home.querySelector('[data-lh-words]');
        if (!txt) return;
        var words = txt.getAttribute('data-lh-words').split('|');
        if (reduce || words.length < 2) return;
        var wi = 0, ci = words[0].length, del = false;
        function tick() {
            var w = words[wi];
            if (!del) {
                if (ci < w.length) { ci++; txt.textContent = w.slice(0, ci); return setTimeout(tick, 85); }
                del = true; return setTimeout(tick, 2200);
            }
            if (ci > 0) { ci--; txt.textContent = w.slice(0, ci); return setTimeout(tick, 45); }
            del = false; wi = (wi + 1) % words.length; setTimeout(tick, 260);
        }
        setTimeout(tick, 3200);
    })();

    /* ---------------- yazılan terminal ---------------- */
    var TERM = [
        ['u', 'lfl@kali'], ['', ':'], ['h', '~/starter'], ['', '$ '], ['t', 'nmap -sV -T4 10.10.14.7\n'],
        ['d', 'Starting Nmap 7.94 ( 18 oda / oda 09 )\n'],
        ['', 'PORT     STATE  SERVICE  VERSION\n'],
        ['', '22/tcp   open   ssh      OpenSSH 8.9p1\n'],
        ['r', '80/tcp   open   http     Apache 2.4.49   ← CVE-2021-41773\n'],
        ['', '3306/tcp closed mysql\n'],
        ['d', 'Nmap done: 1 IP address (1 host up) scanned in 4.21s\n'],
        ['u', 'lfl@kali'], ['', ':'], ['h', '~/starter'], ['', '$ '], ['t', 'submit flag{l1ght_f0und}\n'],
        ['g', '✓ Flag doğrulandı  +120 XP  ·  Oda 10 açıldı\n']
    ];
    function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    function renderTerm(el, upto) {          // upto: yazılan karakter sayısı (Infinity = tamamı)
        var out = '', left = upto;
        for (var i = 0; i < TERM.length && left > 0; i++) {
            var cls = TERM[i][0], s = TERM[i][1], part = s.slice(0, left);
            left -= s.length;
            out += cls && cls !== 't' ? '<span class="' + cls + '">' + esc(part) + '</span>' : esc(part);
        }
        el.innerHTML = out + '<span class="cur"></span>';
    }
    function runTerm(el) {
        if (el.dataset.lhRun) return;
        el.dataset.lhRun = '1';
        if (reduce) { renderTerm(el, Infinity); return; }
        var total = TERM.reduce(function (n, x) { return n + x[1].length; }, 0);
        var n = 0, st = home.querySelector('[data-lh-term-status]');
        (function step() {
            // komutlar harf harf, çıktılar satır satır
            var idx = 0, acc = 0;
            for (; idx < TERM.length; idx++) { if (acc + TERM[idx][1].length > n) break; acc += TERM[idx][1].length; }
            var seg = TERM[idx] || ['', ''];
            if (seg[0] === 't') n += 1; else n = acc + seg[1].length;
            renderTerm(el, n);
            if (st) st.textContent = n < total * .55 ? 'Oda 09 taranıyor' : (n < total ? 'Flag gönderiliyor' : 'Oda 10 hazır');
            if (n < total) setTimeout(step, seg[0] === 't' ? 38 : 260);
            else setTimeout(function () { n = 0; step(); }, 6000);
        })();
    }
    var termEl = home.querySelector('[data-lh-term]');
    if (termEl) renderTerm(termEl, 0);

    /* ---------------- sayaçlar ---------------- */
    function countUp(el) {
        var to = +el.getAttribute('data-lh-count');
        if (reduce || !to) { el.textContent = to.toLocaleString('tr-TR'); return; }
        var t0 = null;
        (function f(t) {
            if (t0 === null) t0 = t;
            var k = Math.min(1, (t - t0) / 1300); k = 1 - Math.pow(1 - k, 3);
            el.textContent = Math.round(to * k).toLocaleString('tr-TR');
            if (k < 1) requestAnimationFrame(f);
        })(performance.now());
    }

    /* ---------------- kaydırınca belirme ---------------- */
    var rv = home.querySelectorAll('.lh-rv');
    function reveal(el) {
        el.classList.add('lh-in');
        Array.prototype.forEach.call(el.querySelectorAll('[data-lh-count]'), countUp);
        if (termEl && (el === termEl || el.contains(termEl))) runTerm(termEl);
    }
    if ('IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (es) {
            es.forEach(function (e) { if (e.isIntersecting) { reveal(e.target); io.unobserve(e.target); } });
        }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
        Array.prototype.forEach.call(rv, function (el) { io.observe(el); });
    } else {
        Array.prototype.forEach.call(rv, reveal);
    }

    /* hero açılışı: Kali açılış ekranı kapanınca */
    var hero = home.querySelector('.lh-hero');
    (function () {
        var started = false;
        function go() { if (!started) { started = true; hero.classList.add('lh-go'); } }
        var sp = document.getElementById('kali-intro-splash');
        function gone() { return !sp || sp.classList.contains('fade-out') || sp.dataset.dismissed === '1' || getComputedStyle(sp).display === 'none'; }
        if (reduce || gone()) return go();
        var mo = new MutationObserver(function () { if (gone()) { mo.disconnect(); setTimeout(go, 150); } });
        mo.observe(sp, { attributes: true });
        setTimeout(function () { mo.disconnect(); go(); }, 4600);
    })();

    /* ---------------- düğme davranışları ---------------- */
    function scrollToEl(el, block) { if (el) el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: block || 'center' }); }
    function flash(el) {
        if (!el) return;
        el.classList.remove('lh-flash'); void el.offsetWidth; el.classList.add('lh-flash');
        setTimeout(function () { el.classList.remove('lh-flash'); }, 2300);
    }
    function goPage(id) {
        if (typeof window.navigateToPage === 'function') window.navigateToPage(id);
        else { var b = document.querySelector('[data-page="' + id + '"]'); if (b) b.click(); }
        var main = document.querySelector('.app-main');
        if (main && main.scrollTo) main.scrollTo({ top: 0, behavior: 'smooth' });
    }
    function on(id, fn) {
        var el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('click', fn);
        if (el.getAttribute('role') === 'button') {
            el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } });
        }
    }
    on('btn-hero-scroll-starter', function () { scrollToEl(document.getElementById('starter-track-section'), 'start'); });
    on('btn-hero-explore-terminal', function () { goPage('page-terminal'); });
    on('card-level-01', function () { var s = document.getElementById('step-starter-01'); scrollToEl(s); flash(s); });
    on('card-level-02', function () { var s = document.getElementById('step-starter-09'); scrollToEl(s); flash(s); });
    on('card-level-03', function () { scrollToEl(document.getElementById('specialization-branches-section'), 'start'); });
    Array.prototype.forEach.call(home.querySelectorAll('[data-lh-page]'), function (b) {
        b.addEventListener('click', function (e) { e.preventDefault(); goPage(b.getAttribute('data-lh-page')); });
    });

    /* SSS: aynı anda tek cevap açık */
    var dets = home.querySelectorAll('.lh-faq-list details');
    Array.prototype.forEach.call(dets, function (d) {
        d.addEventListener('toggle', function () {
            if (!d.open) return;
            Array.prototype.forEach.call(dets, function (o) { if (o !== d) o.open = false; });
        });
    });

    /* ---------------- üstteki kaydırma ilerleme çizgisi ---------------- */
    (function () {
        var bar = document.getElementById('cyber-scroll-stream-bar');
        var main = document.querySelector('.app-main');
        if (!bar) return;
        var ticking = false;
        function upd() {
            ticking = false;
            var page = document.getElementById('page-dashboard');
            if (!page || !page.classList.contains('page-active')) { bar.style.opacity = '0'; return; }
            var sc = main && main.scrollHeight > main.clientHeight ? main : document.scrollingElement;
            var max = sc.scrollHeight - sc.clientHeight;
            var p = max > 0 ? Math.min(1, Math.max(0, sc.scrollTop / max)) : 0;
            bar.style.opacity = '1';
            bar.style.width = (p * 100).toFixed(1) + '%';
            bar.style.background = 'linear-gradient(90deg, #10b981, #00e5ff ' + Math.round(40 + p * 30) + '%, #a78bfa)';
            bar.style.boxShadow = '0 0 12px rgba(0, 229, 255, .7)';
        }
        function req() { if (!ticking) { ticking = true; requestAnimationFrame(upd); } }
        window.addEventListener('scroll', req, { passive: true });
        if (main) main.addEventListener('scroll', req, { passive: true });
        upd();
    })();
})();

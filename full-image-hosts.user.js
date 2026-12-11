// ==UserScript==
// @name         Full image instead of thumbnail
// @namespace    kaser.full-image-hosts
// @version      2.16.0
// @description  Hover a saved shop or picture site to enlarge the picture. Amazon, AliExpress, and Fastpic thumbnails open at full size. Click the enlarged picture to close it.
// @updateURL    https://raw.githubusercontent.com/kaser4/full-image-hosts/main/full-image-hosts.user.js
// @downloadURL  https://raw.githubusercontent.com/kaser4/full-image-hosts/main/full-image-hosts.user.js
// @match        *://*/*
// @include      file://*full-image-hosts.html*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      *
// ==/UserScript==

(function () {
  'use strict';

  const DEFAULTS = [
    {
      name: 'pixhost',
      domain: 'pixhost.to, pixhost.cc, pixhost.org, pixhost.icu, pixho.st',
      useLink: true,
      swaps: [
        { from: '/thumbs/', to: '/images/' },
        { from: '://t', to: '://img' },
      ],
    },
    {
      name: 'imagetwist',
      domain: 'imagetwist.com',
      useLink: true,
      swaps: [{ from: '/th/', to: '/i/' }],
    },
    {
      name: 'fastpic',
      domain: 'fastpic.org, fastpic.ru',
      useLink: true,
      swaps: [
        { from: '/thumb/', to: '/big/' },
        { from: '.jpeg', to: '.jpg' },
      ],
    },
    {
      name: 'imgtraffic',
      domain: 'imgtraffic.com',
      useLink: true,
      swaps: [],
    },
    {
      name: 'imgnova',
      domain: 'imgnova.cc',
      useLink: true,
      swaps: [],
    },
    {
      name: 'turboimagehost',
      domain: 'turboimagehost.com, turboimg.net',
      useLink: true,
      swaps: [],
    },
    {
      name: 'Amazon',
      domain: 'amazon.com, amazon.co.uk, amazon.sa, amazon.ae, amazon.eg, amazon.de, amazon.fr, amazon.it, amazon.es, amazon.nl, amazon.se, amazon.pl, amazon.com.be, amazon.com.tr, amazon.ca, amazon.com.mx, amazon.com.br, amazon.com.au, amazon.co.jp, amazon.in, amazon.sg, amazon.cn, media-amazon.com, ssl-images-amazon.com, images-amazon.com',
      useLink: true,
      grow: true,
      swaps: [],
    },
    {
      name: 'AliExpress',
      domain: 'aliexpress.com, aliexpress.ru, aliexpress.us, alicdn.com, aliexpress-media.com',
      useLink: true,
      grow: true,
      swaps: [],
    },
  ];

  function gmGet(key, fallback) {
    try {
      if (typeof GM_getValue === 'function') return GM_getValue(key, fallback);
    } catch (e) {}
    return fallback;
  }

  function gmSet(key, value) {
    try {
      if (typeof GM_setValue === 'function') GM_setValue(key, value);
    } catch (e) {}
  }

  function lockStyle(node, props) {
    node.style.setProperty('all', 'initial', 'important');
    Object.keys(props).forEach((key) => node.style.setProperty(key, props[key], 'important'));
  }

  function hoverDelay() {
    const value = Number(gmGet('hoverMs', 500));
    if (!Number.isFinite(value)) return 500;
    return Math.min(5000, Math.max(0, Math.round(value)));
  }

  function copyRule(rule) {
    return {
      name: rule.name,
      domain: rule.domain,
      useLink: rule.useLink !== false,
      grow: rule.grow === true,
      swaps: (rule.swaps || []).map((swap) => ({ from: swap.from, to: swap.to })),
    };
  }

  function loadRules() {
    const saved = gmGet('hosts', null);
    if (!Array.isArray(saved) || saved.length === 0) {
      const seeded = DEFAULTS.map(copyRule);
      gmSet('hosts', seeded);
      return seeded;
    }
    const loaded = saved.map(copyRule);
    let changed = false;
    DEFAULTS.forEach((def) => {
      const wanted = domainsOf(def);
      const existing = loaded.find((rule) => domainsOf(rule).some((item) => wanted.some((part) => item === part || item.endsWith('.' + part) || part.endsWith('.' + item))));
      if (!existing) {
        loaded.push(copyRule(def));
        changed = true;
        return;
      }
      const have = domainsOf(existing);
      const missing = wanted.filter((part) => !have.some((item) => item === part || item.endsWith('.' + part) || part.endsWith('.' + item)));
      if (missing.length) {
        existing.domain = have.concat(missing).join(', ');
        changed = true;
      }
      const classic = existing.swaps && existing.swaps[0] && existing.swaps[0].from;
      if (def.grow && existing.grow !== true && !classic) {
        existing.grow = true;
        changed = true;
      }
    });
    if (changed) gmSet('hosts', loaded);
    return loaded;
  }

  let rules = loadRules();

  function domainsOf(rule) {
    return String(rule.domain || '')
      .split(/[\s,]+/)
      .map((part) => part.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').replace(/^\*\./, '').toLowerCase())
      .filter(Boolean);
  }

  function hostMatches(hostname, rule) {
    const host = String(hostname || '').toLowerCase();
    return domainsOf(rule).some((domain) => host === domain || host.endsWith('.' + domain));
  }

  function ruleFor(raw) {
    let url;
    try {
      url = new URL(raw, location.href);
    } catch (e) {
      return null;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    for (let i = 0; i < rules.length; i += 1) {
      if (hostMatches(url.hostname, rules[i])) return { url: url, rule: rules[i] };
    }
    return null;
  }

  function applySwaps(href, rule) {
    const marker = rule.swaps && rule.swaps[0];
    if (!marker || !marker.from || href.indexOf(marker.from) === -1) return null;
    let next = href;
    for (let i = 0; i < rule.swaps.length; i += 1) {
      const swap = rule.swaps[i];
      if (swap.from) next = next.split(swap.from).join(swap.to || '');
    }
    return next === href ? null : next;
  }

  function isDirectImage(raw) {
    return /\.(jpe?g|png|gif|webp|avif|bmp)(\?|#|$)/i.test(String(raw || ''));
  }

  function directFull(href) {
    let url;
    try { url = new URL(href, location.href); } catch (e) { return null; }
    const host = url.hostname.toLowerCase();
    const imgtraffic = host === 'imgtraffic.com' || host.endsWith('.imgtraffic.com');
    let path = url.pathname;
    const before = path;
    path = path.replace(/\.md\.(jpe?g|png|gif|webp|avif|bmp)$/i, '.$1');
    path = path.replace(/\.th\.(jpe?g|png|gif|webp|avif|bmp)$/i, '.$1');
    path = path.replace(/_t\.(jpe?g|png|gif|webp|avif|bmp)$/i, '.$1');
    if (imgtraffic) {
      path = path.replace(/\/[a-z]-(\d+)\//i, '/$1/');
      path = path.replace(/\.(jpe?g|png|gif|webp|avif|bmp)\.html$/i, '.$1');
    }
    if (path === before) return null;
    url.pathname = path;
    return isDirectImage(url.href) ? url.href : null;
  }

  function baseDomain(hostname) {
    const parts = String(hostname || '').toLowerCase().split('.').filter(Boolean);
    if (parts.length <= 2) return parts.join('.');
    const tail = parts.slice(-2).join('.');
    if (/^(co|com|net|org|gov|ac|edu|ne|or)\.[a-z]{2}$/.test(tail)) return parts.slice(-3).join('.');
    return tail;
  }

  function pictureUrl(img) {
    const candidates = [
      img.currentSrc,
      img.getAttribute('src'),
      img.getAttribute('data-src'),
      img.getAttribute('data-original'),
      img.getAttribute('data-lazy-src'),
    ];
    for (let i = 0; i < candidates.length; i += 1) {
      if (candidates[i] && ruleFor(candidates[i])) return candidates[i];
    }
    return candidates[1] || candidates[0] || '';
  }

  function onImdb() {
    const host = location.hostname.toLowerCase();
    return host === 'imdb.com' || host.endsWith('.imdb.com');
  }

  function imdbFull(raw) {
    if (!onImdb() || !raw || String(raw).indexOf('data:') === 0) return null;
    let url;
    try { url = new URL(raw, location.href); } catch (e) { return null; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase();
    const amazon = host === 'media-amazon.com' || host.endsWith('.media-amazon.com') || host.endsWith('.ssl-images-amazon.com') || host.endsWith('.media-imdb.com');
    if (!amazon || !/\/images\/[MI]\//i.test(url.pathname)) return null;
    if (/nopicture|no-poster|placeholder|sprite|favicon|logo|icon|pixel|blank|spinner/i.test(url.pathname)) return null;
    let path = url.pathname;
    if (/@\._/i.test(path)) path = path.replace(/@\._.*?(\.[a-z0-9]+)$/i, '@._V1_.jpg');
    else if (/\._V1/i.test(path)) path = path.replace(/\._V1.*?(\.[a-z0-9]+)$/i, '._V1_.jpg');
    else if (/\._(?:SX|SY|UX|UY|CR|QL|AC|SR|FM|ML)/i.test(path)) path = path.replace(/\._[^/]*?(\.[a-z0-9]+)$/i, '._V1_.jpg');
    url.pathname = path;
    url.search = '';
    url.hash = '';
    return url.href;
  }

  function onX() {
    const host = location.hostname.toLowerCase();
    return host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com');
  }

  function xFull(raw) {
    if (!onX() || !raw || String(raw).indexOf('data:') === 0) return null;
    let url;
    try { url = new URL(raw, location.href); } catch (e) { return null; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase();
    if (host !== 'pbs.twimg.com') return null;
    if (/\.svg($|\?)/i.test(url.pathname) || /emoji|twemoji|hashflag/i.test(url.pathname)) return null;
    if (/\/profile_images\//i.test(url.pathname)) {
      url.pathname = url.pathname.replace(/_(?:normal|bigger|mini|200x200|400x400)(\.[a-z0-9]+)$/i, '_400x400$1');
      url.search = '';
      url.hash = '';
      return url.href;
    }
    if (/\/profile_banners\//i.test(url.pathname)) {
      url.pathname = url.pathname.replace(/\/\d+x\d+$/i, '/1500x500');
      url.search = '';
      url.hash = '';
      return url.href;
    }
    url.pathname = url.pathname.replace(/:(?:small|medium|large|thumb|orig|\d+x\d+)$/i, '');
    const format = (url.searchParams.get('format') || '').toLowerCase();
    const ext = (url.pathname.match(/\.([a-z0-9]+)$/i) || [])[1];
    const kept = format === 'png' || format === 'gif' || ext === 'png' || ext === 'gif' ? (format || ext) : 'jpg';
    url.search = '?format=' + kept + '&name=orig';
    url.hash = '';
    return url.href;
  }

  function fastpicHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    return host === 'fastpic.org' || host.endsWith('.fastpic.org') || host === 'fastpic.ru' || host.endsWith('.fastpic.ru');
  }

  function fastpicFileId(raw) {
    const match = String(raw || '').match(/\/([a-f0-9]{16,})\.(?:jpe?g|png|gif|webp)/i);
    return match ? match[1].toLowerCase() : '';
  }

  function fastpicUnsigned(raw) {
    let url;
    try { url = new URL(raw, location.href); } catch (e) { return false; }
    if (!fastpicHost(url.hostname) || url.searchParams.get('md5')) return false;
    return /\/(?:thumb|preview|big)\//i.test(url.pathname);
  }

  function fastpicView(raw) {
    let url;
    try { url = new URL(raw, location.href); } catch (e) { return null; }
    if (!fastpicHost(url.hostname) || url.searchParams.get('md5')) return null;
    const server = url.hostname.match(/^i(\d+)\./i);
    const file = url.pathname.match(/\/(?:thumb|preview|big)\/(\d{4})\/(\d{4})\/[a-z0-9]{2}\/([a-f0-9]{16,})\.(jpe?g|png|gif|webp)$/i);
    if (!server || !file) return null;
    let ext = file[4].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    return 'https://fastpic.org/fullview/' + server[1] + '/' + file[1] + '/' + file[2] + '/' + file[3] + '.' + ext + '.html';
  }

  function fastpicViewPages(raw) {
    const primary = fastpicView(raw);
    if (!primary) return [];
    if (/\.jpg\.html$/i.test(primary)) return [primary.replace(/\.jpg\.html$/i, '.png.html'), primary];
    if (/\.png\.html$/i.test(primary)) return [primary, primary.replace(/\.png\.html$/i, '.jpg.html')];
    return [primary];
  }

  function fastpicOpenable(raw) {
    let url;
    try { url = new URL(raw, location.href); } catch (e) { return null; }
    if (!fastpicHost(url.hostname)) return null;
    if (url.searchParams.get('md5') && /\/big\//i.test(url.pathname)) return url.href;
    if (!/\/(?:thumb|preview|big)\//i.test(url.pathname)) return null;
    url.pathname = url.pathname.replace(/\/thumb\//i, '/big/').replace(/\/preview\//i, '/big/');
    url.search = '';
    url.hash = '';
    return url.href;
  }

  function signedFastpic(html, wantId) {
    const text = String(html || '').replace(/&amp;/g, '&');
    const re = /https?:\/\/i\d+\.fastpic\.(?:org|ru)\/big\/[^?\s"'<>]+\?[^"'<>\s]*md5=[A-Za-z0-9_-]+[^"'<>\s]*/gi;
    let match = re.exec(text);
    let fallback = null;
    while (match) {
      try {
        const url = new URL(match[0]);
        url.searchParams.delete('dl');
        if (!url.searchParams.get('md5') || !/\/big\//i.test(url.pathname)) {
          match = re.exec(text);
          continue;
        }
        if (wantId && url.pathname.toLowerCase().indexOf('/' + wantId + '.') === -1) {
          match = re.exec(text);
          continue;
        }
        if (!fallback) fallback = url.href;
        if (!/&dl=1|\bdl=1\b/i.test(match[0])) return url.href;
      } catch (e) {}
      match = re.exec(text);
    }
    return fallback;
  }

  function fastpicSigned(img, raw) {
    const id = fastpicFileId(raw);
    if (!id || !img || typeof img.closest !== 'function') return null;
    const root = img.closest('.image-wrapper') || img.parentElement;
    if (!root || !root.querySelectorAll) return null;
    const templates = root.querySelectorAll('template');
    for (let i = 0; i < templates.length; i += 1) {
      const inner = templates[i].content && templates[i].content.querySelector('img');
      const abs = inner && absoluteUrl(inner.getAttribute('src'), location.href);
      if (!abs || abs.toLowerCase().indexOf('/' + id + '.') === -1 || !/\/big\//i.test(abs)) continue;
      try {
        if (new URL(abs).searchParams.get('md5')) return abs;
      } catch (e) {}
    }
    return null;
  }

  function fastpicSource(el) {
    if (!el) return '';
    if (el.tagName === 'IMG') {
      const link = typeof el.closest === 'function' ? el.closest('a') : null;
      const href = link ? absoluteUrl(link.getAttribute('href'), location.href) : '';
      if (href && fastpicUnsigned(href)) return href;
      return pictureUrl(el) || el.currentSrc || '';
    }
    return controlAddress(el);
  }

  function fastpicGate(doc, base) {
    const links = doc.querySelectorAll('a[href]');
    for (let i = 0; i < links.length; i += 1) {
      const abs = absoluteUrl(links[i].getAttribute('href'), base);
      if (/https?:\/\/(?:www\.)?fastpic\.(?:org|ru)\/view\//i.test(abs) && /[?&]p\d+=/i.test(abs)) return abs;
    }
    return '';
  }

  function discoverReady(doc, base) {
    const next = fastpicGate(doc, base);
    if (!next || next.split('#')[0] === String(base).split('#')[0]) return Promise.resolve({ doc: doc, base: base });
    return fetchPage(next).then((html) => ({
      doc: new DOMParser().parseFromString(html, 'text/html'),
      base: next,
    })).catch(() => ({ doc: doc, base: base }));
  }

  function pageSaved() {
    return rules.some((rule) => rule.grow && hostMatches(location.hostname, rule));
  }

  function shopAllowed(raw) {
    if (pageSaved()) return true;
    const found = ruleFor(raw);
    return !!(found && found.rule.grow);
  }

  function pictureCandidates(img) {
    const found = [];
    function push(raw, score) {
      const abs = absoluteUrl(raw, location.href);
      if (!abs) return;
      found.push({ url: abs, score: score });
    }
    ['data-old-hires', 'data-a-hires', 'data-zoom-image', 'data-large', 'data-full', 'data-hires', 'data-original'].forEach((name) => {
      push(img.getAttribute(name), 2000000);
    });
    const dynamic = img.getAttribute('data-a-dynamic-image');
    if (dynamic) {
      try {
        const data = JSON.parse(dynamic);
        Object.keys(data).forEach((key) => {
          const pair = data[key];
          const w = Array.isArray(pair) ? Number(pair[0]) || 0 : 0;
          const h = Array.isArray(pair) ? Number(pair[1]) || 0 : 0;
          push(key, w * h);
        });
      } catch (e) {}
    }
    const srcset = img.getAttribute('srcset') || img.getAttribute('data-srcset') || '';
    srcset.split(',').forEach((part) => {
      const bits = part.trim().split(/\s+/);
      if (!bits[0]) return;
      const desc = bits[1] || '';
      let score = 1;
      if (/^\d+w$/i.test(desc)) score = parseInt(desc, 10);
      else if (/^\d+(\.\d+)?x$/i.test(desc)) score = Math.round(parseFloat(desc) * 1000);
      push(bits[0], score);
    });
    push(img.currentSrc, (img.naturalWidth || 0) * (img.naturalHeight || 0) || 10);
    ['data-lazy-src', 'data-src', 'src'].forEach((name) => push(img.getAttribute(name), 5));
    return found;
  }

  function growUrl(raw) {
    let url;
    try { url = new URL(raw, location.href); } catch (e) { return null; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const before = url.href;
    let path = url.pathname;
    if (/\/images\/I\//i.test(path) && /\._(?:AC|SX|SY|SL|SS|SR|UL|UX|UY|CR|QL|FM)/i.test(path)) {
      path = path.replace(/\._(?:AC|SX|SY|SL|SS|SR|UL|UX|UY|CR|QL|FM)[^/]*(\.[a-z0-9]+)$/i, '$1');
    }
    path = path.replace(/\.(jpe?g|png|gif|webp|avif)_\d+x\d+.*$/i, '.$1');
    path = path.replace(/\.(jpe?g|png|gif|webp|avif)_[qQ]\d+.*$/i, '.$1');
    path = path.replace(/(\.(?:jpe?g|png|gif|webp|avif))!\d+x\d+.*$/i, '$1');
    path = path.replace(/(\.(?:jpe?g|png|gif|webp|avif))@.*$/i, '$1');
    path = path.replace(/_\d{2,4}x\d{0,4}(?=\.(?:jpe?g|png|gif|webp|avif|bmp)$)/i, '');
    url.pathname = path;
    ['width', 'height', 'w', 'h', 'sw', 'sh', 'imwidth', 'imheight'].forEach((key) => url.searchParams.delete(key));
    url.hash = '';
    if (url.href === before) return null;
    return url.href;
  }

  function shopFull(img) {
    if (!img) return null;
    const candidates = pictureCandidates(img);
    if (!candidates.length) return null;
    if (!pageSaved() && !candidates.some((item) => shopAllowed(item.url))) return null;
    let best = '';
    let bestScore = -1;
    let grew = false;
    candidates.forEach((item) => {
      if (!pageSaved() && !shopAllowed(item.url)) return;
      if (!item.url || /\.svg(\?|#|$)/i.test(item.url) || SKIP_PATH.test(item.url)) return;
      const grown = growUrl(item.url);
      const next = grown || item.url;
      let score = item.score;
      if (grown) score += 1000000;
      if (score > bestScore) {
        bestScore = score;
        best = next;
        grew = !!grown;
      }
    });
    if (!best) return null;
    if (!grew) {
      const box = img.getBoundingClientRect();
      const w = img.naturalWidth || box.width || Number(img.getAttribute('width')) || 0;
      const h = img.naturalHeight || box.height || Number(img.getAttribute('height')) || 0;
      if (w && h && w < 48 && h < 48) return null;
    }
    return best;
  }

  function chooseFull(img) {
    const width = Number(img.getAttribute('width') || 0);
    const height = Number(img.getAttribute('height') || 0);
    if (!(width && height && width < 48 && height < 48)) {
      const imdb = imdbFull(pictureUrl(img)) || imdbFull(img.currentSrc);
      if (imdb) return imdb;
      const x = xFull(pictureUrl(img)) || xFull(img.currentSrc);
      if (x) return x;
    }
    const src = pictureUrl(img);
    const linkHref = typeof img.closest === 'function' && img.closest('a') ? absoluteUrl(img.closest('a').getAttribute('href'), location.href) : '';
    const fastpic = fastpicSigned(img, src) || fastpicSigned(img, linkHref);
    if (fastpic) return fastpic;
    const fastpicFile = fastpicOpenable(linkHref) || fastpicOpenable(src) || fastpicOpenable(img.currentSrc);
    if (fastpicFile) return fastpicFile;
    const found = ruleFor(src);
    if (found) {
      if (fastpicHost(found.url.hostname)) return fastpicOpenable(found.url.href);
      const swapped = applySwaps(found.url.href, found.rule);
      if (swapped) return directFull(swapped) || swapped;
      const grown = directFull(found.url.href);
      if (grown) return grown;
      const link = typeof img.closest === 'function' ? img.closest('a') : null;
      if (link && found.rule.useLink !== false) {
        const fromLink = directFull(link.href);
        if (fromLink) return fromLink;
        if (isDirectImage(link.href) && link.href !== found.url.href) return link.href;
      }
      if (!found.rule.grow && !pageSaved()) return found.url.href;
    }
    const shop = shopFull(img);
    if (shop) return shop;
    return null;
  }

  let popupHost = null;
  let popupMove = null;
  let popupWheel = null;
  let popupBlob = null;

  function closePopup() {
    if (popupMove) document.removeEventListener('mousemove', popupMove, true);
    if (popupWheel) document.removeEventListener('wheel', popupWheel, true);
    popupMove = null;
    popupWheel = null;
    if (popupBlob) {
      try { URL.revokeObjectURL(popupBlob); } catch (e) {}
      popupBlob = null;
    }
    const popup = document.getElementById('kaser-full-popup');
    if (popup) popup.remove();
    popupHost = null;
  }

  const HOVER_DELAY = hoverDelay;
  const pagePictureCache = new Map();
  let hoverTimer = null;
  let hoverToken = 0;
  let hoverKey = null;

  function knownPicture(raw) {
    let url;
    try { url = new URL(raw, location.href); } catch (e) { return null; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    for (let i = 0; i < rules.length; i += 1) {
      if (!hostMatches(url.hostname, rules[i])) continue;
      const swapped = applySwaps(url.href, rules[i]);
      if (swapped) return directFull(swapped) || swapped;
      const grown = directFull(url.href);
      if (grown) return grown;
      if (isDirectImage(url.href)) return url.href;
    }
    return null;
  }

  function looksLikePicturePage(url) {
    return /\/(show|view|fullview|image|images|photo|photos|full|pic|pics|i)\//i.test(url)
      || /\.(jpe?g|png|gif|webp)\.html(\?|#|$)/i.test(url);
  }

  function buttonText(el) {
    return String((el && (el.innerText || el.textContent)) || '').replace(/\s+/g, ' ').trim();
  }

  function ownUi(node) {
    return !!(node && node.closest && (node.closest('#kaser-full-popup') || node.closest('#kaser-full-image-host') || node.closest('#kaser-full-image-saved')));
  }

  function pictureUnderPointer(event) {
    if (!event || typeof document.elementsFromPoint !== 'function') return null;
    const stack = document.elementsFromPoint(event.clientX, event.clientY);
    for (let i = 0; i < stack.length; i += 1) {
      const item = stack[i];
      if (!item || item.tagName !== 'IMG' || ownUi(item)) continue;
      if (chooseFull(item)) return item;
    }
    return null;
  }

  function pictureControl(node, event) {
    if (!node || !node.closest) return null;
    if (ownUi(node)) return null;
    const img = node.closest('img');
    if (img && chooseFull(img)) return img;
    const under = pictureUnderPointer(event);
    if (under) return under;
    return node.closest('a, button, [data-src], [data-url], [data-image], [data-full], [data-href], [onclick]');
  }

  function controlAddress(el) {
    if (!el || el.tagName === 'IMG') return '';
    const attr = el.getAttribute('href') || el.getAttribute('data-href') || el.getAttribute('data-src') || el.getAttribute('data-url') || el.getAttribute('data-image') || el.getAttribute('data-full') || '';
    if (attr && attr.indexOf('javascript:') !== 0) return absoluteUrl(attr, location.href);
    const onclick = el.getAttribute('onclick') || '';
    const found = onclick.match(/https?:\/\/[^'"\s)]+/);
    return found ? found[0] : '';
  }

  function turboViewer(raw) {
    const value = String(raw || '');
    if (/turboimagehost\.com\/p\/\d+\//i.test(value)) {
      try { return new URL(value, location.href).href; } catch (e) { return null; }
    }
    let url;
    try { url = new URL(value, location.href); } catch (e) { return null; }
    const host = url.hostname.toLowerCase();
    if (host !== 'turboimg.net' && !host.endsWith('.turboimg.net')) return null;
    const file = url.pathname.match(/\/t\d*\/(\d+)_(.+)\.(jpe?g|png|gif|webp)$/i);
    if (!file) return null;
    return 'https://www.turboimagehost.com/p/' + file[1] + '/' + file[2] + '.' + file[3] + '.html';
  }

  function pageFor(el) {
    if (!el) return null;
    const raw = fastpicSource(el);
    if (raw && fastpicUnsigned(raw) && !(el.tagName === 'IMG' && fastpicSigned(el, raw))) {
      const pages = fastpicViewPages(raw);
      if (pages.length) return pages[0];
    }
    if (el.tagName === 'IMG') {
      const src = pictureUrl(el) || el.currentSrc || '';
      const link = typeof el.closest === 'function' ? el.closest('a') : null;
      return turboViewer(src) || (link && turboViewer(link.getAttribute('href')));
    }
    return turboViewer(controlAddress(el));
  }

  function pictureFromHtml(html, base) {
    if (!html || /Just a moment/i.test(String(html).slice(0, 800))) return null;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const direct = doc.querySelector('#imageid');
    if (direct) {
      const full = absoluteUrl(direct.getAttribute('src'), base);
      if (full && isDirectImage(full) && !/\/t\d*\//i.test(full)) return full;
    }
    const og = doc.querySelector('meta[property="og:image"], meta[name="og:image"]');
    const ogUrl = og && absoluteUrl(og.getAttribute('content'), base);
    if (ogUrl && isDirectImage(ogUrl) && !/\/t\d*\//i.test(ogUrl)) return knownPicture(ogUrl) || ogUrl;
    const img = doc.querySelector('#image, img.image-img, img.image-center, img.pic, center a > img');
    if (!img) return null;
    const src = imageSource(img, base);
    if (!src || /\/t\d*\//i.test(src)) return null;
    return knownPicture(src) || src;
  }

  function loadFastpicSigned(raw) {
    const id = fastpicFileId(raw);
    const pages = fastpicViewPages(raw);
    if (!pages.length) return Promise.resolve(null);
    const key = 'fastpic-sign:' + (id || pages[0]);
    if (pagePictureCache.has(key)) return pagePictureCache.get(key);
    const job = pages.reduce((chain, page) => chain.then((found) => {
      if (found) return found;
      return fetchPage(page, { Referer: 'https://fastpic.org/', Accept: 'text/html' }).then((html) => {
        const signed = signedFastpic(html, id);
        if (signed) return signed;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const gate = fastpicGate(doc, page);
        if (!gate) return null;
        return fetchPage(gate, { Referer: 'https://fastpic.org/', Accept: 'text/html' }).then((next) => signedFastpic(next, id));
      }).catch(() => null);
    }), Promise.resolve(null));
    pagePictureCache.set(key, job);
    return job;
  }

  function fetchFastpicBlob(url) {
    return new Promise((resolve) => {
      if (!url || typeof GM_xmlhttpRequest !== 'function') {
        resolve(null);
        return;
      }
      GM_xmlhttpRequest({
        method: 'GET',
        url: url,
        headers: { Referer: 'https://fastpic.org/', Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8' },
        responseType: 'blob',
        anonymous: false,
        timeout: 30000,
        onload: (res) => {
          try {
            const blob = res.response;
            const type = blob && blob.type ? String(blob.type) : '';
            if (!(res.status >= 200 && res.status < 400) || !blob || blob.size < 1000) {
              resolve(null);
              return;
            }
            if (type && type.indexOf('image/') !== 0 && type.indexOf('octet-stream') === -1) {
              resolve(null);
              return;
            }
            resolve(URL.createObjectURL(blob));
          } catch (e) {
            resolve(null);
          }
        },
        onerror: () => resolve(null),
        ontimeout: () => resolve(null),
      });
    });
  }

  function openFastpic(raw) {
    const openable = fastpicOpenable(raw);
    return loadFastpicSigned(raw).then((signed) => {
      const target = signed || openable;
      if (!target) return null;
      return fetchFastpicBlob(target).then((blobUrl) => {
        if (blobUrl) return { url: blobUrl, blob: blobUrl, fallback: openable || '' };
        if (signed) return { url: signed, blob: null, fallback: openable || '' };
        return openable ? { url: openable, blob: null, fallback: '' } : null;
      });
    });
  }

  function loadPicturePage(url) {
    if (pagePictureCache.has(url)) return pagePictureCache.get(url);
    const headers = /turboimagehost\.com/i.test(url) ? { Referer: 'https://www.turboimagehost.com/', Accept: 'text/html' } : null;
    const job = fetchPage(url, headers).then((html) => pictureFromHtml(html, url)).catch(() => null);
    pagePictureCache.set(url, job);
    return job;
  }

  function resolveControl(el) {
    if (!el) return Promise.resolve(null);
    const fastpicRaw = fastpicSource(el);
    if (fastpicRaw && (fastpicUnsigned(fastpicRaw) || (el.tagName === 'IMG' && fastpicSigned(el, fastpicRaw)))) {
      const local = el.tagName === 'IMG' ? fastpicSigned(el, fastpicRaw) : null;
      if (local) {
        return fetchFastpicBlob(local).then((blobUrl) => ({
          url: blobUrl || local,
          blob: blobUrl,
          fallback: fastpicOpenable(fastpicRaw) || '',
        }));
      }
      return openFastpic(fastpicRaw);
    }
    const page = pageFor(el);
    if (page) {
      return loadPicturePage(page).then((full) => {
        const next = full || (el.tagName === 'IMG' ? chooseFull(el) : null);
        return next ? { url: next, blob: null, fallback: el.tagName === 'IMG' ? (pictureUrl(el) || el.currentSrc || '') : '' } : null;
      });
    }
    if (el.tagName === 'IMG') {
      const full = chooseFull(el);
      return Promise.resolve(full ? { url: full, blob: null, fallback: pictureUrl(el) || el.currentSrc || '' } : null);
    }
    const raw = controlAddress(el);
    if (!raw) return Promise.resolve(null);
    const known = knownPicture(raw);
    if (known && isDirectImage(known)) return Promise.resolve({ url: known, blob: null, fallback: '' });
    if (isDirectImage(raw) && /^pics?\s*\d+$/i.test(buttonText(el))) return Promise.resolve({ url: raw, blob: null, fallback: '' });
    const hostKnown = rules.some((rule) => {
      try { return hostMatches(new URL(raw).hostname, rule); } catch (e) { return false; }
    });
    if ((hostKnown && looksLikePicturePage(raw)) || /^pics?\s*\d+$/i.test(buttonText(el))) {
      return loadPicturePage(raw).then((full) => (full ? { url: full, blob: null, fallback: '' } : null));
    }
    return Promise.resolve(null);
  }

  function showPopup(url, pointer, fallback) {
    if (!url) return;
    const host = document.createElement('div');
    host.id = 'kaser-full-popup';
    host.setAttribute('popover', 'manual');
    lockStyle(host, {
      position: 'fixed',
      inset: '0',
      width: '100vw',
      height: '100vh',
      margin: '0',
      padding: '0',
      border: '0',
      background: 'transparent',
      'pointer-events': 'none',
      'z-index': '2147483646',
      transform: 'none',
      display: 'block',
      overflow: 'visible',
    });
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = 'img{position:fixed;margin:0;padding:0;border:0;background:transparent;box-shadow:none;max-width:none;max-height:none;pointer-events:auto;cursor:zoom-out;}';
    const view = document.createElement('img');
    view.alt = '';
    const fastpicImage = /fastpic\.(?:org|ru)\/(?:thumb|preview|big)\//i.test(String(url)) || String(url).indexOf('blob:') === 0;
    view.referrerPolicy = fastpicImage ? 'origin' : 'no-referrer';
    let scale = 1;
    let pointerX = pointer ? pointer.x : window.innerWidth / 2;
    let pointerY = pointer ? pointer.y : window.innerHeight / 2;

    function place() {
      const naturalWidth = view.naturalWidth;
      const naturalHeight = view.naturalHeight;
      if (!naturalWidth || !naturalHeight) return;
      const viewWidth = window.innerWidth;
      const viewHeight = window.innerHeight;
      const drawnWidth = naturalWidth * scale;
      const drawnHeight = naturalHeight * scale;
      const extraX = drawnWidth - viewWidth;
      const extraY = drawnHeight - viewHeight;
      const ratioX = viewWidth ? Math.min(1, Math.max(0, pointerX / viewWidth)) : 0.5;
      const ratioY = viewHeight ? Math.min(1, Math.max(0, pointerY / viewHeight)) : 0.5;
      const left = extraX > 0 ? -extraX * ratioX : (viewWidth - drawnWidth) / 2;
      const top = extraY > 0 ? -extraY * ratioY : (viewHeight - drawnHeight) / 2;
      view.style.setProperty('left', left + 'px', 'important');
      view.style.setProperty('top', top + 'px', 'important');
      view.style.setProperty('width', drawnWidth + 'px', 'important');
      view.style.setProperty('height', drawnHeight + 'px', 'important');
    }

    view.addEventListener('load', place);
    let triedFallback = false;
    let triedAmazon = false;
    view.addEventListener('error', () => {
      try {
        const current = new URL(view.src);
        if (current.searchParams.get('name') === 'orig') {
          current.searchParams.set('name', 'large');
          view.src = current.href;
          return;
        }
        if (!triedAmazon && /\/images\/I\//i.test(current.pathname) && !/\._/.test(current.pathname)) {
          triedAmazon = true;
          current.pathname = current.pathname.replace(/(\.[a-z0-9]+)$/i, '._AC_SL1500_$1');
          view.src = current.href;
          return;
        }
      } catch (e) {}
      if (!triedFallback && fallback && view.src !== fallback) {
        triedFallback = true;
        view.src = fallback;
        return;
      }
      closePopup();
    });
    popupMove = (event) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      place();
    };
    popupWheel = (event) => {
      if (!document.getElementById('kaser-full-popup')) return;
      event.preventDefault();
      pointerX = event.clientX;
      pointerY = event.clientY;
      const fit = view.naturalWidth ? Math.min(window.innerWidth / view.naturalWidth, window.innerHeight / view.naturalHeight, 1) : 1;
      scale = Math.min(4, Math.max(fit, scale + (event.deltaY < 0 ? 0.12 : -0.12)));
      place();
    };
    document.addEventListener('mousemove', popupMove, true);
    document.addEventListener('wheel', popupWheel, { capture: true, passive: false });
    shadow.appendChild(style);
    shadow.appendChild(view);
    view.src = url;
    document.documentElement.appendChild(host);
    try { host.showPopover(); } catch (e) {}
    if (view.complete) place();
  }

  function openPopup(img, pointer) {
    resolveControl(img).then((result) => {
      if (!result || !result.url) return;
      closePopup();
      popupHost = img;
      if (result.blob) popupBlob = result.blob;
      showPopup(result.url, pointer, result.fallback || '');
    });
  }

  function watch() {
    const root = document.documentElement;
    if (!root || root.dataset.kaserFullWatch) return;
    root.dataset.kaserFullWatch = '1';
    const cursorStyle = document.createElement('style');
    cursorStyle.textContent = [
      '.kaser-zoom{cursor:zoom-in !important;}',
    ].join('');
    document.documentElement.appendChild(cursorStyle);

    function cancelHover() {
      hoverToken += 1;
      if (hoverTimer) clearTimeout(hoverTimer);
      hoverTimer = null;
    }

    function interesting(el) {
      if (!el) return false;
      if (el.tagName === 'IMG') return !!(chooseFull(el) || pageFor(el) || fastpicUnsigned(fastpicSource(el)));
      const raw = controlAddress(el);
      if (!raw) return false;
      if (fastpicUnsigned(raw)) return true;
      if (knownPicture(raw)) return true;
      if (/^pics?\s*\d+$/i.test(buttonText(el))) return true;
      try {
        const host = new URL(raw).hostname;
        return rules.some((rule) => hostMatches(host, rule)) && (isDirectImage(raw) || looksLikePicturePage(raw));
      } catch (e) {
        return false;
      }
    }

    document.addEventListener('mouseover', (event) => {
      if (document.getElementById('kaser-full-popup')) return;
      const el = pictureControl(event.target, event);
      if (!interesting(el)) return;
      if (el.classList) el.classList.add('kaser-zoom');
      if (el === hoverKey) return;
      cancelHover();
      const token = hoverToken;
      hoverKey = el;
      const pointer = { x: event.clientX, y: event.clientY };
      hoverTimer = setTimeout(() => {
        resolveControl(el).then((result) => {
          if (token !== hoverToken || !result || !result.url || document.getElementById('kaser-full-popup')) {
            if (result && result.blob) {
              try { URL.revokeObjectURL(result.blob); } catch (e) {}
            }
            return;
          }
          closePopup();
          popupHost = el;
          if (result.blob) popupBlob = result.blob;
          showPopup(result.url, pointer, result.fallback || '');
        });
      }, hoverDelay());
    }, true);

    document.addEventListener('mouseout', (event) => {
      if (document.getElementById('kaser-full-popup')) return;
      if (!hoverKey) return;
      if (event.relatedTarget && hoverKey.contains && hoverKey.contains(event.relatedTarget)) return;
      if (hoverKey.tagName === 'IMG') {
        const box = hoverKey.getBoundingClientRect();
        if (event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom) return;
      }
      cancelHover();
      hoverKey = null;
    }, true);

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closePopup();
    }, true);

    document.addEventListener('click', (event) => {
      const popup = document.getElementById('kaser-full-popup');
      if (!popup) return;
      const path = event.composedPath ? event.composedPath() : [];
      if (path.some((node) => node && (node.id === 'kaser-full-image-host' || node.id === 'kaser-full-image-saved'))) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      closePopup();
    }, true);
  }

  function isSettingsPage() {
    return /full-image-hosts\.html/i.test(location.pathname);
  }

  const SKIP_HOST = /(^|\.)(gstatic|googleapis|googleusercontent|ggpht|fbcdn|twimg|gravatar|doubleclick|googlesyndication|jsdelivr|bootstrapcdn|jquery|wikimedia|ytimg|wp\.com)\./i;
  const SKIP_PATH = /sprite|emoji|icon|logo|avatar|badge|button|pixel|blank|spacer|1x1|favicon|smiley|spinner|loading/i;

  function absoluteUrl(raw, base) {
    if (!raw || raw.indexOf('data:') === 0 || raw.indexOf('blob:') === 0) return '';
    try {
      const url = new URL(raw, base);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
      return url.href;
    } catch (e) {
      return '';
    }
  }

  function usefulImage(url) {
    let parsed;
    try { parsed = new URL(url); } catch (e) { return false; }
    if (!isDirectImage(url)) return false;
    if (SKIP_HOST.test(parsed.hostname)) return false;
    if (SKIP_PATH.test(parsed.pathname)) return false;
    return true;
  }

  function imageSource(img, base) {
    const attrs = ['data-src', 'data-original', 'data-lazy-src', 'data-url', 'src'];
    for (let i = 0; i < attrs.length; i += 1) {
      const abs = absoluteUrl(img.getAttribute(attrs[i]), base);
      if (usefulImage(abs)) return abs;
    }
    const srcset = img.getAttribute('srcset') || img.getAttribute('data-srcset') || '';
    const first = srcset.split(',')[0].trim().split(/\s+/)[0];
    const abs = absoluteUrl(first, base);
    return usefulImage(abs) ? abs : '';
  }

  function inferSwap(src, full) {
    let leftUrl;
    let rightUrl;
    try {
      leftUrl = new URL(src);
      rightUrl = new URL(full);
    } catch (e) {
      return null;
    }
    if (baseDomain(leftUrl.hostname) !== baseDomain(rightUrl.hostname)) return null;
    const left = leftUrl.pathname;
    const right = rightUrl.pathname;
    let start = 0;
    while (start < left.length && start < right.length && left.charAt(start) === right.charAt(start)) start += 1;
    let end = 0;
    while (
      end < left.length - start &&
      end < right.length - start &&
      left.charAt(left.length - 1 - end) === right.charAt(right.length - 1 - end)
    ) end += 1;
    const from = left.slice(start, left.length - end);
    const to = right.slice(start, right.length - end);
    if (!from || from === to || from.length > 32 || to.length > 32) return null;
    if (/^[a-f0-9-]{6,}$/i.test(from) || /^\d+$/.test(from)) return null;
    return { from: from, to: to };
  }

  const AMAZON_DOMAINS = 'amazon.com, amazon.co.uk, amazon.sa, amazon.ae, amazon.eg, amazon.de, amazon.fr, amazon.it, amazon.es, amazon.nl, amazon.se, amazon.pl, amazon.com.be, amazon.com.tr, amazon.ca, amazon.com.mx, amazon.com.br, amazon.com.au, amazon.co.jp, amazon.in, amazon.sg, amazon.cn, media-amazon.com, ssl-images-amazon.com, images-amazon.com';
  const ALI_DOMAINS = 'aliexpress.com, aliexpress.ru, aliexpress.us, alicdn.com, aliexpress-media.com';

  function isAmazonDomain(domain) {
    const host = String(domain || '').toLowerCase();
    return host === 'amazon.com' || host.startsWith('amazon.') || host === 'media-amazon.com' || host.endsWith('.media-amazon.com') || host === 'ssl-images-amazon.com' || host.endsWith('.ssl-images-amazon.com') || host === 'images-amazon.com' || host.endsWith('.images-amazon.com');
  }

  function isAliDomain(domain) {
    const host = String(domain || '').toLowerCase();
    return host === 'aliexpress.com' || host.startsWith('aliexpress.') || host === 'alicdn.com' || host.endsWith('.alicdn.com') || host === 'aliexpress-media.com' || host.endsWith('.aliexpress-media.com');
  }

  function collapseFamilies(found) {
    let amazon = false;
    let ali = false;
    const rest = [];
    found.forEach((draft) => {
      const parts = domainsOf(draft);
      if (parts.some(isAmazonDomain)) amazon = true;
      else if (parts.some(isAliDomain)) ali = true;
      else rest.push(draft);
    });
    if (amazon) rest.unshift({ name: 'Amazon', domain: AMAZON_DOMAINS, useLink: true, swaps: [], grow: true });
    if (ali) rest.unshift({ name: 'AliExpress', domain: ALI_DOMAINS, useLink: true, swaps: [], grow: true });
    return rest;
  }

  function discoverFromDocument(doc, base) {
    const buckets = new Map();
    let pageHost = '';
    try { pageHost = baseDomain(new URL(base).hostname); } catch (e) {}
    const found = [];
    if (pageHost) found.push({ name: pageHost.split('.')[0], domain: pageHost, useLink: true, swaps: [], grow: true });
    doc.querySelectorAll('img').forEach((img) => {
      const width = Number(img.getAttribute('width') || 0);
      const height = Number(img.getAttribute('height') || 0);
      if (width && height && width < 48 && height < 48) return;
      const src = imageSource(img, base);
      if (!src) return;
      const link = typeof img.closest === 'function' ? img.closest('a') : null;
      const href = link ? absoluteUrl(link.getAttribute('href'), base) : '';
      const domain = baseDomain(new URL(src).hostname);
      if (!domain) return;
      if (!buckets.has(domain)) buckets.set(domain, { linked: 0, plain: 0, swap: null, page: domain === pageHost });
      const bucket = buckets.get(domain);
      if (href && usefulImage(href) && href !== src) {
        bucket.linked += 1;
        if (!bucket.swap) bucket.swap = inferSwap(src, href);
      } else {
        bucket.plain += 1;
      }
    });
    buckets.forEach((bucket, domain) => {
      if (!bucket.swap && domain !== pageHost) return;
      if (bucket.page && bucket.linked === 0 && bucket.plain < 3) return;
      found.push({
        name: domain.split('.')[0],
        domain: domain,
        useLink: true,
        grow: false,
        swaps: bucket.swap ? [bucket.swap] : [],
      });
    });
    return collapseFamilies(found);
  }

  function covered(domain) {
    return rules.some((rule) => domainsOf(rule).some((item) => item === domain || domain.endsWith('.' + item) || item.endsWith('.' + domain)));
  }

  function mergeDiscovered(found) {
    const added = [];
    found.forEach((draft) => {
      const parts = domainsOf(draft);
      if (!parts.length) return;
      const existing = rules.find((rule) => domainsOf(rule).some((item) => parts.some((part) => item === part)));
      if (!existing) {
        let name = draft.name;
        let n = 2;
        while (rules.some((rule) => String(rule.name).toLowerCase() === name.toLowerCase())) {
          name = draft.name + String(n);
          n += 1;
        }
        rules.push({ name: name, domain: parts.join(', '), useLink: draft.useLink !== false, grow: draft.grow === true, swaps: draft.swaps || [] });
        added.push(name);
        return;
      }
      const classic = existing.swaps && existing.swaps[0] && existing.swaps[0].from;
      const have = domainsOf(existing);
      const missing = parts.filter((part) => !have.some((item) => item === part));
      let changed = false;
      if (missing.length && !classic) {
        existing.domain = have.concat(missing).join(', ');
        changed = true;
      }
      if (draft.grow && existing.grow !== true && !classic) {
        existing.grow = true;
        changed = true;
      }
      if (changed) added.push(existing.name);
    });
    if (added.length) gmSet('hosts', rules);
    return added;
  }

  function fetchPage(url, headers) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('missing'));
        return;
      }
      GM_xmlhttpRequest({
        method: 'GET',
        url: url,
        headers: headers || {},
        anonymous: false,
        timeout: 20000,
        onload: (res) => {
          if (res.status >= 200 && res.status < 400) resolve(res.responseText || '');
          else reject(new Error('status'));
        },
        onerror: () => reject(new Error('network')),
        ontimeout: () => reject(new Error('timeout')),
      });
    });
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function panelCss() {
    return [
      ':host{all:initial;}',
      '.panel{box-sizing:border-box;width:100%;background:#14161b;color:#f4f6fa;border:1px solid #6d788c;border-radius:10px;box-shadow:0 16px 40px rgba(0,0,0,.6);font:13px/1.35 Segoe UI,Tahoma,sans-serif;padding:12px;}',
      '.panel *{box-sizing:border-box;}',
      '.panel h1{margin:0;font-size:16px;color:#fff;font-weight:700;}',
      '.panel h2{margin:0 0 4px;font-size:14px;color:#fff;font-weight:700;}',
      '.panel p{margin:4px 0;color:#d7dde8;}',
      '.panel .row{display:flex;justify-content:space-between;gap:8px;align-items:center;}',
      '.panel .box{background:#22262e;border:1px solid #4a5568;border-radius:8px;padding:10px;margin-top:8px;}',
      '.panel label{display:block;margin-top:8px;font-weight:700;color:#fff;}',
      '.panel input{width:100%;font:inherit;padding:7px 8px;border-radius:7px;border:1px solid #8b97ad;background:#2c3340;color:#fff;}',
      '.panel input::placeholder{color:#b7c0d0;}',
      '.panel button{border:1px solid #8eb6ff;border-radius:7px;padding:6px 10px;font:inherit;cursor:pointer;background:#3d84f5;color:#fff;}',
      '.panel button.alt{background:#3a4354;color:#fff;border:1px solid #a8b3c7;}',
      '.panel .actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;}',
      '.panel .sites{display:grid;grid-template-columns:1fr 1fr;gap:8px;max-height:280px;margin-top:10px;overflow-y:auto;padding-right:4px;}',
      '.panel .sites::-webkit-scrollbar{width:10px;}',
      '.panel .sites::-webkit-scrollbar-track{background:#22262e;border-radius:8px;}',
      '.panel .sites::-webkit-scrollbar-thumb{background:#8b97ad;border-radius:8px;}',
      '.panel .site{display:flex;justify-content:space-between;gap:8px;align-items:center;min-width:0;padding:8px;background:#22262e;border:1px solid #4a5568;border-radius:8px;color:#f4f6fa;}',
      '.panel .site b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.panel .site button{flex:none;}',
      '.panel .url{word-break:break-all;background:#2c3340;color:#f4f6fa;border:1px solid #6d788c;border-radius:7px;padding:6px;margin-top:4px;}',
      '.panel .ok{color:#9aebbb;font-weight:700;}',
      '.panel .bad{color:#ffc2b8;font-weight:700;}',
    ].join('');
  }

  function drawSavedWindow() {
    const old = document.getElementById('kaser-full-image-saved');
    if (old) old.remove();
    const host = document.createElement('div');
    host.id = 'kaser-full-image-saved';
    lockStyle(host, {
      position: 'fixed',
      top: '12px',
      left: '12px',
      right: 'auto',
      bottom: 'auto',
      width: '640px',
      'max-width': 'calc(100vw - 24px)',
      'max-height': '360px',
      margin: '0',
      padding: '0',
      border: '0',
      background: 'transparent',
      transform: 'none',
      display: 'block',
      overflow: 'hidden',
      'z-index': '2147483647',
    });
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = panelCss();
    shadow.appendChild(style);
    const root = document.createElement('div');
    root.className = 'panel';
    shadow.appendChild(root);
    const top = el('div', 'row');
    top.appendChild(el('h1', null, 'Saved sites'));
    const close = el('button', 'alt', 'Close');
    close.addEventListener('click', () => host.remove());
    top.appendChild(close);
    root.appendChild(top);
    const list = el('div', 'sites');
    root.appendChild(list);
    if (!rules.length) {
      list.appendChild(el('p', null, 'No saved sites.'));
    }
    rules.forEach((rule, index) => {
      const item = el('div', 'site');
      item.appendChild(el('b', null, rule.name + ' - ' + rule.domain));
      const remove = el('button', 'alt', 'Delete');
      remove.addEventListener('click', () => {
        rules.splice(index, 1);
        gmSet('hosts', rules);
        drawSavedWindow();
      });
      item.appendChild(remove);
      list.appendChild(item);
    });
    document.documentElement.appendChild(host);
  }

  function drawWindow() {
    const oldHost = document.getElementById('kaser-full-image-host');
    if (oldHost) oldHost.remove();
    const host = document.createElement('div');
    host.id = 'kaser-full-image-host';
    lockStyle(host, {
      position: 'fixed',
      top: '12px',
      right: '12px',
      left: 'auto',
      bottom: 'auto',
      width: '340px',
      'max-width': 'calc(100vw - 24px)',
      'max-height': 'calc(100vh - 24px)',
      margin: '0',
      padding: '0',
      border: '0',
      background: 'transparent',
      transform: 'none',
      display: 'block',
      overflow: 'auto',
      'z-index': '2147483647',
    });
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = panelCss();
    shadow.appendChild(style);
    const root = document.createElement('div');
    root.className = 'panel';
    shadow.appendChild(root);

    const top = el('div', 'row');
    top.appendChild(el('h1', null, 'Full pictures'));
    if (!isSettingsPage()) {
      const close = el('button', 'alt', 'Close');
      close.addEventListener('click', () => host.remove());
      top.appendChild(close);
    }
    root.appendChild(top);
    root.appendChild(el('p', null, 'Hover a picture to enlarge it. Click the enlarged picture to close it.'));
    const delayLabel = el('label', null, 'Hover delay (milliseconds)');
    const delayInput = document.createElement('input');
    delayInput.type = 'number';
    delayInput.min = '0';
    delayInput.max = '5000';
    delayInput.value = String(hoverDelay());
    delayLabel.appendChild(delayInput);
    root.appendChild(delayLabel);
    const savedActions = el('div', 'actions');
    const savedButton = el('button', 'alt', 'Saved sites');
    savedButton.addEventListener('click', () => drawSavedWindow());
    savedActions.appendChild(savedButton);
    root.appendChild(savedActions);
    delayInput.addEventListener('change', () => {
      const next = Math.min(5000, Math.max(0, Math.round(Number(delayInput.value) || 0)));
      gmSet('hoverMs', next);
      delayInput.value = String(next);
    });

    const findBox = el('div', 'box');
    findBox.appendChild(el('h2', null, 'Add sites from a link'));
    findBox.appendChild(el('p', null, 'Paste a shop or picture page. Thumbnails on that site open at full size.'));
    const pageInput = document.createElement('input');
    pageInput.placeholder = 'https://example.com/page';
    findBox.appendChild(pageInput);
    const findActions = el('div', 'actions');
    const findButton = el('button', null, 'Find sites');
    const thisPageButton = el('button', 'alt', 'This page');
    findActions.appendChild(findButton);
    findActions.appendChild(thisPageButton);
    findBox.appendChild(findActions);
    const findMessage = el('p', null, '');
    findBox.appendChild(findMessage);
    root.appendChild(findBox);

    function showFound(added, pageHost) {
      if (document.getElementById('kaser-full-image-saved')) drawSavedWindow();
      if (!added.length) {
        if (pageHost && covered(pageHost)) {
          findMessage.className = 'ok';
          findMessage.textContent = 'This site is already saved. Hover a picture.';
          return;
        }
        findMessage.className = 'bad';
        findMessage.textContent = 'No new picture sites found.';
        return;
      }
      findMessage.className = 'ok';
      findMessage.textContent = 'Added: ' + added.join(', ');
    }

    thisPageButton.addEventListener('click', () => {
      if (isSettingsPage()) {
        findMessage.className = 'bad';
        findMessage.textContent = 'Open the picture page first, then use This page.';
        return;
      }
      findMessage.className = '';
      findMessage.textContent = 'Looking...';
      discoverReady(document, location.href).then((opened) => {
        showFound(mergeDiscovered(discoverFromDocument(opened.doc, opened.base)), baseDomain(new URL(opened.base).hostname));
      });
    });

    findButton.addEventListener('click', () => {
      const raw = pageInput.value.trim();
      if (!raw) {
        findMessage.className = 'bad';
        findMessage.textContent = 'Paste a page link first.';
        return;
      }
      let pageUrl;
      try { pageUrl = new URL(raw).href; } catch (e) {
        findMessage.className = 'bad';
        findMessage.textContent = 'That is not a link.';
        return;
      }
      findMessage.className = '';
      findMessage.textContent = 'Looking...';
      const here = pageUrl.split('#')[0] === location.href.split('#')[0];
      const finish = (opened) => showFound(mergeDiscovered(discoverFromDocument(opened.doc, opened.base)), baseDomain(new URL(opened.base).hostname));
      const fail = () => {
        findMessage.className = 'bad';
        findMessage.textContent = 'Could not open that page.';
      };
      if (here && !isSettingsPage()) {
        discoverReady(document, location.href).then(finish);
        return;
      }
      fetchPage(pageUrl).then((html) => {
        discoverReady(new DOMParser().parseFromString(html, 'text/html'), pageUrl).then(finish);
      }).catch(fail);
    });

    document.documentElement.appendChild(host);
  }

  function openWindow() {
    const ready = () => {
      const old = document.getElementById('kaser-full-image-host');
      if (old) old.remove();
      drawWindow();
    };
    if (document.body) ready();
    else document.addEventListener('DOMContentLoaded', ready, { once: true });
  }

  try {
    if (typeof GM_registerMenuCommand === 'function') {
      GM_registerMenuCommand('Open image host settings', openWindow);
    }
  } catch (e) {}

  function boot() {
    if (isSettingsPage()) {
      const ready = () => {
        document.body.textContent = '';
        document.body.style.margin = '0';
        drawWindow();
      };
      if (document.body) ready();
      else document.addEventListener('DOMContentLoaded', ready, { once: true });
      return;
    }
    if (document.documentElement) watch();
    else document.addEventListener('DOMContentLoaded', watch, { once: true });
  }

  try { boot(); } catch (e) {}
})();

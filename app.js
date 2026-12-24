/* ==========================================================================
   Ahuja Atelier Art — storefront
   A single-page store rendered from site-data.js. Routes:
   #/  #/collections  #/collections/:handle  #/products/:handle
   #/pages/:slug (about, b2b, contact, faqs, gallery-wall, testimonials,
   curate-my-space)  #/policies/:slug  #/blogs/news[/:slug]
   #/cart  #/wishlist  #/account  #/search/:q  #/tools/track-order
   ========================================================================== */
(function () {
  'use strict';

  var S = window.SITE;
  var AA = window.AA;
  var app = document.getElementById('app');
  var $ = function (sel, el) { return (el || document).querySelector(sel); };
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };

  var LS_CART = 'aa_cart', LS_WISH = 'aa_wish', LS_RECENT = 'aa_recent';
  var cart = read(LS_CART, []);
  var wish = read(LS_WISH, []);
  var recent = read(LS_RECENT, []);
  var cleanups = [];
  var heroTimers = [];

  /* ---------------------------------------------------------------- utils */
  function read(key, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(key));
      return Array.isArray(v) ? v : fallback;
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function money(n) { return '\u20b9' + Number(n).toLocaleString('en-IN'); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function slug(s) { return String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function clean() {
    cleanups.forEach(function (fn) { try { fn(); } catch (e) {} });
    cleanups = [];
    heroTimers.forEach(function (t) { clearInterval(t); clearTimeout(t); });
    heroTimers = [];
  }
  function after(fn) { cleanups.push(fn); }
  function toast(msg) { AA.toast(msg); }
  function wa(text) { return 'https://wa.me/' + S.whatsappNumber + '?text=' + encodeURIComponent(text); }

  var P = {};
  S.products.forEach(function (p) { P[p.id] = p; P[p.handle] = p; });
  var C = {};
  S.collections.forEach(function (c) { C[c.handle] = c; });

  function productByHandle(h) { return S.products.filter(function (p) { return p.handle === h; })[0]; }
  function productById(id) { return S.products.filter(function (p) { return String(p.id) === String(id); })[0]; }
  function collectionByHandle(h) { return C[h]; }
  function frameById(id) { return AA.frameById(id); }

  function productsIn(handle) {
    if (handle === 'all') return S.products.filter(function (p) { return !p.isGallerySet; });
    return S.products.filter(function (p) { return p.tags.indexOf(handle) > -1; });
  }
  function countIn(handle) { return productsIn(handle).length; }
  function frameDiscount(f, si) {
    if (!f || !f.discount) return 0;
    return Array.isArray(f.discount) ? (f.discount[si] || 0) : f.discount;
  }
  function sizesFor(p, orient) { return AA.sizesFor(p, orient); }
  function orientName(o) { return o === 'landscape' ? 'Horizontal' : (o === 'square' ? 'Square' : 'Portrait'); }
  function orientChipsHTML(current) {
    return [['portrait', 'Portrait', 12, 16], ['landscape', 'Horizontal', 16, 12], ['square', 'Square', 14, 14]].map(function (o) {
      return '<button type="button" class="orient-chip' + (current === o[0] ? ' is-on' : '') + '" data-orient="' + o[0] + '">' +
        (AA.sizeShapeHTML ? AA.sizeShapeHTML(o[2], o[3]) : '') + '<span>' + o[1] + '</span></button>';
    }).join('');
  }
  var MATTE_PAPER_BOX_PRICE = {
    '12x18': 1990,
    '18x24': 2490,
    '24x36': 3490,
    '36x48': 5990,
    '16x16': 1990,
    '20x20': 2490,
    '24x24': 3590,
    '36x36': 5490
  };
  function mattePaperBoxPrice(size) {
    if (!size) return null;
    var lo = Math.min(size.w, size.h), hi = Math.max(size.w, size.h);
    var key = lo + 'x' + hi;
    return Object.prototype.hasOwnProperty.call(MATTE_PAPER_BOX_PRICE, key) ? MATTE_PAPER_BOX_PRICE[key] : null;
  }
  function price(si, frameId, prod, orient, mat) {
    var sizes = sizesFor(prod, orient);
    var size = sizes[Math.min(si, sizes.length - 1)], f = frameById(frameId);
    if (mat === 'matte-paper') {
      var mpBase = mattePaperBoxPrice(size);
      if (mpBase != null) {
        var tier = f.tier || 'box';
        var woodUpgrade = tier === 'wood' ? Math.max(0, (size.t.wood || 0) - (size.t.box || 0)) : 0;
        return Math.max(0, mpBase + woodUpgrade - frameDiscount(f, si));
      }
    }
    return Math.max(0, size.t[f.tier || 'wrap'] - frameDiscount(f, si));
  }
  function fromPrice(prod) {
    if (prod && prod.isGallerySet) {
      var spec = gallerySetSpec(prod);
      var minSet = Infinity;
      (AA.frameGroups || S.frames).forEach(function (f) {
        if (f.id === 'mount') return;
        minSet = Math.min(minSet, gallerySetTierPricing(spec, 0, f.id, false, 'canvas').total);
      });
      return isFinite(minSet) ? minSet : 3870;
    }
    var min = Infinity;
    (AA.frameGroups || S.frames).forEach(function (f) { min = Math.min(min, price(0, f.id, prod)); });
    return isFinite(min) ? min : sizesFor(prod)[0].p;
  }
  function frameDelta(fr, si, prod, orient, mat) {
    var baseFrame = mat === 'matte-paper' ? 'box-black' : 'wrap';
    var d = price(si, fr.id, prod, orient, mat) - price(si, baseFrame, prod, orient, mat);
    if (d < 0) return '−' + money(-d);
    return d > 0 ? '+' + money(d) : 'Included';
  }
  var HAND_FINISHED_EXTRA = {
    '12x18': 1050,
    '18x24': 1800,
    '24x36': 3600,
    '36x48': 7200,
    '36x60': 9000,
    '48x60': 12000,
    '16x16': 1100,
    '20x20': 1700,
    '24x24': 2400,
    '36x36': 5400,
    '48x48': 9600
  };
  function handFinishedExtraFor(sz) {
    if (!sz) return 0;
    var lo = Math.min(sz.w, sz.h), hi = Math.max(sz.w, sz.h);
    var key = lo + 'x' + hi;
    if (Object.prototype.hasOwnProperty.call(HAND_FINISHED_EXTRA, key)) {
      return HAND_FINISHED_EXTRA[key];
    }
    return Math.round(sz.w * sz.h * 4.1667);
  }
  function deliveryEstimateFor(pin, handFinished) {
    var clean = String(pin || '').replace(/\D/g, '').slice(0, 6);
    if (!/^[1-8]\d{5}$/.test(clean)) {
      return { ok: false, pin: clean, msg: 'Please enter a valid 6-digit Indian pincode.' };
    }
    var zone = 'India', tMin = 4, tMax = 6;
    if (/^(110|121|122|201)/.test(clean)) { zone = 'Delhi NCR'; tMin = 1; tMax = 2; }
    else if (/^(400|560|500|600|700|411|380|302|160|226)/.test(clean)) { zone = 'Metro'; tMin = 2; tMax = 4; }
    var pMin = handFinished ? 10 : 5;
    var pMax = handFinished ? 15 : 7;
    function fmtOffset(days) {
      var d = new Date();
      d.setDate(d.getDate() + days);
      if (d.getDay() === 0) d.setDate(d.getDate() + 1);
      return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    }
    var fromStr = fmtOffset(pMin + tMin);
    var toStr = fmtOffset(pMax + tMax);
    return {
      ok: true,
      pin: clean,
      zone: zone,
      range: fromStr + ' – ' + toStr,
      msg: 'Estimated delivery to ' + clean + ' (' + zone + '): ' + fromStr + ' – ' + toStr + ' · Free insured delivery'
    };
  }
  function deliveryCheckHTML(pin, handFinished, title) {
    var clean = String(pin || '').replace(/\D/g, '').slice(0, 6);
    var res = clean.length === 6 ? deliveryEstimateFor(clean, handFinished) : null;
    var waHelp = wa('Hi Ahuja Atelier Art, I have a delivery deadline for ' + (title || 'an artwork') + (clean ? ' (Pincode: ' + clean + ')' : '') + '. Can you check rush dispatch?');
    var guideBtn = '<a class="deliv-check__guide" href="#/blogs/news/material-quality-guide">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H11v16H4.5A2.5 2.5 0 0 0 2 21V5.5zM22 5.5A2.5 2.5 0 0 0 19.5 3H13v16h6.5a2.5 2.5 0 0 1 2.5 2V5.5z"/></svg>' +
      '<span>Buying Guide</span></a>';
    return '<div class="deliv-check">' +
      '<div class="deliv-check__head"><span class="deliv-check__label"><span class="deliv-check__dot" aria-hidden="true"></span><span>Check delivery date</span></span>' + guideBtn + '</div>' +
      '<form class="deliv-check__form" data-deliv-form>' +
        '<input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" class="deliv-check__input" data-deliv-input value="' + esc(clean) + '" placeholder="Enter your 6-digit pincode" aria-label="Enter your 6-digit pincode">' +
        '<button type="submit" class="deliv-check__btn">Check ›</button>' +
      '</form>' +
      (res ? '<p class="deliv-check__status ' + (res.ok ? 'is-ok' : 'is-err') + '" data-deliv-status>' + esc(res.msg) + '</p>' : '<p class="deliv-check__status" data-deliv-status hidden></p>') +
      '<p class="deliv-check__note">These are estimates — we always aim to deliver sooner. Have a hard deadline? <a href="' + waHelp + '" target="_blank" rel="noopener">Message us</a> and we\'ll check what\'s possible.</p>' +
    '</div>';
  }
  function bindDeliveryCheck(root, getHandFinished, onValidPin) {
    if (!root) return;
    var form = root.querySelector('[data-deliv-form]');
    var input = root.querySelector('[data-deliv-input]');
    var status = root.querySelector('[data-deliv-status]');
    if (!form || !input || !status) return;
    input.oninput = function () {
      this.value = this.value.replace(/\D/g, '').slice(0, 6);
    };
    form.onsubmit = function (e) {
      e.preventDefault();
      var res = deliveryEstimateFor(input.value, Boolean(getHandFinished && getHandFinished()));
      status.hidden = false;
      status.className = 'deliv-check__status ' + (res.ok ? 'is-ok' : 'is-err');
      status.textContent = res.msg;
      if (res.ok) {
        try { localStorage.setItem('aa_pincode', res.pin); } catch (err) {}
        if (onValidPin) onValidPin(res.pin);
      }
    };
  }
  function readBeforeOrderHTML(title) {
    var waQuery = function (topic) {
      return wa('Hi Ahuja Atelier Art, I had a question about ' + topic + (title ? ' (' + title + ')' : '') + '.');
    };
    var infoIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
    var chevIcon = '<svg class="read-before__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    var rows = [
      {
        ico: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h6"/></svg>',
        html: '<b>All artworks are printed with 100% genuine OEM pigment inks</b> on 380 GSM matte canvas or 210 GSM Matte Paper. Select <b>Hand Finished Art</b> on Canvas for real hand-painted brushwork (10–15 days).'
      },
      {
        ico: '<svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="3"/><path d="M8 6v12M16 6v12"/></svg>',
        html: '<b>Rolled Canvas is not ready to hang.</b> It ships unstretched inside our branded protective art tube so you can stretch or frame it locally (380 GSM Canvas only).'
      }
    ];
    var noteBox = '<div class="read-before__alert">' +
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3L2 20h20L12 3z"/><path d="M12 9v5M12 17h.01"/></svg>' +
      '<div><b>PLEASE NOTE:</b> Both 380 GSM Canvas and 210 GSM Matte Paper use anti-glare matte finishes for reflection-free viewing. <b>Gallery Wrap</b>, <b>Floating Frame</b>, and <b>Rolled Canvas</b> are Canvas only; <b>Black Frame with Mount</b> is Matte Paper only (up to 36 × 48 in).</div>' +
    '</div>';
    var tailRows = [
      {
        ico: '<svg viewBox="0 0 24 24"><path d="M4 17l5-5 4 4 7-7"/><path d="M15 9h5v5"/></svg>',
        html: '<b>Need extra canvas border for local stretching?</b> Tell us when ordering Rolled Canvas — want extra margin? <a href="' + waQuery('extra border for Rolled Canvas') + '" target="_blank" rel="noopener">WhatsApp us</a>.'
      },
      {
        ico: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H7l-3 3V5z"/></svg>',
        html: '<b>GST Invoice:</b> Share your GST number in checkout notes or during WhatsApp confirmation. Billing details cannot be edited once the invoice is issued.'
      },
      {
        ico: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
        html: '<b>Subtle screen-to-print &amp; hand-finish variation is normal.</b> Matte surfaces soften harsh screen glow, and Hand Finished Art texture is unique per piece — <a href="' + waQuery('checking texture or finish photos') + '" target="_blank" rel="noopener">WhatsApp us</a> to see studio samples.'
      }
    ];
    function renderRows(list) {
      return list.map(function (r) {
        return '<div class="read-before__row"><span class="read-before__ico" aria-hidden="true">' + r.ico + '</span><p>' + r.html + '</p></div>';
      }).join('');
    }
    return '<details class="read-before">' +
      '<summary class="read-before__btn">' +
        '<span class="read-before__title">' + infoIcon + '<span>Read Before You Order</span></span>' +
        '<span class="read-before__right"><span class="read-before__badge">Important</span>' + chevIcon + '</span>' +
      '</summary>' +
      '<div class="read-before__body">' + renderRows(rows) + noteBox + renderRows(tailRows) + '</div>' +
    '</details>';
  }

  function stageRoomBarHTML(roomId, arId) {
    var wallIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="1.5"/><path d="M7 10h4v4H7zM3 18h18M8 21h8"/></svg>';
    var arIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><circle cx="12" cy="12" r="2.6"/></svg>';
    return '<div class="pdp-stage-tools" role="group" aria-label="Preview in room">' +
      '<button type="button" class="pdp-stage-tool" id="' + roomId + '">' + wallIcon + '<span>View in room</span></button>' +
      '<button type="button" class="pdp-stage-tool" id="' + arId + '">' + arIcon + '<span>Try in your room</span></button>' +
    '</div>';
  }

  var CANVAS_DISABLED_GROUPS = ['mount'];
  var MATTE_DISABLED_GROUPS = ['rolled', 'wrap', 'floating'];
  var MATTE_DISABLED_WOOD_STYLES = ['floating'];
  function isFrameDisabledForMaterial(fid, mat) {
    var f = frameById(fid);
    if (mat === 'matte-paper') {
      return MATTE_DISABLED_GROUPS.indexOf(f.group) > -1 || (f.group === 'wood' && MATTE_DISABLED_WOOD_STYLES.indexOf(f.color) > -1);
    }
    return CANVAS_DISABLED_GROUPS.indexOf(f.group) > -1;
  }
  function framePickerOptsFor(mat) {
    return mat === 'matte-paper'
      ? { disabledGroups: MATTE_DISABLED_GROUPS, disabledWoodStyles: MATTE_DISABLED_WOOD_STYLES }
      : { disabledGroups: CANVAS_DISABLED_GROUPS, disabledWoodStyles: [] };
  }
  function frameDescFor(f, mat) {
    if (!f) return '';
    if (mat === 'matte-paper') {
      if (f.group === 'box') return '210 GSM Matte Paper fitted inside a tailored flush box frame with a rigid sealed backing. Available in Black, White, Brown, and Beachwood.';
      if (f.group === 'wood') return '210 GSM Matte Paper fitted inside a real solid Brazilianwood Box Frame with visible open-pore grain and sealed backing.';
    }
    return f.d;
  }
  function openRoomMatteOpts(mat) {
    return mat === 'matte-paper'
      ? { disabledGroups: MATTE_DISABLED_GROUPS, disabledWoodStyles: MATTE_DISABLED_WOOD_STYLES }
      : { disabledGroups: CANVAS_DISABLED_GROUPS, disabledWoodStyles: [] };
  }
  function fallbackFrameForMaterial(curFi, mat) {
    if (mat === 'matte-paper') {
      var f = frameById(curFi);
      if (f.group === 'wood') return 'wood-box';
      if (f.group === 'floating' && f.color) return 'box-' + f.color;
      return 'box-black';
    }
    return 'wrap';
  }
  function isMattePaperSize(sz) {
    if (!sz) return true;
    return Math.min(sz.w, sz.h) <= 36 && Math.max(sz.w, sz.h) <= 48;
  }
  function clampMatteSizeIndex(sizes, si) {
    if (!sizes || !sizes.length) return 0;
    if (isMattePaperSize(sizes[si])) return si;
    for (var k = sizes.length - 1; k >= 0; k--) {
      if (isMattePaperSize(sizes[k])) return k;
    }
    return 0;
  }
  function sizeChipHTML(s, i, isOn, sPrice, opts) {
    opts = opts || {};
    var dis = Boolean(opts.disabled);
    var cls = 'size-chip' + (isOn ? ' is-on' : '') + (dis ? ' is-disabled' : '');
    var attrs = opts.orient ? ('data-corient="' + opts.orient + '" data-csize="' + i + '"') : ('data-size="' + i + '"');
    return '<button type="button" class="' + cls + '" ' + attrs + (dis ? ' disabled aria-disabled="true" title="Canvas only (Matte Paper up to 36 × 48 in)"' : '') + '>' +
      '<span class="size-chip__top">' + (AA.sizeShapeHTML ? AA.sizeShapeHTML(s.w, s.h) : '') + '<span>' + s.l + '</span></span>' +
      '<small>' + (dis ? 'Canvas only' : money(sPrice)) + '</small></button>';
  }
  function materialLabel(mat) { return mat === 'matte-paper' ? 'Matte Paper' : 'Canvas'; }
  function printAndFinishStepsHTML(materialStepNum, handStepNum, size, handFinished, hfExtra, opts) {
    opts = opts || {};
    var cls = opts.blockClass || 'opt-block';
    var mPrefix = materialStepNum ? (materialStepNum + '. ') : '';
    var hPrefix = handStepNum ? (handStepNum + '. ') : '';
    var extraSuffix = opts.perPiece ? ' per piece' : '';
    var mat = opts.material === 'matte-paper' ? 'matte-paper' : 'canvas';
    var allowHandFinish = mat !== 'matte-paper';
    var isHf = allowHandFinish && Boolean(handFinished);
    var printBaseLabel = mat === 'matte-paper' ? 'Matte Paper Print' : 'Museum Quality Print';
    var handNote = allowHandFinish
      ? (isHf ? '+' + money(hfExtra) + extraSuffix + ' applied for ' + esc(size.l) : 'By choice · Optional')
      : 'Print Only · Not available on Matte Paper';
    return '<div class="' + cls + '"><div class="opt-label"><span>' + mPrefix + 'Material <span style="letter-spacing:0;text-transform:none;color:var(--muted);font-weight:400;margin-left:6px">' + (mat === 'matte-paper' ? 'Matte Paper' : 'Canvas · Included') + '</span></span><a class="opt-guide-btn" href="#/blogs/news/material-quality-guide">Material guide</a></div>' +
      '<div class="custom-finish-opts">' +
        '<button type="button" class="custom-finish-btn custom-finish-btn--compact' + (mat === 'matte-paper' ? ' is-on' : '') + '" data-mat="matte-paper"><b>Matte Paper</b></button>' +
        '<button type="button" class="custom-finish-btn custom-finish-btn--compact' + (mat === 'canvas' ? ' is-on' : '') + '" data-mat="canvas"><b>Canvas</b></button>' +
      '</div></div>' +
    '<div class="' + cls + '"><div class="opt-label"><span>' + hPrefix + 'Hand finished art <span style="letter-spacing:0;text-transform:none;color:var(--muted);font-weight:400;margin-left:6px">' + handNote + '</span></span><a href="#/blogs/news/how-our-craft-comes-together">Hand finished guide</a></div>' +
      '<div class="custom-finish-opts">' +
        '<button type="button" class="custom-finish-btn' + (!isHf ? ' is-on' : '') + '" data-chf="0"><b>No Hand Finish (Print Only)</b><small>Included · ' + printBaseLabel + ' only</small></button>' +
        '<button type="button" class="custom-finish-btn' + (isHf ? ' is-on' : '') + (!allowHandFinish ? ' is-disabled' : '') + '" data-chf="1"' + (!allowHandFinish ? ' disabled aria-disabled="true"' : '') + '><b>Add Hand Finished Art</b><small>' + (!allowHandFinish ? 'Canvas only · Not available on Matte Paper' : ('+' + money(hfExtra) + extraSuffix + ' · Hand painted touch')) + '</small></button>' +
      '</div></div>';
  }
  function cartItemUnitPrice(item, p) {
    if (!p || !item) return 0;
    var o = item.o || AA.orientOf(p);
    var base = price(item.s, item.f, p, o, item.mat);
    if (!item.hf) return base;
    var sizes = sizesFor(p, o);
    return base + handFinishedExtraFor(sizes[item.s] || sizes[0]);
  }
  function cartQty() { return cart.reduce(function (n, i) { return n + i.q; }, 0); }
  function cartTotal() {
    return cart.reduce(function (n, i) {
      var p = productById(i.id);
      return p ? n + cartItemUnitPrice(i, p) * i.q : n;
    }, 0);
  }
  function saveCart() { write(LS_CART, cart); syncCounts(); }
  function saveWish() { write(LS_WISH, wish); syncCounts(); }
  function recordRecentlyViewed(id) {
    if (!id) return;
    recent = [id].concat(recent.filter(function (x) { return String(x) !== String(id); })).slice(0, 8);
    write(LS_RECENT, recent);
  }
  function recentViewedProducts(excludeId) {
    return recent
      .filter(function (id) { return !excludeId || String(id) !== String(excludeId); })
      .map(function (id) { return productById(id); })
      .filter(Boolean)
      .slice(0, 4);
  }

  function syncCounts() {
    var cc = document.getElementById('cartCount');
    var wc = document.getElementById('wishCount');
    if (cc) { cc.textContent = cartQty(); cc.style.display = cartQty() ? 'grid' : 'none'; }
    if (wc) { wc.textContent = wish.length; wc.style.display = wish.length ? 'grid' : 'none'; }
    var drawerCart = document.getElementById('drawerCart');
    if (drawerCart) drawerCart.textContent = cartQty();
  }

  var ORDER_STATUS_META = {
    pending_whatsapp: { label: 'Pending WhatsApp', cls: 'status--pending' },
    confirmed: { label: 'Confirmed', cls: 'status--confirmed' },
    in_production: { label: 'In Production', cls: 'status--prod' },
    framed: { label: 'Framed & Checked', cls: 'status--framed' },
    shipped: { label: 'Shipped', cls: 'status--shipped' },
    delivered: { label: 'Delivered', cls: 'status--delivered' },
    cancelled: { label: 'Cancelled', cls: 'status--cancelled' }
  };

  function statusBadgeHTML(st) {
    var m = ORDER_STATUS_META[st] || { label: st || 'Pending', cls: 'status--pending' };
    return '<span class="status-pill ' + m.cls + '">' + esc(m.label) + '</span>';
  }

  function formatDateIN(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (e) { return iso; }
  }

  function syncAuthUI() {
    var sbApi = window.AASupabase;
    var st = sbApi ? sbApi.getState() : { user: null, isAdmin: false };
    var accTool = document.getElementById('accountTool');
    if (accTool) {
      accTool.classList.toggle('is-signed-in', Boolean(st.user));
      accTool.setAttribute('aria-label', st.user ? 'Account (' + (st.user.email || 'signed in') + ')' : 'Account');
    }
    var drawerAcc = document.getElementById('drawerAccountLink');
    if (drawerAcc) drawerAcc.textContent = st.user ? 'My Account (' + (st.user.email ? st.user.email.split('@')[0] : 'Signed in') + ')' : 'Sign In / Account';
    var drawerAdm = document.getElementById('drawerAdminLink');
    if (drawerAdm) drawerAdm.style.display = st.isAdmin ? '' : 'none';
  }

  function placeWhatsAppOrder(opts) {
    var sbApi = window.AASupabase;
    var st = sbApi ? sbApi.getState() : null;
    var baseMsg = opts.baseMessage || '';

    if (!(st && st.user && sbApi)) {
      window.open(wa(baseMsg), '_blank', 'noopener');
      return;
    }

    var win = window.open('about:blank', '_blank');
    sbApi.createOrderFromItems({
      items: opts.items || [],
      channel: opts.channel || 'whatsapp',
      notes: opts.notes || '',
      address: opts.address || null,
      whatsappMessage: baseMsg
    }).then(function (saved) {
      var fullMsg = (saved && saved.order_number ? 'Order ID: ' + saved.order_number + '\n' : '') + baseMsg;
      if (opts.clearCart) {
        cart = [];
        saveCart();
      }
      if (saved && saved.order_number) {
        toast('Order ' + saved.order_number + ' saved to your account');
      }
      var target = wa(fullMsg);
      if (win) { win.opener = null; win.location.href = target; }
      else { window.location.href = target; }
      if (opts.onDone) opts.onDone(saved);
    }).catch(function (err) {
      console.error('Order sync failed:', err);
      toast('Could not save order to account — opening WhatsApp');
      var target = wa(baseMsg);
      if (win) { win.opener = null; win.location.href = target; }
      else { window.location.href = target; }
    });
  }

  function addToCart(id, si, fi, q, oi, hf, mat) {
    var isHf = Boolean(hf);
    var matVal = mat === 'matte-paper' ? 'matte-paper' : 'canvas';
    var line = cart.filter(function (i) { return i.id === id && i.s === si && i.f === fi && (i.o || '') === (oi || '') && Boolean(i.hf) === isHf && (i.mat || 'canvas') === matVal; })[0];
    if (line) line.q += (q || 1);
    else {
      var rec = oi ? { id: id, s: si, f: fi, q: q || 1, o: oi } : { id: id, s: si, f: fi, q: q || 1 };
      if (isHf) rec.hf = true;
      if (matVal === 'matte-paper') rec.mat = 'matte-paper';
      cart.push(rec);
    }
    saveCart();
  }
  function addSet(products, si, fi, oi, hf, mat) {
    products.forEach(function (p) { addToCart(p.id, si, fi, 1, oi, hf, mat); });
  }

  /* ---------------------------------------------------------------- icons */
  var I = {
    search: '<svg class="icon" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
    user: '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.6-3.6 3.4-5.6 7-5.6s6.4 2 7 5.6"/></svg>',
    heart: '<svg class="icon" viewBox="0 0 24 24"><path d="M12 20s-7.5-4.4-7.5-9.4A4.1 4.1 0 0 1 12 8a4.1 4.1 0 0 1 7.5 2.6C19.5 15.6 12 20 12 20Z"/></svg>',
    bag: '<svg class="icon" viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 9V6.5a3 3 0 0 1 6 0V9"/></svg>',
    menu: '<svg class="icon" viewBox="0 0 24 24"><path d="M3.5 7h17M3.5 12h17M3.5 17h17"/></svg>',
    close: '<svg class="icon" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg>',
    arrow: '<svg class="icon" viewBox="0 0 24 24"><path d="M4 12h16M14 6l6 6-6 6"/></svg>',
    arrowL: '<svg class="icon" viewBox="0 0 24 24"><path d="M20 12H4M10 6l-6 6 6 6"/></svg>',
    chev: '<svg class="icon chev" viewBox="0 0 24 24" style="width:9px;height:9px"><path d="M6 9l6 6 6-6"/></svg>',
    wa: '<svg class="icon" viewBox="0 0 24 24"><path d="M20.5 11.6a8.5 8.5 0 0 1-12.6 7.5L3 20.5l1.4-4.7A8.5 8.5 0 1 1 20.5 11.6Z"/><path d="M8.4 8.3c.3-.6.6-.6 1-.6h.4c.2 0 .4 0 .5.4l.7 1.6c.1.2 0 .4-.1.6l-.4.5c-.1.2-.2.3 0 .6.5.9 1.4 1.8 2.3 2.2.3.2.5.1.6 0l.6-.7c.2-.2.4-.2.6-.1l1.7.8c.3.2.4.3.4.5 0 .5-.2 1.3-.6 1.6-.4.4-1.2.7-2 .5-1-.2-2.6-.9-3.9-2.1-1.2-1.2-2-2.7-2.2-3.7-.2-.9.1-1.6.4-2.1Z" stroke="none" fill="currentColor"/></svg>',
    instagram: '<svg class="icon" viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.9" r="1" fill="currentColor" stroke="none"/></svg>',
    twitter: '<svg class="icon" viewBox="0 0 24 24"><path d="M22 5.8a8.5 8.5 0 0 1-2.4.7 4.2 4.2 0 0 0 1.8-2.3 8.4 8.4 0 0 1-2.6 1 4.1 4.1 0 0 0-7 3.8A11.7 11.7 0 0 1 3.3 4.7a4.1 4.1 0 0 0 1.3 5.5 4.1 4.1 0 0 1-1.9-.5v.1a4.1 4.1 0 0 0 3.3 4 4.1 4.1 0 0 1-1.8.1 4.1 4.1 0 0 0 3.8 2.9A8.3 8.3 0 0 1 2 18.5a11.7 11.7 0 0 0 6.3 1.9c7.6 0 11.8-6.3 11.8-11.8v-.5A8.4 8.4 0 0 0 22 5.8Z"/></svg>',
    pinterest: '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.6 19.6 11.4 12m-.5 2.4c-.5-.8-.7-1.9-.2-3 .6-1.3 2.1-1.8 3.3-1.3 1.3.5 1.8 2.1 1.2 3.5-.5 1.3-1.7 2-2.9 1.7-.6-.2-1-.6-1.2-1"/></svg>',
    clock: '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    truck: '<svg class="icon" viewBox="0 0 24 24"><path d="M3 6h11v10H3zM14 9h4l3 4v3h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/></svg>',
    shield: '<svg class="icon" viewBox="0 0 24 24"><path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
    ruler: '<svg class="icon" viewBox="0 0 24 24"><path d="M3 15L15 3l6 6L9 21z"/><path d="M7 11l2 2M10 8l2 2M13 5l2 2M4 18l2 2"/></svg>',
    building: '<svg class="icon" viewBox="0 0 24 24"><path d="M4 21h16M6 21V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v16M14 9h4a1 1 0 0 1 1 1v11M9 8h2M9 12h2M9 16h2"/></svg>',
    star: '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4 6.2 20.5l1.1-6.5L2.6 9.4l6.5-.9z"/></svg>',
    sound: '<svg class="icon" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>',
    mute: '<svg class="icon" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16 9l5 6M21 9l-5 6"/></svg>',
    play: '<svg class="icon" viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>',
    plus: '<svg class="icon" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg class="icon" viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
    pin: '<svg class="icon" viewBox="0 0 24 24"><path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Z"/><circle cx="12" cy="10" r="2.4"/></svg>',
    mail: '<svg class="icon" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 6l9 7 9-7"/></svg>',
    phone: '<svg class="icon" viewBox="0 0 24 24"><path d="M6 3h3l1.5 4-2 1.5a13 13 0 0 0 5 5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2Z"/></svg>',
    camera: '<svg class="icon" viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    frame: '<svg class="icon" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16"/><rect x="7" y="7" width="10" height="10"/></svg>',
    check: '<svg class="icon" viewBox="0 0 24 24"><path d="M4 12l5 5L20 6"/></svg>'
  };

  var MONOGRAM_SVG = '<svg class="brand-svg" viewBox="0 0 100 68" fill="currentColor" aria-hidden="true">' +
    '<path d="M31.2 4.4Q32.8 3.6 34.4 4.4L42.6 28.8L36.5 44.0L31.4 17.2L14 58Q12.2 62.2 19.8 63L19.8 64L2.2 64L2.2 63Q9.4 62.2 11.4 58Z"/>' +
    '<path d="M47.4 16.5Q49 15.7 50.8 16.5L60.3 42.1Q56.1 40.9 52.0 41.5L48.6 28.3L39.1 44.6L35.5 45.4Z"/>' +
    '<path d="M33.5 50.4L36.9 49.7L33.4 58Q31.6 62.2 38.6 63L38.6 64L22.6 64L22.6 63Q28.8 62.2 30.4 58Z"/>' +
    '<path d="M53.3 46.7Q57.7 45.9 62.2 47.0L66.2 58Q67.8 62.2 72.4 63L72.4 64L51.4 64L51.4 63Q57.8 62.2 56.2 57.6Z"/>' +
    '<path d="M67.6 4.4Q69.2 3.6 71 4.4L90 58Q91.6 62.2 97.8 63L97.8 64L74.6 64L74.6 63Q81.2 62.2 79.6 57.6L68.4 16.5L57.9 37L56.2 32.6Z"/>' +
    '<path d="M24.2 44.3C27.2 47.5 34.4 47.7 43.8 44.8C52.2 42.2 61.4 41.2 68.5 46.1C63.5 44.7 53.2 44.5 44.4 47.4C34.8 50.6 26.4 49.7 23.6 45.1Z"/>' +
    '</svg>';

  /* ---------------------------------------------------------------- chrome */
  function brandMarkup(size) {
    return '<span class="brand-mark" aria-hidden="true">' + MONOGRAM_SVG + '</span>' +
      '<span class="brand-type"><b>Ahuja Atelier Art</b><small>You Think. We Design.</small></span>';
  }

  function megaMarkup(item) {
    var links = item.mega || [];
    var cols = [];
    if (links.length <= 6) {
      cols = [links.slice(0, Math.ceil(links.length / 2)), links.slice(Math.ceil(links.length / 2))];
    } else {
      var third = Math.ceil(links.length / 3);
      cols = [links.slice(0, third), links.slice(third, third * 2), links.slice(third * 2)];
    }
    var groups = (cols[0] && cols[0].length) ? cols : [[item.handle]];
    var feature = C[item.feature] || C[item.handle] || C['best-sellers'];
    var html = '<div class="mega' + (links.length > 6 ? ' mega--wide' : '') + '">' +
      '<div class="mega-head"><h3>' + esc(item.label) + '</h3><a href="#/collections/' + esc(item.handle) + '">Shop all ' + I.arrow + '</a></div>' +
      '<div class="mega-grid mega-grid--' + (groups.length + 1) + '">';
    groups.forEach(function (group) {
      if (!group || !group.length) return;
      html += '<div class="mega-col">';
      if (groups.length > 1) html += '<h4>' + (group === groups[0] ? 'Explore' : '&nbsp;') + '</h4>';
      group.forEach(function (h) {
        var c = C[h]; if (!c) return;
        html += '<a href="#/collections/' + c.handle + '">' + esc(c.title) + '<span>' + countIn(c.handle) + '</span></a>';
      });
      html += '</div>';
    });
    html += '<a class="mega-feature" href="#/collections/' + feature.handle + '"><img src="' + feature.image + '" alt="" loading="lazy"><figcaption><b>' + esc(feature.title) + '</b>' + esc(feature.blurb.slice(0, 52)) + '…</figcaption></a>';
    html += '</div>';
    if (item.rooms) {
      html += '<div class="mega-rooms"><b>Shop by room</b>' + S.homeRooms.map(function (h) {
        var c = C[h]; return c ? '<a href="#/collections/' + c.handle + '">' + esc(c.title) + '</a>' : '';
      }).join('') + '</div>';
    }
    html += '</div>';
    return html;
  }

  function buildHeader() {
    return '<div class="header-main">' +
        '<div style="display:flex;align-items:center;gap:8px">' +
          '<button class="menu-btn" id="menuBtn" aria-label="Open menu" aria-expanded="false">' + I.menu + '</button>' +
          '<a class="brand" href="#/" aria-label="Ahuja Atelier Art, home">' + brandMarkup() + '</a>' +
        '</div>' +
        '<span class="header-tagline">You Think. We Design.</span>' +
        '<div class="header-tools">' +
          '<button class="tool" id="searchBtn" aria-label="Search">' + I.search + '</button>' +
          '<a class="tool tool--account" id="accountTool" href="#/account" aria-label="Account">' + I.user + '<i class="tool-dot" id="accountDot" aria-hidden="true"></i></a>' +
          '<a class="tool" href="#/wishlist" aria-label="Wishlist">' + I.heart + '<b class="tool-count" id="wishCount" style="display:none">0</b></a>' +
          '<a class="tool" href="#/cart" aria-label="Cart">' + I.bag + '<b class="tool-count" id="cartCount" style="display:none">0</b></a>' +
        '</div>' +
      '</div>';
  }

  function buildSideNav() {
    var nav = S.nav.map(function (item) {
      var href = item.to ? esc(item.to) : ('#/collections/' + esc(item.handle));
      var sub = '';
      if (item.mega && item.mega.length) {
        sub = '<div class="side-sub">' + item.mega.map(function (h) {
          var c = C[h];
          return c ? '<a class="side-sub-link" href="#/collections/' + c.handle + '">' + esc(c.title.replace(' Canvas Artworks', '').replace(' Canvas Artwork', '')) + '<span>' + countIn(c.handle) + '</span></a>' : '';
        }).join('') + (item.rooms ? '<a class="side-sub-link" href="#/collections">By Room <span>→</span></a>' : '') + '</div>';
      }
      return '<div class="side-item' + (item.mega ? ' has-sub' : '') + '">' +
        '<div class="side-row"><a class="side-link" href="' + href + '">' + esc(item.label) + '</a>' +
          (item.mega ? '<button type="button" class="side-toggle" aria-label="Toggle ' + esc(item.label) + ' subcollections" aria-expanded="false">' + I.chev + '</button>' : '') +
        '</div>' + sub + '</div>';
    }).join('') +
      '<div class="side-item"><div class="side-row"><a class="side-link" href="#/pages/b2b-solutions">B2B Solutions</a></div></div>';
    return '<div class="side-head"><a class="brand" href="#/">' + brandMarkup() + '</a>' +
        '<button type="button" class="room-close" id="sideClose" aria-label="Close menu">' + I.close + '</button></div>' +
      '<div class="side-nav__inner">' +
        '<p class="side-eyebrow">Browse</p>' +
        '<nav class="side-list" aria-label="Collections">' + nav + '</nav>' +
        '<div class="side-foot">' +
          '<p class="side-eyebrow">Studio Tools</p>' +
          '<a class="side-util" href="#/pages/gallery-wall">' + I.frame + '<span>Gallery Wall Builder</span></a>' +
          '<a class="side-util" href="#/pages/custom-design">' + I.camera + '<span>Upload Custom Art</span></a>' +
          '<a class="side-util" href="#/pages/curate-my-space">' + I.ruler + '<span>Curate My Space</span></a>' +
        '</div>' +
      '</div>';
  }

  function syncSideNav() {
    var sn = document.getElementById('sidenav');
    if (!sn) return;
    var pathCur = (location.pathname && location.pathname !== '/' && location.pathname !== '/index.html')
      ? '#' + location.pathname.replace(/\/index\.html$/, '').replace(/\/+$/, '')
      : '#/';
    var cur = (location.hash || pathCur).split('?')[0];
    $$('.side-link, .side-sub-link, .side-util', sn).forEach(function (a) {
      var on = a.getAttribute('href') === cur;
      a.classList.toggle('is-on', on);
      if (on && a.classList.contains('side-sub-link')) {
        var parent = a.closest('.side-item');
        if (parent) parent.classList.add('is-open');
      }
    });
  }

  function buildDrawer() {
    var groups = S.nav.filter(function (n) { return n.mega; });
    var direct = S.nav.filter(function (n) { return !n.mega; });
    var html = '<div class="drawer-panel" role="dialog" aria-modal="true" aria-label="Menu">' +
      '<div class="drawer-head"><a class="brand" href="#/">' + brandMarkup() + '</a>' +
        '<button class="room-close" id="drawerClose" aria-label="Close menu">' + I.close + '</button></div>' +
      '<div class="drawer-body">';
    groups.forEach(function (g) {
      html += '<div class="drawer-group"><button class="drawer-toggle" aria-expanded="false">' + esc(g.label) + I.chev + '</button>' +
        '<div class="drawer-sub">' +
          '<a href="#/collections/' + esc(g.handle) + '">All ' + esc(g.label) + '</a>' +
          g.mega.map(function (h) { var c = C[h]; return c ? '<a href="#/collections/' + c.handle + '">' + esc(c.title) + '</a>' : ''; }).join('') +
        '</div></div>';
    });
    direct.forEach(function (d) {
      var href = d.to ? esc(d.to) : ('#/collections/' + esc(d.handle));
      html += '<a class="drawer-link" href="' + href + '">' + esc(d.label) + '</a>';
    });
    html += '<a class="drawer-link" href="#/collections">Shop By Collection</a>';
    S.navPages.forEach(function (p) { html += '<a class="drawer-link" href="' + p.to + '">' + esc(p.label) + '</a>'; });
    html += '<a class="drawer-link" href="#/wishlist">Wishlist</a><a class="drawer-link" id="drawerAccountLink" href="#/account">My Account</a><a class="drawer-link" id="drawerAdminLink" href="#/admin" style="display:none">Admin Dashboard</a>';
    html += '</div><div class="drawer-foot">' +
      '<a class="btn btn--wa" href="' + wa('Hi Ahuja Atelier Art, I would like help choosing artwork.') + '" target="_blank" rel="noopener">' + I.wa + ' Chat on WhatsApp</a>' +
      '<a class="btn btn--outline" href="#/cart">Cart (<span id="drawerCart">0</span>)</a>' +
    '</div></div>';
    return html;
  }

  function buildFooter() {
    var shop = ['nature-series', 'classical-indian', 'neo-modern', 'pop-art', 'gallery-walls-artworks', 'best-sellers'];
    var about = [['About Us', '#/pages/about-us'], ['Custom Design', '#/pages/custom-design'], ['Curate My Space', '#/pages/curate-my-space'], ['Journal', '#/blogs/news'], ["FAQ's", '#/pages/faqs'], ['B2B Solutions', '#/pages/b2b-solutions'], ['Create Your Gallery Wall', '#/pages/gallery-wall'], ['Testimonials', '#/pages/testimonials']];
    var help = [['Buying Guide', '#/blogs/news/material-quality-guide'], ['Track Your Order', '#/tools/track-order'], ['Shipping & Returns', '#/policies/shipping-policy'], ['Return & Replacement Policy', '#/policies/refund-policy'], ['Privacy Policy', '#/policies/privacy-policy'], ['Terms of Service', '#/policies/terms-of-service'], ['Contact Us', '#/pages/contact-us']];
    return '<div class="newsletter"><div class="wrap newsletter-inner">' +
        '<div><p class="eyebrow">The studio letter</p><h2>Your inbox deserves <br><em>something beautiful.</em></h2>' +
          '<p>New editions, styling notes and first look at the pieces before they go public. One letter a month, never more.</p></div>' +
        '<div><form class="news-form" name="newsletter" data-ajax novalidate>' +
          '<input type="hidden" name="form-name" value="newsletter">' +
          '<input type="email" name="email" placeholder="Your email address" aria-label="Email address" required>' +
          '<button type="submit">Subscribe ' + I.arrow + '</button></form>' +
          '<p class="news-note">By subscribing you agree to our privacy policy. Unsubscribe any time.</p>' +
          (S.googleReviews ? '<a class="google-reviews-badge" href="' + esc(S.googleReviews) + '" target="_blank" rel="noopener noreferrer" aria-label="Google Verified Reviews — Ahuja Atelier Art">' +
            '<span class="gr-wordmark" aria-hidden="true"><b style="color:#4285F4">G</b><b style="color:#EA4335">o</b><b style="color:#FBBC05">o</b><b style="color:#4285F4">g</b><b style="color:#34A853">l</b><b style="color:#EA4335">e</b></span>' +
            '<span class="gr-label">Verified Reviews</span>' +
            '<span class="gr-rating" aria-hidden="true">' +
              '<span class="gr-check"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7.5" fill="#4caf50"/><path d="M4.6 8.2l2.3 2.3 4.6-4.8" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
              '<span class="gr-stars">&#9733;&#9733;&#9733;&#9733;&#9733;</span>' +
            '</span>' +
          '</a>' : '') +
        '</div>' +
      '</div></div>' +
      '<div class="wrap"><div class="footer-top">' +
        '<div class="footer-brand"><a class="brand" href="#/">' + brandMarkup() + '</a>' +
          '<p>Considered canvas art for Indian homes. Printed slowly, framed in solid wood or PVC Frames, delivered with care. You Think. We Design.</p>' +
          '<div class="socials"><a href="' + S.instagram + '" target="_blank" rel="noopener" aria-label="Instagram">' + I.instagram + '</a>' +
            '<a href="' + S.twitter + '" target="_blank" rel="noopener" aria-label="Twitter">' + I.twitter + '</a>' +
            '<a href="' + S.pinterest + '" target="_blank" rel="noopener" aria-label="Pinterest">' + I.pinterest + '</a>' +
            '<a href="mailto:' + S.email + '" aria-label="Email">' + I.mail + '</a>' +
            '<a href="' + wa('Hi Ahuja Atelier Art') + '" target="_blank" rel="noopener" aria-label="WhatsApp">' + I.wa + '</a></div></div>' +
        '<div class="footer-cols">' +
          '<div class="footer-col"><h4>Shop</h4>' + shop.map(function (h) { return '<a href="#/collections/' + h + '">' + esc(C[h].title) + '</a>'; }).join('') + '<a href="#/collections">Shop By Collection</a></div>' +
          '<div class="footer-col"><h4>About</h4>' + about.map(function (l) { return '<a href="' + l[1] + '">' + esc(l[0]) + '</a>'; }).join('') + '</div>' +
          '<div class="footer-col"><h4>Help Center</h4>' + help.map(function (l) { return '<a href="' + l[1] + '">' + esc(l[0]) + '</a>'; }).join('') + '</div>' +
          '<div class="footer-col"><h4>Ahuja Atelier Art</h4>' +
            '<a class="fi wa" href="' + wa('Hi Ahuja Atelier Art') + '" target="_blank" rel="noopener">' + I.wa + '<span>Chat on WhatsApp</span></a>' +
            '<a class="fi" href="tel:+918384077188">' + I.phone + '<span>' + esc(S.phone) + '</span></a>' +
            '<a class="fi" href="mailto:' + S.email + '">' + I.mail + '<span>' + esc(S.email) + '</span></a>' +
            '<a class="fi" href="' + S.instagram + '" target="_blank" rel="noopener">' + I.instagram + '<span>@atelierahuja</span></a>' +
            '<a class="fi" href="' + S.twitter + '" target="_blank" rel="noopener">' + I.twitter + '<span>' + esc(S.twitterHandle || '@AHUJAATELIER') + '</span></a>' +
            '<a class="fi" href="' + S.pinterest + '" target="_blank" rel="noopener">' + I.pinterest + '<span>' + esc(S.pinterestHandle || '@ahujaatelier') + '</span></a>' +
            '<p class="fi" style="color:var(--muted);padding-top:8px">' + I.clock + '<span>Studio hours<br>Mon–Sat · 10 am – 7 pm IST</span></p></div>' +
        '</div></div>' +
        '<div class="footer-mark" aria-hidden="true">AHUJA ATELIER ART</div>' +
        '<div class="footer-bottom"><span>© 2026 Ahuja Atelier Art. All rights reserved. Prices in Indian rupees.</span>' +
          '<span class="pay"><span>UPI</span><span>Cards</span><span>Bank transfer</span></span></div>' +
      '</div>';
  }

  function buildAnnouncement() {
    var ann = document.getElementById('ann');
    if (!ann) return;
    var items = (S.announcements && S.announcements.length)
      ? S.announcements.slice()
      : String(S.announcement || '').split(/\s*·\s*/).filter(Boolean);
    if (!items.length) return;
    if (items.length === 1) {
      ann.textContent = items[0];
      return;
    }
    var slides = items.concat(items[0]);
    ann.innerHTML =
      '<div class="ann-inner">' +
        '<button type="button" class="ann-nav" data-ann="prev" aria-label="Previous announcement">' +
          '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5"/></svg>' +
        '</button>' +
        '<div class="ann-viewport" aria-live="polite">' +
          '<div class="ann-track">' +
            slides.map(function (txt, idx) {
              return '<div class="ann-slide"' + (idx === items.length ? ' aria-hidden="true"' : '') + '>' + esc(txt) + '</div>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<button type="button" class="ann-nav" data-ann="next" aria-label="Next announcement">' +
          '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5"/></svg>' +
        '</button>' +
      '</div>';

    var track = ann.querySelector('.ann-track');
    var total = items.length;
    var index = 0;
    var paused = false;
    var timer = null;
    var snapTimer = null;

    function setPos(i, animate) {
      if (!animate) {
        track.style.transition = 'none';
        track.style.transform = 'translateX(-' + (i * 100) + '%)';
        track.offsetWidth;
        track.style.transition = '';
      } else {
        track.style.transform = 'translateX(-' + (i * 100) + '%)';
      }
    }

    function go(dir) {
      clearTimeout(snapTimer);
      if (dir > 0) {
        if (index >= total) {
          index = 0;
          setPos(0, false);
        }
        index += 1;
        setPos(index, true);
        if (index === total) {
          snapTimer = setTimeout(function () {
            index = 0;
            setPos(0, false);
          }, 560);
        }
      } else {
        if (index <= 0) {
          index = total;
          setPos(total, false);
        }
        index -= 1;
        setPos(index, true);
      }
    }

    function start() {
      clearInterval(timer);
      timer = setInterval(function () {
        if (!paused && !document.hidden) go(1);
      }, 4000);
    }

    ann.querySelector('[data-ann="prev"]').onclick = function () { go(-1); start(); };
    ann.querySelector('[data-ann="next"]').onclick = function () { go(1); start(); };
    ann.addEventListener('mouseenter', function () { paused = true; });
    ann.addEventListener('mouseleave', function () { paused = false; });
    ann.addEventListener('focusin', function () { paused = true; });
    ann.addEventListener('focusout', function () { paused = false; });
    start();
  }

  function buildChrome() {
    buildAnnouncement();
    var hd = document.getElementById('hd');
    hd.innerHTML = buildHeader();
    var sn = document.getElementById('sidenav');
    var sideBackdrop = document.createElement('div');
    sideBackdrop.className = 'side-backdrop';
    document.body.appendChild(sideBackdrop);
    function closeSideNav() {
      document.body.classList.remove('is-sidenav-open');
      if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
    }
    if (sn) {
      sn.innerHTML = buildSideNav();
      $$('.side-toggle', sn).forEach(function (btn) {
        btn.onclick = function (e) {
          e.preventDefault();
          var item = btn.closest('.side-item');
          var open = item.classList.toggle('is-open');
          btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        };
      });
      var sc = document.getElementById('sideClose');
      if (sc) sc.onclick = closeSideNav;
      $$('a', sn).forEach(function (a) { a.addEventListener('click', closeSideNav); });
    }
    sideBackdrop.addEventListener('click', closeSideNav);
    var dr = document.getElementById('drawer');
    dr.innerHTML = buildDrawer();
    document.getElementById('ft').innerHTML = buildFooter();

    var menuBtn = document.getElementById('menuBtn');
    if (menuBtn) menuBtn.onclick = function () {
      if (window.innerWidth > 1024) {
        var open = document.body.classList.toggle('is-sidenav-open');
        this.setAttribute('aria-expanded', open ? 'true' : 'false');
        return;
      }
      dr.classList.add('is-open');
      dr.setAttribute('aria-hidden', 'false');
      document.body.classList.add('is-locked');
      this.setAttribute('aria-expanded', 'true');
    };
    var drawerClose = document.getElementById('drawerClose');
    if (drawerClose) drawerClose.onclick = closeDrawer;
    dr.addEventListener('click', function (e) { if (e.target === dr) closeDrawer(); });
    function closeDrawer() {
      dr.classList.remove('is-open');
      dr.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('is-locked');
      if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
    }
    $$('.drawer-toggle', dr).forEach(function (b) {
      b.onclick = function () {
        var g = b.parentElement;
        var open = g.classList.toggle('is-open');
        b.setAttribute('aria-expanded', open ? 'true' : 'false');
        b.querySelector('.chev').style.transform = open ? 'rotate(180deg)' : '';
      };
    });
    $$('.drawer-panel a', dr).forEach(function (a) { a.addEventListener('click', closeDrawer); });

    var searchBtn = document.getElementById('searchBtn');
    var overlay = document.createElement('div');
    overlay.className = 'search-overlay';
    overlay.innerHTML = '<div class="search-panel" role="dialog" aria-label="Search">' +
      '<form class="search-form" id="searchForm"><input name="q" type="search" placeholder="Search artwork, rooms, collections" aria-label="Search" autocomplete="off">' +
      '<button class="search-close" type="button" aria-label="Close search">' + I.close + '</button></form>' +
      '<div class="search-hints"><span class="tiny" style="width:100%;margin-top:6px">Popular</span>' +
        ['Pichwai', 'Vastu', 'Landscape', 'Gallery Walls', 'Black & White'].map(function (q) {
          return '<a href="#/search/' + encodeURIComponent(q) + '">' + q + '</a>';
        }).join('') + '</div></div>';
    document.body.appendChild(overlay);
    function openSearch() { overlay.classList.add('is-open'); setTimeout(function () { $('input', overlay).focus(); }, 60); }
    function closeSearch() { overlay.classList.remove('is-open'); }
    searchBtn.onclick = openSearch;
    $('.search-close', overlay).onclick = closeSearch;
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeSearch(); });
    $('#searchForm', overlay).onsubmit = function (e) {
      e.preventDefault();
      var q = this.q.value.trim();
      if (q) { closeSearch(); location.hash = '#/search/' + encodeURIComponent(q); }
    };
    overlay.querySelectorAll('.search-hints a').forEach(function (a) { a.addEventListener('click', closeSearch); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeSearch(); closeDrawer(); closeSideNav(); }
      if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); openSearch(); }
    });

    // sticky state + mega menu top (fixed under the header)
    var header = document.getElementById('hd');
    var onScroll = function () {
      header.classList.toggle('is-stuck', window.scrollY > 20);
      document.documentElement.style.setProperty('--mega-top', header.getBoundingClientRect().bottom + 'px');
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    var positionMega = function () {
      document.documentElement.style.setProperty('--mega-top', header.getBoundingClientRect().bottom + 'px');
    };
    var navItems = $$('.nav-item');
    navItems.forEach(function (item) {
      item.addEventListener('mouseenter', function () {
        item.classList.remove('mega-closed');
        positionMega();
        setTimeout(positionMega, 340);
      });
      item.addEventListener('focusin', function () {
        item.classList.remove('mega-closed');
        positionMega();
      });
      item.addEventListener('mouseleave', function () {
        item.classList.remove('mega-closed');
      });
      $$('.mega a', item).forEach(function (link) {
        link.addEventListener('click', function () {
          item.classList.add('mega-closed');
          if (document.activeElement) document.activeElement.blur();
        });
      });
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.nav-item')) {
        navItems.forEach(function (item) { item.classList.add('mega-closed'); });
      }
    });
    header.addEventListener('transitionend', positionMega);

    syncCounts();
    bindAjaxForms(document.getElementById('ft'));
    var fab = document.createElement('a');
    fab.className = 'fab';
    fab.href = wa('Hi Ahuja Atelier Art, I need help choosing artwork.');
    fab.target = '_blank'; fab.rel = 'noopener';
    fab.innerHTML = I.wa + '<span>Chat with us</span>';
    document.body.appendChild(fab);
  }

  /* ---------------------------------------------------------------- forms */
  function bindAjaxForms(scope) {
    $$('form[data-ajax]', scope).forEach(function (form) {
      if (form.dataset.bound) return;
      form.dataset.bound = '1';
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!form.checkValidity()) { form.reportValidity(); return; }
        var data = new FormData(form);
        var formName = data.get('form-name') || form.getAttribute('name') || 'enquiry';
        var lines = ['Hello Ahuja Atelier Art (' + formName + '):'];
        data.forEach(function (val, key) {
          if (key === 'form-name' || key === 'bot-field' || !String(val).trim()) return;
          lines.push(key + ': ' + String(val).trim());
        });
        var msg = lines.join('\n');
        var waUrl = wa(msg);
        var mailUrl = 'mailto:' + S.email + '?subject=' + encodeURIComponent('Website ' + formName) + '&body=' + encodeURIComponent(msg);
        window.open(waUrl, '_blank', 'noopener');
        form.innerHTML = '<div class="form-success">Thank you — opening WhatsApp with your details. You can also <a href="' + mailUrl + '" style="text-decoration:underline">send via email</a>.</div>';
      });
    });
  }

  /* ---------------------------------------------------------------- reveal + image handling */
  var _revealObserver = null;
  function getRevealObserver() {
    if (_revealObserver || !('IntersectionObserver' in window)) return _revealObserver;
    _revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          _revealObserver.unobserve(e.target);
        }
      });
    }, { rootMargin: '150px 0px 150px 0px', threshold: 0.01 });
    return _revealObserver;
  }

  function revealVisibleNow(scope) {
    var els = $$('.reveal:not(.is-in)', scope || document);
    var vh = window.innerHeight || document.documentElement.clientHeight || 800;
    for (var i = 0; i < els.length; i++) {
      var r = els[i].getBoundingClientRect();
      if (r.top < vh + 150 && r.bottom > -150) {
        els[i].classList.add('is-in');
        if (_revealObserver) _revealObserver.unobserve(els[i]);
      }
    }
  }

  function initReveal(scope) {
    var els = $$('.reveal:not(.is-in):not([data-reveal-bound])', scope || document);
    if (!els.length) {
      bindImageHandlers(scope);
      return;
    }
    if (!('IntersectionObserver' in window)) {
      els.forEach(function (e) { e.classList.add('is-in'); });
      bindImageHandlers(scope);
      return;
    }
    var io = getRevealObserver();
    var vh = window.innerHeight || document.documentElement.clientHeight || 800;
    els.forEach(function (e) {
      e.dataset.revealBound = '1';
      var r = e.getBoundingClientRect();
      if (r.top < vh + 150 && r.bottom > -150) {
        e.classList.add('is-in');
      } else {
        io.observe(e);
      }
    });
    bindImageHandlers(scope);
  }

  window.addEventListener('scroll', function () { revealVisibleNow(app); }, { passive: true });
  window.addEventListener('resize', function () { revealVisibleNow(app); }, { passive: true });

  function bindImageHandlers(scope) {
    $$('img:not([data-img-bound])', scope || document).forEach(function (img) {
      img.dataset.imgBound = '1';
      if (img.complete && img.naturalWidth > 0) {
        img.classList.add('is-loaded');
        return;
      }
      img.addEventListener('load', function () {
        img.classList.add('is-loaded');
        var wrap = img.closest('.p-media');
        if (wrap) wrap.classList.remove('is-img-error');
      });
      img.addEventListener('error', function () {
        var fb = img.getAttribute('data-fallback');
        if (fb && !img.dataset.fbTried && img.getAttribute('src') !== fb) {
          img.dataset.fbTried = '1';
          img.src = fb;
          return;
        }
        if (!img.dataset.retried) {
          img.dataset.retried = '1';
          var curSrc = img.getAttribute('src');
          if (curSrc) {
            setTimeout(function () {
              if (!img.isConnected) return;
              img.src = curSrc + (curSrc.indexOf('?') > -1 ? '&' : '?') + '_r=1';
            }, 350);
            return;
          }
        }
        var wrap = img.closest('.p-media');
        if (wrap) wrap.classList.add('is-img-error');
      });
    });
  }

  function resolveProductImage(p) {
    return (p.images && (p.images.wrap || p.images.black)) || p.img || '';
  }

  /* ---------------------------------------------------------------- cards */
  function badges(p) {
    var b = [];
    if (p.tags.indexOf('best-sellers') > -1) b.push('<span class="badge badge--clay">Bestseller</span>');
    if (p.tags.indexOf('ready-to-ship') > -1) b.push('<span class="badge badge--sage">Ready to ship</span>');
    if (p.tags.indexOf('ahuja-editions') > -1 && b.length < 2) b.push('<span class="badge">Edition</span>');
    return b.join('');
  }

  function productCard(p, opts) {
    opts = opts || {};
    var saved = wish.indexOf(p.id) > -1;
    var primarySrc = resolveProductImage(p);
    var fallbackSrc = (p.img && p.img !== primarySrc) ? p.img : ((p.images && p.images.black && p.images.black !== primarySrc) ? p.images.black : '');
    var loadAttrs = opts.eager
      ? 'loading="eager" fetchpriority="high" decoding="async"'
      : 'loading="lazy" decoding="async"';
    return '<article class="p-card reveal' + (opts.eager ? ' is-in' : '') + '" data-id="' + p.id + '">' +
      '<div class="p-media-wrap">' +
        '<a class="p-media" href="#/products/' + p.handle + '" aria-label="' + esc(p.title) + '">' +
          '<img src="' + esc(primarySrc) + '"' + (fallbackSrc ? ' data-fallback="' + esc(fallbackSrc) + '"' : '') + ' alt="' + esc(p.title) + '" ' + loadAttrs + '>' +
          (badges(p) ? '<span class="p-badges">' + badges(p) + '</span>' : '') +
        '</a>' +
        '<button class="p-wish' + (saved ? ' is-on' : '') + '" data-wish="' + p.id + '" aria-label="' + (saved ? 'Remove from' : 'Add to') + ' wishlist">' + I.heart + '</button>' +
        '<div class="p-quick"><button data-add="' + p.id + '">Add to cart</button><button data-room="' + p.id + '">In room</button></div>' +
      '</div>' +
      '<div class="p-info">' +
        '<span class="p-cat">' + esc(p.cat) + '</span>' +
        '<h3 class="p-title"><a href="#/products/' + p.handle + '">' + esc(p.title) + '</a></h3>' +
        '<div class="p-price">From ' + money(fromPrice(p)) + '</div>' +
      '</div>' +
    '</article>';
  }

  var GW_SET_PIECES = {
    'terracotta-arch-cluster-set-of-5': ['boho-arches', 'blush-and-teal-blocks', 'abstract-figure-lines', 'eucalyptus-branches', 'misty-pine-ridge'],
    'pichwai-duo-living-room': ['pichwai-annakut', 'gaja-lakshmi-and-elephants'],
    'madhubani-trio-entryway': ['madhubani-bamboo-birds', 'kalamkari-buddha', 'warli-birds-tree'],
    'abstract-quad-home-office': ['blush-and-teal-blocks', 'angular-planes', 'colour-burst', 'emerald-gold-veins'],
    'minimalist-trio-scandi-living-room': ['boho-blush-moon-pampas', 'fern-fronds-study', 'misty-pine-ridge'],
    'wildlife-feature-study': ['lion-portrait', 'elephant-portrait', 'galloping-horse-ink'],
    'cityscape-duo-loft': ['evening-alley-cafe', 'cityscape-paris-dusk'],
    'landscape-trio-bedroom': ['alpine-milky-way', 'amber-lakeside-autumn', 'rising-sun-over-hills'],
    'kalamkari-trio-dining-room': ['kalamkari-buddha', 'gond-bull', 'peacock-in-bloom'],
    'pop-art-quad-kids-room': ['astronaut-teddy-in-space', 'balloon-town-adventure', 'dino-valley-friends', 'elephant-with-balloons'],
    'still-life-trio-kitchen-nook': ['hibiscus-bloom', 'eucalyptus-branches', 'blush-peony-bouquet'],
    'botanical-trio-bedroom': ['cherry-blossom-branches', 'ginkgo-leaves', 'fern-fronds-study'],
    'floral-duo-sunroom': ['abstract-peach-roses', 'cosmos-meadow'],
    'boho-quad-boho-living-room': ['boho-arches', 'boho-blush-moon-pampas', 'boho-cactus-dusk', 'boho-desert'],
    'coastal-feature-beach-house': ['cliffside-aegean-village', 'aerial-sandbar-shore', 'aerial-tide-pools', 'boats-at-low-tide', 'crimson-harbour-sunset'],
    'gond-trio-hotel-lobby': ['gond-bull', 'buddha-serene-lotus', 'kalpavriksha-tree-of-life'],
    'warli-quad-earthy-living-room': ['warli-birds-tree', 'madhubani-bamboo-birds', 'desert-camel-caravan', 'kalighat-babu-and-lady'],
    'rajasthani-duo-staircase-landing': ['miniature-bani-thani', 'kamadhenu-cow-and-calf'],
    'seasons-quad-dining-area': ['amber-lakeside-autumn', 'copper-leaf-tree', 'crimson-maple-branches', 'falling-mist'],
    'vintage-trio-cafe': ['colourful-violin', 'antique-countryside', 'amsterdam-canal-houses'],
    'miniature-feature-sitting-room': ['miniature-bani-thani', 'kalighat-babu-and-lady', 'desert-camel-caravan']
  };

  function gallerySetSpec(p) {
    var h = (p && p.handle) || '';
    var parts = (p && p.title ? p.title.replace(/\s*\(Set of \d+\)$/i, '') : '').split(' - ');
    var name = parts[0] || (p ? p.title : 'Curated Set');
    var room = parts[1] || 'Curated Room';
    var setMatch = h.match(/set-of-(\d+)/);
    var setCount = setMatch ? +setMatch[1]
      : (h.indexOf('-duo-') > -1 ? 2
      : (h.indexOf('-quad-') > -1 ? 4
      : (h === 'coastal-feature-beach-house' ? 5 : 3)));
    var layout = setCount === 5 ? 'cluster' : (setCount === 4 ? 'grid' : (setCount === 2 ? 'duo' : 'row'));
    var layoutLabel = layout === 'cluster' ? 'Feature Cluster' : (layout === 'grid' ? '2 × 2 Grid' : (layout === 'duo' ? 'Twin Duo' : '3-Across Row'));

    var byHandle = {};
    S.products.filter(function (x) { return !x.isGallerySet; }).forEach(function (x) { byHandle[x.handle] = x; });
    var wanted = GW_SET_PIECES[h] || [];
    var pieces = wanted.map(function (wh) { return byHandle[wh]; }).filter(Boolean);
    if (pieces.length < setCount) {
      var fallbackPool = S.products.filter(function (x) { return !x.isGallerySet && pieces.indexOf(x) === -1; });
      while (pieces.length < setCount && fallbackPool.length) pieces.push(fallbackPool.shift());
    }
    pieces = pieces.slice(0, setCount);

    var tiers = layout === 'cluster'
      ? [
          { id: 'compact', name: 'Compact', span: '130 cm (~4.3 ft)', piecesSi: [1, 0, 0, 0, 0] },
          { id: 'classic', name: 'Classic (Popular)', span: '155 cm (~5.1 ft)', piecesSi: [2, 0, 0, 0, 0] },
          { id: 'statement', name: 'Statement', span: '200 cm (~6.6 ft)', piecesSi: [3, 1, 1, 1, 1] }
        ]
      : [
          { id: 'compact', name: 'Compact', span: setCount === 2 ? '70 cm (~2.3 ft)' : (setCount === 3 ? '108 cm (~3.5 ft)' : '72 cm (~2.4 ft)'), uniformSi: 0 },
          { id: 'classic', name: 'Classic (Popular)', span: setCount === 2 ? '102 cm (~3.3 ft)' : (setCount === 3 ? '156 cm (~5.1 ft)' : '102 cm (~3.3 ft)'), uniformSi: 1 },
          { id: 'statement', name: 'Statement', span: setCount === 2 ? '134 cm (~4.4 ft)' : (setCount === 3 ? '202 cm (~6.6 ft)' : '132 cm (~4.3 ft)'), uniformSi: 2 },
          { id: 'grand', name: 'Grand', span: setCount === 2 ? '195 cm (~6.4 ft)' : (setCount === 3 ? '296 cm (~9.7 ft)' : '195 cm (~6.4 ft)'), uniformSi: 3 }
        ];

    return { name: name, room: room, setCount: setCount, layout: layout, layoutLabel: layoutLabel, pieces: pieces, tiers: tiers };
  }

  function gallerySetTierPricing(spec, tierIdx, fi, hf, mat) {
    var tier = spec.tiers[Math.min(Math.max(0, tierIdx), spec.tiers.length - 1)];
    var total = 0, hfTotal = 0;
    var items = spec.pieces.map(function (piece, idx) {
      var o = AA.orientOf(piece);
      var sizes = sizesFor(piece, o);
      var rawSi = tier.piecesSi ? (tier.piecesSi[idx] || 0) : (tier.uniformSi || 0);
      var si = Math.min(rawSi, sizes.length - 1);
      if (mat === 'matte-paper') si = clampMatteSizeIndex(sizes, si);
      var sz = sizes[si] || sizes[0];
      var base = price(si, fi, piece, o, mat);
      var extra = handFinishedExtraFor(sz);
      var applied = hf ? extra : 0;
      total += base + applied;
      hfTotal += extra;
      return { piece: piece, orient: o, si: si, size: sz, price: base + applied, hfExtra: extra, role: (spec.layout === 'cluster' && idx === 0) ? 'Hero Anchor' : ('Piece ' + (idx + 1)) };
    });
    var sizeCounts = {};
    items.forEach(function (it) { sizeCounts[it.size.l] = (sizeCounts[it.size.l] || 0) + 1; });
    var summary = Object.keys(sizeCounts).map(function (lbl) { return sizeCounts[lbl] + ' × ' + lbl; }).join(' + ');
    return { tier: tier, items: items, total: total, hfTotal: hfTotal, summary: summary };
  }

  function galleryDisplayGrid(list) {
    return '<div class="gw-display-grid">' + list.map(function (p) {
      var spec = gallerySetSpec(p);
      var minP = fromPrice(p);
      return '<a class="gw-display-card gw-display-card--shop reveal" href="#/products/' + p.handle + '">' +
        '<span class="gw-display-card__media">' +
          '<img src="' + p.img + '" alt="' + esc(p.title) + '" loading="lazy" decoding="async">' +
          '<span class="gw-display-card__badge">Set of ' + spec.setCount + ' · ' + esc(spec.layoutLabel) + '</span>' +
        '</span>' +
        '<span class="gw-display-card__meta">' +
          '<span><b>' + esc(spec.name) + '</b><small>' + esc(spec.room) + '</small></span>' +
          '<span class="gw-display-card__price"><strong>From ' + money(minP) + '</strong><small>Shop set ' + I.arrow + '</small></span>' +
        '</span>' +
      '</a>';
    }).join('') + '</div>';
  }

  function openGalleryLightbox(p) {
    var modal = document.getElementById('modal');
    if (!modal || !p) return;
    var parts = p.title.split(' - ');
    modal.hidden = false;
    document.body.classList.add('is-locked');
    modal.innerHTML = '<div class="modal-backdrop" data-gw-close></div>' +
      '<div class="gw-lightbox" role="dialog" aria-modal="true" aria-label="' + esc(p.title) + '">' +
        '<img class="gw-lightbox__img" src="' + p.img + '" alt="' + esc(p.title) + '">' +
        '<div class="gw-lightbox__bar">' +
          '<div><b>' + esc(parts[0] || p.title) + '</b><span>' + esc(parts[1] || 'Gallery Wall Lookbook') + '</span></div>' +
          '<div style="display:flex;gap:10px;align-items:center">' +
            '<a class="btn btn--sm" href="#/pages/gallery-wall" data-gw-close>Create your gallery wall ' + I.arrow + '</a>' +
            '<button type="button" class="room-close" aria-label="Close" data-gw-close>' + I.close + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    function closeLb() {
      modal.hidden = true;
      modal.innerHTML = '';
      document.body.classList.remove('is-locked');
      document.removeEventListener('keydown', onEsc);
    }
    function onEsc(e) { if (e.key === 'Escape') closeLb(); }
    $$('[data-gw-close]', modal).forEach(function (el) { el.onclick = closeLb; });
    document.addEventListener('keydown', onEsc);
  }

  function productGrid(list, cls, eagerCount) {
    var ec = eagerCount || 0;
    return '<div class="product-grid ' + (cls || '') + '">' + list.map(function (p, i) { return productCard(p, { eager: i < ec }); }).join('') + '</div>';
  }

  /* ---------------------------------------------------------------- home */
  var heroActive = null;
  var heroRuntimeGray = {};
  var HERO_SEEN_KEY = 'aa_hero_seen';

  function isGrayscaleHeroArt(p) {
    if (!p || !p.img || p.isGallerySet) return true;
    if (heroRuntimeGray[p.img]) return true;
    var cat = (p.cat || '').toLowerCase();
    if (/black\s*&?\s*white|black-and-white|grayscale|greyscale|monochrome/.test(cat)) return true;
    var tags = (p.tags || []).map(function (t) { return String(t || '').toLowerCase(); });
    for (var i = 0; i < tags.length; i++) {
      if (/^(black-and-white|black_and_white|b&w|bw|grayscale|greyscale|monochrome)$/.test(tags[i]) ||
        /black-and-white|grayscale|greyscale|monochrome/.test(tags[i])) return true;
    }
    var meta = [p.handle || '', p.title || '', p.img || ''].join(' ').toLowerCase();
    if (/black-and-white|black-white|grayscale|greyscale|monochrome|single-ink-circle|charcoal-lines|\bb&w\b/.test(meta)) return true;
    return false;
  }

  function shuffleArray(arr) {
    var out = arr.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  function orientKey(p) {
    var o = AA && AA.orientOf ? AA.orientOf(p) : 'portrait';
    return o || 'portrait';
  }

  function macroStyleOf(p) {
    var tags = (p.tags || []).join(' ').toLowerCase();
    if (tags.indexOf('classical-indian') > -1) return 'classical';
    if (tags.indexOf('nature-series') > -1) return 'nature';
    if (tags.indexOf('neo-modern') > -1) return 'modern';
    return 'specialty';
  }

  function loadHeroSeen() {
    try {
      var raw = JSON.parse(sessionStorage.getItem(HERO_SEEN_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (e) { return []; }
  }

  function saveHeroSeen(ids) {
    try { sessionStorage.setItem(HERO_SEEN_KEY, JSON.stringify(ids.slice(-360))); } catch (e) {}
  }

  function eligibleHeroPool(excludeImgs) {
    var ex = excludeImgs || {};
    var uniqImg = {}, uniqHandle = {};
    return (S.products || []).filter(function (p) {
      if (isGrayscaleHeroArt(p)) return false;
      if (ex[p.img] || uniqImg[p.img] || uniqHandle[p.handle]) return false;
      uniqImg[p.img] = true;
      uniqHandle[p.handle] = true;
      return true;
    });
  }

  function selectBalancedHeroBatch(count, excludeImgs) {
    var pool = eligibleHeroPool(excludeImgs);
    if (!pool.length) return [];

    var seenList = loadHeroSeen();
    var seenMap = {};
    seenList.forEach(function (id) { seenMap[id] = true; });
    var unseen = pool.filter(function (p) { return !seenMap[p.id]; });
    if (unseen.length < Math.min(count, pool.length)) {
      seenList = [];
      seenMap = {};
      unseen = pool.slice();
    }

    // Group dynamically by every category present in the eligible catalogue
    var byCat = {};
    unseen.forEach(function (p) {
      var k = p.cat || (p.tags && p.tags[0]) || 'Collection';
      if (!byCat[k]) byCat[k] = [];
      byCat[k].push(p);
    });
    // Backfill empty categories from remaining eligible pool so category coverage stays wide
    pool.forEach(function (p) {
      var k = p.cat || (p.tags && p.tags[0]) || 'Collection';
      if (!byCat[k]) byCat[k] = [p];
    });

    // Interleave macro-styles (nature / classical / modern / specialty) for varied subjects & colours
    var byMacro = { nature: [], classical: [], modern: [], specialty: [] };
    shuffleArray(Object.keys(byCat)).forEach(function (catName) {
      byCat[catName] = shuffleArray(byCat[catName]);
      var rep = byCat[catName][0];
      var m = macroStyleOf(rep);
      byMacro[m].push(catName);
    });
    var orderedCats = [];
    var macroKeys = shuffleArray(['nature', 'classical', 'modern', 'specialty']);
    var more = true;
    while (more) {
      more = false;
      macroKeys.forEach(function (mk) {
        if (byMacro[mk].length) {
          orderedCats.push(byMacro[mk].shift());
          more = true;
        }
      });
    }

    var picks = [];
    var usedImg = Object.assign ? Object.assign({}, excludeImgs || {}) : {};
    if (!Object.assign && excludeImgs) {
      for (var ek in excludeImgs) if (Object.prototype.hasOwnProperty.call(excludeImgs, ek)) usedImg[ek] = true;
    }
    var targetOrients = ['portrait', 'landscape', 'square'];
    var pass = 0;

    while (picks.length < count && pass < 8) {
      var catsThisPass = pass === 0 ? orderedCats : shuffleArray(orderedCats);
      for (var ci = 0; ci < catsThisPass.length && picks.length < count; ci++) {
        var bucket = byCat[catsThisPass[ci]] || [];
        var wantOrient = targetOrients[(picks.length + pass) % targetOrients.length];
        var chosenIdx = -1;
        // Prefer unseen + target orientation
        for (var bi = 0; bi < bucket.length; bi++) {
          if (!usedImg[bucket[bi].img] && !seenMap[bucket[bi].id] && orientKey(bucket[bi]) === wantOrient) {
            chosenIdx = bi; break;
          }
        }
        // Fallback: unseen in this category
        if (chosenIdx === -1) {
          for (bi = 0; bi < bucket.length; bi++) {
            if (!usedImg[bucket[bi].img] && !seenMap[bucket[bi].id]) { chosenIdx = bi; break; }
          }
        }
        // Fallback: any unused in this category
        if (chosenIdx === -1) {
          for (bi = 0; bi < bucket.length; bi++) {
            if (!usedImg[bucket[bi].img]) { chosenIdx = bi; break; }
          }
        }
        if (chosenIdx > -1) {
          var item = bucket.splice(chosenIdx, 1)[0];
          usedImg[item.img] = true;
          picks.push(item);
          if (!seenMap[item.id]) { seenMap[item.id] = true; seenList.push(item.id); }
        }
      }
      pass++;
    }

    if (picks.length < count) {
      var rem = shuffleArray(pool);
      for (var ri = 0; ri < rem.length && picks.length < count; ri++) {
        if (!usedImg[rem[ri].img]) {
          usedImg[rem[ri].img] = true;
          picks.push(rem[ri]);
          if (!seenMap[rem[ri].id]) { seenMap[rem[ri].id] = true; seenList.push(rem[ri].id); }
        }
      }
    }

    saveHeroSeen(seenList);
    return picks;
  }

  function toHeroTileObj(p) {
    var colHandle = (p.tags && p.tags[0]) || 'all';
    var col = C[colHandle];
    return {
      id: p.id,
      t: (col && col.title) ? col.title.replace(' Canvas Artworks', '').replace(' Canvas Artwork', '') : p.cat,
      sub: p.title,
      to: '#/collections/' + colHandle,
      img: p.img
    };
  }

  function probeSlideColor(imgEl, prod) {
    if (!imgEl || !prod || heroRuntimeGray[prod.img] !== undefined) return;
    function inspect() {
      try {
        var c = document.createElement('canvas');
        c.width = 16; c.height = 16;
        var ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(imgEl, 0, 0, 16, 16);
        var d = ctx.getImageData(0, 0, 16, 16).data;
        var colorPx = 0;
        for (var i = 0; i < d.length; i += 4) {
          var maxC = Math.max(d[i], d[i + 1], d[i + 2]);
          var minC = Math.min(d[i], d[i + 1], d[i + 2]);
          if (maxC - minC > 16) colorPx++;
        }
        heroRuntimeGray[prod.img] = colorPx < 8;
      } catch (e) { heroRuntimeGray[prod.img] = false; }
    }
    if (imgEl.complete && imgEl.naturalWidth) inspect();
    else imgEl.addEventListener('load', inspect, { once: true });
  }

  function renderHero() {
    var showcase = selectBalancedHeroBatch(18);
    if (!showcase.length) showcase = eligibleHeroPool().slice(0, 6);
    var used = {};
    showcase.forEach(function (p) { used[p.img] = true; });

    var tileItems = selectBalancedHeroBatch(12, used);
    tileItems.forEach(function (p) { used[p.img] = true; });
    var tilePoolA = tileItems.filter(function (_, idx) { return idx % 2 === 0; }).map(toHeroTileObj);
    var tilePoolB = tileItems.filter(function (_, idx) { return idx % 2 === 1; }).map(toHeroTileObj);
    if (!tilePoolA.length) tilePoolA = [toHeroTileObj(showcase[1] || showcase[0])];
    if (!tilePoolB.length) tilePoolB = [toHeroTileObj(showcase[2] || showcase[0])];

    var avPicks = selectBalancedHeroBatch(2, used);
    var av1 = (avPicks[0] || showcase[1] || showcase[0]).img;
    var av2 = (avPicks[1] || showcase[2] || showcase[0]).img;

    heroActive = { showcase: showcase, tilePools: [tilePoolA, tilePoolB] };

    var showcaseSlides = showcase.map(function (p, i) {
      return '<div class="hg-art-slide' + (i === 0 ? ' is-on' : '') + '" data-motion="' + (i % 4) + '">' +
        '<img src="' + p.img + '" alt="' + esc(p.title) + '"' + (i === 0 ? ' loading="eager" fetchpriority="high"' : ' loading="lazy" decoding="async"') + '></div>';
    }).join('');
    var cards = [tilePoolA[0], tilePoolB[0]].map(function (t, ti) {
      return '<a class="hg-tile" data-hero-tile="' + ti + '" href="' + t.to + '">' +
        '<img src="' + t.img + '" alt="' + esc(t.t) + '" loading="eager" fetchpriority="high" decoding="async">' +
        '<span class="hg-tile-copy"><small>' + esc(t.sub) + '</small><b>' + esc(t.t) + I.arrow + '</b></span></a>';
    }).join('');
    var totalStr = String(showcase.length).padStart(2, '0');
    return '<section class="hero" aria-label="Featured">' +
      '<div class="hero-shell">' +
        '<div class="hero-copy">' +
          '<div class="hero-copy__top">' +
            '<p class="eyebrow">The Studio Exhibition</p>' +
            '<h1>Considered canvas <em>art for your walls.</em></h1>' +
            '<p class="hero-copy__lede">Museum-quality canvas prints and hand-finished editions for Indian homes — framed in solid wood or PVC Frames, and previewed true-to-size before you order.</p>' +
            '<div class="hero-ctas">' +
              '<a class="btn hero__pill" href="#/collections/best-sellers">Shop Best Sellers ' + I.arrow + '</a>' +
              '<a class="btn btn--outline hero__ghost" href="#/pages/gallery-wall">Build a Gallery Wall</a>' +
              '<a class="btn btn--outline hero__ghost hero__upload" href="#/pages/custom-design">' + I.camera + ' Upload Custom Art</a>' +
              '<a class="btn btn--outline hero__ghost hero__hand" href="#/collections/hand-finished-art">Hand Finished Art</a>' +
            '</div>' +
          '</div>' +
          '<div class="hero-foot">' +
            '<a class="hero__action" href="#/pages/gallery-wall">' +
              '<div class="negative-grid">' +
                '<div class="roundel" aria-hidden="true">' +
                  '<svg class="play" viewBox="0 0 24 24" fill="currentColor"><path d="m6 4 14 8-14 8V4Z"/></svg>' +
                  '<svg class="ring-svg" viewBox="0 0 100 100">' +
                    '<defs><path id="heroRingPath" d="M50,50 m-37,0 a37,37 0 1,1 74,0 a37,37 0 1,1 -74,0"/></defs>' +
                    '<text><textPath href="#heroRingPath">GALLERY WALLS • CURATED ART • </textPath></text>' +
                  '</svg>' +
                '</div>' +
                '<img src="' + av1 + '" class="avatar" alt="">' +
                '<img src="' + av2 + '" class="avatar" alt="">' +
              '</div>' +
              '<span class="hero-foot__note"><b>' + productsIn('all').length + '+ Curated Editions</b>Preview sets of 2–6 on your wall at true scale.</span>' +
            '</a>' +
          '</div>' +
        '</div>' +
        '<div class="hero-stage">' +
          '<a class="hero__pillar" id="hgVideo" href="#/products/' + showcase[0].handle + '">' +
            showcaseSlides +
            '<div class="hg-progress">' + showcase.map(function () { return '<i></i>'; }).join('') + '</div>' +
            '<span class="hg-reel-count" id="hgCount">01 / ' + totalStr + '</span>' +
            '<div class="hero__pillar-cap"><div><small id="hgCat">' + esc(showcase[0].cat) + '</small><b id="hgTitle">' + esc(showcase[0].title) + '</b></div>' +
              '<span class="hero__pillar-arrow" aria-hidden="true">' + I.arrow + '</span></div>' +
          '</a>' +
          cards +
        '</div>' +
      '</div>' +
    '</section>';
  }

  function initHero() {
    // Dynamic multi-collection aerial artwork showcase (non-B&W pool, staggered rotation)
    var stateHero = heroActive || { showcase: selectBalancedHeroBatch(18), tilePools: [[], []] };
    var showcase = stateHero.showcase;
    var box = document.getElementById('hgVideo');
    var artSlides = $$('.hg-art-slide', box);
    var bars = $$('.hg-progress i', box);
    var title = document.getElementById('hgTitle');
    var cat = document.getElementById('hgCat');
    var count = document.getElementById('hgCount');
    var aIdx = 0, aTimer = null, DURATION = 7500;

    artSlides.forEach(function (el, idx) {
      var img = el.querySelector('img');
      if (img && showcase[idx]) probeSlideColor(img, showcase[idx]);
    });

    function setBar(n) {
      bars.forEach(function (b, i) {
        b.className = i < n ? 'is-done' : (i === n ? 'is-live' : '');
        if (i === n) {
          b.style.animation = 'none';
          void b.offsetWidth;
          b.style.animation = 'hgbar ' + (DURATION / 1000) + 's linear forwards';
        } else { b.style.animation = 'none'; }
      });
    }

    function refreshBatchAndContinue() {
      var curExclude = {};
      showcase.forEach(function (p) { curExclude[p.img] = true; });
      var nextBatch = selectBalancedHeroBatch(showcase.length, curExclude);
      if (!nextBatch.length) return showArt(0);
      showcase = nextBatch;
      heroActive.showcase = showcase;
      artSlides.forEach(function (el, i) {
        el.classList.remove('is-on', 'is-leaving');
        var img = el.querySelector('img');
        if (img && showcase[i]) {
          img.src = showcase[i].img;
          img.alt = showcase[i].title;
          probeSlideColor(img, showcase[i]);
        }
      });
      showArt(0);
    }

    function showArt(n) {
      if (n >= showcase.length) {
        return refreshBatchAndContinue();
      }
      var prev = aIdx;
      aIdx = n;
      // Skip if runtime canvas detection flagged image as grayscale
      var guard = 0;
      while (guard < showcase.length && heroRuntimeGray[showcase[aIdx].img]) {
        aIdx = (aIdx + 1) % showcase.length;
        guard++;
      }
      artSlides.forEach(function (el, i) {
        el.classList.remove('is-on', 'is-leaving');
        if (i === aIdx) { void el.offsetWidth; el.classList.add('is-on'); }
        else if (i === prev && prev !== aIdx) el.classList.add('is-leaving');
      });
      var item = showcase[aIdx];
      if (box) box.setAttribute('href', '#/products/' + item.handle);
      if (title) title.textContent = item.title;
      if (cat) cat.textContent = item.cat;
      if (count) count.textContent = String(aIdx + 1).padStart(2, '0') + ' / ' + String(showcase.length).padStart(2, '0');
      setBar(aIdx);
      clearTimeout(aTimer);
      aTimer = setTimeout(function () { showArt(aIdx + 1); }, DURATION);
    }

    if (box && artSlides.length) {
      showArt(0);
      after(function () { clearTimeout(aTimer); });
    }

    // Rotate the two side hero tiles across collections cleanly over time
    var tileIdx = [0, 0];
    function rotateTile(ti) {
      var el = document.querySelector('[data-hero-tile="' + ti + '"]');
      var pool = (stateHero.tilePools && stateHero.tilePools[ti]) || [];
      if (!el || pool.length < 2) return;
      tileIdx[ti] = (tileIdx[ti] + 1) % pool.length;
      if (tileIdx[ti] === 0) {
        var used = {};
        showcase.forEach(function (p) { used[p.img] = true; });
        var fresh = selectBalancedHeroBatch(6, used).map(toHeroTileObj);
        if (fresh.length) { pool = fresh; stateHero.tilePools[ti] = fresh; }
      }
      var next = pool[tileIdx[ti]];
      if (!next) return;
      var pre = new Image();
      pre.onload = function () {
        var img = el.querySelector('img');
        var sub = el.querySelector('.hg-tile-copy small');
        var b = el.querySelector('.hg-tile-copy b');
        if (img) { img.src = next.img; img.alt = next.t; }
        el.setAttribute('href', next.to);
        if (sub) sub.textContent = next.sub;
        if (b) b.innerHTML = esc(next.t) + I.arrow;
      };
      pre.src = next.img;
    }
    var tTimerA = setInterval(function () { rotateTile(0); }, 9500);
    var tTimerB = setInterval(function () { rotateTile(1); }, 13500);
    after(function () { clearInterval(tTimerA); clearInterval(tTimerB); });
  }

  function makeAudible(v) {
    $$('video[data-reel]').forEach(function (x) {
      if (x !== v) {
        x.muted = true;
        var card = x.closest('.reel-card');
        if (card) {
          card.classList.remove('is-sound');
          var b = card.querySelector('.reel-sound');
          if (b) b.innerHTML = I.mute;
        }
      }
    });
    var hero = document.querySelector('#hgVideo video');
    if (hero && hero !== v) { hero.muted = true; hero.dataset.audible = '0'; var hs = document.getElementById('hgSound'); if (hs) hs.innerHTML = I.mute; }
    if (v) { v.muted = false; v.dataset.audible = '1'; }
  }

  function renderReels() {
    return '<section class="section reels-section" aria-label="Instagram reels">' +
      '<div class="wrap"><div class="section-head"><div><p class="eyebrow">From Instagram</p>' +
        '<h2>Inside the studio, <em>in motion.</em></h2><p>Framing, packing and the occasional wall that comes together in one afternoon.</p></div>' +
        '<a class="link-arrow" href="' + S.instagram + '" target="_blank" rel="noopener">@atelierahuja ' + I.arrow + '</a></div>' +
      '<div class="reel-grid" id="reelGrid">' + S.reels.map(function (r, i) {
        return '<article class="reel-card" data-reel-card="' + i + '">' +
          '<video src="' + r.src + '" poster="' + r.cover + '" muted loop playsinline preload="none" data-reel="' + i + '"></video>' +
          '<div class="reel-top"><span>' + String(i + 1).padStart(2, '0') + ' / 0' + S.reels.length + '</span>' +
            '<button class="reel-sound" data-sound="' + i + '" aria-label="Turn sound on">' + I.mute + '</button></div>' +
          '<div class="reel-copy"><b>' + esc(r.title) + '</b><div class="reel-actions">' +
            '<a href="' + r.to + '">Shop this look</a>' +
            '<a href="' + r.ig + '" target="_blank" rel="noopener">Instagram</a></div></div>' +
        '</article>';
      }).join('') + '</div></div></section>';
  }

  function initReels() {
    var cards = $$('.reel-card');
    if (!cards.length) return;
    var videos = cards.map(function (c) { return c.querySelector('video'); });
    function pauseAll() { videos.forEach(function (v) { v.pause(); }); }
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          var v = e.target.querySelector('video');
          if (!v) return;
          if (e.isIntersecting) {
            if (v.preload === 'none') { v.preload = 'auto'; v.load(); }
            v.play().catch(function () {});
            e.target.classList.add('is-playing');
          } else {
            v.pause();
            e.target.classList.remove('is-playing');
            v.muted = true;
            var b = e.target.querySelector('.reel-sound');
            if (b) b.innerHTML = I.mute;
          }
        });
      }, { threshold: .55 });
      cards.forEach(function (c) { io.observe(c); });
      after(function () { io.disconnect(); pauseAll(); });
    } else {
      videos.forEach(function (v) { v.play().catch(function () {}); });
    }
    $$('[data-sound]').forEach(function (b) {
      b.onclick = function (e) {
        e.preventDefault(); e.stopPropagation();
        var card = b.closest('.reel-card');
        var v = card.querySelector('video');
        var on = v.muted;
        if (on) { makeAudible(v); card.classList.add('is-sound'); b.innerHTML = I.sound; }
        else { v.muted = true; card.classList.remove('is-sound'); b.innerHTML = I.mute; }
        b.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
      };
    });
  }

  function renderHome() {
    var best = productsIn('best-sellers').slice(0, 8);
    var categories = S.homeCategories.map(function (h) {
      var c = C[h]; if (!c) return '';
      var n = countIn(h);
      return '<a class="category-card reveal" href="#/collections/' + h + '"><img src="' + c.image + '" alt="' + esc(c.title) + '" loading="lazy"><span>' + esc(c.title.replace(' Canvas Artworks', '').replace(' Canvas Artwork', '')) + '<small>' + n + ' pieces</small></span></a>';
    }).join('');
    var rooms = S.homeRooms.map(function (h) {
      var c = C[h]; if (!c) return '';
      return '<a class="room-card reveal" href="#/collections/' + h + '"><span class="room-card__media"><img src="' + c.image + '" alt="' + esc(c.title) + '" loading="lazy"></span><b>' + esc(c.title.replace(' & Hallway', '').replace(' & Study', '')) + '</b><small>' + countIn(h) + ' pieces</small></a>';
    }).join('');
    var nature = productsIn('nature-series').slice(0, 4);
    var pichwai = productsIn('pichwai-art').slice(0, 4);
    var gallery = productsIn('gallery-walls-artworks').slice(0, 4);
    var abstract = productsIn('abstract-art').slice(0, 4);

    app.innerHTML = renderHero() +
      '<section class="section"><div class="wrap">' +
        '<div class="section-head"><div><p class="eyebrow">Explore by style</p><h2>Featured art <em>categories.</em></h2><p>Ten ways into the catalogue — from quiet botanicals to painted mythology.</p></div><a class="link-arrow" href="#/collections">All collections ' + I.arrow + '</a></div>' +
        '<div class="category-grid">' + categories + '</div></div></section>' +
      '<section class="section section--tight section--alt"><div class="wrap">' +
        '<div class="section-head"><div><p class="eyebrow">Explore by room</p><h2>Art for the way <br><em>a room works.</em></h2></div><a class="link-arrow" href="#/collections">Shop by room ' + I.arrow + '</a></div>' +
        '<div class="room-grid">' + rooms + '</div></div></section>' +
      '<section class="section"><div class="wrap">' +
        '<div class="section-head"><div><p class="eyebrow">Most loved</p><h2>Best sellers, <em>quietly.</em></h2><p>The pieces our clients keep coming back to — sized, framed and ready to live with.</p></div><a class="link-arrow" href="#/collections/best-sellers">Shop best sellers ' + I.arrow + '</a></div>' +
        productGrid(best) + '</div></section>' +
      '<section class="section section--tight section--alt"><div class="wrap">' +
        '<div class="section-head"><div><p class="eyebrow">Nature Series</p><h2>Landscapes &amp; <em>botanicals.</em></h2><p>Horizons, florals and quiet natural studies printed on 380 GSM museum canvas.</p></div><a class="link-arrow" href="#/collections/nature-series">Explore Nature ' + I.arrow + '</a></div>' +
        productGrid(nature) + '</div></section>' +
      '<section class="section"><div class="wrap">' +
        '<div class="section-head"><div><p class="eyebrow">Classical Indian</p><h2>Pichwai, <em>in detail.</em></h2><p>Lotus ponds, Shrinathji and a palette that has been refined for four hundred years.</p></div><a class="link-arrow" href="#/collections/pichwai-art">Explore Pichwai ' + I.arrow + '</a></div>' +
        productGrid(pichwai) + '</div></section>' +
      '<section class="section section--tight section--alt"><div class="wrap">' +
        '<div class="section-head"><div><p class="eyebrow">Neo Modern</p><h2>Abstract in <em>every expression.</em></h2></div><a class="link-arrow" href="#/collections/abstract-art">Explore abstract ' + I.arrow + '</a></div>' +
        productGrid(abstract) + '</div></section>' +
      '<section class="section"><div class="wrap">' +
        '<div class="section-head"><div><p class="eyebrow">Planned to scale</p><h2>The Gallery Wall <em>display.</em></h2><p>Sets that already know how to talk to each other. Browse styled rooms below, then build your own arrangement at true scale.</p></div><a class="link-arrow" href="#/collections/gallery-walls-artworks">View all ' + productsIn('gallery-walls-artworks').length + ' looks ' + I.arrow + '</a></div>' +
        galleryDisplayGrid(gallery, true) +
        '<p style="margin-top:8px;display:flex;gap:10px;flex-wrap:wrap"><a class="btn" href="#/pages/gallery-wall">Create your gallery wall ' + I.arrow + '</a><a class="btn btn--outline" href="#/pages/custom-design">Frame your own photo ' + I.arrow + '</a></p></div></section>' +
      renderReels();

    initHero();
    initReels();
    initReveal(app);
  }

  function pageHome() {
    renderHome();
    setMeta('Canvas Wall Art Online in India', S.description);
  }

  /* ---------------------------------------------------------------- collections index */
  function renderCollectionsIndex() {
    var groups = ['nature-series', 'classical-indian', 'neo-modern'];
    var edits = ['gallery-walls-artworks', 'vastu-artworks', 'black-and-white', 'cartoon-fun', 'reproduction-art', 'renaissance-of-shekhawati', 'religious-art', 'hand-finished-art', 'best-sellers', 'all'];
    app.innerHTML = '<div class="wrap"><div class="page-head"><p class="eyebrow">The catalogue</p><h1>Shop by <em>collection.</em></h1>' +
      '<p class="lede">Forty-five ways in, and every piece can belong to more than one. Start with a feeling, a room or a direction.</p></div>' +
      '<div class="shop-by-grid">' + groups.map(function (h) {
        var c = C[h];
        return '<a class="shop-by-card" href="#/collections/' + h + '"><img src="' + c.image + '" alt="' + esc(c.title) + '" loading="lazy"><div><small>' + countIn(h) + ' pieces</small><b>' + esc(c.title) + '</b></div></a>';
      }).join('') + '<a class="shop-by-card shop-by-card--text" href="#/pages/gallery-wall"><div><p class="eyebrow" style="color:rgba(247,242,233,.5)">Plan it</p><h3>Gallery Walls,<br>made easy.</h3></div><span class="link-arrow" style="color:var(--bg)">Build yours ' + I.arrow + '</span></a></div>' +
      '<div class="section-head" style="margin-top:clamp(40px,6vw,74px)"><div><p class="eyebrow">Curated edits</p><h2>Smaller, <em>sharper</em> selections.</h2></div></div>' +
      '<div class="shop-by-grid">' + edits.map(function (h) {
        var c = C[h];
        return '<a class="shop-by-card" href="#/collections/' + h + '"><img src="' + c.image + '" alt="' + esc(c.title) + '" loading="lazy"><div><small>' + countIn(h) + ' pieces</small><b>' + esc(c.title) + '</b></div></a>';
      }).join('') + '</div>' +
      '<div class="section-head" style="margin-top:clamp(40px,6vw,74px)"><div><p class="eyebrow">By room</p><h2>Where will it <em>live?</em></h2></div></div>' +
      '<div class="chips" style="padding-bottom:60px">' + S.homeRooms.map(function (h) { var c = C[h]; return '<a class="chip" href="#/collections/' + h + '">' + esc(c.title) + ' <span style="opacity:.5">' + countIn(h) + '</span></a>'; }).join('') + '</div>' +
      '</div>';
    initReveal(app);
    setMeta('Shop by Collection', 'Every Ahuja Atelier Art collection — nature, classical Indian, neo modern, Vastu, gallery walls and room edits.');
  }

  /* ---------------------------------------------------------------- collection */
  function pageCollection(handle) {
    var col = C[handle];
    if (!col) return notFound();
    var base = productsIn(handle);
    if (handle === 'gallery-walls-artworks') {
      var countMap = { 2: 0, 3: 0, 4: 0, 5: 0 };
      base.forEach(function (gp) {
        var c = gallerySetSpec(gp).setCount;
        countMap[c] = (countMap[c] || 0) + 1;
      });
      var filterSet = 0;
      function renderGwCol() {
        var shown = filterSet ? base.filter(function (gp) { return gallerySetSpec(gp).setCount === filterSet; }) : base;
        var chipsHTML = '<div class="chips gw-col-chips" id="gwColFilter">' +
          '<button type="button" class="chip' + (filterSet === 0 ? ' is-on' : '') + '" data-gw-filter="0">All Sets (' + base.length + ')</button>' +
          [2, 3, 4, 5].filter(function (n) { return countMap[n] > 0; }).map(function (n) {
            return '<button type="button" class="chip' + (filterSet === n ? ' is-on' : '') + '" data-gw-filter="' + n + '">Set of ' + n + ' (' + countMap[n] + ')</button>';
          }).join('') +
        '</div>';
        app.innerHTML = '<div class="wrap">' +
          '<nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Home</a><span>/</span><a href="#/collections">Collections</a><span>/</span><span>' + esc(col.title) + '</span></nav>' +
          '<header class="collection-hero">' +
            '<div><p class="eyebrow">Curated Gallery Wall Sets</p>' +
              '<h1>' + esc(col.title) + '</h1><p>' + esc(col.blurb) + ' Pick any curated set below to choose sizes, Matte Paper or 380 GSM Canvas, Hand Finished Art, and frames — or build your own arrangement at true scale.</p>' +
              '<div class="gw-hero-actions">' +
                '<a class="btn" href="#/pages/gallery-wall">Create custom gallery wall ' + I.arrow + '</a>' +
                '<a class="btn btn--outline" href="#/blogs/news/planning-a-gallery-wall">Gallery wall guide</a>' +
              '</div>' +
              '<div class="collection-hero__meta"><span><b>' + base.length + '</b> shoppable sets</span><span>Sets of <b>2–5 pieces</b></span><span>Up to <b>36 × 48 in</b> &amp; Hand Finished</span></div></div>' +
            '<div class="collection-hero__media"><img src="' + col.image + '" alt="' + esc(col.title) + '"></div>' +
          '</header>' +
          chipsHTML +
          '<div class="collection-toolbar"><span class="count">' + shown.length + ' curated sets · Click any set to configure &amp; order</span>' +
            '<a class="link-arrow" href="#/pages/gallery-wall">Build custom set ' + I.arrow + '</a></div>' +
          galleryDisplayGrid(shown) +
          '<section class="gw-cta-band">' +
            '<div><p class="eyebrow">Interactive Wall Builder</p><h2>Want to swap pieces? <em>Build your own set.</em></h2>' +
              '<p>Pick any 2 to 6 artworks from our gallery, choose Portrait, Horizontal or Square sizing, compare frames and preview the full arrangement above a 210 cm sofa.</p></div>' +
            '<a class="btn" href="#/pages/gallery-wall">Create your gallery wall ' + I.arrow + '</a>' +
          '</section>' +
          '<div id="colFaq"></div>' +
        '</div>';
        $$('[data-gw-filter]', app).forEach(function (btn) {
          btn.onclick = function () { filterSet = +btn.dataset.gwFilter; renderGwCol(); };
        });
        initReveal(app);
        document.getElementById('colFaq').innerHTML = renderColFaq(handle);
        bindFaqClicks(document.getElementById('colFaq'));
      }
      renderGwCol();
      setMeta(col.title, col.blurb);
      return;
    }
    var list = base.slice();
    var rendered = 0, loading = false, step = 12, sort = 'featured';
    var title = col.title;
    var children = S.collections.filter(function (c) { return c.parent === handle; });
    var siblingHandle = col.parent || handle;
    var siblings = S.collections.filter(function (c) { return (col.parent ? c.parent === col.parent : c.parent === handle); });

    var chips = '';
    if (children.length) {
      chips = '<a class="chip" href="#/collections/' + handle + '">All ' + esc(title.replace(' Art', '')) + '</a>' +
        children.map(function (c) { return '<a class="chip" href="#/collections/' + c.handle + '">' + esc(c.title) + '</a>'; }).join('');
    } else if (col.parent || col.kind === 'theme') {
      chips = '<a class="chip" href="#/collections/' + siblingHandle + '">All ' + esc(C[siblingHandle].title) + '</a>' +
        siblings.filter(function (c) { return c.handle !== handle; }).map(function (c) { return '<a class="chip" href="#/collections/' + c.handle + '">' + esc(c.title) + '</a>'; }).join('');
    }

    app.innerHTML = '<div class="wrap">' +
      '<nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Home</a><span>/</span><a href="#/collections">Collections</a><span>/</span><span>' + esc(title) + '</span></nav>' +
      '<header class="collection-hero">' +
        '<div><p class="eyebrow">' + esc(col.kind === 'room' ? 'Shop by room' : col.kind === 'edit' ? 'Curated edit' : 'Collection') + '</p>' +
          '<h1>' + esc(title) + '</h1><p>' + esc(col.blurb) + '</p>' +
          '<div class="collection-hero__meta"><span><b>' + base.length + '</b> artworks</span><span>Dispatch in <b>' + (handle === 'hand-finished-art' ? '10–15 days' : '5–7 days') + '</b></span><span>From <b>' + money(fromPrice()) + '</b></span></div></div>' +
        '<div class="collection-hero__media"><img src="' + col.image + '" alt="' + esc(title) + '" loading="eager" fetchpriority="high"></div>' +
      '</header>' +
      (chips ? '<div class="chips">' + chips + '</div>' : '') +
      '<div class="collection-toolbar"><span class="count" id="colCount">' + base.length + ' artworks</span>' +
        '<label class="sort">Sort <select id="sortSel" aria-label="Sort products">' +
          '<option value="featured">Featured</option><option value="newest">Newest</option>' +
          '<option value="title">A – Z</option></select></label></div>' +
      '<div class="product-grid" id="colGrid"></div>' +
      '<div class="load-sentinel" id="colSentinel"><span>Scroll for more</span></div>' +
      '<div id="colFaq"></div>' +
    '</div>';

    var grid = document.getElementById('colGrid');
    var sentinel = document.getElementById('colSentinel');
    var countEl = document.getElementById('colCount');

    if (!base.length) {
      sentinel.style.display = 'none';
      grid.insertAdjacentHTML('afterend',
        '<div class="empty-state" style="margin-bottom:44px">' +
          '<h2>' + (handle === 'ready-to-ship' ? 'No pieces ready to ship right now.' : (handle === 'hand-finished-art' ? 'Hand finished artworks curated to order.' : 'No artworks in this collection yet.')) + '</h2>' +
          '<p>' + (handle === 'ready-to-ship'
            ? 'Every studio artwork is currently made to order and dispatched in 5–7 working days.'
            : (handle === 'hand-finished-art'
              ? 'Studio hand-finished originals and textured editions are coming soon — message us on WhatsApp for bespoke commissions.'
              : 'Explore our other curated collections or build your own gallery wall.')) + '</p>' +
          (handle === 'hand-finished-art'
            ? '<a class="btn btn--wa" href="' + wa('Hi Ahuja Atelier Art, I am interested in Hand Finished Art.') + '" target="_blank" rel="noopener">Inquire on WhatsApp</a><a class="btn btn--outline" href="#/collections/all">Browse Shop All</a>'
            : '<a class="btn" href="#/collections/all">Browse Shop All</a>') +
        '</div>');
      document.getElementById('colFaq').innerHTML = renderColFaq(handle);
      bindFaqClicks(document.getElementById('colFaq'));
      setMeta(title, col.blurb);
      return;
    }

    function sortList() {
      if (sort === 'newest') list.sort(function (a, b) { return b.id - a.id; });
      else if (sort === 'title') list.sort(function (a, b) { return a.title.localeCompare(b.title); });
      else list = base.slice();
    }

    function more() {
      if (loading || rendered >= list.length) return;
      loading = true;
      var isInitial = rendered === 0;
      var slice = list.slice(rendered, rendered + step);
      grid.insertAdjacentHTML('beforeend', slice.map(function (p, i) {
        return productCard(p, { eager: isInitial && i < 4 });
      }).join(''));
      rendered += slice.length;
      initReveal(grid);
      if (rendered < list.length) {
        sentinel.innerHTML = '<span class="spinner"></span>';
      } else {
        sentinel.innerHTML = '<span>You have seen all ' + list.length + ' pieces</span>';
      }
      loading = false;
      syncWishButtons();
    }

    function onScroll() {
      if (rendered >= list.length) return;
      if (!sentinel || !sentinel.isConnected) return;
      var rect = sentinel.getBoundingClientRect();
      if (rect.top < window.innerHeight + 700) more();
    }

    sortList();
    more();
    countEl.textContent = list.length + ' artworks';

    var sel = document.getElementById('sortSel');
    sel.onchange = function () {
      sort = this.value;
      sortList();
      var existing = Object.create(null);
      $$('.p-card[data-id]', grid).forEach(function (card) {
        existing[card.getAttribute('data-id')] = card;
      });
      var targetCount = Math.max(rendered, Math.min(step, list.length));
      var frag = document.createDocumentFragment();
      var hasNew = false;
      for (var i = 0; i < targetCount; i++) {
        var prod = list[i];
        var cachedCard = existing[String(prod.id)];
        if (cachedCard) {
          cachedCard.classList.add('is-in');
          frag.appendChild(cachedCard);
        } else {
          var tmp = document.createElement('div');
          tmp.innerHTML = productCard(prod, { eager: i < 4 });
          if (tmp.firstElementChild) frag.appendChild(tmp.firstElementChild);
          hasNew = true;
        }
      }
      grid.innerHTML = '';
      grid.appendChild(frag);
      rendered = targetCount;
      if (hasNew) initReveal(grid);
      else bindImageHandlers(grid);
      sentinel.innerHTML = rendered < list.length ? '<span class="spinner"></span>' : '<span>You have seen all ' + list.length + ' pieces</span>';
      countEl.textContent = list.length + ' artworks';
      syncWishButtons();
    };

    var io = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(function (entries) { if (entries[0].isIntersecting) more(); }, { rootMargin: '800px 0px' });
      io.observe(sentinel);
      after(function () { io.disconnect(); });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    after(function () { window.removeEventListener('scroll', onScroll); });
    onScroll();

    // FAQ text is rendered from the source data (never from the handle) — fixed.
    document.getElementById('colFaq').innerHTML = renderColFaq(handle);
    bindFaqClicks(document.getElementById('colFaq'));

    setMeta(title, col.blurb);
  }

  function renderColFaq(handle) {
    var col = C[handle] || { title: 'this collection' };
    var name = col.title.replace(' Canvas Artworks', '').replace(' Canvas Artwork', '');
    var faqs = [
      { q: 'How long will my ' + name + ' artwork take to arrive?', a: 'Every piece is printed and framed to order. Standard dispatch is 5–7 working days, followed by 3–6 days in transit across India. Ready To Ship pieces leave within 48 hours.' },
      { q: 'What sizes can I order?', a: 'Sizes match the shape of each artwork. Portrait pieces come in 12 × 18, 18 × 24, 24 × 36, 36 × 48, 36 × 60 and 48 × 60 inches; landscape in 18 × 12, 24 × 18, 36 × 24, 48 × 36, 60 × 36 and 60 × 48 inches; square in 16 × 16, 20 × 20, 24 × 24 and 36 × 36. Custom sizes are quoted individually — message us with your wall dimensions.' },
      { q: 'Which frame should I choose?', a: 'Choose Rolled Canvas, Gallery Wrap, Box Frame or Floating Frame (in Black, White, Brown or Beachwood), or Solid Wood Frame. Use View in room on any product page to preview each finish at true scale before ordering.' },
      { q: 'Can I see it on my wall first?', a: 'Yes. Every product page has a true-to-size View in room preview and a Try in your room camera overlay. On the Gallery Wall page you can preview a whole set against a ten-foot wall.' }
    ];
    return '<section class="col-faq"><div><p class="eyebrow">Good to know</p><h2>' + esc(name) + ', <em>answered.</em></h2>' +
      '<p class="lede">Everything about sizing, frames and delivery for this collection.</p>' +
      '<p style="margin-top:18px"><a class="btn btn--outline btn--sm" href="' + wa('Hi Ahuja Atelier Art, I have a question about ' + name + '.') + '" target="_blank" rel="noopener">Ask on WhatsApp</a></p></div>' +
      '<div class="faq-list">' + faqs.map(function (f) {
        return '<details><summary><span>' + esc(f.q) + '</span></summary><p>' + esc(f.a) + '</p></details>';
      }).join('') + '</div></section>';
  }

  function bindFaqClicks(scope) {
    // native <details> handles it; close siblings for a calmer read
    $$('details', scope).forEach(function (d) {
      d.addEventListener('toggle', function () {
        if (d.open) $$('details', scope).forEach(function (o) { if (o !== d) o.open = false; });
      });
    });
  }

  function syncWishButtons() {
    $$('[data-wish]').forEach(function (b) {
      var on = wish.indexOf(+b.dataset.wish) > -1;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-label', on ? 'Remove from wishlist' : 'Save to wishlist');
      var lbl = b.querySelector('.wish-label');
      if (lbl) lbl.textContent = on ? 'Saved in wishlist' : 'Save to wishlist';
    });
  }

  /* ------------------------------------------------ curated gallery set PDP */
  function pageGallerySet(p) {
    var spec = gallerySetSpec(p);
    var ti = 1, fi = 'box-black', handFinished = false, material = 'canvas', view = 'look';
    var checkedPin = '';
    try { checkedPin = localStorage.getItem('aa_pincode') || ''; } catch (e) {}

    function renderLiveWallStage(pricing) {
      var cells = pricing.items.map(function (it, idx) {
        var aspect = (it.size ? (it.size.w + ' / ' + it.size.h) : '3 / 4');
        var cls = 'gw-set-wall__item' + (spec.layout === 'cluster' && idx === 0 ? ' is-hero' : '');
        return '<div class="' + cls + '">' +
          AA.frameHTML(it.piece.img, fi, { aspect: aspect, widthIn: it.size.w, pxPerIn: 4.5, alt: it.piece.title }) +
        '</div>';
      }).join('');
      return '<div class="gw-set-wall gw-set-wall--' + spec.layout + ' gw-set-wall--n' + spec.setCount + '">' + cells + '</div>';
    }

    function paint() {
      if (material === 'matte-paper') handFinished = false;
      if (isFrameDisabledForMaterial(fi, material)) fi = fallbackFrameForMaterial(fi, material);
      var pricing = gallerySetTierPricing(spec, ti, fi, handFinished, material);
      var f = frameById(fi);
      var saved = wish.indexOf(p.id) > -1;
      var otherSets = productsIn('gallery-walls-artworks').filter(function (x) { return x.id !== p.id; }).slice(0, 4);
      var leadItem = pricing.items[0] || { piece: spec.pieces[0], size: { l: '24 × 36 in' }, hfExtra: 3600 };

      var stageHTML = '';
      var isPadded = view !== 'look';
      if (view === 'look') {
        stageHTML = '<img class="pdp-preview-img" src="' + p.img + '" alt="' + esc(p.title) + '">';
      } else if (view === 'frames') {
        stageHTML = renderLiveWallStage(pricing);
      } else if (view.indexOf('piece-') === 0) {
        var pIdx = +view.slice(6);
        var selIt = pricing.items[pIdx] || leadItem;
        stageHTML = AA.frameHTML(selIt.piece.img, fi, { className: 'frame--pdp', aspect: selIt.size.w + ' / ' + selIt.size.h, alt: selIt.piece.title, eager: true });
      }

      var thumbsHTML = '<div class="pdp-thumbs">' +
        '<button type="button" class="pdp-thumb' + (view === 'look' ? ' is-on' : '') + '" data-gw-stage="look" title="Room lookbook"><img src="' + p.img + '" alt=""><span>In room</span></button>' +
        '<button type="button" class="pdp-thumb' + (view === 'frames' ? ' is-on' : '') + '" data-gw-stage="frames" title="Live framed wall"><img src="' + leadItem.piece.img + '" alt="" style="box-shadow:inset 0 0 0 4px ' + esc(f.c || '#1b1815') + '"><span>Live set</span></button>' +
        pricing.items.map(function (it, idx) {
          return '<button type="button" class="pdp-thumb' + (view === 'piece-' + idx ? ' is-on' : '') + '" data-gw-stage="piece-' + idx + '" title="' + esc(it.piece.title) + '"><img src="' + it.piece.img + '" alt=""><span>#' + (idx + 1) + '</span></button>';
        }).join('') +
      '</div>';

      var tierChips = spec.tiers.map(function (tr, i) {
        var tp = gallerySetTierPricing(spec, i, fi, handFinished, material);
        return '<button type="button" class="size-chip' + (i === ti ? ' is-on' : '') + '" data-gws-tier="' + i + '">' +
          '<span class="size-chip__top"><b>' + esc(tr.name) + '</b></span>' +
          '<small>' + esc(tp.summary) + ' · ' + money(tp.total) + '</small>' +
        '</button>';
      }).join('');

      var includedHTML = '<div class="gw-included">' +
        '<div class="opt-label"><span>Artworks Included in Set (' + spec.setCount + ')</span><a href="#/pages/gallery-wall">Customise pieces</a></div>' +
        '<div class="gw-included__list">' + pricing.items.map(function (it, idx) {
          return '<button type="button" class="gw-included__item' + (view === 'piece-' + idx ? ' is-on' : '') + '" data-gw-stage="piece-' + idx + '">' +
            '<img src="' + it.piece.img + '" alt="' + esc(it.piece.title) + '">' +
            '<span><b>' + esc(it.piece.title) + '</b><small>' + esc(it.role) + ' · ' + esc(it.size.l) + '</small></span>' +
          '</button>';
        }).join('') + '</div>' +
      '</div>';

      app.innerHTML = '<div class="wrap">' +
        '<nav class="crumbs"><a href="#/">Home</a><span>/</span><a href="#/collections/gallery-walls-artworks">Gallery Walls</a><span>/</span><span>' + esc(spec.name) + '</span></nav>' +
        '<div class="pdp">' +
          '<div class="pdp-media">' +
            '<div class="pdp-stage' + (isPadded ? ' pdp-stage--padded' : '') + '" id="pdpStage">' + stageHTML + stageRoomBarHTML('viewRoom', 'viewAr') + '</div>' +
            thumbsHTML +
          '</div>' +
          '<div class="pdp-info">' +
            '<p class="eyebrow">Curated Gallery Wall · Set of ' + spec.setCount + ' · ' + esc(spec.room) + '</p>' +
            '<h1>' + esc(spec.name) + '</h1>' +
            '<div class="pdp-price"><span class="money">' + money(pricing.total) + '</span><span class="stock">Complete set of ' + spec.setCount + ' · Wall span ~' + esc(pricing.tier.span) + ' · ' + (handFinished ? '10–15 days' : '5–7 days') + '</span></div>' +
            '<p class="pdp-note">A pre-paired ' + spec.setCount + '-piece collection balanced for ' + esc(spec.room.toLowerCase()) + ' walls (' + esc(pricing.summary) + '). Choose your scale, material, and frame — ready to unbox and hang together.</p>' +
            '<div class="opt-block"><div class="opt-label"><span>1. Set scale &amp; wall span <span style="letter-spacing:0;text-transform:none;color:var(--muted);font-weight:400;margin-left:6px">' + esc(pricing.summary) + '</span></span><a href="#sizeGuide" id="sizeGuideLink">Size guide</a></div>' +
              '<div class="size-opts gw-tier-opts">' + tierChips + '</div></div>' +
            printAndFinishStepsHTML(2, 3, leadItem.size, handFinished, pricing.hfTotal, { material: material }) +
            '<div class="opt-block"><div class="opt-label">4. Choose your frame <a href="#frameGuide" id="frameGuideLink">Frame guide</a></div>' +
              AA.framePickerHTML(fi, function (g) {
                var altTotal = gallerySetTierPricing(spec, ti, g.id, handFinished, material).total;
                var baseFi = material === 'matte-paper' ? 'box-black' : 'wrap';
                var baseTotal = gallerySetTierPricing(spec, ti, baseFi, handFinished, material).total;
                var diff = altTotal - baseTotal;
                return diff === 0 ? 'Included' : (diff < 0 ? '−' + money(-diff) : '+' + money(diff));
              }, framePickerOptsFor(material)) +
              '<p class="frame-desc">' + esc(frameDescFor(f, material)) + '</p></div>' +
            includedHTML +
            '<div class="pdp-actions">' +
              '<button class="btn" id="addBtn">Add set to cart · ' + money(pricing.total) + '</button>' +
              '<button class="btn btn--outline" data-wish="' + p.id + '" aria-label="' + (saved ? 'Remove from wishlist' : 'Save to wishlist') + '">' + I.heart + ' <span class="wish-label">' + (saved ? 'Saved in wishlist' : 'Save set') + '</span></button>' +
              '<button type="button" class="btn btn--wa btn--wide" id="pdpWaBtn">' + I.wa + '<span>Order complete set on WhatsApp</span></button>' +
            '</div>' +
            readBeforeOrderHTML(spec.name + ' (Set of ' + spec.setCount + ')') +
            deliveryCheckHTML(checkedPin, handFinished, spec.name) +
            '<div class="trust"><div>' + I.truck + 'Free insured delivery</div><div>' + I.frame + 'Set of ' + spec.setCount + ' matched</div><div>' + I.shield + 'Print inspection check</div></div>' +
          '</div>' +
        '</div>' +
        frameShowcaseSection(leadItem.piece, fi, material) +
        sizeGuide(leadItem.piece, leadItem.si, leadItem.orient) +
        '<div class="related"><div class="section-head"><div><p class="eyebrow">Curated Display</p><h2>More <em>Gallery Wall sets.</em></h2></div><a class="link-arrow" href="#/collections/gallery-walls-artworks">View all ' + productsIn('gallery-walls-artworks').length + ' sets ' + I.arrow + '</a></div>' + galleryDisplayGrid(otherSets) + '</div>' +
      '</div>';

      $$('[data-gw-stage]', app).forEach(function (b) {
        b.onclick = function () { view = b.dataset.gwStage; paint(); };
      });
      $$('[data-gws-tier]', app).forEach(function (b) {
        b.onclick = function () { ti = +b.dataset.gwsTier; paint(); };
      });
      $$('[data-mat]', app).forEach(function (b) {
        b.onclick = function () {
          material = b.dataset.mat;
          if (material === 'matte-paper') handFinished = false;
          if (isFrameDisabledForMaterial(fi, material)) fi = fallbackFrameForMaterial(fi, material);
          paint();
        };
      });
      $$('[data-chf]', app).forEach(function (b) {
        b.onclick = function () {
          if (material === 'matte-paper') { handFinished = false; return; }
          handFinished = b.dataset.chf === '1';
          paint();
        };
      });
      AA.bindFramePicker(app, function () { return fi; }, function (nextId) {
        if (isFrameDisabledForMaterial(nextId, material)) return;
        fi = nextId;
        if (view === 'look') view = 'frames';
        paint();
      });
      bindFrameShowcase(app, function () { return material; }, function (nextId) {
        fi = nextId;
        view = 'frames';
        paint();
        toast('Selected ' + frameById(fi).n);
      });
      bindDeliveryCheck(app, function () { return handFinished; }, function (pin) { checkedPin = pin; });
      document.getElementById('addBtn').onclick = function () {
        pricing.items.forEach(function (it) {
          addToCart(it.piece.id, it.si, fi, 1, it.orient, handFinished, material);
        });
        toast(spec.name + ' (Set of ' + spec.setCount + ') added to cart');
      };
      document.getElementById('pdpWaBtn').onclick = function () {
        var matName = materialLabel(material);
        var matDetail = material === 'matte-paper' ? 'Matte Paper (210 GSM)' : 'Canvas (380 GSM Museum Quality Print)';
        var finishTxt = handFinished ? (matDetail + ' + Hand Finished Art (+' + money(pricing.hfTotal) + ')') : matDetail;
        placeWhatsAppOrder({
          channel: 'gallery_set',
          notes: 'Set of ' + spec.setCount + ' · ' + pricing.tier.name + ' · Material: ' + matName + (handFinished ? ' · Hand Finished Art' : ''),
          baseMessage: 'Hi Ahuja Atelier Art, I would like the curated gallery wall set:\n' + spec.name + ' (Set of ' + spec.setCount + ')\nScale: ' + pricing.tier.name + ' (' + pricing.summary + ')\nMaterial & Finish: ' + finishTxt + '\nFrame: ' + f.n + '\nIncluded artworks: ' + pricing.items.map(function (it) { return it.piece.title + ' (' + it.size.l + ')'; }).join(', ') + '\nTotal: ' + money(pricing.total),
          items: pricing.items.map(function (it) {
            return {
              productId: it.piece.id,
              productHandle: it.piece.handle,
              productTitle: it.piece.title + ' [' + spec.name + ']',
              productImage: it.piece.img,
              orientation: it.orient,
              sizeLabel: it.size.l,
              frameId: f.id,
              frameName: f.n + (material === 'matte-paper' ? ' · Matte Paper' : '') + (handFinished ? ' · Hand Finished' : ''),
              quantity: 1,
              unitPriceInr: it.price
            };
          })
        });
      };
      $$('[data-wish]', app).forEach(function (b) {
        b.onclick = function () {
          var id = +b.dataset.wish;
          var idx = wish.indexOf(id);
          if (idx > -1) wish.splice(idx, 1); else wish.push(id);
          saveWish();
          syncWishButtons();
          toast(idx > -1 ? 'Removed from wishlist' : 'Saved set to wishlist');
        };
      });
      document.getElementById('viewRoom').onclick = function () {
        var ro = openRoomMatteOpts(material);
        AA.openRoom({ items: spec.pieces, title: spec.name + ' · set of ' + spec.setCount }, { size: leadItem.si, frame: fi, wall: spec.setCount >= 4 ? 420 : 380, orient: leadItem.orient, mode: 'room', disabledGroups: ro.disabledGroups, disabledWoodStyles: ro.disabledWoodStyles });
      };
      document.getElementById('viewAr').onclick = function () {
        var ro = openRoomMatteOpts(material);
        AA.openRoom({ items: spec.pieces, title: spec.name + ' · set of ' + spec.setCount }, { size: leadItem.si, frame: fi, wall: spec.setCount >= 4 ? 420 : 380, orient: leadItem.orient, mode: 'ar', disabledGroups: ro.disabledGroups, disabledWoodStyles: ro.disabledWoodStyles });
      };
      initReveal(app);
      syncWishButtons();
    }

    paint();
    setMeta(spec.name + ' (Set of ' + spec.setCount + ')', 'Shop the curated ' + spec.name + ' gallery wall set of ' + spec.setCount + ' at true scale with Matte Paper or 380 GSM Canvas.');
  }

  /* ---------------------------------------------------------------- product */
  function pageProduct(handle) {
    var p = productByHandle(handle);
    if (!p) return notFound();
    recordRecentlyViewed(p.id);
    if (p.isGallerySet) return pageGallerySet(p);
    var si = 1, fi = (p.images && p.images.wrap ? 'wrap' : 'box-black'), qty = 1, view = fi, handFinished = false, material = 'canvas';
    var checkedPin = '';
    try { checkedPin = localStorage.getItem('aa_pincode') || ''; } catch (e) {}

    function paint() {
      var oi = AA.orientOf(p);
      var sizes = sizesFor(p, oi);
      if (si >= sizes.length) si = 0;
      if (material === 'matte-paper') {
        handFinished = false;
        si = clampMatteSizeIndex(sizes, si);
      }
      if (isFrameDisabledForMaterial(fi, material)) {
        fi = fallbackFrameForMaterial(fi, material);
        view = fi;
      }
      var size = sizes[si], f = frameById(fi);
      var hfExtra = handFinishedExtraFor(size);
      var appliedExtra = handFinished ? hfExtra : 0;
      var line = price(si, fi, p, oi, material) + appliedExtra;
      var related = S.products.filter(function (x) { return x.id !== p.id && x.cat === p.cat; }).slice(0, 4);
      var saved = wish.indexOf(p.id) > -1;

      var isGallerySet = !!p.isGallerySet;
      var extrasMap = {edge:'Canvas edge / corner detail', room:'In room', size:'Size guide'};
      var isExtraView = isGallerySet || !!(extrasMap[view] && p.images && p.images[view]);
      var viewF = frameById(view);
      var isPrerenderedFrame = !isExtraView && !!(p.images && viewF.group !== 'floating' && viewF.id !== 'wood-floating' && viewF.imgKey && p.images[viewF.imgKey]);
      var isPadded = !isExtraView && !isPrerenderedFrame;
      var stageHTML = isGallerySet
        ? '<img class="pdp-preview-img" src="' + p.img + '" alt="' + esc(p.title) + '">'
        : (isExtraView
          ? '<img class="pdp-preview-img" src="' + p.images[view] + '" alt="' + esc(p.title) + '">'
          : AA.frameHTML(p.img, fi, { className: 'frame--pdp', alt: p.title, eager: true, images: p.images }));

      app.innerHTML = '<div class="wrap">' +
        '<nav class="crumbs"><a href="#/">Home</a><span>/</span><a href="#/collections/all">Shop All</a><span>/</span><a href="#/collections/' + (p.tags[0] || 'all') + '">' + esc(C[p.tags[0]] ? C[p.tags[0]].title : p.cat) + '</a><span>/</span><span>' + esc(p.title) + '</span></nav>' +
        '<div class="pdp">' +
          '<div class="pdp-media' + (isGallerySet ? ' pdp-media--single' : '') + '">' +
            '<div class="pdp-stage' + (isPadded ? ' pdp-stage--padded' : '') + '" id="pdpStage">' + stageHTML + stageRoomBarHTML('viewRoom', 'viewAr') + '</div>' +
            (isGallerySet ? '' : '<div class="pdp-thumbs">' + (function(){
              var items = [], rolledItem = '';
              S.frames.forEach(function (fr) {
                var thumbImg = (p.images && p.images[fr.id]) || p.img;
                if (!p.images || p.images[fr.id] || fr.id === 'rolled') {
                  var bw = fr.id === 'rolled' ? 2 : (fr.id === 'wrap' ? 4 : 5);
                  var style = (p.images && p.images[fr.id]) ? '' : ' style="box-shadow:inset 0 0 0 ' + bw + 'px ' + fr.c + '"';
                  var fid = fr.id === 'black' ? 'box-black' : (fr.id === 'light' ? 'box-brown' : (fr.id === 'gold' ? 'box-teak' : (fr.id === 'wood' ? 'wood-box' : fr.id)));
                  var isThumbDis = isFrameDisabledForMaterial(fid, material);
                  var btn = '<button class="pdp-thumb' + (view === fid ? ' is-on' : '') + (isThumbDis ? ' is-disabled' : '') + '" data-thumb="' + fid + '"' + (isThumbDis ? ' disabled aria-disabled="true"' : '') + ' title="' + esc(fr.n) + (isThumbDis ? ' (Canvas only)' : '') + '" aria-label="' + esc(fr.n) + '"><img src="' + thumbImg + '" alt=""' + style + '><span>' + esc(fr.short) + '</span></button>';
                  if (fr.id === 'rolled') rolledItem = btn; else items.push(btn);
                  if (fr.id === 'gold') {
                    items.push('<button class="pdp-thumb' + (view === 'box-white' || view === 'floating-white' ? ' is-on' : '') + '" data-thumb="box-white" title="White Frame" aria-label="White Frame"><img src="' + p.img + '" alt="" style="box-shadow:inset 0 0 0 5px #f6f3ec,inset 0 0 0 6px rgba(30,23,16,.28)"><span>White</span></button>');
                    var isMountDis = isFrameDisabledForMaterial('mount', material);
                    items.push('<button class="pdp-thumb' + (view === 'mount' ? ' is-on' : '') + (isMountDis ? ' is-disabled' : '') + '" data-thumb="mount"' + (isMountDis ? ' disabled aria-disabled="true"' : '') + ' title="Black Frame with Mount' + (isMountDis ? ' (Matte Paper only)' : '') + '" aria-label="Black Frame with Mount"><img src="' + p.img + '" alt="" style="padding:3px;background:#f8f5ef;box-shadow:inset 0 0 0 3px #161414"><span>Black + Mount</span></button>');
                  }
                }
              });
              var extras = [
                {key:'edge', label:'Canvas edge'},
                {key:'room', label:'In room'},
                {key:'size', label:'Size guide'}
              ];
              extras.forEach(function(ex){
                if (p.images && p.images[ex.key]) {
                  items.push('<button class="pdp-thumb pdp-thumb--preview' + (view === ex.key ? ' is-on' : '') + '" data-preview="' + ex.key + '" title="' + esc(ex.label) + '" aria-label="' + esc(ex.label) + '"><img src="' + p.images[ex.key] + '" alt=""><span>' + esc(ex.label) + '</span></button>');
                }
              });
              if (rolledItem) items.push(rolledItem);
              return items.join('');
            })() + '</div>') +
          '</div>' +
          '<div class="pdp-info">' +
            '<p class="eyebrow">' + esc(p.cat) + ' · ' + esc(p.code === 'V' ? 'Vastu edit' : 'Ahuja Atelier') + '</p>' +
            '<h1 class="pdp-title">' + esc(p.title) + '</h1>' +
            '<p class="pdp-sub">' + esc(orientName(oi)) + ' · ' + esc(size.l) + (handFinished ? ' · Hand Finished Art' : '') + ' · ' + esc(f.n) + ' · ' + (material === 'matte-paper' ? 'matte paper' : '380 GSM canvas') + '</p>' +
            '<div class="pdp-price">' + money(line) + '<small>' + (fi === 'rolled' ? 'incl. delivery · shipped rolled' : 'incl. frame &amp; delivery') + '</small></div>' +
            '<p class="pdp-note">' + (handFinished ? 'Hand-finished in 10–15 working days across India · Free insured delivery' : esc(S.dispatchNote)) + '</p>' +
            '<div class="opt-block"><div class="opt-label">1. Canvas size <span style="letter-spacing:0;text-transform:none;color:var(--muted);font-weight:400">' + (material === 'matte-paper' ? 'Up to 36 × 48 in on Matte Paper' : esc(orientName(oi)) + ' · matched to artwork') + '</span> <a href="#sizeGuide" id="sizeGuideLink">Size guide</a></div>' +
              '<div class="size-opts">' + sizes.map(function (s, i) {
                var dis = material === 'matte-paper' && !isMattePaperSize(s);
                var sPrice = price(i, fi, p, oi, material) + (handFinished ? handFinishedExtraFor(s) : 0);
                return sizeChipHTML(s, i, i === si, sPrice, { disabled: dis });
              }).join('') + '</div></div>' +
            printAndFinishStepsHTML(2, 3, size, handFinished, hfExtra, { material: material }) +
            '<div class="opt-block"><div class="opt-label">4. Choose your frame <a href="#frameGuide" id="frameGuideLink">Frame guide</a></div>' +
              AA.framePickerHTML(fi, function (g) { return frameDelta(g, si, p, oi, material); }, framePickerOptsFor(material)) +
              '<p class="frame-desc">' + esc(frameDescFor(f, material)) + '</p></div>' +
            '<div class="qty-row"><div class="qty"><button id="qMinus" aria-label="Decrease quantity">−</button><span id="qVal">' + qty + '</span><button id="qPlus" aria-label="Increase quantity">+</button></div>' +
              '<span class="stock">' + (handFinished ? 'Hand finished in 10–15 days' : 'Made to order · 5–7 days') + '</span></div>' +
            '<div class="pdp-actions">' +
              '<button type="button" class="btn" id="addCart">Add to cart · ' + money(line * qty) + '</button>' +
              '<button type="button" class="btn btn--outline pdp-wish-btn' + (saved ? ' is-on' : '') + '" id="pdpWishBtn" data-wish="' + p.id + '" aria-label="' + (saved ? 'Remove from wishlist' : 'Save to wishlist') + '">' + I.heart + '<span class="wish-label">' + (saved ? 'Saved in wishlist' : 'Save to wishlist') + '</span></button>' +
              '<button type="button" class="btn btn--wa btn--wide" id="pdpWaBtn">Order on WhatsApp</button>' +
            '</div>' +
            readBeforeOrderHTML(p.title) +
            deliveryCheckHTML(checkedPin, handFinished, p.title) +
            '<div class="trust"><div>' + I.truck + 'Free insured delivery</div><div>' + I.frame + 'Framed or rolled</div><div>' + I.shield + 'Damage replacement</div></div>' +
            '<div class="accordion">' +
              '<details open><summary>Details</summary><div class="acc-body"><p>' + esc(p.title) + ' is printed on ' + (material === 'matte-paper' ? 'high-grade matte fine-art paper' : '380 GSM museum canvas') + ' with pigment inks' + (fi === 'rolled' ? ' and shipped rolled in a rigid tube, unstretched.' : (material === 'matte-paper' ? ' and mounted cleanly in ' + esc(f.n) + '.' : ', stretched by hand over a solid-wood stretcher' + (f.id === 'wrap' ? ' with no outer frame.' : ' and framed in ' + esc(f.n) + '.'))) + ' The image is ' + p.w + ' × ' + p.h + ' px (' + esc(orientName(oi)) + ') in the studio file and only offered in matching ' + esc(orientName(oi).toLowerCase()) + ' proportions.</p><p>Colours are checked by eye before dispatch. Slight variation between screens and print is normal.</p></div></details>' +
              '<details><summary>Materials &amp; care</summary><div class="acc-body"><p>' + (material === 'matte-paper' ? 'Matte fine-art paper' : '380 GSM museum canvas') + ' and pigment inks' + (fi === 'rolled' ? ', shipped rolled in a protective tube.' : (f.tier === 'wood' ? ', with a solid-wood frame.' : ((f.group === 'mount' || f.tier === 'box' || f.tier === 'floating' || f.tier === 'pu') ? ', with a PVC Frame' + (f.group === 'mount' ? ' and bevelled mount.' : '.') : ', stretched over a solid-wood stretcher.'))) + ' Dust gently with a dry, soft cloth. Keep out of direct sunlight and away from damp walls. Do not use water or cleaning sprays on the print or frame.</p>' + (fi === 'rolled' ? '<p>Rolled canvas needs stretching or framing before it can be hung.</p>' : '') + '</div></details>' +
              '<details><summary>Shipping &amp; returns</summary><div class="acc-body"><p>' + esc(S.freeShippingNote) + '. Dispatch in 5–7 working days; delivery in 3–6 days after dispatch. Report transit damage within 48 hours with an unboxing video and photos.</p><p><a href="#/policies/shipping-policy" style="text-decoration:underline">Read the full policy</a></p></div></details>' +
              '<details><summary>Custom sizes &amp; commissions</summary><div class="acc-body"><p>Need a different size, a photo canvas or a set for a whole room? Try our <a href="#/pages/custom-design" style="text-decoration:underline">Custom Canvas Studio</a> or message us on WhatsApp with the wall dimensions.</p></div></details>' +
            '</div>' +
            '<div class="pdp-share">' +
              '<button onclick="navigator.clipboard&&navigator.clipboard.writeText(location.href);window.AA&&AA.toast(\'Link copied\')">Share</button>' +
              '<a href="' + S.instagram + '" target="_blank" rel="noopener">Instagram</a></div>' +
          '</div>' +
        '</div>' +
        frameShowcaseSection(p, fi, material) +
        sizeGuide(p, si, oi) +
        '<div class="related"><div class="section-head"><div><p class="eyebrow">You may also like</p><h2>More from <em>' + esc(p.cat) + '.</em></h2></div><a class="link-arrow" href="#/collections/' + (p.tags[0] || 'all') + '">See the collection ' + I.arrow + '</a></div>' + productGrid(related) + '</div>' +
      '</div>';

      // bind
      $$('[data-size]', app).forEach(function (b) {
        b.onclick = function () {
          var nextSi = +b.dataset.size;
          var curSizes = sizesFor(p, AA.orientOf(p));
          if (material === 'matte-paper' && !isMattePaperSize(curSizes[nextSi])) return;
          si = nextSi;
          paint();
        };
      });
      $$('[data-mat]', app).forEach(function (b) {
        b.onclick = function () {
          material = b.dataset.mat;
          if (material === 'matte-paper') {
            handFinished = false;
            var curSizes = sizesFor(p, AA.orientOf(p));
            var clamped = clampMatteSizeIndex(curSizes, si);
            var frameSwitched = isFrameDisabledForMaterial(fi, material);
            if (frameSwitched) {
              fi = fallbackFrameForMaterial(fi, material);
              view = fi;
            }
            if (frameSwitched) toast('Switched frame — Gallery Wrap, Floating & Rolled are Canvas only');
            else if (clamped !== si) toast('Matte Paper available up to 36 × 48 in (Print Only)');
            si = clamped;
          } else if (isFrameDisabledForMaterial(fi, material)) {
            fi = fallbackFrameForMaterial(fi, material);
            view = fi;
            toast('Switched to Gallery Wrap — Black Frame with Mount is Matte Paper only');
          }
          paint();
        };
      });
      $$('[data-chf]', app).forEach(function (b) {
        b.onclick = function () {
          if (material === 'matte-paper') { handFinished = false; return; }
          handFinished = b.dataset.chf === '1';
          paint();
        };
      });
      AA.bindFramePicker(app, function () { return fi; }, function (nextId) {
        if (isFrameDisabledForMaterial(nextId, material)) return;
        fi = nextId; view = nextId; paint();
      });
      $$('[data-thumb]', app).forEach(function (b) {
        b.onclick = function () {
          if (b.disabled || isFrameDisabledForMaterial(b.dataset.thumb, material)) return;
          fi = b.dataset.thumb; view = fi; paint();
        };
      });
      $$('[data-preview]', app).forEach(function (b) { b.onclick = function () { view = b.dataset.preview; paint(); }; });
      bindFrameShowcase(app, function () { return material; }, function (nextId) {
        fi = nextId;
        view = nextId;
        paint();
        toast('Selected ' + frameById(fi).n);
      });
      document.getElementById('qMinus').onclick = function () { qty = Math.max(1, qty - 1); paint(); };
      document.getElementById('qPlus').onclick = function () { qty = Math.min(9, qty + 1); paint(); };
      bindDeliveryCheck(app, function () { return handFinished; }, function (pin) { checkedPin = pin; });
      document.getElementById('addCart').onclick = function () {
        addToCart(p.id, si, fi, qty, oi, handFinished, material);
        toast('Added to cart — ' + p.title);
      };
      document.getElementById('pdpWaBtn').onclick = function () {
        var matName = materialLabel(material);
        var matDetail = material === 'matte-paper' ? 'Matte Paper' : 'Canvas (Museum Quality Print)';
        var finishTxt = handFinished ? (matDetail + ' + Hand Finished Art (+' + money(hfExtra) + ')') : matDetail;
        var msg = 'Hi Ahuja Atelier Art, I would like to order:\n' + p.title + '\nFormat: ' + orientName(oi) + '\nSize: ' + size.l + '\nMaterial: ' + matDetail + '\nFinish: ' + finishTxt + '\nFrame: ' + f.n + '\nQuantity: ' + qty + '\nPrice: ' + money(line * qty) + '\n' + S.site + '/#/products/' + p.handle;
        placeWhatsAppOrder({
          channel: 'whatsapp',
          notes: 'Material: ' + matName + (handFinished ? (' · Hand Finished Art (+₹' + hfExtra + ')') : ''),
          baseMessage: msg,
          items: [{
            productId: p.id,
            productHandle: p.handle,
            productTitle: p.title + (material === 'matte-paper' ? ' · Matte Paper' : '') + (handFinished ? ' · Hand Finished' : ''),
            productImage: p.img,
            orientation: oi,
            sizeLabel: size.l,
            frameId: fi,
            frameName: f.n + (material === 'matte-paper' ? ' · Matte Paper' : '') + (handFinished ? ' · Hand Finished' : ''),
            quantity: qty,
            unitPriceInr: line
          }]
        });
      };
      document.getElementById('viewRoom').onclick = function () { var ro = openRoomMatteOpts(material); AA.openRoom(p, { size: si, frame: fi, mode: 'room', disabledGroups: ro.disabledGroups, disabledWoodStyles: ro.disabledWoodStyles }); };
      document.getElementById('viewAr').onclick = function () { var ro = openRoomMatteOpts(material); AA.openRoom(p, { size: si, frame: fi, mode: 'ar', disabledGroups: ro.disabledGroups, disabledWoodStyles: ro.disabledWoodStyles }); };
      initReveal(app);
      syncWishButtons();
    }

    paint();
    var prodImg = (p.images && (p.images.wrap || p.images.black)) || p.img;
    var prodDesc = p.title + ' — ' + p.cat + ' canvas artwork by Ahuja Atelier Art. From ' + money(fromPrice(p)) + '.';
    var baseSite = (S.site || 'https://ahujaatelierart.com').replace(/\/$/, '');
    var absImg = /^https?:\/\//i.test(prodImg) ? prodImg : baseSite + '/' + String(prodImg || '').replace(/^\//, '');
    setMeta(p.title, prodDesc, {
      image: absImg,
      schema: {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: p.title,
        image: absImg,
        description: prodDesc,
        category: p.cat,
        brand: { '@type': 'Brand', name: S.brand || 'Ahuja Atelier Art' },
        offers: {
          '@type': 'Offer',
          priceCurrency: 'INR',
          price: String(fromPrice(p)),
          availability: 'https://schema.org/InStock',
          url: baseSite + '/#/products/' + p.handle
        }
      }
    });
  }



  function openStudioModal(boxClass, title, bodyHTML) {
    var modal = document.getElementById('modal');
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add('is-locked');
    modal.innerHTML = '<div class="modal-backdrop" data-close></div>' +
      '<div class="' + boxClass + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
        '<div class="fg-lightbox__head"><b>' + esc(title) + '</b><button type="button" class="room-close" data-close aria-label="Close">' + I.close + '</button></div>' +
        '<div class="fg-lightbox__body">' + bodyHTML + '</div>' +
      '</div>';
    function close() {
      modal.hidden = true;
      modal.innerHTML = '';
      document.body.classList.remove('is-locked');
      document.removeEventListener('keydown', onEsc);
    }
    function onEsc(e) { if (e.key === 'Escape') close(); }
    $$('[data-close]', modal).forEach(function (el) { el.onclick = close; });
    $$('[data-close-nav]', modal).forEach(function (el) { el.onclick = close; });
    document.addEventListener('keydown', onEsc);
  }

  function openFrameDetailModal(imgSrc, title) {
    if (!imgSrc) return;
    openStudioModal('fg-lightbox', title, '<img src="' + esc(imgSrc) + '" alt="' + esc(title) + '">');
  }

  function openMaterialGuideModal() {
    var cards = '<div class="mat-guide">' +
      '<div class="mat-guide__grid">' +
        '<div class="mat-guide__card">' +
          '<img src="assets/journal/material-matte-paper.jpg" alt="Matte Paper fine art print">' +
          '<h3>Matte Paper</h3>' +
          '<p>Fine-art matte paper with crisp colour depth and a reflection-free finish — a refined entry print without compromising quality.</p>' +
          '<ul>' +
            '<li>Vivid pigment print on smooth glare-free paper</li>' +
            '<li>Available up to <strong>36 × 48 in</strong> (or 36 × 36 in square)</li>' +
            '<li><strong>Print Only</strong> — Hand Finished, Gallery Wrap, Floating &amp; Rolled are Canvas only</li>' +
            '<li>Ideal framed behind sleek Box Frame or Solid Wood Box Frame</li>' +
          '</ul>' +
        '</div>' +
        '<div class="mat-guide__card">' +
          '<img src="assets/journal/material-canvas.jpg" alt="380 GSM Museum Quality Canvas">' +
          '<h3>Canvas <span>Museum Quality · Included</span></h3>' +
          '<p>380 GSM museum-grade matte cotton canvas printed with 100% genuine OEM pigment inks for rich depth and gallery longevity.</p>' +
          '<ul>' +
            '<li>Heavy woven cotton texture with anti-glare matte coating</li>' +
            '<li>Available in <strong>all sizes</strong> up to 60 × 48 in</li>' +
            '<li>Supports optional <strong>Hand Finished Art</strong> hand-painted touch</li>' +
            '<li>Available as Gallery Wrap, Rolled Canvas, Box, Floating &amp; Solid Wood Frame</li>' +
          '</ul>' +
        '</div>' +
      '</div>' +
      '<div class="mat-guide__foot"><a class="link-arrow" href="#/blogs/news/material-quality-guide" data-close-nav>Read The Complete Buying Guide ' + I.arrow + '</a></div>' +
    '</div>';
    openStudioModal('fg-lightbox fg-lightbox--wide', 'Material Guide · Paper vs Canvas', cards);
  }

  var DEFAULT_FRAME_CONSTRUCTION = [
    {
      t: 'Paper Frame Back',
      img: 'assets/journal/frame-back-paper.jpg',
      d: '210 GSM Matte Paper inside Box Frame or Solid Wood Box Frame with sealed rigid backing & dual metal keyhole hangers.'
    },
    {
      t: 'Canvas Frame Back',
      img: 'assets/journal/frame-back-canvas.jpg',
      d: 'Stretched 380 GSM cotton canvas fitted cleanly inside outer wood or Box moulding with mitered corners & dual keyhole hangers.'
    },
    {
      t: 'Gallery Wrap Back',
      img: 'assets/journal/frame-back-wrap.jpg',
      d: '380 GSM canvas neatly miter-folded over pale wood stretcher bars with twin keyhole brackets — frameless and ready to hang.'
    }
  ];

  function frameConstructionGridHTML(items, withZoom) {
    var list = (items && items.length) ? items : DEFAULT_FRAME_CONSTRUCTION;
    return '<h3 class="bg-subhead">Frame Construction Details</h3><div class="bg-const-grid">' + list.map(function (c) {
      return '<article class="bg-const-card">' +
        (c.img ? '<div class="bg-const-card__media">' +
          '<img src="' + esc(c.img) + '" alt="' + esc(c.t) + '" loading="lazy">' +
          (withZoom ? '<span class="fg-zoom" data-fg-zoom="' + esc(c.img) + '" data-fg-title="' + esc(c.t) + '" title="View larger">Zoom</span>' : '') +
        '</div>' : '') +
        '<div class="bg-const-card__cap"><b>' + esc(c.t) + '</b><p>' + esc(c.d) + '</p></div>' +
      '</article>';
    }).join('') + '</div>';
  }

  function frameShowcaseSection(p, fi, material) {
    var active = frameById(fi);
    var isMattePaper = material === 'matte-paper';
    var woodSub = [
      { id: 'wood-floating', label: 'Floater', tag: 'Brazilianwood', img: 'assets/frames/solid-floating-brazilianwood.jpg?v=2', swatchCls: '', swatchBg: 'assets/frames/wood-swatch.jpg' },
      { id: 'wood-box', label: 'Box Frame', tag: 'Brazilianwood', img: 'assets/frames/solid-box-brazilianwood.jpg', swatchCls: '', swatchBg: 'assets/frames/wood-swatch.jpg' }
    ];
    var floatingSub = [
      { id: 'floating-black', label: 'Black', img: 'assets/frames/floating-black.jpg?v=2', swatchCls: '', swatchBg: 'assets/frames/floating-black-swatch.jpg' },
      { id: 'floating-brown', label: 'Brown', img: 'assets/frames/floating-brown.jpg?v=4', swatchCls: '', swatchBg: 'assets/frames/floating-brown-swatch.jpg' },
      { id: 'floating-teak',  label: 'Beachwood',  img: 'assets/frames/floating-teak.jpg?v=2',  swatchCls: '', swatchBg: 'assets/frames/floating-beachwood-swatch.jpg' },
      { id: 'floating-white', label: 'White', img: 'assets/frames/floating-white.jpg', swatchCls: 'swatch--white', swatchBg: 'assets/frames/floating-white-swatch.jpg' }
    ];
    var boxSub = [
      { id: 'box-black', label: 'Black', img: 'assets/frames/box-black.jpg', swatchCls: '', swatchBg: 'assets/frames/black-swatch.jpg' },
      { id: 'box-brown', label: 'Brown', img: 'assets/frames/box-brown.jpg?v=3', swatchCls: '', swatchBg: 'assets/frames/light-swatch.jpg' },
      { id: 'box-teak',  label: 'Beachwood',  img: 'assets/frames/box-teak.jpg', swatchCls: '', swatchBg: 'assets/frames/gold-swatch.jpg' },
      { id: 'box-white', label: 'White', img: 'assets/frames/box-white.jpg', swatchCls: 'swatch--white', swatchBg: 'assets/frames/floating-white-swatch.jpg' }
    ];

    function swHTML(item) {
      var cls = item.swatchCls ? 'swatch ' + item.swatchCls : 'swatch';
      var st = item.swatchBg ? ' style="background-image:url(\'' + item.swatchBg + '\')"' : '';
      return '<i class="' + cls + '"' + st + '></i>';
    }

    var woodCol = '<div class="fg-col fg-col--wood">' +
      '<div class="fg-col__head"><span>01 · Solid Wood Frame</span><small>' + (isMattePaper ? 'Brazilianwood · Box Frame only on Matte Paper' : 'Brazilianwood · Floater &amp; Box Frame') + '</small></div>' +
      '<div class="fg-subgrid fg-subgrid--2">' + woodSub.map(function (c) {
        var isOn = active.id === c.id;
        var dis = isFrameDisabledForMaterial(c.id, material);
        return '<button type="button" class="fg-sub' + (isOn ? ' is-on' : '') + (dis ? ' is-disabled' : '') + '" data-fg-select="' + c.id + '"' + (dis ? ' disabled aria-disabled="true" title="Canvas only"' : '') + '>' +
          '<span class="fg-sub__media">' +
            '<img src="' + esc(c.img) + '" alt="Solid Wood · ' + esc(c.label) + '" loading="lazy">' +
            '<span class="fg-zoom" data-fg-zoom="' + esc(c.img) + '" data-fg-title="Solid Wood · ' + esc(c.label) + ' (' + esc(c.tag) + ')" title="View larger">Zoom</span>' +
          '</span>' +
          '<span class="fg-sub__cap">' + swHTML(c) + '<b>' + esc(c.label) + (dis ? ' <small style="font-weight:400;color:var(--muted)">(Canvas)</small>' : '') + '</b></span>' +
        '</button>';
      }).join('') + '</div>' +
    '</div>';

    var floatingCol = '<div class="fg-col">' +
      '<div class="fg-col__head"><span>02 · Floating Frame</span><small>' + (isMattePaper ? 'Canvas only · Not available on Matte Paper' : '4 colours · Architectural shadow gap') + '</small></div>' +
      '<div class="fg-subgrid">' + floatingSub.map(function (c) {
        var isOn = active.id === c.id;
        var dis = isFrameDisabledForMaterial(c.id, material);
        return '<button type="button" class="fg-sub' + (isOn ? ' is-on' : '') + (dis ? ' is-disabled' : '') + '" data-fg-select="' + c.id + '"' + (dis ? ' disabled aria-disabled="true" title="Canvas only"' : '') + '>' +
          '<span class="fg-sub__media">' +
            '<img src="' + esc(c.img) + '" alt="Floating Frame ' + esc(c.label) + '" loading="lazy">' +
            '<span class="fg-zoom" data-fg-zoom="' + esc(c.img) + '" data-fg-title="Floating Frame · ' + esc(c.label) + '" title="View larger">Zoom</span>' +
          '</span>' +
          '<span class="fg-sub__cap">' + swHTML(c) + '<b>' + esc(c.label) + '</b></span>' +
        '</button>';
      }).join('') + '</div>' +
    '</div>';

    var boxCol = '<div class="fg-col">' +
      '<div class="fg-col__head"><span>03 · Box Frame</span><small>4 colours · Tailored flush frame</small></div>' +
      '<div class="fg-subgrid">' + boxSub.map(function (c) {
        var isOn = active.id === c.id;
        var previewHTML = c.img
          ? '<img src="' + esc(c.img) + '" alt="Box Frame ' + esc(c.label) + '" loading="lazy">' +
            '<span class="fg-zoom" data-fg-zoom="' + esc(c.img) + '" data-fg-title="Box Frame · ' + esc(c.label) + '" title="View larger">Zoom</span>'
          : '<span class="fg-box-placeholder">' +
              AA.frameHTML(p.img, c.id, { borderPx: 7, alt: 'Box Frame ' + c.label }) +
              '<small>Photos coming soon</small>' +
            '</span>';
        return '<button type="button" class="fg-sub' + (isOn ? ' is-on' : '') + '" data-fg-select="' + c.id + '">' +
          '<span class="' + (c.img ? 'fg-sub__media' : 'fg-sub__media fg-sub__media--box') + '">' + previewHTML + '</span>' +
          '<span class="fg-sub__cap">' + swHTML(c) + '<b>' + esc(c.label) + '</b></span>' +
        '</button>';
      }).join('') + '</div>' +
    '</div>';

    var wrapDisabled = isFrameDisabledForMaterial('wrap', material);
    var rolledDisabled = isFrameDisabledForMaterial('rolled', material);
    var mountDisabled = isFrameDisabledForMaterial('mount', material);

    var wrapCol = '<div class="fg-col fg-col--wide">' +
      '<div class="fg-col__head"><span>04 · Canvas Wrap</span><small>' + (wrapDisabled ? 'Canvas only · Not available on Matte Paper' : 'Full-colour wrapped edges · Ready to hang') + '</small></div>' +
      '<button type="button" class="fg-wide-card' + (active.id === 'wrap' ? ' is-on' : '') + (wrapDisabled ? ' is-disabled' : '') + '" data-fg-select="wrap"' + (wrapDisabled ? ' disabled aria-disabled="true" title="Canvas only"' : '') + '>' +
        '<span class="fg-wide-card__media">' +
          '<img src="assets/frames/gallery-wrap-branded.jpg?v=1" alt="Gallery Wrap — Canvas stretched around solid-wood frame with colourful wrapped edges" loading="lazy">' +
          '<span class="fg-zoom" data-fg-zoom="assets/frames/gallery-wrap-branded.jpg?v=1" data-fg-title="Canvas Wrap · Gallery Wrap" title="View larger">Zoom</span>' +
        '</span>' +
        '<span class="fg-wide-card__body">' +
          '<span class="fg-wide-card__title"><i class="swatch" style="background-image:url(\'assets/frames/wrap-swatch.jpg\')"></i><b>Gallery Wrap</b></span>' +
          '<small>380 GSM matte canvas stretched taut around a deep solid-wood stretcher with artwork wrapping seamlessly around all four edges. Frameless look, ready to hang.</small>' +
          '<span class="fg-wide-card__cta">' + (wrapDisabled ? 'Canvas only · Not available on Matte Paper' : (active.id === 'wrap' ? 'Selected finish' : 'Select Gallery Wrap')) + '</span>' +
        '</span>' +
      '</button>' +
    '</div>';

    var rolledCol = '<div class="fg-col fg-col--wide">' +
      '<div class="fg-col__head"><span>05 · Rolled Canvas</span><small>' + (rolledDisabled ? 'Canvas only · Not available on Matte Paper' : 'Protected in branded tube · DIY frame locally yourself') + '</small></div>' +
      '<button type="button" class="fg-wide-card' + (active.id === 'rolled' ? ' is-on' : '') + (rolledDisabled ? ' is-disabled' : '') + '" data-fg-select="rolled"' + (rolledDisabled ? ' disabled aria-disabled="true" title="Canvas only"' : '') + '>' +
        '<span class="fg-wide-card__media">' +
          '<img src="assets/frames/rolled-canvas-branded.jpg?v=2" alt="Rolled Canvas in Ahuja Atelier Art tube" loading="lazy">' +
          '<span class="fg-zoom" data-fg-zoom="assets/frames/rolled-canvas-branded.jpg?v=2" data-fg-title="Rolled Canvas · Ahuja Atelier Art" title="View larger">Zoom</span>' +
        '</span>' +
        '<span class="fg-wide-card__body">' +
          '<span class="fg-wide-card__title"><i class="swatch" style="background-image:url(\'assets/frames/rolled-swatch.jpg\')"></i><b>Rolled Canvas</b></span>' +
          '<small>Canvas print rolled with care inside our branded protective art tube. Ideal when you prefer to stretch or frame locally with your own framer.</small>' +
          '<span class="fg-wide-card__cta">' + (rolledDisabled ? 'Canvas only · Not available on Matte Paper' : (active.id === 'rolled' ? 'Selected finish' : 'Select Rolled Canvas')) + '</span>' +
        '</span>' +
      '</button>' +
    '</div>';

    var mountCol = '<div class="fg-col fg-col--wide">' +
      '<div class="fg-col__head"><span>06 · Black Frame with Mount</span><small>' + (mountDisabled ? 'Matte Paper only · Select Matte Paper above' : 'Crisp white bevelled mount · Matte Black frame') + '</small></div>' +
      '<button type="button" class="fg-wide-card' + (active.id === 'mount' ? ' is-on' : '') + (mountDisabled ? ' is-disabled' : '') + '" data-fg-select="mount"' + (mountDisabled ? ' disabled aria-disabled="true" title="Matte Paper only"' : '') + '>' +
        '<span class="fg-wide-card__media fg-wide-card__media--mount">' +
          AA.frameHTML(p.img, 'mount', { borderPx: 7, alt: 'Black Frame with Mount' }) +
        '</span>' +
        '<span class="fg-wide-card__body">' +
          '<span class="fg-wide-card__title"><i class="swatch" style="background-image:url(\'assets/frames/black-swatch.jpg\')"></i><b>Black Frame with Mount</b></span>' +
          '<small>210 GSM Matte Paper recessed neatly inside an off-white bevelled matboard mount and matte black outer frame.</small>' +
          '<span class="fg-wide-card__cta">' + (mountDisabled ? 'Matte Paper only' : (active.id === 'mount' ? 'Selected finish' : 'Select Black Frame with Mount')) + '</span>' +
        '</span>' +
      '</button>' +
    '</div>';

    return '<section class="frame-guide" id="frameGuide">' +
      '<div class="section-head"><div><p class="eyebrow">Frame guide</p><h2>Crafted in <em>every finish.</em></h2>' +
        '<p>Compare Solid Wood (Floater &amp; Box Frame), Floating Frame (4 colours), Box Frame (4 colours), Canvas Wrap, Rolled Canvas, and Black Frame with Mount. Click any finish to select it.</p></div></div>' +
      '<div class="fg-grid">' + woodCol + floatingCol + boxCol + '</div>' +
      '<div class="fg-grid-unframed">' + wrapCol + rolledCol + mountCol + '</div>' +
      frameConstructionGridHTML(null, true) +
    '</section>';
  }

  function bindFrameShowcase(root, getMaterial, onSelectFrame) {
    if (!root) return;
    ['sizeGuide', 'frameGuide'].forEach(function (id) {
      var link = document.getElementById(id + 'Link');
      if (link) link.onclick = function (e) {
        e.preventDefault();
        var target = document.getElementById(id);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    });
    $$('[data-fg-select]', root).forEach(function (el) {
      el.onclick = function (e) {
        if (e.target.closest('[data-fg-zoom]')) return;
        var mat = typeof getMaterial === 'function' ? getMaterial() : getMaterial;
        if (el.disabled || isFrameDisabledForMaterial(el.dataset.fgSelect, mat)) return;
        onSelectFrame(el.dataset.fgSelect);
      };
    });
    $$('[data-fg-zoom]', root).forEach(function (btn) {
      btn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        openFrameDetailModal(btn.dataset.fgZoom, btn.dataset.fgTitle || 'Frame Detail');
      };
    });
  }

  /* ---------------------------------------------- gallery wall room scenery */
  function sofaSVG(cx, floor, k, id, palette) {
    return AA.sofaSVG(cx, floor, k, id, palette);
  }
  function gwSofaSVG() {
    return '<svg viewBox="0 26 720 310" preserveAspectRatio="xMidYMax meet" style="overflow:visible;display:block;width:100%;height:100%" aria-hidden="true">' + sofaSVG(360, 324, 10, 'gw-') + '</svg>';
  }
  function gwPlantSVG() { return AA.plantSVG('gw', 'olive'); }
  function gwLampSVG() { return AA.lampSVG('gw'); }

  /* ---------------------------------------------------- size guide (scale reference) */

  function trustedQualitySupportHTML(data) {
    var d = data || {
      eyebrow: 'Craftsmanship & Care',
      title: 'Trusted Quality. Dedicated Support',
      body: 'Every artwork is carefully inspected for flawless finishing and lasting quality. From production to delivery, our team ensures a seamless experience—backed by expert support whenever you need it.',
      img: 'assets/journal/craft-quality-support.jpg',
      alt: 'Craftsperson assembling solid wood canvas stretcher frames in the studio'
    };
    return '<div class="bg-quality-band">' +
      '<div class="bg-quality-band__media"><img src="' + esc(d.img) + '" alt="' + esc(d.alt || d.title) + '" loading="lazy"></div>' +
      '<div class="bg-quality-band__copy">' +
        '<p class="eyebrow">' + esc(d.eyebrow || 'Craftsmanship & Care') + '</p>' +
        '<h3>' + esc(d.title) + '</h3>' +
        '<p>' + esc(d.body) + '</p>' +
        '<div class="bg-quality-band__actions">' +
          '<a class="btn btn--outline" href="' + wa('Hi Ahuja Atelier Art, I have a question about quality, framing, or an artwork.') + '" target="_blank" rel="noopener">Chat with Studio Support</a>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function sizeGuide(p, si, orient) {
    var sizes = sizesFor(p, orient);
    var maxH = sizes.reduce(function (m, s) { return Math.max(m, s.h); }, 36);
    var k = 3.1, VW = 400, gap = 8 * k;
    var floor = Math.ceil(36 + (32 + 8 + maxH) * k);
    var VH = floor + 40, cx = VW / 2;
    var panels = sizes.map(function (sz, i) {
      var aw = sz.w * k, ah = sz.h * k, top = floor - 32 * k - gap - ah;
      var on = i === si;
      return '<figure class="sg-panel' + (on ? ' is-on' : '') + '">' +
        '<svg viewBox="0 0 ' + VW + ' ' + VH + '" role="img" aria-label="' + esc(sz.l) + ' artwork shown above a 72 inch sofa for scale">' +
          '<text x="' + cx + '" y="' + (top - 10) + '" text-anchor="middle" font-size="15" fill="#4a4137" font-family="Poppins,Arial,sans-serif">' + esc(sz.l.replace(' in', '')) + ' inches</text>' +
          '<rect x="' + (cx - aw / 2 - 3) + '" y="' + (top - 3) + '" width="' + (aw + 6) + '" height="' + (ah + 6) + '" fill="#1b1815"/>' +
          '<image href="' + esc(p.img) + '" x="' + (cx - aw / 2) + '" y="' + top + '" width="' + aw + '" height="' + ah + '" preserveAspectRatio="xMidYMid slice"/>' +
          sofaSVG(cx, floor, k, 'sf' + i + '-') +
          '<line x1="20" y1="' + (floor + 2) + '" x2="' + (VW - 20) + '" y2="' + (floor + 2) + '" stroke="#b9ad9b" stroke-width="1"/>' +
          '<text x="' + cx + '" y="' + (floor + 24) + '" text-anchor="middle" font-size="13" fill="#7a6e60" font-family="Poppins,Arial,sans-serif">The sofa is 72 inches.</text>' +
        '</svg>' + (on ? '<span class="sg-tag">Your size</span>' : '') + '</figure>';
    }).join('');
    return '<section class="size-guide" id="sizeGuide"><div class="section-head"><div><p class="eyebrow">Size guide</p><h2>See it at <em>true scale.</em></h2>' +
      '<p>Every size shown against a standard 72-inch sofa, so you can picture it on your wall.</p></div></div>' +
      '<div class="sg-grid">' + panels + '</div></section>' +
      '<section class="quality-support-sec">' + trustedQualitySupportHTML() + '</section>';
  }

  /* ---------------------------------------------------------------- cart */
  function pageCart() {
    if (!cart.length) {
      app.innerHTML = '<div class="wrap cart-page"><nav class="crumbs"><a href="#/">Home</a><span>/</span><span>Cart</span></nav>' +
        '<div class="page-head" style="padding-bottom:8px"><p class="eyebrow">Your selection</p><h1>Cart <span style="font-size:.45em;color:var(--muted)">(0)</span></h1></div>' +
        '<div class="empty-state"><h2>Nothing on the wall yet.</h2>' +
        '<p>Start with a best seller, a gallery wall set, or send us a photo of the wall and let us suggest something.</p>' +
        '<a class="btn" href="#/collections/best-sellers">Shop best sellers</a><a class="btn btn--outline" href="#/collections">Browse collections</a></div></div>';
      setMeta('Cart', 'Your Ahuja Atelier Art cart.');
      return;
    }

    var savedAddresses = [];
    var selectedAddrIdx = 0;
    var orderNote = '';
    var sbApi = window.AASupabase;
    var sbState = sbApi ? sbApi.getState() : { user: null };

    function paint() {
      if (!cart.length) { pageCart(); return; }
      var rows = cart.map(function (i, idx) {
        var p = productById(i.id); if (!p) return '';
        var size = sizesFor(p, i.o)[i.s], line = cartItemUnitPrice(i, p);
        var cf = frameById(i.f);
        var fmt = i.o ? orientName(i.o) + ' · ' : '';
        var thumbHTML = AA.frameHTML(p.img, i.f, { className: 'frame--cart', borderPx: 5, alt: p.title, images: p.images });
        var grpBtns = (AA.frameGroups || []).map(function (g) {
          return '<button class="' + (cf.group === g.id ? 'is-on' : '') + '" data-line-fgroup="' + idx + '" data-fg="' + g.id + '" title="' + esc(g.label) + '"><i class="swatch" style="background-image:url(\'' + g.swatch + '\')"></i>' + g.short + '</button>';
        }).join('');
        var colBtns = (cf.group === 'box' || cf.group === 'floating')
          ? '<div class="cart-color-picker">' + (AA.frameColors || []).map(function (c) {
              var cls = c.id === 'white' ? 'swatch swatch--white' : 'swatch';
              var sw = '<i class="' + cls + '" style="background-image:url(\'' + c.swatch + '\')"></i>';
              return '<button class="' + (cf.color === c.id ? 'is-on' : '') + '" data-line-fcolor="' + idx + '" data-fc="' + c.id + '" title="' + esc(c.label) + '">' + sw + c.label + '</button>';
            }).join('') + '</div>'
          : '';
        return '<div class="cart-line">' +
          '<a class="cart-line__media" href="#/products/' + p.handle + '">' + thumbHTML + '</a>' +
          '<div><h3><a href="#/products/' + p.handle + '">' + esc(p.title) + '</a></h3>' +
            '<div class="meta">' + fmt + size.l + ' · ' + materialLabel(i.mat) + (i.hf ? ' · Hand Finished Art' : (i.mat === 'matte-paper' ? '' : ' · Museum Quality Print')) + ' · ' + esc(cf.n) + '</div>' +
            '<div class="cart-frame-picker">' + grpBtns + '</div>' + colBtns +
            '<div class="line-actions"><button data-inc="' + idx + '">+ 1</button><button data-dec="' + idx + '">− 1</button><button data-remove="' + idx + '">Remove</button></div></div>' +
          '<div class="line-total"><div>' + money(line) + '</div><div class="qty"><button data-dec="' + idx + '" aria-label="Decrease">−</button><span>' + i.q + '</span><button data-inc="' + idx + '" aria-label="Increase">+</button></div></div>' +
        '</div>';
      }).join('');
      var total = cartTotal();

      var accountBox = '';
      if (sbState && sbState.user) {
        var addrOpts = savedAddresses.length
          ? '<select id="cartAddrSel" class="cart-select">' +
              savedAddresses.map(function (a, i) {
                return '<option value="' + i + '"' + (i === selectedAddrIdx ? ' selected' : '') + '>' + esc(a.label + ' — ' + a.recipient_name + ', ' + a.city + ' ' + a.pincode) + '</option>';
              }).join('') +
            '</select>'
          : '<p class="small" style="margin:4px 0 8px">No saved addresses yet. <a href="#/account" style="text-decoration:underline">Add one in your dashboard</a> (or share on WhatsApp).</p>';
        accountBox = '<div class="cart-account-box">' +
          '<div class="cart-account-head"><span>Signed in as <b>' + esc(sbState.user.email) + '</b></span><a href="#/account">Dashboard</a></div>' +
          '<label class="cart-field-label">Delivery address</label>' + addrOpts +
          '<label class="cart-field-label" style="margin-top:8px">Order note (optional)</label>' +
          '<input id="cartOrderNote" class="cart-note-input" type="text" value="' + esc(orderNote) + '" placeholder="Wall dimensions, framing note, preferred date…">' +
          '<p class="small" style="margin-top:6px">Orders placed via WhatsApp are saved automatically to your account history.</p>' +
        '</div>';
      } else {
        accountBox = '<p class="cart-signin-tip">Want to track orders online? <a href="#/account">Sign in or create an account</a> before checkout.</p>';
      }

      app.innerHTML = '<div class="wrap cart-page"><nav class="crumbs"><a href="#/">Home</a><span>/</span><span>Cart</span></nav>' +
        '<div class="page-head" style="padding-bottom:0"><p class="eyebrow">Your selection</p><h1>Cart <span style="font-size:.45em;color:var(--muted)">(' + cartQty() + ')</span></h1></div>' +
        '<div class="cart-layout"><div><div class="cart-lines">' + rows + '</div>' +
          '<p class="small" style="margin-top:14px">Frames can be changed here — the price updates automatically. ' + esc(S.freeShippingNote) + '.</p></div>' +
          '<aside class="cart-summary"><h2>Order summary</h2>' +
            '<div class="summary-row"><span>Subtotal</span><span>' + money(total) + '</span></div>' +
            '<div class="summary-row"><span>Insured delivery</span><span>Free</span></div>' +
            '<div class="summary-row"><span>GST</span><span>Included</span></div>' +
            '<div class="summary-row total"><span>Total</span><span>' + money(total) + '</span></div>' +
            accountBox +
            '<p class="summary-note">Prices are in Indian rupees. We confirm every order on WhatsApp before production.</p>' +
            '<button type="button" class="btn btn--wa" id="cartWaBtn">Checkout on WhatsApp ' + I.arrow + '</button>' +
            '<a class="btn btn--outline" href="#/collections/all">Continue shopping</a>' +
            '<div class="cart-trust"><span>Secure confirmation</span><span>Damage replacement</span><span>Made in India</span></div>' +
          '</aside></div>' +
          '<div class="related"><div class="section-head"><div><p class="eyebrow">Complete the wall</p><h2>A few <em>finishing pieces.</em></h2></div></div>' + productGrid(productsIn('best-sellers').filter(function (p) { return !cart.some(function (i) { return i.id === p.id; }); }).slice(0, 4)) + '</div></div>';

      $$('[data-line-fgroup]').forEach(function (b) {
        b.onclick = function () {
          var idx = +b.dataset.lineFgroup;
          cart[idx].f = AA.resolveFrameSelection(cart[idx].f, { group: b.dataset.fg });
          saveCart(); paint();
        };
      });
      $$('[data-line-fcolor]').forEach(function (b) {
        b.onclick = function () {
          var idx = +b.dataset.lineFcolor;
          cart[idx].f = AA.resolveFrameSelection(cart[idx].f, { color: b.dataset.fc });
          saveCart(); paint();
        };
      });
      $$('[data-inc]').forEach(function (b) { b.onclick = function () { var i = cart[+b.dataset.inc]; if (i.q < 9) { i.q++; saveCart(); paint(); } }; });
      $$('[data-dec]').forEach(function (b) { b.onclick = function () { var idx = +b.dataset.dec, i = cart[idx]; i.q--; if (i.q < 1) cart.splice(idx, 1); saveCart(); paint(); }; });
      $$('[data-remove]').forEach(function (b) { b.onclick = function () { cart.splice(+b.dataset.remove, 1); saveCart(); paint(); }; });
      var addrSel = document.getElementById('cartAddrSel');
      if (addrSel) addrSel.onchange = function () { selectedAddrIdx = +this.value; };
      var noteEl = document.getElementById('cartOrderNote');
      if (noteEl) noteEl.oninput = function () { orderNote = this.value; };
      var waBtn = document.getElementById('cartWaBtn');
      if (waBtn) {
        waBtn.onclick = function () {
          var chosenAddr = savedAddresses[selectedAddrIdx] || null;
          var itemsPayload = cart.map(function (i) {
            var p = productById(i.id);
            if (!p) return null;
            var o = i.o || AA.orientOf(p);
            var s = sizesFor(p, o)[i.s];
            var f = frameById(i.f);
            return {
              productId: p.id,
              productHandle: p.handle,
              productTitle: p.title + (i.mat === 'matte-paper' ? ' · Matte Paper' : '') + (i.hf ? ' · Hand Finished' : ''),
              productImage: p.img,
              orientation: o,
              sizeLabel: s.l,
              frameId: f.id,
              frameName: f.n + (i.mat === 'matte-paper' ? ' · Matte Paper' : '') + (i.hf ? ' · Hand Finished' : ''),
              quantity: i.q,
              unitPriceInr: cartItemUnitPrice(i, p)
            };
          }).filter(Boolean);
          placeWhatsAppOrder({
            channel: 'whatsapp',
            items: itemsPayload,
            address: chosenAddr,
            notes: orderNote,
            baseMessage: cartWaText(chosenAddr, orderNote),
            clearCart: true,
            onDone: function () { pageCart(); }
          });
        };
      }
      initReveal(app);
    }

    paint();
    if (sbState && sbState.user && sbApi) {
      sbApi.listAddresses().then(function (list) {
        savedAddresses = list || [];
        paint();
      }).catch(function () {});
    }
    setMeta('Cart', 'Your Ahuja Atelier Art cart.');
  }

  function cartWaText(addr, note) {
    var lines = cart.map(function (i) {
      var p = productById(i.id), s = sizesFor(p, i.o)[i.s], f = frameById(i.f);
      return '• ' + p.title + ' | ' + (i.o ? orientName(i.o) + ' ' : '') + s.l + ' | ' + materialLabel(i.mat) + (i.hf ? ' | Hand Finished Art' : (i.mat === 'matte-paper' ? ' | Print' : ' | Museum Quality Print')) + ' | ' + f.n + ' | x' + i.q + ' | ' + money(cartItemUnitPrice(i, p) * i.q);
    }).join('\n');
    var tail = addr
      ? '\n\nName: ' + addr.recipient_name + '\nPhone: ' + addr.phone + '\nAddress: ' + addr.line1 + (addr.line2 ? ', ' + addr.line2 : '') + ', ' + addr.city + ', ' + addr.state + ' - ' + addr.pincode
      : '\n\nName:\nAddress:\nPincode:';
    if (note) tail += '\nNote: ' + note;
    return 'Hi Ahuja Atelier Art, I would like to place this order:\n' + lines + '\nTotal: ' + money(cartTotal()) + tail;
  }

  /* ---------------------------------------------------------------- wishlist */
  function pageWishlist() {
    var list = S.products.filter(function (p) { return wish.indexOf(p.id) > -1; });
    var sbState = window.AASupabase ? window.AASupabase.getState() : { user: null };
    var subText = sbState && sbState.user
      ? (list.length ? list.length + ' piece' + (list.length > 1 ? 's' : '') + ' saved to your account.' : 'Tap the heart on any artwork to save it to your account.')
      : (list.length ? list.length + ' piece' + (list.length > 1 ? 's' : '') + ' saved on this device. Sign in to sync across devices.' : 'Tap the heart on any artwork to keep it here.');
    app.innerHTML = '<div class="wrap"><div class="page-head"><p class="eyebrow">Saved for later</p><h1>Wishlist.</h1>' +
      '<p class="lede">' + subText + '</p></div>' +
      (list.length ? productGrid(list, '', 4) : '<div class="empty-state"><h2>No favourites yet.</h2><p>Save the pieces you love, then come back when the wall is ready.</p><a class="btn" href="#/collections/all">Browse Shop All</a></div>') +
      '</div>';
    initReveal(app);
    setMeta('Wishlist', 'Your saved Ahuja Atelier Art pieces.');
  }

  /* ---------------------------------------------------------------- gallery wall */
  function pageGalleryWall() {
    var set = 3, layout = 'row', orient = 'portrait', si = 1, fi = 'box-black', wallCm = 420, offset = 0, handFinished = false, material = 'canvas', checkedPin = '';
    try { checkedPin = localStorage.getItem('aa_pincode') || ''; } catch (e) {}
    var gwPool = productsIn('gallery-walls-artworks').filter(function (p) { return !p.isGallerySet; });

    function poolFor(o) {
      var list = gwPool.filter(function (p) { return AA.orientOf(p) === o; });
      if (list.length < 3) list = S.products.filter(function (p) { return !p.isGallerySet && AA.orientOf(p) === o; });
      return list.length ? list : S.products.filter(function (p) { return !p.isGallerySet; }).slice(0, 12);
    }

    function picks() {
      var pool = poolFor(orient);
      var out = [];
      for (var i = 0; i < set; i++) out.push(pool[(offset + i * 3) % pool.length]);
      return out;
    }

    function paint() {
      var items = picks();
      var sizes = S.sizeSets[orient] || S.sizes;
      if (si >= sizes.length) si = 0;
      if (material === 'matte-paper') {
        handFinished = false;
        si = clampMatteSizeIndex(sizes, si);
      }
      if (isFrameDisabledForMaterial(fi, material)) fi = fallbackFrameForMaterial(fi, material);
      var size = sizes[si];
      var hfExtra = handFinishedExtraFor(size);
      var appliedExtra = handFinished ? hfExtra : 0;
      var unitPrice = price(si, fi, null, orient, material) + appliedExtra;
      var total = items.reduce(function (n) { return n + unitPrice; }, 0);
      app.innerHTML = '<div class="wrap gw-page">' +
        '<nav class="crumbs"><a href="#/">Home</a><span>/</span><a href="#/pages/gallery-wall">Gallery Wall</a></nav>' +
        '<div class="gw-layout">' +
          '<div class="gw-stage-col"><div class="gw-stage"><div class="gw-wall" id="gwWall">' +
            '<span class="gw-wall-label">Your wall · ' + wallCm + ' cm</span>' +
            '<div class="gw-floor"></div><div class="gw-rug"></div><div class="gw-skirt"></div><div class="gw-sofa">' + gwSofaSVG() + '</div><div class="gw-plant">' + gwPlantSVG() + '</div><div class="gw-lamp">' + gwLampSVG() + '</div>' +
            '<span class="gw-scale"><i></i> 60 cm</span>' +
          '</div>' + stageRoomBarHTML('gwRoom', 'gwAr') + '</div>' +
          '<p class="gw-note" id="gwNote"></p>' +
          '<div class="gw-floorplan">' + S.galleryWall.layouts.filter(function (l) { return l.id === layout; }).map(function (l) { return l.d; }).join('') + ' Preview is true to scale. The sofa is 210 cm wide.</div></div>' +
          '<div class="gw-controls"><p class="eyebrow">Plan it</p><h1>Create your <em>gallery wall.</em></h1>' +
            '<p class="lede">Choose a set, a size and a frame. Everything is drawn to scale against your wall, so the gaps are real before you commit.</p>' +
            '<div class="gw-block"><div class="opt-label">Set size</div><div class="gw-set-opts">' + S.galleryWall.sets.map(function (n) {
              return '<button data-set="' + n + '" class="' + (n === set ? 'is-on' : '') + '">' + n + '</button>';
            }).join('') + '</div></div>' +
            '<div class="gw-block"><div class="opt-label"><span>Arrangement</span><a href="#/blogs/news/planning-a-gallery-wall">Gallery wall guide</a></div><div class="gw-layout-opts">' + S.galleryWall.layouts.map(function (l) {
              return '<button data-layout="' + l.id + '" class="' + (l.id === layout ? 'is-on' : '') + '">' + l.n + '<small>' + l.d + '</small></button>';
            }).join('') + '</div></div>' +
            '<div class="gw-block"><div class="opt-label">Format</div><div class="orient-opts">' + orientChipsHTML(orient) + '</div></div>' +
            '<div class="gw-block"><div class="opt-label"><span>Canvas size' + (material === 'matte-paper' ? ' <span style="letter-spacing:0;text-transform:none;color:var(--muted);font-weight:400;margin-left:6px">Up to 36 × 48 in on Matte Paper</span>' : '') + '</span><a href="#sizeGuide" id="sizeGuideLink">Size guide</a></div><div class="size-opts">' + sizes.map(function (s, i) {
              var dis = material === 'matte-paper' && !isMattePaperSize(s);
              var sPrice = price(i, fi, null, orient, material) + (handFinished ? handFinishedExtraFor(s) : 0);
              return sizeChipHTML(s, i, i === si, sPrice, { disabled: dis });
            }).join('') + '</div></div>' +
            printAndFinishStepsHTML('', '', size, handFinished, hfExtra, { blockClass: 'gw-block', perPiece: true, material: material }) +
            '<div class="gw-block"><div class="opt-label"><span>Frame</span><a href="#frameGuide" id="frameGuideLink">Frame guide</a></div>' + AA.framePickerHTML(fi, function (g) { return frameDelta(g, si, null, orient, material); }, framePickerOptsFor(material)) + '<p class="frame-desc">' + esc(frameDescFor(frameById(fi), material)) + '</p></div>' +
            '<div class="gw-block"><div class="opt-label">Wall width <span style="letter-spacing:0;text-transform:none;color:var(--muted)">' + wallCm + ' cm</span></div>' +
              '<div class="room-slider"><span>300</span><input id="gwWallRange" type="range" min="300" max="500" step="10" value="' + wallCm + '"><span>500</span></div></div>' +
            '<div class="gw-total"><div><span>Set of ' + set + ' · ' + orientName(orient) + ' · ' + size.l + ' · ' + materialLabel(material) + (handFinished ? ' · Hand Finished Art' : '') + '</span><b>' + money(total) + '</b></div><span>' + (handFinished ? '10–15 days · Free delivery' : 'Free delivery') + '</span></div>' +
            '<div class="gw-actions"><button class="btn" id="gwAdd">Add set to cart</button>' +
              '<button class="btn btn--outline" id="gwShuffle">Shuffle artworks</button>' +
              '<button type="button" class="btn btn--wa" id="gwWaBtn">Order on WhatsApp</button></div>' +
            readBeforeOrderHTML('Gallery Wall Set') +
            deliveryCheckHTML(checkedPin, handFinished, 'Gallery Wall Set') +
          '</div>' +
        '</div>' +
        frameShowcaseSection(items[0] || S.products[0], fi, material) +
        sizeGuide(items[0] || S.products[0], si, orient) +
        '</div>';

      drawWall();
      bind();
      initReveal(app);
    }

    function drawWall() {
      var wall = document.getElementById('gwWall');
      if (!wall) return;
      var items = picks();
      var sizes = S.sizeSets[orient] || S.sizes;
      var curSize = sizes[si] || sizes[0];
      var wallW = wall.clientWidth;
      var wallH = wall.clientHeight;
      var artW = curSize.w * 2.54;
      var artH = curSize.h * 2.54;
      var fObj = frameById(fi);
      var frameAllow = 2 * (fObj.group === 'wrap' ? .8 : (fObj.group === 'rolled' ? 0.15 : 2.3)); // cm, both sides
      var fw = artW + frameAllow;
      var fh = artH + frameAllow;
      var gap = 6;
      var cols = set <= 4 ? 2 : 3;
      var rows = Math.ceil(set / cols);
      function hOf() {
        return fh;
      }

      // Compute layout in cm relative to baseBottom = 0 (positive upwards -> negative y)
      function computePositions(baseBottomCm) {
        var out = [];
        if (layout === 'row') {
          var totalW = set * fw + (set - 1) * gap;
          var startX = (wallCm - totalW) / 2;
          for (var i = 0; i < set; i++) out.push({ x: startX + i * (fw + gap), y: baseBottomCm - hOf(items[i]) });
        } else if (layout === 'grid') {
          var totalWG = cols * fw + (cols - 1) * gap;
          var startXG = (wallCm - totalWG) / 2;
          var rowHeights = [];
          for (var rr = 0; rr < rows; rr++) {
            var maxH = 0;
            for (var cc = 0; cc < cols; cc++) { var idx = rr * cols + cc; if (items[idx]) maxH = Math.max(maxH, hOf(items[idx])); }
            rowHeights.push(maxH);
          }
          var totalHG = rowHeights.reduce(function (a, b) { return a + b; }, 0) + (rows - 1) * gap;
          var startYG = baseBottomCm - totalHG;
          var yy = startYG;
          for (var j = 0; j < set; j++) {
            var r = Math.floor(j / cols), c = j % cols;
            if (c === 0 && r > 0) yy += rowHeights[r - 1] + gap;
            out.push({ x: startXG + c * (fw + gap), y: yy + (rowHeights[r] - hOf(items[j])) / 2 });
          }
        } else {
          var offsets = [0, 14, 5, 22, 3, 17];
          var totalWS = set * fw + (set - 1) * gap;
          var startXS = (wallCm - totalWS) / 2;
          for (var k = 0; k < set; k++) out.push({ x: startXS + k * (fw + gap), y: baseBottomCm - hOf(items[k]) - offsets[k % offsets.length] });
        }
        return out;
      }

      // Keep the room height static; fit vertical scale cleanly inside #gwWall so sofa/floor never zoom or clip
      var pxPerCm = wallW / wallCm;
      var sofaHcm = 210 * 305 / 720;
      var floorPadPx = wallH * 0.10;
      var relPos = computePositions(0);
      var maxArtCm = relPos.reduce(function (m, pos) { return Math.max(m, -pos.y); }, 0);
      var totalNeededCm = maxArtCm + 12 + sofaHcm + 14; // art + 12cm gap + sofa + 14cm top margin
      var availWallPx = wallH - floorPadPx;
      if (totalNeededCm * pxPerCm > availWallPx) {
        pxPerCm = availWallPx / totalNeededCm;
      }

      var sofa = wall.querySelector('.gw-sofa');
      if (sofa) { sofa.style.width = (210 * pxPerCm) + 'px'; sofa.style.height = (sofaHcm * pxPerCm) + 'px'; }
      var plantEl = wall.querySelector('.gw-plant'), lampEl = wall.querySelector('.gw-lamp'), skirtEl = wall.querySelector('.gw-skirt');
      if (plantEl) { plantEl.style.width = (90 * pxPerCm) + 'px'; plantEl.style.height = (150 * pxPerCm) + 'px'; }
      if (lampEl) { lampEl.style.width = (45 * pxPerCm) + 'px'; lampEl.style.height = (165 * pxPerCm) + 'px'; }
      if (skirtEl) skirtEl.style.height = (10 * pxPerCm) + 'px';

      var wallBox = wall.getBoundingClientRect();
      var sofaTopCm = sofa ? (sofa.getBoundingClientRect().top - wallBox.top) / pxPerCm : (wallH - floorPadPx) / pxPerCm - sofaHcm;
      var baseBottom = sofaTopCm - 12;
      var positionsRaw = computePositions(baseBottom);
      var effectiveWallCm = wallW / pxPerCm;
      var xShiftCm = (effectiveWallCm - wallCm) / 2;

      wall.querySelectorAll('.gw-art').forEach(function (n) { n.remove(); });
      var overflow = false;
      items.forEach(function (p, i) {
        var pos = positionsRaw[i];
        if (pos.x < 0 || pos.x + fw > wallCm) overflow = true;
        var d = document.createElement('div');
        d.className = 'gw-art';
        d.style.left = ((pos.x + xShiftCm) * pxPerCm) + 'px';
        d.style.top = (pos.y * pxPerCm) + 'px';
        d.innerHTML = '<span class="tag">' + esc(p.title) + '</span>' + AA.frameHTML(p.img, fi, {
          widthIn: curSize.w,
          pxPerIn: pxPerCm * 2.54,
          aspect: curSize.w + ' / ' + curSize.h,
          alt: p.title
        });
        wall.appendChild(d);
      });
      var note = document.getElementById('gwNote');
      if (note) {
        note.innerHTML = overflow
          ? '<strong>This set is wider than the wall.</strong> Choose a smaller size or increase the wall width — true scale is not adjusted to fit.'
          : 'Shown at true size relative to the 210 cm sofa on a ' + wallCm + ' cm wall. Total set width ' + Math.round(set * fw + (set - 1) * gap) + ' cm.'
            + (fi === 'rolled' ? ' Rolled canvases are shown flat; they ship in a tube and need stretching or framing.' : '');
      }
    }

    function bind() {
      $$('[data-set]', app).forEach(function (b) { b.onclick = function () { set = +b.dataset.set; paint(); }; });
      $$('[data-layout]', app).forEach(function (b) { b.onclick = function () { layout = b.dataset.layout; paint(); }; });
      $$('[data-orient]', app).forEach(function (b) {
        b.onclick = function () {
          orient = b.dataset.orient;
          if (material === 'matte-paper') {
            var curSizes = S.sizeSets[orient] || S.sizes;
            si = clampMatteSizeIndex(curSizes, si);
          }
          paint();
        };
      });
      $$('[data-size]', app).forEach(function (b) {
        b.onclick = function () {
          var nextSi = +b.dataset.size;
          var curSizes = S.sizeSets[orient] || S.sizes;
          if (material === 'matte-paper' && !isMattePaperSize(curSizes[nextSi])) return;
          si = nextSi;
          paint();
        };
      });
      $$('[data-mat]', app).forEach(function (b) {
        b.onclick = function () {
          material = b.dataset.mat;
          if (material === 'matte-paper') {
            handFinished = false;
            var curSizes = S.sizeSets[orient] || S.sizes;
            var clamped = clampMatteSizeIndex(curSizes, si);
            var frameSwitched = isFrameDisabledForMaterial(fi, material);
            if (frameSwitched) fi = fallbackFrameForMaterial(fi, material);
            if (frameSwitched) toast('Switched frame — Gallery Wrap, Floating & Rolled are Canvas only');
            else if (clamped !== si) toast('Matte Paper available up to 36 × 48 in (Print Only)');
            si = clamped;
          } else if (isFrameDisabledForMaterial(fi, material)) {
            fi = fallbackFrameForMaterial(fi, material);
            toast('Switched to Gallery Wrap — Black Frame with Mount is Matte Paper only');
          }
          paint();
        };
      });
      $$('[data-chf]', app).forEach(function (b) {
        b.onclick = function () {
          if (material === 'matte-paper') { handFinished = false; return; }
          handFinished = b.dataset.chf === '1';
          paint();
        };
      });
      AA.bindFramePicker(app, function () { return fi; }, function (nextId) {
        if (isFrameDisabledForMaterial(nextId, material)) return;
        fi = nextId; paint();
      });
      bindFrameShowcase(app, function () { return material; }, function (nextId) {
        fi = nextId;
        paint();
        toast('Selected ' + frameById(fi).n);
      });
      bindDeliveryCheck(app, function () { return handFinished; }, function (pin) { checkedPin = pin; });
      var range = document.getElementById('gwWallRange');
      if (range) range.oninput = function () {
        wallCm = +this.value;
        var lbl = this.parentElement.parentElement.querySelector('.opt-label span');
        if (lbl) lbl.textContent = wallCm + ' cm';
        var wl = document.querySelector('.gw-wall-label');
        if (wl) wl.textContent = 'Your wall · ' + wallCm + ' cm';
        drawWall();
      };
      document.getElementById('gwAdd').onclick = function () { addSet(picks(), si, fi, orient, handFinished, material); toast('Gallery wall added to cart'); };
      document.getElementById('gwWaBtn').onclick = function () {
        var curItems = picks();
        var curSizes = S.sizeSets[orient] || S.sizes;
        var curSize = curSizes[si] || curSizes[0];
        var hfAdd = handFinished ? handFinishedExtraFor(curSize) : 0;
        var unitP = price(si, fi, null, orient, material) + hfAdd;
        var curTotal = unitP * curItems.length;
        var fr = frameById(fi);
        var matName = materialLabel(material);
        var matDetail = material === 'matte-paper' ? 'Matte Paper' : 'Canvas (Museum Quality Print)';
        var finishTxt = handFinished ? (matDetail + ' + Hand Finished Art (+' + money(hfAdd) + '/piece)') : matDetail;
        placeWhatsAppOrder({
          channel: 'gallery_wall',
          notes: 'Material: ' + matName + (handFinished ? (' · Gallery wall Hand Finished Art (+₹' + hfAdd + '/piece)') : ''),
          baseMessage: 'Hi Ahuja Atelier Art, I would like this gallery wall:\nSet of ' + set + ' · ' + orientName(orient) + ' · ' + curSize.l + ' · ' + finishTxt + ' · ' + fr.n + '\nArtworks: ' + curItems.map(function (p) { return p.title; }).join(', ') + '\nTotal: ' + money(curTotal),
          items: curItems.map(function (p) {
            return {
              productId: p.id,
              productHandle: p.handle,
              productTitle: p.title + (material === 'matte-paper' ? ' · Matte Paper' : '') + (handFinished ? ' · Hand Finished' : ''),
              productImage: p.img,
              orientation: orient,
              sizeLabel: curSize.l,
              frameId: fr.id,
              frameName: fr.n + (material === 'matte-paper' ? ' · Matte Paper' : '') + (handFinished ? ' · Hand Finished' : ''),
              quantity: 1,
              unitPriceInr: unitP
            };
          })
        });
      };
      document.getElementById('gwShuffle').onclick = function () { offset += 5; paint(); };
      document.getElementById('gwRoom').onclick = function () {
        var ro = openRoomMatteOpts(material);
        AA.openRoom({ items: picks(), title: 'Gallery Wall · set of ' + set }, { size: si, frame: fi, wall: wallCm, orient: orient, mode: 'room', disabledGroups: ro.disabledGroups, disabledWoodStyles: ro.disabledWoodStyles });
      };
      document.getElementById('gwAr').onclick = function () {
        var ro = openRoomMatteOpts(material);
        AA.openRoom({ items: picks(), title: 'Gallery Wall · set of ' + set }, { size: si, frame: fi, wall: wallCm, orient: orient, mode: 'ar', disabledGroups: ro.disabledGroups, disabledWoodStyles: ro.disabledWoodStyles });
      };
    }

    paint();
    var gwResizeTimer = null;
    if (!window._aaGwResizeBound) {
      window._aaGwResizeBound = true;
      window.addEventListener('resize', function () {
        clearTimeout(gwResizeTimer);
        gwResizeTimer = setTimeout(function () {
          if (typeof window._aaGwRedraw === 'function' && document.getElementById('gwWall')) window._aaGwRedraw();
        }, 120);
      });
    }
    window._aaGwRedraw = drawWall;
    setMeta('Create Your Gallery Wall', 'Plan a gallery wall at true scale — choose a set of 2–6, a frame and see it on a 10-foot wall.');
  }

  /* ---------------------------------------------------------------- policy / static / blog */
  function pagePolicy(slug) {
    var pol = S.policies[slug];
    if (!pol) return notFound();
    var toc = pol.sections.map(function (s, i) { return '<a href="#policy-' + i + '" data-toc="policy-' + i + '">' + esc(s.h) + '</a>'; }).join('');
    app.innerHTML = '<div class="wrap"><nav class="crumbs"><a href="#/">Home</a><span>/</span><a href="#/policies/shipping-policy">Policies</a><span>/</span><span>' + esc(pol.title) + '</span></nav></div>' +
      '<div class="wrap policy-layout"><aside class="policy-toc"><h4>On this page</h4>' + toc + '</aside>' +
      '<article class="policy-body"><p class="eyebrow">Ahuja Atelier Art</p><h1 style="font-size:clamp(32px,4.4vw,54px)">' + esc(pol.title) + '</h1>' +
        '<p class="intro">' + esc(pol.intro) + '</p>' +
        pol.sections.map(function (s, i) {
          return '<section class="policy-section" id="policy-' + i + '"><h2>' + esc(s.h) + '</h2>' + s.p.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</section>';
        }).join('') +
        '<p style="margin-top:26px;font-size:12.5px;color:var(--muted)">Questions? <a href="' + wa('Hi Ahuja Atelier Art, I have a question about the ' + pol.title + '.') + '" target="_blank" rel="noopener" style="text-decoration:underline">WhatsApp the studio</a> or email <a href="mailto:' + S.email + '" style="text-decoration:underline">' + esc(S.email) + '</a>.</p>' +
      '</article></div>';
    $$('[data-toc]').forEach(function (a) {
      a.onclick = function (e) {
        e.preventDefault();
        var el = document.getElementById(a.dataset.toc);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    });
    setMeta(pol.title, pol.intro);
  }

  /* ---------------------------------------------------------------- custom design */
  function pageCustomDesign() {
    var fallback = productsIn('best-sellers')[0] || S.products[0];
    var state = {
      src: fallback ? fallback.img : (S.products[0] ? S.products[0].img : ''),
      name: '',
      w: fallback ? fallback.w : 900,
      h: fallback ? fallback.h : 1125,
      orient: AA.orientOf(fallback),
      uploaded: false,
      si: 1,
      material: 'canvas',
      handFinished: false,
      fi: 'box-black',
      qty: 1,
      pin: (function () { try { return localStorage.getItem('aa_pincode') || ''; } catch (e) { return ''; } })()
    };

    function pickBestCustomSize(w, h) {
      var orient = AA.orientOf({ w: w, h: h });
      var list = sizesFor(customProd(), orient);
      var imgRatio = (w && h) ? (w / h) : 1;
      var bestIdx = 0, bestScore = -Infinity;
      list.forEach(function (s, idx) {
        var sRatio = s.w / s.h;
        var ratioDiff = Math.abs(Math.log(imgRatio / sRatio));
        var ppi = Math.min(w / s.w, h / s.h);
        var resScore = ppi >= 95 ? 2.5 : (ppi >= 75 ? 1.8 : (ppi >= 58 ? 0.4 : -6 - (58 - ppi) * 0.15));
        var sweet = idx === 1 ? 0.6 : (idx === 2 ? 0.45 : (idx === 0 ? 0.25 : 0.15));
        var score = resScore - ratioDiff * 8 + sweet;
        if (score > bestScore) { bestScore = score; bestIdx = idx; }
      });
      return { orient: orient, si: bestIdx, size: list[bestIdx] };
    }

    function customProd() {
      return {
        id: 0,
        title: state.uploaded && state.name ? state.name : 'Custom Canvas Design',
        img: state.src,
        w: state.w,
        h: state.h,
        cat: 'Custom Design'
      };
    }

    function loadFile(file) {
      if (!file || !file.type || file.type.indexOf('image/') !== 0) {
        toast('Please choose an image file (JPG, PNG, or WebP)');
        return;
      }
      var reader = new FileReader();
      reader.onload = function (ev) {
        var dataUrl = ev.target.result;
        var probe = new Image();
        probe.onload = function () {
          state.src = dataUrl;
          state.name = file.name.replace(/\.[^.]+$/, '');
          state.w = probe.naturalWidth || 1200;
          state.h = probe.naturalHeight || 1500;
          var best = pickBestCustomSize(state.w, state.h);
          state.orient = best.orient;
          state.si = best.si;
          state.uploaded = true;
          paint();
          toast('Auto-selected ' + orientName(best.orient) + ' · ' + best.size.l + ' for your image');
        };
        probe.src = dataUrl;
      };
      reader.readAsDataURL(file);
    }

    function paint() {
      var p = customProd();
      var activeOrient = state.orient || AA.orientOf({ w: state.w, h: state.h });
      state.orient = activeOrient;
      var sizes = sizesFor(p, activeOrient);
      if (state.si >= sizes.length) state.si = 0;
      if (state.material === 'matte-paper') {
        state.handFinished = false;
        state.si = clampMatteSizeIndex(sizes, state.si);
      }
      if (isFrameDisabledForMaterial(state.fi, state.material)) state.fi = fallbackFrameForMaterial(state.fi, state.material);
      var size = sizes[state.si];
      var f = frameById(state.fi);
      var hfExtra = handFinishedExtraFor(size);
      var appliedExtra = state.handFinished ? hfExtra : 0;
      var line = price(state.si, state.fi, p, activeOrient, state.material) + appliedExtra;
      var orient = orientName(activeOrient);
      var hiRes = Math.max(state.w, state.h) >= 1200;
      var previewWidthPct = size.w >= size.h
        ? (size.w / size.h > 1.5 ? '82%' : '76%')
        : Math.max(40, Math.round(78 * (size.w / size.h))) + '%';

      var thumbs = (AA.frameGroups || []).map(function (g) {
        var previewId = g.hasColors ? (g.id + '-' + (f.color || 'black')) : g.id;
        var isDis = isFrameDisabledForMaterial(g.id, state.material);
        var reason = g.id === 'mount' ? 'Matte Paper only' : 'Canvas only';
        return '<button type="button" class="custom-thumb' + (f.group === g.id ? ' is-on' : '') + (isDis ? ' is-disabled' : '') + '" data-fgroup="' + g.id + '"' + (isDis ? ' disabled aria-disabled="true" title="' + reason + '"' : '') + '>' +
          '<span class="custom-thumb__box">' + AA.frameHTML(state.src, previewId, { borderPx: g.group === 'rolled' ? 2 : (g.id === 'wrap' ? 5 : 6), alt: g.label }) + '</span>' +
          '<b>' + esc(g.short) + '</b><small>' + (isDis ? reason : frameDelta(g, state.si, p, activeOrient, state.material)) + '</small></button>';
      }).join('');

      var sizeGroupsHtml = [
        { key: 'portrait', label: 'Portrait' },
        { key: 'landscape', label: 'Horizontal' },
        { key: 'square', label: 'Square' }
      ].map(function (grp) {
        var grpSizes = sizesFor(p, grp.key);
        return '<div class="custom-size-group">' +
          '<div class="custom-size-group__head">' + grp.label + '</div>' +
          '<div class="size-opts">' + grpSizes.map(function (s, i) {
            var dis = state.material === 'matte-paper' && !isMattePaperSize(s);
            var isOn = grp.key === activeOrient && i === state.si;
            var sPrice = price(i, state.fi, p, grp.key, state.material) + (state.handFinished ? handFinishedExtraFor(s) : 0);
            return sizeChipHTML(s, i, isOn, sPrice, { orient: grp.key, disabled: dis });
          }).join('') + '</div></div>';
      }).join('');

      app.innerHTML = '<div class="wrap">' +
        '<nav class="crumbs"><a href="#/">Home</a><span>/</span><span>Custom Design</span></nav>' +
        '<div class="pdp custom-studio">' +
          '<div class="pdp-media">' +
            '<div class="pdp-stage pdp-stage--padded" id="customStage">' +
              AA.frameHTML(state.src, state.fi, { className: 'frame--pdp', aspect: size.w + ' / ' + size.h, widthCss: previewWidthPct, alt: p.title, eager: true }) +
              (!state.uploaded ? '<span class="custom-badge">Sample preview · Upload your photo</span>' : '') +
              stageRoomBarHTML('cViewRoom', 'cViewAr') +
            '</div>' +
            '<div class="custom-thumbs">' + thumbs + '</div>' +
          '</div>' +
          '<div class="pdp-info">' +
            '<p class="eyebrow">Custom Canvas Studio</p>' +
            '<h1 class="pdp-title">Frame your <em>own photo.</em></h1>' +
            '<p class="pdp-sub">' + esc(orient) + ' · ' + esc(size.l) + ' · ' + esc(materialLabel(state.material)) + (state.handFinished ? ' · Hand Finished Art' : '') + ' · ' + esc(f.n) + '</p>' +
            '<div class="pdp-price">' + money(line) + '<small>' + (state.fi === 'rolled' ? 'incl. delivery · shipped rolled' : 'incl. frame &amp; delivery') + '</small></div>' +
            '<div class="opt-block">' +
              '<div class="opt-label">1. Upload your photo' + (state.uploaded ? '<button type="button" class="link-reset" id="customReset">Reset to sample</button>' : '') + '</div>' +
              '<label class="upload-drop" id="customDrop" for="customFile">' +
                '<input type="file" id="customFile" accept="image/*" hidden>' +
                '<span class="upload-drop__icon">' + I.camera + '</span>' +
                '<span class="upload-drop__text"><b>' + (state.uploaded ? esc(p.title) : 'Click to upload or drop an image') + '</b>' +
                '<small>' + (state.uploaded ? (state.w + ' × ' + state.h + ' px · Best match: ' + orientName(AA.orientOf({ w: state.w, h: state.h })) + (hiRes ? ' · Print-ready' : ' · Studio will check quality')) : 'JPG, PNG or WebP · Automatically opens to the best-fit size') + '</small></span>' +
                '<span class="btn btn--outline upload-drop__btn">' + (state.uploaded ? 'Change' : 'Browse') + '</span>' +
              '</label>' +
            '</div>' +
            '<div class="opt-block"><div class="opt-label"><span>2. Canvas size <span style="letter-spacing:0;text-transform:none;color:var(--muted);font-weight:400">' + (state.material === 'matte-paper' ? 'Up to 36 × 48 in on Matte Paper' : (state.uploaded ? 'Auto-matched · ' + esc(orient) + ' ' + esc(size.l) : 'All sizes · Portrait, Horizontal &amp; Square')) + '</span></span><a href="#sizeGuide" id="sizeGuideLink">Size guide</a></div>' +
              '<div class="custom-size-groups">' + sizeGroupsHtml + '</div></div>' +
            printAndFinishStepsHTML(3, 4, size, state.handFinished, hfExtra, { material: state.material }) +
            '<div class="opt-block"><div class="opt-label">5. Choose your frame <a href="#frameGuide" id="frameGuideLink">Frame guide</a></div>' +
              AA.framePickerHTML(state.fi, function (g) { return frameDelta(g, state.si, p, activeOrient, state.material); }, framePickerOptsFor(state.material)) +
              '<p class="frame-desc">' + esc(frameDescFor(f, state.material)) + '</p></div>' +
            '<div class="qty-row"><div class="qty"><button type="button" id="cqMinus" aria-label="Decrease quantity">−</button><span id="cqVal">' + state.qty + '</span><button type="button" id="cqPlus" aria-label="Increase quantity">+</button></div>' +
              '<span class="stock">' + (state.handFinished ? 'Custom printed in 10–15 days' : 'Custom printed in 5–7 days') + '</span></div>' +
            '<div class="pdp-actions">' +
              '<button type="button" class="btn btn--wa btn--wide" id="cWaBtn">Order Custom Design on WhatsApp ' + I.arrow + '</button>' +
            '</div>' +
            readBeforeOrderHTML(p.title) +
            deliveryCheckHTML(state.pin, state.handFinished, p.title) +
            '<div class="trust"><div>' + I.truck + 'Free insured delivery</div><div>' + I.frame + '6 frame styles</div><div>' + I.shield + 'Studio print check</div></div>' +
          '</div>' +
        '</div>' +
        frameShowcaseSection(p, state.fi, state.material) +
        sizeGuide(p, state.si, activeOrient) +
      '</div>';

      var input = document.getElementById('customFile');
      var drop = document.getElementById('customDrop');
      var stage = document.getElementById('customStage');
      if (input) input.onchange = function () { if (input.files && input.files[0]) loadFile(input.files[0]); };
      [drop, stage].forEach(function (zone) {
        if (!zone) return;
        zone.addEventListener('dragover', function (e) { e.preventDefault(); zone.classList.add('is-drag'); });
        zone.addEventListener('dragleave', function () { zone.classList.remove('is-drag'); });
        zone.addEventListener('drop', function (e) {
          e.preventDefault(); zone.classList.remove('is-drag');
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
        });
      });
      var resetBtn = document.getElementById('customReset');
      if (resetBtn) resetBtn.onclick = function () {
        state.src = fallback ? fallback.img : (S.products[0] ? S.products[0].img : '');
        state.name = '';
        state.w = fallback ? fallback.w : 900;
        state.h = fallback ? fallback.h : 1125;
        state.orient = AA.orientOf(fallback);
        state.uploaded = false;
        state.si = 1;
        paint();
      };
      $$('[data-csize]', app).forEach(function (b) {
        b.onclick = function () {
          var nextOrient = b.dataset.corient || state.orient;
          var nextSi = +b.dataset.csize;
          var grpSizes = sizesFor(customProd(), nextOrient);
          if (state.material === 'matte-paper' && !isMattePaperSize(grpSizes[nextSi])) return;
          if (b.dataset.corient) state.orient = b.dataset.corient;
          state.si = nextSi;
          paint();
        };
      });
      $$('[data-mat]', app).forEach(function (b) {
        b.onclick = function () {
          state.material = b.dataset.mat;
          if (state.material === 'matte-paper') {
            state.handFinished = false;
            var curSizes = sizesFor(customProd(), state.orient || AA.orientOf({ w: state.w, h: state.h }));
            var clamped = clampMatteSizeIndex(curSizes, state.si);
            var frameSwitched = isFrameDisabledForMaterial(state.fi, state.material);
            if (frameSwitched) state.fi = fallbackFrameForMaterial(state.fi, state.material);
            if (frameSwitched) toast('Switched frame — Gallery Wrap, Floating & Rolled are Canvas only');
            else if (clamped !== state.si) toast('Matte Paper available up to 36 × 48 in (Print Only)');
            state.si = clamped;
          } else if (isFrameDisabledForMaterial(state.fi, state.material)) {
            state.fi = fallbackFrameForMaterial(state.fi, state.material);
            toast('Switched to Gallery Wrap — Black Frame with Mount is Matte Paper only');
          }
          paint();
        };
      });
      $$('[data-chf]', app).forEach(function (b) {
        b.onclick = function () {
          if (state.material === 'matte-paper') { state.handFinished = false; return; }
          state.handFinished = b.dataset.chf === '1';
          paint();
        };
      });
      AA.bindFramePicker(app, function () { return state.fi; }, function (nextId) {
        if (isFrameDisabledForMaterial(nextId, state.material)) return;
        state.fi = nextId; paint();
      });
      bindFrameShowcase(app, function () { return state.material; }, function (nextId) {
        state.fi = nextId;
        paint();
        toast('Selected ' + frameById(state.fi).n);
      });
      document.getElementById('cqMinus').onclick = function () { state.qty = Math.max(1, state.qty - 1); paint(); };
      document.getElementById('cqPlus').onclick = function () { state.qty = Math.min(9, state.qty + 1); paint(); };
      bindDeliveryCheck(app, function () { return state.handFinished; }, function (pin) { state.pin = pin; });
      document.getElementById('cViewRoom').onclick = function () { var ro = openRoomMatteOpts(state.material); AA.openRoom(customProd(), { size: state.si, orient: activeOrient, frame: state.fi, mode: 'room', disabledGroups: ro.disabledGroups, disabledWoodStyles: ro.disabledWoodStyles }); };
      document.getElementById('cViewAr').onclick = function () { var ro = openRoomMatteOpts(state.material); AA.openRoom(customProd(), { size: state.si, orient: activeOrient, frame: state.fi, mode: 'ar', disabledGroups: ro.disabledGroups, disabledWoodStyles: ro.disabledWoodStyles }); };
      var cWa = document.getElementById('cWaBtn');
      if (cWa) {
        cWa.onclick = function () {
          var pCur = customProd();
          var curSizes = sizesFor(pCur, activeOrient);
          var curSize = curSizes[state.si] || curSizes[0];
          var fr = frameById(state.fi);
          var hfAdd = state.handFinished ? handFinishedExtraFor(curSize) : 0;
          var unitP = price(state.si, state.fi, pCur, activeOrient, state.material) + hfAdd;
          var cMatName = materialLabel(state.material);
          var cMatDetail = state.material === 'matte-paper' ? 'Matte Paper' : 'Canvas (Museum Quality Print)';
          placeWhatsAppOrder({
            channel: 'custom_studio',
            notes: 'Custom uploaded photo (' + state.w + '×' + state.h + ' px) · Material: ' + cMatName + (state.handFinished ? ' · Hand Finished Art (+₹' + hfAdd + ')' : ''),
            baseMessage: 'Hi Ahuja Atelier Art, I would like to order a Custom Canvas Design:\nPhoto: ' + (state.uploaded ? pCur.title + ' (' + state.w + '×' + state.h + ' px)' : 'Custom photo (to attach)') + '\nFormat: ' + orient + '\nSize: ' + curSize.l + '\nMaterial: ' + cMatDetail + '\nFinish: ' + (state.handFinished ? cMatDetail + ' + Hand Finished Art (+' + money(hfAdd) + ')' : cMatDetail) + '\nFrame: ' + fr.n + '\nQuantity: ' + state.qty + '\nEstimated price: ' + money(unitP * state.qty) + '\nI will attach my high-resolution image in this chat.',
            items: [{
              productId: 0,
              productHandle: 'custom-design',
              productTitle: pCur.title + (state.material === 'matte-paper' ? ' · Matte Paper' : '') + (state.handFinished ? ' · Hand Finished' : ''),
              productImage: null,
              orientation: activeOrient,
              sizeLabel: curSize.l,
              frameId: fr.id,
              frameName: fr.n + (state.material === 'matte-paper' ? ' · Matte Paper' : '') + (state.handFinished ? ' · Hand Finished' : ''),
              quantity: state.qty,
              unitPriceInr: unitP
            }]
          });
        };
      }
    }

    paint();
    setMeta('Custom Design Studio', 'Upload your photo and preview canvas wrap, rolled canvas, PVC Frames and solid wood frames on your custom artwork.');
  }

  function pageStatic(slug) {
    var pg = S.pages[slug];
    if (!pg) return notFound();
    if (slug === 'testimonials') return pageTestimonials(pg);
    if (slug === 'contact-us') return pageContact(pg);
    if (slug === 'faqs') return pageFaqs();
    if (slug === 'gallery-wall') return pageGalleryWall();
    if (slug === 'b2b-solutions') return pageB2B(pg);

    var formBlock = '';
    if (slug === 'curate-my-space' || slug === 'about-us') formBlock = enquiryForm(slug === 'curate-my-space' ? 'Curate my space' : 'About the studio');

    app.innerHTML = '<div class="page-hero"><div class="page-hero__copy"><p class="eyebrow">' + esc(pg.eyebrow) + '</p><h1>' + esc(pg.title) + '</h1><p>' + esc(pg.intro) + '</p>' +
        '<p style="margin-top:24px"><a class="btn" href="' + wa('Hi Ahuja Atelier Art, I would like to talk about a project.') + '" target="_blank" rel="noopener">Talk to the studio</a></p></div>' +
        '<div class="page-hero__media"><img src="' + pg.image + '" alt="' + esc(pg.title) + '"></div></div>' +
      '<div class="wrap page-body"><div class="page-body--split"><aside class="page-aside"><p class="eyebrow">' + esc(pg.eyebrow) + '</p><h2>' + esc(pg.title) + '</h2><p>' + esc(pg.intro) + '</p>' +
        '<div style="margin-top:20px;display:grid;gap:7px"><a class="link-arrow" href="#/collections/best-sellers">Shop best sellers ' + I.arrow + '</a><a class="link-arrow" href="#/pages/contact-us">Contact the studio ' + I.arrow + '</a></div></aside>' +
        '<div class="prose">' + pg.sections.map(function (s) { return '<h2>' + esc(s.h) + '</h2>' + s.p.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join(''); }).join('') + formBlock + '</div></div></div>';
    bindAjaxForms(app);
    setMeta(pg.title, pg.intro);
  }

  function enquiryForm(subject) {
    return '<div style="margin-top:34px;border-top:1px solid var(--line);padding-top:26px"><h3 style="margin-bottom:6px">Send a note</h3><p class="small" style="margin-bottom:14px">Tell us the wall, the size and the mood. We reply within one working day.</p>' +
      '<form name="enquiry" data-ajax class="form-grid"><input type="hidden" name="form-name" value="enquiry"><input type="hidden" name="subject" value="' + esc(subject) + '"><input type="hidden" name="page" value="' + esc(location.hash) + '">' +
      '<div class="field"><label>Name</label><input name="name" required placeholder="Your name"></div>' +
      '<div class="field"><label>Phone / WhatsApp</label><input name="phone" required type="tel" placeholder="+91"></div>' +
      '<div class="field field--full"><label>Email</label><input name="email" type="email" placeholder="you@example.com"></div>' +
      '<div class="field field--full"><label>What are you working on?</label><textarea name="message" placeholder="Wall size, room, colours, timing…"></textarea></div>' +
      '<div class="field field--full"><button class="btn" type="submit">Send enquiry ' + I.arrow + '</button><p class="form-note">Prefer WhatsApp? <a href="' + wa('Hi Ahuja Atelier Art, ' + subject) + '" target="_blank" rel="noopener" style="text-decoration:underline">Message us directly</a>.</p></div></form></div>';
  }

  function b2bSvgIcon(key) {
    var map = {
      licensed: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M24 6l14 5.5v10.5c0 9.2-5.8 16.7-14 20-8.2-3.3-14-10.8-14-20V11.5L24 6z"/><path d="M18.5 24l3.8 3.8 7.5-7.8"/></svg>',
      curation: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="9" width="15" height="19" rx="1.5"/><rect x="26" y="9" width="15" height="12" rx="1.5"/><rect x="26" y="25" width="15" height="14" rx="1.5"/><rect x="7" y="32" width="15" height="7" rx="1.5"/></svg>',
      custom: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="30" height="30" rx="1.5"/><rect x="15" y="15" width="18" height="18"/><path d="M9 15h6M9 33h6M33 15h6M33 33h6"/></svg>',
      masterpieces: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="6" width="26" height="24" rx="2"/><rect x="9.5" y="10.5" width="17" height="15"/><path d="M11 23l4.5-5 4 4 3-3 4 4"/><circle cx="14.5" cy="14.5" r="1.5"/></svg>',
      prints: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="5" width="21" height="24" rx="2"/><path d="M5 10v19a2 2 0 0 0 2 2h17"/><path d="M13 13h11M13 18h11M13 23h7"/></svg>',
      wallcoverings: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7h15a3 3 0 0 1 3 3v18a3 3 0 0 1-3 3H9V7z"/><path d="M9 7a3 3 0 0 0-3 3v15a3 3 0 0 0 3 3"/><path d="M15 12v14M21 12v14M13 17h10M13 22h10"/></svg>',
      murals: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 29h24"/><path d="M9 29V15a9 9 0 0 1 18 0v14"/><path d="M14 29v-9a4 4 0 0 1 8 0v9"/><circle cx="18" cy="12" r="1.5"/></svg>'
    };
    return map[key] || I.frame;
  }

  function b2bFormBox(opts) {
    opts = opts || {};
    var headingTag = opts.headingTag || 'h2';
    var idAttr = opts.id ? ' id="' + esc(opts.id) + '"' : '';
    var selectDefault = opts.selectDefault || 'Select Project Type';
    return '<div class="' + esc(opts.boxClass || 'b2b-form-box') + '"' + idAttr + '>' +
      '<' + headingTag + '>Tell Us About Your Project</' + headingTag + '>' +
      '<p class="b2b-form-sub">We’ll get back within 1 business day.</p>' +
      '<form name="b2b" data-ajax class="b2b-form">' +
        '<input type="hidden" name="form-name" value="b2b">' +
        '<div class="b2b-form-grid">' +
          '<div class="b2b-field">' +
            '<label class="b2b-label">Name</label>' +
            '<div class="b2b-input-wrap"><span class="b2b-field-icon" aria-hidden="true">' + I.user + '</span><input type="text" name="name" placeholder="Your Full Name" required></div>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label class="b2b-label">Company</label>' +
            '<div class="b2b-input-wrap"><input class="b2b-input--plain" type="text" name="company" placeholder="Brand / Property / Firm" required></div>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label class="b2b-label">Email</label>' +
            '<div class="b2b-input-wrap"><span class="b2b-field-icon" aria-hidden="true">' + I.mail + '</span><input type="email" name="email" placeholder="Name@Company.com" required></div>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label class="b2b-label">Phone</label>' +
            '<div class="b2b-input-wrap"><span class="b2b-field-icon" aria-hidden="true">' + I.phone + '</span><input type="tel" name="phone" placeholder="+91" required></div>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label class="b2b-label">City</label>' +
            '<div class="b2b-input-wrap"><span class="b2b-field-icon" aria-hidden="true">' + I.pin + '</span><input type="text" name="city" placeholder="Mumbai / Bangalore / Delhi" required></div>' +
          '</div>' +
          '<div class="b2b-field">' +
            '<label class="b2b-label">Project Type</label>' +
            '<div class="b2b-input-wrap"><select name="projectType" class="b2b-input--plain" required>' +
              '<option value="">' + esc(selectDefault) + '</option>' +
              '<option>Hospitality</option>' +
              '<option>Wellness</option>' +
              '<option>Corporate</option>' +
              '<option>Retail</option>' +
            '</select></div>' +
          '</div>' +
        '</div>' +
        '<div class="b2b-field b2b-field--full">' +
          '<label class="b2b-label">Project Brief</label>' +
          '<textarea name="requirement" placeholder="Tell us about spaces, counts, sizes, styles, and any brand guidelines."></textarea>' +
        '</div>' +
        '<label class="b2b-agree">' +
          '<input type="checkbox" required>' +
          '<span>I agree to be contacted on phone &amp; email and consent to Ahuja Atelier Art’s <a href="#/policies/privacy-policy">privacy policy</a>.</span>' +
        '</label>' +
        '<button type="submit" class="b2b-submit-btn">Request A Callback ' + I.arrow + '</button>' +
      '</form>' +
    '</div>';
  }

  function pageB2B(pg) {
    var deckWa = wa('Hi Ahuja Atelier Art, please share your B2B Deck and project catalogue.');
    app.innerHTML =
      '<div class="b2b-page">' +
        '<section class="b2b-hero-section" style="background-image:url(\'' + esc(pg.image) + '\')">' +
          '<div class="b2b-hero-overlay" aria-hidden="true"></div>' +
          '<div class="b2b-container">' +
            '<div class="b2b-left">' +
              '<p class="b2b-eyebrow">' + esc(pg.eyebrow) + '</p>' +
              '<h1>' + esc(pg.title) + '</h1>' +
              '<p class="b2b-hero-copy">' + esc(pg.intro) + '</p>' +
              '<div class="b2b-buttons">' +
                '<button type="button" class="b2b-btn" id="b2bProposalBtn">Get a Proposal</button>' +
                '<a href="' + deckWa + '" target="_blank" rel="noopener" class="b2b-btn b2b-btn--secondary">Request B2B Deck</a>' +
              '</div>' +
              '<p class="b2b-empanelled">' + esc(pg.empanelled) + '</p>' +
            '</div>' +
            b2bFormBox({ id: 'b2bHeroForm', boxClass: 'b2b-form-box', headingTag: 'h2' }) +
          '</div>' +
        '</section>' +

        '<section class="b2b-sectors-section">' +
          '<div class="b2b-wrap">' +
            '<h2>' + esc(pg.sectors.title) + '</h2>' +
            '<p class="b2b-subtext">' + esc(pg.sectors.subtitle) + '</p>' +
            '<div class="b2b-work-grid">' +
              pg.sectors.items.map(function (s) {
                return '<div class="b2b-work-card">' +
                  '<img src="' + esc(s.image) + '" alt="' + esc(s.title) + '" loading="lazy">' +
                  '<div class="b2b-work-label"><h3>' + esc(s.title) + '</h3><p>' + esc(s.desc) + '</p></div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="b2b-icon-section">' +
          '<div class="b2b-icon-wrapper">' +
            pg.pillars.map(function (item) {
              return '<div class="b2b-icon-box">' +
                '<div class="b2b-pillar-badge" aria-hidden="true">' + b2bSvgIcon(item.icon) + '</div>' +
                '<h3>' + esc(item.title) + '</h3>' +
                '<p>' + esc(item.desc) + '</p>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>' +

        '<section class="b2b-offerings-section">' +
          '<div class="b2b-wrap">' +
            '<h2>' + esc(pg.offerings.title) + '</h2>' +
            '<p class="b2b-subtext">' + esc(pg.offerings.subtitle) + '</p>' +
            '<div class="b2b-offerings-grid">' +
              pg.offerings.items.map(function (o) {
                return '<div class="b2b-offering-card">' +
                  '<div class="b2b-offering-icon" aria-hidden="true">' + b2bSvgIcon(o.icon) + '</div>' +
                  '<div><h3>' + esc(o.title) + '</h3><p>' + esc(o.desc) + '</p></div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="b2b-step-section">' +
          '<div class="b2b-wrap">' +
            '<h2>' + esc(pg.steps.title) + '</h2>' +
            '<p class="b2b-subtext">' + esc(pg.steps.subtitle) + '</p>' +
            '<div class="b2b-step-wrapper">' +
              pg.steps.items.map(function (st, idx) {
                var media = '<div class="b2b-step-media"><img src="' + esc(st.image) + '" alt="' + esc(st.title) + '" loading="lazy"></div>';
                var num = '<div class="b2b-step-number">' + st.num + '</div>';
                var content = '<div class="b2b-step-content"><h3>' + esc(st.title) + '</h3><p>' + esc(st.desc) + '</p></div>';
                return '<div class="b2b-step-row">' + (idx % 2 === 0 ? media + num + content : content + num + media) + '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="b2b-project-section" id="b2bProjectSection">' +
          '<div class="b2b-project-wrapper">' +
            '<div class="b2b-project-left">' +
              '<h2>' + esc(pg.cta.title) + '</h2>' +
              '<p class="b2b-subtext">' + esc(pg.cta.subtitle) + '</p>' +
              '<ul>' + pg.cta.bullets.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>' +
            '</div>' +
            b2bFormBox({ id: 'b2bBottomForm', boxClass: 'b2b-form-box b2b-form-box--bottom', headingTag: 'h3' }) +
          '</div>' +
        '</section>' +

        '<section class="b2b-faq-section">' +
          '<h2>FAQs</h2>' +
          '<div class="b2b-faq-list">' +
            pg.faqs.map(function (f, i) {
              var on = i === 0;
              return '<div class="b2b-faq-item' + (on ? ' is-open' : '') + '">' +
                '<button type="button" class="b2b-faq-q" aria-expanded="' + (on ? 'true' : 'false') + '">' +
                  '<span>' + esc(f.q) + '</span>' +
                  '<span class="b2b-faq-icon" aria-hidden="true">' + (on ? '−' : '+') + '</span>' +
                '</button>' +
                '<div class="b2b-faq-a"><p>' + esc(f.a) + '</p></div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>' +
      '</div>';

    var propBtn = document.getElementById('b2bProposalBtn');
    if (propBtn) {
      propBtn.onclick = function () {
        var box = document.getElementById('b2bBottomForm') || document.getElementById('b2bHeroForm');
        if (box) {
          box.scrollIntoView({ behavior: 'smooth', block: 'center' });
          var first = box.querySelector('input[name="name"]');
          if (first) setTimeout(function () { first.focus(); }, 350);
        }
      };
    }

    $$('.b2b-faq-q', app).forEach(function (btn) {
      btn.onclick = function () {
        var item = btn.closest('.b2b-faq-item');
        var open = item.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        var icon = btn.querySelector('.b2b-faq-icon');
        if (icon) icon.textContent = open ? '−' : '+';
      };
    });

    bindAjaxForms(app);
    setMeta('B2B Solutions — Ahuja Atelier Art', pg.intro);
  }

  function googleGIcon() {
    return '<svg class="gr-g-icon" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.58-5.15 3.58-8.84Z"/>' +
      '<path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.87-3.01c-1.07.72-2.44 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.1A12 12 0 0 0 12 24Z"/>' +
      '<path fill="#FBBC05" d="M5.27 14.28A7.22 7.22 0 0 1 4.89 12c0-.79.14-1.56.38-2.28V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.1Z"/>' +
      '<path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4 3.1C6.22 6.86 8.87 4.75 12 4.75Z"/>' +
    '</svg>';
  }

  function renderReviewPill(rev, idx, activeIdx, dupTag) {
    var stars = I.star.repeat(Math.max(1, Math.min(5, Math.round(Number(rev.rating) || 5))));
    var isOn = idx === activeIdx;
    return '<button type="button" class="review-pill' + (isOn ? ' is-on' : '') + '" data-rev-idx="' + idx + '"' + (dupTag ? ' aria-hidden="true" tabindex="-1"' : '') + '>' +
      '<span class="review-pill__top">' + googleGIcon() + '<span class="review-pill__stars">' + stars + '</span>' +
        '<b>' + esc(rev.author_name || 'Google Customer') + '</b>' +
        (rev.relative_time ? '<small>' + esc(rev.relative_time) + '</small>' : '') +
      '</span>' +
      '<span class="review-pill__quote">“' + esc(rev.text || '') + '”</span>' +
    '</button>';
  }

  var RG_WIDGET_ID = '960d9670-3116-4954-bfa7-551b9500eca3';
  var cachedWidgetSummary = {
    rating: '5.0',
    count: 5,
    url: 'https://reviewswidget.app/g/' + RG_WIDGET_ID
  };
  var FALLBACK_WIDGET_REVIEWS = [
    { author: 'Rahul Bajaj', rating: 5, text: 'Got this painting for my living room, feels amazing! The owners are professional and polite', meta: '5.0 · Google Verified Review' },
    { author: 'Tanushree Nangia', rating: 5, text: 'Not usually someone who writes reviews, but I genuinely liked the canvas artwork. The detailing is beautiful and it looks even better when displayed.', meta: '5.0 · Google Verified Review' },
    { author: 'Pooja Madan', rating: 5, text: 'Really nice experience. Loved the artwork, the colours, and the overall finishing. Wishing Ahuja Atelier Art lots of success!', meta: '5.0 · Google Verified Review' },
    { author: 'Kanishka Arora', rating: 5, text: 'Had a lovely experience with Ahuja Atelier Art. The creativity and attention to detail are really impressive. You can see the passion behind the work. Wishing them lots of success!', meta: '5.0 · Google Verified Review' },
    { author: 'Chahat Sekhri', rating: 5, text: 'Very professional and passionate about their work. The overall experience was pleasant, and the attention to detail really stood out.', meta: '5.0 · Google Verified Review' }
  ];
  var cachedWidgetReviews = FALLBACK_WIDGET_REVIEWS.slice();

  function parseReviewLine(rawAuthorLine) {
    var txt = String(rawAuthorLine || '').trim();
    var ratingMatch = txt.match(/([0-5](?:\.\d+)?)\s*\/\s*5/);
    var rating = ratingMatch ? Math.max(1, Math.min(5, Math.round(Number(ratingMatch[1])))) : 5;
    var author = txt.replace(/\s*[–—-]\s*[0-5](?:\.\d+)?\s*\/\s*5.*$/, '').trim() || 'Verified Collector';
    return { author: author, rating: rating };
  }

  function extractReviewGridData() {
    var rgNode = document.querySelector('#rgSeed [data-reviewgrid="' + RG_WIDGET_ID + '"]') ||
      document.querySelector('[data-reviewgrid="' + RG_WIDGET_ID + '"]');
    var summary = {
      rating: cachedWidgetSummary.rating,
      count: cachedWidgetSummary.count,
      url: cachedWidgetSummary.url
    };
    if (!rgNode) return { summary: summary, reviews: cachedWidgetReviews.slice() };

    var linkEl = rgNode.querySelector('a[href*="reviewswidget"]');
    if (linkEl && linkEl.href) {
      summary.url = linkEl.href;
      cachedWidgetSummary.url = linkEl.href;
    }

    var fb = rgNode.querySelector('[data-rg-fallback]');
    if (fb) {
      var metaP = fb.querySelector('p:nth-child(2)');
      if (metaP) {
        var rM = metaP.textContent.match(/Rated\s+([0-9.]+)\s+out\s+of\s+5/i);
        var cM = metaP.textContent.match(/from\s+(\d+)\s+reviews/i);
        if (rM) { summary.rating = Number(rM[1]).toFixed(1); cachedWidgetSummary.rating = summary.rating; }
        if (cM) { summary.count = Number(cM[1]); cachedWidgetSummary.count = summary.count; }
      }
      var items = Array.prototype.slice.call(fb.querySelectorAll('ul > li')).map(function (li) {
        var ps = li.querySelectorAll('p');
        var text = (ps[0] ? ps[0].textContent : li.textContent || '').trim();
        var info = parseReviewLine(ps[1] ? ps[1].textContent : '');
        return text ? { author: info.author, rating: info.rating, text: text, meta: info.rating + '.0 · Google Verified Review' } : null;
      }).filter(Boolean);
      if (items.length) {
        cachedWidgetReviews = items.slice();
        return { summary: summary, reviews: items };
      }
    }

    // Extract reviews if ReviewGrid embed.js hydrated custom DOM or Shadow DOM nodes
    var roots = [rgNode];
    if (rgNode.shadowRoot) roots.unshift(rgNode.shadowRoot);
    var liveItems = [];
    for (var ri = 0; ri < roots.length && !liveItems.length; ri++) {
      var liveNodes = Array.prototype.slice.call(roots[ri].querySelectorAll('.rg-card, [class*="review" i], [class*="card" i], li, article'));
      liveNodes.forEach(function (el) {
        if (el.querySelector('.rg-card, [class*="review" i], [class*="card" i]')) return;
        var textEl = el.querySelector('.rg-text, .rg-quote, [class*="text" i], [class*="body" i], [class*="content" i], blockquote, p');
        var authorEl = el.querySelector('.rg-author, .rg-name, [class*="author" i], [class*="name" i], h3, h4, strong');
        var quote = (textEl ? textEl.textContent : '').trim();
        var author = (authorEl ? authorEl.textContent : '').trim();
        if (quote.length >= 16 && quote !== author) {
          liveItems.push({ author: author || 'Verified Collector', rating: 5, text: quote, meta: '5.0 · Google Verified Review' });
        }
      });
    }
    if (liveItems.length) {
      cachedWidgetReviews = liveItems.slice();
      summary.count = Math.max(summary.count || 0, liveItems.length);
      return { summary: summary, reviews: liveItems };
    }

    return { summary: summary, reviews: cachedWidgetReviews.slice() };
  }

  // Capture [data-rg-fallback] immediately at boot before async AASupabase.init() or embed.js mutates #rgSeed
  extractReviewGridData();

  function collectorInitials(name) {
    var parts = String(name || 'AA').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'AA';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function mountGoogleReviews(containerId) {
    var box = document.getElementById(containerId);
    if (!box) return;
    var rgSeed = document.getElementById('rgSeed');
    var idx = 0;
    var paused = false;
    var supaReviews = null;

    function colsCount() {
      if (window.innerWidth <= 640) return 1;
      if (window.innerWidth <= 1023) return 2;
      return 3;
    }

    function activeData() {
      var data = extractReviewGridData();
      if (supaReviews && supaReviews.reviews && supaReviews.reviews.length) {
        return {
          summary: {
            rating: supaReviews.rating ? Number(supaReviews.rating).toFixed(1) : data.summary.rating,
            count: supaReviews.totalReviews || supaReviews.reviews.length,
            url: supaReviews.placeUrl || data.summary.url
          },
          reviews: supaReviews.reviews.map(function (r) {
            var stars = Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5)));
            return {
              author: r.author_name || 'Verified Collector',
              rating: stars,
              text: r.text || '',
              meta: (r.relative_time ? r.relative_time + ' · ' : '') + 'Google Verified Review'
            };
          }).filter(function (r) { return r.text; })
        };
      }
      return data;
    }

    function syncPosition(total) {
      var track = box.querySelector('.tc-track');
      if (!track) return;
      var maxIdx = Math.max(0, total - colsCount());
      if (idx > maxIdx) idx = 0;
      if (idx < 0) idx = maxIdx;
      track.style.transform = 'translate3d(calc(-' + idx + ' * (100% + var(--tc-gap)) / var(--tc-cols)), 0, 0)';
      $$('.tc-dot', box).forEach(function (dot, dIdx) {
        var on = dIdx === idx;
        dot.classList.toggle('is-active', on);
        dot.setAttribute('aria-current', on ? 'true' : 'false');
      });
    }

    function renderCarousel() {
      if (!document.body.contains(box)) return;
      var data = activeData();
      var reviews = data.reviews;
      if (!reviews.length) return;

      var cols = colsCount();
      var maxIdx = Math.max(0, reviews.length - cols);
      if (idx > maxIdx) idx = 0;

      var cardsHTML = reviews.map(function (rev) {
        var stars = I.star.repeat(Math.max(1, Math.min(5, rev.rating || 5)));
        return '<div class="tc-slide"><article class="tc-card">' +
          '<div class="tc-card__top">' +
            '<div class="tc-stars" aria-label="' + esc(String(rev.rating || 5)) + ' out of 5 stars">' + stars + '</div>' +
            '<span class="tc-google-pill">' + googleGIcon() + ' Google</span>' +
          '</div>' +
          '<blockquote class="tc-quote">“' + esc(rev.text) + '”</blockquote>' +
          '<footer class="tc-author">' +
            '<span class="tc-avatar" aria-hidden="true">' + esc(collectorInitials(rev.author)) + '</span>' +
            '<div><b>' + esc(rev.author) + '</b><small>' + esc(rev.meta || 'Google Verified Review') + '</small></div>' +
          '</footer>' +
        '</article></div>';
      }).join('');

      var dotsHTML = '';
      for (var d = 0; d <= maxIdx; d++) {
        dotsHTML += '<button type="button" class="tc-dot' + (d === idx ? ' is-active' : '') + '" data-tc-dot="' + d + '" aria-label="Go to review set ' + (d + 1) + '"></button>';
      }

      box.innerHTML = '<div class="tc-summary">' +
        '<div class="tc-summary__left">' +
          '<span class="tc-summary__badge">' + googleGIcon() + '</span>' +
          '<div>' +
            '<div class="tc-summary__score"><b>' + esc(data.summary.rating) + '</b><span class="tc-summary__stars" aria-label="' + esc(data.summary.rating) + ' out of 5 stars">' + I.star.repeat(5) + '</span></div>' +
            '<span class="tc-summary__meta">Ahuja Atelier Art · Rated ' + esc(data.summary.rating) + '/5 across ' + esc(String(data.summary.count || reviews.length)) + ' Google reviews</span>' +
          '</div>' +
        '</div>' +
        '<a class="btn btn--outline btn--sm" href="' + esc(data.summary.url) + '" target="_blank" rel="noopener">Read on Google ' + I.arrow + '</a>' +
      '</div>' +
      '<div class="tc-carousel" role="region" aria-roledescription="carousel" aria-label="Collector Google reviews">' +
        '<div class="tc-viewport"><div class="tc-track">' + cardsHTML + '</div></div>' +
        (maxIdx > 0
          ? '<div class="tc-controls">' +
              '<button type="button" class="tc-nav-btn" data-tc-prev aria-label="Previous reviews"><svg class="icon" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg></button>' +
              '<div class="tc-dots">' + dotsHTML + '</div>' +
              '<button type="button" class="tc-nav-btn" data-tc-next aria-label="Next reviews"><svg class="icon" viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg></button>' +
            '</div>'
          : '') +
      '</div>';

      syncPosition(reviews.length);

      var prev = box.querySelector('[data-tc-prev]');
      var next = box.querySelector('[data-tc-next]');
      if (prev) prev.onclick = function () { idx--; syncPosition(reviews.length); };
      if (next) next.onclick = function () { idx++; syncPosition(reviews.length); };
      $$('[data-tc-dot]', box).forEach(function (dot) {
        dot.onclick = function () { idx = +dot.dataset.tcDot; syncPosition(reviews.length); };
      });

      var viewport = box.querySelector('.tc-viewport');
      if (viewport) {
        var touchStartX = 0;
        var touchStartY = 0;
        viewport.addEventListener('touchstart', function (e) {
          paused = true;
          touchStartX = e.changedTouches[0].clientX;
          touchStartY = e.changedTouches[0].clientY;
        }, { passive: true });
        viewport.addEventListener('touchend', function (e) {
          var dx = e.changedTouches[0].clientX - touchStartX;
          var dy = e.changedTouches[0].clientY - touchStartY;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
            idx += dx < 0 ? 1 : -1;
            syncPosition(reviews.length);
          }
          paused = false;
        }, { passive: true });
      }

      var carousel = box.querySelector('.tc-carousel');
      if (carousel) {
        carousel.onmouseenter = function () { paused = true; };
        carousel.onmouseleave = function () { paused = false; };
        carousel.onfocusin = function () { paused = true; };
        carousel.onfocusout = function () { paused = false; };
      }
    }

    renderCarousel();

    // Preserve live updates if ReviewGrid embed.js updates #rgSeed or Supabase returns reviews
    var lastCols = colsCount();
    var onResize = function () {
      var nextCols = colsCount();
      if (nextCols !== lastCols) {
        lastCols = nextCols;
        renderCarousel();
      }
    };
    window.addEventListener('resize', onResize, { passive: true });

    var obs = (rgSeed && typeof MutationObserver !== 'undefined')
      ? new MutationObserver(function () { renderCarousel(); })
      : null;
    if (obs) obs.observe(rgSeed, { childList: true, subtree: true });

    if (window.__rgData && window.__rgData[RG_WIDGET_ID] && typeof window.__rgData[RG_WIDGET_ID].then === 'function') {
      window.__rgData[RG_WIDGET_ID].then(function (payload) {
        if (!payload || !Array.isArray(payload.reviews) || !payload.reviews.length) return;
        var mapped = payload.reviews.map(function (r) {
          var stars = Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5)));
          return {
            author: r.author_name || 'Verified Collector',
            rating: stars,
            text: (r.text || '').trim(),
            meta: stars + '.0 · Google Verified Review'
          };
        }).filter(function (r) { return r.text; });
        if (!mapped.length) return;
        cachedWidgetReviews = mapped;
        if (payload.aggregate) {
          var avg = payload.aggregate.display_avg_rating != null ? payload.aggregate.display_avg_rating : payload.aggregate.avg_rating;
          var cnt = payload.aggregate.display_review_count != null ? payload.aggregate.display_review_count : payload.aggregate.review_count;
          if (avg) cachedWidgetSummary.rating = Number(avg).toFixed(1);
          if (cnt) cachedWidgetSummary.count = Number(cnt);
        }
        renderCarousel();
      }).catch(function () {});
    }

    if (window.AASupabase && typeof window.AASupabase.getGoogleReviews === 'function') {
      window.AASupabase.getGoogleReviews(false).then(function (res) {
        if (res && !res.error && Array.isArray(res.reviews) && res.reviews.length) {
          supaReviews = res;
          renderCarousel();
        }
      }).catch(function () {});
    }

    var prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var autoTimer = prefersReduced ? null : setInterval(function () {
      if (!paused && document.body.contains(box)) {
        var total = activeData().reviews.length;
        if (total > colsCount()) {
          idx++;
          syncPosition(total);
        }
      }
    }, 5200);

    after(function () {
      if (autoTimer) clearInterval(autoTimer);
      if (obs) obs.disconnect();
      window.removeEventListener('resize', onResize);
    });
  }

  function pageTestimonials(pg) {
    app.innerHTML = '<div class="wrap"><div class="page-head"><p class="eyebrow">' + esc(pg.eyebrow) + '</p><h1>' + esc(pg.title) + '</h1><p class="lede">' + esc(pg.intro) + '</p></div>' +
      '<div id="pageReviewsMount" style="padding-bottom:60px"></div></div>';
    mountGoogleReviews('pageReviewsMount');
    setMeta(pg.title, pg.intro);
  }

  function pageContact(pg) {
    app.innerHTML = '<div class="wrap"><div class="page-head"><p class="eyebrow">' + esc(pg.eyebrow) + '</p><h1>' + esc(pg.title) + '</h1><p class="lede">' + esc(pg.intro) + '</p></div>' +
      '<div class="contact-grid" style="padding-bottom:60px"><div><div class="contact-cards">' +
        '<a class="contact-card" href="' + wa('Hi Ahuja Atelier Art, I would like some help.') + '" target="_blank" rel="noopener"><div><b>WhatsApp</b><span>' + esc(S.phone) + '</span></div>' + I.wa + '</a>' +
        '<a class="contact-card" href="mailto:' + S.email + '"><div><b>Email</b><span>' + esc(S.email) + '</span></div>' + I.mail + '</a>' +
        '<a class="contact-card" href="' + S.instagram + '" target="_blank" rel="noopener"><div><b>Instagram</b><span>' + esc(S.instagramHandle) + '</span></div>' + I.instagram + '</a>' +
        '<div class="contact-card"><div><b>Studio hours</b><span>Mon–Sat · 10 am – 7 pm IST</span></div>' + I.pin + '</div>' +
      '</div>' + pg.sections.map(function (s) { return '<div style="margin-top:24px"><h3 style="font-size:22px">' + esc(s.h) + '</h3>' + s.p.map(function (p) { return '<p class="small" style="margin-top:8px">' + esc(p) + '</p>'; }).join('') + '</div>'; }).join('') + '</div>' +
      '<div><h2 style="font-size:clamp(24px,2.4vw,32px);margin-bottom:12px">Send a note</h2><p class="small" style="margin-bottom:18px">We answer within one working day.</p>' +
        '<form name="contact" data-ajax class="form-grid"><input type="hidden" name="form-name" value="contact">' +
        '<div class="field"><label>Name</label><input name="name" required></div>' +
        '<div class="field"><label>Phone / WhatsApp</label><input name="phone" required type="tel"></div>' +
        '<div class="field field--full"><label>Email</label><input name="email" type="email"></div>' +
        '<div class="field field--full"><label>Message</label><textarea name="message" required placeholder="What are you looking for?"></textarea></div>' +
        '<div class="field field--full"><button class="btn" type="submit">Send message ' + I.arrow + '</button><p class="form-note">We reply within one working day and never share your details.</p></div></form></div>' +
      '</div></div>';
    bindAjaxForms(app);
    setMeta(pg.title, pg.intro);
  }

  function pageFaqs() {
    var groups = [];
    S.faqs.forEach(function (f) { if (!groups[f.g]) groups[f.g] = []; groups[f.g].push(f); });
    app.innerHTML = '<div class="wrap"><div class="page-head"><p class="eyebrow">Help center</p><h1>Questions, <em>answered.</em></h1><p class="lede">Sizes, frames, delivery and care. If your question is not here, the studio is one message away.</p></div>' +
      '<div class="page-body--split" style="padding-bottom:60px"><aside class="page-aside"><h2>Still unsure?</h2><p>Send a photo of the wall and its width. We will suggest three pieces at the right scale.</p><div style="margin-top:18px"><a class="btn btn--wa" href="' + wa('Hi Ahuja Atelier Art, I have a question.') + '" target="_blank" rel="noopener">WhatsApp the studio</a></div></aside>' +
      '<div>' + Object.keys(groups).map(function (g) {
        return '<div style="margin-bottom:28px"><p class="eyebrow" style="margin-bottom:10px">' + esc(g) + '</p><div class="faq-list">' + groups[g].map(function (f) {
          return '<details><summary><span>' + esc(f.q) + '</span></summary><p>' + esc(f.a) + '</p></details>';
        }).join('') + '</div></div>';
      }).join('') + '</div></div></div>';
    bindFaqClicks(app);
    setMeta("FAQ's", 'Answers about orders, frames, shipping, returns and caring for your canvas.', {
      schema: {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: (S.faqs || []).slice(0, 20).map(function (f) {
          return {
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: { '@type': 'Answer', text: f.a }
          };
        })
      }
    });
  }

  function pageBlog() {
    var posts = S.blog.slice().sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
    app.innerHTML = '<div class="wrap"><div class="page-head"><p class="eyebrow">The journal</p><h1>Notes on art, <br><em>rooms and making.</em></h1><p class="lede">Practical guides from the studio — scale, frames, gallery walls and the stories behind the collections.</p></div>' +
      '<div class="blog-grid" style="padding-bottom:60px">' + posts.map(function (b) {
        return '<a class="blog-card reveal" href="#/blogs/news/' + b.slug + '"><span class="blog-card__media"><img src="' + b.img + '" alt="' + esc(b.title) + '" loading="lazy"></span>' +
          '<span class="meta"><span>' + esc(b.date) + '</span><span>' + esc(b.read) + '</span></span><h3>' + esc(b.title) + '</h3><p>' + esc(b.excerpt) + '</p></a>';
      }).join('') + '</div></div>';
    initReveal(app);
    setMeta('Journal', 'Notes on canvas art, framing and styling Indian homes.');
  }

  function pageBlogPost(slug) {
    var b = S.blog.filter(function (x) { return x.slug === slug; })[0];
    if (!b) return notFound();
    var hasMaterials = Boolean(b.materials && b.materials.length);
    var hasGalleryGuide = Boolean(b.galleryBlueprint);
    var hasBuyingSections = Boolean(hasMaterials || b.frameGuide || b.sizeGuideRooms || b.popularPicks || b.faq);
    var isGuide = Boolean(b.video || (b.steps && b.steps.length) || b.infographic || hasBuyingSections || hasGalleryGuide);
    var leadMedia = (hasMaterials || hasGalleryGuide)
      ? ''
      : (b.video
          ? '<figure class="blog-video-wrap"><video src="' + esc(b.video) + '"' + (b.videoPoster ? ' poster="' + esc(b.videoPoster) + '"' : '') + ' controls playsinline preload="auto"></video><figcaption>Studio film · Watch how your museum-quality canvas is made in 6 systematic steps (31 sec)</figcaption></figure>'
          : '<img src="' + b.img + '" alt="' + esc(b.title) + '">');
    var guideNavHTML = hasBuyingSections
      ? '<nav class="bg-nav" aria-label="Buying guide sections">' +
          (hasMaterials ? '<button type="button" class="bg-nav__btn is-on" data-bg-jump="bgSec-materials">Materials</button>' : '') +
          (b.frameGuide ? '<button type="button" class="bg-nav__btn" data-bg-jump="bgSec-frames">Frames</button>' : '') +
          (b.sizeGuideRooms ? '<button type="button" class="bg-nav__btn" data-bg-jump="bgSec-size">Size Guide</button>' : '') +
          (b.popularPicks ? '<button type="button" class="bg-nav__btn" data-bg-jump="bgSec-picks">Popular Picks</button>' : '') +
          (b.faq ? '<button type="button" class="bg-nav__btn" data-bg-jump="bgSec-faq">FAQ</button>' : '') +
        '</nav>'
      : '';
    var materialsHTML = hasMaterials
      ? '<section class="bg-section" id="bgSec-materials"><div class="bg-sec-head"><p class="eyebrow">01 · Substrates</p><h2>Choose your <em>material.</em></h2></div><div class="mat-journal" data-mat-journal>' +
          '<div class="mat-jtabs" role="tablist" aria-label="Material options">' +
            '<button type="button" class="mat-jtab is-on" data-mat-tab="all" role="tab" aria-selected="true">All Materials</button>' +
            b.materials.map(function (m) {
              return '<button type="button" class="mat-jtab" data-mat-tab="' + esc(m.id) + '" role="tab" aria-selected="false">' + esc(m.tab) + '</button>';
            }).join('') +
          '</div>' +
          '<div class="mat-jcards">' + b.materials.map(function (m) {
            return '<section class="mat-jcard" data-mat-card="' + esc(m.id) + '">' +
              '<div class="mat-jcard__media"><img src="' + esc(m.img) + '" alt="' + esc(m.title) + '"></div>' +
              '<div class="mat-jcard__body">' +
                '<span class="mat-jbadge">' + esc(m.badge) + '</span>' +
                '<h2>' + esc(m.title) + '</h2>' +
                '<p class="mat-jdesc">' + esc(m.desc) + '</p>' +
                '<dl class="mat-jspecs">' + m.specs.map(function (sp) {
                  return '<div class="mat-jspec"><dt>' + esc(sp.k) + '</dt><dd>' + esc(sp.v) + '</dd></div>';
                }).join('') + '</dl>' +
                '<p class="mat-jverdict"><b>Verdict:</b> ' + esc(m.verdict) + '</p>' +
              '</div>' +
            '</section>';
          }).join('') + '</div>' +
        '</div></section>'
      : '';
    var framesGuideHTML = b.frameGuide
      ? '<section class="bg-section" id="bgSec-frames"><div class="bg-sec-head"><p class="eyebrow">02 · Framing &amp; Finishes</p><h2>Frames &amp; <em>construction details.</em></h2></div>' +
          '<div class="bg-frame-grid">' + b.frameGuide.cards.map(function (fc, idx) {
            var vars = fc.variants || [];
            var v0 = vars[0] || {};
            var swBtns = vars.length > 1
              ? '<div class="bg-fcard__swatches">' + vars.map(function (v, vi) {
                  return '<button type="button" class="bg-fswatch' + (vi === 0 ? ' is-on' : '') + '" data-bg-fvar="' + idx + '" data-bg-img="' + esc(v.img) + '">' + esc(v.label) + '</button>';
                }).join('') + '</div>'
              : '';
            return '<article class="bg-fcard" data-bg-fcard="' + idx + '">' +
              '<div class="bg-fcard__media"><img src="' + esc(v0.img || '') + '" alt="' + esc(fc.title) + '" loading="lazy"></div>' +
              '<div class="bg-fcard__body">' +
                '<span class="bg-fcard__compat">' + esc(fc.compat) + '</span>' +
                '<h3>' + esc(fc.title) + '</h3>' +
                '<small class="bg-fcard__sub">' + esc(fc.sub) + '</small>' +
                swBtns +
                '<p>' + esc(fc.desc) + '</p>' +
              '</div>' +
            '</article>';
          }).join('') + '</div>' +
          (b.frameGuide.construction ? frameConstructionGridHTML(b.frameGuide.construction, false) : '') +
        '</section>'
      : '';
    var sizeGuideHTML = b.sizeGuideRooms
      ? '<section class="bg-section" id="bgSec-size"><div class="bg-sec-head"><p class="eyebrow">03 · Scale &amp; Proportions</p><h2>Size guide by <em>room.</em></h2><p class="bg-sec-lede">' + esc(b.sizeGuideRooms.rule) + '</p></div>' +
          '<div class="bg-room-grid">' + b.sizeGuideRooms.rooms.map(function (r) {
            return '<div class="bg-room-card">' +
              '<div class="bg-room-card__top"><h3>' + esc(r.room) + '</h3><span>' + esc(r.placement) + '</span></div>' +
              '<div class="bg-room-card__sizes"><b>Recommended:</b> ' + esc(r.sizes) + '</div>' +
              '<div class="bg-room-card__pop"><span>Most popular</span><strong>' + esc(r.popular) + '</strong></div>' +
              '<p>' + esc(r.note) + '</p>' +
            '</div>';
          }).join('') + '</div>' +
          '<div class="bg-quick-links"><a class="btn btn--outline" href="#/pages/gallery-wall">Plan a Gallery Wall ' + I.arrow + '</a><a class="btn btn--outline" href="#/pages/custom-design">Preview in Custom Studio ' + I.arrow + '</a></div>' +
          (b.qualityPromise ? trustedQualitySupportHTML(b.qualityPromise) : '') +
        '</section>'
      : '';
    var popularPicksHTML = (b.popularPicks && b.popularPicks.length)
      ? '<section class="bg-section" id="bgSec-picks"><div class="bg-sec-head"><p class="eyebrow">04 · Curated Combinations</p><h2>Popular studio <em>picks.</em></h2></div>' +
          '<div class="bg-picks-grid">' + b.popularPicks.map(function (pk) {
            return '<article class="bg-pick-card">' +
              '<span class="bg-pick-card__tag">' + esc(pk.room) + '</span>' +
              '<h3>' + esc(pk.combo) + '</h3>' +
              '<small class="bg-pick-card__size">Best sizes: ' + esc(pk.size) + '</small>' +
              '<p>' + esc(pk.desc) + '</p>' +
            '</article>';
          }).join('') + '</div>' +
        '</section>'
      : '';
    var faqGuideHTML = (b.faq && b.faq.length)
      ? '<section class="bg-section" id="bgSec-faq"><div class="bg-sec-head"><p class="eyebrow">05 · Help &amp; Care</p><h2>Frequently asked <em>questions.</em></h2></div>' +
          '<div class="faq-list">' + b.faq.map(function (f) {
            return '<details><summary><span>' + esc(f.q) + '</span></summary><p>' + esc(f.a) + '</p></details>';
          }).join('') + '</div>' +
        '</section>'
      : '';
    var stepsHTML = (b.steps && b.steps.length)
      ? '<div class="blog-steps">' + b.steps.map(function (st, idx) {
          return '<section class="blog-step' + (idx % 2 === 1 ? ' is-flip' : '') + '">' +
            '<div class="blog-step__media"><img src="' + esc(st.img) + '" alt="Step ' + esc(st.num) + ' — ' + esc(st.title) + '" loading="lazy"></div>' +
            '<div class="blog-step__copy">' +
              '<span class="blog-step__num">Step ' + esc(st.num) + (st.tag ? ' · ' + esc(st.tag) + '' : '') + '</span>' +
              '<h2>' + esc(st.title) + '</h2>' +
              '<p>' + esc(st.text) + '</p>' +
            '</div>' +
          '</section>';
        }).join('') + '</div>'
      : '';
    var infoHTML = b.infographic
      ? '<figure class="blog-infographic"><img src="' + esc(b.infographic) + '" alt="Ahuja Atelier Art 6-step canvas craft overview" loading="lazy"><figcaption>At a glance — All 6 production steps and 380 GSM museum-quality matte canvas standards</figcaption></figure>'
      : '';
    var highlightsHTML = (b.highlights && b.highlights.length)
      ? '<div class="blog-highlights">' + b.highlights.map(function (h) {
          return '<div class="blog-hl-card"><b>' + esc(h.t) + '</b><small>' + esc(h.d) + '</small></div>';
        }).join('') + '</div>'
      : '';
    var galleryBlueprintHTML = '';
    if (hasGalleryGuide) {
      var gb = b.galleryBlueprint;
      var fms = gb.formations || [];
      function schematicHTML(shape) {
        if (shape === 'duo') return '<div class="gw-sch gw-sch--duo"><span></span><span></span></div>';
        if (shape === 'triptych') return '<div class="gw-sch gw-sch--tri"><span></span><span></span><span></span></div>';
        if (shape === 'quad') return '<div class="gw-sch gw-sch--quad"><span></span><span></span><span></span><span></span></div>';
        return '<div class="gw-sch gw-sch--cluster"><span class="is-main"></span><span></span><span></span><span></span><span></span></div>';
      }
      galleryBlueprintHTML = '<section class="gw-bp" data-gw-bp>' +
        (gb.heroImg ? '<figure class="gw-lead-hero"><img src="' + esc(gb.heroImg) + '" alt="' + esc(b.title) + '"><figcaption>' + esc(gb.heroCaption || '') + '</figcaption></figure>' : '') +
        (gb.roomInspo ? '<div class="bg-section"><div class="bg-sec-head"><p class="eyebrow">01 · Start With Your Wall</p><h2>Four spaces where gallery walls <em>shine.</em></h2></div>' +
          '<div class="gw-room-strip">' + gb.roomInspo.map(function (rm) {
            return '<article class="gw-inspo-card"><div class="gw-inspo-card__media"><img src="' + esc(rm.img) + '" alt="' + esc(rm.title) + '" loading="lazy"></div><div class="gw-inspo-card__body"><span class="bg-pick-card__tag">' + esc(rm.sub) + '</span><h3>' + esc(rm.title) + '</h3><p>' + esc(rm.desc) + '</p></div></article>';
          }).join('') + '</div></div>' : '') +
        '<div class="bg-section"><div class="bg-sec-head"><p class="eyebrow">02 · Pick a Layout</p><h2>Choose an arrangement <em>that fits your furniture.</em></h2></div>' +
          '<div class="gw-bp__tabs" role="tablist" aria-label="Gallery wall formations">' + fms.map(function (fm, idx) {
            return '<button type="button" class="gw-bp__tab' + (idx === 0 ? ' is-on' : '') + '" data-gwf-tab="' + esc(fm.id) + '" role="tab" aria-selected="' + (idx === 0 ? 'true' : 'false') + '">' + esc(fm.tab) + '</button>';
          }).join('') + '</div>' +
          fms.map(function (fm, idx) {
            return '<div class="gw-bp__panel" data-gwf-panel="' + esc(fm.id) + '"' + (idx === 0 ? '' : ' hidden') + '>' +
              '<div class="gw-bp__media"><img src="' + esc(fm.img) + '" alt="' + esc(fm.title) + '"></div>' +
              '<div class="gw-bp__copy">' +
                '<div class="gw-bp__head"><div><span class="mat-jbadge">' + esc(fm.tag) + '</span><h2>' + esc(fm.title) + '</h2></div>' + schematicHTML(fm.layoutShape) + '</div>' +
                '<p class="gw-bp__desc">' + esc(fm.desc) + '</p>' +
                '<dl class="mat-jspecs">' + fm.specs.map(function (sp) {
                  return '<div class="mat-jspec"><dt>' + esc(sp.k) + '</dt><dd>' + esc(sp.v) + '</dd></div>';
                }).join('') + '</dl>' +
                '<div class="gw-bp__actions"><a class="btn" href="#/pages/gallery-wall">Plan this layout at true scale ' + I.arrow + '</a><a class="btn btn--outline" href="#/collections/gallery-walls-artworks">Shop curated sets</a></div>' +
              '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
        (gb.cheatSheet ? '<div class="bg-section"><div class="bg-sec-head"><p class="eyebrow">03 · Quick Proportions Cheat Sheet</p><h2>Numbers you can rely on <em>without guessing.</em></h2></div>' +
          '<div class="gw-cheat-grid">' + gb.cheatSheet.map(function (cs) {
            return '<div class="gw-cheat-card"><b>' + esc(cs.stat) + '</b><span>' + esc(cs.label) + '</span><p>' + esc(cs.note) + '</p></div>';
          }).join('') + '</div></div>' : '') +
        '<div class="bg-section"><div class="bg-sec-head"><p class="eyebrow">04 · Frame &amp; Material Looks</p><h2>Match one frame or <em>curate a pairing.</em></h2></div>' +
          '<div class="bg-picks-grid">' + gb.pairings.map(function (pr) {
            return '<article class="bg-const-card"><div class="gw-look-media"><img src="' + esc(pr.img) + '" alt="' + esc(pr.title) + '" loading="lazy"></div><div class="bg-const-card__cap" style="text-align:left"><span class="bg-pick-card__tag">' + esc(pr.combo) + '</span><b>' + esc(pr.title) + '</b><p>' + esc(pr.d) + '</p></div></article>';
          }).join('') + '</div></div>' +
        '<div class="bg-section"><div class="bg-sec-head"><p class="eyebrow">05 · Zero-Mistake Hanging</p><h2>Four simple steps from floor <em>to finished wall.</em></h2></div>' +
          '<div class="gw-hang-grid gw-hang-grid--4">' + gb.hangingSteps.map(function (st) {
            return '<div class="gw-hang-card"><span class="gw-hang-num">' + esc(st.n) + '</span><h3>' + esc(st.t) + '</h3><p>' + esc(st.d) + '</p></div>';
          }).join('') + '</div></div>' +
        (gb.faq ? '<div class="bg-section"><div class="bg-sec-head"><p class="eyebrow">06 · Common Questions</p><h2>Quick answers before <em>you hang.</em></h2></div>' +
          '<div class="faq-list">' + gb.faq.map(function (f) {
            return '<details><summary><span>' + esc(f.q) + '</span></summary><p>' + esc(f.a) + '</p></details>';
          }).join('') + '</div></div>' : '') +
      '</section>';
    }

    app.innerHTML = '<div class="wrap"><nav class="crumbs"><a href="#/">Home</a><span>/</span><a href="#/blogs/news">Journal</a><span>/</span><span>' + esc(b.title) + '</span></nav>' +
      '<article class="blog-post' + (isGuide ? ' blog-post--guide' : '') + '"><p class="eyebrow">The journal</p><h1>' + esc(b.title) + '</h1><div class="meta"><span>' + esc(b.date) + '</span><span>' + esc(b.read) + '</span></div>' +
        guideNavHTML + leadMedia + b.body.map(function (p) { return '<p class="blog-post__p">' + esc(p) + '</p>'; }).join('') +
        materialsHTML + framesGuideHTML + sizeGuideHTML + popularPicksHTML + faqGuideHTML + galleryBlueprintHTML + stepsHTML + infoHTML + highlightsHTML +
        '<div style="margin-top:28px;padding:24px;background:var(--bg-2);border:1px solid var(--line)"><p class="eyebrow">The studio</p><h3 style="font-size:26px;margin:6px 0 8px">' + (isGuide ? 'Ready to bring artwork to your wall?' : 'Need help choosing?') + '</h3><p style="font-size:13px;color:var(--muted);margin-bottom:14px">' + (hasGalleryGuide ? 'Use Create Your Gallery Wall to test 2 to 6 pieces above a calibrated 210 cm sofa, or browse ready-paired sets designed in our studio.' : (hasMaterials ? 'Compare Matte Paper and 380 GSM Canvas on any artwork in the gallery, or upload your own file in Custom Canvas Studio with View in room preview.' : (isGuide ? 'Upload your artwork in Custom Canvas Studio for mandatory 380 GSM Museum Quality Print, optional Hand Finished Art, and View in room preview.' : 'Send a photo of the wall and its width. We will shortlist three pieces at the right scale.'))) + '</p><div style="display:flex;gap:10px;flex-wrap:wrap">' + (hasGalleryGuide ? '<a class="btn" href="#/pages/gallery-wall">Open Gallery Wall Planner ' + I.arrow + '</a>' : (isGuide ? '<a class="btn" href="#/pages/custom-design">Upload Custom Art ' + I.arrow + '</a>' : '')) + '<a class="btn btn--outline" href="' + wa(hasGalleryGuide ? 'Hi Ahuja Atelier Art, I read your Gallery Wall blueprint and would like layout advice for my wall.' : 'Hi Ahuja Atelier Art, I read your journal and would like help choosing a material.') + '" target="_blank" rel="noopener">WhatsApp the studio</a></div></div>' +
        '<p style="margin-top:26px"><a class="link-arrow" href="#/blogs/news">' + I.arrowL + ' All journal posts</a></p></article></div>';
    if (hasGalleryGuide) {
      var gwWrap = $('[data-gw-bp]', app);
      if (gwWrap) {
        $$('[data-gwf-tab]', gwWrap).forEach(function (btn) {
          btn.onclick = function () {
            var id = btn.dataset.gwfTab;
            $$('[data-gwf-tab]', gwWrap).forEach(function (t) {
              var on = t === btn;
              t.classList.toggle('is-on', on);
              t.setAttribute('aria-selected', on ? 'true' : 'false');
            });
            $$('[data-gwf-panel]', gwWrap).forEach(function (p2) {
              p2.hidden = p2.dataset.gwfPanel !== id;
            });
          };
        });
      }
      if (gb.faq) bindFaqClicks(app);
    }
    if (hasBuyingSections) {
      $$('[data-bg-jump]', app).forEach(function (btn) {
        btn.onclick = function () {
          $$('[data-bg-jump]', app).forEach(function (x) { x.classList.toggle('is-on', x === btn); });
          var sec = document.getElementById(btn.dataset.bgJump);
          if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
      });
      $$('[data-bg-fvar]', app).forEach(function (btn) {
        btn.onclick = function () {
          var card = app.querySelector('[data-bg-fcard="' + btn.dataset.bgFvar + '"]');
          if (!card) return;
          var imgEl = card.querySelector('.bg-fcard__media img');
          if (imgEl && btn.dataset.bgImg) imgEl.src = btn.dataset.bgImg;
          card.querySelectorAll('[data-bg-fvar]').forEach(function (b2) { b2.classList.toggle('is-on', b2 === btn); });
        };
      });
      bindFaqClicks(app);
    }
    if (hasMaterials) {
      var jWrap = $('[data-mat-journal]', app);
      if (jWrap) {
        $$('[data-mat-tab]', jWrap).forEach(function (btn) {
          btn.onclick = function () {
            var target = btn.dataset.matTab;
            $$('[data-mat-tab]', jWrap).forEach(function (t) {
              var on = t === btn;
              t.classList.toggle('is-on', on);
              t.setAttribute('aria-selected', on ? 'true' : 'false');
            });
            $$('[data-mat-card]', jWrap).forEach(function (card) {
              card.hidden = target !== 'all' && card.dataset.matCard !== target;
            });
          };
        });
      }
    }
    setMeta(b.title, b.excerpt);
  }

  function renderOrderCard(o) {
    var itemsHTML = (o.order_items || o.items || []).map(function (it) {
      return '<div class="order-item-row">' +
        (it.product_image ? '<img src="' + esc(it.product_image) + '" alt="" loading="lazy">' : '<div class="order-item-ph"></div>') +
        '<div class="order-item-info"><b>' + esc(it.product_title) + '</b>' +
          '<small>' + esc(cap(it.orientation || 'portrait')) + ' · ' + esc(it.size_label) + ' · ' + esc(it.frame_name) + ' × ' + it.quantity + '</small></div>' +
        '<div class="order-item-price">' + money(it.line_total_inr != null ? it.line_total_inr : (it.unit_price_inr * it.quantity)) + '</div>' +
      '</div>';
    }).join('');
    var hist = (o.order_status_history || o.history || []).slice().sort(function (a, b) {
      return new Date(b.created_at) - new Date(a.created_at);
    });
    var addr = o.shipping_address;
    var addrText = addr
      ? esc((addr.recipient_name || '') + ' — ' + (addr.line1 || '') + (addr.line2 ? ', ' + addr.line2 : '') + ', ' + (addr.city || '') + ', ' + (addr.state || '') + ' ' + (addr.pincode || ''))
      : '';
    return '<article class="order-card">' +
      '<div class="order-card-head">' +
        '<div><span class="order-num">' + esc(o.order_number) + '</span><span class="order-date">' + esc(formatDateIN(o.created_at)) + ' · ' + esc((o.channel || 'whatsapp').replace('_', ' ')) + '</span></div>' +
        '<div class="order-card-right">' + statusBadgeHTML(o.status) + '<b>' + money(o.total_inr) + '</b></div>' +
      '</div>' +
      (o.status_note ? '<p class="order-status-note">' + esc(o.status_note) + '</p>' : '') +
      (addrText ? '<p class="order-addr"><span>Delivery:</span> ' + addrText + '</p>' : '') +
      '<div class="order-items-list">' + itemsHTML + '</div>' +
      '<div class="order-card-foot">' +
        '<a class="link-arrow" href="' + wa('Hi Ahuja Atelier Art, following up on Order ID: ' + o.order_number) + '" target="_blank" rel="noopener">WhatsApp studio about this order ' + I.arrow + '</a>' +
        (hist.length ? '<details class="order-hist-details"><summary>Status history (' + hist.length + ')</summary><ul class="order-hist-list">' +
          hist.map(function (h) {
            return '<li><b>' + esc((ORDER_STATUS_META[h.new_status] || { label: h.new_status }).label) + '</b><span>' + esc(formatDateIN(h.created_at)) + '</span>' + (h.note ? '<small>' + esc(h.note) + '</small>' : '') + '</li>';
          }).join('') +
        '</ul></details>' : '') +
      '</div>' +
    '</article>';
  }

  function pageAccount(defaultAuthMode) {
    var sbApi = window.AASupabase;
    var st = sbApi ? sbApi.getState() : { configured: false, user: null };

    if (!st.configured) {
      app.innerHTML = '<div class="wrap"><div class="page-head"><p class="eyebrow">Account</p><h1>Account setup pending.</h1><p class="lede">Supabase configuration was not found.</p></div></div>';
      setMeta('Account', 'Ahuja Atelier Art account.');
      return;
    }

    if (st.recoveryMode) {
      renderSetNewPasswordView();
      return;
    }

    if (!st.user) {
      renderAuthView(defaultAuthMode || 'login');
      return;
    }

    renderCustomerDashboard(st);
  }

  function renderSetNewPasswordView() {
    var sbApi = window.AASupabase;
    app.innerHTML = '<div class="wrap auth-page"><div class="auth-card">' +
      '<p class="eyebrow">Account security</p><h1>Set a new <em>password.</em></h1>' +
      '<p class="lede">Enter your new password below (at least 8 characters).</p>' +
      '<div id="authBanner"></div>' +
      '<form id="resetFinishForm" class="auth-form">' +
        '<div class="field"><label>New password</label><input type="password" name="password" minlength="8" required autocomplete="new-password" placeholder="Minimum 8 characters"></div>' +
        '<div class="field"><label>Confirm new password</label><input type="password" name="confirm" minlength="8" required autocomplete="new-password" placeholder="Re-enter password"></div>' +
        '<button type="submit" class="btn btn--full">Update password ' + I.arrow + '</button>' +
      '</form>' +
    '</div></div>';

    var form = document.getElementById('resetFinishForm');
    form.onsubmit = function (e) {
      e.preventDefault();
      var pw = form.password.value;
      var cf = form.confirm.value;
      var banner = document.getElementById('authBanner');
      if (pw.length < 8) { banner.innerHTML = '<div class="auth-alert auth-alert--err">Password must be at least 8 characters.</div>'; return; }
      if (pw !== cf) { banner.innerHTML = '<div class="auth-alert auth-alert--err">Passwords do not match.</div>'; return; }
      var btn = form.querySelector('[type=submit]');
      btn.disabled = true; btn.textContent = 'Updating…';
      sbApi.updatePassword(pw).then(function () {
        toast('Password updated');
        location.hash = '#/account';
        pageAccount();
      }).catch(function (err) {
        btn.disabled = false; btn.innerHTML = 'Update password ' + I.arrow;
        banner.innerHTML = '<div class="auth-alert auth-alert--err">' + esc(err.message) + '</div>';
      });
    };
    setMeta('Reset Password', 'Set a new password for your Ahuja Atelier Art account.');
  }

  function renderAuthView(initialMode) {
    var sbApi = window.AASupabase;
    var st = sbApi.getState();
    var mode = initialMode || 'login';
    var pendingVerifyEmail = '';
    var notice = st.authNotice ? Object.assign({}, st.authNotice) : null;
    if (st.authNotice) sbApi.clearNotice();

    function paint() {
      var bannerHTML = notice
        ? '<div class="auth-alert auth-alert--' + (notice.type === 'err' || notice.type === 'error' ? 'err' : 'ok') + '">' + esc(notice.text) +
          (pendingVerifyEmail ? ' <button type="button" class="auth-inline-btn" id="resendVerifyBtn">Resend verification email</button>' : '') +
          '</div>'
        : '';

      var googleBtn = st.googleAuthEnabled
        ? '<div class="auth-sep"><span>or</span></div>' +
          '<button type="button" class="btn btn--outline btn--full auth-google-btn" id="googleAuthBtn">' +
            '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.8c2.2-2.1 3.6-5.1 3.6-8.8Z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.8-3c-1.1.7-2.5 1.2-4.2 1.2-3.2 0-6-2.2-7-5.1H1.1v3.1C3.1 21.3 7.2 24 12 24Z"/><path fill="#FBBC05" d="M5 14.2c-.2-.7-.4-1.4-.4-2.2s.2-1.5.4-2.2V6.7H1.1C.4 8.3 0 10.1 0 12s.4 3.7 1.1 5.3l3.9-3.1Z"/><path fill="#EA4335" d="M12 4.7c1.8 0 3.4.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.2 0 3.1 2.7 1.1 6.7L5 9.8c1-2.9 3.8-5.1 7-5.1Z"/></svg>' +
            '<span>Continue with Google</span>' +
          '</button>'
        : '';

      var formHTML = '';
      if (mode === 'login') {
        formHTML = '<form id="authLoginForm" class="auth-form">' +
          '<div class="field"><label>Email address</label><input type="email" name="email" required autocomplete="email" placeholder="you@example.com"></div>' +
          '<div class="field"><label>Password</label><input type="password" name="password" required autocomplete="current-password" placeholder="Your password"></div>' +
          '<div class="auth-row-links"><button type="button" class="auth-link" data-auth-mode="forgot">Forgot password?</button></div>' +
          '<button type="submit" class="btn btn--full">Sign in ' + I.arrow + '</button>' +
          googleBtn +
        '</form>';
      } else if (mode === 'register') {
        formHTML = '<form id="authRegForm" class="auth-form">' +
          '<div class="form-grid">' +
            '<div class="field"><label>Full name</label><input type="text" name="fullName" required autocomplete="name" placeholder="Your full name"></div>' +
            '<div class="field"><label>Phone / WhatsApp</label><input type="tel" name="phone" required autocomplete="tel" placeholder="+91"></div>' +
            '<div class="field field--full"><label>Email address</label><input type="email" name="email" required autocomplete="email" placeholder="you@example.com"></div>' +
            '<div class="field"><label>Password</label><input type="password" name="password" minlength="8" required autocomplete="new-password" placeholder="Min. 8 characters"></div>' +
            '<div class="field"><label>Confirm password</label><input type="password" name="confirm" minlength="8" required autocomplete="new-password" placeholder="Repeat password"></div>' +
          '</div>' +
          '<button type="submit" class="btn btn--full" style="margin-top:6px">Create account ' + I.arrow + '</button>' +
          googleBtn +
        '</form>';
      } else {
        formHTML = '<form id="authForgotForm" class="auth-form">' +
          '<div class="field"><label>Email address</label><input type="email" name="email" required autocomplete="email" placeholder="you@example.com"></div>' +
          '<button type="submit" class="btn btn--full">Send reset link ' + I.arrow + '</button>' +
          '<div class="auth-row-links" style="justify-content:center"><button type="button" class="auth-link" data-auth-mode="login">Back to sign in</button></div>' +
        '</form>';
      }

      app.innerHTML = '<div class="wrap auth-page">' +
        '<div class="auth-layout">' +
          '<div class="auth-card">' +
            '<p class="eyebrow">Ahuja Atelier Art</p>' +
            '<h1>' + (mode === 'register' ? 'Create your <em>account.</em>' : (mode === 'forgot' ? 'Reset your <em>password.</em>' : 'Welcome <em>back.</em>')) + '</h1>' +
            '<p class="lede">' + (mode === 'register'
              ? 'Save addresses, sync your wishlist across devices, and track every WhatsApp order from print to delivery.'
              : (mode === 'forgot'
                ? 'Enter the email on your account and we will send a secure password reset link.'
                : 'Sign in to manage your profile, addresses, saved artworks, and studio orders.')) + '</p>' +
            '<div class="auth-tabs" role="tablist">' +
              '<button type="button" class="' + (mode === 'login' ? 'is-on' : '') + '" data-auth-mode="login">Sign In</button>' +
              '<button type="button" class="' + (mode === 'register' ? 'is-on' : '') + '" data-auth-mode="register">Create Account</button>' +
              '<button type="button" class="' + (mode === 'forgot' ? 'is-on' : '') + '" data-auth-mode="forgot">Reset Password</button>' +
            '</div>' +
            bannerHTML +
            formHTML +
          '</div>' +
          '<aside class="auth-aside">' +
            '<h3>Why create an account?</h3>' +
            '<ul>' +
              '<li>Save delivery addresses for faster WhatsApp ordering</li>' +
              '<li>Keep your wishlist synced across phone and desktop</li>' +
              '<li>View live studio production, framing, and courier updates</li>' +
              '<li>Guest WhatsApp ordering always remains available</li>' +
            '</ul>' +
            '<div class="auth-aside-links">' +
              '<a class="contact-card" href="#/cart"><div><b>Cart</b><span>' + cartQty() + ' item' + (cartQty() === 1 ? '' : 's') + '</span></div>' + I.bag + '</a>' +
              '<a class="contact-card" href="#/wishlist"><div><b>Wishlist</b><span>' + wish.length + ' saved</span></div>' + I.heart + '</a>' +
            '</div>' +
          '</aside>' +
        '</div>' +
      '</div>';

      $$('[data-auth-mode]', app).forEach(function (b) {
        b.onclick = function () { mode = b.dataset.authMode; notice = null; pendingVerifyEmail = ''; paint(); };
      });

      var resendBtn = document.getElementById('resendVerifyBtn');
      if (resendBtn) {
        resendBtn.onclick = function () {
          resendBtn.disabled = true; resendBtn.textContent = 'Sending…';
          sbApi.resendVerification(pendingVerifyEmail).then(function () {
            notice = { type: 'ok', text: 'Verification email sent to ' + pendingVerifyEmail + '. Please check your inbox.' };
            paint();
          }).catch(function (err) {
            notice = { type: 'err', text: err.message };
            paint();
          });
        };
      }

      var gBtn = document.getElementById('googleAuthBtn');
      if (gBtn) {
        gBtn.onclick = function () {
          gBtn.disabled = true;
          sbApi.signInWithGoogle().catch(function (err) {
            notice = { type: 'err', text: err.message };
            paint();
          });
        };
      }

      var loginForm = document.getElementById('authLoginForm');
      if (loginForm) {
        loginForm.onsubmit = function (e) {
          e.preventDefault();
          var email = loginForm.email.value.trim();
          var pw = loginForm.password.value;
          var btn = loginForm.querySelector('[type=submit]');
          btn.disabled = true; btn.textContent = 'Signing in…';
          sbApi.signIn(email, pw).then(function () {
            toast('Signed in');
            if (!app.querySelector('.dash-page')) pageAccount();
          }).catch(function (err) {
            if (/verify your email/i.test(err.message)) pendingVerifyEmail = email;
            notice = { type: 'err', text: err.message };
            paint();
          });
        };
      }

      var regForm = document.getElementById('authRegForm');
      if (regForm) {
        regForm.onsubmit = function (e) {
          e.preventDefault();
          var fullName = regForm.fullName.value.trim();
          var phone = regForm.phone.value.trim();
          var email = regForm.email.value.trim();
          var pw = regForm.password.value;
          var cf = regForm.confirm.value;
          if (!fullName) { notice = { type: 'err', text: 'Please enter your full name.' }; paint(); return; }
          if (pw.length < 8) { notice = { type: 'err', text: 'Password must be at least 8 characters.' }; paint(); return; }
          if (pw !== cf) { notice = { type: 'err', text: 'Passwords do not match.' }; paint(); return; }
          var btn = regForm.querySelector('[type=submit]');
          btn.disabled = true; btn.textContent = 'Creating account…';
          sbApi.signUp({ email: email, password: pw, fullName: fullName, phone: phone }).then(function (res) {
            if (res.needsVerification) {
              pendingVerifyEmail = email;
              notice = { type: 'ok', text: 'Account created! Please check ' + email + ' and click the verification link to activate your account.' };
              mode = 'login';
              paint();
            } else {
              toast('Account created');
              pageAccount();
            }
          }).catch(function (err) {
            notice = { type: 'err', text: err.message };
            paint();
          });
        };
      }

      var forgotForm = document.getElementById('authForgotForm');
      if (forgotForm) {
        forgotForm.onsubmit = function (e) {
          e.preventDefault();
          var email = forgotForm.email.value.trim();
          var btn = forgotForm.querySelector('[type=submit]');
          btn.disabled = true; btn.textContent = 'Sending…';
          sbApi.requestPasswordReset(email).then(function () {
            notice = { type: 'ok', text: 'Password reset link sent to ' + email + '. Check your inbox and spam folder.' };
            paint();
          }).catch(function (err) {
            notice = { type: 'err', text: err.message };
            paint();
          });
        };
      }
    }

    paint();
    setMeta(mode === 'register' ? 'Create Account' : 'Account Sign In', 'Sign in or create an Ahuja Atelier Art account.');
  }

  function renderCustomerDashboard(st) {
    var sbApi = window.AASupabase;
    var activeTab = 'orders';
    var profile = null;
    var addresses = [];
    var orders = [];
    var editingAddr = null;
    var showAddrForm = false;
    var loading = true;

    function loadAll() {
      loading = true;
      paint();
      Promise.all([
        sbApi.getProfile().catch(function () { return null; }),
        sbApi.listAddresses().catch(function () { return []; }),
        sbApi.listMyOrders().catch(function () { return []; })
      ]).then(function (res) {
        profile = res[0];
        addresses = res[1] || [];
        orders = res[2] || [];
        loading = false;
        paint();
      });
    }

    function paint() {
      var u = st.user;
      var displayName = (profile && profile.full_name) || (u.user_metadata && u.user_metadata.full_name) || u.email;
      var verified = Boolean(u.email_confirmed_at);

      var tabBody = '';
      if (loading) {
        tabBody = '<div class="dash-loading">Loading your studio account…</div>';
      } else if (activeTab === 'profile') {
        tabBody = '<div class="dash-grid-2">' +
          '<section class="dash-card"><h2>Personal information</h2>' +
            '<div class="dash-meta-pills">' +
              '<span class="status-pill ' + (verified ? 'status--delivered' : 'status--pending') + '">' + (verified ? 'Verified email' : 'Verification pending') + '</span>' +
              '<span class="status-pill status--neutral">' + esc((profile && profile.role) || (st.isAdmin ? 'admin' : 'customer')) + '</span>' +
            '</div>' +
            '<form id="profileForm" class="form-grid" style="margin-top:16px">' +
              '<div class="field field--full"><label>Email</label><input type="email" value="' + esc(u.email || '') + '" disabled></div>' +
              '<div class="field"><label>Full name</label><input type="text" name="full_name" required value="' + esc((profile && profile.full_name) || '') + '" placeholder="Your full name"></div>' +
              '<div class="field"><label>Phone / WhatsApp</label><input type="tel" name="phone" value="' + esc((profile && profile.phone) || '') + '" placeholder="+91"></div>' +
              '<div class="field field--full"><button type="submit" class="btn">Save profile</button></div>' +
            '</form></section>' +
          '<section class="dash-card"><h2>Security</h2><p class="small">Update your password at any time. Minimum 8 characters.</p>' +
            '<form id="changePwForm" class="auth-form" style="margin-top:14px">' +
              '<div class="field"><label>New password</label><input type="password" name="pw" minlength="8" required autocomplete="new-password" placeholder="Min. 8 characters"></div>' +
              '<div class="field"><label>Confirm password</label><input type="password" name="cf" minlength="8" required autocomplete="new-password" placeholder="Repeat password"></div>' +
              '<button type="submit" class="btn btn--outline">Update password</button>' +
            '</form></section>' +
        '</div>';
      } else if (activeTab === 'addresses') {
        var formPanel = showAddrForm
          ? '<section class="dash-card" style="margin-bottom:20px"><h3>' + (editingAddr ? 'Edit address' : 'Add new address') + '</h3>' +
              '<form id="addrForm" class="form-grid" style="margin-top:12px">' +
                '<div class="field"><label>Label</label><input name="label" required value="' + esc((editingAddr && editingAddr.label) || 'Home') + '" placeholder="Home / Studio / Work"></div>' +
                '<div class="field"><label>Recipient name</label><input name="recipient_name" required value="' + esc((editingAddr && editingAddr.recipient_name) || (profile && profile.full_name) || '') + '"></div>' +
                '<div class="field"><label>Phone / WhatsApp</label><input name="phone" type="tel" required value="' + esc((editingAddr && editingAddr.phone) || (profile && profile.phone) || '') + '" placeholder="+91"></div>' +
                '<div class="field"><label>Pincode</label><input name="pincode" required pattern="[0-9]{6}" title="6-digit Indian pincode" value="' + esc((editingAddr && editingAddr.pincode) || '') + '" placeholder="110001"></div>' +
                '<div class="field field--full"><label>Address line 1</label><input name="line1" required value="' + esc((editingAddr && editingAddr.line1) || '') + '" placeholder="House / Flat / Building, Street"></div>' +
                '<div class="field field--full"><label>Address line 2 (optional)</label><input name="line2" value="' + esc((editingAddr && editingAddr.line2) || '') + '" placeholder="Landmark / Locality"></div>' +
                '<div class="field"><label>City</label><input name="city" required value="' + esc((editingAddr && editingAddr.city) || '') + '"></div>' +
                '<div class="field"><label>State</label><input name="state" required value="' + esc((editingAddr && editingAddr.state) || '') + '"></div>' +
                '<div class="field field--full"><label class="b2b-agree" style="margin:4px 0"><input type="checkbox" name="is_default"' + ((editingAddr && editingAddr.is_default) || !addresses.length ? ' checked' : '') + '><span>Set as default delivery address</span></label></div>' +
                '<div class="field field--full" style="display:flex;gap:10px;flex-wrap:wrap"><button type="submit" class="btn">Save address</button><button type="button" class="btn btn--outline" id="cancelAddrBtn">Cancel</button></div>' +
              '</form></section>'
          : '';
        var listHTML = addresses.length
          ? '<div class="addr-grid">' + addresses.map(function (a) {
              return '<article class="dash-card addr-card">' +
                '<div class="addr-head"><b>' + esc(a.label) + '</b>' + (a.is_default ? '<span class="status-pill status--delivered">Default</span>' : '') + '</div>' +
                '<p class="addr-name">' + esc(a.recipient_name) + ' · ' + esc(a.phone) + '</p>' +
                '<p class="addr-lines">' + esc(a.line1) + (a.line2 ? '<br>' + esc(a.line2) : '') + '<br>' + esc(a.city + ', ' + a.state + ' — ' + a.pincode) + '</p>' +
                '<div class="addr-actions">' +
                  '<button type="button" data-addr-edit="' + esc(a.id) + '">Edit</button>' +
                  (!a.is_default ? '<button type="button" data-addr-def="' + esc(a.id) + '">Set default</button>' : '') +
                  '<button type="button" data-addr-del="' + esc(a.id) + '">Delete</button>' +
                '</div></article>';
            }).join('') + '</div>'
          : '<div class="empty-state"><h2>No saved addresses yet.</h2><p>Save a delivery address for faster WhatsApp checkout.</p></div>';

        tabBody = '<div class="dash-bar"><h2>Saved addresses (' + addresses.length + ')</h2>' +
          (!showAddrForm ? '<button type="button" class="btn" id="newAddrBtn">Add address</button>' : '') + '</div>' +
          formPanel + listHTML;
      } else if (activeTab === 'orders') {
        tabBody = '<div class="dash-bar"><h2>My orders (' + orders.length + ')</h2><a class="btn btn--outline" href="#/collections/all">Browse art</a></div>' +
          (orders.length
            ? '<div class="orders-list">' + orders.map(renderOrderCard).join('') + '</div>'
            : '<div class="empty-state"><h2>No orders recorded yet.</h2><p>When you click Checkout on WhatsApp or Order on WhatsApp while signed in, your order and status timeline appear here automatically.</p><a class="btn" href="#/collections/best-sellers">Shop best sellers</a></div>');
      } else if (activeTab === 'wishlist') {
        var wishProds = S.products.filter(function (p) { return wish.indexOf(p.id) > -1; });
        tabBody = '<div class="dash-bar"><h2>Saved wishlist (' + wishProds.length + ')</h2><a class="btn btn--outline" href="#/wishlist">Full wishlist view</a></div>' +
          (wishProds.length
            ? productGrid(wishProds)
            : '<div class="empty-state"><h2>Your wishlist is empty.</h2><p>Tap the heart icon on any artwork to save it to your account.</p><a class="btn" href="#/collections/all">Explore artworks</a></div>');
      }

      app.innerHTML = '<div class="wrap dash-page">' +
        '<div class="dash-header">' +
          '<div><p class="eyebrow">Customer dashboard</p><h1>Hello, <em>' + esc(displayName) + '</em></h1><p class="small">' + esc(u.email) + '</p></div>' +
          '<div class="dash-header-actions">' +
            (st.isAdmin ? '<a class="btn" href="#/admin">Admin Dashboard</a>' : '') +
            '<button type="button" class="btn btn--outline" id="logoutBtn">Logout</button>' +
          '</div>' +
        '</div>' +
        '<nav class="dash-tabs" role="tablist">' +
          '<button type="button" class="' + (activeTab === 'orders' ? 'is-on' : '') + '" data-dash-tab="orders">My Orders <span>' + orders.length + '</span></button>' +
          '<button type="button" class="' + (activeTab === 'profile' ? 'is-on' : '') + '" data-dash-tab="profile">My Profile</button>' +
          '<button type="button" class="' + (activeTab === 'addresses' ? 'is-on' : '') + '" data-dash-tab="addresses">Saved Addresses <span>' + addresses.length + '</span></button>' +
          '<button type="button" class="' + (activeTab === 'wishlist' ? 'is-on' : '') + '" data-dash-tab="wishlist">Wishlist <span>' + wish.length + '</span></button>' +
        '</nav>' +
        '<div class="dash-body">' + tabBody + '</div>' +
      '</div>';

      $$('[data-dash-tab]', app).forEach(function (b) {
        b.onclick = function () { activeTab = b.dataset.dashTab; showAddrForm = false; editingAddr = null; paint(); };
      });
      var logoutBtn = document.getElementById('logoutBtn');
      if (logoutBtn) logoutBtn.onclick = function () {
        sbApi.signOut().then(function () {
          toast('Signed out');
          if (!document.getElementById('authLoginForm')) pageAccount();
        });
      };

      var pf = document.getElementById('profileForm');
      if (pf) {
        pf.onsubmit = function (e) {
          e.preventDefault();
          var btn = pf.querySelector('[type=submit]');
          btn.disabled = true; btn.textContent = 'Saving…';
          sbApi.updateProfile({ full_name: pf.full_name.value, phone: pf.phone.value }).then(function (updated) {
            profile = updated;
            toast('Profile updated');
            paint();
          }).catch(function (err) {
            btn.disabled = false; btn.textContent = 'Save profile';
            toast(err.message);
          });
        };
      }

      var cpw = document.getElementById('changePwForm');
      if (cpw) {
        cpw.onsubmit = function (e) {
          e.preventDefault();
          if (cpw.pw.value.length < 8) { toast('Password must be at least 8 characters'); return; }
          if (cpw.pw.value !== cpw.cf.value) { toast('Passwords do not match'); return; }
          var btn = cpw.querySelector('[type=submit]');
          btn.disabled = true; btn.textContent = 'Updating…';
          sbApi.updatePassword(cpw.pw.value).then(function () {
            cpw.reset();
            btn.disabled = false; btn.textContent = 'Update password';
            toast('Password updated');
          }).catch(function (err) {
            btn.disabled = false; btn.textContent = 'Update password';
            toast(err.message);
          });
        };
      }

      var newAddrBtn = document.getElementById('newAddrBtn');
      if (newAddrBtn) newAddrBtn.onclick = function () { editingAddr = null; showAddrForm = true; paint(); };
      var cancelAddrBtn = document.getElementById('cancelAddrBtn');
      if (cancelAddrBtn) cancelAddrBtn.onclick = function () { editingAddr = null; showAddrForm = false; paint(); };

      var addrForm = document.getElementById('addrForm');
      if (addrForm) {
        addrForm.onsubmit = function (e) {
          e.preventDefault();
          var btn = addrForm.querySelector('[type=submit]');
          btn.disabled = true; btn.textContent = 'Saving…';
          sbApi.saveAddress({
            id: editingAddr ? editingAddr.id : null,
            label: addrForm.label.value,
            recipient_name: addrForm.recipient_name.value,
            phone: addrForm.phone.value,
            line1: addrForm.line1.value,
            line2: addrForm.line2.value,
            city: addrForm.city.value,
            state: addrForm.state.value,
            pincode: addrForm.pincode.value,
            is_default: addrForm.is_default.checked
          }).then(function () {
            editingAddr = null; showAddrForm = false;
            toast('Address saved');
            loadAll();
          }).catch(function (err) {
            btn.disabled = false; btn.textContent = 'Save address';
            toast(err.message);
          });
        };
      }

      $$('[data-addr-edit]', app).forEach(function (b) {
        b.onclick = function () {
          editingAddr = addresses.filter(function (a) { return a.id === b.dataset.addrEdit; })[0] || null;
          showAddrForm = true;
          paint();
        };
      });
      $$('[data-addr-def]', app).forEach(function (b) {
        b.onclick = function () {
          sbApi.setDefaultAddress(b.dataset.addrDef).then(function () { toast('Default address updated'); loadAll(); }).catch(function (err) { toast(err.message); });
        };
      });
      $$('[data-addr-del]', app).forEach(function (b) {
        b.onclick = function () {
          if (!window.confirm('Delete this saved address?')) return;
          sbApi.deleteAddress(b.dataset.addrDel).then(function () { toast('Address deleted'); loadAll(); }).catch(function (err) { toast(err.message); });
        };
      });

      initReveal(app);
      syncWishButtons();
    }

    loadAll();
    setMeta('My Account', 'Manage your profile, addresses, wishlist, and studio orders.');
  }

  function pageAdmin() {
    var sbApi = window.AASupabase;
    var st = sbApi ? sbApi.getState() : { configured: false, user: null, isAdmin: false };

    if (!st.configured || !st.user) {
      app.innerHTML = '<div class="wrap"><div class="empty-state" style="margin-block:60px"><p class="eyebrow">Admin access</p><h2>Sign in required.</h2><p>Please sign in with an authorized studio administrator account to open the Admin Dashboard.</p><a class="btn" href="#/account">Go to Sign In</a></div></div>';
      setMeta('Admin Dashboard', 'Admin access required.');
      return;
    }

    if (!st.isAdmin) {
      app.innerHTML = '<div class="wrap"><div class="empty-state" style="margin-block:60px"><p class="eyebrow">403 · Restricted</p><h2>Admin access required.</h2><p>Your account (' + esc(st.user.email) + ') does not have administrator permissions.</p><a class="btn" href="#/account">Back to My Account</a></div></div>';
      setMeta('Access Denied', 'Administrator permissions required.');
      return;
    }

    var adminTab = 'orders';
    var statusFilter = 'all';
    var orderQuery = '';
    var custQuery = '';
    var data = { customers: [], orders: [] };
    var initialLoading = true;
    var refreshing = false;
    var loadError = '';
    var inFlight = null;
    var disposed = false;

    after(function () { disposed = true; });

    function fetchOverview(isInitial) {
      if (inFlight) return inFlight;
      if (isInitial) {
        initialLoading = true;
      } else {
        refreshing = true;
        var rb = document.getElementById('admRefresh');
        if (rb) { rb.disabled = true; rb.textContent = 'Refreshing…'; }
      }
      loadError = '';
      if (isInitial) paint();

      inFlight = sbApi.adminOverview().then(function (res) {
        if (disposed) return;
        data = { customers: (res && res.customers) || [], orders: (res && res.orders) || [] };
        initialLoading = false;
        refreshing = false;
        inFlight = null;
        paint();
      }).catch(function (err) {
        if (disposed) return;
        initialLoading = false;
        refreshing = false;
        inFlight = null;
        loadError = (err && err.message) || 'Unable to load admin data.';
        paint();
      });
      return inFlight;
    }

    function refreshData() {
      return fetchOverview(false);
    }

    function paint() {
      if (disposed) return;
      var orders = data.orders || [];
      var customers = data.customers || [];
      var activeCount = orders.filter(function (o) { return o.status !== 'delivered' && o.status !== 'cancelled'; }).length;
      var revenue = orders.reduce(function (sum, o) { return o.status === 'cancelled' ? sum : sum + Number(o.total_inr || 0); }, 0);

      var bodyHTML = '';
      if (initialLoading) {
        bodyHTML = '<div class="dash-loading">Loading verified admin studio records…</div>';
      } else if (loadError) {
        bodyHTML = '<div class="auth-alert auth-alert--err">' + esc(loadError) + '</div>';
      } else if (adminTab === 'orders') {
        var oTerm = orderQuery.trim().toLowerCase();
        var filteredOrders = orders.filter(function (o) {
          if (statusFilter !== 'all' && o.status !== statusFilter) return false;
          if (!oTerm) return true;
          var hay = [o.order_number, o.customer_name, o.customer_email, o.customer_phone, o.status].join(' ').toLowerCase();
          return hay.indexOf(oTerm) > -1;
        });

        var statusKeys = ['all', 'pending_whatsapp', 'confirmed', 'in_production', 'framed', 'shipped', 'delivered', 'cancelled'];
        bodyHTML = '<div class="admin-toolbar">' +
            '<div class="chips" style="padding:0">' + statusKeys.map(function (k) {
              var lbl = k === 'all' ? 'All (' + orders.length + ')' : ((ORDER_STATUS_META[k] || { label: k }).label);
              return '<button type="button" class="chip' + (statusFilter === k ? ' is-on' : '') + '" data-adm-status="' + k + '">' + esc(lbl) + '</button>';
            }).join('') + '</div>' +
            '<input type="search" id="admOrderSearch" class="admin-search" value="' + esc(orderQuery) + '" placeholder="Search order #, name, email, phone…">' +
          '</div>' +
          (filteredOrders.length
            ? '<div class="orders-list">' + filteredOrders.map(function (o) {
                var itemsHTML = (o.items || []).map(function (it) {
                  return '<div class="order-item-row">' +
                    (it.product_image ? '<img src="' + esc(it.product_image) + '" alt="" loading="lazy">' : '<div class="order-item-ph"></div>') +
                    '<div class="order-item-info"><b>' + esc(it.product_title) + '</b><small>' + esc(cap(it.orientation || 'portrait')) + ' · ' + esc(it.size_label) + ' · ' + esc(it.frame_name) + ' × ' + it.quantity + '</small></div>' +
                    '<div class="order-item-price">' + money(it.line_total_inr != null ? it.line_total_inr : (it.unit_price_inr * it.quantity)) + '</div>' +
                  '</div>';
                }).join('');
                var addr = o.shipping_address;
                var hist = o.history || [];
                return '<article class="order-card admin-order-card" data-order-id="' + esc(o.id) + '">' +
                  '<div class="order-card-head">' +
                    '<div><span class="order-num">' + esc(o.order_number) + '</span><span class="order-date">' + esc(formatDateIN(o.created_at)) + ' · ' + esc(o.customer_name || 'Customer') + ' · ' + esc(o.customer_email || '') + (o.customer_phone ? ' · ' + esc(o.customer_phone) : '') + '</span></div>' +
                    '<div class="order-card-right">' + statusBadgeHTML(o.status) + '<b>' + money(o.total_inr) + '</b></div>' +
                  '</div>' +
                  (addr ? '<p class="order-addr"><span>Address:</span> ' + esc((addr.recipient_name || '') + ' — ' + (addr.line1 || '') + ', ' + (addr.city || '') + ', ' + (addr.state || '') + ' ' + (addr.pincode || '')) + '</p>' : '') +
                  (o.notes ? '<p class="order-addr"><span>Customer note:</span> ' + esc(o.notes) + '</p>' : '') +
                  '<div class="order-items-list">' + itemsHTML + '</div>' +
                  '<form class="admin-order-form" data-adm-update="' + esc(o.id) + '">' +
                    '<div class="field"><label>Status</label><select name="status">' +
                      Object.keys(ORDER_STATUS_META).map(function (sk) {
                        return '<option value="' + sk + '"' + (o.status === sk ? ' selected' : '') + '>' + esc(ORDER_STATUS_META[sk].label) + '</option>';
                      }).join('') +
                    '</select></div>' +
                    '<div class="field"><label>Delivery fee (₹)</label><input type="number" name="deliveryFee" min="0" value="' + Number(o.delivery_fee_inr || 0) + '"></div>' +
                    '<div class="field field--grow"><label>Customer status note</label><input type="text" name="statusNote" value="' + esc(o.status_note || '') + '" placeholder="Tracking ID, framing update, courier name…"></div>' +
                    '<div class="admin-order-btns"><button type="submit" class="btn">Save</button><button type="button" class="btn btn--outline admin-del-btn" data-adm-del="' + esc(o.id) + '" data-adm-num="' + esc(o.order_number) + '">Delete</button></div>' +
                  '</form>' +
                  (hist.length ? '<details class="order-hist-details" style="margin-top:12px"><summary>Audit history (' + hist.length + ')</summary><ul class="order-hist-list">' +
                    hist.map(function (h) {
                      return '<li><b>' + esc((h.old_status ? (ORDER_STATUS_META[h.old_status] || { label: h.old_status }).label + ' → ' : '') + (ORDER_STATUS_META[h.new_status] || { label: h.new_status }).label) + '</b><span>' + esc(formatDateIN(h.created_at)) + '</span>' + (h.note ? '<small>' + esc(h.note) + '</small>' : '') + '</li>';
                    }).join('') +
                  '</ul></details>' : '') +
                '</article>';
              }).join('') + '</div>'
            : '<div class="empty-state"><h2>No matching orders.</h2><p>Try clearing the search or status filter.</p></div>');
      } else {
        var cTerm = custQuery.trim().toLowerCase();
        var filteredCust = customers.filter(function (c) {
          if (!cTerm) return true;
          return [c.full_name, c.email, c.phone, c.role].join(' ').toLowerCase().indexOf(cTerm) > -1;
        });
        bodyHTML = '<div class="admin-toolbar">' +
            '<h2>Registered customers (' + filteredCust.length + ')</h2>' +
            '<input type="search" id="admCustSearch" class="admin-search" value="' + esc(custQuery) + '" placeholder="Search name, email, phone…">' +
          '</div>' +
          (filteredCust.length
            ? '<div class="admin-cust-grid">' + filteredCust.map(function (c) {
                var addrs = c.addresses || [];
                return '<article class="dash-card admin-cust-card">' +
                  '<div class="addr-head"><div><b>' + esc(c.full_name || 'Unnamed customer') + '</b><small class="admin-cust-email">' + esc(c.email || '') + '</small></div>' +
                    '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
                      '<span class="status-pill ' + (c.email_confirmed_at ? 'status--delivered' : 'status--pending') + '">' + (c.email_confirmed_at ? 'Verified' : 'Unverified') + '</span>' +
                      '<span class="status-pill status--neutral">' + esc(c.role || 'customer') + '</span>' +
                    '</div></div>' +
                  '<div class="admin-cust-stats">' +
                    '<span><b>Phone:</b> ' + esc(c.phone || '—') + '</span>' +
                    '<span><b>Orders:</b> ' + Number(c.orders_count || 0) + '</span>' +
                    '<span><b>Total:</b> ' + money(c.total_spent_inr || 0) + '</span>' +
                    '<span><b>Joined:</b> ' + esc(formatDateIN(c.created_at)) + '</span>' +
                  '</div>' +
                  (addrs.length ? '<div class="admin-cust-addrs"><b>Saved addresses (' + addrs.length + '):</b>' + addrs.map(function (a) {
                    return '<p>' + esc(a.label + ': ' + a.recipient_name + ', ' + a.line1 + ', ' + a.city + ', ' + a.state + ' ' + a.pincode + ' (' + a.phone + ')') + '</p>';
                  }).join('') + '</div>' : '<p class="small" style="margin-top:8px">No saved addresses.</p>') +
                  '<div style="margin-top:12px"><button type="button" class="btn btn--outline btn--sm" data-adm-cust-orders="' + esc(c.email || '') + '">View customer orders</button></div>' +
                '</article>';
              }).join('') + '</div>'
            : '<div class="empty-state"><h2>No matching customers.</h2></div>');
      }

      app.innerHTML = '<div class="wrap dash-page">' +
        '<div class="dash-header">' +
          '<div><p class="eyebrow">Studio operations · Verified admin</p><h1>Admin <em>Dashboard.</em></h1><p class="small">Signed in as ' + esc(st.user.email) + '</p></div>' +
          '<div class="dash-header-actions"><button type="button" class="btn btn--outline" id="admRefresh">Refresh</button><a class="btn" href="#/account">Customer View</a></div>' +
        '</div>' +
        '<div class="admin-kpis">' +
          '<div class="admin-kpi"><span>Customers</span><b>' + customers.length + '</b></div>' +
          '<div class="admin-kpi"><span>Total orders</span><b>' + orders.length + '</b></div>' +
          '<div class="admin-kpi"><span>Active orders</span><b>' + activeCount + '</b></div>' +
          '<div class="admin-kpi"><span>Total value</span><b>' + money(revenue) + '</b></div>' +
        '</div>' +
        '<nav class="dash-tabs">' +
          '<button type="button" class="' + (adminTab === 'orders' ? 'is-on' : '') + '" data-adm-tab="orders">Orders <span>' + orders.length + '</span></button>' +
          '<button type="button" class="' + (adminTab === 'customers' ? 'is-on' : '') + '" data-adm-tab="customers">Customers <span>' + customers.length + '</span></button>' +
        '</nav>' +
        '<div class="dash-body">' + bodyHTML + '</div>' +
      '</div>';

      var refBtn = document.getElementById('admRefresh');
      if (refBtn) {
        refBtn.disabled = refreshing;
        refBtn.textContent = refreshing ? 'Refreshing…' : 'Refresh';
        refBtn.onclick = function () { fetchOverview(false); };
      }
      $$('[data-adm-tab]', app).forEach(function (b) {
        b.onclick = function () { adminTab = b.dataset.admTab; paint(); };
      });
      $$('[data-adm-status]', app).forEach(function (b) {
        b.onclick = function () { statusFilter = b.dataset.admStatus; paint(); };
      });
      var os = document.getElementById('admOrderSearch');
      if (os) {
        os.oninput = function () { orderQuery = this.value; paint(); var el = document.getElementById('admOrderSearch'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } };
      }
      var cs = document.getElementById('admCustSearch');
      if (cs) {
        cs.oninput = function () { custQuery = this.value; paint(); var el = document.getElementById('admCustSearch'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } };
      }
      $$('[data-adm-cust-orders]', app).forEach(function (b) {
        b.onclick = function () { orderQuery = b.dataset.admCustOrders; statusFilter = 'all'; adminTab = 'orders'; paint(); };
      });
      $$('[data-adm-update]', app).forEach(function (form) {
        form.onsubmit = function (e) {
          e.preventDefault();
          var oid = form.dataset.admUpdate;
          var btn = form.querySelector('[type=submit]');
          btn.disabled = true; btn.textContent = 'Saving…';
          sbApi.adminUpdateOrder({
            orderId: oid,
            status: form.status.value,
            deliveryFeeInr: Number(form.deliveryFee.value || 0),
            statusNote: form.statusNote.value
          }).then(function () {
            toast('Order updated');
            refreshData();
          }).catch(function (err) {
            btn.disabled = false; btn.textContent = 'Save';
            toast(err.message);
          });
        };
      });
      $$('[data-adm-del]', app).forEach(function (b) {
        b.onclick = function () {
          if (!window.confirm('Delete order ' + b.dataset.admNum + ' permanently?')) return;
          sbApi.adminDeleteOrder(b.dataset.admDel).then(function () {
            toast('Order deleted');
            refreshData();
          }).catch(function (err) { toast(err.message); });
        };
      });
    }

    fetchOverview(true);
    setMeta('Admin Dashboard', 'Ahuja Atelier Art studio order and customer management.');
  }

  function pageSearch(q) {
    q = (q || '').trim();
    var term = q.toLowerCase();
    var list = S.products.filter(function (p) { return !p.isGallerySet && (p.title + ' ' + p.cat + ' ' + p.tags.join(' ')).toLowerCase().indexOf(term) > -1; });
    if (!term) list = [];
    app.innerHTML = '<div class="wrap"><div class="page-head"><p class="eyebrow">Search</p><h1>' + (term ? 'Results for “' + esc(q) + '”' : 'Search the catalogue') + '</h1>' +
      '<p class="lede">' + (term ? list.length + ' piece' + (list.length === 1 ? '' : 's') + ' found.' : 'Try a subject, a room or a collection.') + '</p></div>' +
      '<form class="news-form" style="max-width:520px;margin-bottom:30px" id="pageSearchForm"><input type="search" name="q" value="' + esc(q) + '" placeholder="Search artwork"><button type="submit">Search ' + I.arrow + '</button></form>' +
      (list.length ? productGrid(list, '', 4) : (term ? '<div class="empty-state"><h2>No match — yet.</h2><p>Try “landscape”, “pichwai”, “bedroom” or “gallery walls”. Or send us a note and we will find it for you.</p><a class="btn" href="#/collections/all">Browse Shop All</a></div>' : '<div class="empty-state"><h2>What are you looking for?</h2><p>Try a subject, a room or a collection.</p><div class="search-hints" style="justify-content:center"><a href="#/search/landscape">Landscape</a><a href="#/search/pichwai">Pichwai</a><a href="#/search/vastu">Vastu</a><a href="#/search/bedroom">Bedroom</a><a href="#/search/gallery%20walls">Gallery walls</a></div></div>')) +
      '<div style="height:60px"></div></div>';
    var f = document.getElementById('pageSearchForm');
    f.onsubmit = function (e) { e.preventDefault(); var v = f.q.value.trim(); if (v) location.hash = '#/search/' + encodeURIComponent(v); };
    initReveal(app);
    setMeta(term ? 'Search: ' + q : 'Search', 'Search the Ahuja Atelier Art catalogue.');
  }

  function pageTrack() {
    var sbApi = window.AASupabase;
    var st = sbApi ? sbApi.getState() : { user: null };

    function render(ordersList, loadingOrders) {
      var ordersSection = '';
      if (st && st.user) {
        ordersSection = '<div style="margin-bottom:36px"><h2 style="font-size:24px;margin-bottom:14px">Your recent orders</h2>' +
          (loadingOrders
            ? '<div class="dash-loading">Loading your orders…</div>'
            : (ordersList.length
              ? '<div class="orders-list">' + ordersList.map(renderOrderCard).join('') + '</div>'
              : '<p class="small">No orders recorded under ' + esc(st.user.email) + ' yet.</p>')) +
          '</div>';
      } else {
        ordersSection = '<div class="auth-alert auth-alert--ok" style="margin-bottom:24px">Have an account? <a href="#/account" style="text-decoration:underline;font-weight:600">Sign in</a> to see live production, framing, and courier updates here.</div>';
      }

      app.innerHTML = '<div class="wrap"><div class="page-head"><p class="eyebrow">Help center</p><h1>Track your order.</h1><p class="lede">View live status updates in your account or send us your order number on WhatsApp.</p></div>' +
        ordersSection +
        '<div class="contact-grid" style="padding-bottom:60px"><div class="prose"><h2>Where is my parcel?</h2><p>Standard pieces dispatch in 5–7 working days. Once the parcel is picked up you receive a tracking link on WhatsApp and email. If it has been longer than the estimate, message us — we will chase the courier the same day.</p><h2>Damaged in transit?</h2><p>Please record an unboxing video and photograph the outer carton before opening. Report damage within 48 hours and we will replace the piece free of charge.</p></div>' +
        '<div><form class="form-grid" id="trackForm"><div class="field field--full"><label>Order number or phone</label><input name="order" required placeholder="AA-1001 or +91…"></div>' +
          '<div class="field field--full"><button class="btn" type="submit">Track on WhatsApp ' + I.arrow + '</button><p class="form-note">This opens WhatsApp with your details filled in.</p></div></form>' +
          '<div class="contact-cards" style="margin-top:20px"><a class="contact-card" href="' + wa('Hi Ahuja Atelier Art, I need help with an order.') + '" target="_blank" rel="noopener"><div><b>Order help</b><span>WhatsApp the studio</span></div>' + I.wa + '</a></div></div></div></div>';
      document.getElementById('trackForm').onsubmit = function (e) {
        e.preventDefault(); var v = this.order.value.trim();
        window.open(wa('Hi Ahuja Atelier Art, please share the status of my order: ' + v), '_blank', 'noopener');
      };
    }

    if (st && st.user && sbApi) {
      render([], true);
      sbApi.listMyOrders().then(function (list) { render(list || [], false); }).catch(function () { render([], false); });
    } else {
      render([], false);
    }
    setMeta('Track Your Order', 'Get a status update on your Ahuja Atelier Art order.');
  }

  function notFound() {
    app.innerHTML = '<div class="wrap"><div class="empty-state" style="margin-block:60px"><p class="eyebrow center">404</p><h2>This wall is empty.</h2><p>The page you are looking for has moved, or never existed. The catalogue is a good place to start.</p><a class="btn" href="#/collections/all">Shop all artwork</a><a class="btn btn--outline" href="#/">Back home</a></div></div>';
    setMeta('Page not found', 'Page not found.');
  }

  /* ---------------------------------------------------------------- meta + routing */
  function setMeta(title, desc, opts) {
    opts = opts || {};
    var fullTitle = title + ' — Ahuja Atelier Art';
    var baseSite = (S.site || 'https://ahujaatelierart.com').replace(/\/$/, '');
    var defaultImg = baseSite + '/assets/art/collections/abstract-art/blush-and-teal-blocks/artwork.webp';
    var img = opts.image || defaultImg;
    if (!/^https?:\/\//i.test(img)) img = baseSite + '/' + String(img).replace(/^\//, '');
    document.title = fullTitle;
    var setAttr = function (sel, attr, val) {
      if (!val) return;
      var el = document.querySelector(sel);
      if (el) el.setAttribute(attr, val);
    };
    setAttr('meta[name="description"]', 'content', desc);
    setAttr('meta[property="og:title"]', 'content', fullTitle);
    setAttr('meta[property="og:description"]', 'content', desc);
    setAttr('meta[property="og:image"]', 'content', img);
    setAttr('meta[name="twitter:title"]', 'content', fullTitle);
    setAttr('meta[name="twitter:description"]', 'content', desc);
    setAttr('meta[name="twitter:image"]', 'content', img);
    var canonicalPath = (!location.hash && location.pathname && location.pathname !== '/' && location.pathname !== '/index.html')
      ? location.pathname.replace(/\/index\.html$/, '').replace(/\/?$/, '/')
      : '/';
    var canonicalUrl = opts.canonical || (baseSite + canonicalPath);
    setAttr('link[rel="canonical"]', 'href', canonicalUrl);
    setAttr('meta[property="og:url"]', 'content', canonicalUrl);
    var ld = document.getElementById('ld-dynamic');
    if (opts.schema) {
      if (!ld) {
        ld = document.createElement('script');
        ld.id = 'ld-dynamic';
        ld.type = 'application/ld+json';
        document.head.appendChild(ld);
      }
      ld.textContent = JSON.stringify(opts.schema);
    } else if (ld) {
      ld.remove();
    }
  }

  function toggleWish(id) {
    var i = wish.indexOf(id);
    var added = i === -1;
    if (added) wish.push(id); else wish.splice(i, 1);
    saveWish();
    var sbApi = window.AASupabase;
    if (sbApi && sbApi.getState().user) {
      if (added) sbApi.addWish(productById(id)).catch(function () {});
      else sbApi.removeWish(id).catch(function () {});
    }
  }

  var syncedWishUserId = null;
  function syncWishlistWithAccount(user) {
    var sbApi = window.AASupabase;
    if (!sbApi || !user) {
      syncedWishUserId = null;
      return;
    }
    if (syncedWishUserId === user.id) return;
    syncedWishUserId = user.id;
    var localProds = wish.map(function (id) { return productById(id); }).filter(Boolean);
    sbApi.syncWishMerge(localProds).then(function (rows) {
      var merged = [];
      (rows || []).forEach(function (r) {
        if (merged.indexOf(r.product_id) === -1) merged.push(r.product_id);
      });
      wish = merged;
      saveWish();
      syncWishButtons();
    }).catch(function () {});
  }

  function renderSiteBottomBand(routeA, routeB) {
    var band = document.getElementById('siteBottomBand');
    if (!band) return;
    if (routeA === 'admin') {
      band.innerHTML = '';
      return;
    }
    var curProd = (routeA === 'products' && routeB) ? productByHandle(routeB) : null;
    var recentList = recentViewedProducts(curProd ? curProd.id : null);
    var recentBody = recentList.length
      ? productGrid(recentList)
      : '<div class="recent-empty"><p>' + (curProd ? 'Open another artwork in the gallery to compare your recently viewed pieces here.' : 'Artworks you explore across our collections will appear here for quick access.') + '</p><a class="btn btn--outline" href="#/collections/all">Browse artworks ' + I.arrow + '</a></div>';
    var recentHTML = '<section class="section recent-sec" id="recentViewedSec" aria-label="Recently Viewed"><div class="wrap">' +
      '<div class="section-head"><div><p class="eyebrow">Recently viewed</p><h2>Still thinking <em>about these?</em></h2><p>Pieces you opened recently — ready to compare or preview in your room.</p></div><a class="link-arrow" href="#/collections/all">Explore all art ' + I.arrow + '</a></div>' +
      recentBody + '</div></section>';

    var isTestimonials = routeA === 'pages' && routeB === 'testimonials';
    var reviewsHTML = isTestimonials
      ? ''
      : '<section class="section section--alt tc-section" id="globalReviewsSec" aria-label="Google Verified Reviews"><div class="wrap">' +
          '<div class="section-head"><div><p class="eyebrow">Google Verified Reviews</p><h2>Notes from <em>the wall.</em></h2><p>Collector words gathered directly from our verified Google reviews.</p></div><a class="link-arrow" href="#/pages/testimonials">All reviews ' + I.arrow + '</a></div>' +
          '<div id="globalReviewsMount"></div></div></section>';

    band.innerHTML = recentHTML + reviewsHTML;
    initReveal(band);
    syncWishButtons();
    if (!isTestimonials) mountGoogleReviews('globalReviewsMount');
  }

  function isCleanStaticPath(rawPath) {
    var p = (rawPath || '/').split('?')[0].replace(/^\/+|\/+$/g, '');
    if (!p) return true;
    var segs = p.split('/');
    var root = segs[0];
    if (root === 'collections' || root === 'products' || root === 'pages' || root === 'policies') return true;
    if (root === 'blogs' && segs[1] === 'news') return true;
    return false;
  }

  function toCleanUrl(rawPath) {
    var p = (rawPath || '/').split('?')[0].replace(/^\/+|\/+$/g, '');
    return p ? '/' + p + '/' : '/';
  }

  function renderRoute() {
    clean();
    var pathRoute = (!location.hash && location.pathname && location.pathname !== '/' && location.pathname !== '/index.html')
      ? location.pathname.replace(/\/index\.html$/, '').replace(/\/+$/, '') || '/'
      : '/';
    var raw = location.hash ? (location.hash.replace(/^#/, '') || '/') : pathRoute;
    raw = raw.split('?')[0];
    if (location.hash && isCleanStaticPath(raw) && window.history && history.replaceState) {
      history.replaceState(null, '', toCleanUrl(raw));
    }
    lastHash = location.pathname + location.hash;
    var parts = raw.split('/').filter(Boolean).map(function (s) { try { return decodeURIComponent(s); } catch (e) { return s; } });
    var a = parts[0], b = parts[1], c = parts[2];
    var root = document.documentElement;
    var prior = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, 0);
    root.style.scrollBehavior = prior;
    document.body.classList.remove('is-locked');
    var modalEl = document.getElementById('modal');
    if (modalEl && !modalEl.hidden) { modalEl.hidden = true; modalEl.innerHTML = ''; }
    var searchOverlay = document.querySelector('.search-overlay');
    if (searchOverlay) searchOverlay.classList.remove('is-open');
    var drawer = document.getElementById('drawer');
    if (drawer) { drawer.classList.remove('is-open'); drawer.setAttribute('aria-hidden', 'true'); }
    var menuBtn = document.getElementById('menuBtn');
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('is-sidenav-open');
    syncSideNav();

    (function dispatch() {
      if (!a) return pageHome();
      if (a === 'collections') return b ? pageCollection(b) : renderCollectionsIndex();
      if (a === 'products') return b ? pageProduct(b) : notFound();
      if (a === 'pages') {
        if (b === 'gallery-wall') return pageGalleryWall();
        if (b === 'custom-design') return pageCustomDesign();
        if (b === 'faqs') return pageFaqs();
        return b ? pageStatic(b) : notFound();
      }
      if (a === 'policies') return b ? pagePolicy(b) : notFound();
      if (a === 'blogs' && b === 'news') return c ? pageBlogPost(c) : pageBlog();
      if (a === 'cart') return pageCart();
      if (a === 'wishlist') return pageWishlist();
      if (a === 'account') return pageAccount();
      if (a === 'login') return pageAccount('login');
      if (a === 'register') return pageAccount('register');
      if (a === 'reset-password') return pageAccount('forgot');
      if (a === 'admin') return pageAdmin();
      if (a === 'search') return pageSearch(b || '');
      if (a === 'tools' && b === 'track-order') return pageTrack();
      return notFound();
    })();
    renderSiteBottomBand(a, b);
  }
  document.addEventListener('click', function (e) {
    var add = e.target.closest('[data-add]');
    if (add) {
      e.preventDefault();
      var p = productById(add.dataset.add);
      if (p) { addToCart(p.id, 0, 'wrap', 1); toast('Added to cart — ' + p.title); }
      return;
    }
    var room = e.target.closest('[data-room]');
    if (room) {
      e.preventDefault();
      var rp = productById(room.dataset.room);
      if (rp) AA.openRoom(rp, { size: 1, frame: 'black', mode: 'room' });
      return;
    }
    var w = e.target.closest('[data-wish]');
    if (w) {
      e.preventDefault();
      var id = +w.dataset.wish;
      toggleWish(id);
      syncWishButtons();
      toast(wish.indexOf(id) > -1 ? 'Saved to wishlist' : 'Removed from wishlist');
      return;
    }
    if (e.target.closest('[data-material-guide]')) {
      e.preventDefault();
      openMaterialGuideModal();
      return;
    }
  });

  /* ---------------------------------------------------------------- boot */
  /* ---------------------------------------------------------------- page transition */
  var transitionOverlay = document.getElementById('pageTransition');
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var transitioning = false;
  var lastHash = location.pathname + location.hash;
  var openTimer = null;
  var closeTimer = null;

  function nextPage() {
    if (transitioning) return;
    if (!transitionOverlay || reduceMotion) { renderRoute(); return; }
    transitioning = true;
    document.body.classList.add('is-transitioning');
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    transitionOverlay.classList.remove('is-out');
    transitionOverlay.classList.add('is-on');
    openTimer = setTimeout(function () {
      // A render error must never leave the curtain covering the site.
      try { renderRoute(); } catch (err) { console.error('Route render failed', err); }
      // Give the new page one paint behind the curtain, then lift it.
      // setTimeout rather than rAF so the transition never stalls in a
      // background tab or when the compositor is throttled.
      setTimeout(function () {
        transitionOverlay.classList.add('is-out');
        closeTimer = setTimeout(function () {
          transitionOverlay.classList.remove('is-on', 'is-out');
          document.body.classList.remove('is-transitioning');
          transitioning = false;
          if (lastHash !== location.pathname + location.hash) nextPage();
        }, 440);
      }, 60);
    }, 400);
  }

  buildChrome();
  var skipLink = document.querySelector('.skip');
  if (skipLink) {
    skipLink.addEventListener('click', function (e) {
      e.preventDefault();
      app.focus({ preventScroll: true });
    });
  }
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var link = e.target.closest('a[href^="#/"]');
    if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
    var raw = link.getAttribute('href').replace(/^#/, '') || '/';
    if (!isCleanStaticPath(raw) || !window.history || !history.pushState) return;
    e.preventDefault();
    var targetUrl = toCleanUrl(raw);
    if (targetUrl !== location.pathname) {
      history.pushState(null, '', targetUrl);
      nextPage();
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
  window.addEventListener('popstate', nextPage);
  window.addEventListener('hashchange', nextPage);

  function authRouteSignature(st) {
    if (!st) return '0||0|0';
    return [
      st.ready ? '1' : '0',
      st.user ? st.user.id : '',
      st.isAdmin ? '1' : '0',
      st.recoveryMode ? '1' : '0'
    ].join('|');
  }

  var lastAuthRouteSig = '';

  function startApp() {
    if (window.AASupabase) {
      lastAuthRouteSig = authRouteSignature(window.AASupabase.getState());
    }
    syncAuthUI();
    renderRoute();
    syncCounts();
  }

  if (window.AASupabase) {
    window.AASupabase.onChange(function (st) {
      syncAuthUI();
      if (st.user) syncWishlistWithAccount(st.user);
      else syncedWishUserId = null;
      var sig = authRouteSignature(st);
      var cur = (location.hash || '').replace(/^#/, '').split('?')[0];
      if (st.recoveryMode && cur !== '/account') {
        lastAuthRouteSig = sig;
        location.hash = '#/account';
      } else if (st.ready && sig !== lastAuthRouteSig && (cur === '/account' || cur === '/login' || cur === '/register' || cur === '/reset-password' || cur === '/admin')) {
        lastAuthRouteSig = sig;
        renderRoute();
      } else {
        lastAuthRouteSig = sig;
      }
    });
    window.AASupabase.init().then(startApp).catch(startApp);
  } else {
    startApp();
  }
})();

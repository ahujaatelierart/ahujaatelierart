/* ==========================================================================
   Ahuja Atelier Art — frame renderer + View in room
   - true-to-scale room preview (wall width calibrated, sofa for scale)
   - camera AR overlay (approximate, distance calibrated)
   - frame picker shared by product, cart and gallery wall
   ========================================================================== */
(function () {
  'use strict';

  var S = window.SITE;
  var CM_PER_IN = 2.54;

  var FRAME_COLORS = [
    { id: 'black', label: 'Black', c: '#1b1815', imgKey: 'black', swatch: 'assets/frames/floating-black-swatch.jpg' },
    { id: 'white', label: 'White', c: '#f5f2eb', imgKey: null, swatch: 'assets/frames/floating-white-swatch.jpg' },
    { id: 'brown', label: 'Brown', c: '#9e7348', imgKey: 'light', swatch: 'assets/frames/floating-brown-swatch.jpg' },
    { id: 'teak',  label: 'Beachwood', c: '#d8c2a3', imgKey: 'gold', swatch: 'assets/frames/floating-beachwood-swatch.jpg' }
  ];

  var WOOD_STYLES = [
    { id: 'floating', label: 'Floater', tag: 'Brazilianwood', c: '#4a281d', imgKey: null, swatch: 'assets/frames/wood-swatch.jpg' },
    { id: 'box', label: 'Box Frame', tag: 'Brazilianwood', c: '#5c3322', imgKey: 'wood', swatch: 'assets/frames/wood-swatch.jpg' }
  ];

  var FRAME_GROUPS = [
    { id: 'rolled', label: 'Rolled Canvas', short: 'Rolled', tier: 'rolled', c: '#e8e0d3', imgKey: 'rolled', swatch: 'assets/frames/rolled-swatch.jpg', hasColors: false, sub: 'Shipped rolled', d: 'Canvas printed and shipped rolled in a rigid tube. Not stretched or framed — ready for your own framer.' },
    { id: 'wrap', label: 'Gallery Wrap', short: 'Wrap', tier: 'wrap', c: '#e8e0d3', imgKey: 'wrap', swatch: 'assets/frames/wrap-swatch.jpg', hasColors: false, sub: 'No outer frame', d: 'Canvas wrapped around a deep solid-wood stretcher. No outer frame.' },
    { id: 'box', label: 'Box Frame', short: 'Box Frame', tier: 'box', c: '#1b1815', imgKey: 'black', swatch: 'assets/frames/black-swatch.jpg', hasColors: true, sub: 'Black / White / Brown / Beachwood', d: 'Canvas stretched over solid wood bars inside a tailored flush box frame with a fine inner lip. Available in Black, White, Brown, and Beachwood.' },
    { id: 'floating', label: 'Floating Frame', short: 'Floating', tier: 'floating', c: '#1b1815', imgKey: null, swatch: 'assets/frames/light-swatch.jpg', hasColors: true, sub: 'Black / White / Brown / Beachwood', d: 'Canvas stretched over solid wood bars inside an architectural tray frame with a recessed shadow gap. Available in Black, White, Brown, and Beachwood.' },
    { id: 'wood', label: 'Solid Wood Frame', short: 'Solid Wood', tier: 'wood', c: '#4a2e1c', imgKey: 'wood', swatch: 'assets/frames/wood-swatch.jpg', hasColors: false, hasStyles: true, sub: 'Brazilianwood', d: 'Canvas stretched over solid wood bars inside a real solid Brazilianwood frame with visible open-pore grain. Choose Floater (shadow gap) or Box Frame (flush fit).' },
    { id: 'mount', label: 'Black Frame with Mount', short: 'Black + Mount', tier: 'box', c: '#161414', imgKey: null, swatch: 'assets/frames/black-swatch.jpg', hasColors: false, sub: 'Matte Paper only', d: 'Matte black frame with a crisp off-white bevelled mount border around the print. Exclusively for 210 GSM Matte Paper.' }
  ];

  function colorById(cid) {
    var key = (cid === 'gold' || cid === 'golden' || cid === 'beachwood') ? 'teak' : ((cid === 'light' || cid === 'light-brown') ? 'brown' : cid);
    return FRAME_COLORS.filter(function (c) { return c.id === key; })[0] || FRAME_COLORS[0];
  }
  function woodStyleById(sid) {
    var key = (sid === 'floating' || sid === 'floater') ? 'floating' : 'box';
    return WOOD_STYLES.filter(function (s) { return s.id === key; })[0] || WOOD_STYLES[1];
  }
  function groupById(gid) {
    return FRAME_GROUPS.filter(function (g) { return g.id === gid; })[0] || FRAME_GROUPS[1];
  }

  function frameById(id) {
    var raw = String(id || 'wrap').toLowerCase();
    // Map legacy flat, gold & beachwood aliases cleanly
    if (raw === 'black') raw = 'box-black';
    else if (raw === 'light') raw = 'box-brown';
    else if (raw === 'gold' || raw === 'beachwood') raw = 'box-teak';
    else if (raw === 'box-gold' || raw === 'box-beachwood') raw = 'box-teak';
    else if (raw === 'floating-gold' || raw === 'floating-beachwood') raw = 'floating-teak';
    else if (raw === 'box') raw = 'box-black';
    else if (raw === 'floating') raw = 'floating-black';
    else if (raw === 'wood' || raw === 'wood-brazilianwood') raw = 'wood-box';
    else if (raw === 'wood-floater') raw = 'wood-floating';
    else if (raw === 'black-mount' || raw === 'black-frame-with-mount' || raw === 'box-black-mount') raw = 'mount';

    var wm = raw.match(/^wood-(floating|box)$/);
    if (wm) {
      var wg = groupById('wood');
      var ws = woodStyleById(wm[1]);
      return {
        id: 'wood-' + ws.id,
        group: 'wood',
        color: ws.id,
        colorLabel: ws.label + ' (' + ws.tag + ')',
        n: 'Solid Wood · ' + ws.label + ' (' + ws.tag + ')',
        short: 'Solid Wood ' + ws.label + ' (' + ws.tag + ')',
        tier: 'wood',
        c: ws.c,
        swatch: ws.swatch,
        imgKey: ws.imgKey,
        d: wg.d
      };
    }

    var m = raw.match(/^(box|floating)-(black|white|brown|teak)$/);
    if (m) {
      var g = groupById(m[1]);
      var col = colorById(m[2]);
      return {
        id: g.id + '-' + col.id,
        group: g.id,
        color: col.id,
        colorLabel: col.label,
        n: g.label + ' · ' + col.label,
        short: g.short + ' (' + col.label + ')',
        tier: g.tier,
        c: col.c,
        swatch: col.swatch,
        imgKey: col.imgKey,
        d: g.d
      };
    }
    var grp = groupById(raw);
    return {
      id: grp.id,
      group: grp.id,
      color: null,
      colorLabel: null,
      n: grp.label,
      short: grp.short,
      tier: grp.tier,
      c: grp.c,
      swatch: grp.swatch,
      imgKey: grp.imgKey,
      d: grp.d
    };
  }

  function resolveFrameSelection(currentId, opts) {
    opts = opts || {};
    var cur = frameById(currentId);
    if (opts.group) {
      var g = groupById(opts.group);
      if (g.hasColors) return g.id + '-' + (opts.color || (cur.group === 'box' || cur.group === 'floating' ? cur.color : null) || 'black');
      if (g.hasStyles) return 'wood-' + (opts.style || (cur.group === 'wood' ? cur.color : null) || 'box');
      return g.id;
    }
    if (opts.style) {
      return 'wood-' + woodStyleById(opts.style).id;
    }
    if (opts.color) {
      var grp = (cur.group === 'box' || cur.group === 'floating') ? cur.group : 'box';
      return grp + '-' + colorById(opts.color).id;
    }
    return cur.id;
  }

  function frameSwatchMarkup(fOrColor, groupObj) {
    var col = fOrColor.color ? colorById(fOrColor.color) : fOrColor;
    var sw = (col && col.swatch) || (groupObj && groupObj.swatch) || '';
    var cls = (col && col.id === 'white') ? 'swatch swatch--white' : 'swatch';
    var bg = sw ? 'background-image:url(\'' + sw + '\')' : ('background-color:' + ((col && col.c) || '#e8e0d3'));
    return '<i class="' + cls + '" style="' + bg + '"></i>';
  }

  function framePickerHTML(activeId, subFn, opts) {
    opts = opts || {};
    var disabledGroups = opts.disabledGroups || [];
    var disabledWoodStyles = opts.disabledWoodStyles || [];
    var cur = frameById(activeId);
    var topBtns = FRAME_GROUPS.map(function (g) {
      var isOn = cur.group === g.id;
      var isDis = disabledGroups.indexOf(g.id) > -1;
      var disReason = g.id === 'mount' ? 'Matte Paper only' : 'Canvas only';
      var activeCol = (g.hasColors && isOn && cur.color) ? colorById(cur.color) : null;
      var swHtml = activeCol
        ? frameSwatchMarkup(activeCol, g)
        : '<i class="swatch" style="background-image:url(\'' + g.swatch + '\')"></i>';
      var subText = isDis ? disReason : (typeof subFn === 'function' ? subFn(g) : g.sub);
      return '<button type="button" class="frame-chip' + (isOn ? ' is-on' : '') + (isDis ? ' is-disabled' : '') + '" data-fgroup="' + g.id + '"' + (isDis ? ' disabled aria-disabled="true" title="' + disReason + '"' : '') + '>' +
        swHtml +
        '<span><b>' + g.label + '</b>' + (subText ? '<small>' + subText + '</small>' : '') + '</span></button>';
    }).join('');

    var colorsHtml = '';
    if (cur.group === 'box' || cur.group === 'floating') {
      colorsHtml = '<div class="frame-colors">' +
        '<div class="frame-colors__head"><span>' + (cur.group === 'floating' ? 'Floating Frame' : 'Box Frame') + ' Colour</span><b>' + cur.colorLabel + '</b></div>' +
        '<div class="frame-color-opts">' + FRAME_COLORS.map(function (c) {
          var isC = cur.color === c.id;
          return '<button type="button" class="frame-color-chip' + (isC ? ' is-on' : '') + '" data-fcolor="' + c.id + '">' +
            frameSwatchMarkup(c) + '<span>' + c.label + '</span></button>';
        }).join('') + '</div></div>';
    } else if (cur.group === 'wood') {
      colorsHtml = '<div class="frame-colors">' +
        '<div class="frame-colors__head"><span>Solid Wood · Brazilianwood</span><b>' + cur.colorLabel + '</b></div>' +
        '<div class="frame-color-opts">' + WOOD_STYLES.map(function (s) {
          var isS = cur.color === s.id;
          var isSDis = disabledWoodStyles.indexOf(s.id) > -1;
          return '<button type="button" class="frame-color-chip' + (isS ? ' is-on' : '') + (isSDis ? ' is-disabled' : '') + '" data-fstyle="' + s.id + '"' + (isSDis ? ' disabled aria-disabled="true" title="Canvas only"' : '') + '>' +
            '<i class="swatch" style="background-image:url(\'' + s.swatch + '\')"></i><span>' + s.label + ' · ' + (isSDis ? 'Canvas only' : s.tag) + '</span></button>';
        }).join('') + '</div></div>';
    }
    return '<div class="frame-opts frame-opts--5">' + topBtns + '</div>' + colorsHtml;
  }

  function bindFramePicker(root, getCurrentId, onChange) {
    if (!root) return;
    root.querySelectorAll('[data-fgroup]').forEach(function (b) {
      b.onclick = function () {
        if (b.disabled || b.classList.contains('is-disabled')) return;
        onChange(resolveFrameSelection(getCurrentId(), { group: b.dataset.fgroup }));
      };
    });
    root.querySelectorAll('[data-fcolor]').forEach(function (b) {
      b.onclick = function () {
        onChange(resolveFrameSelection(getCurrentId(), { color: b.dataset.fcolor }));
      };
    });
    root.querySelectorAll('[data-fstyle]').forEach(function (b) {
      b.onclick = function () {
        if (b.disabled || b.classList.contains('is-disabled')) return;
        onChange(resolveFrameSelection(getCurrentId(), { style: b.dataset.fstyle }));
      };
    });
  }

  /*
   * frameHTML(image, frameId, opts)
   * opts.widthIn + opts.pxPerIn -> renders at true physical width.
   * opts.borderPx -> fixed moulding width for product cards/stage.
   */
  function frameHTML(img, frameId, opts) {
    opts = opts || {};
    var f = frameById(frameId);
    // Use pre-rendered photo only for non-floating frames that have a matching photo mockup
    var hasCustomAspect = !!opts.aspect;
    var isFloating = f.group === 'floating' || f.id === 'wood-floating';
    var isPrerendered = !hasCustomAspect && !isFloating && !!(f.imgKey && opts.images && opts.images[f.imgKey]);
    var displayImg = isPrerendered ? opts.images[f.imgKey] : img;
    var style = [];
    if (opts.widthIn && opts.pxPerIn) {
      var w = Math.max(18, opts.widthIn * opts.pxPerIn);
      style.push('width:' + w.toFixed(2) + 'px');
      if (!isPrerendered) {
        var borderIn = f.group === 'rolled' ? 0.06 : (f.group === 'wrap' ? 0.35 : (f.group === 'mount' ? 0.65 : (f.tier === 'wood' ? 1.1 : 0.8)));
        style.push('--bw:' + Math.max(1.5, borderIn * opts.pxPerIn).toFixed(2) + 'px');
      }
    } else {
      if (opts.widthCss) style.push('width:' + opts.widthCss);
      if (opts.borderPx && !isPrerendered) style.push('--bw:' + opts.borderPx + 'px');
    }
    var imgStyle = hasCustomAspect ? ' style="aspect-ratio:' + opts.aspect + ';object-fit:cover"' : '';
    var cls = 'frame frame--' + f.id + (f.group === 'mount' ? ' frame--box-black frame--mount' : '') + (f.group === 'wood' ? ' frame--wood' : '') + (isFloating ? ' frame--floating' : '') + (isPrerendered ? ' frame--photo' : '') + (opts.className ? ' ' + opts.className : '');
    var loading = opts.eager ? 'eager' : 'lazy';
    return '<span class="' + cls + '" style="' + style.join(';') + '">' +
      '<img src="' + displayImg + '" alt="' + (opts.alt || '') + '" loading="' + loading + '" decoding="async"' + imgStyle + '></span>';
  }

  function orientOf(p) {
    var r = p && p.w && p.h ? p.w / p.h : 0.8;
    return r > 1.06 ? 'landscape' : (r < 0.94 ? 'portrait' : 'square');
  }
  function sizesFor(p, orient) {
    if (orient && S.sizeSets && S.sizeSets[orient]) return S.sizeSets[orient];
    return (S.sizeSets && S.sizeSets[orientOf(p)]) || S.sizes;
  }

  function money(n) {
    return '\u20b9' + Number(n).toLocaleString('en-IN');
  }

  function frameChips(current, name) {
    return S.frames.map(function (f) {
      return '<button type="button" class="frame-chip' + (f.id === current ? ' is-on' : '') + '" data-frame="' + f.id + '">' +
        '<i class="swatch" style="background-image:url(\'' + f.swatch + '\')"></i>' +
        '<span><b>' + f.n + '</b><small>' + (f.add ? '+' + money(0) : 'Included') + '</small></span></button>';
    }).join('').replace(/<small>Included<\/small>/g, '<small>Included</small>');
  }

  function sizeShapeHTML(w, h) {
    var max = Math.max(w, h) || 1;
    var scale = 16 / max;
    var rw = Math.max(7, Math.round(w * scale));
    var rh = Math.max(7, Math.round(h * scale));
    return '<i class="size-shape" style="width:' + rw + 'px;height:' + rh + 'px" aria-hidden="true"></i>';
  }

  function sizeChips(current, sizes, frameId) {
    var tier = frameById(frameId).tier || 'wrap';
    return sizes.map(function (s, i) {
      return '<button type="button" class="size-chip' + (i === current ? ' is-on' : '') + '" data-size="' + i + '">' +
        '<span class="size-chip__top">' + sizeShapeHTML(s.w, s.h) + '<span>' + s.l + '</span></span>' +
        '<small>' + money(s.t ? s.t[tier] : s.p) + '</small></button>';
    }).join('');
  }

  function sofaSVG(cx, floor, k, id, paletteKey) {
    // 72-inch x 32-inch designer sofa drawn in 10-units-per-inch space
    var palettes = {
      linen: {
        arm: ['#cbbba5', '#dfd3c0', '#c3b39c'],
        back: ['#ede4d6', '#dfd3c1', '#cabba5'],
        seat: ['#f2eadc', '#e3d7c6', '#cabaa3'],
        frame: '#c7b7a0',
        pilA: ['#b96d50', '#8c472e'],
        pilB: ['#8a927d', '#616a56'],
        throwC: '#d9cbb6',
        wood: ['#764e32', '#8b5e3e', '#5b3a22'],
        legBack: '#462b17'
      },
      cognac: {
        arm: ['#b57449', '#c8885b', '#9e6038'],
        back: ['#cf8e60', '#b9774a', '#9b5d34'],
        seat: ['#d8996c', '#bf7d50', '#9d5f37'],
        frame: '#945832',
        pilA: ['#efe6d6', '#d4c6b0'],
        pilB: ['#5a544f', '#3a3632'],
        throwC: '#e7dccb',
        wood: ['#5a3822', '#6e472d', '#422716'],
        legBack: '#351f10'
      },
      olive: {
        arm: ['#7a876f', '#8e9a82', '#66735b'],
        back: ['#8e9a82', '#75826a', '#5a6650'],
        seat: ['#99a58d', '#7d8a71', '#616d56'],
        frame: '#5b6651',
        pilA: ['#b96d50', '#8c472e'],
        pilB: ['#efe6d6', '#d4c6b0'],
        throwC: '#dfd4c2',
        wood: ['#764e32', '#8b5e3e', '#5b3a22'],
        legBack: '#462b17'
      },
      charcoal: {
        arm: ['#514f4c', '#63615e', '#43413e'],
        back: ['#605e5b', '#494744', '#363432'],
        seat: ['#6a6864', '#52504d', '#3c3a37'],
        frame: '#3d3b38',
        pilA: ['#c6934c', '#9b6c2c'],
        pilB: ['#ebe2d3', '#cbbba4'],
        throwC: '#c8bca8',
        wood: ['#462b17', '#5e3c23', '#311c0e'],
        legBack: '#26150a'
      }
    };
    var pal = palettes[paletteKey] || palettes.linen;
    var u = k / 10, x0 = cx - 360 * u, y0 = floor - 320 * u;
    var d = function (n) { return id + n; };
    var g = '<defs>' +
      '<linearGradient id="' + d('arm') + '" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="' + pal.arm[0] + '"/><stop offset=".45" stop-color="' + pal.arm[1] + '"/><stop offset="1" stop-color="' + pal.arm[2] + '"/></linearGradient>' +
      '<linearGradient id="' + d('armR') + '" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="' + pal.arm[0] + '"/><stop offset=".45" stop-color="' + pal.arm[1] + '"/><stop offset="1" stop-color="' + pal.arm[2] + '"/></linearGradient>' +
      '<linearGradient id="' + d('back') + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + pal.back[0] + '"/><stop offset=".6" stop-color="' + pal.back[1] + '"/><stop offset="1" stop-color="' + pal.back[2] + '"/></linearGradient>' +
      '<linearGradient id="' + d('seat') + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + pal.seat[0] + '"/><stop offset=".28" stop-color="' + pal.seat[1] + '"/><stop offset="1" stop-color="' + pal.seat[2] + '"/></linearGradient>' +
      '<linearGradient id="' + d('pilA') + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + pal.pilA[0] + '"/><stop offset="1" stop-color="' + pal.pilA[1] + '"/></linearGradient>' +
      '<linearGradient id="' + d('pilB') + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + pal.pilB[0] + '"/><stop offset="1" stop-color="' + pal.pilB[1] + '"/></linearGradient>' +
      '<linearGradient id="' + d('wood') + '" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="' + pal.wood[0] + '"/><stop offset=".5" stop-color="' + pal.wood[1] + '"/><stop offset="1" stop-color="' + pal.wood[2] + '"/></linearGradient>' +
      '<filter id="' + d('blur') + '" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="10"/></filter>' +
      '</defs>';
    var inner = '';
    inner += '<ellipse cx="360" cy="322" rx="355" ry="15" fill="rgba(35,24,14,.28)" filter="url(#' + d('blur') + ')"/>';
    inner += '<polygon points="88,284 106,284 100,318 93,318" fill="' + pal.legBack + '"/><polygon points="614,284 632,284 627,318 620,318" fill="' + pal.legBack + '"/>';
    inner += '<polygon points="36,282 62,282 52,320 43,320" fill="url(#' + d('wood') + ')"/><polygon points="658,282 684,282 677,320 668,320" fill="url(#' + d('wood') + ')"/>';
    inner += '<rect x="16" y="264" width="688" height="22" rx="4" fill="url(#' + d('wood') + ')"/>';
    inner += '<rect x="34" y="42" width="652" height="226" rx="22" fill="' + pal.frame + '"/>';
    for (var i = 0; i < 3; i++) {
      var bx = 66 + i * 197;
      inner += '<rect x="' + bx + '" y="48" width="193" height="160" rx="20" fill="url(#' + d('back') + ')" stroke="rgba(40,30,20,.16)" stroke-width="1.5"/>' +
        '<path d="M' + (bx + 22) + ' 60 Q' + (bx + 96) + ' 52 ' + (bx + 170) + ' 60" stroke="rgba(255,255,255,.32)" stroke-width="2.5" fill="none" stroke-linecap="round"/>';
    }
    for (var j = 0; j < 3; j++) {
      var sx = 66 + j * 197;
      inner += '<rect x="' + sx + '" y="188" width="194" height="78" rx="14" fill="url(#' + d('seat') + ')" stroke="rgba(40,30,20,.18)" stroke-width="1.5"/>' +
        '<path d="M' + (sx + 14) + ' 194 L' + (sx + 180) + ' 194" stroke="rgba(255,255,255,.35)" stroke-width="2.5" stroke-linecap="round"/>';
    }
    inner += '<rect x="2" y="124" width="68" height="144" rx="18" fill="url(#' + d('arm') + ')" stroke="rgba(40,30,20,.16)" stroke-width="1.5"/>' +
      '<rect x="650" y="124" width="68" height="144" rx="18" fill="url(#' + d('armR') + ')" stroke="rgba(40,30,20,.16)" stroke-width="1.5"/>' +
      '<path d="M16 136 Q36 130 56 136" stroke="rgba(255,255,255,.32)" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
      '<path d="M664 136 Q684 130 704 136" stroke="rgba(255,255,255,.32)" stroke-width="2.5" fill="none" stroke-linecap="round"/>';
    inner += '<path d="M584 190 Q624 186 644 212 L646 276 Q616 280 584 272 Z" fill="' + pal.throwC + '" stroke="rgba(40,30,20,.16)" stroke-width="1.5"/>';
    inner += '<g transform="rotate(-10 132 152)"><rect x="78" y="96" width="110" height="106" rx="18" fill="url(#' + d('pilA') + ')"/><path d="M94 106 Q133 98 172 106" stroke="rgba(255,255,255,.25)" stroke-width="2.5" fill="none" stroke-linecap="round"/></g>' +
      '<g transform="rotate(8 584 152)"><rect x="528" y="98" width="110" height="104" rx="18" fill="url(#' + d('pilB') + ')"/><path d="M544 108 Q583 100 622 108" stroke="rgba(255,255,255,.25)" stroke-width="2.5" fill="none" stroke-linecap="round"/></g>';
    return g + '<g transform="translate(' + x0 + ' ' + y0 + ') scale(' + u + ')">' + inner + '</g>';
  }

  function plantSVG(id, plantKey) {
    var pfx = id || 'gw';
    var kind = plantKey || 'fiddle';
    var g = '<defs>' +
      '<radialGradient id="' + pfx + 'PlantSh" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(35,24,14,.32)"/><stop offset="1" stop-color="rgba(35,24,14,0)"/></radialGradient>';

    if (kind === 'olive') {
      g += '<linearGradient id="' + pfx + 'OlLeaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#94a38a"/><stop offset="1" stop-color="#607058"/></linearGradient>' +
        '<linearGradient id="' + pfx + 'OlPot" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b99a7e"/><stop offset=".42" stop-color="#d8be9f"/><stop offset="1" stop-color="#9e7f63"/></linearGradient></defs>' +
        '<ellipse cx="100" cy="394" rx="52" ry="8.5" fill="url(#' + pfx + 'PlantSh)"/>' +
        '<path d="M100 300 Q98 242 94 196 Q90 156 104 94" stroke="#6b5845" stroke-width="4.5" stroke-linecap="round" fill="none"/>' +
        '<path d="M95 198 Q72 174 52 132" stroke="#6b5845" stroke-width="2.6" stroke-linecap="round" fill="none"/>' +
        '<path d="M97 174 Q124 148 144 108" stroke="#6b5845" stroke-width="2.5" stroke-linecap="round" fill="none"/>' +
        '<path d="M98 138 Q78 112 72 78" stroke="#6b5845" stroke-width="2.2" stroke-linecap="round" fill="none"/>' +
        '<path d="M101 124 Q118 96 128 66" stroke="#6b5845" stroke-width="2" stroke-linecap="round" fill="none"/>';
      [[52,132,-48],[42,148,-62],[64,154,-28],[74,174,-34],[144,108,42],[152,126,58],[128,136,24],[118,158,34],
       [72,78,-22],[58,92,-46],[86,96,-8],[104,64,6],[128,66,32],[138,84,48],[114,88,18],[90,126,-26],[112,116,26],
       [68,118,-42],[132,102,42],[96,178,12],[82,152,-20],[116,144,24]].forEach(function (lf) {
        g += '<g transform="translate(' + lf[0] + ' ' + lf[1] + ') rotate(' + lf[2] + ')"><ellipse cx="0" cy="0" rx="5" ry="15" fill="url(#' + pfx + 'OlLeaf)"/><line x1="0" y1="-12" x2="0" y2="12" stroke="rgba(255,255,255,.25)" stroke-width=".9"/></g>';
      });
      g += '<path d="M64 294 L136 294 L128 388 Q100 396 72 388 Z" fill="url(#' + pfx + 'OlPot)"/>' +
        '<ellipse cx="100" cy="294" rx="36" ry="5" fill="#5b4330"/>';
      return '<svg viewBox="0 0 200 400" preserveAspectRatio="xMidYMax meet" style="overflow:visible;display:block;width:100%;height:100%" aria-hidden="true">' + g + '</svg>';
    }

    if (kind === 'palm') {
      g += '<linearGradient id="' + pfx + 'PmLeaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c9466"/><stop offset="1" stop-color="#485c38"/></linearGradient>' +
        '<linearGradient id="' + pfx + 'PmPot" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c39d72"/><stop offset=".5" stop-color="#dcc09a"/><stop offset="1" stop-color="#a68158"/></linearGradient></defs>' +
        '<ellipse cx="100" cy="394" rx="54" ry="8.5" fill="url(#' + pfx + 'PlantSh)"/>';
      [[-76,120,-52],[-48,74,-28],[0,52,0],[46,74,28],[76,120,52]].forEach(function (fr) {
        var tx = 100 + fr[0], ty = fr[1];
        g += '<path d="M100 300 Q' + (100 + fr[0] * 0.35) + ' ' + (180 + ty * 0.2) + ' ' + tx + ' ' + ty + '" stroke="#5f6f4a" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
        for (var s = 0.25; s <= 0.95; s += 0.14) {
          var px = 100 + fr[0] * s * 0.85, py = 300 - (300 - ty) * Math.pow(s, 0.82);
          g += '<path d="M' + px + ' ' + py + ' Q' + (px - 22) + ' ' + (py - 8) + ' ' + (px - 30) + ' ' + (py + 6) + ' Q' + (px - 14) + ' ' + (py + 2) + ' ' + px + ' ' + py + ' Z" fill="url(#' + pfx + 'PmLeaf)"/>';
          g += '<path d="M' + px + ' ' + py + ' Q' + (px + 22) + ' ' + (py - 8) + ' ' + (px + 30) + ' ' + (py + 6) + ' Q' + (px + 14) + ' ' + (py + 2) + ' ' + px + ' ' + py + ' Z" fill="url(#' + pfx + 'PmLeaf)"/>';
        }
      });
      g += '<path d="M62 296 L138 296 L130 388 Q100 396 70 388 Z" fill="url(#' + pfx + 'PmPot)"/>' +
        '<ellipse cx="100" cy="296" rx="38" ry="5" fill="#5b4330"/>';
      for (var wy = 312; wy <= 376; wy += 16) {
        g += '<path d="M' + (64 + (wy - 296) * 0.08) + ' ' + wy + ' Q100 ' + (wy + 5) + ' ' + (136 - (wy - 296) * 0.08) + ' ' + wy + '" stroke="rgba(75,50,25,.22)" stroke-width="1.6" fill="none"/>';
      }
      return '<svg viewBox="0 0 200 400" preserveAspectRatio="xMidYMax meet" style="overflow:visible;display:block;width:100%;height:100%" aria-hidden="true">' + g + '</svg>';
    }

    if (kind === 'monstera') {
      g += '<linearGradient id="' + pfx + 'MnA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#607a52"/><stop offset="1" stop-color="#374b2e"/></linearGradient>' +
        '<linearGradient id="' + pfx + 'MnB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#738f62"/><stop offset="1" stop-color="#455b39"/></linearGradient>' +
        '<linearGradient id="' + pfx + 'MnPot" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#dfd7ca"/><stop offset=".45" stop-color="#f2ece1"/><stop offset="1" stop-color="#c6bcb0"/></linearGradient></defs>' +
        '<ellipse cx="100" cy="394" rx="54" ry="8.5" fill="url(#' + pfx + 'PlantSh)"/>';
      [[52,188,-32,0.86],[148,184,32,0.86],[68,128,-18,0.95],[132,126,18,0.95],[100,96,2,1.02],[100,170,-4,0.88]].forEach(function (lf, idx) {
        g += '<path d="M100 298 Q' + ((100 + lf[0]) * 0.5) + ' ' + (240) + ' ' + lf[0] + ' ' + lf[1] + '" stroke="#4b5e40" stroke-width="2.8" fill="none"/>' +
          '<g transform="translate(' + lf[0] + ' ' + lf[1] + ') rotate(' + lf[2] + ') scale(' + lf[3] + ')">' +
          '<path d="M0 -34 C24 -34 36 -10 30 16 C25 32 10 36 0 28 C-10 36 -25 32 -30 16 C-36 -10 -24 -34 0 -34 Z" fill="url(#' + pfx + 'Mn' + (idx % 2 ? 'A' : 'B') + ')"/>' +
          '<path d="M0 -28 L0 25 M-18 -8 L-5 -2 M18 -8 L5 -2 M-21 8 L-5 10 M21 8 L5 10" stroke="rgba(255,255,255,.22)" stroke-width="1.3" stroke-linecap="round"/>' +
          '</g>';
      });
      g += '<path d="M62 296 L138 296 L128 388 Q100 396 72 388 Z" fill="url(#' + pfx + 'MnPot)"/>' +
        '<ellipse cx="100" cy="296" rx="38" ry="5" fill="#5b4330"/>';
      return '<svg viewBox="0 0 200 400" preserveAspectRatio="xMidYMax meet" style="overflow:visible;display:block;width:100%;height:100%" aria-hidden="true">' + g + '</svg>';
    }

    // Default: fiddle (Sculptural Fiddle Leaf Fig)
    var leaves = [
      [-58,155,48,15,-42],[-34,195,52,16,-24],[-10,224,54,16,-8],[16,218,52,15,12],
      [42,188,50,15,28],[62,152,46,14,45],[-74,122,42,13,-56],[74,118,42,13,54],
      [-28,150,46,14,-18],[28,148,46,14,20],[0,180,48,15,3],[-44,128,40,12,-34],[44,125,40,12,36]
    ];
    g += '<linearGradient id="' + pfx + 'LeafA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6e8260"/><stop offset="1" stop-color="#3e4f35"/></linearGradient>' +
      '<linearGradient id="' + pfx + 'LeafB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7f9470"/><stop offset="1" stop-color="#4b5e40"/></linearGradient>' +
      '<linearGradient id="' + pfx + 'Pot" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b99a7e"/><stop offset=".42" stop-color="#d8be9f"/><stop offset="1" stop-color="#9e7f63"/></linearGradient></defs>';
    g += '<ellipse cx="100" cy="394" rx="56" ry="9" fill="url(#' + pfx + 'PlantSh)"/>';
    [[-64,155],[-34,195],[-8,224],[18,218],[44,188],[66,152],[-76,122],[76,118]].forEach(function (s) {
      g += '<path d="M100 302 Q' + (100 + s[0] * 0.25) + ' ' + (302 - s[1] * 0.55) + ' ' + (100 + s[0]) + ' ' + (302 - s[1] + 18) + '" stroke="#5a4938" stroke-width="2.6" stroke-linecap="round" fill="none"/>';
    });
    leaves.forEach(function (l, i) {
      var x = 100 + l[0], y = 302 - l[1] + 10, rot = l[4];
      g += '<g transform="translate(' + x + ' ' + y + ') rotate(' + rot + ')"><path d="M0 ' + (-l[2]*0.55) + ' C' + l[3] + ' ' + (-l[2]*0.25) + ' ' + l[3] + ' ' + (l[2]*0.25) + ' 0 ' + (l[2]*0.55) + ' C' + (-l[3]) + ' ' + (l[2]*0.25) + ' ' + (-l[3]) + ' ' + (-l[2]*0.25) + ' 0 ' + (-l[2]*0.55) + ' Z" fill="url(#' + pfx + 'Leaf' + (i % 2 ? 'A' : 'B') + ')"/><path d="M0 ' + (-l[2]*0.46) + ' L0 ' + (l[2]*0.46) + '" stroke="rgba(255,255,255,.22)" stroke-width="1.2"/></g>';
    });
    g += '<path d="M62 296 L138 296 L128 388 Q100 396 72 388 Z" fill="url(#' + pfx + 'Pot)"/>' +
      '<path d="M62 296 Q100 303 138 296" stroke="rgba(255,255,255,.35)" stroke-width="2" fill="none"/>' +
      '<ellipse cx="100" cy="296" rx="38" ry="5" fill="#5b4330"/>';
    for (var f = 74; f <= 126; f += 13) {
      g += '<line x1="' + f + '" y1="302" x2="' + (100 + (f - 100) * 0.84) + '" y2="387" stroke="rgba(60,40,22,.12)" stroke-width="1.4"/>';
    }
    return '<svg viewBox="0 0 200 400" preserveAspectRatio="xMidYMax meet" style="overflow:visible;display:block;width:100%;height:100%" aria-hidden="true">' + g + '</svg>';
  }

  function lampSVG(id) {
    var pfx = id || 'gw';
    return '<svg viewBox="0 0 130 400" preserveAspectRatio="xMidYMax meet" style="overflow:visible;display:block;width:100%;height:100%" aria-hidden="true"><defs>' +
      '<radialGradient id="' + pfx + 'Glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffe6b5" stop-opacity=".68"/><stop offset=".55" stop-color="#ffe6b5" stop-opacity=".18"/><stop offset="1" stop-color="#ffe6b5" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="' + pfx + 'Brass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9b7b46"/><stop offset=".5" stop-color="#d4b377"/><stop offset="1" stop-color="#876838"/></linearGradient>' +
      '<linearGradient id="' + pfx + 'Shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e7dcc7"/><stop offset=".48" stop-color="#fbf5e8"/><stop offset="1" stop-color="#d6c8ad"/></linearGradient></defs>' +
      '<ellipse cx="65" cy="395" rx="34" ry="5.5" fill="rgba(35,24,14,.26)"/><ellipse cx="65" cy="390" rx="28" ry="5" fill="#2c2621"/>' +
      '<rect x="63" y="82" width="4" height="308" fill="url(#' + pfx + 'Brass)"/>' +
      '<ellipse cx="65" cy="68" rx="105" ry="96" fill="url(#' + pfx + 'Glow)"/>' +
      '<path d="M29 94 L101 94 L93 38 L37 38 Z" fill="url(#' + pfx + 'Shade)"/><ellipse cx="65" cy="38" rx="28" ry="3.5" fill="#f7efe0"/></svg>';
  }

  var ROOM_SCENES = [
    { id: 'studio', label: 'Studio', kind: 'studio' },
    { id: 'living', label: 'Living Room', src: 'assets/rooms/room-living.jpg', bottomFrac: 0.56 },
    { id: 'bedroom-1', label: 'Bedroom 1', src: 'assets/rooms/room-bedroom-1.jpg', bottomFrac: 0.56 },
    { id: 'bedroom-2', label: 'Bedroom 2', src: 'assets/rooms/room-bedroom-2.jpg', bottomFrac: 0.50 },
    { id: 'hall', label: 'Hall', src: 'assets/rooms/room-hall.jpg', bottomFrac: 0.58 },
    { id: 'study', label: 'Study Room', src: 'assets/rooms/room-study.jpg', bottomFrac: 0.56 }
  ];
  var PLANT_THEMES = [
    { id: 'fiddle', name: 'Fiddle Leaf', swatch: '#5f7351' },
    { id: 'olive', name: 'Olive Tree', swatch: '#8a9b80' },
    { id: 'monstera', name: 'Monstera', swatch: '#4a623f' },
    { id: 'palm', name: 'Areca Palm', swatch: '#6d8455' }
  ];
  var WALL_THEMES = [
    { id: 'plaster', name: 'Warm Plaster', swatch: '#e4d8c4' },
    { id: 'ivory', name: 'Gallery Ivory', swatch: '#f3efe6' },
    { id: 'sage', name: 'Soft Sage', swatch: '#cdd6c7' },
    { id: 'taupe', name: 'Clay Taupe', swatch: '#c5b7a5' },
    { id: 'charcoal', name: 'Studio Charcoal', swatch: '#3d3a37' }
  ];
  var SOFA_THEMES = [
    { id: 'linen', name: 'Warm Linen', swatch: '#dfd3c1' },
    { id: 'cognac', name: 'Cognac Tan', swatch: '#b9774a' },
    { id: 'olive', name: 'Olive Moss', swatch: '#75826a' },
    { id: 'charcoal', name: 'Slate Charcoal', swatch: '#494744' }
  ];

  /* -----------------------------------------------------------------------
     Modal shell
     ----------------------------------------------------------------------- */
  function openRoom(target, opts) {
    opts = opts || {};
    var products = target && target.items ? target.items.slice() : [target];
    if (!products.length || !products[0]) return;
    var title = target.title || products[0].title;
    var sizes = sizesFor(products[0]);

    var modal = document.getElementById('modal');
    var state = {
      mode: opts.mode || 'room',
      orient: opts.orient || orientOf(products[0]),
      size: typeof opts.size === 'number' ? opts.size : 2,
      frame: frameById(opts.frame || 'box-black').id,
      wall: opts.wall || (products.length > 2 ? 420 : 400),
      scene: opts.scene || 'studio',
      wallTheme: opts.wallTheme || 'plaster',
      sofa: opts.sofa || 'linen',
      plant: opts.plant || 'fiddle',
      customWallSrc: null,
      customWallRatio: null,
      dist: 160,
      left: null,
      top: null,
      stream: null,
      denied: null
    };
    function currentSizes() { return sizesFor(products[0], state.orient); }
    function renderArtItems(dims, ppi) {
      var aspect = dims.w + ' / ' + dims.h;
      return products.map(function (p) {
        return frameHTML(p.img, state.frame, {
          widthIn: dims.w,
          pxPerIn: ppi,
          aspect: aspect,
          alt: p.title,
          eager: true
        });
      }).join('');
    }
    var resizeTimer = null;
    var onKey = function (e) { if (e.key === 'Escape') close(); };
    var onResize = function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { if (state.mode === 'room') paintStage(); }, 160);
    };

    modal.hidden = false;
    document.body.classList.add('is-locked');
    modal.innerHTML =
      '<div class="modal-backdrop" data-close></div>' +
      '<div class="room-shell" role="dialog" aria-modal="true" aria-label="View in room">' +
        '<div class="room-head">' +
          '<div><h3>View in room</h3><div class="sub">' + title + (products.length > 1 && !/set of/i.test(title) ? ' · set of ' + products.length : '') + '</div></div>' +
          '<button class="room-close" aria-label="Close" data-close>' +
            '<svg class="icon" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg>' +
          '</button>' +
        '</div>' +
        '<div class="room-tabs">' +
          '<button class="room-tab" data-mode="room">' +
            '<svg class="icon" style="width:14px;height:14px" viewBox="0 0 24 24"><path d="M3 10.5L12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>Room preview</button>' +
          '<button class="room-tab" data-mode="ar">' +
            '<svg class="icon" style="width:14px;height:14px" viewBox="0 0 24 24"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="12" r="3"/></svg>Try in your room</button>' +
        '</div>' +
        '<div id="roomStage"></div>' +
        '<div class="room-controls" id="roomControls"></div>' +
        '<div class="room-foot">' +
          '<p id="roomHint"></p>' +
          '<div class="actions">' +
            '<button class="btn btn--outline" data-mode="room">Room preview</button>' +
            '<button class="btn" id="roomDone">Done</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    var stage = modal.querySelector('#roomStage');
    var controls = modal.querySelector('#roomControls');
    var hint = modal.querySelector('#roomHint');

    function stopCamera() {
      if (state.stream) {
        state.stream.getTracks().forEach(function (t) { t.stop(); });
        state.stream = null;
      }
    }

    function close() {
      stopCamera();
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('keydown', onKey);
      modal.hidden = true;
      modal.innerHTML = '';
      document.body.classList.remove('is-locked');
    }

    modal.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = close; });
    modal.querySelector('#roomDone').onclick = close;
    modal.querySelectorAll('.room-tab').forEach(function (b) {
      b.onclick = function () { setMode(b.dataset.mode); };
    });
    modal.querySelectorAll('.room-foot [data-mode="room"]').forEach(function (b) {
      b.onclick = function () { setMode('room'); };
    });

    function setMode(mode) {
      if (state.mode === mode) return;
      state.mode = mode;
      state.left = null; state.top = null;
      stopCamera();
      if (mode === 'ar') startCameraOrPaint();
      else paintStage();
    }

    function startCameraOrPaint() {
      paintStage();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showArDenied('This browser does not support camera access. Use the room preview instead.');
        return;
      }
      navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      }).then(function (stream) {
        state.stream = stream;
        state.denied = null;
        var v = stage.querySelector('video');
        if (v) { v.srcObject = stream; v.play().catch(function () {}); }
        var d = stage.querySelector('.ar-denied');
        if (d) d.remove();
      }).catch(function () {
        showArDenied('Camera access was blocked. Allow camera access in your browser settings, or use the room preview.');
      });
    }

    function showArDenied(msg) {
      state.denied = msg;
      var scene = stage.querySelector('.ar-scene');
      if (!scene || scene.querySelector('.ar-denied')) return;
      scene.insertAdjacentHTML('beforeend',
        '<div class="ar-denied"><div><h4>Camera unavailable</h4><p>' + msg + '</p>' +
        '<button class="btn btn--light btn--sm" data-mode="room">Use room preview</button></div></div>');
      scene.querySelector('[data-mode="room"]').onclick = function () { setMode('room'); };
    }

    function wallPxPerCm() {
      var el = stage.querySelector('.room-scene');
      return el ? el.clientWidth / state.wall : 1;
    }

    function paintStage() {
      if (state.mode === 'room') paintRoom();
      else paintAr();
    }

    function sceneById(id) {
      return ROOM_SCENES.filter(function (r) { return r.id === id; })[0] || ROOM_SCENES[0];
    }

    function loadCustomWallFile(file) {
      if (!file || !file.type || file.type.indexOf('image/') !== 0) {
        toast('Please select an image file (JPG, PNG, or WEBP).');
        return;
      }
      var reader = new FileReader();
      reader.onload = function (ev) {
        var dataUrl = ev.target.result;
        var probe = new Image();
        probe.onload = function () {
          state.customWallSrc = dataUrl;
          state.customWallRatio = (probe.naturalWidth && probe.naturalHeight) ? (probe.naturalWidth / probe.naturalHeight) : (16 / 9);
          state.scene = 'custom';
          state.left = null;
          state.top = null;
          paintRoom();
          toast('Loaded your wall photo — drag the canvas to place it');
        };
        probe.src = dataUrl;
      };
      reader.readAsDataURL(file);
    }

    /* ---------------- Room preview ---------------- */
    function paintRoom() {
      var isCustom = state.scene === 'custom' && !!state.customWallSrc;
      var activeRoom = sceneById(state.scene);
      var isPhotoRoom = !isCustom && activeRoom.kind !== 'studio';

      if (isCustom) {
        stage.innerHTML =
          '<div class="room-scene room-scene--photo room-scene--custom">' +
            '<img class="room-photo-bg room-photo-bg--custom" src="' + state.customWallSrc + '" alt="Your uploaded wall">' +
            '<div class="room-hint">Drag the canvas onto your wall · adjust size, frame or wall width</div>' +
            '<div class="room-measure" id="roomMeasure"></div>' +
          '</div>';
      } else if (isPhotoRoom) {
        stage.innerHTML =
          '<div class="room-scene room-scene--photo">' +
            '<img class="room-photo-bg" src="' + activeRoom.src + '" alt="' + activeRoom.label + ' wall preview">' +
            '<div class="room-hint">' + activeRoom.label + ' · drag the artwork to place it · true to scale</div>' +
            '<div class="room-measure" id="roomMeasure"></div>' +
          '</div>';
      } else {
        stage.innerHTML =
          '<div class="room-scene room-scene--' + state.wallTheme + '">' +
            '<div class="room-floor"></div>' +
            '<div class="room-rug"></div>' +
            '<div class="room-skirt"></div>' +
            '<div class="room-sofa"><svg viewBox="0 26 720 310" preserveAspectRatio="xMidYMax meet" style="overflow:visible;display:block;width:100%;height:100%" aria-hidden="true">' + sofaSVG(360, 324, 10, 'rm-', state.sofa) + '</svg></div>' +
            '<div class="room-plant">' + plantSVG('rm', state.plant) + '</div>' +
            '<div class="room-lamp">' + lampSVG('rm') + '</div>' +
            '<div class="room-hint">Drag the artwork to place it · dimensions are true to scale</div>' +
            '<div class="room-measure" id="roomMeasure"></div>' +
          '</div>';
      }

      var scene = stage.querySelector('.room-scene');
      if (isCustom && state.customWallRatio) {
        var r = Math.max(0.65, Math.min(2.1, state.customWallRatio));
        scene.style.aspectRatio = r.toFixed(3);
      }

      // Support drag-and-drop wall photo upload directly onto the preview wall
      scene.addEventListener('dragover', function (e) { e.preventDefault(); scene.classList.add('is-drag'); });
      scene.addEventListener('dragleave', function () { scene.classList.remove('is-drag'); });
      scene.addEventListener('drop', function (e) {
        e.preventDefault();
        scene.classList.remove('is-drag');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
          loadCustomWallFile(e.dataTransfer.files[0]);
        }
      });

      var pxPerCm = scene.clientWidth / state.wall;
      var pxPerIn = pxPerCm * CM_PER_IN;
      var gapPx = 6 * pxPerCm;
      var sizes = currentSizes();
      if (state.size >= sizes.length) state.size = 0;
      var dims = sizes[state.size];
      var artHTML = renderArtItems(dims, pxPerIn);

      var wrap = document.createElement('div');
      wrap.className = 'room-art';
      wrap.id = 'roomArt';
      wrap.innerHTML = '<div style="display:flex;align-items:flex-end;gap:' + gapPx.toFixed(2) + 'px">' + artHTML + '</div>';
      scene.appendChild(wrap);

      var artW = wrap.offsetWidth, artH = wrap.offsetHeight;
      var stageW = scene.clientWidth, stageH = scene.clientHeight;
      var topClearance = 54;
      var left = state.left;
      var top = state.top;

      if (!isCustom && !isPhotoRoom) {
        // Studio SVG room scenery drawn at true physical scale
        var sofa = scene.querySelector('.room-sofa');
        var sofaW = 210 * pxPerCm, sofaH = (210 * 310 / 720) * pxPerCm;
        sofa.style.width = sofaW + 'px';
        sofa.style.height = sofaH + 'px';
        var plant = scene.querySelector('.room-plant');
        if (plant) { plant.style.width = (90 * pxPerCm) + 'px'; plant.style.height = (150 * pxPerCm) + 'px'; }
        var lamp = scene.querySelector('.room-lamp');
        if (lamp) { lamp.style.width = (45 * pxPerCm) + 'px'; lamp.style.height = (165 * pxPerCm) + 'px'; }
        var skirt = scene.querySelector('.room-skirt');
        if (skirt) skirt.style.height = Math.max(8, 10 * pxPerCm) + 'px';

        var hangGap = Math.max(12, 12 * pxPerCm);
        var sofaVisualOffset = sofaH * (22 / 310);
        if (left == null || top == null) {
          var sofaBox = sofa.getBoundingClientRect();
          var sceneBox = scene.getBoundingClientRect();
          var sofaVisualTop = sofaBox.top - sceneBox.top + sofaVisualOffset;
          left = (stageW - artW) / 2;
          top = sofaVisualTop - hangGap - artH;
          if (top < topClearance) {
            var shortfall = topClearance - top;
            scene.style.height = Math.ceil(stageH + shortfall / 0.89) + 'px';
            stageH = scene.clientHeight;
            sofaBox = sofa.getBoundingClientRect();
            sceneBox = scene.getBoundingClientRect();
            sofaVisualTop = sofaBox.top - sceneBox.top + sofaVisualOffset;
            top = sofaVisualTop - hangGap - artH;
          }
          top = Math.max(topClearance, Math.min(top, Math.max(topClearance, stageH - artH)));
        }
      } else {
        // 5 Room photos or customer's uploaded wall photo
        if (left == null || top == null) {
          left = (stageW - artW) / 2;
          var targetBottom = isCustom ? (stageH * 0.62) : (stageH * activeRoom.bottomFrac);
          top = targetBottom - artH;
          top = Math.max(topClearance, Math.min(top, Math.max(topClearance, stageH - artH - 28)));
        }
      }

      var maxLeft = Math.max(0, stageW - artW);
      var maxTop = Math.max(0, stageH - artH);
      wrap.style.left = Math.max(0, Math.min(maxLeft, left)) + 'px';
      wrap.style.top = Math.max(0, Math.min(maxTop, top)) + 'px';

      var measure = scene.querySelector('#roomMeasure');
      measure.textContent = dims.l + ' artwork · ' + Math.round(dims.w * CM_PER_IN) + ' × ' + Math.round(dims.h * CM_PER_IN) + ' cm · wall ' + state.wall + ' cm wide';

      makeDraggable(wrap, scene);

      var scenePills = ROOM_SCENES.map(function (r) {
        var isOn = !isCustom && state.scene === r.id;
        var thumb = r.src
          ? '<img src="' + r.src + '" alt="">'
          : '<span class="room-scene-pill__swatch" style="background:#e4d8c4"></span>';
        return '<button type="button" class="room-scene-pill' + (isOn ? ' is-on' : '') + '" data-room-scene="' + r.id + '">' +
          thumb + '<span>' + r.label + '</span></button>';
      }).join('');
      var uploadPill = '<label class="room-scene-pill room-scene-pill--upload' + (isCustom ? ' is-on' : '') + '">' +
        '<input type="file" id="roomWallFile" accept="image/*" hidden>' +
        (isCustom ? '<img src="' + state.customWallSrc + '" alt=""><span>Your Wall</span>' : '<span class="room-scene-pill__plus">+</span><span>Upload Your Wall</span>') +
      '</label>' + (isCustom ? '<button type="button" class="room-upload-clear" id="clearWallPhoto" title="Back to room presets">Reset</button>' : '');

      var wallDots = WALL_THEMES.map(function (t) {
        return '<button type="button" class="room-swatch' + (t.id === state.wallTheme ? ' is-on' : '') + '" data-wall-theme="' + t.id + '" title="Wall: ' + t.name + '" aria-label="Wall: ' + t.name + '"><i style="background:' + t.swatch + '"></i></button>';
      }).join('');
      var sofaDots = SOFA_THEMES.map(function (t) {
        return '<button type="button" class="room-swatch' + (t.id === state.sofa ? ' is-on' : '') + '" data-sofa="' + t.id + '" title="Sofa: ' + t.name + '" aria-label="Sofa: ' + t.name + '"><i style="background:' + t.swatch + '"></i></button>';
      }).join('');
      var plantDots = PLANT_THEMES.map(function (t) {
        return '<button type="button" class="room-swatch' + (t.id === state.plant ? ' is-on' : '') + '" data-plant="' + t.id + '" title="Plant: ' + t.name + '" aria-label="Plant: ' + t.name + '"><i style="background:' + t.swatch + '"></i></button>';
      }).join('');

      var ambienceHTML = (!isCustom && !isPhotoRoom)
        ? '<div class="room-ambience room-ambience--3">' +
            '<div><div class="opt-label">Wall</div><div class="room-swatches">' + wallDots + '</div></div>' +
            '<div><div class="opt-label">Sofa</div><div class="room-swatches">' + sofaDots + '</div></div>' +
            '<div><div class="opt-label">Plant</div><div class="room-swatches">' + plantDots + '</div></div>' +
          '</div>'
        : '<div class="room-upload-note">' +
            (isCustom
              ? 'Viewing on <strong>your uploaded wall photo</strong>. Adjust wall width to match your space, or drag a new photo onto the wall.'
              : 'Viewing in <strong>' + activeRoom.label + '</strong>. Switch rooms above, customize the Studio, or upload your own wall photo.') +
          '</div>';

      // Controls for room
      controls.innerHTML =
        '<div class="room-scenes-wrap">' +
          '<div class="opt-label" style="margin-bottom:7px">Room scene or upload your wall <span style="letter-spacing:0;text-transform:none;color:var(--muted);font-weight:400">' + (isCustom ? 'Custom photo' : (isPhotoRoom ? activeRoom.label : 'Interactive Studio')) + '</span></div>' +
          '<div class="room-scenes-bar">' + scenePills + uploadPill + '</div>' +
        '</div>' +
        '<div class="row" style="margin-top:14px">' +
          '<div class="group">' +
            '<div class="opt-label">Artwork size (' + (state.orient === 'landscape' ? 'Horizontal' : (state.orient === 'square' ? 'Square' : 'Portrait')) + ') <a href="#/pages/faqs" data-close>size guide</a></div>' +
            '<div class="size-opts">' + sizeChips(state.size, currentSizes(), state.frame) + '</div>' +
            '<div class="opt-label" style="margin-top:15px">Frame</div>' +
            frameChipsHtml() +
          '</div>' +
          '<div class="group" style="max-width:340px">' +
            '<div class="opt-label">Wall width <span id="wallVal" style="letter-spacing:0;text-transform:none;color:var(--muted)">' + state.wall + ' cm</span></div>' +
            '<div class="room-slider"><span>240</span><input id="wallRange" type="range" min="240" max="480" step="10" value="' + state.wall + '"><span>480</span></div>' +
            ambienceHTML +
            '<p class="tiny" style="margin-top:10px;text-transform:none;letter-spacing:0;line-height:1.5;color:var(--muted)">Measure your wall and set it here. ' + (isCustom || isPhotoRoom ? 'Canvas dimensions adjust live to scale.' : 'The sofa is 210 cm wide, for reference.') + '</p>' +
          '</div>' +
        '</div>';
      bindControls();
      var wallInput = controls.querySelector('#roomWallFile');
      if (wallInput) {
        wallInput.onchange = function () {
          if (this.files && this.files[0]) loadCustomWallFile(this.files[0]);
        };
      }
      var clearBtn = controls.querySelector('#clearWallPhoto');
      if (clearBtn) {
        clearBtn.onclick = function () {
          state.customWallSrc = null;
          state.customWallRatio = null;
          state.scene = 'studio';
          state.left = null;
          state.top = null;
          paintRoom();
        };
      }
      var range = controls.querySelector('#wallRange');
      if (range) {
        range.oninput = function () {
          state.wall = +this.value;
          controls.querySelector('#wallVal').textContent = state.wall + ' cm';
        };
        range.onchange = function () {
          state.wall = +this.value;
          state.left = null; state.top = null;
          paintRoom();
        };
      }
      hint.textContent = state.frame === 'rolled'
        ? 'Rolled canvas — shown flat for reference. It ships in a protective tube and needs stretching or framing before hanging.'
        : 'Shown at true size on a ' + state.wall + ' cm wall. Drag to move; switch rooms, upload your wall, or customize the sofa & plant.';
    }

    /* ---------------- Camera AR ---------------- */
    function paintAr() {
      stage.innerHTML =
        '<div class="ar-scene">' +
          '<video autoplay playsinline muted></video>' +
          '<div class="ar-hint">Point at the wall, stand about 1.5 m back, then adjust the distance.</div>' +
        '</div>' +
        '<div class="ar-controls">' +
          '<div class="room-slider" style="flex:1;min-width:240px;margin:0">' +
            '<span>Distance</span><input id="distRange" type="range" min="70" max="350" step="5" value="' + state.dist + '">' +
            '<b id="distVal">' + state.dist + ' cm</b>' +
          '</div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
            '<button class="btn btn--outline btn--sm" data-mode="room">Room preview</button>' +
            '<button class="btn btn--light btn--sm" id="arShot">Save photo</button>' +
          '</div>' +
        '</div>';

      var scene = stage.querySelector('.ar-scene');
      var pxPerCm = arPxPerCm(scene);
      var gapPx = 6 * pxPerCm;
      var pxPerIn = pxPerCm * CM_PER_IN;
      var wrap = document.createElement('div');
      wrap.className = 'ar-art';
      wrap.id = 'arArt';
      var sizes = currentSizes();
      if (state.size >= sizes.length) state.size = 0;
      var arDims = sizes[state.size];
      wrap.innerHTML = '<div style="display:flex;align-items:flex-end;gap:' + gapPx.toFixed(2) + 'px">' +
        renderArtItems(arDims, pxPerIn) + '</div>';
      scene.appendChild(wrap);

      var artW = wrap.offsetWidth, artH = wrap.offsetHeight;
      var stageW = scene.clientWidth, stageH = scene.clientHeight;
      wrap.style.left = (state.left == null ? (stageW - artW) / 2 : state.left) + 'px';
      wrap.style.top = (state.top == null ? stageH * 0.2 : state.top) + 'px';
      makeDraggable(wrap, scene);

      stage.querySelector('#distRange').oninput = function () {
        state.dist = +this.value;
        stage.querySelector('#distVal').textContent = state.dist + ' cm';
        var s = stage.querySelector('.ar-scene');
        var ppc = arPxPerCm(s);
        var ppi = ppc * CM_PER_IN;
        var px = state.left, py = state.top;
        var oldW = wrap.offsetWidth, oldH = wrap.offsetHeight;
        wrap.innerHTML = '<div style="display:flex;align-items:flex-end;gap:' + (6 * ppc).toFixed(2) + 'px">' +
          renderArtItems(arDims, ppi) + '</div>';
        state.left = px == null ? null : px + (oldW - wrap.offsetWidth) / 2;
        state.top = py == null ? null : py + (oldH - wrap.offsetHeight) / 2;
        wrap.style.left = (state.left == null ? (s.clientWidth - wrap.offsetWidth) / 2 : state.left) + 'px';
        wrap.style.top = (state.top == null ? s.clientHeight * 0.2 : state.top) + 'px';
      };

      controls.innerHTML =
        '<div class="row"><div class="group">' +
          '<div class="opt-label">Artwork size <span style="letter-spacing:0;text-transform:none;color:var(--muted)">' + arDims.l + '</span></div>' +
          '<div class="size-opts">' + sizeChips(state.size, sizes, state.frame) + '</div>' +
          '<div class="opt-label" style="margin-top:13px">Frame</div>' +
          frameChipsHtml() +
        '</div></div>';
      if (state.stream) {
        var vid = scene.querySelector('video');
        if (vid) { vid.srcObject = state.stream; vid.play().catch(function () {}); }
      }
      if (state.denied && !scene.querySelector('.ar-denied')) {
        scene.insertAdjacentHTML('beforeend',
          '<div class="ar-denied"><div><h4>Camera unavailable</h4><p>' + state.denied + '</p>' +
          '<button class="btn btn--light btn--sm" data-mode="room">Use room preview</button></div></div>');
        scene.querySelector('[data-mode="room"]').onclick = function () { setMode('room'); };
      }
      var shot = stage.querySelector('#arShot');
      if (shot) shot.onclick = function () { saveArPhoto(scene, wrap); };
      hint.textContent = state.frame === 'rolled'
        ? 'Rolled canvas — shown flat for reference; it ships in a tube and is not stretched.'
        : 'Camera preview is approximate: the artwork is scaled from the distance you set. Drag to position it.';
      bindControls(true);
    }

    function arPxPerCm(scene) {
      // Assume a 60° vertical field of view. Visible height at distance d:
      // 2 * d * tan(30°). This gives a believable true-size overlay.
      var visibleCm = 2 * state.dist * Math.tan(Math.PI / 6);
      return scene.clientHeight / visibleCm;
    }

    function saveArPhoto(scene, wrap) {
      var video = scene.querySelector('video');
      if (!video || !video.videoWidth) {
        toast('Camera is not ready yet.');
        return;
      }
      var c = document.createElement('canvas');
      c.width = video.videoWidth;
      c.height = video.videoHeight;
      var ctx = c.getContext('2d');
      ctx.drawImage(video, 0, 0, c.width, c.height);
      var scaleX = c.width / scene.clientWidth;
      var scaleY = c.height / scene.clientHeight;
      var frames = wrap.querySelectorAll('.frame');
      var wrapRect = wrap.getBoundingClientRect();
      var sceneRect = scene.getBoundingClientRect();
      var x0 = wrapRect.left - sceneRect.left;
      var y0 = wrapRect.top - sceneRect.top;
      var f = frameById(state.frame);
      frames.forEach(function (fr) {
        var r = fr.getBoundingClientRect();
        var x = (r.left - sceneRect.left) * scaleX;
        var y = (r.top - sceneRect.top) * scaleY;
        var w = r.width * scaleX;
        var h = r.height * scaleY;
        var bw = parseFloat(getComputedStyle(fr).borderTopWidth) * scaleX;
        if (f.group !== 'wrap') {
          ctx.fillStyle = f.c;
          ctx.fillRect(x, y, w, h);
          if (f.group === 'floating') {
            ctx.fillStyle = '#14110f';
            ctx.fillRect(x + bw, y + bw, w - bw * 2, h - bw * 2);
          } else if (f.group === 'mount') {
            ctx.fillStyle = '#f8f5ef';
            ctx.fillRect(x + bw, y + bw, w - bw * 2, h - bw * 2);
          } else {
            ctx.strokeStyle = 'rgba(0,0,0,.45)';
            ctx.lineWidth = Math.max(1, bw * 0.16);
            ctx.strokeRect(x + bw, y + bw, w - bw * 2, h - bw * 2);
          }
        }
        var img = fr.querySelector('img');
        if (img && img.complete) {
          var edge = (f.group === 'wrap' || f.group === 'rolled');
          var gap = f.group === 'floating' ? Math.max(2, bw * 0.34) : (f.group === 'mount' ? Math.max(6, bw * 1.45) : 0);
          ctx.drawImage(img, x + (edge ? 0 : bw + gap), y + (edge ? 0 : bw + gap), w - (edge ? 0 : (bw + gap) * 2), h - (edge ? 0 : (bw + gap) * 2));
        }
      });
      c.toBlob(function (blob) {
        if (!blob) return;
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'ahuja-atelier-room.jpg';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        toast('Photo saved to your downloads.');
      }, 'image/jpeg', 0.9);
    }

    function frameChipsHtml() {
      return framePickerHTML(state.frame, null, { disabledGroups: opts.disabledGroups, disabledWoodStyles: opts.disabledWoodStyles });
    }

    function bindControls() {
      controls.querySelectorAll('[data-size]').forEach(function (b) {
        b.onclick = function () {
          state.size = +b.dataset.size;
          state.left = null; state.top = null;
          if (state.mode === 'room') paintRoom(); else paintAr();
        };
      });
      bindFramePicker(controls, function () { return state.frame; }, function (nextId) {
        var nf = frameById(nextId);
        if ((opts.disabledGroups || []).indexOf(nf.group) > -1) return;
        if (nf.group === 'wood' && (opts.disabledWoodStyles || []).indexOf(nf.color) > -1) return;
        state.frame = nextId;
        if (state.mode === 'room') paintRoom(); else paintAr();
      });
      controls.querySelectorAll('[data-room-scene]').forEach(function (b) {
        b.onclick = function () {
          state.scene = b.dataset.roomScene;
          state.left = null; state.top = null;
          paintRoom();
        };
      });
      controls.querySelectorAll('[data-wall-theme]').forEach(function (b) {
        b.onclick = function () {
          state.wallTheme = b.dataset.wallTheme;
          paintRoom();
        };
      });
      controls.querySelectorAll('[data-sofa]').forEach(function (b) {
        b.onclick = function () {
          state.sofa = b.dataset.sofa;
          paintRoom();
        };
      });
      controls.querySelectorAll('[data-plant]').forEach(function (b) {
        b.onclick = function () {
          state.plant = b.dataset.plant;
          paintRoom();
        };
      });
      controls.querySelectorAll('[data-close]').forEach(function (a) {
        a.addEventListener('click', function () { setTimeout(close, 0); });
      });
    }

    function makeDraggable(el, scene) {
      var sx = 0, sy = 0, ox = 0, oy = 0, dragging = false;
      el.addEventListener('pointerdown', function (e) {
        if (e.target.closest('a,button')) return;
        dragging = true;
        el.setPointerCapture(e.pointerId);
        sx = e.clientX; sy = e.clientY;
        ox = parseFloat(el.style.left) || 0;
        oy = parseFloat(el.style.top) || 0;
        e.preventDefault();
      });
      el.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        var sw = scene.clientWidth, sh = scene.clientHeight;
        var maxX = Math.max(0, sw - el.offsetWidth), maxY = Math.max(0, sh - el.offsetHeight);
        var nx = Math.max(0, Math.min(maxX, ox + e.clientX - sx));
        var ny = Math.max(0, Math.min(maxY, oy + e.clientY - sy));
        el.style.left = nx + 'px';
        el.style.top = ny + 'px';
        state.left = nx; state.top = ny;
      });
      el.addEventListener('pointerup', function () { dragging = false; });
      el.addEventListener('pointercancel', function () { dragging = false; });
    }

    function toast(msg) {
      if (window.AA && window.AA.toast) return window.AA.toast(msg);
      var t = document.getElementById('toast');
      if (!t) return;
      t.textContent = msg;
      t.classList.add('is-on');
      setTimeout(function () { t.classList.remove('is-on'); }, 2600);
    }

    // Initial paint
    if (state.mode === 'ar') startCameraOrPaint(); else paintStage();
    window.addEventListener('resize', onResize);
    document.addEventListener('keydown', onKey);
    var closeBtn = modal.querySelector('.room-close');
    if (closeBtn) closeBtn.focus();
  }

  window.AA = {
    frameHTML: frameHTML,
    frameById: frameById,
    frameGroups: FRAME_GROUPS,
    frameColors: FRAME_COLORS,
    framePickerHTML: framePickerHTML,
    bindFramePicker: bindFramePicker,
    resolveFrameSelection: resolveFrameSelection,
    sizesFor: sizesFor,
    orientOf: orientOf,
    sizeShapeHTML: sizeShapeHTML,
    openRoom: openRoom,
    sofaSVG: sofaSVG,
    plantSVG: plantSVG,
    lampSVG: lampSVG,
    money: money,
    toast: function (msg) {
      var t = document.getElementById('toast');
      if (!t) return;
      t.textContent = msg;
      t.classList.add('is-on');
      clearTimeout(window.__aaToast);
      window.__aaToast = setTimeout(function () { t.classList.remove('is-on'); }, 2600);
    }
  };
})();

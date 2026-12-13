/* BroDrive — booking widget, live prices & on-site booking.
 * Needs: assets/js/rates.js (generated defaults) and assets/js/fare.js (shared fare engine). */
(function () {
  'use strict';
  var B = window.BRO, F = window.BroFare;
  if (!B || !F) return;
  var API = B.site.api || '';
  var inr = F.inr;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dtStr(d) { return dateStr(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return list[0]; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function nice(d) {
    try { return d.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }
    catch (e) { return d.toString(); }
  }
  /* fetch that gives up after ms, so a slow service never leaves the page waiting */
  function fetchT(url, opts, ms) {
    var ctl = window.AbortController ? new AbortController() : null, timer;
    opts = opts || {}; if (ctl) opts.signal = ctl.signal;
    return Promise.race([fetch(url, opts), new Promise(function (_, rej) {
      timer = setTimeout(function () { if (ctl) ctl.abort(); rej(new Error('timeout')); }, ms || 8000);
    })]).then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
  }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  /* ---------- Where did this visitor come from? (?ref=facebook links, or the site that linked here). Kept 30 days, sent with the booking. ---------- */
  var SOURCE = (function () {
    try {
      var q = new URLSearchParams(location.search), r = q.get('ref') || q.get('utm_source'), saved = JSON.parse(store('bro_src') || 'null');
      if (r) saved = { s: r.replace(/[^\w .-]/g, '').slice(0, 40), t: Date.now() };
      else if (!saved && document.referrer) {
        var h = new URL(document.referrer).host.replace(/^www\./, '');
        if (h && h !== location.host) saved = { s: h, t: Date.now() };
      }
      if (saved && Date.now() - saved.t < 30 * 864e5) { store('bro_src', JSON.stringify(saved)); return saved.s; }
    } catch (e) { }
    return '';
  })();

  /* ---------- Share BroDrive (phone share sheet, else WhatsApp) ---------- */
  var SHARE_TEXT = 'BroDrive \u2013 cabs, outstation taxis & self-drive cars in Chandigarh, Mohali & Panchkula. Instant fare & booking:';
  function shareSite(text, url) {
    url = url || 'https://brodrive.in/?ref=share';
    if (navigator.share) { navigator.share({ title: 'BroDrive', text: text || SHARE_TEXT, url: url }).catch(function () { }); return; }
    var wa = 'https://wa.me/?text=' + encodeURIComponent((text || SHARE_TEXT) + ' ' + url);
    var w = window.open(wa, '_blank', 'noopener'); if (!w) location.href = wa;
  }
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('[data-share]'); if (!a) return;
    ev.preventDefault(); shareSite(a.getAttribute('data-share-text') || '', a.getAttribute('data-share-url') || '');
  });

  /* ---------- Mobile nav ---------- */
  var tgl = $('.nav-toggle');
  if (tgl) {
    tgl.addEventListener('click', function () {
      var open = document.body.classList.toggle('nav-open');
      tgl.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $$('.site-nav a').forEach(function (a) {
      a.addEventListener('click', function () { document.body.classList.remove('nav-open'); tgl.setAttribute('aria-expanded', 'false'); });
    });
  }

  function renderEstimate(box, res, emptyMsg) {
    if (!res) { box.innerHTML = '<p class="est-empty">' + esc(emptyMsg) + '</p>'; return; }
    if (res.error) { box.innerHTML = '<p class="est-err">' + esc(res.error) + '</p>'; return; }
    var li = res.lines.map(function (l) {
      return '<li' + (l[2] ? ' class="' + l[2] + '"' : '') + '><span>' + esc(l[0]) + '</span><span>' + (l[1] === null ? '' : l[1] < 0 ? '\u2212' + inr(-l[1]) : inr(l[1])) + '</span></li>';
    }).join('');
    box.innerHTML = '<div class="est-total"><span>Estimated fare</span><strong>' + inr(res.total) + '</strong></div>' +
      '<ul class="est-lines">' + li + '</ul>' + (res.note ? '<p class="est-note">' + esc(res.note) + '</p>' : '');
  }

  /* Google Ads conversions: booking, WhatsApp chat, phone call (labels set in tools/build.py) */
  function conv(kind, value) {
    var to = B.site.ads && B.site.ads[kind];
    if (!to || typeof window.gtag !== 'function') return;
    var p = { send_to: to, currency: 'INR' };
    if (value) p.value = Math.round(value);
    window.gtag('event', 'conversion', p);
  }
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('a[href]'); if (!a) return;
    var h = a.getAttribute('href');
    if (/^tel:/.test(h)) conv('call');
    else if (/wa\.me\/\d/.test(h)) conv('whatsapp');
  }, true);
  function openWhatsApp(msg) {
    conv('whatsapp');
    var url = 'https://wa.me/' + B.site.whatsapp + '?text=' + encodeURIComponent(msg);
    var w = window.open(url, '_blank', 'noopener');
    if (!w) location.href = url;
  }

  function cabOptions(sel) {
    var cur = sel.value;
    sel.innerHTML = B.cab.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name + ' · ' + c.seats + ' seats · ' + inr(c.km) + '/km') + '</option>'; }).join('');
    if (cur && B.cab.some(function (c) { return c.id === cur; })) sel.value = cur;
  }
  function isBike(c) { return c && (c.icon === 'bike' || c.icon === 'scooter'); }
  function selfOptions(sel, kind) {
    var cur = sel.value; kind = kind || (sel.form && sel.form.getAttribute('data-kind')) || 'car';
    var list = B.self.filter(function (c) { return isBike(c) === (kind === 'bike'); });
    sel.innerHTML = list.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name + (c.models ? ' (' + c.models + ')' : '') + ' · ' + inr(c.day) + '/day') + '</option>'; }).join('');
    if (cur && list.some(function (c) { return c.id === cur; })) sel.value = cur;
  }

  /* ---------- Shared validation for name / mobile / email ---------- */
  function checkContact(form) {
    var e = form.elements, ok = true;
    function mark(name, bad) { var f = e[name].closest('.fld'); if (f) f.classList.toggle('invalid', bad); if (bad) ok = false; }
    var mob = String(e.mobile.value).replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '');
    mark('name', !e.name.value.trim());
    mark('mobile', !/^[6-9]\d{9}$/.test(mob));
    mark('email', !!e.email.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email.value.trim()));
    return ok;
  }

  /* ---------- Submit booking to the API (falls back to WhatsApp) ---------- */
  /* SafeHer: show family fields when ticked */
  document.addEventListener('change', function (ev) {
    var c = ev.target; if (!c || c.name !== 'safeher') return;
    var box = c.closest('.sh-box'), fam = box && $('[data-fam]', box); if (fam) fam.classList.toggle('is-hidden', !c.checked);
    if (c.checked && box) { var f1 = box.querySelector('input[name=fam1]'); if (f1) setTimeout(function () { f1.focus(); }, 50); }
  });
  function mob10(v) { v = String(v || '').replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, ''); return /^[6-9]\d{9}$/.test(v) ? v : ''; }
  function submitBooking(form, payload, waMsg, summary, viaWa) {
    var btn = $('button[type=submit]', form), err = $('.book-error', form);
    err.textContent = '';
    var sh = form.elements.safeher;
    if (sh && sh.checked) {
      var f1 = mob10(form.elements.fam1.value), f2 = mob10(form.elements.fam2.value);
      form.elements.fam1.closest('.fld').classList.toggle('invalid', !f1);
      if (!f1) { err.textContent = 'For SafeHer, add a family member\u2019s 10-digit mobile number.'; form.elements.fam1.focus(); return; }
      payload.safeher = 1; payload.family = [f1, f2].filter(Boolean).join(',');
      waMsg += '\nSafeHer ride: Yes (family: ' + payload.family.replace(',', ', ') + ')';
      summary = summary.concat([['SafeHer', 'On \u2013 ' + payload.family.split(',').length + ' family contact' + (f2 ? 's' : '')]]);
    }
    if (!API || viaWa) { openWhatsApp(waMsg); return; }
    btn.disabled = true; var label = btn.innerHTML; btn.textContent = 'Booking…';
    payload.action = 'book';
    if (SOURCE) payload.source = SOURCE;
    fetchT(API, { method: 'POST', body: JSON.stringify(payload) }, 30000)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error || 'Booking failed');
        showDone(form, j, payload, waMsg, summary);
      })
      .catch(function (x) {
        var why = x.message === 'timeout' ? 'The booking server is slow right now. Please wait a minute before trying again (your booking may still arrive).'
          : x.message && x.message !== 'Failed to fetch' ? x.message : 'We couldn\u2019t reach the booking server.';
        err.innerHTML = esc(why) +
          ' <button type="button" class="linkish" data-wa-fallback>Send on WhatsApp instead</button>';
        $('[data-wa-fallback]', err).addEventListener('click', function () { openWhatsApp(waMsg); });
      })
      .then(function () { btn.disabled = false; btn.innerHTML = label; });
  }

  function showDone(form, j, payload, waMsg, summary) {
    conv('booking', form._res && !form._res.error ? form._res.total : 0);
    var done = document.createElement('div');
    done.className = 'book-done';
    done.setAttribute('tabindex', '-1');
    done.innerHTML = '<div class="done-ic" aria-hidden="true">✓</div><h3>Booking received!</h3>' +
      '<p>Your booking ID is <b>' + esc(j.id) + '</b>. We’ll call you on <b>' + esc(payload.mobile) + '</b> shortly to confirm the car &amp; driver.' +
      (j.emailed ? ' A copy has been emailed to <b>' + esc(payload.email) + '</b>.' : '') + '</p>' +
      '<ul class="est-lines">' + summary.map(function (s) { return '<li><span>' + esc(s[0]) + '</span><span>' + esc(s[1]) + '</span></li>'; }).join('') +
      '<li><span>Estimated fare</span><span><b>' + inr(j.total) + '</b></span></li></ul>' +
      '<div class="book-actions"><a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/' + B.site.whatsapp + '?text=' +
      encodeURIComponent('Hi BroDrive! My booking ID is ' + j.id + '.') + '">WhatsApp us</a><button type="button" class="btn btn-ghost" data-again>New booking</button></div>' +
      (payload.safeher && j.trackUrl ? '<div class="sh-done"><b>SafeHer is on</b><p>Send your live trip link to your family now. It starts moving as soon as your driver sets off.</p><div class="sh-btns">' +
        payload.family.split(',').map(function (f, i) { return '<a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="https://wa.me/91' + f + '?text=' +
          encodeURIComponent('Hi! I\u2019ve booked a BroDrive ride (' + j.id + '). Track my ride live here: ' + j.trackUrl) + '">Send to family ' + (i + 1) + ' (\u2022\u2022' + f.slice(-4) + ')</a>'; }).join('') + '</div></div>' : '') +
      '<p class="share-line">Know someone who travels? <a href="https://wa.me/?text=' + encodeURIComponent(SHARE_TEXT + ' https://brodrive.in/?ref=share') + '" data-share>Share BroDrive with a friend</a></p>';
    form.hidden = true;
    form.parentNode.insertBefore(done, form.nextSibling);
    var tabs = $('.book-tabs', form.parentNode); if (tabs) tabs.classList.add('is-hidden');
    done.focus();
    $('[data-again]', done).addEventListener('click', function () {
      done.parentNode.removeChild(done); form.hidden = false; if (tabs) tabs.classList.remove('is-hidden');
    });
  }

  /* ---------- City ride: map (OpenStreetMap + Leaflet), place search (Photon), road distance (OSRM) ---------- */
  var CITY = { lat: 30.7333, lng: 76.7794, box: [76.55, 30.55, 77.05, 30.92] };
  var leafletP = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (!leafletP) leafletP = new Promise(function (res, rej) {
      var css = document.createElement('link'); css.rel = 'stylesheet';
      css.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.appendChild(css);
      var js = document.createElement('script'); js.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
      js.onload = function () { res(window.L); }; js.onerror = rej; document.head.appendChild(js);
    });
    return leafletP;
  }
  function inBox(lat, lng) { return lng >= CITY.box[0] && lng <= CITY.box[2] && lat >= CITY.box[1] && lat <= CITY.box[3]; }
  function hav(a, b) {
    var r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 12742 * Math.asin(Math.sqrt(x));
  }
  function placeName(ft) {
    var pr = ft.properties || {};
    var main = pr.name || [pr.housenumber, pr.street].filter(Boolean).join(' ') || pr.district || pr.city || 'Pinned location';
    var sub = [pr.street && pr.name ? pr.street : '', pr.district || pr.locality, pr.city || pr.county]
      .filter(function (x, i, a) { return x && x !== main && a.indexOf(x) === i; }).join(', ');
    return main + (sub ? ', ' + sub : '');
  }
  var OLA = (B.site && B.site.ola) || '';
  function photonReverse(lat, lng) {
    return fetchT('https://photon.komoot.io/reverse?lat=' + lat + '&lon=' + lng + '&lang=en', {}, 6000).then(function (r) { return r.json(); })
      .then(function (j) { return j.features && j.features[0] ? placeName(j.features[0]) : 'Pinned location'; });
  }
  function shortAddr(a) { return String(a || '').replace(/, India$/, '').replace(/, \d{6}(?=,|$)/, ''); }
  function reverseGeo(lat, lng) {
    var ola = OLA ? fetchT('https://api.olamaps.io/places/v1/reverse-geocode?latlng=' + lat + ',' + lng + '&api_key=' + OLA, {}, 6000)
      .then(function (r) { if (!r.ok) throw new Error('ola ' + r.status); return r.json(); })
      .then(function (j) { var a = j.results && j.results[0] && j.results[0].formatted_address; if (!a) throw new Error('none'); return shortAddr(a); })
      : Promise.reject(new Error('no key'));
    return ola.catch(function () { return photonReverse(lat, lng); })
      .catch(function () { return 'Pinned location (' + lat.toFixed(4) + ', ' + lng.toFixed(4) + ')'; });
  }
  /* Place search: Ola Maps (Indian shops, societies, SCOs) first, OpenStreetMap as backup. Only tricity results. */
  function olaSuggest(text) {
    if (!OLA) return Promise.reject(new Error('no key'));
    return fetchT('https://api.olamaps.io/places/v1/autocomplete?input=' + encodeURIComponent(text) + '&location=' + CITY.lat + ',' + CITY.lng + '&radius=40000&api_key=' + OLA, {}, 6000)
      .then(function (r) { if (!r.ok) throw new Error('ola ' + r.status); return r.json(); })
      .then(function (j) {
        return (j.predictions || []).filter(function (p) { var g = p.geometry && p.geometry.location; return g && inBox(g.lat, g.lng); }).map(function (p) {
          var g = p.geometry.location, sf = p.structured_formatting || {};
          return { main: sf.main_text || p.description, sub: shortAddr(sf.secondary_text || ''), lat: g.lat, lng: g.lng, label: shortAddr(p.description) };
        });
      });
  }
  function photonSuggest(text) {
    return fetchT('https://photon.komoot.io/api/?q=' + encodeURIComponent(text) + '&limit=6&lang=en&lat=' + CITY.lat + '&lon=' + CITY.lng + '&bbox=' + CITY.box.join(','), {}, 6000)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        return (j.features || []).filter(function (ft) { var c = ft.geometry.coordinates; return inBox(c[1], c[0]); }).map(function (ft) {
          var c = ft.geometry.coordinates, n = placeName(ft).split(', '), main = n.shift();
          return { main: main, sub: n.join(', '), lat: c[1], lng: c[0], label: placeName(ft) };
        });
      });
  }
  var SEARCHED = {};
  function searchPlaces(text) {
    var key = text.toLowerCase();
    if (SEARCHED[key]) return Promise.resolve(SEARCHED[key]);
    return olaSuggest(text).then(function (r) { return r.length ? r : photonSuggest(text); }).catch(function () { return photonSuggest(text); })
      .then(function (r) { SEARCHED[key] = r; return r; });
  }
  /* Road distance + route line: Ola Maps, then OSRM, else null (the straight-line estimate stays) */
  function decodePolyline(str) {
    var i = 0, lat = 0, lng = 0, out = [];
    while (i < str.length) {
      var b, sh = 0, r = 0;
      do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32);
      lat += (r & 1) ? ~(r >> 1) : (r >> 1); sh = 0; r = 0;
      do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32);
      lng += (r & 1) ? ~(r >> 1) : (r >> 1);
      out.push([lat / 1e5, lng / 1e5]);
    }
    return out;
  }
  function roadRoute(a, b) {
    var ola = OLA ? fetchT('https://api.olamaps.io/routing/v1/directions?origin=' + a.lat + ',' + a.lng + '&destination=' + b.lat + ',' + b.lng + '&api_key=' + OLA, { method: 'POST' }, 6000)
      .then(function (r) { if (!r.ok) throw new Error('ola ' + r.status); return r.json(); })
      .then(function (j) {
        var rt = j.routes && j.routes[0], lg = rt && rt.legs && rt.legs[0];
        if (!lg || !lg.distance) throw new Error('no route');
        return { km: lg.distance / 1000, sec: lg.duration, coords: rt.overview_polyline ? decodePolyline(rt.overview_polyline) : [] };
      }) : Promise.reject(new Error('no key'));
    return ola.catch(function () {
      return fetchT('https://router.project-osrm.org/route/v1/driving/' + a.lng + ',' + a.lat + ';' + b.lng + ',' + b.lat + '?overview=simplified&geometries=geojson', {}, 6000)
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var r0 = j.routes && j.routes[0]; if (!r0) throw new Error('no route');
          return { km: r0.distance / 1000, sec: r0.duration, coords: r0.geometry.coordinates.map(function (c) { return [c[1], c[0]]; }) };
        });
    }).catch(function () { return null; });
  }

  /* ---------- Any place in India (outstation pickup & drop) ---------- */
  var TRICITY = { chandigarh: [30.7333, 76.7794], mohali: [30.7046, 76.7179], panchkula: [30.6942, 76.8606], zirakpur: [30.6425, 76.8173], kharar: [30.7460, 76.6450] };
  function photonAnywhere(text) {
    return fetchT('https://photon.komoot.io/api/?q=' + encodeURIComponent(text) + '&limit=10&lang=en&lat=' + CITY.lat + '&lon=' + CITY.lng + '&zoom=7&bbox=68,6.5,97.5,35.7', {}, 6000)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var seen = {};
        return (j.features || []).filter(function (ft) { return !ft.properties.countrycode || ft.properties.countrycode === 'IN'; }).map(function (ft) {
          var c = ft.geometry.coordinates, pr = ft.properties, n = placeName(ft).split(', '), main = n.shift();
          if (pr.state && pr.state !== main && n.indexOf(pr.state) < 0) n.push(pr.state);
          return { main: main, sub: n.join(', '), lat: c[1], lng: c[0], label: [main].concat(n).join(', ') };
        }).filter(function (x) { var dup = seen[x.label]; seen[x.label] = 1; return !dup; });
      });
  }
  function olaAnywhere(text) {
    if (!OLA) return Promise.reject(new Error('no key'));
    return fetchT('https://api.olamaps.io/places/v1/autocomplete?input=' + encodeURIComponent(text) + '&location=' + CITY.lat + ',' + CITY.lng + '&api_key=' + OLA, {}, 6000)
      .then(function (r) { if (!r.ok) throw new Error('ola ' + r.status); return r.json(); })
      .then(function (j) {
        return (j.predictions || []).filter(function (p) { return p.geometry && p.geometry.location; }).map(function (p) {
          var g = p.geometry.location, st = p.structured_formatting || {};
          return { main: st.main_text || p.description, sub: shortAddr(st.secondary_text || ''), lat: g.lat, lng: g.lng, label: shortAddr(p.description) };
        });
      });
  }
  var ANY = {};
  function searchAnywhere(text) {
    var key = text.toLowerCase();
    if (ANY[key]) return Promise.resolve(ANY[key]);
    return olaAnywhere(text).then(function (r) { return r.length ? r : photonAnywhere(text); }, function () { return photonAnywhere(text); })
      .then(function (r) { if (r.length) ANY[key] = r; return r; });
  }
  /* Type-to-search list under a text box. o: { search, quick(text), pick(item), typed(), none() } */
  function suggest(input, list, o) {
    var t, q = 0, items = [], at = -1;
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'false');
    function hide() { q++; clearTimeout(t); items = []; at = -1; list.innerHTML = ''; input.setAttribute('aria-expanded', 'false'); }
    function show(arr, tail) {
      items = arr; at = -1;
      list.innerHTML = arr.map(function (it, i) { return '<li role="option" data-i="' + i + '">' + esc(it.main) + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</li>'; }).join('') +
        (tail ? '<li class="sugg-msg" aria-disabled="true"><small>' + esc(tail) + '</small></li>' : '');
      input.setAttribute('aria-expanded', list.innerHTML ? 'true' : 'false');
    }
    function take(i) { var it = items[i]; if (!it) return; hide(); input.value = it.label; o.pick(it); }
    function look(all) {
      var text = all ? '' : input.value.trim(), quick = o.quick ? o.quick(text) : [], id = ++q;
      clearTimeout(t);
      if (text.length < 3) { show(quick); return; }
      show(quick, 'Searching…');
      t = setTimeout(function () {
        o.search(text).then(function (r) {
          if (id !== q) return;
          var arr = quick.concat(r.filter(function (x) { return !quick.some(function (k) { return k.label === x.label; }); })).slice(0, 8);
          show(arr, arr.length ? '' : 'No match found. Try a nearby town or landmark.');
          if (!arr.length && o.none) o.none();
        }, function () { if (id === q) { show(quick, quick.length ? '' : 'Search isn’t working right now.'); if (o.none) o.none(); } });
      }, OLA ? 250 : 350);
    }
    input.addEventListener('input', function () { if (o.typed) o.typed(); look(); });
    input.addEventListener('focus', function () { if (input.readOnly) return; input.select(); if (o.quick) look(true); });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') return hide();
      if (!items.length) return;
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault(); at = (at + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        $$('li[data-i]', list).forEach(function (li, i) { li.setAttribute('aria-selected', i === at ? 'true' : 'false'); if (i === at) li.scrollIntoView({ block: 'nearest' }); });
      } else if (ev.key === 'Enter') { ev.preventDefault(); take(at < 0 ? 0 : at); }
    });
    list.addEventListener('mousedown', function (ev) { ev.preventDefault(); }); // keep focus until the tap lands
    list.addEventListener('click', function (ev) { var li = ev.target.closest('li[data-i]'); if (li) take(+li.getAttribute('data-i')); });
    input.addEventListener('blur', function () { setTimeout(function () { hide(); if (o.left) o.left(); }, 200); });
  }

  /* ---------- Notice rule: online booking 24+ hrs ahead; sooner than that on WhatsApp, 4+ hrs ahead ---------- */
  var LEAD = (B.site && B.site.lead) || { online: 24, whatsapp: 4 }, HR = 36e5;
  function slotAfter(hours) { var d = new Date(Date.now() + hours * HR), st = 30 * 6e4; return new Date(Math.ceil(d.getTime() / st) * st); }
  function firstSlot(h) { var d = new Date(); d.setDate(d.getDate() + 1); d.setHours(h, 0, 0, 0); if (d - Date.now() < LEAD.online * HR) d.setDate(d.getDate() + 1); return d; }
  /* Wires the "Book for later / Need it sooner" switch to the form's own date fields. io: { get() -> Date, set(Date) } */
  function initLead(form, io) {
    var note = $('[data-lead-note]', form), btn = $('button[type=submit]', form), err = $('.book-error', form);
    function kind() {
      var d = io.get(); if (!d || isNaN(d)) return null;
      var h = (d - Date.now()) / HR;
      return h >= LEAD.online - 0.2 ? 'later' : h >= LEAD.whatsapp - 0.2 ? 'now' : 'short';
    }
    function tooSoon() { return 'We need at least ' + LEAD.whatsapp + ' hours to arrange a vehicle. The earliest pickup is ' + nice(slotAfter(LEAD.whatsapp)) + '.'; }
    function paint() {
      var k = kind(), wa = k === 'now' || k === 'short';
      if (k) { var r = form.querySelector('input[name=lead][value="' + (wa ? 'now' : 'later') + '"]'); if (r) r.checked = true; }
      form._lead = k;
      note.classList.toggle('bad', k === 'short');
      note.textContent = k === 'short' ? tooSoon() : wa ? 'Pickup is within ' + LEAD.online + ' hours, so this goes straight to our WhatsApp. We’ll reply to confirm.' : 'Pickup is ' + LEAD.online + '+ hours away. Book online and we’ll call to confirm.';
      $$('[data-online-only]', form).forEach(function (el) { el.classList.toggle('is-hidden', wa); });
      var alt = $('[data-wa-alt]', form); if (alt) alt.classList.toggle('is-hidden', wa || !API);
      var lab = $('[data-submit-label]', btn); // looked up each time: the button is redrawn after a booking
      if (lab) lab.textContent = wa || !API ? 'Book on WhatsApp' : 'Confirm booking';
      btn.classList.toggle('btn-wa', wa); btn.classList.toggle('btn-primary', !wa);
      if (k !== 'short' && err.getAttribute('data-lead')) { err.textContent = ''; err.removeAttribute('data-lead'); }
    }
    $$('input[name=lead]', form).forEach(function (r) {
      r.addEventListener('change', function () {
        var k = kind();
        if (r.value === 'now' && k !== 'now') io.set(slotAfter(LEAD.whatsapp));
        if (r.value === 'later' && k !== 'later') io.set(firstSlot(10));
        paint();
      });
    });
    form.addEventListener('change', paint);
    form.addEventListener('input', paint);
    paint();
    return {
      paint: paint,
      /* 'later' | 'now' when it can go ahead, '' (with a message) when it can't */
      check: function () {
        paint();
        if (form._lead === 'later' || form._lead === 'now') return form._lead;
        err.setAttribute('data-lead', '1'); err.textContent = form._lead === 'short' ? tooSoon() : 'Please choose the pickup date and time.';
        return '';
      }
    };
  }

  function initCity(root, f) {
    var e = f.elements, mapEl = $('[data-map]', f), rides = $('[data-rides]', f), box = $('.estimate', f), err = $('.book-error', f);
    var pts = { pickup: null, drop: null }, map = null, markers = {}, line = null, routeKm = 0, seq = 0;
    var today = new Date(); e.date.value = dateStr(today); e.date.min = dateStr(today);
    function val(n) { var x = f.querySelector('input[name=' + n + ']:checked'); return x ? x.value : ''; }
    function showErr(m) { err.textContent = m; }
    function cityCars() { return B.cab.filter(function (c) { return c.cityKm > 0; }); }

    function renderRides() {
      var cur = val('car') || 'hatch', list = cityCars();
      rides.innerHTML = list.map(function (c) {
        return '<label class="ride"><input type="radio" name="car" value="' + esc(c.id) + '"' + (c.id === cur ? ' checked' : '') + '>' +
          '<svg viewBox="0 0 120 52" aria-hidden="true"><use href="#car-' + esc(c.icon || 'sedan') + '"/></svg>' +
          '<span><b>' + esc(c.name) + '</b><small>' + esc(c.seats) + ' seats · ' + esc(c.models) + '</small></span><span class="rf" data-rf="' + esc(c.id) + '">—</span></label>';
      }).join('');
      if (!val('car') && list.length) rides.querySelector('input').checked = true;
      calc();
    }
    function hour() {
      if (val('when') === 'later') return +((e.time.value || '09:00').split(':')[0]);
      return new Date(Date.now() + 20 * 6e4).getHours();
    }
    function calc() {
      $$('[data-later]', f).forEach(function (el) { el.classList.toggle('is-hidden', val('when') !== 'later'); });
      if (!(pts.pickup && pts.drop && routeKm > 0)) {
        f._res = null; $$('[data-rf]', f).forEach(function (el) { el.textContent = '—'; });
        return renderEstimate(box, null, 'Set pickup and drop to see your fare.');
      }
      if (routeKm > B.rules.cityMaxKm) {
        f._res = { error: 'That’s ' + routeKm + ' km – longer than a city ride. Please use the Outstation tab.' };
        return renderEstimate(box, f._res);
      }
      var h = hour();
      cityCars().forEach(function (c) { var el = f.querySelector('[data-rf="' + c.id + '"]'); if (el) el.textContent = inr(F.city(c, routeKm, h, B.rules).total); });
      var car = find(B.cab, val('car'));
      f._res = F.city(car, routeKm, h, B.rules);
      f._res.lines.unshift(['Distance ' + routeKm + ' km', null]);
      renderEstimate(box, f._res);
    }

    function drawMarker(k) {
      var L = window.L, p = pts[k];
      if (!map || !p) return;
      if (markers[k]) { markers[k].setLatLng([p.lat, p.lng]); return; }
      markers[k] = L.marker([p.lat, p.lng], { draggable: true, keyboard: false,
        icon: L.divIcon({ className: '', html: '<div class="pin ' + (k === 'pickup' ? 'a' : 'b') + '"></div>', iconSize: [26, 26], iconAnchor: [13, 26] }) }).addTo(map);
      markers[k].on('dragend', function (ev) { var ll = ev.target.getLatLng(); setPoint(k, ll.lat, ll.lng, null); });
    }
    function fit() {
      if (!map) return;
      var ll = ['pickup', 'drop'].filter(function (k) { return pts[k]; }).map(function (k) { return [pts[k].lat, pts[k].lng]; });
      if (ll.length === 2) map.fitBounds(ll, { padding: [36, 36], maxZoom: 15 }); else if (ll.length === 1) map.setView(ll[0], 14);
    }
    function route() {
      fit();
      if (line) { line.remove(); line = null; }
      if (!(pts.pickup && pts.drop)) { routeKm = 0; return calc(); }
      var id = ++seq, a = pts.pickup, b = pts.drop;
      routeKm = Math.max(1, Math.round(hav([a.lat, a.lng], [b.lat, b.lng]) * 13.5) / 10); // provisional: straight line x1.35
      calc();
      roadRoute(a, b).then(function (rt) {
        if (id !== seq || !rt) return; // no road route: the straight-line estimate stays
        routeKm = Math.max(1, Math.round(rt.km * 10) / 10);
        if (map && rt.coords.length > 1) line = window.L.polyline(rt.coords, { color: '#062A28', weight: 4, opacity: 0.75 }).addTo(map);
        calc();
      });
    }
    function setPoint(k, lat, lng, label) {
      if (!inBox(lat, lng)) { showErr('That spot is outside the tricity. For trips beyond Chandigarh, Mohali, Panchkula & Zirakpur, use the Outstation tab.'); return; }
      showErr('');
      pts[k] = { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 };
      var mine = pts[k];
      e[k].value = label || 'Finding address…';
      if (!label) reverseGeo(lat, lng).then(function (n) { if (pts[k] === mine) e[k].value = n; });
      drawMarker(k);
      route();
    }
    function ensureMap() {
      if (map) { map.invalidateSize(); return; }
      if (f._mapLoading) return;
      f._mapLoading = true;
      loadLeaflet().then(function (L) {
        mapEl.innerHTML = '';
        map = L.map(mapEl, { scrollWheelZoom: false }).setView([CITY.lat, CITY.lng], 12);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
        map.on('click', function (ev) { setPoint(!pts.pickup ? 'pickup' : 'drop', ev.latlng.lat, ev.latlng.lng, null); });
        drawMarker('pickup'); drawMarker('drop'); route();
      }).catch(function () { mapEl.innerHTML = '<p class="map-hint">Map unavailable – search for places below.</p>'; });
    }
    root._ensureMap = ensureMap;

    ['pickup', 'drop'].forEach(function (k) {
      var list = $('[data-sugg="' + k + '"]', f), t, q = 0;
      e[k].addEventListener('input', function () {
        pts[k] = null; if (markers[k]) { markers[k].remove(); markers[k] = null; } route();
        clearTimeout(t);
        t = setTimeout(function () {
          var text = e[k].value.trim(), id = ++q;
          if (text.length < 3) { list.innerHTML = ''; return; }
          searchPlaces(text).then(function (items) {
              if (id !== q) return;
              items = items.slice(0, 7);
              list._items = items;
              list.innerHTML = items.length ? items.map(function (it, i) {
                return '<li role="option" data-i="' + i + '">' + esc(it.main) + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</li>';
              }).join('') : '<li aria-disabled="true"><small>No matches in the tricity \u2013 try a nearby landmark or tap the map</small></li>';
            }).catch(function () { list.innerHTML = ''; });
        }, OLA ? 250 : 350);
      });
      list.addEventListener('click', function (ev) {
        var li = ev.target.closest('li[data-i]'); if (!li) return;
        var it = list._items[+li.getAttribute('data-i')];
        list.innerHTML = ''; ensureMap(); setPoint(k, it.lat, it.lng, it.label);
      });
      e[k].addEventListener('blur', function () { setTimeout(function () { list.innerHTML = ''; }, 250); });
    });

    $('[data-locate]', f).addEventListener('click', function () {
      var btn = this;
      if (!navigator.geolocation) return showErr('Location isn’t available on this device – please search instead.');
      btn.classList.add('busy');
      navigator.geolocation.getCurrentPosition(function (pos) {
        btn.classList.remove('busy'); ensureMap(); setPoint('pickup', pos.coords.latitude, pos.coords.longitude, null);
      }, function () {
        btn.classList.remove('busy'); showErr('Couldn’t get your location. Please allow location access, or search / tap the map.');
      }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
    });

    f.addEventListener('change', calc);
    e.time.addEventListener('input', calc);

    function message() {
      var car = find(B.cab, val('car'));
      var whenTxt = val('when') === 'later' ? nice(new Date(e.date.value + 'T' + (e.time.value || '09:00'))) : 'Now (as soon as possible)';
      var summary = [['Ride', car.name], ['Pickup', e.pickup.value], ['Drop', e.drop.value], ['Distance', routeKm + ' km'], ['When', whenTxt]];
      var m = ['Hi BroDrive! I want a CITY RIDE.', ''].concat(summary.map(function (x) { return x[0] + ': ' + x[1]; }));
      if (pts.pickup && pts.drop) m.push('Route: https://www.google.com/maps/dir/?api=1&origin=' + pts.pickup.lat + ',' + pts.pickup.lng + '&destination=' + pts.drop.lat + ',' + pts.drop.lng);
      if (f._res && !f._res.error) m.push('Website estimate: ' + inr(f._res.total));
      if (e.name.value) m.push('Name: ' + e.name.value);
      if (e.mobile.value) m.push('Mobile: ' + e.mobile.value);
      return { text: m.join('\n'), summary: summary, car: car };
    }
    $$('[data-wa-alt]', f).forEach(function (b) { b.addEventListener('click', function () { openWhatsApp(message().text); }); });

    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!(pts.pickup && pts.drop)) { showErr('Please set both pickup and drop (search, use your location, or tap the map).'); return; }
      if (!f._res || f._res.error) return;
      if (val('when') === 'later' && !e.date.value) { e.date.closest('.fld').classList.add('invalid'); return; }
      if (API && !checkContact(f)) { var bad = $('.fld.invalid input', f); if (bad) bad.focus(); return; }
      var msg = message();
      submitBooking(f, {
        service: 'city', pickup: e.pickup.value, drop: e.drop.value,
        pickupGeo: pts.pickup.lat + ',' + pts.pickup.lng, dropGeo: pts.drop.lat + ',' + pts.drop.lng, km: routeKm,
        when: val('when'), date: e.date.value, time: e.time.value || '09:00', carId: msg.car.id,
        name: e.name.value, mobile: e.mobile.value, email: e.email.value, website: e.website.value
      }, msg.text, msg.summary);
    });

    root._renderRides = renderRides;
    renderRides();
    if (!f.hidden) {
      var go = function () { setTimeout(ensureMap, 200); };
      var whenLoaded = function () { if (document.readyState === 'complete') go(); else window.addEventListener('load', go); };
      if ('IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (en) {
          if (en.some(function (x) { return x.isIntersecting; })) { io.disconnect(); whenLoaded(); }
        }, { rootMargin: '300px' });
        io.observe(mapEl);
      } else whenLoaded();
    }
  }

  /* ---------- Booking widget ---------- */
  var widgets = $$('[data-booking]');
  function initBooking(root) {
    /* Two modes (Book a Cab / Rent), each with its own options. option -> [mode, pane, sub-type] */
    var OPTS = { city: ['cab', 'city'], oneway: ['cab', 'cab', 'oneway'], round: ['cab', 'cab', 'round'],
      car: ['rent', 'self', 'car'], bike: ['rent', 'self', 'bike'], hourly: ['rent', 'cab', 'local'] };
    var modes = $$('[data-mode]', root), optBtns = $$('[data-opt]', root), optRows = $$('[data-opts]', root), panes = $$('[data-pane]', root);
    var hasCity = !!$('[data-pane="city"]', root);
    var lastOpt = { cab: hasCity ? 'city' : 'oneway', rent: 'car' };
    function choose(opt, init) {
      if (!OPTS[opt] || (opt === 'city' && !hasCity)) opt = hasCity ? 'city' : 'oneway';
      var o = OPTS[opt] || OPTS.city, mode = o[0], pane = o[1];
      lastOpt[mode] = opt; root._opt = opt;
      modes.forEach(function (m) { m.setAttribute('aria-selected', m.getAttribute('data-mode') === mode ? 'true' : 'false'); });
      optRows.forEach(function (r) { r.hidden = r.getAttribute('data-opts') !== mode; });
      optBtns.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-opt') === opt ? 'true' : 'false'); });
      panes.forEach(function (p) { p.hidden = p.getAttribute('data-pane') !== pane; });
      $$('.book-done', root).forEach(function (d) { d.parentNode.removeChild(d); });
      if (pane === 'cab') {
        var cfm = $('[data-pane="cab"]', root), r = cfm && cfm.querySelector('input[name=trip][value="' + o[2] + '"]');
        if (r) r.checked = true;
        if (opt === 'hourly' && root._hourlyPickup) root._hourlyPickup();
        if (root._calcCab) root._calcCab();
      }
      if (pane === 'self' && root._setKind) root._setKind(o[2]);
      if (pane === 'self') decNotice();
      if (pane === 'city' && root._ensureMap && !init) root._ensureMap();
    }
    modes.forEach(function (m) { m.addEventListener('click', function () { choose(lastOpt[m.getAttribute('data-mode')]); }); });
    optBtns.forEach(function (b) { b.addEventListener('click', function () { choose(b.getAttribute('data-opt')); }); });
    root._choose = choose;
    root._show = function (name, id) { // older links: 'city' | 'cab' | 'self'
      if (name === 'self') return choose(B.self.some(function (c) { return c.id === id && isBike(c); }) ? 'bike' : 'car');
      if (name === 'cab') return choose(OPTS[root._opt] && OPTS[root._opt][1] === 'cab' ? root._opt : 'oneway');
      choose('city');
    };

    var tomorrow = firstSlot(10); // first 10 AM that is 24+ hours away
    var soonest = slotAfter(LEAD.whatsapp), today = dateStr(soonest);
    var submitLabel = API ? 'Confirm booking' : 'Book on WhatsApp';
    $$('[data-submit-label]', root).forEach(function (s) { s.textContent = submitLabel; });
    $$('[data-wa-alt]', root).forEach(function (el) { el.classList.toggle('is-hidden', !API); });

    var cityPane = $('[data-pane="city"]', root);
    if (cityPane) initCity(root, cityPane);

    /* Cab pane */
    var cf = $('[data-pane="cab"]', root);
    if (cf) {
      var e = cf.elements;
      e.date.value = dateStr(tomorrow); e.date.min = today;
      e.rdate.value = dateStr(tomorrow); e.rdate.min = today;
e.time.value = '10:00';
      var box = $('.estimate', cf), other = $('[data-other]', cf), pts = { from: null, dest: null }, road = { key: '', km: 0 }, askKm = false, locErr = $('.book-error', cf);
      var trip = function () { return (cf.querySelector('input[name=trip]:checked') || {}).value || 'oneway'; };
      var popular = function (name) { name = String(name || '').trim().toLowerCase(); return (B.places || []).filter(function (x) { return x[0].toLowerCase() === name; })[0]; };
      /* A chosen place counts only while its text is still in the box */
      var place = function (k) {
        var v = e[k].value.trim(), word = /\b(chandigarh|mohali|panchkula|zirakpur|kharar)\b/i.exec(v);
        var c = TRICITY[v.toLowerCase()] || (k === 'from' && word && TRICITY[word[1].toLowerCase()]); // "Sector 22 Chandigarh" typed by hand
        if (pts[k] && pts[k].label === v) return pts[k];
        return c ? { label: v, lat: c[0], lng: c[1] } : null;
      };
      var findRoad = function (a, b) {
        var key = [a.lat, a.lng, b.lat, b.lng].join(',');
        if (road.key === key) return road.km;
        road = { key: key, km: Math.max(1, Math.round(hav([a.lat, a.lng], [b.lat, b.lng]) * 1.35)) }; // until the road distance arrives
        roadRoute(a, b).then(function (rt) { if (rt && road.key === key) { road.km = Math.max(1, Math.round(rt.km)); calcCab(); } });
        return road.km;
      };
      /* One-way km: our own table from the tricity to a listed town, else the real road distance, else what the customer types */
      var tripKm = function () {
        var pop = popular(e.dest.value), a = place('from'), b = place('dest');
        if (pop && a && inBox(a.lat, a.lng)) return pop[1];
        if (a && b) return findRoad(a, b);
        return askKm ? parseFloat(e.km.value) || 0 : 0;
      };
      /* A listed town has no map point of its own: look it up once so any pickup works */
      var locate = function (k) {
        var v = e[k].value.trim(); if (!v || place(k)) return;
        searchAnywhere(v).then(function (r) { if (r[0] && e[k].value.trim() === v) { pts[k] = { label: v, lat: r[0].lat, lng: r[0].lng }; calcCab(); } }, function () { });
      };
      var calcCab = function () {
        var t = trip(), dest = e.dest.value.trim();
        $$('[data-show]', cf).forEach(function (el) { el.classList.toggle('is-hidden', el.getAttribute('data-show').split(' ').indexOf(t) < 0); });
        var car = find(B.cab, e.car.value), a = place('from');
        cf._km = 0; cf._days = 1;
        if (t === 'local') { other.classList.add('is-hidden'); cf._res = F.cab(car, t, 0, 1, e.pkg.value, B.rules); return renderEstimate(box, cf._res); }
        var pop = popular(dest), known = (pop && a && inBox(a.lat, a.lng)) || (a && place('dest'));
        if (pop && a && !inBox(a.lat, a.lng)) locate('dest');
        other.classList.toggle('is-hidden', !(askKm && dest && !known));
        var km = tripKm();
        if (!(km > 0)) { cf._res = null; return renderEstimate(box, null, !dest ? 'Choose a drop place to see your fare.' : askKm ? 'Enter the approximate one-way distance to see your fare.' : 'Pick your place from the list to see the fare.'); }
        var days = 1;
        if (t === 'round') {
          var d1 = new Date(e.date.value + 'T00:00'), d2 = new Date(e.rdate.value + 'T00:00');
          if (e.rdate.value && d2 < d1) { cf._res = { error: 'Return date can’t be before the pickup date.' }; return renderEstimate(box, cf._res); }
          if (e.rdate.value && !isNaN(d2)) days = Math.round((d2 - d1) / 864e5) + 1;
        }
        cf._km = Math.round(km); cf._days = days;
        cf._res = F.cab(car, t, cf._km, days, e.pkg.value, B.rules);
        if (cf._res && !cf._res.error && a && !inBox(a.lat, a.lng)) cf._res.note = (cf._res.note ? cf._res.note + ' ' : '') + 'Pickup is outside the tricity: the car travels from Chandigarh, so we’ll confirm the final fare with you.';
        renderEstimate(box, cf._res);
      };
      var quickTowns = function (text) {
        text = text.toLowerCase();
        var hit = (B.places || []).filter(function (x) { return !text || x[0].toLowerCase().indexOf(text) >= 0; });
        if (!text) hit = ['Shimla', 'Manali', 'Delhi', 'Delhi Airport (IGI)', 'Amritsar', 'Dharamshala', 'Chandigarh Airport (IXC)'].map(popular).filter(Boolean);
        return hit.slice(0, 7).map(function (x) { return { main: x[0], sub: 'About ' + x[1] + ' km from Chandigarh', label: x[0], town: true }; });
      };
      var picked = function (k) {
        return function (it) {
          pts[k] = it.town ? null : { label: e[k].value.trim(), lat: it.lat, lng: it.lng };
          if (!it.town) pts[k].label = it.label;
          e[k].closest('.fld').classList.remove('invalid'); locErr.textContent = '';
          if (place('from') && (place('dest') || popular(e.dest.value))) askKm = false;
          calcCab();
        };
      };
      var left = function () { // typed but not chosen: offer the manual distance instead of a dead end
        if (trip() !== 'local' && e.dest.value.trim() && !(place('from') && (place('dest') || popular(e.dest.value)))) { askKm = true; calcCab(); }
      };
      suggest(e.from, $('[data-sugg="from"]', cf), { typed: function () { pts.from = null; }, pick: picked('from'), left: left,
        search: function (q) { return trip() === 'local' ? searchPlaces(q) : searchAnywhere(q); } });
      suggest(e.dest, $('[data-sugg="dest"]', cf), { typed: function () { pts.dest = null; }, pick: picked('dest'), left: left, quick: quickTowns, search: searchAnywhere });
      $('[data-locate]', cf).addEventListener('click', function () {
        var btn = this;
        if (!navigator.geolocation) { locErr.textContent = 'Location isn’t available on this device. Please search instead.'; return; }
        btn.classList.add('busy');
        navigator.geolocation.getCurrentPosition(function (pos) {
          var la = Math.round(pos.coords.latitude * 1e5) / 1e5, ln = Math.round(pos.coords.longitude * 1e5) / 1e5;
          reverseGeo(la, ln).then(function (n) {
            btn.classList.remove('busy');
            if (trip() === 'local' && !inBox(la, ln)) { locErr.textContent = 'Car + Driver starts inside the tricity. Please choose a pickup there.'; return; }
            e.from.value = n; picked('from')({ label: e.from.value, lat: la, lng: ln });
          });
        }, function () {
          btn.classList.remove('busy'); locErr.textContent = 'Couldn’t get your location. Please allow location access, or search instead.';
        }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
      });
      root._hourlyPickup = function () { var a = place('from'); if (!a || !inBox(a.lat, a.lng)) { e.from.value = 'Chandigarh'; pts.from = null; } };
      var cabLead = initLead(cf, {
        get: function () { return new Date(e.date.value + 'T' + (e.time.value || '10:00')); },
        set: function (d) { e.date.value = dateStr(d); e.time.value = pad(d.getHours()) + ':' + pad(d.getMinutes()); e.rdate.min = e.date.value; if (e.rdate.value < e.date.value) e.rdate.value = e.date.value; calcCab(); }
      });
      cf.addEventListener('input', calcCab);
      cf.addEventListener('change', calcCab);
      e.date.addEventListener('change', function () { if (e.rdate.value < e.date.value) e.rdate.value = e.date.value; e.rdate.min = e.date.value; calcCab(); });
      calcCab();
      root._calcCab = calcCab;

      var cabMessage = function () {
        var t = trip(), car = find(B.cab, e.car.value);
        var when = new Date(e.date.value + 'T' + (e.time.value || '10:00'));
        var tripName = { oneway: 'One Way', round: 'Round Trip (' + cf._days + ' day' + (cf._days > 1 ? 's' : '') + ')', local: 'Local (' + (e.pkg.value === '4h' ? '4 hrs/40 km' : '8 hrs/80 km') + ')' }[t];
        var dropName = e.dest.value.trim() + (cf._km ? ' (~' + cf._km + ' km)' : ''), a = pts.from && place('from'), b = pts.dest && place('dest');
        var summary = [['Trip', tripName], ['Pickup', e.from.value || 'Chandigarh']];
        if (t !== 'local') summary.push(['Drop', dropName]);
        summary.push(['Date & time', nice(when)]);
        if (t === 'round') summary.push(['Return', e.rdate.value]);
        summary.push(['Car', car.name]);
        var m = [cf._lead === 'now' ? 'Hi BroDrive! I need a cab soon (within ' + LEAD.online + ' hours).' : 'Hi BroDrive! I want to book a cab.', ''].concat(summary.map(function (s) { return s[0] + ': ' + s[1]; }));
        if (a && b && t !== 'local') m.push('Route: https://www.google.com/maps/dir/?api=1&origin=' + a.lat + ',' + a.lng + '&destination=' + b.lat + ',' + b.lng);
        else if (a) m.push('Pickup pin: https://www.google.com/maps/search/?api=1&query=' + a.lat + ',' + a.lng);
        if (e.address.value) m.push('Pickup address: ' + e.address.value);
        if (cf._res && !cf._res.error) m.push('Website estimate: ' + inr(cf._res.total) + ' + toll/parking/GST');
        if (e.name.value) m.push('Name: ' + e.name.value);
        if (e.mobile.value) m.push('Mobile: ' + e.mobile.value);
        return { text: m.join('\n'), summary: summary };
      };
      $$('[data-wa-alt]', cf).forEach(function (b) { b.addEventListener('click', function () { if (cabLead.check()) openWhatsApp(cabMessage().text); }); });

      cf.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var t = trip(), ok = true, out = t !== 'local', go, pf = place('from');
        if (out && e.dest.value.trim() && !(cf._km > 0)) { askKm = true; calcCab(); }
        var noKm = out && !!e.dest.value.trim() && !(cf._km > 0);
        [['date', !e.date.value], ['km', noKm], ['from', !e.from.value.trim()], ['dest', out && !e.dest.value.trim()]].forEach(function (c) {
          var f = e[c[0]].closest('.fld'); f.classList.toggle('invalid', c[1]); if (c[1]) ok = false;
        });
        go = cabLead.check(); if (!go) return;
        if (go === 'later' && API && !checkContact(cf)) ok = false;
        if (!ok) { var bad = $('.fld.invalid input, .fld.invalid select', cf); if (bad) bad.focus(); return; }
        if (cf._res && cf._res.error) return;
        if (!out && pts.from && pf && !inBox(pf.lat, pf.lng)) { locErr.textContent = 'Car + Driver starts inside the tricity. Please choose a pickup there.'; return; }
        var msg = cabMessage();
        submitBooking(cf, {
          service: 'cab', trip: t, pickup: e.from.value, address: e.address.value,
          destination: out ? e.dest.value.trim() : '', km: cf._km,
          pickupGeo: pts.from && pf ? pf.lat + ',' + pf.lng : '', dropGeo: out && pts.dest && place('dest') ? pts.dest.lat + ',' + pts.dest.lng : '',
          date: e.date.value, time: e.time.value || '10:00', rdate: e.rdate.value, pkg: e.pkg.value, carId: e.car.value,
          name: e.name.value, mobile: e.mobile.value, email: e.email.value, website: e.website.value
        }, msg.text, msg.summary, go === 'now');
      });
    }

    /* Self-drive pane */
    var sf = $('[data-pane="self"]', root);
    if (sf) {
      var s = sf.elements;
      var ret = new Date(tomorrow); ret.setDate(ret.getDate() + 1);
      s.start.value = dtStr(tomorrow); s.end.value = dtStr(ret);
      s.start.min = dtStr(soonest);
      var sbox = $('.estimate', sf);
      var calcSelf = function () {
        var car = find(B.self, s.car.value);
        var a = new Date(s.start.value), b = new Date(s.end.value);
        if (isNaN(a) || isNaN(b)) { sf._res = null; return renderEstimate(sbox, null, 'Pick your dates to see the fare.'); }
        sf._res = F.self(car, a, b, { delivery: s.delivery.checked, unlimited: s.unlimited.checked }, B.rules);
        renderEstimate(sbox, sf._res);
      };
      sf.addEventListener('input', calcSelf);
      sf.addEventListener('change', calcSelf);
      s.start.addEventListener('change', function () {
        var a = new Date(s.start.value), b = new Date(s.end.value), v = (sf.querySelector('input[name=dur]:checked') || {}).value;
        if (!isNaN(a) && (v === '12' || v === '24')) s.end.value = dtStr(new Date(a.getTime() + Number(v) * 36e5));
        else if (!isNaN(a) && (isNaN(b) || b <= a)) { var n = new Date(a); n.setDate(n.getDate() + 2); s.end.value = dtStr(n); }
        calcSelf();
      });
      calcSelf();
      root._calcSelf = calcSelf;
      root._setKind = function (kind) {
        sf.setAttribute('data-kind', kind);
        $$('[data-kind-text]', sf).forEach(function (el) { var t = el.getAttribute('data-kind-text').split('|'); el.textContent = kind === 'bike' ? t[1] : t[0]; });
        selfOptions(s.car, kind);
        calcSelf();
      };
      // 12 hrs / 1 day / multi-day chips set the return time; editing the return date updates the chip
      var durVal = function () { return (sf.querySelector('input[name=dur]:checked') || {}).value || '24'; };
      var applyDur = function () {
        var a = new Date(s.start.value), v = durVal(); if (isNaN(a)) return;
        if (v === 'multi') { var b = new Date(s.end.value); if (isNaN(b) || b - a < 48 * 36e5) s.end.value = dtStr(new Date(a.getTime() + 48 * 36e5)); }
        else s.end.value = dtStr(new Date(a.getTime() + Number(v) * 36e5));
        calcSelf();
      };
      var syncDur = function () {
        var h = (new Date(s.end.value) - new Date(s.start.value)) / 36e5, v = h === 12 ? '12' : h === 24 ? '24' : 'multi';
        var r = sf.querySelector('input[name=dur][value="' + v + '"]'); if (r) r.checked = true;
      };
      $$('input[name=dur]', sf).forEach(function (r) { r.addEventListener('change', applyDur); });
      s.end.addEventListener('change', syncDur);
      var selfLead = initLead(sf, {
        get: function () { return new Date(s.start.value); },
        set: function (d) { s.start.value = dtStr(d); s.start.dispatchEvent(new Event('change', { bubbles: true })); }
      });
      suggest(s.address, $('[data-sugg="address"]', sf), { search: searchPlaces, pick: function () { } });

      var selfMessage = function () {
        var car = find(B.self, s.car.value);
        var summary = [['Car', car.name], ['Pickup', nice(new Date(s.start.value))], ['Return', nice(new Date(s.end.value))],
          ['Delivery', s.delivery.checked ? 'Doorstep' : 'Self pickup'], ['Unlimited km', s.unlimited.checked ? 'Yes' : 'No']];
        var m = [sf.getAttribute('data-kind') === 'bike' ? 'Hi BroDrive! I want to rent a BIKE / SCOOTY (self drive) in Chandigarh.' : 'Hi BroDrive! I want to book a SELF-DRIVE car in Chandigarh.', sf._lead === 'now' ? 'I need it soon (within ' + LEAD.online + ' hours).' : '', ''].concat(summary.map(function (x) { return x[0] + ': ' + x[1]; }));
        if (s.address.value) m.push('Address: ' + s.address.value);
        if (sf._res && !sf._res.error) m.push('Website estimate: ' + inr(sf._res.total) + ' + refundable deposit ' + inr(car.dep));
        if (s.name.value) m.push('Name: ' + s.name.value);
        if (s.mobile.value) m.push('Mobile: ' + s.mobile.value);
        return { text: m.join('\n'), summary: summary };
      };
      $$('[data-wa-alt]', sf).forEach(function (b) { b.addEventListener('click', function () { if (selfLead.check()) openWhatsApp(selfMessage().text); }); });

      sf.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (!sf._res || sf._res.error) return;
        var go = selfLead.check(); if (!go) return;
        if (go === 'later' && API && !checkContact(sf)) { var bad = $('.fld.invalid input', sf); if (bad) bad.focus(); return; }
        var msg = selfMessage();
        submitBooking(sf, {
          service: 'self', carId: s.car.value, start: s.start.value, end: s.end.value,
          delivery: s.delivery.checked, unlimited: s.unlimited.checked, address: s.address.value,
          name: s.name.value, mobile: s.mobile.value, email: s.email.value, website: s.website.value
        }, msg.text, msg.summary, go === 'now');
      });
    }

    choose(root.getAttribute('data-opt-default') || 'city', true);
  }
  widgets.forEach(initBooking);

  /* "Get fare" / "Book" buttons on cards pre-fill the first widget */
  $$('[data-pick]').forEach(function (btn) {
    btn.addEventListener('click', function (ev) {
      var w = widgets[0]; if (!w) return;
      ev.preventDefault();
      var parts = btn.getAttribute('data-pick').split(':');
      w._show(parts[0], parts[1]);
      var form = $('[data-pane="' + parts[0] + '"]', w);
      if (!form) return w.scrollIntoView({ behavior: 'smooth' });
      if (form.elements.car) form.elements.car.value = parts[1];
      var dest = btn.getAttribute('data-dest');
      if (dest && form.elements.dest) form.elements.dest.value = dest;
      if (parts[0] === 'cab' && w._calcCab) w._calcCab();
      if (parts[0] === 'self' && w._calcSelf) w._calcSelf();
      w.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  /* ---------- Live fleet & prices from the admin panel ---------- */
  function applyCatalog(c) {
    if (!c || !c.ok || c.empty || !c.cab || !c.self || !c.cab.length || !c.self.length) return;
    var old = {}; B.cab.forEach(function (v) { old[v.id] = v; });
    c.cab.forEach(function (v) { ['cityBase', 'cityKm', 'cityMin'].forEach(function (k) { if (v[k] === undefined && old[v.id]) v[k] = old[v.id][k]; }); });
    var liveBikes = c.self.some(isBike); // older booking backends have no bikes yet: keep the built-in ones
    B.cab = c.cab; B.self = liveBikes ? c.self : c.self.concat(B.self.filter(isBike));
    for (var k in c.rules) B.rules[k] = c.rules[k];
    widgets.forEach(function (w) {
      var cf = $('[data-pane="cab"]', w), sf = $('[data-pane="self"]', w);
      if (cf) cabOptions(cf.elements.car);
      if (sf) selfOptions(sf.elements.car);
      if (w._calcCab) w._calcCab();
      if (w._calcSelf) w._calcSelf();
      if (w._renderRides) w._renderRides();
    });
  }
  if (API) {
    // Prices are built into the page. Ask the booking system for live prices only once someone starts
    // using a booking form (not on every page view), and remember them for 30 minutes.
    var fresh = false;
    try { var cached = JSON.parse(store('bro_catalog') || 'null'); if (cached && Date.now() - cached.t < 18e5) { applyCatalog(cached.c); fresh = true; } } catch (e) { }
    var loadCatalog = function () {
      if (fresh) return; fresh = true;
      fetchT(API + '?action=catalog', {}, 15000).then(function (r) { return r.json(); }).then(function (c) {
        applyCatalog(c); store('bro_catalog', JSON.stringify({ t: Date.now(), c: c }));
      }).catch(function () { fresh = false; /* keep built-in prices */ });
    };
    widgets.forEach(function (w) {
      ['pointerdown', 'focusin', 'keydown'].forEach(function (ev) { w.addEventListener(ev, loadCatalog, { passive: true }); });
    });
  }

  $$('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });

  /* Motion: sections fade in as they scroll into view; the hero map's vehicles stop for reduced-motion users */
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still) {
    $$('.hero-map svg').forEach(function (svg) { if (svg.pauseAnimations) svg.pauseAnimations(); });
  } else if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    $$('main .sec-head, .modes > *, .bento > *, .tiers > *, .ready-grid > *, .statement .container > *, .cars > *, .features > *, .steps > *, .routes > *, .areas > *, .faq details, .app-copy, .phones, .sh-band .container > *').forEach(function (el) {
      if (el.getBoundingClientRect().top < window.innerHeight) return; // already on screen: leave as is
      var sibs = el.parentNode ? Array.prototype.indexOf.call(el.parentNode.children, el) : 0;
      el.style.transitionDelay = Math.min(sibs, 5) * 70 + 'ms';
      el.classList.add('rv');
      io.observe(el);
    });
  }

  /* Header becomes a floating pill after a little scroll (styled for desktop only) */
  var hdrEl = document.querySelector('.site-header');
  if (hdrEl) {
    var onScroll = function () { hdrEl.classList.toggle('float', window.scrollY > 60); };
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  }

  /* "Keep it longer" tile: switch between 1-6 / 7+ / 30+ day prices */
  document.querySelectorAll('.t-long .seg').forEach(function (seg) {
    var tile = seg.closest('.t-long'), price = tile.querySelector('[data-tier-price]'), note = tile.querySelector('[data-tier-note]');
    seg.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      seg.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      price.textContent = b.getAttribute('data-price'); note.textContent = b.getAttribute('data-note');
      price.classList.remove('pop'); void price.offsetWidth; price.classList.add('pop');
    });
  });

  /* Fleet filter chips */
  document.querySelectorAll('.fleet-filter').forEach(function (bar) {
    var grid = bar.nextElementSibling; if (!grid || !grid.classList.contains('fleet')) return;
    bar.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      var f = b.getAttribute('data-f');
      bar.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      Array.prototype.forEach.call(grid.children, function (card) {
        var show = f === 'all' || (f === 'auto' ? card.getAttribute('data-auto') === '1' : card.getAttribute('data-cat') === f);
        card.classList.remove('is-in', 'rv'); card.classList.toggle('is-out', !show);
        if (show) { void card.offsetWidth; card.classList.add('is-in'); }
      });
    });
  });
  /* December notice for self drive (cars & bikes): shown every time the self-drive section opens, until 31 Dec 2026 (IST). */
  function decNotice() {
    var until = Date.parse('2027-01-01T00:00:00+05:30');
    if (!(Date.now() < until) || document.querySelector('.notice-pop')) return;
    var box = document.createElement('div');
    box.className = 'notice-pop';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'np-title');
    box.innerHTML = '<div class="np-card"><button type="button" class="np-x" aria-label="Close">×</button>' +
      '<div class="np-ic" aria-hidden="true">📅</div>' +
      '<h2 id="np-title">Self drive is fully booked for December</h2>' +
      '<p>All our self-drive vehicles are booked for December. New bookings will be confirmed only as per availability.</p>' +
      '<p class="np-sub">You can still send a booking request. We’ll call you if a vehicle is free.</p>' +
      '<button type="button" class="btn btn-primary np-ok">OK, got it</button></div>';
    var last = document.activeElement;
    var close = function () {
      box.classList.remove('show'); document.removeEventListener('keydown', onKey);
      setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 200);
      if (last && last.focus) last.focus();
    };
    var onKey = function (ev) { if (ev.key === 'Escape') close(); };
    box.addEventListener('click', function (ev) { if (ev.target === box || ev.target.closest('.np-x, .np-ok')) close(); });
    document.addEventListener('keydown', onKey);
    setTimeout(function () {
      document.body.appendChild(box);
      requestAnimationFrame(function () { box.classList.add('show'); var ok = box.querySelector('.np-ok'); if (ok) ok.focus(); });
    }, 300);
  }
})();

/* BroDrive test apps: password lock for brodrive.in/ride/.
   GitHub Pages can't check passwords, so the protected files are encrypted (AES-256-GCM) and only
   decrypted in the browser with a key derived from the password (PBKDF2-SHA256). The password is never stored in the site.
   Generated settings are injected by tools/ride_lock.mjs. */
(function () {
  'use strict';
  var CFG = {"salt":"VKiHxdeZ3S9rXsdqFJkXdA==","iter":310000,"check":"7yvbwlF43fcXlo4S3qmzAD9Pdqrz/F23tmmNN7OS/643IKFe"};
  var STORE = 'broRideKey:' + CFG.salt.slice(0, 8);
  var b64 = function (s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  var tob64 = function (u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
  var subtle = window.crypto && window.crypto.subtle;

  function importRaw(raw) { return subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']); }
  function decrypt(key, buf) {
    var u = new Uint8Array(buf);
    return subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12));
  }
  function check(key) { return decrypt(key, b64(CFG.check)).then(function () { return key; }); }
  function derive(pw) {
    return subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits'])
      .then(function (base) { return subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(CFG.salt), iterations: CFG.iter }, base, 256); })
      .then(function (bits) { var raw = new Uint8Array(bits); return importRaw(raw).then(check).then(function (k) { return { key: k, raw: raw }; }); });
  }
  function saved() {
    try { var s = localStorage.getItem(STORE); if (s) return importRaw(b64(s)).then(check); } catch (e) { }
    return Promise.reject(new Error('none'));
  }

  var CSS = '#bro-lock{position:fixed;inset:0;z-index:99999;background:radial-gradient(120% 80% at 80% 0%,#0F4A45,#062A28 60%);display:flex;align-items:center;justify-content:center;padding:16px;font:16px/1.5 Manrope,system-ui,-apple-system,sans-serif;color:#062A28}' +
    '#bro-lock form{background:#fff;border-radius:22px;padding:26px 22px;width:100%;max-width:360px;box-shadow:0 20px 60px rgba(0,0,0,.35)}' +
    '#bro-lock .hd{display:flex;align-items:center;gap:10px;font:800 22px Sora,system-ui,sans-serif;letter-spacing:-.02em}' +
    '#bro-lock .hd i{width:34px;height:34px;border-radius:10px;background:#5EEAD4;display:grid;place-items:center;font-style:normal;font-size:18px}' +
    '#bro-lock p{margin:10px 0 16px;color:#4B625F;font-size:14px}' +
    '#bro-lock input[type=password]{width:100%;box-sizing:border-box;font:600 18px ui-monospace,Menlo,monospace;padding:14px;border:2px solid #D9E4E1;border-radius:14px;outline:none}' +
    '#bro-lock input[type=password]:focus{border-color:#0F766E}' +
    '#bro-lock label{display:flex;gap:8px;align-items:center;margin:12px 0 0;font-size:14px;color:#4B625F}' +
    '#bro-lock button{margin-top:16px;width:100%;padding:14px;border:0;border-radius:14px;background:#0F766E;color:#fff;font:700 16px Manrope,system-ui,sans-serif}' +
    '#bro-lock button:disabled{opacity:.6}' +
    '#bro-lock .err{color:#B4235A;font-size:14px;margin:10px 0 0;min-height:1.5em}';

  function prompt(title) {
    return new Promise(function (resolve) {
      var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      var w = document.createElement('div'); w.id = 'bro-lock';
      w.innerHTML = '<form autocomplete="on"><div class="hd"><i aria-hidden="true">🔒</i><span>' + title + '</span></div>' +
        '<p>This area is private. Enter the BroDrive test password.</p>' +
        '<input type="password" name="password" autocomplete="current-password" placeholder="Password" required autofocus>' +
        '<label><input type="checkbox" checked> Remember on this device</label>' +
        '<div class="err" role="alert"></div><button type="submit">Unlock</button></form>';
      document.body.appendChild(w);
      var f = w.querySelector('form'), inp = f.querySelector('input[type=password]'), rem = f.querySelector('input[type=checkbox]'),
        err = f.querySelector('.err'), btn = f.querySelector('button');
      setTimeout(function () { inp.focus(); }, 50);
      f.addEventListener('submit', function (e) {
        e.preventDefault(); err.textContent = ''; btn.disabled = true; btn.textContent = 'Checking…';
        derive(inp.value.trim()).then(function (r) {
          if (rem.checked) { try { localStorage.setItem(STORE, tob64(r.raw)); } catch (x) { } }
          w.remove(); st.remove(); resolve(r.key);
        }, function () {
          setTimeout(function () { err.textContent = 'Wrong password.'; btn.disabled = false; btn.textContent = 'Unlock'; inp.select(); }, 800);
        });
      });
    });
  }

  window.BroLock = {
    unlock: function (title) {
      if (!subtle) { document.body.innerHTML = '<p style="font:16px system-ui;padding:24px">Please open this page over https in Safari or Chrome.</p>'; return new Promise(function () { }); }
      return saved().catch(function () { return prompt(title || 'BroDrive test apps'); });
    },
    fetch: function (key, url, onProgress) {
      return fetch(url, { cache: 'no-cache' }).then(function (res) {
        if (!res.ok) throw new Error('Download failed (' + res.status + ')');
        var total = Number(res.headers.get('content-length')) || 0;
        if (!onProgress || !res.body || !total) return res.arrayBuffer();
        var rd = res.body.getReader(), parts = [], got = 0;
        return (function pump() {
          return rd.read().then(function (r) {
            if (r.done) { var out = new Uint8Array(got), o = 0; parts.forEach(function (p) { out.set(p, o); o += p.length; }); return out.buffer; }
            parts.push(r.value); got += r.value.length; onProgress(got / total); return pump();
          });
        })();
      }).then(function (buf) { return decrypt(key, buf); });
    },
    forget: function () { try { localStorage.removeItem(STORE); } catch (e) { } location.reload(); }
  };
})();

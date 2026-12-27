// Builds the password-locked brodrive.in/ride/ folder.
// Usage:
//   RIDE_PASSWORD='…' node tools/ride_lock.mjs <rider web build> <captain web build> <rider.apk> <captain.apk>
// The password is only read from the environment. It is never written to the site or the repo.
import { webcrypto as crypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const [riderWeb, captainWeb, riderApk, captainApk] = process.argv.slice(2);
const PW = process.env.RIDE_PASSWORD || '';
if (!riderWeb || !captainWeb || !riderApk || !captainApk) { console.error('Usage: RIDE_PASSWORD=… node tools/ride_lock.mjs <rider web> <captain web> <rider.apk> <captain.apk>'); process.exit(1); }
if (PW.length < 12) { console.error('Set RIDE_PASSWORD (12+ characters).'); process.exit(1); }

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'ride');
const ITER = 310000;
// Reuse the current salt so devices that remembered the password stay unlocked after a rebuild.
let salt = crypto.getRandomValues(new Uint8Array(16));
try {
  const prev = JSON.parse(fs.readFileSync(path.join(OUT, 'lock.js'), 'utf8').match(/var CFG = (\{.*?\});/)[1]);
  if (prev.iter === ITER) salt = new Uint8Array(Buffer.from(prev.salt, 'base64'));
} catch { /* first build */ }
const b64 = (u) => Buffer.from(u).toString('base64');

const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(PW), 'PBKDF2', false, ['deriveBits']);
const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, 256);
const key = await crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt']);
async function enc(data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// Shared lock script with this build's salt and a check value.
const cfg = { salt: b64(salt), iter: ITER, check: b64(await enc(new TextEncoder().encode('brodrive'))) };
fs.writeFileSync(path.join(OUT, 'lock.js'), fs.readFileSync(path.join(ROOT, 'tools/ride_lock.js'), 'utf8').replace('/*CFG*/null/*CFG*/', JSON.stringify(cfg)));

// Flutter web apps: ship main.dart.js encrypted; the page decrypts it and hands the loader a blob URL.
for (const [name, src, title] of [['rider', riderWeb, 'BroDrive rider (test)'], ['captain', captainWeb, 'BroDrive Captain (test)']]) {
  const dst = path.join(OUT, name);
  fs.cpSync(src, dst, { recursive: true });
  for (const f of fs.readdirSync(dst, { recursive: true })) if (/\.(symbols|map)$/.test(f)) fs.rmSync(path.join(dst, f));
  fs.rmSync(path.join(dst, 'flutter_service_worker.js'), { force: true });
  fs.writeFileSync(path.join(dst, 'main.dart.js.enc'), await enc(fs.readFileSync(path.join(dst, 'main.dart.js'))));
  fs.rmSync(path.join(dst, 'main.dart.js'));
  let boot = fs.readFileSync(path.join(dst, 'flutter_bootstrap.js'), 'utf8');
  const i = boot.lastIndexOf('_flutter.loader.load(');
  if (i < 0) throw new Error('flutter_bootstrap.js: loader call not found');
  boot = boot.slice(0, i) + '_flutter.buildConfig.builds.forEach(function (b) { if (b.compileTarget === "dart2js") b.mainJsPath = window.__broMain; });\n_flutter.loader.load({});\n';
  fs.writeFileSync(path.join(dst, 'flutter_bootstrap.js'), boot);
  let html = fs.readFileSync(path.join(dst, 'index.html'), 'utf8');
  const tag = '<script src="flutter_bootstrap.js" async></script>';
  if (!html.includes(tag)) throw new Error(name + '/index.html: bootstrap tag not found');
  html = html.replace('<head>', '<head>\n  <meta name="robots" content="noindex, nofollow">').replace(tag,
    `<script src="../lock.js"></script>
  <script>
    BroLock.unlock(${JSON.stringify(title)}).then(function (key) { return BroLock.fetch(key, 'main.dart.js.enc'); })
      .then(function (js) {
        window.__broMain = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }));
        var s = document.createElement('script'); s.src = 'flutter_bootstrap.js'; s.async = true; document.body.appendChild(s);
      })
      .catch(function (e) { document.body.insertAdjacentHTML('beforeend', '<p style="font:16px system-ui;padding:24px">Could not open the app: ' + String(e && e.message || e).replace(/</g, '&lt;') + '. Check your internet and reload.</p>'); });
  </script>`);
  fs.writeFileSync(path.join(dst, 'index.html'), html);
}

// APKs
fs.writeFileSync(path.join(OUT, 'rider.apk.enc'), await enc(fs.readFileSync(riderApk)));
fs.writeFileSync(path.join(OUT, 'captain.apk.enc'), await enc(fs.readFileSync(captainApk)));

// Landing page: shell is public, the body is encrypted.
const tpl = fs.readFileSync(path.join(ROOT, 'tools/ride_landing.html'), 'utf8');
const bodyStart = tpl.indexOf('<body>') + 6, bodyEnd = tpl.lastIndexOf('</body>');
fs.writeFileSync(path.join(OUT, 'landing.enc'), await enc(new TextEncoder().encode(tpl.slice(bodyStart, bodyEnd))));
fs.writeFileSync(path.join(OUT, 'index.html'), tpl.slice(0, bodyStart) + `
<script src="lock.js"></script>
<script>
(function () {
  var NAMES = { rider: 'BroDrive-rider-1.0.1.apk', captain: 'BroDrive-captain-1.0.1.apk' };
  BroLock.unlock('BroDrive test apps').then(function (key) {
    return BroLock.fetch(key, 'landing.enc').then(function (html) {
      document.body.innerHTML = new TextDecoder().decode(html);
      document.querySelector('[data-forget]').addEventListener('click', BroLock.forget);
      document.querySelectorAll('[data-apk]').forEach(function (b) {
        var label = b.textContent;
        b.addEventListener('click', function () {
          if (b.disabled) return; b.disabled = true;
          BroLock.fetch(key, b.dataset.apk + '.apk.enc', function (p) { b.textContent = 'Downloading… ' + Math.round(p * 100) + '%'; })
            .then(function (apk) {
              var a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([apk], { type: 'application/vnd.android.package-archive' }));
              a.download = NAMES[b.dataset.apk]; document.body.appendChild(a); a.click(); a.remove();
              b.textContent = 'Downloaded. Open it from notifications';
            })
            .catch(function () { b.textContent = 'Download failed. Tap to retry'; })
            .then(function () { b.disabled = false; setTimeout(function () { b.textContent = label; }, 6000); });
        });
      });
    });
  });
})();
</script>
</body>
</html>
`);
console.log('ride/ built and locked.');

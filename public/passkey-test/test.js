// passkey test: can a passkey lock a note, and open it again on another device? no server involved.
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'passkey-test-locked';
  const enc = new TextEncoder();
  const salt = enc.encode('slow garden passkey test v1');
  const say = (line) => { $('log').textContent += line + '\n'; };
  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
  const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const prf = { prf: { eval: { first: salt } } };

  // the secret the passkey gives back for our salt, turned into an encryption key
  async function toKey(secret) {
    const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('note') }, base,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function secretFromPasskey() {
    const got = await navigator.credentials.get({
      publicKey: { challenge: rand(32), userVerification: 'required', extensions: prf },
    });
    const first = got.getClientExtensionResults().prf?.results?.first;
    if (!first) throw new Error('this passkey signed in, but gave no locking secret (no PRF here)');
    const id = b64(got.rawId).slice(0, 6);
    say('passkey used: ' + id);
    return { first, id };
  }

  async function make() {
    const made = await navigator.credentials.create({
      publicKey: {
        rp: { name: 'slow garden passkey test' },
        user: { id: rand(16), name: 'passkey test', displayName: 'passkey test' },
        challenge: rand(32),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        extensions: prf,
      },
    });
    const result = made.getClientExtensionResults().prf;
    say('passkey made');
    say(result?.results?.first || result?.enabled ? 'locking (PRF): supported' : 'locking (PRF): not reported, try "lock it" to be sure');
  }

  async function lock() {
    const text = $('note').value.trim();
    if (!text) return say('write something first');
    const { first, id } = await secretFromPasskey();
    const key = await toKey(first);
    const iv = rand(12);
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
    localStorage.setItem(KEY, b64(iv) + '.' + b64(data) + '.' + id);
    $('note').value = '';
    say('locked. only scrambled text is stored: ' + b64(data).slice(0, 24) + '…');
  }

  async function unlock() {
    const locked = location.hash.slice(1) || localStorage.getItem(KEY);
    if (!locked) return say('nothing locked yet on this device');
    const [iv, data, lockedBy] = locked.split('.');
    const { first, id } = await secretFromPasskey();
    if (lockedBy && lockedBy !== id) return say('different passkey: the note was locked with ' + lockedBy);
    let clear;
    try { clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await toKey(first), unb64(data)); }
    catch { return say(lockedBy ? 'SAME passkey, but a different key on this device' : 'old link: lock the note again and copy a new one'); }
    $('note').value = new TextDecoder().decode(clear);
    say('unlocked ✓' + (location.hash ? ' (from the link)' : ''));
  }

  async function link() {
    const locked = localStorage.getItem(KEY);
    if (!locked) return say('lock something first');
    const url = location.origin + location.pathname + '#' + locked;
    try { await navigator.clipboard.writeText(url); say('link copied'); }
    catch { say('copy this link:\n' + url); }
  }

  async function report() {
    const text = navigator.userAgent + '\n' + $('log').textContent;
    try { await navigator.clipboard.writeText(text); say('report copied'); }
    catch { say(navigator.userAgent); }
  }

  const run = (fn) => () => fn().catch((e) => say('did not work: ' + e.name + ' ' + e.message));
  for (const [id, fn] of Object.entries({ make, lock, unlock, link, report })) $(id).addEventListener('click', run(fn));
  if (!window.PublicKeyCredential) say('this browser has no passkeys (try opening in Safari or Chrome)');
  else say('this browser has passkeys');
  if (location.hash) say('this link carries a locked note. press unlock');
})();

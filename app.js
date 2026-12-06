import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, addDoc, deleteDoc, updateDoc, doc, onSnapshot, query, orderBy } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig, KUALI_URL } from "./firebase-config.js";

const fb = initializeApp(firebaseConfig), auth = getAuth(fb), db = getFirestore(fb);

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const rm = n => 'RM ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sum = a => a.reduce((t, x) => t + (+x.amount || 0), 0);
const MONTHS = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
const CATS = { food: '🍜 Food', groceries: '🛒 Groceries', houseloan: '🏠 House Loan', carloan: '🚗 Car Loan', taska: '🧸 Taska TCH', vanaara: '🚐 Van Aara', vanboys: '🚌 Van Boys', bills: '💡 Bills (TNB, Water, IWK, Maxis)', leisure: '🎬 Leisure', vacation: '✈️ Vacation', akpk: '🏦 AKPK', parents: '🤍 Parents' };
const FREQ = { harian: 1, mingguan: 7, bulanan: 30 };
/* ---------- recurrence helpers ---------- */
const EV_TYPES = { appt: '🩺 Temujanji / Check-up', bill: '💳 Due date bil', bday: '🎂 Hari jadi', anniv: '💍 Anniversary', other: '⭐ Lain-lain' };
const REPEAT = { none: 'Tidak berulang', monthly: 'Setiap bulan', yearly: 'Setiap tahun' };
const addDays = (k, n) => { const d = new Date(k + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
function occursOn(e, k) {
  if (!e.date) return false;
  if (e.date === k) return true;
  if (k < e.date) return false;
  if (e.repeat === 'yearly') return e.date.slice(5) === k.slice(5);
  if (e.repeat === 'monthly') return e.date.slice(8) === k.slice(8);
  return false;
}
function upcoming(from, days) {
  const out = [];
  S.events.forEach(e => { for (let i = 0; i <= days; i++) { const k = addDays(from, i); if (occursOn(e, k)) out.push({ ...e, occ: k }); } });
  return out.sort((a, b) => (a.occ + (a.time || '')).localeCompare(b.occ + (b.time || '')));
}
const when = k => { const n = Math.round((new Date(k + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 864e5); return n === 0 ? 'Hari ni' : n === 1 ? 'Esok' : n > 1 ? `${n} hari lagi` : `${-n} hari lepas`; };
const evRow = e => { const k = e.occ || e.date; return `<div class="row"><div class="grow">${(EV_TYPES[e.type] || '⭐').split(' ')[0]} ${esc(e.title)}<small>${k} ${e.time || ''} · ${when(k)}${e.repeat && e.repeat !== 'none' ? ' · 🔁 ' + REPEAT[e.repeat] : ''}${e.remind >= 0 ? ' · 🔔' : ''}</small>${e.note ? `<small>${esc(e.note)}</small>` : ''}</div>${delBtn('events', e.id)}</div>`; };
const evForm = d => `<form data-form="event"><input name="title" placeholder="Tajuk (cth: Check-up klinik / Bil TNB / Birthday Aara)" required>
  <div class="f2"><select name="type">${opts(EV_TYPES)}</select><select name="repeat">${opts(REPEAT)}</select></div>
  <div class="f2"><input name="date" type="date" value="${d}" required><input name="time" type="time"></div>
  <select name="remind"><option value="-1">Tanpa peringatan</option><option value="0">Pada masa tersebut (9 pagi jika tiada masa)</option><option value="60">1 jam sebelum</option><option value="1440" selected>1 hari sebelum</option><option value="4320">3 hari sebelum</option><option value="10080">1 minggu sebelum</option></select>
  <input name="note" placeholder="Nota (pilihan)"><button class="btn">Simpan</button></form>`;
/* ---------- end helpers ---------- */

const opts = (o, sel) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v}</option>`).join('');
const delBtn = (col, id) => `<button class="x" data-act="del" data-col="${col}" data-id="${id}" title="Padam">✕</button>`;

/* ---------- state ---------- */
const NAMES = ['money', 'events', 'notes', 'chores', 'budgets', 'recipes'];
const S = {}; NAMES.forEach(n => S[n] = []);
let unsubs = [], view = 'home', calMonth = new Date(), selDay = today(), showKuali = false, pending = false;

const add = (n, d) => addDoc(collection(db, n), { ...d, createdAt: Date.now(), by: auth.currentUser.email });
const upd = (n, id, d) => updateDoc(doc(db, n, id), d);
const del = (n, id) => deleteDoc(doc(db, n, id));

/* ---------- theme ---------- */
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  localStorage.theme = t;
  $('#themeBtn').textContent = t === 'dark' ? '☀️' : '🌙';
}
setTheme(localStorage.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

/* ---------- auth ---------- */
onAuthStateChanged(auth, user => {
  unsubs.forEach(u => u()); unsubs = [];
  $('#login').classList.toggle('hidden', !!user);
  $('#app').classList.toggle('hidden', !user);
  if (!user) return;
  NAMES.forEach(n => {
    unsubs.push(onSnapshot(query(collection(db, n), orderBy('createdAt', 'desc')),
      snap => { S[n] = snap.docs.map(d => ({ id: d.id, ...d.data() })); render(); checkReminders(); },
      err => console.error(n, err)));
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
  render();
});

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  $('#loginErr').textContent = '';
  try { await signInWithEmailAndPassword(auth, f.get('email'), f.get('password')); }
  catch { $('#loginErr').textContent = 'Emel atau kata laluan salah 🥺'; }
});

/* ---------- views ---------- */
const byDT = (a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''));
const isDue = c => !c.last || (Date.now() - new Date(c.last).getTime()) / 864e5 >= FREQ[c.freq || 'mingguan'];

function home() {
  const m = today().slice(0, 7), mm = S.money.filter(x => (x.date || '').startsWith(m));
  const sp = sum(mm.filter(x => x.type === 'expense')), sv = sum(mm.filter(x => x.type === 'saving'));
  const up = upcoming(today(), 60).slice(0, 3), wk = upcoming(today(), 7).length, due = S.chores.filter(isDue);
  const h = new Date().getHours(), hi = h < 12 ? 'Selamat pagi' : h < 19 ? 'Selamat petang' : 'Selamat malam';
  return `<div class="card pink"><h2>${hi}! 🌿</h2><small class="muted">${esc(auth.currentUser.email)}</small></div>
  <div class="grid">
    <div class="stat peach"><small>Belanja bulan ni</small><b>${rm(sp)}</b></div>
    <div class="stat mint"><small>Simpanan bulan ni</small><b>${rm(sv)}</b></div>
    <div class="stat lav"><small>Peringatan 7 hari</small><b>${wk}</b></div>
    <div class="stat sky"><small>Chores perlu buat</small><b>${due.length}</b></div>
  </div>
  <div class="card"><h2>⏰ Akan datang</h2>
    ${up.map(evRow).join('') || '<p class="muted">Tiada peringatan lagi ✨</p>'}
  </div>
  ${due.length ? `<div class="card"><h2>🧹 Jom buat</h2>${due.slice(0, 4).map(c => `<div class="row"><div class="grow">${esc(c.name)}<small>${esc(c.who)}</small></div><span class="tag due">due</span></div>`).join('')}</div>` : ''}`;
}

function money() {
  const m = today().slice(0, 7), mm = S.money.filter(x => (x.date || '').startsWith(m));
  const ex = mm.filter(x => x.type === 'expense'), sp = sum(ex), sv = sum(mm.filter(x => x.type === 'saving'));
  const totalSaved = sum(S.money.filter(x => x.type === 'saving'));
  const byCat = {}; ex.forEach(x => byCat[x.cat] = (byCat[x.cat] || 0) + (+x.amount || 0));
  return `<div class="grid">
    <div class="stat peach"><small>Belanja ${MONTHS[new Date().getMonth()]}</small><b>${rm(sp)}</b></div>
    <div class="stat mint"><small>Simpan bulan ni</small><b>${rm(sv)}</b></div>
  </div>
  <div class="card mint"><small>Jumlah simpanan terkumpul 🪙</small><h2>${rm(totalSaved)}</h2></div>
  <details class="add card" open><summary>＋ Rekod baru</summary>
    <form data-form="money">
      <div class="f2"><select name="type"><option value="expense">💸 Belanja</option><option value="saving">🪙 Simpanan</option></select>
      <input name="amount" type="number" step="0.01" min="0" placeholder="Jumlah (RM)" required></div>
      <div class="f2"><select name="cat">${opts(CATS)}</select><input name="date" type="date" value="${today()}" required></div>
      <input name="note" placeholder="Nota (cth: Mydin, minyak)">
      <button class="btn">Simpan</button>
    </form></details>
  <div class="card"><h2>Ikut kategori</h2>
    ${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div>${CATS[k] || k} <b style="float:right">${rm(v)}</b></div><div class="bar"><i style="width:${sp ? v / sp * 100 : 0}%"></i></div>`).join('') || '<p class="muted">Belum ada belanja bulan ni.</p>'}
  </div>
  <div class="card"><h2>Rekod terkini</h2>
    ${S.money.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 30).map(x => `<div class="row"><div class="grow">${CATS[x.cat] || ''} ${esc(x.note)}<small>${x.date} · ${esc((x.by || '').split('@')[0])}</small></div><span class="amt ${x.type === 'saving' ? 'pos' : 'neg'}">${x.type === 'saving' ? '+' : '-'}${rm(x.amount)}</span>${delBtn('money', x.id)}</div>`).join('') || '<p class="muted">Kosong lagi.</p>'}
  </div>`;
}

function cal() {
  const y = calMonth.getFullYear(), mo = calMonth.getMonth();
  const start = (new Date(y, mo, 1).getDay() + 6) % 7, days = new Date(y, mo + 1, 0).getDate();
  let cells = ['Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab', 'Ahd'].map(d => `<div class="dn">${d}</div>`).join('') + '<i></i>'.repeat(start);
  for (let d = 1; d <= days; d++) {
    const k = `${y}-${pad(mo + 1)}-${pad(d)}`, n = S.events.some(e => occursOn(e, k));
    cells += `<button class="day ${k === today() ? 'today' : ''} ${k === selDay ? 'sel' : ''}" data-act="sel" data-d="${k}">${d}${n ? '<b></b>' : ''}</button>`;
  }
  const dayEv = S.events.filter(e => occursOn(e, selDay)).map(e => ({ ...e, occ: selDay })).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const up = upcoming(addDays(selDay, 1), 60).slice(0, 5);
  return `<div class="card"><div class="calhead"><button class="icon" data-act="pm">‹</button><h2>${MONTHS[mo]} ${y}</h2><button class="icon" data-act="nm">›</button></div><div class="cal">${cells}</div></div>
  <div class="card"><h2>${selDay}</h2>${dayEv.map(evRow).join('') || '<p class="muted">Tiada acara hari ni.</p>'}</div>
  <details class="add card"><summary>＋ Acara / peringatan</summary>${evForm(selDay)}</details>
  <div class="card"><h2>Seterusnya</h2>${up.map(evRow).join('') || '<p class="muted">Tiada.</p>'}</div>`;
}

function remind() {
  const t0 = today(), wkEnd = addDays(t0, 7), list = upcoming(t0, 90);
  const sec = (h, a) => a.length ? `<div class="card"><h2>${h}</h2>${a.map(evRow).join('')}</div>` : '';
  return `<details class="add card" open><summary>＋ Peringatan baru</summary>${evForm(t0)}</details>
  ${sec('📌 Hari ni', list.filter(e => e.occ === t0))}${sec('🗓️ 7 hari akan datang', list.filter(e => e.occ > t0 && e.occ <= wkEnd))}${sec('🔭 Seterusnya (90 hari)', list.filter(e => e.occ > wkEnd))}
  ${list.length ? '' : '<div class="card"><p class="muted">Belum ada peringatan. Cuba tambah check-up, due date bil, birthday atau anniversary. 🎂</p></div>'}
  <details class="add card"><summary>＋ Nota baru</summary>
    <form data-form="note"><input name="title" placeholder="Tajuk" required><textarea name="body" rows="4" placeholder="Isi nota…"></textarea><button class="btn">Simpan nota</button></form></details>
  ${S.notes.map(n => `<div class="note"><div style="display:flex;justify-content:space-between"><b>${esc(n.title)}</b>${delBtn('notes', n.id)}</div>${esc(n.body)}</div>`).join('')}`;
}

function chores() {
  return `<details class="add card"><summary>＋ Chore baru</summary>
    <form data-form="chore"><input name="name" placeholder="Cth: Basuh baju" required>
      <div class="f2"><select name="who"><option>Suami</option><option>Isteri</option><option>Berdua</option></select>
      <select name="freq"><option value="harian">Harian</option><option value="mingguan" selected>Mingguan</option><option value="bulanan">Bulanan</option></select></div>
      <button class="btn">Simpan</button></form></details>
  <div class="card"><h2>🧹 Chores</h2>
    ${S.chores.slice().sort((a, b) => isDue(b) - isDue(a)).map(c => `<div class="row"><div class="grow">${esc(c.name)}<small>${esc(c.who)} · ${c.freq} · siap: ${c.last || 'belum'}</small></div>${isDue(c) ? '<span class="tag due">due</span>' : '<span class="tag">✓</span>'}<button class="btn sm" data-act="chore" data-id="${c.id}">Siap</button>${delBtn('chores', c.id)}</div>`).join('') || '<p class="muted">Belum ada chores.</p>'}</div>`;
}

function budget() {
  return `<details class="add card"><summary>＋ Pelan bajet baru</summary>
    <form data-form="budget"><input name="name" placeholder="Cth: Decor ruang tamu / Cuti Langkawi" required>
      <input name="target" type="number" step="0.01" min="0" placeholder="Sasaran bajet (RM)" required><button class="btn">Cipta</button></form></details>
  ${S.budgets.map(b => {
    const items = b.items || [], tot = items.reduce((t, i) => t + i.price * i.qty, 0), over = tot > b.target;
    return `<div class="card"><div style="display:flex;justify-content:space-between"><h2>${esc(b.name)}</h2>${delBtn('budgets', b.id)}</div>
      <div>${rm(tot)} / ${rm(b.target)} <b class="${over ? 'neg' : 'pos'}" style="float:right">${over ? 'Lebih ' + rm(tot - b.target) : 'Baki ' + rm(b.target - tot)}</b></div>
      <div class="bar ${over ? 'over' : ''}"><i style="width:${Math.min(100, b.target ? tot / b.target * 100 : 0)}%"></i></div>
      ${items.map((i, ix) => `<div class="row"><div class="grow">${esc(i.name)}<small>${i.qty} × ${rm(i.price)}</small></div><span class="amt">${rm(i.price * i.qty)}</span><button class="x" data-act="delitem" data-id="${b.id}" data-i="${ix}">✕</button></div>`).join('')}
      <form data-form="bitem" data-id="${b.id}"><div class="f2"><input name="name" placeholder="Barang" required><input name="price" type="number" step="0.01" placeholder="Harga" required></div>
      <div class="f2"><input name="qty" type="number" min="1" value="1"><button class="btn sm" style="margin:4px 0">＋ Tambah</button></div></form></div>`;
  }).join('') || '<div class="card"><p class="muted">Cipta pelan untuk decor, barang dapur, bercuti dan lain-lain.</p></div>'}`;
}

function recipes() {
  const ok = KUALI_URL && !KUALI_URL.includes('GANTI');
  return `<div class="card lav"><h2>🍳 Kuali</h2>
    ${ok ? `<div class="f2"><a class="btn sm" style="text-align:center;text-decoration:none" href="${esc(KUALI_URL)}" target="_blank" rel="noopener">Buka Kuali ↗</a>
    <button class="btn sm ghost" data-act="kuali">${showKuali ? 'Tutup paparan' : 'Papar di sini'}</button></div>` : '<p class="muted">Letak URL Kuali dalam firebase-config.js</p>'}
  </div>
  ${showKuali && ok ? `<iframe src="${esc(KUALI_URL)}" title="Kuali"></iframe><p class="muted">Jika kosong, Kuali menyekat iframe — guna butang "Buka Kuali".</p>` : ''}
  <details class="add card"><summary>＋ Simpan resepi kegemaran</summary>
    <form data-form="recipe"><input name="name" placeholder="Nama resepi" required><input name="url" type="url" placeholder="Pautan resepi (dari Kuali)" required><button class="btn">Simpan</button></form></details>
  <div class="card"><h2>❤️ Resepi kegemaran</h2>
    ${S.recipes.map(r => `<div class="row"><div class="grow"><a href="${esc(r.url)}" target="_blank" rel="noopener" style="color:var(--pink-d)">${esc(r.name)}</a></div>${delBtn('recipes', r.id)}</div>`).join('') || '<p class="muted">Belum ada.</p>'}</div>`;
}

const VIEWS = { home, money, cal, remind, chores, budget, recipes };
function render() {
  const a = document.activeElement;
  if (a && $('#view').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== 'checkbox') { pending = true; return; }
  pending = false;
  $('#view').innerHTML = VIEWS[view]();
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
}
document.addEventListener('focusout', () => { if (pending) setTimeout(render, 150); });

/* ---------- actions ---------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const a = el.dataset.act, d = el.dataset;
  if (a === 'nav') { view = d.v; render(); window.scrollTo(0, 0); }
  else if (a === 'del') { if (confirm('Padam item ini?')) del(d.col, d.id); }
  else if (a === 'sel') { selDay = d.d; render(); }
  else if (a === 'pm') { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); render(); }
  else if (a === 'nm') { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); render(); }
  else if (a === 'chore') upd('chores', d.id, { last: today() });
  else if (a === 'kuali') { showKuali = !showKuali; render(); }
  else if (a === 'delitem') {
    const b = S.budgets.find(x => x.id === d.id); if (!b) return;
    upd('budgets', d.id, { items: b.items.filter((_, i) => i !== +d.i) });
  }
  else if (a === 'theme') setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  else if (a === 'logout') signOut(auth);
  else if (a === 'notif') {
    if (!('Notification' in window)) return alert('Pelayar ini tidak menyokong notifikasi.');
    const p = await Notification.requestPermission();
    if (p === 'granted') notify('Mi Casa 🏡', 'Notifikasi sudah aktif!');
    else alert('Notifikasi tidak dibenarkan. Boleh ubah dalam tetapan pelayar.');
  }
});

document.addEventListener('submit', async e => {
  const f = e.target.dataset.form; if (!f) return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(e.target));
  if (f === 'money') await add('money', { type: v.type, amount: +v.amount, cat: v.cat, date: v.date, note: v.note });
  else if (f === 'event') await add('events', { title: v.title, date: v.date, time: v.time, remind: +v.remind, type: v.type, repeat: v.repeat, note: v.note });
  else if (f === 'note') await add('notes', { title: v.title, body: v.body });
  else if (f === 'chore') await add('chores', { name: v.name, who: v.who, freq: v.freq, last: '' });
  else if (f === 'budget') await add('budgets', { name: v.name, target: +v.target, items: [] });
  else if (f === 'recipe') await add('recipes', { name: v.name, url: v.url });
  else if (f === 'bitem') {
    const b = S.budgets.find(x => x.id === e.target.dataset.id);
    await upd('budgets', b.id, { items: [...(b.items || []), { name: v.name, price: +v.price, qty: +v.qty || 1 }] });
  }
  e.target.reset();
  document.activeElement?.blur?.();
});

/* ---------- reminders ---------- */
function notify(title, body) {
  if (Notification.permission !== 'granted') return;
  const opts = { body, icon: 'icon.svg', badge: 'icon.svg' };
  navigator.serviceWorker?.ready.then(r => r.showNotification(title, opts)).catch(() => new Notification(title, opts));
}
function checkReminders() {
  if (!('Notification' in window) || Notification.permission !== 'granted' || !auth.currentUser) return;
  const sent = JSON.parse(localStorage.sent || '{}'), now = Date.now(), t0 = today();
  S.events.forEach(ev => {
    if (!(ev.remind >= 0)) return;
    for (let i = 0; i <= 8; i++) {
      const k = addDays(t0, i); if (!occursOn(ev, k)) continue;
      const t = new Date(`${k}T${ev.time || '09:00'}`).getTime(), at = t - ev.remind * 60000, end = ev.time ? t + 36e5 : t + 15 * 36e5;
      const id = ev.id + k;
      if (now >= at && now < end && !sent[id]) { notify((EV_TYPES[ev.type] || '⏰').split(' ')[0] + ' ' + ev.title, `${k} ${ev.time || ''} · ${when(k)}`); sent[id] = 1; }
    }
  });
  localStorage.sent = JSON.stringify(sent);
}
setInterval(checkReminders, 30000);

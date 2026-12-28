const API = 'https://dnxuxmpjgoaznfogmquj.supabase.co';
const KEY = 'sb_publishable_oVKWqjERljw7w8fRKoJKmQ_qAf5p2hP'; // clave pública: solo permite llamar funciones que validan la sesión
const TZ = 'America/Santiago';
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clp = n => '$' + Math.round(n).toLocaleString('es-CL', { useGrouping: 'always' });
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v));

let session = load('pd_session');
let products = [], cart = [], method = null, saleId = null, busy = false;
let view = 'vender', query = '', cat = 'Todo';
let period = session?.role === 'worker' ? 'day' : 'week', anchor = null, stats = null, allTop = false, statsReq = 0;

class ApiError extends Error {}
async function rpc(fn, args = {}) {
  let r;
  try {
    r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  } catch { throw new ApiError('Sin conexión. Revisa internet e intenta de nuevo.'); }
  const body = await r.json().catch(() => null);
  if (!r.ok) {
    if (body?.message === 'SESSION') { endSession(); throw new ApiError('Tu sesión terminó. Vuelve a entrar.'); }
    if (body?.message === 'FORBIDDEN') throw new ApiError('Solo un admin puede hacer esto.');
    const e = new ApiError(body?.code === 'P0001' ? body.message : 'No se pudo completar. Intenta de nuevo.');
    e.code = body?.message; throw e;
  }
  return body;
}
const call = (fn, args = {}) => rpc(fn, { p_token: session?.token, ...args });
let tt; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); };

/* ---------- acceso ---------- */
let pin = '', workers = [], who = '';
function endSession() { session = null; save('pd_session', null); cart = []; saveCart(); products = []; stats = null; anchor = null; view = 'vender'; dlg.open && dlg.close(); showLogin(); }
function startSession(s) { session = s; save('pd_session', s); pin = ''; cart = load('pd_cart') || []; view = 'vender'; period = isAdmin() ? 'week' : 'day'; anchor = null; boot(); }

async function showLogin() {
  pin = '';
  app.className = '';
  app.innerHTML = `<div class="login"><div class="login-in"><h1>Petdawg</h1><p>Cargando…</p></div></div>`;
  let o;
  try { o = await rpc('login_options'); } catch (e) {
    $('.login-in').innerHTML = `<h1>Petdawg</h1><p>${esc(e.message)}</p><button class="btn go" data-act="retry">Reintentar</button>`; return;
  }
  workers = o.workers;
  const code = new URLSearchParams(location.hash.slice(1)).get('configurar');
  if (o.needs_setup) return adminForm(code);
  workerLogin();
}
function workerLogin(msg = '') {
  pin = '';
  if (!workers.some(w => w.id === who)) who = workers.length === 1 ? workers[0].id : '';
  $('.login-in').innerHTML = `<h1>Petdawg</h1>
   ${workers.length ? `<label class="field">Nombre<select id="who"><option value="">Elige tu nombre</option>${workers.map(w => `<option value="${w.id}" ${w.id === who ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>
   <div><p style="margin-bottom:10px;font-weight:600">Clave</p><div class="dots" role="img" aria-label="0 caracteres ingresados"></div></div>
   <div class="err" role="alert">${esc(msg)}</div>
   <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '#', 0].map(k => `<button data-key="${k}" ${k === '#' ? 'aria-label="Gato"' : ''}>${k}</button>`).join('')}<button data-key="del" aria-label="Borrar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5h11v14H9l-6-7zM12 9.500l5 5M17 9.500l-5 5"/></svg></button></div>
   <button class="btn go" data-act="enter" disabled>Entrar</button>` : `<p>Aún no hay trabajadores. Entra como admin y agrégalos en Equipo.</p>`}
   <button class="link" data-act="admin">Acceso admin</button>`;
}
function drawPin() {
  const d = $('.dots'); while (d.children.length > pin.length) d.lastChild.remove(); while (d.children.length < pin.length) d.append(document.createElement('i'));
  d.setAttribute('aria-label', `${pin.length} caracteres ingresados`);
  $('[data-act=enter]').disabled = pin.length < 4 || !who;
}
function adminForm(code) {
  const setup = code !== undefined;
  $('.login-in').innerHTML = setup && !code ? `<h1>Petdawg</h1><p>Falta crear el primer admin. Abre el enlace de configuración para hacerlo.</p>` :
   `<h1>${setup ? 'Crea tu admin' : 'Acceso admin'}</h1>
   <form id="${setup ? 'setup' : 'adminlogin'}" class="form" style="margin:0"><label class="field">Nombre<input name="name" required maxlength="40" autocomplete="username"></label>
   <label class="field">Clave<input name="pin" type="password" required maxlength="64" ${setup ? 'minlength="6"' : ''} autocomplete="${setup ? 'new' : 'current'}-password">${setup ? '<small>Mínimo 6 caracteres. Mientras más larga, mejor.</small>' : ''}</label>
   ${setup ? '<label class="field">Repite la clave<input name="pin2" type="password" required maxlength="64" autocomplete="new-password"></label>' : ''}
   <div class="err" role="alert"></div><button class="btn go">${setup ? 'Crear admin' : 'Entrar'}</button></form>
   ${setup ? '' : '<button class="link" data-act="worker">Volver al acceso de trabajador</button>'}`;
  $('.login-in input')?.focus();
}
async function enter() {
  if (busy) return; busy = true;
  $('[data-act=enter]').disabled = true;
  try {
    const r = await rpc('login', { p_pin: pin, p_staff_id: who });
    if (r.error) { workerLogin(r.error); $('.login .err').classList.add('shake'); } else startSession(r);
  } catch (e) { workerLogin(e.message); } finally { busy = false; }
}

/* ---------- marco ---------- */
const isAdmin = () => session?.role === 'admin';
const views = () => isAdmin() ? { vender: 'Vender', productos: 'Productos', equipo: 'Equipo', analitica: 'Analítica' } : { vender: 'Vender', misventas: 'Mis ventas' };
async function boot() {
  frame();
  $('main').innerHTML = '<p class="empty">Cargando productos…</p>';
  try { products = await call('catalog'); cleanCart(); render(); }
  catch (e) { if (session) $('main').innerHTML = `<div class="empty"><p>${esc(e.message)}</p><br><button class="btn" data-act="reload">Reintentar</button></div>`; }
}
function frame() {
  app.className = 'withnav';
  app.innerHTML = `<header class="top"><span class="brand">Petdawg</span>
   <nav class="nav" aria-label="Secciones">${Object.entries(views()).map(([k, v]) => `<button data-view="${k}" ${k === view ? 'aria-current="page"' : ''}>${v}</button>`).join('')}</nav>
   <div class="who"><span>${esc(session.name)}</span><button data-act="logout">Salir</button></div></header><main></main>`;
}
function render() { frame(); ({ vender: posView, productos: productsView, equipo: staffView, analitica: statsView, misventas: mySalesView })[view](); }
const pic = p => `<span class="pic" aria-hidden="true">${p.image_url ? `<img src="${esc(p.image_url)}" alt="" loading="lazy">` : esc((p.name || p.k || '?').trim()[0].toUpperCase())}</span>`;
const priceOf = (p, label) => p.sizes.find(s => s.label === label)?.price ?? p.price;
function priceText(p) {
  const all = p.sizes.length ? p.sizes.map(s => s.price ?? p.price) : [p.price]; const a = Math.min(...all), b = Math.max(...all);
  return a === b ? clp(a) : `Desde ${clp(a)}`;
}
const cats = () => [...new Set(products.map(p => p.category))].sort((a, b) => a.localeCompare(b, 'es'));
const search = q => { const w = norm(q).split(/\s+/).filter(Boolean); return products.filter(p => { const t = norm(p.name + ' ' + p.category); return w.every(x => t.includes(x)); }); };

/* ---------- vender ---------- */
function saveCart() { save('pd_cart', cart.length ? cart : null); saleId = null; }
function cleanCart() {
  const n = cart.length;
  cart = cart.filter(l => { const p = products.find(p => p.id === l.id); return p && (p.sizes.length ? p.sizes.some(s => s.label === l.size) : !l.size); });
  if (cart.length !== n) saveCart();
}
const lineInfo = l => { const p = products.find(p => p.id === l.id); return { p, price: priceOf(p, l.size) }; };
const cartTotal = () => cart.reduce((t, l) => t + lineInfo(l).price * l.qty, 0);
function posView() {
  $('main').innerHTML = `<div class="pos"><section><input class="search" id="q" type="search" placeholder="Buscar producto" aria-label="Buscar producto" value="${esc(query)}" autocomplete="off">
   <div class="chips">${['Todo', ...cats()].map(c => `<button data-cat="${esc(c)}" aria-pressed="${c === cat}">${esc(c)}</button>`).join('')}</div><div class="grid" id="grid"></div></section>
   <aside class="cart" id="cart" aria-label="Carrito"></aside><button class="cartbar" data-act="opencart" hidden></button></div>`;
  drawGrid(); drawCart();
}
function drawGrid() {
  const l = search(query).filter(p => cat === 'Todo' || p.category === cat);
  $('#grid').innerHTML = l.map(p => `<button class="prod" data-add="${p.id}">${pic(p)}<div><b>${esc(p.name)}</b><span class="num">${priceText(p)}</span>${p.sizes.length ? `<small>${p.sizes.length === 1 ? 'Talla ' + esc(p.sizes[0].label) : p.sizes.length + ' opciones'}</small>` : ''}</div></button>`).join('')
   || `<p class="empty" style="grid-column:1/-1">No hay productos con esa búsqueda.${cat !== 'Todo' ? ' Prueba en Todo.' : ''}</p>`;
}
function drawCart() {
  const el = $('#cart'); if (!el) return;
  const n = cart.reduce((a, l) => a + l.qty, 0), top = $('.lines')?.scrollTop || 0;
  el.innerHTML = `<div class="cart-h"><h2>Carrito</h2><button class="btn sec closecart" data-act="closecart">Seguir agregando</button></div>
   <div class="lines">${cart.map((l, i) => { const { p, price } = lineInfo(l); return `<div class="line"><div><b>${esc(p.name)}</b><br><span class="mute">${l.size ? esc(l.size) + ', ' : ''}<span class="num">${clp(price)}</span></span></div>
     <div class="step"><button data-dec="${i}" aria-label="Quitar uno de ${esc(p.name)}">−</button><b class="num">${l.qty}</b><button data-inc="${i}" aria-label="Agregar uno de ${esc(p.name)}">+</button></div></div>`; }).join('') || '<p class="empty">Toca un producto para agregarlo.</p>'}</div>
   <div><p style="font-weight:600;margin-bottom:6px">¿Cómo pagó el cliente?</p><div class="seg"><button data-method="tarjeta" aria-pressed="${method === 'tarjeta'}">Tarjeta</button><button data-method="efectivo" aria-pressed="${method === 'efectivo'}">Efectivo</button></div></div>
   <div class="total"><span>Total</span><strong class="num">${clp(cartTotal())}</strong></div>
   <button class="btn go" data-act="sell" ${!cart.length || !method || busy ? 'disabled' : ''}>${busy ? 'Registrando…' : cart.length && !method ? 'Elige cómo pagó' : 'Registrar venta'}</button>`;
  $('.lines').scrollTop = top;
  const bar = $('.cartbar'); bar.hidden = !n; bar.innerHTML = `<span>Ver carrito (${n})</span><span class="num">${clp(cartTotal())}</span>`;
  $('.pos').classList.toggle('hascart', n > 0);
}
function add(id, size) {
  const l = cart.find(l => l.id === id && l.size === size);
  if (l) l.qty = Math.min(99, l.qty + 1); else cart.push({ id, size, qty: 1 });
  saveCart(); drawCart(); toast(`${products.find(p => p.id === id).name}${size ? ' ' + size : ''} agregado`);
}
function pickSize(p) {
  dlg.innerHTML = `<h2 id="dlg-title">${esc(p.name)}</h2><p class="mute">Elige talla o modelo</p><div class="sizes">${p.sizes.map((s, i) => `<button data-size="${i}">${esc(s.label)}<small class="num">${clp(s.price ?? p.price)}</small></button>`).join('')}</div><button class="btn sec" data-act="close" style="width:100%">Cancelar</button>`;
  dlg.dataset.pid = p.id; dlg.showModal();
}
async function sell() {
  if (busy || !cart.length || !method) return;
  busy = true; saleId ||= crypto.randomUUID(); drawCart();
  try {
    const r = await call('create_sale', { p_client_id: saleId, p_method: method, p_items: cart.map(l => ({ product_id: l.id, size: l.size || null, qty: l.qty })), p_expected: cartTotal() });
    const m = method; busy = false; cart = []; method = null; saveCart(); stats = null; $('#cart')?.classList.remove('open'); drawCart();
    dlg.innerHTML = `<div class="done"><svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="40" fill="#DDF247"/><path d="M23 41l12 12 23-25" fill="none" stroke="#141A33" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg><h2 id="dlg-title">Venta registrada</h2><strong class="num">${clp(r.total)}</strong><p class="mute">Venta ${r.id}, pagada con ${m}</p><button class="btn go" data-act="close" autofocus>Nueva venta</button></div>`;
    dlg.showModal();
  } catch (e) {
    busy = false; if (!session) return toast(e.message);
    if (e.code === 'CATALOG') { try { products = await call('catalog'); } catch {} cleanCart(); saleId = null; posView(); toast('Cambió un producto o precio. Revisa el carrito y registra de nuevo.'); }
    else { drawCart(); toast(e.message); }
  }
}

/* ---------- productos ---------- */
let pq = '', draft = null;
function productsView() {
  $('main').innerHTML = `<div class="head"><h1>Productos</h1><button class="btn" data-act="newprod">Agregar producto</button></div><input class="search tools" id="pq" type="search" placeholder="Buscar producto" aria-label="Buscar producto" value="${esc(pq)}"><div class="list" id="plist"></div>`;
  drawProducts();
}
function drawProducts() {
  $('#plist').innerHTML = search(pq).map(p => `<button class="item" data-edit="${p.id}">${pic(p)}<span><b>${esc(p.name)}</b><small>${esc(p.category)}${p.sizes.length ? ': ' + esc(p.sizes.map(s => s.label).join(', ')) : ''}</small></span><b class="num">${priceText(p)}</b><span class="mute hide">Editar</span></button>`).join('') || '<p class="empty">No hay productos con esa búsqueda.</p>';
}
function editProduct(p) {
  draft = p ? { ...p, sizes: p.sizes.map(s => ({ ...s })) } : { id: null, name: '', category: '', price: '', sizes: [], image_url: null };
  draft.file = null;
  dlg.innerHTML = `<h2 id="dlg-title">${p ? 'Editar producto' : 'Agregar producto'}</h2><form id="prodform" class="form">
   <div class="upl"><span id="prev">${pic({ name: draft.name || '?', image_url: draft.image_url })}</span><div><label class="field">Imagen<input type="file" id="file" accept="image/*" style="padding:0;border:0;min-height:0"></label><button type="button" class="mute" data-act="noimg" style="min-height:40px;text-decoration:underline" ${draft.image_url ? '' : 'hidden'}>Quitar imagen</button></div></div>
   <label class="field">Nombre<input name="name" required maxlength="80" value="${esc(draft.name)}"></label>
   <div class="row"><label class="field">Precio<input name="price" required inputmode="numeric" pattern="[0-9.$ ]+" value="${draft.price}"></label><label class="field">Categoría<input name="category" list="cats" maxlength="40" value="${esc(draft.category)}"><datalist id="cats">${cats().map(c => `<option value="${esc(c)}">`).join('')}</datalist></label></div>
   <div class="field"><span>Tallas o modelos</span><small>Opcional. Deja el precio vacío para usar el precio general.</small><div id="szs"></div><button type="button" class="btn sec" data-act="addsize">Agregar talla</button></div>
   <div class="err" role="alert"></div><div class="row"><button type="button" class="btn sec" data-act="close">Cancelar</button><button class="btn">Guardar</button></div>
   ${p ? '<button type="button" class="btn bad" data-act="delprod">Eliminar producto</button>' : ''}</form>`;
  drawSizes(); dlg.showModal();
}
function drawSizes() { $('#szs').innerHTML = draft.sizes.map((s, i) => `<div class="szrow"><input data-sl="${i}" aria-label="Talla" placeholder="Talla" maxlength="30" value="${esc(s.label)}"><input data-sp="${i}" aria-label="Precio de la talla" placeholder="Precio" inputmode="numeric" value="${s.price ?? ''}"><button type="button" data-sdel="${i}" aria-label="Quitar talla">×</button></div>`).join(''); }
const int = s => { const d = String(s).replace(/\D/g, ''); return d ? +d : null; };
async function shrink(file) {
  let bmp; try { bmp = await createImageBitmap(file); } catch { throw new ApiError('No se pudo leer esa imagen. Prueba con JPG o PNG.'); }
  const k = Math.min(1, 640 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  const get = t => new Promise(r => c.toBlob(r, t, .82));
  const b = await get('image/webp'); return b?.type === 'image/webp' ? b : get('image/jpeg');
}
async function upload(blob) {
  let r; try { r = await fetch(`${API}/functions/v1/subir-imagen`, { method: 'POST', headers: { apikey: KEY, 'x-session': session.token, 'Content-Type': blob.type }, body: blob }); } catch { throw new ApiError('Sin conexión. Revisa internet e intenta de nuevo.'); }
  const b = await r.json().catch(() => ({}));
  if (!r.ok) { if (b.message === 'SESSION') { endSession(); throw new ApiError('Tu sesión terminó. Vuelve a entrar.'); } throw new ApiError(b.message || 'No se pudo subir la imagen.'); }
  return b.url;
}
async function submitForm(f, fn) {
  const b = $('button:not([type=button])', f), er = $('.err', f); b.disabled = true; er.textContent = '';
  try { await fn(new FormData(f)); } catch (e) { if (!(e instanceof ApiError)) console.error(e); er.isConnected ? er.textContent = e instanceof ApiError ? e.message : 'No se pudo completar. Intenta de nuevo.' : toast(e.message); } finally { b.disabled = false; }
}

/* ---------- equipo ---------- */
let staff = [], person = null;
async function staffView() {
  $('main').innerHTML = `<div class="head"><h1>Equipo</h1><button class="btn" data-act="newstaff">Agregar persona</button></div><div class="list" id="slist"><p class="empty">Cargando…</p></div>`;
  try { staff = await call('admin_staff'); } catch (e) { if ($('#slist')) $('#slist').innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  if ($('#slist')) $('#slist').innerHTML = staff.map(s => `<button class="item p2" data-staff="${s.id}"><span><b>${esc(s.name)}${s.me ? ' (tú)' : ''}</b><small>${s.role === 'admin' ? 'Admin' : 'Trabajador'}${s.active ? '' : ', sin acceso'}${s.locked ? ', bloqueado por intentos fallidos' : ''}</small></span><span class="mute">Editar</span></button>`).join('');
}
function editStaff(s) {
  person = s || { id: null, name: '', role: 'worker', active: true };
  dlg.innerHTML = `<h2 id="dlg-title">${s ? 'Editar persona' : 'Agregar persona'}</h2><form id="staffform" class="form"><label class="field">Nombre<input name="name" required maxlength="40" value="${esc(person.name)}"></label>
   <label class="field">Acceso<select name="role" ${person.me ? 'disabled' : ''}><option value="worker">Trabajador: solo registra ventas</option><option value="admin" ${person.role === 'admin' ? 'selected' : ''}>Admin: acceso completo</option></select></label>
   <label class="field">${s ? 'Clave nueva' : 'Clave'}<input name="pin" maxlength="64" autocomplete="off" ${s ? '' : 'required'}><small id="pinhelp"></small></label>
   ${s && !person.me ? `<label class="check"><input type="checkbox" name="active" ${person.active ? 'checked' : ''}>Puede entrar</label>` : ''}
   <div class="err" role="alert"></div><div class="row"><button type="button" class="btn sec" data-act="close">Cancelar</button><button class="btn">Guardar</button></div>${s && !person.me ? '<button type="button" class="btn bad" data-act="delstaff">Eliminar persona</button>' : ''}</form>`;
  pinHelp(); dlg.showModal();
}
function pinHelp() { const w = $('[name=role]', dlg).value === 'worker'; $('#pinhelp').textContent = (w ? 'De 4 a 8 caracteres: números y #.' : 'Mínimo 6 caracteres, con letras, números o símbolos.') + (person.id ? ' Déjala vacía para no cambiarla.' : ''); }
function confirmBox(title, text, label, fn) {
  dlg.open && dlg.close();
  dlg.innerHTML = `<h2 id="dlg-title">${esc(title)}</h2><p class="mute">${esc(text)}</p><form id="confirm" class="form"><div class="err" role="alert"></div><div class="row"><button type="button" class="btn sec" data-act="close">Cancelar</button><button class="btn bad">${esc(label)}</button></div></form>`;
  dlg._fn = fn; dlg.showModal();
}

/* ---------- analítica ---------- */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const D = s => new Date(s + 'T12:00:00Z'), iso = d => d.toISOString().slice(0, 10);
const plus = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const fmt = (s, o) => new Intl.DateTimeFormat('es-CL', { timeZone: 'UTC', ...o }).format(D(s));
function range() {
  anchor ||= today();
  if (period === 'day') return { a: anchor, b: plus(anchor, 1), p: plus(anchor, -1), label: anchor === today() ? 'Hoy' : fmt(anchor, { weekday: 'long', day: 'numeric', month: 'long' }), prev: 'Día anterior' };
  if (period === 'week') { const a = plus(anchor, -((D(anchor).getUTCDay() + 6) % 7)); return { a, b: plus(a, 7), p: plus(a, -7), label: `${fmt(a, { day: 'numeric', month: 'short' })} al ${fmt(plus(a, 6), { day: 'numeric', month: 'short' })}`, prev: 'Semana anterior' }; }
  const a = anchor.slice(0, 8) + '01', b = plus(a, 32).slice(0, 8) + '01';
  return { a, b, p: plus(a, -1).slice(0, 8) + '01', label: fmt(a, { month: 'long', year: 'numeric' }), prev: 'Mes anterior' };
}
const filters = (r, prev, next) => `<div class="filters"><div class="seg">${[['day', 'Día'], ['week', 'Semana'], ['month', 'Mes']].map(([k, v]) => `<button data-period="${k}" aria-pressed="${k === period}">${v}</button>`).join('')}</div>
   <div class="pager"><button data-move="-1" aria-label="Período anterior" ${prev ? '' : 'disabled'}>‹</button><b>${esc(r.label)}</b><button data-move="1" aria-label="Período siguiente" ${next ? '' : 'disabled'}>›</button></div><button class="btn sec cal-btn" data-act="calendar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>Calendario</button></div>`;
const refresh = () => view === 'misventas' ? mySalesView() : statsView();
// En Día se elige un día; en Semana o Mes se elige una semana completa (lunes a domingo).
let calMonth = '';
const monday = s => plus(s, -((D(s).getUTCDay() + 6) % 7));
function openCalendar() { calMonth = range().a.slice(0, 8) + '01'; if (period === 'week') calMonth = anchor.slice(0, 8) + '01'; dlg.innerHTML = ''; drawCalendar(); dlg.showModal(); }
function drawCalendar() {
  const byDay = period === 'day', t = today(), next = plus(calMonth, 32).slice(0, 8) + '01', sel = byDay ? anchor : period === 'week' ? monday(anchor) : '';
  const off = (a, n) => a > t || (view === 'misventas' && !myDays.some(d => d >= a && d < plus(a, n)));
  let rows = '';
  for (let w = monday(calMonth); w < next; w = plus(w, 7)) {
    const days = Array.from({ length: 7 }, (_, i) => plus(w, i)), cls = d => `${d.slice(0, 7) !== calMonth.slice(0, 7) ? 'out ' : ''}${d === t ? 'now' : ''}`;
    rows += byDay ? `<div class="wk">${days.map(d => `<button data-pick="${d}" class="${cls(d)}" ${off(d, 1) ? 'disabled' : ''} aria-pressed="${d === sel}" aria-label="${fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}">${+d.slice(8)}</button>`).join('')}</div>`
     : `<button class="wk" data-pick="${w}" ${off(w, 7) ? 'disabled' : ''} aria-pressed="${w === sel}" aria-label="Semana del ${fmt(w, { day: 'numeric', month: 'long' })} al ${fmt(days[6], { day: 'numeric', month: 'long' })}">${days.map(d => `<span class="${cls(d)}">${+d.slice(8)}</span>`).join('')}</button>`;
  }
  dlg.innerHTML = `<h2 id="dlg-title">${byDay ? 'Elige un día' : 'Elige una semana'}</h2><div class="pager cal-h"><button data-cal="-1" aria-label="Mes anterior">‹</button><b aria-live="polite">${esc(fmt(calMonth, { month: 'long', year: 'numeric' }))}</b><button data-cal="1" aria-label="Mes siguiente" ${next > t ? 'disabled' : ''}>›</button></div>
   <div class="cal"><div class="wk names" aria-hidden="true">${['lu', 'ma', 'mi', 'ju', 'vi', 'sá', 'do'].map(d => `<span>${d}</span>`).join('')}</div>${rows}</div><button class="btn sec" data-act="close" style="width:100%">Cancelar</button>`;
}
async function statsView() {
  const r = range(), id = ++statsReq;
  $('main').innerHTML = `<div class="head"><h1>Analítica</h1>${filters(r, true, r.b <= today())}</div><div id="dash"><p class="empty">Cargando ventas…</p></div>`;
  let s; try { s = await call('admin_stats', { p_from: r.a, p_to: r.b, p_prev: r.p }); } catch (e) { if (id === statsReq && $('#dash')) $('#dash').innerHTML = `<div class="empty"><p>${esc(e.message)}</p><br><button class="btn" data-act="restats">Reintentar</button></div>`; return; }
  if (id !== statsReq || !$('#dash')) return;
  stats = s; drawStats(r);
}
function drawStats(r) {
  const s = stats, plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const kpis = `<div class="kpis num"><div><small>Total vendido</small><strong>${clp(s.total)}</strong><small>${r.prev}: ${clp(s.prev_total)}</small></div><div><small>Ventas</small><strong>${s.count}</strong></div><div><small>Productos</small><strong>${s.units}</strong></div><div><small>Promedio</small><strong>${clp(s.count ? s.total / s.count : 0)}</strong></div></div>`;
  if (!s.sales.length) { $('#dash').innerHTML = kpis + '<div class="panel empty">No hay ventas en este período.</div>'; return; }
  let pts;
  if (period === 'day') {
    const m = new Map(s.series.map(x => [+x.k, x])), h = [...m.keys()], a = Math.min(9, ...h), b = Math.max(21, ...h);
    pts = Array.from({ length: b - a + 1 }, (_, i) => ({ l: `${a + i}h`, full: `${a + i}:00 a ${a + i}:59`, ...(m.get(a + i) || { total: 0, n: 0 }) }));
  } else {
    const m = new Map(s.series.map(x => [x.k, x])); pts = [];
    for (let d = r.a; d < r.b; d = plus(d, 1)) pts.push({ l: period === 'week' ? fmt(d, { weekday: 'short', day: 'numeric' }) : String(+d.slice(8)), full: fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }), ...(m.get(d) || { total: 0, n: 0 }) });
  }
  const top = s.products.slice(0, allTop ? 30 : 10), mx = Math.max(1, ...s.products.map(p => p.units)), sx = Math.max(1, ...s.staff.map(p => p.total));
  const meth = [['tarjeta', 'Tarjeta', 'var(--blue)'], ['efectivo', 'Efectivo', 'var(--orange)']].map(([k, n, c]) => ({ n, c, ...(s.methods.find(x => x.k === k) || { total: 0, n: 0 }), n2: n }));
  const cnt = k => s.methods.find(x => x.k === k)?.n || 0;
  $('#dash').innerHTML = kpis + `<div class="dash"><section class="panel wide"><h2>Ventas por ${period === 'day' ? 'hora' : 'día'}</h2><div class="chart" id="chart"></div></section>
   <section class="panel"><h2>Productos más vendidos</h2>${top.length ? `<ol class="bars">${top.map(p => `<li><p><span>${esc(p.k)}</span><b class="num">${p.units} <span class="mute" style="font-weight:500">(${clp(p.total)})</span></b></p><i style="width:${p.units / mx * 100}%"></i></li>`).join('')}</ol>${s.products.length > 10 ? `<button class="btn sec" data-act="alltop" style="margin-top:14px;width:100%">${allTop ? 'Ver solo 10' : `Ver los ${s.products.length}`}</button>` : ''}` : '<p class="mute">Sin ventas vigentes.</p>'}</section>
   <div style="display:grid;gap:18px;align-content:start"><section class="panel"><h2>Forma de pago</h2>${s.total ? `<div class="split">${meth.filter(m => m.total).map(m => `<i style="width:${m.total / s.total * 100}%;background:${m.c}"></i>`).join('')}</div>` : ''}${meth.map((m, i) => `<div class="key"><i style="background:${m.c}"></i>${m.n2} <span class="mute">${plural(cnt(i ? 'efectivo' : 'tarjeta'), 'venta', 'ventas')}</span><b class="num">${clp(m.total)}</b></div>`).join('')}</section>
   <section class="panel"><h2>Ventas por persona</h2><ol class="bars">${s.staff.map(p => `<li><p><span>${esc(p.k)} <span class="mute">${plural(p.n, 'venta', 'ventas')}</span></span><b class="num">${clp(p.total)}</b></p><i style="width:${p.total / sx * 100}%"></i></li>`).join('')}</ol></section></div>
   <section class="panel wide"><h2>Detalle de ventas</h2>${s.sales.map(v => saleRow(v)).join('')}</section></div>`;
  drawChart(pts);
}
function saleRow(v, own) {
  const t = new Date(v.created_at), h = new Intl.DateTimeFormat('es-CL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(t), d = new Intl.DateTimeFormat('es-CL', { timeZone: TZ, day: 'numeric', month: 'short' }).format(t);
  const u = v.items.reduce((a, i) => a + i.qty, 0);
  return `<details class="sale ${v.voided_at ? 'void' : ''}"><summary><b class="num">${period === 'day' ? h : `${d}, ${h}`}</b><span>${own ? '' : esc(v.staff_name) + ' '}<span class="mute">${u} ${u === 1 ? 'producto' : 'productos'}${v.voided_at ? ', anulada' : ''}${v.edited_at ? ', editada' : ''}</span></span><span>${v.method === 'tarjeta' ? 'Tarjeta' : 'Efectivo'}</span><b class="num">${clp(v.total)}</b></summary>
   <ul>${v.items.map(i => `<li><span>${i.qty} × ${esc(i.name)}${i.size ? ' ' + esc(i.size) : ''}</span><span class="num">${clp(i.qty * i.unit_price)}</span></li>`).join('')}<li><span class="mute">Venta ${v.id}${v.voided_at ? `, anulada por ${esc(v.voided_by)}` : ''}${v.edited_at && !own ? `, total antes de editar: ${clp(v.original_total)}` : ''}</span></li><li>${own ? (dayOf(v) === today() ? `<div class="row"><button class="btn sec" data-esale="${v.id}">Editar</button><button class="btn bad" data-dsale="${v.id}">Borrar</button></div>` : '<span class="mute">Solo se puede cambiar el mismo día.</span>') : `<button class="btn ${v.voided_at ? 'sec' : 'bad'}" data-void="${v.id}" data-on="${v.voided_at ? '' : 1}">${v.voided_at ? 'Restaurar venta' : 'Anular venta'}</button>`}</li></ul></details>`;
}

/* ---------- mis ventas (trabajador) ---------- */
let myDays = [], mine = [], edit = null;
const dayOf = v => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(v.created_at));
async function mySalesView() {
  const r = range(), id = ++statsReq;
  $('main').innerHTML = `<div class="head"><h1>Mis ventas</h1>${filters(r, false, false)}</div><div id="mine"><p class="empty">Cargando ventas…</p></div>`;
  let days, list;
  try { [days, list] = await Promise.all([call('my_sale_days'), call('my_sales', { p_from: r.a, p_to: r.b })]); }
  catch (e) { if (id === statsReq && $('#mine')) $('#mine').innerHTML = `<div class="empty"><p>${esc(e.message)}</p><br><button class="btn" data-act="restats">Reintentar</button></div>`; return; }
  if (id !== statsReq || !$('#mine')) return;
  myDays = days; mine = list;
  $('.filters').outerHTML = filters(r, days.some(d => d < r.a), r.b <= today());
  const units = list.reduce((a, v) => a + v.items.reduce((b, i) => b + i.qty, 0), 0);
  $('#mine').innerHTML = `<div class="kpis k3 num"><div><small>Total vendido</small><strong>${clp(list.reduce((a, v) => a + v.total, 0))}</strong></div><div><small>Ventas</small><strong>${list.length}</strong></div><div><small>Productos</small><strong>${units}</strong></div></div>
   <section class="panel">${list.map(v => saleRow(v, true)).join('') || '<p class="empty">No tienes ventas en este período.</p>'}</section>`;
}
const editTotal = () => edit.items.reduce((t, l) => t + l.price * l.qty, 0);
function editSale(v) {
  edit = { id: v.id, method: v.method, items: v.items.map(i => ({ id: i.product_id, size: i.size, qty: i.qty, price: i.unit_price, name: i.name })), old: v.items };
  dlg.innerHTML = `<h2 id="dlg-title">Editar venta ${v.id}</h2><form id="saleform" class="form"><div id="elines"></div>
   <label class="field">Agregar producto<input id="eq" type="search" placeholder="Buscar por nombre o talla" autocomplete="off"></label><div id="eres" class="eres"></div>
   <div><p style="font-weight:600;margin-bottom:6px">¿Cómo pagó el cliente?</p><div class="seg">${['tarjeta', 'efectivo'].map(m => `<button type="button" data-emethod="${m}" aria-pressed="${m === edit.method}">${m === 'tarjeta' ? 'Tarjeta' : 'Efectivo'}</button>`).join('')}</div></div>
   <div class="total"><span>Total</span><strong class="num" id="etotal"></strong></div><div class="err" role="alert"></div>
   <div class="row"><button type="button" class="btn sec" data-act="close">Cancelar</button><button class="btn">Guardar</button></div></form>`;
  drawEdit(); dlg.showModal();
}
function drawEdit() {
  $('#elines').innerHTML = edit.items.map((l, i) => `<div class="line" style="margin-bottom:10px"><div><b>${esc(l.name)}</b><br><span class="mute">${l.size ? esc(l.size) + ', ' : ''}${clp(l.price)}</span></div><div class="step"><button type="button" data-edec="${i}" aria-label="Quitar uno de ${esc(l.name)}">−</button><b class="num">${l.qty}</b><button type="button" data-einc="${i}" aria-label="Agregar uno de ${esc(l.name)}">+</button></div></div>`).join('') || '<p class="mute">Agrega al menos un producto, o cancela y borra la venta.</p>';
  $('#etotal').textContent = clp(editTotal()); $('#saleform .btn:not([type=button])').disabled = !edit.items.length;
}
function drawEditSearch(q) {
  const w = norm(q).split(/\s+/).filter(Boolean), out = [];
  if (w.length) for (const p of products) for (const s of p.sizes.length ? p.sizes : [null]) { const t = norm(p.name + ' ' + (s?.label || '')); if (w.every(x => t.includes(x))) out.push([p, s]); }
  $('#eres').innerHTML = out.slice(0, 8).map(([p, s]) => `<button type="button" data-eadd="${p.id}" data-label="${esc(s?.label ?? '')}"><span>${esc(p.name)}${s ? ' ' + esc(s.label) : ''}</span><b class="num">${clp(s?.price ?? p.price)}</b></button>`).join('') || (w.length ? '<p class="mute">No hay productos con esa búsqueda.</p>' : '');
}
function editAdd(id, size) {
  const l = edit.items.find(l => l.id === id && (l.size || null) === size);
  if (l) l.qty = Math.min(99, l.qty + 1);
  else { const p = products.find(p => p.id === id), o = edit.old.find(i => i.product_id === id && (i.size || null) === size); edit.items.push({ id, size, qty: 1, name: p.name, price: o ? o.unit_price : priceOf(p, size) }); }
  $('#eq').value = ''; drawEditSearch(''); drawEdit();
}
let lastPts;
function drawChart(pts) {
  lastPts = pts; const el = $('#chart'); if (!el) return;
  const W = el.clientWidth, H = 240, L = 48, B = 24, T = 22, max = Math.max(1, ...pts.map(p => p.total));
  const raw = max / 4, e = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 2.5, 5, 10].map(m => m * e).find(m => m >= raw)), n = Math.ceil(max / step), ymax = n * step;
  const y = v => T + (H - T - B) * (1 - v / ymax), bw = (W - L) / pts.length, w = Math.min(24, bw - 2), every = Math.ceil((period === 'week' ? 40 : 28) / bw);
  const ax = v => v >= 1e6 ? '$' + (v / 1e6).toLocaleString('es-CL') + ' M' : v >= 1e3 ? '$' + (v / 1e3).toLocaleString('es-CL') + ' mil' : '$' + v;
  const best = pts.findIndex(p => p.total === max);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Gráfico de ventas">${Array.from({ length: n + 1 }, (_, i) => `<line x1="${L}" x2="${W}" y1="${y(i * step)}" y2="${y(i * step)}" stroke="#E6E9F3"/><text x="0" y="${y(i * step) + 4}">${ax(i * step)}</text>`).join('')}
   ${pts.map((p, i) => { const x = L + bw * i + (bw - w) / 2, t = y(p.total), h = y(0) - t, r = Math.min(4, h, w / 2); return `<g tabindex="0" data-pt="${i}" role="img" aria-label="${esc(p.full)}: ${clp(p.total)}, ${p.n} ventas">${p.total ? `<path class="bar" fill="#2443D8" d="M${x},${y(0)}V${t + r}q0,${-r} ${r},${-r}H${x + w - r}q${r},0 ${r},${r}V${y(0)}z"/>` : ''}<rect class="hit" x="${L + bw * i}" y="0" width="${bw}" height="${H}"/>${i % every === 0 ? `<text x="${L + bw * (i + .5)}" y="${H - 5}" text-anchor="middle">${esc(p.l)}</text>` : ''}${i === best && p.total ? `<text class="cap" x="${Math.min(W - 32, L + bw * (i + .5))}" y="${t - 7}" text-anchor="middle">${clp(p.total)}</text>` : ''}</g>`; }).join('')}</svg><div class="tip" hidden></div>`;
  const tip = $('.tip', el);
  const show = ev => { const g = ev.target.closest('[data-pt]'); if (!g) return; const i = +g.dataset.pt, p = pts[i]; tip.textContent = `${p.full}: ${clp(p.total)} en ${p.n} ${p.n === 1 ? 'venta' : 'ventas'}`; tip.hidden = false; const half = tip.offsetWidth / 2; tip.style.left = Math.max(half, Math.min(W - half, L + bw * (i + .5))) + 'px'; };
  el.onpointerover = show; el.onfocusin = show; el.onpointerleave = el.onfocusout = () => { tip.hidden = true; };
}
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => $('#chart') && lastPts && drawChart(lastPts), 120); });

/* ---------- eventos ---------- */
const ACT = {
  retry: showLogin, reload: () => boot(), enter, admin: () => adminForm(), worker: () => workerLogin(), sell,
  logout: () => { if (cart.length && !confirm('Hay productos en el carrito. ¿Salir y vaciarlo?')) return; const t = session.token; endSession(); rpc('logout', { p_token: t }).catch(() => {}); },
  close: () => dlg.close(), opencart: () => $('#cart').classList.add('open'), closecart: () => $('#cart').classList.remove('open'),
  newprod: () => editProduct(), addsize: () => { draft.sizes.push({ label: '', price: null }); drawSizes(); $('#szs .szrow:last-child input').focus(); },
  noimg: b => { draft.image_url = null; draft.file = null; $('#file').value = ''; b.hidden = true; $('#prev').innerHTML = pic({ name: draft.name || '?' }); },
  delprod: () => { const p = draft; confirmBox(`Eliminar ${p.name}`, 'Dejará de aparecer para vender. Las ventas ya registradas se conservan.', 'Eliminar producto', async () => { await call('admin_delete_product', { p_id: p.id }); products = products.filter(x => x.id !== p.id); cleanCart(); dlg.close(); drawProducts(); toast('Producto eliminado'); }); },
  newstaff: () => editStaff(), delstaff: () => { const p = person; confirmBox(`Eliminar a ${p.name}`, 'Perderá el acceso de inmediato. Sus ventas se conservan.', 'Eliminar persona', async () => { await call('admin_delete_staff', { p_id: p.id }); dlg.close(); staffView(); toast('Persona eliminada'); }); },
  alltop: () => { allTop = !allTop; drawStats(range()); }, restats: refresh, calendar: openCalendar,
};
document.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.key !== undefined) { if (busy) return; pin = d.key === 'del' ? pin.slice(0, -1) : (pin + d.key).slice(0, 8); $('.login .err').textContent = ''; drawPin(); }
  else if (d.act) ACT[d.act](b);
  else if (d.view) { view = d.view; render(); scrollTo(0, 0); }
  else if (d.cat) { cat = d.cat; document.querySelectorAll('[data-cat]').forEach(x => x.setAttribute('aria-pressed', x === b)); drawGrid(); }
  else if (d.add) { if (busy) return; const p = products.find(p => p.id === d.add); p.sizes.length ? pickSize(p) : add(p.id, null); }
  else if (d.size) { const p = products.find(p => p.id === dlg.dataset.pid); dlg.close(); add(p.id, p.sizes[d.size].label); }
  else if (d.inc || d.dec) { if (busy) return; const i = +(d.inc ?? d.dec), l = cart[i]; l.qty = Math.min(99, l.qty + (d.inc ? 1 : -1)); if (l.qty < 1) cart.splice(i, 1); saveCart(); drawCart(); }
  else if (d.method) { if (busy) return; method = d.method; saleId = null; drawCart(); }
  else if (d.edit) editProduct(products.find(p => p.id === d.edit));
  else if (d.sdel) { draft.sizes.splice(+d.sdel, 1); drawSizes(); }
  else if (d.staff) editStaff(staff.find(s => s.id === d.staff));
  else if (d.period) { period = d.period; refresh(); }
  else if (d.move) { const r = range(); if (view === 'misventas') anchor = d.move === '1' ? myDays.find(x => x >= r.b) || today() : myDays.findLast(x => x < r.a); else anchor = d.move === '1' ? r.b : plus(r.a, -1); refresh(); }
  else if (d.esale) editSale(mine.find(v => v.id === +d.esale));
  else if (d.dsale) { const v = mine.find(v => v.id === +d.dsale); confirmBox(`Borrar venta ${v.id}`, `Se descontarán ${clp(v.total)} de tus ventas. No podrás recuperarla.`, 'Borrar venta', async () => { await call('my_delete_sale', { p_id: v.id }); dlg.close(); mySalesView(); toast('Venta borrada'); }); }
  else if (d.einc || d.edec) { const i = +(d.einc ?? d.edec), l = edit.items[i]; l.qty = Math.min(99, l.qty + (d.einc ? 1 : -1)); if (l.qty < 1) edit.items.splice(i, 1); drawEdit(); }
  else if (d.eadd) editAdd(d.eadd, d.label || null);
  else if (d.emethod) { edit.method = d.emethod; dlg.querySelectorAll('[data-emethod]').forEach(x => x.setAttribute('aria-pressed', x === b)); }
  else if (d.cal) { calMonth = (d.cal === '1' ? plus(calMonth, 32) : plus(calMonth, -1)).slice(0, 8) + '01'; drawCalendar(); $(`[data-cal="${d.cal}"]`, dlg).focus(); }
  else if (d.pick) { anchor = d.pick; if (period === 'month') period = 'week'; dlg.close(); refresh(); }
  else if (d.void) { const on = !!d.on, id = +d.void; confirmBox(on ? `Anular venta ${id}` : `Restaurar venta ${id}`, on ? 'Se descontará de los totales. Puedes restaurarla después.' : 'Volverá a sumarse a los totales.', on ? 'Anular venta' : 'Restaurar venta', async () => { await call('admin_void_sale', { p_id: id, p_void: on }); dlg.close(); statsView(); toast(on ? 'Venta anulada' : 'Venta restaurada'); }); }
});
document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'q') { query = t.value; if (query && cat !== 'Todo') { cat = 'Todo'; document.querySelectorAll('[data-cat]').forEach(x => x.setAttribute('aria-pressed', x.dataset.cat === 'Todo')); } drawGrid(); }
  else if (t.id === 'eq') drawEditSearch(t.value);
  else if (t.id === 'pq') { pq = t.value; drawProducts(); }
  else if (t.dataset.sl) draft.sizes[t.dataset.sl].label = t.value;
  else if (t.dataset.sp) draft.sizes[t.dataset.sp].price = int(t.value);
});
document.addEventListener('change', async ev => {
  const t = ev.target;
  if (t.id === 'who') { who = t.value; drawPin(); }
  else if (t.name === 'role') pinHelp();
  else if (t.id === 'file' && t.files[0]) {
    try { draft.file = await shrink(t.files[0]); $('#prev').innerHTML = pic({ name: '?', image_url: URL.createObjectURL(draft.file) }); $('[data-act=noimg]').hidden = false; }
    catch (e) { t.value = ''; $('.err', dlg).textContent = e.message; }
  }
});
document.addEventListener('submit', ev => {
  ev.preventDefault(); const f = ev.target;
  submitForm(f, async fd => {
    if (f.id === 'adminlogin') { const r = await rpc('login', { p_pin: fd.get('pin'), p_admin_name: fd.get('name') }); if (r.error) throw new ApiError(r.error); startSession(r); }
    else if (f.id === 'setup') {
      if (fd.get('pin') !== fd.get('pin2')) throw new ApiError('Las claves no coinciden.');
      const r = await rpc('setup_admin', { p_code: new URLSearchParams(location.hash.slice(1)).get('configurar'), p_name: fd.get('name'), p_pin: fd.get('pin') });
      history.replaceState(null, '', location.pathname); startSession(r);
    } else if (f.id === 'prodform') {
      if (draft.file) { draft.image_url = await upload(draft.file); draft.file = null; }
      await call('admin_save_product', { p_id: draft.id, p_name: fd.get('name'), p_category: fd.get('category'), p_price: int(fd.get('price')), p_sizes: draft.sizes, p_image_url: draft.image_url });
      products = await call('catalog'); cleanCart(); dlg.close(); drawProducts(); toast('Producto guardado');
    } else if (f.id === 'staffform') {
      await call('admin_save_staff', { p_id: person.id, p_name: fd.get('name'), p_role: person.me ? 'admin' : fd.get('role'), p_pin: fd.get('pin') || null, p_active: person.id && !person.me ? fd.has('active') : true });
      dlg.close(); staffView(); toast('Persona guardada');
    } else if (f.id === 'saleform') {
      try { await call('my_update_sale', { p_id: edit.id, p_method: edit.method, p_items: edit.items.map(l => ({ product_id: l.id, size: l.size, qty: l.qty })), p_expected: editTotal() }); }
      catch (e) { if (e.code !== 'CATALOG') throw e; products = await call('catalog'); cleanCart(); throw new ApiError('Cambió un producto o precio. Cancela y vuelve a editar la venta.'); }
      dlg.close(); mySalesView(); toast('Venta actualizada');
    } else if (f.id === 'confirm') await dlg._fn();
  });
});

if (session) { cart = load('pd_cart') || []; boot(); } else showLogin();
document.addEventListener('keydown', ev => { if (ev.target.id === 'eq' && ev.key === 'Enter') ev.preventDefault(); });

/* Surprize – data layer.
   All data comes from the backend API (MySQL). Only the surprise being planned
   (the "draft") is kept in the browser, per user.
   Calls are synchronous so existing pages keep working; failed write calls throw an Error. */
const S = (() => {
  const FLOW = ['Pending', 'Packaging', 'Dispatched', 'Delivered'];

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => 'Nu. ' + Math.round(Number(n) || 0).toLocaleString('en-US');
  const qs = k => new URLSearchParams(location.search).get(k);
  const fdate = d => d ? new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';

  /* ---- HTTP ---- */
  function http(method, url, body) {
    try {
      const x = new XMLHttpRequest();
      x.open(method, url, false);
      if (body !== undefined) x.setRequestHeader('Content-Type', 'application/json');
      x.send(body !== undefined ? JSON.stringify(body) : null);
      let data = {};
      try { data = JSON.parse(x.responseText); } catch (e) {}
      return { ok: x.status >= 200 && x.status < 300, status: x.status, data };
    } catch (e) {
      return { ok: false, status: 0, data: { message: 'Cannot reach the server.' } };
    }
  }
  const fail = r => { throw new Error(r.data.message || 'Request failed.'); };

  /* ---- caches (loaded on first use) ---- */
  let serverUser = null, cfgCache = null, giftCache = null, typeCache = null;
  let favCache = null, noteCache = null, orderCache = null;
  const resetUserCaches = () => { favCache = noteCache = orderCache = null; };

  // Older versions stored users and plain-text passwords in the browser. Remove them.
  try { localStorage.removeItem('surprize_frontend_v1'); } catch (e) {}

  (function loadSession() {
    const r = http('GET', '/api/auth/me');
    serverUser = r.ok ? r.data.user : null;
  })();

  /* ---- site settings (from /api/config) ---- */
  const DEFAULT_CFG = {
    whatsapp: '', contactEmail: '', contactPhone: '', address: 'Bhutan', deliveryCharge: 0,
    occasions: ['Birthday', 'Anniversary', 'Graduation', 'Proposal', 'Other Event'],
    social: {}
  };
  function config() {
    if (!cfgCache) {
      const r = http('GET', '/api/config');
      cfgCache = { ...DEFAULT_CFG, ...(r.ok ? r.data : {}) };
    }
    return cfgCache;
  }

  /* ---- gifts ---- */
  const normGift = g => ({
    id: Number(g.id),
    name: g.name,
    type: g.type,
    desc: g.desc ?? g.desc_text ?? g.description ?? '',
    price: Number(g.price),
    emoji: g.emoji || '🎁',
    image_url: g.image_url || null,
    image: g.image_url || null,          // admin.html reads this name
    active: g.active === undefined ? true : !!g.active
  });
  function products() {
    if (!giftCache) {
      const r = http('GET', '/api/gifts');
      if (!r.ok) return [];
      giftCache = r.data.gifts.map(normGift);
    }
    return giftCache;
  }
  function types() {
    if (!typeCache) {
      const r = http('GET', '/api/gifts/types');
      if (!r.ok) return [];
      typeCache = r.data.types;
    }
    return typeCache;
  }
  const gift = id => products().find(g => g.id === Number(id));
  const lines = items => items.map(i => ({ ...gift(i.id), qty: i.qty })).filter(l => l.name);
  const subtotal = items => lines(items).reduce((t, l) => t + l.price * l.qty, 0);

  /* ---- auth ---- */
  const user = () => serverUser;

  function register(f) {
    if (!f.name.trim()) return 'Please enter your name.';
    if (!/^\S+@\S+\.\S+$/.test(f.email)) return 'Please enter a valid email address.';
    if (!/^[+0-9 ()-]{7,20}$/.test(f.phone)) return 'Please enter a valid phone number.';
    if (f.password.length < 6) return 'Password must be at least 6 characters.';
    if (f.password !== f.password2) return 'Passwords do not match.';
    const r = http('POST', '/api/auth/register', {
      name: f.name.trim(), email: f.email.trim(), phone: f.phone, password: f.password, password2: f.password2
    });
    if (!r.ok) return r.data.message || 'Could not create your account.';
    serverUser = r.data.user;
    resetUserCaches();
    return null;
  }
  function login(email, password) {
    const r = http('POST', '/api/auth/login', { email, password });
    if (!r.ok) return false;
    serverUser = r.data.user;
    resetUserCaches();
    return true;
  }
  function logout() {
    http('POST', '/api/auth/logout');
    serverUser = null;
    resetUserCaches();
  }
  function requireLogin() {
    if (!user()) {
      sessionStorage.setItem('after_login', location.pathname.split('/').pop() + location.search);
      location.replace('login.html');
      return false;
    }
    return true;
  }
  function updateUser(patch) {
    const u = { ...serverUser, ...patch };
    const r = http('PUT', '/api/auth/profile', { name: u.name, phone: u.phone, address: u.address, bio: u.bio });
    if (!r.ok) fail(r);
    serverUser = r.data.user;
  }

  /* ---- draft (surprise being planned) – browser only, one per user ---- */
  const draftKey = () => (user() ? 'surprize_draft_' + user().id : null);
  function draft() {
    const k = draftKey();
    if (!k) return null;
    try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; }
  }
  const writeDraft = d => { try { localStorage.setItem(draftKey(), JSON.stringify(d)); } catch (e) {} };
  const saveDraft = d => writeDraft({ items: [], ...(draft() || {}), ...d });
  const clearDraft = () => { const k = draftKey(); if (k) localStorage.removeItem(k); };
  function addItem(id, qty) {
    const d = draft(); if (!d) return false;
    const it = d.items.find(i => i.id === id);
    it ? (it.qty = qty) : d.items.push({ id, qty });
    writeDraft(d); return true;
  }
  function removeItem(id) {
    const d = draft(); if (!d) return;
    d.items = d.items.filter(i => i.id !== id);
    writeDraft(d);
  }

  /* ---- favourites ---- */
  function favs() {
    if (!user()) return [];
    if (!favCache) {
      const r = http('GET', '/api/gifts/favorites');
      favCache = r.ok ? r.data.gifts.map(g => Number(g.id)) : [];
    }
    return favCache;
  }
  function toggleFav(id) {
    const on = !favs().includes(id);
    const r = http(on ? 'POST' : 'DELETE', '/api/gifts/favorites/' + id);
    if (!r.ok) fail(r);
    favCache = on ? [...favCache, id] : favCache.filter(x => x !== id);
    return on;
  }

  /* ---- notifications (created by the server) ---- */
  function notes() {
    if (!user()) return [];
    if (!noteCache) {
      const r = http('GET', '/api/notifications');
      noteCache = r.ok ? (r.data.notifications || []).map(n => ({
        ...n,
        msg: n.message ?? n.msg ?? '',
        at: n.created_at ?? n.at,
        read: !!(n.is_read ?? n.read)
      })) : [];
    }
    return noteCache;
  }
  const unread = () => notes().filter(n => !n.read).length;
  function readAll() {
    http('PATCH', '/api/notifications/read-all');
    noteCache = notes().map(n => ({ ...n, read: true }));
  }

  /* ---- orders ---- */
  const normOrder = o => ({
    id: o.id,
    email: o.email,
    title: o.title,
    type: o.occasion,
    occasion: o.occasion,
    forWho: o.for_who || '',
    budget: o.budget == null ? null : Number(o.budget),
    message: o.card_message || '',
    date: String(o.event_date || '').slice(0, 10),
    time: String(o.event_time || '').slice(0, 5),
    rname: o.recipient_name,
    rphone: o.recipient_phone,
    raddress: o.recipient_address,
    instructions: o.instructions || '',
    method: o.delivery_method,
    items: (o.items || []).map(i => ({ id: i.gift_id, name: i.gift_name, price: Number(i.unit_price), emoji: i.emoji, qty: i.quantity })),

    subtotal: Number(o.subtotal),
    charge: Number(o.delivery_charge),
    discount: 0,
    total: Number(o.total),
    status: o.status,
    payment: o.payment
      ? { method: o.payment.method, ref: o.payment.reference, status: o.payment.status }
      : (o.payment_status ? { method: o.payment_method, ref: null, status: o.payment_status } : null),
    created: o.created_at
  });
  function orders() {
    if (!user()) return [];
    if (!orderCache) {
      const r = http('GET', '/api/orders/mine');
      orderCache = r.ok ? r.data.orders.map(normOrder) : [];
    }
    return orderCache;
  }
  const order = id => orders().find(o => o.id === Number(id));

  function placeOrder(r) {
    const d = draft();
    if (!d || !d.items.length) throw new Error('Add at least one item to your surprise first.');
      const res = http('POST', '/api/orders', {
      ...r,
      title: d.title, occasion: d.type, date: d.date, time: d.time || null,
      forWho: d.forWho, budget: d.budget, message: d.message,
      instructions: r.instructions || d.instructions || null,
      items: d.items.map(i => ({ giftId: i.id, quantity: i.qty }))
    });
    if (!res.ok) fail(res);
    clearDraft();
    resetUserCaches();
    return order(res.data.orderId);
  }
  function pay(id, method, ref) {
    const r = http('POST', `/api/orders/${id}/payment`, { method, reference: ref });
    if (!r.ok) fail(r);
    resetUserCaches();
  }
  function cancel(id) {
    const r = http('PATCH', `/api/orders/${id}/cancel`);
    if (!r.ok) fail(r);
    resetUserCaches();
  }
  /* Link that opens WhatsApp with a ready-made payment message for an order */
  function whatsappLink(o) {
    const items = o.items.map(i => `- ${i.name} x ${i.qty} (${money(i.price * i.qty)})`).join('\n');
    const msg = `Hello Surprize, I would like to pay for my booking.\n\nBooking #${o.id}: ${o.title}\nDate: ${fdate(o.date)}\n${items}\nTotal: ${money(o.total)}\n\nPlease send me the payment details.`;
    return 'https://wa.me/' + config().whatsapp + '?text=' + encodeURIComponent(msg);
  }

  /* ---- AI gift suggestions (server: AI when configured, catalogue matching otherwise) ---- */
  function suggest(type, budget, extra = {}) {
    const empty = { bundle: [], spent: 0, ideas: [], messages: [], explanation: '', source: 'none' };
    if (!(Number(budget) > 0)) return empty;
    const r = http('POST', '/api/gifts/ai-suggestions', { occasion: type, budget: Number(budget), ...extra });
    if (!r.ok) return empty;
    const d = r.data;
    return {
      source: d.source,
      explanation: d.explanation,
      bundle: d.bundle.map(normGift),
      spent: Number(d.spent),
      ideas: d.ideas.map(normGift),
      messages: d.messages
    };
  }

  /* ---- admin (the server checks the admin role on every call) ---- */
  function adminLogin(email, password) {
    const r = http('POST', '/api/auth/login', { email, password });
    if (!r.ok) return false;
    if (r.data.user.role !== 'admin') { http('POST', '/api/auth/logout'); return false; }
    serverUser = r.data.user;
    resetUserCaches();
    return true;
  }
  const adminLogout = logout;
  const adminActive = () => !!serverUser && serverUser.role === 'admin';
  const adminUsers = () => { const r = http('GET', '/api/admin/users'); return r.ok ? r.data.users : []; };
  const adminOrders = () => { const r = http('GET', '/api/admin/orders'); return r.ok ? r.data.orders.map(normOrder) : []; };
  const adminProducts = () => { const r = http('GET', '/api/admin/gifts'); return r.ok ? r.data.gifts.map(normGift).filter(g => g.active) : []; };
  const adminStats = () => {
    const r = http('GET', '/api/admin/stats');
    return r.ok ? r.data : { users: 0, products: 0, orders: 0, revenue: 0, pending: 0 };
  };
  function saveProduct(p) {
    const name = String(p.name || '').trim(), type = String(p.type || '').trim(), price = Number(p.price);
    if (!name || !type || !Number.isFinite(price) || price < 0) return 'Enter a product name, category and valid price.';
    const body = { name, type, description: String(p.desc || ''), price, emoji: String(p.emoji || '🎁'), image_url: p.image || '' };
    const r = p.id ? http('PUT', '/api/admin/gifts/' + p.id, body) : http('POST', '/api/admin/gifts', body);
    if (!r.ok) return r.data.message || 'Could not save the product.';
    giftCache = typeCache = null;
    return null;
  }
  function deleteProduct(id) {
    http('DELETE', '/api/admin/gifts/' + id);
    giftCache = typeCache = null;
  }
  const updateOrderStatus = (id, status) => http('PATCH', `/api/admin/orders/${id}/status`, { status }).ok;
  const updatePaymentStatus = (id, status) => http('PATCH', `/api/admin/orders/${id}/payment`, { status }).ok;

  const exported = {
    FLOW, esc, money, qs, fdate, config, types,
    user, register, login, logout, requireLogin, updateUser,
    draft, saveDraft, clearDraft, addItem, removeItem, gift, lines, subtotal, favs, toggleFav,
    notes, unread, readAll, orders, order, placeOrder, whatsappLink, pay, cancel, suggest,
    adminLogin, adminLogout, adminActive, adminUsers, adminOrders, adminProducts, saveProduct,
    deleteProduct, updateOrderStatus, updatePaymentStatus, adminStats
  };
  Object.defineProperty(exported, 'GIFTS', { enumerable: true, get: products });
  Object.defineProperty(exported, 'OCCASIONS', { enumerable: true, get: () => config().occasions });
  Object.defineProperty(exported, 'CHARGE', { enumerable: true, get: () => config().deliveryCharge });
  return exported;
})();
// Puente para correr el panel fuera de claude.ai. Dentro de claude.ai el panel
// usa las capacidades del artifact (db, sample, assets, downloads). En Vercel
// este archivo ofrece las mismas cuatro, apoyadas en las funciones de /api.
(function () {
  if (window.claude && window.claude.use) return;
  var COLS = ['lotes', 'cartas', 'ofertas', 'eventos', 'config'];
  var state = null, subs = [], queue = [], flushing = false, timer = null, loadedAt = 0, info = {};

  /* ---- sesión ---- */
  var loginP = null;
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    for (var k in attrs || {}) { if (k === 'text') n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }
  function login() {
    if (loginP) return loginP;
    loginP = new Promise(function (resolve) {
      var input = el('input', { type: 'password', id: 'ca-pass', autocomplete: 'current-password', required: '' });
      var msg = el('p', { class: 'sm', role: 'alert', style: 'color:var(--err);min-height:20px' });
      var btn = el('button', { class: 'btn btn-p', type: 'submit', text: 'Entrar' });
      var form = el('form', { class: 'card', style: 'width:min(400px,100%)' }, [
        el('div', { class: 'col' }, [el('h1', { text: 'Cartas · Arbitraje' }), el('p', { class: 'sm mut', text: 'Escribe la contraseña del panel para ver los lotes y las aprobaciones.' })]),
        el('label', { for: 'ca-pass', text: 'Contraseña' }, [input]),
        msg, btn,
      ]);
      var wrap = el('div', { style: 'position:fixed;inset:0;z-index:50;background:var(--s0);display:flex;align-items:center;justify-content:center;padding:16px' }, [form]);
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        btn.disabled = true; msg.textContent = '';
        fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: input.value }) })
          .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
          .then(function (r) {
            btn.disabled = false;
            if (!r.ok) { msg.textContent = r.j.error || 'No se pudo iniciar sesión.'; input.select(); return; }
            wrap.remove(); loginP = null; resolve();
          })
          .catch(function () { btn.disabled = false; msg.textContent = 'Sin conexión. Intenta de nuevo.'; });
      });
      var show = function () { document.body.appendChild(wrap); input.focus(); };
      if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
    });
    return loginP;
  }
  function api(path, opt) {
    return fetch(path, opt).then(function (r) {
      if (r.status === 401) return login().then(function () { return api(path, opt); });
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.error || 'Error ' + r.status); });
      return r;
    });
  }

  /* ---- base de datos ---- */
  function snapDoc(col, id) { var d = state[col][id]; return { id: id, exists: d !== undefined, data: function () { return d === undefined ? undefined : JSON.parse(JSON.stringify(d)); } }; }
  function snapCol(col) { return { docs: Object.keys(state[col]).sort().map(function (id) { return snapDoc(col, id); }) }; }
  function notify(col, id) {
    subs.forEach(function (s) {
      if (s.col !== col && col !== '*') return;
      if (s.id && id && s.id !== id) return;
      try { s.cb(s.id ? snapDoc(s.col, s.id) : snapCol(s.col)); } catch (e) { console.error(e); }
    });
  }
  function load() {
    return api('/api/data').then(function (r) { return r.json(); }).then(function (j) {
      state = {}; COLS.forEach(function (c) { state[c] = (j.state && j.state[c]) || {}; });
      loadedAt = Date.now(); notify('*');
    });
  }
  function banner(text) {
    if (typeof window.toast === 'function') window.toast(text); else console.error(text);
  }
  function flush() {
    if (flushing || !queue.length) return;
    flushing = true;
    var batch = queue; queue = [];
    api('/api/data', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ops: batch }) })
      .catch(function (e) {
        banner('No se guardó el último cambio: ' + e.message + ' Se recargaron los datos guardados.');
        return load().catch(function () {});
      })
      .then(function () { flushing = false; if (queue.length) flush(); });
  }
  // Cada cambio se aplica al instante en pantalla y se envía en lote unos milisegundos después,
  // así una valuación de 40 cartas es una sola escritura. Si el envío falla, se avisa y se recarga.
  function write(op) {
    var p = op.path.split('/'), col = p[0], id = p[1];
    if (COLS.indexOf(col) < 0 || !id) return Promise.reject(new Error('Ruta no válida: ' + op.path));
    if (op.data) op.data = JSON.parse(JSON.stringify(op.data));
    if (op.op === 'set') state[col][id] = op.data;
    else if (op.op === 'update') state[col][id] = Object.assign({}, state[col][id] || {}, op.data);
    else delete state[col][id];
    notify(col, id);
    queue.push(op);
    clearTimeout(timer); timer = setTimeout(flush, 250);
    return Promise.resolve();
  }
  function listen(col, id, cb, onErr) {
    var s = { col: col, id: id, cb: cb }; subs.push(s);
    if (state) cb(id ? snapDoc(col, id) : snapCol(col));
    return function () { subs = subs.filter(function (x) { return x !== s; }); };
  }
  var db = {
    doc: function (path) {
      var p = path.split('/');
      return {
        id: p[1],
        set: function (d) { return write({ op: 'set', path: path, data: d }); },
        update: function (d) { return write({ op: 'update', path: path, data: d }); },
        delete: function () { return write({ op: 'delete', path: path }); },
        get: function () { return Promise.resolve(snapDoc(p[0], p[1])); },
        onSnapshot: function (cb, onErr) { return listen(p[0], p[1], cb, onErr); },
      };
    },
    collection: function (col) {
      return {
        add: function (d) {
          var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
          return write({ op: 'set', path: col + '/' + id, data: d }).then(function () { return { id: id }; });
        },
        get: function () { return Promise.resolve(snapCol(col)); },
        onSnapshot: function (cb, onErr) { return listen(col, null, cb, onErr); },
      };
    },
  };
  // Al cerrar la pestaña, manda lo que falte. Al volver a ella, trae los datos frescos.
  window.addEventListener('pagehide', function () {
    if (!queue.length) return;
    var body = JSON.stringify({ ops: queue }); queue = [];
    try { fetch('/api/data', { method: 'POST', headers: { 'content-type': 'application/json' }, body: body, keepalive: true }); } catch (e) {}
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && state && !queue.length && !flushing && Date.now() - loadedAt > 30000) load().catch(function () {});
  });

  /* ---- archivos ---- */
  // Los archivos de texto grandes se guardan comprimidos; aquí se descomprimen al leerlos.
  var realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var p = realFetch(input, init);
    if (typeof input !== 'string' || !/^\/_blob\/[a-f0-9]+\.gz$/.test(input)) return p;
    return p.then(function (r) {
      if (!r.ok || !r.body) return r;
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip')), { status: 200, headers: { 'content-type': 'text/csv; charset=utf-8' } });
    });
  };
  function gzip(blob) { return new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob(); }
  var assets = {
    upload: function (blob) {
      var type = (blob.type || 'application/octet-stream').split(';')[0];
      var big = type.indexOf('text/') === 0 && blob.size > 512 * 1024 && window.CompressionStream;
      return (big ? gzip(blob) : Promise.resolve(blob)).then(function (body) {
        if (body.size > 4.2 * 1024 * 1024) throw new Error('El archivo pesa demasiado para subirlo (máximo 4 MB).');
        var h = { 'content-type': type }; if (big) h['x-gzip'] = '1';
        return api('/api/blob', { method: 'POST', headers: h, body: body });
      }).then(function (r) { return r.json(); });
    },
  };

  /* ---- valuador ---- */
  function b64(blob) {
    return new Promise(function (ok, no) {
      var fr = new FileReader();
      fr.onload = function () { ok(String(fr.result).split(',')[1]); };
      fr.onerror = function () { no(new Error('No se pudo leer una foto.')); };
      fr.readAsDataURL(blob);
    });
  }
  var sample = {
    // 3 fotos por petición: caben en el límite de 4.5 MB de una función de Vercel.
    limits: function () { return Promise.resolve({ images: { maxCount: 3 } }); },
    json: function (prompt, opt) {
      opt = opt || {};
      return Promise.all((opt.images || []).map(function (b) {
        return b64(b).then(function (data) { return { media_type: (b.type || 'image/jpeg').split(';')[0], data: data }; });
      })).then(function (images) {
        return api('/api/sample', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: prompt, images: images }), signal: opt.signal });
      }).then(function (r) { return r.json(); }).then(function (j) { return j.result; });
    },
  };

  /* ---- descargas ---- */
  var downloads = {
    save: function (o) {
      var blob = o.data instanceof Blob ? o.data : new Blob(['﻿', o.data], { type: 'text/csv;charset=utf-8' });
      var a = el('a', { href: URL.createObjectURL(blob), download: o.filename || 'descarga' });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      return Promise.resolve();
    },
  };

  var ready = null;
  function start() {
    if (!ready) ready = fetch('/api/login').then(function (r) { return r.json(); }).then(function (j) {
      info = j;
      if (!j.configurado) { banner('Falta configurar la contraseña del panel (PANEL_PASSWORD) en Vercel.'); throw new Error('sin configurar'); }
      return j.sesion ? null : login();
    }).then(load);
    return ready;
  }
  var caps = { db: db, sample: sample, assets: assets, downloads: downloads };
  window.claude = {
    use: function (name) {
      if (!caps[name]) return Promise.reject(new Error('Capacidad no disponible: ' + name));
      return start().then(function () { return caps[name]; });
    },
  };
})();

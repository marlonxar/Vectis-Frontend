/**
 * Vectis AI ChatBot — Widget embebible
 * Uso:
 *   <script src="https://wearevectis.com/assets/chatbot/widget.js"
 *           data-client-id="UUID-DEL-CHATBOT" defer></script>
 *
 * Lee su apariencia desde el worker (acción "config") y conversa (acción "chat").
 * IMPORTANTE: ajusta WORKER_URL al endpoint de tu worker de Cloudflare.
 */
(function () {
  'use strict';

  var WORKER_URL = 'https://chatbot.vectisauto.workers.dev';

  // --- localizar el script y el client_id ---
  var self = document.currentScript || (function () {
    var s = document.getElementsByTagName('script');
    return s[s.length - 1];
  })();
  var CLIENT_ID = self && self.getAttribute('data-client-id');
  if (!CLIENT_ID) { console.warn('[Vectis ChatBot] Falta data-client-id'); return; }
  if (window.__vxcLoaded) return; window.__vxcLoaded = true;

  // --- i18n del chrome del widget: sigue el idioma del sitio (data-lang > <html lang> > navegador) ---
  function detectLang() {
    try {
      var forced = (self && self.getAttribute('data-lang') || '').toLowerCase().slice(0, 2);
      if (forced === 'es' || forced === 'en') return forced;
      var h = (document.documentElement.getAttribute('lang') || '').toLowerCase();
      if (h.indexOf('en') === 0) return 'en';
      if (h.indexOf('es') === 0) return 'es';
      var n = (navigator.language || '').toLowerCase();
      if (n.indexOf('en') === 0) return 'en';
      if (n.indexOf('es') === 0) return 'es';
    } catch (e) { /* noop */ }
    return 'es';
  }
  var LANG = detectLang();
  var I18N = {
    es: {
      openChat: 'Abrir chat', online: 'En línea', talkPerson: 'Hablar con una persona',
      book: 'Agendar', bookAppt: 'Agendar una cita', minimize: 'Minimizar',
      closeAria: 'Cerrar y borrar conversación', closeTitle: 'Cerrar y empezar de nuevo',
      attach: 'Adjuntar imagen', placeholder: 'Escribe tu mensaje…', send: 'Enviar',
      moreInfo: 'Más info', backToChat: 'Volver al chat', back: 'Volver',
      connecting: '🙋 Te estoy conectando con una persona del equipo. Puedes seguir escribiendo (y enviar imágenes con 📎); en breve te responden.',
      backToBot: 'Volviste con el asistente ✨ ¿En qué más te ayudo?',
      talkingPerson: 'Hablando con una persona', backToAssistant: 'Volver al asistente',
      agent: 'Agente', onlyImages: 'Solo se pueden enviar imágenes.',
      imgTooBig: 'La imagen es muy grande (máximo 5 MB).', imageLabel: '📷 (imagen)',
      talkAgent: 'Hablar con un agente', csatQ: '¿Te resultó útil?', csatYes: 'Sí, me ayudó',
      csatNo: 'No me ayudó', csatThanks: '¡Gracias por tu opinión!',
      rateLimited: 'Has enviado muchos mensajes en esta conversación. Cierra y abre el chat para empezar de nuevo, o vuelve más tarde.',
      fbUp: 'Útil', fbDown: 'No útil', fbThanks: '¡Gracias!',
      errConn: 'Hubo un problema de conexión. Intenta de nuevo.',
      errOrigin: 'Este chat no está autorizado en este dominio.',
      errGeneric: 'Lo siento, no pude responder. Intenta de nuevo.',
      bookFallback: '¡Claro! Te abro el calendario para que elijas el día y la hora 📅',
      agentFallback: '¡Claro! Te conecto con alguien de nuestro equipo, un momento…'
    },
    en: {
      openChat: 'Open chat', online: 'Online', talkPerson: 'Talk to a person',
      book: 'Book', bookAppt: 'Book an appointment', minimize: 'Minimize',
      closeAria: 'Close and clear conversation', closeTitle: 'Close and start over',
      attach: 'Attach image', placeholder: 'Type your message…', send: 'Send',
      moreInfo: 'More info', backToChat: 'Back to chat', back: 'Back',
      connecting: '🙋 Connecting you with a team member. You can keep typing (and send images with 📎); they will reply shortly.',
      backToBot: 'You are back with the assistant ✨ How else can I help?',
      talkingPerson: 'Talking with a person', backToAssistant: 'Back to assistant',
      agent: 'Agent', onlyImages: 'Only images can be sent.',
      imgTooBig: 'The image is too large (max 5 MB).', imageLabel: '📷 (image)',
      talkAgent: 'Talk to an agent', csatQ: 'Was this helpful?', csatYes: 'Yes, it helped',
      csatNo: "It didn't help", csatThanks: 'Thanks for your feedback!',
      rateLimited: "You've sent a lot of messages in this conversation. Close and reopen the chat to start over, or come back later.",
      fbUp: 'Helpful', fbDown: 'Not helpful', fbThanks: 'Thanks!',
      errConn: 'There was a connection problem. Please try again.',
      errOrigin: 'This chat is not authorized on this domain.',
      errGeneric: "Sorry, I couldn't reply. Please try again.",
      bookFallback: "Sure! I'll open the calendar so you can pick a day and time 📅",
      agentFallback: 'Sure! Connecting you with someone from our team, one moment…'
    }
  };
  function t(k) { var d = I18N[LANG] || I18N.es; return d[k] != null ? d[k] : (I18N.es[k] || k); }
  // Re-localiza el chrome visible si el sitio cambia de idioma en vivo.
  function relocalizeChrome() {
    LANG = detectLang();
    if (!$panel) return;
    var inp = $panel.querySelector('.vxc-in'); if (inp) inp.placeholder = t('placeholder');
    var sub = $panel.querySelector('.vxc-sub'); if (sub) sub.innerHTML = '<span class="vxc-dot"></span>' + esc(t('online'));
    var barSpan = $panel.querySelector('.vxc-hobar > span'); if (barSpan) barSpan.innerHTML = '<span class="vxc-dot"></span>' + esc(t('talkingPerson'));
    var barBtn = $panel.querySelector('.vxc-hoback'); if (barBtn) barBtn.textContent = t('backToAssistant');
    if ($launch) $launch.setAttribute('aria-label', t('openChat'));
  }

  var cfg = null, history = [], open = false, sending = false, sentEnd = false, csatTimer = null, $styleEl = null;
  var ready = false, pendingOpen = false, loading = false;   // ready = panel construido; pendingOpen = clic mientras cargaba; loading = config en curso
  // La conversación persiste entre recargas Y entre visitas (localStorage), no solo
  // mientras dure la pestaña. Se considera la MISMA conversación si hubo actividad en
  // las últimas 24 h; pasado ese lapso, empieza una nueva.
  var SKEY = 'vxc_hist_' + CLIENT_ID;
  var SIDKEY = 'vxc_sid_' + CLIENT_ID;
  var TSKEY = 'vxc_ts_' + CLIENT_ID;
  var SESSION_TTL = 24 * 60 * 60 * 1000;   // 24 h
  function nowMs() { return Date.now(); }
  function stGet(k) { try { return localStorage.getItem(k); } catch (e) { try { return sessionStorage.getItem(k); } catch (_) { return null; } } }
  function stSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { try { sessionStorage.setItem(k, v); } catch (_) { /* noop */ } } }
  function stDel(k) { try { localStorage.removeItem(k); } catch (e) { /* noop */ } try { sessionStorage.removeItem(k); } catch (_) { /* noop */ } }
  function sessionExpired() { var ts = parseInt(stGet(TSKEY) || '0', 10); return ts > 0 && (nowMs() - ts) > SESSION_TTL; }
  function clearSession() { stDel(SKEY); stDel(SIDKEY); stDel(TSKEY); }
  function touchSession() { stSet(TSKEY, String(nowMs())); }
  function loadHistory() {
    try {
      if (sessionExpired()) { clearSession(); return []; }
      return JSON.parse(stGet(SKEY) || '[]') || [];
    } catch (e) { return []; }
  }
  function saveHistory() { try { stSet(SKEY, JSON.stringify(history.slice(-20))); touchSession(); } catch (e) { /* noop */ } }
  function sessionId() {
    try {
      if (sessionExpired()) clearSession();
      var v = stGet(SIDKEY);
      if (!v) { v = Date.now().toString(36) + Math.random().toString(36).slice(2, 10); stSet(SIDKEY, v); touchSession(); }
      return v;
    } catch (e) { return 'anon'; }
  }

  // --- helpers ---
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // Markdown mínimo y seguro (escapa primero, luego aplica formato).
  function mdToHtml(t) {
    var s = esc(String(t));
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    // listas con viñetas (- o *) y numeradas
    var lines = s.split(/\n/), html = '', i = 0;
    while (i < lines.length) {
      if (/^\s*[-*]\s+/.test(lines[i])) {
        html += '<ul>';
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { html += '<li>' + lines[i].replace(/^\s*[-*]\s+/, '') + '</li>'; i++; }
        html += '</ul>';
      } else if (/^\s*\d+\.\s+/.test(lines[i])) {
        html += '<ol>';
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) { html += '<li>' + lines[i].replace(/^\s*\d+\.\s+/, '') + '</li>'; i++; }
        html += '</ol>';
      } else {
        var buf = [];
        while (i < lines.length && !/^\s*([-*]|\d+\.)\s+/.test(lines[i])) { buf.push(lines[i]); i++; }
        html += buf.join('\n');
      }
    }
    return html.replace(/\n/g, '<br>');
  }
  function api(payload) {
    return fetch(WORKER_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); });
  }

  // Analiza el enlace de agenda: si es de Cal.com lo podemos embeber; si no, se abre en otra pestaña.
  function calInfo(url) {
    if (!url) return null;
    var s = String(url).trim();
    if (!s) return null;
    try {
      var u = new URL(s);
      var host = u.hostname.toLowerCase();
      var isCalHost = host === 'cal.com' || host.slice(-8) === '.cal.com';
      var path = u.pathname.replace(/^\/+/, '').replace(/\/+$/, '');
      // Solo se puede EMBEBER si es Cal.com CON ruta de evento; en cualquier otro caso
      // (Cal.com sin ruta, u otro sistema de reservas) mostramos el botón igual y abrimos en otra pestaña.
      var canEmbed = isCalHost && !!path;
      return { url: s, isCal: canEmbed, path: path, embedOrigin: 'https://cal.com' };
    } catch (e) {
      // No es una URL absoluta válida: aun así mostramos el botón y la abrimos tal cual.
      return { url: s, isCal: false, path: '', embedOrigin: '' };
    }
  }

  // --- arranque ---
  // 1) Mostramos el botón ENSEGUIDA (sin esperar a la red) para que aparezca rápido.
  // 2) Cargamos la config en segundo plano CON REINTENTOS (el worker puede estar "frío"
  //    o haber un error transitorio de red; sin reintentos el chat quedaría muerto).
  // 3) Si el visitante hace clic mientras carga, recordamos la intención y abrimos al terminar.
  injectStyles();
  renderLauncher();
  loadConfig(0);

  function loadConfig(attempt) {
    if (loading || ready) return;
    loading = true;
    api({ action: 'config', client_id: CLIENT_ID }).then(function (c) {
      loading = false;
      // Bot realmente no disponible (inactivo/cancelado/vencido): oculta el botón y no reintenta.
      if (c && c.available === false) { if ($launch) $launch.style.display = 'none'; return; }
      // Respuesta inesperada (error del worker, etc.): trátala como fallo transitorio → reintentar.
      if (!c || c.available !== true) throw new Error('config no disponible');
      cfg = c;
      cfg._cal = calInfo(c.agenda);        // link de Cal.com (para el botón "Agendar")
      injectStyles();                      // reaplica los colores reales de la marca
      render();                            // construye el panel
      ready = true;
      if (pendingOpen) { pendingOpen = false; openChat(); }
    }).catch(function (e) {
      loading = false;
      // Reintenta ante fallos de red / worker frío (esperas crecientes).
      if (attempt < 5) { setTimeout(function () { loadConfig(attempt + 1); }, 700 * (attempt + 1)); return; }
      // Se agotaron los reintentos; el botón queda y al hacer clic se vuelve a intentar (ver toggle()).
    });
  }

  function injectStyles() {
    var brand = (cfg && cfg.brandColor) || '#E7AB2E';
    var brand2 = (cfg && cfg.secondColor) || '#0A0A0A';
    var css =
      '.vxc-launch{position:fixed;bottom:20px;right:20px;width:60px;height:60px;border-radius:50%;border:none;cursor:pointer;z-index:2147483000;touch-action:manipulation;-webkit-tap-highlight-color:transparent;pointer-events:auto;' +
      'background:linear-gradient(135deg,' + brand + ',' + brand2 + ');box-shadow:0 10px 30px rgba(0,0,0,.25);display:grid;place-items:center;transition:transform .2s;animation:vxc-pop .42s cubic-bezier(.2,.9,.3,1.3) both}' +
      '.vxc-launch:hover{transform:translateY(-2px) scale(1.05)}.vxc-launch:active{transform:scale(.96)}' +
      '.vxc-launch svg{width:28px;height:28px;color:#fff}' +
      '.vxc-panel{position:fixed;bottom:92px;right:20px;width:410px;max-width:calc(100vw - 32px);height:640px;max-height:calc(100vh - 110px);' +
      'background:#fff;border-radius:18px;overflow:hidden;z-index:2147483001;display:flex;flex-direction:column;box-shadow:0 24px 70px rgba(0,0,0,.3);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;' +
      'opacity:0;visibility:hidden;transform:translateY(14px) scale(.97);transform-origin:bottom right;pointer-events:none;transition:opacity .22s ease,transform .24s cubic-bezier(.2,.8,.2,1),visibility .24s}' +
      '.vxc-panel.vxc-on{opacity:1;visibility:visible;transform:none;pointer-events:auto}' +
      '.vxc-head{display:flex;align-items:center;gap:10px;padding:14px 16px;color:#fff;background:linear-gradient(135deg,' + brand + ',' + brand2 + ')}' +
      '.vxc-ava{width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.92);color:#111;display:grid;place-items:center;font-weight:800;font-size:14px;object-fit:cover;flex-shrink:0}' +
      '.vxc-meta{display:flex;flex-direction:column;min-width:0;line-height:1.15}' +
      '.vxc-title{font-weight:700;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.vxc-sub{font-size:11px;opacity:.92;display:inline-flex;align-items:center;gap:5px}' +
      '.vxc-dot{width:7px;height:7px;border-radius:50%;background:#34e0a1;box-shadow:0 0 6px #34e0a1}' +
      '.vxc-min,.vxc-x{background:transparent;border:none;color:#fff;cursor:pointer;line-height:1;padding:4px 6px;border-radius:8px;display:inline-flex;align-items:center}' +
      '.vxc-min{margin-left:auto}.vxc-x{font-size:20px}' +
      '.vxc-min:hover,.vxc-x:hover{background:rgba(255,255,255,.18)}' +
      '.vxc-body{flex:1;overflow-y:auto;padding:16px;background:#f6f6f8;display:flex;flex-direction:column;gap:10px}' +
      '.vxc-b{max-width:84%;padding:10px 13px;border-radius:14px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-wrap:break-word;animation:vxc-rise .26s ease both}' +
      '.vxc-bot{align-self:flex-start;background:#fff;color:#1a1a1a;border:1px solid #ececf0;border-bottom-left-radius:4px;box-shadow:0 2px 8px rgba(0,0,0,.05)}' +
      '.vxc-user{align-self:flex-end;color:#fff;background:linear-gradient(135deg,' + brand + ',' + brand2 + ');border-bottom-right-radius:4px}' +
      '.vxc-typing{align-self:flex-start;display:inline-flex;gap:4px;padding:13px 14px;background:#fff;border:1px solid #ececf0;border-radius:14px;border-bottom-left-radius:4px;box-shadow:0 2px 8px rgba(0,0,0,.05)}' +
      '.vxc-typing span{width:7px;height:7px;border-radius:50%;background:#bbb;animation:vxc-bounce 1s infinite}' +
      '.vxc-typing span:nth-child(2){animation-delay:.15s}.vxc-typing span:nth-child(3){animation-delay:.3s}' +
      '.vxc-qr{display:flex;flex-wrap:wrap;gap:7px;margin-top:2px}' +
      '.vxc-chip{font-size:12.5px;font-weight:600;padding:7px 12px;border-radius:999px;border:1px solid ' + brand + ';color:' + brand + ';background:#fff;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.05);transition:background .15s,color .15s}' +
      '.vxc-chip:hover{background:' + brand + ';color:#fff}' +
      '.vxc-chip-agent{background:' + brand + ';color:#fff;display:inline-flex;align-items:center}' +
      '.vxc-chip-agent:hover{filter:brightness(1.06)}' +
      '.vxc-foot{display:flex;align-items:center;gap:8px;padding:11px 12px;border-top:1px solid #eee;background:#fff}' +
      '.vxc-in{flex:1;border:1px solid #e3e3e8;border-radius:11px;padding:11px 13px;font-size:14px;outline:none;font-family:inherit;background:#fff;color:#111;color-scheme:light}' +
      '.vxc-in::placeholder{color:#9a9aa2}' +
      '.vxc-in:focus{border-color:' + brand + ';box-shadow:0 0 0 3px ' + brand + '22}' +
      '.vxc-send{border:none;border-radius:11px;width:42px;height:42px;flex-shrink:0;display:grid;place-items:center;cursor:pointer;color:#fff;background:linear-gradient(135deg,' + brand + ',' + brand2 + ');transition:transform .15s}' +
      '.vxc-send:hover{transform:translateY(-1px)}.vxc-send:disabled{opacity:.5;cursor:default;transform:none}' +
      '.vxc-powered{text-align:center;font-size:10.5px;color:#aaa;padding:0 0 8px;background:#fff}.vxc-powered a{color:inherit;text-decoration:underline}' +
      // encuesta de satisfacción (CSAT)
      '.vxc-csat{align-self:center;display:flex;align-items:center;gap:8px;margin:4px 0;padding:8px 12px;background:#fff;border:1px solid #ececf0;border-radius:14px;box-shadow:0 2px 8px rgba(0,0,0,.05);font-size:12.5px;color:#555}' +
      '.vxc-csat-q{font-weight:600}' +
      '.vxc-csat-b{border:none;background:#f2f2f5;border-radius:8px;cursor:pointer;font-size:15px;line-height:1;padding:5px 9px;transition:transform .12s,background .15s}' +
      '.vxc-csat-b:hover{background:#e7e7ec;transform:translateY(-1px)}' +
      '.vxc-note{font-size:10.5px;color:#9a9a9a;padding:8px 12px 2px;background:#fff;text-align:center;line-height:1.4}.vxc-note a{color:#777;text-decoration:underline}' +
      // posición a la izquierda
      '.vxc-launch.vxc-left{left:20px;right:auto}' +
      '.vxc-panel.vxc-left{left:20px;right:auto;transform-origin:bottom left}' +
      // markdown en respuestas del bot
      '.vxc-bot{white-space:normal}' +
      '.vxc-bot a{color:' + brand + ';text-decoration:underline;font-weight:600;word-break:break-word}' +
      '.vxc-bot strong{font-weight:700}.vxc-bot em{font-style:italic}' +
      '.vxc-bot ul,.vxc-bot ol{margin:6px 0;padding-left:20px}.vxc-bot li{margin:2px 0}' +
      '.vxc-bot code{background:#f0f0f3;border-radius:4px;padding:1px 5px;font-size:12.5px;font-family:ui-monospace,Menlo,Consolas,monospace}' +
      // Agendar (Cal.com embebido)
      '.vxc-acts{margin-left:auto;display:inline-flex;align-items:center;gap:4px}' +
      '.vxc-cal-btn{background:rgba(255,255,255,.18);border:none;color:#fff;cursor:pointer;width:32px;height:32px;border-radius:9px;display:grid;place-items:center;flex-shrink:0}' +
      '.vxc-cal-btn:hover{background:rgba(255,255,255,.3)}.vxc-cal-btn svg{width:17px;height:17px}' +
      '.vxc-cal{position:absolute;inset:0;z-index:5;background:#fff;display:flex;flex-direction:column;opacity:0;visibility:hidden;transform:translateY(8px);transition:opacity .2s ease,transform .22s ease,visibility .22s}' +
      '.vxc-cal.vxc-on{opacity:1;visibility:visible;transform:none}' +
      '.vxc-cal-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid #eee;font-weight:700;font-size:15px;color:#111}' +
      '.vxc-cal-back{background:#f2f2f5;border:none;border-radius:9px;width:32px;height:32px;flex-shrink:0;display:grid;place-items:center;cursor:pointer;color:#333;font-size:18px;line-height:1}' +
      '.vxc-cal-back:hover{background:#e7e7ec}' +
      '.vxc-cal-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:4px}' +
      '#vxc-cal-embed{min-height:100%}' +
      // Handoff a humano
      '.vxc-ho-btn{background:rgba(255,255,255,.18);border:none;color:#fff;cursor:pointer;width:32px;height:32px;border-radius:9px;display:grid;place-items:center;flex-shrink:0}' +
      '.vxc-ho-btn:hover{background:rgba(255,255,255,.3)}.vxc-ho-btn svg{width:17px;height:17px}' +
      '.vxc-sys{align-self:center;text-align:center;font-size:12px;color:#6b7280;background:#eef0f3;border-radius:10px;padding:7px 12px;max-width:92%;line-height:1.4}' +
      '.vxc-agtag{display:block;font-size:9.5px;font-weight:700;color:#B4801A;margin-bottom:3px;text-transform:uppercase;letter-spacing:.05em}' +
      '.vxc-hobar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;background:#fff7ed;border-top:1px solid #fde3c0;font-size:12px;color:#9a3412}' +
      '.vxc-hobar>span{display:inline-flex;align-items:center;gap:6px;font-weight:600}' +
      '.vxc-hobar .vxc-dot{background:#f97316;box-shadow:0 0 6px #f97316}' +
      '.vxc-hoback{border:none;background:#E7AB2E;color:#fff;font:inherit;font-size:11.5px;font-weight:700;padding:5px 10px;border-radius:8px;cursor:pointer;white-space:nowrap}' +
      '.vxc-hoback:hover{filter:brightness(1.06)}' +
      '.vxc-file{display:none}' +
      '.vxc-attach{display:none;flex-shrink:0;width:40px;height:40px;border:none;background:transparent;color:#8a8f98;cursor:pointer;border-radius:10px;place-items:center}' +
      '.vxc-attach.on{display:grid}.vxc-attach:hover{background:#f2f2f5;color:#555}' +
      '.vxc-img{max-width:100%;max-height:240px;border-radius:10px;display:block;object-fit:cover}' +
      '.vxc-imgcap{margin-top:6px;font-size:13px}' +
      // --- responsive: teléfonos (pantalla completa, sin zoom de iOS) ---
      '@media (max-width:560px){' +
        // La pantalla completa se aplica SOLO cuando el chat está ABIERTO (.vxc-on).
        // Cerrado queda como una caja pequeña oculta arriba a la derecha, para que NUNCA
        // tape el botón flotante (evita que intercepte el toque en móvil).
        '.vxc-panel.vxc-on{width:100%;max-width:100%;height:100%;max-height:100%;top:0;right:0;bottom:0;left:0;border-radius:0;transform:none}' +
        '.vxc-panel.vxc-on.vxc-left{left:0;right:0}' +
        '.vxc-launch{bottom:16px;right:16px;width:56px;height:56px}' +
        '.vxc-launch.vxc-left{left:16px;right:auto}' +
        '.vxc-head{padding:13px 14px;padding-top:max(13px,env(safe-area-inset-top))}' +
        '.vxc-in{font-size:16px}' +          // 16px evita el auto-zoom en iOS
        '.vxc-b{max-width:88%;font-size:15px}' +
        '.vxc-body{padding:14px}' +
        '.vxc-foot{padding:10px 12px;padding-bottom:max(10px,env(safe-area-inset-bottom))}' +
        '.vxc-img{max-height:52vh}' +
      '}' +
      // Per-message feedback (👍/👎)
      '.vxc-fb{display:flex;gap:4px;margin-top:6px;opacity:.55;transition:opacity .15s}' +
      '.vxc-bot:hover .vxc-fb{opacity:1}' +
      '.vxc-fb-b{border:none;background:transparent;cursor:pointer;font-size:14px;line-height:1;padding:2px 4px;border-radius:6px;transition:transform .12s,background .15s}' +
      '.vxc-fb-b:hover{background:#f0f0f3;transform:translateY(-1px)}' +
      '.vxc-fb-thanks{font-size:11px;color:#9a9a9a}' +
      '@keyframes vxc-pop{from{transform:scale(0);opacity:0}to{transform:scale(1);opacity:1}}' +
      '@keyframes vxc-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}' +
      '@keyframes vxc-bounce{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-5px);opacity:1}}' +
      // Accessibility: respect the user's "reduce motion" setting — no pop/rise/bounce animations.
      '@media (prefers-reduced-motion: reduce){.vxc-launch,.vxc-panel,.vxc-b,.vxc-cal,.vxc-csat{animation:none !important;transition:none !important}.vxc-typing span{animation:none !important}}';
    // Reutiliza el mismo <style> (permite reaplicar los colores de marca al llegar la config).
    if (!$styleEl) { $styleEl = el('style'); document.head.appendChild($styleEl); }
    $styleEl.textContent = css;
  }

  var $body, $panel, $launch, $cal = null, calReady = false, handoff = false, hoTimer = null, lastBookOpen = 0, $attach = null;

  // El botón flotante se muestra de inmediato (antes de la config) para que aparezca rápido.
  function renderLauncher() {
    if ($launch) return;
    $launch = el('button', 'vxc-launch');
    $launch.setAttribute('aria-label', t('openChat'));
    $launch.setAttribute('aria-haspopup', 'dialog');
    $launch.setAttribute('aria-expanded', 'false');
    $launch.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
    $launch.onclick = toggle;
    document.body.appendChild($launch);
  }

  function render() {
    // panel
    $panel = el('div', 'vxc-panel');
    // Accessibility: the panel is a dialog; screen readers announce it by name.
    $panel.setAttribute('role', 'dialog');
    $panel.setAttribute('aria-label', (cfg && cfg.title) ? String(cfg.title) : 'Chat');
    // Close the chat with Escape and return focus to the launcher.
    $panel.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open) { toggle(); if ($launch) $launch.focus(); } });
    var head = el('div', 'vxc-head');
    var initial = ((cfg.title || 'A').trim().charAt(0) || 'A').toUpperCase();
    var ava = cfg.logo ? '<img class="vxc-ava" src="' + esc(cfg.logo) + '" alt="">' : '<span class="vxc-ava">' + esc(initial) + '</span>';
    var hoBtn = cfg.handoff ? '<button class="vxc-ho-btn" aria-label="' + esc(t('talkPerson')) + '" title="' + esc(t('talkPerson')) + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15v-4a8 8 0 0 1 16 0v4"/><path d="M18 19a2 2 0 0 1-2 2h-3"/><rect x="2" y="14" width="4" height="6" rx="1"/><rect x="18" y="14" width="4" height="6" rx="1"/></svg></button>' : '';
    var calBtn = cfg._cal ? '<button class="vxc-cal-btn" aria-label="' + esc(t('book')) + '" title="' + esc(t('bookAppt')) + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 16 2 2 4-4"/></svg></button>' : '';
    var acts = (hoBtn || calBtn) ? '<span class="vxc-acts">' + hoBtn + calBtn + '</span>' : '';
    head.innerHTML = ava + '<div class="vxc-meta"><div class="vxc-title">' + esc(cfg.title) + '</div><div class="vxc-sub"><span class="vxc-dot"></span>' + esc(t('online')) + '</div></div>' +
      acts +
      '<button class="vxc-min" aria-label="' + esc(t('minimize')) + '" title="' + esc(t('minimize')) + '"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14"/></svg></button>' +
      '<button class="vxc-x" aria-label="' + esc(t('closeAria')) + '" title="' + esc(t('closeTitle')) + '">&times;</button>';
    if (cfg.handoff) head.querySelector('.vxc-ho-btn').onclick = startHandoff;
    if (cfg._cal) head.querySelector('.vxc-cal-btn').onclick = openCal;
    head.querySelector('.vxc-min').onclick = toggle;     // minimizar: oculta el panel, conserva el chat
    head.querySelector('.vxc-x').onclick = closeChat;    // cerrar: borra la conversación y empieza una nueva

    $body = el('div', 'vxc-body');
    // Accessibility: new messages are announced to screen readers; the log is keyboard-scrollable.
    $body.setAttribute('role', 'log');
    $body.setAttribute('aria-live', 'polite');
    $body.setAttribute('aria-relevant', 'additions');
    $body.setAttribute('aria-atomic', 'false');
    $body.setAttribute('tabindex', '0');

    var foot = el('div', 'vxc-foot');
    // Adjuntar imagen (solo visible en modo humano).
    $attach = el('button', 'vxc-attach');
    $attach.setAttribute('aria-label', t('attach')); $attach.setAttribute('title', t('attach'));
    $attach.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>';
    var $file = el('input', 'vxc-file'); $file.type = 'file'; $file.accept = 'image/*';
    $attach.onclick = function () { $file.click(); };
    $file.addEventListener('change', function () { var f = $file.files && $file.files[0]; if (f) sendImageFile(f); $file.value = ''; });
    var input = el('input', 'vxc-in'); input.type = 'text'; input.placeholder = t('placeholder');
    var send = el('button', 'vxc-send');
    send.setAttribute('aria-label', t('send'));
    send.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
    foot.appendChild($attach); foot.appendChild($file); foot.appendChild(input); foot.appendChild(send);
    function doSend() { var v = input.value.trim(); input.value = ''; send.disabled = true; if (v) { ask(v); } }
    send.onclick = doSend;
    // stopPropagation evita que un handler global de la página (p. ej. bloquear la
    // barra espaciadora para el scroll) impida escribir espacios en el input.
    input.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') doSend(); });
    input.addEventListener('keypress', function (e) { e.stopPropagation(); });
    input.addEventListener('keyup', function (e) { e.stopPropagation(); });
    input.addEventListener('input', function () { send.disabled = !input.value.trim(); });
    send.disabled = true;

    var note = null;
    if (cfg.privacyText) {
      var noteHtml = esc(cfg.privacyText);
      if (cfg.privacyUrl) {
        var anchor = function (t) { return '<a href="' + esc(cfg.privacyUrl) + '" target="_blank" rel="noopener">' + t + '</a>'; };
        // Enlaza la frase "privacidad de Vectis" dentro del texto; si no aparece, agrega "Más info".
        var m = cfg.privacyText.match(/privacidad de vectis/i);
        if (m) noteHtml = noteHtml.replace(esc(m[0]), anchor(esc(m[0])));
        else noteHtml += ' ' + anchor(esc(t('moreInfo')));
      }
      note = el('div', 'vxc-note', noteHtml);
    }
    // "Powered by Vectis" — se oculta en plan Business (white-label).
    var powered = cfg.poweredBy === false ? null
      : el('div', 'vxc-powered', 'Powered by <a href="https://www.wearevectis.com" target="_blank" rel="noopener">Vectis</a>');

    $panel.appendChild(head); $panel.appendChild($body); $panel.appendChild(foot);
    if (note) $panel.appendChild(note);
    if (powered) $panel.appendChild(powered);   // null en plan Business (white-label): NO añadir (appendChild(null) rompe el render)

    // Panel de agenda (Cal.com) — solo si hay enlace configurado.
    if (cfg._cal) {
      $cal = el('div', 'vxc-cal');
      $cal.innerHTML = '<div class="vxc-cal-head"><button class="vxc-cal-back" aria-label="' + esc(t('backToChat')) + '" title="' + esc(t('back')) + '">&larr;</button><span>' + esc(t('book')) + '</span></div>' +
        '<div class="vxc-cal-body"><div id="vxc-cal-embed"></div></div>';
      $cal.querySelector('.vxc-cal-back').onclick = closeCal;
      $panel.appendChild($cal);
    }

    document.body.appendChild($panel);

    // Sigue el idioma del sitio si cambia en vivo (p. ej. selector ES/EN).
    if (!window.__vxcLangObs) {
      window.__vxcLangObs = true;
      try { new MutationObserver(relocalizeChrome).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] }); } catch (e) { /* noop */ }
    }

    // posición del círculo y del panel (izquierda / derecha)
    if (cfg.position === 'left') { $launch.classList.add('vxc-left'); $panel.classList.add('vxc-left'); }

    // restaura la conversación previa (sessionStorage) o muestra la bienvenida
    var saved = loadHistory();
    if (saved.length) {
      history = saved;
      saved.forEach(function (m) { if (m.role === 'user') addUser(m.text); else addBot(m.text); });
    } else {
      addBot(cfg.welcome);
      if ((cfg.quickReplies && cfg.quickReplies.length) || cfg.handoff) addQuickReplies(cfg.quickReplies);
    }
  }

  function setExpanded(v) { if ($launch) $launch.setAttribute('aria-expanded', v ? 'true' : 'false'); }
  function openChat() {
    open = true;
    if ($panel) $panel.classList.add('vxc-on');
    setExpanded(true);
    var i = $panel && $panel.querySelector('.vxc-in'); if (i) i.focus();
  }
  function toggle() {
    // Si tocan el botón antes de que el panel esté listo (config aún cargando o falló),
    // recordamos la intención y (re)intentamos cargar la config; abrirá al terminar.
    if (!ready || !$panel) { pendingOpen = true; if (!loading) loadConfig(0); return; }
    open = !open;
    $panel.classList.toggle('vxc-on', open);
    setExpanded(open);
    if (open) { var i = $panel.querySelector('.vxc-in'); if (i) i.focus(); }
    else if ($launch) $launch.focus();   // returning focus to the launcher when minimizing
  }

  // Cerrar: analiza la sesión vieja (insight), la borra e inicia una conversación nueva.
  function closeChat() {
    if (handoff) { handoff = false; if (hoTimer) { clearInterval(hoTimer); hoTimer = null; } api({ action: 'handoff_end', client_id: CLIENT_ID, session_id: sessionId() }).catch(function () {}); removeHandoffBar(); if ($attach) $attach.classList.remove('on'); }
    endSession();                                  // captura el insight de la sesión actual antes de descartarla
    clearSession();
    history = []; sentEnd = false;                  // nueva sesión (sessionId() generará un id nuevo)
    if ($body) {
      $body.innerHTML = '';
      addBot(cfg.welcome);
      if ((cfg.quickReplies && cfg.quickReplies.length) || cfg.handoff) addQuickReplies(cfg.quickReplies);
    }
    open = false; $panel.classList.remove('vxc-on');
    setExpanded(false);
    if ($launch) $launch.focus();   // return focus to the launcher after closing
    closeCal();
  }

  // Abre "Agendar": si es Cal.com, muestra el calendario embebido dentro del chat;
  // si es otro sistema de reservas, lo abre en otra pestaña.
  function openCal() {
    if (!cfg._cal) return;
    if (!cfg._cal.isCal) { window.open(cfg._cal.url, '_blank', 'noopener'); return; }
    if ($cal) $cal.classList.add('vxc-on');
    if (!calReady) { calReady = true; renderCalEmbed(); }
  }
  function closeCal() { if ($cal) $cal.classList.remove('vxc-on'); }

  function renderCalEmbed() {
    // Loader oficial de Cal.com (encola llamadas hasta que carga el script).
    (function (C, A, L) { var p = function (a, ar) { a.q.push(ar); }; var d = C.document; C.Cal = C.Cal || function () { var cal = C.Cal; var ar = arguments; if (!cal.loaded) { cal.ns = {}; cal.q = cal.q || []; d.head.appendChild(d.createElement('script')).src = A; cal.loaded = true; } if (ar[0] === L) { var api = function () { p(api, arguments); }; var namespace = ar[1]; api.q = api.q || []; typeof namespace === 'string' ? (cal.ns[namespace] = api) && p(api, ar) : p(cal, ar); return; } p(cal, ar); }; })(window, 'https://app.cal.com/embed/embed.js', 'init');
    try {
      window.Cal('init', { origin: cfg._cal.embedOrigin });
      window.Cal('inline', { elementOrSelector: '#vxc-cal-embed', calLink: cfg._cal.path, config: { layout: 'month_view' } });
      window.Cal('ui', { hideEventTypeDetails: false, layout: 'month_view' });
    } catch (e) { /* si falla, dejamos el fallback del enlace en el texto del bot */ }
  }

  // ── Handoff a humano (dos vías vía Telegram) ──
  function startHandoff() {
    if (!cfg.handoff || handoff) return;
    handoff = true;
    if (csatTimer) { clearTimeout(csatTimer); csatTimer = null; }
    var qr = $body.querySelector('.vxc-qr'); if (qr) qr.remove();
    addSystem(t('connecting'));
    showHandoffBar();
    if ($attach) $attach.classList.add('on');
    api({ action: 'handoff_start', client_id: CLIENT_ID, session_id: sessionId() }).catch(function () { /* noop */ });
    if (hoTimer) clearInterval(hoTimer);
    hoTimer = setInterval(pollHandoff, 4000);
  }
  function endHandoff(notify) {
    if (!handoff) return;
    handoff = false;
    if (hoTimer) { clearInterval(hoTimer); hoTimer = null; }
    if (notify !== false) api({ action: 'handoff_end', client_id: CLIENT_ID, session_id: sessionId() }).catch(function () { /* noop */ });
    removeHandoffBar();
    if ($attach) $attach.classList.remove('on');
    addSystem(t('backToBot'));
    scheduleCsat(2500);   // al cerrar el chat con la persona, pide la opinión
  }
  function pollHandoff() {
    if (!handoff) return;
    api({ action: 'handoff_poll', client_id: CLIENT_ID, session_id: sessionId() }).then(function (r) {
      if (r && r.messages && r.messages.length) {
        r.messages.forEach(function (m) {
          if (m && m.image) { addAgentImage(m.image, m.text); history.push({ role: 'bot', text: m.text || t('imageLabel') }); }
          else if (m && m.text) { addAgent(m.text); history.push({ role: 'bot', text: m.text }); }
        });
        if (history.length > 20) history = history.slice(-20);
        saveHistory();
      }
    }).catch(function () { /* noop */ });
  }
  function showHandoffBar() {
    if (!$panel || $panel.querySelector('.vxc-hobar')) return;
    var bar = el('div', 'vxc-hobar');
    bar.innerHTML = '<span><span class="vxc-dot"></span>' + esc(t('talkingPerson')) + '</span><button class="vxc-hoback" type="button">' + esc(t('backToAssistant')) + '</button>';
    bar.querySelector('.vxc-hoback').onclick = function () { endHandoff(true); };
    var foot = $panel.querySelector('.vxc-foot');
    if (foot) $panel.insertBefore(bar, foot); else $panel.appendChild(bar);
  }
  function removeHandoffBar() { var b = $panel && $panel.querySelector('.vxc-hobar'); if (b) b.remove(); }
  function addSystem(text) { var b = el('div', 'vxc-sys', esc(text)); $body.appendChild(b); scroll(); }
  function addAgent(text) { var b = el('div', 'vxc-b vxc-bot'); b.innerHTML = '<span class="vxc-agtag">' + esc(t('agent')) + '</span>' + mdToHtml(text); $body.appendChild(b); scroll(); }
  function addAgentImage(url, caption) {
    var b = el('div', 'vxc-b vxc-bot');
    b.innerHTML = '<span class="vxc-agtag">' + esc(t('agent')) + '</span><a href="' + esc(url) + '" target="_blank" rel="noopener"><img class="vxc-img" src="' + esc(url) + '" alt=""></a>' + (caption ? '<div class="vxc-imgcap">' + mdToHtml(caption) + '</div>' : '');
    $body.appendChild(b); scroll();
  }
  function addUserImage(dataUrl) {
    var b = el('div', 'vxc-b vxc-user');
    b.innerHTML = '<img class="vxc-img" src="' + dataUrl + '" alt="">';
    $body.appendChild(b); scroll();
  }
  // Adjuntar imagen (solo en modo humano): la muestra y la envía al agente.
  function sendImageFile(f) {
    if (!handoff || !f) return;
    if (!/^image\//.test(f.type)) { addSystem(t('onlyImages')); return; }
    if (f.size > 5 * 1024 * 1024) { addSystem(t('imgTooBig')); return; }
    var rd = new FileReader();
    rd.onload = function () {
      var dataUrl = rd.result;
      addUserImage(dataUrl);
      history.push({ role: 'user', text: t('imageLabel') }); saveHistory();
      api({ action: 'handoff_msg', client_id: CLIENT_ID, session_id: sessionId(), image: dataUrl }).catch(function () { /* noop */ });
    };
    rd.readAsDataURL(f);
  }

  // Red de seguridad: nunca mostrar un marcador interno crudo ([[AGENDAR]], [[SINDATO]], etc.)
  function stripMarkers(t) { return String(t == null ? '' : t).replace(/\[\[\s*[A-Za-z_]+\s*\]\]/g, '').trim(); }
  function addBot(text, withFeedback) {
    var b = el('div', 'vxc-b vxc-bot', mdToHtml(stripMarkers(text)));
    $body.appendChild(b);
    if (withFeedback) addFeedback(b, text);
    scroll();
  }
  // Per-message 👍/👎 feedback: a quiet signal the owner can use to improve the bot.
  function addFeedback(bubble, text) {
    var fb = el('div', 'vxc-fb');
    fb.innerHTML =
      '<button class="vxc-fb-b" data-r="1" aria-label="' + esc(t('fbUp')) + '" title="' + esc(t('fbUp')) + '">👍</button>' +
      '<button class="vxc-fb-b" data-r="0" aria-label="' + esc(t('fbDown')) + '" title="' + esc(t('fbDown')) + '">👎</button>';
    var btns = fb.querySelectorAll('.vxc-fb-b');
    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        btn.onclick = function () {
          var r = btn.getAttribute('data-r') === '1' ? 1 : 0;
          api({ action: 'msg_feedback', client_id: CLIENT_ID, session_id: sessionId(), rating: r, message: String(text).slice(0, 800) }).catch(function () { /* noop */ });
          fb.innerHTML = '<span class="vxc-fb-thanks">' + esc(t('fbThanks')) + '</span>';
        };
      })(btns[i]);
    }
    bubble.appendChild(fb);
  }
  function addUser(text) { var b = el('div', 'vxc-b vxc-user', esc(text)); $body.appendChild(b); scroll(); }
  function scroll() { $body.scrollTop = $body.scrollHeight; }

  function addQuickReplies(list) {
    var wrap = el('div', 'vxc-qr');
    (list || []).forEach(function (q) {
      var c = el('button', 'vxc-chip', esc(q));
      c.onclick = function () { wrap.remove(); ask(q); };
      wrap.appendChild(c);
    });
    // Si el handoff está activo, ofrece hablar con una persona.
    if (cfg.handoff && !handoff) {
      var a = el('button', 'vxc-chip vxc-chip-agent');
      a.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:5px"><path d="M4 15v-4a8 8 0 0 1 16 0v4"/><path d="M18 19a2 2 0 0 1-2 2h-3"/><rect x="2" y="14" width="4" height="6" rx="1"/><rect x="18" y="14" width="4" height="6" rx="1"/></svg>' + esc(t('talkAgent')) + '';
      a.onclick = function () { wrap.remove(); startHandoff(); };
      wrap.appendChild(a);
    }
    $body.appendChild(wrap); scroll();
  }

  // Encuesta de satisfacción (CSAT) — solo si el plan la habilita (cfg.csat). Una vez por sesión.
  var CKEY = 'vxc_csat_' + CLIENT_ID;
  function csatDone() { try { return sessionStorage.getItem(CKEY) === '1'; } catch (e) { return false; } }
  function userMsgCount() { var n = 0; for (var i = 0; i < history.length; i++) { if (history[i].role === 'user') n++; } return n; }
  /** Detecta si el cliente cerró la conversación (gracias / adiós / eso es todo…). */
  function isClosing(t) {
    var s = String(t || '').trim().toLowerCase();
    if (s.length > 40 || s.indexOf('?') >= 0) return false;
    return /(^|\b)(gracias|muchas gracias|mil gracias|listo|vale gracias|ok gracias|perfecto gracias|eso es todo|eso ser[ií]a todo|ad[ií]os|hasta luego|chao|nos vemos|ya (est[aá]|qued[oó])|thanks|thank you|thx|bye|goodbye|that'?s all|appreciate it)(\b|$)/.test(s);
  }
  /**
   * Programa la encuesta para el FINAL de la conversación (con ≥2 mensajes del cliente):
   * o por INACTIVIDAD (25 s sin actividad) o rápido si el cliente se despidió/agradeció.
   */
  function scheduleCsat(delay) {
    if (!cfg || !cfg.csat || csatDone()) return;
    if (csatTimer) { clearTimeout(csatTimer); csatTimer = null; }
    if (userMsgCount() < 3) return;                 // espera a que haya una conversación real (varios intercambios)
    csatTimer = setTimeout(function () {
      csatTimer = null;
      if (!csatDone() && !sending) showCsat();
    }, delay || 45000);
  }
  function showCsat() {
    if (!cfg || !cfg.csat || csatDone()) return;
    if ($body.querySelector('.vxc-csat')) return;
    if (!history.some(function (h) { return h.role === 'user'; })) return;
    var bar = el('div', 'vxc-csat');
    bar.innerHTML = '<span class="vxc-csat-q">' + esc(t('csatQ')) + '</span>' +
      '<button class="vxc-csat-b" data-r="1" aria-label="' + esc(t('csatYes')) + '">👍</button>' +
      '<button class="vxc-csat-b" data-r="0" aria-label="' + esc(t('csatNo')) + '">👎</button>';
    var btns = bar.querySelectorAll('.vxc-csat-b');
    for (var i = 0; i < btns.length; i++) {
      (function (b) { b.onclick = function () { sendCsat(b.getAttribute('data-r') === '1' ? 1 : 0, bar); }; })(btns[i]);
    }
    $body.appendChild(bar); scroll();
  }
  function sendCsat(rating, bar) {
    try { sessionStorage.setItem(CKEY, '1'); } catch (e) { /* noop */ }
    api({ action: 'csat', client_id: CLIENT_ID, session_id: sessionId(), rating: rating }).catch(function () { /* noop */ });
    bar.innerHTML = '<span class="vxc-csat-q">' + esc(t('csatThanks')) + '</span>';
  }

  // Avisa al worker que la sesión terminó → genera el insight con IA (1 por sesión, planes Pro/Business).
  function endSession() {
    if (sentEnd) return;
    if (!history.some(function (h) { return h.role === 'user'; })) return;
    sentEnd = true;
    try {
      var payload = JSON.stringify({ action: 'end', client_id: CLIENT_ID, session_id: sessionId(), history: history.slice(-20) });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(WORKER_URL, new Blob([payload], { type: 'text/plain;charset=UTF-8' }));
      } else {
        fetch(WORKER_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: payload, keepalive: true });
      }
    } catch (e) { /* noop */ }
  }

  // Anti-abuse (client side): stops rapid spam and runaway sessions before they hit the worker,
  // to protect token usage. Complements the server-side per-plan/IP rate limit.
  var lastSendTs = 0, userMsgSent = 0;
  var MIN_SEND_GAP_MS = 700;   // ignore sends faster than this (double-clicks / bots)
  var SESSION_MSG_CAP = 60;    // max customer messages per session (bots loop; humans rarely hit this)

  function ask(text) {
    if (sending) return;
    var t0 = Date.now();
    if (!handoff) {   // throttle/cap only the AI path (human handoff is already gated by the agent)
      if (t0 - lastSendTs < MIN_SEND_GAP_MS) return;              // too fast: silently drop
      if (userMsgSent >= SESSION_MSG_CAP) { addSystem(t('rateLimited')); return; }
    }
    lastSendTs = t0; userMsgSent++;
    sending = true;
    sentEnd = false;                 // hay nueva actividad: permitir analizar el cierre posterior
    var closing = isClosing(text);   // ¿el cliente se está despidiendo/agradeciendo?
    if (csatTimer) { clearTimeout(csatTimer); csatTimer = null; }   // hay actividad: reinicia el reloj de la encuesta
    var qr = $body.querySelector('.vxc-csat'); if (qr) qr.remove(); // si había encuesta pendiente, quítala al seguir chateando
    qr = $body.querySelector('.vxc-qr'); if (qr) qr.remove();       // los quick replies se ocultan al iniciar la conversación
    addUser(text);
    history.push({ role: 'user', text: text }); saveHistory();

    // Modo humano: el mensaje va al dueño (Telegram), no a la IA. La respuesta llega por polling.
    if (handoff) {
      api({ action: 'handoff_msg', client_id: CLIENT_ID, session_id: sessionId(), message: text }).catch(function () { /* noop */ });
      sending = false;
      return;
    }

    var typing = el('div', 'vxc-typing', '<span></span><span></span><span></span>'); $body.appendChild(typing); scroll();

    // Auto-reintento silencioso: si la IA cae por un rate-limit momentáneo (retry:true)
    // o hay un error de red, mantenemos el "escribiendo…" y reintentamos solo, con
    // esperas crecientes, antes de mostrar cualquier mensaje de error. Así el cliente
    // casi nunca ve "tuve un problema para responder".
    var MAX_TRIES = 4;
    var RETRY_DELAYS = [1500, 3000, 4500];

    function attempt(n) {
      api({ action: 'chat', client_id: CLIENT_ID, session_id: sessionId(), message: text, history: history.slice(0, -1), handoff: !!cfg.handoff })
        .then(function (r) {
          if (r && r.retry && n < MAX_TRIES) { setTimeout(function () { attempt(n + 1); }, RETRY_DELAYS[n - 1] || 4500); return; }
          finish(r, null);
        })
        .catch(function (err) {
          if (n < MAX_TRIES) { setTimeout(function () { attempt(n + 1); }, RETRY_DELAYS[n - 1] || 4500); return; }
          finish(null, err);
        });
    }

    function finish(r, err) {
      typing.remove();
      var reply = err ? t('errConn')
        : ((r && r.reply) || (r && r.error === 'origin_not_allowed'
            ? t('errOrigin')
            : t('errGeneric')));
      // El bot pide abrir el calendario de Cal.com: quitamos el marcador y lo abrimos.
      var openBook = /\[\[\s*AGENDAR\s*\]\]/i.test(reply);
      if (openBook) { reply = reply.replace(/\[\[\s*AGENDAR\s*\]\]/ig, '').trim() || t('bookFallback'); }
      // El bot decide conectar con una persona: quitamos el marcador y arrancamos el handoff nosotros.
      var wantAgent = cfg.handoff && !handoff && /\[\[\s*AGENTE\s*\]\]/i.test(reply);
      if (wantAgent) { reply = reply.replace(/\[\[\s*AGENTE\s*\]\]/ig, '').trim() || t('agentFallback'); }
      addBot(reply, true);   // real answer → allow 👍/👎 feedback
      // Abre solo si hay Cal, no está ya abierto y no se abrió en los últimos 25s (evita reaperturas en cada mensaje).
      var calOpen = $cal && $cal.classList.contains('vxc-on');
      if (openBook && cfg._cal && !calOpen && (Date.now() - lastBookOpen > 25000)) { lastBookOpen = Date.now(); setTimeout(openCal, 500); }
      // Conexión con agente disparada por el propio bot (tras mostrar su mensaje).
      if (wantAgent) { setTimeout(startHandoff, 400); }
      history.push({ role: 'bot', text: reply });
      if (history.length > 20) history = history.slice(-20);
      saveHistory();
      // Si el cliente cerró (gracias/adiós), pide opinión tras una breve pausa; si no, espera a que haya inactividad.
      scheduleCsat(closing ? 4000 : 45000);
      sending = false;
    }

    attempt(1);
  }

  // Fin de sesión: al salir de la página (confiable vía sendBeacon).
  window.addEventListener('pagehide', endSession);
  window.addEventListener('beforeunload', endSession);
})();

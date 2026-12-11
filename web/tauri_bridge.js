/* Tauri compatibility bridge for the local replica.
   Implements the small slice of window.__TAURI_INTERNALS__ used by the
   extracted web front-end, and routes data commands to the Python backend. */
(function () {
  'use strict';

  var callbacks = new Map();
  var nextCallbackId = 1;
  var listeners = new Map();
  var nextEventId = 1;
  var winLabel = 'main';

  function callbackId(fn, once) {
    var id = nextCallbackId++;
    callbacks.set(id, { fn: fn, once: !!once });
    return id;
  }

  function runCallback(id, payload) {
    var entry = callbacks.get(id);
    if (!entry) return;
    try { entry.fn(payload); } catch (e) { console.warn('[bridge] callback error', e); }
    if (entry.once) callbacks.delete(id);
  }

  async function backend(cmd, args) {
    if ((cmd === 'market_get_intraday_bars' || cmd === 'market_get_history_bars') && args && args.symbol) {
      var sym = String(args.symbol).trim();
      if (sym && window.__YIWAN_CURRENT_SYMBOL__ !== sym) {
        window.__YIWAN_CURRENT_SYMBOL__ = sym;
        window.dispatchEvent(new CustomEvent('yiwan:symbol-changed', { detail: { symbol: sym } }));
      }
    } else if (cmd === 'market_get_snapshots' && args && Array.isArray(args.symbols) && args.symbols.length > 0 && !window.__YIWAN_CURRENT_SYMBOL__) {
      window.__YIWAN_CURRENT_SYMBOL__ = String(args.symbols[0]).trim();
      window.dispatchEvent(new CustomEvent('yiwan:symbol-changed', { detail: { symbol: window.__YIWAN_CURRENT_SYMBOL__ } }));
    }
    var resp = await fetch('/__invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cmd: cmd, args: args || {} })
    });
    if (!resp.ok) throw new Error('bridge HTTP ' + resp.status);
    var body = await resp.json();
    if (body.error) throw new Error(body.error);
    return body.result;
  }

  function monitor() {
    return {
      name: 'Primary',
      size: { width: 1920, height: 1080 },
      position: { x: 0, y: 0 },
      workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } },
      scaleFactor: 1,
      isPrimary: true
    };
  }

  function sizeObj() { return { width: 1440, height: 900 }; }
  function posObj() { return { x: 60, y: 40 }; }

  function localStorageGet(key, fallback) {
    try { var v = localStorage.getItem(key); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function localStorageSet(key, value) {
    try { localStorage.setItem(key, String(value)); } catch (e) { }
  }

  async function invoke(cmd, args) {
    args = args || {};

    // ---- event plugin (in-browser) ----
    if (cmd === 'plugin:event|listen') {
      var id = nextEventId++;
      var eventName = String(args.event || '');
      if (!listeners.has(eventName)) listeners.set(eventName, new Map());
      listeners.get(eventName).set(id, args.handler);
      return id;
    }
    if (cmd === 'plugin:event|unlisten') {
      var byEvent = listeners.get(args.event);
      if (byEvent) byEvent.delete(args.eventId);
      return null;
    }
    if (cmd === 'plugin:event|emit' || cmd === 'plugin:event|emit_to') {
      var name = String(args.event || '');
      var handlers = listeners.get(name);
      if (handlers) handlers.forEach(function (handler) {
        runCallback(handler, { event: name, id: 0, payload: args.payload });
      });
      return null;
    }

    // ---- app / window / webview plugins ----
    if (cmd === 'plugin:app|version') return '4.0.0';
    if (cmd === 'plugin:app|name') return '亿万光联';
    if (cmd === 'plugin:app|tauri_version') return '2.11.5';
    if (cmd === 'plugin:app|identifier') return 'com.yiwanguanglian.app';
    if (cmd === 'plugin:app|bundle_type') return 'app';
    if (cmd === 'plugin:app|supports_multiple_windows') return true;
    if (cmd === 'plugin:app|fetch_data_store_identifiers') return [];
    if (cmd.indexOf('plugin:app|') === 0) return null;

    if (cmd === 'plugin:window|set_title') {
      document.title = '亿万光联';
      return null;
    }

    if (cmd === 'plugin:window|get_all_windows') return [winLabel];
    if (cmd === 'plugin:window|available_monitors') return [monitor()];
    if (cmd === 'plugin:window|primary_monitor') return monitor();
    if (cmd === 'plugin:window|monitor_from_point') return monitor();
    if (cmd === 'plugin:window|inner_size' || cmd === 'plugin:window|outer_size') return sizeObj();
    if (cmd === 'plugin:window|inner_position' || cmd === 'plugin:window|outer_position') return posObj();
    if (cmd === 'plugin:window|scale_factor') return 1;
    if (cmd === 'plugin:window|theme') return 'Dark';
    if (cmd === 'plugin:window|title') return document.title;
    if (cmd === 'plugin:window|activity_name' || cmd === 'plugin:window|scene_identifier') return 'main';
    if (cmd === 'plugin:window|is_always_on_top') return false;
    if (cmd === 'plugin:window|is_visible' || cmd === 'plugin:window|is_enabled' ||
        cmd === 'plugin:window|is_focused' || cmd === 'plugin:window|is_maximizable' ||
        cmd === 'plugin:window|is_resizable' || cmd === 'plugin:window|is_closable' ||
        cmd === 'plugin:window|is_minimizable' || cmd === 'plugin:window|is_decorated') return true;
    if (cmd === 'plugin:window|is_maximized' || cmd === 'plugin:window|is_minimized' ||
        cmd === 'plugin:window|is_fullscreen') return false;
    if (cmd === 'plugin:window|create') {
      var opts = (args.options && args.options.label) ? String(args.options.label) : 'extra';
      runEvent('tauri://created', { label: opts });
      return null;
    }
    if (cmd.indexOf('plugin:window|') === 0) return null;

    if (cmd === 'plugin:webview|get_all_webviews') return [winLabel];
    if (cmd === 'plugin:webview|webview_position') return posObj();
    if (cmd === 'plugin:webview|webview_size') return sizeObj();
    if (cmd.indexOf('plugin:webview|') === 0) return null;

    // ---- notifications / dialogs / shell / fs ----
    if (cmd === 'plugin:notification|is_permission_granted') return true;
    if (cmd === 'plugin:notification|notify') {
      try {
        var o = args || {};
        new Notification(String(o.title || '系统通知'), { body: String(o.body || ''), silent: !o.sound });
      } catch (e) { }
      return null;
    }
    if (cmd === 'plugin:dialog|message') { alert(String(args.message || '')); return null; }
    if (cmd === 'plugin:dialog|ask') { return confirm(String(args.message || '')); }
    if (cmd.indexOf('plugin:dialog|') === 0) return null;
    if (cmd === 'plugin:shell|open') {
      try { window.open(String(args.path || args.url || ''), '_blank', 'noopener'); } catch (e) { }
      return null;
    }
    if (cmd === 'plugin:fs|write_text_file') { localStorageSet('bridge_fs_' + args.path, args.contents); return null; }
    if (cmd === 'plugin:fs|read_file') return localStorageGet('bridge_fs_' + args.path, '');
    if (cmd.indexOf('plugin:fs|') === 0) return null;
    if (cmd === 'plugin:image|new' || cmd === 'plugin:image|from_bytes' || cmd === 'plugin:image|from_path') return 'bridge-image-' + nextEventId++;
    if (cmd === 'plugin:image|size') return { width: 0, height: 0 };
    if (cmd.indexOf('plugin:image|') === 0) return null;
    if (cmd === 'plugin:updater|check') return { available: false, version: '4.0.0' };
    if (cmd.indexOf('plugin:updater|') === 0) return null;
    if (cmd.indexOf('plugin:process|') === 0) return null;
    if (cmd.indexOf('plugin:resources|') === 0) return null;
    if (cmd.indexOf('plugin:clipboard|') === 0 || cmd.indexOf('plugin:clipboard-manager|') === 0) return null;

    // ---- credentials stored locally in the browser ----
    if (cmd === 'save_webhook_credential') { localStorageSet('bridge_webhook_credential', args.value || args.credential || ''); return null; }
    if (cmd === 'read_webhook_credential') return localStorageGet('bridge_webhook_credential', '');
    if (cmd === 'check_before_save') return true;

    // ---- backend data commands ----
    return await backend(cmd, args);
  }

  function runEvent(event, payload) {
    var handlers = listeners.get(event);
    if (!handlers) return;
    handlers.forEach(function (handler) {
      runCallback(handler, { event: event, id: 0, payload: payload });
    });
  }

  var internals = {
    metadata: {
      currentWindow: { label: winLabel },
      currentWebview: { label: winLabel },
      version: '4.0.0',
      name: '亿万光联',
      tauriVersion: '2.11.5'
    },
    transformCallback: callbackId,
    unregisterCallback: function (id) { callbacks.delete(id); },
    convertFileSrc: function (path) { return String(path); },
    invoke: invoke,
    isTauri: true
  };

  window.__TAURI_INTERNALS__ = internals;
  window.__TAURI__ = internals;
  window.__TAURI_IPC__ = true;
  window.__IS_TAURI__ = true;
  globalThis.isTauri = true;
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: function () { } };

  window.addEventListener('message', function (e) {
    if (e.data && e.data.__bridgeEvent) runEvent(e.data.__bridgeEvent, e.data.payload);
  });
})();

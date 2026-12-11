/* 亿万光联 扩展层 v4.0.0：
   1. 品牌统一为「亿万光联」，移除旧版上方 AI 占位按钮与「打赏作者」；
   2. 左侧独立可折叠「自选股列表」列（实时行情 + 搜索添加 + 一键切换主界面标的），零遮挡；
   3. 顶栏无缝集成「AI 深度分析」与「数据源管理」入口（告别底部遮挡）；
   4. AI 抽屉支持安全 Markdown 渲染、快捷场景芯片与当前页面策略/信号上下文自动采集。 */
(function () {
  'use strict';

  var BRAND_REPLACEMENTS = [
    [/小羽毛股票量化多策略盯盘哨兵/g, '亿万光联'],
    [/小羽毛量化哨兵/g, '亿万光联'],
    [/小羽毛哨兵复刻版/g, '亿万光联'],
    [/小羽毛/g, '亿万光联'],
    [/增加自定义策略编辑器。/g, '升级为亿万光联 v4.0.0：新增独立自选股侧栏、AI 深度分析（流式多轮研判）与多源/自定义数据接口管理。'],
    [/大模型在线直连分析、全市场异动雷达等。/g, '多股横向 AI 对比、盘后一键复盘简报与系统托盘静默盯盘。']
  ];

  function rewriteBrandText(str) {
    var out = str;
    for (var i = 0; i < BRAND_REPLACEMENTS.length; i++) {
      out = out.replace(BRAND_REPLACEMENTS[i][0], BRAND_REPLACEMENTS[i][1]);
    }
    return out;
  }

  function scrubBrandNode(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      var val = node.nodeValue || '';
      if (
        val.indexOf('小羽毛') !== -1 ||
        val.indexOf('增加自定义策略编辑器') !== -1 ||
        val.indexOf('大模型在线直连分析') !== -1
      ) {
        node.nodeValue = rewriteBrandText(val);
      }
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.id === 'yiwan-studio-host') return;
    var tag = node.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'INPUT') return;
    if (node.title && node.title.indexOf('小羽毛') !== -1) {
      node.title = rewriteBrandText(node.title);
    }
    var children = node.childNodes;
    for (var i = 0; i < children.length; i++) {
      scrubBrandNode(children[i]);
    }
  }

  function enforceTitle() {
    if (document.title.indexOf('小羽毛') !== -1 || !document.title) {
      document.title = '亿万光联';
    }
  }

  function hideLegacyButtons(root) {
    if (!root || !root.querySelectorAll) return;
    var buttons = root.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      if (btn.closest && btn.closest('#yiwan-studio-host')) continue;
      var txt = (btn.textContent || '').replace(/\s+/g, '');
      var title = btn.getAttribute('title') || '';

      // 隐藏右上角「打赏作者」与任何「使用指引 / 新手指引」按钮
      if (title === '打赏作者' || txt === '打赏作者' || txt.indexOf('使用指引') !== -1 || txt.indexOf('新手指引') !== -1) {
        if (btn.style.display !== 'none') btn.style.display = 'none';
        continue;
      }

      // 隐藏图表上方旧版「AI分析 初步版 / AI解读 开发中」按钮及紧邻竖分隔线
      var isLegacyAiAnalyze =
        txt.indexOf('AI分析') !== -1 &&
        (txt.indexOf('初步版') !== -1 || txt.indexOf('研发版') !== -1 || title.indexOf('AI量化研判分析') !== -1);
      var isLegacyAiRead =
        txt.indexOf('AI解读') !== -1 &&
        (txt.indexOf('开发中') !== -1 || title.indexOf('AI实时解读K线') !== -1);

      if (isLegacyAiAnalyze || isLegacyAiRead) {
        if (btn.style.display !== 'none') btn.style.display = 'none';
        if (isLegacyAiRead && btn.nextElementSibling) {
          var sib = btn.nextElementSibling;
          var cls = String(sib.className || '');
          if (sib.tagName === 'DIV' && cls.indexOf('w-[1px]') !== -1 && sib.style.display !== 'none') {
            sib.style.display = 'none';
          }
        }
      }
    }
  }

  // ---- HTTP & formatting helpers ----
  async function apiReq(path, init) {
    var resp = await fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, init || {}));
    if (resp.status === 204) return null;
    var txt = await resp.text();
    var obj = null;
    try { obj = txt ? JSON.parse(txt) : null; } catch (e) { obj = { error: txt }; }
    if (!resp.ok) {
      throw new Error((obj && obj.error) ? String(obj.error) : ('HTTP ' + resp.status));
    }
    return obj;
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderMarkdown(raw) {
    var safe = escHtml(raw || '');
    var lines = safe.split('\n');
    var html = [];
    var inList = false;

    function fmtInline(line) {
      return line
        .replace(/`([^`]+)`/g, '<code class="md-code">$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/(\+\d+(?:\.\d+)?%)/g, '<span class="up">$1</span>')
        .replace(/(-\d+(?:\.\d+)?%)/g, '<span class="dn">$1</span>');
    }

    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (/^#{1,4}\s+/.test(ln)) {
        if (inList) { html.push('</ul>'); inList = false; }
        var level = ln.match(/^(#+)/)[1].length;
        html.push('<div class="md-h' + level + '">' + fmtInline(ln.replace(/^#{1,4}\s+/, '')) + '</div>');
      } else if (/^\s*[-*•]\s+/.test(ln)) {
        if (!inList) { html.push('<ul class="md-ul">'); inList = true; }
        html.push('<li>' + fmtInline(ln.replace(/^\s*[-*•]\s+/, '')) + '</li>');
      } else if (/^\s*\d+\.\s+/.test(ln)) {
        if (!inList) { html.push('<ul class="md-ul">'); inList = true; }
        html.push('<li>' + fmtInline(ln.replace(/^\s*\d+\.\s+/, '')) + '</li>');
      } else if (ln.trim() === '') {
        if (inList) { html.push('</ul>'); inList = false; }
        html.push('<div class="md-sp"></div>');
      } else {
        if (inList) { html.push('</ul>'); inList = false; }
        html.push('<p class="md-p">' + fmtInline(ln) + '</p>');
      }
    }
    if (inList) html.push('</ul>');
    return html.join('');
  }

  // ---- Collect live strategy cards & signal stream from original UI ----
  function collectPageStrategyContext() {
    var chunks = [];
    try {
      var allText = [];
      var cards = document.querySelectorAll('input[type="checkbox"]');
      for (var i = 0; i < cards.length; i++) {
        var cb = cards[i];
        if (cb.closest && cb.closest('#yiwan-studio-host')) continue;
        var card = cb.closest('div.rounded-lg, div.rounded-xl, div.border');
        if (!card) continue;
        var t = (card.innerText || '').replace(/\s+/g, ' ').trim();
        if (t && t.length > 4 && t.length < 280) {
          allText.push((cb.checked ? '[启用] ' : '[停用] ') + t);
        }
      }
      if (allText.length > 0) {
        chunks.push('页面已配置策略：\n- ' + allText.slice(0, 12).join('\n- '));
      }
      // 查找「实时信号流」区域文本
      var headings = document.querySelectorAll('div, span, h3');
      for (var j = 0; j < headings.length; j++) {
        var h = headings[j];
        if (h.closest && h.closest('#yiwan-studio-host')) continue;
        if ((h.textContent || '').trim() === '实时信号流' && h.parentElement && h.parentElement.parentElement) {
          var sigText = (h.parentElement.parentElement.innerText || '').replace(/\s+/g, ' ').trim();
          if (sigText && sigText.indexOf('暂无实时信号') === -1) {
            chunks.push('实时信号流：' + sigText.slice(0, 600));
          }
          break;
        }
      }
    } catch (e) {}
    return chunks.join('\n\n');
  }

  // ---- State ----
  var state = {
    railCollapsed: false,
    openPanel: null, // 'ai' | 'sources' | null
    symbol: window.__YIWAN_CURRENT_SYMBOL__ || 'sh600519',
    watchlist: [],
    snapshots: {},
    wlSearchQuery: '',
    wlSearchResults: [],
    wlSearching: false,
    wlHint: '',
    aiConfig: { baseUrl: 'https://api.deepseek.com/v1', apiKey: '', hasApiKey: false, model: 'deepseek-chat', temperature: 0.3 },
    aiSessions: [],
    activeSessionId: '',
    aiMessages: [],
    streaming: false,
    showAiConfig: false,
    sources: [],
    testSymbol: 'sh600519',
    sourceNotice: '',
    sourceNoticeErr: false,
    aiNotice: '',
    aiNoticeErr: false,
    topRightOffset: 340
  };

  var hostEl = null;
  var shadow = null;
  var searchTimer = null;

  var AI_PRESETS = [
    { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    { label: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
    { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    { label: '本地 Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' }
  ];

  var AI_QUICK_CHIPS = [
    { label: '📊 综合深度诊断', prompt: '请结合当前实时五档盘口、分时走势、K线统计与页面策略状态，从趋势结构、量价配合、关键支撑阻力位及风险点四个维度给出深度诊断。' },
    { label: '🔥 盘口主力意图', prompt: '请重点分析当前买五/卖五挂单结构、委比失衡与盘口承接力度，判断是否存在托压单或主力试盘迹象。' },
    { label: '⚙️ 策略信号解读', prompt: '请结合当前已启用的量化策略配置与实时信号，评估当前信号的有效性以及参数是否需要微调。' },
    { label: '🛡️ 支撑阻力与风控', prompt: '请基于日内高低点与近期 K 线区间，给出清晰的关键支撑位、压力位与短线风控注意事项。' }
  ];

  var CUSTOM_TEMPLATES = {
    json: {
      name: '通用 JSON 行情源',
      urlTemplate: 'https://push2.eastmoney.com/api/qt/stock/get?secid=1.{code}&fields=f43,f44,f45,f46,f47,f48,f58,f60',
      parserType: 'json',
      delimiter: ',',
      encoding: 'utf-8',
      priceScale: 0.01,
      mapping: { name: 'data.f58', price: 'data.f43', preClose: 'data.f60', open: 'data.f46', high: 'data.f44', low: 'data.f45', volume: 'data.f47', amount: 'data.f48' },
      headers: { Referer: 'https://quote.eastmoney.com/' }
    },
    splitter: {
      name: '通用分隔符行情源',
      urlTemplate: 'https://qt.gtimg.cn/q={symbol}',
      parserType: 'splitter',
      delimiter: '~',
      encoding: 'gbk',
      priceScale: 1,
      mapping: { name: 1, price: 3, preClose: 4, open: 5, volume: 6, high: 33, low: 34, amount: 37 },
      headers: {}
    }
  };

  function injectHostLayoutStyle() {
    var styleId = 'yiwan-layout-shift-style';
    var styleEl = document.getElementById(styleId);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    var railW = state.railCollapsed ? 36 : 204;
    styleEl.textContent = [
      'html, body { overflow: hidden !important; width: 100vw !important; height: 100vh !important; }',
      '#root {',
      '  position: fixed !important; top: 0 !important; bottom: 0 !important; right: 0 !important;',
      '  left: ' + railW + 'px !important;',
      '  width: calc(100vw - ' + railW + 'px) !important;',
      '  max-width: calc(100vw - ' + railW + 'px) !important;',
      '  height: 100vh !important;',
      '  padding-left: 0 !important;',
      '  overflow: hidden !important;',
      '  box-sizing: border-box !important;',
      '  transition: left 0.16s ease, width 0.16s ease;',
      '}',
      '#root .w-screen { width: 100% !important; max-width: 100% !important; }',
      '#root .h-screen { height: 100% !important; }',
      /* 隐藏原版策略栏里重复的股票搜索框，仅保留最左侧自选股栏搜索框（仍保留 DOM 供一键切换联动） */
      'div:has(> [data-tour="add-stock"]) {',
      '  position: fixed !important; left: -9999px !important; top: -9999px !important;',
      '  width: 1px !important; height: 1px !important; overflow: hidden !important;',
      '  opacity: 0 !important; padding: 0 !important; margin: 0 !important;',
      '}',
      'div:has(> [data-tour="add-stock"]) + div { padding-top: 12px !important; }'
    ].join('\n');
  }

  function computeTopbarPosition() {
    var floatingBtn = document.querySelector('[data-tour="floating-monitor"]');
    if (floatingBtn) {
      var rect = floatingBtn.getBoundingClientRect();
      if (rect.width > 0 && rect.left > 240) {
        state.topRightOffset = Math.max(12, Math.round(window.innerWidth - rect.left + 10));
        return;
      }
    }
    state.topRightOffset = 340;
  }

  // ---- Switch active stock in original React UI ----
  function setNativeInputValue(input, value) {
    var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function findMonitorCardBySymbol(sym) {
    var lower = String(sym || '').toLowerCase();
    var allDivs = document.querySelectorAll('#root div');
    var best = null;
    for (var i = 0; i < allDivs.length; i++) {
      var el = allDivs[i];
      if (el.closest && el.closest('#yiwan-studio-host')) continue;
      if (el.children.length === 0) continue;
      var txt = (el.textContent || '').toLowerCase();
      if (txt.indexOf(lower) !== -1 && txt.length < 90 && el.className && String(el.className).indexOf('cursor-pointer') !== -1) {
        best = el;
        break;
      }
    }
    return best;
  }

  function switchMainStock(symbol) {
    var sym = String(symbol || '').trim().toLowerCase();
    if (!sym) return;
    state.symbol = sym;
    window.__YIWAN_CURRENT_SYMBOL__ = sym;
    state.wlHint = '';
    renderWatchlistOnly();

    // 1. 若已在原版「监控列表」中，直接点击对应卡片瞬间切换
    var existingCard = findMonitorCardBySymbol(sym);
    if (existingCard) {
      existingCard.click();
      return;
    }

    // 2. 否则通过原版左侧搜索框添加到监控池并切换
    var addWrap = document.querySelector('[data-tour="add-stock"]');
    if (!addWrap) {
      state.wlHint = '未找到主界面监控池输入框';
      renderWatchlistOnly();
      return;
    }
    var inp = addWrap.querySelector('input');
    var addBtn = addWrap.querySelector('button');
    if (!inp || !addBtn) return;
    if (inp.disabled) {
      state.wlHint = '监控运行中，请先暂停监控后再切入新标的';
      renderWatchlistOnly();
      return;
    }

    setNativeInputValue(inp, sym);
    window.setTimeout(function () {
      addBtn.click();
      window.setTimeout(function () {
        var newCard = findMonitorCardBySymbol(sym);
        if (newCard) newCard.click();
      }, 260);
    }, 80);
  }

  function buildStyles() {
    var railW = state.railCollapsed ? 36 : 204;
    return `
      :host { all: initial; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif; }
      * { box-sizing: border-box; }
      .up { color: #fb7185; }
      .dn { color: #34d399; }
      .flat { color: #94a3b8; }

      /* 左侧独立自选股列 */
      .wl-rail {
        position: fixed; top: 0; left: 0; bottom: 0; width: ${railW}px;
        background: #0a101d; border-right: 1px solid #1e293b; color: #e2e8f0;
        z-index: 2147483635; display: flex; flex-direction: column;
        transition: width 0.16s ease; overflow: hidden;
      }
      .wl-hd {
        height: 44px; padding: 0 10px; border-bottom: 1px solid #1e293b;
        display: flex; align-items: center; justify-content: space-between; gap: 6px;
        background: #0d1526; flex-shrink: 0;
      }
      .wl-title { font-size: 12px; font-weight: 700; color: #f8fafc; white-space: nowrap; display: flex; align-items: center; gap: 5px; }
      .wl-cnt { font-size: 10px; padding: 1px 5px; border-radius: 999px; background: #1e293b; color: #7dd3fc; }
      .wl-toggle {
        cursor: pointer; border: 1px solid #334155; background: #1e293b; color: #cbd5e1;
        border-radius: 5px; width: 22px; height: 22px; display: flex; align-items: center; justify-content: center;
        font-size: 12px; flex-shrink: 0;
      }
      .wl-toggle:hover { background: #334155; color: #fff; }
      .wl-collapsed-label {
        writing-mode: vertical-rl; text-orientation: upright; margin: 16px auto;
        font-size: 12px; letter-spacing: 3px; color: #94a3b8; cursor: pointer;
      }
      .wl-collapsed-label:hover { color: #38bdf8; }
      .wl-search-wrap { padding: 8px; border-bottom: 1px solid #1e293b; position: relative; flex-shrink: 0; }
      .wl-search-inp {
        width: 100%; background: #020617; border: 1px solid #334155; color: #f1f5f9;
        border-radius: 6px; padding: 5px 8px; font-size: 11px; outline: none;
      }
      .wl-search-inp:focus { border-color: #38bdf8; }
      .wl-dropdown {
        position: absolute; left: 8px; right: 8px; top: 38px; max-height: 220px; overflow-y: auto;
        background: #0f172a; border: 1px solid #334155; border-radius: 7px; z-index: 50;
        box-shadow: 0 12px 24px rgba(0,0,0,0.65);
      }
      .wl-drop-item {
        width: 100%; text-align: left; background: transparent; border: none; border-bottom: 1px solid #1e293b;
        color: #e2e8f0; padding: 6px 8px; font-size: 11px; cursor: pointer;
        display: flex; align-items: center; justify-content: space-between;
      }
      .wl-drop-item:hover { background: #1e293b; }
      .wl-hint { padding: 5px 8px; font-size: 11px; color: #fbbf24; background: rgba(245,158,11,0.12); border-bottom: 1px solid rgba(245,158,11,0.25); }
      .wl-list { flex: 1; overflow-y: auto; padding: 4px 0; }
      .wl-item {
        padding: 7px 10px; cursor: pointer; border-left: 2px solid transparent;
        display: flex; align-items: center; justify-content: space-between; gap: 4px;
        transition: background 0.12s;
      }
      .wl-item:hover { background: rgba(30, 41, 59, 0.7); }
      .wl-item.active { background: rgba(14, 165, 233, 0.14); border-left-color: #38bdf8; }
      .wl-item-left { min-width: 0; flex: 1; }
      .wl-name { font-size: 12px; font-weight: 600; color: #f1f5f9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .wl-code { font-size: 10px; font-family: ui-monospace, Consolas, monospace; color: #64748b; }
      .wl-item-right { text-align: right; flex-shrink: 0; font-family: ui-monospace, Consolas, monospace; }
      .wl-price { font-size: 12px; font-weight: 700; }
      .wl-pct { font-size: 10px; }
      .wl-actions { display: none; gap: 3px; flex-shrink: 0; }
      .wl-item:hover .wl-actions { display: flex; }
      .wl-item:hover .wl-item-right { display: none; }
      .wl-mini-btn {
        cursor: pointer; border: 1px solid #334155; background: #0f172a; color: #cbd5e1;
        border-radius: 4px; padding: 2px 5px; font-size: 10px;
      }
      .wl-mini-btn:hover { background: #0284c7; color: #fff; border-color: #38bdf8; }
      .wl-mini-btn.del:hover { background: #be123c; border-color: #fb7185; }

      /* 顶栏快捷入口（替代原版打赏作者位置，零遮挡） */
      .topbar-pill {
        position: fixed; top: 6px; right: ${state.topRightOffset}px;
        z-index: 2147483638; display: flex; align-items: center; gap: 6px;
      }
      .top-btn {
        cursor: pointer; border: 1px solid rgba(56, 189, 248, 0.3);
        background: rgba(15, 23, 42, 0.9); color: #cbd5e1;
        border-radius: 6px; padding: 3px 9px; font-size: 11px; font-weight: 600;
        display: inline-flex; align-items: center; gap: 4px; transition: all 0.15s;
      }
      .top-btn:hover { background: rgba(14, 165, 233, 0.22); border-color: #38bdf8; color: #f8fafc; }
      .top-btn.active { background: #0ea5e9; border-color: #38bdf8; color: #020617; }
      .top-src-tag { font-size: 10px; color: #7dd3fc; opacity: 0.9; }

      /* 侧滑抽屉 */
      .backdrop { position: fixed; inset: 0; background: rgba(2, 6, 23, 0.55); z-index: 2147483641; }
      .drawer {
        position: fixed; top: 0; right: 0; bottom: 0; width: min(700px, 94vw);
        background: #0b1120; color: #e2e8f0; border-left: 1px solid #1e293b;
        z-index: 2147483642; display: flex; flex-direction: column; box-shadow: -12px 0 40px rgba(0,0,0,0.65);
      }
      .drawer-hd {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        padding: 12px 16px; border-bottom: 1px solid #1e293b; background: #0f172a;
      }
      .drawer-title { font-size: 14px; font-weight: 700; color: #f8fafc; display: flex; align-items: center; gap: 8px; }
      .drawer-body { flex: 1; overflow-y: auto; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
      .btn {
        cursor: pointer; border: 1px solid #334155; background: #1e293b; color: #e2e8f0;
        border-radius: 7px; padding: 5px 10px; font-size: 12px; font-weight: 500;
      }
      .btn:hover { background: #334155; }
      .btn.primary { background: #0ea5e9; border-color: #38bdf8; color: #020617; font-weight: 700; }
      .btn.primary:hover { background: #38bdf8; }
      .btn.danger { border-color: rgba(244, 63, 94, 0.45); color: #fda4af; }
      .btn.danger:hover { background: rgba(244, 63, 94, 0.2); }
      .btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .inp, .sel, .ta {
        width: 100%; background: #020617; border: 1px solid #334155; color: #f1f5f9;
        border-radius: 7px; padding: 6px 10px; font-size: 12px; outline: none;
      }
      .inp:focus, .sel:focus, .ta:focus { border-color: #38bdf8; }
      .ta { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; resize: vertical; }
      .card { background: #0f172a; border: 1px solid #1e293b; border-radius: 10px; padding: 12px; }
      .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; }
      .row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
      .between { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .muted { font-size: 11px; color: #94a3b8; }
      .tag { font-size: 10px; padding: 2px 6px; border-radius: 4px; background: #1e293b; color: #cbd5e1; }
      .tag.sky { background: rgba(14,165,233,0.2); color: #7dd3fc; }
      .notice { font-size: 12px; padding: 8px 10px; border-radius: 7px; border: 1px solid rgba(16,185,129,0.4); background: rgba(16,185,129,0.12); color: #6ee7b7; }
      .notice.err { border-color: rgba(244,63,94,0.45); background: rgba(244,63,94,0.12); color: #fda4af; }
      .chat-box { flex: 1; min-height: 220px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding: 4px 0; }
      .msg { max-width: 92%; padding: 10px 13px; border-radius: 10px; font-size: 13px; line-height: 1.6; word-break: break-word; }
      .msg.user { align-self: flex-end; background: rgba(14,165,233,0.2); color: #e0f2fe; border: 1px solid rgba(56,189,248,0.3); white-space: pre-wrap; }
      .msg.assistant { align-self: flex-start; background: #0f172a; color: #e2e8f0; border: 1px solid #1e293b; }
      .md-h1, .md-h2, .md-h3, .md-h4 { font-weight: 700; color: #7dd3fc; margin: 8px 0 4px; }
      .md-h1 { font-size: 15px; } .md-h2 { font-size: 14px; } .md-h3, .md-h4 { font-size: 13px; }
      .md-p { margin: 2px 0; }
      .md-sp { height: 6px; }
      .md-ul { margin: 4px 0 6px 18px; padding: 0; }
      .md-ul li { margin: 2px 0; }
      .md-code { font-family: ui-monospace, Consolas, monospace; background: #1e293b; padding: 1px 5px; border-radius: 4px; font-size: 12px; color: #bae6fd; }
      .chip {
        cursor: pointer; font-size: 11px; padding: 4px 9px; border-radius: 999px;
        background: #1e293b; border: 1px solid #334155; color: #cbd5e1;
      }
      .chip:hover { border-color: #38bdf8; color: #7dd3fc; }
      .ctx-det { font-size: 11px; color: #94a3b8; margin-top: 4px; max-width: 92%; }
      .ctx-det pre { background: #020617; border: 1px solid #1e293b; padding: 8px; border-radius: 6px; white-space: pre-wrap; font-size: 11px; color: #cbd5e1; }
      .sess-bar { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; }
      .sess-pill {
        cursor: pointer; white-space: nowrap; font-size: 11px; padding: 4px 9px; border-radius: 999px;
        background: #1e293b; color: #cbd5e1; border: 1px solid transparent; display: inline-flex; align-items: center; gap: 6px;
      }
      .sess-pill.active { background: rgba(14,165,233,0.2); border-color: #38bdf8; color: #e0f2fe; }
    `;
  }

  function currentDefaultSourceName() {
    var def = state.sources.find(function (s) { return s.isDefaultRealtime; });
    return def ? def.name.replace('（内置）', '').replace('（内置模板）', '') : '腾讯行情';
  }

  async function refreshBackendState() {
    try {
      var st = await apiReq('/api/state');
      if (st) {
        if (Array.isArray(st.watchlist)) state.watchlist = st.watchlist;
        if (st.aiConfig) state.aiConfig = st.aiConfig;
        if (Array.isArray(st.sources)) state.sources = st.sources;
      }
      var sess = await apiReq('/api/ai/sessions');
      if (sess && Array.isArray(sess.items)) state.aiSessions = sess.items;
    } catch (e) {}
    render();
    pollWatchlistQuotes();
  }

  async function pollWatchlistQuotes() {
    if (!state.watchlist.length) return;
    try {
      var res = await apiReq('/api/market/snapshots', {
        method: 'POST',
        body: JSON.stringify({ symbols: state.watchlist.map(function (w) { return w.symbol; }) })
      });
      if (res && Array.isArray(res.items)) {
        var map = Object.assign({}, state.snapshots);
        for (var i = 0; i < res.items.length; i++) {
          map[res.items[i].symbol] = res.items[i];
        }
        state.snapshots = map;
        renderWatchlistOnly();
      }
    } catch (e) {}
  }

  async function addWatchlistItem(item) {
    var exists = state.watchlist.some(function (w) { return w.symbol === item.symbol; });
    if (!exists) {
      var next = state.watchlist.concat([{ symbol: item.symbol, name: item.name || item.symbol }]);
      var res = await apiReq('/api/watchlist', { method: 'PUT', body: JSON.stringify({ items: next }) });
      if (res && Array.isArray(res.items)) state.watchlist = res.items;
    }
    state.wlSearchQuery = '';
    state.wlSearchResults = [];
    renderWatchlistOnly();
    switchMainStock(item.symbol);
    pollWatchlistQuotes();
  }

  async function removeWatchlistItem(symbol) {
    var next = state.watchlist.filter(function (w) { return w.symbol !== symbol; });
    var res = await apiReq('/api/watchlist', { method: 'PUT', body: JSON.stringify({ items: next }) });
    if (res && Array.isArray(res.items)) state.watchlist = res.items;
    renderWatchlistOnly();
  }

  async function openPanel(kind, overrideSymbol) {
    state.openPanel = kind;
    state.symbol = overrideSymbol || window.__YIWAN_CURRENT_SYMBOL__ || state.symbol || 'sh600519';
    render();
    await refreshBackendState();
  }

  function closePanel() {
    state.openPanel = null;
    render();
  }

  async function sendAiMessage(questionText) {
    var q = String(questionText || '').trim();
    if (!q || state.streaming) return;
    state.streaming = true;
    state.aiNotice = '';
    state.aiNoticeErr = false;

    var userMsg = { id: 'u-' + Date.now(), role: 'user', content: q, contextSummary: '' };
    var botMsg = { id: 'a-' + Date.now(), role: 'assistant', content: '' };
    state.aiMessages = state.aiMessages.concat([userMsg, botMsg]);
    render();

    try {
      var extraContext = collectPageStrategyContext();
      var resp = await fetch('/api/ai/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: state.activeSessionId || undefined,
          symbol: state.symbol,
          question: q,
          includeMarketContext: true,
          extraContext: extraContext
        })
      });
      if (!resp.ok) {
        var errTxt = await resp.text();
        var msg = 'HTTP ' + resp.status;
        try { var j = JSON.parse(errTxt); if (j.error) msg = j.error; } catch (e) {}
        throw new Error(msg);
      }
      var reader = resp.body.getReader();
      var decoder = new TextDecoder('utf-8');
      var buf = '';
      while (true) {
        var r = await reader.read();
        if (r.done) break;
        buf += decoder.decode(r.value, { stream: true });
        var blocks = buf.split('\n\n');
        buf = blocks.pop() || '';
        for (var i = 0; i < blocks.length; i++) {
          var ev = 'message';
          var dataStr = '';
          var lines = blocks[i].split('\n');
          for (var k = 0; k < lines.length; k++) {
            if (lines[k].indexOf('event:') === 0) ev = lines[k].slice(6).trim();
            else if (lines[k].indexOf('data:') === 0) dataStr += lines[k].slice(5).trim();
          }
          if (!dataStr) continue;
          try {
            var payload = JSON.parse(dataStr);
            if (ev === 'meta') {
              state.activeSessionId = payload.sessionId || state.activeSessionId;
              userMsg.contextSummary = payload.contextSummary || '';
              render();
            } else if (ev === 'delta') {
              botMsg.content += String(payload.content || '');
              updateBotHtml(botMsg.id, botMsg.content);
            } else if (ev === 'error') {
              state.aiNotice = String(payload.error || 'AI 返回异常');
              state.aiNoticeErr = true;
              render();
            } else if (ev === 'done') {
              await refreshBackendState();
            }
          } catch (e) {}
        }
      }
    } catch (err) {
      state.aiNotice = err instanceof Error ? err.message : String(err);
      state.aiNoticeErr = true;
    } finally {
      state.streaming = false;
      render();
    }
  }

  function updateBotHtml(msgId, content) {
    if (!shadow) return;
    var el = shadow.querySelector('[data-msg-id="' + msgId + '"]');
    if (el) {
      el.innerHTML = content ? renderMarkdown(content) : '正在生成研判…';
      var box = shadow.querySelector('#yiwan-chat-box');
      if (box) box.scrollTop = box.scrollHeight;
    }
  }

  function renderWatchlistItemsHtml() {
    if (!state.watchlist.length) {
      return '<div class="muted" style="text-align:center;padding:24px 10px;">暂无自选股<br/>在上方搜索添加</div>';
    }
    return state.watchlist.map(function (w) {
      var snap = state.snapshots[w.symbol];
      var price = snap ? Number(snap.price) : null;
      var pre = snap ? Number(snap.preClose) : 0;
      var pct = (price !== null && pre > 0) ? ((price - pre) / pre) * 100 : null;
      var cls = pct === null ? 'flat' : (pct > 0 ? 'up' : (pct < 0 ? 'dn' : 'flat'));
      var active = String(state.symbol).toLowerCase() === String(w.symbol).toLowerCase() ? ' active' : '';
      return (
        '<div class="wl-item' + active + '" data-wl-sym="' + escHtml(w.symbol) + '">' +
          '<div class="wl-item-left">' +
            '<div class="wl-name">' + escHtml((snap && snap.name) || w.name) + '</div>' +
            '<div class="wl-code">' + escHtml(w.symbol) + '</div>' +
          '</div>' +
          '<div class="wl-item-right">' +
            '<div class="wl-price ' + cls + '">' + (price !== null ? price.toFixed(2) : '--') + '</div>' +
            '<div class="wl-pct ' + cls + '">' + (pct !== null ? ((pct >= 0 ? '+' : '') + pct.toFixed(2) + '%') : '--') + '</div>' +
          '</div>' +
          '<div class="wl-actions">' +
            '<button class="wl-mini-btn" data-wl-ai="' + escHtml(w.symbol) + '" title="AI 分析">AI</button>' +
            '<button class="wl-mini-btn del" data-wl-del="' + escHtml(w.symbol) + '" title="移除">×</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function renderWatchlistOnly() {
    if (!shadow) return;
    var listEl = shadow.querySelector('#yiwan-wl-list');
    var cntEl = shadow.querySelector('#yiwan-wl-cnt');
    var hintEl = shadow.querySelector('#yiwan-wl-hint');
    var dropEl = shadow.querySelector('#yiwan-wl-drop');
    if (cntEl) cntEl.textContent = String(state.watchlist.length);
    if (hintEl) {
      hintEl.style.display = state.wlHint ? 'block' : 'none';
      hintEl.textContent = state.wlHint;
    }
    if (dropEl) {
      if (state.wlSearchResults.length > 0) {
        dropEl.style.display = 'block';
        dropEl.innerHTML = state.wlSearchResults.map(function (it) {
          return (
            '<button class="wl-drop-item" data-add-sym="' + escHtml(it.symbol) + '" data-add-name="' + escHtml(it.name) + '">' +
              '<span><b>' + escHtml(it.name) + '</b> <span class="wl-code">' + escHtml(it.symbol) + '</span></span>' +
              '<span style="color:#38bdf8;font-weight:700;">+</span>' +
            '</button>'
          );
        }).join('');
        bindWatchlistDropdown();
      } else {
        dropEl.style.display = 'none';
        dropEl.innerHTML = '';
      }
    }
    if (listEl) {
      listEl.innerHTML = renderWatchlistItemsHtml();
      bindWatchlistRowEvents();
    }
  }

  function renderWatchlistRail() {
    if (state.railCollapsed) {
      return (
        '<aside class="wl-rail">' +
          '<div class="wl-hd" style="justify-content:center;padding:0;">' +
            '<button class="wl-toggle" id="wl-toggle" title="展开自选股">»</button>' +
          '</div>' +
          '<div class="wl-collapsed-label" id="wl-expand-label">自选股列表</div>' +
        '</aside>'
      );
    }
    return (
      '<aside class="wl-rail">' +
        '<div class="wl-hd">' +
          '<div class="wl-title">⭐ 自选股 <span class="wl-cnt" id="yiwan-wl-cnt">' + state.watchlist.length + '</span></div>' +
          '<button class="wl-toggle" id="wl-toggle" title="收起自选股">«</button>' +
        '</div>' +
        '<div class="wl-search-wrap">' +
          '<input class="wl-search-inp" id="yiwan-wl-search" placeholder="+ 搜代码/简称加入自选" value="' + escHtml(state.wlSearchQuery) + '" />' +
          '<div class="wl-dropdown" id="yiwan-wl-drop" style="display:none;"></div>' +
        '</div>' +
        '<div class="wl-hint" id="yiwan-wl-hint" style="display:' + (state.wlHint ? 'block' : 'none') + ';">' + escHtml(state.wlHint) + '</div>' +
        '<div class="wl-list" id="yiwan-wl-list">' + renderWatchlistItemsHtml() + '</div>' +
      '</aside>'
    );
  }

  function renderAiDrawer() {
    var presetBtns = AI_PRESETS.map(function (p, idx) {
      return '<button class="btn" data-ai-preset="' + idx + '">' + escHtml(p.label) + '</button>';
    }).join('');

    var quickChips = AI_QUICK_CHIPS.map(function (c, idx) {
      return '<button class="chip" type="button" data-ai-chip="' + idx + '"' + (state.streaming ? ' disabled' : '') + '>' + escHtml(c.label) + '</button>';
    }).join('');

    var sessHtml = state.aiSessions.map(function (s) {
      var active = s.id === state.activeSessionId ? ' active' : '';
      return (
        '<span class="sess-pill' + active + '" data-sess-id="' + escHtml(s.id) + '">' +
        '<span>' + escHtml(s.title) + '</span>' +
        '<span data-del-sess="' + escHtml(s.id) + '" title="删除" style="color:#fda4af;font-weight:700;">×</span>' +
        '</span>'
      );
    }).join('');

    var msgsHtml = state.aiMessages.length === 0
      ? '<div class="card muted" style="text-align:center;padding:24px 16px;">已自动关联 <b style="color:#7dd3fc">' + escHtml(state.symbol) + '</b> 的实时五档、分时/K 线以及当前页面策略与信号流。<br/>点击下方任意场景芯片或直接输入问题开始分析。</div>'
      : state.aiMessages.map(function (m) {
          var bodyHtml = m.role === 'assistant'
            ? (m.content ? renderMarkdown(m.content) : (state.streaming ? '正在生成研判…' : ''))
            : escHtml(m.content);
          var ctx = m.contextSummary
            ? '<details class="ctx-det"><summary style="cursor:pointer">查看附带的行情与策略上下文快照</summary><pre>' + escHtml(m.contextSummary) + '</pre></details>'
            : '';
          return '<div class="msg ' + escHtml(m.role) + '" data-msg-id="' + escHtml(m.id) + '">' + bodyHtml + '</div>' + ctx;
        }).join('');

    var cfgBlock = state.showAiConfig ? (
      '<div class="card" style="display:flex;flex-direction:column;gap:8px;">' +
        '<div class="row"><span class="muted">快捷预设：</span>' + presetBtns + '</div>' +
        '<div class="grid2">' +
          '<input class="inp" id="yiwan-ai-url" placeholder="Base URL（OpenAI 兼容）" value="' + escHtml(state.aiConfig.baseUrl || '') + '" />' +
          '<input class="inp" id="yiwan-ai-model" placeholder="模型名称（如 deepseek-chat）" value="' + escHtml(state.aiConfig.model || '') + '" />' +
        '</div>' +
        '<div class="grid2">' +
          '<input class="inp" id="yiwan-ai-key" type="password" placeholder="' + (state.aiConfig.hasApiKey ? '已配置 API Key（留空不改）' : '输入 API Key（本地 Ollama 可留空）') + '" value="' + escHtml(state.aiConfig.apiKey || '') + '" />' +
          '<input class="inp" id="yiwan-ai-temp" type="number" step="0.1" min="0" max="2" placeholder="温度" value="' + escHtml(state.aiConfig.temperature) + '" />' +
        '</div>' +
        '<div class="between">' +
          '<span class="muted">兼容 DeepSeek / 通义千问 / 硅基流动 / OpenAI / 本地 Ollama</span>' +
          '<div class="row">' +
            '<button class="btn" id="yiwan-ai-test">测试连通</button>' +
            '<button class="btn primary" id="yiwan-ai-save">保存配置</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    ) : '';

    var noticeHtml = state.aiNotice
      ? '<div class="notice' + (state.aiNoticeErr ? ' err' : '') + '">' + escHtml(state.aiNotice) + '</div>'
      : '';

    return (
      '<div class="drawer-hd">' +
        '<div class="drawer-title">✨ 亿万光联 · AI 深度分析 <span class="tag sky">' + escHtml(state.aiConfig.model || '未配置') + '</span></div>' +
        '<div class="row">' +
          '<button class="btn" id="yiwan-ai-toggle-cfg">' + (state.showAiConfig ? '收起模型配置' : '模型配置') + '</button>' +
          '<button class="btn" id="yiwan-close">关闭</button>' +
        '</div>' +
      '</div>' +
      '<div class="drawer-body">' +
        cfgBlock +
        noticeHtml +
        '<div class="between">' +
          '<div class="row">' +
            '<span class="muted">当前分析标的：</span>' +
            '<input class="inp" id="yiwan-ai-sym" style="width:115px;font-family:monospace;" value="' + escHtml(state.symbol) + '" />' +
            '<button class="btn primary" id="yiwan-ai-diag"' + (state.streaming ? ' disabled' : '') + '>一键深度诊断</button>' +
          '</div>' +
          '<button class="btn" id="yiwan-ai-new">+ 新对话</button>' +
        '</div>' +
        (sessHtml ? '<div class="sess-bar">' + sessHtml + '</div>' : '') +
        '<div class="chat-box" id="yiwan-chat-box">' + msgsHtml + '</div>' +
        '<div class="row">' + quickChips + '</div>' +
        '<form id="yiwan-ai-form" class="row" style="padding-top:6px;border-top:1px solid #1e293b;">' +
          '<input class="inp" id="yiwan-ai-input" style="flex:1" placeholder="输入分析问题或继续追问…"' + (state.streaming ? ' disabled' : '') + ' />' +
          '<button class="btn primary" type="submit"' + (state.streaming ? ' disabled' : '') + '>发送</button>' +
        '</form>' +
      '</div>'
    );
  }

  function renderSourcesDrawer() {
    var noticeHtml = state.sourceNotice
      ? '<div class="notice' + (state.sourceNoticeErr ? ' err' : '') + '">' + escHtml(state.sourceNotice) + '</div>'
      : '';

    var cardsHtml = state.sources.map(function (s) {
      var mairuiExtra = s.id === 'mairui'
        ? '<div class="row" style="margin-top:8px;">' +
            '<input class="inp" id="yiwan-mairui-key" type="password" style="flex:1" placeholder="' + (s.hasToken ? '已配置 Licence（留空不改）' : '输入麦蕊智数 Licence') + '" value="' + escHtml(s.token || '') + '" />' +
            '<button class="btn" data-save-mairui="1">保存 Licence</button>' +
          '</div>'
        : '';
      var delBtn = s.kind === 'custom'
        ? '<button class="btn danger" data-del-src="' + escHtml(s.id) + '">删除</button>'
        : '';
      return (
        '<div class="card">' +
          '<div class="between">' +
            '<div class="row">' +
              '<b style="font-size:13px;color:#f8fafc;">' + escHtml(s.name) + '</b>' +
              '<span class="tag">' + (s.kind === 'builtin' ? '内置' : '自定义') + '</span>' +
              (s.isDefaultRealtime ? '<span class="tag sky">默认实时源</span>' : '') +
              (s.isDefaultHistory ? '<span class="tag sky">默认K线源</span>' : '') +
            '</div>' +
            delBtn +
          '</div>' +
          '<div class="muted" style="margin-top:4px;">' + escHtml(s.description || s.urlTemplate) + '</div>' +
          mairuiExtra +
          '<div class="row" style="margin-top:8px;">' +
            '<button class="btn" data-test-src="' + escHtml(s.id) + '">在线试跑</button>' +
            (!s.isDefaultRealtime ? '<button class="btn primary" data-def-rt="' + escHtml(s.id) + '">设为默认实时源</button>' : '') +
            ((s.adapter === 'tencent' || s.adapter === 'eastmoney' || s.adapter === 'mairui') && !s.isDefaultHistory
              ? '<button class="btn" data-def-hist="' + escHtml(s.id) + '">设为默认K线源</button>' : '') +
          '</div>' +
        '</div>'
      );
    }).join('');

    return (
      '<div class="drawer-hd">' +
        '<div class="drawer-title">🔌 亿万光联 · 数据源管理</div>' +
        '<div class="row">' +
          '<span class="muted">试跑代码：</span>' +
          '<input class="inp" id="yiwan-src-testsym" style="width:96px;font-family:monospace;" value="' + escHtml(state.testSymbol) + '" />' +
          '<button class="btn" id="yiwan-close">关闭</button>' +
        '</div>' +
      '</div>' +
      '<div class="drawer-body">' +
        noticeHtml +
        '<div class="muted">切换默认源后，左侧自选股、监控列表、五档盘口与策略引擎自动生效（主源异常时自动降级）。</div>' +
        cardsHtml +
        '<form class="card" id="yiwan-custom-src-form" style="display:flex;flex-direction:column;gap:8px;">' +
          '<div class="between">' +
            '<b style="font-size:13px;color:#7dd3fc;">+ 添加自定义数据接口</b>' +
            '<div class="row">' +
              '<button class="btn" type="button" data-tpl="json">填充 JSON 模板</button>' +
              '<button class="btn" type="button" data-tpl="splitter">填充 分隔符模板</button>' +
            '</div>' +
          '</div>' +
          '<div class="grid2">' +
            '<input class="inp" id="cs-name" required placeholder="接口名称（如：第三方行情接口）" />' +
            '<select class="sel" id="cs-parser"><option value="json">JSON 点路径解析</option><option value="splitter">分隔符切分解析</option></select>' +
          '</div>' +
          '<input class="inp" id="cs-url" required placeholder="URL 模板，支持 {symbol} {market} {code} {token}" />' +
          '<div class="grid3">' +
            '<input class="inp" id="cs-delim" value="," placeholder="分隔符（如 , 或 ~）" />' +
            '<input class="inp" id="cs-enc" value="utf-8" placeholder="编码 utf-8 / gbk" />' +
            '<input class="inp" id="cs-scale" type="number" step="any" value="1" placeholder="价格缩放因子" />' +
          '</div>' +
          '<input class="inp" id="cs-token" type="password" placeholder="可选 Token / Licence（替换 {token}）" />' +
          '<div class="grid2">' +
            '<div><div class="muted" style="margin-bottom:4px;">字段映射 JSON</div><textarea class="ta" id="cs-map" rows="4">' + escHtml(JSON.stringify(CUSTOM_TEMPLATES.json.mapping, null, 2)) + '</textarea></div>' +
            '<div><div class="muted" style="margin-bottom:4px;">自定义请求头 JSON</div><textarea class="ta" id="cs-hdr" rows="4">{}</textarea></div>' +
          '</div>' +
          '<div class="row" style="justify-content:flex-end;">' +
            '<button class="btn" type="button" id="cs-test">试跑解析</button>' +
            '<button class="btn primary" type="submit">保存自定义源</button>' +
          '</div>' +
        '</form>' +
      '</div>'
    );
  }

  function render() {
    if (!shadow) return;
    computeTopbarPosition();
    injectHostLayoutStyle();

    var topbarHtml = (
      '<div class="topbar-pill">' +
        '<button class="top-btn' + (state.openPanel === 'ai' ? ' active' : '') + '" id="top-ai">✨ AI 深度分析</button>' +
        '<button class="top-btn' + (state.openPanel === 'sources' ? ' active' : '') + '" id="top-sources">🔌 数据源 <span class="top-src-tag">(' + escHtml(currentDefaultSourceName()) + ')</span></button>' +
      '</div>'
    );

    var drawerHtml = state.openPanel
      ? '<div class="backdrop" id="yiwan-backdrop"></div><div class="drawer">' +
          (state.openPanel === 'ai' ? renderAiDrawer() : renderSourcesDrawer()) +
        '</div>'
      : '';

    shadow.innerHTML = '<style>' + buildStyles() + '</style>' + renderWatchlistRail() + topbarHtml + drawerHtml;
    bindEvents();
    var box = shadow.querySelector('#yiwan-chat-box');
    if (box) box.scrollTop = box.scrollHeight;
  }

  function bindWatchlistDropdown() {
    shadow.querySelectorAll('[data-add-sym]').forEach(function (btn) {
      btn.onclick = function () {
        addWatchlistItem({
          symbol: btn.getAttribute('data-add-sym'),
          name: btn.getAttribute('data-add-name')
        });
      };
    });
  }

  function bindWatchlistRowEvents() {
    shadow.querySelectorAll('[data-wl-sym]').forEach(function (row) {
      row.onclick = function (e) {
        if (e.target && e.target.closest && e.target.closest('.wl-actions')) return;
        switchMainStock(row.getAttribute('data-wl-sym'));
      };
    });
    shadow.querySelectorAll('[data-wl-ai]').forEach(function (btn) {
      btn.onclick = function (e) {
        e.stopPropagation();
        var sym = btn.getAttribute('data-wl-ai');
        switchMainStock(sym);
        openPanel('ai', sym);
      };
    });
    shadow.querySelectorAll('[data-wl-del]').forEach(function (btn) {
      btn.onclick = function (e) {
        e.stopPropagation();
        removeWatchlistItem(btn.getAttribute('data-wl-del'));
      };
    });
  }

  function readCustomSourceForm() {
    return {
      name: shadow.querySelector('#cs-name').value.trim(),
      urlTemplate: shadow.querySelector('#cs-url').value.trim(),
      parserType: shadow.querySelector('#cs-parser').value,
      delimiter: shadow.querySelector('#cs-delim').value || ',',
      encoding: shadow.querySelector('#cs-enc').value.trim() || 'utf-8',
      priceScale: Number(shadow.querySelector('#cs-scale').value) || 1,
      token: shadow.querySelector('#cs-token').value.trim(),
      fieldMapping: JSON.parse(shadow.querySelector('#cs-map').value || '{}'),
      headers: JSON.parse(shadow.querySelector('#cs-hdr').value || '{}'),
      enabled: true
    };
  }

  function bindEvents() {
    var toggleWl = shadow.querySelector('#wl-toggle');
    var expandLbl = shadow.querySelector('#wl-expand-label');
    if (toggleWl) toggleWl.onclick = function () {
      state.railCollapsed = !state.railCollapsed;
      render();
      window.setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 190);
    };
    if (expandLbl) expandLbl.onclick = function () {
      state.railCollapsed = false;
      render();
      window.setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 190);
    };

    var wlSearch = shadow.querySelector('#yiwan-wl-search');
    if (wlSearch) {
      wlSearch.oninput = function () {
        var q = wlSearch.value.trim();
        state.wlSearchQuery = q;
        if (searchTimer) window.clearTimeout(searchTimer);
        if (!q) {
          state.wlSearchResults = [];
          renderWatchlistOnly();
          return;
        }
        searchTimer = window.setTimeout(async function () {
          try {
            var res = await apiReq('/api/market/search?q=' + encodeURIComponent(q));
            state.wlSearchResults = (res && res.items) ? res.items.slice(0, 10) : [];
          } catch (e) {
            state.wlSearchResults = [];
          }
          renderWatchlistOnly();
        }, 240);
      };
    }

    bindWatchlistRowEvents();

    var topAi = shadow.querySelector('#top-ai');
    var topSrc = shadow.querySelector('#top-sources');
    if (topAi) topAi.onclick = function () { state.openPanel === 'ai' ? closePanel() : openPanel('ai'); };
    if (topSrc) topSrc.onclick = function () { state.openPanel === 'sources' ? closePanel() : openPanel('sources'); };

    var closeBtn = shadow.querySelector('#yiwan-close');
    var backdrop = shadow.querySelector('#yiwan-backdrop');
    if (closeBtn) closeBtn.onclick = closePanel;
    if (backdrop) backdrop.onclick = closePanel;

    if (state.openPanel === 'ai') {
      var toggleCfg = shadow.querySelector('#yiwan-ai-toggle-cfg');
      if (toggleCfg) toggleCfg.onclick = function () { state.showAiConfig = !state.showAiConfig; render(); };

      var symInp = shadow.querySelector('#yiwan-ai-sym');
      if (symInp) symInp.oninput = function () { state.symbol = symInp.value.trim(); };

      var diagBtn = shadow.querySelector('#yiwan-ai-diag');
      if (diagBtn) diagBtn.onclick = function () { sendAiMessage(AI_QUICK_CHIPS[0].prompt); };

      shadow.querySelectorAll('[data-ai-chip]').forEach(function (btn) {
        btn.onclick = function () {
          var item = AI_QUICK_CHIPS[Number(btn.getAttribute('data-ai-chip'))];
          if (item) sendAiMessage(item.prompt);
        };
      });

      var newBtn = shadow.querySelector('#yiwan-ai-new');
      if (newBtn) newBtn.onclick = function () {
        state.activeSessionId = '';
        state.aiMessages = [];
        state.aiNotice = '';
        render();
      };

      var form = shadow.querySelector('#yiwan-ai-form');
      if (form) form.onsubmit = function (e) {
        e.preventDefault();
        var inp = shadow.querySelector('#yiwan-ai-input');
        if (inp && inp.value.trim()) sendAiMessage(inp.value);
      };

      shadow.querySelectorAll('[data-ai-preset]').forEach(function (btn) {
        btn.onclick = function () {
          var p = AI_PRESETS[Number(btn.getAttribute('data-ai-preset'))];
          if (p) {
            shadow.querySelector('#yiwan-ai-url').value = p.baseUrl;
            shadow.querySelector('#yiwan-ai-model').value = p.model;
          }
        };
      });

      var saveAiBtn = shadow.querySelector('#yiwan-ai-save');
      if (saveAiBtn) saveAiBtn.onclick = async function () {
        try {
          var res = await apiReq('/api/ai/config', {
            method: 'PUT',
            body: JSON.stringify({
              baseUrl: shadow.querySelector('#yiwan-ai-url').value.trim(),
              model: shadow.querySelector('#yiwan-ai-model').value.trim(),
              apiKey: shadow.querySelector('#yiwan-ai-key').value.trim(),
              temperature: Number(shadow.querySelector('#yiwan-ai-temp').value) || 0.3
            })
          });
          if (res && res.aiConfig) state.aiConfig = res.aiConfig;
          state.aiNotice = 'AI 模型配置已保存';
          state.aiNoticeErr = false;
        } catch (err) {
          state.aiNotice = err.message;
          state.aiNoticeErr = true;
        }
        render();
      };

      var testAiBtn = shadow.querySelector('#yiwan-ai-test');
      if (testAiBtn) testAiBtn.onclick = async function () {
        try {
          var res = await apiReq('/api/ai/test', {
            method: 'POST',
            body: JSON.stringify({
              baseUrl: shadow.querySelector('#yiwan-ai-url').value.trim(),
              model: shadow.querySelector('#yiwan-ai-model').value.trim(),
              apiKey: shadow.querySelector('#yiwan-ai-key').value.trim()
            })
          });
          state.aiNotice = '连通成功（' + res.latencyMs + 'ms）：' + res.reply;
          state.aiNoticeErr = false;
        } catch (err) {
          state.aiNotice = '连通测试失败：' + err.message;
          state.aiNoticeErr = true;
        }
        render();
      };

      shadow.querySelectorAll('[data-sess-id]').forEach(function (el) {
        el.onclick = async function (e) {
          if (e.target && e.target.getAttribute && e.target.getAttribute('data-del-sess')) return;
          var sid = el.getAttribute('data-sess-id');
          try {
            var res = await apiReq('/api/ai/sessions/' + encodeURIComponent(sid));
            state.activeSessionId = sid;
            state.symbol = res.session.symbol;
            state.aiMessages = res.messages || [];
            render();
          } catch (err) {}
        };
      });

      shadow.querySelectorAll('[data-del-sess]').forEach(function (el) {
        el.onclick = async function (e) {
          e.stopPropagation();
          var sid = el.getAttribute('data-del-sess');
          await apiReq('/api/ai/sessions/' + encodeURIComponent(sid), { method: 'DELETE' });
          if (state.activeSessionId === sid) {
            state.activeSessionId = '';
            state.aiMessages = [];
          }
          await refreshBackendState();
        };
      });
    }

    if (state.openPanel === 'sources') {
      var tsInp = shadow.querySelector('#yiwan-src-testsym');
      if (tsInp) tsInp.oninput = function () { state.testSymbol = tsInp.value.trim() || 'sh600519'; };

      shadow.querySelectorAll('[data-tpl]').forEach(function (btn) {
        btn.onclick = function () {
          var t = CUSTOM_TEMPLATES[btn.getAttribute('data-tpl')];
          if (!t) return;
          shadow.querySelector('#cs-name').value = t.name;
          shadow.querySelector('#cs-url').value = t.urlTemplate;
          shadow.querySelector('#cs-parser').value = t.parserType;
          shadow.querySelector('#cs-delim').value = t.delimiter;
          shadow.querySelector('#cs-enc').value = t.encoding;
          shadow.querySelector('#cs-scale').value = String(t.priceScale);
          shadow.querySelector('#cs-map').value = JSON.stringify(t.mapping, null, 2);
          shadow.querySelector('#cs-hdr').value = JSON.stringify(t.headers, null, 2);
        };
      });

      var saveMr = shadow.querySelector('[data-save-mairui]');
      if (saveMr) saveMr.onclick = async function () {
        try {
          var tok = shadow.querySelector('#yiwan-mairui-key').value.trim();
          await apiReq('/api/sources/mairui', {
            method: 'PUT',
            body: JSON.stringify({ token: tok, enabled: Boolean(tok) })
          });
          state.sourceNotice = '麦蕊智数 Licence 已保存';
          state.sourceNoticeErr = false;
          await refreshBackendState();
        } catch (err) {
          state.sourceNotice = err.message;
          state.sourceNoticeErr = true;
          render();
        }
      };

      shadow.querySelectorAll('[data-def-rt]').forEach(function (btn) {
        btn.onclick = async function () {
          var sid = btn.getAttribute('data-def-rt');
          try {
            await apiReq('/api/sources/' + encodeURIComponent(sid), {
              method: 'PUT',
              body: JSON.stringify({ isDefaultRealtime: true, enabled: true })
            });
            state.sourceNotice = '默认实时行情源已切换';
            state.sourceNoticeErr = false;
            await refreshBackendState();
          } catch (err) {
            state.sourceNotice = err.message;
            state.sourceNoticeErr = true;
            render();
          }
        };
      });

      shadow.querySelectorAll('[data-def-hist]').forEach(function (btn) {
        btn.onclick = async function () {
          var sid = btn.getAttribute('data-def-hist');
          try {
            await apiReq('/api/sources/' + encodeURIComponent(sid), {
              method: 'PUT',
              body: JSON.stringify({ isDefaultHistory: true, enabled: true })
            });
            state.sourceNotice = '默认 K 线/分时数据源已切换';
            state.sourceNoticeErr = false;
            await refreshBackendState();
          } catch (err) {
            state.sourceNotice = err.message;
            state.sourceNoticeErr = true;
            render();
          }
        };
      });

      shadow.querySelectorAll('[data-test-src]').forEach(function (btn) {
        btn.onclick = async function () {
          var sid = btn.getAttribute('data-test-src');
          var src = state.sources.find(function (s) { return s.id === sid; });
          if (!src) return;
          var payload = Object.assign({}, src);
          if (sid === 'mairui') {
            var mrInp = shadow.querySelector('#yiwan-mairui-key');
            if (mrInp && mrInp.value.trim()) payload.token = mrInp.value.trim();
          }
          try {
            var res = await apiReq('/api/sources/test', {
              method: 'POST',
              body: JSON.stringify({ source: payload, symbol: state.testSymbol })
            });
            state.sourceNotice = '测试通过（' + res.latencyMs + 'ms）：' + res.snapshot.name + ' 最新价 ' + Number(res.snapshot.price).toFixed(2);
            state.sourceNoticeErr = false;
          } catch (err) {
            state.sourceNotice = '试跑失败：' + err.message;
            state.sourceNoticeErr = true;
          }
          render();
        };
      });

      shadow.querySelectorAll('[data-del-src]').forEach(function (btn) {
        btn.onclick = async function () {
          var sid = btn.getAttribute('data-del-src');
          try {
            await apiReq('/api/sources/' + encodeURIComponent(sid), { method: 'DELETE' });
            state.sourceNotice = '自定义数据源已删除';
            state.sourceNoticeErr = false;
            await refreshBackendState();
          } catch (err) {
            state.sourceNotice = err.message;
            state.sourceNoticeErr = true;
            render();
          }
        };
      });

      var csTest = shadow.querySelector('#cs-test');
      if (csTest) csTest.onclick = async function () {
        try {
          var payload = readCustomSourceForm();
          var res = await apiReq('/api/sources/test', {
            method: 'POST',
            body: JSON.stringify({ source: payload, symbol: state.testSymbol })
          });
          state.sourceNotice = '自定义源试跑成功（' + res.latencyMs + 'ms）：' + res.snapshot.name + ' 价格 ' + Number(res.snapshot.price).toFixed(2);
          state.sourceNoticeErr = false;
        } catch (err) {
          state.sourceNotice = '试跑失败：' + err.message;
          state.sourceNoticeErr = true;
        }
        render();
      };

      var csForm = shadow.querySelector('#yiwan-custom-src-form');
      if (csForm) csForm.onsubmit = async function (e) {
        e.preventDefault();
        try {
          var payload = readCustomSourceForm();
          await apiReq('/api/sources', { method: 'POST', body: JSON.stringify(payload) });
          state.sourceNotice = '自定义数据源已保存';
          state.sourceNoticeErr = false;
          await refreshBackendState();
        } catch (err) {
          state.sourceNotice = '保存失败：' + err.message;
          state.sourceNoticeErr = true;
          render();
        }
      };
    }
  }

  var brandObserver = new MutationObserver(function (mutations) {
    enforceTitle();
    hideLegacyButtons(document.body);
    for (var i = 0; i < mutations.length; i++) {
      var m = mutations[i];
      if (m.type === 'characterData') {
        scrubBrandNode(m.target);
      } else if (m.addedNodes) {
        for (var j = 0; j < m.addedNodes.length; j++) {
          scrubBrandNode(m.addedNodes[j]);
        }
      }
    }
  });

  function mount() {
    enforceTitle();
    scrubBrandNode(document.body);
    hideLegacyButtons(document.body);
    brandObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true
    });

    window.addEventListener('yiwan:symbol-changed', function (e) {
      if (e.detail && e.detail.symbol) {
        state.symbol = e.detail.symbol;
        renderWatchlistOnly();
      }
    });

    window.addEventListener('resize', function () {
      computeTopbarPosition();
      var pill = shadow && shadow.querySelector('.topbar-pill');
      if (pill) pill.style.right = state.topRightOffset + 'px';
    });

    hostEl = document.createElement('div');
    hostEl.id = 'yiwan-studio-host';
    document.body.appendChild(hostEl);
    shadow = hostEl.attachShadow({ mode: 'open' });
    render();
    refreshBackendState();

    // 首次延迟校准顶栏按钮位置（待原版 React 渲染完顶栏按钮后）
    window.setTimeout(function () {
      computeTopbarPosition();
      var pill = shadow && shadow.querySelector('.topbar-pill');
      if (pill) pill.style.right = state.topRightOffset + 'px';
    }, 800);

    window.setInterval(pollWatchlistQuotes, 3000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();

/**
 * 简工 DevKit — 极简直达控制器（智能粘贴识别、⌘K 命令面板、快捷键与主题）
 */
(function () {
  'use strict';

  const { TOOLS, CATEGORIES } = window.DevKitData;
  const appEl = document.getElementById('app');
  const navEl = document.getElementById('sidebarNav');
  const workspace = document.getElementById('workspace');
  const pinBtn = document.getElementById('pinBtn');
  const themeBtn = document.getElementById('themeBtn');
  const toastEl = document.getElementById('toast');
  const cmdMask = document.getElementById('cmdMask');
  const cmdInput = document.getElementById('cmdInput');
  const cmdList = document.getElementById('cmdList');

  const isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
  document.getElementById('cmdHint').textContent = isMac ? '⌘K' : 'Ctrl K';

  let activeId = 'json';
  let cleanupFns = [];
  let copyProvider = () => '';
  let pendingInput = null;
  let toastTimer = null;
  let cmdItems = [];
  let cmdIdx = 0;

  const readArr = (k) => {
    try { const v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v : []; }
    catch (_) { return []; }
  };
  const writeArr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

  let pinned = readArr('devkit-pinned');

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1700);
  }

  async function copy(text, label) {
    if (!text) { toast('暂无可复制内容'); return; }
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    toast(label || '已复制');
  }

  /* Smart Content Detector: paste anything and jump straight to the right tool */
  function detectContent(raw) {
    const s = raw.trim();
    if (!s) return null;
    if (/^eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(s)) {
      return { toolId: 'jwt', title: '识别为 JWT Token', desc: '立即打开并解析 Header 与 Payload' };
    }
    if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('[') && s.endsWith(']'))) {
      try { JSON.parse(s); return { toolId: 'json', title: '识别为合法 JSON', desc: '立即打开并语法高亮格式化' }; }
      catch (_) {}
    }
    if (/^\d{10}$/.test(s) || /^\d{13}$/.test(s)) {
      const n = Number(s);
      const ms = s.length === 13 ? n : n * 1000;
      const d = new Date(ms);
      if (!isNaN(d.getTime())) {
        return { toolId: 'timestamp', title: `识别为时间戳 (${d.toLocaleString('zh-CN', { hour12: false })})`, desc: '打开时间戳转换器查看更多时区' };
      }
    }
    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s)) {
      return { toolId: 'color', title: `识别为颜色值 ${s.toUpperCase()}`, desc: '打开颜色转换并检查 WCAG 对比度' };
    }
    if (/^[0-9a-fA-F]{32}$/.test(s)) {
      return { toolId: 'hash', title: '识别为 32 位 MD5 摘要', desc: '打开哈希工具进行校验比对' };
    }
    if (s.includes('?') && s.includes('=') && !s.includes(' ')) {
      return { toolId: 'url', title: '识别为带参数 URL', desc: '打开 URL 工具拆解 Query 参数' };
    }
    if (/^(\*|\d+|\*\/\d+)(\s+(\*|\d+|\*\/\d+|[\d,\-\/]+)){4}$/.test(s)) {
      return { toolId: 'cron', title: '识别为 Crontab 表达式', desc: '打开 Crontab 解析未来执行时间' };
    }
    return null;
  }

  /* Theme */
  const SUN = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/></svg>';
  const MOON = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
  const syncTheme = () => {
    themeBtn.innerHTML = document.documentElement.getAttribute('data-theme') === 'dark' ? SUN : MOON;
  };
  const toggleTheme = () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('devkit-theme', next); } catch (_) {}
    syncTheme();
  };
  themeBtn.addEventListener('click', toggleTheme);
  syncTheme();

  /* Sidebar */
  const toggleSidebar = () => {
    if (window.innerWidth <= 900) appEl.classList.toggle('mobile-open');
    else appEl.classList.toggle('sidebar-collapsed');
  };
  document.getElementById('toggleSidebarBtn').addEventListener('click', toggleSidebar);
  document.getElementById('drawerMask').addEventListener('click', () => appEl.classList.remove('mobile-open'));

  function togglePin(id) {
    pinned = pinned.includes(id) ? pinned.filter((x) => x !== id) : [id, ...pinned];
    writeArr('devkit-pinned', pinned);
    renderSidebar();
    syncPinBtn();
    toast(pinned.includes(id) ? '已置顶到侧边栏' : '已取消置顶');
  }

  function syncPinBtn() {
    const on = pinned.includes(activeId);
    pinBtn.classList.toggle('active', on);
    pinBtn.querySelector('polygon').setAttribute('fill', on ? 'currentColor' : 'none');
  }
  pinBtn.addEventListener('click', () => togglePin(activeId));

  function navRow(t) {
    const isP = pinned.includes(t.id);
    return `
      <button type="button" class="nav-item ${t.id === activeId ? 'active' : ''}" data-id="${t.id}">
        <span class="nav-icon">${t.icon}</span>
        <span class="nav-name">${t.name}</span>
        <span class="nav-pin ${isP ? 'pinned' : ''}" data-pin="${t.id}" title="${isP ? '取消置顶' : '置顶'}">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="${isP ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.9"><polygon points="12 2.5 14.95 8.48 21.55 9.44 16.77 14.09 17.9 20.66 12 17.56 6.1 20.66 7.23 14.09 2.45 9.44 9.05 8.48 12 2.5"/></svg>
        </span>
      </button>
    `;
  }

  function renderSidebar() {
    const chunks = [];
    const pinList = pinned.map((id) => TOOLS.find((t) => t.id === id)).filter(Boolean);
    if (pinList.length) chunks.push(`<div class="nav-section"><div class="nav-heading">置顶</div>${pinList.map(navRow).join('')}</div>`);
    CATEGORIES.forEach((cat) => {
      const list = TOOLS.filter((t) => t.category === cat.id);
      chunks.push(`<div class="nav-section"><div class="nav-heading">${cat.name}</div>${list.map(navRow).join('')}</div>`);
    });
    navEl.innerHTML = chunks.join('');
    navEl.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', (e) => {
      if (e.target.closest('.nav-pin')) return;
      openTool(b.dataset.id);
    }));
    navEl.querySelectorAll('.nav-pin').forEach((p) => p.addEventListener('click', (e) => {
      e.stopPropagation(); togglePin(p.dataset.pin);
    }));
  }

  function cleanup() {
    while (cleanupFns.length) {
      try { cleanupFns.pop()(); } catch (_) {}
    }
    copyProvider = () => '';
  }

  function mountTool(id, inputData) {
    cleanup();
    const tool = TOOLS.find((t) => t.id === id) || TOOLS[0];
    activeId = tool.id;
    document.title = `${tool.name} · 简工 DevKit`;
    try { localStorage.setItem('devkit-last', tool.id); } catch (_) {}
    syncPinBtn();
    renderSidebar();
    workspace.innerHTML = '';
    workspace.classList.remove('view-enter');
    void workspace.offsetWidth;
    workspace.classList.add('view-enter');
    tool.render(workspace, {
      toast,
      copy,
      initialInput: inputData || null,
      openTool: (nextId, val) => openTool(nextId, val),
      setCopyProvider: (fn) => { copyProvider = fn; },
      onCleanup: (fn) => cleanupFns.push(fn)
    });
    document.getElementById('mainScroll').scrollTop = 0;
    appEl.classList.remove('mobile-open');
  }

  function openTool(id, inputData) {
    const hash = `#/${id}`;
    if (location.hash === hash) {
      mountTool(id, inputData);
    } else {
      pendingInput = inputData !== undefined ? inputData : null;
      location.hash = hash;
    }
  }

  function onHash() {
    const id = location.hash.replace(/^#\/?/, '').trim();
    let last = 'json';
    try { last = localStorage.getItem('devkit-last') || 'json'; } catch (_) {}
    const target = TOOLS.some((t) => t.id === id) ? id : last;
    const data = pendingInput;
    pendingInput = null;
    mountTool(target, data);
  }

  window.addEventListener('hashchange', onHash);
  document.getElementById('brandLink').addEventListener('click', (e) => {
    e.preventDefault();
    openTool('json');
  });

  /* Smart Command Palette */
  function openCmd() {
    cmdMask.classList.add('open');
    cmdInput.value = '';
    cmdIdx = 0;
    renderCmd();
    setTimeout(() => cmdInput.focus(), 10);
  }
  function closeCmd() { cmdMask.classList.remove('open'); }

  function renderCmd() {
    const q = cmdInput.value;
    const ql = q.trim().toLowerCase();
    const detected = detectContent(q);
    const items = [];
    if (detected) {
      const tool = TOOLS.find((t) => t.id === detected.toolId);
      items.push({
        isDetect: true,
        toolId: detected.toolId,
        payload: q.trim(),
        name: detected.title,
        desc: detected.desc,
        icon: tool.icon
      });
    }
    const filtered = ql
      ? TOOLS.filter((t) => t.name.toLowerCase().includes(ql) || t.desc.toLowerCase().includes(ql) || t.keywords.some((k) => k.includes(ql)))
      : TOOLS;
    filtered.forEach((t) => items.push({ toolId: t.id, name: t.name, desc: t.desc, icon: t.icon }));
    if (!ql || '主题深色浅色darklighttheme'.includes(ql)) {
      items.push({ action: 'theme', name: '切换深浅色主题', desc: '立即在浅色与深色模式间切换', icon: MOON });
    }
    cmdItems = items;
    if (cmdIdx >= cmdItems.length) cmdIdx = 0;
    if (!cmdItems.length) { cmdList.innerHTML = '<div class="empty-state">未找到匹配的工具</div>'; return; }
    cmdList.innerHTML = cmdItems.map((it, i) => `
      <button type="button" class="cmd-row ${it.isDetect ? 'detect' : ''} ${i === cmdIdx ? 'selected' : ''}" data-i="${i}">
        <span class="cmd-row-icon">${it.icon}</span>
        <span class="cmd-row-body">
          <div class="cmd-row-title">${it.name}</div>
          <div class="cmd-row-desc">${it.desc}</div>
        </span>
      </button>`).join('');
    cmdList.querySelectorAll('.cmd-row').forEach((r) => {
      r.addEventListener('click', () => runCmd(cmdItems[Number(r.dataset.i)]));
      r.addEventListener('mouseenter', () => {
        cmdIdx = Number(r.dataset.i);
        cmdList.querySelectorAll('.cmd-row').forEach((x, k) => x.classList.toggle('selected', k === cmdIdx));
      });
    });
  }

  function runCmd(item) {
    if (!item) return;
    closeCmd();
    if (item.action === 'theme') toggleTheme();
    else openTool(item.toolId, item.payload);
  }

  document.getElementById('openCmdBtn').addEventListener('click', openCmd);
  cmdMask.addEventListener('click', (e) => { if (e.target === cmdMask) closeCmd(); });
  cmdInput.addEventListener('input', () => { cmdIdx = 0; renderCmd(); });
  cmdInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault(); cmdIdx = (cmdIdx + 1) % Math.max(1, cmdItems.length); renderCmd();
      cmdList.querySelector('.cmd-row.selected')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault(); cmdIdx = (cmdIdx - 1 + Math.max(1, cmdItems.length)) % Math.max(1, cmdItems.length); renderCmd();
      cmdList.querySelector('.cmd-row.selected')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') { e.preventDefault(); runCmd(cmdItems[cmdIdx]); }
    else if (e.key === 'Escape') closeCmd();
  });

  /* Global Keyboard Shortcuts */
  document.addEventListener('keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      cmdMask.classList.contains('open') ? closeCmd() : openCmd();
    } else if (mod && e.key === '/') {
      e.preventDefault();
      toggleSidebar();
    } else if (mod && e.shiftKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      copy(copyProvider(), '已快捷复制当前结果');
    } else if (mod && /^[1-9]$/.test(e.key) && !cmdMask.classList.contains('open')) {
      const target = TOOLS[Number(e.key) - 1];
      if (target) { e.preventDefault(); openTool(target.id); }
    } else if (e.key === 'Escape' && cmdMask.classList.contains('open')) {
      closeCmd();
    }
  });

  /* Global Smart Paste when focus isn't inside an input */
  document.addEventListener('paste', (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || cmdMask.classList.contains('open')) return;
    const text = e.clipboardData && e.clipboardData.getData('text/plain');
    if (!text) return;
    const det = detectContent(text);
    if (det) {
      e.preventDefault();
      openTool(det.toolId, text.trim());
      toast(det.title);
    }
  });

  onHash();
})();

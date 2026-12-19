/**
 * 简工 DevKit — 14 个零依赖纯本地开发者工具
 */
(function (global) {
  'use strict';

  const esc = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const byteLen = (s) => {
    try { return new TextEncoder().encode(s).length; }
    catch (_) { return unescape(encodeURIComponent(s)).length; }
  };

  function formatBytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }

  function highlightJson(jsonStr) {
    return esc(jsonStr).replace(
      /(&quot;(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\&]|&(?!quot;))*&quot;(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
      (m) => {
        let cls = 'syn-num';
        if (/^&quot;/.test(m)) cls = /:$/.test(m) ? 'syn-key' : 'syn-str';
        else if (/true|false/.test(m)) cls = 'syn-bool';
        else if (/null/.test(m)) cls = 'syn-null';
        return `<span class="${cls}">${m}</span>`;
      }
    );
  }

  function locateJsonError(raw, err) {
    const msg = err.message || String(err);
    const posMatch = msg.match(/position\s+(\d+)/i);
    if (posMatch) {
      const before = raw.slice(0, parseInt(posMatch[1], 10));
      const lines = before.split('\n');
      return `第 ${lines.length} 行，第 ${lines[lines.length - 1].length + 1} 列：${msg}`;
    }
    return msg;
  }

  function countJsonStats(val) {
    let keys = 0, depth = 0;
    const walk = (node, d) => {
      if (d > depth) depth = d;
      if (Array.isArray(node)) node.forEach((x) => walk(x, d + 1));
      else if (node && typeof node === 'object') {
        const ks = Object.keys(node);
        keys += ks.length;
        ks.forEach((k) => walk(node[k], d + 1));
      }
    };
    walk(val, 0);
    return { keys, depth };
  }

  const pad2 = (n) => String(n).padStart(2, '0');

  function formatDateInZone(ms, tz) {
    const d = new Date(ms);
    if (isNaN(d.getTime())) return '无效时间';
    try {
      return new Intl.DateTimeFormat('sv-SE', {
        timeZone: tz === 'local' ? undefined : tz,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hour12: false
      }).format(d);
    } catch (_) {
      return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
    }
  }

  function relativeTime(ms) {
    const diff = Math.round((ms - Date.now()) / 1000);
    const abs = Math.abs(diff);
    if (abs < 5) return '刚刚';
    const suf = diff > 0 ? '后' : '前';
    if (abs < 60) return `${abs} 秒${suf}`;
    if (abs < 3600) return `${Math.floor(abs / 60)} 分钟${suf}`;
    if (abs < 86400) return `${Math.floor(abs / 3600)} 小时${suf}`;
    if (abs < 2592000) return `${Math.floor(abs / 86400)} 天${suf}`;
    if (abs < 31536000) return `${Math.floor(abs / 2592000)} 个月${suf}`;
    return `${(abs / 31536000).toFixed(1)} 年${suf}`;
  }

  function utf8ToBase64(str) {
    const bytes = global.DevCrypto.utf8ToBytes(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    const clean = b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
    return decodeURIComponent(escape(bin));
  }

  function computeLineDiff(aText, bText) {
    const a = aText === '' ? [] : aText.split('\n');
    const b = bText === '' ? [] : bText.split('\n');
    const m = a.length, n = b.length;
    if (m * n > 250000) {
      const out = [];
      for (let i = 0; i < Math.max(m, n); i++) {
        if (a[i] === b[i]) out.push({ type: 'eq', text: a[i], lnA: i + 1 });
        else {
          if (i < m) out.push({ type: 'del', text: a[i], lnA: i + 1 });
          if (i < n) out.push({ type: 'add', text: b[i], lnB: i + 1 });
        }
      }
      return out;
    }
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const out = [];
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) { out.push({ type: 'eq', text: a[i], lnA: i + 1, lnB: j + 1 }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ type: 'del', text: a[i], lnA: i + 1 }); i++; }
      else { out.push({ type: 'add', text: b[j], lnB: j + 1 }); j++; }
    }
    while (i < m) { out.push({ type: 'del', text: a[i], lnA: i + 1 }); i++; }
    while (j < n) { out.push({ type: 'add', text: b[j], lnB: j + 1 }); j++; }
    return out;
  }

  function hexToRgb(hex) {
    let h = hex.replace('#', '').trim();
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    const num = parseInt(h, 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function rgbToHex(r, g, b) {
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    return '#' + [r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function hslToRgb(h, s, l) {
    h = (((h % 360) + 360) % 360) / 360;
    s = Math.max(0, Math.min(100, s)) / 100;
    l = Math.max(0, Math.min(100, l)) / 100;
    if (s === 0) { const v = Math.round(l * 255); return { r: v, g: v, b: v }; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = (t) => {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return { r: Math.round(f(h + 1 / 3) * 255), g: Math.round(f(h) * 255), b: Math.round(f(h - 1 / 3) * 255) };
  }

  function relLum(r, g, b) {
    const ch = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
  }

  function contrastRatio(rgb1, rgb2) {
    const l1 = relLum(rgb1.r, rgb1.g, rgb1.b);
    const l2 = relLum(rgb2.r, rgb2.g, rgb2.b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function parseBigIntRadix(str, radix) {
    const clean = str.trim().replace(/^0[xXbBoO]/, '').replace(/[_\s]/g, '');
    if (!clean) return null;
    const neg = clean.startsWith('-');
    const body = neg ? clean.slice(1) : clean;
    if (!body) return null;
    const re = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^[0-9]+$/, 16: /^[0-9a-fA-F]+$/ };
    if (!re[radix].test(body)) return undefined;
    let res = 0n;
    const r = BigInt(radix);
    for (const ch of body.toLowerCase()) res = res * r + BigInt(parseInt(ch, radix));
    return neg ? -res : res;
  }

  function bindDrop(paneEl, onText, onFile) {
    ['dragenter', 'dragover'].forEach((ev) => paneEl.addEventListener(ev, (e) => {
      e.preventDefault(); paneEl.classList.add('dragover');
    }));
    ['dragleave', 'drop'].forEach((ev) => paneEl.addEventListener(ev, (e) => {
      e.preventDefault(); paneEl.classList.remove('dragover');
    }));
    paneEl.addEventListener('drop', (e) => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      if (onFile) { onFile(f); return; }
      const reader = new FileReader();
      reader.onload = () => onText(String(reader.result || ''), f);
      reader.readAsText(f);
    });
  }

  /* Simple 5-field cron matcher */
  function parseCronField(expr, min, max) {
    const set = new Set();
    const parts = expr.split(',');
    for (const part of parts) {
      const m = part.match(/^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/);
      if (!m) return null;
      let start = min, end = max;
      if (m[1] !== '*') {
        if (m[1].includes('-')) {
          const [a, b] = m[1].split('-').map(Number);
          if (a < min || b > max || a > b) return null;
          start = a; end = b;
        } else {
          const v = Number(m[1]);
          if (v < min || v > max) return null;
          start = v; end = m[2] ? max : v;
        }
      }
      const step = m[2] ? Number(m[2]) : 1;
      if (step <= 0) return null;
      for (let i = start; i <= end; i += step) set.add(i);
    }
    return set;
  }

  function nextCronRuns(expr, count) {
    const fields = expr.trim().split(/\s+/);
    if (fields.length !== 5) return { error: '请输入标准 5 段 Crontab 表达式（分 时 日 月 周）' };
    const mins = parseCronField(fields[0], 0, 59);
    const hrs = parseCronField(fields[1], 0, 23);
    const doms = parseCronField(fields[2], 1, 31);
    const mons = parseCronField(fields[3], 1, 12);
    const rawDows = parseCronField(fields[4], 0, 7);
    if (!mins || !hrs || !doms || !mons || !rawDows) return { error: '表达式字段超出范围或语法不支持' };
    const dows = new Set();
    rawDows.forEach((v) => dows.add(v === 7 ? 0 : v));
    const domStar = fields[2] === '*';
    const dowStar = fields[4] === '*';

    const results = [];
    const cur = new Date();
    const maxYear = cur.getFullYear() + 10;
    cur.setSeconds(0, 0);
    cur.setMinutes(cur.getMinutes() + 1);

    while (cur.getFullYear() <= maxYear && results.length < count) {
      if (!mons.has(cur.getMonth() + 1)) {
        cur.setMonth(cur.getMonth() + 1, 1);
        cur.setHours(0, 0, 0, 0);
        continue;
      }
      const domMatch = doms.has(cur.getDate());
      const dowMatch = dows.has(cur.getDay());
      const dayOk = (!domStar && !dowStar) ? (domMatch || dowMatch) : (domMatch && dowMatch);
      if (!dayOk) {
        cur.setDate(cur.getDate() + 1);
        cur.setHours(0, 0, 0, 0);
        continue;
      }
      if (!hrs.has(cur.getHours())) {
        cur.setHours(cur.getHours() + 1, 0, 0, 0);
        continue;
      }
      if (!mins.has(cur.getMinutes())) {
        cur.setMinutes(cur.getMinutes() + 1, 0, 0);
        continue;
      }
      results.push(formatDateInZone(cur.getTime(), 'local'));
      cur.setMinutes(cur.getMinutes() + 1, 0, 0);
    }
    return { runs: results, fields };
  }

  function headHtml(title, desc, primaryBtn) {
    return `
      <div class="tool-head">
        <div class="tool-head-text">
          <h1 class="tool-title">${title}</h1>
          <p class="tool-sub">${desc}</p>
        </div>
        <div class="tool-head-actions">${primaryBtn || ''}</div>
      </div>
    `;
  }

  const ICONS = {
    braces: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1"/><path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/></svg>',
    clock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>',
    diff: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v14"/><path d="M5 10h14"/><path d="M5 21h14"/></svg>',
    hash: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/></svg>',
    code: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
    link: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
    key: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>',
    regex: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3v10"/><path d="m12.67 5.5 8.66 5"/><path d="m12.67 10.5 8.66-5"/><circle cx="7" cy="17" r="3"/></svg>',
    dice: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="16" x="4" y="4" rx="3"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="9" r="1"/><circle cx="9" cy="15" r="1"/><circle cx="15" cy="15" r="1"/></svg>',
    binary: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="6" height="8" rx="2"/><path d="M18 4v8"/><path d="M15 6l3-2"/><rect x="14" y="14" width="6" height="6" rx="2"/><path d="M7 14v6"/></svg>',
    palette: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>',
    type: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/></svg>',
    cal: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    unicode: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14"/><path d="M7 16h10"/><path d="M12 4v16"/></svg>'
  };

  const CATEGORIES = [
    { id: 'format', name: '数据与文本' },
    { id: 'encode', name: '编码与安全' },
    { id: 'dev', name: '调试与生成' }
  ];

  const TOOLS = [
    /* 1. JSON 格式化 */
    {
      id: 'json',
      name: 'JSON 格式化',
      category: 'format',
      icon: ICONS.braces,
      keywords: ['json', 'format', 'pretty', 'minify', '格式化', '校验', '压缩', '转义'],
      desc: '粘贴或拖入文件即可实时美化、校验并定位行列错误。',
      render(el, ctx) {
        let indent = 2;
        let lastOutput = '';
        el.innerHTML = `
          ${headHtml('JSON 格式化', '粘贴或拖入 JSON 文件即可实时美化、压缩与语法校验。', '<button type="button" class="btn btn-primary" id="jsonCopyBtn">复制结果</button>')}
          <div class="control-bar">
            <div class="control-group">
              <div class="seg" role="tablist" id="jsonSeg">
                <button type="button" class="active" data-indent="2">2 空格</button>
                <button type="button" data-indent="4">4 空格</button>
                <button type="button" data-indent="0">压缩</button>
              </div>
              <button type="button" class="btn-text" id="jsonSortBtn">键名排序</button>
              <button type="button" class="btn-text" id="jsonEscBtn">转义</button>
              <button type="button" class="btn-text" id="jsonUnescBtn">去转义</button>
              <button type="button" class="btn-text accent" id="jsonToB64Btn">发往 Base64</button>
            </div>
            <span class="status-msg" id="jsonStatus"></span>
          </div>
          <div id="jsonErr" class="notice-err" style="display:none;"></div>
          <div class="split">
            <section class="pane" id="jsonDropPane">
              <div class="pane-head">
                <span class="pane-label">输入</span>
                <div class="pane-actions">
                  <button type="button" class="btn-text" id="jsonSampleBtn">示例</button>
                  <button type="button" class="btn-text" id="jsonClearBtn">清空</button>
                </div>
              </div>
              <textarea class="editor" id="jsonIn" spellcheck="false" placeholder='粘贴 JSON 或直接拖入 .json 文件'></textarea>
              <div class="pane-foot"><span id="jsonInMeta">0 字符</span><span>支持拖拽文件</span></div>
            </section>
            <section class="pane">
              <div class="pane-head"><span class="pane-label">输出</span></div>
              <pre class="viewer" id="jsonOut"></pre>
              <div class="pane-foot"><span id="jsonOutMeta">等待输入</span><span id="jsonDepthMeta"></span></div>
            </section>
          </div>
        `;
        const inp = el.querySelector('#jsonIn');
        const out = el.querySelector('#jsonOut');
        const status = el.querySelector('#jsonStatus');
        const errEl = el.querySelector('#jsonErr');
        const sortObj = (v) => Array.isArray(v) ? v.map(sortObj) : (v && typeof v === 'object' ? Object.keys(v).sort().reduce((a, k) => ((a[k] = sortObj(v[k])), a), {}) : v);

        const run = (override) => {
          const raw = inp.value;
          el.querySelector('#jsonInMeta').textContent = `${raw.length} 字符 · ${formatBytes(byteLen(raw))}`;
          if (!raw.trim()) {
            out.innerHTML = ''; status.textContent = ''; status.className = 'status-msg';
            errEl.style.display = 'none'; lastOutput = '';
            el.querySelector('#jsonOutMeta').textContent = '等待输入';
            el.querySelector('#jsonDepthMeta').textContent = '';
            return;
          }
          try {
            const parsed = override !== undefined ? override : JSON.parse(raw);
            lastOutput = indent === 0 ? JSON.stringify(parsed) : JSON.stringify(parsed, null, indent);
            out.innerHTML = highlightJson(lastOutput);
            out.classList.toggle('wrap', indent === 0);
            status.textContent = '语法合法'; status.className = 'status-msg ok';
            errEl.style.display = 'none';
            const st = countJsonStats(parsed);
            el.querySelector('#jsonOutMeta').textContent = formatBytes(byteLen(lastOutput));
            el.querySelector('#jsonDepthMeta').textContent = `${st.keys} 个键 · 层级 ${st.depth}`;
          } catch (e) {
            lastOutput = '';
            status.textContent = '语法错误'; status.className = 'status-msg err';
            errEl.style.display = 'block'; errEl.textContent = locateJsonError(raw, e);
          }
        };

        ctx.setCopyProvider(() => lastOutput || inp.value);
        if (ctx.initialInput) inp.value = ctx.initialInput;
        inp.addEventListener('input', () => run());
        bindDrop(el.querySelector('#jsonDropPane'), (txt) => { inp.value = txt; run(); ctx.toast('已载入文件'); });
        el.querySelectorAll('#jsonSeg button').forEach((b) => b.addEventListener('click', () => {
          el.querySelectorAll('#jsonSeg button').forEach((x) => x.classList.remove('active'));
          b.classList.add('active'); indent = Number(b.dataset.indent); run();
        }));
        el.querySelector('#jsonCopyBtn').addEventListener('click', () => lastOutput ? ctx.copy(lastOutput, '已复制 JSON') : ctx.toast('暂无合法结果'));
        el.querySelector('#jsonSampleBtn').addEventListener('click', () => {
          inp.value = JSON.stringify({ name: '简工 DevKit', offline: true, version: '2.0', modules: ['json', 'timestamp', 'hash', 'cron'], latencyMs: 0.8, meta: null });
          run();
        });
        el.querySelector('#jsonClearBtn').addEventListener('click', () => { inp.value = ''; run(); inp.focus(); });
        el.querySelector('#jsonSortBtn').addEventListener('click', () => {
          try { run(sortObj(JSON.parse(inp.value))); ctx.toast('已按键名排序'); } catch (_) { ctx.toast('请先输入合法 JSON'); }
        });
        el.querySelector('#jsonEscBtn').addEventListener('click', () => {
          if (!inp.value) return;
          lastOutput = JSON.stringify(inp.value);
          out.textContent = lastOutput; out.classList.add('wrap');
          errEl.style.display = 'none';
          status.textContent = '已转义'; status.className = 'status-msg ok';
          el.querySelector('#jsonOutMeta').textContent = formatBytes(byteLen(lastOutput));
          el.querySelector('#jsonDepthMeta').textContent = '字符串转义';
          ctx.copy(lastOutput, '已转义并复制');
        });
        el.querySelector('#jsonUnescBtn').addEventListener('click', () => {
          try { const v = JSON.parse(inp.value); inp.value = typeof v === 'string' ? v : JSON.stringify(v, null, 2); run(); }
          catch (_) { ctx.toast('非合法的转义字符串'); }
        });
        el.querySelector('#jsonToB64Btn').addEventListener('click', () => {
          const val = lastOutput || inp.value;
          if (!val) return;
          ctx.openTool('base64', val);
        });
        run();
      }
    },

    /* 2. 时间戳转换 */
    {
      id: 'timestamp',
      name: '时间戳转换',
      category: 'format',
      icon: ICONS.clock,
      keywords: ['time', 'timestamp', 'unix', 'date', '时间', '时间戳', '日期'],
      desc: '实时 Unix 时钟，自动识别秒与毫秒并支持多时区互转。',
      render(el, ctx) {
        let tz = 'local';
        let paused = false;
        el.innerHTML = `
          ${headHtml('时间戳转换', '自动识别 10 位秒与 13 位毫秒，支持多时区与快速偏移。', '<button type="button" class="btn btn-primary" id="tsCopySec">复制当前秒级时间戳</button>')}
          <div class="clock-stage">
            <div>
              <div class="clock-big" id="tsClockSec"></div>
              <div class="clock-sub" id="tsClockHuman"></div>
            </div>
            <div class="control-group">
              <select class="select-field" id="tsTz" aria-label="选择时区">
                <option value="local">本地时区</option>
                <option value="Asia/Shanghai">北京时间 (UTC+8)</option>
                <option value="Asia/Tokyo">东京时间 (UTC+9)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">纽约时间 (ET)</option>
              </select>
              <button type="button" class="btn" id="tsCopyMs">复制毫秒</button>
              <button type="button" class="btn-text" id="tsPause">暂停</button>
            </div>
          </div>

          <div class="split" style="min-height:auto;">
            <section class="section-block">
              <h2 class="sub-heading">时间戳转日期</h2>
              <div class="row-inline">
                <input type="text" class="input-field mono" id="tsIn" style="flex:1;min-width:180px;" placeholder="输入秒或毫秒时间戳" />
                <button type="button" class="btn-text" data-off="0">此刻</button>
                <button type="button" class="btn-text" data-off="3600">+1小时</button>
                <button type="button" class="btn-text" data-off="86400">+1天</button>
              </div>
              <div class="data-list">
                <div class="data-row"><span class="data-key">识别单位</span><span class="data-val" id="tsUnit"></span></div>
                <div class="data-row"><span class="data-key">目标时区</span><span class="data-val" id="tsOutDate"></span><button type="button" class="btn-text" data-copy-id="tsOutDate">复制</button></div>
                <div class="data-row"><span class="data-key">ISO 8601</span><span class="data-val" id="tsOutIso"></span><button type="button" class="btn-text" data-copy-id="tsOutIso">复制</button></div>
                <div class="data-row"><span class="data-key">相对时间</span><span class="data-val" id="tsOutRel"></span></div>
              </div>
            </section>

            <section class="section-block">
              <h2 class="sub-heading">日期转时间戳</h2>
              <div class="row-inline">
                <input type="text" class="input-field mono" id="dtIn" style="flex:1;min-width:180px;" placeholder="2026-12-19 14:30:00" />
                <button type="button" class="btn-text" id="dtZero">今日零点</button>
              </div>
              <div class="data-list">
                <div class="data-row"><span class="data-key">秒 (10 位)</span><span class="data-val" id="dtOutSec"></span><button type="button" class="btn-text" data-copy-id="dtOutSec">复制</button></div>
                <div class="data-row"><span class="data-key">毫秒 (13 位)</span><span class="data-val" id="dtOutMs"></span><button type="button" class="btn-text" data-copy-id="dtOutMs">复制</button></div>
                <div class="data-row"><span class="data-key">UTC 时间</span><span class="data-val" id="dtOutUtc"></span></div>
                <div class="data-row"><span class="data-key">相对时间</span><span class="data-val" id="dtOutRel"></span></div>
              </div>
            </section>
          </div>
        `;
        const tsIn = el.querySelector('#tsIn');
        const dtIn = el.querySelector('#dtIn');

        const tick = () => {
          if (paused) return;
          const ms = Date.now();
          el.querySelector('#tsClockSec').textContent = Math.floor(ms / 1000);
          el.querySelector('#tsClockHuman').textContent = `${formatDateInZone(ms, tz)} · ${ms}`;
        };
        const runTs = () => {
          const clearTs = () => {
            el.querySelector('#tsUnit').textContent = '';
            el.querySelector('#tsOutDate').textContent = '';
            el.querySelector('#tsOutIso').textContent = '';
            el.querySelector('#tsOutRel').textContent = '';
          };
          const raw = tsIn.value.trim();
          const n = Number(raw);
          if (!raw || !Number.isFinite(n)) { clearTs(); return; }
          const isMs = Math.abs(n) >= 1e11;
          const ms = isMs ? n : n * 1000;
          const d = new Date(ms);
          if (isNaN(d.getTime())) { clearTs(); return; }
          el.querySelector('#tsUnit').textContent = isMs ? '毫秒 (ms)' : '秒 (s)';
          el.querySelector('#tsOutDate').textContent = formatDateInZone(ms, tz);
          el.querySelector('#tsOutIso').textContent = d.toISOString();
          el.querySelector('#tsOutRel').textContent = relativeTime(ms);
        };
        const runDt = () => {
          const clearDt = () => {
            el.querySelector('#dtOutSec').textContent = '';
            el.querySelector('#dtOutMs').textContent = '';
            el.querySelector('#dtOutUtc').textContent = '';
            el.querySelector('#dtOutRel').textContent = '';
          };
          const raw = dtIn.value.trim();
          const d = new Date(raw.includes('T') ? raw : raw.replace(/-/g, '/'));
          if (!raw || isNaN(d.getTime())) { clearDt(); return; }
          const ms = d.getTime();
          el.querySelector('#dtOutSec').textContent = Math.floor(ms / 1000);
          el.querySelector('#dtOutMs').textContent = ms;
          el.querySelector('#dtOutUtc').textContent = formatDateInZone(ms, 'UTC');
          el.querySelector('#dtOutRel').textContent = relativeTime(ms);
        };

        const initMs = Date.now();
        tsIn.value = ctx.initialInput && /^\d{9,14}$/.test(ctx.initialInput.trim()) ? ctx.initialInput.trim() : Math.floor(initMs / 1000);
        dtIn.value = formatDateInZone(initMs, 'local');
        tick(); runTs(); runDt();
        const timer = setInterval(tick, 250);
        ctx.onCleanup(() => clearInterval(timer));
        ctx.setCopyProvider(() => el.querySelector('#tsOutDate').textContent || String(Math.floor(Date.now() / 1000)));

        el.querySelector('#tsCopySec').addEventListener('click', () => ctx.copy(String(Math.floor(Date.now() / 1000)), '已复制秒级时间戳'));
        el.querySelector('#tsCopyMs').addEventListener('click', () => ctx.copy(String(Date.now()), '已复制毫秒级时间戳'));
        el.querySelector('#tsPause').addEventListener('click', (e) => { paused = !paused; e.currentTarget.textContent = paused ? '继续' : '暂停'; });
        el.querySelector('#tsTz').addEventListener('change', (e) => { tz = e.target.value; tick(); runTs(); });
        tsIn.addEventListener('input', runTs);
        dtIn.addEventListener('input', runDt);
        el.querySelectorAll('[data-off]').forEach((b) => b.addEventListener('click', () => {
          tsIn.value = Math.floor(Date.now() / 1000) + Number(b.dataset.off); runTs();
        }));
        el.querySelector('#dtZero').addEventListener('click', () => {
          const d = new Date(); d.setHours(0, 0, 0, 0);
          dtIn.value = formatDateInZone(d.getTime(), 'local'); runDt();
        });
        el.querySelectorAll('[data-copy-id]').forEach((b) => b.addEventListener('click', () => ctx.copy(el.querySelector('#' + b.dataset.copyId).textContent)));
      }
    },

    /* 3. MD5 / SHA 哈希 */
    {
      id: 'hash',
      name: 'MD5 / SHA 哈希',
      category: 'encode',
      icon: ICONS.hash,
      keywords: ['md5', 'sha1', 'sha256', 'sha512', 'hash', '哈希', '摘要', '加密'],
      desc: '纯本地实时计算 MD5、SHA-1、SHA-256，支持拖拽文本与校验比对。',
      render(el, ctx) {
        let upper = false;
        let map = {};
        let runSeq = 0;
        el.innerHTML = `
          ${headHtml('MD5 / SHA 哈希', '所有摘要均在本地即时计算，支持粘贴与校验值自动比对。')}
          <div class="control-bar">
            <div class="control-group">
              <div class="seg" id="hashSeg">
                <button type="button" class="active" data-u="0">小写</button>
                <button type="button" data-u="1">大写</button>
              </div>
              <button type="button" class="btn-text" id="hashSample">示例</button>
              <button type="button" class="btn-text" id="hashClear">清空</button>
            </div>
            <span class="status-msg" id="hashMatch"></span>
          </div>
          <section class="pane" id="hashDrop" style="flex:0 0 auto;">
            <div class="pane-head">
              <span class="pane-label">输入内容（UTF-8）</span>
              <span id="hashLen" style="font-size:var(--text-sm);color:var(--ink-3);">0 字节</span>
            </div>
            <textarea class="editor" id="hashIn" style="min-height:110px;" spellcheck="false" placeholder="输入文本或拖入文件"></textarea>
          </section>
          <div class="data-list" id="hashOut"></div>
          <input type="text" class="input-field mono" id="hashCmp" placeholder="粘贴目标哈希值进行快速比对" />
        `;
        const inp = el.querySelector('#hashIn');
        const out = el.querySelector('#hashOut');
        const cmp = el.querySelector('#hashCmp');
        const match = el.querySelector('#hashMatch');

        const check = () => {
          const t = cmp.value.trim().toLowerCase();
          if (!t) { match.textContent = ''; return; }
          const hit = Object.entries(map).find(([, v]) => v && v.toLowerCase() === t);
          match.textContent = hit ? `匹配 ${hit[0]}` : '未匹配任何结果';
          match.className = hit ? 'status-msg ok' : 'status-msg err';
        };
        const run = async () => {
          const seq = ++runSeq;
          const val = inp.value;
          el.querySelector('#hashLen').textContent = `${byteLen(val)} 字节`;
          if (!val) { map = {}; out.innerHTML = '<div class="empty-state">输入内容后自动生成摘要</div>'; check(); return; }
          const md5 = global.DevCrypto.md5(val);
          const nextMap = { 'MD5 (32 位)': md5, 'MD5 (16 位)': md5.slice(8, 24), 'SHA-1': global.DevCrypto.sha1(val), 'SHA-256': global.DevCrypto.sha256(val) };
          const s512 = await global.DevCrypto.sha512(val);
          if (seq !== runSeq) return;
          if (s512) nextMap['SHA-512'] = s512;
          map = nextMap;
          const fmt = (s) => upper ? s.toUpperCase() : s.toLowerCase();
          out.innerHTML = Object.entries(map).map(([k, v]) => `
            <div class="data-row">
              <span class="data-key">${k}</span>
              <span class="data-val">${fmt(v)}</span>
              <button type="button" class="btn-text" data-ch="${esc(fmt(v))}">复制</button>
            </div>`).join('');
          out.querySelectorAll('[data-ch]').forEach((b) => b.addEventListener('click', () => ctx.copy(b.dataset.ch)));
          check();
        };
        ctx.setCopyProvider(() => map['MD5 (32 位)'] || '');
        if (ctx.initialInput) inp.value = ctx.initialInput;
        inp.addEventListener('input', run);
        cmp.addEventListener('input', check);
        bindDrop(el.querySelector('#hashDrop'), (txt) => { inp.value = txt; run(); ctx.toast('已载入文件内容'); });
        el.querySelectorAll('#hashSeg button').forEach((b) => b.addEventListener('click', () => {
          el.querySelectorAll('#hashSeg button').forEach((x) => x.classList.remove('active'));
          b.classList.add('active'); upper = b.dataset.u === '1'; run();
        }));
        el.querySelector('#hashSample').addEventListener('click', () => { inp.value = 'hello world'; run(); });
        el.querySelector('#hashClear').addEventListener('click', () => { inp.value = ''; cmp.value = ''; run(); inp.focus(); });
        run();
      }
    },

    /* 4. Base64 编解码 */
    {
      id: 'base64',
      name: 'Base64 编解码',
      category: 'encode',
      icon: ICONS.code,
      keywords: ['base64', 'encode', 'decode', '编码', '解码', '图片', 'image'],
      desc: '支持 UTF-8 文本、URL-Safe 模式以及拖入图片生成 Data URL。',
      render(el, ctx) {
        let mode = 'encode', urlSafe = false;
        el.innerHTML = `
          ${headHtml('Base64 编解码', 'UTF-8 中文安全，支持 URL-Safe 与图片拖入转 Data URL。', '<button type="button" class="btn btn-primary" id="b64Copy">复制结果</button>')}
          <div class="control-bar">
            <div class="control-group">
              <div class="seg" id="b64Seg">
                <button type="button" class="active" data-m="encode">编码</button>
                <button type="button" data-m="decode">解码</button>
              </div>
              <button type="button" class="btn-text" id="b64Safe">URL-Safe</button>
              <button type="button" class="btn-text" id="b64Swap">交换输入输出</button>
            </div>
            <span class="status-msg" id="b64Status"></span>
          </div>
          <div class="split">
            <section class="pane" id="b64Drop">
              <div class="pane-head">
                <span class="pane-label" id="b64InLbl">明文或拖入图片</span>
                <button type="button" class="btn-text" id="b64Clear">清空</button>
              </div>
              <textarea class="editor" id="b64In" spellcheck="false" placeholder="输入文本、Base64 字符串，或直接拖入图片"></textarea>
            </section>
            <section class="pane">
              <div class="pane-head"><span class="pane-label" id="b64OutLbl">Base64 结果</span></div>
              <img id="b64Img" class="b64-img-preview" style="display:none;" alt="解码图片预览" />
              <pre class="viewer wrap" id="b64Out"></pre>
            </section>
          </div>
        `;
        const inp = el.querySelector('#b64In');
        const out = el.querySelector('#b64Out');
        const img = el.querySelector('#b64Img');
        const status = el.querySelector('#b64Status');
        const inLbl = el.querySelector('#b64InLbl');
        const outLbl = el.querySelector('#b64OutLbl');
        const syncLabels = () => {
          inLbl.textContent = mode === 'encode' ? '明文或拖入图片' : 'Base64 字符串';
          outLbl.textContent = mode === 'encode' ? 'Base64 结果' : '解码结果';
        };

        const run = () => {
          syncLabels();
          const val = inp.value;
          img.style.display = 'none';
          if (!val) { out.textContent = ''; status.textContent = ''; return; }
          if (val.startsWith('data:image/')) {
            img.src = val.trim(); img.style.display = 'block';
            out.textContent = val; status.textContent = '已识别图片 Data URL'; status.className = 'status-msg ok';
            return;
          }
          try {
            if (mode === 'encode') {
              let res = utf8ToBase64(val);
              if (urlSafe) res = res.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
              out.textContent = res;
            } else {
              out.textContent = base64ToUtf8(val);
            }
            status.textContent = mode === 'encode' ? '编码成功' : '解码成功'; status.className = 'status-msg ok';
          } catch (_) {
            out.textContent = ''; status.textContent = '无效的 Base64 输入'; status.className = 'status-msg err';
          }
        };

        ctx.setCopyProvider(() => out.textContent);
        if (ctx.initialInput) inp.value = ctx.initialInput;
        inp.addEventListener('input', run);
        bindDrop(el.querySelector('#b64Drop'), null, (file) => {
          const r = new FileReader();
          if (file.type.startsWith('image/')) {
            r.onload = () => { inp.value = String(r.result || ''); run(); ctx.toast('图片已转为 Data URL'); };
            r.readAsDataURL(file);
          } else {
            r.onload = () => { inp.value = String(r.result || ''); run(); };
            r.readAsText(file);
          }
        });
        el.querySelectorAll('#b64Seg button').forEach((b) => b.addEventListener('click', () => {
          el.querySelectorAll('#b64Seg button').forEach((x) => x.classList.remove('active'));
          b.classList.add('active'); mode = b.dataset.m; run();
        }));
        el.querySelector('#b64Safe').addEventListener('click', (e) => { urlSafe = !urlSafe; e.currentTarget.classList.toggle('active', urlSafe); run(); });
        el.querySelector('#b64Swap').addEventListener('click', () => {
          inp.value = out.textContent; mode = mode === 'encode' ? 'decode' : 'encode';
          el.querySelectorAll('#b64Seg button').forEach((x) => x.classList.toggle('active', x.dataset.m === mode));
          run();
        });
        el.querySelector('#b64Clear').addEventListener('click', () => { inp.value = ''; run(); inp.focus(); });
        el.querySelector('#b64Copy').addEventListener('click', () => ctx.copy(out.textContent));
        run();
      }
    },

    /* 5. URL 编解码 */
    {
      id: 'url',
      name: 'URL 编解码',
      category: 'encode',
      icon: ICONS.link,
      keywords: ['url', 'uri', 'query', 'params', '参数', '链接'],
      desc: '一键编解码，并自动拆解 Query 参数为可复制表格。',
      render(el, ctx) {
        let mode = 'decode', fn = 'component';
        el.innerHTML = `
          ${headHtml('URL 编解码', '支持 Component 与完整 URI 模式，自动解析查询参数。', '<button type="button" class="btn btn-primary" id="urlCopy">复制结果</button>')}
          <div class="control-bar">
            <div class="control-group">
              <div class="seg" id="urlMode"><button type="button" class="active" data-m="decode">解码</button><button type="button" data-m="encode">编码</button></div>
              <div class="seg" id="urlFn"><button type="button" class="active" data-f="component">Component</button><button type="button" data-f="uri">完整 URI</button></div>
              <button type="button" class="btn-text" id="urlSample">示例</button>
              <button type="button" class="btn-text" id="urlClear">清空</button>
            </div>
          </div>
          <div class="split" style="min-height:200px;flex:0 0 auto;">
            <section class="pane"><div class="pane-head"><span class="pane-label">输入</span></div><textarea class="editor" id="urlIn" style="min-height:140px;" spellcheck="false" placeholder="粘贴 URL 或查询字符串"></textarea></section>
            <section class="pane"><div class="pane-head"><span class="pane-label">输出</span></div><pre class="viewer wrap" id="urlOut"></pre></section>
          </div>
          <section class="section-block" id="urlTableWrap" style="display:none;">
            <h2 class="sub-heading">Query 参数</h2>
            <table class="clean-table"><thead><tr><th>参数名</th><th>解码值</th><th style="width:72px">复制</th></tr></thead><tbody id="urlBody"></tbody></table>
          </section>
        `;
        const inp = el.querySelector('#urlIn'), out = el.querySelector('#urlOut');
        const tw = el.querySelector('#urlTableWrap'), tb = el.querySelector('#urlBody');

        const run = () => {
          const val = inp.value;
          if (!val) { out.textContent = ''; tw.style.display = 'none'; return; }
          try {
            out.textContent = mode === 'encode'
              ? (fn === 'component' ? encodeURIComponent(val) : encodeURI(val))
              : (fn === 'component' ? decodeURIComponent(val) : decodeURI(val));
          } catch (_) { out.textContent = '存在非法的百分号转义序列'; }
          const qi = val.indexOf('?');
          if (qi !== -1 || (val.includes('=') && !val.includes(' '))) {
            const entries = Array.from(new URLSearchParams((qi !== -1 ? val.slice(qi + 1) : val).split('#')[0]).entries());
            if (entries.length) {
              tw.style.display = 'flex';
              tb.innerHTML = entries.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td><td><button type="button" class="btn-text" data-cp="${esc(v)}">复制</button></td></tr>`).join('');
              tb.querySelectorAll('[data-cp]').forEach((b) => b.addEventListener('click', () => ctx.copy(b.dataset.cp)));
            } else tw.style.display = 'none';
          } else tw.style.display = 'none';
        };
        ctx.setCopyProvider(() => out.textContent);
        if (ctx.initialInput) inp.value = ctx.initialInput;
        inp.addEventListener('input', run);
        el.querySelectorAll('#urlMode button').forEach((b) => b.addEventListener('click', () => { el.querySelectorAll('#urlMode button').forEach((x) => x.classList.remove('active')); b.classList.add('active'); mode = b.dataset.m; run(); }));
        el.querySelectorAll('#urlFn button').forEach((b) => b.addEventListener('click', () => { el.querySelectorAll('#urlFn button').forEach((x) => x.classList.remove('active')); b.classList.add('active'); fn = b.dataset.f; run(); }));
        el.querySelector('#urlSample').addEventListener('click', () => { inp.value = 'search?q=%E7%AE%80%E5%B7%A5%E5%BC%80%E5%8F%91%E8%80%85&page=1&sort=desc'; run(); });
        el.querySelector('#urlClear').addEventListener('click', () => { inp.value = ''; run(); inp.focus(); });
        el.querySelector('#urlCopy').addEventListener('click', () => ctx.copy(out.textContent));
        run();
      }
    },

    /* 6. JWT 解析 */
    {
      id: 'jwt',
      name: 'JWT 解析',
      category: 'encode',
      icon: ICONS.key,
      keywords: ['jwt', 'token', 'bearer', 'header', 'payload'],
      desc: '拆解 Header 与 Payload，自动检查签发和过期时间。',
      render(el, ctx) {
        el.innerHTML = `
          ${headHtml('JWT 解析', '仅在本地解码查看声明内容，自动判定 Token 是否过期。', '<button type="button" class="btn btn-primary" id="jwtCopyP">复制 Payload</button>')}
          <div class="control-bar">
            <div class="control-group">
              <button type="button" class="btn-text" id="jwtSample">载入示例 Token</button>
              <button type="button" class="btn-text" id="jwtClear">清空</button>
            </div>
            <span class="status-msg" id="jwtStatus"></span>
          </div>
          <section class="pane" style="flex:0 0 auto;">
            <div class="pane-head"><span class="pane-label">Token 字符串</span></div>
            <textarea class="editor" id="jwtIn" style="min-height:92px;" spellcheck="false" placeholder="粘贴 eyJhbGciOi... 格式的 JWT"></textarea>
          </section>
          <div class="split" style="min-height:240px;">
            <section class="pane"><div class="pane-head"><span class="pane-label">Header</span></div><pre class="viewer" id="jwtH"></pre></section>
            <section class="pane"><div class="pane-head"><span class="pane-label">Payload</span></div><pre class="viewer" id="jwtP"></pre><div class="pane-foot" id="jwtMeta"></div></section>
          </div>
        `;
        const inp = el.querySelector('#jwtIn'), hEl = el.querySelector('#jwtH'), pEl = el.querySelector('#jwtP'), st = el.querySelector('#jwtStatus'), meta = el.querySelector('#jwtMeta');
        let rawP = '';
        const run = () => {
          const t = inp.value.trim().replace(/^Bearer\s+/i, '');
          if (!t) { hEl.textContent = ''; pEl.textContent = ''; st.textContent = ''; meta.textContent = ''; rawP = ''; return; }
          const parts = t.split('.');
          if (parts.length < 2) { st.textContent = '格式无效'; st.className = 'status-msg err'; return; }
          try {
            const h = JSON.parse(base64ToUtf8(parts[0]));
            const p = JSON.parse(base64ToUtf8(parts[1]));
            hEl.innerHTML = highlightJson(JSON.stringify(h, null, 2));
            rawP = JSON.stringify(p, null, 2);
            pEl.innerHTML = highlightJson(rawP);
            const notes = [];
            if (p.exp) {
              const expMs = p.exp * 1000;
              st.textContent = Date.now() > expMs ? `已过期 (${relativeTime(expMs)})` : `有效 (${relativeTime(expMs)})`;
              st.className = Date.now() > expMs ? 'status-msg err' : 'status-msg ok';
              notes.push(`过期 ${formatDateInZone(expMs, 'local')}`);
            } else { st.textContent = '解析成功'; st.className = 'status-msg ok'; }
            if (p.iat) notes.push(`签发 ${formatDateInZone(p.iat * 1000, 'local')}`);
            meta.textContent = notes.join(' · ');
          } catch (_) { st.textContent = '解析失败'; st.className = 'status-msg err'; }
        };
        ctx.setCopyProvider(() => rawP);
        if (ctx.initialInput) inp.value = ctx.initialInput;
        inp.addEventListener('input', run);
        el.querySelector('#jwtSample').addEventListener('click', () => {
          const h = utf8ToBase64(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=+$/, '');
          const now = Math.floor(Date.now() / 1000);
          const p = utf8ToBase64(JSON.stringify({ sub: 'u_1024', name: '简工用户', iat: now, exp: now + 7200 })).replace(/=+$/, '');
          inp.value = `${h}.${p}.demo_signature`; run();
        });
        el.querySelector('#jwtClear').addEventListener('click', () => { inp.value = ''; run(); });
        el.querySelector('#jwtCopyP').addEventListener('click', () => rawP && ctx.copy(rawP));
        run();
      }
    },

    /* 7. 文本对比 Diff */
    {
      id: 'diff',
      name: '文本对比 Diff',
      category: 'format',
      icon: ICONS.diff,
      keywords: ['diff', 'compare', '对比', '差异', '比较'],
      desc: '逐行高亮新增与删除内容，快速比对配置或代码。',
      render(el, ctx) {
        el.innerHTML = `
          ${headHtml('文本对比 Diff', '使用 LCS 算法逐行比对差异，清晰标出增删行。')}
          <div class="control-bar">
            <div class="control-group">
              <button type="button" class="btn-text" id="dfSwap">交换左右</button>
              <button type="button" class="btn-text" id="dfSample">载入示例</button>
              <button type="button" class="btn-text" id="dfClear">清空</button>
            </div>
            <span class="status-msg" id="dfStat"></span>
          </div>
          <div class="split" style="min-height:210px;flex:0 0 auto;">
            <section class="pane"><div class="pane-head"><span class="pane-label">原始文本 (A)</span></div><textarea class="editor" id="dfA" style="min-height:160px;" spellcheck="false" placeholder="输入原始文本"></textarea></section>
            <section class="pane"><div class="pane-head"><span class="pane-label">修改后 (B)</span></div><textarea class="editor" id="dfB" style="min-height:160px;" spellcheck="false" placeholder="输入新文本"></textarea></section>
          </div>
          <section class="pane" style="min-height:200px;flex:1;">
            <div class="pane-head"><span class="pane-label">差异结果</span></div>
            <div class="diff-body" id="dfOut"><div class="empty-state">在上方输入两段文本即可实时比对</div></div>
          </section>
        `;
        const a = el.querySelector('#dfA'), b = el.querySelector('#dfB'), out = el.querySelector('#dfOut'), st = el.querySelector('#dfStat');
        const run = () => {
          if (!a.value && !b.value) { out.innerHTML = '<div class="empty-state">在上方输入两段文本即可实时比对</div>'; st.textContent = ''; return; }
          const rows = computeLineDiff(a.value, b.value);
          let add = 0, del = 0;
          out.innerHTML = rows.map((r) => {
            if (r.type === 'add') add++; if (r.type === 'del') del++;
            const cls = r.type === 'add' ? 'diff-row diff-add' : r.type === 'del' ? 'diff-row diff-del' : 'diff-row';
            const sign = r.type === 'add' ? '+' : r.type === 'del' ? '−' : ' ';
            return `<div class="${cls}"><span class="diff-ln">${r.type === 'add' ? r.lnB : r.lnA}</span><span class="diff-sign">${sign}</span><span>${esc(r.text || ' ')}</span></div>`;
          }).join('');
          st.textContent = add === 0 && del === 0 ? '完全一致' : `+${add} 新增 · −${del} 删除`;
          st.className = 'status-msg ' + (add === 0 && del === 0 ? 'ok' : 'warn');
        };
        a.addEventListener('input', run); b.addEventListener('input', run);
        el.querySelector('#dfSwap').addEventListener('click', () => { const t = a.value; a.value = b.value; b.value = t; run(); });
        el.querySelector('#dfClear').addEventListener('click', () => { a.value = ''; b.value = ''; run(); });
        el.querySelector('#dfSample').addEventListener('click', () => {
          a.value = '{\n  "name": "devkit",\n  "theme": "light",\n  "ads": true\n}';
          b.value = '{\n  "name": "devkit",\n  "theme": "dark",\n  "ads": false,\n  "offline": true\n}';
          run();
        });
      }
    },

    /* 8. 正则测试 */
    {
      id: 'regex',
      name: '正则测试',
      category: 'dev',
      icon: ICONS.regex,
      keywords: ['regex', 'regexp', '正则', '匹配'],
      desc: '实时高亮匹配结果，内置常用表达式一键速填。',
      render(el, ctx) {
        const presets = [
          { n: '邮箱', p: '[\\w.-]+@[\\w.-]+\\.[a-zA-Z]{2,}' },
          { n: '手机号', p: '1[3-9]\\d{9}' },
          { n: 'IPv4', p: '\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b' },
          { n: '中文', p: '[\\u4e00-\\u9fa5]+' },
          { n: '日期', p: '\\d{4}-\\d{2}-\\d{2}' },
          { n: '色值', p: '#[0-9a-fA-F]{3,6}\\b' }
        ];
        el.innerHTML = `
          ${headHtml('正则测试', '即时高亮匹配与快捷表达式填充，支持 g / i / m 标志。', '<button type="button" class="btn btn-primary" id="rxCopy">复制匹配项</button>')}
          <div class="row-inline">
            <input type="text" class="input-field mono" id="rxPat" style="flex:1;min-width:200px;" value="[\\w.-]+@[\\w.-]+\\.[a-zA-Z]{2,}" placeholder="输入正则表达式" />
            <div class="seg" id="rxFlags">
              <button type="button" class="active" data-f="g">g</button>
              <button type="button" class="active" data-f="i">i</button>
              <button type="button" data-f="m">m</button>
            </div>
            <span class="status-msg" id="rxCnt"></span>
          </div>
          <div class="row-inline" style="gap:4px;">
            ${presets.map((x) => `<button type="button" class="btn-text" data-p="${esc(x.p)}">${x.n}</button>`).join('')}
          </div>
          <div class="split" style="min-height:280px;">
            <section class="pane"><div class="pane-head"><span class="pane-label">测试文本</span></div><textarea class="editor" id="rxText" spellcheck="false">联系邮箱：hello@devkit.local 或 admin@example.org
发布日期：2026-12-19，内网 IP：192.168.1.10
强调色：#0055FF，手机号：13800138000</textarea></section>
            <section class="pane"><div class="pane-head"><span class="pane-label">匹配高亮</span></div><div class="rx-preview" id="rxPrev"></div></section>
          </div>
        `;
        const pat = el.querySelector('#rxPat'), txt = el.querySelector('#rxText'), prev = el.querySelector('#rxPrev'), cnt = el.querySelector('#rxCnt');
        let matches = [];
        const run = () => {
          matches = [];
          if (!pat.value) { prev.textContent = txt.value; cnt.textContent = ''; return; }
          try {
            const flags = Array.from(el.querySelectorAll('#rxFlags button.active')).map((b) => b.dataset.f).join('');
            const re = new RegExp(pat.value, flags);
            const s = txt.value;
            let out = '', idx = 0, guard = 0, m;
            if (!flags.includes('g')) {
              m = re.exec(s);
              if (m) { matches.push(m[0]); out = esc(s.slice(0, m.index)) + `<mark class="rx-hit">${esc(m[0])}</mark>` + esc(s.slice(m.index + m[0].length)); }
              else out = esc(s);
            } else {
              while ((m = re.exec(s)) !== null && guard++ < 800) {
                matches.push(m[0]);
                out += esc(s.slice(idx, m.index)) + `<mark class="rx-hit">${esc(m[0])}</mark>`;
                idx = m.index + m[0].length;
                if (m[0].length === 0) re.lastIndex++;
              }
              out += esc(s.slice(idx));
            }
            prev.innerHTML = out;
            cnt.textContent = `${matches.length} 处匹配`;
            cnt.className = 'status-msg ' + (matches.length ? 'ok' : 'warn');
          } catch (_) { prev.textContent = txt.value; cnt.textContent = '正则语法错误'; cnt.className = 'status-msg err'; }
        };
        ctx.setCopyProvider(() => matches.join('\n'));
        pat.addEventListener('input', run); txt.addEventListener('input', run);
        el.querySelectorAll('#rxFlags button').forEach((b) => b.addEventListener('click', () => { b.classList.toggle('active'); run(); }));
        el.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { pat.value = b.dataset.p; run(); }));
        el.querySelector('#rxCopy').addEventListener('click', () => matches.length && ctx.copy(matches.join('\n'), `已复制 ${matches.length} 项`));
        run();
      }
    },

    /* 9. UUID / 随机密码 */
    {
      id: 'uuid',
      name: 'UUID / 密码生成',
      category: 'dev',
      icon: ICONS.dice,
      keywords: ['uuid', 'guid', 'password', 'random', '密码', '随机'],
      desc: '使用浏览器 CSPRNG 安全随机批量生成 UUID 与高强度密码。',
      render(el, ctx) {
        let mode = 'uuid';
        const opts = { upper: true, lower: true, num: true, sym: true };
        let items = [];
        el.innerHTML = `
          ${headHtml('UUID / 密码生成', '基于 crypto.getRandomValues 安全随机生成，支持熵值评估。', '<button type="button" class="btn btn-primary" id="genBtn">重新生成</button>')}
          <div class="control-bar">
            <div class="control-group">
              <div class="seg" id="genSeg"><button type="button" class="active" data-m="uuid">UUID v4</button><button type="button" data-m="pwd">随机密码</button></div>
              <label class="range-label">数量 <input type="range" id="genCnt" min="1" max="20" value="5" /><span class="mono" id="genCntV">5</span></label>
              <label class="range-label" id="pwdLenW" style="display:none;">长度 <input type="range" id="pwdLen" min="8" max="64" value="20" /><span class="mono" id="pwdLenV">20</span></label>
            </div>
            <button type="button" class="btn-text accent" id="genCopyAll">全部复制</button>
          </div>
          <div id="pwdCfg" style="display:none;" class="section-block">
            <div class="row-inline">
              <button type="button" class="btn-text active" data-o="upper">A-Z</button>
              <button type="button" class="btn-text active" data-o="lower">a-z</button>
              <button type="button" class="btn-text active" data-o="num">0-9</button>
              <button type="button" class="btn-text active" data-o="sym">!@#$%</button>
              <span class="status-msg" id="pwdEnt" style="margin-left:auto;"></span>
            </div>
            <div class="strength-track"><div class="strength-fill" id="pwdFill"></div></div>
          </div>
          <div class="data-list" id="genOut"></div>
        `;
        const cntEl = el.querySelector('#genCnt'), lenEl = el.querySelector('#pwdLen'), out = el.querySelector('#genOut');
        const rnd = (max) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % max; };
        const gen = () => {
          const n = Number(cntEl.value), len = Number(lenEl.value);
          el.querySelector('#genCntV').textContent = n;
          el.querySelector('#pwdLenV').textContent = len;
          let pool = '';
          if (opts.upper) pool += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
          if (opts.lower) pool += 'abcdefghijklmnopqrstuvwxyz';
          if (opts.num) pool += '0123456789';
          if (opts.sym) pool += '!@#$%^&*()-_=+[]{}';
          if (!pool) pool = 'abcdefghijklmnopqrstuvwxyz0123456789';
          if (mode === 'pwd') {
            const bits = Math.round(len * Math.log2(pool.length));
            el.querySelector('#pwdEnt').textContent = `熵值约 ${bits} bits`;
            const pct = Math.min(100, Math.round((bits / 128) * 100));
            const fill = el.querySelector('#pwdFill');
            fill.style.width = pct + '%';
            fill.style.backgroundColor = bits >= 80 ? 'var(--ok)' : bits >= 56 ? 'var(--accent)' : 'var(--warn)';
          }
          items = Array.from({ length: n }, () => {
            if (mode === 'uuid') return crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => ((c === 'x' ? rnd(16) : (rnd(16) & 3) | 8)).toString(16));
            let s = ''; for (let i = 0; i < len; i++) s += pool[rnd(pool.length)]; return s;
          });
          out.innerHTML = items.map((v, i) => `<div class="data-row"><span class="data-key" style="width:42px;">${i + 1}</span><span class="data-val">${esc(v)}</span><button type="button" class="btn-text" data-g="${esc(v)}">复制</button></div>`).join('');
          out.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => ctx.copy(b.dataset.g)));
        };
        ctx.setCopyProvider(() => items.join('\n'));
        el.querySelectorAll('#genSeg button').forEach((b) => b.addEventListener('click', () => {
          el.querySelectorAll('#genSeg button').forEach((x) => x.classList.remove('active'));
          b.classList.add('active'); mode = b.dataset.m;
          el.querySelector('#pwdLenW').style.display = mode === 'pwd' ? 'inline-flex' : 'none';
          el.querySelector('#pwdCfg').style.display = mode === 'pwd' ? 'flex' : 'none';
          gen();
        }));
        el.querySelectorAll('[data-o]').forEach((b) => b.addEventListener('click', () => { opts[b.dataset.o] = !opts[b.dataset.o]; b.classList.toggle('active', opts[b.dataset.o]); gen(); }));
        cntEl.addEventListener('input', gen); lenEl.addEventListener('input', gen);
        el.querySelector('#genBtn').addEventListener('click', gen);
        el.querySelector('#genCopyAll').addEventListener('click', () => ctx.copy(items.join('\n'), `已复制 ${items.length} 条`));
        gen();
      }
    },

    /* 10. 进制转换 */
    {
      id: 'base',
      name: '进制转换',
      category: 'dev',
      icon: ICONS.binary,
      keywords: ['base', 'binary', 'hex', 'octal', 'decimal', '进制', '二进制', '十六进制'],
      desc: '二、八、十、十六进制四栏联动，支持 BigInt 超大整数。',
      render(el, ctx) {
        const defs = [
          { id: 'r2', r: 2, l: '二进制 (BIN)' },
          { id: 'r8', r: 8, l: '八进制 (OCT)' },
          { id: 'r10', r: 10, l: '十进制 (DEC)' },
          { id: 'r16', r: 16, l: '十六进制 (HEX)' }
        ];
        el.innerHTML = `
          ${headHtml('进制转换', '在任意一栏输入，其余三栏即时同步换算。')}
          <div class="control-bar"><span class="status-msg" id="baseMeta"></span><button type="button" class="btn-text" id="baseClear">清空</button></div>
          <div class="data-list">
            ${defs.map((d) => `<div class="data-row"><span class="data-key">${d.l}</span><input type="text" class="data-input" id="${d.id}" data-r="${d.r}" spellcheck="false" placeholder="输入数值" /><button type="button" class="btn-text" data-cb="${d.id}">复制</button></div>`).join('')}
          </div>
        `;
        const inputs = defs.map((d) => el.querySelector('#' + d.id));
        const meta = el.querySelector('#baseMeta');
        const sync = (src) => {
          const val = parseBigIntRadix(src.value, Number(src.dataset.r));
          if (val === null) { inputs.forEach((i) => { if (i !== src) i.value = ''; }); meta.textContent = ''; return; }
          if (val === undefined) { meta.textContent = '包含超出当前进制范围的字符'; meta.className = 'status-msg err'; return; }
          inputs.forEach((i) => {
            if (i === src) return;
            const r = Number(i.dataset.r);
            i.value = r === 16 ? val.toString(16).toUpperCase() : val.toString(r);
          });
          const bits = val === 0n ? 1 : (val < 0n ? -val : val).toString(2).length;
          meta.textContent = `位宽 ${bits} bit`; meta.className = 'status-msg ok';
        };
        inputs.forEach((i) => i.addEventListener('input', () => sync(i)));
        el.querySelector('#r10').value = '2026'; sync(el.querySelector('#r10'));
        el.querySelector('#baseClear').addEventListener('click', () => { inputs.forEach((i) => (i.value = '')); meta.textContent = ''; });
        el.querySelectorAll('[data-cb]').forEach((b) => b.addEventListener('click', () => ctx.copy(el.querySelector('#' + b.dataset.cb).value)));
      }
    },

    /* 11. 颜色转换 */
    {
      id: 'color',
      name: '颜色转换',
      category: 'dev',
      icon: ICONS.palette,
      keywords: ['color', 'hex', 'rgb', 'hsl', '颜色', '色值', '对比度', 'wcag'],
      desc: 'HEX、RGB、HSL 双向联动，并实时计算 WCAG 对比度。',
      render(el, ctx) {
        el.innerHTML = `
          ${headHtml('颜色转换', '点击色块取色，实时检查白底与黑底上的 WCAG 对比度。', '<button type="button" class="btn btn-primary" id="colCopyHex">复制 HEX</button>')}
          <div class="color-layout">
            <div class="color-well" id="colWell" style="background:#0055FF;" title="点击打开取色器">
              <input type="color" id="colPick" value="#0055ff" aria-label="选择颜色" />
            </div>
            <div class="data-list">
              <div class="data-row"><span class="data-key">HEX</span><input type="text" class="data-input" id="colHex" value="#0055FF" spellcheck="false" /><button type="button" class="btn-text" data-cc="colHex">复制</button></div>
              <div class="data-row"><span class="data-key">RGB</span><input type="text" class="data-input" id="colRgb" value="rgb(0, 85, 255)" spellcheck="false" /><button type="button" class="btn-text" data-cc="colRgb">复制</button></div>
              <div class="data-row"><span class="data-key">HSL</span><input type="text" class="data-input" id="colHsl" value="hsl(220, 100%, 50%)" spellcheck="false" /><button type="button" class="btn-text" data-cc="colHsl">复制</button></div>
            </div>
          </div>
          <div class="contrast-grid">
            <div class="contrast-tile" id="ctWhite" style="background:#ffffff;">
              <strong style="font-size:18px;">白底文字预览</strong>
              <span class="mono" id="crWhite"></span>
            </div>
            <div class="contrast-tile" id="ctBlack" style="background:#0c0d10;">
              <strong style="font-size:18px;">黑底文字预览</strong>
              <span class="mono" id="crBlack"></span>
            </div>
            <div class="contrast-tile" id="ctSolid" style="color:#ffffff;">
              <strong style="font-size:18px;">按钮填充预览</strong>
              <span class="mono" id="crSolid"></span>
            </div>
          </div>
        `;
        const well = el.querySelector('#colWell'), pick = el.querySelector('#colPick');
        const hexI = el.querySelector('#colHex'), rgbI = el.querySelector('#colRgb'), hslI = el.querySelector('#colHsl');
        const apply = (rgb, skip) => {
          const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
          const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
          well.style.background = hex; pick.value = hex.toLowerCase();
          if (skip !== 'hex') hexI.value = hex;
          if (skip !== 'rgb') rgbI.value = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
          if (skip !== 'hsl') hslI.value = `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`;
          const cw = contrastRatio(rgb, { r: 255, g: 255, b: 255 }).toFixed(2);
          const cb = contrastRatio(rgb, { r: 12, g: 13, b: 16 }).toFixed(2);
          el.querySelector('#ctWhite').style.color = hex;
          el.querySelector('#crWhite').textContent = `对比度 ${cw}:1 ${cw >= 4.5 ? '· AA 通过' : '· 偏低'}`;
          el.querySelector('#ctBlack').style.color = hex;
          el.querySelector('#crBlack').textContent = `对比度 ${cb}:1 ${cb >= 4.5 ? '· AA 通过' : '· 偏低'}`;
          el.querySelector('#ctSolid').style.background = hex;
          el.querySelector('#crSolid').textContent = `白字对比度 ${cw}:1`;
        };
        ctx.setCopyProvider(() => hexI.value);
        pick.addEventListener('input', () => { const r = hexToRgb(pick.value); if (r) apply(r); });
        hexI.addEventListener('input', () => { const r = hexToRgb(hexI.value); if (r) apply(r, 'hex'); });
        rgbI.addEventListener('input', () => { const m = rgbI.value.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/); if (m) apply({ r: +m[1], g: +m[2], b: +m[3] }, 'rgb'); });
        hslI.addEventListener('input', () => { const m = hslI.value.match(/(\d+)\s*,\s*(\d+)%?\s*,\s*(\d+)%?/); if (m) apply(hslToRgb(+m[1], +m[2], +m[3]), 'hsl'); });
        el.querySelector('#colCopyHex').addEventListener('click', () => ctx.copy(hexI.value));
        el.querySelectorAll('[data-cc]').forEach((b) => b.addEventListener('click', () => ctx.copy(el.querySelector('#' + b.dataset.cc).value)));
        const initRgb = ctx.initialInput ? hexToRgb(ctx.initialInput) : null;
        apply(initRgb || { r: 0, g: 85, b: 255 });
      }
    },

    /* 12. 字数统计与转换 */
    {
      id: 'text',
      name: '字数统计与转换',
      category: 'format',
      icon: ICONS.type,
      keywords: ['word', 'count', 'case', 'text', '字数', '统计', '大小写', '去重', '排序'],
      desc: '实时统计字符、单词、行数与字节，内置命名风格与行处理。',
      render(el, ctx) {
        el.innerHTML = `
          ${headHtml('字数统计与转换', '支持中英文混合词数统计、大小写命名风格互转与行去重排序。', '<button type="button" class="btn btn-primary" id="txCopy">复制文本</button>')}
          <div class="metrics-row">
            <div class="metric-cell"><div class="metric-num" id="mChar">0</div><div class="metric-lbl">字符</div></div>
            <div class="metric-cell"><div class="metric-num" id="mNoSp">0</div><div class="metric-lbl">不含空白</div></div>
            <div class="metric-cell"><div class="metric-num" id="mWord">0</div><div class="metric-lbl">词数</div></div>
            <div class="metric-cell"><div class="metric-num" id="mLine">0</div><div class="metric-lbl">行数</div></div>
            <div class="metric-cell"><div class="metric-num" id="mByte">0 B</div><div class="metric-lbl">字节</div></div>
          </div>
          <div class="control-bar">
            <div class="control-group">
              <button type="button" class="btn-text" data-op="upper">全大写</button>
              <button type="button" class="btn-text" data-op="lower">全小写</button>
              <button type="button" class="btn-text" data-op="camel">camelCase</button>
              <button type="button" class="btn-text" data-op="pascal">PascalCase</button>
              <button type="button" class="btn-text" data-op="snake">snake_case</button>
              <button type="button" class="btn-text" data-op="kebab">kebab-case</button>
              <button type="button" class="btn-text" data-op="dedupe">行去重</button>
              <button type="button" class="btn-text" data-op="sort">行排序</button>
              <button type="button" class="btn-text" data-op="trim">去首尾空白</button>
            </div>
            <button type="button" class="btn-text" id="txClear">清空</button>
          </div>
          <section class="pane" style="min-height:280px;flex:1;">
            <textarea class="editor" id="txIn" spellcheck="false" placeholder="输入或粘贴需要统计与转换的文本"></textarea>
          </section>
        `;
        const inp = el.querySelector('#txIn');
        const upd = () => {
          const v = inp.value;
          el.querySelector('#mChar').textContent = v.length;
          el.querySelector('#mNoSp').textContent = v.replace(/\s/g, '').length;
          const zh = (v.match(/[\u4e00-\u9fa5]/g) || []).length;
          const en = (v.replace(/[\u4e00-\u9fa5]/g, ' ').trim().match(/\S+/g) || []).length;
          el.querySelector('#mWord').textContent = zh + en;
          el.querySelector('#mLine').textContent = v ? v.split('\n').length : 0;
          el.querySelector('#mByte').textContent = formatBytes(byteLen(v));
        };
        const words = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-\s]+/g, ' ').trim().toLowerCase().split(' ').filter(Boolean);
        ctx.setCopyProvider(() => inp.value);
        inp.addEventListener('input', upd);
        el.querySelectorAll('[data-op]').forEach((b) => b.addEventListener('click', () => {
          const v = inp.value; if (!v) return;
          const op = b.dataset.op;
          if (op === 'upper') inp.value = v.toUpperCase();
          else if (op === 'lower') inp.value = v.toLowerCase();
          else if (op === 'camel') inp.value = words(v).map((w, i) => i === 0 ? w : w[0].toUpperCase() + w.slice(1)).join('');
          else if (op === 'pascal') inp.value = words(v).map((w) => w[0].toUpperCase() + w.slice(1)).join('');
          else if (op === 'snake') inp.value = words(v).join('_');
          else if (op === 'kebab') inp.value = words(v).join('-');
          else if (op === 'dedupe') inp.value = Array.from(new Set(v.split('\n'))).join('\n');
          else if (op === 'sort') inp.value = v.split('\n').sort((a, c) => a.localeCompare(c, 'zh-CN')).join('\n');
          else if (op === 'trim') inp.value = v.split('\n').map((l) => l.trim()).join('\n');
          upd();
        }));
        el.querySelector('#txCopy').addEventListener('click', () => ctx.copy(inp.value));
        el.querySelector('#txClear').addEventListener('click', () => { inp.value = ''; upd(); inp.focus(); });
        upd();
      }
    },

    /* 13. Crontab 解析 */
    {
      id: 'cron',
      name: 'Crontab 解析',
      category: 'dev',
      icon: ICONS.cal,
      keywords: ['cron', 'crontab', 'schedule', '定时', '计划任务'],
      desc: '验证 5 段 Crontab 表达式并预测接下来 5 次执行时间。',
      render(el, ctx) {
        const presets = [
          { n: '每 5 分钟', e: '*/5 * * * *' },
          { n: '每小时整点', e: '0 * * * *' },
          { n: '每天 02:30', e: '30 2 * * *' },
          { n: '工作日 09:00', e: '0 9 * * 1-5' },
          { n: '每周一 00:00', e: '0 0 * * 1' },
          { n: '每月 1 日', e: '0 0 1 * *' }
        ];
        el.innerHTML = `
          ${headHtml('Crontab 解析', '按本地时区计算接下来 5 次触发时间，支持常用周期速填。', '<button type="button" class="btn btn-primary" id="cronCopy">复制表达式</button>')}
          <input type="text" class="input-field mono" id="cronIn" style="font-size:20px;height:52px;text-align:center;letter-spacing:0.08em;" value="0 9 * * 1-5" spellcheck="false" placeholder="分 时 日 月 周" />
          <div class="row-inline" style="justify-content:center;gap:4px;">
            ${presets.map((p) => `<button type="button" class="btn-text" data-ce="${p.e}">${p.n}</button>`).join('')}
          </div>
          <div id="cronErr" class="notice-err" style="display:none;"></div>
          <div class="section-block">
            <h2 class="sub-heading">未来 5 次执行时间</h2>
            <div class="data-list" id="cronOut"></div>
          </div>
        `;
        const inp = el.querySelector('#cronIn'), out = el.querySelector('#cronOut'), err = el.querySelector('#cronErr');
        const run = () => {
          const res = nextCronRuns(inp.value, 5);
          if (res.error) { err.style.display = 'block'; err.textContent = res.error; out.innerHTML = ''; return; }
          err.style.display = 'none';
          if (!res.runs.length) { out.innerHTML = '<div class="empty-state">近期无匹配的执行时间</div>'; return; }
          out.innerHTML = res.runs.map((t, i) => `<div class="data-row"><span class="data-key" style="width:68px;">第 ${i + 1} 次</span><span class="data-val">${t}</span></div>`).join('');
        };
        ctx.setCopyProvider(() => inp.value.trim());
        inp.addEventListener('input', run);
        el.querySelectorAll('[data-ce]').forEach((b) => b.addEventListener('click', () => { inp.value = b.dataset.ce; run(); }));
        el.querySelector('#cronCopy').addEventListener('click', () => ctx.copy(inp.value.trim(), '已复制 Crontab 表达式'));
        run();
      }
    },

    /* 14. Unicode / 转义转换 */
    {
      id: 'unicode',
      name: 'Unicode 与转义',
      category: 'encode',
      icon: ICONS.unicode,
      keywords: ['unicode', 'escape', 'html', 'entity', '转义', '实体', '中文'],
      desc: 'Unicode (\\uXXXX) 与 HTML 实体编码实时双向互转。',
      render(el, ctx) {
        let kind = 'unicode', mode = 'encode';
        el.innerHTML = `
          ${headHtml('Unicode 与转义', '支持中文与 \\uXXXX 序列互转，以及 HTML 实体编解码。', '<button type="button" class="btn btn-primary" id="uniCopy">复制结果</button>')}
          <div class="control-bar">
            <div class="control-group">
              <div class="seg" id="uniKind"><button type="button" class="active" data-k="unicode">Unicode</button><button type="button" data-k="html">HTML 实体</button></div>
              <div class="seg" id="uniMode"><button type="button" class="active" data-m="encode">编码</button><button type="button" data-m="decode">解码</button></div>
              <button type="button" class="btn-text" id="uniClear">清空</button>
            </div>
          </div>
          <div class="split">
            <section class="pane"><div class="pane-head"><span class="pane-label">输入</span></div><textarea class="editor" id="uniIn" spellcheck="false" placeholder="输入中文、符号或 \\uXXXX 序列"></textarea></section>
            <section class="pane"><div class="pane-head"><span class="pane-label">输出</span></div><pre class="viewer wrap" id="uniOut"></pre></section>
          </div>
        `;
        const inp = el.querySelector('#uniIn'), out = el.querySelector('#uniOut');
        const run = () => {
          const v = inp.value;
          if (!v) { out.textContent = ''; return; }
          if (kind === 'unicode') {
            if (mode === 'encode') {
              out.textContent = Array.from(v).map((ch) => {
                const cp = ch.codePointAt(0);
                if (cp < 128) return ch;
                if (cp > 0xffff) {
                  const s = cp - 0x10000;
                  return '\\u' + (0xd800 + (s >> 10)).toString(16) + '\\u' + (0xdc00 + (s & 0x3ff)).toString(16);
                }
                return '\\u' + cp.toString(16).padStart(4, '0');
              }).join('');
            } else {
              out.textContent = v.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
            }
          } else {
            if (mode === 'encode') out.textContent = v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            else {
              const ta = document.createElement('textarea');
              ta.innerHTML = v;
              out.textContent = ta.value;
            }
          }
        };
        ctx.setCopyProvider(() => out.textContent);
        inp.addEventListener('input', run);
        el.querySelectorAll('#uniKind button').forEach((b) => b.addEventListener('click', () => { el.querySelectorAll('#uniKind button').forEach((x) => x.classList.remove('active')); b.classList.add('active'); kind = b.dataset.k; run(); }));
        el.querySelectorAll('#uniMode button').forEach((b) => b.addEventListener('click', () => { el.querySelectorAll('#uniMode button').forEach((x) => x.classList.remove('active')); b.classList.add('active'); mode = b.dataset.m; run(); }));
        el.querySelector('#uniClear').addEventListener('click', () => { inp.value = ''; run(); inp.focus(); });
        el.querySelector('#uniCopy').addEventListener('click', () => ctx.copy(out.textContent));
      }
    }
  ];

  global.DevKitData = { TOOLS, CATEGORIES, ICONS };
})(window);

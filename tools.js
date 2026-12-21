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

  const POPULAR_TZS = [
    'local', 'UTC', 'Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Taipei',
    'Asia/Tokyo', 'Asia/Seoul', 'Asia/Singapore', 'Asia/Bangkok',
    'Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'Europe/Paris',
    'Europe/Berlin', 'Europe/Moscow', 'America/New_York',
    'America/Chicago', 'America/Denver', 'America/Los_Angeles',
    'Australia/Sydney'
  ];

  const TZ_CN = {
    'local': '本地时区 local 系统',
    'UTC': 'UTC 协调世界时 格林威治 gmt',
    'Asia/Shanghai': '北京 上海 中国 北京时间 beijing china csh',
    'Asia/Hong_Kong': '香港 hong kong hk',
    'Asia/Taipei': '台北 台湾 taipei taiwan',
    'Asia/Tokyo': '东京 日本 东京时间 tokyo japan jst',
    'Asia/Seoul': '首尔 韩国 seoul korea kst',
    'Asia/Singapore': '新加坡 singapore sgt',
    'Asia/Bangkok': '曼谷 泰国 bangkok thailand',
    'Asia/Kolkata': '新德里 印度 孟买 india kolkata ist',
    'Asia/Dubai': '迪拜 阿联酋 dubai uae',
    'Europe/London': '伦敦 英国 london uk gmt bst',
    'Europe/Paris': '巴黎 法国 paris france cet',
    'Europe/Berlin': '柏林 德国 berlin germany cet',
    'Europe/Moscow': '莫斯科 俄罗斯 moscow russia',
    'Europe/Zurich': '苏黎世 瑞士 zurich',
    'Europe/Amsterdam': '阿姆斯特丹 荷兰 amsterdam',
    'America/New_York': '纽约 美东 华盛顿 new york est edt',
    'America/Chicago': '芝加哥 美中 chicago cst cdt',
    'America/Denver': '丹佛 山地时间 denver mst mdt',
    'America/Los_Angeles': '洛杉矶 美西 旧金山 硅谷 los angeles pst pdt',
    'America/Toronto': '多伦多 加拿大 toronto',
    'America/Vancouver': '温哥华 加拿大 vancouver',
    'America/Sao_Paulo': '圣保罗 巴西 brazil',
    'Australia/Sydney': '悉尼 澳大利亚 澳洲 sydney australia aedt',
    'Australia/Melbourne': '墨尔本 澳大利亚 melbourne',
    'Pacific/Auckland': '奥克兰 新西兰 auckland'
  };

  function getTzOffsetLabel(tz) {
    try {
      const now = new Date();
      if (tz === 'UTC') return 'UTC+0';
      const opts = { timeZone: tz === 'local' ? undefined : tz, timeZoneName: 'shortOffset' };
      const part = new Intl.DateTimeFormat('en-US', opts).formatToParts(now).find((p) => p.type === 'timeZoneName');
      if (part && part.value) return part.value.replace('GMT', 'UTC');
    } catch (_) {}
    const min = -new Date().getTimezoneOffset();
    const sign = min >= 0 ? '+' : '-';
    const abs = Math.abs(min);
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return m ? `UTC${sign}${h}:${pad2(m)}` : `UTC${sign}${h}`;
  }

  let _tzCache = null;
  function getAllTimezones() {
    if (_tzCache) return _tzCache;
    let raw = [];
    try {
      if (typeof Intl.supportedValuesOf === 'function') {
        raw = Intl.supportedValuesOf('timeZone');
      }
    } catch (_) {}
    if (!raw.length) raw = POPULAR_TZS.filter((z) => z !== 'local');
    const seen = new Set(['local']);
    const list = [{
      id: 'local',
      name: '本地时区',
      sub: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'System'; } catch (_) { return 'System'; } })(),
      offset: getTzOffsetLabel('local'),
      popular: true,
      search: (TZ_CN.local + ' local ' + getTzOffsetLabel('local')).toLowerCase()
    }];
    const allIds = [...POPULAR_TZS.filter((z) => z !== 'local'), ...raw];
    for (const id of allIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const alias = TZ_CN[id] || '';
      const shortCn = alias ? alias.split(' ')[0] : '';
      const city = id === 'UTC' ? '协调世界时' : id.split('/').slice(1).join(' / ').replace(/_/g, ' ') || id;
      const offset = getTzOffsetLabel(id);
      list.push({
        id,
        name: shortCn || city,
        sub: id === 'UTC' ? 'UTC' : id,
        offset,
        popular: POPULAR_TZS.includes(id),
        search: `${id} ${city} ${alias} ${offset}`.toLowerCase()
      });
    }
    _tzCache = list;
    return list;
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
      results.push({ text: formatDateInZone(cur.getTime(), 'local'), ms: cur.getTime() });
      cur.setMinutes(cur.getMinutes() + 1, 0, 0);
    }
    return { runs: results, fields };
  }

  function getIsoWeekInfo(ms) {
    const d = new Date(ms);
    if (isNaN(d.getTime())) return '';
    const days = ['日', '一', '二', '三', '四', '五', '六'];
    const wd = '周' + days[d.getDay()];
    const startOfYear = new Date(d.getFullYear(), 0, 1);
    const doy = Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - startOfYear) / 86400000) + 1;
    const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = tmp.getUTCDay() || 7;
    tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((tmp - yearStart) / 86400000) + 1) / 7);
    return `${tmp.getUTCFullYear()}-W${pad2(weekNo)} · ${wd} · 第 ${doy} 天`;
  }

  function buildJsonTreeHtml(val, keyName, depth) {
    const kHtml = keyName !== null ? `<span class="syn-key">"${esc(keyName)}"</span><span style="color:var(--ink-3)">:</span>` : '';
    if (val === null) return `<div class="jt-node"><div class="jt-row">${kHtml}<span class="syn-null">null</span></div></div>`;
    const t = typeof val;
    if (t === 'string') return `<div class="jt-node"><div class="jt-row">${kHtml}<span class="syn-str">"${esc(val)}"</span></div></div>`;
    if (t === 'number') return `<div class="jt-node"><div class="jt-row">${kHtml}<span class="syn-num">${val}</span></div></div>`;
    if (t === 'boolean') return `<div class="jt-node"><div class="jt-row">${kHtml}<span class="syn-bool">${val}</span></div></div>`;
    const isArr = Array.isArray(val);
    const keys = isArr ? val.map((_, i) => i) : Object.keys(val);
    const openBr = isArr ? '[' : '{';
    const closeBr = isArr ? ']' : '}';
    if (!keys.length) return `<div class="jt-node"><div class="jt-row">${kHtml}<span>${openBr}${closeBr}</span></div></div>`;
    const collapsed = depth >= 2 && keys.length > 6 ? ' collapsed' : '';
    const countText = isArr ? `${keys.length} 项` : `${keys.length} 键`;
    const children = keys.map((k) => buildJsonTreeHtml(isArr ? val[k] : val[k], isArr ? null : k, depth + 1)).join('');
    return `<div class="jt-node${collapsed}"><div class="jt-row jt-branch"><span class="jt-arrow">▼</span>${kHtml}<span>${openBr}</span><span class="jt-meta">${countText}</span></div><div class="jt-children">${children}<div class="jt-row" style="color:var(--ink-3)">${closeBr}</div></div></div>`;
  }

  function describeCron(fields) {
    if (!fields || fields.length !== 5) return '';
    const [m, h, dom, mon, dow] = fields;
    const dowMap = { '0': '日', '1': '一', '2': '二', '3': '三', '4': '四', '5': '五', '6': '六', '7': '日' };
    if (m.startsWith('*/') && h === '*' && dom === '*' && mon === '*' && dow === '*') {
      return `每隔 ${m.slice(2)} 分钟执行一次`;
    }
    if (/^\d+$/.test(m) && h === '*' && dom === '*' && mon === '*' && dow === '*') {
      return `每小时第 ${m} 分钟执行`;
    }
    const timeStr = (/^\d+$/.test(h) && /^\d+$/.test(m)) ? `${pad2(h)}:${pad2(m)}` : (h === '*' ? `每小时 ${m} 分` : `${h} 时 ${m} 分`);
    let dayPart = '每天';
    if (mon !== '*' && dom !== '*') dayPart = `每年 ${mon} 月 ${dom} 日`;
    else if (mon !== '*') dayPart = `每年 ${mon} 月`;
    else if (dom !== '*' && dow === '*') dayPart = `每月 ${dom} 日`;
    else if (dow === '1-5' && dom === '*') dayPart = '每周一至周五（工作日）';
    else if ((dow === '0,6' || dow === '6,0' || dow === '6,7') && dom === '*') dayPart = '每周末';
    else if (/^[0-7]$/.test(dow) && dom === '*') dayPart = `每周${dowMap[dow]}`;
    else if (dow !== '*' && dom === '*') dayPart = `每周 (${dow})`;
    else if (dom !== '*' && dow !== '*') dayPart = `每月 ${dom} 日或每周 (${dow})`;
    return `${dayPart} ${timeStr} 执行`;
  }

  function headHtml(title, desc, primaryBtn, icon) {
    const iconBox = icon ? `<div class="tool-head-icon" aria-hidden="true">${icon}</div>` : '';
    return `
      <div class="tool-head">
        <div class="tool-head-main">
          ${iconBox}
          <div class="tool-head-text">
            <h1 class="tool-title">${title}</h1>
            <p class="tool-sub">${desc}</p>
          </div>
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
    unicode: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14"/><path d="M7 16h10"/><path d="M12 4v16"/></svg>',
    copy: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    check: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    pause: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>',
    play: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
    trash: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>'
  };

  function copyBtn(attr, label) {
    return `<button type="button" class="btn-copy" ${attr}>${ICONS.copy}<span>${label || '复制'}</span></button>`;
  }

  function flashCopy(btn, doneText) {
    if (!btn) return;
    const orig = btn.dataset.origHtml || btn.innerHTML;
    btn.dataset.origHtml = orig;
    btn.classList.add('copied');
    btn.innerHTML = `${ICONS.check}<span>${doneText || '已复制'}</span>`;
    clearTimeout(btn._cpTimer);
    btn._cpTimer = setTimeout(() => {
      btn.classList.remove('copied');
      btn.innerHTML = orig;
    }, 1200);
  }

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
        let viewMode = 'code';
        let lastOutput = '';
        let lastParsed = undefined;
        el.innerHTML = `
          ${headHtml('JSON 格式化', '粘贴或拖入 JSON 文件即可实时美化、压缩、树形浏览与语法校验。', '<button type="button" class="btn" id="jsonDlBtn">下载 .json</button><button type="button" class="btn btn-primary" id="jsonCopyBtn">复制结果</button>', ICONS.braces)}
          <div class="control-bar">
            <div class="control-group">
              <div class="seg" role="tablist" id="jsonSeg">
                <button type="button" class="active" data-indent="2">2 空格</button>
                <button type="button" data-indent="4">4 空格</button>
                <button type="button" data-indent="0">压缩</button>
              </div>
              <div class="seg" role="tablist" id="jsonViewSeg">
                <button type="button" class="active" data-v="code">代码</button>
                <button type="button" data-v="tree">树形</button>
              </div>
              <span class="ctrl-sep" aria-hidden="true"></span>
              <button type="button" class="btn-helper" id="jsonSortBtn">键名排序</button>
              <button type="button" class="btn-helper" id="jsonEscBtn">转义</button>
              <button type="button" class="btn-helper" id="jsonUnescBtn">去转义</button>
              <button type="button" class="btn-helper accent" id="jsonToB64Btn">发往 Base64</button>
            </div>
            <span class="status-msg" id="jsonStatus"></span>
          </div>
          <div id="jsonErr" class="notice-err" style="display:none;"></div>
          <div class="split">
            <section class="pane" id="jsonDropPane">
              <div class="pane-head">
                <span class="pane-label">输入</span>
                <div class="pane-actions">
                  <button type="button" class="btn-helper compact" id="jsonSampleBtn">示例</button>
                  <button type="button" class="btn-clear compact" id="jsonClearBtn">${ICONS.trash}<span>清空</span></button>
                </div>
              </div>
              <textarea class="editor" id="jsonIn" spellcheck="false" placeholder='粘贴 JSON 或直接拖入 .json 文件'></textarea>
              <div class="pane-foot"><span id="jsonInMeta">0 字符</span><span>支持拖拽文件</span></div>
            </section>
            <section class="pane">
              <div class="pane-head">
                <span class="pane-label" id="jsonOutLabel">输出（代码）</span>
                <div class="pane-actions" id="jsonTreeActions" style="display:none;">
                  <button type="button" class="btn-helper compact" id="jsonExpandAll">展开</button>
                  <button type="button" class="btn-helper compact" id="jsonCollapseAll">折叠</button>
                </div>
              </div>
              <pre class="viewer" id="jsonOut"></pre>
              <div class="json-tree" id="jsonTree" style="display:none;"></div>
              <div class="pane-foot"><span id="jsonOutMeta">等待输入</span><span id="jsonDepthMeta"></span></div>
            </section>
          </div>
        `;
        const inp = el.querySelector('#jsonIn');
        const out = el.querySelector('#jsonOut');
        const tree = el.querySelector('#jsonTree');
        const outLabel = el.querySelector('#jsonOutLabel');
        const treeActions = el.querySelector('#jsonTreeActions');
        const status = el.querySelector('#jsonStatus');
        const errEl = el.querySelector('#jsonErr');
        const sortObj = (v) => Array.isArray(v) ? v.map(sortObj) : (v && typeof v === 'object' ? Object.keys(v).sort().reduce((a, k) => ((a[k] = sortObj(v[k])), a), {}) : v);

        const renderOutput = () => {
          const isTree = viewMode === 'tree' && lastParsed !== undefined;
          out.style.display = isTree ? 'none' : 'block';
          tree.style.display = isTree ? 'block' : 'none';
          treeActions.style.display = isTree ? 'flex' : 'none';
          outLabel.textContent = viewMode === 'tree' ? '输出（树形）' : '输出（代码）';
          if (isTree) {
            tree.innerHTML = buildJsonTreeHtml(lastParsed, null, 0);
            tree.querySelectorAll('.jt-branch').forEach((row) => {
              row.addEventListener('click', () => row.parentElement.classList.toggle('collapsed'));
            });
          } else {
            out.innerHTML = lastOutput ? highlightJson(lastOutput) : '';
            out.classList.toggle('wrap', indent === 0);
          }
        };

        const run = (override) => {
          const raw = inp.value;
          const inBytes = byteLen(raw);
          el.querySelector('#jsonInMeta').textContent = `${raw.length} 字符 · ${formatBytes(inBytes)}`;
          if (!raw.trim()) {
            lastOutput = ''; lastParsed = undefined;
            status.textContent = ''; status.className = 'status-msg';
            errEl.style.display = 'none';
            el.querySelector('#jsonOutMeta').textContent = '等待输入';
            el.querySelector('#jsonDepthMeta').textContent = '';
            renderOutput();
            return;
          }
          try {
            const parsed = override !== undefined ? override : JSON.parse(raw);
            lastParsed = parsed;
            lastOutput = indent === 0 ? JSON.stringify(parsed) : JSON.stringify(parsed, null, indent);
            renderOutput();
            status.textContent = '语法合法'; status.className = 'status-msg ok';
            errEl.style.display = 'none';
            const st = countJsonStats(parsed);
            const outBytes = byteLen(lastOutput);
            const diffPct = indent === 0 && inBytes > 0 ? `（节省 ${Math.max(0, Math.round((1 - outBytes / inBytes) * 100))}%）` : '';
            el.querySelector('#jsonOutMeta').textContent = formatBytes(outBytes) + diffPct;
            el.querySelector('#jsonDepthMeta').textContent = `${st.keys} 个键 · 层级 ${st.depth}`;
          } catch (e) {
            lastOutput = ''; lastParsed = undefined;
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
        el.querySelectorAll('#jsonViewSeg button').forEach((b) => b.addEventListener('click', () => {
          el.querySelectorAll('#jsonViewSeg button').forEach((x) => x.classList.remove('active'));
          b.classList.add('active'); viewMode = b.dataset.v; renderOutput();
        }));
        el.querySelector('#jsonExpandAll').addEventListener('click', () => tree.querySelectorAll('.jt-node').forEach((n) => n.classList.remove('collapsed')));
        el.querySelector('#jsonCollapseAll').addEventListener('click', () => tree.querySelectorAll('.jt-node').forEach((n) => { if (n.querySelector('.jt-children')) n.classList.add('collapsed'); }));
        el.querySelector('#jsonCopyBtn').addEventListener('click', () => lastOutput ? ctx.copy(lastOutput, '已复制 JSON') : ctx.toast('暂无合法结果'));
        el.querySelector('#jsonDlBtn').addEventListener('click', () => {
          if (!lastOutput) { ctx.toast('暂无合法 JSON 可下载'); return; }
          const blob = new Blob([lastOutput], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = 'formatted.json';
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 500);
          ctx.toast('已下载 formatted.json');
        });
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
          ${headHtml('时间戳转换', '自动识别 10 位秒与 13 位毫秒，支持全部 IANA 时区与日历选时。', '<button type="button" class="btn btn-primary" id="tsCopySec">复制当前秒级时间戳</button>', ICONS.clock)}
          <div class="clock-stage">
            <div>
              <div class="clock-big" id="tsClockSec" title="点击复制秒级时间戳"></div>
              <div class="clock-sub"><span class="live-dot" id="tsLiveDot"></span><span id="tsClockHuman"></span></div>
            </div>
            <div class="clock-controls">
              <div class="tz-picker" id="tzPicker">
                <button type="button" class="tz-trigger" id="tzTrigger" aria-haspopup="listbox" aria-expanded="false" aria-label="选择时区">
                  <span class="tz-trigger-label" id="tzTriggerLabel">本地时区</span>
                  <span class="tz-trigger-off" id="tzTriggerOff"></span>
                </button>
                <div class="tz-popover" id="tzPopover" role="dialog" aria-label="搜索并选择时区">
                  <div class="tz-search-wrap">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7.5"></circle><line x1="20.5" y1="20.5" x2="16.4" y2="16.4"></line></svg>
                    <input type="text" class="tz-search" id="tzSearch" placeholder="搜索城市、国家、IANA 或 UTC+8" autocomplete="off" spellcheck="false" />
                  </div>
                  <div class="tz-list" id="tzList" role="listbox"></div>
                  <div class="tz-foot" id="tzFoot"></div>
                </div>
              </div>
              <button type="button" class="btn" id="tsCopyMs">${ICONS.copy}<span>复制毫秒</span></button>
              <button type="button" class="btn btn-subtle" id="tsPause">${ICONS.pause}<span>暂停</span></button>
            </div>
            <div class="clock-zones" id="clockZones">
              <div class="cz-cell"><span class="cz-label">UTC</span><span class="cz-val" data-cz="UTC">--:--:--</span></div>
              <div class="cz-cell"><span class="cz-label">北京 · CST</span><span class="cz-val" data-cz="Asia/Shanghai">--:--:--</span></div>
              <div class="cz-cell"><span class="cz-label">东京 · JST</span><span class="cz-val" data-cz="Asia/Tokyo">--:--:--</span></div>
              <div class="cz-cell"><span class="cz-label">伦敦 · GMT</span><span class="cz-val" data-cz="Europe/London">--:--:--</span></div>
              <div class="cz-cell"><span class="cz-label">纽约 · EST</span><span class="cz-val" data-cz="America/New_York">--:--:--</span></div>
            </div>
          </div>

          <div class="split" style="min-height:auto;">
            <section class="section-block">
              <h2 class="sub-heading">时间戳转日期</h2>
              <div class="row-inline">
                <input type="text" class="input-field mono" id="tsIn" style="flex:1;min-width:180px;" placeholder="输入秒或毫秒时间戳" />
                <button type="button" class="btn-helper" data-off="0">此刻</button>
                <button type="button" class="btn-helper" data-off="3600">+1小时</button>
                <button type="button" class="btn-helper" data-off="86400">+1天</button>
              </div>
              <div class="data-list">
                <div class="data-row"><span class="data-key">识别单位</span><span class="data-val" id="tsUnit"></span></div>
                <div class="data-row"><span class="data-key">目标时区</span><span class="data-val" id="tsOutDate"></span>${copyBtn('data-copy-id="tsOutDate"')}</div>
                <div class="data-row"><span class="data-key">ISO 8601</span><span class="data-val" id="tsOutIso"></span>${copyBtn('data-copy-id="tsOutIso"')}</div>
                <div class="data-row"><span class="data-key">星期 / 周数</span><span class="data-val" id="tsOutWeek"></span></div>
                <div class="data-row"><span class="data-key">相对时间</span><span class="data-val" id="tsOutRel"></span></div>
              </div>
            </section>

            <section class="section-block">
              <h2 class="sub-heading">日期转时间戳</h2>
              <div class="dt-picker-row" id="dtWrap">
                <div class="dt-field" id="dtField" role="combobox" aria-haspopup="dialog" aria-expanded="false" aria-controls="dtPopover">
                  <span class="dt-field-icon" aria-hidden="true">${ICONS.cal}</span>
                  <input type="text" class="dt-input mono" id="dtIn" placeholder="2026-12-19 14:30:00" autocomplete="off" spellcheck="false" aria-label="日期和时间" />
                  <svg class="dt-caret" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
                </div>
                <button type="button" class="btn-helper" id="dtZero">今日零点</button>
                <div class="cal-popover" id="dtPopover" role="dialog" aria-label="选择日期和时间">
                  <div class="cal-body">
                    <div class="cal-main">
                      <div class="cal-head">
                        <div class="cal-nav-group">
                          <button type="button" class="cal-nav-btn" id="calPrevY" aria-label="上一年">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="11 17 6 12 11 7"/><polyline points="18 17 13 12 18 7"/></svg>
                          </button>
                          <button type="button" class="cal-nav-btn" id="calPrev" aria-label="上个月">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                          </button>
                        </div>
                        <span class="cal-title" id="calTitle"></span>
                        <div class="cal-nav-group">
                          <button type="button" class="cal-nav-btn" id="calNext" aria-label="下个月">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                          </button>
                          <button type="button" class="cal-nav-btn" id="calNextY" aria-label="下一年">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="13 17 18 12 13 7"/><polyline points="6 17 11 12 6 7"/></svg>
                          </button>
                        </div>
                      </div>
                      <div class="cal-week"><span>日</span><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span></div>
                      <div class="cal-grid" id="calGrid"></div>
                    </div>
                    <div class="cal-time-panel">
                      <div class="cal-time-head"><span>时</span><span>分</span><span>秒</span></div>
                      <div class="cal-time-cols">
                        <div class="cal-time-col" id="calColH" aria-label="小时"></div>
                        <div class="cal-time-col" id="calColM" aria-label="分钟"></div>
                        <div class="cal-time-col" id="calColS" aria-label="秒钟"></div>
                      </div>
                    </div>
                  </div>
                  <div class="cal-foot">
                    <div class="cal-quick">
                      <button type="button" class="btn-helper compact" id="calNow">此刻</button>
                      <button type="button" class="btn-helper compact" id="calYesterday">昨天</button>
                      <button type="button" class="btn-helper compact" id="calTomorrow">明天</button>
                      <button type="button" class="btn-helper compact" id="calStart">零点</button>
                      <button type="button" class="btn-helper compact" id="calEnd">末秒</button>
                    </div>
                    <button type="button" class="cal-done" id="calDone">确定</button>
                  </div>
                </div>
              </div>
              <div class="data-list">
                <div class="data-row"><span class="data-key">秒 (10 位)</span><span class="data-val" id="dtOutSec"></span>${copyBtn('data-copy-id="dtOutSec"')}</div>
                <div class="data-row"><span class="data-key">毫秒 (13 位)</span><span class="data-val" id="dtOutMs"></span>${copyBtn('data-copy-id="dtOutMs"')}</div>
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
          el.querySelectorAll('[data-cz]').forEach((node) => {
            node.textContent = formatDateInZone(ms, node.dataset.cz).slice(5);
          });
        };
        const runTs = () => {
          const clearTs = () => {
            el.querySelector('#tsUnit').textContent = '';
            el.querySelector('#tsOutDate').textContent = '';
            el.querySelector('#tsOutIso').textContent = '';
            el.querySelector('#tsOutWeek').textContent = '';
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
          el.querySelector('#tsOutWeek').textContent = getIsoWeekInfo(ms);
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

        el.querySelector('#tsClockSec').addEventListener('click', () => ctx.copy(String(Math.floor(Date.now() / 1000)), '已复制秒级时间戳'));
        el.querySelector('#tsCopySec').addEventListener('click', () => ctx.copy(String(Math.floor(Date.now() / 1000)), '已复制秒级时间戳'));
        el.querySelector('#tsCopyMs').addEventListener('click', (e) => {
          ctx.copy(String(Date.now()), '已复制毫秒级时间戳');
          flashCopy(e.currentTarget, '已复制');
        });
        el.querySelector('#tsPause').addEventListener('click', (e) => {
          paused = !paused;
          const btn = e.currentTarget;
          btn.classList.toggle('is-paused', paused);
          btn.innerHTML = paused ? `${ICONS.play}<span>继续</span>` : `${ICONS.pause}<span>暂停</span>`;
          el.querySelector('#tsLiveDot').classList.toggle('paused', paused);
        });
        const allTzs = getAllTimezones();
        const tzPicker = el.querySelector('#tzPicker');
        const tzTrigger = el.querySelector('#tzTrigger');
        const tzTriggerLabel = el.querySelector('#tzTriggerLabel');
        const tzTriggerOff = el.querySelector('#tzTriggerOff');
        const tzPopover = el.querySelector('#tzPopover');
        const tzSearch = el.querySelector('#tzSearch');
        const tzList = el.querySelector('#tzList');
        const tzFoot = el.querySelector('#tzFoot');
        let tzFiltered = [];
        let tzFocusIdx = 0;

        const syncTzTrigger = () => {
          const cur = allTzs.find((x) => x.id === tz) || allTzs[0];
          tzTriggerLabel.textContent = cur.name;
          tzTriggerOff.textContent = cur.offset;
        };

        const selectTz = (nextId) => {
          tz = nextId;
          syncTzTrigger();
          closeTz();
          tick();
          runTs();
        };

        const renderTzList = () => {
          const q = tzSearch.value.trim().toLowerCase();
          if (!q) {
            tzFiltered = allTzs.filter((x) => x.popular);
            tzFoot.innerHTML = `<span>默认显示常用 ${tzFiltered.length} 个</span><span>共 ${allTzs.length} 个时区</span>`;
          } else {
            const terms = q.split(/\s+/);
            const allMatches = allTzs.filter((x) => terms.every((t) => x.search.includes(t)));
            tzFiltered = allMatches.slice(0, 80);
            tzFoot.innerHTML = `<span>匹配 ${allMatches.length} 个${allMatches.length > 80 ? '（显示前 80 个）' : ''}</span><span>↑↓ Enter</span>`;
          }
          if (tzFocusIdx >= tzFiltered.length) tzFocusIdx = 0;
          if (!tzFiltered.length) {
            tzList.innerHTML = '<div class="empty-state" style="padding:20px 12px;font-size:var(--text-sm);">未找到匹配的时区</div>';
            return;
          }
          tzList.innerHTML = tzFiltered.map((item, i) => `
            <button type="button" class="tz-opt ${item.id === tz ? 'selected' : ''} ${i === tzFocusIdx ? 'focused' : ''}" role="option" aria-selected="${item.id === tz}" data-tz-id="${esc(item.id)}" data-tz-i="${i}">
              <span class="tz-opt-main">
                <span class="tz-opt-name">${esc(item.name)}</span>
                <span class="tz-opt-id">${esc(item.sub)}</span>
              </span>
              <span class="tz-opt-off">${esc(item.offset)}</span>
            </button>
          `).join('');
          tzList.querySelectorAll('.tz-opt').forEach((btn) => {
            btn.addEventListener('click', () => selectTz(btn.dataset.tzId));
            btn.addEventListener('mouseenter', () => {
              tzFocusIdx = Number(btn.dataset.tzI);
              tzList.querySelectorAll('.tz-opt').forEach((x, k) => x.classList.toggle('focused', k === tzFocusIdx));
            });
          });
        };

        const openTz = () => {
          tzPopover.classList.add('open');
          tzTrigger.setAttribute('aria-expanded', 'true');
          tzSearch.value = '';
          tzFocusIdx = 0;
          renderTzList();
          setTimeout(() => tzSearch.focus(), 10);
        };

        const closeTz = () => {
          tzPopover.classList.remove('open');
          tzTrigger.setAttribute('aria-expanded', 'false');
        };

        syncTzTrigger();
        tzTrigger.addEventListener('click', () => {
          tzPopover.classList.contains('open') ? closeTz() : openTz();
        });
        tzSearch.addEventListener('input', () => { tzFocusIdx = 0; renderTzList(); });
        tzSearch.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!tzFiltered.length) return;
            tzFocusIdx = (tzFocusIdx + 1) % tzFiltered.length;
            renderTzList();
            tzList.querySelector('.tz-opt.focused')?.scrollIntoView({ block: 'nearest' });
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (!tzFiltered.length) return;
            tzFocusIdx = (tzFocusIdx - 1 + tzFiltered.length) % tzFiltered.length;
            renderTzList();
            tzList.querySelector('.tz-opt.focused')?.scrollIntoView({ block: 'nearest' });
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (tzFiltered[tzFocusIdx]) selectTz(tzFiltered[tzFocusIdx].id);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            closeTz();
            tzTrigger.focus();
          }
        });
        const onDocClick = (e) => { if (!tzPicker.contains(e.target)) closeTz(); };
        document.addEventListener('click', onDocClick);
        ctx.onCleanup(() => document.removeEventListener('click', onDocClick));
        tsIn.addEventListener('input', runTs);
        el.querySelectorAll('[data-off]').forEach((b) => b.addEventListener('click', () => {
          tsIn.value = Math.floor(Date.now() / 1000) + Number(b.dataset.off); runTs();
        }));
        const dtWrap = el.querySelector('#dtWrap');
        const dtField = el.querySelector('#dtField');
        const dtPopover = el.querySelector('#dtPopover');
        const calTitle = el.querySelector('#calTitle');
        const calGrid = el.querySelector('#calGrid');
        const calColH = el.querySelector('#calColH');
        const calColM = el.querySelector('#calColM');
        const calColS = el.querySelector('#calColS');
        let selDate = new Date(initMs);
        let calYear = selDate.getFullYear();
        let calMonth = selDate.getMonth();

        const buildTimeCol = (colEl, count, kind) => {
          colEl.innerHTML = Array.from({ length: count }, (_, v) =>
            `<button type="button" class="cal-time-opt" data-kind="${kind}" data-v="${v}">${pad2(v)}</button>`
          ).join('');
          colEl.querySelectorAll('.cal-time-opt').forEach((btn) => {
            btn.addEventListener('click', () => {
              const v = Number(btn.dataset.v);
              const next = new Date(selDate.getTime());
              if (kind === 'h') next.setHours(v);
              else if (kind === 'm') next.setMinutes(v);
              else next.setSeconds(v);
              applySelectedDate(next);
              syncTimeCols(next, false);
            });
          });
        };
        buildTimeCol(calColH, 24, 'h');
        buildTimeCol(calColM, 60, 'm');
        buildTimeCol(calColS, 60, 's');

        const syncTimeCols = (d, doScroll) => {
          const targets = [
            [calColH, d.getHours()],
            [calColM, d.getMinutes()],
            [calColS, d.getSeconds()]
          ];
          targets.forEach(([col, activeVal]) => {
            col.querySelectorAll('.cal-time-opt').forEach((btn) => {
              const on = Number(btn.dataset.v) === activeVal;
              btn.classList.toggle('active', on);
              if (on && doScroll) {
                col.scrollTop = Math.max(0, btn.offsetTop - col.clientHeight / 2 + btn.clientHeight / 2);
              }
            });
          });
        };

        const parseDtInput = () => {
          const raw = dtIn.value.trim();
          const d = new Date(raw.includes('T') ? raw : raw.replace(/-/g, '/'));
          return (!raw || isNaN(d.getTime())) ? new Date() : d;
        };

        const applySelectedDate = (d) => {
          selDate = new Date(d.getTime());
          dtIn.value = formatDateInZone(selDate.getTime(), 'local');
          runDt();
        };

        const renderCal = () => {
          calTitle.textContent = `${calYear}年 ${calMonth + 1}月`;
          const firstDay = new Date(calYear, calMonth, 1).getDay();
          const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
          const prevMonthDays = new Date(calYear, calMonth, 0).getDate();
          const now = new Date();
          const cells = [];

          for (let i = 0; i < 42; i++) {
            let y = calYear, m = calMonth, day = i - firstDay + 1;
            let muted = false;
            if (day <= 0) {
              day = prevMonthDays + day;
              m = calMonth - 1;
              if (m < 0) { m = 11; y--; }
              muted = true;
            } else if (day > daysInMonth) {
              day = day - daysInMonth;
              m = calMonth + 1;
              if (m > 11) { m = 0; y++; }
              muted = true;
            }
            const isToday = y === now.getFullYear() && m === now.getMonth() && day === now.getDate();
            const isSel = y === selDate.getFullYear() && m === selDate.getMonth() && day === selDate.getDate();
            cells.push(`<button type="button" class="cal-day${muted ? ' muted' : ''}${isToday ? ' today' : ''}${isSel ? ' selected' : ''}" data-y="${y}" data-m="${m}" data-d="${day}">${day}</button>`);
          }
          calGrid.innerHTML = cells.join('');
          calGrid.querySelectorAll('.cal-day').forEach((btn) => {
            btn.addEventListener('click', () => {
              const next = new Date(
                Number(btn.dataset.y),
                Number(btn.dataset.m),
                Number(btn.dataset.d),
                selDate.getHours(),
                selDate.getMinutes(),
                selDate.getSeconds()
              );
              calYear = next.getFullYear();
              calMonth = next.getMonth();
              applySelectedDate(next);
              renderCal();
            });
          });
        };

        const openCal = () => {
          selDate = parseDtInput();
          calYear = selDate.getFullYear();
          calMonth = selDate.getMonth();
          renderCal();
          dtPopover.classList.add('open');
          dtField.classList.add('open');
          dtField.setAttribute('aria-expanded', 'true');
          requestAnimationFrame(() => syncTimeCols(selDate, true));
        };

        const closeCal = () => {
          dtPopover.classList.remove('open');
          dtField.classList.remove('open');
          dtField.setAttribute('aria-expanded', 'false');
        };

        dtField.addEventListener('click', (e) => {
          if (e.target === dtIn) {
            if (!dtPopover.classList.contains('open')) openCal();
            return;
          }
          dtPopover.classList.contains('open') ? closeCal() : openCal();
        });

        dtIn.addEventListener('input', () => {
          runDt();
          const raw = dtIn.value.trim();
          const d = new Date(raw.includes('T') ? raw : raw.replace(/-/g, '/'));
          if (raw && !isNaN(d.getTime())) {
            selDate = d;
            calYear = d.getFullYear();
            calMonth = d.getMonth();
            if (dtPopover.classList.contains('open')) {
              renderCal();
              syncTimeCols(d, true);
            }
          }
        });
        el.querySelector('#calPrevY').addEventListener('click', () => { calYear--; renderCal(); });
        el.querySelector('#calNextY').addEventListener('click', () => { calYear++; renderCal(); });
        el.querySelector('#calPrev').addEventListener('click', () => {
          calMonth--;
          if (calMonth < 0) { calMonth = 11; calYear--; }
          renderCal();
        });
        el.querySelector('#calNext').addEventListener('click', () => {
          calMonth++;
          if (calMonth > 11) { calMonth = 0; calYear++; }
          renderCal();
        });
        el.querySelector('#calNow').addEventListener('click', () => {
          const d = new Date();
          calYear = d.getFullYear(); calMonth = d.getMonth();
          applySelectedDate(d); renderCal(); syncTimeCols(d, true);
        });
        el.querySelector('#calStart').addEventListener('click', () => {
          const d = new Date(selDate.getTime()); d.setHours(0, 0, 0, 0);
          applySelectedDate(d); renderCal(); syncTimeCols(d, true);
        });
        el.querySelector('#calEnd').addEventListener('click', () => {
          const d = new Date(selDate.getTime()); d.setHours(23, 59, 59, 0);
          applySelectedDate(d); renderCal(); syncTimeCols(d, true);
        });
        el.querySelector('#calYesterday').addEventListener('click', () => {
          const d = new Date(selDate.getTime() - 86400000);
          calYear = d.getFullYear(); calMonth = d.getMonth();
          applySelectedDate(d); renderCal(); syncTimeCols(d, true);
        });
        el.querySelector('#calTomorrow').addEventListener('click', () => {
          const d = new Date(selDate.getTime() + 86400000);
          calYear = d.getFullYear(); calMonth = d.getMonth();
          applySelectedDate(d); renderCal(); syncTimeCols(d, true);
        });
        el.querySelector('#calDone').addEventListener('click', closeCal);

        const onCalDocClick = (e) => { if (!dtWrap.contains(e.target)) closeCal(); };
        const onCalKey = (e) => { if (e.key === 'Escape' && dtPopover.classList.contains('open')) { closeCal(); dtIn.focus(); } };
        document.addEventListener('click', onCalDocClick);
        document.addEventListener('keydown', onCalKey);
        ctx.onCleanup(() => {
          document.removeEventListener('click', onCalDocClick);
          document.removeEventListener('keydown', onCalKey);
        });

        el.querySelector('#dtZero').addEventListener('click', () => {
          const d = new Date(); d.setHours(0, 0, 0, 0);
          calYear = d.getFullYear(); calMonth = d.getMonth();
          applySelectedDate(d);
          if (dtPopover.classList.contains('open')) { renderCal(); syncTimeCols(d, true); }
        });
        el.querySelectorAll('[data-copy-id]').forEach((b) => b.addEventListener('click', () => {
          const txt = el.querySelector('#' + b.dataset.copyId).textContent;
          ctx.copy(txt);
          if (txt) flashCopy(b);
        }));
      }
    },

    /* 3. MD5 / SHA 哈希 */
    {
      id: 'hash',
      name: 'MD5 / SHA 哈希',
      category: 'encode',
      icon: ICONS.hash,
      keywords: ['md5', 'sha1', 'sha256', 'sha512', 'hash', '哈希', '摘要', '加密'],
      desc: '实时计算 MD5、SHA-1、SHA-256 与 SHA-512 摘要，支持校验值高亮比对。',
      render(el, ctx) {
        let upper = false;
        let map = {};
        let runSeq = 0;
        el.innerHTML = `
          ${headHtml('MD5 / SHA 哈希', '实时计算 MD5、SHA-1、SHA-256 与 SHA-512 摘要，支持校验值高亮比对。', '', ICONS.hash)}
          <div class="control-bar">
            <div class="control-group">
              <div class="seg" id="hashSeg">
                <button type="button" class="active" data-u="0">小写</button>
                <button type="button" data-u="1">大写</button>
              </div>
              <span class="ctrl-sep" aria-hidden="true"></span>
              <button type="button" class="btn-helper" id="hashSample">示例</button>
              <button type="button" class="btn-clear" id="hashClear">${ICONS.trash}<span>清空</span></button>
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

        const HASH_BITS = {
          'MD5 (32 位)': '128 bit · 32 字符',
          'MD5 (16 位)': '64 bit · 中间 16 位',
          'SHA-1': '160 bit · 40 字符',
          'SHA-256': '256 bit · 64 字符',
          'SHA-512': '512 bit · 128 字符'
        };
        const check = () => {
          const t = cmp.value.trim().toLowerCase();
          out.querySelectorAll('.data-row').forEach((r) => {
            r.classList.remove('matched');
            const badge = r.querySelector('.match-badge');
            if (badge) badge.remove();
          });
          if (!t) { match.textContent = ''; match.className = 'status-msg'; return; }
          const hit = Object.entries(map).find(([, v]) => v && v.toLowerCase() === t);
          if (hit) {
            match.textContent = `校验一致：${hit[0]}`;
            match.className = 'status-msg ok';
            const row = out.querySelector(`[data-algo="${hit[0]}"]`);
            if (row) {
              row.classList.add('matched');
              const btn = row.querySelector('.btn-copy');
              if (btn) btn.insertAdjacentHTML('beforebegin', '<span class="match-badge">已匹配</span>');
            }
          } else {
            match.textContent = '未匹配任何结果';
            match.className = 'status-msg err';
          }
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
            <div class="data-row" data-algo="${esc(k)}">
              <span class="data-key"><span>${k}</span><span class="data-key-sub">${HASH_BITS[k] || ''}</span></span>
              <span class="data-val">${fmt(v)}</span>
              ${copyBtn(`data-ch="${esc(fmt(v))}"`)}
            </div>`).join('');
          out.querySelectorAll('[data-ch]').forEach((b) => b.addEventListener('click', () => { ctx.copy(b.dataset.ch); flashCopy(b); }));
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
          ${headHtml('Base64 编解码', 'UTF-8 中文安全，支持 URL-Safe 与图片拖入转 Data URL。', '<button type="button" class="btn btn-primary" id="b64Copy">复制结果</button>', ICONS.code)}
          <div class="control-bar">
            <div class="control-group">
              <div class="seg" id="b64Seg">
                <button type="button" class="active" data-m="encode">编码</button>
                <button type="button" data-m="decode">解码</button>
              </div>
              <span class="ctrl-sep" aria-hidden="true"></span>
              <button type="button" class="btn-helper" id="b64Safe">URL-Safe</button>
              <button type="button" class="btn-helper" id="b64Swap">交换输入输出</button>
            </div>
            <span class="status-msg" id="b64Status"></span>
          </div>
          <div class="split">
            <section class="pane" id="b64Drop">
              <div class="pane-head">
                <span class="pane-label" id="b64InLbl">明文或拖入图片</span>
                <button type="button" class="btn-clear compact" id="b64Clear">${ICONS.trash}<span>清空</span></button>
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
          ${headHtml('URL 编解码', '支持 Component 与完整 URI 模式，自动解析查询参数。', '<button type="button" class="btn btn-primary" id="urlCopy">复制结果</button>', ICONS.link)}
          <div class="control-bar">
            <div class="control-group">
              <div class="seg" id="urlMode"><button type="button" class="active" data-m="decode">解码</button><button type="button" data-m="encode">编码</button></div>
              <div class="seg" id="urlFn"><button type="button" class="active" data-f="component">Component</button><button type="button" data-f="uri">完整 URI</button></div>
              <span class="ctrl-sep" aria-hidden="true"></span>
              <button type="button" class="btn-helper" id="urlSample">示例</button>
              <button type="button" class="btn-clear" id="urlClear">${ICONS.trash}<span>清空</span></button>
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
              tb.innerHTML = entries.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td><td>${copyBtn(`data-cp="${esc(v)}"`)}</td></tr>`).join('');
              tb.querySelectorAll('[data-cp]').forEach((b) => b.addEventListener('click', () => { ctx.copy(b.dataset.cp); flashCopy(b); }));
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
          ${headHtml('JWT 解析', '拆解 Header 与 Payload 声明，自动校验签发与过期状态。', '<button type="button" class="btn btn-primary" id="jwtCopyP">复制 Payload</button>', ICONS.key)}
          <div class="control-bar">
            <div class="control-group">
              <button type="button" class="btn-helper" id="jwtSample">载入示例 Token</button>
              <button type="button" class="btn-clear" id="jwtClear">${ICONS.trash}<span>清空</span></button>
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
          ${headHtml('文本对比 Diff', '使用 LCS 算法逐行比对差异，清晰标出增删行。', '', ICONS.diff)}
          <div class="control-bar">
            <div class="control-group">
              <button type="button" class="btn-helper" id="dfSwap">交换左右</button>
              <button type="button" class="btn-helper" id="dfSample">载入示例</button>
              <button type="button" class="btn-clear" id="dfClear">${ICONS.trash}<span>清空</span></button>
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
          ${headHtml('正则测试', '即时高亮匹配与快捷表达式填充，支持 g / i / m 标志。', '<button type="button" class="btn btn-primary" id="rxCopy">复制匹配项</button>', ICONS.regex)}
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
            ${presets.map((x) => `<button type="button" class="btn-helper compact" data-p="${esc(x.p)}">${x.n}</button>`).join('')}
          </div>
          <div class="split" style="min-height:280px;">
            <section class="pane"><div class="pane-head"><span class="pane-label">测试文本</span></div><textarea class="editor" id="rxText" spellcheck="false">联系邮箱：hello@devkit.local 或 admin@example.org
发布日期：2026-12-19，内网 IP：192.168.1.10
强调色：#E0441C，手机号：13800138000</textarea></section>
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
          ${headHtml('UUID / 密码生成', '基于 crypto.getRandomValues 安全随机生成，支持熵值评估。', '<button type="button" class="btn btn-primary" id="genBtn">重新生成</button>', ICONS.dice)}
          <div class="control-bar">
            <div class="control-group">
              <div class="seg" id="genSeg"><button type="button" class="active" data-m="uuid">UUID v4</button><button type="button" data-m="pwd">随机密码</button></div>
              <label class="range-label">数量 <input type="range" id="genCnt" min="1" max="20" value="5" /><span class="mono" id="genCntV">5</span></label>
              <label class="range-label" id="pwdLenW" style="display:none;">长度 <input type="range" id="pwdLen" min="8" max="64" value="20" /><span class="mono" id="pwdLenV">20</span></label>
            </div>
            <button type="button" class="btn-helper accent" id="genCopyAll">${ICONS.copy}<span>全部复制</span></button>
          </div>
          <div id="pwdCfg" style="display:none;" class="section-block">
            <div class="row-inline">
              <div class="toggle-group" role="group" aria-label="密码字符集">
                <button type="button" class="active" data-o="upper">A-Z</button>
                <button type="button" class="active" data-o="lower">a-z</button>
                <button type="button" class="active" data-o="num">0-9</button>
                <button type="button" class="active" data-o="sym">!@#$%</button>
              </div>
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
          out.innerHTML = items.map((v, i) => `<div class="data-row"><span class="data-key" style="width:42px;">${i + 1}</span><span class="data-val">${esc(v)}</span>${copyBtn(`data-g="${esc(v)}"`)}</div>`).join('');
          out.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => { ctx.copy(b.dataset.g); flashCopy(b); }));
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
          ${headHtml('进制转换', '在任意一栏输入，其余三栏即时同步换算。', '', ICONS.binary)}
          <div class="control-bar"><span class="status-msg" id="baseMeta"></span><button type="button" class="btn-clear" id="baseClear">${ICONS.trash}<span>清空</span></button></div>
          <div class="data-list">
            ${defs.map((d) => `<div class="data-row"><span class="data-key">${d.l}</span><input type="text" class="data-input" id="${d.id}" data-r="${d.r}" spellcheck="false" placeholder="输入数值" />${copyBtn(`data-cb="${d.id}"`)}</div>`).join('')}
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
        el.querySelectorAll('[data-cb]').forEach((b) => b.addEventListener('click', () => {
          const val = el.querySelector('#' + b.dataset.cb).value;
          ctx.copy(val);
          if (val) flashCopy(b);
        }));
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
          ${headHtml('颜色转换', '点击色块取色，实时检查白底与黑底上的 WCAG 对比度。', '<button type="button" class="btn btn-primary" id="colCopyHex">复制 HEX</button>', ICONS.palette)}
          <div class="color-layout">
            <div class="color-well" id="colWell" style="background:#E0441C;" title="点击打开取色器">
              <input type="color" id="colPick" value="#e0441c" aria-label="选择颜色" />
            </div>
            <div class="data-list">
              <div class="data-row"><span class="data-key">HEX</span><input type="text" class="data-input" id="colHex" value="#E0441C" spellcheck="false" />${copyBtn('data-cc="colHex"')}</div>
              <div class="data-row"><span class="data-key">RGB</span><input type="text" class="data-input" id="colRgb" value="rgb(224, 68, 28)" spellcheck="false" />${copyBtn('data-cc="colRgb"')}</div>
              <div class="data-row"><span class="data-key">HSL</span><input type="text" class="data-input" id="colHsl" value="hsl(12, 78%, 49%)" spellcheck="false" />${copyBtn('data-cc="colHsl"')}</div>
            </div>
          </div>
          <div class="contrast-grid">
            <div class="contrast-tile" id="ctWhite" style="background:#ffffff;">
              <strong style="font-size:18px;">白底文字预览</strong>
              <span class="cr-meta" id="crWhite"></span>
            </div>
            <div class="contrast-tile contrast-tile-dark" id="ctBlack" style="background:#0c0d10;">
              <strong style="font-size:18px;">黑底文字预览</strong>
              <span class="cr-meta" id="crBlack"></span>
            </div>
            <div class="contrast-tile" id="ctSolid" style="color:#ffffff;">
              <strong style="font-size:18px;">按钮填充预览</strong>
              <span class="cr-meta" id="crSolid"></span>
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
          const wOk = Number(cw) >= 4.5;
          const bOk = Number(cb) >= 4.5;
          el.querySelector('#ctWhite').style.color = hex;
          el.querySelector('#crWhite').innerHTML = `<span>对比度 ${cw}:1</span><span class="${wOk ? 'cr-ok' : 'cr-low'}">${wOk ? 'AA 通过' : '偏低'}</span>`;
          el.querySelector('#ctBlack').style.color = hex;
          el.querySelector('#crBlack').innerHTML = `<span>对比度 ${cb}:1</span><span class="${bOk ? 'cr-ok' : 'cr-low'}">${bOk ? 'AA 通过' : '偏低'}</span>`;
          el.querySelector('#ctSolid').style.background = hex;
          el.querySelector('#crSolid').textContent = `白字对比度 ${cw}:1`;
        };
        ctx.setCopyProvider(() => hexI.value);
        pick.addEventListener('input', () => { const r = hexToRgb(pick.value); if (r) apply(r); });
        hexI.addEventListener('input', () => { const r = hexToRgb(hexI.value); if (r) apply(r, 'hex'); });
        rgbI.addEventListener('input', () => { const m = rgbI.value.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/); if (m) apply({ r: +m[1], g: +m[2], b: +m[3] }, 'rgb'); });
        hslI.addEventListener('input', () => { const m = hslI.value.match(/(\d+)\s*,\s*(\d+)%?\s*,\s*(\d+)%?/); if (m) apply(hslToRgb(+m[1], +m[2], +m[3]), 'hsl'); });
        el.querySelector('#colCopyHex').addEventListener('click', () => ctx.copy(hexI.value));
        el.querySelectorAll('[data-cc]').forEach((b) => b.addEventListener('click', () => {
          const val = el.querySelector('#' + b.dataset.cc).value;
          ctx.copy(val);
          if (val) flashCopy(b);
        }));
        const initRgb = ctx.initialInput ? hexToRgb(ctx.initialInput) : null;
        apply(initRgb || { r: 224, g: 68, b: 28 });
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
          ${headHtml('字数统计与转换', '支持中英文混合词数统计、大小写命名风格互转与行去重排序。', '<button type="button" class="btn btn-primary" id="txCopy">复制文本</button>', ICONS.type)}
          <div class="metrics-row">
            <div class="metric-cell"><div class="metric-num" id="mChar">0</div><div class="metric-lbl">字符</div></div>
            <div class="metric-cell"><div class="metric-num" id="mNoSp">0</div><div class="metric-lbl">不含空白</div></div>
            <div class="metric-cell"><div class="metric-num" id="mWord">0</div><div class="metric-lbl">词数</div></div>
            <div class="metric-cell"><div class="metric-num" id="mLine">0</div><div class="metric-lbl">行数</div></div>
            <div class="metric-cell"><div class="metric-num" id="mByte">0 B</div><div class="metric-lbl">字节</div></div>
          </div>
          <div class="control-bar">
            <div class="control-group">
              <button type="button" class="btn-helper" data-op="upper">全大写</button>
              <button type="button" class="btn-helper" data-op="lower">全小写</button>
              <button type="button" class="btn-helper" data-op="camel">camelCase</button>
              <button type="button" class="btn-helper" data-op="pascal">PascalCase</button>
              <button type="button" class="btn-helper" data-op="snake">snake_case</button>
              <button type="button" class="btn-helper" data-op="kebab">kebab-case</button>
              <span class="ctrl-sep" aria-hidden="true"></span>
              <button type="button" class="btn-helper" data-op="dedupe">行去重</button>
              <button type="button" class="btn-helper" data-op="sort">行排序</button>
              <button type="button" class="btn-helper" data-op="trim">去首尾空白</button>
            </div>
            <button type="button" class="btn-clear" id="txClear">${ICONS.trash}<span>清空</span></button>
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
          ${headHtml('Crontab 解析', '中文语义解析并按本地时区预测未来 5 次执行时间与倒计时。', '<button type="button" class="btn btn-primary" id="cronCopy">复制表达式</button>', ICONS.cal)}
          <input type="text" class="input-field mono" id="cronIn" style="font-size:20px;height:52px;text-align:center;letter-spacing:0.08em;" value="0 9 * * 1-5" spellcheck="false" placeholder="分 时 日 月 周" />
          <div class="row-inline" style="justify-content:center;gap:4px;">
            ${presets.map((p) => `<button type="button" class="btn-helper compact" data-ce="${p.e}">${p.n}</button>`).join('')}
          </div>
          <div id="cronErr" class="notice-err" style="display:none;"></div>
          <div id="cronHuman" class="cron-human" style="display:none;"></div>
          <div class="section-block">
            <h2 class="sub-heading">未来 5 次执行时间</h2>
            <div class="data-list" id="cronOut"></div>
          </div>
        `;
        const inp = el.querySelector('#cronIn'), out = el.querySelector('#cronOut'), err = el.querySelector('#cronErr'), human = el.querySelector('#cronHuman');
        const run = () => {
          const res = nextCronRuns(inp.value, 5);
          if (res.error) { err.style.display = 'block'; err.textContent = res.error; human.style.display = 'none'; out.innerHTML = ''; return; }
          err.style.display = 'none';
          human.style.display = 'flex';
          human.innerHTML = `<span class="cron-human-text">${esc(describeCron(res.fields))}</span><span class="cron-human-sub">分(${esc(res.fields[0])}) · 时(${esc(res.fields[1])}) · 日(${esc(res.fields[2])}) · 月(${esc(res.fields[3])}) · 周(${esc(res.fields[4])})</span>`;
          if (!res.runs.length) { out.innerHTML = '<div class="empty-state">近期无匹配的执行时间</div>'; return; }
          out.innerHTML = res.runs.map((item, i) => `<div class="data-row"><span class="data-key" style="width:68px;">第 ${i + 1} 次</span><span class="data-val">${item.text}</span><span class="cron-rel">${relativeTime(item.ms)}</span></div>`).join('');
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
          ${headHtml('Unicode 与转义', '支持中文与 \\uXXXX 序列互转，以及 HTML 实体编解码。', '<button type="button" class="btn btn-primary" id="uniCopy">复制结果</button>', ICONS.unicode)}
          <div class="control-bar">
            <div class="control-group">
              <div class="seg" id="uniKind"><button type="button" class="active" data-k="unicode">Unicode</button><button type="button" data-k="html">HTML 实体</button></div>
              <div class="seg" id="uniMode"><button type="button" class="active" data-m="encode">编码</button><button type="button" data-m="decode">解码</button></div>
              <span class="ctrl-sep" aria-hidden="true"></span>
              <button type="button" class="btn-clear" id="uniClear">${ICONS.trash}<span>清空</span></button>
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

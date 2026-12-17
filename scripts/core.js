// AI Key Auditor — HTML report runtime (window.AK)
(function () {
  if (typeof window.AK !== 'undefined') return;

  // Populated in init() once window.AK_DATA is available (the data <script>
  // block runs AFTER this one).
  let DATA = {};
  let KEYS = [];
  let DESIGN = 'v1';

  function bindData() {
    DATA = window.AK_DATA || {};
    KEYS = Array.isArray(DATA.keys) ? DATA.keys : [];
    DESIGN = DATA.design || 'v1';
    const meta = document.getElementById('meta');
    if (meta) meta.textContent = `${DATA.source || ''}  •  ${DATA.durationMs != null ? DATA.durationMs : '?'}ms  •  ${KEYS.length} key(s)  •  design: ${DESIGN}`;
  }

  // ─── stat strip (global, below the brand header) ────────────────────────────
  function renderStatStrip() {
    const strip = document.getElementById('stat-strip');
    if (!strip) return;
    strip.innerHTML = '';
    const st = countBy(KEYS, 'status');
    const freeTierCount = KEYS.filter(k => k.value && k.value.freeTier).length;
    const cells = [
      ['total keys', KEYS.length, ''],
      ['valid', st.valid || 0, 'ok'],
      ['invalid', st.invalid || 0, 'err'],
      ['unknown', st.unknown || 0, 'warn'],
      ['rate-limited', st.rate_limited || 0, 'warn'],
      ['free-tier', freeTierCount, 'info'],
      ['cash value', '$' + cashSum(KEYS).toFixed(2), ''],
    ];
    for (const [label, val, tone] of cells) {
      strip.appendChild(el('div', { className: ('stat card ' + tone).trim() }, [
        el('div', { className: 'label' }, label),
        el('div', { className: 'val' }, val),
      ]));
    }
  }

  // ─── helpers ────────────────────────────────────────────────────────────────
  function el(tag, attrs = {}, children = []) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'className') e.className = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else e.setAttribute(k, v);
    }
    for (const c of Array.isArray(children) ? children : [children]) {
      if (c == null) continue;
      if (typeof c === 'string' || typeof c === 'number') e.appendChild(document.createTextNode(String(c)));
      else e.appendChild(c);
    }
    return e;
  }

  function masked(key, len = 12) {
    if (!key || key.length <= len * 2 + 4) return key || '';
    return `${key.slice(0, len)}…${key.slice(-4)}`;
  }
  const mask = k => masked(k);

  const STATUS_CLASS = { valid: 'valid', invalid: 'invalid', unknown: 'unknown', rate_limited: 'rate-limited' };
  function led(cls) { return el('span', { className: `status-led led-${cls || 'unknown'}` }); }
  function riskBadge(r) { return el('span', { className: `risk-badge badge-${r || 'unknown'}` }, r || ''); }

  function provName(id) {
    const m = { anthropic:'Anthropic', openrouter:'OpenRouter', gemini:'Gemini', nvidia:'NVIDIA NIM', xai:'xAI', deepseek:'DeepSeek', groq:'Groq', openai:'OpenAI', perplexity:'Perplexity', cerebras:'Cerebras', fireworks:'Fireworks AI', replicate:'Replicate', elevenlabs:'ElevenLabs', together:'Together AI', mistral:'Mistral', cohere:'Cohere', huggingface:'Hugging Face' };
    return m[id] || id;
  }

  function countBy(arr, key) {
    const o = {}; for (const x of arr) { const k = x[key] || '?'; o[k] = (o[k] || 0) + 1; } return o;
  }

  function sumBy(arr, fn) { let s = 0; for (const x of arr) s += Number(fn(x)) || 0; return s; }
  const cashSum = arr => sumBy(arr, k => k.value && typeof k.value.cashUsd === 'number' ? k.value.cashUsd : 0);

  function copyText(text) { navigator.clipboard.writeText(text).then(() => {}, () => {}); }
  function downloadBlob(blob, name) { const a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 100); }

  // ─── shared small helpers (used by both renderKeys and renderPlayground) ──
  function optEl(v, label = v) { return el('option', { value: v }, label); }
  function btnEl(text, handler, active = false) { const b = el('button', { className: 'chip', 'aria-pressed': active ? 'true' : 'false' }, text); if (handler) b.addEventListener('click', handler); return b; }

  // ─── tab routing ────────────────────────────────────────────────────────────
  const tabs = document.querySelectorAll('nav.tabs button');
  for (const btn of tabs) {
    btn.addEventListener('click', () => {
      tabs.forEach(b => b.setAttribute('aria-pressed', 'false'));
      btn.setAttribute('aria-pressed', 'true');
      document.querySelectorAll('section.tab').forEach(s => s.classList.remove('active'));
      document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
    });
  }

  // ─── KEYS tab ────────────────────────────────────────────────────────────────
  function renderKeys() {
    const sec = document.getElementById('tab-keys');
    sec.innerHTML = '';

    // controls row (summary stats live in the global #stat-strip)
    const search = el('input', { placeholder: 'Search key/provider/headline…', style: { flex: '1 1 200px' }, id: 'keys-search' });
    const statusFilt = el('select', { id: 'keys-status' }, [optEl('all'), optEl('valid'), optEl('invalid'), optEl('unknown'), optEl('rate_limited')]);
    const freeFilt = el('input', { type: 'checkbox', id: 'keys-freetier' });
    const freeLabel = el('label', {}, [freeFilt, el('span', { style: { fontSize: 11 } }, ' Free-tier only')]);
    const sortCol = el('select', { id: 'keys-sort' }, ['provider', 'status', 'risk', 'value', 'firstSeen'].map(x => optEl(x)));
    const actions = el('div', { className: 'actions-row' }, [
      btnEl('↓ CSV ·all', () => exportFiltered('csv')),
      btnEl('↓ JSON ·all', () => exportFiltered('json')),
      btnEl('↓ CSV ·free', () => exportFiltered('csv', true)),
      btnEl('↓ JSON ·free', () => exportFiltered('json', true)),
    ]);

    const ctrl = el('div', { className: 'controls' }, [search, statusFilt, freeLabel, sortCol]);

    // provider chips
    const provCounts = countBy(KEYS, 'provider');
    const chips = el('div', { className: 'chips', id: 'prov-chips' });
    const allChip = btnEl('all (' + KEYS.length + ')', () => setProvFilter(null), true);
    chips.appendChild(allChip);
    for (const [p, n] of Object.entries(provCounts).sort((a, b) => a[1] - b[1])) {
      chips.appendChild(btnEl(`${provName(p)} (${n})`, () => setProvFilter(p)));
    }

    const table = el('table', { className: 'grid' });
    const thead = el('thead');
    const thRow = el('tr');
    for (const h of ['#', 'Status', 'Provider', 'Key', 'Risk', 'Headline', 'Value', 'Sources', 'First seen']) {
      const th = el('th', {}, h);
      th.addEventListener('click', () => doSort(h));
      thRow.appendChild(th);
    }
    thead.appendChild(thRow);
    const tbody = el('tbody', { id: 'keys-tbody' });
    table.appendChild(thead);
    table.appendChild(tbody);

    sec.appendChild(ctrl);
    sec.appendChild(chips);
    sec.appendChild(table);
    sec.appendChild(actions);

    let provFilter = null, sortKey = 'risk', sortDir = -1;
    function setProvFilter(p) { provFilter = p; renderTable(); allChip.setAttribute('aria-pressed', !p); for (const c of chips.querySelectorAll('.chip')) if (c.dataset.p !== p) c.setAttribute('aria-pressed', 'false'); else c.setAttribute('aria-pressed', 'true'); }

    function filtered() {
      const q = search.value.toLowerCase().trim();
      const statusV = statusFilt.value;
      const ft = freeFilt.checked;
      return KEYS.filter(k => {
        if (provFilter && k.provider !== provFilter) return false;
        if (statusV !== 'all' && k.status !== statusV) return false;
        if (ft && !(k.value && k.value.freeTier)) return false;
        if (q && !String(k.key).toLowerCase().includes(q) && !(k.headline || '').toLowerCase().includes(q) && !(k.provider || '').toLowerCase().includes(q)) return false;
        return true;
      });
    }

    function renderTable() {
      const list = filtered();
      tbody.innerHTML = '';
      let i = 0;
      for (const k of list.sort((a, b) => {
        const av = a[sortKey], bv = b[sortKey];
        if (typeof av === 'number') return sortDir * (av - bv);
        return sortDir * String(av || '').localeCompare(String(bv || ''));
      })) {
        i++;
        const v = k.value || {};
        const tr = el('tr');
        tr.appendChild(el('td', {}, i));
        tr.appendChild(el('td', {}, [led(k.status), el('span', {}, (k.status || '').toUpperCase())]));
        tr.appendChild(el('td', {}, provName(k.provider)));
        const keyEl = el('span', { className: 'key-cell masked', title: k.key }, mask(k.key));
        keyEl.addEventListener('click', () => { keyEl.textContent = k.key; keyEl.title = k.key; });
        tr.appendChild(el('td', { style: { maxWidth: '240px' } }, keyEl));
        tr.appendChild(el('td', {}, riskBadge(k.risk)));
        const hl = el('td', {}, k.headline || '');
        hl.style.maxWidth = '320px'; tr.appendChild(hl);
        tr.appendChild(el('td', {}, `$${typeof v.cashUsd === 'number' ? v.cashUsd.toFixed(2) : '?'}`));
        const srcs = (k.sources || []).map(s => `${provName(k.provider)}:${s.file.split('/').pop()}:${s.line}`).join(' | ');
        tr.appendChild(el('td', { style: { maxWidth: '400px' } }, srcs || '-'));
        tr.appendChild(el('td', {}, k.firstSeen ? k.firstSeen.slice(0, 10) : ''));
        // detail row (expanded via click)
        const detRow = el('tr'); detRow.className = 'row-detail'; detRow.style.display = 'none';
        const detTd = el('td', { colspan: 9 });
        const pre1 = el('pre', {}, JSON.stringify(k.detail || null, null, 2).slice(0, 3000));
        const raw = el('pre', {}, JSON.stringify(k.raw || null, null, 2).slice(0, 3000));
        const hist = (k.history || []).length ? el('details', {}, [el('summary', {}, `${k.history.length} validation history entries`), el('pre', {}, JSON.stringify(k.history.slice(-10), null, 2).slice(0, 4000))] ) : null;
        detTd.appendChild(el('div', {}, [`Detail`, pre1]));
        detTd.appendChild(el('div', { style: { marginTop: 6 } }, [`Endpoints & raw API response`, raw]));
        if (hist) detTd.appendChild(hist);
        detRow.appendChild(detTd);
        tr.addEventListener('click', e => { if (e.target.closest('.mask') || e.target.closest('button')) return; detRow.style.display = detRow.style.display === 'none' ? 'table-row' : 'none'; });
        tbody.appendChild(tr);
        tbody.appendChild(detRow);
      }
    }

    function doSort(col) { if (sortKey === col) sortDir *= -1; else { sortKey = col; sortDir = -1; } renderTable(); }
    function exportFiltered(fmt, freeOnly) {
      const src = freeOnly ? filtered().filter(k => k.value && k.value.freeTier) : filtered();
      if (fmt === 'csv') {
        const hdr = ['provider', 'key', 'status', 'headline', 'balanceUsd', 'cashUsd', 'freeTier', 'estimatedUsd', 'basis', 'risk', 'models', 'sources'];
        const esc = s => String(s || '').replace(/"/g, '""');
        const lines = [hdr.join(',')];
        for (const k of src) {
          const v = k.value || {}; const mc = k.detail && k.detail.models ? k.detail.models.join('; ') : ''; const sc = (k.sources||[]).map(s=>`${s.file}:${s.line}`).join(' | ');
          lines.push([k.provider, esc(k.key), k.status, esc(k.headline), k.balanceUsd ?? '', v.cashUsd ?? '', esc(v.freeTier||''), v.estimatedUsd ?? '', esc(v.basis||''), k.risk, mc, esc(sc)].map(esc).join(','));
        }
        downloadBlob(new Blob([lines.join('\n') + '\n'], { type: 'text/csv' }), `results.csv`);
      } else if (fmt === 'json') {
        downloadBlob(new Blob([JSON.stringify(src, null, 2)], { type: 'application/json' }), 'results.json');
      }
    }

    search.addEventListener('input', renderTable); statusFilt.addEventListener('change', renderTable); freeFilt.addEventListener('change', renderTable); sortCol.addEventListener('change', () => doSort(sortCol.value));
    renderTable();
  }

  // ─── PROVIDERS tab ────────────────────────────────────────────────────────────
  function renderProviders() {
    const sec = document.getElementById('tab-providers'); sec.innerHTML = '';
    const stats = {};
    for (const k of KEYS) {
      const id = k.provider || '?';
      if (!stats[id]) stats[id] = { valid: 0, invalid: 0, unknown: 0, rate_limited: 0, freeTier: 0, cash: 0, models: new Set() };
      const s = stats[id];
      if (s[k.status] != null) s[k.status]++;
      if (k.value && k.value.freeTier) s.freeTier++;
      if (k.value && typeof k.value.cashUsd === 'number') s.cash += k.value.cashUsd;
      if (k.detail && Array.isArray(k.detail.models)) for (const m of k.detail.models) s.models.add(m);
    }
    const grid = el('div', { className: 'cards' });
    for (const id of Object.keys(stats).sort()) {
      const s = stats[id];
      const tone = s.invalid > 0 ? 'err' : (s.unknown + s.rate_limited > 0 ? 'warn' : '');
      grid.appendChild(el('div', { className: ('card prov-card ' + tone).trim() }, [
        el('div', { className: 'label' }, provName(id)),
        el('div', { className: 'val' }, `${s.valid}✓  ${s.invalid}✗  ${s.unknown}?  ${s.rate_limited}⇄`),
        el('div', { className: 'sub' }, `$${s.cash.toFixed(2)} cash · ${s.freeTier} free-tier · ${s.models.size} model(s)`),
      ]));
    }
    sec.appendChild(grid);
  }

  // ─── MODELS tab ──────────────────────────────────────────────────────────────
  function renderModels() {
    const sec = document.getElementById('tab-models'); sec.innerHTML = '';
    // merge catalog (from data) with validated models
    const known = {};
    for (const k of KEYS) {
      if (k.detail && Array.isArray(k.detail.models))
        for (const m of k.detail.models) {
          const key = `${m}|${k.provider}`;
          if (!known[key]) known[key] = { model: m, provider: k.provider, sources: ['validated'], count: 0 };
          known[key].count++;
        }
    }
    const rows = Object.values(known).sort((a,b) => a.model.localeCompare(b.model));
    const table = el('table', { className: 'grid' });
    const thead = el('thead'), tr = el('tr');
    for (const h of ['Model', 'Provider', 'Source', 'Keys with access']) {
      const th = el('th', {}, h); tr.appendChild(th);
    }
    thead.appendChild(tr); table.appendChild(thead); const tbody = el('tbody');
    for (const m of rows) tbody.appendChild(el('tr', {}, [el('td', {}, m.model), el('td', {}, provName(m.provider)), el('td', {}, m.sources[0]), el('td', { className: 'num' }, String(m.count))]));
    sec.appendChild(table);
  }

  // ─── PLAYGROUND tab ──────────────────────────────────────────────────────────
  function renderPlayground() {
    const sec = document.getElementById('tab-playground'); sec.innerHTML = '';
    sec.appendChild(el('p', { style: { color: 'var(--fg-dim)', fontSize: '11px', marginTop: '0' } },
      'Select a provider and key to test directly from the browser. Requires CORS access to the target API.'));

    const layout = el('div', { className: 'pg-layout' });

    // ── left panel: connection config ──
    const cfg = el('div', { className: 'pg-panel' });
    cfg.appendChild(el('div', { className: 'pg-panel-title' }, 'connection'));

    // build selects from keys
    const provSet = {}; for (const k of KEYS) { if (!provSet[k.provider]) provSet[k.provider] = []; provSet[k.provider].push(k); }
    const provSel = el('select', { id: 'pg-prov' });
    for (const p of Object.keys(provSet).sort()) provSel.appendChild(optEl(p, `${provName(p)} (${provSet[p].length} key(s))`));
    const keySel = el('select', { id: 'pg-key' });
    const modelFilt = el('input', { placeholder: 'Filter models…', id: 'pg-model-filter' });
    const freeCb = el('input', { type: 'checkbox', id: 'pg-free-only' });
    const freeLbl = el('label', { className: 'pg-check' }, [freeCb, el('span', {}, 'free models only')]);
    const modelSel = el('select', { id: 'pg-model' });
    const sysPrompt = el('textarea', { placeholder: 'System prompt (optional)', rows: 3, id: 'pg-sys' });
    const tempInput = el('input', { value: 0.7, type: 'number', step: 0.1 });
    const maxTokInput = el('input', { value: 256, type: 'number' });
    const streamCb = el('input', { type: 'checkbox', id: 'pg-stream' });
    const streamLbl = el('label', { className: 'pg-check' }, [streamCb, el('span', {}, 'stream')]);

    cfg.appendChild(el('div', { className: 'pg-row' }, [el('label', {}, 'provider'), provSel]));
    cfg.appendChild(el('div', { className: 'pg-row' }, [el('label', {}, 'key'), keySel]));
    cfg.appendChild(el('div', { className: 'pg-row' }, [modelFilt, freeLbl]));
    cfg.appendChild(el('div', { className: 'pg-row' }, [el('label', {}, 'model'), modelSel]));
    cfg.appendChild(el('div', { className: 'pg-row' }, [sysPrompt]));
    cfg.appendChild(el('div', { className: 'pg-row' }, [el('label', {}, 'temp'), tempInput, el('label', {}, 'max tok'), maxTokInput, streamLbl]));

    // ── right panel: console ──
    const panelChat = el('div', { className: 'pg-panel' });
    panelChat.appendChild(el('div', { className: 'pg-panel-title' }, 'console'));

    const messagesBox = el('textarea', { placeholder: 'Message…  (⌘/Ctrl+Enter to send)', rows: 3, id: 'pg-msg' });
    const sendBtn = btnEl('Send (⌘/Ctrl+Enter)', sendChat);
    const quickBtn = btnEl('Quick test (16t)', () => { messagesBox.value = 'say hi'; maxTokInput.value = 16; sendChat(); });
    const stopBtn = btnEl('Stop', stopChat);
    const hint = el('div', { className: 'hint-line' });
    const usage = el('div', { className: 'usage-strip' });
    const msgArea = el('div', { className: 'msg-area' });
    const logTable = el('table', { className: 'log-table grid' });

    panelChat.appendChild(hint);
    panelChat.appendChild(msgArea);
    panelChat.appendChild(el('div', { className: 'pg-row' }, [messagesBox]));
    panelChat.appendChild(el('div', { className: 'pg-row' }, [sendBtn, quickBtn, stopBtn]));
    panelChat.appendChild(usage);
    panelChat.appendChild(logTable);

    layout.appendChild(cfg);
    layout.appendChild(panelChat);
    sec.appendChild(layout);

    let curReq = null, curCtrl = null; const logs = [];
    function refreshKeyList() {
      keySel.innerHTML = '';
      const klist = provSet[provSel.value] || [];
      for (const k of klist) keySel.appendChild(optEl(mask(k.key), k.key));
      if (klist.length) modelSel.dispatchEvent(new Event('change'));
    }
    function refreshModelList() {
      const k = keySel.value; const kv = KEYS.find(x => x.key === k);
      const models = kv && kv.detail && Array.isArray(kv.detail.models) ? kv.detail.models : [];
      const q = modelFilt.value.toLowerCase();
      modelSel.innerHTML = '';
      for (const m of models.sort()) {
        if (q && !m.toLowerCase().includes(q)) continue;
        modelSel.appendChild(optEl(m));
      }
      hint.textContent = kv ? `key ${mask(kv.key)} — provider: ${provName(kv.provider)}, status: ${kv.status}, value: $${typeof (kv.value&&kv.value.cashUsd)==='number'?kv.value.cashUsd:'?'} · ${kv.value && kv.value.freeTier ? 'free-tier' : 'cash'}` : '';
    }
    provSel.addEventListener('change', refreshKeyList); keySel.addEventListener('change', refreshModelList); modelFilt.addEventListener('input', refreshModelList);
    messagesBox.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); sendChat(); } });
    refreshKeyList();

    function sendChat() {
      const provider = provSel.value; if (!provider) return alert('pick a provider');
      const key = keySel.value; if (!key) return alert('pick a key');
      const model = modelSel.value; if (!model) return alert('pick a model');
      const sys = sysPrompt.value.trim();
      const msg = messagesBox.value.trim(); if (!msg) return alert('enter a message');
      stopBtn.disabled = true; sendBtn.disabled = true;

      // simple prompt builder (provider-specific chat adapters)
      const url = chatUrl(provider, key, model);
      const headers = { 'Content-Type': 'application/json' };
      if (key.startsWith('sk-ant') || provider === 'anthropic') { headers['x-api-key'] = key; headers['anthropic-version'] = '2023-06-01'; }
      else if (provider === 'openrouter') headers['Authorization'] = `Bearer ${key}`;
      else if (provider === 'groq' || provider === 'nvidia' || provider === 'xai' || provider === 'deepseek' || provider === 'mistral' || provider === 'together' || provider === 'perplexity') headers['Authorization'] = `Bearer ${key}`;
      else if (provider === 'cerebras') headers['Authorization'] = `Bearer ${key}`;
      else if (provider === 'fireworks') headers['Authorization'] = `Bearer ${key}`;
      else if (provider === 'elevenlabs') headers['xi-api-key'] = key; // not chat
      else headers['Authorization'] = `Bearer ${key}`;

      const body = { messages: sys ? [{ role: 'system', content: sys }, { role: 'user', content: msg }] : [{ role: 'user', content: msg }], model, temperature: Number(tempInput.value), max_tokens: Number(maxTokInput.value), stream: streamCb.checked };
      if (provider === 'gemini') body.generationConfig = { maxOutputTokens: Number(maxTokInput.value) };

      const t0 = Date.now();
      curCtrl = new AbortController();
      curReq = fetch(url, { method:'POST', headers, body: JSON.stringify(body), signal: curCtrl.signal })
        .then(async res => {
          const ct = res.headers.get('content-type') || '';
          let text = '', usage = null, routedModel = null;
          if (streamCb.checked && ct.includes('text/event-stream')) {
            const reader = res.body.getReader(); const dec = new TextDecoder();
            while (true) { const { done, value } = await reader.read(); if (done) break; text += dec.decode(value, { stream: true }); }
          } else { const buf = await res.text(); text = buf; }
          // parse response loosely to extract content/usage
          let data; try { data = JSON.parse(text); } catch { data = null; }
          if (data) {
            const pick = d => (d.choices && d.choices[0] && d.choices[0].message && (d.choices[0].message.content || '')) || (d.result && d.result.response) || '';
            text = pick(data); usage = data.usage || null; routedModel = (data.model || null) || (data.choices && data.choices[0] && data.choices[0].model);
          }
          return { status: res.status, text, usage, routedModel, ms: Date.now() - t0 };
        })
        .catch(err => (err && err.name === 'AbortError')
          ? { aborted: true, ms: Date.now() - t0 }
          : { status: 0, error: err.message || err.name, ms: Date.now() - t0 });

      curReq.then(res => {
        stopBtn.disabled = false; sendBtn.disabled = false;
        if (res.aborted) return; // Stop already logged [stopped]
        msgArea.appendChild(el('div', { className: 'msg user' }, `> ${msg}`));
        if (res.error) msgArea.appendChild(el('div', { className: 'msg assistant', style: { color: '#ff8a80' } }, `⚠️ ${res.error}  [HTTP ${res.status}]`));
        else msgArea.appendChild(el('div', { className: 'msg assistant' }, res.text || '(empty)'));
        if (res.usage) usage.textContent = [`prompt: ${res.usage.prompt_tokens || '?'}`, `completion: ${res.usage.completion_tokens || '?'}`, `total: ${res.usage.total_tokens || '?'}`].join(' · ');
        if (res.routedModel) usage.textContent += `  · routed ${res.routedModel}`;
        const entry = { ts: new Date().toLocaleTimeString(), provider, model, status: res.status ? (res.error ? 'err' : 'ok') : '?', ms: res.ms };
        logs.push(entry); renderLog();
      });
    }

    function stopChat() { if (curCtrl) { try { curCtrl.abort(); } catch {} } curCtrl = null; curReq = null; msgArea.appendChild(el('div', { className: 'msg system' }, `[stopped]`)); stopBtn.disabled = false; sendBtn.disabled = false; }
    function renderLog() { logTable.innerHTML = '<thead><tr><th>Time</th><th>Provider</th><th>Model</th><th>Status</th><th>Latency</th></tr></thead>'; const tbody = el('tbody'); for (const e of logs.slice().reverse()) tbody.appendChild(el('tr', {}, [el('td',{},e.ts),el('td',{},provName(e.provider)),el('td',{},e.model),el('td',{},[el('span',{className:`status-pill ${e.status==='err'?'err':''}`},e.status)]),el('td',{},`${e.ms}ms`)])); logTable.appendChild(tbody); }

    function chatUrl(provider, key, model) {
      if (provider === 'gemini') return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
      if (provider === 'nvidia') return 'https://integrate.api.nvidia.com/v1/chat/completions';
      if (provider === 'openrouter') return 'https://openrouter.ai/api/v1/chat/completions';
      const map = { anthropic:'https://api.anthropic.com/v1/messages', groq:'https://api.groq.com/openai/v1/chat/completions', xai:'https://api.x.ai/v1/chat/completions', deepseek:'https://api.deepseek.com/v1/chat/completions', openai:'https://api.openai.com/v1/chat/completions', perplexity:'https://api.perplexity.ai/chat/completions', mistral:'https://api.mistral.ai/v1/chat/completions', cohere:'https://api.cohere.com/v1/chat', cerebras:'https://api.cerebras.ai/v1/chat/completions', fireworks:'https://api.fireworks.ai/inference/v1/chat/completions', together:'https://api.together.xyz/v1/chat/completions' };
      return map[provider] || '';
    }
  }

  function init() {
    bindData();
    renderStatStrip();
    renderKeys(); renderProviders(); renderModels(); renderPlayground();
  }

  // If AK_DATA is already set (e.g., in same-script tests), run immediately.
  if (window.AK_DATA) init();
  else window.AK = { init };
})();

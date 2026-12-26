// 口袋 · SillyTavern 扩展：角色的黑卡、小票……每个功能一整页，内容都由 API 按人设生成
(function () {
    'use strict';
    const VERSION = '1.0.0';
    const KEY = 'st_pocket';
    const ctx = () => { try { return SillyTavern.getContext(); } catch (e) { return {}; } };
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
    const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; };
    const num = v => { const n = Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0; };
    const money = (v, d = 2) => '¥' + num(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    const wan = v => { v = num(v); const a = Math.abs(v); return a >= 1e8 ? '¥' + (v / 1e8).toFixed(2) + '亿' : a >= 1e5 ? '¥' + (v / 1e4).toFixed(a >= 1e7 ? 0 : 1) + '万' : money(v); };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const toast = (m, t) => { try { window.toastr && window.toastr[t || 'info'](m, '口袋', { timeOut: 3000 }); } catch (e) { /* ignore */ } };

    /* ================= 设置 / 数据 ================= */
    const DEF = { api: { mode: 'st', url: '', key: '', model: '', temp: 0.9 }, sound: true, vib: true, data: {} };
    function S() {
        const es = ctx().extensionSettings || (window.extension_settings = window.extension_settings || {});
        if (!es[KEY]) es[KEY] = JSON.parse(JSON.stringify(DEF));
        const s = es[KEY];
        for (const k in DEF) if (s[k] === undefined) s[k] = JSON.parse(JSON.stringify(DEF[k]));
        for (const k in DEF.api) if (s.api[k] === undefined) s.api[k] = DEF.api[k];
        return s;
    }
    function save() { try { const c = ctx(); (c.saveSettingsDebounced || window.saveSettingsDebounced || (() => { }))(); } catch (e) { /* ignore */ } }
    function charKey() {
        const c = ctx();
        if (c.groupId) return 'g:' + c.groupId;
        const ch = c.characters && c.characterId != null ? c.characters[c.characterId] : null;
        return ch ? 'c:' + (ch.avatar || ch.name) : '';
    }
    function D() { const k = charKey(); if (!k) return null; const s = S(); if (!s.data[k]) s.data[k] = { receipts: [] }; return s.data[k]; }
    function charName() {
        const c = ctx();
        if (c.groupId) { const g = (c.groups || []).find(x => x.id === c.groupId); return g ? g.name : '群聊'; }
        const ch = c.characters && c.characterId != null ? c.characters[c.characterId] : null; return ch ? ch.name : '';
    }
    const userName = () => ctx().name1 || '你';
    function charAvatar() {
        const c = ctx(); const ch = c.characters && c.characterId != null ? c.characters[c.characterId] : null;
        return ch && ch.avatar ? '/thumbnail?type=avatar&file=' + encodeURIComponent(ch.avatar) : '';
    }

    /* ================= 给模型的人设和剧情 ================= */
    function sub(t) { try { const c = ctx(); return typeof c.substituteParams === 'function' ? c.substituteParams(String(t || '')) : String(t || ''); } catch (e) { return String(t || ''); } }
    const strip = t => String(t || '').replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    function persona() {
        const c = ctx();
        let ch = null; try { ch = c.characters[c.characterId]; } catch (e) { ch = null; }
        const parts = [];
        if (ch) {
            const f = [['人设', ch.description || (ch.data && ch.data.description)], ['性格', ch.personality], ['背景', ch.scenario]];
            parts.push('【角色：' + ch.name + '】\n' + f.filter(x => x[1]).map(x => x[0] + '：' + clip(strip(sub(x[1])), x[0] === '人设' ? 3500 : 800)).join('\n'));
        } else if (c.groupId) parts.push('【群聊：' + charName() + '】');
        let pd = ''; try { pd = (c.powerUserSettings && c.powerUserSettings.persona_description) || ''; } catch (e) { /* */ }
        parts.push('【用户：' + userName() + '】' + (pd ? '\n' + clip(strip(sub(pd)), 800) : ''));
        const chat = (c.chat || []).filter(m => m && !m.is_system && m.mes).slice(-8).map(m => (m.is_user ? userName() : (m.name || charName())) + '：' + clip(strip(m.mes), 360));
        if (chat.length) parts.push('【最近的剧情】\n' + chat.join('\n'));
        return parts.join('\n\n');
    }
    const BASE = () => `你是一个生活细节生成器，为角色扮演里的角色「${charName()}」生成 TA 现实生活里的物件内容。必须严格贴合人设：身份、财力、所在城市和年代、性格、爱好、和${userName()}的关系、最近的剧情。金额要符合 TA 的财力和当地物价。细节要具体、有生活感，能看出是 TA 这个人，不要套话。只输出 JSON。\n\n${persona()}`;

    /* ================= 调 API ================= */
    function parseJSON(t) {
        t = String(t || '').replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, '').replace(/^[\s\S]*?<\/(think|thinking)>/i, '');
        const m = t.match(/```(?:json)?\s*([\s\S]*?)```/); if (m) t = m[1];
        const tryP = s => { try { return JSON.parse(s); } catch (e) { try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"')); } catch (e2) { return undefined; } } };
        let v = tryP(t.trim()); if (v !== undefined) return v;
        const a = t.indexOf('{'), b = t.lastIndexOf('}'), a2 = t.indexOf('['), b2 = t.lastIndexOf(']');
        const c1 = a >= 0 && b > a ? tryP(t.slice(a, b + 1)) : undefined;
        const c2 = a2 >= 0 && b2 > a2 ? tryP(t.slice(a2, b2 + 1)) : undefined;
        if (c1 !== undefined && (c2 === undefined || a <= a2)) return c1;
        if (c2 !== undefined) return c2;
        if (c1 !== undefined) return c1;
        throw new Error('模型没按格式回（不是 JSON）：' + clip(t.replace(/\s+/g, ' '), 60));
    }
    let rlN = 0, rlKeep = null;
    function reasonLow(c) {   // 推理强度临时调到最低，生成完改回
        try {
            const st = c.chatCompletionSettings; if (!st || typeof st.reasoning_effort !== 'string') return () => { };
            if (rlN++ === 0) { rlKeep = st.reasoning_effort; st.reasoning_effort = 'min'; }
            let done = false;
            return () => { if (done) return; done = true; if (--rlN <= 0) { rlN = 0; if (rlKeep !== null && st.reasoning_effort === 'min') st.reasoning_effort = rlKeep; rlKeep = null; } };
        } catch (e) { return () => { }; }
    }
    async function rawGen(system, user, maxTokens) {
        if (typeof window.__pkMock === 'function') return window.__pkMock(system, user);
        const s = S();
        if (s.api.mode === 'custom') {
            if (!s.api.url || !s.api.model) throw new Error('自定义 API 还没填好（设置 → 生成用的 API）');
            let u = s.api.url.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, ''); if (!/\/v\d+$/.test(u)) u += '/v1';
            const r = await fetch(u + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(s.api.key ? { Authorization: 'Bearer ' + s.api.key } : {}) }, body: JSON.stringify({ model: s.api.model, temperature: Number(s.api.temp) || 0.9, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
            const tx = await r.text();
            if (!r.ok) throw new Error('API 返回 ' + r.status + '：' + clip(tx.replace(/\s+/g, ' '), 100));
            let j; try { j = JSON.parse(tx); } catch (e) { throw new Error('API 返回的不是 JSON'); }
            const out = j && j.choices && j.choices[0] && ((j.choices[0].message && j.choices[0].message.content) || j.choices[0].text);
            if (!out) throw new Error('API 没有返回内容'); return out;
        }
        const c = ctx();
        if (typeof c.generateRaw !== 'function') throw new Error('这个酒馆版本不支持后台生成，请在设置里改用自定义 API');
        try { const api = (document.getElementById('main_api') || {}).value || c.mainApi || 'openai'; const el = document.getElementById(api === 'openai' ? 'openai_max_tokens' : 'amount_gen'); const mine = Number(el && el.value) || 0; if (mine > maxTokens) maxTokens = mine; } catch (e) { /* ignore */ }
        const back = reasonLow(c);
        try {
            const r = await (c.generateRaw.length === 0 ? c.generateRaw({ prompt: user, systemPrompt: system, responseLength: maxTokens }) : c.generateRaw(user, null, false, false, system, maxTokens));
            const out = typeof r === 'object' && r ? (r.text || r.content || '') : String(r || '');
            if (!out.trim()) throw new Error('模型回了空白（可能是思考用完了回复长度，把酒馆回复长度调大试试）');
            return out;
        } catch (e) {
            const m = String((e && e.message) || e);
            if (/no message generated/i.test(m)) throw new Error('模型只顾思考没写正文，把酒馆的回复长度调大或关掉推理再试');
            throw e;
        } finally { back(); }
    }
    let busy = 0;
    async function gen(what, task, maxTokens = 2000) {
        if (!charKey()) throw new Error('先打开一个角色的聊天');
        busy++; drawBusy();
        const sb = window.SpeedBall && window.SpeedBall.ext; let sbOn = false, out = null;
        try { sbOn = !!(sb && sb.start('口袋·' + what)); } catch (e) { sbOn = false; }
        try {
            const t = await rawGen(BASE(), task + '\n\n只输出 JSON，不要解释，不要代码块以外的文字。', maxTokens);
            out = t; return parseJSON(t);
        } finally { busy--; drawBusy(); if (sbOn) { try { sb.end(out); } catch (e) { /* ignore */ } } }
    }

    /* ================= 各部分的生成 ================= */
    const TASK = {
        card: () => `生成 ${charName()} 名下的一张黑卡（顶级信用卡）。JSON：{"bank":"发卡行（贴合 TA 所在地区，可以是真实或虚构的银行）","tier":"卡种英文名，如 CENTURION / INFINITE / WORLD ELITE","holder":"卡面上 TA 的姓名（拼音或英文大写）","last4":"卡号后四位","expiry":"MM/YY","since":"开卡年份","limit":额度数字,"used":本月已用数字,"points":积分数字,"slogan":"卡背上一句 TA 风格的话（10~20字）","sign":"TA 的签名（中文名或英文名）"}`,
        tx: () => `生成 ${charName()} 这张黑卡最近的 10 条消费记录，按时间从新到旧，至少两三条和${userName()}或最近的剧情有关（为${userName()}买的、和${userName()}一起的），其余是 TA 的日常。JSON 数组：[{"time":"MM-DD HH:mm","merchant":"商户名","cat":"餐饮/购物/出行/娱乐/生活/礼物/其他 选一","amount":金额数字,"note":"一句话细节，带出 TA 的习惯或心思（15~30字）"}]`,
        bill: () => `生成 ${charName()} 这张黑卡本月的账单。JSON：{"month":"YYYY年M月","total":本期应还数字,"due":"还款日 M月D日","cats":[{"name":"分类","amount":金额}]（4~6 类）,"top":"本月消费最多的商户","comment":"银行客户经理的一句贴心备注（结合 TA 的消费习惯，可以略带调侃，20~40字）","memo":"TA 自己看账单时心里的一句话（10~30字）"}`,
        sub: () => `${charName()} 给${userName()}办了一张这张黑卡的副卡。JSON：{"limit":副卡额度数字（可以是不限额时填 0）,"used":本月已用数字,"since":"开通日期 YYYY.MM.DD","why":"TA 当时给副卡时说的话（贴合 TA 的说话方式，20~50字）","rule":"TA 立下的一条用卡规矩（10~25字）","recent":[{"time":"MM-DD HH:mm","merchant":"商户","amount":金额,"react":"TA 收到这笔消费短信提醒时的反应或心里话（10~30字）"}]（4~5 条，是${userName()}用副卡的消费）}`,
        perks: () => `生成 ${charName()} 这张黑卡的专属权益和 TA 实际怎么用它们。JSON 数组（5 条）：[{"name":"权益名（4~8字）","desc":"权益内容（15~30字）","use":"TA 是怎么用的 / 用没用过（10~30字，带点人设）","icon":"plane/hotel/dine/car/gift/star/shield/golf 选一"}]`,
        receipt: (hint, tx) => `生成一张 ${charName()} 的购物小票${tx ? `，对应这笔消费：${tx.time} ${tx.merchant} ${money(tx.amount)}（${tx.note || ''}），合计必须等于 ${num(tx.amount)}` : ''}${hint ? `。要求：${hint}` : '。内容是 TA 最近买的东西（可以和最近的剧情或' + userName() + '有关）'}。JSON：{"store":"店名","branch":"门店 / 分店","addr":"地址","time":"YYYY-MM-DD HH:mm","no":"单号","cashier":"收银员","items":[{"name":"商品名","qty":数量,"price":单价}]（3~8 件，具体到品牌型号或口味）,"discount":优惠金额数字（没有填 0）,"total":实付数字,"pay":"支付方式（如 黑卡 尾号XXXX / 微信 / 现金）","slogan":"小票底部店家的标语","note":"小票背面 TA 随手写下的一句话（贴合人设和剧情，10~30字）"}`,
    };
    // 把模型给的内容整理一下，缺的补上
    const fix = {
        card: v => ({ bank: v.bank || 'PRIVATE BANK', tier: String(v.tier || 'CENTURION').toUpperCase(), holder: String(v.holder || charName()).toUpperCase(), last4: String(v.last4 || '8888').replace(/\D/g, '').slice(-4).padStart(4, '0'), expiry: v.expiry || '09/31', since: v.since || '2019', limit: num(v.limit), used: num(v.used), points: num(v.points), slogan: v.slogan || '', sign: v.sign || charName() }),
        tx: v => (Array.isArray(v) ? v : (v.list || v.items || [])).slice(0, 14).map(x => ({ time: x.time || '', merchant: x.merchant || '商户', cat: x.cat || '其他', amount: num(x.amount), note: x.note || '' })),
        bill: v => ({ month: v.month || '', total: num(v.total), due: v.due || '', cats: (v.cats || []).map(x => ({ name: x.name || '其他', amount: num(x.amount) })).filter(x => x.amount > 0), top: v.top || '', comment: v.comment || '', memo: v.memo || '' }),
        sub: v => ({ limit: num(v.limit), used: num(v.used), since: v.since || '', why: v.why || '', rule: v.rule || '', recent: (v.recent || []).map(x => ({ time: x.time || '', merchant: x.merchant || '', amount: num(x.amount), react: x.react || '' })) }),
        perks: v => (Array.isArray(v) ? v : (v.list || [])).slice(0, 8).map(x => ({ name: x.name || '', desc: x.desc || '', use: x.use || '', icon: x.icon || 'star' })),
        receipt: v => {
            const items = (v.items || []).map(x => ({ name: x.name || '商品', qty: Math.max(1, num(x.qty) || 1), price: num(x.price) }));
            const sum = items.reduce((a, x) => a + x.qty * x.price, 0);
            return { store: v.store || '便利店', branch: v.branch || '', addr: v.addr || '', time: v.time || new Date().toISOString().slice(0, 16).replace('T', ' '), no: String(v.no || Date.now()).slice(-14), cashier: v.cashier || '01', items, sum, discount: num(v.discount), total: num(v.total) || Math.max(0, sum - num(v.discount)), pay: v.pay || '', slogan: v.slogan || '谢谢惠顾', note: v.note || '', at: Date.now() };
        },
    };
    async function make(part, ...a) {
        const d = D(); if (!d) throw new Error('先打开一个角色的聊天');
        const v = fix[part](await gen({ card: '黑卡', tx: '消费记录', bill: '账单', sub: '副卡', perks: '权益', receipt: '小票' }[part], TASK[part](...a), part === 'receipt' ? 1500 : 2000));
        if (part === 'receipt') { const tx = a[1]; if (tx) { v.total = num(tx.amount); if (!v.pay && d.card) v.pay = '黑卡 尾号' + d.card.last4; } d.receipts = [v, ...(d.receipts || [])].slice(0, 30); }
        else d[part] = v;
        save(); return v;
    }

    /* ================= 声音 / 震动 ================= */
    let AC = null;
    const ac = () => { try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; } catch (e) { return null; } };
    function noise(a, len) { const b = a.createBuffer(1, Math.max(1, Math.floor(a.sampleRate * len)), a.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
    // 热敏打印机：马达低鸣 + 一串细密的咔哒声
    function printSound(sec) {
        if (!S().sound) return () => { };
        const a = ac(); if (!a) return () => { };
        const t0 = a.currentTime + 0.02, end = t0 + sec;
        const out = a.createGain(); out.gain.value = 0.5; out.connect(a.destination);
        const mo = a.createOscillator(); mo.type = 'sawtooth'; mo.frequency.value = 118;
        const mf = a.createBiquadFilter(); mf.type = 'lowpass'; mf.frequency.value = 420;
        const mg = a.createGain(); mg.gain.setValueAtTime(0, t0); mg.gain.linearRampToValueAtTime(0.09, t0 + 0.06); mg.gain.setValueAtTime(0.09, end - 0.05); mg.gain.linearRampToValueAtTime(0, end);
        mo.connect(mf); mf.connect(mg); mg.connect(out); mo.start(t0); mo.stop(end + 0.05);
        const nb = noise(a, 0.012);
        for (let t = t0; t < end; t += 0.021 + Math.random() * 0.012) {
            const s = a.createBufferSource(); s.buffer = nb; s.playbackRate.value = 0.8 + Math.random() * 0.5;
            const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600 + Math.random() * 1600; f.Q.value = 1.4;
            const g = a.createGain(); g.gain.setValueAtTime(0.16 + Math.random() * 0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.011);
            s.connect(f); f.connect(g); g.connect(out); s.start(t);
        }
        return () => { try { out.gain.setTargetAtTime(0, a.currentTime, 0.02); } catch (e) { /* ignore */ } };
    }
    function tearSound() {
        if (!S().sound) return; const a = ac(); if (!a) return; const t = a.currentTime + 0.01;
        const s = a.createBufferSource(); s.buffer = noise(a, 0.32);
        const f = a.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(5200, t + 0.28);
        const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.04); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        s.connect(f); f.connect(g); g.connect(a.destination); s.start(t);
    }
    function ding() {
        if (!S().sound) return; const a = ac(); if (!a) return; const t = a.currentTime + 0.01;
        [1318.5, 1975.5].forEach((fr, i) => { const o = a.createOscillator(); o.type = 'sine'; o.frequency.value = fr; const g = a.createGain(); g.gain.setValueAtTime(0.0001, t + i * 0.09); g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.09 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.6); o.connect(g); g.connect(a.destination); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.7); });
    }
    function swipeSound() {
        if (!S().sound) return; const a = ac(); if (!a) return; const t = a.currentTime + 0.01;
        const s = a.createBufferSource(); s.buffer = noise(a, 0.22);
        const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(3000, t + 0.18);
        const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        s.connect(f); f.connect(g); g.connect(a.destination); s.start(t);
    }
    const vib = p => { try { if (S().vib && navigator.vibrate) navigator.vibrate(p); } catch (e) { /* ignore */ } };

    /* ================= 图标 ================= */
    const SVG = (p, w = 22) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
    const I = {
        card: SVG('<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 9.5h19M6 15h4"/>'),
        receipt: SVG('<path d="M6 3h12v18l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4L6 21z"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
        set: SVG('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
        back: SVG('<path d="M15 5l-7 7 7 7"/>'),
        close: SVG('<path d="M6 6l12 12M18 6L6 18"/>'),
        redo: SVG('<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/>', 18),
        print: SVG('<path d="M6 9V3h12v6M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/><path d="M6 14h12v7H6z"/>', 18),
        chev: SVG('<path d="M9 5l7 7-7 7"/>', 16),
        plane: SVG('<path d="M10.5 13.5L3 11l1.5-1.5 8 1L17 6a2 2 0 013 3l-4.5 4.5 1 8L15 23l-2.5-7.5L9 19v3l-1.5 1L6 19l-4-1.5L3 16h3z"/>', 20),
        hotel: SVG('<path d="M3 21V7l9-4 9 4v14M9 21v-5h6v5M8 10h.01M12 10h.01M16 10h.01"/>', 20),
        dine: SVG('<path d="M7 3v8a2 2 0 002 2v8M7 3v6M11 3v6M17 21V3c-2 1-3 4-3 7h3"/>', 20),
        car: SVG('<path d="M5 17h14v-4l-2-5H7l-2 5zM5 17v2M19 17v2M7.5 14h.01M16.5 14h.01"/>', 20),
        gift: SVG('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M5 12v9h14v-9M12 8c-1.5-3-5-3-5-1s5 1 5 1 5 1 5-1-3.5-2-5 1"/>', 20),
        star: SVG('<path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.5 6.5 20.4l1-6.3L3 9.7l6.2-.9z"/>', 20),
        shield: SVG('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>', 20),
        golf: SVG('<path d="M12 18V3l7 3-7 3M8 21c0-1.7 1.8-3 4-3s4 1.3 4 3"/>', 20),
    };

    /* ================= 页面框架（整页、推入动画） ================= */
    let root = null, stack = [];
    function open() {
        if (!charKey()) { toast('先打开一个角色的聊天', 'warning'); return; }
        if (root) return;
        root = document.createElement('div'); root.id = 'pk-root';
        root.innerHTML = '<div class="pk-stage"></div>';
        document.body.appendChild(root);
        requestAnimationFrame(() => root.classList.add('pk-in'));
        stack = []; push('home');
    }
    function close() {
        if (!root) return; const r = root; root = null; stack = [];
        r.classList.remove('pk-in'); r.classList.add('pk-out'); setTimeout(() => r.remove(), 320);
    }
    function push(id, arg) {
        const st = root.querySelector('.pk-stage');
        const pg = document.createElement('div'); pg.className = 'pk-page pk-p-' + id; pg.dataset.id = id;
        st.appendChild(pg); stack.push({ id, arg, el: pg });
        render(pg, id, arg);
        if (stack.length > 1) { const prev = stack[stack.length - 2].el; prev.classList.add('pk-under'); pg.classList.add('pk-enter'); requestAnimationFrame(() => requestAnimationFrame(() => pg.classList.remove('pk-enter'))); }
    }
    function pop() {
        if (stack.length <= 1) { close(); return; }
        const cur = stack.pop(); const prev = stack[stack.length - 1];
        prev.el.classList.remove('pk-under'); cur.el.classList.add('pk-leave');
        setTimeout(() => cur.el.remove(), 330);
        if (prev.id === 'home') render(prev.el, 'home');
    }
    function head(title, subt, right = '') {
        return `<div class="pk-top"><button type="button" class="pk-rb pk-back">${stack.length > 1 ? I.back : I.close}</button><div class="pk-sp"></div>${right}</div><div class="pk-h1">${esc(title)}</div>${subt ? `<div class="pk-subt">${esc(subt)}</div>` : ''}`;
    }
    function render(pg, id, arg) {
        const P = PAGES[id]; if (!P) return;
        pg.innerHTML = `<div class="pk-scroll">${P.html(arg)}</div>`;
        pg.querySelector('.pk-back').addEventListener('click', () => { vib(8); pop(); });
        P.bind && P.bind(pg, arg);
    }
    const redraw = () => { const t = stack[stack.length - 1]; if (t) render(t.el, t.id, t.arg); };
    function drawBusy() { if (!root) return; root.classList.toggle('pk-busy', busy > 0); }
    const spinner = t => `<div class="pk-load"><i></i><i></i><i></i><span>${esc(t)}</span></div>`;

    /* ================= 首页 ================= */
    const MODULES = [
        { id: 'card', name: '黑卡', note: d => d.card ? `${d.card.tier} · 尾号 ${d.card.last4}` : '还没开卡' },
        { id: 'receipt', name: '小票', note: d => (d.receipts || []).length ? `${d.receipts.length} 张 · ${d.receipts[0].store}` : '打印 TA 的购物小票' },
        { id: 'set', name: '设置', note: () => S().api.mode === 'custom' ? '自定义 API' : '酒馆当前 API' },
    ];
    const PAGES = {};
    PAGES.home = {
        html: () => {
            const d = D() || {}; const av = charAvatar();
            return head('口袋', '') + `<div class="pk-who">${av ? `<img src="${esc(av)}" alt="" onerror="this.remove()">` : ''}<div><b>${esc(charName())}</b><small>翻翻 TA 口袋里的东西</small></div></div>
<div class="pk-grid">${MODULES.map((m, i) => `<button type="button" class="pk-tile" data-go="${m.id}" style="animation-delay:${i * 60}ms"><span class="pk-ti">${I[m.id]}</span><b>${m.name}</b><small>${esc(m.note(d))}</small></button>`).join('')}</div>
<div class="pk-foot">口袋 ${VERSION} · 内容都按当前角色的人设和剧情生成，每个角色各存一份</div>`;
        },
        bind: pg => pg.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { vib(8); push(b.dataset.go); })),
    };

    /* ================= 黑卡 ================= */
    const TABS = [['tx', '消费'], ['bill', '账单'], ['sub', '副卡'], ['perks', '权益']];
    let tab = 'tx';
    const cardFace = c => `<div class="pk-cw"><div class="pk-card" data-flip="0">
<div class="pk-face pk-front"><i class="pk-shine"></i><i class="pk-grain"></i>
 <div class="pk-cr1"><span class="pk-bank">${esc(c.bank)}</span><span class="pk-tier">${esc(c.tier)}</span></div>
 <div class="pk-chip"><svg viewBox="0 0 46 36"><rect x=".5" y=".5" width="45" height="35" rx="6" fill="url(#pkg)" stroke="rgba(0,0,0,.25)"/><path d="M0 12h14M0 24h14M32 12h14M32 24h14M14 0v36M32 0v36M14 18h18" stroke="rgba(60,40,0,.35)" fill="none"/><defs><linearGradient id="pkg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3dfa2"/><stop offset=".5" stop-color="#c9a85a"/><stop offset="1" stop-color="#8f7232"/></linearGradient></defs></svg><svg class="pk-nfc" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 7a7 7 0 010 10M12 4.5a11 11 0 010 15M16 2a15 15 0 010 20"/></svg></div>
 <div class="pk-no">••••&nbsp;&nbsp;••••&nbsp;&nbsp;••••&nbsp;&nbsp;<b>${esc(c.last4)}</b></div>
 <div class="pk-cr3"><div><small>CARD HOLDER</small><b>${esc(c.holder)}</b></div><div><small>VALID THRU</small><b>${esc(c.expiry)}</b></div><span class="pk-mc"><i></i><i></i></span></div>
</div>
<div class="pk-face pk-backf"><i class="pk-stripe"></i><div class="pk-sig"><span>${esc(c.sign)}</span><em>•••</em></div><div class="pk-slog">${esc(c.slogan)}</div><div class="pk-bk2"><span>MEMBER SINCE ${esc(c.since)}</span><span>${esc(c.bank)}</span></div></div>
</div></div>`;
    const blankCard = () => `<div class="pk-cw"><div class="pk-card pk-blank"><div class="pk-face pk-front"><i class="pk-shine"></i><i class="pk-grain"></i><div class="pk-blank-t">${busy ? '正在为 TA 开卡…' : '点下面「开卡」<br>按 TA 的人设生成一张黑卡'}</div></div></div></div>`;
    function cardStats(c) {
        const left = Math.max(0, c.limit - c.used), pct = c.limit ? Math.min(100, c.used / c.limit * 100) : 0;
        return `<div class="pk-box pk-stat"><div class="pk-st3"><div><small>本月已用</small><b data-count="${c.used}" data-wan="1">¥0</b></div><div><small>可用额度</small>${c.limit ? `<b data-count="${left}" data-wan="1">¥0</b>` : '<b>无上限</b>'}</div><div><small>积分</small><b data-count="${c.points}" data-int="1" data-wan="1">0</b></div></div>
<div class="pk-bar"><i style="--w:${pct.toFixed(1)}%"></i></div><div class="pk-cap"><span>额度 ${c.limit ? wan(c.limit) : '无上限'}</span><span>${pct.toFixed(0)}%</span></div></div>`;
    }
    const catIc = { 餐饮: 'dine', 购物: 'gift', 出行: 'car', 娱乐: 'star', 生活: 'hotel', 礼物: 'gift', 其他: 'star' };
    function tabBody(t, d) {
        const v = d[t]; const label = { tx: '消费记录', bill: '账单', sub: '副卡', perks: '权益' }[t];
        if (!v) return `<div class="pk-box pk-empty">${busy ? spinner('正在生成' + label + '…') : `<p>还没有${label}</p><button type="button" class="pk-pill" data-gen="${t}">生成${label}</button>`}</div>`;
        const redo = `<button type="button" class="pk-redo" data-gen="${t}">${I.redo}<span>重新生成</span></button>`;
        if (t === 'tx') return `<div class="pk-hd"><span>最近 ${v.length} 笔 · 点一笔打印小票</span>${redo}</div><div class="pk-box pk-list">${v.map((x, i) => `<button type="button" class="pk-tx pk-rise" style="animation-delay:${i * 45}ms" data-tx="${i}"><span class="pk-txi">${I[catIc[x.cat] || 'star']}</span><span class="pk-txm"><b>${esc(x.merchant)}</b><small>${esc(x.time)} · ${esc(x.cat)}</small>${x.note ? `<em>${esc(x.note)}</em>` : ''}</span><span class="pk-txa">-${money(x.amount)}</span></button>`).join('')}</div>`;
        if (t === 'bill') {
            const tot = v.cats.reduce((a, x) => a + x.amount, 0) || 1; const R = 54, C = 2 * Math.PI * R; let acc = 0;
            const shades = ['#1c1c1e', '#48484a', '#8e8e93', '#b8964f', '#c7c7cc', '#e0cf9f'];
            const arcs = v.cats.map((x, i) => { const len = x.amount / tot * C; const s = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${shades[i % 6]}" stroke-width="16" stroke-dasharray="${len.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}" class="pk-arc" style="animation-delay:${i * 120}ms"/>`; acc += len; return s; }).join('');
            return `<div class="pk-hd"><span>${esc(v.month)}账单</span>${redo}</div><div class="pk-box pk-bill"><div class="pk-ring"><svg viewBox="0 0 140 140"><g transform="rotate(-90 70 70)">${arcs}</g></svg><div><small>本期应还</small><b data-count="${v.total}" data-wan="1">¥0</b><small>${v.due ? '还款日 ' + esc(v.due) : ''}</small></div></div>
<div class="pk-legend">${v.cats.map((x, i) => `<div class="pk-rise" style="animation-delay:${200 + i * 60}ms"><i style="background:${shades[i % 6]}"></i><span>${esc(x.name)}</span><b>${money(x.amount)}</b><em>${(x.amount / tot * 100).toFixed(0)}%</em></div>`).join('')}</div></div>
${v.top ? `<div class="pk-box pk-kv"><span>本月最多</span><b>${esc(v.top)}</b></div>` : ''}
${v.comment ? `<div class="pk-box pk-note"><small>客户经理备注</small><p>${esc(v.comment)}</p></div>` : ''}
${v.memo ? `<div class="pk-box pk-note pk-hand"><small>TA 看账单时</small><p>${esc(v.memo)}</p></div>` : ''}`;
        }
        if (t === 'sub') {
            const c = d.card || {}; const pct = v.limit ? Math.min(100, v.used / v.limit * 100) : 0;
            return `<div class="pk-hd"><span>${esc(userName())} 的副卡</span>${redo}</div>
<div class="pk-subcard"><i class="pk-shine"></i><div class="pk-cr1"><span class="pk-bank">${esc(c.bank || '')}</span><span class="pk-tier">SUPPLEMENTARY</span></div><div class="pk-no">••••&nbsp;&nbsp;••••&nbsp;&nbsp;••••&nbsp;&nbsp;<b>${esc(String((Number(c.last4) || 1234) + 17).slice(-4).padStart(4, '0'))}</b></div><div class="pk-cr3"><div><small>CARD HOLDER</small><b>${esc(userName())}</b></div><div><small>SINCE</small><b>${esc(v.since)}</b></div></div></div>
<div class="pk-box pk-stat"><div class="pk-st3" style="grid-template-columns:1fr 1fr"><div><small>本月已用</small><b data-count="${v.used}">¥0</b></div><div><small>副卡额度</small><b>${v.limit ? money(v.limit, 0) : '不限'}</b></div></div>${v.limit ? `<div class="pk-bar"><i style="--w:${pct.toFixed(1)}%"></i></div>` : ''}</div>
${v.why ? `<div class="pk-box pk-note pk-hand"><small>TA 给你卡的时候说</small><p>「${esc(v.why)}」</p></div>` : ''}
${v.rule ? `<div class="pk-box pk-kv"><span>用卡规矩</span><b>${esc(v.rule)}</b></div>` : ''}
<div class="pk-h3">你最近刷的 · TA 收到短信时</div><div class="pk-box pk-list">${v.recent.map((x, i) => `<div class="pk-tx pk-rise" style="animation-delay:${i * 60}ms"><span class="pk-txm"><b>${esc(x.merchant)}</b><small>${esc(x.time)}</small>${x.react ? `<em class="pk-react">${esc(x.react)}</em>` : ''}</span><span class="pk-txa">-${money(x.amount)}</span></div>`).join('')}</div>`;
        }
        if (t === 'perks') return `<div class="pk-hd"><span>专属权益</span>${redo}</div><div class="pk-perks">${v.map((x, i) => `<div class="pk-perk pk-rise" style="animation-delay:${i * 70}ms"><span class="pk-pi">${I[x.icon] || I.star}</span><div><b>${esc(x.name)}</b><p>${esc(x.desc)}</p>${x.use ? `<em>${esc(x.use)}</em>` : ''}</div></div>`).join('')}</div>`;
        return '';
    }
    PAGES.card = {
        html: () => {
            const d = D() || {}; const c = d.card;
            return head('黑卡', c ? `${c.bank} · ${c.tier}` : charName(), c ? `<button type="button" class="pk-rb pk-regen" title="重新开卡">${I.redo}</button>` : '') +
                (c ? cardFace(c) : blankCard()) + (c ? `<div class="pk-tip">点卡片翻面 · 按住拖动看光泽</div>` + cardStats(c) +
                    `<div class="pk-tabs">${TABS.map(([k, n]) => `<button type="button" data-tab="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('')}<i class="pk-ind"></i></div><div class="pk-tabc">${tabBody(tab, d)}</div>`
                    : `<button type="button" class="pk-btn" data-open="1" ${busy ? 'disabled' : ''}>${busy ? '开卡中…' : '开卡'}</button>`);
        },
        bind: (pg) => {
            const d = D() || {};
            const card = pg.querySelector('.pk-card:not(.pk-blank)');
            if (card) bindCard(card);
            countUp(pg);
            const ind = pg.querySelector('.pk-ind'); const place = () => { const b = pg.querySelector('.pk-tabs .on'); if (b && ind) { ind.style.width = b.offsetWidth + 'px'; ind.style.transform = `translateX(${b.offsetLeft}px)`; } };
            if (ind) { ind.style.transition = 'none'; place(); requestAnimationFrame(() => { ind.style.transition = ''; }); }
            pg.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
                if (tab === b.dataset.tab) return; tab = b.dataset.tab; vib(6);
                pg.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); place();
                const box = pg.querySelector('.pk-tabc'); box.classList.remove('pk-swap'); void box.offsetWidth; box.innerHTML = tabBody(tab, D() || {}); box.classList.add('pk-swap'); bindTab(pg); countUp(box);
                if (!(D() || {})[tab] && !busy) genPart(tab);
            }));
            const op = pg.querySelector('[data-open]'); if (op) op.addEventListener('click', () => openCard());
            const rg = pg.querySelector('.pk-regen'); if (rg) rg.addEventListener('click', () => { if (busy) return toast('还在生成，稍等'); if (confirm('重新开卡？卡面、消费、账单、副卡、权益都会重新生成')) openCard(true); });
            bindTab(pg);
            if (d.card && !d[tab] && !busy) genPart(tab);
        },
    };
    function bindTab(pg) {
        pg.querySelectorAll('.pk-tabc [data-gen]').forEach(b => b.addEventListener('click', () => { if (busy) return toast('还在生成，稍等'); vib(8); genPart(b.dataset.gen); }));
        pg.querySelectorAll('[data-tx]').forEach(b => b.addEventListener('click', () => { vib(10); const tx = ((D() || {}).tx || [])[Number(b.dataset.tx)]; if (tx) push('receipt', { tx }); }));
    }
    async function genPart(t) {
        const pg = cur('card'); const box0 = pg && pg.querySelector('.pk-tabc');
        if (box0 && tab === t) box0.innerHTML = `<div class="pk-box pk-empty">${spinner('TA 的' + { tx: '消费记录', bill: '账单', sub: '副卡', perks: '权益' }[t] + '生成中…')}</div>`;
        try { await make(t); vib([10, 40, 10]); } catch (e) { toast(e.message || String(e), 'error'); }
        const p2 = cur('card'); if (p2 && tab === t) { const box = p2.querySelector('.pk-tabc'); box.classList.remove('pk-swap'); void box.offsetWidth; box.innerHTML = tabBody(t, D() || {}); box.classList.add('pk-swap'); bindTab(p2); countUp(box); }
    }
    async function openCard(again) {
        const d = D(); if (!d) return;
        if (again) { delete d.tx; delete d.bill; delete d.sub; delete d.perks; }
        const pg = cur('card'); if (pg) { const cw = pg.querySelector('.pk-cw'); if (cw) cw.classList.add('pk-forging'); const b = pg.querySelector('[data-open]'); if (b) { b.disabled = true; b.textContent = '开卡中…'; } }
        try {
            await make('card'); swipeSound(); vib([12, 60, 18]);
            const p = cur('card'); if (p) { render(p, 'card'); const c = p.querySelector('.pk-card'); if (c) { c.classList.add('pk-deal'); setTimeout(() => c.classList.remove('pk-deal'), 1200); } }
        } catch (e) { toast(e.message || String(e), 'error'); const p = cur('card'); if (p) render(p, 'card'); }
    }
    const cur = id => { const t = stack[stack.length - 1]; return root && t && t.id === id ? t.el : null; };
    // 卡片：拖动倾斜 + 光泽跟着走，点一下翻面
    function bindCard(card) {
        let sx = 0, sy = 0, moved = false, down = false, flip = false;
        const set = (rx, ry, px, py) => { card.style.setProperty('--rx', rx + 'deg'); card.style.setProperty('--ry', ry + 'deg'); card.style.setProperty('--px', px + '%'); card.style.setProperty('--py', py + '%'); };
        const at = e => { const r = card.getBoundingClientRect(); const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)); set((0.5 - y) * 18, (x - 0.5) * 24, x * 100, y * 100); };
        card.addEventListener('pointerdown', e => { down = true; moved = false; sx = e.clientX; sy = e.clientY; card.classList.add('pk-hold'); try { card.setPointerCapture(e.pointerId); } catch (x) { /* */ } at(e); });
        card.addEventListener('pointermove', e => { if (!down) return; if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 8) moved = true; at(e); });
        const up = () => { if (!down) return; down = false; card.classList.remove('pk-hold'); set(0, 0, 50, 50); if (!moved) { flip = !flip; card.classList.toggle('pk-flipped', flip); vib(8); swipeSound(); } };
        card.addEventListener('pointerup', up); card.addEventListener('pointercancel', up);
    }
    function countUp(scope) {
        scope.querySelectorAll('[data-count]').forEach(el => {
            const to = num(el.dataset.count), isInt = !!el.dataset.int, t0 = performance.now(), dur = 1100;
            const f = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3), v = to * e; el.textContent = isInt ? (el.dataset.wan && to >= 1e5 ? (v / 1e4).toFixed(1) + '万' : Math.round(v).toLocaleString('en-US')) : el.dataset.wan ? wan(v) : money(v); if (k < 1 && el.isConnected) requestAnimationFrame(f); };
            requestAnimationFrame(f);
        });
    }

    /* ================= 小票 ================= */
    function receiptHTML(r) {
        const line = '<div class="pk-dash"></div>';
        const bars = (() => { let s = '', x = 0; const src = String(r.no) + '7391'; for (let i = 0; i < 44; i++) { const w = 1 + (src.charCodeAt(i % src.length) + i * 7) % 3; if (i % 2 === 0) s += `<rect x="${x}" y="0" width="${w}" height="34"/>`; x += w; } return `<svg viewBox="0 0 ${x} 34" preserveAspectRatio="none">${s}</svg>`; })();
        return `<div class="pk-rc">
<div class="pk-rc-store">${esc(r.store)}</div>${r.branch ? `<div class="pk-rc-c">${esc(r.branch)}</div>` : ''}${r.addr ? `<div class="pk-rc-c">${esc(r.addr)}</div>` : ''}
${line}<div class="pk-rc-kv"><span>单号</span><span>${esc(r.no)}</span></div><div class="pk-rc-kv"><span>时间</span><span>${esc(r.time)}</span></div><div class="pk-rc-kv"><span>收银员</span><span>${esc(r.cashier)}</span></div>${line}
<div class="pk-rc-row pk-rc-th"><span>商品</span><span>数量</span><span>金额</span></div>
${r.items.map(x => `<div class="pk-rc-row"><span>${esc(x.name)}</span><span>×${x.qty}</span><span>${(x.qty * x.price).toFixed(2)}</span></div>`).join('')}
${line}<div class="pk-rc-kv"><span>小计</span><span>${r.sum.toFixed(2)}</span></div>${r.discount ? `<div class="pk-rc-kv"><span>优惠</span><span>-${r.discount.toFixed(2)}</span></div>` : ''}
<div class="pk-rc-kv pk-rc-tot"><span>实付</span><span>${money(r.total)}</span></div>${r.pay ? `<div class="pk-rc-kv"><span>支付</span><span>${esc(r.pay)}</span></div>` : ''}
${line}<div class="pk-rc-c pk-rc-slog">${esc(r.slogan)}</div><div class="pk-rc-bar">${bars}</div><div class="pk-rc-c pk-rc-no">${esc(r.no)}</div>
${r.note ? `<div class="pk-rc-note">${esc(r.note)}</div>` : ''}
</div>`;
    }
    PAGES.receipt = {
        html: arg => {
            const d = D() || {}; const L = d.receipts || [];
            return head('小票', arg && arg.tx ? `${arg.tx.merchant} · ${money(arg.tx.amount)}` : charName() + ' 的购物小票') +
                `<div class="pk-printer"><div class="pk-pr-body"><i class="pk-pr-led"></i><span>THERMAL · 58mm</span></div><div class="pk-pr-slot"></div><div class="pk-feed"><div class="pk-paper"></div></div></div>
${arg && arg.tx ? '' : `<div class="pk-inp"><input type="text" class="pk-hint" placeholder="想看 TA 买了什么？（可不填）" maxlength="60"></div>`}
<button type="button" class="pk-btn pk-go">${I.print}<span>${arg && arg.tx ? '打印这笔的小票' : '打印一张'}</span></button>
${L.length ? `<div class="pk-h3">以前的小票 · ${L.length} 张</div><div class="pk-box pk-list">${L.map((r, i) => `<button type="button" class="pk-tx pk-old" data-r="${i}"><span class="pk-txi">${I.receipt}</span><span class="pk-txm"><b>${esc(r.store)}</b><small>${esc(r.time)} · ${r.items.length} 件</small></span><span class="pk-txa">${money(r.total)}</span></button>`).join('')}</div>` : ''}`;
        },
        bind: (pg, arg) => {
            const go = pg.querySelector('.pk-go');
            go.addEventListener('click', async () => {
                if (busy) return toast('还在生成，稍等');
                ac();   // 先在点击里解锁声音
                const hint = (pg.querySelector('.pk-hint') || {}).value || '';
                go.disabled = true; go.classList.add('pk-wait'); go.querySelector('span').textContent = '店员在打单…';
                pg.querySelector('.pk-printer').classList.add('pk-warm');
                let r; try { r = await make('receipt', hint.trim(), arg && arg.tx); } catch (e) { toast(e.message || String(e), 'error'); go.disabled = false; go.classList.remove('pk-wait'); go.querySelector('span').textContent = '再试一次'; pg.querySelector('.pk-printer').classList.remove('pk-warm'); return; }
                if (cur('receipt') !== pg) return;
                await printOut(pg, r);
                go.disabled = false; go.classList.remove('pk-wait'); go.querySelector('span').textContent = '再打一张';
            });
            pg.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => { const r = ((D() || {}).receipts || [])[Number(b.dataset.r)]; if (r) { ac(); pg.querySelector('.pk-scroll').scrollTo({ top: 0, behavior: 'smooth' }); printOut(pg, r); } }));
        },
    };
    let printing = false;
    async function printOut(pg, r) {
        if (printing) return; printing = true;
        const pr = pg.querySelector('.pk-printer'), feed = pg.querySelector('.pk-feed'), old = feed.querySelector('.pk-paper');
        pr.classList.add('pk-warm');
        if (old && old.innerHTML) { old.classList.add('pk-tear'); tearSound(); vib(14); await sleep(420); }
        const paper = document.createElement('div'); paper.className = 'pk-paper'; paper.innerHTML = receiptHTML(r) + '<i class="pk-zig"></i>';
        feed.innerHTML = ''; feed.appendChild(paper);
        const h = paper.offsetHeight; const sec = Math.min(5.2, Math.max(1.8, h / 150));
        feed.style.height = '0px'; feed.style.transition = 'none'; void feed.offsetHeight;
        pr.classList.add('pk-run');
        const stop = printSound(sec); vib([40, 30, 40, 30, 40, 30, 40]);
        // 一顿一顿往外吐：分成很多小步
        const steps = Math.round(sec * 22); const t0 = performance.now();
        await new Promise(res => { const f = now => { const k = Math.min(1, (now - t0) / (sec * 1000)); const q = Math.floor(k * steps) / steps; feed.style.height = (q * h).toFixed(1) + 'px'; paper.style.transform = `translateY(${(Math.random() < .3 ? .6 : 0).toFixed(1)}px)`; if (k < 1 && paper.isConnected) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
        stop(); feed.style.height = (h + 10) + 'px'; paper.style.transform = 'none';
        pr.classList.remove('pk-run', 'pk-warm'); paper.classList.add('pk-done'); ding(); vib(18);
        printing = false;
    }

    /* ================= 设置 ================= */
    PAGES.set = {
        html: () => {
            const s = S(), a = s.api;
            return head('设置', '生成用的 API、声音') + `<div class="pk-h3">生成用的 API</div><div class="pk-seg">${[['st', '酒馆当前 API'], ['custom', '自定义 API']].map(([v, t]) => `<button type="button" data-mode="${v}" class="${a.mode === v ? 'on' : ''}">${t}</button>`).join('')}</div>
<div class="pk-box pk-form ${a.mode === 'custom' ? '' : 'pk-hide'}"><label><span>地址</span><input data-a="url" value="${esc(a.url)}" placeholder="https://xxx/v1"></label><label><span>密钥</span><input data-a="key" type="password" value="${esc(a.key)}" placeholder="sk-..."></label><label><span>模型</span><input data-a="model" value="${esc(a.model)}" placeholder="模型名"></label><label><span>温度</span><input data-a="temp" type="number" step="0.1" min="0" max="2" value="${esc(a.temp)}"></label></div>
<div class="pk-foot">酒馆当前 API：和正文用同一个连接；生成时会把推理强度临时调到最低，出得快一些，生成完自动改回。</div>
<button type="button" class="pk-btn pk-test">测一下</button>
<div class="pk-h3">声音和震动</div><div class="pk-box">${[['sound', '打印声 / 翻卡声'], ['vib', '震动']].map(([k, t]) => `<label class="pk-sw"><span>${t}</span><input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}><i></i></label>`).join('')}</div>
<div class="pk-h3">数据</div><div class="pk-box"><button type="button" class="pk-cell pk-red pk-clear"><span>清空 ${esc(charName())} 的口袋</span></button></div>`;
        },
        bind: pg => {
            const s = S();
            pg.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { s.api.mode = b.dataset.mode; save(); pg.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x === b)); pg.querySelector('.pk-form').classList.toggle('pk-hide', s.api.mode !== 'custom'); }));
            pg.querySelectorAll('[data-a]').forEach(i => i.addEventListener('change', () => { s.api[i.dataset.a] = i.dataset.a === 'temp' ? Number(i.value) || 0.9 : i.value.trim(); save(); }));
            pg.querySelectorAll('[data-k]').forEach(i => i.addEventListener('change', () => { s[i.dataset.k] = i.checked; save(); if (i.checked && i.dataset.k === 'sound') { ac(); ding(); } }));
            pg.querySelector('.pk-test').addEventListener('click', async e => { const b = e.currentTarget; b.textContent = '测试中…'; const t0 = Date.now(); try { const o = await rawGen('Reply with JSON only.', 'Reply exactly: {"ok":1}', 64); b.textContent = '✓ 通了 · ' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒'; toast('回复：' + clip(strip(o), 40), 'success'); } catch (x) { b.textContent = '✗ 连不上'; toast(x.message || String(x), 'error'); } });
            pg.querySelector('.pk-clear').addEventListener('click', () => { if (!confirm('清空当前角色的黑卡和小票？')) return; const k = charKey(); if (k) { delete S().data[k]; save(); toast('已清空', 'success'); } });
        },
    };

    /* ================= 魔法棒入口 ================= */
    function addWand() {
        if (document.getElementById('pk-wand')) return true;
        const menu = document.getElementById('extensionsMenu'); if (!menu) return false;
        const it = document.createElement('div'); it.id = 'pk-wand'; it.className = 'list-group-item flex-container flexGap5 interactable'; it.title = '口袋'; it.tabIndex = 0;
        it.innerHTML = '<div class="fa-fw fa-solid fa-wallet extensionsMenuExtensionButton"></div><span>口袋</span>';
        it.addEventListener('click', () => { try { document.getElementById('extensionsMenu').style.display = 'none'; } catch (e) { /* */ } open(); });
        menu.appendChild(it); return true;
    }
    document.addEventListener('keydown', e => { if (root && e.key === 'Escape') pop(); });
    try { const c = ctx(); if (c.eventSource && c.event_types && c.event_types.CHAT_CHANGED) c.eventSource.on(c.event_types.CHAT_CHANGED, () => { if (root) close(); }); } catch (e) { /* ignore */ }
    if (!addWand()) { let n = 0; const t = setInterval(() => { if (addWand() || ++n > 60) clearInterval(t); }, 1000); }
    window.Pocket = { open, close, version: VERSION, _S: S, _fix: fix };
})();

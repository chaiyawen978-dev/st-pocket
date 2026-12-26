// 口袋 · SillyTavern 扩展：角色的黑卡、小票……每个功能一整页，内容都由 API 按人设生成
(function () {
    'use strict';
    const VERSION = '1.4.0';
    const KEY = 'st_pocket';
    const ctx = () => { try { return SillyTavern.getContext(); } catch (e) { return {}; } };
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
    // 双语：「原文 // 中文」上下两行显示
    const bi = t => { const s0 = String(t == null ? '' : t); const i = s0.indexOf(' // '); if (i < 0) return esc(s0); return `<span class="pk-bi"><span class="pk-bo">${esc(s0.slice(0, i).trim())}</span><span class="pk-bz">${esc(s0.slice(i + 4).trim())}</span></span>`; };
    const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; };
    const num = v => { const n = Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0; };
    const money = (v, d = 2) => '¥' + num(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    const wan = v => { v = num(v); const a = Math.abs(v); return a >= 1e8 ? '¥' + (v / 1e8).toFixed(2) + '亿' : a >= 1e5 ? '¥' + (v / 1e4).toFixed(a >= 1e7 ? 0 : 1) + '万' : money(v); };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const toast = (m, t) => { try { window.toastr && window.toastr[t || 'info'](m, '口袋', { timeOut: 3000 }); } catch (e) { /* ignore */ } };

    /* ================= 设置 / 数据 ================= */
    const DEF = { theme: 'light', lang: '', api: { mode: 'st', url: '', key: '', model: '', temp: 0.9 }, sound: true, vib: true, data: {} };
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
    const LANGS = { '': '不翻译', fr: '法语', en: '英语', ja: '日语', ko: '韩语', de: '德语', it: '意大利语', es: '西班牙语', ru: '俄语' };
    function langRule() {
        const L = LANGS[S().lang || '']; if (!S().lang || !L) return '';
        return `\n\n【双语】${charName()} 说${L}。凡是 TA 亲口说的话、亲手写下的字（卡背的话、心里话、给你的话、用卡规矩、收到消费短信时的反应、纸条、票根背面、照片背面、备忘录里的每一条和正文、小票背面的话、手机草稿箱里没发出的话和最后发出的那句），先用${L}写，再在同一个字段里用「 // 」（空格两条斜杠空格）隔开，附上中文翻译，例如 "Je t'attends. // 我等你。"。商户名、地名、金额和其余叙述性内容照常用中文。`;
    }
    const BASE = () => `你是一个生活细节生成器，为角色扮演里的角色「${charName()}」生成 TA 现实生活里的物件内容。必须严格贴合人设：身份、财力、所在城市和年代、性格、爱好、和${userName()}的关系、最近的剧情。金额要符合 TA 的财力和当地物价。细节要具体、有生活感，能看出是 TA 这个人，不要套话。只输出 JSON。${langRule()}\n\n${persona()}`;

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
    const LABEL = { card: '黑卡', tx: '消费记录', bill: '账单', sub: '副卡', perks: '权益', receipt: '小票' };
    async function make(part, ...a) {
        const d = D(); if (!d) throw new Error('先打开一个角色的聊天');
        const v = fix[part](await gen(LABEL[part] || part, TASK[part](...a), part === 'receipt' ? 1500 : (part === 'wallet' || part === 'health') ? 2600 : 2000));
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
        root = document.createElement('div'); root.id = 'pk-root'; setTimeout(theme);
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
    const EN = { home: 'POCKET', card: 'BLACK CARD', receipt: 'RECEIPT', tickets: 'TICKET BOOK', wallet: 'WALLET', memo: 'NOTES', memoNote: 'NOTE', candy: 'LITTLE NOTES', parcel: 'PARCEL LOCKER', health: 'HEALTH REPORT', set: 'SETTINGS' };
    function head(title, subt, right = '') {
        const t = stack[stack.length - 1]; const en = t ? EN[t.id] || '' : '';
        return `<div class="pk-top"><button type="button" class="pk-rb pk-back">${stack.length > 1 ? I.back : I.close}</button><div class="pk-sp"></div>${right}</div>${en ? `<div class="pk-en">${en}</div>` : ''}<div class="pk-h1">${esc(title)}</div>${subt ? `<div class="pk-subt">${esc(subt)}</div>` : ''}`;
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
<div class="pk-grid">${MODULES.map((m, i) => `<button type="button" class="pk-tile" data-go="${m.id}" style="animation-delay:${i * 60}ms"><span class="pk-ti">${I[m.id]}</span><em>${EN[m.id] || ''}</em><b>${m.name}</b><small>${esc(m.note(d))}</small></button>`).join('')}</div>
<div class="pk-foot">口袋 ${VERSION} · 内容都按当前角色的人设和剧情生成，每个角色各存一份</div>`;
        },
        bind: pg => pg.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { vib(8); push(b.dataset.go); })),
    };
    // 日间 / 夜间 / 跟随系统
    function theme() { if (!root) return; const m = S().theme || 'light'; const dark = m === 'dark' || (m === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); root.classList.toggle('pk-dark', dark); }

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
<div class="pk-face pk-backf"><i class="pk-stripe"></i><div class="pk-sig"><span>${esc(c.sign)}</span><em>•••</em></div><div class="pk-slog">${bi(c.slogan)}</div><div class="pk-bk2"><span>MEMBER SINCE ${esc(c.since)}</span><span>${esc(c.bank)}</span></div></div>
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
${v.memo ? `<div class="pk-box pk-note pk-hand"><small>TA 看账单时</small><p>${bi(v.memo)}</p></div>` : ''}`;
        }
        if (t === 'sub') {
            const c = d.card || {}; const pct = v.limit ? Math.min(100, v.used / v.limit * 100) : 0;
            return `<div class="pk-hd"><span>${esc(userName())} 的副卡</span>${redo}</div>
<div class="pk-subcard"><i class="pk-shine"></i><div class="pk-cr1"><span class="pk-bank">${esc(c.bank || '')}</span><span class="pk-tier">SUPPLEMENTARY</span></div><div class="pk-no">••••&nbsp;&nbsp;••••&nbsp;&nbsp;••••&nbsp;&nbsp;<b>${esc(String((Number(c.last4) || 1234) + 17).slice(-4).padStart(4, '0'))}</b></div><div class="pk-cr3"><div><small>CARD HOLDER</small><b>${esc(userName())}</b></div><div><small>SINCE</small><b>${esc(v.since)}</b></div></div></div>
<div class="pk-box pk-stat"><div class="pk-st3" style="grid-template-columns:1fr 1fr"><div><small>本月已用</small><b data-count="${v.used}">¥0</b></div><div><small>副卡额度</small><b>${v.limit ? money(v.limit, 0) : '不限'}</b></div></div>${v.limit ? `<div class="pk-bar"><i style="--w:${pct.toFixed(1)}%"></i></div>` : ''}</div>
${v.why ? `<div class="pk-box pk-note pk-hand"><small>TA 给你卡的时候说</small><p>${bi(v.why)}</p></div>` : ''}
${v.rule ? `<div class="pk-box pk-kv"><span>用卡规矩</span><b>${bi(v.rule)}</b></div>` : ''}
<div class="pk-h3">你最近刷的 · TA 收到短信时</div><div class="pk-box pk-list">${v.recent.map((x, i) => `<div class="pk-tx pk-rise" style="animation-delay:${i * 60}ms"><span class="pk-txm"><b>${esc(x.merchant)}</b><small>${esc(x.time)}</small>${x.react ? `<em class="pk-react">${bi(x.react)}</em>` : ''}</span><span class="pk-txa">-${money(x.amount)}</span></div>`).join('')}</div>`;
        }
        if (t === 'perks') return `<div class="pk-hd"><span>专属权益</span>${redo}</div><div class="pk-perks">${v.map((x, i) => `<div class="pk-perk pk-rise" style="animation-delay:${i * 70}ms"><span class="pk-pi">${I[x.icon] || I.star}</span><div><b>${esc(x.name)}</b><p>${esc(x.desc)}</p>${x.use ? `<em>${esc(x.use)}</em>` : ''}</div></div>`).join('')}</div>`;
        return '';
    }
    const TBI = { tx: SVG('<path d="M4 7h16M4 12h16M4 17h10"/>'), bill: SVG('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'), sub: SVG('<rect x="3" y="6" width="14" height="10" rx="2"/><path d="M7 19h12a2 2 0 002-2V9"/>'), perks: SVG('<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>') };
    PAGES.card = {
        html: () => {
            const d = D() || {}; const c = d.card;
            const hr = new Date().getHours(); const hi = hr < 6 ? '夜深了' : hr < 12 ? '早上好' : hr < 18 ? '下午好' : '晚上好';
            return `<div class="pk-anav"><button type="button" class="pk-rb pk-back">${I.back}</button><b>${c ? esc(c.bank) : '黑卡'}</b>${c ? `<button type="button" class="pk-rb pk-regen" title="重新开卡">${I.redo}</button>` : '<span class="pk-rb0"></span>'}</div>
<div class="pk-bkapp"><div class="pk-ahi"><small>${hi}</small><b>${esc(charName())}</b></div>` +
                (c ? cardFace(c) : blankCard()) + (c ? `<div class="pk-tip">点卡片翻面 · 按住拖动看光泽</div>` + cardStats(c) +
                    `<div class="pk-tabc">${tabBody(tab, d)}</div></div><div class="pk-tabbar">${TABS.map(([k, n]) => `<button type="button" data-tab="${k}" class="${tab === k ? 'on' : ''}">${TBI[k] || ''}<span>${n}</span></button>`).join('')}</div>`
                    : `<button type="button" class="pk-btn" data-open="1" ${busy ? 'disabled' : ''}>${busy ? '开卡中…' : '开卡'}</button></div>`);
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
${r.note ? `<div class="pk-rc-note">${bi(r.note)}</div>` : ''}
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

    /* ================= 1.1.0 更多口袋里的东西 ================= */
    Object.assign(LABEL, { tickets: '票根', wallet: '钱包', memo: '备忘录', candy: '糖盒', parcel: '快递', health: '体检报告' });
    Object.assign(TASK, {
        tickets: () => `生成 ${charName()} 票根夹里收着的 6 张票根（电影票、机票、演出票、展览票、车票等，至少 3 张和${userName()}一起或和${userName()}有关，其余是 TA 自己的过去，可以有一两张藏着故事的旧票）。按时间从新到旧。JSON 数组：[{"type":"电影/机票/演出/展览/车票/其他","title":"片名 / 航线如 上海 → 东京 / 演出名","sub":"影厅 / 航班号 / 场馆","date":"YYYY.MM.DD","time":"HH:mm","seat":"座位","price":票价数字,"with":"和谁去的（可以是一个人）","back":"票根背面 TA 手写的一句话（15~40字，克制、贴合人设）"}]`,
        wallet: () => `打开 ${charName()} 的钱包看看。JSON：{"look":"钱包的样子（品牌 / 材质 / 新旧，10~20字）","tone":"black/brown/tan/navy 选一个最像的颜色","cash":{"amount":现金数字,"story":"为什么带着这些现金（15~30字）"},"id":{"title":"证件名（如 身份证 / 驾驶证 / 工牌）","name":"上面的名字","line":"证件上的一行信息（如 公民身份号码 3101************17 / 部门职位）","story":"证件照背后的事（15~40字）"},"cards":[{"name":"会员卡 / 银行卡名","level":"等级或卡种","story":"这张卡的故事（15~30字）"}]（2~3 张）,"photo":{"desc":"夹层里那张照片拍的是什么（20~40字，可以是和${userName()}的合照，也可以是旧照片）","date":"拍摄时间","back":"照片背面写的字（10~25字）","story":"TA 为什么一直带着（15~40字）"},"extra":[{"name":"其他小东西（如 一张小票 / 一枚纽扣 / 一张便签）","story":"它的来历（15~40字）"}]（1~2 个）}`,
        memo: () => `生成 ${charName()} 手机备忘录里的 5 条笔记（待办、购物清单、随手记，贴合 TA 的工作和生活；至少一条和${userName()}有关，可能是关于${userName()}的小事、喜好或 TA 不好意思说的话）。JSON 数组：[{"title":"标题","date":"MM月DD日 HH:mm","kind":"待办/清单/随记","items":[{"text":"一条（5~25字）","done":true或false}]（待办和清单 4~7 条，随记填空数组）,"text":"随记的正文（随记才填，40~120字）","you":是否和${userName()}有关 true/false}]`,
        candy: () => `${charName()} 随身带着一盒糖（或烟盒，按人设选更合适的那个）。盒子里每一颗 / 每一支都卷着一张小纸条，写着 TA 对${userName()}没说出口的话。JSON：{"box":"盒子是什么（品牌和口味，如 Fisherman's 薄荷糖 / 万宝路冰爆）","kind":"candy 或 cig","color":"#十六进制主色","items":[{"flavor":"这一颗的口味 / 这一支的特点（2~6字）","text":"纸条上的话（10~40字，克制、真实、像 TA 会写的）","when":"写下时的情景（如 凌晨两点 / 你生气那天，4~10字）"}]（8 条）}`,
        parcel: () => `生成 ${charName()} 最近的 6 个快递（放在快递柜里），至少 2 个是给${userName()}买的或和${userName()}有关，其余贴合 TA 的生活。JSON 数组：[{"company":"快递公司","shop":"店铺 / 寄件人","item":"里面是什么（具体到品牌型号）","price":价格数字,"for":"给谁的","pack":"包装的样子（10~20字）","note":"拆开时的细节或 TA 的心思（15~40字）","code":"取件码 如 6-2-3017"}]`,
        health: () => `生成 ${charName()} 最近一次的体检报告和病历（贴合 TA 的年龄、职业、生活习惯，结果要有一两项异常，和 TA 的习惯对得上）。JSON：{"hospital":"医院 / 体检中心","date":"YYYY.MM.DD","age":年龄数字,"sex":"男/女","items":[{"name":"项目","value":"结果","ref":"参考范围","flag":"↑ / ↓ / 空字符串"}]（8~10 项）,"summary":"总检结论（30~60字）","advice":["医生建议（10~25字）"]（4 条）,"ignored":0到3之间的数字（advice 里 TA 没遵守的那一条的序号）,"why":"TA 为什么没遵守（15~40字）","records":[{"date":"YYYY.MM.DD","dept":"科室","complaint":"主诉","diag":"诊断","doctor":"医生手写的一句嘱咐"}]（2~3 条病历，至少一条可能和${userName()}有关，如陪${userName()}看病、为${userName()}受的伤）}`,
    });
    Object.assign(fix, {
        tickets: v => (Array.isArray(v) ? v : (v.list || v.tickets || [])).slice(0, 10).map(x => ({ type: x.type || '其他', title: x.title || '', sub: x.sub || '', date: x.date || '', time: x.time || '', seat: x.seat || '', price: num(x.price), with: x.with || '', back: x.back || '' })),
        wallet: v => ({ look: v.look || '', tone: ['black', 'brown', 'tan', 'navy'].includes(v.tone) ? v.tone : 'black', cash: { amount: num(v.cash && v.cash.amount), story: (v.cash && v.cash.story) || '' }, id: Object.assign({ title: '证件', name: charName(), line: '', story: '' }, v.id || {}), cards: (v.cards || []).slice(0, 3).map(x => ({ name: x.name || '', level: x.level || '', story: x.story || '' })), photo: Object.assign({ desc: '', date: '', back: '', story: '' }, v.photo || {}), extra: (v.extra || []).slice(0, 2).map(x => ({ name: x.name || '', story: x.story || '' })) }),
        memo: v => (Array.isArray(v) ? v : (v.list || v.notes || [])).slice(0, 8).map(x => ({ title: x.title || '无标题', date: x.date || '', kind: x.kind || '随记', items: (x.items || []).map(i => ({ text: i.text || String(i), done: !!i.done })), text: x.text || '', you: !!x.you })),
        candy: v => ({ box: v.box || '薄荷糖', kind: v.kind === 'cig' ? 'cig' : 'candy', color: /^#[0-9a-f]{3,8}$/i.test(v.color || '') ? v.color : '#3a7bd5', items: (v.items || []).slice(0, 12).map(x => ({ flavor: x.flavor || '', text: x.text || '', when: x.when || '' })), opened: 0 }),
        parcel: v => (Array.isArray(v) ? v : (v.list || [])).slice(0, 8).map(x => ({ company: x.company || '快递', shop: x.shop || '', item: x.item || '', price: num(x.price), for: x.for || '', pack: x.pack || '', note: x.note || '', code: x.code || '', got: false })),
        health: v => ({ hospital: v.hospital || '体检中心', date: v.date || '', age: num(v.age) || '', sex: v.sex || '', items: (v.items || []).map(x => ({ name: x.name || '', value: String(x.value == null ? '' : x.value), ref: x.ref || '', flag: /↑|↓/.test(x.flag || '') ? x.flag : '' })), summary: v.summary || '', advice: (v.advice || []).slice(0, 5).map(String), ignored: Math.max(0, Math.min(4, Math.round(num(v.ignored)))), why: v.why || '', records: (v.records || []).map(x => ({ date: x.date || '', dept: x.dept || '', complaint: x.complaint || '', diag: x.diag || '', doctor: x.doctor || '' })) }),
    });
    Object.assign(I, {
        tickets: SVG('<path d="M3 7a2 2 0 012-2h14a2 2 0 012 2v2a3 3 0 000 6v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-2a3 3 0 000-6z"/><path d="M14 5v2M14 11v2M14 17v2"/>'),
        wallet: SVG('<path d="M3 7a2 2 0 012-2h12a2 2 0 012 2v1"/><rect x="3" y="7" width="18" height="12" rx="2"/><path d="M16 12h5v4h-5a2 2 0 010-4z"/>'),
        memo: SVG('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
        candy: SVG('<rect x="4" y="7" width="16" height="12" rx="2.5"/><path d="M4 11h16M9 4h6l1 3H8z"/>'),
        parcel: SVG('<path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9M7.5 5.2l9 4.6"/>'),
        health: SVG('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M12 8v6M9 11h6M9 18h6"/>'),
    });
    MODULES.splice(2, 0,
        { id: 'tickets', name: '票根夹', note: d => d.tickets ? `${d.tickets.length} 张 · ${d.tickets[0].title}` : '那些一起去过的地方' },
        { id: 'wallet', name: '钱包', note: d => d.wallet ? clip(d.wallet.look, 14) : '打开看看夹着什么' },
        { id: 'memo', name: '备忘录', note: d => d.memo ? `${d.memo.length} 条 · ${d.memo[0].title}` : '待办、清单、随手记' },
        { id: 'candy', name: '糖盒', note: d => d.candy ? `${clip(d.candy.box, 10)} · 剩 ${Math.max(0, d.candy.items.length - d.candy.opened)}` : '每颗都卷着一张纸条' },
        { id: 'parcel', name: '快递柜', note: d => d.parcel ? `${d.parcel.filter(x => !x.got).length} 件待取` : 'TA 最近买了什么' },
        { id: 'health', name: '体检报告', note: d => d.health ? `${d.health.hospital} · ${d.health.date}` : '医生的嘱咐' },
    );

    // 通用：没内容时一个生成按钮；有内容时右上角重新生成
    function modPage(id, title, sub, body, bind) {
        PAGES[id] = {
            html: () => { const d = D() || {}; const v = d[id]; return head(title, v ? (typeof sub === 'function' ? sub(v) : sub) : charName() + ' 的' + LABEL[id], v ? `<button type="button" class="pk-rb pk-regen">${I.redo}</button>` : '') + (v ? body(v, d) : `<div class="pk-hero-empty pk-rise"><span class="pk-ti pk-big">${I[id]}</span><p>${busy ? '' : '还没打开过'}</p>${busy ? spinner('正在翻找…') : `<button type="button" class="pk-btn pk-mk">${I[id]}<span>打开看看</span></button>`}</div>`); },
            bind: pg => {
                const go = async () => {
                    if (busy) return toast('还在生成，稍等'); ac();
                    const box = pg.querySelector('.pk-scroll'); const hold = pg.querySelector('.pk-hero-empty,.pk-mod');
                    if (hold) hold.outerHTML = `<div class="pk-hero-empty"><span class="pk-ti pk-big pk-shake">${I[id]}</span>${spinner('TA 的' + LABEL[id] + '生成中…')}</div>`;
                    try { await make(id); vib([10, 40, 10]); } catch (e) { toast(e.message || String(e), 'error'); }
                    const p = cur(id); if (p) { render(p, id); const m = p.querySelector('.pk-mod'); if (m) m.classList.add('pk-fresh'); }
                    void box;
                };
                const mk = pg.querySelector('.pk-mk'); if (mk) mk.addEventListener('click', go);
                const rg = pg.querySelector('.pk-regen'); if (rg) rg.addEventListener('click', () => { if (confirm('重新生成' + LABEL[id] + '？')) go(); });
                const v = (D() || {})[id]; if (v && bind) bind(pg, v);
            },
        };
    }
    // 弹出一张卡片讲故事
    function story(title, text, extra = '') {
        const pg = stack.length ? stack[stack.length - 1].el : null; if (!pg) return;
        const m = document.createElement('div'); m.className = 'pk-modal';
        m.innerHTML = `<div class="pk-mbg"></div><div class="pk-mcard"><b>${esc(title)}</b>${extra}<p>${esc(text)}</p><button type="button" class="pk-pill">收起</button></div>`;
        pg.appendChild(m); requestAnimationFrame(() => m.classList.add('on')); vib(8);
        const off = () => { m.classList.remove('on'); setTimeout(() => m.remove(), 300); };
        m.querySelector('.pk-mbg').addEventListener('click', off); m.querySelector('.pk-pill').addEventListener('click', off);
    }

    /* ---------- 票根夹：撕下副券、翻到背面 ---------- */
    const TK_IC = {};
    modPage('tickets', '票根夹', v => `${v.length} 张 · 点一张撕下副券`, v => `<div class="pk-mod pk-tks">${v.map((t, i) => `<div class="pk-tk pk-rise pk-tk-${i % 4}" data-tk="${i}" style="animation-delay:${i * 80}ms"><div class="pk-tk-in">
<div class="pk-tk-f"><div class="pk-tk-main"><small>${esc(t.type)}${t.sub ? ' · ' + esc(t.sub) : ''}</small><b>${esc(t.title)}</b><div class="pk-tk-meta"><span><i>DATE</i>${esc(t.date)}</span><span><i>TIME</i>${esc(t.time)}</span><span><i>SEAT</i>${esc(t.seat || '—')}</span></div></div><div class="pk-tk-stub"><i>ADMIT</i><b>ONE</b><small>${t.price ? money(t.price, 0) : ''}</small></div></div>
<div class="pk-tk-b"><small>${esc(t.date)} · 和${esc(t.with || '自己')}</small><p>${bi(t.back)}</p></div></div></div>`).join('')}</div>`,
        (pg, v) => pg.querySelectorAll('[data-tk]').forEach(el => el.addEventListener('click', () => {
            const s = el.querySelector('.pk-tk-stub');
            if (!el.classList.contains('pk-torn')) { el.classList.add('pk-torn'); tearSound(); vib([8, 20, 14]); setTimeout(() => { el.classList.add('pk-flip'); swipeSound(); }, 520); }
            else { el.classList.toggle('pk-flip'); swipeSound(); vib(6); }
            void s;
        })));

    /* ---------- 钱包：皮质翻开，里面的东西点开看故事 ---------- */
    modPage('wallet', '钱包', v => v.look, v => `<div class="pk-mod"><div class="pk-wl pk-tone-${v.tone}"><div class="pk-wl-in">
<div class="pk-wl-l"><button type="button" class="pk-wl-id" data-w="id"><span class="pk-wl-ph">${charAvatar() ? `<img src="${esc(charAvatar())}" onerror="this.remove()">` : ''}</span><span><small>${esc(v.id.title)}</small><b>${esc(v.id.name)}</b><em>${esc(v.id.line)}</em></span></button>
<button type="button" class="pk-wl-photo" data-w="photo"><span>${esc(v.photo.desc)}</span><small>${esc(v.photo.date)}</small></button></div>
<div class="pk-wl-r">${v.cards.map((c, i) => `<button type="button" class="pk-wl-card pk-wc${i}" data-w="card" data-i="${i}"><b>${esc(c.name)}</b><small>${esc(c.level)}</small></button>`).join('')}
<button type="button" class="pk-wl-cash" data-w="cash"><i></i><i></i><i></i><b>${money(v.cash.amount, 0)}</b></button></div>
</div><div class="pk-wl-cover"><span>${esc(clip(v.look, 18))}</span><small>点开</small></div></div>
${v.extra.length ? `<div class="pk-h3">夹层里还有</div><div class="pk-box pk-list">${v.extra.map((x, i) => `<button type="button" class="pk-tx pk-rise" data-w="extra" data-i="${i}" style="animation-delay:${i * 60}ms"><span class="pk-txm"><b>${esc(x.name)}</b><small>点开看来历</small></span>${I.chev}</button>`).join('')}</div>` : ''}</div>`,
        (pg, v) => {
            const wl = pg.querySelector('.pk-wl');
            wl.querySelector('.pk-wl-cover').addEventListener('click', () => { wl.classList.add('pk-open'); swipeSound(); vib([10, 30, 10]); });
            pg.querySelectorAll('[data-w]').forEach(b => b.addEventListener('click', e => {
                e.stopPropagation(); const k = b.dataset.w, i = Number(b.dataset.i);
                if (k === 'id') story(v.id.title, v.id.story, `<em class="pk-msub">${esc(v.id.line)}</em>`);
                else if (k === 'photo') story('夹层里的照片', v.photo.story, `<div class="pk-polar"><span>${esc(v.photo.desc)}</span><small>${esc(v.photo.date)}</small></div>${v.photo.back ? `<em class="pk-msub pk-handw">${bi(v.photo.back)}</em>` : ''}`);
                else if (k === 'card') story(v.cards[i].name, v.cards[i].story, `<em class="pk-msub">${esc(v.cards[i].level)}</em>`);
                else if (k === 'cash') story('现金 ' + money(v.cash.amount, 0), v.cash.story);
                else if (k === 'extra') story(v.extra[i].name, v.extra[i].story);
            }));
        });

    /* ---------- 备忘录：一条条划掉 ---------- */
    modPage('memo', '备忘录', v => `${v.length} 条笔记`, v => `<div class="pk-mod pk-memos">${v.map((n, i) => `<button type="button" class="pk-note-row pk-rise${n.you ? ' pk-you' : ''}" data-n="${i}" style="animation-delay:${i * 60}ms"><b>${esc(n.title)}</b><small>${esc(n.date)}　${esc(n.kind === '随记' ? clip(String(n.text).split(' // ')[0], 22) : n.items.map(x => String(x.text).split(' // ')[0]).join('、').slice(0, 22))}</small></button>`).join('')}</div>`,
        (pg, v) => pg.querySelectorAll('[data-n]').forEach(b => b.addEventListener('click', () => { vib(8); push('memoNote', { i: Number(b.dataset.n) }); })));
    PAGES.memoNote = {
        html: a => { const n = ((D() || {}).memo || [])[a.i] || { title: '', items: [] }; return head(n.title, n.date) + `<div class="pk-paperpad">${n.items.length ? n.items.map((x, j) => `<div class="pk-chk" data-done="${x.done ? 1 : 0}" style="--d:${400 + j * 420}ms"><i></i><span>${bi(x.text)}</span></div>`).join('') : ''}${n.text ? `<p class="pk-memo-t">${bi(n.text)}</p>` : ''}</div>`; },
        bind: (pg, a) => {
            const rows = [...pg.querySelectorAll('.pk-chk')];
            rows.forEach((r, j) => { if (r.dataset.done === '1') setTimeout(() => { if (!r.isConnected) return; r.classList.add('pk-x'); vib(6); }, 400 + j * 420); });
            rows.forEach(r => r.addEventListener('click', () => { r.classList.toggle('pk-x'); vib(6); const n = ((D() || {}).memo || [])[a.i]; if (n) { const k = rows.indexOf(r); if (n.items[k]) { n.items[k].done = r.classList.contains('pk-x'); save(); } } }));
        },
    };

    /* ---------- 糖盒 / 烟盒：倒出一颗，展开纸条 ---------- */
    modPage('candy', '糖盒', v => `${v.box} · 还剩 ${Math.max(0, v.items.length - v.opened)}`, v => `<div class="pk-mod"><div class="pk-tin pk-${v.kind}" style="--c:${esc(v.color)}"><div class="pk-tin-lid"><b>${esc(v.box)}</b></div><div class="pk-tin-body">${v.items.map((x, i) => `<i class="pk-bit${i < v.opened ? ' gone' : ''}" style="--r:${(i * 37) % 60 - 30}deg;--x:${(i % 4) * 22 + 6}%;--y:${Math.floor(i / 4) * 30 + 14}%"></i>`).join('')}</div></div>
<div class="pk-slip-wrap"></div>
<button type="button" class="pk-btn pk-pour">${v.kind === 'cig' ? '抽出一支' : '倒出一颗'}</button>
${v.opened ? `<div class="pk-h3">已经看过的纸条</div><div class="pk-box pk-list">${v.items.slice(0, v.opened).map((x, i) => `<div class="pk-tx"><span class="pk-txm"><b>${esc(x.flavor)}</b><em class="pk-handw">${bi(x.text)}</em><small>${esc(x.when)}</small></span></div>`).reverse().join('')}</div>` : ''}</div>`,
        (pg, v) => {
            pg.querySelector('.pk-h1').textContent = v.kind === 'cig' ? '烟盒' : '糖盒';
            const btn = pg.querySelector('.pk-pour');
            if (v.opened >= v.items.length) { btn.textContent = '空了 · 右上角再装一盒'; btn.classList.add('pk-wait'); }
            btn.addEventListener('click', async () => {
                const d = D(); const c = d && d.candy; if (!c || c.opened >= c.items.length || btn.classList.contains('pk-wait')) return;
                ac(); btn.classList.add('pk-wait');
                const tin = pg.querySelector('.pk-tin'); tin.classList.remove('pk-shk'); void tin.offsetWidth; tin.classList.add('pk-shk'); vib([20, 40, 20, 40, 20]); rattle();
                const bit = pg.querySelectorAll('.pk-bit')[c.opened]; if (bit) bit.classList.add('pk-out');
                const x = c.items[c.opened]; c.opened++; save();
                await sleep(800);
                const w = pg.querySelector('.pk-slip-wrap');
                w.innerHTML = `<div class="pk-slip"><div class="pk-slip-roll"></div><div class="pk-slip-p"><small>${esc(x.flavor)}${x.when ? ' · ' + esc(x.when) : ''}</small><p>${bi(x.text)}</p></div></div>`;
                swipeSound(); vib(10);
                await sleep(1300); btn.classList.remove('pk-wait');
                pg.querySelector('.pk-subt').textContent = `${c.box} · 还剩 ${Math.max(0, c.items.length - c.opened)}`;
                if (c.opened >= c.items.length) { btn.textContent = '空了 · 右上角再装一盒'; btn.classList.add('pk-wait'); }
            });
        });
    function rattle() {
        if (!S().sound) return; const a = ac(); if (!a) return; const nb = noise(a, 0.02);
        for (let k = 0; k < 9; k++) { const t = a.currentTime + 0.02 + k * 0.06 + Math.random() * 0.03; const s = a.createBufferSource(); s.buffer = nb; const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3000 + Math.random() * 2500; f.Q.value = 6; const g = a.createGain(); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); s.connect(f); f.connect(g); g.connect(a.destination); s.start(t); }
    }

    /* ---------- 快递柜：柜门打开、箱子滑出、开箱 ---------- */
    modPage('parcel', '快递柜', v => `${v.filter(x => !x.got).length} 件待取 · 点柜门开箱`, v => `<div class="pk-mod"><div class="pk-locker"><div class="pk-lk-top"><span>智能快递柜</span><i></i></div><div class="pk-lk-grid">${v.map((p, i) => `<button type="button" class="pk-door pk-rise${p.got ? ' pk-got' : ''}" data-p="${i}" style="animation-delay:${i * 60}ms"><div class="pk-door-in"><div class="pk-box3"><i class="pk-lid"></i></div></div><div class="pk-door-f"><b>${String(i + 1).padStart(2, '0')}</b><small>${esc(p.company)}</small><i class="pk-led"></i></div></button>`).join('')}</div></div>
<div class="pk-unbox"></div></div>`,
        (pg, v) => pg.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', async () => {
            const i = Number(b.dataset.p), p = v[i]; ac();
            pg.querySelectorAll('.pk-door.pk-open').forEach(x => { if (x !== b) x.classList.remove('pk-open'); });
            b.classList.add('pk-open'); clunk(); vib([30, 20, 10]);
            if (!p.got) { p.got = true; save(); b.classList.add('pk-got'); pg.querySelector('.pk-subt').textContent = `${v.filter(x => !x.got).length} 件待取 · 点柜门开箱`; }
            await sleep(650);
            const u = pg.querySelector('.pk-unbox');
            u.innerHTML = `<div class="pk-pkg"><div class="pk-pkg-box"><i class="pk-flap pk-fl"></i><i class="pk-flap pk-fr"></i><div class="pk-tape"></div></div><div class="pk-pkg-card"><small>${esc(p.company)} · 取件码 ${esc(p.code)}</small><b>${esc(p.item)}</b><div class="pk-kv2"><span>${esc(p.shop)}</span><span>${p.price ? money(p.price) : ''}</span></div><div class="pk-kv2"><span>给${esc(p.for || 'TA 自己')}</span><span>${esc(p.pack)}</span></div><p>${esc(p.note)}</p></div></div>`;
            u.scrollIntoView({ behavior: 'smooth', block: 'start' }); await sleep(380); tearSound(); vib(12);
        })));
    function clunk() {
        if (!S().sound) return; const a = ac(); if (!a) return; const t = a.currentTime + 0.01;
        const o = a.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.08);
        const g = a.createGain(); g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
        o.connect(f); f.connect(g); g.connect(a.destination); o.start(t); o.stop(t + 0.15);
    }

    /* ---------- 体检报告：一页页翻，那条没遵守的盖章 ---------- */
    modPage('health', '体检报告', v => `${v.hospital} · ${v.date}`, v => {
        const pages = [
            `<div class="pk-rp-h"><b>${esc(v.hospital)}</b><small>健康体检报告</small></div><div class="pk-rp-kv"><span>姓名</span><b>${esc(charName())}</b></div><div class="pk-rp-kv"><span>性别 / 年龄</span><b>${esc(v.sex)} / ${esc(v.age)}</b></div><div class="pk-rp-kv"><span>体检日期</span><b>${esc(v.date)}</b></div><div class="pk-rp-seal">体检专用章</div>`,
            `<div class="pk-rp-t">检查结果</div><div class="pk-rp-tb"><div class="pk-rp-th"><span>项目</span><span>结果</span><span>参考</span></div>${v.items.map(x => `<div class="${x.flag ? 'pk-ab' : ''}"><span>${esc(x.name)}</span><span>${esc(x.value)} ${esc(x.flag)}</span><span>${esc(x.ref)}</span></div>`).join('')}</div>`,
            `<div class="pk-rp-t">总检结论与建议</div><p class="pk-rp-p">${esc(v.summary)}</p><ol class="pk-rp-ad">${v.advice.map((a, i) => `<li class="${i === v.ignored ? 'pk-ign' : ''}">${esc(a)}${i === v.ignored ? '<em class="pk-stamp">未遵守</em>' : ''}</li>`).join('')}</ol>${v.why ? `<p class="pk-rp-why pk-handw">${esc(v.why)}</p>` : ''}`,
            ...v.records.map(r => `<div class="pk-rp-t">门诊病历</div><div class="pk-rp-kv"><span>就诊日期</span><b>${esc(r.date)}</b></div><div class="pk-rp-kv"><span>科室</span><b>${esc(r.dept)}</b></div><div class="pk-rp-sec"><small>主诉</small><p>${esc(r.complaint)}</p></div><div class="pk-rp-sec"><small>诊断</small><p>${esc(r.diag)}</p></div>${r.doctor ? `<div class="pk-rp-sec"><small>医嘱</small><p class="pk-handw">${esc(r.doctor)}</p></div>` : ''}`),
        ];
        return `<div class="pk-mod"><div class="pk-book" data-n="${pages.length}">${pages.map((h, i) => `<div class="pk-leaf" data-i="${i}" style="z-index:${pages.length - i}"><div class="pk-leaf-in">${h}<div class="pk-pgno">${i + 1} / ${pages.length}</div></div></div>`).join('')}</div>
<div class="pk-pager"><button type="button" class="pk-pill pk-prev">上一页</button><button type="button" class="pk-pill pk-next">下一页</button></div><div class="pk-tip">左右滑动或点按钮翻页</div></div>`;
    }, (pg) => {
        const leaves = [...pg.querySelectorAll('.pk-leaf')]; let at = 0;
        const show = () => { leaves.forEach((l, i) => { l.classList.toggle('pk-turned', i < at); l.style.zIndex = i < at ? i + 1 : leaves.length - i + leaves.length; }); const st = leaves[at] && leaves[at].querySelector('.pk-stamp'); if (st) setTimeout(() => { if (st.isConnected && !st.classList.contains('on')) { st.classList.add('on'); vib([30, 20]); clunk(); } }, 520); };
        const turn = d => { const n = Math.max(0, Math.min(leaves.length - 1, at + d)); if (n === at) return; at = n; show(); swipeSound(); vib(6); };
        pg.querySelector('.pk-next').addEventListener('click', () => turn(1)); pg.querySelector('.pk-prev').addEventListener('click', () => turn(-1));
        const book = pg.querySelector('.pk-book'); let sx = null;
        book.addEventListener('pointerdown', e => { sx = e.clientX; }); book.addEventListener('pointerup', e => { if (sx === null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 40) turn(dx < 0 ? 1 : -1); else if (e.clientX > book.getBoundingClientRect().left + book.offsetWidth / 2) turn(1); else turn(-1); });
        show();
    });

    /* ================= 1.3.0 查手机 ================= */
    const PH_APPS = [
        ['ph_album', '相册', 'PHOTOS', '#e9e3da'], ['ph_draft', '草稿箱', 'DRAFTS', '#e3e7ea'], ['ph_call', '通话', 'CALLS', '#e4eae1'], ['ph_search', '搜索记录', 'SEARCH', '#ece6e6'],
        ['ph_trail', '足迹', 'MAPS', '#e6e8e0'], ['ph_screen', '屏幕时间', 'SCREEN TIME', '#e8e4ec'], ['ph_music', '音乐', 'MUSIC', '#eee5e0'], ['ph_cal', '日历', 'CALENDAR', '#e6e9ee'],
    ];
    Object.assign(LABEL, { ph_lock: '锁屏', ph_album: '相册', ph_draft: '草稿箱', ph_call: '通话记录', ph_search: '搜索记录', ph_trail: '足迹', ph_screen: '屏幕时间', ph_music: '音乐', ph_cal: '日历' });
    Object.assign(EN, { phone: 'PHONE', ph_album: 'PHOTOS', ph_draft: 'DRAFTS', ph_call: 'RECENTS', ph_search: 'SEARCH HISTORY', ph_trail: 'SIGNIFICANT LOCATIONS', ph_screen: 'SCREEN TIME', ph_music: 'NOW PLAYING', ph_cal: 'CALENDAR' });
    Object.assign(TASK, {
        ph_lock: () => `${userName()}拿到了 ${charName()} 的手机，先看锁屏。JSON：{"wall":"锁屏壁纸是什么（10~20字）","code":"6 位数字锁屏密码（和${userName()}有关更好，如生日、纪念日）","hint":"密码提示（一句话，暗示但不直说，8~16字）","battery":电量数字,"notes":[{"app":"App 名","title":"发件人 / 标题","text":"通知内容（10~30字）","time":"现在 / 5分钟前 / 昨天"}]（4 条，贴合 TA 的生活，可以有一条和${userName()}有关）}`,
        ph_album: () => `${charName()} 手机相册。JSON：{"photos":[{"desc":"照片拍了什么（15~30字）","date":"MM.DD","place":"地点"}]（6 张，至少 2 张拍的是${userName()}或和${userName()}有关，可以是偷拍）,"deleted":[{"desc":"删掉的照片拍了什么（15~30字）","date":"MM.DD","days":剩余天数1到29,"why":"TA 为什么删又为什么没清空（15~35字）"}]（3 张）}`,
        ph_draft: () => `${charName()} 手机里写了却没发出去的消息（草稿箱）。JSON 数组（5 条，至少 3 条是写给${userName()}的）：[{"to":"收件人备注名","text":"没发出去的那段话（15~60字）","time":"MM-DD HH:mm","sent":"最后真正发出去的那句（可以是空字符串，或很短很克制的一句）"}]`,
        ph_call: () => `${charName()} 手机的通话记录。JSON 数组（9 条，从新到旧，${userName()}出现 2~3 次，用 TA 给${userName()}存的备注名）：[{"name":"备注名","type":"in/out/miss","time":"今天 HH:mm / 昨天 HH:mm / MM-DD","dur":"通话时长 如 3分12秒，未接填空","note":"这通电话的细节（10~25字）"}]`,
        ph_search: () => `${charName()} 浏览器 / 搜索引擎的最近搜索记录。JSON 数组（10 条，从新到旧，有工作和生活，也有几条是为了${userName()}搜的，暴露 TA 的心思但不直白）：[{"q":"搜索词","time":"HH:mm / 昨天 / MM-DD"}]`,
        ph_trail: () => `${charName()} 手机定位里「常去地点 / 足迹」最近一天的记录。JSON：{"date":"MM月DD日","stops":[{"place":"地点名","time":"HH:mm","stay":"停留时长","note":"在那里做了什么（10~25字）"}]（5~6 个，按时间顺序，其中一处和${userName()}有关，比如在${userName()}楼下停了很久）}`,
        ph_screen: () => `${charName()} 手机的屏幕使用时间（今天）。JSON：{"total":"总时长 如 6小时12分","pick":拿起手机次数数字,"first":"第一次拿起的时间 HH:mm","apps":[{"name":"App","mins":分钟数字}]（5 个）,"most":"拿起手机后最常打开的 App","chat":{"name":"聊天最多的人（备注名）","mins":分钟数字},"note":"一句话点出 TA 的使用习惯里藏着的心思（15~35字）"}`,
        ph_music: () => `${charName()} 的音乐 App。JSON：{"now":{"title":"正在播放的歌","artist":"歌手","loops":单曲循环次数数字,"line":"TA 最在意的那句歌词（原文）","mood":"TA 听这首时在想什么（15~35字）"},"list":[{"title":"歌名","artist":"歌手","plays":播放次数数字}]（5 首，贴合 TA 的品味和年代）,"playlist":"TA 新建的歌单名（可能和${userName()}有关）"}`,
        ph_cal: () => `${charName()} 手机日历本月的日程。JSON：{"year":年份数字,"month":月份数字,"events":[{"day":日期数字,"title":"日程标题","time":"HH:mm 或 全天","note":"备注（可空）","you":是否和${userName()}有关 true/false}]（6~8 个，至少一个只写了${userName()}的名字或一个符号）}`,
    });
    const arr = (v, k) => Array.isArray(v) ? v : (v && (v[k] || v.list || v.items)) || [];
    Object.assign(fix, {
        ph_lock: v => ({ wall: v.wall || '', code: String(v.code || '000000').replace(/\D/g, '').slice(0, 6).padEnd(6, '0'), hint: v.hint || '', battery: Math.max(1, Math.min(100, num(v.battery) || 62)), notes: arr(v.notes, 'notes').slice(0, 5).map(x => ({ app: x.app || '', title: x.title || '', text: x.text || '', time: x.time || '' })) }),
        ph_album: v => ({ photos: arr(v.photos, 'photos').slice(0, 9).map(x => ({ desc: x.desc || '', date: x.date || '', place: x.place || '' })), deleted: arr(v.deleted, 'deleted').slice(0, 5).map(x => ({ desc: x.desc || '', date: x.date || '', days: Math.max(1, Math.min(29, num(x.days) || 12)), why: x.why || '' })) }),
        ph_draft: v => arr(v, 'drafts').slice(0, 8).map(x => ({ to: x.to || '', text: x.text || '', time: x.time || '', sent: x.sent || '' })),
        ph_call: v => arr(v, 'calls').slice(0, 12).map(x => ({ name: x.name || '未知号码', type: ['in', 'out', 'miss'].includes(x.type) ? x.type : 'in', time: x.time || '', dur: x.dur || '', note: x.note || '' })),
        ph_search: v => arr(v, 'history').slice(0, 14).map(x => ({ q: typeof x === 'string' ? x : x.q || '', time: x.time || '' })),
        ph_trail: v => ({ date: v.date || '', stops: arr(v.stops, 'stops').slice(0, 7).map(x => ({ place: x.place || '', time: x.time || '', stay: x.stay || '', note: x.note || '' })) }),
        ph_screen: v => ({ total: v.total || '', pick: num(v.pick), first: v.first || '', apps: arr(v.apps, 'apps').slice(0, 6).map(x => ({ name: x.name || '', mins: num(x.mins) })), most: v.most || '', chat: v.chat || null, note: v.note || '' }),
        ph_music: v => ({ now: Object.assign({ title: '', artist: '', loops: 0, line: '', mood: '' }, v.now || {}), list: arr(v.list, 'list').slice(0, 6).map(x => ({ title: x.title || '', artist: x.artist || '', plays: num(x.plays) })), playlist: v.playlist || '' }),
        ph_cal: v => ({ year: num(v.year) || new Date().getFullYear(), month: Math.max(1, Math.min(12, num(v.month) || new Date().getMonth() + 1)), events: arr(v.events, 'events').map(x => ({ day: num(x.day), title: x.title || '', time: x.time || '', note: x.note || '', you: !!x.you })).filter(x => x.day >= 1 && x.day <= 31) }),
    });
    Object.assign(I, {
        phone: SVG('<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>'),
        ph_album: SVG('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/>'),
        ph_draft: SVG('<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>'),
        ph_call: SVG('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2"/>'),
        ph_search: SVG('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>'),
        ph_trail: SVG('<path d="M12 21s-6-5.5-6-11a6 6 0 0112 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>'),
        ph_screen: SVG('<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="8"/>'),
        ph_music: SVG('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),
        ph_cal: SVG('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
    });
    MODULES.splice(MODULES.length - 1, 0, { id: 'phone', name: '查手机', note: d => d.ph_lock ? (d.ph_open ? '已解锁' : '锁着 · ' + clip(d.ph_lock.hint, 10)) : '拿起 TA 的手机' });
    const hhmm = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    const today = () => { const d = new Date(); return `${d.getMonth() + 1}月${d.getDate()}日 星期${'日一二三四五六'[d.getDay()]}`; };

    // 锁屏 → 输密码 → 桌面
    PAGES.phone = {
        html: () => {
            const d = D() || {}; const L = d.ph_lock;
            if (!L) return head('查手机', charName() + ' 的手机') + `<div class="pk-hero-empty pk-rise"><span class="pk-ti pk-big">${I.phone}</span><p>${busy ? '' : 'TA 的手机正扣在桌上'}</p>${busy ? spinner('正在拿起…') : `<button type="button" class="pk-btn pk-mk">${I.phone}<span>拿起来看看</span></button>`}</div>`;
            const desk = `<div class="pk-desk">${PH_APPS.map(([id, n, en, c], i) => `<button type="button" class="pk-app" data-app="${id}" style="animation-delay:${120 + i * 45}ms"><span class="pk-app-i" style="background:${c}">${I[id]}</span><b>${n}</b></button>`).join('')}</div>`;
            return head('查手机', charName() + ' 的手机', `<button type="button" class="pk-rb pk-relock" title="锁上">${I.close.replace('M6 6l12 12M18 6L6 18', 'M7 11V8a5 5 0 0110 0v3M5 11h14v10H5z')}</button>`) + `<div class="pk-ph${d.ph_open ? ' pk-unlocked' : ''}"><div class="pk-ph-scr">
<div class="pk-ph-bar"><span>${hhmm()}</span><span class="pk-bat"><i style="width:${L.battery}%"></i></span></div>
<div class="pk-lock"><div class="pk-lk-time">${hhmm()}</div><div class="pk-lk-date">${today()}</div><div class="pk-lk-wall">${esc(L.wall)}</div>
<div class="pk-nots">${L.notes.map((n, i) => `<div class="pk-not" style="animation-delay:${300 + i * 140}ms"><small>${esc(n.app)} · ${esc(n.time)}</small><b>${esc(n.title)}</b><p>${bi(n.text)}</p></div>`).join('')}</div>
<button type="button" class="pk-swipe">向上滑动解锁</button></div>
<div class="pk-pass"><small>输入密码</small><div class="pk-dots">${'<i></i>'.repeat(6)}</div><div class="pk-hint">提示：${esc(L.hint)}</div><div class="pk-keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(k => k === '' ? '<span></span>' : `<button type="button" data-k="${k}">${k}</button>`).join('')}</div></div>
${desk}</div></div>`;
        },
        bind: pg => {
            const mk = pg.querySelector('.pk-mk');
            if (mk) mk.addEventListener('click', async () => { ac(); mk.closest('.pk-hero-empty').innerHTML = `<span class="pk-ti pk-big pk-shake">${I.phone}</span>${spinner('正在拿起…')}`; try { await make('ph_lock'); vib([10, 40, 10]); } catch (e) { toast(e.message || String(e), 'error'); } const p = cur('phone'); if (p) render(p, 'phone'); });
            const L = (D() || {}).ph_lock; if (!L) return;
            const ph = pg.querySelector('.pk-ph');
            const rl = pg.querySelector('.pk-relock'); if (rl) rl.addEventListener('click', () => { const d = D(); if (d) { d.ph_open = false; save(); } ph.classList.remove('pk-unlocked', 'pk-askpass'); vib(10); clunk(); });
            const sw = pg.querySelector('.pk-swipe'); let sy = null;
            const up = () => { ph.classList.add('pk-askpass'); swipeSound(); vib(6); };
            sw.addEventListener('click', up);
            pg.querySelector('.pk-lock').addEventListener('pointerdown', e => { sy = e.clientY; });
            pg.querySelector('.pk-lock').addEventListener('pointerup', e => { if (sy !== null && sy - e.clientY > 50) up(); sy = null; });
            let code = '', wrong = 0; const dots = [...pg.querySelectorAll('.pk-dots i')];
            pg.querySelectorAll('.pk-keys [data-k]').forEach(b => b.addEventListener('click', () => {
                const k = b.dataset.k; vib(5); tick();
                if (k === '⌫') code = code.slice(0, -1); else if (code.length < 6) code += k;
                dots.forEach((x, i) => x.classList.toggle('on', i < code.length));
                if (code.length === 6) {
                    if (code === L.code || wrong >= 2) {
                        if (code !== L.code) toast('试了三次……TA 的密码是 ' + L.code, 'info');
                        setTimeout(() => { ph.classList.add('pk-unlocked'); ph.classList.remove('pk-askpass'); const d = D(); if (d) { d.ph_open = true; save(); } ding(); vib([10, 30, 10]); }, 200);
                    } else { wrong++; const box = pg.querySelector('.pk-dots'); box.classList.remove('pk-no'); void box.offsetWidth; box.classList.add('pk-no'); vib([60, 40, 60]); pg.querySelector('.pk-hint').classList.add('on'); setTimeout(() => { code = ''; dots.forEach(x => x.classList.remove('on')); }, 450); }
                }
            }));
            pg.querySelectorAll('[data-app]').forEach(b => b.addEventListener('click', () => { vib(8); push(b.dataset.app); }));
        },
    };
    function tick() { if (!S().sound) return; const a = ac(); if (!a) return; const t = a.currentTime + 0.005; const o = a.createOscillator(); o.type = 'sine'; o.frequency.value = 1700; const g = a.createGain(); g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04); o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + 0.05); }

    // 每个 App：第一次打开自动生成，右上角重新生成
    function appPage(id, title, body, bind) {
        PAGES[id] = {
            html: () => { const v = (D() || {})[id]; return head(title, charName() + ' 的手机', v ? `<button type="button" class="pk-rb pk-regen">${I.redo}</button>` : '') + (v ? `<div class="pk-mod">${body(v)}</div>` : `<div class="pk-hero-empty"><span class="pk-ti pk-big pk-shake">${I[id]}</span>${spinner('正在打开' + title + '…')}</div>`); },
            bind: pg => {
                const go = async () => { if (busy) return toast('还在生成，稍等'); const m = pg.querySelector('.pk-mod'); if (m) m.outerHTML = `<div class="pk-hero-empty"><span class="pk-ti pk-big pk-shake">${I[id]}</span>${spinner('正在打开' + title + '…')}</div>`; try { await make(id); vib([10, 40, 10]); } catch (e) { toast(e.message || String(e), 'error'); } const p = cur(id); if (p) { render(p, id); const mm = p.querySelector('.pk-mod'); if (mm) mm.classList.add('pk-fresh'); } };
                const rg = pg.querySelector('.pk-regen'); if (rg) rg.addEventListener('click', () => { if (confirm('重新生成' + title + '？')) go(); });
                const v = (D() || {})[id]; if (v) { if (bind) bind(pg, v); } else if (!busy) go();
            },
        };
    }
    appPage('ph_album', '相册', v => `<div class="pk-seg pk-alseg"><button type="button" class="on" data-al="0">照片 ${v.photos.length}</button><button type="button" data-al="1">最近删除 ${v.deleted.length}</button></div>
<div class="pk-al" data-al-p="0"><div class="pk-ph-grid">${v.photos.map((p, i) => `<button type="button" class="pk-shot pk-rise" data-ph="${i}" style="animation-delay:${i * 50}ms;--h:${(i * 47) % 360}"><span>${esc(p.desc)}</span><small>${esc(p.date)}</small></button>`).join('')}</div></div>
<div class="pk-al pk-hide" data-al-p="1"><div class="pk-ph-grid">${v.deleted.map((p, i) => `<button type="button" class="pk-shot pk-del pk-rise" data-dl="${i}" style="animation-delay:${i * 50}ms;--h:${(i * 83) % 360}"><span>${esc(p.desc)}</span><em>${p.days} 天</em></button>`).join('')}</div><div class="pk-foot">这些照片会在显示的天数后永久删除。</div></div>`,
        (pg, v) => {
            pg.querySelectorAll('[data-al]').forEach(b => b.addEventListener('click', () => { pg.querySelectorAll('[data-al]').forEach(x => x.classList.toggle('on', x === b)); pg.querySelectorAll('[data-al-p]').forEach(x => { x.classList.toggle('pk-hide', x.dataset.alP !== b.dataset.al); if (x.dataset.alP === b.dataset.al) { x.classList.remove('pk-swap'); void x.offsetWidth; x.classList.add('pk-swap'); } }); vib(5); }));
            pg.querySelectorAll('[data-ph]').forEach(b => b.addEventListener('click', () => { const p = v.photos[Number(b.dataset.ph)]; story(p.date + (p.place ? ' · ' + p.place : ''), p.desc); }));
            pg.querySelectorAll('[data-dl]').forEach(b => b.addEventListener('click', () => { const p = v.deleted[Number(b.dataset.dl)]; story('最近删除 · ' + p.days + ' 天后永久删除', p.why, `<em class="pk-msub">${esc(p.date)} · ${esc(p.desc)}</em>`); }));
        });
    appPage('ph_draft', '草稿箱', v => `<div class="pk-box pk-list">${v.map((x, i) => `<button type="button" class="pk-tx pk-rise" data-dr="${i}" style="animation-delay:${i * 60}ms"><span class="pk-txm"><b>${esc(x.to)}</b><small>${esc(x.time)} · 未发送</small><em>${esc(clip(String(x.text).split(' // ')[0], 30))}</em></span>${I.chev}</button>`).join('')}</div><div class="pk-typer pk-hide"></div>`,
        (pg, v) => pg.querySelectorAll('[data-dr]').forEach(b => b.addEventListener('click', () => typeDraft(pg, v[Number(b.dataset.dr)]))));
    let typing = 0;
    async function typeDraft(pg, x) {
        const my = ++typing; const box = pg.querySelector('.pk-typer'); box.classList.remove('pk-hide');
        const raw = String(x.text); const [orig, zh] = raw.includes(' // ') ? [raw.split(' // ')[0], raw.split(' // ')[1]] : [raw, ''];
        box.innerHTML = `<div class="pk-ty-h">发给 ${esc(x.to)}</div><div class="pk-ty-in"><span class="pk-ty-t"></span><i class="pk-caret"></i></div>${zh ? `<div class="pk-ty-zh">${esc(zh)}</div>` : ''}<div class="pk-ty-sent"></div>`;
        box.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const t = box.querySelector('.pk-ty-t'); const chars = [...orig];
        for (let i = 1; i <= chars.length; i++) { if (my !== typing || !t.isConnected) return; t.textContent = chars.slice(0, i).join(''); if (i % 2) tick(); await sleep(55 + Math.random() * 60); }
        await sleep(900);
        for (let i = chars.length; i >= 0; i--) { if (my !== typing || !t.isConnected) return; t.textContent = chars.slice(0, i).join(''); await sleep(18); }
        if (x.sent) { const s = box.querySelector('.pk-ty-sent'); s.innerHTML = `<span>${bi(x.sent)}</span><small>已发送</small>`; s.classList.add('on'); ding(); }
        else { box.querySelector('.pk-ty-sent').innerHTML = '<small>最后什么也没发</small>'; box.querySelector('.pk-ty-sent').classList.add('on'); }
    }
    const CALL_IC = { in: '↙', out: '↗', miss: '↙' };
    appPage('ph_call', '通话', v => `<div class="pk-box pk-list">${v.map((x, i) => `<button type="button" class="pk-tx pk-call pk-rise${x.type === 'miss' ? ' pk-miss' : ''}" data-c="${i}" style="animation-delay:${i * 45}ms"><span class="pk-cic">${CALL_IC[x.type]}</span><span class="pk-txm"><b>${esc(x.name)}</b><small>${x.type === 'miss' ? '未接来电' : x.type === 'out' ? '呼出' : '呼入'}${x.dur ? ' · ' + esc(x.dur) : ''}</small></span><span class="pk-ctime">${esc(x.time)}</span></button>`).join('')}</div>`,
        (pg, v) => pg.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => { const x = v[Number(b.dataset.c)]; story(x.name, x.note, `<em class="pk-msub">${esc(x.time)}${x.dur ? ' · ' + esc(x.dur) : ''}</em>`); })));
    appPage('ph_search', '搜索记录', v => `<div class="pk-sbar">${I.ph_search}<span class="pk-sq"></span><i class="pk-caret"></i></div><div class="pk-box pk-list">${v.map((x, i) => `<div class="pk-tx pk-srow pk-rise" style="animation-delay:${200 + i * 50}ms">${I.ph_screen}<span class="pk-txm"><b>${esc(x.q)}</b></span><small class="pk-ctime">${esc(x.time)}</small></div>`).join('')}</div>`,
        async (pg, v) => { const q = pg.querySelector('.pk-sq'); const s = [...String((v[0] || {}).q || '')]; for (let i = 1; i <= s.length; i++) { if (!q.isConnected) return; q.textContent = s.slice(0, i).join(''); await sleep(90); } });
    appPage('ph_trail', '足迹', v => {
        const n = v.stops.length; const pts = v.stops.map((_, i) => { const x = 40 + (i % 2 ? 170 : 60) + Math.sin(i * 1.7) * 40, y = 40 + i * (220 / Math.max(1, n - 1)); return [Math.round(x), Math.round(y)]; });
        const path = pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
        return `<div class="pk-map"><svg viewBox="0 0 320 300"><defs><pattern id="pkgrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#e4e0da" stroke-width="1"/></pattern></defs><rect width="320" height="300" fill="url(#pkgrid)"/><path d="M0 120 Q160 90 320 150" stroke="#e8e3dc" stroke-width="14" fill="none"/><path d="M90 0 Q120 150 70 300" stroke="#e8e3dc" stroke-width="10" fill="none"/>
<path d="${path}" class="pk-route" fill="none" stroke="#2e2c2a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1200" stroke-dashoffset="1200"/>
${pts.map((p, i) => `<g class="pk-pin" style="animation-delay:${400 + i * 300}ms"><circle cx="${p[0]}" cy="${p[1]}" r="${i === n - 1 ? 7 : 5}" fill="${i === n - 1 ? '#d9a7a0' : '#2e2c2a'}"/><text x="${p[0] + 12}" y="${p[1] + 4}" font-size="11" fill="#6b6560">${esc(clip(v.stops[i].place, 9))}</text></g>`).join('')}</svg></div>
<div class="pk-h3">${esc(v.date)}</div><div class="pk-box pk-list">${v.stops.map((s, i) => `<div class="pk-tx pk-rise" style="animation-delay:${400 + i * 300}ms"><span class="pk-tl">${esc(s.time)}</span><span class="pk-txm"><b>${esc(s.place)}</b><small>停留 ${esc(s.stay)}</small><em>${esc(s.note)}</em></span></div>`).join('')}</div>`;
    });
    appPage('ph_screen', '屏幕时间', v => { const mx = Math.max(1, ...v.apps.map(a => a.mins)); return `<div class="pk-box pk-stat"><small class="pk-k">今日</small><b class="pk-big-t">${esc(v.total)}</b><div class="pk-sbars">${v.apps.map((a, i) => `<div class="pk-sb"><span>${esc(a.name)}</span><i><u style="--w:${(a.mins / mx * 100).toFixed(0)}%;animation-delay:${i * 120}ms"></u></i><em>${a.mins >= 60 ? Math.floor(a.mins / 60) + '时' + (a.mins % 60) + '分' : a.mins + '分'}</em></div>`).join('')}</div></div>
<div class="pk-box pk-st3w"><div><small>拿起次数</small><b data-count="${v.pick}" data-int="1">0</b></div><div><small>第一次拿起</small><b>${esc(v.first)}</b></div><div><small>拿起后先开</small><b>${esc(v.most)}</b></div></div>
${v.chat ? `<div class="pk-box pk-kv"><span>聊得最久</span><b>${esc(v.chat.name)} · ${num(v.chat.mins)} 分钟</b></div>` : ''}${v.note ? `<div class="pk-box pk-note"><p>${esc(v.note)}</p></div>` : ''}`; }, pg => countUp(pg));
    appPage('ph_music', '音乐', v => `<div class="pk-np"><div class="pk-vinyl"><i></i></div><b>${esc(v.now.title)}</b><small>${esc(v.now.artist)} · 单曲循环 ${num(v.now.loops)} 次</small>${v.now.line ? `<p class="pk-lyric">${esc(v.now.line)}</p>` : ''}<div class="pk-eq">${'<i></i>'.repeat(18)}</div></div>
${v.now.mood ? `<div class="pk-box pk-note"><small>TA 听这首的时候</small><p>${esc(v.now.mood)}</p></div>` : ''}
<div class="pk-h3">最近常听${v.playlist ? ' · 新建歌单「' + esc(v.playlist) + '」' : ''}</div><div class="pk-box pk-list">${v.list.map((x, i) => `<div class="pk-tx pk-rise" style="animation-delay:${i * 60}ms"><span class="pk-tl">${i + 1}</span><span class="pk-txm"><b>${esc(x.title)}</b><small>${esc(x.artist)}</small></span><span class="pk-ctime">${x.plays} 次</span></div>`).join('')}</div>`);
    appPage('ph_cal', '日历', v => {
        const first = new Date(v.year, v.month - 1, 1).getDay(), days = new Date(v.year, v.month, 0).getDate(); const ev = {}; v.events.forEach(e => { (ev[e.day] = ev[e.day] || []).push(e); });
        let cells = ''; for (let i = 0; i < first; i++) cells += '<span></span>';
        for (let d = 1; d <= days; d++) { const e = ev[d]; cells += `<button type="button" class="pk-day${e ? ' pk-has' : ''}${e && e.some(x => x.you) ? ' pk-yd' : ''}" ${e ? `data-d="${d}"` : ''} style="animation-delay:${d * 14}ms">${d}${e ? '<i></i>' : ''}</button>`; }
        return `<div class="pk-box pk-cal"><div class="pk-cal-h">${v.year} · ${v.month}月</div><div class="pk-cal-w">${'日一二三四五六'.split('').map(x => `<span>${x}</span>`).join('')}</div><div class="pk-cal-g">${cells}</div></div>
<div class="pk-box pk-list">${v.events.sort((a, b) => a.day - b.day).map((e, i) => `<div class="pk-tx pk-rise${e.you ? ' pk-you' : ''}" style="animation-delay:${300 + i * 50}ms"><span class="pk-tl">${e.day}日</span><span class="pk-txm"><b>${esc(e.title)}</b><small>${esc(e.time)}</small>${e.note ? `<em>${esc(e.note)}</em>` : ''}</span></div>`).join('')}</div>`;
    }, (pg, v) => pg.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', () => { const es = v.events.filter(e => e.day === Number(b.dataset.d)); story(`${v.month}月${b.dataset.d}日`, es.map(e => `${e.time} ${e.title}${e.note ? '（' + e.note + '）' : ''}`).join('\n')); })));

    /* ================= 设置 ================= */
    PAGES.set = {
        html: () => {
            const s = S(), a = s.api;
            return head('设置', '外观、双语、生成用的 API、声音') + `<div class="pk-h3">生成用的 API</div><div class="pk-seg">${[['st', '酒馆当前 API'], ['custom', '自定义 API']].map(([v, t]) => `<button type="button" data-mode="${v}" class="${a.mode === v ? 'on' : ''}">${t}</button>`).join('')}</div>
<div class="pk-box pk-form ${a.mode === 'custom' ? '' : 'pk-hide'}"><label><span>地址</span><input data-a="url" value="${esc(a.url)}" placeholder="https://xxx/v1"></label><label><span>密钥</span><input data-a="key" type="password" value="${esc(a.key)}" placeholder="sk-..."></label><label><span>模型</span><input data-a="model" value="${esc(a.model)}" placeholder="模型名"></label><label><span>温度</span><input data-a="temp" type="number" step="0.1" min="0" max="2" value="${esc(a.temp)}"></label></div>
<div class="pk-foot">酒馆当前 API：和正文用同一个连接；生成时会把推理强度临时调到最低，出得快一些，生成完自动改回。</div>
<button type="button" class="pk-btn pk-test">测一下</button>
<div class="pk-h3">外观</div><div class="pk-seg">${[['light', '日间'], ['dark', '夜间'], ['auto', '跟随系统']].map(([v, t]) => `<button type="button" data-theme="${v}" class="${(s.theme || 'light') === v ? 'on' : ''}">${t}</button>`).join('')}</div>
<div class="pk-h3">双语 · TA 说的话上面原文、下面中文</div><div class="pk-box pk-langs">${Object.entries(LANGS).map(([k, t]) => `<button type="button" class="pk-cell pk-pick${(s.lang || '') === k ? ' on' : ''}" data-lang="${k}"><span>${t}</span><em>✓</em></button>`).join('')}</div>
<div class="pk-foot">改了以后，重新生成的内容才是双语的。</div>
<div class="pk-h3">声音和震动</div><div class="pk-box">${[['sound', '打印声 / 翻卡声'], ['vib', '震动']].map(([k, t]) => `<label class="pk-sw"><span>${t}</span><input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}><i></i></label>`).join('')}</div>
<div class="pk-h3">数据</div><div class="pk-box"><button type="button" class="pk-cell pk-red pk-clear"><span>清空 ${esc(charName())} 的口袋</span></button></div>`;
        },
        bind: pg => {
            const s = S();
            pg.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { s.api.mode = b.dataset.mode; save(); pg.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x === b)); pg.querySelector('.pk-form').classList.toggle('pk-hide', s.api.mode !== 'custom'); }));
            pg.querySelectorAll('[data-a]').forEach(i => i.addEventListener('change', () => { s.api[i.dataset.a] = i.dataset.a === 'temp' ? Number(i.value) || 0.9 : i.value.trim(); save(); }));
            pg.querySelectorAll('[data-theme]').forEach(b => b.addEventListener('click', () => { s.theme = b.dataset.theme; save(); vib(6); pg.querySelectorAll('[data-theme]').forEach(x => x.classList.toggle('on', x === b)); theme(); }));
            pg.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => { s.lang = b.dataset.lang; save(); vib(6); pg.querySelectorAll('[data-lang]').forEach(x => x.classList.toggle('on', x === b)); }));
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

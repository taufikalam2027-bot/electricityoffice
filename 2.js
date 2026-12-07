// Event system: office-area icon -> event menu (events + missions, lucky spin, redeem code, token exchange).
// Low CPU: the whole setup is ONE document cached in localStorage (re-downloaded only when the ping says "ev" changed);
// mission progress is counted on the phone; the server is asked only when a reward is claimed (it verifies everything and
// hands out a fresh one-time ticket with every answer, so a copied / repeated request can never be accepted twice).
export function createEvents(X) {
    const {Net, S, bn, esc} = X
      , SE = () => (X.SETT().evx || {})
      , TZ = () => +SE().tz_hours || 0;
    const LS = {
        get: k => {
            try {
                return localStorage.getItem(k);
            } catch {
                return null;
            }
        }
        ,
        set: (k, v) => {
            try {
                localStorage.setItem(k, v);
            } catch {}
        }
    };
    const jparse = s => {
        try {
            return JSON.parse(s);
        } catch {
            return null;
        }
    }
    ;
    const nowS = () => Date.now() / 1000 + (Net.off || 0);
    const dkey = () => new Date((nowS() + TZ() * 3600) * 1000).toISOString().slice(0, 10);
    const E = {
        cfg: jparse(LS.get('bb_evcfg')),
        me: null,
        meAt: 0,
        P: jparse(LS.get('bb_evp')) || {
            p: {},
            seen: {}
        },
        cat: 'ev',
        cur: '',
        sub: 'm',
        open: false,
        busy: false,
        alert: false,
        idx: {},
        last: null,
        sig: '',
        msg: '',
        rdMsg: '',
        wheelRot: 0,
        spinning: false
    };
    if (!E.P.p)
        E.P.p = {};
    if (!E.P.seen)
        E.P.seen = {};
    let root, btn, pop, dirty = 0, lastSave = 0;
    const $q = (s, r=root) => r.querySelector(s);

    // ---------- config (cached) ----------
    const live = (o, t=nowS()) => o.on !== false && (!o.start || t >= o.start) && (!o.end || t < o.end);
    const evs = () => ((E.cfg && E.cfg.events) || []).filter(e => live(e)).sort( (a, b) => (a.order - b.order) || (a.start - b.start));
    const mlive = (e, m, t=nowS()) => (!m.start || t >= m.start) && (!m.end || t < m.end);
    function reindex() {
        E.idx = {};
        for (const e of evs())
            for (const m of e.missions)
                (E.idx[m.metric] = E.idx[m.metric] || []).push([e, m]);
    }
    async function loadCfg() {
        const r = await Net.get('/api/evx');
        if (!r || r.ok === false || !r.events)
            return false;
        E.cfg = r;
        LS.set('bb_evcfg', JSON.stringify(r));
        reindex();
        if (E.open)
            render(true);
        return true;
    }
    async function loadMe(force) {
        if (!force && E.me && Date.now() - E.meAt < 15000)
            return E.me;
        const r = await Net.get('/api/ev/me');
        if (!r || !r.ok)
            return E.me;
        E.me = r;
        E.meAt = Date.now();
        if (!E.cfg || E.cfg.v !== r.v)
            await loadCfg();
        alertCalc();
        return r;
    }
    const wheelOn = () => !!(E.cfg && E.cfg.spin && E.cfg.spin.on && E.cfg.spin.segs.length > 0);
    const roy = () => {
        const R = E.cfg && E.cfg.roy;
        if (!R || !R.list)
            return [];
        const t = nowS();
        return R.list.filter(r => (!r.start || t >= r.start) && (!r.end || t < r.end));
    }
    ;
    const enabled = () => SE().enabled !== false;
    const tabOn = c => (c === 'ml' ? SE().mail_on !== false : c === 'ev' ? SE().events_on !== false && evs().length > 0 : c === 'sp' ? SE().spin_on !== false && !!E.cfg && (wheelOn() || roy().length > 0) : SE().redeem_on !== false);

    // ---------- progress ----------
    const pkey = (e, m) => e.id + ':' + m.id;
    function getP(e, m) {
        const r = E.P.p[pkey(e, m)];
        if (!r)
            return 0;
        if (m.rep === 'daily' && r[1] !== dkey())
            return 0;
        return r[0] || 0;
    }
    const claimed = (e, m) => !!(E.me && E.me.cl && E.me.cl[e.id] && E.me.cl[e.id][m.id]);
    const chestDone = e => !!(E.me && E.me.ch && E.me.ch[e.id]);
    const ready = (e, m) => mlive(e, m) && !claimed(e, m) && getP(e, m) >= m.target;
    const doneN = e => e.missions.filter(m => claimed(e, m)).length;
    const chestReady = e => e.chest && e.chest.on && e.missions.length > 0 && !chestDone(e) && doneN(e) === e.missions.length;
    const evAlert = e => e.missions.some(m => ready(e, m)) || chestReady(e);
    function alertCalc() {
        E.alert = enabled() && ((SE().events_on !== false && evs().some(evAlert)) || mailUn() > 0);
    }
    function add(metric, n=1) {
        const L = E.idx[metric];
        if (!L || !(n > 0))
            return;
        const dk = dkey()
          , t = nowS();
        let ch = false;
        for (const [e,m] of L) {
            if (!mlive(e, m, t) || claimed(e, m))
                continue;
            const k = pkey(e, m);
            let r = E.P.p[k];
            if (!r || (m.rep === 'daily' && r[1] !== dk))
                r = E.P.p[k] = [0, dk];
            if (r[0] >= m.target)
                continue;
            r[0] = Math.min(m.target, r[0] + n);
            ch = true;
            if (r[0] >= m.target)
                E.alert = true;
        }
        if (ch) {
            dirty = 1;
            if (E.open)
                E.sig = '';
        }
    }
    function save(force) {
        if (!dirty || (!force && Date.now() - lastSave < 8000))
            return;
        dirty = 0;
        lastSave = Date.now();
        LS.set('bb_evp', JSON.stringify(E.P));
    }
    const REPS = [['paid', 'collect_bills'], ['coll', 'collect_money'], ['cuts', 'line_cut'], ['beat', 'beaten'], ['mob', 'mob'], ['used', 'units_used']];
    function tick() {
        // called once per game second
        if (!E.cfg || !X.ready())
            return;
        const r = S.rep || {}
          , L = E.last;
        if (!L) {
            E.last = {
                sc: S.score | 0,
                ...Object.fromEntries(REPS.map( ([k]) => [k, r[k] || 0]))
            };
            add('login', 1);
            return;
        }
        add('play_min', 1 / 60);
        for (const [k,m] of REPS) {
            const v = r[k] || 0;
            let d = v - L[k];
            if (d < 0)
                d = v;
            if (d > 0)
                add(m, d);
            L[k] = v;
        }
        const sc = S.score | 0
          , d = sc - L.sc;
        if (d > 0 && d < 400)
            add('score', d);
        L.sc = sc;
        save();
    }

    // ---------- helpers ----------
    const img = (u, f, c='') => u ? `<img class="${c}" src="${esc(u)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-f="${esc(f)}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:this.dataset.f}))">` : `<span>${esc(f)}</span>`;
    const left = s => {
        s = Math.max(0, Math.floor(s));
        const d = s / 86400 | 0
          , h = (s % 86400) / 3600 | 0
          , m = (s % 3600) / 60 | 0;
        return d > 0 ? `${bn(d)} দিন ${bn(h)} ঘণ্টা` : h > 0 ? `${bn(h)} ঘণ্টা ${bn(m)} মিনিট` : `${bn(Math.max(1, m))} মিনিট`;
    }
    ;
    const KN = {
        key: ['🗝', 'চাবি', 'মেজের চাবি'],
        money: ['💰', 'টাকা', 'টাকা'],
        score: ['🏆', 'স্কোর', 'স্কোর'],
        unit: ['⚡', 'ইউনিট', 'বিদ্যুৎ ইউনিট'],
        token: ['🎟', 'টোকেন', 'ইভেন্ট টোকেন'],
        spin: ['🎡', 'স্পিন টিকেট', 'লাকি স্পিন'],
        emote: ['🎭', 'ইমোট', 'ইমোট'],
        char: ['🧍', 'ক্যারেক্টার', 'ক্যারেক্টার'],
        outfit: ['👕', 'পোশাক', 'পোশাক / আউটফিট'],
        badge: ['🏅', 'ব্যাজ', 'ব্যাজ'],
        lab: ['🧪', 'ল্যাব', 'ল্যাব আইটেম'],
        bg: ['🕴️', 'বডিগার্ড', 'বডিগার্ড'],
        item: ['🛒', 'আইটেম', 'স্টোর আইটেম'],
        ct: ['🪙', 'টোকেন', 'এক্সট্রা টোকেন']
    };
    function rwInfo(r) {
        r = r || {
            k: ''
        };
        const K = KN[r.k] || ['🎁', r.k, r.k]
          , P = S.pub || {};
        let ic = r.icon || ''
          , em = K[0]
          , nm = K[1]
          , tp = K[2];
        const IC = (E.cfg && E.cfg.ic) || {}
          , IB = IC.base || {};
        // admin Icon set: one permanent icon per event item type
        if (IB[r.k]) {
            ic = ic || IB[r.k].icon || '';
            if (IB[r.k].emoji)
                em = IB[r.k].emoji;
            if (IB[r.k].name)
                nm = IB[r.k].name;
        } else if (r.k === 'ct') {
            const x = (IC.ct || []).find(t => t.id === r.id);
            if (x) {
                nm = x.name;
                tp = x.desc || tp;
                em = x.emoji || em;
                ic = ic || x.icon || '';
            }
        }
        if (r.k === 'emote') {
            const x = (P.emotes || []).find(e => e.name === r.id);
            if (x) {
                nm = x.name;
                em = x.icon || em;
            } else
                nm = r.id || nm;
        } else if (r.k === 'char') {
            const x = (P.avatars || []).find(e => e.id === r.id);
            if (x) {
                nm = x.name;
                ic = ic || x.preview || '';
            }
        } else if (r.k === 'outfit') {
            const x = (P.outfits || []).find(e => e.id === r.id);
            if (x) {
                nm = x.name;
                ic = ic || x.preview || '';
            }
        } else if (r.k === 'badge') {
            if (/^https?:/.test(r.id))
                ic = ic || r.id;
            else if (r.id)
                em = r.id;
        } else if (r.k === 'lab') {
            const v = X.labInfo(r.id);
            if (v) {
                nm = v.nm;
                ic = ic || v.ic || '';
                em = v.emo || em;
            }
        } else if (r.k === 'item') {
            const x = (P.items || []).find(e => e.id === r.id);
            if (x) {
                nm = x.name;
                ic = ic || x.icon_url || '';
            }
        }
        if (r.label)
            nm = r.label;
        const timed = ['emote', 'char', 'outfit', 'badge', 'lab', 'bg'].includes(r.k)
          , qty = r.amt > 1 || ['money', 'unit', 'token', 'score', 'spin', 'ct'].includes(r.k) ? r.amt : 0;
        const dur = timed ? (r.days > 0 ? `${bn(r.days)} ${r.k === 'lab' ? 'গেম-দিন' : 'দিন'} মেয়াদ` : (r.k === 'lab' ? 'ডিফল্ট মেয়াদ' : 'স্থায়ী')) : '';
        return {
            ic,
            em,
            nm,
            tp,
            qty,
            dur,
            lv: r.k === 'lab' ? `লেভেল ${bn(r.amt)}` : r.k === 'bg' ? `HP ${bn(r.amt)}` : ''
        };
    }
    const qtxt = (r, i) => r.k === 'money' ? '৳' + bn(r.amt) : (i.qty ? '×' + bn(i.qty) : '');
    const chip = (r, j) => {
        const i = rwInfo(r);
        return `<button class="evc" data-rw="${j}" data-rj="${esc(JSON.stringify(r))}" aria-label="${esc(i.nm)}"><span class="evci">${img(i.ic, i.em)}</span>${qtxt(r, i) ? `<i>${qtxt(r, i)}</i>` : ''}</button>`;
    }
    ;
    let RWL = [];
    // reward lists behind the chips of the current screen (data-rw = index into this array)
    const chips = L => (L || []).map(r => {
        RWL.push(r);
        return chip(r, RWL.length - 1);
    }
    ).join('');
    function showPop(el, r) {
        const i = rwInfo(r)
          , b = el.getBoundingClientRect()
          , rb = root.getBoundingClientRect();
        pop.innerHTML = `<div class="evpi">${img(i.ic, i.em)}</div><div><b>${esc(i.nm)}</b><small>${esc(i.tp)}${qtxt(r, i) ? ' · ' + qtxt(r, i) : ''}${i.lv ? ' · ' + i.lv : ''}</small>${i.dur ? `<small class="d">⏳ ${esc(i.dur)}</small>` : ''}</div>`;
        pop.style.display = 'flex';
        const w = pop.offsetWidth
          , h = pop.offsetHeight;
        let x = b.left - rb.left + b.width / 2 - w / 2
          , y = b.top - rb.top - h - 8;
        if (y < 4)
            y = b.bottom - rb.top + 8;
        pop.style.left = Math.max(6, Math.min(rb.width - w - 6, x)) + 'px';
        pop.style.top = Math.max(4, y) + 'px';
        clearTimeout(showPop.t);
        showPop.t = setTimeout( () => pop.style.display = 'none', 2600);
    }

    // ---------- UI ----------
    function build() {
        root = document.createElement('div');
        root.id = 'evx';
        root.hidden = true;
        root.innerHTML = `<div class="ev-bg" id="evBg"></div><div class="ev-ft"></div><div class="ev-top"><div class="ev-ttl art" id="evTtl"></div><div class="ev-cats" id="evCats"></div><div class="ev-chips" id="evChips"></div><button class="ev-x" id="evX" aria-label="close">✕</button></div><div class="ev-main" id="evMain"></div><div class="ev-pop" id="evPop"></div><div class="ev-res" id="evRes" hidden></div>`;
        document.body.appendChild(root);
        pop = $q('#evPop');
        btn = document.createElement('button');
        btn.id = 'bEv';
        btn.type = 'button';
        btn.setAttribute('aria-label', 'Event');
        btn.innerHTML = `<span class="evi"></span><b></b><i class="evd"></i>`;
        document.body.appendChild(btn);
        btn.onclick = () => openMenu();
        mzb = document.createElement('button');
        mzb.id = 'bMz';
        mzb.type = 'button';
        mzb.setAttribute('aria-label', 'Maze');
        mzb.innerHTML = `<span class="evi mz">🌀</span><b></b>`;
        document.body.appendChild(mzb);
        mzb.onclick = mzAsk;
        $q('#evX').onclick = closeMenu;
        root.addEventListener('click', onClick);
        document.addEventListener('keydown', e => {
            if (E.open && e.key === 'Escape')
                closeMenu();
        }
        );
    }
    function iconPaint() {
        const u = SE().icon
          , s = btn.querySelector('.evi')
          , t = SE().title || 'ইভেন্ট';
        const sig = (u || '') + t;
        if (btn._sig === sig)
            return;
        btn._sig = sig;
        s.innerHTML = u ? `<img src="${esc(u)}" alt="" referrerpolicy="no-referrer" onerror="this.replaceWith('🎉')">` : '🎉';
        btn.querySelector('b').textContent = t;
    }
    let vis = false
      , mzb = null
      , mzv = false;
    function mzAsk() {
        // office-only button below the event icon: asks, then the game enters the maze scene
        const M = (E.cfg && E.cfg.mz) || {};
        if (document.querySelector('.mzdlg'))
            return;
        const d = document.createElement('div');
        d.className = 'mzdlg';
        d.innerHTML = `<div class="c"><h3>🌀 ${esc(M.title || 'ভুলভুলাইয়া')}</h3><p>বিশাল ধাঁধার মেজ। ঢোকার পথ একটা, বেরোনোর পথ আলাদা। বেরোতে পারলে পুরস্কার!</p><p class="mzk">⏳ লোড হচ্ছে…</p><div class="r"><button data-x>বন্ধ</button><button class="y" data-g hidden>ঢুকব</button></div></div>`;
        document.body.appendChild(d);
        d.onclick = e => {
            if (e.target === d)
                d.remove();
        }
        ;
        d.querySelector('[data-x]').onclick = () => d.remove();
        const go = d.querySelector('[data-g]')
          , k = d.querySelector('.mzk');
        Net.call('/api/mz', {
            a: 'st'
        }).then(r => {
            if (!r || !r.ok) {
                k.textContent = '✕ এখন খোলা নেই';
                return;
            }
            if (r.active)
                k.innerHTML = `▶ আপনার মেজ চলছে। আবার ঢুকতে <b>চাবি লাগবে না</b>।`;
            else
                k.innerHTML = `🗝 চাবি লাগবে: <b>${bn(r.cost)}টি</b> (আপনার আছে: <b>${bn(r.keys)}টি</b>)<br><small>ঢুকলে দরজা বন্ধ হবে। মাঝপথে ছাড়লে চাবি হারাবেন। সময়: ${bn(Math.round(r.time / 60 * 10) / 10)} মিনিট।</small>`;
            go.textContent = r.active ? '▶ আবার ঢুকুন' : '🗝 ঢুকব';
            go.hidden = false;
            go.disabled = !r.active && r.keys < r.cost;
            if (go.disabled)
                go.textContent = 'চাবি নেই';
            go.onclick = async () => {
                go.disabled = true;
                const ok = await X.mazeStart();
                if (ok)
                    d.remove();
                else
                    go.disabled = false;
            }
            ;
        }
        );
    }
    function pos() {
        // called ~5x per second by the game loop
        if (!btn)
            return;
        const on = enabled() && X.started() && X.inOffice() && !X.blocked() && !E.open && (tabOn('ev') || tabOn('sp') || tabOn('rd'));
        if (on !== vis) {
            vis = on;
            btn.classList.toggle('show', on);
            if (on) {
                iconPaint();
                if (!E.me)
                    loadMe();
            }
        }
        if (on)
            btn.classList.toggle('alert', E.alert || mailUn() > 0);
        if (mzb) {
            const M = E.cfg && E.cfg.mz
              , mon = !!(M && M.on && enabled() && X.started() && X.inOffice() && !X.blocked() && !E.open && X.mazeReady());
            if (mon !== mzv) {
                mzv = mon;
                mzb.classList.toggle('show', mon);
                if (mon) {
                    const i = mzb.querySelector('.evi');
                    i.innerHTML = M.icon ? `<img src="${esc(M.icon)}" alt="" referrerpolicy="no-referrer" onerror="this.replaceWith('🌀')">` : '🌀';
                    mzb.querySelector('b').textContent = M.title || 'মেজ';
                }
            }
        }
    }
    function stamp() {
        return [E.mail.sig, E.cat, E.cur, E.sub, E.msg, E.rdMsg, E.cfg && E.cfg.v, E.me && E.me.tk, E.me && E.me.tok, Object.keys(E.P.p).map(k => E.P.p[k][0] | 0).join(','), (S.money | 0) >> 3, S.units | 0, E.spinning, E.roy, E.rsel, E.me && E.me.lk && JSON.stringify(E.me.lk), ((E.me && E.me.fd) || []).map(x => x[5]).join(',')].join('|');
    }
    async function openMenu() {
        if (!enabled() || E.open)
            return;
        X.freeMouse();
        E.open = true;
        root.hidden = false;
        document.body.classList.add('evopen');
        pop.style.display = 'none';
        if (!E.cat || !tabOn(E.cat))
            E.cat = ['ev', 'sp', 'rd'].find(tabOn) || 'ev';
        E.sig = '';
        render(true);
        await loadMe(true);
        render(true);
    }
    function closeMenu() {
        E.open = false;
        root.hidden = true;
        document.body.classList.remove('evopen');
        save(true);
        pos();
    }
    setInterval( () => {
        if (E.open && !document.hidden)
            render(false);
    }
    , 1000);
    setInterval( () => {
        if (E.open && E.cat === 'sp' && !E.spinning && !document.hidden)
            loadMe(true).then( () => render(false));
    }
    , 12000);
    // fresh winners for the live line

    function render(force) {
        if (!E.open)
            return;
        const ae = document.activeElement;
        if (!force && ae && ae.id === 'evCode')
            return;
        // never rebuild the page while the player is typing a code (it killed the keyboard)
        const sig = stamp();
        if (!force && sig === E.sig)
            return;
        E.sig = sig;
        RWL = [];
        const cfg = SE()
          , tabs = [['ev', cfg.tab_event || 'ইভেন্ট'], ['sp', cfg.tab_spin || 'লাকি স্পিন'], ['rd', cfg.tab_redeem || 'রিডিম কোড'], ['ml', cfg.tab_mail || 'Mail']].filter( ([k]) => tabOn(k));
        $q('#evTtl').textContent = cfg.title || 'ইভেন্ট';
        $q('#evCats').innerHTML = tabs.map( ([k,l]) => `<button data-cat="${k}" class="${E.cat === k ? 'on' : ''}">${esc(l)}${(k === 'ev' && evs().some(evAlert)) || (k === 'ml' && mailUn() > 0) ? '<i class="evd"></i>' : ''}</button>`).join('');
        $q('#evChips').innerHTML = `<span class="evch"><b>⚡</b>${bn(Math.round(S.units))} ইউনিট</span><span class="evch"><b>৳</b>${bn(S.money | 0)}</span>${cfg.token_on !== false ? `<span class="evch tk"><b>🎟</b>${bn((E.me && E.me.tok) | 0)}</span>` : ''}`;
        const M = $q('#evMain')
          , keep = M.querySelector('.ev-list')
          , st = keep ? keep.scrollTop : 0
          , st2 = (M.querySelector('.ev-left') || {}).scrollTop || 0;
        if (!tabs.length) {
            M.className = 'ev-main single';
            M.innerHTML = '<div class="ev-empty">এখন কোনো ইভেন্ট নেই</div>';
            setBg('');
            return;
        }
        if (E.cat === 'ev')
            drawEvents(M);
        else if (E.cat === 'sp')
            drawSpin(M);
        else if (E.cat === 'ml')
            drawMail(M);
        else
            drawRedeem(M);
        const l = M.querySelector('.ev-list');
        if (l)
            l.scrollTop = st;
        const l2 = M.querySelector('.ev-left');
        if (l2)
            l2.scrollTop = st2;
    }
    let bgNow = '';
    function setBg(u) {
        u = u || SE().default_bg || '';
        if (u === bgNow)
            return;
        bgNow = u;
        const b = $q('#evBg');
        b.classList.remove('in');
        b.style.backgroundImage = u ? `url("${u.replace(/"/g, '%22')}")` : '';
        void b.offsetWidth;
        b.classList.add('in');
        root.classList.toggle('hasbg', !!u);
    }
    function newest() {
        const nd = (+SE().new_days || 3) * 86400
          , t = nowS();
        return evs().filter(e => !E.P.seen[e.id] && (!e.start || t - e.start < nd))[0];
    }
    function drawEvents(M) {
        const L = evs();
        if (!L.length) {
            M.className = 'ev-main single';
            M.innerHTML = '<div class="ev-empty">এখন কোনো ইভেন্ট নেই</div>';
            setBg('');
            return;
        }
        let cur = L.find(e => e.id === E.cur);
        if (!cur) {
            cur = newest() || L[0];
            E.cur = cur.id;
        }
        E.P.seen[cur.id] = 1;
        dirty = 1;
        const nw = newest()
          , t = nowS()
          , cfg = SE();
        setBg(cur.bg);
        const sub = cur.shop !== false && cfg.token_on !== false ? E.sub : 'm'
          , done = doneN(cur)
          , tot = cur.missions.length
          , ch = cur.chest;
        const cards = L.map(e => `<button class="ev-card ${e.id === cur.id ? 'on' : ''}" data-ev="${esc(e.id)}"><span class="ev-ci">${img(e.icon, e.emoji || '🎉')}</span><span class="ev-cn"><b>${esc(e.name)}</b><small>${e.end ? left(e.end - t) + ' বাকি' : 'চলছে'}</small></span>${evAlert(e) ? '<i class="evd"></i>' : ''}</button>`).join('');
        let right = '';
        if (sub === 'm') {
            right = `<div class="ev-list"><div class="ev-mbg" ${cur.mbg ? `style="background-image:url('${esc(cur.mbg)}')"` : ''}></div>` + (cur.missions.filter(m => mlive(cur, m, t)).map(m => {
                const p = Math.min(m.target, getP(cur, m))
                  , pct = Math.round(p / m.target * 100)
                  , cl = claimed(cur, m)
                  , rd = !cl && p >= m.target;
                const cnt = m.metric === 'play_min' ? `${bn(Math.floor(p))}/${bn(m.target)}` : `${bn(Math.floor(p))}/${bn(m.target)}`;
                return `<div class="evm ${cl ? 'cl' : rd ? 'rd' : ''}"><div class="evm-m"><div class="evm-t"><b>${esc(m.title)}</b><span>${cnt}</span></div><div class="evm-b"><i style="width:${pct}%"></i></div>${m.end || m.rep === 'daily' ? `<small>${m.rep === 'daily' ? '🔁 দৈনিক' : ''}${m.rep === 'daily' && m.end ? ' · ' : ''}${m.end ? '⏳ ' + left(m.end - t) + ' বাকি' : ''}</small>` : ''}</div><div class="evm-r">${chips(m.rewards)}</div>${cl ? '<span class="evb ok">নেওয়া হয়েছে</span>' : rd ? `<button class="evb go" data-claim="${esc(m.id)}">নিন</button>` : '<span class="evb">চলছে</span>'}</div>`;
            }
            ).join('') || '<div class="ev-empty">কোনো মিশন নেই</div>') + '</div>';
        } else {
            const items = (E.cfg.shop || []).filter(x => (!x.ev || x.ev === cur.id) && live(x, t))
              , tok = (E.me && E.me.tok) | 0
              , shp = (E.me && E.me.shp) || {};
            right = `<div class="ev-list ev-shop"><div class="ev-mbg" ${cur.mbg ? `style="background-image:url('${esc(cur.mbg)}')"` : ''}></div>` + (items.map(x => {
                const n = shp[x.id] | 0
                  , lim = x.limit && n >= x.limit
                  , poor = tok < x.cost;
                return `<div class="evs"><div class="evs-i">${img(x.icon, x.emoji || '🎁')}</div><div class="evs-m"><b>${esc(x.name)}</b><div class="evs-r">${chips(x.rewards)}</div>${x.limit ? `<small>${bn(n)}/${bn(x.limit)} নেওয়া হয়েছে</small>` : ''}</div><button class="evb ${lim || poor ? '' : 'go'}" data-buy="${esc(x.id)}" ${lim ? 'disabled' : ''}>${lim ? 'শেষ' : '🎟 ' + bn(x.cost)}</button></div>`;
            }
            ).join('') || '<div class="ev-empty">এখন কোনো আইটেম নেই</div>') + '</div>';
        }
        const tabs = `<div class="ev-tabs"><button data-sub="m" class="${sub === 'm' ? 'on' : ''}">${esc(cfg.tab_mission || 'দৈনিক মিশন')}</button>${cur.shop !== false && cfg.token_on !== false ? `<button data-sub="t" class="${sub === 't' ? 'on' : ''}">${esc(cfg.tab_token || 'টোকেন এক্সচেঞ্জ')}</button>` : ''}</div>`;
        const chest = sub === 'm' && ch && ch.on && tot ? `<div class="ev-chest ${chestReady(cur) ? 'rd' : ''}"><span class="evk">${chestDone(cur) ? '🎁' : '📦'}</span><div class="evk-m"><b>${esc(cfg.chest_title || 'সব মিশন শেষ করলে বোনাস চেস্ট')}</b><div class="evm-b"><i style="width:${Math.round((chestDone(cur) ? tot : done) / tot * 100)}%"></i></div></div><span class="evk-n">${bn(chestDone(cur) ? tot : done)}/${bn(tot)}</span><div class="evk-r">${chips(ch.rewards)}</div>${chestDone(cur) ? '<span class="evb ok">নেওয়া হয়েছে</span>' : chestReady(cur) ? '<button class="evb go" data-chest="1">চেস্ট নিন</button>' : ''}</div>` : '';
        M.className = 'ev-main';
        M.innerHTML = `<div class="ev-left">${cards}</div><div class="ev-mid">${nw ? `<button class="ev-new" data-ev="${esc(nw.id)}">${esc(cfg.new_pill || 'নতুন ইভেন্ট')}</button>` : '<span></span>'}<div class="ev-ban"><b class="art">${esc(cur.name)}</b>${cur.desc ? `<span>${esc(cur.desc)}</span>` : ''}</div></div><div class="ev-right">${tabs}${right}${chest}</div>`;
    }

    // ----- Luck Royal: a grid of prizes, a light that runs round the ring (fast -> slower -> stops on the prize the SERVER picked), luck meter, preview, sound
    const RRING = [0, 1, 2, 3, 7, 11, 10, 9, 8, 4];
    // grid cell (4 x 3) of ring slot k; cells 5 + 6 (middle) hold the luck meter
    const RARC = ['', 'r1', 'r2', 'r3'];
    function ryArrange(items) {
        // slot -> item index. The two rarest (epic+) prizes sit in the two corners, the rest keep the admin order
        const idx = items.map( (_, i) => i)
          , top = idx.filter(i => (items[i].rar | 0) >= 2).sort( (a, b) => (items[b].rar | 0) - (items[a].rar | 0)).slice(0, 2)
          , rest = idx.filter(i => !top.includes(i))
          , slot = new Array(10).fill(-1);
        if (top[0] !== undefined)
            slot[0] = top[0];
        if (top[1] !== undefined)
            slot[5] = top[1];
        for (let k = 0; k < 10; k++)
            if (slot[k] < 0 && rest.length)
                slot[k] = rest.shift();
        return slot;
    }
    const dcd = s => {
        s = Math.max(0, Math.floor(s));
        const d = s / 86400 | 0
          , z = n => bn(String(n).padStart(2, '0'));
        return (d > 0 ? bn(d) + ' দিন ' : '') + z((s % 86400) / 3600 | 0) + ':' + z((s % 3600) / 60 | 0) + ':' + z(s % 60);
    }
    ;
    function roTabs(el, R, mode) {
        if (!el)
            return;
        const t = nowS()
          , cfg = E.cfg.roy.rc
          , wo = wheelOn()
          , sig = R.map(r => r.id).join(',') + '|' + E.roy + '|' + mode + wo + E.cfg.v;
        if (el.dataset.s !== sig) {
            el.dataset.s = sig;
            el.innerHTML = R.map(r => `<button type="button" class="ry-tab ${E.roy === r.id ? 'on' : ''}" data-roy="${esc(r.id)}" style="${r.color ? `--tc:${esc(r.color)}` : ''}"><span class="ry-ti">${img(r.icon, r.emoji || '🍀')}</span><b>${esc(r.name)}</b><small data-cd="${esc(r.id)}"></small></button>`).join('') + (wo ? `<button type="button" class="ry-tab w ${E.roy === 'wheel' ? 'on' : ''}" data-roy="wheel"><span class="ry-ti">🎡</span><b>${esc(cfg.tab_wheel || 'সাধারণ স্পিন')}</b><small>সবসময় চালু</small></button>` : '');
        }
        el.querySelectorAll('[data-cd]').forEach(x => {
            const r = R.find(q => q.id === x.dataset.cd);
            x.textContent = r && r.end ? '⏳ ' + left(r.end - t) : 'চলছে';
        }
        );
    }
    function ryCost(r, n) {
        const rc = E.cfg.roy.rc
          , price = r.price || rc.price
          , cc = rc.card_cost | 0 || 1
          , cards = (E.me && E.me.spin && E.me.spin.tk) | 0
          , useC = Math.min(Math.floor(cards / cc), n)
          , money = (n - useC) * price;
        return {
            useC,
            money,
            ok: money <= 0 || (price > 0 && S.money >= money),
            txt: [useC ? `🎫 ${bn(useC * cc)}` : '', money ? `৳${bn(money)}` : ''].filter(Boolean).join(' + ')
        };
    }
    function drawRoyal(M, R) {
        const cur = R.find(r => r.id === E.roy) || R[0]
          , rc = E.cfg.roy.rc
          , ver = E.cfg.v + '|' + cur.id;
        setBg(cur.bg);
        M.className = 'ev-main single';
        let w = M.querySelector('.ry');
        if (!w || w.dataset.v !== ver) {
            const slot = ryArrange(cur.items);
            E.rslot = slot;
            const cells = new Array(12).fill('');
            slot.forEach( (ii, k) => {
                const g = ii >= 0 ? cur.items[ii] : null
                  , c = RRING[k];
                cells[c] = g ? `<button type="button" class="ry-c ${RARC[g.rar | 0]}" data-ri="${ii}" data-slot="${k}" style="grid-area:${Math.floor(c / 4) + 1}/${c % 4 + 1}">${(g.rar | 0) >= 2 ? '<em>রেয়ার</em>' : ''}<span class="ry-ci">${img(g.icon || g.pimg, g.emoji || '🎁')}</span><u>${esc(g.label)}</u></button>` : `<div class="ry-c e" style="grid-area:${Math.floor(c / 4) + 1}/${c % 4 + 1}"></div>`;
            }
            );
            M.innerHTML = `<div class="ry" data-v="${esc(ver)}"><div class="ry-tabs" id="ryTabs"></div><div class="ry-top"><div class="sp2-tk" id="spTk"></div></div>
      <div class="ry-bd" id="ryBd">${cells.join('')}<div class="ry-lk" id="ryLk"><div class="ry-lh" id="ryLh"></div><div class="ry-ln"><b id="ryLn"></b><small id="ryLm"></small></div><div class="ry-lbar"><i id="ryLb"></i></div><div class="ry-lt" id="ryLt"></div></div></div>
      <div class="ry-pv" id="ryPv"></div><div class="ry-ft" id="ryFt"></div></div>`;
            w = M.querySelector('.ry');
            E.rsel = -1;
            E.rpos = 0;
        }
        const g = id => w.querySelector('#' + id)
          , t = nowS()
          , me = E.me || {}
          , lm = cur.lmax || rc.luck_max
          , lk = ((me.lk || {})[cur.id]) | 0;
        roTabs(g('ryTabs'), R, 'v');
        g('ryLh').textContent = cur.ltitle || rc.luck_title;
        g('ryLn').textContent = bn(lk);
        g('ryLm').textContent = '/ ' + bn(lm);
        g('ryLb').style.width = Math.min(100, lk / lm * 100) + '%';
        const full = lk + 1 >= lm;
        g('ryLt').textContent = full ? (cur.lfull || rc.luck_full) : (cur.lnote || rc.luck_note).replace('{left}', bn(lm - lk)).replace('{max}', bn(lm));
        g('ryLk').classList.toggle('hot', full);
        if (E.rsel < 0 || !cur.items[E.rsel]) {
            const best = cur.items.reduce( (a, x, i) => (x.rar | 0) > (cur.items[a].rar | 0) ? i : a, 0);
            E.rsel = best;
        }
        const tk = g('spTk')
          , h = tkHtml({
            ticker_on: !E.cfg.spin || E.cfg.spin.ticker_on !== false,
            segs: cur.items.map(g => ({
                label: g.label,
                emoji: g.emoji,
                icon: g.icon,
                rar: g.rar,
                rewards: g.rw
            }))
        })
          , sig = h;
        if (tk.dataset.s !== sig) {
            tk.dataset.s = sig;
            tk.style.display = h ? '' : 'none';
            tk.innerHTML = h ? `<div class="sp2-tag"><i></i>লাইভ</div><div class="sp2-rail"><div class="sp2-run" style="animation-duration:${Math.max(24, (h.match(/sp2-ti/g) || []).length * 4.6)}s">${h}${h}</div></div>` : '';
        }
        ryPreview(w, cur);
        w.querySelectorAll('.ry-c[data-ri]').forEach(c => c.classList.toggle('sel', +c.dataset.ri === E.rsel && !E.rhit && !E.spinning));
        const ft = g('ryFt')
          , fs = [1, ...rc.combo].map(n => {
            const c = ryCost(cur, n)
              , tot = n + (n > 1 ? rc.bonus | 0 : 0);
            return `${n}:${c.txt}:${c.ok}:${tot}`;
        }
        ).join('|') + '|' + E.spinning + '|' + (cur.end ? Math.floor((cur.end - t) / 1) : 0);
        g('ryFt').dataset.q !== fs && ( () => {
            g('ryFt').dataset.q = fs;
            const cd = cur.end ? `<div class="ry-cd">⏳ রয়্যাল শেষ হবে: <b id="ryCd">${dcd(cur.end - t)}</b></div>` : '';
            g('ryFt').innerHTML = `${cd}<div class="ry-bt">` + [1, ...rc.combo].map( (n, i) => {
                const c = ryCost(cur, n)
                  , tot = n + (n > 1 ? rc.bonus | 0 : 0);
                return `<button type="button" class="ry-sb ${i ? 'b' : 'a'}" data-rsp="${n}" ${!c.ok || E.spinning ? 'disabled' : ''}>${bn(n)} স্পিন${n > 1 && rc.bonus ? ` <em>+${bn(rc.bonus)} ফ্রি</em>` : ''}<small>${esc(c.txt || 'ফ্রি')}</small></button>`;
            }
            ).join('') + '</div>';
        }
        )();
        const cdE = w.querySelector('#ryCd');
        if (cdE && cur.end)
            cdE.textContent = dcd(cur.end - t);
    }
    function ryPreview(w, cur) {
        const pv = w.querySelector('#ryPv')
          , g = cur.items[E.rsel];
        if (!g)
            return;
        const key = cur.id + E.rsel + E.cfg.v;
        if (pv.dataset.k === key)
            return;
        pv.dataset.k = key;
        const r = g.rar | 0
          , big = g.pimg || g.icon;
        pv.innerHTML = `<div class="ry-big ${RARC[r]}">${big ? `<img src="${esc(big)}" alt="" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'${esc(g.emoji || '🎁')}'}))">` : `<span>${esc(g.emoji || '🎁')}</span>`}</div><div class="ry-nm"><span class="ry-rr ${RARC[r]}">${['◇ সাধারণ', '★ বিরল', '◆ এপিক', '👑 লেজেন্ডারি'][r]}</span><b>${esc(g.label)}</b><small>${esc(g.desc || '')}</small>${g.pc != null ? `<div class="ry-pc">ড্রপ রেট ${bn(g.pc)}%</div>` : ''}<div class="ry-rw">${chips(g.rw)}</div></div>`;
    }
    // sound (tiny synth, no files) — follows the game's mute switch
    function snd(kind, a) {
        try {
            const C = X.audio && X.audio.ctx;
            if (!C || X.audio.muted())
                return;
            if (C.state === 'suspended')
                C.resume();
            const t = C.currentTime
              , v = (X.audio.vol ? X.audio.vol() : 1) || 1;
            const tone = (f, d, at, type, vol) => {
                const o = C.createOscillator()
                  , g = C.createGain();
                o.type = type || 'square';
                o.frequency.setValueAtTime(f, t + at);
                g.gain.setValueAtTime(0.0001, t + at);
                g.gain.exponentialRampToValueAtTime(Math.max(0.0002, (vol || 0.06) * v), t + at + 0.005);
                g.gain.exponentialRampToValueAtTime(0.0001, t + at + d);
                o.connect(g);
                g.connect(C.destination);
                o.start(t + at);
                o.stop(t + at + d + 0.02);
            }
            ;
            if (kind === 'tick')
                tone(a || 760, 0.05, 0, 'square', 0.035);
            else if (kind === 'go') {
                tone(330, 0.08, 0, 'sawtooth', 0.05);
                tone(495, 0.1, 0.07, 'sawtooth', 0.05);
            } else if (kind === 'stop') {
                tone(520, 0.14, 0, 'triangle', 0.09);
                tone(390, 0.2, 0.05, 'triangle', 0.07);
            } else if (kind === 'win') {
                [523, 659, 784].forEach( (f, i) => tone(f, 0.16, i * 0.09, 'triangle', 0.08));
            } else if (kind === 'epic') {
                [523, 659, 784, 1047].forEach( (f, i) => tone(f, 0.2, i * 0.1, 'triangle', 0.09));
                tone(262, 0.5, 0, 'sine', 0.07);
            } else if (kind === 'leg') {
                [523, 659, 784, 1047, 1319, 1568].forEach( (f, i) => tone(f, 0.26, i * 0.09, 'triangle', 0.1));
                tone(262, 0.9, 0, 'sine', 0.09);
                tone(392, 0.9, 0.1, 'sine', 0.07);
            } else if (kind === 'bad')
                tone(160, 0.25, 0, 'sawtooth', 0.06);
        } catch {}
    }
    function ryBurst(el, n, col) {
        if (!el)
            return;
        const b = document.createElement('div');
        b.className = 'ry-fx';
        for (let i = 0; i < n; i++) {
            const p = document.createElement('i')
              , a = Math.random() * 6.283
              , d = 30 + Math.random() * 60;
            p.style.cssText = `--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d).toFixed(0)}px;background:${col};animation-delay:${(Math.random() * 0.08).toFixed(2)}s`;
            b.appendChild(p);
        }
        el.appendChild(b);
        setTimeout( () => b.remove(), 1100);
    }
    function ryChase(cur, reqP) {
        // the light starts at once, speeds up, runs until the server answers, then slows down and stops on the prize
        return new Promise(done => {
            const slot = E.rslot || []
              , occ = slot.map( (ii, k) => ii >= 0 ? k : -1).filter(k => k >= 0)
              , n = occ.length
              , cells = occ.map(k => document.querySelector(`.ry-c[data-slot="${k}"]`))
              , A = {
                r: null,
                step: 0,
                pos: Math.min(E.rpos | 0, n - 1),
                target: -1,
                rem: 0
            };
            E.rAn = A;
            E.rhit = false;
            document.querySelectorAll('.ry-c').forEach(c => c.classList.remove('hit', 'sel', 'run'));
            if (!n)
                return done(null);
            reqP.then(r => {
                A.r = r;
            }
            );
            snd('go');
            const mark = () => {
                cells.forEach( (c, i) => c && c.classList.toggle('run', i === A.pos));
                const c = cells[A.pos];
                if (c) {
                    c.classList.remove('pk');
                    void c.offsetWidth;
                    c.classList.add('pk');
                }
            }
            ;
            const next = () => {
                if (E.rAn !== A)
                    return;
                let delay;
                if (A.target < 0) {
                    delay = Math.max(46, 230 - A.step * 20);
                    if (A.r && A.step >= 9) {
                        if (A.r.ok) {
                            const is = (A.r.is || []).filter(i => cur.items[i]);
                            if (!is.length) {
                                A.target = A.pos;
                                A.rem = 7;
                                A.fail = true;
                                loadCfg();
                            } // the phone still has an old prize list: stop the light, show the prize, fetch the new list
                            else {
                                const bi = is.reduce( (a, i) => ((cur.items[i].rar | 0) > (cur.items[a].rar | 0) ? i : a), is[0])
                                  , ti = Math.max(0, occ.findIndex(k => slot[k] === bi))
                                  , dist = (ti - A.pos + n) % n;
                                A.best = bi;
                                A.target = ti;
                                A.rem = dist + n * Math.max(2, Math.ceil((18 - dist) / n));
                            }
                        } else {
                            A.target = A.pos;
                            A.rem = 7;
                            A.fail = true;
                        }
                    }
                }
                if (A.target >= 0) {
                    delay = A.rem > 15 ? 46 : 46 + Math.pow(1 - A.rem / 15, 2.2) * 360;
                }
                if (A.target >= 0 && A.rem <= 0) {
                    const c = cells[A.pos];
                    E.rpos = A.pos;
                    E.rAn = null;
                    if (A.fail) {
                        document.querySelectorAll('.ry-c').forEach(x => x.classList.remove('run'));
                        snd('bad');
                        return done(A.r);
                    }
                    cells.forEach(x => x && x.classList.remove('run'));
                    if (c)
                        c.classList.add('hit');
                    E.rhit = true;
                    E.rsel = A.best;
                    const rr = (cur.items[A.best].rar | 0);
                    snd('stop');
                    setTimeout( () => snd(rr >= 3 ? 'leg' : rr >= 2 ? 'epic' : 'win'), 220);
                    ryBurst(c, rr >= 3 ? 34 : rr >= 2 ? 22 : 10, ['#ffd400', '#ffffff', '#ff8a00'][rr % 3]);
                    const bd = document.getElementById('ryBd');
                    if (bd && rr >= 2) {
                        bd.classList.add('shk');
                        setTimeout( () => bd.classList.remove('shk'), 600);
                    }
                    const pvw = document.querySelector('.ry');
                    if (pvw)
                        ryPreview(pvw, cur);
                    return setTimeout( () => done(A.r), rr >= 2 ? 1200 : 800);
                }
                A.pos = (A.pos + 1) % n;
                A.step++;
                if (A.target >= 0)
                    A.rem--;
                mark();
                snd('tick', 640 + Math.min(300, (360 - Math.min(360, delay)) * 0.9));
                setTimeout(next, delay);
            }
            ;
            mark();
            setTimeout(next, 120);
        }
        );
    }
    async function doRoyal(n) {
        const cur = roy().find(r => r.id === E.roy);
        if (!cur || E.spinning)
            return;
        const c = ryCost(cur, n);
        if (!c.ok)
            return X.say('✕ টাকা বা টিকেট কম');
        E.spinning = true;
        E.msg = '';
        E.rhit = false;
        E.sig = '';
        render(true);
        const sent = S.money;
        const r = await ryChase(cur, (async () => {
            try {
                for (let i = 0; i < 6; i++) {
                    const r = await act('/api/ev/royal', {
                        rid: cur.id,
                        n
                    });
                    if (r)
                        return r;
                    await new Promise(q => setTimeout(q, 250));
                }
                return {
                    ok: false,
                    err: 'offline'
                };
            } catch {
                return {
                    ok: false,
                    err: 'offline'
                };
            }
        }
        )());
        E.spinning = false;
        E.rhit = false;
        E.rAn = null;
        if (!r || !r.ok) {
            E.sig = '';
            render(true);
            return X.say('✕ ' + (r && r.err === 'fast' ? 'স্পিন বাতিল: একটু ধীরে, স্প্যাম ধরা পড়েছে' : r && r.err === 'ended' ? 'এই রয়্যাল শেষ হয়ে গেছে' : errText(r && r.err)));
        }
        if (E.me) {
            E.me.spin = r.sp;
            E.me.lk = {
                ...(E.me.lk || {}),
                [cur.id]: r.lk
            };
            if (r.fd)
                E.me.fd = r.fd;
        }
        const names = (r.is || []).map(i => cur.items[i]).filter(Boolean);
        finish(r, sent, '🍀 লাক রয়্যালে পেয়েছেন' + (names.length > 1 ? ` (${bn(names.length)}টি স্পিন)` : ''));
    }
    // ----- lucky spin
    const PAL = ['#ffd23c', '#ff8fbf', '#7fd1ff', '#a6e57f', '#ffb347', '#c9a7ff'];
    function wheelSVG(segs) {
        const n = segs.length
          , a = 2 * Math.PI / n
          , R = 150
          , C = 160;
        let s = `<svg viewBox="0 0 320 320" class="ev-wsvg"><circle cx="160" cy="160" r="158" fill="#0f2b63"/>`;
        segs.forEach( (g, i) => {
            const a0 = i * a - Math.PI / 2
              , a1 = a0 + a
              , x0 = C + R * Math.cos(a0)
              , y0 = C + R * Math.sin(a0)
              , x1 = C + R * Math.cos(a1)
              , y1 = C + R * Math.sin(a1)
              , mid = (a0 + a1) / 2
              , deg = mid * 180 / Math.PI + 90;
            s += `<path d="M${C} ${C}L${x0.toFixed(2)} ${y0.toFixed(2)}A${R} ${R} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z" fill="${g.color || PAL[i % PAL.length]}" stroke="#fff" stroke-width="2"/>`;
            const tx = C + R * 0.66 * Math.cos(mid)
              , ty = C + R * 0.66 * Math.sin(mid);
            s += `<g transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)}) rotate(${deg.toFixed(1)})">` + (g.icon ? `<image href="${esc(g.icon)}" x="-17" y="-34" width="34" height="34" preserveAspectRatio="xMidYMid slice"/>` : `<text y="-12" text-anchor="middle" font-size="26">${esc(g.emoji || '🎁')}</text>`) + `<text y="${g.icon ? 12 : 12}" text-anchor="middle" font-size="${n > 8 ? 11 : 13}" font-weight="800" fill="#14213d" paint-order="stroke" stroke="#fff8" stroke-width="2.5">${esc(g.label)}</text></g>`;
        }
        );
        return s + `<circle cx="160" cy="160" r="22" fill="#fff" stroke="#0f2b63" stroke-width="5"/></svg>`;
    }
    const RN = ['সাধারণ', 'বিরল', 'এপিক', 'লিজেন্ডারি'];
    const SEED = (Math.random() * 1e9) | 0;
    function shuf(a, k) {
        a = a.slice();
        let x = (SEED + (k | 0)) >>> 0;
        const rnd = () => {
            x = (x + 0x6D2B79F5) >>> 0;
            let t = x;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        }
        ;
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(rnd() * (i + 1));
            [a[i],a[j]] = [a[j], a[i]];
        }
        return a;
    }
    function tkHtml(sp) {
        // live line: rare winners only (server keeps up to 50 different names), shuffled per phone, mixed with prize teasers, so it never looks like one short list repeating
        if (sp.ticker_on === false)
            return '';
        const fd = shuf(((E.me && E.me.fd) || []).filter(x => (x[4] | 0) >= 2), 7)
          , real = fd.map( ([n,l,e,c,r]) => `<span class="sp2-ti r${r}">${r >= 2 ? '✨' : '👤'} <b>${esc(n)}</b> পেয়েছে ${img(c, e)} ${esc(l)}${r >= 3 ? ' ✨' : ''}</span>`);
        const tz = shuf(sp.segs.filter(g => (g.rewards || []).length && (g.rar | 0) >= 1), 3).map(g => `<span class="sp2-ti t r${g.rar | 0}">🎯 জিতুন ${img(g.icon, g.emoji)} ${esc(g.label)}</span>`);
        const out = [];
        for (let k = 0; out.length < 40 && (k < real.length || k < tz.length); k++) {
            if (k < real.length)
                out.push(real[k]);
            if (k < tz.length && (real.length < 10 || k % 2 === 0))
                out.push(tz[k]);
        }
        return out.join('');
    }
    function drawSpin(M) {
        const R = roy()
          , wo = wheelOn();
        if (R.length && !E.royInit && !E.spinning) {
            E.royInit = true;
            E.roy = R[0].id;
            E.rsel = -1;
        }
        // a Royal exists -> it opens FIRST (also when the menu was already open on the wheel before the Royal was added); the player can still tap the wheel tab
        if (R.length && (E.roy !== 'wheel' || !wo)) {
            if (!R.find(r => r.id === E.roy)) {
                E.roy = R[0].id;
                E.rsel = -1;
            }
            return drawRoyal(M, R);
        }
        if (!R.length)
            E.roy = 'wheel';
        else
            E.roy = 'wheel';
        drawWheel(M, R);
    }
    function drawWheel(M, R) {
        const sp = E.cfg.spin
          , me = E.me || {}
          , s = me.spin || {
            free: 0,
            tk: 0
        }
          , cfg = SE();
        setBg(sp.bg);
        const can = (s.free > 0 || s.tk > 0 || (sp.cost_token && cfg.token_on !== false && ((me.tok | 0) >= sp.cost_token)) || (sp.cost_money && S.money >= sp.cost_money)) && !E.spinning;
        const cost = s.free > 0 ? 'ফ্রি স্পিন' : s.tk > 0 ? 'টিকেট দিয়ে' : sp.cost_token ? `🎟 ${bn(sp.cost_token)} টোকেন` : sp.cost_money ? `৳${bn(sp.cost_money)}` : '';
        M.className = 'ev-main single';
        let w = M.querySelector('.sp2');
        const ver = String(E.cfg.v);
        if (!w || w.dataset.v !== ver) {
            // built once; later redraws (every second) only touch the numbers, so a spinning wheel is never reset
            M.innerHTML = `<div class="sp2" data-v="${ver}">${R.length ? '<div class="ry-hz" id="ryHz"></div>' : ''}<div class="sp2-tk" id="spTk"></div><div class="sp2-b"><div class="sp2-wb"><div class="sp2-gl"></div><div class="sp2-rim"></div><i class="sp2-ptr"></i><div class="ev-wheel" id="evWheel" style="transform:rotate(${E.wheelRot}deg)">${wheelSVG(sp.segs)}</div><div class="sp2-hub">SPIN</div></div>
      <div class="sp2-sd"><b class="art sp2-t">🎡 ${esc(sp.title || 'লাকি স্পিন')}</b><div class="sp2-bal"><span>ফ্রি স্পিন<b id="spF"></b></span><span>🎟 টিকেট<b id="spT"></b></span></div><button class="evb go big sp2-go" data-spin="1" id="spGo"></button><small id="spCost"></small>
      <div class="sp2-pz"><h4><span>কী কী পাওয়া যায়</span><i class="sp2-lg"><u class="r0"></u>${RN[0]}<u class="r1"></u>${RN[1]}<u class="r2"></u>${RN[2]}<u class="r3"></u>${RN[3]}</i></h4><div class="ev-prz">${sp.segs.map(g => `<span class="r${g.rar | 0}">${img(g.icon, g.emoji || '🎁')} ${esc(g.label)}</span>`).join('')}</div></div></div></div></div>`;
            w = M.querySelector('.sp2');
        }
        if (R.length)
            roTabs(w.querySelector('#ryHz'), R, 'h');
        const g = id => w.querySelector('#' + id);
        g('spF').textContent = bn(s.free);
        g('spT').textContent = bn(s.tk);
        const b = g('spGo');
        b.disabled = !can;
        b.textContent = E.spinning ? '⏳ ঘুরছে…' : can ? '🎰 স্পিন করুন' : 'আজকের স্পিন শেষ';
        w.classList.toggle('run', !!E.spinning);
        g('spCost').textContent = can && cost ? cost : 'মিশন বা কোডে স্পিন টিকেট পাওয়া যায়';
        const tk = g('spTk')
          , h = tkHtml(sp)
          , sig = h + '|' + sp.ticker_on;
        if (tk.dataset.s !== sig) {
            tk.dataset.s = sig;
            tk.style.display = h ? '' : 'none';
            tk.innerHTML = h ? `<div class="sp2-tag"><i></i>লাইভ</div><div class="sp2-rail"><div class="sp2-run" style="animation-duration:${Math.max(18, (h.match(/sp2-ti/g) || []).length * 4.2)}s">${h}${h}</div></div>` : '';
        }
    }
    // ----- spin animation: the wheel starts turning the moment the button is tapped; the server answers meanwhile and the wheel then slows down onto the winning slice (no dead wait). A refused spin (spam / not allowed) just coasts to a stop with a notice.
    const wheelPaint = a => {
        const w = document.getElementById('evWheel');
        if (w) {
            w.style.transition = 'none';
            w.style.transform = `rotate(${a}deg)`;
        }
    }
    ;
    function spinRun(reqP) {
        return new Promise(done => {
            const VMAX = 1100
              , ACC = 3200
              , A = {
                ang: E.wheelRot || 0,
                v: 0,
                mode: 'free',
                last: performance.now(),
                t0: performance.now(),
                r: null,
                ts: 0
            };
            E.an = A;
            reqP.then(r => {
                A.r = r;
            }
            );
            const step = now => {
                if (E.an !== A)
                    return;
                const dt = Math.min(0.12, (now - A.last) / 1000);
                A.last = now;
                if (A.mode === 'free') {
                    A.v = Math.min(VMAX, A.v + ACC * dt);
                    A.ang += A.v * dt;
                    if (A.r && now - A.t0 > 380) {
                        if (A.r.ok && E.cfg.spin.segs[A.r.i]) {
                            // approved: slow down exactly onto the prize
                            const n = E.cfg.spin.segs.length
                              , seg = 360 / n
                              , jit = (A.r.i * 7 % 5 - 2) * seg * 0.12
                              , tgt = -(A.r.i + 0.5) * seg + jit
                              , base = (((tgt - A.ang) % 360) + 360) % 360;
                            let D = base;
                            while (D < A.v * 1.0)
                                D += 360;
                            A.a0 = A.ang;
                            A.D = D;
                            A.v0 = A.v;
                            A.T = 2 * D / Math.max(200, A.v);
                            A.ts = now;
                            A.mode = 'land';
                        } else
                            A.mode = 'stop';
                    }
                } else if (A.mode === 'land') {
                    const t = Math.min(1, (now - A.ts) / 1000 / A.T)
                      , f = 1 - (1 - t) * (1 - t);
                    A.ang = A.a0 + A.D * f;
                    if (t >= 1) {
                        E.wheelRot = A.ang % 360;
                        wheelPaint(E.wheelRot);
                        E.an = null;
                        return done(A.r);
                    }
                } else {
                    A.v *= Math.exp(-4.5 * dt);
                    A.ang += A.v * dt;
                    if (A.v < 12) {
                        E.wheelRot = A.ang % 360;
                        wheelPaint(E.wheelRot);
                        E.an = null;
                        return done(A.r);
                    }
                }
                E.wheelRot = A.ang;
                wheelPaint(A.ang);
                requestAnimationFrame(step);
            }
            ;
            requestAnimationFrame(step);
        }
        );
    }
    async function doSpin() {
        if (E.spinning)
            return;
        E.spinning = true;
        E.msg = '';
        render(true);
        const sent = S.money;
        const r = await spinRun((async () => {
            try {
                return await act('/api/ev/spin', {});
            } catch {
                return {
                    ok: false,
                    err: 'offline'
                };
            }
        }
        )());
        E.spinning = false;
        if (!r || !r.ok) {
            E.msg = '';
            E.sig = '';
            render(true);
            const w = document.querySelector('.sp2');
            if (w) {
                w.classList.add('bad');
                setTimeout( () => w.classList.remove('bad'), 1400);
            }
            return X.say('✕ ' + (r && r.err === 'fast' ? 'স্পিন বাতিল: একটু ধীরে, স্প্যাম ধরা পড়েছে' : errText(r && r.err)));
        }
        if (E.me) {
            E.me.spin = r.sp;
            if (r.fd)
                E.me.fd = r.fd;
        }
        finish(r, sent, '🎡 স্পিনে পেয়েছেন');
    }
    // ----- mail: notices + gifts from the admin (the server keeps ONE row per mail; every mail is deleted by the server after 7 days)
    E.mail = {
        l: [],
        un: 0,
        at: 0,
        cur: '',
        msg: '',
        sig: ''
    };
    function mailUn() {
        return (Net.me && Net.me.ml !== undefined) ? (Net.me.ml | 0) : E.mail.un;
    }
    async function loadMail(force) {
        if (!force && Date.now() - E.mail.at < 20000)
            return;
        const r = await Net.get('/api/mail');
        if (!r || !r.ok)
            return;
        E.mail.l = r.mails || [];
        E.mail.un = r.un | 0;
        E.mail.at = Date.now();
        E.mail.sig = r.v + ':' + E.mail.l.length + ':' + E.mail.un;
        if (E.me && r.tk)
            E.me.tk = r.tk;
        if (Net.me)
            Net.me.ml = E.mail.un;
        alertCalc();
        E.sig = '';
    }
    function mailSet(un) {
        E.mail.un = Math.max(0, un | 0);
        E.mail.sig = E.mail.l.map(m => m.id + m.r + m.c).join(',') + E.mail.cur;
        if (Net.me)
            Net.me.ml = E.mail.un;
        alertCalc();
    }
    function mailPick(id) {
        E.mail.cur = id;
        E.mail.msg = '';
        const m = E.mail.l.find(x => x.id === id);
        if (m && !m.r) {
            m.r = 1;
            mailSet(E.mail.l.filter(x => !x.r).length);
            Net.call('/api/mail/read', {
                ids: [id]
            });
        }
        E.mail.sig = E.mail.l.map(x => x.id + x.r + x.c).join(',') + E.mail.cur;
        E.sig = '';
        render(true);
    }
    const MERR = {
        gone: 'This mail is no longer available',
        used: 'Already claimed',
        none: 'Nothing to claim',
        stale: 'Please try again',
        slow: 'Too fast, try again in a moment',
        offline: 'No connection'
    };
    async function mailClaim(id, all) {
        const sent = S.money;
        const r = await act(all ? '/api/mail/claim_all' : '/api/mail/claim', all ? {} : {
            id
        });
        if (r && r.ok) {
            for (const m of E.mail.l)
                if ((all || m.id === id) && m.rw.length) {
                    m.c = 1;
                    m.r = 1;
                }
            mailSet(E.mail.l.filter(x => !x.r).length);
            finish(r, sent, '📬 Mail rewards');
        } else {
            E.mail.msg = MERR[r && r.err] || 'Something went wrong';
            if (r && (r.err === 'gone' || r.err === 'used'))
                loadMail(true);
            E.sig = '';
            render(true);
        }
    }
    async function mailDel(ids) {
        const r = await Net.call('/api/mail/delete', ids ? {
            ids
        } : {
            all: 1
        });
        if (!r || !r.ok) {
            E.mail.msg = MERR[r && r.err] || 'Something went wrong';
            E.sig = '';
            return render(true);
        }
        await loadMail(true);
        if (!E.mail.l.some(m => m.id === E.mail.cur))
            E.mail.cur = '';
        mailSet(E.mail.un);
        E.mail.msg = r.n ? '' : 'Claim the gift before deleting';
        E.sig = '';
        render(true);
    }
    function drawMail(M) {
        if (!E.mail.at) {
            M.className = 'ev-main single';
            M.innerHTML = '<div class="ev-empty">Loading…</div>';
            setBg('');
            loadMail(true).then( () => render(true));
            return;
        }
        setBg('');
        RWL = [];
        const L = E.mail.l
          , t = nowS();
        if (!L.length) {
            M.className = 'ev-main single';
            M.innerHTML = '<div class="ev-empty">No mail</div>';
            return;
        }
        if (!L.some(m => m.id === E.mail.cur))
            E.mail.cur = L[0].id;
        // a mail is always open (first one by default); it counts as read
        const cur = L.find(m => m.id === E.mail.cur);
        if (cur && !cur.r)
            setTimeout( () => {
                if (E.open && E.cat === 'ml' && E.mail.cur === cur.id && !cur.r)
                    mailPick(cur.id);
            }
            , 0);
        const dl = m => Math.max(0, Math.ceil((m.e - t) / 86400)) + 'd';
        const cards = L.map(m => `<button class="ev-card ${m.id === cur.id ? 'on' : ''}" data-ml="${esc(m.id)}"><span class="ev-ci">${img(m.ic, m.rw.length && !m.c ? '🎁' : '✉️')}</span><span class="ev-cn"><b>${esc(m.t || 'Mail')}</b><small>${m.rw.length ? (m.c ? '✔ Claimed' : 'Gift') : (m.r ? 'Read' : 'New')} · ${dl(m)}</small></span>${!m.r || (m.rw.length && !m.c) ? '<i class="evd"></i>' : ''}</button>`).join('');
        const can = cur.rw.length && !cur.c
          , nclaim = L.filter(m => m.rw.length && !m.c).length
          , locked = cur.rw.length && !cur.c;
        M.className = 'ev-main mailm';
        M.innerHTML = `<div class="ml-left"><div class="ml-list">${cards}</div><div class="ml-bar"><button data-mda="1">Delete All</button><button class="go" data-mca="1" ${nclaim ? '' : 'disabled'}>Claim All</button></div></div>
    <div class="ev-right ml-panel"><div class="ml-t">${esc(cur.t || 'Mail')}</div><div class="ml-hr"></div><div class="ml-d">${esc(cur.b || '')}</div><div class="ml-sp"></div>
      ${(cur.lk || []).map(x => `<a class="mlk" href="${esc(x[1])}" target="_blank" rel="noopener noreferrer">🔗 ${esc(x[0])}</a>`).join('')}
      ${cur.rw.length ? `<div class="ml-items">${chips(cur.rw)}</div>` : ''}
      <div class="ml-foot"><small>⏳ Expires in ${dl(cur)}</small>${E.mail.msg ? `<small class="ml-err">${esc(E.mail.msg)}</small>` : ''}<div class="r"><button data-md="${esc(cur.id)}" ${locked ? 'disabled' : ''}>Delete</button>${cur.rw.length ? `<button class="go" data-mc="${esc(cur.id)}" ${can ? '' : 'disabled'}>${can ? 'Claim' : 'Claimed'}</button>` : ''}</div></div></div>`;
    }
    // ----- redeem
    function drawRedeem(M) {
        const me = E.me || {}
          , cfg = SE()
          , h = (me.rh || []).slice().reverse();
        setBg('');
        RWL = [];
        M.className = 'ev-main single';
        M.innerHTML = `<div class="ev-red"><div class="ev-redc"><b class="art">${esc(cfg.tab_redeem || 'রিডিম কোড')}</b><small>কোড লিখে পুরস্কার নিন</small><div class="ev-rin"><input id="evCode" maxlength="32" placeholder="কোড লিখুন" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" value="${esc(E.codeVal || '')}"><button class="evb go" data-redeem="1" ${E.busy ? 'disabled' : ''}>রিডিম</button></div><div class="ev-rmsg ${E.rdOk ? 'ok' : ''}">${esc(E.rdMsg || '')}</div>${cfg.show_count !== false && me.rdn !== undefined ? `<div class="ev-rcnt">🎉 এ পর্যন্ত <b>${bn(me.rdn | 0)}</b> জন রিডিম করেছেন</div>` : ''}</div>${h.length ? `<div class="ev-redh"><b>আপনার রিডিম ইতিহাস</b>${h.map(x => `<div class="ev-rh"><span class="cd">${esc(x[1])}</span><span class="rr">${chips(x[2])}</span></div>`).join('')}</div>` : ''}</div>`;
        const i = $q('#evCode');
        if (i) {
            i.oninput = () => {
                E.codeVal = i.value.toUpperCase();
            }
            ;
            /* capitals via CSS only: rewriting the text breaks phone keyboards */
            i.onkeydown = e => {
                if (e.key === 'Enter')
                    doRedeem();
            }
            ;
        }
    }
    async function doRedeem() {
        const code = (E.codeVal || '').replace(/\s/g, '');
        if (code.length < 3) {
            E.rdMsg = 'কোড লিখুন';
            E.rdOk = false;
            return render(true);
        }
        const sent = S.money;
        E.rdMsg = 'যাচাই হচ্ছে…';
        E.rdOk = false;
        render(true);
        const r = await act('/api/ev/redeem', {
            code
        });
        if (r && r.ok) {
            E.codeVal = '';
            E.rdMsg = '';
            if (E.me)
                E.me.rdn = r.rdn;
            if (E.me)
                (E.me.rh = E.me.rh || []).push([nowS(), code.slice(0, 2) + '••••', r.rw]);
            finish(r, sent, '🎟 কোড রিডিম হয়েছে');
        } else {
            E.rdMsg = errText(r && r.err, r);
            E.rdOk = false;
            render(true);
        }
    }
    // ----- shared
    function errText(e, r) {
        return ({
            invalid: 'কোডটি সঠিক নয়, মেয়াদ শেষ বা শেষ হয়ে গেছে',
            used: 'এই কোড আপনি আগেই ব্যবহার করেছেন',
            locked: `অনেকবার ভুল হয়েছে। ${bn(Math.ceil(((r && r.wait) || 60) / 60))} মিনিট পরে চেষ্টা করুন`,
            slow: 'একটু ধীরে — কিছুক্ষণ পরে আবার চেষ্টা করুন',
            fast: 'একটু ধীরে, আবার চেষ্টা করুন',
            off: 'এটি এখন বন্ধ আছে',
            offline: 'সার্ভার সংযোগ নেই',
            stale: 'আবার চেষ্টা করুন',
            none: 'আজকের স্পিন শেষ',
            prog: 'মিশন এখনো যাচাই হয়নি — একটু খেলে আবার চেষ্টা করুন',
            done: 'এটি আগেই নেওয়া হয়েছে',
            gone: 'এই ইভেন্ট/মিশনের সময় শেষ',
            poor: 'টোকেন কম পড়েছে',
            limit: 'এই আইটেম আর নেওয়া যাবে না'
        })[e] || 'হলো না, আবার চেষ্টা করুন';
    }
    async function act(path, body) {
        // serialised; always carries the one-time ticket; a stale ticket is refreshed once automatically
        if (E.busy)
            return null;
        E.busy = true;
        try {
            if (!E.me)
                await loadMe(true);
            for (let i = 0; i < 2; i++) {
                if (!E.me)
                    return {
                        ok: false,
                        err: 'offline'
                    };
                const r = await Net.call(path, {
                    ...body,
                    tk: E.me.tk,
                    ...X.walletBody()
                });
                if (r && r.tk && E.me)
                    E.me.tk = r.tk;
                if (r && r.err === 'stale' && i === 0) {
                    await loadMe(true);
                    continue;
                }
                return r;
            }
        } finally {
            E.busy = false;
        }
    }
    function finish(r, sent, title) {
        if (r.me)
            X.adoptMe(r.me, sent);
        X.applyCl(r.cl);
        if (E.me) {
            if (r.tok !== undefined)
                E.me.tok = r.tok;
            if (r.shp)
                E.me.shp = r.shp;
        }
        alertCalc();
        E.sig = '';
        render(true);
        showResult(r.rw || [], title);
    }
    function showResult(rw, title) {
        const R = $q('#evRes');
        RWL = [];
        R.hidden = false;
        R.innerHTML = `<div class="ev-resc"><div class="ev-rt art">${esc(title || '🎉 পুরস্কার')}</div><div class="ev-rl">${(rw.length ? rw : [{
            k: 'money',
            amt: 0
        }]).map(r => {
            RWL.push(r);
            const i = rwInfo(r);
            return rw.length ? `<div class="ev-ri"><span class="evci big">${img(i.ic, i.em)}</span><b>${esc(i.nm)}</b><small>${qtxt(r, i) || ''}${i.dur ? ' · ' + esc(i.dur) : ''}</small></div>` : '<div class="ev-empty">আর একবার চেষ্টা করুন!</div>';
        }
        ).join('')}</div><button class="evb go big" data-res="1">ঠিক আছে</button></div>`;
        try {
            X.art(title && title.includes('স্পিন') ? 'লাকি!' : 'পুরস্কার!');
        } catch {}
    }
    async function claim(mid) {
        const cur = evs().find(e => e.id === E.cur);
        if (!cur)
            return;
        const m = cur.missions.find(x => x.id === mid);
        if (!m || !ready(cur, m))
            return;
        const sent = S.money
          , r = await act('/api/ev/claim', {
            e: cur.id,
            m: m.id,
            p: Math.floor(getP(cur, m))
        });
        if (r && r.ok) {
            E.me.cl = E.me.cl || {};
            (E.me.cl[cur.id] = E.me.cl[cur.id] || {})[m.id] = 1;
            finish(r, sent, '🎁 মিশনের পুরস্কার');
        } else {
            if (r && (r.err === 'gone' || r.err === 'done')) {
                await loadMe(true);
            }
            E.sig = '';
            render(true);
            X.say(errText(r && r.err));
        }
    }
    async function chest() {
        const cur = evs().find(e => e.id === E.cur);
        if (!cur || !chestReady(cur))
            return;
        const sent = S.money
          , r = await act('/api/ev/chest', {
            e: cur.id
        });
        if (r && r.ok) {
            E.me.ch = E.me.ch || {};
            E.me.ch[cur.id] = 1;
            finish(r, sent, '📦 বোনাস চেস্ট');
        } else {
            E.sig = '';
            await loadMe(true);
            render(true);
            X.say(errText(r && r.err));
        }
    }
    async function buy(sid) {
        const sent = S.money
          , r = await act('/api/ev/buy', {
            s: sid
        });
        if (r && r.ok)
            finish(r, sent, '🛒 এক্সচেঞ্জ সফল');
        else {
            E.sig = '';
            render(true);
            X.say(errText(r && r.err));
        }
    }
    function onClick(e) {
        const t = e.target.closest('button,[data-rw]');
        if (!t) {
            pop.style.display = 'none';
            return;
        }
        const d = t.dataset;
        if (d.rw !== undefined) {
            e.stopPropagation();
            let rr = RWL[+d.rw];
            if (d.rj) {
                try {
                    rr = JSON.parse(d.rj);
                } catch {}
            }
            return rr ? showPop(t, rr) : undefined;
        }
        pop.style.display = 'none';
        if (d.cat) {
            E.cat = d.cat;
            E.rdMsg = '';
            render(true);
            if (d.cat === 'ml')
                loadMail(true).then( () => render(true));
        } else if (d.ml !== undefined)
            mailPick(d.ml);
        else if (d.mc)
            mailClaim(d.mc);
        else if (d.mca !== undefined)
            mailClaim('', true);
        else if (d.md)
            mailDel([d.md]);
        else if (d.mda !== undefined)
            mailDel(null);
        else if (d.ev) {
            E.cur = d.ev;
            E.sub = 'm';
            E.P.seen[d.ev] = 1;
            dirty = 1;
            render(true);
        } else if (d.sub) {
            E.sub = d.sub;
            render(true);
            if (d.sub === 't')
                loadMe(true).then( () => render(true));
        } else if (d.claim)
            claim(d.claim);
        else if (d.chest)
            chest();
        else if (d.buy)
            buy(d.buy);
        else if (d.spin)
            doSpin();
        else if (d.rsp)
            doRoyal(+d.rsp);
        else if (d.roy) {
            if (!E.spinning) {
                E.roy = d.roy;
                E.rsel = -1;
                E.rhit = false;
                E.sig = '';
                render(true);
            }
        } else if (d.ri !== undefined) {
            if (!E.spinning) {
                E.rsel = +d.ri;
                E.rhit = false;
                E.sig = '';
                render(true);
            }
        } else if (d.redeem)
            doRedeem();
        else if (d.res) {
            $q('#evRes').hidden = true;
        }
    }
    build();
    // boot: needs the session key first
    Net.ready.then( () => {
        if (enabled())
            loadMe(true).then( () => {
                if (!E.cfg)
                    loadCfg();
                reindex();
                alertCalc();
            }
            );
    }
    );
    reindex();
    return {
        mailUn,
        info: r => rwInfo(r),
        icons: () => (E.cfg && E.cfg.ic) || null,
        add,
        tick,
        pos,
        save: () => save(true),
        open: openMenu,
        close: closeMenu,
        ver(v) {
            if (v !== undefined && E.cfg && E.cfg.v !== v && !E.verQ) {
                E.verQ = setTimeout(async () => {
                    E.verQ = 0;
                    await loadCfg();
                    await loadMe(true);
                }
                , 500 + Math.random() * 15000);
            }
        },
    };
}

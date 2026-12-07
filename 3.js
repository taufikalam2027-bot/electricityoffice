// Friends world, phase 1: invite -> request (max 10) -> host accepts one -> 2-player room over ONE websocket.
// The ws only carries chat + the host's live stats (money, units, day, lab). Gifts / likes use the normal signed API (rare), the ws just tells the other side.
// Backend load: no polling while idle. Short 4 s polls only while an invite / request is open; the room itself is push only.
const CSS = `
#cFw{white-space:nowrap}
.cm.fwc{display:flex;align-items:center;gap:8px;background:#12285a;border:1.5px solid #ff8fb3;border-radius:10px;padding:3px 8px;font-weight:700;color:#fff}.cm.fwc .ivt{flex:1;min-width:0}.cm.fwc b{color:#ffd400}
.cm.fwc button{border:2px solid #000;background:#ff8fb3;color:#111;border-radius:9px;font:800 12.5px 'Anek Bangla',sans-serif;padding:3px 10px}
#fwHost,#fwJoin{position:fixed;z-index:46;left:50%;top:calc(env(safe-area-inset-top,0px) + 54px);transform:translateX(-50%);width:min(360px,92vw);max-height:56vh;overflow:auto;display:none;flex-direction:column;gap:6px;background:linear-gradient(#3b1a3a,#1d0d24);color:#fff;border:3px solid #ff8fb3;border-radius:14px;padding:8px 10px;font:700 13px 'Anek Bangla',sans-serif;box-shadow:0 6px 18px #0009;box-sizing:border-box}
#fwHost.show,#fwJoin.show{display:flex}
.fwh{display:flex;align-items:center;gap:6px}.fwh b{flex:1;font-size:14px;color:#ffc2d9}
.fwb{border:2px solid #000;border-radius:9px;background:#ffd400;color:#111;font:800 12.5px 'Anek Bangla',sans-serif;padding:3px 10px}.fwb.g{background:#35d36b;color:#052}.fwb.r{background:#e9e9e9}.fwb.p{background:#ff8fb3}.fwb:disabled{opacity:.5}
#fwReqs{display:flex;flex-direction:column;gap:4px}#fwReqs .rw{display:flex;align-items:center;gap:6px;background:#ffffff14;border-radius:9px;padding:3px 8px}#fwReqs .rw span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#fwReqs small{color:#cfb0c4}
#fwRoom{position:fixed;z-index:45;right:calc(env(safe-area-inset-right,0px) + 8px);top:calc(env(safe-area-inset-top,0px) + 50px);bottom:calc(env(safe-area-inset-bottom,0px) + 8px);width:min(50vw,330px);display:none;flex-direction:column;gap:5px;background:rgba(32,12,40,.96);color:#fff;border:3px solid #ff8fb3;border-radius:14px;padding:7px;font:700 13px 'Anek Bangla',sans-serif;box-sizing:border-box}
#fwRoom.show{display:flex}
#fwSt{background:#ffffff14;border-radius:10px;padding:5px 8px;font-size:12.5px;line-height:1.5}#fwSt b{color:#ffd400}
#fwAct{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
#fwMsgs{flex:1;min-height:40px;overflow-y:auto;display:flex;flex-direction:column;gap:2px;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}#fwMsgs div{font-size:12.5px;line-height:1.3;word-break:break-word}#fwMsgs b{color:#ffc2d9}#fwMsgs .s{color:#cfb0c4;font-size:11.5px}
#fwIn{display:flex;gap:4px}#fwIn input{flex:1;min-width:0;font:600 13px 'Anek Bangla',sans-serif;padding:4px 8px;border-radius:9px;border:2px solid #000;background:#fff8e8;color:#111;user-select:text;-webkit-user-select:text}
#fwPill{position:fixed;z-index:45;right:calc(env(safe-area-inset-right,0px) + 8px);top:calc(env(safe-area-inset-top,0px) + 118px);display:none;border:2px solid #000;border-radius:16px;background:#ff8fb3;color:#111;font:800 12px 'Anek Bangla',sans-serif;padding:3px 10px}
#fwPill.show{display:block}#fwPill.un{box-shadow:0 0 0 3px #e24b4a}
@media (max-height:420px){#fwRoom{top:calc(env(safe-area-inset-top,0px) + 44px)}#fwHost,#fwJoin{top:calc(env(safe-area-inset-top,0px) + 44px);max-height:70vh}}
#fwBar{position:fixed;z-index:46;left:calc(env(safe-area-inset-left,0px) + 8px);top:calc(env(safe-area-inset-top,0px) + 66px);display:none;align-items:center;gap:6px;background:rgba(15,43,99,.92);color:#fff;border:2px solid #ff8fb3;border-radius:11px;padding:2px 6px;font:700 11.5px 'Anek Bangla',sans-serif}
#fwBar.show{display:flex}#fwBar button{border:2px solid #000;border-radius:9px;background:#e24b4a;color:#fff;font:800 12px 'Anek Bangla',sans-serif;padding:2px 10px;box-shadow:0 2px 0 #000}
#fwBar .tm{color:#ffd400;font-variant-numeric:tabular-nums}#fwBar .tm.w{color:#ff6b6b;animation:fwbl 1s steps(2) infinite}@keyframes fwbl{50%{opacity:.35}}
#fwMsgs .m{display:flex;flex-direction:column;max-width:88%;border-radius:12px;padding:3px 9px;border:1.5px solid #000;align-self:flex-start;box-shadow:0 1px 0 #000}
#fwMsgs .m small{font-size:10.5px;font-weight:800;opacity:.8;line-height:1.1}
#fwMsgs .m.h{background:#ff8fb3;color:#2a0714}#fwMsgs .m.g{background:#7cc8ff;color:#06223a}
#fwMsgs .m.me{align-self:flex-end;border-radius:12px 12px 3px 12px}#fwMsgs .m.me small{text-align:right}
#fwMsgs .s{align-self:center;text-align:center}
`;
export function createFW(X) {
    const {V, API, Net, S, LAB, SETT, say, bn, adoptMe, walletBody, ping} = X;
    const F = () => (SETT().fw || {})
      , $ = id => document.getElementById(id);
    const mk = (t, c, x) => {
        const e = document.createElement(t);
        if (c)
            e.className = c;
        if (x != null)
            e.textContent = x;
        return e;
    }
    ;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    const wrap = h => {
        const d = document.createElement('div');
        d.innerHTML = h.trim();
        return d.firstChild;
    }
    ;
    const hostP = wrap('<div id="fwHost"><div class="fwh"><b id="fwHT">👫</b><button class="fwb r" id="fwHX">✕</button></div><div id="fwHI"></div><div id="fwReqs"></div><div class="fwh"><button class="fwb r" id="fwHC">ইনভাইট বাতিল</button></div></div>');
    const joinP = wrap('<div id="fwJoin"><div class="fwh"><b id="fwJT"></b></div><div class="fwh"><button class="fwb g" id="fwJG">👫 জয়েন</button><button class="fwb r" id="fwJX">না</button></div></div>');
    const room = wrap('<div id="fwRoom"><div class="fwh"><b id="fwRT"></b><button class="fwb r" id="fwRM">✕</button></div><div id="fwSt"></div><div id="fwAct"></div><div id="fwMsgs"></div><div id="fwIn"><input id="fwI" maxlength="120" placeholder="বন্ধুকে লিখুন…" enterkeyhint="send"><button class="fwb g" id="fwS">➤</button></div></div>');
    const pill = wrap('<button id="fwPill"></button>');
    const bar = wrap('<div id="fwBar"><span id="fwBN">👫</span><span class="tm" id="fwBT"></span><button id="fwBL">বের হোন</button></div>');
    document.body.append(hostP, joinP, room, pill, bar);
    for (const t of ['keydown', 'keyup', 'keypress'])
        $('fwI').addEventListener(t, e => e.stopPropagation());

    const ERR = {
        off: 'বন্ধুর দুনিয়া এখন বন্ধ',
        noname: 'আগে নাম দিন',
        new: 'আরও একটু খেলুন, তারপর',
        banned: 'আপনি ব্যান',
        daily: 'আজকের ইনভাইট শেষ',
        inroom: 'আপনি আগেই একটি রুমে আছেন',
        gone: 'ইনভাইট আর নেই',
        full: 'রিকোয়েস্ট ফুল',
        self: 'নিজের ইনভাইটে রিকোয়েস্ট দেওয়া যায় না',
        busy: 'এখন সব রুম ব্যস্ত',
        slow: 'একটু ধীরে',
        poor: 'টাকা কম',
        amt: 'এই পরিমাণ নয়',
        done: 'আগেই লাইক দিয়েছেন',
        notin: 'রুমে নেই',
        links: 'লিংক দেওয়া যাবে না',
        key: '🔒 রিকভারি কি চ্যাটে দেওয়া যাবে না'
    };
    const em = r => r.err === 'cooldown' ? `আরও ${bn(r.wait || 0)} সেকেন্ড পরে ইনভাইট দিন` : r.err === 'wait' ? 'এখনই আবার লাইক দেওয়া যাবে না' : (ERR[r.err] || 'হয়নি');
    const show = (e, v) => e.classList.toggle('show', !!v);
    const clamp = (v, a, b) => Math.max(a, Math.min(b, +v || 0));

    const wsend = o => {
        if (ws && ws.readyState === 1) {
            ws.send(JSON.stringify(o));
            return true;
        }
        return false;
    }
    ;
    let visiting = false
      , peerOn = false;
    let ROOM = null
      , ws = null
      , hp = 0
      , rp = 0
      , rpN = 0
      , ping2 = 0
      , stT = 0
      , lastHs = ''
      , tries = 0
      , closing = false
      , hostLeft = 0
      , unread = 0
      , hostCd = 0
      , endAt = 0
      , tmI = 0
      , warned = false
      , autoV = true;

    // ---------------------------------------------------------------- host: invite + requests
    function renderHost(h) {
        $('fwHT').textContent = '👫 ' + (F().title || 'বন্ধুর দুনিয়া');
        const left = Math.max(0, h.left | 0);
        hostLeft = Date.now() + left * 1000;
        $('fwHI').textContent = `ইনভাইট খোলা আছে · রিকোয়েস্ট ${bn(h.reqs.length)}/${bn(F().max_requests || 10)} · বাকি ${bn(Math.ceil(left / 60))} মিনিট`;
        const box = $('fwReqs');
        box.textContent = '';
        if (!h.reqs.length) {
            const d = mk('div', 'rw');
            d.append(mk('span', '', 'এখনো কেউ রিকোয়েস্ট দেয়নি…'));
            box.appendChild(d);
        }
        for (const q of h.reqs) {
            const d = mk('div', 'rw')
              , s = mk('span', '', q.n);
            if (q.u)
                s.append(mk('small', '', ' @' + q.u));
            const b = mk('button', 'fwb g', '✅ এক্সেপ্ট');
            b.onclick = () => accept(q.k, b);
            d.append(s, b);
            box.appendChild(d);
        }
    }
    async function invite() {
        if (!F().enabled)
            return say(ERR.off);
        if (ROOM) {
            document.dispatchEvent(new CustomEvent('bb-panel',{
                detail: 'fw'
            }));
            show(room, true);
            show(pill, false);
            unread = 0;
            return;
        }
        const r = await Net.call('/api/fw/invite', {});
        if (!r.ok)
            return say(em(r));
        if (r.room)
            return enterRoom(r.room);
        if (r.host) {
            renderHost(r.host);
            show(hostP, true);
            startHostPoll();
        }
    }
    function startHostPoll() {
        clearInterval(hp);
        hp = setInterval(async () => {
            if (document.hidden)
                return;
            const r = await Net.get('/api/fw');
            if (!r || !r.ok)
                return;
            if (r.room) {
                stopHostPoll();
                show(hostP, false);
                return enterRoom(r.room);
            }
            if (r.host) {
                if (hostP.classList.contains('show'))
                    renderHost(r.host);
                else
                    $('cFw') && 0;
            } else {
                stopHostPoll();
                show(hostP, false);
            }
        }
        , 4000);
    }
    function stopHostPoll() {
        clearInterval(hp);
        hp = 0;
    }
    async function accept(k, btn) {
        if (btn)
            btn.disabled = true;
        const r = await Net.call('/api/fw/accept', {
            k
        });
        if (!r.ok) {
            if (btn)
                btn.disabled = false;
            return say(em(r));
        }
        stopHostPoll();
        show(hostP, false);
        if (r.room)
            enterRoom(r.room);
    }
    $('fwHX').onclick = () => show(hostP, false);
    $('fwHC').onclick = async () => {
        await Net.call('/api/fw/close', {});
        stopHostPoll();
        show(hostP, false);
        say('ইনভাইট বাতিল');
    }
    ;

    // ---------------------------------------------------------------- guest: request + wait for accept
    async function request(iid) {
        if (!F().enabled)
            return say(ERR.off);
        const r = await Net.call('/api/fw/request', {
            id: iid
        });
        if (!r.ok)
            return say(em(r));
        say(`✅ ${r.h || 'হোস্ট'}-কে রিকোয়েস্ট পাঠানো হয়েছে, অপেক্ষা করুন…`);
        startReqPoll();
    }
    function startReqPoll() {
        clearInterval(rp);
        rpN = 0;
        rp = setInterval(async () => {
            if (document.hidden)
                return;
            if (++rpN > 60) {
                clearInterval(rp);
                return;
            }
            const r = await Net.get('/api/fw');
            if (!r || !r.ok)
                return;
            if (r.room) {
                clearInterval(rp);
                if (!ROOM) {
                    $('fwJT').textContent = `✅ ${r.room.peer} আপনাকে এক্সেপ্ট করেছে!`;
                    joinP._room = r.room;
                    show(joinP, true);
                }
                return;
            }
            if (!r.req || r.req.st !== 'p') {
                clearInterval(rp);
                say('রিকোয়েস্ট শেষ হয়েছে / এক্সেপ্ট হয়নি');
            }
        }
        , 4000);
    }
    $('fwJG').onclick = () => {
        show(joinP, false);
        if (joinP._room)
            enterRoom(joinP._room);
    }
    ;
    $('fwJX').onclick = async () => {
        show(joinP, false);
        await Net.call('/api/fw/leave', {});
    }
    ;

    // ---------------------------------------------------------------- room
    const line = (who, txt, sys, h) => {
        const c = $('fwMsgs')
          , mine = !sys && ROOM && ((ROOM.role === 'host') === !!h)
          , d = mk('div', sys ? 's' : 'm ' + (h ? 'h' : 'g') + (mine ? ' me' : ''));
        if (sys)
            d.textContent = txt;
        else {
            d.append(mk('small', '', mine ? 'আমি' : who), document.createTextNode(txt));
        }
        c.appendChild(d);
        while (c.children.length > 30)
            c.firstChild.remove();
        c.scrollTop = c.scrollHeight;
        if (!room.classList.contains('show')) {
            unread++;
            pill.classList.add('un');
        }
    }
    ;
    function statsNow() {
        return {
            m: Math.round(S.money),
            u: Math.round(S.units),
            d: S.day | 0,
            s: Math.round(S.score),
            l: LAB.map(x => S.lab[x[0]] | 0)
        };
    }
    function renderStats(h) {
        const el = $('fwSt');
        el.textContent = '';
        if (!h) {
            el.textContent = 'হোস্টের তথ্য আসছে…';
            return;
        }
        const l = (h.l || []).map( (v, i) => (LAB[i] ? LAB[i][1].split(' ')[0] : '') + 'L' + v).join('  ');
        const who = ROOM && ROOM.role === 'host' ? 'আপনার (বন্ধু দেখছে)' : (ROOM ? ROOM.peer : '') + '-এর';
        el.append(mk('div', '', who + ' লাইভ তথ্য'));
        const d = mk('div', '');
        d.innerHTML = '';
        d.append('💰 ', mk('b', '', '৳' + bn(h.m)), '  ⚡ ', mk('b', '', bn(h.u)), '  📅 দিন ', mk('b', '', bn(h.d)), '  🏆 ', mk('b', '', bn(h.s)));
        el.appendChild(d);
        if (l)
            el.appendChild(mk('div', '', l));
    }
    function buildActions() {
        const a = $('fwAct');
        a.textContent = '';
        const lk = mk('button', 'fwb p', '👍 লাইক');
        lk.onclick = async () => {
            const r = await Net.call('/api/fw/like', {});
            say(r.ok ? '👍 লাইক পাঠানো হয়েছে' : em(r));
        }
        ;
        a.appendChild(lk);
        if (ROOM && ROOM.role === 'guest') {
            const vb = mk('button', 'fwb g', '🏙 বন্ধুর শহরে যান');
            vb.id = 'fwVisB';
            vb.onclick = () => toggleVisit();
            a.appendChild(vb);
        }
        if (ROOM && ROOM.role === 'host') {
            const hb = mk('div', 'rw', '');
            hb.id = 'fwHostV';
            hb.style.cssText = 'font-size:12px;color:#cfb0c4';
            a.appendChild(hb);
        }
        const amts = String((SETT().social || {}).amounts || '').match(/\d+/g) || [];
        if ((SETT().social || {}).send_on !== false)
            for (const x of amts.slice(0, 4)) {
                const b = mk('button', 'fwb', '💸 ' + bn(+x));
                b.onclick = () => gift(+x, b);
                a.appendChild(b);
            }
    }
    function updVisUi() {
        const vb = $('fwVisB');
        if (vb) {
            vb.textContent = visiting ? '🏠 নিজের শহরে ফিরুন' : '🏙 বন্ধুর শহরে যান';
            vb.classList.toggle('g', !visiting);
            vb.classList.toggle('r', visiting);
        }
        const hv = $('fwHostV');
        if (hv)
            hv.textContent = V.hostVis ? '🏙 বন্ধু আপনার শহরে আছে' : '';
        if (ROOM)
            pill.textContent = `👫 ${ROOM.peer} ` + (peerOn ? '🟢' : '⚪') + (visiting ? ' 🏙' : '');
    }
    function autoVisit(n=0) {
        // guest: go to the friend's city as soon as both phones are ready (retries while the game is still loading)
        if (!ROOM || ROOM.role !== 'guest' || visiting || !autoV || n > 40)
            return;
        if (peerOn) {
            toggleVisit(true);
            if (visiting)
                return;
        }
        setTimeout( () => autoVisit(n + 1), 1500);
    }
    function toggleVisit(quiet) {
        if (!ROOM || ROOM.role !== 'guest')
            return;
        if (!visiting) {
            if (!peerOn)
                return quiet || say('বন্ধু এখন অনলাইনে নেই');
            V.enter();
            if (!V.on)
                return quiet || say('⏳ গেম লোড হচ্ছে, একটু পরে আবার চেষ্টা করুন');
            visiting = true;
            wsend({
                t: 'v',
                on: 1
            });
            say('🏙 আপনি বন্ধুর শহরে ঢুকেছেন (আপনার নিজের গেম থেমে আছে)');
            show(room, false);
            show(pill, true);
        } else {
            visiting = false;
            autoV = false;
            V.exit();
            wsend({
                t: 'v',
                on: 0
            });
            say('🏠 নিজের শহরে ফিরেছেন');
        }
        updVisUi();
    }
    async function gift(amt, b) {
        b.disabled = true;
        const r = await Net.call('/api/fw/send', {
            a: amt,
            ...walletBody()
        });
        b.disabled = false;
        if (r.me)
            adoptMe(r.me);
        if (r.ok) {
            say(`💸 ৳${bn(amt)} পাঠানো হয়েছে`);
            line('', `আপনি ৳${bn(amt)} পাঠিয়েছেন`, true);
        } else
            say(em(r));
    }
    function enterRoom(r) {
        if (ROOM)
            return;
        ROOM = {
            ...r
        };
        closing = false;
        tries = 0;
        unread = 0;
        lastHs = '';
        autoV = true;
        endAt = 0;
        warned = false;
        $('fwBT').textContent = '';
        $('fwBN').textContent = `👫 ${r.peer} ⚪`;
        show(bar, true);
        $('fwRT').textContent = `👫 ${r.peer}` + ' ⚪';
        $('fwMsgs').textContent = '';
        buildActions();
        renderStats(ROOM.role === 'host' ? statsNow() : null);
        document.dispatchEvent(new CustomEvent('bb-panel',{
            detail: 'fw'
        }));
        show(room, true);
        show(pill, false);
        show(hostP, false);
        show(joinP, false);
        stopHostPoll();
        clearInterval(rp);
        line('', 'সংযোগ হচ্ছে…', true);
        connect();
    }
    const setOn = on => {
        if (!ROOM)
            return;
        peerOn = on;
        $('fwRT').textContent = `👫 ${ROOM.peer} ` + (on ? '🟢' : '⚪');
        $('fwBN').textContent = `👫 ${ROOM.peer} ` + (on ? '🟢' : '⚪');
        updVisUi();
    }
    ;
    function wsUrl() {
        const b = API || location.origin;
        return b.replace(/^http/, 'ws') + '/ws';
    }
    async function connect() {
        if (!ROOM)
            return;
        const t = await Net.call('/api/fw/ticket', {});
        if (!ROOM)
            return;
        if (!t.ok) {
            line('', 'রুম আর নেই', true);
            return cleanup();
        }
        if (!t.ws) {
            line('', '⚠ লাইভ সংযোগ বন্ধ (admin)', true);
            return;
        }
        let w;
        try {
            w = new WebSocket(wsUrl());
        } catch (e) {
            line('', '⚠ সংযোগ হয়নি', true);
            return;
        }
        ws = w;
        let opened = false;
        const to = setTimeout( () => {
            if (!opened)
                try {
                    w.close();
                } catch (e) {}
        }
        , 8000);
        w.onopen = () => {
            opened = true;
            clearTimeout(to);
            w.send(JSON.stringify({
                t: 'join',
                k: t.k
            }));
        }
        ;
        w.onmessage = e => {
            try {
                onMsg(JSON.parse(e.data));
            } catch (x) {}
        }
        ;
        w.onclose = () => {
            clearTimeout(to);
            if (ws !== w)
                return;
            ws = null;
            clearInterval(ping2);
            clearInterval(stT);
            setOn(false);
            if (ROOM && !closing) {
                if (++tries <= 3) {
                    line('', 'সংযোগ ছিঁড়েছে, আবার চেষ্টা…', true);
                    setTimeout(connect, 1500 * tries);
                } else {
                    line('', '⚠ সংযোগ হারিয়েছে', true);
                }
            }
        }
        ;
    }
    function onMsg(m) {
        if (!ROOM)
            return;
        switch (m.t) {
        case 'joined':
            tries = 0;
            V.role = ROOM.role;
            V.send = wsend;
            if (m.pi)
                V.peer(m.pi);
            if (m.w)
                V.w0 = m.w;
            setOn(!!m.on);
            if (ROOM.role === 'host' && m.vis)
                V.onMsg({
                    t: 'v',
                    on: 1
                });
            if (ROOM.role === 'guest' && visiting)
                wsend({
                    t: 'v',
                    on: 1
                });
            if (m.on)
                line('', `${ROOM.peer} অনলাইনে আছে`, true);
            if (ROOM.role === 'guest')
                renderStats(m.hs || null);
            if (m.left)
                startTimer(m.left);
            if (ROOM.role === 'guest' && !visiting && autoV)
                setTimeout( () => autoVisit(), 700);
            clearInterval(ping2);
            ping2 = setInterval( () => ws && ws.readyState === 1 && ws.send('{"t":"ping"}'), 15000);
            if (ROOM.role === 'host') {
                clearInterval(stT);
                sendStats(true);
                stT = setInterval(sendStats, 1500);
            }
            break;
        case 'pj':
            if (m.pi)
                V.peer(m.pi);
            setOn(true);
            line('', `${m.n} ঢুকেছে 👋`, true);
            if (ROOM.role === 'host')
                sendStats(true);
            if (ROOM.role === 'guest' && !visiting && autoV)
                setTimeout( () => autoVisit(), 700);
            break;
        case 'pl':
            setOn(false);
            line('', `${m.n} এখন অফলাইন`, true);
            if (ROOM.role === 'host') {
                V.onMsg({
                    t: 'v',
                    on: 0
                });
                updVisUi();
            } else if (visiting) {
                visiting = false;
                V.exit();
                say('🏠 হোস্ট অফলাইন, নিজের শহরে ফিরেছেন');
                updVisUi();
            }
            break;
        case 'v':
        case 'p':
        case 'w':
        case 'a':
        case 'ev':
            V.onMsg(m);
            if (m.t === 'v') {
                updVisUi();
                line('', m.on ? '🏙 বন্ধু আপনার শহরে ঢুকেছে' : '🏠 বন্ধু নিজের শহরে ফিরেছে', true);
            }
            break;
        case 'c':
            line(m.n, m.x, false, m.h);
            if (V.bub)
                V.bub(ROOM && ((ROOM.role === 'host') === !!m.h) ? 'me' : 'peer', m.x);
            break;
        case 'h':
            if (ROOM.role === 'guest')
                renderStats(m);
            break;
        case 'got':
            say(`💸 ${m.n} আপনাকে ৳${bn(m.a)} পাঠিয়েছে!`);
            line('', `${m.n} ৳${bn(m.a)} পাঠিয়েছে 💸`, true);
            ping && ping();
            break;
        case 'lk':
            say(`👍 ${m.n} আপনাকে লাইক দিয়েছে`);
            line('', `${m.n} লাইক দিয়েছে 👍`, true);
            break;
        case 'close':
            say(m.w === 'idle' ? 'রুম বন্ধ হয়েছে (নিষ্ক্রিয়)' : m.w === 'time' ? '⏱ রুমের সময় শেষ' : 'বন্ধু রুম ছেড়েছে');
            cleanup();
            break;
        case 'err':
            if (m.e === 'slow')
                say('একটু ধীরে লিখুন');
            else if (m.e === 'links')
                say(ERR.links);
            else if (m.e === 'key')
                say(ERR.key);
            else if (m.e === 'auth') {
                line('', 'অনুমতি নেই', true);
                cleanup();
            }
            break;
        }
    }
    function sendStats(force) {
        if (!ws || ws.readyState !== 1 || !ROOM)
            return;
        const h = statsNow()
          , s = JSON.stringify(h);
        if (!force && s === lastHs)
            return;
        lastHs = s;
        ws.send(JSON.stringify({
            t: 'h',
            ...h
        }));
        renderStats(h);
    }
    function sendChat() {
        const i = $('fwI')
          , v = i.value.trim();
        if (!v || !ws || ws.readyState !== 1)
            return;
        i.value = '';
        ws.send(JSON.stringify({
            t: 'c',
            x: v.slice(0, clamp(F().chat_max_len || 100, 20, 200))
        }));
    }
    $('fwS').onclick = sendChat;
    $('fwI').addEventListener('keydown', e => {
        if (e.key === 'Enter')
            sendChat();
    }
    );
    function tickT() {
        if (!ROOM || !endAt)
            return;
        const rem = Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
          , el = $('fwBT')
          , wn = Math.max(5, +F().room_warn_sec || 30);
        el.textContent = '⏱ ' + bn(Math.floor(rem / 60)) + ':' + (rem % 60 < 10 ? '০' : '') + bn(rem % 60);
        el.classList.toggle('w', rem <= wn);
        if (rem <= wn && !warned && rem > 0) {
            warned = true;
            say(`⏳ ${bn(rem)} সেকেন্ড পরে রুম বন্ধ হবে`);
            line('', `⏳ রুম ${bn(rem)} সেকেন্ডে বন্ধ হবে`, true);
        }
        if (rem <= 0) {
            clearInterval(tmI);
            leave();
            say('⏱ সময় শেষ — রুম বন্ধ হয়েছে');
        }
    }
    function startTimer(sec) {
        endAt = Date.now() + sec * 1000;
        warned = false;
        clearInterval(tmI);
        tmI = setInterval(tickT, 1000);
        tickT();
    }
    function cleanup() {
        clearInterval(tmI);
        endAt = 0;
        show(bar, false);
        visiting = false;
        peerOn = false;
        try {
            V.reset();
        } catch (e) {}
        closing = true;
        clearInterval(ping2);
        clearInterval(stT);
        stopHostPoll();
        clearInterval(rp);
        if (ws) {
            try {
                ws.close();
            } catch (e) {}
            ws = null;
        }
        ROOM = null;
        show(room, false);
        show(pill, false);
        show(hostP, false);
    }
    async function leave() {
        if (!ROOM)
            return;
        if (ws && ws.readyState === 1) {
            try {
                ws.send('{"t":"x"}');
            } catch (e) {}
        } else
            await Net.call('/api/fw/leave', {});
        cleanup();
        say('বন্ধুর দুনিয়া থেকে বের হয়েছেন');
    }
    $('fwBL').onclick = leave;
    $('fwRM').onclick = () => {
        show(room, false);
        pill.textContent = `👫 ${ROOM ? ROOM.peer : ''} ` + ($('fwRT').textContent.includes('🟢') ? '🟢' : '⚪');
        show(pill, true);
    }
    ;
    pill.onclick = () => {
        updVisUi();
        document.dispatchEvent(new CustomEvent('bb-panel',{
            detail: 'fw'
        }));
        show(room, true);
        show(pill, false);
        unread = 0;
        pill.classList.remove('un');
        const c = $('fwMsgs');
        c.scrollTop = c.scrollHeight;
    }
    ;
    document.addEventListener('bb-panel', e => {
        if (e.detail !== 'fw' && ROOM && room.classList.contains('show')) {
            show(room, false);
            pill.textContent = `👫 ${ROOM.peer} ` + (peerOn ? '🟢' : '⚪');
            show(pill, true);
        }
    }
    );
    document.addEventListener('bb-fwinvite', invite);
    document.addEventListener('bb-fwreq', e => request(e.detail.iid));
    return {
        invite,
        leave,
        inRoom: () => !!ROOM
    };
}

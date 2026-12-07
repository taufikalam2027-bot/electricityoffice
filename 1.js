// avui.js - office "character" tab (pick a character, change colours) + the new picture-card store.
import {avatarLook, parseCode, stringify, cleanCustom, snapshot, livePreview, SLOTS} from './avatar.js';

const SW = ['#f2f2f2', '#d9a441', '#e07b39', '#c94f4f', '#d94f8a', '#8a3fa0', '#2f5fb2', '#1f6fb2', '#2f8f8f', '#3f8f5a', '#6d4c41', '#333333', '#15131a', '#e8d9b0', '#f6c6d6', '#7a0f1e'];
const HATS = [['none', 'নেই'], ['cap', '🧢'], ['topi', 'টুপি'], ['turban', 'পাগড়ি'], ['crown', '👑'], ['wreath', '🌿']];
const KIND_ICON = {
    speed: '⚡',
    helmet: '⛑️',
    bodyguard: '💂',
    torch: '🔦',
    megaphone: '📢',
    vehicle: '🛵'
};
const TAGS = {
    hot: ['🔥 হাই ডিমান্ড', 'hot'],
    new: ['✨ নতুন', 'new'],
    limited: ['⏳ লিমিটেড', 'lim']
};

export function createAvUI(X) {
    const {S, esc, bn, Net} = X;
    let prev = null
      , selId = null
      , saveT = 0
      , curTab = null;
    const soc = () => (X.SETT().social || {});
    const AVS = () => (S.pub.avatars || []).filter(a => a.on !== false).sort( (a, b) => (+a.order || 0) - (+b.order || 0));
    const meI = () => Net.me || {};
    const price = a => +a.price || 0
      , free = a => !!a.free || price(a) <= 0
      , owned = a => free(a) || (meI().avs || []).includes(a.id);
    const imgOf = a => a.preview || snapshot(avatarLook(a, '', null), a.id, 220, 300);
    const cur = () => X.getAV();
    // {id, look}
    const row = id => AVS().find(a => a.id === id);

    function disposePrev() {
        if (prev) {
            prev.dispose();
            prev = null;
        }
    }
    // ---------------------------------------------------------------- store (picture cards)
    function storeHTML() {
        const u = (X.units ? X.units() : [100, 500]).map(n => `<div class="xsc"><div class="xsi">⚡</div><b>${bn(n)} ইউনিট</b><span class="xpr">৳${bn(n * S.market.price)}</span><button data-u="${n}">কিনুন</button></div>`).join('');
        let h = `<div class="xsh">⚡ ইউনিট</div><div class="xsg">${u}</div>`;
        const st = soc();
        if (st.char_on !== false && st.char_store_on !== false) {
            const L = AVS().filter(a => !free(a));
            if (L.length)
                h += `<div class="xsh">🧍 ক্যারেক্টার দোকান <small>${bn(L.length)}টি</small></div><div class="xsg">` + L.map(a => {
                    const has = owned(a)
                      , tg = TAGS[a.tag]
                      , isCur = cur().id === a.id;
                    return `<div class="xsc ${has ? 'own' : ''}">${tg ? `<i class="xtg ${tg[1]}">${tg[0]}</i>` : ''}<div class="xsi"><img src="${esc(imgOf(a))}" alt="" loading="lazy" referrerpolicy="no-referrer"></div><b>${esc(a.name)}</b><span class="xpr">${has ? '✔ আপনার আছে' : '৳' + bn(price(a))}</span>${has ? `<button data-av="${esc(a.id)}" class="${isCur ? 'on' : ''}">${isCur ? '✔ পরা আছে' : 'পরুন'}</button>` : `<button data-avbuy="${esc(a.id)}">কিনুন</button>`}</div>`;
                }
                ).join('') + '</div>';
        }
        if ((S.pub.items || []).length)
            h += `<div class="xsh">🎁 আইটেম</div><div class="xsg">` + S.pub.items.map(i => {
                const im = i.preview || i.icon_url;
                return `<div class="xsc"><div class="xsi">${im ? `<img src="${esc(im)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : KIND_ICON[i.kind] || '🎁'}</div><b>${esc(i.name)}</b><span class="xpr">৳${bn(i.price || i.price_per_day || 0)}</span><button data-i="${esc(i.id)}">কিনুন</button>${S.inv[i.id] ? `<small>আছে: ${bn(S.inv[i.id])}</small>` : ''}</div>`;
            }
            ).join('') + '</div>';
        return h;
    }

    // ---------------------------------------------------------------- wardrobe (own clothes) with categories + preview pictures
    const CATS = [['all', 'সব'], ['set', '👕 সেট'], ['head', '👒 মাথা'], ['top', '🧥 জামা'], ['pant', '👖 প্যান্ট'], ['shoe', '👟 জুতা']];
    const CAT_NAME = {
        set: 'সম্পূর্ণ সেট',
        head: 'মাথা',
        top: 'জামা',
        pant: 'প্যান্ট',
        shoe: 'জুতা'
    };
    let ocat = 'all'
      , snapT = 0;
    const catOf = o => (o.cat && (o.cat === 'set' || SLOTS.includes(o.cat)) ? o.cat : 'set');
    function outfitHTML() {
        const L = X.outfits()
          , worn = X.worn()
          , cnt = c => c === 'all' ? L.length : L.filter(o => catOf(o) === c).length;
        let h = `<div class="xcr"><b>এখন পরা আছে</b><div class="xsws">` + [['set', worn.set], ...SLOTS.map(s => [s, worn[s]])].map( ([s,o]) => `<span class="xwn ${o ? 'on' : ''}">${CAT_NAME[s]}: <b>${o ? esc(o.name) : '—'}</b>${o && s !== 'set' ? `<button data-ox="${s}">✕</button>` : ''}</span>`).join('') + `</div></div>`;
        h += `<div class="xcats">` + CATS.map( ([k,l]) => `<button data-oc="${k}" class="${ocat === k ? 'on' : ''}">${l} <small>${bn(cnt(k))}</small></button>`).join('') + `</div>`;
        const list = L.filter(o => ocat === 'all' || catOf(o) === ocat);
        if (!list.length)
            return h + '<div class="r">এই ক্যাটাগরিতে এখনো কিছু নেই।</div>';
        return h + `<div class="xsg">` + list.map(o => {
            const c = catOf(o)
              , on = c === 'set' ? worn.set && worn.set.id === o.id : worn[c] && worn[c].id === o.id;
            return `<div class="xsc ${on ? 'own' : ''}"><i class="xtg ${c === 'set' ? 'new' : 'lim'}">${CAT_NAME[c]}</i><div class="xsi">${o.preview ? `<img src="${esc(o.preview)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<img data-snap="${esc(o.id)}" alt="">`}</div><b>${esc(o.name)}</b><button data-ow="${esc(o.id)}" class="${on ? 'on' : ''}">${on ? (c === 'set' ? '✔ পরা আছে' : '✕ খুলুন') : 'পরব'}</button></div>`;
        }
        ).join('') + '</div>';
    }
    function outfitMount() {
        // fill the preview pictures one by one (each shows YOUR character wearing that piece)
        clearTimeout(snapT);
        const imgs = [...document.querySelectorAll('#obody img[data-snap]')];
        let i = 0;
        const step = () => {
            const im = imgs[i++];
            if (!im || !document.body.contains(im))
                return;
            const o = X.outfits().find(x => x.id === im.dataset.snap);
            if (o) {
                try {
                    im.src = snapshot(X.lookWith(X.previewOutfit(o)), X.seed(), 150, 205);
                } catch {}
            }
            snapT = setTimeout(step, 30);
        }
        ;
        step();
    }
    // ---------------------------------------------------------------- character tab
    function charHTML() {
        if (soc().char_on === false)
            return '<div class="r">ক্যারেক্টার সিস্টেম এখন বন্ধ আছে।</div>';
        return `<div class="chg"><div class="chpv"><canvas id="chCv"></canvas><div class="chtn" id="chTn"></div></div><div class="chrt"><div class="xsh">🧍 ক্যারেক্টার বাছুন</div><div class="chl" id="chL"></div><div id="chC"></div></div></div>`;
    }
    const palette = (key, label, val) => `<div class="xcr"><b>${label}</b><div class="xsws">${SW.map(c => `<i class="xsw ${val && val.toLowerCase() === c ? 'on' : ''}" data-avc="${key}:${c}" style="background:${c}"></i>`).join('')}<label class="xsw xpk" title="নিজের রং">🎨<input type="color" data-avci="${key}" value="${/^#[0-9a-f]{6}$/i.test(val || '') ? val : '#888888'}"></label></div></div>`;
    function paint() {
        const L = $('chL')
          , C = $('chC');
        if (!L)
            return;
        const c = cur()
          , a = row(c.id);
        const list = [{
            id: '',
            name: 'ক্লাসিক',
            classic: true
        }, ...AVS()];
        L.innerHTML = list.map(x => {
            const has = x.classic || owned(x);
            return `<div class="xcc ${c.id === x.id ? 'on' : ''} ${has ? '' : 'lock'}" ${has ? `data-av="${esc(x.id)}"` : 'data-tab="store"'}><div class="xci">${x.classic ? '👤' : `<img src="${esc(imgOf(x))}" alt="" loading="lazy" referrerpolicy="no-referrer">`}</div><span>${esc(x.name)}</span>${has ? '' : `<em>🔒 ৳${bn(price(x))}</em>`}</div>`;
        }
        ).join('');
        if (!a) {
            C.innerHTML = '<div class="r">👤 ক্লাসিক লুক: আপনার নামের চেহারা। রং বদলাতে ওপর থেকে একটি ক্যারেক্টার বাছুন।</div>';
        } else if (soc().custom_on === false)
            C.innerHTML = '';
        else {
            const cu = parseCode(c.look)
              , code = parseCode(a.code)
              , dress = !!code.dr;
            const g = (k, d) => cu[k] || code[k] || d;
            C.innerHTML = `<div class="xsh">🎨 নিজের মতো সাজান</div>` + (dress ? palette('dc', 'শাড়ি / পোশাকের রং', g('dc')) + palette('d2', 'পাড়', g('d2')) + palette('tp', 'ব্লাউজ', g('tp')) : palette('tp', 'জামা', g('tp')) + (code.lk ? '' : '') + palette('pn', 'প্যান্ট', g('pn'))) + palette('ha', 'চুল', g('ha')) + palette('sh', 'জুতা', g('sh', '#222222')) + `<div class="xcr"><b>টুপি</b><div class="xsws">${HATS.map( ([k,l]) => `<button data-avhat="${k}" class="${(cu.hat || code.hat || 'none') === k ? 'on' : ''}">${l}</button>`).join('')}</div></div><div class="xcr"><button data-avreset="1">↺ আগের রঙে ফিরুন</button></div>`;
        }
        $('chTn').textContent = a ? a.name : 'ক্লাসিক';
        if (prev)
            prev.set(X.lookFor(c), a ? a.id : X.seed());
    }
    const $ = id => document.getElementById(id);
    function mount() {
        disposePrev();
        const cv = $('chCv');
        if (!cv)
            return;
        prev = livePreview(cv, 220, 290);
        cv.style.width = '220px';
        cv.style.height = '290px';
        paint();
    }
    function save() {
        clearTimeout(saveT);
        saveT = setTimeout(async () => {
            const c = cur()
              , r = await Net.call('/api/avatar', {
                a: 'sel',
                id: c.id,
                look: c.look,
                ...X.walletBody()
            });
            if (r && r.ok)
                X.adoptMe(r.me);
            else if (r && r.err === 'locked')
                X.say('এই ক্যারেক্টার এখনো কেনা হয়নি');
        }
        , 500);
    }
    function setLook(mut) {
        const c = cur()
          , o = parseCode(c.look);
        mut(o);
        X.setAV(c.id, cleanCustom(stringify(o)));
        paint();
        save();
    }
    async function buy(id) {
        const a = row(id);
        if (!a)
            return;
        const r = await Net.call('/api/avatar', {
            a: 'buy',
            id,
            ...X.walletBody()
        });
        if (r && r.ok) {
            X.adoptMe(r.me);
            X.art('নতুন ক্যারেক্টার!');
            X.say('🎉 ' + a.name + ' কেনা হলো! পরে নিয়েছেন');
        } else
            X.say(r && r.err === 'poor' ? 'টাকা নেই!' : r && r.err === 'store_off' ? 'দোকান এখন বন্ধ' : 'কেনা গেল না');
        if (r && r.me)
            X.adoptMe(r.me);
    }
    function click(d) {
        // returns true when the click belonged to us (so the office does not redraw everything)
        if (d.oc) {
            ocat = d.oc;
            X.redraw();
            return true;
        }
        if (d.ow) {
            X.wear(d.ow);
            X.redraw();
            return true;
        }
        if (d.ox) {
            X.unwear(d.ox);
            X.redraw();
            return true;
        }
        if (d.av !== undefined) {
            X.setAV(d.av, '');
            if ($('chL'))
                paint();
            else
                X.redraw();
            save();
            return true;
        }
        if (d.avbuy) {
            buy(d.avbuy).then( () => X.redraw());
            return true;
        }
        if (d.avc) {
            const [k,v] = d.avc.split(':');
            setLook(o => {
                o[k] = v;
            }
            );
            return true;
        }
        if (d.avhat) {
            setLook(o => {
                o.hat = d.avhat;
            }
            );
            return true;
        }
        if (d.avreset) {
            X.setAV(cur().id, '');
            paint();
            save();
            return true;
        }
        return false;
    }
    function input(e) {
        const t = e.target;
        if (t && t.dataset && t.dataset.avci) {
            setLook(o => {
                o[t.dataset.avci] = t.value;
            }
            );
        }
    }
    return {
        storeHTML,
        charHTML,
        outfitHTML,
        outfitMount,
        mount,
        paint,
        click,
        input,
        leave: () => {
            disposePrev();
            clearTimeout(snapT);
        }
        ,
        soc
    };
}

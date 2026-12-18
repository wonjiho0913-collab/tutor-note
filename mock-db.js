/* 테스트 전용 가짜 저장소: 주소 뒤에 ?mock 을 붙이면 Firebase 대신 이 브라우저에 저장해요.
   (보안 규칙은 적용되지 않아요. 화면 동작 확인용) */
window.makeMockBackend = function () {
  const KEY = 'tn_mock_db';
  let store = JSON.parse(localStorage.getItem(KEY) || '{}');
  const NOW = { __now: true };
  const listeners = [];
  const parentOf = p => p.split('/').slice(0, -1).join('/');
  const clone = o => JSON.parse(JSON.stringify(o));
  const rid = () => Math.random().toString(36).slice(2, 12);
  const save = () => localStorage.setItem(KEY, JSON.stringify(store));
  const resolve = d => {
    const o = {};
    for (const k in d) o[k] = d[k] && d[k].__now ? Date.now() : d[k];
    return o;
  };
  const notify = path => listeners.forEach(l => { if (!path || parentOf(path) === l.path) l.fire(); });

  const DB = {
    async get(p) { return store[p] ? { id: p.split('/').pop(), ...clone(store[p]) } : null; },
    async list(p, o = {}) {
      let r = Object.keys(store).filter(k => parentOf(k) === p).map(k => ({ id: k.split('/').pop(), ...clone(store[k]) }));
      if (o.where) { const [f, , v] = o.where; r = r.filter(x => x[f] === v); }
      if (o.orderBy) r.sort((a, b) => (a[o.orderBy] > b[o.orderBy] ? 1 : -1));
      return r;
    },
    async set(p, d, merge) {
      d = resolve(d);
      if (merge && store[p]) {
        const cur = store[p];
        for (const k in d) {
          const v = d[k];
          if (v && typeof v === 'object' && !Array.isArray(v) && cur[k] && typeof cur[k] === 'object') cur[k] = { ...cur[k], ...v };
          else cur[k] = v;
        }
      } else store[p] = d;
      save(); notify(p);
    },
    async add(p, d) { const i = rid(); await DB.set(p + '/' + i, d); return i; },
    async update(p, d) {
      if (!store[p]) throw new Error('문서가 없어요: ' + p);
      Object.assign(store[p], resolve(d)); save(); notify(p);
    },
    async del(p) { delete store[p]; save(); notify(p); },
    now: () => NOW,
    watch(p, field, cb) {
      const l = { path: p, fire: () => DB.list(p, { orderBy: field }).then(cb) };
      listeners.push(l); l.fire();
      return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
    },
  };
  window.addEventListener('storage', e => {
    if (e.key === KEY) { store = JSON.parse(e.newValue || '{}'); notify(); }
  });

  let authCb = null;
  const AUTH = {
    onChange(cb) { authCb = cb; const u = localStorage.getItem('tn_mock_user'); cb(u ? JSON.parse(u) : null); },
    async signIn() {
      const name = localStorage.getItem('tn_mock_next') || prompt('테스트용 이름') || '테스트';
      const u = { uid: 'u_' + name, displayName: name, email: name + '@test' };
      localStorage.setItem('tn_mock_user', JSON.stringify(u)); authCb(u);
    },
    async signOut() { localStorage.removeItem('tn_mock_user'); authCb(null); },
  };
  return { DB, AUTH };
};

/* ClassFlow (GitHub Pages + Firebase 버전) */
'use strict';

const WD = ['월', '화', '수', '목', '금', '토', '일']; // 월=0 … 일=6
const $app = document.getElementById('app');
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
let DB = null, AUTH = null, USER = null;
let navCounter = 0, chatUnsub = null, teacherReady = false;

// ------------------------------------------------------------ 공통 유틸
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const won = n => (Number(n) || 0).toLocaleString('ko-KR') + '원';
const pyWeekday = d => (d.getDay() + 6) % 7;
const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const isoDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const todayIso = () => isoDate(new Date());
const tsMs = v => !v ? 0 : typeof v === 'number' ? v : v.toMillis ? v.toMillis() : 0;
function fmtDate(s, withYear) {
  if (!s) return '-';
  const d = parseDate(s);
  return `${withYear ? d.getFullYear() + '년 ' : ''}${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[pyWeekday(d)]})`;
}
function fmtTime(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function relDay(s) {
  if (!s) return '';
  const diff = Math.round((parseDate(s) - parseDate(todayIso())) / 86400000);
  if (diff === 0) return '오늘';
  if (diff === 1) return '내일';
  if (diff === -1) return '어제';
  return diff > 0 ? `${diff}일 후` : `${-diff}일 전`;
}
const timesFor = (dateIso, schedules) => schedules
  .filter(s => s.weekday === pyWeekday(parseDate(dateIso)))
  .map(s => `${s.start_time}~${s.end_time}`).join(', ');
const senderName = s => ({ teacher: '선생님', student: '학생', parent: '학부모' }[s] || s);
const rateBadge = r => r == null ? '<span class="badge">미확인</span>'
  : `<span class="badge ${r >= 80 ? 'ok' : r >= 50 ? 'blue' : 'warn'}">숙제 ${r}%</span>`;
const payBadge = st => ({
  paid: '<span class="badge ok">입금 완료</span>',
  overdue: '<span class="badge warn">미입금</span>',
  upcoming: '<span class="badge">예정</span>',
}[st]);
const byCreated = (a, b) => tsMs(a.created) - tsMs(b.created);
const sp = (cid, sid) => `classes/${cid}/students/${sid}`;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rid = () => Math.random().toString(36).slice(2, 10);

function errMsg(e) {
  const code = (e && e.code) || '';
  if (/permission-denied/.test(code)) return '권한이 없어요. (Firestore 보안 규칙이 적용됐는지 확인해 주세요)';
  if (/unavailable/.test(code)) return '인터넷 연결을 확인해 주세요.';
  return (e && e.message) || '문제가 생겼어요.';
}
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2400);
}
// 버튼 동작용: 오류가 나면 알림만 띄움
const act = fn => async (...a) => { try { await fn(...a); } catch (e) { console.error(e); toast(errMsg(e)); } };

const mode = {
  get: () => localStorage.getItem('tn_mode') || 'teacher',
  set: v => localStorage.setItem('tn_mode', v),
};

function go(hash) { if (location.hash === hash) router(); else location.hash = hash; }

function modal(title, fieldsHtml, onSubmit, submitLabel = '저장') {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<form class="modal"><h3>${esc(title)}</h3>${fieldsHtml}
    <div class="err"></div>
    <div class="actions"><button type="button" class="btn" data-x>취소</button>
    <button class="btn primary">${esc(submitLabel)}</button></div></form>`;
  const close = () => bg.remove();
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
  bg.querySelector('[data-x]').onclick = close;
  const form = bg.querySelector('form');
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = form.querySelector('button.primary');
    btn.disabled = true;
    try { await onSubmit(Object.fromEntries(new FormData(form).entries())); close(); }
    catch (err) { console.error(err); form.querySelector('.err').textContent = errMsg(err); btn.disabled = false; }
  };
  document.body.appendChild(bg);
  const first = form.querySelector('input,textarea,select');
  if (first) first.focus();
}
const field = (label, inner) => `<label class="field"><span>${esc(label)}</span>${inner}</label>`;
const input = (name, value = '', type = 'text', extra = '') =>
  `<input type="${type}" name="${name}" value="${esc(value)}" ${extra}>`;
const need = (v, label) => { if (!v || !String(v).trim()) throw new Error(`${label}을(를) 입력해 주세요.`); return String(v).trim(); };
const num = (v, label, lo, hi) => {
  const n = Number(v);
  if (!Number.isFinite(n) || (lo != null && n < lo) || (hi != null && n > hi)) throw new Error(`${label} 값을 확인해 주세요.`);
  return Math.round(n);
};

function copyText(t) {
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject())
    .then(() => toast('복사했어요: ' + t)).catch(() => prompt('복사해서 전달하세요', t));
}

// ------------------------------------------------------------ Firebase 연결
async function makeFirebaseBackend(cfg) {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]);
  const app = initializeApp(cfg);
  const auth = A.getAuth(app), fs = F.getFirestore(app);
  const snapList = s => s.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
  const db = {
    async get(p) { const s = await F.getDoc(F.doc(fs, p)); return s.exists() ? { id: s.id, ...s.data() } : null; },
    async list(p, o = {}) {
      const cons = [];
      if (o.where) cons.push(F.where(...o.where));
      if (o.orderBy) cons.push(F.orderBy(o.orderBy));
      const ref = F.collection(fs, p);
      return snapList(await F.getDocs(cons.length ? F.query(ref, ...cons) : ref));
    },
    set: (p, d, merge) => F.setDoc(F.doc(fs, p), d, merge ? { merge: true } : {}),
    async add(p, d) { return (await F.addDoc(F.collection(fs, p), d)).id; },
    update: (p, d) => F.updateDoc(F.doc(fs, p), d),
    del: p => F.deleteDoc(F.doc(fs, p)),
    now: () => F.serverTimestamp(),
    watch(p, field, cb) {
      return F.onSnapshot(F.query(F.collection(fs, p), F.orderBy(field), F.limitToLast(300)),
        s => cb(snapList(s)), e => { console.error(e); toast(errMsg(e)); });
    },
  };
  A.getRedirectResult(auth).catch(() => {});
  const au = {
    onChange: cb => A.onAuthStateChanged(auth, cb),
    async signIn() {
      const pv = new A.GoogleAuthProvider();
      try { await A.signInWithPopup(auth, pv); }
      catch (err) {
        if (/popup-blocked|operation-not-supported/.test(err.code || '')) return A.signInWithRedirect(auth, pv);
        if (!/popup-closed|cancelled-popup/.test(err.code || '')) toast('로그인 실패: ' + (err.code || err.message));
      }
    },
    signOut: () => A.signOut(auth),
    token: () => auth.currentUser.getIdToken(),
  };
  return { DB: db, AUTH: au };
}

function loadScript(src) {
  return new Promise((ok, fail) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail;
    document.head.appendChild(s);
  });
}

async function boot() {
  const mock = new URLSearchParams(location.search).has('mock');
  try {
    if (mock) { await loadScript('mock-db.js'); ({ DB, AUTH } = window.makeMockBackend()); }
    else {
      const c = window.FIREBASE_CONFIG;
      if (!c || !c.apiKey) return renderSetup();
      ({ DB, AUTH } = await makeFirebaseBackend(c));
    }
  } catch (e) {
    console.error(e);
    $app.innerHTML = `<div class="login-wrap"><div class="card">Firebase를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.
      <div class="small muted">${esc(e.message)}</div></div></div>`;
    return;
  }
  window.addEventListener('hashchange', router);
  AUTH.onChange(u => { USER = u; teacherReady = false; router(); });
}

function renderSetup() {
  $app.innerHTML = `<div class="login-wrap"><div class="login-box"><div class="card setup">
    <h3 style="margin-bottom:10px">⚙️ Firebase 설정이 필요해요</h3>
    <ol class="small">
      <li><b>firebase-config.js</b> 파일에 Firebase 웹 앱 설정값을 붙여넣어 주세요.</li>
      <li>자세한 방법은 <b>README.md</b>를 보세요.</li>
      <li>설정 없이 화면만 보려면 주소 뒤에 <code>?mock</code>을 붙이세요.</li>
    </ol></div></div></div>`;
}

// ------------------------------------------------------------ 라우터
async function router() {
  if (chatUnsub) { chatUnsub(); chatUnsub = null; }
  const myNav = ++navCounter;
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (!USER) return renderLogin(mode.get());
  try {
    if (mode.get() === 'teacher') await renderTeacher(parts, myNav);
    else await renderStudent(parts, myNav);
  } catch (e) {
    console.error(e);
    if (myNav !== navCounter) return;
    $app.innerHTML = `<div class="login-wrap"><div class="card">${esc(errMsg(e))}
      <div class="row" style="margin-top:12px"><button class="btn" onclick="location.hash='#/';location.reload()">처음으로</button>
      <button class="btn ghost" id="lo">로그아웃</button></div></div></div>`;
    $app.querySelector('#lo').onclick = logout;
  }
}

// ------------------------------------------------------------ 로그인
const GOOGLE_SVG = `<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>`;

function renderLogin(role) {
  const teacher = role === 'teacher';
  $app.innerHTML = `
  <div class="login-wrap"><div class="login-box">
    <div class="brand"><div class="logo">📒</div><h1>ClassFlow</h1>
      <p>수업 일정 · 수업료 · 숙제 · 진도를 한눈에</p></div>
    <div class="role-tabs">
      <button data-role="teacher" class="${teacher ? 'on' : ''}">👩‍🏫 선생님</button>
      <button data-role="student" class="${teacher ? '' : 'on'}">🧑‍🎓 학생 · 학부모</button>
    </div>
    <div class="card">
      <p style="margin:0 0 14px;font-weight:700">${teacher ? '선생님으로 시작하기' : '학생 · 학부모로 입장하기'}</p>
      <button class="google-btn" id="gLogin">${GOOGLE_SVG} Google 계정으로 로그인</button>
      <p class="small muted" style="margin:14px 0 0">${teacher
        ? '로그인하면 세션(반)을 만들고 학생을 추가할 수 있어요.'
        : '로그인한 뒤 선생님께 받은 <b>학생 코드</b> 또는 <b>학부모 코드</b>를 한 번만 입력하면 돼요. 다음부터는 로그인만 하면 바로 보여요.'}</p>
    </div>
  </div></div>`;
  $app.querySelectorAll('[data-role]').forEach(b => b.onclick = () => { mode.set(b.dataset.role); renderLogin(b.dataset.role); });
  $app.querySelector('#gLogin').onclick = act(async () => { mode.set(role); location.hash = '#/'; await AUTH.signIn(); });
}

async function logout() {
  if (chatUnsub) { chatUnsub(); chatUnsub = null; }
  localStorage.removeItem('tn_link');
  await AUTH.signOut();
  location.hash = '#/';
}

// ------------------------------------------------------------ 계산 (회차 · 수업료 · 숙제)
function projectDates(schedules, afterIso, count) {
  if (!schedules.length || count <= 0) return [];
  const out = [];
  let d = addDays(parseDate(afterIso), 1);
  for (let i = 0; i < 800 && out.length < count; i++, d = addDays(d, 1)) {
    const n = schedules.filter(s => s.weekday === pyWeekday(d)).length;
    for (let k = 0; k < n; k++) out.push(isoDate(d));
  }
  return out.slice(0, count);
}

// 수업료 설정은 students/{s}/billing/info 에 따로 있어요 (학생에게는 안 보이게)
const DEFAULT_BILLING = { pay_every: 8, pay_amount: 0, pay_timing: 'pre' };
const billingOf = (b, st) => ({
  pay_every: (b && b.pay_every) || (st && st.pay_every) || DEFAULT_BILLING.pay_every,
  pay_amount: (b && b.pay_amount != null ? b.pay_amount : st && st.pay_amount) || 0,
  pay_timing: ((b && b.pay_timing) || (st && st.pay_timing)) === 'post' ? 'post' : 'pre',
});

function computeStats(st, billing, lessons, schedules, payments, checks) {
  const t = todayIso();
  const past = lessons.filter(l => l.date >= st.start_date && l.date <= t).map(l => l.date).sort();
  const done = past.length;
  const n = Math.max(1, Number(billing.pay_every) || 1);
  // 오늘 수업이 아직 기록되지 않았다면 오늘도 예정 수업에 포함
  const after = past.length && past[past.length - 1] === t ? t : isoDate(addDays(parseDate(t), -1));
  const future = projectDates(schedules, after, Math.max(n * 3, 5));
  const dates = past.concat(future);
  const paid = {};
  payments.forEach(p => { paid[p.cycle] = p; });
  const maxCycle = Math.max(Math.floor(done / n) + 2, ...Object.keys(paid).map(Number));
  const cycles = [];
  for (let k = 1; k <= maxCycle; k++) {
    const first = (k - 1) * n, last = k * n - 1;
    const due = billing.pay_timing === 'post' ? last : first;
    cycles.push({
      cycle: k, from_lesson: first + 1, to_lesson: last + 1, due_lesson: due + 1,
      due_date: dates[due] || null, amount: billing.pay_amount, payment: paid[k] || null,
      status: paid[k] ? 'paid' : due < done ? 'overdue' : 'upcoming',
    });
  }
  const lessonIds = new Set(lessons.map(l => l.id));
  const rates = checks.filter(c => lessonIds.has(c.id)).map(c => c.rate);
  return {
    done, pay_every: n, current_cycle: Math.floor(done / n) + 1, in_cycle: done % n, cycles,
    next_due: cycles.find(c => c.status !== 'paid') || null,
    overdue: cycles.filter(c => c.status === 'overdue').length,
    hw_avg: rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null,
    next_lessons: future.slice(0, 5),
  };
}

const teacherUnread = m => !!m && m.lastSender && m.lastSender !== 'teacher' && tsMs(m.lastMsgAt) > tsMs(m.teacherReadAt);
const memberUnread = m => !!m && m.lastSender === 'teacher' && tsMs(m.lastMsgAt) > tsMs(m.memberReadAt);

// ------------------------------------------------------------ 데이터 불러오기 (선생님)
async function loadTeacherClasses() {
  const cls = await DB.list('classes', { where: ['teacherId', '==', USER.uid] });
  cls.forEach(c => { c.schedules = (c.schedules || []).slice().sort((a, b) => a.weekday - b.weekday || (a.start_time > b.start_time ? 1 : -1)); });
  return cls.sort(byCreated);
}

async function loadDashboard() {
  const classes = await loadTeacherClasses();
  const wd = pyWeekday(new Date()), soon = isoDate(addDays(new Date(), 7));
  const today = [], payments = [], unread = [];
  await Promise.all(classes.map(async c => {
    const [students, lessons] = await Promise.all([DB.list(`classes/${c.id}/students`), DB.list(`classes/${c.id}/lessons`)]);
    c.student_count = students.length;
    c.schedules.filter(s => s.weekday === wd).forEach(s => today.push({ class_id: c.id, class_name: c.name, ...s }));
    await Promise.all(students.map(async st => {
      const base = sp(c.id, st.id);
      const [pays, meta, bill] = await Promise.all([
        DB.list(`${base}/payments`), DB.get(`${base}/chat/meta`), DB.get(`${base}/billing/info`)]);
      computeStats(st, billingOf(bill, st), lessons, c.schedules, pays, []).cycles.forEach(cy => {
        if (cy.status === 'overdue' || (cy.status === 'upcoming' && cy.due_date && cy.due_date <= soon))
          payments.push({ student_id: st.id, student_name: st.name, class_id: c.id, class_name: c.name, ...cy });
      });
      if (teacherUnread(meta)) unread.push({ student_id: st.id, student_name: st.name, class_id: c.id, class_name: c.name });
    }));
  }));
  today.sort((a, b) => (a.start_time > b.start_time ? 1 : -1));
  payments.sort((a, b) => (a.status !== 'overdue') - (b.status !== 'overdue') || ((a.due_date || '9') > (b.due_date || '9') ? 1 : -1));
  return { classes, today, payments, unread, today_date: todayIso() };
}

async function loadClass(cid) {
  const c = await DB.get(`classes/${cid}`);
  if (!c || c.teacherId !== USER.uid) throw new Error('세션을 찾을 수 없어요.');
  c.schedules = (c.schedules || []).slice().sort((a, b) => a.weekday - b.weekday || (a.start_time > b.start_time ? 1 : -1));
  const [priv, students, lessons, members] = await Promise.all([
    DB.get(`classes/${cid}/private/info`), DB.list(`classes/${cid}/students`),
    DB.list(`classes/${cid}/lessons`), DB.list(`classes/${cid}/members`)]);
  c.memo = (priv && priv.classMemo) || '';
  lessons.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : byCreated(b, a)));
  lessons.forEach(l => { l.checks = {}; });
  await Promise.all(students.map(async s => {
    const base = sp(cid, s.id);
    const [checks, progress, pays, meta, bill0, secret0] = await Promise.all([
      DB.list(`${base}/checks`), DB.list(`${base}/progress`), DB.list(`${base}/payments`), DB.get(`${base}/chat/meta`),
      DB.get(`${base}/billing/info`), DB.get(`${base}/secret/codes`)]);
    const { bill, secret } = await migrateStudent(cid, s, bill0, secret0);
    checks.forEach(ch => { const l = lessons.find(x => x.id === ch.id); if (l) l.checks[s.id] = { rate: ch.rate }; });
    s.memo = (priv && priv.studentMemos && priv.studentMemos[s.id]) || '';
    Object.assign(s, bill, { code: secret.student, parent_code: secret.parent });
    s.stats = computeStats(s, bill, lessons, c.schedules, pays, checks);
    s.progress = progress.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : byCreated(b, a)));
    s.unread = teacherUnread(meta);
    s.members = members.filter(m => m.studentId === s.id);
  }));
  c.students = students.sort(byCreated);
  c.lessons = lessons;
  return c;
}

async function newCode() {
  for (;;) {
    let code = '';
    for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!(await DB.get(`codes/${code}`))) return code;
  }
}

// 학생 코드 + 학부모 코드를 새로 만들어 저장 (선생님만 볼 수 있는 secret/codes 와 조회용 codes/{코드})
async function issueCodes(cid, sid) {
  const student = await newCode();
  let parent = await newCode();
  while (parent === student) parent = await newCode();
  await DB.set(`${sp(cid, sid)}/secret/codes`, { student, parent });
  await DB.set(`codes/${student}`, { classId: cid, studentId: sid, role: 'student' });
  await DB.set(`codes/${parent}`, { classId: cid, studentId: sid, role: 'parent' });
  return { student, parent };
}

// 예전 버전 데이터(학생 문서에 코드·수업료가 있던 형태)를 새 구조로 옮김
async function migrateStudent(cid, s, bill, secret) {
  const base = sp(cid, s.id);
  if (!bill) {
    bill = billingOf(null, s);
    await DB.set(`${base}/billing/info`, bill);
  } else bill = billingOf(bill);
  if (!secret) {
    let parent = await newCode();
    while (parent === s.code) parent = await newCode();
    secret = { student: s.code || await newCode(), parent };
    await DB.set(`${base}/secret/codes`, secret);
    await DB.set(`codes/${secret.student}`, { classId: cid, studentId: s.id, role: 'student' });
    await DB.set(`codes/${secret.parent}`, { classId: cid, studentId: s.id, role: 'parent' });
  }
  if (s.code || s.pay_amount != null || s.pay_every != null) {
    await DB.update(base, { code: null, pay_every: null, pay_amount: null, pay_timing: null });
  }
  return { bill, secret };
}

async function delCollection(path) {
  const docs = await DB.list(path);
  await Promise.all(docs.map(d => DB.del(`${path}/${d.id}`)));
}

async function deleteStudentDeep(cid, s) {
  const base = sp(cid, s.id);
  const secret = await DB.get(`${base}/secret/codes`);
  const codes = [s.code, secret && secret.student, secret && secret.parent].filter(Boolean);
  for (const sub of ['checks', 'progress', 'payments', 'billing', 'messages', 'chat', 'reports']) await delCollection(`${base}/${sub}`);
  const members = await DB.list(`classes/${cid}/members`);
  await Promise.all(members.filter(m => m.studentId === s.id).map(m => DB.del(`classes/${cid}/members/${m.id}`)));
  await Promise.all([...new Set(codes)].map(c => DB.del(`codes/${c}`)));
  await delCollection(`${base}/secret`);
  await DB.del(base);
}

async function deleteClassDeep(cid) {
  const students = await DB.list(`classes/${cid}/students`);
  for (const s of students) await deleteStudentDeep(cid, s);
  for (const sub of ['lessons', 'members', 'private']) await delCollection(`classes/${cid}/${sub}`);
  await DB.del(`classes/${cid}`); // 마지막에 지워야 위의 삭제 권한 확인이 가능
}

// ------------------------------------------------------------ 선생님 화면
async function renderTeacher(parts, myNav) {
  if (!teacherReady) {
    await DB.set(`teachers/${USER.uid}`, { name: USER.displayName || '선생님', email: USER.email || '' }, true);
    teacherReady = true;
  }
  const dash = await loadDashboard();
  if (myNav !== navCounter) return;
  const cid = parts[0] === 'class' ? parts[1] : null;
  const name = USER.displayName || '선생님';

  $app.innerHTML = `
  <div class="topbar">
    <span class="title" onclick="go('#/')">📒 ClassFlow</span>
    <span class="badge accent">선생님</span>
    <span class="spacer"></span>
    <span class="who">${esc(name)} 선생님</span>
    <button class="btn sm ghost" id="logoutBtn">로그아웃</button>
  </div>
  <div class="shell">
    <nav class="side">
      <a class="${cid ? '' : 'on'}" href="#/">🏠 대시보드 ${dash.unread.length ? `<span class="dot">${dash.unread.length}</span>` : ''}</a>
      <h4>세션 (반)</h4>
      ${dash.classes.map(c => `<a class="${cid === c.id ? 'on' : ''}" href="#/class/${c.id}">📚 ${esc(c.name)}
        <span class="cnt">${c.student_count}명</span></a>`).join('')}
      <a id="newClassBtn" style="color:var(--accent)">＋ 새 세션 만들기</a>
    </nav>
    <main class="main" id="main"><div class="empty">불러오는 중…</div></main>
  </div>`;
  $app.querySelector('#logoutBtn').onclick = act(logout);
  $app.querySelector('#newClassBtn').onclick = () => openClassForm();

  const main = $app.querySelector('#main');
  if (!cid) return renderDashboard(main, dash, name);
  const cls = await loadClass(cid);
  if (myNav !== navCounter) return;
  renderClass(main, cls, parts[2] || 'students', parts[3] || null, myNav);
}

function openClassForm(cls) {
  const edit = !!(cls && cls.id);
  modal(edit ? '세션 수정' : '새 세션 만들기', `
    ${field('세션 이름', input('name', edit ? cls.name : '', 'text', 'placeholder="예: 중2 수학 A반 / 김민수 1:1" required'))}
    ${field('과목', input('subject', edit ? cls.subject : '', 'text', 'placeholder="예: 수학"'))}
    ${field('메모 (선생님만 보여요)', `<textarea name="memo" placeholder="교재, 특이사항 등">${esc(edit ? cls.memo : '')}</textarea>`)}
    ${edit ? '' : '<p class="small muted">세션은 함께 수업하는 학생 묶음이에요. 1:1 과외라면 학생 한 명짜리 세션을 만들면 돼요.</p>'}
  `, async v => {
    const name = need(v.name, '세션 이름');
    if (edit) {
      await DB.update(`classes/${cls.id}`, { name, subject: v.subject || '' });
      await DB.set(`classes/${cls.id}/private/info`, { classMemo: v.memo || '' }, true);
      router();
    } else {
      const id = await DB.add('classes', {
        teacherId: USER.uid, teacherName: USER.displayName || '선생님', name, subject: v.subject || '',
        schedules: [], created: DB.now(),
      });
      await DB.set(`classes/${id}/private/info`, { classMemo: v.memo || '' }, true);
      go('#/class/' + id);
    }
  });
}

function renderDashboard(main, d, name) {
  main.innerHTML = `
    <div class="page-head"><h2>안녕하세요, ${esc(name)} 선생님 👋</h2>
      <span class="muted">${fmtDate(d.today_date, true)}</span></div>
    ${d.classes.length === 0 ? `
      <div class="card empty">
        <p style="font-size:16px;color:var(--ink);font-weight:700">첫 세션을 만들어 볼까요?</p>
        <p>세션(반)을 만들고 학생을 추가하면 학생마다 <b>접속 코드</b>가 생겨요.<br>그 코드를 학생·학부모에게 알려주면 같은 정보를 함께 볼 수 있어요.</p>
        <button class="btn primary" id="firstClass">＋ 새 세션 만들기</button>
      </div>` : ''}
    <div class="cards">
      <div class="card"><div class="section-title">📅 오늘 수업</div>
        ${d.today.length ? d.today.map(t => `<div class="list-item">
          <b>${t.start_time}~${t.end_time}</b><a href="#/class/${t.class_id}/lessons">${esc(t.class_name)}</a>
          <span class="spacer"></span><a class="btn sm" href="#/class/${t.class_id}/lessons">기록</a></div>`).join('')
          : '<div class="empty">오늘은 수업이 없어요</div>'}
      </div>
      <div class="card"><div class="section-title">💬 새 메시지</div>
        ${d.unread.length ? d.unread.map(u => `<div class="list-item">
          <a href="#/class/${u.class_id}/chat/${u.student_id}"><b>${esc(u.student_name)}</b></a>
          <span class="muted small">${esc(u.class_name)}</span><span class="spacer"></span><span class="dot">N</span></div>`).join('')
          : '<div class="empty">읽지 않은 메시지가 없어요</div>'}
      </div>
      <div class="card"><div class="section-title">💰 수업료 알림 <span class="muted small">(미입금 · 7일 이내)</span></div>
        ${d.payments.length ? d.payments.map(p => `<div class="list-item">
          <div><a href="#/class/${p.class_id}/pay"><b>${esc(p.student_name)}</b></a> · ${p.cycle}번째 결제
          <div class="small muted">${p.due_date ? fmtDate(p.due_date) + ' · ' + relDay(p.due_date) : '일정 미정'} · ${won(p.amount)}</div></div>
          <span class="spacer"></span>${payBadge(p.status)}</div>`).join('')
          : '<div class="empty">곧 받을 수업료가 없어요</div>'}
      </div>
    </div>
    ${d.classes.length ? `<div class="section-title" style="margin-top:26px">📚 내 세션</div>
    <div class="cards">${d.classes.map(c => `
      <a class="card" href="#/class/${c.id}">
        <div class="row"><h3>${esc(c.name)}</h3><span class="spacer"></span><span class="badge">${c.student_count}명</span></div>
        <div class="muted small" style="margin-top:4px">${esc(c.subject || '')}</div>
        <div style="margin-top:8px" class="small">${c.schedules.length
          ? c.schedules.map(s => `매주 ${WD[s.weekday]} ${s.start_time}~${s.end_time}`).join('<br>')
          : '<span class="muted">수업 일정 미등록</span>'}</div>
      </a>`).join('')}</div>` : ''}`;
  const fc = main.querySelector('#firstClass');
  if (fc) fc.onclick = () => openClassForm();
}

const CLASS_TABS = [
  ['students', '👥 학생'], ['schedule', '📅 수업 일정'], ['lessons', '📝 수업·숙제'],
  ['progress', '📈 진도'], ['reports', '📊 시험 분석'], ['pay', '💰 수업료'], ['chat', '💬 채팅'],
];

function renderClass(main, cls, tab, sub, myNav) {
  const unread = cls.students.filter(s => s.unread).length;
  main.innerHTML = `
    <div class="page-head">
      <h2>${esc(cls.name)}</h2>${cls.subject ? `<span class="badge accent">${esc(cls.subject)}</span>` : ''}
      <span class="spacer"></span>
      <button class="btn sm" id="editClass">세션 수정</button>
      <button class="btn sm danger" id="delClass">삭제</button>
    </div>
    ${cls.memo ? `<p class="muted pre" style="margin-top:-8px">${esc(cls.memo)}</p>` : ''}
    <div class="tabs">${CLASS_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/class/${cls.id}/${k}">${l}
      ${k === 'chat' && unread ? `<span class="dot">${unread}</span>` : ''}</a>`).join('')}</div>
    <div id="tab"></div>`;
  main.querySelector('#editClass').onclick = () => openClassForm(cls);
  main.querySelector('#delClass').onclick = act(async () => {
    if (!confirm(`'${cls.name}' 세션과 학생·수업 기록·채팅을 모두 삭제할까요? 되돌릴 수 없어요.`)) return;
    toast('삭제하는 중…');
    await deleteClassDeep(cls.id); go('#/');
  });
  const el = main.querySelector('#tab');
  const views = { students: tStudents, schedule: tSchedule, lessons: tLessons, progress: tProgress, reports: tReports, pay: tPay, chat: tChat };
  (views[tab] || tStudents)(el, cls, sub, myNav);
}

const needStudents = cls => cls.students.length ? '' :
  `<div class="card empty">아직 학생이 없어요. <a href="#/class/${cls.id}/students" style="color:var(--accent);font-weight:700">👥 학생 탭</a>에서 먼저 추가해 주세요.</div>`;
const findS = (cls, id) => cls.students.find(s => s.id === id);

// ---- 학생 탭
function tStudents(el, cls) {
  el.innerHTML = `
    <div class="row" style="margin-bottom:14px"><span class="muted small">학생에게는 학생 코드(질문 채팅 O · 수업료 X), 학부모에게는 학부모 코드(수업료 O · 채팅 X)를 알려주세요. 코드를 누르면 복사돼요.</span>
      <span class="spacer"></span><button class="btn primary" id="addStu">＋ 학생 추가</button></div>
    ${cls.students.length ? `<div class="cards">${cls.students.map(s => {
      const st = s.stats, nd = st.next_due;
      return `<div class="card">
        <div class="row"><h3>${esc(s.name)}</h3></div>
        <div class="row small" style="margin:6px 0">
          <span>🧑‍🎓 학생 코드</span><span class="code-chip" data-copy="${esc(s.code)}" title="눌러서 복사">${esc(s.code)}</span>
          <span>👪 학부모 코드</span><span class="code-chip" data-copy="${esc(s.parent_code)}" title="눌러서 복사">${esc(s.parent_code)}</span></div>
        <div class="small muted">${fmtDate(s.start_date, true)} 시작 · ${st.pay_every}회마다 ${won(s.pay_amount)} (${s.pay_timing === 'post' ? '후불' : '선불'})</div>
        <div class="small" style="margin-top:4px">${s.members.length
          ? '🔗 연결됨: ' + s.members.map(m => `${esc(m.name || '')}(${senderName(m.role)})`).join(', ')
          : '<span class="muted">🔗 아직 연결된 학생·학부모가 없어요</span>'}</div>
        <div class="stats">
          <div class="stat"><b>${st.done}회</b><span>누적 수업</span></div>
          <div class="stat"><b>${st.in_cycle}/${st.pay_every}</b><span>이번 결제 주기</span></div>
          <div class="stat"><b>${st.hw_avg == null ? '-' : st.hw_avg + '%'}</b><span>숙제 이행률</span></div>
        </div>
        <div class="bar"><i style="width:${st.in_cycle / st.pay_every * 100}%"></i></div>
        <div class="small" style="margin:10px 0">${nd ? `다음 수업료: <b>${nd.due_date ? fmtDate(nd.due_date) : '일정 미정'}</b> ${won(nd.amount)} ${payBadge(nd.status)}` : ''}</div>
        ${s.memo ? `<div class="small muted pre">${esc(s.memo)}</div>` : ''}
        <div class="row" style="margin-top:10px">
          <a class="btn sm" href="#/class/${cls.id}/chat/${s.id}">💬 채팅 ${s.unread ? '<span class="dot">N</span>' : ''}</a>
          <button class="btn sm" data-edit="${s.id}">수정</button>
          <button class="btn sm" data-regen="${s.id}">코드 재발급</button>
          <span class="spacer"></span>
          <button class="btn sm danger" data-del="${s.id}">삭제</button>
        </div></div>`;
    }).join('')}</div>` : '<div class="card empty">아직 학생이 없어요. ＋ 학생 추가를 눌러 주세요.</div>'}`;
  el.querySelector('#addStu').onclick = () => studentForm(cls);
  el.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copyText(b.dataset.copy));
  el.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => studentForm(cls, findS(cls, b.dataset.edit)));
  el.querySelectorAll('[data-regen]').forEach(b => b.onclick = act(async () => {
    const s = findS(cls, b.dataset.regen);
    if (!confirm('학생 코드와 학부모 코드를 모두 새로 만들어요. 기존 코드는 못 쓰게 되고, 지금 연결된 학생·학부모 계정도 연결이 끊겨요. 계속할까요?')) return;
    const old = [s.code, s.parent_code].filter(Boolean);
    const codes = await issueCodes(cls.id, s.id);
    await Promise.all(old.map(c => DB.del(`codes/${c}`)));
    await Promise.all(s.members.map(m => DB.del(`classes/${cls.id}/members/${m.id}`)));
    toast(`새 코드 · 학생 ${codes.student} / 학부모 ${codes.parent}`); router();
  }));
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = act(async () => {
    const s = findS(cls, b.dataset.del);
    if (!confirm(`${s.name} 학생과 진도·시험 분석·수업료·채팅 기록을 삭제할까요? 되돌릴 수 없어요.`)) return;
    await deleteStudentDeep(cls.id, s);
    await DB.set(`classes/${cls.id}/private/info`, { studentMemos: { [s.id]: '' } }, true);
    router();
  }));
}

function studentForm(cls, s) {
  const edit = !!s;
  modal(edit ? '학생 정보 수정' : '학생 추가', `
    ${field('학생 이름', input('name', edit ? s.name : '', 'text', 'required placeholder="예: 김민수"'))}
    ${field('수업 시작일 (회차 계산 기준)', input('start_date', edit ? s.start_date : todayIso(), 'date', 'required'))}
    <div class="grid2">
      ${field('결제 주기 (몇 회마다)', input('pay_every', edit ? s.pay_every : 8, 'number', 'min="1" max="100" required'))}
      ${field('1회 결제 금액 (원)', input('pay_amount', edit ? s.pay_amount : 0, 'number', 'min="0" step="1000" required'))}
    </div>
    ${field('결제 시점', `<select name="pay_timing">
      <option value="pre" ${!edit || s.pay_timing !== 'post' ? 'selected' : ''}>선불 · 주기 첫 수업에 입금</option>
      <option value="post" ${edit && s.pay_timing === 'post' ? 'selected' : ''}>후불 · 주기 마지막 수업에 입금</option></select>`)}
    ${field('메모 (선생님만 보여요)', `<textarea name="memo" placeholder="학교, 연락처, 특이사항 등">${esc(edit ? s.memo : '')}</textarea>`)}
  `, async v => {
    const data = { name: need(v.name, '학생 이름'), start_date: need(v.start_date, '시작일') };
    const bill = {
      pay_every: num(v.pay_every, '결제 주기', 1, 100),
      pay_amount: num(v.pay_amount, '결제 금액', 0),
      pay_timing: v.pay_timing === 'post' ? 'post' : 'pre',
    };
    let sid = edit ? s.id : null, codes = null;
    if (edit) await DB.update(sp(cls.id, s.id), data);
    else {
      sid = await DB.add(`classes/${cls.id}/students`, { ...data, created: DB.now() });
      codes = await issueCodes(cls.id, sid);
    }
    await DB.set(`${sp(cls.id, sid)}/billing/info`, bill);
    await DB.set(`classes/${cls.id}/private/info`, { studentMemos: { [sid]: v.memo || '' } }, true);
    if (codes) {
      setTimeout(() => modal('학생을 추가했어요 🎉', `<p>앱 주소와 함께 코드를 알려주세요.
        <b>학생 · 학부모</b> 탭 → 구글 로그인 → 코드 입력 순서예요.</p>
        <div class="stats" style="grid-template-columns:1fr 1fr">
          <div class="stat" style="text-align:center"><span>🧑‍🎓 학생 코드 (질문 채팅)</span>
            <b class="code-chip" data-copy="${esc(codes.student)}" style="font-size:20px;margin-top:6px">${esc(codes.student)}</b></div>
          <div class="stat" style="text-align:center"><span>👪 학부모 코드 (수업료 안내)</span>
            <b class="code-chip" data-copy="${esc(codes.parent)}" style="font-size:20px;margin-top:6px">${esc(codes.parent)}</b></div>
        </div><p class="small muted">코드를 누르면 복사돼요. 학생 카드에서도 언제든 다시 볼 수 있어요.</p>`,
        async () => {}, '확인'), 50);
      setTimeout(() => document.querySelectorAll('.modal [data-copy]').forEach(b => b.onclick = () => copyText(b.dataset.copy)), 120);
    } else toast('저장했어요');
    router();
  });
}

// ---- 수업 일정 탭
function tSchedule(el, cls) {
  const upcoming = [];
  if (cls.schedules.length) {
    let d = new Date();
    for (let i = 0; i < 28 && upcoming.length < 8; i++, d = addDays(d, 1)) {
      const iso = isoDate(d);
      cls.schedules.filter(s => s.weekday === pyWeekday(d)).forEach(s => upcoming.push({ iso, s }));
    }
  }
  el.innerHTML = `
    <div class="cards">
      <div class="card">
        <div class="section-title">🔁 매주 반복 일정</div>
        ${cls.schedules.length ? cls.schedules.map(s => `<div class="list-item">
          <span class="badge accent">매주 ${WD[s.weekday]}요일</span><b>${s.start_time} ~ ${s.end_time}</b>
          <span class="spacer"></span><button class="btn sm danger" data-del="${s.id}">삭제</button></div>`).join('')
          : '<div class="empty">등록된 일정이 없어요</div>'}
        <form id="schedForm" style="margin-top:14px;border-top:1px solid var(--line);padding-top:14px">
          <div class="grid2" style="grid-template-columns:1fr 1fr 1fr">
            ${field('요일', `<select name="weekday">${WD.map((w, i) => `<option value="${i}">${w}요일</option>`).join('')}</select>`)}
            ${field('시작', input('start_time', '16:00', 'time', 'required'))}
            ${field('종료', input('end_time', '18:00', 'time', 'required'))}
          </div>
          <div class="err"></div>
          <button class="btn primary">＋ 일정 추가</button>
        </form>
      </div>
      <div class="card">
        <div class="section-title">🗓 다가오는 수업</div>
        ${upcoming.length ? upcoming.map(u => `<div class="list-item"><b>${fmtDate(u.iso)}</b>
          <span class="muted">${u.s.start_time}~${u.s.end_time}</span><span class="spacer"></span>
          <span class="small muted">${relDay(u.iso)}</span></div>`).join('')
          : '<div class="empty">반복 일정을 추가하면 여기에 표시돼요</div>'}
      </div>
    </div>`;
  const form = el.querySelector('#schedForm');
  form.onsubmit = async e => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form).entries());
    try {
      if (!v.start_time || !v.end_time || v.end_time <= v.start_time) throw new Error('종료 시간이 시작 시간보다 늦어야 해요.');
      const next = cls.schedules.concat({ id: rid(), weekday: Number(v.weekday), start_time: v.start_time, end_time: v.end_time });
      await DB.update(`classes/${cls.id}`, { schedules: next });
      router();
    } catch (err) { form.querySelector('.err').textContent = errMsg(err); }
  };
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = act(async () => {
    await DB.update(`classes/${cls.id}`, { schedules: cls.schedules.filter(s => s.id !== b.dataset.del) });
    router();
  }));
}

// ---- 수업·숙제 탭
const RATES = [0, 25, 50, 75, 100];

function tLessons(el, cls) {
  el.innerHTML = `
    <div class="row" style="margin-bottom:14px"><span class="muted small">날짜별로 수업 내용과 숙제를 기록하고, 학생별 숙제 이행률을 체크하세요.</span>
      <span class="spacer"></span><button class="btn primary" id="addLesson">＋ 수업 기록</button></div>
    ${needStudents(cls)}
    ${cls.lessons.length ? `<div class="stack">${cls.lessons.map(l => `
      <div class="card">
        <div class="row"><span class="lesson-date">${fmtDate(l.date, true)}</span>
          <span class="small muted">${relDay(l.date)}</span><span class="spacer"></span>
          <button class="btn sm" data-edit="${l.id}">수정</button>
          <button class="btn sm danger" data-del="${l.id}">삭제</button></div>
        <div class="lesson-block"><h5>📖 수업 내용</h5><div class="box pre">${esc(l.content) || '<span class="muted">-</span>'}</div></div>
        <div class="lesson-block"><h5>✏️ 숙제</h5><div class="box hw pre">${esc(l.homework) || '<span class="muted">숙제 없음</span>'}</div></div>
        ${l.homework && cls.students.length ? `<div class="lesson-block"><h5>✅ 숙제 이행률</h5>
          ${cls.students.filter(s => s.start_date <= l.date).map(s => {
            const c = l.checks[s.id];
            return `<div class="check-row"><span class="nm">${esc(s.name)}</span>
              <div class="rate-btns">${RATES.map(r => `<button data-l="${l.id}" data-s="${s.id}" data-r="${r}"
                class="${c && c.rate === r ? 'on' : ''}">${r}%</button>`).join('')}</div></div>`;
          }).join('')}</div>` : ''}
      </div>`).join('')}</div>` : '<div class="card empty">아직 수업 기록이 없어요</div>'}`;
  el.querySelector('#addLesson').onclick = () => lessonForm(cls);
  el.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => lessonForm(cls, cls.lessons.find(l => l.id === b.dataset.edit)));
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = act(async () => {
    if (!confirm('이 수업 기록을 삭제할까요? (회차 계산에서도 빠져요)')) return;
    await Promise.all(cls.students.map(s => DB.del(`${sp(cls.id, s.id)}/checks/${b.dataset.del}`)));
    await DB.del(`classes/${cls.id}/lessons/${b.dataset.del}`);
    router();
  }));
  el.querySelectorAll('.rate-btns button').forEach(b => b.onclick = act(async () => {
    const on = b.classList.contains('on');
    const path = `${sp(cls.id, b.dataset.s)}/checks/${b.dataset.l}`;
    if (on) await DB.del(path);
    else await DB.set(path, { rate: Number(b.dataset.r) });
    b.parentElement.querySelectorAll('button').forEach(x => x.classList.remove('on'));
    if (!on) b.classList.add('on');
    toast(on ? '체크를 지웠어요' : `숙제 이행률 ${b.dataset.r}% 저장`);
  }));
}

function lessonForm(cls, l) {
  const edit = !!l;
  modal(edit ? '수업 기록 수정' : '수업 기록', `
    ${field('수업 날짜', input('date', edit ? l.date : todayIso(), 'date', 'required'))}
    ${field('수업 내용', `<textarea name="content" placeholder="예: 일차방정식 활용 - 거리·속력 문제 풀이">${esc(edit ? l.content : '')}</textarea>`)}
    ${field('숙제 내용', `<textarea name="homework" placeholder="예: 쎈 p.52~55 / 오답노트 정리">${esc(edit ? l.homework : '')}</textarea>`)}
    <p class="small muted">수업 기록 1개가 1회차로 계산돼요. 수업료 주기도 이 기록 수로 계산해요.</p>
  `, async v => {
    const data = { date: need(v.date, '날짜'), content: v.content || '', homework: v.homework || '' };
    if (edit) await DB.update(`classes/${cls.id}/lessons/${l.id}`, data);
    else await DB.add(`classes/${cls.id}/lessons`, { ...data, created: DB.now() });
    router();
  });
}

// ---- 진도 탭
function tProgress(el, cls) {
  el.innerHTML = `
    <div class="row" style="margin-bottom:14px"><span class="muted small">학생별 진도 현황을 메모해 두면 학생·학부모 화면에도 보여요.</span>
      <span class="spacer"></span>${cls.students.length ? '<button class="btn primary" id="addProg">＋ 진도 메모</button>' : ''}</div>
    ${needStudents(cls)}
    <div class="cards">${cls.students.map(s => {
      const latest = s.progress[0];
      return `<div class="card">
        <div class="row"><h3>${esc(s.name)}</h3><span class="spacer"></span>
          <button class="btn sm" data-add="${s.id}">＋ 메모</button></div>
        ${latest ? `<div style="margin:10px 0 4px" class="row"><b>${esc(latest.unit)}</b><span class="spacer"></span><b>${latest.percent}%</b></div>
          <div class="bar"><i style="width:${latest.percent}%"></i></div>` : ''}
        <div style="margin-top:10px">${s.progress.length ? s.progress.map(p => `<div class="list-item" style="align-items:flex-start">
          <div style="flex:1"><div class="row"><b>${esc(p.unit)}</b><span class="badge accent">${p.percent}%</span></div>
          <div class="small muted">${fmtDate(p.date)}</div>
          ${p.memo ? `<div class="small pre" style="margin-top:4px">${esc(p.memo)}</div>` : ''}</div>
          <button class="btn sm ghost danger" data-del="${s.id}|${p.id}">✕</button></div>`).join('')
          : '<div class="empty">진도 메모가 없어요</div>'}</div>
      </div>`;
    }).join('')}</div>`;
  const ap = el.querySelector('#addProg'); if (ap) ap.onclick = () => progressForm(cls);
  el.querySelectorAll('[data-add]').forEach(b => b.onclick = () => progressForm(cls, b.dataset.add));
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = act(async () => {
    if (!confirm('이 진도 메모를 삭제할까요?')) return;
    const [sid, pid] = b.dataset.del.split('|');
    await DB.del(`${sp(cls.id, sid)}/progress/${pid}`); router();
  }));
}

function progressForm(cls, sid) {
  const s0 = sid ? findS(cls, sid) : null;
  const prev = (s0 && s0.progress[0]) || {};
  modal('진도 메모', `
    ${field('학생', `<select name="student_id">${cls.students.map(s =>
      `<option value="${s.id}" ${s.id === sid ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`)}
    ${field('날짜', input('date', todayIso(), 'date', 'required'))}
    ${field('단원 / 교재 위치', input('unit', prev.unit || '', 'text', 'required placeholder="예: 2단원 일차방정식 / 쎈 B단계"'))}
    ${field('진도율 (%)', input('percent', prev.percent || 0, 'number', 'min="0" max="100" required'))}
    ${field('메모', '<textarea name="memo" placeholder="이해도, 보완할 점 등"></textarea>')}
  `, async v => {
    await DB.add(`${sp(cls.id, v.student_id)}/progress`, {
      date: need(v.date, '날짜'), unit: need(v.unit, '단원'), percent: num(v.percent, '진도율', 0, 100),
      memo: v.memo || '', created: DB.now(),
    });
    router();
  });
}

// ---- 시험 분석 탭 (채점은 선생님이, 리포트 초안은 AI가)
const REPORT_PARTS = [['summary', '📋 총평'], ['strengths', '👍 잘한 점'], ['weaknesses', '🔍 보완할 점'],
  ['mistakes', '❌ 틀린 문항 분석'], ['plan', '🎯 앞으로의 학습']];
const byExamDate = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : byCreated(b, a));
const MAX_EXAM_FILES = 6, MAX_EXAM_CHARS = 6000000;

const reportBody = r => REPORT_PARTS.filter(([k]) => r[k]).map(([k, label]) =>
  `<div class="lesson-block"><h5>${label}</h5><div class="box pre">${esc(r[k])}</div></div>`).join('');

async function tReports(el, cls, sub, myNav) {
  if (!cls.students.length) { el.innerHTML = needStudents(cls); return; }
  el.innerHTML = '<div class="empty">불러오는 중…</div>';
  let all;
  try {
    all = (await Promise.all(cls.students.map(async s =>
      (await DB.list(`${sp(cls.id, s.id)}/reports`)).map(r => ({ ...r, sid: s.id, sname: s.name }))))).flat().sort(byExamDate);
  } catch (e) { console.error(e); el.innerHTML = `<div class="card empty">${esc(errMsg(e))}</div>`; return; }
  if (myNav !== navCounter) return;
  el.innerHTML = `
    <div class="row" style="margin-bottom:14px"><span class="muted small">AI가 쓴 분석 리포트를 붙여넣으면 항목별로 나눠 저장해요. 확인하고 <b>공개</b>해야 학생·학부모에게 보여요.</span>
      <span class="spacer"></span><button class="btn primary" id="addRep">＋ 시험 분석</button></div>
    ${all.length ? `<div class="stack">${all.map(r => `<div class="card">
      <div class="row"><h3>${esc(r.sname)}</h3><b>${esc(r.title)}</b>${r.score ? `<span class="badge accent">${esc(r.score)}</span>` : ''}
        <span class="badge ${r.published ? 'ok' : 'warn'}">${r.published ? '공개됨' : '초안 · 나만 보여요'}</span>
        <span class="spacer"></span><span class="small muted">${fmtDate(r.date, true)}</span></div>
      ${!r.published && r.checks ? `<div class="lesson-block"><h5>⚠️ 공개 전에 확인해 주세요 (선생님만 보여요)</h5><div class="box hw pre">${esc(r.checks)}</div></div>` : ''}
      ${reportBody(r)}
      <div class="row" style="margin-top:12px">
        <button class="btn sm ${r.published ? '' : 'primary'}" data-pub="${r.sid}|${r.id}">${r.published ? '공개 취소' : '학생·학부모에게 공개'}</button>
        <button class="btn sm" data-edit="${r.sid}|${r.id}">수정</button><span class="spacer"></span>
        <button class="btn sm danger" data-del="${r.sid}|${r.id}">삭제</button></div>
    </div>`).join('')}</div>` : '<div class="card empty">아직 시험 분석이 없어요</div>'}`;
  const find = key => { const [sid, id] = key.split('|'); return all.find(r => r.sid === sid && r.id === id); };
  const path = r => `${sp(cls.id, r.sid)}/reports/${r.id}`;
  el.querySelector('#addRep').onclick = () => (window.AI_REPORT_URL ? examForm : pasteForm)(cls);
  el.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => reportForm(find(b.dataset.edit), path));
  el.querySelectorAll('[data-pub]').forEach(b => b.onclick = act(async () => {
    const r = find(b.dataset.pub);
    if (!r.published && !confirm(`${r.sname} 학생과 학부모에게 이 리포트를 공개할까요?`)) return;
    // 확인 사항(checks)은 선생님용이라 공개할 때 지워요
    await DB.update(path(r), r.published ? { published: false } : { published: true, checks: '' });
    toast(r.published ? '공개를 취소했어요' : '공개했어요'); router();
  }));
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = act(async () => {
    if (!confirm('이 시험 분석을 삭제할까요? 되돌릴 수 없어요.')) return;
    await DB.del(path(find(b.dataset.del))); router();
  }));
}

function reportForm(r, path) {
  modal(`${r.sname} · 리포트 수정`, `
    ${field('시험 이름', input('title', r.title, 'text', 'required'))}
    ${field('점수', input('score', r.score))}
    ${REPORT_PARTS.map(([k, label]) => field(label, `<textarea name="${k}" rows="5">${esc(r[k])}</textarea>`)).join('')}
  `, async v => {
    const data = { title: need(v.title, '시험 이름'), score: v.score || '' };
    REPORT_PARTS.forEach(([k]) => { data[k] = v[k] || ''; });
    await DB.update(path(r), data);
    toast('저장했어요'); router();
  });
}

// 무료 방식: 선생님이 쓰는 AI 채팅에 부탁할 문장을 복사하고, 받은 답을 붙여넣어요
const PASTE_HEADS = [['summary', '총평', '시험 결과 총평 2~4문장'], ['strengths', '잘한 점', '단원이나 유형과 근거가 되는 문항 번호. 한 줄에 하나씩'],
  ['weaknesses', '보완할 점', '보완할 단원이나 유형과 이유. 한 줄에 하나씩'], ['mistakes', '틀린 문항 분석', '"문항 번호: 단원 - 틀린 이유" 형식. 한 줄에 하나씩'],
  ['plan', '앞으로의 학습', '구체적인 학습 방법 2~4가지. 한 줄에 하나씩'],
  ['checks', '선생님 확인', '읽기 어려웠던 문항, 채점과 풀이가 어긋나 보이는 문항. 없으면 "없음"']];

function buildPrompt(v, subject) {
  const info = [['과목', subject], ['시험 이름', v.title], ['점수', v.score], ['틀린 문항 번호', v.wrong], ['선생님 메모', v.note]]
    .filter(x => x[1]).map(([k, t]) => `${k}: ${t}`).join('\n');
  return `함께 올린 사진은 과외 선생님인 제가 이미 채점한 학생의 시험지예요. 학생과 학부모가 읽을 분석 리포트를 한국어로 써 주세요.

${info}

- 채점과 점수는 제가 한 것을 그대로 따르고 다시 채점하지 마세요. 채점이 이상해 보이면 [선생님 확인]에만 적어 주세요.
- 시험지에서 실제로 보이는 내용만 근거로 쓰고, 틀린 이유를 알 수 없으면 추측하지 말고 [선생님 확인]에 적어 주세요.
- 이름, 학교 같은 개인정보는 쓰지 말고 "학생"이라고 불러 주세요.
- 학부모도 이해할 수 있는 쉬운 존댓말로 쓰고, 못한 점은 나아지는 방법과 함께 써 주세요.
- 인사말이나 맺음말 없이, 아래 제목을 대괄호까지 그대로 써서 이 순서로만 답해 주세요.

${PASTE_HEADS.map(([, h, d]) => `[${h}]\n(${d})`).join('\n\n')}`;
}

// 붙여넣은 글을 제목별로 나눔. AI가 제목을 **굵게**나 ## 로 꾸며도 알아봐요
function parseReport(text) {
  const out = {}; let cur = null;
  for (const raw of String(text).replace(/\r/g, '').split('\n')) {
    const bare = raw.replace(/[\s#*[\]:：]/g, '');
    const head = PASTE_HEADS.find(([, h]) => h.replace(/\s/g, '') === bare);
    if (head) { cur = head[0]; out[cur] = out[cur] || ''; continue; }
    if (cur) out[cur] += raw.replace(/\*\*/g, '').replace(/^\s*[-*•]\s+/, '') + '\n';
  }
  for (const k in out) out[k] = out[k].replace(/^\s*(-{3,}|```)\s*$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  if (/^["'(]?없(음|어요|습니다)["')]?\.?$/.test(out.checks || '')) out.checks = '';
  return PASTE_HEADS.some(([k]) => k !== 'checks' && out[k]) ? out : null;
}

function pasteForm(cls) {
  // 휴대폰에서 AI 앱에 다녀오는 동안 화면이 새로고침돼도 적은 내용이 남게 잠깐 저장해요
  const KEY = 'tn_exam_' + cls.id;
  let d = {}; try { d = JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch (e) { /* 저장된 내용 없음 */ }
  modal('시험 분석', `
    ${field('학생', `<select name="student_id">${cls.students.map(s =>
      `<option value="${s.id}" ${s.id === d.student_id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`)}
    ${field('시험 이름', input('title', d.title || '', 'text', 'required maxlength="200" placeholder="예: 2학기 기말고사"'))}
    <div class="grid2">
      ${field('시험 날짜', input('date', d.date || todayIso(), 'date', 'required'))}
      ${field('점수', input('score', d.score || '', 'text', 'maxlength="50" placeholder="예: 84점"'))}
    </div>
    ${field('틀린 문항 번호', input('wrong', d.wrong || '', 'text', 'maxlength="300" placeholder="예: 7, 12, 서술형 2"'))}
    ${field('AI에게 알려줄 점 (선택)', `<textarea name="note" maxlength="1000" placeholder="예: 시간이 부족해서 뒤쪽 문제를 못 풀었어요">${esc(d.note || '')}</textarea>`)}
    <p class="small" style="margin-bottom:6px"><b>1.</b> 아래 버튼으로 문장을 복사해요.</p>
    <button type="button" class="btn block" id="copyPrompt">📋 AI에게 보낼 문장 복사</button>
    <p class="small" style="margin:10px 0"><b>2.</b> 쓰고 있는 AI 채팅에 붙여넣고, 채점한 시험지 사진을 함께 보내요. <b>이름·학교는 가려 주세요.</b></p>
    ${field('3. AI의 답을 전부 복사해서 여기에 붙여넣어요', `<textarea name="answer" rows="7" required placeholder="[총평]&#10;…">${esc(d.answer || '')}</textarea>`)}
  `, async v => {
    const data = { title: need(v.title, '시험 이름'), score: v.score || '', date: need(v.date, '날짜'), published: false, created: DB.now() };
    const answer = need(v.answer, 'AI의 답'), parts = parseReport(answer);
    [...REPORT_PARTS.map(p => p[0]), 'checks'].forEach(k => { data[k] = (parts && parts[k]) || ''; });
    if (!parts) data.summary = answer; // 제목이 없으면 통째로 총평에 넣어요
    await DB.add(`${sp(cls.id, v.student_id)}/reports`, data);
    sessionStorage.removeItem(KEY);
    toast(parts ? '초안을 저장했어요. 내용을 확인해 주세요.' : '제목을 찾지 못해 총평에 모두 넣었어요. 수정에서 나눠 주세요.');
    router();
  }, '초안 저장');
  const btn = document.querySelector('#copyPrompt'), form = btn.closest('form');
  const vals = () => Object.fromEntries(new FormData(form).entries());
  form.addEventListener('input', () => sessionStorage.setItem(KEY, JSON.stringify(vals())));
  btn.onclick = async () => {
    const v = vals();
    if (!v.title.trim()) { form.elements.title.focus(); return toast('시험 이름을 먼저 적어 주세요.'); }
    const t = buildPrompt(v, cls.subject);
    try { await navigator.clipboard.writeText(t); toast('복사했어요. AI 채팅에 붙여넣어 주세요.'); }
    catch (e) { prompt('아래 문장을 복사해 주세요', t); }
  };
}

// 자동 방식: AI_REPORT_URL을 채웠을 때만 써요 (README 3번)
function examForm(cls) {
  modal('시험 분석', `
    ${field('학생', `<select name="student_id">${cls.students.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>`)}
    ${field('시험 이름', input('title', '', 'text', 'required maxlength="200" placeholder="예: 2학기 기말고사"'))}
    <div class="grid2">
      ${field('시험 날짜', input('date', todayIso(), 'date', 'required'))}
      ${field('점수', input('score', '', 'text', 'maxlength="50" placeholder="예: 84점"'))}
    </div>
    ${field('틀린 문항 번호 (적으면 더 정확해요)', input('wrong', '', 'text', 'maxlength="300" placeholder="예: 7, 12, 서술형 2"'))}
    ${field(`채점한 시험지 (사진 또는 PDF, 최대 ${MAX_EXAM_FILES}개)`, '<input type="file" name="files" accept="image/*,application/pdf" multiple required>')}
    ${field('AI에게 알려줄 점 (선택)', '<textarea name="note" maxlength="1000" placeholder="예: 시간이 부족해서 뒤쪽 문제를 못 풀었어요"></textarea>')}
    <p class="small muted">시험지는 외부 AI(Claude)로 보내져요. <b>이름·학교가 보이면 가리고</b> 찍어 주세요. ClassFlow에는 시험지 파일이 저장되지 않아요.</p>
    <p class="small" id="examStatus" role="status"></p>
  `, async v => {
    const box = document.querySelector('#examStatus'), hash = location.hash;
    const say = t => { box.textContent = t; };
    try {
      say('시험지를 준비하는 중…');
      const files = await readExamFiles([...box.closest('form').querySelector('[type=file]').files]);
      say('AI가 분석하는 중이에요. 1~2분쯤 걸릴 수 있어요. 이 화면을 닫지 마세요.');
      const meta = { title: need(v.title, '시험 이름'), score: v.score || '' };
      const out = await requestReport({ ...meta, subject: cls.subject || '', wrong: v.wrong || '', note: v.note || '', files });
      const data = { ...meta, date: need(v.date, '날짜'), published: false, created: DB.now(), checks: String(out.checks || '') };
      REPORT_PARTS.forEach(([k]) => { data[k] = String(out[k] || ''); });
      await DB.add(`${sp(cls.id, v.student_id)}/reports`, data);
      toast('초안을 만들었어요. 내용을 확인해 주세요.');
      if (location.hash === hash) router();
    } finally { say(''); }
  }, '분석 시작');
}

// 사진은 글씨가 보일 만큼만 줄이고, PDF는 그대로 보내요
async function readExamFiles(list) {
  if (!list.length) throw new Error('시험지를 골라 주세요.');
  if (list.length > MAX_EXAM_FILES) throw new Error(`시험지는 최대 ${MAX_EXAM_FILES}개까지 올릴 수 있어요.`);
  const b64 = blob => new Promise((ok, no) => {
    const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(blob);
  });
  const out = [];
  for (const f of list) {
    if (f.type === 'application/pdf') { out.push({ type: f.type, data: await b64(f) }); continue; }
    let img;
    try { img = await createImageBitmap(f); }
    catch (e) { throw new Error(`'${f.name}' 파일을 열 수 없어요. JPG나 PNG 사진으로 올려 주세요.`); }
    const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(img, 0, 0, cv.width, cv.height);
    out.push({ type: 'image/jpeg', data: await b64(await new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.8))) });
  }
  if (out.reduce((n, f) => n + f.data.length, 0) > MAX_EXAM_CHARS) throw new Error('파일이 너무 커요. 장수를 줄이거나 PDF 대신 사진으로 올려 주세요.');
  return out;
}

async function requestReport(body) {
  if (AUTH.mockReport) return AUTH.mockReport(body);
  let res;
  try {
    res = await fetch(window.AI_REPORT_URL, {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await AUTH.token() },
    });
  } catch (e) { console.error(e); throw new Error('AI 서버에 연결하지 못했어요. 인터넷과 AI 서버 주소를 확인해 주세요.'); }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `AI 서버 오류 (${res.status})`);
  return readReportStream(res.body);
}

// AI의 답은 조각조각 와요. 모두 모은 뒤 정상적으로 끝났을 때만 써요.
async function readReportStream(stream) {
  const reader = stream.getReader(), dec = new TextDecoder();
  let buf = '', out = '', stop = null;
  for (;;) {
    const { done, value } = await reader.read();
    buf += done ? dec.decode() : dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = done ? '' : lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const ev = JSON.parse(line.slice(5));
      if (ev.type === 'error') throw new Error('AI 분석이 중간에 끊겼어요. 다시 시도해 주세요.');
      if (ev.type === 'content_block_start' && ev.content_block.type === 'fallback') out = ''; // 다른 모델이 이어받으면 처음부터
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') out += ev.delta.text;
      if (ev.type === 'message_delta' && ev.delta.stop_reason) stop = ev.delta.stop_reason;
    }
    if (done) break;
  }
  if (stop === 'refusal') throw new Error('AI가 이 시험지는 분석할 수 없다고 했어요. 다른 사진으로 시도해 주세요.');
  if (stop === 'max_tokens') throw new Error('시험지가 너무 길어요. 나눠서 올려 주세요.');
  if (stop !== 'end_turn') throw new Error('AI 분석이 끝까지 되지 않았어요. 다시 시도해 주세요.');
  try { return JSON.parse(out); } catch (e) { throw new Error('AI 답변을 읽지 못했어요. 다시 시도해 주세요.'); }
}

// ---- 수업료 탭
function tPay(el, cls) {
  el.innerHTML = `${needStudents(cls)}<div class="stack">${cls.students.map(s => {
    const st = s.stats;
    return `<div class="card">
      <div class="row"><h3>${esc(s.name)}</h3>
        <span class="badge accent">${st.pay_every}회마다 ${won(s.pay_amount)} · ${s.pay_timing === 'post' ? '후불' : '선불'}</span>
        ${st.overdue ? `<span class="badge warn">미입금 ${st.overdue}건</span>` : ''}
        <span class="spacer"></span><button class="btn sm" data-set="${s.id}">결제 설정</button></div>
      <div class="small muted" style="margin:4px 0 8px">누적 ${st.done}회 수업 · 현재 ${st.current_cycle}번째 주기 (${st.in_cycle}/${st.pay_every}회 진행)</div>
      <div class="tbl-wrap"><table class="tbl">
        <tr><th>결제</th><th>대상 수업</th><th>입금 예정일</th><th>금액</th><th>상태</th><th></th></tr>
        ${st.cycles.map(c => `<tr>
          <td><b>${c.cycle}번째</b></td>
          <td class="small">${c.from_lesson}~${c.to_lesson}회차</td>
          <td>${c.due_date ? fmtDate(c.due_date) : '<span class="muted">일정 미정</span>'}
            <div class="small muted">${c.due_lesson}회차 수업일</div></td>
          <td>${won(c.payment ? c.payment.amount : c.amount)}</td>
          <td>${payBadge(c.status)}${c.payment ? `<div class="small muted">${fmtDate(c.payment.paid_date)}</div>` : ''}</td>
          <td style="text-align:right">${c.payment
            ? `<button class="btn sm ghost" data-undo="${s.id}|${c.cycle}">취소</button>`
            : `<button class="btn sm primary" data-pay="${s.id}|${c.cycle}">입금 확인</button>`}</td>
        </tr>`).join('')}
      </table></div></div>`;
  }).join('')}</div>`;
  el.querySelectorAll('[data-set]').forEach(b => b.onclick = () => studentForm(cls, findS(cls, b.dataset.set)));
  el.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => {
    const [sid, cycle] = b.dataset.pay.split('|');
    const s = findS(cls, sid);
    modal(`${s.name} · ${cycle}번째 수업료 입금 확인`, `
      ${field('입금일', input('paid_date', todayIso(), 'date', 'required'))}
      ${field('금액 (원)', input('amount', s.pay_amount, 'number', 'min="0" required'))}
    `, async v => {
      await DB.set(`${sp(cls.id, sid)}/payments/${cycle}`, {
        cycle: Number(cycle), amount: num(v.amount, '금액', 0), paid_date: need(v.paid_date, '입금일'),
      });
      router();
    }, '입금 완료로 표시');
  });
  el.querySelectorAll('[data-undo]').forEach(b => b.onclick = act(async () => {
    if (!confirm('입금 완료 표시를 취소할까요?')) return;
    const [sid, cycle] = b.dataset.undo.split('|');
    await DB.del(`${sp(cls.id, sid)}/payments/${cycle}`); router();
  }));
}

// ---- 채팅 탭 (선생님)
function tChat(el, cls, sid, myNav) {
  if (!cls.students.length) { el.innerHTML = needStudents(cls); return; }
  const cur = findS(cls, sid) || cls.students[0];
  el.innerHTML = `<div class="chat-layout">
    <div class="chat-people">${cls.students.map(s => `<a class="${s.id === cur.id ? 'on' : ''}" href="#/class/${cls.id}/chat/${s.id}">
      🧑‍🎓 ${esc(s.name)} ${s.unread && s.id !== cur.id ? '<span class="dot">N</span>' : ''}</a>`).join('')}</div>
    <div class="chat" id="chat"></div></div>`;
  mountChat(el.querySelector('#chat'), cls.id, cur.id, 'teacher', cls.lessons, myNav);
}

// ------------------------------------------------------------ 채팅 공통 (실시간)
function mountChat(box, cid, sid, myRole, lessons, myNav) {
  const isTeacher = myRole === 'teacher';
  const hwLessons = lessons.filter(l => l.homework);
  box.innerHTML = `<div class="chat-msgs"><div class="empty">불러오는 중…</div></div>
    <form class="chat-form">
      ${hwLessons.length ? `<select name="lesson_id"><option value="">📌 숙제 선택 (선택사항)</option>
        ${hwLessons.slice(0, 20).map(l => `<option value="${l.id}">${fmtDate(l.date)} 숙제 · ${esc(l.homework.slice(0, 30))}</option>`).join('')}</select>` : ''}
      <div class="row"><textarea name="text" placeholder="${isTeacher ? '메시지 입력' : '숙제하다 궁금한 점을 물어보세요'}" maxlength="2000"></textarea>
      <button class="btn primary">전송</button></div>
    </form>`;
  const list = box.querySelector('.chat-msgs');
  const form = box.querySelector('form');
  const ta = form.querySelector('textarea');
  const base = sp(cid, sid);
  const mine = m => isTeacher ? m.sender === 'teacher' : m.sender !== 'teacher';
  const markRead = () => DB.set(`${base}/chat/meta`, isTeacher ? { teacherReadAt: DB.now() } : { memberReadAt: DB.now() }, true)
    .catch(e => console.error(e));

  const unsub = DB.watch(`${base}/messages`, 'created', msgs => {
    if (myNav !== navCounter) return;
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    list.innerHTML = msgs.length ? msgs.map(m => `<div class="msg${mine(m) ? ' mine' : ''}">
      <span class="who">${senderName(m.sender)}${m.name ? ' · ' + esc(m.name) : ''}</span>
      ${m.lessonDate ? `<span class="ref">📌 ${fmtDate(m.lessonDate)} 숙제${m.lessonHomework ? ' · ' + esc(m.lessonHomework.slice(0, 40)) : ''}</span>` : ''}
      <div class="bubble">${esc(m.text)}</div><span class="time">${fmtTime(tsMs(m.created))}</span></div>`).join('')
      : '<div class="empty">아직 대화가 없어요. 첫 메시지를 보내 보세요!</div>';
    if (nearBottom || !list.dataset.loaded) list.scrollTop = list.scrollHeight;
    list.dataset.loaded = '1';
    markRead();
  });
  chatUnsub = unsub;

  form.onsubmit = async e => {
    e.preventDefault();
    const text = ta.value.trim();
    if (!text) return;
    const sel = form.querySelector('select');
    const lesson = sel && sel.value ? lessons.find(l => l.id === sel.value) : null;
    const sender = isTeacher ? 'teacher' : myRole;
    ta.value = ''; if (sel) sel.value = '';
    try {
      await DB.add(`${base}/messages`, {
        sender, uid: USER.uid, name: USER.displayName || '', text: text.slice(0, 2000),
        lessonId: lesson ? lesson.id : null, lessonDate: lesson ? lesson.date : null,
        lessonHomework: lesson ? lesson.homework.slice(0, 200) : null, created: DB.now(),
      });
      await DB.set(`${base}/chat/meta`, { lastMsgAt: DB.now(), lastSender: sender }, true);
      list.scrollTop = list.scrollHeight;
    } catch (err) { ta.value = text; toast(errMsg(err)); }
  };
  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });
}

// ------------------------------------------------------------ 학생 · 학부모 화면
// 학생: 수업료 X · 질문 채팅 O / 학부모: 수업료 O · 채팅 X
const S_TABS_ALL = [['home', '🏠', '홈'], ['lessons', '📝', '수업·숙제'], ['progress', '📈', '진도'], ['reports', '📊', '시험'], ['pay', '💰', '수업료'], ['chat', '💬', '질문하기']];
const tabsFor = role => S_TABS_ALL.filter(([k]) => role === 'parent' ? k !== 'chat' : k !== 'pay');

async function renderStudent(parts, myNav) {
  const links = await DB.list(`users/${USER.uid}/links`);
  if (myNav !== navCounter) return;
  if (!links.length || parts[0] === 'join') return renderJoin(links);
  let link = links.find(l => l.id === localStorage.getItem('tn_link')) || links[0];
  localStorage.setItem('tn_link', link.id);

  let o;
  try { o = await loadStudentOverview(link); }
  catch (e) {
    // 선생님이 코드를 재발급했거나 학생을 삭제한 경우
    if (/permission-denied/.test(e.code || '') || /연결/.test(e.message)) {
      await DB.del(`users/${USER.uid}/links/${link.id}`).catch(() => {});
      localStorage.removeItem('tn_link');
      toast('선생님이 연결을 해제했어요. 새 접속 코드를 입력해 주세요.');
      return renderStudent(['join'], myNav);
    }
    throw e;
  }
  if (myNav !== navCounter) return;
  const S_TABS = tabsFor(link.role);
  const tab = S_TABS.some(t => t[0] === parts[0]) ? parts[0] : 'home';
  const roleName = link.role === 'parent' ? '학부모' : '학생';
  $app.innerHTML = `
    <div class="topbar"><span class="title" onclick="go('#/')">📒 ClassFlow</span>
      <span class="badge blue">${roleName}</span><span class="spacer"></span>
      ${links.length > 1 ? `<select class="link-switch" id="linkSel">${links.map(l =>
        `<option value="${l.id}" ${l.id === link.id ? 'selected' : ''}>${esc(l.studentName)} · ${esc(l.className)}</option>`).join('')}</select>`
        : `<span class="who">${esc(o.student.name)}${link.role === 'parent' ? ' 학부모님' : ''}</span>`}
      <a class="btn sm ghost" href="#/join" title="다른 학생 코드 추가">＋</a>
      <button class="btn sm ghost" id="logoutBtn">로그아웃</button></div>
    <div class="s-wrap" id="sMain"></div>
    <nav class="bottom-nav"><div class="inner" style="grid-template-columns:repeat(${S_TABS.length},1fr)">${S_TABS.map(([k, ic, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/${k}">
      <span class="ic">${ic}</span>${l}${k === 'chat' && o.unread && tab !== 'chat' ? '<span class="dot">N</span>' : ''}</a>`).join('')}</div></nav>`;
  $app.querySelector('#logoutBtn').onclick = act(logout);
  const ls = $app.querySelector('#linkSel');
  if (ls) ls.onchange = () => { localStorage.setItem('tn_link', ls.value); go('#/home'); };
  const el = $app.querySelector('#sMain');
  ({ home: sHome, lessons: sLessons, progress: sProgress, reports: sReports, pay: sPay, chat: sChat })[tab](el, o, link, myNav);
}

async function loadStudentOverview(link) {
  const cid = link.classId, sid = link.studentId, base = sp(cid, sid);
  const [c, s] = await Promise.all([DB.get(`classes/${cid}`), DB.get(base)]);
  if (!c || !s) throw new Error('연결된 학생 정보를 찾을 수 없어요.');
  const parent = link.role === 'parent';
  // 역할마다 볼 수 있는 데이터만 불러와요 (보안 규칙도 같은 기준으로 막아요)
  const [lessons, checks, progress, pays, bill, meta, reports] = await Promise.all([
    DB.list(`classes/${cid}/lessons`), DB.list(`${base}/checks`), DB.list(`${base}/progress`),
    parent ? DB.list(`${base}/payments`) : [], parent ? DB.get(`${base}/billing/info`) : null,
    parent ? null : DB.get(`${base}/chat/meta`),
    DB.list(`${base}/reports`, { where: ['published', '==', true] }).catch(e => { console.error(e); return []; })]);
  const billing = billingOf(bill, s);
  const schedules = (c.schedules || []).slice().sort((a, b) => a.weekday - b.weekday || (a.start_time > b.start_time ? 1 : -1));
  const chk = {}; checks.forEach(x => { chk[x.id] = x; });
  const mine = lessons.filter(l => l.date >= s.start_date)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : byCreated(b, a)));
  mine.forEach(l => { l.check = chk[l.id] ? { rate: chk[l.id].rate } : null; });
  return {
    student: s, class: c, cid, teacher_name: c.teacherName || '', schedules, lessons: mine,
    progress: progress.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : byCreated(b, a))),
    reports: reports.sort(byExamDate), billing, stats: computeStats(s, billing, lessons, schedules, pays, checks), unread: memberUnread(meta),
  };
}

function renderJoin(links) {
  $app.innerHTML = `
  <div class="login-wrap"><div class="login-box">
    <div class="brand"><div class="logo">🔗</div><h1>선생님과 연결하기</h1>
      <p>${esc(USER.displayName || '')}님, 선생님께 받은 접속 코드를 입력해 주세요</p></div>
    <form class="card" id="joinForm">
      ${field('접속 코드', input('code', '', 'text', 'class="code-input" maxlength="6" placeholder="ABC123" autocomplete="off" autocapitalize="characters" required'))}
      <p class="small muted" style="margin:-4px 0 8px">학생은 <b>학생 코드</b>, 학부모님은 <b>학부모 코드</b>를 입력해 주세요.</p>
      <div class="err"></div>
      <button class="btn primary block">연결하기</button>
      <div class="row" style="margin-top:12px;justify-content:center">
        ${links.length ? '<a class="btn sm ghost" href="#/home">← 돌아가기</a>' : ''}
        <button type="button" class="btn sm ghost" id="lo">다른 계정으로 로그인</button>
        <button type="button" class="btn sm ghost" id="toT">선생님이신가요?</button>
      </div>
    </form>
  </div></div>`;
  $app.querySelector('#lo').onclick = act(logout);
  $app.querySelector('#toT').onclick = () => { mode.set('teacher'); go('#/'); };
  const form = $app.querySelector('#joinForm');
  form.onsubmit = async e => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form).entries());
    const btn = form.querySelector('button.primary'); btn.disabled = true;
    try {
      const code = (v.code || '').toUpperCase().replace(/\s/g, '');
      const ref = code.length === 6 ? await DB.get(`codes/${code}`) : null;
      if (!ref) throw new Error('접속 코드가 맞지 않아요. 선생님께 받은 코드를 확인해 주세요.');
      const role = ref.role === 'parent' ? 'parent' : 'student'; // 역할은 코드가 정해요
      await DB.set(`classes/${ref.classId}/members/${USER.uid}`, {
        uid: USER.uid, studentId: ref.studentId, role, code, name: USER.displayName || '', joined: DB.now(),
      });
      const [c, s] = await Promise.all([DB.get(`classes/${ref.classId}`), DB.get(sp(ref.classId, ref.studentId))]);
      const id = `${ref.classId}_${ref.studentId}`;
      await DB.set(`users/${USER.uid}/links/${id}`, {
        classId: ref.classId, studentId: ref.studentId, role,
        studentName: s ? s.name : '', className: c ? c.name : '',
      });
      localStorage.setItem('tn_link', id);
      toast('연결됐어요!');
      go('#/home');
    } catch (err) { console.error(err); form.querySelector('.err').textContent = errMsg(err); btn.disabled = false; }
  };
}

function sHome(el, o, link) {
  const st = o.stats, nd = st.next_due;
  const next = st.next_lessons[0];
  const lastHw = o.lessons.find(l => l.homework);
  const latestP = o.progress[0];
  el.innerHTML = `
    <div class="hello"><h2>${link.role === 'parent' ? `${esc(o.student.name)} 학부모님, 안녕하세요` : `${esc(o.student.name)}님, 안녕하세요 👋`}</h2>
      <div class="muted">${esc(o.class.name)} · ${esc(o.teacher_name)} 선생님</div></div>
    <div class="stack">
      <div class="card hero">
        <div class="muted small">다음 수업</div>
        ${next ? `<h2 style="margin:4px 0">${fmtDate(next)} <span style="font-size:15px">${relDay(next)}</span></h2>
          <div>${timesFor(next, o.schedules)}</div>` : '<h3 style="margin-top:4px">예정된 수업이 없어요</h3>'}
        <div class="small muted" style="margin-top:8px">${o.schedules.map(s => `매주 ${WD[s.weekday]} ${s.start_time}~${s.end_time}`).join(' · ')}</div>
      </div>
      <div class="stats" style="margin:0">
        <div class="card stat"><b>${st.done}회</b><span>누적 수업</span></div>
        <div class="card stat"><b>${st.hw_avg == null ? '-' : st.hw_avg + '%'}</b><span>숙제 이행률</span></div>
        <div class="card stat"><b>${latestP ? latestP.percent + '%' : '-'}</b><span>진도</span></div>
      </div>
      ${lastHw ? `<div class="card"><div class="row"><b>✏️ 최근 숙제</b><span class="muted small">${fmtDate(lastHw.date)} 수업</span>
          <span class="spacer"></span>${lastHw.check ? rateBadge(lastHw.check.rate) : ''}</div>
        <div class="lesson-block"><div class="box hw pre">${esc(lastHw.homework)}</div></div>
        ${link.role === 'parent' ? '' : '<div style="margin-top:10px"><a class="btn sm" href="#/chat">💬 이 숙제 질문하기</a></div>'}</div>` : ''}
      ${nd && link.role === 'parent' ? `<a class="card" href="#/pay" style="display:block">
        <div class="row"><b>💰 다음 수업료</b><span class="spacer"></span>${payBadge(nd.status)}</div>
        <div style="margin-top:6px"><b style="font-size:18px">${won(nd.amount)}</b>
          <span class="muted"> · ${nd.due_date ? fmtDate(nd.due_date) + ' (' + relDay(nd.due_date) + ')' : '일정 미정'}</span></div>
        <div class="small muted">${nd.from_lesson}~${nd.to_lesson}회차 수업료 · 현재 ${st.in_cycle}/${st.pay_every}회 진행</div></a>` : ''}
      ${latestP ? `<a class="card" href="#/progress" style="display:block">
        <div class="row"><b>📈 진도</b><span class="spacer"></span><span class="small muted">${fmtDate(latestP.date)}</span></div>
        <div class="row" style="margin:6px 0"><span>${esc(latestP.unit)}</span><span class="spacer"></span><b>${latestP.percent}%</b></div>
        <div class="bar"><i style="width:${latestP.percent}%"></i></div></a>` : ''}
    </div>`;
}

function sLessons(el, o) {
  el.innerHTML = `<div class="section-title">📝 수업 내용 · 숙제</div>
    ${o.lessons.length ? `<div class="stack">${o.lessons.map(l => `<div class="card">
      <div class="row"><span class="lesson-date">${fmtDate(l.date)}</span><span class="small muted">${relDay(l.date)}</span>
        <span class="spacer"></span>${l.homework ? rateBadge(l.check && l.check.rate) : ''}</div>
      <div class="lesson-block"><h5>📖 수업 내용</h5><div class="box pre">${esc(l.content) || '<span class="muted">-</span>'}</div></div>
      ${l.homework ? `<div class="lesson-block"><h5>✏️ 숙제</h5><div class="box hw pre">${esc(l.homework)}</div></div>` : ''}
    </div>`).join('')}</div>` : '<div class="card empty">아직 수업 기록이 없어요</div>'}`;
}

function sProgress(el, o) {
  el.innerHTML = `<div class="section-title">📈 진도 현황</div>
    ${o.progress.length ? `<div class="card">${o.progress.map(p => `<div class="list-item" style="display:block">
      <div class="row"><b>${esc(p.unit)}</b><span class="spacer"></span><b>${p.percent}%</b></div>
      <div class="bar" style="margin:6px 0"><i style="width:${p.percent}%"></i></div>
      <div class="small muted">${fmtDate(p.date, true)}</div>
      ${p.memo ? `<div class="small pre" style="margin-top:4px">${esc(p.memo)}</div>` : ''}</div>`).join('')}</div>`
      : '<div class="card empty">아직 진도 기록이 없어요</div>'}`;
}

function sReports(el, o) {
  el.innerHTML = `<div class="section-title">📊 시험 분석</div>
    ${o.reports.length ? `<div class="stack">${o.reports.map(r => `<div class="card">
      <div class="row"><b>${esc(r.title)}</b>${r.score ? `<span class="badge accent">${esc(r.score)}</span>` : ''}
        <span class="spacer"></span><span class="small muted">${fmtDate(r.date)}</span></div>
      ${reportBody(r)}</div>`).join('')}</div>
      <p class="small muted">AI의 도움을 받아 선생님이 확인한 리포트예요.</p>`
      : '<div class="card empty">아직 시험 분석이 없어요</div>'}`;
}

function sPay(el, o) {
  const st = o.stats, s = o.billing;
  el.innerHTML = `<div class="section-title">💰 수업료 안내</div>
    <div class="card" style="margin-bottom:12px">
      <div><b>${st.pay_every}회마다 ${won(s.pay_amount)}</b> <span class="badge accent">${s.pay_timing === 'post' ? '후불' : '선불'}</span></div>
      <div class="small muted" style="margin-top:4px">${s.pay_timing === 'post' ? '각 주기의 마지막 수업일에' : '각 주기의 첫 수업일에'} 입금해 주세요.
        현재 누적 ${st.done}회 수업 (이번 주기 ${st.in_cycle}/${st.pay_every}회)</div>
    </div>
    <div class="card"><div class="tbl-wrap"><table class="tbl">
      <tr><th>결제</th><th>입금 예정일</th><th>금액</th><th>상태</th></tr>
      ${st.cycles.map(c => `<tr><td><b>${c.cycle}번째</b><div class="small muted">${c.from_lesson}~${c.to_lesson}회차</div></td>
        <td>${c.due_date ? fmtDate(c.due_date) : '<span class="muted">일정 미정</span>'}</td>
        <td>${won(c.payment ? c.payment.amount : c.amount)}</td>
        <td>${payBadge(c.status)}</td></tr>`).join('')}
    </table></div></div>
    <p class="small muted">입금 예정일은 매주 수업 일정을 기준으로 계산한 예상 날짜예요. 휴강 등으로 바뀔 수 있어요.</p>`;
}

function sChat(el, o, link, myNav) {
  el.innerHTML = `<div class="section-title">💬 ${esc(o.teacher_name)} 선생님께 질문하기</div>
    <p class="small muted" style="margin-top:-6px">선생님과 1:1로 대화해요. 숙제를 골라서 질문하면 선생님이 바로 알 수 있어요.</p>
    <div class="chat s-chat" id="chat"></div>`;
  mountChat(el.querySelector('#chat'), o.cid, o.student.id, link.role === 'parent' ? 'parent' : 'student', o.lessons, myNav);
}

boot();

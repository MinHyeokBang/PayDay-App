import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/* ---------- 상수 ---------- */
const KINDS = {
  income:   { label: '수입',     presets: ['급여', '부업', '이자/배당', '증여'], custom: true },
  fixed:    { label: '고정지출', presets: ['주거/관리비', '통신', '보험', '구독서비스', '교통비'], custom: true },
  variable: { label: '변동지출', presets: ['식비', '외식/배달', '카페/간식', '생활', '쇼핑', '미용', '의료/건강', '문화/여가', '여행', '경조사/선물'], custom: true },
  saving:   { label: '저축/투자', presets: ['ISA', 'CMA', '연금저축/IRP', '국내주식', '해외주식', 'ETF/펀드', '주택청약', '비상금', '예금', '적금'], custom: false },
};
const CUSTOM_MAX = 10;
const COLORS = { fixed: ['#d9773f', '#e8955f', '#c2571a', '#f0b285', '#a8470f'], variable: ['#20a37f', '#3dbb94', '#0f8a6a', '#62cfaa', '#8adfc1', '#167358'], saving: ['#7a3fb3', '#9b67cf', '#5c2a8f', '#b893de'] };

/* ---------- 유틸 ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const won = (n) => Math.round(n || 0).toLocaleString('ko-KR');
const parseAmt = (s) => { const t = String(s ?? '').replace(/[,\s원]/g, ''); if (!t) return 0; if (!/^\d+$/.test(t)) return NaN; return parseInt(t, 10); };
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const md = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일`;
const dim = (y, m) => new Date(y, m + 1, 0).getDate();
const startOf = (y, m, cd) => new Date(y, m, Math.min(cd, dim(y, m)));

/** 날짜가 속한 기간: 매월 cd일 ~ 다음 달 (cd-1)일. 그 달에 cd일이 없으면 말일부터. */
export function periodFor(date, cd) {
  let y = date.getFullYear(), m = date.getMonth();
  const day = new Date(y, m, date.getDate());
  let s = startOf(y, m, cd);
  if (day < s) { m -= 1; if (m < 0) { m = 11; y -= 1; } s = startOf(y, m, cd); }
  let ny = y, nm = m + 1; if (nm > 11) { nm = 0; ny += 1; }
  const e = startOf(ny, nm, cd); e.setDate(e.getDate() - 1);
  return { s, e };
}

/* ---------- 상태 ---------- */
const S = { session: null, profile: null, period: null, items: [], view: 'boot', tab: 'budget', btab: 'expense', ksub: 'fixed', authMode: 'login', busy: false };

/* ---------- 공통 UI ---------- */
let undoFn = null;
function toast(msg, undo) {
  $('#tmsg').textContent = msg; undoFn = undo || null;
  $('#tundo').style.display = undo ? '' : 'none';
  const t = $('#toast'); t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 4500);
}
$('#tundo').addEventListener('click', () => { if (undoFn) { undoFn(); undoFn = null; } $('#toast').classList.remove('on'); });
function openSheet(html, bind) { $('#sbody').innerHTML = html; $('#sheet').classList.add('open'); $('#scrim').classList.add('open'); if (bind) bind($('#sbody')); }
function closeSheet() { $('#sheet').classList.remove('open'); $('#scrim').classList.remove('open'); }
$('#scrim').addEventListener('click', closeSheet);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
const fail = (e, fallback = '문제가 생겼어요. 잠시 후 다시 해 주세요.') => {
  const m = (e && (e.message || e.error_description)) || '';
  if (/기타 항목은/.test(m)) return '기타 항목은 탭마다 최대 10개까지 추가할 수 있어요';
  if (/duplicate key|unique/i.test(m)) return '이미 있는 항목이에요';
  if (/Failed to fetch|NetworkError/i.test(m)) return '인터넷 연결을 확인해 주세요';
  return fallback;
};

/* ---------- 인증 ---------- */
function authMsg(e) {
  const m = (e && e.message) || '';
  if (/Invalid login credentials/i.test(m)) return '이메일 또는 비밀번호가 맞지 않아요';
  if (/Email not confirmed/i.test(m)) return '메일함에서 인증 링크를 먼저 눌러 주세요';
  if (/already registered|already exists/i.test(m)) return '이미 가입된 이메일이에요. 로그인해 주세요';
  if (/Password should be/i.test(m)) return '비밀번호는 6자 이상으로 해 주세요';
  if (/rate limit|too many/i.test(m)) return '요청이 너무 많아요. 잠시 후 다시 해 주세요';
  if (/valid email|invalid format/i.test(m)) return '이메일 주소를 확인해 주세요';
  return fail(e);
}

function vAuth() {
  const signup = S.authMode === 'signup';
  return `<main class="auth">
    <h1 class="brand">PayDay</h1>
    <p class="tag">월급날부터 다음 월급날까지, 한 달 돈 계획</p>
    <div class="seg" role="group" aria-label="로그인 또는 회원가입">
      <button type="button" data-auth="login" aria-pressed="${!signup}">로그인</button>
      <button type="button" data-auth="signup" aria-pressed="${signup}">회원가입</button>
    </div>
    <form id="authf" novalidate>
      <div class="fl"><label for="em">이메일</label><input class="f" id="em" type="email" autocomplete="email" inputmode="email" required></div>
      <div class="fl"><label for="pw">비밀번호${signup ? ' (6자 이상)' : ''}</label><input class="f" id="pw" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="6"></div>
      <div class="err" id="aerr" role="alert"></div>
      <button class="btn pri" id="ago" type="submit">${signup ? '가입하기' : '로그인'}</button>
    </form>
    ${signup ? '<p class="note">가입하면 인증 메일이 와요. 메일의 링크를 누른 뒤 로그인하세요.</p>' : '<button class="btn" type="button" id="reset" style="margin-top:10px;border:0;background:none;color:var(--mute);font-size:14px">비밀번호를 잊었어요</button>'}
    <p class="note" style="margin-top:28px">카카오 로그인은 다음 단계에서 추가돼요.</p>
  </main>`;
}

async function doAuth(e) {
  e.preventDefault();
  const email = $('#em').value.trim(), pw = $('#pw').value, err = $('#aerr');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = '이메일 주소를 확인해 주세요'; return; }
  if (pw.length < 6) { err.textContent = '비밀번호는 6자 이상으로 해 주세요'; return; }
  const btn = $('#ago'); btn.disabled = true; err.textContent = '';
  try {
    if (S.authMode === 'signup') {
      const { data, error } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: location.origin } });
      if (error) throw error;
      if (!data.session) { S.authMode = 'login'; render(); toast('인증 메일을 보냈어요. 메일의 링크를 누른 뒤 로그인하세요.'); return; }
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password: pw });
      if (error) throw error;
    }
  } catch (x) { err.textContent = authMsg(x); btn.disabled = false; }
}

async function doReset() {
  const email = $('#em').value.trim(), err = $('#aerr');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = '위에 이메일을 먼저 적어 주세요'; return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
  if (error) { err.textContent = authMsg(error); return; }
  toast('비밀번호 재설정 메일을 보냈어요');
}

/* ---------- 첫 설정 ---------- */
const cycleText = (cd) => (cd === 1 ? '매월 1일 ~ 말일' : `매월 ${cd}일 ~ 다음 달 ${cd - 1}일`);
function vOnboard() {
  const p = S.profile || { nickname: '', cycle_day: 25 };
  return `<main class="auth">
    <h1 class="brand" style="font-size:32px">반가워요</h1>
    <p class="tag">두 가지만 정하면 시작할 수 있어요.</p>
    <form id="obf" novalidate>
      <div class="fl"><label for="nick">닉네임</label><input class="f" id="nick" maxlength="20" value="${esc(p.nickname)}" placeholder="예: 민혁" autocomplete="nickname"></div>
      <div class="fl"><label for="cd">월급날 (한 달 기간이 시작되는 날)</label>
        <select class="f" id="cd">${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${i + 1 === p.cycle_day ? 'selected' : ''}>매월 ${i + 1}일</option>`).join('')}</select>
        <p class="note" id="cdp">${cycleText(p.cycle_day)}</p></div>
      <div class="err" id="oerr" role="alert"></div>
      <button class="btn pri" type="submit" id="ogo">시작하기</button>
    </form>
  </main>`;
}
async function saveOnboard(e) {
  e.preventDefault();
  const nickname = $('#nick').value.trim(), cycle_day = +$('#cd').value, err = $('#oerr');
  if (!nickname) { err.textContent = '닉네임을 적어 주세요'; return; }
  $('#ogo').disabled = true;
  const { data, error } = await sb.from('profiles').upsert({ user_id: S.session.user.id, nickname, cycle_day }).select().single();
  if (error) { err.textContent = fail(error); $('#ogo').disabled = false; return; }
  S.profile = data; await loadPeriod();
}

/* ---------- 기간 · 예산 데이터 ---------- */
async function ensurePeriod(date) {
  const { s, e } = periodFor(date, S.profile.cycle_day);
  const start = ymd(s);
  let { data, error } = await sb.from('periods').select('*').eq('start_date', start).maybeSingle();
  if (error) throw error;
  if (data) return data;
  const ins = await sb.from('periods').insert({ start_date: start, end_date: ymd(e) }).select().single();
  if (ins.error) {
    const again = await sb.from('periods').select('*').eq('start_date', start).maybeSingle();
    if (again.data) return again.data;
    throw ins.error;
  }
  return ins.data;
}
async function loadItems() {
  const { data, error } = await sb.from('budget_items').select('*').eq('period_id', S.period.id).order('sort');
  if (error) throw error;
  S.items = data || [];
}
async function loadPeriod() {
  try {
    S.period = await ensurePeriod(new Date());
    await loadItems();
    S.view = 'main'; render();
    if (!S.items.length) await offerCopy();
  } catch (e) { S.view = 'error'; S.err = fail(e); render(); }
}

/** 새 기간에 예산안이 비어 있으면: 지난 예산안 그대로 / 새로 작성 */
async function offerCopy() {
  const { data: prevs } = await sb.from('periods').select('*').lt('start_date', S.period.start_date).order('start_date', { ascending: false }).limit(1);
  const prev = prevs && prevs[0]; if (!prev) return;
  const { data: pItems } = await sb.from('budget_items').select('*').eq('period_id', prev.id).order('sort');
  if (!pItems || !pItems.length) return;
  const ps = parseYmd(prev.start_date), pe = parseYmd(prev.end_date);
  openSheet(`<h3>새 기간이 시작됐어요</h3>
    <p class="note" style="margin:0 0 14px">지난 기간(${md(ps)} ~ ${md(pe)}) 예산안 항목 ${pItems.length}개가 있어요.</p>
    <button class="btn pri" id="cpy" type="button">지난 예산안 그대로 쓰기</button>
    <button class="btn" id="cnew" type="button" style="margin-top:8px">새로 작성하기</button>
    <p class="note">이월은 기록보기 탭에서 고른 항목만 더해져요.</p><div class="err" id="cerr"></div>`, (r) => {
    $('#cnew', r).onclick = closeSheet;
    $('#cpy', r).onclick = async () => {
      $('#cpy', r).disabled = true;
      const rows = pItems.map((x) => ({ period_id: S.period.id, kind: x.kind, name: x.name, is_custom: x.is_custom, amount: x.amount, sort: x.sort }));
      const { error } = await sb.from('budget_items').insert(rows);
      if (error) { $('#cerr', r).textContent = fail(error); $('#cpy', r).disabled = false; return; }
      await loadItems(); closeSheet(); render(); toast('지난 예산안을 가져왔어요');
    };
  });
}

async function addItem(kind, name, isCustom) {
  name = name.trim().slice(0, 30);
  if (!name) return;
  if (S.items.some((x) => x.kind === kind && x.name === name)) { toast('이미 있는 항목이에요'); return; }
  if (isCustom && S.items.filter((x) => x.kind === kind && x.is_custom).length >= CUSTOM_MAX) { toast('기타 항목은 탭마다 최대 10개까지예요'); return; }
  const sort = Math.max(0, ...S.items.map((x) => x.sort)) + 1;
  const { data, error } = await sb.from('budget_items').insert({ period_id: S.period.id, kind, name, is_custom: !!isCustom, amount: 0, sort }).select().single();
  if (error) { toast(fail(error)); return; }
  S.items.push(data); render();
  const inp = document.querySelector(`[data-amt="${data.id}"]`); if (inp) inp.focus();
}
/* 저장 상태 표시: 금액은 입력을 멈추거나 칸을 벗어나면 자동 저장 */
let saveN = 0;
function saveState(st) {
  S.save = st; if (st === 'saved') S.savedAt = new Date();
  const el = document.getElementById('savest'); if (el) { el.className = 'savest ' + st; el.textContent = saveText(); }
}
function saveText() {
  if (S.save === 'saving') return '저장 중…';
  if (S.save === 'error') return '저장하지 못했어요. 인터넷 연결을 확인해 주세요';
  if (S.save === 'saved' && S.savedAt) return `✓ 자동 저장됨 · ${pad(S.savedAt.getHours())}:${pad(S.savedAt.getMinutes())}`;
  return '✓ 입력한 내용은 자동으로 저장돼요';
}
async function setAmount(id, v, quiet) {
  const it = S.items.find((x) => x.id === id); if (!it) return;
  if (Number(it.amount) === v) { if (!quiet) render(); return; }
  const old = it.amount; it.amount = v; if (!quiet) render();
  const n = ++saveN; saveState('saving');
  const { error } = await sb.from('budget_items').update({ amount: v }).eq('id', id);
  if (error) { it.amount = old; if (!quiet) render(); saveState('error'); toast(fail(error)); return; }
  if (n === saveN) saveState('saved');
}
async function delItem(id) {
  const i = S.items.findIndex((x) => x.id === id); if (i < 0) return;
  const it = S.items[i];
  const { error } = await sb.from('budget_items').delete().eq('id', id);
  if (error) { toast(fail(error)); return; }
  S.items.splice(i, 1); render();
  toast(`${it.name} 항목을 지웠어요`, async () => {
    const { id: _id, created_at, ...rest } = it;
    const { data, error: e2 } = await sb.from('budget_items').insert({ id: _id, ...rest }).select().single();
    if (e2) { toast(fail(e2)); return; }
    S.items.splice(i, 0, data); render();
  });
}

/* ---------- 메인 화면 ---------- */
const TABS = [
  ['budget', '예산안', '<path d="M4 4h16v16H4zM4 9h16M9 9v11"/>'],
  ['income', '수입', '<path d="M12 4v16M5 11l7-7 7 7"/>'],
  ['expense', '지출', '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>'],
  ['history', '기록보기', '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'],
];
function vMain() {
  const s = parseYmd(S.period.start_date), e = parseYmd(S.period.end_date);
  const body = S.tab === 'budget' ? vBudget() : vSoon();
  return `<div class="wrap">
    <header class="top"><h1>${esc(S.profile.nickname)}님의 예산<small>${md(s)} ~ ${md(e)}</small></h1>
      <button class="ib" id="gear" type="button" aria-label="설정">⚙</button></header>
    <main>${body}</main></div>
    <nav class="tabs"><div>${TABS.map(([k, l, p]) => `<button type="button" data-tab="${k}" aria-current="${S.tab === k ? 'page' : 'false'}"><svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>${l}</button>`).join('')}</div></nav>`;
}
function vSoon() {
  const name = TABS.find((t) => t[0] === S.tab)[1];
  return `<div class="soon"><b>${name} 탭은 아직 만드는 중이에요</b>지금 버전에서는 예산안 탭만 쓸 수 있어요.<br>작성한 예산안은 이미 저장되어 있고, ${name} 탭이 완성되면 그대로 이어서 쓸 수 있어요.</div>`;
}

function sumKind(k) { return S.items.filter((x) => x.kind === k).reduce((a, x) => a + Number(x.amount) + Number(x.carry_in || 0), 0); }
function vSummary() {
  const inc = sumKind('income'), fx = sumKind('fixed'), va = sumKind('variable'), sv = sumKind('saving');
  const out = fx + va + sv, left = inc - out;
  const segs = []; let acc = 0; const tot = out || 1;
  for (const k of ['fixed', 'variable', 'saving']) {
    S.items.filter((x) => x.kind === k).forEach((x, i) => {
      const v = Number(x.amount) + Number(x.carry_in || 0); if (!v) return;
      const a = acc / tot * 360, b = (acc + v) / tot * 360; acc += v;
      segs.push(`${COLORS[k][i % COLORS[k].length]} ${a}deg ${b}deg`);
    });
  }
  const bg = segs.length ? `conic-gradient(${segs.join(',')})` : 'var(--soft)';
  return `<section class="sum">
    <div class="donut" style="background:${bg}" role="img" aria-label="지출과 저축 예산 비중"><span><span>예산 합계<b>${won(out / 10000)}만</b></span></span></div>
    <div>
      <div class="kv"><span><i style="background:var(--c-income)"></i>수입</span><span class="num">${won(inc)}</span></div>
      <div class="kv"><span><i style="background:var(--c-fixed)"></i>고정지출</span><span class="num">${won(fx)}</span></div>
      <div class="kv"><span><i style="background:var(--c-variable)"></i>변동지출</span><span class="num">${won(va)}</span></div>
      <div class="kv"><span><i style="background:var(--c-saving)"></i>저축/투자</span><span class="num">${won(sv)}</span></div>
      <div class="kv big"><span>남는 돈</span><span class="num ${left < 0 ? 'neg' : ''}">${left < 0 ? '−' : ''}${won(Math.abs(left))}</span></div>
    </div></section>
    <p id="savest" class="savest ${S.save || ''}" role="status">${saveText()}</p>`;
}
function vBudget() {
  const kind = S.btab === 'income' ? 'income' : S.ksub;
  const K = KINDS[kind];
  const mine = S.items.filter((x) => x.kind === kind);
  const have = new Set(mine.map((x) => x.name));
  const customN = mine.filter((x) => x.is_custom).length;
  const left = K.presets.filter((p) => !have.has(p));
  return `${vSummary()}
    <div class="seg" role="group" aria-label="수입 또는 지출">
      <button type="button" data-btab="income" aria-pressed="${S.btab === 'income'}">수입</button>
      <button type="button" data-btab="expense" aria-pressed="${S.btab === 'expense'}">지출</button></div>
    ${S.btab === 'expense' ? `<div class="seg sub" role="group" aria-label="지출 종류">${['fixed', 'variable', 'saving'].map((k) => `<button type="button" data-ksub="${k}" aria-pressed="${S.ksub === k}">${KINDS[k].label}</button>`).join('')}</div>` : ''}
    <h2>내 ${K.label} 예산<em>${won(sumKind(kind))}원</em></h2>
    <div class="list">${mine.length ? mine.map((x) => `<div class="it">
        <span class="nm">${esc(x.name)}${Number(x.carry_in) > 0 ? `<small>${won(x.amount)} + 이월 ${won(x.carry_in)}</small>` : ''}</span>
        <input class="f num" inputmode="numeric" data-amt="${esc(x.id)}" value="${x.amount ? won(x.amount) : ''}" placeholder="0" aria-label="${esc(x.name)} 금액">
        <button class="del" type="button" data-del="${esc(x.id)}" aria-label="${esc(x.name)} 삭제">×</button></div>`).join('')
      : `<div class="empty">아래에서 항목을 눌러 추가하세요.</div>`}</div>
    <h2>항목 추가${K.custom ? `<em>기타 ${customN}/${CUSTOM_MAX}</em>` : ''}</h2>
    <div class="chips">${left.map((p) => `<button type="button" data-add="${esc(p)}">+ ${esc(p)}</button>`).join('')}
      ${K.custom ? `<button type="button" class="custom" id="addc" ${customN >= CUSTOM_MAX ? 'disabled' : ''}>+ 기타(직접입력)</button>` : ''}
      ${!left.length && !K.custom ? '<span class="note">모든 항목을 추가했어요.</span>' : ''}</div>
    <p class="note">따로 저장 버튼은 없어요. 금액을 입력하면 자동으로 저장되고, 다음 기간에는 그대로 가져오거나 새로 쓸 수 있어요.</p>`;
}
function customSheet(kind) {
  openSheet(`<h3>${KINDS[kind].label} 기타 항목 추가</h3>
    <form id="cf" novalidate><div class="fl"><label for="cn">항목 이름 (30자까지)</label><input class="f" id="cn" maxlength="30" placeholder="예: 반려동물"></div>
    <div class="err" id="cnerr"></div><button class="btn pri" type="submit">추가</button></form>`, (r) => {
    const i = $('#cn', r); setTimeout(() => i.focus(), 200);
    i.addEventListener('input', () => { $('#cnerr', r).textContent = ''; });
    $('#cf', r).onsubmit = async (e) => {
      e.preventDefault(); const v = i.value.trim();
      if (!v) { $('#cnerr', r).textContent = '이름을 적어 주세요'; return; }
      if (S.items.some((x) => x.kind === kind && x.name === v)) { $('#cnerr', r).textContent = '이미 있는 항목이에요'; return; }
      closeSheet(); await addItem(kind, v, true);
    };
  });
}
function settingsSheet() {
  const p = S.profile;
  openSheet(`<h3>설정</h3><p class="note" style="margin:0">${esc(S.session.user.email || '')}</p>
    <form id="sf" novalidate>
      <div class="fl"><label for="snick">닉네임</label><input class="f" id="snick" maxlength="20" value="${esc(p.nickname)}"></div>
      <div class="fl"><label for="scd">월급날</label><select class="f" id="scd">${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${i + 1 === p.cycle_day ? 'selected' : ''}>매월 ${i + 1}일</option>`).join('')}</select>
        <p class="note">바꾸면 다음 기간부터 적용돼요. 지금 기간은 그대로예요.</p></div>
      <div class="err" id="serr"></div>
      <button class="btn pri" type="submit">저장</button></form>
    <button class="btn" id="out" type="button" style="margin-top:20px">로그아웃</button>`, (r) => {
    $('#out', r).onclick = async () => { closeSheet(); await sb.auth.signOut(); };
    $('#sf', r).onsubmit = async (e) => {
      e.preventDefault();
      const nickname = $('#snick', r).value.trim(), cycle_day = +$('#scd', r).value;
      if (!nickname) { $('#serr', r).textContent = '닉네임을 적어 주세요'; return; }
      const { data, error } = await sb.from('profiles').update({ nickname, cycle_day }).eq('user_id', S.session.user.id).select().single();
      if (error) { $('#serr', r).textContent = fail(error); return; }
      S.profile = data; closeSheet(); render(); toast('저장했어요');
    };
  });
}

/* ---------- 렌더 · 이벤트 ---------- */
function render() {
  const app = $('#app');
  if (S.view === 'auth') app.innerHTML = vAuth();
  else if (S.view === 'onboard') app.innerHTML = vOnboard();
  else if (S.view === 'main') app.innerHTML = vMain();
  else if (S.view === 'error') app.innerHTML = `<main class="auth"><h1 class="brand" style="font-size:28px">앗</h1><p>${esc(S.err)}</p><button class="btn pri" type="button" id="retry">다시 시도</button></main>`;
  else app.innerHTML = '<div class="boot">PayDay 불러오는 중…</div>';
}
document.addEventListener('submit', (e) => {
  if (e.target.id === 'authf') doAuth(e);
  else if (e.target.id === 'obf') saveOnboard(e);
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'cd') { const n = $('#cdp'); if (n) n.textContent = cycleText(+t.value); }
  if (t.dataset && t.dataset.amt) {
    clearTimeout(typing[t.dataset.amt]);
    const v = parseAmt(t.value);
    if (Number.isNaN(v)) { toast('금액은 숫자로 적어 주세요'); t.value = ''; return; }
    setAmount(t.dataset.amt, v);
  }
});
const typing = {};
document.addEventListener('input', (e) => {
  const t = e.target; if (!(t.dataset && t.dataset.amt)) return;
  clearTimeout(typing[t.dataset.amt]);
  typing[t.dataset.amt] = setTimeout(() => { const v = parseAmt(t.value); if (!Number.isNaN(v)) setAmount(t.dataset.amt, v, true); }, 900);
});
document.addEventListener('focusin', (e) => { const t = e.target; if (t.dataset && t.dataset.amt) { t.value = String(t.value).replace(/,/g, ''); t.select(); } });
document.addEventListener('keydown', (e) => { const t = e.target; if (e.key === 'Enter' && t.dataset && t.dataset.amt) t.blur(); });
$('#app').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.auth) { S.authMode = b.dataset.auth; render(); }
  else if (b.id === 'reset') doReset();
  else if (b.id === 'retry') { S.view = 'boot'; render(); start(); }
  else if (b.dataset.tab) { S.tab = b.dataset.tab; render(); window.scrollTo(0, 0); }
  else if (b.dataset.btab) { S.btab = b.dataset.btab; render(); }
  else if (b.dataset.ksub) { S.ksub = b.dataset.ksub; render(); }
  else if (b.dataset.add) addItem(S.btab === 'income' ? 'income' : S.ksub, b.dataset.add, false);
  else if (b.id === 'addc') customSheet(S.btab === 'income' ? 'income' : S.ksub);
  else if (b.dataset.del) delItem(b.dataset.del);
  else if (b.id === 'gear') settingsSheet();
});

async function afterLogin() {
  const { data, error } = await sb.from('profiles').select('*').eq('user_id', S.session.user.id).maybeSingle();
  if (error) { S.view = 'error'; S.err = fail(error); render(); return; }
  S.profile = data;
  if (!data) { S.view = 'onboard'; render(); return; }
  await loadPeriod();
}
let lastUid = null;
async function start() {
  const { data } = await sb.auth.getSession();
  S.session = data.session;
  lastUid = S.session ? S.session.user.id : null;
  if (!S.session) { S.view = 'auth'; render(); return; }
  await afterLogin();
}
sb.auth.onAuthStateChange((ev, session) => {
  const uid = session ? session.user.id : null;
  S.session = session;
  if (uid === lastUid) return;
  lastUid = uid;
  if (!session) { Object.assign(S, { profile: null, period: null, items: [], view: 'auth', tab: 'budget' }); render(); return; }
  setTimeout(afterLogin, 0);
});
start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

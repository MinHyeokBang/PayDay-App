import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { MANUAL } from './manual.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/* ---------- 상수 ---------- */
const KINDS = {
  income:   { label: '수입',     presets: ['급여', '부업', '이자/배당', '증여'], custom: true },
  fixed:    { label: '고정지출', presets: ['주거/관리비', '통신', '보험', '구독서비스', '교통비'], custom: true },
  variable: { label: '변동지출', presets: ['식비', '외식/배달', '카페/간식', '생활', '쇼핑', '미용', '의료/건강', '문화/여가', '여행', '경조사/선물'], custom: true },
  saving:   { label: '저축/투자', presets: ['ISA', 'CMA', '연금저축/IRP', '국내주식', '해외주식', 'ETF/펀드', '주택청약', '비상금', '예금', '적금', '외화'], custom: true },
};
const CUSTOM_MAX = 10;
/* 외화: [코드, 이름, 기호, 소수 자릿수] */
const CURRENCIES = [['USD', '미국 달러', '$', 2], ['JPY', '일본 엔', '¥', 0], ['EUR', '유로', '€', 2], ['CNY', '중국 위안', '元', 2], ['AUD', '호주 달러', 'A$', 2],
  ['CAD', '캐나다 달러', 'C$', 2], ['GBP', '영국 파운드', '£', 2], ['HKD', '홍콩 달러', 'HK$', 2], ['TWD', '대만 달러', 'NT$', 0], ['VND', '베트남 동', '₫', 0]];
const CUR = Object.fromEntries(CURRENCIES.map((c) => [c[0], c]));
/** 항목 색: 직접 고른 색(기기별 저장) → 없으면 종류별 기본 색 */
const PALETTE = ['#e5484d', '#f76b15', '#f5a524', '#e2c400', '#8bc34a', '#30a46c', '#12a594', '#00a2c7', '#3e63dd', '#6e56cf', '#ab4aba', '#e93d82', '#a18072', '#8b8d98', '#2b2d31'];
let ICOL = {}; try { ICOL = JSON.parse(localStorage.getItem('payday-colors') || '{}'); } catch (e) { ICOL = {}; }
function itemColor(x) {
  const own = ICOL[x.kind + '|' + x.name]; if (own) return own;
  const pal = COLORS[x.kind]; if (!pal) return 'var(--c-income)';
  const i = S.items.filter((y) => y.kind === x.kind).findIndex((y) => y.id === x.id);
  return pal[Math.max(0, i) % pal.length];
}
function setItemColor(x, c) {
  const k = x.kind + '|' + x.name; if (c) ICOL[k] = c; else delete ICOL[k];
  try { localStorage.setItem('payday-colors', JSON.stringify(ICOL)); } catch (e) { /* 저장 불가 */ }
  saveUi();
}
function colorSheet(id) {
  const x = itemOf(id); if (!x) return;
  const cur = ICOL[x.kind + '|' + x.name] || '';
  openSheet(`<h3>${esc(x.name)} 색상</h3><p class="note" style="margin:0">원형 그래프와 예산안 목록에 이 색으로 보여요. 내 계정에 저장돼요.</p>
    <div class="pal">${PALETTE.map((c) => `<button type="button" data-pc="${c}" style="--c:${c}" aria-pressed="${cur === c}" aria-label="${c}"></button>`).join('')}</div>
    <button class="btn" type="button" id="pcdef" style="margin-top:16px"${cur ? '' : ' disabled'}>기본 색으로 되돌리기</button>`, (r) => {
    r.querySelectorAll('[data-pc]').forEach((b) => { b.onclick = () => { setItemColor(x, b.dataset.pc); closeSheet(); render(); }; });
    $('#pcdef', r).onclick = () => { setItemColor(x, ''); closeSheet(); render(); };
  });
}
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
const S = { session: null, profile: null, period: null, periods: [], cur: null, items: [], tx: [], xtab: 'cal', day: null, view: 'boot', tab: 'budget', btab: 'expense', ksub: 'fixed', authMode: 'login', busy: false };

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
  if (/Email not confirmed/i.test(m)) return '메일함에서 인증 링크를 먼저 눌러 주세요. 메일이 안 보이면 스팸함도 확인해 주세요';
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
    ${!signup && S.mailSent ? `<div class="mailbox" role="status"><b>📬 ${S.mailSent.kind === 'reset' ? '비밀번호 재설정' : '인증'} 메일을 보냈어요</b><p>${esc(S.mailSent.email)} 메일함에서 링크를 눌러 주세요.${S.mailSent.kind === 'reset' ? '' : ' 그다음 여기서 로그인하면 돼요.'}</p><p><b>메일이 안 보이면 스팸함(정크메일함)</b>도 확인해 주세요. 보내는 주소가 낯설게 보일 수 있어요.</p></div>` : ''}
    <form id="authf" novalidate>
      <div class="fl"><label for="em">이메일</label><input class="f" id="em" type="email" autocomplete="email" inputmode="email" required value="${S.mailSent ? esc(S.mailSent.email) : ''}"></div>
      <div class="fl"><label for="pw">비밀번호${signup ? ' (6자 이상)' : ''}</label><input class="f" id="pw" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="6"></div>
      <div class="err" id="aerr" role="alert"></div>
      <button class="btn pri" id="ago" type="submit">${signup ? '가입하기' : '로그인'}</button>
    </form>
    ${signup ? '<p class="note">가입하면 인증 메일이 와요. 메일의 링크를 누른 뒤 로그인하세요. 메일이 안 보이면 스팸함도 확인해 주세요.</p>' : '<button class="btn" type="button" id="reset" style="margin-top:10px;border:0;background:none;color:var(--mute);font-size:14px">비밀번호를 잊었어요</button>'}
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
      if (!data.session) { S.authMode = 'login'; S.mailSent = { kind: 'signup', email }; render(); return; }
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
  S.mailSent = { kind: 'reset', email }; render();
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
  S.profile = data;
  await loadOpening();
  if (!S.opening.length && !S.openingMissing) { S.view = 'assets'; render(); return; }
  await loadPeriod();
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
async function loadTx() {
  const { data, error } = await sb.from('transactions').select('*').eq('period_id', S.period.id).order('date');
  if (error) throw error;
  S.tx = data || [];
}
async function loadPeriods() {
  const { data, error } = await sb.from('periods').select('*').order('start_date');
  if (error) throw error;
  S.periods = data || [];
}
/** 기간 열기: 예산안 항목과 수입·지출 기록을 함께 불러옴 */
async function openPeriod(p) {
  S.period = p; S.day = null;
  await Promise.all([loadItems(), loadTx(), loadPrev()]);
}
/** 바로 전 기간의 예산·실제 사용액 (새 예산 쓸 때 참고용) */
async function loadPrev() {
  S.prev = null;
  const prev = (S.periods || []).filter((x) => x.start_date < S.period.start_date).sort((a, b) => (a.start_date < b.start_date ? 1 : -1))[0];
  if (!prev) return;
  const [a, b] = await Promise.all([sb.from('budget_items').select('*').eq('period_id', prev.id), sb.from('transactions').select('*').eq('period_id', prev.id)]);
  if (a.error || b.error) return;
  const used = {};
  for (const t of b.data || []) used[t.item_id] = (used[t.item_id] || 0) + sgn(t) * Number(t.amount);
  S.prev = { p: prev, by: Object.fromEntries((a.data || []).map((x) => [x.kind + '|' + x.name, { b: Number(x.amount) + Number(x.carry_in || 0), u: used[x.id] || 0 }])) };
}
const prevOf = (x) => (S.prev && S.prev.by[x.kind + '|' + x.name]) || null;
async function loadPeriod() {
  try {
    S.cur = await ensurePeriod(new Date());
    await loadPeriods();
    await openPeriod(S.cur);
    S.view = 'main'; render();
    const shown = await maybeRecap();
    if (!shown && !S.items.length) await offerCopy();
    if (!shown) maybeCoach();
  } catch (e) { S.view = 'error'; S.err = fail(e); render(); }
}
async function goPeriod(step) {
  const i = S.periods.findIndex((x) => x.id === S.period.id), p = S.periods[i + step];
  if (!p) return;
  try { await openPeriod(p); render(); window.scrollTo(0, 0); } catch (e) { toast(fail(e)); }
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
      const rows = pItems.map((x) => ({ period_id: S.period.id, kind: x.kind, name: x.name, is_custom: x.is_custom, amount: x.amount, sort: x.sort, ...(x.account !== undefined ? { account: x.account } : {}) }));
      const { error } = await sb.from('budget_items').insert(rows);
      if (error) { $('#cerr', r).textContent = fail(error); $('#cpy', r).disabled = false; return; }
      await loadItems(); closeSheet(); render(); toast('지난 예산안을 가져왔어요');
    };
  });
}

async function addItem(kind, name, isCustom) {
  if (budgetLocked()) { toast('끝난 기간의 예산안은 바꿀 수 없어요'); return; }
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
  if (budgetLocked()) return;
  const it = S.items.find((x) => x.id === id); if (!it) return;
  if (Number(it.amount) === v) { if (!quiet) render(); return; }
  const old = it.amount; it.amount = v; if (!quiet) render();
  const n = ++saveN; saveState('saving');
  const { error } = await sb.from('budget_items').update({ amount: v }).eq('id', id);
  if (error) { it.amount = old; if (!quiet) render(); saveState('error'); toast(fail(error)); return; }
  if (n === saveN) saveState('saved');
}
/** 예산 항목 삭제: 기록이 있으면 먼저 물어보고(옮기기 / 기록까지 삭제 / 항목만 삭제), 없으면 바로 지우고 되돌리기 제공 */
async function delItem(id) {
  if (budgetLocked()) { toast('끝난 기간의 예산안은 바꿀 수 없어요'); return; }
  const it = itemOf(id); if (!it) return;
  const recs = S.tx.filter((t) => t.item_id === id);
  if (!recs.length) { await removeItem(it, []); return; }
  const sum = recs.reduce((a, t) => a + Number(t.amount), 0);
  const targets = moveTargets(it.kind === 'income' ? 'income' : 'spend', id, recs.some((t) => t.type === 'withdraw'));
  openSheet(`<h3>'${esc(it.name)}' 항목을 지울까요?</h3>
    <p class="note" style="margin:0">이번 기간에 이 항목으로 적은 기록이 <b style="color:var(--ink)">${recs.length}건 (${won(sum)}원)</b> 있어요. 기록을 어떻게 할지 골라 주세요.</p>
    ${targets.length ? `<h4 class="dh">기록을 다른 항목으로 옮기고 지우기</h4>
    <div class="mvrow"><select class="f" id="dmv">${targets.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} · ${KINDS[x.kind].label}</option>`).join('')}</select><button class="btn pri" type="button" id="dmvgo">옮기고 지우기</button></div>` : ''}
    <button class="btn" type="button" id="dkeep" style="margin-top:12px">항목만 지우기 (기록은 '분류 없음'으로 남기기)</button>
    <button class="btn danger" type="button" id="dall" style="margin-top:8px">기록 ${recs.length}건까지 모두 지우기</button>
    <button class="btn" type="button" id="dno" style="margin-top:8px;background:none">취소</button>`, (r) => {
    $('#dno', r).onclick = closeSheet;
    const mv = $('#dmvgo', r); if (mv) mv.onclick = async () => {
      const to = $('#dmv', r).value; mv.disabled = true;
      const ids = recs.map((t) => t.id);
      const { error } = await sb.from('transactions').update({ item_id: to }).in('id', ids);
      if (error) { mv.disabled = false; toast(fail(error)); return; }
      recs.forEach((t) => { t.item_id = to; }); closeSheet();
      await removeItem(it, [], `'${it.name}' 삭제 · 기록 ${recs.length}건 → '${itemOf(to).name}'`);
    };
    $('#dkeep', r).onclick = async () => { closeSheet(); await removeItem(it, recs.map((t) => t.id)); };
    $('#dall', r).onclick = async (e) => {
      const b = e.currentTarget;
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '정말 지울까요? 한 번 더 누르면 지워져요'; return; }
      b.disabled = true;
      const ids = recs.map((t) => t.id);
      const { error } = await sb.from('transactions').delete().in('id', ids);
      if (error) { b.disabled = false; toast(fail(error)); return; }
      S.tx = S.tx.filter((t) => !ids.includes(t.id)); closeSheet();
      await removeItem(it, [], `'${it.name}'과 기록 ${ids.length}건 삭제`, true);
    };
  });
}
/** 기록을 옮길 수 있는 항목: 수입 기록 → 수입 항목, 지출·저축 기록 → 지출·저축 항목(꺼내기 기록이 있으면 저축 항목만) */
function moveTargets(group, exceptId, needSaving) {
  const own = exceptId ? (itemOf(exceptId) || {}).kind : null, ORD = { variable: 1, fixed: 2, saving: 3, income: 0 };
  return S.items.filter((x) => x.id !== exceptId && (group === 'income' ? x.kind === 'income' : x.kind !== 'income') && (!needSaving || x.kind === 'saving'))
    .sort((a, b) => (a.kind === own ? -1 : 0) - (b.kind === own ? -1 : 0) || ORD[a.kind] - ORD[b.kind]);
}
async function removeItem(it, keptIds, msg, noUndo) {
  const i = S.items.findIndex((x) => x.id === it.id); if (i < 0) return;
  const { error } = await sb.from('budget_items').delete().eq('id', it.id);
  if (error) { toast(fail(error)); return; }
  S.items.splice(i, 1);
  keptIds.forEach((tid) => { const t = S.tx.find((x) => x.id === tid); if (t) t.item_id = null; });
  render();
  const undo = async () => {
    const { id: _id, created_at, ...rest } = it;
    const { data, error: e2 } = await sb.from('budget_items').insert({ id: _id, ...rest }).select().single();
    if (e2) { toast(fail(e2)); return; }
    S.items.splice(Math.min(i, S.items.length), 0, data);
    if (keptIds.length) {
      const { error: e3 } = await sb.from('transactions').update({ item_id: _id }).in('id', keptIds);
      if (!e3) keptIds.forEach((tid) => { const t = S.tx.find((x) => x.id === tid); if (t) t.item_id = _id; });
    }
    render();
  };
  toast(msg || (keptIds.length ? `'${it.name}' 삭제 · 기록은 현황 '분류 없는 기록'에` : `'${it.name}' 항목을 지웠어요`), noUndo ? null : undo);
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
  const body = S.tab === 'budget' ? vBudget() : S.tab === 'income' ? vIncome() : S.tab === 'expense' ? vExpense() : vHistory();
  const i = S.periods.findIndex((x) => x.id === S.period.id), past = S.period.id !== (S.cur && S.cur.id);
  return `<div class="wrap">
    <header class="top">${S.periods.length > 1 ? `<button class="ib" type="button" id="pprev" aria-label="이전 기간" ${i <= 0 ? 'disabled' : ''}>‹</button>` : ''}
      <h1>${esc(S.profile.nickname)}님의 ${past ? '지난 ' : ''}예산<small>${md(s)} ~ ${md(e)}</small></h1>
      ${S.periods.length > 1 ? `<button class="ib" type="button" id="pnext" aria-label="다음 기간" ${i >= S.periods.length - 1 ? 'disabled' : ''}>›</button>` : ''}
      <button class="ib" id="gear" type="button" aria-label="설정">⚙</button></header>
    <main>${body}</main></div>
    <nav class="tabs"><div>${TABS.map(([k, l, p]) => `<button type="button" data-tab="${k}" aria-current="${S.tab === k ? 'page' : 'false'}"><svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>${l}</button>`).join('')}</div></nav>`;
}
function vSoon() {
  const name = TABS.find((t) => t[0] === S.tab)[1];
  return `<div class="soon"><b>${name} 탭은 아직 만드는 중이에요</b>지금 버전에서는 예산안 탭만 쓸 수 있어요.<br>작성한 예산안은 이미 저장되어 있고, ${name} 탭이 완성되면 그대로 이어서 쓸 수 있어요.</div>`;
}

function sumKind(k) { return S.items.filter((x) => x.kind === k).reduce((a, x) => a + Number(x.amount) + Number(x.carry_in || 0), 0); }
/* ---------- 통장 태그 ---------- */
const tagsOn = () => !!(S.profile && S.profile.use_tags);
const accounts = () => (S.profile && S.profile.accounts) || [];
/** 통장별로 잡힌 지출·저축 예산 합계 (월급날 통장마다 옮길 돈) */
function vAccountTotals() {
  if (!tagsOn()) return '';
  const out = S.items.filter((x) => x.kind !== 'income'), by = {};
  for (const x of out) { const k = x.account || ''; by[k] = (by[k] || 0) + budgetOf(x); }
  const keys = [...accounts().filter((a) => by[a]), ...Object.keys(by).filter((k) => k && !accounts().includes(k)), ...(by[''] ? [''] : [])];
  if (!keys.length) return '';
  return `<div class="acct"><b>통장별 예산</b>${keys.map((k) => `<span class="${k ? '' : 'none'}"><i>${k ? esc(k) : '태그 없음'}</i><em class="num">${won(by[k])}</em></span>`).join('')}</div>`;
}
function tagPick(id) {
  const x = itemOf(id); if (!x || budgetLocked()) return;
  const list = accounts();
  if (!list.length) { toast('설정 → 통장 태그에서 통장 이름을 먼저 적어 주세요'); return; }
  openSheet(`<h3>${esc(x.name)} · 어느 통장?</h3><p class="note" style="margin:0 0 10px">이 예산이 나갈 통장을 골라요. 기록이나 잔액 계산에는 영향이 없는 표시용 태그예요.</p>
    <div class="chips pick">${list.map((a) => `<button type="button" data-acc="${esc(a)}" aria-pressed="${x.account === a}">${esc(a)}</button>`).join('')}<button type="button" data-acc="" aria-pressed="${!x.account}">태그 없음</button></div>
    <div class="err" id="tgerr" role="alert"></div>`, (r) => {
    r.querySelectorAll('[data-acc]').forEach((b) => { b.onclick = async () => {
      const v = b.dataset.acc || null;
      const { error } = await sb.from('budget_items').update({ account: v }).eq('id', id);
      if (error) { $('#tgerr', r).textContent = /account|column|schema cache/i.test(error.message || '') ? '통장 태그용 SQL(008_account_tags.sql)을 Supabase에서 먼저 실행해 주세요' : fail(error); return; }
      x.account = v; closeSheet(); render();
    }; });
  });
}
function tagSettingsSheet() {
  const p = S.profile, list = accounts();
  const row = (v) => `<div class="ar" style="grid-template-columns:minmax(0,1fr) 40px"><input class="f" data-accname maxlength="20" placeholder="예: 신한 생활비" value="${esc(v)}" aria-label="통장 이름"><button type="button" class="del" data-accdel aria-label="이 통장 지우기">×</button></div>`;
  openSheet(`<h3>통장 태그</h3><p class="note" style="margin:0 0 10px">통장 쪼개기를 한다면 예산안 항목에 "어느 통장에서 나가는지" 작은 태그를 붙일 수 있어요. 표시용이라 잔액 계산은 그대로예요.</p>
    <label class="tgl"><input type="checkbox" id="tgon" ${p.use_tags ? 'checked' : ''}> 예산안에 통장 태그 쓰기</label>
    <div id="tgbox" ${p.use_tags ? '' : 'hidden'}><h2>내 통장 <em>최대 10개</em></h2><div class="list" id="acclist">${(list.length ? list : ['']).map(row).join('')}</div>
      <button class="btn" type="button" id="accadd" style="margin-top:8px">+ 통장 추가</button></div>
    <div class="err" id="tserr" role="alert"></div>
    <button class="btn pri" type="button" id="tssave" style="margin-top:12px">저장</button>`, (r) => {
    $('#tgon', r).onchange = (e) => { $('#tgbox', r).hidden = !e.target.checked; };
    const bindDel = () => r.querySelectorAll('[data-accdel]').forEach((b) => { b.onclick = () => { b.closest('.ar').remove(); }; });
    bindDel();
    $('#accadd', r).onclick = () => {
      if (r.querySelectorAll('[data-accname]').length >= 10) { toast('통장은 최대 10개까지예요'); return; }
      $('#acclist', r).insertAdjacentHTML('beforeend', row('')); bindDel(); [...r.querySelectorAll('[data-accname]')].pop().focus();
    };
    $('#tssave', r).onclick = async () => {
      const names = [...new Set([...r.querySelectorAll('[data-accname]')].map((i) => i.value.trim()).filter(Boolean))].slice(0, 10);
      const use = $('#tgon', r).checked;
      if (use && !names.length) { $('#tserr', r).textContent = '통장 이름을 하나 이상 적어 주세요'; return; }
      const { data, error } = await sb.from('profiles').update({ use_tags: use, accounts: names }).eq('user_id', S.session.user.id).select().single();
      if (error) { $('#tserr', r).textContent = /use_tags|accounts|column|schema cache/i.test(error.message || '') ? '통장 태그용 SQL(008_account_tags.sql)을 Supabase에서 먼저 실행해 주세요' : fail(error); return; }
      S.profile = data; closeSheet(); render(); toast(use ? '예산안 항목에서 "+ 통장"을 눌러 태그를 붙여 보세요' : '통장 태그를 껐어요');
    };
  });
}

function vSummary() {
  const inc = sumKind('income'), fx = sumKind('fixed'), va = sumKind('variable'), sv = sumKind('saving');
  const out = fx + va + sv, left = inc - out;
  const segs = []; let acc = 0; const tot = out || 1;
  for (const k of ['fixed', 'variable', 'saving']) {
    S.items.filter((x) => x.kind === k).forEach((x) => {
      const v = Number(x.amount) + Number(x.carry_in || 0); if (!v) return;
      const a = acc / tot * 360, b = (acc + v) / tot * 360; acc += v;
      segs.push(`${itemColor(x)} ${a}deg ${b}deg`);
    });
  }
  const bg = segs.length ? `conic-gradient(${segs.join(',')})` : 'var(--soft)';
  return `<section class="sum">
    <div class="donut" style="background:${bg}" role="img" aria-label="지출과 저축 예산 비중"><span><span>예산 합계<b>${won(out / 10000)}만</b></span></span></div>
    <div>
      <div class="kv"><span><i style="background:var(--c-income)"></i>예상 수입</span><span class="num">${won(inc)}</span></div>
      <div class="kv"><span><i style="background:var(--c-fixed)"></i>고정지출</span><span class="num">${won(fx)}</span></div>
      <div class="kv"><span><i style="background:var(--c-variable)"></i>변동지출</span><span class="num">${won(va)}</span></div>
      <div class="kv"><span><i style="background:var(--c-saving)"></i>저축/투자</span><span class="num">${won(sv)}</span></div>
      <div class="kv big"><span>남는 돈</span><span class="num ${left < 0 ? 'neg' : ''}">${left < 0 ? '−' : ''}${won(Math.abs(left))}</span></div>
    </div></section>
    ${budgetLocked() ? '' : `<p id="savest" class="savest ${S.save || ''}" role="status">${saveText()}</p>`}
    ${vAccountTotals()}`;
}
const budgetLocked = () => !!S.period && isEnded(S.period);
function vBudget() {
  const lock = budgetLocked();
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
    ${lock ? '<p class="lockmsg">🔒 끝난 기간의 예산안은 바꿀 수 없어요. 그때 세운 예산 기준으로 초과·여유가 기록돼요. 수입·지출 기록은 계속 고칠 수 있어요.</p>' : ''}
    <h2>${kind === 'income' ? '이번 기간 예상 수입' : `내 ${K.label} 예산`}<em>${won(sumKind(kind))}원</em></h2>
    <div class="list">${mine.length ? mine.map((x) => `<div class="it">
        <span class="nm">${x.kind !== 'income' ? `<button type="button" class="cdot" data-color="${esc(x.id)}" style="--c:${itemColor(x)}" aria-label="${esc(x.name)} 색상 바꾸기"></button>` : ''}${esc(x.name)}${tagsOn() && (x.account || !lock) ? (lock ? `<span class="tag">${esc(x.account)}</span>` : `<button type="button" class="tag${x.account ? '' : ' empty'}" data-tag="${esc(x.id)}" aria-label="${esc(x.name)} 통장 태그">${x.account ? esc(x.account) : '+ 통장'}</button>`) : ''}${Number(x.carry_in) > 0 ? `<small>${won(x.amount)} + 이월 ${won(x.carry_in)}</small>` : ''}${(() => { const pv = !lock && prevOf(x); return pv ? `<small class="prev">지난 ${x.kind === 'income' ? '예상' : '예산'} ${won(pv.b)}<br>${''}${x.kind === 'income' ? '받음' : x.kind === 'saving' ? '넣음' : '씀'} ${won(pv.u)}</small>` : ''; })()}</span>
        ${lock ? `<span class="num lockv">${won(x.amount)}</span><span></span>` : `<input class="f num" inputmode="numeric" data-money data-amt="${esc(x.id)}" value="${x.amount ? won(x.amount) : ''}" placeholder="${(() => { const pv = prevOf(x); return pv ? won(pv.b) : '0'; })()}" aria-label="${esc(x.name)} 금액">
        <button class="del" type="button" data-del="${esc(x.id)}" aria-label="${esc(x.name)} 삭제">×</button>`}</div>`).join('')
      : `<div class="empty">${lock ? '이 기간에는 예산안이 없었어요.' : '아래에서 항목을 눌러 추가하세요.'}</div>`}</div>
    ${lock ? '' : `<h2>항목 추가${K.custom ? `<em>기타 ${customN}/${CUSTOM_MAX}</em>` : ''}</h2>
    <div class="chips">${left.map((p) => `<button type="button" data-add="${esc(p)}">+ ${esc(p)}</button>`).join('')}
      ${K.custom ? `<button type="button" class="custom" id="addc" ${customN >= CUSTOM_MAX ? 'disabled' : ''}>+ 기타(직접입력)</button>` : ''}
      ${!left.length && !K.custom ? '<span class="note">모든 항목을 추가했어요.</span>' : ''}</div>
    <p class="note">따로 저장 버튼은 없어요. 금액을 입력하면 자동으로 저장되고, 다음 기간에는 그대로 가져오거나 새로 쓸 수 있어요.</p>`}`;
}
function customSheet(kind) {
  openSheet(`<h3>${KINDS[kind].label} 기타 항목 추가</h3>
    <form id="cf" novalidate><div class="fl"><label for="cn">항목 이름 (30자까지)</label><input class="f" id="cn" maxlength="30" placeholder="${kind === 'saving' ? '예: 코인, 금 투자' : '예: 반려동물'}"></div>
    <div class="err" id="cnerr"></div><button class="btn pri" type="submit">추가</button></form>`, (r) => {
    const i = $('#cn', r); setTimeout(() => i.focus(), 200);
    i.addEventListener('input', () => { $('#cnerr', r).textContent = ''; });
    $('#cf', r).onsubmit = async (e) => {
      e.preventDefault(); const v = i.value.trim();
      if (!v) { $('#cnerr', r).textContent = '이름을 적어 주세요'; return; }
      if (S.items.some((x) => x.kind === kind && x.name === v)) { $('#cnerr', r).textContent = '이미 있는 항목이에요'; return; }
      if (kind === 'saving' && v === CASH) { $('#cnerr', r).textContent = '입출금 통장은 앱이 자동으로 계산해요. 다른 이름을 써 주세요'; return; }
      closeSheet(); await addItem(kind, v, true);
    };
  });
}
/* ---------- 2단계: 수입 · 지출 ---------- */
const itemOf = (id) => S.items.find((x) => x.id === id);
const budgetOf = (x) => Number(x.amount) + Number(x.carry_in || 0);
/** 저축·투자에서 꺼낸 기록(withdraw)은 빼서 순저축으로 계산 */
const sgn = (t) => (t.type === 'withdraw' ? -1 : 1);
const cashSgn = (t) => (t.type === 'expense' ? -1 : 1);
const usedOf = (id) => S.tx.filter((t) => t.item_id === id).reduce((a, t) => a + sgn(t) * Number(t.amount), 0);
const shortWon = (n) => (n >= 10000 ? `${Math.round(n / 1000) / 10}`.replace(/\.0$/, '') + '만' : won(n));
const DOW = '일월화수목금토';
/** 사용률 단계: ~60% 여유, 60~80% 주의, 80~100% 위험, 100% 이상 초과 */
function tier(used, budget) {
  if (!budget) return used > 0 ? ['over', '초과'] : ['none', ''];
  const r = used / budget;
  return r < 0.6 ? ['ok', '여유'] : r < 0.8 ? ['warn', '주의'] : r < 1 ? ['risk', '위험'] : ['over', '초과'];
}
function periodDays() {
  const out = []; const s = parseYmd(S.period.start_date), e = parseYmd(S.period.end_date);
  for (const d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) out.push(new Date(d));
  return out;
}
function defaultDay() {
  const t = ymd(new Date());
  return t >= S.period.start_date && t <= S.period.end_date ? t : S.period.start_date;
}
/** 100$ (132,104₩, 26/12/04 기준) */
function fxText(t) {
  const c = CUR[t.currency]; if (!c || !t.fx_amount) return '';
  const fd = t.fx_date ? parseYmd(t.fx_date) : parseYmd(t.date);
  const f = Number(t.fx_amount).toLocaleString('ko-KR', { maximumFractionDigits: c[3] });
  return `${f}${c[2]} (${won(t.amount)}₩, ${String(fd.getFullYear()).slice(2)}/${pad(fd.getMonth() + 1)}/${pad(fd.getDate())} 기준)`;
}
/** 환율 조회 (Frankfurter, 키 불필요). 실패하면 null */
const fxCache = {};
async function fetchRate(code, date) {
  const k = code + date; if (fxCache[k]) return fxCache[k];
  try {
    const r = await fetch(`https://api.frankfurter.dev/v2/rate/${code}/KRW?date=${date}`);
    if (!r.ok) return null;
    const j = await r.json(); if (!(j && j.rate > 0)) return null;
    return (fxCache[k] = { rate: Number(j.rate), date: j.date || date });
  } catch (e) { return null; }
}
const isSave = (t) => { const it = itemOf(t.item_id); return !!it && it.kind === 'saving'; };
function txRow(t) {
  const it = itemOf(t.item_id), d = parseYmd(t.date), sv = isSave(t);
  return `<button class="tx" type="button" data-tx="${esc(t.id)}">
    <span class="nm">${esc(it ? it.name : '분류 없음')}<small>${S.tab === 'income' ? `${d.getMonth() + 1}/${d.getDate()} · ` : ''}${esc(t.memo || (it ? KINDS[it.kind].label : ''))}</small>${t.currency ? `<small class="fx">${esc(fxText(t))}</small>` : ''}</span>
    <span class="num${t.type === 'withdraw' ? ' wd' : sv ? ' sv' : ''}">${t.type === 'income' ? '+' : t.type === 'withdraw' ? '꺼냄 ↙ ' : sv ? '↗ ' : '−'}${won(t.amount)}</span></button>`;
}

function vIncome() {
  const items = S.items.filter((x) => x.kind === 'income');
  const plan = items.reduce((a, x) => a + budgetOf(x), 0);
  const got = S.tx.filter((t) => t.type === 'income').reduce((a, t) => a + Number(t.amount), 0);
  const list = S.tx.filter((t) => t.type === 'income').slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  if (!items.length) return `<div class="soon"><b>수입 항목이 없어요</b>예산안 탭 → 수입에서 급여 같은 항목을 먼저 추가해 주세요.</div>`;
  return `<section class="hero"><div class="lbl">이번 기간 받은 수입</div>
    <div class="big num">${won(got)}<span> 원</span></div>
    <div class="lbl">예상 ${won(plan)}원 ${plan ? `· ${Math.round(got / plan * 100)}%` : ''}</div>
    <div class="bar"><i style="width:${plan ? Math.min(100, got / plan * 100) : 0}%;background:var(--c-income)"></i></div></section>
    <h2>항목별 수입<em>누르면 기록해요</em></h2>
    <div class="list">${items.map((x) => { const u = usedOf(x.id); return `<button class="row" type="button" data-addtx="${esc(x.id)}">
      <span class="nm">${esc(x.name)}<small>예상 ${won(budgetOf(x))}원</small></span>
      <span class="num">${won(u)}</span><span class="plus" aria-hidden="true">＋</span></button>`; }).join('')}</div>
    <h2>받은 기록<em>${list.length}건</em></h2>
    <div class="list">${list.length ? list.map(txRow).join('') : '<div class="empty">아직 기록이 없어요. 위 항목을 눌러 받은 금액을 적어 주세요.</div>'}</div>
    <p class="note">지난 기간 기록도 위쪽 ‹ 버튼으로 이동해서 고칠 수 있어요.</p>`;
}

function vExpense() {
  return `<div class="seg" role="group" aria-label="지출 보기" style="margin-top:14px">
    <button type="button" data-xtab="cal" aria-pressed="${S.xtab === 'cal'}">달력</button>
    <button type="button" data-xtab="stat" aria-pressed="${S.xtab === 'stat'}">현황</button></div>
    ${S.xtab === 'cal' ? vCalendar() : vStatus()}`;
}
function vCalendar() {
  const days = periodDays(), today = ymd(new Date()); S.day = S.day || defaultDay();
  /* 지출과 저축·투자는 따로 합산 (저축은 돈이 자리를 옮긴 것이라 지출에 넣지 않음) */
  const byDay = {}, svDay = {}, wdDay = {};
  for (const t of S.tx) if (t.type !== 'income') { const m = t.type === 'withdraw' ? wdDay : isSave(t) ? svDay : byDay; m[t.date] = (m[t.date] || 0) + Number(t.amount); }
  const lead = days[0].getDay();
  const cells = Array.from({ length: lead }, () => '<span></span>').concat(days.map((d, i) => {
    const k = ymd(d), v = byDay[k] || 0, sv = svDay[k] || 0, wv = wdDay[k] || 0, lab = (i === 0 || d.getDate() === 1) ? `${d.getMonth() + 1}/${d.getDate()}` : d.getDate();
    return `<button type="button" class="day${k === S.day ? ' sel' : ''}${k === today ? ' today' : ''}${d.getDay() === 0 ? ' sun' : ''}" data-day="${k}" aria-label="${d.getMonth() + 1}월 ${d.getDate()}일 지출 ${won(v)}원${sv ? `, 저축 ${won(sv)}원` : ''}${wv ? `, 꺼냄 ${won(wv)}원` : ''}">
      <b>${lab}</b>${v ? `<i>−${v >= 1e6 ? `${(v / 1e4).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}만` : won(v)}</i>` : ''}${sv || wv ? `<span class="dots" aria-hidden="true">${sv ? '<s class="svdot"></s>' : ''}${wv ? '<s class="wddot"></s>' : ''}</span>` : ''}</button>`;
  })).join('');
  const sel = parseYmd(S.day), list = S.tx.filter((t) => t.type !== 'income' && t.date === S.day);
  const sum = list.filter((t) => !isSave(t)).reduce((a, t) => a + Number(t.amount), 0);
  const ssum = list.filter((t) => isSave(t) && t.type === 'expense').reduce((a, t) => a + Number(t.amount), 0);
  const wsum = list.filter((t) => t.type === 'withdraw').reduce((a, t) => a + Number(t.amount), 0);
  const tot = Object.values(byDay).reduce((a, b) => a + b, 0), stot = Object.values(svDay).reduce((a, b) => a + b, 0), wtot = Object.values(wdDay).reduce((a, b) => a + b, 0);
  return `<p class="note" style="text-align:right">이번 기간 지출 <b class="num" style="color:var(--ink)">${won(tot)}원</b>${stot ? ` · 저축·투자 <b class="num sv">${won(stot)}원</b>` : ''}${wtot ? ` · 꺼냄 <b class="num wd">${won(wtot)}원</b>` : ''}</p>
    <div class="cal"><div class="dow">${[...DOW].map((x) => `<span>${x}</span>`).join('')}</div><div class="grid">${cells}</div></div>
    ${stot || wtot ? '<div class="calleg"><span><s class="svdot"></s>저축 넣은 날</span><span><s class="wddot"></s>저축에서 꺼낸 날</span></div>' : ''}
    <h2>${sel.getMonth() + 1}월 ${sel.getDate()}일 ${DOW[sel.getDay()]}요일<em>지출 ${won(sum)}원${ssum ? ` · 저축 ${won(ssum)}원` : ''}${wsum ? ` · 꺼냄 ${won(wsum)}원` : ''}</em></h2>
    <div class="list">${list.length ? list.map(txRow).join('') : '<div class="empty">이날 지출이 없어요.</div>'}</div>
    <button class="btn pri" type="button" id="addexp" style="margin-top:12px">+ 이날 지출·저축 기록</button>
    ${stot || wtot ? '<p class="note">저축·투자는 지출 합계에 넣지 않아요.</p>' : ''}`;
}
function vStatus() {
  const exp = S.items.filter((x) => x.kind === 'fixed' || x.kind === 'variable');
  const B = exp.reduce((a, x) => a + budgetOf(x), 0), U = exp.reduce((a, x) => a + usedOf(x.id), 0);
  const [tc, tl] = tier(U, B), left = B - U;
  const e = parseYmd(S.period.end_date), t = new Date(); t.setHours(0, 0, 0, 0);
  const inP = ymd(t) >= S.period.start_date && ymd(t) <= S.period.end_date, dl = inP ? Math.round((e - t) / 864e5) + 1 : 0;
  const row = (x) => {
    const b = budgetOf(x), u = usedOf(x.id), sav = x.kind === 'saving';
    const [c, l] = sav ? ['save', b ? `${Math.round(u / b * 100)}%` : ''] : tier(u, b);
    const n = S.tx.filter((t) => t.item_id === x.id).length;
    return `<button type="button" class="st sb" data-itemtx="${esc(x.id)}" aria-label="${esc(x.name)} 사용 내역 보기"><span class="nm">${esc(x.name)}${l ? `<em class="pill t-${c}">${l}</em>` : ''}</span>
      <span class="num">${won(u)}<small> / ${won(b)}${Number(x.carry_in) > 0 ? ` (이월 ${won(x.carry_in)} 포함)` : ''}</small></span>
      <span class="bar sm"><i class="t-${c}" style="width:${b ? Math.min(100, u / b * 100) : (u ? 100 : 0)}%"></i></span>
      <span class="cnt">${n ? `${n}건 ›` : '기록 없음'}</span></button>`;
  };
  const grp = (k) => { const xs = S.items.filter((x) => x.kind === k); return xs.length ? `<h2>${KINDS[k].label}<em>${won(xs.reduce((a, x) => a + usedOf(x.id), 0))} / ${won(xs.reduce((a, x) => a + budgetOf(x), 0))}</em></h2><div class="list">${xs.map(row).join('')}</div>` : ''; };
  if (!S.items.some((x) => x.kind !== 'income')) return `<div class="soon"><b>지출 예산이 없어요</b>예산안 탭에서 지출 항목을 먼저 추가해 주세요.</div>`;
  return `<section class="hero"><div class="lbl">쓸 수 있는 돈 (고정+변동)</div>
    <div class="big num ${left < 0 ? 'neg' : ''}">${left < 0 ? '−' : ''}${won(Math.abs(left))}<span> 원</span></div>
    <div class="lbl">${won(U)} / ${won(B)}원 ${tl ? `<em class="pill t-${tc}">${tl}</em>` : ''}${dl ? ` · ${dl}일 남음, 하루 약 ${won(Math.max(0, left) / dl)}원` : ''}</div>
    <div class="bar"><i class="t-${tc}" style="width:${B ? Math.min(100, U / B * 100) : 0}%"></i></div></section>
    <div class="legend"><span><i class="t-ok"></i>여유 ~60%</span><span><i class="t-warn"></i>주의 60~80%</span><span><i class="t-risk"></i>위험 80~100%</span><span><i class="t-over"></i>초과 100%~</span></div>
    ${grp('fixed')}${grp('variable')}${grp('saving')}${orphanBlock()}
    <p class="note">저축/투자는 목표 대비 납입률이에요.</p>`;
}

/** 분류 없는 기록: 예산 항목이 지워져 연결이 끊긴 기록 */
const orphans = () => S.tx.filter((t) => !t.item_id || !itemOf(t.item_id));
function orphanBlock() {
  const o = orphans(); if (!o.length) return '';
  const sum = o.filter((t) => t.type === 'expense').reduce((a, t) => a + Number(t.amount), 0);
  return `<h2>분류 없는 기록<em>${o.length}건</em></h2><div class="list"><button type="button" class="st sb orph" data-orphans="1">
    <span class="nm">지운 예산 항목의 기록${sum ? `<small>지출 ${won(sum)}원 · 현황 합계에는 빠져 있어요</small>` : ''}</span><span class="cnt">정리하기 ›</span></button></div>`;
}
function orphanSheet() {
  const o = orphans().sort((a, b) => (a.date < b.date ? 1 : -1));
  if (!o.length) { closeSheet(); render(); return; }
  const inc = o.filter((t) => t.type === 'income'), spend = o.filter((t) => t.type !== 'income');
  const pick = (grp, list, key) => {
    if (!list.length) return '';
    const tg = moveTargets(grp, null, list.some((t) => t.type === 'withdraw'));
    return `<div class="mvrow" style="margin-top:10px"><select class="f" id="om${key}" aria-label="옮길 항목">${tg.length ? tg.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} · ${KINDS[x.kind].label}</option>`).join('') : '<option value="">옮길 항목이 없어요</option>'}</select>
      <button class="btn pri" type="button" data-omv="${key}" ${tg.length ? '' : 'disabled'}>${grp === 'income' ? '수입' : '지출·저축'} ${list.length}건 옮기기</button></div>`;
  };
  openSheet(`<h3>분류 없는 기록 ${o.length}건</h3>
    <p class="note" style="margin:0">예산 항목을 지울 때 남겨 둔 기록이에요. 한꺼번에 다른 항목으로 옮기거나, 하나씩 눌러 고치거나 지울 수 있어요.</p>
    ${pick('spend', spend, 's')}${pick('income', inc, 'i')}
    <h2>${o.length}건</h2><div class="list">${o.map(txRow).join('')}</div>`, (r) => {
    r.querySelectorAll('[data-tx]').forEach((b) => { b.onclick = () => { const t = S.tx.find((x) => x.id === b.dataset.tx); if (t) { closeSheet(); setTimeout(() => txSheet({ type: t.type, tx: t }), 250); } }; });
    r.querySelectorAll('[data-omv]').forEach((b) => { b.onclick = async () => {
      const key = b.dataset.omv, to = $('#om' + key, r).value, list = key === 'i' ? inc : spend;
      if (!to) return; b.disabled = true;
      const ids = list.map((t) => t.id);
      const { error } = await sb.from('transactions').update({ item_id: to }).in('id', ids);
      if (error) { b.disabled = false; toast(fail(error)); return; }
      list.forEach((t) => { t.item_id = to; }); toast(`기록 ${ids.length}건을 '${itemOf(to).name}'(으)로 옮겼어요`);
      render(); orphanSheet();
    }; });
  });
}

/** 항목별 사용 내역: 현황에서 항목을 누르면 이번 기간 기록을 날짜순으로 */
function itemTxSheet(id) {
  const x = itemOf(id); if (!x) return;
  const list = S.tx.filter((t) => t.item_id === id).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const b = budgetOf(x), u = usedOf(id), sav = x.kind === 'saving', [c, l] = sav ? ['save', ''] : tier(u, b);
  const left = b - u;
  openSheet(`<h3>${esc(x.name)} <span class="note" style="font-size:14px">${KINDS[x.kind].label}</span></h3>
    <p class="note" style="margin:0 0 6px">${sav ? '이번 기간 순저축' : '이번 기간 사용'} <b class="num" style="color:var(--ink)">${won(u)}원</b> / ${sav ? '목표' : '예산'} ${won(b)}원${l ? ` <em class="pill t-${c}">${l}</em>` : ''}</p>
    ${b ? `<div class="bar"><i class="t-${c}" style="width:${Math.min(100, Math.max(0, u) / b * 100)}%"></i></div>
    <p class="note" style="margin:2px 0 0">${sav ? (left > 0 ? `목표까지 ${won(left)}원 남았어요` : '목표를 채웠어요') : (left >= 0 ? `${won(left)}원 남았어요` : `${won(-left)}원 초과했어요`)}</p>` : ''}
    <h2>${list.length}건</h2>
    <div class="list">${list.length ? list.map((t) => { const d = parseYmd(t.date); return `<button class="tx" type="button" data-itx="${esc(t.id)}">
      <span class="nm">${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}<small>${esc(t.memo || '메모 없음')}</small>${t.currency ? `<small class="fx">${esc(fxText(t))}</small>` : ''}</span>
      <span class="num${t.type === 'withdraw' ? ' wd' : sav ? ' sv' : ''}">${t.type === 'withdraw' ? '꺼냄 ↙ ' : sav ? '↗ ' : '−'}${won(t.amount)}</span></button>`; }).join('') : '<div class="empty">이번 기간에 기록이 없어요.</div>'}</div>
    <button class="btn pri" type="button" id="itadd" style="margin-top:12px">+ ${esc(x.name)} 기록 추가</button>`, (r) => {
    r.querySelectorAll('[data-itx]').forEach((bt) => { bt.onclick = () => { const t = S.tx.find((y) => y.id === bt.dataset.itx); if (!t) return; closeSheet(); setTimeout(() => txSheet({ type: t.type, tx: t }), 250); }; });
    $('#itadd', r).onclick = () => { closeSheet(); setTimeout(() => txSheet({ type: 'expense', itemId: id }), 250); };
  });
}

/* ---------- 메모 자동완성 ---------- */
/** 한글을 자음·모음 단위로 쪼갬: '메가' → 'ㅁㅔㄱㅏ', 겹모음·겹받침도 분해해서 'ㅁ', '멕'처럼 치는 중에도 맞춰 봄 */
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', JONG = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
const SPLIT = { 'ㅘ': 'ㅗㅏ', 'ㅙ': 'ㅗㅐ', 'ㅚ': 'ㅗㅣ', 'ㅝ': 'ㅜㅓ', 'ㅞ': 'ㅜㅔ', 'ㅟ': 'ㅜㅣ', 'ㅢ': 'ㅡㅣ', 'ㄳ': 'ㄱㅅ', 'ㄵ': 'ㄴㅈ', 'ㄶ': 'ㄴㅎ', 'ㄺ': 'ㄹㄱ', 'ㄻ': 'ㄹㅁ', 'ㄼ': 'ㄹㅂ', 'ㄽ': 'ㄹㅅ', 'ㄾ': 'ㄹㅌ', 'ㄿ': 'ㄹㅍ', 'ㅀ': 'ㄹㅎ', 'ㅄ': 'ㅂㅅ' };
function jamo(str) {
  let o = '';
  for (const ch of String(str).toLowerCase()) {
    const c = ch.charCodeAt(0) - 0xac00;
    if (c >= 0 && c < 11172) { const jg = JONG[c % 28].trim(); o += CHO[Math.floor(c / 588)] + (SPLIT[JUNG[Math.floor((c % 588) / 28)]] || JUNG[Math.floor((c % 588) / 28)]) + (SPLIT[jg] || jg); }
    else o += SPLIT[ch] || ch;
  }
  return o.replace(/\s+/g, ' ');
}
/** 이번 기간에 3번 이상 쓴 메모 (고른 항목에서 쓴 메모 먼저) */
function frequentMemos(itemId) {
  const cnt = {}, byItem = {};
  for (const t of S.tx) { const m = (t.memo || '').trim(); if (!m) continue; cnt[m] = (cnt[m] || 0) + 1; (byItem[m] = byItem[m] || {})[t.item_id] = (byItem[m][t.item_id] || 0) + 1; }
  return Object.keys(cnt).filter((m) => cnt[m] >= 3).map((m) => ({ m, n: cnt[m], mine: (byItem[m][itemId] || 0), item: Object.entries(byItem[m]).sort((a, b) => b[1] - a[1])[0][0] }))
    .sort((a, b) => b.mine - a.mine || b.n - a.n);
}
function bindMemoAC(r, getPick, setPick) {
  const inp = $('#tmemo', r), ghost = $('#tghost', r), box = $('#tsug', r);
  let top = null;
  const update = () => {
    const v = inp.value, jv = jamo(v.trim());
    const list = jv ? frequentMemos(getPick()).filter((x) => x.m !== v.trim() && jamo(x.m).startsWith(jv)) : [];
    top = list[0] || null;
    if (top) {
      const exact = top.m.startsWith(v);
      ghost.innerHTML = exact ? `<span class="typed">${esc(v)}</span>${esc(top.m.slice(v.length))}` : `<span class="typed">${esc(v)}</span> ${esc(top.m)}`;
      box.hidden = false;
      box.innerHTML = list.slice(0, 3).map((x, k) => `<button type="button" data-memo="${k}">${esc(x.m)}<small> ${x.n}회</small></button>`).join('') + '<span class="note">눌러서 입력</span>';
      box.querySelectorAll('[data-memo]').forEach((b) => { b.onmousedown = (e) => e.preventDefault(); b.onclick = () => accept(list[+b.dataset.memo]); });
    } else { ghost.innerHTML = ''; box.hidden = true; box.innerHTML = ''; }
  };
  const accept = (x) => {
    if (!x) return;
    inp.value = x.m; ghost.innerHTML = ''; box.hidden = true;
    if (!getPick() && x.item && itemOf(x.item)) setPick(x.item);
    inp.focus();
  };
  inp.addEventListener('input', update);
  inp.addEventListener('compositionupdate', () => setTimeout(update, 0));
  inp.addEventListener('blur', () => setTimeout(() => { ghost.innerHTML = ''; }, 150));
  inp.addEventListener('focus', update);
  inp.addEventListener('keydown', (e) => {
    if (!top || e.isComposing) return;
    if (e.key === 'Tab' || e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); accept(top); }
  });
}

/** 수입·지출 기록 추가/수정 시트 */
function txSheet({ type, itemId = null, date = null, tx = null }) {
  let wd = type === 'withdraw'; if (wd) type = 'expense';
  const kinds = type === 'income' ? ['income'] : ['fixed', 'variable', 'saving'];
  let pick = tx ? tx.item_id : itemId;
  const d0 = tx ? tx.date : (date || defaultDay());
  const chips = kinds.map((k) => { const xs = S.items.filter((x) => x.kind === k); return xs.length ? `<div class="fl" style="margin:8px 0"><label>${KINDS[k].label}</label><div class="chips pick">${xs.map((x) => `<button type="button" data-pick="${esc(x.id)}" aria-pressed="${x.id === pick}">${esc(x.name)}</button>`).join('')}</div></div>` : ''; }).join('');
  if (!chips) { toast(`예산안에 ${type === 'income' ? '수입' : '지출'} 항목을 먼저 추가해 주세요`); return; }
  openSheet(`<h3>${tx ? '기록 고치기' : type === 'income' ? '수입 기록' : '지출·저축 기록'}</h3>
    <form id="txf" novalidate>
      <div class="fl"><label for="tcur">통화</label><select class="f" id="tcur"><option value="">원화 (₩)</option>${CURRENCIES.map((c) => `<option value="${c[0]}" ${tx && tx.currency === c[0] ? 'selected' : ''}>${c[1]} (${c[0]})</option>`).join('')}</select></div>
      <div class="fl"><label for="tamt" id="tamtl">금액 (12000+4500처럼 더해서 적어도 돼요)</label><input class="f amt num" id="tamt" data-money inputmode="decimal" autocomplete="off" value="${tx ? (tx.currency ? Number(tx.fx_amount).toLocaleString('en-US', { maximumFractionDigits: 4 }) : won(tx.amount)) : ''}" placeholder="0"></div>
      <div class="fxbox" id="fxbox" hidden><p class="note" id="fxinfo" style="margin:0 0 8px">환율을 불러오는 중…</p>
        <label for="tkrw" class="note" style="margin:0">원화 금액 (은행에서 실제 낸 돈으로 고칠 수 있어요)</label><input class="f num" id="tkrw" data-money inputmode="numeric" style="margin-top:6px;text-align:right" value="${tx && tx.currency ? won(tx.amount) : ''}" placeholder="0"></div>
      ${chips}
      ${type === 'expense' ? `<div class="fl" id="wdbox" hidden><label>저축·투자</label><div class="seg" role="group" aria-label="넣기 또는 꺼내기">
        <button type="button" data-wd="0" aria-pressed="${!wd}">넣기 (저축)</button><button type="button" data-wd="1" aria-pressed="${wd}">꺼내기</button></div>
        <p class="note" id="wdnote" style="margin:4px 0 0"></p></div>` : ''}
      <div class="fl"><label for="tdate">날짜</label><input class="f" type="date" id="tdate" value="${d0}" min="${S.period.start_date}" max="${S.period.end_date}"></div>
      <div class="fl"><label for="tmemo">메모</label><div class="ac"><input class="f" id="tmemo" autocomplete="off" maxlength="100" value="${esc(tx ? tx.memo || '' : '')}" placeholder="${type === 'income' ? '예: 12월 급여' : '예: 점심, 다이소'}"><span class="ghost" id="tghost" aria-hidden="true"></span></div>
        <div class="acs" id="tsug" hidden></div></div>
      <div class="err" id="terr" role="alert"></div>
      <div class="btns"><button class="btn pri" type="submit" id="tsave">${tx ? '고치기' : '저장'}</button>${tx ? '<button class="btn dan" type="button" id="tdel">삭제</button>' : ''}</div>
    </form>`, (r) => {
    const amt = $('#tamt', r), err = $('#terr', r), cur = $('#tcur', r), krw = $('#tkrw', r), box = $('#fxbox', r), info = $('#fxinfo', r);
    let fx = tx && tx.currency ? { rate: Number(tx.fx_rate), date: tx.fx_date } : null, manual = !!(tx && tx.currency), seq = 0;
    if (!tx) setTimeout(() => amt.focus(), 250);
    const fxAmt = () => { const v = parseFloat(amt.value.replace(/[,\s]/g, '')); return v > 0 ? v : 0; };
    const showFx = () => {
      const c = CUR[cur.value]; if (!c) return;
      if (!fx) { info.textContent = '환율을 불러오지 못했어요. 원화 금액을 직접 적어 주세요.'; return; }
      const fd = parseYmd(fx.date);
      info.textContent = `1${c[2]} = ${fx.rate.toLocaleString('ko-KR', { maximumFractionDigits: 4 })}원 (${fd.getMonth() + 1}/${fd.getDate()} 기준)`;
      if (!manual && fxAmt()) krw.value = won(fxAmt() * fx.rate);
    };
    const refreshFx = async () => {
      const code = cur.value; box.hidden = !code;
      $('#tamtl', r).textContent = code ? `외화 금액 (${CUR[code][1]})` : '금액 (12000+4500처럼 더해서 적어도 돼요)';
      if (!code) return;
      const n = ++seq; info.textContent = '환율을 불러오는 중…';
      const got = await fetchRate(code, $('#tdate', r).value || d0);
      if (n !== seq) return; fx = got; showFx();
    };
    cur.addEventListener('change', () => { manual = false; fmtMoney(amt); refreshFx(); });
    $('#tdate', r).addEventListener('change', () => { if (cur.value) { manual = false; refreshFx(); } });
    krw.addEventListener('input', () => { manual = true; err.textContent = ''; });
    amt.addEventListener('input', () => { err.textContent = ''; if (cur.value) showFx(); });
    if (tx && tx.currency) { box.hidden = false; $('#tamtl', r).textContent = `외화 금액 (${CUR[tx.currency] ? CUR[tx.currency][1] : tx.currency})`; showFx(); }
    const wdBox = $('#wdbox', r);
    const syncWd = () => {
      if (!wdBox) return; const it = itemOf(pick), sav = !!it && it.kind === 'saving';
      wdBox.hidden = !sav; if (!sav) wd = false;
      wdBox.querySelectorAll('[data-wd]').forEach((x) => x.setAttribute('aria-pressed', String((x.dataset.wd === '1') === wd)));
      $('#wdnote', r).textContent = sav ? (wd ? `${it.name}에서 꺼내 입출금 통장으로 옮긴 돈이에요. 수입이 아니라서 수입 합계에는 안 들어가고, ${it.name} 저축액에서 빠져요.` : `입출금 통장에서 ${it.name}(으)로 옮긴 돈이에요.`) : '';
    };
    if (wdBox) wdBox.querySelectorAll('[data-wd]').forEach((b) => { b.onclick = () => { wd = b.dataset.wd === '1'; syncWd(); }; });
    r.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => { pick = b.dataset.pick; r.querySelectorAll('[data-pick]').forEach((x) => x.setAttribute('aria-pressed', x === b)); err.textContent = ''; syncWd(); }; });
    syncWd();
    bindMemoAC(r, () => pick, (id) => { pick = id; r.querySelectorAll('[data-pick]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.pick === id))); syncWd(); });
    $('#txf', r).onsubmit = async (e) => {
      e.preventDefault();
      const code = cur.value;
      let v, extra = {};
      if (code) {
        const f = fxAmt(); if (!f) { err.textContent = '외화 금액을 숫자로 적어 주세요'; return; }
        v = parseAmt(krw.value); if (!(v > 0)) { err.textContent = '원화 금액을 적어 주세요'; return; }
        extra = { currency: code, fx_amount: f, fx_rate: Math.round(v / f * 1e6) / 1e6, fx_date: fx ? fx.date : ($('#tdate', r).value || d0) };
      } else {
        const raw = amt.value.replace(/[,\s원]/g, '');
        v = /^\d+(\+\d+)*$/.test(raw) ? raw.split('+').reduce((a, x) => a + parseInt(x, 10), 0) : NaN;
        if (!(v > 0)) { err.textContent = '금액을 숫자로 적어 주세요'; return; }
        if (tx && tx.currency) extra = { currency: null, fx_amount: null, fx_rate: null, fx_date: null };
      }
      if (!pick) { err.textContent = '항목을 골라 주세요'; return; }
      const dt = $('#tdate', r).value || d0;
      if (dt < S.period.start_date || dt > S.period.end_date) { err.textContent = '이 기간 안의 날짜를 골라 주세요'; return; }
      const pit = itemOf(pick), ttype = type === 'income' ? 'income' : (wd && pit && pit.kind === 'saving' ? 'withdraw' : 'expense');
      const row = { amount: v, item_id: pick, date: dt, memo: $('#tmemo', r).value.trim() || null, type: ttype, ...extra };
      $('#tsave', r).disabled = true;
      const res = tx ? await sb.from('transactions').update(row).eq('id', tx.id).select().single()
        : await sb.from('transactions').insert({ ...row, period_id: S.period.id }).select().single();
      if (res.error) {
        const em = res.error.message || '';
        err.textContent = /type_check|violates check/i.test(em) && ttype === 'withdraw' ? '꺼내기 기능용 SQL(006_withdraw.sql)을 Supabase에서 먼저 실행해 주세요'
          : /currency|fx_|column|schema cache/i.test(em) ? '외화 기능용 SQL(002_fx.sql)을 Supabase에서 먼저 실행해 주세요' : fail(res.error);
        $('#tsave', r).disabled = false; return;
      }
      if (tx) Object.assign(tx, res.data); else S.tx.push(res.data);
      S.tx.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      if (type === 'expense') S.day = dt;
      closeSheet(); render();
      const it = itemOf(pick); toast(`${it ? it.name : ''} ${won(v)}원 ${ttype === 'withdraw' ? '꺼냄으로 ' : ''}${tx ? '고쳤어요' : '기록했어요'}`);
    };
    const del = $('#tdel', r);
    if (del) del.onclick = async () => {
      const { error } = await sb.from('transactions').delete().eq('id', tx.id);
      if (error) { err.textContent = fail(error); return; }
      const i = S.tx.findIndex((x) => x.id === tx.id); S.tx.splice(i, 1); closeSheet(); render();
      toast('기록을 지웠어요', async () => {
        const { id, created_at, ...rest } = tx;
        const { data, error: e2 } = await sb.from('transactions').insert({ id, ...rest }).select().single();
        if (e2) { toast(fail(e2)); return; }
        S.tx.splice(i, 0, data); render();
      });
    };
  });
}

/* ---------- 3단계: 기록보기 · 이월 ---------- */
/** 모든 기간의 예산 항목·기록을 불러와 기간별로 묶음 */
/* ---------- 시작 자산 ---------- */
async function loadOpening() {
  const { data, error } = await sb.from('opening_assets').select('*').order('created_at');
  S.openingMissing = !!error; S.opening = error ? [] : (data || []);
}
const CASH = '입출금 통장';
const ASSET_NAMES = KINDS.saving.presets;
const FORM_NAMES = [CASH, ...ASSET_NAMES];
function assetFormHtml() {
  const by = Object.fromEntries((S.opening || []).map((x) => [x.name, x]));
  const custom = (S.opening || []).filter((x) => !FORM_NAMES.includes(x.name));
  const fx = by['외화'];
  const row = (n) => n === '외화' ? `<div class="ar fx" data-oa="외화"><span class="nm">외화</span>
      <div class="fxr"><select class="f" data-ocur aria-label="외화 통화"><option value="">통화 선택</option>${CURRENCIES.map((c) => `<option value="${c[0]}" ${fx && fx.currency === c[0] ? 'selected' : ''}>${c[1]}</option>`).join('')}</select>
      <input class="f num" data-money data-ofx inputmode="decimal" placeholder="외화 금액" aria-label="외화 금액" value="${fx && fx.fx_amount ? Number(fx.fx_amount).toLocaleString('en-US', { maximumFractionDigits: 4 }) : ''}"></div>
      <input class="f num" data-money data-oamt inputmode="numeric" placeholder="원화 금액" aria-label="외화 원화 금액" value="${fx && fx.amount ? won(fx.amount) : ''}"><small class="note" data-ofxinfo></small></div>`
    : `<div class="ar" data-oa="${esc(n)}"><span class="nm">${esc(n)}${n === CASH ? '<small class="note" style="display:block;margin:0">월급 받는 통장, 이번 기간 시작 전 잔액</small>' : ''}</span><input class="f num" data-money data-oamt inputmode="numeric" placeholder="0" aria-label="${esc(n)} 금액" value="${by[n] && by[n].amount ? won(by[n].amount) : ''}"></div>`;
  const crow = (x) => `<div class="ar" data-oa=""><input class="f" data-oname maxlength="30" placeholder="자산 이름 (예: 입출금 통장)" value="${esc(x ? x.name : '')}" aria-label="자산 이름"><input class="f num" data-money data-oamt inputmode="numeric" placeholder="0" aria-label="금액" value="${x && x.amount ? won(x.amount) : ''}"></div>`;
  return `<div class="list" id="oalist">${FORM_NAMES.map(row).join('')}${custom.map(crow).join('')}</div>
    <button class="btn" type="button" id="oaadd" style="margin-top:8px">+ 기타 자산 추가 (예: 입출금 통장, 코인)</button>
    <template id="oatpl">${crow(null)}</template>`;
}
function bindAssetForm(r) {
  const fxRow = r.querySelector('[data-oa="외화"]'), info = fxRow.querySelector('[data-ofxinfo]');
  let manual = !!(S.opening || []).find((x) => x.name === '외화' && x.amount);
  const upd = async () => {
    const code = fxRow.querySelector('[data-ocur]').value, f = parseFloat(fxRow.querySelector('[data-ofx]').value.replace(/,/g, ''));
    if (!code || !(f > 0)) { info.textContent = ''; return; }
    const got = await fetchRate(code, ymd(new Date()));
    if (!got) { info.textContent = '환율을 불러오지 못했어요. 원화 금액을 직접 적어 주세요.'; return; }
    info.textContent = `오늘 환율 1${CUR[code][2]} = ${got.rate.toLocaleString('ko-KR', { maximumFractionDigits: 4 })}원으로 계산했어요`;
    if (!manual) fxRow.querySelector('[data-oamt]').value = won(f * got.rate);
  };
  fxRow.querySelector('[data-ocur]').addEventListener('change', () => { manual = false; upd(); });
  fxRow.querySelector('[data-ofx]').addEventListener('input', () => { manual = false; upd(); });
  fxRow.querySelector('[data-oamt]').addEventListener('input', () => { manual = true; });
  $('#oaadd', r).onclick = () => {
    const n = r.querySelectorAll('[data-oname]').length;
    if (n >= CUSTOM_MAX) { toast('기타 자산은 최대 10개까지예요'); return; }
    $('#oalist', r).insertAdjacentHTML('beforeend', $('#oatpl', r).innerHTML);
    const last = [...r.querySelectorAll('[data-oname]')].pop(); if (last) last.focus();
  };
}
/** 폼 내용을 저장: 금액 있는 항목은 추가/수정, 비운 항목은 삭제 */
async function saveAssetForm(r) {
  const rows = [], seen = new Set();
  for (const el of r.querySelectorAll('[data-oa]')) {
    const name = (el.dataset.oa || (el.querySelector('[data-oname]') || {}).value || '').trim().slice(0, 30);
    const amount = parseAmt(el.querySelector('[data-oamt]').value);
    if (Number.isNaN(amount)) throw new Error(`${name || '기타 자산'} 금액을 숫자로 적어 주세요`);
    if (!name || !amount) continue;
    if (seen.has(name)) throw new Error(`'${name}' 이름이 두 번 있어요`);
    seen.add(name);
    const row = { name, amount, currency: null, fx_amount: null, as_of: ymd(new Date()) };
    if (name === '외화') { const c = el.querySelector('[data-ocur]').value, f = parseFloat(el.querySelector('[data-ofx]').value.replace(/,/g, '')); if (c && f > 0) { row.currency = c; row.fx_amount = f; } }
    rows.push(row);
  }
  if (rows.length) { const { error } = await sb.from('opening_assets').upsert(rows, { onConflict: 'user_id,name' }); if (error) throw error; }
  const gone = (S.opening || []).filter((x) => !seen.has(x.name));
  for (const x of gone) { const { error } = await sb.from('opening_assets').delete().eq('id', x.id); if (error) throw error; }
  await loadOpening();
}
const assetErr = (e) => (/opening_assets|schema cache|relation/i.test((e && e.message) || '') ? '시작 자산용 SQL(003_opening_assets.sql)을 Supabase에서 먼저 실행해 주세요' : (e && /금액을|이름이/.test(e.message) ? e.message : fail(e)));
function vAssetsPage() {
  return `<main class="auth">
    <h1 class="brand" style="font-size:30px">이미 모아 둔 자산이 있나요?</h1>
    <p class="tag">지금 갖고 있는 금액을 적어 두면 기록보기에서 총자산으로 함께 보여줘요. 나중에 설정에서 언제든 고칠 수 있어요.</p>
    <form id="oaf" novalidate>${assetFormHtml()}<div class="err" id="oaerr" role="alert"></div>
      <button class="btn pri" type="submit" id="oago" style="margin-top:12px">저장하고 시작하기</button></form>
    <button class="btn" type="button" id="oaskip" style="margin-top:8px;border:0;background:none;color:var(--mute)">건너뛰기</button>
  </main>`;
}
function assetsSheet() {
  if (S.openingMissing) { toast('시작 자산용 SQL(003_opening_assets.sql)을 Supabase에서 먼저 실행해 주세요'); return; }
  openSheet(`<h3>시작 자산</h3><p class="note" style="margin:0 0 10px">앱을 쓰기 전에 이미 모아 둔 자산이에요. 금액을 지우면 목록에서 빠져요.</p>
    <form id="oaf2" novalidate>${assetFormHtml()}<div class="err" id="oaerr2" role="alert"></div><button class="btn pri" type="submit" style="margin-top:12px">저장</button></form>`, (r) => {
    bindAssetForm(r);
    $('#oaf2', r).onsubmit = async (e) => {
      e.preventDefault();
      try { await saveAssetForm(r); closeSheet(); S.all = null; render(); toast('시작 자산을 저장했어요'); }
      catch (x) { $('#oaerr2', r).textContent = assetErr(x); }
    };
  });
}

async function loadAll() {
  await loadOpening();
  const [a, b] = await Promise.all([sb.from('budget_items').select('*'), sb.from('transactions').select('*')]);
  if (a.error) throw a.error; if (b.error) throw b.error;
  await loadPeriods();
  const v = await sb.from('asset_valuations').select('*');
  S.valsMissing = !!v.error;
  S.all = { items: a.data || [], tx: b.data || [], vals: v.error ? [] : (v.data || []) };
}

/* ---------- 자산 장부: 원금(시작 자산 + 저축) · 평가액 · 수익 ---------- */
S.rates = {};
/** 오늘 환율이 필요한 통화를 불러오고, 다 받으면 다시 그림 */
function needRates(codes) {
  const today = ymd(new Date()), miss = codes.filter((c) => !(c in S.rates));
  if (!miss.length) return;
  for (const c of miss) S.rates[c] = null;
  Promise.all(miss.map((c) => fetchRate(c, today).then((r) => { S.rates[c] = r ? r.rate : 0; }))).then(() => { if (S.tab === 'history') render(); });
}
function assetBook() {
  const start = Object.fromEntries(S.periods.map((p) => [p.id, p.start_date]));
  const item = Object.fromEntries(S.all.items.filter((x) => x.kind === 'saving').map((x) => [x.id, x.name]));
  const book = {};
  const get = (n) => (book[n] = book[n] || { name: n, opening: 0, deposits: [], fx: {}, krwOnly: 0 });
  for (const o of S.opening || []) {
    const b = get(o.name); b.opening = Number(o.amount); b.o = o;
    if (o.currency && o.fx_amount) b.fx[o.currency] = (b.fx[o.currency] || 0) + Number(o.fx_amount); else b.krwOnly += Number(o.amount);
  }
  for (const t of S.all.tx) {
    const n = item[t.item_id]; if (!n) continue;
    const b = get(n), g = sgn(t); b.deposits.push({ amt: g * Number(t.amount), start: start[t.period_id] || '' });
    if (t.currency && t.fx_amount) b.fx[t.currency] = (b.fx[t.currency] || 0) + g * Number(t.fx_amount); else b.krwOnly += g * Number(t.amount);
  }
  /* 입출금 통장: 시작 잔액 + 기간별 (수입 − 지출·저축 이체) */
  const flow = {};
  for (const t of S.all.tx) { const k = start[t.period_id] || ''; flow[k] = (flow[k] || 0) + cashSgn(t) * Number(t.amount); }
  if (S.all.tx.length || book[CASH]) {
    const c = get(CASH); c.cash = true; c.fx = {}; c.krwOnly = 0;
    c.deposits = Object.entries(flow).map(([k, amt]) => ({ amt, start: k }));
  }
  const vals = S.all.vals || [];
  for (const b of Object.values(book)) {
    b.principal = b.opening + b.deposits.reduce((a, d) => a + d.amt, 0);
    b.isFx = !b.cash && Object.keys(b.fx).length > 0;
    if (b.isFx) {
      const codes = Object.keys(b.fx); needRates(codes);
      const ready = codes.every((c) => S.rates[c] > 0);
      b.value = ready ? Math.round(b.krwOnly + codes.reduce((a, c) => a + b.fx[c] * S.rates[c], 0)) : b.principal;
      b.how = ready ? 'fx' : 'fxwait';
    } else {
      const mine = vals.filter((v) => v.name === b.name).map((v) => ({ ...v, start: start[v.period_id] || '' })).sort((a, c) => (a.start < c.start ? 1 : -1));
      const last = mine[0];
      if (last) { b.value = Number(last.value) + b.deposits.filter((d) => d.start > last.start).reduce((a, d) => a + d.amt, 0); b.how = 'val'; b.valAt = last.start; }
      else { b.value = b.principal; b.how = 'principal'; }
    }
    b.gain = b.value - b.principal;
  }
  return Object.values(book).filter((b) => b.principal || b.value || b.cash).sort((a, c) => (c.cash ? 1 : 0) - (a.cash ? 1 : 0) || c.value - a.value);
}
/** 기간 p 끝 시점의 원금 (그 기간까지 넣은 돈) */
function principalAt(name, p) {
  if (name === CASH) {
    const st = Object.fromEntries(S.periods.map((x) => [x.id, x.start_date]));
    const o = (S.opening || []).find((x) => x.name === CASH);
    return (o ? Number(o.amount) : 0) + S.all.tx.filter((t) => (st[t.period_id] || '') <= p.start_date).reduce((a, t) => a + cashSgn(t) * Number(t.amount), 0);
  }
  const start = Object.fromEntries(S.periods.map((x) => [x.id, x.start_date]));
  const ids = new Set(S.all.items.filter((x) => x.kind === 'saving' && x.name === name).map((x) => x.id));
  const o = (S.opening || []).find((x) => x.name === name);
  return (o ? Number(o.amount) : 0) + S.all.tx.filter((t) => ids.has(t.item_id) && (start[t.period_id] || '') <= p.start_date).reduce((a, t) => a + sgn(t) * Number(t.amount), 0);
}
/* ---------- 기간 말 총자산 (기간별 증감용) ---------- */
S.ratesAt = {};
function rateAt(code, date) {
  const k = code + date;
  if (!(k in S.ratesAt)) { S.ratesAt[k] = null; fetchRate(code, date).then((r) => { S.ratesAt[k] = r ? r.rate : 0; if (S.tab === 'history') render(); }); }
  return S.ratesAt[k];
}
/** 기간 p 끝 시점 총자산: 그 기간까지의 평가액(있으면) + 이후 입금, 없으면 원금. 외화는 기간 말(진행 중이면 오늘) 환율 */
/** 총자산에서 뺄 자산 이름들 (프로필에 저장) */
const hiddenSet = () => new Set((S.profile && S.profile.hidden_assets) || []);
function totalAt(p) {
  const start = Object.fromEntries(S.periods.map((x) => [x.id, x.start_date]));
  const upto = (pid) => (start[pid] || '') <= p.start_date;
  const item = Object.fromEntries(S.all.items.filter((x) => x.kind === 'saving').map((x) => [x.id, x.name]));
  const names = new Set([...(S.opening || []).map((o) => o.name), ...Object.values(item)]);
  if (S.all.tx.length) names.add(CASH);
  const today = ymd(new Date()), date = p.end_date < today ? p.end_date : today;
  let total = 0; const H = hiddenSet();
  for (const n of names) {
    if (H.has(n)) continue;
    const o = (S.opening || []).find((x) => x.name === n), deps = [], fx = {};
    let krw = 0, fxCost = 0;
    if (o) { if (n !== CASH && o.currency && o.fx_amount) { fx[o.currency] = (fx[o.currency] || 0) + Number(o.fx_amount); fxCost += Number(o.amount); } else krw += Number(o.amount); }
    for (const t of S.all.tx) {
      if (!upto(t.period_id)) continue;
      if (n === CASH) deps.push({ amt: cashSgn(t) * Number(t.amount), start: start[t.period_id] });
      else if (item[t.item_id] === n) {
        const g = sgn(t); deps.push({ amt: g * Number(t.amount), start: start[t.period_id] });
        if (t.currency && t.fx_amount) { fx[t.currency] = (fx[t.currency] || 0) + g * Number(t.fx_amount); fxCost += g * Number(t.amount); } else krw += g * Number(t.amount);
      }
    }
    const codes = Object.keys(fx);
    if (codes.length) {
      const rs = codes.map((c) => rateAt(c, date));
      total += rs.every((r) => r > 0) ? Math.round(krw + codes.reduce((a, c, i) => a + fx[c] * rs[i], 0)) : krw + fxCost;
      continue;
    }
    const vals = (S.all.vals || []).filter((v) => v.name === n && upto(v.period_id)).map((v) => ({ ...v, start: start[v.period_id] })).sort((a, b) => (a.start < b.start ? 1 : -1));
    const last = vals[0];
    total += last ? Number(last.value) + deps.filter((d) => d.start > last.start).reduce((a, d) => a + d.amt, 0)
      : (o && n !== CASH ? Number(o.amount) : o ? Number(o.amount) : 0) + deps.reduce((a, d) => a + d.amt, 0);
  }
  return total;
}
const manWon = (n) => `${(n / 1e4).toLocaleString('ko-KR', { maximumFractionDigits: n >= 1e7 ? 0 : 1 })}만`;
const signWon = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${won(Math.abs(n))}`;
const pct = (g, b) => (b ? `${g > 0 ? '+' : g < 0 ? '−' : ''}${(Math.abs(g) / b * 100).toFixed(1)}%` : '');
const isEnded = (p) => p.end_date < ymd(new Date());
function periodStats(p) {
  const items = S.all.items.filter((x) => x.period_id === p.id), tx = S.all.tx.filter((t) => t.period_id === p.id);
  const used = (id) => tx.filter((t) => t.item_id === id).reduce((a, t) => a + sgn(t) * Number(t.amount), 0);
  const rows = items.map((x) => { const b = budgetOf(x), u = used(x.id); return { x, b, u, left: b - u }; });
  const sum = (ks, f) => rows.filter((r) => ks.includes(r.x.kind)).reduce((a, r) => a + f(r), 0);
  const inc = tx.filter((t) => t.type === 'income').reduce((a, t) => a + Number(t.amount), 0);
  const expB = sum(['fixed', 'variable'], (r) => r.b), expU = sum(['fixed', 'variable'], (r) => r.u);
  const savB = sum(['saving'], (r) => r.b), savU = sum(['saving'], (r) => r.u);
  const carryable = rows.filter((r) => (r.x.kind === 'fixed' || r.x.kind === 'variable') && r.left > 0 && !Number(r.x.carried_out));
  return { p, rows, inc, expB, expU, savB, savU, carryable, carriedOut: rows.reduce((a, r) => a + Number(r.x.carried_out || 0), 0), ended: isEnded(p), empty: !items.length && !tx.length };
}
function vHistory() {
  if (!S.all) {
    loadAll().then(render).catch((e) => toast(fail(e)));
    return '<div class="soon">기록을 불러오는 중…</div>';
  }
  const stats = S.periods.slice().reverse().map(periodStats).filter((x) => !x.empty);
  const opening = (S.opening || []).reduce((a, x) => a + Number(x.amount), 0);
  if (!stats.length && !opening) return '<div class="soon"><b>아직 기록이 없어요</b>예산안을 쓰고 지출을 기록하면 기간별로 여기에 쌓여요.<br><br><button class="btn" type="button" id="oaedit" style="width:auto">이미 모아 둔 자산 입력하기</button></div>';
  const done = stats.filter((x) => x.ended && x.inc);
  const rate = done.length ? done.reduce((a, x) => a + (x.inc - x.expU) / x.inc, 0) / done.length : null;
  const totalSave = stats.reduce((a, x) => a + x.savU, 0);
  const book = assetBook(), H = hiddenSet(), shown = book.filter((b) => !H.has(b.name)), nOff = book.length - shown.length;
  const inv = shown.filter((b) => !b.cash), cashB = shown.find((b) => b.cash);
  const V = shown.reduce((a, b) => a + b.value, 0), P = inv.reduce((a, b) => a + b.principal, 0), G = inv.reduce((a, b) => a + b.gain, 0);
  const howTxt = (b) => b.cash ? (b.how === 'val' ? `${(() => { const vp = S.periods.find((x) => x.start_date === b.valAt); const e = vp ? parseYmd(vp.end_date) : parseYmd(b.valAt); return `${e.getMonth() + 1}/${e.getDate()}`; })()} 실제 잔액 + 이후 수입·지출` : '시작 잔액 + 수입 − 지출 − 저축 + 꺼낸 돈') : b.how === 'fx' ? `오늘 환율 · ${Object.entries(b.fx).map(([c, f]) => `${Number(f).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}${CUR[c] ? CUR[c][2] : c}`).join(' ')}` : b.how === 'fxwait' ? '환율 불러오는 중' : b.how === 'val' ? `${(() => { const vp = S.periods.find((x) => x.start_date === b.valAt); const e = vp ? parseYmd(vp.end_date) : parseYmd(b.valAt); return `${e.getMonth() + 1}/${e.getDate()}`; })()} 평가액 + 이후 저축` : '원금 기준 (평가액 미입력)';
  return `<section class="hero"><div class="lbl">총 자산 (평가액 기준${nOff ? ` · ${nOff}개 제외` : ''})</div>
    <div class="big num">${won(V)}<span> 원</span></div>
    <div class="lbl">${cashB ? `입출금 통장 ${won(cashB.value)}원 · ` : ''}저축·투자 원금 ${won(P)}원 · 수익 <span class="${G < 0 ? 'neg' : G > 0 ? 'pos' : ''}">${signWon(G)}원 ${pct(G, P)}</span>${rate != null ? ` · 평균 저축률 ${Math.round(rate * 100)}%` : ''}</div></section>
    ${book.length ? `<h2>자산별<em><button type="button" class="lnk" id="hidpick">총자산에 넣을 자산 고르기</button> · <button type="button" class="lnk" id="oaedit">시작 자산 수정</button></em></h2><div class="list">${book.map((b) => `<div class="st${H.has(b.name) ? ' off' : ''}"><span class="nm">${esc(b.name)}${H.has(b.name) ? '<em class="pill t-none">총자산 제외</em>' : ''}<small class="how">${esc(howTxt(b))}</small></span>
      <span class="num ${b.value < 0 ? 'neg' : ''}">${b.value < 0 ? '−' : ''}${won(Math.abs(b.value))}${b.cash ? (b.gain ? `<small class="sub">기록과 차이 ${signWon(b.gain)}</small>` : '') : `<small class="sub">원금 ${won(b.principal)}${b.gain ? ` · <span class="${b.gain < 0 ? 'neg' : 'pos'}">${signWon(b.gain)} ${pct(b.gain, b.principal)}</span>` : ''}</small>`}</span></div>`).join('')}</div>`
      : `<p class="note"><button type="button" class="lnk" id="oaedit">이미 모아 둔 자산 입력하기</button></p>`}
    <p class="note">외화는 오늘 환율로 자동 계산돼요. CMA·ETF·주식 등은 기간 카드를 눌러 기간 말 평가액을 적으면 반영돼요.</p>
    ${(() => {
      if (!stats.length) return '';
      const chron = stats.slice().reverse(), base = (S.opening || []).filter((o) => !H.has(o.name)).reduce((a, o) => a + Number(o.amount), 0);
      const pts = [{ lab: '시작', v: base }].concat(chron.map((x) => ({ lab: `${parseYmd(x.p.start_date).getMonth() + 1}월`, v: totalAt(x.p), on: !x.ended })));
      for (let k = 0; k < chron.length; k++) chron[k].T = pts[k + 1].v, chron[k].prev = pts[k].v, chron[k].first = k === 0;
      const mx = Math.max(1, ...pts.map((q) => Math.abs(q.v)));
      return `<h2>총자산 추이<em>기간 말 기준</em></h2>
        <div class="tchart" role="img" aria-label="기간별 총자산 막대 그래프">${pts.slice(-12).map((q) => `<div class="${q.on ? 'on' : ''}"><small class="num">${manWon(q.v)}</small><i style="height:${Math.max(3, Math.abs(q.v) / mx * 100)}%"></i><span>${q.lab}${q.on ? '·진행' : ''}</span></div>`).join('')}</div>
        <h2>기간별 기록</h2>`;
    })()}
    ${stats.map((x) => {
      const s = parseYmd(x.p.start_date), e = parseYmd(x.p.end_date), [c, l] = tier(x.expU, x.expB);
      const can = x.ended ? x.carryable.reduce((a, r) => a + r.left, 0) : 0;
      return `<button class="card" type="button" data-hist="${esc(x.p.id)}">
        <span class="ch"><b>${s.getMonth() + 1}/${s.getDate()} ~ ${e.getMonth() + 1}/${e.getDate()}</b>${x.ended ? '' : '<em class="pill t-save">진행 중</em>'}${l ? `<em class="pill t-${c}">${l}</em>` : ''}</span>
        <span class="cg"><span><small>수입</small><span class="num">${won(x.inc)}</span></span><span><small>지출</small><span class="num">${won(x.expU)}</span></span><span><small>저축·투자</small><span class="num">${won(x.savU)}</span></span></span>
        <span class="bar sm"><i class="t-${c}" style="width:${x.expB ? Math.min(100, x.expU / x.expB * 100) : 0}%"></i></span>
        ${x.T != null ? (() => { const d = x.T - x.prev; return `<span class="ca"><span>${x.ended ? '기간 말' : '지금'} 총자산 <b class="num">${won(x.T)}원</b></span><span class="chg ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${x.first ? '시작 대비' : '지난 기간 대비'} ${d > 0 ? '▲' : d < 0 ? '▼' : ''} ${won(Math.abs(d))}원${x.prev > 0 ? ` (${pct(d, x.prev)})` : ''}</span></span>`; })() : ''}
        <span class="cf"><span>지출 예산 ${won(x.expB)}원 중 ${x.expB ? Math.round(x.expU / x.expB * 100) : 0}% 사용</span>${can > 0 ? `<span class="cc">이월 가능 ${won(can)}원 ›</span>` : x.carriedOut ? `<span class="cd">이월함 ${won(x.carriedOut)}원</span>` : ''}${x.ended && needVal(x.p) ? '<span class="cc">평가액 입력 ›</span>' : ''}</span>
      </button>`;
    }).join('')}`;
}
const VOLATILE = ['CMA', 'ISA', '연금저축/IRP', '국내주식', '해외주식', 'ETF/펀드'];
/** 평가액을 적을 수 있는 자산: 외화 제외, 그 기간까지 원금이 있는 자산 */
function valNames(p) { return assetBook().filter((b) => !b.isFx && (b.cash || principalAt(b.name, p) > 0)).map((b) => b.name); }
function needVal(p) {
  if (S.valsMissing) return false;
  const has = new Set((S.all.vals || []).filter((v) => v.period_id === p.id).map((v) => v.name));
  return valNames(p).some((n) => VOLATILE.includes(n) && !has.has(n));
}
function histSheet(pid) {
  const p = S.periods.find((x) => x.id === pid); if (!p) return;
  const x = periodStats(p), s = parseYmd(p.start_date), e = parseYmd(p.end_date);
  const line = (r) => {
    const sav = r.x.kind === 'saving', [c, l] = sav ? ['save', r.b ? `${Math.round(r.u / r.b * 100)}%` : ''] : tier(r.u, r.b);
    const co = Number(r.x.carried_out || 0);
    const box = !sav && x.ended && r.left > 0 && !co ? `<input type="checkbox" class="ck" data-ck="${esc(r.x.id)}" aria-label="${esc(r.x.name)} 이월" checked>` : '<span class="ck0"></span>';
    return `<div class="hl">${box}<span class="nm">${esc(r.x.name)}${l ? `<em class="pill t-${c}">${l}</em>` : ''}<small>${won(r.u)} / ${won(r.b)}원</small></span>
      <span class="num ${r.left < 0 ? 'neg' : ''}">${sav ? '' : (r.left < 0 ? '−' : '') + won(Math.abs(r.left))}${co ? `<small class="cd">이월함 · <button type="button" class="lnk" data-uncarry="${esc(r.x.id)}">취소</button></small>` : ''}</span></div>`;
  };
  const grp = (k) => { const rs = x.rows.filter((r) => r.x.kind === k); return rs.length ? `<h2>${KINDS[k].label}${k === 'saving' ? '' : '<em>남은 돈</em>'}</h2><div class="list">${rs.map(line).join('')}</div>` : ''; };
  const can = x.carryable.length && x.ended;
  openSheet(`<h3>${s.getMonth() + 1}월 ${s.getDate()}일 ~ ${e.getMonth() + 1}월 ${e.getDate()}일</h3>
    <p class="note" style="margin:0">수입 ${won(x.inc)} · 지출 ${won(x.expU)} / ${won(x.expB)} · 저축·투자 ${won(x.savU)} / ${won(x.savB)}</p>
    ${grp('fixed')}${grp('variable')}${grp('saving')}
    ${can ? `<p class="note">체크한 항목의 남은 돈이 다음 기간 같은 항목 예산에 더해져요. 저축/투자는 이월하지 않아요.</p>
      <div class="btns"><button class="btn pri" type="button" id="csel">선택한 항목 이월</button><button class="btn" type="button" id="call" style="flex:none;width:auto">전체 이월</button></div>`
      : `<p class="note">${x.ended ? '이월할 남은 돈이 없어요.' : '기간이 끝나면 남은 돈을 다음 기간으로 이월할 수 있어요.'}</p>`}
    <div class="err" id="herr" role="alert"></div>
    ${vSection(p)}
    ${x.ended ? '<button class="btn" type="button" id="rcagain" style="margin-top:18px">이 기간 정산 다시 보기</button>' : ''}`, (r) => {
    const ra = $('#rcagain', r); if (ra) ra.onclick = () => { closeSheet(); setTimeout(() => showRecap(p), 250); };
    const vs = $('#vsave', r);
    if (vs) vs.onclick = async () => {
      vs.disabled = true;
      try { await saveVals(p, r); closeSheet(); render(); toast('평가액을 저장했어요'); }
      catch (e2) { $('#verr', r).textContent = /asset_valuations|schema cache|relation/i.test((e2 && e2.message) || '') ? '평가액용 SQL(005_asset_valuations.sql)을 Supabase에서 먼저 실행해 주세요' : (e2 && /숫자로/.test(e2.message) ? e2.message : fail(e2)); vs.disabled = false; }
    };
    const run = async (ids, btn) => {
      if (!ids.length) { $('#herr', r).textContent = '이월할 항목을 골라 주세요'; return; }
      btn.disabled = true;
      try { const n = await carryOver(p, ids); closeSheet(); render(); toast(`${n}개 항목, ${won(x.carryable.filter((c) => ids.includes(c.x.id)).reduce((a, c) => a + c.left, 0))}원을 다음 기간으로 이월했어요`); }
      catch (e2) { $('#herr', r).textContent = fail(e2); btn.disabled = false; }
    };
    const cs = $('#csel', r); if (cs) cs.onclick = () => run([...r.querySelectorAll('[data-ck]:checked')].map((c) => c.dataset.ck), cs);
    const ca = $('#call', r); if (ca) ca.onclick = () => run(x.carryable.map((c) => c.x.id), ca);
    r.querySelectorAll('[data-uncarry]').forEach((b) => { b.onclick = async () => {
      try { await undoCarry(p, b.dataset.uncarry); histSheet(pid); render(); toast('이월을 취소했어요'); } catch (e2) { $('#herr', r).textContent = fail(e2); }
    }; });
  });
}
function vSection(p) {
  const names = valNames(p);
  const fxNames = assetBook().filter((b) => b.isFx).map((b) => b.name);
  if (!names.length && !fxNames.length) return '';
  const mine = Object.fromEntries((S.all.vals || []).filter((v) => v.period_id === p.id).map((v) => [v.name, v]));
  return `<h2>자산 평가액<em>기간 말 기준</em></h2>
    <p class="note" style="margin:0 0 8px">증권·은행 앱에서 본 평가 금액을 적으세요. 비워 두면 기록대로 계산해요. 입출금 통장은 실제 잔액을 적으면 기록과의 차이가 맞춰지고, 이자가 붙은 예금·CMA도 잔액을 적으면 돼요.</p>
    ${names.length ? `<div class="list">${names.map((n) => { const pa = principalAt(n, p); return `<div class="ar" data-vname="${esc(n)}"><span class="nm">${esc(n)}<small class="note" style="display:block;margin:0">${n === CASH ? '앱 기록상' : '원금'} ${won(pa)}원</small></span>
      <input class="f num" data-money inputmode="numeric" data-vval placeholder="${won(pa)}" aria-label="${esc(n)} 평가액" value="${mine[n] ? won(mine[n].value) : ''}"></div>`; }).join('')}</div>
      <div class="err" id="verr" role="alert"></div><button class="btn pri" type="button" id="vsave" style="margin-top:10px">평가액 저장</button>` : ''}
    ${fxNames.length ? `<p class="note">${fxNames.map(esc).join(', ')}은 오늘 환율로 자동 계산돼서 입력하지 않아도 돼요.</p>` : ''}`;
}
async function saveVals(p, r) {
  const rows = [], drop = [];
  const mine = Object.fromEntries((S.all.vals || []).filter((v) => v.period_id === p.id).map((v) => [v.name, v]));
  for (const el of r.querySelectorAll('[data-vname]')) {
    const name = el.dataset.vname, raw = el.querySelector('[data-vval]').value.trim();
    if (!raw) { if (mine[name]) drop.push(mine[name].id); continue; }
    const v = parseAmt(raw); if (Number.isNaN(v)) throw new Error(`${name} 평가액을 숫자로 적어 주세요`);
    rows.push({ period_id: p.id, name, value: v });
  }
  if (rows.length) { const { error } = await sb.from('asset_valuations').upsert(rows, { onConflict: 'period_id,name' }); if (error) throw error; }
  for (const id of drop) { const { error } = await sb.from('asset_valuations').delete().eq('id', id); if (error) throw error; }
  const v = await sb.from('asset_valuations').select('*'); if (v.error) throw v.error;
  S.all.vals = v.data || [];
}

/** 총자산에 넣을 자산 고르기 */
function hiddenSheet() {
  const book = assetBook(), H = hiddenSet();
  openSheet(`<h3>총자산에 넣을 자산</h3>
    <p class="note" style="margin:0 0 10px">체크를 끈 자산은 총자산, 총자산 추이, 기간별 증감 계산에서 빠져요. 기록과 자산별 목록에는 그대로 남아요.</p>
    <div class="list">${book.map((b) => `<label class="hl" style="cursor:pointer"><input type="checkbox" class="ck" data-hn="${esc(b.name)}" ${H.has(b.name) ? '' : 'checked'}><span class="nm">${esc(b.name)}</span><span class="num">${won(b.value)}</span></label>`).join('')}</div>
    <div class="err" id="hderr" role="alert"></div>
    <button class="btn pri" type="button" id="hdsave" style="margin-top:12px">저장</button>`, (r) => {
    $('#hdsave', r).onclick = async () => {
      const off = [...r.querySelectorAll('[data-hn]')].filter((c) => !c.checked).map((c) => c.dataset.hn);
      const keep = [...H].filter((n) => !book.some((b) => b.name === n));
      const btn = $('#hdsave', r); btn.disabled = true;
      const { data, error } = await sb.from('profiles').update({ hidden_assets: [...keep, ...off] }).eq('user_id', S.session.user.id).select().single();
      if (error) { $('#hderr', r).textContent = /hidden_assets|column|schema cache/i.test(error.message || '') ? '이 기능용 SQL(007_hidden_assets.sql)을 Supabase에서 먼저 실행해 주세요' : fail(error); btn.disabled = false; return; }
      S.profile = data; closeSheet(); render(); toast(off.length ? `${off.length}개 자산을 총자산에서 뺐어요` : '모든 자산을 총자산에 넣었어요');
    };
  });
}

/** 다음 기간을 찾거나 만들고, 비어 있으면 이번 기간 예산안을 복사 */
async function nextPeriodOf(p) {
  const d = parseYmd(p.end_date); d.setDate(d.getDate() + 1);
  const start = ymd(d);
  let np = S.periods.find((x) => x.start_date === start);
  if (!np) {
    const { e } = periodFor(d, S.profile.cycle_day);
    const end = e < d ? ymd(d) : ymd(e);
    const ins = await sb.from('periods').insert({ start_date: start, end_date: end }).select().single();
    if (ins.error) { const again = await sb.from('periods').select('*').eq('start_date', start).maybeSingle(); if (!again.data) throw ins.error; np = again.data; } else np = ins.data;
    S.periods.push(np); S.periods.sort((a, b) => (a.start_date < b.start_date ? -1 : 1));
  }
  let nItems = S.all.items.filter((x) => x.period_id === np.id);
  if (!nItems.length) {
    const src = S.all.items.filter((x) => x.period_id === p.id);
    const { data, error } = await sb.from('budget_items').insert(src.map((x) => ({ period_id: np.id, kind: x.kind, name: x.name, is_custom: x.is_custom, amount: x.amount, sort: x.sort, ...(x.account !== undefined ? { account: x.account } : {}) }))).select();
    if (error) throw error;
    S.all.items.push(...data); nItems = data;
  }
  return np;
}
async function carryOver(p, ids) {
  const x = periodStats(p), np = await nextPeriodOf(p);
  let n = 0;
  for (const r of x.carryable.filter((c) => ids.includes(c.x.id))) {
    let t = S.all.items.find((y) => y.period_id === np.id && y.kind === r.x.kind && y.name === r.x.name);
    if (!t) {
      const ins = await sb.from('budget_items').insert({ period_id: np.id, kind: r.x.kind, name: r.x.name, is_custom: r.x.is_custom, amount: 0, sort: r.x.sort }).select().single();
      if (ins.error) throw ins.error; t = ins.data; S.all.items.push(t);
    }
    const u1 = await sb.from('budget_items').update({ carry_in: Number(t.carry_in || 0) + r.left }).eq('id', t.id);
    if (u1.error) throw u1.error; t.carry_in = Number(t.carry_in || 0) + r.left;
    const u2 = await sb.from('budget_items').update({ carried_out: r.left }).eq('id', r.x.id);
    if (u2.error) throw u2.error; r.x.carried_out = r.left; n++;
  }
  if (S.period && (S.period.id === np.id || S.period.id === p.id)) await loadItems();
  return n;
}
async function undoCarry(p, itemId) {
  const src = S.all.items.find((y) => y.id === itemId); if (!src) return;
  const d = parseYmd(p.end_date); d.setDate(d.getDate() + 1);
  const np = S.periods.find((x) => x.start_date === ymd(d));
  const t = np && S.all.items.find((y) => y.period_id === np.id && y.kind === src.kind && y.name === src.name);
  const amt = Number(src.carried_out || 0);
  if (t) {
    const v = Math.max(0, Number(t.carry_in || 0) - amt);
    const u = await sb.from('budget_items').update({ carry_in: v }).eq('id', t.id); if (u.error) throw u.error; t.carry_in = v;
  }
  const u2 = await sb.from('budget_items').update({ carried_out: 0 }).eq('id', src.id); if (u2.error) throw u2.error; src.carried_out = 0;
  if (S.period && np && (S.period.id === np.id || S.period.id === p.id)) await loadItems();
}

/** 지금 보고 있는 기간의 수입·지출 기록만 모두 삭제 (예산안·시작 자산·다른 기간은 그대로) */
function resetSheet() {
  const p = S.period, s = parseYmd(p.start_date), e = parseYmd(p.end_date), n = S.tx.length;
  openSheet(`<h3>이번 기간 기록을 초기화할까요?</h3>
    <p style="margin:8px 0 4px">${md(s)} ~ ${md(e)} 기간의 수입·지출·저축 기록 <b>${n}건</b>이 모두 지워지고 되돌릴 수 없어요.</p>
    <p class="note" style="margin:0 0 14px">예산안, 시작 자산, 다른 기간 기록은 그대로 남아요.</p>
    <div class="err" id="rerr" role="alert"></div>
    <div class="btns"><button class="btn" type="button" id="rno">취소</button><button class="btn danger" type="button" id="ryes" ${n ? '' : 'disabled'}>${n ? '초기화하기' : '지울 기록이 없어요'}</button></div>`, (r) => {
    $('#rno', r).onclick = closeSheet;
    $('#ryes', r).onclick = async () => {
      const b = $('#ryes', r); b.disabled = true; b.textContent = '지우는 중…';
      const { error } = await sb.from('transactions').delete().eq('period_id', p.id);
      if (error) { $('#rerr', r).textContent = fail(error); b.disabled = false; b.textContent = '초기화하기'; return; }
      S.tx = []; S.all = null; S.day = null; closeSheet(); render(); toast(`기록 ${n}건을 지웠어요. 처음부터 다시 적어 주세요.`);
    };
  });
}

/** 회원 탈퇴: 확인 한 번 더 → 본인 계정과 모든 데이터 삭제 */
function quitSheet() {
  openSheet(`<h3>정말 탈퇴하시겠습니까?</h3>
    <p style="margin:8px 0 4px">탈퇴하면 계정과 함께 예산안, 수입·지출 기록, 이월 내역, 시작 자산이 모두 지워지고 되돌릴 수 없어요.</p>
    <p class="note" style="margin:0 0 14px">${esc(S.session.user.email || '')}</p>
    <div class="err" id="qerr" role="alert"></div>
    <div class="btns"><button class="btn" type="button" id="qno">취소</button><button class="btn danger" type="button" id="qyes">탈퇴하기</button></div>`, (r) => {
    $('#qno', r).onclick = closeSheet;
    $('#qyes', r).onclick = async () => {
      const b = $('#qyes', r); b.disabled = true; b.textContent = '탈퇴하는 중…';
      const { error } = await sb.rpc('delete_my_account');
      if (error) {
        $('#qerr', r).textContent = /delete_my_account|function|schema cache/i.test(error.message || '') ? '탈퇴 기능용 SQL(004_delete_account.sql)을 Supabase에서 먼저 실행해 주세요' : fail(error);
        b.disabled = false; b.textContent = '탈퇴하기'; return;
      }
      closeSheet();
      await sb.auth.signOut({ scope: 'local' }).catch(() => {});
      toast('탈퇴했어요. 그동안 PayDay를 써 주셔서 고마워요.');
    };
  });
}

/* ---------- 기간 정산 (스토리형 화면) ---------- */
const RECAP_KEY = 'payday-recap-seen';
const seenRecaps = () => { try { return JSON.parse(localStorage.getItem(RECAP_KEY) || '[]'); } catch (e) { return []; } };
function markRecap(id) { try { const a = seenRecaps(); if (!a.includes(id)) { a.push(id); localStorage.setItem(RECAP_KEY, JSON.stringify(a.slice(-60))); } } catch (e) { /* 저장 불가 브라우저 */ } }
/** 가장 최근에 끝난 기간의 정산을 아직 안 봤으면 보여줌 */
async function maybeRecap() {
  try {
    const ended = S.periods.filter((p) => isEnded(p)).sort((a, b) => (a.start_date < b.start_date ? 1 : -1));
    const p = ended[0]; if (!p || seenRecaps().includes(p.id)) return false;
    if (!S.all) await loadAll();
    const x = periodStats(p); if (x.empty || !x.rows.some((r) => r.x.kind !== 'income')) return false;
    showRecap(p, { onClose: () => { if (S.cur && S.period.id === S.cur.id && !S.items.length) offerCopy(); } });
    return true;
  } catch (e) { return false; /* 정산 화면은 실패해도 앱 사용에 지장 없음 */ }
}
/** 정산 → 새 기간 예산 세우기: 현재 기간 예산안 탭으로, 비어 있으면 지난 예산안 가져오기 창 */
async function goNewBudget() {
  try { if (S.cur && S.period.id !== S.cur.id) await openPeriod(S.cur); } catch (e) { toast(fail(e)); return; }
  S.tab = 'budget'; render(); window.scrollTo(0, 0);
  if (!S.items.length) await offerCopy(); else toast('새 기간 예산안이에요. 정산을 참고해서 고쳐 보세요');
}
function recapData(p) {
  const x = periodStats(p);
  const exp = x.rows.filter((r) => r.x.kind === 'fixed' || r.x.kind === 'variable');
  const sav = x.rows.filter((r) => r.x.kind === 'saving' && r.b > 0);
  const okExp = exp.filter((r) => r.u <= r.b), okSav = sav.filter((r) => r.u >= r.b);
  const total = exp.length + sav.length, done = okExp.length + okSav.length;
  const over = exp.filter((r) => r.u > r.b).sort((a, b) => (b.u - b.b) - (a.u - a.b));
  const saved = exp.filter((r) => r.b > 0 && r.u / r.b < 0.6).sort((a, b) => (b.b - b.u) - (a.b - a.u));
  const nth = S.periods.filter((q) => q.start_date <= p.start_date && !periodStats(q).empty).length;
  return { x, total, done, rate: total ? Math.round(done / total * 100) : 0, over, saved, okSav, sav, nth, left: exp.reduce((a, r) => a + r.left, 0) };
}
function showRecap(p, opts = {}) {
  const d = recapData(p), s = parseYmd(p.start_date), e = parseYmd(p.end_date);
  const canCarry = d.x.ended && d.x.carryable.length > 0;
  const lst = (rs, f) => rs.slice(0, 5).map((r) => `<li><span>${esc(r.x.name)}</span><b class="num">${f(r)}</b></li>`).join('') + (rs.length > 5 ? `<li class="more">외 ${rs.length - 5}개</li>` : '');
  const slides = [
    { c: 'rc-1', h: `<p class="k">${s.getMonth() + 1}월 ${s.getDate()}일 ~ ${e.getMonth() + 1}월 ${e.getDate()}일</p>
      <h2>${esc(S.profile.nickname)}님,<br>수고하셨어요!</h2><p class="big"><span class="num">${d.nth}</span>번째 기간이<br>끝났어요</p>
      <p class="sm">한 달 동안 어떻게 썼는지 같이 볼까요?</p>` },
    { c: d.rate >= 80 ? 'rc-ok' : d.rate >= 50 ? 'rc-mid' : 'rc-low', h: `<p class="k">예산안 달성률</p>
      <p class="huge"><span class="num" data-count="${d.rate}">${d.rate}</span>%</p>
      <p class="sm">${d.total}개 항목 중 <b>${d.done}개</b>를 예산 안에서 지켰어요${d.sav.length ? `<br>저축·투자 목표는 ${d.sav.length}개 중 ${d.okSav.length}개 달성` : ''}</p>
      <div class="meter"><i style="width:${d.rate}%"></i></div>` },
    { c: 'rc-over', h: d.over.length ? `<p class="k">아쉬웠던 항목</p><h2>이번 기간에는<br>${d.over.length}개 항목이 초과됐어요</h2>
      <ul>${lst(d.over, (r) => `+${won(r.u - r.b)}원`)}</ul><p class="sm">다음 기간엔 예산을 조금 늘리거나 아껴 볼까요?</p>`
      : `<p class="k">아쉬웠던 항목</p><h2>초과한 항목이<br>하나도 없어요!</h2><p class="sm">모든 지출을 예산 안에서 지켰어요. 대단해요.</p>` },
    { c: 'rc-save', h: d.saved.length ? `<p class="k">잘 아낀 항목</p><h2>${d.saved.length}개 항목은<br>여유롭게 절약했어요</h2>
      <ul>${lst(d.saved, (r) => `${won(r.b - r.u)}원 남김`)}</ul>${d.left > 0 ? `<p class="sm">지출 예산에서 총 <b>${won(d.left)}원</b>이 남았어요. 기록에서 다음 기간으로 이월할 수 있어요.</p>` : ''}`
      : `<p class="k">잘 아낀 항목</p><h2>이번엔 넉넉히 남긴<br>항목이 없었어요</h2><p class="sm">예산을 알뜰하게 꽉 채워 썼어요.</p>` },
    { c: 'rc-end', h: `<p class="k">정산 끝</p><h2>이제 다음 기간을<br>준비해 볼까요?</h2>
      <p class="sm">${canCarry ? `남은 돈 <b>${won(d.x.carryable.reduce((a, r) => a + r.left, 0))}원</b>을 다음 기간으로 이월하고, ` : ''}정산 결과를 보고 새 기간 예산을 세워 보세요.</p>
      ${canCarry ? '<button class="rc-go" type="button" id="rccarry">남은 돈 이월하기</button>' : ''}
      <button class="rc-go ${canCarry ? 'ghost' : ''}" type="button" id="rcbudget">새 기간 예산 세우기</button>
      <button class="rc-link" type="button" id="rcgo">기록 전체 보기</button>` },
  ];
  let i = 0;
  const el = document.createElement('div'); el.className = 'recap'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '기간 정산');
  const draw = () => {
    const sl = slides[i];
    el.className = `recap ${sl.c}`;
    el.innerHTML = `<div class="rc-bars">${slides.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'on' : ''}"></i>`).join('')}</div>
      <button class="rc-x" type="button" aria-label="닫기">✕</button>
      <div class="rc-body">${sl.h}</div>
      ${i < slides.length - 1 ? `<div class="rc-nav"><button type="button" class="rc-prev" ${i === 0 ? 'disabled' : ''}>이전</button><button type="button" class="rc-next">다음</button></div>` : ''}`;
    const cnt = el.querySelector('[data-count]');
    if (cnt && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const to = +cnt.dataset.count, t0 = performance.now();
      const step = (t) => { const k = Math.min(1, (t - t0) / 900); cnt.textContent = Math.round(to * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); };
      cnt.textContent = '0'; requestAnimationFrame(step);
    }
  };
  const close = (after = true) => { markRecap(p.id); el.remove(); document.removeEventListener('keydown', key); if (after && opts.onClose) opts.onClose(); };
  const go = (k) => { i = Math.max(0, Math.min(slides.length - 1, i + k)); draw(); };
  const key = (ev) => { if (ev.key === 'ArrowRight') go(1); else if (ev.key === 'ArrowLeft') go(-1); else if (ev.key === 'Escape') close(); };
  el.addEventListener('click', (ev) => {
    const t = ev.target;
    if (t.closest('.rc-x')) return close();
    if (t.closest('#rcgo')) { close(false); S.tab = 'history'; S.all = null; render(); return; }
    if (t.closest('#rccarry')) { close(false); S.tab = 'history'; render(); setTimeout(() => histSheet(p.id), 300); return; }
    if (t.closest('#rcbudget')) { close(false); goNewBudget(); return; }
    if (t.closest('.rc-next')) return go(1);
    if (t.closest('.rc-prev')) return go(-1);
    if (t.closest('button,a,li')) return;
    go(ev.clientX < window.innerWidth / 3 ? -1 : 1);
  });
  document.addEventListener('keydown', key);
  document.body.appendChild(el); draw();
}
window.__showRecap = (id) => showRecap(S.periods.find((x) => x.id === id));

/* ---------- 화면 설정: 색상 · 모드 · 글씨체 (기기별 저장) ---------- */
const THEMES = [['green', '새싹', '#1f9d55'], ['blue', '바다', '#2f6fe4'], ['purple', '라벤더', '#7a4fe0'], ['pink', '벚꽃', '#e0487f'], ['orange', '귤', '#e8731c'], ['mono', '모노', '#26272b']];
function getLook() { const d = document.documentElement.dataset; return { theme: d.theme || 'green', mode: d.mode || 'system', font: d.font || 'square' }; }
function setLook(k, v) {
  const L = { ...getLook(), [k]: v }; Object.assign(document.documentElement.dataset, L);
  try { localStorage.setItem('payday-look', JSON.stringify(L)); } catch (e) { /* 저장 불가 */ }
  syncThemeColor(); saveUi();
}
/** 화면 설정·항목 색을 계정(profiles.ui)에 저장해 모든 기기에서 같게 */
let uiTimer = null, uiWarned = false;
function saveUi() {
  if (!S.session || !S.profile) return;
  clearTimeout(uiTimer);
  uiTimer = setTimeout(async () => {
    const ui = { ...getLook(), colors: ICOL, ...(coachSeen() ? { coach: true } : {}) };
    const { data, error } = await sb.from('profiles').update({ ui }).eq('user_id', S.session.user.id).select().single();
    if (error) { if (!uiWarned && /ui|column|schema cache/i.test(error.message || '')) { uiWarned = true; toast('설정을 계정에 저장하려면 SQL(009_ui_prefs.sql)을 먼저 실행해 주세요'); } return; }
    S.profile = data;
  }, 500);
}
function applyUi(p) {
  const ui = p && p.ui;
  if (ui && (ui.theme || ui.mode || ui.font || ui.colors)) {
    const L = { theme: ui.theme || 'green', mode: ui.mode || 'system', font: ui.font || 'square' };
    Object.assign(document.documentElement.dataset, L); ICOL = { ...(ui.colors || {}) };
    if (ui.coach) { try { localStorage.setItem(COACH_KEY, '1'); } catch (e) { /* 저장 불가 */ } }
    try { localStorage.setItem('payday-look', JSON.stringify(L)); localStorage.setItem('payday-colors', JSON.stringify(ICOL)); } catch (e) { /* 저장 불가 */ }
    syncThemeColor();
  } else if (p && 'ui' in p) {
    const L = getLook();
    if (L.theme !== 'green' || L.mode !== 'system' || L.font !== 'square' || Object.keys(ICOL).length) saveUi();
  }
}
function syncThemeColor() {
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = getComputedStyle(document.body).backgroundColor;
}
function lookSheet() {
  const L = getLook(), pr = (on) => `aria-pressed="${on}"`;
  openSheet(`<h3>화면 설정</h3><p class="note" style="margin:0">누르면 바로 바뀌고, 내 계정에 저장돼 다른 기기에서도 똑같이 보여요.</p><div class="look">
    <h4>색상</h4><div class="sw">${THEMES.map(([k, n, c]) => `<button type="button" data-look="theme" data-v="${k}" style="--c:${c}" ${pr(L.theme === k)}><i></i>${n}</button>`).join('')}</div>
    <h4>화면 모드</h4><div class="seg">${[['system', '기기 설정'], ['light', '밝게'], ['dark', '어둡게']].map(([k, n]) => `<button type="button" data-look="mode" data-v="${k}" ${pr(L.mode === k)}>${n}</button>`).join('')}</div>
    <h4>글씨체</h4><div class="fontpick">${[['square', '네모', '프리텐다드'], ['round', '둥근', '나눔스퀘어라운드']].map(([k, n, f]) => `<button type="button" data-look="font" data-v="${k}" data-font="${k}" ${pr(L.font === k)}><b>${n} 가계부 123</b><small>${f}</small></button>`).join('')}</div>
    </div><button class="btn pri" type="button" id="lookok" style="margin-top:22px">완료</button>`, (r) => {
    r.querySelectorAll('[data-look]').forEach((b) => { b.onclick = () => {
      setLook(b.dataset.look, b.dataset.v);
      r.querySelectorAll(`[data-look="${b.dataset.look}"]`).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      render();
    }; });
    $('#lookok', r).onclick = closeSheet;
  });
}

/* ---------- 월급·연봉 실수령액 계산기 (2026년 기준 추정) ---------- */
const PAYRATE = { np: 0.0475, npMax: 6590000, npMin: 400000, hi: 0.03595, ltc: 0.1314, ei: 0.009 };
function netPay(monthlyTaxable, family) {
  const m = Math.max(0, monthlyTaxable), fl10 = (v) => Math.floor(v / 10) * 10;
  const npBase = Math.min(Math.max(Math.floor(m / 1000) * 1000, PAYRATE.npMin), PAYRATE.npMax);
  const np = m ? fl10(npBase * PAYRATE.np) : 0, hi = fl10(m * PAYRATE.hi), ltc = fl10(hi * PAYRATE.ltc), ei = fl10(m * PAYRATE.ei);
  // 근로소득세: 간이세액표와 같은 방식(근로소득공제·기본공제·연금보험료공제·특별소득공제 추정·근로소득세액공제)으로 연간 계산 후 12로 나눔
  const G = m * 12;
  const wd = G <= 5e6 ? G * 0.7 : G <= 15e6 ? 3.5e6 + (G - 5e6) * 0.4 : G <= 45e6 ? 7.5e6 + (G - 15e6) * 0.15 : G <= 1e8 ? 12e6 + (G - 45e6) * 0.05 : Math.min(14.75e6 + (G - 1e8) * 0.02, 2e7);
  const base0 = family >= 3 ? 5e6 : family === 2 ? 3.6e6 : 3.1e6;
  const sp = G <= 3e7 ? base0 + G * 0.04 : G <= 4.5e7 ? base0 + G * 0.04 - (G - 3e7) * 0.05 : G <= 7e7 ? base0 + G * 0.015 : G <= 1.2e8 ? base0 + G * 0.005 : 0;
  const tb = Math.max(0, G - wd - 1.5e6 * Math.max(1, family) - np * 12 - sp);
  const BR = [[14e6, 0.06, 0], [5e7, 0.15, 1.26e6], [8.8e7, 0.24, 5.76e6], [1.5e8, 0.35, 15.44e6], [3e8, 0.38, 19.94e6], [5e8, 0.4, 25.94e6], [1e9, 0.42, 35.94e6], [Infinity, 0.45, 65.94e6]];
  const [, rate, dd] = BR.find(([lim]) => tb <= lim); const calc = Math.max(0, tb * rate - dd);
  const lim = G <= 3.3e7 ? 74e4 : G <= 7e7 ? Math.max(74e4 - (G - 3.3e7) * 0.008, 66e4) : G <= 1.2e8 ? Math.max(66e4 - (G - 7e7) * 0.5, 50e4) : Math.max(50e4 - (G - 1.2e8) * 0.5, 20e4);
  const credit = Math.min(calc <= 1.3e6 ? calc * 0.55 : 71.5e4 + (calc - 1.3e6) * 0.3, lim);
  const it = fl10(Math.max(0, calc - credit) / 12), lt = fl10(it * 0.1);
  return { np, hi, ltc, ei, it, lt, sum: np + hi + ltc + ei + it + lt };
}
function payCalcSheet() {
  const P = { mode: 'year', amt: '', sev: false, nt: '200,000', fam: 1 };
  const draw = () => {
    const amt = parseAmt(P.amt) || 0, nt = parseAmt(P.nt) || 0;
    const monthly = P.mode === 'year' ? Math.floor(amt / (P.sev ? 13 : 12)) : amt;
    const taxable = Math.max(0, monthly - nt), r = netPay(taxable, P.fam), net = monthly - r.sum;
    const res = amt ? `<div class="pc-hero"><span>월 예상 실수령액</span><b class="num">${won(net)}원</b><small>연 약 ${won(net * 12)}원 · 공제 합계 월 ${won(r.sum)}원 (${monthly ? Math.round(r.sum / monthly * 1000) / 10 : 0}%)</small></div>
      <div class="list pc-list">${[['세전 월급', monthly], ['국민연금 (4.75%)', -r.np], ['건강보험 (3.595%)', -r.hi], ['장기요양 (건보료의 13.14%)', -r.ltc], ['고용보험 (0.9%)', -r.ei], ['근로소득세', -r.it], ['지방소득세 (소득세의 10%)', -r.lt]].map(([k, v]) => `<div class="kv"><span>${k}</span><span class="num">${v < 0 ? '−' : ''}${won(Math.abs(v))}</span></div>`).join('')}</div>
      ${budgetLocked() ? '' : `<button class="btn" type="button" id="pcuse" style="margin-top:12px">이번 예산안 '급여'에 ${won(net)}원 넣기</button>`}` : '<p class="note">금액을 넣으면 바로 계산돼요.</p>';
    $('#pcres').innerHTML = res;
    const u = $('#pcuse'); if (u) u.onclick = async () => {
      let x = S.items.find((y) => y.kind === 'income' && y.name === '급여');
      if (!x) { await addItem('income', '급여', false); x = S.items.find((y) => y.kind === 'income' && y.name === '급여'); }
      if (!x) return; await setAmount(x.id, net, true); closeSheet(); S.tab = 'budget'; S.btab = 'income'; render(); toast(`예상 수입 '급여'를 ${won(net)}원으로 넣었어요`);
    };
  };
  openSheet(`<h3>실수령액 계산기</h3><p class="note" style="margin:0">2026년 4대보험 요율과 근로소득 간이세액 방식으로 계산한 추정치예요. 회사 급여명세서와 몇 천 원 정도 다를 수 있어요.</p>
    <div class="seg" style="margin-top:14px">${[['year', '연봉'], ['month', '월급']].map(([k, n]) => `<button type="button" data-pcm="${k}" aria-pressed="${P.mode === k}">${n}</button>`).join('')}</div>
    <div class="fl"><label for="pcamt" id="pcl">세전 연봉 (원)</label><input class="f num" id="pcamt" inputmode="numeric" data-money placeholder="예: 36,000,000"></div>
    <label class="chk" id="pcsevw"><input type="checkbox" id="pcsev"> 연봉에 퇴직금 포함 (13으로 나눠요)</label>
    <div class="fl"><label for="pcnt">월 비과세액 (식대 등)</label><input class="f num" id="pcnt" inputmode="numeric" data-money value="200,000"></div>
    <div class="fl"><label>부양가족 수 (본인 포함)</label><div class="seg">${[1, 2, 3, 4].map((n) => `<button type="button" data-pcf="${n}" aria-pressed="${P.fam === n}">${n === 4 ? '4명+' : n + '명'}</button>`).join('')}</div></div>
    <div id="pcres" aria-live="polite"></div>`, (r) => {
    const amt = $('#pcamt', r), nt = $('#pcnt', r);
    amt.oninput = () => { P.amt = amt.value; draw(); }; nt.oninput = () => { P.nt = nt.value; draw(); };
    $('#pcsev', r).onchange = (e) => { P.sev = e.target.checked; draw(); };
    r.querySelectorAll('[data-pcm]').forEach((b) => { b.onclick = () => { P.mode = b.dataset.pcm; r.querySelectorAll('[data-pcm]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); $('#pcl', r).textContent = P.mode === 'year' ? '세전 연봉 (원)' : '세전 월급 (원)'; amt.placeholder = P.mode === 'year' ? '예: 36,000,000' : '예: 3,000,000'; $('#pcsevw', r).hidden = P.mode !== 'year'; draw(); }; });
    r.querySelectorAll('[data-pcf]').forEach((b) => { b.onclick = () => { P.fam = +b.dataset.pcf; r.querySelectorAll('[data-pcf]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); draw(); }; });
    draw(); setTimeout(() => amt.focus(), 300);
  });
}

/* ---------- 앱 설명서 ---------- */
function manualSheet(ci) {
  const c = MANUAL[ci];
  openSheet(`<h3>앱 설명서</h3>
    <div class="mtabs" role="tablist">${MANUAL.map((m, k) => `<button type="button" role="tab" data-mcat="${k}" aria-selected="${k === ci}">${esc(m.cat)}</button>`).join('')}</div>
    <div class="manual">${c.items.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>`, (r) => {
    r.querySelectorAll('[data-mcat]').forEach((b) => { b.onclick = () => manualSheet(+b.dataset.mcat); });
    const sel = r.querySelector('[aria-selected="true"]'); if (sel) sel.scrollIntoView({ inline: 'center', block: 'nearest' });
  });
}
/** 처음 실행 안내: 화면을 어둡게 하고 설정 버튼만 밝게 */
const COACH_KEY = 'payday-coach-seen';
function coachSeen() { try { return !!localStorage.getItem(COACH_KEY); } catch (e) { return true; } }
function maybeCoach() {
  if (coachSeen() || (S.profile && S.profile.ui && S.profile.ui.coach)) return;
  setTimeout(() => {
    const g = document.getElementById('gear');
    if (!g || document.querySelector('.recap') || document.getElementById('sheet').classList.contains('open')) return;
    const rc = g.getBoundingClientRect(), pad = 6;
    const el = document.createElement('div'); el.className = 'coach'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '처음 사용 안내');
    el.innerHTML = `<button type="button" class="coach-hole" aria-label="설정 열기" style="left:${rc.left - pad}px;top:${rc.top - pad}px;width:${rc.width + pad * 2}px;height:${rc.height + pad * 2}px"></button>
      <div class="coach-tip" style="top:${rc.bottom + 18}px"><b>처음 오셨나요?</b><p>오른쪽 위 ⚙ 설정에서 <b>앱 설명서</b>를 읽어 보세요. 예산안 쓰는 법부터 이월, 자산 관리까지 정리돼 있어요.</p>
        <label class="coach-never"><input type="checkbox" id="coachnever"> 다시 보지 않기</label>
        <div class="coach-btns"><button type="button" class="coach-skip">닫기</button><button type="button" class="coach-go">설명서 보기</button></div></div>`;
    const done = (forever) => {
      if (forever) { try { localStorage.setItem(COACH_KEY, '1'); } catch (e) { /* 저장 불가 */ } saveUi(); }
      el.remove();
    };
    el.addEventListener('click', (e) => {
      const never = el.querySelector('#coachnever').checked;
      if (e.target.closest('.coach-hole, .coach-go')) { done(true); S.coachNext = true; settingsSheet(); }
      else if (e.target.closest('.coach-skip') || !e.target.closest('.coach-tip')) done(never);
    });
    document.body.appendChild(el);
  }, 400);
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
    <button class="btn manualbtn" id="manual" type="button" style="margin-top:20px">📖 앱 설명서</button>
    <button class="btn" id="paycalc" type="button" style="margin-top:8px">🧮 월급·연봉 실수령액 계산기</button>
    <button class="btn" id="lookset" type="button" style="margin-top:8px">🎨 화면 설정 (색상·모드·글씨체)</button>
    <button class="btn" id="oaset" type="button" style="margin-top:8px">시작 자산 입력·수정</button>
    <button class="btn" id="tagset" type="button" style="margin-top:8px">통장 태그 ${p.use_tags ? '(사용 중)' : '(꺼짐)'}</button>
    <button class="btn" id="txreset" type="button" style="margin-top:8px">이번 기간 기록 초기화</button>
    <button class="btn" id="out" type="button" style="margin-top:8px">로그아웃</button>
    <button class="btn" id="quit" type="button" style="margin-top:28px;border:0;background:none;color:var(--bad);font-size:14px">회원 탈퇴</button>`, (r) => {
    $('#quit', r).onclick = () => { closeSheet(); setTimeout(quitSheet, 250); };
    $('#txreset', r).onclick = () => { closeSheet(); setTimeout(resetSheet, 250); };
    $('#oaset', r).onclick = () => { closeSheet(); setTimeout(assetsSheet, 250); };
    $('#manual', r).onclick = () => { closeSheet(); setTimeout(() => manualSheet(0), 250); };
    $('#lookset', r).onclick = () => { closeSheet(); setTimeout(lookSheet, 250); };
    $('#paycalc', r).onclick = () => { closeSheet(); setTimeout(payCalcSheet, 250); };
    if (S.coachNext) { S.coachNext = false; const mb = $('#manual', r); mb.classList.add('pulse'); setTimeout(() => mb.scrollIntoView({ block: 'center' }), 50); }
    $('#tagset', r).onclick = () => { closeSheet(); setTimeout(tagSettingsSheet, 250); };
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
  else if (S.view === 'assets') { app.innerHTML = vAssetsPage(); bindAssetForm(app); }
  else if (S.view === 'main') app.innerHTML = vMain();
  else if (S.view === 'error') app.innerHTML = `<main class="auth"><h1 class="brand" style="font-size:28px">앗</h1><p>${esc(S.err)}</p><button class="btn pri" type="button" id="retry">다시 시도</button></main>`;
  else app.innerHTML = '<div class="boot">PayDay 불러오는 중…</div>';
}
document.addEventListener('submit', (e) => {
  if (e.target.id === 'authf') doAuth(e);
  else if (e.target.id === 'obf') saveOnboard(e);
  else if (e.target.id === 'oaf') {
    e.preventDefault(); const btn = $('#oago'); btn.disabled = true;
    saveAssetForm(e.target).then(loadPeriod).catch((x) => { $('#oaerr').textContent = assetErr(x); btn.disabled = false; });
  }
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
/** 입력하는 동안 1,000 단위 쉼표 넣기 (커서 위치 유지). 원화는 12,000+4,500 처럼 더하기 허용, 외화는 소수점 허용 */
function fmtMoney(el) {
  const dec = el.id === 'tamt' && !!(document.getElementById('tcur') || {}).value;
  const keep = dec ? /[\d.]/ : /[\d+]/;
  const v = el.value, caret = el.selectionStart ?? v.length;
  const before = [...v.slice(0, caret)].filter((c) => keep.test(c)).length;
  const com = (d) => d.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  let out;
  if (dec) {
    const c = v.replace(/[^\d.]/g, ''), i = c.indexOf('.');
    out = i < 0 ? com(c) : com(c.slice(0, i) || '0') + '.' + c.slice(i + 1).replace(/\./g, '').slice(0, 4);
  } else {
    out = v.replace(/[^\d+]/g, '').replace(/\+{2,}/g, '+').split('+').map(com).join('+');
  }
  if (out === v) return;
  el.value = out;
  let n = 0, pos = 0;
  while (pos < out.length && n < before) { if (keep.test(out[pos])) n++; pos++; }
  try { el.setSelectionRange(pos, pos); } catch (x) { /* 일부 입력칸은 커서 이동 불가 */ }
}
document.addEventListener('input', (e) => { const t = e.target; if (t.matches && t.matches('[data-money]')) fmtMoney(t); }, true);
document.addEventListener('focusin', (e) => { const t = e.target; if (t.dataset && t.dataset.amt) { t.select(); } });
document.addEventListener('keydown', (e) => { const t = e.target; if (e.key === 'Enter' && t.dataset && t.dataset.amt) t.blur(); });
$('#app').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.auth) { S.authMode = b.dataset.auth; render(); }
  else if (b.id === 'reset') doReset();
  else if (b.id === 'retry') { S.view = 'boot'; render(); start(); }
  else if (b.dataset.tab) { S.tab = b.dataset.tab; if (S.tab === 'history') S.all = null; render(); window.scrollTo(0, 0); }
  else if (b.id === 'pprev') goPeriod(-1);
  else if (b.id === 'pnext') goPeriod(1);
  else if (b.dataset.xtab) { S.xtab = b.dataset.xtab; render(); }
  else if (b.dataset.day) { S.day = b.dataset.day; render(); }
  else if (b.id === 'addexp') txSheet({ type: 'expense', date: S.day });
  else if (b.dataset.addtx) txSheet({ type: 'income', itemId: b.dataset.addtx });
  else if (b.dataset.hist) histSheet(b.dataset.hist);
  else if (b.dataset.itemtx) itemTxSheet(b.dataset.itemtx);
  else if (b.dataset.tx) { const t = S.tx.find((x) => x.id === b.dataset.tx); if (t) txSheet({ type: t.type, tx: t }); }
  else if (b.dataset.btab) { S.btab = b.dataset.btab; render(); }
  else if (b.dataset.ksub) { S.ksub = b.dataset.ksub; render(); }
  else if (b.dataset.add) addItem(S.btab === 'income' ? 'income' : S.ksub, b.dataset.add, false);
  else if (b.id === 'addc') customSheet(S.btab === 'income' ? 'income' : S.ksub);
  else if (b.dataset.del) delItem(b.dataset.del);
  else if (b.dataset.tag) tagPick(b.dataset.tag);
  else if (b.dataset.color) colorSheet(b.dataset.color);
  else if (b.dataset.orphans) orphanSheet();
  else if (b.id === 'gear') settingsSheet();
  else if (b.id === 'oaedit') assetsSheet();
  else if (b.id === 'hidpick') hiddenSheet();
  else if (b.id === 'oaskip') loadPeriod();
});

async function afterLogin() {
  const { data, error } = await sb.from('profiles').select('*').eq('user_id', S.session.user.id).maybeSingle();
  if (error) { S.view = 'error'; S.err = fail(error); render(); return; }
  S.profile = data;
  if (!data) { S.view = 'onboard'; render(); return; }
  applyUi(data);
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
  S.session = session; if (session) S.mailSent = null;
  if (uid === lastUid) return;
  lastUid = uid;
  if (!session) { Object.assign(S, { opening: null, openingMissing: false, all: null, profile: null, period: null, periods: [], cur: null, items: [], tx: [], day: null, view: 'auth', tab: 'budget' }); render(); return; }
  setTimeout(afterLogin, 0);
});
start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

syncThemeColor();
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncThemeColor); } catch (e) { /* 구형 브라우저 */ }

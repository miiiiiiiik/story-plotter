/* 스토리 플로터 · 원고 화면
   - 작품의 회차 단위 원고를 쓴다. 플롯(library.json)은 읽기만 하고 고치지 않는다.
   - 원고는 비공개 데이터 저장소의 manuscripts/<작품 id>/ 아래에 둔다.
       episodes.json : 회차 목록(제목, 연결한 장면, 메모, 상태, 순서)
       <회차 id>.md   : 회차 본문
   - 기기 안에는 MSKEY에 먼저 저장하고, GitHub에는 30초 단위로 묶어 올린다. */
(function(){
"use strict";
const {KEY, CURKEY, STRUCTS, FACTS, CATS, esc, uid, okId, str, num, normalize, readLS, writeLS,
  SYNCKEY, GHKEY, validCfg, repoPathOf, ghRequest, b64encode, b64decode, DATA_PATH} = window.SPCore;

const MSKEY = 'story-plotter-ms-v1', WUIKEY = 'story-plotter-write-ui';
const GOAL = 5000, SAVE_DELAY = 30000;
const EP_STATUS = {draft: '초안', revise: '퇴고', done: '완성'};
const SPELLERS = [
  ['바른한글 (부산대 맞춤법 검사기)', 'https://nara-speller.co.kr/speller/'],
  ['네이버 맞춤법 검사기', 'https://search.naver.com/search.naver?query=%EB%A7%9E%EC%B6%A4%EB%B2%95%EA%B2%80%EC%82%AC%EA%B8%B0']
];
const $ = (s, el = document) => el.querySelector(s);
const ARROW = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M16 10H4.5M9.5 4.5 4 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* ---------- 글자 수 ----------
   공백 포함: 줄바꿈만 빼고 센다. 공백 제외: 모든 공백 문자를 뺀다. 이모지 같은 글자는 한 글자로 센다. */
const countWith = t => Array.from(String(t || '').replace(/\r?\n/g, '')).length;
const countWithout = t => Array.from(String(t || '').replace(/\s/g, '')).length;
const fmt = n => n.toLocaleString('ko-KR');

/* ---------- 데이터 ---------- */
function normMeta(m){
  m = m && typeof m === 'object' ? m : {};
  const seen = new Set();
  const episodes = (Array.isArray(m.episodes) ? m.episodes : []).filter(e => e && okId(e.id) && !seen.has(e.id) && seen.add(e.id)).map(e => ({
    id: e.id, title: str(e.title, 200), scenes: (Array.isArray(e.scenes) ? e.scenes : []).filter(okId).slice(0, 60),
    memo: str(e.memo, 20000), status: EP_STATUS[e.status] ? e.status : 'draft', order: Number.isFinite(Number(e.order)) ? Math.min(1e9, Math.max(-1e9, Number(e.order))) : 0, updatedAt: num(e.updatedAt, 0, 1e14, 0)}));
  const removed = (Array.isArray(m.removed) ? m.removed : []).filter(okId).slice(-2000);
  return {version: 1, episodes: episodes.filter(e => !removed.includes(e.id)), removed, updatedAt: num(m.updatedAt, 0, 1e14, 0)};
}
/* 두 기기의 회차 목록 합치기: 회차마다 더 최근에 고친 쪽, 지운 회차는 양쪽 모두에서 뺀다 */
function mergeMeta(a, b){
  const removed = [...new Set(a.removed.concat(b.removed))].slice(-2000);
  const map = new Map();
  a.episodes.concat(b.episodes).forEach(e => { const o = map.get(e.id); if (!o || e.updatedAt > o.updatedAt) map.set(e.id, e); });
  return {version: 1, episodes: [...map.values()].filter(e => !removed.includes(e.id)).sort((x, y) => x.order - y.order),
    removed, updatedAt: Math.max(a.updatedAt, b.updatedAt)};
}
const sameMeta = (a, b) => JSON.stringify(a.episodes) === JSON.stringify(b.episodes) && a.removed.length === b.removed.length;

function loadMS(){
  const d = readLS(MSKEY) || {}, out = {works: {}, texts: {}};
  Object.keys(d.works || {}).forEach(id => { if (!okId(id)) return; const w = d.works[id] || {};
    out.works[id] = {meta: normMeta(w.meta), sha: typeof w.sha === 'string' ? w.sha : null, dirty: !!w.dirty}; });
  Object.keys(d.texts || {}).forEach(id => { if (!okId(id)) return; const t = d.texts[id] || {};
    out.texts[id] = {text: str(t.text, 2000000), work: okId(t.work) ? t.work : '', sha: typeof t.sha === 'string' ? t.sha : null, dirty: !!t.dirty, conflict: !!t.conflict}; });
  return out;
}
let MS = loadMS();
let LIB = normalize(readLS(KEY)) || {stories: [], glossary: []};
let gh = readLS(GHKEY); if (!validCfg(gh)) gh = null;
let ui = Object.assign({left: true, right: true, focus: false, rtab: 'scenes'}, readLS(WUIKEY) || {});
let W = null, EP = null;            // 지금 작품, 지금 회차
let sceneHint = '';                 // 플롯에서 "이 장면 원고 쓰기"로 들어왔을 때의 장면 id
let glossQ = '';

function persist(){ if (!writeLS(MSKEY, MS)) toast('이 기기에 임시 저장하지 못했습니다. 저장 공간을 확인해 주세요.'); }
let persistTimer = null;
function persistSoon(){ clearTimeout(persistTimer); persistTimer = setTimeout(persist, 400); }
function saveUI(){ writeLS(WUIKEY, ui); }

const workRec = id => MS.works[id] || (MS.works[id] = {meta: normMeta({}), sha: null, dirty: false});
const episodes = () => W ? workRec(W.id).meta.episodes : [];
const textRec = id => MS.texts[id] || (MS.texts[id] = {text: '', work: W ? W.id : '', sha: null, dirty: false, conflict: false});
const anyDirty = () => Object.values(MS.works).some(w => w.dirty) || Object.values(MS.texts).some(t => t.dirty && !t.conflict);
function touchMeta(){ const r = workRec(W.id); r.meta.updatedAt = Date.now(); r.dirty = true; persistSoon(); scheduleSave(); renderStatus(); }
function touchEp(e){ e.updatedAt = Date.now(); touchMeta(); }

/* ---------- GitHub ---------- */
let sync = gh ? 'checking' : 'off', saveTimer = null, saving = null;
const msPath = (wid, file) => `/contents/manuscripts/${encodeURIComponent(wid)}/${encodeURIComponent(file)}`;
const ghFetch = (path, opt) => ghRequest(gh, repoPathOf(gh) + path, opt);
const fail = (kind, msg) => Object.assign(new Error(msg || kind), {kind});
async function getFile(path){
  const r = await ghFetch(path);
  if (r.status === 404) return null;
  if (!r.ok) throw fail('offline', 'http ' + r.status);
  const j = await r.json();
  let text;
  if (j && j.encoding === 'base64' && j.content) text = b64decode(j.content);
  else { const r2 = await ghFetch(path, {raw: true}); if (!r2.ok) throw fail('offline'); text = await r2.text(); }
  return {text, sha: typeof j.sha === 'string' ? j.sha : null};
}
async function putFile(path, text, sha, message){
  const body = {message, content: b64encode(text)}; if (sha) body.sha = sha;
  const r = await ghFetch(path, {method: 'PUT', body});
  if (r.status === 409 || r.status === 422) throw fail('conflict');
  if (r.status === 404) throw fail('auth', 'missing');
  if (!r.ok) throw fail('offline', 'http ' + r.status);
  const j = await r.json(); return j && j.content && j.content.sha || null;
}
async function pullMeta(wid){
  const rec = workRec(wid), got = await getFile(msPath(wid, 'episodes.json'));
  if (!got) { if (rec.meta.episodes.length || rec.meta.removed.length) rec.dirty = true; rec.sha = null; return; }
  let remote; try { remote = normMeta(JSON.parse(got.text)); } catch(e) { throw fail('format'); }
  const merged = mergeMeta(rec.meta, remote);
  rec.dirty = rec.dirty || !sameMeta(merged, remote);
  rec.meta = merged; rec.sha = got.sha;
}
async function pushMeta(wid){
  const rec = workRec(wid);
  for (let tries = 0; tries < 2; tries++) {
    try { rec.sha = await putFile(msPath(wid, 'episodes.json'), JSON.stringify(rec.meta, null, 1), rec.sha, '원고 회차 목록 저장'); rec.dirty = false; return; }
    catch(e) { if (e.kind !== 'conflict' || tries) throw e; await pullMeta(wid); }   // 다른 기기에서 고쳤으면 합친 뒤 다시 올린다
  }
}
/* 회차 본문: 기기에서 고친 적 없으면 GitHub 쪽을 받고, 양쪽 다 바뀌었으면 충돌로 표시해 사용자가 고르게 한다 */
async function pullText(wid, eid){
  const t = textRec(eid); t.work = wid;
  const got = await getFile(msPath(wid, eid + '.md'));
  if (!got) { if (t.text) t.dirty = true; t.sha = null; return; }
  if (got.sha === t.sha) return;
  if (!t.dirty) { t.text = got.text; t.sha = got.sha; return; }
  if (got.text === t.text) { t.sha = got.sha; t.dirty = false; return; }
  t.conflict = true; t.remoteText = got.text; t.remoteSha = got.sha;
}
/* 폴더 목록 한 번으로 각 회차 파일의 버전(sha)을 보고, 바뀐 회차만 내려받는다 */
async function pullAllTexts(wid){
  const r = await ghFetch(`/contents/manuscripts/${encodeURIComponent(wid)}`);
  if (r.status === 404) { episodes().forEach(e => { const t = textRec(e.id); t.work = wid; if (t.text) t.dirty = true; t.sha = null; }); return; }
  if (!r.ok) throw fail('offline', 'http ' + r.status);
  const list = await r.json(), shas = new Map((Array.isArray(list) ? list : []).filter(f => f && typeof f.name === 'string').map(f => [f.name, f.sha]));
  for (const e of episodes()) {
    const t = textRec(e.id), sha = shas.get(e.id + '.md'); t.work = wid;
    if (!sha) { if (t.text) t.dirty = true; t.sha = null; continue; }
    if (sha !== t.sha) await pullText(wid, e.id);
  }
}
async function pushText(eid){
  const t = MS.texts[eid]; if (!t || !t.dirty || t.conflict || !okId(t.work)) return;
  const before = t.text;
  try { const sha = await putFile(msPath(t.work, eid + '.md'), before, t.sha, '원고 저장'); t.sha = sha; if (t.text === before) t.dirty = false; }
  catch(e) { if (e.kind === 'conflict') { try { await pullText(t.work, eid); } catch(_) {} if (!t.conflict) t.conflict = true; return; } throw e; }
}
function scheduleSave(){ if (!gh || saveTimer || sync === 'auth') return; saveTimer = setTimeout(flushSave, SAVE_DELAY); }
async function flushSave(){
  clearTimeout(saveTimer); saveTimer = null; persist();
  if (!gh || sync === 'auth' || sync === 'checking') return;
  if (saving) return saving;
  saving = (async () => {
    if (!anyDirty()) return;
    sync = 'saving'; renderStatus();
    try {
      for (const id of Object.keys(MS.works)) if (MS.works[id].dirty) await pushMeta(id);
      for (const id of Object.keys(MS.texts)) await pushText(id);
      sync = 'ok';
    } catch(e) { sync = e.kind === 'auth' ? 'auth' : 'offline'; }
    persist(); renderStatus(); renderConflict(); renderEpisodes();
  })();
  await saving; saving = null;
  if (anyDirty() && sync === 'ok') scheduleSave();
}
async function openRemote(){
  if (!gh || !W) { renderStatus(); return; }
  sync = 'checking'; renderStatus();
  try {
    // 플롯은 읽기만: 이 기기의 플롯에 올리지 않은 변경이 없을 때만 GitHub의 최신 플롯을 화면에 쓴다(기기 저장은 건드리지 않음)
    const lmeta = readLS(SYNCKEY) || {};
    if (!lmeta.dirty) { const got = await getFile('/contents/' + DATA_PATH); if (got && got.sha !== lmeta.sha) { const lib = normalize(JSON.parse(got.text)); if (lib) { LIB = lib; W = LIB.stories.find(w => w.id === W.id) || W; } } }
    await pullMeta(W.id);
    // 다른 기기에서 만든 회차를 처음 받아 왔거나, 보고 있던 회차가 다른 기기에서 지워졌으면 다시 고른다
    const eps = episodes();
    if (!EP || !eps.includes(EP)) { EP = eps.find(e => e.id === (EP && EP.id)) || eps.find(e => e.id === (ui.last || {})[W.id]) || eps[0] || null; rememberEp(); }
    await pullAllTexts(W.id);   // 회차 목록의 글자 수도 맞도록, 바뀐 회차는 모두 받는다
    sync = 'ok';
  } catch(e) { sync = e.kind === 'auth' ? 'auth' : 'offline'; }
  persist(); renderAll();
  if (anyDirty() && sync === 'ok') flushSave();
}

/* ---------- 엑셀 모드(시트 모드) ----------
   원고를 스프레드시트 칸 위에 쓰는 것처럼 보이게 한다. 회차는 시트 탭, 글자 수는 상태 표시줄의 '개수'. Ctrl+Shift+X로 켜고 끈다(플롯 화면과 함께). */
let xlw = !!readLS('story-plotter-xl');
const XL_TITLE = '업무정리_2026.xlsx', XCOLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const XL_ICON = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#1e7145"/><path d="M4 4h8v8H4z" fill="none" stroke="#fff" stroke-width="1.2"/><path d="M4 8h8M8 4v8" stroke="#fff" stroke-width="1.2"/></svg>');
function disguise(on){
  document.title = on ? XL_TITLE : '스토리 플로터 · 원고';
  const l = document.querySelector('link[rel="icon"]'); if (l) l.href = on ? XL_ICON : 'icon-180.png';
  document.documentElement.classList.toggle('xl', on);
}
function toggleXLW(force){ xlw = typeof force === 'boolean' ? force : !xlw; writeLS('story-plotter-xl', xlw); closeModal(); renderAll(); }
function renderXLW(){
  disguise(true);
  const eps = episodes(), t = EP ? textRec(EP.id) : null;
  const menu = ['파일', '홈', '삽입', '페이지 레이아웃', '수식', '데이터', '검토', '보기'];
  root.innerHTML = `<div class="xl-app">
    <div class="xl-top"><span class="xl-file">${XL_TITLE}</span><span id="w-status"></span></div>
    <div class="xl-menu">${menu.map(m => `<button type="button" data-xlw-menu="${m}" class="${m === '홈' ? 'on' : ''}${['페이지 레이아웃', '데이터', '검토'].includes(m) ? ' opt' : ''}">${m}</button>`).join('')}</div>
    <div class="xl-ribbon" aria-hidden="true"><span class="rb big">붙여넣기</span><span class="sep"></span><span class="rb">맑은 고딕 ▾</span><span class="rb">11 ▾</span><span class="rb b">가</span><span class="rb i">가</span><span class="rb u">가</span><span class="sep"></span><span class="rb">≡</span><span class="rb">≡</span><span class="rb">≡</span><span class="sep"></span><span class="rb">일반 ▾</span><span class="rb">%</span><span class="sep"></span><span class="rb">조건부 서식 ▾</span><span class="rb">Σ 자동 합계 ▾</span></div>
    <div class="xl-fx"><input class="xl-name" id="xlw-name" readonly aria-label="칸 이름" value="A1"><span class="xl-fxl">fx</span><input id="xlw-fx" readonly aria-label="현재 줄" tabindex="-1"></div>
    <div class="xlw-sheet">
      <div class="xlw-head" aria-hidden="true"><span class="xlw-corner"></span>${XCOLS.split('').map(c => `<span>${c}</span>`).join('')}</div>
      <div class="xlw-body"><div class="xlw-gutter" id="xlw-gutter" aria-hidden="true"></div>
        ${EP ? `<textarea id="w-text" class="xlw-text" spellcheck="true" lang="ko" aria-label="원고">${esc(t.text)}</textarea>` : '<div class="xlw-empty">시트가 없습니다. 아래 + 를 눌러 시트를 추가하세요.</div>'}</div>
    </div>
    <div class="xl-tabs">${eps.map((e, i) => `<button type="button" data-ep="${e.id}"${e === EP ? ' class="on"' : ''} title="${esc(e.title || '')}">Sheet${i + 1}</button>`).join('')}<button type="button" class="xl-plus" data-act="ep-new" aria-label="시트 추가">+</button><span class="spacer"></span></div>
    <div class="xl-status"><span>준비</span><span class="spacer"></span><span id="xlw-count"></span><span>100%</span></div>
  </div>`;
  renderStatus();
  const ta = $('#w-text'), gut = $('#xlw-gutter');
  const nums = () => { if (!gut) return; const n = Math.ceil(((ta ? ta.scrollHeight : 0) + 600) / 22); gut.innerHTML = Array.from({length: n}, (_, i) => `<span>${i + 1}</span>`).join(''); };
  const counts = () => { const el = $('#xlw-count'); if (el && EP) { const tx = textRec(EP.id).text; el.textContent = `개수: ${fmt(countWith(tx))}   합계: ${fmt(countWithout(tx))}`; } };
  const caret = () => { if (!ta) return; const before = ta.value.slice(0, ta.selectionStart), line = before.split('\n').length; $('#xlw-name').value = 'A' + line; $('#xlw-fx').value = ta.value.split('\n')[line - 1] || ''; };
  nums(); counts();
  if (!ta) return;
  ta.addEventListener('input', () => { const tr = textRec(EP.id); tr.text = ta.value; tr.work = W.id; tr.dirty = true; persistSoon(); scheduleSave(); renderStatus(); counts(); caret(); });
  ta.addEventListener('scroll', () => { gut.scrollTop = ta.scrollTop; if (ta.scrollTop + ta.clientHeight + 300 > gut.scrollHeight) nums(); });
  ['keyup', 'click'].forEach(ev => ta.addEventListener(ev, caret));
  caret();
}

/* ---------- 화면 ---------- */
const root = $('#root');
function toast(msg){
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2400);
}
let modalEl = null;
function openModal(html, cls){
  closeModal();
  modalEl = document.createElement('div'); modalEl.className = 'modal-wrap';
  modalEl.innerHTML = `<div class="modal ${cls || ''}" role="dialog" aria-modal="true">${html}</div>`;
  modalEl.addEventListener('mousedown', e => { if (e.target === modalEl) closeModal(); });
  document.body.appendChild(modalEl);
  const f = modalEl.querySelector('[autofocus]') || modalEl.querySelector('input,textarea,select,button'); if (f) setTimeout(() => f.focus(), 0);
  modalEl.querySelectorAll('[data-m="close"]').forEach(b => b.onclick = closeModal);
  return modalEl.querySelector('.modal');
}
function closeModal(){ if (modalEl) { modalEl.remove(); modalEl = null; } }
function askConfirm(msg, ok, onOk){
  const m = openModal(`<div class="modal-head"><h3>확인</h3></div><div class="modal-body">${esc(msg)}</div>
    <div class="modal-foot"><span class="spacer"></span><button class="btn" data-m="close">취소</button><button class="btn primary" data-m="yes">${esc(ok)}</button></div>`, 'sm');
  m.querySelector('[data-m="yes"]').onclick = () => { closeModal(); onOk(); };
}

const acts = () => (STRUCTS[W.story.structure] || STRUCTS.three).acts;
const actOf = s => Math.max(0, Math.min(s.act | 0, acts().length - 1));
const ordered = () => acts().flatMap((_, i) => W.scenes.filter(s => actOf(s) === i));
const sceneNo = () => { const m = {}; ordered().forEach((s, i) => m[s.id] = i + 1); return m; };
const charById = id => W.characters.find(c => c.id === id);
const glossAll = () => (W.glossary || []).map(t => [t, 'work']).concat((LIB.glossary || []).map(t => [t, 'lib']));
const avoidList = t => String(t.avoid || '').split(/[,，\n]/).map(x => x.trim()).filter(Boolean);
const epLabel = e => `${episodes().indexOf(e) + 1}화`;

function renderAll(){
  if (xlw && W) return renderXLW();
  disguise(false);
  if (!W) { root.innerHTML = `<div class="w-empty"><p>플롯에 작품이 없습니다.</p><a class="btn primary" href="./">플롯으로 가기</a></div>`; return; }
  root.innerHTML = `
  <div class="w-app${ui.left && !ui.focus ? '' : ' no-left'}${ui.right && !ui.focus ? '' : ' no-right'}${ui.focus ? ' focus' : ''}">
    <header class="w-top">
      <a class="btn w-back" data-nav href="./#plot" title="플롯으로">${ARROW}<span>플롯으로</span></a>
      <div class="w-title"><span class="crumbs">원고</span>
        <label class="sr" for="w-work">작품</label><select id="w-work" class="w-work">${LIB.stories.map(w => `<option value="${w.id}"${w === W ? ' selected' : ''}>${esc(w.story.title || '제목 없음')}</option>`).join('')}</select></div>
      <span id="w-status"></span>
      <button class="btn w-mob" data-act="toggle-left">회차</button>
      <button class="btn" data-act="speller">맞춤법 검사</button>
      <button class="btn w-mob" data-act="toggle-right">자료</button>
      <button class="btn w-desk" data-act="xl" title="Ctrl+Shift+X">엑셀 모드</button>
      <button class="btn w-desk" data-act="focus" aria-pressed="${ui.focus}">${ui.focus ? '집중 모드 끄기' : '집중 모드'}</button>
    </header>
    <div id="w-conflict"></div>
    <div class="w-body">
      <aside class="w-left" aria-label="회차 목록"><div id="w-eps"></div></aside>
      <main class="w-main" id="w-main"></main>
      <aside class="w-right" aria-label="자료"><div id="w-side"></div></aside>
      <div class="w-scrim" data-act="close-panels"></div>
    </div>
  </div>`;
  $('#w-work').addEventListener('change', e => openWork(e.target.value));
  renderStatus(); renderConflict(); renderEpisodes(); renderEditor(); renderSide();
}
function renderStatus(){
  const st = $('#w-status'); if (!st) return;
  const dirty = anyDirty();
  const [t, cls] = sync === 'off' ? ['이 기기에만 저장됨', ''] : sync === 'checking' ? ['GitHub 확인 중…', ''] : sync === 'saving' ? ['저장 중…', '']
    : sync === 'auth' ? ['GitHub 연결 확인 필요', 'dirty'] : sync === 'offline' ? [dirty ? '연결 끊김 · 이 기기에 보관 중' : '연결 끊김', 'dirty']
    : dirty ? ['저장 대기', ''] : ['GitHub에 저장됨', 'ok'];
  st.className = 'w-status ' + cls; st.textContent = t;
}
function renderConflict(){
  const box = $('#w-conflict'); if (!box) return;
  const t = EP && MS.texts[EP.id];
  box.innerHTML = t && t.conflict ? `<div class="notice warn"><span>${esc(epLabel(EP))}를 다른 기기에서도 고쳤습니다. 어느 쪽을 남길지 골라 주세요.</span>
    <span class="notice-btns"><button class="btn" data-act="use-remote">GitHub 버전 쓰기 (이 기기 글은 사본으로)</button><button class="btn" data-act="use-local">이 기기 버전으로 덮어쓰기</button></span></div>` : '';
}
function renderEpisodes(){
  const box = $('#w-eps'); if (!box) return;
  const eps = episodes(), total = eps.reduce((a, e) => a + countWith((MS.texts[e.id] || {}).text), 0);
  box.innerHTML = `<div class="w-eps-head"><span>회차 ${eps.length}개 · ${fmt(total)}자</span></div>
    <div class="w-eps">${eps.map((e, i) => { const n = countWith((MS.texts[e.id] || {}).text);
      return `<button type="button" class="w-ep${e === EP ? ' active' : ''}" data-ep="${e.id}" data-status="${e.status}"${e === EP ? ' aria-current="true"' : ''}>
        <i class="dot"></i><span class="w-ep-t"><b>${i + 1}화${e.title ? ' · ' + esc(e.title) : ''}</b><span>${e.status === 'done' ? '완성 · ' : e.status === 'revise' ? '퇴고 · ' : ''}${n ? fmt(n) + '자' : '비어 있음'}</span></span></button>`; }).join('')}</div>
    <button type="button" class="w-add" data-act="ep-new">+ 새 회차</button>`;
}
function renderEditor(){
  const m = $('#w-main'); if (!m) return;
  if (!EP) {
    m.innerHTML = `<div class="w-empty"><h2 class="sec">아직 회차가 없습니다</h2><p class="muted">회차를 만들고 원고를 시작하세요. 회차마다 플롯의 장면을 연결해 두면 옆에서 바로 볼 수 있습니다.</p><button class="btn primary" data-act="ep-new">+ 첫 회차 만들기</button></div>`;
    return;
  }
  const t = textRec(EP.id);
  m.innerHTML = `<div class="w-paper">
      <div class="w-ep-bar"><span class="muted small">${esc(epLabel(EP))}</span>
        <label class="sr" for="w-ep-status">상태</label><select id="w-ep-status">${Object.entries(EP_STATUS).map(([k, l]) => `<option value="${k}"${EP.status === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <span class="spacer"></span><button class="btn ghost" data-act="ep-up" title="앞으로">↑</button><button class="btn ghost" data-act="ep-down" title="뒤로">↓</button><button class="btn ghost danger" data-act="ep-del">회차 삭제</button></div>
      <input id="w-ep-title" class="w-ep-title" value="${esc(EP.title)}" placeholder="회차 제목" aria-label="회차 제목">
      <textarea id="w-text" class="w-text" spellcheck="true" lang="ko" aria-label="원고" placeholder="여기에 원고를 씁니다.">${esc(t.text)}</textarea>
    </div>
    <footer class="w-foot" id="w-foot"></footer>`;
  const ta = $('#w-text');
  ta.addEventListener('input', () => {
    t.text = ta.value; t.work = W.id; t.dirty = true; persistSoon(); scheduleSave(); renderStatus(); renderFoot(); scheduleEpsCount();
  });
  $('#w-ep-title').addEventListener('input', e => { EP.title = str(e.target.value, 200); touchEp(EP); scheduleEpsCount(); });
  $('#w-ep-status').addEventListener('change', e => { EP.status = e.target.value; touchEp(EP); renderEpisodes(); });
  renderFoot();
}
let epsTimer = null;
function scheduleEpsCount(){ clearTimeout(epsTimer); epsTimer = setTimeout(renderEpisodes, 300); }
function avoidHits(text){
  const hits = [];
  glossAll().forEach(([t]) => avoidList(t).forEach(a => { const n = text.split(a).length - 1; if (n) hits.push({a, term: t.term, n}); }));
  return hits;
}
function renderFoot(){
  const f = $('#w-foot'); if (!f || !EP) return;
  const text = textRec(EP.id).text, n = countWith(text), pct = Math.min(100, Math.round(n * 100 / GOAL)), hits = avoidHits(text);
  f.innerHTML = `<div class="w-goal"><span><b>${fmt(n)}</b> / ${fmt(GOAL)}자 <span class="small muted">(공백 포함)</span></span>
      <span class="w-bar" role="progressbar" aria-label="목표 글자 수" aria-valuemin="0" aria-valuemax="${GOAL}" aria-valuenow="${Math.min(n, GOAL)}"><span style="width:${pct}%"></span></span><span class="small">${pct}%</span></div>
    <span class="small muted">공백 제외 ${fmt(countWithout(text))}자</span>
    <span class="spacer"></span>
    ${hits.length ? `<button class="btn ghost w-hits" data-act="hits">표기 확인 ${hits.reduce((a, h) => a + h.n, 0)}곳</button>` : '<span class="small muted">표기 통일 이상 없음</span>'}`;
}
function renderSide(){
  const box = $('#w-side'); if (!box) return;
  const tabs = [['scenes', '장면'], ['gloss', '단어장'], ['memo', '회차 메모']];
  box.innerHTML = `<nav class="w-rtabs" aria-label="자료">${tabs.map(([k, l]) => `<button type="button" data-rtab="${k}"${ui.rtab === k ? ' aria-current="page"' : ''}>${l}</button>`).join('')}</nav>
    <div class="w-rbody" id="w-rbody"></div>`;
  renderSideBody();
}
function sceneCard(s, no){
  const chips = (s.chars || []).map(id => { const c = charById(id); return c ? `<span class="chip" style="--c:${esc(c.color)}"><i></i>${esc(c.name)}</span>` : ''; }).join('');
  return `<div class="w-scene" style="--h:var(--act${(actOf(s) % 5) + 1})"><div class="w-scene-h"><b class="no">#${no}</b><b>${esc(s.title || '제목 없는 장면')}</b></div>
    ${s.summary ? `<div class="small muted">${esc(s.summary)}</div>` : ''}
    <div class="w-scene-f"><span class="dots">${chips}</span><span class="pips">${[1,2,3,4,5].map(k => `<b class="${k <= (s.tension || 1) ? 'on' : ''}"></b>`).join('')}</span></div></div>`;
}
function renderSideBody(){
  const b = $('#w-rbody'); if (!b) return;
  if (ui.rtab === 'gloss') {
    b.innerHTML = `<label class="sr" for="w-gq">단어 검색</label><input id="w-gq" class="gloss-q" type="search" placeholder="단어, 뜻으로 검색" value="${esc(glossQ)}" autocomplete="off"><div id="w-glist" class="w-glist"></div>`;
    const draw = () => {
      const q = glossQ.trim().toLowerCase();
      const list = glossAll().filter(([t]) => !q || [t.term, t.desc, t.avoid].some(v => String(v || '').toLowerCase().includes(q)))
        .sort((x, y) => x[0].term.localeCompare(y[0].term, 'ko'));
      $('#w-glist').innerHTML = list.map(([t, sc]) => `<div class="w-term"><div class="term-head"><b>${esc(t.term)}</b><span class="term-cat">${esc(t.cat)}</span>${sc === 'lib' ? '<span class="small muted">공통</span>' : ''}</div>
          ${t.desc ? `<div class="small" style="white-space:pre-line">${esc(t.desc)}</div>` : ''}${avoidList(t).length ? `<div class="term-avoid">피할 표기: ${esc(avoidList(t).join(', '))}</div>` : ''}</div>`).join('')
        || `<p class="small muted">${glossAll().length ? '찾는 단어가 없습니다.' : '단어장이 비어 있습니다. 플롯의 단어장 탭에서 단어를 추가하세요.'}</p>`;
    };
    $('#w-gq').addEventListener('input', e => { glossQ = e.target.value; draw(); });
    draw(); return;
  }
  if (!EP) { b.innerHTML = '<p class="small muted">회차를 고르면 연결한 장면과 메모가 여기에 보입니다.</p>'; return; }
  if (ui.rtab === 'memo') {
    b.innerHTML = `<label class="sr" for="w-memo">회차 메모</label><textarea id="w-memo" class="w-memo" placeholder="이 회차에서 챙길 복선, 대사, 고칠 점">${esc(EP.memo)}</textarea>`;
    $('#w-memo').addEventListener('input', e => { EP.memo = str(e.target.value, 20000); touchEp(EP); });
    return;
  }
  const no = sceneNo(), linked = ordered().filter(s => EP.scenes.includes(s.id));
  const hint = sceneHint && !EP.scenes.includes(sceneHint) ? W.scenes.find(s => s.id === sceneHint) : null;
  const ids = new Set(); linked.forEach(s => { (s.chars || []).forEach(id => ids.add(id)); if (s.pov) ids.add(s.pov); });
  const people = [...ids].map(charById).filter(Boolean);
  b.innerHTML = `${hint ? `<div class="notice w-hint"><span>플롯에서 고른 장면 <b>#${no[hint.id]} ${esc(hint.title || '')}</b>이 이 회차에 연결되어 있지 않습니다.</span>
      <span class="notice-btns"><button class="btn" data-act="hint-link">이 회차에 연결</button><button class="btn" data-act="hint-new">새 회차로 시작</button></span></div>` : ''}
    <div class="w-sec-h"><h3>이 회차의 장면</h3><button class="btn" data-act="link-scenes">장면 연결</button></div>
    ${linked.map(s => sceneCard(s, no[s.id])).join('') || '<p class="small muted">연결한 장면이 없습니다. <b>장면 연결</b>로 플롯의 장면을 이 회차에 붙여 두세요.</p>'}
    ${people.length ? `<div class="w-sec-h"><h3>등장인물</h3></div>${people.map(c => `<div class="w-person"><i style="background:${esc(c.color)}"></i><span><b>${esc(c.name)}</b> <span class="muted">${esc([c.role, c.summary].filter(Boolean).join(' · '))}</span></span></div>`).join('')}` : ''}`;
}

/* ---------- 동작 ---------- */
function openWork(id, sceneId){
  W = LIB.stories.find(w => w.id === id) || W;
  if (!W) return;
  workRec(W.id);
  const eps = episodes();
  sceneHint = sceneId && W.scenes.some(s => s.id === sceneId) ? sceneId : '';
  EP = (sceneHint && eps.find(e => e.scenes.includes(sceneHint))) || eps.find(e => e.id === (ui.last || {})[W.id]) || eps[0] || null;
  if (sceneHint) { ui.rtab = 'scenes'; ui.right = true; }
  rememberEp(); renderAll(); openRemote();
}
function rememberEp(){ ui.last = Object.assign({}, ui.last, W && EP ? {[W.id]: EP.id} : {}); saveUI();
  try { history.replaceState(null, '', '#w=' + (W ? W.id : '') + (EP ? '&ep=' + EP.id : '')); } catch(e) {} }
async function selectEp(id){
  EP = episodes().find(e => e.id === id) || EP; rememberEp();
  if (window.innerWidth <= 900) ui.left = false;
  renderAll();
  if (gh && sync === 'ok') { try { await pullText(W.id, EP.id); persist(); if ($('#w-text') && $('#w-text').value !== textRec(EP.id).text && !textRec(EP.id).dirty) renderEditor(); renderConflict(); renderEpisodes(); } catch(e) {} }
}
function newEp(sceneIds, title){
  const eps = episodes(), e = {id: uid('e'), title: title || '', scenes: sceneIds || [], memo: '', status: 'draft', order: eps.length ? eps[eps.length - 1].order + 1 : 0, updatedAt: Date.now()};
  eps.push(e); EP = e; textRec(e.id).work = W.id; touchMeta(); rememberEp(); renderAll();
  const t = $('#w-ep-title'); if (t && !title) t.focus(); else { const x = $('#w-text'); if (x) x.focus(); }
}
function moveEp(d){
  const eps = episodes(), i = eps.indexOf(EP), j = i + d; if (j < 0 || j >= eps.length) return;
  [eps[i], eps[j]] = [eps[j], eps[i]]; eps.forEach((e, k) => { if (e.order !== k) { e.order = k; e.updatedAt = Date.now(); } }); touchMeta(); renderAll();
}
function delEp(){
  const e = EP, t = MS.texts[e.id], n = countWith(t && t.text);
  askConfirm(`${epLabel(e)}${e.title ? ' 「' + e.title + '」' : ''} 회차를 삭제할까요?${n ? ` 원고 ${fmt(n)}자가 함께 지워집니다. 연결된 GitHub에 올렸던 원고는 저장소 기록에서 되살릴 수 있습니다.` : ''}`, '삭제', async () => {
    const rec = workRec(W.id);
    rec.meta.episodes = rec.meta.episodes.filter(x => x !== e); rec.meta.removed.push(e.id);
    const sha = t && t.sha; delete MS.texts[e.id];
    EP = rec.meta.episodes[0] || null; touchMeta(); rememberEp(); renderAll();
    if (gh && sha) { try { await ghFetch(msPath(W.id, e.id + '.md'), {method: 'DELETE', body: {message: '원고 회차 삭제', sha}}); } catch(_) {} }
  });
}
function linkScenes(){
  const no = sceneNo();
  const groups = acts().map((a, i) => { const list = W.scenes.filter(s => actOf(s) === i); return list.length ? `<div class="w-link-g"><div class="w-link-act" style="color:var(--act${(i % 5) + 1})">${esc(a[0])}</div>${list.map(s => {
    const other = episodes().find(e => e !== EP && e.scenes.includes(s.id));
    return `<label class="w-link"><input type="checkbox" value="${s.id}"${EP.scenes.includes(s.id) ? ' checked' : ''}><span><b>#${no[s.id]} ${esc(s.title || '제목 없는 장면')}</b>${other ? ` <span class="small muted">· ${esc(epLabel(other))}에도 연결됨</span>` : ''}${s.summary ? `<span class="small muted w-link-s">${esc(s.summary)}</span>` : ''}</span></label>`; }).join('')}</div>` : ''; }).join('');
  const m = openModal(`<div class="modal-head"><h3>${esc(epLabel(EP))}에 연결할 장면</h3><button class="x" data-m="close" aria-label="닫기">×</button></div>
    <div class="modal-body">${groups || '<p class="muted">플롯에 장면이 없습니다. 플롯 보드에서 장면을 먼저 만들어 주세요.</p>'}</div>
    <div class="modal-foot"><span class="spacer"></span><button class="btn" data-m="close">취소</button><button class="btn primary" data-m="ok">적용</button></div>`);
  m.querySelector('[data-m="ok"]').onclick = () => {
    EP.scenes = [...m.querySelectorAll('input[type=checkbox]:checked')].map(x => x.value).filter(okId);
    touchEp(EP); closeModal(); renderSideBody();
  };
}
function showHits(){
  const ta = $('#w-text'), hits = avoidHits(textRec(EP.id).text);
  const m = openModal(`<div class="modal-head"><h3>표기 통일 확인</h3><button class="x" data-m="close" aria-label="닫기">×</button></div>
    <div class="modal-body">${hits.map((h, i) => `<div class="gloss-hit"><span><s>${esc(h.a)}</s> → <b>${esc(h.term)}</b> <span class="small muted">${h.n}곳</span></span><span class="spacer"></span><button class="btn" data-find="${i}">찾기</button><button class="btn" data-fix="${i}">모두 바꾸기</button></div>`).join('')}
      <p class="small muted">단어장의 '피할 표기'를 이 회차 원고에서 찾았습니다.</p></div>`, 'sm');
  m.querySelectorAll('[data-find]').forEach(b => b.onclick = () => {
    const h = hits[+b.dataset.find], at = ta.value.indexOf(h.a); closeModal(); if (at < 0) return;
    ta.focus(); ta.setSelectionRange(at, at + h.a.length);
  });
  m.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => {
    const h = hits[+b.dataset.fix]; ta.focus(); ta.select();
    // 되돌리기(Ctrl+Z)가 되도록 편집 명령으로 바꾼다
    const next = ta.value.split(h.a).join(h.term);
    if (!document.execCommand || !document.execCommand('insertText', false, next)) ta.value = next;
    ta.dispatchEvent(new Event('input')); closeModal(); toast(`"${h.a}"를 "${h.term}"(으)로 ${h.n}곳 바꿨습니다`); showHitsIfAny();
  });
}
function showHitsIfAny(){ if (avoidHits(textRec(EP.id).text).length) showHits(); }
/* 맞춤법 검사: 브라우저 밑줄(①) + 외부 검사기에 붙여 넣기(②). 원고는 사용자가 붙여 넣을 때만 그 사이트로 간다. */
function speller(){
  if (!EP) { toast('회차를 먼저 골라 주세요'); return; }
  const text = textRec(EP.id).text, SIZE = 500;
  const pieces = []; let cur = '';
  text.split(/(\n+)/).forEach(p => { if ((cur + p).length > SIZE && cur.trim()) { pieces.push(cur); cur = ''; } cur += p; while (cur.length > SIZE) { pieces.push(cur.slice(0, SIZE)); cur = cur.slice(SIZE); } });
  if (cur.trim()) pieces.push(cur);
  let k = 0;
  const words = [...new Set(glossAll().map(([t]) => t.term).filter(Boolean))];
  const m = openModal(`<div class="modal-head"><h3>맞춤법 검사</h3><button class="x" data-m="close" aria-label="닫기">×</button></div>
    <div class="modal-body w-speller">
      <p class="small" style="margin-top:0"><b>1. 쓰는 중에는</b> 원고의 빨간 밑줄을 보세요(브라우저가 지원할 때). 단어장 단어에 밑줄이 그어지면 오른쪽 클릭 → <b>사전에 추가</b>로 한 번 등록해 두면 됩니다.</p>
      <p class="small"><b>2. 꼼꼼히 볼 때는</b> 원고를 복사해 맞춤법 검사기에 붙여 넣으세요. 원고는 붙여 넣는 순간에만 그 사이트로 갑니다.</p>
      <div class="w-sp-row"><button class="btn primary" data-sp="all">원고 전체 복사 (${fmt(text.length)}자)</button>
        <span class="w-sp-piece"><button class="btn" data-sp="piece">조각 복사</button><span id="sp-k" class="small muted"></span><button class="btn ghost" data-sp="prev" aria-label="이전 조각">‹</button><button class="btn ghost" data-sp="next" aria-label="다음 조각">›</button></span></div>
      <p class="small muted" style="margin:4px 0 12px">검사기마다 한 번에 넣을 수 있는 글자 수가 다릅니다. 길면 ${SIZE}자 안팎의 조각으로 나눠 복사하세요(문단 단위로 나눕니다).</p>
      <div class="w-sp-links">${SPELLERS.map(([n, u]) => `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n)} 열기 ↗</a>`).join('')}</div>
      ${words.length ? `<div class="w-sp-words"><div class="small"><b>단어장 단어</b> · 검사기가 틀렸다고 해도 그대로 두세요</div><div class="small muted">${esc(words.join(', '))}</div></div>` : ''}
    </div>`);
  const label = () => { $('#sp-k', m).textContent = pieces.length ? `${k + 1} / ${pieces.length}` : '없음'; };
  const copy = (t, msg) => navigator.clipboard.writeText(t).then(() => toast(msg), () => toast('복사하지 못했습니다. 원고를 직접 선택해 복사해 주세요.'));
  m.querySelector('[data-sp="all"]').onclick = () => copy(text, '원고 전체를 복사했습니다');
  m.querySelector('[data-sp="piece"]').onclick = () => { if (!pieces.length) return; copy(pieces[k], `${k + 1}번째 조각을 복사했습니다`); if (k < pieces.length - 1) { k++; label(); } };
  m.querySelector('[data-sp="prev"]').onclick = () => { if (k > 0) { k--; label(); } };
  m.querySelector('[data-sp="next"]').onclick = () => { if (k < pieces.length - 1) { k++; label(); } };
  label();
}
async function resolve(useRemote){
  const t = MS.texts[EP.id]; if (!t || !t.conflict) return;
  if (useRemote) {
    const mine = t.text, e = EP;
    t.text = t.remoteText || ''; t.sha = t.remoteSha || t.sha; t.dirty = false; t.conflict = false; delete t.remoteText; delete t.remoteSha;
    if (mine.trim()) {   // 이 기기 글은 바로 뒤에 사본 회차로 남긴다
      const eps = episodes(), c = {id: uid('e'), title: (e.title || epLabel(e)) + ' (이 기기 사본)', scenes: e.scenes.slice(), memo: '', status: 'draft', order: e.order + 0.5, updatedAt: Date.now()};
      eps.splice(eps.indexOf(e) + 1, 0, c); MS.texts[c.id] = {text: mine, work: W.id, sha: null, dirty: true, conflict: false};
      eps.forEach((x, k) => { if (x.order !== k) { x.order = k; x.updatedAt = Date.now(); } });   // 사본이 원본 바로 뒤에 오도록 순서를 다시 매긴다
    }
    touchMeta(); toast('GitHub 버전을 불러왔습니다. 이 기기 글은 바로 아래 사본 회차에 있습니다.');
  } else {
    t.sha = t.remoteSha || t.sha; t.conflict = false; t.dirty = true; delete t.remoteText; delete t.remoteSha;
    toast('이 기기 버전으로 덮어씁니다. 이전 버전은 GitHub 기록에 남아 있습니다.');
  }
  persist(); renderAll(); flushSave();
}

/* ---------- 이벤트 ---------- */
document.addEventListener('click', e => {
  const t = e.target;
  const xm = t.closest && t.closest('[data-xlw-menu]');
  if (xm) {
    if (xm.dataset.xlwMenu === '보기') return toggleXLW(false);
    if (xm.dataset.xlwMenu === '파일') { leaving = true; location.href = './#plot'; }
    return;
  }
  const ep = t.closest('[data-ep]'); if (ep) return selectEp(ep.dataset.ep);
  const rt = t.closest('[data-rtab]'); if (rt) { ui.rtab = rt.dataset.rtab; saveUI(); renderSide(); return; }
  const a = t.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act;
  if (act === 'ep-new') return newEp();
  if (act === 'ep-up') return moveEp(-1);
  if (act === 'ep-down') return moveEp(1);
  if (act === 'ep-del') return delEp();
  if (act === 'link-scenes') return linkScenes();
  if (act === 'hits') return showHits();
  if (act === 'speller') return speller();
  if (act === 'xl') return toggleXLW(true);
  if (act === 'use-remote') return resolve(true);
  if (act === 'use-local') return askConfirm('GitHub에 있는 다른 기기의 원고를 이 기기 원고로 덮어씁니다. 이전 버전은 GitHub 기록에서 되살릴 수 있습니다.', '덮어쓰기', () => resolve(false));
  if (act === 'hint-link') { if (EP) { EP.scenes.push(sceneHint); touchEp(EP); } sceneHint = ''; return renderSideBody(); }
  if (act === 'hint-new') { const s = W.scenes.find(x => x.id === sceneHint); sceneHint = ''; return newEp([s.id], s.title); }
  if (act === 'focus') { ui.focus = !ui.focus; saveUI(); return renderAll(); }
  if (act === 'toggle-left') { ui.left = !ui.left; ui.right = false; saveUI(); return $('.w-app').className = appClass(); }
  if (act === 'toggle-right') { ui.right = !ui.right; ui.left = false; saveUI(); return $('.w-app').className = appClass(); }
  if (act === 'close-panels') { ui.left = ui.right = false; saveUI(); return $('.w-app').className = appClass(); }
});
const appClass = () => `w-app${ui.left && !ui.focus ? '' : ' no-left'}${ui.right && !ui.focus ? '' : ' no-right'}${ui.focus ? ' focus' : ''}`;
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && modalEl) { closeModal(); return; }
  if (e.ctrlKey && e.shiftKey && (e.key === 'X' || e.key === 'x' || e.code === 'KeyX')) { e.preventDefault(); toggleXLW(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); persist(); if (gh) flushSave(); else toast('이 기기에 저장했습니다'); }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { persist(); if (gh && anyDirty()) flushSave(); } });
let leaving = false;
window.addEventListener('beforeunload', e => { persist(); if (gh && anyDirty() && !leaving) { flushSave(); e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('click', async e => {
  const a = e.target.closest && e.target.closest('a[data-nav]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); e.stopPropagation(); persist();
  if (gh && anyDirty()) await Promise.race([flushSave(), new Promise(r => setTimeout(r, 3000))]);
  leaving = true; location.href = a.getAttribute('href');
}, true);
window.addEventListener('online', () => { if (gh && sync === 'offline') openRemote(); });

/* ---------- 시작 ---------- */
(function start(){
  const q = new URLSearchParams(location.hash.slice(1));
  let cur = null; try { cur = localStorage.getItem(CURKEY); } catch(e) {}
  const wid = okId(q.get('w')) ? q.get('w') : cur;
  if (window.innerWidth <= 900) { ui.left = false; ui.right = false; }
  W = LIB.stories.find(w => w.id === wid) || LIB.stories[0] || null;
  if (!W) { renderAll(); return; }
  const ep = q.get('ep');
  if (okId(ep)) { ui.last = Object.assign({}, ui.last, {[W.id]: ep}); }
  openWork(W.id, okId(q.get('scene')) ? q.get('scene') : '');
})();
})();

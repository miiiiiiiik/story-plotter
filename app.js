
(function(){
"use strict";
const {KEY, OLDKEY, OPENKEY, CURKEY, STRUCTS, ACT_HUES, ROLES, STATUS, KINDS, ORIGINS, FACTS, CATS, REL, COLORS,
  esc, uid, ID_RE, COLOR_RE, okId, str, num, keepText, normGloss, normalize, readLS, writeLS,
  SYNCKEY, GHKEY, BACKUPKEY, API, DATA_PATH, validCfg, ghRequest, b64encode, b64decode} = window.SPCore;   // core.js
const ghFetch = (path, opt) => ghRequest(gh, path, opt);

const $ = (s, el=document) => el.querySelector(s);
const ageText = a => { a = String(a || '').trim(); return /^\d+$/.test(a) ? a + '세' : a; };   // "30"은 "30세", "30대"·"불명"은 그대로

const ICON_FOLDER = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 4.2c0-.7.6-1.2 1.2-1.2h3.4l1.5 1.6h5.7c.7 0 1.2.5 1.2 1.2v6.5c0 .7-.5 1.2-1.2 1.2H2.7c-.7 0-1.2-.5-1.2-1.2z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>';
const ICON_DOC = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.8h5.2L12.5 5v8.7c0 .3-.2.5-.5.5H4c-.3 0-.5-.2-.5-.5V2.3c0-.3.2-.5.5-.5z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M9 1.9V5h3.4M5.6 8h4.8M5.6 10.4h4.8" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>';
const ICON_SIDE = '<svg viewBox="0 0 18 18" aria-hidden="true"><rect x="1.8" y="2.8" width="14.4" height="12.4" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6.8 3v12" stroke="currentColor" stroke-width="1.4"/></svg>';

function blankWork(title, folder){
  return {id: uid('w'), folder: folder || null, updatedAt: Date.now(),
    story:{title: title || '새 작품', logline:'', genre:'', theme:'', synopsis:'', structure:'three', kind:'original'}, characters:[], scenes:[], relations:[], groups:[], facts:[], glossary:[]};
}

let LIB, S, notice = '';
let meta = readLS(SYNCKEY) || {};   // {sha: 마지막으로 맞춘 GitHub 버전, dirty: 아직 올리지 않은 변경}
(function load(){
  LIB = normalize(readLS(KEY)) || {version: 3, updatedAt: 0, folders: [], stories: [], inbox: [], seenIssues: [], glossary: []};
  if (!LIB.stories.length) LIB.stories.push(blankWork());
  let cur = null; try { cur = localStorage.getItem(CURKEY); } catch(e) {}
  S = LIB.stories.find(w => w.id === cur) || LIB.stories[0];
})();
let openSet = new Set(readLS(OPENKEY) || LIB.folders.map(f => f.id));
function saveUI(){ try { localStorage.setItem(OPENKEY, JSON.stringify([...openSet])); localStorage.setItem(CURKEY, S.id); } catch(e) {} }

let dirty = !!meta.dirty;
const TABS = ['overview','fan','characters','plot','relations','glossary','inbox'];
const isFan = () => S.story.kind === 'fan';
const facts = () => S.facts || (S.facts = []);
const tabList = () => [['overview','개요']].concat(isFan() ? [['fan','2차 창작']] : [], [['characters','등장인물'],['plot','플롯 보드'],['relations','관계도'],['glossary','단어장'],['inbox','글감함']]);
function fixTab(){ if (tab === 'fan' && !isFan()) tab = 'overview'; }
let tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'plot';
let focusChar = '';
let sideOpen = false;   // 서재는 필요할 때 여는 서랍
let selScene = '';      // 플롯 보드 오른쪽 편집 패널에 열린 장면
const wide = () => window.innerWidth > 900;

function persistLocal(){
  if (!writeLS(KEY, LIB)) toast('이 기기에 임시 저장하지 못했습니다. 저장 공간을 확인해 주세요.');
  meta.dirty = dirty; writeLS(SYNCKEY, meta);
}
function change(){
  S.updatedAt = LIB.updatedAt = Date.now();
  dirty = true;
  persistLocal();
  scheduleSave();
  renderStatus();
}

/* ---------- 서재: 폴더와 작품 ---------- */
const folderById = id => LIB.folders.find(f => f.id === id);
const subFolders = pid => LIB.folders.filter(f => (f.parent || null) === pid);
const worksIn = pid => LIB.stories.filter(w => (w.folder || null) === pid);
function descendants(fid){ const out = new Set(); (function walk(id){ subFolders(id).forEach(f => { out.add(f.id); walk(f.id); }); })(fid); return out; }
function countIn(fid){ const ids = descendants(fid); ids.add(fid); return LIB.stories.filter(w => ids.has(w.folder)).length; }
function pathOf(fid){ const p = []; let f = folderById(fid); while (f) { p.unshift(f); f = folderById(f.parent); } return p; }
function flatFolders(){ const out = []; (function walk(pid, d){ subFolders(pid).forEach(f => { out.push({f, d}); walk(f.id, d + 1); }); })(null, 0); return out; }
function revealFolder(fid){ pathOf(fid).forEach(f => openSet.add(f.id)); }

function treeHTML(pid, d){
  const fs = subFolders(pid).map(f => {
    const open = openSet.has(f.id);
    return `<div class="tnode">
      <div class="trow folder" data-folder="${f.id}" draggable="true" tabindex="0" style="--d:${d}" title="${esc(f.name)}">
        <button class="caret" data-toggle="${f.id}" aria-expanded="${open}" aria-label="${open ? '접기' : '펼치기'}">▶</button>
        ${ICON_FOLDER}<span class="tname">${esc(f.name)}</span><span class="tcount">${countIn(f.id)}</span>
        <button class="tmore" data-menu-folder="${f.id}" aria-label="폴더 메뉴">⋯</button>
      </div>
      ${open ? `<div class="tchildren" style="--d:${d + 1}">${treeHTML(f.id, d + 1) || `<div class="tempty" style="--d:${d + 1}">비어 있음</div>`}</div>` : ''}
    </div>`;
  }).join('');
  const ws = worksIn(pid).map(w => `
    <div class="trow work${w.id === S.id ? ' active' : ''}" data-work="${w.id}" draggable="true" tabindex="0" style="--d:${d}" title="${esc(w.story.title)}">
      <span class="caret-sp"></span>${ICON_DOC}<span class="tname">${esc(w.story.title || '제목 없음')}</span>
      <button class="tmore" data-menu-work="${w.id}" aria-label="작품 메뉴">⋯</button>
    </div>`).join('');
  return fs + ws;
}
function renderTree(){ const t = $('#tree'); if (t) t.innerHTML = treeHTML(null, 0); }
function renderCrumbs(){
  const c = $('#crumbs'); if (!c) return;
  const p = pathOf(S.folder);
  c.textContent = p.length ? p.map(f => f.name).join(' › ') : '서재';
}
function openWork(id){
  const w = LIB.stories.find(x => x.id === id); if (!w) return;
  S = w; focusChar = ''; revealFolder(w.folder); saveUI();
  sideOpen = false; selScene = ''; relFocus = '';
  renderShell();
}
function newWork(fid){
  const w = blankWork('', fid); w.story.title = '';
  LIB.stories.push(w); S = w; revealFolder(fid); change(); saveUI();
  tab = 'overview'; sideOpen = false; selScene = '';
  renderShell();
  const t = $('#story-title'); if (t) { t.placeholder = '작품 제목'; t.focus(); }
}
function newFolder(pid){
  promptBox(pid ? `"${folderById(pid).name}" 안에 새 폴더` : '새 폴더', '', '폴더 이름', name => {
    const f = {id: uid('f'), name, parent: pid || null};
    LIB.folders.push(f); openSet.add(f.id); revealFolder(pid); change(); saveUI(); renderTree();
  });
}
function moveItem(kind, id, target){
  target = target || null;
  if (kind === 'folder') {
    const f = folderById(id); if (!f) return;
    if (target === id || descendants(id).has(target)) { toast('폴더를 자기 안으로 옮길 수는 없습니다'); return; }
    if ((f.parent || null) === target) return;
    f.parent = target;
  } else {
    const w = LIB.stories.find(x => x.id === id); if (!w || (w.folder || null) === target) return;
    w.folder = target;
  }
  if (target) revealFolder(target), openSet.add(target);
  change(); saveUI(); renderTree(); renderCrumbs();
}
function pickFolder(kind, id){
  const cur = kind === 'folder' ? (folderById(id).parent || null) : (LIB.stories.find(x => x.id === id).folder || null);
  const bad = kind === 'folder' ? descendants(id).add(id) : new Set();
  const name = kind === 'folder' ? folderById(id).name : LIB.stories.find(x => x.id === id).story.title;
  const items = [`<button data-dest="" ${cur === null ? 'disabled' : ''}>${ICON_FOLDER}서재 (최상위)${cur === null ? ' · 현재 위치' : ''}</button>`]
    .concat(flatFolders().map(({f, d}) => `<button data-dest="${f.id}" style="--d:${d + 1}" ${bad.has(f.id) || cur === f.id ? 'disabled' : ''}>${ICON_FOLDER}${esc(f.name)}${cur === f.id ? ' · 현재 위치' : ''}</button>`));
  const m = openModal(`<div class="modal-head"><h3>"${esc(name || '제목 없음')}" 옮기기</h3><button class="x" data-m="close" aria-label="닫기">×</button></div>
    <div class="modal-body"><div class="pick-list">${items.join('')}</div></div>`, 'sm');
  m.querySelector('[data-m="close"]').onclick = () => closeModal();
  m.querySelectorAll('[data-dest]').forEach(b => b.onclick = () => { closeModal(true); moveItem(kind, id, b.dataset.dest || null); });
}
function ensureCurrent(){
  if (!LIB.stories.length) LIB.stories.push(blankWork());
  if (!LIB.stories.includes(S)) S = LIB.stories[0];
}
/* 서재 구조를 바꾸는 작업(삭제·이동)을 실행하고, 그 작업만 되돌리는 함수를 돌려준다.
   작품 내용은 같은 객체를 그대로 다시 넣으므로, 되돌리기 전에 다른 작품에서 고친 내용은 사라지지 않는다. */
function treeOp(fn){
  const lib = LIB, f0 = LIB.folders.slice(), w0 = LIB.stories.slice();
  const fp = new Map(f0.map(f => [f, f.parent])), wf = new Map(w0.map(w => [w, w.folder]));
  fn();
  const fNow = new Set(LIB.folders), wNow = new Set(LIB.stories);
  const movedF = f0.filter(f => fNow.has(f) && f.parent !== fp.get(f)).map(f => [f, fp.get(f)]);
  const movedW = w0.filter(w => wNow.has(w) && w.folder !== wf.get(w)).map(w => [w, wf.get(w)]);
  const goneF = f0.map((f, i) => [f, i]).filter(([f]) => !fNow.has(f));
  const goneW = w0.map((w, i) => [w, i]).filter(([w]) => !wNow.has(w));
  return () => {
    if (LIB !== lib) return false;   // 그사이 GitHub 버전으로 바뀌었으면 되돌리지 않는다
    goneF.forEach(([f, i]) => LIB.folders.splice(Math.min(i, LIB.folders.length), 0, f));
    goneW.forEach(([w, i]) => LIB.stories.splice(Math.min(i, LIB.stories.length), 0, w));
    movedF.forEach(([f, p]) => f.parent = p);
    movedW.forEach(([w, p]) => w.folder = p);
    const ids = new Set(LIB.folders.map(f => f.id));   // 그사이 지워진 폴더를 가리키면 최상위로
    LIB.folders.forEach(f => { if (f.parent && !ids.has(f.parent)) f.parent = null; });
    LIB.stories.forEach(w => { if (w.folder && !ids.has(w.folder)) w.folder = null; });
    return true;
  };
}
function afterTreeOp(msg, undo){
  ensureCurrent(); change(); saveUI(); renderShell();
  undoToast(msg, () => {
    if (!undo()) { toast('되돌리지 못했습니다'); return; }
    ensureCurrent(); change(); saveUI(); renderShell(); toast('되돌렸습니다');
  });
}
function deleteFolder(fid){
  const f = folderById(fid), ids = descendants(fid); ids.add(fid);
  const n = LIB.stories.filter(w => ids.has(w.folder)).length, sub = ids.size - 1;
  const removeAll = () => afterTreeOp(`"${f.name}" 폴더를 삭제했습니다`, treeOp(() => {
    LIB.folders = LIB.folders.filter(x => !ids.has(x.id));
    LIB.stories = LIB.stories.filter(w => !ids.has(w.folder));
  }));
  if (!n && !sub) { askConfirm(`"${f.name}" 폴더를 삭제할까요?`, '삭제', removeAll); return; }
  const p = f.parent || null, dest = p ? `"${folderById(p).name}" 폴더로` : '서재 최상위로';
  const detail = [sub ? `하위 폴더 ${sub}개` : '', n ? `작품 ${n}편` : ''].filter(Boolean).join('와 ');
  const m = openModal(`<div class="modal-head"><h3>"${esc(f.name)}" 폴더 삭제</h3></div>
    <div class="modal-body">이 폴더 안에 ${esc(detail)}이 있습니다.<br><b>폴더만 삭제</b>하면 안에 있던 ${n && sub ? '작품과 하위 폴더는' : n ? '작품은' : '하위 폴더는'} ${esc(dest)} 옮겨집니다.</div>
    <div class="modal-foot"><button class="btn danger" data-m="all">내용까지 모두 삭제</button><span class="spacer"></span><button class="btn" data-m="no">취소</button><button class="btn primary" data-m="keep">폴더만 삭제</button></div>`, 'sm');
  m.querySelector('[data-m="no"]').onclick = () => closeModal();
  m.querySelector('[data-m="all"]').onclick = () => { closeModal(true); removeAll(); };
  m.querySelector('[data-m="keep"]').onclick = () => {
    closeModal(true);
    if (p) { revealFolder(p); openSet.add(p); }
    afterTreeOp(`"${f.name}" 폴더를 삭제하고 안의 내용을 ${dest} 옮겼습니다`, treeOp(() => {
      subFolders(fid).forEach(x => x.parent = p);
      worksIn(fid).forEach(w => w.folder = p);
      LIB.folders = LIB.folders.filter(x => x !== f);
    }));
  };
}
function deleteWork(id){
  const w = LIB.stories.find(x => x.id === id);
  askConfirm(`"${w.story.title || '제목 없음'}" 작품을 삭제할까요? 인물, 장면, 관계가 모두 지워집니다.`, '삭제', () => {
    afterTreeOp(`"${w.story.title || '제목 없음'}" 작품을 삭제했습니다`, treeOp(() => { LIB.stories = LIB.stories.filter(x => x !== w); }));
  });
}
function duplicateWork(id){
  const w = LIB.stories.find(x => x.id === id), c = JSON.parse(JSON.stringify(w));
  c.id = uid('w'); c.story.title = (w.story.title || '제목 없음') + ' (사본)'; c.updatedAt = Date.now();
  LIB.stories.splice(LIB.stories.indexOf(w) + 1, 0, c); change(); renderTree(); toast('사본을 만들었습니다');
}
let menuEl = null;
function closeMenu(){ if (menuEl) { menuEl.remove(); menuEl = null; } }
function openMenu(anchor, items){
  closeMenu();
  menuEl = document.createElement('div'); menuEl.className = 'menu'; menuEl.setAttribute('role', 'menu');
  items.forEach(it => {
    if (it === '-') { menuEl.appendChild(document.createElement('hr')); return; }
    const b = document.createElement('button'); b.textContent = it[0]; b.setAttribute('role', 'menuitem');
    if (it[2]) b.className = 'danger';
    b.onclick = () => { closeMenu(); it[1](); };
    menuEl.appendChild(b);
  });
  document.body.appendChild(menuEl);
  const r = anchor.getBoundingClientRect(), mw = menuEl.offsetWidth, mh = menuEl.offsetHeight;
  menuEl.style.left = Math.max(8, Math.min(r.left, window.innerWidth - mw - 8)) + 'px';
  menuEl.style.top = (r.bottom + mh + 8 > window.innerHeight ? Math.max(8, r.top - mh - 4) : r.bottom + 4) + 'px';
  menuEl.querySelector('button').focus();
}
function folderMenu(btn, fid){
  const f = folderById(fid);
  openMenu(btn, [
    ['이 폴더에 새 작품', () => newWork(fid)],
    ['하위 폴더 만들기', () => newFolder(fid)],
    '-',
    ['이름 바꾸기', () => promptBox('폴더 이름 바꾸기', f.name, '폴더 이름', v => { f.name = v; change(); renderTree(); renderCrumbs(); })],
    ['다른 폴더로 옮기기', () => pickFolder('folder', fid)],
    '-',
    ['폴더 삭제', () => deleteFolder(fid), true]
  ]);
}
function workMenu(btn, id){
  const w = LIB.stories.find(x => x.id === id);
  openMenu(btn, [
    ['열기', () => openWork(id)],
    ['이름 바꾸기', () => promptBox('작품 제목 바꾸기', w.story.title, '작품 제목', v => { w.story.title = v; change(); renderTree(); const t = $('#story-title'); if (t && w === S) t.value = v; })],
    ['복제', () => duplicateWork(id)],
    ['다른 폴더로 옮기기', () => pickFolder('work', id)],
    '-',
    ['작품 삭제', () => deleteWork(id), true]
  ]);
}

/* ---------- helpers ---------- */
const acts = () => (STRUCTS[S.story.structure] || STRUCTS.three).acts;
const hue = i => ACT_HUES[i % ACT_HUES.length];
const actOf = s => Math.max(0, Math.min(s.act|0, acts().length - 1));
const ordered = () => acts().flatMap((_, i) => S.scenes.filter(s => actOf(s) === i));
const charById = id => S.characters.find(c => c.id === id);
const sceneNo = () => { const m = {}; ordered().forEach((s, i) => m[s.id] = i + 1); return m; };
function chipHTML(id, pov){
  const c = charById(id); if (!c) return '';
  return `<span class="chip${pov ? ' pov' : ''}" style="--c:${esc(c.color)}" title="${pov ? '시점 인물' : ''}"><i></i>${esc(c.name)}</span>`;
}
function toast(msg){
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
}
function undoToast(msg, onUndo){   // 삭제 직후 잠시 "되돌리기" 버튼을 보여 준다
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status');
  const s = document.createElement('span'); s.textContent = msg;
  const b = document.createElement('button'); b.className = 'toast-btn'; b.type = 'button'; b.textContent = '되돌리기';
  const timer = setTimeout(() => t.remove(), 10000);
  b.onclick = () => { clearTimeout(timer); t.remove(); onUndo(); };
  t.append(s, b); document.body.appendChild(t);
}

/* ---------- 엑셀 모드(시트 모드) ----------
   화면을 스프레드시트처럼 보이게 바꾸고, 그 모습 그대로 고칠 수 있게 한다. Ctrl+Shift+X로 켜고 끈다.
   시트마다 행 = 장면·인물·단어 등, 열 = 칸. 칸을 고르면 위 수식 입력줄에서 고친다(빈 행에 쓰면 새로 추가). */
let xl = !!readLS('story-plotter-xl'), xlSheet = 'scenes', xlSel = {r: 0, c: 0};
const XL_TITLE = '업무정리_2026.xlsx', COLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const XL_ICON = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#1e7145"/><path d="M4 4h8v8H4z" fill="none" stroke="#fff" stroke-width="1.2"/><path d="M4 8h8M8 4v8" stroke="#fff" stroke-width="1.2"/></svg>');
function disguise(on){   // 브라우저 탭 제목·아이콘도 문서처럼
  document.title = on ? XL_TITLE : '스토리 플로터';
  let l = document.querySelector('link[rel="icon"]'); if (l) l.href = on ? XL_ICON : 'icon-180.png';
  document.documentElement.classList.toggle('xl', on);
}
function toggleXL(force){
  xl = typeof force === 'boolean' ? force : !xl; writeLS('story-plotter-xl', xl); closeMenu(); closeModal(true); renderShell();
}
const pickBy = (map, v) => { v = String(v).trim(); return Object.keys(map).find(k => map[k] === v || k === v); };
function xlSheets(){
  const no = sceneNo(), acts_ = acts();
  const actText = s => acts_[actOf(s)][0];
  const sceneCols = [
    {h: '번호', w: 52, get: s => no[s.id], ro: true},
    {h: '막', w: 120, get: actText, set: (s, v) => { const i = acts_.findIndex((a, k) => a[0] === v.trim() || String(k + 1) === v.trim() || a[0].startsWith(v.trim())); if (i < 0) return false; moveScene(s.id, i, null, true); }},
    {h: '제목', w: 180, get: s => s.title, set: (s, v) => { s.title = v; }},
    {h: '내용', w: 360, get: s => s.summary, set: (s, v) => { s.summary = v; }},
    {h: '인물', w: 150, get: s => (s.chars || []).map(id => charById(id)?.name).filter(Boolean).join(', '), set: (s, v) => { s.chars = v.split(/[,，]/).map(x => x.trim()).filter(Boolean).map(n => S.characters.find(c => c.name === n)?.id).filter(Boolean); }},
    {h: '긴장도', w: 64, num: true, get: s => s.tension || 1, set: (s, v) => { const n = parseInt(v, 10); if (!(n >= 1 && n <= 5)) return false; s.tension = n; }},
    {h: '상태', w: 80, get: s => STATUS[s.status] || '아이디어', set: (s, v) => { const k = pickBy(STATUS, v); if (!k) return false; s.status = k; }},
    {h: '메모', w: 260, get: s => s.notes, set: (s, v) => { s.notes = v; }}];
  const st = S.story, info = [['작품 제목', 'title'], ['로그라인', 'logline'], ['장르', 'genre'], ['주제', 'theme'], ['시놉시스', 'synopsis']].concat(isFan() ? [['원작', 'fandom'], ['AU', 'au'], ['원작 시점', 'timing'], ['커플링', 'pairing'], ['태그', 'tags']] : []);
  const gloss = () => glossOf('work');
  return [
    {key: 'overview', name: '요약', rows: info, cols: [{h: '항목', w: 120, get: r => r[0], ro: true}, {h: '내용', w: 720, get: r => st[r[1]] || '', set: (r, v) => { st[r[1]] = v; }}]},
    {key: 'chars', name: '명단', rows: S.characters, add: () => { const c = {id: uid('c'), name: '', role: '조연', age: '', color: COLORS[S.characters.length % COLORS.length], summary: '', look: '', personality: '', want: '', need: '', fear: '', arc: '', notes: ''}; S.characters.push(c); return c; },
      del: c => { S.characters = S.characters.filter(x => x !== c); S.scenes.forEach(s => { s.chars = (s.chars || []).filter(x => x !== c.id); if (s.pov === c.id) s.pov = ''; }); },
      cols: [{h: '이름', w: 100, get: c => c.name, set: (c, v) => { c.name = v; }}, {h: '역할', w: 76, get: c => c.role, set: (c, v) => { c.role = v; }}, {h: '나이', w: 56, get: c => c.age, set: (c, v) => { c.age = v; }},
        {h: '한 줄 소개', w: 220, get: c => c.summary, set: (c, v) => { c.summary = v; }}, {h: '원하는 것', w: 170, get: c => c.want, set: (c, v) => { c.want = v; }}, {h: '필요한 것', w: 170, get: c => c.need, set: (c, v) => { c.need = v; }},
        {h: '두려움', w: 150, get: c => c.fear, set: (c, v) => { c.fear = v; }}, {h: '변화', w: 170, get: c => c.arc, set: (c, v) => { c.arc = v; }}, {h: '메모', w: 220, get: c => c.notes, set: (c, v) => { c.notes = v; }}]},
    {key: 'scenes', name: '일정', rows: ordered(), cols: sceneCols, add: () => { const s = {id: uid('s'), act: 0, title: '', summary: '', chars: [], pov: '', tension: 2, status: 'idea', notes: ''}; S.scenes.push(s); return s; }, del: s => { S.scenes = S.scenes.filter(x => x !== s); }},
    {key: 'rels', name: '관계사', rows: S.relations, del: r => { S.relations = S.relations.filter(x => x !== r); },
      cols: [{h: '누가', w: 140, get: r => whoList(r.from), ro: true}, {h: '방향', w: 52, get: r => r.both ? '↔' : '→', ro: true}, {h: '누구를', w: 140, get: r => whoList(r.to), ro: true},
        {h: '종류', w: 64, get: r => (REL[r.type] || REL.other)[0], set: (r, v) => { const k = Object.keys(REL).find(k => REL[k][0] === v.trim()); if (!k) return false; r.type = k; }}, {h: '설명', w: 420, get: r => r.label, set: (r, v) => { r.label = v; }}]},
    {key: 'gloss', name: '용어', rows: gloss(), add: () => { const t = {id: uid('g'), term: '', cat: '용어', desc: '', avoid: ''}; gloss().push(t); return t; }, del: t => { S.glossary = gloss().filter(x => x !== t); },
      cols: [{h: '단어', w: 120, get: t => t.term, set: (t, v) => { t.term = v; }}, {h: '분류', w: 80, get: t => t.cat, set: (t, v) => { if (!CATS.includes(v.trim())) return false; t.cat = v.trim(); }}, {h: '뜻', w: 380, get: t => t.desc, set: (t, v) => { t.desc = v; }}, {h: '피할 표기', w: 160, get: t => t.avoid, set: (t, v) => { t.avoid = v; }}]},
    {key: 'inbox', name: '메모', rows: LIB.inbox, add: () => { const i = {id: uid('i'), issue: null, text: '', at: Date.now()}; LIB.inbox.unshift(i); return i; }, del: i => { LIB.inbox = LIB.inbox.filter(x => x !== i); },
      cols: [{h: '날짜', w: 120, get: i => fmtDate(i.at).slice(0, 10), ro: true}, {h: '내용', w: 640, get: i => i.text, set: (i, v) => { i.text = v; }}]}];
}
const xlCur = () => { const all = xlSheets(); return all.find(x => x.key === xlSheet) || all[2]; };
function renderXL(){
  disguise(true);
  const sh = xlCur(), cols = sh.cols, nRows = Math.max(sh.rows.length + 6, 36), extra = 4;
  const head = `<tr><th class="xl-corner"></th>${cols.map((c, i) => `<th style="width:${c.w}px">${COLS[i]}</th>`).join('')}${Array.from({length: extra}, (_, i) => `<th style="width:72px">${COLS[cols.length + i]}</th>`).join('')}</tr>`;
  const cell = (r, c, v) => `<td data-r="${r}" data-c="${c}" class="${cols[c] && cols[c].num ? 'num' : ''}${xlSel.r === r && xlSel.c === c ? ' sel' : ''}">${esc(v ?? '')}</td>`;
  let body = `<tr class="hdr"><th>1</th>${cols.map((c, i) => `<td class="b" data-r="-1" data-c="${i}">${esc(c.h)}</td>`).join('')}${'<td></td>'.repeat(extra)}</tr>`;
  for (let r = 0; r < nRows; r++) {
    const row = sh.rows[r];
    body += `<tr><th>${r + 2}</th>${cols.map((c, i) => cell(r, i, row ? c.get(row) : '')).join('')}${'<td></td>'.repeat(extra)}</tr>`;
  }
  const menu = ['파일', '홈', '삽입', '페이지 레이아웃', '수식', '데이터', '검토', '보기'];
  root.innerHTML = `<div class="xl-app">
    <div class="xl-top"><span class="xl-file">${XL_TITLE}</span><span class="xl-saved" id="status"></span><span class="spacer"></span><span id="save-slot"></span></div>
    <div class="xl-menu">${menu.map(m => `<button type="button" data-xl-menu="${m}" class="${m === '홈' ? 'on' : ''}${['페이지 레이아웃', '데이터', '검토'].includes(m) ? ' opt' : ''}">${m}</button>`).join('')}</div>
    <div class="xl-ribbon" aria-hidden="true"><span class="rb big">붙여넣기</span><span class="sep"></span><span class="rb">맑은 고딕 ▾</span><span class="rb">11 ▾</span><span class="rb b">가</span><span class="rb i">가</span><span class="rb u">가</span><span class="sep"></span><span class="rb">≡</span><span class="rb">≡</span><span class="rb">≡</span><span class="sep"></span><span class="rb">일반 ▾</span><span class="rb">%</span><span class="rb">,</span><span class="sep"></span><span class="rb">조건부 서식 ▾</span><span class="rb">표 서식 ▾</span><span class="sep"></span><span class="rb">Σ 자동 합계 ▾</span><span class="rb">정렬 및 필터 ▾</span></div>
    <div class="xl-fx"><input class="xl-name" id="xl-name" readonly aria-label="칸 이름" value=""><span class="xl-fxl">fx</span><input id="xl-fx" aria-label="칸 내용" autocomplete="off" spellcheck="false"></div>
    <div class="xl-grid-wrap" id="xl-wrap" aria-label="시트"><table class="xl-grid" id="xl-grid" style="width:${42 + cols.reduce((t, c) => t + c.w, 0) + extra * 72}px"><thead>${head}</thead><tbody>${body}</tbody></table></div>
    <div class="xl-tabs">${xlSheets().map(x => `<button type="button" data-xl-sheet="${x.key}"${x.key === sh.key ? ' class="on"' : ''}>${x.name}</button>`).join('')}<span class="xl-plus" aria-hidden="true">+</span><span class="spacer"></span></div>
    <div class="xl-status"><span>준비</span><span class="spacer"></span><span id="xl-count">개수: ${sh.rows.length}</span><span>100%</span></div>
  </div>`;
  renderStatus(); xlSelect(xlSel.r, xlSel.c, true);
  if (!modalEl) setTimeout(xlFocus, 0);
}
function xlRowObj(r){ const sh = xlCur(); return sh.rows[r]; }
function xlSelect(r, c, noScroll){
  const sh = xlCur(); if (c < 0) c = 0; if (c >= sh.cols.length) c = sh.cols.length - 1; if (r < 0) r = 0;
  xlSel = {r, c};
  document.querySelectorAll('#xl-grid td.sel').forEach(x => x.classList.remove('sel'));
  const td = document.querySelector(`#xl-grid td[data-r="${r}"][data-c="${c}"]`); if (td) { td.classList.add('sel'); if (!noScroll) td.scrollIntoView({block: 'nearest', inline: 'nearest'}); }
  const name = $('#xl-name'), fx = $('#xl-fx'); if (!fx) return;
  name.value = COLS[c] + (r + 2);
  const row = sh.rows[r], col = sh.cols[c];
  fx.value = row ? String(col.get(row) ?? '') : '';
  fx.readOnly = !!col.ro || (!row && !sh.add);
  fx.dataset.orig = fx.value;
}
function xlCommit(){   // 수식 입력줄의 값을 칸에 반영
  const fx = $('#xl-fx'); if (!fx || fx.readOnly || fx.value === fx.dataset.orig) return true;
  const sh = xlCur(), col = sh.cols[xlSel.c]; let row = sh.rows[xlSel.r];
  if (!row) { if (!sh.add || !fx.value.trim()) return true; row = sh.add(); }
  if (col.set(row, fx.value) === false) { toast(`"${fx.value}"는 이 칸에 넣을 수 없습니다`); fx.value = fx.dataset.orig; return false; }
  change(); fx.dataset.orig = fx.value;
  const keep = {...xlSel}, wrap = $('#xl-wrap'), sc = wrap ? [wrap.scrollLeft, wrap.scrollTop] : null;
  renderXL(); const w2 = $('#xl-wrap'); if (w2 && sc) { w2.scrollLeft = sc[0]; w2.scrollTop = sc[1]; } xlSelect(keep.r, keep.c, true);
  return true;
}
/* 칸을 고르면 입력 포커스는 늘 수식 입력줄에 둔다(내용 전체 선택). 그래서 한글처럼 조합하는 입력도 첫 글자부터 그대로 들어간다.
   이동 상태: 방향키·Tab·Enter로 칸 이동, 아무 글자나 치면 그 칸을 새 값으로 고치기 시작. 고치는 상태: Enter·Tab으로 반영, Esc로 취소. */
let xlEdit = false;
function xlFocus(){ const fx = $('#xl-fx'); if (!fx) return; fx.focus({preventScroll: true}); fx.select(); xlEdit = false; }
function bindXL(){
  root.addEventListener('mousedown', e => {
    if (!xl) return;
    const td = e.target.closest && e.target.closest('#xl-grid td[data-r]'); if (!td || td.dataset.r === '-1') return;
    e.preventDefault(); xlCommit(); xlSelect(+td.dataset.r, +td.dataset.c); xlFocus();
  });
  root.addEventListener('dblclick', e => { if (xl && e.target.closest && e.target.closest('#xl-grid td[data-r]')) { const fx = $('#xl-fx'); fx.focus(); fx.setSelectionRange(fx.value.length, fx.value.length); xlEdit = true; } });
  root.addEventListener('input', e => { if (xl && e.target.id === 'xl-fx') xlEdit = true; });
  root.addEventListener('keydown', e => {
    if (!xl || e.target.id !== 'xl-fx' || e.isComposing) return;
    const fx = e.target, go = (dr, dc) => { e.preventDefault(); if (xlCommit()) { xlSelect(xlSel.r + dr, xlSel.c + dc); xlFocus(); } };
    if (e.key === 'Enter') return go(e.shiftKey ? -1 : 1, 0);
    if (e.key === 'Tab') return go(0, e.shiftKey ? -1 : 1);
    if (e.key === 'Escape') { e.preventDefault(); fx.value = fx.dataset.orig; xlFocus(); return; }
    if (!xlEdit) {
      const mv = {ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1]}[e.key];
      if (mv) return go(mv[0], mv[1]);
      if (e.key === 'F2') { e.preventDefault(); fx.setSelectionRange(fx.value.length, fx.value.length); xlEdit = true; return; }
      if ((e.ctrlKey || e.metaKey) && e.key === '-') {   // 행 삭제
        e.preventDefault(); const sh = xlCur(), row = sh.rows[xlSel.r]; if (!row || !sh.del) return;
        askConfirm(`${xlSel.r + 2}행을 삭제할까요?`, '삭제', () => { sh.del(row); change(); renderXL(); xlFocus(); });
      }
    }
  });
  root.addEventListener('focusout', e => { if (xl && e.target.id === 'xl-fx') xlCommit(); });
  root.addEventListener('click', e => {
    if (!xl) return;
    const t = e.target.closest && e.target.closest('[data-xl-sheet]'); if (t) { xlCommit(); xlSheet = t.dataset.xlSheet; xlSel = {r: 0, c: 0}; renderXL(); xlFocus(); return; }
    const m = e.target.closest && e.target.closest('[data-xl-menu]'); if (!m) return;
    e.stopPropagation();   // 문서 전체의 '바깥을 누르면 메뉴 닫기'가 방금 연 메뉴를 닫지 않게
    if (m.dataset.xlMenu === '파일') openMenu(m, LIB.stories.map(w => [(w === S ? '● ' : '') + (w.story.title || '제목 없음'), () => { S = w; saveUI(); renderXL(); }]).concat(['-', ['내보내기 · 불러오기', () => openExport()], ['GitHub 연결 설정', () => openGithub()]]));
    else if (m.dataset.xlMenu === '보기') openMenu(m, [['기본 화면으로 (Ctrl+Shift+X)', () => toggleXL(false)]]);
  });
}

/* ---------- shell ---------- */
const root = $('#root');
function renderShell(){
  if (xl) return renderXL();
  disguise(false);
  fixTab();
  root.innerHTML = `
  <div class="app${sideOpen ? '' : ' side-hidden'}">
    <aside class="side" aria-label="작품 서재">
      <div class="side-head"><span class="brand">스토리 플로터</span><button class="x side-close" data-act="toggle-side" aria-label="서재 닫기" title="서재 닫기"><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M16 10H4.5M9.5 4.5 4 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>
      <div class="side-actions"><button class="btn" data-act="new-work">+ 새 작품</button><button class="btn" data-act="new-folder">+ 새 폴더</button></div>
      <div class="side-label">서재</div>
      <div class="tree" id="tree" role="tree"></div>
    </aside>
    <div class="scrim" data-act="toggle-side"></div>
    <div class="workspace" id="ws">
      <header class="top">
        <button class="side-toggle" data-act="toggle-side" aria-label="서재 열고 닫기" title="서재">${ICON_FOLDER}</button>
        <div class="titlebox"><span class="crumbs"><span id="crumbs"></span><span class="dot-sep" aria-hidden="true">·</span><span id="status"></span></span>
          <input class="story-title" id="story-title" aria-label="작품 제목" placeholder="작품 제목" value="${esc(S.story.title)}"></div>
        <nav class="tabs" aria-label="화면">
          ${tabList().map(([k,l]) => `<button data-tab="${k}"${tab===k?' aria-current="page"':''}>${l}${k==='inbox'?'<span class="count" id="inbox-n"></span>':''}</button>`).join('')}
        </nav>
        <div class="top-right">
          <span id="save-slot"></span>
          <a class="btn pill" data-nav href="write.html#w=${S.id}" title="이 작품의 원고 쓰기">원고</a>
          <button class="btn pill icon" data-act="more" aria-label="더 보기" title="내보내기 · 불러오기, GitHub 연결">⋯</button>
        </div>
      </header>
      <div class="scroll" id="scroll">
        <div id="notice-slot"></div>
        <main id="main"></main>
      </div>
    </div>
  </div>`;
  $('#story-title').addEventListener('input', e => {
    S.story.title = e.target.value; change();
    const row = document.querySelector(`.trow.work[data-work="${S.id}"] .tname`); if (row) row.textContent = S.story.title || '제목 없음';
  });
  root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
    tab = b.dataset.tab; selScene = '';
    try { history.replaceState(null, '', '#' + tab); } catch(e) { location.hash = tab; }
    root.querySelectorAll('[data-tab]').forEach(x => { if (x === b) x.setAttribute('aria-current','page'); else x.removeAttribute('aria-current'); });
    renderMain();
  }));
  renderTree(); renderCrumbs(); renderNotice(); renderStatus(); renderTabs(); renderMain();
}
function promptBox(title, value, label, onOk){
  const m = openModal(`<div class="modal-head"><h3>${esc(title)}</h3></div>
    <form class="modal-body" id="pb-form"><label class="field">${esc(label)}<input id="pb-in" value="${esc(value)}" autofocus required></label></form>
    <div class="modal-foot"><span class="spacer"></span><button class="btn" data-m="no">취소</button><button class="btn primary" data-m="yes">확인</button></div>`, 'sm');
  const go = e => { if (e) e.preventDefault(); const v = $('#pb-in', m).value.trim(); if (!v) { $('#pb-in', m).focus(); return; } closeModal(true); onOk(v); };
  $('#pb-form', m).addEventListener('submit', go);
  m.querySelector('[data-m="yes"]').onclick = go;
  m.querySelector('[data-m="no"]').onclick = () => closeModal(true);
  setTimeout(() => { const i = $('#pb-in', m); i.select(); }, 0);
}
function renderNotice(){
  const slot = $('#notice-slot'); if (!slot) return;
  slot.innerHTML = notice === 'conflict'
    ? `<div class="notice warn"><span>다른 기기에서 GitHub에 먼저 저장한 내용이 있고, 이 기기에도 아직 올리지 않은 변경이 있습니다. 어느 쪽을 남길지 골라 주세요.</span>
        <span class="notice-btns"><button class="btn" data-act="use-remote">GitHub 버전 불러오기</button><button class="btn" data-act="use-local">이 기기 버전으로 덮어쓰기</button></span></div>` : '';
}
function renderStatus(){
  const st = $('#status'), slot = $('#save-slot'); if (!st) return;
  st.className = '';
  const set = (t, cls, btn) => { st.textContent = t; if (cls) st.classList.add(cls); slot.innerHTML = btn || ''; };
  if (sync === 'off') return set('이 기기에만 저장됨', '', `<button class="btn primary" data-act="github">GitHub 연결</button>`);
  if (sync === 'checking') return set('GitHub 확인 중…');
  if (sync === 'saving') return set('저장 중…');
  if (sync === 'conflict') return set('저장 충돌 · 선택 필요', 'dirty');
  if (sync === 'auth') return set(syncNote || '토큰 확인 필요', 'dirty', `<button class="btn" data-act="github">연결 설정</button>`);
  if (sync === 'offline') return set(dirty ? '연결 끊김 · 이 기기에 보관 중' : '연결 끊김', 'dirty', `<button class="btn" data-act="retry">다시 시도</button>`);
  if (dirty) return set('저장 대기', '', `<button class="btn primary" data-act="save">지금 저장</button>`);
  set('GitHub에 저장됨', 'ok');
}
function renderTabs(){
  const n = $('#inbox-n'); if (n) n.textContent = LIB.inbox.length ? String(LIB.inbox.length) : '';
}

/* ---- 단어장 ----
   작품 단어장(S.glossary)과 공통 단어장(LIB.glossary). '피할 표기'는 표기 점검(지금은 플로터 안의 글, 나중에 원고)에 쓴다. */
let glossQ = '', glossCat = '';
const glossOf = scope => scope === 'lib' ? (LIB.glossary || (LIB.glossary = [])) : (S.glossary || (S.glossary = []));
const avoidList = t => String(t.avoid || '').split(/[,，\n]/).map(x => x.trim()).filter(Boolean);
function termHTML(t, scope){
  const av = avoidList(t);
  return `<button type="button" class="term" data-open-term="${t.id}" data-scope="${scope}">
    <span class="term-head"><b>${esc(t.term || '(단어 없음)')}</b><span class="term-cat">${esc(t.cat)}</span></span>
    ${t.desc ? `<span class="term-desc">${esc(t.desc)}</span>` : ''}
    ${av.length ? `<span class="term-avoid">피할 표기: ${esc(av.join(', '))}</span>` : ''}
  </button>`;
}
function glossLists(){
  const q = glossQ.trim().toLowerCase();
  const match = t => (!glossCat || t.cat === glossCat) && (!q || [t.term, t.desc, t.avoid].some(v => String(v || '').toLowerCase().includes(q)));
  const sec = (scope, title, desc) => { const all = glossOf(scope), list = all.filter(match).sort((a, b) => a.term.localeCompare(b.term, 'ko'));
    return `<section class="panel gloss-sec"><div class="gloss-sec-head"><h2 class="sec">${title} <span class="tcount">${all.length}</span></h2><span class="small muted">${desc}</span></div>
      <div class="terms">${list.map(t => termHTML(t, scope)).join('') || `<p class="small muted">${all.length ? '찾는 단어가 없습니다.' : '아직 단어가 없습니다.'}</p>`}</div></section>`; };
  return sec('work', `「${esc(S.story.title || '제목 없음')}」 단어장`, '이 작품에서만 쓰는 단어') + sec('lib', '공통 단어장', '모든 작품에서 함께 보이는 단어');
}
function viewGlossary(){
  return `<div class="toolbar">
      <label class="sr" for="gloss-q">단어 검색</label><input id="gloss-q" class="gloss-q" type="search" placeholder="단어, 뜻, 표기로 검색" value="${esc(glossQ)}" autocomplete="off">
      <span class="tb-pair"><label for="gloss-cat">분류</label><select id="gloss-cat"><option value="">전체</option>${CATS.map(c => `<option${glossCat === c ? ' selected' : ''}>${c}</option>`).join('')}</select></span>
      <span class="spacer"></span>
      <button class="btn" data-act="gloss-check" title="시놉시스, 장면, 인물 설명 등에서 피할 표기를 찾습니다">표기 점검</button>
      <button class="btn primary" data-act="term-new">+ 새 단어</button>
    </div>
    <div id="gloss-result"></div>
    <div class="gloss-layout" id="gloss-lists">${glossLists()}</div>`;
}
function bindGlossary(){
  const q = $('#gloss-q'), c = $('#gloss-cat'); if (!q) return;
  q.addEventListener('input', () => { glossQ = q.value; $('#gloss-lists').innerHTML = glossLists(); });
  c.addEventListener('change', () => { glossCat = c.value; $('#gloss-lists').innerHTML = glossLists(); });
}
function newTerm(){
  const t = {id: uid('g'), term: '', cat: glossCat || '용어', desc: '', avoid: ''};
  glossOf('work').push(t); change(); editTerm(t.id, 'work', true);
}
function editTerm(id, scope, isNew){
  let t = glossOf(scope).find(x => x.id === id); if (!t) return;
  const m = openModal(`
    <div class="modal-head"><input class="title-input" data-f="term" value="${esc(t.term)}" placeholder="단어" aria-label="단어" autofocus><button class="x" data-m="close" aria-label="닫기">×</button></div>
    <div class="modal-body"><div class="form">
      <label class="field">분류<select data-f="cat">${CATS.map(c => `<option${t.cat === c ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
      <label class="field half">어디에 둘까요<select id="t-scope"><option value="work"${scope === 'work' ? ' selected' : ''}>이 작품 단어장 「${esc(S.story.title || '제목 없음')}」</option><option value="lib"${scope === 'lib' ? ' selected' : ''}>공통 단어장 (모든 작품)</option></select></label>
      <label class="field full">뜻 · 설명<textarea data-f="desc" rows="4" placeholder="이 단어가 무엇인지, 쓸 때 주의할 점">${esc(t.desc)}</textarea></label>
      <label class="field full">피할 표기<span class="help">쉼표로 구분합니다. 표기 점검에서 이 표기가 쓰인 곳을 찾아 줍니다. (예: 서리 목, 서리묵)</span><input data-f="avoid" value="${esc(t.avoid)}"></label>
    </div></div>
    <div class="modal-foot"><button class="btn danger" data-m="del">단어 삭제</button><span class="spacer"></span><button class="btn primary" data-m="close">완료</button></div>`, 'sm');
  bindFields(m, t);
  $('#t-scope', m).addEventListener('change', e => {
    const to = e.target.value; if (to === scope) return;
    if (scope === 'lib') LIB.glossary = glossOf('lib').filter(x => x !== t); else S.glossary = glossOf('work').filter(x => x !== t);
    glossOf(to).push(t); scope = to; change();
  });
  const done = () => {   // 아무것도 적지 않은 새 단어는 남기지 않는다
    if (!t.term.trim() && !t.desc.trim() && !t.avoid.trim()) { if (scope === 'lib') LIB.glossary = glossOf('lib').filter(x => x !== t); else S.glossary = glossOf('work').filter(x => x !== t); change(); }
    closeModal();
  };
  m.querySelectorAll('[data-m="close"]').forEach(b => b.onclick = done);
  m.querySelector('[data-m="del"]').onclick = () => askConfirm(`"${t.term || '이 단어'}"를 단어장에서 삭제할까요?`, '삭제', () => {
    if (scope === 'lib') LIB.glossary = glossOf('lib').filter(x => x !== t); else S.glossary = glossOf('work').filter(x => x !== t);
    change();
  });
}
/* 표기 점검: 이 작품의 글 속에서 '피할 표기'를 찾는다 */
function workTexts(){
  const st = S.story, no = sceneNo(), out = [];
  [['로그라인', st.logline], ['주제', st.theme], ['시놉시스', st.synopsis], ['원작 세계관 메모', st.canonWorld], ['원작과 달라진 점', st.divergence]].forEach(([k, v]) => out.push([k, v]));
  ordered().forEach(s => out.push([`장면 #${no[s.id]} ${s.title || ''}`.trim(), [s.title, s.summary, s.notes].join('\n')]));
  S.characters.forEach(c => out.push([`인물 ${c.name || ''}`.trim(), ['summary','look','personality','want','need','fear','arc','notes','canon','interp'].map(k => c[k] || '').join('\n')]));
  facts().forEach(f => out.push([`${FACTS[f.kind]} 설정`, f.text]));
  return out.filter(([, v]) => v && String(v).trim());
}
function glossCheck(){
  const box = $('#gloss-result'); if (!box) return;
  const terms = glossOf('work').concat(glossOf('lib')).filter(t => avoidList(t).length);
  if (!terms.length) { box.innerHTML = `<div class="notice">피할 표기가 적힌 단어가 없습니다. 단어를 눌러 <b>피할 표기</b>를 적어 두면 여기서 찾아 줍니다.</div>`; return; }
  const texts = workTexts(), hits = [];
  terms.forEach(t => avoidList(t).forEach(a => {
    const where = texts.filter(([, v]) => String(v).includes(a)).map(([k]) => k);
    if (where.length) hits.push({a, term: t.term, where});
  }));
  box.innerHTML = hits.length
    ? `<div class="panel gloss-hits"><h2 class="sec">표기 점검 · ${hits.length}건</h2>${hits.map(h => `<div class="gloss-hit"><span><s>${esc(h.a)}</s> → <b>${esc(h.term)}</b></span><span class="small muted">${esc(h.where.join(', '))}</span></div>`).join('')}<p class="small muted" style="margin:8px 0 0">원고는 원고 페이지에서 따로 점검합니다.</p></div>`
    : `<div class="notice">피할 표기가 쓰인 곳이 없습니다. (점검한 곳: 개요, 장면, 인물, 공식·날조 설정)</div>`;
}

/* ---- 글감함 ---- */
const fmtDate = t => { const d = new Date(t); return isNaN(d) ? '' : `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; };
function viewInbox(){
  const items = LIB.inbox.map(i => `<article class="idea" data-idea="${i.id}">
      <div class="idea-meta">${esc(fmtDate(i.at))}${i.issue ? ' · 단축어' : ''}</div>
      <p class="idea-text">${esc(i.text)}</p>
      <div class="idea-acts"><button class="btn" data-act="idea-scene" data-id="${i.id}">「${esc(S.story.title || '제목 없음')}」 장면으로</button><button class="btn" data-act="idea-copy" data-id="${i.id}">복사</button><span class="spacer"></span><button class="btn danger" data-act="idea-del" data-id="${i.id}">삭제</button></div>
    </article>`).join('');
  return `<div class="toolbar"><h2 class="sec" style="margin:0">글감함 ${LIB.inbox.length}개</h2><span class="spacer"></span>${gh ? '<button class="btn" data-act="idea-pull">단축어 글감 가져오기</button>' : ''}</div>
    <form class="idea-new" id="idea-form"><label class="sr" for="idea-in">새 글감</label><textarea id="idea-in" rows="3" placeholder="떠오른 장면, 대사, 설정을 적어 두세요"></textarea><button class="btn primary">추가</button></form>
    ${gh ? '' : '<p class="small muted">GitHub에 연결하면 아이폰 단축어로 보낸 글감이 여기에 자동으로 모입니다.</p>'}
    <div class="ideas">${items || '<p class="muted">아직 글감이 없습니다.</p>'}</div>`;
}
function bindInbox(){
  const f = $('#idea-form'); if (!f) return;
  f.addEventListener('submit', e => {
    e.preventDefault();
    const v = str($('#idea-in').value).trim(); if (!v) return;
    LIB.inbox.unshift({id: uid('i'), issue: null, text: v, at: Date.now()});
    change(); renderTabs(); renderMain(); toast('글감함에 넣었습니다');
  });
}
function ideaAct(a, id){
  const i = LIB.inbox.find(x => x.id === id); if (!i) return;
  if (a === 'idea-copy') return navigator.clipboard.writeText(i.text).then(() => toast('복사했습니다'), () => toast('복사하지 못했습니다'));
  if (a === 'idea-del') return askConfirm('이 글감을 삭제할까요?', '삭제', () => { LIB.inbox = LIB.inbox.filter(x => x !== i); change(); renderTabs(); });
  if (a === 'idea-scene') {
    const first = i.text.split('\n')[0].trim();
    const s = {id: uid('s'), act: 0, title: first.length > 30 ? first.slice(0, 30) + '…' : first, summary: i.text, chars: [], pov: '', tension: 2, status: 'idea', notes: '글감함에서 옮김'};
    let last = -1; S.scenes.forEach((x, k) => { if (actOf(x) === 0) last = k; });
    S.scenes.splice(last + 1, 0, s);
    LIB.inbox = LIB.inbox.filter(x => x !== i);
    change(); renderTabs(); renderMain();
    toast(`「${S.story.title || '제목 없음'}」 첫 막에 장면으로 넣었습니다`);
  }
}

/* ---------- main ---------- */
const main = () => $('#main');
function renderMain(){
  const m = main(); if (!m) return;
  fixTab();
  if (tab === 'overview') m.innerHTML = viewOverview();
  else if (tab === 'fan') m.innerHTML = viewFan();
  else if (tab === 'characters') m.innerHTML = viewCharacters();
  else if (tab === 'relations') m.innerHTML = viewRelations();
  else if (tab === 'inbox') m.innerHTML = viewInbox();
  else if (tab === 'glossary') m.innerHTML = viewGlossary();
  else m.innerHTML = viewPlot();
  if (tab === 'overview') bindOverview();
  if (tab === 'fan') bindFan();
  if (tab === 'relations') bindRelations();
  if (tab === 'inbox') bindInbox();
  if (tab === 'glossary') bindGlossary();
  if (tab === 'plot') bindScenePanel();
}

/* ---- 플롯 보드 ----
   막마다 열(로마 숫자 제목), 장면은 카드. 넓은 화면에서는 카드를 누르면 오른쪽 편집 패널에서 바로 고친다. */
const ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X'];
function actLabel(i){ const [name, hint] = acts()[i]; const p = name.split(' · '); return {roman: ROMAN[i] || String(i + 1), title: p.length > 1 ? p.slice(1).join(' · ') : name, sub: p.length > 1 ? p[0] : '', hint}; }
function viewPlot(){
  const no = sceneNo(), A = acts();
  const opts = Object.entries(STRUCTS).map(([k,v]) => `<option value="${k}"${S.story.structure===k?' selected':''}>${esc(v.name)}</option>`).join('');
  const copts = `<option value="">전체</option>` + S.characters.map(c => `<option value="${c.id}"${focusChar===c.id?' selected':''}>${esc(c.name)}</option>`).join('');
  const sel = wide() && selScene ? S.scenes.find(x => x.id === selScene) : null;
  if (!sel) selScene = '';
  const cols = A.map((_, i) => {
    const list = S.scenes.filter(s => actOf(s) === i), L = actLabel(i);
    return `<section class="col" data-col="${i}" style="--h:${hue(i)}">
      <div class="col-head" title="${esc(L.hint)}"><span class="roman">${L.roman}</span><span class="name">${esc(L.title)}</span><span class="spacer"></span><span class="cnt">${L.sub ? esc(L.sub) + ' · ' : ''}${list.length}장</span></div>
      ${list.map(s => cardHTML(s, no[s.id])).join('')}
      <button class="add-in-col" data-act="add-scene" data-actidx="${i}">+ 카드 추가</button>
    </section>`;
  }).join('');
  return `<div class="plot-layout${sel ? ' with-panel' : ''}">
  <div class="plot-main">
    <div class="toolbar">
      <span class="tb-pair"><label for="sel-struct">구조</label><select id="sel-struct" data-act-change="struct">${opts}</select></span>
      <span class="tb-pair"><label for="sel-focus">인물 강조</label><select id="sel-focus" data-act-change="focus">${copts}</select></span>
      <span class="spacer"></span>
      <button class="btn primary pill" data-act="add-scene" data-actidx="0">+ 새 카드</button>
    </div>
    <div class="chart-strip" id="chart">${tensionSVG()}</div>
    <div class="board" id="board" style="--n:${A.length}">${cols}</div>
  </div>
  ${sel ? `<aside class="scene-panel" id="scene-panel" aria-label="장면 편집">${sceneEditor(sel, 'panel')}</aside>` : ''}
  </div>`;
}
function cardHTML(s, n){
  const dim = focusChar && !(s.chars || []).includes(focusChar) && s.pov !== focusChar;
  const t = s.tension || 0;
  const who = (s.chars || []).map(id => { const c = charById(id); return c ? (id === s.pov ? `<b title="시점 인물">${esc(c.name)}</b>` : esc(c.name)) : ''; }).filter(Boolean).join(' · ');
  return `<article class="card${dim?' dim':''}${s.id === selScene ? ' selected' : ''}" draggable="true" tabindex="0" data-id="${s.id}" data-status="${esc(s.status||'idea')}" aria-label="장면 ${n}: ${esc(s.title)}">
    <div class="row1"><span class="t">${esc(s.title || '제목 없는 장면')}</span><span class="no">${n}</span></div>
    ${s.summary ? `<div class="sum">${esc(s.summary)}</div>` : ''}
    <div class="meta"><span class="who">${who}</span><span class="right"><span class="pips" title="긴장도 ${t}/5">${[1,2,3,4,5].map(k => `<b class="${k<=t?'on':''}"></b>`).join('')}</span><span class="st">${STATUS[s.status]||'아이디어'}</span></span></div>
  </article>`;
}
function tensionSVG(){
  const ord = ordered();
  if (!ord.length) return `<span class="chart-label">긴장도</span><span class="muted small">장면을 추가하면 긴장도 곡선이 그려집니다.</span>`;
  const host = main(), panelW = wide() && selScene ? 370 : 0;
  const avail = Math.max(320, (host?.clientWidth || 900) - panelW - 120);
  const W = Math.max(avail, ord.length * 40), H = 120, pl = 26, pr = 14, pt = 22, pb = 20;
  const x = i => ord.length === 1 ? (pl + W - pr) / 2 : pl + i * (W - pl - pr) / (ord.length - 1);
  const y = t => pt + (5 - (t || 1)) * (H - pt - pb) / 4;
  let g = '';
  for (let t = 1; t <= 5; t += 2) g += `<line x1="${pl}" x2="${W-pr}" y1="${y(t)}" y2="${y(t)}" style="stroke:var(--line)" stroke-width="1"/><text x="${pl-8}" y="${y(t)+4}" text-anchor="end">${t}</text>`;
  let labels = '', bands = '';
  const starts = [];
  ord.forEach((s, i) => { if (!i || actOf(s) !== actOf(ord[i-1])) starts.push(i); });
  starts.forEach((i, k) => {
    const a = actOf(ord[i]), j = (starts[k+1] ?? ord.length) - 1;
    const x0 = i === 0 ? pl : (x(i-1) + x(i)) / 2, x1 = j === ord.length - 1 ? W - pr : (x(j) + x(j+1)) / 2;
    bands += `<rect x="${x0}" y="${pt-16}" width="${Math.max(0, x1 - x0)}" height="${H-pb-pt+16}" style="fill:${hue(a)}" fill-opacity=".08"/>`;
    labels += `<text x="${x0 + 5}" y="${pt-5}" style="fill:${hue(a)};font-weight:700">${actLabel(a).roman}</text>`;
  });
  const pts = ord.map((s, i) => [x(i), y(s.tension)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const dots = ord.map((s, i) => {
    const hl = focusChar && ((s.chars||[]).includes(focusChar) || s.pov === focusChar);
    const c = hl ? charById(focusChar).color : hue(actOf(s));
    const dim = focusChar && !hl, on = s.id === selScene;
    return `<g class="pt" data-open-scene="${s.id}" opacity="${dim ? .35 : 1}"><title>#${i+1} ${esc(s.title)} · 긴장도 ${s.tension||1}</title>
      <circle cx="${x(i)}" cy="${y(s.tension)}" r="12" fill="transparent"/>
      <circle cx="${x(i)}" cy="${y(s.tension)}" r="${hl || on ? 6 : 4.5}" style="fill:${hl || on ? esc(c) : 'var(--bg)'};stroke:${esc(c)}" stroke-width="2.2"/>
      <text x="${x(i)}" y="${H-5}" text-anchor="middle">${i+1}</text></g>`;
  }).join('');
  return `<span class="chart-label">긴장도</span><div class="chart-scroll"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="장면별 긴장도 곡선">
    ${bands}${g}${labels}
    <path d="${line}" fill="none" style="stroke:var(--ink)" stroke-width="1.8" stroke-linejoin="round"/>
    ${dots}
  </svg></div>`;
}

/* ---- 등장인물 ---- */
function viewCharacters(){
  const count = id => S.scenes.filter(s => (s.chars||[]).includes(id) || s.pov === id).length;
  const cards = S.characters.map(c => `
    <button class="ccard" style="--c:${esc(c.color)}" data-open-char="${c.id}">
      <div class="nm">${esc(c.name || '이름 없음')}<span class="role">${esc(c.role||'기타')}</span>${isFan() && c.origin ? `<span class="origin" data-origin="${c.origin}">${c.origin === 'oc' ? '오리캐' : '원작'}</span>` : ''}${c.age ? `<span class="small muted" style="font-family:var(--font-body)">${esc(ageText(c.age))}</span>` : ''}</div>
      ${c.summary ? `<div class="small">${esc(c.summary)}</div>` : ''}
      <dl>
        ${c.want ? `<dt>원하는 것</dt><dd>${esc(c.want)}</dd>` : ''}
        ${c.need ? `<dt>필요한 것</dt><dd>${esc(c.need)}</dd>` : ''}
        ${c.arc ? `<dt>변화</dt><dd>${esc(c.arc)}</dd>` : ''}
      </dl>
      <div class="foot">${count(c.id)}개 장면에 등장</div>
    </button>`).join('');
  return `<div class="toolbar"><h2 class="sec" style="margin:0">등장인물 ${S.characters.length}명</h2><span class="spacer"></span><button class="btn primary" data-act="add-char">+ 새 인물</button></div>
  <div class="char-grid">${cards}<button class="add-card" data-act="add-char">+ 인물 추가</button></div>`;
}

/* ---- 관계도 ----
   관계 하나 = '누가(from) → 누구를(to) 어떻게 생각하는지'. 양쪽 모두 여러 인물이나 조직을 고를 수 있고, both면 서로.
   조직(S.groups)은 인물 묶음으로, 관계도에서 한 덩어리 마디로 그린다. */
let relFocus = '';
const groups = () => S.groups || (S.groups = []);
const groupById = id => groups().find(g => g.id === id);
const whoName = id => { const c = charById(id); if (c) return c.name || '이름 없음'; const g = groupById(id); return g ? (g.name || '조직') : ''; };
const whoList = ids => ids.map(whoName).filter(Boolean).join(', ');
function relRowHTML(r){
  const [tl, tc] = REL[r.type] || REL.other;
  return `<button type="button" class="rel-row" data-edit-rel="${r.id}"><span class="rel-line"><span class="rel-type" style="--c:${tc}">${tl}</span><b>${esc(whoList(r.from))}</b><span class="rel-arrow">${r.both ? '↔' : '→'}</span><b>${esc(whoList(r.to))}</b></span>${r.label ? `<span class="rel-desc">${esc(r.label)}</span>` : ''}</button>`;
}
function viewRelations(){
  const cs = S.characters, gs = groups();
  const fopts = `<option value="">전체</option>` + cs.map(c => `<option value="${c.id}"${relFocus===c.id?' selected':''}>${esc(c.name)}</option>`).join('') + gs.map(g => `<option value="${g.id}"${relFocus===g.id?' selected':''}>${esc(g.name)} (조직)</option>`).join('');
  return `<div class="rel-layout">
    <div class="rel-left">
      <div class="toolbar"><span class="tb-pair"><label for="rel-focus">인물 강조</label><select id="rel-focus">${fopts}</select></span><span class="spacer"></span>
        <div class="legend">${Object.values(REL).map(([l,c]) => `<span style="--c:${c}">${l}</span>`).join('')}</div></div>
      <div class="panel rel-map" id="rel-map"></div>
    </div>
    <div class="rel-side">
      <div class="panel">
        <h2 class="sec">관계 추가</h2>
        ${cs.length < 2 && !gs.length ? '<p class="muted small">인물이 두 명 이상 있어야 관계를 만들 수 있습니다.</p>' : `<form id="rel-form">${relFormHTML(null)}<button class="btn primary full" type="submit">관계 추가</button></form>`}
      </div>
      <div class="panel">
        <h2 class="sec">관계 ${S.relations.length}개</h2>
        <div class="rel-list">${S.relations.map(relRowHTML).join('') || '<p class="muted small">아직 관계가 없습니다.</p>'}</div>
      </div>
      <div class="panel">
        <div class="rel-gh"><h2 class="sec">조직</h2><button class="btn pill" data-act="group-new">+ 조직</button></div>
        <p class="small muted" style="margin:0 0 10px">인물을 묶어 두면 관계에서 조직 이름으로 한꺼번에 가리킬 수 있습니다.</p>
        <div class="group-list">${gs.map(g => `<button type="button" class="group-row" data-edit-group="${g.id}" style="--c:${esc(g.color)}"><span class="g-name"><i></i>${esc(g.name || '이름 없는 조직')}</span><span class="small muted">${esc(whoList(g.members)) || '소속 인물 없음'}</span></button>`).join('') || '<p class="muted small">아직 조직이 없습니다.</p>'}</div>
      </div>
    </div>
  </div>`;
}
/* 관계 입력 양식(추가 칸과 수정 창에서 함께 씀) */
function relFormHTML(r){
  r = r || {from: [], to: [], both: false, type: 'other', label: ''};
  const pick = (side, sel) => `<div class="toggles rel-pick" data-pick="${side}">${S.characters.map(c => `<button type="button" class="toggle" style="--c:${esc(c.color)}" data-who="${c.id}" aria-pressed="${sel.includes(c.id)}"><i></i>${esc(c.name || '이름 없음')}</button>`).join('')}${groups().map(g => `<button type="button" class="toggle group" style="--c:${esc(g.color)}" data-who="${g.id}" aria-pressed="${sel.includes(g.id)}"><i></i>${esc(g.name || '조직')}</button>`).join('')}</div>`;
  return `<div class="rel-form">
    <div class="field">누가<span class="help">여럿 고를 수 있습니다. 네모 칸은 조직입니다.</span>${pick('from', r.from)}</div>
    <div class="field">누구를${pick('to', r.to)}</div>
    <div class="se-row">
      <label class="field">종류<select data-rel="type">${Object.entries(REL).map(([k,[l]]) => `<option value="${k}"${r.type===k?' selected':''}>${l}</option>`).join('')}</select></label>
      <div class="field">방향<div class="seg soft"><button type="button" data-dir="one" aria-pressed="${!r.both}">한쪽 →</button><button type="button" data-dir="both" aria-pressed="${!!r.both}">서로 ↔</button></div></div>
    </div>
    <label class="field">어떻게 생각하나요<textarea data-rel="label" rows="3" placeholder="예: 아들처럼 아끼지만 겉으로는 내색하지 않는다">${esc(r.label)}</textarea></label>
  </div>`;
}
function readRelForm(root){
  const sel = side => [...root.querySelectorAll(`[data-pick="${side}"] [aria-pressed="true"]`)].map(b => b.dataset.who);
  return {from: sel('from'), to: sel('to'), both: root.querySelector('[data-dir="both"]').getAttribute('aria-pressed') === 'true',
    type: root.querySelector('[data-rel="type"]').value, label: str(root.querySelector('[data-rel="label"]').value, 500).trim()};
}
function bindRelForm(root){
  root.querySelectorAll('[data-who]').forEach(b => b.onclick = () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'));
  root.querySelectorAll('[data-dir]').forEach(b => b.onclick = () => root.querySelectorAll('[data-dir]').forEach(x => x.setAttribute('aria-pressed', x === b)));
}
function relProblem(v){
  if (!v.from.length || !v.to.length) return '"누가"와 "누구를"을 하나 이상씩 골라 주세요';
  if (v.from.length === 1 && v.to.length === 1 && v.from[0] === v.to[0]) return '서로 다른 대상을 골라 주세요';
  return '';
}
function bindRelations(){
  drawRelMap();
  const fs = $('#rel-focus'); if (fs) fs.addEventListener('change', () => { relFocus = fs.value; drawRelMap(); });
  const f = $('#rel-form'); if (!f) return;
  bindRelForm(f);
  f.addEventListener('submit', e => {
    e.preventDefault();
    const v = readRelForm(f), bad = relProblem(v); if (bad) { toast(bad); return; }
    S.relations.push(Object.assign({id: uid('r')}, v)); change(); renderMain(); toast('관계를 추가했습니다');
  });
}
function editRel(id){
  const r = S.relations.find(x => x.id === id); if (!r) return;
  const m = openModal(`<div class="modal-head"><h3>관계 수정</h3><button class="x" data-m="close" aria-label="닫기">×</button></div>
    <div class="modal-body">${relFormHTML(r)}</div>
    <div class="modal-foot"><button class="btn danger" data-m="del">관계 삭제</button><span class="spacer"></span><button class="btn" data-m="close">취소</button><button class="btn primary" data-m="ok">저장</button></div>`, 'sm');
  bindRelForm(m);
  m.querySelectorAll('[data-m="close"]').forEach(b => b.onclick = () => closeModal());
  m.querySelector('[data-m="ok"]').onclick = () => { const v = readRelForm(m), bad = relProblem(v); if (bad) { toast(bad); return; } Object.assign(r, v); change(); closeModal(); };
  m.querySelector('[data-m="del"]').onclick = () => askConfirm('이 관계를 삭제할까요?', '삭제', () => { S.relations = S.relations.filter(x => x !== r); change(); });
}
function editGroup(id){
  const isNew = !id, g = isNew ? {id: uid('g'), name: '', color: COLORS[(groups().length + 5) % COLORS.length], members: []} : groupById(id); if (!g) return;
  const m = openModal(`<div class="modal-head"><h3>${isNew ? '새 조직' : '조직 수정'}</h3><button class="x" data-m="close" aria-label="닫기">×</button></div>
    <div class="modal-body"><div class="rel-form">
      <label class="field">조직 이름<input id="g-name" value="${esc(g.name)}" placeholder="예: 왕국 기사단" autofocus></label>
      <div class="field">색<div class="swatches">${COLORS.map(col => `<button type="button" style="--c:${col}" data-col="${col}" aria-label="색 ${col}" aria-pressed="${g.color===col}"></button>`).join('')}</div></div>
      <div class="field">소속 인물<div class="toggles">${S.characters.map(c => `<button type="button" class="toggle" style="--c:${esc(c.color)}" data-mem="${c.id}" aria-pressed="${g.members.includes(c.id)}"><i></i>${esc(c.name || '이름 없음')}</button>`).join('') || '<span class="help">등장인물을 먼저 추가하세요.</span>'}</div></div>
    </div></div>
    <div class="modal-foot">${isNew ? '' : '<button class="btn danger" data-m="del">조직 삭제</button>'}<span class="spacer"></span><button class="btn" data-m="close">취소</button><button class="btn primary" data-m="ok">${isNew ? '만들기' : '저장'}</button></div>`, 'sm');
  let color = g.color;
  m.querySelectorAll('[data-col]').forEach(b => b.onclick = () => { color = b.dataset.col; m.querySelectorAll('[data-col]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  m.querySelectorAll('[data-mem]').forEach(b => b.onclick = () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'));
  m.querySelectorAll('[data-m="close"]').forEach(b => b.onclick = () => closeModal());
  m.querySelector('[data-m="ok"]').onclick = () => {
    const name = str($('#g-name', m).value, 100).trim(); if (!name) { toast('조직 이름을 적어 주세요'); $('#g-name', m).focus(); return; }
    g.name = name; g.color = color; g.members = [...m.querySelectorAll('[data-mem][aria-pressed="true"]')].map(b => b.dataset.mem);
    if (isNew) groups().push(g); change(); closeModal();
  };
  const del = m.querySelector('[data-m="del"]');
  if (del) del.onclick = () => askConfirm(`"${g.name}" 조직을 삭제할까요? 이 조직을 가리키던 관계에서도 빠집니다.`, '삭제', () => {
    S.groups = groups().filter(x => x !== g);
    S.relations = S.relations.map(r => ({...r, from: r.from.filter(x => x !== g.id), to: r.to.filter(x => x !== g.id)})).filter(r => r.from.length && r.to.length);
    if (relFocus === g.id) relFocus = '';
    change();
  });
}
/* 관계도 그림: 화면 크기 그대로 그려 글씨가 커지지 않게 한다 */
const textW = (t, px) => [...String(t)].reduce((a, ch) => a + (/[\u3131-\uD7A3\u4E00-\u9FFF]/.test(ch) ? px : px * .58), 0);
function wrapLabel(t, px, maxW, lines){
  const out = []; let cur = '';
  for (const ch of [...String(t).replace(/\s+/g, ' ')]) {
    if (textW(cur + ch, px) > maxW) { out.push(cur); cur = ''; if (out.length === lines) break; }
    cur += ch;
  }
  if (out.length < lines && cur) out.push(cur);
  const cut = out.join('').length < [...String(t).replace(/\s+/g, ' ')].length;
  if (cut) out[out.length - 1] = out[out.length - 1].replace(/.$/, '') + '…';
  return out.map(x => x.trim());
}
function drawRelMap(){
  const box = $('#rel-map'); if (!box) return;
  const cs = S.characters, gs = groups(), nodes = cs.map(c => ({id: c.id, c})).concat(gs.map(g => ({id: g.id, g}))), n = nodes.length;
  if (!n) { box.innerHTML = '<p class="muted">인물을 추가하면 관계도가 그려집니다.</p>'; return; }
  const W = Math.max(280, Math.floor(box.clientWidth - 32)), narrow = W < 500;
  const H = Math.round(Math.min(720, Math.max(340, W * (narrow ? 1.15 : .68))));
  const rx = Math.max(0, W / 2 - (narrow ? 56 : 84)), ry = Math.max(0, H / 2 - 64), cx = W / 2, cy = H / 2 - 10, pos = {};
  nodes.forEach((d, i) => {
    const a = (n === 2 ? Math.PI : -Math.PI / 2) + i * 2 * Math.PI / n;
    d.x = n === 1 ? cx : cx + rx * Math.cos(a); d.y = n === 1 ? cy : cy + ry * Math.sin(a);
    // 마디가 차지하는 네모(원·이름·역할 또는 조직 칸): 선은 이 바깥에서 시작하고 설명 칸도 이것을 피한다
    if (d.c) { d.r = 21; const hw = Math.max(d.r, textW(d.c.name || '', 13) / 2, textW(d.c.role || '', 11) / 2) + 4; d.box = [d.x - hw, d.y - d.r - 2, d.x + hw, d.y + d.r + 36]; }
    else { d.w = Math.max(64, textW(d.g.name || '조직', 13) + 26); d.box = [d.x - d.w / 2 - 2, d.y - 19, d.x + d.w / 2 + 2, d.y + 38]; }
    pos[d.id] = d;
  });
  const exit = (d, ux, uy, gap) => {   // 마디 중심에서 (ux, uy) 방향으로 나가 네모를 벗어나는 점
    const [x0, y0, x1, y1] = d.box, tx = ux > 0 ? (x1 - d.x) / ux : ux < 0 ? (x0 - d.x) / ux : Infinity, ty = uy > 0 ? (y1 - d.y) / uy : uy < 0 ? (y0 - d.y) / uy : Infinity;
    const t = Math.min(tx, ty) + gap; return [d.x + ux * t, d.y + uy * t];
  };
  const touches = r => !relFocus || r.from.includes(relFocus) || r.to.includes(relFocus);
  const showLabels = !narrow || !!relFocus;
  const defs = Object.entries(REL).map(([k, [, c]]) => `<marker id="ar-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${c}"/></marker>`).join('');
  const placed = nodes.map(d => d.box), hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const pairUse = {}, OFF = [0, 26, -26, 50, -50, 74, -74];
  let edges = '', labels = '';
  S.relations.forEach(r => {
    const [tl, tc] = REL[r.type] || REL.other, on = touches(r), op = on ? 1 : .15, tip = (f, t) => `${esc(whoName(f))} ${r.both ? '↔' : '→'} ${esc(whoName(t))}: ${esc(r.label || tl)}`;
    let labelled = false;   // 여러 대상을 고른 관계도 설명은 한 번만
    r.from.forEach(f => r.to.forEach(t => {
      const p = pos[f], q = pos[t]; if (!p || !q || f === t) return;
      // 같은 두 마디 사이 선이 여럿이면 서로 다른 곡선으로 벌린다(한쪽 관계는 늘 조금 휜다)
      const key = f < t ? f + '|' + t : t + '|' + f, used = pairUse[key] || (pairUse[key] = []);
      const a = f < t ? p : q, b = f < t ? q : p, cl = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / cl, ny = (b.x - a.x) / cl;
      const off = OFF.find(o => !used.includes(o) && (r.both || o !== 0)) ?? 90; used.push(off);
      const mx = (p.x + q.x) / 2 + nx * off * 1.6, my = (p.y + q.y) / 2 + ny * off * 1.6;
      const d1x = mx - p.x, d1y = my - p.y, l1 = Math.hypot(d1x, d1y) || 1, d2x = q.x - mx, d2y = q.y - my, l2 = Math.hypot(d2x, d2y) || 1;
      const [sx, sy] = exit(p, d1x / l1, d1y / l1, 3), [ex, ey] = exit(q, -d2x / l2, -d2y / l2, 5);
      edges += `<path d="M${sx.toFixed(1)} ${sy.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="${tc}" stroke-width="2" opacity="${op}"${r.type === 'complex' ? ' stroke-dasharray="6 5"' : ''} marker-end="url(#ar-${r.type})"${r.both ? ` marker-start="url(#ar-${r.type})"` : ''}><title>${tip(f, t)}</title></path>`;
      if (!on || !showLabels || labelled) return;
      labelled = true;
      const len = Math.hypot(ex - sx, ey - sy), lines = wrapLabel(r.label || tl, 12, Math.min(narrow ? 130 : 170, Math.max(84, len * .6)), 2);
      const w = Math.max(...lines.map(t2 => textW(t2, 12))) + 18, h = lines.length * 16 + 8;
      const bx = (sx + 2 * mx + ex) / 4, by = (sy + 2 * my + ey) / 4, tx = (ex - sx) / (len || 1), ty = (ey - sy) / (len || 1);
      let lx = bx, ly = by;
      for (const k of [0, 1, -1, 2, -2, 3, -3]) {   // 다른 설명·마디와 겹치면 선을 따라 비켜 놓는다
        const cxk = bx + tx * k * 26, cyk = by + ty * k * 26, rect = [cxk - w / 2, cyk - h / 2, cxk + w / 2, cyk + h / 2];
        if (!placed.some(o => hit(o, rect))) { lx = cxk; ly = cyk; break; }
      }
      placed.push([lx - w / 2, ly - h / 2, lx + w / 2, ly + h / 2]);
      labels += `<g class="rel-label"><title>${tip(f, t)}</title><rect x="${(lx - w / 2).toFixed(1)}" y="${(ly - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="9" style="fill:var(--surface)" stroke="${tc}" stroke-width="1"/>${lines.map((t2, i) => `<text x="${lx.toFixed(1)}" y="${(ly - h / 2 + 16 + i * 16).toFixed(1)}" text-anchor="middle">${esc(t2)}</text>`).join('')}</g>`;
    }));
  });
  const halo = 'paint-order:stroke;stroke:var(--surface);stroke-width:4px;stroke-linejoin:round';
  const nodeSvg = nodes.map(d => {
    const dim = relFocus && relFocus !== d.id && !S.relations.some(r => touches(r) && (r.from.includes(d.id) || r.to.includes(d.id))) ? .35 : 1;
    if (d.c) { const c = d.c;
      return `<g data-open-char="${c.id}" class="rel-node" opacity="${dim}"><title>${esc(c.name)} · ${esc(c.role)}</title>
        <circle cx="${d.x}" cy="${d.y}" r="${d.r}" fill="${esc(c.color)}" style="stroke:var(--surface)" stroke-width="3"/>
        <text x="${d.x}" y="${d.y + 5}" text-anchor="middle" class="ini">${esc((c.name || '?').slice(0, 1))}</text>
        <text x="${d.x}" y="${d.y + d.r + 17}" text-anchor="middle" class="nm" style="${halo}">${esc(c.name)}</text>
        <text x="${d.x}" y="${d.y + d.r + 31}" text-anchor="middle" class="rl" style="${halo}">${esc(c.role)}</text></g>`; }
    const g = d.g;
    return `<g data-edit-group="${g.id}" class="rel-node" opacity="${dim}"><title>${esc(g.name)}: ${esc(whoList(g.members))}</title>
      <rect x="${d.x - d.w / 2}" y="${d.y - 17}" width="${d.w}" height="34" rx="8" style="fill:var(--surface)" stroke="${esc(g.color)}" stroke-width="2.5"/>
      <text x="${d.x}" y="${d.y + 5}" text-anchor="middle" class="nm">${esc(g.name || '조직')}</text>
      <text x="${d.x}" y="${d.y + 33}" text-anchor="middle" class="rl" style="${halo}">조직 · ${g.members.length}명</text></g>`;
  }).join('');
  box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="인물 관계도"><defs>${defs}</defs>${edges}${labels}${nodeSvg}</svg>`
    + (narrow && !relFocus && S.relations.length ? '<p class="small muted rel-hint">인물 강조에서 인물을 고르면 그 인물의 관계 설명이 그림에 나옵니다. 전체 설명은 아래 목록에 있습니다.</p>' : '');
}

/* ---- 개요 ---- */
function viewOverview(){
  const st = S.story, ord = ordered(), A = acts();
  const avg = ord.length ? (ord.reduce((a, s) => a + (s.tension||1), 0) / ord.length).toFixed(1) : '–';
  const done = S.scenes.filter(s => s.status === 'done').length;
  let prevAct = -1;
  const head = ord.map((s, i) => { const sep = actOf(s) !== prevAct && i > 0; prevAct = actOf(s); return `<th class="${sep?'actsep':''}" title="${esc(s.title)}" style="color:${hue(actOf(s))};font-weight:700">${i+1}</th>`; }).join('');
  const rows = S.characters.map(c => { let pa = -1;
    return `<tr><td><span class="chip" style="--c:${esc(c.color)}"><i></i>${esc(c.name)}</span></td>${ord.map((s, i) => {
      const sep = actOf(s) !== pa && i > 0; pa = actOf(s);
      const isPov = s.pov === c.id, inS = (s.chars||[]).includes(c.id);
      return `<td class="${sep?'actsep':''}">${isPov||inS ? `<span class="dot${isPov?' pov':''}" style="--c:${esc(c.color)}"></span>` : ''}</td>`; }).join('')}</tr>`; }).join('');
  return `<div class="ov-layout">
    <div class="panel">
      <h2 class="sec">작품 개요</h2>
      <div class="form">
        <label class="field full">로그라인<span class="help">주인공 · 목표 · 장애물을 한두 문장으로</span><textarea data-story="logline" rows="2">${esc(st.logline)}</textarea></label>
        <label class="field half">장르<input data-story="genre" value="${esc(st.genre)}"></label>
        <label class="field">구조<select data-story="structure">${Object.entries(STRUCTS).map(([k,v]) => `<option value="${k}"${st.structure===k?' selected':''}>${esc(v.name)}</option>`).join('')}</select></label>
        <label class="field">작품 종류<select data-story="kind">${Object.entries(KINDS).map(([k,v]) => `<option value="${k}"${(st.kind||'original')===k?' selected':''}>${v}</option>`).join('')}</select></label>
        <label class="field half">주제<input data-story="theme" value="${esc(st.theme)}"></label>
        ${isFan() ? '<p class="small muted full" style="margin:-4px 0 0">2차 창작으로 표시한 작품에는 <b>2차 창작</b> 탭이 생깁니다. 원작 정보, 공식·날조 설정, 게시 정보를 그곳에 정리하세요.</p>' : ''}
        <label class="field full">시놉시스<textarea data-story="synopsis" rows="9">${esc(st.synopsis)}</textarea></label>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:16px">
      <div class="panel">
        <h2 class="sec">진행 상황</h2>
        <div class="stats">
          <div class="stat"><b>${S.characters.length}</b><span>등장인물</span></div>
          <div class="stat"><b>${S.scenes.length}</b><span>장면</span></div>
          <div class="stat"><b>${done} / ${S.scenes.length}</b><span>완성한 장면</span></div>
          <div class="stat"><b>${avg}</b><span>평균 긴장도 (5점 만점)</span></div>
        </div>
        <p class="small muted" style="margin:10px 0 0">${A.map((a, i) => `${esc(a[0])} ${S.scenes.filter(s => actOf(s) === i).length}`).join(' · ')}</p>
      </div>
      <div class="panel">
        <h2 class="sec">인물별 등장 장면</h2>
        <p class="small muted" style="margin:0">테두리가 있는 점은 시점 인물입니다. 오래 등장하지 않는 인물을 찾을 때 쓰세요.</p>
        ${ord.length && S.characters.length ? `<div class="matrix-wrap"><table class="matrix"><thead><tr><th>인물</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted small">인물과 장면을 추가하면 표가 채워집니다.</p>'}
      </div>
    </div>
  </div>`;
}
function bindOverview(){
  main().querySelectorAll('[data-story]').forEach(el => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
    S.story[el.dataset.story] = el.value; change();
    if (el.dataset.story === 'kind') renderShell();   // 탭 목록이 바뀐다
    else if (el.tagName === 'SELECT') renderMain();
  }));
}

/* ---- 2차 창작 ---- */
function viewFan(){
  const st = S.story, F = facts();
  const fld = (k, label, o) => { o = o || {};
    const help = o.help ? `<span class="help">${esc(o.help)}</span>` : '';
    const ph = o.ph ? ` placeholder="${esc(o.ph)}"` : '';
    return `<label class="field ${o.cls || 'full'}">${label}${help}${o.rows ? `<textarea data-story="${k}" rows="${o.rows}"${ph}>${esc(st[k])}</textarea>` : `<input data-story="${k}" value="${esc(st[k])}"${ph}>`}</label>`; };
  const item = f => `<div class="fact" data-fact="${f.id}">
      <textarea data-fact-f="text" rows="2" aria-label="${FACTS[f.kind]} 설정">${esc(f.text)}</textarea>
      <div class="fact-foot"><input data-fact-f="src" value="${esc(f.src)}" placeholder="${f.kind === 'canon' ? '출처 (예: 3권 12화)' : '근거·메모'}" aria-label="출처">
        <button class="btn ghost" type="button" data-act="fact-flip" data-id="${f.id}">${f.kind === 'canon' ? '날조로 옮기기' : '공식으로 옮기기'}</button>
        <button class="btn ghost" type="button" data-act="fact-del" data-id="${f.id}">삭제</button></div>
    </div>`;
  const col = (k, desc, ph) => { const list = F.filter(f => f.kind === k);
    return `<section class="fact-col" data-kind="${k}"><h3>${FACTS[k]} <span class="tcount">${list.length}</span></h3><p class="small muted">${desc}</p>
      <div class="fact-list">${list.map(item).join('') || '<p class="small muted">아직 없습니다.</p>'}</div>
      <form class="fact-new" data-fact-new="${k}"><textarea rows="2" placeholder="${ph}" aria-label="새 ${FACTS[k]} 설정"></textarea><button class="btn">추가</button></form></section>`; };
  return `<div class="fan-layout">
    <div class="panel"><h2 class="sec">원작 정보</h2><div class="form">
      ${fld('fandom', '원작 제목', {cls: 'half'})}${fld('medium', '매체', {cls: '', ph: '웹소설, 만화, 게임…'})}
      ${fld('source', '참고한 범위', {help: '어디까지 읽고 보고 썼는지', ph: '예: 본편 완결, 외전 2권까지'})}
      ${fld('canonWorld', '원작 세계관 · 설정 메모', {rows: 6, ph: '용어, 지명, 능력 체계, 사건 연표처럼 자주 찾아보는 원작 설정'})}
    </div></div>
    <div class="panel"><h2 class="sec">AU · 시점</h2><div class="form">
      ${fld('au', 'AU 종류', {help: '원작 세계관 그대로면 비워 두세요', ph: '예: 현대 AU, 학원 AU'})}
      ${fld('timing', '원작 시점', {ph: '예: 본편 2부 직후, 원작 엔딩 3년 뒤'})}
      ${fld('divergence', '원작과 달라진 점', {rows: 4, ph: '어디서부터 원작과 갈라지는지, 무엇이 바뀌었는지'})}
    </div></div>
    <div class="panel fan-wide"><h2 class="sec">게시 정보</h2><div class="form">
      ${fld('pairing', '커플링', {cls: '', ph: '예: A×B, 논CP'})}${fld('tags', '태그', {cls: 'half', help: '쉼표로 구분', ph: '예: 일상, 구원, 해피엔딩'})}
      ${fld('warnings', '주의사항', {rows: 3, help: '읽기 전에 알려야 할 내용', ph: '예: 캐릭터 사망, 원작 결말 스포일러'})}
    </div>
    <div style="display:flex;gap:8px;align-items:center;margin-top:12px;flex-wrap:wrap"><span class="small muted">작품 제목, 원작, 커플링, 태그, 주의사항을 게시판에 붙여 넣기 좋게 복사합니다.</span><span class="spacer"></span><button class="btn" data-act="fan-copy">게시용 정보 복사</button></div></div>
    <div class="panel fan-wide"><h2 class="sec">공식 / 날조 설정</h2>
      <div class="fact-cols">${col('canon', '원작에서 확인된 사실. 출처를 적어 두면 다시 찾기 쉽습니다.', '예: 주인공은 왼손잡이다')}${col('fanon', '원작에 없는, 내가 지어내거나 해석한 설정.', '예: 둘은 어릴 때 한 번 만난 적이 있다')}</div>
    </div>
  </div>`;
}
function bindFan(){
  const m = main();
  m.querySelectorAll('[data-story]').forEach(el => el.addEventListener('input', () => { S.story[el.dataset.story] = el.value; change(); }));
  m.querySelectorAll('[data-fact]').forEach(box => {
    const f = facts().find(x => x.id === box.dataset.fact); if (!f) return;
    box.querySelectorAll('[data-fact-f]').forEach(el => el.addEventListener('input', () => { f[el.dataset.factF] = el.value; change(); }));
  });
  m.querySelectorAll('[data-fact-new]').forEach(form => form.addEventListener('submit', e => {
    e.preventDefault();
    const ta = form.querySelector('textarea'), v = str(ta.value).trim(); if (!v) { ta.focus(); return; }
    const k = form.dataset.factNew;
    facts().push({id: uid('k'), kind: k, text: v, src: ''}); change(); renderMain();
    const again = main().querySelector(`[data-fact-new="${k}"] textarea`); if (again) again.focus();
  }));
}
function factAct(a, id){
  const f = facts().find(x => x.id === id); if (!f) return;
  if (a === 'fact-flip') { f.kind = f.kind === 'canon' ? 'fanon' : 'canon'; change(); renderMain(); toast(`${FACTS[f.kind]}(으)로 옮겼습니다`); }
  if (a === 'fact-del') askConfirm('이 설정을 삭제할까요?', '삭제', () => { S.facts = facts().filter(x => x !== f); change(); });
}
function postingText(){
  const st = S.story, L = [];
  const add = (k, v) => { v = String(v || '').trim(); if (v) L.push(k ? `${k}: ${v}` : v); };
  add('', st.title);
  add('원작', [st.fandom, st.medium && `(${st.medium})`].filter(Boolean).join(' '));
  add('커플링', st.pairing);
  add('AU', st.au); add('시점', st.timing);
  add('태그', String(st.tags || '').split(/[,，]/).map(t => t.trim()).filter(Boolean).map(t => '#' + t.replace(/\s+/g, '_')).join(' '));
  if (String(st.warnings || '').trim()) L.push('', '[주의사항]', st.warnings.trim());
  return L.join('\n');
}

/* ---------- modal ---------- */
let modalEl = null;
function openModal(html, cls){
  closeModal(true);
  modalEl = document.createElement('div'); modalEl.className = 'modal-wrap';
  modalEl.innerHTML = `<div class="modal ${cls||''}" role="dialog" aria-modal="true">${html}</div>`;
  modalEl.addEventListener('mousedown', e => { if (e.target === modalEl) closeModal(); });
  document.body.appendChild(modalEl);
  const f = modalEl.querySelector('[autofocus]') || modalEl.querySelector('input,textarea,select,button');
  if (f) setTimeout(() => f.focus(), 0);
  return modalEl.querySelector('.modal');
}
function closeModal(silent){
  if (!modalEl) return;
  if (modalEl._onClose) { const f = modalEl._onClose; modalEl._onClose = null; f(); }
  modalEl.remove(); modalEl = null;
  if (!silent) renderMain();
}
function askConfirm(msg, okLabel, onOk){
  const m = openModal(`<div class="modal-head"><h3>확인</h3></div><div class="modal-body">${esc(msg)}</div>
    <div class="modal-foot"><span class="spacer"></span><button class="btn" data-m="no">취소</button><button class="btn primary" data-m="yes">${esc(okLabel)}</button></div>`, 'sm');
  m.querySelector('[data-m="no"]').onclick = () => closeModal();
  m.querySelector('[data-m="yes"]').onclick = () => { closeModal(true); onOk(); renderMain(); };
}
function bindFields(m, obj, after){
  m.querySelectorAll('[data-f]').forEach(el => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
    const k = el.dataset.f; obj[k] = el.dataset.num ? parseInt(el.value, 10) : el.value; change(); after && after(k);
  }));
}

function sceneEditor(s, mode){
  const no = sceneNo()[s.id], L = actLabel(actOf(s));
  return `<div class="se-head"><span class="se-where" id="se-where" style="color:${hue(actOf(s))}"><span class="roman">${L.roman}</span> · ${esc(L.title)} · 장면 <span id="se-no">${no}</span></span>
      <span class="spacer"></span><span class="small" id="se-saved"></span><button class="x" data-se="close" aria-label="닫기">×</button></div>
    <div class="se-body">
      <label class="field">제목<input class="se-title" data-f="title" value="${esc(s.title)}" placeholder="장면 제목"${mode === 'sheet' ? '' : ' autofocus'}></label>
      <label class="field">무슨 일이 일어나나요<textarea data-f="summary" rows="4" placeholder="이 장면에서 일어나는 일, 바뀌는 것">${esc(s.summary)}</textarea></label>
      <div class="field">등장인물<div class="toggles">${S.characters.length ? S.characters.map(c => `<button type="button" class="toggle" style="--c:${esc(c.color)}" data-char="${c.id}" aria-pressed="${(s.chars||[]).includes(c.id)}"><i></i>${esc(c.name)}</button>`).join('') : '<span class="help">등장인물 탭에서 인물을 먼저 추가하세요.</span>'}</div></div>
      <div class="field">긴장도<div class="seg">${[1,2,3,4,5].map(k => `<button type="button" data-ten="${k}" aria-pressed="${(s.tension||1)===k}">${k}</button>`).join('')}</div><span class="help">1 잔잔함 · 3 갈등 · 5 절정</span></div>
      <div class="field">상태<div class="seg soft">${Object.entries(STATUS).map(([k,l]) => `<button type="button" data-st="${k}" aria-pressed="${(s.status||'idea')===k}">${l}</button>`).join('')}</div></div>
      <div class="se-row">
        <label class="field">막<select data-f="act" data-num="1" id="se-act">${acts().map((a, i) => `<option value="${i}"${actOf(s)===i?' selected':''}>${esc(a[0])}</option>`).join('')}</select></label>
        <label class="field">시점 인물<select data-f="pov"><option value="">없음</option>${S.characters.map(c => `<option value="${c.id}"${s.pov===c.id?' selected':''}>${esc(c.name)}</option>`).join('')}</select></label>
      </div>
      <label class="field">메모<textarea data-f="notes" rows="2" placeholder="복선, 대사 아이디어, 자료">${esc(s.notes)}</textarea></label>
    </div>
    <div class="se-foot">
      <button class="btn ghost" data-se="up" title="앞으로">←</button><button class="btn ghost" data-se="down" title="뒤로">→</button>
      <span class="spacer"></span>
      <button class="btn ghost danger" data-se="del">삭제</button>
      <a class="btn pill" data-nav href="write.html#w=${S.id}&amp;scene=${s.id}">원고 쓰기</a>
      ${mode === 'sheet' ? '<button class="btn primary pill" data-se="close">완료</button>' : ''}
    </div>`;
}
/* 편집기의 입력을 장면에 반영하고, 보드의 카드와 긴장도 곡선을 그 자리에서 고친다(편집기는 다시 그리지 않아 입력이 끊기지 않는다) */
function bindSceneEditor(m, s, onClose){
  let savedTimer = null;
  const saved = () => { const el = $('#se-saved', m); if (!el) return; el.textContent = '저장됨'; clearTimeout(savedTimer); savedTimer = setTimeout(() => { el.textContent = ''; }, 1500); };
  const refresh = (chart) => {
    const old = document.querySelector(`.card[data-id="${s.id}"]`);
    if (old) { const w = document.createElement('div'); w.innerHTML = cardHTML(s, sceneNo()[s.id]); old.replaceWith(w.firstElementChild); }
    if (chart) { const c = $('#chart'); if (c) c.innerHTML = tensionSVG(); }
    saved();
  };
  const where = () => { const L = actLabel(actOf(s)), w = $('#se-where', m); if (!w) return; w.style.color = hue(actOf(s)); w.innerHTML = `<span class="roman">${L.roman}</span> · ${esc(L.title)} · 장면 <span id="se-no">${sceneNo()[s.id]}</span>`; $('#se-act', m).value = actOf(s); };
  const relayout = () => { if (onClose.panel) { const pan = $('#scene-panel'); const keep = pan && pan.scrollTop; renderMain(); const p2 = $('#scene-panel'); if (p2) p2.scrollTop = keep; } else renderMain(); };
  m.querySelectorAll('[data-f]').forEach(el => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
    const k = el.dataset.f; s[k] = el.dataset.num ? parseInt(el.value, 10) : el.value; change();
    if (k === 'act') { moveScene(s.id, s.act, null, true); if (onClose.panel) relayout(); else { where(); } return; }
    refresh(k === 'title');
  }));
  m.querySelectorAll('[data-char]').forEach(b => b.onclick = () => {
    s.chars = s.chars || []; const id = b.dataset.char, i = s.chars.indexOf(id);
    if (i >= 0) s.chars.splice(i, 1); else s.chars.push(id);
    b.setAttribute('aria-pressed', i < 0); change(); refresh(false);
  });
  m.querySelectorAll('[data-ten]').forEach(b => b.onclick = () => {
    s.tension = +b.dataset.ten; m.querySelectorAll('[data-ten]').forEach(x => x.setAttribute('aria-pressed', x === b)); change(); refresh(true);
  });
  m.querySelectorAll('[data-st]').forEach(b => b.onclick = () => {
    s.status = b.dataset.st; m.querySelectorAll('[data-st]').forEach(x => x.setAttribute('aria-pressed', x === b)); change(); refresh(false);
  });
  m.querySelectorAll('[data-se="close"]').forEach(b => b.onclick = onClose);
  m.querySelector('[data-se="del"]').onclick = () => askConfirm(`"${s.title || '제목 없는 장면'}" 장면을 삭제할까요?`, '삭제', () => { S.scenes = S.scenes.filter(x => x !== s); if (selScene === s.id) selScene = ''; change(); });
  m.querySelector('[data-se="up"]').onclick = () => { step(s, -1); onClose.panel ? relayout() : (where(), renderMain()); };
  m.querySelector('[data-se="down"]').onclick = () => { step(s, 1); onClose.panel ? relayout() : (where(), renderMain()); };
}
function editScene(id){
  const s = S.scenes.find(x => x.id === id); if (!s) return;
  if (wide() && tab === 'plot') {   // 넓은 화면의 플롯 보드: 오른쪽 패널
    selScene = id; renderMain();
    const p = $('#scene-panel'); if (p) { const t = p.querySelector('.se-title'); if (t && !s.title) t.focus(); }
    return;
  }
  const m = openModal(`<div class="sheet-handle" aria-hidden="true"></div>${sceneEditor(s, 'sheet')}`, 'sheet');   // 그 밖: 아래에서 올라오는 시트
  const close = () => closeModal();
  bindSceneEditor(m, s, close);
}
function bindScenePanel(){
  const p = $('#scene-panel'); if (!p) return;
  const s = S.scenes.find(x => x.id === selScene); if (!s) return;
  const close = () => { selScene = ''; renderMain(); };
  close.panel = true;
  bindSceneEditor(p, s, close);
}
function step(s, d){
  const ord = ordered(), i = ord.indexOf(s), n = ord[i + d]; if (!n) return;
  if (actOf(n) !== actOf(s)) {
    s.act = actOf(n); S.scenes.splice(S.scenes.indexOf(s), 1);
    const j = S.scenes.indexOf(n); S.scenes.splice(d < 0 ? j + 1 : j, 0, s);
  } else {
    const a = S.scenes.indexOf(s), b = S.scenes.indexOf(n); S.scenes[a] = n; S.scenes[b] = s;
  }
  change();
}
function moveScene(id, act, beforeId, keepRender){
  const s = S.scenes.find(x => x.id === id); if (!s) return;
  S.scenes.splice(S.scenes.indexOf(s), 1); s.act = act;
  if (beforeId) { S.scenes.splice(S.scenes.findIndex(x => x.id === beforeId), 0, s); }
  else {
    let last = -1; S.scenes.forEach((x, i) => { if (actOf(x) === act) last = i; });
    S.scenes.splice(last + 1 || S.scenes.length, 0, s);
  }
  change(); if (!keepRender) renderMain();
}
function addScene(act){
  const s = {id: uid('s'), act, title: '', summary: '', chars: [], pov: '', tension: 2, status: 'idea', notes: ''};
  let last = -1; S.scenes.forEach((x, i) => { if (actOf(x) === act) last = i; });
  S.scenes.splice(last + 1 || S.scenes.length, 0, s);
  change(); renderMain(); editScene(s.id);
}

function editChar(id){
  const c = S.characters.find(x => x.id === id); if (!c) return;
  const f = (k, label, help, rows) => `<label class="field ${rows ? 'full' : ''}">${label}${help ? `<span class="help">${help}</span>` : ''}${rows ? `<textarea data-f="${k}" rows="${rows}">${esc(c[k])}</textarea>` : `<input data-f="${k}" value="${esc(c[k])}">`}</label>`;
  const m = openModal(`
    <div class="modal-head"><span class="badge" style="background:${esc(c.color)};color:#fff" id="m-dot">${esc((c.name||'?').slice(0,1))}</span><input class="title-input" data-f="name" value="${esc(c.name)}" placeholder="이름" aria-label="이름" autofocus><button class="x" data-m="close" aria-label="닫기">×</button></div>
    <div class="modal-body"><div class="form">
      <label class="field">역할<select data-f="role">${ROLES.map(r => `<option${c.role===r?' selected':''}>${r}</option>`).join('')}</select></label>
      ${f('age','나이')}
      <div class="field">색<div class="swatches">${COLORS.map(col => `<button type="button" style="--c:${col}" data-col="${col}" aria-label="색 ${col}" aria-pressed="${c.color===col}"></button>`).join('')}</div></div>
      ${isFan() ? `<label class="field">구분<select data-f="origin"><option value=""${c.origin ? '' : ' selected'}>정하지 않음</option>${Object.entries(ORIGINS).map(([k, l]) => `<option value="${k}"${c.origin === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      ${f('summary','한 줄 소개','',2)}
      ${isFan() && c.origin === 'canon' ? f('canon', '원작 설정', '원작에서 확인된 모습과 설정', 3) + f('interp', '내 해석 · 바꾼 점', '이 작품에서 원작과 다르게 그리는 부분', 3) : ''}
      <label class="field half">외모<textarea data-f="look" rows="2">${esc(c.look)}</textarea></label>
      <label class="field">두려움<textarea data-f="fear" rows="2">${esc(c.fear)}</textarea></label>
      ${f('personality','성격','',2)}
      <label class="field half">원하는 것 (외적 목표)<textarea data-f="want" rows="2">${esc(c.want)}</textarea></label>
      <label class="field">필요한 것 (내적 결핍)<textarea data-f="need" rows="2">${esc(c.need)}</textarea></label>
      ${f('arc','변화 (인물 아크)','처음 모습에서 마지막 모습으로',0)}
      ${f('notes','메모','',3)}
    </div></div>
    <div class="modal-foot"><button class="btn danger" data-m="del">인물 삭제</button><span class="spacer"></span><button class="btn primary" data-m="close">완료</button></div>`);
  bindFields(m, c, k => {
    if (k === 'name') $('#m-dot', m).textContent = (c.name||'?').slice(0,1);
    if (k === 'origin') editChar(c.id);   // 원작 인물일 때만 보이는 칸이 있어 다시 그린다
  });
  m.querySelectorAll('[data-col]').forEach(b => b.onclick = () => {
    c.color = b.dataset.col; m.querySelectorAll('[data-col]').forEach(x => x.setAttribute('aria-pressed', x === b));
    $('#m-dot', m).style.background = c.color; change();
  });
  m.querySelectorAll('[data-m="close"]').forEach(b => b.onclick = () => closeModal());
  m.querySelector('[data-m="del"]').onclick = () => askConfirm(`${c.name || '이 인물'}을(를) 삭제할까요? 장면과 관계도에서도 빠집니다.`, '삭제', () => {
    S.characters = S.characters.filter(x => x !== c);
    S.scenes.forEach(s => { s.chars = (s.chars||[]).filter(x => x !== c.id); if (s.pov === c.id) s.pov = ''; });
    groups().forEach(g => { g.members = g.members.filter(x => x !== c.id); });
    S.relations = S.relations.map(r => ({...r, from: r.from.filter(x => x !== c.id), to: r.to.filter(x => x !== c.id)})).filter(r => r.from.length && r.to.length);
    if (relFocus === c.id) relFocus = '';
    if (focusChar === c.id) focusChar = '';
    change();
  });
}
function addChar(){
  const used = new Set(S.characters.map(c => c.color));
  const c = {id: uid('c'), name: '', role: S.characters.length ? '조연' : '주인공', age: '', origin: isFan() ? 'canon' : '', canon: '', interp: '', color: COLORS.find(x => !used.has(x)) || COLORS[S.characters.length % COLORS.length],
    summary:'', look:'', personality:'', want:'', need:'', fear:'', arc:'', notes:''};
  S.characters.push(c); change(); renderMain(); editChar(c.id);
}

/* ---------- 내보내기 ---------- */
function outlineText(){
  const st = S.story, no = sceneNo(), L = [];
  L.push(st.title || '제목 없음');
  if (st.genre) L.push('장르: ' + st.genre);
  if (st.logline) L.push('로그라인: ' + st.logline);
  if (st.theme) L.push('주제: ' + st.theme);
  if (st.kind === 'fan') {
    L.push('', '[2차 창작]');
    [['원작', [st.fandom, st.medium && `(${st.medium})`].filter(Boolean).join(' ')], ['참고한 범위', st.source], ['AU', st.au], ['원작 시점', st.timing],
     ['커플링', st.pairing], ['태그', st.tags]].forEach(([k, v]) => { if (v) L.push(`${k}: ${v}`); });
    if (st.divergence) L.push('원작과 달라진 점: ' + st.divergence);
    if (st.warnings) L.push('주의사항: ' + st.warnings);
    if (st.canonWorld) L.push('', '[원작 세계관 · 설정]', st.canonWorld);
  }
  if (st.synopsis) L.push('', '[시놉시스]', st.synopsis);
  L.push('', '[등장인물]');
  S.characters.forEach(c => {
    L.push(`- ${c.name} (${[st.kind === 'fan' && c.origin ? (c.origin === 'oc' ? '오리캐' : '원작') : '', c.role, ageText(c.age)].filter(Boolean).join(', ')})${c.summary ? ': ' + c.summary : ''}`);
    [['원작 설정', st.kind === 'fan' && c.canon], ['내 해석', st.kind === 'fan' && c.interp], ['원하는 것', c.want], ['필요한 것', c.need], ['두려움', c.fear], ['변화', c.arc]].forEach(([k, v]) => { if (v) L.push(`    ${k}: ${v}`); });
  });
  L.push('', `[플롯 · ${(STRUCTS[st.structure]||STRUCTS.three).name}]`);
  acts().forEach((a, i) => {
    L.push('', '■ ' + a[0]);
    S.scenes.filter(s => actOf(s) === i).forEach(s => {
      const who = (s.chars||[]).map(id => charById(id)?.name).filter(Boolean).join(', ');
      L.push(`${no[s.id]}. ${s.title || '제목 없는 장면'} [긴장도 ${s.tension||1} · ${STATUS[s.status]||'아이디어'}]`);
      if (s.summary) L.push('   ' + s.summary);
      if (who) L.push('   인물: ' + who);
    });
  });
  if (st.kind === 'fan') ['canon', 'fanon'].forEach(k => {
    const list = facts().filter(f => f.kind === k && f.text.trim()); if (!list.length) return;
    L.push('', `[${FACTS[k]} 설정]`);
    list.forEach(f => L.push(`- ${f.text.trim()}${f.src.trim() ? ` (${f.src.trim()})` : ''}`));
  });
  [['단어장', glossOf('work')], ['공통 단어장', glossOf('lib')]].forEach(([k, list]) => {
    list = list.filter(t => t.term.trim()); if (!list.length) return;
    L.push('', `[${k}]`);
    list.forEach(t => { L.push(`- ${t.term} (${t.cat})${t.desc ? ': ' + t.desc : ''}`); if (avoidList(t).length) L.push(`    피할 표기: ${avoidList(t).join(', ')}`); });
  });
  if (groups().length) {
    L.push('', '[조직]');
    groups().forEach(g => L.push(`- ${g.name}: ${whoList(g.members) || '소속 인물 없음'}`));
  }
  if (S.relations.length) {
    L.push('', '[관계]');
    S.relations.forEach(r => L.push(`- ${whoList(r.from)} ${r.both ? '↔' : '→'} ${whoList(r.to)}: ${(REL[r.type]||REL.other)[0]}${r.label ? ' · ' + r.label : ''}`));
  }
  return L.join('\n');
}
function exportWork(w){ const {id, folder, ...rest} = w; return rest; }
function importData(d){
  if (d && Array.isArray(d.stories)) d = normalize(d);
  else if (d && d.story) { const n = normalize(d); d = n && n.stories[0] ? exportWork(n.stories[0]) : null; }
  if (d && Array.isArray(d.glossary) && d.glossary.length && Array.isArray(d.stories)) glossOf('lib').push(...d.glossary.map(t => ({...t, id: uid('g')})));   // 공통 단어장
  if (d && Array.isArray(d.inbox) && d.inbox.length) LIB.inbox.push(...d.inbox.map(i => ({...i, id: uid('i'), issue: null})));
  if (d && Array.isArray(d.stories)) {   // 서재 전체 백업
    const holder = {id: uid('f'), name: '불러온 서재', parent: null}, fmap = {};
    (d.folders || []).forEach(f => fmap[f.id] = uid('f'));
    LIB.folders.push(holder);
    (d.folders || []).forEach(f => LIB.folders.push({id: fmap[f.id], name: f.name || '폴더', parent: f.parent && fmap[f.parent] ? fmap[f.parent] : holder.id}));
    const added = d.stories.map(w => ({id: uid('w'), folder: w.folder && fmap[w.folder] ? fmap[w.folder] : holder.id, updatedAt: Date.now(),
      story: w.story || {title: '제목 없음', structure: 'three'}, characters: w.characters || [], scenes: w.scenes || [], relations: w.relations || [], groups: w.groups || [], facts: w.facts || [], glossary: w.glossary || []}));
    LIB.stories.push(...added); openSet.add(holder.id);
    if (added[0]) S = added[0];
    return `${added.length}편을 "불러온 서재" 폴더에 넣었습니다`;
  }
  if (d && d.story && Array.isArray(d.characters) && Array.isArray(d.scenes)) {   // 작품 하나
    const w = {id: uid('w'), folder: S.folder || null, updatedAt: Date.now(), story: d.story, characters: d.characters, scenes: d.scenes, relations: d.relations || [], groups: d.groups || [], facts: d.facts || [], glossary: d.glossary || []};
    LIB.stories.push(w); S = w;
    return `"${w.story.title || '제목 없음'}"을(를) 새 작품으로 추가했습니다`;
  }
  throw new Error('형식');
}
function openExport(){
  let mode = 'text';
  const m = openModal(`
    <div class="modal-head"><h3>내보내기 · 불러오기</h3><button class="x" data-m="close" aria-label="닫기">×</button></div>
    <div class="modal-body">
      <div class="subtabs">
        <button data-mode="text" aria-pressed="true">이 작품 · 텍스트 개요</button>
        <button data-mode="json" aria-pressed="false">이 작품 · 백업</button>
        <button data-mode="all" aria-pressed="false">서재 전체 · 백업</button>
        <button data-mode="import" aria-pressed="false">불러오기</button>
      </div>
      <div id="exp-body"></div>
    </div>
    <div class="modal-foot"><span class="spacer"></span><button class="btn primary" data-m="close">닫기</button></div>`);
  const body = $('#exp-body', m);
  function draw(){
    m.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
    if (mode === 'import') {
      body.innerHTML = `<p class="small muted" style="margin-top:0">백업해 둔 JSON을 붙여 넣거나 파일을 고르세요. 작품 백업은 지금 폴더에 새 작품으로, 서재 백업은 "불러온 서재" 폴더로 들어갑니다. 지금 있는 작품은 그대로 남습니다.</p>
        <textarea class="out" id="imp-text" placeholder='{"story": …} 또는 {"stories": …}'></textarea>
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;align-items:center"><input type="file" id="imp-file" accept=".json,application/json,text/plain"><span class="spacer"></span><button class="btn primary" id="imp-go">불러오기</button></div>
        <p class="small" id="imp-msg" style="color:var(--bad)"></p>`;
      $('#imp-file', m).onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => $('#imp-text', m).value = t); };
      $('#imp-go', m).onclick = () => {
        try {
          const msg = importData(JSON.parse($('#imp-text', m).value));
          focusChar = ''; revealFolder(S.folder); change(); saveUI(); closeModal(true); renderShell(); toast(msg);
        } catch(e) { $('#imp-msg', m).textContent = '스토리 플로터 백업 형식의 JSON이 아닙니다. 내용을 확인해 주세요.'; }
      };
    } else {
      const txt = mode === 'text' ? outlineText() : JSON.stringify(mode === 'all' ? LIB : exportWork(S), null, 2);
      const tip = {text: '원고나 메모 앱에 붙여 넣기 좋은 형태입니다.', json: '이 작품만 다른 곳으로 옮길 때 쓰세요.', all: '폴더 구조까지 통째로 보관할 때 쓰세요.'}[mode];
      body.innerHTML = `<textarea class="out" id="exp-out" readonly rows="14">${esc(txt)}</textarea>
        <div style="display:flex;gap:8px;margin-top:8px;align-items:center"><span class="small muted">${tip}</span><span class="spacer"></span><button class="btn primary" id="copy">복사</button></div>`;
      $('#copy', m).onclick = () => {
        const ta = $('#exp-out', m);
        navigator.clipboard.writeText(ta.value).then(() => toast('복사했습니다'), () => { ta.focus(); ta.select(); toast('선택해 두었습니다. Ctrl+C로 복사하세요'); });
      };
    }
  }
  m.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { mode = b.dataset.mode; draw(); });
  m.querySelectorAll('[data-m="close"]').forEach(b => b.onclick = () => closeModal());
  draw();
}

/* ---------- GitHub 동기화 ----------
   작품 데이터: 비공개 저장소의 library.json 한 파일.
   글감: 같은 저장소의 열린 이슈. 단축어가 이슈를 만들고, 앱이 가져와 글감함에 넣은 뒤 닫는다.
   토큰은 이 기기 브라우저에만 보관하고 api.github.com 말고는 어디로도 보내지 않는다. */
let gh = readLS(GHKEY); if (!validCfg(gh)) gh = null;
let sync = gh ? 'checking' : 'off';   // off | checking | ok | saving | offline | auth | conflict
let syncNote = '';
let saveTimer = null, saving = null, again = false, lastInbox = 0;

const repoPath = () => `/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}`;

async function pullRemote(){
  const r = await ghFetch(repoPath() + '/contents/' + DATA_PATH);
  if (r.status === 404) return {lib: null, sha: null};
  if (!r.ok) throw Object.assign(new Error('http ' + r.status), {kind: 'offline'});
  const j = await r.json();
  let text;
  if (j && j.encoding === 'base64' && j.content) text = b64decode(j.content);
  else {   // 1MB가 넘는 파일은 원문으로 다시 받는다
    const r2 = await ghFetch(repoPath() + '/contents/' + DATA_PATH, {raw: true});
    if (!r2.ok) throw Object.assign(new Error('http ' + r2.status), {kind: 'offline'});
    text = await r2.text();
  }
  let lib = null; try { lib = normalize(JSON.parse(text)); } catch(e) {}
  if (!lib) throw Object.assign(new Error('format'), {kind: 'format'});
  return {lib, sha: typeof j.sha === 'string' ? j.sha : null};
}
async function pushRemote(){
  const body = {message: '스토리 플로터 저장', content: b64encode(JSON.stringify(LIB, null, 1))};
  if (meta.sha) body.sha = meta.sha;
  const r = await ghFetch(repoPath() + '/contents/' + DATA_PATH, {method: 'PUT', body});
  if (r.status === 409 || r.status === 422) throw Object.assign(new Error('conflict'), {kind: 'conflict'});
  if (r.status === 404) throw Object.assign(new Error('missing'), {kind: 'auth'});
  if (!r.ok) throw Object.assign(new Error('http ' + r.status), {kind: 'offline'});
  const j = await r.json();
  meta.sha = j && j.content && j.content.sha || null;
}
function adopt(lib, sha){
  const cur = S && S.id;
  LIB = lib; if (!LIB.stories.length) LIB.stories.push(blankWork());
  S = LIB.stories.find(w => w.id === cur) || LIB.stories[0];
  meta.sha = sha; dirty = false; persistLocal(); saveUI();
}
function failed(e){
  sync = e && e.kind === 'conflict' ? 'conflict' : e && e.kind === 'auth' ? 'auth' : e && e.kind === 'format' ? 'auth' : 'offline';
  syncNote = e && e.kind === 'format' ? 'GitHub의 library.json이 스토리 플로터 형식이 아닙니다.' : '';
  if (sync === 'conflict') notice = 'conflict';
  renderNotice(); renderStatus();
}

/* 고칠 때마다 커밋이 쌓이지 않도록, 첫 변경 뒤 SAVE_DELAY가 지나면 그동안의 변경을 한 번에 올린다.
   계속 입력 중이어도 SAVE_DELAY 안에는 반드시 저장된다. 화면을 떠나거나 앱을 닫을 때는 바로 저장한다. */
const SAVE_DELAY = 30000;
function scheduleSave(){
  if (!gh || sync === 'conflict' || sync === 'auth' || saveTimer) return;
  saveTimer = setTimeout(flushSave, SAVE_DELAY);
}
async function flushSave(){
  clearTimeout(saveTimer); saveTimer = null;
  if (!gh || !dirty || sync === 'conflict' || sync === 'auth' || sync === 'checking') return;
  if (saving) { again = true; return saving; }
  saving = (async () => {
    sync = 'saving'; renderStatus();
    const before = LIB.updatedAt;
    try {
      await pushRemote();
      if (LIB.updatedAt === before) dirty = false;
      sync = 'ok'; persistLocal(); renderStatus();
    } catch(e) { failed(e); }
  })();
  await saving; saving = null;
  if (again || (dirty && sync === 'ok')) { again = false; if (dirty && sync === 'ok') scheduleSave(); }
}

async function startSync(){
  if (!gh) { sync = 'off'; renderStatus(); return; }
  sync = 'checking'; renderStatus();
  try {
    const {lib, sha} = await pullRemote();
    if (!lib) {   // 아직 GitHub에 데이터가 없다: 이 기기의 서재를 처음으로 올린다
      meta.sha = null; dirty = true; sync = 'ok'; await flushSave();
    } else if (sha === meta.sha) {
      sync = 'ok'; if (dirty) await flushSave();
    } else if (!dirty) {
      adopt(lib, sha); sync = 'ok'; renderShell();
    } else {
      sync = 'conflict'; notice = 'conflict'; renderNotice();
    }
    renderStatus();
    if (sync === 'ok') await pullInbox(false);
  } catch(e) { failed(e); }
}
async function resolveConflict(useRemote){
  if (useRemote) {
    try { const {lib, sha} = await pullRemote(); if (lib) { writeLS(BACKUPKEY, LIB); adopt(lib, sha); } sync = 'ok'; notice = ''; renderShell(); toast('GitHub 버전을 불러왔습니다. 이 기기의 이전 내용은 임시 백업해 두었습니다.'); }
    catch(e) { failed(e); }
  } else {
    try {
      const r = await ghFetch(repoPath() + '/contents/' + DATA_PATH);
      const j = r.ok ? await r.json() : null;
      meta.sha = j && j.sha || null; sync = 'ok'; notice = ''; dirty = true; renderNotice();
      await flushSave(); if (sync === 'ok') toast('이 기기 버전으로 GitHub를 덮어썼습니다. 이전 버전은 GitHub 기록에 남아 있습니다.');
    } catch(e) { failed(e); }
  }
}

/* 글감: 열린 이슈를 글감함으로 옮긴다. 먼저 저장에 성공한 뒤에만 이슈를 닫는다. */
async function pullInbox(manual){
  if (!gh || sync !== 'ok') { if (manual) toast('GitHub 연결이 정상일 때 가져올 수 있습니다.'); return; }
  lastInbox = Date.now();
  try {
    const r = await ghFetch(repoPath() + '/issues?state=open&per_page=50&sort=created&direction=asc');
    if (!r.ok) throw Object.assign(new Error('http ' + r.status), {kind: 'offline'});
    const list = (await r.json() || []).filter(i => i && !i.pull_request && Number.isInteger(i.number));
    const seen = new Set(LIB.seenIssues || []);
    let added = 0;
    list.forEach(i => {
      if (seen.has(i.number)) return;
      const text = str(String(i.body || '').trim() || String(i.title || '').trim()).trim();
      LIB.seenIssues.push(i.number);
      if (!text) return;
      LIB.inbox.unshift({id: uid('i'), issue: i.number, text, at: Date.parse(i.created_at) || Date.now()});
      added++;
    });
    if (list.some(i => !seen.has(i.number))) {
      LIB.seenIssues = LIB.seenIssues.slice(-1000);
      LIB.updatedAt = Date.now(); dirty = true; persistLocal();
      await flushSave();
    }
    if (sync === 'ok' && !dirty) {
      for (const i of list) {
        try { await ghFetch(repoPath() + '/issues/' + i.number, {method: 'PATCH', body: {state: 'closed', state_reason: 'completed'}}); } catch(e) {}
      }
    }
    if (added) { toast(`새 글감 ${added}개를 가져왔습니다`); renderTabs(); if (tab === 'inbox') renderMain(); }
    else if (manual) toast('새 글감이 없습니다');
  } catch(e) { if (manual) toast('글감을 가져오지 못했습니다. 연결 상태를 확인해 주세요.'); }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { if (dirty) flushSave(); }
  else if (gh && sync === 'ok' && Date.now() - lastInbox > 60000) pullInbox(false);
});
window.addEventListener('online', () => { if (gh && sync === 'offline') startSync(); });
let leaving = false;   // 원고 화면으로 옮길 때: 기기에는 이미 저장돼 있으니 '나가시겠습니까' 확인을 띄우지 않는다
window.addEventListener('beforeunload', e => { if (gh && dirty && !leaving) { flushSave(); e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('click', async e => {
  const a = e.target.closest && e.target.closest('a[data-nav]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); e.stopPropagation(); persistLocal();
  if (gh && dirty) await Promise.race([flushSave(), new Promise(r => setTimeout(r, 3000))]);
  leaving = true; location.href = a.getAttribute('href');
}, true);

/* 연결할 때 GitHub에도 이 기기에도 서재가 있으면 어느 쪽을 쓸지 고르게 한다 */
const hasContent = l => !!l && ((l.stories || []).some(w => (w.story.title || '').trim() && w.story.title !== '새 작품' || w.characters.length || w.scenes.length || (w.relations || []).length)
  || (l.inbox || []).length > 0 || (l.glossary || []).length > 0);
function libSummary(l){
  const n = k => l.stories.reduce((a, w) => a + (w[k] || []).length, 0);
  return `작품 ${l.stories.length}편 · 인물 ${n('characters')}명 · 장면 ${n('scenes')}개`;
}
function chooseLibrary(remote){
  return new Promise(res => {
    const when = t => t ? fmtDate(t) : '기록 없음';
    const names = l => l.stories.slice(0, 4).map(w => w.story.title || '제목 없음').join(', ') + (l.stories.length > 4 ? ` 외 ${l.stories.length - 4}편` : '');
    const m = openModal(`<div class="modal-head"><h3>어느 서재를 쓸까요?</h3></div>
      <div class="modal-body"><p class="small muted" style="margin-top:0">GitHub에 이미 저장된 서재가 있고, 이 기기에도 작품이 있습니다. 한쪽을 고르면 다른 쪽은 그 내용으로 바뀝니다.</p>
        <div class="choice-list">
          <button type="button" class="choice" data-c="remote"><b>GitHub 서재 불러오기</b><span>${esc(libSummary(remote))} · 마지막 저장 ${esc(when(remote.updatedAt))}</span><span class="small muted">${esc(names(remote))}</span><span class="small muted">이 기기 내용은 이 브라우저에 임시 백업으로 남깁니다.</span></button>
          <button type="button" class="choice" data-c="local"><b>이 기기 서재로 GitHub 덮어쓰기</b><span>${esc(libSummary(LIB))} · 마지막 수정 ${esc(when(LIB.updatedAt))}</span><span class="small muted">${esc(names(LIB))}</span><span class="small muted">GitHub의 이전 서재는 저장소 기록에서 되살릴 수 있습니다.</span></button>
        </div></div>
      <div class="modal-foot"><span class="spacer"></span><button class="btn" data-c="cancel">연결 취소</button></div>`, 'sm');
    modalEl._onClose = () => res('cancel');   // Esc나 바깥을 눌러 닫아도 취소로
    m.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { res(b.dataset.c); closeModal(true); });
  });
}

/* 연결 설정 */
function openGithub(){
  const c = gh || {owner: 'miiiiiiiik', repo: 'story-data', token: ''};
  const m = openModal(`
    <div class="modal-head"><h3>GitHub 연결</h3><button class="x" data-m="close" aria-label="닫기">×</button></div>
    <form class="modal-body" id="gh-form" autocomplete="off">
      <p class="small muted" style="margin-top:0">작품은 비공개 저장소의 <b>library.json</b>에, 단축어로 보낸 글감은 같은 저장소의 이슈로 들어옵니다. 토큰은 이 기기 브라우저에만 보관되고 GitHub 말고는 어디로도 보내지 않습니다.</p>
      <div class="gh-grid">
        <label class="field">GitHub 사용자 이름<input id="gh-owner" value="${esc(c.owner)}" autocapitalize="off" spellcheck="false" required></label>
        <label class="field">데이터 저장소 (비공개)<input id="gh-repo" value="${esc(c.repo)}" autocapitalize="off" spellcheck="false" required></label>
      </div>
      <label class="field">토큰${gh ? ' <span class="muted small">(저장되어 있음 · 바꿀 때만 입력)</span>' : ''}<input id="gh-token" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false" placeholder="github_pat_로 시작하는 토큰"${gh ? '' : ' required'}></label>
      <p class="small" id="gh-msg" role="status"></p>
    </form>
    <div class="modal-foot">${gh ? '<button class="btn danger" data-m="forget">이 기기에서 연결 해제</button>' : ''}<span class="spacer"></span><button class="btn" data-m="close">취소</button><button class="btn primary" data-m="go">연결</button></div>`, 'sm');
  const msg = $('#gh-msg', m);
  const say = (t, bad) => { msg.textContent = t; msg.style.color = bad ? 'var(--bad)' : 'var(--muted)'; };
  m.querySelectorAll('[data-m="close"]').forEach(b => b.onclick = () => closeModal(true));
  const fb = m.querySelector('[data-m="forget"]');
  if (fb) fb.onclick = () => {
    try { localStorage.removeItem(GHKEY); } catch(e) {}
    gh = null; sync = 'off'; meta.sha = null; persistLocal(); closeModal(true); renderStatus();
    toast('이 기기에서 토큰을 지웠습니다. 작품은 이 기기에 그대로 남아 있습니다.');
  };
  const go = async e => {
    if (e) e.preventDefault();
    const next = {owner: $('#gh-owner', m).value.trim(), repo: $('#gh-repo', m).value.trim(), token: $('#gh-token', m).value.trim() || (gh ? gh.token : '')};
    if (!validCfg(next)) return say('사용자 이름, 저장소 이름, 토큰 형식을 확인해 주세요.', true);
    say('확인 중…');
    let info;
    try {
      const r = await ghFetch(`/repos/${encodeURIComponent(next.owner)}/${encodeURIComponent(next.repo)}`, {token: next.token});
      if (r.status === 404) return say('저장소를 찾지 못했습니다. 이름과, 토큰에 이 저장소가 포함됐는지 확인해 주세요.', true);
      if (!r.ok) return say('GitHub가 응답하지 않습니다. 잠시 후 다시 시도해 주세요.', true);
      info = await r.json();
    } catch(err) { return say(err.kind === 'auth' ? '토큰이 올바르지 않거나 만료되었습니다.' : '인터넷 연결을 확인해 주세요.', true); }
    if (!info || info.private !== true) return say('이 저장소는 공개 상태입니다. 작품이 노출되지 않도록 Private로 바꾼 뒤 다시 연결해 주세요.', true);
    const changedRepo = !gh || gh.owner !== next.owner || gh.repo !== next.repo, prev = gh;
    gh = next;
    if (changedRepo) {   // 다른 저장소로 처음 연결: GitHub에도 이 기기에도 서재가 있으면 어느 쪽을 쓸지 묻는다
      let got;
      try { got = await pullRemote(); } catch(err) { gh = prev; closeModal(true); failed(err); return; }
      const {lib, sha} = got;
      if (lib && hasContent(LIB) && hasContent(lib)) {
        const pick = await chooseLibrary(lib);
        if (pick !== 'remote' && pick !== 'local') { gh = prev; toast('연결을 취소했습니다. 이 기기 내용은 그대로입니다.'); return; }
        if (pick === 'remote') { writeLS(BACKUPKEY, LIB); adopt(lib, sha); }
        else { meta.sha = sha; dirty = true; LIB.updatedAt = Date.now(); persistLocal(); }   // 이 기기 서재로 덮어쓴다(GitHub의 이전 서재는 저장소 기록에 남는다)
      } else if (lib && hasContent(lib)) { writeLS(BACKUPKEY, LIB); adopt(lib, sha); }
      else { meta.sha = sha || null; dirty = true; }
    }
    writeLS(GHKEY, gh);
    closeModal(true); sync = 'ok'; notice = ''; renderShell();
    if (dirty) await flushSave();
    if (sync === 'ok') { toast('GitHub에 연결했습니다'); pullInbox(false); }
  };
  $('#gh-form', m).addEventListener('submit', go);
  m.querySelector('[data-m="go"]').onclick = go;
}

/* ---------- 이벤트 위임 ---------- */
document.addEventListener('click', e => {
  const t = e.target;
  if (menuEl && !menuEl.contains(t)) closeMenu();
  const act = t.closest('[data-act]');
  if (act) {
    const a = act.dataset.act;
    if (a === 'add-scene') return addScene(+act.dataset.actidx || 0);
    if (a === 'add-char') return addChar();
    if (a === 'export') return openExport();
    if (a === 'group-new') return editGroup(null);
    if (a === 'more') return openMenu(act, [['내보내기 · 불러오기', () => openExport()], ['GitHub 연결 설정', () => openGithub()], '-', ['엑셀 모드 (Ctrl+Shift+X)', () => toggleXL(true)]]);
    if (a === 'save') return flushSave();
    if (a === 'github') return openGithub();
    if (a === 'retry') return startSync();
    if (a === 'use-remote') return resolveConflict(true);
    if (a === 'use-local') return askConfirm('GitHub에 있는 다른 기기의 최신 저장본을 이 기기 내용으로 덮어씁니다. 이전 버전은 GitHub 기록에서 되살릴 수 있습니다.', '덮어쓰기', () => resolveConflict(false));
    if (a === 'idea-pull') return pullInbox(true);
    if (a.startsWith('idea-')) return ideaAct(a, act.dataset.id);
    if (a.startsWith('fact-')) return factAct(a, act.dataset.id);
    if (a === 'term-new') return newTerm();
    if (a === 'gloss-check') return glossCheck();
    if (a === 'fan-copy') { const t = postingText(); return navigator.clipboard.writeText(t).then(() => toast('게시용 정보를 복사했습니다'), () => toast('복사하지 못했습니다')); }
    if (a === 'toggle-side') { sideOpen = !sideOpen; $('.app').classList.toggle('side-hidden', !sideOpen); if (tab === 'plot') { const c = $('#chart'); if (c) c.innerHTML = tensionSVG(); } return; }
    if (a === 'new-work') return newWork(null);
    if (a === 'new-folder') return newFolder(null);
  }
  if (modalEl && modalEl.contains(t)) return;
  const tg = t.closest('[data-toggle]');
  if (tg) { const id = tg.dataset.toggle; openSet.has(id) ? openSet.delete(id) : openSet.add(id); saveUI(); renderTree(); return; }
  const mf = t.closest('[data-menu-folder]'); if (mf) return folderMenu(mf, mf.dataset.menuFolder);
  const mw = t.closest('[data-menu-work]'); if (mw) return workMenu(mw, mw.dataset.menuWork);
  const fr = t.closest('.trow.folder'); if (fr) { const id = fr.dataset.folder; openSet.has(id) ? openSet.delete(id) : openSet.add(id); saveUI(); renderTree(); return; }
  const wr = t.closest('.trow.work'); if (wr) return openWork(wr.dataset.work);
  const card = t.closest('.card'); if (card) return editScene(card.dataset.id);
  const sp = t.closest('[data-open-scene]'); if (sp) return editScene(sp.dataset.openScene);
  const ch = t.closest('[data-open-char]'); if (ch) return editChar(ch.dataset.openChar);
  const tm = t.closest('[data-open-term]'); if (tm) return editTerm(tm.dataset.openTerm, tm.dataset.scope === 'lib' ? 'lib' : 'work');
  const er = t.closest('[data-edit-rel]'); if (er) return editRel(er.dataset.editRel);
  const eg = t.closest('[data-edit-group]'); if (eg) return editGroup(eg.dataset.editGroup);
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-act-change]'); if (!el) return;
  if (el.dataset.actChange === 'struct') { S.story.structure = el.value; change(); renderMain(); }
  if (el.dataset.actChange === 'focus') { focusChar = el.value; renderMain(); }
});
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.shiftKey && (e.key === 'X' || e.key === 'x' || e.code === 'KeyX')) { e.preventDefault(); toggleXL(); return; }
  if (e.key === 'Escape' && menuEl) { closeMenu(); return; }
  if (e.key === 'Escape' && modalEl) { closeModal(); return; }
  if (e.key === 'Enter' && !modalEl && e.target.classList && e.target.classList.contains('trow')) { e.target.click(); return; }
  if (e.key === 'Enter' && !modalEl && e.target.classList && e.target.classList.contains('card')) editScene(e.target.dataset.id);
});

/* 드래그 앤 드롭 */
let dragId = null, dropLine = null, treeDrag = null;
function clearTreeDrop(){ document.querySelectorAll('.drop-into').forEach(x => x.classList.remove('drop-into')); const t = $('#tree'); if (t) t.classList.remove('drop-root'); }
function clearDrop(){ if (dropLine) dropLine.remove(); dropLine = null; document.querySelectorAll('.col.over').forEach(c => c.classList.remove('over')); }
document.addEventListener('dragstart', e => {
  const row = e.target.closest && e.target.closest('.trow');
  if (row) {
    treeDrag = row.dataset.folder ? {kind: 'folder', id: row.dataset.folder} : {kind: 'work', id: row.dataset.work};
    row.classList.add('dragging');
    try { e.dataTransfer.setData('text/plain', treeDrag.id); e.dataTransfer.effectAllowed = 'move'; } catch(_) {}
    return;
  }
  const card = e.target.closest && e.target.closest('.card'); if (!card) return;
  dragId = card.dataset.id; card.classList.add('dragging');
  try { e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move'; } catch(_) {}
});
document.addEventListener('dragend', () => { treeDrag = null; clearTreeDrop(); document.querySelectorAll('.trow.dragging,.card.dragging').forEach(c => c.classList.remove('dragging')); clearDrop(); dragId = null; });
function dropTarget(col, y){
  const cards = [...col.querySelectorAll('.card')].filter(c => c.dataset.id !== dragId);
  return cards.find(c => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; }) || null;
}
function treeTarget(t){
  const tree = t.closest && t.closest('#tree'); if (!tree) return undefined;
  const row = t.closest('.trow.folder');
  if (row) { const fid = row.dataset.folder; if (treeDrag.kind === 'folder' && (fid === treeDrag.id || descendants(treeDrag.id).has(fid))) return undefined; return {el: row, fid}; }
  const wrow = t.closest('.trow.work');
  if (wrow) { const w = LIB.stories.find(x => x.id === wrow.dataset.work); const fid = w.folder || null;
    if (!fid) return {el: tree, fid: null};
    if (treeDrag.kind === 'folder' && (fid === treeDrag.id || descendants(treeDrag.id).has(fid))) return undefined;
    return {el: document.querySelector(`.trow.folder[data-folder="${fid}"]`), fid}; }
  return {el: tree, fid: null};
}
document.addEventListener('dragover', e => {
  if (treeDrag) {
    const tg = treeTarget(e.target); clearTreeDrop(); if (!tg) return;
    e.preventDefault();
    if (tg.el) tg.el.classList.add(tg.fid ? 'drop-into' : 'drop-root');
    return;
  }
  if (!dragId) return; const col = e.target.closest && e.target.closest('.col'); if (!col) return;
  e.preventDefault();
  document.querySelectorAll('.col.over').forEach(c => { if (c !== col) c.classList.remove('over'); });
  col.classList.add('over');
  const before = dropTarget(col, e.clientY);
  if (!dropLine) { dropLine = document.createElement('div'); dropLine.className = 'drop-line'; }
  col.insertBefore(dropLine, before || col.querySelector('.add-in-col'));
});
document.addEventListener('drop', e => {
  if (treeDrag) {
    const tg = treeTarget(e.target), d = treeDrag; treeDrag = null; clearTreeDrop(); if (!tg) return;
    e.preventDefault(); moveItem(d.kind, d.id, tg.fid); return;
  }
  if (!dragId) return; const col = e.target.closest && e.target.closest('.col'); if (!col) return;
  e.preventDefault();
  const before = dropTarget(col, e.clientY);
  const id = dragId; dragId = null; clearDrop();
  moveScene(id, +col.dataset.col, before ? before.dataset.id : null);
});
let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (tab === 'plot' && !modalEl) { const c = $('#chart'); if (c) c.innerHTML = tensionSVG(); } if (tab === 'relations') drawRelMap(); }, 200); });

saveUI();
bindXL();
renderShell();
startSync();
})();

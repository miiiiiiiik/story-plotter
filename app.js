
(function(){
"use strict";
const KEY = 'story-plotter-lib-v2', OLDKEY = 'story-plotter-draft-v1', OPENKEY = 'story-plotter-open', CURKEY = 'story-plotter-current';
const STRUCTS = {
  three:{name:'3막 구조', acts:[['1막 · 설정','일상 세계, 발단 사건, 첫 번째 전환점'],['2막 전반 · 대립','새로운 상황, 시험과 동맹, 중간점'],['2막 후반 · 위기','압박이 커지고 모든 것을 잃는 순간'],['3막 · 해결','절정과 결말, 변화한 주인공']]},
  kishou:{name:'기승전결', acts:[['기','인물과 배경, 사건의 시작'],['승','사건이 전개되고 갈등이 쌓인다'],['전','예상을 뒤집는 전환'],['결','갈등의 매듭과 여운']]},
  freytag:{name:'5단계 (발단·전개·위기·절정·결말)', acts:[['발단','배경과 인물, 갈등의 씨앗'],['전개','갈등이 고조된다'],['위기','되돌릴 수 없는 선택'],['절정','갈등의 정점'],['결말','해소와 새로운 균형']]},
  hero:{name:'영웅의 여정', acts:[['출발','일상 세계, 모험의 부름, 거부, 조력자와의 만남'],['입문','첫 관문, 시험과 동료, 동굴 접근, 시련'],['귀환','보상, 귀환의 길, 부활, 변화를 안고 돌아옴']]}
};
// 막 색은 테마(밝은 화면/어두운 화면)에 따라 명도만 바뀌고 계열은 같다. 실제 색은 style.css의 --act1~5
const ACT_HUES = ['var(--act1)','var(--act2)','var(--act3)','var(--act4)','var(--act5)'];
const ROLES = ['주인공','조력자','적대자','조연','멘토','기타'];
const STATUS = {idea:'아이디어', draft:'초안', done:'완성'};
const KINDS = {original:'오리지널', fan:'2차 창작'};
const ORIGINS = {canon:'원작 인물', oc:'오리지널 인물'};
const FACTS = {canon:'공식', fanon:'날조'};
const CATS = ['지명','용어','능력·마법','사물','단체','호칭','기타'];
const REL = {ally:['우호','#2b8a64'], enemy:['적대','#c8463a'], love:['애정','#c9497f'], family:['가족','#b7801a'], complex:['복잡','#7d55c7'], other:['기타','#6b7180']};
const COLORS = ['#4f5bd5','#d0583c','#2e9a76','#c08a1e','#9b4fc4','#2b86c5','#c2457a','#5f6b7a'];

const $ = (s, el=document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = p => p + Math.random().toString(36).slice(2, 9);
const ageText = a => { a = String(a || '').trim(); return /^\d+$/.test(a) ? a + '세' : a; };   // "30"은 "30세", "30대"·"불명"은 그대로

const ICON_FOLDER = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 4.2c0-.7.6-1.2 1.2-1.2h3.4l1.5 1.6h5.7c.7 0 1.2.5 1.2 1.2v6.5c0 .7-.5 1.2-1.2 1.2H2.7c-.7 0-1.2-.5-1.2-1.2z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>';
const ICON_DOC = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.8h5.2L12.5 5v8.7c0 .3-.2.5-.5.5H4c-.3 0-.5-.2-.5-.5V2.3c0-.3.2-.5.5-.5z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M9 1.9V5h3.4M5.6 8h4.8M5.6 10.4h4.8" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>';
const ICON_SIDE = '<svg viewBox="0 0 18 18" aria-hidden="true"><rect x="1.8" y="2.8" width="14.4" height="12.4" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6.8 3v12" stroke="currentColor" stroke-width="1.4"/></svg>';

function blankWork(title, folder){
  return {id: uid('w'), folder: folder || null, updatedAt: Date.now(),
    story:{title: title || '새 작품', logline:'', genre:'', theme:'', synopsis:'', structure:'three', kind:'original'}, characters:[], scenes:[], relations:[], facts:[], glossary:[]};
}
/* ---------- 데이터 검증 ----------
   GitHub에서 받은 데이터, 백업에서 불러온 데이터는 모두 여기를 거친다.
   id·색·상태처럼 화면 속성에 그대로 들어가는 값은 형식을 엄격히 검사하고, 글은 길이만 제한한다. */
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/, COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
const okId = v => typeof v === 'string' && ID_RE.test(v);
const str = (v, max) => (typeof v === 'string' ? v : (v == null ? '' : String(v))).slice(0, max || 20000);
const num = (v, lo, hi, def) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : def; };
function keepText(src, dst, known){   // 모르는 글 필드도 버리지 않되, 글자로만 보관한다
  Object.keys(src || {}).forEach(k => { if (!(k in dst) && !known.includes(k) && /^[a-z]{1,20}$/i.test(k) && typeof src[k] === 'string') dst[k] = str(src[k]); });
  return dst;
}
function normGloss(arr){   // 단어장: 작품별·공통 모두 같은 형식
  const seen = new Set();
  return (Array.isArray(arr) ? arr : []).filter(t => t && okId(t.id) && !seen.has(t.id) && seen.add(t.id))
    .map(t => ({id: t.id, term: str(t.term, 100), cat: CATS.includes(t.cat) ? t.cat : '기타', desc: str(t.desc, 5000), avoid: str(t.avoid, 500)}));
}
function normalize(d){
  if (!d || typeof d !== 'object') return null;
  if (d.story && !d.stories) d = {updatedAt: d.updatedAt, folders: [], stories: [{id: uid('w'), folder: null, updatedAt: d.updatedAt, story: d.story, characters: d.characters, scenes: d.scenes, relations: d.relations}]};
  if (!Array.isArray(d.stories)) return null;
  const folders = [], fseen = new Set();
  (Array.isArray(d.folders) ? d.folders : []).forEach(f => {
    if (!f || !okId(f.id) || fseen.has(f.id)) return; fseen.add(f.id);
    folders.push({id: f.id, name: str(f.name, 200) || '폴더', parent: okId(f.parent) ? f.parent : null});
  });
  folders.forEach(f => { if (!fseen.has(f.parent) || f.parent === f.id) f.parent = null; });
  folders.forEach(f => {   // 서로를 부모로 가리키는 고리는 끊는다
    let p = f.parent, n = 0;
    while (p && n <= folders.length) { const q = folders.find(x => x.id === p); p = q ? q.parent : null; n++; }
    if (n > folders.length) f.parent = null;
  });
  const wseen = new Set();
  const stories = d.stories.filter(w => w && typeof w === 'object').map(w => {
    const st = w.story || {};
    const cs = new Set();
    const characters = (Array.isArray(w.characters) ? w.characters : []).filter(c => c && okId(c.id) && !cs.has(c.id) && cs.add(c.id)).map(c => keepText(c, {
      id: c.id, name: str(c.name, 200), role: str(c.role, 50), age: str(c.age, 50), color: COLOR_RE.test(c.color) ? c.color : COLORS[0],
      summary: str(c.summary), look: str(c.look), personality: str(c.personality), want: str(c.want), need: str(c.need), fear: str(c.fear), arc: str(c.arc), notes: str(c.notes),
      origin: ORIGINS[c.origin] ? c.origin : '', canon: str(c.canon), interp: str(c.interp)}, []));
    const ss = new Set();
    const scenes = (Array.isArray(w.scenes) ? w.scenes : []).filter(s => s && okId(s.id) && !ss.has(s.id) && ss.add(s.id)).map(s => keepText(s, {
      id: s.id, act: num(s.act, 0, 9, 0), title: str(s.title, 300), summary: str(s.summary),
      chars: (Array.isArray(s.chars) ? s.chars : []).filter(x => cs.has(x)), pov: cs.has(s.pov) ? s.pov : '',
      tension: num(s.tension, 1, 5, 2), status: STATUS[s.status] ? s.status : 'idea', notes: str(s.notes)}, []));
    const rs = new Set();
    const relations = (Array.isArray(w.relations) ? w.relations : []).filter(r => r && okId(r.id) && !rs.has(r.id) && rs.add(r.id) && cs.has(r.a) && cs.has(r.b))
      .map(r => ({id: r.id, a: r.a, b: r.b, type: REL[r.type] ? r.type : 'other', label: str(r.label, 200)}));
    const ks = new Set();   // 2차 창작: 공식/날조 설정 목록
    const facts = (Array.isArray(w.facts) ? w.facts : []).filter(f => f && okId(f.id) && !ks.has(f.id) && ks.add(f.id))
      .map(f => ({id: f.id, kind: FACTS[f.kind] ? f.kind : 'canon', text: str(f.text), src: str(f.src, 300)}));
    let id = okId(w.id) ? w.id : uid('w'); while (wseen.has(id)) id = uid('w'); wseen.add(id);
    return {id, folder: fseen.has(w.folder) ? w.folder : null, updatedAt: num(w.updatedAt, 0, 1e14, 0),
      story: keepText(st, {title: str(st.title, 300), logline: str(st.logline), genre: str(st.genre, 200), theme: str(st.theme), synopsis: str(st.synopsis, 200000), structure: STRUCTS[st.structure] ? st.structure : 'three',
        kind: KINDS[st.kind] ? st.kind : 'original', fandom: str(st.fandom, 300), medium: str(st.medium, 100), source: str(st.source, 1000), canonWorld: str(st.canonWorld, 100000),
        au: str(st.au, 300), timing: str(st.timing, 1000), divergence: str(st.divergence), pairing: str(st.pairing, 500), tags: str(st.tags, 2000), warnings: str(st.warnings)}, []),
      characters, scenes, relations, facts, glossary: normGloss(w.glossary)};
  });
  const iseen = new Set();
  const inbox = (Array.isArray(d.inbox) ? d.inbox : []).filter(i => i && okId(i.id) && !iseen.has(i.id) && iseen.add(i.id))
    .map(i => ({id: i.id, issue: Number.isInteger(i.issue) ? i.issue : null, text: str(i.text), at: num(i.at, 0, 1e14, 0)}));
  const seenIssues = (Array.isArray(d.seenIssues) ? d.seenIssues : []).filter(Number.isInteger).slice(-1000);
  return {version: 3, updatedAt: num(d.updatedAt, 0, 1e14, 0), folders, stories, inbox, seenIssues, glossary: normGloss(d.glossary)};
}
function readLS(k){ try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch(e) { return null; } }
function writeLS(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch(e) { return false; } }

const SYNCKEY = 'story-plotter-sync', GHKEY = 'story-plotter-github', BACKUPKEY = 'story-plotter-local-backup';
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
let sideOpen = window.innerWidth > 900;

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
  if (window.innerWidth <= 900) sideOpen = false;
  renderShell();
}
function newWork(fid){
  const w = blankWork('', fid); w.story.title = '';
  LIB.stories.push(w); S = w; revealFolder(fid); change(); saveUI();
  tab = 'overview'; if (window.innerWidth <= 900) sideOpen = false;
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

/* ---------- shell ---------- */
const root = $('#root');
function renderShell(){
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
        <button class="side-toggle" data-act="toggle-side" aria-label="서재 열고 닫기" title="서재 열고 닫기">${ICON_SIDE}</button>
        <div class="titlebox"><span class="crumbs" id="crumbs"></span>
          <input class="story-title" id="story-title" aria-label="작품 제목" placeholder="작품 제목" value="${esc(S.story.title)}"></div>
        <nav class="tabs" aria-label="화면">
          ${tabList().map(([k,l]) => `<button data-tab="${k}"${tab===k?' aria-current="page"':''}>${l}${k==='inbox'?'<span class="count" id="inbox-n"></span>':''}</button>`).join('')}
        </nav>
        <div class="top-right">
          <span id="status"></span>
          <span id="save-slot"></span>
          <button class="btn" data-act="export">내보내기 · 불러오기</button>
          <button class="btn" data-act="github" title="GitHub 연결 설정">GitHub</button>
        </div>
      </header>
      <div id="notice-slot"></div>
      <main id="main"></main>
    </div>
  </div>`;
  $('#story-title').addEventListener('input', e => {
    S.story.title = e.target.value; change();
    const row = document.querySelector(`.trow.work[data-work="${S.id}"] .tname`); if (row) row.textContent = S.story.title || '제목 없음';
  });
  root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
    tab = b.dataset.tab;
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
}

/* ---- 플롯 보드 ---- */
function viewPlot(){
  const no = sceneNo(), A = acts();
  const opts = Object.entries(STRUCTS).map(([k,v]) => `<option value="${k}"${S.story.structure===k?' selected':''}>${esc(v.name)}</option>`).join('');
  const copts = `<option value="">전체</option>` + S.characters.map(c => `<option value="${c.id}"${focusChar===c.id?' selected':''}>${esc(c.name)}</option>`).join('');
  const cols = A.map(([name, hint], i) => {
    const list = S.scenes.filter(s => actOf(s) === i);
    return `<section class="col" data-col="${i}" style="--h:${hue(i)}">
      <div class="col-head"><div class="name">${esc(name)}<span>${list.length}개 장면</span></div><div class="hint">${esc(hint)}</div></div>
      ${list.map(s => cardHTML(s, no[s.id])).join('')}
      <button class="add-in-col" data-act="add-scene" data-actidx="${i}">+ 장면 추가</button>
    </section>`;
  }).join('');
  return `
  <div class="toolbar">
    <span class="tb-pair"><label for="sel-struct">구조</label><select id="sel-struct" data-act-change="struct">${opts}</select></span>
    <span class="tb-pair"><label for="sel-focus">인물 강조</label><select id="sel-focus" data-act-change="focus">${copts}</select></span>
    <span class="spacer"></span>
    <div class="legend"><span style="--c:var(--surface)">아이디어</span><span style="--c:var(--warn)">초안</span><span style="--c:var(--good)">완성</span></div>
    <button class="btn primary" data-act="add-scene" data-actidx="0">+ 새 장면</button>
  </div>
  <div class="panel chart-wrap" id="chart">${tensionSVG()}</div>
  <div class="board" id="board">${cols}</div>`;
}
function cardHTML(s, n){
  const dim = focusChar && !(s.chars || []).includes(focusChar) && s.pov !== focusChar;
  const t = s.tension || 0;
  const people = (s.chars || []).map(id => chipHTML(id, id === s.pov)).join('');
  return `<article class="card${dim?' dim':''}" draggable="true" tabindex="0" data-id="${s.id}" data-status="${esc(s.status||'idea')}" aria-label="장면 ${n}: ${esc(s.title)}">
    <div class="row1"><span class="no">#${n}</span><span class="t">${esc(s.title || '제목 없는 장면')}</span></div>
    ${s.summary ? `<div class="sum">${esc(s.summary)}</div>` : ''}
    ${people ? `<div class="dots">${people}</div>` : ''}
    <div class="meta"><span class="pips" title="긴장도 ${t}/5">${[1,2,3,4,5].map(k => `<b class="${k<=t?'on':''}"></b>`).join('')}</span><span class="small muted">${STATUS[s.status]||'아이디어'}</span></div>
  </article>`;
}
function tensionSVG(){
  const ord = ordered();
  if (!ord.length) return `<div class="muted small">장면을 추가하면 긴장도 곡선이 그려집니다.</div>`;
  const avail = Math.max(560, (main()?.clientWidth || 900) - 82);
  const W = Math.max(avail, ord.length * 56), H = 178, pl = 36, pr = 28, pt = 34, pb = 26;
  const x = i => ord.length === 1 ? (pl + W - pr) / 2 : pl + i * (W - pl - pr) / (ord.length - 1);
  const y = t => pt + (5 - (t || 1)) * (H - pt - pb) / 4;
  let g = '';
  for (let t = 1; t <= 5; t++) g += `<line x1="${pl}" x2="${W-pr}" y1="${y(t)}" y2="${y(t)}" style="stroke:var(--line)" stroke-width="1"/><text x="${pl-10}" y="${y(t)+4}" text-anchor="end">${t}</text>`;
  // 막 경계
  let labels = '', bands = '';
  const starts = [];
  ord.forEach((s, i) => { if (!i || actOf(s) !== actOf(ord[i-1])) starts.push(i); });
  starts.forEach((i, k) => {
    const a = actOf(ord[i]), j = (starts[k+1] ?? ord.length) - 1;
    const x0 = i === 0 ? pl : (x(i-1) + x(i)) / 2, x1 = j === ord.length - 1 ? W - pr : (x(j) + x(j+1)) / 2;
    bands += `<rect x="${x0}" y="${pt-18}" width="${Math.max(0, x1 - x0)}" height="${H-pb-pt+18}" style="fill:${hue(a)}" fill-opacity=".09"/><rect x="${x0}" y="${pt-18}" width="${Math.max(0, x1 - x0)}" height="3" style="fill:${hue(a)}"/>`;
    labels += `<text x="${x0 + 6}" y="${pt-4}" style="fill:${hue(a)};font-weight:700">${esc(acts()[a][0])}</text>`;
  });
  const pts = ord.map((s, i) => [x(i), y(s.tension)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const area = line + ` L${pts[pts.length-1][0].toFixed(1)} ${H-pb} L${pts[0][0].toFixed(1)} ${H-pb} Z`;
  const dots = ord.map((s, i) => {
    const hl = focusChar && ((s.chars||[]).includes(focusChar) || s.pov === focusChar);
    const c = hl ? charById(focusChar).color : hue(actOf(s));
    const dim = focusChar && !hl;
    return `<g class="pt" data-open-scene="${s.id}" opacity="${dim ? .35 : 1}"><title>#${i+1} ${esc(s.title)} · 긴장도 ${s.tension||1}</title>
      <circle cx="${x(i)}" cy="${y(s.tension)}" r="12" fill="transparent"/>
      <circle cx="${x(i)}" cy="${y(s.tension)}" r="${hl?6.5:5}" style="fill:${hl ? esc(c) : 'var(--surface)'};stroke:${esc(c)}" stroke-width="2.5"/>
      <text x="${x(i)}" y="${H-8}" text-anchor="middle">${i+1}</text></g>`;
  }).join('');
  return `<div class="chart-head"><h2 class="sec" style="margin:0;padding:0;border:0">긴장도 곡선</h2><span class="small muted">점을 누르면 장면이 열립니다</span></div>
  <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="장면별 긴장도 곡선">
    ${bands}${g}${labels}
    <path d="${area}" style="fill:var(--muted)" fill-opacity=".08"/>
    <path d="${line}" fill="none" style="stroke:var(--muted)" stroke-width="2" stroke-linejoin="round"/>
    ${dots}
  </svg>`;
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

/* ---- 관계도 ---- */
function viewRelations(){
  const cs = S.characters;
  const copt = sel => cs.map(c => `<option value="${c.id}"${sel===c.id?' selected':''}>${esc(c.name)}</option>`).join('');
  const rows = S.relations.map(r => {
    const a = charById(r.a), b = charById(r.b); if (!a || !b) return '';
    const [tl, tc] = REL[r.type] || REL.other;
    return `<div class="rel-row"><span class="rel-type" style="--c:${tc}">${tl}</span><b>${esc(a.name)}</b><span class="muted">↔</span><b>${esc(b.name)}</b><span class="muted small">${esc(r.label)}</span><span class="spacer"></span><button class="btn ghost" data-del-rel="${r.id}" aria-label="관계 삭제">삭제</button></div>`;
  }).join('');
  return `<div class="rel-layout">
    <div class="panel rel-map">${relSVG()}</div>
    <div class="panel">
      <h2 class="sec">관계 추가</h2>
      ${cs.length < 2 ? `<p class="muted small">인물이 두 명 이상 있어야 관계를 만들 수 있습니다.</p>` : `
      <form class="rel-form" id="rel-form">
        <select id="rel-a" aria-label="인물 1">${copt(cs[0]?.id)}</select>
        <select id="rel-b" aria-label="인물 2">${copt(cs[1]?.id)}</select>
        <select id="rel-type" aria-label="관계 종류">${Object.entries(REL).map(([k,[l]]) => `<option value="${k}">${l}</option>`).join('')}</select>
        <input id="rel-label" placeholder="설명 (예: 숨겨진 남매)" aria-label="관계 설명">
        <button class="btn primary full" type="submit">관계 추가</button>
      </form>`}
      <div class="rel-list">${rows || '<p class="muted small">아직 관계가 없습니다.</p>'}</div>
    </div>
  </div>`;
}
function relSVG(){
  const cs = S.characters, n = cs.length;
  if (!n) return `<p class="muted">인물을 추가하면 관계도가 그려집니다.</p>`;
  const W = 620, H = 480, cx = W/2, cy = H/2 - 6, R = n === 1 ? 0 : Math.min(W, H)/2 - 70;
  const pos = {};
  cs.forEach((c, i) => { const a = -Math.PI/2 + i * 2 * Math.PI / n; pos[c.id] = [cx + R*Math.cos(a), cy + R*Math.sin(a)]; });
  let edges = '', labels = '';
  S.relations.forEach(r => {
    const p = pos[r.a], q = pos[r.b]; if (!p || !q) return;
    const [tl, tc] = REL[r.type] || REL.other;
    edges += `<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" stroke="${tc}" stroke-width="2.5" stroke-opacity=".75"${r.type==='complex'?' stroke-dasharray="6 5"':''}/>`;
    const mx = (p[0]+q[0])/2, my = (p[1]+q[1])/2, txt = r.label || tl, w = Math.min(160, txt.length * 12 + 16);
    labels += `<g><rect x="${mx-w/2}" y="${my-11}" width="${w}" height="22" rx="11" style="fill:var(--surface)" stroke="${tc}" stroke-width="1.2"/><text x="${mx}" y="${my+4}" text-anchor="middle" font-size="12" style="fill:var(--ink)">${esc(txt.length > 12 ? txt.slice(0,11)+'…' : txt)}</text></g>`;
  });
  const nodes = cs.map(c => { const [x, y] = pos[c.id];
    return `<g data-open-char="${c.id}" style="cursor:pointer"><title>${esc(c.name)} · ${esc(c.role)}</title>
      <circle cx="${x}" cy="${y}" r="27" fill="${esc(c.color)}" style="stroke:var(--surface)" stroke-width="3"/>
      <text x="${x}" y="${y+6}" text-anchor="middle" font-size="17" font-weight="700" fill="#fff">${esc((c.name||'?').slice(0,1))}</text>
      <text x="${x}" y="${y+46}" text-anchor="middle" font-size="13" font-weight="600" style="fill:var(--ink)">${esc(c.name)}</text>
      <text x="${x}" y="${y+62}" text-anchor="middle" font-size="11" style="fill:var(--muted)">${esc(c.role)}</text></g>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="인물 관계도">${edges}${labels}${nodes}</svg>
  <div class="legend" style="justify-content:center">${Object.values(REL).map(([l,c]) => `<span style="--c:${c}">${l}</span>`).join('')}</div>`;
}
function bindRelations(){
  const f = $('#rel-form'); if (!f) return;
  f.addEventListener('submit', e => {
    e.preventDefault();
    const a = $('#rel-a').value, b = $('#rel-b').value;
    if (a === b) { toast('서로 다른 두 인물을 골라 주세요'); return; }
    S.relations.push({id: uid('r'), a, b, type: $('#rel-type').value, label: $('#rel-label').value.trim()});
    change(); renderMain();
  });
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

function editScene(id){
  const s = S.scenes.find(x => x.id === id); if (!s) return;
  const no = sceneNo()[s.id];
  const m = openModal(`
    <div class="modal-head"><span class="badge" id="m-no">#${no}</span><input class="title-input" data-f="title" value="${esc(s.title)}" placeholder="장면 제목" aria-label="장면 제목" autofocus><button class="x" data-m="close" aria-label="닫기">×</button></div>
    <div class="modal-body"><div class="form">
      <label class="field">막<select data-f="act" data-num="1" id="m-act">${acts().map((a, i) => `<option value="${i}"${actOf(s)===i?' selected':''}>${esc(a[0])}</option>`).join('')}</select></label>
      <label class="field">시점 인물<select data-f="pov"><option value="">없음</option>${S.characters.map(c => `<option value="${c.id}"${s.pov===c.id?' selected':''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field">상태<select data-f="status">${Object.entries(STATUS).map(([k,l]) => `<option value="${k}"${(s.status||'idea')===k?' selected':''}>${l}</option>`).join('')}</select></label>
      <label class="field full">무슨 일이 일어나나요<textarea data-f="summary" rows="5" placeholder="이 장면에서 일어나는 일, 바뀌는 것">${esc(s.summary)}</textarea></label>
      <div class="field full">등장인물<div class="toggles">${S.characters.length ? S.characters.map(c => `<button type="button" class="toggle" style="--c:${esc(c.color)}" data-char="${c.id}" aria-pressed="${(s.chars||[]).includes(c.id)}"><i></i>${esc(c.name)}</button>`).join('') : '<span class="help">등장인물 탭에서 인물을 먼저 추가하세요.</span>'}</div></div>
      <div class="field full">긴장도<div class="tension-pick">${[1,2,3,4,5].map(k => `<button type="button" data-ten="${k}" aria-pressed="${(s.tension||1)===k}">${k}</button>`).join('')}</div><span class="help">1 잔잔함 · 3 갈등 · 5 절정</span></div>
      <label class="field full">메모<textarea data-f="notes" rows="2" placeholder="복선, 대사 아이디어, 자료">${esc(s.notes)}</textarea></label>
    </div></div>
    <div class="modal-foot">
      <button class="btn danger" data-m="del">장면 삭제</button><span class="spacer"></span>
      <button class="btn" data-m="up">← 앞으로</button><button class="btn" data-m="down">뒤로 →</button>
      <button class="btn primary" data-m="close">완료</button>
    </div>`);
  bindFields(m, s, k => { if (k === 'act') { moveScene(s.id, s.act, null, true); refreshNo(); } });
  function refreshNo(){ $('#m-no', m).textContent = '#' + sceneNo()[s.id]; $('#m-act', m).value = actOf(s); }
  m.querySelectorAll('[data-char]').forEach(b => b.onclick = () => {
    s.chars = s.chars || []; const id = b.dataset.char, i = s.chars.indexOf(id);
    if (i >= 0) s.chars.splice(i, 1); else s.chars.push(id);
    b.setAttribute('aria-pressed', i < 0); change();
  });
  m.querySelectorAll('[data-ten]').forEach(b => b.onclick = () => {
    s.tension = +b.dataset.ten; m.querySelectorAll('[data-ten]').forEach(x => x.setAttribute('aria-pressed', x === b)); change();
  });
  m.querySelectorAll('[data-m="close"]').forEach(b => b.onclick = () => closeModal());
  m.querySelector('[data-m="del"]').onclick = () => askConfirm(`"${s.title || '제목 없는 장면'}" 장면을 삭제할까요?`, '삭제', () => { S.scenes = S.scenes.filter(x => x !== s); change(); });
  m.querySelector('[data-m="up"]').onclick = () => { step(s, -1); refreshNo(); };
  m.querySelector('[data-m="down"]').onclick = () => { step(s, 1); refreshNo(); };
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
    S.relations = S.relations.filter(r => r.a !== c.id && r.b !== c.id);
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
  if (S.relations.length) {
    L.push('', '[관계]');
    S.relations.forEach(r => { const a = charById(r.a), b = charById(r.b); if (a && b) L.push(`- ${a.name} ↔ ${b.name}: ${(REL[r.type]||REL.other)[0]}${r.label ? ' · ' + r.label : ''}`); });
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
      story: w.story || {title: '제목 없음', structure: 'three'}, characters: w.characters || [], scenes: w.scenes || [], relations: w.relations || [], facts: w.facts || [], glossary: w.glossary || []}));
    LIB.stories.push(...added); openSet.add(holder.id);
    if (added[0]) S = added[0];
    return `${added.length}편을 "불러온 서재" 폴더에 넣었습니다`;
  }
  if (d && d.story && Array.isArray(d.characters) && Array.isArray(d.scenes)) {   // 작품 하나
    const w = {id: uid('w'), folder: S.folder || null, updatedAt: Date.now(), story: d.story, characters: d.characters, scenes: d.scenes, relations: d.relations || [], facts: d.facts || [], glossary: d.glossary || []};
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
const API = 'https://api.github.com', DATA_PATH = 'library.json';
const validCfg = c => !!c && typeof c === 'object' && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(c.owner || '')
  && /^[A-Za-z0-9._-]{1,100}$/.test(c.repo || '') && /^[A-Za-z0-9_]{20,255}$/.test(c.token || '');
let gh = readLS(GHKEY); if (!validCfg(gh)) gh = null;
let sync = gh ? 'checking' : 'off';   // off | checking | ok | saving | offline | auth | conflict
let syncNote = '';
let saveTimer = null, saving = null, again = false, lastInbox = 0;

const repoPath = () => `/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}`;
async function ghFetch(path, opt){
  opt = opt || {};
  const headers = {'Accept': opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
    'Authorization': 'Bearer ' + (opt.token || gh.token), 'X-GitHub-Api-Version': '2022-11-28'};
  if (opt.body) headers['Content-Type'] = 'application/json';
  let r;
  try {
    r = await fetch(API + path, {method: opt.method || 'GET', headers, body: opt.body ? JSON.stringify(opt.body) : undefined,
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors'});
  } catch(e) { throw Object.assign(new Error('offline'), {kind: 'offline'}); }
  if (r.status === 401) throw Object.assign(new Error('auth'), {kind: 'auth'});
  if (r.status === 403 || r.status === 429) {
    const left = r.headers.get('x-ratelimit-remaining');
    throw Object.assign(new Error('forbidden'), {kind: left === '0' || r.status === 429 ? 'offline' : 'auth'});
  }
  return r;
}
function b64encode(s){
  const b = new TextEncoder().encode(s); let bin = '';
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(s){
  const bin = atob(String(s).replace(/\s/g, '')); const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(b);
}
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
window.addEventListener('beforeunload', e => { if (gh && dirty) { flushSave(); e.preventDefault(); e.returnValue = ''; } });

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
    const changedRepo = !gh || gh.owner !== next.owner || gh.repo !== next.repo;
    gh = next; writeLS(GHKEY, gh);
    if (changedRepo) {   // 다른 저장소로 처음 연결: GitHub에 데이터가 있으면 그것을 쓰고, 이 기기 내용은 임시 백업
      try {
        const {lib, sha} = await pullRemote();
        if (lib) { writeLS(BACKUPKEY, LIB); adopt(lib, sha); }
        else { meta.sha = null; dirty = true; }
      } catch(err) { closeModal(true); failed(err); return; }
    }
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
  const dr = t.closest('[data-del-rel]'); if (dr) { S.relations = S.relations.filter(r => r.id !== dr.dataset.delRel); change(); renderMain(); }
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-act-change]'); if (!el) return;
  if (el.dataset.actChange === 'struct') { S.story.structure = el.value; change(); renderMain(); }
  if (el.dataset.actChange === 'focus') { focusChar = el.value; renderMain(); }
});
document.addEventListener('keydown', e => {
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
let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (tab === 'plot' && !modalEl) { const c = $('#chart'); if (c) c.innerHTML = tensionSVG(); } }, 200); });

saveUI();
renderShell();
startSync();
})();

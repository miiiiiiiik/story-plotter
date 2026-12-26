/* 스토리 플로터 공통 코드: 플롯 화면(app.js)과 원고 화면(write.js)이 함께 쓴다.
   상수, 데이터 검증(normalize), 기기 저장, GitHub 통신. 화면 코드는 여기에 두지 않는다. */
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

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = p => p + Math.random().toString(36).slice(2, 9);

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
    // 조직: 인물을 묶어 관계도에서 한 덩어리로 가리킨다
    const gs = new Set();
    const groups = (Array.isArray(w.groups) ? w.groups : []).filter(g => g && okId(g.id) && !cs.has(g.id) && !gs.has(g.id) && gs.add(g.id))
      .map(g => ({id: g.id, name: str(g.name, 100), color: COLOR_RE.test(g.color) ? g.color : COLORS[7], members: [...new Set((Array.isArray(g.members) ? g.members : []).filter(x => cs.has(x)))]}));
    // 관계: '누가(from) → 누구를(to) 어떻게 생각하는지'. 양쪽 모두 여러 인물·조직 가능, both면 서로. 예전 {a, b}는 서로 관계로 옮긴다
    const who = v => (Array.isArray(v) ? v : []).filter(x => cs.has(x) || gs.has(x));
    const rs = new Set();
    const relations = (Array.isArray(w.relations) ? w.relations : []).filter(r => r && okId(r.id) && !rs.has(r.id) && rs.add(r.id)).map(r => {
      const old = !Array.isArray(r.from) && !Array.isArray(r.to);
      const from = [...new Set(old ? who([r.a]) : who(r.from))], to = [...new Set(old ? who([r.b]) : who(r.to))];
      return {id: r.id, from, to, both: old ? true : !!r.both, type: REL[r.type] ? r.type : 'other', label: str(r.label, 500)};
    }).filter(r => r.from.length && r.to.length && !(r.from.length === 1 && r.to.length === 1 && r.from[0] === r.to[0]));
    const ks = new Set();   // 2차 창작: 공식/날조 설정 목록
    const facts = (Array.isArray(w.facts) ? w.facts : []).filter(f => f && okId(f.id) && !ks.has(f.id) && ks.add(f.id))
      .map(f => ({id: f.id, kind: FACTS[f.kind] ? f.kind : 'canon', text: str(f.text), src: str(f.src, 300)}));
    let id = okId(w.id) ? w.id : uid('w'); while (wseen.has(id)) id = uid('w'); wseen.add(id);
    return {id, folder: fseen.has(w.folder) ? w.folder : null, updatedAt: num(w.updatedAt, 0, 1e14, 0),
      story: keepText(st, {title: str(st.title, 300), logline: str(st.logline), genre: str(st.genre, 200), theme: str(st.theme), synopsis: str(st.synopsis, 200000), structure: STRUCTS[st.structure] ? st.structure : 'three',
        kind: KINDS[st.kind] ? st.kind : 'original', fandom: str(st.fandom, 300), medium: str(st.medium, 100), source: str(st.source, 1000), canonWorld: str(st.canonWorld, 100000),
        au: str(st.au, 300), timing: str(st.timing, 1000), divergence: str(st.divergence), pairing: str(st.pairing, 500), tags: str(st.tags, 2000), warnings: str(st.warnings)}, []),
      characters, scenes, relations, groups, facts, glossary: normGloss(w.glossary)};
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

const API = 'https://api.github.com', DATA_PATH = 'library.json';
const repoPathOf = c => `/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`;
const validCfg = c => !!c && typeof c === 'object' && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(c.owner || '')
  && /^[A-Za-z0-9._-]{1,100}$/.test(c.repo || '') && /^[A-Za-z0-9_]{20,255}$/.test(c.token || '');
async function ghRequest(cfg, path, opt){   // cfg: {owner, repo, token}
  opt = opt || {};
  const headers = {'Accept': opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
    'Authorization': 'Bearer ' + (opt.token || (cfg && cfg.token)), 'X-GitHub-Api-Version': '2022-11-28'};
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
function b64decode(s){  const bin = atob(String(s).replace(/\s/g, '')); const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(b);
}

window.SPCore = Object.freeze({KEY, OLDKEY, OPENKEY, CURKEY, STRUCTS, ACT_HUES, ROLES, STATUS, KINDS, ORIGINS, FACTS, CATS, REL, COLORS,
  esc, uid, ID_RE, COLOR_RE, okId, str, num, keepText, normGloss, normalize, readLS, writeLS,
  SYNCKEY, GHKEY, BACKUPKEY, API, DATA_PATH, validCfg, repoPathOf, ghRequest, b64encode, b64decode});
})();

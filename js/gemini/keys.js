// API KEY 與用量紀錄：只存在本機（localStorage＋IndexedDB 雙重保存），不寫入程式、不上傳 GitHub
const STORE='faceMorph.gemini.v1', DB='faceMorphKeys';
let memory=null;
const blank=()=>({keys:[],active:0,model:'gemini-4-hydrogen',auto:true,limits:{},usage:{}});

function idb(mode,fn){
  return new Promise((ok,bad)=>{
    const open=indexedDB.open(DB,1);
    open.onupgradeneeded=()=>open.result.createObjectStore('kv');
    open.onerror=()=>bad(open.error);
    open.onsuccess=()=>{const db=open.result, tx=db.transaction('kv',mode), req=fn(tx.objectStore('kv'));
      tx.oncomplete=()=>{db.close();ok(req.result);};tx.onerror=tx.onabort=()=>{db.close();bad(tx.error);};};
  });
}
export function load(){
  if(memory) return memory;
  try{memory=JSON.parse(localStorage.getItem(STORE));}catch{/* 讀取失敗視為空白 */}
  memory??=blank();
  return memory;
}
// 啟動時呼叫：localStorage 被清掉時，從 IndexedDB 救回
export async function restore(){
  if(load().keys.length) return;
  try{const saved=await idb('readonly',s=>s.get(STORE));if(saved?.keys?.length){Object.assign(memory,saved);persist();}}catch{/* 無法使用 IndexedDB */}
}
// 回傳是否「確實」寫入成功（寫完再讀回比對）
export function persist(){
  const text=JSON.stringify(memory);let ok=false;
  try{localStorage.setItem(STORE,text);ok=localStorage.getItem(STORE)===text;}catch{/* 無痕模式 */}
  idb('readwrite',s=>s.put(JSON.parse(text),STORE)).catch(()=>{});
  return ok;
}
// 免費額度以美國太平洋時間午夜重置
export const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles'}).format(new Date());
export const mask=k=>`${k.slice(0,4)}…${k.slice(-4)}`;

export function addKey(name,value){
  const d=load(), v=value.trim();
  if(!/^[\w.\-]{20,200}$/.test(v)) throw new Error('KEY 格式不正確，請完整複製');
  if(d.keys.some(k=>k.value===v)) throw new Error('這把 KEY 已經加過了');
  d.keys.push({id:Date.now().toString(36),name:name.trim().slice(0,20)||`KEY ${d.keys.length+1}`,value:v});
  d.active=d.keys.length-1;
  navigator.storage?.persist?.().catch(()=>{});      // 請瀏覽器不要自動清除
  return persist();
}
export function removeKey(index){
  const d=load(), [gone]=d.keys.splice(index,1);
  for(const u of Object.keys(d.usage)) if(gone&&u.startsWith(gone.id+'|')) delete d.usage[u];
  d.active=0; persist();
}
export function clearAll(){
  memory=blank();
  try{localStorage.removeItem(STORE);}catch{/* 忽略 */}
  idb('readwrite',s=>s.delete(STORE)).catch(()=>{});
}
export function usageOf(keyId,model){
  const d=load(), id=`${keyId}|${model}`;
  if(d.usage[id]?.day!==today()) d.usage[id]={day:today(),used:0,out:false};
  return d.usage[id];
}
// 回傳剩餘次數；不知道上限時回傳 null
export function remaining(keyId,model){
  const u=usageOf(keyId,model), limit=load().limits[model];
  if(u.out) return 0;
  return limit?Math.max(0,limit-u.used):null;
}

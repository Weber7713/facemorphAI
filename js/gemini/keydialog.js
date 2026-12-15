// API KEY 設定視窗：執行時由使用者輸入，只存在本機
import {MODELS} from './models.js';
import {load,persist,addKey,removeKey,clearAll,usageOf,remaining,mask} from './keys.js';
import {testKey} from './api.js';

export const el=(tag,props={},kids=[])=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;};
export const row=(label,...kids)=>el('div',{className:'row'},[el('b',{textContent:label}),...kids]);
export const button=(text,onclick,cls='')=>el('button',{type:'button',textContent:text,onclick,className:cls});

export function quotaText(){
  const d=load(), key=d.keys[d.active];
  if(!key) return '尚未輸入 API KEY：目前只使用內建功能。';
  const u=usageOf(key.id,d.model), left=remaining(key.id,d.model);
  if(u.out) return `「${key.name}」此模型今日額度已用完${d.auto?'，下次會自動換用其他模型或 KEY':''}。`;
  return left===null?`「${key.name}」今天本機已用 ${u.used} 次；剩餘量未知（請填每日上限）。`
    :`「${key.name}」估計剩餘 ${left} 次（今天本機已用 ${u.used} 次）。`;
}

let dialog, onChange=()=>{};
function render(note=''){
  const d=load(), status=el('p',{textContent:note});status.setAttribute('role','status');
  const say=t=>status.textContent=t;
  const nm=el('input',{type:'text',placeholder:'名稱（可空白）',maxLength:20});nm.setAttribute('aria-label','KEY 名稱');
  const kv=el('input',{type:'password',placeholder:'在此貼上 Gemini API KEY',autocomplete:'off',spellcheck:false});kv.setAttribute('aria-label','Gemini API KEY');
  const show=el('input',{type:'checkbox',onchange:()=>kv.type=show.checked?'text':'password'});
  const save=()=>{try{const ok=addKey(nm.value,kv.value);render(ok?'✅ 已儲存在這台裝置，下次開啟會自動帶入':'⚠️ 此瀏覽器不允許儲存（常見原因：私密瀏覽、LINE 等 App 內建瀏覽器、設定阻擋網站資料），關閉後需重新輸入');onChange();}catch(e){say(e.message);}};

  const pick=el('select');pick.setAttribute('aria-label','使用中的 KEY');
  d.keys.forEach((k,i)=>pick.append(el('option',{value:i,textContent:`${k.name}（${mask(k.value)}）`,selected:i===d.active})));
  pick.onchange=()=>{d.active=+pick.value;persist();render();onChange();};
  const model=el('select');model.setAttribute('aria-label','模型');
  for(const [id,label] of MODELS) model.append(el('option',{value:id,textContent:label,selected:id===d.model}));
  model.onchange=()=>{d.model=model.value;persist();render();onChange();};
  const limit=el('input',{type:'number',min:0,max:1000000,inputMode:'numeric',value:d.limits[d.model]||'',placeholder:'每日上限'});
  limit.setAttribute('aria-label','此模型每日上限次數');
  limit.onchange=()=>{const n=Math.floor(+limit.value);if(n>0)d.limits[d.model]=n;else delete d.limits[d.model];persist();render();onChange();};
  const auto=el('input',{type:'checkbox',checked:d.auto,onchange:()=>{d.auto=auto.checked;persist();}});

  dialog.replaceChildren(
    el('h2',{textContent:'Gemini API KEY 設定'}),
    el('p',{textContent:'KEY 只存在這台手機或電腦，不會寫進程式或上傳 GitHub。'}),
    row('新增 KEY（可加多把）',kv,el('label',{},[show,' 顯示輸入內容']),nm,button('儲存 KEY',save,'primary'),
      el('a',{href:'https://aistudio.google.com/apikey',target:'_blank',rel:'noopener noreferrer',textContent:'　還沒有 KEY？到 AI Studio 免費申請'})),
    ...(d.keys.length?[row(`使用中的 KEY（已存 ${d.keys.length} 把）`,pick,
      button('測試',async()=>{say('測試中…');try{const m=await testKey(d.keys[d.active].value);say(m.length?`KEY 可用，可看到的模型：${m.join('、')}`:'KEY 有效，但清單中沒有本程式支援的模型');}catch(e){say(e.message);}}),
      button('刪除',()=>{if(confirm('刪除這把 KEY？')){removeKey(d.active);render('已刪除');onChange();}}),
      button('清除全部',()=>{if(confirm('清除所有 KEY 與用量紀錄？')){clearAll();render('已清除');onChange();}}))]:[]),
    status,
    row('模型',model),
    row('每日上限（選填，用來估計剩餘次數）',limit,el('a',{href:'https://aistudio.google.com/rate-limit',target:'_blank',rel:'noopener noreferrer',textContent:'到 AI Studio 查額度'})),
    el('label',{},[auto,' 額度用完時自動換模型／下一把 KEY']),
    el('p',{textContent:quotaText()}),
    button('關閉',()=>dialog.close(),'primary'));
}
export function openKeyDialog(changed){
  onChange=changed||onChange;
  if(!dialog){dialog=el('dialog',{id:'keyDialog'});dialog.setAttribute('aria-label','API KEY 設定');document.body.append(dialog);}
  render();dialog.showModal();
}

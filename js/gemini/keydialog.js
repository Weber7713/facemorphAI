// API KEY 設定視窗：Gemini（本機儲存）與 NVIDIA NIM（後端記憶體 12 小時有效・45 RPM）
import {MODELS} from './models.js';
import {load,persist,addKey,removeKey,clearAll,usageOf,remaining,mask} from './keys.js';
import {testKey} from './api.js';
import {getNimQuota,nimStatusText,refreshNimStatus,saveNimKey,clearNimKey,testNimKey} from '../nim.js';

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
function render(note='',nimNote=''){
  const d=load(), status=el('p',{textContent:note});status.setAttribute('role','status');
  const say=t=>status.textContent=t;
  const nm=el('input',{type:'text',placeholder:'名稱（可空白）',maxLength:20});nm.setAttribute('aria-label','KEY 名稱');
  const kv=el('input',{type:'password',placeholder:'在此貼上 Gemini API KEY',autocomplete:'off',spellcheck:false});kv.setAttribute('aria-label','Gemini API KEY');
  const show=el('input',{type:'checkbox',onchange:()=>kv.type=show.checked?'text':'password'});
  const save=()=>{try{const ok=addKey(nm.value,kv.value);render(ok?'✅ 已儲存在這台裝置，下次開啟會自動帶入':'⚠️ 此瀏覽器不允許儲存（常見原因：私密瀏覽、LINE 等 App 內建瀏覽器、設定阻擋網站資料），關閉後需重新輸入',nimNote);onChange();}catch(e){say(e.message);}};

  const pick=el('select');pick.setAttribute('aria-label','使用中的 KEY');
  d.keys.forEach((k,i)=>pick.append(el('option',{value:i,textContent:`${k.name}（${mask(k.value)}）`,selected:i===d.active})));
  pick.onchange=()=>{d.active=+pick.value;persist();render('',nimNote);onChange();};
  const model=el('select');model.setAttribute('aria-label','模型');
  for(const [id,label] of MODELS) model.append(el('option',{value:id,textContent:label,selected:id===d.model}));
  model.onchange=()=>{d.model=model.value;persist();render('',nimNote);onChange();};
  const limit=el('input',{type:'number',min:0,max:1000000,inputMode:'numeric',value:d.limits[d.model]||'',placeholder:'每日上限'});
  limit.setAttribute('aria-label','此模型每日上限次數');
  limit.onchange=()=>{const n=Math.floor(+limit.value);if(n>0)d.limits[d.model]=n;else delete d.limits[d.model];persist();render('',nimNote);onChange();};
  const auto=el('input',{type:'checkbox',checked:d.auto,onchange:()=>{d.auto=auto.checked;persist();}});

  // NVIDIA NIM API KEY 設定（有效期限 12 小時・限制 45 RPM）
  const nimStatus=el('p',{textContent:nimNote||nimStatusText()});nimStatus.setAttribute('role','status');
  const nimInput=el('input',{type:'password',placeholder:'在此貼上 NVIDIA NIM API KEY (nvapi-...)',autocomplete:'off',spellcheck:false});
  nimInput.setAttribute('aria-label','NVIDIA NIM API KEY');
  const nimShow=el('input',{type:'checkbox',onchange:()=>nimInput.type=nimShow.checked?'text':'password'});
  const nimQ=getNimQuota();
  const saveNim=async()=>{
    try{
      nimStatus.textContent='儲存中…';
      await saveNimKey(nimInput.value);
      render(note,'✅ NVIDIA NIM KEY 已啟用（僅暫存伺服器記憶體，12 小時後自動失效，上限 45 RPM）');
      onChange();
    }catch(e){nimStatus.textContent=e.message;}
  };

  dialog.replaceChildren(
    el('h2',{textContent:'API KEY 設定'}),
    el('p',{textContent:'Gemini KEY 只存在這台手機或電腦；NVIDIA NIM KEY 僅暫存伺服器記憶體（12 小時有效，限 45 次/分）。'}),
    row('NVIDIA NIM API KEY（風格高畫質生成）',
      nimInput,el('label',{},[nimShow,' 顯示輸入內容']),
      button('啟用 NIM KEY (12h)',saveNim,'primary'),
      ...(nimQ.configured?[
        button('測試 NIM',async()=>{nimStatus.textContent='測試 NVIDIA NIM 連線中…';try{const r=await testNimKey();render(note,`✅ 連線正常（可用模型數：${r.modelCount}）｜${nimStatusText()}`);onChange();}catch(e){nimStatus.textContent=e.message;}}),
        button('清除 NIM',async()=>{await clearNimKey();render(note,'已清除本次工作的 NIM KEY');onChange();})
      ]:[]),
      el('a',{href:'https://build.nvidia.com/explore/discover',target:'_blank',rel:'noopener noreferrer',textContent:'　到 NVIDIA Build 申請 KEY'}),
      nimStatus),
    row('新增 Gemini KEY（可加多把）',kv,el('label',{},[show,' 顯示輸入內容']),nm,button('儲存 KEY',save,'primary'),
      el('a',{href:'https://aistudio.google.com/apikey',target:'_blank',rel:'noopener noreferrer',textContent:'　還沒有 KEY？到 AI Studio 免費申請'})),
    ...(d.keys.length?[row(`使用中的 Gemini KEY（已存 ${d.keys.length} 把）`,pick,
      button('測試',async()=>{say('測試中…');try{const m=await testKey(d.keys[d.active].value);say(m.length?`KEY 可用，可看到的模型：${m.join('、')}`:'KEY 有效，但清單中沒有本程式支援的模型');}catch(e){say(e.message);}}),
      button('刪除',()=>{if(confirm('刪除這把 KEY？')){removeKey(d.active);render('已刪除',nimNote);onChange();}}),
      button('清除全部',()=>{if(confirm('清除所有 KEY 與用量紀錄？')){clearAll();render('已清除',nimNote);onChange();}}))]:[]),
    status,
    row('Gemini 模型',model),
    row('Gemini 每日上限（選填，用來估計剩餘次數）',limit,el('a',{href:'https://aistudio.google.com/rate-limit',target:'_blank',rel:'noopener noreferrer',textContent:'到 AI Studio 查額度'})),
    el('label',{},[auto,' 額度用完時自動換模型／下一把 KEY']),
    el('p',{textContent:quotaText()}),
    button('關閉',()=>dialog.close(),'primary'));
}
export function openKeyDialog(changed,focusNim=false){
  onChange=changed||onChange;
  if(!dialog){dialog=el('dialog',{id:'keyDialog'});dialog.setAttribute('aria-label','API KEY 設定');document.body.append(dialog);}
  render();dialog.showModal();
  if(focusNim){
    const nimEl=dialog.querySelector('input[aria-label="NVIDIA NIM API KEY"]');
    nimEl?.focus();
  }
  refreshNimStatus().then(()=>{if(dialog?.open)render();});
}

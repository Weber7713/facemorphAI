// 呼叫 Gemini API：依序使用「目前 KEY＋所選模型」，額度用完才換下一個
import {MODELS} from './models.js';
import {load,persist,usageOf} from './keys.js';

const BASE='https://generativelanguage.googleapis.com/v1beta';
export class QuotaOut extends Error{}

// KEY 放在標頭而非網址，避免出現在紀錄中
async function request(url,key,body){
  const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),45000);
  try{
    const res=await fetch(url,{method:body?'POST':'GET',signal:ctl.signal,cache:'no-store',referrerPolicy:'no-referrer',
      headers:{'x-goog-api-key':key,...(body&&{'Content-Type':'application/json'})},body:body&&JSON.stringify(body)});
    return {status:res.status,data:await res.json().catch(()=>({}))};
  }catch(e){throw new Error(e.name==='AbortError'?'Gemini 回應逾時':'無法連線到 Gemini（請檢查網路）');}
  finally{clearTimeout(timer);}
}
// 測試 KEY（列出模型，不消耗生成額度），回傳此 KEY 看得到的可選模型
export async function testKey(key){
  const r=await request(`${BASE}/models?pageSize=1000`,key);
  if(r.status!==200) throw new Error(r.status===400||r.status===401||r.status===403?'KEY 無效或沒有權限':`測試失敗（${r.status}）`);
  const names=(r.data.models||[]).map(m=>m.name.replace('models/',''));
  return MODELS.filter(([id])=>names.includes(id)).map(([id])=>id);
}

// 嘗試順序：目前 KEY 的所選模型 → 同 KEY 其他模型 → 下一把 KEY
function plan(){
  const d=load();
  if(!d.keys.length) throw new Error('請先新增 Gemini API KEY');
  const models=[d.model,...MODELS.map(m=>m[0]).filter(m=>m!==d.model)];
  const keys=d.keys.map((_,i)=>(d.active+i)%d.keys.length);
  if(!d.auto) return [{k:d.active,model:d.model}];
  return keys.flatMap(k=>models.map(model=>({k,model})));
}

export async function generate(parts,schema){
  const d=load(), notes=[];
  for(const {k,model} of plan()){
    const key=d.keys[k], u=usageOf(key.id,model);
    if(u.out) continue;
    const r=await request(`${BASE}/models/${model}:generateContent`,key.value,
      {contents:[{role:'user',parts}],generationConfig:{responseMimeType:'application/json',responseSchema:schema}});
    if(r.status===200){
      u.used++; d.active=k; persist();
      const text=(r.data.candidates?.[0]?.content?.parts||[]).map(x=>x.thought?'':x.text||'').join('');
      try{return {json:JSON.parse(text),model,keyName:key.name};}
      catch{throw new Error('Gemini 沒有回傳可用的結果（可能被安全機制阻擋），請換一張圖或換個說法');}
    }
    if(r.status===429){
      // 從錯誤內容判斷是「每日」還是「每分鐘」限制
      const v=(r.data.error?.details||[]).flatMap(x=>x.violations||[]);
      const day=v.find(x=>/PerDay/i.test(x.quotaId||''));
      const zero=v.some(x=>x.quotaValue==='0');
      if(day||zero){u.out=true;if(+day?.quotaValue>0)d.limits[model]=+day.quotaValue;persist();notes.push(`${model} 今日額度用完`);}
      else notes.push(`${model} 短時間請求過多`);
      continue;
    }
    if(r.status===404){notes.push(`${model} 此 KEY 無法使用`);continue;}
    if(r.status>=500){notes.push(`${model} 伺服器忙碌`);continue;}
    if(r.status===401||r.status===403||/api key/i.test(r.data.error?.message||'')){notes.push(`「${key.name}」KEY 無效`);continue;}
    throw new Error(`Gemini 拒絕請求（${r.status}）：${(r.data.error?.message||'').slice(0,120)}`);
  }
  throw new QuotaOut(`目前沒有可用的 Gemini 額度${notes.length?'（'+[...new Set(notes)].slice(0,4).join('、')+'）':''}。仍可使用其他分頁的內建功能。`);
}

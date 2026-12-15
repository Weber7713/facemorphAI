// AI 寫實照片：依目前設定產生提示詞；可貼到 Gemini App，或用付費 KEY 直接生成
import {S,SHAPE_KEYS,PRESETS} from '../state.js';
import {HAIRS,BANGS} from '../hair.js';
import {GLASSES,EARRINGS,HEADWEAR} from '../accessories.js';
import {AVATARS} from '../avatar.js';
import {STYLES} from '../styles.js';
import {FACE_TYPES,EYE_TYPES,NOSE_TYPES,EAR_TYPES} from '../features.js';
import {BACKGROUNDS} from '../segfx.js';
import {load} from './keys.js';

export const IMAGE_MODELS=[['gemini-3.1-flash-image','Nano Banana 2'],['gemini-nano-banana-2.1','Nano Banana 2.1'],['gemini-3-pro-image','Nano Banana Pro（較精緻）']];
const BROW={flat:'韓系平眉',moon:'彎月眉',sword:'劍眉',willow:'柳葉眉',arch:'挑眉',none:'無眉毛'};
const LASH={natural:'自然款',long:'纖長款',doll:'娃娃款',wing:'眼尾加長款'};

export function buildPrompt(extra=''){
  const c=[];
  if(S.age) c.push(`把我的年齡變成約 ${S.age} 歲（皮膚紋理、皺紋、髮量與髮色要符合真實年齡特徵）`);
  if(S.gender!=='none') c.push(`呈現${S.gender==='male'?'男性':'女性'}風格`);
  if(S.preset!=='none') c.push(`臉型調整為「${PRESETS[S.preset][0]}」風格`);
  const shape=SHAPE_KEYS.filter(([k])=>Math.abs(S.shape[k]||0)>=20).map(([k,n])=>`${n}${S.shape[k]>0?'增加':'減少'}`);
  if(shape.length) c.push(`微調五官：${shape.join('、')}`);
  if(S.hair==='bald') c.push('剃成光頭');
  else if(HAIRS[S.hair]) c.push(`髮型換成${HAIRS[S.hair].n}${S.bangs!=='none'?'，'+BANGS[S.bangs]:''}`);
  if(S.tint) c.push(`髮色染成 ${S.hairColor}`);
  if(S.brow!=='own') c.push(`眉型改為${BROW[S.brow]}`);
  const makeup=[];
  if(S.foundation>10) makeup.push('粉底');
  if(S.blush>10) makeup.push(`腮紅(${S.blushColor})`);
  if(S.shadow>10) makeup.push(`眼影(${S.shadowColor})`);
  if(S.lashes!=='none') makeup.push(`${LASH[S.lashes]}假睫毛`);
  if(S.liner>10) makeup.push('眼線');
  if(S.lip>10) makeup.push(`唇彩(${S.lipColor})`);
  if(S.lens>10) makeup.push(`彩色瞳片(${S.lensColor})`);
  if(makeup.length) c.push(`化妝：${makeup.join('、')}`);
  if(S.glasses!=='none') c.push(`戴上眼鏡（款式：${GLASSES[S.glasses]}）`);
  if(S.earring!=='none') c.push(`戴上${EARRINGS[S.earring]}`);
  if(S.headwear!=='none') c.push(`戴上${HEADWEAR[S.headwear]}`);
  if(S.avatar!=='none') c.push(`把我變成「${AVATARS[S.avatar]}」的擬人化造型（保留我的表情與姿勢）`);
  for(const [key,table,label] of [['faceType',FACE_TYPES,'臉型'],['eyeType',EYE_TYPES,'眼型'],['noseType',NOSE_TYPES,'鼻型'],['earType',EAR_TYPES,'耳型']])
    if(S[key]!=='none') c.push(`${label}改為${table[S[key]].n}`);
  if(S.background==='cut') c.push('去除背景，只保留人物，背景純白');
  else if(S.background!=='none'&&S.background!=='custom') c.push(`背景換成${BACKGROUNDS[S.background]}，人物邊緣與光線要自然融合`);
  const art=STYLES[S.style]?.ai;
  if(art) c.push(`整張圖改為此畫風：${art}`);
  if(extra.trim()) c.push(extra.trim().slice(0,200));
  if(!c.length) c.push('做自然的人像美化');
  const cartoon=art&&S.style!=='star';
  const blend='所有改變都必須和我的臉、頭型、膚色、光源方向、透視角度融為一體，不可像貼紙、面具或後製貼圖。';
  return `請以我提供的這張照片為基礎${cartoon?'重新繪製':'做「照片級寫實」修圖'}：
- ${c.join('\n- ')}
要求：保留我本人的辨識度、表情與拍攝角度${S.background==='none'?'與背景':''}；${blend}${cartoon?'五官、頭髮、服裝與背景都用同一種畫風完整重繪，構圖美觀。':'頭髮要有清楚的髮絲、自然的髮際線與光澤（白髮要黑白夾雜、有層次）；飾品要有真實材質、反光與陰影，正確貼合頭部、耳朵與鼻樑；皮膚保留毛孔紋理。不要卡通或插畫質感。'}不要加文字。`;
}

// 付費 KEY 直接生成（免費 KEY 沒有圖片額度）
export async function generateImage(canvas,prompt,model){
  const d=load(), key=d.keys[d.active];
  if(!key) throw new Error('請先輸入 API KEY');
  const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),90000);
  let res,data;
  try{
    res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{method:'POST',signal:ctl.signal,cache:'no-store',referrerPolicy:'no-referrer',
      headers:{'x-goog-api-key':key.value,'Content-Type':'application/json'},
      body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt},{inline_data:{mime_type:'image/jpeg',data:canvas.toDataURL('image/jpeg',.92).split(',')[1]}}]}],
        generationConfig:{responseModalities:['TEXT','IMAGE']}})});
    data=await res.json().catch(()=>({}));
  }catch(e){throw new Error(e.name==='AbortError'?'生成逾時':'無法連線到 Gemini');}
  finally{clearTimeout(timer);}
  if(res.status===429) throw new Error('這把 KEY 沒有圖片生成額度（免費 KEY 不支援）。請改用「複製提示詞」貼到 Gemini App。');
  if(!res.ok) throw new Error(`生成失敗（${res.status}）：${(data.error?.message||'').slice(0,100)}`);
  const part=(data.candidates?.[0]?.content?.parts||[]).map(x=>x.inlineData||x.inline_data).find(Boolean);
  if(!part||!/^image\/(png|jpeg|webp)$/.test(part.mimeType||part.mime_type)) throw new Error('沒有收到圖片（可能被安全機制阻擋）');
  const bin=atob(part.data), bytes=Uint8Array.from(bin,x=>x.charCodeAt(0));
  return new Blob([bytes],{type:part.mimeType||part.mime_type});
}

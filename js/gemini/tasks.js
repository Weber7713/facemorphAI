// 三種 AI 任務：Gemini 只回傳「設定值」，由本機引擎即時呈現動態效果
import {S,SHAPE_KEYS,PRESETS,resetState} from '../state.js';
import {HAIRS,BANGS} from '../hair.js';
import {GLASSES,EARRINGS,HEADWEAR} from '../accessories.js';
import {AVATARS} from '../avatar.js';
import {STYLES} from '../styles.js';
import {FACE_TYPES,EYE_TYPES,NOSE_TYPES,EAR_TYPES} from '../features.js';
import {BACKGROUNDS} from '../segfx.js';
import {generate} from './api.js';

// 可選值白名單
const ENUM={gender:['none','male','female'],preset:Object.keys(PRESETS),hair:['own','bald',...Object.keys(HAIRS)],
  bangs:Object.keys(BANGS),brow:['own','flat','moon','sword','willow','arch','none'],lashes:['none','natural','long','doll','wing'],
  glasses:Object.keys(GLASSES),earring:Object.keys(EARRINGS),headwear:Object.keys(HEADWEAR),avatar:Object.keys(AVATARS),
  style:Object.keys(STYLES),background:Object.keys(BACKGROUNDS).filter(k=>k!=='custom'),
  faceType:Object.keys(FACE_TYPES),eyeType:Object.keys(EYE_TYPES),noseType:Object.keys(NOSE_TYPES),earType:Object.keys(EAR_TYPES)};
const RANGE={age:[0,90],hairLen:[20,100],smooth:[0,100],white:[0,100],foundation:[0,100],blush:[0,100],shadow:[0,100],liner:[0,100],lip:[0,100],lens:[0,100]};
const COLORS=['hairColor','browColor','blushColor','shadowColor','lipColor','lensColor'];

const str={type:'STRING'}, int={type:'INTEGER'};
const settings={type:'OBJECT',properties:{
  ...Object.fromEntries(Object.entries(ENUM).map(([k,v])=>[k,{type:'STRING',enum:v}])),
  ...Object.fromEntries(Object.keys(RANGE).map(k=>[k,int])),
  ...Object.fromEntries(COLORS.map(k=>[k,str])),
  tint:{type:'BOOLEAN'},
  shape:{type:'OBJECT',properties:Object.fromEntries(SHAPE_KEYS.map(([k])=>[k,int]))}
}};
const schema={type:'OBJECT',properties:{reply:str,age:int,settings},required:['reply','settings']};

export const GUIDE=`你是變臉相機的造型設定助手。用繁體中文在 reply 簡短說明（80字內）。
settings 只填需要改變的欄位。age 為目標年齡（0 表示不變）。shape 各值 -100~100。顏色用 #rrggbb。改髮色時 tint=true。
髮型代碼：${Object.entries(HAIRS).map(([k,v])=>k+'='+v.n).join('、')}、own=原髮、bald=光頭。
動物代碼(avatar)：${Object.entries(AVATARS).map(([k,v])=>k+'='+v).join('、')}。只有要求或圖片是動物時才使用。
畫風代碼(style)：${Object.entries(STYLES).map(([k,v])=>k+'='+v.n).join('、')}。
背景代碼(background)：${Object.entries(BACKGROUNDS).map(([k,v])=>k+'='+v).join('、')}。
臉型(faceType)：${Object.entries(FACE_TYPES).map(([k,v])=>k+'='+v.n).join('、')}。
不要辨認圖中人物是誰，也不要描述種族等敏感特徵。`;

// 只接受白名單內的值，避免異常資料影響程式
export function apply(settingsIn,{reset=true}={}){
  if(reset) resetState();
  const x=settingsIn&&typeof settingsIn==='object'?settingsIn:{};
  for(const [k,list] of Object.entries(ENUM)) if(list.includes(x[k])) S[k]=x[k];
  for(const [k,[a,b]] of Object.entries(RANGE)) if(Number.isFinite(x[k])) S[k]=Math.round(Math.min(b,Math.max(a,x[k])));
  if(S.age&&S.age<4) S.age=4;
  for(const k of COLORS) if(/^#[0-9a-f]{6}$/i.test(x[k]||'')) S[k]=x[k].toLowerCase();
  for(const k of ['tint']) if(typeof x[k]==='boolean') S[k]=x[k];
  for(const [k] of SHAPE_KEYS) if(Number.isFinite(x.shape?.[k])) S.shape[k]=Math.round(Math.min(100,Math.max(-100,x.shape[k])));
}

const image=(canvas,label)=>[{text:label},{inline_data:{mime_type:'image/jpeg',data:canvas.toDataURL('image/jpeg',.85).split(',')[1]}}];

async function run(parts){
  const r=await generate([{text:GUIDE},...parts],schema);
  return {...r,reply:String(r.json.reply||'已套用').slice(0,300),age:r.json.age};
}
// 1. 文字指令（不傳送任何照片）
export async function byCommand(text){
  const r=await run([{text:'依使用者的要求產生造型設定：'+text.slice(0,200)}]);
  apply(r.json.settings);return r;
}
// 2. 分析鏡頭畫面並推薦造型
export async function byCamera(canvas){
  const r=await run(image(canvas,'估計照片中人物看起來的年齡填入最外層 age，並推薦一套適合的造型（髮型、眉型、妝容、飾品）。settings.age 填 0、avatar 填 none、shape 不要填。'));
  apply(r.json.settings);return r;
}
// 3. 參考圖片：模仿造型
export async function byReference(canvas){
  const r=await run(image(canvas,'依這張參考圖產生相近的造型設定（髮型、髮色、妝容、飾品、臉型比例、年齡感；若是動物請選最接近的 avatar；若是插畫或動畫請選最接近的 style）。只模仿造型，不複製身分。'));
  apply(r.json.settings);return r;
}

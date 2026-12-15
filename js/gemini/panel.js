// 「AI 助手」分頁（支援 Gemini 與 NVIDIA NIM）
import {S} from '../state.js';
import {STYLES} from '../styles.js';
import {load} from './keys.js';
import {QuotaOut} from './api.js';
import {GUIDE,apply,byCommand,byCamera,byReference} from './tasks.js';
import {el,row,button,quotaText,openKeyDialog} from './keydialog.js';
import {IMAGE_MODELS,buildPrompt,generateImage} from './photo.js';
import {getNimQuota,nimStatusText,generateNimStyle,runNimCommand} from '../nim.js';

let message='', command='', busy=false, consent=false, extra='', photoMsg='', imageModel=IMAGE_MODELS[0][0];

export function aiPanel(hooks,refresh){
  const d=load(), box=el('div');
  const status=el('p',{textContent:message});status.setAttribute('role','status');
  const say=t=>{message=t;status.textContent=t;};
  let lastAt=0;
  async function work(fn){
    if(!load().keys.length) return openKeyDialog(refresh);      // 沒有 KEY 就直接開設定視窗
    // 保護額度：兩次呼叫至少間隔 10 秒。AI 只送出「一張」畫面，結果套用後由手機本機持續做動態處理
    const wait=Math.ceil((lastAt+10000-Date.now())/1000);
    if(busy) return;
    if(wait>0) return say(`為了節省額度，請 ${wait} 秒後再按`);
    lastAt=Date.now(); busy=true; say('Gemini 處理中…');
    try{
      const r=await fn();
      say(`${r.reply}${r.age?`（AI 估計約 ${r.age} 歲）`:''}　［${r.model}・${r.keyName}］`);
    }catch(e){say(e instanceof QuotaOut?e.message:'失敗：'+e.message);}
    busy=false; refresh();
  }
  async function workNim(text){
    if(!getNimQuota().configured) return openKeyDialog(refresh);
    if(busy) return;
    busy=true; say('NVIDIA NIM 處理中…');
    try{
      const r=await runNimCommand(text,GUIDE);
      apply(r.json?.settings);
      say(`${String(r.json?.reply||'已套用').slice(0,300)}　［${r.model}・${r.keyName}］`);
    }catch(e){say('失敗：'+e.message);}
    busy=false; refresh();
  }
  const agree=()=>consent||(consent=confirm('照片會傳送到雲端 AI 處理。確定傳送嗎？'));

  const input=el('input',{type:'text',maxLength:200,value:command,placeholder:'例如：變成70歲光頭阿公戴圓眼鏡'});
  input.setAttribute('aria-label','用一句話描述想要的樣子');input.oninput=()=>command=input.value;
  const file=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp'});
  file.onchange=()=>{const f=file.files[0];if(!f||!agree())return;work(async()=>byReference(await hooks.fileToCanvas(f)));};
  box.append(
    el('div',{className:'row'},[
      button(d.keys.length||getNimQuota().configured?'🔑 管理 API KEY 與模型':'🔑 輸入 API KEY',()=>openKeyDialog(refresh),'primary'),
      el('p',{textContent:`Gemini：${quotaText()}`}),
      el('p',{textContent:nimStatusText()})
    ]),
    row('用一句話變裝（只傳文字）',input,
      button('Gemini 套用',()=>input.value.trim()?work(()=>byCommand(input.value.trim())):say('請先輸入描述'),'primary'),
      button('NVIDIA NIM 套用',()=>input.value.trim()?workNim(input.value.trim()):say('請先輸入描述'))),
    row('看照片（會傳給 Gemini）',button('分析我並推薦造型',()=>{const c=hooks.snapshot();if(!c)return say('請先開啟鏡頭');if(agree())work(()=>byCamera(c));}),
      el('label',{className:'filebtn'},['模仿參考圖片',file])),
    status);

  // ---- AI 寫實／風格照片（靜態） ----
  const note=el('p',{textContent:photoMsg});note.setAttribute('role','status');
  const tell=t=>{photoMsg=t;note.textContent=t;};
  const more=el('input',{type:'text',maxLength:200,value:extra,placeholder:'額外要求（可空白）'});more.setAttribute('aria-label','寫實照片額外要求');more.oninput=()=>extra=more.value;
  const prompt=el('textarea',{readOnly:true,rows:4,hidden:true});prompt.setAttribute('aria-label','提示詞內容');
  const pick=el('select');pick.setAttribute('aria-label','圖片模型');
  for(const [id,label] of IMAGE_MODELS) pick.append(el('option',{value:id,textContent:label,selected:id===imageModel}));
  pick.onchange=()=>imageModel=pick.value;
  const activeStyle=S.style!=='none'?S.style:'cg3d';
  box.append(
    row('NVIDIA NIM 風格生成（12小時有效・45 RPM）',
      button(`✨ 生成「${STYLES[activeStyle]?.n||activeStyle}」效果`,async()=>{
        if(!getNimQuota().configured) return openKeyDialog(refresh);
        const c=hooks.cleanComposed?hooks.cleanComposed():hooks.snapshot();
        if(!c) return tell('請先開啟鏡頭，或到「畫風」分頁上傳照片');
        if(busy) return;
        busy=true; tell(`NVIDIA NIM 生成「${STYLES[activeStyle]?.n}」中…`);
        try{hooks.showImage(await generateNimStyle(c,activeStyle,{strength:S.styleAmt,extra}));tell('完成');}catch(e){tell(e.message);}
        busy=false; refresh();
      },'primary')),
    row('AI 寫實照片（效果最逼真，但為靜態照片）',more,
      el('p',{textContent:'免費做法：① 存原始照片 ② 複製提示詞 ③ 到 Gemini App 上傳照片並貼上。提示詞會依您目前選的髮型、飾品、年齡自動產生。'}),
      button('① 存原始照片',()=>hooks.saveOriginal()||tell('請先開啟鏡頭'),'primary'),
      button('② 複製提示詞',async()=>{const t=buildPrompt(extra);prompt.value=t;prompt.hidden=false;
        try{await navigator.clipboard.writeText(t);tell('已複製');}catch{prompt.select();tell('請長按下方文字全選複製');}},'primary'),
      el('a',{href:'https://gemini.google.com/app',target:'_blank',rel:'noopener noreferrer',textContent:'③ 開啟 Gemini'}),prompt),
    row('直接用 Gemini 生成（需付費 KEY，會收費）',pick,button('生成寫實照片',async()=>{
      const c=hooks.snapshot();if(!c)return tell('請先開啟鏡頭');
      if(!load().keys.length) return openKeyDialog(refresh);
      if(busy||!confirm('會把目前照片傳給 Google，並依您帳號的圖片生成價格收費。免費 KEY 無法使用。確定嗎？'))return;
      busy=true;tell('生成中，約需 10～60 秒…');
      try{hooks.showImage(await generateImage(c,buildPrompt(extra),imageModel));tell('完成');}catch(e){tell(e.message);}
      busy=false;})),
    note);
  return box;
}

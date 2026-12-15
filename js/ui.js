// 操作面板：以資料描述各分頁，統一產生元件
import {S,SHAPE_KEYS,PRESETS} from './state.js';
import {HAIRS,BANGS} from './hair.js';
import {GLASSES,EARRINGS,HEADWEAR} from './accessories.js';
import {MASKS} from './mask.js';
import {AVATARS} from './avatar.js';
import {faceNames,eyeNames,noseNames,earNames} from './features.js';
import {STYLES,styleNames} from './styles.js';
import {BACKGROUNDS} from './segfx.js';
import {aiPanel} from './gemini/panel.js';
import {openKeyDialog} from './gemini/keydialog.js';
import {getNimQuota,nimStatusText,generateNimStyle} from './nim.js';
import {isNimLive,setNimLive,nimLiveInfo} from './nimlive.js';

const names=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,Array.isArray(v)?v[0]:v.n||v]));
const chips=(label,key,opts,extra)=>({t:'chips',label,key,opts,extra});
const range=(label,key,min=0,max=100)=>({t:'range',label,key,min,max});
const color=(label,key,extra)=>({t:'color',label,key,extra});

const TABS=[
  ['年齡性別',()=>[{t:'age'},chips('性別風格','gender',{none:'原本',male:'男性',female:'女性'})]],
  ['畫風 (NIM)',()=>[{t:'nimStyle'},chips('畫風（即時預覽／選好後可按上方 NVIDIA NIM 生成）','style',styleNames),range('畫風強度','styleAmt',30,100),{t:'anime'}]],
  ['AI 助手',()=>[{t:'ai'}]],
  ['臉型五官',()=>[chips('臉型','faceType',faceNames),chips('眼型','eyeType',eyeNames),chips('鼻型','noseType',noseNames),chips('耳型（需露出耳朵）','earType',earNames),
    chips('臉型風格','preset',names(PRESETS)),...SHAPE_KEYS.map(([k,l])=>({t:'range',label:l,shape:k,min:-100,max:100}))]],
  ['髮型',()=>[chips('髮型','hair',{own:'原本髮型',bald:'光頭',...names(HAIRS)}),chips('瀏海（搭配新髮型）','bangs',BANGS),
    range('修剪長度','hairLen',20,100),range('蓬鬆度（新髮型）','hairSize',80,125),color('髮色','hairColor',()=>S.tint=true),
    chips('染色','tint',{false:'自然',true:'套用髮色'})]],
  ['眉毛',()=>[chips('眉型','brow',{own:'原本',flat:'韓系平眉',moon:'彎月眉',sword:'劍眉',willow:'柳葉眉',arch:'挑眉',none:'無眉'}),color('眉色','browColor')]],
  ['化妝',()=>[range('磨皮','smooth'),range('美白','white'),range('粉底','foundation'),range('腮紅','blush'),color('腮紅色','blushColor'),
    range('眼影','shadow'),color('眼影色','shadowColor'),chips('假睫毛','lashes',{none:'不使用',natural:'自然款',long:'纖長款',doll:'娃娃款',wing:'眼尾加長'}),
    range('眼線','liner'),range('唇彩','lip'),color('唇色','lipColor'),range('彩色瞳片','lens'),color('瞳片色','lensColor')]],
  ['飾品',()=>[chips('眼鏡','glasses',GLASSES),chips('耳環','earring',EARRINGS),chips('帽子與髮飾','headwear',HEADWEAR),chips('面具（半臉，貼合臉部）','mask',MASKS)]],
  ['背景',()=>[chips('去背與換背景','background',BACKGROUNDS),{t:'bg'}]],
  ['趣味變臉',()=>[chips('動物變身（毛皮、耳鼻會跟著表情動）','avatar',AVATARS),range('變身程度','avatarMix',30,100)]],
  ['圖片模仿',()=>[{t:'ref'}]]
];

let current=0, hooks={}, nimExtra='', nimMsg='', liveTimer=0;
const el=(tag,props={},kids=[])=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;};

function build(c){
  if(c.t==='ai') return aiPanel(hooks,()=>{if(TABS[current][0]==='AI 助手')renderPanel();});
  const row=el('div',{className:'row'});
  if(c.label) row.append(el('b',{textContent:c.label}));
  if(c.t==='chips'){
    const box=el('div',{className:'chips'});
    for(const [k,n] of Object.entries(c.opts)){
      const val=k==='true'?true:k==='false'?false:k;
      const b=el('button',{textContent:n,type:'button'});
      b.setAttribute('aria-pressed',String((S[c.key]??'none')===val));
      b.onclick=()=>{S[c.key]=val;[...box.children].forEach(x=>x.setAttribute('aria-pressed',String(x===b)));};
      box.append(b);
    }
    row.append(box);
  }
  if(c.t==='range'){
    const i=el('input',{type:'range',min:c.min,max:c.max,value:c.shape?(S.shape[c.shape]||0):S[c.key]});
    i.setAttribute('aria-label',c.label);
    i.oninput=()=>{c.shape?S.shape[c.shape]=+i.value:S[c.key]=+i.value;};
    row.append(i);
  }
  if(c.t==='color'){
    const i=el('input',{type:'color',value:S[c.key]});i.setAttribute('aria-label',c.label);
    i.oninput=()=>{S[c.key]=i.value;c.extra?.();};row.append(i);
  }
  if(c.t==='age'){
    const out=el('b'), i=el('input',{type:'range',min:4,max:90,value:S.age||hooks.detectedAge()||30});
    i.setAttribute('aria-label','目標年齡');
    const label=()=>out.textContent=S.age?`變化到 ${S.age} 歲`:'目前：原本年齡（拖曳下方滑桿變化）';
    i.oninput=()=>{S.age=+i.value;label();};
    const box=el('div',{className:'chips'},[['原本',0],['兒童',6],['少年',15],['青年',25],['熟齡',45],['長者',68],['高齡',85]].map(([n,a])=>
      el('button',{textContent:n,type:'button',onclick:()=>{S.age=a;if(a)i.value=a;label();}})));
    label();row.append(out,i,box);
  }
  if(c.t==='nimStyle'){
    row.append(el('b',{textContent:'NVIDIA NIM AI 高畫質風格生成（12 小時有效・45 RPM）'}));
    const quota=el('p',{textContent:nimStatusText()});
    const liveStatus=el('p',{textContent:nimLiveInfo()});
    liveStatus.setAttribute('role','status');
    const status=el('p',{textContent:nimMsg||'先選好下方任一「畫風」，可開啟「即時視訊省額度續航」（每隔數秒傳 1 張，中間由本機追臉接續），或單張拍照／上傳生成。'});
    status.setAttribute('role','status');

    const liveBtn=el('button',{type:'button',textContent:isNimLive()?'🟢 即時視訊 NIM 續航：開啟中（點此關閉）':'▶️ 開啟即時視訊 NIM 續航（定時更新＋本機接續）'});
    liveBtn.setAttribute('aria-pressed',String(isNimLive()));
    liveBtn.onclick=()=>{
      if(isNimLive()){setNimLive(false);renderPanel();return;}
      if(!getNimQuota().configured){openKeyDialog(renderPanel);return;}
      if(S.style==='none'){nimMsg='請先在下方選擇一種畫風（目前為「原本」）';status.textContent=nimMsg;return;}
      setNimLive(true);
      renderPanel();
    };

    const intervalBox=el('div',{className:'chips'});
    for(const sec of [6,10,15,20,30]){
      const b=el('button',{type:'button',textContent:`每 ${sec} 秒傳 1 張`});
      b.setAttribute('aria-pressed',String((S.nimInterval||10)===sec));
      b.onclick=()=>{S.nimInterval=sec;[...intervalBox.children].forEach(x=>x.setAttribute('aria-pressed',String(x===b)));};
      intervalBox.append(b);
    }

    const mixSlider=el('input',{type:'range',min:30,max:100,value:S.nimMix??85});
    mixSlider.setAttribute('aria-label','NIM 關鍵影格融合強度');
    mixSlider.oninput=()=>S.nimMix=+mixSlider.value;

    const extraInput=el('input',{type:'text',maxLength:200,value:nimExtra,placeholder:'單張額外描述（可空白，例如：黑白復古、暖陽背景）'});
    extraInput.setAttribute('aria-label','NVIDIA NIM 風格額外描述');
    extraInput.oninput=()=>nimExtra=extraInput.value;

    const runNim=async(getCanvas)=>{
      if(S.style==='none'){nimMsg='請先在下方選擇一種畫風（目前為「原本」）';status.textContent=nimMsg;return;}
      if(!getNimQuota().configured){openKeyDialog(renderPanel);return;}
      const cv=await getCanvas();
      if(!cv){nimMsg='請先開啟鏡頭，或使用「上傳照片套用風格」';status.textContent=nimMsg;return;}
      camBtn.disabled=true;uploadInput.disabled=true;
      nimMsg=`NVIDIA NIM 正在生成「${STYLES[S.style]?.n||S.style}」…（約 10～30 秒）`;
      status.textContent=nimMsg;
      try{
        const blob=await generateNimStyle(cv,S.style,{strength:S.styleAmt,extra:nimExtra});
        hooks.showImage(blob);
        nimMsg=`✅ 已完成「${STYLES[S.style]?.n||S.style}」風格生成！`;
      }catch(e){
        nimMsg='生成失敗：'+e.message;
      }finally{
        camBtn.disabled=false;uploadInput.disabled=false;
        quota.textContent=nimStatusText();
        status.textContent=nimMsg;
      }
    };

    const camBtn=el('button',{type:'button',className:'primary',textContent:'✨ 單張拍照生成風格',onclick:()=>runNim(()=>hooks.cleanComposed?hooks.cleanComposed():hooks.snapshot())});
    const uploadInput=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp'});
    uploadInput.onchange=async()=>{
      const f=uploadInput.files[0];uploadInput.value='';
      if(f) await runNim(()=>hooks.fileToCanvas(f));
    };
    const keyBtn=el('button',{type:'button',textContent:getNimQuota().configured?'🔑 管理 NIM KEY':'🔑 設定 NVIDIA NIM KEY',onclick:()=>openKeyDialog(renderPanel)});

    clearInterval(liveTimer);
    if(isNimLive()){
      liveTimer=setInterval(()=>{
        if(TABS[current]?.[0]!=='畫風 (NIM)'||!isNimLive()){clearInterval(liveTimer);return;}
        liveStatus.textContent=nimLiveInfo();
        quota.textContent=nimStatusText();
      },1000);
    }

    row.append(
      quota,
      el('div',{className:'chips'},[liveBtn,keyBtn]),
      el('b',{textContent:'視訊定時更新間隔（省額度不爆量）'}),
      intervalBox,
      el('b',{textContent:'關鍵影格與即時動作融合度'}),
      mixSlider,
      liveStatus,
      extraInput,
      el('div',{className:'chips'},[camBtn,el('label',{className:'filebtn'},['🖼️ 上傳照片套用風格',uploadInput])]),
      status
    );
  }
  if(c.t==='anime'){
    const msg=el('p',{textContent:'本機動畫風格（免 API，離線可用）：按下後會把目前畫面轉成動畫臉。'});msg.setAttribute('role','status');
    const b=el('button',{type:'button',textContent:'📸 本機轉成動畫風格',onclick:async()=>{
      const cv=hooks.composed();if(!cv) return msg.textContent='請先開啟鏡頭';
      b.disabled=true;
      try{const {toAnime}=await import('./anime.js');hooks.showImage(await toAnime(cv.canvas,t=>msg.textContent=t,cv.box));msg.textContent='完成，可在視窗中儲存';}
      catch(e){msg.textContent='轉換失敗：'+e.message+'（手機記憶體不足時可關閉其他 App 再試）';}
      b.disabled=false;}});
    row.append(b,msg);
  }
  if(c.t==='bg'){
    const msg=el('p',{textContent:'也可以選自己的照片當背景。「去背」拍照會存成透明 PNG。'});msg.setAttribute('role','status');
    const file=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp'});
    file.onchange=async()=>{if(!file.files[0])return;try{await hooks.customBackground(file.files[0]);renderPanel();}catch(e){msg.textContent=e.message;}};
    row.append(el('label',{className:'filebtn'},['選擇背景圖片',file]),msg);
  }
  if(c.t==='ref'){
    const msg=el('p',{textContent:S.ref?'已套用圖片特徵':'上傳人物或插畫圖片，模仿其整體色調與光線、臉型比例、唇色與髮色。請先讓鏡頭偵測到您的臉。要連畫風一起模仿，請搭配「畫風」分頁。'});
    msg.setAttribute('role','status');
    const file=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp'});
    file.onchange=async()=>{if(!file.files[0])return;msg.textContent='分析中…';
      try{msg.textContent=await hooks.reference(file.files[0]);}catch(e){msg.textContent=e.message;}};
    row.append(el('label',{className:'filebtn'},['選擇圖片',file]),el('button',{type:'button',textContent:'清除圖片效果',
      onclick:()=>{S.ref=null;msg.textContent='已清除';}}),msg);
    const amt=el('input',{type:'range',min:0,max:100,value:S.toneAmt});amt.setAttribute('aria-label','色調模仿強度');amt.oninput=()=>S.toneAmt=+amt.value;
    row.append(el('b',{textContent:'色調模仿強度'}),amt);
  }
  return row;
}
export function renderPanel(){
  document.getElementById('panel').replaceChildren(...TABS[current][1]().map(build));
}
export function selectTab(i){
  if(i<0||i>=TABS.length) return;
  current=i;
  const nav=document.getElementById('tabs');
  [...nav.children].forEach((x,idx)=>x.setAttribute('aria-selected',String(idx===i)));
  renderPanel();
}
export function initUI(h){
  hooks=h;
  const nav=document.getElementById('tabs');
  TABS.forEach(([name],i)=>{
    const b=el('button',{textContent:name,type:'button'});b.setAttribute('role','tab');b.setAttribute('aria-selected',String(i===0));
    b.onclick=()=>selectTab(i);
    nav.append(b);
  });
  renderPanel();
}

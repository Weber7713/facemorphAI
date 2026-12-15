// 主程式：相機 → 追蹤 → 髮型處理 → 化妝 → 變形 → 飾品/角色 → 顯示
import {S,VERSION,resetState} from './state.js';
import {faceFrame} from './geom.js';
import * as T from './tracker.js';
import {createRenderer,deformers,warpPoints} from './warp.js';
import {retouch,skinMask,ageK} from './retouch.js';
import {estimateHair,drawScalp,usesWig,whiteness} from './hair.js';
import {composite,loadModel,modelState,runModel,setFallbackMask,resetSeg,setCustomBackground} from './segfx.js';
import {applyStyle,STYLES} from './styles.js';
import {drawAccessories} from './accessories.js';
import {drawMask} from './mask.js';
import {drawFur,drawExtras,furColor} from './avatar.js';
import {analyze,ratios,fileToCanvas} from './reference.js';
import {initUI,renderPanel,selectTab} from './ui.js';
import {takePhoto,toggleRecord,save,show} from './capture.js';
import {restore} from './gemini/keys.js';
import {openKeyDialog} from './gemini/keydialog.js';
import {getNimQuota,refreshNimStatus} from './nim.js';
import {tickNimLive,compositeNimLive,getNimTone,resetNimLive,isNimLive,nimLiveInfo} from './nimlive.js';

const $=id=>document.getElementById(id);
const cam=$('cam'), view=$('view'), vctx=view.getContext('2d');
const src=document.createElement('canvas'), sctx=src.getContext('2d',{willReadFrequently:true});
const raw=document.createElement('canvas'), rctx=raw.getContext('2d');
const maskCv=document.createElement('canvas'), mctx=maskCv.getContext('2d');
let faceBox=null, renderer, stream, facing='user', compare=false, running=false, busy=false, smooth=null, myRatios=null, detected=null, lastAge=0, frameNo=0, mask=null, maskReady=false, lost=0;
$('ver').textContent='v'+VERSION;

async function openCamera(){
  stream?.getTracks().forEach(t=>t.stop());
  stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:facing,width:{ideal:960},height:{ideal:720}}});
  cam.srcObject=stream;await cam.play();
  smooth=null;resetSeg();T.clearAge();ageCount=0;
}
function resize(){
  const k=Math.min(1,720/Math.max(cam.videoWidth,cam.videoHeight));
  const W=Math.round(cam.videoWidth*k),H=Math.round(cam.videoHeight*k);
  if(src.width!==W||src.height!==H){
    for(const c of [src,raw,view]){c.width=W;c.height=H;}
    maskCv.width=W>>2;maskCv.height=H>>2;resetSeg();
  }
}
// 平滑特徵點，減少抖動又不拖慢表情
function stabilize(p){
  if(!smooth){smooth=p;return p;}
  const fw=Math.hypot(p[454].x-p[234].x,p[454].y-p[234].y);
  smooth=p.map((q,i)=>{const o=smooth[i],d=Math.hypot(q.x-o.x,q.y-o.y)/fw,a=Math.min(1,.4+d*25);
    return {x:o.x+(q.x-o.x)*a,y:o.y+(q.y-o.y)*a,z:q.z};});
  return smooth;
}
function mirrorDraw(image){vctx.save();vctx.translate(facing==='user'?view.width:0,0);vctx.scale(facing==='user'?-1:1,1);vctx.drawImage(image,0,0);vctx.restore();}

const out=document.createElement('canvas'), octx=out.getContext('2d');
async function frame(){
  if(!cam.videoWidth) return;
  resize();const W=src.width,H=src.height;
  rctx.drawImage(cam,0,0,W,H);
  let p=await T.detect(raw,W,H);
  if(p){p=stabilize(p);lost=0;} else if(++lost<5&&smooth) p=smooth; else smooth=null;
  if(compare){mirrorDraw(raw);return;}
  sctx.clearRect(0,0,W,H);sctx.drawImage(raw,0,0);
  view.classList.toggle('cut',S.background==='cut');
  if(!p){mirrorDraw(raw);$('info').textContent='找不到臉部，請正對鏡頭';return;}
  const f=faceFrame(p);
  faceBox={x:facing==='user'?W-f.c.x:f.c.x,y:f.c.y,w:f.w};      // 供動畫風格裁切臉部（已含鏡像）
  if(Math.abs(f.yaw)<.1&&f.mouth<.15) myRatios=ratios(p);
  await hairAndBackground(p,f);
  retouch(sctx,p,f);
  const fur=S.avatar!=='none'?S.avatarMix/100:0;
  if(fur) drawFur(sctx,p,S.avatar,fur);          // 毛皮長在原始臉上，之後一起變形
  if(S.mask!=='none') drawMask(sctx,p,S.mask);   // 面具貼在臉上，之後一起變形
  skinMask(mctx,p,f,W,H);
  const D=deformers(p,f), k=ageK();
  const young=S.age&&S.age<30?30:0, styleSmooth=(STYLES[S.style]?.smooth||0)*S.styleAmt/100;
  renderer.render(src,maskCv,D,{smoothK:fur?0:Math.min(1,Math.max(S.smooth+young,styleSmooth)/100)*(1-k),white:fur?0:S.white/100});
  if(out.width!==W||out.height!==H){out.width=W;out.height=H;}
  octx.clearRect(0,0,W,H);octx.drawImage(renderer.canvas,0,0);
  const q=warpPoints(D,p), qf=faceFrame(q);
  drawAccessories(octx,q);
  if(fur) drawExtras(octx,q,qf,S.avatar,fur);
  tickNimLive(out,qf);
  const nimTone=getNimTone();
  const tone=S.ref?.tone||nimTone;
  const toneAmt=S.ref?S.toneAmt/100:(nimTone?.75:0);
  // 畫風與色調套在整張合成圖上，飾品與毛髮才會融為一體
  let done=applyStyle(out,S.style,S.styleAmt/100,tone,toneAmt);
  done=compositeNimLive(done,q,qf);
  vctx.clearRect(0,0,view.width,view.height);
  mirrorDraw(done);
}
// 原髮、白眉、修剪、光頭與背景
async function hairAndBackground(p,f){
  const wig=usesWig(), animal=S.avatar!=='none', mixK=S.avatarMix/100;
  const o={
    grey: S.tint||wig||animal?0:whiteness(),
    dye: animal?furColor(S.avatar):wig?null:S.tint?S.hairColor:S.ref?.hair||null,
    furAmt: animal?mixK*.95:0,
    browGrey: S.brow==='own'&&S.age>55&&!animal?Math.min(1,(S.age-55)/25):0,
    cut: S.hairLen<100&&!wig&&!animal?-.45+S.hairLen/100*1.9:99,
    removeAll: S.hair==='bald',
    skin: animal?furColor(S.avatar):null, skinAmt: mixK*.8,
    background: S.background, aged: animal?0:ageK() };
  if(!(o.aged||o.grey||o.dye||o.browGrey||o.cut<9||o.removeAll||o.skin||o.background!=='none')){resetSeg();return;}
  if(modelState()!=='ready') loadModel(t=>$('info').textContent=t);
  if(modelState()==='ready'){ if(frameNo%3===0||!maskReady) maskReady=runModel(raw); }
  else if(frameNo%3===0||!mask){          // 模型尚未下載完成：簡易模式
    mask=await T.segment(raw);setFallbackMask(mask,estimateHair(raw,mask,p,f),f,src.width,src.height);
  }
  composite(src,p,f,o);
  if(o.removeAll) drawScalp(sctx,p,f);
}
let failures=0, ageCount=0, lastNimUi=0;
async function loop(){
  if(!running) return;
  if(!busy&&!document.hidden){
    busy=true;frameNo++;
    try{
      await frame();failures=0;
      if(isNimLive()&&performance.now()-lastNimUi>900){
        lastNimUi=performance.now();
        $('info').textContent=nimLiveInfo();
      }
      // 年齡分析很耗資源：數字穩定後就降低頻率
      if(performance.now()-lastAge>(ageCount<8?1500:15000)&&smooth){
        lastAge=performance.now();
        const r=await T.estimateAge(raw);
        if(r){ageCount++;detected=r;if(!isNimLive())$('info').textContent=`分析：約 ${r.age} 歲・${r.gender==='male'?'男':'女'}性（估計值）`;}
      }
    }catch(e){console.error(e);$('info').textContent='處理發生錯誤：'+e.message;
      if(++failures>=3||/逾時|context|memory/i.test(e.message)) await recover();}
    busy=false;
  }
  requestAnimationFrame(loop);
}
// 畫面卡住時自動重啟相機與辨識器；仍失敗就提供重新啟動按鈕
async function recover(){
  failures=0;$('info').textContent='畫面停住，正在自動重新啟動…';
  try{await T.within(openCamera(),10000);await T.within(T.resetTracker(),30000);$('info').textContent='已重新啟動';}
  catch(e){console.error(e);running=false;$('start').hidden=false;$('msg').textContent='無法自動恢復，請按下方按鈕重新啟動';
    $('btnStart').disabled=false;$('btnStart').textContent='重新啟動';$('btnStart').onclick=()=>location.reload();}
}
// 切回 App 時，iPhone 常會停掉相機，需重新開啟
document.addEventListener('visibilitychange',async()=>{
  if(document.hidden||!running) return;
  const t=stream?.getVideoTracks()[0];
  if(!t||t.readyState!=='live'||t.muted){try{await openCamera();}catch{$('info').textContent='請重新開啟相機';}}
  else cam.play().catch(()=>{});
});
// 繪圖環境被系統收回（記憶體不足）時重新載入
document.addEventListener('webglcontextlost',()=>{$('info').textContent='記憶體不足，重新載入中…';
  if(!sessionStorage.getItem('reloaded')){sessionStorage.setItem('reloaded','1');setTimeout(()=>location.reload(),800);}},true);

async function start(){
  $('btnStart').disabled=true;
  const step=t=>$('msg').textContent=t;
  try{
    if(!navigator.mediaDevices?.getUserMedia) throw new Error('需要以 https 網址開啟才能使用鏡頭');
    step('① 開啟相機…（請按「允許」）');await openCamera();
    step('② 載入臉部辨識…第一次需下載，請稍候');
    renderer??=createRenderer();
    await T.initTracker();
    step('③ 啟動畫面…');
    const c=document.createElement('canvas');c.width=cam.videoWidth;c.height=cam.videoHeight;c.getContext('2d').drawImage(cam,0,0);
    await T.detect(c,c.width,c.height);                   // 先做一次暖機，避免畫面出現後卡住
    $('start').hidden=true;running=true;loop();
    setTimeout(keepOffline,6000);setTimeout(keepOffline,30000);
    setTimeout(()=>T.initAge().catch(e=>{console.error(e);$('info').textContent='年齡分析模型載入失敗';}),2500);  // 畫面穩定後才載入
  }catch(e){
    step(e.name==='NotAllowedError'?'請允許使用相機後再試一次':'無法啟動：'+e.message);
    $('btnStart').disabled=false;
  }
}

// 第一次開啟時，離線服務可能還沒就緒就已下載完函式庫；補存起來，之後離線也能開
async function keepOffline(){
  if(!('caches' in window)) return;
  try{
    const lib=await caches.open('face-morph-lib-1');       // 名稱需與 sw.js 的 LIB 相同
    for(const {name} of performance.getEntriesByType('resource')){
      const u=new URL(name);
      if(u.origin===location.origin&&/\/(vendor|models)\//.test(u.pathname)&&!await lib.match(name)) await lib.add(name);
    }
  }catch(e){console.warn('離線快取補存失敗',e);}
}

initUI({
  detectedAge:()=>detected?.age,
  saveOriginal:()=>{if(!running)return false;const c=document.createElement('canvas');c.width=raw.width;c.height=raw.height;c.getContext('2d').drawImage(raw,0,0);takePhoto(c);return true;},
  showImage:blob=>show(blob,blob.type.split('/')[1].replace('jpeg','jpg')),
  fileToCanvas,
  async customBackground(file){setCustomBackground(await fileToCanvas(file));S.background='custom';},
  composed:()=>running&&view.width?{canvas:view,box:faceBox}:null,
  cleanComposed:()=>{if(!running||!raw.width)return null;const srcCanvas=out.width?out:raw;const c=document.createElement('canvas');c.width=srcCanvas.width;c.height=srcCanvas.height;const g=c.getContext('2d');if(facing==='user'){g.translate(c.width,0);g.scale(-1,1);}g.drawImage(srcCanvas,0,0);return c;},
  snapshot:()=>running&&raw.width?raw:null,      // 傳給 AI 的是未套效果的原始畫面
  async reference(file){
    if(!running) throw new Error('請先開啟鏡頭');
    while(busy) await new Promise(r=>setTimeout(r,30));
    busy=true;
    try{
      const r=await analyze(file,myRatios);S.ref=r;
      if(r.lip){S.lipColor=r.lip;S.lip=Math.max(S.lip,40);}
      smooth=null;
      return r.face?(myRatios?'已套用圖片的臉型比例與色調':'已套用色調；請正對鏡頭後再選一次圖片以套用臉型'):'圖片中找不到人臉（動物圖片請用「趣味變臉」），僅套用色調';
    }finally{busy=false;}
  }
});
$('btnStart').onclick=start;
$('btnNim').onclick=()=>openKeyDialog(renderPanel,true);
$('btnStartNim').onclick=()=>{selectTab(1);if(!getNimQuota().configured)openKeyDialog(renderPanel,true);};
$('btnKey').onclick=()=>openKeyDialog(renderPanel,false);
restore().then(renderPanel);
refreshNimStatus().then(renderPanel);
$('btnShot').onclick=()=>running&&takePhoto(view,S.background==='cut');
$('btnRec').onclick=()=>running&&toggleRecord(view,$('btnRec'));
$('btnSave').onclick=save;
$('btnClose').onclick=()=>{$('shotVid').pause();$('shot').close();};
$('btnReset').onclick=()=>{resetNimLive();resetState();renderPanel();};
$('btnFlip').onclick=async()=>{
  if(!running) return;
  facing=facing==='user'?'environment':'user';
  try{await openCamera();}catch(e){$('info').textContent='無法切換鏡頭';facing='user';await openCamera();}
};
const hold=v=>e=>{if(e.type.startsWith('key')&&e.key!==' '&&e.key!=='Enter')return;compare=v;};
for(const [n,v] of [['pointerdown',true],['pointerup',false],['pointerleave',false],['pointercancel',false],['keydown',true],['keyup',false]])
  $('btnCompare').addEventListener(n,hold(v));
// 新版本下載完成時自動重新載入一次，避免停在舊版快取
if('serviceWorker' in navigator){
  const had=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(!had) return;
    if(!sessionStorage.getItem('swReloaded')){
      sessionStorage.setItem('swReloaded','1');
      location.reload();
      return;
    }
    $('btnUpdate').hidden=false;$('info').textContent='已下載新版本，請重新開啟';
  });
  navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(reg=>reg.update().catch(()=>{})).catch(()=>{});
}
$('btnUpdate').onclick=()=>location.reload();

// 即時視訊 NVIDIA NIM 風格續航引擎：
// 僅每隔數秒送出一張關鍵影格給 NVIDIA NIM（避免 45 RPM 額度耗盡），
// 中間影格由本機端依臉部追蹤座標、頭部旋轉縮放、表情與色調轉移即時接續處理。
import {S} from './state.js';
import {EYES,LIP_OUT,clamp} from './geom.js';
import {colorStats} from './styles.js';
import {getNimQuota,generateNimStyle} from './nim.js';

let active=false, inFlight=false, lastSentAt=0, cooldownUntil=0, lastStyle='';
let curr=null, prev=null, crossStart=0, statusMsg='';

const work=document.createElement('canvas'), wctx=work.getContext('2d');
const keyCv=document.createElement('canvas'), kctx=keyCv.getContext('2d');

export function resetNimLive(){
  active=false; curr=null; prev=null; crossStart=0; inFlight=false; lastSentAt=0; cooldownUntil=0; statusMsg='';
}

export function setNimLive(enabled){
  active=Boolean(enabled);
  if(!active){
    curr=null; prev=null; statusMsg='';
  }else{
    lastSentAt=0;
    lastStyle=S.style;
    statusMsg='已開啟即時續航，準備擷取第一張關鍵影格…';
  }
}

export const isNimLive=()=>active;

export function nimLiveInfo(){
  if(!active) return '未啟用即時視訊 NIM 續航';
  if(S.style==='none') return '請先選擇一種畫風，系統才會定時向 NIM 擷取關鍵影格';
  if(!getNimQuota().configured) return '尚未設定 NVIDIA NIM KEY（請先設定後再開啟）';
  if(inFlight) return statusMsg||'正在向 NVIDIA NIM 擷取關鍵影格（本機持續順暢追蹤中）…';
  const now=Date.now();
  const intervalMs=(S.nimInterval||10)*1000;
  const waitMs=Math.max(cooldownUntil-now, (lastSentAt?lastSentAt+intervalMs-now:0));
  const sec=Math.max(0,Math.ceil(waitMs/1000));
  if(curr) return `${statusMsg||'本機即時續航中'}・${sec>0?`${sec} 秒後更新下一張關鍵影格`:'準備更新關鍵影格'}`;
  return statusMsg||'等待臉部偵測後擷取關鍵影格…';
}

function loadBitmap(blob){
  if('createImageBitmap' in window) return createImageBitmap(blob);
  return new Promise((ok,bad)=>{
    const url=URL.createObjectURL(blob), img=new Image();
    img.onload=()=>{URL.revokeObjectURL(url);ok(img);};
    img.onerror=e=>{URL.revokeObjectURL(url);bad(e);};
    img.src=url;
  });
}

// 定時排程：只在間隔時間到達、無進行中請求、且畫風非 none 時才送出 1 張影格
export function tickNimLive(sourceCanvas,frameInfo){
  if(!active||!frameInfo||S.style==='none') return;
  if(lastStyle!==S.style){
    lastStyle=S.style;
    curr=null; prev=null; lastSentAt=0;
  }
  const q=getNimQuota();
  if(!q.configured){active=false;statusMsg='NVIDIA NIM KEY 已失效，已暫停即時續航';return;}
  if(inFlight||document.hidden) return;
  const now=Date.now();
  const intervalMs=Math.max(6,Number(S.nimInterval)||10)*1000;
  if(now<cooldownUntil) return;
  if(lastSentAt&&now-lastSentAt<intervalMs) return;

  // 複製當下畫面與臉部幾何座標（非同步傳送，不阻塞 60fps 主迴圈）
  inFlight=true;
  lastSentAt=now;
  const styleAtSend=S.style;
  const snap=document.createElement('canvas');
  snap.width=sourceCanvas.width; snap.height=sourceCanvas.height;
  snap.getContext('2d').drawImage(sourceCanvas,0,0);
  const kf={
    W:sourceCanvas.width,
    H:sourceCanvas.height,
    c:{x:frameInfo.c.x,y:frameInfo.c.y},
    w:frameInfo.w,
    angle:frameInfo.angle,
    mouth:frameInfo.mouth,
  };
  statusMsg='正在向 NVIDIA NIM 擷取關鍵影格（本機持續追蹤中）…';

  generateNimStyle(snap,styleAtSend,{strength:S.styleAmt})
    .then(async blob=>{
      const bmp=await loadBitmap(blob);
      if(!active||S.style!==styleAtSend){
        bmp.close?.();
        return;
      }
      if(curr&&curr!==prev) prev?.bmp?.close?.();
      prev=curr;
      crossStart=performance.now();
      const tone=colorStats(bmp);
      curr={
        bmp,
        kw:bmp.width,
        kh:bmp.height,
        kf,
        tone,
      };
      statusMsg='關鍵影格已更新・本機追臉續航中';
    })
    .catch(err=>{
      if(/45 RPM|上限|速率|額度/.test(err.message)){
        cooldownUntil=Date.now()+15000;
      }else if(/無效|過期|設定/.test(err.message)){
        active=false;
      }
      statusMsg='NIM 提示：'+err.message;
    })
    .finally(()=>{
      inFlight=false;
    });
}

export function getNimTone(){
  return active&&curr?curr.tone:null;
}

function drawTrackedEntry(ctx,entry,liveFrame){
  const {bmp,kw,kh,kf}=entry;
  const kx=(kf.c.x/kf.W)*kw;
  const ky=(kf.c.y/kf.H)*kh;
  const kFaceW=(kf.w/kf.W)*kw;
  if(!(kFaceW>4)) return;
  const scale=liveFrame.w/kFaceW;
  ctx.save();
  ctx.translate(liveFrame.c.x,liveFrame.c.y);
  ctx.rotate(liveFrame.angle-kf.angle);
  ctx.scale(scale,scale);
  ctx.drawImage(bmp,-kx,-ky);
  ctx.restore();
}

function traceIndices(ctx,pts,indices){
  ctx.beginPath();
  indices.forEach((idx,i)=>{
    const pt=pts[idx];
    if(i===0) ctx.moveTo(pt.x,pt.y);
    else ctx.lineTo(pt.x,pt.y);
  });
  ctx.closePath();
}

// 將關鍵影格依目前臉部位置/角度接續疊合，並保留即時說話與眨眼動態
export function compositeNimLive(baseCanvas,pts,liveFrame){
  if(!active||!curr||!liveFrame||S.style==='none') return baseCanvas;
  const W=baseCanvas.width, H=baseCanvas.height;
  if(work.width!==W||work.height!==H){work.width=W;work.height=H;keyCv.width=W;keyCv.height=H;}

  wctx.clearRect(0,0,W,H);
  wctx.drawImage(baseCanvas,0,0);

  kctx.clearRect(0,0,W,H);
  const fade=prev?clamp((performance.now()-crossStart)/650,0,1):1;
  if(prev&&fade<1){
    kctx.globalAlpha=1;
    drawTrackedEntry(kctx,prev,liveFrame);
  }
  kctx.globalAlpha=fade;
  drawTrackedEntry(kctx,curr,liveFrame);
  kctx.globalAlpha=1;

  // 若頭部明顯轉動或背景露出邊緣，底層已有套用 NIM 色調的即時本機畫面自然補齊
  const mix=clamp((S.nimMix??85)/100,0.2,1);
  wctx.save();
  wctx.globalAlpha=mix;
  wctx.drawImage(keyCv,0,0);
  wctx.restore();

  // 即時嘴部與眨眼微調續航：講話張嘴或眨眼時適度融回本機即時五官動態，避免關鍵影格表情僵硬
  if(pts){
    const mouthDelta=Math.abs(liveFrame.mouth-curr.kf.mouth);
    if(liveFrame.mouth>0.14||mouthDelta>0.08){
      wctx.save();
      traceIndices(wctx,pts,LIP_OUT);
      wctx.clip();
      wctx.globalAlpha=clamp(0.28+liveFrame.mouth*0.45,0.28,0.68);
      wctx.drawImage(baseCanvas,0,0);
      wctx.restore();
    }
    for(const e of [0,1]){
      if(liveFrame.eye[e]<0.38){
        wctx.save();
        traceIndices(wctx,pts,EYES[e].ring);
        wctx.clip();
        wctx.globalAlpha=clamp((0.42-liveFrame.eye[e])*1.4,0.2,0.55);
        wctx.drawImage(baseCanvas,0,0);
        wctx.restore();
      }
    }
  }
  return work;
}

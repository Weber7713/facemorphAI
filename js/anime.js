// 拍照後轉成動畫風格（AnimeGANv2 face_paint_512_v2，MIT 授權，約 8.7MB）
// 在手機上以 WebAssembly 執行，照片不會上傳；一張約需數秒
import {VERSION} from './state.js';

const SIDE=512;                     // 處理邊長上限（需為 32 的倍數），越大越慢、越吃記憶體
let sessionP=null, ort=null;
async function session(say){
  if(sessionP) return sessionP;
  sessionP=(async()=>{
    say('載入動畫風格模型（約 20MB，只需一次）…');
    ort=await import('../vendor/ort/ort.wasm.min.mjs');
    ort.env.wasm.wasmPaths=new URL('../vendor/ort/',import.meta.url).href;ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;
    const res=await fetch('models/anime_face_paint_v2.onnx');
    if(!res.ok) throw new Error('模型下載失敗');
    return ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()),{executionProviders:['wasm'],graphOptimizationLevel:'all'});
  })().catch(e=>{sessionP=null;throw e;});
  return sessionP;
}

// 回傳 PNG Blob
export async function toAnime(full,say=()=>{},box=null){
  const s=await session(say);
  // 模型是以「臉部特寫」訓練的：以臉為中心裁出正方形，臉才夠大、細節才清楚
  let canvas=full;
  if(box){
    const side=Math.min(Math.max(box.w*2.6,160),Math.min(full.width,full.height));
    const sx=Math.max(0,Math.min(full.width-side,box.x-side/2)), sy=Math.max(0,Math.min(full.height-side,box.y-side*.5));
    canvas=document.createElement('canvas');canvas.width=canvas.height=Math.round(side);
    canvas.getContext('2d').drawImage(full,sx,sy,side,side,0,0,side,side);
  }
  const k=Math.min(1,SIDE/Math.max(canvas.width,canvas.height));
  const w=Math.max(32,Math.round(canvas.width*k/32)*32), h=Math.max(32,Math.round(canvas.height*k/32)*32);
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(canvas,0,0,w,h);
  const d=g.getImageData(0,0,w,h).data, x=new Float32Array(3*w*h);
  for(let i=0;i<w*h;i++) for(let ch=0;ch<3;ch++) x[ch*w*h+i]=d[i*4+ch]/127.5-1;
  say('轉換中，請稍候（約數秒到十幾秒）…');
  await new Promise(r=>setTimeout(r,30));          // 讓提示文字先顯示
  const out=(await s.run({x:new ort.Tensor('float32',x,[1,3,h,w])})).y.data;
  const img=g.createImageData(w,h);
  for(let i=0;i<w*h;i++){for(let ch=0;ch<3;ch++) img.data[i*4+ch]=Math.max(0,Math.min(255,(out[ch*w*h+i]+1)*127.5));img.data[i*4+3]=255;}
  g.putImageData(img,0,0);
  // 疊回 22% 原圖，保留您本人的臉部特徵與細節（否則每個人都會變得很像）
  const o=document.createElement('canvas');o.width=w;o.height=h;o.getContext('2d').drawImage(canvas,0,0,w,h);
  g.globalAlpha=.22;g.drawImage(o,0,0);g.globalAlpha=1;
  return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('輸出失敗')),'image/png'));
}
export const NOTE=`動畫風格模型：AnimeGANv2 face_paint_512_v2（MIT）。程式版本 ${VERSION}`;

// 上傳圖片分析：擷取臉型比例與膚色、唇色、髮色（不做真人換臉）
import {detect} from './tracker.js';
import {dist,clamp} from './geom.js';
import {colorStats} from './styles.js';

export const ratios=p=>{const w=dist(p[234],p[454]),eye=(dist(p[33],p[133])+dist(p[263],p[362]))/2;
  return {faceW:w/dist(p[10],p[152]),jaw:dist(p[172],p[397])/w,chin:dist(p[17],p[152])/w,eyeSize:eye/w,
    eyeGap:dist(p[133],p[362])/w,noseW:dist(p[129],p[358])/w,noseL:dist(p[168],p[1])/w,mouthW:dist(p[61],p[291])/w,
    lip:(dist(p[0],p[13])+dist(p[14],p[17]))/w};};

// 比例差異換算成滑桿值
const GAIN={faceW:500,jaw:700,chin:900,eyeSize:900,eyeGap:600,noseW:900,noseL:500,mouthW:600,lip:900};

// 驗證並縮小上傳圖片
export async function fileToCanvas(file){
  if(!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error('請選擇 JPG、PNG 或 WEBP 圖片');
  if(file.size>15*1024*1024) throw new Error('圖片超過 15MB');
  const bmp=await createImageBitmap(file);
  const k=Math.min(1,720/Math.max(bmp.width,bmp.height));
  const cv=document.createElement('canvas');cv.width=Math.round(bmp.width*k);cv.height=Math.round(bmp.height*k);
  cv.getContext('2d',{willReadFrequently:true}).drawImage(bmp,0,0,cv.width,cv.height);
  return cv;
}

export async function analyze(file,myRatios){
  const cv=await fileToCanvas(file), g=cv.getContext('2d');
  let p=null;for(let i=0;i<3&&!p;i++) p=await detect(cv,cv.width,cv.height);
  const color=(x,y,r=8)=>{const d=g.getImageData(clamp(x-r/2,0,cv.width-r),clamp(y-r/2,0,cv.height-r),r,r).data;
    let s=[0,0,0];for(let i=0;i<d.length;i+=4)for(let j=0;j<3;j++)s[j]+=d[i+j];
    return '#'+s.map(v=>Math.round(v/(d.length/4)).toString(16).padStart(2,'0')).join('');};
  const tone=colorStats(cv);
  if(!p) return {tone,shape:{},skin:color(cv.width/2,cv.height/2,40),hair:color(cv.width/2,cv.height*.12,30),face:false};
  const r=ratios(p), shape={};
  if(myRatios) for(const key in GAIN) shape[key]=Math.round(clamp((r[key]-myRatios[key])*GAIN[key],-100,100));
  return {tone,shape,skin:color(p[50].x,p[50].y),lip:color(p[17].x,(p[14].y+p[17].y)/2,4),
    hair:color(p[10].x,p[10].y-dist(p[10],p[152])*.14),face:true};
}

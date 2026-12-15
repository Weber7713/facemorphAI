// 原髮處理（光頭、修剪、染色、變白）與原創髮型（假髮）
import {S} from './state.js';
import {OVAL,mix,clamp} from './geom.js';

const SW=320;
const mk=()=>document.createElement('canvas');
const work=mk(), wctx=work.getContext('2d',{willReadFrequently:true});
const mcv=mk(), mctx=mcv.getContext('2d',{willReadFrequently:true});
const layer=mk(), lctx=layer.getContext('2d');

export const whiteness=()=>S.age>50?clamp((S.age-50)/25,0,1):0;
export const hairColor=()=>mix(S.ref?.hair&&!S.tint?S.ref.hair:S.hairColor,'#c9c6c2',whiteness());
// 簡易模式的頭髮推估（分割模型無法下載時使用）：回傳以透明度表示頭髮的畫布
export function estimateHair(src,mask,p,f){
  const W=src.width,H=src.height, h=Math.round(SW*H/W), k=SW/W;
  for(const c of [work,mcv,layer]) if(c.width!==SW||c.height!==h){c.width=SW;c.height=h;}
  wctx.drawImage(src,0,0,SW,h); mctx.clearRect(0,0,SW,h); mctx.drawImage(mask,0,0,SW,h);
  const img=wctx.getImageData(0,0,SW,h), px=img.data, m=mctx.getImageData(0,0,SW,h).data;
  // 臉部座標
  const cx=f.c.x*k, cy=f.c.y*k, fw=f.w*k, rx=f.r.x, ry=f.r.y;
  const toLocal=(x,y)=>{const dx=(x-cx)/fw,dy=(y-cy)/fw;return [dx*rx+dy*ry,-dx*ry+dy*rx];};
  const toPixel=(lx,ly)=>[Math.round(cx+(lx*rx-ly*ry)*fw),Math.round(cy+(lx*ry+ly*rx)*fw)];
  const person=i=>m[i*4]*m[i*4+3]/255;
  // 色彩特徵：亮度權重低，避免光影造成誤判
  const feat=i=>{const a=i*4,r=px[a],gg=px[a+1],b=px[a+2];return [(r+gg+b)/6,r-gg,gg-b];};
  const d3=(u,v)=>Math.abs(u[0]-v[0])+Math.abs(u[1]-v[1])*1.6+Math.abs(u[2]-v[2])*1.6;
  const at=q=>clamp(Math.round(q.y*k),0,h-1)*SW+clamp(Math.round(q.x*k),0,SW-1);
  const skins=[50,280,4,151].slice(0,3).map(i=>feat(at(p[i])));
  const skinF=[0,1,2].map(c=>skins.reduce((s,v)=>s+v[c],0)/skins.length);
  const brow=feat(at(p[151]));            // 額頭膚色，避免把額頭當頭髮
  // 在額頭上方與兩側取髮色樣本
  const seeds=[];
  for(const [lx,ly] of [[0,-.82],[-.2,-.8],[.2,-.8],[-.42,-.66],[.42,-.66],[-.53,-.4],[.53,-.4],[0,-.7]]){
    const [x,y]=toPixel(lx,ly); if(x<0||y<0||x>=SW||y>=h) continue;
    const i=y*SW+x; if(person(i)>150&&d3(feat(i),skinF)>22) seeds.push(i);
  }
  // 由樣本向外擴散：顏色相近、屬於人像、且不在臉部中央
  const hairMask=new Uint8Array(SW*h), stack=[...seeds], models=seeds.map(feat);
  const oval=OVAL.map(i=>({x:(f.c.x+(p[i].x-f.c.x)*.95)*k,y:(f.c.y+(p[i].y-f.c.y)*(p[i].y<f.c.y-f.w*.3?1.14:.95))*k}));
  const inFace=(x,y)=>{let c=false;for(let a=0,b=oval.length-1;a<oval.length;b=a++){const u=oval[a],v=oval[b];
    if((u.y>y)!==(v.y>y)&&x<(v.x-u.x)*(y-u.y)/(v.y-u.y)+u.x) c=!c;}return c;};
  seeds.forEach(i=>hairMask[i]=1);
  while(stack.length){
    const i=stack.pop(), x=i%SW, y=(i/SW)|0, here=feat(i);
    for(const [xx,yy] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){
      if(xx<0||yy<0||xx>=SW||yy>=h) continue;
      const j=yy*SW+xx; if(hairMask[j]||person(j)<170) continue;
      const [lx,ly]=toLocal(xx,yy);
      const ax=Math.abs(lx);              // 排除臉部與脖子，避免擴散到皮膚與衣服
      if(ly>1.25||ax>1.05||(ly>-.36&&ax<.5)||(lx*lx/.21+ly*ly/.32<1)||(ly>.6&&ax<.62)) continue;
      const c=feat(j);
      if(inFace(xx,yy)||d3(c,skinF)<20||d3(c,brow)<14||d3(c,here)>30) continue;
      if(!models.some(v=>d3(c,v)<62)) continue;
      hairMask[j]=1; stack.push(j);
    }
  }
  const out=lctx.createImageData(SW,h), o=out.data;
  for(let i=0;i<SW*h;i++) if(hairMask[i]) o[i*4+3]=255;
  lctx.putImageData(out,0,0);
  return layer;
}

// 光頭頭皮：以臉頰膚色畫出圓頂，下緣與額頭柔和銜接
const scalp=mk(), sg=scalp.getContext('2d',{willReadFrequently:true});
let grain=null;
function makeGrain(){const c=mk();c.width=c.height=64;const g=c.getContext('2d'),d=g.createImageData(64,64);let s=5;
  for(let i=0;i<64*64;i++){s=(s*16807)%2147483647;const v=s%2?255:0;d.data.set([v,v,v,s%14],i*4);}g.putImageData(d,0,0);return c;}
export function drawScalp(ctx,p,f){
  const W=ctx.canvas.width,H=ctx.canvas.height;
  if(scalp.width!==W||scalp.height!==H){scalp.width=W;scalp.height=H;}
  const rgb=[0,0,0];
  for(const i of [151,9,9])   // 取額頭中央膚色
   {const d=ctx.getImageData(Math.round(p[i].x)-2,Math.round(p[i].y)-2,4,4).data;
    for(let j=0;j<d.length;j+=4) for(let c=0;c<3;c++) rgb[c]+=d[j+c]/48;}
  const tone=s=>`rgb(${rgb.map(v=>Math.min(255,Math.round(v*s))).join(',')})`;
  sg.setTransform(1,0,0,1,0,0);sg.clearRect(0,0,W,H);
  sg.translate(f.c.x,f.c.y);sg.rotate(f.angle);sg.scale(f.w,f.w);
  sg.beginPath();sg.moveTo(-.5,-.12);
  sg.bezierCurveTo(-.57,-.7,-.38,-.96,0,-.96);sg.bezierCurveTo(.38,-.96,.57,-.7,.5,-.12);sg.closePath();
  const gr=sg.createRadialGradient(-.12,-.66,.02,0,-.46,.62);
  gr.addColorStop(0,tone(1.12));gr.addColorStop(.45,tone(1.01));gr.addColorStop(.8,tone(.92));gr.addColorStop(1,tone(.74));
  sg.shadowColor=tone(.82);sg.shadowBlur=f.w*.025;sg.fillStyle=gr;sg.fill();sg.shadowBlur=0;
  const fade=sg.createLinearGradient(0,-.52,0,-.24);
  fade.addColorStop(0,'rgba(0,0,0,0)');fade.addColorStop(1,'#000');
  sg.globalCompositeOperation='destination-out';sg.fillStyle=fade;sg.fillRect(-1,-.52,2,1);
  // 加上細微膚質顆粒，避免頭皮像一塊色塊
  sg.globalCompositeOperation='source-atop';sg.setTransform(1,0,0,1,0,0);
  grain??=sg.createPattern(makeGrain(),'repeat');sg.fillStyle=grain;sg.fillRect(0,0,W,H);
  sg.globalCompositeOperation='source-over';
  ctx.drawImage(scalp,0,0);
}

// 髮型名稱（3D 模型在 hair3d.js）
export const HAIRS=Object.fromEntries(Object.entries({buzz:'平頭',short:'俐落短髮',side:'西裝油頭',bob:'鮑伯頭',long:'長直髮',wave:'浪漫捲髮',
  pony:'高馬尾',bun:'丸子頭',afro:'爆炸頭',mohawk:'龐克頭'}).map(([k,n])=>[k,{n}]));
export const BANGS={none:'無瀏海',full:'齊瀏海',side:'斜瀏海',air:'空氣瀏海'};
export const usesWig=()=>!!HAIRS[S.hair];
export const baseHairColor=()=>S.ref?.hair&&!S.tint?S.ref.hair:S.hairColor;

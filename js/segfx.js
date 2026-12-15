// 頭髮／人像分割與合成：自然花白、染髮、白眉、修剪、光頭、去背與換背景
// 使用 Google MediaPipe 多類別自拍分割模型（首次使用時下載約 16MB，之後由手機快取）
import {S} from './state.js';
import {BROWS,add,path,soft,clamp} from './geom.js';
import {hexRgb} from './color.js';

export const MODEL_URL='https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
const N=256;
const mk=(w=N,h=N)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};

/* ---------- 模型載入與推論 ---------- */
let seg=null, loading=null, failedAt=0;
export const modelState=()=>seg?'ready':loading?'loading':failedAt?'failed':'idle';
// 先找手機快取（名稱需與 sw.js 的 LIB 相同），沒有才下載並存起來
async function modelBytes(){
  const cache=await globalThis.caches?.open('face-morph-lib-1').catch(()=>null);
  const hit=await cache?.match(MODEL_URL);
  if(hit) return new Uint8Array(await hit.arrayBuffer());
  const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),120000);
  try{
    const res=await fetch(MODEL_URL,{signal:ctl.signal,referrerPolicy:'no-referrer',credentials:'omit'});
    if(!res.ok) throw new Error('HTTP '+res.status);
    const buf=await res.arrayBuffer();
    if(buf.byteLength>1e6) cache?.put(MODEL_URL,new Response(buf.slice(0))).catch(()=>{});
    return new Uint8Array(buf);
  }finally{clearTimeout(timer);}
}
export function loadModel(onStatus=()=>{}){
  if(seg||loading) return loading;
  if(failedAt&&performance.now()-failedAt<60000) return null;   // 失敗後一分鐘內不重試
  loading=(async()=>{
    onStatus('下載頭髮辨識模型（約 16MB，只需一次）…');
    const buf=await modelBytes();
    const {ImageSegmenter}=await import('../vendor/tasks/vision_bundle.mjs');
    seg=await ImageSegmenter.createFromOptions(
      {wasmLoaderPath:'vendor/tasks/vision_wasm_internal.js',wasmBinaryPath:'vendor/tasks/vision_wasm_internal.wasm'},
      {baseOptions:{modelAssetBuffer:buf,delegate:'CPU'},runningMode:'VIDEO',outputConfidenceMasks:true,outputCategoryMask:false});
    failedAt=0;onStatus('頭髮辨識模型已就緒');
  })().catch(e=>{console.warn('分割模型載入失敗',e);failedAt=performance.now();seg=null;
    globalThis.caches?.open('face-morph-lib-1').then(c=>c.delete(MODEL_URL)).catch(()=>{});   // 壞掉的快取不保留
    onStatus('頭髮辨識模型無法下載，暫用簡易模式（效果較差）');}).finally(()=>{loading=null;});
  return loading;
}

// 遮罩：R=頭髮、G=皮膚、B=人像
const maskCv=mk(), mg=maskCv.getContext('2d',{willReadFrequently:true}), maskImg=mg.createImageData(N,N);
const small=mk(), sg=small.getContext('2d',{willReadFrequently:true});
let prev=null, lastTs=0, ready=false;
export function resetSeg(){prev=null;ready=false;plateSeen=false;}

function commit(hair,skin,person){
  const d=maskImg.data, a=prev?.65:1;           // 與前一張混合，避免邊緣閃爍
  prev??=new Float32Array(N*N*3);
  for(let i=0;i<N*N;i++){
    const v=[hair[i],skin[i],person[i]];
    for(let c=0;c<3;c++){const x=prev[i*3+c]+(v[c]-prev[i*3+c])*a;prev[i*3+c]=x;d[i*4+c]=x*255;}
    d[i*4+3]=255;
  }
  mg.putImageData(maskImg,0,0);ready=true;
}
export function runModel(src){
  if(!seg) return false;
  sg.drawImage(src,0,0,N,N);
  lastTs=Math.max(lastTs+1,performance.now());
  seg.segmentForVideo(small,lastTs,res=>{
    const m=res.confidenceMasks;
    if(!m||m.length<6) return;                  // 類別：0背景 1頭髮 2身體皮膚 3臉部皮膚 4衣服 5其他
    const [bg,hair,body,face]=[0,1,2,3].map(i=>m[i].getAsFloat32Array());
    const w=m[0].width,h=m[0].height, H=new Float32Array(N*N),K=new Float32Array(N*N),P=new Float32Array(N*N);
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){
      const i=y*N+x, j=((y*h/N)|0)*w+((x*w/N)|0);
      H[i]=hair[j];K[i]=Math.min(1,body[j]+face[j]);P[i]=1-bg[j];
    }
    commit(H,K,P);
  });
  return true;
}
// 簡易模式：人像遮罩來自舊版分割模型，頭髮由顏色推估
export function setFallbackMask(person,hairCv,f,vw,vh){
  sg.clearRect(0,0,N,N);sg.drawImage(person,0,0,N,N);const pd=sg.getImageData(0,0,N,N).data;
  const H=new Float32Array(N*N),K=new Float32Array(N*N),P=new Float32Array(N*N);
  for(let i=0;i<N*N;i++) P[i]=pd[i*4]*pd[i*4+3]/65025;
  if(hairCv){sg.clearRect(0,0,N,N);sg.drawImage(hairCv,0,0,N,N);const hd=sg.getImageData(0,0,N,N).data;
    for(let i=0;i<N*N;i++) H[i]=hd[i*4+3]/255;}
  // 沒有皮膚分類時，以臉部位置的橢圓（含額頭與脖子）估計皮膚範圍
  sg.clearRect(0,0,N,N);sg.save();sg.scale(N/vw,N/vh);sg.translate(f.c.x,f.c.y);sg.rotate(f.angle);
  sg.fillStyle='#000';sg.beginPath();sg.ellipse(0,0,f.w*.56,f.h*.78,0,0,7);sg.fill();sg.restore();
  const ed=sg.getImageData(0,0,N,N).data;
  for(let i=0;i<N*N;i++) K[i]=(ed[i*4+3]/255)*P[i];
  commit(H,K,P);
}

/* ---------- 眉毛遮罩與背景補丁 ---------- */
const browCv=mk(), bg2=browCv.getContext('2d');
function drawBrowMask(W,H,p,f){
  const k=.5;
  if(browCv.width!==W>>1||browCv.height!==H>>1){browCv.width=W>>1;browCv.height=H>>1;}
  bg2.setTransform(1,0,0,1,0,0);bg2.clearRect(0,0,browCv.width,browCv.height);bg2.setTransform(k,0,0,k,0,0);
  for(const B of BROWS){
    const up=B.up.map(i=>add(p[i],f.up,f.w*.022)), low=B.low.map(i=>add(p[i],f.up,-f.w*.014));
    soft(bg2,f.w*k*.03,'#fff',c=>{path(c,[...up,...low.reverse()]);c.fill();});
  }
}
// 累積看過的背景，用來補掉被移除的頭髮
const plate=mk(2,2), pg=plate.getContext('2d'), only=mk(2,2), og=only.getContext('2d'), inv=mk(), ig=inv.getContext('2d'), tiny=mk(16,12), tg=tiny.getContext('2d');
let plateSeen=false;
function updatePlate(src){
  const W=src.width>>1,H=src.height>>1;
  for(const c of [plate,only]) if(c.width!==W||c.height!==H){c.width=W;c.height=H;plateSeen=false;}
  const d=ig.createImageData(N,N), m=maskImg.data;
  for(let i=0;i<N*N;i++) d.data[i*4+3]=Math.max(m[i*4+2],m[i*4])<50?255:0;   // 只留確定是背景的區域
  ig.putImageData(d,0,0);
  og.clearRect(0,0,W,H);og.drawImage(src,0,0,W,H);
  og.globalCompositeOperation='destination-in';og.drawImage(inv,0,0,W,H);og.globalCompositeOperation='source-over';
  if(!plateSeen){             // 第一張：用周圍背景色漸層填滿看不到的地方
    pg.imageSmoothingQuality='high';
    pg.fillStyle='#777';pg.fillRect(0,0,W,H);
    for(const [w,h] of [[4,3],[12,9],[40,30]]){tiny.width=w;tiny.height=h;tg.drawImage(only,0,0,w,h);for(let i=0;i<6;i++) pg.drawImage(tiny,0,0,W,H);}
    plateSeen=true;
  }
  pg.drawImage(only,0,0);
}

/* ---------- 背景圖 ---------- */
export const BACKGROUNDS={none:'原背景',blur:'景深模糊',white:'證件白',blue:'證件藍',studio:'攝影棚',sunset:'夕陽',sakura:'櫻花散景',night:'城市夜景',sky:'藍天草原',custom:'自選圖片',cut:'去背（透明）'};
const bgCv=mk(720,960), bx=bgCv.getContext('2d');
let bgKey='', custom=null;
export function setCustomBackground(img){custom=img;bgKey='';}
function paintBackground(key,W,H){
  if(bgCv.width!==W||bgCv.height!==H){bgCv.width=W;bgCv.height=H;}
  let seed=11;const r=()=>(seed=(seed*16807)%2147483647)/2147483647;
  const grad=(stops,y0=0,y1=H)=>{const g=bx.createLinearGradient(0,y0,0,y1);stops.forEach((c,i)=>g.addColorStop(i/(stops.length-1),c));bx.fillStyle=g;bx.fillRect(0,0,W,H);};
  const orb=(x,y,rad,col,a)=>{const g=bx.createRadialGradient(x,y,0,x,y,rad);g.addColorStop(0,`rgba(${col},${a})`);g.addColorStop(.65,`rgba(${col},${a*.55})`);g.addColorStop(1,`rgba(${col},0)`);bx.fillStyle=g;bx.beginPath();bx.arc(x,y,rad,0,7);bx.fill();};
  if(key==='white') grad(['#fbfbfb','#ececec']);
  if(key==='blue') grad(['#4f8fd6','#3a74bd']);
  if(key==='studio'){grad(['#4a4652','#211e28']);orb(W*.5,H*.38,W*.75,'200,190,215',.5);}
  if(key==='sunset'){grad(['#2b2a63','#b4517c','#ff9a5c','#ffd28a','#6b3b4e']);orb(W*.72,H*.56,W*.28,'255,236,180',.95);
    for(let i=0;i<30;i++) orb(r()*W,H*(.5+r()*.45),W*(.02+r()*.05),'255,190,120',.35);}
  if(key==='sakura'){grad(['#bfe0f5','#f8dbe6','#e9c3d2']);for(let i=0;i<220;i++) orb(r()*W,r()*H*(i<150?.55:1),W*(.012+r()*.05),r()<.7?'255,170,195':'255,240,245',.55+r()*.35);}
  if(key==='night'){grad(['#070b1f','#1b1c45','#2a2038']);for(let i=0;i<170;i++) orb(r()*W,H*(.3+r()*.65),W*(.008+r()*.04),['255,200,90','120,200,255','255,110,170','255,245,220'][i%4],.3+r()*.55);}
  if(key==='sky'){grad(['#3f8fe0','#a9d8ff','#e6f5ff'],0,H*.66);for(let i=0;i<60;i++) orb(W*(r()*1.2-.1),H*(.08+r()*.3),W*(.05+r()*.1),'255,255,255',.45);
    const g=bx.createLinearGradient(0,H*.66,0,H);g.addColorStop(0,'#8cbf5a');g.addColorStop(1,'#3d7a2e');bx.fillStyle=g;bx.beginPath();bx.moveTo(0,H*.7);bx.quadraticCurveTo(W*.4,H*.6,W,H*.68);bx.lineTo(W,H);bx.lineTo(0,H);bx.fill();}
  if(key==='custom'&&custom){const s=Math.max(W/custom.width,H/custom.height),w=custom.width*s,h=custom.height*s;bx.drawImage(custom,(W-w)/2,(H-h)/2,w,h);}
}

/* ---------- 合成著色器 ---------- */
let R=null;
function setup(){
  const canvas=mk(2,2), gl=canvas.getContext('webgl',{preserveDrawingBuffer:true,premultipliedAlpha:false});
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);
    if(!gl.getShaderParameter(o,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));return o;};
  const pr=gl.createProgram();
  gl.attachShader(pr,sh(gl.VERTEX_SHADER,'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0,1);}'));
  gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,`precision highp float;varying vec2 v;
  uniform sampler2D img,mask,brow,plate,back;
  uniform vec2 res,cen,axR;uniform float fw,grey,dye,meanL,browGrey,cut,removeAll,skinAmt,mode,furAmt,aged;
  uniform vec3 dyeColor,skinColor,browBase;
  float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
  float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
  void main(){
    vec3 c=texture2D(img,v).rgb; vec2 px=1./res;
    // 依顏色相近程度修整遮罩邊緣，讓髮絲邊界貼合原圖
    vec3 m=vec3(0.);float tw=0.;vec3 soften=vec3(0.);
    for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
      vec2 q=v+vec2(float(x),float(y))*(1./256.)*.8;
      vec3 cc=texture2D(img,q).rgb;
      float w=exp(-dot(cc-c,cc-c)*28.)+.02;
      m+=texture2D(mask,q).rgb*w;tw+=w;soften+=cc;
    }
    m/=tw;soften/=25.;
    float l=lum(c);
    vec2 d=v*res-cen; float lx=dot(d,axR)/fw, ly=dot(d,vec2(-axR.y,axR.x))/fw;
    float hair=smoothstep(.12,.75,m.r);
    float person=smoothstep(.25,.75,m.b);
    // 髮絲細節（高通），上色時保留並略為加強
    vec3 around=(texture2D(img,v+vec2(px.x*2.,0)).rgb+texture2D(img,v-vec2(px.x*2.,0)).rgb+texture2D(img,v+vec2(0,px.y*2.)).rgb+texture2D(img,v-vec2(0,px.y*2.)).rgb)*.25;
    float detail=l-lum(around);
    if(grey>0.&&hair>0.){
      // 黑白髮夾雜：雜訊固定在臉部座標上，頭動時跟著走；鬢角白得較早
      float n=noise(vec2(lx*95.+noise(vec2(ly*14.,lx*6.))*3.,ly*26.))*.6+noise(vec2(lx*11.,ly*9.))*.4;
      float side=smoothstep(.34,.52,abs(lx))*.28;
      float t=clamp(grey*1.15+(n-.5)*1.5*(1.-grey*.55)+side*grey-.04,0.,1.);
      float g=clamp(.60+(l-meanL)*1.15+detail*1.3,.10,.92);
      vec3 silver=vec3(g)*vec3(1.01,.99,.965);
      c=mix(c,silver,hair*t*smoothstep(0.,.25,grey));
    }
    if(dye>0.&&hair>0.){
      float base=pow(clamp((l+.04)/(meanL+.04),0.,4.),.75);
      vec3 col=clamp(dyeColor*base+vec3(max(l-meanL-.2,0.))*.5+detail*.6,0.,1.);
      c=mix(c,col,hair*(furAmt>0.?furAmt:.88));
    }
    // 白眉：只改眉毛本身較深的毛，不塗白整塊
    float b=texture2D(brow,v).a;
    if(browGrey>0.&&b>0.){
      float isHair=smoothstep(.05,.24,lum(browBase)-l);
      float g=clamp(.60+(l-.3)*.6+detail*2.2,.28,.84);
      float strand=smoothstep(.2,.75,noise(vec2(lx*150.,ly*150.+lx*60.))+browGrey*.35);
      c=mix(c,vec3(g,g*.985,g*.96),b*isHair*browGrey*(.3+.55*strand));
    }
    if(skinAmt>0.){   // 動物變身時，脖子與身體皮膚也染上毛色
      float sk=smoothstep(.3,.8,m.g);
      float streak=noise(vec2(lx*130.+noise(vec2(lx*20.,ly*20.))*4.,ly*38.))-.5;
      vec3 fur=clamp(skinColor*(.35+l*1.15)*(1.+streak*.45)+detail*.8,0.,1.);
      c=mix(c,fur,sk*skinAmt);
    }
    if(aged>0.){      // 脖子膚色跟臉部老化一致，避免臉黃脖子白
      float nk=smoothstep(.3,.8,m.g)*smoothstep(.42,.66,ly)*aged;
      c=mix(c,mix(vec3(lum(c)),c,.82)*vec3(1.,.955,.88)*(1.+detail*1.5),nk);
    }
    // 修剪或移除原本頭髮
    float gone=removeAll>0.?1.:smoothstep(cut-.04,cut+.04,ly+(noise(vec2(lx*60.,ly*8.))-.5)*.12);
    float wide=smoothstep(.04,.35,m.r);
    if(wide*gone>0.){ c=mix(c,texture2D(plate,v).rgb,wide*gone); person=max(0.,person-wide*gone); }
    float alpha=1.;
    if(mode>0.5){
      float a=max(person,hair*(1.-gone));
      vec3 bgc;
      if(mode<1.5){ vec3 s=vec3(0.);float ws=0.;
        for(int i=0;i<24;i++){float an=float(i)*2.39996,r=sqrt(float(i)+.5)*res.y*.0062;
          vec2 q=v+vec2(cos(an),sin(an))*r*px; float w=1.-texture2D(mask,q).b+.03;
          s+=texture2D(img,q).rgb*w;ws+=w;}
        bgc=s/ws; }
      else bgc=texture2D(back,v).rgb;
      if(mode>2.5){ alpha=a; }
      else {
        float rim=a*(1.-a)*4.;           // 邊緣帶一點背景色光，減少貼圖感
        vec3 fg=mix(c,bgc,rim*.28);
        c=mix(bgc,fg,a);
      }
    }
    gl_FragColor=vec4(c,alpha);
  }`));
  gl.linkProgram(pr);
  if(!gl.getProgramParameter(pr,gl.LINK_STATUS)) throw new Error('合成著色器連結失敗');
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);
  const loc=gl.getAttribLocation(pr,'p');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
  const tex=['img','mask','brow','plate','back'].map((n,i)=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(pr,n),i);return t;});
  const U={};for(const n of ['res','cen','axR','fw','grey','dye','meanL','browGrey','cut','removeAll','skinAmt','mode','furAmt','aged','dyeColor','skinColor','browBase']) U[n]=gl.getUniformLocation(pr,n);
  R={canvas,gl,tex,U};
}
const upload=(i,source)=>{const {gl,tex}=R;gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex[i]);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);};

// 頭髮的平均亮度（供染色與花白保留明暗層次）
let meanL=.25;
function hairMean(){
  const m=maskImg.data, d=sg.getImageData(0,0,N,N).data;let s=0,n=0;
  for(let i=0;i<N*N;i+=3) if(m[i*4]>160){s+=(d[i*4]*.299+d[i*4+1]*.587+d[i*4+2]*.114)/255;n++;}
  if(n>30) meanL+=(s/n-meanL)*.25;
}

// o: {grey,dye(色碼或 null),furAmt,browGrey,cut,removeAll,skin(色碼或 null),skinAmt,background}
export function composite(src,p,f,o){
  if(!ready) return false;
  if(!R) setup();
  const {canvas,gl,U}=R, W=src.width,H=src.height;
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;bgKey='';}
  const mode={none:0,blur:1,cut:3}[o.background]??2;
  const needPlate=o.removeAll||o.cut<9;
  if(needPlate) updatePlate(src);
  if(mode===2){const key=o.background+W+'x'+H;if(key!==bgKey){paintBackground(o.background,W,H);bgKey=key;}}
  if(o.grey||o.dye){sg.drawImage(src,0,0,N,N);hairMean();}
  drawBrowMask(W,H,p,f);
  // 眉毛旁的膚色亮度
  const q=add(p[105],f.up,f.w*.085), bd=src.getContext('2d').getImageData(clamp(q.x-3,0,W-6),clamp(q.y-3,0,H-6),6,6).data;
  let br=[0,0,0];for(let i=0;i<bd.length;i+=4)for(let c=0;c<3;c++)br[c]+=bd[i+c]/36/255;
  gl.viewport(0,0,W,H);
  upload(0,src);upload(1,maskCv);upload(2,browCv);upload(3,needPlate?plate:maskCv);upload(4,mode===2?bgCv:maskCv);
  gl.uniform2f(U.res,W,H);gl.uniform2f(U.cen,f.c.x,f.c.y);gl.uniform2f(U.axR,f.r.x,f.r.y);gl.uniform1f(U.fw,f.w);
  gl.uniform1f(U.grey,o.grey||0);gl.uniform1f(U.dye,o.dye?1:0);gl.uniform3fv(U.dyeColor,hexRgb(o.dye||'#000000'));gl.uniform1f(U.furAmt,o.furAmt||0);
  gl.uniform1f(U.meanL,meanL);gl.uniform1f(U.browGrey,o.browGrey||0);gl.uniform3fv(U.browBase,br);
  gl.uniform1f(U.cut,o.cut);gl.uniform1f(U.removeAll,o.removeAll?1:0);
  gl.uniform3fv(U.skinColor,hexRgb(o.skin||'#000000'));gl.uniform1f(U.skinAmt,o.skin?o.skinAmt:0);
  gl.uniform1f(U.mode,mode);gl.uniform1f(U.aged,o.aged||0);
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  const x=src.getContext('2d');x.clearRect(0,0,W,H);x.drawImage(canvas,0,0);
  return true;
}

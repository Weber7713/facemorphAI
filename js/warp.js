// 臉型與五官變形（WebGL 網格位移）＋磨皮、美白、保留透明背景
import {S,PRESETS} from './state.js';
import {add,sub,mid,clamp} from './geom.js';
import {featureDeformers} from './features.js';
import {STYLES} from './styles.js';
import {ANIMALS} from './avatar.js';

// 合併 風格、性別、年齡、圖片模仿、使用者滑桿
export function shapeParams(){
  const out={};
  const put=(o,k=1)=>{for(const key in o) out[key]=(out[key]||0)+o[key]*k;};
  put(PRESETS[S.preset][1]); put(S.shape); put(STYLES[S.style]?.shape||{},S.styleAmt/100); put(ANIMALS[S.avatar]?.shape||{},S.avatarMix/100); if(S.avatar!=='none') put({lip:-70},S.avatarMix/100); if(S.ref) put(S.ref.shape);
  if(S.gender==='male') put({jaw:55,chin:25,faceW:15,eyeSize:-12,lip:-25,noseW:15});
  if(S.gender==='female') put({jaw:-30,eyeSize:18,lip:25,noseW:-15});
  if(S.age){
    if(S.age<18) put({eyeSize:80,noseL:-80,noseW:-45,chin:-100,cheek:90,jaw:-15,forehead:60,mouthW:-40},clamp((18-S.age)/13,0,1));
    if(S.age>45) put({eyeSize:-22,lip:-50,noseW:30,noseL:25,cheek:-30,jaw:18,mouthW:10},clamp((S.age-45)/40,0,1));
  }
  return out;
}

// 產生變形控制點：放大(s) 或 移動(dx,dy)
export function deformers(p,f){
  const P=shapeParams(), D=[], w=f.w, v=k=>clamp((P[k]||0)/100,-1.3,1.3);
  const down={x:-f.up.x,y:-f.up.y};
  const scale=(c,r,s)=>s&&D.push({x:c.x,y:c.y,r:r*w,s});
  const move=(c,r,dir,amt)=>amt&&D.push({x:c.x,y:c.y,r:r*w,dx:dir.x*amt*w,dy:dir.y*amt*w});
  const left={x:-f.r.x,y:-f.r.y}, right=f.r;
  for(const [i,side] of [[234,left],[454,right]]) move(p[i],.45,side,v('faceW')*.08);
  move(p[172],.4,left,v('jaw')*.085);  move(p[397],.4,right,v('jaw')*.085);
  move(p[152],.38,down,v('chin')*.1);
  move(p[50],.3,left,v('cheek')*.05); move(p[280],.3,right,v('cheek')*.05);
  move(p[10],.5,f.up,v('forehead')*.1);
  const e1=mid(p[33],p[133]), e2=mid(p[263],p[362]);
  scale(e1,.19,v('eyeSize')*.32); scale(e2,.19,v('eyeSize')*.32);
  move(e1,.2,left,v('eyeGap')*.035); move(e2,.2,right,v('eyeGap')*.035);
  move(p[129],.11,left,v('noseW')*.035); move(p[358],.11,right,v('noseW')*.035);
  move(p[1],.2,down,v('noseL')*.045);
  move(p[61],.14,left,v('mouthW')*.05); move(p[291],.14,right,v('mouthW')*.05);
  move(p[0],.11,f.up,v('lip')*.028); move(p[17],.11,down,v('lip')*.032);
  // 年長：眼皮下垂、嘴角下垂、雙下巴兩側鬆弛、鼻頭下垂
  const old=S.age>45?clamp((S.age-45)/40,0,1):0;
  if(old){
    move(p[159],.085,down,old*.012); move(p[386],.085,down,old*.012);
    move(p[105],.16,down,old*.016); move(p[334],.16,down,old*.016);
    move(p[61],.13,down,old*.024); move(p[291],.13,down,old*.024);
    move(p[136],.24,down,old*.05); move(p[365],.24,down,old*.05);
    move(p[205],.22,down,old*.022); move(p[425],.22,down,old*.022);
    move(p[1],.13,down,old*.018); move(p[152],.2,down,old*-.012);
  }
  featureDeformers(D,p,f);
  return D;
}
// 輸出位置 (x,y) 要取樣來源的位移量
export function offsetAt(D,x,y){
  let ox=0,oy=0;
  for(const d of D){
    const ax=x-d.x, ay=y-d.y, t=(ax*ax+ay*ay)/(d.r*d.r); if(t>=1) continue;
    const k=(1-t)*(1-t);
    if(d.su!==undefined){                 // 沿臉部橫軸／縱軸分別縮放
      const a=(ax*d.ux+ay*d.uy)*d.su*k, b=(ay*d.ux-ax*d.uy)*d.sv*k;
      ox-=a*d.ux-b*d.uy;oy-=a*d.uy+b*d.ux;}
    else if(d.s!==undefined){ox-=ax*d.s*k;oy-=ay*d.s*k;} else {ox-=d.dx*k;oy-=d.dy*k;}
  }
  return {x:ox,y:oy};
}
// 把來源特徵點換算到變形後的位置（迭代求反函數）
export function warpPoints(D,pts){
  return pts.map(q=>{let a=q;for(let i=0;i<4;i++){const o=offsetAt(D,a.x,a.y);a=sub(q,o);}return {...a,z:q.z};});
}

const NX=60,NY=80;
export function createRenderer(){
  const canvas=document.createElement('canvas');
  const gl=canvas.getContext('webgl',{preserveDrawingBuffer:true,premultipliedAlpha:false});
  if(!gl) throw new Error('此裝置不支援 WebGL');
  const sh=(t,src)=>{const s=gl.createShader(t);gl.shaderSource(s,src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));return s;};
  const prog=gl.createProgram();
  gl.attachShader(prog,sh(gl.VERTEX_SHADER,
    'attribute vec2 pos,uv;varying vec2 v;void main(){v=uv;gl_Position=vec4(pos.x*2.-1.,1.-pos.y*2.,0,1);}'));
  gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,`precision mediump float;varying vec2 v;
    uniform sampler2D img,mask;uniform vec2 px;uniform float smoothK,white,gray;
    void main(){
      vec3 c=texture2D(img,v).rgb; float m=texture2D(mask,v).a;
      if(smoothK>0.&&m>0.01){           // 保邊磨皮
        vec3 sum=c;float tw=1.;
        for(int i=0;i<16;i++){float a=float(i)*2.39996,r=(float(i)+1.)*.55;
          vec3 s=texture2D(img,v+vec2(cos(a),sin(a))*r*px).rgb;
          float w=max(0.,1.-distance(s,c)*5.);sum+=s*w;tw+=w;}
        c=mix(c,sum/tw,m*smoothK);
      }
      c=mix(c,c+(1.-c)*.28,white*m);
      c=mix(c,vec3(dot(c,vec3(.3,.59,.11)))*vec3(1.02,.99,.96),gray*m);
      gl_FragColor=vec4(c,texture2D(img,v).a);
    }`));
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw new Error('著色器連結失敗');
  gl.useProgram(prog);
  const idx=[];
  for(let y=0;y<NY;y++)for(let x=0;x<NX;x++){const a=y*(NX+1)+x,b=a+NX+1;idx.push(a,a+1,b,a+1,b+1,b);}
  const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(idx),gl.STATIC_DRAW);
  const data=new Float32Array((NX+1)*(NY+1)*4), vb=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,vb);
  ['pos','uv'].forEach((n,i)=>{const l=gl.getAttribLocation(prog,n);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,2,gl.FLOAT,false,16,i*8);});
  const tex=unitNo=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+unitNo);gl.bindTexture(gl.TEXTURE_2D,t);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);return t;};
  const t0=tex(0), t1=tex(1);
  const U=n=>gl.getUniformLocation(prog,n);
  gl.uniform1i(U('img'),0);gl.uniform1i(U('mask'),1);

  return {canvas,render(src,mask,D,fx){
    const W=src.width,H=src.height;
    if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
    gl.viewport(0,0,W,H);
    let n=0;
    for(let j=0;j<=NY;j++)for(let i=0;i<=NX;i++){
      const u=i/NX,v=j/NY,edge=i===0||j===0||i===NX||j===NY;
      const o=edge?{x:0,y:0}:offsetAt(D,u*W,v*H);
      data[n++]=u;data[n++]=v;data[n++]=u+o.x/W;data[n++]=v+o.y/H;
    }
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,t0);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,t1);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mask);
    gl.uniform2f(U('px'),1/W,1/H);
    for(const k of ['smoothK','white','gray']) gl.uniform1f(U(k),fx[k]||0);
    gl.drawElements(gl.TRIANGLES,idx.length,gl.UNSIGNED_SHORT,0);
  }};
}

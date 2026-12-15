// 半臉面具（歌劇魅影風）：貼合在臉部 3D 網格上，保留眼睛開孔、隨表情與轉頭移動
// 材質在標準臉部 UV 上繪製，再依您臉上的光影加上金屬反光
import {UV,TRIS} from './data/facemesh.js';
import {clamp} from './geom.js';

export const MASKS={none:'不戴',phantom:'銀色半臉面具',gold:'金色鏤花面具',venetian:'威尼斯黑金面具'};
const N=1024, P=i=>[UV[i][0]*N,UV[i][1]*N];
// 面具範圍（沿臉部中線到單側臉頰）與眼睛開孔
const AREA=[10,151,9,8,168,6,197,195,5,4,2,203,205,187,147,123,116,127,162,21,54,103,67,109];
const EYE=[33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7];

function paint(type){
  const c=document.createElement('canvas');c.width=c.height=N;const g=c.getContext('2d');
  const poly=ids=>{g.beginPath();ids.map(P).forEach(([x,y],i)=>g[i?'lineTo':'moveTo'](x,y));g.closePath();};
  const grad=(a,b,stops)=>{const q=g.createLinearGradient(...a,...b);stops.forEach(([t,col])=>q.addColorStop(t,col));return q;};
  poly(AREA);
  g.fillStyle=type==='gold'?grad([0,0],[N,N],[[0,'#fff2b8'],[.35,'#d9a93a'],[.7,'#f6dc86'],[1,'#a8761d']])
    :type==='venetian'?'#e9e2d2':grad([0,0],[N,N],[[0,'#e8ebf0'],[.4,'#aeb4be'],[.75,'#d3d8df'],[1,'#7b8390']]);
  g.fill();g.save();poly(AREA);g.clip();
  if(type==='venetian'){            // 黑金菱格
    g.fillStyle='#16130f';for(let y=-N;y<N*2;y+=44)for(let x=-N;x<N*2;x+=44){
      if(((x+y)/44)%2===0) continue;g.beginPath();g.moveTo(x+22,y);g.lineTo(x+44,y+22);g.lineTo(x+22,y+44);g.lineTo(x,y+22);g.fill();}
    g.globalAlpha=.8;g.fillStyle=grad([0,0],[N,N],[[0,'#f3d37a'],[1,'#b8862b']]);g.fillRect(N*.1,N*.5,N*.5,N*.06);g.globalAlpha=1;
  }
  if(type==='gold'){                // 鏤花紋
    g.strokeStyle='#8a5f14';g.lineWidth=5;g.globalAlpha=.7;
    for(let i=0;i<14;i++){const [x,y]=P(EYE[(i*3)%16]);g.beginPath();g.arc(x,y,40+i*24,0,7);g.stroke();}
    g.globalAlpha=1;
  }
  g.restore();
  g.save();g.globalCompositeOperation='destination-out';g.shadowColor='#000';g.shadowBlur=8;g.shadowOffsetX=4000;   // 挖出眼睛
  const pts=EYE.map(P),cx=pts.reduce((s,q)=>s+q[0],0)/16,cy=pts.reduce((s,q)=>s+q[1],0)/16;
  g.beginPath();pts.forEach(([x,y],i)=>g[i?'lineTo':'moveTo'](cx+(x-cx)*1.28-4000,cy+(y-cy)*1.5));g.closePath();g.fill();g.restore();
  poly(AREA);g.strokeStyle=type==='gold'?'#7a5210':'#3a3e46';g.lineWidth=7;g.stroke();    // 邊緣
  return c;
}

let R=null;
function setup(){
  const cv=document.createElement('canvas'), gl=cv.getContext('webgl',{premultipliedAlpha:true});
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);
    if(!gl.getShaderParameter(o,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));return o;};
  const pr=gl.createProgram();
  gl.attachShader(pr,sh(gl.VERTEX_SHADER,'attribute vec2 pos,uv;varying vec2 v,s;void main(){v=uv;s=pos;gl_Position=vec4(pos.x*2.-1.,1.-pos.y*2.,0,1);}'));
  gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,`precision mediump float;varying vec2 v,s;uniform sampler2D img,tex;uniform vec2 px;uniform float mean;
    float lum(vec3 c){return dot(c,vec3(.3,.59,.11));}
    void main(){
      vec4 m=texture2D(tex,v);
      vec3 b=vec3(0.);for(int i=0;i<10;i++){float a=float(i)*.628;b+=texture2D(img,s+vec2(cos(a),sin(a))*px*9.).rgb;}
      float shade=clamp(lum(b/10.)/mean,.5,1.3);
      float curve=smoothstep(.2,1.,abs(v.x-.5)*2.4);          // 靠臉側較暗，中線與鼻樑較亮
      float spec=pow(clamp(1.-abs(v.y-.42)*3.,0.,1.),3.)*.25;
      vec3 c=m.rgb*(.4+.5*shade)*(1.1-.35*curve)+spec;
      float a=m.a;gl_FragColor=vec4(clamp(c,0.,1.)*a,a);
    }`));
  gl.linkProgram(pr);gl.useProgram(pr);
  const buf=(d,t=gl.ARRAY_BUFFER)=>{const b=gl.createBuffer();gl.bindBuffer(t,b);gl.bufferData(t,d,gl.STATIC_DRAW);return b;};
  const attr=(n,s,b)=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);const l=gl.getAttribLocation(pr,n);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,s,gl.FLOAT,false,0,0);};
  attr('uv',2,buf(new Float32Array(UV.flat())));
  const pb=buf(new Float32Array(UV.length*2));attr('pos',2,pb);buf(new Uint16Array(TRIS),gl.ELEMENT_ARRAY_BUFFER);
  const tex=u=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+u);gl.bindTexture(gl.TEXTURE_2D,t);
    for(const q of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,q,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);return t;};
  const video=tex(0),mt=tex(1);gl.uniform1i(gl.getUniformLocation(pr,'img'),0);gl.uniform1i(gl.getUniformLocation(pr,'tex'),1);
  R={cv,gl,pb,video,mt,type:'',pos:new Float32Array(UV.length*2),U:n=>gl.getUniformLocation(pr,n)};
}
export function drawMask(ctx,p,type){
  if(!MASKS[type]||type==='none') return;
  if(!R) setup();
  const {cv,gl,pos}=R, W=ctx.canvas.width,H=ctx.canvas.height;
  if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
  for(let i=0;i<UV.length;i++){pos[i*2]=p[i].x/W;pos[i*2+1]=p[i].y/H;}
  gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindBuffer(gl.ARRAY_BUFFER,R.pb);gl.bufferSubData(gl.ARRAY_BUFFER,0,pos);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,R.mt);
  if(R.type!==type){R.type=type;gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,paint(type));}
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,R.video);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,ctx.canvas);
  gl.uniform2f(R.U('px'),1/W,1/H);gl.uniform1f(R.U('mean'),.5);
  gl.drawElements(gl.TRIANGLES,TRIS.length,gl.UNSIGNED_SHORT,0);
  ctx.save();ctx.shadowColor='rgba(0,0,0,.45)';ctx.shadowBlur=W*.012;ctx.shadowOffsetY=W*.004;ctx.drawImage(cv,0,0);ctx.restore();
}

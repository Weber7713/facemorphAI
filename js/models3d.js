// 飾品 3D 模型（程式產生的原創幾何與材質；單位：臉寬 = 1）
import * as THREE from '../vendor/three/three.module.js';
const V3=(x,y,z)=>new THREE.Vector3(x,y,z);

// 攝影棚環境光，讓金屬與鏡片有真實反光
export function makeEnvironment(renderer){
  const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');
  const sky=g.createLinearGradient(0,0,0,256);sky.addColorStop(0,'#d9e2f0');sky.addColorStop(.5,'#8d8690');sky.addColorStop(1,'#2e2622');
  g.fillStyle=sky;g.fillRect(0,0,512,256);
  for(const [x,y,w,h,col] of [[60,40,90,60,'#ffffff'],[300,30,50,110,'#fff6e8'],[430,70,40,40,'#cfe0ff'],[190,100,16,70,'#ffffff']]){
    g.fillStyle=col;g.shadowColor=col;g.shadowBlur=25;g.fillRect(x,y,w,h);}
  const t=new THREE.CanvasTexture(c);t.mapping=THREE.EquirectangularReflectionMapping;t.colorSpace=THREE.SRGBColorSpace;
  const pm=new THREE.PMREMGenerator(renderer), env=pm.fromEquirectangular(t).texture;pm.dispose();t.dispose();return env;
}
let weave=null;
function noise(){        // 布料織紋凹凸
  if(weave) return weave;
  const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),d=g.createImageData(128,128);
  for(let i=0;i<d.data.length;i+=4){const x=(i/4)%128,y=(i/512)|0,v=110+((x+y)%4<2?40:0)+Math.random()*50;d.data.set([v,v,v,255],i);}
  g.putImageData(d,0,0);weave=new THREE.CanvasTexture(c);weave.wrapS=weave.wrapT=THREE.RepeatWrapping;weave.repeat.set(10,10);return weave;
}
const M=(o)=>new THREE.MeshPhysicalMaterial(o);
const metal=(color,rough=.22)=>M({color,metalness:1,roughness:rough});
const gold=()=>metal(0xf0c36a), plastic=c=>M({color:c,roughness:.18,clearcoat:1,clearcoatRoughness:.08});
const cloth=c=>M({color:c,roughness:.92,sheen:1,sheenColor:new THREE.Color(c).offsetHSL(0,0,.25),bumpMap:noise(),bumpScale:2});
const pearl=()=>M({color:0xf6efe6,roughness:.16,clearcoat:1,iridescence:.7,iridescenceIOR:1.6});
const gem=c=>M({color:c,metalness:.35,roughness:.03,clearcoat:1,flatShading:true,transparent:true,opacity:.92,envMapIntensity:2.2});
const mesh=(geo,mat,x=0,y=0,z=0)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);return m;};
const ball=(r,mat,x,y,z)=>mesh(new THREE.SphereGeometry(r,24,18),mat,x,y,z);
const tube=(pts,r,mat,closed=false)=>mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts,closed),Math.max(24,pts.length*10),r,10,closed),mat);

// ---- 眼鏡 ----
function outline(type,s,d){          // 單邊鏡框輪廓；s=-1 左、1 右
  const pts=[];
  for(let i=0;i<48;i++){
    const a=i/48*Math.PI*2, c=Math.cos(a), n=Math.sin(a); let x,y;
    const sq=(v,e)=>Math.sign(v)*Math.abs(v)**e;
    if(type==='round'){x=c*.165;y=n*.155;}
    else if(type==='square'){x=sq(c,.45)*.18;y=sq(n,.5)*.12;}
    else if(type==='sun'){x=sq(c,.65)*.19;y=(n>0?sq(n,.6)*.115:sq(n,.95)*.15);}
    else if(type==='cat'){x=c*.185;y=n*.11+(c*s>0&&n>0?(c*s)**3*.09:0);}
    else {const t=a;x=.0105*16*Math.sin(t)**3;y=.0105*(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))+.02;}
    pts.push(new THREE.Vector2(x*d/.33,y*d/.33));
  }
  return pts;
}
export function buildGlasses(type){
  const g=new THREE.Group(), thin=type==='round'||type==='heart';
  const frame=type==='round'?gold():type==='heart'?plastic(0xe0407a):type==='cat'?plastic(0x6d1238):plastic(0x14110f);
  const lens=type==='sun'?M({color:0x10161f,metalness:.65,roughness:.04,transparent:true,opacity:.86,envMapIntensity:1.8,depthWrite:false})
    :M({color:type==='heart'?0xff6fa8:0xbfd8ff,roughness:0,metalness:.1,transparent:true,opacity:type==='heart'?.28:.09,envMapIntensity:2.5,clearcoat:1,depthWrite:false});
  const half=.23, size=.30;
  for(const s of [-1,1]){
    const pts=outline(type,s,size), cx=s*half;
    const curve=pts.map(q=>V3(cx+q.x,q.y,-q.x*q.x*.55-(q.x*s>0?q.x*s*.12:0)));   // 鏡框有弧度
    g.add(tube(curve,thin?.0085:.0165,frame,true));
    const geo=new THREE.ShapeGeometry(new THREE.Shape(pts)), pos=geo.attributes.position;
    for(let i=0;i<pos.count;i++){const x=pos.getX(i);pos.setZ(i,-x*x*.55-(x*s>0?x*s*.12:0)+.006);}
    geo.computeVertexNormals();
    const l=mesh(geo,lens,cx,0,0);l.renderOrder=2;g.add(l);
    // 鏡腳：由鏡框外側往後彎到耳朵
    const ox=s*(half+(type==='square'||type==='sun'?.185:.165)*size/.33);
    g.add(tube([V3(ox,.035,-.04),V3(s*.49,.04,-.12),V3(s*.525,.035,-.36),V3(s*.53,0,-.50),V3(s*.50,-.11,-.56)],thin?.008:.013,frame));
    g.add(ball(.02,frame,ox,.035,-.04));
    g.add(ball(.016,M({color:0xffffff,transparent:true,opacity:.6,roughness:.1}),s*.065,-.07,-.04));   // 鼻墊
  }
  g.add(tube([V3(-.09,.035,0),V3(0,.07,.012),V3(.09,.035,0)],thin?.008:.014,frame));
  return g;
}
// ---- 耳環（原點為耳垂，向下懸掛） ----
export function buildEarring(type){
  const g=new THREE.Group(), au=gold();
  if(type==='stud'){g.add(ball(.034,pearl(),0,0,.012));g.add(mesh(new THREE.TorusGeometry(.031,.006,10,32),au,0,0,.004));}
  if(type==='hoop'){g.add(ball(.012,au,0,0,0));const h=mesh(new THREE.TorusGeometry(.085,.0125,16,64),au,0,-.085,0);h.rotation.y=.45;g.add(h);}
  if(type==='drop'){
    g.add(ball(.02,au,0,0,.01));for(let i=1;i<5;i++)g.add(ball(.0075,au,0,-i*.019,.01));
    g.add(ball(.017,pearl(),0,-.105,.01));
    const pr=[[0,0],[.018,-.012],[.042,-.06],[.045,-.085],[.03,-.11],[0,-.122]].map(([x,y])=>new THREE.Vector2(x,y));
    g.add(mesh(new THREE.LatheGeometry(pr.reverse(),10),gem(0x7fc6ff),0,-.12,.01));
    g.add(mesh(new THREE.TorusGeometry(.014,.004,8,20),au,0,-.12,.01));
  }
  if(type==='tassel'){
    g.add(ball(.033,au,0,0,.01));g.add(mesh(new THREE.CylinderGeometry(.02,.034,.045,20),au,0,-.052,.01));
    const silk=M({color:0xc4195f,roughness:.45,sheen:1,sheenColor:new THREE.Color(0xff9ac0)});
    for(let i=0;i<26;i++){const a=i*2.4,r=.006+.025*((i*7)%11)/11,x=Math.cos(a)*r,z=Math.sin(a)*r+.01;
      g.add(tube([V3(x*.5,-.07,z),V3(x,-.14,z),V3(x*1.5+Math.sin(i)*.006,-.25-(i%5)*.006,z)],.0035,silk));}
  }
  return g;
}
// ---- 帽子與髮飾（頭部座標） ----
function bow(){
  const g=new THREE.Group(), satin=M({color:0xd81e62,roughness:.34,sheen:1,sheenColor:new THREE.Color(0xff8fb8),clearcoat:.3});
  for(const s of [-1,1]){
    const sh=new THREE.Shape();sh.moveTo(0,0);sh.bezierCurveTo(s*.08,.1,s*.26,.17,s*.27,.05);sh.bezierCurveTo(s*.29,-.06,s*.24,-.16,s*.14,-.11);sh.bezierCurveTo(s*.07,-.07,s*.03,-.03,0,0);
    const l=mesh(new THREE.ExtrudeGeometry(sh,{depth:.025,bevelEnabled:true,bevelSize:.014,bevelThickness:.02,bevelSegments:5,curveSegments:24}),satin);
    l.rotation.y=-s*.28;g.add(l);
    g.add(tube([V3(s*.02,-.02,.02),V3(s*.09,-.12,.05),V3(s*.08,-.24,.03)],.022,satin));
  }
  const knot=ball(.052,satin,0,0,.03);knot.scale.set(1,1.15,.8);g.add(knot);
  g.position.set(.34,.88,.30);g.rotation.set(-.3,.35,-.22);return g;
}
function wreath(){
  const g=new THREE.Group(), leaf=M({color:0x4d8a4f,roughness:.55}), stem=M({color:0x5d4a2a,roughness:.8});
  const colors=[0xff93bd,0xfff4ee,0xbfa0ff,0xffc2a1], ring=a=>V3(Math.sin(a)*.57,.66+Math.cos(a)*.08,-.07+Math.cos(a)*.66);
  g.add(tube(Array.from({length:24},(_,i)=>ring(i/24*Math.PI*2)),.014,stem,true));
  for(let i=0;i<20;i++){
    const a=i/20*Math.PI*2, f=new THREE.Group(), col=M({color:colors[i%4],roughness:.6,sheen:.8,sheenColor:new THREE.Color(0xffffff),side:THREE.DoubleSide});
    f.position.copy(ring(a));f.lookAt(f.position.x*3,f.position.y+.5,(f.position.z+.07)*3-.07);
    const n=5+i%3, size=.8+(i*7%5)*.1;
    for(let k=0;k<n;k++){const b=k/n*Math.PI*2+i, pe=ball(.042,col,Math.cos(b)*.042,Math.sin(b)*.042,.012);pe.scale.set(1.15,.78,.3);pe.rotation.set(Math.sin(b)*.45,-Math.cos(b)*.45,b);f.add(pe);}
    f.add(ball(.022,M({color:0xf2b320,roughness:.7}),0,0,.026));
    for(const s of [-1,1]){const lf=ball(.05,leaf,s*.075,-.02,-.012);lf.scale.set(1.25,.5,.12);lf.rotation.z=s*.5;f.add(lf);}
    f.scale.setScalar(size);g.add(f);
  }
  return g;
}
function crown(){
  const g=new THREE.Group(), au=metal(0xf2c25b,.18), seg=96, pos=[], idx=[];
  for(let i=0;i<=seg;i++){const a=i/seg*Math.PI*2, top=.1+.13*Math.max(0,1-Math.abs((i%16)-8)/6)**1.4;
    pos.push(Math.sin(a)*.27,0,Math.cos(a)*.27, Math.sin(a)*.31,top,Math.cos(a)*.31);}
  for(let i=0;i<seg;i++){const a=i*2;idx.push(a,a+2,a+1,a+1,a+2,a+3);}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals();
  au.side=THREE.DoubleSide;g.add(mesh(geo,au));
  for(const [y,r] of [[0,.27],[.055,.279]]){const t=mesh(new THREE.TorusGeometry(r,.013,12,72),au,0,y,0);t.rotation.x=Math.PI/2;g.add(t);}
  for(let i=0;i<6;i++){const a=(8+i*16)/seg*Math.PI*2;g.add(ball(.026,pearl(),Math.sin(a)*.31,.238,Math.cos(a)*.31));
    const j=mesh(new THREE.OctahedronGeometry(.036),gem(i%2?0x1e63d6:0xc9143d),Math.sin(a)*.288,.03,Math.cos(a)*.288);j.scale.set(.85,1.1,.6);j.rotation.y=a;g.add(j);}
  g.scale.setScalar(1.08);g.position.set(0,1.05,.04);g.rotation.x=-.12;return g;
}
function band(){
  const g=new THREE.Group(), arc=[];
  for(let i=0;i<=20;i++){const a=Math.PI*(.04+i/20*.92);arc.push(V3(Math.cos(a)*.62,.22+Math.sin(a)*.89,.06));}
  g.add(tube(arc,.026,M({color:0x3b2352,roughness:.35,sheen:1,sheenColor:new THREE.Color(0xa888ff)})));
  const curve=new THREE.CatmullRomCurve3(arc);
  for(let i=0;i<=26;i++){const q=curve.getPoint(.04+i/26*.92);g.add(ball(.021+(i%3?0:.009),pearl(),q.x*1.03,q.y+.02,q.z+.014));}
  return g;
}
function cap(){
  const g=new THREE.Group(), navy=cloth(0x1f3f7a);navy.side=THREE.DoubleSide;
  const dome=mesh(new THREE.SphereGeometry(1,48,24,0,Math.PI*2,0,Math.PI/2),navy);dome.scale.set(.54,.48,.60);g.add(dome);
  for(let i=0;i<6;i++){const a=i/6*Math.PI*2+Math.PI/6, pts=[];
    for(let k=0;k<=8;k++){const t=k/8*Math.PI/2;pts.push(V3(Math.sin(a)*Math.cos(t)*.543,Math.sin(t)*.483,Math.cos(a)*Math.cos(t)*.603));}
    g.add(tube(pts,.004,M({color:0x3d62a5,roughness:.8})));}
  const sh=new THREE.Shape();sh.absellipse(0,0,.46,.34,0,Math.PI,false);sh.quadraticCurveTo(0,.11,.46,0);
  const brim=mesh(new THREE.ExtrudeGeometry(sh,{depth:.02,bevelEnabled:true,bevelSize:.008,bevelThickness:.008,bevelSegments:3,curveSegments:48}),cloth(0x172f5c));
  const pos=brim.geometry.attributes.position;
  for(let i=0;i<pos.count;i++){const x=pos.getX(i);pos.setZ(i,pos.getZ(i)+x*x*.45);}brim.geometry.computeVertexNormals();
  brim.rotation.x=Math.PI/2+.24;brim.position.set(0,.02,.50);g.add(brim);
  g.add(ball(.035,navy,0,.485,0));
  g.scale.set(1.08,1.12,1.14);g.position.set(0,.60,-.07);g.rotation.x=-.05;return g;
}
function santa(){
  const g=new THREE.Group(), red=cloth(0xb80f22), fur=M({color:0xf8f6f2,roughness:1,sheen:1,sheenColor:new THREE.Color(0xffffff)});
  const geo=new THREE.CylinderGeometry(.04,.54,.85,48,24,true), pos=geo.attributes.position;
  for(let i=0;i<pos.count;i++){const t=(pos.getY(i)+.425)/.85, bend=t*t;
    pos.setXYZ(i,pos.getX(i)*(1+Math.sin(t*19)*.015)+bend*.55,pos.getY(i)-bend*t*.38,pos.getZ(i)*(1+Math.sin(t*23)*.02));}
  geo.computeVertexNormals();red.side=THREE.DoubleSide;g.add(mesh(geo,red,0,.43,0));
  const tuft=new THREE.IcosahedronGeometry(.045,1), n=420, inst=new THREE.InstancedMesh(tuft,fur,n+90), m=new THREE.Object3D();
  const rnd=i=>{const v=Math.sin(i*91.7)*43758.5;return v-Math.floor(v)-.5;};
  for(let i=0;i<n;i++){const a=i/n*Math.PI*2;m.position.set(Math.sin(a)*.545+rnd(i)*.04,rnd(i+7)*.11,Math.cos(a)*.545+rnd(i+13)*.04);
    m.rotation.set(rnd(i+1)*6,rnd(i+2)*6,0);m.scale.setScalar(.75+rnd(i+3)*.5);m.updateMatrix();inst.setMatrixAt(i,m.matrix);}
  for(let i=0;i<90;i++){const y=1-2*(i+.5)/90,r=Math.sqrt(1-y*y),a=i*2.4;m.position.set(.55+Math.cos(a)*r*.085,.47+y*.085,Math.sin(a)*r*.085);
    m.scale.setScalar(.8);m.updateMatrix();inst.setMatrixAt(n+i,m.matrix);}
  g.add(inst);g.scale.set(1.08,1.05,1.2);g.position.set(0,.64,-.07);g.rotation.x=-.10;return g;
}
export const buildHeadwear=type=>({bow,flower:wreath,crown,band,cap,santa})[type]();

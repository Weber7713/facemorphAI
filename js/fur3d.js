// 動物的 3D 耳朵與鼻子（座標以臉寬為 1，頭部座標系）
import * as THREE from '../vendor/three/three.module.js';
import {ANIMALS} from './avatar.js';

const col=h=>new THREE.Color(h);
let seed=9;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;

// 耳朵輪廓 outline(t)：高度 t(0~1) 時的半寬與中心偏移
const SHAPES={
  cat:{h:.36,w:.19,out:t=>(1-t**1.6),curl:.09},
  fox:{h:.46,w:.20,out:t=>(1-t**1.45),curl:.10,tip:'dark'},
  tiger:{h:.25,w:.17,out:t=>Math.sqrt(Math.max(0,1-t*t)),curl:.07},
  bear:{h:.22,w:.17,out:t=>Math.sqrt(Math.max(0,1-t*t)),curl:.07},
  panda:{h:.23,w:.17,out:t=>Math.sqrt(Math.max(0,1-t*t)),curl:.07,color:'dark',inner:'dark'},
  rabbit:{h:.78,w:.13,out:t=>Math.sin(Math.PI*(.22+t*.78))**.7,curl:.07},
  pig:{h:.27,w:.18,out:t=>(1-t**1.8),curl:.08,flop:1},
  dog:{h:.56,w:.18,out:t=>Math.sin(Math.PI*(.16+t*.84))**.55,curl:.05,color:'dark',inner:'fur',hang:1}};

function surface(s,shrink,depth){          // 杯狀曲面
  const NU=16,NV=20,pos=[],idx=[];
  for(let j=0;j<=NV;j++){const t=j/NV, hw=s.w*s.out(t)*shrink;
    for(let i=0;i<=NU;i++){const u=i/NU*2-1;
      pos.push(u*hw,(s.hang?-1:1)*(t*s.h*(shrink<1?.86:1)+(shrink<1?.02:0)),(u*u-.6)*s.curl*(1-t*.5)+depth+(s.flop?t*t*.14:0));}}
  for(let j=0;j<NV;j++)for(let i=0;i<NU;i++){const a=j*(NU+1)+i,b=a+NU+1;idx.push(a,a+1,b,a+1,b+1,b);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
  return g;
}
function hairs(geo,color,count,len,up){    // 表面細毛
  const p=geo.attributes.position, n=geo.index.array, v=[], c=[], base=col(color);
  const A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),q=new THREE.Vector3();
  for(let i=0;i<count;i++){
    const t=(rnd()*n.length/3|0)*3;A.fromBufferAttribute(p,n[t]);B.fromBufferAttribute(p,n[t+1]);C.fromBufferAttribute(p,n[t+2]);
    let a=rnd(),b=rnd();if(a+b>1){a=1-a;b=1-b;}
    q.copy(A).addScaledVector(B.clone().sub(A),a).addScaledVector(C.clone().sub(A),b);
    const L=len*(.5+rnd()), shade=.75+rnd()*.55;
    v.push(q.x,q.y,q.z+.004,q.x*(1+L*1.6)+(rnd()-.5)*L*.7,q.y+up*L*(.5+rnd()),q.z+L*(.25+rnd()*.5));
    for(let k=0;k<2;k++) c.push(base.r*shade*(k?1.2:1),base.g*shade*(k?1.2:1),base.b*shade*(k?1.2:1));
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
  return new THREE.LineSegments(g,new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.9}));
}
const matte=c=>new THREE.MeshStandardMaterial({color:col(c),roughness:.95,side:THREE.DoubleSide,envMapIntensity:.45});

// 回傳左右耳朵群組（原點在耳根）
export function buildEar(type){
  seed=9+type.length;
  const a=ANIMALS[type], s=SHAPES[type], g=new THREE.Group();
  const outer=s.color==='dark'?a.dark:a.fur, innerC=s.inner==='dark'?'#35313a':s.inner==='fur'?a.fur:type==='pig'?'#e58a93':'#e7aaa6';
  const og=surface(s,1,0), ig=surface(s,.62,.014), up=s.hang?-1:1;
  g.add(new THREE.Mesh(og,matte(outer)),new THREE.Mesh(ig,matte(innerC)));
  if(type!=='pig'){g.add(hairs(og,outer,1500,.045,up),hairs(ig,s.inner==='dark'?a.dark:a.light,160,.05,up));}
  if(s.tip==='dark'){const tg=surface({...s,h:s.h*.34,w:s.w*s.out(.66),out:t=>1-t},1,.01);tg.translate(0,s.h*.66,0);
    g.add(new THREE.Mesh(tg,matte(a.dark)),hairs(tg,a.dark,400,.035,1));}
  return g;
}
// 鼻子：原點在鼻尖
export function buildNose(type){
  const g=new THREE.Group();
  const gloss=c=>new THREE.MeshStandardMaterial({color:col(c),roughness:.32,metalness:0,envMapIntensity:.8});
  const ball=(x,y,z,sx,sy,sz,m)=>{const b=new THREE.Mesh(new THREE.SphereGeometry(1,24,18),m);b.position.set(x,y,z);b.scale.set(sx,sy,sz);g.add(b);return b;};
  if(type==='pig'){
    const skin=new THREE.MeshStandardMaterial({color:col('#eea0a4'),roughness:.6,envMapIntensity:.5});
    const d=new THREE.Mesh(new THREE.CylinderGeometry(.13,.145,.09,32),skin);d.rotation.x=Math.PI/2;d.scale.set(1.12,1,.82);d.position.z=-.01;g.add(d);
    for(const s of [-1,1]) ball(s*.048,0,.037,.022,.036,.012,gloss('#7a3440'));
  } else {
    const colors={cat:'#c96d76',rabbit:'#e08a98',tiger:'#8a4a44'}, m=gloss(colors[type]||'#231a1a');
    const big=type==='dog'||type==='bear'?1.3:type==='rabbit'?.7:1;
    const geo=new THREE.SphereGeometry(1,32,24), p=geo.attributes.position;
    for(let i=0;i<p.count;i++){const y=p.getY(i);p.setX(i,p.getX(i)*(.72+.34*y));}      // 上寬下窄
    geo.computeVertexNormals();
    const n=new THREE.Mesh(geo,m);n.scale.set(.085*big,.052*big,.05*big);g.add(n);
    for(const s of [-1,1]) ball(s*.033*big,-.006,.042*big,.012*big,.009*big,.008,gloss('#0d0808'));
    ball(0,-.075*big,.0,.006,.038,.01,gloss('#4a2e2a'));                                    // 人中
  }
  return g;
}
// 耳根位置與角度
export const EAR_POS={cat:[.34,.64,.30],fox:[.34,.63,.34],tiger:[.40,.62,.40],bear:[.40,.62,.42],panda:[.40,.62,.42],rabbit:[.20,.72,.16],pig:[.40,.60,.55],dog:[.47,.60,.30]};

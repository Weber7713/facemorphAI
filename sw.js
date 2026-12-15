// 離線快取（版本更新時請同步修改 CACHE 名稱；函式庫有變動才改 LIB）
const CACHE='face-morph-v1.5.6', LIB='face-morph-lib-1';
const FILES=['./', 'index.html', 'css/style.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'js/accessories.js', 'js/capture.js', 'js/gemini/api.js', 'js/gemini/keys.js', 'js/gemini/models.js', 'js/gemini/panel.js', 'js/gemini/tasks.js', 'js/geom.js', 'js/hair.js', 'js/main.js', 'js/nim.js', 'js/nimlive.js', 'js/reference.js', 'js/retouch.js', 'js/state.js', 'js/tracker.js', 'js/ui.js', 'js/warp.js', 'js/models3d.js', 'js/aging.js', 'js/hair3d.js', 'js/data/facemesh.js', 'js/gemini/keydialog.js', 'js/gemini/photo.js', 'js/segfx.js', 'js/anime.js', 'js/mask.js', 'js/color.js', 'js/styles.js', 'js/features.js', 'js/fur3d.js', 'js/avatar.js'];
// 小型函式庫先存好（大型 wasm／data 於實際使用時才下載）
const BASE_LIB=['vendor/face_mesh/face_mesh.js', 'vendor/selfie/selfie_segmentation.js', 'vendor/faceapi/face-api.js', 'vendor/three/three.module.js', 'vendor/three/three.core.js', 'vendor/three/LICENSE', 'vendor/tasks/vision_bundle.mjs', 'vendor/tasks/vision_wasm_internal.js', 'models/age_gender_model-weights_manifest.json', 'models/age_gender_model.bin', 'models/tiny_face_detector_model-weights_manifest.json', 'models/tiny_face_detector_model.bin'];
const MODEL='https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
const addLib=()=>caches.open(LIB).then(c=>Promise.all(BASE_LIB.map(f=>c.match(f).then(r=>r||c.add(f)))));
self.addEventListener('install',e=>e.waitUntil(Promise.all([caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))),addLib()]).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('face-morph-')&&n!==CACHE&&n!==LIB).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET') return;
  if(u.origin===location.origin&&u.pathname.startsWith('/api/')) return;
  // 頭髮分割模型（Google 官方網址）：下載一次後由快取提供
  if(u.href===MODEL) return e.respondWith(caches.match(MODEL).then(r=>r||fetch(e.request).then(res=>{
    if(res.ok){const copy=res.clone();e.waitUntil(caches.open(LIB).then(c=>c.put(MODEL,copy)).catch(()=>{}));}return res;})));
  if(u.origin!==location.origin) return;
  const cached=()=>caches.match(e.request,{ignoreSearch:true});
  const save=(name,res)=>{if(res.status===200){const copy=res.clone();e.waitUntil(caches.open(name).then(c=>c.put(e.request,copy)).catch(()=>{}));}return res;};
  // 函式庫與模型：先用快取，沒有才下載（只下載這支手機實際用到的版本）
  if(/\/(vendor|models)\//.test(u.pathname)) return e.respondWith(cached().then(r=>r||fetch(e.request).then(res=>save(LIB,res))));
  // 程式檔：先抓網路新版，離線才用快取
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(res=>res.ok?save(CACHE,res):cached().then(r=>r||res)).catch(cached));
});

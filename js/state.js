// 全域狀態與所有可選項目
export const VERSION = '1.5.8';

export const SHAPE_KEYS = [
  ['faceW','臉寬'],['jaw','下顎寬度'],['chin','下巴長度'],['cheek','臉頰豐潤'],['forehead','額頭高度'],
  ['eyeSize','眼睛大小'],['eyeGap','眼距'],['noseW','鼻翼寬度'],['noseL','鼻子長度'],['mouthW','嘴巴寬度'],['lip','嘴唇厚度']
];

const defaults = () => ({
  age: 0,            // 0 表示維持原本年齡
  gender: 'none',
  shape: {},         // 使用者自訂五官（-100 ~ 100）
  preset: 'none',
  smooth: 30, white: 0,
  bangs: 'none', hair: 'own', hairColor: '#3b2a20', tint: false, hairLen: 100, hairSize: 100,
  brow: 'own', browColor: '#3a2a22',
  foundation: 0, blush: 0, blushColor: '#ff6f8a', shadow: 0, shadowColor: '#a0527a',
  lashes: 'none', liner: 0, lip: 0, lipColor: '#c8344f', lens: 0, lensColor: '#5b7fa8',
  glasses: 'none', mask: 'none', earring: 'none', headwear: 'none',
  avatar: 'none', avatarMix: 100,
  faceType: 'none', eyeType: 'none', noseType: 'none', earType: 'none',
  style: 'none', styleAmt: 100,          // 畫風與強度
  nimInterval: 10, nimMix: 85,           // 即時視訊 NIM 更新間隔(秒)與畫面融合度
  background: 'none',                    // 背景：none 原背景、cut 去背…
  toneAmt: 100,                           // 圖片模仿的色調強度
  ref: null          // 由上傳圖片分析出的參數
});

export const S = defaults();
export function resetState(){ Object.assign(S, defaults()); }

// 臉型風格（原創風格名稱，不模仿特定真人）
export const PRESETS = {
  none:['原本',{}],
  melon:['瓜子臉巨星',{jaw:-60,chin:30,eyeSize:25,noseW:-25,cheek:-20}],
  idol:['韓系偶像',{faceW:-30,jaw:-45,eyeSize:40,noseW:-35,lip:15,forehead:10}],
  deep:['混血深邃',{eyeSize:20,eyeGap:-25,noseL:20,noseW:-20,lip:25,jaw:-15}],
  classic:['古典鵝蛋臉',{faceW:-15,jaw:-20,chin:10,mouthW:-20,forehead:20}],
  hero:['硬漢影帝',{jaw:55,chin:35,faceW:15,eyeSize:-15,noseW:15}],
  baby:['娃娃臉',{chin:-45,cheek:45,eyeSize:45,noseL:-30,mouthW:-20}],
  round:['圓圓臉',{faceW:35,cheek:60,chin:-30,jaw:25}]
};

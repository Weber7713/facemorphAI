// NVIDIA NIM API 用戶端：透過後端代理呼叫，KEY 僅存在伺服器記憶體或環境變數（12 小時有效，每分鐘上限 45 RPM）
let sessionToken = '';
let lastQuota = {
  configured: false,
  expired: false,
  source: 'none',
  ttlHours: 12,
  expiresAt: null,
  remainingMs: 0,
  rpmLimit: 45,
  rpmUsed: 0,
  rpmRemaining: 45,
  resetInMs: 0,
};

function authHeaders(extra = {}) {
  const headers = { ...extra };
  if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;
  return headers;
}

async function apiFetch(url, options = {}) {
  const opts = { credentials: 'same-origin', cache: 'no-store', ...options };
  let res = await fetch(url, opts);
  if (res.status === 502 || res.status === 503 || res.status === 504) {
    await new Promise((r) => setTimeout(r, 700));
    res = await fetch(url, opts);
  }
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  return { res, data, text };
}

let backendCheck = { checked: false, reachable: false, status: 0 };

export function getNimQuota() {
  if (lastQuota.configured && lastQuota.expiresAt) {
    const remainingMs = Math.max(0, lastQuota.expiresAt - Date.now());
    if (remainingMs === 0) {
      lastQuota = { ...lastQuota, configured: false, expired: true, remainingMs: 0 };
      sessionToken = '';
    } else {
      lastQuota = { ...lastQuota, remainingMs };
    }
  }
  return lastQuota;
}

export function formatRemainingTime(ms) {
  if (!ms || ms <= 0) return '已過期';
  const totalMin = Math.floor(ms / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return hours > 0 ? `${hours} 小時 ${mins} 分` : `${Math.max(1, mins)} 分鐘`;
}

export function nimStatusText() {
  const q = getNimQuota();
  if (backendCheck.checked && !backendCheck.reachable) {
    return `此網址目前未連線到後端伺服器（狀態檢查 HTTP ${backendCheck.status || '失敗'}），無法使用 NVIDIA NIM。`;
  }
  if (!q.configured) {
    return q.expired
      ? 'NVIDIA NIM API KEY 已失效，請重新輸入。'
      : '尚未設定 NVIDIA NIM API KEY（上限 45 RPM）。';
  }
  return `NVIDIA NIM 已啟用（可用 ${q.rpmRemaining}/${q.rpmLimit} RPM）`;
}

export async function refreshNimStatus() {
  try {
    const { res, data } = await apiFetch('/api/nim/status', {
      method: 'GET',
      headers: authHeaders(),
    });
    if (res.ok && typeof data.configured === 'boolean') {
      backendCheck = { checked: true, reachable: true, status: res.status };
      lastQuota = data;
      if (!lastQuota.configured) sessionToken = '';
    } else {
      backendCheck = { checked: true, reachable: false, status: res.status };
    }
  } catch {
    backendCheck = { checked: true, reachable: false, status: 0 };
  }
  return getNimQuota();
}

function httpErr(res, data, fallback) {
  if (data.error) return data.error;
  if (res.status === 405) {
    const origin = typeof location !== 'undefined' ? location.origin : '';
    if (!backendCheck.reachable) {
      return `目前網址（${origin}）只提供靜態網頁、未啟動 Node.js 後端（HTTP 405；狀態檢查 HTTP ${backendCheck.status || '失敗'}）。請於 AI Studio 開發預覽開啟，或執行 node server.js 啟動完整伺服器。`;
    }
    return `目前網址（${origin}）的後端 GET 正常，但 POST 請求被中間代理或環境阻擋（HTTP 405）。`;
  }
  return `${fallback}（HTTP ${res.status}）`;
}

export async function saveNimKey(apiKey) {
  const trimmed = String(apiKey || '').trim();
  if (!/^nvapi-[A-Za-z0-9_-]{20,200}$/.test(trimmed)) {
    throw new Error('NVIDIA NIM API KEY 格式不正確（需以 nvapi- 開頭，勿含空白或換行）');
  }
  const { res, data } = await apiFetch('/api/nim/key', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey: trimmed }),
  });
  if (!res.ok) {
    if (res.status === 405) await refreshNimStatus();
    throw new Error(httpErr(res, data, '設定 NVIDIA NIM KEY 失敗'));
  }
  backendCheck = { checked: true, reachable: true, status: res.status };
  sessionToken = data.token || '';
  if (data.quota) lastQuota = data.quota;
  return getNimQuota();
}

export async function clearNimKey() {
  try {
    const { data } = await apiFetch('/api/nim/key', {
      method: 'DELETE',
      headers: authHeaders(),
    });
    sessionToken = '';
    if (data.quota) lastQuota = data.quota;
    else await refreshNimStatus();
  } catch {
    sessionToken = '';
  }
  return getNimQuota();
}

export async function testNimKey() {
  const { res, data } = await apiFetch('/api/nim/test', {
    method: 'POST',
    headers: authHeaders(),
  });
  if (data.quota) lastQuota = data.quota;
  if (!res.ok) {
    if (res.status === 405) await refreshNimStatus();
    throw new Error(httpErr(res, data, '測試失敗'));
  }
  return data;
}

function canvasToJpegDataUrl(sourceCanvas, maxSide = 1024) {
  const w = sourceCanvas.width || 512;
  const h = sourceCanvas.height || 512;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const cw = Math.max(64, Math.round(w * scale));
  const ch = Math.max(64, Math.round(h * scale));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  c.getContext('2d').drawImage(sourceCanvas, 0, 0, cw, ch);
  return c.toDataURL('image/jpeg', 0.92);
}

export async function generateNimStyle(sourceCanvas, style, { strength = 100, extra = '' } = {}) {
  const image = canvasToJpegDataUrl(sourceCanvas, 1024);
  const { res, data } = await apiFetch('/api/nim/style', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ style, strength, extra, image }),
  });
  if (data.quota) lastQuota = data.quota;
  if (!res.ok) {
    if (res.status === 405) await refreshNimStatus();
    if (res.status === 401 && data.quota && !data.quota.configured) sessionToken = '';
    throw new Error(httpErr(res, data, 'NVIDIA NIM 生成失敗'));
  }
  const bin = atob(data.imageBase64);
  const bytes = Uint8Array.from(bin, (x) => x.charCodeAt(0));
  return new Blob([bytes], { type: data.mimeType || 'image/jpeg' });
}

export async function runNimCommand(command, systemPrompt) {
  const { res, data } = await apiFetch('/api/nim/chat', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ command, systemPrompt }),
  });
  if (data.quota) lastQuota = data.quota;
  if (!res.ok) {
    if (res.status === 405) await refreshNimStatus();
    throw new Error(httpErr(res, data, 'NVIDIA NIM 處理失敗'));
  }
  return { json: data.json, model: data.model, keyName: 'NVIDIA NIM' };
}

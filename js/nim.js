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
  if (!q.configured) {
    return q.expired
      ? 'NVIDIA NIM KEY 已超過 12 小時有效期限，請重新輸入。'
      : '尚未設定 NVIDIA NIM API KEY（有效期限 12 小時・上限 45 RPM）。';
  }
  const ttlText = formatRemainingTime(q.remainingMs);
  return `NVIDIA NIM 已啟用（剩餘效期 ${ttlText}・可用 ${q.rpmRemaining}/${q.rpmLimit} RPM）`;
}

export async function refreshNimStatus() {
  try {
    const res = await fetch('/api/nim/status', {
      method: 'GET',
      cache: 'no-store',
      headers: authHeaders(),
    });
    if (res.ok) {
      lastQuota = await res.json();
      if (!lastQuota.configured) sessionToken = '';
    }
  } catch {
    // ignore transient network errors during status check
  }
  return getNimQuota();
}

export async function saveNimKey(apiKey) {
  const res = await fetch('/api/nim/key', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '設定 NVIDIA NIM KEY 失敗');
  sessionToken = data.token || '';
  if (data.quota) lastQuota = data.quota;
  return getNimQuota();
}

export async function clearNimKey() {
  const res = await fetch('/api/nim/key', {
    method: 'DELETE',
    headers: authHeaders(),
  });
  sessionToken = '';
  const data = await res.json().catch(() => ({}));
  if (data.quota) lastQuota = data.quota;
  else await refreshNimStatus();
  return getNimQuota();
}

export async function testNimKey() {
  const res = await fetch('/api/nim/test', {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (data.quota) lastQuota = data.quota;
  if (!res.ok) throw new Error(data.error || `測試失敗（${res.status}）`);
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
  const res = await fetch('/api/nim/style', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ style, strength, extra, image }),
  });
  const data = await res.json().catch(() => ({}));
  if (data.quota) lastQuota = data.quota;
  if (!res.ok) {
    if (res.status === 401 && data.quota && !data.quota.configured) sessionToken = '';
    throw new Error(data.error || `NVIDIA NIM 生成失敗（${res.status}）`);
  }
  const bin = atob(data.imageBase64);
  const bytes = Uint8Array.from(bin, (x) => x.charCodeAt(0));
  return new Blob([bytes], { type: data.mimeType || 'image/jpeg' });
}

export async function runNimCommand(command, systemPrompt) {
  const res = await fetch('/api/nim/chat', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ command, systemPrompt }),
  });
  const data = await res.json().catch(() => ({}));
  if (data.quota) lastQuota = data.quota;
  if (!res.ok) throw new Error(data.error || `NVIDIA NIM 處理失敗（${res.status}）`);
  return { json: data.json, model: data.model, keyName: 'NVIDIA NIM' };
}

import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const NIM_TTL_HOURS = Math.min(12, Math.max(1, Number(process.env.NVIDIA_NIM_TTL_HOURS) || 12));
const NIM_TTL_MS = NIM_TTL_HOURS * 60 * 60 * 1000;
const SESSION_TTL_HOURS = 12;
const SESSION_TTL_MS = SESSION_TTL_HOURS * 60 * 60 * 1000;
const NIM_RPM_LIMIT = 45;
const NIM_WINDOW_MS = 60 * 1000;
const NIM_GENAI_URL = 'https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.2-klein-4b';
const NIM_MODELS_URL = 'https://integrate.api.nvidia.com/v1/models';
const NIM_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

const STYLE_PROMPTS = {
  star: 'Transform this portrait into a classic Hollywood magazine star glamour photograph ("Be A Star" style). Professional studio key lighting, flawless editorial skin, glamorous hair and makeup, crisp shallow depth of field, timeless iconic celebrity portrait aesthetic while faithfully preserving the person\'s exact facial identity, features, and pose.',
  cg3d: 'Transform this portrait into a vibrant 3D animated movie character ("3D Cartoon" style). Sculpted smooth stylized 3D CGI textures, large expressive glossy eyes, charming stylized facial proportions, soft subsurface skin shading, cinematic rim lighting, lush depth-of-field background, while preserving the person\'s recognizable likeness, hair, expression, and pose.',
  fantasy: 'Transform this portrait into an epic Fantasy Avatar illustration. Stylized semi-3D digital fantasy character art, luminous skin, glowing eyes, subtle ornate fantasy attire and collar details, magical warm-and-violet rim lighting with floating embers and bokeh, while faithfully preserving the person\'s facial identity, expression, and pose.',
  sketch: 'Transform this portrait into a refined hand-drawn graphite pencil sketch on a pure white paper background. Crisp realistic pencil linework, delicate cross-hatching and smooth tonal shading, rich dark graphite hair and eyes, clean white paper margins fading naturally at the shoulders, strictly monochrome black-and-white pencil drawing preserving the exact likeness and expression.',
  handdrawn: 'Transform this portrait into a warm Japanese hand-drawn anime film illustration (Studio Ghibli inspired aesthetic). Soft hand-painted watercolor background, gentle warm sunlight, clean delicate ink outlines, expressive anime eyes and soft cel-shaded colors, nostalgic cinematic warmth while keeping the person\'s likeness, pose, and hair.',
  kpop: 'Transform this portrait into a stylized 3D K-Pop Demon Hunters action-animation movie character. Bold stylized 3D animation look, vivid neon magenta-purple and electric cyan rim lighting, glossy vibrant hair highlights, sharp charismatic eyes, sleek modern idol styling, moody luminous night background while preserving the person\'s facial likeness and expression.',
  classic: 'Transform this portrait into a heartwarming Classic 3D Cartoon animated feature film character. Soft rounded appealing 3D facial geometry, large warm expressive eyes, silky sculpted hair, golden-hour natural sunlight, joyful cinematic charm while faithfully keeping the person\'s likeness, expression, and pose.',
  toon2d: 'Transform this portrait into a polished modern 2D Cartoon character illustration. Clean expressive dark outlines, vibrant smooth digital cel-shading, glossy stylized eyes, warm studio highlights, soft simple background while preserving the person\'s likeness, hairstyle, glasses or accessories, and expression.',
  painting: 'Transform this portrait into a luminous Beauty Painting digital oil portrait. Soft painterly brushstrokes, glowing porcelain skin with subtle editorial highlights, expressive soulful eyes, rich warm studio chiaroscuro lighting, refined fine-art canvas finish while faithfully preserving the person\'s exact likeness and features.',
  hero: 'Transform this portrait into an American comic-book Superhero movie poster illustration. Dramatic high-contrast rim lighting, bold heroic styling, dynamic cinematic atmosphere, rich color grading while faithfully preserving the person\'s facial identity, expression, and pose.',
};

// In-memory session store for user-provided NIM keys (12-hour TTL) and optional env key
const nimSessions = new Map();
const envKeyRaw = (process.env.NVIDIA_NIM_API_KEY || '').trim();
const envKeyState = envKeyRaw
  ? { key: envKeyRaw, createdAt: Date.now(), expiresAt: Date.now() + NIM_TTL_MS }
  : null;

// Sliding-window 45 RPM limiter
const rpmTimestamps = [];

function pruneRpm(now = Date.now()) {
  while (rpmTimestamps.length && now - rpmTimestamps[0] >= NIM_WINDOW_MS) {
    rpmTimestamps.shift();
  }
}

function pruneExpiredSessions(now = Date.now()) {
  for (const [token, entry] of nimSessions.entries()) {
    if (now >= entry.expiresAt) nimSessions.delete(token);
  }
}

function getActiveCredential(req) {
  const now = Date.now();
  pruneExpiredSessions(now);
  const auth = req.get('authorization') || '';
  const match = auth.match(/^Bearer\s+([a-f0-9]{32,96})$/i);
  if (match) {
    const session = nimSessions.get(match[1]);
    if (session && now < session.expiresAt) {
      return { key: session.key, expiresAt: session.expiresAt, source: 'session' };
    }
    return { key: null, expiresAt: null, source: 'expired-session' };
  }
  if (envKeyState && now < envKeyState.expiresAt) {
    return { key: envKeyState.key, expiresAt: envKeyState.expiresAt, source: 'env' };
  }
  return { key: null, expiresAt: envKeyState ? envKeyState.expiresAt : null, source: envKeyState ? 'expired-env' : 'none' };
}

function getQuotaInfo(cred) {
  const now = Date.now();
  pruneRpm(now);
  const rpmUsed = rpmTimestamps.length;
  const rpmRemaining = Math.max(0, NIM_RPM_LIMIT - rpmUsed);
  const resetInMs = rpmUsed > 0 ? Math.max(0, NIM_WINDOW_MS - (now - rpmTimestamps[0])) : 0;
  const remainingMs = cred.key && cred.expiresAt ? Math.max(0, cred.expiresAt - now) : 0;
  return {
    configured: Boolean(cred.key),
    expired: cred.source === 'expired-session' || cred.source === 'expired-env',
    source: cred.key ? cred.source : 'none',
    ttlHours: NIM_TTL_HOURS,
    expiresAt: cred.key ? cred.expiresAt : null,
    remainingMs,
    rpmLimit: NIM_RPM_LIMIT,
    rpmUsed,
    rpmRemaining,
    resetInMs,
  };
}

function reserveRpmSlot() {
  const now = Date.now();
  pruneRpm(now);
  if (rpmTimestamps.length >= NIM_RPM_LIMIT) {
    const retryAfterMs = Math.max(1000, NIM_WINDOW_MS - (now - rpmTimestamps[0]));
    return { ok: false, retryAfterSec: Math.ceil(retryAfterMs / 1000) };
  }
  rpmTimestamps.push(now);
  return { ok: true };
}

function formatNimAuthError(status, detail = '') {
  if (/Missing dot delimiter|Invalid JWT/i.test(detail)) {
    return 'NVIDIA NIM 金鑰驗證失敗（401）：此 KEY 已過期、無效，或您的 NVIDIA Build 帳號尚未啟用「Public API Endpoints」權限，請至 build.nvidia.com 重新申請或確認帳號權限。';
  }
  if (status === 401 || status === 403) {
    return 'NVIDIA NIM API KEY 無效、權限不足或已過期';
  }
  return '';
}

app.disable('x-powered-by');
app.use('/api/nim', express.json({ limit: '10mb' }));
app.use('/api/nim', (err, _req, res, next) => {
  if (err) {
    return res.status(err.status || 400).json({ error: '請求格式錯誤或圖片過大' });
  }
  next();
});

app.get('/api/nim/status', (req, res) => {
  const cred = getActiveCredential(req);
  res.json(getQuotaInfo(cred));
});

app.post('/api/nim/key', (req, res) => {
  const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  if (!/^nvapi-[A-Za-z0-9_-]{20,200}$/.test(apiKey)) {
    return res.status(400).json({ error: 'NVIDIA NIM API KEY 格式不正確（需以 nvapi- 開頭）' });
  }
  const now = Date.now();
  pruneExpiredSessions(now);
  // Keep in-memory session table bounded
  if (nimSessions.size >= 100) {
    const oldestKey = nimSessions.keys().next().value;
    if (oldestKey) nimSessions.delete(oldestKey);
  }
  const token = crypto.randomBytes(24).toString('hex');
  const expiresAt = now + SESSION_TTL_MS;
  nimSessions.set(token, { key: apiKey, createdAt: now, expiresAt });
  res.json({
    token,
    quota: {
      ...getQuotaInfo({ key: apiKey, expiresAt, source: 'session' }),
      ttlHours: SESSION_TTL_HOURS,
    },
  });
});

app.delete('/api/nim/key', (req, res) => {
  const auth = req.get('authorization') || '';
  const match = auth.match(/^Bearer\s+([a-f0-9]{32,96})$/i);
  if (match) nimSessions.delete(match[1]);
  const cred = getActiveCredential({ get: () => '' });
  res.json({ ok: true, quota: getQuotaInfo(cred) });
});

app.post('/api/nim/test', async (req, res) => {
  const cred = getActiveCredential(req);
  if (!cred.key) {
    const expired = cred.source.startsWith('expired');
    return res.status(401).json({
      error: expired ? 'NVIDIA NIM API KEY 已失效，請重新輸入' : '請先設定 NVIDIA NIM API KEY',
      quota: getQuotaInfo(cred),
    });
  }
  const slot = reserveRpmSlot();
  if (!slot.ok) {
    res.setHeader('Retry-After', String(slot.retryAfterSec));
    return res.status(429).json({
      error: `已達每分鐘 ${NIM_RPM_LIMIT} 次（45 RPM）呼叫上限，請 ${slot.retryAfterSec} 秒後再試`,
      retryAfterSec: slot.retryAfterSec,
      quota: getQuotaInfo(cred),
    });
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const [modelsRes, authRes] = await Promise.all([
      fetch(NIM_MODELS_URL, { method: 'GET', signal: ctl.signal, headers: { Accept: 'application/json' } }),
      fetch(NIM_CHAT_URL, {
        method: 'POST',
        signal: ctl.signal,
        headers: {
          Authorization: `Bearer ${cred.key}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
          max_tokens: 1,
          messages: [{ role: 'user', content: 'hi' }],
        }),
      }),
    ]);
    if (!authRes.ok) {
      const errData = await authRes.json().catch(() => ({}));
      const detail = errData?.detail || errData?.error?.message || '';
      const authMsg = formatNimAuthError(authRes.status, detail);
      return res.status(authRes.status === 401 || authRes.status === 403 ? 401 : 502).json({
        error: authMsg || `NVIDIA NIM 連線失敗（${authRes.status}）${detail ? '：' + detail.slice(0, 120) : ''}`,
        quota: getQuotaInfo(cred),
      });
    }
    const data = await modelsRes.json().catch(() => ({}));
    const count = Array.isArray(data?.data) ? data.data.length : 0;
    res.json({ ok: true, modelCount: count, quota: getQuotaInfo(cred) });
  } catch (err) {
    res.status(504).json({
      error: err?.name === 'AbortError' ? 'NVIDIA NIM 連線逾時' : '無法連線至 NVIDIA NIM 服務',
      quota: getQuotaInfo(cred),
    });
  } finally {
    clearTimeout(timer);
  }
});

app.post('/api/nim/style', async (req, res) => {
  const cred = getActiveCredential(req);
  if (!cred.key) {
    const expired = cred.source.startsWith('expired');
    return res.status(401).json({
      error: expired ? 'NVIDIA NIM API KEY 已失效，請重新輸入' : '請先設定 NVIDIA NIM API KEY',
      quota: getQuotaInfo(cred),
    });
  }

  const style = typeof req.body?.style === 'string' ? req.body.style.trim() : '';
  const extra = typeof req.body?.extra === 'string' ? req.body.extra.trim().slice(0, 200) : '';
  const image = typeof req.body?.image === 'string' ? req.body.image.trim() : '';

  if (!Object.hasOwn(STYLE_PROMPTS, style)) {
    return res.status(400).json({ error: '請先選擇一種畫風（例如 3D卡通、奇幻頭像、鉛筆素描、手繪動畫等）' });
  }
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 8 * 1024 * 1024) {
    return res.status(400).json({ error: '圖片格式或大小不符規定' });
  }

  const slot = reserveRpmSlot();
  if (!slot.ok) {
    res.setHeader('Retry-After', String(slot.retryAfterSec));
    return res.status(429).json({
      error: `已達每分鐘 ${NIM_RPM_LIMIT} 次（45 RPM）呼叫上限，請 ${slot.retryAfterSec} 秒後再試`,
      retryAfterSec: slot.retryAfterSec,
      quota: getQuotaInfo(cred),
    });
  }

  const prompt = extra ? `${STYLE_PROMPTS[style]} Additional detail: ${extra}` : STYLE_PROMPTS[style];

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 90000);
  try {
    const upstream = await fetch(NIM_GENAI_URL, {
      method: 'POST',
      signal: ctl.signal,
      headers: {
        Authorization: `Bearer ${cred.key}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt,
        image,
        width: 1024,
        height: 1024,
        steps: 4,
        seed: 0,
        samples: 1,
      }),
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const detail = typeof data?.detail === 'string'
        ? data.detail
        : typeof data?.error?.message === 'string'
          ? data.error.message
          : typeof data?.title === 'string'
            ? data.title
            : '';
      const authMsg = formatNimAuthError(upstream.status, detail);
      if (authMsg) {
        return res.status(401).json({
          error: authMsg,
          quota: getQuotaInfo(cred),
        });
      }
      if (upstream.status === 429) {
        return res.status(429).json({
          error: 'NVIDIA NIM 上游速率或額度受限，請稍候再試',
          quota: getQuotaInfo(cred),
        });
      }
      return res.status(502).json({
        error: `NVIDIA NIM 生成失敗（${upstream.status}）${detail ? '：' + detail.slice(0, 120) : ''}`,
        quota: getQuotaInfo(cred),
      });
    }

    const artifact = Array.isArray(data?.artifacts) ? data.artifacts[0] : null;
    if (artifact?.finishReason === 'CONTENT_FILTERED') {
      return res.status(422).json({
        error: '圖片被安全過濾機制阻擋，請換一張正面清晰照片再試',
        quota: getQuotaInfo(cred),
      });
    }
    const b64 = artifact?.base64 || data?.data?.[0]?.b64_json || data?.image || '';
    if (!b64 || typeof b64 !== 'string') {
      return res.status(502).json({
        error: 'NVIDIA NIM 未回傳圖片資料',
        quota: getQuotaInfo(cred),
      });
    }

    const cleanB64 = b64.replace(/^data:image\/\w+;base64,/, '');
    const mimeType = cleanB64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg';
    res.json({
      imageBase64: cleanB64,
      mimeType,
      model: 'black-forest-labs/flux.2-klein-4b',
      quota: getQuotaInfo(cred),
    });
  } catch (err) {
    res.status(504).json({
      error: err?.name === 'AbortError' ? 'NVIDIA NIM 生成逾時，請稍後再試' : '無法連線至 NVIDIA NIM 服務',
      quota: getQuotaInfo(cred),
    });
  } finally {
    clearTimeout(timer);
  }
});

app.post('/api/nim/chat', async (req, res) => {
  const cred = getActiveCredential(req);
  if (!cred.key) {
    const expired = cred.source.startsWith('expired');
    return res.status(401).json({
      error: expired ? 'NVIDIA NIM API KEY 已失效，請重新輸入' : '請先設定 NVIDIA NIM API KEY',
      quota: getQuotaInfo(cred),
    });
  }
  const command = typeof req.body?.command === 'string' ? req.body.command.trim().slice(0, 200) : '';
  const systemPrompt = typeof req.body?.systemPrompt === 'string' ? req.body.systemPrompt.slice(0, 4000) : '';
  if (!command) {
    return res.status(400).json({ error: '請輸入造型描述' });
  }

  const slot = reserveRpmSlot();
  if (!slot.ok) {
    res.setHeader('Retry-After', String(slot.retryAfterSec));
    return res.status(429).json({
      error: `已達每分鐘 ${NIM_RPM_LIMIT} 次（45 RPM）呼叫上限，請 ${slot.retryAfterSec} 秒後再試`,
      retryAfterSec: slot.retryAfterSec,
      quota: getQuotaInfo(cred),
    });
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    const upstream = await fetch(NIM_CHAT_URL, {
      method: 'POST',
      signal: ctl.signal,
      headers: {
        Authorization: `Bearer ${cred.key}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
        temperature: 0.3,
        max_tokens: 600,
        messages: [
          {
            role: 'system',
            content: `${systemPrompt}\n只輸出單一合法 JSON 物件，格式為 {"reply":"...","age":0,"settings":{...}}，不要輸出 Markdown 程式碼區塊或額外文字。`,
          },
          { role: 'user', content: `依使用者要求產生造型設定：${command}` },
        ],
      }),
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const detail = data?.detail || data?.error?.message || '';
      const authMsg = formatNimAuthError(upstream.status, detail);
      return res.status(authMsg ? 401 : 502).json({
        error: authMsg || `NVIDIA NIM 呼叫失敗（${upstream.status}）`,
        quota: getQuotaInfo(cred),
      });
    }
    const content = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return res.status(502).json({ error: 'NVIDIA NIM 回傳格式無法解析', quota: getQuotaInfo(cred) });
    }
    const parsed = JSON.parse(jsonMatch[0]);
    res.json({ json: parsed, model: 'nvidia/nemotron-3.5-super-vl-120b-a12b', quota: getQuotaInfo(cred) });
  } catch (err) {
    res.status(504).json({
      error: err?.name === 'AbortError' ? 'NVIDIA NIM 回應逾時' : 'NVIDIA NIM 處理失敗',
      quota: getQuotaInfo(cred),
    });
  } finally {
    clearTimeout(timer);
  }
});

app.use('/api/nim', (_req, res) => {
  res.status(404).json({ error: '找不到對應的 NVIDIA NIM API 端點' });
});

app.use(
  express.static(__dirname, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('.wasm')) {
        res.type('application/wasm');
      } else if (filePath.endsWith('.mjs') || filePath.endsWith('.js')) {
        res.type('application/javascript');
      } else if (filePath.endsWith('.webmanifest')) {
        res.type('application/manifest+json');
      }
      if (
        filePath.endsWith('.html') ||
        filePath.endsWith('.js') ||
        filePath.endsWith('.mjs') ||
        filePath.endsWith('.css')
      ) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      }
    },
  })
);

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});

import { Router } from 'express';
import { createRequire } from 'node:module';
import { getConfig, getConfigPath, saveConfig } from '../config.js';
import { resolveTrack } from '../resolver/resolveTrack.js';
import { clearCache, cacheSize } from '../resolver/cache.js';
import { getLogs, clearLogs } from '../storage/logger.js';
import { providerManager } from '../resolver/providerManager.js';
import {
  clearCookie,
  getCookieUpdatedAt,
  loadCookie,
  saveCookie,
} from '../storage/cookieStore.js';

const runtimeRequire = createRequire(import.meta.url);
let neteaseApi = null;

function getNeteaseApi() {
  if (!neteaseApi) {
    neteaseApi = runtimeRequire('@neteasecloudmusicapienhanced/api/main.js');
  }
  return neteaseApi;
}

const COOKIE_STATUS_TTL_MS = 60 * 1000;
let cookieStatusCache = null;
let cookieStatusCheckedAt = 0;

function invalidateCookieStatusCache() {
  cookieStatusCache = null;
  cookieStatusCheckedAt = 0;
}

/**
 * Ask Netease who the stored cookie belongs to.
 *
 * A cookie can exist while the account session is already invalid. Surfacing
 * that distinction in the admin endpoint is what lets users notice the
 * "VIP but preview fragments" state before re-syncing.
 */
async function inspectCookieStatus() {
  const cookie = loadCookie();
  const updatedAt = getCookieUpdatedAt();
  if (!cookie) {
    return {
      ok: true,
      hasCookie: false,
      valid: false,
      updatedAt,
      checkedAt: Date.now(),
    };
  }

  try {
    const response = await getNeteaseApi().user_account({ cookie });
    const body = response.body || response;
    const profile = body.profile || {};
    const account = body.account || {};
    const valid = Boolean(profile.userId || profile.nickname);
    return {
      ok: true,
      hasCookie: true,
      valid,
      nickname: profile.nickname || '',
      userId: profile.userId || 0,
      vipType: Number(account.vipType) || 0,
      updatedAt,
      checkedAt: Date.now(),
    };
  } catch (error) {
    return {
      ok: true,
      hasCookie: true,
      valid: false,
      error: error.message || String(error),
      updatedAt,
      checkedAt: Date.now(),
    };
  }
}

const router = Router();
let restartHandler = null;

export function setRestartHandler(handler) {
  restartHandler = typeof handler === 'function' ? handler : null;
}

// Simple admin token check middleware
function adminAuth(req, res, next) {
  const config = getConfig();
  const token = config.security?.adminToken;
  if (!token) return next(); // No token configured = open access
  const auth = req.headers['x-admin-token'] || req.query.token;
  if (auth === token) return next();
  res.status(403).json({ ok: false, message: 'Forbidden' });
}

// All admin routes require auth
router.use(adminAuth);

// GET /api/admin/config
router.get('/config', (_req, res) => {
  res.json({ ok: true, config: getConfig(), configPath: getConfigPath() });
});

// POST /api/admin/config
router.post('/config', (req, res) => {
  try {
    const newConfig = req.body;
    if (!newConfig || typeof newConfig !== 'object') {
      return res.status(400).json({ ok: false, message: 'Invalid config' });
    }
    saveConfig(newConfig);
    res.json({ ok: true, config: getConfig() });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

// POST /api/admin/restart
router.post('/restart', (req, res) => {
  if (!restartHandler) {
    return res.status(501).json({
      ok: false,
      message: 'Resolver restart is not available in this runtime',
    });
  }
  try {
    restartHandler();
    res.json({ ok: true, message: 'Resolver restart requested' });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

// GET /api/admin/cookie - Check whether a cookie is stored and still valid
router.get('/cookie', async (_req, res) => {
  const now = Date.now();
  if (
    cookieStatusCache &&
    now - cookieStatusCheckedAt < COOKIE_STATUS_TTL_MS
  ) {
    return res.json(cookieStatusCache);
  }
  const status = await inspectCookieStatus();
  cookieStatusCache = status;
  cookieStatusCheckedAt = now;
  res.json(status);
});

// POST /api/admin/cookie - Store cookie from frontend
router.post('/cookie', (req, res) => {
  try {
    const { cookie } = req.body;
    if (!cookie || typeof cookie !== 'string') {
      return res.status(400).json({ ok: false, message: 'Invalid cookie' });
    }
    saveCookie(cookie);
    invalidateCookieStatusCache();
    res.json({ ok: true, message: 'Cookie saved' });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

// DELETE /api/admin/cookie - Clear stored cookie
router.delete('/cookie', (_req, res) => {
  clearCookie();
  invalidateCookieStatusCache();
  res.json({ ok: true, message: 'Cookie cleared' });
});

// POST /api/admin/test-resolve
router.post('/test-resolve', async (req, res) => {
  try {
    const { trackId, quality, trackName, useProxy, provider } = req.body;
    if (!trackId) {
      return res.status(400).json({ ok: false, message: '缺少 trackId' });
    }
    const result = await resolveTrack(Number(trackId), {
      quality: quality || 'standard',
      track: trackName ? { id: Number(trackId), name: trackName } : undefined,
      useProxy,
      providerOrder: provider ? [provider] : undefined,
    });
    res.json({ ...result, trackName: trackName || undefined });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

// GET /api/admin/logs
router.get('/logs', (req, res) => {
  const count = parseInt(req.query.count) || 200;
  res.json({ ok: true, logs: getLogs(count) });
});

// DELETE /api/admin/logs
router.delete('/logs', (_req, res) => {
  clearLogs();
  res.json({ ok: true });
});

// POST /api/admin/cache/clear
router.post('/cache/clear', (_req, res) => {
  clearCache();
  res.json({ ok: true, message: '缓存已清理' });
});

// DELETE /api/admin/cache
router.delete('/cache', (_req, res) => {
  clearCache();
  res.json({ ok: true, message: '缓存已清理' });
});

// GET /api/admin/providers
router.get('/providers', (_req, res) => {
  const config = getConfig();
  res.json({
    ok: true,
    providers: providerManager.list(),
    providerOrder: config.audio?.providerOrder || [],
  });
});

// POST /api/admin/providers
router.post('/providers', (req, res) => {
  try {
    const { providerOrder } = req.body;
    if (!Array.isArray(providerOrder)) {
      return res
        .status(400)
        .json({ ok: false, message: 'Invalid providerOrder' });
    }
    const config = getConfig();
    const nextConfig = {
      ...config,
      audio: {
        ...config.audio,
        providerOrder,
      },
    };
    saveConfig(nextConfig);
    res.json({
      ok: true,
      providers: providerManager.list(),
      providerOrder: nextConfig.audio.providerOrder,
    });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

// GET /api/admin/stats
router.get('/stats', (_req, res) => {
  const logs = getLogs(1000);
  const successCount = logs.filter(
    l => l.result === 'ok' || l.result === 'cache_hit'
  ).length;
  const failCount = logs.filter(l => l.result === 'fail').length;
  const recentErrors = logs.filter(l => l.result === 'fail').slice(0, 5);
  res.json({
    ok: true,
    cacheSize: cacheSize(),
    successCount,
    failCount,
    recentErrors,
    providers: providerManager.list(),
  });
});

export default router;

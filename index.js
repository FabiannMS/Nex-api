import express from "express"
import chalk from "chalk"
import fs from "fs"
import cors from "cors"
import crypto from "crypto"
import os from "os"
import path from "path"
import { fileURLToPath, pathToFileURL } from "url"
import dotenv from "dotenv"
import { startDiscordBot, updateStats } from "./src/discord.js"
import {
  updateAccountProfile,
  updateAccountPassword,
  updateAccountAvatar,
  getAccountProfile,
  rotateAccountApiKey,
  registerUser,
  authenticateAccount,
  checkLoginRateLimit,
  recordFailedLogin,
  clearLoginAttempts,
  createSession,
  destroySession,
  extractToken,
  getSession,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  requireAdmin,
} from "./src/auth.js"

dotenv.config()

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const PORT = Number.parseInt(process.env.PORT || "3000", 10)
const HOST = "0.0.0.0"

const settingsPath = path.join(__dirname, "src", "settings.json")
const notificationsPath = path.join(__dirname, "src", "notifications.json")
const sponsorPath = path.join(__dirname, "src", "sponsor.json")

function readJsonFile(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8"))
  } catch {
    return fallback
  }
}

function writeJsonFile(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8")
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

const DEFAULT_SETTINGS = {
  name: "OmniAPI",
  slogan: "Infraestructura REST precisa y unificada",
  version: "1.0.0",
  description: "Plataforma REST unificada con documentación interactiva, pruebas en tiempo real y control de acceso por API key.",
  maintenance: { enabled: false, message: "" },
  bannerImage: "/src/assets/images/omni_desk_edition_1798721525466.jpg",
  previewImage: "/src/assets/images/omni_desk_edition_1798721525466.jpg",
  header: { status: "Operativo" },
  apiSettings: { creator: "Veyrion", requireApikey: false, apikey: {} },
  categories: [],
  apiKeys: [],
}

let cachedSettingsData = null
let cachedSettingsMtime = -1

function getSettings() {
  try {
    const stat = fs.statSync(settingsPath)
    if (cachedSettingsData && stat.mtimeMs === cachedSettingsMtime) {
      return cachedSettingsData
    }
    const parsed = JSON.parse(fs.readFileSync(settingsPath, "utf-8"))
    cachedSettingsData = parsed
    cachedSettingsMtime = stat.mtimeMs
    return parsed
  } catch {
    return cachedSettingsData || DEFAULT_SETTINGS
  }
}

function sanitizePublicSettings(raw) {
  return {
    name: raw.name || "OmniAPI",
    slogan: raw.slogan || "Infraestructura REST precisa y unificada",
    version: raw.version || "1.0.0",
    description: raw.description || "",
    maintenance: {
      enabled: Boolean(raw.maintenance?.enabled),
      message: raw.maintenance?.message || "",
    },
    bannerImage: raw.bannerImage || "/src/assets/images/omni_desk_edition_1798721525466.jpg",
    previewImage: raw.previewImage || "/src/assets/images/omni_desk_edition_1798721525466.jpg",
    header: {
      status: raw.header?.status || "Operativo",
    },
    apiSettings: {
      creator: raw.apiSettings?.creator || "Veyrion",
      requireApikey: Boolean(raw.apiSettings?.requireApikey),
    },
    categories: Array.isArray(raw.categories) ? raw.categories : [],
  }
}

function sendErrorResponse(req, res, statusCode, title, message) {
  const wantsJson =
    req.path.startsWith("/api/") ||
    req.path.startsWith("/ai/") ||
    req.path.startsWith("/downloader/") ||
    req.path.startsWith("/anime/") ||
    req.path.startsWith("/maker/") ||
    req.path.startsWith("/random/") ||
    (req.headers.accept && req.headers.accept.includes("application/json"))

  if (wantsJson) {
    const s = getSettings()
    return res.status(statusCode).json({
      status: false,
      creator: s.apiSettings?.creator || "Veyrion",
      api: s.name || "OmniAPI",
      message: message || title,
      result: null,
    })
  }

  const safeTitle = escapeHtml(title)
  const safeMessage = escapeHtml(message)
  const safeCode = escapeHtml(statusCode)

  return res.status(statusCode).send(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeCode} — ${safeTitle} · Omni API</title>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32' fill='none'%3E%3Crect width='32' height='32' rx='8' fill='%2309090B'/%3E%3Cpath d='M16 6C10.48 6 6 10.48 6 16s4.48 10 10 10c3.57 0 6.7-1.87 8.47-4.68l-3.52-2.04A5.94 5.94 0 0 1 16 21.92a5.92 5.92 0 1 1 5.17-8.82l3.52-2.04C22.94 8.04 19.7 6 16 6Z' fill='%23FAFAFA'/%3E%3Crect x='18.2' y='13.85' width='7.8' height='4.3' rx='2.15' fill='%2310B981'/%3E%3C/svg%3E" type="image/svg+xml" />
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/assets/omni.css?v=20261231b" />
  <script src="/assets/theme.js?v=20261231b"></script>
</head>
<body class="error-page">
  <main class="error-shell">
    <p class="error-code mono">${safeCode}</p>
    <h1>${safeTitle}</h1>
    <p class="muted">${safeMessage}</p>
    <div class="error-actions">
      <a href="/" class="btn btn-primary">Volver al inicio</a>
      <a href="/docs" class="btn btn-secondary">Ver documentación</a>
    </div>
  </main>
</body>
</html>`)
}

app.enable("trust proxy")
app.set("json spaces", 2)

app.use(express.json({ limit: "4mb" }))
app.use(express.urlencoded({ extended: false }))

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin")
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
  next()
})

const publicCors = cors()
const isProtectedApiPath = (reqPath) =>
  reqPath.startsWith("/api/auth") ||
  reqPath.startsWith("/api/admin") ||
  reqPath.startsWith("/api/profile")

app.use((req, res, next) => {
  if (isProtectedApiPath(req.path)) {
    return next()
  }
  return publicCors(req, res, next)
})

// Real in-memory telemetry for Admin Panel & public activity stats (zero PII/keys)
const apiTelemetry = {
  startedAt: Date.now(),
  totalRequests: 0,
  successRequests: 0,
  errorRequests: 0,
  endpointCounts: new Map(),
  endpointStats: new Map(),
  recentTimestamps: [],
  recentLogs: [],
}

function recordTelemetry(entry) {
  const nowMs = Date.now()
  apiTelemetry.totalRequests++
  if (entry.status >= 400) {
    apiTelemetry.errorRequests++
  } else {
    apiTelemetry.successRequests++
  }
  const key = entry.path
  apiTelemetry.endpointCounts.set(key, (apiTelemetry.endpointCounts.get(key) || 0) + 1)

  const prev = apiTelemetry.endpointStats.get(key) || { count: 0, totalMs: 0, lastUsedAt: null, lastStatus: 0 }
  prev.count++
  prev.totalMs += Number(entry.durationMs || 0)
  prev.lastUsedAt = entry.timestamp
  prev.lastStatus = Number(entry.status || 0)
  apiTelemetry.endpointStats.set(key, prev)

  apiTelemetry.recentTimestamps.push(nowMs)
  if (apiTelemetry.recentTimestamps.length > 500) {
    apiTelemetry.recentTimestamps.splice(0, apiTelemetry.recentTimestamps.length - 500)
  }

  apiTelemetry.recentLogs.unshift(entry)
  if (apiTelemetry.recentLogs.length > 60) {
    apiTelemetry.recentLogs.length = 60
  }
}

const isTrackedApiEndpoint = (reqPath) =>
  reqPath.startsWith("/ai/") ||
  reqPath.startsWith("/downloader/") ||
  reqPath.startsWith("/anime/") ||
  reqPath.startsWith("/maker/") ||
  reqPath.startsWith("/random/") ||
  reqPath.startsWith("/search/")

// Rate limiter + telemetry middleware
const requestCounts = new Map()
const RATE_LIMIT_WINDOW = 60 * 1000
const RATE_LIMIT_MAX = 120

app.use((req, res, next) => {
  const tracked = isTrackedApiEndpoint(req.path)

  if (tracked) {
    const start = Date.now()
    const originalJson = res.json.bind(res)
    res.json = (body) => {
      if (body && typeof body === "object" && !Array.isArray(body)) {
        const s = getSettings()
        const creator = s.apiSettings?.creator || "Veyrion"
        const apiName = s.name || "OmniAPI"
        const isOk = typeof body.status === "boolean" ? body.status : res.statusCode < 400
        if (isOk) {
          const result =
            body.result !== undefined
              ? body.result
              : body.data !== undefined
                ? body.data
                : (() => {
                    const clone = { ...body }
                    delete clone.status
                    delete clone.creator
                    delete clone.api
                    delete clone.message
                    delete clone.timestamp
                    return clone
                  })()
          return originalJson({
            status: true,
            creator,
            api: apiName,
            message: body.message || "Successfully generated",
            result,
          })
        }
        return originalJson({
          status: false,
          creator,
          api: apiName,
          message: body.message || body.error || "Request failed",
          result: null,
        })
      }
      return originalJson(body)
    }

    res.on("finish", () => {
      const durationMs = Date.now() - start
      recordTelemetry({
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs,
        timestamp: new Date().toISOString(),
      })
      updateStats(req.path.replace(/^\//, ""))
    })
  }

  const isStaticAsset =
    req.path.startsWith("/assets/") ||
    req.path.startsWith("/src/assets/")

  if (isStaticAsset) {
    return next()
  }

  const ip = req.ip || req.socket?.remoteAddress || "unknown"
  const now = Date.now()

  if (!requestCounts.has(ip)) {
    requestCounts.set(ip, { count: 1, resetTime: now + RATE_LIMIT_WINDOW })
  } else {
    const data = requestCounts.get(ip)
    if (now > data.resetTime) {
      data.count = 1
      data.resetTime = now + RATE_LIMIT_WINDOW
    } else {
      data.count++
      if (data.count > RATE_LIMIT_MAX) {
        return sendErrorResponse(
          req,
          res,
          429,
          "Límite de solicitudes excedido",
          "Has superado el máximo de solicitudes permitidas por minuto. Intenta de nuevo en unos segundos."
        )
      }
    }
  }
  next()
})

setInterval(() => {
  const now = Date.now()
  for (const [ip, data] of requestCounts.entries()) {
    if (now > data.resetTime) {
      requestCounts.delete(ip)
    }
  }
}, RATE_LIMIT_WINDOW).unref()

// Maintenance mode check (always lets admins, auth, settings, and static assets through)
app.use((req, res, next) => {
  const currentSettings = getSettings()
  if (!currentSettings.maintenance?.enabled) return next()

  const skipPrefixes = [
    "/api/settings",
    "/api/auth/",
    "/api/admin/",
    "/api/profile",
    "/api/avatars/",
    "/api/preview-image",
    "/assets/",
    "/src/",
    "/login",
    "/profile",
    "/admin",
  ]
  if (skipPrefixes.some((prefix) => req.path.startsWith(prefix))) {
    return next()
  }

  // Signed-in admin bypasses maintenance screen
  if (getSession(req)?.role === "admin") {
    return next()
  }

  if (isTrackedApiEndpoint(req.path) || req.path.startsWith("/api/")) {
    return res.status(503).json({
      status: false,
      creator: currentSettings.apiSettings?.creator || "Veyrion",
      api: currentSettings.name || "OmniAPI",
      message: currentSettings.maintenance?.message || "OmniAPI está en mantenimiento temporal.",
      result: null,
      maintenance: true,
    })
  }

  const maintenanceFile = path.join(__dirname, "page", "status", "maintenance", "maintenance.html")
  if (fs.existsSync(maintenanceFile)) {
    return res.status(503).sendFile(maintenanceFile)
  }
  return sendErrorResponse(
    req,
    res,
    503,
    "Servicio en mantenimiento",
    currentSettings.maintenance?.message || "Volvemos en breve."
  )
})

// Block direct browsing of raw server files
app.use((req, res, next) => {
  const blocked = [
    "/page/",
    "/src/settings.json",
    "/src/notifications.json",
    "/src/sponsor.json",
    "/src/users.json",
    "/src/admin-profile.json",
    "/src/sessions.json",
    "/src/uploads/",
    "/src/auth.js",
    "/src/discord.js",
    "/src/api/",
    "/src/middleware/",
  ]
  const isBlocked = blocked.some((p) => (p.endsWith("/") ? req.path.startsWith(p) : req.path === p))
  if (isBlocked) {
    return sendErrorResponse(req, res, 403, "Acceso denegado", "Este recurso no es público.")
  }
  next()
})

// Static assets
app.use(
  "/assets",
  express.static(path.join(__dirname, "page", "assets"), {
    maxAge: 0,
    etag: true,
    lastModified: true,
    setHeaders: (res) => {
      res.setHeader("Cache-Control", "no-cache, must-revalidate")
    },
  })
)
app.use("/src/assets/images", express.static(path.join(__dirname, "src", "assets", "images"), { maxAge: "1d" }))

app.get("/api/preview-image", (req, res) => {
  const heroPath = path.join(__dirname, "src", "assets", "images", "omni_desk_edition_1798721525466.jpg")
  if (fs.existsSync(heroPath)) {
    res.setHeader("Content-Type", "image/jpeg")
    res.setHeader("Cache-Control", "public, max-age=86400")
    return res.sendFile(heroPath)
  }
  return res.status(404).json({ status: false, error: "Imagen no encontrada" })
})

app.get("/page/sponsor.json", (req, res) => {
  res.json(readJsonFile(sponsorPath, { enabled: false, sponsors: [] }))
})

// Public sanitized settings (never leaks private API keys!)
app.get("/api/settings", (req, res) => {
  const raw = getSettings()
  res.json(sanitizePublicSettings(raw))
})

app.get("/api/notifications", (req, res) => {
  res.json(readJsonFile(notificationsPath, []))
})

// Public sanitized live activity & category usage stats (zero secrets, zero IPs, zero API keys)
app.get("/api/stats", (req, res) => {
  const raw = getSettings()
  const categories = Array.isArray(raw.categories) ? raw.categories : []
  const now = Date.now()
  const uptimeSeconds = Math.max(0, Math.floor((now - apiTelemetry.startedAt) / 1000))
  const hourAgo = now - 60 * 60 * 1000
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  const todayMs = todayStart.getTime()

  const requestsLastHour = apiTelemetry.recentTimestamps.filter((t) => t >= hourAgo).length
  const requestsToday = apiTelemetry.recentTimestamps.filter((t) => t >= todayMs).length

  const totalReq = apiTelemetry.totalRequests
  const successRate = totalReq > 0 ? Math.round((apiTelemetry.successRequests / totalReq) * 100) : null

  const recentDurations = apiTelemetry.recentLogs
    .map((l) => Number(l.durationMs))
    .filter((n) => Number.isFinite(n) && n >= 0)
  const avgLatencyMs = recentDurations.length
    ? Math.round(recentDurations.reduce((a, b) => a + b, 0) / recentDurations.length)
    : null

  const endpointsOut = {}
  for (const [epPath, st] of apiTelemetry.endpointStats.entries()) {
    endpointsOut[epPath] = {
      uses: st.count,
      avgMs: st.count > 0 ? Math.round(st.totalMs / st.count) : null,
      lastUsedAt: st.lastUsedAt,
      lastStatus: st.lastStatus,
    }
  }

  const categoryStats = categories.map((cat) => {
    const items = Array.isArray(cat.items) ? cat.items : []
    const ready = items.filter((i) => (i.status || "ready") === "ready").length
    let uses = 0
    let totalMs = 0
    let lastUsedAt = null
    let lastUsedMs = 0

    for (const item of items) {
      const bp = String(item.path || "").split("?")[0]
      const st = apiTelemetry.endpointStats.get(bp)
      if (!st) continue
      uses += st.count
      totalMs += st.totalMs
      if (st.lastUsedAt) {
        const ts = Date.parse(st.lastUsedAt)
        if (Number.isFinite(ts) && ts > lastUsedMs) {
          lastUsedMs = ts
          lastUsedAt = st.lastUsedAt
        }
      }
    }

    return {
      name: cat.name,
      endpoints: items.length,
      ready,
      uses,
      avgMs: uses > 0 ? Math.round(totalMs / uses) : null,
      lastUsedAt,
    }
  })

  res.setHeader("Cache-Control", "no-store")
  res.json({
    status: true,
    startedAt: new Date(apiTelemetry.startedAt).toISOString(),
    serverTime: new Date(now).toISOString(),
    uptimeSeconds,
    totalRequests: totalReq,
    successRequests: apiTelemetry.successRequests,
    errorRequests: apiTelemetry.errorRequests,
    successRate,
    avgLatencyMs,
    requestsLastHour,
    requestsToday,
    lastRequestAt: apiTelemetry.recentLogs[0]?.timestamp || null,
    categories: categoryStats,
    endpoints: endpointsOut,
  })
})

// ==================== AUTH ROUTES ====================
app.post("/api/auth/register", (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || "unknown"
  const limit = checkLoginRateLimit(ip)
  if (!limit.allowed) {
    return res.status(429).json({
      status: false,
      error: "Demasiados intentos",
      message: `Por seguridad, espera ${limit.waitMinutes} minuto(s) antes de intentar de nuevo.`,
    })
  }

  const result = registerUser({
    name: req.body?.name,
    email: req.body?.email,
    password: req.body?.password,
  })

  if (!result.ok) {
    recordFailedLogin(ip)
    return res.status(400).json({
      status: false,
      error: "Registro inválido",
      message: result.error,
    })
  }

  clearLoginAttempts(ip)
  const remember = req.body?.remember !== false
  const { token, session } = createSession(result.user.email, "user", result.user.name, result.user.id, remember)
  setSessionCookie(req, res, token, remember)

  return res.status(201).json({
    status: true,
    user: {
      name: session.name,
      email: session.email,
      avatarUrl: result.user.avatarUrl || "",
      role: session.role,
    },
    redirectTo: "/profile",
    token,
  })
})

app.post("/api/auth/login", (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || "unknown"
  const limit = checkLoginRateLimit(ip)
  if (!limit.allowed) {
    return res.status(429).json({
      status: false,
      error: "Demasiados intentos",
      message: `Por seguridad, espera ${limit.waitMinutes} minuto(s) antes de intentar de nuevo.`,
    })
  }

  const email = typeof req.body?.email === "string" ? req.body.email.trim() : ""
  const password = typeof req.body?.password === "string" ? req.body.password : ""

  if (!email || !password) {
    return res.status(400).json({
      status: false,
      error: "Campos incompletos",
      message: "Ingresa tu correo electrónico y contraseña.",
    })
  }

  const account = authenticateAccount(email, password)
  if (!account) {
    recordFailedLogin(ip)
    return res.status(401).json({
      status: false,
      error: "Credenciales inválidas",
      message: "El correo electrónico o la contraseña no coinciden.",
    })
  }

  clearLoginAttempts(ip)
  const remember = req.body?.remember !== false
  const { token, session } = createSession(account.email, account.role, account.name, account.userId, remember)
  setSessionCookie(req, res, token, remember)

  return res.json({
    status: true,
    user: {
      name: session.name,
      email: session.email,
      avatarUrl: account.avatarUrl || "",
      role: session.role,
    },
    redirectTo: session.role === "admin" ? "/admin" : "/profile",
    token,
  })
})

app.post("/api/auth/logout", (req, res) => {
  const token = extractToken(req)
  destroySession(token)
  clearSessionCookie(req, res)
  return res.json({ status: true, message: "Sesión cerrada." })
})

app.get("/api/auth/session", (req, res) => {
  const session = getSession(req)
  if (!session) {
    return res.json({ authenticated: false, user: null })
  }
  if (session.remember !== false && session.token) {
    setSessionCookie(req, res, session.token, true)
  }
  const profile = getAccountProfile(session)
  return res.json({
    authenticated: true,
    user: profile
      ? {
          name: profile.name,
          email: profile.email,
          role: profile.role,
          avatarUrl: profile.avatarUrl || "",
          createdAt: session.createdAt,
          expiresAt: session.expiresAt,
        }
      : {
          name: session.name,
          email: session.email,
          role: session.role,
          avatarUrl: "",
          createdAt: session.createdAt,
          expiresAt: session.expiresAt,
        },
  })
})

// ==================== PROFILE & AVATAR ROUTES ====================
const AVATARS_DIR = path.join(__dirname, "src", "uploads", "avatars")
fs.mkdirSync(AVATARS_DIR, { recursive: true })

function detectImageExtension(buffer) {
  if (!buffer || buffer.length < 12) return null
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { ext: "png", mime: "image/png" }
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" }
  }
  // GIF: GIF87a / GIF89a
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) {
    return { ext: "gif", mime: "image/gif" }
  }
  // WebP: RIFF....WEBP
  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" }
  }
  return null
}

function removeOldAvatarFile(avatarUrl) {
  if (!avatarUrl || !avatarUrl.startsWith("/api/avatars/")) return
  const filename = path.basename(avatarUrl)
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|gif|webp)$/.test(filename)) return
  const resolved = path.resolve(AVATARS_DIR, filename)
  if (!resolved.startsWith(AVATARS_DIR + path.sep)) return
  try {
    if (fs.existsSync(resolved)) fs.unlinkSync(resolved)
  } catch {
    // ignore cleanup failures
  }
}

app.get("/api/avatars/:filename", (req, res) => {
  const filename = req.params.filename || ""
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|gif|webp)$/.test(filename)) {
    return res.status(404).end()
  }
  const resolved = path.resolve(AVATARS_DIR, filename)
  if (!resolved.startsWith(AVATARS_DIR + path.sep) || !fs.existsSync(resolved)) {
    return res.status(404).end()
  }
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("Cache-Control", "public, max-age=3600")
  return res.sendFile(resolved)
})

app.get("/api/profile", requireAuth, (req, res) => {
  const profile = getAccountProfile(req.authSession)
  if (!profile) {
    return res.status(404).json({ status: false, message: "Perfil no encontrado." })
  }
  return res.json({ status: true, profile })
})

app.put("/api/profile", requireAuth, (req, res) => {
  const result = updateAccountProfile(req.authSession, {
    name: req.body?.name,
    email: req.body?.email,
  })
  if (!result.ok) {
    return res.status(400).json({ status: false, error: result.error, message: result.error })
  }
  return res.json({ status: true, profile: result.profile, message: "Perfil actualizado." })
})

app.post("/api/profile/password", requireAuth, (req, res) => {
  const result = updateAccountPassword(req.authSession, req.body?.currentPassword, req.body?.newPassword)
  if (!result.ok) {
    return res.status(400).json({ status: false, error: result.error, message: result.error })
  }
  return res.json({ status: true, message: "Contraseña actualizada correctamente." })
})

app.post("/api/profile/apikey", requireAuth, (req, res) => {
  const result = rotateAccountApiKey(req.authSession, req.body?.customKey || "")
  if (!result.ok) {
    return res.status(400).json({ status: false, error: result.error, message: result.error })
  }
  return res.json({ status: true, profile: result.profile, message: "API key actualizada correctamente." })
})

app.post("/api/profile/avatar", requireAuth, (req, res) => {
  const dataUrl = typeof req.body?.dataUrl === "string" ? req.body.dataUrl : ""
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/)
  if (!match) {
    return res.status(400).json({
      status: false,
      message: "Formato no válido. Selecciona una imagen PNG, JPG, WebP o GIF.",
    })
  }
  const buffer = Buffer.from(match[2], "base64")
  if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
    return res.status(400).json({
      status: false,
      message: "La imagen debe pesar máximo 2 MB.",
    })
  }
  const detected = detectImageExtension(buffer)
  if (!detected) {
    return res.status(400).json({
      status: false,
      message: "El archivo no corresponde a una imagen válida.",
    })
  }

  const filename = `${crypto.randomBytes(12).toString("hex")}.${detected.ext}`
  const targetPath = path.resolve(AVATARS_DIR, filename)
  if (!targetPath.startsWith(AVATARS_DIR + path.sep)) {
    return res.status(400).json({ status: false, message: "Ruta de archivo inválida." })
  }
  fs.writeFileSync(targetPath, buffer)

  const newUrl = `/api/avatars/${filename}`
  const result = updateAccountAvatar(req.authSession, newUrl)
  if (!result.ok) {
    removeOldAvatarFile(newUrl)
    return res.status(400).json({ status: false, message: result.error })
  }
  removeOldAvatarFile(result.oldAvatar)
  return res.json({ status: true, profile: result.profile, message: "Foto de perfil actualizada." })
})

app.delete("/api/profile/avatar", requireAuth, (req, res) => {
  const result = updateAccountAvatar(req.authSession, "")
  if (!result.ok) {
    return res.status(400).json({ status: false, message: result.error })
  }
  removeOldAvatarFile(result.oldAvatar)
  return res.json({ status: true, profile: result.profile, message: "Foto de perfil eliminada." })
})

// ==================== ADMIN API ROUTES ====================
app.get("/api/admin/overview", requireAdmin, (req, res) => {
  const raw = getSettings()
  const notifications = readJsonFile(notificationsPath, [])
  const categories = Array.isArray(raw.categories) ? raw.categories : []
  const allEndpoints = categories.flatMap((c) => c.items || [])
  const readyEndpoints = allEndpoints.filter((i) => (i.status || "ready") === "ready").length
  const apiKeys = Array.isArray(raw.apiKeys) ? raw.apiKeys : []
  const activeKeys = apiKeys.filter((k) => k.active !== false).length

  const topEndpoints = Array.from(apiTelemetry.endpointCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([endpoint, count]) => ({ endpoint, count }))

  const mem = process.memoryUsage()
  const uptimeSeconds = Math.floor((Date.now() - apiTelemetry.startedAt) / 1000)

  res.json({
    status: true,
    stats: {
      totalRequests: apiTelemetry.totalRequests,
      successRequests: apiTelemetry.successRequests,
      errorRequests: apiTelemetry.errorRequests,
      totalEndpoints: allEndpoints.length,
      readyEndpoints,
      totalCategories: categories.length,
      totalApiKeys: apiKeys.length,
      activeApiKeys: activeKeys,
      totalNotifications: Array.isArray(notifications) ? notifications.length : 0,
      maintenanceEnabled: Boolean(raw.maintenance?.enabled),
      requireApikey: Boolean(raw.apiSettings?.requireApikey),
      uptimeSeconds,
      memoryUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
      totalMemoryMb: Math.round(os.totalmem() / 1024 / 1024),
      nodeVersion: process.version,
    },
    topEndpoints,
    recentLogs: apiTelemetry.recentLogs.slice(0, 25),
  })
})

app.get("/api/admin/settings", requireAdmin, (req, res) => {
  const raw = getSettings()
  res.json({
    status: true,
    settings: raw,
  })
})

app.put("/api/admin/settings", requireAdmin, (req, res) => {
  const raw = getSettings()
  const body = req.body || {}

  if (typeof body.name === "string" && body.name.trim()) {
    raw.name = body.name.trim().slice(0, 60)
  }
  if (typeof body.version === "string" && body.version.trim()) {
    raw.version = body.version.trim().slice(0, 24)
  }
  if (typeof body.description === "string") {
    raw.description = body.description.trim().slice(0, 280)
  }
  if (!raw.header) raw.header = {}
  if (typeof body.headerStatus === "string" && body.headerStatus.trim()) {
    raw.header.status = body.headerStatus.trim().slice(0, 32)
  }
  if (!raw.apiSettings) raw.apiSettings = { creator: "Omni API", requireApikey: false, apikey: {} }
  if (typeof body.creator === "string" && body.creator.trim()) {
    raw.apiSettings.creator = body.creator.trim().slice(0, 60)
  }
  if (typeof body.requireApikey === "boolean") {
    raw.apiSettings.requireApikey = body.requireApikey
  }
  if (!raw.maintenance) raw.maintenance = { enabled: false, message: "" }
  if (typeof body.maintenanceEnabled === "boolean") {
    raw.maintenance.enabled = body.maintenanceEnabled
  }
  if (typeof body.maintenanceMessage === "string") {
    raw.maintenance.message = body.maintenanceMessage.trim().slice(0, 300)
  }

  writeJsonFile(settingsPath, raw)
  res.json({ status: true, settings: raw, message: "Configuración guardada." })
})

app.post("/api/admin/password", requireAdmin, (req, res) => {
  const { currentPassword, newPassword } = req.body || {}
  const result = updateAccountPassword(req.adminSession, currentPassword, newPassword)
  if (!result.ok) {
    return res.status(400).json({ status: false, error: result.error, message: result.error })
  }
  return res.json({ status: true, message: "Contraseña actualizada correctamente." })
})

// API Keys CRUD
app.post("/api/admin/keys", requireAdmin, (req, res) => {
  const raw = getSettings()
  if (!Array.isArray(raw.apiKeys)) raw.apiKeys = []
  if (!raw.apiSettings) raw.apiSettings = { creator: "Omni API", requireApikey: false, apikey: {} }
  if (!raw.apiSettings.apikey) raw.apiSettings.apikey = {}

  const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 60) : ""
  const category = ["free", "premium", "vip", "admin"].includes(req.body?.category)
    ? req.body.category
    : "free"
  const ratelimit = typeof req.body?.ratelimit === "string" ? req.body.ratelimit.trim() : "5000/day"
  const allowedLimits = ["100/minute", "500/minute", "1000/minute", "5000/day", "10000/day", "50000/day", "unlimited"]
  const finalLimit = allowedLimits.includes(ratelimit) ? ratelimit : "5000/day"

  if (!name) {
    return res.status(400).json({ status: false, message: "El nombre de la clave es obligatorio." })
  }

  let keyValue = typeof req.body?.key === "string" ? req.body.key.trim() : ""
  if (!keyValue) {
    keyValue = `omni_${crypto.randomBytes(16).toString("base64url")}`
  }
  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(keyValue)) {
    return res.status(400).json({
      status: false,
      message: "La clave solo puede contener letras, números, guiones y guiones bajos (3-80 caracteres).",
    })
  }
  if (raw.apiSettings.apikey[keyValue] || raw.apiKeys.some((k) => k.key === keyValue)) {
    return res.status(409).json({ status: false, message: "Esa API key ya existe." })
  }

  const newKeyEntry = {
    key: keyValue,
    name,
    category,
    ratelimit: finalLimit,
    active: true,
    createdAt: new Date().toISOString(),
  }

  raw.apiKeys.unshift(newKeyEntry)
  raw.apiSettings.apikey[keyValue] = {
    rateLimit: finalLimit,
    enabled: true,
    category,
    name,
  }

  writeJsonFile(settingsPath, raw)
  res.status(201).json({ status: true, key: newKeyEntry, message: "API key creada." })
})

app.patch("/api/admin/keys/:key", requireAdmin, (req, res) => {
  const keyId = req.params.key
  const raw = getSettings()
  if (!Array.isArray(raw.apiKeys)) raw.apiKeys = []
  if (!raw.apiSettings?.apikey) raw.apiSettings = { ...(raw.apiSettings || {}), apikey: {} }

  const entry = raw.apiKeys.find((k) => k.key === keyId)
  const mapEntry = raw.apiSettings.apikey[keyId]

  if (!entry && !mapEntry) {
    return res.status(404).json({ status: false, message: "API key no encontrada." })
  }

  if (typeof req.body?.active === "boolean") {
    if (entry) entry.active = req.body.active
    if (mapEntry) mapEntry.enabled = req.body.active
  }
  if (typeof req.body?.name === "string" && req.body.name.trim()) {
    const cleanName = req.body.name.trim().slice(0, 60)
    if (entry) entry.name = cleanName
    if (mapEntry) mapEntry.name = cleanName
  }
  if (typeof req.body?.ratelimit === "string") {
    const allowedLimits = ["100/minute", "500/minute", "1000/minute", "5000/day", "10000/day", "50000/day", "unlimited"]
    if (allowedLimits.includes(req.body.ratelimit)) {
      if (entry) entry.ratelimit = req.body.ratelimit
      if (mapEntry) mapEntry.rateLimit = req.body.ratelimit
    }
  }

  writeJsonFile(settingsPath, raw)
  res.json({ status: true, message: "API key actualizada." })
})

app.delete("/api/admin/keys/:key", requireAdmin, (req, res) => {
  const keyId = req.params.key
  const raw = getSettings()
  if (!Array.isArray(raw.apiKeys)) raw.apiKeys = []

  const beforeLen = raw.apiKeys.length
  raw.apiKeys = raw.apiKeys.filter((k) => k.key !== keyId)
  const existedInMap = Boolean(raw.apiSettings?.apikey?.[keyId])
  if (existedInMap) {
    delete raw.apiSettings.apikey[keyId]
  }

  if (beforeLen === raw.apiKeys.length && !existedInMap) {
    return res.status(404).json({ status: false, message: "API key no encontrada." })
  }

  writeJsonFile(settingsPath, raw)
  res.json({ status: true, message: "API key eliminada." })
})

// Endpoints CRUD in settings.json
app.post("/api/admin/endpoints", requireAdmin, (req, res) => {
  const raw = getSettings()
  if (!Array.isArray(raw.categories)) raw.categories = []

  const categoryName = typeof req.body?.category === "string" ? req.body.category.trim().slice(0, 60) : ""
  const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 80) : ""
  const desc = typeof req.body?.desc === "string" ? req.body.desc.trim().slice(0, 260) : ""
  const endpointPath = typeof req.body?.path === "string" ? req.body.path.trim() : ""
  const status = ["ready", "update", "error"].includes(req.body?.status) ? req.body.status : "ready"
  const params = req.body?.params && typeof req.body.params === "object" && !Array.isArray(req.body.params)
    ? req.body.params
    : undefined

  if (!categoryName || !name || !endpointPath.startsWith("/")) {
    return res.status(400).json({
      status: false,
      message: "Categoría, nombre y ruta (iniciando con /) son obligatorios.",
    })
  }

  let category = raw.categories.find((c) => c.name.toLowerCase() === categoryName.toLowerCase())
  if (!category) {
    category = { name: categoryName, items: [] }
    raw.categories.push(category)
  }
  if (!Array.isArray(category.items)) category.items = []

  const newItem = { name, desc, path: endpointPath, status }
  if (params && Object.keys(params).length > 0) {
    newItem.params = params
  }

  category.items.push(newItem)
  writeJsonFile(settingsPath, raw)
  res.status(201).json({ status: true, item: newItem, message: "Endpoint añadido." })
})

app.put("/api/admin/endpoints", requireAdmin, (req, res) => {
  const raw = getSettings()
  const { category, originalPath, name, desc, path: newPath, status } = req.body || {}
  const targetCat = (raw.categories || []).find((c) => c.name === category)
  if (!targetCat) {
    return res.status(404).json({ status: false, message: "Categoría no encontrada." })
  }
  const item = (targetCat.items || []).find((i) => i.path === originalPath)
  if (!item) {
    return res.status(404).json({ status: false, message: "Endpoint no encontrado." })
  }

  if (typeof name === "string" && name.trim()) item.name = name.trim().slice(0, 80)
  if (typeof desc === "string") item.desc = desc.trim().slice(0, 260)
  if (typeof newPath === "string" && newPath.trim().startsWith("/")) item.path = newPath.trim()
  if (["ready", "update", "error"].includes(status)) item.status = status

  writeJsonFile(settingsPath, raw)
  res.json({ status: true, item, message: "Endpoint actualizado." })
})

app.delete("/api/admin/endpoints", requireAdmin, (req, res) => {
  const raw = getSettings()
  const { category, path: targetPath } = req.body || {}
  const targetCat = (raw.categories || []).find((c) => c.name === category)
  if (!targetCat) {
    return res.status(404).json({ status: false, message: "Categoría no encontrada." })
  }

  const prevLen = (targetCat.items || []).length
  targetCat.items = (targetCat.items || []).filter((i) => i.path !== targetPath)
  if (targetCat.items.length === prevLen) {
    return res.status(404).json({ status: false, message: "Endpoint no encontrado." })
  }
  if (targetCat.items.length === 0) {
    raw.categories = raw.categories.filter((c) => c.name !== category)
  }

  writeJsonFile(settingsPath, raw)
  res.json({ status: true, message: "Endpoint eliminado." })
})

// Notifications CRUD
app.get("/api/admin/notifications", requireAdmin, (req, res) => {
  res.json({ status: true, notifications: readJsonFile(notificationsPath, []) })
})

app.post("/api/admin/notifications", requireAdmin, (req, res) => {
  const list = readJsonFile(notificationsPath, [])
  const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 100) : ""
  const message = typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 400) : ""

  if (!title || !message) {
    return res.status(400).json({ status: false, message: "Título y mensaje son obligatorios." })
  }

  const entry = {
    id: `#${String(list.length + 1).padStart(2, "0")}-${crypto.randomBytes(2).toString("hex")}`,
    date: new Date().toISOString().slice(0, 10),
    title,
    message,
  }
  list.unshift(entry)
  writeJsonFile(notificationsPath, list)
  res.status(201).json({ status: true, notification: entry, message: "Aviso publicado." })
})

app.delete("/api/admin/notifications/:id", requireAdmin, (req, res) => {
  const id = req.params.id
  const list = readJsonFile(notificationsPath, [])
  const next = list.filter((n) => n.id !== id)
  if (next.length === list.length) {
    return res.status(404).json({ status: false, message: "Aviso no encontrado." })
  }
  writeJsonFile(notificationsPath, next)
  res.json({ status: true, message: "Aviso eliminado." })
})

// Dynamically load all API routes from src/api/*
let totalRoutes = 0
const apiFolder = path.join(__dirname, "src", "api")

const loadApiRoutes = async () => {
  if (!fs.existsSync(apiFolder)) return
  const subfolders = fs.readdirSync(apiFolder)

  for (const subfolder of subfolders) {
    const subfolderPath = path.join(apiFolder, subfolder)
    if (fs.statSync(subfolderPath).isDirectory()) {
      const files = fs.readdirSync(subfolderPath)

      for (const file of files) {
        const filePath = path.join(subfolderPath, file)
        if (path.extname(file) === ".js") {
          try {
            const module = await import(pathToFileURL(filePath).href)
            const routeHandler = module.default
            if (typeof routeHandler === "function") {
              routeHandler(app)
              totalRoutes++
              console.log(chalk.hex("#0F172A").bgHex("#E2E8F0")(` Loaded route: ${subfolder}/${file} `))
            }
          } catch (error) {
            console.error(`Error loading route ${file}:`, error.message)
          }
        }
      }
    }
  }
}

await loadApiRoutes()

function sendHtmlPage(res, filePath) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate")
  res.setHeader("Pragma", "no-cache")
  return res.sendFile(filePath)
}

// Page routes
app.get("/", (req, res) => {
  sendHtmlPage(res, path.join(__dirname, "page", "index.html"))
})

app.get("/docs", (req, res) => {
  sendHtmlPage(res, path.join(__dirname, "page", "docs", "index.html"))
})

app.get("/support", (req, res) => {
  sendHtmlPage(res, path.join(__dirname, "page", "support.html"))
})

app.get("/login", (req, res) => {
  const session = getSession(req)
  if (session) {
    return res.redirect(session.role === "admin" ? "/admin" : "/profile")
  }
  sendHtmlPage(res, path.join(__dirname, "page", "login", "index.html"))
})

app.get("/profile", (req, res) => {
  const session = getSession(req)
  if (!session) {
    return res.redirect("/login")
  }
  sendHtmlPage(res, path.join(__dirname, "page", "profile", "index.html"))
})

app.get("/admin", (req, res) => {
  const session = getSession(req)
  if (!session) {
    return res.redirect("/login")
  }
  if (session.role !== "admin") {
    return res.redirect("/profile")
  }
  sendHtmlPage(res, path.join(__dirname, "page", "admin", "index.html"))
})

// 404 fallback
app.use((req, res) => {
  sendErrorResponse(
    req,
    res,
    404,
    "Página no encontrada",
    "La ruta solicitada no existe o ha sido movida."
  )
})

// Global error handler
app.use((err, req, res, next) => {
  console.error("Server error:", err)
  const status = err.status || 500
  sendErrorResponse(
    req,
    res,
    status,
    status === 500 ? "Error interno del servidor" : "Error de solicitud",
    err.message || "Ocurrió un problema al procesar la solicitud."
  )
})

const startServer = () => {
  const server = app.listen(PORT, HOST, () => {
    console.log(chalk.bgHex("#0F172A").hex("#FFFFFF").bold(` Omni API running on http://${HOST}:${PORT} (${totalRoutes} modules) `))
  })

  process.on("SIGTERM", () => {
    server.close(() => process.exit(0))
  })

  process.on("SIGINT", () => {
    server.close(() => process.exit(0))
  })

  startDiscordBot()
}

startServer()

export default app

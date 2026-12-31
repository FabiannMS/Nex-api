import crypto from "crypto"
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const USERS_PATH = path.join(__dirname, "users.json")
const ADMIN_PROFILE_PATH = path.join(__dirname, "admin-profile.json")
const SETTINGS_PATH = path.join(__dirname, "settings.json")
const SESSIONS_PATH = path.join(__dirname, "sessions.json")

const DEFAULT_EMAIL_HASH = "bffbbc08c3c2100aaf2cac046be21c803f8c7c46be5c76454fe956438aff23bc"
const DEFAULT_PASSWORD_HASH = "4165624a9ebf6c2ad43f2edd80b304d3:2baa96a230d02e2bbc9113354213092cd8901c8dd293412bdf698b805742bd1ad62c1333eddfc793f9bf9223cfd3df7a41efabc2954c9bb6d22f2a4b3db71c7e"

export const MAX_API_KEY_CHANGES = 5

const SESSION_COOKIE_NAME = "omni_session"
export const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000
const SESSION_TTL_SHORT_MS = 24 * 60 * 60 * 1000
const SESSION_RENEW_THRESHOLD_MS = 300 * 24 * 60 * 60 * 1000
const LOGIN_WINDOW_MS = 15 * 60 * 1000
const LOGIN_MAX_ATTEMPTS = 10

const sessions = new Map()
let sessionsLoaded = false
const loginAttempts = new Map()

function hashSessionToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex")
}

function loadSessionsFromDisk() {
  if (sessionsLoaded) return
  sessionsLoaded = true
  const raw = readJson(SESSIONS_PATH, {})
  if (!raw || typeof raw !== "object") return
  const now = Date.now()
  let pruned = false
  for (const [hash, entry] of Object.entries(raw)) {
    if (entry && typeof entry === "object" && entry.expiresAt > now) {
      sessions.set(hash, entry)
    } else {
      pruned = true
    }
  }
  if (pruned) persistSessionsToDisk()
}

function persistSessionsToDisk() {
  try {
    const obj = {}
    for (const [hash, entry] of sessions.entries()) {
      obj[hash] = entry
    }
    writeJson(SESSIONS_PATH, obj)
  } catch {
    // ignore transient write issues
  }
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8"))
  } catch {
    return fallback
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8")
}

function readUsers() {
  const data = readJson(USERS_PATH, [])
  return Array.isArray(data) ? data : []
}

function writeUsers(users) {
  writeJson(USERS_PATH, users)
}

function readAdminProfile() {
  const stored = readJson(ADMIN_PROFILE_PATH, null)
  if (stored && typeof stored === "object") {
    return {
      name: typeof stored.name === "string" && stored.name.trim() ? stored.name.trim() : "Veyrion",
      emailOverride: typeof stored.emailOverride === "string" ? stored.emailOverride.trim().toLowerCase() : "",
      passwordHash: typeof stored.passwordHash === "string" && stored.passwordHash ? stored.passwordHash : DEFAULT_PASSWORD_HASH,
      avatarUrl: typeof stored.avatarUrl === "string" ? stored.avatarUrl : "",
      apiKey: typeof stored.apiKey === "string" ? stored.apiKey : "",
      apiKeyChangesUsed: Number.isInteger(stored.apiKeyChangesUsed) ? stored.apiKeyChangesUsed : 0,
      createdAt: stored.createdAt || "2026-01-01T00:00:00.000Z",
    }
  }
  return {
    name: "Veyrion",
    emailOverride: "",
    passwordHash: DEFAULT_PASSWORD_HASH,
    avatarUrl: "",
    apiKey: "",
    apiKeyChangesUsed: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
  }
}

function writeAdminProfile(profile) {
  writeJson(ADMIN_PROFILE_PATH, profile)
}

function generateApiKey() {
  return `omni_${crypto.randomBytes(16).toString("base64url")}`
}

function syncKeyInSettings(oldKey, newKey, ownerName, role) {
  const settings = readJson(SETTINGS_PATH, null)
  if (!settings) return
  if (!settings.apiSettings) settings.apiSettings = { creator: "Omni API", requireApikey: false, apikey: {} }
  if (!settings.apiSettings.apikey) settings.apiSettings.apikey = {}
  if (!Array.isArray(settings.apiKeys)) settings.apiKeys = []

  if (oldKey) {
    delete settings.apiSettings.apikey[oldKey]
    settings.apiKeys = settings.apiKeys.filter((k) => k.key !== oldKey)
  }

  if (newKey) {
    const category = role === "admin" ? "admin" : "free"
    const rateLimit = role === "admin" ? "unlimited" : "5000/day"
    settings.apiSettings.apikey[newKey] = {
      rateLimit,
      enabled: true,
      category,
      name: ownerName || (role === "admin" ? "Veyrion" : "Usuario"),
    }
    settings.apiKeys.unshift({
      key: newKey,
      name: ownerName || (role === "admin" ? "Veyrion" : "Usuario"),
      category,
      ratelimit: rateLimit,
      active: true,
      createdAt: new Date().toISOString(),
    })
  }

  writeJson(SETTINGS_PATH, settings)
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex")
  const derived = crypto.scryptSync(password, salt, 64).toString("hex")
  return `${salt}:${derived}`
}

function hashStringSha256(value) {
  return crypto.createHash("sha256").update(value).digest()
}

function timingSafeHexEqual(aHex, bHex) {
  if (typeof aHex !== "string" || typeof bHex !== "string" || aHex.length !== bHex.length) {
    return false
  }
  return crypto.timingSafeEqual(Buffer.from(aHex, "hex"), Buffer.from(bHex, "hex"))
}

function verifyScryptPassword(password, storedHash) {
  if (typeof password !== "string" || typeof storedHash !== "string") return false
  const parts = storedHash.split(":")
  if (parts.length !== 2) return false
  const [salt, keyHex] = parts
  try {
    const derived = crypto.scryptSync(password, salt, 64).toString("hex")
    return timingSafeHexEqual(derived, keyHex)
  } catch {
    return false
  }
}

setInterval(() => {
  loadSessionsFromDisk()
  const now = Date.now()
  let changed = false
  for (const [hash, session] of sessions.entries()) {
    if (now > session.expiresAt) {
      sessions.delete(hash)
      changed = true
    }
  }
  if (changed) persistSessionsToDisk()
  for (const [ip, attempt] of loginAttempts.entries()) {
    if (now > attempt.resetTime) {
      loginAttempts.delete(ip)
    }
  }
}, 5 * 60 * 1000).unref()

export function verifyEmail(inputEmail) {
  if (typeof inputEmail !== "string") return false
  const normalized = inputEmail.trim().toLowerCase()
  if (!normalized) return false

  const adminProfile = readAdminProfile()
  if (adminProfile.emailOverride) {
    return crypto.timingSafeEqual(hashStringSha256(normalized), hashStringSha256(adminProfile.emailOverride))
  }

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_EMAIL.trim()) {
    const expected = process.env.ADMIN_EMAIL.trim().toLowerCase()
    return crypto.timingSafeEqual(hashStringSha256(normalized), hashStringSha256(expected))
  }

  const inputDigest = crypto.createHash("sha256").update(normalized).digest("hex")
  return timingSafeHexEqual(inputDigest, DEFAULT_EMAIL_HASH)
}

export function verifyPassword(inputPassword) {
  if (typeof inputPassword !== "string" || inputPassword.length === 0) return false

  const adminProfile = readAdminProfile()
  if (adminProfile.passwordHash && adminProfile.passwordHash !== DEFAULT_PASSWORD_HASH) {
    return verifyScryptPassword(inputPassword, adminProfile.passwordHash)
  }

  if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length > 0) {
    return crypto.timingSafeEqual(hashStringSha256(inputPassword), hashStringSha256(process.env.ADMIN_PASSWORD))
  }

  return verifyScryptPassword(inputPassword, adminProfile.passwordHash)
}

export function updateAdminPassword(currentPassword, newPassword) {
  if (!verifyPassword(currentPassword)) {
    return { ok: false, error: "La contraseña actual no es correcta." }
  }
  if (typeof newPassword !== "string" || newPassword.length < 6) {
    return { ok: false, error: "La nueva contraseña debe tener al menos 6 caracteres." }
  }
  const profile = readAdminProfile()
  profile.passwordHash = hashPassword(newPassword)
  writeAdminProfile(profile)
  return { ok: true }
}

export function checkLoginRateLimit(ip) {
  const now = Date.now()
  const entry = loginAttempts.get(ip)
  if (!entry || now > entry.resetTime) {
    return { allowed: true, remaining: LOGIN_MAX_ATTEMPTS }
  }
  if (entry.count >= LOGIN_MAX_ATTEMPTS) {
    const waitMinutes = Math.max(1, Math.ceil((entry.resetTime - now) / 60000))
    return { allowed: false, waitMinutes }
  }
  return { allowed: true, remaining: LOGIN_MAX_ATTEMPTS - entry.count }
}

export function recordFailedLogin(ip) {
  const now = Date.now()
  const entry = loginAttempts.get(ip)
  if (!entry || now > entry.resetTime) {
    loginAttempts.set(ip, { count: 1, resetTime: now + LOGIN_WINDOW_MS })
  } else {
    entry.count++
  }
}

export function clearLoginAttempts(ip) {
  loginAttempts.delete(ip)
}

function ensureAdminApiKey() {
  const profile = readAdminProfile()
  if (!profile.apiKey) {
    profile.apiKey = generateApiKey()
    writeAdminProfile(profile)
    syncKeyInSettings("", profile.apiKey, profile.name, "admin")
  }
  return profile
}

function ensureUserApiKey(userId) {
  const users = readUsers()
  const idx = users.findIndex((u) => u.id === userId)
  if (idx === -1) return null
  if (!users[idx].apiKey) {
    users[idx].apiKey = generateApiKey()
    users[idx].apiKeyChangesUsed = Number.isInteger(users[idx].apiKeyChangesUsed) ? users[idx].apiKeyChangesUsed : 0
    writeUsers(users)
    syncKeyInSettings("", users[idx].apiKey, users[idx].name, "user")
  }
  return users[idx]
}

export function createSession(email, role = "user", name = "", userId = null, remember = true) {
  loadSessionsFromDisk()
  const token = crypto.randomBytes(32).toString("hex")
  const tokenHash = hashSessionToken(token)
  const now = Date.now()
  const ttl = remember ? SESSION_TTL_MS : SESSION_TTL_SHORT_MS
  const session = {
    userId: role === "admin" ? "admin" : userId,
    email: email.trim().toLowerCase(),
    name: name || (role === "admin" ? "Veyrion" : ""),
    role,
    remember: Boolean(remember),
    createdAt: now,
    expiresAt: now + ttl,
  }
  sessions.set(tokenHash, session)
  persistSessionsToDisk()
  return { token, session }
}

export function registerUser({ name, email, password }) {
  const cleanName = typeof name === "string" ? name.trim().slice(0, 60) : ""
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : ""
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

  if (!cleanName || cleanName.length < 2) {
    return { ok: false, error: "Ingresa tu nombre completo (mínimo 2 caracteres)." }
  }
  if (!emailRegex.test(cleanEmail)) {
    return { ok: false, error: "Ingresa un correo electrónico válido." }
  }
  if (typeof password !== "string" || password.length < 6) {
    return { ok: false, error: "La contraseña debe tener al menos 6 caracteres." }
  }
  if (verifyEmail(cleanEmail)) {
    return { ok: false, error: "Ese correo ya se encuentra registrado." }
  }

  const users = readUsers()
  if (users.some((u) => u.email === cleanEmail)) {
    return { ok: false, error: "Ese correo ya se encuentra registrado." }
  }

  const apiKey = generateApiKey()
  const newUser = {
    id: crypto.randomBytes(8).toString("hex"),
    name: cleanName,
    email: cleanEmail,
    passwordHash: hashPassword(password),
    avatarUrl: "",
    apiKey,
    apiKeyChangesUsed: 0,
    role: "user",
    createdAt: new Date().toISOString(),
  }
  users.push(newUser)
  writeUsers(users)
  syncKeyInSettings("", apiKey, cleanName, "user")

  return {
    ok: true,
    user: {
      id: newUser.id,
      name: newUser.name,
      email: newUser.email,
      avatarUrl: newUser.avatarUrl,
      role: "user",
    },
  }
}

export function authenticateAccount(email, password) {
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : ""
  if (!cleanEmail || typeof password !== "string" || !password) {
    return null
  }

  if (verifyEmail(cleanEmail) && verifyPassword(password)) {
    const adminProfile = ensureAdminApiKey()
    return {
      userId: "admin",
      email: cleanEmail,
      name: adminProfile.name || "Veyrion",
      avatarUrl: adminProfile.avatarUrl || "",
      role: "admin",
    }
  }

  const users = readUsers()
  const found = users.find((u) => u.email === cleanEmail)
  if (!found) return null
  if (!verifyScryptPassword(password, found.passwordHash)) return null

  const synced = ensureUserApiKey(found.id) || found
  return {
    userId: synced.id,
    email: synced.email,
    name: synced.name,
    avatarUrl: synced.avatarUrl || "",
    role: synced.role === "admin" ? "admin" : "user",
  }
}

export function getAccountProfile(session) {
  if (!session) return null

  if (session.role === "admin") {
    const adminProfile = ensureAdminApiKey()
    return {
      id: "admin",
      name: adminProfile.name || "Veyrion",
      email: adminProfile.emailOverride || session.email,
      role: "admin",
      avatarUrl: adminProfile.avatarUrl || "",
      apiKey: adminProfile.apiKey,
      apiKeyChangesUsed: adminProfile.apiKeyChangesUsed || 0,
      maxApiKeyChanges: MAX_API_KEY_CHANGES,
      createdAt: adminProfile.createdAt,
    }
  }

  const user = ensureUserApiKey(session.userId)
  if (!user) return null
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: "user",
    avatarUrl: user.avatarUrl || "",
    apiKey: user.apiKey,
    apiKeyChangesUsed: Number.isInteger(user.apiKeyChangesUsed) ? user.apiKeyChangesUsed : 0,
    maxApiKeyChanges: MAX_API_KEY_CHANGES,
    createdAt: user.createdAt,
  }
}

export function updateAccountProfile(session, { name, email }) {
  const cleanName = typeof name === "string" ? name.trim().slice(0, 60) : ""
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : ""
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

  if (!cleanName || cleanName.length < 2) {
    return { ok: false, error: "El nombre debe tener al menos 2 caracteres." }
  }
  if (!emailRegex.test(cleanEmail)) {
    return { ok: false, error: "Ingresa un correo electrónico válido." }
  }

  if (session.role === "admin") {
    const users = readUsers()
    if (users.some((u) => u.email === cleanEmail)) {
      return { ok: false, error: "Ese correo ya está en uso por otra cuenta." }
    }
    const profile = ensureAdminApiKey()
    profile.name = cleanName
    profile.emailOverride = cleanEmail
    writeAdminProfile(profile)
    syncKeyInSettings(profile.apiKey, profile.apiKey, cleanName, "admin")
    session.name = cleanName
    session.email = cleanEmail
    if (session.token) {
      loadSessionsFromDisk()
      const keyHash = hashSessionToken(session.token)
      const stored = sessions.get(keyHash)
      if (stored) {
        stored.name = cleanName
        stored.email = cleanEmail
        persistSessionsToDisk()
      }
    }
    return { ok: true, profile: getAccountProfile(session) }
  }

  const users = readUsers()
  const idx = users.findIndex((u) => u.id === session.userId)
  if (idx === -1) return { ok: false, error: "Cuenta no encontrada." }

  const emailTakenByOther = users.some((u, i) => i !== idx && u.email === cleanEmail)
  if (emailTakenByOther || verifyEmail(cleanEmail)) {
    return { ok: false, error: "Ese correo ya está en uso por otra cuenta." }
  }

  users[idx].name = cleanName
  users[idx].email = cleanEmail
  writeUsers(users)
  syncKeyInSettings(users[idx].apiKey, users[idx].apiKey, cleanName, "user")
  session.name = cleanName
  session.email = cleanEmail
  if (session.token) {
    loadSessionsFromDisk()
    const keyHash = hashSessionToken(session.token)
    const stored = sessions.get(keyHash)
    if (stored) {
      stored.name = cleanName
      stored.email = cleanEmail
      persistSessionsToDisk()
    }
  }
  return { ok: true, profile: getAccountProfile(session) }
}

export function updateAccountPassword(session, currentPassword, newPassword) {
  if (typeof newPassword !== "string" || newPassword.length < 6) {
    return { ok: false, error: "La nueva contraseña debe tener al menos 6 caracteres." }
  }

  if (session.role === "admin") {
    return updateAdminPassword(currentPassword, newPassword)
  }

  const users = readUsers()
  const idx = users.findIndex((u) => u.id === session.userId)
  if (idx === -1) return { ok: false, error: "Cuenta no encontrada." }

  if (!verifyScryptPassword(currentPassword, users[idx].passwordHash)) {
    return { ok: false, error: "La contraseña actual no es correcta." }
  }
  users[idx].passwordHash = hashPassword(newPassword)
  writeUsers(users)
  return { ok: true }
}

export function updateAccountAvatar(session, avatarUrl) {
  if (session.role === "admin") {
    const profile = ensureAdminApiKey()
    const oldAvatar = profile.avatarUrl || ""
    profile.avatarUrl = avatarUrl || ""
    writeAdminProfile(profile)
    return { ok: true, oldAvatar, profile: getAccountProfile(session) }
  }

  const users = readUsers()
  const idx = users.findIndex((u) => u.id === session.userId)
  if (idx === -1) return { ok: false, error: "Cuenta no encontrada." }
  const oldAvatar = users[idx].avatarUrl || ""
  users[idx].avatarUrl = avatarUrl || ""
  writeUsers(users)
  return { ok: true, oldAvatar, profile: getAccountProfile(session) }
}

export function rotateAccountApiKey(session, customKey = "") {
  const settings = readJson(SETTINGS_PATH, { apiSettings: { apikey: {} }, apiKeys: [] })
  let desiredKey = typeof customKey === "string" ? customKey.trim() : ""

  if (desiredKey) {
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(desiredKey)) {
      return {
        ok: false,
        error: "La API key solo puede contener letras, números, guiones y guiones bajos (4-64 caracteres).",
      }
    }
    if (settings.apiSettings?.apikey?.[desiredKey]) {
      return { ok: false, error: "Esa API key ya está registrada. Prueba con otra o genera una automáticamente." }
    }
  } else {
    desiredKey = generateApiKey()
  }

  if (session.role === "admin") {
    const profile = ensureAdminApiKey()
    if (profile.apiKeyChangesUsed >= MAX_API_KEY_CHANGES) {
      return {
        ok: false,
        error: `Has alcanzado el límite máximo de ${MAX_API_KEY_CHANGES} cambios de API key.`,
      }
    }
    const oldKey = profile.apiKey
    profile.apiKey = desiredKey
    profile.apiKeyChangesUsed = (profile.apiKeyChangesUsed || 0) + 1
    writeAdminProfile(profile)
    syncKeyInSettings(oldKey, desiredKey, profile.name, "admin")
    return { ok: true, profile: getAccountProfile(session) }
  }

  const users = readUsers()
  const idx = users.findIndex((u) => u.id === session.userId)
  if (idx === -1) return { ok: false, error: "Cuenta no encontrada." }

  const used = Number.isInteger(users[idx].apiKeyChangesUsed) ? users[idx].apiKeyChangesUsed : 0
  if (used >= MAX_API_KEY_CHANGES) {
    return {
      ok: false,
      error: `Has alcanzado el límite máximo de ${MAX_API_KEY_CHANGES} cambios de API key.`,
    }
  }
  const oldKey = users[idx].apiKey
  users[idx].apiKey = desiredKey
  users[idx].apiKeyChangesUsed = used + 1
  writeUsers(users)
  syncKeyInSettings(oldKey, desiredKey, users[idx].name, "user")
  return { ok: true, profile: getAccountProfile(session) }
}

export function destroySession(token) {
  if (!token) return
  loadSessionsFromDisk()
  if (sessions.delete(hashSessionToken(token))) {
    persistSessionsToDisk()
  }
}

function parseCookies(cookieHeader) {
  const cookies = {}
  if (!cookieHeader || typeof cookieHeader !== "string") return cookies
  cookieHeader.split(";").forEach((part) => {
    const idx = part.indexOf("=")
    if (idx === -1) return
    const key = part.slice(0, idx).trim()
    const val = part.slice(idx + 1).trim()
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val)
      } catch {
        cookies[key] = val
      }
    }
  })
  return cookies
}

export function extractToken(req) {
  const authHeader = req.headers.authorization
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim()
    if (bearer) return bearer
  }
  const cookies = parseCookies(req.headers.cookie)
  return cookies[SESSION_COOKIE_NAME] || null
}

export function getSession(req) {
  const token = extractToken(req)
  if (!token) return null
  loadSessionsFromDisk()
  const tokenHash = hashSessionToken(token)
  const session = sessions.get(tokenHash)
  if (!session) return null
  const now = Date.now()
  if (now > session.expiresAt) {
    sessions.delete(tokenHash)
    persistSessionsToDisk()
    return null
  }
  if (session.remember !== false && session.expiresAt - now < SESSION_RENEW_THRESHOLD_MS) {
    session.expiresAt = now + SESSION_TTL_MS
    persistSessionsToDisk()
  }
  return { token, ...session }
}

function isHttpsRequest(req) {
  const proto = (req.headers["x-forwarded-proto"] || "").toString().split(",")[0].trim()
  return req.secure || proto === "https"
}

export function setSessionCookie(req, res, token, remember = true) {
  const ttlMs = remember ? SESSION_TTL_MS : SESSION_TTL_SHORT_MS
  const maxAge = Math.floor(ttlMs / 1000)
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${maxAge}`,
  ]
  if (isHttpsRequest(req)) {
    parts.push("Secure", "SameSite=None", "Partitioned")
  } else {
    parts.push("SameSite=Lax")
  }
  res.setHeader("Set-Cookie", parts.join("; "))
}

export function clearSessionCookie(req, res) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "Max-Age=0",
  ]
  if (isHttpsRequest(req)) {
    parts.push("Secure", "SameSite=None", "Partitioned")
  } else {
    parts.push("SameSite=Lax")
  }
  res.setHeader("Set-Cookie", parts.join("; "))
}

export function verifyCsrf(req) {
  const customHeader = req.headers["x-requested-with"]
  if (customHeader === "OmniAPI") return true

  const origin = req.headers.origin
  if (!origin) return false
  try {
    const originHost = new URL(origin).host
    const forwardedHost = (req.headers["x-forwarded-host"] || "").toString().split(",")[0].trim()
    const host = (forwardedHost || req.headers.host || "").toString().trim()
    return Boolean(host) && originHost === host
  } catch {
    return false
  }
}

export function requireAuth(req, res, next) {
  const session = getSession(req)
  if (!session) {
    return res.status(401).json({
      status: false,
      error: "No autorizado",
      message: "Debes iniciar sesión para acceder a tu perfil.",
    })
  }
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    const usingCookie = !req.headers.authorization?.startsWith("Bearer ")
    if (usingCookie && !verifyCsrf(req)) {
      return res.status(403).json({
        status: false,
        error: "Solicitud bloqueada",
        message: "Verificación de origen inválida.",
      })
    }
  }
  req.authSession = session
  next()
}

export function requireAdmin(req, res, next) {
  const session = getSession(req)
  if (!session || session.role !== "admin") {
    return res.status(session ? 403 : 401).json({
      status: false,
      error: session ? "Acceso restringido" : "No autorizado",
      message: session
        ? "Esta sección es exclusiva para administradores."
        : "Debes iniciar sesión como administrador para acceder a este recurso.",
    })
  }
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    const usingCookie = !req.headers.authorization?.startsWith("Bearer ")
    if (usingCookie && !verifyCsrf(req)) {
      return res.status(403).json({
        status: false,
        error: "Solicitud bloqueada",
        message: "Verificación de origen inválida.",
      })
    }
  }
  req.adminSession = session
  next()
}

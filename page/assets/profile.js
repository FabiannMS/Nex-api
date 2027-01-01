let profile = null
let keyVisible = false
let profLang = "curl"

const els = {
  adminNavLink: document.getElementById("adminNavLink"),
  avatarCircle: document.getElementById("avatarCircle"),
  avatarFileInput: document.getElementById("avatarFileInput"),
  avatarPickBtn: document.getElementById("avatarPickBtn"),
  avatarPickTextBtn: document.getElementById("avatarPickTextBtn"),
  avatarRemoveBtn: document.getElementById("avatarRemoveBtn"),
  profileDisplayName: document.getElementById("profileDisplayName"),
  profileRoleLabel: document.getElementById("profileRoleLabel"),
  profileEmailLabel: document.getElementById("profileEmailLabel"),
  apiKeyText: document.getElementById("apiKeyText"),
  toggleKeyBtn: document.getElementById("toggleKeyBtn"),
  copyKeyBtn: document.getElementById("copyKeyBtn"),
  verifyKeyBtn: document.getElementById("verifyKeyBtn"),
  verifyStatusLine: document.getElementById("verifyStatusLine"),
  quotaCounter: document.getElementById("quotaCounter"),
  quotaSlots: document.getElementById("quotaSlots"),
  quotaFill: document.getElementById("quotaFill"),
  quotaHint: document.getElementById("quotaHint"),
  rotateKeyForm: document.getElementById("rotateKeyForm"),
  customKeyInput: document.getElementById("customKeyInput"),
  genKeySuggestBtn: document.getElementById("genKeySuggestBtn"),
  rotateKeyBtn: document.getElementById("rotateKeyBtn"),
  profSnippetCode: document.getElementById("profSnippetCode"),
  copyProfSnippetBtn: document.getElementById("copyProfSnippetBtn"),
  profileFavsList: document.getElementById("profileFavsList"),
  profileHistoryList: document.getElementById("profileHistoryList"),
  clearProfileHistoryBtn: document.getElementById("clearProfileHistoryBtn"),
  profileForm: document.getElementById("profileForm"),
  nameInput: document.getElementById("nameInput"),
  emailInput: document.getElementById("emailInput"),
  saveProfileBtn: document.getElementById("saveProfileBtn"),
  passwordForm: document.getElementById("passwordForm"),
  pwdCurrent: document.getElementById("pwdCurrent"),
  pwdNew: document.getElementById("pwdNew"),
  pwdConfirm: document.getElementById("pwdConfirm"),
  pwdStrengthBars: document.getElementById("pwdStrengthBars"),
  pwdStrengthLabel: document.getElementById("pwdStrengthLabel"),
  savePwdBtn: document.getElementById("savePwdBtn"),
  logoutBtn: document.getElementById("logoutBtn"),
}

function initialsOf(name) {
  const clean = String(name || "OM").trim()
  const parts = clean.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return clean.slice(0, 2).toUpperCase()
}

function maskKey(key) {
  if (!key) return "—"
  if (key.length <= 10) return "•".repeat(key.length)
  return `${key.slice(0, 7)}${"•".repeat(Math.min(18, key.length - 10))}${key.slice(-3)}`
}

function renderSnippet() {
  if (!els.profSnippetCode) return
  const origin = window.location.origin
  const key = keyVisible && profile?.apiKey ? profile.apiKey : "TU_API_KEY"
  const url = `${origin}/search/pinterest?q=minimalist&key=${encodeURIComponent(key)}`
  if (profLang === "js") {
    els.profSnippetCode.textContent = `const res = await fetch("${url}");\nconst data = await res.json();\nconsole.log(data);`
  } else if (profLang === "py") {
    els.profSnippetCode.textContent = `import requests\n\nres = requests.get("${url}")\nprint(res.json())`
  } else {
    els.profSnippetCode.textContent = `curl "${url}"`
  }
}

function renderFavoritesAndHistory() {
  if (els.profileFavsList) {
    const favs = window.OmniStore ? window.OmniStore.getFavorites() : []
    els.profileFavsList.innerHTML = ""
    if (!favs.length) {
      els.profileFavsList.innerHTML = '<p class="hint-line">Aún no has guardado endpoints favoritos desde Documentación.</p>'
    } else {
      favs.slice(0, 6).forEach((basePath) => {
        const a = document.createElement("a")
        a.href = `/docs?endpoint=${encodeURIComponent(basePath)}`
        a.className = "mini-fav-link"
        const code = document.createElement("code")
        code.textContent = basePath
        const arr = document.createElement("span")
        arr.style.color = "var(--accent)"
        arr.style.display = "inline-flex"
        arr.style.alignItems = "center"
        arr.setAttribute("aria-hidden", "true")
        arr.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>'
        a.append(code, arr)
        els.profileFavsList.appendChild(a)
      })
    }
  }

  if (els.profileHistoryList) {
    const history = window.OmniStore ? window.OmniStore.getHistory() : []
    els.profileHistoryList.innerHTML = ""
    if (!history.length) {
      els.profileHistoryList.innerHTML = '<p class="hint-line">Tus últimas solicitudes en el probador de Documentación aparecerán aquí.</p>'
    } else {
      history.slice(0, 5).forEach((h) => {
        const row = document.createElement("div")
        row.className = "mini-history-row"
        const left = document.createElement("strong")
        left.textContent = h.name
        const right = document.createElement("span")
        right.className = `mono ${h.status >= 400 ? "status-error" : "status-ready"}`
        right.textContent = `HTTP ${h.status || "ERR"} · ${h.ms} ms`
        row.append(left, right)
        els.profileHistoryList.appendChild(row)
      })
    }
  }
}

function updateThemeSegButtons() {
  const current = window.OmniTheme?.get ? window.OmniTheme.get() : (localStorage.getItem("omni_theme") || "system")
  document.querySelectorAll("[data-set-theme]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.setTheme === current)
  })
}

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "OmniAPI",
      ...(options.headers || {}),
    },
  })
  if (res.status === 401) {
    window.location.href = "/login"
    throw new Error("Sesión expirada")
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data.status === false) {
    throw new Error(data.message || data.error || "No se pudo completar la acción")
  }
  return data
}

function renderProfile() {
  if (!profile) return

  if (els.adminNavLink) {
    els.adminNavLink.style.display = profile.role === "admin" ? "inline-flex" : "none"
  }

  els.profileDisplayName.textContent = profile.name || "Usuario"
  els.profileRoleLabel.textContent = profile.role === "admin" ? "Administrador" : "Desarrollador"
  els.profileEmailLabel.textContent = profile.email || ""

  els.avatarCircle.innerHTML = ""
  if (profile.avatarUrl) {
    const img = document.createElement("img")
    img.src = profile.avatarUrl
    img.alt = profile.name || "Avatar"
    img.onerror = () => {
      els.avatarCircle.textContent = initialsOf(profile.name)
    }
    els.avatarCircle.appendChild(img)
    els.avatarRemoveBtn.style.display = "inline-flex"
  } else {
    els.avatarCircle.textContent = initialsOf(profile.name)
    els.avatarRemoveBtn.style.display = "none"
  }

  els.nameInput.value = profile.name || ""
  els.emailInput.value = profile.email || ""

  els.apiKeyText.textContent = keyVisible ? profile.apiKey || "—" : maskKey(profile.apiKey)
  els.toggleKeyBtn.textContent = keyVisible ? "Ocultar" : "Mostrar"

  const used = Number(profile.apiKeyChangesUsed || 0)
  const max = Number(profile.maxApiKeyChanges || 5)
  const remaining = Math.max(0, max - used)
  const pct = Math.min(100, Math.round((used / max) * 100))

  els.quotaCounter.textContent = `${used}/${max}`
  if (els.quotaFill) {
    els.quotaFill.style.width = `${pct}%`
    els.quotaFill.classList.toggle("full", remaining === 0)
  }
  if (els.quotaSlots) {
    els.quotaSlots.querySelectorAll("span").forEach((s, i) => {
      s.className = ""
      if (i < used) s.classList.add(remaining === 0 ? "exhausted" : "used")
    })
  }

  if (remaining === 0) {
    els.quotaHint.textContent = "Has alcanzado el límite de 5 cambios permitidos para tu API key."
    els.customKeyInput.disabled = true
    els.genKeySuggestBtn.disabled = true
    els.rotateKeyBtn.disabled = true
  } else {
    els.quotaHint.textContent = `Te ${remaining === 1 ? "queda 1 cambio disponible" : `quedan ${remaining} cambios disponibles`}. Al cambiarla, la anterior deja de funcionar al instante.`
    els.customKeyInput.disabled = false
    els.genKeySuggestBtn.disabled = false
    els.rotateKeyBtn.disabled = false
  }

  renderSnippet()
}

function generateSuggestedKey() {
  const bytes = new Uint8Array(10)
  if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  return `omni_${hex}`
}

function evaluatePasswordStrength(val) {
  let score = 0
  if (val.length >= 6) score++
  if (val.length >= 10) score++
  if (/[A-Z]/.test(val) && /[a-z]/.test(val)) score++
  if (/\d/.test(val) || /[^a-zA-Z0-9]/.test(val)) score++
  return Math.min(4, score)
}

function triggerFilePicker() {
  els.avatarFileInput.value = ""
  els.avatarFileInput.click()
}

// Listeners
els.avatarPickBtn.addEventListener("click", triggerFilePicker)
els.avatarPickTextBtn.addEventListener("click", triggerFilePicker)

els.avatarFileInput.addEventListener("change", () => {
  const file = els.avatarFileInput.files?.[0]
  if (!file) return
  if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
    window.OmniUI.toast("Usa una imagen PNG, JPG, WebP o GIF.", "error")
    return
  }
  if (file.size > 2 * 1024 * 1024) {
    window.OmniUI.toast("La imagen debe pesar máximo 2 MB.", "error")
    return
  }
  const reader = new FileReader()
  reader.onload = async () => {
    try {
      const data = await apiFetch("/api/profile/avatar", {
        method: "POST",
        body: JSON.stringify({ dataUrl: String(reader.result || "") }),
      })
      profile = data.profile
      renderProfile()
      window.OmniUI.toast("Foto de perfil actualizada", "success")
    } catch (err) {
      window.OmniUI.toast(err.message, "error")
    }
  }
  reader.onerror = () => window.OmniUI.toast("No se pudo leer la imagen.", "error")
  reader.readAsDataURL(file)
})

els.avatarRemoveBtn.addEventListener("click", async () => {
  try {
    const data = await apiFetch("/api/profile/avatar", { method: "DELETE" })
    profile = data.profile
    renderProfile()
    window.OmniUI.toast("Foto de perfil eliminada", "success")
  } catch (err) {
    window.OmniUI.toast(err.message, "error")
  }
})

els.toggleKeyBtn.addEventListener("click", () => {
  keyVisible = !keyVisible
  renderProfile()
})

els.copyKeyBtn.addEventListener("click", () => {
  if (profile?.apiKey) window.OmniUI.copy(profile.apiKey, "API key copiada")
})

els.verifyKeyBtn?.addEventListener("click", async () => {
  els.verifyKeyBtn.disabled = true
  els.verifyKeyBtn.textContent = "Verificando..."
  els.verifyStatusLine.style.display = "block"
  els.verifyStatusLine.className = "verify-line"
  els.verifyStatusLine.textContent = "Comprobando sesión y API key..."
  const t0 = performance.now()
  try {
    const data = await apiFetch("/api/profile")
    const ms = Math.round(performance.now() - t0)
    profile = data.profile
    renderProfile()
    els.verifyStatusLine.className = "verify-line ok"
    els.verifyStatusLine.textContent = `Sesión y clave activas · Respuesta del servidor en ${ms} ms`
  } catch (err) {
    els.verifyStatusLine.className = "verify-line err"
    els.verifyStatusLine.textContent = err.message || "Error al verificar"
  } finally {
    els.verifyKeyBtn.disabled = false
    els.verifyKeyBtn.textContent = "Verificar estado"
  }
})

els.genKeySuggestBtn?.addEventListener("click", () => {
  els.customKeyInput.value = generateSuggestedKey()
  window.OmniUI.toast("Clave sugerida generada", "info")
})

document.querySelectorAll("[data-prof-lang]").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll("[data-prof-lang]").forEach((t) => t.classList.remove("active"))
    tab.classList.add("active")
    profLang = tab.dataset.profLang
    renderSnippet()
  })
})

els.copyProfSnippetBtn?.addEventListener("click", () => {
  if (els.profSnippetCode?.textContent) {
    window.OmniUI.copy(els.profSnippetCode.textContent, "Código copiado")
  }
})

els.clearProfileHistoryBtn?.addEventListener("click", () => {
  window.OmniStore?.clearHistory()
  renderFavoritesAndHistory()
  window.OmniUI.toast("Historial local limpiado", "info")
})

els.rotateKeyForm.addEventListener("submit", async (e) => {
  e.preventDefault()
  const customKey = els.customKeyInput.value.trim()
  els.rotateKeyBtn.disabled = true
  els.rotateKeyBtn.textContent = "Cambiando..."
  try {
    const data = await apiFetch("/api/profile/apikey", {
      method: "POST",
      body: JSON.stringify({ customKey }),
    })
    profile = data.profile
    els.customKeyInput.value = ""
    keyVisible = true
    renderProfile()
    window.OmniUI.toast(`API key actualizada (${profile.apiKeyChangesUsed}/${profile.maxApiKeyChanges})`, "success")
  } catch (err) {
    window.OmniUI.toast(err.message, "error")
  } finally {
    els.rotateKeyBtn.textContent = "Cambiar API key"
    renderProfile()
  }
})

els.profileForm.addEventListener("submit", async (e) => {
  e.preventDefault()
  const name = els.nameInput.value.trim()
  const email = els.emailInput.value.trim()
  els.saveProfileBtn.disabled = true
  els.saveProfileBtn.textContent = "Guardando..."
  try {
    const data = await apiFetch("/api/profile", {
      method: "PUT",
      body: JSON.stringify({ name, email }),
    })
    profile = data.profile
    renderProfile()
    window.OmniUI.toast("Datos del perfil guardados", "success")
  } catch (err) {
    window.OmniUI.toast(err.message, "error")
  } finally {
    els.saveProfileBtn.disabled = false
    els.saveProfileBtn.textContent = "Guardar cambios"
  }
})

els.pwdNew?.addEventListener("input", () => {
  const val = els.pwdNew.value
  const score = val ? evaluatePasswordStrength(val) : 0
  const labels = ["Mínimo 6 caracteres", "Débil", "Media", "Buena", "Fuerte"]
  els.pwdStrengthLabel.textContent = labels[score]
  els.pwdStrengthBars.querySelectorAll("span").forEach((bar, i) => {
    bar.className = i < score ? `lvl-${score}` : ""
  })
})

els.passwordForm.addEventListener("submit", async (e) => {
  e.preventDefault()
  const currentPassword = els.pwdCurrent.value
  const newPassword = els.pwdNew.value
  const confirm = els.pwdConfirm.value
  if (newPassword !== confirm) {
    window.OmniUI.toast("Las contraseñas nuevas no coinciden.", "error")
    return
  }
  els.savePwdBtn.disabled = true
  els.savePwdBtn.textContent = "Guardando..."
  try {
    await apiFetch("/api/profile/password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    })
    els.passwordForm.reset()
    els.pwdStrengthBars?.querySelectorAll("span").forEach((bar) => (bar.className = ""))
    if (els.pwdStrengthLabel) els.pwdStrengthLabel.textContent = "Mínimo 6 caracteres"
    window.OmniUI.toast("Contraseña actualizada correctamente", "success")
  } catch (err) {
    window.OmniUI.toast(err.message, "error")
  } finally {
    els.savePwdBtn.disabled = false
    els.savePwdBtn.textContent = "Actualizar contraseña"
  }
})

document.querySelectorAll("[data-prof-sec]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.profSec
    document.querySelectorAll("[data-prof-sec]").forEach((b) => b.classList.toggle("active", b === btn))
    document.querySelectorAll("[data-profile-section]").forEach((card) => {
      const show = target === "all" || card.dataset.profileSection === target
      card.style.display = show ? "" : "none"
      if (show) {
        card.style.animation = "none"
        void card.offsetWidth
        card.style.animation = ""
      }
    })
  })
})

document.querySelectorAll("[data-set-theme]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.setTheme
    if (window.OmniTheme?.set) {
      window.OmniTheme.set(target)
    } else {
      localStorage.setItem("omni_theme", target)
      const isDark = target === "dark" || (target === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches)
      document.documentElement.classList.toggle("dark", isDark)
    }
    updateThemeSegButtons()
  })
})

const themeObs = new MutationObserver(updateThemeSegButtons)
themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
window.addEventListener("storage", (e) => {
  if (e.key === "omni_theme") updateThemeSegButtons()
})
document.addEventListener("click", (e) => {
  if (e.target?.closest?.("[data-theme-opt], [data-drawer-theme]")) {
    setTimeout(updateThemeSegButtons, 0)
  }
})
updateThemeSegButtons()

els.logoutBtn.addEventListener("click", async () => {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "X-Requested-With": "OmniAPI" },
      credentials: "same-origin",
    })
  } finally {
    window.location.href = "/login"
  }
})

renderFavoritesAndHistory()
apiFetch("/api/profile")
  .then((data) => {
    profile = data.profile
    renderProfile()
  })
  .catch(() => {})

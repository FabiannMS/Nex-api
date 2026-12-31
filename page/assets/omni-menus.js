(function () {
  const FAVS_KEY = "omni_favs_v1"
  const HIST_KEY = "omni_history_v1"

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key)
      return raw ? JSON.parse(raw) : fallback
    } catch {
      return fallback
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // storage quota ignored
    }
  }

  window.OmniStore = {
    getFavorites() {
      const arr = readJson(FAVS_KEY, [])
      return Array.isArray(arr) ? arr : []
    },
    isFavorite(basePath) {
      return window.OmniStore.getFavorites().includes(basePath)
    },
    toggleFavorite(basePath) {
      const list = window.OmniStore.getFavorites()
      const idx = list.indexOf(basePath)
      let added = false
      if (idx >= 0) list.splice(idx, 1)
      else {
        list.unshift(basePath)
        added = true
      }
      writeJson(FAVS_KEY, list.slice(0, 60))
      window.dispatchEvent(new CustomEvent("omni:favorites-changed", { detail: list }))
      return added
    },
    getHistory() {
      const arr = readJson(HIST_KEY, [])
      return Array.isArray(arr) ? arr : []
    },
    addHistory(entry) {
      const list = window.OmniStore.getHistory()
      list.unshift({
        name: entry.name || "Endpoint",
        path: entry.path || "",
        status: Number(entry.status || 0),
        ms: Number(entry.ms || 0),
        timestamp: new Date().toISOString(),
      })
      writeJson(HIST_KEY, list.slice(0, 20))
      window.dispatchEvent(new CustomEvent("omni:history-changed", { detail: list.slice(0, 20) }))
    },
    clearHistory() {
      writeJson(HIST_KEY, [])
      window.dispatchEvent(new CustomEvent("omni:history-changed", { detail: [] }))
    },
  }

  // Smooth count-up animation for real metrics
  if (!window.OmniUI) window.OmniUI = {}
  window.OmniUI.animateCount = function animateCount(el, target, suffix = "") {
    if (!el) return
    const num = Number(target)
    if (!Number.isFinite(num)) {
      el.textContent = String(target)
      return
    }
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduced || num === 0) {
      el.textContent = `${num}${suffix}`
      return
    }
    const start = performance.now()
    const duration = 680
    function step(now) {
      const p = Math.min((now - start) / duration, 1)
      const eased = 1 - Math.pow(1 - p, 3)
      el.textContent = `${Math.round(num * eased)}${suffix}`
      if (p < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }

  function slugify(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
  }

  // Global Command Palette (Ctrl+K / Cmd+K)
  let backdrop = null
  let inputEl = null
  let listEl = null
  let selectedIndex = 0
  let currentItems = []
  let cachedSettings = null
  let cachedSession = null

  async function ensureData() {
    if (!cachedSettings) {
      cachedSettings = await fetch("/api/settings")
        .then((r) => r.json())
        .catch(() => ({ categories: [] }))
    }
    if (!cachedSession) {
      cachedSession = await fetch("/api/auth/session", { credentials: "same-origin" })
        .then((r) => r.json())
        .catch(() => ({ authenticated: false }))
    }
  }

  function buildPaletteItems() {
    const items = [
      { group: "Navegación", title: "Inicio", desc: "Panel principal de OmniAPI", action: () => (window.location.href = "/") },
      { group: "Navegación", title: "Documentación", desc: "Explora y prueba endpoints en vivo", action: () => (window.location.href = "/docs") },
      { group: "Navegación", title: "Soporte", desc: "Preguntas frecuentes y ayuda", action: () => (window.location.href = "/support") },
    ]
    if (cachedSession?.authenticated) {
      items.push({
        group: "Navegación",
        title: "Mi perfil",
        desc: "Gestiona tu API key y datos",
        action: () => (window.location.href = "/profile"),
      })
      if (cachedSession.user?.role === "admin") {
        items.push({
          group: "Navegación",
          title: "Panel Admin",
          desc: "Métricas, claves y configuración",
          action: () => (window.location.href = "/admin"),
        })
      }
    } else {
      items.push({
        group: "Navegación",
        title: "Acceder / Crear cuenta",
        desc: "Inicia sesión para obtener tu API key",
        action: () => (window.location.href = "/login"),
      })
    }

    items.push({
      group: "Acciones",
      title: "Cambiar tema claro / oscuro",
      desc: "Alterna el modo visual de OmniAPI",
      action: () => {
        const btn = document.querySelector("[data-theme-toggle]")
        if (btn) btn.click()
      },
    })

    const categories = Array.isArray(cachedSettings?.categories) ? cachedSettings.categories : []
    categories.forEach((cat) => {
      const slug = slugify(cat.name)
      const count = (cat.items || []).length
      items.push({
        group: "Categorías",
        title: cat.name,
        desc: `${count} ${count === 1 ? "ruta" : "rutas"}`,
        action: () => {
          if (window.location.pathname.startsWith("/docs")) {
            const target = document.getElementById(slug)
            if (target) target.scrollIntoView({ behavior: "smooth", block: "start" })
          } else {
            window.location.href = `/docs#${encodeURIComponent(slug)}`
          }
        },
      })
      ;(cat.items || []).forEach((ep) => {
        const basePath = String(ep.path || "").split("?")[0]
        items.push({
          group: "Endpoints",
          title: ep.name,
          desc: `${cat.name} · ${basePath}`,
          mono: basePath,
          action: () => {
            window.location.href = `/docs?endpoint=${encodeURIComponent(basePath)}`
          },
        })
      })
    })

    return items
  }

  function renderPaletteList() {
    if (!listEl) return
    const q = (inputEl.value || "").trim().toLowerCase()
    const all = buildPaletteItems()
    currentItems = all.filter((it) => {
      if (!q) return true
      return (
        it.title.toLowerCase().includes(q) ||
        it.desc.toLowerCase().includes(q) ||
        it.group.toLowerCase().includes(q)
      )
    }).slice(0, 28)

    if (selectedIndex >= currentItems.length) selectedIndex = 0
    listEl.innerHTML = ""

    if (!currentItems.length) {
      listEl.innerHTML = '<div class="cmd-empty">No se encontraron resultados para tu búsqueda.</div>'
      return
    }

    let lastGroup = ""
    currentItems.forEach((it, idx) => {
      if (it.group !== lastGroup) {
        lastGroup = it.group
        const gEl = document.createElement("div")
        gEl.className = "cmd-group-label"
        gEl.textContent = lastGroup
        listEl.appendChild(gEl)
      }
      const btn = document.createElement("button")
      btn.type = "button"
      btn.className = `cmd-item${idx === selectedIndex ? " active" : ""}`
      const left = document.createElement("div")
      left.className = "cmd-item-left"
      const title = document.createElement("strong")
      title.textContent = it.title
      const desc = document.createElement("span")
      desc.textContent = it.desc
      left.append(title, desc)
      const arrow = document.createElement("span")
      arrow.className = "cmd-item-arrow"
      arrow.textContent = "↵"
      btn.append(left, arrow)
      btn.addEventListener("mouseenter", () => {
        selectedIndex = idx
        listEl.querySelectorAll(".cmd-item").forEach((b, i) => b.classList.toggle("active", i === idx))
      })
      btn.addEventListener("click", () => {
        closePalette()
        it.action()
      })
      listEl.appendChild(btn)
    })
  }

  function ensurePaletteDom() {
    if (backdrop) return
    backdrop = document.createElement("div")
    backdrop.id = "omniCmdBackdrop"
    backdrop.className = "cmd-backdrop"
    backdrop.setAttribute("role", "dialog")
    backdrop.setAttribute("aria-modal", "true")
    backdrop.setAttribute("aria-label", "Menú rápido de comandos")

    backdrop.innerHTML = `
      <div class="cmd-dialog">
        <div class="cmd-search-bar">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <input id="omniCmdInput" type="search" placeholder="Buscar endpoint, categoría o página..." autocomplete="off" />
          <kbd class="cmd-kbd">Esc</kbd>
        </div>
        <div class="cmd-list" id="omniCmdList"></div>
        <div class="cmd-foot">
          <span>↑↓ Navegar</span>
          <span>↵ Abrir</span>
          <span>Esc Cerrar</span>
        </div>
      </div>
    `
    document.body.appendChild(backdrop)
    inputEl = backdrop.querySelector("#omniCmdInput")
    listEl = backdrop.querySelector("#omniCmdList")

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closePalette()
    })
    inputEl.addEventListener("input", () => {
      selectedIndex = 0
      renderPaletteList()
    })
    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault()
        if (currentItems.length) {
          selectedIndex = (selectedIndex + 1) % currentItems.length
          renderPaletteList()
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault()
        if (currentItems.length) {
          selectedIndex = (selectedIndex - 1 + currentItems.length) % currentItems.length
          renderPaletteList()
        }
      } else if (e.key === "Enter" && currentItems[selectedIndex]) {
        e.preventDefault()
        const item = currentItems[selectedIndex]
        closePalette()
        item.action()
      }
    })
  }

  async function openPalette() {
    ensurePaletteDom()
    backdrop.classList.add("open")
    document.body.style.overflow = "hidden"
    inputEl.value = ""
    selectedIndex = 0
    renderPaletteList()
    setTimeout(() => inputEl.focus(), 20)
    await ensureData()
    if (backdrop.classList.contains("open")) {
      renderPaletteList()
    }
  }

  function closePalette() {
    if (!backdrop) return
    backdrop.classList.remove("open")
    document.body.style.overflow = ""
  }

  window.OmniPalette = {
    open: openPalette,
    close: closePalette,
    toggle() {
      if (backdrop?.classList.contains("open")) closePalette()
      else openPalette()
    },
    setSettings(s) {
      cachedSettings = s
    },
  }

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault()
      window.OmniPalette.toggle()
    } else if (e.key === "Escape" && backdrop?.classList.contains("open")) {
      closePalette()
    }
  })

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-open-palette]").forEach((btn) => {
      btn.addEventListener("click", openPalette)
    })
  })
})()

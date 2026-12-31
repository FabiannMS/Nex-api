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

  // Shared live clock / uptime / usage helpers (100% real server metrics)
  window.OmniStats = {
    pad(n) {
      return String(Math.max(0, Math.floor(n))).padStart(2, "0")
    },
    formatUptime(totalSeconds) {
      const s = Math.max(0, Math.floor(Number(totalSeconds) || 0))
      const days = Math.floor(s / 86400)
      const hrs = Math.floor((s % 86400) / 3600)
      const mins = Math.floor((s % 3600) / 60)
      const secs = s % 60
      if (days > 0) return `${days}d ${this.pad(hrs)}h ${this.pad(mins)}m ${this.pad(secs)}s`
      return `${this.pad(hrs)}h ${this.pad(mins)}m ${this.pad(secs)}s`
    },
    formatClock(date = new Date()) {
      return `${this.pad(date.getHours())}:${this.pad(date.getMinutes())}:${this.pad(date.getSeconds())}`
    },
    formatDateLong(date = new Date()) {
      try {
        return new Intl.DateTimeFormat("es-ES", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        }).format(date)
      } catch {
        return date.toLocaleDateString()
      }
    },
    formatShortTime(iso) {
      if (!iso) return "—"
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return "—"
      return `${this.pad(d.getHours())}:${this.pad(d.getMinutes())}:${this.pad(d.getSeconds())}`
    },
    formatRelative(iso) {
      if (!iso) return "Sin uso reciente"
      const ts = Date.parse(iso)
      if (!Number.isFinite(ts)) return "Sin uso reciente"
      const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
      if (diffSec < 60) return `Hace ${diffSec} s`
      const mins = Math.floor(diffSec / 60)
      if (mins < 60) return `Hace ${mins} min`
      const hrs = Math.floor(mins / 60)
      if (hrs < 24) return `Hace ${hrs} h`
      const days = Math.floor(hrs / 24)
      return `Hace ${days} d`
    },
    async fetchStats() {
      const res = await fetch("/api/stats", { cache: "no-store" })
      if (!res.ok) throw new Error("stats unavailable")
      return res.json()
    },
  }

  function initScrollProgress() {
    if (document.querySelector(".scroll-progress")) return
    const bar = document.createElement("div")
    bar.className = "scroll-progress"
    bar.setAttribute("aria-hidden", "true")
    document.body.prepend(bar)

    const topbar = document.querySelector(".topbar")

    // Floating Back-to-Top button with circular progress ring
    const CIRC = 2 * Math.PI * 21
    const topBtn = document.createElement("button")
    topBtn.type = "button"
    topBtn.className = "omni-top-btn"
    topBtn.setAttribute("aria-label", "Volver arriba")
    topBtn.innerHTML = `
      <svg class="omni-top-ring" viewBox="0 0 46 46" aria-hidden="true">
        <circle cx="23" cy="23" r="21" stroke-dasharray="${CIRC.toFixed(2)}" stroke-dashoffset="${CIRC.toFixed(2)}"></circle>
      </svg>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>
    `
    topBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" })
    })
    document.body.appendChild(topBtn)
    const ringCircle = topBtn.querySelector("circle")

    let ticking = false
    const update = () => {
      const doc = document.documentElement
      const max = doc.scrollHeight - doc.clientHeight
      const ratio = max > 0 ? Math.min(1, Math.max(0, doc.scrollTop / max)) : 0
      bar.style.transform = `scaleX(${ratio})`
      if (ringCircle) {
        ringCircle.style.strokeDashoffset = (CIRC * (1 - ratio)).toFixed(2)
      }
      if (topbar) {
        topbar.classList.toggle("scrolled", (window.scrollY || doc.scrollTop) > 12)
      }
      topBtn.classList.toggle("visible", max > 260 && (window.scrollY || doc.scrollTop) > 340)
      ticking = false
    }
    window.addEventListener(
      "scroll",
      () => {
        if (!ticking) {
          ticking = true
          requestAnimationFrame(update)
        }
      },
      { passive: true }
    )
    window.addEventListener("resize", update, { passive: true })
    update()
  }

  function initSpotlightAndParallax() {
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduced) return

    // Cursor-tracking spotlight glow across interactive cards
    const selector = ".spot-surface, .cat-card, .contact-card, .kpi-card, .notice-card, .activity-panel, .admin-cat-card"
    document.addEventListener(
      "pointermove",
      (e) => {
        const target = e.target?.closest ? e.target.closest(selector) : null
        if (!target) return
        const rect = target.getBoundingClientRect()
        const x = e.clientX - rect.left
        const y = e.clientY - rect.top
        target.style.setProperty("--mx", `${x.toFixed(1)}px`)
        target.style.setProperty("--my", `${y.toFixed(1)}px`)
      },
      { passive: true }
    )

    // Subtle GPU parallax on hero media frames
    const parallaxNodes = document.querySelectorAll("[data-parallax]")
    if (parallaxNodes.length) {
      let ticking = false
      const updateParallax = () => {
        const sy = window.scrollY || 0
        parallaxNodes.forEach((el) => {
          const factor = Number(el.getAttribute("data-parallax")) || 0.08
          const offset = Math.max(-42, Math.min(42, sy * factor))
          el.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`
        })
        ticking = false
      }
      window.addEventListener(
        "scroll",
        () => {
          if (!ticking) {
            ticking = true
            requestAnimationFrame(updateParallax)
          }
        },
        { passive: true }
      )
      updateParallax()
    }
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

  function initMobileMenu() {
    if (document.querySelector(".mobile-bottom-nav")) return
    const path = window.location.pathname || "/"
    // Do not show bottom dock on login screen or admin full-width dashboard
    if (path.startsWith("/login") || path.startsWith("/admin")) return

    const isHome = path === "/"
    const isDocs = path.startsWith("/docs")
    const isSupport = path.startsWith("/support")
    const isProfile = path.startsWith("/profile")

    document.body.classList.add("has-mobile-bnav")

    const bnav = document.createElement("nav")
    bnav.className = "mobile-bottom-nav"
    bnav.setAttribute("aria-label", "Navegación principal inferior")
    bnav.innerHTML = `
      <a href="/" class="mobile-bnav-item${isHome ? " active" : ""}" data-bnav="home">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 10 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/></svg>
        <span>Inicio</span>
      </a>
      <a href="/docs" class="mobile-bnav-item${isDocs ? " active" : ""}" data-bnav="docs">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
        <span>Docs</span>
      </a>
      <a href="${isHome ? "#estado" : "/#estado"}" class="mobile-bnav-item" data-bnav="status">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
        <span>Estado</span>
      </a>
      <button type="button" class="mobile-bnav-item" id="omniDrawerOpenBtn" data-bnav="menu" aria-label="Abrir menú" aria-expanded="false" aria-controls="omniSideDrawer">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        <span>Menú</span>
      </button>
    `
    document.body.appendChild(bnav)

    // Highlight Estado smoothly while viewing #estado on Home
    if (isHome) {
      const homeLink = bnav.querySelector('[data-bnav="home"]')
      const statusLink = bnav.querySelector('[data-bnav="status"]')
      const updateHomeActive = () => {
        const estadoEl = document.getElementById("estado")
        if (!estadoEl) return
        const rect = estadoEl.getBoundingClientRect()
        const inEstado = rect.top <= window.innerHeight * 0.45 && rect.bottom >= 140
        homeLink?.classList.toggle("active", !inEstado)
        statusLink?.classList.toggle("active", inEstado)
      }
      window.addEventListener("scroll", updateHomeActive, { passive: true })
      window.addEventListener("hashchange", updateHomeActive)
      updateHomeActive()
    }

    const overlay = document.createElement("div")
    overlay.className = "omni-drawer-overlay"
    const drawer = document.createElement("aside")
    drawer.id = "omniSideDrawer"
    drawer.className = "omni-side-drawer"
    drawer.setAttribute("aria-label", "Menú lateral")
    drawer.innerHTML = `
      <div class="omni-sdrawer-head">
        <div class="omni-sdrawer-brand">
          <svg class="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true" style="width:24px;height:24px;">
            <path class="brand-mark-ink" d="M16 3C8.82 3 3 8.82 3 16s5.82 13 13 13c4.64 0 8.71-2.43 11.01-6.09l-4.58-2.65A7.72 7.72 0 0 1 16 23.7c-4.25 0-7.7-3.45-7.7-7.7S11.75 8.3 16 8.3c2.88 0 5.39 1.58 6.72 3.92l4.58-2.65C25.03 5.65 20.82 3 16 3Z"/>
            <rect class="brand-mark-accent" x="19" y="13.2" width="10" height="5.6" rx="2.8"/>
          </svg>
          <strong>OmniAPI</strong>
        </div>
        <button type="button" class="icon-btn" id="omniDrawerCloseBtn" aria-label="Cerrar menú">×</button>
      </div>
      <div class="omni-sdrawer-body">
        <div class="omni-sdrawer-label">Navegación</div>
        <a href="/" class="omni-sdrawer-link${isHome ? " active" : ""}">
          <span class="omni-sdrawer-link-left">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 10 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
            <span>Inicio</span>
          </span>
          <span class="omni-sdrawer-arrow">→</span>
        </a>
        <a href="/docs" class="omni-sdrawer-link${isDocs ? " active" : ""}">
          <span class="omni-sdrawer-link-left">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
            <span>Documentación</span>
          </span>
          <span class="omni-sdrawer-arrow">→</span>
        </a>
        <a href="/#estado" class="omni-sdrawer-link">
          <span class="omni-sdrawer-link-left">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
            <span>Estado del sistema</span>
          </span>
          <span class="omni-sdrawer-arrow">→</span>
        </a>
        <a href="/#faq" class="omni-sdrawer-link">
          <span class="omni-sdrawer-link-left">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>
            <span>Preguntas frecuentes</span>
          </span>
          <span class="omni-sdrawer-arrow">→</span>
        </a>
        <a href="/support" class="omni-sdrawer-link${isSupport ? " active" : ""}">
          <span class="omni-sdrawer-link-left">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>
            <span>Soporte</span>
          </span>
          <span class="omni-sdrawer-arrow">→</span>
        </a>

        <div class="omni-sdrawer-label">Cuenta</div>
        <a href="/profile" class="omni-sdrawer-link${isProfile ? " active" : ""}">
          <span class="omni-sdrawer-link-left">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 0 0-16 0"/></svg>
            <span>Mi perfil</span>
          </span>
          <span class="omni-sdrawer-arrow">→</span>
        </a>
        <a href="/login" class="omni-sdrawer-link">
          <span class="omni-sdrawer-link-left">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" x2="3" y1="12" y2="12"/></svg>
            <span>Acceso / Registro</span>
          </span>
          <span class="omni-sdrawer-arrow">→</span>
        </a>

        <div class="omni-sdrawer-label">Herramientas</div>
        <button type="button" class="omni-sdrawer-link" id="omniDrawerPaletteBtn">
          <span class="omni-sdrawer-link-left">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            <span>Buscar rápido</span>
          </span>
          <span class="mono" style="font-size:0.72rem;opacity:0.65;">Ctrl K</span>
        </button>

        <div class="omni-sdrawer-label">Apariencia</div>
        <div class="omni-sdrawer-themes" role="group" aria-label="Seleccionar tema">
          <button type="button" class="omni-sdrawer-theme-btn" data-drawer-theme="system">Sistema</button>
          <button type="button" class="omni-sdrawer-theme-btn" data-drawer-theme="light">Claro</button>
          <button type="button" class="omni-sdrawer-theme-btn" data-drawer-theme="dark">Oscuro</button>
        </div>
      </div>
      <div class="omni-sdrawer-foot">
        © 2026 - 2027 Veyrion &amp; Omni API
      </div>
    `
    document.body.append(overlay, drawer)

    const currentPref = window.OmniTheme?.get ? window.OmniTheme.get() : (localStorage.getItem("omni_theme") || "system")
    drawer.querySelectorAll("[data-drawer-theme]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.drawerTheme === currentPref)
      btn.addEventListener("click", () => {
        if (window.OmniTheme?.set) window.OmniTheme.set(btn.dataset.drawerTheme)
      })
    })

    const openBtn = bnav.querySelector("#omniDrawerOpenBtn")
    const closeDrawer = () => {
      overlay.classList.remove("open")
      drawer.classList.remove("open")
      openBtn?.setAttribute("aria-expanded", "false")
      openBtn?.classList.remove("menu-open")
      document.body.style.overflow = ""
    }
    const openDrawer = () => {
      overlay.classList.add("open")
      drawer.classList.add("open")
      openBtn?.setAttribute("aria-expanded", "true")
      openBtn?.classList.add("menu-open")
      document.body.style.overflow = "hidden"
    }

    openBtn?.addEventListener("click", () => {
      if (drawer.classList.contains("open")) closeDrawer()
      else openDrawer()
    })
    drawer.querySelector("#omniDrawerCloseBtn")?.addEventListener("click", closeDrawer)
    overlay.addEventListener("click", closeDrawer)
    drawer.querySelectorAll("a").forEach((a) => a.addEventListener("click", closeDrawer))
    drawer.querySelector("#omniDrawerPaletteBtn")?.addEventListener("click", () => {
      closeDrawer()
      openPalette()
    })
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && drawer.classList.contains("open")) closeDrawer()
    })
  }

  function initCard3D() {
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const finePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches
    if (reduced || !finePointer) return

    const selector = ".hero-req-panel, .cat-card, .dash-panel, .auth-card, .profile-rail, .feat-cell"
    let activeCard = null
    let rafId = 0
    let targetX = 0
    let targetY = 0
    let glareX = 50
    let glareY = 50

    const applyTilt = () => {
      rafId = 0
      if (!activeCard) return
      activeCard.style.setProperty("--rx", `${targetY.toFixed(2)}deg`)
      activeCard.style.setProperty("--ry", `${targetX.toFixed(2)}deg`)
      activeCard.style.setProperty("--gx", `${glareX.toFixed(1)}%`)
      activeCard.style.setProperty("--gy", `${glareY.toFixed(1)}%`)
    }

    const resetCard = (el) => {
      if (!el) return
      el.classList.remove("is-tilting")
      el.style.setProperty("--rx", "0deg")
      el.style.setProperty("--ry", "0deg")
    }

    document.addEventListener(
      "pointermove",
      (e) => {
        const card = e.target?.closest ? e.target.closest(selector) : null
        if (card !== activeCard) {
          resetCard(activeCard)
          activeCard = card
          if (activeCard) {
            activeCard.classList.add("tilt-3d", "is-tilting")
          }
        }
        if (!activeCard) return
        const rect = activeCard.getBoundingClientRect()
        if (!rect.width || !rect.height) return
        const nx = (e.clientX - rect.left) / rect.width
        const ny = (e.clientY - rect.top) / rect.height
        const isLarge = rect.width > 560
        const maxDeg = isLarge ? 1.8 : 2.8
        targetX = (nx - 0.5) * 2 * maxDeg
        targetY = (0.5 - ny) * 2 * maxDeg
        glareX = Math.max(0, Math.min(100, nx * 100))
        glareY = Math.max(0, Math.min(100, ny * 100))
        if (!rafId) rafId = requestAnimationFrame(applyTilt)
      },
      { passive: true }
    )

    document.addEventListener("pointerleave", () => {
      resetCard(activeCard)
      activeCard = null
    })
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-open-palette]").forEach((btn) => {
      btn.addEventListener("click", openPalette)
    })
    initMobileMenu()
    initScrollProgress()
    initSpotlightAndParallax()
    initCard3D()
  })
})()

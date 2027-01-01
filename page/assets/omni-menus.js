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
    const duration = 560
    function step(now) {
      const p = Math.min((now - start) / duration, 1)
      const eased = 1 - Math.pow(1 - p, 3)
      el.textContent = `${Math.round(num * eased)}${suffix}`
      if (p < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }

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
      if (days > 0) return `${days}d ${this.pad(hrs)}h ${this.pad(mins)}m`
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

  const ICON_ARROW_RIGHT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>'
  const ICON_CLOSE = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>'
  const ICON_RETURN = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 10 4 15 9 20"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/></svg>'

  window.OmniUI.getCategoryIcon = function getCategoryIcon(name, size = 16) {
    const k = String(name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    let inner = '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>'
    if (/ia\b|intelig|artificial|\bai\b|chat|gpt|gemini|llm/.test(k)) {
      inner = '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/><circle cx="12" cy="12" r="3.5"/>'
    } else if (/descarg|download|media|audio|video|music|tiktok|youtube/.test(k)) {
      inner = '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'
    } else if (/anime|manga|otaku|personaje/.test(k)) {
      inner = '<polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/>'
    } else if (/generad|maker|canvas|herramient|tool|util/.test(k)) {
      inner = '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/>'
    } else if (/imagen|image|foto|photo|random|aleator|galeria|wall/.test(k)) {
      inner = '<rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>'
    } else if (/search|busq|buscar|web|google|info/.test(k)) {
      inner = '<circle cx="11" cy="11" r="7.5"/><path d="m20.5 20.5-4.3-4.3"/>'
    } else if (/juego|game|fun|entreten|diver/.test(k)) {
      inner = '<rect x="2" y="6" width="20" height="12" rx="3"/><path d="M6 12h4M8 10v4"/><circle cx="15.5" cy="11" r="1"/><circle cx="18" cy="13" r="1"/>'
    } else if (/texto|text|traduc|translat|quote|frase/.test(k)) {
      inner = '<path d="M4 7V5h16v2M9 20h6M12 5v15"/>'
    }
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
  }

  function ensureGlassFilter() {
    if (document.getElementById("omniGlassSvg")) return
    if (!document.documentElement.classList.contains("liquid-refract")) return
    const holder = document.createElement("div")
    holder.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;"
    holder.setAttribute("aria-hidden", "true")
    holder.innerHTML = `<svg id="omniGlassSvg" width="0" height="0" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <filter id="glass" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.012 0.018" numOctaves="2" seed="3" result="noise" />
          <feGaussianBlur in="noise" stdDeviation="1.2" result="softNoise" />
          <feDisplacementMap in="SourceGraphic" in2="softNoise" scale="40" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>`
    document.body.prepend(holder)
  }

  function initScrollHeader() {
    if (document.querySelector(".scroll-progress")) return
    const bar = document.createElement("div")
    bar.className = "scroll-progress"
    bar.setAttribute("aria-hidden", "true")
    document.body.prepend(bar)

    const topbar = document.querySelector(".topbar")
    let ticking = false
    const update = () => {
      const doc = document.documentElement
      const max = doc.scrollHeight - doc.clientHeight
      const ratio = max > 0 ? Math.min(1, Math.max(0, doc.scrollTop / max)) : 0
      bar.style.transform = `scaleX(${ratio})`
      if (topbar) {
        topbar.classList.toggle("scrolled", (window.scrollY || doc.scrollTop) > 8)
      }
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

  function initSpotlight() {
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduced) return
    const selector = ".spot-surface, .cat-card, .contact-card, .kpi-card, .notice-card"
    document.addEventListener(
      "pointermove",
      (e) => {
        const target = e.target?.closest ? e.target.closest(selector) : null
        if (!target) return
        const rect = target.getBoundingClientRect()
        target.style.setProperty("--mx", `${(e.clientX - rect.left).toFixed(1)}px`)
        target.style.setProperty("--my", `${(e.clientY - rect.top).toFixed(1)}px`)
      },
      { passive: true }
    )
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
      { group: "Navegación", title: "Estado", desc: "Disponibilidad y métricas del sistema", action: () => (window.location.href = "/#estado") },
      { group: "Navegación", title: "Soporte", desc: "Contacto directo y preguntas frecuentes", action: () => (window.location.href = "/support") },
    ]
    if (cachedSession?.authenticated) {
      items.push({
        group: "Cuenta",
        title: "Mi perfil",
        desc: "Gestiona tu API key y datos",
        action: () => (window.location.href = "/profile"),
      })
      if (cachedSession.user?.role === "admin") {
        items.push({
          group: "Cuenta",
          title: "Panel Admin",
          desc: "Métricas, claves y configuración",
          action: () => (window.location.href = "/admin"),
        })
      }
    } else {
      items.push({
        group: "Cuenta",
        title: "Acceder / Crear cuenta",
        desc: "Inicia sesión para obtener tu API key",
        action: () => (window.location.href = "/login"),
      })
    }

    items.push({
      group: "Acciones",
      title: "Cambiar tema claro / oscuro",
      desc: "Alterna la apariencia de OmniAPI",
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
      listEl.innerHTML = '<div class="cmd-empty">No se encontraron resultados.</div>'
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
      arrow.innerHTML = ICON_RETURN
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
    backdrop.setAttribute("aria-label", "Búsqueda rápida")

    backdrop.innerHTML = `
      <div class="cmd-dialog">
        <div class="cmd-search-bar">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <input id="omniCmdInput" type="search" placeholder="Buscar endpoint, categoría o página..." autocomplete="off" />
          <kbd class="cmd-kbd">Esc</kbd>
        </div>
        <div class="cmd-list" id="omniCmdList"></div>
        <div class="cmd-foot">
          <span>Flechas para navegar</span>
          <span>Enter para abrir</span>
          <span>Esc para cerrar</span>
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
    if (backdrop.classList.contains("open")) renderPaletteList()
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

  function initTopNavigation() {
    const path = window.location.pathname || "/"
    if (path.startsWith("/login") || path.startsWith("/admin")) return

    const topbarInner = document.querySelector(".topbar-inner")
    const topbarActions = document.querySelector(".topbar-actions")
    if (!topbarInner || !topbarActions) return

    const isHome = path === "/"
    const isDocs = path.startsWith("/docs")
    const isSupport = path.startsWith("/support")
    const isProfile = path.startsWith("/profile")

    // Clean single-row desktop navigation (replaces bottom floating dock)
    if (!topbarInner.querySelector(".topbar-nav")) {
      const nav = document.createElement("nav")
      nav.className = "topbar-nav"
      nav.setAttribute("aria-label", "Navegación principal")
      nav.innerHTML = `
        <a href="/" class="topbar-nav-link${isHome ? " active" : ""}" data-tnav="home">Inicio</a>
        <a href="/docs" class="topbar-nav-link${isDocs ? " active" : ""}" data-tnav="docs">Documentación</a>
        <a href="${isHome ? "#estado" : "/#estado"}" class="topbar-nav-link" data-tnav="status">Estado</a>
        <a href="/support" class="topbar-nav-link${isSupport ? " active" : ""}" data-tnav="support">Soporte</a>
      `
      topbarInner.insertBefore(nav, topbarActions)

      if (isHome) {
        const homeLink = nav.querySelector('[data-tnav="home"]')
        const statusLink = nav.querySelector('[data-tnav="status"]')
        const syncActive = () => {
          const estadoEl = document.getElementById("estado")
          if (!estadoEl) return
          const rect = estadoEl.getBoundingClientRect()
          const inEstado = rect.top <= window.innerHeight * 0.45 && rect.bottom >= 120
          homeLink?.classList.toggle("active", !inEstado)
          statusLink?.classList.toggle("active", inEstado)
        }
        window.addEventListener("scroll", syncActive, { passive: true })
        window.addEventListener("hashchange", syncActive)
      }
    }

    // Mobile drawer trigger inside topbar actions (only visible <= 820px)
    if (!topbarActions.querySelector("#omniDrawerOpenBtn")) {
      const menuBtn = document.createElement("button")
      menuBtn.type = "button"
      menuBtn.id = "omniDrawerOpenBtn"
      menuBtn.className = "icon-btn mobile-nav-trigger"
      menuBtn.setAttribute("aria-label", "Abrir menú")
      menuBtn.setAttribute("aria-expanded", "false")
      menuBtn.setAttribute("aria-controls", "omniSideDrawer")
      menuBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>`
      topbarActions.appendChild(menuBtn)

      const overlay = document.createElement("div")
      overlay.className = "omni-drawer-overlay"
      const drawer = document.createElement("aside")
      drawer.id = "omniSideDrawer"
      drawer.className = "omni-side-drawer"
      drawer.setAttribute("aria-label", "Menú de navegación")
      drawer.innerHTML = `
        <div class="omni-sdrawer-head">
          <div class="omni-sdrawer-brand">
            <svg class="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true" style="width:20px;height:20px;">
              <path class="brand-mark-ink" d="M16 3C8.82 3 3 8.82 3 16s5.82 13 13 13c4.64 0 8.71-2.43 11.01-6.09l-4.58-2.65A7.72 7.72 0 0 1 16 23.7c-4.25 0-7.7-3.45-7.7-7.7S11.75 8.3 16 8.3c2.88 0 5.39 1.58 6.72 3.92l4.58-2.65C25.03 5.65 20.82 3 16 3Z"/>
              <rect class="brand-mark-accent" x="19" y="13.2" width="10" height="5.6" rx="2.8"/>
            </svg>
            <strong>OmniAPI</strong>
          </div>
          <button type="button" class="icon-btn" id="omniDrawerCloseBtn" aria-label="Cerrar menú">${ICON_CLOSE}</button>
        </div>
        <div class="omni-sdrawer-body">
          <div class="omni-sdrawer-label">Navegación</div>
          <a href="/" class="omni-sdrawer-link${isHome ? " active" : ""}"><span>Inicio</span><span class="omni-sdrawer-arrow">${ICON_ARROW_RIGHT}</span></a>
          <a href="/docs" class="omni-sdrawer-link${isDocs ? " active" : ""}"><span>Documentación</span><span class="omni-sdrawer-arrow">${ICON_ARROW_RIGHT}</span></a>
          <a href="/#estado" class="omni-sdrawer-link"><span>Estado</span><span class="omni-sdrawer-arrow">${ICON_ARROW_RIGHT}</span></a>
          <a href="/#faq" class="omni-sdrawer-link"><span>Preguntas frecuentes</span><span class="omni-sdrawer-arrow">${ICON_ARROW_RIGHT}</span></a>
          <a href="/support" class="omni-sdrawer-link${isSupport ? " active" : ""}"><span>Soporte</span><span class="omni-sdrawer-arrow">${ICON_ARROW_RIGHT}</span></a>

          <div class="omni-sdrawer-label">Cuenta</div>
          <a href="/profile" class="omni-sdrawer-link${isProfile ? " active" : ""}"><span>Mi perfil</span><span class="omni-sdrawer-arrow">${ICON_ARROW_RIGHT}</span></a>
          <a href="/login" class="omni-sdrawer-link"><span>Acceso y registro</span><span class="omni-sdrawer-arrow">${ICON_ARROW_RIGHT}</span></a>

          <div class="omni-sdrawer-label">Apariencia</div>
          <div class="omni-sdrawer-themes" role="group" aria-label="Seleccionar tema">
            <button type="button" class="omni-sdrawer-theme-btn" data-drawer-theme="system">Sistema</button>
            <button type="button" class="omni-sdrawer-theme-btn" data-drawer-theme="light">Claro</button>
            <button type="button" class="omni-sdrawer-theme-btn" data-drawer-theme="dark">Oscuro</button>
          </div>
        </div>
        <div class="omni-sdrawer-foot">© 2026 - 2027 Veyrion &amp; Omni API</div>
      `
      document.body.append(overlay, drawer)

      const currentPref = window.OmniTheme?.get ? window.OmniTheme.get() : (localStorage.getItem("omni_theme") || "system")
      drawer.querySelectorAll("[data-drawer-theme]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.drawerTheme === currentPref)
        btn.addEventListener("click", () => {
          if (window.OmniTheme?.set) window.OmniTheme.set(btn.dataset.drawerTheme)
        })
      })

      const closeDrawer = () => {
        overlay.classList.remove("open")
        drawer.classList.remove("open")
        menuBtn.setAttribute("aria-expanded", "false")
        document.body.style.overflow = ""
      }
      const openDrawer = () => {
        overlay.classList.add("open")
        drawer.classList.add("open")
        menuBtn.setAttribute("aria-expanded", "true")
        document.body.style.overflow = "hidden"
      }

      menuBtn.addEventListener("click", () => {
        if (drawer.classList.contains("open")) closeDrawer()
        else openDrawer()
      })
      drawer.querySelector("#omniDrawerCloseBtn")?.addEventListener("click", closeDrawer)
      overlay.addEventListener("click", closeDrawer)
      drawer.querySelectorAll("a").forEach((a) => a.addEventListener("click", closeDrawer))
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && drawer.classList.contains("open")) closeDrawer()
      })
    }
  }

  function initSlidingSegments() {
    const hosts = document.querySelectorAll(".seg-tabs, .docs-filter-bar, .omni-sdrawer-themes, .auth-tabs")
    hosts.forEach((host) => {
      if (host.dataset.sliderInit) return
      host.dataset.sliderInit = "1"
      host.classList.add("seg-slider-host")

      const thumb = document.createElement("span")
      thumb.className = "seg-slider-thumb"
      thumb.setAttribute("aria-hidden", "true")
      host.prepend(thumb)

      const position = () => {
        const active = host.querySelector(":scope > button.active, :scope > .active")
        if (!active || active.offsetWidth === 0 || active.offsetHeight === 0) {
          thumb.style.opacity = "0"
          host.classList.remove("has-thumb")
          return
        }
        host.classList.add("has-thumb")
        thumb.style.opacity = "1"
        thumb.style.width = `${active.offsetWidth}px`
        thumb.style.height = `${active.offsetHeight}px`
        thumb.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`
      }

      const observer = new MutationObserver(() => requestAnimationFrame(position))
      observer.observe(host, { attributes: true, subtree: true, attributeFilter: ["class"] })
      if (typeof ResizeObserver === "function") {
        const ro = new ResizeObserver(() => requestAnimationFrame(position))
        ro.observe(host)
      }
      host.addEventListener("click", () => requestAnimationFrame(position))
      window.addEventListener("resize", position, { passive: true })
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => requestAnimationFrame(position)).catch(() => {})
      }
      requestAnimationFrame(position)
      setTimeout(position, 140)
    })
  }

  function initTactileFeedback() {
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const rippleSel = ".btn, .icon-btn, .docs-cat-trigger, .sheet-cat-btn, .fab-categories"
    const hapticSel = ".btn, .icon-btn, .seg-tab, .filter-tab, .auth-tab, .omni-sdrawer-theme-btn, .fav-star-btn, .fab-categories, .cat-section-head, .sheet-cat-btn, .omni-sdrawer-link"

    document.addEventListener(
      "pointerdown",
      (e) => {
        const hit = e.target?.closest ? e.target.closest(hapticSel) : null
        if (!hit || hit.disabled) return
        try {
          if (navigator.vibrate && e.pointerType === "touch") navigator.vibrate(6)
        } catch {
          // ignored when unsupported
        }

        if (reduced) return
        hit.classList.add("is-pressing")
        const clearPress = () => hit.classList.remove("is-pressing")
        hit.addEventListener("pointerup", clearPress, { once: true })
        hit.addEventListener("pointercancel", clearPress, { once: true })
        hit.addEventListener("pointerleave", clearPress, { once: true })

        const ripTarget = e.target.closest(rippleSel)
        if (ripTarget && !ripTarget.disabled) {
          const rect = ripTarget.getBoundingClientRect()
          const size = Math.max(rect.width, rect.height)
          const ripple = document.createElement("span")
          ripple.className = "tactile-ripple"
          ripple.style.width = `${size}px`
          ripple.style.height = `${size}px`
          ripple.style.left = `${e.clientX - rect.left - size / 2}px`
          ripple.style.top = `${e.clientY - rect.top - size / 2}px`
          ripTarget.appendChild(ripple)
          ripple.addEventListener("animationend", () => ripple.remove(), { once: true })
          setTimeout(() => ripple.remove(), 580)
        }
      },
      { passive: true }
    )
  }

  function initSheetSwipe() {
    const backdropEl = document.getElementById("categorySheetBackdrop")
    const sheet = backdropEl?.querySelector(".bottom-sheet")
    if (!backdropEl || !sheet) return
    const handle = sheet.querySelector("#catSheetHandle") || sheet.querySelector(".sheet-handle-wrap") || sheet
    const head = sheet.querySelector(".sheet-head")
    const closeBtn = sheet.querySelector("#catSheetClose")

    let startY = 0
    let lastY = 0
    let startTime = 0
    let dragging = false
    let moved = false

    const start = (e) => {
      if (!backdropEl.classList.contains("open")) return
      if (e.target.closest("button, input, a")) return
      dragging = true
      moved = false
      startY = e.clientY
      lastY = e.clientY
      startTime = performance.now()
      sheet.classList.add("is-dragging")
    }

    const move = (e) => {
      if (!dragging) return
      lastY = e.clientY
      const dy = lastY - startY
      if (Math.abs(dy) > 4) moved = true
      const offset = dy >= 0 ? dy : dy * 0.22
      sheet.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`
    }

    const end = () => {
      if (!dragging) return
      dragging = false
      sheet.classList.remove("is-dragging")
      const dy = lastY - startY
      const dt = Math.max(1, performance.now() - startTime)
      const velocity = dy / dt
      sheet.style.transform = ""
      if (moved && (dy > 95 || (dy > 38 && velocity > 0.45))) {
        if (closeBtn) closeBtn.click()
        else {
          backdropEl.classList.remove("open")
          backdropEl.setAttribute("aria-hidden", "true")
          document.body.style.overflow = ""
        }
      }
    }

    ;[handle, head].filter(Boolean).forEach((el) => {
      el.addEventListener("pointerdown", start, { passive: true })
    })
    window.addEventListener("pointermove", move, { passive: true })
    window.addEventListener("pointerup", end, { passive: true })
    window.addEventListener("pointercancel", end, { passive: true })
  }

  const LOADER_MARK_SVG = `<svg class="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path class="brand-mark-ink" d="M16 3C8.82 3 3 8.82 3 16s5.82 13 13 13c4.64 0 8.71-2.43 11.01-6.09l-4.58-2.65A7.72 7.72 0 0 1 16 23.7c-4.25 0-7.7-3.45-7.7-7.7S11.75 8.3 16 8.3c2.88 0 5.39 1.58 6.72 3.92l4.58-2.65C25.03 5.65 20.82 3 16 3Z"/><rect class="brand-mark-accent" x="19" y="13.2" width="10" height="5.6" rx="2.8"/></svg>`

  function getLoaderLabel(pathname) {
    const p = String(pathname || "/")
    if (p.startsWith("/docs")) return "Documentación"
    if (p.startsWith("/profile")) return "Mi perfil"
    if (p.startsWith("/admin")) return "Panel Admin"
    if (p.startsWith("/login")) return "Acceso"
    if (p.startsWith("/support")) return "Soporte"
    return "OmniAPI"
  }

  function ensurePageLoader(labelText) {
    let loader = document.getElementById("omniPageLoader")
    if (!loader) {
      loader = document.createElement("div")
      loader.id = "omniPageLoader"
      loader.className = "omni-page-loader"
      loader.setAttribute("aria-hidden", "true")
      loader.innerHTML = `
        <div class="omni-loader-stage">
          <div class="omni-loader-halo">
            <span class="omni-loader-ring"></span>
            <div class="omni-loader-emblem">${LOADER_MARK_SVG}</div>
          </div>
          <span class="omni-loader-label" id="omniLoaderLabel">${labelText || "OmniAPI"}</span>
          <div class="omni-loader-bar"><span></span></div>
        </div>
      `
      document.body.prepend(loader)
    }
    const label = loader.querySelector("#omniLoaderLabel")
    if (label && labelText) label.textContent = labelText
    return loader
  }

  function initPageLoader() {
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduced) return
    const isDocsWithIntro = Boolean(document.getElementById("docsIntroOverlay"))

    if (!isDocsWithIntro) {
      const loader = ensurePageLoader(getLoaderLabel(window.location.pathname))
      let dismissed = false
      const dismiss = () => {
        if (dismissed) return
        dismissed = true
        loader.classList.add("is-done")
        loader.classList.remove("is-leaving-nav")
      }
      loader.addEventListener("click", dismiss)
      requestAnimationFrame(() => {
        setTimeout(dismiss, 420)
      })
      window.addEventListener("load", () => setTimeout(dismiss, 180), { once: true })
      window.addEventListener("pageshow", () => {
        const cur = document.getElementById("omniPageLoader")
        if (cur) {
          cur.classList.add("is-done")
          cur.classList.remove("is-leaving-nav")
        }
      })
    } else {
      window.addEventListener("pageshow", () => {
        const cur = document.getElementById("omniPageLoader")
        if (cur) {
          cur.classList.add("is-done")
          cur.classList.remove("is-leaving-nav")
        }
      })
    }
  }

  function initPageTransitions() {
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduced) return

    document.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const anchor = e.target?.closest ? e.target.closest("a[href]") : null
      if (!anchor) return
      if (anchor.hasAttribute("download") || anchor.target === "_blank") return
      const rawHref = anchor.getAttribute("href") || ""
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:") || rawHref.startsWith("javascript:")) return

      let url
      try {
        url = new URL(anchor.href, window.location.href)
      } catch {
        return
      }
      if (url.origin !== window.location.origin) return
      if (url.pathname === window.location.pathname && url.search === window.location.search) return
      if (url.pathname.startsWith("/api/")) return

      e.preventDefault()
      const loader = ensurePageLoader(getLoaderLabel(url.pathname))
      loader.classList.remove("is-done")
      loader.classList.add("is-leaving-nav")
      setTimeout(() => {
        window.location.href = url.href
      }, 170)
    })
  }

  function initGlassTilt() {
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const finePointer = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches
    if (reduced || !finePointer) return

    const tiltSel = ".hero-req-panel, .cat-card, .kpi-card, .admin-cat-card, .contact-card, .support-hero-media, .docs-intro-stage"
    let activeCard = null
    let rafId = 0

    const resetCard = (el) => {
      if (!el) return
      el.style.transform = ""
      el.classList.remove("glass-tilt-active")
    }

    document.addEventListener(
      "pointermove",
      (e) => {
        const card = e.target?.closest ? e.target.closest(tiltSel) : null
        if (activeCard && activeCard !== card) {
          resetCard(activeCard)
          activeCard = null
        }
        if (!card) return
        activeCard = card
        card.classList.add("glass-tilt-glare", "glass-tilt-active")
        const rect = card.getBoundingClientRect()
        const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)))
        const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)))
        const maxDeg = card.matches(".hero-req-panel, .docs-intro-stage") ? 3.2 : 2.6
        const rx = ((0.5 - py) * maxDeg * 2).toFixed(2)
        const ry = ((px - 0.5) * maxDeg * 2).toFixed(2)

        if (rafId) cancelAnimationFrame(rafId)
        rafId = requestAnimationFrame(() => {
          card.style.setProperty("--glare-x", `${(px * 100).toFixed(1)}%`)
          card.style.setProperty("--glare-y", `${(py * 100).toFixed(1)}%`)
          card.style.transform = `perspective(960px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-3px)`
        })
      },
      { passive: true }
    )

    document.addEventListener(
      "pointerleave",
      () => {
        if (activeCard) {
          resetCard(activeCard)
          activeCard = null
        }
      },
      { passive: true }
    )
    window.addEventListener(
      "scroll",
      () => {
        if (activeCard) {
          resetCard(activeCard)
          activeCard = null
        }
      },
      { passive: true }
    )
  }

  document.addEventListener("DOMContentLoaded", () => {
    ensureGlassFilter()
    initPageLoader()
    initPageTransitions()
    document.querySelectorAll("[data-open-palette]").forEach((btn) => {
      btn.addEventListener("click", openPalette)
    })
    initTopNavigation()
    initScrollHeader()
    initSpotlight()
    initGlassTilt()
    initSlidingSegments()
    initTactileFeedback()
    initSheetSwipe()
  })
})()

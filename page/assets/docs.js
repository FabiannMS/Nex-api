(function () {
  const introEl = document.getElementById("docsIntroOverlay")
  if (introEl) {
    const prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    let closed = false
    const dismissIntro = () => {
      if (closed) return
      closed = true
      introEl.classList.add("is-leaving")
      setTimeout(() => {
        try { introEl.remove() } catch {}
      }, 460)
    }
    if (prefersReduced) {
      dismissIntro()
    } else {
      const timer = setTimeout(dismissIntro, 980)
      introEl.addEventListener("click", () => {
        clearTimeout(timer)
        dismissIntro()
      })
      document.addEventListener("keydown", function onIntroKey(e) {
        if (e.key === "Escape") {
          clearTimeout(timer)
          dismissIntro()
          document.removeEventListener("keydown", onIntroKey)
        }
      })
    }
  }

  let settings = null
  let notifications = []
  let statusFilter = "all"
  let activeEndpoint = null
  let activeObjectUrl = null
  let lastRawText = ""
  let testerLang = "curl"
  let userApiKey = ""
  let liveStats = null
  let uptimeBaseSec = 0
  let uptimeSyncedAt = 0

  const els = {
    sidebar: document.getElementById("docsSidebar"),
    mobileBtn: document.getElementById("mobileSidebarBtn"),
    search: document.getElementById("docsSearch"),
    sidebarNav: document.getElementById("sidebarNav"),
    content: document.getElementById("docsContent"),
    title: document.getElementById("docsTitle"),
    subtitle: document.getElementById("docsSubtitle"),
    meta: document.getElementById("docsMeta"),
    authCta: document.getElementById("authCta"),
    headerActions: document.getElementById("docsHeaderActions"),
    authCalloutText: document.getElementById("authCalloutText"),
    authCalloutBtn: document.getElementById("authCalloutBtn"),
    notifBtn: document.getElementById("notifBtn"),
    notifBackdrop: document.getElementById("notifBackdrop"),
    notifList: document.getElementById("notifList"),
    notifClose: document.getElementById("notifClose"),
    testerBackdrop: document.getElementById("testerBackdrop"),
    testerClose: document.getElementById("testerClose"),
    testerTitle: document.getElementById("testerTitle"),
    testerDesc: document.getElementById("testerDesc"),
    testerUrl: document.getElementById("testerUrl"),
    testerCopyUrl: document.getElementById("testerCopyUrl"),
    testerUseKeyWrap: document.getElementById("testerUseKeyWrap"),
    testerUseKeyBtn: document.getElementById("testerUseKeyBtn"),
    testerParams: document.getElementById("testerParams"),
    testerCodeSnippet: document.getElementById("testerCodeSnippet"),
    testerCopyCode: document.getElementById("testerCopyCode"),
    testerSend: document.getElementById("testerSend"),
    testerShare: document.getElementById("testerShare"),
    testerResponseWrap: document.getElementById("testerResponseWrap"),
    testerStatus: document.getElementById("testerStatus"),
    testerCopyResp: document.getElementById("testerCopyResp"),
    testerResponseContent: document.getElementById("testerResponseContent"),
    openCatSheetBtn: document.getElementById("openCatSheetBtn"),
    fabCategoriesBtn: document.getElementById("fabCategoriesBtn"),
    catSheetCountBadge: document.getElementById("catSheetCountBadge"),
    catSheetBackdrop: document.getElementById("categorySheetBackdrop"),
    catSheetClose: document.getElementById("catSheetClose"),
    catSheetDoneBtn: document.getElementById("catSheetDoneBtn"),
    catSheetHandle: document.getElementById("catSheetHandle"),
    catSheetSearch: document.getElementById("catSheetSearch"),
    catSheetList: document.getElementById("catSheetList"),
    catSheetSubtitle: document.getElementById("catSheetSubtitle"),
    favsCountBadge: document.getElementById("favsCountBadge"),
    toggleAllJsonBtn: document.getElementById("toggleAllJsonBtn"),
    testerFavBtn: document.getElementById("testerFavBtn"),
    testerDownloadResp: document.getElementById("testerDownloadResp"),
    testerLatencyTrack: document.getElementById("testerLatencyTrack"),
    testerLatencyFill: document.getElementById("testerLatencyFill"),
    historyBtn: document.getElementById("historyBtn"),
    historyBackdrop: document.getElementById("historyBackdrop"),
    historyClose: document.getElementById("historyClose"),
    historyDoneBtn: document.getElementById("historyDoneBtn"),
    historyList: document.getElementById("historyList"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn"),
  }

  let allJsonExpanded = false
  let scrollSpyObserver = null

  let activeCategorySlug = ""

  function statusMeta(status) {
    const map = {
      ready: { label: "Activo", cls: "status-ready" },
      update: { label: "Mantenimiento", cls: "status-update" },
      error: { label: "Sin servicio", cls: "status-error" },
    }
    return map[status] || map.ready
  }

  function slugify(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
  }

  function initials(name) {
    const parts = String(name || "OM").trim().split(/\s+/).filter(Boolean)
    return parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : String(name || "OM").slice(0, 2).toUpperCase()
  }

  let activeRequestController = null

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;")
  }

  function highlightJsonSafe(rawText) {
    const safe = escapeHtml(rawText)
    return safe.replace(
      /(&quot;(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\&]|&(?!quot;))*&quot;(\s*:)?|\b(?:true|false)\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
      (match, _group, isKey) => {
        if (match.startsWith("&quot;")) {
          if (isKey) return `<span class="tk-kw">${match}</span>`
          return `<span class="tk-str">${match}</span>`
        }
        if (match === "true" || match === "false") return `<span class="tk-bool">${match}</span>`
        if (match === "null") return `<span class="tk-null">${match}</span>`
        return `<span class="tk-num">${match}</span>`
      }
    )
  }

  function setHighlightedJson(preEl, text, isJson) {
    preEl.dataset.raw = text
    if (isJson) {
      preEl.innerHTML = highlightJsonSafe(text)
    } else {
      preEl.textContent = text
    }
  }

  function abortActiveRequest() {
    if (activeRequestController) {
      try { activeRequestController.abort() } catch {}
      activeRequestController = null
    }
  }

  function cleanupObjectUrl() {
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl)
      activeObjectUrl = null
    }
  }

  function buildFullUrl(apiItem, values) {
    const basePath = apiItem.path.split("?")[0]
    const url = new URL(basePath, window.location.origin)
    const defaults = new URLSearchParams(apiItem.path.split("?")[1] || "")
    defaults.forEach((v, k) => {
      if (v) url.searchParams.set(k, v)
    })
    Object.entries(values).forEach(([k, v]) => {
      const trimmed = String(v || "").trim()
      if (trimmed) {
        url.searchParams.set(k, trimmed)
      } else {
        url.searchParams.delete(k)
      }
    })
    return url.toString()
  }

  function buildDisplayUrl(apiItem) {
    const origin = window.location.origin
    const [basePath, qs = ""] = String(apiItem.path || "").split("?")
    const params = new URLSearchParams(qs)
    const parts = []
    params.forEach((v, k) => {
      if (k === "key" || k === "apikey") return
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    })
    if (apiItem.params && typeof apiItem.params === "object") {
      Object.keys(apiItem.params).forEach((k) => {
        if (k === "key" || k === "apikey") return
        if (!params.has(k)) parts.push(`${encodeURIComponent(k)}=`)
      })
    }
    const keyVal = userApiKey || "TU_API_KEY"
    parts.push(`key=${encodeURIComponent(keyVal)}`)
    return `${origin}${basePath}?${parts.join("&")}`
  }

  function buildSampleJson(apiItem, kind) {
    const creator = settings?.apiSettings?.creator || "Veyrion"
    const apiName = settings?.name || "OmniAPI"
    if (kind === "err") {
      return JSON.stringify(
        {
          status: false,
          creator,
          api: apiName,
          message: "Invalid API Key",
          result: null,
        },
        null,
        2
      )
    }
    const p = String(apiItem.path || "")
    let sampleResult = { endpoint: p.split("?")[0], data: "..." }
    if (p.startsWith("/maker/") || p.startsWith("/random/")) {
      sampleResult = {
        contentType: p.includes("vid") ? "video/mp4" : "image/png",
        note: "Este endpoint devuelve el archivo multimedia directamente. Pulsa Probar en vivo para verlo.",
      }
    } else if (p.startsWith("/downloader/")) {
      sampleResult = {
        title: "...",
        thumbnail: "...",
        download: "...",
      }
    } else if (p.startsWith("/anime/")) {
      sampleResult = [
        {
          title: "...",
          url: "...",
          episode: "...",
          thumbnail: "...",
        },
      ]
    } else if (p.startsWith("/ai/gemini")) {
      sampleResult = {
        model: "gemini-helium",
        prompt: "...",
        response: "...",
      }
    } else if (p.startsWith("/ai/")) {
      sampleResult = {
        response: "...",
      }
    } else if (p.startsWith("/search/")) {
      sampleResult = {
        query: "...",
        count: 20,
        items: [
          {
            id: "...",
            title: "...",
            description: "...",
            image: "...",
            thumbnail: "...",
            link: "...",
            author: "...",
          },
        ],
      }
    }
    return JSON.stringify(
      {
        status: true,
        creator,
        api: apiName,
        message: "Successfully generated",
        result: sampleResult,
      },
      null,
      2
    )
  }

  function buildCodeSnippet(lang, url) {
    if (lang === "js") {
      return `const response = await fetch("${url}");\nconst data = await response.json();\nconsole.log(data);`
    }
    if (lang === "axios") {
      return `import axios from "axios";\n\nconst { data } = await axios.get("${url}");\nconsole.log(data);`
    }
    if (lang === "py") {
      return `import requests\n\nresponse = requests.get("${url}")\nprint(response.json())`
    }
    return `curl "${url}"`
  }

  function updateFavsBadge() {
    const count = window.OmniStore ? window.OmniStore.getFavorites().length : 0
    if (els.favsCountBadge) els.favsCountBadge.textContent = String(count)
  }

  function setupScrollSpy() {
    if (scrollSpyObserver) scrollSpyObserver.disconnect()
    if (typeof IntersectionObserver === "undefined") return
    scrollSpyObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.target.id) {
            activeCategorySlug = entry.target.id
            highlightActiveCategory()
          }
        })
      },
      { rootMargin: "-20% 0px -65% 0px", threshold: 0.05 }
    )
    els.content.querySelectorAll(".cat-section").forEach((sec) => scrollSpyObserver.observe(sec))
  }

  function renderHistory() {
    if (!els.historyList) return
    const items = window.OmniStore ? window.OmniStore.getHistory() : []
    els.historyList.innerHTML = ""
    if (!items.length) {
      els.historyList.innerHTML = '<p class="muted" style="font-size:0.88rem;">Aún no has ejecutado pruebas desde el probador en vivo.</p>'
      return
    }
    items.forEach((entry) => {
      const card = document.createElement("div")
      card.className = "history-item"
      const meta = document.createElement("div")
      meta.className = "history-item-meta"
      const title = document.createElement("strong")
      title.textContent = entry.name
      const sub = document.createElement("span")
      sub.className = "mono"
      const timeStr = entry.timestamp ? new Date(entry.timestamp).toLocaleTimeString("es-ES", { hour12: false }) : ""
      sub.textContent = `HTTP ${entry.status || "ERR"} · ${entry.ms} ms · ${timeStr}`
      meta.append(title, sub)

      const reopen = document.createElement("button")
      reopen.type = "button"
      reopen.className = "btn btn-secondary btn-sm"
      reopen.textContent = "Abrir"
      reopen.addEventListener("click", () => {
        const basePath = String(entry.path || "").split("?")[0]
        for (const cat of settings?.categories || []) {
          const match = (cat.items || []).find((i) => i.path.split("?")[0] === basePath)
          if (match) {
            els.historyBackdrop?.classList.remove("open")
            openTester(match)
            break
          }
        }
      })

      card.append(meta, reopen)
      els.historyList.appendChild(card)
    })
  }

  function renderSidebar(categories) {
    if (els.catSheetCountBadge) {
      els.catSheetCountBadge.textContent = categories.length
    }
    if (els.catSheetSubtitle) {
      const totalRoutes = categories.reduce((sum, c) => sum + (c.items?.length || 0), 0)
      els.catSheetSubtitle.textContent = `${categories.length} categorías · ${totalRoutes} rutas disponibles`
    }
    if (els.sidebarNav) {
      els.sidebarNav.innerHTML = ""
      categories.forEach((cat) => {
        const slug = slugify(cat.name)
        const a = document.createElement("a")
        a.href = `#${slug}`
        a.className = "sidebar-link"
        a.dataset.catSlug = slug
        const left = document.createElement("span")
        left.className = "sidebar-link-left"
        const iconWrap = document.createElement("span")
        iconWrap.className = "sidebar-cat-icon"
        iconWrap.setAttribute("aria-hidden", "true")
        iconWrap.innerHTML = window.OmniUI?.getCategoryIcon ? window.OmniUI.getCategoryIcon(cat.name, 14) : ""
        const label = document.createElement("span")
        label.textContent = cat.name
        left.append(iconWrap, label)
        const count = document.createElement("span")
        count.className = "sidebar-count"
        count.textContent = cat.items?.length || 0
        a.append(left, count)
        a.addEventListener("click", (e) => {
          e.preventDefault()
          activeCategorySlug = slug
          highlightActiveCategory()
          els.sidebar?.classList.remove("open")
          const target = document.getElementById(slug)
          if (target) {
            target.scrollIntoView({ behavior: "smooth", block: "start" })
          }
        })
        els.sidebarNav.appendChild(a)
      })
    }
    renderCategorySheet(categories)
  }

  function highlightActiveCategory() {
    if (els.sidebarNav) {
      els.sidebarNav.querySelectorAll(".sidebar-link").forEach((el) => {
        el.classList.toggle("active", el.dataset.catSlug === activeCategorySlug)
      })
    }
    if (els.catSheetList) {
      els.catSheetList.querySelectorAll(".sheet-cat-btn").forEach((el) => {
        el.classList.toggle("active", el.dataset.catSlug === activeCategorySlug)
      })
    }
  }

  function renderCategorySheet(categories) {
    if (!els.catSheetList) return
    const q = (els.catSheetSearch?.value || "").trim().toLowerCase()
    const filtered = (categories || []).filter((cat) => {
      if (!q) return true
      return (
        cat.name.toLowerCase().includes(q) ||
        (cat.items || []).some((i) => i.name.toLowerCase().includes(q) || i.path.toLowerCase().includes(q))
      )
    })
    els.catSheetList.innerHTML = ""
    if (!filtered.length) {
      els.catSheetList.innerHTML = '<p class="muted" style="grid-column:1/-1;text-align:center;padding:24px 0;">No hay categorías que coincidan.</p>'
      return
    }
    filtered.forEach((cat, idx) => {
      const slug = slugify(cat.name)
      const btn = document.createElement("button")
      btn.type = "button"
      btn.className = `sheet-cat-btn${slug === activeCategorySlug ? " active" : ""}`
      btn.dataset.catSlug = slug
      btn.style.transitionDelay = `${Math.min(idx * 35, 210)}ms`

      const left = document.createElement("div")
      left.className = "sheet-cat-left"
      const iconBox = document.createElement("span")
      iconBox.className = "sheet-cat-icon"
      iconBox.setAttribute("aria-hidden", "true")
      iconBox.innerHTML = window.OmniUI?.getCategoryIcon ? window.OmniUI.getCategoryIcon(cat.name, 16) : ""

      const info = document.createElement("div")
      info.className = "sheet-cat-info"
      const title = document.createElement("strong")
      title.textContent = cat.name
      const sub = document.createElement("span")
      const catItems = cat.items || []
      const readyN = catItems.filter((i) => (i.status || "ready") === "ready").length
      const sample = catItems[0]
      sub.textContent = sample ? `${readyN}/${catItems.length} listas · ${sample.name}` : "Ver endpoints"
      info.append(title, sub)
      left.append(iconBox, info)

      const count = document.createElement("span")
      count.className = "sheet-cat-count"
      count.textContent = catItems.length

      btn.append(left, count)
      btn.addEventListener("click", () => {
        activeCategorySlug = slug
        highlightActiveCategory()
        closeCategorySheet()
        const target = document.getElementById(slug)
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" })
        }
      })
      els.catSheetList.appendChild(btn)
    })
  }

  function openCategorySheet() {
    if (!els.catSheetBackdrop) return
    els.sidebar?.classList.remove("open")
    renderCategorySheet(settings?.categories || [])
    els.catSheetBackdrop.classList.add("open")
    els.catSheetBackdrop.setAttribute("aria-hidden", "false")
    if (els.openCatSheetBtn) els.openCatSheetBtn.setAttribute("aria-expanded", "true")
    document.body.style.overflow = "hidden"
  }

  function closeCategorySheet() {
    if (!els.catSheetBackdrop) return
    els.catSheetBackdrop.classList.remove("open")
    els.catSheetBackdrop.setAttribute("aria-hidden", "true")
    if (els.openCatSheetBtn) els.openCatSheetBtn.setAttribute("aria-expanded", "false")
    document.body.style.overflow = ""
  }

  function renderEndpoints() {
    const categories = Array.isArray(settings?.categories) ? settings.categories : []
    const q = (els.search?.value || "").trim().toLowerCase()
    els.content.innerHTML = ""

    let renderedCount = 0

    categories.forEach((cat) => {
      const items = (cat.items || []).filter((item) => {
        const st = item.status || "ready"
        const basePath = String(item.path || "").split("?")[0]
        if (statusFilter === "favs") {
          if (!window.OmniStore?.isFavorite(basePath)) return false
        } else if (statusFilter !== "all" && st !== statusFilter) {
          return false
        }
        if (!q) return true
        return (
          item.name.toLowerCase().includes(q) ||
          (item.desc || "").toLowerCase().includes(q) ||
          (item.path || "").toLowerCase().includes(q) ||
          cat.name.toLowerCase().includes(q)
        )
      })

      if (items.length === 0) return
      renderedCount += items.length

      const catSlug = slugify(cat.name)
      const section = document.createElement("section")
      section.className = "cat-section reveal"
      section.id = catSlug

      const allItems = cat.items || []
      const readyCount = items.filter((i) => (i.status || "ready") === "ready").length
      const statCat = Array.isArray(liveStats?.categories)
        ? liveStats.categories.find((c) => c.name === cat.name)
        : null

      const head = document.createElement("button")
      head.type = "button"
      head.className = "cat-section-head"
      head.setAttribute("aria-expanded", "true")

      const headLeft = document.createElement("div")
      headLeft.className = "cat-head-left"
      const iconBox = document.createElement("span")
      iconBox.className = "cat-head-icon"
      iconBox.setAttribute("aria-hidden", "true")
      iconBox.innerHTML = window.OmniUI?.getCategoryIcon ? window.OmniUI.getCategoryIcon(cat.name, 17) : ""

      const textWrap = document.createElement("div")
      textWrap.className = "cat-head-text"
      const h2 = document.createElement("h2")
      h2.textContent = cat.name
      const sub = document.createElement("span")
      sub.className = "cat-head-sub"
      const subParts = [`${readyCount}/${items.length} operativas`]
      if (statCat && Number(statCat.uses || 0) > 0) subParts.push(`${statCat.uses} ${statCat.uses === 1 ? "uso" : "usos"}`)
      if (allItems.length !== items.length) subParts.push(`filtradas de ${allItems.length}`)
      sub.textContent = subParts.join(" · ")
      textWrap.append(h2, sub)
      headLeft.append(iconBox, textWrap)

      const headRight = document.createElement("div")
      headRight.className = "cat-head-right"
      const cnt = document.createElement("span")
      cnt.className = "cat-count-pill"
      cnt.textContent = `${items.length} ${items.length === 1 ? "ruta" : "rutas"}`
      const chev = document.createElement("span")
      chev.className = "cat-collapse-chevron"
      chev.setAttribute("aria-hidden", "true")
      chev.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>'
      headRight.append(cnt, chev)

      head.append(headLeft, headRight)
      head.addEventListener("click", () => {
        const collapsed = section.classList.toggle("collapsed")
        head.setAttribute("aria-expanded", String(!collapsed))
      })
      section.appendChild(head)

      const list = document.createElement("div")
      list.className = "endpoint-list"

      items.forEach((item) => {
        const fullDisplayUrl = buildDisplayUrl(item)
        const row = document.createElement("div")
        row.className = "endpoint-row"

        // Top line: method, name, status, action buttons
        const top = document.createElement("div")
        top.className = "endpoint-top"

        const topLeft = document.createElement("div")
        topLeft.className = "endpoint-top-left"

        const method = document.createElement("span")
        method.className = "method-label"
        method.style.width = "auto"
        method.textContent = "GET"

        const nameEl = document.createElement("span")
        nameEl.className = "endpoint-name"
        nameEl.textContent = item.name

        const sm = statusMeta(item.status || "ready")
        const statusEl = document.createElement("span")
        statusEl.className = `status-text ${sm.cls}`
        statusEl.textContent = sm.label

        topLeft.append(method, nameEl, statusEl)

        const basePath = String(item.path || "").split("?")[0]
        const actions = document.createElement("div")
        actions.className = "row-actions"

        const favBtn = document.createElement("button")
        favBtn.type = "button"
        favBtn.className = `fav-star-btn${window.OmniStore?.isFavorite(basePath) ? " active" : ""}`
        favBtn.setAttribute("aria-label", "Guardar en favoritos")
        favBtn.title = "Guardar en favoritos"
        favBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>'
        favBtn.addEventListener("click", () => {
          const added = window.OmniStore?.toggleFavorite(basePath)
          favBtn.classList.toggle("active", Boolean(added))
          updateFavsBadge()
          window.OmniUI.toast(added ? "Añadido a favoritos" : "Quitado de favoritos", "info")
          if (statusFilter === "favs") renderEndpoints()
        })

        const jsonBtn = document.createElement("button")
        jsonBtn.type = "button"
        jsonBtn.className = "btn btn-ghost btn-sm"
        jsonBtn.textContent = allJsonExpanded ? "Ocultar JSON" : "Respuesta JSON"

        const btn = document.createElement("button")
        btn.type = "button"
        btn.className = "btn btn-secondary btn-sm"
        btn.textContent = "Probar"
        btn.addEventListener("click", () => openTester(item))

        actions.append(favBtn, jsonBtn, btn)
        top.append(topLeft, actions)

        // Description
        const descEl = document.createElement("p")
        descEl.className = "endpoint-desc"
        descEl.textContent = item.desc || ""

        // Full real URL strip with detected domain + user profile API key
        const urlStrip = document.createElement("div")
        urlStrip.className = "endpoint-url-strip"
        const urlCode = document.createElement("code")
        urlCode.textContent = fullDisplayUrl
        const copyUrlBtn = document.createElement("button")
        copyUrlBtn.type = "button"
        copyUrlBtn.className = "copy-url-mini"
        copyUrlBtn.textContent = "Copiar URL"
        copyUrlBtn.addEventListener("click", () => {
          window.OmniUI.copy(fullDisplayUrl, "URL copiada")
        })
        urlStrip.append(urlCode, copyUrlBtn)

        // Expandable inline JSON response panel
        const jsonPanel = document.createElement("div")
        jsonPanel.className = `endpoint-json-panel${allJsonExpanded ? " open" : ""}`

        const panelHead = document.createElement("div")
        panelHead.className = "code-panel-head"
        const tabs = document.createElement("div")
        tabs.className = "code-tabs"
        const tabOk = document.createElement("button")
        tabOk.type = "button"
        tabOk.className = "code-tab active"
        tabOk.textContent = "Respuesta JSON"
        const tabErr = document.createElement("button")
        tabErr.type = "button"
        tabErr.className = "code-tab"
        tabErr.textContent = "Error JSON"
        const tabLive = document.createElement("button")
        tabLive.type = "button"
        tabLive.className = "code-tab"
        tabLive.textContent = "En vivo"
        tabs.append(tabOk, tabErr, tabLive)

        const copyJsonBtn = document.createElement("button")
        copyJsonBtn.type = "button"
        copyJsonBtn.className = "copy-inline"
        copyJsonBtn.textContent = "Copiar"

        panelHead.append(tabs, copyJsonBtn)

        const panelBody = document.createElement("div")
        const pre = document.createElement("pre")
        setHighlightedJson(pre, buildSampleJson(item, "ok"), true)
        panelBody.appendChild(pre)

        let panelObjUrl = null
        let panelIsMedia = false
        let panelAbort = null
        const revokePanelUrl = () => {
          if (panelAbort) {
            try { panelAbort.abort() } catch {}
            panelAbort = null
          }
          if (panelObjUrl) {
            URL.revokeObjectURL(panelObjUrl)
            panelObjUrl = null
          }
        }

        const setPanelTab = (activeBtn) => {
          ;[tabOk, tabErr, tabLive].forEach((b) => b.classList.toggle("active", b === activeBtn))
        }

        tabOk.addEventListener("click", () => {
          revokePanelUrl()
          panelIsMedia = false
          setPanelTab(tabOk)
          panelBody.innerHTML = ""
          setHighlightedJson(pre, buildSampleJson(item, "ok"), true)
          panelBody.appendChild(pre)
        })

        tabErr.addEventListener("click", () => {
          revokePanelUrl()
          panelIsMedia = false
          setPanelTab(tabErr)
          panelBody.innerHTML = ""
          setHighlightedJson(pre, buildSampleJson(item, "err"), true)
          panelBody.appendChild(pre)
        })

        tabLive.addEventListener("click", async () => {
          revokePanelUrl()
          panelIsMedia = false
          setPanelTab(tabLive)
          panelBody.innerHTML = ""
          setHighlightedJson(pre, "Consultando servidor...", false)
          panelBody.appendChild(pre)
          const controller = new AbortController()
          panelAbort = controller
          const timeoutId = setTimeout(() => controller.abort(), 30000)
          try {
            const res = await fetch(fullDisplayUrl, { signal: controller.signal })
            clearTimeout(timeoutId)
            const ct = res.headers.get("content-type") || ""
            if (ct.startsWith("image/")) {
              const blob = await res.blob()
              panelObjUrl = URL.createObjectURL(blob)
              panelIsMedia = true
              const wrap = document.createElement("div")
              wrap.className = "endpoint-json-media"
              const img = document.createElement("img")
              img.src = panelObjUrl
              img.alt = item.name
              wrap.appendChild(img)
              panelBody.innerHTML = ""
              panelBody.appendChild(wrap)
            } else if (ct.startsWith("video/")) {
              const blob = await res.blob()
              panelObjUrl = URL.createObjectURL(blob)
              panelIsMedia = true
              const wrap = document.createElement("div")
              wrap.className = "endpoint-json-media"
              const video = document.createElement("video")
              video.src = panelObjUrl
              video.controls = true
              wrap.appendChild(video)
              panelBody.innerHTML = ""
              panelBody.appendChild(wrap)
            } else {
              const text = await res.text()
              let isJson = false
              let formatted = text
              try {
                formatted = JSON.stringify(JSON.parse(text), null, 2)
                isJson = true
              } catch {
                // plain text
              }
              setHighlightedJson(pre, formatted, isJson)
              panelBody.innerHTML = ""
              panelBody.appendChild(pre)
            }
          } catch (err) {
            clearTimeout(timeoutId)
            if (err?.name === "AbortError" && panelAbort !== controller) return
            const errJson = JSON.stringify(
              {
                status: false,
                creator: settings?.apiSettings?.creator || "Veyrion",
                api: settings?.name || "OmniAPI",
                message: err?.name === "AbortError" ? "Tiempo de espera agotado (30s)" : err.message || "Error de conexión",
                result: null,
              },
              null,
              2
            )
            setHighlightedJson(pre, errJson, true)
          } finally {
            if (panelAbort === controller) panelAbort = null
          }
        })

        copyJsonBtn.addEventListener("click", () => {
          if (panelIsMedia) {
            window.OmniUI.toast("La respuesta es multimedia, usa Copiar URL.", "info")
            return
          }
          window.OmniUI.copy(pre.dataset.raw || pre.textContent, "JSON copiado")
        })

        jsonPanel.append(panelHead, urlStrip, panelBody)

        jsonBtn.addEventListener("click", () => {
          const isOpen = jsonPanel.classList.toggle("open")
          jsonBtn.textContent = isOpen ? "Ocultar JSON" : "Respuesta JSON"
        })

        row.append(top, descEl)
        const epStat = liveStats?.endpoints?.[basePath]
        if (epStat && epStat.uses > 0) {
          const epMeta = document.createElement("div")
          epMeta.className = "endpoint-meta-line"
          const parts = [`${epStat.uses} ${epStat.uses === 1 ? "uso" : "usos"}`]
          if (epStat.lastUsedAt && window.OmniStats) parts.push(`Último ${window.OmniStats.formatShortTime(epStat.lastUsedAt)}`)
          if (epStat.avgMs !== null) parts.push(`${epStat.avgMs} ms`)
          epMeta.textContent = parts.join(" · ")
          row.appendChild(epMeta)
        }
        row.appendChild(jsonPanel)
        list.appendChild(row)
      })

      section.appendChild(list)

      // Bottom summary footer for EVERY category (real uses, active routes, latency, last used time)
      const catStat = (liveStats?.categories || []).find((c) => c.name === cat.name)
      const catFoot = document.createElement("div")
      catFoot.className = "cat-section-foot"
      const leftStats = document.createElement("div")
      leftStats.className = "cat-foot-stats"
      const readyInCat = items.filter((i) => (i.status || "ready") === "ready").length
      const catUses = Number(catStat?.uses || 0)
      leftStats.innerHTML =
        `<span><strong>${catUses}</strong> ${catUses === 1 ? "uso" : "usos"}</span>` +
        `<span aria-hidden="true">·</span>` +
        `<span><strong>${readyInCat}/${items.length}</strong> ${items.length === 1 ? "ruta activa" : "rutas activas"}</span>` +
        (catStat?.avgMs !== null && catStat?.avgMs !== undefined
          ? `<span aria-hidden="true">·</span><span><strong>${catStat.avgMs} ms</strong> prom.</span>`
          : "")
      const rightTime = document.createElement("span")
      rightTime.className = "cat-foot-time"
      rightTime.textContent = catStat?.lastUsedAt && window.OmniStats
        ? `Último uso: ${window.OmniStats.formatShortTime(catStat.lastUsedAt)} · ${window.OmniStats.formatRelative(catStat.lastUsedAt)}`
        : "Sin usos registrados aún"
      catFoot.append(leftStats, rightTime)
      section.appendChild(catFoot)

      els.content.appendChild(section)
    })

    if (renderedCount === 0) {
      const empty = document.createElement("div")
      empty.className = "empty-state"
      empty.innerHTML =
        statusFilter === "favs"
          ? "<p>Aún no tienes endpoints guardados en favoritos. Pulsa la estrella en cualquier ruta.</p>"
          : "<p>No se encontraron endpoints que coincidan con tu búsqueda.</p>"
      els.content.appendChild(empty)
    } else {
      if (window.OmniUI?.observeReveals) window.OmniUI.observeReveals(els.content)
      setupScrollSpy()
    }
    updateFavsBadge()
  }

  function readParamInputs() {
    const values = {}
    els.testerParams.querySelectorAll("input[data-param]").forEach((inp) => {
      values[inp.dataset.param] = inp.value
    })
    return values
  }

  function refreshTesterUrl() {
    if (!activeEndpoint) return
    const url = buildFullUrl(activeEndpoint, readParamInputs())
    els.testerUrl.textContent = url
    els.testerCodeSnippet.textContent = buildCodeSnippet(testerLang, url)
  }

  function openTester(item) {
    cleanupObjectUrl()
    activeEndpoint = item
    lastRawText = ""
    els.testerTitle.textContent = item.name
    els.testerDesc.textContent = item.desc || ""
    els.testerResponseWrap.style.display = "none"
    els.testerResponseContent.innerHTML = ""
    if (els.testerDownloadResp) els.testerDownloadResp.style.display = "none"
    if (els.testerLatencyTrack) els.testerLatencyTrack.style.display = "none"
    if (els.testerFavBtn) {
      const bp = String(item.path || "").split("?")[0]
      els.testerFavBtn.classList.toggle("active", Boolean(window.OmniStore?.isFavorite(bp)))
    }
    els.testerParams.innerHTML = ""

    const paramKeys = new Set()
    const queryStr = item.path.split("?")[1] || ""
    const defaults = new URLSearchParams(queryStr)
    defaults.forEach((_, k) => {
      if (k !== "apikey") paramKeys.add(k)
    })
    if (item.params && typeof item.params === "object") {
      Object.keys(item.params).forEach((k) => {
        if (k !== "apikey") paramKeys.add(k)
      })
    }

    const needsKey = Boolean(settings?.apiSettings?.requireApikey)
    paramKeys.add("key")

    els.testerUseKeyWrap.style.display = userApiKey ? "block" : "none"

    if (paramKeys.size === 0) {
      const hint = document.createElement("p")
      hint.className = "muted"
      hint.style.fontSize = "0.86rem"
      hint.textContent = "Este endpoint no requiere parámetros. Pulsa Enviar para probarlo."
      els.testerParams.appendChild(hint)
    } else {
      paramKeys.forEach((key) => {
        const field = document.createElement("div")
        field.className = "field"
        const label = document.createElement("label")
        label.className = "mono"
        label.style.fontSize = "0.8rem"
        label.htmlFor = `param-${key}`
        label.textContent = key === "key" ? (needsKey ? "key (requerida)" : "key (opcional · acceso abierto)") : key
        const input = document.createElement("input")
        input.id = `param-${key}`
        input.type = "text"
        input.className = "input mono"
        input.dataset.param = key
        input.value = key === "key" ? userApiKey || "" : defaults.get(key) || ""
        input.placeholder =
          key === "key"
            ? (needsKey ? "Tu API key del perfil" : "Opcional mientras el acceso esté abierto")
            : item.params?.[key] || `Valor para ${key}`
        input.addEventListener("input", refreshTesterUrl)
        field.appendChild(label)
        field.appendChild(input)
        els.testerParams.appendChild(field)
      })
    }

    refreshTesterUrl()
    els.testerBackdrop.classList.add("open")
  }

  async function executeRequest() {
    if (!activeEndpoint) return
    abortActiveRequest()
    cleanupObjectUrl()
    const controller = new AbortController()
    activeRequestController = controller
    const timeoutId = setTimeout(() => controller.abort(), 30000)

    const url = buildFullUrl(activeEndpoint, readParamInputs())
    els.testerUrl.textContent = url
    els.testerSend.disabled = true
    els.testerSend.textContent = "Enviando..."
    els.testerResponseWrap.style.display = "block"
    els.testerStatus.textContent = "Solicitando..."
    els.testerResponseContent.innerHTML = '<div class="response-body">Esperando respuesta del servidor...</div>'
    els.testerCopyResp.style.display = "none"
    if (els.testerDownloadResp) els.testerDownloadResp.style.display = "none"
    lastRawText = ""

    const started = performance.now()
    try {
      const response = await fetch(url, { signal: controller.signal })
      clearTimeout(timeoutId)
      const ms = Math.round(performance.now() - started)
      const contentType = response.headers.get("content-type") || ""
      els.testerStatus.textContent = `HTTP ${response.status} · ${ms} ms`
      if (els.testerLatencyTrack && els.testerLatencyFill) {
        els.testerLatencyTrack.style.display = "block"
        els.testerLatencyFill.style.width = `${Math.min(100, Math.max(8, Math.round((ms / 2500) * 100)))}%`
        els.testerLatencyFill.className = `latency-fill${response.status >= 400 ? " err" : ms > 1200 ? " slow" : ""}`
      }
      window.OmniStore?.addHistory({
        name: activeEndpoint.name,
        path: activeEndpoint.path.split("?")[0],
        status: response.status,
        ms,
      })

      if (contentType.startsWith("image/")) {
        const blob = await response.blob()
        activeObjectUrl = URL.createObjectURL(blob)
        const wrap = document.createElement("div")
        wrap.className = "response-media"
        const img = document.createElement("img")
        img.src = activeObjectUrl
        img.alt = activeEndpoint.name
        const dl = document.createElement("a")
        dl.href = activeObjectUrl
        dl.download = `${slugify(activeEndpoint.name)}.png`
        dl.className = "copy-inline"
        dl.textContent = "Descargar imagen"
        wrap.appendChild(img)
        wrap.appendChild(dl)
        els.testerResponseContent.innerHTML = ""
        els.testerResponseContent.appendChild(wrap)
      } else if (contentType.startsWith("video/")) {
        const blob = await response.blob()
        activeObjectUrl = URL.createObjectURL(blob)
        const wrap = document.createElement("div")
        wrap.className = "response-media"
        const video = document.createElement("video")
        video.src = activeObjectUrl
        video.controls = true
        const dl = document.createElement("a")
        dl.href = activeObjectUrl
        dl.download = `${slugify(activeEndpoint.name)}.mp4`
        dl.className = "copy-inline"
        dl.textContent = "Descargar video"
        wrap.appendChild(video)
        wrap.appendChild(dl)
        els.testerResponseContent.innerHTML = ""
        els.testerResponseContent.appendChild(wrap)
      } else {
        const text = await response.text()
        let formatted = text
        let isJson = false
        try {
          formatted = JSON.stringify(JSON.parse(text), null, 2)
          isJson = true
        } catch {
          // leave plain text
        }
        lastRawText = formatted
        const pre = document.createElement("pre")
        pre.className = "response-body"
        setHighlightedJson(pre, formatted, isJson)
        els.testerResponseContent.innerHTML = ""
        els.testerResponseContent.appendChild(pre)
        els.testerCopyResp.style.display = "inline-block"
        if (els.testerDownloadResp) els.testerDownloadResp.style.display = "inline-block"
      }
    } catch (err) {
      clearTimeout(timeoutId)
      if (err?.name === "AbortError" && activeRequestController !== controller) return
      const isTimeout = err?.name === "AbortError"
      els.testerStatus.textContent = isTimeout ? "Tiempo agotado (30s)" : "Error de red"
      if (els.testerLatencyTrack && els.testerLatencyFill) {
        els.testerLatencyTrack.style.display = "block"
        els.testerLatencyFill.style.width = "100%"
        els.testerLatencyFill.className = "latency-fill err"
      }
      const pre = document.createElement("pre")
      pre.className = "response-body"
      pre.textContent = isTimeout
        ? "La solicitud tardó más de 30 segundos y se canceló automáticamente."
        : err.message || "No se pudo completar la solicitud."
      els.testerResponseContent.innerHTML = ""
      els.testerResponseContent.appendChild(pre)
    } finally {
      clearTimeout(timeoutId)
      if (activeRequestController === controller) {
        activeRequestController = null
        els.testerSend.disabled = false
        els.testerSend.textContent = "Enviar solicitud"
      }
    }
  }

  function renderNotifications() {
    els.notifList.innerHTML = ""
    if (!notifications.length) {
      els.notifList.innerHTML = '<p class="muted" style="font-size:0.9rem;">No hay avisos publicados.</p>'
      return
    }
    notifications.forEach((n) => {
      const item = document.createElement("div")
      item.className = "notif-item"
      const date = document.createElement("div")
      date.className = "mono muted"
      date.style.fontSize = "0.75rem"
      date.textContent = n.date || ""
      const title = document.createElement("h4")
      title.textContent = n.title || "Aviso"
      const msg = document.createElement("p")
      msg.textContent = n.message || ""
      item.appendChild(date)
      item.appendChild(title)
      item.appendChild(msg)
      els.notifList.appendChild(item)
    })
  }

  // Events
  els.search?.addEventListener("input", renderEndpoints)
  document.querySelectorAll(".filter-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".filter-tab").forEach((t) => t.classList.remove("active"))
      tab.classList.add("active")
      statusFilter = tab.dataset.status
      renderEndpoints()
    })
  })

  document.querySelectorAll("[data-tester-lang]").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("[data-tester-lang]").forEach((t) => t.classList.remove("active"))
      tab.classList.add("active")
      testerLang = tab.dataset.testerLang
      refreshTesterUrl()
    })
  })

  els.testerCopyCode.addEventListener("click", () => {
    window.OmniUI.copy(els.testerCodeSnippet.textContent, "Código copiado")
  })

  els.testerUseKeyBtn.addEventListener("click", () => {
    const inp = document.getElementById("param-key")
    if (inp && userApiKey) {
      inp.value = userApiKey
      refreshTesterUrl()
      window.OmniUI.toast("API key insertada", "info")
    }
  })

  if (els.mobileBtn && els.sidebar) {
    els.mobileBtn.addEventListener("click", (e) => {
      e.stopPropagation()
      els.sidebar.classList.toggle("open")
    })
  }

  // Close mobile sidebar when clicking anywhere outside it
  if (els.sidebar) {
    document.addEventListener("click", (e) => {
      if (
        els.sidebar.classList.contains("open") &&
        !els.sidebar.contains(e.target) &&
        e.target !== els.mobileBtn &&
        !els.mobileBtn?.contains(e.target)
      ) {
        els.sidebar.classList.remove("open")
      }
    })
  }

  // Bottom-up Category Sheet events
  if (els.openCatSheetBtn) {
    els.openCatSheetBtn.addEventListener("click", openCategorySheet)
  }
  if (els.fabCategoriesBtn) {
    els.fabCategoriesBtn.addEventListener("click", openCategorySheet)
  }
  if (els.catSheetClose) {
    els.catSheetClose.addEventListener("click", closeCategorySheet)
  }
  if (els.catSheetDoneBtn) {
    els.catSheetDoneBtn.addEventListener("click", closeCategorySheet)
  }
  if (els.catSheetHandle) {
    els.catSheetHandle.addEventListener("click", closeCategorySheet)
  }
  if (els.catSheetBackdrop) {
    // Clicking anywhere outside the sheet closes it
    els.catSheetBackdrop.addEventListener("click", (e) => {
      if (e.target === els.catSheetBackdrop) closeCategorySheet()
    })
  }
  if (els.catSheetSearch) {
    els.catSheetSearch.addEventListener("input", () => {
      renderCategorySheet(settings?.categories || [])
    })
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (els.catSheetBackdrop?.classList.contains("open")) closeCategorySheet()
      if (els.testerBackdrop.classList.contains("open")) {
        els.testerBackdrop.classList.remove("open")
        cleanupObjectUrl()
      }
      if (els.notifBackdrop.classList.contains("open")) els.notifBackdrop.classList.remove("open")
      if (els.historyBackdrop?.classList.contains("open")) els.historyBackdrop.classList.remove("open")
      els.sidebar?.classList.remove("open")
    }
  })

  els.testerClose.addEventListener("click", () => {
    els.testerBackdrop.classList.remove("open")
    abortActiveRequest()
    cleanupObjectUrl()
  })
  els.testerBackdrop.addEventListener("click", (e) => {
    if (e.target === els.testerBackdrop) {
      els.testerBackdrop.classList.remove("open")
      abortActiveRequest()
      cleanupObjectUrl()
    }
  })

  els.testerSend.addEventListener("click", executeRequest)
  els.testerCopyUrl.addEventListener("click", () => {
    window.OmniUI.copy(els.testerUrl.textContent, "URL copiada")
  })
  els.testerCopyResp.addEventListener("click", () => {
    if (lastRawText) window.OmniUI.copy(lastRawText, "Respuesta copiada")
  })
  els.testerShare.addEventListener("click", () => {
    if (!activeEndpoint) return
    const shareUrl = `${window.location.origin}/docs?endpoint=${encodeURIComponent(activeEndpoint.path.split("?")[0])}`
    window.OmniUI.copy(shareUrl, "Enlace copiado")
  })

  els.notifBtn.addEventListener("click", () => {
    renderNotifications()
    els.notifBackdrop.classList.add("open")
  })
  els.notifClose.addEventListener("click", () => els.notifBackdrop.classList.remove("open"))
  els.notifBackdrop.addEventListener("click", (e) => {
    if (e.target === els.notifBackdrop) els.notifBackdrop.classList.remove("open")
  })

  if (els.toggleAllJsonBtn) {
    els.toggleAllJsonBtn.addEventListener("click", () => {
      allJsonExpanded = !allJsonExpanded
      els.toggleAllJsonBtn.textContent = allJsonExpanded ? "Contraer JSON" : "Expandir JSON"
      renderEndpoints()
    })
  }
  if (els.testerFavBtn) {
    els.testerFavBtn.addEventListener("click", () => {
      if (!activeEndpoint) return
      const bp = String(activeEndpoint.path || "").split("?")[0]
      const added = window.OmniStore?.toggleFavorite(bp)
      els.testerFavBtn.classList.toggle("active", Boolean(added))
      renderEndpoints()
      window.OmniUI.toast(added ? "Añadido a favoritos" : "Quitado de favoritos", "info")
    })
  }
  if (els.testerDownloadResp) {
    els.testerDownloadResp.addEventListener("click", () => {
      if (!lastRawText || !activeEndpoint) return
      const blob = new Blob([lastRawText], { type: "application/json" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${slugify(activeEndpoint.name)}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 500)
    })
  }
  if (els.historyBtn) {
    els.historyBtn.addEventListener("click", () => {
      renderHistory()
      els.historyBackdrop?.classList.add("open")
    })
  }
  if (els.historyClose) els.historyClose.addEventListener("click", () => els.historyBackdrop?.classList.remove("open"))
  if (els.historyDoneBtn) els.historyDoneBtn.addEventListener("click", () => els.historyBackdrop?.classList.remove("open"))
  if (els.historyBackdrop) {
    els.historyBackdrop.addEventListener("click", (e) => {
      if (e.target === els.historyBackdrop) els.historyBackdrop.classList.remove("open")
    })
  }
  if (els.clearHistoryBtn) {
    els.clearHistoryBtn.addEventListener("click", () => {
      window.OmniStore?.clearHistory()
      renderHistory()
      window.OmniUI.toast("Historial limpiado", "info")
    })
  }

  // Load initial data
  Promise.all([
    fetch("/api/settings").then((r) => r.json()),
    fetch("/api/notifications").then((r) => r.json()).catch(() => []),
    fetch("/api/auth/session", { credentials: "same-origin" }).then((r) => r.json()).catch(() => ({ authenticated: false })),
  ])
    .then(async ([loadedSettings, loadedNotifs, session]) => {
      settings = loadedSettings
      notifications = Array.isArray(loadedNotifs) ? loadedNotifs : []

      if (session.authenticated && session.user) {
        if (els.authCta) els.authCta.remove()

        const chip = document.createElement("a")
        chip.href = session.user.role === "admin" ? "/admin" : "/profile"
        chip.className = "profile-chip"
        if (session.user.avatarUrl) {
          const img = document.createElement("img")
          img.src = session.user.avatarUrl
          img.alt = session.user.name || "Perfil"
          img.className = "profile-chip-avatar"
          img.onerror = () => {
            const sp = document.createElement("span")
            sp.className = "profile-chip-initials"
            sp.textContent = initials(session.user.name)
            img.replaceWith(sp)
          }
          chip.appendChild(img)
        } else {
          const sp = document.createElement("span")
          sp.className = "profile-chip-initials"
          sp.textContent = initials(session.user.name)
          chip.appendChild(sp)
        }
        const label = document.createElement("span")
        label.textContent = session.user.name || "Perfil"
        chip.appendChild(label)
        const menuTrigger = els.headerActions.querySelector("#omniDrawerOpenBtn")
        els.headerActions.insertBefore(chip, menuTrigger || null)

        try {
          const pRes = await fetch("/api/profile", { credentials: "same-origin" }).then((r) => r.json())
          if (pRes.status && pRes.profile?.apiKey) {
            userApiKey = pRes.profile.apiKey
          }
        } catch {
          // ignore
        }
      }

      const name = settings.name || "OmniAPI"
      const creator = settings.apiSettings?.creator || "Veyrion"
      document.title = `Documentación — ${name}`
      els.title.textContent = `Documentación de ${name}`
      els.subtitle.textContent = "Explora y prueba los endpoints REST disponibles."
      const total = (settings.categories || []).reduce((acc, c) => acc + (c.items?.length || 0), 0)
      const requireKey = Boolean(settings.apiSettings?.requireApikey)
      els.meta.textContent = `${settings.version?.startsWith("v") ? settings.version : `v${settings.version || "1.0.0"}`} · Creator: ${creator} · ${total} endpoints · ${requireKey ? "Requiere API key" : "Acceso abierto"}`

      if (session.authenticated) {
        els.authCalloutText.textContent = requireKey
          ? "La API requiere autenticación. Tu clave personal se completará automáticamente en el probador."
          : "Sesión iniciada. Tu API key personal está lista para usar en el probador."
        if (userApiKey) {
          els.authCalloutBtn.href = "#"
          els.authCalloutBtn.textContent = "Copiar API key"
          els.authCalloutBtn.onclick = (e) => {
            e.preventDefault()
            window.OmniUI.copy(userApiKey, "API key copiada")
          }
        } else {
          els.authCalloutBtn.style.display = "none"
        }
      } else {
        els.authCalloutText.textContent = requireKey
          ? "Esta instancia requiere una API key válida. Inicia sesión o regístrate para obtener la tuya."
          : "Actualmente el acceso es abierto. Crea tu cuenta para obtener y administrar tu propia API key."
        els.authCalloutBtn.href = "/login?mode=register"
        els.authCalloutBtn.textContent = "Obtener API key"
      }

      if (window.OmniPalette?.setSettings) window.OmniPalette.setSettings(settings)
      renderSidebar(settings.categories || [])
      renderEndpoints()
      loadDocsStats()

      const shared = new URLSearchParams(window.location.search).get("endpoint")
      if (shared) {
        for (const cat of settings.categories || []) {
          const match = (cat.items || []).find((i) => i.path.split("?")[0] === shared)
          if (match) {
            openTester(match)
            break
          }
        }
      } else if (window.location.hash) {
        const hashSlug = decodeURIComponent(window.location.hash.slice(1))
        const target = document.getElementById(hashSlug)
        if (target) {
          activeCategorySlug = hashSlug
          highlightActiveCategory()
          target.scrollIntoView({ behavior: "smooth", block: "start" })
        }
      }
    })
    .catch(() => {
      els.content.innerHTML = '<div class="empty-state"><p>No se pudo cargar la documentación.</p></div>'
    })

  const lastBarVals = { h: -1, m: -1, s: -1 }

  function updateTimeBar(key, raw, max, pct, labelText) {
    const valEl = document.getElementById(`docs${key}BarVal`)
    const pctEl = document.getElementById(`docs${key}BarPct`)
    const fillEl = document.getElementById(`docs${key}BarFill`)
    const trackEl = document.getElementById(`docs${key}BarTrack`)
    if (valEl) valEl.textContent = labelText
    const roundedPct = Math.round(pct)
    if (pctEl) pctEl.textContent = `${roundedPct}%`
    if (trackEl) trackEl.setAttribute("aria-valuenow", String(raw))
    if (fillEl) {
      const k = key[0].toLowerCase()
      const wrapped = lastBarVals[k] !== -1 && raw < lastBarVals[k]
      lastBarVals[k] = raw
      if (wrapped) {
        fillEl.classList.add("no-anim")
        fillEl.style.width = `${pct.toFixed(2)}%`
        void fillEl.offsetWidth
        fillEl.classList.remove("no-anim")
      } else {
        fillEl.style.width = `${pct.toFixed(2)}%`
      }
    }
  }

  function tickDocsClock() {
    if (!window.OmniStats) return
    const now = new Date()
    const clockEl = document.getElementById("docsClockTime")
    const dateEl = document.getElementById("docsClockDate")
    if (clockEl) clockEl.textContent = window.OmniStats.formatClock(now)
    if (dateEl) dateEl.textContent = window.OmniStats.formatDateLong(now)

    const h = now.getHours()
    const m = now.getMinutes()
    const s = now.getSeconds()
    const pad2 = (n) => String(n).padStart(2, "0")
    updateTimeBar("Hour", h, 24, ((h + m / 60 + s / 3600) / 24) * 100, `${pad2(h)} / 24 h`)
    updateTimeBar("Minute", m, 60, ((m + s / 60) / 60) * 100, `${pad2(m)} / 60 min`)
    updateTimeBar("Second", s, 60, (s / 60) * 100, `${pad2(s)} / 60 seg`)

    if (uptimeSyncedAt > 0) {
      const elapsed = Math.floor((Date.now() - uptimeSyncedAt) / 1000)
      const upEl = document.getElementById("docsUptime")
      if (upEl) upEl.textContent = window.OmniStats.formatUptime(uptimeBaseSec + elapsed)
    }
  }

  function renderDocsStatsPanel(data) {
    if (!data || !window.OmniStats) return
    liveStats = data
    uptimeBaseSec = Number(data.uptimeSeconds || 0)
    uptimeSyncedAt = Date.now()
    tickDocsClock()

    window.OmniUI.animateCount(document.getElementById("docsUsesTotal"), data.totalRequests || 0)
    window.OmniUI.animateCount(document.getElementById("docsUsesHour"), data.requestsLastHour || 0)
    const todayEl = document.getElementById("docsUsesToday")
    if (todayEl) todayEl.textContent = `${data.requestsToday || 0} hoy`
    const rateEl = document.getElementById("docsSuccessRate")
    if (rateEl) rateEl.textContent = data.successRate === null ? "—" : `${data.successRate}%`
    const lastEl = document.getElementById("docsLastReq")
    if (lastEl) lastEl.textContent = data.lastRequestAt ? `Último: ${window.OmniStats.formatShortTime(data.lastRequestAt)}` : "Sin solicitudes aún"
    const latEl = document.getElementById("docsAvgLatency")
    if (latEl) latEl.textContent = data.avgLatencyMs === null ? "—" : `${data.avgLatencyMs} ms`
    const syncEl = document.getElementById("docsStatsSync")
    if (syncEl) syncEl.textContent = window.OmniStats.formatClock(new Date())

    const bars = document.getElementById("docsCategoryBars")
    if (bars) {
      const cats = Array.isArray(data.categories) ? data.categories : []
      const maxUses = Math.max(1, ...cats.map((c) => Number(c.uses || 0)))
      bars.innerHTML = ""
      cats.forEach((c) => {
        const item = document.createElement("div")
        item.className = "activity-bar-item"
        const meta = document.createElement("div")
        meta.className = "activity-bar-meta"
        const name = document.createElement("strong")
        const barIcon = document.createElement("span")
        barIcon.className = "activity-bar-cat-icon"
        barIcon.setAttribute("aria-hidden", "true")
        barIcon.innerHTML = window.OmniUI?.getCategoryIcon ? window.OmniUI.getCategoryIcon(c.name, 14) : ""
        const nameText = document.createElement("span")
        nameText.textContent = c.name
        name.append(barIcon, nameText)
        const info = document.createElement("span")
        const parts = [`${c.uses || 0} ${c.uses === 1 ? "uso" : "usos"}`]
        if (c.avgMs !== null) parts.push(`${c.avgMs} ms`)
        if (c.lastUsedAt) parts.push(window.OmniStats.formatShortTime(c.lastUsedAt))
        info.textContent = parts.join(" · ")
        meta.append(name, info)

        const track = document.createElement("div")
        track.className = "activity-bar-track"
        const fill = document.createElement("div")
        fill.className = "activity-bar-fill"
        track.appendChild(fill)
        item.append(meta, track)
        bars.appendChild(item)

        const pct = c.uses > 0 ? Math.max(6, Math.round((c.uses / maxUses) * 100)) : 0
        requestAnimationFrame(() => {
          fill.style.width = `${pct}%`
        })
      })
    }

    if (settings) renderEndpoints()
  }

  async function loadDocsStats() {
    try {
      if (window.OmniStats) renderDocsStatsPanel(await window.OmniStats.fetchStats())
    } catch {
      // silent fallback
    }
  }

  tickDocsClock()
  setInterval(tickDocsClock, 1000)
  setInterval(() => {
    if (!document.hidden) loadDocsStats()
  }, 30000)
})()

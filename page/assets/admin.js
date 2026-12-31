(function () {
  let overviewData = null
  let fullSettings = null
  let notifications = []
  let editingEndpoint = null
  let epStatusFilter = "all"
  let autoRefreshTimer = null
  let pendingConfirmFn = null

  const headers = () => ({
    "Content-Type": "application/json",
    "X-Requested-With": "OmniAPI",
  })

  async function apiFetch(url, options = {}) {
    const res = await fetch(url, {
      credentials: "same-origin",
      ...options,
      headers: {
        ...headers(),
        ...(options.headers || {}),
      },
    })
    if (res.status === 401) {
      window.location.href = "/login"
      throw new Error("Sesión expirada")
    }
    if (res.status === 403) {
      window.location.href = "/profile"
      throw new Error("Acceso denegado")
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data.status === false) {
      throw new Error(data.message || data.error || "Error al procesar la solicitud")
    }
    return data
  }

  function formatUptime(sec) {
    const h = Math.floor(sec / 3600)
    const m = Math.floor((sec % 3600) / 60)
    const s = sec % 60
    if (h > 0) return `${h}h ${m}m`
    if (m > 0) return `${m}m ${s}s`
    return `${s}s`
  }

  function formatTime(iso) {
    try {
      return new Date(iso).toLocaleTimeString("es-ES", { hour12: false })
    } catch {
      return ""
    }
  }

  function downloadFile(filename, content, type) {
    const blob = new Blob([content], { type })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 500)
  }

  function generateKeySuggestion() {
    const bytes = new Uint8Array(10)
    if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes)
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
    return `omni_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`
  }

  // Custom confirm modal
  const confirmModal = document.getElementById("confirmModal")
  function askConfirm(message, onAccept) {
    document.getElementById("confirmMessage").textContent = message
    pendingConfirmFn = onAccept
    confirmModal.classList.add("open")
  }
  function closeConfirm() {
    confirmModal.classList.remove("open")
    pendingConfirmFn = null
  }
  document.getElementById("confirmClose").addEventListener("click", closeConfirm)
  document.getElementById("confirmCancel").addEventListener("click", closeConfirm)
  confirmModal.addEventListener("click", (e) => {
    if (e.target === confirmModal) closeConfirm()
  })
  document.getElementById("confirmAccept").addEventListener("click", async () => {
    const fn = pendingConfirmFn
    closeConfirm()
    if (fn) await fn()
  })

  // Navigation switching
  const viewNames = {
    resumen: "Resumen",
    categorias: "Categorías",
    endpoints: "Endpoints",
    keys: "API Keys",
    avisos: "Avisos",
    configuracion: "Configuración",
  }

  function switchView(viewId) {
    document.querySelectorAll(".admin-nav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === viewId)
    })
    document.querySelectorAll(".view-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `view-${viewId}`)
    })
    document.getElementById("crumbCurrent").textContent = viewNames[viewId] || viewId
    document.getElementById("adminSidebar").classList.remove("open")
    document.getElementById("adminSidebarBackdrop").classList.remove("open")
  }

  document.querySelectorAll(".admin-nav-btn[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view))
  })

  document.getElementById("adminMobileBtn").addEventListener("click", () => {
    const open = document.getElementById("adminSidebar").classList.toggle("open")
    document.getElementById("adminSidebarBackdrop").classList.toggle("open", open)
  })
  document.getElementById("adminSidebarBackdrop").addEventListener("click", () => {
    document.getElementById("adminSidebar").classList.remove("open")
    document.getElementById("adminSidebarBackdrop").classList.remove("open")
  })

  // Health Donut & Latency Sparkbars (100% real data)
  function renderCharts() {
    const cats = Array.isArray(fullSettings?.categories) ? fullSettings.categories : []
    const allItems = cats.flatMap((c) => c.items || [])
    const total = allItems.length
    const ready = allItems.filter((i) => (i.status || "ready") === "ready").length
    const update = allItems.filter((i) => i.status === "update").length
    const error = allItems.filter((i) => i.status === "error").length

    const C = 2 * Math.PI * 46
    const setSeg = (id, count, offsetCount) => {
      const el = document.getElementById(id)
      if (!el) return
      const frac = total > 0 ? count / total : 0
      const len = frac * C
      el.setAttribute("stroke-dasharray", `${len} ${C}`)
      el.setAttribute("stroke-dashoffset", String(-(offsetCount / (total || 1)) * C))
    }
    setSeg("donutReady", ready, 0)
    setSeg("donutUpdate", update, ready)
    setSeg("donutError", error, ready + update)

    document.getElementById("healthTotalLabel").textContent = `${total} rutas`
    const legend = document.getElementById("healthLegend")
    legend.innerHTML = ""
    ;[
      ["ready", "Activos", ready],
      ["update", "Mantenimiento", update],
      ["error", "Sin servicio", error],
    ].forEach(([cls, label, count]) => {
      const pct = total > 0 ? Math.round((count / total) * 100) : 0
      const row = document.createElement("div")
      row.className = "legend-row"
      row.innerHTML = `<span class="legend-label"><span class="legend-swatch ${cls}"></span>${label}</span><span class="mono">${count} · ${pct}%</span>`
      legend.appendChild(row)
    })

    // Latency sparkbars from real recentLogs
    const logs = (overviewData?.recentLogs || []).slice(0, 24).reverse()
    const barsWrap = document.getElementById("latencySparkBars")
    const avgEl = document.getElementById("latencyAvgLabel")
    barsWrap.innerHTML = ""
    if (!logs.length) {
      avgEl.textContent = "Sin llamadas"
      barsWrap.innerHTML = '<p class="muted" style="font-size:0.84rem;width:100%;text-align:center;margin-bottom:28px;">Aún no hay solicitudes registradas.</p>'
      return
    }
    const maxMs = Math.max(...logs.map((l) => Number(l.durationMs || 0)), 1)
    const avgMs = Math.round(logs.reduce((a, b) => a + Number(b.durationMs || 0), 0) / logs.length)
    avgEl.textContent = `Promedio ${avgMs} ms`

    logs.forEach((l) => {
      const bar = document.createElement("div")
      const ms = Number(l.durationMs || 0)
      const hPct = Math.max(10, Math.round((ms / maxMs) * 100))
      bar.className = `spark-bar${l.status >= 400 ? " err" : ms > 1200 ? " slow" : ""}`
      bar.style.height = `${hPct}%`
      bar.title = `${l.method} ${l.path} — HTTP ${l.status} · ${ms} ms`
      barsWrap.appendChild(bar)
    })
  }

  // Render Overview
  function renderOverview() {
    if (!overviewData) return
    const s = overviewData.stats
    const totalEl = document.getElementById("kpiTotalReq")
    if (window.OmniUI?.animateCount) window.OmniUI.animateCount(totalEl, s.totalRequests)
    else totalEl.textContent = s.totalRequests
    document.getElementById("kpiReqSub").textContent = `${s.successRequests} OK · ${s.errorRequests} error`
    document.getElementById("kpiEndpoints").textContent = `${s.readyEndpoints}/${s.totalEndpoints}`
    document.getElementById("kpiEndpointsSub").textContent = `${s.totalCategories} categorías`
    document.getElementById("kpiKeys").textContent = s.activeApiKeys
    document.getElementById("kpiKeysSub").textContent = s.requireApikey ? "Validación activa" : "Acceso abierto"
    document.getElementById("kpiUptime").textContent = formatUptime(s.uptimeSeconds)
    document.getElementById("kpiMemSub").textContent = `${s.memoryUsedMb} MB heap · ${s.nodeVersion}`

    // Top endpoints
    const topWrap = document.getElementById("topEndpointsList")
    topWrap.innerHTML = ""
    const top = overviewData.topEndpoints || []
    if (!top.length) {
      topWrap.innerHTML = '<p class="muted" style="font-size:0.86rem;">Aún no se han registrado llamadas a endpoints en esta sesión.</p>'
    } else {
      const max = Math.max(...top.map((t) => t.count), 1)
      top.forEach((t) => {
        const row = document.createElement("div")
        row.className = "bar-row"
        const meta = document.createElement("div")
        meta.className = "bar-meta"
        const ep = document.createElement("code")
        ep.className = "mono"
        ep.style.fontSize = "0.79rem"
        ep.textContent = t.endpoint
        const count = document.createElement("span")
        count.className = "tabular muted"
        count.textContent = `${t.count}`
        meta.append(ep, count)
        const track = document.createElement("div")
        track.className = "bar-track"
        const fill = document.createElement("div")
        fill.className = "bar-fill"
        fill.style.width = `${Math.max(6, Math.round((t.count / max) * 100))}%`
        track.appendChild(fill)
        row.append(meta, track)
        topWrap.appendChild(row)
      })
    }

    // Recent logs
    const logsBody = document.getElementById("recentLogsBody")
    logsBody.innerHTML = ""
    const logs = overviewData.recentLogs || []
    if (!logs.length) {
      logsBody.innerHTML = '<tr><td colspan="4" class="muted">Sin actividad registrada todavía.</td></tr>'
    } else {
      logs.forEach((log) => {
        const tr = document.createElement("tr")
        const tdPath = document.createElement("td")
        tdPath.className = "mono"
        tdPath.style.fontSize = "0.79rem"
        tdPath.textContent = `${log.method} ${log.path}`
        const tdStatus = document.createElement("td")
        tdStatus.className = log.status >= 400 ? "status-error mono" : "status-ready mono"
        tdStatus.style.fontSize = "0.79rem"
        tdStatus.textContent = log.status
        const tdMs = document.createElement("td")
        tdMs.className = "num-col mono muted"
        tdMs.textContent = `${log.durationMs} ms`
        const tdTime = document.createElement("td")
        tdTime.className = "num-col mono muted"
        tdTime.textContent = formatTime(log.timestamp)
        tr.append(tdPath, tdStatus, tdMs, tdTime)
        logsBody.appendChild(tr)
      })
    }

    renderCharts()
  }

  // Render Read-only Categories Summary
  function renderCategoriesSummary() {
    const grid = document.getElementById("adminCategoriesGrid")
    const filterSel = document.getElementById("epCategoryFilter")
    const cats = Array.isArray(fullSettings?.categories) ? fullSettings.categories : []

    if (filterSel) {
      const prev = filterSel.value
      filterSel.innerHTML = '<option value="all">Todas las categorías</option>'
      cats.forEach((c) => {
        const opt = document.createElement("option")
        opt.value = c.name
        opt.textContent = c.name
        filterSel.appendChild(opt)
      })
      if ([...filterSel.options].some((o) => o.value === prev)) filterSel.value = prev
    }

    grid.innerHTML = ""
    if (!cats.length) {
      grid.innerHTML = '<p class="muted">No hay categorías configuradas.</p>'
      return
    }
    cats.forEach((c) => {
      const items = c.items || []
      const ready = items.filter((i) => (i.status || "ready") === "ready").length
      const pct = items.length ? Math.round((ready / items.length) * 100) : 0
      const card = document.createElement("div")
      card.className = "admin-cat-card"
      const h3 = document.createElement("h3")
      h3.textContent = c.name
      const stats = document.createElement("div")
      stats.className = "admin-cat-stats mono"
      stats.textContent = `${items.length} rutas · ${ready} activas (${pct}%)`
      const track = document.createElement("div")
      track.className = "bar-track"
      const fill = document.createElement("div")
      fill.className = "bar-fill"
      fill.style.width = `${pct}%`
      track.appendChild(fill)
      const btn = document.createElement("button")
      btn.type = "button"
      btn.className = "btn btn-secondary btn-sm"
      btn.textContent = "Ver rutas"
      btn.addEventListener("click", () => {
        filterSel.value = c.name
        switchView("endpoints")
        renderEndpointsTable()
      })
      card.append(h3, stats, track, btn)
      grid.appendChild(card)
    })
  }

  document.getElementById("jumpToAllEpsBtn").addEventListener("click", () => {
    document.getElementById("epCategoryFilter").value = "all"
    switchView("endpoints")
    renderEndpointsTable()
  })

  // Render Endpoints table
  function renderEndpointsTable() {
    const body = document.getElementById("endpointsTableBody")
    const q = (document.getElementById("epSearch").value || "").trim().toLowerCase()
    const catFilterVal = document.getElementById("epCategoryFilter").value || "all"
    body.innerHTML = ""

    const rows = []
    ;(fullSettings?.categories || []).forEach((cat) => {
      if (catFilterVal !== "all" && cat.name !== catFilterVal) return
      ;(cat.items || []).forEach((item) => {
        const st = item.status || "ready"
        if (epStatusFilter !== "all" && st !== epStatusFilter) return
        if (
          !q ||
          item.name.toLowerCase().includes(q) ||
          item.path.toLowerCase().includes(q) ||
          cat.name.toLowerCase().includes(q)
        ) {
          rows.push({ category: cat.name, item })
        }
      })
    })

    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="4" class="muted">No hay endpoints que coincidan.</td></tr>'
      return
    }

    rows.forEach(({ category, item }) => {
      const tr = document.createElement("tr")

      const tdName = document.createElement("td")
      const strong = document.createElement("div")
      strong.style.fontWeight = "600"
      strong.textContent = item.name
      const pathEl = document.createElement("div")
      pathEl.className = "mono muted"
      pathEl.style.fontSize = "0.76rem"
      pathEl.textContent = item.path
      tdName.append(strong, pathEl)

      const tdCat = document.createElement("td")
      tdCat.className = "muted"
      tdCat.textContent = category

      const tdStatus = document.createElement("td")
      const sel = document.createElement("select")
      sel.className = "select"
      sel.style.cssText = "padding:5px 8px;font-size:0.8rem;min-width:130px;"
      ;[
        ["ready", "Activo"],
        ["update", "Mantenimiento"],
        ["error", "Sin servicio"],
      ].forEach(([val, label]) => {
        const opt = document.createElement("option")
        opt.value = val
        opt.textContent = label
        if ((item.status || "ready") === val) opt.selected = true
        sel.appendChild(opt)
      })
      sel.addEventListener("change", async () => {
        const prev = item.status || "ready"
        try {
          await apiFetch("/api/admin/endpoints", {
            method: "PUT",
            body: JSON.stringify({
              category,
              originalPath: item.path,
              status: sel.value,
            }),
          })
          item.status = sel.value
          window.OmniUI.toast("Estado guardado", "success")
          renderCategoriesSummary()
          refreshOverview()
        } catch (err) {
          sel.value = prev
          window.OmniUI.toast(err.message, "error")
        }
      })
      tdStatus.appendChild(sel)

      const tdActions = document.createElement("td")
      tdActions.style.textAlign = "right"
      tdActions.style.whiteSpace = "nowrap"
      const editBtn = document.createElement("button")
      editBtn.type = "button"
      editBtn.className = "btn btn-ghost btn-sm"
      editBtn.textContent = "Editar"
      editBtn.addEventListener("click", () => openEndpointModal(category, item))
      const delBtn = document.createElement("button")
      delBtn.type = "button"
      delBtn.className = "btn btn-danger btn-sm"
      delBtn.style.marginLeft = "6px"
      delBtn.textContent = "Eliminar"
      delBtn.addEventListener("click", () => {
        askConfirm(`¿Eliminar el endpoint "${item.name}" de ${category}?`, async () => {
          try {
            await apiFetch("/api/admin/endpoints", {
              method: "DELETE",
              body: JSON.stringify({ category, path: item.path }),
            })
            window.OmniUI.toast("Endpoint eliminado", "success")
            await loadAll()
          } catch (err) {
            window.OmniUI.toast(err.message, "error")
          }
        })
      })
      tdActions.append(editBtn, delBtn)

      tr.append(tdName, tdCat, tdStatus, tdActions)
      body.appendChild(tr)
    })
  }

  document.getElementById("epCategoryFilter").addEventListener("change", renderEndpointsTable)
  document.querySelectorAll("[data-ep-status]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-ep-status]").forEach((b) => b.classList.remove("active"))
      btn.classList.add("active")
      epStatusFilter = btn.dataset.epStatus
      renderEndpointsTable()
    })
  })

  // Endpoint Modal
  const epModal = document.getElementById("epModal")
  function openEndpointModal(category = "", item = null) {
    editingEndpoint = item ? { category, originalPath: item.path } : null
    document.getElementById("epModalTitle").textContent = item ? "Editar endpoint" : "Nuevo endpoint"
    document.getElementById("epCategory").value = category
    document.getElementById("epCategory").disabled = Boolean(item)
    document.getElementById("epName").value = item?.name || ""
    document.getElementById("epPath").value = item?.path || ""
    document.getElementById("epDesc").value = item?.desc || ""
    document.getElementById("epStatus").value = item?.status || "ready"
    epModal.classList.add("open")
  }

  document.getElementById("openNewEpBtn").addEventListener("click", () => openEndpointModal())
  document.getElementById("epModalClose").addEventListener("click", () => epModal.classList.remove("open"))
  document.getElementById("epModalCancel").addEventListener("click", () => epModal.classList.remove("open"))
  epModal.addEventListener("click", (e) => {
    if (e.target === epModal) epModal.classList.remove("open")
  })
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (epModal.classList.contains("open")) epModal.classList.remove("open")
      if (confirmModal.classList.contains("open")) closeConfirm()
      document.getElementById("adminSidebar").classList.remove("open")
      document.getElementById("adminSidebarBackdrop").classList.remove("open")
    }
  })

  document.getElementById("epForm").addEventListener("submit", async (e) => {
    e.preventDefault()
    const payload = {
      category: document.getElementById("epCategory").value.trim(),
      name: document.getElementById("epName").value.trim(),
      path: document.getElementById("epPath").value.trim(),
      desc: document.getElementById("epDesc").value.trim(),
      status: document.getElementById("epStatus").value,
    }
    try {
      if (editingEndpoint) {
        await apiFetch("/api/admin/endpoints", {
          method: "PUT",
          body: JSON.stringify({
            ...payload,
            category: editingEndpoint.category,
            originalPath: editingEndpoint.originalPath,
          }),
        })
        window.OmniUI.toast("Endpoint actualizado", "success")
      } else {
        await apiFetch("/api/admin/endpoints", {
          method: "POST",
          body: JSON.stringify(payload),
        })
        window.OmniUI.toast("Endpoint creado", "success")
      }
      epModal.classList.remove("open")
      await loadAll()
    } catch (err) {
      window.OmniUI.toast(err.message, "error")
    }
  })

  document.getElementById("epSearch").addEventListener("input", renderEndpointsTable)

  // Render API Keys
  function renderKeysTable() {
    const requireToggle = document.getElementById("requireKeyToggle")
    requireToggle.checked = Boolean(fullSettings?.apiSettings?.requireApikey)

    const q = (document.getElementById("keySearch").value || "").trim().toLowerCase()
    const body = document.getElementById("keysTableBody")
    body.innerHTML = ""
    const keys = (Array.isArray(fullSettings?.apiKeys) ? fullSettings.apiKeys : []).filter((k) => {
      if (!q) return true
      return (
        (k.name || "").toLowerCase().includes(q) ||
        (k.key || "").toLowerCase().includes(q) ||
        (k.category || "").toLowerCase().includes(q)
      )
    })

    if (!keys.length) {
      body.innerHTML = '<tr><td colspan="5" class="muted">No hay API keys que coincidan.</td></tr>'
      return
    }

    keys.forEach((k) => {
      const tr = document.createElement("tr")

      const tdName = document.createElement("td")
      tdName.style.fontWeight = "600"
      tdName.textContent = k.name || "Sin nombre"

      const tdKey = document.createElement("td")
      const keyCode = document.createElement("code")
      keyCode.className = "mono"
      keyCode.style.fontSize = "0.78rem"
      keyCode.textContent = k.key
      const copyBtn = document.createElement("button")
      copyBtn.type = "button"
      copyBtn.className = "btn btn-ghost btn-sm"
      copyBtn.style.marginLeft = "6px"
      copyBtn.textContent = "Copiar"
      copyBtn.addEventListener("click", () => window.OmniUI.copy(k.key, "API key copiada"))
      tdKey.append(keyCode, copyBtn)

      const tdLimit = document.createElement("td")
      tdLimit.className = "muted"
      tdLimit.textContent = `${k.category || "free"} · ${k.ratelimit || "5000/day"}`

      const tdState = document.createElement("td")
      const stateBtn = document.createElement("button")
      stateBtn.type = "button"
      stateBtn.className = k.active !== false ? "btn btn-secondary btn-sm status-ready" : "btn btn-secondary btn-sm status-error"
      stateBtn.textContent = k.active !== false ? "Activa" : "Suspendida"
      stateBtn.addEventListener("click", async () => {
        try {
          await apiFetch(`/api/admin/keys/${encodeURIComponent(k.key)}`, {
            method: "PATCH",
            body: JSON.stringify({ active: k.active === false }),
          })
          window.OmniUI.toast("Estado de clave actualizado", "success")
          await loadAll()
        } catch (err) {
          window.OmniUI.toast(err.message, "error")
        }
      })
      tdState.appendChild(stateBtn)

      const tdDel = document.createElement("td")
      tdDel.style.textAlign = "right"
      const delBtn = document.createElement("button")
      delBtn.type = "button"
      delBtn.className = "btn btn-danger btn-sm"
      delBtn.textContent = "Eliminar"
      delBtn.addEventListener("click", () => {
        askConfirm(`¿Eliminar la API key "${k.name || k.key}"?`, async () => {
          try {
            await apiFetch(`/api/admin/keys/${encodeURIComponent(k.key)}`, { method: "DELETE" })
            window.OmniUI.toast("API key eliminada", "success")
            await loadAll()
          } catch (err) {
            window.OmniUI.toast(err.message, "error")
          }
        })
      })
      tdDel.appendChild(delBtn)

      tr.append(tdName, tdKey, tdLimit, tdState, tdDel)
      body.appendChild(tr)
    })
  }

  document.getElementById("keySearch").addEventListener("input", renderKeysTable)
  document.getElementById("genAdminKeyBtn").addEventListener("click", () => {
    document.getElementById("keyCustom").value = generateKeySuggestion()
  })

  document.getElementById("requireKeyToggle").addEventListener("change", async (e) => {
    try {
      await apiFetch("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({ requireApikey: e.target.checked }),
      })
      fullSettings.apiSettings.requireApikey = e.target.checked
      window.OmniUI.toast(e.target.checked ? "Validación por API key activada" : "Acceso abierto activado", "success")
      refreshOverview()
    } catch (err) {
      e.target.checked = !e.target.checked
      window.OmniUI.toast(err.message, "error")
    }
  })

  document.getElementById("createKeyForm").addEventListener("submit", async (e) => {
    e.preventDefault()
    const payload = {
      name: document.getElementById("keyName").value.trim(),
      key: document.getElementById("keyCustom").value.trim(),
      category: document.getElementById("keyCategory").value,
      ratelimit: document.getElementById("keyLimit").value,
    }
    try {
      await apiFetch("/api/admin/keys", {
        method: "POST",
        body: JSON.stringify(payload),
      })
      e.target.reset()
      window.OmniUI.toast("API key creada correctamente", "success")
      await loadAll()
    } catch (err) {
      window.OmniUI.toast(err.message, "error")
    }
  })

  // Render Notifications
  function renderNotificationsTable() {
    const body = document.getElementById("notifsTableBody")
    body.innerHTML = ""
    if (!notifications.length) {
      body.innerHTML = '<tr><td colspan="4" class="muted">No hay avisos publicados.</td></tr>'
      return
    }
    notifications.forEach((n) => {
      const tr = document.createElement("tr")
      const tdDate = document.createElement("td")
      tdDate.className = "mono muted"
      tdDate.style.whiteSpace = "nowrap"
      tdDate.textContent = n.date || ""
      const tdTitle = document.createElement("td")
      tdTitle.style.fontWeight = "600"
      tdTitle.textContent = n.title || ""
      const tdMsg = document.createElement("td")
      tdMsg.className = "muted"
      tdMsg.textContent = n.message || ""
      const tdDel = document.createElement("td")
      tdDel.style.textAlign = "right"
      const delBtn = document.createElement("button")
      delBtn.type = "button"
      delBtn.className = "btn btn-danger btn-sm"
      delBtn.textContent = "Eliminar"
      delBtn.addEventListener("click", () => {
        askConfirm(`¿Eliminar el aviso "${n.title}"?`, async () => {
          try {
            await apiFetch(`/api/admin/notifications/${encodeURIComponent(n.id)}`, { method: "DELETE" })
            window.OmniUI.toast("Aviso eliminado", "success")
            await loadAll()
          } catch (err) {
            window.OmniUI.toast(err.message, "error")
          }
        })
      })
      tdDel.appendChild(delBtn)
      tr.append(tdDate, tdTitle, tdMsg, tdDel)
      body.appendChild(tr)
    })
  }

  document.getElementById("createNotifForm").addEventListener("submit", async (e) => {
    e.preventDefault()
    try {
      await apiFetch("/api/admin/notifications", {
        method: "POST",
        body: JSON.stringify({
          title: document.getElementById("notifTitle").value.trim(),
          message: document.getElementById("notifMessage").value.trim(),
        }),
      })
      e.target.reset()
      window.OmniUI.toast("Aviso publicado", "success")
      await loadAll()
    } catch (err) {
      window.OmniUI.toast(err.message, "error")
    }
  })

  // Exports (real server logs & safe config backup)
  document.getElementById("exportLogsJsonBtn").addEventListener("click", () => {
    const logs = overviewData?.recentLogs || []
    downloadFile("omniapi-logs.json", JSON.stringify(logs, null, 2), "application/json")
    window.OmniUI.toast("Logs exportados en JSON", "success")
  })
  document.getElementById("exportLogsCsvBtn").addEventListener("click", () => {
    const logs = overviewData?.recentLogs || []
    const rows = [["timestamp", "method", "path", "status", "durationMs"]]
    logs.forEach((l) => {
      rows.push([
        l.timestamp || "",
        l.method || "",
        `"${String(l.path || "").replace(/"/g, '""')}"`,
        String(l.status ?? ""),
        String(l.durationMs ?? ""),
      ])
    })
    downloadFile("omniapi-logs.csv", rows.map((r) => r.join(",")).join("\n"), "text/csv;charset=utf-8")
    window.OmniUI.toast("Logs exportados en CSV", "success")
  })
  document.getElementById("exportConfigBtn").addEventListener("click", () => {
    if (!fullSettings) return
    const safeBackup = {
      name: fullSettings.name,
      version: fullSettings.version,
      slogan: fullSettings.slogan,
      description: fullSettings.description,
      header: fullSettings.header,
      maintenance: fullSettings.maintenance,
      categories: fullSettings.categories,
    }
    downloadFile("omniapi-config-backup.json", JSON.stringify(safeBackup, null, 2), "application/json")
    window.OmniUI.toast("Respaldo descargado", "success")
  })

  // Auto-refresh 15s toggle
  const autoBtn = document.getElementById("autoRefreshBtn")
  autoBtn.addEventListener("click", () => {
    if (autoRefreshTimer) {
      clearInterval(autoRefreshTimer)
      autoRefreshTimer = null
      autoBtn.classList.remove("active")
      autoBtn.setAttribute("aria-pressed", "false")
      window.OmniUI.toast("Auto-actualización desactivada", "info")
    } else {
      autoRefreshTimer = setInterval(refreshOverview, 15000)
      autoBtn.classList.add("active")
      autoBtn.setAttribute("aria-pressed", "true")
      window.OmniUI.toast("Actualizando cada 15 segundos", "info")
    }
  })

  // Render Settings Form
  function populateSettingsForm() {
    if (!fullSettings) return
    document.getElementById("cfgName").value = fullSettings.name || ""
    document.getElementById("cfgVersion").value = fullSettings.version || ""
    document.getElementById("cfgCreator").value = fullSettings.apiSettings?.creator || ""
    document.getElementById("cfgStatus").value = fullSettings.header?.status || "Operativo"
    document.getElementById("cfgDesc").value = fullSettings.description || ""
    document.getElementById("cfgMaintEnabled").checked = Boolean(fullSettings.maintenance?.enabled)
    document.getElementById("cfgMaintMsg").value = fullSettings.maintenance?.message || ""
  }

  document.getElementById("settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault()
    try {
      const res = await apiFetch("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({
          name: document.getElementById("cfgName").value.trim(),
          version: document.getElementById("cfgVersion").value.trim(),
          creator: document.getElementById("cfgCreator").value.trim(),
          headerStatus: document.getElementById("cfgStatus").value.trim(),
          description: document.getElementById("cfgDesc").value.trim(),
          maintenanceEnabled: document.getElementById("cfgMaintEnabled").checked,
          maintenanceMessage: document.getElementById("cfgMaintMsg").value.trim(),
        }),
      })
      fullSettings = res.settings
      window.OmniUI.toast("Configuración guardada", "success")
      refreshOverview()
    } catch (err) {
      window.OmniUI.toast(err.message, "error")
    }
  })

  document.getElementById("passwordForm").addEventListener("submit", async (e) => {
    e.preventDefault()
    const currentPassword = document.getElementById("pwdCurrent").value
    const newPassword = document.getElementById("pwdNew").value
    const confirmPassword = document.getElementById("pwdConfirm").value

    if (newPassword !== confirmPassword) {
      window.OmniUI.toast("Las contraseñas nuevas no coinciden", "error")
      return
    }
    try {
      await apiFetch("/api/admin/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      e.target.reset()
      window.OmniUI.toast("Contraseña actualizada", "success")
    } catch (err) {
      window.OmniUI.toast(err.message, "error")
    }
  })

  // Logout
  document.getElementById("logoutBtn").addEventListener("click", async () => {
    if (autoRefreshTimer) clearInterval(autoRefreshTimer)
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

  document.getElementById("refreshOverviewBtn").addEventListener("click", () => {
    refreshOverview().then(() => window.OmniUI.toast("Datos actualizados", "info"))
  })

  async function refreshOverview() {
    try {
      overviewData = await apiFetch("/api/admin/overview")
      renderOverview()
    } catch {
      // handled in apiFetch
    }
  }

  async function loadAll() {
    const sessionRes = await fetch("/api/auth/session", { credentials: "same-origin" })
      .then((r) => r.json())
      .catch(() => ({ authenticated: false }))

    if (!sessionRes.authenticated) {
      window.location.href = "/login"
      return
    }
    if (sessionRes.user?.role !== "admin") {
      window.location.href = "/profile"
      return
    }

    const [ovRes, setRes, notifRes] = await Promise.all([
      apiFetch("/api/admin/overview"),
      apiFetch("/api/admin/settings"),
      apiFetch("/api/admin/notifications"),
    ])

    const adminName = sessionRes.user?.name || "Veyrion"
    const nameEl = document.getElementById("adminUserName")
    if (nameEl) nameEl.textContent = adminName
    document.getElementById("adminUserEmail").textContent = sessionRes.user?.email || "Administrador"
    const avatarEl = document.getElementById("adminUserAvatar")
    if (avatarEl) {
      avatarEl.textContent = ""
      if (sessionRes.user?.avatarUrl) {
        const img = document.createElement("img")
        img.src = sessionRes.user.avatarUrl
        img.alt = adminName
        img.onerror = () => {
          avatarEl.textContent = adminName.charAt(0).toUpperCase() || "V"
        }
        avatarEl.appendChild(img)
      } else {
        avatarEl.textContent = adminName.charAt(0).toUpperCase() || "V"
      }
    }
    overviewData = ovRes
    fullSettings = setRes.settings
    notifications = notifRes.notifications || []
    if (window.OmniPalette?.setSettings) window.OmniPalette.setSettings(fullSettings)

    renderOverview()
    renderCategoriesSummary()
    renderEndpointsTable()
    renderKeysTable()
    renderNotificationsTable()
    populateSettingsForm()
  }

  loadAll().catch(() => {})
})()

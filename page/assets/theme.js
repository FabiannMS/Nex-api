(function () {
  const THEME_KEY = "omni_theme"
  const mqDark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null
  const ua = navigator.userAgent || ""
  const isFirefox = /firefox|fxios/i.test(ua)
  const isSafari = /safari/i.test(ua) && !/chrome|crios|chromium|edg|opr|opera/i.test(ua)
  if (!isFirefox && !isSafari) {
    document.documentElement.classList.add("liquid-refract")
  }

  function resolveIsDark(pref) {
    if (pref === "dark") return true
    if (pref === "light") return false
    return mqDark ? mqDark.matches : false
  }

  function iconSvg(mode) {
    if (mode === "system") {
      return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>'
    }
    if (mode === "light") {
      return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
    }
    return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>'
  }

  function applyTheme(pref) {
    const mode = pref === "light" || pref === "dark" || pref === "system" ? pref : "dark"
    const isDark = resolveIsDark(mode)
    document.documentElement.classList.toggle("dark", isDark)
    document.documentElement.dataset.themePref = mode
    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.setAttribute("aria-label", `Tema: ${mode === "system" ? "Sistema" : mode === "light" ? "Claro" : "Oscuro"}`)
      btn.innerHTML = iconSvg(isDark ? "light" : "dark")
    })
    document.querySelectorAll("[data-theme-opt], [data-drawer-theme]").forEach((opt) => {
      const val = opt.dataset.themeOpt || opt.dataset.drawerTheme
      opt.classList.toggle("active", val === mode)
    })
    document.querySelectorAll("[data-set-theme]").forEach((opt) => {
      opt.classList.toggle("active", opt.dataset.setTheme === mode)
    })
  }

  window.OmniTheme = {
    get() {
      return localStorage.getItem(THEME_KEY) || "system"
    },
    set(mode) {
      const safe = mode === "light" || mode === "dark" || mode === "system" ? mode : "system"
      localStorage.setItem(THEME_KEY, safe)
      applyTheme(safe)
    },
  }

  const saved = localStorage.getItem(THEME_KEY) || "system"
  applyTheme(saved)

  if (mqDark && mqDark.addEventListener) {
    mqDark.addEventListener("change", () => {
      if ((localStorage.getItem(THEME_KEY) || "system") === "system") {
        applyTheme("system")
      }
    })
  }

  document.addEventListener("DOMContentLoaded", () => {
    const currentPref = localStorage.getItem(THEME_KEY) || "system"
    applyTheme(currentPref)

    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      if (btn.closest(".theme-menu-wrap")) return
      const wrap = document.createElement("div")
      wrap.className = "theme-menu-wrap"
      btn.parentNode.insertBefore(wrap, btn)
      wrap.appendChild(btn)
      btn.setAttribute("aria-haspopup", "menu")
      btn.setAttribute("aria-expanded", "false")

      const pop = document.createElement("div")
      pop.className = "theme-menu-pop"
      pop.setAttribute("role", "menu")
      const opts = [
        { mode: "system", label: "Sistema" },
        { mode: "light", label: "Claro" },
        { mode: "dark", label: "Oscuro" },
      ]
      opts.forEach((o) => {
        const item = document.createElement("button")
        item.type = "button"
        item.className = `theme-menu-opt${currentPref === o.mode ? " active" : ""}`
        item.dataset.themeOpt = o.mode
        item.setAttribute("role", "menuitem")
        item.innerHTML = `${iconSvg(o.mode)}<span>${o.label}</span>`
        item.addEventListener("click", (e) => {
          e.stopPropagation()
          localStorage.setItem(THEME_KEY, o.mode)
          btn.classList.remove("theme-spin")
          void btn.offsetWidth
          btn.classList.add("theme-spin")
          applyTheme(o.mode)
          wrap.classList.remove("open")
          btn.setAttribute("aria-expanded", "false")
        })
        pop.appendChild(item)
      })
      wrap.appendChild(pop)

      btn.addEventListener("click", (e) => {
        e.stopPropagation()
        const isOpen = wrap.classList.toggle("open")
        btn.setAttribute("aria-expanded", String(isOpen))
      })
      document.addEventListener("click", (e) => {
        if (!wrap.contains(e.target)) {
          wrap.classList.remove("open")
          btn.setAttribute("aria-expanded", "false")
        }
      })
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          wrap.classList.remove("open")
          btn.setAttribute("aria-expanded", "false")
        }
      })
    })

    const topbar = document.querySelector(".topbar")
    if (topbar) {
      const onScroll = () => topbar.classList.toggle("scrolled", window.scrollY > 10)
      onScroll()
      window.addEventListener("scroll", onScroll, { passive: true })
    }

    if (window.OmniUI?.observeReveals) {
      window.OmniUI.observeReveals(document)
    }
  })

  let revealObserver = null
  function ensureRevealObserver() {
    if (revealObserver || typeof IntersectionObserver === "undefined") return revealObserver
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible")
            revealObserver.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.06, rootMargin: "0px 0px -24px 0px" }
    )
    return revealObserver
  }

  window.OmniUI = {
    observeReveals(root = document) {
      const nodes = root.querySelectorAll ? root.querySelectorAll(".reveal:not(.is-visible)") : []
      if (!nodes.length) return
      const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
      const obs = ensureRevealObserver()
      if (reduced || !obs) {
        nodes.forEach((n) => n.classList.add("is-visible"))
        return
      }
      nodes.forEach((n) => obs.observe(n))
    },
    escapeHtml(str) {
      return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
    },
    isSafeUrl(url) {
      if (typeof url !== "string") return false
      try {
        const parsed = new URL(url, window.location.origin)
        return parsed.protocol === "http:" || parsed.protocol === "https:"
      } catch {
        return false
      }
    },
    toast(message, type = "info") {
      let stack = document.getElementById("omniToastStack")
      if (!stack) {
        stack = document.createElement("div")
        stack.id = "omniToastStack"
        stack.className = "toast-stack"
        stack.setAttribute("aria-live", "polite")
        document.body.appendChild(stack)
      }
      const el = document.createElement("div")
      el.className = `toast toast-${type}`
      const msg = document.createElement("span")
      msg.textContent = message
      const closeBtn = document.createElement("button")
      closeBtn.type = "button"
      closeBtn.className = "btn-ghost"
      closeBtn.style.cssText = "border:none;padding:0 4px;font-size:16px;line-height:1;"
      closeBtn.setAttribute("aria-label", "Cerrar")
      closeBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>'
      closeBtn.addEventListener("click", () => el.remove())
      el.appendChild(msg)
      el.appendChild(closeBtn)
      stack.appendChild(el)
      setTimeout(() => {
        el.classList.add("toast-out")
        setTimeout(() => el.remove(), 180)
      }, 3600)
    },
    async copy(text, successMsg = "Copiado al portapapeles") {
      try {
        await navigator.clipboard.writeText(text)
        window.OmniUI.toast(successMsg, "success")
      } catch {
        const ta = document.createElement("textarea")
        ta.value = text
        ta.style.position = "fixed"
        ta.style.opacity = "0"
        document.body.appendChild(ta)
        ta.select()
        document.execCommand("copy")
        ta.remove()
        window.OmniUI.toast(successMsg, "success")
      }
    },
    logoSvg() {
      return '<svg class="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path class="brand-mark-ink" d="M16 3C8.82 3 3 8.82 3 16s5.82 13 13 13c4.64 0 8.71-2.43 11.01-6.09l-4.58-2.65A7.72 7.72 0 0 1 16 23.7c-4.25 0-7.7-3.45-7.7-7.7S11.75 8.3 16 8.3c2.88 0 5.39 1.58 6.72 3.92l4.58-2.65C25.03 5.65 20.82 3 16 3Z"/><rect class="brand-mark-accent" x="19" y="13.2" width="10" height="5.6" rx="2.8"/></svg>'
    },
  }
})()

import axios from "axios"
import { createApiKeyMiddleware } from "../../middleware/apikey.js"

const SEARCH_API_URL = "https://www.searchapi.io/api/v1/search"
const NETWORK_CODES = ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ETIMEDOUT", "ECONNABORTED"]

function redactSecret(text, secret) {
  if (!text || typeof text !== "string") return ""
  return secret ? text.replaceAll(secret, "[redacted]") : text
}

function mapPinItem(item) {
  if (!item || typeof item !== "object") return null

  const image =
    (typeof item.original?.link === "string" && item.original.link) ||
    (typeof item.original === "string" && item.original) ||
    (typeof item.image?.link === "string" && item.image.link) ||
    (typeof item.image === "string" && item.image) ||
    item.images?.orig?.url ||
    item.images?.["736x"]?.url ||
    item.images?.["564x"]?.url ||
    (typeof item.thumbnail === "string" && item.thumbnail) ||
    null

  const thumbnail =
    (typeof item.thumbnail === "string" && item.thumbnail) ||
    (typeof item.thumbnail?.link === "string" && item.thumbnail.link) ||
    image

  const author =
    typeof item.author === "string"
      ? item.author
      : item.pinner?.username ||
        item.pinner?.full_name ||
        item.pinner?.name ||
        item.creator?.username ||
        item.source_name ||
        null

  const rawId = item.id ?? item.position ?? null
  const link =
    item.link ||
    item.pin_url ||
    item.url ||
    item.source ||
    (rawId && /^\d+$/.test(String(rawId)) ? `https://www.pinterest.com/pin/${rawId}/` : null) ||
    item.board?.link ||
    item.pinner?.link ||
    null

  return {
    id: rawId,
    title: item.title || item.description || item.alt_text || "",
    description: item.description || item.alt_text || "",
    image,
    thumbnail,
    link,
    author,
  }
}

export default (app) => {
  app.get("/search/pinterest", createApiKeyMiddleware(), async (req, res) => {
    const rawQuery =
      typeof req.query.q === "string" && req.query.q.trim()
        ? req.query.q
        : typeof req.query.query === "string"
          ? req.query.query
          : ""
    const q = rawQuery.trim()

    if (!q) {
      return res.status(400).json({
        status: false,
        message: "Query parameter 'q' is required",
      })
    }

    const parsedLimit = Number.parseInt(String(req.query.limit ?? ""), 10)
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 1), 50)
      : 20

    const apiKey =
      typeof process.env.SEARCHAPI_KEY === "string"
        ? process.env.SEARCHAPI_KEY.trim()
        : ""

    if (!apiKey) {
      return res.status(503).json({
        status: false,
        message: "Pinterest search service is not configured",
      })
    }

    try {
      const { data } = await axios.get(SEARCH_API_URL, {
        params: {
          engine: "pinterest_search",
          q,
          api_key: apiKey,
        },
        timeout: 12000,
      })

      const rawList =
        (Array.isArray(data?.pins) && data.pins) ||
        (Array.isArray(data?.images) && data.images) ||
        (Array.isArray(data?.results) && data.results) ||
        (Array.isArray(data?.organic_results) && data.organic_results) ||
        []

      const items = rawList.map(mapPinItem).filter(Boolean).slice(0, limit)

      return res.status(200).json({
        status: true,
        result: {
          query: q,
          count: items.length,
          items,
        },
      })
    } catch (error) {
      const isUnavailable = NETWORK_CODES.includes(error?.code)
      const upstreamStatus = error?.response?.status
      const upstreamMessage =
        typeof error?.response?.data?.error === "string"
          ? error.response.data.error
          : typeof error?.response?.data?.message === "string"
            ? error.response.data.message
            : ""

      const status = isUnavailable ? 503 : upstreamStatus >= 400 ? 502 : 500
      const rawMessage = isUnavailable
        ? "SearchApi.io upstream service is currently unreachable"
        : upstreamMessage || "Failed to fetch Pinterest search results"

      return res.status(status).json({
        status: false,
        message: redactSecret(rawMessage, apiKey),
      })
    }
  })
}

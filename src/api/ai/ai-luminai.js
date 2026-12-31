import axios from "axios"
import { createApiKeyMiddleware } from "../../middleware/apikey.js"

export default (app) => {
  async function fetchContent(content) {
    const response = await axios.post(
      "https://luminai.my.id/",
      { content },
      { timeout: 10000 }
    )
    return response.data
  }
  app.get("/ai/luminai", createApiKeyMiddleware(), async (req, res) => {
    try {
      const text = typeof req.query.text === "string" ? req.query.text.trim() : ""
      if (!text) {
        return res.status(400).json({ status: false, error: "Text is required" })
      }
      const data = await fetchContent(text)
      res.status(200).json({
        status: true,
        result: data?.result ?? data,
      })
    } catch (error) {
      const networkCodes = ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ETIMEDOUT", "ECONNABORTED"]
      const isUnavailable = networkCodes.includes(error?.code)
      const status = isUnavailable ? 503 : error?.response?.status >= 400 ? 502 : 500
      const message = isUnavailable
        ? "LuminAI upstream service is currently unreachable"
        : error?.message || "Failed to fetch response from LuminAI"
      res.status(status).json({ status: false, error: message })
    }
  })
}

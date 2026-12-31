import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import dotenv from "dotenv"
import { GoogleGenAI } from "@google/genai"
import { createApiKeyMiddleware } from "../../middleware/apikey.js"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ENV_PATH = path.resolve(__dirname, "..", "..", "..", ".env")

const DEFAULT_MODEL = "gemini-helium"
const NETWORK_CODES = ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ETIMEDOUT", "ECONNABORTED"]

function redactSecret(text, secret) {
  if (!text || typeof text !== "string") return ""
  return secret ? text.replaceAll(secret, "[redacted]") : text
}

function resolveGeminiApiKey() {
  try {
    if (fs.existsSync(ENV_PATH)) {
      const parsed = dotenv.parse(fs.readFileSync(ENV_PATH, "utf-8"))
      if (typeof parsed.GEMINI_API_KEY === "string" && parsed.GEMINI_API_KEY.trim()) {
        return parsed.GEMINI_API_KEY.trim()
      }
    }
  } catch {
    // Fallback to process.env below
  }
  return typeof process.env.GEMINI_API_KEY === "string" ? process.env.GEMINI_API_KEY.trim() : ""
}

let cachedClient = null
let cachedKey = ""

function getGeminiClient() {
  const apiKey = resolveGeminiApiKey()
  if (!apiKey) return { client: null, apiKey: "" }
  if (cachedClient && cachedKey === apiKey) {
    return { client: cachedClient, apiKey }
  }
  cachedKey = apiKey
  cachedClient = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  })
  return { client: cachedClient, apiKey }
}

async function generateWithRetry(ai, payload, attempts = 2) {
  let lastError
  for (let i = 0; i < attempts; i++) {
    try {
      return await ai.interactions.create(payload)
    } catch (err) {
      lastError = err
      const code = Number(err?.status || err?.statusCode || 0)
      const isTransient = code === 503 || code === 500 || code === 502 || NETWORK_CODES.includes(err?.code)
      if (!isTransient || i === attempts - 1) throw err
      await new Promise((r) => setTimeout(r, 350 * Math.pow(2, i)))
    }
  }
  throw lastError
}

export default (app) => {
  app.get("/ai/gemini", createApiKeyMiddleware(), async (req, res) => {
    const rawText =
      typeof req.query.text === "string" && req.query.text.trim()
        ? req.query.text
        : typeof req.query.prompt === "string"
          ? req.query.prompt
          : ""
    const text = rawText.trim()

    if (!text) {
      return res.status(400).json({
        status: false,
        message: "El parámetro 'text' es obligatorio.",
      })
    }

    const systemInstruction =
      typeof req.query.system === "string" && req.query.system.trim()
        ? req.query.system.trim().slice(0, 2000)
        : ""

    const { client, apiKey } = getGeminiClient()
    if (!client) {
      return res.status(503).json({
        status: false,
        message: "El servicio de Gemini no está configurado en el servidor.",
      })
    }

    try {
      const interaction = await generateWithRetry(client, {
        model: DEFAULT_MODEL,
        input: text,
        store: false,
        ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
      })

      const output = (interaction?.output_text ?? "").trim()

      return res.status(200).json({
        status: true,
        result: {
          model: DEFAULT_MODEL,
          prompt: text,
          response: output,
        },
      })
    } catch (error) {
      const rawMsg = redactSecret(String(error?.message || "No se pudo obtener respuesta de Gemini."), apiKey)
      const httpCode = Number(error?.status || error?.statusCode || 0)
      const isNetwork = NETWORK_CODES.includes(error?.code)

      if (isNetwork) {
        return res.status(503).json({
          status: false,
          message: "No se pudo conectar con el servicio de Google Gemini.",
        })
      }
      if (httpCode === 429 || /RESOURCE_EXHAUSTED|quota/i.test(rawMsg)) {
        return res.status(429).json({
          status: false,
          message: "Límite de cuota alcanzado en la clave de Gemini.",
        })
      }
      if (httpCode === 401 || httpCode === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)) {
        return res.status(502).json({
          status: false,
          message: "La clave de Google Gemini configurada no es válida o no tiene permisos.",
        })
      }
      return res.status(httpCode >= 400 && httpCode < 600 ? httpCode : 500).json({
        status: false,
        message: rawMsg,
      })
    }
  })
}

import { stores } from "../data/stores"
import { STORE_LOGO_FILES } from "../data/storeLogoFiles"

// Small (384px WebP, ~25 KB) team logos hosted by daytadna.com. The original
// 2000px PNGs are 2–6 MB each and made logos crawl in half-loaded.
const LOGO_BASE = "https://www.daytadna.com/storelogos/384/"

export const FALLBACK_STORE_LOGO = `${LOGO_BASE}Fallback.webp`

const normalize = (value?: string | number | null) =>
  String(value ?? "").trim().padStart(4, "0")

export function storeLogoUrl(storeNumber?: string | number | null) {
  const key = normalize(storeNumber)
  const name = stores.find((store) => normalize(store.storeNumber) === key)?.name
  return name && STORE_LOGO_FILES.has(name)
    ? `${LOGO_BASE}${encodeURIComponent(name)}.webp`
    : FALLBACK_STORE_LOGO
}

let started = false

/** Warm the cache with every team logo once the entry screen has painted. */
export function preloadStoreLogos() {
  if (started || typeof window === "undefined") return
  started = true

  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string }
  }).connection
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "")) return

  const urls = Array.from(
    new Set([FALLBACK_STORE_LOGO, ...stores.map((store) => storeLogoUrl(store.storeNumber))])
  )

  let next = 0
  const loadNext = () => {
    const url = urls[next++]
    if (!url) return
    const image = new Image()
    image.decoding = "async"
    image.onload = image.onerror = loadNext
    image.src = url
  }
  const start = () => {
    for (let lane = 0; lane < 4; lane += 1) loadNext()
  }

  const idle = (window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
  }).requestIdleCallback
  const afterLoad = () => (idle ? idle(start, { timeout: 1500 }) : window.setTimeout(start, 300))

  if (document.readyState === "complete") afterLoad()
  else window.addEventListener("load", afterLoad, { once: true })
}

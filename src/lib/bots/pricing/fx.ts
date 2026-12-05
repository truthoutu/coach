const ECB_API_URL = "https://api.exchangerate.host/latest?base=USD&symbols=EUR";
const FALLBACK_EUR_RATE = 0.92;

let cachedRate: number | null = null;
let cacheExpiry = 0;
const CACHE_DURATION_MS = 60 * 60 * 1000; // 1 hour

export async function fetchEurRate(): Promise<number> {
  const now = Date.now();

  if (cachedRate && now < cacheExpiry) {
    return cachedRate;
  }

  const envRate = process.env.BOT_EUR_RATE;
  if (envRate) {
    const rate = parseFloat(envRate);
    if (!isNaN(rate) && rate > 0) {
      cachedRate = rate;
      cacheExpiry = now + CACHE_DURATION_MS;
      return rate;
    }
  }

  try {
    const response = await fetch(ECB_API_URL, { headers: { "user-agent": "Coach-Pricing-Bot/1.0" } });
    if (response.ok) {
      const data = await response.json();
      if (data.rates?.EUR) {
        const rate = Number(data.rates.EUR);
        cachedRate = rate;
        cacheExpiry = now + CACHE_DURATION_MS;
        return rate;
      }
    }
  } catch (error) {
    console.warn("[PricingBot] Failed to fetch EUR rate from ECB API:", error);
  }

  cachedRate = FALLBACK_EUR_RATE;
  cacheExpiry = now + CACHE_DURATION_MS;
  console.warn(`[PricingBot] Using fallback EUR rate: ${FALLBACK_EUR_RATE}`);
  return FALLBACK_EUR_RATE;
}

export function clearEurRateCache(): void {
  cachedRate = null;
  cacheExpiry = 0;
}
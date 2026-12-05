import { BitcoinVerificationResult, BITCOIN_CONFIRMATIONS_REQUIRED, BITCOIN_AMOUNT_TOLERANCE, BITCOIN_TIME_WINDOW_HOURS } from "./types";

const MEMPOOL_API_BASE = "https://mempool.space/api";
const COINGECKO_API = "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd";

export async function getBtcUsdRate(): Promise<number> {
  const envRate = process.env.BTC_USD_RATE;
  if (envRate) {
    const rate = parseFloat(envRate);
    if (!isNaN(rate) && rate > 0) return rate;
  }

  try {
    const response = await fetch(COINGECKO_API, { headers: { "user-agent": "Coach-OrderOps-Bot/1.0" } });
    if (response.ok) {
      const data = await response.json();
      if (data.bitcoin?.usd) return data.bitcoin.usd;
    }
  } catch (error) {
    console.warn("[OrderOpsBot] Failed to fetch BTC/USD rate:", error);
  }

  return 100000;
}

function satoshisToBtc(satoshis: number): number {
  return satoshis / 100000000;
}

function usdToSatoshis(usd: number, btcUsdRate: number): number {
  return Math.round((usd / btcUsdRate) * 100000000);
}

export async function verifyBitcoinPayment(
  address: string,
  expectedAmountUsd: number,
  orderCreatedAt: Date
): Promise<BitcoinVerificationResult> {
  const btcUsdRate = await getBtcUsdRate();
  const expectedSats = usdToSatoshis(expectedAmountUsd, btcUsdRate);
  const minSats = Math.floor(expectedSats * (1 - BITCOIN_AMOUNT_TOLERANCE));
  const maxSats = Math.ceil(expectedSats * (1 + BITCOIN_AMOUNT_TOLERANCE));

  const timeWindowStart = orderCreatedAt.getTime() - BITCOIN_TIME_WINDOW_HOURS * 60 * 60 * 1000;
  const timeWindowEnd = orderCreatedAt.getTime() + BITCOIN_TIME_WINDOW_HOURS * 60 * 60 * 1000;

  try {
    const response = await fetch(`${MEMPOOL_API_BASE}/address/${address}/txs`, {
      headers: { "user-agent": "Coach-OrderOps-Bot/1.0" },
    });

    if (!response.ok) {
      return { verified: false, error: `Mempool API returned ${response.status}` };
    }

    const transactions = await response.json();

    for (const tx of transactions) {
      const txTime = tx.status?.block_time * 1000 || Date.now();
      if (txTime < timeWindowStart || txTime > timeWindowEnd) continue;

      for (const output of tx.vout || []) {
        if (output.scriptpubkey_address === address) {
          const receivedSats = output.value;
          if (receivedSats >= minSats && receivedSats <= maxSats) {
            const confirmations = tx.status?.confirmations || 0;
            if (confirmations >= BITCOIN_CONFIRMATIONS_REQUIRED) {
              return {
                verified: true,
                txId: tx.txid,
                confirmations,
                amountReceived: satoshisToBtc(receivedSats) * btcUsdRate,
              };
            }
          }
        }
      }
    }

    return { verified: false, error: "No matching transaction found" };
  } catch (error) {
    return { verified: false, error: error instanceof Error ? error.message : String(error) };
  }
}
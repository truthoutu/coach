/**
 * IndexNow key location.
 *
 * IndexNow (Bing, Yandex, Seznam, Naver) requires the key to be readable at a
 * URL on the same host. Serving it from a route means nobody has to remember to
 * drop a `public/<key>.txt` file in the repo — set `INDEXNOW_KEY` and this
 * answers. The workers point `keyLocation` here.
 */
export const dynamic = "force-dynamic";

/**
 * IndexNow keys are public by design — every engine fetches this URL to verify
 * the key. A stable default keeps submission working even when an environment
 * variable was never set; `INDEXNOW_KEY` overrides it when provided.
 */
const DEFAULT_INDEXNOW_KEY = "c5d8802e99460bb8397863e40d743eb6";

export async function GET() {
  const key = process.env.INDEXNOW_KEY?.trim() || DEFAULT_INDEXNOW_KEY;
  return new Response(key, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=86400",
    },
  });
}

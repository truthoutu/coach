/**
 * IndexNow key location.
 *
 * IndexNow (Bing, Yandex, Seznam, Naver) requires the key to be readable at a
 * URL on the same host. Serving it from a route means nobody has to remember to
 * drop a `public/<key>.txt` file in the repo — set `INDEXNOW_KEY` and this
 * answers. The workers point `keyLocation` here.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const key = process.env.INDEXNOW_KEY ?? "";
  if (!key) {
    return new Response("INDEXNOW_KEY is not configured\n", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(key, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=86400",
    },
  });
}

import { env } from "./env.js";

export type Copy = {
  title: string;
  metaTitle: string;
  metaDesc: string;
  description: string;
  alt: string;
};

/** Deterministic fallback — used when no LLM key is set, or the call fails. */
export function fallbackCopy(input: {
  name: string;
  price: number;
  color: string;
  category: string;
}): Copy {
  const price = input.price.toFixed(0);
  return {
    title: input.name,
    metaTitle: `${input.name} in ${input.color} | World Coach`.slice(0, 62),
    metaDesc: `Shop the ${input.name} in ${input.color}. Authentic Coach ${input.category}, tracked worldwide shipping, ${price} USD.`.slice(
      0,
      158,
    ),
    description: `The ${input.name} in ${input.color}. Coach silhouette with signature hardware and a detachable strap. Holds a phone, card case and keys with room to spare. Ships tracked worldwide within 48 hours of payment.`,
    alt: `${input.name} in ${input.color} — Coach ${input.category}`,
  };
}

/**
 * Rewrite a listing for our own store.
 *
 * Not a paraphraser: Coach's copy is trademarked marketing text and Google
 * discounts duplicated PDPs. The prompt asks for concrete, non-hyped copy, and
 * the output is length-clamped because meta tags have hard limits.
 */
export async function writeCopy(input: {
  name: string;
  price: number;
  color: string;
  category: string;
  sourceDescription?: string;
}): Promise<Copy> {
  const fallback = fallbackCopy(input);
  if (!env.llmKey || !env.llmBase) return fallback;

  const prompt = `Write a product listing for an independent reseller store. Do not copy marketing language. Be concrete.

Return STRICT JSON only, keys: title, metaTitle (max 60 chars), metaDesc (max 155 chars), description (60-90 words, factual, no hype, mention material/size/what fits), alt (one literal sentence).

Product: ${input.name}
Colour: ${input.color}
Category: ${input.category}
Price USD: ${input.price}
Source notes: ${input.sourceDescription?.slice(0, 600) ?? "none"}`;

  try {
    const response = await fetch(`${env.llmBase}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${env.llmKey}` },
      body: JSON.stringify({
        model: env.llmModel,
        temperature: 0.4,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!response.ok) throw new Error(`llm ${response.status}`);

    const payload = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = payload.choices?.[0]?.message?.content ?? "";
    const json = raw.match(/\{[\s\S]*\}/);
    if (!json) throw new Error("no json in completion");

    const parsed = JSON.parse(json[0]) as Partial<Copy>;
    return {
      title: (parsed.title || fallback.title).slice(0, 120),
      metaTitle: (parsed.metaTitle || fallback.metaTitle).slice(0, 62),
      metaDesc: (parsed.metaDesc || fallback.metaDesc).slice(0, 158),
      description: parsed.description || fallback.description,
      alt: parsed.alt || fallback.alt,
    };
  } catch (error) {
    console.error("llm fallback:", (error as Error).message);
    return fallback;
  }
}

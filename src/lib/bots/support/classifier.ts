import { SupportTicket, ClassifiedTicket, TicketIntent, TicketPriority, TicketSentiment, ExtractedEntities } from "./types";

const INTENT_KEYWORDS: Record<TicketIntent, string[]> = {
  ORDER_STATUS: ["where is my order", "order status", "track my order", "when will it arrive", "shipping status", "delivery status", "order #", "order number"],
  SHIPPING_INQUIRY: ["shipping cost", "shipping to", "international shipping", "delivery time", "shipping method", "expedited", "overnight", "ship to"],
  RETURN_REQUEST: ["return", "refund", "exchange", "send back", "return policy", "money back", "wrong size", "damaged", "defective", "not what i ordered"],
  PRODUCT_QUESTION: ["product", "size chart", "material", "color", "in stock", "availability", "restock", "features", "specifications", "dimensions", "care instructions"],
  PAYMENT_ISSUE: ["payment", "charge", "billing", "card declined", "payment failed", "refund status", "double charged", "unauthorized", "paypal", "bitcoin", "zelle", "chime"],
  COUPON_DISCOUNT: ["coupon", "discount", "promo code", "sale", "offer", "voucher", "gift card", "loyalty", "rewards", "student discount"],
  ACCOUNT_HELP: ["account", "login", "password", "reset", "sign in", "register", "profile", "email change", "address book", "wishlist"],
  GENERAL_INQUIRY: ["question", "inquiry", "information", "help", "contact", "hours", "location", "store", "wholesale", "partnership"],
  COMPLAINT: ["disappointed", "unhappy", "terrible", "worst", "awful", "horrible", "complaint", "angry", "frustrated", "unacceptable", "poor quality", "bad experience"],
  COMPLIMENT: ["love", "amazing", "great", "excellent", "wonderful", "fantastic", "thank you", "happy", "satisfied", "best", "perfect", "recommend"],
  SPAM: ["viagra", "casino", "lottery", "winner", "congratulations", "click here", "buy now", "limited offer", "act now", "make money", "work from home"],
  UNKNOWN: [],
};

const PRIORITY_KEYWORDS: Record<TicketPriority, string[]> = {
  urgent: ["urgent", "emergency", "asap", "immediately", "critical", "legal", "lawyer", "sue", "lawsuit"],
  high: ["angry", "furious", "dispute", "chargeback", "fraud", "scam", "stolen", "never received", "lost package"],
  normal: [],
  low: ["feedback", "suggestion", "idea", "compliment", "thank you"],
};

const SENTIMENT_KEYWORDS: Record<TicketSentiment, string[]> = {
  positive: ["love", "great", "excellent", "amazing", "wonderful", "fantastic", "happy", "satisfied", "perfect", "best", "thank you", "appreciate"],
  negative: ["disappointed", "unhappy", "terrible", "worst", "awful", "horrible", "angry", "frustrated", "unacceptable", "poor", "bad", "hate", "angry", "upset"],
  neutral: [],
};

function extractEntities(text: string): ExtractedEntities {
  const orderNumberRegex = /(?:order|#)[:\s]*([A-Z0-9]{6,12})/gi;
  const skuRegex = /(?:sku|item)[:\s]*([A-Z0-9\-]{5,20})/gi;
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const phoneRegex = /(?:\+?1[-.\s]?)?\(?[0-9]{3}\)?[-.\s]?[0-9]{3}[-.\s]?[0-9]{4}/g;
  const dateRegex = /\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/g;
  const amountRegex = /\$\d+(?:\.\d{2})?/g;
  const trackingRegex = /\b(?:1Z|94|93|92|91|90|82|78|77|76|75|74|73|72|71|70|69|68|67|66|65|64|63|62|61|60|59|58|57|56|55|54|53|52|51|50|49|48|47|46|45|44|43|42|41|40|39|38|37|36|35|34|33|32|31|30|29|28|27|26|25|24|23|22|21|20|19|18|17|16|15|14|13|12|11|10|09|08|07|06|05|04|03|02|01)[A-Z0-9]{10,20}\b/g;

  const extractMatches = (regex: RegExp) => {
    const matches = text.match(regex);
    return matches ? [...new Set(matches.map(m => m.trim()))] : [];
  };

  return {
    orderNumbers: extractMatches(orderNumberRegex).map(m => m.replace(/^(?:order|#)[:\s]*/i, '')),
    productSkus: extractMatches(skuRegex).map(m => m.replace(/^(?:sku|item)[:\s]*/i, '')),
    emailAddresses: extractMatches(emailRegex),
    phoneNumbers: extractMatches(phoneRegex),
    dates: extractMatches(dateRegex),
    amounts: extractMatches(amountRegex),
    trackingNumbers: extractMatches(trackingRegex),
  };
}

function classifyIntent(text: string): { intent: TicketIntent; confidence: number } {
  const lowerText = text.toLowerCase();
  let bestIntent: TicketIntent = "UNKNOWN";
  let bestScore = 0;

  for (const [intent, keywords] of Object.entries(INTENT_KEYWORDS)) {
    let score = 0;
    for (const keyword of keywords) {
      if (lowerText.includes(keyword.toLowerCase())) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIntent = intent as TicketIntent;
    }
  }

  const confidence = Math.min(bestScore / 3, 1);
  return { intent: bestIntent, confidence };
}

function classifyPriority(text: string, intent: TicketIntent): TicketPriority {
  const lowerText = text.toLowerCase();

  for (const [priority, keywords] of Object.entries(PRIORITY_KEYWORDS)) {
    for (const keyword of keywords) {
      if (lowerText.includes(keyword.toLowerCase())) {
        return priority as TicketPriority;
      }
    }
  }

  if (["RETURN_REQUEST", "PAYMENT_ISSUE", "COMPLAINT"].includes(intent)) {
    return "high";
  }
  if (["ORDER_STATUS", "SHIPPING_INQUIRY"].includes(intent)) {
    return "normal";
  }
  return "low";
}

function classifySentiment(text: string): TicketSentiment {
  const lowerText = text.toLowerCase();
  let positiveScore = 0;
  let negativeScore = 0;

  for (const keyword of SENTIMENT_KEYWORDS.positive) {
    if (lowerText.includes(keyword)) positiveScore++;
  }
  for (const keyword of SENTIMENT_KEYWORDS.negative) {
    if (lowerText.includes(keyword)) negativeScore++;
  }

  if (positiveScore > negativeScore) return "positive";
  if (negativeScore > positiveScore) return "negative";
  return "neutral";
}

export async function classifyTicket(ticket: SupportTicket): Promise<ClassifiedTicket> {
  const fullText = `${ticket.subject} ${ticket.body}`;
  const entities = extractEntities(fullText);
  const { intent, confidence } = classifyIntent(fullText);
  const priority = classifyPriority(fullText, intent);
  const sentiment = classifySentiment(fullText);

  return {
    ...ticket,
    intent,
    confidence,
    priority,
    sentiment,
    entities,
  };
}
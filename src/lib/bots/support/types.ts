import { PrismaClient } from "@prisma/client";

export type TicketIntent =
  | "ORDER_STATUS"
  | "SHIPPING_INQUIRY"
  | "RETURN_REQUEST"
  | "PRODUCT_QUESTION"
  | "PAYMENT_ISSUE"
  | "COUPON_DISCOUNT"
  | "ACCOUNT_HELP"
  | "GENERAL_INQUIRY"
  | "COMPLAINT"
  | "COMPLIMENT"
  | "SPAM"
  | "UNKNOWN";

export type TicketPriority = "low" | "normal" | "high" | "urgent";

export type TicketSentiment = "positive" | "neutral" | "negative";

export interface SupportTicket {
  id: string;
  email: string;
  subject: string;
  body: string;
  receivedAt: Date;
  threadId?: string;
  inReplyTo?: string;
}

export interface ClassifiedTicket extends SupportTicket {
  intent: TicketIntent;
  confidence: number;
  priority: TicketPriority;
  sentiment: TicketSentiment;
  entities: ExtractedEntities;
}

export interface ExtractedEntities {
  orderNumbers: string[];
  productSkus: string[];
  emailAddresses: string[];
  phoneNumbers: string[];
  dates: string[];
  amounts: string[];
  trackingNumbers: string[];
}

export interface OrderContext {
  order: {
    id: string;
    number: string;
    status: string;
    total: number;
    currency: string;
    paymentMethod: string;
    createdAt: Date;
    shippingAddress?: string;
    trackingNumber?: string;
    carrier?: string;
    estimatedDelivery?: Date;
  } | null;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    sku: string;
    quantity: number;
    price: number;
  }>;
  customer: {
    id: string;
    email: string;
    name: string;
    orderCount: number;
    totalSpent: number;
  };
}

export interface SuggestedResponse {
  template: string;
  variables: Record<string, string>;
  confidence: number;
  requiresHumanReview: boolean;
}

export interface EscalationDecision {
  shouldEscalate: boolean;
  reason: string;
  suggestedAssignee?: string;
  tags: string[];
}

export interface SupportBotOptions {
  dryRun?: boolean;
  maxTickets?: number;
  since?: Date;
}

export interface SupportBotResult {
  ticketsProcessed: number;
  autoResolved: number;
  escalated: number;
  responsesGenerated: number;
  errors: string[];
  dryRun: boolean;
}

export interface SupportBotDeps {
  prisma: PrismaClient;
  classifyTicket: (ticket: SupportTicket) => Promise<ClassifiedTicket>;
  resolveOrderContext: (email: string, orderNumbers: string[]) => Promise<OrderContext>;
  generateResponse: (ticket: ClassifiedTicket, context: OrderContext) => Promise<SuggestedResponse>;
  decideEscalation: (ticket: ClassifiedTicket, context: OrderContext) => Promise<EscalationDecision>;
  sendResponse: (ticketId: string, response: SuggestedResponse) => Promise<void>;
  createEscalation: (ticket: ClassifiedTicket, decision: EscalationDecision) => Promise<void>;
}
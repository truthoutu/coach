export interface OrderOpsBotOptions {
  dryRun?: boolean;
  staleHours?: number;
}

export interface OrderOpsBotResult {
  staleOrdersChecked: number;
  remindersSent: number;
  bitcoinVerified: number;
  zelleChimePrompted: number;
  autoCancelled: number;
  errors: string[];
  dryRun: boolean;
}

export interface StaleOrder {
  id: string;
  number: string;
  email: string;
  customerName: string;
  total: number;
  currency: string;
  paymentMethod: "BITCOIN" | "ZELLE" | "CHIME";
  createdAt: Date;
  hoursSinceCreated: number;
  bitcoinAddress?: string;
  btcAmountExpected?: number;
}

export interface BitcoinVerificationResult {
  verified: boolean;
  txId?: string;
  confirmations?: number;
  amountReceived?: number;
  error?: string;
}

export const STALE_THRESHOLDS = {
  REMINDER_1: 2,
  REMINDER_2: 24,
  REMINDER_3: 48,
  AUTO_CANCEL: 72,
};

export const BITCOIN_CONFIRMATIONS_REQUIRED = 1;
export const BITCOIN_AMOUNT_TOLERANCE = 0.01;
export const BITCOIN_TIME_WINDOW_HOURS = 2;
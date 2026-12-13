/**
 * Topic routing rules, kept free of database and FCM imports so they can be
 * reasoned about — and tested — on their own.
 *
 * Both rules here were the source of real bugs:
 *
 *   1. `admin-*` topics had no legitimate subscribers, so the only rows that
 *      could ever match them were the ones matched by the "no topics" default.
 *      Every new-order alert (customer name, amount, method) went to every
 *      opted-in shopper.
 *   2. An empty `topics` array meant both "never chose" and "chose nothing", so
 *      unchecking the last preference widened the subscription instead of
 *      ending it.
 */

/**
 * Topics only staff devices may ever receive.
 *
 * The receive-all default is a sane default for a shopper and a catastrophic
 * one for an operator: a new-order alert carries the customer's name, order
 * number and amount. Anything under this prefix is therefore opt-in only, with
 * no default audience at all.
 */
const PRIVILEGED_TOPIC_PREFIX = "admin-";

/** Every topic the admin console reports reach for. */
export const KNOWN_ANNOUNCEMENT_TOPICS = ["orders", "drops", "editorial", "admin-orders"] as const;

/** True when a topic must never be delivered via the receive-all default. */
export function isPrivilegedTopic(topic: string): boolean {
  return topic.trim().toLowerCase().startsWith(PRIVILEGED_TOPIC_PREFIX);
}

/** The shape the routing decision needs; matches `PushInstallation`. */
export interface AudienceRow {
  topics: string[];
  allTopics: boolean;
}

/**
 * Whether one installation should receive a broadcast for `topic`.
 *
 * `topic` undefined means an untargeted broadcast, which is intentionally
 * everyone — that path is only reachable from the admin console, behind auth.
 */
export function receivesBroadcast(row: AudienceRow, topic?: string): boolean {
  if (!topic) return true;
  const wanted = topic.trim().toLowerCase();
  if (row.topics.includes(wanted)) return true;
  return !isPrivilegedTopic(wanted) && row.allTopics;
}

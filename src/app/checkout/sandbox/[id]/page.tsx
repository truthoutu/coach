import { notFound } from "next/navigation";
import { formatPrice } from "@/lib/money";
import { getSandboxSession } from "@/lib/payments/sandbox";
import SandboxActions from "./SandboxActions";

/**
 * Local hosted-payment page used only by the development sandbox.
 *
 * It deliberately looks like a provider's hosted checkout (centred card, amount,
 * pay/decline) so the redirect-to-hosted flow can be exercised end to end. When
 * a real provider is connected, or the sandbox is disabled, this returns 404 —
 * a shopper can never reach it through a live Stripe session.
 */
export default async function SandboxPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = getSandboxSession(id);

  if (!session) notFound();
  if (session.status !== "open") {
    // Already resolved: send the shopper straight to the confirmation screen,
    // which performs its own verification through the public API.
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-6 text-ink">
        <div className="w-full max-w-sm border border-hairline bg-white p-8 text-center">
          <h1 className="headline-serif text-2xl">Payment finalised</h1>
          <p className="mt-3 text-[13px] text-muted">
            Order {session.orderNumber} · {formatPrice(session.amountTotal / 100, session.currency)}
          </p>
          <a
            href={`/checkout/confirmed?provider=sandbox&session_id=${session.id}`}
            className="btn-primary mt-6 w-full"
          >
            Continue
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-6 text-ink">
      <div className="w-full max-w-sm border border-hairline bg-white p-8">
        <p className="text-label text-muted">Secure payment · Sandbox</p>
        <h1 className="headline-serif mt-3 text-3xl">
          {formatPrice(session.amountTotal / 100, session.currency)}
        </h1>
        <p className="mt-2 text-[13px] text-muted">
          Order {session.orderNumber}
          <span className="mx-2 text-hairline" aria-hidden="true">
            |
          </span>
          {session.email}
        </p>

        <p className="mt-6 border-t border-hairline pt-5 text-[12px] leading-relaxed text-muted">
          This is a local test sandbox. No card details are collected — choose
          <strong className="text-ink"> Pay</strong> to simulate an approved
          payment, or <strong className="text-ink"> Decline</strong> to simulate
          a cancellation.
        </p>

        <SandboxActions sessionId={session.id} />
      </div>
    </div>
  );
}

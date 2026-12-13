import { Icon } from "@/components/m3/icon";

interface Payment {
  id: string;
  amount: number;
  currency: string;
  status: string;
  paymentMethod: string | null;
  paidAt: string | null;
  createdAt: string;
}

interface Invoice {
  id: string;
  invoiceNumber: string;
  amount: number;
  tier: string;
  pdfPath: string | null;
  createdAt: string;
}

interface PaymentHistoryProps {
  payments: Payment[];
  invoices: Invoice[];
}

type StatusStyle = {
  icon: string;
  colorClass: string;
  label: string;
};

const STATUS_STYLES: Record<string, StatusStyle> = {
  completed: {
    icon: "check_circle",
    colorClass: "text-[var(--md-sys-color-primary)]",
    label: "Completed",
  },
  failed: {
    icon: "cancel",
    colorClass: "text-[var(--md-sys-color-error)]",
    label: "Failed",
  },
  refunded: {
    icon: "currency_exchange",
    colorClass: "text-[var(--md-sys-color-tertiary)]",
    label: "Refunded",
  },
};

function getStatusStyle(status: string): StatusStyle {
  return STATUS_STYLES[status] ?? {
    icon: "info",
    colorClass: "text-[var(--md-sys-color-on-surface-variant)]",
    label: status,
  };
}

/** Build a date-key (YYYY-MM-DD) from an ISO timestamp. */
function dateKey(iso: string): string {
  return iso.slice(0, 10);
}

export function PaymentHistory({ payments, invoices }: PaymentHistoryProps) {
  if (payments.length === 0) return null;

  // Index invoices by their createdAt date key for proximity matching.
  const invoiceByDate = new Map<string, Invoice>();
  for (const inv of invoices) {
    invoiceByDate.set(dateKey(inv.createdAt), inv);
  }

  return (
    <section aria-labelledby="payment-history-heading">
      <h2
        id="payment-history-heading"
        className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
      >
        Payment history
      </h2>

      <div className="rounded-[12px] border border-[var(--md-sys-color-outline-variant)] overflow-hidden">
        <table className="w-full text-[14px] text-[var(--md-sys-color-on-surface)]">
          <thead>
            <tr className="border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)]">
              <th className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">
                Date
              </th>
              <th className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">
                Amount
              </th>
              <th className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)] hidden sm:table-cell">
                Method
              </th>
              <th className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">
                Status
              </th>
              <th className="px-4 py-3 text-left font-medium text-[var(--md-sys-color-on-surface-variant)]">
                Invoice
              </th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment, idx) => {
              const dateStr = payment.paidAt ?? payment.createdAt;
              const matchKey = dateKey(dateStr);
              const invoice = invoiceByDate.get(matchKey);
              const style = getStatusStyle(payment.status);

              return (
                <tr
                  key={payment.id}
                  className={
                    idx < payments.length - 1
                      ? "hover-row border-b border-[var(--md-sys-color-outline-variant)]"
                      : "hover-row"
                  }
                >
                  <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                    {new Date(dateStr).toLocaleDateString(undefined, {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })}
                  </td>
                  <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                    {payment.currency.toUpperCase()}&nbsp;
                    {(payment.amount / 100).toFixed(2)}
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell text-[var(--md-sys-color-on-surface-variant)]">
                    {payment.paymentMethod ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 ${style.colorClass}`}>
                      <Icon name={style.icon} size={18} label={style.label} />
                      <span className="hidden sm:inline">{style.label}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {invoice?.pdfPath ? (
                      <a
                        href={invoice.pdfPath}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--md-sys-color-primary)] underline-offset-2 hover:underline"
                        aria-label={`Download invoice ${invoice.invoiceNumber}`}
                      >
                        <Icon name="download" size={18} />
                        <span className="hidden sm:inline">{invoice.invoiceNumber}</span>
                      </a>
                    ) : (
                      <span className="text-[var(--md-sys-color-on-surface-variant)]">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

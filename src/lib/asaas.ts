// Somente servidor. Cliente mínimo da API v3 do Asaas.
// ASAAS_ENV=sandbox (padrão) usa api-sandbox.asaas.com; "production" usa api.asaas.com.
// A chave fica só em ASAAS_API_KEY (Vercel > Environment Variables), nunca no código.

const BASE = process.env.ASAAS_ENV === "production" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3";

export class AsaasError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const key = process.env.ASAAS_API_KEY;
  if (!key) throw new AsaasError("ASAAS_API_KEY não configurada.", 500);
  const res = await fetch(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers: { access_token: key, "Content-Type": "application/json", "User-Agent": "vitrine-saas" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as T & { errors?: { description: string }[] };
  if (!res.ok) throw new AsaasError(json.errors?.[0]?.description ?? `Asaas respondeu ${res.status}`, res.status);
  return json;
}

export function createCustomer(c: { name: string; cpfCnpj: string; email: string; mobilePhone?: string }) {
  return call<{ id: string }>("/customers", { method: "POST", body: c });
}

/** Assinatura mensal; o cliente escolhe Pix, boleto ou cartão na página de pagamento (UNDEFINED). */
export function createSubscription(s: { customer: string; value: number; externalReference: string; description: string }) {
  const due = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
  return call<{ id: string }>("/subscriptions", {
    method: "POST",
    body: { ...s, billingType: "UNDEFINED", cycle: "MONTHLY", nextDueDate: due },
  });
}

/** Link da cobrança em aberto (invoiceUrl) da assinatura. */
export async function openInvoiceUrl(subscriptionId: string): Promise<string | null> {
  const r = await call<{ data: { invoiceUrl?: string; status: string }[] }>(`/subscriptions/${subscriptionId}/payments?limit=5`);
  return r.data.find((p) => p.status === "PENDING" || p.status === "OVERDUE")?.invoiceUrl ?? r.data[0]?.invoiceUrl ?? null;
}

/** Troca o valor das próximas cobranças (upgrade/downgrade de plano). */
export function updateSubscription(id: string, value: number, description: string) {
  return call<{ id: string }>(`/subscriptions/${id}`, { method: "PUT", body: { value, description, updatePendingPayments: true } });
}

export function cancelSubscription(id: string) {
  return call<{ deleted: boolean }>(`/subscriptions/${id}`, { method: "DELETE" });
}

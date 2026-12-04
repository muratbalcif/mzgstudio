import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Confirm } from "@mzg/ui";
import { canOperate, type Role } from "@mzg/shared";
import { api, type Row } from "./api";
import type { Labels, Language } from "./strings";

const text = (v: unknown) => (v == null ? "" : String(v));
const rows = (value: unknown): Row[] => (Array.isArray(value) ? value : []);

type Props = { locale: Language; t: Labels; role: Role; notify: (msg: string) => void };

export function PurchasesPanel({ locale, t, role, notify }: Props) {
  const query = useQueryClient();
  const [applicationId, setApplicationId] = useState("");
  const [verificationStatus, setVerificationStatus] = useState("");
  const [grantStatus, setGrantStatus] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const operate = canOperate(role);

  const applications = useQuery({
    queryKey: ["purchases", "applications"],
    queryFn: () => api<{ items: Row[] }>("purchases/applications"),
  });
  const products = useQuery({
    queryKey: ["purchases", "products", applicationId],
    queryFn: () => api<{ items: Row[] }>(`purchases/products?applicationId=${encodeURIComponent(applicationId)}`),
  });
  const params = new URLSearchParams({
    page: String(page),
    ...(applicationId ? { applicationId } : {}),
    ...(verificationStatus ? { verificationStatus } : {}),
    ...(grantStatus ? { grantStatus } : {}),
    ...(q ? { q } : {}),
  });
  const transactions = useQuery({
    queryKey: ["purchases", "transactions", params.toString()],
    queryFn: () => api<{ items: Row[]; total: number }>(`purchases/transactions?${params}`),
  });
  const pending = useQuery({
    queryKey: ["purchases", "pending", applicationId],
    queryFn: () => api<Row>(`purchases/pending?applicationId=${encodeURIComponent(applicationId)}`),
  });
  const refunded = useQuery({
    queryKey: ["purchases", "refunded", applicationId],
    queryFn: () => api<{ items: Row[] }>(`purchases/refunded?applicationId=${encodeURIComponent(applicationId)}`),
  });
  const detail = useQuery({
    queryKey: ["purchases", "detail", selected],
    queryFn: () => api<Row>(`purchases/transactions/${selected}`),
    enabled: !!selected,
  });
  const retry = useMutation({
    mutationFn: (transactionId: string) => api("purchases/grants/retry", "POST", { transactionId }),
    onSuccess: () => {
      notify(t.success);
      void query.invalidateQueries({ queryKey: ["purchases"] });
    },
    onError: (e) => notify(`${t.error}: ${e.message}`),
  });

  if (!applications.data || !transactions.data) {
    return <p className="empty">{applications.isPending || transactions.isPending ? t.loading : `${t.error}`}</p>;
  }

  return (
    <div className="panel">
      <div className="toolbar">
        <select aria-label={locale === "tr" ? "Uygulama" : "Application"} value={applicationId} onChange={(e) => { setApplicationId(e.target.value); setPage(1); }}>
          <option value="">{locale === "tr" ? "Tüm uygulamalar" : "All applications"}</option>
          {rows(applications.data.items).map((app) => (
            <option key={text(app.id)} value={text(app.id)}>{text(app.display_name)}</option>
          ))}
        </select>
        <select aria-label={t.status} value={verificationStatus} onChange={(e) => { setVerificationStatus(e.target.value); setPage(1); }}>
          <option value="">{locale === "tr" ? "Doğrulama" : "Verification"}</option>
          {["PENDING", "VERIFIED", "REJECTED", "REFUNDED", "REVOKED"].map((v) => <option key={v}>{v}</option>)}
        </select>
        <select aria-label="Grant" value={grantStatus} onChange={(e) => { setGrantStatus(e.target.value); setPage(1); }}>
          <option value="">{locale === "tr" ? "Grant durumu" : "Grant status"}</option>
          {["PENDING", "GRANTED", "FAILED", "RETRYING"].map((v) => <option key={v}>{v}</option>)}
        </select>
        <input aria-label={t.search} placeholder={t.search} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      </div>

      <section className="panel">
        <h2>{locale === "tr" ? "Ürün kaydı" : "Product registry"}</h2>
        <div className="table-scroll">
          <table>
            <thead><tr><th>product_id</th><th>type</th><th>SC</th><th>platform</th></tr></thead>
            <tbody>
              {rows(products.data?.items).map((p) => (
                <tr key={text(p.id)}><td>{text(p.product_id)}</td><td>{text(p.product_type)}</td><td>{text(p.coin_amount)}</td><td>{text(p.platform)}</td></tr>
              ))}
            </tbody>
          </table>
          {!rows(products.data?.items).length && <p className="empty">{t.empty}</p>}
        </div>
      </section>

      <section className="panel">
        <h2>{locale === "tr" ? "Bekleyen / başarısız" : "Pending / failed"}</h2>
        <p>{locale === "tr" ? "Bekleyen doğrulama" : "Pending verification"}: {rows(pending.data?.pendingVerification).length}</p>
        <p>{locale === "tr" ? "Retrying grant" : "Retrying grants"}: {rows(pending.data?.retryingGrants).length}</p>
        <p>{locale === "tr" ? "Başarısız grant" : "Failed grants"}: {rows(pending.data?.failedGrants).length}</p>
        <p>{locale === "tr" ? "İade" : "Refunded"}: {rows(refunded.data?.items).length}</p>
      </section>

      <section className="panel">
        <h2>{locale === "tr" ? "İşlem geçmişi" : "Transaction history"}</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>ID</th><th>product</th><th>player</th><th>{locale === "tr" ? "Doğrulama" : "Verification"}</th>
                <th>Grant</th><th>Ack</th><th>{t.from}</th><th>{t.actions}</th>
              </tr>
            </thead>
            <tbody>
              {rows(transactions.data.items).map((item) => (
                <tr key={text(item.id)}>
                  <td>{text(item.id).slice(0, 8)}</td>
                  <td>{text(item.product_id)}</td>
                  <td>{text(item.player_id).slice(0, 10)}</td>
                  <td><span className={`status ${text(item.verification_status) === "VERIFIED" ? "good" : ""}`}>{text(item.verification_status)}</span></td>
                  <td>{text(item.grant_status)}</td>
                  <td>{text(item.acknowledgement_status)}</td>
                  <td>{text(item.created_at)}</td>
                  <td>
                    <div className="toolbar">
                      <Button onClick={() => setSelected(text(item.id))}>{t.preview}</Button>
                      {operate && ["FAILED", "RETRYING", "PENDING"].includes(text(item.grant_status)) && (
                        <Confirm
                          trigger={<Button>{t.retry}</Button>}
                          title={t.confirm}
                          description={locale === "tr" ? "Başarısız grant yeniden denensin mi? Manuel SC verilmez." : "Retry the failed grant? No manual SC grant."}
                          cancel={t.cancel}
                          confirm={t.retry}
                          onConfirm={() => retry.mutate(text(item.id))}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows(transactions.data.items).length && <p className="empty">{t.empty}</p>}
        </div>
        <div className="toolbar">
          <Button disabled={page < 2} onClick={() => setPage(page - 1)}>{t.previous}</Button>
          <span>{page}</span>
          <Button disabled={page * 30 >= Number(transactions.data.total)} onClick={() => setPage(page + 1)}>{t.next}</Button>
        </div>
      </section>

      {selected && detail.data && (
        <section className="panel">
          <h2>{locale === "tr" ? "İşlem detayı" : "Transaction detail"}</h2>
          <pre>{JSON.stringify({
            id: detail.data.id,
            application_id: detail.data.application_id,
            platform: detail.data.platform,
            product_id: detail.data.product_id,
            player_id: detail.data.player_id,
            quantity: detail.data.quantity,
            verification_status: detail.data.verification_status,
            grant_status: detail.data.grant_status,
            acknowledgement_status: detail.data.acknowledgement_status,
            order_id: detail.data.order_id,
            last_error: detail.data.last_error,
            events: detail.data.events,
            grants: detail.data.grants,
          }, null, 2)}</pre>
          <Button onClick={() => setSelected(null)}>{t.close}</Button>
        </section>
      )}
    </div>
  );
}

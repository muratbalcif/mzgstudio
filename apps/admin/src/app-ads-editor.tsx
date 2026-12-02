import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Confirm } from "@mzg/ui";
import { ApiError, api } from "./api";
import type { Labels, Language } from "./strings";

type Props = {
  value: string;
  editable: boolean;
  locale: Language;
  t: Labels;
  notify: (message: string) => void;
  dirty: (value: boolean) => void;
};

export function AppAdsEditor({ value, editable, locale, t, notify, dirty }: Props) {
  const tr = locale === "tr";
  const query = useQueryClient();
  const [draft, setDraft] = useState<{ content: string; previous: string }>();
  const [verified, setVerified] = useState(false);
  const changed = !!draft && draft.content !== draft.previous;
  const save = useMutation({
    mutationFn: () => api("ads/app-ads", "PUT", { ...draft, verified }),
    onSuccess: async () => {
      await query.invalidateQueries({ queryKey:["ads"] });
      setDraft(undefined);
      setVerified(false);
      notify(t.success);
    },
  });
  useEffect(() => { dirty(changed); return () => dirty(false); }, [changed, dirty]);
  const issues = save.error instanceof ApiError && Array.isArray(save.error.issues) ? save.error.issues : [];

  return <section className="app-ads-editor" aria-labelledby="app-ads-title">
    <h3 id="app-ads-title">app-ads.txt</h3>
    <p>{tr
      ? "Her satırda reklam sistemi alan adı, yayıncı kimliği, DIRECT/RESELLER ve varsa sertifika kimliği olmalı. Yorum satırları kaydedilmez."
      : "Enter one ad system domain, publisher ID, DIRECT/RESELLER and optional certification ID per line. Comments are discarded."}</p>
    <textarea aria-labelledby="app-ads-title" rows={8} spellCheck={false} maxLength={60000}
      value={draft?.content ?? value} readOnly={!editable} disabled={save.isPending}
      onChange={(event) => { setDraft({content:event.target.value,previous:draft?.previous??value}); setVerified(false); save.reset(); }}/>
    {save.error && <div role="alert">
      {save.error.message === "APP_ADS_STALE"
        ? (tr ? "Kayıt değişti. Sayfayı yenileyip güncel satırlarla tekrar dene." : "The records changed. Refresh and retry using the current lines.")
        : issues.length ? <ul>{issues.map((issue,index)=><li key={index}>
            {tr ? "Satır" : "Line"} {issue.line} · {issue.reason === "DUPLICATE_ENTRY" ? (tr ? "Tekrarlanan satır" : "Duplicate entry") : (tr ? "Geçersiz satır" : "Invalid entry")}
          </li>)}</ul> : `${t.error}: ${save.error.message}`}
    </div>}
    {editable && <div className="app-ads-actions">
      <label className="check"><input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} disabled={!changed || save.isPending}/>
        {tr ? "Satırları reklam sağlayıcılarımdan doğruladım." : "I verified these entries with my ad providers."}
      </label>
      <div className="toolbar">
        <Confirm trigger={<Button className="primary" disabled={!changed || !verified || save.isPending}>{t.save}</Button>}
          title={tr ? "app-ads.txt değişikliklerini kaydet" : "Save app-ads.txt edits"}
          description={tr ? "Kaldırdığın satırlar devre dışı kalacak. Canlı dosya bir sonraki site yayınında güncellenecek." : "Removed lines will be disabled. The live file updates with the next site publication."}
          cancel={t.cancel} confirm={t.save} onConfirm={()=>save.mutate()}/>
        {changed && <Button disabled={save.isPending} onClick={()=>{setDraft(undefined);setVerified(false);save.reset();}}>{t.cancel}</Button>}
      </div>
    </div>}
  </section>;
}

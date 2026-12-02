import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, FileText } from "lucide-react";
import { canOperate, canWrite, legalKinds, type Role } from "@mzg/shared";
import { Button, Confirm } from "@mzg/ui";
import { api } from "./api";
import type { Language, Labels } from "./strings";

type Kind = typeof legalKinds[number];
type Product = { id: string; name: string; slug: string; status: string };
type Document = { id: string; product_id: string; kind: Kind; published_version_id: string | null };
type Revision = { id: string; version: number; payload: { body?: { tr: string; en: string }[]; effective?: string; review?: { tr: string; en: string } } };
const names = {
  tr: { privacy:"Gizlilik politikası", terms:"Kullanım koşulları", support:"Destek", "account-deletion":"Hesap ve veri silme", cookies:"Çerez politikası", faq:"Sıkça sorulan sorular" },
  en: { privacy:"Privacy policy", terms:"Terms", support:"Support", "account-deletion":"Account and data deletion", cookies:"Cookie policy", faq:"FAQ" },
};
type Props = { locale: Language; t: Labels; role: Role; notify: (message:string)=>void; dirty: (state:boolean)=>void };

export function LegalEditor({ locale,t,role,notify,dirty }: Props) {
  const [productId,setProductId]=useState("");
  const [kind,setKind]=useState<Kind>("privacy");
  const unsaved=useRef(false);
  const trackDirty=useCallback((value:boolean)=>{unsaved.current=value;dirty(value);},[dirty]);
  const canSwitch=()=>!unsaved.current||window.confirm(t.unsaved);
  const products=useQuery({queryKey:["legal-product-choices"],queryFn:async()=>{
    const first=await api<{items:Product[];total:number}>("products?limit=100");
    const rest=await Promise.all(Array.from({length:Math.max(0,Math.ceil(first.total/100)-1)},(_,i)=>api<{items:Product[]}>(`products?limit=100&page=${i+2}`)));
    return [...first.items,...rest.flatMap(({items})=>items)].filter(({status})=>status!=="ARCHIVED");
  }});
  const docs=useQuery({queryKey:["legal-documents"],queryFn:()=>api<{items:Document[]}>("legal")});
  const selected=products.data?.find(({id})=>id===productId);
  const doc=docs.data?.items.find((item)=>item.product_id===productId&&item.kind===kind);
  const tr=locale==="tr";
  return <section className="panel legal-workspace">
    <div className="policy-heading"><FileText size={24} aria-hidden/><div><h2>{tr?"Belge editörü":"Policy editor"}</h2><p>{tr?"Uygulamanı seç, metni yaz ve yayımlamadan önce önizle.":"Select your app, write the policy, and preview it before publication."}</p></div></div>
    <div className="form-grid policy-options">
      <label>{tr?"Uygulama":"App"}<select value={productId} disabled={!products.data||!docs.data} onChange={event=>{if(canSwitch())setProductId(event.target.value);}}>
        <option value="">{tr?"Uygulama seç":"Select an app"}</option>
        {products.data?.map((item)=><option key={item.id} value={item.id}>{item.name} · {item.slug}</option>)}
      </select></label>
      <label>{tr?"Belge türü":"Document type"}<select value={kind} onChange={event=>{if(canSwitch())setKind(event.target.value as Kind);}}>{legalKinds.map(item=><option key={item} value={item}>{names[locale][item]}</option>)}</select></label>
    </div>
    {(products.isError||docs.isError)&&<p role="alert">{t.error} · {products.error?.message??docs.error?.message}</p>}
    {selected&&docs.data&&<PolicyForm key={`${productId}/${kind}`} {...{ locale,t,role,notify,kind,doc }} product={selected} dirty={trackDirty}/>}
  </section>;
}

function PolicyForm({ locale,t,role,notify,dirty,kind,doc,product }: Props & { kind:Kind; doc?:Document; product:Product }) {
  const query=useQueryClient();
  const [language,setLanguage]=useState<Language>(locale);
  const [mode,setMode]=useState<"write"|"preview">("write");
  const [revision,setRevision]=useState("");
  const [changes,setChanges]=useState<{ body:Record<Language,string>; effective:string }>();
  const versions=useQuery({queryKey:["legal-versions",doc?.id],queryFn:()=>api<{items:Revision[]}>(`legal/${doc?.id}`),enabled:!!doc});
  const initial=versions.data?.items.find(({id})=>id===revision)??versions.data?.items[0];
  const value=changes??{
    body:{ tr:initial?.payload.body?.map(p=>p.tr).filter(Boolean).join("\n\n")??"", en:initial?.payload.body?.map(p=>p.en).filter(Boolean).join("\n\n")??"" },
    effective:initial?.payload.effective??"",
  };
  const tr=locale==="tr";
  const url=`https://mzgstudio.com/${product.slug}/privacy-policy`;
  const save=useMutation({mutationFn:(publish:boolean)=>api("legal","POST",{ productId: product.id, kind, body:value.body, effective:value.effective||undefined, review:initial?.payload.review,publish }),onSuccess:(_result,publish)=>{
    void query.invalidateQueries({queryKey:["legal-documents"]});
    void query.invalidateQueries({queryKey:["legal-versions"]});
    setChanges(undefined);setRevision("");
    notify(publish?(tr?"Belge hazır. Siteyi Yayınlar bölümünden yayımla.":"Policy ready. Deploy the site from Publications."):t.success);
  },onError:error=>notify(`${t.error}: ${error.message}`)});
  useEffect(()=>{dirty(!!changes);return()=>dirty(false);},[changes,dirty]);
  if(doc&&versions.isPending)return <p>{t.loading}</p>;
  if(doc&&versions.isError)return <p role="alert">{t.error} · {versions.error.message}</p>;
  const ready=!!value.body.tr.trim()&&!!value.body.en.trim();
  return <div className="policy-grid">
    <div className="policy-surface">
      <div className="toolbar policy-toolbar">
        {(["tr","en"] as const).map(item=><Button type="button" aria-pressed={language===item} key={item} onClick={()=>setLanguage(item)}>{item.toUpperCase()}</Button>)}
        <span className="policy-spacer"/>
        <Button type="button" aria-pressed={mode==="write"} onClick={()=>setMode("write")}>{tr?"Yaz":"Write"}</Button>
        <Button type="button" aria-pressed={mode==="preview"} onClick={()=>setMode("preview")}>{t.preview}</Button>
      </div>
      {mode==="write"?<label className="policy-text">{names[language][kind]}
        <textarea lang={language} value={value.body[language]} onChange={event=>setChanges({...value,body:{...value.body,[language]:event.target.value}})} disabled={!canWrite(role)} maxLength={20000} rows={13} placeholder={language==="tr"?"# Gizlilik politikası":"# Privacy policy"}/>
      </label>:<article className="policy-preview" lang={language} aria-label={t.preview}>
        <h2>{names[language][kind]}</h2><small>{product.name}</small>
        {value.body[language].trim()?value.body[language].split(/\r?\n\s*\r?\n/).map((block,index)=>{
          const heading=/^#{1,3}\s+([^\n]+)$/.exec(block);
          const lines=block.split(/\r?\n/);
          return heading?<h3 key={index}>{heading[1]}</h3>:lines.every(line=>/^\s*[-*]\s+/.test(line))?<ul key={index}>{lines.map((line,i)=><li key={i}>{line.replace(/^\s*[-*]\s+/,"")}</li>)}</ul>:<p key={index}>{block}</p>;
        }):<p>{t.empty}</p>}
      </article>}
    </div>
    <aside className="policy-surface policy-details">
      <h3>{tr?"Yayın bilgileri":"Publication settings"}</h3>
      {kind==="privacy"&&<div><small>{tr?"Yayın adresi":"Public URL"}</small><code>{url}</code><Button onClick={()=>void navigator.clipboard.writeText(url).then(()=>notify(tr?"Adres kopyalandı":"URL copied"),()=>notify(t.error))}><Copy size={15} aria-hidden/>{tr?"Adresi kopyala":"Copy URL"}</Button></div>}
      <label>{tr?"Yürürlük tarihi":"Effective date"}<input type="date" value={value.effective} disabled={!canWrite(role)} onChange={event=>setChanges({...value,effective:event.target.value})}/></label>
      {!!versions.data?.items.length&&<label>{tr?"Belge sürümü":"Document version"}<select value={initial?.id??""} onChange={event=>{if(!changes||window.confirm(t.unsaved)){setChanges(undefined);setRevision(event.target.value);}}}>
        {versions.data.items.map(item=><option key={item.id} value={item.id}>v{item.version} · {doc?.published_version_id===item.id?t.published:t.draft}</option>)}
      </select></label>}
      <p>{tr?"Metni Türkçe ve İngilizce doldur. Belgeyi hazırladıktan sonra değişiklikleri Yayınlar bölümünden siteye gönder.":"Write both language versions, then deploy the prepared policy from Publications."}</p>
      {canWrite(role)&&<Button disabled={!ready||save.isPending} onClick={()=>save.mutate(false)}>{tr?"Taslağı kaydet":"Save draft"}</Button>}
      {canOperate(role)&&<Confirm trigger={<Button className="primary" disabled={!ready||save.isPending}>{tr?"Yayına hazırla":"Prepare for publication"}</Button>} title={t.confirm} description={t.confirmText} cancel={t.cancel} confirm={t.publish} onConfirm={()=>save.mutate(true)}/>}
    </aside>
  </div>;
}

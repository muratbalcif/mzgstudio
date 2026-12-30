import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { ArrowUpRight, Gamepad2, Globe, Mail, Smartphone } from "lucide-react";
import { AppAdsEditor } from "./app-ads-editor";
import { Button, Confirm } from "@mzg/ui";
import { canOperate, canWrite, categories, productStatuses, roles, type Role } from "@mzg/shared";
import { product, type ProductInput } from "@mzg/validation";
import type { Section } from "./main";
import { reflexRushSlug } from "@mzg/shared/reflex-rush";
import { reflexRushHref } from "./reflex-rush/navigation";
import { api, path, type Items, type Row } from "./api";
import type { Labels, Language } from "./strings";

const text=(v:unknown)=>v==null?"":String(v);
const rows=(value:unknown):Row[]=>Array.isArray(value)?value:[];
const status=(v:unknown)=> <span className={`status ${["PUBLISHED","SUCCEEDED","READY","RESOLVED"].includes(text(v))?"good":""}`}>{text(v)}</span>;
const csv=(v:unknown)=>Array.isArray(v)?v.join("\n"):text(v);
const array=(v:string)=>v.split(/[\n,]+/).map((line)=>line.trim()).filter(Boolean);
type Props={section:Section;locale:Language;t:Labels;role:Role;notify:(msg:string)=>void;dirty:(value:boolean)=>void};
type Command={resource:string;method?:string;payload?:unknown};

function Table({ items, cols, action, empty, draggable }: {items:Row[];cols:[string,string][];action?:(item:Row)=>ReactNode;empty:string;draggable?:{drag:(id:string)=>void;drop:(id:string)=>void}}){
  if(!items.length)return <p className="empty">{empty}</p>;
  return <div className="table-scroll"><table><thead><tr>{cols.map(([key,label])=><th key={key}>{label}</th>)}{action&&<th aria-label="Actions"/>}</tr></thead>
    <tbody>{items.map((item,index)=><tr key={text(item.id)||index} draggable={!!draggable} onDragStart={()=>draggable?.drag(text(item.id))} onDragOver={(e)=>{if(draggable)e.preventDefault();}} onDrop={()=>draggable?.drop(text(item.id))}>
      {cols.map(([key])=><td key={key}>{key==="status"?status(item[key]):text(item[key])}</td>)}{action&&<td><div className="toolbar">{action(item)}</div></td>}
    </tr>)}</tbody>
  </table></div>;
}
function Panel({title,children}:{title:string;children:ReactNode}){return <section className="panel"><h2>{title}</h2>{children}</section>;}

export function Dashboard({t,go}:{t:Labels;go:(s:Section)=>void}){
  const result=useQuery({queryKey:["dashboard"],queryFn:()=>api<Row>("dashboard")});
  if(!result.data)return <p className="empty">{result.isPending?t.loading:`${t.error}: ${result.error?.message}`}</p>;
  const data=result.data, products=rows(data.products), messages=rows(data.messages);
  const count=(column:string,value:string)=>products.filter(p=>p[column]===value).reduce((sum,p)=>sum+Number(p.count),0);
  return <>
    <div className="metrics">
      {([["apps",Smartphone],["games",Gamepad2],["web",Globe],["messages",Mail]] as const).map(([key,Icon])=><button className="metric" key={key} onClick={()=>go(key)}><Icon size={21}/><strong>{key==="messages"?Number(data.unread ?? 0):count("category",key)}</strong><span>{t[key]}</span><ArrowUpRight className="metric-arrow" size={16}/></button>)}
    </div>
    <div className="stats"><span>{t.published} <strong>{count("status","PUBLISHED")}</strong></span><span>{t.draft} <strong>{count("status","DRAFT")}</strong></span><span>{t.views} <strong>{text(data.views)}</strong></span><span>{t.clicks} <strong>{text(data.clicks)}</strong></span>{rows(data.platforms).map((p)=><span key={text(p.platform)}>{text(p.platform)} <strong>{text(p.count)}</strong></span>)}</div>
    <div className="dashboard-panels">
      <Panel title={t.recent}><Table items={rows(data.activity)} cols={[["resource",t.dashboard],["action",t.actions],["created_at",t.from]]} empty={t.empty}/></Panel>
      <Panel title={t.messages}><Table items={messages} cols={[["subject",t.messages],["status",t.status]]} empty={t.empty}/></Panel>
      <Panel title={t.stores}><Table items={rows(data.stores)} cols={[["created_at",t.from],["status",t.status]]} empty={t.empty}/></Panel>
      <Panel title={t.publications}><Table items={rows(data.publications)} cols={[["created_at",t.from],["status",t.status]]} empty={t.empty}/></Panel>
    </div>
  </>;
}

function ProductForm({value,category,t,onSave,dirty,readOnly}:{value?:Row;category:ProductInput["category"];t:Labels;onSave:(data:ProductInput)=>void;dirty:Props["dirty"];readOnly:boolean}){
  const base={slug:"",name:"",category,status:"DRAFT",featured:false,displayOrder:0,description:{tr:"",en:""},features:{tr:[],en:[]},platforms:category==="web"?["web"]:[],icon:"route",theme:"violet",storeLinks:{},screenshotAssets:[],...value?.payload as object};
  const data=base as ProductInput;
  const form=useForm({defaultValues:{...data,features:{en:csv(data.features.en),tr:csv(data.features.tr)},platforms:csv(data.platforms),tags:csv(data.tags),related:csv(data.related),screenshotAssets:csv(data.screenshotAssets)}});
  const [error,setError]=useState(""), [preview,setPreview]=useState(false);
  useEffect(()=>{dirty(form.formState.isDirty);return()=>dirty(false);},[dirty,form.formState.isDirty]);
  return <form className="edit-form" onSubmit={form.handleSubmit((fields)=>{
    const parsed=product.safeParse({...fields,category,features:{en:array(fields.features.en),tr:array(fields.features.tr)},platforms:array(fields.platforms),tags:array(fields.tags),related:array(fields.related),screenshotAssets:array(fields.screenshotAssets),iconAsset:fields.iconAsset||undefined,coverAsset:fields.coverAsset||undefined,releaseDate:fields.releaseDate||undefined,storeLinks:{googlePlay:fields.storeLinks.googlePlay||undefined,appStore:fields.storeLinks.appStore||undefined}});
    if(parsed.success){setError("");onSave(parsed.data);}else setError(parsed.error.issues.map((i)=>`${i.path.join(".")} · ${i.message}`).join("; "));
  })}>
    <div className="form-grid">
      <label>{t.language==="Dil"?"Ad":"Name"}<input required {...form.register("name")}/></label><label>Slug<input required {...form.register("slug")}/></label>
      <label>{t.status}<select {...form.register("status")}>{productStatuses.map((v)=><option key={v}>{v}</option>)}</select></label>
      <label>{t.language==="Dil"?"Sıra":"Order"}<input type="number" min="0" {...form.register("displayOrder",{valueAsNumber:true})}/></label>
      {(["tr","en"] as const).map((language)=><div className="locale-fields" key={language}><strong>{language.toUpperCase()}</strong>
        <label>{t.language==="Dil"?"Kısa açıklama":"Short description"}<textarea required {...form.register(`description.${language}`)}/></label>
        <label>{t.language==="Dil"?"Uzun açıklama":"Long description"}<textarea {...form.register(`longDescription.${language}`)}/></label>
        <label>{t.language==="Dil"?"Özellikler":"Features"}<textarea {...form.register(`features.${language}`)}/></label>
        <label>SEO title<input {...form.register(`seo.title.${language}`)}/></label><label>SEO description<textarea {...form.register(`seo.description.${language}`)}/></label>
      </div>)}
      {(["platforms","tags","related","website","github","video","version","iconAsset","coverAsset","screenshotAssets","seo.canonical","seo.image","storeLinks.googlePlay","storeLinks.appStore"] as const).map((key)=><label key={key}>{key}<input {...form.register(key)}/></label>)}
      <label>{t.language==="Dil"?"Yayın tarihi":"Release date"}<input type="date" {...form.register("releaseDate")}/></label>
      <label className="check"><input type="checkbox" {...form.register("featured")}/>Featured</label><label className="check"><input type="checkbox" {...form.register("seo.noindex")}/>Noindex</label>
    </div>
    {preview&&<article className="panel"><h2>{form.getValues("name")}</h2><p>{form.getValues("description.tr")}</p><p>{form.getValues("description.en")}</p></article>}
    {error&&<p className="danger" role="alert">{error}</p>}
    <div className="toolbar"><Button type="button" onClick={()=>setPreview(!preview)}>{t.preview}</Button>{!readOnly&&<Button type="submit" className="primary">{t.save}</Button>}</div>
  </form>;
}
type Field={key:string;label?:string;type?:"textarea"|"json"|"checkbox"|"number"|"email"|"date";options?:readonly string[]};
function Form({fields,value={},t,submit,dirty,readonly=false}:{fields:Field[];value?:Row;t:Labels;submit:(v:Row)=>void;dirty:Props["dirty"];readonly?:boolean}){
  const defaults=Object.fromEntries(fields.map((field)=>[field.key,field.type==="json"?JSON.stringify(value[field.key]??{},null,2):field.type==="checkbox"?!!value[field.key]:text(value[field.key])]));
  const form=useForm({defaultValues:defaults});
  const [error,setError]=useState("");
  useEffect(()=>{dirty(form.formState.isDirty);return()=>dirty(false);},[dirty,form.formState.isDirty]);
  return <form className="edit-form" onSubmit={form.handleSubmit((values)=>{
    try{const obj=Object.fromEntries(fields.flatMap((field)=>{const value=values[field.key];if(field.type==="json")return [[field.key,JSON.parse(text(value))]];if(field.type==="number")return [[field.key,Number(value)]];return [[field.key,value]];}));setError("");submit(obj);}catch(e){setError(String(e));}
  })}><div className="form-grid">{fields.map((field)=><label key={field.key} className={field.type==="checkbox"?"check":undefined}>
    {field.type==="checkbox"?<><input type="checkbox" {...form.register(field.key)}/>{field.label??field.key}</>:<>{field.label??field.key}{field.options?<select {...form.register(field.key)}><option value="">—</option>{field.options.map((item)=><option key={item}>{item}</option>)}</select>:(field.type==="textarea"||field.type==="json")?<textarea rows={field.type==="json"?7:4} {...form.register(field.key)}/>:<input type={field.type??"text"} {...form.register(field.key)}/>}</>}
  </label>)}</div>{error&&<p role="alert">{error}</p>}{!readonly&&<Button className="primary" type="submit">{t.save}</Button>}</form>;
}

export function Workspace(props:Props){
  const {section,t,role,notify,dirty}=props;
  const query=useQueryClient();
  const [q,setQ]=useState(""),[page,setPage]=useState(1),[filter,setFilter]=useState(""),[sort,setSort]=useState(""),[edit,setEdit]=useState<Row|null>(null),[drag,setDrag]=useState("");
  // Store scans show their whole history until a date is chosen.
  const [from,setFrom]=useState(section==="stores"?"":new Date(Date.now()-30*86400000).toISOString().slice(0,10)),[to,setTo]=useState(section==="stores"?"":new Date().toISOString().slice(0,10));
  const [upload,setUpload]=useState(0);
  const [checked,setChecked]=useState<string[]>([]);
  const category=categories.find((value)=>value===section);
  const key=category?"products":section==="seo"?"settings":section;
  const [group,setGroup]=useState("day");
  const range=`from=${from}&to=${to}`;
  const url=key+"?"+new URLSearchParams({page:String(page),q,status:filter,sort,category:category??"",from,to,group});
  const fetcher=useQuery({queryKey:[key,url],queryFn:()=>api<Row>(url),refetchInterval:key==="stores"||key==="publications"?5000:false});
  const change=useMutation({mutationFn:({resource,method,payload}:Command)=>api<Row>(resource,method??"POST",payload),onSuccess:()=>{
    notify(t.success);setEdit(null);dirty(false);void query.invalidateQueries();
  },onError:(e)=>notify(`${t.error}: ${e.message}`)});
  const productChoices=useQuery({queryKey:["products","choices"],queryFn:()=>api<Items>("products?limit=100"),enabled:key==="stores"});
  const preview=useQuery({queryKey:["publications","preview"],queryFn:()=>api<Row>("publications/preview"),enabled:key==="publications"&&canOperate(role),refetchInterval:5000});
  const [links,setLinks]=useState<Record<string,string>>({});
  const [storeOptions,setStoreOptions]=useState<Record<string,{applyUrl?:boolean;importMedia?:boolean}>>({});
  const write=canWrite(role), operate=canOperate(role);
  const action=(resource:string,method="POST",payload?:unknown)=>change.mutate({resource,method,payload});
  const confirm=(label:string,command:()=>void)=><Confirm trigger={<Button>{label}</Button>} title={t.confirm} description={t.confirmText} cancel={t.cancel} confirm={label} onConfirm={command}/>;
  const data=fetcher.data;
  if(!data)return <p className="empty">{fetcher.isPending?t.loading:`${t.error}: ${fetcher.error?.message}`}</p>;
  const items=rows(data.items);
  const fileUpload=async(files:FileList|File[])=>{
    const entries=Array.from(files);if(!entries.length)return;
    try{
      for(const [index,file] of entries.entries()){
        const form=new FormData(); form.set("file",file);form.set("folder",q && /^[a-z0-9.-]+$/.test(q)?q:"general");
        await api("media","POST",form);setUpload(Math.round((index+1)/entries.length*100));
      }
      notify(t.success);await query.invalidateQueries({queryKey:["media"]});
    }catch(e){notify(`${t.error}: ${String(e)}`);}
    finally{setUpload(0);}
  };
  if(category){
    const editId=text(edit?.id);
    return <div className="panel">
      {category === "apps" && <div className="toolbar"><Button asChild><a href={reflexRushHref()}>Reflex Rush <ArrowUpRight size={15}/></a></Button></div>}
      <div className="toolbar"><input aria-label={t.search} placeholder={t.search} value={q} onChange={e=>{setQ(e.target.value);setPage(1);}}/><select aria-label={t.status} value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}><option value="">{t.status}</option>{productStatuses.map(v=><option key={v}>{v}</option>)}</select><select aria-label="Sort" value={sort} onChange={e=>setSort(e.target.value)}><option value="">#</option><option value="name">A–Z</option><option value="updated">{t.recent}</option></select>{write&&<Button className="primary" onClick={()=>setEdit({})}>+ {t.new}</Button>}</div>
      {operate&&checked.length>0&&<div className="toolbar"><span>{checked.length}</span>{confirm(t.archive,()=>{action("products/bulk/update","POST",checked.map(id=>({id,status:"ARCHIVED"})));setChecked([]);})}{confirm(t.publish,()=>{action("products/bulk/update","POST",checked.map(id=>({id,status:"PUBLISHED"})));setChecked([]);})}</div>}
      {edit&&<><ProductForm key={editId} value={edit} category={category} t={t} dirty={dirty} readOnly={!write} onSave={(payload)=>action(editId?`products/${editId}`:"products",editId?"PUT":"POST",payload)}/><Button onClick={()=>{setEdit(null);dirty(false);}}>{t.close}</Button></>}
      <Table items={items} cols={[["name",t[category]],["slug","Slug"],["status",t.status],["display_order","#"]]} empty={t.empty} draggable={operate?{drag:setDrag,drop:(target)=>{
        const from=items.find(v=>v.id===drag), to=items.find(v=>v.id===target);
        if(from&&to&&from!==to)action("products/bulk/update","POST",[{id:drag,displayOrder:Number(to.display_order)},{id:target,displayOrder:Number(from.display_order)}]);
      }}:undefined} action={(item)=><>{item.slug === reflexRushSlug && category !== "apps" && <Button asChild><a href={reflexRushHref()}>Reflex Rush <ArrowUpRight size={15}/></a></Button>}{operate&&<input type="checkbox" aria-label={text(item.name)} checked={checked.includes(text(item.id))} onChange={(event)=>setChecked(event.target.checked?[...checked,text(item.id)]:checked.filter(id=>id!==item.id))}/>}<Button onClick={()=>setEdit(item)}>{write?t.edit:t.preview}</Button>{write&&confirm(t.duplicate,()=>action(`products/${item.id}/duplicate`))}{operate&&confirm(item.status==="ARCHIVED"?t.draft:t.archive,()=>item.status==="ARCHIVED"?action("products/bulk/update","POST",[{id:item.id,status:"DRAFT"}]):action(`products/${item.id}`,"DELETE"))}</>}/>
      <div className="toolbar"><Button disabled={page<2} onClick={()=>setPage(page-1)}>{t.previous}</Button><span>{page}</span><Button disabled={page*30>=Number(data.total)} onClick={()=>setPage(page+1)}>{t.next}</Button></div>
    </div>;
  }
  if(key==="media")return <Panel title={t.media}>
    <div className="toolbar"><input aria-label={t.search} placeholder={t.search} value={q} onChange={e=>setQ(e.target.value)}/><span>{Number((data.usage as Row)?.bytes ?? 0).toLocaleString(props.locale)} B</span></div>
    {write&&<label className="drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void fileUpload(e.dataTransfer.files);}}>{t.upload} · PNG / JPEG / WebP<input type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={e=>{if(e.target.files)void fileUpload(e.target.files);}}/>{upload>0&&<progress max="100" value={upload}/>}</label>}
    {edit&&<Form key={text(edit.id)} fields={[{key:"en",label:"Alt EN"},{key:"tr",label:"Alt TR"}]} t={t} value={edit.alt as Row} dirty={dirty} submit={v=>action(`media/${edit.id}`,"PUT",v)}/>}
    <div className="media-grid">{items.map(item=><article key={text(item.id)}><a href={path(`media/${item.id}/file`)}><img loading="lazy" alt={text((item.alt as Row)?.[props.locale]||item.name)} src={path(`media/${item.id}/file`)}/></a><p>{text(item.name)}</p><small>{text(item.width)} × {text(item.height)} · {text(item.folder)}</small><div className="toolbar"><Button onClick={()=>{void navigator.clipboard.writeText(text(item.id)).then(()=>notify(t.success));}}>ID</Button>{write&&<Button onClick={()=>setEdit(item)}>{t.edit}</Button>}{write&&confirm(t.delete,()=>action(`media/${item.id}`,"DELETE"))}</div></article>)}</div>{!items.length&&<p>{t.empty}</p>}
  </Panel>;
  if(key==="stores"){
    const tr=props.locale==="tr", scan=tr?"Mağazaları tara":"Scan stores";
    return <Panel title={t.stores}>
    {operate&&<Confirm trigger={<Button className="primary">{scan}</Button>} title={scan} cancel={t.cancel} confirm={scan} onConfirm={()=>action("stores/sync")}
      description={tr?"Google Play ve App Store taranır. Yeni bulunan uygulamalar eklenir ve sitede yayınlanır.":"Scans Google Play and the App Store. Newly found apps are added and published on the site."}/>}
    <Table items={rows(data.listings)} cols={[["store",t.stores],["external_id","ID"],["updated_at",t.from]]} empty={t.empty}/>
    <h3>{tr?"Tarama geçmişi":"Scan history"}</h3>
    <div className="toolbar"><label>{t.from}<input type="date" value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></label><label>{t.to}<input type="date" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label>
      <select aria-label={t.status} value={filter} onChange={e=>setFilter(e.target.value)}><option value="">{t.status}</option>{["RUNNING","READY","PARTIAL","FAILED"].map(v=><option key={v}>{v}</option>)}</select>
      {(from||to||filter)&&<Button onClick={()=>{setFrom("");setTo("");setFilter("");}}>{tr?"Temizle":"Clear"}</Button>}</div>
    {!items.length&&<p className="empty">{t.empty}</p>}
    {items.map(job=><details key={text(job.id)}><summary>{text(job.created_at)} · {text(job.status)}</summary>
      {rows((job.payload as Row)?.added).map(item=><p key={text(item.store)+text(item.slug)}>{item.created?(tr?"Eklendi":"Added"):(tr?"Mevcut ürüne bağlandı":"Linked to existing product")}: <strong>{text(item.name)}</strong> · {text(item.store)}</p>)}
      {text(((job.payload as Row)?.publication as Row)?.id)&&!((job.payload as Row).publication as Row).error&&<p>{tr?"Site yayını başlatıldı; durumu Yayınlar sayfasında.":"Site publication started; follow it on the Publications page."}</p>}
      {((job.payload as Row)?.errors as string[]|undefined)?.map((line,index)=><p key={index} role="alert">{line}</p>)}
      {rows((job.payload as Row)?.results).map(result=>{
        const key=text(job.id)+text(result.externalId);
        return <article key={key}><strong>{text(result.name)}</strong><p>{text(result.description).slice(0,300)}</p>
          {operate&&<div className="toolbar"><select aria-label="Product" value={links[key]??""} onChange={e=>setLinks({...links,[key]:e.target.value})}><option value="">—</option>{productChoices.data?.items.map(p=><option key={text(p.id)} value={text(p.id)}>{text(p.name)}</option>)}</select>
            {(["applyUrl","importMedia"] as const).map((option)=><label className="check" key={option}><input type="checkbox" checked={!!storeOptions[key]?.[option]} onChange={e=>setStoreOptions({...storeOptions,[key]:{...storeOptions[key],[option]:e.target.checked}})}/>{option==="applyUrl"?(props.locale==="tr"?"Mağaza bağlantısını güncelle":"Update store link"):(props.locale==="tr"?"Mağaza görsellerini içe aktar":"Import store images")}</label>)}
            <Button disabled={!links[key]} onClick={()=>action(`stores/${job.id}/apply`,"POST",{store:result.store,externalId:result.externalId,productId:links[key],...storeOptions[key]})}>{t.apply}</Button></div>}
        </article>;})}</details>)}
  </Panel>;}
  if(key==="ads"){
    const networkFields:Field[]=[{key:"name"},{key:"domain"},{key:"enabled",type:"checkbox"}];
    const sellerFields:Field[]=[{key:"networkId",options:rows(data.networks).map(v=>text(v.id))},{key:"domain"},{key:"publisherId"},{key:"relationship",options:["DIRECT","RESELLER"]},{key:"certification"},{key:"enabled",type:"checkbox"},{key:"verified",type:"checkbox"}];
    return <Panel title={t.ads}><div className="toolbar">{operate&&["networks","sellers"].map(kind=><Button key={kind} onClick={()=>setEdit({kind})}>+ {t.new} {kind}</Button>)}</div>
    {edit&&<Form key={text(edit.id||edit.kind)} fields={edit.kind==="networks"?networkFields:sellerFields} value={{...edit,networkId:edit.network_id,publisherId:edit.publisher_id}} t={t} dirty={dirty} submit={(value)=>action(`ads/${edit.kind}${edit.id?`/${edit.id}`:""}`,edit.id?"PUT":"POST",{...value,certification:value.certification||undefined})}/>}
    {["networks","sellers"].map(kind=><Table key={kind} items={rows(data[kind])} cols={kind==="networks"?[["name",t.ads],["domain","Domain"],["id","ID"]]:[["domain","Domain"],["publisher_id","Publisher"],["relationship",t.status]]} empty={t.empty} action={operate?item=><><Button onClick={()=>setEdit({...item,kind})}>{t.edit}</Button>{confirm(t.delete,()=>action(`ads/${kind}/${item.id}`,"DELETE"))}</>:undefined}/>)}
    <AppAdsEditor value={text(data.preview)} editable={operate} {...{ t, notify }} locale={props.locale} dirty={dirty}/></Panel>;
  }
  if(key==="messages")return <section className="messages-workspace">
    <div className="messages-toolbar">
      <div className="messages-search"><input aria-label={t.search} placeholder={props.locale==="tr"?"Konu, ad veya e-posta ara":"Search subject, name or email"} value={q} onChange={e=>{setQ(e.target.value);setPage(1);}}/><select aria-label={t.status} value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}><option value="">{props.locale==="tr"?"Tüm durumlar":"All statuses"}</option>{["NEW","IN_PROGRESS","RESOLVED","ARCHIVED"].map(v=><option key={v}>{v}</option>)}</select></div>
      <div className="messages-total"><strong>{data.total ?? items.length}</strong><span>{props.locale==="tr"?"mesaj":"messages"}</span></div>
    </div>
    <div className="messages-layout">
      <div className="messages-list" aria-label={t.messages}>
        {items.length===0?<div className="messages-empty"><Mail size={26}/><strong>{props.locale==="tr"?"Mesaj bulunamadı":"No messages found"}</strong><span>{props.locale==="tr"?"Arama veya filtre kriterlerini değiştirebilirsiniz.":"Try changing your search or filters."}</span></div>:items.map(item=>{
          const selected=text(edit?.id)===text(item.id);
          const date=item.created_at?new Date(String(item.created_at)):null;
          const dateLabel=date&&!Number.isNaN(date.getTime())?new Intl.DateTimeFormat(props.locale==="tr"?"tr-TR":"en-US",{dateStyle:"medium",timeStyle:"short"}).format(date):"";
          return <button type="button" className={selected?"message-item selected":"message-item"} key={text(item.id)} aria-pressed={selected} onClick={()=>setEdit(item)}>
            <span className="message-item-top"><strong>{text(item.subject)|| (props.locale==="tr"?"Konu yok":"No subject")}</strong><span className={`message-status status-${text(item.status).toLowerCase()}`}>{text(item.status)}</span></span>
            <span className="message-sender">{text(item.name)} · {text(item.email)}</span>
            <span className="message-excerpt">{text(item.message)}</span>
            <span className="message-date">{dateLabel}</span>
          </button>;
        })}
        <div className="messages-pagination"><Button disabled={page<2} onClick={()=>setPage(page-1)}>{t.previous}</Button><span>{props.locale==="tr"?`Sayfa ${page}`:`Page ${page}`}</span><Button disabled={items.length<30} onClick={()=>setPage(page+1)}>{t.next}</Button></div>
      </div>
      <div className="message-detail">
        {edit?<>
          <div className="message-detail-heading"><div><span className="message-eyebrow">{props.locale==="tr"?"MESAJ DETAYI":"MESSAGE DETAILS"}</span><h2>{text(edit.subject)||"—"}</h2></div><span className={`message-status status-${text(edit.status).toLowerCase()}`}>{text(edit.status)}</span></div>
          <div className="message-sender-card"><span className="message-avatar">{text(edit.name).trim().charAt(0).toUpperCase()||"?"}</span><div><strong>{text(edit.name)}</strong><a href={`mailto:${encodeURIComponent(text(edit.email))}?subject=${encodeURIComponent("Re: "+text(edit.subject))}`}>{text(edit.email)}</a></div></div>
          <div className="message-body"><span>{props.locale==="tr"?"GELEN MESAJ":"INCOMING MESSAGE"}</span><p>{text(edit.message)}</p></div>
          <div className="message-management"><h3>{props.locale==="tr"?"Mesajı yönet":"Manage message"}</h3><Form key={text(edit.id)} fields={[{key:"status",label:props.locale==="tr"?"Durum":"Status",options:["NEW","IN_PROGRESS","RESOLVED","ARCHIVED"]},{key:"note",label:props.locale==="tr"?"Dahili not":"Internal note",type:"textarea"}]} value={edit} t={t} dirty={dirty} submit={v=>action(`messages/${edit.id}`,"PUT",v)}/></div>
          <div className="message-detail-actions"><a className="mzg-button primary" href={`mailto:${encodeURIComponent(text(edit.email))}?subject=${encodeURIComponent("Re: "+text(edit.subject))}`}>{props.locale==="tr"?"E-posta ile yanıtla":"Reply by email"}</a>{operate&&confirm(t.delete,()=>action(`messages/${edit.id}`,"DELETE"))}</div>
        </>:<div className="messages-empty detail-empty"><Mail size={30}/><strong>{props.locale==="tr"?"Bir mesaj seçin":"Select a message"}</strong><span>{props.locale==="tr"?"Mesajın içeriğini ve yönetim seçeneklerini burada görüntüleyin.":"View the message and its management options here."}</span></div>}
      </div>
    </div>
  </section>;
  if(key==="analytics")return <Panel title={t.analytics}><div className="toolbar"><label>{t.from}<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>{t.to}<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><select aria-label={props.locale==="tr"?"Aralık":"Interval"} value={group} onChange={e=>setGroup(e.target.value)}>
      <option value="day">{props.locale==="tr"?"Günlük":"Daily"}</option><option value="week">{props.locale==="tr"?"Haftalık":"Weekly"}</option><option value="month">{props.locale==="tr"?"Aylık":"Monthly"}</option>
    </select><Button asChild><a href={path(`analytics?${range}&format=csv`)}>CSV</a></Button></div>
    <Table items={rows(data.trends)} cols={[["period",t.from],["views",t.views],["clicks",t.clicks]]} empty={t.empty}/>
    <Table items={rows(data.views)} cols={[["day",t.from],["path","URL"],["source","Source"],["platform","Platform"],["count",t.views]]} empty={t.empty}/>
    <Table items={rows(data.clicks)} cols={[["day",t.from],["kind",t.actions],["product_slug",t.apps],["count",t.clicks]]} empty={t.empty}/>
  </Panel>;
  if(key==="settings"){
    const current=data.settings as Row;
    const fields:Field[]=section==="seo"?[{key:"seo",type:"json"},{key:"searchConsole"}]:[
      {key:"studioName"},{key:"contactEmail",type:"email"},{key:"logo"},{key:"favicon"},{key:"hero",type:"json"},{key:"intro",type:"json"},{key:"about",type:"json"},{key:"services",type:"json"},{key:"footer",type:"json"},{key:"developerLinks",type:"json"},{key:"social",type:"json"},{key:"defaultLocale",options:["tr","en"]},{key:"theme",options:["dark","light"]},{key:"analyticsEnabled",type:"checkbox"},
    ];
    return <Panel title={t[section]}><Form fields={fields} value={{...current,social:rows(data.social).map(({label,url})=>({label,url}))}} t={t} dirty={dirty} readonly={!operate} submit={(v)=>action("settings","PUT",{...current,...Object.fromEntries(Object.entries(v).filter(([,value])=>!(value&&typeof value==="object"&&!Array.isArray(value)&&!Object.keys(value).length)))})}/></Panel>;
  }
  if(key==="users")return <Panel title={t.users}>{role==="OWNER"&&<Button className="primary" onClick={()=>setEdit({active:true,role:"VIEWER"})}>+ {t.new}</Button>}
    {edit&&<Form key={text(edit.id)} fields={[{key:"email",type:"email"},{key:"role",label:t.role,options:roles},{key:"active",type:"checkbox"}]} value={edit} t={t} dirty={dirty} submit={v=>action(edit.id?`users/${edit.id}`:"users",edit.id?"PUT":"POST",v)}/>}
    <Table items={items} cols={[["email","Email"],["role",t.role],["active",t.status]]} empty={t.empty} action={item=><Button onClick={()=>setEdit(item)}>{t.edit}</Button>}/>
  </Panel>;
  if(key==="publications"){
    const tr=props.locale==="tr";
    const verbs:Record<string,string>=tr?{added:"Eklendi",removed:"Kaldırıldı",updated:"Güncellendi"}:{added:"Added",removed:"Removed",updated:"Updated"};
    const kinds:Record<string,string>=tr?{product:"Ürün",legal:"Yasal belge",settings:"Site ayarları",appAds:"app-ads.txt"}:{product:"Product",legal:"Legal document",settings:"Site settings",appAds:"app-ads.txt"};
    const describe=(value:unknown)=>Array.isArray(value)?value.map((c:Row)=>`${verbs[text(c.action)]??text(c.action)} · ${kinds[text(c.kind)]??text(c.kind)}: ${text(c.name)}`):[];
    const pending=describe(preview.data?.changes);
    return <Panel title={t.publications}>
    {operate&&<section className="panel">
      <h3>{tr?"Yayınlanacak değişiklikler":"Changes to publish"}</h3>
      {preview.isPending?<p className="empty">{t.loading}</p>:preview.error?<p role="alert">{t.error}: {preview.error.message}</p>:
        pending.length?<ul>{pending.map(line=><li key={line}>{line}</li>)}</ul>:<p className="empty">{tr?"Canlı sitedeki içerikle fark yok.":"Nothing differs from the live site."}</p>}
      <div className="toolbar">{pending.length>0&&<Confirm trigger={<Button className="primary">{t.publish} ({pending.length})</Button>} title={t.confirm}
        description={pending.join("\n")} cancel={t.cancel} confirm={t.publish} onConfirm={()=>action("publications")}/>}
        <Button onClick={()=>action("publications/reconcile")}>{tr?"Durumu kontrol et":"Check status"}</Button></div>
    </section>}
    <Table items={items.map(item=>({...item,changes:item.changes==null?"—":describe(item.changes).join("; ")||(tr?"Değişiklik yok":"No changes")}))}
      cols={[["created_at",t.from],["status",t.status],["changes",tr?"Değişiklikler":"Changes"],["message",t.messages]]} empty={t.empty} action={operate?item=><>{["SUCCEEDED","FAILED"].includes(text(item.status))&&confirm(item.status==="SUCCEEDED"?(tr?"Geri al":"Rollback"):t.retry,()=>action(`publications/${item.id}/retry`))}</>:undefined}/>
  </Panel>;}
  return <Panel title={t.audit}><Table items={items} cols={[["email","Email"],["resource",t.dashboard],["action",t.actions],["target_id","ID"],["created_at",t.from]]} empty={t.empty}/><div className="toolbar"><Button disabled={page===1} onClick={()=>setPage(page-1)}>{t.previous}</Button><Button disabled={items.length<30} onClick={()=>setPage(page+1)}>{t.next}</Button></div></Panel>;
}

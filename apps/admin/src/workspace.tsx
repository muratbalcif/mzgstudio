import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { ArrowUpRight, Gamepad2, Globe, Mail, Smartphone } from "lucide-react";
import { Button, Confirm } from "@mzg/ui";
import { canOperate, canWrite, categories, legalKinds, productStatuses, roles, type Role } from "@mzg/shared";
import { product, type ProductInput } from "@mzg/validation";
import type { Section } from "./main";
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
      {([["apps",Smartphone],["games",Gamepad2],["web",Globe],["messages",Mail]] as const).map(([key,Icon])=><button className="metric" key={key} onClick={()=>go(key)}><Icon size={21}/><strong>{key==="messages"?messages.filter(m=>m.status==="NEW").length:count("category",key)}</strong><span>{t[key]}</span><ArrowUpRight className="metric-arrow" size={16}/></button>)}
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

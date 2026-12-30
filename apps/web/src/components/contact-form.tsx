"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";

type Turnstile = { render:(element:HTMLElement,options:{sitekey:string;action:string;callback:(token:string)=>void;"expired-callback":()=>void})=>string; reset:(id:string)=>void; remove:(id:string)=>void };
let script: Promise<Turnstile>|undefined;
function loadTurnstile(){
  if(!script) script=new Promise<Turnstile>((resolve,reject)=>{
    const element=document.createElement("script");
    element.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    element.async=true;
    element.onload=()=>{const widget=(window as Window&{turnstile?:Turnstile}).turnstile; if(widget)resolve(widget);else reject();};
    element.onerror=reject;document.head.append(element);
  }).catch((error)=>{script=undefined;throw error;});
  return script;
}
export function ContactForm({siteKey,apiOrigin,product,defaultOpen=false}:{siteKey:string;apiOrigin:string;product?:string;defaultOpen?:boolean}) {
  const [open,setOpen]=useState(defaultOpen), [token,setToken]=useState(""),[state,setState]=useState<"idle"|"sending"|"ok"|"error">("idle");
  const node=useRef<HTMLDivElement>(null);
  const instance=useRef<{widget:Turnstile;id:string}|null>(null);
  const t=useTranslations("form");
  useEffect(()=>{
    if(!open)return;
    let mounted=true;
    void loadTurnstile().then(widget=>{
      if(mounted&&node.current)instance.current={widget,id:widget.render(node.current,{sitekey:siteKey,action:"contact",callback:setToken,"expired-callback":()=>setToken("")})};
    }).catch(()=>{if(mounted)setState("error");});
    return()=>{mounted=false;if(instance.current)instance.current.widget.remove(instance.current.id);instance.current=null;};
  },[open,siteKey]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!token)return;
    const form=event.currentTarget;
    const values=Object.fromEntries(new FormData(form));
    setState("sending");
    try {
      const result=await fetch(new URL("/api/v1/public/contact",apiOrigin),{method:"POST",headers:{"Content-Type":"application/json","X-MZG-Request":"1"},body:JSON.stringify({...values,product,turnstile:token})});
      if(!result.ok)throw new Error("Submission failed");
      form.reset();setState("ok");
    }catch{setState("error");}
    finally{setToken("");if(instance.current)instance.current.widget.reset(instance.current.id);}
  }
  if(!open)return <button className="button button-secondary" type="button" onClick={()=>setOpen(true)}>{t("open")}</button>;
  return <form className="contact-form" onSubmit={submit}>
    <label>{t("name")}<input name="name" required maxLength={200} autoComplete="name"/></label>
    <label>{t("email")}<input type="email" name="email" required maxLength={254} autoComplete="email"/></label>
    <label>{t("subject")}<input name="subject" required maxLength={200}/></label>
    <label>{t("message")}<textarea name="message" required minLength={10} maxLength={5000}/></label>
    <input name="website" tabIndex={-1} autoComplete="off" hidden/>
    <div ref={node}></div>
    <button className="button button-primary" type="submit" disabled={!token||state==="sending"}>{t("send")}</button>
    <p role="status">{state!=="idle"?t(state):""}</p>
  </form>;
}

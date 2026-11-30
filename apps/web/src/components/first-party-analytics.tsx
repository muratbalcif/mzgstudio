"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAnalyticsChoice } from "./analytics-consent";

const sent = new Set<string>();
export function FirstPartyAnalytics({origin}:{origin:string}){
  const choice=useAnalyticsChoice(), path=usePathname();
  useEffect(()=>{
    if(choice!=="granted")return;
    const product=path.match(/^\/(?:en|tr)\/(?:apps|games|web)\/([^/]+)$/)?.[1];
    const source=document.referrer && new URL(document.referrer).origin!==location.origin?"referral":"direct";
    const platform=matchMedia("(max-width: 760px)").matches?"mobile":"desktop";
    const submit=(type:string)=>{void fetch(new URL("/api/v1/public/events",origin),{method:"POST",keepalive:true,headers:{"Content-Type":"application/json","X-MZG-Request":"1"},body:JSON.stringify({id:crypto.randomUUID(),type,path,product,source,platform})}).catch(()=>{});};
    if (!sent.has(path)){sent.add(path);submit(product?"product_view":"page_view");}
    function onClick(event:MouseEvent){
      if(!product||!(event.target instanceof Element))return;
      const link=event.target.closest("a[data-event]");
      if(link?.getAttribute("data-event"))submit(link.getAttribute("data-event")!);
    }
    document.addEventListener("click",onClick);
    return()=>document.removeEventListener("click",onClick);
  },[choice,path,origin]);
  return null;
}

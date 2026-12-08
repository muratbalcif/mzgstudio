import { lazy, StrictMode, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Activity, Bell, ChevronDown, ChevronRight, ClipboardList, FileText, Gamepad2, Globe, ImageIcon, LayoutDashboard, Mail, Megaphone, Menu, PackageCheck, Search, Settings, Shield, ShoppingBag, Smartphone, SunMoon, Users } from "lucide-react";
import { Button } from "@mzg/ui";
import { api, origin, type Items } from "./api";
import { messages, type Language } from "./strings";
import { LegalEditor } from "./legal-editor";
import { PurchasesPanel } from "./purchases-panel";
import { Dashboard, Workspace } from "./workspace";
import { canWrite, type Role } from "@mzg/shared";
import "./styles.css";
import { isReflexRushHash } from "./reflex-rush/navigation";

const ReflexRushWorkspace = lazy(() => import("./reflex-rush/workspace"));

const sections = {dashboard:LayoutDashboard,apps:Smartphone,games:Gamepad2,web:Globe,media:ImageIcon,stores:PackageCheck,legal:FileText,ads:Megaphone,purchases:ShoppingBag,messages:Mail,analytics:Activity,seo:Search,settings:Settings,users:Users,audit:ClipboardList,publications:Shield} as const;
export type Section=keyof typeof sections;
const query=new QueryClient({defaultOptions:{queries:{retry:false,staleTime:10_000}}});
function getSection():Section{
  const current=location.hash.slice(1);
  if (isReflexRushHash(location.hash)) return "apps";
  return Object.hasOwn(sections,current)?current as Section:"dashboard";
}
function App(){
  const [locale,setLocale]=useState<Language>(()=>localStorage.getItem("mzg-admin-language")==="en"?"en":"tr");
  const [light,setLight]=useState(()=>localStorage.getItem("mzg-admin-theme")==="light");
  const [compact,setCompact]=useState(false), [mobile,setMobile]=useState(false), [section,setSection]=useState(getSection);
  const [hash,setHash]=useState(() => location.hash);
  const [dirty,setDirty]=useState(false), [search,setSearch]=useState(""), [toast,setToast]=useState("");
  const t=messages[locale];
  const profile=useQuery({queryKey:["me"],queryFn:()=>api<{id:string;email:string;role:Role}>("me")});
  const lookup=useQuery({queryKey:["global-search",search],queryFn:()=>api<Items>(`products?q=${encodeURIComponent(search)}&limit=5`),enabled:!!profile.data&&search.trim().length>1});
  const alerts=useQuery({queryKey:["notices"],queryFn:()=>api<{activity:{action:string;resource:string;created_at:string}[]}>("dashboard"),enabled:!!profile.data,refetchInterval:60000});
  useEffect(()=>{
    document.documentElement.lang=locale;document.documentElement.dataset.theme=light?"light":"dark";
    localStorage.setItem("mzg-admin-language",locale);localStorage.setItem("mzg-admin-theme",light?"light":"dark");
  },[locale,light]);
  useEffect(()=>{
    const handle=()=>{setSection(getSection());setHash(location.hash);};window.addEventListener("hashchange",handle);
    return ()=>window.removeEventListener("hashchange",handle);
  },[]);
  useEffect(()=>{
    if(!dirty)return;
    const handle=(event:BeforeUnloadEvent)=>{event.preventDefault();};
    window.addEventListener("beforeunload",handle);return()=>window.removeEventListener("beforeunload",handle);
  },[dirty]);
  useEffect(()=>{if(!toast)return;const timeout=setTimeout(()=>setToast(""),4000);return()=>clearTimeout(timeout);},[toast]);
  function go(next:Section){
    if(dirty && !window.confirm(t.unsaved))return;
    setDirty(false);setMobile(false);setSection(next);location.hash=next;setHash(location.hash);
  }
  const controls=<><Button aria-label={t.theme} onClick={()=>setLight(!light)}><SunMoon size={17}/></Button><Button aria-label={t.language} onClick={()=>setLocale(locale==="tr"?"en":"tr")}>{locale==="tr"?"EN":"TR"}</Button></>;
  if(!profile.data) return <main className="gate">
    <div className="toolbar">{controls}</div>
    <div className="gate-card"><span className="brand-mark">MZ</span><h1>MZG Admin</h1>
      <p>{profile.isPending?t.loading:t.unauthorized}</p>
      {!profile.isPending&&<><Button asChild className="primary"><a href={`${origin}/api/v1/admin/session`}>{t.login}</a></Button><Button onClick={()=>profile.refetch()}>{t.retry}</Button></>}
    </div>
  </main>;
  const access=profile.data;
  return <div className={`shell ${compact?"compact":""}`}>
    <a className="skip" href="#content">{locale==="tr"?"İçeriğe geç":"Skip to content"}</a>
    <aside className={mobile?"sidebar active":"sidebar"}>
      <div className="brand"><span className="brand-mark">MZ</span><strong>MZG Admin</strong></div>
      <nav aria-label={t.menu}>{Object.entries(sections).filter(([name])=>name!=="users"||access.role==="OWNER").map(([key,Icon])=><button key={key} aria-current={section===key?"page":undefined} title={t[key as Section]} onClick={()=>go(key as Section)}>
        <Icon size={17}/><span>{t[key as Section]}</span>
      </button>)}</nav>
    </aside>
    <div className="stage">
      <header className="topbar">
        <Button aria-label={t.menu} onClick={()=>{if(matchMedia("(max-width: 760px)").matches)setMobile(!mobile);else setCompact(!compact);}}><Menu size={19}/></Button>
        <label className="search"><Search size={17}/><span className="sr-only">{t.search}</span><input placeholder={t.search} value={search} onChange={(event)=>setSearch(event.target.value)}/>
          {!!lookup.data?.items.length&&search&&<span className="search-results">{lookup.data.items.map((item)=><button key={String(item.id)} onClick={()=>{go(item.category as Section);setSearch("");}}>{String(item.name)}</button>)}</span>}
        </label>
        <div className="toolbar actions">{controls}
          <details className="pop"><summary aria-label={t.notifications}><Bell size={17}/></summary><div>{alerts.data?.activity?.length ? alerts.data.activity.map((item,index)=><p key={index}>{item.resource} · {item.action}</p>):t.empty}</div></details>
          <details className="pop"><summary aria-label={t.profile}><span className="avatar">{access.email[0].toUpperCase()}</span><ChevronDown size={13}/></summary><div><strong>{access.email}</strong><p>{access.role}</p><a href={import.meta.env.VITE_ACCESS_LOGOUT_URL || "/cdn-cgi/access/logout"}>{t.logout}</a></div></details>
        </div>
      </header>
      <main id="content" tabIndex={-1}>
        <p className="crumb">MZG Admin <ChevronRight size={13}/> {t[section]}</p>
        <div className="title"><h1>{t[section]}</h1>{section==="dashboard"&&canWrite(access.role)&&<Button className="primary" onClick={()=>go("apps")}>{t.new} +</Button>}</div>
        {isReflexRushHash(hash)?<Suspense fallback={<p role="status">{t.loading}</p>}><ReflexRushWorkspace locale={locale} hash={hash}/></Suspense>:section==="dashboard"?<Dashboard t={t} go={go}/>:section==="legal"?<LegalEditor locale={locale} t={t} role={access.role} notify={setToast} dirty={setDirty}/>:section==="purchases"?<PurchasesPanel locale={locale} t={t} role={access.role} notify={setToast}/>:<Workspace key={section} section={section} locale={locale} t={t} role={access.role} notify={setToast} dirty={setDirty}/>}
      </main>
      {toast&&<div role="status" className="toast">{toast}</div>}
    </div>
  </div>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><QueryClientProvider client={query}><App/></QueryClientProvider></StrictMode>);

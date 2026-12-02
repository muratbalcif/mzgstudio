import raw from "./generated-publication.json";
import type { Product, ProductScreenshot } from "../types/product";
import type { ProductLegal } from "./legal/types";
export type SnapshotProduct = Omit<Product,"status"|"order"> & { status:"PUBLISHED"; displayOrder:number; iconAsset?:string; coverAsset?:string; screenshotAssets?:string[] };
type Media = {id:string;alt:ProductScreenshot["alt"];width:number;height:number};
type WebsiteSettings = { studioName?:string; logo?:string; favicon?:string; contactEmail?:string; theme?:"dark"|"light"; defaultLocale?:"en"|"tr"; searchConsole?:string; analyticsEnabled?:boolean; developerLinks?:{google?:string;apple?:string}; hero?:Product["description"]; intro?:Product["description"]; about?:Product["description"]; footer?:Product["description"]; services?:Record<"en"|"tr",{title:string;description:string}[]>; social?:{label:string;url:string}[]; seo?:Product["seo"]; };
export const publication = raw as unknown as null | {id:string;products:SnapshotProduct[];legal:Record<string,ProductLegal>;legalProductNames?:Record<string,string>;media:Media[];settings?:WebsiteSettings;appAds:string};
export const websiteSettings = publication?.settings;

export function snapshotProducts(): Product[] | undefined {
  if (!publication) return;
  const media = new Map(publication.media.map((item)=>[item.id,item]));
  function asset(id?:string):ProductScreenshot|undefined {
    const item=id ? media.get(id) : undefined;
    if(item) return {...item,src:`/products/cms/${item.id}.webp`};
  }
  return publication.products.map((item)=>({
    ...item, status:"published",order:item.displayOrder,
    customIcon:asset(item.iconAsset),cover:asset(item.coverAsset),
    screenshots:[...(item.screenshots ?? []),...(item.screenshotAssets ?? []).map(asset).filter((value)=>value!==undefined)],
  }));
}

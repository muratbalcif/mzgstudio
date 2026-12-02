export const origin = import.meta.env.VITE_API_ORIGIN || (import.meta.env.DEV ? "http://localhost:8787" : "https://api.mzgstudio.com");
export type Row = Record<string, unknown>;
export type Items = { items: Row[]; total?: number };
export const path = (resource:string) => `${origin}/api/v1/admin/${resource}`;
export class ApiError extends Error {
  constructor(code: string, public readonly issues: unknown) { super(code); }
}

export async function api<T>(resource:string, method="GET", payload?:unknown):Promise<T> {
  const multipart=payload instanceof FormData;
  const response=await fetch(path(resource),{method,credentials:"include",headers:{...(method!=="GET"&&{"X-MZG-Request":"1"}),...(!multipart&&payload!==undefined&&{"Content-Type":"application/json"})},body:multipart?payload:payload===undefined?undefined:JSON.stringify(payload)});
  const body=await response.json().catch(()=>null);
  if(!response.ok) throw new ApiError(body?.error ?? `HTTP ${response.status}`, body?.issues);
  return body as T;
}

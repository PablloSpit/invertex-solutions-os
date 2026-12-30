
export const AI_HUB_PROVIDERS=[
 {id:"openrouter",name:"OpenRouter",baseUrl:"https://openrouter.ai/api/v1"},
 {id:"requesty",name:"Requesty",baseUrl:"https://router.requesty.ai/v1"},
 {id:"groq",name:"Groq",baseUrl:"https://api.groq.com/openai/v1"},
 {id:"gemini",name:"Google AI Studio / Gemini",baseUrl:"https://generativelanguage.googleapis.com/v1beta/openai"},
 {id:"cloudflare",name:"Cloudflare Workers AI",baseUrl:"https://api.cloudflare.com/client/v4/accounts/SEU_ACCOUNT_ID/ai/v1"},
 {id:"vercel",name:"Vercel AI Gateway",baseUrl:"https://ai-gateway.vercel.sh/v1"},
 {id:"custom",name:"Outro compatível (OpenAI)",baseUrl:""},
] as const;
export type AiHubProviderId=typeof AI_HUB_PROVIDERS[number]["id"];
export interface AiHubModel{id:string;provider:string;name:string;free:boolean|null;promptPrice:number|null;completionPrice:number|null;enabled:boolean;purpose:string}
export interface AiHubProviderState{id:string;enabled:boolean;baseUrl:string;hasKey:boolean;status:string;lastTest:string|null;priority:number}
export interface AiHubUsage{at:string;provider:string;model:string;ok:boolean;latencyMs:number;promptTokens:number|null;completionTokens:number|null;cost:number|null;error:string|null}
export interface AiHubConfig{providers:AiHubProviderState[];models:AiHubModel[];defaultModel:string;purposeModels:Record<string,string>;maxAttempts:number;timeoutMs:number;usage:AiHubUsage[]}
export function defaultAiHub():AiHubConfig{return{providers:AI_HUB_PROVIDERS.map((p,i)=>({id:p.id,enabled:false,baseUrl:p.baseUrl,hasKey:false,status:"não conectado",lastTest:null,priority:i+1})),models:[],defaultModel:"",purposeModels:{},maxAttempts:3,timeoutMs:30000,usage:[]}}
export function parseAiHub(v:any):AiHubConfig{const d=defaultAiHub();if(!v||typeof v!=="object")return d;return{...d,...v,providers:d.providers.map(p=>({...p,...(v.providers||[]).find((x:any)=>x.id===p.id),hasKey:!!(v.providers||[]).find((x:any)=>x.id===p.id)?.hasKey})),models:Array.isArray(v.models)?v.models:[],usage:Array.isArray(v.usage)?v.usage.slice(0,200):[]}}
export function isPermanentAiError(status:number){return [400,401,403,404,422].includes(status)}

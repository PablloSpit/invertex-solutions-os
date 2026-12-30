import {NextResponse} from "next/server";
import {requireModule} from "@/lib/server/routeGuard";
import {aiAdmin,loadHub,saveHub,saveKey,importModels,chatWithFallback,getKey,providerFetch} from "@/lib/server/aiHub";
async function guard(){const g=await requireModule("configuracoes","admin","InVertex AI Hub");if(!g.ok)return g;if(g.profile.role!=="admin_master")return{ok:false as const,response:NextResponse.json({ok:false,error:"Só administradores."},{status:403})};return{...g,db:aiAdmin()||g.supabase}}
export async function GET(){const g:any=await guard();if(!g.ok)return g.response;const cfg=await loadHub(g.db);const{data}=await g.db.from("settings").select("value").eq("key","ai_connections").maybeSingle();return NextResponse.json({ok:true,config:cfg,legacyAgents:data?.value||{}})}
export async function POST(req:Request){const g:any=await guard();if(!g.ok)return g.response;try{const b=await req.json();let cfg=await loadHub(g.db);
if(b.action==="save"){cfg={...cfg,...b.config,usage:cfg.usage};await saveHub(g.db,cfg)}
else if(b.action==="key"){await saveKey(g.db,b.provider,String(b.key||""));cfg.providers=cfg.providers.map((p:any)=>p.id===b.provider?{...p,hasKey:true,enabled:true,status:"chave cadastrada"}:p);await saveHub(g.db,cfg)}
else if(b.action==="test"||b.action==="import"){const n=await importModels(g.db,cfg,b.provider);await saveHub(g.db,cfg);return NextResponse.json({ok:true,config:cfg,imported:n})}
else if(b.action==="chat"){const r=await chatWithFallback(g.db,cfg,b.messages||[{role:"user",content:String(b.prompt||"Olá")}],b.purpose||"");return NextResponse.json({ok:true,...r,config:await loadHub(g.db)})}
return NextResponse.json({ok:true,config:cfg})}catch(e:any){return NextResponse.json({ok:false,error:e?.message||"Erro"},{status:400})}}

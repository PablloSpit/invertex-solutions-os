import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { requireModule } from "@/lib/server/routeGuard";
import { adminDb, createSignatureLink } from "@/lib/server/contractSignature";
import { draftFromConversation, whatsappContractMessage } from "@/lib/domain/whatsapp-contract";
import { generateContractMarkdown } from "@/lib/domain/contracts";
export const runtime="nodejs";export const dynamic="force-dynamic";
/** IA WhatsApp: lê conversa, monta contrato com serviço/valor e gera link formulário. */
export async function POST(request:Request){
 const guard=await requireModule("contratos","edit","gerar contrato pelo WhatsApp");if(!guard.ok)return guard.response;
 const body=await request.json().catch(()=>({})) as {conversationId?:string};
 if(!body.conversationId)return NextResponse.json({ok:false,error:"Conversa não informada."},{status:400});
 const db=adminDb();if(!db)return NextResponse.json({ok:false,error:"Servidor não configurado."},{status:503});
 const {data:conv}=await db.from("whatsapp_conversations").select("*").eq("id",body.conversationId).eq("owner_profile_id",guard.profile.id).maybeSingle();
 if(!conv)return NextResponse.json({ok:false,error:"Conversa não encontrada para este dono."},{status:404});
 const {data:messages}=await db.from("whatsapp_messages").select("body,transcription,sender,created_at").eq("conversation_id",conv.id).order("created_at",{ascending:true}).limit(200);
 const draft=draftFromConversation((messages??[]).map(m=>m.body??m.transcription??""),conv.summary_budget);
 if(draft.missing.length)return NextResponse.json({ok:false,error:`Falta confirmar na conversa: ${draft.missing.join(", ")}. A IA não inventa valor/serviço.`,missing:draft.missing},{status:422});
 let clientId=conv.client_id as string|null;let lead=null as Record<string,unknown>|null;
 if(conv.lead_id){const r=await db.from("leads").select("*").eq("id",conv.lead_id).maybeSingle();lead=r.data}
 const company=String(conv.company_name??lead?.company_name??conv.contact_name??"Cliente WhatsApp");
 if(!clientId){const {data:client,error}=await db.from("clients").insert({lead_id:conv.lead_id,company_name:company,phone:conv.contact_phone,city:conv.city,email:lead?.email??null,state:lead?.state??null}).select("id").single();if(error)return NextResponse.json({ok:false,error:friendlyError(error.message)},{status:500});clientId=client.id;await db.from("whatsapp_conversations").update({client_id:clientId}).eq("id",conv.id)}
 const sellerName=(guard.profile as unknown as {fullName?:string;full_name?:string}).fullName??(guard.profile as unknown as {full_name?:string}).full_name??"InVertex Solutions";
 const generated=generateContractMarkdown({companyName:company,city:conv.city??String(lead?.city??""),state:String(lead?.state??"")||undefined,email:String(lead?.email??"")||undefined,phone:conv.contact_phone,services:draft.services,domainYears:1,domainMode:draft.domainMode,domainName:draft.domainName,serviceRules:draft.rules,paymentMethod:"Pagamento combinado na conversa (mesmo CPF/CNPJ do formulário)",installments:1,sellerName,issuedAt:new Date().toISOString()});
 if(!generated.ok)return NextResponse.json({ok:false,error:generated.error},{status:422});
 const {data:contract,error}=await db.from("contracts").insert({lead_id:conv.lead_id,client_id:clientId,services:draft.services,items:[],total_amount:draft.total,currency:"BRL",payment_method:"combinado_whatsapp",installments:1,domain_years:draft.domainMode==="included"?1:0,domain_amount:draft.domainMode==="included"?40:0,domain_additional_amount:0,city:conv.city,markdown:generated.value,status:"gerado",created_by:guard.profile.id,sold_by:guard.profile.id}).select("id").single();
 if(error)return NextResponse.json({ok:false,error:friendlyError(error.message)},{status:500});
 const {data:project}=await db.from("projects").insert({client_id:clientId,lead_id:conv.lead_id,contract_id:contract.id,name:company,product:draft.services.map(s=>s.name).join(", "),status:"aguardando_criacao",sold_by:guard.profile.id}).select("id").single(); await db.from("documents").insert({client_id:clientId,project_id:project?.id??null,contract_id:contract.id,title:`Contrato — ${company}`.slice(0,180),category:"contrato",sensitivity:"restrito",portal_visible:false,description:generated.value,created_by:guard.profile.id});
 const link=await createSignatureLink(contract.id,guard.profile.id);if(link.error||!link.token)return NextResponse.json({ok:false,error:link.error??"Falha no link."},{status:500});
 const url=`${new URL(request.url).origin}/assinar/${link.token}`;
 const message=whatsappContractMessage({company,total:draft.total,services:draft.services.map(s=>s.name),domainMode:draft.domainMode,url});
 const {data:settings}=await db.from("whatsapp_settings").select("pilot_approval,emergency_paused").eq("owner_profile_id",guard.profile.id).maybeSingle();
 const pilot=settings?.pilot_approval!==false;
 if(!settings?.emergency_paused)await db.from("whatsapp_messages").insert({owner_profile_id:guard.profile.id,conversation_id:conv.id,direction:"enviada",kind:"texto",body:message,sender:"ia",status:pilot?"sugerida":"aprovada",approved_by:pilot?null:guard.profile.id,approved_at:pilot?null:new Date().toISOString()});
 return NextResponse.json({ok:true,contractId:contract.id,url,message,services:draft.services,total:draft.total,domainMode:draft.domainMode,pilot});
}

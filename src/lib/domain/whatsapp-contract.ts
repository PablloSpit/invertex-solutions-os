import { MAKERS_PACKAGES, makersContractRules, makersPackageForName } from "./makers.ts";
export type DomainMode="included"|"client_owned"|"none";
export interface WhatsappContractDraft{services:{name:string;amount:number}[];total:number;domainMode:DomainMode;domainName?:string;rules:string[];missing:string[]}
const norm=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const money=(s:string)=>{const m=[...s.matchAll(/r\$\s*([\d.]+(?:,\d{2})?)/gi)].map(x=>Number(x[1].replace(/\./g,"").replace(",","."))).filter(v=>v>0);return m.length?m[m.length-1]:null};
export const SERVICE_RULES:Record<string,string[]> = {
 site:["Site responsivo para celular, tablet e computador.","2 alterações gratuitas em até 1 semana após a entrega; depois, alterações são orçadas ou seguem plano contratado.","Garantia de 15 dias para defeitos do escopo."],
 otimizacao:["Otimização do Perfil da Empresa no Google sem garantia de posição ou vendas.","Acesso somente pelo gerenciador; nunca enviar senha.","Mensalidade e ciclo conforme valor contratado."],
 fideliza:["Fideliza/Wallet conforme escopo contratado e regras da carteira digital.","Comércio é responsável por ofertas, pontos e atendimento ao consumidor."],
 nfc:["Placa NFC conforme quantidade contratada; perda/dano após entrega é responsabilidade do cliente."],
 link:["Link inteligente/mini app conforme escopo; dados capturados seguem LGPD e finalidade informada."],
 ...Object.fromEntries(MAKERS_PACKAGES.map((pkg) => [pkg.serviceId, makersContractRules(pkg)])),
};
export function draftFromConversation(messages:string[],summaryBudget?:string|null):WhatsappContractDraft{
 const text=messages.join("\n"),t=norm(text),explicit=money(text)??money(summaryBudget??"");
 const services:{name:string;amount:number}[]=[];const rules:string[]=[];const missing:string[]=[];
 const add=(key:string,name:string,official:number)=>{if(!services.some(s=>s.name===name)){services.push({name,amount:official});rules.push(...SERVICE_RULES[key])}};
 if(/\bsite\b|landing|pagina/.test(t))add("site","Criação de site",explicit??997);
 if(/otimiza|google maps|perfil da empresa|google meu negocio/.test(t))add("otimizacao","Otimização do Perfil da Empresa no Google",explicit??297);
 if(/fideliza|wallet|cartao fidelidade/.test(t))add("fideliza","Fideliza / Wallet",explicit??297);
 if(/\bnfc\b|placa/.test(t))add("nfc","Placa NFC",explicit??85);
 if(/link inteligente|mini app/.test(t))add("link","Link inteligente / Mini app",explicit??0);
 const makersPkg=makersPackageForName(text,explicit?Math.round(explicit*100):null);
 if(makersPkg)add(makersPkg.serviceId,makersPkg.contractName,explicit??makersPkg.monthlyPriceCents/100);
 else if(/makers|social media/.test(t)&&!services.length)missing.push("pacote Makers (Captação R$ 157/mês, Conteúdo R$ 257/mês ou Completo R$ 357/mês)");
 // Valor explícito da conversa prevalece no total quando há 1 serviço.
 const total=services.reduce((a,s)=>a+s.amount,0);
 const clientOwned=/ja tenho (o )?dominio|meu dominio|dominio ja e meu|tenho dominio proprio/.test(t);
 const domainMode:DomainMode=clientOwned?"client_owned":services.some(s=>s.name.includes("site"))?"included":"none";
 const domainName=text.match(/\b[a-z0-9-]+\.(?:com\.br|com|net|org|io|app)\b/i)?.[0];
 if(!services.length)missing.push("serviço");if(total<=0)missing.push("valor oficial confirmado");
 return{services,total,domainMode,domainName,rules,missing};
}
export function whatsappContractMessage(input:{company:string;total:number;services:string[];domainMode:DomainMode;url:string}){
 const total=input.total.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
 const domain=input.domainMode==="client_owned"?"Seu domínio continua seu: você é responsável por renovação, DNS e acessos, e nos concede acesso para configurar.":input.domainMode==="included"?"O domínio do primeiro ano está incluso no contrato.":"";
 return `Preparei seu contrato da InVertex Solutions: ${input.services.join(", ")}, total ${total}. ${domain} Abra o link, preencha seus dados e confira as cláusulas. Atenção: o pagamento deve ser feito no mesmo CPF/CNPJ informado no formulário. Link válido por 15 minutos: ${input.url}`;
}

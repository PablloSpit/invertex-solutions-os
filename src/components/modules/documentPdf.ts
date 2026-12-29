"use client";
/** PDF real gerado no aparelho (canvas A4 -> JPEG -> PDF), sem abrir aba,
 * sem link blob aleatório e sem depender de window.print no WebView. */
export interface PdfDocument { title: string; subtitle?: string; lines: string[]; footer?: string }
const W=1240,H=1754,M=96;
function wrap(ctx:CanvasRenderingContext2D,text:string,max:number){const out:string[]=[];for(const part of text.split("\n")){if(!part){out.push("");continue}let line="";for(const word of part.split(/\s+/)){const t=line?`${line} ${word}`:word;if(ctx.measureText(t).width>max&&line){out.push(line);line=word}else line=t}out.push(line)}return out}
async function logo(){try{const img=new Image();img.src="/brand/icon.png";await img.decode();return img}catch{return null}}
export async function makePdf(doc:PdfDocument):Promise<Blob>{
 const pages:Blob[]=[];const mark=await logo();let canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;let ctx=canvas.getContext("2d")!;let y=0;let page=0;
 const start=()=>{canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;ctx=canvas.getContext("2d")!;ctx.fillStyle="#fff";ctx.fillRect(0,0,W,H);ctx.fillStyle="#0A1628";ctx.fillRect(0,0,W,18);if(mark)ctx.drawImage(mark,M,58,92,92);ctx.fillStyle="#0A1628";ctx.font="800 44px Arial";ctx.fillText("InVertex Solutions",mark?M+118:M,105);ctx.fillStyle="#0057FF";ctx.font="700 25px Arial";ctx.fillText(doc.subtitle??"Documento comercial",mark?M+118:M,143);ctx.strokeStyle="#D7E2F2";ctx.beginPath();ctx.moveTo(M,182);ctx.lineTo(W-M,182);ctx.stroke();y=238;page++};
 const finish=async()=>{ctx.fillStyle="#5B6B82";ctx.font="24px Arial";ctx.fillText(doc.footer??"InVertex Solutions",M,H-58);ctx.fillText(String(page),W-M-20,H-58);pages.push(await new Promise<Blob>((res,rej)=>canvas.toBlob(b=>b?res(b):rej(new Error("PDF")), "image/jpeg",.92)))};
 start();ctx.fillStyle="#0A1628";ctx.font="800 40px Arial";for(const l of wrap(ctx,doc.title,W-2*M)){ctx.fillText(l,M,y);y+=52}y+=18;
 for(const raw of doc.lines){const heading=/^(#|Cláusula|CLÁUSULA|\d+\.)/.test(raw.trim());ctx.font=heading?"800 30px Arial":"27px Arial";ctx.fillStyle=heading?"#0A1628":"#24344D";const lines=wrap(ctx,raw.replace(/^#+\s*/,""),W-2*M);const need=lines.length*40+(raw?14:8);if(y+need>H-110){await finish();start()}for(const l of lines){if(l)ctx.fillText(l,M,y);y+=40}y+=raw?14:8}
 await finish();
 const enc=new TextEncoder();const chunks:Uint8Array[]=[];const offsets:number[]=[];let size=0;const push=(x:Uint8Array|string)=>{const b=typeof x==="string"?enc.encode(x):x;chunks.push(b);size+=b.length};
 const imgs=await Promise.all(pages.map(async p=>new Uint8Array(await p.arrayBuffer())));
 push("%PDF-1.4\n");const total=3+pages.length*3;
 const obj=(n:number,body:string|Uint8Array)=>{offsets[n]=size;push(`${n} 0 obj\n`);push(body);push("\nendobj\n")};
 obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
 obj(2,`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_,i)=>`${4+i*3} 0 R`).join(" ")}] >>`);
 obj(3,"<< /Title (InVertex Solutions) >>");
 pages.forEach((_,i)=>{const p=4+i*3,c=p+1,im=p+2;obj(p,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im${i} ${im} 0 R >> >> /Contents ${c} 0 R >>`);const stream=`q 595 0 0 842 0 0 cm /Im${i} Do Q`;obj(c,`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);offsets[im]=size;push(`${im} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgs[i].length} >>\nstream\n`);push(imgs[i]);push("\nendstream\nendobj\n")});
 const xref=size;push(`xref\n0 ${total+1}\n0000000000 65535 f \n`);for(let i=1;i<=total;i++)push(`${String(offsets[i]).padStart(10,"0")} 00000 n \n`);push(`trailer\n<< /Size ${total+1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF`);
 return new Blob(chunks as BlobPart[],{type:"application/pdf"});
}

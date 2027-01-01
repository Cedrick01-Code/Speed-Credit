import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import qrcode from "qrcode-generator";
import { requireRoles } from "./auth.js";
import { recordAudit } from "./security-db.js";

const DATASETS={
 portfolio:{title:"Loan Portfolio Report",columns:[["loanNumber","Loan #"],["client","Client"],["email","Email"],["phone","Phone"],["principal","Principal (RWF)"],["interestRate","Rate %"],["interest","Interest (RWF)"],["penalties","Penalties (RWF)"],["paid","Paid (RWF)"],["outstanding","Outstanding (RWF)"],["status","Status"],["daysOverdue","Days Overdue"],["startDate","Start"],["endDate","End"]]},
 payments:{title:"Payments Report",columns:[["date","Date"],["loanNumber","Loan #"],["client","Client"],["type","Type"],["installment","Installment"],["amount","Amount (RWF)"],["reference","Reference"],["reason","Reason"]]},
 overdue:{title:"Overdue Accounts Report",columns:[["loanNumber","Loan #"],["client","Client"],["email","Email"],["phone","Phone"],["installment","Installment"],["dueDate","Due Date"],["daysOverdue","Days Overdue"],["bucket","Aging Bucket"],["amountDue","Amount Due (RWF)"],["outstanding","Outstanding (RWF)"],["penalty","Penalty (RWF)"]]},
 customers:{title:"Customer Report",columns:[["name","Name"],["email","Email"],["phone","Phone"],["nationalId","National ID"],["status","Account Status"],["loans","Loans"],["borrowed","Borrowed (RWF)"],["repaid","Repaid (RWF)"],["outstanding","Outstanding (RWF)"],["joined","Joined"]]},
};
const uid=()=>crypto.randomUUID(),now=()=>new Date();
class ReportError extends Error{constructor(status,message){super(message);this.status=status;}}
const json=(data,status=200)=>new Response(JSON.stringify({status:"success",data}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const fail=(e,requestId,stage)=>{const status=Number.isInteger(e?.status)?e.status:500;console.error(JSON.stringify({event:"report_export_failed",requestId,stage,status,errorName:e?.name??"Error",errorMessage:String(e?.message??e).slice(0,1000),stack:typeof e?.stack==="string"?e.stack.slice(0,5000):undefined}));return new Response(JSON.stringify({status:"error",message:status===500?"Report generation failed.":e.message,requestId}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-request-id":requestId}});};
function rangeOf(params){
 const current=now(),preset=params.get("preset"),from=params.get("from"),to=params.get("to");
 if(from&&to){const a=new Date(from),b=new Date(to);if(!Number.isFinite(a.getTime())||!Number.isFinite(b.getTime())||a>b)throw new ReportError(400,"Report date range is invalid.");return {from:a,to:b};}
 let start;
 if(preset==="TODAY")start=new Date(current.getFullYear(),current.getMonth(),current.getDate());
 else if(preset==="THIS_WEEK"){start=new Date(current);start.setDate(current.getDate()-((current.getDay()+6)%7));start.setHours(0,0,0,0);}
 else if(preset==="THIS_MONTH")start=new Date(current.getFullYear(),current.getMonth(),1);
 else if(preset==="LAST_MONTH")return {from:new Date(current.getFullYear(),current.getMonth()-1,1),to:new Date(current.getFullYear(),current.getMonth(),0,23,59,59)};
 else start=new Date(Date.UTC(2000,0,1));
 return {from:start,to:current};
}
const money=(v)=>Number(v??0);
const day=(v)=>new Date(v).toISOString().slice(0,10);
const daysBetween=(a,b)=>Math.max(0,Math.floor((new Date(b).getTime()-new Date(a).getTime())/86400000));
const agingBucket=(n)=>n<=30?"1-30":n<=60?"31-60":n<=90?"61-90":"90+";
async function portfolioRows(db,range){
 const rows=await db.prepare(`SELECT l.*,u.fullName AS clientName,u.email AS clientEmail,u.phone AS clientPhone
  FROM Loan l JOIN User u ON u.id=l.clientId WHERE l.createdAt>=? AND l.createdAt<=? ORDER BY l.createdAt ASC`).bind(range.from.toISOString(),range.to.toISOString()).all();
 const result=[];
 for(const loan of rows.results??[]){
  const schedules=await db.prepare("SELECT * FROM LoanSchedule WHERE loanId=? ORDER BY dueDate").bind(loan.id).all();
  const overdue=(schedules.results??[]).filter(s=>s.status==="OVERDUE"),worst=overdue.reduce((min,s)=>Date.parse(s.dueDate)<Date.parse(min)?s.dueDate:min,overdue[0]?.dueDate??loan.startDate);
  result.push({loanNumber:loan.loanNumber,client:loan.clientName??"—",email:loan.clientEmail??"",phone:loan.clientPhone??"",principal:money(loan.principalAmount),interestRate:loan.interestRate,interest:money(loan.totalInterest),penalties:money(loan.totalPenalties),paid:money(loan.totalPaid),outstanding:money(loan.outstandingBalance),status:loan.status,startDate:day(loan.startDate),endDate:day(loan.endDate),daysOverdue:overdue.length?daysBetween(worst,now()):0,installments:(schedules.results??[]).length});
 }
 return result;
}
async function paymentRows(db,range){
 const rows=await db.prepare(`SELECT t.*,l.loanNumber,u.fullName AS clientName,s.installmentNumber
  FROM LoanTransaction t JOIN Loan l ON l.id=t.loanId JOIN User u ON u.id=l.clientId
  LEFT JOIN LoanSchedule s ON s.id=t.scheduleId
  WHERE t.createdAt>=? AND t.createdAt<=? AND t.type IN ('REPAYMENT','PENALTY','ADJUSTMENT','REVERSAL')
  ORDER BY t.createdAt ASC`).bind(range.from.toISOString(),range.to.toISOString()).all();
 return (rows.results??[]).map(t=>({date:day(t.createdAt),loanNumber:t.loanNumber,client:t.clientName??"—",type:t.type,installment:t.installmentNumber??"—",amount:money(t.amount),reference:t.reference??"",reason:t.reason??""}));
}
async function overdueRows(db){
 const rows=await db.prepare(`SELECT s.*,l.loanNumber,u.fullName AS clientName,u.email AS clientEmail,u.phone AS clientPhone
  FROM LoanSchedule s JOIN Loan l ON l.id=s.loanId JOIN User u ON u.id=l.clientId
  WHERE s.status='OVERDUE' AND s.remainingBalance>0 ORDER BY s.dueDate ASC`).all();
 return (rows.results??[]).map(s=>{const days=daysBetween(s.dueDate,now());return {loanNumber:s.loanNumber,client:s.clientName??"—",email:s.clientEmail??"",phone:s.clientPhone??"",installment:s.installmentNumber,dueDate:day(s.dueDate),daysOverdue:days,bucket:agingBucket(days),amountDue:money(s.amountDue),outstanding:money(s.remainingBalance),penalty:money(s.penaltyAmount)};});
}
export async function customerRows(db,range){
 // Customer reports are cumulative; older customers must not disappear because of the selected period.
 const rows=await db.prepare("SELECT * FROM User WHERE role='CLIENT' ORDER BY createdAt ASC").all();
 const result=[];
 for(const client of rows.results??[]){
  const loans=await db.prepare("SELECT principalAmount,totalPaid,outstandingBalance FROM Loan WHERE clientId=?").bind(client.id).all();
  const list=loans.results??[];
  result.push({name:client.fullName??"—",email:client.email??"",phone:client.phone??"",nationalId:client.nationalId??"",status:client.status,loans:list.length,borrowed:list.reduce((n,l)=>n+money(l.principalAmount),0),repaid:list.reduce((n,l)=>n+money(l.totalPaid),0),outstanding:list.reduce((n,l)=>n+money(l.outstandingBalance),0),joined:day(client.createdAt)});
 }
 return result;
}
async function buildTable(db,dataset,range){
 const spec=DATASETS[dataset],rows=dataset==="portfolio"?await portfolioRows(db,range):dataset==="payments"?await paymentRows(db,range):dataset==="overdue"?await overdueRows(db):await customerRows(db,range);
 const total=(field)=>rows.reduce((n,row)=>n+Number(row[field]??0),0);
 const summary=[{label:"Records",value:rows.length}];
 if(dataset==="portfolio")summary.push({label:"Total loaned",value:total("principal")},{label:"Total repaid",value:total("paid")},{label:"Total outstanding",value:total("outstanding")},{label:"Total penalties",value:total("penalties")});
 else if(dataset==="payments")summary.push({label:"Total movement",value:total("amount")});
 else if(dataset==="overdue")summary.push({label:"Total outstanding",value:total("outstanding")},{label:"Total penalties",value:total("penalty")});
 else summary.push({label:"Total loans",value:total("loans")},{label:"Total borrowed",value:total("borrowed")},{label:"Total repaid",value:total("repaid")},{label:"Total outstanding",value:total("outstanding")});
 return {title:spec.title,subtitle:dataset==="customers"?"All registered customers as of "+day(now()):day(range.from)+" to "+day(range.to),generatedAt:now().toISOString(),columns:spec.columns.map(([key,label])=>({key,label})),rows,summary};
}
function pdfSafe(value){ return String(value??"-").normalize("NFC").replace(/[\r\n\t]+/g," "); }
const FONT_URL="https://raw.githubusercontent.com/google/fonts/d50d12f162efc7bde4ce60f64b03949c56c9f317/ofl/notosans/NotoSans%5Bwdth%2Cwght%5D.ttf";
let fontBytesPromise;
async function loadUnicodeFont(){ if(!fontBytesPromise)fontBytesPromise=(async()=>{ const response=await fetch(FONT_URL,{cf:{cacheTtl:86400}}); if(!response.ok)throw new Error("Unable to load embedded Unicode report font ("+response.status+")."); return new Uint8Array(await response.arrayBuffer()); })(); return fontBytesPromise; }
function fitText(value,font,size,width){
 let chars=Array.from(pdfSafe(value));
 let text=chars.join("");
 if(font.widthOfTextAtSize(text,size)<=width)return text;
 while(chars.length>1&&font.widthOfTextAtSize(chars.join("")+"...",size)>width)chars.pop();
 return chars.join("")+"...";
}
export async function toPdf(table,{reportUrl=null,qrPng=null}={}){
 const pdf=await PDFDocument.create(); pdf.registerFontkit(fontkit); const fontBytes=await loadUnicodeFont(); const font=await pdf.embedFont(fontBytes,{subset:false}),bold=font;
 const pageSize=[842,595],margin=34,usable=pageSize[0]-margin*2,green=rgb(0.03,0.53,0.31),dark=rgb(0.10,0.16,0.13),muted=rgb(0.38,0.44,0.40),pale=rgb(0.93,0.97,0.94),line=rgb(0.84,0.89,0.85);
 const pages=[];let page;
 const text=(target,value,x,y,size=8,face=font,color=dark)=>target.drawText(fitText(value,face,size,usable-(x-margin)),{x,y,size,font:face,color});
 const header=(section)=>{page=pdf.addPage(pageSize);pages.push(page);page.drawRectangle({x:0,y:pageSize[1]-7,width:pageSize[0],height:7,color:green});page.drawRectangle({x:margin,y:pageSize[1]-margin-39,width:34,height:34,color:green});page.drawText("SC",{x:margin+5,y:pageSize[1]-margin-27,size:14,font:bold,color:rgb(1,1,1)});page.drawText("SPEED CREDIT",{x:margin+46,y:pageSize[1]-margin-13,size:12,font:bold,color:green});page.drawText("OFFICIAL FINANCIAL REPORT",{x:margin+46,y:pageSize[1]-margin-27,size:7,font:bold,color:muted});page.drawLine({start:{x:margin,y:pageSize[1]-margin-49},end:{x:pageSize[0]-margin,y:pageSize[1]-margin-49},thickness:0.8,color:line});page.drawText(pdfSafe(table.title),{x:margin,y:pageSize[1]-margin-77,size:17,font:bold,color:dark});page.drawText(pdfSafe(table.subtitle+" | Generated "+table.generatedAt),{x:margin,y:pageSize[1]-margin-94,size:8,font,color:muted});if(section)page.drawText(pdfSafe(section),{x:margin,y:pageSize[1]-margin-115,size:8,font:bold,color:green});};
 const footer=()=>{page.drawLine({start:{x:margin,y:27},end:{x:pageSize[0]-margin,y:27},thickness:0.5,color:line});page.drawText("SPEED CREDIT | CONFIDENTIAL",{x:margin,y:15,size:7,font:bold,color:green});};
 // Executive summary page
 header("PORTFOLIO OVERVIEW");
 const summary=table.summary??[];
 const cardGap=12,cardW=(usable-cardGap)/2,cardH=48,cardTop=pageSize[1]-margin-145;
 summary.forEach((item,index)=>{const col=index%2,row=Math.floor(index/2),x=margin+col*(cardW+cardGap),y=cardTop-row*(cardH+10);page.drawRectangle({x,y:y-cardH,width:cardW,height:cardH,color:pale,borderColor:line,borderWidth:0.6});page.drawText(pdfSafe(item.label),{x:x+12,y:y-17,size:8,font:bold,color:muted});const value=typeof item.value==="number"?new Intl.NumberFormat("en-RW",{maximumFractionDigits:0}).format(item.value):String(item.value);page.drawText(fitText(value,bold,14,cardW-24),{x:x+12,y:y-37,size:14,font:bold,color:green});});
 const overviewY=cardTop-Math.ceil(summary.length/2)*(cardH+10)-20;
 page.drawText("REPORT DETAILS",{x:margin,y:overviewY,size:9,font:bold,color:green});
 page.drawText("Records included: "+String(table.rows.length),{x:margin,y:overviewY-20,size:9,font,color:dark});
 page.drawText("The detailed schedules are separated into readable column groups on the following pages.",{x:margin,y:overviewY-38,size:8,font,color:muted});
 footer();
 // Detail pages: split wide datasets into groups of at most five columns.
 const groupSize=5,rowCapacity=18,columns=table.columns??[];
 for(let first=0;first<columns.length;first+=groupSize){
  const group=columns.slice(first,first+groupSize),groupNumber=Math.floor(first/groupSize)+1,groupCount=Math.ceil(columns.length/groupSize);
  const chunks=Math.max(1,Math.ceil(table.rows.length/rowCapacity));
  for(let chunk=0;chunk<chunks;chunk++){
   header("DETAILS | COLUMN GROUP "+groupNumber+" OF "+groupCount+" | RECORDS "+(table.rows.length?chunk*rowCapacity+1:0)+"-"+Math.min((chunk+1)*rowCapacity,table.rows.length));
   const top=pageSize[1]-margin-137,rowH=19,colW=usable/group.length;
   page.drawRectangle({x:margin,y:top-rowH,width:usable,height:rowH,color:green});
   group.forEach((col,i)=>page.drawText(fitText(col.label,bold,8,colW-14),{x:margin+i*colW+7,y:top-13,size:8,font:bold,color:rgb(1,1,1)}));
   const rows=table.rows.slice(chunk*rowCapacity,(chunk+1)*rowCapacity);
   rows.forEach((row,index)=>{const y=top-(index+1)*rowH;if(index%2===0)page.drawRectangle({x:margin,y:y-rowH+1,width:usable,height:rowH,color:pale});group.forEach((col,i)=>{const raw=row[col.key]??"-";const value=typeof raw==="number"?new Intl.NumberFormat("en-RW",{maximumFractionDigits:0}).format(raw):String(raw);page.drawText(fitText(value,font,7.5,colW-14),{x:margin+i*colW+7,y:y-12,size:7.5,font,color:dark});});page.drawLine({start:{x:margin,y:y-rowH+1},end:{x:margin+usable,y:y-rowH+1},thickness:0.35,color:line});});
   footer();
  }
 }
 if(reportUrl){
  const qr=qrcode(0,"M");qr.addData(reportUrl);qr.make();const count=qr.getModuleCount(),verify=pdf.addPage(pageSize);pages.push(verify);
  verify.drawRectangle({x:0,y:pageSize[1]-7,width:pageSize[0],height:7,color:green});verify.drawRectangle({x:margin,y:pageSize[1]-margin-39,width:34,height:34,color:green});verify.drawText("SC",{x:margin+5,y:pageSize[1]-margin-27,size:14,font:bold,color:rgb(1,1,1)});verify.drawText("SPEED CREDIT | REPORT VERIFICATION",{x:margin+46,y:pageSize[1]-margin-20,size:12,font:bold,color:green});verify.drawText("Scan the QR code to open the online report.",{x:margin,y:pageSize[1]-margin-83,size:11,font,color:dark});
  const qrSize=190,quiet=4,module=qrSize/(count+quiet*2),qrX=margin,qrY=pageSize[1]-margin-315;verify.drawRectangle({x:qrX,y:qrY,width:qrSize,height:qrSize,color:rgb(1,1,1)});for(let row=0;row<count;row++)for(let col=0;col<count;col++)if(qr.isDark(row,col))verify.drawRectangle({x:qrX+(col+quiet)*module,y:qrY+qrSize-(row+quiet+1)*module,width:module,height:module,color:rgb(0,0,0)});
  verify.drawText("Report reference: "+pdfSafe(table.reportReference),{x:margin,y:qrY-22,size:10,font:bold,color:dark});verify.drawText("This secure report link expires 30 days after generation.",{x:margin,y:qrY-41,size:8,font,color:muted});verify.drawText("Online verification: "+pdfSafe(reportUrl),{x:margin,y:qrY-59,size:7,font,color:muted});footer();
 }
 pages.forEach((p,index)=>p.drawText("Page "+(index+1)+" of "+pages.length,{x:pageSize[0]-margin-70,y:15,size:7,font,color:muted}));
 return await pdf.save();
}
function escapeHtml(value){return String(value??"").replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function publicReport(request,env,token){
 if(request.method!=="GET"||!/^[a-f0-9]{64}$/.test(token))throw new ReportError(404,"Report not found or expired.");
 const row=await env.DB.prepare("SELECT payloadJson,expiresAt FROM PublicReport WHERE token=?").bind(token).first();
 if(!row||Date.parse(row.expiresAt)<=Date.now())throw new ReportError(404,"Report not found or expired.");
 const data=JSON.parse(row.payloadJson),headers={"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; style-src 'unsafe-inline'"};
 const bodyRows=data.rows.map(row=>"<tr>"+data.columns.map(col=>"<td>"+escapeHtml(row[col.key]??"—")+"</td>").join("")+"</tr>").join("");
 const summary=data.summary.map(item=>"<li><b>"+escapeHtml(item.label)+":</b> "+escapeHtml(item.value)+"</li>").join("");
 return new Response("<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'><title>"+escapeHtml(data.title)+" · Speed Credit</title><style>body{font:15px system-ui;background:#f3f6f4;color:#17251e;margin:0;padding:22px}.wrap{max-width:1100px;margin:auto;background:white;border:1px solid #dce7df;border-radius:16px;padding:24px;overflow:auto}.brand{color:#07864f;font-weight:800;letter-spacing:.08em}.tag{font-size:12px;color:#66756b}table{border-collapse:collapse;width:100%;margin-top:24px;font-size:13px}td,th{padding:9px;border-bottom:1px solid #e3eae5;text-align:left;white-space:nowrap}th{background:#edf5ef}li{margin:7px 0}.notice{margin-top:20px;color:#69766d;font-size:12px}</style></head><body><main class='wrap'><div class='brand'>SC · SPEED CREDIT</div><p class='tag'>VERIFIED ONLINE REPORT · "+escapeHtml(data.reportReference)+"</p><h1>"+escapeHtml(data.title)+"</h1><p>"+escapeHtml(data.subtitle)+" · Generated "+escapeHtml(data.generatedAt)+"</p><ul>"+summary+"</ul><table><thead><tr>"+data.columns.map(col=>"<th>"+escapeHtml(col.label)+"</th>").join("")+"</tr></thead><tbody>"+bodyRows+"</tbody></table><p class='notice'>This is a read-only online copy. Anyone with this QR code or link can view the report until it expires in 30 days. Verify the report reference with Speed Credit if you suspect tampering.</p></main></body></html>",{headers});
}
export async function handleReportsRequest(request,env,path){
 const requestId=crypto.randomUUID();
 let stage="route";
 try{
  const publicMatch=path.match(/^\/public\/([^/]+)$/);
  if(publicMatch)return await publicReport(request,env,publicMatch[1]);
  stage="authentication";
  const auth=await requireRoles(request,env,["LOAN_ADMIN"]),db=env.DB;
  if(env.API_RATE_LIMITER){stage="rate_limit";const {success}=await env.API_RATE_LIMITER.limit({key:"user:"+auth.user.id});if(!success)throw new ReportError(429,"Too many requests. Please slow down.");}
  stage="validate_request";
  const match=path.match(/^\/([^/]+)(\/export)?$/);
  if(!match)throw new ReportError(404,"Report endpoint not found.");
  const dataset=match[1];if(!Object.hasOwn(DATASETS,dataset))throw new ReportError(404,"Unknown report dataset.");
  const params=new URL(request.url).searchParams,range=rangeOf(params);
  stage="build_report_data";
  const table=await buildTable(db,dataset,range);
  if(!match[2])return json(table);
  const format=(params.get("format")??"pdf").toLowerCase();if(format!=="pdf")throw new ReportError(400,"Reports are available as permission-restricted PDF files.");
  const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
  const reportReference="SC-"+now().toISOString().slice(0,10).replace(/-/g,"")+"-"+token.slice(0,8).toUpperCase();
  const publicUrl=new URL("/api/v1/reports/public/"+token,new URL(request.url).origin).toString();
  const publicPayload={...table,reportReference};
  stage="render_pdf";
  const bytes=await toPdf(publicPayload,{reportUrl:publicUrl});
  if(!(bytes instanceof Uint8Array)||bytes.byteLength<500)throw new Error("PDF renderer returned an empty or invalid document.");
  const createdAt=now().toISOString(),expiresAt=new Date(Date.now()+30*86400000).toISOString();
  stage="store_public_report";
  await db.prepare("DELETE FROM PublicReport WHERE expiresAt<=?").bind(createdAt).run();
  await db.prepare("INSERT INTO PublicReport (token,dataset,payloadJson,createdAt,expiresAt,createdBy) VALUES (?,?,?,?,?,?)").bind(token,dataset,JSON.stringify(publicPayload),createdAt,expiresAt,auth.user.id).run();
  stage="write_audit";
  try{
   await recordAudit(db,{actorId:auth.user.id,action:"REPORT_EXPORTED",category:"REPORT",entityType:"Report",entityId:reportReference,ipAddress:auth.context.ipAddress,userAgent:auth.context.userAgent,metadata:{dataset,from:range.from.toISOString(),to:range.to.toISOString(),rows:table.rows.length,expiresAt,requestId}});
  }catch(auditError){
   console.error(JSON.stringify({event:"report_export_audit_failed",requestId,reportReference,errorName:auditError?.name??"Error",errorMessage:String(auditError?.message??auditError).slice(0,1000),stack:typeof auditError?.stack==="string"?auditError.stack.slice(0,3000):undefined}));
  }
  const filename=dataset+"-"+day(now())+".pdf";
  console.log(JSON.stringify({event:"report_export_succeeded",requestId,reportReference,dataset,rowCount:table.rows.length,pdfBytes:bytes.byteLength}));
  return new Response(bytes,{status:200,headers:{"content-type":"application/pdf","content-disposition":"attachment; filename=\""+filename+"\"","cache-control":"no-store","x-report-reference":reportReference,"x-report-verification-url":publicUrl,"x-request-id":requestId}});
 }catch(error){return fail(error,requestId,stage);}
}

import { PDFDocument, StandardFonts } from "pdf-lib";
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
const fail=(e)=>{const status=Number.isInteger(e?.status)?e.status:500;return new Response(JSON.stringify({status:"error",message:status===500?"Report generation failed.":e.message}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});};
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
async function customerRows(db,range){
 const rows=await db.prepare("SELECT * FROM User WHERE role='CLIENT' AND createdAt>=? AND createdAt<=? ORDER BY createdAt ASC").bind(range.from.toISOString(),range.to.toISOString()).all();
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
 else summary.push({label:"Total borrowed",value:total("borrowed")},{label:"Total repaid",value:total("repaid")});
 return {title:spec.title,subtitle:day(range.from)+" to "+day(range.to),generatedAt:now().toISOString(),columns:spec.columns.map(([key,label])=>({key,label})),rows,summary};
}
function pdfSafe(value){return String(value??"-").normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^\\x20-\\x7e]/g,"?");}
function fitText(text,font,size,width){
 let value=pdfSafe(text);if(font.widthOfTextAtSize(value,size)<=width)return value;
 while(value.length>1&&font.widthOfTextAtSize(value+"…",size)>width)value=value.slice(0,-1);
 return value+"…";
}
export async function toPdf(table){
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const pageSize=[842,595],margin=28,usable=pageSize[0]-margin*2,columns=table.columns;
 const widths=columns.map(()=>usable/columns.length);
 const pages=[];let page,y;
 const addPage=()=>{page=pdf.addPage(pageSize);pages.push(page);y=pageSize[1]-margin;page.drawText(table.title,{x:margin,y,size:16,font:bold});y-=20;page.drawText(table.subtitle+" | Generated "+table.generatedAt,{x:margin,y,size:8,font});y-=24;};
 addPage();
 const rowHeight=18,fontSize=columns.length>11?5.5:columns.length>8?6.5:7.5;
 const drawRow=(values,header=false)=>{
  let x=margin;
  if(y<margin+rowHeight+28)addPage();
  for(let i=0;i<columns.length;i++){
   const w=widths[i];page.drawRectangle({x,y:y-rowHeight+4,width:w,height:rowHeight,borderColor:header?undefined:undefined,borderWidth:0});
   page.drawText(fitText(values[i],header?bold:font,fontSize,w-6),{x:x+3,y:y-10,size:fontSize,font:header?bold:font});
   x+=w;
  }
  page.drawLine({start:{x:margin,y:y-rowHeight+2},end:{x:margin+usable,y:y-rowHeight+2},thickness:0.3});
  y-=rowHeight;
 };
 drawRow(columns.map(c=>c.label),true);
 for(const row of table.rows)drawRow(columns.map(c=>row[c.key]));
 const summary=table.summary??[];
 if(summary.length){y-=10;if(y<margin+70)addPage();page.drawText("Summary",{x:margin,y,size:11,font:bold});y-=18;for(const item of summary){page.drawText(pdfSafe(item.label+": "+(typeof item.value==="number"?new Intl.NumberFormat("en-RW").format(item.value):String(item.value))),{x:margin,y,size:8,font});y-=12;}}
 pages.forEach((p,i)=>p.drawText(`Page ${i+1} of ${pages.length}`,{x:pageSize[0]-margin-65,y:16,size:7,font}));
 return await pdf.save();
}
export async function handleReportsRequest(request,env,path){
 try{
  const auth=await requireRoles(request,env,["LOAN_ADMIN"]),db=env.DB;
  if(env.API_RATE_LIMITER){const {success}=await env.API_RATE_LIMITER.limit({key:"user:"+auth.user.id});if(!success)throw new ReportError(429,"Too many requests. Please slow down.");}
  const match=path.match(/^\/([^/]+)(\/export)?$/);
  if(!match)throw new ReportError(404,"Report endpoint not found.");
  const dataset=match[1];if(!Object.hasOwn(DATASETS,dataset))throw new ReportError(404,"Unknown report dataset.");
  const params=new URL(request.url).searchParams,range=rangeOf(params),table=await buildTable(db,dataset,range);
  if(!match[2])return json(table);
  const format=(params.get("format")??"pdf").toLowerCase();if(format!=="pdf")throw new ReportError(400,"Reports are available as permission-restricted PDF files.");
  await recordAudit(db,{actorId:auth.user.id,action:"REPORT_EXPORTED",category:"REPORT",entityType:"Report",entityId:dataset+":"+format,ipAddress:auth.context.ipAddress,userAgent:auth.context.userAgent,metadata:{from:range.from.toISOString(),to:range.to.toISOString(),rows:table.rows.length}});
  const bytes=await toPdf(table),filename=dataset+"-"+day(now())+".pdf";
  return new Response(bytes,{status:200,headers:{"content-type":"application/pdf","content-disposition":`attachment; filename="${filename}"`,"cache-control":"no-store"}});
 }catch(error){return fail(error);}
}

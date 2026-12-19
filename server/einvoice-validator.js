import {mkdtemp,readFile,writeFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
let root=fileURLToPath(new URL('./einvoice-validator/',import.meta.url)),javaCommand='java';
export function configureEInvoiceRuntime(directory,java){root=directory;javaCommand=java;}
export const EINVOICE_VALIDATOR='KoSIT-1.6.3-XRechnung-2026-08-31';
let running=0;
export async function validateEInvoice(bytes,{directory=root}={}){
 if(!Buffer.isBuffer(bytes)||bytes.length>1024*1024)throw Object.assign(Error('E-Rechnung ist zu groß.'),{status:422});
 if(running>=2)throw Object.assign(Error('Rechnungsprüfung ist ausgelastet. Bitte erneut versuchen.'),{status:503});
 running++;let work;
 try{
  await access(join(directory,'validator.jar'));await access(join(directory,'configuration','scenarios.xml'));
  work=await mkdtemp(join(tmpdir(),'bringness-einvoice-'));await writeFile(join(work,'invoice.xml'),bytes,{mode:0o600});
  await new Promise((resolve,reject)=>{
   const child=spawn(javaCommand,['-Xmx256m','-Djavax.xml.accessExternalDTD=file','-Djavax.xml.accessExternalSchema=file','-Djavax.xml.accessExternalStylesheet=file','-jar',join(directory,'validator.jar'),'-s',join(directory,'configuration','scenarios.xml'),'-r',join(directory,'configuration'),'-o',work,join(work,'invoice.xml')],{stdio:['ignore','ignore','ignore']});
   const timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('VALIDATOR_TIMEOUT'));},15000);
   child.once('error',e=>{clearTimeout(timer);reject(e);});child.once('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('VALIDATOR_REJECTED'));});
  });
  const report=await readFile(join(work,'invoice-report.xml'),'utf8');
  if(!/<(?:\w+:)?accept(?:\s[^>]*)?(?:\s*\/>|>)/.test(report)||/<(?:\w+:)?reject(?:\s|>|\/)/.test(report))throw Error('VALIDATOR_REJECTED');
  return {validator:EINVOICE_VALIDATOR,accepted:true};
 }catch(e){if(e.status)throw e;throw Object.assign(Error(e.message==='VALIDATOR_REJECTED'?'Die E-Rechnung hat die offizielle Prüfung nicht bestanden. Rechnungsdaten prüfen.':'Die offizielle E-Rechnungsprüfung ist momentan nicht verfügbar. Bitte erneut versuchen.'),{status:e.message==='VALIDATOR_REJECTED'?422:503});}
 finally{if(work)await rm(work,{recursive:true,force:true});running--;}
}

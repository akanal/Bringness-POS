import {access,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync,execFileSync} from 'node:child_process';
import {installEInvoiceValidator,fetchPinned} from './install-einvoice-validator.mjs';
import {configureEInvoiceRuntime,validateEInvoice,EINVOICE_VALIDATOR} from './einvoice-validator.js';
import {buildEInvoice} from './einvoice-core.js';
import {invoiceFixture,invoiceExtras} from './ai-tests/einvoice-fixture.mjs';
const installed=fileURLToPath(new URL('./einvoice-validator/',import.meta.url));
const runtimes={
 x64:['https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21.1%2B2/OpenJDK17U-jre_x64_linux_hotspot_17.0.21.1_2.tar.gz','5a092a0bc21de4c3d855480edd7945be9cfe157b38cdb84dac280511893bb009'],
 arm64:['https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21.1%2B2/OpenJDK17U-jre_aarch64_linux_hotspot_17.0.21.1_2.tar.gz','ed968eb2cde06ba38c3d957956cab7faced9181aaeebed4904f89e2e6efa8d11']
};
let ready=false;
export const eInvoiceRuntimeStatus=()=>({ready,validator:EINVOICE_VALIDATOR});
export async function initializeEInvoiceRuntime({forcePortable=false}={}){
 let directory=installed,java='java',cache;
 try{
  const systemJava=!forcePortable&&spawnSync(java,['-version'],{stdio:'ignore',timeout:5000}).status===0;let available=systemJava;
  try{await access(join(directory,'validator.jar'));await access(join(directory,'configuration','scenarios.xml'));}catch{available=false;}
  if(!available){
   if(process.platform!=='linux'||!runtimes[process.arch])throw Error('Unsupported runtime');
   cache=await mkdtemp(join(tmpdir(),'bringness-einvoice-runtime-'));directory=cache;
   await installEInvoiceValidator(directory);
   if(!systemJava){const [url,sha]=runtimes[process.arch],bytes=await fetchPinned(url,sha,60*1024*1024),archive=join(cache,'jre.tar.gz'),jre=join(cache,'jre');
   await mkdir(jre,{mode:0o700});await writeFile(archive,bytes,{mode:0o600});execFileSync('tar',['-xzf',archive,'--strip-components=1','-C',jre],{stdio:'ignore',timeout:30000});await rm(archive);java=join(jre,'bin','java');}
  }
  configureEInvoiceRuntime(directory,java);
  // Synthetic self-check only: no database write, invoice issuance or mail.
  ready=(await validateEInvoice(buildEInvoice(invoiceFixture(),invoiceExtras).xml)).accepted===true;
  return eInvoiceRuntimeStatus();
 }catch{ready=false;if(cache)await rm(cache,{recursive:true,force:true});return eInvoiceRuntimeStatus();}
}

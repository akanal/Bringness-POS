// Public pinned artifacts only; never accepts credentials or customer documents.
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {inflateRawSync} from 'node:zlib';
import {join,dirname} from 'node:path';
export const artifacts=[['validator.jar','https://repo1.maven.org/maven2/org/kosit/validator/1.6.3/validator-1.6.3-standalone.jar','799e64befca97d4080e03608c80b85dd5a5ecc5f4ae4f35d1116ec2855b9a7c9',20*1024*1024],['configuration.zip','https://github.com/itplr-kosit/validator-configuration-xrechnung/releases/download/v2026-08-31/xrechnung-3.0.2-validator-configuration-2026-08-31.zip','2530cd107c414511c5d0462ec10f886910395abfca820db82e83d70bf01221a8',2*1024*1024]];
const downloadFailure=(message,cause)=>Object.assign(Error(message,{cause}),{downloadFailure:true});
async function fetchPinnedOnce(url,sha,limit,fetcher){
 let r;try{r=await fetcher(url,{signal:AbortSignal.timeout(30000)});}catch(e){throw downloadFailure('Public runtime download failed: '+new URL(url).hostname,e);}
 if(!r.ok)throw downloadFailure('Public runtime download HTTP '+r.status+' from '+new URL(url).hostname);
 if(Number(r.headers.get('content-length'))>limit)throw Error('Runtime artifact too large');
 const chunks=[];let size=0;
 try{for await(const chunk of r.body){size+=chunk.length;if(size>limit)throw Error('Runtime artifact too large');chunks.push(Buffer.from(chunk));}}
 catch(e){if(e.message==='Runtime artifact too large')throw e;throw downloadFailure('Public runtime download interrupted: '+new URL(url).hostname,e);}
 const bytes=Buffer.concat(chunks);if(createHash('sha256').update(bytes).digest('hex')!==sha)throw Error('Runtime artifact integrity mismatch');return bytes;
}
export async function fetchPinned(url,sha,limit,fetcher=fetch){
 // The two official Maven Central endpoints serve the same artifact. Never fall back
 // on hash/size/ZIP failures, and retry only bounded public transport failures.
 const parsed=new URL(url),sources=parsed.hostname==='repo1.maven.org'?[url,url.replace('https://repo1.maven.org/','https://repo.maven.apache.org/')]:[url];
 let last;
 for(let attempt=0;attempt<3;attempt++){
  for(const source of sources){try{return await fetchPinnedOnce(source,sha,limit,fetcher);}catch(e){if(!e.downloadFailure)throw e;last=e;}}
  if(attempt<2)await new Promise(resolve=>setTimeout(resolve,250*(attempt+1)));
 }
 throw last;
}
export async function extractConfiguration(bytes,destination){
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65558);i--)if(bytes.readUInt32LE(i)===0x06054b50){end=i;break;}if(end<0)throw Error('Invalid configuration ZIP');
 const count=bytes.readUInt16LE(end+10);let offset=bytes.readUInt32LE(end+16),total=0;if(count>1000)throw Error('Too many ZIP entries');
 for(let i=0;i<count;i++){
  if(bytes.readUInt32LE(offset)!==0x02014b50)throw Error('Invalid ZIP directory');const method=bytes.readUInt16LE(offset+10),compressed=bytes.readUInt32LE(offset+20),length=bytes.readUInt32LE(offset+24),nameLength=bytes.readUInt16LE(offset+28),extraLength=bytes.readUInt16LE(offset+30),commentLength=bytes.readUInt16LE(offset+32),local=bytes.readUInt32LE(offset+42),mode=(bytes.readUInt32LE(offset+38)>>>16)&0xf000;
  const name=bytes.subarray(offset+46,offset+46+nameLength).toString('utf8');offset+=46+nameLength+extraLength+commentLength;
  if(!name||name.includes('\\')||name.startsWith('/')||name.split('/').includes('..')||name.includes('\0')||mode===0xa000)throw Error('Unsafe ZIP path');
  if(name.endsWith('/')){await mkdir(join(destination,name),{recursive:true,mode:0o700});continue;}
  if(length>8*1024*1024||(total+=length)>32*1024*1024)throw Error('Configuration too large');
  if(bytes.readUInt32LE(local)!==0x04034b50)throw Error('Invalid ZIP entry');const start=local+30+bytes.readUInt16LE(local+26)+bytes.readUInt16LE(local+28),data=bytes.subarray(start,start+compressed);
  const result=method===0?data:method===8?inflateRawSync(data,{maxOutputLength:8*1024*1024}):null;if(!result||result.length!==length)throw Error('Invalid ZIP data');
  await mkdir(dirname(join(destination,name)),{recursive:true,mode:0o700});await writeFile(join(destination,name),result,{mode:0o600});
 }
}
export async function installEInvoiceValidator(root,{fetcher=fetch}={}){
 await mkdir(root,{recursive:true,mode:0o700});
 for(const [name,url,sha,limit]of artifacts){const bytes=await fetchPinned(url,sha,limit,fetcher);if(name.endsWith('.zip'))await extractConfiguration(bytes,join(root,'configuration'));else await writeFile(join(root,name),bytes,{mode:0o600});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){await installEInvoiceValidator(process.argv[2]||fileURLToPath(new URL('./einvoice-validator/',import.meta.url)));console.log('Pinned KoSIT XRechnung validator installed.');}

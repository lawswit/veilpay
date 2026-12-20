// Minimal EVM crypto, no dependencies: Keccak-256, secp256k1, RLP,
// legacy EIP-155 signing for BNB Chain (chain 56). Keys stay in memory
// only for the call that needs them and are never logged.
import {randomBytes} from 'node:crypto';

const MASK=(1n<<64n)-1n;
const RC=[0x1n,0x8082n,0x800000000000808an,0x8000000080008000n,0x808bn,0x80000001n,0x8000000080008081n,0x8000000000008009n,0x8an,0x88n,0x80008009n,0x8000000an,0x8000808bn,0x800000000000008bn,0x8000000000008089n,0x8000000000008003n,0x8000000000008002n,0x8000000000000080n,0x800an,0x800000008000000an,0x8000000080008081n,0x8000000000008080n,0x80000001n,0x8000000080008008n];
const R=[[0,36,3,41,18],[1,44,10,45,2],[62,6,43,15,61],[28,55,25,21,56],[27,20,39,8,14]];
const rot=(x,n)=>n===0n?x:((x<<n)|(x>>(64n-n)))&MASK;
function keccakF(s){
 for(let round=0;round<24;round++){
  const c=[],d=[];
  for(let x=0;x<5;x++)c[x]=s[x]^s[x+5]^s[x+10]^s[x+15]^s[x+20];
  for(let x=0;x<5;x++)d[x]=c[(x+4)%5]^rot(c[(x+1)%5],1n);
  for(let x=0;x<5;x++)for(let y=0;y<5;y++)s[x+5*y]^=d[x];
  const b=new Array(25).fill(0n);
  for(let x=0;x<5;x++)for(let y=0;y<5;y++)
   b[y+5*((2*x+3*y)%5)]=rot(s[x+5*y],BigInt(R[x][y]));
  for(let x=0;x<5;x++)for(let y=0;y<5;y++)
   s[x+5*y]=b[x+5*y]^((~b[((x+1)%5)+5*y])&b[((x+2)%5)+5*y]);
  s[0]^=RC[round];
 }
}
export function keccak256(data){
 const rate=136,s=new Array(25).fill(0n);
 const buf=Buffer.isBuffer(data)?data:Buffer.from(data);
 let off=0;
 const absorb=block=>{
  for(let i=0;i<block.length;i++)
   s[(i>>3)]^=BigInt(block[i])<<BigInt(8*(i&7));
  keccakF(s);
 };
 while(off+rate<=buf.length){absorb(buf.subarray(off,off+rate));off+=rate;}
 const last=Buffer.alloc(rate);
 buf.copy(last,0,off);last[buf.length-off]^=0x01;last[rate-1]^=0x80;
 absorb(last);
 const out=Buffer.alloc(32);
 for(let i=0;i<32;i++)out[i]=Number((s[i>>3]>>BigInt(8*(i&7)))&0xffn);
 return out;
}

const P=(1n<<256n)-(1n<<32n)-977n;
const N=0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G={x:0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
 y:0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n};
const mod=(a,m=P)=>((a%m)+m)%m;
function inv(a,m=P){
 let [or,r]=[mod(a,m),m],[os,s]=[1n,0n];
 while(r){const q=or/r;[or,r]=[r,or-q*r];[os,s]=[s,os-q*s];}
 return mod(os,m);
}
const add=(p,q)=>{
 if(!p)return q;if(!q)return p;
 if(p.x===q.x&&mod(p.y+q.y)===0n)return null;
 const l=p.x===q.x&&p.y===q.y?mod(3n*p.x*p.x*inv(2n*p.y)):mod((q.y-p.y)*inv(q.x-p.x));
 const x=mod(l*l-p.x-q.x);
 return {x,y:mod(l*(p.x-x)-p.y)};
};
function mul(k,p=G){
 let r=null,q=p;
 while(k){if(k&1n)r=add(r,q);q=add(q,q);k>>=1n;}
 return r;
}
const toBuf=(v,len=32)=>Buffer.from(v.toString(16).padStart(len*2,'0'),'hex');
export function parsePrivateKey(input){
 const hex=String(input||'').trim().replace(/^0x/i,'');
 if(!/^[0-9a-fA-F]{64}$/.test(hex))throw new Error('Private key must be 64 hex characters.');
 const k=BigInt('0x'+hex);
 if(k===0n||k>=N)throw new Error('Private key out of range.');
 return k;
}
export function generatePrivateKey(){
 for(;;){const k=BigInt('0x'+randomBytes(32).toString('hex'));if(k>0n&&k<N)return k;}
}
export function addressFromKey(k){
 const p=mul(k);
 const hash=keccak256(Buffer.concat([toBuf(p.x),toBuf(p.y)]));
 return '0x'+hash.subarray(12).toString('hex');
}
export function signDigest(k,digest){
 const z=BigInt('0x'+digest.toString('hex'));
 for(;;){
  const r0=BigInt('0x'+randomBytes(32).toString('hex'));
  if(r0===0n||r0>=N)continue;
  const point=mul(r0),r=mod(point.x,N);
  if(r===0n)continue;
  let s=mod(inv(r0,N)*(z+r*k),N);
  if(s===0n)continue;
  let rec=Number(point.y&1n);
  if(s>N/2n){s=N-s;rec^=1;}
  return {r,s,rec};
 }
}
export function publicKeyCompressed(k){
 const p=mul(k);
 return (p.y&1n?'03':'02')+p.x.toString(16).padStart(64,'0');
}
// EIP-191 personal_sign with the bot wallet key.
export function signMessage(k,message){
 const msg=Buffer.from(String(message),'utf8');
 const prefix=Buffer.from(`\x19Ethereum Signed Message:\n${msg.length}`,'utf8');
 const {r,s,rec}=signDigest(k,keccak256(Buffer.concat([prefix,msg])));
 return '0x'+r.toString(16).padStart(64,'0')+s.toString(16).padStart(64,'0')
  +(27+rec).toString(16).padStart(2,'0');
}
export function rlp(items){
 if(Array.isArray(items)){
  const payload=Buffer.concat(items.map(rlp));
  return Buffer.concat([lenPrefix(payload.length,0xc0),payload]);
 }
 const buf=Buffer.isBuffer(items)?items:
  items===0n||items===0?Buffer.alloc(0):
  typeof items==='bigint'?Buffer.from(items.toString(16).padStart(items.toString(16).length%2?'0':'','0'),'hex'):
  Buffer.from(String(items).replace(/^0x/,''),'hex');
 if(buf.length===1&&buf[0]<0x80)return buf;
 return Buffer.concat([lenPrefix(buf.length,0x80),buf]);
}
function lenPrefix(len,offset){
 if(len<56)return Buffer.from([offset+len]);
 const b=Buffer.from(len.toString(16).padStart(len.toString(16).length%2?'0':'','0'),'hex');
 return Buffer.concat([Buffer.from([offset+55+b.length]),b]);
}
export function signLegacyTx(k,{nonce,gasPrice,gasLimit,to,value,data='0x',chainId=56}){
 const fields=[BigInt(nonce),BigInt(gasPrice),BigInt(gasLimit),to,BigInt(value),data];
 const hash=keccak256(rlp([...fields,BigInt(chainId),0n,0n]));
 const {r,s,rec}=signDigest(k,hash);
 const v=BigInt(chainId)*2n+35n+BigInt(rec);
 return '0x'+rlp([...fields,v,r,s]).toString('hex');
}
export function parseUnits(amount,decimals=18){
 const text=String(amount).trim();
 if(!/^\d+(\.\d+)?$/.test(text))throw new Error('Amount must be a positive number.');
 const [whole,frac='']=text.split('.');
 if(frac.length>decimals)throw new Error('Too many decimals.');
 const value=BigInt(whole)*10n**BigInt(decimals)+BigInt(frac.padEnd(decimals,'0')||'0');
 if(value===0n)throw new Error('Amount must be above 0.');
 return value;
}
export function formatUnits(value,decimals=18){
 const v=BigInt(value),base=10n**BigInt(decimals);
 const whole=v/base,frac=(v%base).toString().padStart(decimals,'0').replace(/0+$/,'');
 return frac?`${whole}.${frac}`:`${whole}`;
}

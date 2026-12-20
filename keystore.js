// Local wallet import and encrypted export. Keys stay in this browser.
// Export uses AES-GCM with a PBKDF2-derived key from the user passphrase.
export function normalizePrivateKey(input){
  const k=String(input||'').trim().replace(/^0x/,'');
  if(!/^[0-9a-fA-F]{64}$/.test(k))throw new Error('Private key must be 64 hex characters');
  return '0x'+k.toLowerCase();
}
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function deriveKey(passphrase,salt){
  const material=await crypto.subtle.importKey('raw',enc.encode(passphrase),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:210000,hash:'SHA-256'},
    material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function exportEncryptedKey(privateKey,passphrase){
  if(!passphrase||passphrase.length<8)throw new Error('Passphrase must be at least 8 characters');
  const key=normalizePrivateKey(privateKey);
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const aes=await deriveKey(passphrase,salt);
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},aes,enc.encode(key));
  return JSON.stringify({version:1,kdf:'PBKDF2-SHA256',iterations:210000,
    salt:b64(salt),iv:b64(iv),ciphertext:b64(cipher)},null,2);
}
export async function importEncryptedKey(json,passphrase){
  const data=JSON.parse(json);
  if(data.version!==1)throw new Error('Unsupported keystore version');
  const aes=await deriveKey(passphrase,unb64(data.salt));
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(data.iv)},aes,unb64(data.ciphertext));
  return normalizePrivateKey(dec.decode(plain));
}
export function maskKey(privateKey){
  const k=normalizePrivateKey(privateKey);
  return k.slice(0,6)+'…'+k.slice(-4);
}

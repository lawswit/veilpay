// Token registry for the Veilpay bot: presets like the web app
// (BNB, USDT, USDC, WBNB) plus any custom BEP20 contract address.
// Custom tokens are fetched first (name, symbol, decimals, balance)
// before they can be used for payment or shown in balance.
import {BSC_RPC} from './orders.js';

export const ADDRESS_RE=/^0x[0-9a-fA-F]{40}$/;

export const PRESET_TOKENS=[
 {symbol:'BNB',name:'BNB Chain',address:null,decimals:18,icon:'🟡',native:true},
 {symbol:'USDT',name:'Tether USD',address:'0x55d398326f99059fF775485246999027B3197955',decimals:18,icon:'💵'},
 {symbol:'USDC',name:'USD Coin',address:'0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',decimals:18,icon:'🔵'},
 {symbol:'WBNB',name:'Wrapped BNB',address:'0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',decimals:18,icon:'🟠'},
];
export const PRESET_SYMBOLS=PRESET_TOKENS.map(t=>t.symbol);

export function presetToken(symbol){
 return PRESET_TOKENS.find(t=>t.symbol===String(symbol||'').trim().toUpperCase())||null;
}
export function isCustomTokenInput(input){
 return ADDRESS_RE.test(String(input||'').trim());
}

async function rpc(fetchFn,method,params){
 const res=await fetchFn(BSC_RPC,{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
 if(!res.ok)throw new Error(`BNB Chain RPC HTTP ${res.status}`);
 const j=await res.json();
 if(j.error)throw new Error(j.error.message||'BNB Chain RPC error');
 return j.result;
}
const call=(fetchFn,to,data)=>rpc(fetchFn,'eth_call',[{to,data},'latest']);
export const balanceOfData=owner=>
 '0x70a08231'+owner.slice(2).toLowerCase().padStart(64,'0');

// Decode an ABI string return, with bytes32 fallback (old tokens).
export function decodeAbiString(hex){
 const clean=String(hex||'').replace(/^0x/,'');
 if(!clean)return '';
 const bytes=Buffer.from(clean,'hex');
 let out='';
 if(bytes.length>=64){
  const len=Number(BigInt('0x'+bytes.subarray(32,64).toString('hex')));
  if(len>0&&len<=256&&64+len<=bytes.length)
   out=bytes.subarray(64,64+len).toString('utf8');
 }
 if(!out)out=bytes.toString('utf8').replace(/\0.*$/s,'');
 // Token metadata is attacker-controlled: keep printable, no markdown.
 return out.replace(/[^\x20-\x7e]/g,'').replace(/[`*_~|<>]/g,'').trim();
}

// Fetch name/symbol/decimals (+ balance when owner given) for a
// custom contract. Throws a user-readable error when it is not BEP20.
export async function fetchTokenMeta(fetchFn,address,owner){
 const to=String(address||'').trim();
 if(!ADDRESS_RE.test(to))
  throw new Error('Contract must be a 0x address (40 hex characters).');
 const code=await rpc(fetchFn,'eth_getCode',[to,'latest']);
 if(!code||code==='0x')
  throw new Error('No contract at that address on BNB Chain.');
 let name,symbol,decimalsRaw;
 try{
  [name,symbol,decimalsRaw]=await Promise.all([
   call(fetchFn,to,'0x06fdde03').then(decodeAbiString).catch(()=>''),
   call(fetchFn,to,'0x95d89b41').then(decodeAbiString),
   call(fetchFn,to,'0x313ce567'),
  ]);
 }catch{
  throw new Error('That contract is not a BEP20 token (symbol/decimals failed).');
 }
 const decimals=Number(BigInt(decimalsRaw||'0x0'));
 if(!symbol||!Number.isInteger(decimals)||decimals<0||decimals>36)
  throw new Error('That contract is not a BEP20 token (bad symbol/decimals).');
 const meta={symbol:symbol.slice(0,16),name:(name||symbol).slice(0,48),
  address:to,decimals,icon:'🪙',custom:true};
 if(owner){
  const raw=await call(fetchFn,to,balanceOfData(owner));
  meta.balance=BigInt(raw||'0x0');
 }
 return meta;
}

// Resolve user input: preset symbol, or custom contract (fetched).
export async function resolveToken(fetchFn,input,owner){
 const text=String(input||'').trim();
 const preset=presetToken(text);
 if(preset)return {...preset};
 if(isCustomTokenInput(text))return fetchTokenMeta(fetchFn,text,owner);
 throw new Error(`Token must be ${PRESET_SYMBOLS.join(', ')}, or a custom 0x contract address.`);
}

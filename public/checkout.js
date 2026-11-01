function storageKey(state){return `nexo-cobro:${state.device}:${state.user.id}`;}
export function pendingCheckout(state){const value=localStorage.getItem(storageKey(state));return value?JSON.parse(value):null;}
export async function checkout(rawApi,data,state){
  const key=storageKey(state),pending=pendingCheckout(state),normalized=JSON.parse(JSON.stringify(data));
  if(pending&&JSON.stringify(pending.data)!==JSON.stringify(normalized))throw Error('Hay un cobro sin respuesta. Usa Recuperar cobro antes de iniciar otro.');
  const attempt=pending||{requestId:crypto.randomUUID(),data:normalized};
  localStorage.setItem(key,JSON.stringify(attempt));
  try{const result=await rawApi('sales',{...attempt.data,requestId:attempt.requestId});localStorage.removeItem(key);return result;}
  catch(e){if(e.definitive)localStorage.removeItem(key);throw e;}
}

export function normalizeReceipt(value){
  if(!value||!['boleta','factura'].includes(value.type)||typeof value.name!=='string'||typeof value.document!=='string')throw Error('Datos de comprobante inválidos');
  const receipt={type:value.type,name:value.name.trim(),document:value.document.trim()};
  if(receipt.name.length>100)throw Error('El nombre debe tener como máximo 100 caracteres');
  if(receipt.document&&!new RegExp(receipt.type==='boleta'?'^[0-9]{8}$':'^[0-9]{11}$').test(receipt.document))throw Error(receipt.type==='boleta'?'El DNI debe contener 8 dígitos':'El RUC debe contener 11 dígitos');
  if(receipt.type==='factura'&&!receipt.name&&!receipt.document)throw Error('Para factura debes ingresar el nombre o el RUC');
  return receipt;
}
export function receiptFieldsMarkup(value,esc){return `<h2>Tipo de comprobante</h2><div class="receipt-options" role="group" aria-label="Tipo de comprobante"><button type="button" data-receipt-type="boleta" aria-pressed="${value.type==='boleta'}">▤ Boleta de venta</button><button type="button" data-receipt-type="factura" aria-pressed="${value.type==='factura'}">▤ Factura</button></div><label id="customer-name-label" for="customer-name">Nombre (opcional)</label><input id="customer-name" maxlength="100" value="${esc(value.name)}" placeholder="Nombre del cliente" autocomplete="off" form="payment"><label id="customer-document-label" for="customer-document">DNI (opcional)</label><input id="customer-document" type="text" inputmode="numeric" value="${esc(value.document)}" autocomplete="off" form="payment"><p class="customer-note" id="receipt-rule" aria-live="polite"></p><small>Comprobante interno sin validez tributaria.</small>`;}
export function bindReceiptFields(root,value,onChange=()=>{}){
  const name=root.querySelector('#customer-name'),document=root.querySelector('#customer-document');
  function draw(){const invoice=value.type==='factura';root.querySelectorAll('[data-receipt-type]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.receiptType===value.type)));root.querySelector('#customer-name-label').textContent=invoice?'Nombre o razón social (opcional si ingresas RUC)':'Nombre (opcional)';root.querySelector('#customer-document-label').textContent=invoice?'RUC (opcional si ingresas nombre)':'DNI (opcional)';document.maxLength=invoice?11:8;document.pattern=invoice?'[0-9]{11}':'[0-9]{8}';document.placeholder=invoice?'11 dígitos':'8 dígitos';root.querySelector('#receipt-rule').textContent=invoice?'Ingresa al menos el nombre o el RUC. Puedes completar ambos.':'Nombre y DNI son opcionales.';}
  root.querySelectorAll('[data-receipt-type]').forEach(button=>button.onclick=()=>{if(value.type!==button.dataset.receiptType){value.type=button.dataset.receiptType;value.document='';document.value='';}draw();onChange();});
  name.oninput=()=>{value.name=name.value;onChange();};document.oninput=()=>{value.document=document.value;onChange();};draw();
}

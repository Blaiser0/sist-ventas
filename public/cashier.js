import {normalizeReceipt,receiptFieldsMarkup,bindReceiptFields} from './receipt-fields.js';
// Vista de atención rápida; las ventas siguen usando la misma API transaccional local.
let basket=[], searchText='',received='',receiptData={type:'boleta',name:'',document:''};
export function cashierScreen(state, actions) {
  const {api,refresh,receipt,toast,currency,esc}=actions;
  const products=state.products.filter(p=>p.active);
  let submitting=false;
  const subtotal=()=>basket.reduce((sum,i)=>sum+i.quantity*i.price,0);
  const root=document.querySelector('#content');
  root.innerHTML=`<div class="cashier-heading"><div><span class="cashier-eyebrow">ESTACIÓN DE COBRO</span><h1>Punto de venta</h1><p>Una atención ágil. Cada venta, a salvo.</p></div><div class="cashier-agent"><span class="agent-avatar">${esc(state.user.name.charAt(0))}</span><div><strong>${esc(state.user.name)}</strong><small>Cajero · ${esc(state.user.name.trim().split(/\s+/)[0])}</small></div></div></div>
    <div class="cashier-layout"><div class="cashier-workspace"><section class="cashier-scan panel"><form id="scan"><label class="scan-label" for="search">Código de barras o producto</label><div class="scan-controls"><div class="scan-input"><span aria-hidden="true">▥</span><input id="search" autocomplete="off" value="${esc(searchText)}" placeholder="Escanea un código o escribe para buscar…" aria-label="Código de barras o producto"><kbd>F2</kbd></div><button class="scan-button" aria-label="Buscar o agregar producto" title="Buscar o agregar producto">⌕</button><label class="scan-quantity">Cantidad<input id="scan-quantity" type="number" min="1" max="10000" step="1" value="1"></label></div></form><div id="cashier-results" aria-live="polite"></div></section>
    <section class="panel cashier-detail"><div class="detail-heading"><div><h2>Detalle de la venta</h2><span class="muted" id="basket-count"></span></div><button id="clear" class="clear-sale">Vaciar venta</button></div><div class="cashier-table-wrap"><table class="cashier-table"><thead><tr><th>#</th><th>Código</th><th>Descripción</th><th>Cantidad</th><th>Precio unit.</th><th>Subtotal</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody id="cashier-lines"></tbody></table><div id="cashier-empty" class="cashier-empty"><div>▥</div><h3>Comienza tu siguiente venta</h3><p>Escanea un código o busca un producto.<br>Los productos agregados aparecerán aquí.</p><button id="browse-products">Explorar catálogo</button></div></div><div class="detail-footer"><span>✓ Guardado local al confirmar el cobro</span><span><kbd>F2</kbd> Buscar · <kbd>F8</kbd> Cobrar</span></div></section></div>
    <div class="cashier-checkout"><section class="panel customer-panel">${receiptFieldsMarkup(receiptData,esc)}</section>
    <section class="panel payment-panel"><div class="payment-breakdown"><div><span>Subtotal</span><strong id="cashier-subtotal"></strong></div><small>Precios finales en soles · Sin recargos</small></div><div class="cashier-total"><span>Total a pagar</span><strong id="cashier-total"></strong></div><form id="payment"><label class="received-label" for="cash">Monto recibido <span>S/</span></label><input id="cash" type="number" min="0" max="1000000" step="0.01" value="${esc(received)}" placeholder="0.00" required inputmode="decimal"><div class="cash-shortcuts"><button type="button" data-cash="exact">Monto exacto</button><button type="button" data-cash="2000">S/ 20</button><button type="button" data-cash="5000">S/ 50</button><button type="button" data-cash="10000">S/ 100</button></div><div class="cashier-change"><span>Vuelto</span><strong id="change">S/ 0.00</strong></div><p id="cashier-payment-hint" role="status"></p><button class="cashier-charge" id="checkout"><span>▤</span> Cobrar y emitir comprobante <kbd>F8</kbd></button><p class="checkout-note">La venta se guarda aunque no haya conexión.</p></form></section></div></div>`;
  const search=root.querySelector('#search'),qty=root.querySelector('#scan-quantity'),cash=root.querySelector('#cash');
  function addProduct(id){
    const product=products.find(p=>p.id===id),quantity=Number(qty.value);
    if(!product||!Number.isInteger(quantity)||quantity<1||quantity>10000)return toast('Ingrese una cantidad entera válida');
    const line=basket.find(i=>i.productId===id);
    if((line?.quantity||0)+quantity>product.stock)return toast('Stock local insuficiente');
    if(line)line.quantity+=quantity;else basket.push({productId:id,name:product.name,barcode:product.barcode,price:product.price,quantity});
    searchText='';search.value='';qty.value='1';drawResults();drawBasket();search.focus();
  }
  function drawResults(showAll=false){
    const matches=products.filter(p=>showAll||searchText&&(p.name.toLocaleLowerCase('es').includes(searchText.toLocaleLowerCase('es'))||p.barcode.includes(searchText)));
    const results=root.querySelector('#cashier-results');
    results.innerHTML=matches.length?`<div class="cashier-suggestions">${matches.slice(0,12).map(p=>`<button type="button" data-product="${esc(p.id)}"><div><strong>${esc(p.name)}</strong><small>${esc(p.barcode)} · ${p.stock} disponibles</small></div><b>${currency(p.price)}</b><span>＋</span></button>`).join('')}</div>`:searchText?'<p class="no-matches">No se encontraron productos. Revisa el nombre o código.</p>':'';
    results.querySelectorAll('[data-product]').forEach(b=>b.onclick=()=>addProduct(b.dataset.product));
  }
  function updatePayment(){
    const sum=subtotal(),amount=Math.round(Number(cash.value)*100),missing=Math.max(0,sum-amount);
    root.querySelector('#cashier-subtotal').textContent=currency(sum);root.querySelector('#cashier-total').textContent=currency(sum);root.querySelector('#change').textContent=currency(Math.max(0,amount-sum));
    root.querySelector('#cashier-payment-hint').textContent=basket.length?(missing?`Faltan ${currency(missing)} para completar el pago.`:'Pago completo. Listo para confirmar.'):'Agrega productos para comenzar.';
    root.querySelector('#checkout').disabled=!basket.length;
  }
  function drawBasket(){
    const units=basket.reduce((n,i)=>n+i.quantity,0);
    root.querySelector('#basket-count').textContent=`${basket.length} ${basket.length===1?'producto':'productos'} · ${units} ${units===1?'unidad':'unidades'}`;
    root.querySelector('#cashier-empty').hidden=!!basket.length;
    root.querySelector('#cashier-lines').innerHTML=basket.map((i,n)=>`<tr><td class="line-number">${n+1}</td><td class="line-code">${esc(i.barcode)}</td><td class="line-name">${esc(i.name)}</td><td><input type="number" min="1" max="${products.find(p=>p.id===i.productId)?.stock||0}" step="1" aria-label="Cantidad ${esc(i.name)}" value="${i.quantity}" data-quantity="${esc(i.productId)}"></td><td>${currency(i.price)}</td><td class="line-subtotal">${currency(i.price*i.quantity)}</td><td><button class="remove-line" aria-label="Quitar ${esc(i.name)}" data-delete="${esc(i.productId)}">×</button></td></tr>`).join('');
    root.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{basket=basket.filter(i=>i.productId!==b.dataset.delete);drawBasket();});
    root.querySelectorAll('[data-quantity]').forEach(input=>input.onchange=()=>{const line=basket.find(i=>i.productId===input.dataset.quantity),value=Number(input.value),stock=products.find(p=>p.id===line.productId)?.stock||0;if(!Number.isInteger(value)||value<1||value>stock){toast('Cantidad inválida o stock insuficiente');drawBasket();return;}line.quantity=value;drawBasket();});
    updatePayment();
  }
  search.oninput=()=>{searchText=search.value;drawResults();};
  root.querySelector('#scan').onsubmit=e=>{e.preventDefault();const exact=products.find(p=>p.barcode===search.value.trim());if(exact)addProduct(exact.id);else{searchText=search.value;drawResults(!searchText);}};
  root.querySelector('#browse-products').onclick=()=>{drawResults(true);search.focus();};
  root.querySelector('#clear').onclick=()=>{if(basket.length&&confirm('¿Vaciar los productos de esta venta?')){basket=[];received='';cash.value='';drawBasket();}};
  bindReceiptFields(root,receiptData);
  cash.oninput=()=>{received=cash.value;updatePayment();};
  root.querySelectorAll('[data-cash]').forEach(b=>b.onclick=()=>{cash.value=((b.dataset.cash==='exact'?subtotal():Number(b.dataset.cash))/100).toFixed(2);received=cash.value;updatePayment();});
  root.querySelector('#payment').onsubmit=async e=>{
    e.preventDefault();if(submitting)return;const amount=Math.round(Number(cash.value)*100);
    if(!basket.length)return toast('Agrega al menos un producto');
    if(!Number.isSafeInteger(amount)||amount<subtotal())return toast('El efectivo recibido no cubre el total');
    let receiptDetails;try{receiptDetails=normalizeReceipt(receiptData);}catch(err){toast(err.message);return;}if(!confirm(`¿Confirmar el cobro de ${currency(subtotal())} y emitir ${receiptDetails.type==='factura'?'la factura':'la boleta'} interna?`))return;
    const button=root.querySelector('#checkout');submitting=true;button.disabled=true;
    try{const sale=await api('sales',{items:basket.map(i=>({productId:i.productId,quantity:i.quantity})),cash:amount,discount:0,customer:receiptDetails.name||undefined,receipt:receiptDetails});basket=[];received='';receiptData={type:'boleta',name:'',document:''};searchText='';await refresh();receipt(sale);toast('Venta guardada. Comprobante listo para imprimir.');}
    catch(err){toast(err.message);submitting=false;button.disabled=false;actions.showPending?.();}
  };
  drawResults();drawBasket();
}
export function resetCashier(){basket=[];searchText='';received='';receiptData={type:'boleta',name:'',document:''};}

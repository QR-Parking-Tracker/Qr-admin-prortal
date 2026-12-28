const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const API_BASE=window.API_BASE||'http://localhost:3000/api/';
let me=JSON.parse(sessionStorage.getItem('admin_me')||'null'),timer,scanner,busy=false,toastTimer;

const say=t=>{
  $('msg').textContent=t;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('msg').textContent='',3500);
};

function showPopup({title='Done',message='',type='success',greet=false}){
  const card=$('popupCard');
  card.className=`popup-card is-${type}${greet?' is-greet':''}`;
  $('popupIcon').textContent=type==='error'?'!':type==='info'?'i':greet?'🎉':'✓';
  $('popupTitle').textContent=title;
  $('popupBody').innerHTML=`<p>${esc(message)}</p>`;
  $('popupOverlay').hidden=false;
  $('popupClose').focus();
}

function closePopup(){$('popupOverlay').hidden=true}
$('popupClose').onclick=closePopup;
$('popupOverlay').onclick=e=>{if(e.target===$('popupOverlay'))closePopup()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('popupOverlay').hidden)closePopup()});

async function api(url,body){
  const help='Backend API not reached. Start Qr-Backend-module on http://localhost:3000.';
  let r,d;
  try{
    r=await fetch(API_BASE+url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:me?.token||''},body:body&&JSON.stringify(body)});
    d=await r.json();
  }catch{throw new Error(help+(r?' (status '+r.status+')':''))}
  if(!r.ok){if(r.status===401&&me)logout();throw new Error(d.error)}
  return d;
}

const run=(fn,btn)=>async()=>{
  if(btn)btn.disabled=true;
  try{await fn()}
  catch(e){showPopup({title:'Action Failed',message:e.message,type:'error'})}
  finally{if(btn)btn.disabled=false}
};

function logout(){sessionStorage.removeItem('admin_me');location.reload()}

async function refresh(){
  const d=await api('dashboard'),slots=d.slots,count=s=>slots.filter(x=>x.status===s).length;
  const used=count('OCCUPIED'),pct=slots.length?Math.round(used*100/slots.length):0;
  $('stats').innerHTML=[['Total',slots.length],['Available',count('AVAILABLE')],['Reserved',count('RESERVED')],['Occupied',used],['Paid today','₹'+d.revenue]].map(([k,v])=>`<div class="stat">${k}<b>${v}</b></div>`).join('');
  $('slots').innerHTML=slots.map(s=>`<div class="slot ${s.status}"><b>${esc(s.slot_number)}</b><span class="slot-status">${s.status}</span></div>`).join('');
  $('pct').textContent=pct+'%';
  $('donut').style.background=`conic-gradient(#ef4444 ${pct}%,#22c55e 0)`;
  $('types').textContent=d.types.map(t=>`${t.type}: ${t.n}`).join(' · ')||'No vehicles parked';
  const time=t=>t?new Date(t).toLocaleString():'-';
  $('hist').innerHTML='<tr><th>Vehicle<th>Slot<th>Status<th>Entry<th>Exit<th>Payment<th>Action</tr>'+d.bookings.map(b=>`<tr><td>${esc(b.vehicle_number)}<td>${esc(b.slot_number)}<td>${esc(b.status)}<td>${time(b.start_time)}<td>${time(b.end_time)}<td>${b.amount?`₹${esc(b.amount)} ${esc(b.payment_status)}`:'-'}<td>${b.payment_status==='PENDING'?`<button type="button" data-pay="${b.booking_id}">Mark paid</button>`:''}${b.status==='RESERVED'&&me.role==='admin'?`<button type="button" class="btn-danger" data-cancel="${b.booking_id}">Cancel</button>`:''}</tr>`).join('');
  $('users').innerHTML='<tr><th>Name<th>Email<th>Phone<th>Role</tr>'+d.users.map(u=>`<tr><td>${esc(u.name)}<td>${esc(u.email)}<td>${esc(u.phone||'-')}<td>${esc(u.role)}</tr>`).join('');
}

async function scan(code){
  if(busy)return;busy=true;
  try{
    const res=await api('scan',{code,action:$('action').value});
    $('code').value='';
    await refresh();
    showPopup({title:$('action').value==='entry'?'Entry Recorded':'Exit Recorded',message:res.message,type:'success',greet:true});
  }
  catch(e){showPopup({title:'Scan Rejected',message:e.message,type:'error'})}
  setTimeout(()=>busy=false,3000);
}

$('loginBtn').onclick=run(async()=>{
  const res=await api('login',{email:$('le').value.trim(),password:$('lp').value});
  if(res.role==='driver') throw new Error('Access denied: please use a Staff or Admin account.');
  me=res;
  sessionStorage.setItem('admin_me',JSON.stringify(me));
  start();
  showPopup({title:`Welcome, ${me.name}!`,message:`Signed in to Admin & Gate Portal (${me.role}).`,type:'success',greet:true});
},$('loginBtn'));

$('slotBtn').onclick=run(async()=>{
  const num=$('newSlot').value.trim().toUpperCase();
  await api('slots',{number:num});
  $('newSlot').value='';
  await refresh();
  showPopup({title:'Slot Added',message:`Parking slot ${num} has been added.`,type:'success'});
},$('slotBtn'));

$('codeBtn').onclick=()=>scan($('code').value);

$('camBtn').onclick=run(async()=>{
  if(scanner)return;
  const s=new Html5Qrcode('reader');
  await s.start({facingMode:'environment'},{fps:10,qrbox:220},scan);
  scanner=s;
  say('Camera scanner active');
},$('camBtn'));

$('logout').onclick=logout;

document.addEventListener('click',e=>{
  const {cancel,pay}=e.target.dataset;
  if(cancel){
    run(async()=>{
      await api('cancel/'+cancel,{});
      await refresh();
      showPopup({title:'Booking Cancelled',message:'The reservation was cancelled and the slot is now available.',type:'info'});
    },e.target)();
  }else if(pay){
    run(async()=>{
      await api('pay/'+pay,{});
      await refresh();
      showPopup({title:'Payment Recorded',message:'Payment has been marked as PAID.',type:'success'});
    },e.target)();
  }
});

[['lp','loginBtn'],['code','codeBtn'],['newSlot','slotBtn']].forEach(([inputId,btnId])=>{
  $(inputId).addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$(btnId).click()}});
});

function start(){
  $('login').hidden=true;$('app').hidden=$('logout').hidden=false;$('who').textContent=`${me.name} (${me.role})`;
  $('adminBox').hidden=me.role!=='admin';
  const tick=async()=>{try{await refresh()}catch(e){say(e.message)}timer=setTimeout(tick,3000)};tick();
}

setInterval(()=>$('clock').textContent=new Date().toLocaleTimeString(),1000);
if(me&&me.role!=='driver')start();

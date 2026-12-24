import React,{useState,useEffect,useRef,useMemo} from 'react'
import {doc,getDoc,setDoc,onSnapshot,query,collection,where} from 'firebase/firestore'
import {auth,db} from './firebase'
import PlaceInput from './place'
import {MapLibreMap} from './map/MapLibreMap'
import {playSound} from './sounds'
import {DELIVERABLE} from './data'
// The Aletwende backend is the hub for deliveries. Set VITE_ALETWENDE_API to change it.
export const ALE=(import.meta.env.VITE_ALETWENDE_API||'https://aletwend-render-backend.onrender.com').replace(/\/$/,'')
const K=n=>'K'+Number(n||0).toLocaleString('en-US')
const clock=ms=>new Date(ms).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})
async function post(path,body){
  const t=await auth.currentUser.getIdToken()
  const r=await fetch(ALE+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},body:JSON.stringify(body)})
  const j=await r.json().catch(()=>({}))
  if(!r.ok||j.success===false)throw new Error(j.error||'Something went wrong. Please try again.')
  return j
}
export const askLocation=()=>new Promise((ok,no)=>{
  if(!navigator.geolocation)return no(new Error('This device cannot share its location.'))
  navigator.geolocation.getCurrentPosition(p=>ok({lat:p.coords.latitude,lng:p.coords.longitude}),
    ()=>no(new Error('Please turn on your location (GPS) and allow YapaZed to use it, then try again.')),{enableHighAccuracy:true,timeout:15000,maximumAge:60000})})
export const warmLocation=()=>{askLocation().catch(()=>{})}
export const canDeliver=l=>!!l&&DELIVERABLE.includes(l.cat)&&l.status==='approved'&&!l.sold
const metres=(a,b)=>{const R=6371000,r=x=>x*Math.PI/180,dl=r(b.lat-a.lat),dg=r(b.lng-a.lng),h=Math.sin(dl/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dg/2)**2;return 2*R*Math.asin(Math.sqrt(h))}
export const STATUS={searching:'Looking for a delivery driver…',no_driver:'No driver found',heading_to_seller:'Driver is on the way to the seller',at_seller:'Driver has arrived at the seller',on_the_way:'Item picked up. On the way to the buyer',delivered:'Delivered',completed:'Completed',cancelled:'Cancelled'}
const CAN_CANCEL=['searching','no_driver','heading_to_seller','at_seller']
const PROVIDERS=[['mtn','MTN Mobile Money','#ffcc00'],['airtel','Airtel Money','#e4002b'],['zamtel','Zamtel Kwacha','#1b9e3e'],['card','Card','#5b2eff']]

function Stage({children,full}){
  const [top,setTop]=useState(0)
  useEffect(()=>{if(full)return;const h=document.querySelector('header');setTop(h?Math.round(h.getBoundingClientRect().bottom):0)},[full])
  return <div className="stage" style={{top:full?0:top}}>{children}</div>}

/* ---------- 1. Summary (opens at once, asks the backend for the price, route and times) ---------- */
export function OrderFlow({listingId,uid,buyerId,priv,back,done}){
  const [l,setL]=useState(null),[drop,setDrop]=useState(null),[q,setQ]=useState(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false)
  const [step,setStep]=useState('summary'),[pay,setPay]=useState(null),[edit,setEdit]=useState(false),[text,setText]=useState('')
  useEffect(()=>{getDoc(doc(db,'listings',listingId)).then(s=>setL(s.exists()?{id:s.id,...s.data()}:false))},[listingId])
  const seller=!!l&&l.owner===uid,mode=seller?'seller':'buyer'
  // buyer's address = where the phone is right now (real GPS + street name from the backend). Saved address only if GPS is off.
  const fromGps=async()=>{const p=await askLocation();let address='My current location'
    try{const r=await post('/yz/reverse',p);if(r.address)address=r.address}catch(e){}
    return {...p,address}}
  useEffect(()=>{if(!l||seller||drop)return
    fromGps().then(setDrop).catch(e=>{
      if(priv?.lat&&priv?.lng)setDrop({lat:priv.lat,lng:priv.lng,address:priv.address||'My saved address'})
      else{setErr(e.message);setEdit(true)}})},[l,seller])
  useEffect(()=>{if(seller&&!drop)setEdit(true)},[seller])
  const items=useMemo(()=>l?[{listingId:l.id,quantity:1}]:null,[l])
  useEffect(()=>{setQ(null);setPay(null);if(!items||!drop)return;setErr('');let dead=false
    post('/yz/quote',{mode,dropoff:drop,items}).then(r=>!dead&&setQ(r)).catch(e=>!dead&&setErr(e.message));return()=>{dead=true}},[items,drop&&drop.lat,drop&&drop.lng])
  const confirm=async()=>{setBusy(true);setErr('')
    try{const j=await post('/yz/orders',{mode,buyerId:buyerId||undefined,dropoff:drop,items,paymentId:pay?.paymentId,buyerPhone:priv?.phone||''});done(j.orderId)}
    catch(e){setErr(e.message)}setBusy(false)}
  const markers=useMemo(()=>l?[{id:'p',type:'pickup',lat:l.lat,lng:l.lng},...(drop?[{id:'d',type:'dropoff',lat:drop.lat,lng:drop.lng}]:[]),...(q&&q.driversAvailable?[{id:'v',type:'driver',lat:l.lat,lng:l.lng,vehicleIcon:q.vehicleIcon}]:[])]:[],[l,drop&&drop.lat,drop&&drop.lng,q&&q.driversAvailable,q&&q.vehicleIcon])
  if(l===null)return <Stage><div className="dsheet"><p>Loading…</p></div></Stage>
  if(l===false||!canDeliver(l))return <Stage><div className="dpanel"><p>This item cannot be delivered.</p><button className="dbtn" onClick={back}>Back</button></div></Stage>
  if(step==='pay')return <PayPage q={q} items={items} drop={drop} priv={priv} uid={uid} onBack={()=>setStep('summary')} onPaid={p=>{setPay(p);setStep('summary')}}/>
  const pick={lat:l.lat,lng:l.lng}
  const ready=!!q&&(seller||!!pay)
  return <Stage>
    <div className="dmapfill"><MapLibreMap center={pick} markers={markers} polyline={q?.encodedPolyline||undefined} pickupEta={q?q.etaPickupMin:undefined} arrivalTime={q?clock(q.arriveByMs):undefined} fitBounds/></div>
    <div className="addrbar"><button aria-label="Back" onClick={back}>✕</button><div className="addrscroll"><span>{l.address||l.area||'Item address'}</span><i>→</i><span onClick={()=>setEdit(true)}>{drop?drop.address:'Add delivery address'}</span></div></div>
    {edit&&<div className="dpanel top"><b>{seller?"Buyer's address":'Deliver to'}</b>
      <PlaceInput value={text} placeholder="Start typing the address" onText={setText} onPick={r=>{setDrop({lat:r.lat,lng:r.lon,address:r.formatted});setText(r.formatted);setEdit(false);setErr('')}}/>
      <button className="dbtn alt" onClick={()=>fromGps().then(p=>{setDrop(p);setEdit(false);setErr('')}).catch(e=>setErr(e.message))}>Use my current location</button>
      {priv?.lat&&priv?.lng&&<button className="dbtn alt" onClick={()=>{setDrop({lat:priv.lat,lng:priv.lng,address:priv.address||'My saved address'});setEdit(false);setErr('')}}>Use my saved address</button>}
      {drop&&<button className="dbtn alt" onClick={()=>setEdit(false)}>Done</button>}</div>}
    <div className="dpanel bottom">
      <h3>Payment Summary</h3>
      {q?<>
        <div className="drow"><span>Item price{q.totalKg?` (${q.totalKg} kg)`:''}</span><b>{K(q.itemsTotal)}</b></div>
        <div className="drow"><span>Delivery fee · {q.distanceKm} km</span><b className="purple">{K(q.deliveryFee)}</b></div>
        <hr/><div className="drow big"><span>Total</span><b>K {Number(q.total).toLocaleString('en-US')}</b></div>
        {!q.driversAvailable&&<p className="dnote">No drivers are close right now. We will keep searching after you confirm.</p>}</>
        :<p className="dnote">{err||(drop?'Working out your delivery…':'Add the delivery address to see the price.')}</p>}
      {q&&err&&<p className="dnote red">{err}</p>}
      {!q&&!edit&&(err||drop)&&<button className="dbtn alt" onClick={()=>setEdit(true)}>Change delivery address</button>}
      {seller?<div className="paychip static">Cash on delivery · the buyer pays the driver {q?K(q.total):''}</div>
        :<button className="paychip" disabled={!q} onClick={()=>setStep('pay')}>{pay?`Paid ✓ ${pay.label}`:'Choose how to pay'} <span>⌄</span></button>}
      <button className="dbtn" disabled={!ready||busy} onClick={confirm}>{busy?'Please wait…':'Confirm Order'}</button>
    </div></Stage>}

/* ---------- 2. Payment page ---------- */
function PayPage({q,items,drop,priv,uid,onBack,onPaid}){
  const [prov,setProv]=useState(null),[phone,setPhone]=useState(''),[useSaved,setUseSaved]=useState(null),[state,setState]=useState('pick'),[msg,setMsg]=useState(''),[ask,setAsk]=useState(null)
  const saved=priv?.phone||''
  const go=async(number)=>{setState('wait');setMsg('')
    try{const r=await post('/yz/pay',{provider:prov[0],phone:number,items,dropoff:drop});setState('ok')
      const label=prov[1];const finish=()=>onPaid({paymentId:r.paymentId,label})
      if(number&&number!==saved)setAsk({number,finish});else finish()}
    catch(e){setState('fail');setMsg(e.message)}}
  const saveNumber=async yes=>{if(yes)try{await setDoc(doc(db,'private',uid),{phone:ask.number},{merge:true})}catch(e){};ask.finish()}
  return <Stage full><div className="dpage">
    <div className="dtop"><button onClick={state==='pick'?onBack:()=>{setState('pick');setProv(null)}}>‹</button><b>Pay for your delivery</b></div>
    <p className="dnote">Total to pay: <b>{K(q?.total)}</b>. The money is held safely and only released to the seller after your item is delivered.</p>
    <p className="dnote">Cancelling while we are still looking for a driver gives you <b>everything back</b>. If you cancel after a driver has accepted, a <b>{K(q?.cancelFee)}</b> fee is taken (K2 for YapaZed, K1 for the driver). If the seller or the driver cancels, you get everything back.</p>
    {state==='pick'&&!prov&&PROVIDERS.map(p=><button key={p[0]} className="prov" onClick={()=>{setProv(p);setUseSaved(null)}}><i style={{background:p[2]}}/>{p[1]}<span>›</span></button>)}
    {state==='pick'&&prov&&prov[0]!=='card'&&<div className="dcard"><b>{prov[1]}</b>
      {saved&&useSaved===null?<><p>Do you want to use {saved}?</p><div className="two"><button className="dbtn" onClick={()=>go(saved)}>Yes, use it</button><button className="dbtn alt" onClick={()=>setUseSaved(false)}>Use another</button></div></>
      :<><label>Mobile money number<input value={phone} onChange={e=>setPhone(e.target.value)} inputMode="tel" placeholder="097…"/></label>
        <button className="dbtn" disabled={phone.replace(/\D/g,'').length<9} onClick={()=>go(phone.trim())}>Pay {K(q?.total)}</button></>}
      <p className="dnote">You will get a prompt on your phone to enter your PIN.</p></div>}
    {state==='pick'&&prov&&prov[0]==='card'&&<div className="dcard"><b>Card</b><p className="dnote">Card payments will open soon.</p><button className="dbtn" onClick={()=>go('')}>Continue</button></div>}
    {state==='wait'&&<div className="dcard"><b>Waiting for approval…</b><p className="dnote">Check your phone and enter your PIN.</p></div>}
    {state==='fail'&&<div className="dcard"><b>Payment not completed</b><p className="dnote red">{msg}</p><div className="two"><button className="dbtn" onClick={()=>setState('pick')}>Try again</button><button className="dbtn alt" onClick={onBack}>No, go back</button></div></div>}
    {ask&&<div className="dmodal"><div><b>Save this number?</b><p>Save {ask.number} to your profile so it is filled in next time.</p><div className="two"><button className="dbtn alt" onClick={()=>saveNumber(false)}>No</button><button className="dbtn" onClick={()=>saveNumber(true)}>Yes</button></div></div></div>}
  </div></Stage>}

/* ---------- 3. Delivery: waiting, tracking, finished ---------- */
export function Delivery({id,uid,home}){
  const [d,setD]=useState(null)
  const prev=useRef()
  useEffect(()=>onSnapshot(doc(db,'deliveries',id),s=>setD(s.exists()?{id,...s.data()}:false)),[id])
  useEffect(()=>{if(!d)return;const p=prev.current;prev.current=d.status
    if(p&&p!==d.status){if(d.status==='at_seller')playSound('arrived');if(d.status==='delivered')playSound('delivered')}},[d&&d.status])
  const cancel=async()=>{try{const r=await post('/yz/cancel',{orderId:id});return r}catch(e){alert(e.message)}}
  if(d===null)return <Stage full><div className="dpage"><p className="dnote">Loading…</p></div></Stage>
  if(d===false)return <Stage full><div className="dpage"><p className="dnote">Delivery not found.</p><button className="dbtn" onClick={home}>Home</button></div></Stage>
  if(['searching','no_driver'].includes(d.status))return <Waiting d={d} cancel={cancel} home={home}/>
  if(['heading_to_seller','at_seller','on_the_way'].includes(d.status))return <Tracking d={d} uid={uid} cancel={cancel}/>
  return <Stage full><div className="dpage center">
    <h2>{d.status==='cancelled'?'Delivery cancelled':'Delivered ✓'}</h2>
    {d.status==='cancelled'&&<p className="dnote">{d.cancellationReason||''}{d.refund?` Refund: ${K(d.refund.amount)}${d.refund.fee?` (a ${K(d.refund.fee)} fee was taken)`:''}.`:''}</p>}
    {d.status!=='cancelled'&&<p className="dnote">{d.items?.[0]?.name} · {K(d.total)}</p>}
    <button className="dbtn" onClick={home}>Done</button></div></Stage>}

function useMapBits(d){
  return useMemo(()=>{const pick={lat:d.pickup.lat,lng:d.pickup.lng},drop={lat:d.dropoff.lat,lng:d.dropoff.lng}
    return {pick,drop,markers:[{id:'p',type:'pickup',...pick},{id:'d',type:'dropoff',...drop}]}},[d.pickup.lat,d.pickup.lng,d.dropoff.lat,d.dropoff.lng])}

function Waiting({d,cancel,home}){
  const {pick,markers}=useMapBits(d),[pct,setPct]=useState(0),[conf,setConf]=useState(false),[busy,setBusy]=useState(false)
  useEffect(()=>{if(d.status!=='searching')return;const t=setInterval(()=>setPct(p=>p>=100?0:p+100/30),1000);return()=>clearInterval(t)},[d.status])
  const again=async()=>{setBusy(true);try{await post('/yz/retry',{orderId:d.id})}catch(e){alert(e.message)}setBusy(false)}
  const lost=d.status==='no_driver'
  return <Stage full>
    <div className="dmapfill"><MapLibreMap center={pick} markers={markers} polyline={d.encodedPolyline||undefined} pickupEta={d.etaPickupMin} arrivalTime={d.arriveByMs?clock(d.arriveByMs):undefined} fitBounds/></div>
    <div className="dtop floating"><button className="red" onClick={()=>setConf(true)}>Cancel</button><b>{lost?'No driver found':'Finding driver'}</b><span/></div>
    <div className="dpanel bottom tall">
      {lost?<><h3>We could not find a driver</h3><p className="dnote">No driver accepted this delivery. Please try again.</p><button className="dbtn" disabled={busy} onClick={again}>{busy?'Please wait…':'Try again'}</button></>
      :<><div className="drow"><span>Searching…</span><span>{Math.round(pct)}%</span></div><div className="bar"><i style={{width:pct+'%'}}/></div>
        <h2 className="dest">{d.dropoff.address}</h2></>}
      <div className="drow"><span>{d.items?.[0]?.name}</span><b>{K(d.total)}</b></div>
    </div>
    {conf&&<div className="dmodal"><div><b>Cancel this delivery?</b>{d.paid?<p>You will get all your money back.</p>:null}<div className="two"><button className="dbtn alt" onClick={()=>setConf(false)}>No</button><button className="dbtn red" onClick={async()=>{setConf(false);const r=await cancel();if(r)home()}}>Yes, cancel</button></div></div></div>}
  </Stage>}

function Tracking({d,uid,cancel}){
  const {pick,drop,markers}=useMapBits(d),[open,setOpen]=useState(false),[conf,setConf]=useState(false)
  const s=d.status,pos=d.driverLocation,dr=d.driver||{}
  const toSeller=s!=='on_the_way'
  // minutes left: scale the route time by how much of the straight-line distance is still ahead
  const mins=useMemo(()=>{
    if(!pos)return toSeller?(d.pickupEtaMin||d.etaPickupMin||5):d.durationMinutes
    if(toSeller){const full=d.pickupRouteMs&&d.pickupEtaMin?d.pickupEtaMin:d.etaPickupMin||5;const dist=metres(pos,pick);return Math.max(1,Math.min(full,Math.round(dist/1000*2.5)))}
    const total=Math.max(1,metres(pick,drop));return Math.max(1,Math.round(d.durationMinutes*Math.min(1,metres(pos,drop)/total)))},[pos&&pos.lat,pos&&pos.lng,s])
  const lineMain=s==='on_the_way'?d.encodedPolyline:(d.pickupPolyline||d.encodedPolyline)
  const arrive=Date.now()+(s==='on_the_way'?mins:mins+d.durationMinutes)*60000
  const mk=useMemo(()=>toSeller?[markers[0]]:[markers[1]],[toSeller,markers])
  const title=s==='at_seller'?'Your driver is at the seller':s==='on_the_way'?`${mins} min${mins===1?'':'s'} to you`:`${mins} min${mins===1?'':'s'} away`
  const name=[dr.color,dr.brand,dr.model].filter(Boolean).join(' ')
  const it=d.items?.[0]||{}
  const seller=d.sellerId===uid
  const canCancel=CAN_CANCEL.includes(s)
  const fee=!seller&&d.paid&&['heading_to_seller','at_seller'].includes(s)?d.cancelFee:0
  const contact=()=>alert('Calling and messaging your driver is being connected. For now, use the number the driver shares on arrival.')
  return <Stage full>
    <div className="dmapfill"><MapLibreMap center={pick} markers={mk} polyline={lineMain||undefined} arrivalTime={clock(arrive)} driverPosition={pos?{lat:pos.lat,lng:pos.lng}:undefined} vehicleIcon={dr.vehicleIcon||d.vehicleIcon||undefined} fitBounds={!pos}/></div>
    <div className={'sheetp'+(open?' open':'')}>
      <div className="grab" onClick={()=>setOpen(o=>!o)} onTouchStart={e=>{e.currentTarget._y=e.touches[0].clientY}} onTouchEnd={e=>{const dy=e.changedTouches[0].clientY-(e.currentTarget._y||0);if(dy<-30)setOpen(true);else if(dy>30)setOpen(false)}}><i/></div>
      <div className="sbody">
        <h2 className="mins">{title}</h2>
        <div className="dcard drv"><div className="av">{dr.photo?<img src={dr.photo} alt=""/>:<span>{(dr.name||'D')[0]}</span>}{dr.rating?<em>★ {Number(dr.rating).toFixed(1)}</em>:null}</div>
          <div className="info"><b>{dr.plate||'—'}</b><span>{name||'Delivery vehicle'}</span><strong>{dr.name||'Your driver'}</strong></div>
          {(dr.carImage||dr.vehicleIcon)&&<img className="car" src={dr.carImage||('/cars/'+dr.vehicleIcon+'.png')} alt=""/>}</div>
        <div className="dcard msgrow"><span>Message or call your driver</span><button onClick={contact} aria-label="Message">💬</button><button onClick={contact}>📞 Call driver</button></div>
        <h4>My route</h4>
        <div className="route"><i className="dot"/><span>{d.pickup.address||'Item address'}</span></div>
        <div className="route"><i className="pin"/><span>{d.dropoff.address}</span></div>
        <h4>Item</h4>
        <div className="drow it">{it.image&&<img src={it.image} alt=""/>}<span>{it.name} × {it.quantity||1}</span><b>{K(it.price)}</b></div>
        <div className="drow"><span>Delivery fee</span><b>{K(d.deliveryFee)}</b></div>
        <h4>Payment method</h4>
        <div className="dcard pm"><div><b>{d.mode==='seller'?'Cash':'Paid'}</b><small>{d.mode==='seller'?'Pay the driver on arrival':'Held until delivered'}</small></div><b className="big">{K(d.total)}</b></div>
        {canCancel&&<><button className="dbtn outline red" onClick={()=>setConf(true)}>Cancel delivery</button>
          {fee>0&&<p className="dnote">A driver has accepted, so cancelling now costs {K(fee)}.</p>}</>}
      </div></div>
    {conf&&<div className="dmodal"><div><b>Cancel this delivery?</b><p>{fee>0?`A driver has already accepted, so ${K(fee)} will be taken and the rest refunded.`:seller?'The buyer gets everything back.':'You will get all your money back.'}</p><div className="two"><button className="dbtn alt" onClick={()=>setConf(false)}>No</button><button className="dbtn red" onClick={async()=>{setConf(false);await cancel()}}>Yes, cancel</button></div></div></div>}
  </Stage>}

/* ---------- 4. My deliveries ---------- */
const day=ms=>new Date(ms).toLocaleDateString([],{weekday:'short',day:'numeric',month:'short'})
export function MyDeliveries({uid,open}){
  const [a,setA]=useState(null)
  useEffect(()=>onSnapshot(query(collection(db,'deliveries'),where('members','array-contains',uid)),s=>setA(s.docs.map(x=>({id:x.id,...x.data()})))),[uid])
  const ms=x=>x.createdAt?.toMillis?x.createdAt.toMillis():x.searchStartedMs||0
  const groups=useMemo(()=>{if(!a)return[];const n=new Date(),t0=new Date(n.getFullYear(),n.getMonth(),n.getDate()).getTime(),w0=t0-6*864e5,m0=new Date(n.getFullYear(),n.getMonth(),1).getTime()
    const g={'Today':[],'This week':[],'This month':[],'Earlier':[]}
    ;[...a].sort((x,y)=>ms(y)-ms(x)).forEach(x=>{const t=ms(x);(t>=t0?g['Today']:t>=w0?g['This week']:t>=m0?g['This month']:g['Earlier']).push(x)})
    return Object.entries(g).filter(e=>e[1].length)},[a])
  return <div className="mydel"><h1>My deliveries</h1>{a&&!a.length&&<p className="empty">No deliveries yet.</p>}
    {groups.map(([name,list])=><section key={name}><h3>{name}</h3>{list.map(x=><button key={x.id} className="delrow" onClick={()=>open(x.id)}>
      {x.items?.[0]?.image?<img src={x.items[0].image} alt=""/>:<span className="ph"/>}
      <span className="t"><b>{x.items?.[0]?.name||'Delivery'}</b><small>{day(ms(x))} · {clock(ms(x))}</small><small>{x.pickup?.address} → {x.dropoff?.address}</small></span>
      <span className="r"><b>{K(x.total)}</b><em className={x.status}>{STATUS[x.status]?.split('.')[0]&&(x.status==='delivered'||x.status==='completed'?'Delivered':x.status==='cancelled'?'Cancelled':'In progress')}</em></span></button>)}</section>)}</div>}

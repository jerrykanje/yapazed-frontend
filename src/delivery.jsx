import React,{useState,useEffect} from 'react'
import {doc,getDoc,onSnapshot,query,collection,where} from 'firebase/firestore'
import {auth,db} from './firebase'
import PlaceInput from './place'
// The Aletwende backend is the hub for deliveries. Set VITE_ALETWENDE_API to change it.
export const ALE=(import.meta.env.VITE_ALETWENDE_API||'https://aletwend-render-backend.onrender.com').replace(/\/$/,'')
const K=n=>'K'+Number(n||0).toLocaleString('en-US')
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
// Called once after sign-in so the phone location is ready before buying or listing.
export const warmLocation=()=>{askLocation().catch(()=>{})}
export const VEHICLES=[['delivery_bicycle','Bicycle'],['delivery_motorbike','Motorbike'],['delivery_car','Car']]
export const STATUS={searching:'Looking for a delivery driver…',heading_to_seller:'Driver is on the way to the seller',at_seller:'Driver has arrived at the seller',on_the_way:'Item picked up. On the way to the buyer',delivered:'Delivered',completed:'Completed',cancelled:'Cancelled'}
const CAN_CANCEL=['searching','heading_to_seller','at_seller']

// Delivery request. Seller opens it from a chat (buyerId given). Buyer opens it from a listing.
export function DeliverySheet({listingId,uid,buyerId,priv,onClose,onDone}){
  const [l,setL]=useState(null),[vehicle,setVehicle]=useState('delivery_motorbike'),[drop,setDrop]=useState(null),[text,setText]=useState(''),[quote,setQuote]=useState(null),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[phone,setPhone]=useState(priv?.phone||'')
  useEffect(()=>{getDoc(doc(db,'listings',listingId)).then(s=>setL(s.exists()?{id:s.id,...s.data()}:false))},[listingId])
  const seller=l&&l.owner===uid,mode=seller?'seller':'buyer'
  useEffect(()=>{if(!seller&&priv?.lat&&priv?.lng&&!drop){setDrop({lat:priv.lat,lng:priv.lng,address:priv.address||''});setText(priv.address||'')}},[seller,priv])
  useEffect(()=>{setQuote(null);if(!l||!drop)return;if(!l.lat||!l.lng){setMsg('This listing has no pickup location, so a delivery cannot be priced.');return}
    setMsg('');let dead=false
    post('/yz/quote',{mode,vehicle,pickup:{lat:l.lat,lng:l.lng,address:l.address},dropoff:drop,items:[{listingId:l.id,quantity:1}]}).then(q=>!dead&&setQuote(q)).catch(e=>!dead&&setMsg(e.message))
    return()=>{dead=true}},[l,drop,vehicle])
  const useMine=async()=>{try{const p=await askLocation();setDrop({...p,address:'My current location'});setText('My current location')}catch(e){setMsg(e.message)}}
  const confirm=async()=>{setBusy(true);setMsg('')
    try{const j=await post('/yz/orders',{mode,vehicle,buyerId:buyerId||undefined,buyerPhone:phone,dropoff:drop,items:[{listingId:l.id,quantity:1}]});onDone(j.orderId)}
    catch(e){setMsg(e.message)}setBusy(false)}
  if(l===null)return <div className="sheet"><p>Loading…</p></div>
  if(l===false)return <div className="sheet"><p>This listing is no longer available.</p><button className="btn" onClick={onClose}>Close</button></div>
  return <div className="sheet"><h2>{seller?'Request a delivery':'Order a delivery'}</h2>
    <p><b>{l.title}</b> · {K(l.price)}</p>
    <label>Delivery vehicle<select value={vehicle} onChange={e=>setVehicle(e.target.value)}>{VEHICLES.map(v=><option key={v[0]} value={v[0]}>{v[1]}</option>)}</select></label>
    <label>Deliver to<PlaceInput value={text} placeholder="Buyer's address" onText={t=>{setText(t);setDrop(null)}} onPick={r=>{setDrop({lat:r.lat,lng:r.lon,address:r.formatted});setText(r.formatted)}}/></label>
    <button className="btn alt" onClick={useMine}>Use my current location</button>
    <label>Buyer's mobile number<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="097…" inputMode="tel"/></label>
    {quote&&<div className="note"><div>Item: <b>{K(quote.itemsTotal)}</b></div><div>Delivery fee ({quote.distanceKm} km): <b>{K(quote.deliveryFee)}</b></div><div>Total the buyer pays: <b>{K(quote.total)}</b></div>
      {seller?<small>The buyer pays the driver in cash when the item arrives. YapaZed's fee of {K(quote.platformFee)} is taken from the seller's sale.</small>:<small>Paying in advance is not open yet. If you want delivery, message the seller and ask them to request it for you.</small>}</div>}
    {msg&&<p className="note">{msg}</p>}
    <div className="two"><button className="btn alt" onClick={onClose}>Close</button><button className="btn" disabled={!quote||busy||(!seller)} onClick={confirm}>{busy?'Please wait…':'Confirm order'}</button></div></div>}

export function Delivery({id,uid,back}){
  const [d,setD]=useState(null),[busy,setBusy]=useState(false)
  useEffect(()=>onSnapshot(doc(db,'deliveries',id),s=>setD(s.exists()?s.data():false)),[id])
  if(d===null)return <p>Loading…</p>
  if(d===false)return <p>Delivery not found.</p>
  const cancel=async()=>{if(!confirm('Cancel this delivery?'))return;setBusy(true);try{await post('/yz/cancel',{orderId:id})}catch(e){alert(e.message)}setBusy(false)}
  const seller=d.sellerId===uid
  return <div className="form"><h2>Delivery</h2><p className="banner">{STATUS[d.status]||d.status}</p>
    {d.driver&&<p>Driver: <b>{d.driver.name||'Driver'}</b>{d.driver.vehicle?' · '+d.driver.vehicle:''}{d.driver.plate?' · '+d.driver.plate:''}</p>}
    {d.driverLocation&&d.status!=='delivered'&&d.status!=='completed'&&<p><a href={'https://www.google.com/maps?q='+d.driverLocation.lat+','+d.driverLocation.lng} target="_blank" rel="noreferrer">See the driver on the map</a></p>}
    {(d.items||[]).map((i,n)=><p key={n}>{i.name} × {i.quantity} · {K(i.price)}</p>)}
    <p>Delivery fee: {K(d.deliveryFee)} · Total: {K(d.total)}</p>
    {d.mode==='seller'&&<p className="note">{seller?'The buyer pays the driver '+K(d.collectFromBuyer)+' in cash on arrival.':'Pay the driver '+K(d.collectFromBuyer)+' in cash when the item arrives.'}</p>}
    {CAN_CANCEL.includes(d.status)&&<button className="btn alt" disabled={busy} onClick={cancel}>Cancel delivery</button>}
    <button className="btn alt" onClick={back}>Back</button></div>}

export function MyDeliveries({uid,open}){
  const [a,setA]=useState([])
  useEffect(()=>onSnapshot(query(collection(db,'deliveries'),where('members','array-contains',uid)),s=>setA(s.docs.map(x=>({id:x.id,...x.data()})))),[uid])
  return <div className="form"><h2>My deliveries</h2>{a.length===0&&<p>No deliveries yet.</p>}
    {a.map(x=><button key={x.id} className="row" onClick={()=>open(x.id)}><span>{(x.items&&x.items[0]?.name)||'Delivery'}<br/><small>{STATUS[x.status]||x.status} · {K(x.total)}</small></span></button>)}</div>}

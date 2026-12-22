import React,{useState,useEffect} from 'react'
const KEY='8d0450d96b5748e89e46afaaf976f890'
export const areaOf=r=>r.suburb||r.district||r.village||r.name||r.city||r.town||''
export const townOf=r=>r.city||r.town||r.village||r.county||r.state||''
export default function PlaceInput({value,onText,onPick,...props}){
const [list,setList]=useState([]),[open,setOpen]=useState(false)
useEffect(()=>{setList([]);if(!open||value.trim().length<3)return;const c=new AbortController(),t=setTimeout(()=>fetch('https://api.geoapify.com/v1/geocode/autocomplete?format=json&filter=countrycode:zm&limit=5&text='+encodeURIComponent(value)+'&apiKey='+KEY,{signal:c.signal}).then(r=>r.json()).then(d=>setList(d.results||[])).catch(()=>{}),300);return()=>{clearTimeout(t);c.abort()}},[value,open])
return <div className="place"><input {...props} value={value} autoComplete="off" onChange={e=>{setOpen(true);onText(e.target.value)}}/>
{open&&list.length>0&&<div className="sugg">{list.map(r=><button type="button" key={r.place_id} onClick={()=>{setOpen(false);onPick(r)}}>{r.formatted}</button>)}<small>Powered by Geoapify</small></div>}</div>}

import {useState,useEffect} from 'react'
// Dark mode follows the phone's clock: on at 18:00, off at 06:00.
// A manual choice lasts until the next of those two times. Saved on this phone only.
const NIGHT_FROM=18, DAY_FROM=6, KEY='yz-theme'
let choice=null
try{choice=JSON.parse(localStorage.getItem(KEY))}catch{}
const listeners=new Set()
const now=()=>{const d=new Date(),h=d.getHours(),night=h>=NIGHT_FROM||h<DAY_FROM
  const day=new Date(d);if(h<DAY_FROM)day.setDate(day.getDate()-1)
  return{night,period:day.toDateString()+(night?'-night':'-day')}}
export const isDark=()=>{const t=now();return choice&&choice.period===t.period?choice.dark:t.night}
const apply=()=>{const d=isDark();document.documentElement.classList.toggle('dark',d);listeners.forEach(f=>f(d))}
export const setDark=dark=>{choice={dark,period:now().period};try{localStorage.setItem(KEY,JSON.stringify(choice))}catch{};apply()}
apply()
setInterval(apply,30000)
document.addEventListener('visibilitychange',apply)
export function useDark(){const[d,set]=useState(isDark);useEffect(()=>{listeners.add(set);set(isDark());return()=>listeners.delete(set)},[]);return d}

import React,{useEffect,useState} from 'react'
import {doc,updateDoc} from 'firebase/firestore'
import {auth,db} from './firebase'
import {Capacitor} from '@capacitor/core'
// Your Render backend address (no slash at the end)
export const API=(import.meta.env.VITE_ALETWENDE_API||'https://aletwend-render-backend.onrender.com').replace(/\/$/,'')
let ctx
// replace public/audio/call.mp3 with your own sound
const ringtone=new Audio('/audio/call.mp3');ringtone.loop=true
addEventListener('pointerdown',()=>{if(!ringtone.paused)return;ringtone.muted=true;ringtone.play().then(()=>{ringtone.pause();ringtone.muted=false}).catch(()=>{ringtone.muted=false})},{once:true})
const audio=()=>{ctx??=new(window.AudioContext||window.webkitAudioContext)();ctx.resume();return ctx}
addEventListener('pointerdown',audio) // browsers only allow sound after a tap or click
function tone(freqs,bursts,every){
const c=audio(),nodes=[]
const play=()=>bursts.forEach(([at,len])=>freqs.forEach(f=>{const o=c.createOscillator(),g=c.createGain();g.gain.value=.08;o.frequency.value=f;const s=c.currentTime+at;g.gain.setValueAtTime(0,s);g.gain.linearRampToValueAtTime(.05,s+.04);g.gain.setValueAtTime(.05,s+len-.04);g.gain.linearRampToValueAtTime(0,s+len);o.connect(g).connect(c.destination);o.start(c.currentTime+at);o.stop(c.currentTime+at+len);nodes.push(o)}))
play();const t=setInterval(play,every)
return()=>{clearInterval(t);nodes.forEach(o=>o.disconnect())}}
async function getToken(channel){
const headers={'Content-Type':'application/json',Authorization:'Bearer '+await auth.currentUser.getIdToken()}
const r=await fetch(API+'/api/agora/token',{method:'POST',headers,body:JSON.stringify({channel})}).catch(()=>{throw new Error('the call server cannot be reached. Check your internet and try again.')})
const data=await r.json().catch(()=>({}))
if(!r.ok)throw new Error(data.error||'The call server answered with error '+r.status+'.')
return data}
// Asks for the microphone when the app opens, so the phone prompt does not appear in the middle of a call
export function AllowCalls(){
const [show,setShow]=useState(false),[denied,setDenied]=useState(false)
useEffect(()=>{if(!Capacitor.isNativePlatform()||localStorage.getItem('yz-mic'))return
;(async()=>{const p=await navigator.permissions?.query({name:'microphone'}).catch(()=>null);if(p?.state!=='granted')setShow(true)})()},[])
const allow=async()=>{try{const s=await navigator.mediaDevices.getUserMedia({audio:true});s.getTracks().forEach(t=>t.stop());localStorage.setItem('yz-mic','1');setShow(false)}catch{setDenied(true)}}
if(!show)return null
return <div className="call" role="dialog"><h1>Allow calls</h1><p>{denied?'The microphone is blocked. Open phone Settings, Apps, YapaZed, Permissions, Microphone, then choose Allow.':'YapaZed needs your microphone so people can hear you on calls.'}</p>
<div><button className="btn" onClick={allow}>{denied?'Try again':'Allow calls'}</button><button className="btn red" onClick={()=>setShow(false)}>Not now</button></div></div>}
export default function Call({call,uid,name}){
const incoming=call.to===uid,live=call.status==='accepted',alerting=call.status==='alerting',[error,setError]=useState(''),[joined,setJoined]=useState(false),[info,setInfo]=useState({mic:0,them:0,heard:false,device:''}),[blocked,setBlocked]=useState(null)
const set=status=>updateDoc(doc(db,'calls',call.id),{status}).catch(()=>{})
// the receiving app reports that it is ringing
useEffect(()=>{if(incoming&&call.status==='ringing')set('alerting')},[call.status])
const [noAnswer,setNoAnswer]=useState(false)
useEffect(()=>{if(live)return;let u;const t=setTimeout(()=>{if(incoming)return set('ended');setNoAnswer(true);u=setTimeout(()=>set('missed'),3000)},incoming?52000:45000);return()=>{clearTimeout(t);clearTimeout(u)}},[live])
useEffect(()=>{if(live||noAnswer)return
if(incoming){navigator.vibrate?.([400,200,400]);ringtone.currentTime=0;ringtone.play().catch(()=>{});return()=>{ringtone.pause();navigator.vibrate?.(0)}}
if(alerting)return tone([400,450],[[0,.4],[.6,.4]],3000)},[live,alerting,noAnswer])
useEffect(()=>{if(!live)return;let client,mic,remote,timer,stop=false
;(async()=>{const [{default:RTC},t]=await Promise.all([import('agora-rtc-sdk-ng'),getToken(call.id)]);if(stop)return
// if the browser blocks sound, show a button to turn it on
RTC.onAutoplayFailed=()=>setBlocked(()=>()=>{remote?.play();setBlocked(null)})
client=RTC.createClient({mode:'rtc',codec:'vp8'})
client.on('user-published',async(u,type)=>{try{await client.subscribe(u,type);if(type==='audio'){remote=u.audioTrack;remote.setVolume(100);remote.play()}}catch(e){setError('Could not receive their sound: '+e.message)}})
client.on('user-left',()=>set('ended'))
await client.join(t.appId,call.id,t.token,t.agoraUid)
mic=await RTC.createMicrophoneAudioTrack();if(stop){mic.close();return client.leave()}
await client.publish(mic);setJoined(true)
timer=setInterval(()=>setInfo({mic:mic.getVolumeLevel(),them:remote?.getVolumeLevel()||0,heard:!!remote,device:mic.getTrackLabel()}),200)})().catch(e=>setError('Could not connect: '+(e.message||'check the microphone permission.')))
return()=>{stop=true;clearInterval(timer);mic?.close();client?.leave()}},[live])
const status=noAnswer?'No answer':live?(joined?'Connected':'Connecting…'):incoming?'Incoming call':alerting?'Ringing…':'Calling…'
return <div className="call" role="dialog"><h1>{name}</h1><p>{error||status}</p>
{blocked&&<button className="btn" onClick={blocked}>Tap to hear</button>}
<div>{incoming&&!live&&<button className="btn" onClick={()=>set('accepted')}>Accept</button>}<button className="btn red" onClick={()=>set(live||incoming?'ended':'missed')}>{live?'Hang up':incoming?'Decline':'Cancel'}</button></div></div>}

import React,{useEffect,useState} from 'react'
import {doc,updateDoc} from 'firebase/firestore'
import {db} from './firebase'
export const AGORA_APP_ID='' // paste your Agora App ID between the quotes
export default function Call({call,uid,name}){
const incoming=call.to===uid,live=call.status==='accepted',[error,setError]=useState('')
const set=status=>updateDoc(doc(db,'calls',call.id),{status}).catch(()=>{})
useEffect(()=>{if(live)return;if(incoming){navigator.vibrate?.([400,200,400]);return}const t=setTimeout(()=>set('ended'),45000);return()=>clearTimeout(t)},[live])
useEffect(()=>{if(!live)return;let client,mic,stop=false
;(async()=>{const {default:RTC}=await import('agora-rtc-sdk-ng');if(stop)return
client=RTC.createClient({mode:'rtc',codec:'vp8'})
client.on('user-published',async(u,type)=>{await client.subscribe(u,type);if(type==='audio')u.audioTrack.play()})
client.on('user-left',()=>set('ended'))
await client.join(AGORA_APP_ID,call.id,null,null)
mic=await RTC.createMicrophoneAudioTrack();if(stop){mic.close();return client.leave()}
await client.publish(mic)})().catch(()=>setError('Could not connect. Allow the microphone and use https or localhost.'))
return()=>{stop=true;mic?.close();client?.leave()}},[live])
return <div className="call" role="dialog"><h1>{name}</h1><p>{error||(live?'Connected':incoming?'Incoming call':'Calling…')}</p>
<div>{incoming&&!live&&<button className="btn" onClick={()=>set('accepted')}>Accept</button>}<button className="btn red" onClick={()=>set('ended')}>{live?'Hang up':incoming?'Decline':'Cancel'}</button></div></div>}

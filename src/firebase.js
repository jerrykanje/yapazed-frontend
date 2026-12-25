import {initializeApp} from 'firebase/app'
import {getAuth} from 'firebase/auth'
import {getFirestore,disableNetwork,enableNetwork} from 'firebase/firestore'
const app=initializeApp({apiKey:'AIzaSyA8qw7uNa9aqa0LqGZhmZRVRe9tzfJ3wFE',authDomain:'yapazed-d5d0c.firebaseapp.com',projectId:'yapazed-d5d0c',storageBucket:'yapazed-d5d0c.firebasestorage.app',messagingSenderId:'80709715132',appId:'1:80709715132:web:d17ba1da6b021cf37bfcb9'})
export const auth=getAuth(app), db=getFirestore(app)
export async function upload(file){
  const f=new FormData();f.append('file',await shrink(file));f.append('upload_preset','yapa_zed')
  const r=await fetch('https://api.cloudinary.com/v1_1/tj2o9hun/image/upload',{method:'POST',body:f})
  if(!r.ok)throw new Error('Photo upload failed. Check your connection and try again.')
  return (await r.json()).secure_url
}
const shrink=file=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>{const s=Math.min(1,1200/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=i.width*s;c.height=i.height*s;c.getContext('2d').drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(i.src);c.toBlob(ok,'image/jpeg',.78)};i.onerror=()=>no(new Error('That file is not a photo we can read.'));i.src=URL.createObjectURL(file)})

// Phones can leave the live connection stalled after sleeping or changing network: reconnect it.
let away=0
const reconnect=()=>disableNetwork(db).then(()=>enableNetwork(db)).catch(()=>{})
addEventListener('online',reconnect)
document.addEventListener('visibilitychange',()=>{if(document.hidden)away=Date.now();else if(away&&Date.now()-away>15000)reconnect()})

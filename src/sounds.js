// Delivery sounds. Files live in public/audio: arrived.mp3 (driver reached the seller), delivered.mp3.
const cache={}
const get=n=>cache[n]||(cache[n]=Object.assign(new Audio('/audio/'+n+'.mp3'),{preload:'auto'}))
let unlocked=false
// Browsers only allow sound after a tap, so the first tap anywhere quietly "unlocks" the players.
export function unlockSounds(){
  if(unlocked)return;unlocked=true
  ;['arrived','delivered','inmessage','outmessage'].forEach(n=>{const a=get(n);a.muted=true;a.play().then(()=>{a.pause();a.currentTime=0;a.muted=false}).catch(()=>{a.muted=false})})
}
export const playSound=n=>{try{const a=get(n);a.currentTime=0;a.play().catch(()=>{})}catch(e){}}
if(typeof document!=='undefined')document.addEventListener('pointerdown',unlockSounds,{once:true})

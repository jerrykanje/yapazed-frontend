import {Capacitor} from '@capacitor/core'
import {PushNotifications} from '@capacitor/push-notifications'
import {doc,setDoc,updateDoc,arrayUnion,arrayRemove} from 'firebase/firestore'
import {db} from './firebase'
export async function registerPush(uid){
  if(!Capacitor.isNativePlatform())return
  await PushNotifications.removeAllListeners()
  await PushNotifications.addListener('registration',t=>{localStorage.setItem('yz-fcm',t.value);setDoc(doc(db,'private',uid),{fcm:arrayUnion(t.value)},{merge:true}).catch(console.error)})
  if((await PushNotifications.requestPermissions()).receive==='granted')await PushNotifications.register()
}

// On log out: stop this phone receiving calls and messages for that account
export async function unregisterPush(uid){
  if(!Capacitor.isNativePlatform())return
  const t=localStorage.getItem('yz-fcm')
  const stop=async()=>{if(t)await updateDoc(doc(db,'private',uid),{fcm:arrayRemove(t)});await PushNotifications.unregister()}
  await Promise.race([stop(),new Promise(ok=>setTimeout(ok,4000))]).catch(console.error)
}

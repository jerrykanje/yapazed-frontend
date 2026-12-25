import {Capacitor} from '@capacitor/core'
import {PushNotifications} from '@capacitor/push-notifications'
import {doc,setDoc,arrayUnion} from 'firebase/firestore'
import {db} from './firebase'
export async function registerPush(uid){
  if(!Capacitor.isNativePlatform())return
  await PushNotifications.removeAllListeners()
  await PushNotifications.addListener('registration',t=>setDoc(doc(db,'private',uid),{fcm:arrayUnion(t.value)},{merge:true}).catch(console.error))
  if((await PushNotifications.requestPermissions()).receive==='granted')await PushNotifications.register()
}

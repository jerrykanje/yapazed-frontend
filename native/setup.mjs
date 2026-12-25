// Run once after "npx cap add android":  node native/setup.mjs
import fs from 'fs'
const dir='android/app/src/main/', java=dir+'java/com/yapazed/app/'
fs.copyFileSync('native/YzMessagingService.java',java+'YzMessagingService.java')
let x=fs.readFileSync(dir+'AndroidManifest.xml','utf8')
if(!x.includes('YzMessagingService')){
  x=x.replace('<manifest ','<manifest xmlns:tools="http://schemas.android.com/tools" ')
  x=x.replace('<activity','<activity android:showWhenLocked="true" android:turnScreenOn="true"')
  x=x.replace('</application>',`<service android:name="com.capacitorjs.plugins.pushnotifications.MessagingService" tools:node="remove" />
<service android:name=".YzMessagingService" android:exported="false"><intent-filter><action android:name="com.google.firebase.MESSAGING_EVENT" /></intent-filter></service>
</application>`)
  x=x.replace('</manifest>',['POST_NOTIFICATIONS','USE_FULL_SCREEN_INTENT','VIBRATE','RECORD_AUDIO','MODIFY_AUDIO_SETTINGS','ACCESS_FINE_LOCATION','ACCESS_COARSE_LOCATION'].map(p=>`<uses-permission android:name="android.permission.${p}" />`).join('\n')+'\n</manifest>')
  fs.writeFileSync(dir+'AndroidManifest.xml',x)
}
// the service needs the Firebase library on the app module
const g='android/app/build.gradle';let s=fs.readFileSync(g,'utf8')
if(!s.includes('firebase-messaging'))fs.writeFileSync(g,s.replace('dependencies {',"dependencies {\n    implementation 'com.google.firebase:firebase-messaging:24.1.0'"))
console.log('Android call + notification setup done')

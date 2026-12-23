// Adds the permissions calls and location need. Safe to run more than once.
import {readFileSync,writeFileSync} from 'node:fs'
const file='android/app/src/main/AndroidManifest.xml'
let xml=readFileSync(file,'utf8')
for(const name of ['INTERNET','RECORD_AUDIO','MODIFY_AUDIO_SETTINGS','ACCESS_COARSE_LOCATION','ACCESS_FINE_LOCATION','VIBRATE']){
  const line=`<uses-permission android:name="android.permission.${name}" />`
  if(!xml.includes(`android.permission.${name}"`))xml=xml.replace('</manifest>',`    ${line}\n</manifest>`)
}
writeFileSync(file,xml)
console.log('Android permissions added.')

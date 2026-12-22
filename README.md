# YapaZed

    npm install
    npm run dev

Open the Local address shown. On a phone on the same Wi-Fi, open the Network address.

## GitHub and bolt.new
    git init && git add . && git commit -m "YapaZed demo"
    git branch -M main
    git remote add origin https://github.com/YOUR-NAME/yapazed.git
    git push -u origin main
Then open https://bolt.new/~/github.com/YOUR-NAME/yapazed

## Mobile
Once deployed over HTTPS, use "Add to Home screen" in the phone browser.
For store apps (Android Studio needed; iOS needs a Mac):

    npm i @capacitor/core @capacitor/android && npm i -D @capacitor/cli
    npx cap init YapaZed com.yapazed.app --web-dir dist
    npm run build && npx cap add android && npx cap open android

## Firebase setup
1. Authentication > Sign-in method: enable Email/Password and Anonymous.
2. Firestore > Rules: paste the rules supplied in chat and Publish.
3. Owner: Authentication > Users, copy the owner's User UID. Firestore > Start collection "admin", document ID = that UID, any field.
4. Authentication > Settings > Password policy: require 8 characters, uppercase, special; set to Require.

Android: copy google-services.json into android/app/.

## Not built yet
Automatic deletion of Cloudinary files and login records (needs a server), editing listings,
push notifications, report/block, self-service account deletion.

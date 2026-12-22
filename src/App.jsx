import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {onIdTokenChanged,signInAnonymously,signInWithEmailAndPassword,createUserWithEmailAndPassword,linkWithCredential,EmailAuthProvider,sendEmailVerification,sendPasswordResetEmail,signOut} from 'firebase/auth'
import {collection,doc,query,where,orderBy,onSnapshot,getDoc,setDoc,addDoc,updateDoc,deleteDoc,writeBatch,increment,arrayUnion,arrayRemove,serverTimestamp} from 'firebase/firestore'
import {auth,db,upload} from './firebase'
import {CATS,OPTIONS,HINT,matches} from './data'
import PlaceInput,{areaOf,townOf} from './place'
import './app.css'
const K=n=>'K'+Number(n).toLocaleString('en-US')
const fail=e=>alert(e.code==='permission-denied'?'You are not allowed to do that. Check that the latest Firestore rules are published.':e.message)
const run=f=>Promise.resolve().then(f).catch(fail)
const NOBODY={name:'Removed user',photo:'',town:'',phone:''}
const ms=t=>t?.toMillis?.()||0
const when=t=>{if(!t)return '';const d=t.toDate(),time=d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});return d.toDateString()===new Date().toDateString()?time:d.toLocaleDateString([],{day:'numeric',month:'short'})+', '+time}
const send=(cid,by,mk,other,text,about)=>{const b=writeBatch(db);b.set(doc(collection(db,'chats',cid,'messages')),{by,text,at:serverTimestamp(),...(about&&{about})});b.update(doc(db,'chats',cid),{last:text,lastBy:mk,lastAt:serverTimestamp(),['unread.'+other]:increment(1)});return b.commit()}
function useQ(make,deps){const [a,set]=useState([]);useEffect(()=>{set([]);const q=make();if(!q)return;return onSnapshot(q,{includeMetadataChanges:true},s=>set(s.docs.map(d=>({...d.data({serverTimestamps:'estimate'}),id:d.id,pending:d.metadata.hasPendingWrites}))),e=>console.error(e))},deps);return a}
function useItems(name,uid,admin){
const pub=useQ(()=>query(collection(db,name),where('status','==','approved')),[])
const mine=useQ(()=>uid&&query(collection(db,name),where('owner','==',uid)),[uid])
const all=useQ(()=>admin&&collection(db,name),[admin])
return [...new Map([...pub,...mine,...all].map(x=>[x.id,x])).values()].sort((a,b)=>(b.at?.seconds||0)-(a.at?.seconds||0))}
const Av=({u,s=40})=>u.photo?<img className="av" src={u.photo} style={{width:s,height:s}} alt={u.name}/>:<span className="av" style={{width:s,height:s}}>{u.name[0]}</span>
const Logo=()=><div className="logo"><img src="/icon.svg" alt=""/>Yapa<b>Zed</b></div>
const Pick=({onPick,children,multiple})=>{const [busy,setBusy]=useState(false);return <label className="pick">{busy?<span>Uploading…</span>:children}<input type="file" accept="image/*" multiple={multiple} disabled={busy} onChange={async e=>{const f=[...e.target.files].slice(0,6);e.target.value='';setBusy(true);try{await onPick(await Promise.all(f.map(upload)))}catch(x){fail(x)}setBusy(false)}}/></label>}
const Say=({onSend,hint})=><form className="say" onSubmit={e=>{e.preventDefault();const t=e.target.t.value.trim();if(t){onSend(t);e.target.reset()}}}><input name="t" placeholder={hint}/><button className="btn">Send</button></form>

function App(){
const [me0,setAuth]=useState(null),[isAdmin,setAdmin]=useState(false),[priv,setPriv]=useState({}),[stack,setStack]=useState([{p:'home'}]),[cat,setCat]=useState('rent'),[q,setQ]=useState(''),[panel,setPanel]=useState(false)
useEffect(()=>onIdTokenChanged(auth,u=>{if(!u)return run(()=>signInAnonymously(auth));setAuth({uid:u.uid,anon:u.isAnonymous,verified:u.emailVerified,email:u.email})}),[])
const uid=me0?.uid,real=me0&&!me0.anon
useEffect(()=>{setAdmin(false);if(real)getDoc(doc(db,'admin',uid)).then(d=>setAdmin(d.exists())).catch(()=>{})},[uid,real])
useEffect(()=>{if(real)run(async()=>{const r=doc(db,'users',uid);if(!(await getDoc(r)).exists())await setDoc(r,{name:me0.email.split('@')[0],photo:'',town:'',phone:''},{merge:true})})},[uid,real])
useEffect(()=>{setPriv({});if(uid)return onSnapshot(doc(db,'private',uid),d=>setPriv(d.data()||{}))},[uid])
const users=useQ(()=>collection(db,'users'),[]),follows=useQ(()=>collection(db,'follows'),[])
const listings=useItems('listings',uid,isAdmin),posts=useItems('posts',uid,isAdmin)
const chats=useQ(()=>real&&query(collection(db,'chats'),where('members','array-contains',uid)),[uid,real])
const support=useQ(()=>isAdmin&&query(collection(db,'chats'),where('members','array-contains','admin')),[isAdmin])
const trash=useQ(()=>isAdmin&&collection(db,'trash'),[isAdmin])
const user=id=>id==='admin'?{name:'YapaZed',photo:'/icon.svg'}:users.find(u=>u.id===id)||NOBODY
const inbox=[...new Map([...chats,...support].map(c=>[c.id,c])).values()].map(c=>{const mk=c.members.includes(uid)?uid:'admin';return {...c,mk,other:c.members.find(m=>m!==mk),n:c.unread?.[mk]||0}}).sort((a,b)=>ms(b.lastAt)-ms(a.lastAt))
const unread=inbox.reduce((n,c)=>n+c.n,0)
useEffect(()=>{inbox.forEach(c=>{if(c.lastBy&&c.lastBy!==c.mk&&ms(c.lastAt)>ms(c.delivered?.[c.mk]))updateDoc(doc(db,'chats',c.id),{['delivered.'+c.mk]:serverTimestamp()}).catch(()=>{})})},[chats,support])
const me=real?{...user(uid),id:uid}:null
const v=stack.at(-1)
const go=(p,x)=>{setPanel(false);setStack(s=>[...s,{p,...x}]);scrollTo(0,0)},back=()=>setStack(s=>s.slice(0,-1)),home=()=>setStack([{p:'home'}])
const need=f=>!me?go('auth'):f()
const liked=id=>priv.liked?.includes(id)
const heart=(c,x)=>run(async()=>{if(x.status!=='approved')return;const on=liked(x.id),b=writeBatch(db),l=doc(db,c,x.id,'likes',uid);on?b.delete(l):b.set(l,{uid});b.update(doc(db,c,x.id),{likes:increment(on?-1:1)});b.set(doc(db,'private',uid),{liked:on?arrayRemove(x.id):arrayUnion(x.id)},{merge:true});await b.commit()})
const remove=(c,x)=>run(async()=>{const b=writeBatch(db);b.delete(doc(db,c,x.id));b.set(doc(collection(db,'trash')),{urls:x.images||[x.img],at:serverTimestamp()});await b.commit()})
const ask=(c,x)=>confirm('Delete this and its hearts?')&&remove(c,x)
const rank=a=>[...a].sort((x,y)=>x.sold-y.sold||y.likes-x.likes)
const live=listings.filter(l=>l.status==='approved').map(l=>l.cat==='land'?{...l,cat:'landbuy'}:l)
const cover=id=>{const t=rank(live.filter(l=>l.cat===id))[0];return t?t.images[0].replace('/upload/','/upload/w_144,h_144,c_fill/'):'/img/c_'+id+'.jpg'}
const stats=id=>({f:follows.filter(x=>x.to===id).length,h:live.filter(l=>l.owner===id).reduce((n,l)=>n+l.likes,0)})
const following=me?follows.filter(x=>x.from===uid).map(x=>({...user(x.to),id:x.to})):[]
const support1=id=>go('chat',{cid:'admin_'+id,members:['admin',id]})
const review=(c,x,ok)=>run(async()=>{const note=ok?'':prompt('What is wrong with it? The user will get this message.');if(note===null)return;await updateDoc(doc(db,c,x.id),{status:ok?'approved':'rejected',note});if(!ok){const cid='admin_'+x.owner;await setDoc(doc(db,'chats',cid),{members:['admin',x.owner]},{merge:true});await send(cid,uid,'admin',x.owner,'Not approved: '+(x.title||x.text||'your post')+'. '+note)}})
const Card=({l})=>{const o={...user(l.owner),id:l.owner};return <article className="card">
<div className="ph"><img src={l.images[0]} alt={l.title} onClick={()=>go('item',{id:l.id})}/>
<button className={'chip tl'+(liked(l.id)?' on':'')} onClick={()=>heart('listings',l)} aria-label="Heart">♥ {l.likes}</button>
<button className="chip tr" onClick={()=>go('item',{id:l.id,info:true})} aria-label="Info">i</button>
{l.sold&&<span className="sold">{l.cat.includes('rent')||l.cat==='room'?'Rented':'Sold'}</span>}
<button className="who" onClick={()=>go('profile',{id:o.id})}><Av u={o} s={22}/>{o.name.split(' ')[0]}</button>
{o.phone&&<a className="tel" href={'tel:'+o.phone.replace(/ /g,'')}>✆ {o.phone}</a>}</div>
<strong>{K(l.price)}</strong><small>{l.area}</small></article>}
const Grid=({a})=>a.length?<div className="grid">{rank(a).map(l=><Card key={l.id} l={l}/>)}</div>:<p className="empty">No listings here yet.</p>
let page
if(v.p==='home'){const s=q.trim().toLowerCase();page=<>
{!me&&<button className="banner" onClick={()=>go('auth')}>Log in to start uploading ›</button>}
{['rent','room','buy','landrent','landbuy'].includes(cat)?<PlaceInput className="search" type="search" placeholder={HINT[cat]} value={q} onText={setQ} onPick={r=>setQ(areaOf(r))}/>:<input className="search" type="search" placeholder={HINT[cat]} value={q} onChange={e=>setQ(e.target.value)}/>}
<div className="cats">{CATS.map(([id,n])=><button key={id} className={id===cat?'on':''} onClick={()=>{setCat(id);setQ('')}}><img src={cover(id)} alt=""/>{n}</button>)}</div>
<div className="scroller" key={cat}><Grid a={live.filter(l=>l.cat===cat&&(!s||matches(l,s)))}/></div></>}
if(v.p==='item'){const l=listings.find(x=>x.id===v.id);if(!l)page=<p className="empty">This listing is no longer available.</p>;else{const o=user(l.owner);page=<>
<div className="slides">{l.images.map((s,i)=><img key={i} src={s} alt={l.title+' photo '+(i+1)}/>)}</div>
<h1>{l.title}</h1><h2>{K(l.price)}</h2><p>{l.address||[l.street,l.area,l.town,'Zambia'].filter(Boolean).join(', ')}</p>
<dl>{Object.entries(l.info).filter(e=>e[1]).map(([k,x])=><div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl><p>{l.desc}</p>
<button className="row" onClick={()=>go('profile',{id:l.owner})}><Av u={o}/>{o.name}</button>
{l.owner!==uid&&<div className="two"><button className="btn" onClick={()=>need(()=>{const m=[uid,l.owner].sort();go('chat',{cid:'dm_'+m.join('_'),members:m,about:{title:l.title,price:l.price,img:l.images[0]}})})}>Message owner</button>{o.phone&&<a className="btn alt" href={'tel:'+o.phone.replace(/ /g,'')}>Call</a>}</div>}</>}}
if(v.p==='auth')page=<Auth done={home}/>
if(v.p==='settings'&&me){const save=x=>run(()=>setDoc(doc(db,'users',uid),x,{merge:true}));page=<div className="form">
<h1>Settings</h1>{me.blocked&&<p className="note">This account has been removed by YapaZed.</p>}
<Pick onPick={a=>save({photo:a[0]})}><Av u={me} s={96}/><span>Change photo</span></Pick>
<ProfileForm key={(me.name||'')+(priv.phone||'')+(priv.address||'')} me={me} priv={priv} uid={uid}/>
<button className="btn orange" onClick={()=>go('upload')}>Upload listing</button>
{!isAdmin&&<button className="btn alt" onClick={()=>support1(uid)}>Message YapaZed</button>}<h2>My listings</h2>
{listings.filter(l=>l.owner===uid).map(l=><div className="row" key={l.id}><img className="thumb" src={l.images[0]} alt=""/><span>{l.title}<br/><b>{K(l.price)}</b><br/><small>{l.status}{l.note&&': '+l.note}</small></span>
<button onClick={()=>run(()=>updateDoc(doc(db,'listings',l.id),{sold:!l.sold}))}>{l.sold?'Mark available':'Mark sold'}</button><button onClick={()=>ask('listings',l)}>Delete</button></div>)}
<button onClick={()=>run(async()=>{await signOut(auth);home()})}>Log out</button></div>}
if(v.p==='admin'&&isAdmin){const wait=[...listings.filter(x=>x.status==='pending').map(x=>['listings',x]),...posts.filter(x=>x.status==='pending').map(x=>['posts',x])];page=<>
<h1>Waiting for approval ({wait.length})</h1>{wait.map(([c,x])=><article className="review" key={x.id}><div className="slides">{(x.images||[x.img]).map(i=><img key={i} src={i} alt=""/>)}</div>
<p><b>{x.title||'Post'}</b> {x.price&&K(x.price)} by {user(x.owner).name}<br/>{x.area} {x.town}<br/>{x.desc||x.text}</p>{x.info&&<p>{Object.entries(x.info).filter(e=>e[1]).map(e=>e.join(': ')).join(', ')}</p>}
<div className="two"><button className="btn" onClick={()=>review(c,x,true)}>Approve</button><button className="btn orange" onClick={()=>review(c,x,false)}>Reject</button></div></article>)}
<h2>Accounts</h2>{users.filter(u=>u.id!==uid).map(u=><div className="row" key={u.id}><button onClick={()=>go('profile',{id:u.id})}>{u.flagged&&'⚑ '}{u.name}{u.blocked&&' (removed)'}</button>
<button onClick={()=>support1(u.id)}>Message</button><button onClick={()=>run(()=>updateDoc(doc(db,'users',u.id),{flagged:!u.flagged}))}>{u.flagged?'Unflag':'Red flag'}</button>
<button onClick={()=>confirm('Remove this account, its listings and posts?')&&run(async()=>{await updateDoc(doc(db,'users',u.id),{blocked:true,name:'Removed user',photo:'',phone:'',town:''});for(const l of listings.filter(x=>x.owner===u.id))await remove('listings',l);for(const p of posts.filter(x=>x.owner===u.id))await remove('posts',p)})}>Delete</button></div>)}
<h2>Photos to remove from Cloudinary</h2>{trash.map(t=><div className="row" key={t.id}><span>{t.urls.map(x=><a key={x} href={x} target="_blank" rel="noreferrer">{x.split('/').pop()} </a>)}</span><button onClick={()=>run(()=>deleteDoc(doc(db,'trash',t.id)))}>Done</button></div>)}</>}
if(v.p==='inbox'){const all=inbox.filter(c=>c.last);page=<><h1>Messages</h1>{all.map(c=><button className={'thread'+(c.n?' new':'')} key={c.id} onClick={()=>go('chat',{cid:c.id,members:c.members})}><Av u={user(c.other)} s={48}/>
<span><b>Message from {user(c.other).name}</b><em>{c.lastBy===c.mk&&'You: '}{c.last}</em></span><small>{when(c.lastAt)}{c.n>0&&<i>{c.n}</i>}</small></button>)}{!all.length&&<p className="empty">No messages yet.</p>}</>}
if(v.p==='chat'){const mk=v.members.includes(uid)?uid:'admin',other=v.members.find(m=>m!==mk);page=<Chat key={v.cid} cid={v.cid} members={v.members} about={v.about} uid={uid} mk={mk} other={other} o={user(other)} info={inbox.find(c=>c.id===v.cid)}/>}
if(v.p==='upload')page=!v.cat?<><h1>What are you listing?</h1><div className="tiles">{CATS.map(([id,n])=><button key={id} onClick={()=>go('upload',{cat:id})}><img src={'/img/c_'+id+'.jpg'} alt=""/>{n}</button>)}</div></>:<Upload key={v.cat} c={CATS.find(c=>c[0]===v.cat)} done={x=>run(async()=>{await addDoc(collection(db,'listings'),{...x,owner:uid,likes:0,sold:false,status:isAdmin?'approved':'pending',cat:v.cat,at:serverTimestamp()});alert(isAdmin?'Published.':'Sent for approval. It appears once YapaZed accepts it.');home()})}/>
if(v.p==='profile'){const o={...user(v.id),id:v.id},s=stats(o.id),mine=o.id===uid,feed=posts.filter(p=>p.owner===o.id&&(p.status==='approved'||mine)),on=following.some(x=>x.id===o.id),f=doc(db,'follows',uid+'_'+o.id);page=<>
<div className="head"><Av u={o} s={96}/><div><h1>{o.name}</h1>{o.flagged&&<p className="flag">⚑ Flagged account. Take care.</p>}<p>{o.town}</p><p><b>{s.f}</b> followers <b>{s.h}</b> hearts</p></div></div>
{!mine&&<button className="btn wide" onClick={()=>need(()=>run(()=>on?deleteDoc(f):setDoc(f,{from:uid,to:o.id})))}>{on?'Unfollow':'Follow'}</button>}
{feed.length>0&&<button className="banner" onClick={()=>go('theirs',{id:o.id})}>Tap to see this user’s listings ›</button>}
{mine&&<div className="form"><Pick onPick={a=>setStack(x=>[...x.slice(0,-1),{...v,img:a[0]}])}>{v.img?<img className="post" src={v.img} alt=""/>:<span className="btn alt">Choose a photo to post</span>}</Pick>
<Say hint="Write something, then press Send" onSend={text=>{if(!v.img)return alert('Choose a photo first.');run(async()=>{await addDoc(collection(db,'posts'),{owner:uid,img:v.img,text,likes:0,status:isAdmin?'approved':'pending',at:serverTimestamp()});setStack(x=>[...x.slice(0,-1),{p:'profile',id:uid}]);alert(isAdmin?'Posted.':'Sent for approval.')})}}/></div>}
{feed.map(p=><article className="feed" key={p.id}><img className="post" src={p.img} alt=""/><p>{p.text}</p>{p.status!=='approved'&&<small>{p.status} {p.note}</small>}
<div className="row"><button onClick={()=>heart('posts',p)}>♥ {p.likes}</button><button onClick={()=>setStack(a=>[...a.slice(0,-1),{...v,open:v.open===p.id?0:p.id}])}>💬 Comments</button>{(mine||isAdmin)&&<button onClick={()=>ask('posts',p)}>Delete post</button>}</div>
{v.open===p.id&&<Comments post={p} me={me} user={user} mine={mine||isAdmin} login={()=>go('auth')}/>}</article>)}
{!feed.length&&<Grid a={live.filter(l=>l.owner===o.id)}/>}</>}
if(v.p==='theirs')page=<><h1>{user(v.id).name}’s listings</h1><Grid a={live.filter(l=>l.owner===v.id)}/></>
return <main className={v.p==='home'?'home':''}>
<header>{stack.length>1?<button className="icon" onClick={back} aria-label="Back">‹</button>:me&&<button className="icon" onClick={()=>go('profile',{id:uid})}><Av u={me}/></button>}
<button onClick={home}><Logo/></button>
{me?<span className="end">{isAdmin&&<button className="btn orange" onClick={()=>go('admin')}>Review ({[...listings,...posts].filter(x=>x.status==='pending').length})</button>}<button className="icon" onClick={()=>go('inbox')} aria-label={'Messages, '+unread+' unread'}>✉{unread>0&&<i className="badge">{unread>99?'99+':unread}</i>}</button><button className="icon" onClick={()=>go('settings')} aria-label="Settings">⚙</button></span>:<button className="btn end" onClick={()=>go('auth')}>Log in</button>}</header>
{me0&&!me0.anon&&!me0.verified&&!isAdmin&&<p className="note">Please verify your email. Check your inbox and spam folder. <button onClick={()=>run(async()=>{await auth.currentUser.reload();await auth.currentUser.getIdToken(true)})}>I have verified</button> <button onClick={()=>run(async()=>{await sendEmailVerification(auth.currentUser);alert('Sent. Check inbox and spam.')})}>Send again</button></p>}
{page}
{following.length>0&&<><button className="handle" onClick={()=>setPanel(true)} aria-label="Following">‹</button>
{panel&&<div className="shade" onClick={()=>setPanel(false)}><aside onClick={e=>e.stopPropagation()}><h2>Following</h2><div className="people">{following.map(u=><button key={u.id} onClick={()=>go('profile',{id:u.id})}><Av u={u} s={64}/><b>{u.name}</b><small>{stats(u.id).f} followers<br/>{stats(u.id).h} hearts</small></button>)}</div></aside></div>}</>}
</main>}

function ProfileForm({me,priv,uid}){const [text,setText]=useState(priv.address||''),[place,setPlace]=useState(null)
return <form className="form" onSubmit={e=>{e.preventDefault();if(text&&!place&&text!==priv.address)return alert('Pick your address from the suggestions.');const f=Object.fromEntries(new FormData(e.target));run(async()=>{await setDoc(doc(db,'private',uid),{phone:f.phone,address:text,...(place&&{lat:place.lat,lng:place.lon})},{merge:true});await setDoc(doc(db,'users',uid),{name:f.name,phone:f.show?f.phone:'',...(place&&{town:[...new Set([areaOf(place),townOf(place)])].filter(Boolean).join(', ')})},{merge:true});alert('Saved.')})}}>
<label>Name<input name="name" defaultValue={me.name} required/></label><label>Phone number<input name="phone" defaultValue={priv.phone}/></label>
<label>Address<PlaceInput placeholder="Start typing your address" value={text} onText={t=>{setText(t);setPlace(null)}} onPick={r=>{setText(r.formatted);setPlace(r)}}/></label>
<label className="check"><input type="checkbox" name="show" defaultChecked={!priv.phone||!!me.phone}/> Show my number on listings</label><button className="btn">Save</button></form>}
function Upload({c,done}){const [pics,setPics]=useState([]),[text,setText]=useState(''),[place,setPlace]=useState(null),[area,setArea]=useState(''),[town,setTown]=useState('')
return <form className="form" onSubmit={e=>{e.preventDefault();if(!pics.length)return alert('Add at least one photo.');if(!place)return alert('Pick the address from the suggestions.');const f=Object.fromEntries(new FormData(e.target));done({title:f.title,price:+f.price,address:text,area:area.trim(),town:town.trim(),lat:place.lat,lng:place.lon,desc:f.desc,images:pics,info:Object.fromEntries(c[2].map(k=>[k,f[k]]))})}}>
<h1>{c[1]}</h1><div className="slots">{pics.map((p,i)=><button type="button" key={i} onClick={()=>setPics(pics.filter((_,j)=>j!==i))}><img src={p} alt="Remove photo"/>{i?'×':'Cover ×'}</button>)}
{pics.length<6&&<Pick multiple onPick={a=>setPics(p=>[...p,...a].slice(0,6))}><span>＋ Photo {pics.length}/6</span></Pick>}</div>
<input name="title" placeholder="Title" required/><input name="price" type="number" min="1" placeholder="Price (K)" required/>
<PlaceInput placeholder="Address: start typing" value={text} onText={t=>{setText(t);setPlace(null)}} onPick={r=>{setText(r.formatted);setPlace(r);setArea(areaOf(r));setTown(townOf(r))}}/>
<input placeholder="Area, e.g. Kabwata" value={area} onChange={e=>setArea(e.target.value)} required/><input placeholder="Town, e.g. Lusaka" value={town} onChange={e=>setTown(e.target.value)} required/>
{c[2].map(k=>OPTIONS[c[0]]?.[k]?<select key={k} name={k} required defaultValue=""><option value="" disabled>{k==='For'?'Who is it for?':k}</option>{OPTIONS[c[0]][k].map(o=><option key={o}>{o}</option>)}</select>:<input key={k} name={k} placeholder={k}/>)}<textarea name="desc" rows="4" placeholder="Describe it"/><button className="btn">Publish</button></form>}
function Auth({done}){const [mode,setMode]=useState('signup'),[pw,setPw]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false)
const rules=[['At least 8 characters',pw.length>=8],['One capital letter',/[A-Z]/.test(pw)],['One special character, such as ! @ #',/[^A-Za-z0-9\s]/.test(pw)]]
const submit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target)),email=f.email.trim().toLowerCase();setMsg('')
if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))return setMsg('Enter a full email address, like name@example.com.')
if(mode==='signup'&&!rules.every(r=>r[1]))return setMsg('Your password does not meet all the rules yet.')
setBusy(true);try{
if(mode==='reset'){await sendPasswordResetEmail(auth,email);setMsg('If an account exists for '+email+', we have sent a reset link. Open your email inbox, and check the Spam or Junk folder.')}
else{const u=mode==='login'?(await signInWithEmailAndPassword(auth,email,pw)).user:(auth.currentUser?.isAnonymous?await linkWithCredential(auth.currentUser,EmailAuthProvider.credential(email,pw)):await createUserWithEmailAndPassword(auth,email,pw)).user
await u.getIdToken(true);await setDoc(doc(db,'private',u.uid),{email},{merge:true})
if(!(await getDoc(doc(db,'users',u.uid))).exists())await setDoc(doc(db,'users',u.uid),{name:((f.first||'')+' '+(f.last||'')).trim()||email.split('@')[0],photo:'',town:'',phone:''})
if(mode==='signup'){await sendEmailVerification(u);alert('We emailed you a link to verify your address. Check your inbox and spam folder.')}done()}
}catch(x){setMsg({'auth/email-already-in-use':'That email already has an account. Log in instead.','auth/invalid-credential':'Wrong email or password.','auth/too-many-requests':'Too many tries. Wait a few minutes.'}[x.code]||x.message)}setBusy(false)}
return <form className="form" onSubmit={submit} noValidate><h1>{{signup:'Create your account',login:'Log in',reset:'Reset your password'}[mode]}</h1>
{mode==='signup'&&<><input name="first" placeholder="First name"/><input name="last" placeholder="Last name"/></>}<input name="email" type="email" placeholder="Email address"/>
{mode!=='reset'&&<input type="password" placeholder="Password" value={pw} onChange={e=>setPw(e.target.value)}/>}
{mode==='signup'&&<ul className="rules">{rules.map(([t,ok])=><li key={t} className={ok?'ok':''}>{ok?'✓':'○'} {t}</li>)}</ul>}
{msg&&<p className="note" role="status">{msg}</p>}<button className="btn" disabled={busy}>{{signup:'Create account',login:'Log in',reset:'Send reset link'}[mode]}</button>
{mode!=='login'&&<button type="button" onClick={()=>{setMode('login');setMsg('')}}>I have an account. Log in</button>}
{mode==='login'&&<><button type="button" onClick={()=>{setMode('reset');setMsg('')}}>Forgot password?</button><button type="button" onClick={()=>setMode('signup')}>Create an account</button></>}</form>}
function Chat({cid,members,about,uid,mk,other,o,info}){const [ready,setReady]=useState(false),[ctx,setCtx]=useState(about),end=useRef()
useEffect(()=>{setDoc(doc(db,'chats',cid),{members},{merge:true}).then(()=>setReady(true)).catch(fail)},[cid])
const m=useQ(()=>ready&&query(collection(db,'chats',cid,'messages'),orderBy('at')),[cid,ready])
useEffect(()=>{end.current?.scrollIntoView({block:'end'})},[m.length])
useEffect(()=>{const read=()=>{if(info?.n&&document.visibilityState==='visible')updateDoc(doc(db,'chats',cid),{['unread.'+mk]:0,['seen.'+mk]:serverTimestamp()}).catch(()=>{})};read();document.addEventListener('visibilitychange',read);return()=>document.removeEventListener('visibilitychange',read)},[info?.n])
const tick=x=>x.pending?['🕓','Sending']:ms(info?.seen?.[other])>=ms(x.at)?['✓✓','Read']:ms(info?.delivered?.[other])>=ms(x.at)?['✓✓','Delivered']:['✓','Sent']
return <><div className="row chathead"><Av u={o} s={44}/><b>{o.name}</b></div>
{m.map(x=>{const mine=mk==='admin'?x.by!==other:x.by===uid,[t,label]=tick(x);return <div key={x.id} className={'msg'+(mine?' mine':'')}>{x.about&&<div className="about"><img src={x.about.img} alt=""/><span>{x.about.title}<br/><b>{K(x.about.price)}</b></span></div>}{x.text}<small>{when(x.at)}{mine&&<span className={label==='Read'?'read':''}> {t} {label}</span>}</small></div>})}
<div ref={end}/>{ctx&&<p className="note">Asking about: {ctx.title}</p>}
<Say hint="Write a message" onSend={text=>{setCtx(null);run(()=>send(cid,uid,mk,other,text,ctx))}}/></>}
function Comments({post,me,user,mine,login}){const a=useQ(()=>query(collection(db,'posts',post.id,'comments'),orderBy('at')),[post.id])
return <>{a.map(c=><div className="row" key={c.id}><Av u={user(c.by)} s={30}/><span><b>{user(c.by).name}</b> <small>{when(c.at)}{c.pending&&' · Sending'}</small><br/>{c.text}</span>{(c.by===me?.id||mine)&&<button onClick={()=>run(()=>deleteDoc(doc(db,'posts',post.id,'comments',c.id)))}>Delete</button>}</div>)}
{me?<Say hint="Write a comment" onSend={text=>run(()=>addDoc(collection(db,'posts',post.id,'comments'),{by:me.id,text,at:serverTimestamp()}))}/>:<button onClick={login}>Log in to comment</button>}</>}
createRoot(document.getElementById('root')).render(<App/>)

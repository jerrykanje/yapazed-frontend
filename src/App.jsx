import {playSound} from './sounds'
import {registerPush,unregisterPush} from './push'
import {useDark,setDark} from './theme'
import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {onIdTokenChanged,signInAnonymously,signInWithEmailAndPassword,createUserWithEmailAndPassword,linkWithCredential,EmailAuthProvider,sendEmailVerification,sendPasswordResetEmail,signOut} from 'firebase/auth'
import {collection,doc,query,where,orderBy,onSnapshot,getDoc,setDoc,addDoc,updateDoc,deleteDoc,writeBatch,increment,arrayUnion,arrayRemove,serverTimestamp} from 'firebase/firestore'
import {auth,db,upload} from './firebase'
import {CATS,OPTIONS,HINT,matches,DELIVERABLE} from './data'
import PlaceInput,{areaOf,townOf} from './place'
import Call,{API,AllowCalls} from './call'
import {OrderFlow,Delivery,Review,MyDeliveries,warmLocation,canDeliver} from './delivery'
import './app.css'
const K=n=>'K'+Number(n).toLocaleString('en-US')
const fail=e=>alert(e.code==='permission-denied'?'You are not allowed to do that. Check that the latest Firestore rules are published.':e.message)
const run=f=>Promise.resolve().then(f).catch(fail)
const NOBODY={name:'Removed user',photo:'',town:'',phone:''}
const ms=t=>t?.toMillis?.()||0
const when=t=>{if(!t)return '';const d=t.toDate(),time=d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});return d.toDateString()===new Date().toDateString()?time:d.toLocaleDateString([],{day:'numeric',month:'short'})+', '+time}
const send=(cid,by,mk,other,text,about)=>{playSound('outmessage');const b=writeBatch(db);b.set(doc(collection(db,'chats',cid,'messages')),{by,text,at:serverTimestamp(),...(about&&{about})});b.update(doc(db,'chats',cid),{last:text,lastBy:mk,lastAt:serverTimestamp(),['unread.'+other]:increment(1),['spoke.'+by]:true});return b.commit()}
function useQ(make,deps){const [a,set]=useState([]);useEffect(()=>{set([]);const q=make();if(!q)return;return onSnapshot(q,{includeMetadataChanges:true},s=>set(s.docs.map(d=>({...d.data({serverTimestamps:'estimate'}),id:d.id,pending:d.metadata.hasPendingWrites}))),e=>console.error(e))},deps);return a}
function useItems(name,uid,admin){
const pub=useQ(()=>query(collection(db,name),where('status','==','approved')),[])
const mine=useQ(()=>uid&&query(collection(db,name),where('owner','==',uid)),[uid])
const all=useQ(()=>admin&&collection(db,name),[admin])
return [...new Map([...pub,...mine,...all].map(x=>[x.id,x])).values()].sort((a,b)=>(b.at?.seconds||0)-(a.at?.seconds||0))}
const Av=({u,s=40})=><span className="avw"><Face u={u} s={s}/>{u.sellerCount?<em>★{Number(u.sellerRating).toFixed(1)}</em>:null}</span>
const Face=({u,s})=>u.photo?<img className="av" src={u.photo} style={{width:s,height:s}} alt={u.name}/>:<span className="av" style={{width:s,height:s}}>{u.name[0]}</span>
const Logo=()=><div className="logo"><img src="/logo.png" alt=""/>Yapa<b>Zed</b></div>
const Pick=({onPick,children,multiple})=>{const [busy,setBusy]=useState(false);return <label className="pick">{busy?<span>Uploading…</span>:children}<input type="file" accept="image/*" multiple={multiple} disabled={busy} onChange={async e=>{const f=[...e.target.files].slice(0,6);e.target.value='';setBusy(true);try{await onPick(await Promise.all(f.map(upload)))}catch(x){fail(x)}setBusy(false)}}/></label>}
const Say=({onSend,hint})=><form className="say" onSubmit={e=>{e.preventDefault();const t=e.target.t.value.trim();if(t){onSend(t);e.target.reset()}}}><input name="t" placeholder={hint}/><button className="btn">Send</button></form>

const sure=msg=>new Promise(ok=>{const d=document.createElement('dialog');d.innerHTML='<p></p><form method="dialog"><button value="no" class="btn alt">No</button><button value="yes" class="btn">Yes</button></form>';d.querySelector('p').textContent=msg;d.onclose=()=>{ok(d.returnValue==='yes');d.remove()};document.body.append(d);d.showModal()})
function Edit({text,onSave,cancel}){return <form className="say" onSubmit={e=>{e.preventDefault();const t=e.target.t.value.trim();if(t)onSave(t)}}><input name="t" defaultValue={text} autoFocus/><button className="mini">Save</button><button type="button" className="mini" onClick={cancel}>Cancel</button></form>}
function Composer({onPost}){const [img,setImg]=useState('')
return <div>{img&&<div className="preview"><img src={img} alt=""/><button className="mini" onClick={()=>setImg('')}>Remove photo</button></div>}
<form className="compose" onSubmit={e=>{e.preventDefault();const f=e.target,t=f.t.value.trim();if(!t&&!img)return;run(async()=>{await onPost(t,img);f.reset();setImg('')})}}><Pick onPick={a=>setImg(a[0])}><span aria-label="Add photo">📷</span></Pick><input name="t" placeholder="Write something"/><button className="btn">Post</button></form></div>}
function Post({p,me,uid,user,isAdmin,liked,heart,login}){const [open,setOpen]=useState(false),[edit,setEdit]=useState(false),mine=p.owner===uid
const a=useQ(()=>query(collection(db,'posts',p.id,'comments'),orderBy('at')),[p.id])
return <article className="feed">{p.img&&<img className="post" src={p.img} alt=""/>}
{edit?<Edit text={p.text} cancel={()=>setEdit(false)} onSave={text=>run(async()=>{await updateDoc(doc(db,'posts',p.id),{text,note:'',status:isAdmin?'approved':'pending'});setEdit(false)})}/>:<p>{p.text}</p>}
{p.status!=='approved'&&<small>{p.status} {p.note}</small>}
<div className="actions"><button className={'heart'+(liked?' on':'')} onClick={heart}>{liked?'♥':'♡'} {p.likes}</button><button onClick={()=>setOpen(!open)}>💬 {a.length}</button>
{mine&&<button className="mini" onClick={()=>setEdit(true)}>Edit</button>}{(mine||isAdmin)&&<button className="mini" onClick={async()=>{if(await sure('Are you sure you want to delete this post?'))run(async()=>{const b=writeBatch(db);b.delete(doc(db,'posts',p.id));if(p.img)b.set(doc(collection(db,'trash')),{urls:[p.img],at:serverTimestamp()});await b.commit()})}}>Delete</button>}</div>
{open&&<Comments post={p} list={a} me={me} user={user} mod={mine||isAdmin} login={login}/>}</article>}
function App(){
const [me0,setAuth]=useState(null),[isAdmin,setAdmin]=useState(false),[priv,setPriv]=useState({}),[stack,setStack]=useState([{p:'home'}]),[cat,setCat]=useState('rent'),[q,setQ]=useState(''),[panel,setPanel]=useState(false),[report,setReport]=useState(null),[sec,setSec]=useState('')
useEffect(()=>{fetch(API+'/yz/health').catch(()=>{})},[])
useEffect(()=>onIdTokenChanged(auth,u=>{if(!u)return run(()=>signInAnonymously(auth));setAuth({uid:u.uid,anon:u.isAnonymous,verified:u.emailVerified,email:u.email})}),[])
const uid=me0?.uid,real=me0&&!me0.anon
useEffect(()=>{if(real)warmLocation()},[real])
useEffect(()=>{setAdmin(false);if(real)getDoc(doc(db,'admin',uid)).then(d=>setAdmin(d.exists())).catch(()=>{})},[uid,real])
useEffect(()=>{if(real)run(async()=>{const r=doc(db,'users',uid);if(!(await getDoc(r)).exists())await setDoc(r,{name:me0.email.split('@')[0],photo:'',town:'',phone:''},{merge:true})})},[uid,real])
useEffect(()=>{setPriv({});if(uid)return onSnapshot(doc(db,'private',uid),d=>setPriv(d.data()||{}))},[uid])
const users=useQ(()=>collection(db,'users'),[]),follows=useQ(()=>collection(db,'follows'),[])
const listings=useItems('listings',uid,isAdmin),posts=useItems('posts',uid,isAdmin)
const chats=useQ(()=>real&&query(collection(db,'chats'),where('members','array-contains',uid)),[uid,real])
const support=useQ(()=>isAdmin&&query(collection(db,'chats'),where('members','array-contains','admin')),[isAdmin])
const trash=useQ(()=>isAdmin&&collection(db,'trash'),[isAdmin])
const user=id=>id==='admin'?{name:'YapaZed',photo:'/logo.png'}:users.find(u=>u.id===id)||NOBODY
const inbox=[...new Map([...chats,...support].map(c=>[c.id,c])).values()].map(c=>{const mk=c.members.includes(uid)?uid:'admin';return {...c,mk,other:c.members.find(m=>m!==mk),n:c.unread?.[mk]||0}}).sort((a,b)=>ms(b.lastAt)-ms(a.lastAt))
const unread=inbox.reduce((n,c)=>n+c.n,0)
useEffect(()=>{inbox.forEach(c=>{if(c.lastBy&&c.lastBy!==c.mk&&ms(c.lastAt)>ms(c.delivered?.[c.mk]))updateDoc(doc(db,'chats',c.id),{['delivered.'+c.mk]:serverTimestamp()}).catch(()=>{})})},[chats,support])
const me=real?{...user(uid),id:uid}:null
const v=stack.at(-1)
const dark=useDark()
const [sort,setSort]=useState('top'),seenUnread=useRef(null),unreadNow=inbox.reduce((s,c)=>s+c.n,0)
useEffect(()=>{if(seenUnread.current!==null&&unreadNow>seenUnread.current.n&&Date.now()-seenUnread.current.t>2500)playSound('inmessage');seenUnread.current={n:unreadNow,t:seenUnread.current?.t||Date.now()}},[unreadNow])
useEffect(()=>{if(real)registerPush(uid)},[uid,real])
const stars=l=>user(l.owner).sellerRating||0
const sorted=a=>sort==='top'?rank(a):!['low','high'].includes(sort)?[...a].sort((x,y)=>x.sold-y.sold||stars(y)-stars(x)||ms(y.at)-ms(x.at)):[...a].sort((x,y)=>x.sold-y.sold||(sort==='low'?x.price-y.price:sort==='high'?y.price-x.price:sort==='new'?ms(y.at)-ms(x.at):ms(x.at)-ms(y.at)))
useEffect(()=>{if(!real)return;return onSnapshot(query(collection(db,'deliveries'),where('members','array-contains',uid)),s=>s.docChanges().forEach(c=>{const x=c.doc.data()
if(x.status==='review'&&x.buyerId===uid&&Date.now()-x.openedMs<600000)setStack(st=>st.some(p=>p.p==='review'&&p.id===c.doc.id)?st:[...st,{p:'review',id:c.doc.id,other:x.sellerId,listing:x.listingId}])}),()=>{})},[uid,real])
const go=(p,x)=>{setPanel(false);setStack(s=>[...s,{p,...x}]);scrollTo(0,0)},back=()=>setStack(s=>s.slice(0,-1)),home=()=>setStack([{p:'home'}])
const need=f=>!me?go('auth'):f()
const liked=id=>priv.liked?.includes(id)
const heart=(c,x)=>run(async()=>{if(x.status!=='approved')return;const on=liked(x.id),b=writeBatch(db),l=doc(db,c,x.id,'likes',uid);on?b.delete(l):b.set(l,{uid});b.update(doc(db,c,x.id),{likes:increment(on?-1:1)});b.set(doc(db,'private',uid),{liked:on?arrayRemove(x.id):arrayUnion(x.id)},{merge:true});await b.commit()})
const remove=(c,x)=>run(async()=>{const b=writeBatch(db);b.delete(doc(db,c,x.id));b.set(doc(collection(db,'trash')),{urls:(x.images||[x.img]).filter(Boolean),at:serverTimestamp()});await b.commit()})
const ask=async(c,x)=>{if(await sure('Are you sure you want to delete this listing and its hearts?'))remove(c,x)}
const rank=a=>[...a].sort((x,y)=>x.sold-y.sold||y.likes-x.likes)
const live=listings.filter(l=>l.status==='approved').map(l=>l.cat==='land'?{...l,cat:'landbuy'}:l)
const cover=id=>{const t=rank(live.filter(l=>l.cat===id))[0];return t?t.images[0].replace('/upload/','/upload/w_144,h_144,c_fill/'):'/img/c_'+id+'.jpg'}
const stats=id=>({f:follows.filter(x=>x.to===id).length,h:live.filter(l=>l.owner===id).reduce((n,l)=>n+l.likes,0)})
const following=me?follows.filter(x=>x.from===uid).map(x=>({...user(x.to),id:x.to})):[]
const support1=id=>go('chat',{cid:'admin_'+id,members:['admin',id]})
const incoming=useQ(()=>real&&query(collection(db,'calls'),where('to','==',uid),where('status','in',['ringing','alerting','accepted'])),[uid,real])
const outgoing=useQ(()=>real&&query(collection(db,'calls'),where('from','==',uid),where('status','in',['ringing','alerting','accepted'])),[uid,real])
const active=[...incoming,...outgoing].find(c=>Date.now()-ms(c.at)<(c.status==='accepted'?7200000:60000))
const allowed=(id,key)=>{const w=user(id)[key]||'all';return isAdmin||w==='all'||(w==='followers'&&follows.some(x=>x.from===uid&&x.to===id))}
const call=(to,listing='')=>need(()=>{if(!listing&&!allowed(to,'allowCall'))return alert(user(to).name+' is not accepting calls from you.');run(()=>addDoc(collection(db,'calls'),{from:uid,to,listing,status:'ringing',at:serverTimestamp()}))})
const dm=(to,l)=>need(()=>{const m=[uid,to].sort(),cid='dm_'+m.join('_'),c=inbox.find(x=>x.id===cid);if(!l&&!allowed(to,'allowMsg')&&!c?.spoke?.[to]&&!c?.listing)return alert(user(to).name+' is not accepting messages from you.');go('chat',{cid,members:m,listing:l?.id,about:l&&{title:l.title,price:l.price,img:l.images[0]}})})
const sendReport=async(l,text)=>{const cid='admin_'+uid;try{await setDoc(doc(db,'chats',cid),{members:['admin',uid]},{merge:true});await send(cid,uid,uid,'admin','⚠ REPORT about seller '+user(l.owner).name+' (listing: '+l.title+'): '+text,{title:l.title,price:l.price,img:l.images[0],id:l.id,seller:l.owner});setReport(null);alert('Your report was sent to YapaZed.')}catch(e){fail(e)}}
const openAbout=a=>{const l=listings.find(x=>a.id?x.id===a.id:x.images?.[0]===a.img);if(l)return go('item',{id:l.id});if(a.seller){alert('That listing was removed. Opening the seller’s profile.');return go('profile',{id:a.seller})}alert('That listing is no longer available.')}
const review=(c,x,ok)=>run(async()=>{const note=ok?'':prompt('What is wrong with it? The user will get this message.');if(note===null)return;await updateDoc(doc(db,c,x.id),{status:ok?'approved':'rejected',note});if(!ok){const cid='admin_'+x.owner;await setDoc(doc(db,'chats',cid),{members:['admin',x.owner]},{merge:true});await send(cid,uid,'admin',x.owner,'Not approved: '+(x.title||x.text||'your post')+'. '+note)}})
const Card=({l})=>{const o={...user(l.owner),id:l.owner};return <article className="card">{Date.now()-ms(l.at)<172800000&&<i className="new">NEW</i>}
<div className="ph"><img src={l.images[0]} alt={l.title} onClick={()=>go('item',{id:l.id})}/>
<button className={'chip tl'+(liked(l.id)?' on':'')} onClick={()=>heart('listings',l)} aria-label="Heart">{liked(l.id)?'♥':'♡'} {l.likes}</button>
<button className="chip tr" onClick={()=>go('item',{id:l.id,info:true})} aria-label="Info">i</button>
{l.sold&&<span className="sold">{l.cat.includes('rent')||l.cat==='room'?'Rented':'Sold'}</span>}
<button className="who" onClick={()=>go('profile',{id:o.id})}><Av u={o} s={22}/>{o.name.split(' ')[0]}</button>
{o.phone&&<a className="tel" href={'tel:'+o.phone.replace(/ /g,'')}>✆ {o.phone}</a>}</div>
<strong>{K(l.price)}</strong><small>{l.area}</small></article>}
const Grid=({a,raw})=>a.length?<div className="grid">{(raw?a:rank(a)).map(l=><Card key={l.id} l={l}/>)}</div>:<p className="empty">No listings here yet.</p>
let page
if(v.p==='home'){const s=q.trim().toLowerCase();page=<>
{!me&&<button className="banner" onClick={()=>go('auth')}>Log in to start uploading ›</button>}
{['rent','room','buy','landrent','landbuy'].includes(cat)?<PlaceInput className="search" type="search" placeholder={HINT[cat]} value={q} onText={setQ} onPick={r=>setQ(areaOf(r))}/>:<input className="search" type="search" placeholder={HINT[cat]} value={q} onChange={e=>setQ(e.target.value)}/>}
<div className="cats">{CATS.map(([id,n])=><button key={id} className={id===cat?'on':''} onClick={()=>{setCat(id);setQ('')}}><img src={cover(id)} alt=""/>{n}</button>)}</div>
<select className="sort" aria-label="Sort by" value={sort} onChange={e=>setSort(e.target.value)}><option value="top">Sort: Most liked</option><option value="low">Price: Low to high</option><option value="high">Price: High to low</option><option value="new">Newest first</option><option value="old">Oldest first</option></select>
<div className="scroller" key={cat+sort}><Grid raw a={sorted(live.filter(l=>l.cat===cat&&(!s||matches(l,s))))}/></div></>}
if(v.p==='item'){const l=listings.find(x=>x.id===v.id);if(!l)page=<p className="empty">This listing is no longer available.</p>;else{const o=user(l.owner);page=<>
<div className="slides">{l.images.map((s,i)=><img key={i} src={s} alt={l.title+' photo '+(i+1)}/>)}</div>
<div className="info" key={l.id}><h1>{l.title}</h1><h2>{K(l.price)}</h2><p>{l.address||[l.street,l.area,l.town,'Zambia'].filter(Boolean).join(', ')}</p>
<dl>{Object.entries(l.info).filter(e=>e[1]).map(([k,x])=><div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl><p className="desc">{l.desc}</p>
<button className="row" onClick={()=>go('profile',{id:l.owner})}><Av u={o}/>{o.name}</button>
{l.owner!==uid&&!isAdmin&&<button className="mini report" onClick={()=>need(()=>setReport(l))}>⚑ Report seller</button>}
{l.owner!==uid&&<div className="two"><button className="btn" onClick={()=>dm(l.owner,l)}>Message owner</button><button className="btn alt" onClick={()=>call(l.owner,l.id)}>Free app call</button>{canDeliver(l)&&<button className="btn" onClick={()=>need(()=>go('orderDelivery',{listingId:l.id}))}>Order delivery</button>}{o.phone&&<a className="btn alt" href={'tel:'+o.phone.replace(/ /g,'')}>Call phone</a>}</div>}</div></>}}
if(v.p==='auth')page=<Auth done={home}/>
if(v.p==='deliveries'&&me)page=<MyDeliveries uid={uid} open={id=>go('delivery',{id})}/>
if(v.p==='review'&&me)page=<Review key={v.id} id={v.id} uid={uid} back={home} onCall={()=>call(v.other,v.listing)} done={id=>setStack(st=>[...st.slice(0,-1),{p:'delivery',id}])}/>
if(v.p==='delivery'&&me)page=<Delivery key={v.id} id={v.id} uid={uid} home={home}/>
if(v.p==='orderDelivery'&&me)page=<OrderFlow key={v.listingId} listingId={v.listingId} uid={uid} buyerId={v.buyerId} onCall={()=>call(v.buyerId,v.listingId)} priv={priv} back={back} done={id=>setStack(st=>[...st.slice(0,-1),{p:'delivery',id}])}/>
if(v.p==='settings'&&me){const save=x=>run(()=>setDoc(doc(db,'users',uid),x,{merge:true}));page=<div className="form">
<h1>Settings</h1>{me.blocked&&<p className="note">This account has been removed by YapaZed.</p>}
<label className="switch"><span>🌙 Dark mode<small>Turns on by itself in the evening, off in the morning</small></span><input type="checkbox" checked={dark} onChange={e=>setDark(e.target.checked)}/></label>
<Pick onPick={a=>save({photo:a[0]})}><Av u={me} s={96}/><span>Change photo</span></Pick>
<button className="btn orange" onClick={()=>go('upload')}>Upload listing</button>
<button className="btn alt" onClick={()=>setSec(sec==='info'?'':'info')}>Update personal info</button>{sec==='info'&&<ProfileForm key={(me.name||'')+(priv.phone||'')+(priv.address||'')} me={me} priv={priv} uid={uid}/>}
<button className="btn alt" onClick={()=>go('mine')}>My listings</button>
<button className="btn alt" onClick={()=>go('deliveries')}>My deliveries</button>
<button className="btn alt" onClick={()=>setSec(sec==='who'?'':'who')}>Who can call or message me</button>{sec==='who'&&<div className="form">{[['allowMsg','Who can message me privately'],['allowCall','Who can call me privately']].map(([k,t])=><fieldset key={k}><legend>{t}</legend>{[['all','Everyone'],['followers','Only people who follow me'],['none','No one']].map(([val,n])=><label className="check" key={val}><input type="radio" name={k} checked={(me[k]||'all')===val} onChange={()=>save({[k]:val})}/>{n}</label>)}</fieldset>)}<p className="muted">Customers can always call and message you from your listings.</p></div>}
{!isAdmin&&<button className="btn alt" onClick={()=>support1(uid)}>Message YapaZed</button>}
<button onClick={async()=>{if(await sure('Are you sure you want to log out?'))run(async()=>{await unregisterPush(uid);await signOut(auth);home()})}}>Log out</button></div>}
if(v.p==='mine'){const a=listings.filter(l=>l.owner===uid);page=<><h1>My listings</h1>{a.map(l=><div className="mine-row" key={l.id}><div className="row"><img className="thumb" src={l.images[0]} alt=""/><span>{l.title}<br/><b>{K(l.price)}</b><br/><small>{l.status}{l.note&&': '+l.note}</small></span></div>
<div className="actions"><button className="mini" onClick={()=>go('edit',{id:l.id})}>Edit</button><button className="mini" onClick={()=>run(()=>updateDoc(doc(db,'listings',l.id),{sold:!l.sold}))}>{l.sold?'Mark available':'Mark sold'}</button><button className="mini" onClick={()=>ask('listings',l)}>Delete</button></div></div>)}{!a.length&&<p className="empty">You have no listings yet.</p>}</>}
if(v.p==='edit'){const l=listings.find(x=>x.id===v.id);page=l&&<Upload key={l.id} c={CATS.find(c=>c[0]===(l.cat==='land'?'landbuy':l.cat))} init={l} done={x=>run(async()=>{await updateDoc(doc(db,'listings',l.id),{...x,note:'',status:isAdmin?'approved':'pending'});const gone=l.images.filter(i=>!x.images.includes(i));if(gone.length)await addDoc(collection(db,'trash'),{urls:gone,at:serverTimestamp()});alert(isAdmin?'Saved.':'Saved. YapaZed will check the changes.');back()})}/>}
if(v.p==='admin'&&isAdmin){const wait=[...listings.filter(x=>x.status==='pending').map(x=>['listings',x]),...posts.filter(x=>x.status==='pending').map(x=>['posts',x])];page=<>
<h1>Waiting for approval ({wait.length})</h1>{wait.map(([c,x])=><article className="review" key={x.id}><div className="slides">{(x.images||[x.img]).filter(Boolean).map(i=><img key={i} src={i} alt=""/>)}</div>
<p><b>{x.title||'Post'}</b> {x.price&&K(x.price)} by {user(x.owner).name}<br/>{x.area} {x.town}<br/>{x.desc||x.text}</p>{x.info&&<p>{Object.entries(x.info).filter(e=>e[1]).map(e=>e.join(': ')).join(', ')}</p>}
<div className="two"><button className="btn" onClick={()=>review(c,x,true)}>Approve</button><button className="btn orange" onClick={()=>review(c,x,false)}>Reject</button></div></article>)}
<h2>Accounts</h2>{users.filter(u=>u.id!==uid).map(u=><div className="row" key={u.id}><button onClick={()=>go('profile',{id:u.id})}>{u.flagged&&'⚑ '}{u.name}{u.blocked&&' (removed)'}</button>
<button onClick={()=>support1(u.id)}>Message</button><button onClick={()=>run(()=>updateDoc(doc(db,'users',u.id),{flagged:!u.flagged}))}>{u.flagged?'Unflag':'Red flag'}</button>
<button onClick={async()=>{if(await sure('Are you sure you want to remove this account, its listings and posts?'))run(async()=>{await updateDoc(doc(db,'users',u.id),{blocked:true,name:'Removed user',photo:'',phone:'',town:''});for(const l of listings.filter(x=>x.owner===u.id))await remove('listings',l);for(const p of posts.filter(x=>x.owner===u.id))await remove('posts',p)})}}>Delete</button></div>)}
<h2>Photos to remove from Cloudinary</h2>{trash.map(t=><div className="row" key={t.id}><span>{t.urls.map(x=><a key={x} href={x} target="_blank" rel="noreferrer">{x.split('/').pop()} </a>)}</span><button onClick={()=>run(()=>deleteDoc(doc(db,'trash',t.id)))}>Done</button></div>)}</>}
if(v.p==='inbox'){const all=inbox.filter(c=>c.last);page=<><h1>Messages</h1>{all.map(c=><button className={'thread'+(c.n?' new':'')} key={c.id} onClick={()=>go('chat',{cid:c.id,members:c.members})}><Av u={user(c.other)} s={48}/>
<span><b>Message from {user(c.other).name}</b><em>{c.lastBy===c.mk&&'You: '}{c.last}</em></span><small>{when(c.lastAt)}{c.n>0&&<i>{c.n}</i>}</small></button>)}{!all.length&&<p className="empty">No messages yet.</p>}</>}
if(v.p==='chat'){const mk=v.members.includes(uid)?uid:'admin',other=v.members.find(m=>m!==mk),lid=v.listing||inbox.find(c=>c.id===v.cid)?.listing,item=listings.find(x=>x.id===lid);page=<Chat back={back} onCall={mk!=='admin'&&other!=='admin'?()=>call(other,lid||''):null} onAbout={mk==='admin'?openAbout:null} onDelivery={item&&item.owner===uid&&other!=='admin'&&canDeliver(item)?()=>go('orderDelivery',{listingId:lid,buyerId:other}):null} key={v.cid} cid={v.cid} members={v.members} about={v.about} listing={v.listing} uid={uid} mk={mk} other={other} o={user(other)} info={inbox.find(c=>c.id===v.cid)}/>}
if(v.p==='upload')page=!v.cat?<><h1>What are you listing?</h1><div className="tiles">{CATS.map(([id,n])=><button key={id} onClick={()=>go('upload',{cat:id})}><img src={'/img/c_'+id+'.jpg'} alt=""/>{n}</button>)}</div></>:<Upload key={v.cat} c={CATS.find(c=>c[0]===v.cat)} done={x=>run(async()=>{await addDoc(collection(db,'listings'),{...x,owner:uid,likes:0,sold:false,status:isAdmin?'approved':'pending',cat:v.cat,at:serverTimestamp()});alert(isAdmin?'Published.':'Sent for approval. It appears once YapaZed accepts it.');home()})}/>
if(v.p==='profile'){const o={...user(v.id),id:v.id},s=stats(o.id),mine=o.id===uid,feed=posts.filter(p=>p.owner===o.id&&(p.status==='approved'||mine||isAdmin)),on=following.some(x=>x.id===o.id),f=doc(db,'follows',uid+'_'+o.id);page=<>
<div className="head"><Av u={o} s={96}/><div><h1>{o.name}</h1>{o.flagged&&<p className="flag">⚑ Flagged account. Take care.</p>}<p>{o.town}</p><p><b>{s.f}</b> followers <b>{s.h}</b> hearts</p></div>{!mine&&<div className="contact"><button onClick={()=>call(o.id)} aria-label="Call">✆</button><button onClick={()=>dm(o.id)} aria-label="Message">✉</button></div>}</div>
{!mine&&<button className="btn wide" onClick={()=>need(()=>run(()=>on?deleteDoc(f):setDoc(f,{from:uid,to:o.id})))}>{on?'Unfollow':'Follow'}</button>}
{feed.length>0&&<button className="banner" onClick={()=>go('theirs',{id:o.id})}>Tap to see {mine?'your':'this user’s'} listings ›</button>}
{mine&&<Composer onPost={async(text,img)=>{await addDoc(collection(db,'posts'),{owner:uid,img,text,likes:0,status:isAdmin?'approved':'pending',at:serverTimestamp()});alert(isAdmin?'Posted.':'Sent for approval.')}}/>}
{feed.map(p=><Post key={p.id} p={p} me={me} uid={uid} user={user} isAdmin={isAdmin} liked={liked(p.id)} heart={()=>heart('posts',p)} login={()=>go('auth')}/>)}
{!feed.length&&<Grid a={live.filter(l=>l.owner===o.id)}/>}</>}
if(v.p==='theirs')page=<><h1>{v.id===uid?'Your listings':user(v.id).name+'’s listings'}</h1><Grid a={live.filter(l=>l.owner===v.id)}/></>
return <main className={v.p==='home'||v.p==='item'||v.p==='auth'?v.p:''}>
<header><button className="icon back" style={{visibility:stack.length>1?'visible':'hidden'}} onClick={v.p==='auth'?home:back} aria-label="Back">‹</button>
<button onClick={home}><Logo/></button>
{me?<span className="end">{isAdmin&&<button className="btn orange" onClick={()=>go('admin')}>Review ({[...listings,...posts].filter(x=>x.status==='pending').length})</button>}<button className="icon" onClick={()=>go('inbox')} aria-label={'Messages, '+unread+' unread'}>✉{unread>0&&<i className="badge">{unread>99?'99+':unread}</i>}</button><button className="icon" onClick={()=>go('settings')} aria-label="Settings">⚙</button></span>:v.p!=='auth'&&<button className="btn end" onClick={()=>go('auth')}>Log in</button>}</header>
{me&&v.p==='home'&&<button className="hello" onClick={()=>go('profile',{id:uid})}><Av u={me}/>Hi, {me.name}</button>}
{real&&<AllowCalls/>}
{report&&<Report name={user(report.owner).name} close={()=>setReport(null)} send={t=>sendReport(report,t)}/>}
{active&&<Call key={active.id} call={active} uid={uid} name={user(active.from===uid?active.to:active.from).name}/>}
{me0&&!me0.anon&&!me0.verified&&!isAdmin&&<p className="note">Please verify your email. Check your inbox and spam folder. <button onClick={()=>run(async()=>{await auth.currentUser.reload();await auth.currentUser.getIdToken(true)})}>I have verified</button> <button onClick={()=>run(async()=>{await sendEmailVerification(auth.currentUser);alert('Sent. Check inbox and spam.')})}>Send again</button></p>}
{page}
{following.length>0&&<><button className="handle" onClick={()=>setPanel(true)} aria-label="Following">‹</button>
{panel&&<div className="shade" onClick={()=>setPanel(false)}><aside onClick={e=>e.stopPropagation()}><h2>Following</h2><div className="people">{following.map(u=><button key={u.id} onClick={()=>go('profile',{id:u.id})}><Av u={u} s={64}/><b>{u.name}</b><small>{stats(u.id).f} followers<br/>{stats(u.id).h} hearts</small></button>)}</div></aside></div>}</>}
</main>}

const REASONS=['I was scammed by this seller','This seller took my money and did not deliver','This listing is fake or misleading','This seller was abusive to me']
function Report({name,close,send}){const [t,setT]=useState(''),[busy,setBusy]=useState(false)
return <div className="shade sheetbox" onClick={close}><form onClick={e=>e.stopPropagation()} onSubmit={async e=>{e.preventDefault();if(!t.trim())return;setBusy(true);await send(t.trim());setBusy(false)}}>
<h2>Report {name}</h2><p className="muted">Tap a sentence or write your own, then press Send.</p>
{REASONS.map(r=><button type="button" className="mini" key={r} onClick={()=>setT(r)}>{r}</button>)}
<textarea rows="4" maxLength={600} value={t} onChange={e=>setT(e.target.value)} placeholder="What happened?"/>
<div className="two"><button type="button" className="btn alt" onClick={close}>Cancel</button><button className="btn" disabled={busy||!t.trim()}>{busy?'Sending…':'Send'}</button></div></form></div>}
function ProfileForm({me,priv,uid}){const [text,setText]=useState(priv.address||''),[place,setPlace]=useState(null)
return <form className="form" onSubmit={e=>{e.preventDefault();if(text&&!place&&text!==priv.address)return alert('Pick your address from the suggestions.');const f=Object.fromEntries(new FormData(e.target));run(async()=>{await setDoc(doc(db,'private',uid),{phone:f.phone,address:text,...(place&&{lat:place.lat,lng:place.lon})},{merge:true});await setDoc(doc(db,'users',uid),{name:f.name,phone:f.show?f.phone:'',...(place&&{town:[...new Set([areaOf(place),townOf(place)])].filter(Boolean).join(', ')})},{merge:true});alert('Saved.')})}}>
<label>Name<input name="name" defaultValue={me.name} required/></label><label>Phone number<input name="phone" defaultValue={priv.phone}/></label>
<label>Address<PlaceInput placeholder="Start typing your address" value={text} onText={t=>{setText(t);setPlace(null)}} onPick={r=>{setText(r.formatted);setPlace(r)}}/></label>
<label className="check"><input type="checkbox" name="show" defaultChecked={!priv.phone||!!me.phone}/> Show my number on listings</label><button className="btn">Save</button></form>}
function Upload({c,done,init}){const [pics,setPics]=useState(init?.images||[]),[text,setText]=useState(init?.address||''),[place,setPlace]=useState(init?.lat?{lat:init.lat,lon:init.lng}:null),[area,setArea]=useState(init?.area||''),[town,setTown]=useState(init?.town||'')
return <form className="form" onSubmit={e=>{e.preventDefault();if(!pics.length)return alert('Add at least one photo.');if(!place)return alert('Pick the address from the suggestions.');const f=Object.fromEntries(new FormData(e.target));done({title:f.title,price:+f.price,address:text,area:area.trim(),town:town.trim(),lat:place.lat,lng:place.lon,desc:f.desc,images:pics,info:{...Object.fromEntries(c[2].map(k=>[k,f[k]])),...(DELIVERABLE.includes(c[0])&&f.wval?{Weight:f.wval+' '+f.wunit}:{})},...(DELIVERABLE.includes(c[0])&&f.wval?{weight:{value:+f.wval,unit:f.wunit},weightKg:+f.wval/({kg:1,g:1000,l:1,ml:1000}[f.wunit])}:{})})}}>
<h1>{c[1]}</h1><div className="slots">{pics.map((p,i)=><button type="button" key={i} onClick={()=>setPics(pics.filter((_,j)=>j!==i))}><img src={p} alt="Remove photo"/>{i?'×':'Cover ×'}</button>)}
{pics.length<6&&<Pick multiple onPick={a=>setPics(p=>[...p,...a].slice(0,6))}><span>＋ Photo {pics.length}/6</span></Pick>}</div>
<input name="title" placeholder="Title" defaultValue={init?.title} required/>{DELIVERABLE.includes(c[0])&&<div className="weight"><input name="wval" inputMode="numeric" pattern="[0-9]{1,3}" maxLength={3} placeholder="Weight (up to 3 digits)" defaultValue={init?.weight?.value} onInput={e=>{e.target.value=e.target.value.replace(/\D/g,'').slice(0,3)}} required/><select name="wunit" defaultValue={init?.weight?.unit||'kg'}>{['kg','g','l','ml'].map(u=><option key={u}>{u}</option>)}</select></div>}<input name="price" type="number" min="1" placeholder="Price (K)" defaultValue={init?.price} required/>
<PlaceInput placeholder="Address: start typing" value={text} onText={t=>{setText(t);setPlace(null)}} onPick={r=>{setText(r.formatted);setPlace(r);setArea(areaOf(r));setTown(townOf(r))}}/>
<input placeholder="Area, e.g. Kabwata" value={area} onChange={e=>setArea(e.target.value)} required/><input placeholder="Town, e.g. Lusaka" value={town} onChange={e=>setTown(e.target.value)} required/>
{c[2].map(k=>OPTIONS[c[0]]?.[k]?<select key={k} name={k} required defaultValue={init?.info?.[k]||""}><option value="" disabled>{k==='For'?'Who is it for?':k}</option>{OPTIONS[c[0]][k].map(o=><option key={o}>{o}</option>)}</select>:<input key={k} name={k} placeholder={k} defaultValue={init?.info?.[k]}/>)}<textarea name="desc" rows="4" placeholder="Describe it" defaultValue={init?.desc}/><button className="btn">{init?'Save changes':'Publish'}</button></form>}
function Auth({done}){const [mode,setMode]=useState('login'),[see,setSee]=useState(false),[pw,setPw]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false)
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
const to=m=>{setMode(m);setMsg('');scrollTo(0,0)}
const field=(icon,props)=><label className="field"><Ic n={icon}/><input {...props}/></label>
return <div className="auth" key={mode}><img className="hero" src="/img/hero.jpg" alt=""/>
<form className="panel" onSubmit={submit} noValidate><span className="badge-ic"><Ic n={mode==='signup'?'add':mode==='reset'?'lock':'user'}/></span>
<h1>{mode==='login'?<>Welcome <em>Back</em></>:mode==='signup'?<>Create your <em>account</em></>:<>Reset your <em>password</em></>}</h1>
<p className="sub">{{login:'Sign in to continue to your account',signup:'Join YapaZed to buy and sell',reset:'We will email you a reset link'}[mode]}</p>
{mode==='signup'&&<>{field('user',{name:'first',placeholder:'First name',autoComplete:'given-name'})}{field('user',{name:'last',placeholder:'Last name',autoComplete:'family-name'})}</>}
{field('mail',{name:'email',type:'email',placeholder:'Email address',autoComplete:'email'})}
{mode!=='reset'&&<div className="pwrap">{field('lock',{type:see?'text':'password',placeholder:'Password',value:pw,onChange:e=>setPw(e.target.value)})}<button type="button" onClick={()=>setSee(!see)} aria-label={see?'Hide password':'Show password'}><Ic n="eye"/></button></div>}
{mode==='login'&&<button type="button" className="link" onClick={()=>to('reset')}>Forgot password?</button>}
{mode==='signup'&&<ul className="rules">{rules.map(([t,ok])=><li key={t} className={ok?'ok':''}><i>✓</i>{t}</li>)}</ul>}
{msg&&<p className="note" role="status">{msg}</p>}
<button className="go" disabled={busy}>{busy?'Please wait…':{signup:'Create account',login:'Log In',reset:'Send reset link'}[mode]} ›</button>
{mode==='login'?<><p className="or">New to YapaZed?</p><button type="button" className="ghost" onClick={()=>to('signup')}>Create Account ›</button></>:<p className="or">I have an account. <button type="button" className="link" onClick={()=>to('login')}>Log in</button></p>}</form>
<p className="foot">{mode==='login'?'🔒 Your data is safe with us':'MORE POSSIBILITIES. ALL IN ONE APP.'}</p></div>}
const ICONS={user:'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.800-3.600-5-8-5z',add:'M10 12a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9zm0 2c-4.400 0-8 2.200-8 5v2h16v-2c0-2.800-3.600-5-8-5zm9-7h2v2h2v2h-2v2h-2v-2h-2V9h2z',mail:'M3 5h18v2l-9 6-9-6zm0 4.500 9 6 9-6V19H3z',lock:'M7 10V7a5 5 0 0 1 10 0v3h2v11H5V10zm2 0h6V7a3 3 0 0 0-6 0z',eye:'M12 5c5 0 9 4 10 7-1 3-5 7-10 7S3 15 2 12c1-3 5-7 10-7zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'}
const Ic=({n})=><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d={ICONS[n]}/></svg>
function Chat({back,onCall,onAbout,onDelivery,cid,members,about,listing,uid,mk,other,o,info}){const [ready,setReady]=useState(false),[ctx,setCtx]=useState(about),end=useRef()
useEffect(()=>{setDoc(doc(db,'chats',cid),{members,...(listing&&{listing})},{merge:true}).then(()=>setReady(true)).catch(fail)},[cid])
const m=useQ(()=>ready&&query(collection(db,'chats',cid,'messages'),orderBy('at')),[cid,ready])
useEffect(()=>{end.current?.scrollIntoView({block:'end'})},[m.length])
useEffect(()=>{const read=()=>{if(info?.n&&document.visibilityState==='visible')updateDoc(doc(db,'chats',cid),{['unread.'+mk]:0,['seen.'+mk]:serverTimestamp()}).catch(()=>{})};read();document.addEventListener('visibilitychange',read);return()=>document.removeEventListener('visibilitychange',read)},[info?.n])
const tick=x=>x.pending?['🕓','Sending']:ms(info?.seen?.[other])>=ms(x.at)?['✓✓','Read']:ms(info?.delivered?.[other])>=ms(x.at)?['✓✓','Delivered']:['✓','Sent']
return <div className="chatpage"><div className="row chathead"><button aria-label="Back" onClick={back}>‹</button><Av u={o} s={44}/><b>{o.name}</b><span className="acts">{onCall&&<button className="btn alt" onClick={onCall}>📞 Call</button>}{onDelivery&&<button className="btn alt ride" onClick={onDelivery}>🛵 Request ride</button>}</span></div>
<div className="chatlist">
{m.map(x=>{const mine=mk==='admin'?x.by!==other:x.by===uid,[t,label]=tick(x);return <div key={x.id} className={'msg'+(mine?' mine':'')}>{x.about&&<div className="about" role={onAbout?'button':undefined} tabIndex={onAbout?0:undefined} style={onAbout&&{cursor:'pointer'}} onClick={()=>onAbout?.(x.about)}><img src={x.about.img} alt=""/><span>{x.about.title}<br/><b>{K(x.about.price)}</b>{onAbout&&<><br/><u>View listing ›</u></>}</span></div>}{x.text}<small>{when(x.at)}{mine&&<span className={label==='Read'?'read':''}> {t} {label}</span>}</small></div>})}
{ctx&&<p className="note">Asking about: {ctx.title}</p>}<div ref={end}/></div>
<Say hint="Write a message" onSend={text=>{setCtx(null);send(cid,uid,mk,other,text,ctx).catch(e=>alert(e.code==='permission-denied'?o.name+' is not accepting messages from you.':e.message))}}/></div>}
function Comments({post,list,me,user,mod,login}){const [edit,setEdit]=useState('')
const ref=c=>doc(db,'posts',post.id,'comments',c.id)
return <>{list.map(c=>{const own=c.by===me?.id;return <div className="comment" key={c.id}><Av u={user(c.by)} s={30}/><div><b>{user(c.by).name}</b> <small>{when(c.at)}{c.pending&&' · Sending'}</small>
{edit===c.id?<Edit text={c.text} cancel={()=>setEdit('')} onSave={text=>run(async()=>{await updateDoc(ref(c),{text});setEdit('')})}/>:<p>{c.text}</p>}
{own&&<button className="mini" onClick={()=>setEdit(c.id)}>Edit</button>}{(own||mod)&&<button className="mini" onClick={async()=>{if(await sure('Are you sure you want to delete this comment?'))run(()=>deleteDoc(ref(c)))}}>Delete</button>}</div></div>})}
{me?<Say hint="Write a comment" onSend={text=>run(()=>addDoc(collection(db,'posts',post.id,'comments'),{by:me.id,text,at:serverTimestamp()}))}/>:<button onClick={login}>Log in to comment</button>}</>}
createRoot(document.getElementById('root')).render(<App/>)

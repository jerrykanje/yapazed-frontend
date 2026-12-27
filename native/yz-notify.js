// YapaZed push notifications. Put next to index.js.
module.exports = function (admin) {
  let app; try { app = admin.app("yapazed"); } catch (e) { return console.log("yz-notify off: bridge not configured"); }
  const db = app.firestore(), start = new Date(), err = (e) => console.log("yz-notify", e.message);
  const get = async (c, id) => (id ? (await db.collection(c).doc(id).get()).data() : null) || {};
  const name = async (id) => id === "admin" ? "YapaZed" : (await get("users", id)).name || "Someone";

  async function push(uid, type, tag, title, body, extra = {}) {
    const tokens = (await get("private", uid)).fcm || [];
    if (!tokens.length) return 0;
    const r = await app.messaging().sendEachForMulticast({ tokens,
      data: { type, tag: String(tag), title: String(title), body: String(body), ...extra },
      android: { priority: "high", ttl: type.startsWith("call") ? 45000 : 86400000 } });
    const dead = tokens.filter((t, i) => /not-registered|invalid-registration/.test(r.responses[i].error?.code || ""));
    if (dead.length) await db.collection("private").doc(uid).update({ fcm: admin.firestore.FieldValue.arrayRemove(...dead) });
    return r.successCount;
  }

  global.yzPush = push;
  async function pushAdmins(type, tag, title, body) {
    const admins = await db.collection("admin").get();
    for (const a of admins.docs) await push(a.id, type, tag, title, body);
  }
  const ringKeys = (global.yzRingKeys = global.yzRingKeys || new Map());

  // listings and posts waiting for approval
  for (const coll of ["listings", "posts"]) {
    let first = true;
    db.collection(coll).where("status", "==", "pending").onSnapshot((s) => {
      const skip = first; first = false;
      s.docChanges().forEach(async (ch) => {
        if (skip || ch.type !== "added") return;
        try {
          const x = ch.doc.data();
          await pushAdmins("pending", "pending" + ch.doc.id, "Waiting for approval",
            `${await name(x.owner)} sent a ${coll === "listings" ? "listing: " + x.title : "post"}`);
        } catch (e) { err(e); }
      });
    }, err);
  }

  // messages
  const sent = new Map();
  db.collection("chats").where("lastAt", ">", start).onSnapshot((s) => s.docChanges().forEach(async (ch) => {
    try {
      if (ch.type === "removed") return;
      const c = ch.doc.data(), id = ch.doc.id, at = c.lastAt?.toMillis();
      if (!at || sent.get(id) === at) return;
      sent.set(id, at);
      const fromKey = c.lastBy, to = c.members.find((m) => m !== fromKey);
      if (!to) return;
      const who = await name(fromKey), l = c.listing ? await get("listings", c.listing) : {};
      const about = l.title ? `about ${l.owner === to ? "your " : ""}${l.title}` : "";
      if (to === "admin") {
        const report = String(c.last || "").startsWith("\u26a0 REPORT");
        if (report) { // automatic thank-you to the reporter, once per report
          const reply = db.batch(), FV = admin.firestore.FieldValue;
          reply.create(ch.doc.ref.collection("messages").doc("auto_" + at), { by: "admin", at: FV.serverTimestamp(),
            text: "Thank you for your report. YapaZed will look into it and may contact the seller. If we need more details, we will message you here. Please do not send the seller any money while we check." });
          reply.update(ch.doc.ref, { ["unread." + fromKey]: FV.increment(1) });
          await reply.commit().catch((e) => { if (e.code !== 6) err(e); });
        }
        return await pushAdmins("message", id, report ? "Seller report" : who, report ? `${who} reported a seller` : `${who} sent YapaZed a message`);
      }
      await push(to, "message", id, who, about ? `${who} messaged you ${about}` : `You have a message from ${who} in your inbox`);
      setTimeout(async () => { // one reminder if still unread after 2 hours
        const n = await get("chats", id);
        if (n.lastAt?.toMillis() === at && n.unread?.[to] > 0) push(to, "message", id, who, `You have a message from ${who} ${about || "in your inbox"}`).catch(err);
      }, 2 * 3600 * 1000);
    } catch (e) { err(e); }
  }), err);

  // calls and missed calls
  db.collection("calls").where("at", ">", start).onSnapshot((s) => s.docChanges().forEach(async (ch) => {
    try {
      const c = ch.doc.data(), id = ch.doc.id;
      if (ch.type === "added" && c.status === "ringing") {
        const key = require("crypto").randomUUID();
        ringKeys.set(id, key);
        setTimeout(() => ringKeys.delete(id), 60000);
        await push(c.to, "call", id, "Incoming YapaZed call", `${await name(c.from)} is calling you`, { ringKey: key });
      } else if (ch.type === "removed" || c.status === "accepted") await push(c.to, "call_end", id, "", "");
      else if (c.status === "missed") {
        await push(c.to, "call_end", id, "", "");
        await push(c.to, "missed", "missed" + id, "Missed call", `You missed a call from ${await name(c.from)}`);
      }
    } catch (e) { err(e); }
  }), err);

  // new listings and posts from people you follow (once per item)
  for (const coll of ["listings", "posts"]) {
    let first = true;
    db.collection(coll).where("status", "==", "approved").onSnapshot((s) => {
      const skip = first; first = false;
      s.docChanges().forEach(async (ch) => {
        if (skip || ch.type !== "added") return;
        try {
          await db.collection("yzNotified").doc(ch.doc.id).create({ at: new Date() }); // fails if already sent
          const x = ch.doc.data(), who = await name(x.owner);
          const f = await db.collection("follows").where("to", "==", x.owner).get();
          for (const d of f.docs) await push(d.data().from, coll, ch.doc.id,
            coll === "listings" ? "New listing" : "New post",
            coll === "listings" ? `${who} just listed ${x.title}` : `${who} shared a new post`);
        } catch (e) { if (e.code !== 6) err(e); }
      });
    }, err);
  }
  console.log("yz-notify ready");
};

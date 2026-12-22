import admin from "firebase-admin";
import webpush from "web-push";

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
webpush.setVapidDetails("https://buskjedd-prog.github.io", "BBJZY1MiXUK_fC9hy9CojOcH7A5eB442ryrjaVCUdzsazVyhVtxWUDmyC-gK3jKeGFRndCH125TSj1NHOMxuXgU", process.env.VAPID_PRIVATE_KEY.trim());

// TZ staat in de workflow op Europe/Amsterdam
const nu = new Date();
const twee = n => String(n).padStart(2, "0");
const datum = `${nu.getFullYear()}-${twee(nu.getMonth() + 1)}-${twee(nu.getDate())}`;
const tijd = `${twee(nu.getHours())}:${twee(nu.getMinutes())}`;
const dag = (nu.getDay() + 6) % 7;
const t = new Date(Date.UTC(nu.getFullYear(), nu.getMonth(), nu.getDate()));
t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
const even = Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7) % 2 === 0;

const laat = (await db.collection("taken").get()).docs.filter(doc => {
  const x = doc.data();
  if (!x.tijd || !/^\d{1,2}:\d{2}$/.test(x.tijd) || x.gemeld === `${datum} ${x.tijd}`) return false;
  const vandaag = x.week === "een"
    ? !x.klaar && x.datum <= datum
    : x.dag === dag && x.klaar !== datum && (x.week === "elke" || (x.week === "even") === even);
  return vandaag && x.tijd.padStart(5, "0") <= tijd;
});

const test = process.env.GITHUB_EVENT_NAME === "workflow_dispatch";
if (laat.length || test) {
  const bericht = JSON.stringify(laat.length
    ? { titel: "Te laat", tekst: laat.map(d => d.data().naam).join(", ") }
    : { titel: "Huishouden", tekst: "Testmelding: het werkt!" });
  const subs = (await db.collection("abonnementen").get()).docs;
  let gelukt = 0;
  for (const s of subs) {
    try { await webpush.sendNotification(s.data(), bericht); gelukt++; }
    catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await s.ref.delete();
      else console.log("Versturen mislukt, code", e.statusCode);
    }
  }
  console.log(`${gelukt} van ${subs.length} toestellen bereikt`);
  if (gelukt) await Promise.all(laat.map(d => d.ref.update({ gemeld: `${datum} ${d.data().tijd}` })));
}

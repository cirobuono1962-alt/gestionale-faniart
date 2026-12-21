// AUTH: login, ruoli (admin, operatore, lettore), password
let currentUser = null;
let currentUserData = null;

function mapAuthError(code) {
  const m = {
    "auth/user-not-found": "Utente non trovato.",
    "auth/wrong-password": "Password errata.",
    "auth/invalid-email": "Email non valida.",
    "auth/too-many-requests": "Troppi tentativi. Riprova più tardi.",
    "auth/invalid-credential": "Credenziali non valide.",
    "auth/weak-password": "Password troppo corta (minimo 6 caratteri)."
  };
  return m[code] || "Errore di autenticazione. Riprova.";
}

async function login(email, password) {
  try {
    const c = await auth.signInWithEmailAndPassword(email.trim(), password);
    return c.user;
  } catch (e) { throw mapAuthError(e.code); }
}

async function logout() {
  await auth.signOut();
  currentUser = null;
  currentUserData = null;
}

async function caricaDatiUtente(uid) {
  const d = await db.collection("utenti").doc(uid).get();
  if (!d.exists) throw new Error("Utente non abilitato. Contatta l'amministratore.");
  currentUserData = d.data();
  return currentUserData;
}

function isAdmin() { return currentUserData?.ruolo === "admin"; }
function puoScrivere() { return isAdmin() || currentUserData?.ruolo === "operatore"; }

async function inviaResetPassword(email) {
  try { await auth.sendPasswordResetEmail(email.trim().toLowerCase()); }
  catch (e) { throw mapAuthError(e.code); }
}

async function cambiaPassword(nuova) {
  if (!currentUser) throw "Devi essere autenticato.";
  try { await currentUser.updatePassword(nuova); }
  catch (e) {
    if (e.code === "auth/requires-recent-login") throw "Per sicurezza esci, rientra e riprova.";
    throw mapAuthError(e.code);
  }
}

function onAuthChange(cb) {
  auth.onAuthStateChanged(async (user) => {
    currentUser = user;
    if (user) {
      try { await caricaDatiUtente(user.uid); }
      catch (e) { await logout(); cb(null, e.message); return; }
    } else { currentUserData = null; }
    cb(user);
  });
}

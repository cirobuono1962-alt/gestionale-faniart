// Incolla qui la configurazione del NUOVO progetto Firebase (Impostazioni progetto > Le tue app > Web).
const firebaseConfig = {
  apiKey: "INCOLLA_QUI",
  authDomain: "INCOLLA_QUI.firebaseapp.com",
  projectId: "INCOLLA_QUI",
  appId: "INCOLLA_QUI"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

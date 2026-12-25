// Progetto Firebase "Gestionale Faniart". Questi dati non sono segreti: la protezione sta negli accessi e in firestore.rules.
// Con apiKey vuota l'app parte in modalità prova, con dati inventati.
const firebaseConfig = {
  apiKey: "AIzaSyD3Mu9TxoGWvm0BoIG-LC8twMEO8U90X5Y",
  authDomain: "gestionale-faniart.firebaseapp.com",
  projectId: "gestionale-faniart",
  storageBucket: "gestionale-faniart.firebasestorage.app",
  messagingSenderId: "523356989220",
  appId: "1:523356989220:web:69d837cd3e3341c78f35b1"
};
const MODALITA_PROVA = !firebaseConfig.apiKey;

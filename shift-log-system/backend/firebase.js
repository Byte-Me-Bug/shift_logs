import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAjgytoxTUAymxAZGc1S0I-NgHxT9PO-dI",
  authDomain: "shift-log-system.firebaseapp.com",
  projectId: "shift-log-system",
  storageBucket: "shift-log-system.firebasestorage.app",
  messagingSenderId: "806172417486",
  appId: "1:806172417486:web:a70f86497cb596869e1f9f"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

export { db };

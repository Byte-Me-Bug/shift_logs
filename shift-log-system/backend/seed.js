import { collection, setDoc, getDocs, doc, deleteDoc } from "firebase/firestore";
import { db } from './firebase.js';

const seedData = async () => {
    try {
        console.log("Clearing old test data...");

        // Quick clear logic for demo setup
        const usersCol = await getDocs(collection(db, "users"));
        usersCol.forEach(async (d) => await deleteDoc(doc(db, "users", d.id)));

        const shiftsCol = await getDocs(collection(db, "shifts"));
        shiftsCol.forEach(async (d) => await deleteDoc(doc(db, "shifts", d.id)));

        console.log("Seeding test shifts with explicit IDs...");
        await setDoc(doc(db, "shifts", "shift_morning"), { shift_name: "Morning", start_time: "08:00", end_time: "16:00", next_shift: "shift_afternoon" });
        await setDoc(doc(db, "shifts", "shift_afternoon"), { shift_name: "Afternoon", start_time: "16:00", end_time: "00:00", next_shift: "shift_night" });
        await setDoc(doc(db, "shifts", "shift_night"), { shift_name: "Night", start_time: "00:00", end_time: "08:00", next_shift: "shift_morning" });

        console.log("Seeding test users with explicit IDs...");
        await setDoc(doc(db, "users", "sup001"), { supervisor_id: "sup001", name: "Alice Waters", email: "alice@test.com", phone: "555-0101", assigned_shift: "shift_morning", role: "Supervisor" });
        await setDoc(doc(db, "users", "sup002"), { supervisor_id: "sup002", name: "Bob Builder", email: "bob@test.com", phone: "555-0102", assigned_shift: "shift_afternoon", role: "Supervisor" });
        await setDoc(doc(db, "users", "sup003"), { supervisor_id: "sup003", name: "Charlie Nightly", email: "charlie@test.com", phone: "555-0103", assigned_shift: "shift_night", role: "Supervisor" });

        console.log("Database seeded successfully!");
        process.exit(0);
    } catch (err) {
        console.error("Seeding failed:", err);
        process.exit(1);
    }
};

seedData();

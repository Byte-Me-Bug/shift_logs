import React, { useState } from 'react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { LogIn } from 'lucide-react';

export default function Login({ onLogin }) {
    const [supervisorId, setSupervisorId] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleLogin = async (e) => {
        e.preventDefault();
        if (!supervisorId) return;

        setLoading(true);
        setError('');

        try {
            const q = query(collection(db, "users"), where("supervisor_id", "==", supervisorId));
            const querySnapshot = await getDocs(q);

            if (!querySnapshot.empty) {
                const userData = querySnapshot.docs[0].data();
                onLogin(userData); // { supervisor_id, name, assigned_shift, role }
            } else {
                setError('Supervisor ID not found. Try sup001, sup002, or sup003.');
            }
        } catch (err) {
            console.error(err);
            setError('Error connecting to database.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '80vh' }}>
            <div className="glass-panel" style={{ padding: '3rem', width: '100%', maxWidth: '400px', textAlign: 'center' }}>
                <h1 style={{ marginBottom: '2rem', fontSize: '2rem', background: 'linear-gradient(135deg, #60a5fa, #c084fc)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                    Shift Log System
                </h1>
                <p style={{ color: 'var(--text-muted)', marginBottom: '2rem' }}>Enter your Supervisor ID to continue</p>

                <form onSubmit={handleLogin}>
                    <input
                        type="text"
                        className="input-field"
                        placeholder="Supervisor ID (e.g., sup001)"
                        value={supervisorId}
                        onChange={(e) => setSupervisorId(e.target.value)}
                    />
                    {error && <p style={{ color: 'var(--accent-red)', marginBottom: '1rem', fontSize: '0.9rem' }}>{error}</p>}
                    <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={loading}>
                        {loading ? 'Authenticating...' : <><LogIn size={20} /> Login</>}
                    </button>
                </form>
            </div>
        </div>
    );
}

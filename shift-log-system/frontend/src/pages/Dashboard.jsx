import React, { useState, useEffect } from 'react';
import { db } from '../firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import VoiceRecorder from '../components/VoiceRecorder';
import { Bell, LogOut, ClipboardList, CheckCircle, Trash2 } from 'lucide-react';

export default function Dashboard({ user, onLogout }) {
    const [shiftData, setShiftData] = useState(null);
    const [logs, setLogs] = useState([]);
    const [notifications, setNotifications] = useState([]);
    const [processingEnd, setProcessingEnd] = useState(false);
    const [expandedNotifId, setExpandedNotifId] = useState(null);

    const unreadCount = notifications.filter(n => n.status !== 'read').length;

    useEffect(() => {
        fetchShiftData();
        fetchNotifications();
    }, [user]);

    useEffect(() => {
        if (shiftData) {
            fetchLogs();
        }
    }, [shiftData]);

    const fetchShiftData = async () => {
        // Query the document by its string ID directly instead of shift_name
        try {
            const shiftRef = await getDocs(query(collection(db, "shifts"), where("__name__", "==", user.assigned_shift)));
            if (!shiftRef.empty) {
                setShiftData(shiftRef.docs[0].data());
            }
        } catch(e) { console.error(e); }
    };

    const fetchLogs = async () => {
        try {
            const res = await fetch(`http://localhost:5000/api/logs?shift=${user.assigned_shift}`);
            if (!res.ok) throw new Error('Failed to fetch logs');
            const data = await res.json();
            setLogs(Array.isArray(data) ? data : []);
        } catch (e) {
            console.error(e);
            setLogs([]);
        }
    };

    const fetchNotifications = async () => {
        try {
            const res = await fetch(`http://localhost:5000/api/notifications?supervisor_id=${user.supervisor_id}`);
            if (!res.ok) throw new Error('Failed to fetch notifications');
            const data = await res.json();
            setNotifications(Array.isArray(data) ? data : []);
        } catch (e) {
            console.error(e);
            setNotifications([]);
        }
    };

    const handleDeleteLog = async (logId) => {
        if (!window.confirm("Are you sure you want to delete this log?")) return;
        try {
            await fetch(`http://localhost:5000/api/logs/${logId}`, { method: 'DELETE' });
            fetchLogs();
        } catch (e) {
            console.error(e);
            alert('Failed to delete log.');
        }
    };

    const handleNotificationClick = async (n) => {
        setExpandedNotifId(expandedNotifId === n.id ? null : n.id);
        if (n.status !== 'read') {
            try {
                await fetch(`http://localhost:5000/api/notifications/${n.id}/read`, { method: 'PUT' });
                setNotifications(notifications.map(notif => notif.id === n.id ? { ...notif, status: 'read' } : notif));
            } catch (e) {
                console.error("Failed to mark notification as read", e);
            }
        }
    };

    const handleEndShift = async () => {
        if (!shiftData) return;
        setProcessingEnd(true);

        try {
            // Find the next supervisor (simplified logic for prototype)
            const q = query(collection(db, "users"), where("assigned_shift", "==", shiftData.next_shift));
            const qs = await getDocs(q);
            const nextSupervisorId = qs.empty ? 'Unknown' : qs.docs[0].data().supervisor_id;

            await fetch('http://localhost:5000/api/shift/end', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    shift_id: user.assigned_shift, // Used to query logs in DB
                    shift_name: shiftData.shift_name, // Used for displaying "Morning" in summary text
                    next_shift_name: shiftData.next_shift,
                    next_supervisor_id: nextSupervisorId
                })
            });
            alert('Shift ended. Summary generated and next shift notified.');
            fetchLogs();
        } catch (e) {
            console.error(e);
            alert('Failed to end shift.');
        } finally {
            setProcessingEnd(false);
        }
    };

    return (
        <div>
            <div className="header glass-panel" style={{ padding: '1rem 2rem' }}>
                <div>
                    <h1>Welcome, {user.name}</h1>
                    <p style={{ color: 'var(--text-muted)' }}>
                        Role: {user.role} | Shift: {user.assigned_shift}
                        {shiftData && ` (${shiftData.start_time} - ${shiftData.end_time})`}
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                    <div style={{ position: 'relative', cursor: 'pointer' }}>
                        <Bell size={24} color={unreadCount > 0 ? 'var(--accent-red)' : 'var(--text-muted)'} />
                        {unreadCount > 0 && (
                            <span className="notification-badge" style={{ position: 'absolute', top: '-8px', right: '-8px' }}>
                                {unreadCount}
                            </span>
                        )}
                    </div>
                    <button className="btn btn-outline" onClick={onLogout}>
                        <LogOut size={18} /> Logout
                    </button>
                </div>
            </div>

            <div className="dashboard-grid">
                <div className="main-content">
                    <div className="card glass-panel">
                        <h3><ClipboardList size={20} /> Add New Shift Log</h3>
                        <VoiceRecorder user={user} shiftData={shiftData} onLogSubmitted={fetchLogs} />
                    </div>

                    <div className="card glass-panel" style={{ marginTop: '2rem' }}>
                        <h3>Current Shift Logs ({logs.length})</h3>
                        {logs.length === 0 ? (
                            <p style={{ color: 'var(--text-muted)' }}>No logs submitted yet for this shift.</p>
                        ) : (
                            logs.map(log => (
                                <div key={log.id} className={`log-item ${log.priority === 'High' ? 'high-priority' : ''}`}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                            <strong>Issue: {log.issue}</strong>
                                            {log.handed_over_to === user.assigned_shift && (
                                                <span className="handover-tag">Handover</span>
                                            )}
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                {log.created_at?.seconds ? new Date(log.created_at.seconds * 1000).toLocaleTimeString() : new Date(log.created_at).toLocaleTimeString()}
                                            </span>
                                            <button 
                                                onClick={() => handleDeleteLog(log.id)}
                                                style={{ background: 'none', border: 'none', color: 'var(--accent-red)', cursor: 'pointer', padding: 0 }}
                                                title="Delete Log"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </div>
                                    <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Action: {log.action}</p>
                                    <p style={{ fontSize: '0.9rem', color: 'var(--accent-blue)' }}>Pending: {log.pending}</p>
                                </div>
                            ))
                        )}
                    </div>
                </div>

                <div className="sidebar">
                    <div className="card glass-panel">
                        <h3>Handover Alerts</h3>
                        {notifications.length === 0 ? (
                            <p style={{ color: 'var(--text-muted)' }}>No new handovers.</p>
                        ) : (
                            notifications.map(n => (
                                <div key={n.id} 
                                     onClick={() => handleNotificationClick(n)}
                                     style={{ 
                                         padding: '1rem', 
                                         background: n.status === 'read' ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)', 
                                         borderLeft: `4px solid ${n.status === 'read' ? '#22c55e' : '#ef4444'}`,
                                         borderRadius: '8px', 
                                         marginBottom: '1rem',
                                         cursor: 'pointer',
                                         transition: 'all 0.3s ease'
                                     }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <p style={{ fontWeight: 500, margin: 0, fontSize: '0.95rem' }}>{n.message}</p>
                                        {n.status === 'read' && <CheckCircle size={16} color="#22c55e" style={{ flexShrink: 0, marginLeft: '0.5rem' }} />}
                                    </div>
                                    
                                    {expandedNotifId === n.id && n.detailed_logs && n.detailed_logs.length > 0 && (
                                        <div style={{ marginTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '0.75rem' }}>
                                            <h4 style={{ fontSize: '0.85rem', marginBottom: '0.5rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Shift Log Details</h4>
                                            {n.detailed_logs.map((log, idx) => (
                                                <div key={idx} style={{ marginBottom: '0.75rem', padding: '0.75rem', background: 'rgba(0,0,0,0.25)', borderRadius: '6px' }}>
                                                    <p style={{ fontSize: '0.85rem', margin: '0 0 0.25rem 0' }}><strong style={{ color: '#fff' }}>Issue:</strong> <span style={{ color: 'var(--text-muted)' }}>{log.issue}</span></p>
                                                    <p style={{ fontSize: '0.85rem', margin: '0 0 0.25rem 0' }}><strong style={{ color: '#fff' }}>Action:</strong> <span style={{ color: 'var(--text-muted)' }}>{log.action}</span></p>
                                                    <p style={{ fontSize: '0.85rem', margin: 0 }}><strong style={{ color: 'var(--accent-blue)' }}>Pending:</strong> <span style={{ color: 'var(--accent-blue)' }}>{log.pending}</span></p>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    {expandedNotifId === n.id && (!n.detailed_logs || n.detailed_logs.length === 0) && (
                                        <div style={{ marginTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '0.5rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                            No detailed logs available for this shift.
                                        </div>
                                    )}
                                </div>
                            ))
                        )}
                    </div>

                    <div className="card glass-panel" style={{ marginTop: '2rem' }}>
                        <h3>Shift Actions</h3>
                        <button
                            className="btn btn-primary"
                            style={{ width: '100%', justifyConte
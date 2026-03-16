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
            const sortedData = Array.isArray(data) 
                ? data.sort((a, b) => (b.sent_time?.seconds || 0) - (a.sent_time?.seconds || 0))
                : [];
            setNotifications(sortedData);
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

    const handleResolveLog = async (notifId, logId) => {
        console.log("Attempting to resolve log:", logId, "from notification:", notifId);
        if (!logId || logId === "undefined") {
            console.error("Critical error: logId is missing or invalid!");
            alert("Error: Log ID not found. This might be an old notification. Try refreshing.");
            return;
        }

        try {
            const res = await fetch(`http://localhost:5000/api/logs/${logId}/resolve`, { method: 'PUT' });
            if (res.ok) {
                console.log("Backend resolution success!");
                setNotifications(notifications.map(n => {
                    if (n.id === notifId) {
                        return { 
                            ...n, 
                            detailed_logs: n.detailed_logs.map(log => 
                                (log.log_id === logId || n.log_id === logId) ? { ...log, status: 'resolved' } : log
                            )
                        };
                    }
                    return n;
                }));
                // Check if this resolved the only log in the current view
                setLogs(logs.map(l => l.id === logId ? { ...l, status: 'resolved' } : l));
            } else {
                const errorData = await res.json();
                console.error("Backend resolution failed:", errorData);
                alert("Failed to resolve log on the server.");
            }
        } catch (e) {
            console.error("Failed to connect to backend", e);
            alert("Connection error while resolving log.");
        }
    };

    const handleDeleteNotification = async (e, notifId) => {
        e.stopPropagation();
        if (!window.confirm("Delete this handover notification?")) return;
        try {
            const res = await fetch(`http://localhost:5000/api/notifications/${notifId}`, { method: 'DELETE' });
            if (res.ok) {
                setNotifications(notifications.filter(n => n.id !== notifId));
            }
        } catch (e) {
            console.error("Failed to delete notification", e);
        }
    };

    const handleEndShift = async () => {
        if (!shiftData) return;
        setProcessingEnd(true);
        try {
            const q = query(collection(db, "users"), where("assigned_shift", "==", shiftData.next_shift));
            const qs = await getDocs(q);
            const nextSupervisorId = qs.empty ? 'Unknown' : qs.docs[0].data().supervisor_id;
            await fetch('http://localhost:5000/api/shift/end', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    shift_id: user.assigned_shift,
                    shift_name: shiftData.shift_name,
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
                                <div key={log.id} className={`log-item ${log.priority === 'High' ? 'high-priority' : ''} ${log.status === 'resolved' ? 'resolved-bg' : ''}`} style={log.status === 'resolved' ? { borderLeft: '4px solid #22c55e' } : {}}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                            <strong>Issue: {log.issue}</strong>
                                            {log.status === 'resolved' && <span className="status-tag" style={{ background: '#22c55e22', color: '#22c55e', fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px' }}>Resolved</span>}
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
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </div>
                                    <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Action: {log.action}</p>
                                    <p style={{ fontSize: '0.9rem', color: log.status === 'resolved' ? '#22c55e' : 'var(--accent-blue)' }}>Pending: {log.pending}</p>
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
                            notifications.map(n => {
                                const isLogResolved = n.is_log && n.detailed_logs?.[0]?.status === 'resolved';
                                const canDelete = !n.is_log || isLogResolved;
                                const isGreen = isLogResolved || n.status === 'read';

                                return (
                                    <div key={n.id} 
                                         onClick={() => handleNotificationClick(n)}
                                         style={{ 
                                             padding: '1rem', 
                                             background: isGreen ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)', 
                                             borderLeft: `4px solid ${isGreen ? '#22c55e' : '#ef4444'}`,
                                             borderRadius: '8px', 
                                             marginBottom: '1rem',
                                             cursor: 'pointer',
                                             transition: 'all 0.3s ease'
                                         }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <p style={{ fontWeight: 500, margin: 0, fontSize: '0.95rem', color: isGreen ? '#fff' : '#ef4444' }}>{n.message}</p>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                {n.status === 'read' && <CheckCircle size={16} color="#22c55e" />}
                                                <button 
                                                    onClick={(e) => handleDeleteNotification(e, n.id)}
                                                    disabled={!canDelete}
                                                    style={{ 
                                                        background: 'none', 
                                                        border: 'none', 
                                                        color: canDelete ? 'var(--accent-red)' : 'var(--text-muted)', 
                                                        cursor: canDelete ? 'pointer' : 'not-allowed',
                                                        opacity: canDelete ? 1 : 0.3
                                                    }}
                                                    title={!canDelete ? "Resolve all logs in this group to delete" : "Delete Notification"}
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        </div>
                                        
                                        {expandedNotifId === n.id && n.detailed_logs && (
                                            <div style={{ marginTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '0.75rem' }}>
                                                {n.detailed_logs.map((log, idx) => (
                                                    <div key={idx} style={{ marginBottom: '0.75rem', padding: '0.75rem', background: 'rgba(0,0,0,0.25)', borderRadius: '6px' }}>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                                            <div>
                                                                <p style={{ fontSize: '0.85rem', margin: '0 0 0.25rem 0' }}><strong style={{ color: '#fff' }}>Issue:</strong> {log.issue}</p>
                                                                <p style={{ fontSize: '0.85rem', margin: '0 0 0.25rem 0' }}><strong style={{ color: '#fff' }}>Action:</strong> {log.action}</p>
                                                                <p style={{ fontSize: '0.85rem', margin: 0 }}><strong style={{ color: log.status === 'resolved' ? '#22c55e' : 'var(--accent-blue)' }}>Pending:</strong> {log.pending}</p>
                                                            </div>
                                                            {log.status === 'resolved' ? (
                                                                <CheckCircle size={18} color="#22c55e" />
                                                            ) : (
                                                                <button 
                                                                    onClick={(e) => { e.stopPropagation(); handleResolveLog(n.id, n.log_id || log.log_id); }}
                                                                    className="btn" 
                                                                    style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem', background: 'var(--accent-blue)', color: 'white' }}
                                                                >Resolve</button>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>

                    <div className="card glass-panel" style={{ marginTop: '2rem' }}>
                        <h3>Shift Actions</h3>
                        <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={handleEndShift} disabled={processingEnd}>
                            <CheckCircle size={18} /> {processingEnd ? 'Ending Shift...' : 'End Shift & Handover'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

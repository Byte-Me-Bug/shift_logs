import React, { useState, useRef } from 'react';
import { Mic, MicOff, Send, Loader } from 'lucide-react';

export default function VoiceRecorder({ user, shiftData, onLogSubmitted }) {
    const [isRecording, setIsRecording] = useState(false);
    const [transcript, setTranscript] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const recognitionRef = useRef(null);

    const startRecording = () => {
        // using Web Speech API natively available in modern browsers
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            alert("Speech Recognition API is not supported in this browser. Please use Chrome.");
            return;
        }

        recognitionRef.current = new SpeechRecognition();
        recognitionRef.current.continuous = true;
        recognitionRef.current.interimResults = true;

        recognitionRef.current.onstart = () => {
            setIsRecording(true);
            setTranscript('');
        };

        recognitionRef.current.onresult = (event) => {
            let currentTranscript = '';
            for (let i = 0; i < event.results.length; i++) {
                currentTranscript += event.results[i][0].transcript;
            }
            setTranscript(currentTranscript);
        };

        recognitionRef.current.onerror = (event) => {
            console.error("Speech recognition error", event.error);
            setIsRecording(false);
        };

        recognitionRef.current.onend = () => {
            setIsRecording(false);
        };

        recognitionRef.current.start();
    };

    const stopRecording = () => {
        if (recognitionRef.current) {
            recognitionRef.current.stop();
        }
    };

    const handleSubmit = async () => {
        if (!transcript) return;
        setIsSubmitting(true);

        try {
            const response = await fetch('http://localhost:5000/api/logs', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    supervisor_id: user.supervisor_id,
                    supervisor_name: user.name,
                    shift: user.assigned_shift,
                    next_shift: shiftData?.next_shift,
                    voice_transcript: transcript
                })
            });

            if (response.ok) {
                setTranscript('');
                onLogSubmitted();
            } else {
                alert('Failed to submit log');
            }
        } catch (e) {
            console.error(e);
            alert("Error submitting log");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div>
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '1rem' }}>
                <button
                    className={`btn ${isRecording ? 'btn-danger' : 'btn-primary'}`}
                    onClick={isRecording ? stopRecording : startRecording}
                    style={{ borderRadius: '50%', width: '60px', height: '60px', padding: 0, justifyContent: 'center' }}
                >
                    {isRecording ? <MicOff size={24} /> : <Mic size={24} />}
                </button>
                <div>
                    {isRecording ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span className="recording-indicator"></span>
                            <span style={{ color: 'var(--accent-red)', fontWeight: 500 }}>Listening...</span>
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Say things like "Issue is ... Action taken is ... Pending is ..."</p>
                        </div>
                    ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Click to start speaking</span>
                    )}
                </div>
            </div>

            <textarea
                className="input-field"
                style={{ minHeight: '120px', resize: 'vertical' }}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder="Transcript will appear here... Or type manually."
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                    className="btn btn-primary"
                    onClick={handleSubmit}
                    disabled={!transcript || isSubmitting}
                >
                    {isSubmitting ? <><Loader size={18} className="spin" /> Parsing & Saving...</> : <><Send size={18} /> Submit Log</>}
                </button>
            </div>
        </div>
    );
}

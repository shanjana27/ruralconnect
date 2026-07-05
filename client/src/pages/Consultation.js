import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { appointmentAPI, consultationAPI, prescriptionAPI } from '../services/api';
import io from 'socket.io-client';

const Consultation = () => {
  const { appointmentId } = useParams();
  const [appointment, setAppointment] = useState(null);
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState('');
  const [showPrescription, setShowPrescription] = useState(false);
  const [prescription, setPrescription] = useState({
    diagnosis: '',
    medicines: [{ name: '', dosage: '', duration: '', instructions: '' }],
    advice: ''
  });
  
  const localVideoRef = useRef();
  const remoteVideoRef = useRef();
  const socketRef = useRef();
  const peerConnectionRef = useRef();

  useEffect(() => {
    fetchAppointment();
    initializeSocket();
    return () => {
      if (socketRef.current) socketRef.current.disconnect();
      if (peerConnectionRef.current) peerConnectionRef.current.close();
    };
  }, []);

  const fetchAppointment = async () => {
    try {
      const res = await appointmentAPI.getById(appointmentId);
      setAppointment(res.data.data);
    } catch (error) {
      console.error(error);
    }
  };

  const initializeSocket = () => {
    socketRef.current = io('http://localhost:5000');
    socketRef.current.emit('join-room', appointmentId);

    socketRef.current.on('receive-message', (data) => {
      setMessages(prev => [...prev, data]);
    });

    // Handle incoming offer (callee side)
    socketRef.current.on('offer', async (offer) => {
      if (!peerConnectionRef.current) return;
      try {
        await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await peerConnectionRef.current.createAnswer();
        await peerConnectionRef.current.setLocalDescription(answer);
        socketRef.current.emit('answer', { roomId: appointmentId, answer });
      } catch (err) {
        console.error('Error handling offer:', err);
      }
    });

    // Handle incoming answer (caller side)
    socketRef.current.on('answer', async (answer) => {
      if (!peerConnectionRef.current) return;
      try {
        await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(answer));
      } catch (err) {
        console.error('Error handling answer:', err);
      }
    });

    // Handle ICE candidates
    socketRef.current.on('ice-candidate', async (candidate) => {
      if (!peerConnectionRef.current) return;
      try {
        await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.error('Error adding ICE candidate:', err);
      }
    });
  };

  const setupPeerConnection = (stream) => {
    const configuration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
    const pc = new RTCPeerConnection(configuration);
    peerConnectionRef.current = pc;

    stream.getTracks().forEach(track => pc.addTrack(track, stream));

    pc.ontrack = (event) => {
      remoteVideoRef.current.srcObject = event.streams[0];
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socketRef.current.emit('ice-candidate', { roomId: appointmentId, candidate: event.candidate });
      }
    };

    return pc;
  };

  const startVideoCall = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localVideoRef.current.srcObject = stream;

      const pc = setupPeerConnection(stream);

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socketRef.current.emit('offer', { roomId: appointmentId, offer });

      await consultationAPI.create({ appointmentId });
    } catch (error) {
      console.error('Error starting video call:', error);
    }
  };

  // Called when remote peer joins — set up peer connection to receive their offer
  const joinCall = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localVideoRef.current.srcObject = stream;
      setupPeerConnection(stream);
    } catch (error) {
      console.error('Error joining call:', error);
    }
  };

  const sendMessage = () => {
    if (message.trim()) {
      const data = { roomId: appointmentId, message, sender: 'user' };
      socketRef.current.emit('send-message', data);
      setMessages(prev => [...prev, data]);
      setMessage('');
    }
  };

  const handlePrescriptionSubmit = async () => {
    try {
      await prescriptionAPI.create({
        patient: appointment.patient._id,
        appointment: appointmentId,
        ...prescription
      });
      alert('Prescription sent successfully!');
      setShowPrescription(false);
    } catch (error) {
      alert('Failed to send prescription');
    }
  };

  if (!appointment) return <div>Loading...</div>;

  return (
    <div className="min-h-screen bg-gray-100 p-4">
      <div className="container mx-auto">
        <h1 className="text-3xl font-bold mb-4">Consultation Room</h1>

        <div className="grid md:grid-cols-3 gap-4">
          <div className="md:col-span-2 bg-white rounded-lg shadow-md p-4">
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <h3 className="font-semibold mb-2">Your Video</h3>
                <video ref={localVideoRef} autoPlay muted className="w-full bg-black rounded"></video>
              </div>
              <div>
                <h3 className="font-semibold mb-2">Remote Video</h3>
                <video ref={remoteVideoRef} autoPlay className="w-full bg-black rounded"></video>
              </div>
            </div>
            <button onClick={startVideoCall} className="bg-emerald-600 text-white px-6 py-2 rounded hover:bg-emerald-700">Start Video Call</button>
            <button onClick={joinCall} className="ml-2 bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700">Join Call</button>
            {appointment.doctor && (
              <button onClick={() => setShowPrescription(true)} className="ml-4 bg-indigo-600 text-white px-6 py-2 rounded hover:bg-indigo-700">Create Prescription</button>
            )}
          </div>

          <div className="bg-white rounded-lg shadow-md p-4">
            <h3 className="font-semibold mb-4">Chat</h3>
            <div className="h-96 overflow-y-auto mb-4 border rounded p-2">
              {messages.map((msg, idx) => (
                <div key={idx} className="mb-2 p-2 bg-gray-100 rounded">
                  <p className="text-sm">{msg.message}</p>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input type="text" className="flex-1 border rounded px-3 py-2" value={message} onChange={(e) => setMessage(e.target.value)} onKeyPress={(e) => e.key === 'Enter' && sendMessage()} placeholder="Type message..." />
              <button onClick={sendMessage} className="bg-emerald-600 text-white px-4 py-2 rounded hover:bg-emerald-700">Send</button>
            </div>
          </div>
        </div>

        {showPrescription && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-lg p-6 max-w-2xl w-full max-h-screen overflow-y-auto">
              <h2 className="text-2xl font-bold mb-4">Create Prescription</h2>
              <div className="mb-4">
                <label className="block text-gray-700 mb-2">Diagnosis</label>
                <textarea className="w-full border rounded px-3 py-2" value={prescription.diagnosis} onChange={(e) => setPrescription({...prescription, diagnosis: e.target.value})}></textarea>
              </div>
              <div className="mb-4">
                <label className="block text-gray-700 mb-2">Medicines</label>
                {prescription.medicines.map((med, idx) => (
                  <div key={idx} className="grid grid-cols-4 gap-2 mb-2">
                    <input type="text" placeholder="Medicine" className="border rounded px-2 py-1" value={med.name} onChange={(e) => {
                      const newMeds = [...prescription.medicines];
                      newMeds[idx].name = e.target.value;
                      setPrescription({...prescription, medicines: newMeds});
                    }} />
                    <input type="text" placeholder="Dosage" className="border rounded px-2 py-1" value={med.dosage} onChange={(e) => {
                      const newMeds = [...prescription.medicines];
                      newMeds[idx].dosage = e.target.value;
                      setPrescription({...prescription, medicines: newMeds});
                    }} />
                    <input type="text" placeholder="Duration" className="border rounded px-2 py-1" value={med.duration} onChange={(e) => {
                      const newMeds = [...prescription.medicines];
                      newMeds[idx].duration = e.target.value;
                      setPrescription({...prescription, medicines: newMeds});
                    }} />
                    <input type="text" placeholder="Instructions" className="border rounded px-2 py-1" value={med.instructions} onChange={(e) => {
                      const newMeds = [...prescription.medicines];
                      newMeds[idx].instructions = e.target.value;
                      setPrescription({...prescription, medicines: newMeds});
                    }} />
                  </div>
                ))}
                <button onClick={() => setPrescription({...prescription, medicines: [...prescription.medicines, { name: '', dosage: '', duration: '', instructions: '' }]})} className="text-emerald-600 hover:underline">+ Add Medicine</button>
              </div>
              <div className="mb-4">
                <label className="block text-gray-700 mb-2">Advice</label>
                <textarea className="w-full border rounded px-3 py-2" value={prescription.advice} onChange={(e) => setPrescription({...prescription, advice: e.target.value})}></textarea>
              </div>
              <div className="flex gap-2">
                <button onClick={handlePrescriptionSubmit} className="bg-emerald-600 text-white px-6 py-2 rounded hover:bg-emerald-700">Send Prescription</button>
                <button onClick={() => setShowPrescription(false)} className="bg-gray-500 text-white px-6 py-2 rounded hover:bg-gray-600">Cancel</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Consultation;

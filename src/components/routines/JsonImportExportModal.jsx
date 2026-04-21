import React, { useState } from 'react';
import { collection, query, where, getDocs, addDoc } from 'firebase/firestore';
import { db, auth } from '../../firebase';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Download, FileJson, BookOpen, Copy, UploadCloud } from 'lucide-react';
import { EXERCISES as STATIC_EXERCISES } from '../../db/exercises';

const EXAMPLE_ROUTINE = [
  {
    "name": "EJEMPLO: PUSH DAY",
    "exercises": [
      {
        "name": "PRESS DE BANCA",
        "muscle": "PECHO",
        "type": "BARRA",
        "sets": [
          { "setType": "W", "rpe": "5" },
          { "setType": "R", "rpe": "8" },
          { "setType": "F", "rpe": "10" }
        ]
      }
    ]
  }
];

const JsonImportExportModal = ({ isOpen, onClose, routines, onImport }) => {
  const [jsonInput, setJsonInput] = useState('');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleExport = () => {
    const exportData = routines.map(r => ({
      name: r.name,
      exercises: r.exercises || []
    }));
    setJsonInput(JSON.stringify(exportData, null, 2));
    setError('');
  };

  const handleExample = () => {
    setJsonInput(JSON.stringify(EXAMPLE_ROUTINE, null, 2));
    setError('');
  };

  const handleDictionary = async () => {
    try {
      const qCustom = query(collection(db, 'custom_exercises'), where('userId', '==', auth.currentUser.uid));
      const snap = await getDocs(qCustom);
      const customEx = snap.docs.map(d => d.data());

      const staticExList = Object.values(STATIC_EXERCISES).flat().map(ex => ({
        name: ex.name,
        muscle: ex.muscle,
        type: ex.type
      }));

      const customExList = customEx.map(ex => ({
        name: ex.name,
        muscle: ex.muscle,
        type: ex.type,
        isCustom: true
      }));

      const fullDictionary = [...staticExList, ...customExList];
      setJsonInput(JSON.stringify(fullDictionary, null, 2));
      setError('');
    } catch (err) {
      console.error(err);
      setError('Error cargando el diccionario de ejercicios.');
    }
  };

  const handleImport = async () => {
    setError('');
    try {
      const parsed = JSON.parse(jsonInput);
      if (!Array.isArray(parsed)) {
        throw new Error("El JSON debe ser una lista/array de rutinas.");
      }
      await onImport(parsed);
      onClose();
      setJsonInput('');
    } catch (err) {
      setError(err.message);
    }
  };

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(jsonInput);
      alert("Copiado al portapapeles");
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <Card className="w-full max-w-2xl bg-black border-accent/30 p-6 max-h-[90vh] flex flex-col">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-display font-black uppercase tracking-widest text-white">Importar / Exportar JSON</h2>
          <button onClick={onClose} className="text-white/40 hover:text-white p-2">✕</button>
        </div>
        
        <div className="flex gap-2 mb-4 overflow-x-auto pb-2 custom-scrollbar">
          <Button variant="secondary" onClick={handleExport} icon={Download} className="text-[0.65rem] flex-shrink-0">Mis Rutinas</Button>
          <Button variant="secondary" onClick={handleExample} icon={FileJson} className="text-[0.65rem] flex-shrink-0">Ver Ejemplo</Button>
          <Button variant="secondary" onClick={handleDictionary} icon={BookOpen} className="text-[0.65rem] flex-shrink-0 text-accent/80 border-accent/20">Diccionario Ejercicios</Button>
          <Button variant="secondary" onClick={copyToClipboard} icon={Copy} className="text-[0.65rem] flex-shrink-0 ml-auto">Copiar</Button>
        </div>

        <textarea
          className="flex-1 w-full bg-white/5 border border-white/10 rounded-xl p-4 text-white font-mono text-sm focus:outline-none focus:border-accent resize-none min-h-[300px]"
          value={jsonInput}
          onChange={(e) => setJsonInput(e.target.value)}
          placeholder="Pega aquí tu JSON de rutinas..."
        />
        
        {error && <p className="text-red-500 text-xs mt-2 font-bold">{error}</p>}

        <div className="mt-4 flex gap-3">
          <Button onClick={handleImport} className="flex-1 bg-accent text-black font-black uppercase" icon={UploadCloud}>
            Importar Rutinas
          </Button>
        </div>
      </Card>
    </div>
  );
};

export default JsonImportExportModal;

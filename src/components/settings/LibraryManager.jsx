import React, { useState, useEffect } from 'react';
import { sheetMotion } from '../ui/motionPresets';
import { toSentenceCase } from '../../utils/formatText';
import { motion, AnimatePresence } from 'framer-motion';
import { db, auth } from '../../firebase';
import { collection, query, where, onSnapshot, doc, deleteDoc, addDoc, setDoc } from 'firebase/firestore';
import { Search, Plus, Trash2, Edit2, Dumbbell, Save, X, Info } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Badge } from '../ui/Badge';
import { EXERCISES as STATIC_EXERCISES } from '../../db/exercises';
import { useToast } from '../ui/Toast';
import { useConfirm } from '../ui/ConfirmDialog';
import { deduplicateCustomExercises } from '../../utils/exerciseResolution';
import { parseRestInputs } from '../../utils/restTimer';
import RestFields from '../workout-logger/RestFields';

const LibraryManager = () => {
    const toast = useToast();
    const confirm = useConfirm();
    const [customExercises, setCustomExercises] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [editingEx, setEditingEx] = useState(null);
    const [isCreating, setIsCreating] = useState(false);
    const [loading, setLoading] = useState(true);

    const [formData, setFormData] = useState({
        name: '',
        muscle: 'PECHO',
        type: 'BARRA',
        restInputs: {}
    });

    useEffect(() => {
        if (!auth.currentUser) return;
        
        const q = query(collection(db, 'custom_exercises'), where('userId', '==', auth.currentUser.uid));
        const unsub = onSnapshot(q, (snap) => {
            setCustomExercises(snap.docs.map(customDoc => {
                const data = customDoc.data();
                return { ...data, docId: customDoc.id, exerciseId: data.exerciseId || data.id || customDoc.id };
            }));
            setLoading(false);
        }, (err) => {
            console.error(err);
            setLoading(false);
        });

        return () => unsub();
    }, []);

    const handleDelete = async (id) => {
        if (!auth.currentUser) return toast('Debes iniciar sesión', 'error');
        const ok = await confirm({
            title: '¿Eliminar este ejercicio?',
            message: 'Esta acción no se puede deshacer.',
            confirmLabel: 'Eliminar',
            tone: 'danger',
        });
        if (!ok) return;
        try {
            await deleteDoc(doc(db, 'custom_exercises', id));
            toast('Ejercicio eliminado', 'success');
        } catch (err) {
            console.error("Error al eliminar:", err);
            toast('No se pudo eliminar el ejercicio.', 'error');
        }
    };

    const handleSave = async () => {
        if (!auth.currentUser) return toast('Debes iniciar sesión', 'error');
        if (!formData.name.trim()) return toast('El nombre es obligatorio', 'warning');
        
        const { rest, error } = parseRestInputs(formData.restInputs);
        if (error) return toast(error, 'warning');

        try {
            const { restInputs: _restInputs, ...fields } = formData;
            const data = {
                ...fields,
                rest,
                name: formData.name.toUpperCase(),
                userId: auth.currentUser.uid,
                updatedAt: new Date()
            };

            if (editingEx) {
                await setDoc(doc(db, 'custom_exercises', editingEx.docId), data, { merge: true });
            } else {
                await addDoc(collection(db, 'custom_exercises'), data);
            }
            
            setEditingEx(null);
            setIsCreating(false);
            setFormData({ name: '', muscle: 'PECHO', type: 'BARRA', restInputs: {} });
            toast(editingEx ? 'Ejercicio actualizado' : 'Ejercicio guardado', 'success');
        } catch (err) {
            console.error("Error al guardar:", err);
            toast('No se pudo guardar. Revisa tu conexión o si el bloqueador de anuncios interfiere.', 'error');
        }
    };

    const startEdit = (ex) => {
        setEditingEx(ex);
        setFormData({ name: ex.name, muscle: ex.muscle, type: ex.type, restInputs: { ...(ex.rest || {}) } });
        setIsCreating(true);
    };

    const visibleCustomExercises = deduplicateCustomExercises(customExercises);

    const filteredStatic = Object.entries(STATIC_EXERCISES).flatMap(([, list]) => 
        list.filter(ex => ex.name.toLowerCase().includes(searchQuery.toLowerCase()))
    );

    const filteredCustom = visibleCustomExercises.filter(ex => 
        ex.name.toLowerCase().includes(searchQuery.toLowerCase())
    );

    return (
        <div className="space-y-6 md:space-y-10 text-left">
            {/* Header & Search */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="relative flex-1">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" size={18} />
                    <Input 
                        placeholder="Buscar en mi biblioteca..." 
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-12 h-14 bg-surface border-line text-lg"
                    />
                </div>
                <Button 
                    onClick={() => { setIsCreating(true); setEditingEx(null); setFormData({ name: '', muscle: 'PECHO', type: 'BARRA', restInputs: {} }); }} 
                    className="h-14 px-8 bg-accent text-black font-semibold "
                    icon={Plus}
                >
                    Añadir Nuevo
                </Button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Custom Exercises List */}
                <div className="space-y-4">
                    <div className="flex items-center gap-3 mb-6">
                        <Dumbbell size={18} className="text-accent" />
                        <h2 className="text-sm font-semibold text-ink-2">Mis Ejercicios</h2>
                        <Badge variant="muted" className="ml-auto text-xs font-bold">{filteredCustom.length}</Badge>
                    </div>

                    <div className="space-y-2">
                        {filteredCustom.map(ex => (
                            <Card key={ex.docId} className="p-4 bg-surface border-line flex items-center justify-between group hover:border-accent/20 transition-all">
                                <div className="flex flex-col">
                                    <span className="text-[0.85rem] font-semibold text-white tracking-tight">{toSentenceCase(ex.name)}</span>
                                    <div className="flex gap-2 mt-1">
                                        <span className="text-xs font-bold text-accent/60 ">{toSentenceCase(ex.muscle)}</span>
                                        <span className="text-xs font-bold text-ink-3 ">/</span>
                                        <span className="text-xs font-bold text-ink-3 ">{ex.type}</span>
                                    </div>
                                </div>
                                <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button onClick={() => startEdit(ex)} className="p-2 text-ink-2 hover:text-accent transition-colors"><Edit2 size={16} /></button>
                                    <button onClick={() => handleDelete(ex.docId)} className="p-2 text-ink-2 hover:text-red-500 transition-colors"><Trash2 size={16} /></button>
                                </div>
                            </Card>
                        ))}
                        {filteredCustom.length === 0 && !loading && (
                            <div className="py-12 text-center bg-surface border border-dashed border-line rounded-2xl">
                                <p className="text-xs font-bold text-white/10 ">No has creado ejercicios propios</p>
                            </div>
                        )}
                    </div>
                </div>

                {/* Predefined Exercises (Read-only) */}
                <div className="space-y-4 opacity-40 grayscale hover:opacity-60 transition-all">
                    <div className="flex items-center gap-3 mb-6">
                        <Info size={18} className="text-ink-3" />
                        <h2 className="text-sm font-semibold text-ink-3">Biblioteca Global</h2>
                        <Badge variant="muted" className="ml-auto text-xs font-bold text-white/10">{filteredStatic.length}</Badge>
                    </div>
                    <div className="space-y-2 max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
                        {filteredStatic.map(ex => (
                            <div key={ex.id || ex.name} className="p-4 bg-surface border border-line rounded-2xl flex items-center justify-between">
                                <div className="flex flex-col">
                                    <span className="text-[0.75rem] font-semibold text-ink-2 tracking-tight">{toSentenceCase(ex.name)}</span>
                                    <span className="text-xs font-bold text-white/10 mt-1">{toSentenceCase(ex.muscle)}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Modal de Creación/Edición */}
            <AnimatePresence>
                {isCreating && (
                    <div className="fixed inset-0 z-[300] flex items-center justify-center p-6 bg-black/90 backdrop-blur-sm">
                        <motion.div {...sheetMotion} className="w-full max-w-md">
                            <Card className="p-4 md:p-6 border-accent/20 bg-[#0A0A0B] rounded-2xl shadow-[0_0_100px_rgba(0,0,0,1)]">
                                <div className="flex justify-between items-center mb-8">
                                    <h3 className="text-2xl font-display font-semibold text-accent ">{editingEx ? 'Editar' : 'Nuevo'} Ejercicio</h3>
                                    <button onClick={() => setIsCreating(false)} className="p-2 text-ink-3 hover:text-white"><X size={24} /></button>
                                </div>
                                
                                <div className="space-y-6">
                                    <Input 
                                        label="Nombre del ejercicio" 
                                        placeholder="Ej: DOMINADAS CON LASTRE" 
                                        value={formData.name}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    />

                                    <div className="space-y-2">
                                        <label className="text-xs font-semibold text-ink-2 block ml-1">Grupo Muscular</label>
                                        <select 
                                            className="w-full bg-surface border border-line p-4 rounded-2xl text-white outline-none focus:border-accent text-sm"
                                            value={formData.muscle}
                                            onChange={(e) => setFormData({ ...formData, muscle: e.target.value })}
                                        >
                                            {['PECHO', 'ESPALDA', 'PIERNAS', 'HOMBROS', 'BRAZOS', 'CORE', 'OTROS'].map(m => (
                                                <option key={m} value={m} className="bg-[#0A0A0B]">{m}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="space-y-2">
                                        <label className="text-xs font-semibold text-ink-2 block ml-1">Tipo de Carga</label>
                                        <select 
                                            className="w-full bg-surface border border-line p-4 rounded-2xl text-white outline-none focus:border-accent text-sm"
                                            value={formData.type}
                                            onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                                        >
                                            {['BARRA', 'MANCUERNA', 'MÁQUINA', 'CABLE', 'PESO CORPORAL', 'KETTLEBELL', 'BANDA'].map(t => (
                                                <option key={t} value={t} className="bg-[#0A0A0B]">{t}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <RestFields value={formData.restInputs} onChange={(restInputs) => setFormData({ ...formData, restInputs })} />

                                    <div className="flex flex-col gap-3 pt-6">
                                        <Button className="py-5 bg-accent text-black font-semibold " onClick={handleSave} icon={Save}>
                                            {editingEx ? 'Actualizar' : 'Guardar'}
                                        </Button>
                                        <Button variant="ghost" className="py-4 text-ink-2" onClick={() => setIsCreating(false)}>Cancelar</Button>
                                    </div>
                                </div>
                            </Card>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default LibraryManager;

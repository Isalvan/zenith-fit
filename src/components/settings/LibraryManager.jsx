import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { db, auth } from '../../firebase';
import { collection, query, where, onSnapshot, doc, deleteDoc, updateDoc, addDoc, setDoc } from 'firebase/firestore';
import { Search, Plus, Trash2, Edit2, Dumbbell, Save, X, Info } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Badge } from '../ui/Badge';
import { EXERCISES as STATIC_EXERCISES } from '../../db/exercises';
import { useToast } from '../ui/Toast';
import { deduplicateCustomExercises } from '../../utils/exerciseResolution';

const LibraryManager = () => {
    const toast = useToast();
    const [customExercises, setCustomExercises] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [editingEx, setEditingEx] = useState(null);
    const [isCreating, setIsCreating] = useState(false);
    const [loading, setLoading] = useState(true);

    const [formData, setFormData] = useState({
        name: '',
        muscle: 'PECHO',
        type: 'BARRA'
    });

    useEffect(() => {
        if (!auth.currentUser) return;
        
        const q = query(collection(db, 'custom_exercises'), where('userId', '==', auth.currentUser.uid));
        const unsub = onSnapshot(q, (snap) => {
            setCustomExercises(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
            setLoading(false);
        }, (err) => {
            console.error(err);
            setLoading(false);
        });

        return () => unsub();
    }, []);

    const handleDelete = async (id) => {
        if (!auth.currentUser) return toast('Debes iniciar sesión', 'error');
        if (!window.confirm('¿Eliminar este ejercicio permanentemente?')) return;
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
        
        try {
            const data = {
                ...formData,
                name: formData.name.toUpperCase(),
                userId: auth.currentUser.uid,
                updatedAt: new Date()
            };

            if (editingEx) {
                await setDoc(doc(db, 'custom_exercises', editingEx.id), data, { merge: true });
            } else {
                await addDoc(collection(db, 'custom_exercises'), data);
            }
            
            setEditingEx(null);
            setIsCreating(false);
            setFormData({ name: '', muscle: 'PECHO', type: 'BARRA' });
            toast(editingEx ? 'Ejercicio actualizado' : 'Ejercicio guardado', 'success');
        } catch (err) {
            console.error("Error al guardar:", err);
            toast('No se pudo guardar. Revisa tu conexión o si el bloqueador de anuncios interfiere.', 'error');
        }
    };

    const startEdit = (ex) => {
        setEditingEx(ex);
        setFormData({ name: ex.name, muscle: ex.muscle, type: ex.type });
        setIsCreating(true);
    };

    const visibleCustomExercises = deduplicateCustomExercises(customExercises);

    const filteredStatic = Object.entries(STATIC_EXERCISES).flatMap(([muscle, list]) => 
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
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20" size={18} />
                    <Input 
                        placeholder="BUSCAR EN MI BIBLIOTECA..." 
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-12 h-14 bg-white/[0.02] border-white/5 text-lg"
                    />
                </div>
                <Button 
                    onClick={() => { setIsCreating(true); setEditingEx(null); setFormData({ name: '', muscle: 'PECHO', type: 'BARRA' }); }} 
                    className="h-14 px-8 bg-accent text-black font-black uppercase tracking-widest shadow-[0_10px_30px_rgba(var(--accent-rgb),0.3)]"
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
                        <h2 className="text-sm font-black tracking-[0.3em] uppercase text-white/40">Mis Ejercicios</h2>
                        <Badge variant="muted" className="ml-auto text-[0.6rem] font-bold">{filteredCustom.length}</Badge>
                    </div>

                    <div className="space-y-2">
                        {filteredCustom.map(ex => (
                            <Card key={ex.id} className="p-4 bg-white/[0.02] border-white/5 flex items-center justify-between group hover:border-accent/20 transition-all">
                                <div className="flex flex-col">
                                    <span className="text-[0.85rem] font-black text-white uppercase tracking-tight">{ex.name}</span>
                                    <div className="flex gap-2 mt-1">
                                        <span className="text-[0.6rem] font-bold text-accent/60 uppercase">{ex.muscle}</span>
                                        <span className="text-[0.6rem] font-bold text-white/20 uppercase">/</span>
                                        <span className="text-[0.6rem] font-bold text-white/20 uppercase">{ex.type}</span>
                                    </div>
                                </div>
                                <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button onClick={() => startEdit(ex)} className="p-2 text-white/40 hover:text-accent transition-colors"><Edit2 size={16} /></button>
                                    <button onClick={() => handleDelete(ex.id)} className="p-2 text-white/40 hover:text-red-500 transition-colors"><Trash2 size={16} /></button>
                                </div>
                            </Card>
                        ))}
                        {filteredCustom.length === 0 && !loading && (
                            <div className="py-12 text-center bg-white/[0.01] border border-dashed border-white/5 rounded-3xl">
                                <p className="text-[0.65rem] font-bold text-white/10 uppercase tracking-widest italic">No has creado ejercicios propios</p>
                            </div>
                        )}
                    </div>
                </div>

                {/* Predefined Exercises (Read-only) */}
                <div className="space-y-4 opacity-40 grayscale hover:opacity-60 transition-all">
                    <div className="flex items-center gap-3 mb-6">
                        <Info size={18} className="text-white/20" />
                        <h2 className="text-sm font-black tracking-[0.3em] uppercase text-white/20">Biblioteca Global</h2>
                        <Badge variant="muted" className="ml-auto text-[0.6rem] font-bold text-white/10">{filteredStatic.length}</Badge>
                    </div>
                    <div className="space-y-2 max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
                        {filteredStatic.map(ex => (
                            <div key={ex.id || ex.name} className="p-4 bg-white/[0.01] border border-white/5 rounded-2xl flex items-center justify-between">
                                <div className="flex flex-col">
                                    <span className="text-[0.75rem] font-black text-white/30 uppercase tracking-tight">{ex.name}</span>
                                    <span className="text-[0.55rem] font-bold text-white/10 uppercase mt-1">{ex.muscle}</span>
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
                        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="w-full max-w-md">
                            <Card className="p-8 md:p-10 border-accent/20 bg-[#0A0A0B] rounded-[2.5rem] shadow-[0_0_100px_rgba(0,0,0,1)]">
                                <div className="flex justify-between items-center mb-8">
                                    <h3 className="text-2xl font-display font-black text-accent uppercase italic">{editingEx ? 'Editar' : 'Nuevo'} Ejercicio</h3>
                                    <button onClick={() => setIsCreating(false)} className="p-2 text-white/20 hover:text-white"><X size={24} /></button>
                                </div>
                                
                                <div className="space-y-6">
                                    <Input 
                                        label="Nombre del ejercicio" 
                                        placeholder="Ej: DOMINADAS CON LASTRE" 
                                        value={formData.name}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    />

                                    <div className="space-y-2">
                                        <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-widest block ml-1">Grupo Muscular</label>
                                        <select 
                                            className="w-full bg-white/[0.03] border border-white/10 p-4 rounded-2xl text-white outline-none focus:border-accent text-sm"
                                            value={formData.muscle}
                                            onChange={(e) => setFormData({ ...formData, muscle: e.target.value })}
                                        >
                                            {['PECHO', 'ESPALDA', 'PIERNAS', 'HOMBROS', 'BRAZOS', 'CORE', 'OTROS'].map(m => (
                                                <option key={m} value={m} className="bg-[#0A0A0B]">{m}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="space-y-2">
                                        <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-widest block ml-1">Tipo de Carga</label>
                                        <select 
                                            className="w-full bg-white/[0.03] border border-white/10 p-4 rounded-2xl text-white outline-none focus:border-accent text-sm"
                                            value={formData.type}
                                            onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                                        >
                                            {['BARRA', 'MANCUERNA', 'MÁQUINA', 'CABLE', 'PESO CORPORAL', 'KETTLEBELL', 'BANDA'].map(t => (
                                                <option key={t} value={t} className="bg-[#0A0A0B]">{t}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="flex flex-col gap-3 pt-6">
                                        <Button className="py-5 bg-accent text-black font-black shadow-[0_10px_40px_rgba(var(--accent-rgb),0.3)]" onClick={handleSave} icon={Save}>
                                            {editingEx ? 'Actualizar' : 'Guardar'}
                                        </Button>
                                        <Button variant="ghost" className="py-4 text-white/40" onClick={() => setIsCreating(false)}>Cancelar</Button>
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

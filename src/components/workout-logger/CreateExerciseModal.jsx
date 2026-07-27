import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';

const CreateExerciseModal = ({ isOpen, onClose, newEx, setNewEx, onCreate }) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[210] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/95 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, y: 100 }} 
            animate={{ opacity: 1, y: 0 }} 
            exit={{ opacity: 0, y: 100 }} 
            className="w-full max-w-md"
          >
            <Card className="p-8 md:p-10 border-accent/20 text-left bg-[#0A0A0B] rounded-t-[2.5rem] md:rounded-3xl shadow-[0_-20px_100px_rgba(0,0,0,1)]">
              <div className="w-12 h-1 bg-white/10 rounded-full mx-auto mb-8 md:hidden" />
              <h3 className="text-2xl md:text-3xl font-display font-black mb-8 text-accent italic uppercase tracking-tight">Nuevo Ejercicio</h3>
              <div className="space-y-6 md:space-y-8 text-left">
                <Input 
                  label="Nombre del ejercicio" 
                  placeholder="Ej: DOMINADAS CON LASTRE" 
                  value={newEx.name} 
                  onChange={(e) => setNewEx({...newEx, name: e.target.value})} 
                  className="h-14 text-lg md:text-base md:h-12"
                />
                <div className="space-y-2 text-left">
                  <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block px-1">Grupo Muscular</label>
                  <select 
                    className="w-full bg-white/[0.03] border border-white/10 p-4 md:p-3 rounded-2xl text-white outline-none focus:border-accent text-base md:text-sm appearance-none cursor-pointer min-h-[56px] md:min-h-[48px]"
                    value={newEx.muscle}
                    onChange={(e) => setNewEx({...newEx, muscle: e.target.value})}
                  >
                    {['PECHO', 'ESPALDA', 'PIERNAS', 'HOMBROS', 'BRAZOS', 'CORE'].map(m => (
                      <option key={m} value={m} className="bg-[#0A0A0B] text-white">{m}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2 text-left">
                  <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block px-1">Tipo de Carga</label>
                  <select 
                    className="w-full bg-white/[0.03] border border-white/10 p-4 md:p-3 rounded-2xl text-white outline-none focus:border-accent text-base md:text-sm appearance-none cursor-pointer min-h-[56px] md:min-h-[48px]"
                    value={newEx.type}
                    onChange={(e) => setNewEx({...newEx, type: e.target.value})}
                  >
                    {['BARRA', 'MANCUERNA', 'MÁQUINA', 'CABLE', 'PESO CORPORAL'].map(t => (
                      <option key={t} value={t} className="bg-[#0A0A0B] text-white">{t}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-3 pt-6">
                  <Button variant="primary" className="py-5 text-base font-black" onClick={onCreate}>Crear Ejercicio</Button>
                  <Button variant="ghost" className="py-4 text-sm font-bold text-white/40" onClick={onClose}>Volver</Button>
                </div>
              </div>
            </Card>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default CreateExerciseModal;

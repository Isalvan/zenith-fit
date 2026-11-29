import React from 'react';
import { sheetMotion } from '../ui/motionPresets';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import RestFields from './RestFields';

const CreateExerciseModal = ({ isOpen, onClose, newEx, setNewEx, onCreate }) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[210] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/95 backdrop-blur-sm">
          <motion.div
            {...sheetMotion}
            className="w-full max-w-md"
          >
            <Card className="p-4 md:p-6 border-accent/20 text-left bg-[#0A0A0B] rounded-t-[2.5rem] md:rounded-2xl shadow-[0_-20px_100px_rgba(0,0,0,1)]">
              <div className="w-12 h-1 bg-surface-3 rounded-full mx-auto mb-8 md:hidden" />
              <h3 className="text-2xl md:text-3xl font-display font-semibold mb-8 text-accent tracking-tight">Nuevo ejercicio</h3>
              <div className="space-y-6 md:space-y-8 text-left">
                <Input
                  label="Nombre del ejercicio"
                  placeholder="Ej: DOMINADAS CON LASTRE"
                  value={newEx.name}
                  onChange={(e) => setNewEx({...newEx, name: e.target.value})}
                  className="h-14 text-lg md:text-base md:h-12"
                />
                <div className="space-y-2 text-left">
                  <label className="text-xs font-semibold text-ink-2 block px-1">Grupo muscular</label>
                  <select
                    className="w-full bg-surface border border-line p-4 md:p-3 rounded-2xl text-white outline-none focus:border-accent text-base appearance-none cursor-pointer min-h-[56px] md:min-h-[48px]"
                    value={newEx.muscle}
                    onChange={(e) => setNewEx({...newEx, muscle: e.target.value})}
                  >
                    {['PECHO', 'ESPALDA', 'PIERNAS', 'HOMBROS', 'BRAZOS', 'CORE'].map(m => (
                      <option key={m} value={m} className="bg-[#0A0A0B] text-white">{m}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2 text-left">
                  <label className="text-xs font-semibold text-ink-2 block px-1">Tipo de carga</label>
                  <select
                    className="w-full bg-surface border border-line p-4 md:p-3 rounded-2xl text-white outline-none focus:border-accent text-base appearance-none cursor-pointer min-h-[56px] md:min-h-[48px]"
                    value={newEx.type}
                    onChange={(e) => setNewEx({...newEx, type: e.target.value})}
                  >
                    {['BARRA', 'MANCUERNA', 'MÁQUINA', 'CABLE', 'PESO CORPORAL'].map(t => (
                      <option key={t} value={t} className="bg-[#0A0A0B] text-white">{t}</option>
                    ))}
                  </select>
                </div>
                <RestFields value={newEx.restInputs} onChange={(restInputs) => setNewEx({...newEx, restInputs})} />
                <div className="flex flex-col gap-3 pt-6">
                  <Button variant="primary" className="py-5 text-base font-semibold" onClick={onCreate}>Crear ejercicio</Button>
                  <Button variant="ghost" className="py-4 text-sm font-bold text-ink-2" onClick={onClose}>Volver</Button>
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

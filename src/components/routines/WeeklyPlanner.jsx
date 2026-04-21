import React, { useState, useEffect } from 'react';
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, auth } from '../../firebase';
import { Card } from '../ui/Card';
import { Plus, CalendarDays } from 'lucide-react';

const DAYS_OF_WEEK = [
  { id: 1, label: 'Lunes', short: 'L' },
  { id: 2, label: 'Martes', short: 'M' },
  { id: 3, label: 'Miércoles', short: 'X' },
  { id: 4, label: 'Jueves', short: 'J' },
  { id: 5, label: 'Viernes', short: 'V' },
  { id: 6, label: 'Sábado', short: 'S' },
  { id: 0, label: 'Domingo', short: 'D' }
];

const WeeklyPlanner = ({ routines }) => {
  const [weeklyPlan, setWeeklyPlan] = useState({ 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null });
  const [editingDay, setEditingDay] = useState(null);

  useEffect(() => {
    if (!auth.currentUser) return;
    
    const fetchPlan = async () => {
      const planRef = doc(db, 'weekly_plans', auth.currentUser.uid);
      const planSnap = await getDoc(planRef);
      if (planSnap.exists()) {
        setWeeklyPlan(planSnap.data());
      }
    };
    
    fetchPlan();

    const unsub = onSnapshot(doc(db, 'weekly_plans', auth.currentUser.uid), (doc) => {
      if (doc.exists()) {
        setWeeklyPlan(doc.data());
      }
    });
    return () => unsub();
  }, []);

  const assignRoutineToDay = async (dayId, routineId) => {
    if (!auth.currentUser) return;
    const planRef = doc(db, 'weekly_plans', auth.currentUser.uid);
    const updatedPlan = { ...weeklyPlan, [dayId]: routineId };
    
    try {
      await setDoc(planRef, updatedPlan, { merge: true });
      setEditingDay(null);
    } catch (err) {
      console.error("Error updating weekly plan:", err);
    }
  };

  return (
    <div className="mb-12 md:mb-16">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 bg-accent/10 rounded-xl">
          <CalendarDays size={20} className="text-accent" />
        </div>
        <h2 className="text-xl font-display font-black tracking-tight uppercase">Plan Semanal</h2>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-7 gap-2 md:gap-4">
        {DAYS_OF_WEEK.map((day) => {
          const assignedRoutineId = weeklyPlan[day.id];
          const assignedRoutine = routines.find(r => r.id === assignedRoutineId);
          const isEditing = editingDay === day.id;

          return (
            <div key={day.id} className="flex flex-col gap-2">
              <div className="text-[0.6rem] font-black text-white/40 uppercase tracking-widest text-center">{day.label}</div>
              
              {!isEditing ? (
                <button 
                  onClick={() => setEditingDay(day.id)}
                  className={`w-full aspect-[2/1] md:aspect-square flex flex-col items-center justify-center rounded-2xl border transition-all duration-300 p-2 text-center cursor-pointer ${assignedRoutine ? 'bg-accent/10 border-accent/30 text-accent hover:bg-accent/20' : 'bg-white/5 border-white/10 text-white/20 hover:bg-white/10 hover:text-white/40 border-dashed'}`}
                >
                  {assignedRoutine ? (
                    <span className="text-[0.65rem] md:text-xs font-black uppercase tracking-tight leading-tight line-clamp-2">{assignedRoutine.name}</span>
                  ) : (
                    <Plus size={16} />
                  )}
                </button>
              ) : (
                <div className="w-full relative z-[120]">
                  <Card className="absolute top-0 left-0 w-full min-w-[200px] p-2 bg-black/95 border-accent/40 shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-xl">
                    <p className="text-[0.55rem] font-black text-white/40 uppercase tracking-widest mb-2 px-2">Selecciona rutina</p>
                    <div className="space-y-1 max-h-[200px] overflow-y-auto pr-1 custom-scrollbar">
                      <button 
                        onClick={() => assignRoutineToDay(day.id, null)}
                        className="w-full text-left px-3 py-2 rounded-xl text-[0.65rem] font-bold text-red-400 hover:bg-red-500/10 uppercase transition-colors"
                      >
                        DESCANSO (Ninguna)
                      </button>
                      {routines.map(r => (
                        <button 
                          key={r.id}
                          onClick={() => assignRoutineToDay(day.id, r.id)}
                          className="w-full text-left px-3 py-2 rounded-xl text-[0.65rem] font-bold text-white hover:bg-white/10 hover:text-accent uppercase transition-colors line-clamp-1"
                        >
                          {r.name}
                        </button>
                      ))}
                    </div>
                    <button onClick={() => setEditingDay(null)} className="w-full mt-2 py-1.5 text-[0.55rem] font-black text-white/30 hover:text-white uppercase tracking-widest">Cerrar</button>
                  </Card>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default WeeklyPlanner;

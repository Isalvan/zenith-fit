import React, { useState, useEffect, useMemo } from 'react';
import { db, auth } from '../firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { useToast } from './ui/Toast';
import { LogoutButton } from './layout/Navigation';
import { useWorkouts } from '../context/WorkoutsContext';

// La importación de Strava ocurre fuera de la app: aquí solo se puede saber qué ha llegado
const isStravaWorkout = (w) => w.source === 'strava' || /^strava[_-]/i.test(w.id || '') || /strava/i.test(w.name || '');

const DAYS = [
    { id: 1, label: 'L' },
    { id: 2, label: 'M' },
    { id: 3, label: 'X' },
    { id: 4, label: 'J' },
    { id: 5, label: 'V' },
    { id: 6, label: 'S' },
    { id: 0, label: 'D' },
];

const ProfileView = ({ onLogout }) => {
  const toast = useToast();
  const { workouts } = useWorkouts();
  const lastStravaImport = useMemo(() => workouts.find(isStravaWorkout)?.createdAt || null, [workouts]);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  
  // Perfil Físico
  const [height, setHeight] = useState('');
  const [birthDate, setBirthDate] = useState('');

  // Objetivos
  const [goal, setGoal] = useState('');
  const [availableDays, setAvailableDays] = useState([]);
  
  // Contexto Médico/Extra
  const [injuries, setInjuries] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    const fetchProfile = async () => {
      if (!auth.currentUser) return;
      try {
        const docRef = doc(db, 'user_settings', auth.currentUser.uid);
        const snap = await getDoc(docRef);
        if (snap.exists()) {
          const data = snap.data();
          setHeight(data.height || '');
          setBirthDate(data.birthDate || '');
          setGoal(data.goal || '');
          setAvailableDays(data.availableDays || []);
          setInjuries(data.injuries || '');
          setDescription(data.description || '');
          const scale = data.effortScale || 'RPE';
          setEffortScale(scale);
          localStorage.setItem('zenith_effort_scale', scale);
        }
      } catch (err) {
        console.error("Error al cargar perfil:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, []);

  // Escala de esfuerzo (RPE vs RIR)
  const [effortScale, setEffortScale] = useState(() => localStorage.getItem('zenith_effort_scale') || 'RPE');

  const handleSave = async () => {
    if (!auth.currentUser) return;
    setIsSaving(true);
    try {
      const docRef = doc(db, 'user_settings', auth.currentUser.uid);
      await setDoc(docRef, {
        height,
        birthDate,
        goal,
        availableDays,
        weeklyTarget: availableDays.length,
        injuries,
        description,
        effortScale,
        updatedAt: new Date()
      }, { merge: true });

      localStorage.setItem('zenith_effort_scale', effortScale);
      toast('Perfil guardado', 'success');
    } catch (err) {
      console.error("Error al guardar perfil:", err);
      toast('Error al guardar los cambios.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleAvailableDay = (dayId) => {
    if (availableDays.includes(dayId)) {
      setAvailableDays(availableDays.filter(id => id !== dayId));
    } else {
      setAvailableDays([...availableDays, dayId]);
    }
  };

  if (loading) return null;

  const fieldClass = 'w-full h-12 px-3.5 min-w-0 rounded-xl bg-surface-2 border border-transparent text-white text-base focus:outline-none focus:border-accent transition-colors placeholder:text-ink-3';
  const areaClass = 'w-full min-h-[110px] p-3.5 rounded-xl bg-surface-2 border border-transparent text-white text-base focus:outline-none focus:border-accent transition-colors placeholder:text-ink-3 resize-none';

  return (
    <div className="max-w-[720px] mx-auto px-4 md:px-8 pt-5 md:pt-10 pb-8 text-left">
      <header className="reveal mb-4">
        <h1 className="text-2xl md:text-4xl font-display font-bold tracking-tight text-white">Perfil</h1>
        <p className="text-sm text-ink-2 mt-1">Tus datos y objetivos, para personalizar los análisis.</p>
      </header>

      <div className="space-y-3">
        <section className="reveal bg-surface border border-line rounded-2xl p-4 md:p-6">
          <h2 className="text-base font-semibold mb-4">Datos físicos</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-sm text-ink-2 min-w-0">
              Altura (cm)
              <input
                type="number"
                inputMode="numeric"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                placeholder="180"
                className={`${fieldClass} mt-1 num`}
              />
            </label>
            <label className="block text-sm text-ink-2 min-w-0">
              Fecha de nacimiento
              <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className={`${fieldClass} mt-1 pr-3.5`} />
            </label>
          </div>
        </section>

        <section className="reveal bg-surface border border-line rounded-2xl p-4 md:p-6">
          <h2 className="text-base font-semibold mb-4">Objetivos</h2>

          <label className="block text-sm text-ink-2">
            Meta principal
            <select value={goal} onChange={(e) => setGoal(e.target.value)} className={`${fieldClass} mt-1 appearance-none`}>
              <option value="" disabled className="bg-zinc-900">¿Qué buscas conseguir?</option>
              <option value="Hipertrofia" className="bg-zinc-900">Hipertrofia (ganar músculo)</option>
              <option value="Fuerza" className="bg-zinc-900">Fuerza máxima</option>
              <option value="Perdida de Grasa" className="bg-zinc-900">Pérdida de grasa / definición</option>
              <option value="Mantenimiento" className="bg-zinc-900">Mantenimiento y salud</option>
              <option value="Rendimiento" className="bg-zinc-900">Rendimiento deportivo</option>
            </select>
          </label>

          <div className="mt-5">
            <p className="text-sm text-ink-2">Escala de esfuerzo</p>
            <div className="grid grid-cols-2 gap-1 p-1 mt-1 rounded-xl bg-surface-2" role="radiogroup">
              {['RPE', 'RIR'].map((scale) => (
                <button
                  key={scale}
                  type="button"
                  role="radio"
                  aria-checked={effortScale === scale}
                  onClick={() => setEffortScale(scale)}
                  className={`h-10 rounded-lg text-sm font-medium transition-colors cursor-pointer ${effortScale === scale ? 'bg-surface-3 text-white' : 'text-ink-2'}`}
                >
                  {scale}
                </button>
              ))}
            </div>
            <p className="text-xs text-ink-3 mt-2">
              {effortScale === 'RPE'
                ? 'RPE 10 es fallo muscular, 9 deja 1 repetición en reserva y 8 deja 2.'
                : 'RIR 0 es fallo muscular, 1 deja 1 repetición en reserva y 2 deja 2.'}
            </p>
          </div>

          <div className="mt-5">
            <div className="flex items-baseline justify-between">
              <p className="text-sm text-ink-2">Días para entrenar</p>
              <p className="text-sm text-ink-2">
                <span className="num text-white font-semibold">{availableDays.length}</span> por semana
              </p>
            </div>
            <div className="grid grid-cols-7 gap-1.5 mt-2">
              {DAYS.map((day) => {
                const active = availableDays.includes(day.id);
                return (
                  <button
                    key={day.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleAvailableDay(day.id)}
                    className={`h-11 rounded-xl text-sm font-medium transition-colors cursor-pointer ${active ? 'bg-accent text-black' : 'bg-surface-2 text-ink-2'}`}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-ink-3 mt-2">Marca tu meta semanal de sesiones y la racha.</p>
          </div>
        </section>

        <section className="reveal bg-surface border border-line rounded-2xl p-4 md:p-6">
          <h2 className="text-base font-semibold mb-4">Salud y contexto</h2>
          <label className="block text-sm text-ink-2">
            Lesiones o limitaciones
            <textarea
              value={injuries}
              onChange={(e) => setInjuries(e.target.value)}
              placeholder="Hombro derecho delicado, molestia en la rodilla…"
              className={`${areaClass} mt-1`}
            />
          </label>
          <label className="block text-sm text-ink-2 mt-4">
            Notas para la IA
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Cualquier otra cosa que convenga tener en cuenta."
              className={`${areaClass} mt-1`}
            />
          </label>
        </section>

        <section className="reveal bg-surface border border-line rounded-2xl p-4 md:p-6 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Strava</h2>
            <p className="text-sm text-ink-2">
              {lastStravaImport
                ? `Última actividad importada: ${lastStravaImport.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}`
                : 'Sin actividades importadas detectadas'}
            </p>
          </div>
          {lastStravaImport && <span className="w-2.5 h-2.5 rounded-full bg-accent" aria-hidden="true" />}
        </section>

        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="w-full h-12 rounded-xl bg-accent text-black text-base font-semibold cursor-pointer disabled:opacity-40"
        >
          {isSaving ? 'Guardando…' : 'Guardar perfil'}
        </button>

        {onLogout && <LogoutButton onLogout={onLogout} className="md:hidden" />}
      </div>
    </div>
  );
};

export default ProfileView;

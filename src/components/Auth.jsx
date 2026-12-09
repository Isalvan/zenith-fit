import React, { useState } from 'react';
import { auth, googleProvider } from '../firebase';
import { signOut, setPersistence, browserLocalPersistence, browserSessionPersistence } from 'firebase/auth';
import { signInWithGoogle } from '../native/googleSignIn';
import { Chrome, Hexagon, AlertCircle, ShieldCheck, Monitor, Laptop, ArrowLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from './ui/Card';
import { useAuth, isAuthorizedUser } from '../hooks/useAuth';
import { isApiMode } from '../data/source';
import { loginWithPassword, startGoogleLogin } from '../data/api/session';
import { apiErrorMessage } from '../data/api/client';

/** Acceso contra aether-backend: correo y contraseña, o Google por redirección. */
const ApiLogin = ({ loading, setLoading, setError }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (!email || !password) return;
    setLoading(true);
    setError('');
    try {
      await loginWithPassword(email.trim(), password);
    } catch (err) {
      setError(err?.status === 422 || err?.status === 401
        ? 'Correo o contraseña incorrectos.'
        : apiErrorMessage(err, 'No se pudo iniciar sesión. ¿Está arrancado el backend?'));
    } finally {
      setLoading(false);
    }
  };

  // Web: redirección al backend. App Android: ID token nativo (puede fallar aquí mismo).
  const googleLogin = async () => {
    setError('');
    try {
      await startGoogleLogin();
    } catch (err) {
      console.error(err);
      setError(apiErrorMessage(err, 'No se pudo iniciar sesión con Google.'));
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-3">
        <input
          type="email" autoComplete="username" placeholder="Correo" value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full h-12 px-4 rounded-xl bg-surface-2 border border-line text-white text-sm"
        />
        <input
          type="password" autoComplete="current-password" placeholder="Contraseña" value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full h-12 px-4 rounded-xl bg-surface-2 border border-line text-white text-sm"
        />
        <button
          type="submit" disabled={loading || !email || !password}
          className="w-full h-12 rounded-xl bg-accent text-black text-sm font-semibold disabled:opacity-50 cursor-pointer"
        >
          {loading ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
      <button
        type="button" onClick={googleLogin} disabled={loading}
        className="w-full h-12 rounded-xl bg-white text-black text-sm font-semibold flex items-center justify-center gap-3 cursor-pointer"
      >
        <Chrome size={20} strokeWidth={2.5} /> Acceder con Google
      </button>
      <p className="text-xs text-ink-2 text-center">Fuente de datos: aether-backend. Las cuentas son por invitación.</p>
    </div>
  );
};

const Auth = ({ onBack }) => {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const { authError } = useAuth();

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError('');
    try {
      const persistence = rememberDevice ? browserLocalPersistence : browserSessionPersistence;
      await setPersistence(auth, persistence);
      sessionStorage.setItem('zenith_shared_device', rememberDevice ? 'false' : 'true');

      const result = await signInWithGoogle(auth, googleProvider);
      if (result.user && !isAuthorizedUser(result.user)) {
        await signOut(auth);
        setError('Aplicación privada. Este usuario no está autorizado.');
      }
    } catch (err) {
      setError('Error de autenticación. Verifica tu conexión.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const displayError = authError || error;

  return (
    <div className="min-h-screen bg-black flex flex-col items-center justify-center p-6 relative overflow-hidden select-none">
      {/* Background Decorativo - Neural Grid */}
      <div className="absolute inset-0 opacity-20 pointer-events-none">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--accent)_1px,_transparent_1px)] [background-size:40px_40px]" />
        <div className="absolute inset-0 bg-gradient-to-b from-black via-transparent to-black" />
      </div>

      {/* Brillo Central */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-accent/5 blur-[120px] rounded-full pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md relative z-10"
      >
        <Card className="p-8 md:p-12 border-line bg-surface backdrop-blur-3xl rounded-2xl md:rounded-[3.5rem] shadow-[0_40px_100px_rgba(0,0,0,0.8)] overflow-hidden">

          {/* Logo Section */}
          <div className="flex flex-col items-center text-center mb-8">
            <motion.div
              animate={{
                boxShadow: ["0 0 20px rgba(0,238,255,0.2)", "0 0 40px rgba(0,238,255,0.4)", "0 0 20px rgba(0,238,255,0.2)"]
              }}
              transition={{ duration: 4, repeat: Infinity }}
              className="w-20 h-20 rounded-2xl bg-accent/10 flex items-center justify-center text-accent mb-8 border border-accent/20"
            >
              <Hexagon size={40} fill="currentColor" strokeWidth={1.5} className="opacity-80" />
            </motion.div>

            <h1 className="text-5xl md:text-6xl font-display font-semibold tracking-tight leading-none text-white mb-4">
              Zenith<br/>Fit.
            </h1>

            <p className="text-xs font-bold text-amber-400 px-4 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20">
              Aplicación privada. Acceso restringido a usuarios autorizados.
            </p>
          </div>

          <div className="space-y-6">
            <AnimatePresence>
              {displayError && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="bg-red-500/10 border border-red-500/20 p-4 rounded-2xl flex items-center gap-3 text-red-500 text-xs font-bold "
                >
                  <AlertCircle size={16} /> {displayError}
                </motion.div>
              )}
            </AnimatePresence>

            {isApiMode() ? (
              <ApiLogin loading={loading} setLoading={setLoading} setError={setError} />
            ) : (<>
            {/* Opciones de Persistencia */}
            <div className="p-4 rounded-2xl bg-surface border border-line space-y-3">
              <label className="flex items-center justify-between cursor-pointer group">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-xl transition-colors ${rememberDevice ? 'bg-accent/20 text-accent' : 'bg-surface-2 text-ink-2'}`}>
                    {rememberDevice ? <Laptop size={18} /> : <Monitor size={18} />}
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-white/80 block">
                      Recordar este dispositivo
                    </span>
                    <span className="text-xs font-bold text-ink-2 block">
                      {rememberDevice ? 'Dispositivo personal (persistencia local)' : 'Dispositivo compartido (sesión temporal)'}
                    </span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="w-4 h-4 accent-accent rounded cursor-pointer"
                />
              </label>
            </div>

            <motion.button
              onClick={handleGoogleLogin}
              whileHover={{ scale: 1.02, y: -2 }}
              whileTap={{ scale: 0.98 }}
              disabled={loading}
              className="w-full relative group cursor-pointer"
            >
              <div className="absolute inset-0 bg-accent blur-2xl opacity-0 group-hover:opacity-30 transition-opacity duration-500" />
              <div className="relative bg-white text-black h-16 md:h-20 rounded-2xl flex items-center justify-center gap-4 transition-all overflow-hidden shadow-[0_15px_40px_rgba(255,255,255,0.15)] ">
                {loading ? (
                    <motion.div
                        animate={{ rotate: 360 }}
                        transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                        className="w-6 h-6 border-2 border-black border-t-transparent rounded-full"
                    />
                ) : (
                    <>
                        <Chrome size={24} strokeWidth={2.5} />
                        <span className="text-sm md:text-base font-semibold ">Acceder con Google</span>
                    </>
                )}
              </div>
            </motion.button>

            </>)}

            <div className="flex flex-col items-center gap-4 pt-8">
                <div className="flex items-center gap-2 text-xs font-semibold text-white/10 ">
                    <ShieldCheck size={12} />
                    <span>{isApiMode() ? 'Sesión de aether-backend' : 'Inicio de sesión con Google · Zenith Fit no recibe tu contraseña'}</span>
                </div>
                <div className="w-12 h-1 bg-surface-2 rounded-full" />
            </div>
          </div>
        </Card>

        {/* Footer simple */}
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.5 }}
            className="mt-12 text-center"
        >
            {onBack && (
                <button
                    type="button"
                    onClick={onBack}
                    className="mb-5 mx-auto h-11 px-4 rounded-xl text-sm font-medium text-ink-2 hover:text-white hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                    <ArrowLeft size={16} /> Volver a la portada
                </button>
            )}
            <p className="text-xs font-semibold text-white/10 ">
                Zenith Fit
            </p>
        </motion.div>
      </motion.div>
    </div>
  );
};

export default Auth;

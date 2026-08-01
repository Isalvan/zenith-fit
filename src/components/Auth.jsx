import React, { useState } from 'react';
import { auth, googleProvider } from '../firebase';
import { signInWithPopup, deleteUser, signOut } from 'firebase/auth';
import { Chrome, Hexagon, Zap, AlertCircle, ShieldCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { useAuth, ALLOWED_UIDS } from '../hooks/useAuth';

const Auth = () => {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { authError } = useAuth();

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user && !ALLOWED_UIDS.includes(result.user.uid)) {
        try {
          await deleteUser(result.user);
        } catch (delErr) {
          console.error('Error deleting unauthorized user in ZenithFit:', delErr);
        } finally {
          await signOut(auth);
          setError('Aplicación privada. Este usuario no está autorizado.');
        }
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
        <Card className="p-8 md:p-12 border-white/5 bg-white/[0.01] backdrop-blur-3xl rounded-[2.5rem] md:rounded-[3.5rem] shadow-[0_40px_100px_rgba(0,0,0,0.8)] overflow-hidden">
          
          {/* Logo Section */}
          <div className="flex flex-col items-center text-center mb-8">
            <motion.div 
              animate={{ 
                boxShadow: ["0 0 20px rgba(0,238,255,0.2)", "0 0 40px rgba(0,238,255,0.4)", "0 0 20px rgba(0,238,255,0.2)"] 
              }}
              transition={{ duration: 4, repeat: Infinity }}
              className="w-20 h-20 rounded-3xl bg-accent/10 flex items-center justify-center text-accent mb-8 border border-accent/20"
            >
              <Hexagon size={40} fill="currentColor" strokeWidth={1.5} className="opacity-80" />
            </motion.div>
            
            <h1 className="text-5xl md:text-6xl font-display font-black tracking-tighter uppercase italic leading-none bg-zenith-gradient bg-clip-text text-transparent mb-4">
              ZENITH<br/>FIT.
            </h1>

            <p className="text-[0.65rem] font-bold text-amber-400 uppercase tracking-widest px-4 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20">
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
                  className="bg-red-500/10 border border-red-500/20 p-4 rounded-2xl flex items-center gap-3 text-red-500 text-[0.7rem] font-bold uppercase tracking-wider"
                >
                  <AlertCircle size={16} /> {displayError}
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button 
              onClick={handleGoogleLogin}
              whileHover={{ scale: 1.02, y: -2 }}
              whileTap={{ scale: 0.98 }}
              disabled={loading}
              className="w-full relative group cursor-pointer"
            >
              <div className="absolute inset-0 bg-accent blur-2xl opacity-0 group-hover:opacity-30 transition-opacity duration-500" />
              <div className="relative bg-white text-black h-16 md:h-20 rounded-2xl md:rounded-3xl flex items-center justify-center gap-4 transition-all overflow-hidden shadow-[0_15px_40px_rgba(255,255,255,0.15)] group-hover:shadow-[0_20px_50px_rgba(var(--accent-rgb),0.3)]">
                {loading ? (
                    <motion.div 
                        animate={{ rotate: 360 }}
                        transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                        className="w-6 h-6 border-2 border-black border-t-transparent rounded-full"
                    />
                ) : (
                    <>
                        <Chrome size={24} strokeWidth={2.5} />
                        <span className="text-sm md:text-base font-black uppercase tracking-widest italic">Acceder con Google</span>
                    </>
                )}
              </div>
            </motion.button>

            <div className="flex flex-col items-center gap-4 pt-8">
                <div className="flex items-center gap-2 text-[0.55rem] font-black text-white/10 uppercase tracking-[0.3em]">
                    <ShieldCheck size={12} />
                    <span>Secure Biometric Auth</span>
                </div>
                <div className="w-12 h-1 bg-white/5 rounded-full" />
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
            <p className="text-[0.55rem] font-black text-white/10 uppercase tracking-[0.5em]">
                Zenith Fit
            </p>
        </motion.div>
      </motion.div>
    </div>
  );
};

export default Auth;

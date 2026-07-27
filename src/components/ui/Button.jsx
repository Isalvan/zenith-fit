import React from 'react';
import { motion } from 'framer-motion';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const cn = (...inputs) => twMerge(clsx(inputs));

export const Button = ({ 
  children, 
  onClick, 
  variant = 'primary', 
  className, 
  disabled, 
  icon: Icon,
  type = 'button',
  ariaLabel
}) => {
  const variants = {
    primary: "bg-accent text-black font-bold hover:bg-white hover:shadow-[0_0_20px_rgba(0,238,255,0.6)] shadow-[0_0_15px_rgba(0,238,255,0.3)]",
    secondary: "bg-white/5 border border-white/10 hover:border-accent/30 hover:bg-white/10 text-white/80 hover:text-white",
    ghost: "bg-transparent text-white/60 hover:text-white hover:bg-white/5",
    danger: "bg-red-500/10 border border-red-500/20 text-red-500 hover:bg-red-500/20"
  };

  return (
    <motion.button
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn(
        "flex items-center justify-center gap-2 px-6 py-3 rounded-xl transition-all duration-300 uppercase tracking-widest text-[0.7rem] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer min-h-[44px] m-1",
        variants[variant],
        className
      )}
    >
      {Icon && <Icon size={16} aria-hidden="true" />}
      {children}
    </motion.button>
  );
};

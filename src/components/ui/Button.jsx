import React from 'react';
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
    primary: "bg-accent text-black font-semibold hover:bg-accent/90",
    secondary: "bg-surface-2 border border-transparent hover:bg-surface-3 text-white font-medium",
    ghost: "bg-transparent text-ink-2 hover:text-white hover:bg-white/5 font-medium",
    danger: "bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 font-medium"
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn(
        "flex items-center justify-center gap-2 px-5 py-3 rounded-xl transition-colors duration-200 text-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer min-h-[44px]",
        variants[variant],
        className
      )}
    >
      {Icon && <Icon size={16} aria-hidden="true" />}
      {children}
    </button>
  );
};

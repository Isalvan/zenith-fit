import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const cn = (...inputs) => twMerge(clsx(inputs));

export const Badge = ({ children, className, variant = 'primary' }) => {
  const variants = {
    primary: "bg-accent/10 border-accent/20 text-accent",
    muted: "bg-white/5 border-white/10 text-white/40",
    success: "bg-emerald-500/10 border-emerald-500/20 text-emerald-500",
  };

  return (
    <span className={cn(
      "px-2 py-0.5 rounded-md border text-[0.6rem] font-extrabold tracking-widest uppercase",
      variants[variant],
      className
    )}>
      {children}
    </span>
  );
};

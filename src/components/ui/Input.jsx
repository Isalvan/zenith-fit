import React, { useId } from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const cn = (...inputs) => twMerge(clsx(inputs));

export const Input = ({ 
  type = 'text', 
  placeholder, 
  value, 
  onChange, 
  className, 
  error,
  label,
  name
}) => {
  const id = useId();
  
  return (
    <div className="space-y-1 w-full">
      {label && (
        <label 
          htmlFor={id} 
          className="text-[0.6rem] font-bold text-white/30 uppercase tracking-widest block px-1"
        >
          {label}
        </label>
      )}
      <input
        id={id}
        name={name || label}
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        className={cn(
          "w-full bg-white/5 border border-white/10 p-3 rounded-lg text-white focus:outline-none focus:border-accent focus:bg-white/10 transition-all placeholder:text-white/20 text-sm min-h-[44px]",
          error && "border-red-500/50",
          className
        )}
      />
    </div>
  );
};

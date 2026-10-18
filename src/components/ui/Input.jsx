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
  name,
  id: idProp,
  ...rest
}) => {
  const generatedId = useId();
  const id = idProp || generatedId;
  
  return (
    <div className="space-y-1 w-full">
      {label && (
        <label 
          htmlFor={id} 
          className="text-xs font-medium text-ink-2 block px-1"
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
        {...rest}
        className={cn(
          "w-full bg-surface-2 border border-transparent p-3 rounded-xl text-white focus:outline-none focus:border-accent transition-colors placeholder:text-ink-3 text-base min-h-[44px]",
          error && "border-red-500/50",
          className
        )}
      />
    </div>
  );
};

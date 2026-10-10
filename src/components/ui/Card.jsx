import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const cn = (...inputs) => twMerge(clsx(inputs));

// `delay` se acepta por compatibilidad: el escalonado lo pone la clase .reveal.
// eslint-disable-next-line no-unused-vars
export const Card = ({ children, className, delay, ...props }) => (
  <div
    {...props}
    className={cn("reveal bg-surface border border-line rounded-2xl p-5 transition-colors duration-200", className)}
  >
    {children}
  </div>
);

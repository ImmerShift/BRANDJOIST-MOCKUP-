import React from 'react';
import { Toaster as SonnerToaster, toast } from 'sonner';

export function AppToaster() {
  return (
    <SonnerToaster
      position="bottom-right"
      closeButton
      duration={4200}
      toastOptions={{
        style: {
          background: '#FFFFFF',
          color: '#17163F',
          border: '1px solid #D9D9E7',
          borderRadius: '10px',
          fontFamily: 'var(--font-sans)',
          fontSize: '13px',
          boxShadow: '0 10px 30px -12px rgba(23, 22, 63, 0.18)',
        },
        classNames: {
          title: 'font-semibold text-[#17163F]',
          description: 'text-xs text-[#55547A]',
          success: 'border-[#C5E8D5] bg-[#FFFFFF]',
          error: 'border-[#F1C6C6] bg-[#FFFFFF]',
          warning: 'border-[#F0D6A8] bg-[#FFFFFF]',
        },
      }}
    />
  );
}

export const notify = {
  success(title: string, description?: string) {
    toast.success(title, description ? { description } : undefined);
  },
  error(title: string, description?: string) {
    toast.error(title, description ? { description } : undefined);
  },
  info(title: string, description?: string) {
    toast.info(title, description ? { description } : undefined);
  },
  warning(title: string, description?: string) {
    toast.warning(title, description ? { description } : undefined);
  },
};

import { forwardRef } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
type ButtonSize = 'sm' | 'md';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-fg hover:opacity-90 disabled:opacity-50',
  secondary: 'border border-border-strong bg-surface text-text hover:bg-surface-muted disabled:opacity-50',
  ghost: 'text-text-muted hover:bg-surface-muted hover:text-text disabled:opacity-50',
  destructive: 'text-danger hover:bg-surface-muted disabled:opacity-50',
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'rounded-control px-3 py-1.5 text-xs',
  md: 'rounded-control px-4 py-2 text-sm',
};

/** 공통 버튼 컴포넌트 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'sm', className = '', children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={`font-medium transition ${VARIANT_STYLES[variant]} ${SIZE_STYLES[size]} ${className}`}
        {...props}
      >
        {children}
      </button>
    );
  },
);
Button.displayName = 'Button';

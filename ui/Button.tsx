import React from 'react';

export type ButtonVariant = 'primary' | 'quiet' | 'night-outline' | 'danger';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /**
   * primary: filled flame. ONLY for public or host actions.
   * night-outline: outlined flame. Any player-facing action during a secret/night phase.
   * quiet: secondary. danger: outlined wax, for irreversible host actions.
   */
  variant?: ButtonVariant;
  /** Leading icon (e.g. <WaxSeal size={26}/>). */
  icon?: React.ReactNode;
  small?: boolean;
}

export const Button: React.FC<ButtonProps> = ({ variant = 'quiet', icon, small = false, className = '', children, type = 'button', ...rest }) => (
  <button type={type} className={`oc-btn oc-btn--${variant}${small ? ' oc-btn--small' : ''} ${className}`} {...rest}>
    {icon && <span className="oc-btn__icon" aria-hidden="true">{icon}</span>}
    {children}
  </button>
);

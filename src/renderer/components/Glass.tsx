import React, { CSSProperties, ReactNode } from 'react';

export interface GlassProps {
  intensity?: number; // 0.3 .. 1.6
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  variant?: 'card' | 'transport' | 'pill' | 'video';
}

export function glassStyle(intensity = 1, variant: GlassProps['variant'] = 'card'): CSSProperties {
  const g = Math.max(0.3, Math.min(1.6, intensity));
  const blur = 30 * g;
  const sat = 1.4 + 0.3 * g;
  const tint = 0.18 + 0.08 * g;

  if (variant === 'video') {
    return {
      background: 'rgba(0, 0, 0, 0.55)',
      backdropFilter: `blur(${blur}px) saturate(${sat})`,
      WebkitBackdropFilter: `blur(${blur}px) saturate(${sat})`,
      border: '1px solid rgba(255,255,255,0.12)',
      borderRadius: 18,
      boxShadow: '0 30px 60px -20px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.08)'
    };
  }
  if (variant === 'transport') {
    return {
      background: 'rgba(0,0,0,0.5)',
      backdropFilter: `blur(${28}px) saturate(1.6)`,
      WebkitBackdropFilter: `blur(${28}px) saturate(1.6)`,
      border: '1px solid rgba(255,255,255,0.12)',
      borderRadius: 14
    };
  }
  if (variant === 'pill') {
    return {
      background: 'rgba(0,0,0,0.45)',
      backdropFilter: 'blur(20px)',
      WebkitBackdropFilter: 'blur(20px)',
      border: '1px solid rgba(255,255,255,0.12)',
      borderRadius: 10
    };
  }

  return {
    background: `rgba(20, 20, 30, ${tint.toFixed(3)})`,
    backdropFilter: `blur(${blur}px) saturate(${sat})`,
    WebkitBackdropFilter: `blur(${blur}px) saturate(${sat})`,
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: 18,
    boxShadow: '0 30px 60px -20px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.08)'
  };
}

export function Glass({ intensity = 1, variant = 'card', className, style, children }: GlassProps): JSX.Element {
  return (
    <div className={className} style={{ ...glassStyle(intensity, variant), ...style }}>
      {children}
    </div>
  );
}

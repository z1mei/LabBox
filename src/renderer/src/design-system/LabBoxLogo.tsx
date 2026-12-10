import logoImg from '../assets/logo.png';

interface LabBoxLogoProps {
  size?: number;
  alt?: string;
}

export function LabBoxLogo({ size = 38, alt = 'LabBox Logo' }: LabBoxLogoProps) {
  return (
    <img
      src={logoImg}
      alt={alt}
      width={size}
      height={size}
      draggable={false}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.24),
        display: 'block',
        flexShrink: 0,
        objectFit: 'contain'
      }}
    />
  );
}

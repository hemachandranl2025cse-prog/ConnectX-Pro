import { useState } from 'react';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  showPresence?: boolean;
}

const SIZE_CLASSES = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-20 h-20 text-2xl',
};

const DOT_CLASSES = {
  sm: 'w-2.5 h-2.5',
  md: 'w-2.5 h-2.5',
  lg: 'w-3 h-3',
  xl: 'w-3.5 h-3.5',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CX';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({
  src,
  name,
  size = 'md',
  online = false,
  showPresence = false,
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(src && src.trim() && !imgFailed);

  return (
    <div className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${SIZE_CLASSES[size]}`}>
      {showImage ? (
        <img
          src={src!}
          alt={`${name} avatar`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full rounded-full object-cover border border-[var(--cx-border-strong)]"
        />
      ) : (
        <div
          aria-label={`${name} initials`}
          className="flex h-full w-full items-center justify-center rounded-full font-display font-semibold tracking-tight bg-[var(--cx-burgundy-tint)] text-[var(--cx-burgundy-text)] border border-[var(--cx-border-strong)]"
        >
          {getInitials(name)}
        </div>
      )}
      {showPresence && (
        <span
          title={online ? 'Online' : 'Offline'}
          aria-label={online ? 'Online' : 'Offline'}
          className={`absolute bottom-0 right-0 rounded-full ring-2 ring-[var(--cx-white)] ${DOT_CLASSES[size]} ${
            online ? 'bg-emerald-600' : 'bg-[var(--cx-sage)] opacity-60'
          }`}
        />
      )}
    </div>
  );
}

import Image from 'next/image';

export function RideLogo({ className, decorative = false, priority = false }: {
  className?: string;
  decorative?: boolean;
  priority?: boolean;
}) {
  return <Image src="/images/ride-seek-logo.webp" width={1071} height={538} unoptimized
    alt={decorative ? '' : 'RIDE & SEEK'} className={className} priority={priority} />;
}

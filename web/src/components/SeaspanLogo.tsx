import Image from 'next/image';

type Props = { className?: string; priority?: boolean };

/** Official full Seaspan wordmark supplied for the Manning Partner Portal. */
export default function SeaspanLogo({ className, priority = false }: Props) {
  return (
    <Image
      src="/seaspan-logo.webp"
      alt="Seaspan"
      width={412}
      height={62}
      unoptimized
      priority={priority}
      className={className}
    />
  );
}

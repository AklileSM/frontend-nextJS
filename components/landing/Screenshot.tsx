type Props = {
  src: string;
  alt: string;
  width: number;
  height: number;
  priority?: boolean;
  className?: string;
};

// One framing treatment for every product shot on the landing page.
export function Screenshot({ src, alt, width, height, priority = false, className = '' }: Props) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      className={`block h-auto w-full rounded-lg bg-base-900 shadow-[0_24px_64px_-24px_rgba(0,0,0,0.8)] ring-1 ring-base-800 ${className}`}
    />
  );
}

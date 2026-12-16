'use client';

/**
 * The PPE safety check as a switch on a trip or a schedule (robot_meta.safety_check).
 * When on, every 360 image the robot uploads on that mission is checked for hard hats and
 * high-visibility clothing, and the findings wait for review in the panorama viewer.
 * The check runs on the 360 image, so it can't be on without one.
 */
type Props = {
  checked: boolean;
  onChange: (value: boolean) => void;
  /** Whether the photo (360° image) is among the chosen captures. */
  photoSelected: boolean;
  disabled?: boolean;
  className?: string;
};

export function SafetyCheckToggle({ checked, onChange, photoSelected, disabled = false, className = '' }: Props) {
  const off = disabled || !photoSelected;
  return (
    <label
      title={photoSelected ? undefined : 'The safety check needs a 360 image. Add one to this trip first.'}
      className={`flex items-center gap-3 text-[13px] ${off ? 'text-ink-500' : 'text-ink-200'} ${className}`}
    >
      <input
        type="checkbox"
        checked={checked && photoSelected}
        disabled={off}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 rounded border-base-700 bg-base-950 text-amber-500 disabled:opacity-60"
      />
      <span>
        Safety check
        <span className="ml-1.5 text-[11px] text-ink-400">looks for hard hats and hi-vis</span>
      </span>
      {photoSelected ? null : <span className="ml-auto text-[11px] text-ink-500">needs a 360 image</span>}
    </label>
  );
}

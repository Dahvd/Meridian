import type { ReactNode } from 'react';

interface Props {
  label: ReactNode;
  progress?: number; // 0-100; omit to skip the bar entirely
  rightSlot?: ReactNode;
}

export default function ProgressHeader({ label, progress, rightSlot }: Props) {
  return (
    <>
      <div className="progress-header">
        <span className="round-label">{label}</span>
        {rightSlot}
      </div>
      {progress !== undefined && (
        <div className="progress-bar-track">
          <div
            className="progress-bar-fill"
            style={{ width: `${progress}%` }}
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
          />
        </div>
      )}
    </>
  );
}

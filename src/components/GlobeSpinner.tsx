interface Props {
  size?: number;
}

// A wireframe globe: the 3 vertical ellipses are meridians, animated in CSS by cycling their rx
// from full width to 0 and back — the same shape a vertical great-circle traces as a sphere turns
// on its axis (face-on it's a full circle, edge-on it's a vertical line), so no actual 2D rotation
// is needed to read as "spinning." The horizontal ellipses are latitude lines, which don't change
// shape as the sphere spins around a vertical axis, so they're static.
export default function GlobeSpinner({ size = 48 }: Props) {
  return (
    <svg
      className="globe-spinner"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="status"
      aria-label="Loading"
    >
      <circle className="globe-spinner-ring" cx="24" cy="24" r="22" />
      <ellipse className="globe-spinner-lat" cx="24" cy="14.5" rx="18.3" ry="4.2" />
      <ellipse className="globe-spinner-lat" cx="24" cy="24" rx="22" ry="5.8" />
      <ellipse className="globe-spinner-lat" cx="24" cy="33.5" rx="18.3" ry="4.2" />
      <ellipse className="globe-spinner-merid globe-spinner-merid-1" cx="24" cy="24" rx="22" ry="22" />
      <ellipse className="globe-spinner-merid globe-spinner-merid-2" cx="24" cy="24" rx="22" ry="22" />
      <ellipse className="globe-spinner-merid globe-spinner-merid-3" cx="24" cy="24" rx="22" ry="22" />
    </svg>
  );
}

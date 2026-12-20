interface Props {
  onClick: () => void;
}

export default function BackHomeButton({ onClick }: Props) {
  return (
    <button className="back-home-btn" onClick={onClick} aria-label="Back to home">⌂</button>
  );
}

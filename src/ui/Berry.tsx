export function Berry({ size = 160, rotate = 0 }: { size?: number; rotate?: number }) {
  return (
    <svg className="bry" viewBox="-75 -75 150 150" width={size} height={size} aria-hidden="true">
      <use href="#pp-xberry" transform={`rotate(${rotate})`} />
    </svg>
  );
}

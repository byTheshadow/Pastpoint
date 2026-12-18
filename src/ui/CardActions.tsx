export function CardActions({
  primary,
  secondary,
}: {
  primary: { label: string; onClick: () => void };
  secondary: { label: string; onClick: () => void };
}) {
  return (
    <div className="act">
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          primary.onClick();
        }}
      >
        {primary.label}
      </button>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          secondary.onClick();
        }}
      >
        {secondary.label}
      </button>
    </div>
  );
}

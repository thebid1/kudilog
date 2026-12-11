interface KudilogMarkProps {
  size?: number;
  className?: string;
}

export function KudilogMark({ size = 44, className = "" }: KudilogMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Clean organic connected-node geometric mark */}
      <path
        d="M15 11.5C12.5147 11.5 10.5 13.5147 10.5 16V32C10.5 34.4853 12.5147 36.5 15 36.5C17.4853 36.5 19.5 34.4853 19.5 32V25.5L29.5 17.5C31.3 18.6 33.7 18.4 35.2 16.9C37 15.1 37 12.2 35.2 10.4C33.4 8.6 30.5 8.6 28.7 10.4C27.5 11.6 27.1 13.3 27.5 14.8L19.5 21.1V16C19.5 13.5147 17.4853 11.5 15 11.5Z"
        fill="currentColor"
      />
      <circle cx="32.5" cy="31.5" r="5" fill="currentColor" />
    </svg>
  );
}

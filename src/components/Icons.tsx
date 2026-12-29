import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function baseProps(props: IconProps): SVGProps<SVGSVGElement> {
  return {
    width: 16,
    height: 16,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
    ...props,
  };
}

export function SwapIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M2.5 5.25h11" />
      <path d="M10.75 2.5 13.5 5.25l-2.75 2.75" />
      <path d="M13.5 10.75h-11" />
      <path d="M5.25 8 2.5 10.75l2.75 2.75" />
    </svg>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M3 8.5 6.5 12 13 4.5" />
    </svg>
  );
}

export function ClearIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M4 4 12 12" />
      <path d="M12 4 4 12" />
    </svg>
  );
}

export function StopIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" />
    </svg>
  );
}

export function AlertIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M7.15 2.55 1.9 11.75A1 1 0 0 0 2.76 13.25h10.48a1 1 0 0 0 .86-1.5L8.85 2.55a1 1 0 0 0-1.7 0Z" />
      <path d="M8 6.25v3" />
      <path d="M8 11.25h.01" />
    </svg>
  );
}

export function SparkleIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M8 2 9.45 6.55 14 8l-4.55 1.45L8 14l-1.45-4.55L2 8l4.55-1.45L8 2Z" />
    </svg>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 5v3.25L10.25 9.5" />
    </svg>
  );
}

export function ColumnsIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
      <path d="M8 2.5v11" />
    </svg>
  );
}

export function SendIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M2.5 8h11" />
      <path d="M9.5 4 13.5 8l-4 4" />
    </svg>
  );
}

export function WifiOffIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M2 2 14 14" />
      <path d="M5.75 10.75a3.25 3.25 0 0 1 4.5 0" />
      <path d="M3.35 8.3a6.5 6.5 0 0 1 3.25-1.6" />
      <path d="M10.9 7.15a6.5 6.5 0 0 1 1.75 1.15" />
      <path d="M1.75 5.8a9.5 9.5 0 0 1 2.25-1.5" />
      <path d="M7.1 3.45A9.5 9.5 0 0 1 14.25 5.8" />
      <path d="M8 13h.01" />
    </svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M2.5 4.25h11" />
      <path d="M5.75 4.25V3a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 .75.75v1.25" />
      <path d="M12 4.25l-.55 8a1.25 1.25 0 0 1-1.25 1.15H5.8a1.25 1.25 0 0 1-1.25-1.15l-.55-8" />
      <path d="M6.75 7v3.75" />
      <path d="M9.25 7v3.75" />
    </svg>
  );
}

import React from 'react';

export interface FluentIconProps {
  className?: string;
  active?: boolean;
}

/**
 * Microsoft Fluent 2 inspired dual-tone navigation icons.
 * Inactive: clean 1.5px stroke regular glyph.
 * Active: Fluent Blue (#0067C0) crisp geometry with soft dual-tone inner fill.
 */
export const FluentDashboardIcon: React.FC<FluentIconProps> = ({
  className = 'w-[18px] h-[18px]',
  active = false,
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {active ? (
      <>
        <rect x="2.5" y="2.5" width="6.5" height="6.5" rx="2" fill="currentColor" />
        <rect x="11" y="2.5" width="6.5" height="4.75" rx="1.75" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.4" />
        <rect x="2.5" y="11" width="6.5" height="6.5" rx="2" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.4" />
        <rect x="11" y="9.25" width="6.5" height="8.25" rx="2" fill="currentColor" />
      </>
    ) : (
      <>
        <rect x="2.75" y="2.75" width="6" height="6" rx="1.75" stroke="currentColor" strokeWidth="1.5" />
        <rect x="11.25" y="2.75" width="6" height="4.5" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <rect x="2.75" y="11.25" width="6" height="6" rx="1.75" stroke="currentColor" strokeWidth="1.5" />
        <rect x="11.25" y="9.75" width="6" height="7.5" rx="1.75" stroke="currentColor" strokeWidth="1.5" />
      </>
    )}
  </svg>
);

export const FluentPredictorIcon: React.FC<FluentIconProps> = ({
  className = 'w-[18px] h-[18px]',
  active = false,
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {active ? (
      <>
        <path
          d="M4.06 15.41A7.25 7.25 0 1 1 15.94 15.41L10 11.75L4.06 15.41Z"
          fill="currentColor"
          fillOpacity="0.16"
        />
        <path
          d="M4.06 15.41A7.25 7.25 0 1 1 15.94 15.41"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <path
          d="M10 4.25V5.85M5.25 11.5H6.5"
          stroke="currentColor"
          strokeWidth="1.45"
          strokeLinecap="round"
        />
        <path
          d="M10 11.75L13.85 7.65"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="10" cy="11.75" r="2" fill="currentColor" />
      </>
    ) : (
      <>
        <path
          d="M4.06 15.41A7.25 7.25 0 1 1 15.94 15.41"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M10 4.25V5.75M5.25 11.5H6.4"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M10 11.75L13.75 7.75"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="10" cy="11.75" r="1.65" fill="currentColor" />
      </>
    )}
  </svg>
);

export const FluentCutoffsIcon: React.FC<FluentIconProps> = ({
  className = 'w-[18px] h-[18px]',
  active = false,
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {active ? (
      <>
        <path
          d="M3 16.5V12.5L7 9.5L11 11.5L16.5 5.5V16.5H3Z"
          fill="currentColor"
          fillOpacity="0.18"
        />
        <path
          d="M3 16.5H17"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M3.5 12.25L7 9.25L11 11.25L16.5 5.25"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16.5" cy="5.25" r="2" fill="currentColor" />
        <circle cx="7" cy="9.25" r="1.4" fill="currentColor" />
        <circle cx="11" cy="11.25" r="1.4" fill="currentColor" />
      </>
    ) : (
      <>
        <path
          d="M3 16.5H17"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M3.5 12.5L7.25 9.25L11 11.25L16.25 5.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M13.5 5.5H16.25V8.25"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    )}
  </svg>
);

export const FluentChoicesIcon: React.FC<FluentIconProps> = ({
  className = 'w-[18px] h-[18px]',
  active = false,
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {active ? (
      <>
        <path
          d="M4.75 5.25V14.75M3 7L4.75 5.25L6.5 7M3 13L4.75 14.75L6.5 13"
          stroke="currentColor"
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="8.75" y="3.4" width="8.5" height="3.2" rx="1.4" fill="currentColor" />
        <rect
          x="8.9"
          y="8.5"
          width="8.2"
          height="3"
          rx="1.25"
          fill="currentColor"
          fillOpacity="0.26"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <rect
          x="8.9"
          y="13.5"
          width="8.2"
          height="3"
          rx="1.25"
          fill="currentColor"
          fillOpacity="0.14"
          stroke="currentColor"
          strokeWidth="1.4"
        />
      </>
    ) : (
      <>
        <path
          d="M4.75 5.25V14.75M3 7L4.75 5.25L6.5 7M3 13L4.75 14.75L6.5 13"
          stroke="currentColor"
          strokeWidth="1.45"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          x="9"
          y="3.6"
          width="8"
          height="2.8"
          rx="1.2"
          stroke="currentColor"
          strokeWidth="1.45"
        />
        <rect
          x="9"
          y="8.6"
          width="8"
          height="2.8"
          rx="1.2"
          stroke="currentColor"
          strokeWidth="1.45"
        />
        <rect
          x="9"
          y="13.6"
          width="8"
          height="2.8"
          rx="1.2"
          stroke="currentColor"
          strokeWidth="1.45"
        />
      </>
    )}
  </svg>
);

export const FluentCollegesIcon: React.FC<FluentIconProps> = ({
  className = 'w-[18px] h-[18px]',
  active = false,
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {active ? (
      <>
        <path
          d="M10 2.5L2.75 6.25C2.5 6.38 2.6 6.75 2.88 6.75H17.12C17.4 6.75 17.5 6.38 17.25 6.25L10 2.5Z"
          fill="currentColor"
        />
        <rect
          x="3.75"
          y="7.25"
          width="12.5"
          height="8.25"
          rx="1"
          fill="currentColor"
          fillOpacity="0.16"
        />
        <path
          d="M5.75 8.5V14.75M10 8.5V14.75M14.25 8.5V14.75"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <path
          d="M2.75 16.75H17.25"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </>
    ) : (
      <>
        <path
          d="M10 3L3 6.75H17L10 3Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M5.5 9V14.5M10 9V14.5M14.5 9V14.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M3 16.75H17"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </>
    )}
  </svg>
);

export const FluentCompareIcon: React.FC<FluentIconProps> = ({
  className = 'w-[18px] h-[18px]',
  active = false,
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {active ? (
      <>
        <rect
          x="2.5"
          y="3.5"
          width="6.5"
          height="13"
          rx="2"
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <rect
          x="11"
          y="3.5"
          width="6.5"
          height="13"
          rx="2"
          fill="currentColor"
        />
        <path
          d="M4.75 7.5H6.75M4.75 10.5H6.75"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M13.25 7.5H15.25M13.25 10.5H15.25"
          stroke="white"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </>
    ) : (
      <>
        <rect
          x="2.75"
          y="3.75"
          width="6"
          height="12.5"
          rx="1.75"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <rect
          x="11.25"
          y="3.75"
          width="6"
          height="12.5"
          rx="1.75"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M4.75 7.75H6.75M4.75 10.75H6.75M13.25 7.75H15.25M13.25 10.75H15.25"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </>
    )}
  </svg>
);

export const FluentAdminIcon: React.FC<FluentIconProps> = ({
  className = 'w-[18px] h-[18px]',
  active = false,
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {active ? (
      <>
        <path
          d="M10 2.5L16.25 4.75V9.5C16.25 13.4 13.6 16.25 10 17.5C6.4 16.25 3.75 13.4 3.75 9.5V4.75L10 2.5Z"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M7.5 10L9.25 11.75L12.75 8.25"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ) : (
      <>
        <path
          d="M10 2.75L16 5V9.5C16 13.25 13.5 16 10 17.25C6.5 16 4 13.25 4 9.5V5L10 2.75Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M7.5 10L9.25 11.75L12.75 8.25"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    )}
  </svg>
);

export const FluentPaneToggleIcon: React.FC<{
  className?: string;
  collapsed?: boolean;
}> = ({ className = 'w-[18px] h-[18px]', collapsed = false }) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect
      x="2.75"
      y="3.5"
      width="14.5"
      height="13"
      rx="2.25"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <path d="M7.25 3.75V16.25" stroke="currentColor" strokeWidth="1.5" />
    {collapsed ? (
      <path
        d="M10.75 8L12.75 10L10.75 12"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ) : (
      <path
        d="M12.75 8L10.75 10L12.75 12"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )}
  </svg>
);

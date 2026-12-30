import styles from './project-preview.module.css';

interface ProjectBackdropSvgProps {
  indexText: string;
  device: 'laptop' | 'phones' | 'scorecard';
  visible: boolean;
}

interface BackdropGeometry {
  viewBox: string;
  crosshairs: string;
  datumY: number;
  datumX1: number;
  datumX2: number;
  numeral?: {
    x: number;
    y: number;
    className: string;
  };
}

function geometryFor(device: ProjectBackdropSvgProps['device']): BackdropGeometry {
  if (device === 'phones') {
    // Portrait viewBox matching the 7:9 desktop / 4:5 mobile dual-iPhone stage so
    // corner crosshairs frame the full height and "02" sits cleanly in the open
    // upper-right pocket above the lower-right staggered phone.
    return {
      viewBox: '0 0 460 590',
      crosshairs: 'M20 42V20H42M418 20H440V42M20 548V570H42M418 570H440V548',
      datumY: 542,
      datumX1: 36,
      datumX2: 424,
      numeral: {
        x: 432,
        y: 174,
        className: styles.backdropNumeralPhones,
      },
    };
  }

  if (device === 'scorecard') {
    // Scorecard covers nearly the full 16:9 frame; omit an occluded numeral and
    // keep the matching architectural crosshairs + datum motif.
    return {
      viewBox: '0 0 600 360',
      crosshairs: 'M20 36V14H42M558 14H580V36M20 324V346H42M558 346H580V324',
      datumY: 334,
      datumX1: 36,
      datumX2: 564,
    };
  }

  // 12:10 laptop stage: lift the oversized index into the upper-right sky so ~65%
  // remains legible above the lid while the base tucks behind the hardware for depth.
  return {
    viewBox: '0 0 600 500',
    crosshairs: 'M24 48V24H48M552 24H576V48M24 452V476H48M552 476H576V452',
    datumY: 438,
    datumX1: 42,
    datumX2: 558,
    numeral: {
      x: 542,
      y: 174,
      className: styles.backdropNumeral,
    },
  };
}

export function ProjectBackdropSvg({ indexText, device, visible }: ProjectBackdropSvgProps) {
  const geom = geometryFor(device);

  return (
    <div
      className={styles.backdrop}
      data-backdrop-device={device}
      data-visible={visible ? 'true' : 'false'}
      aria-hidden="true"
    >
      <svg
        viewBox={geom.viewBox}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={styles.backdropSvg}
      >
        {/* Subtle technical framing crosshairs & datum line */}
        <path
          d={geom.crosshairs}
          stroke="currentColor"
          strokeOpacity="0.22"
          strokeWidth="1.25"
        />
        <line
          x1={geom.datumX1}
          y1={geom.datumY}
          x2={geom.datumX2}
          y2={geom.datumY}
          stroke="currentColor"
          strokeOpacity="0.14"
          strokeWidth="1"
          strokeDasharray="3 8"
        />
        <circle cx={geom.datumX1} cy={geom.datumY} r="2.5" fill="var(--accent-primary)" fillOpacity="0.45" />
        <circle cx={geom.datumX2} cy={geom.datumY} r="2.5" fill="var(--accent-secondary)" fillOpacity="0.45" />

        {geom.numeral ? (
          <text
            x={geom.numeral.x}
            y={geom.numeral.y}
            textAnchor="end"
            className={geom.numeral.className}
          >
            {indexText}
          </text>
        ) : null}
      </svg>
    </div>
  );
}

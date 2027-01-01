import cycling from '../assets/cycling.svg?raw'
import dumbbell from '../assets/dumbbell.svg?raw'
import flame from '../assets/flame.svg?raw'
import hiking from '../assets/hiking.svg?raw'
import indoorClimbing from '../assets/indoor_climbing.svg?raw'
import jogging from '../assets/jogging.svg?raw'
import machine from '../assets/machine.svg?raw'
import muscle from '../assets/muscle.svg?raw'
import plank from '../assets/plank.svg?raw'
import rowing from '../assets/rowing.svg?raw'
import stopwatch from '../assets/stopwatch.svg?raw'
import stretch from '../assets/stretch.svg?raw'
import swimming from '../assets/swimming.svg?raw'
import treadmill from '../assets/treadmill.svg?raw'

// Each icon with the box its artwork really fills, since the files' own
// margins differ too much to line up in a row.
const ICONS = {
  cycling: [cycling, '2.5 7.7 95.1 84.8'],
  dumbbell: [dumbbell, '3.91 24.22 92.19 51.56'],
  flame: [flame, '14.18 5.98 71.65 88.05'],
  hiking: [hiking, '20.1 3.69 59.9 92.99'],
  indoorClimbing: [indoorClimbing, '13.5 8.37 48.06 58.13'],
  jogging: [jogging, '4.89 8.43 90.22 83.14'],
  machine: [machine, '0.99 0.01 49 60'],
  muscle: [muscle, '0 0 100 100'],
  plank: [plank, '2.83 34.74 94.49 30.56'],
  rowing: [rowing, '2 5.2 28 21.18'],
  stopwatch: [stopwatch, '17.68 11.01 73.64 86.97'],
  stretch: [stretch, '22.88 7.41 54.24 85.18'],
  swimming: [swimming, '238.43 387.58 1523.14 1224.85'],
  treadmill: [treadmill, '10 14.22 79.99 71.57'],
}

const ORDERS = [
  'dumbbell jogging flame swimming stretch machine cycling stopwatch plank muscle hiking treadmill rowing indoorClimbing',
  'cycling muscle plank stopwatch indoorClimbing dumbbell rowing flame hiking machine swimming stretch jogging treadmill',
  'hiking stopwatch rowing dumbbell treadmill stretch flame jogging machine swimming indoorClimbing muscle cycling plank',
  'swimming machine indoorClimbing plank jogging muscle treadmill hiking dumbbell stopwatch cycling flame stretch rowing',
]

// [height in px, speed in px per second]. Bigger rows are quicker, as if nearer.
const SIZES = [[80, 28], [50, 11], [92, 34], [58, 14], [74, 24]]
const ROW_GAP = 18
const AVERAGE_ROW = SIZES.reduce((sum, [height]) => sum + height + ROW_GAP, 0) / SIZES.length

// All icons side by side in one picture, each in a 100x100 box, 160 apart. Its
// width is 22.4 times its height, which the CSS repeats.
const STRIP_RATIO = 22.4

function makeStrip(order) {
  const icons = order.split(' ').map((name, i) => {
    const [svg, box] = ICONS[name]
    const artwork = svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>'))
    return `<svg x="${i * 160 + 30}" width="100" height="100" viewBox="${box}">${artwork}</svg>`
  }).join('')
  const strip = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 2240 100">${icons}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(strip)}")`
}

const STRIPS = ORDERS.map(makeStrip)

// Unlike %, never negative.
const mod = (n, length) => ((n % length) + length) % length

// `position` counts up from the slant's edge: 0 is the row just above it, -1
// the one just below.
function makeRow(position) {
  const [rowHeight, speed] = SIZES[mod(position, SIZES.length)]
  const seconds = (rowHeight * STRIP_RATIO) / speed
  return {
    '--row-height': `${rowHeight}px`,
    '--row-icons': STRIPS[mod(position, STRIPS.length)],
    '--row-color': mod(position, 3) === 0 ? 'color-mix(in srgb, var(--bg) 45%, var(--accent))' : 'var(--bg)',
    animationDuration: `${seconds.toFixed(1)}s`,
    // Starts each row somewhere else in its strip.
    animationDelay: `-${((seconds * mod(position * 37, 100)) / 100).toFixed(1)}s`,
  }
}

const countRows = (height) => Math.ceil(height / AVERAGE_ROW) + 1

// Styles for enough rows to fill `height` pixels above or below the slant's
// edge, listed from top to bottom.
export function makeRowsAbove(height) {
  return Array.from({ length: countRows(height) }, (_, i) => makeRow(i)).reverse()
}

export function makeRowsBelow(height) {
  return Array.from({ length: countRows(height) }, (_, i) => makeRow(-1 - i))
}

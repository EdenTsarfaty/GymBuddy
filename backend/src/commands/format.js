// Lines of a plain text table. Lengths are counted in characters, not in
// UTF-16 units, so names in any alphabet line up.
function formatTable(headers, rows) {
  const table = [headers, ...rows].map((row) => row.map(String))
  const widths = headers.map((_, i) => Math.max(...table.map((row) => [...row[i]].length)))
  const border = `+${widths.map((width) => '-'.repeat(width + 2)).join('+')}+`
  const [head, ...body] = table.map((row) => (
    `|${row.map((cell, i) => ` ${cell}${' '.repeat(widths[i] - [...cell].length)} `).join('|')}|`
  ))
  return [border, head, border, ...body, ...(body.length > 0 ? [border] : [])]
}

// Two aligned columns without lines, for help and status.
function formatPairs(pairs) {
  const width = Math.max(...pairs.map(([left]) => left.length))
  return pairs.map(([left, right]) => `${left.padEnd(width)}  ${right}`)
}

function formatDate(ms) {
  const date = new Date(ms)
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const formatSize = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

async function confirm(io, question) {
  const answer = await io.ask(`${question} (y/n)`)
  if (/^y(es)?$/i.test(answer?.trim() ?? '')) return true
  io.print('Cancelled.')
  return false
}

module.exports = { formatTable, formatPairs, formatDate, formatSize, confirm }

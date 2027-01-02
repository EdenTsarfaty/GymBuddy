import Body from 'react-muscle-highlighter'

// The muscles a day works: tinted at first, and brighter as the exercises that
// use them get done. `items` are { id, muscles }.
function DayMuscles({ title, items, completedIds, sex }) {
  const totals = {}
  const done = {}
  for (const { id, muscles } of items) {
    for (const slug of muscles ?? []) {
      totals[slug] = (totals[slug] ?? 0) + 1
      if (completedIds.has(id)) done[slug] = (done[slug] ?? 0) + 1
    }
  }
  const data = Object.keys(totals).map((slug) => {
    const percentDone = Math.round(100 * (done[slug] ?? 0) / totals[slug])
    return { slug, color: `color-mix(in srgb, var(--accent) ${percentDone}%, var(--muscle-planned))` }
  })

  return (
    <section className="day-muscles">
      <h3>{title}</h3>
      <div className="muscle-diagram">
        {['front', 'back'].map((side) => (
          <Body
            key={side}
            data={data}
            side={side}
            gender={sex === 'female' ? 'female' : 'male'}
            scale={0.8}
            defaultFill="var(--chip-bg)"
            border="var(--border)"
          />
        ))}
      </div>
    </section>
  )
}

export default DayMuscles

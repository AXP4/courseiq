function getMonday(date) {
  const d = new Date(date)
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1)
  d.setDate(diff)
  d.setHours(0, 0, 0, 0)
  return d
}

export function getWeeks(courses) {
  const allDates = courses.flatMap(c =>
    (c.events || [])
      .filter(e => e.date)
      .map(e => new Date(e.date + 'T12:00:00'))
  ).filter(d => !isNaN(d.getTime()))

  if (allDates.length === 0) return []

  const minTime = Math.min(...allDates.map(d => d.getTime()))
  const maxTime = Math.max(...allDates.map(d => d.getTime()))

  const firstMonday = getMonday(new Date(minTime))
  const lastMonday = getMonday(new Date(maxTime))

  const weeks = []
  const current = new Date(firstMonday)
  let weekNum = 1

  while (current <= lastMonday) {
    const monday = new Date(current)
    const friday = new Date(current)
    friday.setDate(friday.getDate() + 4)

    weeks.push({ num: weekNum, start: monday, end: friday })

    current.setDate(current.getDate() + 7)
    weekNum++
  }

  return weeks
}

export function getEventsForWeek(courses, weekStart, weekEnd) {
  const byDay = {}
  const endOfWeek = new Date(weekEnd)
  endOfWeek.setHours(23, 59, 59, 999)

  courses.forEach(course => {
    ;(course.events || []).forEach(event => {
      if (!event.date) return
      const d = new Date(event.date + 'T12:00:00')
      if (isNaN(d.getTime())) return
      if (d < weekStart || d > endOfWeek) return

      const key = event.date
      if (!byDay[key]) byDay[key] = []
      byDay[key].push({
        ...event,
        courseId: course.id,
        courseCode: course.courseCode,
        courseColor: course.color,
      })
    })
  })

  return byDay
}

export function formatDateRange(start, end) {
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  return `${months[start.getMonth()]} ${start.getDate()} – ${months[end.getMonth()]} ${end.getDate()}`
}

export function formatDay(dateStr) {
  const d = new Date(dateStr + 'T12:00:00')
  const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  return `${days[d.getDay()]} ${months[d.getMonth()]} ${d.getDate()}`
}

export function getDaysInWeek(weekStart) {
  const days = []
  for (let i = 0; i < 5; i++) {
    const d = new Date(weekStart)
    d.setDate(d.getDate() + i)
    days.push(d)
  }
  return days
}

export function toDateKey(date) {
  return date.toISOString().split('T')[0]
}

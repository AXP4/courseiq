import { semesterMatches } from './gemini.js'

export { semesterMatches }

const PARSE_PROMPT = `You are a university course outline parser. Extract all information from the following course outline text and return it as a strict JSON object with EXACTLY this structure. Return ONLY the JSON — no text before or after it.

{
  "courseName": "full course name",
  "courseCode": "e.g. CPSC 441",
  "semester": "Winter",
  "year": 2024,
  "instructor": {
    "name": "full name",
    "email": "email or empty string",
    "office": "office location or empty string",
    "officeHours": "office hours description or empty string"
  },
  "teachingAssistants": [
    { "name": "TA name", "email": "TA email or empty string" }
  ],
  "gradingComponents": [
    {
      "name": "component name",
      "weight": 30,
      "dropLowest": false,
      "totalCount": 1,
      "countedCount": 1,
      "mandatoryMinimum": null,
      "mandatoryMinimumNote": ""
    }
  ],
  "letterGradeScale": [
    { "letter": "A+", "min": 95, "max": 100 }
  ],
  "passingRequirements": [],
  "events": [
    {
      "title": "Assignment 1 Due",
      "date": "2024-01-15",
      "endDate": "",
      "type": "assignment",
      "isOpenDate": false,
      "isDueDate": true
    }
  ],
  "startDate": "2024-01-08",
  "endDate": "2024-04-15"
}

Rules:
- "semester" must be exactly one of: Winter, Spring, Summer, Fall
- All dates must be in YYYY-MM-DD format
- weight values (as integers) should sum to approximately 100
- If information is not found: use empty string for strings, 0 for numbers, [] for arrays, null for nullable fields
- For gradingComponents with multiple submissions (e.g. "5 assignments, drop lowest 1"): set totalCount=5, countedCount=4, dropLowest=true
- mandatoryMinimum is a number (e.g. 50 means "must score at least 50%") or null
- event type must be one of: assignment, exam, quiz, lab, other
- Extract ALL deadlines, exam dates, quiz dates, lab dates, and assignment open/due dates as events
- passingRequirements: list all special passing conditions (e.g. "Must score at least 50% on the final exam to pass the course")`

export async function parseCourseOutline(text, apiKey) {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [
        {
          role: 'user',
          content: `${PARSE_PROMPT}\n\n---COURSE OUTLINE TEXT---\n\n${text}`,
        },
      ],
      temperature: 0,
      max_tokens: 4096,
    }),
  })

  if (!response.ok) {
    const err = await response.json().catch(() => ({}))
    throw new Error(err.error?.message || `Groq API error (${response.status})`)
  }

  const data = await response.json()
  const raw = data.choices?.[0]?.message?.content
  if (!raw) throw new Error('Groq returned an empty response.')

  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim()
  try {
    return JSON.parse(cleaned)
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/)
    if (match) return JSON.parse(match[0])
    throw new Error('Could not parse Groq response as JSON.')
  }
}

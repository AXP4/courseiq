// Used in developer mode. It has no fixed dates, so it fits any semester.
import type { Course, Draft, Semester } from '../types.ts'
import { newChild } from './course.ts'
import { labelOf } from './semesters.ts'

const everyone = { lectures: ['ALL'], labs: [], tutorials: [], seminars: [] }
const contact = { phone: null, office: null, office_hours: null }
const section = (section_id: string, type: string, meeting_days: ('Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday')[], meeting_time: string) =>
  ({ section_id, type, meeting_days, meeting_time, location: null, carries_attendance: false })
const all = {
  counting_system: 'all' as const, dropped_count: null, unknown_total: false, points_max: null, points_available: null,
  equal_weight: true, children_weight_type: null, weight_reallocation: [],
}

export function sampleCourse(semester: Semester): Draft {
  const data: Course = {
    course_code: 'CPSC 441', course_name: 'Computer Networks', semester: labelOf(semester), year: semester.year, term_start_date: null, term_end_date: null,
    sections: {
      lectures: [section('L01', 'lecture', ['Monday', 'Wednesday', 'Friday'], '10:00-10:50')],
      labs: [section('B01', 'lab', ['Wednesday'], '14:00-16:50'), section('B02', 'lab', ['Thursday'], '14:00-16:50')],
      tutorials: [], seminars: [],
    },
    instructors: [{ ...contact, name: 'Jane Smith', email: 'jane.smith@example.com', office: 'MS 680', office_hours: 'Tuesday 2:00-4:00 PM', sections: everyone }],
    teaching_assistants: [{ ...contact, name: 'Alex Johnson', email: 'alex.johnson@example.com', sections: { ...everyone, lectures: [], labs: ['ALL'] } }],
    grading_components: [
      { ...all, name: 'Assignments', weight_percent: 30, total_count: 3, counted_count: 3, children: [3, 6, 9].map((week, i) => ({
        ...newChild(`Assignment ${i + 1}`), date_source: 'week_number' as const, close_week: week, close_day_of_week: 'Friday' as const, close_time: '23:59' })) },
      { ...all, name: 'Quizzes', weight_percent: 15, counting_system: 'drop_lowest_x', total_count: 6, dropped_count: 1, counted_count: 5, children: [{
        ...newChild('Quizzes'), modality: 'online', date_source: 'computed_from_pattern', frequency: 'biweekly', starts_week: 1,
        open_day_of_week: 'Monday', open_time: '09:00', close_day_of_week: 'Sunday', close_time: '23:59' }] },
      { ...all, name: 'Labs', weight_percent: 20, total_count: 8, counted_count: 8, children: [{
        ...newChild('Labs'), modality: 'in_person', date_source: 'computed_from_pattern', frequency: 'weekly', starts_week: 2, requires_section_selection: true }] },
      { ...all, name: 'Midterm Exam', weight_percent: 15, total_count: 1, counted_count: 1, children: [{
        ...newChild('Midterm Exam'), modality: 'in_person', in_class: true, date_source: 'week_number', close_week: 7, close_day_of_week: 'Wednesday', open_time: '10:00', close_time: '10:50' }] },
      { ...all, name: 'Final Exam', weight_percent: 20, total_count: 1, counted_count: 1, children: [{ ...newChild('Final Exam'), modality: 'in_person' }] },
    ],
    grade_scale: ([['A+', 95], ['A', 90], ['A-', 85], ['B+', 80], ['B', 75], ['B-', 70], ['C+', 65], ['C', 60], ['C-', 55], ['D+', 50], ['D', 45], ['F', 0]] as const)
      .map(([letter, min], i, scale) => ({ letter, min, max: i ? scale[i - 1][1] : 100 })),
    pass_conditions: [{ assessment_name: 'Final Exam', condition: 'min_percent', value: 50, note: 'You must score at least 50% on the final exam to pass the course.' }],
    outline_conflicts: [], ai_policy: null,
    late_policy: '10% off per calendar day, for up to 3 days. After that, work is not accepted.',
  }
  return { parseId: null, data, selectedSections: {} }
}

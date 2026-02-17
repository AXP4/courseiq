from datetime import date, timedelta

def semester_date_range(semester: str, year: int):
    semester = semester.lower()

    if semester == "winter":
        start = date(year, 1, 1)
        end = date(year, 4, 30)
    elif semester == "spring":
        start = date(year, 5, 1)
        end = date(year, 6, 30)
    elif semester == "summer":
        start = date(year, 7, 1)
        end = date(year, 8, 31)
    elif semester == "fall":
        start = date(year, 9, 1)
        end = date(year, 12, 31)
    else:
        raise ValueError("Invalid semester")

    days = []
    current = start
    while current <= end:
        days.append(current)
        current += timedelta(days=1)

    return start, end, days

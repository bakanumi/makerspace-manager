/** Kalendertag (JJJJ-MM-TT) eines Zeitpunkts in deutscher Zeit */
export const isoDay = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(date);

/** Mittags UTC, damit der Kalendertag in keiner europäischen Zeitzone verrutscht */
export const dayToDate = (day: string) => new Date(`${day}T12:00:00Z`);

export const isValidDay = (day: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(dayToDate(day).getTime());

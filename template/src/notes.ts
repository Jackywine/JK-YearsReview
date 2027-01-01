import { COUNTS, DAY_COUNT, DATES } from "./data";

export const dates = DATES;
// Private memo IDs follow the importer's reverse chronological order.
// Every visible point has one ID, including ties at the same second.
export const notes = COUNTS.flatMap((count, day) =>
  Array.from({ length: count }, (_, index) => ({
    day,
    date: dates[day],
    index,
    count,
    u: (day + (index + 0.5) / count) / DAY_COUNT,
  })),
).reverse();
export const noteTotal = notes.length;

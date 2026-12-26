/** Every page behind the menu, in the order "All pages" shows them. The ids are the hashes under /details. */
export const PAGES = [
  { id: "journal", title: "Journal", note: "Every session, with filters and a sortable table" },
  { id: "body", title: "Body", note: "Load, recovery and the year at a glance" },
  { id: "fuel", title: "Fuel", note: "Quick meals for your training, and places to eat well" },
  { id: "load", title: "Training load", note: "Fitness, fatigue, pace and heart rate zones" },
  { id: "recovery", title: "Recovery", note: "HRV, sleep, stress and Body Battery" },
  { id: "readiness", title: "Readiness", note: "What’s behind today’s score" },
  { id: "year", title: "Year", note: "This year against the others" },
  { id: "records", title: "Records", note: "Your bests and when you broke them" },
  { id: "allrecords", title: "All records", note: "The full record history" },
  { id: "gear", title: "Shoes", note: "Distance on each pair" },
  { id: "today", title: "Classic Today", note: "The earlier start page" },
  { id: "settings", title: "Settings", note: "Body profile, backups and Garmin sync" },
] as const;

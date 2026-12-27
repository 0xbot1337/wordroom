// Cards of the German daily lesson. Older profiles chose minutes: two cards a minute.
export const GERMAN_STEPS = [5, 10, 15, 20, 30, 40, 50, 75, 100];
export const germanCount = (s) => Number(s?.deCount) || Math.min(100, (Number(s?.deMinutes) || 5) * 2);

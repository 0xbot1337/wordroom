// A drawn cover of a text by its topic: an icon on two shapes, no photos to load.
import './books.css';
import { BookOpenText, Briefcase, Compass, Cpu, FlaskConical, HeartPulse, House, Landmark, Leaf, Palette, Plane, School, Trophy, Users, Utensils, Wallet, CalendarDays, Sun } from 'lucide-preact';

const ART = {
  'daily-life': [Sun, 45], people: [Users, 15], travel: [Plane, 205], food: [Utensils, 30], health: [HeartPulse, 350], work: [Briefcase, 225], school: [School, 260],
  home: [House, 25], nature: [Leaf, 135], science: [FlaskConical, 185], technology: [Cpu, 215], history: [Landmark, 40], art: [Palette, 310], society: [Users, 245], money: [Wallet, 95], sport: [Trophy, 55], culture: [Compass, 285], events: [CalendarDays, 170],
};
export function TextCover({ topic }) {
  const [Icon, hue] = ART[topic] ?? [BookOpenText, 200];
  return <span class="text-cover" style={{ '--h': hue }} aria-hidden="true"><Icon /></span>;
}

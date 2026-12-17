export type IndianFestivalCategory = 'national' | 'festival' | 'observance';

export interface IndianFestival {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  category: IndianFestivalCategory;
  region: string;
  description: string;
}

/**
 * Deterministic offline dataset of major Indian festivals & national holidays (2025-2027).
 * Operates 100% offline with zero network calls.
 */
export const INDIAN_FESTIVALS: readonly IndianFestival[] = [
  // ─── 2025 ────────────────────────────────────────────────────────────────
  { id: '2025-makar-sankranti', name: 'Makar Sankranti / Pongal', date: '2025-01-14', category: 'festival', region: 'Pan-India', description: 'Harvest festival marking the sun’s northward journey.' },
  { id: '2025-republic-day', name: 'Republic Day', date: '2025-01-26', category: 'national', region: 'National Holiday', description: 'Commemorates the adoption of the Constitution of India.' },
  { id: '2025-vasant-panchami', name: 'Vasant Panchami', date: '2025-02-02', category: 'festival', region: 'North & East India', description: 'Festival of spring dedicated to Goddess Saraswati.' },
  { id: '2025-maha-shivaratri', name: 'Maha Shivaratri', date: '2025-02-26', category: 'festival', region: 'Pan-India', description: 'Great night of Lord Shiva.' },
  { id: '2025-holi', name: 'Holi', date: '2025-03-14', category: 'festival', region: 'Pan-India', description: 'Festival of colors celebrating spring and triumph of good.' },
  { id: '2025-ugadi', name: 'Ugadi / Gudi Padwa', date: '2025-03-30', category: 'festival', region: 'South & West India', description: 'Traditional New Year festival in Andhra, Telangana, Karnataka & Maharashtra.' },
  { id: '2025-eid-fitr', name: 'Eid al-Fitr', date: '2025-03-31', category: 'festival', region: 'Pan-India', description: 'Marks the end of Ramadan.' },
  { id: '2025-ram-navami', name: 'Ram Navami', date: '2025-04-06', category: 'festival', region: 'Pan-India', description: 'Celebrates the birth of Lord Rama.' },
  { id: '2025-baisakhi', name: 'Baisakhi / Vishu', date: '2025-04-14', category: 'festival', region: 'Punjab & Kerala', description: 'Harvest and solar New Year celebrations.' },
  { id: '2025-good-friday', name: 'Good Friday', date: '2025-04-18', category: 'observance', region: 'Pan-India', description: 'Christian observance commemorating the crucifixion of Jesus.' },
  { id: '2025-buddha-purnima', name: 'Buddha Purnima', date: '2025-05-12', category: 'observance', region: 'Pan-India', description: 'Birth anniversary of Gautama Buddha.' },
  { id: '2025-eid-adha', name: 'Eid al-Adha (Bakrid)', date: '2025-06-07', category: 'festival', region: 'Pan-India', description: 'Festival of sacrifice.' },
  { id: '2025-raksha-bandhan', name: 'Raksha Bandhan', date: '2025-08-09', category: 'festival', region: 'Pan-India', description: 'Celebrates the bond between siblings.' },
  { id: '2025-independence-day', name: 'Independence Day', date: '2025-08-15', category: 'national', region: 'National Holiday', description: 'Celebrates India’s independence in 1947.' },
  { id: '2025-janmashtami', name: 'Krishna Janmashtami', date: '2025-08-16', category: 'festival', region: 'Pan-India', description: 'Celebrates the birth of Lord Krishna.' },
  { id: '2025-ganesh-chaturthi', name: 'Ganesh Chaturthi', date: '2025-08-27', category: 'festival', region: 'Maharashtra & Pan-India', description: 'Ten-day festival honoring Lord Ganesha.' },
  { id: '2025-onam', name: 'Thiruvonam (Onam)', date: '2025-09-05', category: 'festival', region: 'Kerala', description: 'Harvest festival of Kerala welcoming King Mahabali.' },
  { id: '2025-gandhi-jayanti', name: 'Gandhi Jayanti', date: '2025-10-02', category: 'national', region: 'National Holiday', description: 'Birth anniversary of Mahatma Gandhi.' },
  { id: '2025-dussehra', name: 'Dussehra (Vijayadashami)', date: '2025-10-02', category: 'festival', region: 'Pan-India', description: 'Celebrates victory of good over evil.' },
  { id: '2025-diwali', name: 'Diwali (Deepavali)', date: '2025-10-20', category: 'festival', region: 'Pan-India', description: 'Festival of Lights.' },
  { id: '2025-bhai-dooj', name: 'Bhai Dooj', date: '2025-10-23', category: 'festival', region: 'Pan-India', description: 'Sibling festival following Diwali.' },
  { id: '2025-chhath-puja', name: 'Chhath Puja', date: '2025-10-28', category: 'festival', region: 'Bihar, UP & Jharkhand', description: 'Ancient Vedic festival dedicated to Surya.' },
  { id: '2025-guru-nanak', name: 'Guru Nanak Jayanti', date: '2025-11-05', category: 'observance', region: 'Pan-India', description: 'Birth anniversary of Guru Nanak Dev Ji.' },
  { id: '2025-christmas', name: 'Christmas', date: '2025-12-25', category: 'festival', region: 'Pan-India', description: 'Celebration of the birth of Jesus Christ.' },

  // ─── 2026 ────────────────────────────────────────────────────────────────
  { id: '2026-makar-sankranti', name: 'Makar Sankranti / Pongal', date: '2026-01-14', category: 'festival', region: 'Pan-India', description: 'Harvest festival marking the sun’s northward journey.' },
  { id: '2026-vasant-panchami', name: 'Vasant Panchami', date: '2026-01-23', category: 'festival', region: 'North & East India', description: 'Festival of spring dedicated to Goddess Saraswati.' },
  { id: '2026-republic-day', name: 'Republic Day', date: '2026-01-26', category: 'national', region: 'National Holiday', description: 'Commemorates the adoption of the Constitution of India.' },
  { id: '2026-maha-shivaratri', name: 'Maha Shivaratri', date: '2026-02-15', category: 'festival', region: 'Pan-India', description: 'Great night of Lord Shiva.' },
  { id: '2026-holi', name: 'Holi', date: '2026-03-04', category: 'festival', region: 'Pan-India', description: 'Festival of colors celebrating spring.' },
  { id: '2026-ugadi', name: 'Ugadi / Gudi Padwa', date: '2026-03-19', category: 'festival', region: 'South & West India', description: 'Traditional New Year festival.' },
  { id: '2026-eid-fitr', name: 'Eid al-Fitr', date: '2026-03-20', category: 'festival', region: 'Pan-India', description: 'Marks the end of Ramadan.' },
  { id: '2026-ram-navami', name: 'Ram Navami', date: '2026-03-26', category: 'festival', region: 'Pan-India', description: 'Celebrates the birth of Lord Rama.' },
  { id: '2026-good-friday', name: 'Good Friday', date: '2026-04-03', category: 'observance', region: 'Pan-India', description: 'Christian observance commemorating the crucifixion of Jesus.' },
  { id: '2026-baisakhi', name: 'Baisakhi / Vishu', date: '2026-04-14', category: 'festival', region: 'Punjab & Kerala', description: 'Harvest and solar New Year celebrations.' },
  { id: '2026-buddha-purnima', name: 'Buddha Purnima', date: '2026-05-01', category: 'observance', region: 'Pan-India', description: 'Birth anniversary of Gautama Buddha.' },
  { id: '2026-eid-adha', name: 'Eid al-Adha (Bakrid)', date: '2026-05-27', category: 'festival', region: 'Pan-India', description: 'Festival of sacrifice.' },
  { id: '2026-independence-day', name: 'Independence Day', date: '2026-08-15', category: 'national', region: 'National Holiday', description: 'Celebrates India’s independence in 1947.' },
  { id: '2026-onam', name: 'Thiruvonam (Onam)', date: '2026-08-26', category: 'festival', region: 'Kerala', description: 'Harvest festival of Kerala.' },
  { id: '2026-raksha-bandhan', name: 'Raksha Bandhan', date: '2026-08-28', category: 'festival', region: 'Pan-India', description: 'Celebrates the bond between siblings.' },
  { id: '2026-janmashtami', name: 'Krishna Janmashtami', date: '2026-09-04', category: 'festival', region: 'Pan-India', description: 'Celebrates the birth of Lord Krishna.' },
  { id: '2026-ganesh-chaturthi', name: 'Ganesh Chaturthi', date: '2026-09-14', category: 'festival', region: 'Maharashtra & Pan-India', description: 'Ten-day festival honoring Lord Ganesha.' },
  { id: '2026-gandhi-jayanti', name: 'Gandhi Jayanti', date: '2026-10-02', category: 'national', region: 'National Holiday', description: 'Birth anniversary of Mahatma Gandhi.' },
  { id: '2026-navratri-start', name: 'Sharad Navratri Begins', date: '2026-10-11', category: 'festival', region: 'Pan-India', description: 'Nine-night festival celebrating Goddess Durga.' },
  { id: '2026-dussehra', name: 'Dussehra (Vijayadashami)', date: '2026-10-20', category: 'festival', region: 'Pan-India', description: 'Celebrates victory of good over evil.' },
  { id: '2026-karva-chauth', name: 'Karva Chauth', date: '2026-10-29', category: 'observance', region: 'North India', description: 'Traditional fast observed for spouse well-being.' },
  { id: '2026-dhanteras', name: 'Dhanteras', date: '2026-11-06', category: 'festival', region: 'Pan-India', description: 'First day of Diwali festivities.' },
  { id: '2026-diwali', name: 'Diwali (Deepavali)', date: '2026-11-08', category: 'festival', region: 'Pan-India', description: 'Festival of Lights.' },
  { id: '2026-bhai-dooj', name: 'Bhai Dooj', date: '2026-11-10', category: 'festival', region: 'Pan-India', description: 'Sibling festival following Diwali.' },
  { id: '2026-chhath-puja', name: 'Chhath Puja', date: '2026-11-15', category: 'festival', region: 'Bihar, UP & Jharkhand', description: 'Ancient Vedic festival dedicated to Surya.' },
  { id: '2026-guru-nanak', name: 'Guru Nanak Jayanti', date: '2026-11-24', category: 'observance', region: 'Pan-India', description: 'Birth anniversary of Guru Nanak Dev Ji.' },
  { id: '2026-christmas', name: 'Christmas', date: '2026-12-25', category: 'festival', region: 'Pan-India', description: 'Celebration of the birth of Jesus Christ.' },

  // ─── 2027 ────────────────────────────────────────────────────────────────
  { id: '2027-makar-sankranti', name: 'Makar Sankranti / Pongal', date: '2027-01-14', category: 'festival', region: 'Pan-India', description: 'Harvest festival marking the sun’s northward journey.' },
  { id: '2027-republic-day', name: 'Republic Day', date: '2027-01-26', category: 'national', region: 'National Holiday', description: 'Commemorates the adoption of the Constitution of India.' },
  { id: '2027-maha-shivaratri', name: 'Maha Shivaratri', date: '2027-03-06', category: 'festival', region: 'Pan-India', description: 'Great night of Lord Shiva.' },
  { id: '2027-eid-fitr', name: 'Eid al-Fitr', date: '2027-03-10', category: 'festival', region: 'Pan-India', description: 'Marks the end of Ramadan.' },
  { id: '2027-holi', name: 'Holi', date: '2027-03-22', category: 'festival', region: 'Pan-India', description: 'Festival of colors celebrating spring.' },
  { id: '2027-independence-day', name: 'Independence Day', date: '2027-08-15', category: 'national', region: 'National Holiday', description: 'Celebrates India’s independence in 1947.' },
  { id: '2027-raksha-bandhan', name: 'Raksha Bandhan', date: '2027-08-17', category: 'festival', region: 'Pan-India', description: 'Celebrates the bond between siblings.' },
  { id: '2027-ganesh-chaturthi', name: 'Ganesh Chaturthi', date: '2027-09-04', category: 'festival', region: 'Maharashtra & Pan-India', description: 'Ten-day festival honoring Lord Ganesha.' },
  { id: '2027-gandhi-jayanti', name: 'Gandhi Jayanti', date: '2027-10-02', category: 'national', region: 'National Holiday', description: 'Birth anniversary of Mahatma Gandhi.' },
  { id: '2027-dussehra', name: 'Dussehra (Vijayadashami)', date: '2027-10-09', category: 'festival', region: 'Pan-India', description: 'Celebrates victory of good over evil.' },
  { id: '2027-diwali', name: 'Diwali (Deepavali)', date: '2027-10-29', category: 'festival', region: 'Pan-India', description: 'Festival of Lights.' },
  { id: '2027-christmas', name: 'Christmas', date: '2027-12-25', category: 'festival', region: 'Pan-India', description: 'Celebration of the birth of Jesus Christ.' },
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function formatIsoDate(year: number, monthZeroIndexed: number, day: number): string {
  return `${year}-${pad2(monthZeroIndexed + 1)}-${pad2(day)}`;
}

export function getFestivalsForMonth(year: number, monthZeroIndexed: number): IndianFestival[] {
  const prefix = `${year}-${pad2(monthZeroIndexed + 1)}-`;
  return INDIAN_FESTIVALS.filter((f) => f.date.startsWith(prefix));
}

export function getFestivalsForDate(year: number, monthZeroIndexed: number, day: number): IndianFestival[] {
  const key = formatIsoDate(year, monthZeroIndexed, day);
  return INDIAN_FESTIVALS.filter((f) => f.date === key);
}

export function searchIndianFestivals(
  query: string,
  category: IndianFestivalCategory | 'all' = 'all'
): IndianFestival[] {
  const q = query.trim().toLowerCase();
  return INDIAN_FESTIVALS.filter((f) => {
    if (category !== 'all' && f.category !== category) return false;
    if (!q) return true;
    return (
      f.name.toLowerCase().includes(q) ||
      f.region.toLowerCase().includes(q) ||
      f.date.includes(q)
    );
  });
}

import type { Lang } from "./i18n";

type Map = Record<string, string>;
const pick = (ar: Map, en: Map) => ({ ar, en }) as Record<Lang, Map>;

export const FIELD = pick(
  {
    tech: "تقنية المعلومات", ai: "ذكاء اصطناعي وبيانات", cyber: "أمن سيبراني", bit: "تكنولوجيا معلومات الأعمال (BIT)", business: "ريادة وإدارة أعمال", finance: "مالية ومحاسبة",
    marketing: "تسويق", design: "تصميم وعمارة", engineering: "هندسة", energy: "طاقة وبيئة", medicine: "طب وطب أسنان", pharmacy: "صيدلة",
    health: "تمريض وعلوم صحية", science: "علوم وبحث علمي", law: "قانون", media: "إعلام", education: "تعليم", languages: "لغات وترجمة",
    social: "علوم إنسانية واجتماعية", agriculture: "زراعة وغذاء", sports: "علوم الرياضة", other: "متنوع",
  },
  {
    tech: "IT & Software", ai: "AI & Data", cyber: "Cybersecurity", bit: "Business IT (BIT / MIS)", business: "Business & Startups", finance: "Finance & Accounting",
    marketing: "Marketing", design: "Design & Architecture", engineering: "Engineering", energy: "Energy & Environment", medicine: "Medicine & Dentistry", pharmacy: "Pharmacy",
    health: "Nursing & Health Sciences", science: "Science & Research", law: "Law", media: "Media", education: "Education", languages: "Languages & Translation",
    social: "Humanities & Social Sciences", agriculture: "Agriculture & Food", sports: "Sports Science", other: "Other",
  },
);

/** Short labels for chips. */
export const FIELD_SHORT = pick(
  { tech: "تقنية", ai: "ذكاء اصطناعي", cyber: "سيبراني", bit: "BIT", business: "ريادة", finance: "مالية", marketing: "تسويق", design: "تصميم", engineering: "هندسة",
    energy: "طاقة وبيئة", medicine: "طب", pharmacy: "صيدلة", health: "علوم صحية", science: "علوم", law: "قانون", media: "إعلام", education: "تعليم",
    languages: "لغات", social: "إنسانيات", agriculture: "زراعة", sports: "علوم رياضة", other: "متنوع" },
  { tech: "IT", ai: "AI & Data", cyber: "Cyber", bit: "BIT", business: "Business", finance: "Finance", marketing: "Marketing", design: "Design", engineering: "Engineering",
    energy: "Energy", medicine: "Medicine", pharmacy: "Pharmacy", health: "Health sci.", science: "Science", law: "Law", media: "Media", education: "Education",
    languages: "Languages", social: "Humanities", agriculture: "Agriculture", sports: "Sports sci.", other: "Other" },
);

export const FIELD_ICON: Map = {
  tech: "⌨", ai: "◎", cyber: "⛨", bit: "⇄", business: "↗", finance: "%", marketing: "✦", design: "◐", engineering: "⚙",
  energy: "☀", medicine: "✚", pharmacy: "℞", health: "♡", science: "⚗", law: "§", media: "▶", education: "✎",
  languages: "❝", social: "◍", agriculture: "❀", sports: "◷", other: "•",
};

export const TYPE = pick(
  { hackathon: "هاكاثون", conference: "مؤتمر", workshop: "ورشة عمل", bootcamp: "معسكر تدريبي", competition: "مسابقة", career_fair: "يوم وظيفي",
    webinar: "ندوة أونلاين", meetup: "لقاء", exhibition: "معرض", other: "فعالية" },
  { hackathon: "Hackathon", conference: "Conference", workshop: "Workshop", bootcamp: "Bootcamp", competition: "Competition", career_fair: "Career fair",
    webinar: "Webinar", meetup: "Meetup", exhibition: "Exhibition", other: "Event" },
);

export const CITY = pick(
  { amman: "عمّان", zarqa: "الزرقاء", irbid: "إربد", aqaba: "العقبة", salt: "السلط", madaba: "مادبا", karak: "الكرك", mafraq: "المفرق",
    jerash: "جرش", ajloun: "عجلون", maan: "معان", tafilah: "الطفيلة", dead_sea: "البحر الميت", online: "أونلاين" },
  { amman: "Amman", zarqa: "Zarqa", irbid: "Irbid", aqaba: "Aqaba", salt: "Salt", madaba: "Madaba", karak: "Karak", mafraq: "Mafraq",
    jerash: "Jerash", ajloun: "Ajloun", maan: "Ma'an", tafilah: "Tafilah", dead_sea: "Dead Sea", online: "Online" },
);
export const CITY_ORDER = ["amman", "zarqa", "irbid", "aqaba", "salt", "madaba", "karak", "mafraq", "jerash", "ajloun", "maan", "tafilah", "dead_sea", "online"];

export const ORG_TYPE = pick(
  { government: "جهة حكومية", academic: "جامعة", private: "شركة", nonprofit: "مؤسسة غير ربحية", community: "مجتمع تقني", other: "جهة منظمة" },
  { government: "Government", academic: "University", private: "Company", nonprofit: "Non-profit", community: "Community", other: "Organizer" },
);

export const UNI = pick(
  { uj: "الجامعة الأردنية", yu: "جامعة اليرموك", just: "جامعة العلوم والتكنولوجيا", hu: "الجامعة الهاشمية", aabu: "جامعة آل البيت", mutah: "جامعة مؤتة",
    bau: "جامعة البلقاء التطبيقية", ahu: "جامعة الحسين بن طلال", ttu: "جامعة الطفيلة التقنية", gju: "الجامعة الألمانية الأردنية", wise: "جامعة العلوم الإسلامية العالمية",
    psut: "جامعة الأميرة سمية للتكنولوجيا", htu: "جامعة الحسين التقنية", asu: "جامعة العلوم التطبيقية", ammanu: "جامعة عمان الأهلية", zuj: "جامعة الزيتونة",
    philadelphia: "جامعة فيلادلفيا", uop: "جامعة البترا", isra: "جامعة الإسراء", meu: "جامعة الشرق الأوسط", zu: "جامعة الزرقاء", inu: "جامعة إربد الأهلية",
    jpu: "جامعة جرش", aau: "جامعة عمان العربية", jadara: "جامعة جدارا", anu: "جامعة عجلون الوطنية", aum: "الجامعة الأمريكية في مادبا",
    aut: "جامعة العقبة للتكنولوجيا", aou: "الجامعة العربية المفتوحة", ltuc: "كلية لومينوس الجامعية التقنية" },
  { uj: "University of Jordan", yu: "Yarmouk University", just: "JUST", hu: "Hashemite University", aabu: "Al al-Bayt University", mutah: "Mutah University",
    bau: "Al-Balqa Applied University", ahu: "Al-Hussein Bin Talal University", ttu: "Tafila Technical University", gju: "German Jordanian University", wise: "WISE",
    psut: "Princess Sumaya University (PSUT)", htu: "Al Hussein Technical University", asu: "Applied Science University", ammanu: "Al-Ahliyya Amman University",
    zuj: "Al-Zaytoonah University", philadelphia: "Philadelphia University", uop: "University of Petra", isra: "Isra University", meu: "Middle East University",
    zu: "Zarqa University", inu: "Irbid National University", jpu: "Jerash University", aau: "Amman Arab University", jadara: "Jadara University",
    anu: "Ajloun National University", aum: "American University of Madaba", aut: "Aqaba University of Technology", aou: "Arab Open University", ltuc: "Luminus Technical University College" },
);

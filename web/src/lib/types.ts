export type Price = "free" | "paid" | "unknown";
export type Status = "upcoming" | "past" | "cancelled" | "postponed";

export interface SharikEvent {
  id: string;
  title: string;
  description: string;
  start: string;
  end: string | null;
  all_day: boolean;
  city: string | null;
  venue: string | null;
  online: boolean;
  organizer: string | null;
  organizer_type: string;
  is_government: boolean;
  price: Price;
  event_type: string;
  fields: string[];
  registration_url: string | null;
  registration_deadline: string | null;
  url: string;
  image: string | null;
  sources: { id: string; name: string; url: string }[];
  status: Status;
  last_checked: string;
  first_seen: string;
}

export interface Meta {
  generated_at: string;
  next_refresh_at: string;
  refresh_hours: number;
  counts: { upcoming: number; archive: number };
  sources: { id: string; name: string; url: string; ok?: boolean; found?: number }[];
}

export interface Filters {
  q: string;
  field: string;
  city: string;
  organizer: string;
  sector: "" | "gov" | "nongov";
  price: "" | "free" | "paid";
  type: string;
  when: "" | "week" | "month";
  archive: boolean;
}

export const EMPTY_FILTERS: Filters = { q: "", field: "", city: "", organizer: "", sector: "", price: "", type: "", when: "", archive: false };

export interface SourceExcerpt {
  id: number;
  category: string;
  book_title: string;
  section_heading: string;
  excerpt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: SourceExcerpt[];
  model?: string;
  createdAt: number;
  kind?: "message" | "notice";
  includeInHistory?: boolean;
  retryQuestion?: string;
}

export interface ConversationThread {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface SavedAnswer {
  id: string;
  question: string;
  answer: string;
  sources: SourceExcerpt[];
  savedAt: number;
}

export type ThemeChoice = "system" | "light" | "dark";
export type FontSizeChoice = "small" | "medium" | "large" | "extraLarge";
export type ReadingFont = "sans" | "serif";

export interface AppSettings {
  apiBaseUrl: string;
  accessPin: string;
  selectedCategory: string;
  theme: ThemeChoice;
  fontSize: FontSizeChoice;
  readingFont: ReadingFont;
}

export interface CategoryOption {
  id: string;
  label: string;
}

export const CATEGORY_OPTIONS: CategoryOption[] = [
  { id: "ALL", label: "All texts" },
  { id: "01_Trika_Philosophy_Structured", label: "Trika & Āgamas" },
  { id: "02_Tantras_Clean", label: "Tantras" },
  { id: "03_Puranas_Structured", label: "Purāṇas" },
  { id: "04_Stotras_With_Meaning", label: "Stotras" },
  { id: "05_Master_Lectures_Transcripts", label: "Lectures" },
  { id: "06_Contemporary_Bhairava_Discourses", label: "Contemporary" },
  { id: "07_SelfHelp_and_Modern_Dilemmas", label: "Modern reflections" },
];

export function formatCategoryLabel(categoryId: string): string {
  const match = CATEGORY_OPTIONS.find((opt) => opt.id === categoryId);
  if (match) return match.label;
  return categoryId.replace(/^\d+[_-]?/, "").replace(/[_-]+/g, " ").trim() || categoryId;
}

export interface AuthUser {
  id: string;
  username: string;
  isUnlimited: boolean;
  dailyRemaining: number | null;
}

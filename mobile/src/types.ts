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
}

export interface ConversationThread {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface AppSettings {
  apiBaseUrl: string;
  accessPin: string;
  selectedCategory: string;
}

export const CATEGORY_OPTIONS: { id: string; label: string }[] = [
  { id: "ALL", label: "All Texts" },
  { id: "01_Trika_Philosophy_Structured", label: "Trika & Agamas" },
  { id: "02_Tantras_Clean", label: "Tantras" },
  { id: "03_Puranas_Structured", label: "Puranas" },
  { id: "04_Stotras_With_Meaning", label: "Stotras" },
  { id: "05_Master_Lectures_Transcripts", label: "Master Lectures" },
  { id: "06_Contemporary_Bhairava_Discourses", label: "Contemporary" },
];

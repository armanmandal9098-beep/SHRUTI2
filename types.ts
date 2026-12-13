export type LanguageCode = 'english' | 'bengali' | 'hindi';

export type AccessTier = 'free' | 'basic' | 'gold' | 'premium';

export type ContentType = 'audiobook' | 'ebook' | 'both';

export type BookStatus = 'draft' | 'published' | 'unpublished' | 'archived';

export type EbookFormat = 'epub' | 'pdf' | 'builtin' | 'none';

export type LicenseType = 'demo_public_domain' | 'demo_original' | 'commercial_licensed';

export type ReadingTheme = 'dark' | 'sepia' | 'light';

export interface Book {
  id: string;
  title: string;
  subtitle?: string;
  author: string;
  narrator?: string;
  description: string;
  language: LanguageCode;
  category: string;
  contentType: ContentType;
  accessTier: AccessTier;
  status: BookStatus;
  coverUrl?: string;
  coverPalette?: string;
  durationSeconds?: number;
  ebookFormat?: EbookFormat;
  ebookMediaId?: string;
  featured?: boolean;
  editorsPick?: boolean;
  trending?: boolean;
  shortStory?: boolean;
  kidsZone?: boolean;
  sleepStory?: boolean;
  dailyDiscovery?: boolean;
  licenseHolder?: string;
  licenseType?: LicenseType;
  licenseExpiry?: string;
  publishedYear?: number;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Chapter {
  id: string;
  bookId: string;
  orderIndex: number;
  title: string;
  durationSeconds: number;
  audioMediaId?: string;
  textContent?: string;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  photoUrl?: string;
  activePlan: AccessTier;
  subscriptionExpiry?: string;
  preferredLanguage: LanguageCode;
  readingTheme?: ReadingTheme;
  readingFontSize?: number;
  notificationsEnabled?: boolean;
  dailyGoalMinutes?: number;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionPlan {
  id: 'basic' | 'gold' | 'premium';
  name: string;
  priceInr: number;
  tagline: string;
  recommended: boolean;
  features: string[];
  updatedAt: string;
}

export interface LibraryItem {
  bookId: string;
  inLibrary: boolean;
  isFavourite: boolean;
  isDownloaded: boolean;
  updatedAt: string;
}

export interface ListeningProgress {
  bookId: string;
  chapterIndex: number;
  positionSeconds: number;
  durationSeconds: number;
  playbackRate?: number;
  completed?: boolean;
  updatedAt: string;
}

export interface ReadingProgress {
  bookId: string;
  chapterIndex: number;
  locationRef?: string;
  progressPercent: number;
  completed?: boolean;
  updatedAt: string;
}

export interface Bookmark {
  id: string;
  bookId: string;
  mediaType: 'audiobook' | 'ebook';
  chapterIndex: number;
  positionSeconds?: number;
  locationRef?: string;
  label: string;
  createdAt: string;
}

export interface BookReview {
  userId: string;
  userName: string;
  rating: number;
  comment?: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  planId: 'basic' | 'gold' | 'premium';
  amountInr: number;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  status: 'verified' | 'cancelled' | 'refunded';
  createdAt: string;
}

export interface ContactMessage {
  id: string;
  userId: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'open' | 'resolved';
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  bookId?: string;
  read: boolean;
  createdAt: string;
}

export interface HomepageSection {
  id: string;
  title: string;
  subtitle?: string;
  filterKey: string;
  enabled: boolean;
  orderIndex: number;
}

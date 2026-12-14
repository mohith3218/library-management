export type AppRole = "student" | "teacher" | "co_librarian" | "librarian";
export type MemberStatus = "active" | "pending" | "suspended";
export type TxStatus = "issued" | "returned";
export type PaymentMode = "cash" | "upi" | "online";

export interface Category { id: number; name: string }
export interface Branch { id: number; category_id: number; name: string; code: string; active: boolean }
export interface AcademicYear { id: number; category_id: number; year_number: number; label: string }

export interface Profile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  roll_number: string | null;
  department: string | null;
  category_id: number | null;
  branch_id: number | null;
  year_id: number | null;
  session: string | null;
  avatar: string | null;
  status: MemberStatus;
  requested_role: AppRole | null;
  must_change_password: boolean;
  picture_visibility: string | null;
  daily_limit_minutes: number | null;
  quiet_hours_enabled: boolean | null;
  monthly_reading_goal: number | null;
  created_at: string;
}

export interface Book {
  id: number;
  title: string;
  author: string;
  category: string | null;
  total_copies: number;
  available_copies: number;
  created_at: string;
}

export interface Transaction {
  id: number;
  book_id: number;
  member_id: string;
  issue_date: string;
  due_date: string;
  return_date: string | null;
  renew_count: number;
  status: TxStatus;
  created_by: string | null;
  created_at: string;
}

export interface VTransaction extends Transaction {
  book_title: string;
  book_author: string;
  member_name: string;
  roll_number: string | null;
  member_phone: string | null;
  is_overdue: boolean;
  late_days: number;
  fine_amount: number;
}

export interface Fine {
  id: number;
  transaction_id: number;
  amount: number;
  paid: boolean;
  payment_mode: PaymentMode | null;
  paid_at: string | null;
  collected_by: string | null;
}

export interface Announcement {
  id: number;
  title: string;
  body: string;
  priority: "NORMAL" | "IMPORTANT";
  posted_by: string | null;
  posted_at: string;
}

export interface AppNotification {
  id: number;
  user_id: string | null;
  title: string;
  message: string;
  read: boolean;
  created_at: string;
}

export interface AuditLog {
  id: number;
  actor: string | null;
  action: string;
  details: string | null;
  created_at: string;
}

export interface DashboardStats {
  total_books: number;
  total_members: number;
  issued: number;
  overdue: number;
  fines_collected: number;
  fines_pending: number;
}

export interface SettingsMap {
  student_borrow_days: number;
  teacher_borrow_days: number;
  max_books_per_student: number;
  max_books_per_teacher: number;
  warning_days_before_due: number;
  daily_fine_rate: number;
  max_renewals: number;
}

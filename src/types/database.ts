export type UserRole = "MASTER" | "ADMIN" | "COLABORADOR" | "RECEPCIONISTA";
export type ThemePreset =
  | "classic_gold"
  | "urban_dark"
  | "minimal_light"
  | "executive_sharp"
  | "custom";
export type AppointmentOrigin = "ONLINE" | "MANUAL_CRM";
export type AppointmentStatus =
  | "PENDENTE"
  | "CONFIRMADO"
  | "EM_ATENDIMENTO"
  | "CONCLUIDO"
  | "NO_SHOW"
  | "CANCELADO";
export type RiskLevel = "BAIXO" | "MEDIO" | "ALTO";
export type PaymentMethod = "PIX" | "CARTAO" | "CARTAO_CREDITO" | "CARTAO_DEBITO" | "DINHEIRO";

export interface BarbershopSettings {
  id: string;
  branch_id?: string | null;
  /** Endereço público do cliente: /c/<brand_slug> (só na configuração geral). */
  brand_slug?: string | null;
  name: string;
  slogan: string;
  address: string;
  phone: string;
  whatsapp: string;
  /** Mostra os botões "Falar no WhatsApp" no site. Desligado (padrão) = sem contato por WhatsApp. */
  whatsapp_enabled?: boolean;
  instagram: string;
  opening_hours: string;
  cnpj?: string | null;
  highlight_enabled?: boolean;
  highlight_title?: string;
  highlight_description?: string;
  highlight_cta_text?: string;
  theme_preset: ThemePreset;
  primary_color: string;
  secondary_color: string;
  logo_url: string | null;
  hero_banner_url: string | null;
  updated_at: string;
}

export interface DaySchedule {
  enabled: boolean;
  start: string;
  end: string;
  break_start?: string | null;
  break_end?: string | null;
}

export type WeeklySchedule = Record<string, DaySchedule>;

export interface Branch {
  id: string;
  name: string;
  slug?: string | null;
  address: string;
  phone: string;
  opening_hours: string;
  business_hours?: WeeklySchedule | null;
  cnpj?: string | null;
  active: boolean;
  is_matrix: boolean;
  /** Filial de teste: funciona por /u/<slug>, mas não aparece na página do cliente. */
  is_test?: boolean;
  /** Horário (HH:MM:SS) em que o checklist diário de despesas aparece. */
  expense_checklist_time?: string | null;
  created_at: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  active: boolean;
  can_view_all_schedules: boolean;
  commission_pct: number;
  avatar_url: string | null;
  specialty: string | null;
  chair_number: number | null;
  branch_id?: string | null;
  work_schedule?: WeeklySchedule | null;
  last_login_at?: string | null;
  last_device?: string | null;
  /** false = não aparece como profissional no site público. */
  takes_appointments?: boolean;
  created_at: string;
}

export interface PublicBarber {
  id: string;
  full_name: string;
  avatar_url: string | null;
  specialty: string | null;
  chair_number: number | null;
  branch_id?: string | null;
  work_schedule?: WeeklySchedule | null;
}

export interface ServiceItem {
  id: string;
  branch_id?: string | null;
  name: string;
  description: string | null;
  price: number;
  duration_minutes: number;
  image_url: string | null;
  active: boolean;
  created_at: string;
}

export interface ProductItem {
  id: string;
  name: string;
  category: string;
  description: string | null;
  price: number;
  stock_qty: number;
  min_stock_alert: number;
  image_url: string | null;
  active: boolean;
  created_at: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  notes_preferences: string | null;
  total_cuts: number;
  total_no_shows: number;
  total_spent: number;
  last_visit_at: string | null;
  created_at: string;
}

export interface Appointment {
  id: string;
  protocol_code: string;
  customer_id: string;
  collaborator_id: string;
  service_id: string;
  branch_id?: string | null;
  appointment_date: string;
  start_time: string;
  end_time: string;
  price_snapshot: number;
  discount_amount?: number;
  commission_pct_snapshot?: number | null;
  commission_amount?: number | null;
  origin: AppointmentOrigin;
  status: AppointmentStatus;
  ai_noshow_score: number;
  ai_risk_level: RiskLevel;
  email_confirmation_sent: boolean;
  payment_method?: PaymentMethod | null;
  receipt_email_sent?: boolean;
  completed_at?: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  customer?: Pick<Customer, "id" | "name" | "email" | "phone" | "total_cuts" | "total_no_shows">;
  collaborator?: Pick<UserProfile, "id" | "full_name" | "avatar_url" | "chair_number" | "commission_pct">;
  service?: Pick<ServiceItem, "id" | "name" | "duration_minutes">;
  /** Campanha (cupom) pela qual o cliente agendou, e o canal: instagram, email ou link. */
  campaign_id?: string | null;
  traffic_source?: string | null;
  campaign?: { code: string } | null;
}

export interface ProductSale {
  id: string;
  product_id: string;
  customer_id: string | null;
  sold_by: string;
  branch_id?: string | null;
  quantity: number;
  unit_price: number;
  total_price: number;
  payment_method: PaymentMethod;
  sold_at: string;
  product?: Pick<ProductItem, "id" | "name" | "category">;
  customer?: Pick<Customer, "id" | "name"> | null;
  seller?: Pick<UserProfile, "id" | "full_name">;
}

export type CashMovementType = "ENTRADA" | "DESPESA" | "SANGRIA" | "ESTORNO";

export interface CashMovement {
  id: string;
  branch_id: string | null;
  appointment_id: string | null;
  movement_type: CashMovementType;
  category: string;
  description: string;
  amount: number;
  payment_method: PaymentMethod;
  occurred_at: string;
  created_by: string | null;
  created_at: string;
}

export interface NotificationLog {
  id: string;
  appointment_id: string | null;
  recipient_email: string;
  subject: string;
  provider_message_id: string | null;
  status: "SENT" | "FAILED";
  error_message: string | null;
  sent_at: string;
}

export interface EmailConfigPublicView {
  sender_name: string;
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  has_password: boolean;
}

export type AuditAction = "CREATE" | "UPDATE" | "DELETE" | "SALE" | "LOGIN";

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_name: string;
  actor_role: UserRole | string;
  action: AuditAction | string;
  entity: string;
  entity_id: string | null;
  summary: string;
  details: Record<string, unknown> | null;
  device_info: string | null;
  created_at: string;
}

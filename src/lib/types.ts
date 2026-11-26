export type Row = Record<string, any>;
export type Service = {
  id: string;
  name: string;
  description: string;
  price: number;
  duration: number;
  preparation: number;
  active: boolean;
  category: string;
};
export type Appointment = {
  professional_id?: string;
  professional_name?: string;
  commission_basis_points?: number;
  recurrence_id?: string;
  id: string;
  customer_id: string;
  customer_name: string;
  phone: string;
  start_at: string;
  end_at: string;
  occupied_until: string;
  status: string;
  attendance: string;
  total: number;
  discount: number;
  paid: number;
  services: Service[];
  notes: string;
  source: string;
  token?: string;
};
export type Settings = {
  name: string;
  professional: string;
  phone: string;
  address: string;
  timezone: string;
  opening: number;
  closing: number;
  breakStart: number;
  breakEnd: number;
  closedDays: number[];
  slotStep: number;
  minNotice: number;
  horizon: number;
  cancellationHours: number;
  requireConfirmation: boolean;
  monthlyGoal: number;
  loyaltyVisits: number;
  loyaltyBenefit: string;
};
export type Snapshot = {
  revision?: string;
  professionals?: Row[];
  weeklyHours?: Row[];
  capacity: import("./capacity").Capacity;
  demo: boolean;
  today: string;
  settings: Settings;
  services: Service[];
  appointments: Appointment[];
  customers: Row[];
  payments: Row[];
  refunds: Row[];
  expenses: Row[];
  blocks: Row[];
  cash: Row[];
  adjustments: Row[];
  notifications: Row[];
  waitlist: Row[];
  audit: Row[];
  loyalty: Row[];
  gallery: Row[];
};
export const money = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    value / 100,
  );
export const labels: Record<string, string> = {
  pending: "Pendente",
  confirmed: "Confirmado",
  completed: "Concluído",
  cancelled: "Cancelado",
  no_show: "Não compareceu",
  not_started: "Não iniciado",
  in_progress: "Em atendimento",
  finished: "Finalizado",
};
